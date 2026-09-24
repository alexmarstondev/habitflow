"""User-submitted reports are validated, persisted and delivered to admins."""
from __future__ import annotations

from fastapi.testclient import TestClient

import pytest

from backend.api import app
from backend.services import admin_reports as ar
from backend.services.bot_runtime import get_bot_runtime, set_bot_runtime


@pytest.fixture(autouse=True)
def clear_admin_identity_env(monkeypatch):
    """Isolate destination resolution from real deploy admin id env vars."""
    for var in ("ADMIN_IDS", "SUPER_ADMIN_IDS", "ADMIN_ID", "ADMIN_CHAT_ID", "ADMIN_REPORT_CHAT_ID"):
        monkeypatch.delenv(var, raising=False)


def _authed_client(uid: str = "424242") -> TestClient:
    import backend.api as api

    user = api.habitflow.data.setdefault("users", {}).setdefault(uid, {})
    user.setdefault("first_name", "Reporter")
    user.setdefault("username", "reporter")
    token = api._create_browser_session(uid)
    client = TestClient(app)
    client.cookies.set(api.SESSION_COOKIE, token)
    return client


def test_report_requires_authentication():
    client = TestClient(app)
    resp = client.post("/api/report", json={"message": "hello"})
    assert resp.status_code in (401, 403)


def test_report_validates_message_length():
    client = _authed_client()
    resp = client.post("/api/report", json={"message": "x"})
    assert resp.status_code == 422


def test_report_is_queued_when_no_bot_runtime():
    # No live bot in tests -> report must be persisted and reported as queued.
    set_bot_runtime(None, None)
    assert get_bot_runtime() == (None, None)

    import backend.api as api

    client = _authed_client()
    resp = client.post(
        "/api/report",
        json={"kind": "bug", "subject": "Broken button",
              "message": "The save button does nothing on mobile.", "page": "habits"},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["ok"] is True
    assert body["queued"] is True
    assert body["delivered"] == 0

    # Persisted in the queue with the user_submission kind.
    store = ar.ensure_report_store(api.habitflow.data)
    assert any(r.get("kind") == "user_submission" for r in store)


def test_report_delivery_attempts_live_bot(monkeypatch):
    """When a live bot runtime is published, the report is delivered through it."""

    class FakeBot:
        def __init__(self) -> None:
            self.sent: list[tuple] = []

        async def send_message(self, chat_id, text=None, parse_mode=None):
            self.sent.append((chat_id, text))
            return {"message_id": 1}

    class FakeApp:
        def __init__(self) -> None:
            self.bot = FakeBot()

    import asyncio
    import threading

    loop = asyncio.new_event_loop()
    stop = threading.Event()

    def _run() -> None:
        asyncio.set_event_loop(loop)
        loop.run_forever()

    thread = threading.Thread(target=_run, daemon=True)
    thread.start()
    try:
        set_bot_runtime(FakeApp(), loop)
        monkeypatch.setenv("ADMIN_REPORT_DESTINATIONS", "111,222")
        assert ar.report_destinations() == ["111", "222"]

        client = _authed_client("777")
        resp = client.post(
            "/api/report",
            json={"kind": "feedback", "message": "Love the new calendar view!"},
        )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["delivered"] == 3
        assert body["queued"] is False
        import backend.api as api

        assert "user_submission" in [
            r.get("kind") for r in ar.ensure_report_store(api.habitflow.data)
        ]
    finally:
        stop.set()
        loop.call_soon_threadsafe(loop.stop)
        thread.join(timeout=5)
        loop.close()
        set_bot_runtime(None, None)
        monkeypatch.delenv("ADMIN_REPORT_DESTINATIONS", raising=False)


def test_report_group_target_requires_numeric_chat_id(monkeypatch):
    client = _authed_client("778")
    monkeypatch.setenv("ADMIN_REPORT_GROUP_CHAT_ID", "https://t.me/c/123/456")
    response = client.post(
        "/api/report",
        json={"message": "send to group", "destination": "group"},
    )
    assert response.status_code == 503


def test_report_group_target_is_explicit_and_only_uses_configured_chat(monkeypatch):
    import backend.api as api

    monkeypatch.setenv("ADMIN_REPORT_GROUP_CHAT_ID", "-1001234567890")
    client = _authed_client("779")
    response = client.post(
        "/api/report",
        json={"message": "send to group", "destination": "group"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["destination"] == "group"
    report = next(
        r for r in ar.ensure_report_store(api.habitflow.data)
        if r["id"] == body["report_id"]
    )
    assert list(report["destinations"]) == ["-1001234567890"]
