"""Gamification rule configuration.

All tunable economy values live here so behaviour stays coherent and can be
adjusted (or later made per-group) without hunting magic numbers.
"""
from __future__ import annotations

XP = {
    # personal / check-in economy
    "checkin_base": 20,          # daily submission inside a group
    "checkin_early_bonus": 10,   # submitted at least ``early_window_minutes`` before deadline
    "early_window_minutes": 60,
    "first_of_day_bonus": 15,    # first member of the group to submit that day
    "perfect_day": 25,           # all active habits completed
    "champion_bonus": 50,        # daily champion
    "streak_milestone": 50,      # awarded every N-day streak milestone
    "streak_milestone_days": 7,
    "comeback_bonus": 30,        # returning after >= comeback_gap_days absence
    "comeback_gap_days": 7,
    "miss_penalty": 15,          # XP removed when penalty triggers
    "miss_penalty_after": 2,     # consecutive misses before penalty applies
}

ACHIEVEMENT_XP = 25  # flat reward per unlocked achievement

MISS_RULES = {
    "warn_after": 1,             # consecutive misses before a warning is recorded
    "penalize_after": 2,         # consecutive misses before XP penalty + streak reset
    "afk_after": 10,             # consecutive misses before automatic AFK status
}

MAX_XP_EVENTS_KEPT = 500       # per-user event history cap (oldest trimmed)
