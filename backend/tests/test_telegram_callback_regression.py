"""Regression tests for Telegram bot callback architecture.

Tests verify:
- Exact callback_data routing in callback_router
- Exactly ONE query.answer() per callback
- Actual InlineKeyboardMarkup button text changes (not just "edited called")
- Same-message edit (no new messages)
- Habit toggle ⭕ ↔ ✅ transitions
- Checklist toggle ⭕ ↔ ✅ transitions
- Navigation callbacks (today, checklist, report, main_menu)
- Submit report end-to-end
- Error cases (nonexistent habit, malformed data, edit failures)
"""
from __future__ import annotations

import asyncio

import pytest
from unittest.mock import AsyncMock, patch

import backend.main as habitflow
from telegram import InlineKeyboardMarkup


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
# Helpers
# ---------------------------------------------------------------------------

def _button_texts(markup: InlineKeyboardMarkup) -> list[str]:
    """Extract all button texts from an InlineKeyboardMarkup."""
    if markup is None:
        return []
    return [
        btn.text
        for row in markup.inline_keyboard
        for btn in row
    ]


def _habit_button_texts(markup: InlineKeyboardMarkup) -> list[str]:
    """Extract only the habit toggle buttons (callback_data starts with 'habit:')."""
    if markup is None:
        return []
    return [
        btn.text
        for row in markup.inline_keyboard
        for btn in row
        if btn.callback_data and btn.callback_data.startswith("habit:")
    ]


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


# ===========================================================================
# A. HABIT TOGGLE — verify ACTUAL button text changes
# ===========================================================================

