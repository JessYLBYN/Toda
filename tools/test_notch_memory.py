"""Production workflow tests with temporary accounts and synthetic inference responses."""
import json
from copy import deepcopy
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from bench_progress_cases import project_episode
from notch_activity import Activity
from notch_agent_tasks import Record
from notch_codex_routes import ReplyTail
from types import SimpleNamespace
from notch_chat_store import ChatError, ChatStore
from notch_connections import Connections
from notch_memory import model_json
from notch_supabase import Supabase, Unavailable, settings
from notch_providers import KAON_FALLBACK
from notch_retrieval import Ledger, SEARCH, selection, search_input, topic_row
from notch_stages import StageSummaries
from notch_workflow import apply, initial, project, bind_plan, digest, context, matches_plan
from test_notch_providers import fixture_env, response


def event(num,text,role="assistant",kind="message"):
    return dict(id=str(num),role=role,text=text,kind=kind)


def decision(e,effect="keep",label="",detail="",rel="main",**extras):
    return dict(id=e["id"],relation=rel,effect=effect,label=label,detail=detail,
                quote=e["text"][:80],**extras)


def step(s, effect, title, text, role="assistant", **extra):
    e = event(len(s["facts"])+1,text,role)
    pred = decision(e,effect,title,text if title else "",**extra)
    return apply(s,[e],[pred],lambda x,n: 0<len(x)<=n)[0]


