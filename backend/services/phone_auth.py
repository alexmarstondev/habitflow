"""Phone + SMS one-time-code sign-in (registration and login in one flow).

Design rules:

  * The provider is pluggable and deliberately UNCONFIGURED until an API key
    exists. `enabled()` gates both `/api/auth/modes` and the endpoints, so the
    login screen can never offer a method this deployment cannot complete
    (Section 9.15 — no dead buttons).
  * Codes are 5 digits, live 5 minutes, are single-use, and burn after 5 wrong
    attempts. Only a hash is stored: a leaked data file must not hand out
    live codes.
  * Every phone number is normalised to E.164 (`+989…`) before it touches the
    store, so `0912…`, `+98 912…` and `0098912…` are one account, not three.
"""
from __future__ import annotations

import hashlib
import os
import re
import secrets
import time
from datetime import datetime
from typing import Any

CODE_TTL_SECONDS = 300
CODE_RESEND_SECONDS = 60
CODE_MAX_ATTEMPTS = 5
CODE_LENGTH = 5
# A pending-code bucket is transient state; bound it so the store cannot grow
# without limit if someone spams distinct numbers.
MAX_PENDING_CODES = 500

_E164_IR_RE = re.compile(r"^\+989\d{9}$")


class SmsNotConfigured(RuntimeError):
    """No SMS provider/key on this deployment."""


class SmsDeliveryError(RuntimeError):
    """The provider was configured but refused/failed the send."""


def normalize_phone(raw: str) -> str | None:
    """`0912…` / `+98 912…` / `0098912…` / `98912…` → `+98912…`, else None."""
    digits = re.sub(r"\D", "", raw or "")
    if digits.startswith("0098"):
        candidate = "+98" + digits[4:]
    elif digits.startswith("98") and len(digits) == 12:
        candidate = "+" + digits
    elif digits.startswith("09") and len(digits) == 11:
        # Keep the leading 9 of 09…: "+98" + "9123456789".
        candidate = "+98" + digits[1:]
    elif digits.startswith("9") and len(digits) == 10:
        candidate = "+989" + digits[1:]
    else:
        return None
    return candidate if _E164_IR_RE.match(candidate) else None


def phone_key(phone: str) -> str:
    return f"phone:{phone}"


def provider_name() -> str:
    return os.getenv("SMS_PROVIDER", "").strip().lower()


def enabled() -> bool:
    """Is SMS sign-in actually completable on this deployment?"""
    if provider_name() == "debug":
        return True
    return bool(provider_name() and os.getenv("SMS_API_KEY", "").strip())


def send_sms(phone: str, text: str) -> None:
    """Dispatch one SMS. Raises; never pretends a message went out."""
    provider = provider_name()
    key = os.getenv("SMS_API_KEY", "").strip()
    if provider == "debug":
        # Local/dev only: the code is surfaced through the API response, which
        # `enabled()` gates to this provider alone.
        return
    if not provider or not key:
        raise SmsNotConfigured("SMS provider is not configured.")
    if provider == "kavenegar":
        _post(
            f"https://api.kavenegar.com/v1/{key}/sms/send.json",
            params={"receptor": phone, "message": text},
        )
        return
    if provider == "smsir":
        _post(
            "https://api.sms.ir/v1/send",
            json={"mobile": phone, "message": text},
            headers={"Authorization": f"ApiKey {key}", "Content-Type": "application/json"},
        )
        return
    raise SmsNotConfigured(f"Unknown SMS provider: {provider}")


