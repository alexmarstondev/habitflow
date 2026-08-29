"""Regression tests for Telegram bot habit toggle and final submission.

Tests 1-6: Habit toggle
Tests 7-12: Final submission
Tests 13-14: Checklist callback
Tests 15-16: Callback lifecycle integrity
"""
from __future__ import annotations

import asyncio

import pytest

import backend.main as habitflow


# ---------------------------------------------------------------------------
# Fake Telegram objects
# ---------------------------------------------------------------------------

class RecordingBot:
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
    def __init__(self) -> None:
        self.attempts: list[str] = []

    async def send_message(self, chat_id, text=None, parse_mode=None):
        self.attempts.append(str(chat_id))
        raise RuntimeError("telegram down")


class FakeApp:
    def __init__(self, bot) -> None:
        self.bot = bot


class FakeQuery:
    def __init__(self, data: str = "today") -> None:
        self.data = data
        self.answered = 0
        self.edited = 0
        self.last_answer = ""
        self.answers: list[str] = []
        self.edited_text = ""
        self.edited_markup = None

    async def answer(self, text="", *a, **k):
        self.answered += 1
        self.last_answer = text
        self.answers.append(text)

    async def edit_message_text(self, text="", reply_markup=None, *a, **k):
        self.edited += 1
        self.edited_text = text
        self.edited_markup = reply_markup


class FakeUser:
    def __init__(self, uid: int = 777, name: str = "Test User") -> None:
        self.id = uid
        self.full_name = name
        self.first_name = name.split()[0]


class FakeUpdate:
    def __init__(self, query: FakeQuery, user: FakeUser) -> None:
        self.callback_query = query
        self.effective_user = user
        self.effective_message = None
        self.effective_chat = None


class FakeContext:
    def __init__(self, app: FakeApp = None) -> None:
        self.application = app or FakeApp(RecordingBot())


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture()
def isolated_data():
    saved = habitflow.data
    habitflow.data = habitflow.empty_data()
    yield habitflow.data
    habitflow.data = saved


@pytest.fixture()
def user_with_habits(isolated_data):
    """Create a user with two active habits."""
    uid = 777
    user = habitflow.get_user(uid)
    user["habits"] = [
        {"id": "h1", "name": "Workout", "active": True},
        {"id": "h2", "name": "Study", "active": True},
    ]
    # Initialize today's data
    habitflow.get_today(uid)
    return uid


@pytest.fixture()
def two_admin_destinations(monkeypatch):
    for var in (
        "SUPER_ADMIN_IDS", "ADMIN_IDS", "ADMIN_ID", "ADMIN_CHAT_ID",
        "ADMIN_REPORT_CHAT_ID", "ADMIN_REPORT_DESTINATIONS",
    ):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("ADMIN_REPORT_DESTINATIONS", "111,222")


# ---------------------------------------------------------------------------
# HABIT TOGGLE TESTS
# ---------------------------------------------------------------------------

# TEST 1: ⭕ → click → ✅
def test_habit_toggle_off_to_on(user_with_habits):
    uid = user_with_habits
    query = FakeQuery("habit:h1")
    user = FakeUser(uid)
    update = FakeUpdate(query, user)
    ctx = FakeContext()

    asyncio.run(habitflow.toggle_habit_callback(update, ctx))

    # Habit should now be completed.
    assert habitflow.is_habit_completed(uid, "h1")
    # Message should have been edited (not a new message).
    assert query.edited >= 1
    # Callback answered exactly once.
    assert query.answered == 1


# TEST 2: ✅ → click → ⭕
def test_habit_toggle_on_to_off(user_with_habits):
    uid = user_with_habits
    # First toggle: off → on
    query1 = FakeQuery("habit:h1")
    asyncio.run(habitflow.toggle_habit_callback(
        FakeUpdate(query1, FakeUser(uid)), FakeContext(),
    ))
    assert habitflow.is_habit_completed(uid, "h1")

    # Second toggle: on → off
    query2 = FakeQuery("habit:h1")
    asyncio.run(habitflow.toggle_habit_callback(
        FakeUpdate(query2, FakeUser(uid)), FakeContext(),
    ))
    assert not habitflow.is_habit_completed(uid, "h1")
    assert query2.edited >= 1
    assert query2.answered == 1


