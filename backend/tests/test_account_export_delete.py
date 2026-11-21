"""Data export and account deletion (Play privacy requirements).

These endpoints must never leak or delete another user's data, and deletion must
be an explicit, re-authenticated act.
"""
from __future__ import annotations

import uuid

import pytest
from fastapi.testclient import TestClient

from backend import api
from backend.api import app
from backend.services import accounts as acct


@pytest.fixture(autouse=True)
def bot_username(monkeypatch):
    monkeypatch.setenv("BOT_USERNAME", "test_zentra_bot")


@pytest.fixture(autouse=True)
def isolate_store():
    """The session shares one data dir; restore the collections we touch."""
    data = api.habitflow.data
    keys = ("users", "sessions", "groups", "google_oauth_states", "audit_log")
    snapshot = {key: __import__("copy").deepcopy(data.get(key)) for key in keys}
    yield
    for key, value in snapshot.items():
        if value is None:
            data.pop(key, None)
        else:
            data[key] = value


def uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def client_for(user_id: str) -> TestClient:
    client = TestClient(app)
    token = api._create_browser_session(user_id)
    client.cookies.set(api.SESSION_COOKIE, token)
    return client


def make_user(user_id: str, **extra) -> dict:
    user = {
        "display_name": "Test User",
        "habits": [],
        "days": {},
        "streaks": {},
        "created_at": "2026-01-01T00:00:00",
    }
    user.update(extra)
    api.habitflow.data.setdefault("users", {})[user_id] = user
    return user


def test_export_requires_authentication():
    response = TestClient(app).get("/api/account/export")
    assert response.status_code >= 400


def test_export_returns_only_own_profile_and_memberships():
    owner, other = uid("export-owner"), uid("export-other")
    make_user(owner, display_name="Owner")
    make_user(other, display_name="Other", secret="must-not-leak")
    api.habitflow.data.setdefault("groups", {})["-100"] = {
        "members": {owner: {"role": "member"}, other: {"role": "owner"}},
    }

    body = client_for(owner).get("/api/account/export").json()
    assert body["user_id"] == owner
    assert body["profile"]["display_name"] == "Owner"
    assert "secret" not in str(body)
    assert body["group_memberships"] == [
        {"group_id": "-100", "membership": {"role": "member"}}
    ]


def test_guest_cannot_export_or_delete():
    client = TestClient(app)
    client.post("/api/auth/guest", json={"display_name": "مهمان"})
    assert client.get("/api/account/export").status_code == 403
    assert client.request(
        "DELETE", "/api/account", json={"confirm": "DELETE"}
    ).status_code == 403


def test_delete_requires_explicit_confirmation():
    user_id = uid("confirm")
    make_user(user_id)
    response = client_for(user_id).request("DELETE", "/api/account", json={"confirm": ""})
    assert response.status_code == 400
    assert user_id in api.habitflow.data["users"]


def test_email_account_requires_correct_password():
    user_id = uid("email-delete")
    make_user(user_id, email_auth={"password_hash": acct.hash_password("rightpass1")})
    client = client_for(user_id)
    wrong = client.request(
        "DELETE", "/api/account", json={"confirm": "DELETE", "password": "wrongpass1"}
    )
    assert wrong.status_code == 403
    right = client.request(
        "DELETE", "/api/account", json={"confirm": "DELETE", "password": "rightpass1"}
    )
    assert right.status_code == 200
    assert user_id not in api.habitflow.data["users"]


def test_deletion_removes_own_sessions_and_membership_but_keeps_others():
    owner, other = uid("purge-owner"), uid("purge-other")
    make_user(owner)
    make_user(other, display_name="Survivor")
    client = client_for(owner)
    other_token = api._create_browser_session(other)
    api.habitflow.data.setdefault("groups", {})["-200"] = {
        "members": {owner: {"role": "member"}, other: {"role": "owner"}},
    }
    api.habitflow.data.setdefault("google_oauth_states", {})["state-1"] = {
        "user_id": owner, "mode": "login", "expires_at": int(api.time()) + 60,
    }
    api.habitflow.data.setdefault("google_oauth_states", {})["state-2"] = {
        "user_id": other, "mode": "login", "expires_at": int(api.time()) + 60,
    }

    assert client.request("DELETE", "/api/account", json={"confirm": "DELETE"}).status_code == 200

    assert owner not in api.habitflow.data["users"]
    assert other in api.habitflow.data["users"]
    assert api._user_from_session(other_token) == other
    assert "state-1" not in api.habitflow.data["google_oauth_states"]
    assert "state-2" in api.habitflow.data["google_oauth_states"]
    members = api.habitflow.data["groups"]["-200"]["members"]
    assert owner not in members and other in members
    assert any(
        row.get("target") == owner and row.get("action") == "account.deleted"
        for row in (api.habitflow.data.get("audit_log") or [])
        if isinstance(row, dict)
    )
