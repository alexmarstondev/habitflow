"""The Focus redesign scenario, end to end through the real HTTP API.

The brief's acceptance case: a part planned for 90 minutes, finished after 15,
with 5 questions of which 3 were correct, 1 wrong and 1 left unanswered.

That record has to survive a reload, a logout/login and a backend restart, and
it has to be read back from disk rather than from memory — otherwise the test
would pass while the file on disk is empty.
"""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

import backend.api as api
from backend.api import SESSION_COOKIE, _create_browser_session, app


def _client(uid: str) -> TestClient:
    api.habitflow.data.setdefault("users", {})[uid] = {
        "display_name": "Focus Redesign", "habits": [], "days": {}, "focus_sessions": [],
    }
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, _create_browser_session(uid))
    return client


def _on_disk(uid: str) -> dict:
    """A fresh read of the file, exactly as a new process would see it."""
    return api.habitflow.load_data()["users"][uid]


def _live_session(uid: str, session_id: str) -> dict:
    """The in-memory row the API is about to serve from."""
    return next(
        s for s in api.habitflow.data["users"][uid]["focus_sessions"] if s["id"] == session_id
    )


def _backdate_start(uid: str, session_id: str, minutes: int) -> None:
    """Make `minutes` of real time appear to have passed."""
    _live_session(uid, session_id)["started_at"] = (
        datetime.now(timezone.utc) - timedelta(minutes=minutes)
    ).isoformat()
    api.habitflow.save_data(api.habitflow.data)


def _session(uid: str, session_id: str) -> dict:
    return next(s for s in _on_disk(uid)["focus_sessions"] if s["id"] == session_id)


# ---------------------------------------------------------------------------
# the acceptance case
# ---------------------------------------------------------------------------

def test_ninety_planned_fifteen_actual_five_tests():
    uid = "focus-redesign-acceptance"
    client = _client(uid)

    created = client.post("/api/focus/sessions", json={
        "planned_duration": 90,
        "session_id": "acceptance-1",
        "mode": "study",
        "label": "فیزیک",
        "subject": "فیزیک",
        "topic": "تمرکز عمیق روی فیزیک",
        "has_tests": True,
        "planned_tests": 5,
    })
    assert created.status_code == 200, created.text
    assert created.json()["session"]["planned_duration"] == 90

    # 15 minutes really elapse: backdate the start stamp rather than waiting.
    _backdate_start(uid, "acceptance-1", 15)

    completed = client.patch("/api/focus/sessions/acceptance-1/complete", json={
        "tests_total": 5,
        "tests_correct": 3,
        "tests_wrong": 1,
        "quality": 4,
        "notes": "three pages of chapter three",
    })
    assert completed.status_code == 200, completed.text

    stored = _session(uid, "acceptance-1")

    # 1 — actual time is the truth; 90 is only the plan. Tolerance covers the
    # sub-second between writing the start stamp and completing the request.
    assert stored["planned_duration"] == 90
    assert stored["actual_seconds"] == pytest.approx(15 * 60, abs=5)
    assert stored["actual_duration"] == pytest.approx(15.0, abs=0.2)
    assert stored["minutes"] == 15
    assert stored["minutes"] != stored["planned_duration"]

    # 12 — real timestamps, not a reconstructed guess.
    assert stored["started_at"] is not None
    assert stored["ended_at"] is not None
    assert datetime.fromisoformat(stored["ended_at"]) > datetime.fromisoformat(stored["started_at"])

    # 3 — the review arithmetic.
    assert stored["tests_total"] == 5
    assert stored["tests_correct"] == 3
    assert stored["tests_wrong"] == 1
    assert stored["tests_unanswered"] == 1
    assert stored["tests_attempted"] == 4 == stored["tests_correct"] + stored["tests_wrong"]
    assert stored["tests_accuracy"] == 0.75
    assert stored["tests_accuracy_percent"] == 75.0

    # 4 — quality and the note.
    assert stored["quality"] == 4
    assert stored["notes"] == "three pages of chapter three"


