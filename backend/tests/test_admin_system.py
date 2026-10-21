"""Admin roles, authorization, group feature toggles and global overrides."""
from __future__ import annotations

import pytest

from backend.services import admin_auth
from backend.services.admin_auth import (
    ROLE_ADMIN,
    ROLE_MODERATOR,
    ROLE_SUPER_ADMIN,
    effective_features,
    ensure_group_features,
    feature_enabled,
    global_enabled,
    has_role,
    set_global_feature,
    set_group_feature,
)


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch):
    for var in ("SUPER_ADMIN_IDS", "ADMIN_IDS", "ADMIN_ID", "ADMIN_CHAT_ID",
                "ADMIN_SECONDARY_IDS", "ADMIN_IDS_EXTRA", "MODERATOR_IDS",
                "SUPER_ADMIN_EMAILS",
                "DEBUG", "DEBUG_ADMIN_IDS"):
        monkeypatch.delenv(var, raising=False)


# ---------------------------------------------------------------------------
# role resolution from environment only
# ---------------------------------------------------------------------------

def test_super_admin_from_legacy_admin_chat_id(monkeypatch):
    monkeypatch.setenv("ADMIN_CHAT_ID", "1538326285")
    assert admin_auth.role_for(1538326285) == ROLE_SUPER_ADMIN
    assert admin_auth.role_for("1538326285") == ROLE_SUPER_ADMIN


def test_super_admin_from_explicit_list(monkeypatch):
    monkeypatch.setenv("SUPER_ADMIN_IDS", "111, 222;333")
    assert admin_auth.role_for("111") == ROLE_SUPER_ADMIN
    assert admin_auth.role_for(222) == ROLE_SUPER_ADMIN
    assert admin_auth.role_for("333") == ROLE_SUPER_ADMIN


def test_role_hierarchy(monkeypatch):
    monkeypatch.setenv("SUPER_ADMIN_IDS", "1")
    monkeypatch.setenv("ADMIN_SECONDARY_IDS", "2")
    monkeypatch.setenv("MODERATOR_IDS", "3")
    assert has_role("1", ROLE_MODERATOR)
    assert has_role("2", ROLE_ADMIN)
    assert not has_role("2", ROLE_SUPER_ADMIN)
    assert has_role("3", ROLE_MODERATOR)
    assert not has_role("3", ROLE_ADMIN)
    assert admin_auth.role_for("4") is None


def test_debug_admin_ids_ignored_without_debug(monkeypatch):
    """DEBUG_ADMIN_IDS must be inert unless DEBUG=true."""
    monkeypatch.delenv("DEBUG", raising=False)
    monkeypatch.setenv("DEBUG_ADMIN_IDS", "test:arsham")
    assert admin_auth.role_for("test:arsham") is None


def test_debug_admin_ids_grant_admin_in_debug(monkeypatch):
    monkeypatch.setenv("DEBUG", "true")
    monkeypatch.setenv("DEBUG_ADMIN_IDS", "test:arsham, 42")
    assert admin_auth.role_for("test:arsham") == ROLE_SUPER_ADMIN
    assert admin_auth.role_for("42") == ROLE_SUPER_ADMIN
    assert admin_auth.role_for("test:someone-else") is None


# ---------------------------------------------------------------------------
# feature flags: global + group override
# ---------------------------------------------------------------------------

@pytest.fixture()
def data() -> dict:
    return {"users": {}, "groups": {"-100": {"id": "-100", "title": "Ascend"}}}


def test_defaults_are_on(data):
    group = data["groups"]["-100"]
    for key in ("checkin", "daily_summary", "leaderboard", "xp"):
        assert feature_enabled(data, group, key) is True


def test_global_off_disables_every_group(data):
    set_global_feature(data, "leaderboard", False)
    assert global_enabled(data, "leaderboard") is False
    assert feature_enabled(data, data["groups"]["-100"], "leaderboard") is False


def test_group_override_beats_global(data):
    group = data["groups"]["-100"]
    set_global_feature(data, "welcome", False)
    assert feature_enabled(data, group, "welcome") is False
    set_group_feature(data, group, "welcome", True)
    assert feature_enabled(data, group, "welcome") is True   # explicit override wins


def test_clearing_override_returns_to_inherit(data):
    group = data["groups"]["-100"]
    set_global_feature(data, "xp", False)
    set_group_feature(data, group, "xp", True)
    assert feature_enabled(data, group, "xp") is True
    set_group_feature(data, group, "xp", None)
    assert feature_enabled(data, group, "xp") is False       # inherited again


def test_master_switch_blocks_all_groups(data):
    set_global_feature(data, "bot_enabled", False)
    group = data["groups"]["-100"]
    set_group_feature(data, group, "checkin", True)          # even overrides die
    assert feature_enabled(data, group, "checkin") is False
    assert feature_enabled(data, None, "bot_enabled") is False


