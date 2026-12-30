"""No real inference, system credentials or user threads."""
import json
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from uuid import uuid4

from notch_codex import CodexChat, public_plan
from notch_connections import Connections
from notch_providers import PROVIDERS, ChatError
from notch_stages import LOCALES, StageSummaries, parse, plan
from test_notch_providers import response, fixture_env


class StagesTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.cfg = Connections(Path(tmp.name), fixture_env(),
                               "linux", "test")
        self.rail = StageSummaries(self.cfg)
        self.task = dict(id="private-id", agentId="codex", captainId="01-curious", startedAt=1,
                         status="Running", title="private-title", modifiedFiles=["private-file"],
                         progress=dict(step=1, steps=["检查布局", "验证居中"]))
        self.text = json.dumps([dict(id=0, label="查布局", detail="检查界面布局。"),
                                dict(id=1, label="验居中", detail="检查当前节点是否居中。")])
        patcher = patch("notch_providers.invoke",return_value=response("qwen",1,self.text))
        self.invoke = patcher.start()
        self.addCleanup(patcher.stop)

    def grant(self, key="qwen", progress=True):
        self.cfg.summary_provider = key
        self.cfg.save(dict(revision=self.cfg.read()["revision"],version="test",language="zh",
                           progress=["codex"] if progress else [],usage=[key] if key else []))

    def project(self, selected="Captain-1", language="zh-Hans"):
        batch = dict(tasks=[self.task])
        self.rail.project(batch,selected,language)
        return batch["tasks"][0]["progress"], batch["taskRevision"]

    def settle(self):
        deadline = time.monotonic()+2
        while self.rail.busy and time.monotonic()<deadline:
            time.sleep(.005)
        self.assertFalse(self.rail.busy)

    def test_local_grant_survives_new_route_without_sharing_plans(self):
        self.grant(key="")
        self.cfg.summary_provider="qwen"
        self.assertEqual(self.cfg.allowed()["progress"],["codex"])
        self.assertEqual(self.project()[0]["stages"][0]["label"],"检查布局")
        self.settle()
        self.invoke.assert_not_called()
        self.grant("qwen")
        self.project()
        self.settle()
        self.invoke.assert_called_once()

    def test_private_action_summary_caching_and_rate_limit(self):
        from notch_chat_store import ChatStore
        from notch_activity import Activity
        db = ChatStore(self.cfg.home / "chat.db")
        self.task.pop("progress")
        owner = "Captain-1"
        act = Activity(db, owner, self.task["id"])
        act.reply("正在检查任务列表。private full text")
        act.tool("apply_patch")
        act.reply("正在修改头像。private name")
        Activity(db, owner, "another").reply("正在检查数据库。")
        Activity(db, "Captain-2", self.task["id"]).reply("正在检查数据库。")
        db.append(dict(author=owner, text="nope"),
                  activity=dict(scope=self.task["id"],action="invalid",topic="private"))
        def show(selected=owner):
            batch = dict(tasks=[self.task], cursor=db.read(0)["cursor"])
            self.rail.project(batch, selected, "zh-Hans", db)
            self.settle()
            return batch["tasks"][0].get("progress")
        self.assertIsNone(show())
        self.grant("kaon")
        self.assertIsNone(show(None))
        self.assertIsNone(show("Captain-2"))
        self.invoke.assert_not_called()
        self.assertIsNone(show())
        payload = self.invoke.call_args.args[2]
        rows = json.loads(payload["messages"][1]["content"])
        self.assertEqual([v["text"] for v in rows], ["正在检查 · 任务列表", "正在修改 · 头像"])
        self.assertNotIn("private", str(payload))
        self.assertEqual(show()["step"], 2)
        self.invoke.assert_called_once()
        act.tool("run_tests")
        self.assertIsNone(show())
        self.invoke.assert_called_once()
        self.grant(progress=False)
        self.assertIsNone(show())
        self.invoke.assert_called_once()

    def test_scoped_desktop_consent(self):
        self.cfg.summary_provider = "kaon"
        self.cfg.save(dict(revision=self.cfg.read()["revision"], version="test",language="zh",
                           progress=["codex", "claude"],usage=[]), summary_sources=["codex"])
        self.task["agentId"] = "claude"
        self.project()
        self.settle()
        self.invoke.assert_not_called()
        self.task["agentId"] = "codex"
        self.project()
        self.settle()
        self.invoke.assert_called_once()

    def test_provider_contracts_usage_dedup_and_current_step(self):
        for key in PROVIDERS:
            self.grant(key)
            self.invoke.reset_mock()
            self.invoke.return_value = response(key,1,self.text)
            local, initial = self.project()
            self.assertEqual(local["stages"][0]["label"], "检查布局")
            self.settle()
            _, _, payload = self.invoke.call_args.args
            messages = payload.get("messages") or payload["input"]
            self.assertIn("zh-Hans",messages[0]["content"])
            self.assertEqual(json.loads(messages[1]["content"]),[{"id":0,"text":"检查布局"},{"id":1,"text":"验证居中"}])
            self.assertNotIn("private",str(payload))
            result, revision = self.project()
            self.assertNotEqual(initial,revision)
            self.assertEqual(result["stages"][0]["label"], "查布局")
            self.task["progress"]["step"] = 2
            moved, new_revision = self.project()
            self.assertNotEqual(new_revision,revision)
            self.assertEqual(len(result["stages"]),1)
            self.assertEqual(moved["step"],2)
            self.assertEqual(len(moved["stages"]),2)
            self.assertEqual(moved["stages"][:1],result["stages"])
            self.invoke.assert_called_once()
            record=json.loads((self.cfg.path.parent/(key+".jsonl")).read_text())
            self.assertEqual(record["input"]+record["output"],15)
            self.assertNotIn("检查",str(record))
            self.task["progress"]["step"] = 1

    def test_local_default_inactive_and_sensitive(self):
        self.project()
        self.grant("")
        self.project()
        self.grant(progress=False)
        self.project()
        self.grant()
        self.project(None)
        self.project("Captain-2")
        self.rail.project(dict(tasks=[self.task,dict(self.task,id="other")]),"Captain-1","en")
        for text in ("/private/file", "https://example.org", "`config`", "user@example.org"):
            self.task["progress"]["steps"][0] = text
            self.project()
        self.task["progress"]["steps"][0] = "普通任务"
        self.cfg.env.clear()
        self.project()
        self.settle()
        self.invoke.assert_not_called()
        with self.assertRaises(ValueError):
            self.grant("unsupported")

    def test_do_not_clip_plan_inside_personal_information(self):
        text = "确认 " * 330 + "example.person@example.invalid"
        self.assertIsNone(public_plan([dict(status="in_progress",step=text)]))

    def test_plan_sends_only_sanitized_steps_and_keeps_indices(self):
        self.grant()
        for text,marker in (("检查 /private/file","[PATH]"),("检查 https://example.org","[LINK]"),
                            ("调整 `config`","[CODE]"),("修复 test.js","[FILE]"),
                            ("已联系 user@example.org，等待确认。","[EMAIL]")):
            with self.subTest(text=text):
                self.invoke.reset_mock()
                self.task["progress"]["steps"][0]=text
                visible,_=self.project()
                self.settle()
                self.invoke.assert_called_once()
                steps=json.loads(self.invoke.call_args.args[2]["messages"][1]["content"])
                self.assertNotIn(text,str(steps))
                self.assertIn(marker,steps[0]["text"])
                self.assertIn(marker,visible["stages"][0]["label"])
                self.assertEqual(steps[1],dict(id=1,text="验证居中"))
                self.assertEqual(self.task["progress"]["steps"][0],text)

    def test_unsafe_generated_stage_is_rejected(self):
        for detail in ("已更新 internal.cpp", "已发送到 example@example.invalid", "检查 `calc()`"):
            with self.assertRaises(ValueError):
                parse(json.dumps([dict(id=0,label="检查",detail=detail)]),1)

    def test_kaon_locale_is_part_of_request_and_cache_key(self):
        self.cfg.env.pop("TODA_KAON_MODEL", None)
        self.grant("kaon")
        self.invoke.return_value = response("kaon",1,self.text)
        self.assertEqual(len(LOCALES),33)
        for locale in sorted(LOCALES):
            self.project(language=locale)
            self.settle()
            payload = self.invoke.call_args.args[2]
            self.assertEqual(payload["model"], "kaon/gemini-3.1-flash-lite")
            self.assertIn("in " + locale + ".",payload["messages"][0]["content"])
            self.assertNotIn("private",str(payload))
            self.project(language=locale)
        self.assertEqual(self.invoke.call_count, len(LOCALES))

    def test_late_response_never_applied_to_other_plan_or_revoked_permission(self):
        release = threading.Event()
        entered = threading.Event()
        def slow(*args, **kwargs):
            entered.set()
            release.wait(2)
            return response("qwen",1,self.text)
        self.invoke.side_effect = slow
        self.grant()
        self.project()
        self.assertTrue(entered.wait(1))
        self.project()
        self.task["progress"]["steps"][0] = "新任务"
        self.assertEqual(self.project()[0]["stages"][0]["label"], "新任务")
        self.grant(progress=False)
        release.set()
        self.settle()
        self.assertEqual(self.project()[0]["stages"][0]["label"], "新任务")
        self.invoke.assert_called_once()
        self.assertFalse((self.cfg.path.parent/"qwen.jsonl").exists())

    def test_invalid_answer_fallback_and_no_poll_retries(self):
        for invalid in ("bad", "[]", self.text.replace('"id": 1','"id": 0'),
                        self.text.replace('"id": 1','"step": 3, "id": 1')):
            with self.assertRaises(ValueError):
                parse(invalid,2)
        for error in (ChatError(502,"model_limit"), None):
            self.grant()
            self.invoke.reset_mock()
            self.invoke.side_effect=error
            self.invoke.return_value=response("qwen",2,"bad")
            default = self.project()
            self.settle()
            self.assertEqual(default,self.project())
            self.invoke.assert_called_once()
        self.assertIsNone(plan(dict(progress=dict(step=True,steps=["step"]))))

    def test_plan_copy_must_not_borrow_measurements_from_another_step(self):
        rows = [dict(id=0,label="查布局",detail="检查 16 像素的边距。"),
                dict(id=1,label="验间距",detail="验证边距是否符合设计。")]
        with self.assertRaises(ValueError):
            parse(json.dumps(rows),2,["检查布局","验证 16 像素的间距"])
        rows[0]["detail"]="检查布局是否对齐。"
        self.assertEqual(len(parse(json.dumps(rows),2,["检查布局","验证 16 像素的间距"])),2)

    def test_title_should_keep_the_surface_and_method_when_available(self):
        from notch_workflow import INSTRUCTION as dialogue
        from notch_stages import INSTRUCTION as plan_prompt
        for prompt in (dialogue,plan_prompt):
            self.assertIn("5W1H",prompt)
            self.assertIn("at least three",prompt)
        source=["逐列检查首页输出数字的排列。"]
        row=dict(id=0,label="检查排版",detail="正在逐列确认首页的输出数字是否排齐。")
        with self.assertRaisesRegex(ValueError,"missing stage context"):
            parse(json.dumps([row]),1,source)
        # A sparse plan should not force the model to invent a screen name.
        self.assertEqual(parse(json.dumps([row]),1,["检查排版"])[0]["label"],row["label"])
        row["label"]="逐列核对 首页数字排版"
        self.assertEqual(parse(json.dumps([row]),1,source)[0]["label"],row["label"])

    def test_hover_explanation_must_add_to_the_title(self):
        for label,detail in (("核对坐标","核对坐标"),("核对坐标"," 核对 坐标。"),
                             ("Check totals","CHECK TOTALS.")):
            with self.subTest(label=label,detail=detail), self.assertRaises(ValueError):
                parse(json.dumps([dict(id=0,label=label,detail=detail)]),1)
        pair=dict(label="核对坐标",detail="对照两块屏幕的坐标和像素，检查不同缩放比例下的偏移。")
        self.assertEqual(parse(json.dumps([dict(id=0,**pair)]),1),[pair])

    def test_kaon_recovers_once_and_caches_validated_backup(self):
        self.cfg.env.pop("TODA_KAON_MODEL", None)
        primary = PROVIDERS["kaon"].model
        backup = "kaon/claude-haiku-4-5-20251001"
        reply = response("kaon", 2, self.text)
        cut = response("kaon", 1, self.text)
        cut["choices"][0]["finish_reason"] = "length"
        for failure in (ChatError(502, "model_limit"), ChatError(502, "model_unavailable"),
                        ChatError(502, "model_rejected"), TimeoutError(), [], {},
                        response("kaon", 1, json.dumps([dict(r,detail=r["label"]+"。")
                                                        for r in json.loads(self.text)])),
                        response("kaon", 1, "bad json"), response("kaon", 1, "[]"), cut):
            with self.subTest(reason=type(failure).__name__):
                self.grant("kaon")
                self.invoke.reset_mock()
                self.invoke.side_effect = [failure, reply]
                local, old = self.project()
                self.assertEqual(local["stages"][0]["label"], "检查布局")
                self.settle()
                rendered, new = self.project()
                self.assertNotEqual(new, old)
                self.assertEqual(rendered["stages"][0]["label"], "查布局")
                self.assertEqual(self.project()[0], rendered)
                self.assertEqual(self.invoke.call_count, 2)
                first, second = self.invoke.call_args_list
                self.assertTrue(first.args[:2] == second.args[:2])
                self.assertEqual(first.args[2]["model"], primary)
                self.assertEqual(second.args[2]["model"], backup)
                self.assertEqual(first.args[2]["messages"], second.args[2]["messages"])
                self.assertTrue(all(c.kwargs["timeout"] == 6 for c in (first, second)))
                self.assertNotIn("private", str(second.args[2]))

    def test_usage_accounts_for_both_responses_and_caches_failure(self):
        self.cfg.env.pop("TODA_KAON_MODEL", None)
        self.grant("kaon")
        self.invoke.side_effect = [response("kaon", i, "not json") for i in [1, 2]]
        raw, _ = self.project()
        self.settle()
        for _ in range(4):
            self.assertEqual(self.project()[0], raw)
        self.assertEqual(self.invoke.call_count, 2)
        log = self.cfg.path.parent / "kaon.jsonl"
        records = [json.loads(line) for line in log.read_text().splitlines()]
        self.assertEqual([r["model"] for r in records],
                         ["kaon/gemini-3.1-flash-lite", "kaon/claude-haiku-4-5-20251001"])
        self.assertEqual(sum(r["input"]+r["output"] for r in records), 30)
        self.assertNotIn("检查", log.read_text())

    def test_no_backup_for_invalid_access_credit_or_refusal(self):
        blocked = response("kaon", 1, "")
        blocked["choices"][0]["finish_reason"] = "content_filter"
        refused = response("kaon", 1, "")
        refused["choices"][0]["message"]["refusal"] = "request declined"
        for failure in (ChatError(502, "model_auth"), ChatError(502, "model_credit"), blocked, refused):
            self.grant("kaon")
            self.invoke.reset_mock()
            self.invoke.side_effect = [failure, response("kaon", 2, self.text)]
            first = self.project()
            self.settle()
            self.assertEqual(first, self.project())
            self.invoke.assert_called_once()

    def test_revoke_switch_or_close_during_first_attempt_cancels_backup(self):
        for change in ("revoke", "switch", "close"):
            self.grant("kaon")
            entered, release = threading.Event(), threading.Event()
            def wait_for_change(*args, **kwargs):
                entered.set()
                release.wait(3)
                raise ChatError(502, "model_unavailable")
            self.invoke.reset_mock()
            self.invoke.side_effect = wait_for_change
            self.project()
            self.assertTrue(entered.wait(1))
            if change == "revoke":
                self.grant("kaon", progress=False)
            elif change == "switch":
                self.task["id"] = uuid4().hex
                self.project()
            else:
                self.project(None)
            release.set()
            self.settle()
            self.invoke.assert_called_once()

    def test_observed_steps_use_backup_and_keep_current_position(self):
        from notch_activity import Activity
        from notch_chat_store import ChatStore
        self.cfg.env.pop("TODA_KAON_MODEL", None)
        self.grant("kaon")
        self.task.pop("progress")
        db = ChatStore(self.cfg.home/"markers.db")
        agent = Activity(db, "Captain-1", self.task["id"])
        agent.reply("正在检查任务列表。private context")
        agent.reply("正在验证头像。private context")
        self.invoke.side_effect = [TimeoutError(), response("kaon", 2, self.text)]
        def show():
            batch = dict(tasks=[self.task], cursor=db.read(0)["cursor"])
            self.rail.project(batch,"Captain-1","zh-Hans",db)
            self.settle()
            return batch["tasks"][0].get("progress")
        self.assertIsNone(show())
        self.assertEqual(show(), dict(stages=json.loads(self.text, object_hook=lambda v:
            dict(label=v["label"], detail=v["detail"])), step=2))
        self.assertEqual(self.invoke.call_count, 2)
        self.assertNotIn("private", str(self.invoke.call_args.args[2]))

    def test_codex_only_live_plan_with_explicit_current(self):
        chat = CodexChat("thread", "01-curious", Mock())
        def emit(method, **kw):
            chat.event(dict(method=method,params=kw))
        steps=[dict(step=s,status=t) for s,t in [("检查","completed"),("修改","inProgress"),("验证","pending")]]
        emit("turn/started",turn=dict(id="turn"))
        emit("turn/plan/updated",turnId="old",plan=steps)
        self.assertNotIn("progress",chat.task)
        emit("turn/plan/updated",turnId="turn",plan=steps,explanation="private")
        self.assertEqual(plan(chat.task),(2,["检查","修改","验证"]))
        emit("turn/plan/updated",turnId="turn",plan=steps[:1])
        self.assertNotIn("progress",chat.task)
        emit("turn/plan/updated",turnId="turn",plan=steps)
        emit("turn/completed",turn=dict(id="turn"))
        self.assertNotIn("progress",chat.task)
        chat.store.append.assert_not_called()


if __name__=="__main__":
    unittest.main()
