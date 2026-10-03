"""Achievement definitions and evaluation.

An achievement unlocks at most once per user. Definitions are pure predicates
over a context snapshot; unlocking is recorded with a timestamp and rewarded
exactly once (the caller persists atomically).

v2 additions:
- explicit ``category`` per achievement (consistency / streaks / completion /
  perfect / xp / challenges)
- ``progress(context)`` helper so the UI can show "how far along am I?"
- per-achievement XP rewards (``xp`` field) instead of one flat value

v3 (Section 9.11):
- taxonomy is the six spec categories: focus / habits / study / consistency /
  challenges / milestones; titles are Persian-first
- ``activity_totals(user)`` feeds focus/study achievements through
  ``build_context(**...)`` so unlock + progress share one context
- views ship ``state`` (locked / in_progress / unlocked) and
  ``unlock_condition`` (human-readable, server-derived)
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
        "title": "قدم اول",
        "emoji": "🌱",
        "description": "اولین عادتت را کامل کن",
        "category": "habits",
        "secret": False,
        "xp": 25,
        "predicate": lambda c: _ctx_get(c, "habits_completed_total") >= 1,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "habits_completed_total"), 1),
                               min(int(_ctx_get(c, "habits_completed_total")), 1), 1),
    },
    {
        "key": "century_club",
        "title": "صد تکمیل",
        "emoji": "💯",
        "description": "۱۰۰ تکمیل عادت ثبت کن",
        "category": "habits",
        "secret": False,
        "xp": 75,
        "predicate": lambda c: _ctx_get(c, "habits_completed_total") >= 100,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "habits_completed_total"), 100),
                               min(int(_ctx_get(c, "habits_completed_total")), 100), 100),
    },
    # ---------------- streaks ----------------
    {
        "key": "on_fire",
        "title": "شعله‌ور",
        "emoji": "🔥",
        "description": "به استریک ۷ روزهٔ یک عادت برس",
        "category": "consistency",
        "secret": False,
        "xp": 50,
        "predicate": lambda c: _ctx_get(c, "best_habit_streak") >= 7,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "best_habit_streak"), 7),
                               min(int(_ctx_get(c, "best_habit_streak")), 7), 7),
    },
    {
        "key": "unstoppable",
        "title": "متوقف‌ناشدنی",
        "emoji": "🚀",
        "description": "به استریک ۳۰ روزهٔ یک عادت برس",
        "category": "consistency",
        "secret": False,
        "xp": 150,
        "predicate": lambda c: _ctx_get(c, "best_habit_streak") >= 30,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "best_habit_streak"), 30),
                               min(int(_ctx_get(c, "best_habit_streak")), 30), 30),
    },
    {
        "key": "checkin_7",
        "title": "جنگجوی هفته",
        "emoji": "🗓️",
        "description": "۷ روز پشت‌سرهم چک‌این کن",
        "category": "consistency",
        "secret": False,
        "xp": 40,
        "predicate": lambda c: _ctx_get(c, "checkin_streak_best") >= 7,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "checkin_streak_best"), 7),
                               min(int(_ctx_get(c, "checkin_streak_best")), 7), 7),
    },
    # ---------------- consistency ----------------
    {
        "key": "consistent",
        "title": "همیشه‌حاضر",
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
        "title": "سحرخیز",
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
        "title": "خوش‌بازگشت",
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
        "title": "کمال‌گرا",
        "emoji": "🌟",
        "description": "۱۰ روز کامل داشته باش",
        "category": "consistency",
        "secret": False,
        "xp": 80,
        "predicate": lambda c: _ctx_get(c, "perfect_total") >= 10,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "perfect_total"), 10),
                               min(int(_ctx_get(c, "perfect_total")), 10), 10),
    },
    # ---------------- challenges / social ----------------
    {
        "key": "night_owl",
        "title": "جغد شب",
        "emoji": "🌙",
        "description": "در ساعت آخر قبل از ددلاین چک‌این کن",
        "category": "challenges",
        "secret": True,
        "xp": 25,
        "predicate": lambda c: _ctx_get(c, "late_saves") >= 1 and _ctx_get(c, "night_owl_hit"),
    },
    {
        "key": "champion",
        "title": "قهرمان روز",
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
        "title": "سلسله",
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
        "title": "سازنده",
        "emoji": "🛠️",
        "description": "به سطح ۵ برس",
        "category": "milestones",
        "secret": False,
        "xp": 50,
        "predicate": lambda c: _ctx_get(c, "level") >= 5,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "level"), 5),
                               min(int(_ctx_get(c, "level")), 5), 5),
    },
    {
        "key": "level_10",
        "title": "جنگجو",
        "emoji": "⚔️",
        "description": "به سطح ۱۰ برس",
        "category": "milestones",
        "secret": False,
        "xp": 100,
        "predicate": lambda c: _ctx_get(c, "level") >= 10,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "level"), 10),
                               min(int(_ctx_get(c, "level")), 10), 10),
    },
    # ---------------- focus / study ----------------
    {
        "key": "deep_focus",
        "title": "تمرکز عمیق",
        "emoji": "\U0001f9e0",
        "description": "۶۰۰ دقیقه تمرکز ثبت کن",
        "category": "focus",
        "secret": False,
        "xp": 75,
        "predicate": lambda c: _ctx_get(c, "focus_minutes") >= 600,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "focus_minutes"), 600),
                               min(int(_ctx_get(c, "focus_minutes")), 600), 600),
    },
    {
        "key": "test_master",
        "title": "استاد تست",
        "emoji": "\U0001f4dd",
        "description": "۱۰۰ تست پاسخ‌داده‌شده جمع کن",
        "category": "study",
        "secret": False,
        "xp": 75,
        "predicate": lambda c: _ctx_get(c, "tests_total") >= 100,
        "progress": lambda c: (_progress_ratio(_ctx_get(c, "tests_total"), 100),
                               min(int(_ctx_get(c, "tests_total")), 100), 100),
    },
]

BY_KEY = {a["key"]: a for a in ACHIEVEMENTS}

CATEGORY_LABELS = {
    "all": "همه",
    "focus": "🧠 تمرکز",
    "habits": "🌱 عادت‌ها",
    "study": "📝 مطالعه",
    "consistency": "📅 استمرار",
    "challenges": "⚔️ چالش و گروه",
    "milestones": "🏆 دستاورد بزرگ",
}

SPEC_CATEGORIES = ("focus", "habits", "study", "consistency", "challenges", "milestones")


def state_of(unlocked: bool, percent: float | None) -> str:
    if unlocked:
        return "unlocked"
    return "in_progress" if (percent or 0) > 0 else "locked"


def activity_totals(user: dict[str, Any]) -> dict[str, int]:
    """Focus minutes + answered tests from completed sessions (any date).

    Fed into :func:`build_context` via ``**`` unpacking so the focus/study
    achievements unlock with the same numbers the UI shows.
    """
    minutes = 0
    tests = 0
    for session in user.get("focus_sessions") or []:
        if not isinstance(session, dict):
            continue
        if session.get("status") in ("active", "paused"):
            continue
        minutes += int(session.get("minutes") or 0)
        tests += int(session.get("tests_correct") or 0) + int(session.get("tests_wrong") or 0)
    return {"focus_minutes": minutes, "tests_total": tests}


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
    focus_minutes: int = 0,
    tests_total: int = 0,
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
        "focus_minutes": int(focus_minutes),
        "tests_total": int(tests_total),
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
            "unlock_condition": a["description"],
            "category": a.get("category", "consistency"),
            "xp": int(a.get("xp", 25)),
            "unlocked": unlocked,
            "unlocked_at": (have.get(a["key"]) or {}).get("unlocked_at"),
        }
        if a.get("secret") and not unlocked:
            entry.update({"title": "???", "emoji": "❔",
                        "description": "دستاورد مخفی — کشفش کن!",
                        "unlock_condition": "دستاورد مخفی — کشفش کن!",
                        "state": "locked",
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
        entry["state"] = state_of(unlocked, (entry.get("progress") or {}).get("percent"))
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
            "unlock_condition": a["description"],
            "category": a.get("category", "consistency"),
            "xp": int(a.get("xp", 25)),
            "unlocked": unlocked,
            "unlocked_at": (have.get(a["key"]) or {}).get("unlocked_at"),
        }
        if a.get("secret") and not unlocked:
            entry.update({"title": "???", "emoji": "❔",
                          "description": "دستاورد مخفی — کشفش کن!",
                          "unlock_condition": "دستاورد مخفی — کشفش کن!",
                          "state": "locked",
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
        entry["state"] = state_of(unlocked, (entry.get("progress") or {}).get("percent"))
        view.append(entry)
    return view