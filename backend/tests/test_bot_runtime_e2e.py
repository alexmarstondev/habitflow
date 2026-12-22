"""End-to-end bot runtime against a local Telegram Bot API stub (env-gated).

Audit §13.1 verified the bot's implementation but not its runtime pipeline
(F✓ V–): every other test substitutes a fake ``Bot``, so nothing proved the
real python-telegram-bot path — ``get_me`` → ``post_init`` (command lists +
menu button) → polling → handler → ``sendMessage`` — actually works, and the
known-invalid production token blocks live verification (BotFather, user).

This suite runs the *genuine* ``production.run_bot`` loop against an HTTP
stub through the env-gated ``BOT_API_BASE_URL`` switch, so the only thing
that changes vs production is the network endpoint: startup, the /start
reply, the webhook transport's secret gate, the D5 modes flag in both
directions, and the real 401 path that must never advertise bot reach.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs

import pytest
from fastapi.testclient import TestClient

from backend import main as habitflow
from backend import runtime_status
from backend.api import app as fastapi_app
from backend.main import BOT_STATS

FAKE_TOKEN = "123456:QaStubToken123"
WEBHOOK_SECRET = "qa-webhook-secret"
START_CHAT_ID = 12345

# production.py runs the Railway bootstrap on import (conftest sets
# HABITFLOW_DATA_DIR), and with no seed file outside the deploy image it
# refuses an empty data directory with SystemExit. Snapshot the in-memory
# default store first so bootstrap validates and no-ops — the same bytes the
# first save_data would write. (Only relevant when this file is collected
# before any other test has persisted; the guard is idempotent.)
_DATA_DIR = os.environ.get("HABITFLOW_DATA_DIR")
if _DATA_DIR:
    _store = Path(_DATA_DIR) / "habitflow_data.json"
    if not _store.exists():
        try:
            _payload = json.dumps(habitflow.data, ensure_ascii=False)
        except TypeError:
            _payload = json.dumps(
                {"users": habitflow.data.get("users", {})}, ensure_ascii=False
            )
        _store.write_text(_payload, encoding="utf-8")

from backend import production  # noqa: E402  (must follow the store guard)


# ---------------------------------------------------------------------------
# Stub Bot API server
# ---------------------------------------------------------------------------


class _StubHandler(BaseHTTPRequestHandler):
    def log_message(self, *args):  # keep pytest output clean
        pass

    def do_GET(self):
        self._handle()

    def do_POST(self):
        self._handle()

    def _handle(self) -> None:
        stub: _BotApiStub = self.server.stub  # type: ignore[attr-defined]
        path = self.path.split("?", 1)[0]
        match = re.fullmatch(r"/(?:bot)?(\d+:[A-Za-z0-9_-]+)/([A-Za-z]+)", path)
        if match is None:
            self._reply(404, {"ok": False, "error_code": 404, "description": "not found"})
            return
        token, method = match.groups()
        if stub.reject_auth or token != stub.token:
            # Real Telegram behaviour for a bad token: HTTP 401 + error_code.
            self._reply(401, {"ok": False, "error_code": 401, "description": "Unauthorized"})
            return
        stub.calls.append(method)
        length = int(self.headers.get("Content-Length") or 0)
        body = self._body(self.rfile.read(length) if length else b"")
        if method == "getMe":
            self._reply(200, {"ok": True, "result": {
                "id": 999000123, "is_bot": True, "first_name": "Zentra QA Stub",
                "username": "zentra_qa_stub_bot", "can_join_groups": True,
                "can_read_all_group_messages": False, "supports_inline_queries": False,
            }})
        elif method == "getUpdates":
            if stub.updates:
                queued, stub.updates = stub.updates, []
                self._reply(200, {"ok": True, "result": queued})
            else:
                time.sleep(0.05)  # keep the (poll_interval=0) loop polite
                self._reply(200, {"ok": True, "result": []})
        elif method == "sendMessage":
            stub.sent.append({"chat_id": body.get("chat_id"), "text": body.get("text")})
            self._reply(200, {"ok": True, "result": {
                "message_id": len(stub.sent), "date": int(time.time()),
                "chat": {"id": int(body.get("chat_id") or 0), "type": "private"},
                "text": body.get("text") or "",
            }})
        else:
            # setMyCommands / setChatMenuButton / deleteWebhook / …
            self._reply(200, {"ok": True, "result": True})

    def _body(self, raw: bytes) -> dict:
        if not raw:
            return {}
        if "application/json" in self.headers.get("Content-Type", ""):
            try:
                parsed = json.loads(raw)
            except ValueError:
                return {}
            return parsed if isinstance(parsed, dict) else {}
        return {k: v[0] for k, v in parse_qs(raw.decode("utf-8", "replace")).items()}

    def _reply(self, status: int, payload: dict) -> None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


class _BotApiStub:
    def __init__(self, reject_auth: bool = False):
        self.token = FAKE_TOKEN
        self.reject_auth = reject_auth
        self.calls: list[str] = []
        self.sent: list[dict] = []
        self.updates: list[dict] = []
        self._server = ThreadingHTTPServer(("127.0.0.1", 0), _StubHandler)
        self._server.stub = self  # type: ignore[attr-defined]
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)

    @property
    def base_url(self) -> str:
        host, port = self._server.server_address[:2]
        return f"http://{host}:{port}/bot"

    def start(self) -> None:
        self._thread.start()

    def stop(self) -> None:
        self._server.shutdown()
        self._server.server_close()


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture(autouse=True)
def _restore_process_global_state():
    """runtime_status flags and BOT_STATS are process-global; put them back."""
    with runtime_status._lock:
        status_before = (
            runtime_status._bot_started,
            runtime_status._bot_last_error,
            runtime_status._bot_stopped,
        )
    stats_before = dict(BOT_STATS)
    yield
    with runtime_status._lock:
        (
            runtime_status._bot_started,
            runtime_status._bot_last_error,
            runtime_status._bot_stopped,
        ) = status_before
    BOT_STATS.clear()
    BOT_STATS.update(stats_before)


@pytest.fixture()
def bot_env(monkeypatch):
    """Env-gate everything: token, webhook secret, stubbed API endpoint."""
    monkeypatch.setenv("BOT_TOKEN", FAKE_TOKEN)
    monkeypatch.setenv("WEBHOOK_SECRET", WEBHOOK_SECRET)
    monkeypatch.setattr(habitflow, "BOT_TOKEN", FAKE_TOKEN)
    monkeypatch.setattr(production, "BOT_TOKEN", FAKE_TOKEN)

    stubs: list[_BotApiStub] = []

    def make_stub(reject_auth: bool = False) -> _BotApiStub:
        stub = _BotApiStub(reject_auth=reject_auth)
        stub.start()
        monkeypatch.setattr(habitflow, "BOT_API_BASE_URL", stub.base_url)
        stubs.append(stub)
        return stub

    yield make_stub

    production.bot_stop_event.set()  # never leave a poller thread running
    for stub in stubs:
        stub.stop()


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _start_update() -> dict:
    return {
        "update_id": 900001,
        "message": {
            "message_id": 41,
            "date": int(time.time()),
            "chat": {"id": START_CHAT_ID, "type": "private", "first_name": "QA"},
            "from": {"id": START_CHAT_ID, "is_bot": False, "first_name": "QA",
                     "language_code": "fa"},
            "text": "/start",
            "entities": [{"offset": 0, "length": 6, "type": "bot_command"}],
        },
    }


async def _wait_for(predicate, timeout: float = 10.0) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return True
        await asyncio.sleep(0.05)
    return predicate()


def _modes() -> dict:
    return TestClient(fastapi_app).get("/api/auth/modes").json()


async def _drive(scenario) -> None:
    """Run production.run_bot as a task and always stop it before returning."""
    production.bot_stop_event.clear()
    task = asyncio.create_task(production.run_bot())
    try:
        await scenario(task)
    finally:
        production.bot_stop_event.set()
        try:
            await asyncio.wait_for(task, timeout=15)
        except (asyncio.TimeoutError, Exception):
            task.cancel()


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------


def test_polling_pipeline_delivers_a_real_reply_through_the_stub(bot_env):
    """get_me → post_init → polling → /start handler → sendMessage, all real."""
    stub = bot_env()
    stub.updates.append(_start_update())

    async def scenario(task):
        assert await _wait_for(
            lambda: runtime_status.snapshot(True)["bot_started"]
        ), "run_bot never reported started"
        # D5's positive direction, live: while the loop runs, the login
        # endpoint advertises real bot reach.
        assert (await asyncio.to_thread(_modes))["telegram_bot"] is True
        assert await _wait_for(lambda: len(stub.sent) >= 1), (
            f"no sendMessage recorded; methods seen: {stub.calls}"
        )
        # Clean shutdown flips the flag back off.
        production.bot_stop_event.set()
        await asyncio.wait_for(task, timeout=15)
        assert runtime_status.snapshot(True)["bot_started"] is False

    asyncio.run(_drive(scenario))

    reply = next(s for s in stub.sent if "خوش اومدی" in (s["text"] or ""))
    assert int(reply["chat_id"]) == START_CHAT_ID
    # The startup sequence really ran: auth, webhook cleared, UI configured.
    assert "getMe" in stub.calls
    assert "deleteWebhook" in stub.calls
    assert "setMyCommands" in stub.calls
    assert "setChatMenuButton" in stub.calls


def test_webhook_transport_gates_on_the_secret_and_feeds_the_live_app(bot_env):
    """Wrong secret → 403; right secret → the same handler pipeline replies."""
    stub = bot_env()

    async def scenario(task):
        assert await _wait_for(
            lambda: runtime_status.snapshot(True)["bot_started"]
        ), "run_bot never reported started"
        client = TestClient(fastapi_app)
        forbidden = await asyncio.to_thread(
            lambda: client.post("/telegram-webhook?secret=wrong", json=_start_update())
        )
        assert forbidden.status_code == 403

        stub.updates.clear()
        accepted = await asyncio.to_thread(
            lambda: client.post(
                f"/telegram-webhook?secret={WEBHOOK_SECRET}", json=_start_update()
            )
        )
        assert accepted.status_code == 200, accepted.text
        assert await _wait_for(lambda: len(stub.sent) >= 1), (
            f"webhook update never produced a reply; methods: {stub.calls}"
        )

    asyncio.run(_drive(scenario))

    assert any("خوش اومدی" in (s["text"] or "") for s in stub.sent)


def test_a_rejected_token_fails_the_real_get_me_path_and_advertises_nothing(bot_env):
    """HTTP 401 from get_me → set_bot_error → telegram_bot stays false (D5)."""
    stub = bot_env(reject_auth=True)

    async def scenario(task):
        # run_bot swallows the failure; it must complete, not hang.
        await asyncio.wait_for(task, timeout=15)

    asyncio.run(_drive(scenario))

    flags = runtime_status.snapshot(True)
    assert flags["bot_started"] is False
    assert flags["bot_last_error"], "the real401 must be recorded as the last error"
    assert "Unauthorized" in flags["bot_last_error"] or "InvalidToken" in flags["bot_last_error"]
    assert _modes()["telegram_bot"] is False
    assert stub.sent == [], "a rejected token must never deliver anything"


def test_without_the_env_switch_the_official_endpoint_is_used(monkeypatch):
    """BOT_API_BASE_URL unset (production default) → api.telegram.org/bot."""
    monkeypatch.setattr(habitflow, "BOT_TOKEN", FAKE_TOKEN)
    monkeypatch.setattr(habitflow, "BOT_API_BASE_URL", "")
    application = habitflow.create_application()
    assert application.bot.base_url == f"https://api.telegram.org/bot{FAKE_TOKEN}"
