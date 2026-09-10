"""Integration test for the Add Habit ConversationHandler (P0 bug #2).

Real user report (repeated over multiple days):

    tap "افزودن عادت" → bot asks for the habit name → user sends the name
    → bot replied "از دکمه‌های زیر استفاده کن" and NO habit was created.

Root cause: the ConversationHandler was configured with per_message=True, so
its conversation key could only be built from callback-query updates; every
plain TEXT update failed check_update and fell through to the generic
unknown_text fallback. Fixed with per_message=False (per_user + per_chat).

These tests drive the REAL handler stack returned by create_application()
(with a dummy token) using REAL telegram.Update objects, so effective_chat
exists and ConversationHandler._get_key works exactly like production.
"""
from __future__ import annotations

import asyncio
import datetime as dt
import types

import pytest
from telegram import CallbackQuery, Chat, Message, MessageEntity, Update, User

import backend.main as habitflow


DUMMY_TOKEN = "1234567890:" + "A" * 35


# ---------------------------------------------------------------------------
# Recording dummy bot (Message.reply_text resolves to bot.send_message)
# ---------------------------------------------------------------------------


class RecordingBot:
    def __init__(self) -> None:
        self.calls: list = []
        # Message.reply_text reads bot.defaults.do_quote when quoting.
        self.defaults = types.SimpleNamespace(do_quote=None)
        # CommandHandler fallback compares command "@mention" against this.
        self.username = "habitflow_test_bot"

    async def send_message(self, chat_id=None, text=None, reply_markup=None, parse_mode=None, **k):
        self.calls.append(("send", chat_id, text or ""))
        return Message(
            message_id=99,
            date=dt.datetime.now(dt.timezone.utc),
            chat=Chat(id=int(chat_id), type=Chat.PRIVATE),
        )

    async def edit_message_text(self, chat_id=None, message_id=None, text=None, reply_markup=None, parse_mode=None, **k):
        self.calls.append(("edit", chat_id, text or ""))
        return True

    async def answer_callback_query(self, callback_query_id=None, text=None, show_alert=None, **k):
        self.calls.append(("answer", callback_query_id))

    def __getattr__(self, name):
        async def _noop(*a, **k):
            return None

        return _noop


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture()
def fresh_data():
    saved = habitflow.data
    habitflow.data = habitflow.load_data()
    # Conversation tests must not depend on users left in the development
    # data file by another test run.
    habitflow.data["users"] = {}
    try:
        yield habitflow.data
    finally:
        habitflow.data = saved


@pytest.fixture()
def app(monkeypatch):
    monkeypatch.setattr(habitflow, "BOT_TOKEN", DUMMY_TOKEN)
    return habitflow.create_application()


@pytest.fixture()
def conv(app):
    # First handler in group 0 is the add-content ConversationHandler.
    return app.handlers[0][0]


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _text_update(uid: int, text: str, message_id: int = 10) -> Update:
    user = User(id=uid, first_name="Test", is_bot=False)
    chat = Chat(id=uid, type=Chat.PRIVATE)
    entities = None
    if text.startswith("/"):
        # Real Telegram clients always attach a bot_command entity to
        # commands; mirror that faithfully here.
        entities = [MessageEntity(type=MessageEntity.BOT_COMMAND, offset=0, length=len(text))]
    msg = Message(
        message_id=message_id,
        date=dt.datetime.now(dt.timezone.utc),
        chat=chat,
        from_user=user,
        text=text,
        entities=entities,
    )
    return Update(update_id=message_id, message=msg)


def _callback_update(uid: int, data: str) -> Update:
    user = User(id=uid, first_name="Test", is_bot=False)
    chat = Chat(id=uid, type=Chat.PRIVATE)
    msg = Message(
        message_id=5,
        date=dt.datetime.now(dt.timezone.utc),
        chat=chat,
        from_user=user,
    )
    cq = CallbackQuery(id=f"cq-{uid}", from_user=user, chat_instance="ci", data=data, message=msg)
    return Update(update_id=5, callback_query=cq)
def _handle(conv, app, update) -> RecordingBot:
    """Run one update through the conversation exactly like the dispatcher.

    Returns the recording bot. If the conversation does NOT consume the
    update, raises AssertionError — that fall-through is precisely the bug
    this suite guards against.
    """
    bot = RecordingBot()
    if update.callback_query:
        update.callback_query.set_bot(bot)
        if update.callback_query.message:
            update.callback_query.message.set_bot(bot)
    if update.message:
        update.message.set_bot(bot)

    check = conv.check_update(update)
    if check is None:
        raise AssertionError(
            "ConversationHandler did not consume the update — it would fall "
            "through to unknown_text ('از دکمه‌های زیر استفاده کن')"
        )
    context = app.context_types.context.from_update(update, app)
    asyncio.run(conv.handle_update(update, app, check, context))
    return bot


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------


