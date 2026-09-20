"""End-to-end callback lifecycle tests for the Telegram robot panel.

These tests drive the REAL ``callback_router`` dispatcher (not the helpers in
isolation) through a faithful fake Telegram layer that records the EXACT order
of Telegram API calls on a single shared recorder:

    query.answer()            -> "answer"
    query.edit_message_text() -> "edit"
    bot.send_message()        -> ("send", chat_id)

The contract enforced here is what the production UI depends on:

    HABIT / CHECKLIST / NAV:
        answer
        edit
        (never a second answer, never a new message)

    SUBMIT:
        answer
        send (admin 1)
        send (admin 2)
        edit
        (exactly ONE answer, never a duplicate report)

If a future change hides a second query.answer() inside a helper, or rebuilds
the keyboard in a way that produces more than one Mini-App button, these tests
fail loudly instead of silently passing.
"""
from __future__ import annotations

import asyncio

import pytest

import backend.main as habitflow


# ---------------------------------------------------------------------------
# Faithful fake Telegram layer with a SHARED call-order recorder
# ---------------------------------------------------------------------------


class CallRecorder:
    def __init__(self) -> None:
        self.calls: list = []  # "answer" | "edit" | ("send", chat_id)

    def count_answer(self) -> int:
        return self.calls.count("answer")


class TQuery:
    def __init__(self, data: str, rec: CallRecorder) -> None:
        self.data = data
        self._rec = rec
        self.answered = 0
        self.edited = 0
        self.edited_text = ""
        self.edited_markup = None

    async def answer(self, *a, **k):
        self.answered += 1
        self._rec.calls.append("answer")

    async def edit_message_text(self, text="", reply_markup=None, *a, **k):
        self.edited += 1
        self.edited_text = text
        self.edited_markup = reply_markup
        self._rec.calls.append("edit")


class TBot:
    def __init__(self, rec: CallRecorder, fail_chat: str | None = None) -> None:
        self._rec = rec
        self.fail_chat = fail_chat

    async def send_message(self, chat_id, text=None, parse_mode=None, **k):
        cid = str(chat_id)
        self._rec.calls.append(("send", cid))
        if self.fail_chat is not None and cid == str(self.fail_chat):
            raise RuntimeError("simulated telegram delivery failure")


class TApp:
    def __init__(self, bot: TBot) -> None:
        self.bot = bot


class TUser:
    def __init__(self, uid: int = 777, name: str = "Tester") -> None:
        self.id = uid
        self.full_name = name
        self.first_name = name.split()[0]


class TUpdate:
    def __init__(self, query: TQuery, user: TUser) -> None:
        self.callback_query = query
        self.effective_user = user
        self.effective_message = None
        self.effective_chat = None


class TContext:
    def __init__(self, app: TApp) -> None:
        self.application = app


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture()
def fresh_data(monkeypatch):
    saved = habitflow.data
    habitflow.data = habitflow.empty_data()
    # Prevent any real disk writes during the test.
    monkeypatch.setattr(habitflow, "save_data", lambda *a, **k: None)
    yield habitflow.data
    habitflow.data = saved


@pytest.fixture()
def two_admin_destinations(monkeypatch):
    for var in (
        "SUPER_ADMIN_IDS", "ADMIN_IDS", "ADMIN_ID", "ADMIN_CHAT_ID",
        "ADMIN_REPORT_CHAT_ID", "ADMIN_REPORT_DESTINATIONS",
    ):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("ADMIN_REPORT_DESTINATIONS", "111,222")


def _seed_user(uid: int, with_checklist: bool = False):
    user = habitflow.get_user(uid)
    user["habits"] = [
        {"id": "1", "name": "ورزش", "active": True},
        {"id": "2", "name": "مطالعه", "active": True},
    ]
    day = habitflow.get_today(uid)
    if with_checklist:
        day["checklist"] = [{"id": "1", "text": "آب خوردن", "done": False}]
    return uid


def _dashboard_button_count(markup) -> int:
    if markup is None:
        return 0
    base = habitflow.WEBAPP_URL
    return sum(
        1
        for row in markup.inline_keyboard
        for btn in row
        if getattr(btn, "web_app", None) is not None
        and getattr(btn.web_app, "url", "").rstrip("/") == base.rstrip("/")
    )


def _button_texts(markup) -> list[str]:
    if markup is None:
        return []
    return [btn.text for row in markup.inline_keyboard for btn in row]


# ---------------------------------------------------------------------------
# A. HABIT TOGGLE via the REAL router
# ---------------------------------------------------------------------------


