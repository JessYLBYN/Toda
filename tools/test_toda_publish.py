from copy import deepcopy
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
import zipfile

from build_toda_release import build, runtime
from publish_toda import REPO, release_info, verify_assets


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

    def test_read_only_verification(self):
        verify_assets(self.path, self.event, self.manifest)

    def test_local_build_without_remote_digest(self):
        root = self.path.parent.resolve()
        names = ["release.json", "notch-preview.html", "tools/notch_usage.py", "assets/notch/updates.js"]
        for name in names:
            (root / name).parent.mkdir(parents=True, exist_ok=True)
            (root / name).write_bytes(json.dumps(self.manifest).encode() if name == "release.json" else b"test")
        with patch("build_toda_release.ROOT", root), patch("build_toda_release.subprocess.check_output",
                return_value="\0".join(names).encode()), patch("builtins.print") as output:
            build()
        archive = root / "output" / self.path.name
        output.assert_called_with("SHA-256", hashlib.sha256(archive.read_bytes()).hexdigest())
        del self.asset["digest"]
        with self.assertRaisesRegex(SystemExit, "GitHub asset digest mismatch"):
            verify_assets(self.path, self.event, self.manifest)

    def test_wrong_release_and_bad_asset(self):
        for field,value in (("draft",True),("prerelease",True),("tag_name","v1.0.3"),
                            ("tag_name","v1.0.2-beta"),("assets",[])):
            event = deepcopy(self.event)
            event["release"][field]=value
            with self.assertRaises(SystemExit):
                release_info(event,self.manifest)
        self.asset["digest"]="sha256:"+"0"*64
        with self.assertRaises(SystemExit):
            verify_assets(self.path,self.event,self.manifest)

    @patch("publish_toda.subprocess.run")
    def test_installer_and_portable_checked_together(self, run):
        mac = self.path.with_name("Toda-v1.0.2-macOS.pkg")
        mac.write_bytes(b"installer")
        digest = hashlib.sha256(mac.read_bytes()).hexdigest()
        asset = dict(name=mac.name, size=mac.stat().st_size, state="uploaded", digest="sha256:"+digest)
        self.event["release"]["assets"].append(asset)
        verify_assets(self.path, self.event, self.manifest)
        self.assertEqual(run.call_args.args[0][-2:], [str(mac),"1.0.2"])
        asset["digest"] = None
        with self.assertRaises(SystemExit):
            verify_assets(self.path, self.event, self.manifest)
        run.assert_called_once()

    def test_local_installer_cannot_publish(self):
        self.event["release"]["assets"].append(dict(name="Toda-v1.0.2-macOS-local.pkg",
                                                     size=123, state="uploaded"))
        with self.assertRaises(SystemExit):
            verify_assets(self.path, self.event, self.manifest)

    def test_allowlist(self):
        for path in (".env",".git/config","tools/publish_toda.py","output/history.toda.jsonl",
                     "assets/notch/usage-snapshot.js","supabase/functions/toda-updates/index.ts"):
            self.assertFalse(runtime(path))
        for path in ("tools/notch_usage.py","assets/notch/updates.js","assets/notch/portrait-player.js"):
            self.assertTrue(runtime(path))
