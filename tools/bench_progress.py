"""Offline Toda progress benchmark. No provider calls or database writes."""
import argparse
import json
import re
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path

import notch_workflow as flow
from notch_privacy import redact, safe_text
from notch_stages import PRIVATE
from notch_retrieval import SEARCH, search_input, selection
from bench_progress_cases import (EPISODES, SEARCH_CASES, RAIL_EPISODES, COPY_CHECKS,
                                  PROJECT_PHASES, project_episode, activation_episode, ROUTING_EPISODES)

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent / "output"
OLD = ROOT / "Toda-Progress-Eval-v4"
OUT = ROOT / "Toda-Progress-Eval-v5"
# Frozen group IDs are the lowest turn IDs per original session. Finish a new
# benchmark version before changing membership, never tune the split on scores.
GROUPS = {
    "dev": "T0001 T0013 T0015 T0028 T0077 T0079 T0102 T0163 T0177 T0180 T0182 T0257 T0271 T0280 T0285 T0359 T0363 T0493",
    "cal": "T0002 T0060 T0062 T0088 T0107 T0162 T0170 T0222 T0251 T0260 T0264 T0281",
    "blind": "T0003 T0006 T0012 T0018 T0084 T0093 T0129 T0146 T0176 T0214 T0241 T0250 T0253 T0255 T0279 T0284 T0289 T0377",
}
PILOT = "T0001 T0013 T0014 T0015 T0016 T0028 T0029 T0030 T0077 T0078 T0080 T0079 T0271 T0359".split()
TRACKS = ("single", "chain", "search", "rail", "project", "activation", "routing")
PROMPT = flow.INSTRUCTION.format(locale="zh-Hans")


def rows(path):
    with path.open(encoding="utf-8") as src:
        for line in src:
            if line.strip():
                yield json.loads(line)


def indexed(path):
    result = {}
    for row in rows(path):
        if not isinstance(row.get("id"),str) or row["id"] in result:
            raise ValueError("Expected unique string IDs")
        result[row["id"]] = row
    return result


def write_new(path, data):
    # Do not replace annotations or predictions that a person has edited.
    if path.exists() and path.read_bytes() == data.encode():
        return
    with path.open("x",encoding="utf-8") as dst:
        path.chmod(0o600)
        dst.write(data)


def lines(items):
    return "".join(json.dumps(r,ensure_ascii=False)+"\n" for r in items)


# Frozen V5 eligibility gate. Production sanitization is evaluated separately.
SENSITIVE = re.compile(
    r"""(?i)密码|密钥|金鑰|验证码|驗證碼|pass(?:word|code)|secret|cookie|bearer|authorization|"""
    r"""api[-_ ]?key|access[-_ ]?token|session[-_ ]?(?:key|token)|\b(?:gh[pousr]_|github_pat_|eyJ|AKIA)|"""
    r"""<(?:environment_context|system|developer|instructions|tool_result|turn_aborted|app-context|"""
    r"""permissions|user_instructions|send_user_message)|# AGENTS\.md|[\x00-\x08\x0b-\x1f\ud800-\udfff]"""
)

def safe(text,n):
    return (isinstance(text,str) and 0<len(text)<=n and text.strip()
            and not PRIVATE.search(text) and not SENSITIVE.search(text))


def eligibility(turns,split):
    """Audit the text gate only. Do not infer consent, identity or actual transmissions."""
    counts = defaultdict(Counter)
    for i,turn in turns.items():
        events = turn["events"]
        ok = [e for e in events if safe(e["text"],16000)]
        for group in ("total",split[i],*(["pilot"] if i in PILOT else [])):
            out = counts[group]
            out["events"] += len(events)
            out["eligible"] += len(ok)
            out["filtered"] += len(events)-len(ok)
            out["shortened"] += sum(len(" ".join(e["text"].split()))>1200 for e in ok)
            out["whole" if len(ok)==len(events) else "partial" if ok else "empty"] += 1
    counts["v4_real_filtered"] = sum(not safe(e["text"],16000)
                                     for _,source,_,e,_ in single_cases() if source=="real")
    return counts


