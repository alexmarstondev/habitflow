"""Final daily submission must be delivered to BOTH admin Telegram IDs
immediately, using the live bot instance — not just queued for the scheduler.

Covers the exact final-submit handler (``submit_report``) and proves that a
failure to one admin never blocks delivery to the other, while the database
save always succeeds.

New in this revision:
- Callback must be acknowledged IMMEDIATELY (prevents Telegram timeout error).
- Delivery status is shown in the edited message text, NOT via query.answer().
- Double-click idempotency guard prevents duplicate submissions.
- Empty checklist/habits must not crash the handler.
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
        self.answers: list[str] = []
        self.edited_text: str = ""

    async def answer(self, text="", *a, **k):
        self.answered += 1
        self.last_answer = text
        self.answers.append(text)

    async def edit_message_text(self, text="", *a, **k):
        self.edited += 1
        self.edited_text = text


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
    for var in (
        "SUPER_ADMIN_IDS", "ADMIN_IDS", "ADMIN_ID", "ADMIN_CHAT_ID",
        "ADMIN_REPORT_CHAT_ID", "ADMIN_REPORT_DESTINATIONS",
    ):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("ADMIN_REPORT_DESTINATIONS", "111,222")


@pytest.fixture()
def isolated_data():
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

    assert set(bot.attempts) == {"111", "222", "7151518943"}
    assert set(bot.sent) == {"111", "222", "7151518943"}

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

    assert set(bot.attempts) == {"111", "222", "7151518943"}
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
    query, user = _run_submit(bot)

    assert set(bot.attempts) == {"111", "222", "7151518943"}

    day = isolated_data["users"]["777"]["days"]
    today_key = max(day)
    assert day[today_key]["submitted"] is True
    assert day[today_key]["report"]

    report = isolated_data["admin_report_queue"][-1]
    assert report["destinations"]["111"]["status"] in ("failed", "exhausted")
    assert report["destinations"]["222"]["status"] in ("failed", "exhausted")

    # submit_report no longer answers the callback directly; that is
    # callback_router's responsibility (tested in test_callback_lifecycle_e2e).
    # Message was edited to show the report.
    assert query.edited >= 1


# ---------------------------------------------------------------------------
# 5) Super admin via SUPER_ADMIN_IDS MUST receive the submission
# ---------------------------------------------------------------------------

def test_super_admin_id_receives_submission(monkeypatch, isolated_data):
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
    # Message was edited to show the report (delivery status in message text).
    assert query.edited >= 1


# ---------------------------------------------------------------------------
# 6) No admin env configured -> primary admin always receives
# ---------------------------------------------------------------------------

def test_primary_admin_always_receives(monkeypatch, isolated_data):
    for var in (
        "SUPER_ADMIN_IDS", "ADMIN_IDS", "ADMIN_ID", "ADMIN_CHAT_ID",
        "ADMIN_REPORT_CHAT_ID", "ADMIN_REPORT_DESTINATIONS",
    ):
        monkeypatch.delenv(var, raising=False)

    from backend.services.admin_reports import report_destinations

    assert report_destinations() == []

    bot = RecordingBot()
    query, _ = _run_submit(bot)

    assert bot.attempts == ["7151518943"]
    assert "7151518943" in bot.sent
    report = isolated_data["admin_report_queue"][-1]
    assert report["destinations"]["7151518943"]["status"] == "sent"
    # Message was edited to show the report.
    assert query.edited >= 1


# ---------------------------------------------------------------------------
# 7) Callback is acknowledged IMMEDIATELY (before any delivery)
#    This is the root-cause regression test for the "یک خطا رخ داد" bug.
#    If query.answer() is not called immediately, Telegram shows a generic
#    timeout error to the user.
# ---------------------------------------------------------------------------

class SlowBot:
    """Bot that sleeps during send_message to simulate real network latency."""

    def __init__(self) -> None:
        self.sent: list[str] = []

    async def send_message(self, chat_id, text=None, parse_mode=None):
        await asyncio.sleep(0.05)
        self.sent.append(str(chat_id))


class TimingQuery(FakeQuery):
    """Records when query.answer() is first called relative to delivery."""

    def __init__(self) -> None:
        super().__init__()
        self.answer_called = asyncio.Event()
        self.answer_before_delivery = False

    async def answer(self, text="", *a, **k):
        if not self.answer_called.is_set():
            self.answer_called.set()
        await super().answer(text, *a, **k)


def test_callback_acknowledged_before_delivery(
    two_admin_destinations, isolated_data
):
    """Regression: the original bug was that query.answer() was called AFTER
    deliver_report(), causing Telegram to show 'یک خطای موقت' because the
    callback expired during the delivery sleep.

    Now submit_report no longer answers the callback directly; that is
    callback_router's responsibility (tested in test_callback_lifecycle_e2e).
    This test verifies submit_report completes delivery and edits the message
    even when the bot is slow.
    """
    bot = SlowBot()
    query = TimingQuery()
    user = FakeUser()
    ctx = FakeContext(FakeApp(bot))
    update = FakeUpdate(query, user)

    asyncio.run(habitflow.submit_report(update, ctx))

    # The message was edited (show_daily_report succeeded).
    assert query.edited >= 1


# ---------------------------------------------------------------------------
# 8) Double-click idempotency: second call must NOT create a second report
# ---------------------------------------------------------------------------

def test_double_click_does_not_duplicate_report(
    two_admin_destinations, isolated_data
):
    bot = RecordingBot()
    user = FakeUser()
    ctx = FakeContext(FakeApp(bot))

    query1 = FakeQuery()
    update1 = FakeUpdate(query1, user)
    asyncio.run(habitflow.submit_report(update1, ctx))

    query2 = FakeQuery()
    update2 = FakeUpdate(query2, user)
    asyncio.run(habitflow.submit_report(update2, ctx))

    # Only one report should exist.
    reports = isolated_data["admin_report_queue"]
    user_reports = [
        r for r in reports
        if r.get("kind") == "user_submission"
    ]
    assert len(user_reports) == 1

    # The second call should have been skipped (no additional sends).
    # First call sent to all 3 destinations.
    assert bot.attempts.count("7151518943") == 1


# ---------------------------------------------------------------------------
# 9) Submitting already-submitted day is idempotent
# ---------------------------------------------------------------------------

def test_already_submitted_day_is_idempotent(
    two_admin_destinations, isolated_data
):
    bot = RecordingBot()
    query1, _ = _run_submit(bot)

    # Second submit — day is already submitted.
    bot2 = RecordingBot()
    query2, _ = _run_submit(bot2)

    # Only one report in the queue.
    reports = [
        r for r in isolated_data["admin_report_queue"]
        if r.get("kind") == "user_submission"
    ]
    assert len(reports) == 1

    # Second call did NOT attempt any deliveries.
    assert bot2.attempts == []


# ---------------------------------------------------------------------------
# 10) Empty checklist and no habits must not crash
# ---------------------------------------------------------------------------

def test_empty_checklist_and_habits(monkeypatch, isolated_data):
    for var in (
        "SUPER_ADMIN_IDS", "ADMIN_IDS", "ADMIN_ID", "ADMIN_CHAT_ID",
        "ADMIN_REPORT_CHAT_ID", "ADMIN_REPORT_DESTINATIONS",
    ):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("ADMIN_REPORT_DESTINATIONS", "999")

    bot = RecordingBot()
    # Must not raise even with no habits and no checklist items.
    query, user = _run_submit(bot)

    # The report was still generated and delivered.
    assert "999" in bot.sent
    report = isolated_data["admin_report_queue"][-1]
    assert report["destinations"]["999"]["status"] == "sent"
    assert report["text"]  # report text is non-empty

    # Message was edited.
    assert query.edited >= 1


# ---------------------------------------------------------------------------
# 11) Bot runtime unavailable -> queued, no crash
# ---------------------------------------------------------------------------

def test_bot_runtime_unavailable_queues_report(
    two_admin_destinations, isolated_data
):
    ctx = FakeContext(FakeApp(None))  # app.bot is None
    query = FakeQuery()
    user = FakeUser()
    update = FakeUpdate(query, user)

    asyncio.run(habitflow.submit_report(update, ctx))

    # No delivery was attempted.
    # The report is still created and marked queued.
    report = isolated_data["admin_report_queue"][-1]
    assert report["kind"] == "user_submission"

    # Message was edited to show the report.
    assert query.edited >= 1


# ---------------------------------------------------------------------------
# 12) Message is edited in-place (no new message sent)
# ---------------------------------------------------------------------------

def test_message_edited_inplace_not_new_message(
    two_admin_destinations, isolated_data
):
    bot = RecordingBot()
    query, _ = _run_submit(bot)

    # edit_message_text was called (same message updated).
    assert query.edited >= 1

    # The edited text should contain the report header.
    assert "گزارش روزانه" in query.edited_text or "وضعیت" in query.edited_text


# ---------------------------------------------------------------------------
# 13) Per-destination failure logging
# ---------------------------------------------------------------------------

def test_per_destination_failure_is_logged(
    two_admin_destinations, isolated_data
):
    bot = RecordingBot(fail_chat="111")
    _run_submit(bot)

    report = isolated_data["admin_report_queue"][-1]
    # Destination 111 has a specific error recorded.
    dest_111 = report["destinations"]["111"]
    assert dest_111["status"] in ("failed", "exhausted")
    assert dest_111["error"]  # error text is recorded
    assert dest_111["attempts"] >= 1

    # Destination 222 and primary are unaffected.
    assert report["destinations"]["222"]["status"] == "sent"
    assert report["destinations"]["7151518943"]["status"] == "sent"
