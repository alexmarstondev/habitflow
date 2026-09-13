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
        if not isinstance(session, dict):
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
