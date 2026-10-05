"""Rule #0: user-entered data must survive a full process restart.

Simulates a cold start against a scratch data directory, writes real state
through the production write paths (add_habit / toggle_habit / save_data),
then re-reads the store exactly as a fresh process would and verifies nothing
was lost or mangled.
"""
from __future__ import annotations

import os
import tempfile
from pathlib import Path

import pytest


@pytest.fixture()
def restarted_store(monkeypatch):
    import backend.main as habitflow

    data_dir = Path(tempfile.mkdtemp(prefix="habitflow-restart-")) / "data"
    data_dir.mkdir(exist_ok=True)
    monkeypatch.setattr(habitflow, "DATA_DIR", data_dir)
    monkeypatch.setattr(habitflow, "DATA_FILE", data_dir / "habitflow_data.json")
    monkeypatch.setattr(habitflow, "DATA_BACKUP_FILE", data_dir / "habitflow_data.backup.json")
    monkeypatch.setattr(habitflow, "DATA_METADATA_FILE", data_dir / ".habitflow_store.json")
    monkeypatch.setattr(habitflow, "DATA_INITIALIZED_MARKER", data_dir / ".habitflow_initialized")
    monkeypatch.setattr(habitflow, "data", habitflow.empty_data())

    return habitflow


def test_habit_wizard_fields_survive_restart(restarted_store):
    habitflow = restarted_store
    habitflow.ensure_store_metadata()

    user_id = 1
    habitflow.get_user(user_id)
    habit = habitflow.add_habit(
        user_id, "Reading", {"type": "daily"},
        icon="book", color="#ff3347",
        description="توضیح مهم برای این عادت",
        goal="۲۰ صفحه",
        reminder="07:30",
    )
    assert habit["description"] == "توضیح مهم برای این عادت"

    # Simulate a fresh process: re-read the store from disk.
    restart = habitflow.load_data()
    reloaded = restart["users"][str(user_id)]["habits"][0]

    assert reloaded["name"] == "Reading"
    assert reloaded["icon"] == "book"
    assert reloaded["color"] == "#ff3347"
    assert reloaded["description"] == "توضیح مهم برای این عادت"
    assert reloaded["goal"] == "۲۰ صفحه"
    assert reloaded["reminder"] == "07:30"


def test_daily_activity_survives_restart(restarted_store):
    habitflow = restarted_store
    habitflow.ensure_store_metadata()

    user_id = 2
    habitflow.get_user(user_id)
    habit = habitflow.add_habit(user_id, "Run", {"type": "daily"})
    assert habitflow.toggle_habit(user_id, str(habit["id"])) is True

    restart = habitflow.load_data()
    user = restart["users"][str(user_id)]
    day_key = habitflow.today_key()
    assert day_key in user["days"]

    completed = user["days"][day_key].get("completed_habits", [])
    assert str(habit["id"]) in [str(item) for item in completed]

    # The in-memory toggle outcome must match what a fresh process sees.
    saved = restart["users"][str(user_id)]["streaks"].get(str(habit["id"]), {})
    assert int(saved.get("best", 0)) >= 1

def test_checklist_survives_restart(restarted_store):
    habitflow = restarted_store
    habitflow.ensure_store_metadata()

    user_id = 3
    habitflow.get_user(user_id)
    item = habitflow.add_daily_checklist_item(user_id, "Submit feedback", category="work")
    assert habitflow.toggle_checklist_item(user_id, str(item["id"])) is True

    restart = habitflow.load_data()
    day = restart["users"][str(user_id)]["days"][habitflow.today_key()]
    stored = [row for row in day["checklist"] if str(row.get("id")) == str(item["id"])]
    assert len(stored) == 1
    assert stored[0]["done"] is True
    assert stored[0]["text"] == "Submit feedback"
    assert stored[0]["category"] == "work"


def test_xp_ledger_survives_restart_and_stays_idempotent(restarted_store):
    habitflow = restarted_store
    habitflow.ensure_store_metadata()

    user_id = 4
    habitflow.get_user(user_id)
    applied, total = habitflow.award_xp(user_id, 50, "focus", context_key="focus:abc")
    assert applied is True and total >= 50

    # Same context_key must never double-count after a restart.
    habitflow.data.clear()
    habitflow.data.update(habitflow.load_data())
    again, total_again = habitflow.award_xp(user_id, 50, "focus", context_key="focus:abc")
    assert again is False, "an XP award replayed with the same context key must be a no-op"
    assert total_again == total

    fresh, total_fresh = habitflow.award_xp(user_id, 25, "habit", context_key="habit:xyz")
    assert fresh is True and total_fresh == total + 25

    persisted = habitflow.load_data()["users"][str(user_id)]
    assert persisted["xp_total"] == total_fresh

    # The event log is the auditable ledger: it must carry enough to explain
    # every point, and it must survive the restart.
    events = persisted.get("xp_events", [])
    assert len(events) == 2, "only the two distinct awards are recorded"
    reasons = {event["reason"] for event in events}
    assert reasons == {"focus", "habit"}
    for event in events:
        assert event.get("id")
        assert isinstance(event["amount"], int)
        assert event.get("at")
    focus_events = [event for event in events if event["reason"] == "focus"]
    assert focus_events[0]["context_key"] == "focus:abc"


def test_achievement_unlock_survives_restart(restarted_store):
    habitflow = restarted_store
    habitflow.ensure_store_metadata()

    user_id = 5
    habitflow.get_user(user_id)
    habit = habitflow.add_habit(user_id, "Read", {"type": "daily"})
    for _ in range(3):
        habitflow.toggle_habit(user_id, str(habit["id"]))

    result = habitflow.evaluate_user_gamification(user_id)
    assert "unlocked" in result

    restart = habitflow.load_data()
    user = restart["users"][str(user_id)]
    assert isinstance(user.get("achievements"), dict), "achievement history is persisted, not recomputed on read"
    for key, entry in user["achievements"].items():
        assert entry.get("unlocked_at"), f"achievement {key} must keep its unlock timestamp"


def test_identity_and_avatar_survive_restart(restarted_store):
    habitflow = restarted_store
    habitflow.ensure_store_metadata()

    user_id = 6
    habitflow.record_telegram_identity(
        user_id, username="arsham", first_name="Arsham", last_name="S",
        full_name="Arsham S", photo_url="https://t.example/photo.jpg",
    )

    user = habitflow.load_data()["users"][str(user_id)]
    assert user["username"] == "arsham"
    assert user["display_name"] == "Arsham S"
    assert user["photo_url"] == "https://t.example/photo.jpg"
