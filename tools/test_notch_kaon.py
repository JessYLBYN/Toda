"""No network, account, real credentials or changes outside a temporary sandbox."""
import getpass
import io
import json
import os
import runpy
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from notch_kaon import PROVIDER, MODEL, configure, catalog, prompt_hidden, run_sample
from notch_providers import credential_for, model_for
from notch_connections import Connections
from test_notch_providers import response

DEFAULT = "kaon/gemini-3.1-flash-lite"


class TestLocalKaon(unittest.TestCase):
    def setUp(self):
        fake = patch("notch_kaon.http.client.HTTPSConnection")
        self.client = fake.start()
        self.addCleanup(fake.stop)
        self.conn = self.client.return_value
        self.result = self.conn.getresponse.return_value
        self.result.status = 200
        self.secret = "sk-kaon-" + uuid4().hex
        self.env = {PROVIDER.credential:self.secret}
        self.result.read.return_value = json.dumps(dict(data=[
            dict(id=DEFAULT),dict(id=self.secret),dict(id="bad\nlabel"),
            dict(id="demo/summary"),dict(id="kaon_pat_"+uuid4().hex),dict(name="no id")
        ])).encode()

    def test_selection_and_boundaries(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        output = io.StringIO()
        local = {}
        with redirect_stdout(output), patch("notch_kaon.prompt_hidden",return_value=self.secret) as ask:
            configure(local)
        ask.assert_called_once()
        self.assertTrue(local[PROVIDER.credential] == self.secret)
        self.assertEqual(model_for("kaon",local),DEFAULT)
        self.client.assert_called_once_with("kaon-router.kaonai.com",timeout=10)
        self.assertEqual(self.conn.request.call_args.args,("GET","/v1/models"))
        self.assertTrue(self.conn.request.call_args.kwargs["headers"]["Authorization"]=="Bearer "+self.secret)
        self.assertEqual(self.conn.request.call_count,1)
        self.conn.close.assert_called_once()
        cfg = Connections(Path(tmp.name),local,version="test")
        self.assertEqual(cfg.summary_provider,"kaon")
        self.assertNotIn("summaryProvider",cfg.describe())
        cfg.save(dict(revision="",version="test",language="zh",usage=[],progress=["codex"]))
        self.assertNotIn("summaryProvider",cfg.path.read_text())
        self.assertNotIn(self.secret, [os.environ.get(PROVIDER.credential)])
        self.assertFalse(self.secret in (output.getvalue()+json.dumps(cfg.describe())+cfg.path.read_text()))
        self.assertIn(DEFAULT, output.getvalue())
        self.assertNotIn("demo/summary",output.getvalue())

    def test_preset_and_no_admin_credential(self):
        self.assertEqual(model_for("kaon",self.env),DEFAULT)
        for invalid in ("kaon_pat_"+uuid4().hex, "bad", "sk-kaon-" + uuid4().hex+"\r\nheader"):
            env = {PROVIDER.credential:invalid,MODEL:"fixture/model"}
            self.assertFalse(credential_for("kaon",env))
            with self.assertRaises(ValueError):
                configure(env)
        self.assertFalse(credential_for("qwen",{"DASHSCOPE_API_KEY":self.secret}))
        self.assertIsNone(model_for("kaon",{MODEL:self.secret}))
        self.client.assert_not_called()

    def test_auth_error_and_redirect(self):
        for status in [401,403]:
            self.result.status = status
            with self.assertRaises(PermissionError):
                configure(self.env)
        self.result.status = 302
        self.assertIsNone(catalog(self.env))
        self.assertEqual(self.conn.request.call_count,3)
        self.result.read.assert_not_called()

    def test_missing_model_never_switches_to_another(self):
        for rows in ([],[dict(id="demo/summary")]):
            self.result.read.return_value = json.dumps(dict(data=rows)).encode()
            with self.assertRaises(PermissionError):
                configure(self.env)
        self.assertEqual(self.conn.request.call_count,2)

    def test_only_backup_available_at_setup(self):
        from notch_providers import KAON_FALLBACK, summary_models
        self.result.read.return_value = json.dumps(dict(data=[dict(id=KAON_FALLBACK)])).encode()
        with redirect_stdout(io.StringIO()):
            configure(self.env)
        self.assertEqual(summary_models("kaon",self.env),(KAON_FALLBACK,))

    def test_offline_default(self):
        self.conn.request.side_effect=TimeoutError()
        with patch("notch_kaon.prompt_hidden") as ask,redirect_stdout(io.StringIO()):
            configure(self.env)
        ask.assert_not_called()
        self.assertEqual(model_for("kaon",self.env),DEFAULT)
        self.conn.close.assert_called_once()

    def test_real_startup_keeps_private_configuration(self):
        path = Path(__file__).with_name("notch_usage.py").resolve()
        def verify(server):
            self.assertIs(server.connections, server.stages.config)
            self.assertNotIn(PROVIDER.credential, os.environ)
            self.assertTrue(credential_for("kaon", server.connections.env) == self.secret)
            info = next(p for p in server.connections.describe()["providers"] if p["id"] == "kaon")
            self.assertTrue(server.connections.describe()["remotePlans"])
            self.assertEqual(set(info), {"id", "name"})
            self.assertEqual(model_for("kaon",server.connections.env), DEFAULT)
            self.assertFalse(self.secret in json.dumps(info))
        with tempfile.TemporaryDirectory() as home, patch.dict(os.environ, {"HOME":home}, clear=True), \
             patch.object(sys, "argv", [str(path), "--kaon"]), patch("os.chdir"), \
             patch("notch_kaon.prompt_hidden", return_value=self.secret), \
             patch("http.server.ThreadingHTTPServer.serve_forever", autospec=True,side_effect=verify) as start, \
             redirect_stdout(io.StringIO()) as output:
            runpy.run_path(str(path), run_name="__main__")
            start.assert_called_once()
            self.assertFalse(self.secret in output.getvalue())

    def test_native_pipe_has_no_inherited_secret(self):
        path = Path(__file__).with_name("notch_usage.py").resolve()
        for body, enabled in [(self.secret.encode(), True), (b"not-a-key", False), (b"", False)]:
            def verify(server):
                self.assertNotIn(PROVIDER.credential, os.environ)
                self.assertNotIn("TODA_SUMMARY_PIPE", os.environ)
                self.assertEqual(server.connections.describe()["remotePlans"], enabled)
                self.assertNotIn(self.secret, json.dumps(server.connections.describe()))
            stream = io.TextIOWrapper(io.BytesIO(body))
            with tempfile.TemporaryDirectory() as home, patch.dict(os.environ, {
                    "HOME":home, "TODA_MAC_APP":"1", "TODA_SUMMARY_PIPE":"1"}, clear=True), \
                 patch.object(sys,"stdin",stream), patch.object(sys,"argv",[str(path)]), patch("os.chdir"), \
                 patch("http.server.ThreadingHTTPServer.serve_forever", autospec=True,side_effect=verify), \
                 redirect_stdout(io.StringIO()) as output:
                runpy.run_path(str(path), run_name="__main__")
                self.assertNotIn(self.secret, output.getvalue())
            stream.close()

    def test_explicit_override(self):
        with redirect_stdout(io.StringIO()):
            configure(dict(self.env, TODA_KAON_MODEL="demo/summary"))
            with self.assertRaises(ValueError):
                configure(dict(self.env, TODA_KAON_MODEL=self.secret))
        self.client.assert_not_called()

    def test_synthetic_probe(self):
        rows = [dict(id=0,label="查布局",detail="检查任务列表的布局。"),
                dict(id=1,label="调间距",detail="把间距从 16 像素调整为 12 像素。"),
                dict(id=2,label="验窄屏",detail="核对窄屏显示效果。")]
        def reply(text):
            self.result.read.return_value = json.dumps(response("kaon",1,text)).encode()
        reply("```json\n" + json.dumps(rows) + "\n```")
        output = io.StringIO()
        with redirect_stdout(output):
            run_sample(self.env)
        self.client.assert_called_once_with("kaon-router.kaonai.com",timeout=12)
        self.assertEqual(self.conn.request.call_args.args,("POST","/v1/chat/completions"))
        payload = json.loads(self.conn.request.call_args.kwargs["body"])
        self.assertEqual(payload["model"],DEFAULT)
        self.assertEqual(len(json.loads(payload["messages"][1]["content"])),3)
        self.assertIn("调间距",output.getvalue())
        self.assertIn("Token 输入 10 输出 5",output.getvalue())
        self.assertFalse(self.secret in output.getvalue()+str(payload))
        for bad in ("oops", "preface "+json.dumps(rows),json.dumps(rows).replace("16 ","14 "),
                    json.dumps([dict(rows[0], label="泄漏"+self.secret)]+rows[1:])):
            reply(bad)
            with self.assertRaises(ValueError), redirect_stdout(output):
                run_sample(self.env)
        self.assertFalse(self.secret in output.getvalue())
        self.result.status = 403
        with self.assertRaisesRegex(ValueError,"授权"):
            run_sample(self.env)

    def test_no_input_echo_or_unattended_prompt(self):
        with patch("sys.stdin.isatty",return_value=False),patch("getpass.getpass") as ask:
            with self.assertRaises(ValueError):
                prompt_hidden("test")
            ask.assert_not_called()
        with patch("sys.stdin.isatty",return_value=True),patch("getpass.getpass",side_effect=getpass.GetPassWarning()):
            with self.assertRaises(ValueError):
                prompt_hidden("test")
        self.client.assert_not_called()


if __name__=="__main__":
    unittest.main()
