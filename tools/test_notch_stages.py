"""No real inference, system credentials or user threads."""
import json
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from uuid import uuid4

from notch_codex import CodexChat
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
            self.assertEqual(moved,dict(result,step=2))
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
        for text in ("检查 /private/file", "检查 https://example.org", "调整 `config`", "user@example.org"):
            self.task["progress"]["steps"][0] = text
            self.project()
        self.task["progress"]["steps"][0] = "普通任务"
        self.cfg.env.clear()
        self.project()
        self.settle()
        self.invoke.assert_not_called()
        with self.assertRaises(ValueError):
            self.grant("unsupported")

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
