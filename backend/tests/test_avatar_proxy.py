"""Avatar proxy tests — verifies the real fix for broken leaderboard avatars.

The old behaviour served Telegram's *temporary, token-bearing* photo_url, which
expires and leaks the bot token. The proxy re-resolves a fresh, stable URL via
the Bot API and serves it through an authenticated /api/avatar/{user_id} route,
so avatars keep working and the token never reaches the browser.
"""
import json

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
    body = r.json()
    row = next(x for x in [*body["top3"], *body["window"]] if x["user_id"] == "123")
    assert row["photo_url"] == "/api/avatar/123"


def test_leaderboard_avatar_is_null_when_user_has_no_photo(client):
    import backend.main as habitflow

    habitflow.data["users"]["555"] = {"display_name": "B", "xp_total": 50}

    r = client.get("/api/leaderboard", headers=_tg(client, 555))
    assert r.status_code == 200
    body = r.json()
    row = next(x for x in [*body["top3"], *body["window"]] if x["user_id"] == "555")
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


def test_profile_save_accepts_the_proxy_echo(client):
    """The edit form echoes GET /api/me's photo_url. For a Telegram photo that
    is this server's own /api/avatar/{id} proxy — the ^https:// check used to
    reject it, so every profile save (display name included) failed with 422
    for Telegram users. The echo must be accepted and must not overwrite the
    raw Telegram URL the proxy route resolves from."""
    import backend.main as habitflow

    habitflow.data["users"]["123"] = {
        "display_name": "A", "xp_total": 50, "days": {}, "habits": [],
        "photo_url": "https://api.telegram.org/file/botSECRET/old.jpg",
    }

    r = client.patch(
        "/api/me",
        json={"display_name": "Renamed", "photo_url": "/api/avatar/123", "avatar_icon": ""},
        headers=_tg(client, 123),
    )
    assert r.status_code == 200, r.text
    user = habitflow.load_data()["users"]["123"]
    assert user["display_name"] == "Renamed"
    assert user["photo_url"] == "https://api.telegram.org/file/botSECRET/old.jpg"
    assert r.json()["photo_url"] == "/api/avatar/123"


def test_profile_save_still_rejects_non_https_photo(client):
    """The https rule itself is unchanged for real user input."""
    import backend.main as habitflow

    habitflow.data["users"]["123"] = {"display_name": "A", "xp_total": 50, "days": {}, "habits": []}

    r = client.patch(
        "/api/me",
        json={"display_name": "A", "photo_url": "javascript:alert(1)", "avatar_icon": ""},
        headers=_tg(client, 123),
    )
    assert r.status_code == 422


def test_remove_avatar_clears_the_telegram_photo_too(client):
    """حذف تصویر must clear the Telegram photo as well — otherwise /api/me
    re-serves the proxy on the very next request and the button is a no-op."""
    import backend.main as habitflow

    habitflow.data["users"]["123"] = {
        "display_name": "A", "xp_total": 50, "days": {}, "habits": [],
        "photo_url": "https://api.telegram.org/file/botSECRET/old.jpg",
    }

    r = client.delete("/api/profile/avatar", headers=_tg(client, 123))
    assert r.status_code == 200
    assert "photo_url" not in habitflow.load_data()["users"]["123"]
    assert client.get("/api/me", headers=_tg(client, 123)).json()["photo_url"] is None
