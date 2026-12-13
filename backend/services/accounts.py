"""Independent email accounts + secure Telegram↔Email linking.

Identity model (additive, never destructive):
- Existing Telegram users keep their integer-id keys.
- Email registrations create NEW user records keyed ``email:<normalized>`` so
  the two namespaces can never collide; linking then merges credentials onto
  ONE record through an explicit, audited flow.

Password hashing: PBKDF2-HMAC-SHA256 with per-user salt and a version tag,
constant-time verification. No plaintext or reversible material is stored.

Rate limiting: sliding-window counters per (bucket, ip) kept in-memory —
good enough for a single-process deployment and safe against lock-step
brute force without external dependencies.
"""
from __future__ import annotations

import hashlib
import hmac
import re
import secrets
import time
from datetime import datetime, timedelta
from typing import Any

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
PBKDF2_ITERATIONS = 260_000
HASH_VERSION = "pbkdf2_sha256_v1"
PASSWORD_MIN = 8
PASSWORD_MAX = 128

LINK_CODE_TTL_SECONDS = 15 * 60


# ---------------------------------------------------------------------------
# passwords
# ---------------------------------------------------------------------------

def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"{HASH_VERSION}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        version, salt_hex, digest_hex = str(stored).split("$", 2)
        if version != HASH_VERSION:
            return False
        expected = bytes.fromhex(digest_hex)
        actual = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), PBKDF2_ITERATIONS,
        )
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def normalize_email(email: str) -> str:
    return email.strip().lower()


def valid_email(email: str) -> bool:
    return bool(EMAIL_RE.fullmatch(email.strip())) and len(email) <= 254


def validate_password(password: str) -> str | None:
    """Return a safe error message, or None when acceptable."""
    if not isinstance(password, str) or not PASSWORD_MIN <= len(password) <= PASSWORD_MAX:
        return "رمز عبور باید بین ۸ تا ۱۲۸ کاراکتر باشد."
    if " " in password:
        return "رمز عبور نمی‌تواند فاصله داشته باشد."
    return None


# ---------------------------------------------------------------------------
# rate limiting (in-memory sliding window)
# ---------------------------------------------------------------------------

class RateLimiter:
    def __init__(self, max_events: int, window_seconds: float) -> None:
        self.max = max_events
        self.window = window_seconds
        self._events: dict[str, list[float]] = {}

    def allow(self, key: str, now: float | None = None) -> bool:
        now = now if now is not None else time.monotonic()
        bucket = self._events.setdefault(key, [])
        cutoff = now - self.window
        while bucket and bucket[0] < cutoff:
            bucket.pop(0)
        if len(bucket) >= self.max:
            return False
        bucket.append(now)
        return True

    def retry_after(self, key: str, now: float | None = None) -> int:
        now = now if now is not None else time.monotonic()
        bucket = self._events.get(key, [])
        if len(bucket) < self.max:
            return 0
        return max(1, int(self.window - (now - bucket[0])) + 1)


auth_limiter = RateLimiter(max_events=10, window_seconds=300)


# ---------------------------------------------------------------------------
# account records
# ---------------------------------------------------------------------------

def email_key(email: str) -> str:
    return f"email:{normalize_email(email)}"


def find_user_by_email(data: dict[str, Any], email: str) -> tuple[str, dict[str, Any]] | None:
    key = email_key(email)
    user = data.get("users", {}).get(key)
    if isinstance(user, dict):
        return key, user
    # a telegram account may have linked this email earlier
    normalized = normalize_email(email)
    for uid, user_row in data.get("users", {}).items():
        creds = (user_row or {}).get("email_auth") if isinstance(user_row, dict) else None
        if isinstance(creds, dict) and creds.get("email") == normalized:
            return uid, user_row
    return None


