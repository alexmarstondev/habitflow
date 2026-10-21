"""Admin authorization, global bot settings, per-group feature toggles,
and the audit log.

Design rules:
- Admin identities come ONLY from environment variables; nothing is hardcoded.
- Feature flags are resolved as: group override (explicit True/False) else
  global setting. Every flag is real: callers must consult ``feature_enabled``
  before doing the corresponding work.
- Audit log is append-only and additive to the data store.
"""
from __future__ import annotations

import os
import re
from datetime import datetime
from typing import Any

# ---------------------------------------------------------------------------
# Admin roles & resolution
# ---------------------------------------------------------------------------

ROLE_SUPER_ADMIN = "super_admin"
ROLE_ADMIN = "admin"
ROLE_MODERATOR = "moderator"
ROLES = (ROLE_SUPER_ADMIN, ROLE_ADMIN, ROLE_MODERATOR)
ROLE_RANK: dict[str, int] = {ROLE_MODERATOR: 0, ROLE_ADMIN: 1, ROLE_SUPER_ADMIN: 2}

_ID_SPLIT = re.compile(r"[,\s;]+")


def _parse_id_list(raw: str | None) -> list[str]:
    if not raw:
        return []
    ids: list[str] = []
    for part in _ID_SPLIT.split(raw.strip()):
        part = part.strip()
        if not part:
            continue
        try:
            normalized = str(int(part))
        except ValueError:
            continue
        if normalized not in ids:
            ids.append(normalized)
    return ids


def debug_enabled() -> bool:
    """Simulated logins and debug-only admin grants are development tools."""
    return os.getenv("DEBUG", "false").strip().lower() == "true"


def debug_admin_ids() -> list[str]:
    """Development-only admin identities (``DEBUG_ADMIN_IDS``).

    Unlike the production lists these may be non-numeric, so a simulated
    ``test:`` login can reach the admin console while developing. Honored
    ONLY while ``DEBUG=true``; in production the variable is ignored entirely,
    so a simulated or email account can never inherit admin power.
    """
    if not debug_enabled():
        return []
    ids: list[str] = []
    for part in _ID_SPLIT.split(os.getenv("DEBUG_ADMIN_IDS", "").strip()):
        part = part.strip()
        if part and part not in ids:
            ids.append(part)
    return ids


def super_admin_ids() -> list[str]:
    """Super admins from env.

    Accepted variables (union, deduped): SUPER_ADMIN_IDS, ADMIN_IDS,
    ADMIN_ID (legacy), ADMIN_CHAT_ID (legacy .env name).
    """
    ids: list[str] = []
    for var in ("SUPER_ADMIN_IDS", "ADMIN_IDS", "ADMIN_ID", "ADMIN_CHAT_ID"):
        for uid in _parse_id_list(os.getenv(var, "")):
            if uid not in ids:
                ids.append(uid)
    return ids


def admin_ids() -> list[str]:
    """Plain ADMIN role ids from env (ADMIN_SECONDARY_IDS / ADMIN_IDS_EXTRA)."""
    ids: list[str] = []
    for var in ("ADMIN_SECONDARY_IDS", "ADMIN_IDS_EXTRA"):
        for uid in _parse_id_list(os.getenv(var, "")):
            if uid not in ids:
                ids.append(uid)
    return [uid for uid in ids if uid not in super_admin_ids()]


def moderator_ids() -> list[str]:
    ids = _parse_id_list(os.getenv("MODERATOR_IDS", ""))
    known = set(super_admin_ids()) | set(admin_ids())
    return [uid for uid in ids if uid not in known]


def super_admin_emails() -> list[str]:
    """Super-admin email allowlist from env (``SUPER_ADMIN_EMAILS``).

    Comma/semicolon separated, matched case-insensitively against the
    normalized ``email:<address>`` account key. This is the only path where
    an email account holds a role without a linked Telegram id — still
    strictly env-driven (nothing hardcoded), and parts without an ``@`` are
    ignored so a stray numeric id can never widen the list.
    """
    emails: list[str] = []
    for part in _ID_SPLIT.split(os.getenv("SUPER_ADMIN_EMAILS", "").strip()):
        part = part.strip().lower()
        if "@" not in part:
            continue
        if part not in emails:
            emails.append(part)
    return emails


def role_for(user_id: int | str | None) -> str | None:
    if user_id is None:
        return None
    raw = str(user_id)
    if raw in debug_admin_ids():
        return ROLE_SUPER_ADMIN
    if raw.startswith("test:"):
        # simulated accounts never inherit privileges of any kind
        return None
    if raw.startswith("email:"):
        # Email accounts never inherit Telegram-id privileges; the one
        # exception is the explicit SUPER_ADMIN_EMAILS allowlist.
        address = raw[len("email:"):].lower()
        return ROLE_SUPER_ADMIN if address in set(super_admin_emails()) else None
    try:
        key = str(int(raw))
    except ValueError:
        return None
    if key in super_admin_ids():
        return ROLE_SUPER_ADMIN
    if key in admin_ids():
        return ROLE_ADMIN
    if key in moderator_ids():
        return ROLE_MODERATOR
    return None


def has_role(user_id: int | str | None, minimum: str) -> bool:
    role = role_for(user_id)
    if role is None:
        return False
    return ROLE_RANK[role] >= ROLE_RANK.get(minimum, 99)


def is_super_admin(user_id: int | str | None) -> bool:
    return has_role(user_id, ROLE_SUPER_ADMIN)


