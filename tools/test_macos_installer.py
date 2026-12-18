"""Exercise the Installer hook with fake console, launchctl and app. Never run sudo."""
from pathlib import Path
import os
import shlex
import subprocess
import tempfile
from unittest import TestCase, skipUnless


@skipUnless(os.name == "posix", "Installer shell tests need POSIX")
class InstallerTests(TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.root = Path(root.name)
        self.app = self.root / "Applications/Toda.app"
        self.binary = self.app / "Contents/MacOS/Toda"
        self.binary.parent.mkdir(parents=True)
        self.binary.touch(mode=0o755)
        script = (Path(__file__).parent / "macos/postinstall").read_text()
        script = script.replace("app=/Applications/Toda.app", "app=" + shlex.quote(str(self.app)))
        script = script.replace("/usr/bin/stat -f %u /dev/console", 'echo "$CONSOLE_UID"')
        script = script.replace("/bin/launchctl", "fake_launchctl")
        self.script = """
fake_launchctl() {
    if [ "$1" = print ]; then [ "$GUI" = 1 ] && [ "$2" = "gui/$CONSOLE_UID" ]; return; fi
    printf '%s\\n' "$@"
}
""" + script

    def launch(self, user="501", volume="/", gui="1"):
        result = subprocess.run(["/bin/sh","-c",self.script,"postinstall","Toda.pkg","/Applications",volume],
                                check=True, capture_output=True, text=True, cwd=self.root,
                                env=dict(CONSOLE_UID=user, GUI=gui, PATH="/bin:/usr/bin"))
        return result.stdout.splitlines()

    def test_console_launch_once_in_background(self):
        for uid in ("501", "1018"):
            self.assertEqual(self.launch(uid), ["asuser",uid,"/usr/bin/sudo","-n","-H","-u","#"+uid,
                                               "--","/usr/bin/open","-g",str(self.app)])

    def test_never_launch_as_root_or_on_unavailable_session(self):
        for uid in ("0","201","-1","", "not a uid"):
            self.assertFalse(self.launch(uid))
        self.assertFalse(self.launch(gui="0"))
        self.assertFalse(self.launch(volume="/Volumes/Offline"))
        self.binary.unlink()
        self.assertFalse(self.launch())
