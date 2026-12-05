import pytest
import requests
from fastapi.testclient import TestClient

import app as app_module

client = TestClient(app_module.app)


@pytest.fixture(autouse=True)
def reset_state(monkeypatch):
    app_module._rate_history.clear()
    app_module._cache.update(result=None, expires_at=0.0)
    monkeypatch.setattr(app_module, "save_gnss_sample", lambda *a, **k: None)


def test_health_without_database():
    assert client.get("/api/health").json()["status"] in {"ok", "degraded"}


def test_secret_compare():
    assert app_module._secret_matches("abc", "abc")
    assert not app_module._secret_matches("abd", "abc")
    assert not app_module._secret_matches(None, "abc")


def test_monitor_requires_secret(monkeypatch):
    monkeypatch.setattr(app_module, "CRON_SECRET", "s3cret")
    assert client.post("/api/monitor/run").status_code == 401
    assert client.post("/api/monitor/run", headers={"Authorization": "Bearer wrong"}).status_code == 401


def test_monitor_unconfigured_is_503(monkeypatch):
    monkeypatch.setattr(app_module, "CRON_SECRET", "")
    assert client.post("/api/monitor/run").status_code == 503


def test_admin_requires_secret(monkeypatch):
    monkeypatch.setattr(app_module, "ADMIN_SECRET", "adm")
    assert client.get("/api/admin/overview").status_code == 401
    assert client.get("/api/admin/overview", headers={"X-Admin-Secret": "nope"}).status_code == 401


GOOD = {"lat_cell": 31.5, "lon_cell": 34.8, "score": 80, "accuracy_m": 5, "fix_ratio": 0.9}


def test_gnss_sample_accepts_valid():
    assert client.post("/api/gnss/sample", json=GOOD).json() == {"ok": True}


@pytest.mark.parametrize("patch", [
    {"lat_cell": 91}, {"lon_cell": -181}, {"score": 101}, {"fix_ratio": 1.5},
    {"accuracy_m": -1}, {"score": "NaN"}, {"lat_cell": "abc"},
])
def test_gnss_sample_rejects_bad_values(patch):
    assert client.post("/api/gnss/sample", json={**GOOD, **patch}).status_code == 400


def test_gnss_sample_rejects_missing_field():
    bad = dict(GOOD)
    bad.pop("score")
    assert client.post("/api/gnss/sample", json=bad).status_code == 400


def test_gnss_sample_rate_limited():
    codes = [client.post("/api/gnss/sample", json=GOOD).status_code for _ in range(14)]
    assert 429 in codes


def test_calculate_falls_back_to_saved_result(monkeypatch):
    saved = {"file_name": "x.gz", "data1": 1, "data2": 2, "data3": 3, "data4": 4, "tls": 18}

    def boom():
        raise requests.ConnectionError("cddis down")

    monkeypatch.setattr(app_module, "calculate_latest", boom)
    monkeypatch.setattr(app_module, "latest_saved_result", lambda: dict(saved))
    body = client.post("/api/calculate").json()
    assert body["stale"] is True and body["data1"] == 1


def test_calculate_error_without_fallback_hides_details(monkeypatch):
    def boom():
        raise RuntimeError("secret internal detail user=abc")

    monkeypatch.setattr(app_module, "calculate_latest", boom)
    response = client.post("/api/calculate")
    assert response.status_code == 500
    assert "secret internal detail" not in response.text


def test_app_version_is_cached(monkeypatch):
    calls = []

    class R:
        status_code = 200

    monkeypatch.setattr(app_module.requests, "head", lambda *a, **k: calls.append(1) or R())
    app_module._apk_cache.update(expires=0.0, available=False)
    for _ in range(5):
        assert client.get("/api/app-version").json()["available"] is True
    assert len(calls) == 1


def test_air_planes_falls_back_and_drops_military(monkeypatch):
    calls = []

    class R:
        def __init__(self, status, body):
            self.status_code, self.ok, self._b = status, status == 200, body

        def json(self):
            return self._b

    def fake_get(url, **kw):
        calls.append(url)
        if "adsb.fi" in url:
            return R(403, {})
        return R(200, {"ac": [{"hex": "a", "flight": "ISR762", "lat": 32.4, "lon": 34.1, "alt_baro": 10625, "nic": 8, "extra": 1}, {"hex": "b", "lat": 32, "lon": 34, "dbFlags": 1}]})

    monkeypatch.setattr(app_module.requests, "get", fake_get)
    app_module._air_cache.clear()
    r = client.get("/api/air/planes", params={"lat": 32.08, "lon": 34.78})
    assert r.status_code == 200
    j = r.json()
    assert j["src"] == "adsb.lol" and len(j["ac"]) == 1 and "extra" not in j["ac"][0] and j["ac"][0]["flight"] == "ISR762"
    n = len(calls)
    client.get("/api/air/planes", params={"lat": 32.081, "lon": 34.781})
    assert len(calls) == n  # cached for the same cell


def test_air_route(monkeypatch):
    class R:
        ok, status_code = True, 200

        def json(self):
            return {"response": {"flightroute": {"airline": {"name": "Arkia"}, "origin": {"iata_code": "ETM", "municipality": "Eilat"}, "destination": {"iata_code": "TLV", "municipality": "Tel Aviv"}}}}

    monkeypatch.setattr(app_module.requests, "get", lambda url, **kw: R())
    app_module._route_cache.clear()
    j = client.get("/api/air/route", params={"cs": "aiz1846"}).json()
    assert j["cs"] == "AIZ1846" and j["from"]["iata"] == "ETM" and j["to"]["city"] == "Tel Aviv"
