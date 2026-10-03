"""Seasons, weekly challenges and streak freezes.

All state lives inside the persisted data dict; every reward path is
idempotent through explicit context keys or recorded markers. Pure helpers
are separated from store-mutating ones for testability.
"""
from __future__ import annotations

from datetime import date as date_cls, datetime, timedelta
from typing import Any

from ..domain.names import is_deleted_account, resolved_display_name

MAX_FREEZES = 3
FREEZE_EVERY_LEVEL = 10          # +1 freeze at level 10, 20, 30...
SEASON_LENGTH_DAYS = 30
FA_DIGITS = {1: "۱", 2: "۲", 3: "۳", 4: "۴", 5: "۵", 6: "۶", 7: "۷", 8: "۸", 9: "۹", 10: "۱۰"}

WEEKLY_XP_REWARD = 100

# Deterministic weekly challenge pool — picked by ISO week parity.
WEEKLY_POOL: list[dict[str, Any]] = [
    {
        "key": "no_miss",
        "title": "هیچ روزی را از دست نده",
        "description": "هر روزِ این هفته لیستت را تحویل بده.",
        "target": 7,
        "unit": "روز",
    },
    {
        "key": "early_bird",
        "title": "زودتر از همه",
        "description": "۳ روز از هفته را قبل از ساعت ۲۰ چک‌این کن.",
        "target": 3,
        "unit": "روز",
    },
    {
        "key": "perfect_three",
        "title": "سه‌گانهٔ کمال",
        "description": "۳ روز این هفته همهٔ عادت‌هایت را کامل کن.",
        "target": 3,
        "unit": "روز",
    },
]

# Section 9.10 category taxonomy — pool entries carry their own category.
WEEKLY_CATEGORY = {"no_miss": "consistency", "early_bird": "consistency", "perfect_three": "habits"}

# Computed official challenges (Section 9.10's Focus/Study/Health categories).
# Short, human, Persian titles — the naming rule from the spec.
EXTRA_CHALLENGES: list[dict[str, Any]] = [
    {
        "key": "focus_10h", "category": "focus",
        "title": "۱۰ ساعت تمرکز",
        "description": "در این هفته در مجموع ۱۰ ساعت تمرکز کن.",
        "goal": "۶۰۰ دقیقه تمرکز تا پایان هفته",
        "target": 600, "unit": "دقیقه", "xp": 50,
    },
    {
        "key": "study_50_tests", "category": "study",
        "title": "۵۰ تست",
        "description": "در این هفته ۵۰ تست کار کن.",
        "goal": "۵۰ تست تا پایان هفته",
        "target": 50, "unit": "تست", "xp": 50,
    },
    {
        "key": "log_7_days", "category": "health",
        "title": "۷ روز ثبت غذا",
        "description": "هر روزِ این هفته غذایت را ثبت کن.",
        "goal": "۷ روز ثبت غذا تا پایان هفته",
        "target": 7, "unit": "روز", "xp": 50,
    },
]


# ---------------------------------------------------------------------------
# seasons
# ---------------------------------------------------------------------------

def current_season(data: dict[str, Any]) -> dict[str, Any] | None:
    return data.get("seasons", {}).get("current")


def season_xp_for(user: dict[str, Any], season_id: str | None) -> int:
    if not season_id:
        return 0
    return int((user.get("season_xp") or {}).get(season_id, 0))


def ensure_current_season(data: dict[str, Any], today: date_cls) -> dict[str, Any] | None:
    """Open the first season lazily; rotate when one expires. Idempotent.

    Rotation awards permanent badges to the top finishers before opening the
    next season. Existing XP is never touched.
    """
    seasons: dict[str, Any] = data.setdefault("seasons", {})
    current = seasons.get("current")

    if isinstance(current, dict):
        end = _parse_date(current.get("end_date"))
        if end is None or today <= end:
            return current
        if not current.get("finalized"):
            _finalize_season(data, current, today)
        # fall through to open the next season

    number = int((current or {}).get("number") or 0) + 1
    nxt = {
        "id": f"s{number}",
        "number": number,
        # Short, human, Persian naming (Section 9.10 naming rule).
        "title": f"فصل {FA_DIGITS.get(number, number)}",
        "start_date": today.isoformat(),
        "end_date": (today + timedelta(days=SEASON_LENGTH_DAYS - 1)).isoformat(),
        "finalized": False,
    }
    seasons["current"] = nxt
    return nxt