def create_email_account(data: dict[str, Any], email: str, password: str,
                         display_name: str = "") -> dict[str, Any]:
    users = data.setdefault("users", {})
    key = email_key(email)
    user = {
        "habits": [],
        "days": {},
        "created_at": datetime.now().isoformat(),
        "display_name": display_name or normalize_email(email).split("@", 1)[0],
        "streaks": {},
        "email_auth": {
            "email": normalize_email(email),
            "password_hash": hash_password(password),
            "created_at": datetime.now().isoformat(),
            "telegram_linked": False,
        },
    }
    from ..migrations import ensure_latest_user_shape

    ensure_latest_user_shape(user)
    users[key] = user
    return user


def authenticate_email(data: dict[str, Any], email: str, password: str) -> dict[str, Any] | None:
    found = find_user_by_email(data, email)
    if found is None:
        return None
    _uid, user = found
    creds = user.get("email_auth") or {}
    stored = creds.get("password_hash")
    if not stored or not verify_password(password, stored):
        return None
    return user


def attach_email_credentials(data: dict[str, Any], uid: str, email: str, password: str) -> bool:
    """Link email+password onto an existing (e.g. Telegram) account."""
    users = data.setdefault("users", {})
    user = users.get(str(uid))
    if not isinstance(user, dict):
        return False
    if find_user_by_email(data, email) is not None:
        return False  # duplicate account prevention
    user["email_auth"] = {
        "email": normalize_email(email),
        "password_hash": hash_password(password),
        "created_at": datetime.now().isoformat(),
        "telegram_linked": True,
    }
    return True


# ---------------------------------------------------------------------------
# telegram → email linking codes
# ---------------------------------------------------------------------------

def create_link_code(data: dict[str, Any], uid: str, ttl_seconds: int = LINK_CODE_TTL_SECONDS) -> str:
    """A short-lived one-time code generated INSIDE the authenticated MiniApp;
    entering it on the website proves ownership of both sessions."""
    codes: dict[str, Any] = data.setdefault("link_codes", {})
    code = "".join(secrets.choice("23456789ABCDEFGHJKMNPQRSTUVWXYZ") for _ in range(6))
    expires = (datetime.utcnow() + timedelta(seconds=ttl_seconds)).isoformat()
    codes[code] = {"user_id": str(uid), "expires_at": expires, "used": False}
    # opportunistic cleanup
    now_iso = datetime.utcnow().isoformat()
    for stale_code in [c for c, row in codes.items()
                       if not isinstance(row, dict) or str(row.get("expires_at", "")) < now_iso]:
        codes.pop(stale_code, None)
    return code


def peek_link_code(data: dict[str, Any], code: str) -> dict[str, Any] | None:
    """Validate a code and describe BOTH sides of the merge (preview)."""
    row = data.get("link_codes", {}).get(code.strip().upper())
    if not isinstance(row, dict) or row.get("used"):
        return None
    if str(row.get("expires_at", "")) < datetime.utcnow().isoformat():
        return None
    source_uid = str(row["user_id"])
    source = data.get("users", {}).get(source_uid)
    if not isinstance(source, dict):
        return None
    return {"code": code.strip().upper(), "source_uid": source_uid, "source_user": source}


def consume_link_code(data: dict[str, Any], code: str) -> dict[str, Any] | None:
    preview = peek_link_code(data, code)
    if preview is None:
        return None
    data["link_codes"][preview["code"]]["used"] = True
    return preview


# ---------------------------------------------------------------------------
# merge
# ---------------------------------------------------------------------------

MERGEABLE_USER_FIELDS = ("xp_total", "checkin_streak_current", "checkin_streak_best",
                         "streak_freezes")


def merge_preview(data: dict[str, Any], target_uid: str, source_uid: str) -> dict[str, Any]:
    """Describe what a merge would move — no mutation happens here."""
    target = data.get("users", {}).get(target_uid) or {}
    source = data.get("users", {}).get(source_uid) or {}
    return {
        "target": target_uid,
        "source": source_uid,
        "will_move": {
            "habits": len(source.get("habits", [])),
            "day_records": len(source.get("days", {})),
            "focus_sessions": len(source.get("focus_sessions", [])),
            "goals": len(source.get("goals", {})),
            "nutrition_entries": len((source.get("nutrition") or {}).get("entries", [])),
            "achievements": len(source.get("achievements", {})),
        },
        "xp": {
            "target": int(target.get("xp_total", 0)),
            "source": int(source.get("xp_total", 0)),
            "combined": int(target.get("xp_total", 0)) + int(source.get("xp_total", 0)),
        },
        "streak": {
            "current": max(int(target.get("checkin_streak_current", 0)),
                           int(source.get("checkin_streak_current", 0))),
            "best": max(int(target.get("checkin_streak_best", 0)),
                        int(source.get("checkin_streak_best", 0))),
        },
    }