def _record_acceptance_case(uid: str, session_id: str) -> None:
    """The brief's case: 90 planned, 15 actual, 5 tests, 3 right, 1 wrong."""
    client = _client(uid)
    created = client.post("/api/focus/sessions", json={
        "planned_duration": 90, "session_id": session_id, "mode": "study",
        "label": "فیزیک", "subject": "فیزیک", "topic": "تمرکز عمیق روی فیزیک",
        "has_tests": True, "planned_tests": 5,
    })
    assert created.status_code == 200, created.text
    _backdate_start(uid, session_id, 15)
    completed = client.patch(f"/api/focus/sessions/{session_id}/complete", json={
        "tests_total": 5, "tests_correct": 3, "tests_wrong": 1,
        "quality": 4, "notes": "three pages of chapter three",
    })
    assert completed.status_code == 200, completed.text


def test_the_record_survives_a_reload():
    """A new browser session re-authenticating from scratch."""
    uid = "focus-redesign-reload"
    _record_acceptance_case(uid, "reload-1")

    reloaded = TestClient(app)
    reloaded.cookies.set(SESSION_COOKIE, _create_browser_session(uid))

    response = reloaded.get("/api/focus/history?limit=10")
    assert response.status_code == 200
    stored = next(r for r in response.json()["sessions"] if r["id"] == "reload-1")

    assert stored["actual_seconds"] == 900
    assert stored["planned_duration"] == 90
    assert stored["tests_accuracy"] == 0.75
    assert stored["tests_unanswered"] == 1
    assert stored["quality"] == 4


def test_the_record_survives_a_backend_restart():
    """Reload the data file from scratch — nothing may live only in memory."""
    uid = "focus-redesign-restart"
    _record_acceptance_case(uid, "restart-1")

    reloaded_data = api.habitflow.load_data()
    stored = next(
        s for s in reloaded_data["users"][uid]["focus_sessions"] if s["id"] == "restart-1"
    )

    assert stored["status"] == "completed"
    assert stored["actual_seconds"] == 900
    assert stored["actual_duration"] == 15.0
    assert stored["planned_duration"] == 90
    assert stored["minutes"] == 15
    assert stored["tests_total"] == 5
    assert stored["tests_attempted"] == 4
    assert stored["tests_unanswered"] == 1
    assert stored["tests_accuracy"] == 0.75
    assert stored["quality"] == 4
    assert stored["notes"] == "three pages of chapter three"


# ---------------------------------------------------------------------------
# a part with no tests must not grow a test block
# ---------------------------------------------------------------------------

def test_a_part_declared_without_tests_stores_no_review():
    uid = "focus-redesign-no-tests"
    client = _client(uid)

    client.post("/api/focus/sessions", json={
        "planned_duration": 45, "session_id": "no-tests-1", "mode": "study", "has_tests": False,
    })
    _backdate_start(uid, "no-tests-1", 20)

    completed = client.patch("/api/focus/sessions/no-tests-1/complete", json={})
    assert completed.status_code == 200, completed.text

    stored = _session(uid, "no-tests-1")
    assert stored["has_tests"] is False
    assert stored.get("planned_tests") is None
    for field in ("tests_total", "tests_correct", "tests_wrong", "tests_attempted",
                  "tests_unanswered", "tests_accuracy"):
        assert stored.get(field) is None, f"{field} must stay absent when there are no tests"


def test_declaring_tests_without_a_count_is_refused():
    uid = "focus-redesign-needs-count"
    client = _client(uid)
    response = client.post("/api/focus/sessions", json={
        "planned_duration": 45, "session_id": "needs-count-1", "mode": "study",
        "has_tests": True, "planned_tests": None,
    })
    assert response.status_code == 422


# ---------------------------------------------------------------------------
# correction: fixable, but it cannot rewrite the record
# ---------------------------------------------------------------------------