# TEST 3: Message edited in-place (not a new message)
def test_habit_toggle_edits_same_message(user_with_habits):
    uid = user_with_habits
    query = FakeQuery("habit:h1")
    asyncio.run(habitflow.toggle_habit_callback(
        FakeUpdate(query, FakeUser(uid)), FakeContext(),
    ))
    # edit_message_text was called (same message updated).
    assert query.edited >= 1
    # The edited text should contain the updated keyboard.
    assert query.edited_text  # non-empty


# TEST 4: Callback acknowledged exactly once
def test_habit_toggle_single_acknowledge(user_with_habits):
    uid = user_with_habits
    query = FakeQuery("habit:h1")
    asyncio.run(habitflow.toggle_habit_callback(
        FakeUpdate(query, FakeUser(uid)), FakeContext(),
    ))
    assert query.answered == 1


# TEST 5: Double-click does not corrupt state
def test_habit_toggle_double_click_no_corruption(user_with_habits):
    uid = user_with_habits

    # Simulate rapid double-click: two sequential calls with same state.
    # In real Telegram, callbacks are serialized by the event loop, so the
    # guard cleans up between calls. Verify that state is at least consistent
    # (not corrupted to an invalid state).
    ctx = FakeContext()
    q1 = FakeQuery("habit:h1")
    asyncio.run(habitflow.toggle_habit_callback(
        FakeUpdate(q1, FakeUser(uid)), ctx,
    ))
    first_toggle = habitflow.is_habit_completed(uid, "h1")

    q2 = FakeQuery("habit:h1")
    asyncio.run(habitflow.toggle_habit_callback(
        FakeUpdate(q2, FakeUser(uid)), ctx,
    ))
    second_toggle = habitflow.is_habit_completed(uid, "h1")

    # Both toggles executed (guard cleans up between sequential runs).
    # But the state must be consistent: either both on or both off,
    # never an invalid intermediate state.
    assert isinstance(first_toggle, bool)
    assert isinstance(second_toggle, bool)
    # Two sequential toggles = back to original state.
    assert first_toggle != second_toggle


# TEST 6: Habit not found does not crash
def test_habit_toggle_nonexistent_habit(user_with_habits):
    uid = user_with_habits
    query = FakeQuery("habit:nonexistent")
    asyncio.run(habitflow.toggle_habit_callback(
        FakeUpdate(query, FakeUser(uid)), FakeContext(),
    ))
    # Should not crash; callback answered once.
    assert query.answered == 1
    # No edit (habit not found).
    assert query.edited == 0


# TEST 7: Two habits toggle independently
def test_habit_toggle_independent_habits(user_with_habits):
    uid = user_with_habits
    ctx = FakeContext()

    q1 = FakeQuery("habit:h1")
    asyncio.run(habitflow.toggle_habit_callback(
        FakeUpdate(q1, FakeUser(uid)), ctx,
    ))
    assert habitflow.is_habit_completed(uid, "h1")
    assert not habitflow.is_habit_completed(uid, "h2")

    q2 = FakeQuery("habit:h2")
    asyncio.run(habitflow.toggle_habit_callback(
        FakeUpdate(q2, FakeUser(uid)), ctx,
    ))
    assert habitflow.is_habit_completed(uid, "h1")
    assert habitflow.is_habit_completed(uid, "h2")


# ---------------------------------------------------------------------------
# FINAL SUBMISSION TESTS
# ---------------------------------------------------------------------------

# TEST 8: Final submission builds and delivers report
def test_final_submission_builds_and_delivers(
    two_admin_destinations, isolated_data,
):
    uid = 777
    habitflow.get_user(uid)
    habitflow.get_today(uid)

    bot = RecordingBot()
    query = FakeQuery("submit_report")
    user = FakeUser(uid)
    ctx = FakeContext(FakeApp(bot))

    asyncio.run(habitflow.submit_report(
        FakeUpdate(query, user), ctx,
    ))

    # Report was created.
    reports = [
        r for r in isolated_data["admin_report_queue"]
        if r.get("kind") == "user_submission"
    ]
    assert len(reports) == 1
    # Delivered to all 3 destinations.
    assert set(bot.sent) == {"111", "222", "7151518943"}
    # Callback answered exactly once.
    assert query.answered == 1
    # Message was edited.
    assert query.edited >= 1