def _finalize_season(data: dict[str, Any], season: dict[str, Any], today: date_cls) -> None:
    """Award permanent badges for the top finishers, then mark finalized."""
    standings: list[tuple[str, int]] = []
    for uid, user in data.get("users", {}).items():
        xp = season_xp_for(user if isinstance(user, dict) else {}, season["id"])
        if xp > 0:
            standings.append((uid, xp))
    standings.sort(key=lambda item: (-item[1], item[0]))

    for rank, (uid, _xp) in enumerate(standings, start=1):
        user = data.get("users", {}).get(uid)
        if not isinstance(user, dict):
            continue
        if rank == 1:
            badge_key, badge_title = "season_champion", "🥇 قهرمان فصل"
        elif rank <= 3:
            badge_key, badge_title = "elite_challenger", "🥈 چالش‌گر نخبه"
        elif rank <= 10:
            badge_key, badge_title = "top10", "🎖 ده برتر فصل"
        else:
            continue
        badges: list[dict[str, Any]] = user.setdefault("badges", [])
        if not any(b.get("season_id") == season["id"] and b.get("key") == badge_key for b in badges):
            badges.append({
                "key": badge_key,
                "title": badge_title,
                "season_id": season["id"],
                "earned_at": today.isoformat(),
            })

    season["finalized"] = True
    season["finalized_at"] = datetime.now().isoformat()


def season_standings(data: dict[str, Any], limit: int = 10) -> tuple[dict[str, Any] | None, list[dict[str, Any]]]:
    """(current_season, ranked rows) for UI/bot rendering."""
    season = current_season(data)
    if not isinstance(season, dict):
        return None, []
    rows = []
    for uid, user in data.get("users", {}).items():
        if not isinstance(user, dict) or is_deleted_account(user):
            continue
        xp = season_xp_for(user, season["id"])
        if xp > 0:
            name = user.get("username") and f"@{user['username']}" or resolved_display_name(user) or f"user {uid}"
            rows.append({"uid": uid, "name": name, "xp": xp})
    rows.sort(key=lambda r: (-r["xp"], r["uid"]))
    for i, row in enumerate(rows, start=1):
        row["rank"] = i
    return season, rows[:limit]


def add_season_xp(user: dict[str, Any], amount: int, season: dict[str, Any] | None) -> None:
    """Mirror an XP delta into the active season ledger (called by award paths)."""
    if not season or not amount:
        return
    season_map = user.setdefault("season_xp", {})
    sid = season["id"]
    season_map[sid] = int(season_map.get(sid, 0)) + int(amount)


# ---------------------------------------------------------------------------
# weekly challenges
# ---------------------------------------------------------------------------

def week_start(today: date_cls) -> date_cls:
    """Persian-style week starting Saturday."""
    days_since_saturday = (today.weekday() + 2) % 7   # Mon=0 → Sat start offset
    return today - timedelta(days=days_since_saturday)


def iso_week_key(today: date_cls) -> str:
    start = week_start(today)
    return f"{start.isocalendar().year}-w{start.isocalendar().week}"


def weekly_challenge_for(today: date_cls) -> dict[str, Any]:
    pool = WEEKLY_POOL[int(iso_week_key(today).split("-w")[1]) % len(WEEKLY_POOL)]
    return dict(pool)