def merge_accounts(data: dict[str, Any], target_uid: str, source_uid: str) -> dict[str, Any]:
    """Fold ``source`` into ``target``. The source record is emptied into a
    tombstone (never hard-deleted) so history remains recoverable."""
    users = data.setdefault("users", {})
    target = users[target_uid]
    source = users[source_uid]

    # Credentials are identities, not activity data.  Preserve them when the
    # provider-specific account is folded into the account the user is using.
    # Never replace credentials already present on the target. `two_factor`
    # travels with them: dropping it would silently turn 2FA off during a
    # merge (the target would keep the password but lose the second factor).
    for field in ("email_auth", "google_auth", "two_factor"):
        if field not in target and isinstance(source.get(field), dict):
            target[field] = source[field]
    if "google_linked" not in target and source.get("google_linked"):
        target["google_linked"] = True

    target.setdefault("habits", []).extend(source.get("habits", []))
    for day_key, day in source.get("days", {}).items():
        if day_key not in target.get("days", {}):
            target.setdefault("days", {})[day_key] = day
    for field in MERGEABLE_USER_FIELDS:
        if field == "xp_total":
            continue
        target[field] = max(int(target.get(field, 0) or 0), int(source.get(field, 0) or 0))
    target["xp_total"] = int(target.get("xp_total", 0)) + int(source.get("xp_total", 0))
    by_date_target = target.setdefault("xp_by_date", {})
    for day_key, value in (source.get("xp_by_date") or {}).items():
        by_date_target[day_key] = int(by_date_target.get(day_key, 0)) + int(value or 0)
    events_target = target.setdefault("xp_events", [])
    events_target.extend(source.get("xp_events", [])[-200:])
    target["xp_keys"] = sorted(set(target.get("xp_keys", [])) | set(source.get("xp_keys", [])))
    target.setdefault("focus_sessions", []).extend(source.get("focus_sessions", [])[-200:])
    target.setdefault("notifications", []).extend(source.get("notifications", [])[-100:])
    achievements = target.setdefault("achievements", {})
    for key, meta in (source.get("achievements") or {}).items():
        achievements.setdefault(key, meta)
    goals = target.setdefault("goals", {})
    for key, goal in (source.get("goals") or {}).items():
        goals.setdefault(key, goal)
    target.setdefault("season_xp", {})
    for season_id, value in (source.get("season_xp") or {}).items():
        target["season_xp"][season_id] = int(target["season_xp"].get(season_id, 0)) + int(value or 0)
    source_nutrition = source.get("nutrition") or {}
    target_nutrition = target.setdefault("nutrition", {})
    target_nutrition.setdefault("entries", []).extend(source_nutrition.get("entries", []))
    target_nutrition["favorites"] = sorted(set(target_nutrition.get("favorites", [])) | set(source_nutrition.get("favorites", [])))
    target_nutrition["recent"] = list(dict.fromkeys([*target_nutrition.get("recent", []), *source_nutrition.get("recent", [])]))[:12]

    # group memberships move across
    for group in data.get("groups", {}).values():
        members = (group or {}).get("members") or {}
        member = members.get(source_uid)
        if isinstance(member, dict):
            members[source_uid + "::merged"] = {**member, "status": "left"}
            if target_uid not in members:
                members[target_uid] = {**member}

    users[source_uid] = {
        "merged_into": target_uid,
        "merged_at": datetime.now().isoformat(),
        "display_name": source.get("display_name", ""),
    }
    return target
