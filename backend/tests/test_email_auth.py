"""Email authentication: register, login, sessions, password security,
rate limiting and duplicate prevention."""
from __future__ import annotations

import pytest

from backend import api
from backend.services import accounts as acct


# ---------------------------------------------------------------------------
# password hashing
# ---------------------------------------------------------------------------

def test_password_hash_is_salted_and_verifiable():
    h1 = acct.hash_password("correct horse battery")
    h2 = acct.hash_password("correct horse battery")
    assert h1 != h2                       # unique salts
    assert "correct" not in h1            # never plaintext
    assert acct.verify_password("correct horse battery", h1)
    assert not acct.verify_password("wrong password", h1)


def test_verify_password_rejects_malformed_stored_hash():
    assert not acct.verify_password("x", "not-a-hash")
    assert not acct.verify_password("x", "")


def test_password_validation_rules():
    assert acct.validate_password("short") is not None
    assert acct.validate_password("a" * 200) is not None
    assert acct.validate_password("has space inside") is not None
    assert acct.validate_password("goodpassword1") is None


def test_email_validation():
    assert acct.valid_email("arsham@example.com")
    assert not acct.valid_email("not-an-email")
    assert not acct.valid_email("@nope.com")


# ---------------------------------------------------------------------------
# account creation & login
# ---------------------------------------------------------------------------

@pytest.fixture()
def store() -> dict:
    return {"users": {}}


def test_register_creates_account_with_email_namespaced_key(store):
    user = acct.create_email_account(store, "User@Example.COM ", "goodpassword1")
    key = "email:user@example.com"
    assert key in store["users"]
    creds = user["email_auth"]
    assert creds["email"] == "user@example.com"
    assert acct.authenticate_email(store, "user@example.com", "goodpassword1") is user
    assert acct.authenticate_email(store, "user@example.com", "wrongpass") is None


def test_find_by_email_matches_linked_telegram_accounts(store):
    tg_user = {"display_name": "TG", "email_auth": {"email": "linked@example.com",
                                                    "password_hash": acct.hash_password("pw12345678")}}
    store["users"]["1538326285"] = tg_user
    found = acct.find_user_by_email(store, "LINKED@example.com")
    assert found is not None and found[0] == "1538326285"


def test_duplicate_registration_is_detectable(store):
    acct.create_email_account(store, "dup@example.com", "goodpassword1")
    assert acct.find_user_by_email(store, "dup@example.com") is not None


def test_attach_email_credentials_blocks_duplicates(store):
    acct.create_email_account(store, "taken@example.com", "goodpassword1")
    store["users"]["42"] = {"display_name": "TG"}
    assert acct.attach_email_credentials(store, "42", "taken@example.com", "goodpassword1") is False


# ---------------------------------------------------------------------------
# rate limiter
# ---------------------------------------------------------------------------

def test_rate_limiter_sliding_window():
    limiter = acct.RateLimiter(max_events=3, window_seconds=60)
    clock = {"now": 0.0}

    def now() -> float:
        return clock["now"]

    assert limiter.allow("ip", now())
    assert limiter.allow("ip", now())
    assert limiter.allow("ip", now())
    assert not limiter.allow("ip", now())          # blocked at limit
    clock["now"] = 61.0                            # window passed
    assert limiter.allow("ip", now())


def test_rate_limiter_retry_after():
    limiter = acct.RateLimiter(max_events=1, window_seconds=10)
    limiter.allow("k", 0.0)
    assert limiter.retry_after("k", 5.0) >= 1
    assert limiter.retry_after("other", 5.0) == 0


# ---------------------------------------------------------------------------
# HTTP endpoints (DEBUG-independent paths)
# ---------------------------------------------------------------------------

@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("DEBUG", "true")
    from fastapi.testclient import TestClient

    import importlib

    import backend.api as api_module

    importlib.reload(api_module)
    return TestClient(api_module.app)


def _clear_users():
    import backend.main as habitflow

    habitflow.data["users"] = {
        k: v for k, v in habitflow.data["users"].items() if k.startswith("seed-keep")
    }
    return habitflow


def test_register_login_logout_roundtrip(client):
    habitflow = _clear_users()
    response = client.post("/api/auth/register", json={
        "email": "roundtrip@example.com", "password": "strongpass123", "display_name": "RT"})
    assert response.status_code == 200
    assert response.json()["authenticated"] is True
    cookie = response.cookies.get("habitflow_session")
    assert cookie

    session = client.get("/api/auth/session")
    assert session.json()["authenticated"] is True

    # dashboard works with the email session
    dash = client.get("/api/dashboard")
    assert dash.status_code == 200

    out = client.post("/api/auth/logout")
    assert out.json()["authenticated"] is False
    assert client.get("/api/auth/session").status_code == 401
    _ = habitflow


def test_session_is_renewed_before_expiry(client):
    habitflow = _clear_users()
    response = client.post("/api/auth/register", json={
        "email": "renew@example.com", "password": "strongpass123", "display_name": "Renew"})
    assert response.status_code == 200
    token = client.cookies.get(api.SESSION_COOKIE)
    assert token

    digest = api._session_digest(token)
    habitflow.data["sessions"][digest]["expires_at"] = int(api.time()) + 60
    renewed = client.get("/api/auth/session")

    assert renewed.status_code == 200
    assert habitflow.data["sessions"][digest]["expires_at"] > int(api.time()) + api.SESSION_RENEW_WINDOW_SECONDS


def test_register_rejects_bad_payloads(client):
    _clear_users()
    assert client.post("/api/auth/register", json={
        "email": "bad", "password": "strongpass123"}).status_code == 422
    assert client.post("/api/auth/register", json={
        "email": "ok@example.com", "password": "short"}).status_code == 422


def test_duplicate_register_returns_conflict(client):
    _clear_users()
    payload = {"email": "conflict@example.com", "password": "strongpass123"}
    first = client.post("/api/auth/register", json=payload)
    assert first.status_code == 200
    second = client.post("/api/auth/register", json=payload)
    assert second.status_code == 409


def test_wrong_password_is_401(client):
    _clear_users()
    client.post("/api/auth/register", json={"email": "login@example.com", "password": "rightpass123"})
    wrong = client.post("/api/auth/email-login", json={"email": "login@example.com", "password": "wrongpass1234"})
    assert wrong.status_code == 401
    right = client.post("/api/auth/email-login", json={"email": "login@example.com", "password": "rightpass123"})
    assert right.status_code == 200
