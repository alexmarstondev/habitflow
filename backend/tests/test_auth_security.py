"""Telegram WebApp initData validation — the exact production auth path."""
from __future__ import annotations

import hashlib
import hmac
import json
import time
from urllib.parse import parse_qs, urlencode, urlparse

import pytest


def make_init_data(bot_token: str, user_id: int = 424242, auth_date: int | None = None,
                   corrupt_hash: str | None = None) -> str:
    auth_date = auth_date or int(time.time())
    params = {
        "auth_date": str(auth_date),
        "query_id": "AAF9tE0aAAAAAHX7",
        "user": json.dumps({"id": user_id, "first_name": "Arsham", "username": "arsham"}),
    }
    data_check_string = "\n".join(f"{k}={v}" for k, v in sorted(params.items()))
    # Telegram spec: secret = HMAC_SHA256(key="WebAppData", data=bot_token)
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    computed = hmac.new(secret, data_check_string.encode(), hashlib.sha256).hexdigest()
    params["hash"] = corrupt_hash or computed
    return urlencode(params)


@pytest.fixture()
def with_bot_token(monkeypatch):
    token = "7000000001:TESTTOKEN-fake-for-tests-only"
    monkeypatch.setenv("BOT_TOKEN", token)
    return token


def _auth_header(init_data: str) -> str:
    return f"tma {init_data}"


def test_valid_init_data_authenticates(with_bot_token, monkeypatch):
    from backend.api import authenticated_user_id

    monkeypatch.delenv("DEBUG", raising=False)
    uid = authenticated_user_id(None, _auth_header(make_init_data(with_bot_token)), None)
    assert uid == 424242


def test_invalid_hash_rejected(with_bot_token):
    from fastapi import HTTPException
    from backend.api import authenticated_user_id

    bad = make_init_data(with_bot_token, corrupt_hash="0" * 64)
    with pytest.raises(HTTPException) as exc:
        authenticated_user_id(None, _auth_header(bad), None)
    assert exc.value.status_code == 401


def test_wrong_secret_derivation_rejected(with_bot_token):
    """Guards the historical bug: HMAC built with swapped key/data."""
    from fastapi import HTTPException
    from backend.api import authenticated_user_id

    auth_date = int(time.time())
    params = {
        "auth_date": str(auth_date),
        "user": json.dumps({"id": 1}),
    }
    dcs = "\n".join(f"{k}={v}" for k, v in sorted(params.items()))
    wrong_secret = hmac.new(with_bot_token.encode(), b"WebAppData", hashlib.sha256).digest()
    params["hash"] = hmac.new(wrong_secret, dcs.encode(), hashlib.sha256).hexdigest()
    from urllib.parse import urlencode

    with pytest.raises(HTTPException) as exc:
        authenticated_user_id(None, _auth_header(urlencode(params)), None)
    assert exc.value.status_code == 401


def test_expired_auth_date_rejected(with_bot_token):
    from fastapi import HTTPException
    from backend.api import authenticated_user_id

    stale = int(time.time()) - 60 * 60 * 25   # > 24h
    with pytest.raises(HTTPException) as exc:
        authenticated_user_id(None, _auth_header(make_init_data(with_bot_token, auth_date=stale)), None)
    assert exc.value.status_code == 401


def test_missing_authorization_rejected():
    from fastapi import HTTPException
    from backend.api import authenticated_user_id

    with pytest.raises(HTTPException) as exc:
        authenticated_user_id(None, None, None)
    assert exc.value.status_code == 401


def test_diag_endpoint_never_echoes_secrets(monkeypatch):
    from fastapi.testclient import TestClient
    from backend.api import app

    monkeypatch.setenv("BOT_TOKEN", "7000000001:TESTTOKEN-fake")
    client = TestClient(app)
    init_data = make_init_data("7000000001:TESTTOKEN-fake", user_id=555)

    response = client.post("/api/auth/diag", json={
        "has_webapp": True,
        "init_data": init_data,
    })
    body = response.json()
    raw = str(body)

    assert body["init_data_present"] is True
    assert body["init_data_valid"] is True
    assert body["authenticated"] is True
    assert body["user_id_present"] is True
    # nothing secret leaks back
    assert init_data not in raw
    assert "hash=" not in raw
    assert "TESTTOKEN" not in raw
    for key in ("telegram_webapp_detected", "session_active"):
        assert key in body


def test_google_oauth_start_uses_browser_bound_state(monkeypatch):
    from fastapi.testclient import TestClient
    from backend.api import GOOGLE_STATE_COOKIE, app

    monkeypatch.setenv("GOOGLE_CLIENT_ID", "fake-client-id.apps.googleusercontent.com")
    client = TestClient(app)
    response = client.get("/api/auth/google")
    assert response.status_code == 200
    url = response.json()["url"]
    state = parse_qs(urlparse(url).query)["state"][0]
    assert state
    assert client.cookies.get(GOOGLE_STATE_COOKIE) == state

    callback = client.get(
        "/api/auth/google/callback",
        params={"code": "attacker-code", "state": "wrong-state"},
        follow_redirects=False,
    )
    assert callback.status_code == 307
    assert "auth_error=google_state" in callback.headers["location"]


