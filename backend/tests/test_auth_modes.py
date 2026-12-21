"""Guest mode, Google OAuth and auth-modes endpoints (env-gated).

Also carries the D5 contract (audit §13.3): `telegram_bot` in
`/api/auth/modes` must follow the bot's last get_me(), not mere token
presence — the known-invalid prod token used to advertise bot reach.
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from telegram.error import InvalidToken

from backend import runtime_status
from backend.api import app


@pytest.fixture(autouse=True)
def clear_admin_identity_env(monkeypatch):
    monkeypatch.setenv("BOT_USERNAME", "test_habitflow_bot")
    for var in ("ADMIN_IDS", "SUPER_ADMIN_IDS", "ADMIN_ID", "ADMIN_CHAT_ID",
                "ADMIN_REPORT_CHAT_ID", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"):
        monkeypatch.delenv(var, raising=False)


def test_guest_login_creates_session_and_is_persisted():
    client = TestClient(app)
    resp = client.post("/api/auth/guest", json={"display_name": "مهمان تست"})
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["authenticated"] is True
    assert str(body["user"]["id"]).startswith("guest:")
    assert body["user"]["guest"] is True

    # The session cookie authenticates subsequent requests.
    session = client.get("/api/auth/session")
    assert session.status_code == 200
    user = session.json()["user"]
    assert str(user["id"]).startswith("guest:")
    assert user["name"] == "مهمان تست"
    assert user["guest"] is True


def test_guest_cannot_mutate_habits():
    client = TestClient(app)
    login = client.post("/api/auth/guest", json={"display_name": "مهمان"})
    assert login.status_code == 200
    response = client.post("/api/habits", json={"name": "نباید ساخته شود"})
    assert response.status_code == 403


def test_google_oauth_unconfigured_returns_404():
    client = TestClient(app)
    resp = client.get("/api/auth/google")
    assert resp.status_code == 404


def test_telegram_browser_login_starts_without_existing_session():
    client = TestClient(app)
    resp = client.post("/api/auth/telegram/start")
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["request_id"]
    assert body["code"].startswith("link_")
    status = client.get("/api/auth/telegram/status", params={"request_id": body["request_id"]})
    assert status.status_code == 200
    assert status.json()["status"] == "pending"


def test_telegram_browser_login_status_is_bound_to_starting_browser():
    first = TestClient(app)
    started = first.post("/api/auth/telegram/start").json()
    second = TestClient(app)
    assert second.get(
        "/api/auth/telegram/status",
        params={"request_id": started["request_id"]},
    ).status_code == 404


def test_google_oauth_configured_returns_auth_url(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "fake-client-id.apps.googleusercontent.com")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "fake-secret")
    client = TestClient(app)
    resp = client.get("/api/auth/google")
    assert resp.status_code == 200
    url = resp.json()["url"]
    assert "accounts.google.com" in url
    assert "client_id=fake-client-id" in url
    assert "redirect_uri=" in url


def test_google_link_requires_authenticated_telegram_session(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "fake-client-id.apps.googleusercontent.com")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "fake-secret")
    client = TestClient(app)
    response = client.get("/api/auth/google?mode=link")
    assert response.status_code == 401


def test_google_link_state_is_bound_to_authenticated_account(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "fake-client-id.apps.googleusercontent.com")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "fake-secret")
    import backend.api as api

    client = TestClient(app)
    api.habitflow.data.setdefault("users", {})["123456"] = {
        "display_name": "Telegram user", "habits": [], "days": {}
    }
    token = api._create_browser_session("123456")
    client.cookies.set(api.SESSION_COOKIE, token)
    response = client.get("/api/auth/google?mode=link")
    assert response.status_code == 200
    state = client.cookies.get(api.GOOGLE_STATE_COOKIE)
    assert state
    assert api.habitflow.data["google_oauth_states"][state]["user_id"] == "123456"


# ---------------------------------------------------------------------------
# D5 (audit §13.3): telegram_bot must not be presence-only.
# ---------------------------------------------------------------------------


@pytest.fixture(autouse=True)
def _restore_runtime_status():
    """The status flags are process-global; put them back exactly as found."""
    with runtime_status._lock:
        before = (
            runtime_status._bot_started,
            runtime_status._bot_last_error,
            runtime_status._bot_stopped,
        )
    yield
    with runtime_status._lock:
        (
            runtime_status._bot_started,
            runtime_status._bot_last_error,
            runtime_status._bot_stopped,
        ) = before


def _telegram_bot(monkeypatch, token: str | None) -> bool:
    if token is None:
        monkeypatch.delenv("BOT_TOKEN", raising=False)
    else:
        monkeypatch.setenv("BOT_TOKEN", token)
    return TestClient(app).get("/api/auth/modes").json()["telegram_bot"]


def test_no_token_means_no_bot_reach(monkeypatch):
    assert _telegram_bot(monkeypatch, None) is False


def test_a_token_alone_advertises_nothing_until_the_bot_starts(monkeypatch):
    # The D5 core: presence-only gating lied for the invalid prod token.
    runtime_status.set_bot_started(False)
    assert _telegram_bot(monkeypatch, "123456:present-but-unverified") is False


def test_invalid_token_during_startup_keeps_the_flag_off(monkeypatch):
    # production.run_bot's except path: get_me() raises InvalidToken →
    # set_bot_error → the bot never reports started.
    runtime_status.set_bot_error(InvalidToken("Unauthorized"), "123456:bad")
    assert _telegram_bot(monkeypatch, "123456:bad") is False


def test_running_bot_advertises_reach(monkeypatch):
    runtime_status.set_bot_started(True)
    assert _telegram_bot(monkeypatch, "123456:good") is True
