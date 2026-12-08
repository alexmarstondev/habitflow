"""Phone + SMS sign-in: normalisation, the code lifecycle, and the API surface.

The provider is `debug` for these tests (env-gated): no SMS leaves the machine,
and the code comes back in the response — which is exactly the branch that
`enabled()` restricts to that provider in production.
"""
from __future__ import annotations

import time

from fastapi.testclient import TestClient

from backend import main as habitflow
from backend.api import SESSION_COOKIE, app
from backend.services import accounts as acct
from backend.services import phone_auth as phone

PHONE = "09123456789"
E164 = "+989123456789"


def _clean() -> None:
    users = habitflow.data.setdefault("users", {})
    for uid in [key for key in users if key.startswith("phone:")]:
        users.pop(uid, None)
    habitflow.data.pop("phone_otps", None)
    acct.auth_limiter._events.clear()


def _setup(monkeypatch, provider: str = "debug") -> None:
    _clean()
    if provider:
        monkeypatch.setenv("SMS_PROVIDER", provider)
    else:
        monkeypatch.delenv("SMS_PROVIDER", raising=False)
    monkeypatch.delenv("SMS_API_KEY", raising=False)


def _request_code(client: TestClient, raw: str = PHONE) -> dict:
    response = client.post("/api/auth/phone/request", json={"phone": raw})
    assert response.status_code == 200, response.text
    return response.json()


def _verify(client: TestClient, code: str, raw: str = PHONE, name: str = "") -> dict:
    return client.post("/api/auth/phone/verify",
                       json={"phone": raw, "code": code, "display_name": name})


# ---------------------------------------------------------------------------
# normalisation
# ---------------------------------------------------------------------------

def test_every_common_iranian_form_is_one_number():
    forms = [PHONE, "+989123456789", "00989123456789", "989123456789", "9123456789",
             "+98 912 345 6789", "0912-345-6789"]
    for form in forms:
        assert phone.normalize_phone(form) == E164, form


def test_invalid_numbers_are_rejected():
    for garbage in ["", "12345", "0912345678", "091234567890", "hello", "+1 555 123 4567"]:
        assert phone.normalize_phone(garbage) is None, garbage


# ---------------------------------------------------------------------------
# API surface
# ---------------------------------------------------------------------------

def test_request_then_verify_registers_and_signs_in(monkeypatch):
    _setup(monkeypatch)
    try:
        client = TestClient(app)
        started = _request_code(client)
        assert started["ok"] is True
        assert started["phone"] == E164
        assert started.get("debug_code", "").isdigit()

        result = _verify(client, started["debug_code"])
        assert result.status_code == 200, result.text
        body = result.json()
        assert body["authenticated"] is True and body["created"] is True
        assert body["user"]["id"] == f"phone:{E164}"

        session = client.get("/api/auth/session").json()
        assert session["authenticated"] is True
        assert session["user"]["id"] == f"phone:{E164}"
        assert client.cookies.get(SESSION_COOKIE)
    finally:
        _clean()


def test_the_same_number_logs_in_again_without_a_second_account(monkeypatch):
    _setup(monkeypatch)
    try:
        first = TestClient(app)
        code = _request_code(first)["debug_code"]
        assert _verify(first, code).json()["created"] is True

        second = TestClient(app)
        again = _verify(second, _request_code(second)["debug_code"])
        assert again.json()["created"] is False
        users = habitflow.data["users"]
        assert [key for key in users if key.startswith("phone:")] == [f"phone:{E164}"]
        assert users[f"phone:{E164}"]["phone_auth"]["phone"] == E164
    finally:
        _clean()


def test_wrong_codes_burn_the_attempt_budget(monkeypatch):
    _setup(monkeypatch)
    try:
        client = TestClient(app)
        real = _request_code(client)["debug_code"]
        for _ in range(phone.CODE_MAX_ATTEMPTS):
            assert _verify(client, "00000" if real != "00000" else "11111").status_code == 401
        # Budget exhausted: even the correct code is dead now.
        assert _verify(client, real).status_code == 401
        assert f"phone:{E164}" not in habitflow.data["users"]
    finally:
        _clean()


def test_a_consumed_code_cannot_be_replayed(monkeypatch):
    _setup(monkeypatch)
    try:
        client = TestClient(app)
        code = _request_code(client)["debug_code"]
        assert _verify(client, code).status_code == 200
        assert _verify(client, code).status_code == 401
    finally:
        _clean()


def test_resends_are_cooled_down(monkeypatch):
    _setup(monkeypatch)
    try:
        client = TestClient(app)
        _request_code(client)
        cooling = client.post("/api/auth/phone/request", json={"phone": PHONE})
        assert cooling.status_code == 429
        # Age the pending row past the cooldown: a new code is allowed again.
        habitflow.data["phone_otps"][E164]["sent_at"] = time.time() - phone.CODE_RESEND_SECONDS - 1
        assert _request_code(client)["ok"] is True
    finally:
        _clean()


def test_an_expired_code_is_dead_and_clears_the_way_for_a_fresh_one(monkeypatch):
    _setup(monkeypatch)
    try:
        client = TestClient(app)
        stale = _request_code(client)["debug_code"]
        habitflow.data["phone_otps"][E164]["expires_at"] = time.time() - 1
        assert _verify(client, stale).status_code == 401
        fresh = _request_code(client)["debug_code"]
        assert _verify(client, fresh).status_code == 200
    finally:
        _clean()


def test_invalid_phone_and_malformed_code_are_422(monkeypatch):
    _setup(monkeypatch)
    try:
        client = TestClient(app)
        assert client.post("/api/auth/phone/request", json={"phone": "12345"}).status_code == 422
        assert _verify(client, "abc").status_code == 422
    finally:
        _clean()


def test_the_method_disappears_when_no_provider_is_configured(monkeypatch):
    _setup(monkeypatch, provider="")
    try:
        client = TestClient(app)
        assert client.get("/api/auth/modes").json()["phone"] is False
        assert client.post("/api/auth/phone/request", json={"phone": PHONE}).status_code == 503
        assert client.post("/api/auth/phone/verify",
                           json={"phone": PHONE, "code": "12345"}).status_code == 503
    finally:
        _clean()

    _setup(monkeypatch, provider="debug")
    try:
        assert TestClient(app).get("/api/auth/modes").json()["phone"] is True
    finally:
        _clean()


def test_an_unknown_provider_counts_as_unconfigured(monkeypatch):
    _setup(monkeypatch, provider="carrier-pigeon")
    try:
        assert phone.enabled() is False
        assert TestClient(app).get("/api/auth/modes").json()["phone"] is False
    finally:
        _clean()