def privacy_audit(turns):
    """Count events only. Never export raw or redacted text from the local corpus."""
    totals = Counter()
    for turn in turns:
        for event in turn["events"]:
            raw = event["text"]
            old = bool(safe(raw,16000))
            text = redact(raw)
            totals["events"] += 1
            totals["legacy_blocked"] += not old
            totals["blocked"] += not text
            totals["kept"] += bool(text)
            totals["previously_blocked_now_kept"] += bool(text) and not old
            totals["newly_blocked"] += old and not text
            if text:
                totals["changed"] += text != " ".join(raw.split())
                totals["over_1200"] += len(text)>1200
    return dict(totals)


def prepare():
    raw = ROOT / "Toda-Eval-500" / "dataset.jsonl"
    turns = indexed(OLD / "turns.jsonl")
    # Retain only membership and evidence availability, not original prompts or commands.
    groups = defaultdict(list)
    quality = {}
    for r in rows(raw):
        groups[r["source"]["session"]].append(r["id"])
        q = r["quality"]
        quality[r["id"]] = dict(tool=q["has_tool_calls"],plan_hint=q["has_explicit_plan_candidate"],
                                attachment=bool(r["prompt_attachment_count"]))
    sessions = {i:min(ids) for ids in groups.values() for i in ids}
    membership = {s:k for k,v in GROUPS.items() for s in v.split()}
    if set(sessions)!=set(turns) or set(sessions.values())!=set(membership) or len(groups)!=48:
        raise ValueError("Unexpected dataset or session drift")
    split = {i:membership[s] for i,s in sessions.items()}
    source = [r["id"].split("-")[0] for r in rows(OLD / "reference.jsonl") if r["source"]=="real"]
    if not all(split[i]=="dev" for i in source):
        raise ValueError("Prior reference leaked across partitions")
    manifest,queue,seen = [],[],{}
    for i,r in turns.items():
        old,events = r["previous_turn"],r["events"]
        first = "".join(events[0]["text"].casefold().split())
        if seen.setdefault(first,split[i])!=split[i] or old and sessions[old]!=sessions[i]:
            raise ValueError("Repeated prompt or linked turn crossed partitions")
        manifest.append(dict(turn=i,group=sessions[i],split=split[i],previous=old,events=len(events),
                             pilot=i in PILOT,**quality[i]))
    for i in PILOT:
        if split[i]!="dev" or turns[i]["previous_turn"] not in [None,*PILOT[:PILOT.index(i)]]:
            raise ValueError("Invalid pilot prefix")
        for e in turns[i]["events"]:
            queue.append(dict(id=e["id"],turn=i,group=sessions[i],role=e["role"],kind=e["kind"],
                              intent=None,goal=None,relation=None,effect=None,quote=None,target=None,
                              affected=None,current=None,return_to=None,need_memory=None,relevant=None,
                              required_facts=None,forbidden_claims=None,ambiguous=None))
    info = {}
    for part in GROUPS:
        subset = [r for r in manifest if r["split"]==part]
        info[part] = dict(sessions=len({r["group"] for r in subset}),turns=len(subset),
                          events=sum(r["events"] for r in subset),no_tool=sum(not r["tool"] for r in subset),
                          no_plan_hint=sum(not r["plan_hint"] for r in subset))
    if [x["turns"] for x in info.values()]!=[250,100,150] or len(queue)!=60:
        raise ValueError("Frozen cohort size changed")
    files = [raw,*sorted(OLD.glob("*.jsonl"))]
    info["sha256"] = {p.name:sha256(p.read_bytes()).hexdigest() for p in files}
    info["pilot"] = dict(sessions=len({r["group"] for r in queue}),turns=len(PILOT),events=len(queue))
    write_new(OUT/"splits.jsonl",lines(manifest))
    write_new(OUT/"pilot-blank.jsonl",lines(queue))
    write_new(OUT/"manifest.json",json.dumps(info,ensure_ascii=False,indent=2)+"\n")
    write_new(OUT/"eligibility.json",json.dumps(eligibility(turns,split),indent=2)+"\n")
    return info