class Workflow(unittest.TestCase):
    def setUp(self):
        self.s = step(initial(),"focus","调研屏幕","调研双屏排列")
        self.s = step(self.s,"advance","确认换算","确定坐标方案")
        self.s = step(self.s,"advance","适配界面","适配边缘停靠")
        self.s = step(self.s,"advance","跨屏联调","从主屏拖到副屏检查贴边")
        self.branch = step(self.s,"branch_open","补查缩放","对比缩放不同的两台显示器",
                           rel="support",target="1",affected=[])

    def branch_step(self,s,action,ids=None,role="assistant"):
        return step(s,action,"核对屏幕","下一项坐标核对",role,rel="support",
                    target=s["branch"]["id"],affected=ids or [])

    def assert_returned(self, state):
        public = project(state)
        self.assertEqual(public["stages"][0].pop("reviewResult"), "下一项坐标核对")
        self.assertEqual(public, project(self.s))
        self.assertEqual(state["facts"][-1]["at"],"1")

    def test_branch_focus_and_evidence(self):
        review = self.branch_step(self.branch,"branch_rework",["2","3"])
        paused = self.branch_step(review,"branch_wait")
        search = search_input(paused,[],[])
        self.assertEqual(search["review"],dict(origin="调研屏幕",paused="跨屏联调",
                                             phase="waiting",pending=["确认换算","适配界面"]))
        active = paused["branch"]["steps"][-1]
        self.assertEqual(search["current"],active)
        self.assertEqual(context(paused,[],[])["current"],active)
        self.assertEqual(topic_row(paused,False)["node"],active)
        self.assertEqual(paused["node"]["label"],"跨屏联调")
        follow = step(paused,"keep","","说的是第二个屏幕",role="user",rel="support")
        self.assertEqual(follow["facts"][-1]["at"],active["at"])
        self.assertNotIn("第二个屏幕",str(project(follow)))

    def test_repeat_check_and_return_result(self):
        update=step(self.branch,"branch_step","补查缩放","副屏开启了缩放",rel="support",
                    target=self.branch["branch"]["id"],affected=[])
        self.assertEqual(len(update["branch"]["steps"]),1)
        self.assertEqual(update["branch"]["steps"][0]["at"],self.branch["branch"]["id"])
        self.assertEqual(update["facts"][-1]["at"],self.branch["branch"]["id"])
        done=self.branch_step(update,"branch_return")
        self.assert_returned(done)
        reopened=step(done,"branch_open","再查缩放","再核对第三块屏幕",
                      rel="support",target="1",affected=[])
        self.assertNotIn("reviewResult",project(reopened)["stages"][0])
        self.assertNotIn("reviewResult",project(reopened)["stages"][-1])

    def test_only_an_actual_check_of_a_unique_earlier_step_can_open(self):
        for role,kind,text in [
            ("user","message","正在逐条核对显示器缩放。"),
            ("assistant","message","可以再检查之前的缩放。"),
            ("assistant","message","接下来准备复核之前的缩放。"),
            ("assistant","message","我准备重新核对显示器缩放。"),
            ("assistant","message","We could recheck the scale."),
            ("assistant","message","需要重新核对缩放吗？"),
            ("assistant","choice","核对屏幕缩放"),
        ]:
            e=event(5,text,role,kind)
            with self.subTest(text=text), self.assertRaises(ValueError):
                apply(self.s,[e],[decision(e,"branch_open","复查缩放","核对副屏的缩放比例。",
                    "support",target="1",affected=[])],lambda s,n:bool(s))
        e=event(6,"我计划核对缩放。")
        with self.assertRaises(ValueError):
            apply(self.s,[e],[decision(e,"branch_open","核对缩放","检查副屏的缩放比例。",
                "support",target="1",affected=[]) | {"quote":"核对缩放"}],lambda s,n:bool(s))

        self.s["past"].append(self.s["past"][0].copy())
        with self.assertRaisesRegex(ValueError,"unknown anchor"):
            step(self.s,"branch_open","补查缩放","正在复查副屏缩放比例。",
                 rel="support",target="1",affected=[])

    def test_immediate_recheck_only_updates_the_origin_result(self):
        before=project(self.s)
        s=step(self.s,"branch_note","复查缩放","副屏缩放无变化，原方案仍适用。",
               rel="support",target="1",affected=[])
        result=project(s)
        self.assertNotIn("branch",s)
        self.assertEqual((s["facts"][-1]["at"],s["facts"][-1]["event"]),("1","5"))
        self.assertEqual(result["stages"][0].pop("reviewResult"),"副屏缩放无变化，原方案仍适用。")
        self.assertEqual(result,before)
        self.assertEqual(context(s,[],[])["past"][0]["reviewResult"],"副屏缩放无变化，原方案仍适用。")
        with self.assertRaises(ValueError):
            self.branch_step(self.branch,"branch_note")

    def test_refinements_keep_visible_title_and_identity(self):
        update=step(self.branch,"branch_update","复测显示比例","已确认主屏比例，正在核对副屏。",
                    rel="support",target=self.branch["branch"]["id"],affected=[])
        self.assertEqual(len(update["branch"]["steps"]),1)
        self.assertEqual(update["branch"]["steps"][0]["at"],self.branch["branch"]["id"])
        display=project(update)
        current=display["stages"][display["step"]-1]
        self.assertEqual(update["facts"][-1]["label"],"补查缩放")
        self.assertEqual(update["facts"][-1]["at"],self.branch["branch"]["id"])
        self.assertEqual(current,dict(label="补查缩放",detail="已确认主屏比例，正在核对副屏。",review=True))
        with self.assertRaises(ValueError):
            self.branch_step(self.branch_step(update,"branch_wait"),"branch_update")
        with self.assertRaises(ValueError):
            step(self.s,"advance","跨屏联调。","仍在检查副屏吸附")
        with self.assertRaises(ValueError):
            step(self.s,"advance","进行中","正在补查吸附")

    def test_numbers_must_come_from_the_observed_progress(self):
        e=event(5,"现在开始检查跨屏偏移。")
        for detail in ("检查已完成 90%。","当前偏移为 27 像素。","检查 [FILE] 的偏移。"):
            with self.subTest(detail=detail), self.assertRaises(ValueError):
                apply(self.s,[e],[decision(e,"advance","测试偏移",detail)],lambda s,n:bool(s))

    def test_localized_digits_preserve_the_same_evidence(self):
        from notch_workflow import check_copy
        for text in ("٣ من ٥", "۳ از ۵", "৩টি / ৫টি", "५ में से ३", "๓ จาก ๕"):
            check_copy("PDF","Nova "+text,"Checked 3 of 5 reports")
        check_copy("PDF","١٢٫٥٪","Checked 12.5%")
        with self.assertRaises(ValueError):
            check_copy("PDF","٤ من ٥","Checked 3 of 5 reports")

    def test_pause_rework_and_resume(self):
        s = self.branch_step(self.branch,"branch_rework",["2","3"])
        p = project(s)
        self.assertEqual(p["branch"],dict(anchor=1,returnStep=6,phase="rework"))
        self.assertEqual(p["stages"][p["step"]-1]["label"],"核对屏幕")
        self.assertEqual(p["stages"][-1]["reviewState"],"paused")
        self.assertEqual(p["stages"][1]["reviewState"],"pending")
        self.assertNotIn("quote",json.dumps(p))
        for action,ids in [("branch_verified",["3"]),("branch_return",[])]:
            with self.assertRaises(ValueError):
                self.branch_step(s,action,ids)
        s = self.branch_step(s,"branch_verified",["2"])
        s = self.branch_step(s,"branch_wait")
        self.assertEqual(s["branch"]["pending"],["3"])
        with self.assertRaises(ValueError):
            self.branch_step(s,"branch_verified",["3"])
        s = self.branch_step(s,"branch_resume",role="user")
        s = self.branch_step(s,"branch_verified",["3"])
        self.assert_returned(s)
        self.assertEqual(s["closed"][0]["reviewed"],["2","3"])

    def test_cannot_manufacture_a_completion(self):
        with self.assertRaises(ValueError):
            step(self.s,"advance","发布成功","先发布吧",role="user")
        with self.assertRaises(ValueError):
            step(self.branch,"reported_done","完成任务","全部测试通过")
        with self.assertRaises(ValueError):
            step(self.s,"branch_open","补查","检查屏幕",rel="support",target="4",affected=[])
        with self.assertRaises(ValueError):
            step(self.s,"keep","","用户临时插问",intent="revise",goal="别的任务")
        s = step(self.branch,"keep","","其他插问",rel="side")
        self.assert_returned(self.branch_step(s,"branch_return"))

    def test_plan_pinned(self):
        s=initial()
        bind_plan(s,(2,["检查布局","检查坐标","测试"]))
        s=step(s,"branch_open","补查布局","检查左右边距",rel="support",
               target=s["past"][0]["at"],affected=[])
        self.assertEqual(project(s)["stages"][-1]["label"],"检查坐标")
        bind_plan(s,(3,["检查布局","检查坐标","测试"]))
        self.assertNotIn("branch",s)
        with self.assertRaises(ValueError):
            step(s,"advance","多做一步","擅自推进任务")

    def test_editing_future_plan_keeps_review_and_return_ids(self):
        s=initial()
        bind_plan(s,(3,["调研","实现","联调","测试"]))
        anchor=s["past"][0]["at"]
        s=step(s,"branch_open","补查缩放","检查混合分辨率",rel="support",target=anchor,affected=[])
        before=deepcopy(s["branch"])
        changed=(3,["调研","实现","联调","验收","发布"])
        self.assertTrue(matches_plan(s,changed))
        bind_plan(s,changed)
        self.assertEqual(s["branch"],before)
        self.assertEqual(project(s)["stages"][-1]["label"],"联调")
        self.assertEqual(project(s)["branch"]["anchor"],1)
        bind_plan(s,(3,["新需求","新实现","验收","发布"]))
        self.assertNotIn("branch",s)
        self.assertEqual(s["closed"][-1]["phase"],"superseded")
        self.assertNotIn("reviewResult",str(project(s)))

    def test_review_result_follows_origin_after_advancing_edited_plan(self):
        s=initial()
        bind_plan(s,(3,["调研","实现","联调","测试"]))
        anchor=s["past"][0]["at"]
        s=step(s,"branch_open","补查缩放","检查混合分辨率",rel="support",target=anchor,affected=[])
        steps=["调研","实现","联调","验收","发布"]
        bind_plan(s,(3,steps))
        s=self.branch_step(s,"branch_return")
        bind_plan(s,(4,steps))
        self.assertEqual(s["past"][0]["at"],anchor)
        self.assertIn("reviewResult",project(s)["stages"][0])
        bind_plan(s,(4,["新调研"]+steps[1:]))
        self.assertNotIn("reviewResult",str(project(s)))

    def test_goal_revision_and_new_topic(self):
        s=step(initial(),"keep","","修正导出",role="user",goal="修正导出",intent="start")
        s=step(s,"keep","","仅修复列宽",role="user",goal="修复导出列宽",intent="revise")
        self.assertEqual(s["original"],"修正导出")
        self.assertEqual(s["goal"],"修复导出列宽")
        e=event(3,"再开一个任务","user")
        new,old=apply(s,[e],[decision(e,intent="new",goal="新任务")],lambda x,n:bool(x))
        self.assertEqual(old,[s])
        self.assertNotEqual(new["topic"],s["topic"])
        self.assertEqual(len(new["recent"]),1)

    def test_invalid_search_format(self):
        for ids in ([-1],[0,0],[1],[False],["0"],"0",[0,1,2,3,4]):
            with self.assertRaises(ValueError):
                selection(dict(query="search",ids=ids),[{"id":5}],lambda x,n:True)