# TEST 9: Delivery to PRIMARY_ADMIN_ID
def test_final_submission_delivers_to_primary_admin(
    two_admin_destinations, isolated_data,
):
    uid = 777
    habitflow.get_user(uid)
    habitflow.get_today(uid)

    bot = RecordingBot()
    query = FakeQuery("submit_report")
    ctx = FakeContext(FakeApp(bot))

    asyncio.run(habitflow.submit_report(
        FakeUpdate(query, FakeUser(uid)), ctx,
    ))

    assert "7151518943" in bot.sent


# TEST 10: Delivery to second admin
def test_final_submission_delivers_to_second_admin(
    two_admin_destinations, isolated_data,
):
    uid = 777
    habitflow.get_user(uid)
    habitflow.get_today(uid)

    bot = RecordingBot()
    query = FakeQuery("submit_report")
    ctx = FakeContext(FakeApp(bot))

    asyncio.run(habitflow.submit_report(
        FakeUpdate(query, FakeUser(uid)), ctx,
    ))

    assert "111" in bot.sent
    assert "222" in bot.sent


# TEST 11: One destination fails, other succeeds
def test_final_submission_partial_failure(
    two_admin_destinations, isolated_data,
):
    uid = 777
    habitflow.get_user(uid)
    habitflow.get_today(uid)

    bot = RecordingBot(fail_chat="111")
    query = FakeQuery("submit_report")
    ctx = FakeContext(FakeApp(bot))

    asyncio.run(habitflow.submit_report(
        FakeUpdate(query, FakeUser(uid)), ctx,
    ))

    assert "222" in bot.sent
    assert "7151518943" in bot.sent
    assert "111" not in bot.sent

    report = isolated_data["admin_report_queue"][-1]
    assert report["destinations"]["222"]["status"] == "sent"
    assert report["destinations"]["7151518943"]["status"] == "sent"
    assert report["destinations"]["111"]["status"] in ("failed", "exhausted")


# TEST 12: Delivery failure does not crash handler
def test_final_submission_delivery_crash_does_not_crash_handler(
    two_admin_destinations, isolated_data,
):
    uid = 777
    habitflow.get_user(uid)
    habitflow.get_today(uid)

    bot = BrokenBot()
    query = FakeQuery("submit_report")
    ctx = FakeContext(FakeApp(bot))

    # Must not raise.
    asyncio.run(habitflow.submit_report(
        FakeUpdate(query, FakeUser(uid)), ctx,
    ))

    # DB still saved.
    day = isolated_data["users"][str(uid)]["days"]
    today_key = max(day)
    assert day[today_key]["submitted"] is True
    # Callback answered once, message edited.
    assert query.answered == 1
    assert query.edited >= 1


# TEST 13: Already-submitted day is idempotent
def test_final_submission_already_submitted(
    two_admin_destinations, isolated_data,
):
    uid = 777
    habitflow.get_user(uid)
    habitflow.get_today(uid)

    bot1 = RecordingBot()
    q1 = FakeQuery("submit_report")
    asyncio.run(habitflow.submit_report(
        FakeUpdate(q1, FakeUser(uid)), FakeContext(FakeApp(bot1)),
    ))

    bot2 = RecordingBot()
    q2 = FakeQuery("submit_report")
    asyncio.run(habitflow.submit_report(
        FakeUpdate(q2, FakeUser(uid)), FakeContext(FakeApp(bot2)),
    ))

    # Only one report created.
    reports = [
        r for r in isolated_data["admin_report_queue"]
        if r.get("kind") == "user_submission"
    ]
    assert len(reports) == 1
    # Second call did NOT attempt deliveries.
    assert bot2.attempts == []