class TestHabitToggle:
    """Tests for habit: callbacks — ⭕ ↔ ✅ in the same message."""

    def test_off_to_on(self, user_with_habits):
        """⭕ → click → ✅"""
        uid = user_with_habits
        query = FakeQuery("habit:h1")
        asyncio.run(habitflow.toggle_habit_callback(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))

        assert habitflow.is_habit_completed(uid, "h1")
        assert query.answered == 1
        assert query.edited >= 1

        # Verify the ACTUAL keyboard button text changed to ✅
        buttons = _habit_button_texts(query.edited_markup)
        assert any("✅" in t and "Workout" in t for t in buttons)

    def test_on_to_off(self, user_with_habits):
        """✅ → click → ⭕"""
        uid = user_with_habits
        # First toggle: off → on
        q1 = FakeQuery("habit:h1")
        asyncio.run(habitflow.toggle_habit_callback(
            FakeUpdate(q1, FakeUser(uid)), FakeContext(),
        ))
        assert habitflow.is_habit_completed(uid, "h1")

        # Second toggle: on → off
        q2 = FakeQuery("habit:h1")
        asyncio.run(habitflow.toggle_habit_callback(
            FakeUpdate(q2, FakeUser(uid)), FakeContext(),
        ))
        assert not habitflow.is_habit_completed(uid, "h1")
        assert q2.answered == 1
        assert q2.edited >= 1

        # Verify the ACTUAL keyboard button text changed back to ⭕
        buttons = _habit_button_texts(q2.edited_markup)
        assert any("⭕" in t and "Workout" in t for t in buttons)

    def test_both_transitions_in_sequence(self, user_with_habits):
        """Verify BOTH transitions: ⭕→✅ then ✅→⭕ with actual button text."""
        uid = user_with_habits
        ctx = FakeContext()

        # Transition 1: ⭕ → ✅
        q1 = FakeQuery("habit:h1")
        asyncio.run(habitflow.toggle_habit_callback(
            FakeUpdate(q1, FakeUser(uid)), ctx,
        ))
        assert habitflow.is_habit_completed(uid, "h1") is True
        buttons1 = _habit_button_texts(q1.edited_markup)
        assert any("✅" in t and "Workout" in t for t in buttons1), (
            f"Expected ✅ Workout in buttons: {buttons1}"
        )

        # Transition 2: ✅ → ⭕
        q2 = FakeQuery("habit:h1")
        asyncio.run(habitflow.toggle_habit_callback(
            FakeUpdate(q2, FakeUser(uid)), ctx,
        ))
        assert habitflow.is_habit_completed(uid, "h1") is False
        buttons2 = _habit_button_texts(q2.edited_markup)
        assert any("⭕" in t and "Workout" in t for t in buttons2), (
            f"Expected ⭕ Workout in buttons: {buttons2}"
        )

    def test_edits_same_message(self, user_with_habits):
        """Message edited in-place, not a new message."""
        uid = user_with_habits
        query = FakeQuery("habit:h1")
        asyncio.run(habitflow.toggle_habit_callback(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))
        assert query.edited >= 1
        assert query.edited_text  # non-empty
        # The edited text should contain the Today screen header
        assert "امروز" in query.edited_text

    def test_single_acknowledge(self, user_with_habits):
        """Callback acknowledged exactly once."""
        uid = user_with_habits
        query = FakeQuery("habit:h1")
        asyncio.run(habitflow.toggle_habit_callback(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))
        assert query.answered == 1

    def test_double_click_guard(self, user_with_habits):
        """Double-click is handled gracefully — state stays consistent."""
        uid = user_with_habits
        ctx = FakeContext()

        q1 = FakeQuery("habit:h1")
        asyncio.run(habitflow.toggle_habit_callback(
            FakeUpdate(q1, FakeUser(uid)), ctx,
        ))
        first_state = habitflow.is_habit_completed(uid, "h1")

        q2 = FakeQuery("habit:h1")
        asyncio.run(habitflow.toggle_habit_callback(
            FakeUpdate(q2, FakeUser(uid)), ctx,
        ))
        second_state = habitflow.is_habit_completed(uid, "h1")

        # Both toggles executed (sequential calls, guard cleans up).
        # State must be consistent and inverted.
        assert isinstance(first_state, bool)
        assert isinstance(second_state, bool)
        assert first_state != second_state

    def test_nonexistent_habit(self, user_with_habits):
        """Nonexistent habit does not crash; answered once, no edit."""
        uid = user_with_habits
        query = FakeQuery("habit:nonexistent")
        asyncio.run(habitflow.toggle_habit_callback(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))
        assert query.answered == 1
        assert query.edited == 0

    def test_independent_habits(self, user_with_habits):
        """Two habits toggle independently."""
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

        # Keyboard shows both as ✅
        buttons = _habit_button_texts(q2.edited_markup)
        assert any("✅" in t and "Workout" in t for t in buttons)
        assert any("✅" in t and "Study" in t for t in buttons)

    def test_malformed_callback_data(self, user_with_habits):
        """Malformed callback_data (no colon) does not crash."""
        uid = user_with_habits
        query = FakeQuery("habit")
        asyncio.run(habitflow.toggle_habit_callback(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))
        assert query.answered == 1
        assert query.edited == 0


# ===========================================================================
# B. FINAL SUBMISSION
# ===========================================================================

