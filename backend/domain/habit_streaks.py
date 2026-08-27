"""Schedule-aware habit streaks.

Streak semantics per schedule type:

- daily:        consecutive calendar days completed (classic chain).
- weekdays:     consecutive *scheduled* days completed; unscheduled days are
                simply skipped and never break the chain (gym on Mon/Wed/Fri
                does not punish missing Tuesday).
- interval:     consecutive scheduled occurrences completed.
- times_per_week: streak counts consecutive successful WEEKS where the
                weekly target was met. The current week is "alive" while the
                target is not yet failed (i.e. still achievable).
- times_per_month: same, over calendar months.

All functions are pure; ``today`` is injected by the caller so timezone
policy stays in one place (``main.today_key()`` → SCHEDULE_TIMEZONE).
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from . import schedules


def _completed_dates(habit_id: str, days_map: dict[str, Any]) -> set[date]:
    result: set[date] = set()
    for key, day in days_map.items():
        if isinstance(day, dict) and str(habit_id) in {
            str(i) for i in (day.get("completed_habits") or [])
        }:
            try:
                result.add(date.fromisoformat(str(key)))
            except ValueError:
                continue
    return result


def _best_run(lengths: list[int]) -> int:
    best = 0
    run = 0
    previous = None
    for value in sorted(lengths):
        if previous is not None and value == previous + 1:
            run += 1
        else:
            run = 1
        best = max(best, run)
        previous = value
    return best


def daily_style_streak(
    habit: dict[str, Any],
    days_map: dict[str, Any],
    today: date,
) -> dict[str, int]:
    """Consecutive scheduled-day completions ending today/yesterday."""
    habit_id = str(habit.get("id"))
    done = _completed_dates(habit_id, days_map)

    # walk backwards over SCHEDULED days only
    current = 0
    cursor = today
    # grace: if today is scheduled but not yet done, start from yesterday's
    # scheduled day so an unfinished today doesn't zero the streak.
    if schedules.is_scheduled_on(habit, cursor) and cursor not in done:
        cursor -= timedelta(days=1)
    while True:
        if not schedules.is_scheduled_on(habit, cursor):
            cursor -= timedelta(days=1)
            continue
        if cursor in done:
            current += 1
            cursor -= timedelta(days=1)
            continue
        break

    # best run over scheduled days
    first = min(done) if done else today
    best = 0
    run = 0
    cursor = first
    limit = today
    while cursor <= limit:
        if schedules.is_scheduled_on(habit, cursor):
            if cursor in done:
                run += 1
                best = max(best, run)
            else:
                run = 0
        cursor += timedelta(days=1)
    return {"current": current, "best": best}


def period_streak(
    habit: dict[str, Any],
    days_map: dict[str, Any],
    today: date,
) -> dict[str, int]:
    """Weekly/monthly target streaks.

    A week "succeeds" when completions >= target within its window.
    The live week counts toward ``current`` until it becomes impossible to
    reach the target (remaining scheduled days exhausted).
    """
    habit_id = str(habit.get("id"))
    schedule = schedules.schedule_of(habit)
    monthly = schedule["type"] == "times_per_month"
    target = int(schedule.get("target_count", 1))

    def window_of(anchor: date) -> tuple[date, date]:
        if monthly:
            return schedules.month_window(anchor)
        start = schedules.week_start(anchor)
        return start, start + timedelta(days=6)

    def successes(window: tuple[date, date]) -> int:
        return len(schedules.completions_in_window(habit_id, days_map, window[0], window[1]))

    # collect historical windows up to (not including) the live one
    live_start, live_end = window_of(today)
    successes_by_window: list[tuple[date, int]] = []
    cursor = min(_completed_dates(habit_id, days_map)) if _completed_dates(habit_id, days_map) else today
    first_window = window_of(cursor)[0]
    window_cursor = first_window
    while window_cursor < live_start:
        window = (window_cursor, window_cursor + timedelta(days=6 if not monthly else 0))
        if monthly:
            window = schedules.month_window(window_cursor)
        successes_by_window.append((window_cursor, successes(window)))
        window_cursor = (
            (window_cursor.replace(day=28) + timedelta(days=4)).replace(day=1)
            if monthly else window_cursor + timedelta(days=7)
        )

    best = 0
    run = 0
    for _, count in successes_by_window:
        if count >= target:
            run += 1
            best = max(best, run)
        else:
            run = 0

    live_count = successes((live_start, min(live_end, today)))
    if live_count >= target:
        current = run + 1
    elif run > 0 and live_count < target:
        # still achievable? keep the streak alive optimistically
        remaining_days = (live_end - today).days
        current = run if remaining_days >= 0 else 0
    else:
        current = 0
    return {"current": max(current, 0), "best": max(best, current)}


def habit_streak_summary(
    habit: dict[str, Any],
    days_map: dict[str, Any],
    today: date,
) -> dict[str, int]:
    """Dispatch to the correct streak semantics for this habit's schedule."""
    stype = schedules.schedule_of(habit)["type"]
    if stype in ("times_per_week", "times_per_month"):
        return period_streak(habit, days_map, today)
    return daily_style_streak(habit, days_map, today)