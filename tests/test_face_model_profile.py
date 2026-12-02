import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
EXPECTED = {
    "finetuned": ("models/finetuned/iresnet50_arcface_final.onnx", "38bcf8038914effe0b6172012d5d76dbf183c5c5025edac0ee7656cdec1e1373"),
    "original": ("models/buffalo_l/w600k_r50.onnx", "4c06341c33c2ca1f86781dab0e829f88ad5b64be9fba56e56bc9ebdefc619e43"),
}

class CloneModelProfileTests(unittest.TestCase):
    def test_finetuned_default_and_separate_namespaces_are_declared(self):
        manifest = json.loads((ROOT / "models" / "model_profiles.json").read_text(encoding="utf-8-sig"))
        self.assertEqual(manifest["default_profile"], "finetuned")
        self.assertFalse(manifest["attendance_writes_enabled"])
        profiles = manifest["profiles"]
        self.assertEqual(set(profiles), {"finetuned", "original"})
        self.assertNotEqual(profiles["finetuned"]["gallery_table"], profiles["original"]["gallery_table"])
        for name, profile in profiles.items():
            self.assertEqual(profile["recognition_onnx"].replace("\\", "/"), EXPECTED[name][0])
            self.assertEqual(profile["sha256"], EXPECTED[name][1])
            self.assertEqual(len(profile["sha256"]), 64)

    def test_clone_configuration_keeps_writes_locked_and_uses_xampp_clone(self):
        db = (ROOT / "Model" / "Database.php").read_text(encoding="utf-8")
        launcher = (ROOT / "scripts" / "start_test_clone.ps1").read_text(encoding="utf-8")
        env = (ROOT / ".env.example").read_text(encoding="utf-8-sig")
        kiosk = (ROOT / "Controller" / "KioskController.php").read_text(encoding="utf-8")
        self.assertIn("doan_chamcong_ai_finetuned_test", db)
        self.assertIn("127.0.0.1", db)
        self.assertIn("3306", db)
        self.assertIn("doan_chamcong_ai_finetuned_test", launcher)
        self.assertNotIn("sqlcmd.exe", launcher.lower())
        self.assertIn("KIOSK_ATTENDANCE_WRITES_ENABLED=0", env)
        self.assertIn("getenv('KIOSK_ATTENDANCE_WRITES_ENABLED') !== '1'", kiosk)

if __name__ == "__main__":
    unittest.main()
