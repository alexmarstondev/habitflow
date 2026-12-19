"""Barcode nutrition lookup — Open Food Facts proxy, validation and fallbacks."""
from __future__ import annotations

import httpx
import pytest
from fastapi.testclient import TestClient

from backend.api import SESSION_COOKIE, _create_browser_session, app
import backend.api as api
from backend.services import nutrition

NUTELLA = {
    "code": "3017620422003",
    "status": "success",
    "errors": [],
    "product": {
        "code": "3017620422003",
        "product_name": "Nutella",
        "brands": "Ferrero, Nutella",
        "quantity": "400 g",
        "nutriments": {
            "energy-kcal_100g": 539,
            "energy_100g": 2252,
            "proteins_100g": "6.3",  # OFF's real key is plural; singular is a fallback below
            "carbohydrates_100g": "57,5",
            "fat_100g": 30.9,
        },
    },
}


def _client(uid: str) -> TestClient:
    api.habitflow.data.setdefault("users", {}).setdefault(uid, {
        "display_name": "Barcode Tester", "habits": [], "days": {}, "focus_sessions": [],
    })
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, _create_browser_session(uid))
    return client


def test_normalize_barcode_accepts_gs1_lengths_and_rejects_junk():
    assert nutrition.normalize_barcode("3017 620-422003") == "3017620422003"
    assert nutrition.normalize_barcode("12345678") == "12345678"      # EAN-8
    assert nutrition.normalize_barcode("123456789012") == "123456789012"  # UPC-A
    assert nutrition.normalize_barcode("12345678901234") == "12345678901234"  # GTIN-14
    for bad in ("", "12345", "123456789", "12345678901", "123456789012345",
                "abcdefgh", "626012345678x", "۶۲۶۰۱۲۳۴۵۶۷۸۹۰"):
        with pytest.raises(Exception) as error:
            nutrition.normalize_barcode(bad)
        assert getattr(error.value, "status_code", None) == 422


def test_lookup_maps_off_payload_to_per_100g_with_source():
    seen: list[str] = []

    def fetch(barcode: str):
        seen.append(barcode)
        return 200, NUTELLA

    result = nutrition.lookup_barcode("3017-620 422003", fetch=fetch)
    assert seen == ["3017620422003"]
    assert result["barcode"] == "3017620422003"
    assert result["found"] is True and result["reason"] == ""
    assert result["name"] == "Nutella"
    assert result["brand"] == "Ferrero"
    assert result["quantity"] == "400 g"
    assert result["source"] == "Open Food Facts"
    assert result["per_100g"] == {"calories": 539.0, "protein": 6.3, "carbs": 57.5, "fat": 30.9}


def test_lookup_converts_kilojoules_and_never_invents_missing_energy():
    kj_only = {
        "product": {
            "product_name_fa": "نان تست",
            "brands": "",
            "nutriments": {
                "energy_100g": "1000",
                "protein_100g": "4.2",
                "carbohydrates_100g": "abc",
                "fat_100g": -4,
            },
        },
    }
    result = nutrition.lookup_barcode("6260000000001", fetch=lambda _code: (200, kj_only))
    assert result["found"] is True
    assert result["name"] == "نان تست" and result["brand"] == ""
    assert result["per_100g"] == {"calories": round(1000 / 4.184, 1), "protein": 4.2, "carbs": 0.0, "fat": 0.0}

    for nutriments in ({"energy-kcal_100g": "unknown"}, {"energy-kcal_100g": 0}, {}):
        body = {"product": {"product_name": "بی‌انرژی", "brands": "برند", "nutriments": nutriments}}
        missing = nutrition.lookup_barcode("6260000000001", fetch=lambda _code, body=body: (200, body))
        assert missing["found"] is False
        assert missing["reason"] == "no_nutrition"
        assert missing["name"] == "بی‌انرژی" and missing["brand"] == "برند"
        assert missing["per_100g"] is None


def test_lookup_degrades_on_not_found_and_upstream_failures():
    assert nutrition.lookup_barcode("6260000000000", fetch=lambda _c: (404, {"status": "failure"}))["reason"] == "not_found"
    assert nutrition.lookup_barcode("6260000000000", fetch=lambda _c: (200, {"status": "failure"}))["reason"] == "not_found"

    def boom(_code: str):
        raise httpx.ConnectError("network unreachable")

    for fetch in (lambda _c: (500, {"error": "oops"}), lambda _c: (200, None), lambda _c: (200, []), boom):
        result = nutrition.lookup_barcode("6260000000000", fetch=fetch)
        assert result["found"] is False
        assert result["reason"] == "unavailable"
        assert result["per_100g"] is None
        assert result["source"] == "Open Food Facts"