class TestFinalSubmission:
    """Tests for submit_report callback."""

    def test_builds_and_delivers(self, two_admin_destinations, isolated_data):
        uid = 777
        habitflow.get_user(uid)
        habitflow.get_today(uid)

        bot = RecordingBot()
        query = FakeQuery("submit_report")
        ctx = FakeContext(FakeApp(bot))

        asyncio.run(habitflow.submit_report(
            FakeUpdate(query, FakeUser(uid)), ctx,
        ))

        reports = [
            r for r in isolated_data["admin_report_queue"]
            if r.get("kind") == "user_submission"
        ]
        assert len(reports) == 1
        assert set(bot.sent) == {"111", "222", "7151518943"}
        assert query.answered == 1
        assert query.edited >= 1

    def test_delivers_to_primary_admin(self, two_admin_destinations, isolated_data):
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

    def test_delivers_to_second_admin(self, two_admin_destinations, isolated_data):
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

    def test_partial_failure(self, two_admin_destinations, isolated_data):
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

    def test_delivery_crash_does_not_crash_handler(
        self, two_admin_destinations, isolated_data,
    ):
        uid = 777
        habitflow.get_user(uid)
        habitflow.get_today(uid)

        bot = BrokenBot()
        query = FakeQuery("submit_report")
        ctx = FakeContext(FakeApp(bot))

        asyncio.run(habitflow.submit_report(
            FakeUpdate(query, FakeUser(uid)), ctx,
        ))

        day = isolated_data["users"][str(uid)]["days"]
        today_key = max(day)
        assert day[today_key]["submitted"] is True
        assert query.answered == 1
        assert query.edited >= 1

    def test_already_submitted_is_idempotent(
        self, two_admin_destinations, isolated_data,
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

        reports = [
            r for r in isolated_data["admin_report_queue"]
            if r.get("kind") == "user_submission"
        ]
        assert len(reports) == 1
        assert bot2.attempts == []

    def test_double_click_no_duplicate(
        self, two_admin_destinations, isolated_data,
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
        assert bot.attempts.count("7151518943") == 1

    def test_no_bot_runtime(self, two_admin_destinations, isolated_data):
        uid = 777
        habitflow.get_user(uid)
        habitflow.get_today(uid)

        query = FakeQuery("submit_report")
        ctx = FakeContext(FakeApp(None))

        asyncio.run(habitflow.submit_report(
            FakeUpdate(query, FakeUser(uid)), ctx,
        ))

        report = isolated_data["admin_report_queue"][-1]
        assert report["kind"] == "user_submission"
        assert query.answered == 1
        assert query.edited >= 1

    def test_empty_data(self, two_admin_destinations, isolated_data):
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

    def test_single_acknowledge(self, two_admin_destinations, isolated_data):
        uid = 777
        habitflow.get_user(uid)
        habitflow.get_today(uid)

        bot = RecordingBot()
        query = FakeQuery("submit_report")
        asyncio.run(habitflow.submit_report(
            FakeUpdate(query, FakeUser(uid)), FakeContext(FakeApp(bot)),
        ))

        assert query.answered == 1


# ===========================================================================
# C. CHECKLIST TOGGLE
# ===========================================================================

class TestChecklistToggle:
    """Tests for check: callbacks — ⭕ ↔ ✅."""

    def test_toggle(self, user_with_habits):
        uid = user_with_habits
        today = habitflow.get_today(uid)
        today["checklist"].append({"id": "c1", "text": "Test item", "done": False})

        query = FakeQuery("check:c1")
        asyncio.run(habitflow.toggle_checklist_callback(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))

        updated_today = habitflow.get_today(uid)
        item = next(i for i in updated_today["checklist"] if i["id"] == "c1")
        assert item["done"] is True
        assert query.answered == 1
        assert query.edited >= 1

        # Verify button text changed to ✅
        buttons = _button_texts(query.edited_markup)
        assert any("✅" in t and "Test item" in t for t in buttons)

    def test_toggle_back(self, user_with_habits):
        uid = user_with_habits
        today = habitflow.get_today(uid)
        today["checklist"].append({"id": "c1", "text": "Test item", "done": False})

        # Toggle on
        q1 = FakeQuery("check:c1")
        asyncio.run(habitflow.toggle_checklist_callback(
            FakeUpdate(q1, FakeUser(uid)), FakeContext(),
        ))
        item = next(i for i in habitflow.get_today(uid)["checklist"] if i["id"] == "c1")
        assert item["done"] is True
        buttons1 = _button_texts(q1.edited_markup)
        assert any("✅" in t for t in buttons1)

        # Toggle off
        q2 = FakeQuery("check:c1")
        asyncio.run(habitflow.toggle_checklist_callback(
            FakeUpdate(q2, FakeUser(uid)), FakeContext(),
        ))
        item = next(i for i in habitflow.get_today(uid)["checklist"] if i["id"] == "c1")
        assert item["done"] is False
        buttons2 = _button_texts(q2.edited_markup)
        assert any("⭕" in t for t in buttons2)

    def test_nonexistent_item(self, user_with_habits):
        uid = user_with_habits
        query = FakeQuery("check:nonexistent")
        asyncio.run(habitflow.toggle_checklist_callback(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))
        assert query.answered == 1
        assert query.edited == 0


# ===========================================================================
# D. NAVIGATION CALLBACKS — answer once, edit in-place
# ===========================================================================

class TestNavigationCallbacks:
    """Tests for navigation via callback_router."""

    def test_today_routing(self, user_with_habits):
        uid = user_with_habits
        query = FakeQuery("today")
        asyncio.run(habitflow.callback_router(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))
        assert query.answered == 1
        assert query.edited >= 1
        assert "امروز" in query.edited_text

    def test_checklist_routing(self, user_with_habits):
        uid = user_with_habits
        query = FakeQuery("show_checklist")
        asyncio.run(habitflow.callback_router(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))
        assert query.answered == 1
        assert query.edited >= 1
        assert "چک‌لیست" in query.edited_text

    def test_daily_report_routing(self, user_with_habits):
        uid = user_with_habits
        query = FakeQuery("daily_report")
        asyncio.run(habitflow.callback_router(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))
        assert query.answered == 1
        assert query.edited >= 1
        assert "گزارش" in query.edited_text

    def test_main_menu_routing(self, user_with_habits):
        uid = user_with_habits
        query = FakeQuery("main_menu")
        asyncio.run(habitflow.callback_router(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))
        assert query.answered == 1
        assert query.edited >= 1
        assert "منوی اصلی" in query.edited_text

    def test_habit_routing(self, user_with_habits):
        uid = user_with_habits
        query = FakeQuery("habit:h1")
        asyncio.run(habitflow.callback_router(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))
        assert habitflow.is_habit_completed(uid, "h1")
        assert query.answered == 1

    def test_submit_routing(self, two_admin_destinations, isolated_data):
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

    def test_unknown_callback(self, user_with_habits):
        """Unknown callback_data is answered but not edited."""
        uid = user_with_habits
        query = FakeQuery("unknown_button")
        asyncio.run(habitflow.callback_router(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))
        assert query.answered == 1
        assert query.edited == 0


# ===========================================================================
# E. CALLBACK LIFECYCLE INTEGRITY
# ===========================================================================

class TestCallbackLifecycle:
    """Ensure exactly one answer per callback across all paths."""

    def test_callback_router_habit_single_answer(self, user_with_habits):
        uid = user_with_habits
        query = FakeQuery("habit:h1")
        asyncio.run(habitflow.callback_router(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))
        assert query.answered == 1

    def test_callback_router_today_single_answer(self, user_with_habits):
        uid = user_with_habits
        query = FakeQuery("today")
        asyncio.run(habitflow.callback_router(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))
        assert query.answered == 1

    def test_callback_router_checklist_single_answer(self, user_with_habits):
        uid = user_with_habits
        query = FakeQuery("show_checklist")
        asyncio.run(habitflow.callback_router(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))
        assert query.answered == 1

    def test_callback_router_main_menu_single_answer(self, user_with_habits):
        uid = user_with_habits
        query = FakeQuery("main_menu")
        asyncio.run(habitflow.callback_router(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))
        assert query.answered == 1

    def test_callback_router_report_single_answer(self, user_with_habits):
        uid = user_with_habits
        query = FakeQuery("daily_report")
        asyncio.run(habitflow.callback_router(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))
        assert query.answered == 1

    def test_callback_router_submit_single_answer(
        self, two_admin_destinations, isolated_data,
    ):
        uid = 777
        habitflow.get_user(uid)
        habitflow.get_today(uid)

        bot = RecordingBot()
        query = FakeQuery("submit_report")
        asyncio.run(habitflow.callback_router(
            FakeUpdate(query, FakeUser(uid)), FakeContext(FakeApp(bot)),
        ))
        assert query.answered == 1

    def test_callback_router_unknown_single_answer(self, user_with_habits):
        uid = user_with_habits
        query = FakeQuery("unknown")
        asyncio.run(habitflow.callback_router(
            FakeUpdate(query, FakeUser(uid)), FakeContext(),
        ))
        assert query.answered == 1

    def test_safe_edit_or_reply_does_not_answer(self, user_with_habits):
        """safe_edit_or_reply must NOT call query.answer()."""
        uid = user_with_habits
        query = FakeQuery("anything")
        update = FakeUpdate(query, FakeUser(uid))
        asyncio.run(habitflow.safe_edit_or_reply(update, "test text"))
        # safe_edit_or_reply no longer answers callbacks
        assert query.answered == 0
        # But it should still edit the message
        assert query.edited >= 1


# ===========================================================================
# F. RENDER LAYER (current architecture)
# ===========================================================================

class TestRenderFunctions:
    """Verify the CURRENT render path: keyboard builders + show_* renderers.

    NOTE: an earlier refactor exposed pure ``build_*_content(user)`` helpers;
    that architecture was reverted. Today's bot renders via ``show_today`` /
    ``show_checklist`` / ``show_historical_day`` (through
    ``safe_edit_or_reply``) plus the pure keyboard builders
    (``habits_keyboard`` / ``checklist_keyboard`` / ``report_keyboard``).
    These tests assert the USER-VISIBLE output of that real path.
    """

    def test_habits_keyboard_renders_unchecked_state(self, user_with_habits):
        uid = user_with_habits
        keyboard = habitflow.habits_keyboard(uid)
        assert isinstance(keyboard, InlineKeyboardMarkup)
        buttons = _habit_button_texts(keyboard)
        assert len(buttons) == 2
        assert any("⭕" in t and "Workout" in t for t in buttons)
        assert any("⭕" in t and "Study" in t for t in buttons)

    def test_habits_keyboard_renders_completed_state(self, user_with_habits):
        uid = user_with_habits
        habitflow.toggle_habit(uid, "h1")
        keyboard = habitflow.habits_keyboard(uid)
        buttons = _habit_button_texts(keyboard)
        assert any("✅" in t and "Workout" in t for t in buttons)
        assert any("⭕" in t and "Study" in t for t in buttons)

    def test_checklist_keyboard_renders_toggle_state(self, user_with_habits):
        uid = user_with_habits
        habitflow.get_today(uid)["checklist"].append(
            {"id": "c1", "text": "Task", "done": False}
        )
        keyboard = habitflow.checklist_keyboard(uid)
        texts = _button_texts(keyboard)
        assert any("⭕" in t and "Task" in t for t in texts)
        # Toggling flips the rendered icon — same source of truth as the bot.
        assert habitflow.toggle_checklist_item(uid, "c1") is True
        keyboard = habitflow.checklist_keyboard(uid)
        texts = _button_texts(keyboard)
        assert any("✅" in t and "Task" in t for t in texts)

    def test_report_keyboard_has_submit_and_navigation(self, user_with_habits):
        uid = user_with_habits
        texts = _button_texts(habitflow.report_keyboard())
        assert any("ثبت نهایی" in t for t in texts)
        assert any("منوی اصلی" in t for t in texts)
        assert any("بازگشت" in t for t in texts)

    def test_show_historical_day_invalid_date_is_silent(self, user_with_habits):
        uid = user_with_habits
        query = FakeQuery("history:not-a-date")
        update = FakeUpdate(query, FakeUser(uid))
        asyncio.run(habitflow.show_historical_day(
            update, FakeContext(), "not-a-date",
        ))
        # Invalid date: no edit, no crash, no stray answer.
        assert query.edited == 0
        assert query.answered == 0

    def test_show_historical_day_future_date_is_silent(self, user_with_habits):
        uid = user_with_habits
        query = FakeQuery("history:2099-01-01")
        update = FakeUpdate(query, FakeUser(uid))
        asyncio.run(habitflow.show_historical_day(
            update, FakeContext(), "2099-01-01",
        ))
        assert query.edited == 0
        assert query.answered == 0


# ===========================================================================
# G. MERGED-ACCOUNT INTEGRITY (root-cause regression)
# ===========================================================================
#
# ROOT CAUSE of the "An unknown error occurred" bug: ``get_user`` used to
# return merged tombstones verbatim. A tombstone has no "habits"/"days"
# keys, so ``find_habit`` raised KeyError and the callback died BEFORE
# ``query.answer()`` — Telegram then shows its generic client-side error and
# the toggle never persists. Worse, bot writes landed on the tombstone while
# the web app read the canonical account (split state).
#
# These tests pin the user-visible lifecycle for a MERGED account:
# click habit button → answered exactly once → canonical account updated →
# button renders the new state → toggle again reverses it.

class TestMergedAccountCallbackLifecycle:
    def _merged_user(self, isolated_data):
        """Telegram user 777 whose account was merged into an email account."""
        canonical = {
            "display_name": "Web Account",
            "habits": [
                {"id": "h1", "name": "Workout", "active": True},
                {"id": "h2", "name": "Study", "active": True},
            ],
            "days": {},
            "streaks": {},
        }
        isolated_data["users"]["email:me@example.com"] = canonical
        isolated_data["users"]["777"] = {
            "display_name": "TG",
            "merged_into": "email:me@example.com",
            "merged_at": "2026-08-30T00:00:00",
        }
        return canonical

    def test_habit_toggle_writes_canonical_account(self, isolated_data):
        canonical = self._merged_user(isolated_data)
        query = FakeQuery("habit:h1")
        update = FakeUpdate(query, FakeUser(777))
        asyncio.run(habitflow.callback_router(update, FakeContext()))

        assert query.answered == 1          # exactly one answer
        assert query.edited == 1            # message actually updated
        # Button flipped to checked, rendered from the CANONICAL account.
        texts = _habit_button_texts(query.edited_markup)
        assert any("✅" in t and "Workout" in t for t in texts)
        # State persisted on the canonical record — same source of truth as
        # the web/Mini App.
        today = canonical["days"][habitflow.today_key()]
        assert "h1" in today["completed_habits"]
        # No junk written back into the tombstone.
        assert "days" not in isolated_data["users"]["777"]

    def test_habit_toggle_reverses(self, isolated_data):
        canonical = self._merged_user(isolated_data)
        for expected_icon in ("✅", "⭕"):
            query = FakeQuery("habit:h1")
            update = FakeUpdate(query, FakeUser(777))
            asyncio.run(habitflow.callback_router(update, FakeContext()))
            texts = _habit_button_texts(query.edited_markup)
            assert any(expected_icon in t and "Workout" in t for t in texts)

    def test_today_view_works_for_merged_account(self, isolated_data):
        self._merged_user(isolated_data)
        query = FakeQuery("today")
        update = FakeUpdate(query, FakeUser(777))
        asyncio.run(habitflow.callback_router(update, FakeContext()))
        assert query.answered == 1
        assert query.edited == 1
        assert "امروز" in query.edited_text
        assert query.edited_markup is not None

    def test_day_record_created_on_canonical_not_tombstone(self, isolated_data):
        canonical = self._merged_user(isolated_data)
        habitflow.get_today(777)  # previously crashed with KeyError
        assert habitflow.today_key() in canonical["days"]
        assert "days" not in isolated_data["users"]["777"]
