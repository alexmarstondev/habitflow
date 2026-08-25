"""Achievement definitions and evaluation.

An achievement unlocks at most once per user. Definitions are pure predicates
over a context snapshot; unlocking is recorded with a timestamp and rewarded
exactly once (the caller persists atomically).
"""
from __future__ import annotations

from typing import Any, Callable

from . import levels


def _ctx_get(ctx: dict[str, Any], key: str, default: Any = 0) -> Any:
    return ctx.get(key, default)


ACHIEVEMENTS: list[dict[str, Any]] = [
    {
        "key": "first_step",
        "title": "First Step",
        "emoji": "🌱",
        "description": "Complete your first habit",
        "secret": False,
        "predicate": lambda c: _ctx_get(c, "habits_completed_total") >= 1,
    },
    {
        "key": "on_fire",
        "title": "On Fire",
        "emoji": "🔥",
        "description": "Reach a 7-day habit streak",
        "secret": False,
        "predicate": lambda c: _ctx_get(c, "best_habit_streak") >= 7,
    },
    {
        "key": "unstoppable",
        "title": "Unstoppable",
        "emoji": "🚀",
        "description": "Reach a 30-day habit streak",
        "secret": False,
        "predicate": lambda c: _ctx_get(c, "best_habit_streak") >= 30,
    },
    {
        "key": "consistent",
        "title": "Consistent",
        "emoji": "⚡",
        "description": "30 successful check-ins",
        "secret": False,
        "predicate": lambda c: _ctx_get(c, "checkin_total") >= 30,
    },
    {
        "key": "checkin_7",
        "title": "Week Warrior",
        "emoji": "🗓️",
        "description": "7-day check-in streak",
        "secret": False,
        "predicate": lambda c: _ctx_get(c, "checkin_streak_best") >= 7,
    },
    {
        "key": "perfectionist",
        "title": "Perfectionist",
        "emoji": "💯",
        "description": "10 perfect days",
        "secret": False,
        "predicate": lambda c: _ctx_get(c, "perfect_total") >= 10,
    },
    {
        "key": "night_owl",
        "title": "Night Owl",
        "emoji": "🌙",
        "description": "Check in within the final hour before deadline",
        "secret": True,
        "predicate": lambda c: _ctx_get(c, "late_saves") >= 1 and _ctx_get(c, "night_owl_hit"),
    },
    {
        "key": "early_bird",
        "title": "Early Bird",
        "emoji": "🐦",
        "description": "Early check-in 10 times",
        "secret": False,
        "predicate": lambda c: _ctx_get(c, "early_count") >= 10,
    },
    {
        "key": "champion",
        "title": "Champion",
        "emoji": "👑",
        "description": "Win a Daily Champion title",
        "secret": False,
        "predicate": lambda c: _ctx_get(c, "champion_wins") >= 1,
    },
    {
        "key": "champion_5",
        "title": "Dynasty",
        "emoji": "🏆",
        "description": "Win Daily Champion 5 times",
        "secret": False,
        "predicate": lambda c: _ctx_get(c, "champion_wins") >= 5,
    },
    {
        "key": "level_5",
        "title": "Builder",
        "emoji": "🛠️",
        "description": "Reach level 5",
        "secret": False,
        "predicate": lambda c: _ctx_get(c, "level") >= 5,
    },
    {
        "key": "level_10",
        "title": "Warrior",
        "emoji": "⚔️",
        "description": "Reach level 10",
        "secret": False,
        "predicate": lambda c: _ctx_get(c, "level") >= 10,
    },
    {
        "key": "comeback",
        "title": "Comeback Kid",
        "emoji": "🪃",
        "description": "Return after a week away and check in",
        "secret": True,
        "predicate": lambda c: bool(_ctx_get(c, "comeback")),
    },
]

BY_KEY = {a["key"]: a for a in ACHIEVEMENTS}


def evaluate(user: dict[str, Any], context: dict[str, Any]) -> list[str]:
    """Return keys of achievements that should unlock but are not yet unlocked."""
    have = user.get("achievements", {})
    return [
        a["key"]
        for a in ACHIEVEMENTS
        if a["key"] not in have and _safe(a["predicate"], context)
    ]


def _safe(predicate: Callable[[dict[str, Any]], bool], context: dict[str, Any]) -> bool:
    try:
        return bool(predicate(context))
    except Exception:
        return False


def build_context(
    *,
    total_xp: int,
    user_stats: dict[str, Any],
    habit_best_streak: int,
    checkin: dict[str, int],
    perfect: dict[str, int],
    habits_completed_total: int,
    comeback: bool = False,
    night_owl_hit: bool = False,
) -> dict[str, Any]:
    lvl = levels.level_from_xp(total_xp)
    return {
        "level": lvl,
        "best_habit_streak": habit_best_streak,
        "checkin_streak_best": checkin.get("best", 0),
        "checkin_total": checkin.get("total", 0) + int(user_stats.get("total_checkins", 0)),
        "perfect_total": perfect.get("total", 0) + int(user_stats.get("perfect_days", 0)),
        "champion_wins": int(user_stats.get("champion_wins", 0)),
        "early_count": int(user_stats.get("early_count", 0)),
        "habits_completed_total": habits_completed_total,
        "comeback": comeback,
        "night_owl_hit": night_owl_hit,
    }


def public_view(user: dict[str, Any]) -> list[dict[str, Any]]:
    """All achievements with unlocked status for UI rendering."""
    have: dict[str, Any] = user.get("achievements", {})
    stats: dict[str, Any] = user.get("stats", {})
    view = []
    for a in ACHIEVEMENTS:
        unlocked = a["key"] in have
        if a.get("secret") and not unlocked:
            view.append({"key": a["key"], "title": "???", "emoji": "❔",
                         "description": "Secret achievement", "unlocked": False})
            continue
        entry = {k: v for k, v in a.items() if k != "predicate"}
        entry["unlocked"] = unlocked
        entry["unlocked_at"] = (have.get(a["key"]) or {}).get("unlocked_at")
        view.append(entry)
    return view
