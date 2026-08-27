"""Structured habit schedules.

A habit carries an explicit ``schedule`` object — never a vague string:

    {"type": "daily"}
    {"type": "weekdays", "days_of_week": [0, 2, 4]}          # Mon=0 .. Sun=6
    {"type": "times_per_week", "target_count": 3}
    {"type": "times_per_month", "target_count": 8}
    {"type": "interval", "interval_days": 2}

Week boundaries follow the project-wide Persian convention (Saturday start),
matching ``services.progression.week_start``. All functions are pure so they
are trivially testable; timezone policy: callers pass concrete ``date`` objects
derived from the schedule timezone (see ``main.SCHEDULE_TIMEZONE``).
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Any

SCHEDULE_TYPES = ("daily", "weekdays", "times_per_week", "times_per_month", "interval")

MAX_TARGET_COUNT = 70          # sanity cap for times-per-week/month
MAX_INTERVAL_DAYS = 365


# ---------------------------------------------------------------------------
# normalization (backward compatible)
# ---------------------------------------------------------------------------

def normalize_schedule(raw: Any) -> dict[str, Any]:
    """Return a valid schedule dict from arbitrary/stored input.

    Missing or invalid schedules degrade safely to ``daily`` — identical to
    the pre-schedule behaviour, so old data needs no destructive migration.
    """
    if not isinstance(raw, dict):
        return {"type": "daily"}
    stype = str(raw.get("type", "daily")).strip()
    if stype not in SCHEDULE_TYPES:
        return {"type": "daily"}

    schedule: dict[str, Any] = {"type": stype}
    if stype == "weekdays":
        days = raw.get("days_of_week")
        valid: list[int] = []
        if isinstance(days, (list, tuple)):
            for day in days:
                try:
                    number = int(day)
                except (TypeError, ValueError):
                    continue
                if 0 <= number <= 6 and number not in valid:
                    valid.append(number)
        # An empty weekday selection would make the habit unschedulable;
        # treat that as daily rather than silently impossible.
        schedule["days_of_week"] = sorted(valid) if valid else list(range(7))
    elif stype in ("times_per_week", "times_per_month"):
        try:
            count = int(raw.get("target_count", 1))
        except (TypeError, ValueError):
            count = 1
        schedule["target_count"] = max(1, min(count, MAX_TARGET_COUNT))
    elif stype == "interval":
        try:
            interval = int(raw.get("interval_days", 1))
        except (TypeError, ValueError):
            interval = 1
        schedule["interval_days"] = max(1, min(interval, MAX_INTERVAL_DAYS))
        anchor = str(raw.get("anchor_date") or "")
        try:
            schedule["anchor_date"] = date.fromisoformat(anchor).isoformat()
        except ValueError:
            schedule["anchor_date"] = ""   # resolved lazily against created_at
    return schedule


def schedule_of(habit: dict[str, Any]) -> dict[str, Any]:
    """Convenience accessor that always yields a normalized schedule."""
    return normalize_schedule(habit.get("schedule"))


def describe_schedule(schedule: dict[str, Any]) -> str:
    """Human-readable Persian summary used by UI/bot."""
    stype = schedule.get("type", "daily")
    if stype == "daily":
        return "هر روز"
    if stype == "weekdays":
        names = ["دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه", "یکشنبه"]
        days = schedule.get("days_of_week") or []
        return "، ".join(names[d] for d in days) if days else "هر روز"
    if stype == "times_per_week":
        return f"{schedule.get('target_count', 1)} بار در هفته"
    if stype == "times_per_month":
        return f"{schedule.get('target_count', 1)} بار در ماه"
    if stype == "interval":
        return f"هر {schedule.get('interval_days', 1)} روز"
    return "هر روز"


# ---------------------------------------------------------------------------
# windows (Persian week: Saturday first day)
# ---------------------------------------------------------------------------

def week_start(today: date) -> date:
    """Saturday-start week boundary (consistent with progression.week_start)."""
    days_since_saturday = (today.weekday() + 2) % 7
    return today - timedelta(days=days_since_saturday)


def month_window(today: date) -> tuple[date, date]:
    start = today.replace(day=1)
    if today.month == 12:
        nxt = today.replace(year=today.year + 1, month=1, day=1)
    else:
        nxt = today.replace(month=today.month + 1, day=1)
    return start, nxt - timedelta(days=1)


# ---------------------------------------------------------------------------
# scheduling predicates
# ---------------------------------------------------------------------------

def _anchor_for_interval(habit: dict[str, Any], schedule: dict[str, Any]) -> date:
    anchor_raw = schedule.get("anchor_date")
    if anchor_raw:
        try:
            return date.fromisoformat(str(anchor_raw))
        except ValueError:
            pass
    created_raw = str(habit.get("created_at") or "")[:10]
    try:
        return date.fromisoformat(created_raw)
    except ValueError:
        return date(1970, 1, 1)


def is_scheduled_on(habit: dict[str, Any], target: date) -> bool:
    """Was this habit expected on ``target``?

    times_per_week / times_per_month are flexible: any day may carry a
    completion, so every day is "allowed" (never punished for picking days).
    """
    schedule = schedule_of(habit)
    stype = schedule["type"]
    if stype == "daily":
        return True
    if stype == "weekdays":
        return target.weekday() in set(schedule.get("days_of_week") or [])
    if stype == "interval":
        anchor = _anchor_for_interval(habit, schedule)
        delta = (target - anchor).days
        return delta >= 0 and delta % max(1, int(schedule.get("interval_days", 1))) == 0
    # flexible-count schedules allow any day
    return True


def period_target(habit: dict[str, Any], window_start: date, window_end: date) -> int:
    """How many completions are expected inside [window_start, window_end]."""
    schedule = schedule_of(habit)
    stype = schedule["type"]
    if stype == "daily":
        return (window_end - window_start).days + 1
    if stype == "weekdays":
        days = set(schedule.get("days_of_week") or [])
        count = 0
        cursor = window_start
        while cursor <= window_end:
            if cursor.weekday() in days:
                count += 1
            cursor += timedelta(days=1)
        return count
    if stype == "interval":
        count = 0
        cursor = window_start
        while cursor <= window_end:
            if is_scheduled_on(habit, cursor):
                count += 1
            cursor += timedelta(days=1)
        return count
    if stype == "times_per_week":
        return int(schedule.get("target_count", 1))
    if stype == "times_per_month":
        return int(schedule.get("target_count", 1))
    return 1


def completions_in_window(
    habit_id: str,
    days_map: dict[str, Any],
    window_start: date,
    window_end: date,
) -> list[date]:
    """Dates inside the window where the habit was completed."""
    done: list[date] = []
    cursor = window_start
    while cursor <= window_end:
        day = days_map.get(cursor.isoformat())
        if isinstance(day, dict) and str(habit_id) in {
            str(item) for item in (day.get("completed_habits") or [])
        }:
            done.append(cursor)
        cursor += timedelta(days=1)
    return done


def period_progress(
    habit: dict[str, Any],
    days_map: dict[str, Any],
    today: date,
) -> dict[str, Any]:
    """Progress snapshot for the habit's CURRENT period (week or month).

    Returns {"completed", "target", "window_start", "window_end"} where
    target is capped sensibly for display. Daily/weekday/interval habits
    report today's expectation instead ("due_today").
    """
    schedule = schedule_of(habit)
    habit_id = str(habit.get("id"))
    if schedule["type"] in ("times_per_week",):
        start, end = week_start(today), week_start(today) + timedelta(days=6)
        end = min(end, today)
        completed = len(completions_in_window(habit_id, days_map, start, end))
        return {
            "completed": completed,
            "target": int(schedule.get("target_count", 1)),
            "window_start": start.isoformat(),
            "window_end": end.isoformat(),
        }
    if schedule["type"] == "times_per_month":
        start, end = month_window(today)
        end = min(end, today)
        completed = len(completions_in_window(habit_id, days_map, start, end))
        return {
            "completed": completed,
            "target": int(schedule.get("target_count", 1)),
            "window_start": start.isoformat(),
            "window_end": end.isoformat(),
        }
    due_today = is_scheduled_on(habit, today)
    done_today = str(habit.get("id")) in {
        str(i) for i in ((days_map.get(today.isoformat()) or {}).get("completed_habits") or [])
    }
    return {
        "completed": 1 if done_today else 0,
        "target": 1 if due_today else 0,
        "due_today": due_today,
        "done_today": done_today,
        "window_start": today.isoformat(),
        "window_end": today.isoformat(),
    }


def xp_allowed_for_completion(
    habit: dict[str, Any],
    days_map: dict[str, Any],
    target: date,
) -> bool:
    """Should THIS completion earn habit XP?

    Anti-abuse rules:
    - daily/weekdays/interval: only scheduled days grant XP (one per day —
      duplicate-day protection lives in the XP context key).
    - times_per_week: XP only until the weekly target is reached; extra
      completions are recorded but never rewarded.
    - times_per_month: same logic against the monthly target.
    """
    schedule = schedule_of(habit)
    habit_id = str(habit.get("id"))
    stype = schedule["type"]
    if stype in ("daily", "weekdays", "interval"):
        return is_scheduled_on(habit, target)
    if stype == "times_per_week":
        start, end = week_start(target), week_start(target) + timedelta(days=6)
        already = len(completions_in_window(habit_id, days_map, start, end))
        return already < int(schedule.get("target_count", 1))
    if stype == "times_per_month":
        start, end = month_window(target)
        already = len(completions_in_window(habit_id, days_map, start, end))
        return already < int(schedule.get("target_count", 1))
    return True