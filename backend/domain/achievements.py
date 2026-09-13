"""Achievement definitions and evaluation.

An achievement unlocks at most once per user. Definitions are pure predicates
over a context snapshot; unlocking is recorded with a timestamp and rewarded
exactly once (the caller persists atomically).

v2 additions:
- explicit ``category`` per achievement (consistency / streaks / completion /
  perfect / xp / challenges)
- ``progress(context)`` helper so the UI can show "how far along am I?"
- per-achievement XP rewards (``xp`` field) instead of one flat value
"""
from __future__ import annotations

from typing import Any, Callable

from . import levels


def _ctx_get(ctx: dict[str, Any], key: str, default: Any = 0) -> Any:
    return ctx.get(key, default)


def _progress_ratio(current: float, target: float) -> int:
    if target <= 0:
        return 0
    return max(0, min(100, round(float(current) / float(target) * 100)))


ACHIEVEMENTS: list[dict[str, Any]] = [
    # ---------------- completion ----------------
    {
        "key": "first_step",
        "title": "First Step",
        "emoji": "🌱",
        "description": "اولین عادتت را کامل کن",
        "category": "completion",
        "secret": False,
        "xp": 25,
        "predicate": lambda c: _ctx_get(c, "habits_completed_total") >= 1,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "habits_completed_total"), 1),
                               min(int(_ctx_get(c, "habits_completed_total")), 1), 1),
    },
    {
        "key": "century_club",
        "title": "Century Club",
        "emoji": "💯",
        "description": "۱۰۰ تکمیل عادت ثبت کن",
        "category": "completion",
        "secret": False,
        "xp": 75,
        "predicate": lambda c: _ctx_get(c, "habits_completed_total") >= 100,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "habits_completed_total"), 100),
                               min(int(_ctx_get(c, "habits_completed_total")), 100), 100),
    },
    # ---------------- streaks ----------------
    {
        "key": "on_fire",
        "title": "On Fire",
        "emoji": "🔥",
        "description": "به استریک ۷ روزهٔ یک عادت برس",
        "category": "streaks",
        "secret": False,
        "xp": 50,
        "predicate": lambda c: _ctx_get(c, "best_habit_streak") >= 7,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "best_habit_streak"), 7),
                               min(int(_ctx_get(c, "best_habit_streak")), 7), 7),
    },
    {
        "key": "unstoppable",
        "title": "Unstoppable",
        "emoji": "🚀",
        "description": "به استریک ۳۰ روزهٔ یک عادت برس",
        "category": "streaks",
        "secret": False,
        "xp": 150,
        "predicate": lambda c: _ctx_get(c, "best_habit_streak") >= 30,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "best_habit_streak"), 30),
                               min(int(_ctx_get(c, "best_habit_streak")), 30), 30),
    },
    {
        "key": "checkin_7",
        "title": "Week Warrior",
        "emoji": "🗓️",
        "description": "۷ روز پشت‌سرهم چک‌این کن",
        "category": "streaks",
        "secret": False,
        "xp": 40,
        "predicate": lambda c: _ctx_get(c, "checkin_streak_best") >= 7,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "checkin_streak_best"), 7),
                               min(int(_ctx_get(c, "checkin_streak_best")), 7), 7),
    },
    # ---------------- consistency ----------------
    {
        "key": "consistent",
        "title": "Consistent",
        "emoji": "⚡",
        "description": "۳۰ چک‌این موفق ثبت کن",
        "category": "consistency",
        "secret": False,
        "xp": 60,
        "predicate": lambda c: _ctx_get(c, "checkin_total") >= 30,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "checkin_total"), 30),
                               min(int(_ctx_get(c, "checkin_total")), 30), 30),
    },
    {
        "key": "early_bird",
        "title": "Early Bird",
        "emoji": "🐦",
        "description": "۱۰ بار زودتر از موعد چک‌این کن",
        "category": "consistency",
        "secret": False,
        "xp": 45,
        "predicate": lambda c: _ctx_get(c, "early_count") >= 10,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "early_count"), 10),
                               min(int(_ctx_get(c, "early_count")), 10), 10),
    },
    {
        "key": "comeback",
        "title": "Comeback Kid",
        "emoji": "🪃",
        "description": "بعد از یک هفته غیبت برگرد و چک‌این کن",
        "category": "consistency",
        "secret": True,
        "xp": 30,
        "predicate": lambda c: bool(_ctx_get(c, "comeback")),
    },
    # ---------------- perfect days ----------------
    {
        "key": "perfectionist",
        "title": "Perfectionist",
        "emoji": "🌟",
        "description": "۱۰ روز کامل داشته باش",
        "category": "perfect",
        "secret": False,
        "xp": 80,
        "predicate": lambda c: _ctx_get(c, "perfect_total") >= 10,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "perfect_total"), 10),
                               min(int(_ctx_get(c, "perfect_total")), 10), 10),
    },
    # ---------------- challenges / social ----------------
    {
        "key": "night_owl",
        "title": "Night Owl",
        "emoji": "🌙",
        "description": "در ساعت آخر قبل از ددلاین چک‌این کن",
        "category": "challenges",
        "secret": True,
        "xp": 25,
        "predicate": lambda c: _ctx_get(c, "late_saves") >= 1 and _ctx_get(c, "night_owl_hit"),
    },
    {
        "key": "champion",
        "title": "Champion",
        "emoji": "👑",
        "description": "قهرمان روزانهٔ یک گروه شو",
        "category": "challenges",
        "secret": False,
        "xp": 50,
        "predicate": lambda c: _ctx_get(c, "champion_wins") >= 1,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "champion_wins"), 1),
                               min(int(_ctx_get(c, "champion_wins")), 1), 1),
    },
    {
        "key": "champion_5",
        "title": "Dynasty",
        "emoji": "🏆",
        "description": "۵ بار قهرمان روزانه شو",
        "category": "challenges",
        "secret": False,
        "xp": 120,
        "predicate": lambda c: _ctx_get(c, "champion_wins") >= 5,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "champion_wins"), 5),
                               min(int(_ctx_get(c, "champion_wins")), 5), 5),
    },
    # ---------------- xp / level ----------------
    {
        "key": "level_5",
        "title": "Builder",
        "emoji": "🛠️",
        "description": "به سطح ۵ برس",
        "category": "xp",
        "secret": False,
        "xp": 50,
        "predicate": lambda c: _ctx_get(c, "level") >= 5,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "level"), 5),
                               min(int(_ctx_get(c, "level")), 5), 5),
    },
    {
        "key": "level_10",
        "title": "Warrior",
        "emoji": "⚔️",
        "description": "به سطح ۱۰ برس",
        "category": "xp",
        "secret": False,
        "xp": 100,
        "predicate": lambda c: _ctx_get(c, "level") >= 10,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "level"), 10),
                               min(int(_ctx_get(c, "level")), 10), 10),
    },
]