class TestHabitToggleViaRouter:
    def test_off_to_on(self, fresh_data):
        uid = _seed_user(777)
        rec = CallRecorder()
        q = TQuery("habit:1", rec)
        asyncio.run(habitflow.callback_router(
            TUpdate(q, TUser(uid)), TContext(TApp(TBot(rec))),
        ))

        # Exactly one acknowledgement, and it precedes the edit.
        assert rec.count_answer() == 1
        assert rec.calls[0] == "answer"
        assert rec.calls[1] == "edit"

        # State actually flipped in the data store.
        assert habitflow.is_habit_completed(uid, "1") is True

        # The SAME message keyboard now shows ✅ for this habit.
        assert any("✅" in t and "ورزش" in t for t in _button_texts(q.edited_markup))

    def test_on_to_off(self, fresh_data):
        uid = _seed_user(777)
        # first click: off -> on
        q1 = TQuery("habit:1", CallRecorder())
        asyncio.run(habitflow.callback_router(
            TUpdate(q1, TUser(uid)), TContext(TApp(TBot(q1._rec))),
        ))
        assert habitflow.is_habit_completed(uid, "1") is True

        # second click: on -> off
        rec = CallRecorder()
        q2 = TQuery("habit:1", rec)
        asyncio.run(habitflow.callback_router(
            TUpdate(q2, TUser(uid)), TContext(TApp(TBot(rec))),
        ))
        assert habitflow.is_habit_completed(uid, "1") is False
        assert rec.count_answer() == 1
        assert rec.calls == ["answer", "edit"]
        assert any("⭕" in t and "ورزش" in t for t in _button_texts(q2.edited_markup))

    def test_no_new_message_sent(self, fresh_data):
        uid = _seed_user(777)
        rec = CallRecorder()
        q = TQuery("habit:1", rec)
        asyncio.run(habitflow.callback_router(
            TUpdate(q, TUser(uid)), TContext(TApp(TBot(rec))),
        ))
        # router must only answer + edit; it must never call bot.send_message.
        assert rec.calls == ["answer", "edit"]


# ---------------------------------------------------------------------------
# B. CHECKLIST TOGGLE via the REAL router
# ---------------------------------------------------------------------------


class TestChecklistToggleViaRouter:
    def test_off_to_on(self, fresh_data):
        uid = _seed_user(777, with_checklist=True)
        rec = CallRecorder()
        q = TQuery("check:1", rec)
        asyncio.run(habitflow.callback_router(
            TUpdate(q, TUser(uid)), TContext(TApp(TBot(rec))),
        ))
        assert rec.count_answer() == 1
        assert rec.calls == ["answer", "edit"]

        day = habitflow.get_today(uid)
        item = next(i for i in day["checklist"] if str(i["id"]) == "1")
        assert item["done"] is True
        assert any("✅" in t and "آب خوردن" in t for t in _button_texts(q.edited_markup))

    def test_on_to_off(self, fresh_data):
        uid = _seed_user(777, with_checklist=True)
        day = habitflow.get_today(uid)
        day["checklist"][0]["done"] = True

        rec = CallRecorder()
        q = TQuery("check:1", rec)
        asyncio.run(habitflow.callback_router(
            TUpdate(q, TUser(uid)), TContext(TApp(TBot(rec))),
        ))
        assert rec.count_answer() == 1
        assert rec.calls == ["answer", "edit"]
        assert day["checklist"][0]["done"] is False
        assert any("⭕" in t and "آب خوردن" in t for t in _button_texts(q.edited_markup))


# ---------------------------------------------------------------------------
# C. FINAL SUBMISSION via the REAL router
# ---------------------------------------------------------------------------


