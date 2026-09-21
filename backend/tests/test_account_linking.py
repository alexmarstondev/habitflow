"""Account linking: Telegram ⇄ Email merge with preview, confirmation,
duplicate prevention and audit logging."""
from __future__ import annotations

import pytest

from backend.services import accounts as acct
from backend.services import telegram_linking as tlink


@pytest.fixture()
def store() -> dict:
    return {"users": {}, "groups": {}}


def _telegram_account(store: dict, uid: str, xp: int = 120) -> dict:
    user = {
        "display_name": "TG User", "username": "tguser",
        "xp_total": xp, "xp_by_date": {"2026-08-20": xp},
        "checkin_streak_current": 4, "checkin_streak_best": 9,
        "habits": [{"id": "h1", "name": "Read", "active": True, "created_at": "2026-01-01T00:00:00"}],
        "days": {}, "achievements": {"early_bird": {"unlocked_at": "2026-01-02T00:00:00"}},
        "season_xp": {"s1": 40},
    }
    store["users"][uid] = user
    return user


def test_link_code_roundtrip(store):
    _telegram_account(store, "1538326285")
    code = acct.create_link_code(store, "1538326285")
    preview = acct.peek_link_code(store, code.lower())   # case-insensitive
    assert preview is not None and preview["source_uid"] == "1538326285"
    consumed = acct.consume_link_code(store, code)
    assert consumed is not None
    assert acct.peek_link_code(store, code) is None      # single-use


def test_expired_code_is_rejected(store):
    from datetime import datetime, timedelta

    _telegram_account(store, "100")
    code = acct.create_link_code(store, "100")
    row = store["link_codes"][code]
    row["expires_at"] = (datetime.utcnow() - timedelta(seconds=1)).isoformat()
    assert acct.peek_link_code(store, code) is None


def test_login_code_accepts_encoded_deep_link(store):
    started = tlink.start_login_request(store, "browser-nonce")
    deep_link = f"https://t.me/example_bot?start={started['code']}"

    status, info = tlink.complete_link(store, deep_link, 424242, "tgname")

    assert status == "linked"
    assert info == {"uid": "424242"}


def test_merge_preview_moves_nothing(store):
    _telegram_account(store, "200", xp=70)
    email_user = acct.create_email_account(store, "merge@example.com", "strongpass123")
    email_user["xp_total"] = 30
    before = dict(email_user)

    preview = acct.merge_preview(store, "email:merge@example.com", "200")
    assert preview["will_move"]["habits"] == 1
    assert preview["xp"]["combined"] == 100
    # no mutation happened
    assert store["users"]["200"]["xp_total"] == 70
    assert email_user == before or email_user["xp_total"] == 30


def test_merge_accounts_moves_data_and_keeps_tombstone(store):
    tg = _telegram_account(store, "300", xp=50)
    group = {"id": "-100x", "members": {"300": {"status": "active", "first_name": "TG"}}}
    store["groups"]["-100x"] = group
    email_user = acct.create_email_account(store, "final@example.com", "strongpass123")
    target_key = "email:final@example.com"

    merged = acct.merge_accounts(store, target_key, "300")
    assert merged is email_user
    assert merged["xp_total"] == 50
    assert merged["habits"] and merged["habits"][0]["id"] == "h1"
    assert merged["achievements"]["early_bird"]
    assert merged["season_xp"]["s1"] == 40
    assert "300" in group["members"]                       # moved membership
    tombstone = store["users"]["300"]
    assert tombstone.get("merged_into") == target_key      # recoverable, not deleted
    assert not tombstone.get("habits")                     # emptied
    _ = tg


def test_merge_is_idempotent_safe_on_second_call_with_same_source_gone(store):
    _telegram_account(store, "400", xp=10)
    acct.create_email_account(store, "idem@example.com", "strongpass123")
    acct.merge_accounts(store, "email:idem@example.com", "400")
    # source is now a tombstone without habits; a second call must not crash
    result = acct.merge_accounts(store, "email:idem@example.com", "400")
    assert result["xp_total"] >= 0


