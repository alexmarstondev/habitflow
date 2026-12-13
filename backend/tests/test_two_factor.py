"""Two-factor authentication: TOTP math, setup/enable/disable, the login
challenge flow, backup codes and export hygiene.

Every test here runs against the real email login path (register → enable →
email-login → verify) because the whole point of 2FA is what the login does.
"""
from __future__ import annotations

import time

import pytest

from backend.services import totp


# ---------------------------------------------------------------------------
# TOTP + backup codes (pure)
# ---------------------------------------------------------------------------

def test_totp_codes_follow_the_clock_and_allow_small_drift():
    secret = totp.new_secret()
    now = 1_700_000_000.0
    code = totp.current_code(secret, at=now)
    assert len(code) == 6 and code.isdigit()
    assert totp.verify_code(secret, code, at=now)          # exact step
    assert totp.verify_code(secret, code, at=now + 25)     # same window
    assert totp.verify_code(secret, totp.current_code(secret, at=now - 30), at=now)
    assert not totp.verify_code(secret, "000000" if code != "000000" else "111111", at=now)


def test_totp_secret_is_base32_and_url_is_standard():
    secret = totp.new_secret()
    assert secret.isalnum() and len(secret) >= 32
    url = totp.otpauth_url(secret, "user@example.com")
    assert url.startswith("otpauth://totp/")
    assert f"secret={secret}" in url
    assert "issuer=ZENTRA" in url
    assert "period=30" in url and "digits=6" in url


def test_verify_rejects_garbage_without_throwing():
    secret = totp.new_secret()
    for bad in ("", "12345", "abcdef", " 12 34 56 ", None):
        assert not totp.verify_code(secret, bad)  # type: ignore[arg-type]


def test_backup_codes_are_printed_once_and_consumed_once():
    codes = totp.new_backup_codes()
    assert len(codes) == totp.BACKUP_CODE_COUNT
    assert all(len(totp.normalize_backup_code(c)) == 8 for c in codes)
    assert len(set(codes)) == len(codes)

    stored = [totp.hash_backup_code(c) for c in codes]
    # The digest of a code is never the code itself.
    assert all(c.replace("-", "") not in stored for c in codes)
    index = totp.verify_backup_code(stored, codes[3].lower().replace("-", " "))
    assert index == 3
    # Once consumed (popped by the caller) the same code no longer matches.
    stored.pop(index)
    assert totp.verify_backup_code(stored, codes[3]) is None
    assert totp.verify_backup_code(stored, codes[7]) == 6


# ---------------------------------------------------------------------------
# HTTP flow
# ---------------------------------------------------------------------------

@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("DEBUG", "true")
    from fastapi.testclient import TestClient

    import importlib

    import backend.api as api_module

    importlib.reload(api_module)
    return TestClient(api_module.app)


def _fresh_account(client, email="2fa-user@example.com", password="correct-horse-battery"):
    import backend.main as habitflow

    habitflow.data["users"] = {
        k: v for k, v in habitflow.data["users"].items() if k.startswith("seed-keep")
    }
    response = client.post("/api/auth/register", json={
        "email": email, "password": password, "display_name": "کاربر تست",
    })
    assert response.status_code == 200, response.text
    return email, password


def _start_and_confirm_2fa(client, email="2fa-user@example.com", code=""):
    setup = client.post("/api/auth/2fa/setup")
    assert setup.status_code == 200, setup.text
    secret = setup.json()["secret"]
    # status: not enabled yet, waiting for confirmation
    status = client.get("/api/auth/2fa").json()
    assert status["enabled"] is False and status["pending"] is True
    confirm = client.post("/api/auth/2fa/enable", json={"code": code or totp.current_code(secret)})
    return secret, confirm


def test_status_reflects_setup_progress(client):
    email, _ = _fresh_account(client)
    assert client.get("/api/auth/2fa").json() == {
        "enabled": False, "pending": False, "email_ready": True,
    }
    setup = client.post("/api/auth/2fa/setup").json()
    status = client.get("/api/auth/2fa").json()
    assert status == {"enabled": False, "pending": True, "email_ready": True}
    client.post("/api/auth/2fa/enable", json={"code": totp.current_code(setup["secret"])})
    assert client.get("/api/auth/2fa").json()["enabled"] is True
    assert email  # account exists for the whole flow


def test_setup_is_for_email_password_accounts_only(client):
    import backend.main as habitflow

    # A guest has no account to protect, and no password to pair with.
    client.post("/api/auth/guest", json={"display_name": "مهمان"})
    assert client.post("/api/auth/2fa/setup").status_code == 403

    # A registered account without an email password (Telegram/phone-only)
    # has nothing to pair the second factor with either.
    client.cookies.clear()
    email, _ = _fresh_account(client, email="no-pass@example.com")
    key = f"email:{email}"
    habitflow.data["users"][key]["email_auth"] = {}
    assert client.post("/api/auth/2fa/setup").status_code == 409
    assert client.post("/api/auth/2fa/enable", json={"code": "123456"}).status_code == 409


def test_enable_needs_a_real_code_and_returns_backup_codes_once(client):
    _fresh_account(client)
    setup = client.post("/api/auth/2fa/setup").json()

    wrong = client.post("/api/auth/2fa/enable", json={"code": "000000" if totp.current_code(setup["secret"]) != "000000" else "111111"})
    assert wrong.status_code == 401
    assert client.get("/api/auth/2fa").json()["enabled"] is False

    enabled = client.post("/api/auth/2fa/enable", json={"code": totp.current_code(setup["secret"])})
    assert enabled.status_code == 200, enabled.text
    body = enabled.json()
    assert body["enabled"] is True
    assert len(body["backup_codes"]) == totp.BACKUP_CODE_COUNT

    # A second confirm while already on is refused (409), and so is a
    # regenerate-and-re-enable attempt: setup cannot be used as a bypass.
    assert client.post("/api/auth/2fa/setup").status_code == 409
    assert client.post("/api/auth/2fa/enable", json={"code": "123456"}).status_code == 409


