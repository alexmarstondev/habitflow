"""Bot Management Center: group permissions, Tag Everyone, moderation engine,
bot status + admin analytics. All real (no fake toggles)."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

TEST_BOT_TOKEN = "7000000001:TESTTOKEN-fake-for-tests-only"


def make_init_data(user_id: int) -> str:
    import hashlib
    import hmac
    import json
    import time
    from urllib.parse import urlencode

    params = {
        "auth_date": str(int(time.time())),
        "query_id": "AAF9tE0aAAAAAHX7",
        "user": json.dumps({"id": user_id, "first_name": "T", "username": "t"}),
    }
    dcs = "\n".join(f"{k}={v}" for k, v in sorted(params.items()))
    secret = hmac.new(b"WebAppData", TEST_BOT_TOKEN.encode(), hashlib.sha256).digest()
    params["hash"] = hmac.new(secret, dcs.encode(), hashlib.sha256).hexdigest()
    return urlencode(params)


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("DEBUG", "true")
    monkeypatch.setenv("BOT_TOKEN", TEST_BOT_TOKEN)
    monkeypatch.setenv("SUPER_ADMIN_IDS", "42")
    return TestClient(__import__("backend.api", fromlist=["app"]).app)


@pytest.fixture()
def auth_headers():
    return {"Authorization": "tma " + make_init_data(42)}


@pytest.fixture()
def seeded_group():
    import backend.main as habitflow

    habitflow.data["groups"]["-100det"] = {
        "id": "-100det", "title": "Arena", "active": True,
        "timezone": "Asia/Tehran", "deadline": "23:00",
        "members": {
            "501": {"status": "active", "source": "join", "first_name": "Ali",
                    "username": "ali", "total_misses": 1},
            "502": {"status": "active", "source": "auto", "first_name": "Sara",
                    "username": "sara"},
        },
        "days": {},
    }
    habitflow.data["users"]["501"] = {"display_name": "Ali", "xp_total": 90,
                                      "checkin_streak_current": 3}
    return habitflow.data["groups"]["-100det"]


def test_tag_everyone_requires_feature_enabled(client, auth_headers, seeded_group):
    r = client.post("/api/admin/groups/-100det/tag-everyone",
                    headers=auth_headers, json={"message": "hi"})
    assert r.status_code == 403


def test_tag_everyone_queues_and_rate_limits(client, auth_headers, seeded_group):
    import backend.main as habitflow
    from backend.services.admin_auth import set_group_feature

    set_group_feature(habitflow.data, seeded_group, "tag_everyone", True)
    r = client.post("/api/admin/groups/-100det/tag-everyone",
                    headers=auth_headers, json={"message": "assembly!"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["estimated_members"] == 2
    assert body["messages"] >= 1
    assert any(o.get("chat_id") == "-100det" for o in habitflow.data["group_outbox"])

    r2 = client.post("/api/admin/groups/-100det/tag-everyone",
                     headers=auth_headers, json={})
    assert r2.status_code == 429


def test_moderation_defaults_off(client, auth_headers, seeded_group):
    detail = client.get("/api/admin/groups/-100det/detail", headers=auth_headers).json()
    assert detail["moderation"]["enabled"] is False
    assert detail["moderation"]["link_filter"] is False
    assert detail["goodbye"]["enabled"] is False
    assert detail["tag"]["mention_new_member"] is False


def test_moderation_settings_persist(client, auth_headers, seeded_group):
    patch = client.patch(
        "/api/admin/groups/-100det",
        headers=auth_headers,
        json={"moderation": {"enabled": True, "link_filter": True, "action": "warn"},
              "goodbye_enabled": True, "tag_mention_new_member": True},
    )
    assert patch.status_code == 200, patch.text
    detail = client.get("/api/admin/groups/-100det/detail", headers=auth_headers).json()
    assert detail["moderation"]["enabled"] is True
    assert detail["moderation"]["link_filter"] is True
    assert detail["moderation"]["action"] == "warn"
    assert detail["goodbye"]["enabled"] is True
    assert detail["tag"]["mention_new_member"] is True


def test_bot_status_and_analytics_endpoints(client, auth_headers):
    bot = client.get("/api/admin/bot", headers=auth_headers)
    assert bot.status_code == 200
    for key in ("bot_started", "username", "connected_groups", "messages_processed",
                "commands_processed", "errors", "uptime_seconds", "active_users_today"):
        assert key in bot.json()
    analytics = client.get("/api/admin/analytics", headers=auth_headers)
    assert analytics.status_code == 200
    for key in ("today_active_users", "new_users", "completions_today", "top_groups",
                "top_users", "moderation_events", "welcome_messages", "tag_operations"):
        assert key in analytics.json()


def test_moderation_engine_flags_link_spam():
    import backend.main as habitflow
    from backend.services.group_extras import ensure_group_extras

    group = {"id": "-1", "members": {}}
    ensure_group_extras(group)
    group["moderation"]["enabled"] = True
    group["moderation"]["link_filter"] = True

    class Msg:
        chat_id = -1
        text = "buy now http://spam.example"

    class User:
        id = 7

    reason = habitflow._moderation_should_act(group, Msg(), User(), group["moderation"])
    assert reason == "link"

    group["moderation"]["link_filter"] = False
    assert habitflow._moderation_should_act(group, Msg(), User(), group["moderation"]) is None


def test_moderation_engine_caps_spam():
    import backend.main as habitflow
    from backend.services.group_extras import ensure_group_extras

    group = {"id": "-1", "members": {}}
    ensure_group_extras(group)
    group["moderation"]["enabled"] = True
    group["moderation"]["caps_spam"] = True

    class Msg:
        chat_id = -1
        text = "STOP YELLING AT ME RIGHT NOW PLEASE"

    class User:
        id = 7

    assert habitflow._moderation_should_act(group, Msg(), User(), group["moderation"]) == "caps"