def test_a_mistyped_test_count_can_be_corrected_afterwards():
    uid = "focus-redesign-correction"
    client = _client(uid)

    client.post("/api/focus/sessions", json={
        "planned_duration": 90, "session_id": "fix-1", "mode": "study",
        "has_tests": True, "planned_tests": 5,
    })
    _backdate_start(uid, "fix-1", 15)
    client.patch("/api/focus/sessions/fix-1/complete", json={
        "tests_total": 5, "tests_correct": 3, "tests_wrong": 1, "quality": 4,
    })

    before = _session(uid, "fix-1")
    actual_before, planned_before = before["actual_seconds"], before["planned_duration"]
    xp_before = len(api.habitflow.data["users"][uid].get("xp_events", []))

    # Two of the three "correct" were actually wrong.
    fixed = client.patch("/api/focus/fix-1", json={
        "tests_total": 5, "tests_correct": 1, "tests_wrong": 3, "quality": 5,
    })
    assert fixed.status_code == 200, fixed.text

    stored = _session(uid, "fix-1")
    assert stored["tests_correct"] == 1
    assert stored["tests_wrong"] == 3
    assert stored["tests_attempted"] == 4 == stored["tests_correct"] + stored["tests_wrong"]
    assert stored["tests_unanswered"] == 1
    assert stored["tests_accuracy"] == 0.25
    assert stored["quality"] == 5

    # 13 — a correction must not move the record of how long it took.
    assert stored["actual_seconds"] == actual_before
    assert stored["planned_duration"] == planned_before
    assert len(api.habitflow.data["users"][uid].get("xp_events", [])) == xp_before


def test_an_impossible_correction_is_refused_and_changes_nothing():
    uid = "focus-redesign-bad-correction"
    client = _client(uid)
    client.post("/api/focus/sessions", json={
        "planned_duration": 90, "session_id": "bad-fix-1", "mode": "study",
        "has_tests": True, "planned_tests": 5,
    })
    _backdate_start(uid, "bad-fix-1", 15)
    client.patch("/api/focus/sessions/bad-fix-1/complete", json={
        "tests_total": 5, "tests_correct": 3, "tests_wrong": 1,
    })
    before = _session(uid, "bad-fix-1")["tests_accuracy"]

    rejected = client.patch("/api/focus/bad-fix-1", json={
        "tests_total": 5, "tests_correct": 9, "tests_wrong": 0,
    })
    assert rejected.status_code == 422
    assert _session(uid, "bad-fix-1")["tests_accuracy"] == before


def test_quality_outside_one_to_five_is_refused():
    uid = "focus-redesign-quality-range"
    client = _client(uid)
    client.post("/api/focus/sessions", json={
        "planned_duration": 25, "session_id": "quality-1", "mode": "study",
    })
    assert client.patch("/api/focus/quality-1", json={"quality": 9}).status_code == 422
    assert client.patch("/api/focus/quality-1", json={"quality": 5}).status_code == 200


def test_correction_cannot_rewrite_duration_or_timestamps():
    uid = "focus-redesign-immutable"
    client = _client(uid)
    client.post("/api/focus/sessions", json={
        "planned_duration": 90, "session_id": "immutable-1", "mode": "study",
    })
    _backdate_start(uid, "immutable-1", 15)
    client.patch("/api/focus/sessions/immutable-1/complete")

    before = _session(uid, "immutable-1")
    payload = {
        "minutes": 90, "actual_seconds": 5400, "focus_seconds": 5400,
        "planned_duration": 90, "target_minutes": 90, "xp": 9999,
        "started_at": "2020-01-01T00:00:00+00:00", "ended_at": "2020-01-01T01:30:00+00:00",
        "session_name": "still real",
    }
    response = client.patch("/api/focus/immutable-1", json=payload)
    assert response.status_code == 200, response.text

    stored = _session(uid, "immutable-1")
    assert stored["minutes"] == before["minutes"]
    assert stored["actual_seconds"] == before["actual_seconds"]
    assert stored["started_at"] == before["started_at"]
    assert stored["ended_at"] == before["ended_at"]
    assert stored["planned_duration"] == before["planned_duration"]
    assert stored["xp"] == before["xp"]
    # The one editable field still lands.
    assert stored["session_name"] == "still real"