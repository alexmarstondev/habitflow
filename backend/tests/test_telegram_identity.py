"""Regression tests for the Telegram <-> Website identity flow.

Guarantees:
- The Telegram Mini App (tma initData), the Login Widget (hash) and the
  session cookie all resolve to the SAME canonical account.
- Linking a standalone numeric Telegram account to a web (email) account
  MERGES them instead of creating a duplicate / refusing with conflict.
- After linking, opening HabitFlow from Telegram routes to the linked web
  account (no orphan numeric account holding the user's data).
"""
from __future__ import annotations

import hashlib
import hmac
import json
import time
from urllib.parse import urlencode

import pytest

import backend.api as api_module
import backend.main as habitflow
from backend.services import telegram_linking as tlink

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
def isolated_data():
    saved = habitflow.data
    habitflow.data = {"users": {}, "groups": {}}
    yield habitflow.data
    habitflow.data = saved


def _link_numeric_to_email(data: dict, tg_id: int, email: str) -> None:
    """Simulate the desktop linking flow: web account requests a code, the bot
    confirms it for ``tg_id``."""
    # The web (email) account must already exist (linking starts from an
    # authenticated web session, exactly like production).
    data.setdefault("users", {})[f"email:{email}"] = {
        "display_name": email, "habits": [], "days": {},
    }
    started = tlink.start_link_request(data, f"email:{email}")
    status, _info = tlink.complete_link(data, started["code"], tg_id, telegram_username="t")
    assert status in ("linked", "already"), status


# ---------------------------------------------------------------------------
# canonical resolution
# ---------------------------------------------------------------------------

def test_get_user_resolves_merged_tombstone(isolated_data):
    # Pure telegram account exists; later linked to an email account.
    isolated_data["users"]["777"] = {"display_name": "TG", "xp_total": 10, "habits": [], "days": {}}
    _link_numeric_to_email(isolated_data, 777, "me@example.com")

    # The numeric key is now a tombstone pointing at the web account.
    tombstone = isolated_data["users"]["777"]
    assert tombstone.get("merged_into") == "email:me@example.com"
    assert "habits" not in tombstone

    # get_user(777) must return the canonical (email) account, not the tombstone.
    canonical = habitflow.get_user(777)
    assert canonical is isolated_data["users"]["email:me@example.com"]
    assert canonical.get("email_auth", {}).get("telegram_linked_id") == "777"


def test_no_duplicate_account_when_linking_existing_numeric(isolated_data):
    isolated_data["users"]["777"] = {
        "display_name": "TG", "xp_total": 50,
        "habits": [{"id": "h1", "name": "Read", "active": True}], "days": {},
    }
    _link_numeric_to_email(isolated_data, 777, "keep@example.com")

    # The web account absorbs the telegram data (single identity).
    web = isolated_data["users"]["email:keep@example.com"]
    assert web["xp_total"] == 50
    assert web["habits"] and web["habits"][0]["id"] == "h1"
    assert web.get("email_auth", {}).get("telegram_linked_id") == "777"

    # Only one primary account carries the data; the numeric key is a tombstone.
    assert "habits" not in isolated_data["users"]["777"]


def test_mini_app_auth_returns_canonical_linked_uid(monkeypatch, isolated_data):
    monkeypatch.setenv("BOT_TOKEN", TEST_BOT_TOKEN)
    isolated_data["users"]["777"] = {"display_name": "TG", "xp_total": 12, "habits": [], "days": {}}
    _link_numeric_to_email(isolated_data, 777, "app@example.com")

    init_data = make_init_data(TEST_BOT_TOKEN, 777)
    resolved = api_module.authenticated_user_id(None, f"tma {init_data}", None)
    assert resolved == "email:app@example.com"


def test_unlinked_telegram_stays_numeric_canonical(monkeypatch, isolated_data):
    monkeypatch.setenv("BOT_TOKEN", TEST_BOT_TOKEN)
    isolated_data["users"]["777"] = {"display_name": "TG", "xp_total": 9, "habits": [], "days": {}}

    init_data = make_init_data(TEST_BOT_TOKEN, 777)
    resolved = api_module.authenticated_user_id(None, f"tma {init_data}", None)
    assert resolved == 777
    # and get_user keeps operating on the numeric account
    assert habitflow.get_user(777) is isolated_data["users"]["777"]


def test_tma_and_login_widget_share_identity(monkeypatch, isolated_data):
    """Both Telegram auth mechanisms must resolve to the exact same account key."""
    monkeypatch.setenv("BOT_TOKEN", TEST_BOT_TOKEN)

    init_data = make_init_data(TEST_BOT_TOKEN, 4242)
    tma_uid = api_module.authenticated_user_id(None, f"tma {init_data}", None)

    # Login Widget payload uses the sha256(bot_token) secret scheme.
    lw = {
        "id": 4242, "first_name": "W", "last_name": "", "username": "w",
        "photo_url": "", "auth_date": int(time.time()),
    }
    data_check_string = "\n".join(
        f"{k}={v}" for k, v in sorted(lw.items()) if v not in ("", None)
    )
    secret = hashlib.sha256(TEST_BOT_TOKEN.encode()).digest()
    lw["hash"] = hmac.new(secret, data_check_string.encode(), hashlib.sha256).hexdigest()

    class _Payload:
        def __init__(self):
            self.__dict__.update(lw)

        def model_dump(self, exclude=None, **_):
            d = dict(lw)
            if isinstance(exclude, set):
                for k in exclude:
                    d.pop(k, None)
            return d

    # authenticated_user_id (tma) and _verify_telegram_login (widget) both run;
    # the account created must be identical (no duplicate).
    api_module._verify_telegram_login(_Payload())  # must not raise
    assert tma_uid == 4242
    assert "4242" in isolated_data["users"]
    # Only one account exists for this user.
    assert sum(
        1 for u in isolated_data["users"].values()
        if not isinstance(u.get("merged_into"), str)
    ) == 1


def test_complete_link_merges_numeric_into_email_not_conflict(monkeypatch, isolated_data):
    isolated_data["users"]["777"] = {"display_name": "TG", "xp_total": 7, "habits": [], "days": {}}
    isolated_data["users"]["email:merge@example.com"] = {"display_name": "merge", "habits": [], "days": {}}
    started = tlink.start_link_request(isolated_data, "email:merge@example.com")
    status, info = tlink.complete_link(isolated_data, started["code"], 777, telegram_username="t")
    assert status == "linked"
    assert info["uid"] == "email:merge@example.com"
    assert isolated_data["users"]["email:merge@example.com"].get("email_auth", {}).get("telegram_linked_id") == "777"
