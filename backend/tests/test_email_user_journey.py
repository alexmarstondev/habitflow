"""Full email-account journey: every personal endpoint must work with
string user keys exactly like it does for numeric Telegram accounts."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

import backend.main as habitflow


TEST_BOT_TOKEN = "7000000001:TESTTOKEN-fake-for-tests-only"


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("DEBUG", "true")
    monkeypatch.setenv("BOT_TOKEN", TEST_BOT_TOKEN)
    monkeypatch.setenv("SUPER_ADMIN_IDS", "42")
    return TestClient(__import__("backend.api", fromlist=["app"]).app)


@pytest.fixture()
def authed(client):
    """Registered + cookie-authenticated email account."""
    def _make(email="journey@example.com"):
        response = client.post("/api/auth/register", json={
            "email": email, "password": "strongpass123", "display_name": "Journey"})
        assert response.status_code == 200
        return client
    return _make


def _clear():
    habitflow.data["users"] = {}
    habitflow.data.get("sessions", {}).clear()


def test_full_personal_journey(client, authed):
    _clear()
    api = authed()

    # habits
    created = api.post("/api/habits", json={"name": "Read 20m"})
    assert created.status_code == 200
    habit = created.json()
    listing = api.get("/api/habits").json()
    assert any(h["id"] == habit["id"] for h in listing["habits"])

    # today's dashboard + toggle
    dash = api.get("/api/dashboard")
    assert dash.status_code == 200
    board = dash.json()
    assert board["stats"]["total_habits"] >= 1
    toggled = api.post(f"/api/habits/{habit['id']}/toggle", params={"date": board["today"]})
    assert toggled.status_code == 200 and toggled.json()["completed"] is True

    # notes
    noted = api.post("/api/notes", params={"date": board["today"]}, json={"note": "good day"})
    assert noted.status_code == 200

    # profile / gamification views
    me = api.get("/api/me")
    assert me.status_code == 200
    achievements = api.get("/api/achievements")
    assert achievements.status_code == 200
    xp_history = api.get("/api/xp/history")
    assert xp_history.status_code == 200
    analytics = api.get("/api/analytics")
    assert analytics.status_code == 200
    overview = api.get("/api/overview")
    assert overview.status_code == 200
    activity = api.get("/api/activity")
    assert activity.status_code == 200

    # month grid + stats + notes list
    from datetime import date

    today = date.today()
    month = api.get(f"/api/month/{today.year}/{today.month}")
    assert month.status_code == 200
    stats_month = api.get(f"/api/stats?year={today.year}&month={today.month}")
    assert stats_month.status_code == 200
    notes_list = api.get(f"/api/notes?year={today.year}&month={today.month}")
    assert notes_list.status_code == 200

    # Focus sessions track minutes and award XP exactly once per session id.
    focus = api.post("/api/focus/complete", json={
        "minutes": 25, "session_id": "sess-1", "label": "deep work"})
    assert focus.status_code == 200
    assert focus.json()["xp_awarded"] is True
    assert focus.json()["session"]["xp"] == 63          # 25 min * 2 * medium(1.25)
    assert focus.json()["duplicate"] is False
    duplicate = api.post("/api/focus/complete", json={
        "minutes": 25, "session_id": "sess-1", "label": "deep work"})
    assert duplicate.json()["duplicate"] is True     # idempotent
    assert duplicate.json()["xp_awarded"] is False
    assert duplicate.json()["session"]["xp"] == 63
    history = api.get("/api/focus/history")
    assert history.status_code == 200

    # goals lifecycle
    goal = api.post("/api/goals", json={"title": "Finish book", "target_value": 100})
    assert goal.status_code == 200
    goal_id = goal.json()["id"]
    patched = api.patch(f"/api/goals/{goal_id}", json={"value": 40})
    assert patched.status_code == 200
    deleted = api.delete(f"/api/goals/{goal_id}")
    assert deleted.status_code == 200

    # connections listing + notifications + review
    connections = api.get("/api/connections")
    assert connections.status_code == 200
    notifications = api.get("/api/notifications")
    assert notifications.status_code == 200
    review_day = habitflow.today_key()
    review = api.post(f"/api/review/{review_day}", json={"good": "focus", "improve": "sleep"})
    assert review.status_code == 200
    weekly = api.get("/api/weekly-review")
    assert weekly.status_code == 200

    # groups (empty but valid)
    my_groups = api.get("/api/groups")
    assert my_groups.status_code == 200
    link_status = api.get("/api/account/links/status").json()
    assert link_status["email"]["connected"] is True
    assert link_status["telegram"]["connected"] is False


def test_email_account_appears_in_admin_overview_counts(client, authed):
    _clear()
    authed("counted@example.com")
    # The registration above left a session cookie on this client; clear it so
    # the admin Authorization header (not the email session) is honored.
    client.cookies.clear()
    headers = {"Authorization": _tma(42)}
    overview = client.get("/api/admin/overview", headers=headers)
    assert overview.status_code == 200
    assert overview.json()["email_users"] >= 1


def _tma(user_id: int) -> str:
    import hashlib
    import hmac
    import json
    import time
    from urllib.parse import urlencode

    params = {
        "auth_date": str(int(time.time())),
        "query_id": "AAF9tE0aAAAAAHX7",
        "user": json.dumps({"id": user_id, "first_name": "A"}),
    }
    dcs = "\n".join(f"{k}={v}" for k, v in sorted(params.items()))
    secret = hmac.new(b"WebAppData", TEST_BOT_TOKEN.encode(), hashlib.sha256).digest()
    params["hash"] = hmac.new(secret, dcs.encode(), hashlib.sha256).hexdigest()
    return "tma " + urlencode(params)


def test_daily_report_includes_email_users():
    """The nightly admin report must count email accounts without crashing."""
    _clear()
    from backend.services.accounts import create_email_account

    create_email_account(habitflow.data, "reported@example.com", "strongpass123")
    user = habitflow.data["users"]["email:reported@example.com"]
    day_key = habitflow.today_key()
    user["habits"] = [{"id": "h9", "name": "Run", "active": True,
                       "created_at": "2026-01-01T00:00:00"}]
    report = habitflow.build_admin_daily_report(day_key)
    assert isinstance(report, str) and "Zentra" in report
