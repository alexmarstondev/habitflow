"""Minute-based scheduling engine for group accountability flows.

A single repeating job scans every active group once per minute and fires:

- deadline reminders (configurable minutes-before, deduplicated per day)
- nightly summaries + champion crowning + miss penalties (idempotent through
  ``days[date].summary_sent_at``)

Why polling instead of one cron entry per group: restarts, Railway deploys,
timezone differences and added groups are handled uniformly, and a missed
window (app down across a deadline) is caught up automatically because we scan
the last few days for unfinalized records.
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from . import groups as groups_service
from ..domain import rules

logger = logging.getLogger("HabitFlow.scheduler")

CATCHUP_DAYS = 3


def _award(data: dict[str, Any], uid: str, amount: int, reason: str,
           context_key: str | None = None, chat_id: str | None = None,
           day_key: str | None = None) -> bool:
    from ..domain.xp import UserXPAccessor

    user = data.get("users", {}).get(uid)
    if not isinstance(user, dict):
        return False
    accessor = UserXPAccessor(
        user,
        save=lambda: None,
        today=(lambda d=day_key: d) if day_key else None,
    )
    applied, _ = accessor.award(amount, reason, context_key=context_key, chat_id=chat_id)
    return applied


def process_group_day(data: dict[str, Any], group: dict[str, Any],
                      now_utc: datetime | None = None) -> dict[str, Any]:
    """Run every due flow for a single group. Returns what fired (for tests)."""
    from ..domain.xp import UserXPAccessor

    fired: dict[str, Any] = {"reminders": [], "summary": False}
    now_local = groups_service.now_in_group(group, now_utc)
    day_key = now_local.date().isoformat()
    day = groups_service.ensure_group_day(group, day_key)
    minutes_left = groups_service.minutes_until_deadline(group, now_local)

    # ---- reminders ---------------------------------------------------
    if minutes_left > 0 and not day["submissions"]:
        pass  # no submissions yet: reminders still useful
    if minutes_left > 0:
        for minutes_before in sorted(group.get("reminder_minutes_before", [])):
            if minutes_left <= minutes_before and minutes_before not in day["reminders_sent"]:
                day["reminders_sent"].append(minutes_before)
                hours_left = max(1, round(minutes_left / 60))
                fired["reminders"].append({
                    "kind": "deadline",
                    "hours_left": hours_left,
                    "minutes_left": minutes_left,
                    "text": (
                        f"⏳ <b>{group.get('title') or 'Group'}</b>\n\n"
                        f"⌛ ~{hours_left}h left to submit today's check-in.\n"
                        f"Use /checkin or the button below."
                    ),
                })

    # ---- nightly summary --------------------------------------------
    if minutes_left <= 0 and not day.get("summary_sent_at"):
        day["summary_sent_at"] = now_local.isoformat()

        # champion (before rendering so the banner is included)
        champion_uid = groups_service.pick_champion(data, group, day_key)
        day["champion_uid"] = champion_uid
        if champion_uid:
            newly_awarded = _award(
                data, champion_uid, rules.XP["champion_bonus"],
                reason="daily champion",
                context_key=f"champion:{group['id']}:{day_key}",
                chat_id=group["id"], day_key=day_key,
            )
            if newly_awarded:
                stats = data.get("users", {}).get(champion_uid, {}).setdefault("stats", {})
                stats["champion_wins"] = int(stats.get("champion_wins", 0)) + 1

        # miss consequences (penalties are context-keyed => idempotent)
        outcomes = groups_service.apply_miss_consequences(data, group, day_key)

        text, _ = groups_service.build_summary_text(data, group, day_key)
        if outcomes:
            warn_lines = []
            for outcome in outcomes:
                member = group.get("members", {}).get(outcome["uid"]) or {}
                name = groups_service.display_name(member, outcome["uid"])
                if outcome.get("afk"):
                    warn_lines.append(f"💤 {name} marked AFK ({outcome['miss_streak']} misses)")
                elif outcome.get("penalty"):
                    warn_lines.append(f"⚠️ {name} −{outcome['penalty']} XP (miss x{outcome['miss_streak']})")
            if warn_lines:
                text += "\n\n<b>⚖️ CONSEQUENCES</b>\n" + "\n".join(warn_lines)

        fired["summary"] = True
        fired["summary_text"] = text
        fired["chat_id"] = group["id"]

    return fired


def catchup_past_days(data: dict[str, Any]) -> list[dict[str, Any]]:
    """Finalize any recent days that never got their summary (e.g. downtime)."""
    fired: list[dict[str, Any]] = []
    now_utc = datetime.now(tz=ZoneInfo("UTC"))
    for group in data.get("groups", {}).values():
        if not isinstance(group, dict) or not group.get("active"):
            continue
        now_local = groups_service.now_in_group(group, now_utc)
        for offset in range(CATCHUP_DAYS, 0, -1):
            day_key = (now_local.date() - timedelta(days=offset)).isoformat()
            day = group.get("days", {}).get(day_key)
            if not isinstance(day, dict) or not day.get("submissions"):
                continue
            if day.get("summary_sent_at"):
                continue
            day["summary_sent_at"] = now_local.isoformat()
            champion_uid = groups_service.pick_champion(data, group, day_key)
            day["champion_uid"] = champion_uid
            if champion_uid:
                newly_awarded = _award(
                    data, champion_uid, rules.XP["champion_bonus"],
                    reason="daily champion",
                    context_key=f"champion:{group['id']}:{day_key}",
                    chat_id=group["id"], day_key=day_key,
                )
                if newly_awarded:
                    stats = data.get("users", {}).get(champion_uid, {}).setdefault("stats", {})
                    stats["champion_wins"] = int(stats.get("champion_wins", 0)) + 1
            groups_service.apply_miss_consequences(data, group, day_key)
            text, _ = groups_service.build_summary_text(data, group, day_key)
            fired.append({"chat_id": group["id"], "text": f"(late report)\n{text}", "catchup_for": day_key})
    return fired


async def engine_tick(app: Any) -> None:
    """Called every minute by the Telegram JobQueue (coroutine job)."""
    from .. import main as habitflow  # late import avoids cycles

    try:
        data = habitflow.data
        dirty = False
        sends: list[tuple[str | int, str]] = []

        for group in list(data.get("groups", {}).values()):
            if not isinstance(group, dict) or not group.get("active"):
                continue
            try:
                fired = process_group_day(data, group)
            except Exception:
                logger.exception("Group %s processing failed", group.get("id"))
                continue
            if fired["reminders"]:
                dirty = True
                for reminder in fired["reminders"]:
                    sends.append((group["id"], reminder["text"]))
            if fired.get("summary"):
                dirty = True
                sends.append((fired["chat_id"], fired["summary_text"]))
                habitflow.sync_user_gamification_state()

        if dirty:
            habitflow.save_data(habitflow.data)

        for chat_id, text in sends:
            try:
                await app.bot.send_message(chat_id=chat_id, text=text, parse_mode="HTML")
            except Exception:
                logger.exception("Scheduled send to %s failed", chat_id)
    except Exception:
        logger.exception("Scheduler tick failed")