class ProjectFlow(unittest.TestCase):
    def setUp(self):
        self.rows=project_episode()
        self.states=[initial()]
        for _,e,g in self.rows:
            self.states.append(apply(self.states[-1],[e],[g],lambda x,n:0<len(x)<=n)[0])

    def test_local_tasks_keep_the_parent_and_are_not_past_reviews(self):
        for n in range(16,25):
            s=self.states[n]
            v=project(s)
            self.assertEqual(v["main"],dict(step=5,count=7))
            self.assertEqual(len([r for r in v["stages"] if not r.get("review")]),7)
            self.assertNotIn("quote",str(v))
        v=project(self.states[17])
        self.assertEqual(v["branch"],dict(anchor=5,returnStep=5,kind="task",phase="active"))
        self.assertEqual(v["stages"][4]["reviewState"],"paused")
        self.assertEqual(project(self.states[18]),project(self.states[19]))
        self.assertEqual(self.states[20]["branch"]["phase"],"waiting")
        self.assertNotIn("branch",self.states[22])
        self.assertIn("重复计时",project(self.states[22])["stages"][4]["taskResult"])
        self.assertIn("重叠",project(self.states[24])["stages"][4]["taskResult"])
        self.assertEqual(len(self.states[24]["closed"]),5)
        self.assertEqual(self.states[24]["node"]["at"],"P01-16")
        self.assertEqual(search_input(self.states[17],[],[])["review"]["kind"],"task")
        self.assertEqual(context(self.states[24],[],[])["project"]["step"],5)
        self.assertEqual(len(context(self.states[24],[],[])["project"]["next"]),2)
        self.assertEqual(project(self.states[14])["branch"]["anchor"],2)
        self.assertEqual(project(self.states[14])["main"]["step"],4)
        self.assertEqual(self.states[-1]["status"],"reported")

    def test_question_or_side_idea_cannot_clear_an_active_branch(self):
        active=self.states[17]
        s=active
        for role,text,rel in (("user","打印机双面模式是什么？","side"),
                              ("assistant","双面打印可以节省纸张。","side"),
                              ("user","那刚才的呢？","unclear"),
                              ("user","重复计时是什么意思？","dialogue")):
            s=step(s,"keep","",text,role,rel=rel)
        self.assertEqual({**s,"recent":active["recent"]},active)
        s=step(s,"keep","","以后考虑另做一款销售报表","user",rel="side",
               goal="做一款销售报表",intent="candidate")
        origin=context(s,[],[])["sideCandidate"]["origin"]
        self.assertEqual(project(s),project(active))
        self.assertEqual(s["goal"],active["goal"])
        self.assertEqual(s["facts"],active["facts"])
        before=deepcopy(s["sideCandidate"])
        s=step(s,"keep","","打印机怎么选？","user",rel="side")
        self.assertEqual(s["sideCandidate"],before)
        dropped=step(s,"keep","","暂时放弃销售报表","user",rel="side",intent="discard")
        self.assertNotIn("sideCandidate",dropped)
        self.assertEqual(project(dropped),project(active))
        e=event("new","开始独立设计销售报表并完成导出测试","user")
        out=decision(e,intent="new",goal="实现并验证销售报表导出",fromCandidate=origin)
        for bad in (dict(out,relation="side"),dict(out,fromCandidate="stale")):
            with self.assertRaises(ValueError):
                apply(s,[e],[bad],lambda x,n:True)
        promoted,archived=apply(s,[e],[out],lambda x,n:True)
        self.assertEqual(promoted["brief"],before)
        self.assertNotIn("打印机",str(promoted))
        self.assertNotIn("工时",str(promoted))
        self.assertEqual(project(archived[0]),project(active))
        self.assertIsNone(project(promoted))

    def test_only_active_related_work_can_open_a_subtask(self):
        s=self.states[16]
        _,action,out=self.rows[16]
        for rel in ("side","dialogue","unclear","main"):
            with self.assertRaises(ValueError):
                apply(s,[action],[dict(out,relation=rel)],lambda x,n:True)
        for e in (dict(action,role="user"),dict(action,kind="question")):
            with self.assertRaises(ValueError):
                apply(s,[e],[out],lambda x,n:True)
        e=event("q","另外，什么是销售报表？","user","question")
        with self.assertRaises(ValueError):
            apply(s,[e],[decision(e,intent="new",goal="制作销售报表")],lambda x,n:True)

    def test_candidate_remembers_need_but_does_not_authorize_a_plan(self):
        s=step(initial(),"keep","","切换项目经常漏记工时","user",
               intent="candidate",goal="解决切换项目时漏记工时的问题")
        for i in range(15):
            s=step(s,"keep","",f"建议做桌面助手，方案{i}",rel="support")
        self.assertIsNone(project(s))
        self.assertFalse(s["goal"])
        self.assertNotIn("切换项目",str(s["recent"]))
        self.assertIn("切换项目",context(s,[],[])["candidate"]["notes"][0]["quote"])
        bind_plan(s,(1,["建议先调研","然后开发"]))
        self.assertIsNone(project(s))
        for action in (lambda:step(s,"focus","启动开发","已启动开发"),
                       lambda:step(s,"keep","","建议开发",goal="开发产品",intent="start"),
                       lambda:step(s,"keep","","好","user",roadmap=[])):
            with self.assertRaises(ValueError):
                action()
        changed=step(s,"keep","","另一个想法","user",intent="replace",goal="做绘图工具")
        self.assertNotIn("工时",str(changed))
        dropped=step(changed,"keep","","放弃这个想法","user",intent="discard")
        self.assertNotIn("绘图",str(dropped))
        self.assertNotIn("candidate",dropped)
        active=step(s,"keep","","就做这个，先调研","user",intent="start",goal="设计防止工时漏记的助手")
        active=step(active,"focus","访谈开发者","核实造成漏记的场景")
        self.assertEqual(len(project(active)["stages"]),1)
        self.assertNotIn("candidate",active)
        self.assertIn("切换项目",context(active,[],[])["brief"]["goal"])

    def test_only_user_can_set_replace_or_clear_future_even_on_a_branch(self):
        s=self.states[17]
        next_step=dict(label="检查本机 工时记录",detail="比对本机保存的工时。")
        for action in (lambda:step(s,"keep","","建议核对工时",roadmap=[next_step]),
                       lambda:step(s,"keep","","要检查工时吗？","user",roadmap=[next_step]),
                       lambda:step(self.states[1],"focus","访谈开发者","核对漏记场景",roadmap=[next_step])):
            with self.assertRaises(ValueError):
                action()
        changed=step(s,"keep","","下一步改为检查本机工时记录","user",nextStep=next_step)
        self.assertEqual(project(changed)["stages"][-2:], [next_step,s["future"][1]])
        self.assertEqual(context(changed,[],[])["project"]["next"],[next_step,s["future"][1]])
        cleared=step(changed,"keep","","取消后续计划","user",roadmap=[])
        for field in ("node","past","branch","closed","goal"):
            self.assertEqual(s[field],cleared[field])
        self.assertEqual(len(project(cleared)["stages"]),project(cleared)["step"])
        self.assertEqual(context(cleared,[],[])["project"]["next"],[])
        legacy=deepcopy(s)
        legacy.pop("futureSource")
        self.assertEqual(project(legacy),project(cleared))
        self.assertEqual(context(legacy,[],[])["project"]["next"],[])

    def test_open_ended_project_can_start_without_a_planned_successor(self):
        s=step(initial(),"keep","","做一款工时助手","user",intent="start",goal="开发工时助手")
        s=step(s,"focus","调研漏记原因","访谈开发者，了解漏记工时的场景。",roadmap=[])
        self.assertEqual(len(project(s)["stages"]),1)
        self.assertEqual(context(s,[],[])["project"]["next"],[])
        nxt=dict(label="实现工时补记",detail="在桌面端加入补记功能。")
        s=step(s,"keep","","接下来实现工时补记","user",roadmap=[nxt])
        self.assertEqual(project(s)["stages"][1],nxt)
        e=event(4,"访谈已完成，正在实现补记")
        out=decision(e,"advance",nxt["label"],"正在实现补记。",completed="访谈已完成")
        out["quote"]="正在实现补记"
        after=apply(s,[e],[out],lambda x,n:True)[0]
        self.assertEqual(project(after)["step"],2)
        self.assertEqual(len(project(after)["stages"]),2)

    def test_stage_change_requires_the_next_phase_and_two_pieces_of_evidence(self):
        s=self.states[16]
        _,e,out=self.rows[24]
        for invalid in (dict(out,label="直接发布"),dict(out,completed="未提供的证据"),
                        dict(out,completed=out["quote"]),dict(out,relation="support"),
                        dict(out,effect="reported_done"),dict(out,roadmap=[])):
            with self.subTest(invalid=invalid),self.assertRaises(ValueError):
                apply(s,[e],[invalid],lambda x,n:True)
        for action in ("advance","reported_done"):
            with self.assertRaises(ValueError):
                step(s,action,"直接发布","补记已经实现。")
        with self.assertRaises(ValueError):
            apply(s,[dict(e,text="开发尚未完成，"+out["quote"])],
                  [dict(out,completed="开发尚未完成")],lambda x,n:True)
        prev=step(s,"update",s["node"]["label"],"桌面计时和手动补记已经打通")
        nxt=apply(prev,[dict(e,text=out["quote"])],[out],lambda x,n:True)[0]
        self.assertEqual(project(nxt)["main"],dict(step=6,count=7))

    def test_new_checklists_and_ambiguous_inputs_cannot_replace_the_roadmap(self):
        s=deepcopy(self.states[17])
        bind_plan(s,(2,["找问题","改逻辑","跑测试"]))
        self.assertEqual(s,self.states[17])
        self.assertEqual(project(s,[dict(label="改逻辑",detail="临时计划")]),project(s))
        for i in (9,11,23,25):
            _,e,g=self.rows[i-1]
            with self.subTest(i=i),self.assertRaises(ValueError):
                apply(s,[e],[g],lambda x,n:True)
        _,e,g=self.rows[16]
        with self.assertRaises(ValueError):
            apply(self.states[16],[e],[dict(g,target="P01-05")],lambda x,n:True)
        self.assertEqual(project(step(s,"keep","","嗯？","user",rel="unclear")),project(s))

    def test_scope_revision_preserves_current_and_completed_phases(self):
        s=self.states[16]
        changed=step(s,"keep","","先做本地验收，不上线","user",goal="本地交付工时助手",intent="revise",
                     roadmap=[dict(label="本机验收 计时功能",detail="完成本地测试后交付。")])
        self.assertEqual(changed["past"],s["past"])
        self.assertEqual(changed["node"],s["node"])
        self.assertEqual(project(changed)["main"],dict(step=5,count=6))
        new=step(s,"keep","","改做一个独立项目","user",intent="new",goal="设计独立海报")
        self.assertNotIn("roadmap",new)
        self.assertIsNone(project(new))
        _,e,g=self.rows[0]
        for future in (g["roadmap"]*2,[g["roadmap"][0]]*2,
                       [dict(label="错误",detail="错误")],[dict(label="敏感",detail="地址",raw="extra")]):
            with self.assertRaises(ValueError):
                apply(initial(),[e],[dict(g,roadmap=future)],lambda x,n:True)


