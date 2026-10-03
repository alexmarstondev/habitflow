"""Versioned, idempotent, non-destructive data migrations.

``run_migrations(payload)`` upgrades an already-loaded data dict in place.
Migrations are additive only: they never delete or reinterpret existing
records. The persistence layer snapshots a timestamped backup *before* the
first migration touches a file, giving every deployment a rollback path.
"""
from __future__ import annotations

from typing import Any

LATEST_VERSION = 9


def _ensure_user_economy(user: dict[str, Any]) -> None:
    user.setdefault("xp_total", 0)
    user.setdefault("xp_events", [])
    user.setdefault("xp_by_date", {})
    user.setdefault("xp_keys", [])
    stats = user.setdefault("stats", {})
    for key in (
        "perfect_days",
        "total_checkins",
        "champion_wins",
        "early_count",
        "late_saves",
        "best_habit_streak",
        "habits_completed_total",
        "miss_streak",
        "total_misses",
        "xp_earned_total",
        "xp_lost_total",
    ):
        stats.setdefault(key, 0)
    user.setdefault("achievements", {})
    user.setdefault("checkin_streak_current", 0)
    user.setdefault("checkin_streak_best", 0)


def migrate_v2_to_v3(payload: dict[str, Any]) -> None:
    """Introduce gamification + group structures without touching existing data."""
    users = payload.get("users")
    if isinstance(users, dict):
        for user in users.values():
            if isinstance(user, dict):
                _ensure_user_economy(user)

    groups = payload.setdefault("groups", {})
    if not isinstance(groups, dict):
        payload["groups"] = {}

    scheduler_state = payload.get("scheduler_state")
    if not isinstance(scheduler_state, dict) and scheduler_state is not None:
        payload["scheduler_state"] = {}

    payload["version"] = 3


def migrate_v3_to_v4(payload: dict[str, Any]) -> None:
    """Auto-participation groups, seasons, challenges, freezes, announcements."""
    users = payload.get("users")
    if isinstance(users, dict):
        for user in users.values():
            if not isinstance(user, dict):
                continue
            user.setdefault("streak_freezes", 0)
            user.setdefault("freeze_history", [])
            user.setdefault("badges", [])
            user.setdefault("season_xp", {})
            stats = user.setdefault("stats", {})
            stats.setdefault("last_freeze_level", 0)

    groups = payload.get("groups")
    if isinstance(groups, dict):
        for group in groups.values():
            if not isinstance(group, dict):
                continue
            members = group.get("members")
            if isinstance(members, dict):
                for member in members.values():
                    if isinstance(member, dict):
                        member.setdefault("source", "join")

    seasons = payload.get("seasons")
    if not isinstance(seasons, dict):
        payload["seasons"] = {}

    announcements = payload.get("announcements")
    if not isinstance(announcements, dict):
        payload["announcements"] = {}

    payload["version"] = 4


def migrate_v4_to_v5(payload: dict[str, Any]) -> None:
    """Group welcome/rules/anti-spam settings + onboarding tutorial flag.

    Existing users get ``tutorial_completed=True`` so the new tutorial is only
    shown to genuinely new users. Nothing is removed or reset.
    """
    from .services.group_extras import ensure_group_extras

    users = payload.get("users")
    if isinstance(users, dict):
        for user in users.values():
            if isinstance(user, dict):
                # Old users must never suddenly see the tutorial.
                user.setdefault("tutorial_completed", True)

    groups = payload.get("groups")
    if isinstance(groups, dict):
        for group in groups.values():
            if isinstance(group, dict):
                ensure_group_extras(group)

    pending = payload.get("pending_deletions")
    if not isinstance(pending, list):
        payload["pending_deletions"] = []

    payload["version"] = 5


def migrate_v5_to_v6(payload: dict[str, Any]) -> None:
    """Personal Growth OS structures: focus, goals, connections,
    notifications, external activity. Purely additive containers."""
    users = payload.get("users")
    if isinstance(users, dict):
        for user in users.values():
            if not isinstance(user, dict):
                continue
            user.setdefault("focus_sessions", [])
            user.setdefault("goals", {})
            user.setdefault("connections", {})
            user.setdefault("notifications", [])
            user.setdefault("external_activity", {})

    payload["version"] = 6


def migrate_v7_to_v8(payload: dict[str, Any]) -> None:
    """Normalize containers used by the focus and daily-report APIs."""
    users = payload.get("users")
    if isinstance(users, dict):
        for user in users.values():
            if not isinstance(user, dict):
                continue
            sessions = user.setdefault("focus_sessions", [])
            if not isinstance(sessions, list):
                user["focus_sessions"] = []
            reports = user.setdefault("daily_reports", {})
            if not isinstance(reports, dict):
                user["daily_reports"] = {}
            ensure_latest_user_shape(user)
    payload["version"] = 8