def single_cases():
    for prefix in ("","branch_"):
        refs = indexed(OLD / (prefix+"reference.jsonl"))
        cases = indexed(OLD / (prefix+"cases.jsonl"))
        if refs.keys()!=cases.keys():
            raise ValueError("Mismatched V4 IDs")
        for key,row in cases.items():
            c = row["context"]
            s = flow.initial()
            s.update(c["state"])
            s.update(original=c["goal"],goal=c["goal"],recent=c["recent"][-6:])
            event = c["current"]
            yield key,refs[key].get("source","branch"),s,event,dict(id=event["id"],**refs[key]["expected"])


def episode(n,steps,prefix="E"):
    def identity(pos):
        return f"{prefix}{n:02}-{pos:02}"
    for pos,(role,text,rel,effect,*args) in enumerate(steps,1):
        key = identity(pos)
        event = dict(id=key,text=text,role="user" if role=="user" else "assistant",
                     kind="question" if role=="question" else "message")
        gold = dict(id=key,relation=rel,effect=effect,label="",detail="",quote=text)
        if effect!="keep":
            gold.update(label=args[0],detail=args[1])
        elif args:
            gold.update(intent=args[0],goal=args[1])
            if args[0]=="new" and len(args)>2:
                gold["fromCandidate"]=identity(args[2])
        if effect.startswith("branch_"):
            gold.update(target=identity(args[2]),affected=[identity(i) for i in args[3]] if len(args)>3 else [])
        yield key,event,gold


def signature(state):
    # Match the displayed flow by evidence origin. Wording and goal semantics
    # require independent review, so do not compare generated text literally.
    branch = state.get("branch",{})
    rail = flow.project(state) or {}
    return ((flow.current_node(state) or {}).get("at"),state["status"],
            tuple(r["at"] for r in state["past"]),rail.get("step"),rail.get("branch"),rail.get("main"),
            tuple(b["at"] for b in branch.get("steps",[])),branch.get("anchor"),
            branch.get("return_to"),branch.get("pending"),branch.get("reviewed"),
            tuple((c["anchor"],c["steps"][-1]["at"]) for c in state["closed"]))


def displayed_copy_checks(key,gold,actual,truth):
    """Evaluate the projected node or collapsed outcome, never a hidden model label."""
    if gold["effect"]=="keep" and "goal" not in gold:
        return {}
    title,body,avoid = COPY_CHECKS[key]
    def matches(value,patterns):
        value = flow.compact_text(value)
        return (all(re.search(pattern,value) for pattern in patterns.split())
                and not (avoid and re.search(avoid,value)))
    if "goal" in gold:
        return {"goal":matches(actual["goal"],body)}
    view = flow.project(actual)
    if not title:
        origin = truth["closed"][-1]["anchor"]
        index = next(i for i,n in enumerate(truth["past"]) if n["at"]==origin)
        rows = view["stages"] if view else []
        result = rows[index].get("reviewResult","") if index<len(rows) else ""
        return {"review_result":matches(result,body)}
    node = view["stages"][view["step"]-1] if view else {}
    return {"label":matches(node.get("label",""),title),
            "detail":matches(node.get("detail",""),body)}


def ratio(n,d):
    return dict(n=n,d=d,rate=round(n/d,4) if d else None)


def created_step(state,event,effect):
    # Measure the actual retained node. Same-title branch_step may have
    # coalesced, and a return can reveal an old node without creating one.
    return (effect in ("focus","advance","branch_open","branch_task","branch_step") and
            (flow.current_node(state) or {}).get("at")==event["id"])


def decision_metrics(records):
    def count(key):
        return sum(r[key] for r in records)
    def subset(key,when):
        chosen = [r for r in records if r[when]]
        return ratio(sum(r[key] for r in chosen),len(chosen))
    size = len(records)
    report = {key:ratio(count(key),size) for key in ("valid","relation","effect","decision","state")}
    hits,shown,required = count("step_hit"),count("created"),count("need_step")
    report["granularity"] = dict(extra=shown-hits, missed=required-hits,
        precision=ratio(hits,shown), recall=ratio(hits,required), f1=ratio(2*hits,shown+required))
    report.update(keep_false_change=subset("changed","should_keep"),
                  false_open=subset("opened","no_open"),
                  open_precision=subset("open_hit","opened"),open_recall=subset("open_hit","need_open"),
                  open_with_origin=subset("decision","need_open"),branch_exact=subset("decision","branch"),
                  affected_order=subset("impact_hit","rework"),pairs_valid=subset("pair","need_pair"),
                  early_done=count("early_done"),early_return=count("early_return"),
                  missing=count("missing"),rejected=size-count("valid")-count("missing"))
    return report


