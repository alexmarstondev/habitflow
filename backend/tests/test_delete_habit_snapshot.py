"""Deleting a habit mid-day keeps today's day record truthful.

Today's habit_snapshot is live (add_habit appends to it immediately), and
the lazy reconstruction rule excludes habits deleted on the target day, so
delete_habit must drop the entry too — otherwise the deleted habit lingers
in today's stats as an un-completable phantom (counted in total_habits,
never showable in the habit list). Past days are frozen snapshots and must
never change.
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

import backend.main as habitflow

TEST_BOT_TOKEN = "7000000001:TESTTOKEN-fake-for-tests-only"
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
    monkeypatch.setattr(habitflow, "today_key", lambda: FIXED_DAY)
    resp = client.post("/api/auth/register", json={
        "email": "delhabit@example.com",
        "password": "strongpass123",
        "display_name": "DelHabit",
    })
    assert resp.status_code == 200
    return client


def test_delete_drops_habit_from_todays_snapshot(authed):
    uid = 1
    kept = habitflow.add_habit(uid, "Keep", {"type": "daily"})
    doomed = habitflow.add_habit(uid, "Doomed", {"type": "daily"})

    today = habitflow.get_day(uid)
    assert [h["id"] for h in today["habit_snapshot"]] == [kept["id"], doomed["id"]]

    assert habitflow.delete_habit(uid, doomed["id"]) is True

    today = habitflow.get_day(uid)
    assert [h["id"] for h in today["habit_snapshot"]] == [kept["id"]]
    # Soft delete: the habit row survives, only inactive.
    assert habitflow.find_habit(uid, doomed["id"])["active"] is False


def test_delete_keeps_past_day_snapshots_frozen(authed):
    uid = 1
    habit = habitflow.add_habit(uid, "Legacy", {"type": "daily"})
    user = habitflow.get_user(uid)
    user["days"]["2026-08-28"] = {
        "completed_habits": [habit["id"]],
        "completed_at": {},
        "habit_snapshot": [{"id": habit["id"], "name": "Legacy"}],
        "checklist": [],
        "note": "",
        "submitted": True,
        "submitted_at": "2026-08-28T18:00:00",
        "report": None,
    }

    assert habitflow.delete_habit(uid, habit["id"]) is True

    past = habitflow.get_user(uid)["days"]["2026-08-28"]
    assert past["habit_snapshot"] == [{"id": habit["id"], "name": "Legacy"}]
    assert past["completed_habits"] == [habit["id"]]
    assert habitflow.get_day(uid)["habit_snapshot"] == []


def test_delete_is_idempotent_and_still_cleans_snapshot(authed):
    uid = 1
    habit = habitflow.add_habit(uid, "Twice", {"type": "daily"})

    assert habitflow.delete_habit(uid, habit["id"]) is True
    assert habitflow.delete_habit(uid, habit["id"]) is True

    assert habitflow.get_day(uid)["habit_snapshot"] == []
    assert habitflow.find_habit(uid, habit["id"])["active"] is False
