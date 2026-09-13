"""Daily finalization + 02:00 day boundary + checklist archive workflow.

Covers the five required scenarios:
  1. Before 19:00 -> report only, checklist untouched.
  2. After 19:00 + archive -> checklist archived, tomorrow primed.
  3. After 19:00 + keep -> checklist remains.
  4. 02:00 boundary -> day rolls correctly.
  5. Habits and streaks are never affected by finalization.
"""
from __future__ import annotations

import datetime as real_dt
from datetime import timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

import backend.main as habitflow
from backend.main import (
    effective_day_date,
    add_daily_checklist_item,
    finalize_user_day,
    toggle_habit,
    habit_streaks,
)

TEST_BOT_TOKEN = "7000000001:TESTTOKEN-fake-for-tests-only"
TZ = ZoneInfo("Asia/Tehran")
FIXED_DAY = "2026-08-29"


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("DEBUG", "true")
    monkeypatch.setenv("BOT_TOKEN", TEST_BOT_TOKEN)
    monkeypatch.setenv("SUPER_ADMIN_IDS", "42")
    monkeypatch.setenv("USER_TIMEZONE", "Asia/Tehran")
    return TestClient(__import__("backend.api", fromlist=["app"]).app)


@pytest.fixture()
def authed(client, monkeypatch):
    habitflow.data["users"] = {}
    habitflow.data.get("sessions", {}).clear()
    # Pin the system "day" so checklist items and finalization agree.
    monkeypatch.setattr(habitflow, "today_key", lambda: FIXED_DAY)
    resp = client.post("/api/auth/register", json={
        "email": "finalize@example.com", "password": "strongpass123",
        "display_name": "Finalize"})
    assert resp.status_code == 200
    return client


def _dt(y, m, d, hh, mm):
    return real_dt.datetime(y, m, d, hh, mm, tzinfo=TZ)


def test_before_1900_report_only(authed):
    uid = 1
    habitflow.add_habit(uid, "Workout", {"type": "daily"})
    add_daily_checklist_item(uid, "Plan the week")

    outcome = finalize_user_day(uid, action="archive", now=_dt(2026, 8, 29, 18, 0))
    assert outcome["submitted"] is True
    assert outcome["show_checklist_finalization"] is False
    assert outcome["archived"] is False
    day = habitflow.get_day(uid)
    assert len(day["checklist"]) == 1
    assert day["checklist"][0]["text"] == "Plan the week"


def test_after_1900_archive(authed):
    uid = 1
    add_daily_checklist_item(uid, "Task A")
    add_daily_checklist_item(uid, "Task B")
    habitflow.get_today(uid)["checklist"][0]["done"] = True

    outcome = finalize_user_day(uid, action="archive", now=_dt(2026, 8, 29, 21, 0))
    assert outcome["show_checklist_finalization"] is True
    assert outcome["archived"] is True
    assert outcome["archived_entry"]["date"] == "2026-08-29"
    assert outcome["archived_entry"]["completed_items"] == ["Task A"]
    assert outcome["archived_entry"]["unfinished_items"] == ["Task B"]

    assert habitflow.get_day(uid)["checklist"] == []
    tomorrow = (real_dt.date(2026, 8, 29) + timedelta(days=1)).isoformat()
    assert tomorrow in habitflow.get_user(uid)["days"]
    assert habitflow.get_user(uid)["checklist_archive"][0]["date"] == "2026-08-29"


def test_after_1900_keep(authed):
    uid = 1
    add_daily_checklist_item(uid, "Keep me")

    outcome = finalize_user_day(uid, action="keep", now=_dt(2026, 8, 29, 20, 30))
    assert outcome["archived"] is False
    assert len(habitflow.get_day(uid)["checklist"]) == 1
    assert habitflow.get_day(uid)["checklist"][0]["text"] == "Keep me"
    assert habitflow.get_user(uid).get("checklist_archive", []) == []


def test_day_boundary_at_0200():
    before = _dt(2026, 8, 29, 1, 59)
    assert effective_day_date(before).isoformat() == "2026-08-28"
    after = _dt(2026, 8, 29, 2, 0)
    assert effective_day_date(after).isoformat() == "2026-08-29"
    after1 = _dt(2026, 8, 29, 2, 1)
    assert effective_day_date(after1).isoformat() == "2026-08-29"


def test_timezone_boundary_does_not_roll_day_at_midnight():
    """The working day remains the previous day until 02:00 local time."""
    late_evening = _dt(2026, 8, 28, 23, 59)
    after_midnight = _dt(2026, 8, 29, 0, 30)
    assert effective_day_date(late_evening).isoformat() == "2026-08-28"
    assert effective_day_date(after_midnight).isoformat() == "2026-08-28"


def test_missed_day_is_not_marked_submitted_or_completed(authed):
    uid = 1
    habit = habitflow.add_habit(uid, "Read", {"type": "daily"})
    habit_id = str(habit["id"])
    habitflow.get_day(uid, "2026-08-28")

    # Opening the next working day must not retroactively submit the missed day.
    current = habitflow.get_day(uid, "2026-08-29")
    assert current["submitted"] is False
    assert habitflow.get_day(uid, "2026-08-28")["submitted"] is False
    assert habitflow.habit_streaks(uid, habit_id)["current"] == 0


def test_finalizing_after_report_is_idempotent(authed):
    uid = 1
    add_daily_checklist_item(uid, "Write report")
    now = _dt(2026, 8, 29, 21, 0)

    first = finalize_user_day(uid, action="keep", now=now)
    second = finalize_user_day(uid, action="keep", now=now)

    assert first["submitted"] is True
    assert second["submitted"] is True
    assert habitflow.get_day(uid, "2026-08-29")["submitted"] is True
    assert habitflow.get_user(uid).get("checklist_archive", []) == []


def test_habits_and_streaks_unaffected(authed):
    uid = 1
    habit = habitflow.add_habit(uid, "Meditate", {"type": "daily"})
    habit_id = str(habit["id"])
    toggle_habit(uid, habit_id)
    before_streak = habit_streaks(uid, habit_id)

    add_daily_checklist_item(uid, "Note")
    finalize_user_day(uid, action="archive", now=_dt(2026, 8, 29, 22, 0))

    after_streak = habit_streaks(uid, habit_id)
    assert after_streak["current"] >= before_streak["current"]
    habits = habitflow.get_user(uid)["habits"]
    assert any(str(h["id"]) == habit_id for h in habits)
    assert len(habits) == 1
