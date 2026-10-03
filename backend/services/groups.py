"""Group accountability service.

Owns everything about Telegram accountability groups: registration, explicit
membership, daily check-ins with deadline awareness, nightly summaries,
champions, miss tracking and leaderboards.

Identity rule: members are keyed by stable Telegram user IDs. Usernames and
display names are cached snapshots only (they may change or disappear).
"""
from __future__ import annotations

from datetime import date as date_cls, datetime, time as dt_time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from ..domain import rules

DEFAULT_TIMEZONE = "Asia/Tehran"
DEFAULT_DEADLINE = "23:00"


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------

def parse_hhmm(value: str, default: str = DEFAULT_DEADLINE) -> str:
    try:
        hour, minute = value.strip().split(":")
        if 0 <= int(hour) <= 23 and 0 <= int(minute) <= 59:
            return f"{int(hour):02d}:{int(minute):02d}"
    except (ValueError, AttributeError):
        pass
    return default


def group_tz(group: dict[str, Any]) -> ZoneInfo:
    try:
        return ZoneInfo(group.get("timezone") or DEFAULT_TIMEZONE)
    except Exception:
        return ZoneInfo(DEFAULT_TIMEZONE)


def group_deadline_time(group: dict[str, Any]) -> dt_time:
    hhmm = parse_hhmm(str(group.get("deadline") or DEFAULT_DEADLINE))
    hour, minute = hhmm.split(":")
    return dt_time(hour=int(hour), minute=int(minute))


def now_in_group(group: dict[str, Any], now_utc: datetime | None = None) -> datetime:
    if now_utc is None:
        now_utc = datetime.now(tz=ZoneInfo("UTC"))
    elif now_utc.tzinfo is None:
        now_utc = now_utc.replace(tzinfo=ZoneInfo("UTC"))
    return now_utc.astimezone(group_tz(group))


def local_today(group: dict[str, Any], now_utc: datetime | None = None) -> date_cls:
    now_local = now_in_group(group, now_utc)
    # The system day rolls over at 02:00 local time, not midnight.
    if now_local.time() < dt_time(2, 0):
        return now_local.date() - timedelta(days=1)
    return now_local.date()


def minutes_until_deadline(group: dict[str, Any], now_local: datetime) -> float:
    deadline_dt = datetime.combine(now_local.date(), group_deadline_time(group), tzinfo=now_local.tzinfo)
    return (deadline_dt - now_local).total_seconds() / 60.0


# ---------------------------------------------------------------------------
# registry / membership
# ---------------------------------------------------------------------------

def ensure_group(data: dict[str, Any], chat_id: int | str, title: str, chat_type: str,
                 created_by: int | str | None = None, now_iso: str | None = None) -> dict[str, Any]:
    groups: dict[str, Any] = data.setdefault("groups", {})
    key = str(chat_id)
    group = groups.get(key)
    if not isinstance(group, dict):
        group = {
            "id": key,
            "title": title,
            "type": chat_type,
            "timezone": DEFAULT_TIMEZONE,
            "deadline": DEFAULT_DEADLINE,
            "reminder_minutes_before": [60],
            "created_by": created_by,
            "created_at": now_iso,
            "active": True,
            "members": {},
            "days": {},
            "settings": {},
            # The group record exists because the bot observed this chat —
            # that server-side event is the verified link (Section 9.12).
            "telegram_chat_id": key,
        }
        groups[key] = group
        if created_by is not None:
            # The creator becomes the owner; without this every role guard
            # would 403 forever (Section 9.12 owner assignment).
            upsert_member(group, created_by, now_iso=now_iso, source="join", role="owner")
    else:
        group["active"] = True
        if title:
            group["title"] = title
        
    # welcome / rules / spam defaults (idempotent, additive)
    from .group_extras import ensure_group_extras

    ensure_group_extras(group)
    return group


def get_group(data: dict[str, Any], chat_id: int | str) -> dict[str, Any] | None:
    group = data.get("groups", {}).get(str(chat_id))
    return group if isinstance(group, dict) else None


def deactivate_group(group: dict[str, Any], now_iso: str | None = None) -> None:
    group["active"] = False
    group["removed_at"] = now_iso


ROLES = ("owner", "admin", "member")
ROLE_RANK = {"member": 1, "admin": 2, "owner": 3}


def member_role(member: dict[str, Any] | None) -> str:
    """Role of a group member. Absent/invalid values fall back to "member"."""
    role = str((member or {}).get("role") or "member")
    return role if role in ROLES else "member"