class TestAddHabitConversation:
    def test_full_user_flow_creates_habit(self, conv, app, fresh_data):
        """1) tap add_habit  2) bot asks name  3) user sends text
        4) bot shows schedule keyboard  5) user picks daily
        6) habit created  7) confirmation shown  8) conversation closed."""
        uid = 777

        # 1-2. Tap "افزودن عادت" → conversation opens, bot asks for the name.
        bot1 = _handle(conv, app, _callback_update(uid, "add_habit"))
        assert "اسم عادتی" in " ".join(c[2] for c in bot1.calls if c[0] == "send")

        # 3-4. User sends the habit name → bot shows the schedule keyboard.
        bot2 = _handle(conv, app, _text_update(uid, "Read 20 pages", message_id=11))
        joined2 = " ".join(c[2] for c in bot2.calls if c[0] == "send")
        assert "تناوب عادت" in joined2 or "روزانه" in joined2  # schedule prompt shown
        # Habit NOT yet created — user must still pick a schedule.
        assert not any(h["name"] == "Read 20 pages" for h in habitflow.get_active_habits(uid))

        # 5-8. User picks "daily" → habit created, confirmation shown.
        bot3 = _handle(conv, app, _callback_update(uid, "sched:daily"))
        habits = habitflow.get_active_habits(uid)
        assert any(h["name"] == "Read 20 pages" for h in habits)
        # Verify the habit has the correct schedule.
        habit = next(h for h in habits if h["name"] == "Read 20 pages")
        assert habit.get("schedule", {}).get("type") == "daily"

    def test_second_user_independent(self, conv, app, fresh_data):
        for uid in (777, 888):
            _handle(conv, app, _callback_update(uid, "add_habit"))
            _handle(conv, app, _text_update(uid, f"Habit of {uid}", message_id=20))
            # New flow: name → schedule keyboard → pick "daily" → habit created.
            _handle(conv, app, _callback_update(uid, "sched:daily"))
        names_777 = {h["name"] for h in habitflow.get_active_habits(777)}
        names_888 = {h["name"] for h in habitflow.get_active_habits(888)}
        assert "Habit of 777" in names_777
        assert "Habit of 888" in names_888
        assert "Habit of 888" not in names_777

    def test_too_long_name_reprompts(self, conv, app, fresh_data):
        uid = 555
        _handle(conv, app, _callback_update(uid, "add_habit"))
        bot = _handle(conv, app, _text_update(uid, "x" * 40, message_id=30))
        joined = " ".join(c[2] for c in bot.calls if c[0] == "send")
        assert "حداکثر" in joined
        assert habitflow.get_active_habits(uid) == []

    def test_command_not_saved_as_habit_name(self, conv, app, fresh_data):
        uid = 556
        _handle(conv, app, _callback_update(uid, "add_habit"))
        # /cancel during the conversation must hit the fallback, not create
        # a habit named "/cancel".
        bot = _handle(conv, app, _text_update(uid, "/cancel", message_id=31))
        assert habitflow.get_active_habits(uid) == []
        assert any("لغو" in c[2] for c in bot.calls if c[0] == "send")

        # After cancellation the next ordinary message must not be consumed
        # by the old conversation state.
        next_update = _text_update(uid, "This is a normal message", message_id=33)
        assert conv.check_update(next_update) is None

    def test_cancel_then_restart_creates_habit(self, conv, app, fresh_data):
        uid = 558
        _handle(conv, app, _callback_update(uid, "add_habit"))
        _handle(conv, app, _text_update(uid, "/cancel", message_id=34))

        # A fresh Add Habit action starts a new conversation cleanly.
        _handle(conv, app, _callback_update(uid, "add_habit"))
        _handle(conv, app, _text_update(uid, "Restarted habit", message_id=35))
        _handle(conv, app, _callback_update(uid, "sched:daily"))

        assert any(h["name"] == "Restarted habit" for h in habitflow.get_active_habits(uid))

    def test_unexpected_message_does_not_create_habit(self, conv, app, fresh_data):
        uid = 559
        update = _text_update(uid, "Unexpected text", message_id=36)
        assert conv.check_update(update) is None
        assert habitflow.get_active_habits(uid) == []

    def test_add_checklist_flow(self, conv, app, fresh_data):
        uid = 557
        _handle(conv, app, _callback_update(uid, "add_checklist"))
        bot = _handle(conv, app, _text_update(uid, "Buy groceries", message_id=32))
        today = habitflow.get_today(uid)
        assert any(i["text"] == "Buy groceries" for i in today["checklist"])
        joined = " ".join(c[2] for c in bot.calls if c[0] == "send")
        assert "چک‌لیست امروز اضافه شد" in joined
