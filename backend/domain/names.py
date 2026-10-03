"""Display-name resolution shared by every surface (Section 0.6).

Telegram stores a deleted account's placeholder in ``display_name`` and a
merged account keeps only a ``merged_into`` pointer. Both are account *state*,
never a name, so no screen may render them as one. Leaderboard, Home greeting
and Settings all read names, and they were each resolving them independently:
one leaked the literal "Deleted Account" into a ranked row, the others collapsed
to an empty string. This module is dependency-free so the API layer, the bot and
the services all call the same resolver instead of re-implementing the rule.
"""
from __future__ import annotations

from typing import Any

# Telegram reports a deleted account as this literal string. It is account
# state, not a name, so it must never be concatenated into a greeting (Section 9.1).
TOMBSTONE_DISPLAY_NAMES = {"deleted account", "account deleted", "deleted", "حساب حذف شده", "حساب حذف‌شده"}


def is_deleted_account(user: dict[str, Any]) -> bool:
    """True for a merged tombstone or a Telegram-deleted account record.

    Ranking queries must drop these rows outright: a removed user cannot hold
    a leaderboard position, let alone first place (Section 0.6).
    """
    merged = user.get("merged_into")
    if isinstance(merged, str) and merged.strip():
        return True
    raw = str(user.get("display_name") or "").strip()
    return bool(raw) and raw.lower() in TOMBSTONE_DISPLAY_NAMES


def public_display_name(user: dict[str, Any]) -> str:
    """Display name that is safe to render in the UI.

    Empty when the record has no name *or* only carries account state, so a
    caller can tell "render a fallback" from "render this string".
    """
    name = str(user.get("display_name") or "").strip()
    if not name or name.lower() in TOMBSTONE_DISPLAY_NAMES:
        return ""
    return name


def resolved_display_name(user: dict[str, Any]) -> str:
    """The one resolver every screen should call.

    Real name first, then the Telegram handle. Never a raw account-state
    string, and "" only when the record genuinely knows nothing.
    """
    name = " ".join(p for p in (user.get("first_name"), user.get("last_name")) if p).strip()
    name = name or public_display_name(user)
    return name or str(user.get("username") or "").strip()