def _post(url: str, params: dict[str, str] | None = None, json: dict[str, Any] | None = None,
          headers: dict[str, str] | None = None) -> None:
    import urllib.error
    import urllib.parse
    import urllib.request

    body = None
    request_headers = dict(headers or {})
    if params:
        url = f"{url}?{urllib.parse.urlencode(params)}"
    if json is not None:
        import json as jsonlib

        body = jsonlib.dumps(json).encode("utf-8")
        request_headers.setdefault("Content-Type", "application/json")
    request = urllib.request.Request(url, data=body, headers=request_headers, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            if response.status >= 300:
                raise SmsDeliveryError(f"HTTP {response.status}")
    except urllib.error.URLError as error:
        raise SmsDeliveryError(str(error)) from error


# ---------------------------------------------------------------------------
# one-time codes
# ---------------------------------------------------------------------------

def _codes(data: dict[str, Any]) -> dict[str, Any]:
    store = data.setdefault("phone_otps", {})
    return store if isinstance(store, dict) else {}


def _hash(phone: str, code: str) -> str:
    return hashlib.sha256(f"{phone}:{code}".encode("utf-8")).hexdigest()


def _prune(store: dict[str, Any]) -> None:
    now = time.time()
    stale = [phone for phone, row in store.items()
             if not isinstance(row, dict) or int(row.get("expires_at", 0)) <= now]
    for phone in stale:
        store.pop(phone, None)


def request_code(data: dict[str, Any], phone: str) -> str:
    """Issue (or re-issue after the cooldown) a code. Returns the plain code.

    Only the caller that just asked receives it — the store keeps the hash.
    """
    store = _codes(data)
    _prune(store)
    existing = store.get(phone)
    now = time.time()
    if isinstance(existing, dict):
        sent_at = float(existing.get("sent_at", 0))
        if now - sent_at < CODE_RESEND_SECONDS:
            raise RateLimited(int(CODE_RESEND_SECONDS - (now - sent_at)) + 1)
    if len(store) >= MAX_PENDING_CODES and phone not in store:
        # Drop the oldest entry instead of refusing service to a real user.
        oldest = min(store.items(), key=lambda item: float((item[1] or {}).get("sent_at", 0)))
        store.pop(oldest[0], None)

    code = f"{secrets.randbelow(10 ** CODE_LENGTH):0{CODE_LENGTH}d}"
    store[phone] = {
        "code_hash": _hash(phone, code),
        "expires_at": now + CODE_TTL_SECONDS,
        "sent_at": now,
        "attempts": 0,
    }
    return code


class RateLimited(Exception):
    """Raised when a code is requested inside the resend cooldown."""

    def __init__(self, retry_after: int) -> None:
        super().__init__(f"retry after {retry_after}s")
        self.retry_after = retry_after


def verify_code(data: dict[str, Any], phone: str, code: str) -> bool:
    """Consume a code: correct → True (row deleted). Wrong → attempt burned."""
    store = _codes(data)
    row = store.get(phone)
    if not isinstance(row, dict):
        return False
    if int(row.get("expires_at", 0)) <= time.time():
        store.pop(phone, None)
        return False
    if int(row.get("attempts", 0)) >= CODE_MAX_ATTEMPTS:
        store.pop(phone, None)
        return False
    if not secrets.compare_digest(str(row.get("code_hash", "")), _hash(phone, code)):
        row["attempts"] = int(row.get("attempts", 0)) + 1
        if int(row["attempts"]) >= CODE_MAX_ATTEMPTS:
            store.pop(phone, None)
        return False
    store.pop(phone, None)
    return True


# ---------------------------------------------------------------------------
# account records
# ---------------------------------------------------------------------------

def find_user_by_phone(data: dict[str, Any], phone: str) -> tuple[str, dict[str, Any]] | None:
    key = phone_key(phone)
    user = data.get("users", {}).get(key)
    if isinstance(user, dict):
        return key, user
    # A Telegram/email account may have linked this number earlier.
    for uid, row in data.get("users", {}).items():
        creds = row.get("phone_auth") if isinstance(row, dict) else None
        if isinstance(creds, dict) and creds.get("phone") == phone:
            return uid, row
    return None


def create_phone_account(data: dict[str, Any], phone: str, display_name: str = "") -> tuple[str, dict[str, Any]]:
    from ..migrations import ensure_latest_user_shape

    users = data.setdefault("users", {})
    key = phone_key(phone)
    user = {
        "habits": [],
        "days": {},
        "created_at": datetime.now().isoformat(),
        "display_name": display_name or f"کاربر {phone[-4:]}",
        "streaks": {},
        "phone_auth": {"phone": phone, "created_at": datetime.now().isoformat()},
    }
    ensure_latest_user_shape(user)
    users[key] = user
    return key, user