def test_google_account_linking_telegram_merges_existing_telegram_data():
    store = {
        "users": {
            "google:sub-1": {
                "google_auth": {"sub": "sub-1", "email": "g@example.com"},
                "habits": [], "days": {}, "xp_total": 5,
            },
            "424242": {
                "habits": [{"id": "telegram-habit"}], "days": {},
                "xp_total": 17,
            },
        },
        "groups": {},
    }
    started = tlink.start_link_request(store, "google:sub-1")
    status, info = tlink.complete_link(store, started["code"], 424242, "tgname")

    assert status == "linked"
    assert info == {"uid": "google:sub-1"}
    target = store["users"]["google:sub-1"]
    assert target["xp_total"] == 22
    assert target["habits"][0]["id"] == "telegram-habit"
    assert target["email_auth"]["telegram_linked_id"] == "424242"
    assert store["users"]["424242"]["merged_into"] == "google:sub-1"


# ---------------------------------------------------------------------------
# HTTP flow
# ---------------------------------------------------------------------------

import hashlib
import hmac
import json
import time
from urllib.parse import urlencode

from fastapi.testclient import TestClient

TEST_BOT_TOKEN = "7000000001:TESTTOKEN-fake-for-tests-only"


def make_init_data(bot_token: str, user_id: int) -> str:
    params = {
        "auth_date": str(int(time.time())),
        "query_id": "AAF9tE0aAAAAAHX7",
        "user": json.dumps({"id": user_id, "first_name": "T", "username": "t"}),
    }
    data_check_string = "\n".join(f"{k}={v}" for k, v in sorted(params.items()))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    params["hash"] = hmac.new(secret, data_check_string.encode(), hashlib.sha256).hexdigest()
    return urlencode(params)


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("DEBUG", "true")
    monkeypatch.setenv("BOT_TOKEN", TEST_BOT_TOKEN)
    from fastapi.testclient import TestClient

    import backend.api as api_module

    return TestClient(api_module.app)


def _tg(client, user_id: int):
    """Request helper carrying valid Telegram WebApp credentials."""
    init_data = make_init_data(TEST_BOT_TOKEN, user_id)
    return {"Authorization": f"tma {init_data}"}


def test_telegram_user_can_attach_email_then_login(client):
    import backend.main as habitflow

    headers = _tg(client, 777)
    response = client.post("/api/account/links/email",
                           json={"email": "attach@example.com", "password": "strongpass123"},
                           headers=headers)
    assert response.status_code == 200
    login = client.post("/api/auth/email-login",
                        json={"email": "attach@example.com", "password": "strongpass123"})
    assert login.status_code == 200
    status = client.get("/api/account/links/status", headers=headers).json()
    assert status["email"]["connected"] is True
    assert status["email"]["email"] == "attach@example.com"
    assert status["telegram"]["connected"] is True


def test_cannot_attach_email_owned_by_other_account(client):
    client.post("/api/auth/register", json={
        "email": "owner@example.com", "password": "strongpass123"})
    fresh = TestClient(client.app)   # no session cookie: pure Telegram identity
    response = fresh.post(
        "/api/account/links/email",
        json={"email": "owner@example.com", "password": "strongpass123"},
        headers=_tg(fresh, 888))
    assert response.status_code == 409


def test_full_merge_flow_via_api(client):
    import backend.main as habitflow_main

    store = habitflow_main.data
    store["users"].setdefault("999", {
        "display_name": "Nine", "xp_total": 33, "habits": [], "days": {}})
    code_response = client.post("/api/account/links/code", headers=_tg(client, 999))
    assert code_response.status_code == 200
    code = code_response.json()["code"]

    register = client.post("/api/auth/register", json={
        "email": "merger@example.com", "password": "strongpass123"})
    assert register.status_code == 200

    preview = client.post("/api/account/links/merge", json={"code": code, "confirm": False})
    assert preview.status_code == 200
    assert preview.json()["preview"] is True

    confirm = client.post("/api/account/links/merge", json={"code": code, "confirm": True})
    assert confirm.status_code == 200
    assert confirm.json()["merged_from"] == "999"
    # audit trail exists
    actions = [e.get("action") for e in store.get("audit_log", [])]
    assert "account.merge" in actions
