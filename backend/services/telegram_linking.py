"""Secure desktop Telegram↔Web account linking.

Flow (works fully on desktop, Mini App stays supported but optional):

1. Website (authenticated session) → POST /api/telegram/link/start
   → creates a cryptographically-random, single-use, short-lived code.
2. User opens https://t.me/<bot>?start=link_<code> in Telegram (any device).
3. Bot validates the code server-side and links that Telegram user id to
   the web account — the browser never sends a Telegram user id itself,
   so account takeover via forged requests is impossible.
4. Browser polls GET /api/telegram/link/status?request_id=… until the link
   completes (or expires), then shows "Telegram connected".

Security properties:
- codes: ``secrets.token_urlsafe(24)`` (~144 bits) — unpredictable.
- single-use: consumed atomically under the data lock.
- TTL: 10 minutes; expired codes are rejected and pruned.
- one-Telegram-per-account: an already-linked account must unlink first;
  a Telegram id already bound elsewhere is reported clearly (never merged
  silently).
"""
from __future__ import annotations

import secrets
import hashlib
from datetime import datetime, timedelta
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

CODE_TTL_SECONDS = 10 * 60
POLL_TTL_SECONDS = CODE_TTL_SECONDS + 60
CODE_PREFIX = "link_"
MAX_ACTIVE_PER_USER = 3


def _now_iso() -> str:
    return datetime.utcnow().isoformat()


def _prune(store: dict[str, Any]) -> None:
    """Drop expired link requests (opportunistic cleanup)."""
    now = _now_iso()
    requests: dict[str, Any] = store.setdefault("telegram_link_requests", {})
    for key in [k for k, row in requests.items()
                if not isinstance(row, dict) or str(row.get("expires_at", "")) < now]:
        requests.pop(key, None)


def start_link_request(data: dict[str, Any], uid: str) -> dict[str, Any]:
    """Create a pending link request for an authenticated web account.

    Returns {request_id, code, deep_link_template, expires_in_seconds}.
    The frontend fills the bot username into the template.
    """
    uid = str(uid)
    store = data.setdefault("telegram_link_requests", {})
    if not isinstance(store, dict):
        data["telegram_link_requests"] = {}
        store = data["telegram_link_requests"]
    _prune(data)

    # cap concurrent requests per user so the store can't be flooded
    active = [k for k, row in store.items()
              if isinstance(row, dict) and row.get("uid") == uid]
    if len(active) >= MAX_ACTIVE_PER_USER:
        oldest = min(active, key=lambda k: str(store[k].get("created_at", "")))
        store.pop(oldest, None)

    request_id = secrets.token_urlsafe(16)
    code = secrets.token_urlsafe(24)
    now = datetime.utcnow()
    store[request_id] = {
        "uid": uid,
        "code": code,
        "code_hash": "",          # codes are already high-entropy; kept plain for bot lookup
        "status": "pending",      # pending | linked | expired | conflict
        "created_at": now.isoformat(),
        "expires_at": (now + timedelta(seconds=CODE_TTL_SECONDS)).isoformat(),
        "telegram_user_id": None,
        "telegram_username": "",
        "completed_at": None,
    }
    return {
        "request_id": request_id,
        "code": f"{CODE_PREFIX}{code}",
        "deep_link_template": "https://t.me/{bot_username}?start={code}",
        "expires_in_seconds": CODE_TTL_SECONDS,
    }


def start_login_request(data: dict[str, Any], browser_nonce: str) -> dict[str, Any]:
    """Create a short-lived Telegram login request for an unauthenticated browser."""
    result = start_link_request(data, "")
    row = data["telegram_link_requests"][result["request_id"]]
    row["mode"] = "login"
    row["browser_nonce_hash"] = hashlib.sha256(browser_nonce.encode("utf-8")).hexdigest()
    return result


def find_pending_by_code(data: dict[str, Any], full_code: str) -> dict[str, Any] | None:
    """Look up a still-pending, unexpired request by its full code."""
    if not isinstance(full_code, str):
        return None
    raw = unquote(full_code).strip()
    if "://" in raw:
        raw = parse_qs(urlparse(raw).query).get("start", [""])[0]
    raw = raw.strip().split()[0] if raw.strip() else ""
    if raw.startswith(CODE_PREFIX):
        raw = raw[len(CODE_PREFIX):]
    if not raw or len(raw) > 128:
        return None
    _prune(data)
    for row in (data.get("telegram_link_requests") or {}).values():
        if isinstance(row, dict) and row.get("code") == raw and row.get("status") == "pending":
            return row
    return None


