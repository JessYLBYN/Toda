"""Unsigned Windows installers must stay separate from release downloads."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from notch_updates import download_url
from windows.build import installer, unsigned_version


class UnsignedInstallerTests(unittest.TestCase):
    def test_stable_source_has_test_label_and_preserves_product_version(self):
        manifest = {"version": "1.0.2"}
        label, revision = unsigned_version(manifest)
        self.assertEqual((label, revision), ("v1.0.2-unsigned-test", 0))
        self.assertEqual(manifest, {"version": "1.0.2"})
        self.assertFalse(download_url("1.0.2", windows=True).endswith(f"/Toda-{label}-Windows-x64.msi"))
        with TemporaryDirectory() as temp:
            folder = Path(temp)
            (folder / "Toda.exe").touch()
            product = installer(folder, manifest["version"], "Toda " + label).find("Product")
            self.assertEqual(product.get("Version"), "1.0.2")
            self.assertEqual(product.find("MajorUpgrade").get("AllowSameVersionUpgrades"), "yes")

    def test_preview_still_has_its_own_label(self):
        self.assertEqual(unsigned_version({"version": "1.0.2", "preview": 3}), ("v1.0.2-preview.3", 3))

    def test_invalid_manifests_do_not_fall_back_to_a_test_build(self):
        for value in (None, 0, -1, True, "1"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                unsigned_version({"version": "1.0.2", "preview": value})
        for value in ("1.0", "1.0.2-beta", "1.0.2/../", None):
            with self.subTest(value=value), self.assertRaises(ValueError):
                unsigned_version({"version": value})
