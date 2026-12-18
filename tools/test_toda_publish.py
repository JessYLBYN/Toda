from copy import deepcopy
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock
import zipfile

from build_toda_release import runtime
from publish_toda import REPO, release_info, sync


class Publishing(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name)/"Toda-v1.0.2.zip"
        self.manifest = dict(version="1.0.2",repository=REPO)
        with zipfile.ZipFile(self.path, "w") as f:
            f.writestr("Toda/release.json", json.dumps(self.manifest))
            f.writestr("Toda/notch-preview.html", b"test")
        self.sha = hashlib.sha256(self.path.read_bytes()).hexdigest()
        self.asset = dict(name=self.path.name,state="uploaded",size=self.path.stat().st_size,
                          digest="sha256:"+self.sha)
        self.event = dict(action="published",repository=dict(full_name=REPO),release=dict(
            tag_name="v1.0.2", draft=False, prerelease=False, assets=[self.asset], body="更新说明"))
        self.client = Mock()

    def test_release_only_after_verified_upload(self):
        self.client.post.side_effect=[dict(sha256=self.sha),dict(version="1.0.2")]
        sync(self.path,self.event,self.manifest,self.client)
        stage, publish = self.client.post.call_args_list
        self.assertEqual(stage.args,("/stage/1.0.2/"+self.sha,self.path.read_bytes()))
        self.assertEqual(publish.args[0],"/publish/1.0.2")
        self.assertEqual(json.loads(publish.args[1]),dict(
            bytes=self.asset["size"],sha256=self.sha,parts=[self.sha],notes="更新说明"))

    def test_wrong_release_and_bad_asset(self):
        for field,value in (("draft",True),("prerelease",True),("tag_name","v1.0.3"),
                            ("tag_name","v1.0.2-beta"),("assets",[])):
            event = deepcopy(self.event)
            event["release"][field]=value
            with self.assertRaises(SystemExit):
                release_info(event,self.manifest)
        self.asset["digest"]="sha256:"+"0"*64
        with self.assertRaises(SystemExit):
            sync(self.path,self.event,self.manifest,self.client)
        self.client.post.assert_not_called()

    def test_failed_chunk_never_announced(self):
        self.client.post.return_value=dict(sha256="0"*64)
        with self.assertRaises(SystemExit):
            sync(self.path,self.event,self.manifest,self.client)
        self.assertEqual(self.client.post.call_count,1)

    def test_allowlist(self):
        for path in (".env",".git/config","tools/publish_toda.py","output/history.toda.jsonl",
                     "assets/notch/usage-snapshot.js","supabase/functions/toda-updates/index.ts"):
            self.assertFalse(runtime(path))
        for path in ("tools/notch_usage.py","assets/notch/updates.js","assets/notch/portrait-player.js"):
            self.assertTrue(runtime(path))