# ---------------------------------------------------------------------------
# Global bot settings
# ---------------------------------------------------------------------------

GLOBAL_FEATURE_DEFAULTS: dict[str, bool] = {
    "bot_enabled": True,              # master switch for the whole bot
    "announcements": True,            # broadcast announcements
    "gamification": True,             # XP / levels / achievements economy
    "welcome": True,                  # group welcome messages globally
    "tracking": True,                 # habit tracking core (always safe default)
    "auto_participation": True,
    "checkin": True,
    "daily_summary": True,
    "leaderboard": True,
    "weekly_challenge": True,
    "xp": True,
    "streak": True,
    "miss_penalty": True,
    "streak_freeze": True,
    "season": True,
    "welcome_auto_delete": True,
    "reminders": True,
    "group_announcements": True,
    # Bot Management Center permissions — default OFF; admin opts in per group.
    "goodbye": False,
    "tag_everyone": False,
    "moderation": False,
}


def ensure_bot_settings(data: dict[str, Any]) -> dict[str, Any]:
    settings = data.get("bot_settings")
    if not isinstance(settings, dict):
        settings = {}
        data["bot_settings"] = settings
    for key, default in GLOBAL_FEATURE_DEFAULTS.items():
        settings.setdefault(key, default)
    return settings


def global_enabled(data: dict[str, Any], key: str) -> bool:
    settings = ensure_bot_settings(data)
    value = settings.get(key, GLOBAL_FEATURE_DEFAULTS.get(key, True))
    return bool(value)


# Group-level feature keys an admin may override.
GROUP_FEATURE_KEYS = (
    "tracking",
    "auto_participation",
    "checkin",
    "daily_summary",
    "leaderboard",
    "weekly_challenge",
    "xp",
    "streak",
    "miss_penalty",
    "streak_freeze",
    "season",
    "welcome",
    "welcome_auto_delete",
    "reminders",
    "group_announcements",
    # --- bot management center permissions (default OFF unless enabled) ---
    "goodbye",
    "tag_everyone",
    "moderation",
)

_GROUP_ALIASES = {
    # legacy/welcome-module keys map onto the unified namespace
    "autodel": "welcome_auto_delete",
}


def ensure_group_features(group: dict[str, Any]) -> dict[str, Any]:
    features = group.get("features")
    if not isinstance(features, dict):
        features = {}
        group["features"] = features
    for key in GROUP_FEATURE_KEYS:
        # None/absent == inherit global
        features.setdefault(key, None)
    return features


def feature_enabled(data: dict[str, Any], group: dict[str, Any] | None, key: str) -> bool:
    """Resolve one feature flag with group override > global default."""
    key = _GROUP_ALIASES.get(key, key)
    if key == "bot_enabled" or group is None:
        return global_enabled(data, key)
    if not global_enabled(data, "bot_enabled"):
        return False
    features = ensure_group_features(group)
    override = features.get(key)
    if override is None:
        return global_enabled(data, key)
    return bool(override)


def set_global_feature(data: dict[str, Any], key: str, value: bool) -> bool:
    settings = ensure_bot_settings(data)
    if key not in GLOBAL_FEATURE_DEFAULTS:
        return False
    settings[key] = bool(value)
    return True


def set_group_feature(data: dict[str, Any], group: dict[str, Any], key: str,
                      value: bool | None) -> bool:
    """value=None clears the override back to 'inherit global'."""
    key = _GROUP_ALIASES.get(key, key)
    if key not in GROUP_FEATURE_KEYS:
        return False
    features = ensure_group_features(group)
    features[key] = None if value is None else bool(value)
    return True


def effective_features(data: dict[str, Any], group: dict[str, Any] | None) -> dict[str, Any]:
    """Full resolved view used by the admin UI (shows override vs inherited)."""
    features = ensure_group_features(group) if group else {}
    resolved: dict[str, Any] = {}
    for key in GROUP_FEATURE_KEYS:
        override = features.get(key)
        resolved[key] = {
            "override": override,
            "enabled": feature_enabled(data, group, key),
            "inherited": override is None,
        }
    return resolved


# ---------------------------------------------------------------------------
# Audit log
# ---------------------------------------------------------------------------

AUDIT_LOG_MAX = 1000


def audit_log(data: dict[str, Any], action: str, actor: str | None,
              target: str | None = None, summary: str = "") -> dict[str, Any]:
    entries: list[Any] = data.setdefault("audit_log", [])
    entry = {
        "id": f"audit_{datetime.now().strftime('%Y%m%d%H%M%S%f')}",
        "action": action,
        "actor": str(actor) if actor is not None else "system",
        "target": target or "",
        "summary": summary[:300],
        "at": datetime.now().isoformat(),
    }
    entries.append(entry)
    if len(entries) > AUDIT_LOG_MAX:
        del entries[: len(entries) - AUDIT_LOG_MAX]
    return entry


def recent_audit(data: dict[str, Any], limit: int = 100) -> list[dict[str, Any]]:
    entries = data.get("audit_log", [])
    return [e for e in reversed(entries[-limit:]) if isinstance(e, dict)]


def audit_feature_change(data: dict[str, Any], actor: str | None, scope: str,
                         key: str, old: Any, new: Any, target: str = "") -> None:
    label = "global" if scope == "global" else f"group {target}"
    audit_log(
        data, "feature.change", actor, target=target or scope,
        summary=f"{label}: {key} {old!r} → {new!r}",
    )
