"""Streak math: boundaries, grace days and perfect-day detection."""
from __future__ import annotations

from datetime import date

from backend.domain.streaks import (
    best_streak,
    checkin_summary,
    current_streak,
    gap_days_since_last,
    perfect_dates,
)


def day(key: str, submitted: bool) -> dict:
    return {"submitted": submitted}


def test_current_streak_counts_back_from_today():
    today = date(2026, 3, 10)
    dates = [date(2026, 3, 8), date(2026, 3, 9), date(2026, 3, 10)]
    assert current_streak(dates, today) == 3


def test_yesterday_grace_keeps_streak_alive():
    """If today has no submission yet, yesterday still holds the streak."""
    today = date(2026, 3, 11)
    dates = [date(2026, 3, 9), date(2026, 3, 10)]
    assert current_streak(dates, today) == 2


def test_gap_breaks_streak():
    today = date(2026, 3, 12)
    dates = [date(2026, 3, 9), date(2026, 3, 10)]  # missed the 11th
    assert current_streak(dates, today) == 0


def test_best_streak_finds_longest_run():
    dates = [
        date(2026, 1, 1), date(2026, 1, 2), date(2026, 1, 3),
        date(2026, 2, 1), date(2026, 2, 2),
        date(2026, 3, 5),
    ]
    assert best_streak(dates) == 3


def test_summary_combines_counts(sample_user):
    today = date(2026, 3, 2)
    summary = checkin_summary(sample_user["days"], today)
    assert summary == {"current": 2, "best": 2, "total": 2}


def test_unsubmitted_days_are_ignored(sample_user):
    sample_user["days"]["2026-03-01"]["submitted"] = False
    summary = checkin_summary(sample_user["days"], date(2026, 3, 2))
    assert summary["current"] == 1


def test_perfect_requires_full_completion(sample_user):
    perfect = perfect_dates(sample_user["days"])
    # only 03-02 had both habits completed
    assert perfect == [date(2026, 3, 2)]


def test_perfect_ignores_days_without_habits():
    days = {
        "2026-03-01": {"submitted": True, "habit_snapshot": [], "completed_habits": []},
    }
    assert perfect_dates(days) == []


def test_gap_days_since_last(sample_user):
    assert gap_days_since_last(sample_user["days"], date(2026, 3, 9)) == 7
    assert gap_days_since_last(sample_user["days"], date(2026, 3, 2)) == 0
    assert gap_days_since_last({}, date(2026, 3, 2)) is None