class TestSubmitViaRouter:
    def test_delivered_to_both_admins(self, two_admin_destinations, fresh_data):
        uid = _seed_user(777)
        rec = CallRecorder()
        q = TQuery("submit_report", rec)
        asyncio.run(habitflow.callback_router(
            TUpdate(q, TUser(uid)), TContext(TApp(TBot(rec))),
        ))

        # Exactly ONE acknowledgement.
        assert rec.count_answer() == 1
        assert rec.calls[0] == "answer"

        # Delivered to primary admin + both configured destinations.
        sends = [c for c in rec.calls if isinstance(c, tuple) and c[0] == "send"]
        assert {cid for _, cid in sends} == {"7151518943", "111", "222"}

        # The original message is edited last.
        assert rec.calls[-1] == "edit"

        # Report persisted + marked submitted.
        day = habitflow.get_today(uid)
        assert day["submitted"] is True
        reports = [
            r for r in fresh_data["admin_report_queue"]
            if r.get("kind") == "user_submission"
        ]
        assert len(reports) == 1
        assert reports[0]["destinations"]["7151518943"]["status"] == "sent"

    def test_idempotent_second_submit(self, two_admin_destinations, fresh_data):
        uid = _seed_user(777)
        # First submission
        rec1 = CallRecorder()
        q1 = TQuery("submit_report", rec1)
        asyncio.run(habitflow.callback_router(
            TUpdate(q1, TUser(uid)), TContext(TApp(TBot(rec1))),
        ))
        first_sends = [c for c in rec1.calls if isinstance(c, tuple)]

        # Second submission (must NOT create a duplicate report / re-deliver)
        rec2 = CallRecorder()
        q2 = TQuery("submit_report", rec2)
        asyncio.run(habitflow.callback_router(
            TUpdate(q2, TUser(uid)), TContext(TApp(TBot(rec2))),
        ))
        second_sends = [c for c in rec2.calls if isinstance(c, tuple)]

        assert rec2.count_answer() == 1
        assert second_sends == []  # no re-delivery on re-submit
        assert rec2.calls == ["answer", "edit"]

        reports = [
            r for r in fresh_data["admin_report_queue"]
            if r.get("kind") == "user_submission"
        ]
        assert len(reports) == 1

    def test_partial_delivery_failure_does_not_crash(
        self, two_admin_destinations, fresh_data,
    ):
        uid = _seed_user(777)
        # Admin "111" delivery always fails; others succeed.
        rec = CallRecorder()
        q = TQuery("submit_report", rec)
        asyncio.run(habitflow.callback_router(
            TUpdate(q, TUser(uid)), TContext(TApp(TBot(rec, fail_chat="111"))),
        ))

        # Handler still acknowledges exactly once and edits the message.
        assert rec.count_answer() == 1
        assert rec.calls[-1] == "edit"

        # today marked submitted despite one failure.
        assert habitflow.get_today(uid)["submitted"] is True

        # Per-destination state recorded: 111 failed, others sent.
        report = fresh_data["admin_report_queue"][-1]
        assert report["destinations"]["111"]["status"] in ("failed", "exhausted")
        assert report["destinations"]["7151518943"]["status"] == "sent"
        assert report["destinations"]["222"]["status"] == "sent"


# ---------------------------------------------------------------------------
# D. MAIN MENU — exactly ONE dashboard (home) web_app button; deep-links allowed
# ---------------------------------------------------------------------------


class TestMainMenuWebsiteButton:
    def test_main_menu_keyboard_has_single_dashboard_button(self, fresh_data):
        kb = habitflow.main_menu_keyboard()
        assert _dashboard_button_count(kb) == 1

    def test_router_main_menu_edits_with_single_dashboard_button(self, fresh_data):
        uid = _seed_user(777)
        rec = CallRecorder()
        q = TQuery("main_menu", rec)
        asyncio.run(habitflow.callback_router(
            TUpdate(q, TUser(uid)), TContext(TApp(TBot(rec))),
        ))
        assert rec.count_answer() == 1
        assert rec.calls == ["answer", "edit"]
        assert _dashboard_button_count(q.edited_markup) == 1


# ---------------------------------------------------------------------------
# E. ROUTER DISPATCH MAP
# ---------------------------------------------------------------------------


class TestRouterDispatch:
    def test_habit_routes_to_habit_handler(self, fresh_data):
        uid = _seed_user(777)
        rec = CallRecorder()
        q = TQuery("habit:2", rec)
        asyncio.run(habitflow.callback_router(
            TUpdate(q, TUser(uid)), TContext(TApp(TBot(rec))),
        ))
        assert habitflow.is_habit_completed(uid, "2") is True
        assert rec.calls == ["answer", "edit"]

    def test_check_routes_to_checklist_handler(self, fresh_data):
        uid = _seed_user(777, with_checklist=True)
        rec = CallRecorder()
        q = TQuery("check:1", rec)
        asyncio.run(habitflow.callback_router(
            TUpdate(q, TUser(uid)), TContext(TApp(TBot(rec))),
        ))
        assert habitflow.get_today(uid)["checklist"][0]["done"] is True
        assert rec.calls == ["answer", "edit"]

    def test_submit_routes_to_submit_handler(self, two_admin_destinations, fresh_data):
        uid = _seed_user(777)
        rec = CallRecorder()
        q = TQuery("submit_report", rec)
        asyncio.run(habitflow.callback_router(
            TUpdate(q, TUser(uid)), TContext(TApp(TBot(rec))),
        ))
        assert fresh_data["admin_report_queue"]  # a report was created
        assert rec.calls[0] == "answer"

    def test_today_and_checklist_nav(self, fresh_data):
        uid = _seed_user(777, with_checklist=True)
        for data in ("today", "show_checklist", "main_menu"):
            rec = CallRecorder()
            q = TQuery(data, rec)
            asyncio.run(habitflow.callback_router(
                TUpdate(q, TUser(uid)), TContext(TApp(TBot(rec))),
            ))
            assert rec.count_answer() == 1
            assert rec.calls == ["answer", "edit"]
