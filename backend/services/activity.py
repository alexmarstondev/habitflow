"""Activity Score & long-range activity aggregation.

Activity Score per day = weighted mix of real, locally stored signals:

    habit_score   (completion ratio of that day's snapshot)   weight 50
    xp_score      (XP gained that day, saturating at 60 XP)   weight 30
    focus_score   (focus minutes, saturating at 60 min)       weight 20
    external_score(connected services activity, saturating)   weight 10 → bonus

Total is normalised to 0..100 and bucketed 0-4 for the contribution graph.
Weights live in ``SCORE_WEIGHTS`` so the formula stays configurable.
"""
from __future__ import annotations

from datetime import date as date_cls, timedelta
from typing import Any

from .nutrition import MEAL_NAMES

SCORE_WEIGHTS = {
    "habit": 50,
    "xp": 30,
    "focus": 20,
    "external": 10,
}
XP_SATURATION = 60          # XP needed for a full xp_score
FOCUS_SATURATION_MIN = 60   # minutes needed for a full focus_score
EXTERNAL_SATURATION = 5     # external events for a full external_score


def day_activity_score(day: dict[str, Any], xp_gained: int,
                       focus_minutes: int, external_events: int = 0) -> int:
    """0..100 score for one day from real recorded data only."""
    snapshot = day.get("habit_snapshot") or []
    done_ids = {str(i) for i in (day.get("completed_habits") or [])}
    habit_ratio = (sum(1 for h in snapshot if str(h.get("id")) in done_ids) / len(snapshot)) if snapshot else 0.0

    submitted_bonus = 1.0 if day.get("submitted") or day.get("freeze_used") else 0.0
    habit_component = max(habit_ratio, submitted_bonus * 0.4 if not snapshot else habit_ratio)

    habit_part = min(habit_component, 1.0) * SCORE_WEIGHTS["habit"]
    xp_part = min(xp_gained / XP_SATURATION, 1.0) * SCORE_WEIGHTS["xp"]
    focus_part = min(focus_minutes / FOCUS_SATURATION_MIN, 1.0) * SCORE_WEIGHTS["focus"]
    ext_part = min(external_events / EXTERNAL_SATURATION, 1.0) * SCORE_WEIGHTS["external"]

    total_possible = sum(SCORE_WEIGHTS.values())
    # If no habits were scheduled, habit weight redistributes implicitly by
    # scoring against what actually happened that day.
    raw = habit_part + xp_part + focus_part + ext_part
    return int(round(min(raw / total_possible, 1.0) * 100))


def score_level(score: int) -> int:
    """Contribution-graph bucket 0..4."""
    if score <= 0:
        return 0
    if score < 25:
        return 1
    if score < 50:
        return 2
    if score < 75:
        return 3
    return 4


def aggregate_days(user: dict[str, Any], days_count: int,
                   today: date_cls) -> list[dict[str, Any]]:
    """Per-day rows (oldest→newest) powering the graph, calendar and stats.

    Merges: habit completion, submissions, XP ledger, focus sessions and any
    connected-service activity counts already synced into the user record.
    """
    days_map = user.get("days", {})
    xp_by_date = user.get("xp_by_date", {})
    focus_sessions = user.get("focus_sessions", [])
    external_map = (user.get("external_activity") or {}).get("_unified") or {}

    focus_minutes_by_date: dict[str, int] = {}
    for session in focus_sessions:
        if not isinstance(session, dict) or session.get("status") in {"active", "paused"}:
            continue
        d = str(session.get("date", ""))[:10]
        focus_minutes_by_date[d] = focus_minutes_by_date.get(d, 0) + int(session.get("minutes", 0))

    start = today - timedelta(days=days_count - 1)
    rows: list[dict[str, Any]] = []
    for offset in range(days_count):
        target = start + timedelta(days=offset)
        key = target.isoformat()
        day = days_map.get(key) if isinstance(days_map.get(key), dict) else {}
        snapshot = day.get("habit_snapshot") or []
        done_ids = {str(i) for i in (day.get("completed_habits") or [])}
        completed = sum(1 for h in snapshot if str(h.get("id")) in done_ids)
        checklist = day.get("checklist") or []
        xp = int(xp_by_date.get(key, 0))
        focus_min = focus_minutes_by_date.get(key, 0)
        ext = int(external_map.get(key, 0))

        score = day_activity_score(day, xp, focus_min, ext)
        perfect = bool(snapshot) and completed == len(snapshot)

        rows.append({
            "date": key,
            "completed": completed,
            "total_habits": len(snapshot),
            "checklist_done": sum(1 for c in checklist if c.get("done")),
            "checklist_total": len(checklist),
            "submitted": bool(day.get("submitted")),
            "freeze_used": bool(day.get("freeze_used")),
            "perfect": perfect,
            "xp": xp,
            "focus_minutes": focus_min,
            "external_events": ext,
            "score": score,
            "level": score_level(score),
        })
    return rows


