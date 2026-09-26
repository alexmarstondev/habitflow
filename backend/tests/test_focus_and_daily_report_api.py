from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from backend.api import SESSION_COOKIE, _create_browser_session, app
import backend.api as api


def _client(uid: str) -> TestClient:
    if uid.startswith("focus-") or uid == "focus-api-user":
        api.habitflow.data.setdefault("users", {})[uid] = {
            "display_name": "Focus Tester", "habits": [], "days": {}, "focus_sessions": [],
        }
    elif uid not in api.habitflow.data.setdefault("users", {}):
        api.habitflow.data["users"][uid] = {
            "display_name": "Focus Tester", "habits": [], "days": {}, "focus_sessions": [],
        }
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, _create_browser_session(uid))
    return client


def test_focus_complete_keeps_existing_keys_and_adds_summary():
    client = _client("focus-api-user")
    response = client.post("/api/focus/complete", json={"minutes": 25, "session_id": "session-1"})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["session"]["minutes"] == 25
    assert body["xp_awarded"] is True
    assert body["session"]["xp"] == 63           # 25 min * 2 * medium(1.25) = 62.5
    assert body["duplicate"] is False
    assert body["summary"]["today_minutes"] == 25
    retry = client.post("/api/focus/complete", json={"minutes": 25, "session_id": "session-1"}).json()
    assert retry["duplicate"] is True
    assert retry["xp_awarded"] is False
    user = api.habitflow.data["users"]["focus-api-user"]
    assert len(user["focus_sessions"]) == 1
    assert sum(1 for e in user["xp_events"] if e.get("context_key") == "focus:focus-api-user:session-1") == 1


def test_focus_state_machine_persists_and_recovers_from_store():
    client = _client("focus-state-user")
    created = client.post("/api/focus/sessions", json={
        "planned_duration": 25, "session_id": "state-1", "subject": "Math", "mode": "study",
    })
    assert created.status_code == 200, created.text
    session = created.json()["session"]
    assert session["status"] == "active"
    assert session["planned_duration"] == 25
    assert session["actual_seconds"] == 0

    user = api.habitflow.data["users"]["focus-state-user"]
    user_session = user["focus_sessions"][0]
    user_session["started_at"] = (datetime.now(timezone.utc) - timedelta(seconds=90)).isoformat()
    active = client.get("/api/focus/sessions/active")
    assert active.status_code == 200
    assert active.json()["session"]["status"] == "active"
    assert active.json()["session"]["remaining_seconds"] < 25 * 60

    paused = client.patch("/api/focus/sessions/state-1/pause")
    assert paused.status_code == 200
    assert paused.json()["session"]["status"] == "paused"
    resumed = client.patch("/api/focus/sessions/state-1/resume")
    assert resumed.status_code == 200
    assert resumed.json()["session"]["status"] == "active"
    completed = client.patch("/api/focus/sessions/state-1/complete")
    assert completed.status_code == 200, completed.text
    body = completed.json()["session"]
    assert body["status"] == "completed"
    assert body["planned_duration"] == 25
    assert body["actual_seconds"] > 0
    assert body["focus_seconds"] == body["actual_seconds"] - body["paused_seconds"]
    assert body["xp"] > 0
    reloaded_user = api.habitflow.load_data()["users"]["focus-state-user"]
    reloaded = reloaded_user["focus_sessions"]
    assert any(item["id"] == "state-1" and item["status"] == "completed" for item in reloaded)
    # Stage 0 invariant on disk: exactly one session row, exactly one XP event.
    assert len(reloaded) == 1
    focus_events = [e for e in reloaded_user.get("xp_events", [])
                    if e.get("context_key") == "focus:focus-state-user:state-1"]
    assert len(focus_events) == 1
    assert int(focus_events[0]["amount"]) > 0


def test_focus_complete_retry_after_lost_response_is_idempotent():
    client = _client("focus-retry-user")
    created = client.post("/api/focus/sessions", json={
        "planned_duration": 30, "session_id": "retry-1", "mode": "simple",
    })
    assert created.status_code == 200, created.text
    user_session = api.habitflow.data["users"]["focus-retry-user"]["focus_sessions"][0]
    user_session["started_at"] = (datetime.now(timezone.utc) - timedelta(minutes=30)).isoformat()

    first = client.patch("/api/focus/sessions/retry-1/complete")
    assert first.status_code == 200, first.text
    xp_after_first = int(api.habitflow.data["users"]["focus-retry-user"].get("xp_total", 0))

    retry = client.patch("/api/focus/sessions/retry-1/complete")
    assert retry.status_code == 200, retry.text
    user = api.habitflow.data["users"]["focus-retry-user"]
    assert retry.json()["session"]["id"] == "retry-1"
    assert retry.json()["session"]["status"] == "completed"
    assert len(user["focus_sessions"]) == 1
    assert int(user.get("xp_total", 0)) == xp_after_first
    assert sum(1 for e in user["xp_events"] if e.get("context_key") == "focus:focus-retry-user:retry-1") == 1


