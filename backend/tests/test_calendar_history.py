"""Calendar history day indicators (Section 9.13)."""
from __future__ import annotations

from fastapi.testclient import TestClient

from backend.api import SESSION_COOKIE, _create_browser_session, app
from backend import main as habitflow


def _client(uid: str) -> TestClient:
    habitflow.data.setdefault("users", {}).setdefault(uid, {
        "display_name": uid, "habits": [], "days": {}, "focus_sessions": [],
    })
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, _create_browser_session(uid))
    return client


def test_calendar_rows_carry_focus_checklist_and_calorie_indicators():
    uid = "cal-indicators"
    client = _client(uid)
    # Use a stable past day so month boundaries never interfere.
    day_key = "2026-06-15"
    user = habitflow.get_user(uid)
    user["days"][day_key] = {
        "habit_snapshot": [
            {"id": "h1", "name": "آب", "icon": "💧", "color": "#0af"},
            {"id": "h2", "name": "ورزش", "icon": "🏃", "color": "#fa0"},
        ],
        "completed_habits": ["h1"],
        "checklist": [
            {"id": "c1", "text": "یک", "done": True},
            {"id": "c2", "text": "دو", "done": False},
            {"id": "c3", "text": "سه", "done": True},
        ],
    }
    user["focus_sessions"] = [
        {"date": f"{day_key}T09:00:00", "minutes": 25, "status": "completed"},
        {"date": f"{day_key}T10:00:00", "minutes": 10, "status": "completed"},
        {"date": f"{day_key}T11:00:00", "minutes": 99, "status": "active"},   # never counted
        {"date": "2026-06-16T09:00:00", "minutes": 5, "status": "completed"},  # other day
    ]
    user["nutrition"] = {
        "targets": {"calories": 2000, "protein": 120, "carbs": 250, "fat": 65},
        "entries": [
            {"date": day_key, "calories": 450, "meal": "lunch"},
            {"date": day_key, "calories": 250, "meal": "snack"},
            {"date": "2026-06-16", "calories": 999, "meal": "dinner"},
        ],
    }

    body = client.get("/api/calendar/history?days=400").json()
    by_date = {row["date"]: row for row in body["days"]}
    row = by_date[day_key]
    assert row["completed"] == 1 and row["total_habits"] == 2
    assert row["focus_minutes"] == 35          # active session excluded
    assert row["checklist"] == {"done": 2, "total": 3}
    assert row["calories"] == {"eaten": 700, "target": 2000}
    # A day without those records exposes honest nulls / zeros, not fakes.
    empty = by_date["2026-06-10"]
    assert empty["focus_minutes"] == 0
    assert empty["checklist"] is None
    assert empty["calories"] is None
    # Data for days that have passed never disappears from the window.
    assert day_key in by_date

    user["days"].pop(day_key, None)
    user["focus_sessions"].clear()
    user.pop("nutrition", None)


def test_calendar_history_is_additive_for_existing_consumers():
    uid = "cal-additive"
    client = _client(uid)
    body = client.get("/api/calendar/history?days=30").json()
    assert set(body) == {"today", "days", "habits", "metrics"}
    for row in body["days"]:
        assert {"date", "completed", "total_habits", "habits",
                "focus_minutes", "checklist", "calories"} <= set(row)
