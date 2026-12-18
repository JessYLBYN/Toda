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

    @staticmethod
    def listing(number="0.10.0", macos=False, windows=False, **extra):
        url = download_url(number, macos, windows)
        asset = dict(name=url.split("/")[-1], browser_download_url=url, state="uploaded",
                     size=150, digest="sha256:" + "a"*64)
        asset.update(extra)
        return dict(tag_name="v"+number, draft=False, prerelease=False,
                    published_at="2026-12-18T12:00:00Z", body="修复显示问题", assets=[asset])

    def release(self, number="0.10.0", **extra):
        self.response.read.return_value = json.dumps([self.listing(number, **extra)]).encode()

    def test_numeric_versions_and_fixed_target(self):
        result = self.checker.check()
        self.assertEqual(result,dict(current="0.9.9",status="available",latest="0.10.0",
            url=download_url("0.10.0"),notes="修复显示问题",sha256="a"*64))
        self.https.assert_called_once_with(HOST,timeout=6)
        self.conn.request.assert_called_once_with("GET",ENDPOINT,
            headers={"Accept":"application/vnd.github+json","User-Agent":"Toda-Update"})
        self.conn.close.assert_called_once()
        for number in ("0.9.9","0.9.8","0.8.10"):
            self.release(number)
            self.assertEqual(Updates(self.manifest,{}).check(),dict(current="0.9.9",status="current"))
        self.response.read.return_value=b'[]'
        self.assertEqual(Updates(self.manifest,{}).check()["status"],"current")

    def test_platform_assets_and_numeric_order(self):
        releases = [self.listing("2.3.0"),self.listing("2.1.2",True),self.listing("2.2.0",True)]
        self.response.read.return_value = json.dumps(releases).encode()
        self.assertEqual(self.checker.check()["url"],download_url("2.3.0"))
        result = Updates(self.manifest, {"TODA_MAC_APP":"1"}).check()
        self.assertEqual(result["url"],"https://github.com/JessYLBYN/Toda/releases/download/v2.2.0/Toda-v2.2.0-macOS.pkg")
        self.release()
        self.assertEqual(Updates(self.manifest, {"TODA_MAC_APP":"1"}).check()["status"], "current")

    def test_windows_msi_and_preview_graduation(self):
        self.manifest.write_text('{"version":"1.0.2","preview":1}')
        env = {"TODA_WINDOWS_APP": "1"}
        releases = [self.listing("1.0.3"), self.listing("1.0.4", True),
                    self.listing("1.0.2", windows=True)]
        self.response.read.return_value = json.dumps(releases).encode()
        result = Updates(self.manifest, env).check()
        self.assertEqual(result["current"], "1.0.2-preview.1")
        self.assertEqual(result["url"], "https://github.com/JessYLBYN/Toda/releases/download/v1.0.2/Toda-v1.0.2-Windows-x64.msi")
        releases[-1]["prerelease"] = True
        self.response.read.return_value = json.dumps(releases).encode()
        self.assertEqual(Updates(self.manifest,env).check()["status"],"current")

    def test_skip_previews_and_unfinished_assets(self):
        row = self.listing()
        for changes in (dict(draft=True),dict(prerelease=True),dict(published_at=None),
                        dict(assets=[]),dict(tag_name="v1.0.2-beta"),dict(tag_name="01.0.0"),
                        dict(assets=[dict(row["assets"][0],state="new")])):
            self.response.read.return_value = json.dumps([dict(row,**changes)]).encode()
            self.assertEqual(Updates(self.manifest,{}).check()["status"],"current")

    def test_never_flags_invalid_payloads(self):
        for extra in [dict(browser_download_url="https://untrusted.invalid/"),
                      dict(browser_download_url=download_url("2.1.0")),
                      dict(digest=""),dict(size=0),dict(digest="sha256:"+"A"*64)]:
            self.release("2.0.0",**extra)
            self.assertEqual(Updates(self.manifest,{}).check()["status"], "unavailable")
        for payload in (b'{}',b'[null]',b'{"release":{}}',b' '*2100000+b'[]'):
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