def weekly_progress(user: dict[str, Any], today: date_cls) -> dict[str, Any]:
    """Real progress of this week's challenge from immutable day records."""
    challenge = weekly_challenge_for(today)
    start = week_start(today)
    days_map = user.get("days", {})

    submitted = 0
    early = 0
    perfect = 0
    cursor = start
    while cursor <= today:
        day = days_map.get(cursor.isoformat())
        if isinstance(day, dict):
            if day.get("submitted"):
                submitted += 1
            submitted_at = day.get("submitted_at")
            if submitted_at:
                try:
                    hour = int(str(submitted_at)[11:13])
                except (TypeError, ValueError):
                    hour = 23
                if hour < 20:
                    early += 1
            snapshot = day.get("habit_snapshot") or []
            done_ids = {str(i) for i in (day.get("completed_habits") or [])}
            if snapshot and all(str(h.get("id")) in done_ids for h in snapshot):
                perfect += 1
        cursor += timedelta(days=1)

    key = challenge["key"]
    progress = {"no_miss": submitted, "early_bird": early, "perfect_three": perfect}[key]
    target = int(challenge["target"])
    completed_marker = user.get("weekly_challenges", {}).get(iso_week_key(today))
    return {
        "week": iso_week_key(today),
        "key": key,
        "title": challenge["title"],
        "description": challenge["description"],
        "progress": min(progress, target),
        "target": target,
        "done": bool(completed_marker) or progress >= target,
        "claimed": bool(completed_marker),
    }


def week_bounds(today: date_cls) -> tuple[date_cls, date_cls]:
    start = week_start(today)
    return start, start + timedelta(days=6)


def extra_challenge_progress(user: dict[str, Any], today: date_cls) -> list[dict[str, Any]]:
    """This week's real progress for the computed focus/study/health challenges."""
    start, end = week_bounds(today)
    start_key, end_key = start.isoformat(), end.isoformat()

    focus_minutes = 0
    tests_done = 0
    for session in user.get("focus_sessions") or []:
        if not isinstance(session, dict) or session.get("status") in {"active", "paused"}:
            continue
        day_key = str(session.get("date") or session.get("started_at") or "")[:10]
        if not (start_key <= day_key <= end_key):
            continue
        focus_minutes += int(session.get("minutes") or 0)
        tests_done += int(session.get("tests_correct") or 0) + int(session.get("tests_wrong") or 0)

    logged_days = 0
    days_map = user.get("days") or {}
    cursor = start
    while cursor <= end:
        day = days_map.get(cursor.isoformat())
        if isinstance(day, dict) and (day.get("nutrition") or {}).get("entries"):
            logged_days += 1
        cursor += timedelta(days=1)

    values = {"focus_10h": focus_minutes, "study_50_tests": tests_done, "log_7_days": logged_days}
    out: list[dict[str, Any]] = []
    for definition in EXTRA_CHALLENGES:
        raw = values[definition["key"]]
        out.append({
            **definition,
            "progress": min(raw, int(definition["target"])),
            "done": raw >= int(definition["target"]),
            "start_date": start_key,
            "end_date": end_key,
            "duration_days": 7,
        })
    return out


def weekly_participants(data: dict[str, Any], start: date_cls, end: date_cls) -> int:
    """Distinct users who submitted a daily list inside the challenge window."""
    start_key, end_key = start.isoformat(), end.isoformat()
    count = 0
    for user in data.get("users", {}).values():
        if not isinstance(user, dict) or is_deleted_account(user):
            continue
        for day_key, day in (user.get("days") or {}).items():
            if start_key <= day_key <= end_key and isinstance(day, dict) and day.get("submitted"):
                count += 1
                break
    return count


