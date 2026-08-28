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
        self.last_answer = ""
        self.answers = []

    async def answer(self, text="", *a, **k):
        self.answered += 1
        self.last_answer = text
        self.answers.append(text)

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
    # Isolate from any real admin id configured in the environment so the
    # test only exercises the explicit report-destination list.
    for var in (
        "SUPER_ADMIN_IDS", "ADMIN_IDS", "ADMIN_ID", "ADMIN_CHAT_ID",
        "ADMIN_REPORT_CHAT_ID", "ADMIN_REPORT_DESTINATIONS",
    ):
        monkeypatch.delenv(var, raising=False)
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

    # Both configured admins + the guaranteed primary admin are contacted.
    assert set(bot.attempts) == {"111", "222", "7151518943"}
    assert set(bot.sent) == {"111", "222", "7151518943"}

    # The queued report reflects the deliveries.
    report = isolated_data["admin_report_queue"][-1]
    assert report["kind"] == "user_submission"
    assert report["destinations"]["111"]["status"] == "sent"
    assert report["destinations"]["222"]["status"] == "sent"
    assert report["destinations"]["7151518943"]["status"] == "sent"


# ---------------------------------------------------------------------------
# 2) Admin #1 failure does NOT block Admin #2
# ---------------------------------------------------------------------------

def test_admin1_failure_does_not_block_admin2(
    two_admin_destinations, isolated_data
):
    bot = RecordingBot(fail_chat="111")
    _run_submit(bot)

    # Both configured admins + the guaranteed primary admin were attempted.
    assert set(bot.attempts) == {"111", "222", "7151518943"}
    # Only admin 2 + the primary admin actually received it.
    assert set(bot.sent) == {"222", "7151518943"}

    report = isolated_data["admin_report_queue"][-1]
    assert report["destinations"]["111"]["status"] in ("failed", "exhausted")
    assert report["destinations"]["222"]["status"] == "sent"
    assert report["destinations"]["7151518943"]["status"] == "sent"


# ---------------------------------------------------------------------------
# 3) Admin #2 failure does NOT block Admin #1
# ---------------------------------------------------------------------------

def test_admin2_failure_does_not_block_admin1(
    two_admin_destinations, isolated_data
):
    bot = RecordingBot(fail_chat="222")
    _run_submit(bot)

    assert set(bot.attempts) == {"111", "222", "7151518943"}
    assert set(bot.sent) == {"111", "7151518943"}

    report = isolated_data["admin_report_queue"][-1]
    assert report["destinations"]["111"]["status"] == "sent"
    assert report["destinations"]["222"]["status"] in ("failed", "exhausted")
    assert report["destinations"]["7151518943"]["status"] == "sent"


# ---------------------------------------------------------------------------
# 4) Database save still succeeds if Telegram delivery fails entirely
# ---------------------------------------------------------------------------

def test_database_save_succeeds_when_delivery_fails(
    two_admin_destinations, isolated_data
):
    bot = BrokenBot()
    # Must not raise; the handler must complete (UI reply + DB save).
    query, user = _run_submit(bot)

    # Both admin destinations + the guaranteed primary were still attempted.
    assert set(bot.attempts) == {"111", "222", "7151518943"}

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


# ---------------------------------------------------------------------------
# 5) A super admin configured via SUPER_ADMIN_IDS (not the report-specific
#    env vars) MUST still receive the daily submission. This is the exact
#    bug reported: admin 7151518943 was recognised as admin but never got
#    the report because report_destinations() ignored SUPER_ADMIN_IDS.
# ---------------------------------------------------------------------------

def test_super_admin_id_receives_submission(monkeypatch, isolated_data):
    # Clear every admin-related env var so only SUPER_ADMIN_IDS is in play.
    for var in (
        "SUPER_ADMIN_IDS", "ADMIN_IDS", "ADMIN_ID", "ADMIN_CHAT_ID",
        "ADMIN_REPORT_CHAT_ID", "ADMIN_REPORT_DESTINATIONS",
    ):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("SUPER_ADMIN_IDS", "7151518943")

    from backend.services.admin_reports import report_destinations

    assert "7151518943" in report_destinations()

    bot = RecordingBot()
    query, _ = _run_submit(bot)

    assert "7151518943" in bot.sent
    report = isolated_data["admin_report_queue"][-1]
    assert report["destinations"]["7151518943"]["status"] == "sent"
    # Honest success acknowledgement (not a fake "queued" message).
    assert any("✅" in a for a in query.answers)


# ---------------------------------------------------------------------------
# 6) No admin env configured at all -> the guaranteed primary admin (7151518943)
#    is still used, so the submission is delivered rather than silently lost.
# ---------------------------------------------------------------------------

def test_primary_admin_always_receives(monkeypatch, isolated_data):
    for var in (
        "SUPER_ADMIN_IDS", "ADMIN_IDS", "ADMIN_ID", "ADMIN_CHAT_ID",
        "ADMIN_REPORT_CHAT_ID", "ADMIN_REPORT_DESTINATIONS",
    ):
        monkeypatch.delenv(var, raising=False)

    from backend.services.admin_reports import report_destinations

    # report_destinations() itself stays honest about configuration…
    assert report_destinations() == []

    bot = RecordingBot()
    query, _ = _run_submit(bot)

    # …but the submit handler guarantees the primary admin always receives it.
    assert bot.attempts == ["7151518943"]
    assert "7151518943" in bot.sent
    report = isolated_data["admin_report_queue"][-1]
    assert report["destinations"]["7151518943"]["status"] == "sent"
    # Honest success acknowledgement (not a fake "queued" message).
    assert any("✅" in a for a in query.answers)
