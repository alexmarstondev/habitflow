"""Streak calculations derived from immutable day records.

All functions take the user's ``days`` mapping plus injectable clock
parameters, so timezone boundaries and "today" are explicit in tests.
A day counts as *checked in* when its record has ``submitted`` truthy.
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Iterable


def _parse(day_key: str) -> date | None:
    try:
        return date.fromisoformat(day_key)
    except (TypeError, ValueError):
        return None


def submitted_dates(days: dict[str, Any]) -> list[date]:
    result = []
    for key, day in days.items():
        if isinstance(day, dict) and day.get("submitted"):
            parsed = _parse(key)
            if parsed:
                result.append(parsed)
    return sorted(set(result))


def perfect_dates(days: dict[str, Any]) -> list[date]:
    """Days where every snapshot habit was completed (and there was at least one)."""
    result = []
    for key, day in days.items():
        if not isinstance(day, dict):
            continue
        snapshot = day.get("habit_snapshot") or []
        if not snapshot:
            continue
        done_ids = {str(item) for item in day.get("completed_habits", [])}
        if all(str(h.get("id")) in done_ids for h in snapshot):
            parsed = _parse(key)
            if parsed:
                result.append(parsed)
    return sorted(set(result))


def current_streak(dates: Iterable[date], today: date) -> int:
    """Consecutive days ending today (or yesterday, grace)."""
    present = set(dates)
    cursor = today if today in present else today - timedelta(days=1)
    streak = 0
    while cursor in present:
        streak += 1
        cursor -= timedelta(days=1)
    return streak


def best_streak(dates: Iterable[date]) -> int:
    ordered = sorted(set(dates))
    best = 0
    run = 0
    previous: date | None = None
    for value in ordered:
        run = run + 1 if previous and value == previous + timedelta(days=1) else 1
        best = max(best, run)
        previous = value
    return best


def checkin_summary(days: dict[str, Any], today: date) -> dict[str, int]:
    dates = submitted_dates(days)
    return {
        "current": current_streak(dates, today),
        "best": max(best_streak(dates), 0),
        "total": len(dates),
    }


def perfect_summary(days: dict[str, Any], today: date) -> dict[str, int]:
    dates = perfect_dates(days)
    return {
        "current": current_streak(dates, today),
        "best": best_streak(dates),
        "total": len(dates),
    }


def gap_days_since_last(days: dict[str, Any], today: date) -> int | None:
    dates = submitted_dates(days)
    if not dates:
        return None
    return (today - dates[-1]).days
