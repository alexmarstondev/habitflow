"""Multi-destination admin reports: per-destination state, retry,
idempotency, failure isolation, and the menu-button configuration."""
from __future__ import annotations

import asyncio

import pytest

from backend.services import admin_reports
from backend.services.admin_reports import (
    MAX_ATTEMPTS,
    create_report,
    deliver_one,
    pending_targets,
    process_reports,
    record_send,
    resend_allowed,
    reset_for_resend,
)


@pytest.fixture(autouse=True)
def two_destinations(monkeypatch):
    monkeypatch.setenv("ADMIN_REPORT_DESTINATIONS", "111,222")


@pytest.fixture(autouse=True)
def clear_admin_identity_env(monkeypatch):
    """Isolate destination resolution from real deploy admin id env vars."""
    for var in ("ADMIN_IDS", "SUPER_ADMIN_IDS", "ADMIN_ID", "ADMIN_CHAT_ID", "ADMIN_REPORT_CHAT_ID"):
        monkeypatch.delenv(var, raising=False)


class FlakyBot:
    """Fails for one destination only; records every send."""

    def __init__(self, fail_chat: str) -> None:
        self.fail_chat = fail_chat
        self.sent: list[str] = []

    async def send_message(self, chat_id, text=None, parse_mode=None):
        if str(chat_id) == self.fail_chat:
            raise RuntimeError("telegram unreachable")
        self.sent.append(str(chat_id))


class FloodBot(FlakyBot):
    """Raises a Telegram-style FloodWait for ``retries`` attempts, then succeeds."""

    def __init__(self, fail_chat: str, retries: int = 0) -> None:
        super().__init__(fail_chat)
        self.retries_left = retries

    async def send_message(self, chat_id, text=None, parse_mode=None):
        if str(chat_id) == self.fail_chat:
            if self.retries_left > 0:
                self.retries_left -= 1
                error = RuntimeError("flood")
                error.retry_after = 0.01   # tiny wait for the test
                raise error
            self.sent.append(str(chat_id))
            return
        await super().send_message(chat_id, text, parse_mode)


class App:
    def __init__(self, bot) -> None:
        self.bot = bot


# ---------------------------------------------------------------------------
# destinations & queueing
# ---------------------------------------------------------------------------

def test_report_destinations_from_env(monkeypatch):
    monkeypatch.setenv("ADMIN_REPORT_DESTINATIONS", "1538326285,7151518943")
    assert admin_reports.report_destinations() == ["1538326285", "7151518943"]


def test_fallback_to_legacy_variables(monkeypatch):
    monkeypatch.delenv("ADMIN_REPORT_DESTINATIONS", raising=False)
    monkeypatch.setenv("ADMIN_REPORT_CHAT_ID", "7151518943")
    monkeypatch.setenv("ADMIN_CHAT_ID", "1538326285")
    assert admin_reports.report_destinations() == ["7151518943", "1538326285"]


def test_create_report_targets_every_destination():
    data: dict = {}
    report = create_report(data, "daily_finalization", "t", "body")
    assert set(report["destinations"]) == {"111", "222"}
    assert len(data["admin_report_queue"]) == 1


# ---------------------------------------------------------------------------
# delivery semantics
# ---------------------------------------------------------------------------

def _fresh_report() -> tuple[dict, dict]:
    data: dict = {}
    report = create_report(data, "system", "t", "b")
    return data, report


def test_success_marks_all_sent():
    data, report = _fresh_report()
    asyncio.run(process_reports(App(FlakyBot(fail_chat="")), data))
    assert all(s["status"] == "sent" for s in report["destinations"].values())
    assert report["done_at"]


def test_one_destination_failure_does_not_block_the_other():
    data, report = _fresh_report()
    asyncio.run(process_reports(App(FlakyBot(fail_chat="111")), data))
    assert report["destinations"]["222"]["status"] == "sent"
    assert report["destinations"]["111"]["status"] in ("failed", "exhausted")


def test_no_duplicate_sends_after_delivery():
    data, report = _fresh_report()
    app = App(FlakyBot(fail_chat=""))
    asyncio.run(process_reports(app, data))
    first_count = len(app.bot.sent)
    asyncio.run(process_reports(app, data))
    asyncio.run(process_reports(app, data))
    assert len(app.bot.sent) == first_count          # idempotent


def test_retry_only_failed_destination():
    data, report = _fresh_report()
    flaky = FlakyBot(fail_chat="111")
    asyncio.run(process_reports(App(flaky), data))
    assert reset_for_resend(report) >= 1
    healthy = FlakyBot(fail_chat="")
    asyncio.run(process_reports(App(healthy), data))
    assert report["destinations"]["111"]["status"] == "sent"
    assert report["destinations"]["222"]["attempts"] == 1     # never re-sent
    assert set(healthy.sent) == {"111"}                        # only the failed one retried


