"""Exercise provider permissions, upstream contracts and usage without real keys or calls."""
import json
import io
import time
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from notch_chat_store import ChatStore, ChatError
from notch_connections import Connections
from notch_providers import PROVIDERS, counts, invoke, request_body, answer, record_usage
from notch_usage_daily import UsageCollector
from notch_usage_capture import capture


def fixture_env():
    values = {p.credential: uuid4().hex for p in PROVIDERS.values()}
    values["TODA_KAON_API_KEY"] = "sk-kaon-" + uuid4().hex
    values["TODA_KAON_MODEL"] = "fixture/summary"
    return values


def response(key, serial, text="OK"):
    result = dict(id="response-" + str(serial), model=PROVIDERS[key].model or "fixture/summary")
    if key == "grok":
        return dict(result, status="completed",
                    output=[dict(type="reasoning"),dict(type="message", role="assistant",
                            content=[dict(type="output_text", text=text)])],
                    usage=dict(input_tokens=10, output_tokens=5, total_tokens=15,
                               output_tokens_details=dict(reasoning_tokens=3)))
    return dict(result, choices=[dict(message=dict(content=text, reasoning_content="private"))],
                usage=dict(prompt_tokens=10, completion_tokens=5, total_tokens=15,
                           prompt_tokens_details=dict(cached_tokens=6)))


class ProviderTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        env = fixture_env()
        self.config = Connections(root, env, version="test")
        self.store = ChatStore(root / "chat.sqlite3")
        self.collector = UsageCollector(root, env)
        self.config.save(dict(revision="",version="test",usage=list(PROVIDERS),progress=[],language="zh"))
        https = patch("notch_providers.http.client.HTTPSConnection")
        self.https = https.start()
        self.addCleanup(https.stop)
        self.conn = self.https.return_value
        self.res = self.conn.getresponse.return_value
        self.res.status = 200

    def post(self, key, serial):
        provider = PROVIDERS[key]
        model = provider.model or self.config.env["TODA_KAON_MODEL"]
        data = request_body(key,model,[dict(role="user",content="sample step")])
        self.res.read.return_value = json.dumps(response(key,serial)).encode()
        result = invoke(provider,self.config.env[provider.credential],data,timeout=12)
        usage = counts(key,result)
        if usage:
            record_usage(self.config,key,model,uuid4().hex,result,usage)
        return result

    def test_contracts_and_totals(self):
        for k,p in PROVIDERS.items():
            a = self.post(k, 1)
            self.https.assert_called_with(p.host, timeout=12)
            args,kw = self.conn.request.call_args
            self.assertEqual(args, ("POST", p.path))
            self.assertTrue(kw["headers"]["Authorization"] == "Bearer " + self.config.env[p.credential])
            data = json.loads(kw["body"])
            self.assertEqual(data["model"], p.model or "fixture/summary")
            if k == "grok":
                self.assertFalse(data["store"])
            self.assertEqual(data.get("messages",data.get("input")), [dict(role="user",content="sample step")])
            self.assertTrue(a["id"])
            self.post(k, 1)
            log = (self.config.path.parent / (k + ".jsonl")).read_text()
            self.assertNotIn("response-",log)
            self.assertNotIn("sample step",log)
        result = self.collector.read(enabled=list(PROVIDERS))
        day = result["days"][-1]
        self.assertEqual((day["input"],day["output"],day["total"]),(50,25,75))
        self.assertEqual(sum(n or 0 for n in day["hours"]),75)
        self.assertEqual(len(day["models"]),5)
        self.assertEqual(set(day["agents"]),set(PROVIDERS))
        inbox = self.store.read(0)
        self.assertNotIn("private",json.dumps(inbox))
        self.assertNotIn("session",json.dumps(inbox))
        for p in PROVIDERS.values():
            secret = self.config.env[p.credential]
            self.assertFalse(secret in json.dumps([self.config.describe(),result,inbox]))

    def test_legacy_permissions_do_not_become_session_or_summary_grants(self):
        state = self.config.read()
        raw = json.loads(self.config.path.read_bytes())
        raw["chat"] = list(PROVIDERS)
        self.config.path.write_text(json.dumps(raw))
        self.assertNotIn("chat",self.config.describe())
        self.assertNotIn("summaryProvider", self.config.describe())
        self.assertEqual(self.config.allowed()["progress"],[])
        with self.assertRaises(ValueError):
            self.config.save(dict(revision=state["revision"],version="test",usage=[],progress=[],
                                  chat=["qwen"],language="zh"))

    def test_import_metadata_only_with_dedup(self):
        for key in PROVIDERS:
            self.post(key, 1)
            rows = []
            for serial in [1, 2, 2]:
                data = response(key, serial, "Never store me")
                data["created_at" if key == "grok" else "created"] = int(time.time()) - 5
                rows.append(json.dumps(data))
            rows.append(json.dumps(response(key, 3)))  # no timestamp
            stream = io.BytesIO("\n".join(rows).encode())
            self.assertEqual(capture(key, stream, self.config.home, env=self.config.env,
                                     connections=self.config), 3)
            contents = (self.config.path.parent / (key + ".jsonl")).read_text()
            self.assertNotIn("Never store me", contents)
            self.assertNotIn("response-", contents)
        day = self.collector.read(enabled=list(PROVIDERS))["days"][-1]
        self.assertEqual(day["total"], 150)

    def test_rejection_and_ambiguous_failures(self):
        self.res.status = 401
        with self.assertRaisesRegex(ChatError,"model_auth"):
            self.post("qwen", 1)
        self.res.status = 302
        with self.assertRaisesRegex(ChatError,"model_unavailable"):
            self.post("qwen", 1)
        self.assertEqual(self.conn.request.call_count,2)
        self.assertEqual(self.store.read(0)["messages"],[])
        self.assertIsNone(self.collector.read(enabled=["qwen"])["days"][-1]["total"])

    def test_usage_missing_or_invalid(self):
        for n in [True,-1,"1",1.5,2**54]:
            self.assertIsNone(counts("qwen",dict(usage=dict(prompt_tokens=n,completion_tokens=3))))
        incomplete = response("qwen",1)
        incomplete.pop("usage")
        self.assertIsNone(counts("qwen",incomplete))
        self.assertEqual(self.store.read(0)["messages"],[])

    def test_only_public_answer(self):
        for key in PROVIDERS:
            self.assertEqual(answer(key,response(key,1,"summary")),("summary",False))
        self.https.assert_not_called()


if __name__ == "__main__":
    unittest.main()