def activity_summary(rows: list[dict[str, Any]], today: date_cls) -> dict[str, Any]:
    """Headline stats derived strictly from the aggregated rows."""
    active_rows = [r for r in rows if r["score"] > 0]
    dates_active = {r["date"] for r in active_rows}

    # current activity streak (today-or-yesterday grace), from score>0 days
    streak = 0
    cursor = today
    iso = {r["date"] for r in rows}
    if today.isoformat() not in iso:
        cursor = today - timedelta(days=1)
    while cursor.isoformat() in dates_active:
        streak += 1
        cursor -= timedelta(days=1)

    best_day = max(rows, key=lambda r: (r["score"], r["xp"], r["focus_minutes"])) if rows else None

    weekly_totals: dict[str, int] = {}
    for r in rows:
        d = date_cls.fromisoformat(r["date"])
        monday = d - timedelta(days=(d.weekday() + 2) % 7)   # Saturday-start weeks
        weekly_totals[monday.isoformat()] = weekly_totals.get(monday.isoformat(), 0) + r["score"]
    most_active_week = max(weekly_totals.items(), key=lambda kv: kv[1])[0] if weekly_totals else None

    weekday_scores: dict[int, list[int]] = {}
    for r in rows:
        wd = date_cls.fromisoformat(r["date"]).weekday()
        weekday_scores.setdefault(wd, []).append(r["score"])
    best_weekday = None
    if weekday_scores:
        averages = {wd: sum(v) / len(v) for wd, v in weekday_scores.items() if len(v) >= 2}
        if averages:
            best_weekday = max(averages.items(), key=lambda kv: kv[1])[0]

    return {
        "current_streak": streak,
        "active_days": len(active_rows),
        "best_day": {"date": best_day["date"], "score": best_day["score"]} if best_day else None,
        "most_active_week": most_active_week,
        "best_weekday": best_weekday,       # 0=Mon … 6=Sun
        "total_xp": sum(r["xp"] for r in rows),
        "total_focus_minutes": sum(r["focus_minutes"] for r in rows),
        "perfect_days": sum(1 for r in rows if r["perfect"]),
    }


def _event_time(value: Any, fallback_date: str | None = None) -> str:
    if isinstance(value, str) and value.strip():
        return value
    return f"{fallback_date or date_cls.today().isoformat()}T12:00:00"


def _event(
    event_type: str,
    ref_id: str,
    title: str,
    occurred_at: str,
    *,
    subtitle: str = "",
    duration_minutes: int | None = None,
    status: str = "",
) -> dict[str, Any]:
    event: dict[str, Any] = {
        "id": f"{event_type}:{ref_id}",
        "type": event_type,
        "refId": ref_id,
        "title": title[:160],
        "occurredAt": occurred_at,
    }
    if subtitle:
        event["subtitle"] = subtitle[:240]
    if duration_minutes is not None:
        event["durationMinutes"] = max(0, int(duration_minutes))
    if status:
        event["status"] = status[:40]
    return event


