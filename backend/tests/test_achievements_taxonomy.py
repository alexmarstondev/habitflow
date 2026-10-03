"""M12 — Section 9.11 achievements: taxonomy, Persian copy, spec fields."""
from __future__ import annotations

from backend.domain import achievements as ach


def test_category_taxonomy_matches_spec_exactly():
    """Six spec categories, every one populated, no legacy buckets left."""
    present = {a["category"] for a in ach.ACHIEVEMENTS}
    assert present == set(ach.SPEC_CATEGORIES)
    assert set(ach.CATEGORY_LABELS) == {"all"} | set(ach.SPEC_CATEGORIES)


def test_titles_descriptions_and_labels_have_no_latin_letters():
    import re

    latin = re.compile(r"[A-Za-z]")
    for a in ach.ACHIEVEMENTS:
        assert not latin.search(a["title"]), a["key"]
        assert not latin.search(a["description"]), a["key"]
    for key, label in ach.CATEGORY_LABELS.items():
        assert not latin.search(label), key


def test_activity_totals_skips_unfinished_sessions():
    user = {
        "focus_sessions": [
            {"status": "completed", "minutes": 25, "tests_correct": 4, "tests_wrong": 1},
            {"status": "completed", "minutes": 10, "tests_correct": 0, "tests_wrong": 0},
            {"status": "active", "minutes": 999, "tests_correct": 99, "tests_wrong": 99},
            {"status": "paused", "minutes": 999, "tests_correct": 99, "tests_wrong": 99},
            "not-a-dict",
        ],
    }
    assert ach.activity_totals(user) == {"focus_minutes": 35, "tests_total": 5}
    assert ach.activity_totals({}) == {"focus_minutes": 0, "tests_total": 0}


def _context(**overrides):
    base = dict(
        total_xp=0, user_stats={}, habit_best_streak=0,
        checkin={"current": 0, "best": 0, "total": 0},
        perfect={"current": 0, "best": 0, "total": 0},
        habits_completed_total=0,
    )
    base.update(overrides)
    return ach.build_context(**base)


def test_focus_and_study_achievements_progress_and_unlock():
    context = _context(**ach.activity_totals({
        "focus_sessions": [
            {"status": "completed", "minutes": 300, "tests_correct": 60, "tests_wrong": 0},
        ],
    }))
    assert context["focus_minutes"] == 300
    assert context["tests_total"] == 60
    assert "deep_focus" not in ach.evaluate({}, context)
    assert "test_master" not in ach.evaluate({}, context)

    view = {a["key"]: a for a in ach.public_view_with_context({}, context)}
    assert view["deep_focus"]["progress"]["current"] == 300
    assert view["deep_focus"]["progress"]["target"] == 600
    assert view["deep_focus"]["state"] == "in_progress"
    assert view["test_master"]["progress"]["current"] == 60

    full = _context(**ach.activity_totals({
        "focus_sessions": [
            {"status": "completed", "minutes": 600, "tests_correct": 100, "tests_wrong": 0},
        ],
    }))
    assert set(ach.evaluate({}, full)) >= {"deep_focus", "test_master"}


def test_views_ship_state_and_unlock_condition():
    user = {"achievements": {"first_step": {"unlocked_at": "2026-10-01T00:00:00"}}}
    view = {a["key"]: a for a in ach.public_view_with_context(user, _context())}
    assert view["first_step"]["state"] == "unlocked"
    assert view["century_club"]["state"] == "locked"
    assert view["century_club"]["unlock_condition"] == view["century_club"]["description"]
    assert all(e["state"] in {"locked", "in_progress", "unlocked"} for e in view.values())
    assert all(e["unlock_condition"] for e in view.values())

    secret = view["comeback"]
    assert secret["state"] == "locked"
    assert secret["title"] == "???"


def test_state_reflects_partial_progress_even_when_target_reached_locally():
    context = _context(habits_completed_total=1)
    view = {a["key"]: a for a in ach.public_view_with_context({}, context)}
    assert view["first_step"]["state"] == "in_progress"
    assert view["first_step"]["progress"]["current"] == 1
    assert view["first_step"]["progress"]["target"] == 1