def has_role(member: dict[str, Any] | None, minimum: str) -> bool:
    """Server-side authorization check. Never trust a client-supplied flag."""
    return ROLE_RANK[member_role(member)] >= ROLE_RANK[minimum]


def member_lookup_keys(user_id: int | str, user: dict[str, Any] | None = None) -> list[str]:
    """All member-table keys this account may act as (Section 9.12 linking).

    A web account linked through the explicit Telegram linking flow shares the
    group membership stored under its Telegram id — the mapping goes through
    ``email_auth.telegram_linked_id``, never through a client-supplied id.
    """
    keys = [str(user_id)]
    linked = str(((user or {}).get("email_auth") or {}).get("telegram_linked_id") or "")
    if linked.isdigit() and linked not in keys:
        keys.append(linked)
    return keys


def resolve_member(group: dict[str, Any], user_id: int | str,
                   user: dict[str, Any] | None = None) -> tuple[str | None, dict[str, Any] | None]:
    """Active member record for this account (direct or linked), else (None, None)."""
    members = group.get("members") or {}
    for key in member_lookup_keys(user_id, user):
        member = members.get(key)
        if isinstance(member, dict) and member.get("status") == "active":
            return key, member
    return None, None


def upsert_member(group: dict[str, Any], user_id: int | str, username: str = "",
                  first_name: str = "", now_iso: str | None = None,
                  source: str = "join", role: str | None = None) -> dict[str, Any]:
    """Register/reconfirm a member.

    ``source`` records *why* this person participates:
      - "join"    explicit /join or check-in opt-in
      - "auto"    known HabitFlow user detected among group members
    ``role`` is the authorization role (owner/admin/member); it is only ever set
    from a server-side decision, never from a client request body.
    """
    members: dict[str, Any] = group.setdefault("members", {})
    key = str(user_id)
    member = members.get(key)
    if not isinstance(member, dict):
        member = {
            "joined_at": now_iso,
            "username": username or "",
            "first_name": first_name or "",
            "status": "active",
            "miss_streak": 0,
            "total_misses": 0,
            "source": source,
            "role": "member",
        }
        members[key] = member
    else:
        if member.get("status") == "left" and source in ("join", "checkin"):
            # an explicit re-opt-in reactivates membership; passive presence does not
            member["status"] = "active"
            member["joined_at"] = now_iso or member.get("joined_at")
        if username:
            member["username"] = username
        if first_name:
            member["first_name"] = first_name
        member.setdefault("source", source)
    member.setdefault("role", "member")
    if role in ROLES:
        member["role"] = role
    return member


def touch_presence(group: dict[str, Any], user_id: int | str, username: str = "",
                   first_name: str = "", now_iso: str | None = None) -> bool:
    """Record that a KNOWN HabitFlow user is present in the group.

    Auto-participation core: known users never need /join. Returns True when
    a new membership was created. Unknown strangers are ignored entirely so
    they can never be unfairly counted as missing.
    """
    members: dict[str, Any] = group.setdefault("members", {})
    key = str(user_id)
    existing = members.get(key)
    if isinstance(existing, dict):
        changed = False
        if existing.get("status") == "left":
            return False   # deliberate leave persists
        if username and existing.get("username") != username:
            existing["username"] = username
            changed = True
        if first_name and existing.get("first_name") != first_name:
            existing["first_name"] = first_name
            changed = True
        _ = changed
        return False
    members[key] = {
        "joined_at": now_iso,
        "username": username or "",
        "first_name": first_name or "",
        "status": "active",
        "miss_streak": 0,
        "total_misses": 0,
        "source": "auto",
    }
    return True


def remove_member(group: dict[str, Any], user_id: int | str) -> bool:
    member = group.get("members", {}).get(str(user_id))
    if isinstance(member, dict):
        member["status"] = "left"
        member["left_at"] = member.get("left_at")
        return True
    return False


