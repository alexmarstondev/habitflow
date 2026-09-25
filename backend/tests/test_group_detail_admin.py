"""Admin group detail API (members/leaderboard/welcome) and the group
outbox used for Test Welcome delivery, plus onboarding persistence."""
from __future__ import annotations

import hashlib
import hmac
import json
import time
from urllib.parse import urlencode

import pytest
from fastapi.testclient import TestClient

TEST_BOT_TOKEN = "7000000001:TESTTOKEN-fake-for-tests-only"


def make_init_data(user_id: int) -> str:
    params = {
        "auth_date": str(int(time.time())),
        "query_id": "AAF9tE0aAAAAAHX7",
        "user": json.dumps({"id": user_id, "first_name": "T", "username": "t"}),
    }
    data_check_string = "\n".join(f"{k}={v}" for k, v in sorted(params.items()))
    secret = hmac.new(b"WebAppData", TEST_BOT_TOKEN.encode(), hashlib.sha256).digest()
    params["hash"] = hmac.new(secret, data_check_string.encode(), hashlib.sha256).hexdigest()
    return urlencode(params)


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("DEBUG", "true")
    monkeypatch.setenv("BOT_TOKEN", TEST_BOT_TOKEN)
    monkeypatch.setenv("SUPER_ADMIN_IDS", "42")
    return TestClient(__import__("backend.api", fromlist=["app"]).app)


def _tg(user_id: int = 42) -> dict[str, str]:
    return {"Authorization": f"tma {make_init_data(user_id)}"}


@pytest.fixture()
def seeded_group():
    import backend.main as habitflow

    habitflow.data["groups"]["-100det"] = {
        "id": "-100det", "title": "Detail Arena", "active": True,
        "timezone": "Asia/Tehran", "deadline": "23:00",
        "members": {
            "501": {"status": "active", "source": "join", "first_name": "Ali",
                    "miss_streak": 0, "total_misses": 1},
            "502": {"status": "left", "source": "auto", "first_name": "Sara",
                    "miss_streak": 2, "total_misses": 5},
        },
        "days": {"2026-08-20": {"submissions": {"501": {"at": "x"}},
                                 "champion_uid": "501"}},
    }
    habitflow.data["users"]["501"] = {"display_name": "Ali", "xp_total": 90,
                                      "checkin_streak_current": 3}
    return habitflow.data["groups"]["-100det"]


def test_group_detail_returns_members_leaderboard_welcome(client, seeded_group):
    response = client.get("/api/admin/groups/-100det/detail", headers=_tg())
    assert response.status_code == 200
    body = response.json()
    names = [m["name"] for m in body["members"]]
    assert any("Ali" in name for name in names)
    ali = next(m for m in body["members"] if m["xp"] == 90)
    assert ali["streak"] == 3
    assert set(body["leaderboard"].keys()) >= {"today", "week", "all"}
    assert body["recent_days"][0]["date"] == "2026-08-20"
    assert body["recent_days"][0]["champion"]
    assert body["welcome"]["enabled"] is True


def test_user_group_detail_returns_real_sections(client, seeded_group):
    response = client.get("/api/groups/-100det", headers=_tg(501))
    assert response.status_code == 200
    body = response.json()
    assert body["group"]["member_count"] == 1
    assert body["members"][0]["user_id"] == "501"
    assert body["activity"][0]["date"] == "2026-08-20"
    assert body["challenges"][0]["status"] == "active"


def test_group_detail_404_for_unknown_group(client, seeded_group):
    assert client.get("/api/admin/groups/-999/detail", headers=_tg()).status_code == 404


def test_test_welcome_queues_outbox_and_audits(client, seeded_group):
    response = client.post("/api/admin/groups/-100det/test-welcome", headers=_tg())
    assert response.status_code == 200
    assert response.json()["queued"] is True
    outbox = seeded_group  # placeholder to keep fixture reference alive
    import backend.main as habitflow

    queued = habitflow.data.get("group_outbox", [])
    assert queued and queued[-1]["chat_id"] == "-100det"
    actions = [e["action"] for e in habitflow.data.get("audit_log", [])]
    assert "group.test_welcome" in actions
    # engine tick drains the outbox afterwards — simulate that:
    habitflow.data.pop("group_outbox")
    _ = outbox


def test_moderator_cannot_send_test_welcome(client, monkeypatch, seeded_group):
    monkeypatch.setenv("MODERATOR_IDS", "777")
    response = client.post("/api/admin/groups/-100det/test-welcome",
                           headers=_tg(777))
    assert response.status_code == 403


# ---------------------------------------------------------------------------
# onboarding persistence
# ---------------------------------------------------------------------------

def test_onboarding_complete_and_status(client, monkeypatch):
    import backend.main as habitflow

    monkeypatch.delenv("SUPER_ADMIN_IDS", raising=False)
    habitflow.data["users"].setdefault("8000", {"display_name": "New"})
    headers = _tg(8000)
    status = client.get("/api/onboarding/status", headers=headers).json()
    assert status["done"] is False

    done = client.post("/api/onboarding/complete", json={"goal": "code"},
                       headers=headers)
    assert done.json()["ok"] is True
    again = client.post("/api/onboarding/complete", json={"goal": "code"},
                        headers=headers)
    assert again.json()["already_done"] is True

    status = client.get("/api/onboarding/status", headers=headers).json()
    assert status["done"] is True and status["goal"] == "code"


def test_bot_tutorial_counts_as_onboarding_done(client):
    import backend.main as habitflow

    habitflow.data["users"].setdefault("8001", {
        "display_name": "Old", "tutorial_completed": True})
    status = client.get("/api/onboarding/status", headers=_tg(8001)).json()
    assert status["done"] is True
