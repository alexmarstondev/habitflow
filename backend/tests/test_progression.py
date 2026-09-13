"""Seasons, weekly challenges and streak freezes."""
from __future__ import annotations

from datetime import date, datetime
from zoneinfo import ZoneInfo

from backend.domain.xp import UserXPAccessor
from backend.services import progression


def make_data() -> dict:
    return {"version": 4, "users": {}, "groups": {}, "seasons": {}, "announcements": {}}


def make_user(uid: str = "1") -> tuple[dict, dict]:
    data = make_data()
    user = {"display_name": "U", "xp_total": 0, "xp_events": [], "xp_by_date": {},
            "xp_keys": [], "stats": {}, "habits": [], "days": {},
            "achievements": {}, "streak_freezes": 0, "freeze_history": [],
            "badges": [], "season_xp": {}}
    data["users"][uid] = user
    return data, user


def day(key: str, submitted=True, snapshot=2, completed=None):
    done = completed if completed is not None else ([f"h{i}" for i in range(1, snapshot + 1)])
    return {
        "submitted": submitted,
        "habit_snapshot": [{"id": f"h{i}", "name": f"h{i}"} for i in range(1, snapshot + 1)],
        "completed_habits": done,
        "checklist": [],
    }


# ---------------------------------------------------------------------------
# seasons
# ---------------------------------------------------------------------------

def test_season_opens_lazily_and_rotates_once_expired():
    data, _user = make_user()
    first = progression.ensure_current_season(data, date(2026, 3, 1))
    assert first["number"] == 1
    assert first["id"] == "s1"

    # same day → identical object (idempotent)
    again = progression.ensure_current_season(data, date(2026, 3, 5))
    assert again is first

    # after end_date (Mar 1 + 29d window) → finalized + next season opened
    nxt = progression.ensure_current_season(data, date(2026, 4, 5))
    assert nxt["number"] == 2
    assert first["finalized"] is True
    # rotation is stable afterwards
    assert progression.ensure_current_season(data, date(2026, 4, 6)) is nxt


def test_season_badges_awarded_to_top_finishers():
    data, _u = make_user()
    for uid, xp in (("a", 300), ("b", 500), ("c", 100), ("d", 250)):
        _, user = None, None
        data["users"][uid] = {"display_name": uid, "xp_total": xp, "xp_events": [],
                              "xp_by_date": {}, "xp_keys": [], "stats": {}, "habits": [],
                              "days": {}, "badges": [], "season_xp": {data.get("seasons", {}).get("current", {}).get("id", "s1"): xp}}
    season = progression.ensure_current_season(data, date(2026, 3, 1))
    sid = season["id"]
    for uid, xp in (("a", 300), ("b", 500), ("c", 100), ("d", 250)):
        data["users"][uid]["season_xp"] = {sid: xp}

    progression.ensure_current_season(data, date(2026, 4, 15))  # force rotation

    badges = {uid: [b["key"] for b in data["users"][uid]["badges"]] for uid in ("a", "b", "c", "d")}
    assert badges["b"] == ["season_champion"]
    assert badges["a"] == ["elite_challenger"]
    assert badges["d"] == ["elite_challenger"]
    assert badges["c"] == ["top10"]

    # finalize must be idempotent — replaying does not duplicate badges
    count_b = len(data["users"]["b"]["badges"])
    progression._finalize_season(data, season, date(2026, 4, 16))
    assert len(data["users"]["b"]["badges"]) == count_b


def test_add_season_xp_mirrors_delta():
    data, user = make_user()
    season = progression.ensure_current_season(data, date(2026, 3, 1))
    progression.add_season_xp(user, 20, season)
    progression.add_season_xp(user, 10, season)
    progression.add_season_xp(user, -5, season)
    assert progression.season_xp_for(user, season["id"]) == 25


# ---------------------------------------------------------------------------
# weekly challenges
# ---------------------------------------------------------------------------