def active_members(group: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {
        uid: m for uid, m in group.get("members", {}).items()
        if isinstance(m, dict) and m.get("status") == "active"
    }


def display_name(member: dict[str, Any], user_id: str) -> str:
    if member.get("username"):
        return f"@{member['username']}"
    return member.get("first_name") or f"user {user_id}"


# ---------------------------------------------------------------------------
# day records & submissions
# ---------------------------------------------------------------------------

def ensure_group_day(group: dict[str, Any], day_key: str) -> dict[str, Any]:
    days: dict[str, Any] = group.setdefault("days", {})
    record = days.get(day_key)
    if not isinstance(record, dict):
        record = {"submissions": {}, "reminders_sent": [], "summary_sent_at": None,
                  "champion_uid": None}
        days[day_key] = record
    record.setdefault("submissions", {})
    record.setdefault("reminders_sent", [])
    return record


def submit_checkin(
    data: dict[str, Any],
    group: dict[str, Any],
    user_id: int | str,
    *,
    now_local: datetime,
    source: str = "button",
    save: Any = None,
) -> dict[str, Any]:
    """Record a member's daily check-in. Idempotent per member/day.

    Returns a result descriptor: {already, early, minutes_left, first, order}.
    """
    day_key = now_local.date().isoformat()
    day = ensure_group_day(group, day_key)
    submissions = day["submissions"]
    uid = str(user_id)

    minutes_left = minutes_until_deadline(group, now_local)
    already = uid in submissions
    result: dict[str, Any] = {
        "already": already,
        "early": bool(minutes_left >= rules.XP["early_window_minutes"]),
        "minutes_left": round(minutes_left),
        "first": False,
        "order": len(submissions) + 1,
    }

    if not already:
        submissions[uid] = {
            "at": now_local.isoformat(),
            "early": result["early"],
            "source": source,
        }
        # order/first computed after insertion
        ordered = sorted(
            submissions.items(),
            key=lambda kv: kv[1].get("at", ""),
        )
        result["order"] = len(ordered)
        result["first"] = bool(ordered and ordered[0][0] == uid)

        member = group.get("members", {}).get(uid)
        if isinstance(member, dict):
            member["miss_streak"] = 0
            stats = data.setdefault("users", {}).setdefault(uid, {}).setdefault("stats", {})
            stats["total_checkins"] = int(stats.get("total_checkins", 0)) + 1
            if result["early"]:
                stats["early_count"] = int(stats.get("early_count", 0)) + 1
            if minutes_left <= rules.XP["early_window_minutes"] and minutes_left > 0:
                stats["late_saves"] = int(stats.get("late_saves", 0)) + 1

        if save is not None:
            save()
    return result


def is_expected_participant(data: dict[str, Any], uid: str, member: dict[str, Any]) -> bool:
    """Who owes a daily check-in?

    - explicit opt-ins ("join"/"checkin") always count;
    - auto-detected members count ONLY when they are known HabitFlow users
      (they have interacted with the bot privately at least once).
    Strangers seen in chat are never unfairly counted as missing.
    """
    if member.get("status") != "active":
        return False
    if member.get("source") in ("join", "checkin"):
        return True
    return uid in data.get("users", {})


def expected_members(data: dict[str, Any], group: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {
        uid: m for uid, m in active_members(group).items()
        if is_expected_participant(data, uid, m)
    }


def missed_members(data: dict[str, Any], group: dict[str, Any], day_key: str) -> list[tuple[str, dict[str, Any]]]:
    """Expected participants who have NOT submitted for the day.

    Members preserved by a streak freeze are excluded here and rendered in
    their own section by the summary renderer.
    """
    day = group.get("days", {}).get(day_key) or {}
    submitted = set((day.get("submissions") or {}).keys())
    frozen = set(day.get("frozen") or [])
    missed = []
    for uid, member in expected_members(data, group).items():
        joined = str(member.get("joined_at") or "")
        if joined[:10] > day_key:
            continue
        if uid not in submitted and uid not in frozen:
            missed.append((uid, member))
    return missed


# ---------------------------------------------------------------------------
# summaries, champion, penalties
# ---------------------------------------------------------------------------

def build_summary_text(data: dict[str, Any], group: dict[str, Any], day_key: str) -> tuple[str, str | None]:
    """Persian nightly accountability report (sent once per group/day)."""
    day = group.get("days", {}).get(day_key) or {}
    subs: dict[str, dict[str, Any]] = day.get("submissions") or {}
    members = group.get("members", {})
    frozen_uids = list(day.get("frozen") or [])

    submitted_rows = sorted(subs.items(), key=lambda kv: kv[1].get("at", ""))
    missed = missed_members(data, group, day_key)
    total_expected = len(submitted_rows) + len(missed) + len(frozen_uids)
    participation_pct = round(len(submitted_rows) / total_expected * 100) if total_expected else 0

    medals = ["🥇", "🥈", "🥉"]
    sep = "━" * 13
    lines = [
        "🌙 <b>گزارش نهایی امروز — HabitFlow</b>",
        f"📅 {day_key}",
        "",
        sep,
        "",
        f"✅ <b>لیست تحویل دادند ({len(submitted_rows)})</b>",
        "",
    ]
    if submitted_rows:
        for index, (uid, sub) in enumerate(submitted_rows):
            member = members.get(uid) or {}
            name = display_name(member, uid)
            medal = medals[index] if index < len(medals) else "•"
            user_row = data.get("users", {}).get(uid) or {}
            streak = int(user_row.get("checkin_streak_current", 0))
            early_mark = " ⚡" if sub.get("early") else ""
            streak_part = f" 🔥 {streak} روز" if streak else ""
            lines.append(f"{medal} {name}{early_mark}{streak_part}")
    else:
        lines.append("امروز هیچ‌کس لیست تحویل نداد 😅")

    lines += ["", sep, ""]

    if frozen_uids:
        lines.append(f"❄️ <b>با Streak Freeze حفظ شد ({len(frozen_uids)})</b>")
        for uid in frozen_uids:
            member = members.get(uid) or {}
            lines.append(f"• {display_name(member, uid)}")
        lines.append("")

    lines.append(f"⚠️ <b>هنوز تحویل ندادند ({len(missed)})</b>")
    if missed:
        for uid, member in missed:
            name = display_name(member, uid)
            miss_streak = int(member.get("miss_streak", 0)) + 1
            tone = "" if miss_streak <= 1 else f" ({miss_streak} روز متوالی)"
            lines.append(f"• {name}{tone}")
    else:
        lines.append("🎉 هیچ‌کس! مشارکت کامل.")

    lines += [
        "",
        sep,
        "",
        "📊 <b>آمار امروز</b>",
        "",
        f"مشارکت: %{participation_pct}",
        f"تحویل داده: {len(submitted_rows)}",
        f"غایب: {len(missed)}",
    ]

    champion_uid = pick_champion(data, group, day_key)
    if champion_uid:
        member = members.get(champion_uid) or {}
        lines += [
            "",
            "🏆 <b>قهرمان امروز:</b>",
            display_name(member, champion_uid),
            "⚡ +50 XP",
        ]

    lines += [
        "",
        sep,
        "",
        "💬 فردا دوباره رقابت شروع می‌شه. ببینیم کی می‌تونه صدر جدول رو نگه داره 🔥",
    ]
    return "\n".join(lines), champion_uid




def pick_champion(data: dict[str, Any], group: dict[str, Any], day_key: str) -> str | None:
    """Daily champion = highest XP gained that day among group members.

    Ties resolve by earliest submission that day, then by user id for
    determinism. Returns the member user id or None when nobody qualifies.
    """
    candidates: list[tuple[str, int, str]] = []
    members = active_members(group)
    for uid in members:
        user = data.get("users", {}).get(uid)
        gained = int((user or {}).get("xp_by_date", {}).get(day_key, 0))
        if gained <= 0:
            continue
        sub_at = ((group.get("days", {}).get(day_key) or {}).get("submissions") or {}).get(uid, {})
        candidates.append((uid, gained, str(sub_at.get("at") or "")))
    if not candidates:
        return None
    candidates.sort(key=lambda item: (-item[1], item[2], item[0]))
    return candidates[0][0]


def apply_miss_consequences(
    data: dict[str, Any],
    group: dict[str, Any],
    day_key: str,
    save: Any = None,
    penalties: bool = True,
    freezes: bool = True,
) -> list[dict[str, Any]]:
    """Update miss counters for members who missed ``day_key``.

    Streak freezes are consumed first (when ``freezes`` is on): an eligible
    member with a live streak and a stored freeze gets the day protected
    instead of penalised. XP penalties apply only when ``penalties`` is on —
    miss counters always advance so AFK tracking stays truthful. Idempotent
    through the member's ``last_missed_day`` marker.
    """
    from ..domain.xp import UserXPAccessor  # local import to avoid cycles
    from . import progression

    outcomes: list[dict[str, Any]] = []
    day_record = ensure_group_day(group, day_key)
    frozen_list: list[str] = list(day_record.get("frozen") or [])

    for uid, member in missed_members(data, group, day_key):
        # Idempotency guard: never count the same group/day miss twice.
        if member.get("last_missed_day") == day_key:
            outcomes.append({"uid": uid, "miss_streak": int(member.get("miss_streak", 0)),
                             "penalty": 0, "afk": False, "duplicate": True})
            continue
        member["last_missed_day"] = day_key

        user = data.get("users", {}).get(uid)
        # Streak Freeze: protect a live streak before any penalty applies.
        if freezes and isinstance(user, dict) and progression.freeze_protects_streak(user) \
                and progression.consume_freeze(user, day_key):
            frozen_list.append(uid)
            day_record["frozen"] = frozen_list
            personal_day = (user.setdefault("days", {}).setdefault(day_key, {}))
            personal_day["freeze_used"] = True
            outcomes.append({"uid": uid, "frozen": True, "penalty": 0})
            continue

        if user is None:
            # Unknown users cannot be penalised economically.
            member["miss_streak"] = int(member.get("miss_streak", 0)) + 1
            member["total_misses"] = int(member.get("total_misses", 0)) + 1
            continue
        member["miss_streak"] = int(member.get("miss_streak", 0)) + 1
        member["total_misses"] = int(member.get("total_misses", 0)) + 1
        streak = member["miss_streak"]

        outcome: dict[str, Any] = {"uid": uid, "miss_streak": streak, "penalty": 0, "afk": False}
        if streak >= rules.MISS_RULES["afk_after"]:
            member["status"] = "afk"
            outcome["afk"] = True
        elif penalties and streak >= rules.MISS_RULES["penalize_after"]:
            accessor = UserXPAccessor(
                data["users"][uid],
                save=save,
                today=lambda d=day_key: d,
            )
            applied, _ = accessor.award(
                -abs(rules.XP["miss_penalty"]),
                reason=f"missed check-in x{streak}",
                context_key=f"miss:{group['id']}:{day_key}:{uid}",
                chat_id=group["id"],
            )
            outcome["penalty"] = abs(rules.XP["miss_penalty"]) if applied else 0
            outcome["duplicate"] = not applied
        outcomes.append(outcome)

        if save is not None and outcome.get("afk"):
            save()
    return outcomes


# ---------------------------------------------------------------------------
# leaderboards
# ---------------------------------------------------------------------------

def leaderboard(
    data: dict[str, Any],
    group: dict[str, Any],
    period: str = "all",
    *,
    today_key: str | None = None,
) -> list[dict[str, Any]]:
    """Ranked member rows for a period: today | week | month | all.

    Ranking factors (in order): XP gained in period, check-in streak,
    total XP. Output is deterministic.
    """
    from datetime import date as _date, timedelta as _timedelta

    rows: list[dict[str, Any]] = []
    today = _date.fromisoformat(today_key) if today_key else _date.today()
    for uid, member in active_members(group).items():
        user = data.get("users", {}).get(uid) or {}
        if period == "all":
            gained = int(user.get("xp_total", 0))
        else:
            by_date = user.get("xp_by_date", {})
            if period == "today":
                keys = [today.isoformat()]
            elif period == "week":
                start = today - _timedelta(days=today.weekday())
                keys = [(start + _timedelta(days=i)).isoformat() for i in range(7)]
            else:  # month
                start = today.replace(day=1)
                next_month = (_date(today.year + 1, 1, 1) if today.month == 12
                              else today.replace(month=today.month + 1, day=1))
                days_count = (next_month - start).days
                keys = [(start + _timedelta(days=i)).isoformat() for i in range(days_count)]
            gained = sum(int(by_date.get(k, 0)) for k in keys)
        rows.append({
            "uid": uid,
            "name": display_name(member, uid),
            "xp_gained": gained,
            "xp_total": int(user.get("xp_total", 0)),
            "checkin_streak": int(user.get("checkin_streak_current", 0)),
        })
    rows.sort(key=lambda r: (-r["xp_gained"], -r["checkin_streak"], -r["xp_total"], r["uid"]))
    for position, row in enumerate(rows, start=1):
        row["rank"] = position
    return rows


def format_leaderboard(data: dict[str, Any], group: dict[str, Any], period: str = "all",
                       *, today_key: str | None = None) -> str:
    titles = {"today": "TODAY", "week": "THIS WEEK", "month": "THIS MONTH", "all": "ALL TIME"}
    rows = leaderboard(data, group, period, today_key=today_key)[:10]
    medals = ["🥇", "🥈", "🥉"]
    lines = [
        "🏆 <b>HABITFLOW LEADERBOARD</b>",
        f"👥 {group.get('title') or 'Group'} · {titles.get(period, period.upper())}",
        "",
    ]
    if not rows:
        lines.append("No active members yet. Use /join to enter the arena!")
    for row in rows:
        rank = row["rank"]
        prefix = medals[rank - 1] if rank <= len(medals) else f"{rank}."
        streak = f"\n🔥 Streak: {row['checkin_streak']}" if row["checkin_streak"] else ""
        lines.append(f"{prefix} <b>{row['name']}</b>\n⚡ {row['xp_gained']} XP · Σ {row['xp_total']}{streak}")
    return "\n".join(lines)