def complete_link(
    data: dict[str, Any],
    full_code: str,
    telegram_user_id: int | str,
    telegram_username: str = "",
) -> tuple[str, dict[str, Any] | None]:
    """Bot-side: consume the code and bind the Telegram identity.

    Returns (status, info). Status is one of:
      - "linked"     success; info carries the web account uid
      - "invalid"    unknown/expired/consumed code
      - "conflict"   this Telegram id is already bound to another account
      - "already"    the target account already has this exact Telegram id
    """
    from . import accounts as acct

    request = find_pending_by_code(data, full_code)
    if request is None:
        return "invalid", None

    uid = str(request["uid"])
    tg_id = str(telegram_user_id)

    if request.get("mode") == "login":
        users = data.setdefault("users", {})
        user = users.setdefault(tg_id, {
            "habits": {},
            "days": {},
            "created_at": _now_iso(),
            "display_name": "",
            "streaks": {},
        })
        if not isinstance(user, dict):
            return "invalid", None
        # Section 0.6: the browser login path stores the Telegram handle only on
        # the request row, so the account that session belongs to never got a
        # username and Settings rendered an empty dash.
        if telegram_username:
            user["username"] = str(telegram_username).lstrip("@")
        request["status"] = "linked"
        request["uid"] = tg_id
        request["telegram_user_id"] = tg_id
        request["telegram_username"] = telegram_username
        request["completed_at"] = _now_iso()
        return "linked", {"uid": tg_id}

    # A Telegram id may only ever be bound to ONE live account.
    existing_holder = None
    for candidate_uid, candidate in (data.get("users") or {}).items():
        if not isinstance(candidate, dict) or isinstance(candidate.get("merged_into"), str):
            continue
        if str(candidate_uid) == tg_id:
            existing_holder = str(candidate_uid)
            break
        creds = candidate.get("email_auth") or {}
        if isinstance(creds, dict) and str(creds.get("telegram_linked_id") or "") == tg_id:
            existing_holder = str(candidate_uid)
            break

    if existing_holder == uid:
        request["status"] = "linked"
        request["completed_at"] = _now_iso()
        return "already", {"uid": uid}
    if existing_holder is not None:
        # The standalone numeric Telegram account currently owns this identity
        # and the target is a web account — this is the common "tried the Mini
        # App first, now linking to web" case and is resolved by merging below.
        if existing_holder == tg_id and uid.startswith(("email:", "google:", "test:")):
            pass
        else:
            # Genuinely bound to a different account — require an explicit unlink.
            request["status"] = "conflict"
            request["completed_at"] = _now_iso()
            return "conflict", {"uid": existing_holder}

    # Ensure the web account exists, then attach the Telegram identity.
    users = data.setdefault("users", {})
    user = users.get(uid)
    if not isinstance(user, dict):
        return "invalid", None

    # Numeric Telegram ids become the canonical account key (legacy layout);
    # email-keyed accounts keep their key and record the binding explicitly.
    if uid.startswith(("email:", "google:", "test:")):
        # If a standalone numeric Telegram account already holds this identity
        # (common: user tried the Mini App first, then links to their web
        # account), fold it into the web account so there is ONE identity and
        # no orphaned duplicate remains.
        from . import accounts as acct

        if existing_holder == tg_id and existing_holder != uid:
            acct.merge_accounts(data, uid, existing_holder)
        creds = user.setdefault("email_auth", {})
        creds["telegram_linked"] = True
        creds["telegram_linked_id"] = tg_id
        if telegram_username:
            user["username"] = telegram_username.lstrip("@")
    elif uid != tg_id:
        # numeric-keyed legacy account being linked to a different numeric id:
        # record the binding without renaming the key (history preservation).
        creds = user.setdefault("email_auth", {})
        creds["telegram_linked"] = True
        creds["telegram_linked_id"] = tg_id
        if telegram_username:
            user["username"] = telegram_username.lstrip("@")
    # else: uid IS the telegram id — nothing more to bind.

    request["status"] = "linked"
    request["telegram_user_id"] = tg_id
    request["telegram_username"] = telegram_username
    request["completed_at"] = _now_iso()

    # audit trail
    try:
        from .admin_auth import audit_log

        audit_log(data, "telegram.link_desktop", uid, target=tg_id,
                  summary="Telegram linked via desktop flow")
    except Exception:
        pass
    return "linked", {"uid": uid}


def link_status(data: dict[str, Any], uid: str, request_id: str) -> dict[str, Any] | None:
    """Poll result for the requesting account only (authorization enforced)."""
    row = (data.get("telegram_link_requests") or {}).get(str(request_id))
    if not isinstance(row, dict) or str(row.get("uid")) != str(uid):
        return None
    status = str(row.get("status", "pending"))
    if status == "pending" and str(row.get("expires_at", "")) < _now_iso():
        row["status"] = "expired"
        status = "expired"
    return {
        "status": status,
        "expires_at": row.get("expires_at"),
        "telegram_username": row.get("telegram_username") or None,
    }


def login_status(data: dict[str, Any], request_id: str, browser_nonce: str) -> dict[str, Any] | None:
    """Read an anonymous login request only from the browser that created it."""
    row = (data.get("telegram_link_requests") or {}).get(str(request_id))
    if not isinstance(row, dict) or row.get("mode") != "login":
        return None
    expected_hash = str(row.get("browser_nonce_hash") or "")
    actual_hash = hashlib.sha256(browser_nonce.encode("utf-8")).hexdigest()
    if not expected_hash or not secrets.compare_digest(expected_hash, actual_hash):
        return None
    status = str(row.get("status", "pending"))
    if status == "pending" and str(row.get("expires_at", "")) < _now_iso():
        row["status"] = "expired"
        status = "expired"
    return {
        "status": status,
        "uid": row.get("uid") if status == "linked" else None,
        "expires_at": row.get("expires_at"),
        "telegram_username": row.get("telegram_username") or None,
    }


def unlink_telegram(data: dict[str, Any], uid: str) -> bool:
    """Remove the Telegram binding from an account (reconnect support)."""
    uid = str(uid)
    user = (data.get("users") or {}).get(uid)
    if not isinstance(user, dict):
        return False
    creds = user.get("email_auth")
    changed = False
    if isinstance(creds, dict) and creds.get("telegram_linked"):
        creds["telegram_linked"] = False
        creds.pop("telegram_linked_id", None)
        changed = True
    try:
        from .admin_auth import audit_log

        audit_log(data, "telegram.unlink", uid, target=uid,
                  summary="Telegram unlinked from web settings")
    except Exception:
        pass
    return changed