class FixtureCloud:
    project="offline-project"

    def __init__(self):
        self.rows={}
        self.facts={}
        self.calls=[]

    def retry_deletes(self):
        pass

    def schedule_delete(self,grants):
        for key,item in list(self.rows.items()):
            if item["grant"] in map(digest,grants):
                del self.rows[key]
                self.facts={k:v for k,v in self.facts.items() if k[0]!=key}

    def rpc(self,op,**data):
        data=deepcopy(data)
        self.calls.append((op,data))
        key=data["session"]
        row=self.rows.get(key,{})
        if op=="load":
            return deepcopy(row)
        if op=="commit":
            if row.get("version",0)!=data["version"]:
                return False
            data["version"]+=1
            self.rows[key]=data
            for topic in data["topics"]:
                self.facts.setdefault((key,topic["topic"]),[]).extend(topic["facts"])
            return True
        facts=self.facts.get((key,data["topic"]),[])
        if op=="catalogue":
            ids=list(range(len(facts),0,-1))
            if len(ids)>128:
                ids=ids[:127]+[1]
            return [dict(id=i,title=facts[i-1]["label"],kind=facts[i-1]["kind"],
                         hint=facts[i-1]["text"][:64]) for i in ids]
        if op=="fetch":
            return [dict(at=facts[i-1]["at"],label=facts[i-1]["label"],text=facts[i-1]["text"])
                    for i in data["ids"] if 0<i<=len(facts)]
        raise AssertionError(op)


