"""Offline platform, data interchange and official report contract tests."""
import io
import json
import os
import tempfile
import threading
import time
import unittest
from http.client import HTTPConnection
from pathlib import Path
from unittest.mock import patch

import notch_usage_reports as reports
from notch_usage import Preview, PreviewServer
from notch_usage_capture import capture
from notch_usage_daily import UsageCollector
from notch_usage_paths import capture_path, data_dir


class Portable(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name) / "测试 home"
        self.when = int(time.time()) - 2
        self.event = dict(timestamp=self.when, type="token_usage_record",
                          payload=dict(response_id="private-response", model="gpt-test",
                                       usage=dict(input_tokens=19, output_tokens=1)))

    def write(self, name, obj):
        path = self.home / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes((json.dumps(obj) + "\n").encode())
        return path

    def test_three_operating_system_layouts(self):
        for platform, env, editor, dest in (
            ("win32", {}, "AppData/Roaming", "AppData/Local"),
            ("win32", {"APPDATA": str(self.home / "Roam"), "LOCALAPPDATA": str(self.home / "App")},
             "Roam", "App"),
            ("linux", {}, ".config", ".local/share"),
            ("linux", {"XDG_CONFIG_HOME": str(self.home/"Config"),"XDG_DATA_HOME": str(self.home/"Data")},
             "Config", "Data"),
            ("darwin", {}, "Library/Application Support", "Library/Application Support"),
        ):
            with self.subTest(platform=platform, directory=editor):
                self.assertEqual(data_dir(self.home, env, platform),self.home/dest/"Toda/usage")
                self.write(editor + "/Code/User/globalStorage/saoudrizwan.claude-dev/tasks/1/ui_messages.json",
                           [dict(ts=self.when*1000, say="api_req_started",
                                 text=json.dumps(dict(tokensIn=20,tokensOut=5)))])
                cursor = dict(type="result",timestamp=self.when,request_id="request",usage=dict(inputTokens=14,outputTokens=1))
                capture("cursor",io.BytesIO(json.dumps(cursor).encode()),self.home,env=env,platform=platform)
                self.assertTrue(capture_path(self.home, "cursor", env, platform).is_file())
                data = UsageCollector(self.home,env,platform).read(self.when)
                self.assertEqual(data["days"][-1]["total"],40)

    def test_custom_roots_and_remote_extension(self):
        env = {"CLINE_DATA_DIR":"~/cline-other","CLINE_DIR":"~/my-cline","CODEX_HOME":"~/codex-other",
               "WORKBUDDY_HOME":"~/work","CLAUDE_CONFIG_DIR":"~/claude-other",
               "VSCODE_PORTABLE":"~/portable","VSCODE_AGENT_FOLDER":"~/vscode-remote"}
        self.write("codex-other/sessions/s.jsonl",self.event)
        self.write("work/projects/w.jsonl",dict(timestamp=self.when,providerData=dict(messageId="w",
                   usage=dict(inputTokens=68,outputTokens=2))))
        self.write("claude-other/projects/c.jsonl",dict(type="assistant",timestamp=self.when,
                   message=dict(id="a",usage=dict(input_tokens=9,output_tokens=1))))
        for i,base in enumerate(["cline-other","portable/user-data/User/profiles/qa/globalStorage/saoudrizwan.claude-dev",
                                 "vscode-remote/data/User/globalStorage/saoudrizwan.claude-dev"]):
            self.write(base+"/sessions/c/c.messages.json",dict(version=1,messages=[
                dict(ts=self.when,id=str(i),role="assistant",metrics=dict(inputTokens=8,outputTokens=2))]))
        rows = UsageCollector(self.home,env,"linux").read(self.when)
        self.assertEqual(rows["days"][-1]["total"],130)

    def test_foreign_import_replay_and_privacy(self):
        self.write(".codex/sessions/s.jsonl",dict(self.event, prompt="private-prompt"))
        dest = self.home / "remote/Toda/usage/imports/laptop"
        dest.mkdir(parents=True)
        local = UsageCollector(self.home,{},"darwin")
        local.read(self.when,export_dir=dest)
        portable = (dest/"codex.toda.jsonl").read_bytes()
        self.assertNotIn(b"private-",portable)
        self.assertNotIn(str(self.home).encode(),portable)
        uploaded = json.loads(portable)
        self.assertEqual(set(uploaded),{"version","source","key","timestamp","model","input","output"})
        receiver = UsageCollector(self.home/"other",{"TODA_USAGE_DIR":str(dest.parents[1])},"win32")
        self.assertEqual(receiver.read(self.when)["days"][-1]["total"],20)
        self.write("remote/Toda/usage/imports/laptop-copy/codex.toda.jsonl",uploaded)
        self.write("other/.codex/sessions/s.jsonl",self.event)
        self.assertEqual(receiver.read(self.when)["days"][-1]["total"],20)
        self.write("remote/Toda/usage/imports/fake/codex.toda.jsonl",dict(uploaded,version=2))
        row=receiver.read(self.when)["sources"][0]
        self.assertEqual(row["state"],"partial")
        self.assertEqual(row["issues"],["format"])

    def test_antigravity_live_step_does_not_add_cumulative_or_local_copy(self):
        env = {"TODA_USAGE_DIR":str(self.home/"current"),"TODA_AGY_BRAIN":"~/agy"}
        step=dict(state="DONE",conversation_id="run",step_index=3,model="gemini",
                  usage=dict(input_tokens=100,output_tokens=8,cache_read_tokens=10,thinking_tokens=5))
        event=dict(event="step_update",timestamp=self.when,step_update=step)
        stream=b"\n".join(json.dumps(o).encode() for o in [
            event,event,dict(event="result",result=dict(usage=dict(total_tokens=5000)))])
        self.assertEqual(capture("antigravity",io.BytesIO(stream),self.home,env=env,platform="linux"),2)
        collector=UsageCollector(self.home,env,"linux")
        self.assertEqual(collector.read(self.when)["days"][-1]["total"],118)
        self.write("agy/run/.system_generated/logs/transcript_full.jsonl",dict(step,created_at=self.when))
        self.assertEqual(collector.read(self.when)["days"][-1]["total"],118)

    def test_diagnostics_do_not_leak_paths(self):
        result=UsageCollector(self.home,{"OPENCODE_DB":str(self.home/"absent.db")},"linux").read()
        source=next(s for s in result["sources"] if s["id"]=="opencode")
        self.assertEqual(source["issues"],["missing_path"])
        self.assertNotIn("absent.db",json.dumps(result))

    def test_missing_db_does_not_hide_imports(self):
        self.write("data/imports/remote/opencode.toda.jsonl",dict(version=1,source="opencode",
                   timestamp=self.when,key="ab"*32,input=11,output=4))
        data=UsageCollector(self.home,{"OPENCODE_DB":"~/absent.db","TODA_USAGE_DIR":"~/data"},"linux").read()
        source=next(s for s in data["sources"] if s["id"]=="opencode")
        self.assertEqual(source["state"],"partial")
        self.assertEqual(source["issues"],["missing_path"])
        self.assertTrue(source["imported"])
        self.assertEqual(data["days"][-1]["total"],15)