BY_KEY = {a["key"]: a for a in ACHIEVEMENTS}

CATEGORY_LABELS = {
    "all": "همه",
    "consistency": "📅 استمرار",
    "streaks": "🔥 استریک",
    "completion": "✅ تکمیل عادت",
    "perfect": "🌟 روز کامل",
    "xp": "⭐ XP و سطح",
    "challenges": "⚔️ چالش و گروه",
}


def evaluate(user: dict[str, Any], context: dict[str, Any]) -> list[str]:
    """Return keys of achievements that should unlock but are not yet unlocked."""
    have = user.get("achievements", {})
    return [
        a["key"]
        for a in ACHIEVEMENTS
        if a["key"] not in have and _safe(a["predicate"], context)
    ]


def xp_reward(key: str) -> int:
    """Backend-authoritative XP reward for an achievement."""
    definition = BY_KEY.get(key)
    if not definition:
        return 0
    return int(definition.get("xp", 25))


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
    """All achievements with unlocked status + live progress for UI rendering."""
    have: dict[str, Any] = user.get("achievements", {})
    view = []
    for a in ACHIEVEMENTS:
        unlocked = a["key"] in have
        entry: dict[str, Any] = {
            "key": a["key"],
            "title": a["title"],
            "emoji": a["emoji"],
            "description": a["description"],
            "category": a.get("category", "consistency"),
            "xp": int(a.get("xp", 25)),
            "unlocked": unlocked,
            "unlocked_at": (have.get(a["key"]) or {}).get("unlocked_at"),
        }
        if a.get("secret") and not unlocked:
            entry.update({"title": "???", "emoji": "❔",
                        "description": "دستاورد مخفی — کشفش کن!",
                        "progress": None})
            view.append(entry)
            continue
        progress_fn = a.get("progress")
        if not unlocked and callable(progress_fn):
            try:
                ratio, current, target = progress_fn({})
                entry["progress"] = {"current": current, "target": target, "percent": ratio}
            except Exception:
                pass
        elif unlocked:
            entry["progress"] = {"current": 1, "target": 1, "percent": 100}
        view.append(entry)
    return view


def public_view_with_context(user: dict[str, Any], context: dict[str, Any]) -> list[dict[str, Any]]:
    """Like ``public_view`` but computes locked-achievement progress from the
    real evaluation context (server-side; the frontend never guesses)."""
    have: dict[str, Any] = user.get("achievements", {})
    view = []
    for a in ACHIEVEMENTS:
        unlocked = a["key"] in have
        entry: dict[str, Any] = {
            "key": a["key"],
            "title": a["title"],
            "emoji": a["emoji"],
            "description": a["description"],
            "category": a.get("category", "consistency"),
            "xp": int(a.get("xp", 25)),
            "unlocked": unlocked,
            "unlocked_at": (have.get(a["key"]) or {}).get("unlocked_at"),
        }
        if a.get("secret") and not unlocked:
            entry.update({"title": "???", "emoji": "❔",
                          "description": "دستاورد مخفی — کشفش کن!",
                          "progress": None})
            view.append(entry)
            continue
        progress_fn = a.get("progress")
        if callable(progress_fn):
            try:
                ratio, current, target = progress_fn(context)
                entry["progress"] = {"current": current, "target": target, "percent": ratio}
            except Exception:
                entry["progress"] = None
        else:
            entry["progress"] = None
        view.append(entry)
    return view