def migrate_v6_to_v7(payload: dict[str, Any]) -> None:
    """Admin control center + email accounts. Additive only.

    - global bot settings container
    - audit log container
    - multi-destination admin report queue
    - per-user email_auth / onboarding containers
    - link codes
    """
    from .services.admin_auth import ensure_bot_settings

    ensure_bot_settings(payload)

    if not isinstance(payload.get("audit_log"), list):
        payload["audit_log"] = []
    if not isinstance(payload.get("admin_report_queue"), list):
        payload["admin_report_queue"] = []
    if not isinstance(payload.get("link_codes"), dict):
        payload["link_codes"] = {}

    users = payload.get("users")
    if isinstance(users, dict):
        for user in users.values():
            if isinstance(user, dict):
                ensure_latest_user_shape(user)

    payload["version"] = 7


def ensure_latest_user_shape(user: dict[str, Any]) -> None:
    """Backfill every additive per-user container introduced up to v8.

    Called from *every* user-creation path (``get_user``,
    ``create_email_account``, nutrition onboarding) as well as from the
    migration chain, so a brand-new account must end up with exactly the
    same key set as an account that was migrated from v2. Before this the
    function only backfilled the v6/v7 keys, leaving new users 19 keys
    short (``xp_total``, ``stats``, ``focus_sessions``, ``daily_reports``,
    ...); nothing crashed because readers default defensively, but the two
    paths silently diverged and would keep doing so on every future
    container.
    """
    # v3 economy + streak counters
    _ensure_user_economy(user)
    # v4 progression containers
    user.setdefault("streak_freezes", 0)
    user.setdefault("freeze_history", [])
    user.setdefault("badges", [])
    user.setdefault("season_xp", {})
    stats = user.setdefault("stats", {})
    stats.setdefault("last_freeze_level", 0)
    # v5: False keeps the tutorial visible for genuinely new accounts
    # (v4->v5 runs earlier in the chain, so existing users already hold True).
    user.setdefault("tutorial_completed", False)
    # v6 personal-OS containers
    user.setdefault("focus_sessions", [])
    user.setdefault("goals", {})
    user.setdefault("connections", {})
    user.setdefault("notifications", [])
    user.setdefault("external_activity", {})
    # v7/v8 containers
    user.setdefault("daily_reports", {})
    user.setdefault("email_auth", {})
    user.setdefault("onboarding", {"done": False})
    user.setdefault("preferences", {"theme": "midnight", "reduce_motion": False})
    nutrition = user.setdefault("nutrition", {})
    if not isinstance(nutrition, dict):
        nutrition = {}
        user["nutrition"] = nutrition
    nutrition.setdefault("version", 1)
    nutrition.setdefault("targets", {"calories": 2000, "protein": 120, "carbs": 250, "fat": 65})
    nutrition.setdefault("entries", [])
    nutrition.setdefault("favorites", [])
    nutrition.setdefault("recent", [])
    nutrition.setdefault("custom_foods", [])


def migrate_v8_to_v9(payload: dict[str, Any]) -> None:
    """Group owner assignment + verified Telegram chat link (Section 9.12).

    Additive only:
    - every group gains an active ``owner`` (creator first, else the member
      who has been around the longest) so role guards are actually reachable;
    - numeric ids (real Telegram chat ids) get ``telegram_chat_id`` backfilled
      — non-numeric hand-seeded ids stay unlinked so the UI never claims a
      connection that does not exist.
    """
    groups = payload.get("groups")
    if isinstance(groups, dict):
        for key, group in groups.items():
            if not isinstance(group, dict):
                continue
            members = group.get("members")
            if not isinstance(members, dict):
                members = {}
                group["members"] = members
            group_id = str(group.get("id") or key)
            numeric_id = group_id.lstrip("-").isdigit()
            if numeric_id:
                group.setdefault("telegram_chat_id", group_id)
            active = {
                member_key: member
                for member_key, member in members.items()
                if isinstance(member, dict) and member.get("status") == "active"
            }
            if any(member.get("role") == "owner" for member in active.values()):
                continue
            if not active:
                continue
            created_by = str(group.get("created_by") or "")
            if created_by in active:
                active[created_by]["role"] = "owner"
            else:
                first = min(
                    active.items(),
                    key=lambda item: str((item[1] or {}).get("joined_at") or ""),
                )
                first[1]["role"] = "owner"
    payload["version"] = 9


MIGRATIONS: dict[int, Any] = {
    2: migrate_v2_to_v3,
    3: migrate_v3_to_v4,
    4: migrate_v4_to_v5,
    5: migrate_v5_to_v6,
    6: migrate_v6_to_v7,
    7: migrate_v7_to_v8,
    8: migrate_v8_to_v9,
}


def run_migrations(payload: dict[str, Any]) -> list[str]:
    """Apply all pending migrations. Returns applied step descriptions."""
    try:
        version = int(payload.get("version") or 2)
    except (TypeError, ValueError):
        version = 2

    applied: list[str] = []
    while version < LATEST_VERSION:
        step = MIGRATIONS.get(version)
        if step is None:
            # Unknown intermediate version: stop rather than guess.
            break
        step(payload)
        applied.append(f"v{version}->v{version + 1}")
        version = int(payload.get("version") or version + 1)
    return applied