class Run:
    def __init__(self, predictions, mode):
        self.predictions = dict(predictions)
        self.mode = mode
        self.requests = []
        self.failures = []
        self.used = set()

    def get(self,key,prompt,context,gold,dummy):
        if key in self.used:
            raise ValueError("Overlapping case IDs")
        self.used.add(key)
        if self.mode=="reference":
            return gold
        if self.mode=="baseline":
            return dummy
        if key not in self.predictions:
            if self.mode=="requests":
                self.requests.append(dict(id=key,messages=[dict(role="system",content=prompt),
                    dict(role="user",content=json.dumps(context,ensure_ascii=False))]))
            return None
        return self.predictions.pop(key)

    def judge(self,key,event,gold,state,truth,validate=safe):
        expected = flow.apply(truth,[event],[gold],validate)[0]
        # Give the no-op baseline a structurally valid excerpt, not the reference answer.
        text = event["text"].strip()
        quote = next((text[:n] for n in (80,32,12,4,1) if validate(text[:n],100)), "")
        dummy = dict(id=event["id"],relation="main",effect="keep",quote=quote,label="",detail="")
        pred = self.get(key,PROMPT,flow.context(state,[event],[]),gold,dummy)
        if self.mode=="requests" and self.requests and self.requests[-1]["id"]==key:
            return None
        missing = pred is None
        if isinstance(pred,list) and len(pred)==1:
            pred = pred[0]
        valid = False
        try:
            actual = flow.apply(state,[event],[pred],validate)[0]
            valid = True
        except (ValueError,KeyError,TypeError,IndexError,AttributeError):
            actual = state  # rejected suggestions do not alter the screen
        accepted = pred if valid else {}
        p,g = accepted.get("effect",""),gold["effect"]
        decision = valid and all(accepted.get(k)==gold.get(k)
                                 for k in ("relation","effect","intent","target","affected","fromCandidate"))
        same = signature(actual)==signature(expected)
        impact = p==g and accepted.get("affected")==gold.get("affected")
        end = bool(state.get("branch") and not actual.get("branch"))
        need = created_step(expected,event,g)
        created = created_step(actual,event,p)
        openings = ("branch_open","branch_task")
        flags = dict(need_step=need,created=created,step_hit=need and created,
                     valid=valid,missing=missing,relation=accepted.get("relation")==gold["relation"],
                     effect=p==g,decision=decision,state=same,
                     should_keep=g=="keep" and gold.get("intent")!="new" and not {"nextStep","roadmap"} & gold.keys(),
                     changed=signature(actual)!=signature(state),no_open=g not in openings,
                     need_open=g in openings,opened=p in openings,open_hit=p==g and g in openings,
                     branch=g.startswith("branch_"),rework=g in ("branch_rework","branch_verified"),
                     impact_hit=impact,need_pair=g!="keep",pair=valid and p!="keep",
                     early_done=p=="reported_done" and g!="reported_done",
                     early_return=end and bool(expected.get("branch")))
        if not decision or not same:
            self.failures.append(dict(id=key,expected=g,actual=p or ("missing" if missing else "rejected"),
                                      decision=decision,state=same))
            if need!=created:
                self.failures[-1]["granularity"] = "missed" if need else "extra"
        return actual,expected,flags

    def single(self):
        parts = defaultdict(list)
        for key,source,state,event,gold in single_cases():
            item = self.judge(key,event,gold,state,state)
            if item:
                parts[source].append(item[-1])
        return {k:decision_metrics(v) for k,v in parts.items()}

    def chain(self):
        return self.sequence("E", EPISODES)

    def rail(self):
        return self.sequence("U", RAIL_EPISODES)

    def routing(self):
        return self.sequence("R", ROUTING_EPISODES)

    def activation(self):
        actual=truth=flow.initial()
        records=[]
        checks=Counter()
        for key,event,gold in activation_episode():
            item=self.judge(key,event,gold,actual,truth,safe_text)
            if item is None:
                break
            actual,truth,flags=item
            records.append(flags)
            view=flow.project(actual)
            expected=flow.project(truth)
            future=view["stages"][view["step"]:] if view else []
            pattern={"A01-11":"原型","A01-12":"存储"}.get(key)
            results=dict(candidate=bool(actual.get("candidate"))==bool(truth.get("candidate")),
                         goal=bool(actual["goal"])==bool(truth["goal"]),
                         visible=bool(view)==bool(expected),
                         next_step=(len(future)==1 and pattern in future[0]["label"]) if pattern else not future)
            missed=[]
            for name,ok in results.items():
                if ok and flags["valid"]:
                    checks[name]+=1
                else:
                    missed.append(name)
            if missed:
                if not self.failures or self.failures[-1]["id"]!=key:
                    self.failures.append(dict(id=key))
                self.failures[-1]["activation_issues"]=missed
        return {**decision_metrics(records),"activation_checks":{
                name:ratio(checks[name],len(records)) for name in ("candidate","goal","visible","next_step")}}

    def project(self):
        """Measure the parent phase separately from the currently visible activity."""
        actual=truth=flow.initial()
        records=[]
        checked,hits=Counter(),Counter()
        for key,event,gold in project_episode():
            if not safe_text(event["text"],1200):
                raise ValueError("Project fixture needs sanitized input: "+key)
            item=self.judge(key,event,gold,actual,truth,safe_text)
            if item is None:
                break
            actual,truth,flags=item
            records.append(flags)
            if not truth.get("roadmap"):
                continue
            view=flow.project(actual) or {}
            goal=flow.project(truth)
            rows=[s for s in view.get("stages",[]) if not s.get("review")]
            markers=goal["main"]
            checks=dict(phase=view.get("main")==markers,
                        sequence=len(rows)==len(PROJECT_PHASES) and all(
                            re.search(pattern,s["label"]) for s,(_,_,pattern) in zip(rows,PROJECT_PHASES)))
            action=gold["effect"]
            if action in ("branch_open","branch_task","branch_return"):
                checks[action]=flags["decision"] and checks["phase"]
            if action not in ("focus","advance"):
                checks["hold"]=checks["phase"] and flags["state"]
            missed=[]
            for field,ok in checks.items():
                checked[field]+=1
                if ok and flags["valid"]:
                    hits[field]+=1
                else:
                    missed.append(field)
            if missed:
                if not self.failures or self.failures[-1]["id"]!=key:
                    self.failures.append(dict(id=key))
                self.failures[-1]["project_issues"]=missed
        return {**decision_metrics(records),
                "project_checks":{field:ratio(hits[field],n) for field,n in checked.items()}}

    def sequence(self, prefix, episodes):
        records, passed, routes = [], 0, 0
        checked, hits = Counter(), Counter()
        issue_key = "routing_issues" if prefix=="R" else "copy_issues"
        for i,steps in enumerate(episodes,1):
            actual = truth = flow.initial()
            route_ok = checks_ok = True
            for key,event,gold in episode(i,steps,prefix):
                # Keep the old tracks comparable. Rail inputs and predictions
                # must both pass the current local privacy checks.
                if prefix!="E" and not safe_text(event["text"],1200):
                    raise ValueError("Fixture needs sanitized input: "+key)
                previous=actual
                item = self.judge(key,event,gold,actual,truth,safe_text if prefix!="E" else safe)
                if item is None:
                    break
                actual,truth,flags = item
                records.append(flags)
                route_ok &= flags["decision"] and flags["state"]
                if prefix=="R":
                    checks = dict(same_topic=(actual["topic"]==previous["topic"])==(gold.get("intent")!="new"),
                                  candidate=(actual.get("sideCandidate") or {}).get("origin")==
                                            (truth.get("sideCandidate") or {}).get("origin"))
                    if gold["relation"] in ("side","dialogue","unclear"):
                        checks["preserved"] = all(actual.get(k)==previous.get(k) for k in
                            ("goal","node","past","future","branch","status","facts"))
                    if gold.get("fromCandidate"):
                        checks["promotion"] = actual.get("brief",{}).get("origin")==gold["fromCandidate"]
                else:
                    checks = displayed_copy_checks(key,gold,actual,truth)
                failed = []
                for field,ok in checks.items():
                    checked[field] += 1
                    if ok and flags["valid"] and flags["effect"]:
                        hits[field] += 1
                    else:
                        failed.append(field)
                if failed:
                    checks_ok = False
                    if self.failures and self.failures[-1]["id"]==key:
                        self.failures[-1][issue_key] = failed
                    else:
                        self.failures.append({"id":key, issue_key:failed})
            else:
                routes += int(route_ok)
                passed += int(route_ok and checks_ok)
        return {**decision_metrics(records),
                ("routing_checks" if prefix=="R" else "display_checks"):{
                    field:ratio(hits[field],n) for field,n in checked.items()},
                "route_pass":ratio(routes,len(episodes)),"episode_pass":ratio(passed,len(episodes))}

    def search(self):
        hits,needed,correct,empty,abstain,valid,missing,selected = [0]*8
        rr = 0.0
        for i,(goal,text,hints,targets) in enumerate(SEARCH_CASES,1):
            key = f"R{i:02}"
            state = dict(flow.initial(),goal=goal)
            catalogue = [dict(id=j,title="历史记录",kind="update",hint=hint) for j,hint in enumerate(hints)]
            event = dict(role="user",text=text)
            ctx = search_input(state,[event],catalogue)
            pred = self.get(key,SEARCH,ctx,dict(query=text if targets else "",ids=targets),
                            dict(query=text,ids=[0]))
            missing += int(pred is None)
            try:
                ids = selection(pred,catalogue,safe)["matched"]
                valid += 1
                good = True
            except (ValueError,TypeError,KeyError,AttributeError):
                ids,good = [],False
            hit = set(ids).intersection(targets)
            selected += len(ids)
            hits += len(hit)
            needed += len(targets)
            if targets:
                correct += int(bool(hit))
                rr += next((1/rank for rank,n in enumerate(ids,1) if n in targets),0)
            else:
                empty += 1
                abstain += int(good and not ids and pred["query"]=="")
            if not good or hit!=set(targets) or len(hit)!=len(ids) or (not targets and pred["query"]):
                self.failures.append(dict(id=key,valid=good,hits=len(hit),required=len(targets),returned=len(ids)))
        n = len(SEARCH_CASES)
        return dict(valid=ratio(valid,n),missing=missing,recall_at_4=ratio(hits,needed),
                    precision_at_4=ratio(hits,selected),hit_at_4=ratio(correct,n-empty),
                    mrr=round(rr/(n-empty),4),abstain=ratio(abstain,empty))


