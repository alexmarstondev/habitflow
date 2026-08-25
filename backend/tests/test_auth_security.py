"""Telegram WebApp initData validation — the exact production auth path."""
from __future__ import annotations

import hashlib
import hmac
import json
import time
from urllib.parse import urlencode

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
