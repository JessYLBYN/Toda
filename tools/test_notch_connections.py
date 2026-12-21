"""Offline tests for discovery, consent, scoped reads and captain summaries."""
import io
import json
import os
import sqlite3
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from notch_chat_store import ChatStore
from notch_connections import Connections, AGENTS, Conflict
from notch_progress import Progress
from notch_usage import setup_terminal
from notch_usage_capture import capture
from notch_usage_daily import UsageCollector
from notch_usage_paths import capture_path


class ConnectionsTest(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.home = Path(root.name) / "模拟 home"
        self.cfg = Connections(self.home, {}, "linux", "v1")
        self.store = ChatStore(self.home / "chat.sqlite3")
        self.worker = Progress(self.cfg)

    def write(self, path, *rows):
        file = self.home / path
        file.parent.mkdir(parents=True,exist_ok=True)
        with file.open("a",encoding="utf-8") as f:
            for row in rows:
                f.write(json.dumps(row)+"\n")
        return file

    def select(self, usage=(), progress=(), cfg=None):
        cfg = cfg or self.cfg
        return cfg.save(dict(revision=cfg.read()["revision"], version=cfg.version,
                             usage=list(usage),progress=list(progress), language="zh"))

    def test_discovery_with_no_read_or_command_execution(self):
        for name in ('codex','claude','agy','agent'):
            self.write('.local/bin/'+name).chmod(0o700)
        self.write('.vscode/extensions/saoudrizwan.claude-dev-3.1/readme')
        self.write('.workbuddy/projects/private/log.jsonl')
        self.write('.local/share/opencode/opencode.db')
        with patch('subprocess.Popen',side_effect=AssertionError),patch('notch_usage_daily.files',side_effect=AssertionError):
            data = self.cfg.describe()
            kinds={a["id"]:a["detection"] for a in data["agents"]}
            self.assertEqual(kinds,dict(codex="cli",claude="cli",antigravity="cli",workbuddy="data",
                                        opencode="data",cline="extension",cursor="missing"))
            self.assertNotIn(str(self.home),json.dumps(data))
            self.assertEqual(data["mode"],"install")
            result = UsageCollector(self.home,{}).read(enabled=self.cfg.allowed()["usage"])
            self.assertEqual(result["sources"],[])
            self.assertIsNone(result["days"][-1]["total"])
            self.assertFalse(self.cfg.path.exists())

    def test_desktop_detection_is_not_cli(self):
        (self.home / "Applications/Cursor.app").mkdir(parents=True)
        (self.home / "Applications/Codex.app").mkdir(parents=True)
        self.write("AppData/Local/Programs/WorkBuddy/WorkBuddy.exe")
        for platform,agent in [("darwin","codex"),("win32","workbuddy")]:
            rows = Connections(self.home,{},platform).describe()["agents"]
            found = {a["id"]:a["detection"] for a in rows}
            self.assertEqual(found[agent],"app")
            self.assertEqual(found["cursor"],"missing")

    def test_keep_grants_on_update_but_reject_stale_writes_and_allow_revoke(self):
        rev = self.select(["codex"], ["claude"])
        original = self.cfg.path.read_bytes()
        self.assertEqual(Connections(self.home,{},"linux","v1").read()["mode"],"settings")
        if os.name != "nt":
            self.assertEqual(self.cfg.path.stat().st_mode & 0o777,0o600)
        other = Connections(self.home,{},"linux","v2")
        self.assertEqual(other.describe()["mode"],"settings")
        self.assertEqual(other.describe()["version"],"v2")
        self.assertEqual(other.describe()["usage"],["codex"])
        self.assertEqual(other.allowed()["usage"],["codex"])
        self.assertEqual(other.allowed()["progress"],["claude"])
        self.assertEqual(other.allowed()["since"],self.cfg.allowed()["since"])
        with self.assertRaises(Conflict):
            other.save(dict(revision=rev,version="v1",usage=[],progress=[],language="zh"))
        self.assertEqual(original,self.cfg.path.read_bytes())
        self.select(cfg=other)
        self.assertEqual(other.allowed()["usage"],[])
        with self.assertRaises(Conflict):
            other.save(dict(revision=rev,version="v2",usage=["claude"],progress=[],language="zh"))
        self.assertNotIn("doubao",AGENTS)
        for goals in [["doubao"],["codex","codex"],["bad"]]:
            with self.assertRaises(ValueError):
                self.select(goals)
        with self.assertRaises(ValueError):
            other.save(dict(revision=rev,version="v2",usage=[],progress=[],language="zh",password="forbidden"))
        self.cfg.path.write_bytes(b'{')
        self.assertEqual(other.allowed()["usage"],[])
        self.assertEqual(other.describe()["mode"],"install")

    def test_skipped_setup_and_older_grants_do_not_infer_new_permissions(self):
        self.select()
        old=json.loads(self.cfg.path.read_bytes())
        old.pop('codexTasks')
        self.cfg.path.write_text(json.dumps(old))
        upgraded=Connections(self.home,{},"linux","v3")
        self.assertEqual(upgraded.describe()["mode"],"settings")
        self.assertFalse(upgraded.describe()["codexTasks"])
        self.assertEqual(upgraded.allowed()["usage"],[])
        self.assertEqual(upgraded.allowed()["progress"],[])

    def test_filtered_reads_do_not_touch_unselected_files(self):
        self.select(["claude"],["codex"])
        with patch('notch_usage_daily.files',return_value=iter(())) as read:
            usage = UsageCollector(self.home,{},"linux").read(enabled=self.cfg.allowed()["usage"])
            self.assertEqual(read.call_args.args[1],"claude")
            self.assertEqual(read.call_count,1)
            self.assertEqual(len(usage["sources"]),1)
        with patch('notch_progress.native_files',return_value=iter(())) as read:
            self.worker.scan(self.store)
            self.assertEqual(read.call_args.args[1],"codex")
            self.assertEqual(read.call_count,1)

    def test_progress_route_is_server_only_and_local_consent_does_not_transfer(self):
        from test_notch_providers import fixture_env
        revision = self.select(["codex"],["codex"])
        data = json.loads(self.cfg.path.read_text())
        data["summaryProvider"] = "qwen"
        self.cfg.path.write_text(json.dumps(data))
        env = fixture_env()
        other = Connections(self.home,env,"linux","v1")
        self.assertEqual(other.summary_provider,"kaon")
        self.assertEqual(other.describe()["mode"],"settings")
        self.assertTrue(other.describe()["remotePlans"])
        self.assertNotIn("summaryProvider", other.describe())
        self.assertEqual(other.allowed()["usage"],["codex"])
        self.assertEqual(other.allowed()["progress"],["codex"])
        self.assertNotIn("planSharing",other.allowed())
        for field in ("summaryProvider", "planSharing", "remotePlans", "model"):
            with self.assertRaises(ValueError):
                other.save(dict(version="v1",revision=revision,language="zh",usage=[],progress=["codex"],
                                **{field:"qwen"}))
        self.select(progress=["codex"],cfg=other)
        self.assertEqual(other.allowed()["progress"],["codex"])
        self.assertNotIn("summaryProvider",other.path.read_text())
        self.assertEqual(Connections(self.home,env,"linux","v1").describe()["mode"], "settings")
        env.pop("TODA_KAON_API_KEY")
        offline = Connections(self.home,env,"linux","v1")
        self.assertFalse(offline.summary_provider)
        self.assertFalse(offline.describe()["remotePlans"])

    def test_headless_setup_needs_confirmation(self):
        with patch("builtins.input",side_effect=["codex","claude","y","no"]), patch("builtins.print"):
            setup_terminal(self.cfg)
        self.assertFalse(self.cfg.path.exists())
        with patch("builtins.input",side_effect=["codex cline","claude","y","yes"]), patch("builtins.print"):
            setup_terminal(self.cfg)
        self.assertTrue(self.cfg.allowed()["codexTasks"])
        self.assertEqual(self.cfg.allowed()["usage"],["codex","cline"])
        self.assertEqual(self.cfg.allowed()["progress"],["claude"])

    def test_only_new_assistant_text_is_summarized_and_no_raw_text_retained(self):
        def codex(role, text, stamp=None, kind="output_text"):
            return dict(type="response_item",timestamp=stamp or time.time(),
                        payload=dict(type="message",role=role,content=[dict(type=kind,text=text)]))
        self.select([],["codex"])
        message = codex("assistant","测试通过。private-unrelated-marker")
        self.write(".codex/sessions/demo.jsonl",codex("assistant","之前的登录测试通过",time.time()-5),
                   codex("user","请验证登录，private-input-marker",kind="input_text"),
                   codex("assistant","已完成",kind="reasoning"))
        self.worker.scan(self.store)
        self.assertEqual(self.store.read(0)["messages"],[])
        self.write(".codex/sessions/demo.jsonl",message)
        task = dict(agentId="codex",captainId="03-brave",sessionId="demo")
        self.worker.scan(self.store,[task])
        Progress(self.cfg).scan(self.store,[task])
        self.select()
        self.write(".codex/sessions/demo.jsonl",codex("assistant","正在修改配置"))
        self.worker.scan(self.store)
        inbox=self.store.read(0)["messages"]
        self.assertEqual(len(inbox),1)
        self.assertEqual(inbox[0]["author"],"Captain-3")
        self.assertEqual(inbox[0]["text"],"Codex (GPT) · 登录 · 检查通过")
        self.assertNotIn(b'private-unrelated-marker', self.store.path.read_bytes())
        self.assertNotIn(b'private-input-marker', self.store.path.read_bytes())
        self.assertNotIn("private-unrelated-marker",str(self.worker.recent))
        self.assertNotIn("private-unrelated-marker",self.cfg.path.read_text())

    def test_codex_switch_keeps_progress_outside_linked_chats(self):
        self.cfg.save(dict(revision="", version="v1", language="zh", usage=["codex"],
                           progress=["codex"], codexTasks=True, codexChat=True))
        def reply(text):
            return dict(type="response_item", timestamp=time.time(),
                        payload=dict(type="message", role="assistant", content=text))
        linked = self.write(".codex/sessions/linked.jsonl", reply("正在检查界面"))
        self.write(".codex/sessions/other.jsonl", reply("正在检查登录"))
        self.worker.scan(self.store, routed_logs={linked})
        self.assertEqual([row["text"] for row in self.store.read(0)["messages"]],
                         ["Codex (GPT) · 登录 · 正在检查"])

    def test_multiple_chat_formats(self):
        self.select(progress=["claude","workbuddy","antigravity","cline","opencode"])
        now=time.time()
        text="我正在检查界面。never-copy-me"
        self.write(".claude/projects/test/t.jsonl",dict(type="assistant",timestamp=now,
                   message=dict(content=[dict(type="text",text=text)])))
        self.write(".workbuddy/projects/test/t.jsonl",dict(role="assistant",timestamp=now,
                   message=dict(content=text)))
        self.write(".gemini/antigravity-cli/brain/run/.system_generated/logs/transcript.jsonl",
                   dict(source="MODEL",status="DONE",created_at=now,content=text))
        self.write(".cline/data/sessions/test/t.messages.json",dict(version=1,messages=[
            dict(role="assistant",ts=now,content=text)]))
        path=self.write(".local/share/opencode/opencode.db")
        with sqlite3.connect(path) as db:
            db.execute("CREATE TABLE message(id TEXT,data TEXT)")
            db.execute("CREATE TABLE part(message_id TEXT,time_created INTEGER,data TEXT)")
            for role in ["user","assistant"]:
                db.execute("INSERT INTO message VALUES(?,?)",(role,json.dumps(dict(role=role))))
                db.execute("INSERT INTO part VALUES(?,?,?)",(role,int(now*1000),json.dumps(dict(type="text",text=text))))
        db.close()
        self.worker.scan(self.store)
        messages=self.store.read(0)["messages"]
        self.assertEqual(len(messages),5)
        self.assertTrue(all(m["text"].endswith("界面 · 正在检查") for m in messages))

    def test_each_confirmation_counts_but_status_is_quiet(self):
        self.select(progress=["codex"])
        now = time.time()
        def turn(offset, text):
            return dict(type="response_item", timestamp=now + offset,
                        payload=dict(type="message", role="assistant", content=text))
        self.write(".codex/sessions/confirm.jsonl",
                   turn(1, "请你确认是否继续，private-question-one"),
                   turn(2, "需要你的确认，private-question-two"),
                   turn(3, "不需要确认，正在检查配置"))
        with patch("notch_progress.time.time", return_value=now+4):
            self.worker.scan(self.store)
            Progress(self.cfg).scan(self.store)
        messages = self.store.read(0, "Captain-1")["messages"]
        self.assertEqual([m["requiresConfirmation"] for m in messages], [True, True, False])
        self.assertEqual(messages[-1]["kind"], "status")
        self.assertNotIn("private-question", str(messages))
        self.assertIsNone(self.store.claim_notification(messages[-1]["id"]))
        self.assertTrue(self.store.claim_notification(messages[0]["id"]))
        self.assertIsNone(self.store.claim_notification(messages[0]["id"]))
        self.store.mark_read(dict(threadId="Captain-1", id=messages[1]["id"]))
        self.assertIsNone(self.store.claim_notification(messages[1]["id"]))

    def test_cursor_progress_and_usage_permissions_independent(self):
        data = dict(type='result',result='测试通过 private-marker',usage=dict(inputTokens=20,outputTokens=4))
        def run():
            capture("cursor", io.BytesIO(json.dumps(data).encode()), self.home,
                    env={},platform="linux",connections=self.cfg,store=self.store)
        target=capture_path(self.home,"cursor",{},"linux")
        run()
        self.assertFalse(target.exists())
        self.select(progress=["cursor"])
        data["timestamp"] = time.time()-120
        run()
        self.assertEqual(self.store.read(0)["messages"],[])
        del data["timestamp"]
        run()
        self.assertFalse(target.exists())
        self.assertEqual(len(self.store.read(0)["messages"]),1)
        self.select(["cursor"])
        data["result"] = "正在检查 private-marker"
        run()
        self.assertNotIn(b'private-marker',target.read_bytes())
        self.assertEqual(len(self.store.read(0)["messages"]),1)
        before=target.read_bytes()
        self.select()
        run()
        self.assertEqual(before,target.read_bytes())


if __name__ == "__main__":
    unittest.main()