def claim_extra_challenges(data: dict[str, Any], uid: str, today: date_cls,
                           save: Any = None) -> list[dict[str, Any]]:
    """Award every completed computed challenge once per user/week.

    Idempotency lives in the XP ledger's context keys, so no marker storage is
    needed; the API reports ``claimed`` via ``has_context`` on the same key.
    """
    user = data.get("users", {}).get(uid)
    if not isinstance(user, dict):
        return []
    from ..domain.xp import UserXPAccessor

    accessor = UserXPAccessor(user, save=save, today=lambda: today.isoformat())
    week = iso_week_key(today)
    awarded: list[dict[str, Any]] = []
    for item in extra_challenge_progress(user, today):
        if not item["done"]:
            continue
        applied, _total = accessor.award(
            int(item["xp"]),
            reason=f"challenge:{item['key']}",
            context_key=f"challenge:{item['key']}:{week}:{uid}",
        )
        if applied:
            awarded.append({"key": item["key"], "title": item["title"], "xp": int(item["xp"])})
    return awarded


def claim_weekly_if_done(data: dict[str, Any], uid: str, today: date_cls,
                         save: Any = None) -> dict[str, Any] | None:
    """Award the weekly challenge once per user/week. Returns award info."""
    from ..domain.xp import UserXPAccessor

    user = data.get("users", {}).get(uid)
    if not isinstance(user, dict):
        return None
    progress = weekly_progress(user, today)
    if not progress["done"] or progress["claimed"]:
        return None

    week = progress["week"]
    reward = WEEKLY_XP_REWARD
    accessor = UserXPAccessor(user, save=save, today=lambda: today.isoformat())
    applied, total = accessor.award(
        reward,
        reason=f"weekly:{progress['key']}",
        context_key=f"challenge:weekly:{week}:{uid}",
    )
    if not applied:
        progress["claimed"] = True
        return None

    weekly_map = user.setdefault("weekly_challenges", {})
    entry = weekly_map.get(week)
    if not entry:
        weekly_map[week] = {
            "key": progress["key"],
            "completed_at": datetime.now().isoformat(),
            "xp": reward,
        }
        badges: list[dict[str, Any]] = user.setdefault("badges", [])
        badges.append({
            "key": f"weekly_{progress['key']}",
            "title": f"🎯 {progress['title']}",
            "season_id": (data.get("seasons", {}).get("current") or {}).get("id"),
            "earned_at": today.isoformat(),
        })
    if save is not None:
        save()
    return {"week": week, "title": progress["title"], "xp": reward, "total": total}


# ---------------------------------------------------------------------------
# streak freezes
# ---------------------------------------------------------------------------

def grant_level_freezes(user: dict[str, Any], level: int) -> int:
    """Grant a freeze at each FREEZE_EVERY_LEVEL milestone (capped inventory)."""
    stats = user.setdefault("stats", {})
    last = int(stats.get("last_freeze_level", 0))
    granted = 0
    milestone = ((last // FREEZE_EVERY_LEVEL) + 1) * FREEZE_EVERY_LEVEL
    while milestone <= level:
        if int(user.get("streak_freezes", 0)) < MAX_FREEZES:
            user["streak_freezes"] = int(user.get("streak_freezes", 0)) + 1
            granted += 1
        stats["last_freeze_level"] = milestone
        milestone += FREEZE_EVERY_LEVEL
    return granted


def consume_freeze(user: dict[str, Any], day_key: str) -> bool:
    """Spend one stored freeze to protect today's streak. Records history."""
    if int(user.get("streak_freezes", 0)) <= 0:
        return False
    history: list[dict[str, Any]] = user.setdefault("freeze_history", [])
    if any(h.get("day") == day_key for h in history):
        return False
    user["streak_freezes"] = int(user.get("streak_freezes", 0)) - 1
    history.append({
        "day": day_key,
        "used_at": datetime.now().isoformat(),
    })
    return True


def freeze_protects_streak(user: dict[str, Any]) -> bool:
    """A freeze is only spent when there is a live streak worth protecting."""
    return int(user.get("checkin_streak_current", 0)) >= 1


def _parse_date(value: Any) -> date_cls | None:
    try:
        return date_cls.fromisoformat(str(value))
    except (TypeError, ValueError):
        return None
