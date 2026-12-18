"""Update checks use isolated manifests and mocked public production responses."""
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

from notch_connections import Connections
from notch_updates import HOST, ENDPOINT, download_url, Updates, CHECK_INTERVAL, RETRY_INTERVAL, MANUAL_INTERVAL
from notch_usage import Preview, PreviewServer


class ReleaseChecks(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.manifest = self.root / 'release.json'
        self.manifest.write_text('{"version":"0.9.9"}')
        self.checker = Updates(self.manifest, {})
        https = patch("notch_updates.http.client.HTTPSConnection")
        self.https = https.start()
        self.addCleanup(https.stop)
        self.conn = self.https.return_value
        self.response = self.conn.getresponse.return_value
        self.response.status = 200
        self.release()

    def release(self, number="0.10.0", **extra):
        body = dict(version=number, notes="修复显示问题", download_url=download_url(number), sha256="a"*64)
        body.update(extra)
        self.response.read.return_value = json.dumps({"release": body}).encode()

    def test_numeric_versions_and_fixed_target(self):
        result = self.checker.check()
        self.assertEqual(result,dict(current="0.9.9",status="available",latest="0.10.0",
            url=download_url("0.10.0"),notes="修复显示问题",sha256="a"*64))
        self.https.assert_called_once_with(HOST,timeout=6)
        self.conn.request.assert_called_once_with("GET",ENDPOINT,
            headers={"Accept":"application/json","User-Agent":"Toda-Update"})
        self.conn.close.assert_called_once()
        for number in ("0.9.9","0.9.8","0.8.10"):
            self.release(number)
            self.assertEqual(Updates(self.manifest,{}).check(),dict(current="0.9.9",status="current"))
        self.response.read.return_value=b'{"release":null}'
        self.assertEqual(Updates(self.manifest,{}).check()["status"],"current")

    def test_never_flags_preview_or_invalid_payloads(self):
        for number, extra in [("2.0.0",dict(download_url="https://untrusted.invalid/")),
                ("2.0.0",dict(download_url=download_url("2.1.0"))),("2.0.0",dict(sha256="")),
                ("2.0.0",dict(notes=" ")), ("2.0.0-beta",{}),("1.2.3/../../x",{}),
                ("01.1.1",{}),("v1.0.0",{}),(None,{})]:
            self.release(number,**extra)
            self.assertEqual(Updates(self.manifest,{}).check()["status"], "unavailable")
        for payload in (b'{}',b'[]',b'{"release":{}}',b'x'*33000):
            self.response.read.return_value=payload
            self.assertEqual(Updates(self.manifest,{}).check()["status"], "unavailable")
        self.release()
        for code in [302,403,404,429,500]:
            self.response.status=code
            self.assertEqual(Updates(self.manifest,{}).check()["status"], "unavailable")

    def test_disabled_or_invalid_config_never_connects(self):
        status=Updates(self.manifest,dict(TODA_RELEASE_REPOSITORY="")).check()["status"]
        self.assertEqual(status,"unconfigured")
        self.manifest.write_text('{}')
        self.assertEqual(Updates(self.manifest,{}).check()["status"],"unavailable")
        self.https.assert_not_called()

    def test_cache_throttle_outage_and_recovery(self):
        with patch("notch_updates.time.monotonic",return_value=0) as clock:
            first=self.checker.check()
            clock.return_value=MANUAL_INTERVAL-1
            self.assertEqual(self.checker.check(True),first)
            clock.return_value=CHECK_INTERVAL-1
            self.assertEqual(self.checker.check(),first)
            self.assertLessEqual(self.checker.next_check(),2)
            self.assertEqual(self.conn.request.call_count,1)
            self.conn.request.side_effect=TimeoutError()
            after=self.checker.check(True)
            self.assertEqual(after["status"],"unavailable")
            self.assertEqual(after["url"],first["url"])
            self.conn.request.side_effect=None
            self.release("0.9.9")
            clock.return_value+=RETRY_INTERVAL
            self.assertEqual(self.checker.check(),dict(current="0.9.9",status="current"))
            self.assertEqual(self.conn.request.call_count,3)

    def test_single_request_for_multiple_clients(self):
        with ThreadPoolExecutor(max_workers=6) as pool:
            statuses=list(pool.map(lambda _:self.checker.check()["status"],range(12)))
        self.assertEqual(set(statuses),{"available"})
        self.assertEqual(self.conn.request.call_count,1)

    def test_same_origin_only(self):
        class Quiet(Preview):
            def log_message(self,*a): pass
        cfg=Connections(self.root,{},'linux','test')
        with PreviewServer(("127.0.0.1",0),Quiet,connections=cfg) as server:
            server.updates=self.checker
            thread=threading.Thread(target=server.serve_forever,args=(.02,),daemon=True)
            thread.start()
            try:
                valid={"X-Toda-Update":"check"}
                for headers,code in [({},403),({**valid,"Origin":"https://example.org"},403),
                    ({"X-Toda-Update":"bad"},403), (valid,200),({"X-Toda-Update":"refresh"},200)]:
                    conn=HTTPConnection("127.0.0.1",server.server_port,timeout=2)
                    try:
                        conn.request("GET","/updates.json",headers=headers)
                        response=conn.getresponse()
                        self.assertEqual(response.status,code)
                        if code==200:
                            self.assertEqual(json.loads(response.read())["status"],"available")
                    finally:
                        conn.close()
                self.assertEqual(self.conn.request.call_count,1)
            finally:
                server.shutdown()
                thread.join()


if __name__=="__main__":
    unittest.main()