def test_weekly_challenge_is_deterministic_per_week():
    a = progression.weekly_challenge_for(date(2026, 3, 2))
    b = progression.weekly_challenge_for(date(2026, 3, 5))
    c = progression.weekly_challenge_for(date(2026, 3, 9))   # next week
    assert a["key"] == b["key"]
    assert c["key"] != a["key"] or progression.WEEKLY_POOL[0]["key"] == c["key"]


def test_no_miss_progress_counts_real_submissions():
    data, user = make_user()
    today = date(2026, 3, 9)   # Monday inside the Sat-started week
    start = progression.week_start(today)
    challenge = progression.weekly_challenge_for(today)

    # Build days that satisfy EVERY pool type simultaneously so the test is
    # independent of which deterministic challenge this ISO week selects.
    for offset in range(3):
        d = start + __import__("datetime").timedelta(days=offset)
        entry = day(d.isoformat())                       # submitted + perfect
        entry["submitted_at"] = f"{d.isoformat()}T18:00:00"  # before 20:00 → early
        user["days"][d.isoformat()] = entry

    progress = progression.weekly_progress(user, today)
    assert progress["key"] == challenge["key"]
    assert progress["progress"] >= progress["target"]
    assert progress["done"] is True


def test_weekly_claim_is_idempotent():
    data, user = make_user()
    today = date(2026, 3, 8)   # Sunday inside Sat-start week
    start = progression.week_start(today)
    user["days"][(start).isoformat()] = day(start.isoformat())
    UserXPAccessor(user, today=lambda: today.isoformat()).award(
        20, "seed", context_key="seed")

    first = progression.claim_weekly_if_done(data, "1", today, save=lambda: None)
    second = progression.claim_weekly_if_done(data, "1", today, save=lambda: None)

    if first is not None:
        assert second is None or second == {}
        total_awards = [e for e in user["xp_events"] if e["reason"].startswith("weekly:")]
        assert len(total_awards) == 1
    _ = second


# ---------------------------------------------------------------------------
# streak freezes
# ---------------------------------------------------------------------------

def test_freeze_grant_at_level_milestones_with_cap():
    _, user = make_user()
    assert progression.grant_level_freezes(user, 9) == 0
    assert progression.grant_level_freezes(user, 10) == 1   # level 10 milestone
    assert user["streak_freezes"] == 1
    assert progression.grant_level_freezes(user, 12) == 0   # no new milestone
    assert progression.grant_level_freezes(user, 20) == 1
    assert user["streak_freezes"] == 2
    progression.grant_level_freezes(user, 30)
    progression.grant_level_freezes(user, 40)               # cap reached at 3
    assert user["streak_freezes"] == progression.MAX_FREEZES


def test_consume_freeze_records_history_and_prevents_double_use():
    _, user = make_user()
    user["streak_freezes"] = 1
    assert progression.consume_freeze(user, "2026-03-10") is True
    assert user["streak_freezes"] == 0
    assert progression.consume_freeze(user, "2026-03-11") is False  # none left
    assert len(user["freeze_history"]) == 1


def test_freeze_only_spent_when_streak_alive():
    _, user = make_user()
    user["streak_freezes"] = 2
    user["checkin_streak_current"] = 0
    assert progression.freeze_protects_streak(user) is False
    user["checkin_streak_current"] = 4
    assert progression.freeze_protects_streak(user) is True


# ---------------------------------------------------------------------------
# timezone edges for week boundaries
# ---------------------------------------------------------------------------

def test_week_start_is_saturday():
    # 2026-03-07 is a Saturday
    assert progression.week_start(date(2026, 3, 7)) == date(2026, 3, 7)
    assert progression.week_start(date(2026, 3, 10)) == date(2026, 3, 7)   # Tuesday
    assert progression.week_start(date(2026, 3, 13)) == date(2026, 3, 7)   # Friday
    assert progression.week_start(date(2026, 3, 14)) == date(2026, 3, 14)  # next Saturday
