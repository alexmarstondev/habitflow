"""Golden invariants for Advanced Focus (directive sections 17 and 46).

The directive names one canonical case that must never regress:

    planned 90 minutes, finished early at 15 minutes
    20 questions, 12 correct, 5 wrong, 3 unanswered
    => attempted 17, accuracy 70.588235%

Two separate failures are guarded here. First, the boring one: a session
must never report the planned duration as the time actually spent, because
every downstream surface (Home, Activity, Progress, Calendar, the daily
report) reads those numbers. Second, the test-statistics arithmetic, which
has to stay internally consistent no matter what the user types: attempted
is correct + wrong, unanswered is total - attempted, accuracy is
correct / attempted and is zero when nothing was attempted.

Each case is re-read through load_data(), i.e. exactly what a fresh process
sees, so a value that only ever lived in memory cannot pass.
"""
from __future__ import annotations

import tempfile
from pathlib import Path

import pytest

from backend.services import personal_os


@pytest.fixture()
def store(monkeypatch):
    """A scratch data directory wired the same way production wires it."""
    import backend.main as habitflow

    data_dir = Path(tempfile.mkdtemp(prefix="habitflow-golden-")) / "data"
    data_dir.mkdir(exist_ok=True)
    monkeypatch.setattr(habitflow, "DATA_DIR", data_dir)
    monkeypatch.setattr(habitflow, "DATA_FILE", data_dir / "habitflow_data.json")
    monkeypatch.setattr(habitflow, "DATA_BACKUP_FILE", data_dir / "habitflow_data.backup.json")
    monkeypatch.setattr(habitflow, "DATA_METADATA_FILE", data_dir / ".habitflow_store.json")
    monkeypatch.setattr(habitflow, "DATA_INITIALIZED_MARKER", data_dir / ".habitflow_initialized")
    monkeypatch.setattr(habitflow, "data", habitflow.empty_data())
    habitflow.ensure_store_metadata()
    return habitflow


def _reloaded(habitflow, uid: str) -> dict:
    """Re-read the persisted store the way a cold process would."""
    fresh = habitflow.load_data()
    return fresh["users"][uid]


def test_finished_early_keeps_planned_and_actual_apart(store):
    """planned 90 / actual 15 - the regression the directive calls out."""
    uid = "1"
    store.get_user(1)

    session = personal_os.create_focus_session(
        store.data, uid,
        planned_duration=90,
        session_id="golden-90-15",
        label="study",
        subject="Math",
        has_tests=True,
        planned_tests=20,
        now_iso=_iso(0),
    )
    assert session["planned_duration"] == 90
    assert session["status"] == "active"

    # Finish early: 15 minutes of wall clock, not the planned 90.
    completed = personal_os.complete_active_focus_session(
        store.data, uid, "golden-90-15",
        now_iso=_iso(15),
        save=_writer(store),
    )

    assert completed is not None
    assert completed["planned_duration"] == 90, "planned duration must survive completion"
    assert completed["actual_duration"] == 15.0, "actual duration is measured, never copied from planned"
    assert completed["actual_duration"] != completed["planned_duration"]

    persisted = _reloaded(store, uid)["focus_sessions"][0]
    assert persisted["planned_duration"] == 90
    assert persisted["actual_duration"] == 15.0


def test_golden_test_statistics(store):
    """20 total / 12 correct / 5 wrong / 3 unanswered => 17 attempted, 70.588235%."""
    uid = "1"
    store.get_user(1)
    personal_os.create_focus_session(
        store.data, uid, planned_duration=90, session_id="golden-stats",
        subject="Physics", has_tests=True, planned_tests=20,
        now_iso=_iso(0),
    )
    personal_os.complete_active_focus_session(
        store.data, uid, "golden-stats", now_iso=_iso(15), save=_writer(store),
    )

    updated = personal_os.set_focus_test_result(
        _user(store, uid), "golden-stats", total=20, correct=12, wrong=5, save=_writer(store),
    )

    assert updated is not None
    assert updated["tests_total"] == 20
    assert updated["tests_correct"] == 12
    assert updated["tests_wrong"] == 5
    assert updated["tests_unanswered"] == 3, "unanswered is derived: total - correct - wrong"
    assert updated["tests_attempted"] == 17, "attempted is correct + wrong"
    assert updated["tests_attempted"] == updated["tests_correct"] + updated["tests_wrong"]
    assert updated["tests_total"] == updated["tests_attempted"] + updated["tests_unanswered"]

    # The directive's number is the exact ratio; the store keeps 4 decimals,
    # so assert the relationship rather than loosening either side.
    exact_pct = updated["tests_correct"] / updated["tests_attempted"] * 100
    assert round(exact_pct, 6) == 70.588235
    assert updated["tests_accuracy"] == round(exact_pct / 100, 4)

    persisted = _reloaded(store, uid)["focus_sessions"][0]
    assert persisted["tests_attempted"] == 17
    assert persisted["tests_unanswered"] == 3
    assert persisted["tests_accuracy"] == round(70.588235 / 100, 4)


