"""Guest mode and Google OAuth endpoints (gated on environment config)."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from backend.api import app


@pytest.fixture(autouse=True)
def clear_admin_identity_env(monkeypatch):
    for var in ("ADMIN_IDS", "SUPER_ADMIN_IDS", "ADMIN_ID", "ADMIN_CHAT_ID",
                "ADMIN_REPORT_CHAT_ID", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"):
        monkeypatch.delenv(var, raising=False)


def test_guest_login_creates_session_and_is_persisted():
    client = TestClient(app)
    resp = client.post("/api/auth/guest", json={"display_name": "مهمان تست"})
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["authenticated"] is True
    assert str(body["user"]["id"]).startswith("guest:")
    assert body["user"]["guest"] is True

    # The session cookie authenticates subsequent requests.
    session = client.get("/api/auth/session")
    assert session.status_code == 200
    user = session.json()["user"]
    assert str(user["id"]).startswith("guest:")
    assert user["name"] == "مهمان تست"


def test_google_oauth_unconfigured_returns_404():
    client = TestClient(app)
    resp = client.get("/api/auth/google")
    assert resp.status_code == 404


def test_google_oauth_configured_returns_auth_url(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "fake-client-id.apps.googleusercontent.com")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "fake-secret")
    client = TestClient(app)
    resp = client.get("/api/auth/google")
    assert resp.status_code == 200
    url = resp.json()["url"]
    assert "accounts.google.com" in url
    assert "client_id=fake-client-id" in url
    assert "redirect_uri=" in url