class Memory(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home=Path(tmp.name)
        self.cfg=Connections(self.home,fixture_env(),"linux","fixture")
        self.cfg.env["TODA_KAON_SEARCH_MODEL"]="fixture/search"
        self.cfg.memory=self.cloud=FixtureCloud()
        self.store=ChatStore(self.home/"chat.db")
        self.setup_rail()
        self.task=dict(id="turn-1",agentId="codex",captainId="01-curious",
                       startedAt=1,status="Running",title="test")
        self.act=Activity(self.store,"Captain-1","turn-1",source="codex",session="hidden-native-id")
        self.log=[]
        self.search=lambda data:dict(query="负数的舍入规则",ids=[0])
        self.inference=lambda data:[decision(e,"focus","核对金额","逐条核对负数的舍入。") for e in data["events"]]
        def mock(_,unused,payload,**kwargs):
            prompt,request=payload["messages"]
            context=json.loads(request["content"])
            name="search" if prompt["content"]==SEARCH else "summarize"
            self.log.append((name,context,payload["model"]))
            value=(self.search if name=="search" else self.inference)(context)
            return response("kaon",len(self.log),json.dumps(value,ensure_ascii=False))
        patcher=patch("notch_providers.invoke",side_effect=mock)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.grant(True)

    def setup_rail(self):
        self.rail=StageSummaries(self.cfg)
        self.flow=self.rail.dialogue
        self.store.progress_feed=self.flow

    def grant(self,on):
        before=self.cfg.allowed()
        self.cfg.save(dict(version="fixture",revision=before["revision"],progress=["codex"],
                           language="zh",usage=["kaon"],codexTasks=True,codexChat=True,
                           dialogueSources=["codex"] if on else []))
        self.flow.revoke(before,self.cfg.allowed())

    def read(self,visible=True,session="hidden-native-id"):
        for buf in list(self.flow.buffers.values()):
            buf["due"]=0
        batch=dict(tasks=[self.task],cursor=0)
        tag="Captain-"+str(int(self.task["captainId"][:2]))
        self.rail.project(batch,tag if visible else None,"zh-Hans",
                          self.store,{self.task["id"]:session})
        return batch["tasks"][0].get("progress")

    def settle(self):
        until=time.monotonic()+3
        while self.flow.busy and time.monotonic()<until:
            time.sleep(.003)
        self.assertFalse(self.flow.busy)

    def warm(self):
        self.act.reply("刚才的负数要逐项取整")
        self.read()
        self.settle()
        self.assertEqual(self.read()["step"],1)
        self.assertEqual(len(self.log),1)

    def test_candidate_across_polls_restart_turn_and_checklists(self):
        self.task["progress"]=dict(step=1,steps=["访谈","开发"])
        self.rail.lookup=lambda *a,**k:self.fail("candidate exposed a checklist")
        self.act.observe("user","我切换项目总会漏记工时，记录留在本机")
        self.act.reply("建议做一个桌面助手")
        def candidate(data):
            first,second=data["events"]
            return [decision(first,goal="解决工时漏记，数据留在本机",intent="candidate"),
                    decision(second,rel="support")]
        self.inference=candidate
        self.assertIsNone(self.read())
        self.settle()
        self.assertIsNone(self.read())
        self.assertEqual(len(self.log),1)
        saved=next(iter(self.cloud.rows.values()))["state"]
        self.assertIn("本机",saved["candidate"]["goal"])
        self.assertIsNone(saved["node"])
        self.setup_rail()
        self.task.update(id="turn-2",captainId="02-ardent")
        self.act.scope="turn-2"
        self.act.observe("user","就按这个做吧")
        self.act.reply("正在访谈开发者")
        def promote(data):
            first,second=data["events"]
            self.assertIn("本机",data["candidate"]["goal"])
            self.assertEqual(data["candidate"]["notes"][-1]["role"],"assistant")
            return [decision(first,intent="start",goal="制作本机工时助手"),
                    decision(second,"focus","核对漏记场景","正在访谈开发者。")]
        self.inference=promote
        self.assertIsNone(self.read())
        self.settle()
        self.assertEqual([s["label"] for s in self.read()["stages"]],["核对漏记场景"])
        self.assertEqual(len(self.log),2)

    def test_previous_turn_before_first_poll_is_context_only(self):
        self.act.observe("user","希望能离线记录工时")
        self.act.reply("可以做桌面计时器")
        self.task["id"]=self.act.scope="turn-2"
        self.act.observe("user","好，开始做吧")
        self.inference=lambda data:[decision(data["events"][0],intent="start",goal="制作离线计时器")]
        self.read()
        self.settle()
        data=self.log[0][1]
        self.assertEqual([e["text"] for e in data["events"]],["好，开始做吧"])
        self.assertEqual([e["text"] for e in data["recent"]],["希望能离线记录工时","可以做桌面计时器"])

    def test_project_survives_restoration_and_an_agents_short_checklist(self):
        self.rail.lookup=lambda *args,**kwargs:None
        self.task["progress"]=dict(step=1,steps=["准备采访","整理笔记"])
        _,start,g=project_episode()[0]
        self.act.observe("user",start["text"])
        self.act.reply("正在访谈开发者")
        def start_project(data):
            user,work=data["events"]
            return [decision(user,intent="start",goal=g["goal"],roadmap=g["roadmap"]),
                    decision(work,"focus","访谈开发者 核实漏记原因","记录工时遗漏场景")]
        self.inference=start_project
        self.read()
        self.settle()
        self.assertEqual(self.read()["main"],dict(step=1,count=7))
        self.rail.lookup=lambda *args,**kwargs:self.fail("short checklist displaced the project")
        self.task["progress"]=dict(step=2,steps=["试录","排查录音问题"])
        self.assertEqual(self.read()["main"]["count"],7)
        self.task["progress"]=dict(step=1,steps=["本机检查"]*17)
        self.assertEqual(self.read()["main"]["count"],7)
        self.task["progress"]=dict(step=2,steps=["试录","排查录音问题"])
        self.inference=lambda d:[decision(d["events"][0],"branch_task","访谈时排查 录音故障",
            "正在确认访谈录音是否漏掉声音。","support",target=d["node"]["at"],affected=[])]
        self.act.reply("正在排查录音故障。")
        self.read()
        self.settle()
        v=self.read()
        self.assertEqual(v["branch"]["kind"],"task")
        self.assertEqual(self.log[-1][1]["agentStep"],"排查录音问题")
        self.setup_rail()
        self.read()
        self.settle()
        self.assertEqual(self.read(),v)
        self.task.pop("progress")
        self.assertEqual(self.read(),v)

    def test_plan_poll_keeps_closed_review_without_more_messages_or_inference(self):
        # Independent plan wording may legitimately change. Only count dialogue calls.
        self.rail.lookup=lambda *args,**kwargs: None
        self.task["progress"]=dict(step=3,steps=["调研","实现","联调","测试"])
        self.act.reply("检查混合分辨率")
        self.inference=lambda data:[decision(data["events"][0],"branch_open","补查缩放",
            "检查混合分辨率","support",target=data["past"][0]["at"],affected=[])]
        self.read()
        self.settle()
        self.assertEqual(self.read()["branch"]["anchor"],1)
        self.act.reply("两种缩放都可以贴边")
        self.inference=lambda data:[decision(data["events"][0],"branch_return","缩放通过",
            "两种缩放都可以贴边","support",target=data["branch"]["id"],affected=[])]
        self.read()
        self.settle()
        self.assertEqual(self.read()["stages"][0]["reviewResult"],"两种缩放都可以贴边")
        calls=len(self.log)
        self.task["progress"]=dict(step=4,steps=["调研","实现","联调","验收","发布"])
        rail=self.read()
        self.assertEqual(rail["step"],4)
        self.assertEqual(rail["stages"][0]["reviewResult"],"两种缩放都可以贴边")
        self.task["progress"]["steps"][0]="新调研"
        self.assertNotIn("reviewResult",str(self.read()))
        self.assertEqual(len(self.log),calls)

    def test_model_selected_evidence_across_turns_restart_and_captain(self):
        self.warm()
        self.setup_rail()
        self.task.update(id="turn-2",captainId="02-new")
        self.act.tag="Captain-2"
        self.act.scope="turn-2"
        self.act.observe("user","之前那个退款是怎么处理的？")
        self.inference=lambda data:[decision(data["events"][0],rel="dialogue")]
        self.assertIsNone(self.read())
        self.settle()
        self.assertEqual(self.read()["step"],1)
        self.assertEqual([r[0] for r in self.log],["summarize","search","summarize"])
        self.assertEqual(self.log[1][2],"fixture/search")
        self.assertIn("逐项取整",self.log[2][1]["retrieved"][0]["text"])
        self.assertNotIn("hidden-native-id",str(self.log))
        stored=next(iter(self.cloud.rows.values()))
        self.assertEqual(stored["search"]["matched"],[1])
        self.assertEqual(stored["search"]["query"],"负数的舍入规则")
        self.assertNotIn("hidden-native-id",str(self.cloud.calls))
        self.assertIsNone(self.read(session="another-session"))
        self.assertEqual(len(self.log),3)
        self.grant(False)
        self.assertFalse(self.cloud.rows or self.cloud.facts)

    def test_redaction_before_queue_search_summary_and_supabase_commit(self):
        self.warm()
        self.act.observe("user","请验证 audit_notes.py 和 test.css，联系 sample@example.invalid。\n"
                          "密码：example-value\n```js\nprint('hidden-block')\n```\n只在本机测试。")
        saved=next(iter(self.flow.buffers.values()))
        queued=saved["events"][0]["text"]
        for marker in ("[FILE]","[EMAIL]","[CODE]","[PRIVATE]","只在本机测试"):
            self.assertIn(marker,queued)
        self.inference=lambda data:[decision(data["events"][0],intent="revise" if data["goal"] else "start",
                                               goal="仅在本机测试样式")]
        self.read()
        self.settle()
        self.assertEqual([r[0] for r in self.log],["summarize","search","summarize"])
        self.assertEqual(self.log[-2][1]["messages"][0]["text"],queued)
        self.assertEqual(self.log[-1][1]["events"][0]["text"],queued)
        last=next(iter(self.cloud.rows.values()))
        self.assertEqual(last["state"]["recent"][-1]["text"],queued)
        self.assertIn("[FILE]",last["topics"][0]["facts"][-1]["text"])
        for raw in ("audit_notes","test.css","sample@","example-value","hidden-block"):
            self.assertNotIn(raw,repr((self.log,self.cloud.calls,saved)))

    def test_legacy_history_is_sanitized_on_reload_and_on_retrieval(self):
        self.warm()
        old=next(iter(self.cloud.rows.values()))["state"]
        old["goal"]="修复 previous.py"
        old["node"]["detail"]="请联系 legacy@example.invalid"
        old["recent"][0]["text"]="读取 /Users/Personal/report.txt"
        fact=next(iter(self.cloud.facts.values()))[0]
        fact.update(label="检查 previous.py",text="记录 oldfile.sql 的结果")
        self.setup_rail()
        self.cloud.calls.clear()
        self.log.clear()
        self.act.observe("user","刚才的检查结果呢？")
        self.inference=lambda data:[decision(data["events"][0],rel="dialogue")]
        self.read()
        self.settle()
        self.assertEqual([r[0] for r in self.log],["search","summarize"])
        self.assertIn("[FILE]",self.log[0][1]["catalogue"][0]["hint"])
        self.assertIn("[FILE]",self.log[1][1]["retrieved"][0]["text"])
        for raw in ("previous.py","legacy@","Personal","oldfile.sql"):
            self.assertNotIn(raw,repr((self.log,self.cloud.calls)))

    def test_untrusted_model_cannot_persist_or_invent_private_text(self):
        self.act.reply("已修改 internal.py，进入测试")
        self.inference=lambda data:[decision(data["events"][0],"focus","验证修改","测试 invented.py")]
        self.read()
        self.settle()
        self.assertEqual(len(self.log),2)
        self.assertFalse(self.cloud.rows)
        self.assertNotIn("internal.py",repr(self.log))
        self.assertEqual(self.log[0][1],self.log[1][1])

    def test_truncate_after_scrubbing_and_preserve_short_replies(self):
        self.act.observe("user","8","choice")
        self.act.observe("assistant","当前在验证。\n```\n"+"hidden fragment\n"*180+"\n```\n等待选择。")
        buf=next(iter(self.flow.buffers.values()))
        self.assertEqual([e["text"] for e in buf["events"]],["8","当前在验证。 [CODE] 等待选择。"])

    def test_no_auth_no_private_data_or_replay(self):
        self.grant(False)
        self.act.observe("user","不允许发送的内容")
        self.grant(True)
        for text in ("密码 private", "https://example.invalid", "read /private/path", "cookie=value", "   "):
            self.act.observe("user",text)
        self.assertFalse(self.flow.buffers)
        self.act.observe("user","检查金额",uid="m")
        self.act.observe("user","检查金额",uid="m")
        self.assertEqual(len(next(iter(self.flow.buffers.values()))["events"]),1)
        self.read(False)
        self.assertEqual(self.log,[])
        self.inference=lambda data:[decision(data["events"][0],intent="start",goal="检查金额")]
        self.read()
        self.settle()
        self.assertNotIn("不允许发送",repr(self.log))

    def test_reject_cross_session_and_invalid_search(self):
        self.warm()
        key=self.flow.identity("codex","hidden-native-id",self.cfg.allowed())
        fact=self.flow.ledger.catalogue(key,self.flow.ledger.load(key)[3]["topic"])[0]["id"]
        with self.assertRaises(ValueError):
            self.flow.ledger.fetch(key,"other-topic",[fact])
        self.search=lambda data:dict(query="退款",ids=[9999])
        self.act.reply("我要重新计算")
        self.read()
        self.settle()
        for _ in range(4):
            self.assertEqual(self.read()["step"],1)
        self.assertEqual([r[0] for r in self.log],["summarize","search","search"])
        self.assertEqual(self.log[-1][2],KAON_FALLBACK)

    def test_revocation_between_search_and_summary(self):
        self.warm()
        entered=threading.Event()
        release=threading.Event()
        def pause(data):
            entered.set()
            release.wait(2)
            return dict(query="只查看当前任务",ids=[0])
        self.search=pause
        self.act.reply("重新确认负数")
        self.read()
        self.assertTrue(entered.wait(2))
        self.grant(False)
        release.set()
        self.settle()
        self.assertEqual(len(self.log),2)
        self.assertIsNone(self.read())

    def test_rebind_during_retrieval_cancels_inference(self):
        self.warm()
        entered,release=threading.Event(),threading.Event()
        def wait_for_rebind(data):
            entered.set()
            release.wait(2)
            return dict(query="原任务",ids=[0])
        self.search=wait_for_rebind
        self.act.reply("继续复核历史范围")
        self.read()
        self.assertTrue(entered.wait(2))
        self.assertIsNone(self.read(session="different-session"))
        release.set()
        self.settle()
        self.assertEqual([n for n,_,_ in self.log],["summarize","search"])
        self.assertEqual([op for op,_ in self.cloud.calls].count("commit"),1)

    def test_no_retry_for_denied_search(self):
        self.warm()
        def denied(data):
            raise ChatError(401,"model_auth")
        self.search=denied
        self.act.reply("继续检查")
        self.read()
        self.settle()
        self.assertEqual(len(self.log),2)

    def test_native_message_time_gate(self):
        path=self.home/"messages.jsonl"
        path.touch()
        tail=ReplyTail(path)
        start=self.cfg.allowed()["dialogueSince"]["codex"]
        lines=[dict(timestamp=start+offset,type="event_msg",payload=dict(type="user_message",message=text))
               for offset,text in [(-20,"历史输入"),(10,"当前输入")]]
        path.write_text("".join(json.dumps(line)+"\n" for line in lines))
        tail.poll(SimpleNamespace(activity=self.act))
        self.assertEqual([e["text"] for e in next(iter(self.flow.buffers.values()))["events"]],["当前输入"])
        self.act.reply("旧回答",observed_at=start-10)
        self.assertEqual(len(next(iter(self.flow.buffers.values()))["events"]),1)
        record=Record("claude","example",path,(0,0))
        # File modification times cannot prove that historical rows are new.
        row=dict(type="user",sessionId="example",message={"content":"历史输入"})
        record.read(row,0,start+100,True,start)
        self.assertEqual([i[0] for i in record.events],["start"])
        record.read(dict(row,timestamp=start+10),1,start+100,True,start)
        self.assertEqual(record.events[-1],("prompt","历史输入",start+10))
        record.read(dict(row,type="assistant",timestamp=start-10),2,start+100,True,start)
        self.assertEqual(record.events[-1][-1],start-10)

    def test_structured_question_and_choices_survive_filtering(self):
        self.act.question([dict(question="按什么范围统计？",options=[dict(label="按天"),dict(label="按周")])])
        self.act.observe("user","第二个","choice")
        events=next(iter(self.flow.buffers.values()))["events"]
        self.assertEqual([e["kind"] for e in events],["question","choice"])
        self.assertIn("按周",events[0]["text"])
        self.assertEqual(model_json('```json\n{"query":"","ids":[]}\n```'),dict(query="",ids=[]))
        with self.assertRaises(ValueError):
            model_json('extra text {"query":"","ids":[]}')

    def test_bad_grant_is_not_active(self):
        state=json.loads(self.cfg.path.read_text())
        state.pop("dialogueSince")
        self.cfg.path.write_text(json.dumps(state))
        self.act.observe("user","不要传递这个输入")
        self.assertNotIn("dialogueGrants",self.cfg.allowed())
        self.assertFalse(self.flow.buffers)

    def test_long_catalogue_uses_only_model_choices(self):
        key=self.flow.identity("codex","hidden-native-id",self.cfg.allowed())
        state=initial()
        state["facts"]=[dict(at="origin",kind="focus",label="初始结论",text="按商品逐行取整")]
        for i in range(160):
            state["facts"].append(dict(at="node",kind="context",label="其他进展",text="进度"+str(i)))
        self.assertTrue(self.flow.ledger.commit(key,"g","before",0,"zh-Hans",state,[],"codex"))
        def search(data):
            rows=data["catalogue"]
            self.assertEqual(len(rows),128)
            self.assertEqual(rows[-1]["title"],"初始结论")
            return dict(query="负数规则",ids=[127,0])
        self.search=search
        self.act.reply("先看退款时如何舍入")
        self.read()
        self.settle()
        self.assertEqual([e["text"] for e in self.log[-1][1]["retrieved"]],["按商品逐行取整","进度159"])
        self.assertEqual(self.read()["step"],1)
        self.assertEqual(self.cloud.rows[key]["search"]["matched"],[1,161])

    def test_topic_switch_separates_batches_and_facts(self):
        def infer(data):
            self.assertEqual(len(data["events"]),1)
            e=data["events"][0]
            intent="start" if not data["goal"] else "new"
            return [decision(e,goal=e["text"],intent=intent)]
        self.inference=infer
        self.search=lambda _:dict(query="",ids=[])
        self.act.observe("user","修复退款")
        self.act.observe("user","安排旅行")
        for _ in range(2):
            self.read()
            self.settle()
        self.assertEqual([r[0] for r in self.log],["summarize","search","summarize"])
        self.act.reply("核对酒店")
        self.inference=lambda data:[decision(data["events"][0],"focus","核对酒店","检查旅行酒店的位置。")]
        self.read()
        self.settle()
        self.assertEqual([r[0] for r in self.log[-2:]],["search","summarize"])
        self.assertNotIn("退款",str(self.log[-2:]))
        change=[p for op,p in self.cloud.calls if op=="commit" and len(p["topics"])==2][0]
        self.assertEqual(change["topics"][0]["history"]["goal"],"修复退款")
        self.assertEqual(change["topics"][1]["goal"],"安排旅行")

    def test_invalid_reply_cannot_block_later_messages(self):
        self.inference=lambda data:[]
        self.act.reply("模型不应保留的无效节点")
        self.read()
        self.settle()
        for _ in range(3):
            self.assertIsNone(self.read())
        self.assertEqual(len(self.log),2)
        self.inference=lambda data:[decision(data["events"][0],"focus","检查金额","核对每张发票。")]
        self.act.reply("核对每张发票")
        self.read()
        self.settle()
        self.assertEqual(self.read()["step"],1)
        self.assertEqual(len(self.log),3)

    def test_cloud_consent_and_project_change(self):
        raw=json.loads(self.cfg.path.read_text())
        self.cloud.project="changed"
        self.assertNotIn("dialogueGrants",self.cfg.allowed())
        raw.pop("memoryProject")
        self.cfg.path.write_text(json.dumps(raw))
        self.cloud.project="offline-project"
        self.assertNotIn("dialogueGrants",self.cfg.allowed())
        self.cfg.memory=None
        self.assertNotIn("dialogueAgents",self.cfg.describe())
        with self.assertRaises(ValueError):
            self.grant(True)

    def test_network_failure_does_not_start_inference_or_persist_fallback(self):
        self.act.reply("临时断网")
        with patch.object(self.cloud,"rpc",side_effect=Unavailable):
            self.read()
            self.settle()
            self.read()
            self.settle()
        self.assertFalse(self.log or self.cloud.rows)
        self.assertFalse((self.cfg.path.parent/"progress.sqlite3").exists())

    def test_nonblocking_cloud_load_and_revoke(self):
        entered,release=threading.Event(),threading.Event()
        def stall(*a,**kw):
            entered.set()
            release.wait(2)
            return {}
        with patch.object(self.cloud,"rpc",side_effect=stall):
            self.act.reply("暂存消息")
            self.read()
            self.assertTrue(entered.wait(1))
            self.grant(False)
            release.set()
            self.settle()
            self.assertFalse(self.log or self.cloud.rows)

    def test_compare_and_swap(self):
        state=initial()
        db=Ledger(self.cloud)
        self.assertTrue(db.commit("s","g","t",0,"zh-Hans",state,[],"codex"))
        self.assertFalse(db.commit("s","g","t",0,"zh-Hans",state,[],"codex"))
        self.assertEqual(db.load("s")[0],1)

    def test_auth_rotation_restart_and_retry_deletion(self):
        cloud=Supabase(self.home,("example.invalid","fixture"))
        responses=[]
        def server(host,path,headers,payload):
            responses.append(path)
            if path.startswith("/auth/"):
                return 200,dict(user=dict(id="00000000-0000-0000-0000-000000000001"),
                                access_token="temporary",refresh_token="renew",expires_in=3600)
            if len(responses)==2:
                return 401,None
            return 200,True
        with patch("notch_supabase.post",side_effect=server):
            self.assertTrue(cloud.rpc("load",session="s"))
            self.assertEqual([x.split("?")[0] for x in responses[:3]],
                             ["/auth/v1/signup","/rest/v1/rpc/toda_progress_memory","/auth/v1/token"])
            self.assertNotIn("temporary",cloud.session.read_text())
            other=Supabase(self.home,("example.invalid","fixture"))
            self.assertTrue(other.rpc("load",session="s"))
            self.assertEqual(responses.count("/auth/v1/signup"),1)
            with patch.object(other,"rpc",side_effect=Unavailable):
                other.schedule_delete(["grant"])
                with other.delete_lock:
                    self.assertTrue(any(other.folder.glob("delete-*")))
            other.next_retry=0
            other.retry_deletes()
            with other.delete_lock:
                self.assertFalse(any(other.folder.glob("delete-*")))

    def test_cloud_config_rejects_privileged_key_and_arbitrary_host(self):
        env={"TODA_SUPABASE_URL":"https://example.invalid","TODA_SUPABASE_PUBLISHABLE_KEY":"sb_publishable_fixture_example"}
        self.assertIsNone(settings(self.home,env))
        env["TODA_SUPABASE_URL"]="https://"+"a"*20+".supabase.co"
        self.assertTrue(settings(self.home,env))
        env["TODA_SUPABASE_PUBLISHABLE_KEY"]="privileged"
        self.assertIsNone(settings(self.home,env))


if __name__=="__main__":
    unittest.main()
