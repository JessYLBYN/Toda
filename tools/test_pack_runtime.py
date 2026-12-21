"""A shared macOS build cache must not leave host paths in the application."""
import ast
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from macos.pack_runtime import runtime_config


class RuntimeConfigTests(unittest.TestCase):
    @unittest.skipIf(os.name == "nt", "macOS cache symlinks")
    def test_shared_cache_paths_and_scratch_directories(self):
        with TemporaryDirectory() as root:
            real = Path(root).resolve() / "shared cache"
            real.mkdir()
            alias = Path(root) / "worktree"
            alias.symlink_to(real, target_is_directory=True)
            config = alias / "config.py"
            values = dict(flags=f"-I{real}/include -L{alias}/lib", count=3,
                          scratch="/private/var/folders/example/build")
            config.write_text("build_time_vars = " + repr(values))
            rendered = runtime_config(config, alias)
            cleaned = ast.literal_eval(ast.parse(rendered).body[1].value)
            self.assertEqual(cleaned, dict(flags="-I@TODA_PREFIX@/include -L@TODA_PREFIX@/lib", count=3))
            self.assertNotIn(str(real), rendered)
            self.assertNotIn(str(alias), rendered)