class Accounts(unittest.TestCase):
    day="2026-12-10"

    def test_only_explicit_local_post_can_start_queries(self):
        class Quiet(Preview):
            def log_message(self, *args):
                pass

        with PreviewServer(("127.0.0.1",0),Quiet) as server, \
             patch.object(server.connections,"allowed",return_value=dict(usage=["codex"],revision="test")), \
             patch.object(server.reports,"read",return_value={"reports":{}}) as query:
            thread=threading.Thread(target=server.serve_forever,kwargs={"poll_interval":0.05},daemon=True)
            thread.start()
            try:
                origin="http://127.0.0.1:" + str(server.server_port)
                valid={"Origin":origin,"X-Toda-Usage":"1"}
                for headers,body,status in [
                    ({"Origin":origin},b"",403),({"X-Toda-Usage":"1"},b"",403),
                    (dict(valid,Origin="https://example.org"),b"",403),
                    ({**valid,"Sec-Fetch-Site":"cross-site"},b"",403),
                    (valid,b"{}",403),(valid,b"",200)
                ]:
                    conn=HTTPConnection("127.0.0.1",server.server_port,timeout=3)
                    try:
                        conn.request("POST","/usage/accounts",body,headers)
                        response=conn.getresponse()
                        self.assertEqual(response.status,status)
                        response.read()
                    finally:
                        conn.close()
                query.assert_called_once_with(enabled={"codex"})
            finally:
                server.shutdown()
                thread.join()

    def test_optional_buckets_are_not_zero(self):
        with patch.object(reports,"codex_usage",return_value=[]):
            self.assertEqual(reports.query(reports.codex_days,[self.day]),dict(state="empty",days={}))
        with patch.object(reports,"codex_usage",return_value=[dict(startDate=self.day,tokens=0)]):
            self.assertEqual(reports.codex_days([self.day]),{self.day:0})

    def test_admin_pagination_and_actor_isolation(self):
        def model(actor):
            return dict(date=self.day+"T00:00:00Z",actor=dict(type="user_actor",email_address=actor),
                        model_breakdown=[dict(tokens=dict(input=10,output=5,cache_read=50,cache_creation=5))])
        pages=[dict(data=[model("qa@example.org"),model("other@example.org")],has_more=True,next_page="p2"),
               dict(data=[model("qa@example.org")],has_more=False)]
        with patch.dict(os.environ,{"TODA_CLAUDE_ADMIN_KEY":"fixture","TODA_CLAUDE_ACTOR":"qa@example.org"}), \
                patch.object(reports,"claude_page",side_effect=pages) as page:
            result=reports.query(reports.claude_days,[self.day])
            self.assertEqual(page.call_args.args[0]["page"],"p2")
            self.assertEqual(result,dict(state="ok",days={self.day:140}))
            self.assertNotIn("example.org",json.dumps(result))

    def test_no_broadening_ark_scope(self):
        data=dict(records=[dict(Day=self.day,TotalTokens="1200"),
                           dict(Day=self.day,TotalTokens="30"),dict(Day=self.day,ModelName="unrelated",TotalTokens="234")])
        with patch.dict(os.environ,{"TODA_ARK_MODEL":"doubao-test"}),patch.object(reports,"cli",return_value="arkcli"), \
                patch.object(reports.subprocess,"run") as run:
            run.return_value.stdout=json.dumps(data)
            self.assertEqual(reports.ark_days([self.day]),{self.day:1230})
            self.assertIn("--mine",run.call_args.args[0])
            self.assertIn("doubao-test",run.call_args.args[0])

    def test_report_cache_and_failure_isolation(self):
        with patch.dict(os.environ,{},clear=True),patch.object(reports,"codex_usage",side_effect=OSError("private")) as mock:
            cache=reports.Reports()
            enabled={"codex","claude","doubao"}
            result=cache.read(enabled)
            self.assertEqual(result,cache.read(enabled))
            self.assertEqual(mock.call_count,1)
            self.assertEqual(result["reports"]["claude"]["state"],"admin_required")
            self.assertEqual(result["reports"]["doubao"]["state"],"model_required")
            self.assertNotIn("private",json.dumps(result))


if __name__=="__main__":
    unittest.main()
