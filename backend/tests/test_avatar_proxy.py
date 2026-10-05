"""Avatar proxy tests — verifies the real fix for broken leaderboard avatars.

The old behaviour served Telegram's *temporary, token-bearing* photo_url, which
expires and leaks the bot token. The proxy re-resolves a fresh, stable URL via
the Bot API and serves it through an authenticated /api/avatar/{user_id} route,
so avatars keep working and the token never reaches the browser.
"""
import json
import base64

import pytest
from unittest.mock import patch

from fastapi.testclient import TestClient

TEST_BOT_TOKEN = "7000000001:TESTTOKEN-fake-for-tests-only"


def make_init_data(bot_token: str, user_id: int) -> str:
    import hashlib
    import hmac
    import time
    from urllib.parse import urlencode

    params = {
        "auth_date": str(int(time.time())),
        "query_id": "AAF9tE0aAAAAAHX7",
        "user": json.dumps({"id": user_id, "first_name": "T", "username": "t"}),
    }
    data_check_string = "\n".join(f"{k}={v}" for k, v in sorted(params.items()))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    params["hash"] = hmac.new(secret, data_check_string.encode(), hashlib.sha256).hexdigest()
    return urlencode(params)


def _tg(client: TestClient, user_id: int) -> dict:
    return {"Authorization": f"tma {make_init_data(TEST_BOT_TOKEN, user_id)}"}


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("DEBUG", "true")
    monkeypatch.setenv("BOT_TOKEN", TEST_BOT_TOKEN)
    import backend.api as api_module

    return TestClient(api_module.app)


class _FakeResp:
    def __init__(self, payload: str | bytes, content_type: str = "application/json"):
        self._payload = payload.encode() if isinstance(payload, str) else payload
        self.headers = type("Headers", (), {"get_content_type": lambda _self: content_type})()

    def read(self):
        return self._payload

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def _urlopen_with_photo(url: str, timeout=None):
    if "getUserProfilePhotos" in url:
        return _FakeResp(json.dumps({"ok": True, "result": {"photos": [[{"file_id": "F1"}]]}}))
    if "getFile" in url:
        return _FakeResp(json.dumps({"ok": True, "result": {"file_path": "photos/F1.jpg"}}))
    if "file/" in url:
        return _FakeResp(b"image-bytes", content_type="image/jpeg")
    raise AssertionError(f"unexpected url {url}")


def _urlopen_without_photo(url: str, timeout=None):
    if "getUserProfilePhotos" in url:
        return _FakeResp(json.dumps({"ok": True, "result": {"photos": []}}))
    raise AssertionError(f"unexpected url {url}")


def test_avatar_proxy_streams_fresh_image_without_token_url(client):
    import backend.api as api_module
    import backend.main as habitflow

    api_module._AVATAR_CACHE.clear()
    api_module._AVATAR_FAIL_UNTIL.clear()
    habitflow.data["users"]["123"] = {
        "display_name": "A", "xp_total": 10, "days": {}, "habits": [],
        "photo_url": "https://api.telegram.org/file/botEXPIRED/old.jpg",
    }

    with patch("backend.api.urlopen", _urlopen_with_photo):
        r = client.get("/api/avatar/123", headers=_tg(client, 123), follow_redirects=False)

    assert r.status_code == 200
    assert r.headers["content-type"] == "image/jpeg"
    assert r.content == b"image-bytes"
    assert "location" not in r.headers
    assert TEST_BOT_TOKEN not in str(r.headers)


def test_avatar_proxy_returns_404_when_telegram_has_no_photo(client):
    import backend.api as api_module
    import backend.main as habitflow

    api_module._AVATAR_CACHE.clear()
    api_module._AVATAR_FAIL_UNTIL.clear()
    habitflow.data["users"]["123"] = {
        "display_name": "A", "xp_total": 10, "days": {}, "habits": [],
        "photo_url": "https://api.telegram.org/file/botEXPIRED/old.jpg",
    }

    with patch("backend.api.urlopen", _urlopen_without_photo):
        r = client.get("/api/avatar/123", headers=_tg(client, 123), follow_redirects=False)

    assert r.status_code == 404


def test_leaderboard_serves_proxy_avatar_url_not_token(client):
    import backend.main as habitflow

    habitflow.data["users"]["123"] = {
        "display_name": "A", "xp_total": 50,
        "photo_url": "https://api.telegram.org/file/botSECRET/old.jpg",
    }

    r = client.get("/api/leaderboard", headers=_tg(client, 123))
    assert r.status_code == 200
    row = next(x for x in r.json()["leaderboard"] if x["user_id"] == "123")
    assert row["photo_url"] == "/api/avatar/123"


def test_leaderboard_avatar_is_null_when_user_has_no_photo(client):
    import backend.main as habitflow

    habitflow.data["users"]["555"] = {"display_name": "B", "xp_total": 50}

    r = client.get("/api/leaderboard", headers=_tg(client, 555))
    assert r.status_code == 200
    row = next(x for x in r.json()["leaderboard"] if x["user_id"] == "555")
    assert row["photo_url"] is None


def test_me_serves_proxy_avatar_url(client):
    import backend.main as habitflow

    habitflow.data["users"]["123"] = {
        "display_name": "A", "xp_total": 50, "days": {}, "habits": [],
        "photo_url": "https://api.telegram.org/file/botSECRET/old.jpg",
    }

    r = client.get("/api/me", headers=_tg(client, 123))
    assert r.status_code == 200
    assert r.json()["photo_url"] == "/api/avatar/123"


def test_profile_accepts_and_serves_custom_photo_url(client):
    response = client.patch("/api/me", headers=_tg(client, 123), json={
        "display_name": "New Name", "photo_url": "https://images.example/avatar.png",
        "avatar_icon": "",
    })
    assert response.status_code == 200, response.text
    assert response.json()["photo_url"] == "https://images.example/avatar.png"
    profile = client.get("/api/me", headers=_tg(client, 123))
    assert profile.json()["custom_avatar_url"] == "https://images.example/avatar.png"


def test_profile_avatar_upload_persists_and_is_served(client):
    payload = b"\x89PNG\r\n\x1a\n" + b"fake-image-data"
    response = client.patch("/api/me", headers=_tg(client, 124), json={
        "display_name": "Uploader", "photo_upload": base64.b64encode(payload).decode(),
        "avatar_icon": "",
    })
    assert response.status_code == 200, response.text
    image_url = response.json()["photo_url"]
    image = client.get(image_url, headers=_tg(client, 124))
    assert image.status_code == 200
    assert image.headers["content-type"] == "image/png"
    assert image.content == payload
