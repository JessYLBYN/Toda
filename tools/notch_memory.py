"""Opt-in, session-scoped progress memory. Only the selected live conversation can trigger inference."""
import json
import threading
import time
from collections import OrderedDict, deque
from copy import deepcopy
from uuid import uuid4

import notch_providers as models
import notch_workflow as workflow
from notch_retrieval import Ledger, SEARCH, search_input, selection
from notch_chat_store import ChatError
from notch_privacy import clean_history, redact, safe_text


RETRY = {"model_limit", "model_unavailable", "model_rejected"}
STORAGE_ERRORS = (OSError, ValueError, KeyError, TypeError, AttributeError, IndexError, RecursionError)


def model_json(text):
    # Some providers surround the entire JSON value with a Markdown fence.
    # Do not accept extra prose or extract JSON from an arbitrary answer.
    text = text.strip()
    if text.startswith("```"):
        first, _, body = text.partition("\n")
        if first.strip().casefold() in ("```","```json") and body.endswith("```"):
            text = body[:-3].strip()
    return json.loads(text)


def grant(config, source):
    return config.get("dialogueGrants", {}).get(source)


class DialogueProgress:
    def __init__(self, owner):
        self.owner = owner
        self.config = owner.config
        self.cloud = getattr(self.config,"memory",None)
        self.ledger = Ledger(self.cloud) if self.cloud else None
        if self.cloud:
            self.cloud.retry_deletes()
        self.lock = threading.RLock()
        self.selected = None
        self.buffers = OrderedDict()
        self.busy = False

    safe = staticmethod(safe_text)

    def identity(self, source, session, permissions):
        token = grant(permissions, source)
        if self.ledger and token and session and self.owner.enabled(permissions,source):
            return workflow.digest([source,session,token])

    def revoke(self, old, new):
        removed = set(old.get("dialogueGrants",{}).values())-set(new.get("dialogueGrants",{}).values())
        if not removed or not self.ledger:
            return
        with self.lock:
            for k in list(self.buffers):
                if self.buffers[k]["grant"] in removed:
                    del self.buffers[k]
            try:
                self.ledger.forget(removed)
            except STORAGE_ERRORS:
                # New grant epochs make old memory inaccessible even on a storage failure.
                pass

    def buffer(self,key,token):
        if key not in self.buffers:
            self.buffers[key] = dict(grant=token, events=deque(maxlen=48), seen=deque(maxlen=128),
                                     saved=None, failed=None, due=0, retry=0)
            if len(self.buffers)>64:
                self.buffers.popitem(last=False)
        self.buffers.move_to_end(key)
        return self.buffers[key]

    def observe(self, source, session, turn, role, text, kind, uid=None, observed_at=None):
        if role not in ("user","assistant") or kind not in ("message","question","choice"):
            return
        # Scrub before truncating or buffering. Do not turn the tail of a code
        # block or a split credential into apparently safe natural language.
        text = redact(text)
        if not text:
            return
        if len(text)>1200:
            text = text[:700]+" … "+text[-490:]
        with self.config.lock:
            permissions = self.config.allowed()
            key = self.identity(source,session,permissions)
            if not key or (observed_at is not None and observed_at < permissions["dialogueSince"][source]):
                return
            with self.lock:
                buf = self.buffer(key, grant(permissions,source))
                uid = workflow.digest([turn,role,uid]) if uid else None
                events = buf["events"]
                if uid and uid in buf["seen"]:
                    return
                if uid:
                    buf["seen"].append(uid)
                if events and (events[-1]["role"],events[-1]["text"],events[-1]["turn"]) == (role,text,turn):
                    return
                events.append(dict(id=uuid4().hex[:16], turn=turn, role=role, kind=kind,text=text))
                # Coalesce bursts, but never wait for a confirmation to be answered.
                buf["due"] = time.monotonic() + (0 if kind!="message" else .35)

    def select(self, rows, selected, language, sessions):
        if self.cloud and time.monotonic()>=getattr(self,"next_cleanup",0):
            self.next_cleanup = time.monotonic()+30
            self.cloud.retry_deletes()
        if not language and not selected:  # unrelated background inbox reads
            return
        matches = [t for t in rows if selected == "Captain-"+str(int(t["captainId"][:2]))]
        visible = None
        if len(matches)==1:
            task = matches[0]
            session = sessions.get(task["id"])
            if (session and task.get("active") is not False and task["status"].lower() not in
                    ("done","ended","completed","cancelled","failure","inactive")):
                visible = (task["id"], selected, language, task["agentId"].casefold(), session)
        with self.lock:
            self.selected = visible

    def owns_progress(self, task, session, permissions):
        """A candidate or project takes priority over temporary agent checklists."""
        key=self.identity(task["agentId"].casefold(),session,permissions)
        if not key:
            return False
        with self.lock:
            buf=self.buffers.get(key,{})
            saved=buf.get("saved")
            # Don't briefly show a suggested plan during classification or restore.
            return not saved or bool(buf.get("events")) or any(saved[3].get(k) for k in
                        ("candidate","brief","roadmap","futureSource"))

    def project(self, task, session, permissions, locale, plan=None, plan_stages=None):
        source, turn = task["agentId"].casefold(), task["id"]
        key = self.identity(source,session,permissions)
        if not key:
            return False,None
        if plan and (len(plan[1])>16 or sum(map(len,plan[1]))>3000 or
                     any(not self.safe(s,1000) for s in plan[1])):
            return False,None
        token = grant(permissions,source)
        with self.lock:
            if not self.selected or self.selected[0]!=turn or self.selected[3:]!=(source,session):
                return False,None
            buf = self.buffer(key,token)
            events = buf["events"]
            _, previous, language, state = buf["saved"] or (0,None,None,None)
            # Never show the last topic as a new turn before classifying its first message.
            rail = None
            fingerprint = workflow.digest(plan)
            buf["plan"] = fingerprint
            if previous==turn and language==locale:
                if state.get("roadmap") or (not plan and not state["plan"]):
                    rail = workflow.project(state)
                elif plan and state["plan"] and (state.get("branch") or state["closed"]):
                    # A plan can advance without another chat event. Reproject saved
                    # outcomes onto unchanged origins without writing during a poll.
                    if workflow.matches_plan(state,plan):
                        rail = workflow.project(state,plan_stages)
                    elif state["closed"]:
                        view = dict(state)
                        view.pop("branch",None)
                        workflow.bind_plan(view,plan)
                        rail = workflow.project(view,plan_stages)
            eligible = events and events[-1]["turn"]==turn
            now = time.monotonic()
            if not self.busy and now>=buf["retry"] and not eligible and not buf["saved"]:
                self.busy = True
                threading.Thread(target=self.restore,daemon=True,args=(key,buf)).start()
            if eligible and not self.busy and now>=max(buf["due"],buf["retry"]):
                # Retain a previous turn that finished before the next UI poll.
                # It is context only, never evidence for the new turn's actions.
                while events[0]["turn"]!=turn:
                    old=events.popleft()
                    buf.setdefault("prior",deque(maxlen=12)).append(
                        dict(role=old["role"],kind=old["kind"],text=old["text"][:400]))
                # A new user request can change the topic. Never retrieve across two requests.
                batch = []
                for event in events:
                    if len(batch)==5 or event["turn"]!=turn or (batch and event["role"]=="user"):
                        break
                    batch.append({k:v for k,v in event.items() if k!="turn"})
                ticket = (events[0]["id"],self.selected,fingerprint,permissions["revision"],locale)
                if ticket != buf["failed"]:
                    self.busy = True
                    threading.Thread(target=self.run, daemon=True, args=(
                        key,source,token,turn,ticket,buf,batch,plan,locale)).start()
            # An intentional keep or rejected retrieval must not trigger a second paid workflow.
            handled = (not buf["saved"] or eligible or rail or (previous==turn and language==locale)
                       or (buf["failed"] and buf["failed"][1]==self.selected))
            return bool(handled), rail

    def load(self,key,buf):
        if buf["saved"] is None:
            version, turn, language, history = self.ledger.load(key)
            saved = version, turn, language, clean_history(history)
            with self.lock:
                if self.buffers.get(key) is not buf:
                    return False
                buf["saved"] = saved
        return True

    def restore(self,key,buf):
        try:
            self.load(key,buf)
        except STORAGE_ERRORS:
            with self.lock:
                buf["retry"] = time.monotonic()+30
        finally:
            with self.lock:
                self.busy = False

    def valid(self,key,buf,ticket):
        # New same-turn messages can wait behind this prefix without wasting a model call.
        events = buf["events"]
        return (self.buffers.get(key) is buf and self.selected==ticket[1] and buf["plan"]==ticket[2]
                and events and events[0]["id"]==ticket[0] and events[-1]["turn"]==self.selected[0])

    def infer(self,key,source,token,buf,ticket,candidates,instruction,context,parse):
        provider = self.config.summary_provider
        messages = [dict(role="system",content=instruction),
                    dict(role="user",content=json.dumps(context,ensure_ascii=False))]
        for candidate in candidates:
            permissions = self.config.allowed()
            with self.lock:
                if (permissions["revision"]!=ticket[3] or grant(permissions,source)!=token
                        or not self.valid(key,buf,ticket)):
                    return
            try:
                payload = models.request_body(provider,candidate,messages)
                raw = self.owner.request(permissions,source,provider,candidate,payload,6)
                if raw is None:
                    return
                text, limited = models.answer(provider,raw)
                if limited:
                    raise ValueError("incomplete response")
                return candidate,parse(model_json(text))
            except ChatError as err:
                if err.code not in RETRY:
                    return
            except (OSError,TypeError,ValueError,KeyError,AttributeError,IndexError,RecursionError):
                continue

    def decide(self,key,source,token,ticket,buf,batch,plan,locale):
        version, _, _, state = buf["saved"]
        base = deepcopy(state)
        workflow.bind_plan(base,plan)
        if buf.get("prior"):
            base["recent"] = (base["recent"]+list(buf["prior"]))[-12:]
        provider = self.config.summary_provider
        env = self.config.env
        search, facts = None, []
        catalogue = self.ledger.catalogue(key,base["topic"]) if version else []
        catalogue = [r for r in clean_history(catalogue)
                     if self.safe(r["title"],32) and self.safe(r["hint"],64)]
        if catalogue:
            started = time.monotonic()
            result = self.infer(key,source,token,buf,ticket,models.search_models(provider,env),
                                SEARCH,search_input(base,batch,catalogue),
                                lambda data:selection(data,catalogue,self.safe))
            if result is None:
                return
            model,search = result
            search.update(topic=base["topic"], model=model,event=batch[-1]["id"],
                          latency=round((time.monotonic()-started)*1000))
            facts = clean_history(self.ledger.fetch(key,base["topic"],search["matched"]))
            if any(not self.safe(f["text"],512) or not self.safe(f["label"],32) for f in facts):
                return
        evidence = workflow.context(base,batch,facts)
        if plan and base.get("roadmap"):
            evidence["agentStep"] = plan[1][plan[0]-1]
        result = self.infer(key,source,token,buf,ticket,models.summary_models(provider,env),
                            workflow.INSTRUCTION.format(locale=locale),evidence,
                            lambda data:workflow.apply(base,batch,data,self.safe))
        if result:
            return (*result[1],search)

    def run(self,key,source,token,turn,ticket,buf,batch,plan,locale):
        committing = False
        try:
            if not self.load(key,buf):
                return
            version = buf["saved"][0]
            accepted = self.decide(key,source,token,ticket,buf,batch,plan,locale)
            with self.config.lock, self.lock:
                if not self.valid(key,buf,ticket) or self.config.allowed()["revision"]!=ticket[3]:
                    return
            # No network operation may hold the chat, settings or progress locks.
            # The RPC serializes revocation and commit for the same authorization.
            if accepted is not None:
                result, archived, search = accepted
                committing = True
                ok = self.ledger.commit(key,token,turn,version,locale,result,archived,source,search)
            with self.lock:
                if self.buffers.get(key) is not buf:
                    return
                if accepted is None:
                    buf["failed"] = ticket
                elif not ok:
                    buf["saved"] = None
                    buf["retry"] = time.monotonic()+1
                    return
                else:
                    result["facts"] = []
                    buf["saved"] = (version+1,turn,locale,result)
                    buf.pop("prior",None)
                    buf["failed"] = None
                self.consume(buf,batch)
        except STORAGE_ERRORS:
            with self.lock:
                if committing:
                    # A response may have been lost after commit. Reload before any new inference.
                    self.consume(buf,batch)
                    buf["saved"] = None
                buf["retry"] = time.monotonic()+30
        finally:
            with self.lock:
                self.busy = False

    @staticmethod
    def consume(buf,batch):
        events = buf["events"]
        if any(e["id"]==batch[-1]["id"] for e in events):
            while events.popleft()["id"]!=batch[-1]["id"]:
                pass