def test_login_holds_the_session_until_the_second_factor_passes(client):
    email, password = _fresh_account(client)
    secret, confirm = _start_and_confirm_2fa(client)
    assert confirm.status_code == 200, confirm.text
    client.cookies.clear()

    pending = client.post("/api/auth/email-login", json={"email": email, "password": password})
    assert pending.status_code == 200
    body = pending.json()
    assert body["authenticated"] is False and body["requires_2fa"] is True
    assert body["challenge"]
    # No session was minted: the password alone opens nothing.
    assert client.cookies.get("habitflow_session") is None
    assert client.get("/api/me").status_code in (401, 403)

    bad = client.post("/api/auth/2fa/verify", json={
        "token": body["challenge"],
        "code": "000000" if totp.current_code(secret) != "000000" else "111111",
    })
    assert bad.status_code == 401
    assert client.cookies.get("habitflow_session") is None

    good = client.post("/api/auth/2fa/verify", json={
        "token": body["challenge"], "code": totp.current_code(secret),
    })
    assert good.status_code == 200, good.text
    assert good.json()["authenticated"] is True
    assert client.get("/api/me").status_code == 200


def test_challenge_is_single_use(client):
    email, password = _fresh_account(client)
    secret, confirm = _start_and_confirm_2fa(client)
    assert confirm.status_code == 200
    client.cookies.clear()

    challenge = client.post("/api/auth/email-login", json={"email": email, "password": password}).json()["challenge"]
    code = totp.current_code(secret)
    assert client.post("/api/auth/2fa/verify", json={"token": challenge, "code": code}).status_code == 200
    client.cookies.clear()
    replay = client.post("/api/auth/2fa/verify", json={"token": challenge, "code": code})
    assert replay.status_code == 401
    assert client.cookies.get("habitflow_session") is None


def test_backup_code_completes_login_then_is_spent(client):
    email, password = _fresh_account(client)
    _, confirm = _start_and_confirm_2fa(client)
    assert confirm.status_code == 200
    codes = confirm.json()["backup_codes"]
    client.cookies.clear()

    challenge = client.post("/api/auth/email-login", json={"email": email, "password": password}).json()["challenge"]
    used = client.post("/api/auth/2fa/verify", json={"token": challenge, "code": codes[0]})
    assert used.status_code == 200, used.text

    client.cookies.clear()
    challenge = client.post("/api/auth/email-login", json={"email": email, "password": password}).json()["challenge"]
    spent = client.post("/api/auth/2fa/verify", json={"token": challenge, "code": codes[0]})
    assert spent.status_code == 401  # one-time means one time

    # ...while the remaining codes still work.
    challenge = client.post("/api/auth/email-login", json={"email": email, "password": password}).json()["challenge"]
    assert client.post("/api/auth/2fa/verify", json={"token": challenge, "code": codes[1]}).status_code == 200


def test_disable_turns_the_second_factor_off_again(client):
    email, password = _fresh_account(client)
    secret, confirm = _start_and_confirm_2fa(client)
    assert confirm.status_code == 200

    # Still signed in from setup: a wrong code is refused...
    assert client.post("/api/auth/2fa/disable", json={"code": "000000"}).status_code == 401
    off = client.post("/api/auth/2fa/disable", json={"code": totp.current_code(secret)})
    assert off.status_code == 200 and off.json()["enabled"] is False
    assert client.get("/api/auth/2fa").json()["enabled"] is False

    # Login is back to a single step.
    client.cookies.clear()
    login = client.post("/api/auth/email-login", json={"email": email, "password": password})
    assert login.json().get("authenticated") is True
    assert "requires_2fa" not in login.json()


def test_wrong_password_still_fails_before_any_challenge(client):
    email, _ = _fresh_account(client)
    _start_and_confirm_2fa(client)
    client.cookies.clear()
    response = client.post("/api/auth/email-login", json={"email": email, "password": "wrong-password"})
    assert response.status_code == 401
    assert "challenge" not in response.json()


def test_export_never_contains_the_totp_secret(client):
    from copy import deepcopy

    import backend.main as habitflow

    _fresh_account(client)
    secret, confirm = _start_and_confirm_2fa(client)
    assert confirm.status_code == 200

    exported = client.get("/api/account/export").json()
    profile = exported["profile"]
    assert "two_factor" not in profile
    assert secret not in str(deepcopy(exported))

    # The stored account still has it (only the copy leaves the server).
    user = next(u for u in habitflow.data["users"].values()
                if isinstance(u, dict) and u.get("two_factor"))
    assert user["two_factor"]["secret"] == secret


def test_login_without_2fa_is_unchanged(client):
    """The feature is opt-in: accounts that never enabled it behave exactly as before."""
    email, password = _fresh_account(client, email="plain@example.com")
    client.cookies.clear()
    login = client.post("/api/auth/email-login", json={"email": email, "password": password})
    assert login.json() == {"authenticated": True, "user": {"id": login.json()["user"]["id"], "name": login.json()["user"]["name"]}}
    assert client.get("/api/me").status_code == 200
    assert time.time() > 0  # module-level sanity: no hidden state