def test_off_request_carries_user_agent_fields_and_no_key(monkeypatch):
    calls: list[dict] = []

    class FakeResponse:
        status_code = 200
        def json(self):
            return NUTELLA

    class FakeClient:
        def __init__(self, **kwargs):
            calls.append({"client": kwargs})
        def __enter__(self):
            return self
        def __exit__(self, *_exc):
            return False
        def get(self, url, params=None, headers=None):
            calls.append({"url": url, "params": params, "headers": headers})
            return FakeResponse()

    monkeypatch.setattr(nutrition.httpx, "Client", FakeClient)
    result = nutrition.lookup_barcode("3017620422003")
    assert result["found"] is True
    request = calls[1]
    assert request["url"] == f"{nutrition.OFF_PRODUCT_URL}/3017620422003"
    assert request["params"] == {"fields": nutrition.OFF_FIELDS}
    assert request["headers"]["User-Agent"] == nutrition.OFF_USER_AGENT
    assert request["headers"]["User-Agent"].startswith("Zentra/")
    assert request["headers"]["Accept"] == "application/json"
    flat = f"{request['url']} {request['params']} {request['headers']}".lower()
    assert "apikey" not in flat and "api_key" not in flat and "key=" not in flat
    assert calls[0]["client"]["timeout"] == nutrition.OFF_TIMEOUT_SECONDS


def test_barcode_endpoint_requires_account_validates_and_returns_lookup(monkeypatch):
    monkeypatch.setattr(nutrition, "_off_http_get", lambda code: (200, NUTELLA))
    client = _client("barcode-endpoint-user")
    found = client.get("/api/nutrition/barcode/3017620422003")
    assert found.status_code == 200, found.text
    body = found.json()
    assert body["found"] is True and body["name"] == "Nutella"
    assert body["per_100g"]["calories"] == 539.0
    assert body["source"] == "Open Food Facts"

    bad = client.get("/api/nutrition/barcode/12345")
    assert bad.status_code == 422, bad.text
    assert "بارکد" in bad.json()["detail"]

    anonymous = TestClient(app).get("/api/nutrition/barcode/3017620422003")
    assert anonymous.status_code in (401, 403)


def test_custom_food_with_barcode_refreshes_instead_of_duplicating():
    client = _client("barcode-custom-food-user")
    payload = {
        "name": "Nutella", "category": "Ferrero", "calories": 539,
        "protein": 6.3, "carbs": 57.5, "fat": 30.9, "barcode": "3017620422003",
    }
    first = client.post("/api/nutrition/custom-foods", json=payload)
    assert first.status_code == 200, first.text
    food = first.json()["food"]
    assert food["calories"] == 539.0 and food["portions"][0]["unit"] == "g"
    assert food["barcode"] == "3017620422003"

    updated = {**payload, "name": "Nutella Original", "calories": 550, "protein": 6.5}
    second = client.post("/api/nutrition/custom-foods", json=updated)
    assert second.status_code == 200, second.text
    refreshed = second.json()["food"]
    assert refreshed["id"] == food["id"]
    assert refreshed["name"] == "Nutella Original" and refreshed["calories"] == 550.0
    stored = api.habitflow.data["users"]["barcode-custom-food-user"]["nutrition"]["custom_foods"]
    assert len([row for row in stored if row.get("barcode") == "3017620422003"]) == 1

    saved_food = nutrition._food_by_id(api.habitflow.load_data()["users"]["barcode-custom-food-user"], food["id"])
    assert saved_food is not None
    entry = nutrition.add_entry(api.habitflow.get_user("barcode-custom-food-user"), food_id=food["id"], meal="snack", quantity=1, unit="g", day="2026-03-02")
    assert entry["calories"] == 550.0 and entry["food_name"] == "Nutella Original"

    bad = client.post("/api/nutrition/custom-foods", json={**payload, "barcode": "12ab"})
    assert bad.status_code == 422, bad.text