def test_focus_active_session_survives_page_reload():
    client = _client("focus-refresh-user")
    created = client.post("/api/focus/sessions", json={
        "planned_duration": 45, "session_id": "refresh-1", "mode": "simple",
    })
    assert created.status_code == 200, created.text
    user_session = api.habitflow.data["users"]["focus-refresh-user"]["focus_sessions"][0]
    user_session["started_at"] = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
    api.habitflow.save_data(api.habitflow.data)

    # "Reload": a brand-new browser session re-attaches to the running session.
    reloaded_client = TestClient(app)
    reloaded_client.cookies.set(SESSION_COOKIE, _create_browser_session("focus-refresh-user"))
    active = reloaded_client.get("/api/focus/sessions/active")
    assert active.status_code == 200, active.text
    session = active.json()["session"]
    assert session["id"] == "refresh-1"
    assert session["status"] == "active"
    assert session["remaining_seconds"] < 45 * 60


def test_focus_test_result_enforces_invariant_and_derives_accuracy():
    client = _client("focus-test-state-user")
    created = client.post("/api/focus/sessions", json={
        "planned_duration": 25, "session_id": "test-state-1", "mode": "study", "has_tests": True, "planned_tests": 10,
    })
    assert created.status_code == 200, created.text
    completed = client.patch("/api/focus/sessions/test-state-1/complete", json={
        "tests_total": 10, "tests_correct": 8, "tests_wrong": 1, "tests_unanswered": 1,
    })
    assert completed.status_code == 200, completed.text
    session = completed.json()["session"]
    assert session["tests_unanswered"] == 1
    assert session["tests_attempted"] == 9
    assert session["tests_accuracy"] == 0.8889
    assert session["xp"] > 0
    user = api.habitflow.data["users"]["focus-test-state-user"]
    assert sum(1 for e in user["xp_events"] if e.get("context_key") == "focus:focus-test-state-user:test-state-1") == 1

    invalid = client.post("/api/focus/sessions/test-state-1/test-result", json={
        "total": 10, "correct": 8, "wrong": 1, "unanswered": 0,
    })
    assert invalid.status_code == 422


def test_focus_complete_rejects_blank_session_id():
    response = _client("focus-validation").post(
        "/api/focus/complete", json={"minutes": 25, "session_id": ""}
    )
    assert response.status_code == 422


def test_focus_test_part_requires_consistent_results():
    client = _client("focus-test-validation")
    response = client.post("/api/focus/complete", json={
        "minutes": 25,
        "session_id": "test-invalid",
        "mode": "study",
        "part_type": "test",
        "tests_total": 10,
        "tests_correct": 8,
        "tests_wrong": 4,
    })
    assert response.status_code == 422


def test_legacy_focus_completion_rejects_mismatched_unanswered():
    client = _client("focus-test-unanswered")
    response = client.post("/api/focus/complete", json={
        "minutes": 25, "session_id": "test-unanswered-invalid", "mode": "study", "part_type": "test",
        "tests_total": 10, "tests_correct": 8, "tests_wrong": 1, "tests_unanswered": 0,
    })
    assert response.status_code == 422


def test_daily_report_returns_real_structured_data_and_text():
    uid = "report-api-user"
    api.habitflow.data.setdefault("users", {})[uid] = {
        "display_name": "Report Tester", "habits": [], "days": {
            "2026-03-10": {
                "habit_snapshot": [{"id": "h1", "name": "Read"}],
                "completed_habits": ["h1"],
                "checklist": [{"text": "Write", "done": False}],
                "note": "Keep going", "submitted": True,
            }
        }, "focus_sessions": [],
    }
    response = _client(uid).get("/api/daily-report?date=2026-03-10")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["date"] == "2026-03-10"
    assert body["stats"]["progress"] == 50
    assert body["submitted"] is True
    assert "Keep going" in body["text"]


def test_study_focus_history_is_date_filtered_and_editable():
    client = _client("focus-history-user")
    created = client.post("/api/focus/complete", json={
        "minutes": 25, "session_id": "study-1", "mode": "study",
        "session_name": "مشتق - تمرین", "subject": "ریاضی",
        "objective": "حل تست", "difficulty": "hard",
    })
    assert created.status_code == 200, created.text
    today = created.json()["session"]["date"]
    history = client.get(f"/api/focus/history?date={today}&limit=100")
    assert [s["id"] for s in history.json()["sessions"]] == ["study-1"]
    detail = client.get("/api/focus/study-1")
    assert detail.json()["session"]["session_name"] == "مشتق - تمرین"
    updated = client.patch("/api/focus/study-1", json={
        "progress": 75, "focus_score": 8, "completed_work": "حل ۱۲ تست",
    })
    assert updated.status_code == 200
    assert updated.json()["session"]["progress"] == 75
    assert updated.json()["session"]["focus_score"] == 8
