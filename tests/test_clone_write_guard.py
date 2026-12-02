from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def test_clone_kiosk_writes_are_locked_by_default():
    env = (ROOT / ".env.example").read_text(encoding="utf-8-sig")
    values = {line.partition("=")[0]: line.partition("=")[2] for line in env.splitlines() if "=" in line}
    assert values.get("KIOSK_ATTENDANCE_WRITES_ENABLED") == "0"
    assert values.get("CLONE_TEST_DB_WRITES_ENABLED") == "0"

def test_clone_pdo_allowlist_targets_only_xampp_clone():
    source = (ROOT / "Model" / "Database.php").read_text(encoding="utf-8")
    assert "doan_chamcong_ai_finetuned_test" in source
    assert "127.0.0.1" in source
    assert "3306" in source
    assert "Refusing database settings outside the XAMPP clone allowlist" in source

def test_attendance_controller_requires_explicit_kiosk_enablement():
    source = (ROOT / "Controller" / "KioskController.php").read_text(encoding="utf-8")
    assert "getenv('KIOSK_ATTENDANCE_WRITES_ENABLED') !== '1'" in source

def test_legacy_account_seed_scaffolding_is_not_packaged():
    assert not (ROOT / "tools" / "seed_accounts.py").exists()
