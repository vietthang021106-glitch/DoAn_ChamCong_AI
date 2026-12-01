import app as clone_app


def test_flask_database_write_routes_are_locked_by_default(monkeypatch):
    monkeypatch.setenv("CLONE_TEST_DB_WRITES_ENABLED", "0")
    client = clone_app.app.test_client()
    requests = [
        ("post", "/api/sensor", {"json": {"MaNV": 123, "NhipTim": 80, "SpO2": 98}}),
        ("post", "/api/chamcong", {"json": {"MaNV": 123, "MaTB": 1}}),
        ("post", "/api/assign_shift", {"json": {"MaNV": 123, "MaCa": 1}}),
        ("post", "/api/employees", {"json": {"HoTen": "test-only"}}),
        ("put", "/api/employees/123", {"json": {"HoTen": "test-only"}}),
    ]
    for method, path, kwargs in requests:
        response = getattr(client, method)(path, **kwargs)
        assert response.status_code == 423, (method, path, response.status_code)
        assert response.get_json()["code"] == "CLONE_TEST_DB_WRITES_DISABLED"


def test_clone_write_mode_requires_exact_explicit_one(monkeypatch):
    monkeypatch.setenv("CLONE_TEST_DB_WRITES_ENABLED", "true")
    assert clone_app.clone_test_db_writes_enabled() is False
    monkeypatch.setenv("CLONE_TEST_DB_WRITES_ENABLED", "1")
    assert clone_app.clone_test_db_writes_enabled() is True