def build_events(user: dict[str, Any], data: dict[str, Any] | None = None, user_id: str | int | None = None) -> list[dict[str, Any]]:
    """Build a timeline from authoritative records without copying them."""
    events: list[dict[str, Any]] = []
    for index, session in enumerate(user.get("focus_sessions", [])):
        if not isinstance(session, dict):
            continue
        session_id = str(session.get("id") or f"{session.get('date', '')}:{index}")
        occurred = _event_time(session.get("at") or session.get("ended_at"), str(session.get("date") or "")[:10])
        minutes = session.get("focus_seconds")
        minutes = round(float(minutes) / 60, 1) if minutes is not None else session.get("minutes", 0)
        events.append(_event(
            "focus", session_id, str(session.get("session_name") or session.get("label") or "جلسه تمرکز"),
            occurred, subtitle=str(session.get("subject") or session.get("objective") or ""),
            duration_minutes=minutes, status=str(session.get("status") or "completed"),
        ))

    for day_key, day in (user.get("days", {}) or {}).items():
        if not isinstance(day, dict):
            continue
        completed_at = day.get("completed_at") or {}
        snapshot = {str(item.get("id")): item for item in day.get("habit_snapshot", []) or [] if isinstance(item, dict)}
        for habit_id in day.get("completed_habits", []) or []:
            habit_id = str(habit_id)
            habit = snapshot.get(habit_id, {})
            events.append(_event(
                "habit", f"{day_key}:{habit_id}", str(habit.get("name") or "عادت"),
                _event_time(completed_at.get(habit_id), str(day_key)), status="completed",
            ))
        for item in day.get("checklist", []) or []:
            if isinstance(item, dict) and item.get("done"):
                item_id = str(item.get("id") or item.get("text") or "checklist")
                events.append(_event(
                    "checklist", f"{day_key}:{item_id}", str(item.get("text") or "چک‌لیست"),
                    _event_time(None, str(day_key)), status="completed",
                ))

    for index, entry in enumerate((user.get("nutrition", {}) or {}).get("entries", []) or []):
        if not isinstance(entry, dict):
            continue
        entry_id = str(entry.get("id") or f"{entry.get('date', '')}:{index}")
        meal = str(entry.get("meal") or "")
        events.append(_event(
            "calorie", entry_id, str(entry.get("food_name") or "ثبت غذا"),
            _event_time(entry.get("at"), str(entry.get("date") or "")),
            subtitle=MEAL_NAMES.get(meal, meal),
        ))

    for key, unlocked in (user.get("achievements", {}) or {}).items():
        if isinstance(unlocked, dict):
            events.append(_event(
                "achievement", str(key), "دستاورد باز شد",
                _event_time(unlocked.get("unlocked_at")),
            ))

    from .groups import member_lookup_keys

    group_keys = member_lookup_keys(user_id, user)
    for group_id, group in (data or {}).get("groups", {}).items():
        if not isinstance(group, dict):
            continue
        members = group.get("members") or {}
        member = next(
            (members.get(key) for key in group_keys
             if isinstance(members.get(key), dict) and members.get(key).get("status") == "active"),
            None,
        )
        if member is None:
            continue
        for day_key, day in (group.get("days", {}) or {}).items():
            submission = next(
                ((day.get("submissions") or {}).get(key) for key in group_keys
                 if isinstance((day.get("submissions") or {}).get(key), dict)),
                None,
            )
            if isinstance(submission, dict):
                events.append(_event(
                    "group", f"{group_id}:{day_key}", f"ثبت روزانه {group.get('title') or 'گروه'}",
                    _event_time(submission.get("at"), str(day_key)), status="submitted",
                ))

    events.sort(key=lambda item: item["occurredAt"], reverse=True)
    return events


def event_page(
    user: dict[str, Any], data: dict[str, Any], *, today: date_cls, user_id: str | int,
    from_date: date_cls | None = None, to_date: date_cls | None = None,
    types: set[str] | None = None, limit: int = 50, offset: int = 0,
    cursor: str | None = None,
) -> tuple[list[dict[str, Any]], str | None]:
    """Keyset-paginated event feed.

    ``cursor`` is the ``(occurredAt, id)`` pair of the last returned event, so a
    page that shifts because a new event arrived can neither skip nor duplicate
    a row. The legacy ``offset:N`` form is still accepted.
    """
    events = build_events(user, data, user_id)
    if types:
        events = [event for event in events if event["type"] in types]
    if from_date or to_date:
        events = [
            event for event in events
            if (not from_date or event["occurredAt"][:10] >= from_date.isoformat())
            and (not to_date or event["occurredAt"][:10] <= to_date.isoformat())
        ]
    limit = max(1, min(int(limit), 100))
    after: tuple[str, str] | None = None
    if cursor:
        if cursor.startswith("offset:"):
            offset = max(0, int(cursor.split(":", 1)[1] or 0))
        else:
            occurred, _, event_id = cursor.partition("|")
            after = (occurred, event_id)
    if after is not None:
        # events are sorted newest-first; keep only rows strictly older than the cursor
        events = [
            event for event in events
            if (event["occurredAt"], str(event["id"])) < after
        ]
    offset = max(0, int(offset))
    page = events[offset:offset + limit]
    consumed = offset + len(page)
    next_cursor = f"{page[-1]['occurredAt']}|{page[-1]['id']}" if page and consumed < len(events) else None
    return page, next_cursor