def test_google_oauth_callback_sets_session_on_returned_redirect(monkeypatch):
    from fastapi.testclient import TestClient
    from backend import api
    from backend.api import GOOGLE_STATE_COOKIE, app

    monkeypatch.setenv("GOOGLE_CLIENT_ID", "fake-client-id.apps.googleusercontent.com")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "fake-secret")
    client = TestClient(app)
    start = client.get("/api/auth/google")
    state = parse_qs(urlparse(start.json()["url"]).query)["state"][0]

    class FakeResponse:
        def __init__(self, payload):
            self._payload = payload

        def json(self):
            return self._payload

    class FakeClient:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def post(self, *_args, **_kwargs):
            return FakeResponse({"access_token": "access-token"})

        def get(self, *_args, **_kwargs):
            return FakeResponse({"sub": "123", "email": "google@example.com", "name": "Google User"})

    monkeypatch.setattr(api.httpx, "Client", lambda **_kwargs: FakeClient())
    callback = client.get(
        "/api/auth/google/callback",
        params={"code": "valid-code", "state": state},
        follow_redirects=False,
    )
    assert callback.status_code == 307
    assert "auth=google" in callback.headers["location"]
    assert "habitflow_session=" in callback.headers["set-cookie"]
    assert f"{GOOGLE_STATE_COOKIE}=" in callback.headers["set-cookie"]


def test_google_link_merges_existing_google_account_into_telegram_account(monkeypatch):
    from fastapi.testclient import TestClient
    from backend import api

    monkeypatch.setenv("GOOGLE_CLIENT_ID", "fake-client-id.apps.googleusercontent.com")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "fake-secret")
    target_uid = "987654321"
    source_uid = "google:merge-sub"
    api.habitflow.data.setdefault("users", {})[target_uid] = {
        "display_name": "Telegram", "habits": [], "days": {}, "xp_total": 3,
    }
    api.habitflow.data["users"][source_uid] = {
        "google_auth": {"sub": "merge-sub", "email": "merge@example.com"},
        "habits": [{"id": "google-habit"}], "days": {}, "xp_total": 11,
    }

    client = TestClient(api.app)
    token = api._create_browser_session(target_uid)
    client.cookies.set(api.SESSION_COOKIE, token)
    start = client.get("/api/auth/google?mode=link")
    state = client.cookies.get(api.GOOGLE_STATE_COOKIE)

    class FakeResponse:
        def __init__(self, payload):
            self._payload = payload

        def json(self):
            return self._payload

    class FakeClient:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def post(self, *_args, **_kwargs):
            return FakeResponse({"access_token": "access-token"})

        def get(self, *_args, **_kwargs):
            return FakeResponse({
                "sub": "merge-sub", "email": "merge@example.com", "name": "Merged Google",
            })

    monkeypatch.setattr(api.httpx, "Client", lambda **_kwargs: FakeClient())
    callback = client.get(
        "/api/auth/google/callback",
        params={"code": "valid-code", "state": state},
        follow_redirects=False,
    )

    assert callback.status_code == 307
    assert api.habitflow.data["users"][target_uid]["xp_total"] == 14
    assert api.habitflow.data["users"][target_uid]["habits"][0]["id"] == "google-habit"
    assert api.habitflow.data["users"][source_uid]["merged_into"] == target_uid


def test_avatar_proxy_cache_contains_bytes_not_token_url(monkeypatch):
    from backend import api

    token = "7000000001:TESTTOKEN-fake"
    monkeypatch.setenv("BOT_TOKEN", token)
    api._AVATAR_CACHE.clear()
    api._AVATAR_FAIL_UNTIL.clear()

    class FakeHeaders:
        def get_content_type(self):
            return "image/png"

    class FakeResponse:
        headers = FakeHeaders()

        def __init__(self, body):
            self.body = body

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def read(self):
            return self.body

    responses = iter([
        FakeResponse(json.dumps({"result": {"photos": [[{"file_id": "file-id"}]]}}).encode()),
        FakeResponse(json.dumps({"result": {"file_path": "photos/avatar.png"}}).encode()),
        FakeResponse(b"png-bytes"),
    ])
    monkeypatch.setattr(api, "urlopen", lambda *_args, **_kwargs: next(responses))

    avatar = api._resolve_telegram_avatar(42)
    assert avatar == (b"png-bytes", "image/png")
    assert token.encode() not in avatar[0]
    assert all(token not in str(value) for value in api._AVATAR_CACHE[42][1:])