def test_resend_blocked_when_everything_delivered():
    _, report = _fresh_report()
    asyncio.run(deliver_one(App(FlakyBot("")), report, "111"))
    asyncio.run(deliver_one(App(FlakyBot("")), report, "222"))
    assert not resend_allowed(report)
    assert reset_for_resend(report) == 0


def test_exhaustion_after_max_attempts():
    data: dict = {}
    report = create_report(data, "system", "t", "b")
    for _ in range(MAX_ATTEMPTS + 1):
        record_send(report, "111", False, "boom")
    state = report["destinations"]["111"]
    assert state["status"] == "exhausted"
    assert state["attempts"] == MAX_ATTEMPTS + 1
    assert "111" not in pending_targets(report)


def test_floodwait_is_handled_and_retried():
    data, report = _fresh_report()
    flood_bot = FloodBot(fail_chat="111", retries=1)
    asyncio.run(deliver_one(App(flood_bot), report, "111"))
    assert flood_bot.retries_left == 0              # inline retry consumed
    assert report["destinations"]["111"]["status"] == "sent"


def test_persistence_called_on_failure_state_change():
    data, report = _fresh_report()
    saves = {"count": 0}

    def save() -> None:
        saves["count"] += 1

    asyncio.run(process_reports(App(FlakyBot("111")), data, save=save))
    assert saves["count"] >= 1                      # failed destination persisted


# ---------------------------------------------------------------------------
# menu button configuration (WebApp persistent button)
# ---------------------------------------------------------------------------

class MenuRecordingBot:
    def __init__(self) -> None:
        self.menu_button = None
        self.commands = None

    async def get_me(self):
        class Me:
            id = 1
            username = "Streak_counteralbot"

        return Me()

    async def set_chat_menu_button(self, menu_button=None):
        self.menu_button = menu_button

    async def set_my_commands(self, commands, scope=None):
        self.commands = commands
        self.command_calls = getattr(self, "command_calls", [])
        self.command_calls.append((scope, commands))


class MenuApp:
    def __init__(self, bot) -> None:
        self.bot = bot


def test_configure_bot_ui_centralizes_webapp_button(monkeypatch):
    """The persistent chat-menu web_app button is the single dashboard entry.

    It must point at the base WEBAPP_URL (the dashboard); deep-link CTAs
    (focus/achievements) live in main_menu_keyboard(). configure_bot_ui must
    also configure the command lists.
    """
    import backend.main as habitflow

    monkeypatch.setenv("WEBAPP_URL", "https://habitflow-production-ec72.up.railway.app")
    habitflow.WEBAPP_URL = "https://habitflow-production-ec72.up.railway.app"
    bot = MenuRecordingBot()
    asyncio.run(habitflow.configure_bot_ui(MenuApp(bot)))   # type: ignore[arg-type]
    # The chat-menu button is the ONE persistent dashboard entry point.
    assert bot.menu_button is not None
    menu_url = getattr(getattr(bot.menu_button, "web_app", None), "url", "")
    assert menu_url.rstrip("/") == habitflow.WEBAPP_URL.rstrip("/")
    # user-scope commands must include /start; admin-scope must include /admin
    user_cmds = next(c for s, c in bot.command_calls
                      if getattr(s, "type", "") == "default")
    admin_cmds = next(c for s, c in bot.command_calls
                      if getattr(s, "type", "") == "all_chat_administrators")
    assert any((cmd.command if hasattr(cmd, "command") else cmd[0]) == "start" for cmd in user_cmds)
    assert any((cmd.command if hasattr(cmd, "command") else cmd[0]) == "admin" for cmd in admin_cmds)
    # The dashboard (home) web_app row lives in main_menu_keyboard(); deep-link
    # CTAs (focus/achievements) are allowed but the home entry point is unique.
    kb = habitflow.main_menu_keyboard()
    base = habitflow.WEBAPP_URL
    dashboard_rows = [
        row for row in kb.inline_keyboard
        if any(getattr(b, "web_app", None) is not None
               and getattr(b.web_app, "url", "").rstrip("/") == base.rstrip("/")
               for b in row)
    ]
    assert len(dashboard_rows) == 1, "main menu must contain exactly ONE dashboard WebApp button"


def test_start_keyboard_contains_dashboard_cta(monkeypatch):
    import backend.main as habitflow

    habitflow.WEBAPP_URL = "https://example.org"
    keyboard = habitflow.main_menu_keyboard()
    base = habitflow.WEBAPP_URL
    dashboard_rows = [
        row for row in keyboard.inline_keyboard
        if any(getattr(b, "web_app", None) is not None
               and getattr(b.web_app, "url", "").rstrip("/") == base.rstrip("/")
               for b in row)
    ]
    assert dashboard_rows, "main menu must contain a WebApp dashboard button"
    assert len(dashboard_rows) == 1, "exactly ONE dashboard WebApp button allowed"