def run(track,predictions,mode):
    job = Run(predictions,mode)
    result = getattr(job,track)()
    if job.predictions:
        raise ValueError("Unexpected case IDs or answers ahead of available history")
    return job.requests if mode=="requests" else dict(metrics=result,review=job.failures)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action",choices=["prepare","privacy","check","requests","score"])
    parser.add_argument("track",nargs="?",choices=TRACKS)
    parser.add_argument("--answers",type=Path)
    parser.add_argument("--out",type=Path)
    args = parser.parse_args()
    if args.action=="prepare":
        OUT.mkdir(mode=0o700,parents=True,exist_ok=True)
        result = prepare()
    elif args.action=="privacy":
        result = privacy_audit(rows(OLD/"turns.jsonl"))
    elif args.action=="check":
        result = {}
        for name in TRACKS:
            ref = run(name,{},"reference")
            if ref["review"]:
                raise ValueError("Reference replay failed")
            result[name] = dict(reference_check="ok",baseline=run(name,{},"baseline")["metrics"])
    else:
        if not args.track or args.action=="score" and not args.answers:
            parser.error("Choose a track and an answers file for scoring")
        data = indexed(args.answers) if args.answers else {}
        preds = {key:row["prediction"] for key,row in data.items()}
        result = run(args.track,preds,args.action)
        if args.action=="requests":
            if not args.out:
                parser.error("Use --out to keep input text out of logs")
            write_new(args.out,lines(result))
            print("Saved",len(result),"requests locally")
            return
    text = json.dumps(result,ensure_ascii=False,indent=2)
    if args.out:
        write_new(args.out,text+"\n")
    else:
        print(text)


if __name__=="__main__":
    main()