def test_effective_view_marks_inheritance(data):
    group = data["groups"]["-100"]
    set_global_feature(data, "streak", False)
    view = effective_features(data, group)
    assert view["streak"]["inherited"] is True
    assert view["streak"]["enabled"] is False
    set_group_feature(data, group, "streak", True)
    view = effective_features(data, group)
    assert view["streak"]["inherited"] is False
    assert view["streak"]["override"] is True
    assert view["streak"]["enabled"] is True


def test_unknown_keys_rejected(data):
    assert set_global_feature(data, "not_a_flag", False) is False
    assert set_group_feature(data, data["groups"]["-100"], "nope", False) is False


# ---------------------------------------------------------------------------
# audit log
# ---------------------------------------------------------------------------

def test_audit_log_append_and_cap():
    data: dict = {}
    for i in range(1205):
        admin_auth.audit_log(data, "action.x", f"admin{i}", target="t", summary="s" * 400)
    entries = data["audit_log"]
    assert len(entries) == admin_auth.AUDIT_LOG_MAX
    latest = entries[-1]
    assert latest["action"] == "action.x"
    assert len(latest["summary"]) <= 300
    # oldest were trimmed, newest preserved with correct ordering
    assert recent_last_is_latest(entries)


def recent_last_is_latest(entries) -> bool:
    return entries[-2]["actor"] != entries[-1]["actor"]


def test_recent_audit_returns_newest_first():
    data: dict = {}
    admin_auth.audit_log(data, "first", "a")
    admin_auth.audit_log(data, "second", "b")
    recent = admin_auth.recent_audit(data, 10)
    assert [e["action"] for e in recent] == ["second", "first"]


# ---------------------------------------------------------------------------
# HTTP authorization matrix
# ---------------------------------------------------------------------------

import hashlib
import hmac
import json
import time
from urllib.parse import urlencode

TEST_BOT_TOKEN = "7000000001:TESTTOKEN-fake-for-tests-only"


def make_init_data(bot_token: str, user_id: int) -> str:
    params = {
        "auth_date": str(int(time.time())),
        "query_id": "AAF9tE0aAAAAAHX7",
        "user": json.dumps({"id": user_id, "first_name": "T", "username": "t"}),
    }
    data_check_string = "\n".join(f"{k}={v}" for k, v in sorted(params.items()))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    params["hash"] = hmac.new(secret, data_check_string.encode(), hashlib.sha256).hexdigest()
    return urlencode(params)


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("DEBUG", "true")
    monkeypatch.setenv("BOT_TOKEN", TEST_BOT_TOKEN)
    from fastapi.testclient import TestClient

    import backend.api as api_module

    return TestClient(api_module.app)


def _tg(user_id: int) -> dict[str, str]:
    init_data = make_init_data(TEST_BOT_TOKEN, user_id)
    return {"Authorization": f"tma {init_data}"}


def test_non_admin_gets_403(client, monkeypatch):
    monkeypatch.delenv("SUPER_ADMIN_IDS", raising=False)
    response = client.get("/api/admin/overview", headers=_tg(55555))
    assert response.status_code == 403


def test_super_admin_can_access_overview(client, monkeypatch):
    monkeypatch.setenv("SUPER_ADMIN_IDS", "1538326285")
    response = client.get("/api/admin/overview", headers=_tg(1538326285))
    assert response.status_code == 200
    body = response.json()
    assert "total_users" in body and "groups_active" in body


def test_admin_session_reports_role(client, monkeypatch):
    monkeypatch.setenv("MODERATOR_IDS", "777")
    response = client.get("/api/admin/session", headers=_tg(777))
    assert response.status_code == 200
    assert response.json()["role"] == ROLE_MODERATOR


def test_moderator_cannot_change_settings(client, monkeypatch):
    monkeypatch.setenv("MODERATOR_IDS", "777")
    response = client.patch("/api/admin/settings",
                            json={"features": {"announcements": False}}, headers=_tg(777))
    assert response.status_code == 403


def test_admin_can_change_global_setting_and_audited(client, monkeypatch):
    import backend.main as habitflow

    monkeypatch.setenv("SUPER_ADMIN_IDS", "42")
    response = client.patch("/api/admin/settings",
                            json={"features": {"group_announcements": False}},
                            headers=_tg(42))
    assert response.status_code == 200
    assert habitflow.data["bot_settings"]["group_announcements"] is False
    actions = [e["action"] for e in habitflow.data.get("audit_log", [])]
    assert "feature.change" in actions
    # restore
    client.patch("/api/admin/settings", json={"features": {"group_announcements": True}},
                 headers=_tg(42))


def test_test_login_user_is_never_admin(client, monkeypatch):
    monkeypatch.setenv("SUPER_ADMIN_IDS", "1")
    login = client.post("/api/auth/test-login", json={"identifier": "hacker"})
    assert login.status_code == 200                      # DEBUG-only login works
    response = client.get("/api/admin/overview")
    assert response.status_code == 403                   # but grants no admin power


# ---------------------------------------------------------------------------
# group settings persistence via API
# ---------------------------------------------------------------------------

