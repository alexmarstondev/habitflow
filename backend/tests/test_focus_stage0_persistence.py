"""Stage 0 regression tests for Focus persistence (directive Section 0.4).

Three claims, one test each:
  1. completing a session end-to-end yields exactly one completed row and
     exactly one XP event, as read back from disk rather than from memory;
  2. a save that fails *after* memory was mutated does not become a false 200 -
     the retry flushes, and never double-awards XP;
  3. an invalid TestResult is rejected without silently completing the session.
"""
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from backend.api import SESSION_COOKIE, _create_browser_session, app
import backend.api as api


def _client(uid: str, *, raise_server_exceptions: bool = True) -> TestClient:
    api.habitflow.data.setdefault("users", {})[uid] = {
        "display_name": "Stage Zero", "habits": [], "days": {}, "focus_sessions": [],
    }
    client = TestClient(app, raise_server_exceptions=raise_server_exceptions)
    client.cookies.set(SESSION_COOKIE, _create_browser_session(uid))
    return client


def _session(user: dict, session_id: str) -> dict:
    return next(s for s in user["focus_sessions"] if s["id"] == session_id)


def _xp_events(user: dict, session_id: str, uid: str) -> list[dict]:
    key = f"focus:{uid}:{session_id}"
    return [e for e in user.get("xp_events", []) if e.get("context_key") == key]


def test_completion_persists_one_session_and_one_xp_event_on_disk():
    uid = "stage0-e2e"
    client = _client(uid)
    created = client.post("/api/focus/complete", json={
        "minutes": 25, "session_id": "e2e-1", "mode": "simple",
    })
    assert created.status_code == 200, created.text

    on_disk = api.habitflow.load_data()["users"][uid]
    rows = [s for s in on_disk["focus_sessions"] if s["id"] == "e2e-1"]
    assert len(rows) == 1, f"expected exactly one row, got {len(rows)}"
    assert rows[0]["status"] == "completed"
    events = _xp_events(on_disk, "e2e-1", uid)
    assert len(events) == 1, f"expected exactly one XP event, got {len(events)}"
    assert int(events[0]["amount"]) > 0


def test_failed_save_never_becomes_a_false_200(monkeypatch):
    uid = "stage0-save-fail"
    client = _client(uid, raise_server_exceptions=False)
    created = client.post("/api/focus/sessions", json={
        "planned_duration": 25, "session_id": "save-fail-1", "mode": "simple",
    })
    assert created.status_code == 200, created.text
    in_memory = api.habitflow.data["users"][uid]
    in_memory["focus_sessions"][0]["started_at"] = (
        datetime.now(timezone.utc) - timedelta(minutes=25)
    ).isoformat()

    real_save = api.habitflow.save_data
    calls = {"n": 0}

    def flaky_save(*args, **kwargs):
        calls["n"] += 1
        if calls["n"] == 1:
            raise OSError("disk full")
        return real_save(*args, **kwargs)

    monkeypatch.setattr(api.habitflow, "save_data", flaky_save)

    first = client.patch("/api/focus/sessions/save-fail-1/complete")
    assert first.status_code >= 500, first.text

    # The failure must not be reported as success, and nothing may have landed.
    disk_after_failure = api.habitflow.load_data()["users"][uid]
    if any(s["id"] == "save-fail-1" for s in disk_after_failure["focus_sessions"]):
        row = _session(disk_after_failure, "save-fail-1")
        assert row["status"] != "completed", "a completed status reached disk without a save"

    retry = client.patch("/api/focus/sessions/save-fail-1/complete")
    assert retry.status_code == 200, retry.text

    # The retry must flush the completion that only lived in memory until now.
    reloaded = api.habitflow.load_data()["users"][uid]
    assert len(reloaded["focus_sessions"]) == 1
    assert _session(reloaded, "save-fail-1")["status"] == "completed"
    events = _xp_events(reloaded, "save-fail-1", uid)
    assert len(events) == 1, f"retry produced {len(events)} XP events, expected 1"
    assert int(reloaded.get("xp_total", 0)) == int(events[0]["amount"])


def test_invalid_test_result_leaves_the_session_uncompleted():
    uid = "stage0-bad-tests"
    client = _client(uid)
    created = client.post("/api/focus/sessions", json={
        "planned_duration": 25, "session_id": "bad-tests-1",
        "mode": "study", "has_tests": True, "planned_tests": 10,
    })
    assert created.status_code == 200, created.text

    # 8 correct + 4 wrong > 10 total.
    rejected = client.patch("/api/focus/sessions/bad-tests-1/complete", json={
        "tests_total": 10, "tests_correct": 8, "tests_wrong": 4,
    })
    assert rejected.status_code == 422, rejected.text

    on_disk = api.habitflow.load_data()["users"][uid]
    assert _session(on_disk, "bad-tests-1")["status"] != "completed"
    assert _xp_events(on_disk, "bad-tests-1", uid) == []

    # Correcting the numbers must still work - the error is recoverable.
    accepted = client.patch("/api/focus/sessions/bad-tests-1/complete", json={
        "tests_total": 10, "tests_correct": 8, "tests_wrong": 2,
    })
    assert accepted.status_code == 200, accepted.text
    on_disk = api.habitflow.load_data()["users"][uid]
    assert _session(on_disk, "bad-tests-1")["status"] == "completed"
    assert len(_xp_events(on_disk, "bad-tests-1", uid)) == 1
