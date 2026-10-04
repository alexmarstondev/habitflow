"""XP economy: idempotency, aggregates and level math."""
from __future__ import annotations

from backend.domain import levels
from backend.domain.xp import UserXPAccessor


def make_user() -> dict:
    return {"display_name": "T", "habits": [], "days": {}}


def test_award_updates_total_and_daily_aggregate():
    user = make_user()
    acc = UserXPAccessor(user, today=lambda: "2026-03-05")
    applied, total = acc.award(20, "check-in")
    assert applied is True
    assert total == 20
    assert user["xp_by_date"]["2026-03-05"] == 20

    acc.award(15, "first of day")
    assert acc.total() == 35
    assert user["xp_by_date"]["2026-03-05"] == 35


def test_event_day_matches_aggregate_inside_boundary_window():
    """00:00-DAY_BOUNDARY_HOUR belongs to the previous schedule day.

    The event log and xp_by_date must stay in lockstep or the leaderboard
    windows (which read xp_by_date) disagree with what the user is shown.
    """
    from datetime import datetime

    user = make_user()
    acc = UserXPAccessor(
        user,
        now=lambda: datetime(2026, 3, 5, 1, 30),  # wall clock: past midnight
        today=lambda: "2026-03-04",  # schedule day: still yesterday
    )
    acc.award(20, "late night check-in")

    assert list(user["xp_by_date"]) == ["2026-03-04"]
    assert user["xp_events"][0]["at"][:10] == "2026-03-04"
    assert sum(int(e["amount"]) for e in user["xp_events"]) == user["xp_total"]


def test_context_key_prevents_duplicate_awards():
    user = make_user()
    acc = UserXPAccessor(user, today=lambda: "2026-03-05")

    first, _ = acc.award(20, "check-in", context_key="chk:g1:2026-03-05:42")
    dup, total = acc.award(20, "check-in", context_key="chk:g1:2026-03-05:42")

    assert (first, dup) == (True, False)
    assert total == 20  # the retry did NOT double-credit
    assert len(user["xp_events"]) == 1


def test_different_contexts_both_apply():
    user = make_user()
    acc = UserXPAccessor(user, today=lambda: "2026-03-05")
    acc.award(20, "base", context_key="a")
    applied, total = acc.award(10, "early", context_key="b")
    assert applied and total == 30


def test_negative_penalties_reduce_and_track():
    user = make_user()
    acc = UserXPAccessor(user, today=lambda: "2026-03-05")
    acc.award(50, "earnings")
    applied, total = acc.award(-15, "penalty", context_key="p1")
    assert applied and total == 35
    assert user["stats"]["xp_lost_total"] == 15


def test_zero_amount_is_noop():
    user = make_user()
    acc = UserXPAccessor(user, today=lambda: "2026-03-05")
    applied, total = acc.award(0, "nothing")
    assert applied is False and total == 0


def test_history_is_newest_first_and_capped():
    user = make_user()
    acc = UserXPAccessor(user, today=lambda: "2026-03-05")
    for i in range(30):
        acc.award(1, f"r{i}", context_key=f"k{i}")
    history = acc.history(limit=5)
    assert [h["reason"] for h in history] == ["r29", "r28", "r27", "r26", "r25"]


# ------------------------------------------------------------------
# levels
# ------------------------------------------------------------------

def test_level_thresholds_are_monotonic():
    previous = -1
    for lvl in range(1, 60):
        xp = levels.xp_for_level(lvl)
        assert xp > previous
        previous = xp
    assert levels.xp_for_level(2) == 50
    assert levels.xp_for_level(3) == 150


def test_known_level_boundaries():
    """Curve: cumulative XP for level L = 50*(L-1)*L/2 → 50, 150, 300, 500..."""
    assert levels.level_from_xp(0) == 1
    assert levels.level_from_xp(49) == 1
    assert levels.level_from_xp(50) == 2
    assert levels.level_from_xp(149) == 2
    assert levels.level_from_xp(150) == 3
    assert levels.level_from_xp(299) == 3
    assert levels.level_from_xp(300) == 4


def test_level_progress_snapshot():
    snap = levels.level_progress(200)          # level 3 spans [150, 300)
    assert snap["level"] == 3
    assert snap["xp_into_level"] == 50
    assert snap["xp_for_next"] == 100
    assert snap["progress"] == 33
    assert snap["next_title"] == levels.level_title(4)[0]


def test_level_progress_never_exposes_a_zero_denominator():
    """Section 0.9: the Home badge rendered "50 / 0".

    Every surface that shows "into / for_next" reads this snapshot, so the
    denominator has to be a live integer for every XP amount a user can hold —
    including 0 and an exact threshold, where the next level's ceiling sits
    exactly on the current total.
    """
    samples = [0, 1, 49, 50, 149, 150, 299, 300, 500, 1000, 10**6, levels.xp_for_level(levels.MAX_LEVEL)]
    for total in samples:
        snap = levels.level_progress(total)
        assert snap["xp_for_next"] >= 1, f"zero denominator at {total} XP"
        assert snap["xp_into_level"] >= 0
        assert isinstance(snap["progress"], int)
        assert 0 <= snap["progress"] <= 100, snap["progress"]


def test_titles_exist_for_milestones():
    expected = {1: "تازه‌کار", 5: "سازنده", 10: "جنگجو", 20: "ماشین",
                30: "هیولا", 50: "افسانه"}
    for level, title in expected.items():
        assert levels.level_title(level)[0] == title