# TEST 14: Double-click does not create duplicate report
def test_final_submission_double_click(
    two_admin_destinations, isolated_data,
):
    uid = 777
    habitflow.get_user(uid)
    habitflow.get_today(uid)

    bot = RecordingBot()
    ctx = FakeContext(FakeApp(bot))

    q1 = FakeQuery("submit_report")
    asyncio.run(habitflow.submit_report(
        FakeUpdate(q1, FakeUser(uid)), ctx,
    ))

    q2 = FakeQuery("submit_report")
    asyncio.run(habitflow.submit_report(
        FakeUpdate(q2, FakeUser(uid)), ctx,
    ))

    reports = [
        r for r in isolated_data["admin_report_queue"]
        if r.get("kind") == "user_submission"
    ]
    assert len(reports) == 1
    # Only one set of deliveries.
    assert bot.attempts.count("7151518943") == 1


# TEST 15: Bot runtime unavailable queues gracefully
def test_final_submission_no_bot_runtime(
    two_admin_destinations, isolated_data,
):
    uid = 777
    habitflow.get_user(uid)
    habitflow.get_today(uid)

    query = FakeQuery("submit_report")
    ctx = FakeContext(FakeApp(None))  # bot is None

    asyncio.run(habitflow.submit_report(
        FakeUpdate(query, FakeUser(uid)), ctx,
    ))

    report = isolated_data["admin_report_queue"][-1]
    assert report["kind"] == "user_submission"
    assert query.answered == 1
    assert query.edited >= 1


# TEST 16: Empty checklist and habits do not crash
def test_final_submission_empty_data(
    two_admin_destinations, isolated_data,
):
    uid = 777
    habitflow.get_user(uid)
    habitflow.get_today(uid)

    bot = RecordingBot()
    query = FakeQuery("submit_report")
    asyncio.run(habitflow.submit_report(
        FakeUpdate(query, FakeUser(uid)), FakeContext(FakeApp(bot)),
    ))

    assert "7151518943" in bot.sent
    report = isolated_data["admin_report_queue"][-1]
    assert report["text"]


# ---------------------------------------------------------------------------
# CHECKLIST TESTS
# ---------------------------------------------------------------------------

# TEST 17: Checklist toggle works
def test_checklist_toggle(user_with_habits):
    uid = user_with_habits
    # Add a checklist item
    today = habitflow.get_today(uid)
    today["checklist"].append({"id": "c1", "text": "Test item", "done": False})

    query = FakeQuery("check:c1")
    asyncio.run(habitflow.toggle_checklist_callback(
        FakeUpdate(query, FakeUser(uid)), FakeContext(),
    ))

    # Item should be toggled.
    updated_today = habitflow.get_today(uid)
    item = next(i for i in updated_today["checklist"] if i["id"] == "c1")
    assert item["done"] is True
    # Callback answered once, message edited.
    assert query.answered == 1
    assert query.edited >= 1


# ---------------------------------------------------------------------------
# CALLBACK LIFECYCLE TESTS
# ---------------------------------------------------------------------------

# TEST 18: habit callback_data routes correctly
def test_callback_router_habit_routing(user_with_habits):
    uid = user_with_habits
    query = FakeQuery("habit:h1")
    asyncio.run(habitflow.callback_router(
        FakeUpdate(query, FakeUser(uid)), FakeContext(),
    ))
    assert habitflow.is_habit_completed(uid, "h1")
    assert query.answered == 1


# TEST 19: submit_report callback_data routes correctly
def test_callback_router_submit_routing(
    two_admin_destinations, isolated_data,
):
    uid = 777
    habitflow.get_user(uid)
    habitflow.get_today(uid)

    bot = RecordingBot()
    query = FakeQuery("submit_report")
    asyncio.run(habitflow.callback_router(
        FakeUpdate(query, FakeUser(uid)), FakeContext(FakeApp(bot)),
    ))
    assert "7151518943" in bot.sent
    assert query.answered == 1


# TEST 20: today callback routes correctly
def test_callback_router_today_routing(user_with_habits):
    uid = user_with_habits
    query = FakeQuery("today")
    asyncio.run(habitflow.callback_router(
        FakeUpdate(query, FakeUser(uid)), FakeContext(),
    ))
    assert query.edited >= 1
    assert query.answered == 1


# TEST 21: show_checklist callback routes correctly
def test_callback_router_checklist_routing(user_with_habits):
    uid = user_with_habits
    query = FakeQuery("show_checklist")
    asyncio.run(habitflow.callback_router(
        FakeUpdate(query, FakeUser(uid)), FakeContext(),
    ))
    assert query.edited >= 1
    assert query.answered == 1
