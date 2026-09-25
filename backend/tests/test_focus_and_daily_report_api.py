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
    assert body["xp_awarded"] is False
    assert body["session"]["xp"] == 0
    assert body["duplicate"] is False
    assert body["summary"]["today_minutes"] == 25
    assert client.post("/api/focus/complete", json={"minutes": 25, "session_id": "session-1"}).json()["duplicate"] is True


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
