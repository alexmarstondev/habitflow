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
    assert body["duplicate"] is False
    assert body["summary"]["today_minutes"] == 25
    assert client.post("/api/focus/complete", json={"minutes": 25, "session_id": "session-1"}).json()["duplicate"] is True


def test_focus_complete_rejects_blank_session_id():
    response = _client("focus-validation").post(
        "/api/focus/complete", json={"minutes": 25, "session_id": ""}
    )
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
