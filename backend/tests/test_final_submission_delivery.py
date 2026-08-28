"""Final daily submission must be delivered to BOTH admin Telegram IDs
immediately, using the live bot instance — not just queued for the scheduler.

Covers the exact final-submit handler (``submit_report``) and proves that a
failure to one admin never blocks delivery to the other, while the database
save always succeeds.
"""
from __future__ import annotations

import asyncio

import pytest

import backend.main as habitflow


# ---------------------------------------------------------------------------
# Fake Telegram objects
# ---------------------------------------------------------------------------

class RecordingBot:
    """Sends to every chat unless it matches ``fail_chat``; records everything."""

    def __init__(self, fail_chat: str = "") -> None:
        self.fail_chat = str(fail_chat)
        self.sent: list[str] = []
        self.attempts: list[str] = []

    async def send_message(self, chat_id, text=None, parse_mode=None):
        self.attempts.append(str(chat_id))
        if str(chat_id) == self.fail_chat:
            raise RuntimeError("telegram unreachable")
        self.sent.append(str(chat_id))


class BrokenBot:
    """Fails for every destination; used to prove DB save still succeeds."""

    def __init__(self) -> None:
        self.attempts: list[str] = []

    async def send_message(self, chat_id, text=None, parse_mode=None):
        self.attempts.append(str(chat_id))
        raise RuntimeError("telegram down")


class FakeApp:
    def __init__(self, bot) -> None:
        self.bot = bot


class FakeQuery:
    data = "submit_report"

    def __init__(self) -> None:
        self.answered = 0
        self.edited = 0

    async def answer(self, *a, **k):
        self.answered += 1

    async def edit_message_text(self, *a, **k):
        self.edited += 1


class FakeUser:
    id = 777
    full_name = "Test Submitter"
    first_name = "Test"


class FakeUpdate:
    def __init__(self, query: FakeQuery, user: FakeUser) -> None:
        self.callback_query = query
        self.effective_user = user
        self.effective_message = None
        self.effective_chat = None


class FakeContext:
    def __init__(self, app: FakeApp) -> None:
        self.application = app


@pytest.fixture()
def two_admin_destinations(monkeypatch):
    monkeypatch.setenv("ADMIN_REPORT_DESTINATIONS", "111,222")


@pytest.fixture()
def isolated_data():
    """Give the handler a fresh, isolated data store and restore afterwards."""
    saved = habitflow.data
    habitflow.data = habitflow.empty_data()
    yield habitflow.data
    habitflow.data = saved


def _run_submit(bot) -> tuple[FakeQuery, FakeUser]:
    query = FakeQuery()
    user = FakeUser()
    ctx = FakeContext(FakeApp(bot))
    update = FakeUpdate(query, user)
    asyncio.run(habitflow.submit_report(update, ctx))
    return query, user


# ---------------------------------------------------------------------------
# 1) Successful final submission sends to BOTH admins
# ---------------------------------------------------------------------------

def test_successful_final_submission_sends_to_both_admins(
    two_admin_destinations, isolated_data
):
    bot = RecordingBot(fail_chat="")
    _run_submit(bot)

    # Both admins contacted, both delivered.
    assert set(bot.attempts) == {"111", "222"}
    assert set(bot.sent) == {"111", "222"}

    # The queued report reflects both deliveries.
    report = isolated_data["admin_report_queue"][-1]
    assert report["kind"] == "user_submission"
    assert report["destinations"]["111"]["status"] == "sent"
    assert report["destinations"]["222"]["status"] == "sent"


# ---------------------------------------------------------------------------
# 2) Admin #1 failure does NOT block Admin #2
# ---------------------------------------------------------------------------

def test_admin1_failure_does_not_block_admin2(
    two_admin_destinations, isolated_data
):
    bot = RecordingBot(fail_chat="111")
    _run_submit(bot)

    # Both were still attempted (never stopped after the first failure).
    assert set(bot.attempts) == {"111", "222"}
    # Only admin 2 actually received it.
    assert bot.sent == ["222"]

    report = isolated_data["admin_report_queue"][-1]
    assert report["destinations"]["111"]["status"] in ("failed", "exhausted")
    assert report["destinations"]["222"]["status"] == "sent"


# ---------------------------------------------------------------------------
# 3) Admin #2 failure does NOT block Admin #1
# ---------------------------------------------------------------------------

def test_admin2_failure_does_not_block_admin1(
    two_admin_destinations, isolated_data
):
    bot = RecordingBot(fail_chat="222")
    _run_submit(bot)

    assert set(bot.attempts) == {"111", "222"}
    assert bot.sent == ["111"]

    report = isolated_data["admin_report_queue"][-1]
    assert report["destinations"]["111"]["status"] == "sent"
    assert report["destinations"]["222"]["status"] in ("failed", "exhausted")


# ---------------------------------------------------------------------------
# 4) Database save still succeeds if Telegram delivery fails entirely
# ---------------------------------------------------------------------------

def test_database_save_succeeds_when_delivery_fails(
    two_admin_destinations, isolated_data
):
    bot = BrokenBot()
    # Must not raise; the handler must complete (UI reply + DB save).
    query, user = _run_submit(bot)

    # Both admin destinations were still attempted (primary, immediate path).
    assert set(bot.attempts) == {"111", "222"}

    # The user's day was finalized and persisted despite the delivery failure.
    day = isolated_data["users"]["777"]["days"]
    today_key = max(day)  # the auto-created today entry
    assert day[today_key]["submitted"] is True
    assert day[today_key]["report"]

    # The report was queued (so the scheduler can retry later) and marked failed.
    report = isolated_data["admin_report_queue"][-1]
    assert report["destinations"]["111"]["status"] in ("failed", "exhausted")
    assert report["destinations"]["222"]["status"] in ("failed", "exhausted")

    # The UI still acknowledged the submission to the user.
    assert query.answered >= 2
