"""Native (Android) Google sign-in via ID token.

The Android client mints an ID token with Credential Manager and posts it to
``/api/auth/google/token``. These tests pin the security contract: the token
must be signed for one of *our* client IDs, issued by Google, and unexpired
before a session is handed out.
"""
from __future__ import annotations

import uuid

import pytest
from fastapi.testclient import TestClient

from backend import api
from backend.api import app

WEB_CLIENT = "web-client.apps.googleusercontent.com"
ANDROID_CLIENT = "android-client.apps.googleusercontent.com"


@pytest.fixture(autouse=True)
def google_env(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", WEB_CLIENT)
    monkeypatch.setenv("GOOGLE_ANDROID_CLIENT_ID", ANDROID_CLIENT)
    monkeypatch.delenv("GOOGLE_CLIENT_SECRET", raising=False)


class _Resp:
    def __init__(self, status_code: int, payload: dict):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return self._payload


class _Client:
    def __init__(self, response: _Resp):
        self._response = response

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def get(self, *_args, **_kwargs):
        return self._response


def _install_tokeninfo(monkeypatch, status_code: int, payload: dict) -> None:
    monkeypatch.setattr(
        api.httpx, "Client", lambda **_kwargs: _Client(_Resp(status_code, payload))
    )


def _claims(**overrides) -> dict:
    claims = {
        "iss": "https://accounts.google.com",
        "aud": WEB_CLIENT,
        "sub": f"sub-{uuid.uuid4().hex[:10]}",
        "email": f"{uuid.uuid4().hex[:8]}@example.com",
        "email_verified": "true",
        "name": "Google Native",
        "exp": int(api.time()) + 600,
    }
    claims.update(overrides)
    return claims


def test_unconfigured_deployment_rejects_token_login(monkeypatch):
    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
    monkeypatch.delenv("GOOGLE_ANDROID_CLIENT_ID", raising=False)
    response = TestClient(app).post("/api/auth/google/token", json={"id_token": "x" * 40})
    assert response.status_code == 404


def test_valid_token_creates_session_and_account(monkeypatch):
    claims = _claims()
    _install_tokeninfo(monkeypatch, 200, claims)
    client = TestClient(app)
    response = client.post("/api/auth/google/token", json={"id_token": "a" * 40})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["authenticated"] is True
    assert body["user"]["id"] == f"google:{claims['sub']}"
    assert body["user"]["name"] == "Google Native"

    # The returned cookie is a real session.
    session = client.get("/api/auth/session")
    assert session.status_code == 200
    assert session.json()["user"]["id"] == f"google:{claims['sub']}"

    stored = api.habitflow.data["users"][f"google:{claims['sub']}"]
    assert stored["google_auth"]["sub"] == claims["sub"]
    assert stored["email"] == claims["email"]


def test_android_client_id_is_accepted(monkeypatch):
    _install_tokeninfo(monkeypatch, 200, _claims(aud=ANDROID_CLIENT))
    response = TestClient(app).post("/api/auth/google/token", json={"id_token": "b" * 40})
    assert response.status_code == 200, response.text


def test_token_for_another_app_is_rejected(monkeypatch):
    _install_tokeninfo(monkeypatch, 200, _claims(aud="someone-else.apps.googleusercontent.com"))
    response = TestClient(app).post("/api/auth/google/token", json={"id_token": "c" * 40})
    assert response.status_code == 401


def test_wrong_issuer_is_rejected(monkeypatch):
    _install_tokeninfo(monkeypatch, 200, _claims(iss="https://evil.example.com"))
    response = TestClient(app).post("/api/auth/google/token", json={"id_token": "d" * 40})
    assert response.status_code == 401


def test_expired_token_is_rejected(monkeypatch):
    _install_tokeninfo(monkeypatch, 200, _claims(exp=int(api.time()) - 1))
    response = TestClient(app).post("/api/auth/google/token", json={"id_token": "e" * 40})
    assert response.status_code == 401


def test_unverified_email_is_rejected(monkeypatch):
    _install_tokeninfo(monkeypatch, 200, _claims(email_verified=False))
    response = TestClient(app).post("/api/auth/google/token", json={"id_token": "f" * 40})
    assert response.status_code == 401


def test_tokeninfo_failure_is_rejected(monkeypatch):
    _install_tokeninfo(monkeypatch, 400, {"error": "invalid_token"})
    response = TestClient(app).post("/api/auth/google/token", json={"id_token": "g" * 40})
    assert response.status_code == 401


def test_repeat_sign_in_reuses_the_same_account(monkeypatch):
    claims = _claims()
    _install_tokeninfo(monkeypatch, 200, claims)
    first = TestClient(app).post("/api/auth/google/token", json={"id_token": "h" * 40})
    second = TestClient(app).post("/api/auth/google/token", json={"id_token": "i" * 40})
    assert first.status_code == second.status_code == 200
    assert first.json()["user"]["id"] == second.json()["user"]["id"]
    matches = [
        uid for uid, user in api.habitflow.data["users"].items()
        if isinstance(user, dict) and (user.get("google_auth") or {}).get("sub") == claims["sub"]
    ]
    assert matches == [f"google:{claims['sub']}"]