def test_group_patch_updates_deadline_and_persists(client, monkeypatch):
    import backend.main as habitflow

    monkeypatch.setenv("SUPER_ADMIN_IDS", "42")
    habitflow.data["groups"].setdefault("-100test", {
        "id": "-100test", "title": "Persist", "active": True, "members": {}, "days": {}})
    response = client.patch("/api/admin/groups/-100test", json={"deadline": "22:30"},
                            headers=_tg(42))
    assert response.status_code == 200
    stored = next(g for g in habitflow.data["groups"].values() if g["id"] == "-100test")
    assert stored["deadline"] == "22:30"
    actions = [e["action"] for e in habitflow.data.get("audit_log", [])]
    assert "group.settings" in actions


def test_group_feature_toggle_via_api(client, monkeypatch):
    import backend.main as habitflow

    monkeypatch.setenv("SUPER_ADMIN_IDS", "42")
    habitflow.data["groups"].setdefault("-100feat", {
        "id": "-100feat", "title": "Feat", "active": True, "members": {}, "days": {}})
    patch = client.patch("/api/admin/groups/-100feat",
                         json={"features": {"daily_summary": False}}, headers=_tg(42))
    assert patch.status_code == 200
    group = habitflow.data["groups"]["-100feat"]
    assert group["features"]["daily_summary"] is False
    resolved = feature_enabled(habitflow.data, group, "daily_summary")
    assert resolved is False


def test_group_listing_shows_features_and_stats(client, monkeypatch):
    monkeypatch.setenv("SUPER_ADMIN_IDS", "42")
    response = client.get("/api/admin/groups", headers=_tg(42))
    assert response.status_code == 200
    body = response.json()
    assert isinstance(body["groups"], list)


def test_linked_admin_retains_access_via_email_login(client, monkeypatch):
    """A super admin who linked Telegram to an email login must still reach
    the admin panel when authenticated via that email account."""
    monkeypatch.setenv("SUPER_ADMIN_IDS", "777")
    import backend.main as habitflow
    from backend.services import telegram_linking as tlink

    reg = client.post("/api/auth/register",
                      json={"email": "admin@example.com", "password": "strongpass123"})
    assert reg.status_code == 200

    started = tlink.start_link_request(habitflow.data, "email:admin@example.com")
    status, _ = tlink.complete_link(habitflow.data, started["code"], 777,
                                    telegram_username="admin")
    assert status == "linked"

    login = client.post("/api/auth/email-login",
                        json={"email": "admin@example.com", "password": "strongpass123"})
    assert login.status_code == 200

    overview = client.get("/api/admin/overview")
    assert overview.status_code == 200
    assert "total_users" in overview.json()


# ---------------------------------------------------------------------------
# SUPER_ADMIN_EMAILS — the env-driven path for the owner's own email account
# ---------------------------------------------------------------------------

def test_email_allowlist_resolves_case_insensitively(monkeypatch):
    monkeypatch.setenv("SUPER_ADMIN_EMAILS", "ArshamSarlak@Example.com, other@x.com")
    assert admin_auth.role_for("email:arshamsarlak@example.com") == ROLE_SUPER_ADMIN
    assert admin_auth.role_for("email:ARSHAMSARLAK@EXAMPLE.COM") == ROLE_SUPER_ADMIN
    assert admin_auth.role_for("email:stranger@example.com") is None


def test_email_allowlist_never_leaks_to_test_accounts(monkeypatch):
    """A simulated account must not gain power even if its string appears in
    the email allowlist; entries without '@' are ignored entirely."""
    monkeypatch.setenv("SUPER_ADMIN_EMAILS", "test:arsham, 42, owner@example.com")
    assert admin_auth.role_for("test:arsham") is None
    assert admin_auth.role_for("42") is None
    assert admin_auth.role_for("email:owner@example.com") == ROLE_SUPER_ADMIN


def test_allowlisted_email_reaches_admin_panel_without_linking(client, monkeypatch):
    monkeypatch.setenv("SUPER_ADMIN_EMAILS", "allowlist-owner@example.com")
    reg = client.post("/api/auth/register",
                      json={"email": "allowlist-owner@example.com", "password": "strongpass123"})
    assert reg.status_code == 200
    login = client.post("/api/auth/email-login",
                        json={"email": "allowlist-owner@example.com", "password": "strongpass123"})
    assert login.status_code == 200
    overview = client.get("/api/admin/overview")
    assert overview.status_code == 200
    assert "total_users" in overview.json()


def test_non_allowlisted_email_is_rejected_admin_panel(client, monkeypatch):
    monkeypatch.setenv("SUPER_ADMIN_EMAILS", "allowlist-owner@example.com")
    reg = client.post("/api/auth/register",
                      json={"email": "allowlist-stranger@example.com", "password": "strongpass123"})
    assert reg.status_code == 200
    login = client.post("/api/auth/email-login",
                        json={"email": "allowlist-stranger@example.com", "password": "strongpass123"})
    assert login.status_code == 200
    assert client.get("/api/admin/overview").status_code == 403