def test_explicit_unanswered_must_agree_with_the_derived_value(store):
    uid = "1"
    store.get_user(1)
    personal_os.create_focus_session(
        store.data, uid, planned_duration=30, session_id="mismatch", has_tests=True, planned_tests=20,
        now_iso=_iso(0),
    )
    with pytest.raises(ValueError, match="unanswered count does not match total"):
        personal_os.set_focus_test_result(
            _user(store, uid), "mismatch", total=20, correct=12, wrong=5, unanswered=4,
        )


def test_impossible_states_are_rejected(store):
    uid = "1"
    store.get_user(1)
    personal_os.create_focus_session(
        store.data, uid, planned_duration=30, session_id="impossible", has_tests=True, planned_tests=5,
        now_iso=_iso(0),
    )
    user = _user(store, uid)
    with pytest.raises(ValueError, match="invalid test counts"):
        personal_os.set_focus_test_result(user, "impossible", total=20, correct=18, wrong=5)
    with pytest.raises(ValueError, match="invalid test counts"):
        personal_os.set_focus_test_result(user, "impossible", total=20, correct=-1, wrong=0)


def test_accuracy_is_zero_when_nothing_was_attempted(store):
    uid = "1"
    store.get_user(1)
    personal_os.create_focus_session(
        store.data, uid, planned_duration=30, session_id="blank", has_tests=True, planned_tests=10,
        now_iso=_iso(0),
    )
    updated = personal_os.set_focus_test_result(
        _user(store, uid), "blank", total=10, correct=0, wrong=0, save=_writer(store),
    )
    assert updated["tests_attempted"] == 0
    assert updated["tests_unanswered"] == 10
    assert updated["tests_accuracy"] == 0, "no division by zero when attempted is 0"


def test_refresh_mid_session_does_not_corrupt_the_session(store):
    """A refresh re-reads state; it must not restart or zero the session."""
    uid = "1"
    store.get_user(1)
    personal_os.create_focus_session(
        store.data, uid, planned_duration=90, session_id="refresh-safe",
        subject="Math", has_tests=True, planned_tests=20, now_iso=_iso(0), save=_writer(store),
    )
    before = _reloaded(store, uid)["focus_sessions"][0]
    assert before["status"] == "active"

    # Simulate a reload: nothing in memory, only what was written to disk.
    store.data.clear()
    store.data.update(store.load_data())
    active = personal_os.active_focus_session(_user(store, uid))
    assert active is not None
    assert active["id"] == "refresh-safe"
    assert active["planned_duration"] == 90
    assert active["status"] == "active"

    finished = personal_os.complete_active_focus_session(
        store.data, uid, "refresh-safe", now_iso=_iso(15), save=_writer(store),
    )
    assert finished["planned_duration"] == 90
    assert finished["actual_duration"] == 15.0


def _user(habitflow, uid: str) -> dict:
    return habitflow.data["users"][uid]


def _writer(habitflow):
    """The service layer takes a zero-argument writer, exactly as the API builds it."""
    return lambda: habitflow.save_data(habitflow.data)


def _iso(minutes: int) -> str:
    """Absolute timestamp `minutes` after a fixed base, so nothing depends on
    how fast the test machine runs."""
    from datetime import datetime, timedelta, timezone

    base = datetime(2026, 10, 5, 9, 0, 0, tzinfo=timezone.utc).astimezone()
    return (base + timedelta(minutes=minutes)).isoformat()