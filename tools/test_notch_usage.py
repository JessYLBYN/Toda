"""Isolated tests for the local usage readers. No external accounts or requests."""
import io
import json
import os
import shutil
import sqlite3
import subprocess
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path

from notch_usage_capture import capture
from notch_usage_daily import UsageCollector
from notch_usage_paths import capture_path


class DailyUsageTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        self.env = {}
        self.collector = UsageCollector(self.home, self.env, platform="darwin")
        self.midnight = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
        self.now = (self.midnight + timedelta(hours=18)).timestamp()
        self.time = (self.midnight + timedelta(hours=5)).timestamp()
        self.ms = int(self.time * 1000)

    def lines(self, name, *rows):
        path = self.home / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("".join(json.dumps(row) + "\n" for row in rows))
        return path

    def read(self):
        return self.collector.read(self.now)

    def today(self):
        return self.read()["days"][-1]

    def test_unknown_is_not_zero(self):
        data = self.read()
        self.assertEqual(len(data["sources"]), 13)
        self.assertTrue({"qwen","kimi","deepseek","grok","kaon"} <= {s["id"] for s in data["sources"]})
        self.assertEqual(len(data["days"]), 7)
        self.assertIsNone(data["days"][-1]["total"])
        self.assertEqual(data["days"][-1]["agents"], {})

    def test_meter_rolls_by_elapsed_seconds_including_zero_output(self):
        def entry(key, seconds, output):
            return dict(type="token_usage_record",timestamp=self.now+seconds,
                        payload=dict(response_id=key,usage=dict(input_tokens=70,output_tokens=output)))
        self.lines(".codex/sessions/rolling.jsonl",entry("old",-86401,99),
                   entry("edge",-86400,12),entry("today",0,0),entry("future",120,25))
        data=self.read()
        self.assertEqual(data["output24h"],12)
        self.assertEqual(data["days"][-1]["total"],70)
        self.assertEqual(self.collector.read(self.now+1)["output24h"],0)
        self.assertEqual(self.collector.read(self.now+121)["output24h"],25)
        self.assertIsNone(self.collector.read(self.now+86600)["output24h"])
        self.assertIsNone(self.collector.read(self.now,enabled=[])["output24h"])

    def test_codex_dedup_midnight_and_context(self):
        def entry(key, when):
            return dict(type="token_usage_record", timestamp=datetime.fromtimestamp(when).astimezone().isoformat(),
                        payload=dict(response_id=key, usage=dict(input_tokens=900, cached_input_tokens=800,
                                     output_tokens=100, reasoning_output_tokens=90, total_tokens=1000)))
        before = entry("one", self.midnight.timestamp()-1)
        after = entry("two", self.midnight.timestamp())
        self.lines(".codex/sessions/a.jsonl",
                   dict(type="turn_context", payload=dict(model="gpt-test")),
                   before, after, after, entry("future", self.now + 60),
                   self.legacy(self.time, 500, 10, 500, 10))
        self.lines(".codex/archived_sessions/b.jsonl", before)
        data = self.read()
        self.assertEqual(data["days"][-2]["hours"][23], 1000)
        self.assertEqual(data["days"][-1]["hours"][0], 1000)
        self.assertEqual(data["days"][-1]["models"], [dict(name="gpt-test",total=1000)])
        self.assertEqual(data["total24h"], 2000)
        self.assertEqual(data["output24h"], 200)

    @staticmethod
    def legacy(when, total, out, last, last_out):
        return dict(type="event_msg", timestamp=when, payload=dict(type="token_count", info=dict(
            total_token_usage=dict(total_tokens=total, output_tokens=out),
            last_token_usage=dict(total_tokens=last, output_tokens=last_out))))

    def test_legacy_deltas_repeat_and_reset(self):
        old = self.legacy(self.midnight.timestamp()-60, 6000, 300, 600, 20)
        new = self.legacy(self.time, 6400, 350, 400, 50)
        restart = self.legacy(self.time+20, 100, 5, 100, 5)
        self.lines(".codex/sessions/a.jsonl", old, new, new, restart)
        self.assertEqual(self.today()["agents"]["codex"],dict(total=500,input=445,output=55))

    @unittest.skipUnless(shutil.which("zstd"), "optional zstd executable")
    def test_compressed_archive(self):
        path = self.lines(".codex/archived_sessions/archive.jsonl",self.legacy(self.time, 55, 10, 55, 10))
        subprocess.run(["zstd","-q",str(path)],check=True)
        path.unlink()
        self.assertEqual(self.today()["total"],55)

    def test_claude_blocks_and_incremental_changes(self):
        def message(out):
            return dict(type="assistant",requestId="turn",timestamp=self.time,
                        message=dict(id="msg",model="Claude",content="PRIVATE_PROMPT",
                            usage=dict(input_tokens=10, output_tokens=out, cache_creation_input_tokens=20,
                                       cache_read_input_tokens=90)))
        log = self.lines(".claude/projects/p/subagents/agent-a.jsonl",message(3),message(5))
        self.assertEqual(self.today()["total"],125)
        with log.open("a") as fp:
            fp.write(json.dumps(message(7))+"\n")
        data = self.read()
        self.assertEqual(data["days"][-1]["total"],127)
        self.assertNotIn("PRIVATE_PROMPT",json.dumps(data))
        self.assertNotIn("PRIVATE_PROMPT",repr(self.collector.cache))
        self.assertNotIn(str(self.home),json.dumps(data))
        log.unlink()
        self.assertIsNone(self.today()["total"])

    def test_workbuddy_and_antigravity_copies(self):
        req = dict(type="function_call",timestamp=self.ms,providerData=dict(messageId="trace",model="model",
                   usage=dict(inputTokens=100,outputTokens=4,totalTokens=104,cachedTokens=90)))
        self.lines(".workbuddy/projects/p/log.jsonl",req,req)
        step = dict(type="PLANNER_RESPONSE",source="MODEL",status="DONE",step_index=7,
                    created_at=self.time,input_tokens=16,cache_read_tokens=4,output_tokens=10,thinking_tokens=5)
        root = ".gemini/antigravity-cli/brain/session/.system_generated/logs/"
        for name in ("transcript.jsonl","transcript_full.jsonl"):
            self.lines(root+name, step, dict(step,step_index=8,status="RUNNING"))
        today = self.today()
        self.assertEqual(today["total"],134)
        self.assertEqual(today["agents"]["antigravity"]["input"],20)

    def test_cline_old_and_new(self):
        def api(protocol, when):
            return dict(say="api_req_started", ts=when,
                        text=json.dumps(dict(tokensIn=25,tokensOut=5,cacheReads=10,apiProtocol=protocol)))
        self.lines("Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev/tasks/t/ui_messages.json",
                   [api("anthropic",self.ms),api("openai",self.ms+1)])
        self.lines(".cline/data/sessions/a/a.messages.json",dict(messages=[
            dict(id="item",role="assistant",modelInfo=dict(id="m"),ts=self.ms,
                 metrics=dict(inputTokens=30,cacheReadTokens=27,outputTokens=10))]))
        self.assertEqual(self.today()["total"],110)

    def test_opencode_json_then_sqlite_including_wal(self):
        row = dict(id="abc",role="assistant",modelID="m",time=dict(created=self.ms),
                   tokens=dict(input=11,output=3,reasoning=2,cache=dict(read=45,write=4)))
        self.lines(".local/share/opencode/storage/message/a/msg.json",row)
        self.assertEqual(self.today()["total"],65)
        db = self.home / ".local/share/opencode/opencode.db"
        cn = sqlite3.connect(db)
        self.addCleanup(cn.close)
        cn.execute("PRAGMA journal_mode=WAL")
        cn.execute("CREATE TABLE message(id TEXT PRIMARY KEY,time_created INTEGER,data TEXT)")
        for i in range(2):
            cn.execute("INSERT INTO message VALUES(?,?,?)",(str(i),self.ms,json.dumps(row)))
            cn.commit()
            self.assertEqual(self.today()["total"],65*(i+1))
        self.assertEqual(cn.execute("SELECT count(*) FROM message").fetchone()[0],2)

    def test_capture_keeps_only_counts_model_and_opaque_key(self):
        cursor = dict(type="result",request_id="hidden-id",timestamp=self.ms,result="PRIVATE_RESULT",
                      usage=dict(inputTokens=100,outputTokens=8,cacheReadTokens=50,cacheWriteTokens=7))
        ark = dict(id="hidden-id",created=self.time,model="doubao-test",choices=["PRIVATE_RESULT"],
                   usage=dict(prompt_tokens=25,completion_tokens=5,total_tokens=30))
        for source, obj in (("cursor",cursor),("doubao",ark)):
            stream = (json.dumps(dict(type="system",subtype="init",model="cursor-model"))+"\n"
                      +json.dumps(obj)+"\n"+json.dumps(obj)+"\n").encode()
            self.assertEqual(capture(source,io.BytesIO(stream),self.home,env={},platform="darwin"),2)
            path = capture_path(self.home,source,env={},platform="darwin")
            if os.name != "nt":
                self.assertEqual(os.stat(path).st_mode & 0o777,0o600)
            self.assertNotIn("PRIVATE_RESULT",path.read_text())
            self.assertNotIn("hidden-id",path.read_text())
        self.assertEqual(self.today()["total"],195)
        self.assertEqual(self.today()["models"][0]["name"],"cursor-model")

    def test_bad_data_isolated_and_aggregate_consistent(self):
        log = self.lines(".codex/sessions/a.jsonl",self.legacy(self.time, 55, 10, 55, 10))
        with log.open("ab") as f:
            f.write(b'{"type":"token_usage_record",')
        self.lines(".workbuddy/projects/a.jsonl",dict(timestamp=self.ms,
                   providerData=dict(usage=dict(inputTokens=-1,outputTokens=1))))
        data = self.read()
        states = {s["id"]:s["state"] for s in data["sources"]}
        self.assertEqual(states["codex"],"partial")
        self.assertEqual(states["workbuddy"],"error")
        day = data["days"][-1]
        self.assertEqual(day["total"],55)
        self.assertEqual(day["total"],sum(n or 0 for n in day["hours"]))
        self.assertEqual(day["total"],sum(m["total"] for m in day["models"]))
        self.assertEqual(day["total"],sum(m["total"] for m in day["agents"].values()))


if __name__ == "__main__":
    unittest.main()
