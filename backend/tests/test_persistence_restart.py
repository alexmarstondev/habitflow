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