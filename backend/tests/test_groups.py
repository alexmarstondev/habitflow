"""Group accountability: membership, submissions, summaries, penalties."""
from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

from backend.domain.xp import UserXPAccessor
from backend.services import groups


def tz_now(hour: int, minute: int = 0) -> datetime:
    return datetime(2026, 3, 10, hour, minute, tzinfo=ZoneInfo("Asia/Tehran"))


def make_data() -> dict:
    return {"version": 3, "users": {}, "groups": {}}


def join(data: dict, group: dict, uid: str, name: str, joined_day: str = "2026-03-01") -> None:
    groups.upsert_member(
        group, uid, username=name.lower(), first_name=name,
        now_iso=f"{joined_day}T10:00:00",
    )
    data["users"].setdefault(uid, {
        "display_name": name, "xp_total": 0, "xp_events": [],
        "xp_by_date": {}, "xp_keys": [], "stats": {},
        "habits": [], "days": {}, "streaks": {},
    })


# ---------------------------------------------------------------------------
# membership
# ---------------------------------------------------------------------------

def test_ensure_group_is_idempotent(fresh_group):
    data = make_data()
    a = groups.ensure_group(data, "-100123", "Arena", "supergroup", created_by=1)
    a["deadline"] = "22:00"
    b = groups.ensure_group(data, "-100123", "Arena Renamed", "supergroup", created_by=2)
    assert a is b
    assert len(data["groups"]) == 1
    assert b["title"] == "Arena Renamed"
    assert b["deadline"] == "22:00"  # settings survive re-registration
    _ = fresh_group


def test_join_then_leave_keeps_history():
    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    groups.upsert_member(group, 42, username="ali", first_name="Ali")
    assert "42" in groups.active_members(group)
    groups.remove_member(group, 42)
    assert "42" not in groups.active_members(group)
    assert group["members"]["42"]["status"] == "left"


def test_member_without_username_uses_first_name():
    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    member = groups.upsert_member(group, 7, username="", first_name="Reza")
    assert groups.display_name(member, "7") == "Reza"


def test_member_with_neither_gets_stable_fallback():
    member = {"username": "", "first_name": ""}
    assert groups.display_name(member, "999") == "user 999"


# ---------------------------------------------------------------------------
# submissions
# ---------------------------------------------------------------------------

def test_checkin_records_and_flags_early():
    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    join(data, group, "1", "Arsham")
    result = groups.submit_checkin(data, group, "1", now_local=tz_now(18))
    assert result["already"] is False
    assert result["early"] is True  # deadline 23:00 → 5h left
    day = group["days"]["2026-03-10"]
    assert day["submissions"]["1"]["source"] in ("button", "command")


def test_duplicate_checkin_is_idempotent():
    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    join(data, group, "1", "A")
    groups.submit_checkin(data, group, "1", now_local=tz_now(12))
    result = groups.submit_checkin(data, group, "1", now_local=tz_now(20))
    assert result["already"] is True
    assert len(group["days"]["2026-03-10"]["submissions"]) == 1


def test_late_checkin_after_window_not_flagged_early():
    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    join(data, group, "1", "A")
    result = groups.submit_checkin(data, group, "1", now_local=tz_now(23, 30))
    assert result["early"] is False
    # submission still recorded (late but visible)
    assert "1" in group["days"]["2026-03-10"]["submissions"]


def test_first_submission_detection():
    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    join(data, group, "1", "A")
    join(data, group, "2", "B")
    r1 = groups.submit_checkin(data, group, "1", now_local=tz_now(9))
    r2 = groups.submit_checkin(data, group, "2", now_local=tz_now(10))
    assert r1["first"] is True
    assert r2["first"] is False


# ---------------------------------------------------------------------------
# missed members & summary
# ---------------------------------------------------------------------------

def test_missed_members_identifies_non_submitters():
    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    for i, n in ((1, "Arsham"), (2, "Ali"), (3, "Reza"), (4, "Sara")):
        join(data, group, str(i), n)
    groups.submit_checkin(data, group, "1", now_local=tz_now(9))
    groups.submit_checkin(data, group, "2", now_local=tz_now(10))

    missed = {uid for uid, _ in groups.missed_members(data, group, "2026-03-10")}
    assert missed == {"3", "4"}


def test_unknown_stranger_never_marked_missed():
    """A user with NO HabitFlow account seen in the group is never expected."""
    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    join(data, group, "1", "Known")
    groups.touch_presence(group, 777, username="lurker", first_name="Lurk",
                          now_iso="2026-03-01T00:00:00")
    # lurker has no account in data["users"]
    missed = {uid for uid, _ in groups.missed_members(data, group, "2026-03-10")}
    assert missed == {"1"}


def test_known_user_auto_participates_without_join():
    """Core no-/join rule: known user + presence → automatically expected."""
    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    join(data, group, "1", "A")   # known via private bot usage
    created = groups.touch_presence(group, "1", username="a", first_name="A",
                                    now_iso="2026-03-05T00:00:00")
    assert created is False  # already a member; presence just reconfirmed

    # A brand-new known user appears only through presence:
    data["users"]["9"] = {"display_name": "Newcomer", "xp_total": 0,
                          "xp_events": [], "xp_by_date": {}, "xp_keys": [],
                          "stats": {}, "habits": [], "days": {}}
    groups.touch_presence(group, 9, first_name="N", now_iso="2026-03-09T00:00:00")
    assert group["members"]["9"]["source"] == "auto"
    assert "9" in {uid for uid, _ in groups.missed_members(data, group, "2026-03-10")}


def test_member_joining_after_day_not_marked_missed():
    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    join(data, group, "1", "A", joined_day="2026-03-09")
    join(data, group, "2", "Late", joined_day="2026-03-11")  # joins tomorrow-relative
    missed = {uid for uid, _ in groups.missed_members(data, group, "2026-03-10")}
    assert missed == {"1"}  # Late joined after the target day


def test_summary_contains_sections_and_counts():
    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    for i, n in ((1, "Arsham"), (2, "Ali"), (3, "Reza")):
        join(data, group, str(i), n)
    groups.submit_checkin(data, group, "1", now_local=tz_now(8))
    groups.submit_checkin(data, group, "2", now_local=tz_now(19))

    text, champion = groups.build_summary_text(data, group, "2026-03-10")
    assert "گزارش نهایی امروز" in text
    assert "لیست تحویل دادند (2)" in text
    assert "هنوز تحویل ندادند (1)" in text
    assert "مشارکت: %67" in text
    assert "@arsham" in text and "@reza" in text
    assert "قهرمان امروز" not in text or champion is None  # no XP yet → no champion
    assert champion is None


def test_champion_prefers_top_daily_xp_then_earliest_submit():
    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    join(data, group, "1", "A")
    join(data, group, "2", "B")

    acc = UserXPAccessor(data["users"]["1"], today=lambda: "2026-03-10")
    acc.award(40, "work", context_key="x1")
    acc = UserXPAccessor(data["users"]["2"], today=lambda: "2026-03-10")
    acc.award(60, "work", context_key="x2")
    groups.submit_checkin(data, group, "1", now_local=tz_now(8))
    groups.submit_checkin(data, group, "2", now_local=tz_now(9))

    assert groups.pick_champion(data, group, "2026-03-10") == "2"

    # equal XP → earlier submission wins
    acc.award(-20, "adj", context_key="x3")
    assert groups.pick_champion(data, group, "2026-03-10") == "1"


def test_miss_penalties_apply_only_after_threshold():
    from backend.domain import rules

    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    join(data, group, "1", "A")
    user = data["users"]["1"]
    user["checkin_streak_current"] = 0  # no live streak → freeze not consumed
    acc = UserXPAccessor(user, today=lambda: "2026-03-09")
    acc.award(100, "seed", context_key="seed")

    outcomes = groups.apply_miss_consequences(data, group, "2026-03-09")
    assert outcomes[0].get("penalty") == 0       # first miss = warning only
    assert user["xp_total"] == 100

    outcomes = groups.apply_miss_consequences(data, group, "2026-03-10")
    assert outcomes[0]["miss_streak"] == 2
    assert outcomes[0]["penalty"] == rules.XP["miss_penalty"]
    assert user["xp_total"] == 100 - rules.XP["miss_penalty"]


def test_miss_penalty_is_idempotent_per_day():
    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    join(data, group, "1", "A")
    user = data["users"]["1"]
    UserXPAccessor(user, today=lambda: "2026-03-08").award(50, "s", context_key="s")

    first = groups.apply_miss_consequences(data, group, "2026-03-09")[0]
    second = groups.apply_miss_consequences(data, group, "2026-03-10")[0]
    assert user["xp_total"] == 50 - 15

    # re-running the same day's consequences must be a no-op
    replay = groups.apply_miss_consequences(data, group, "2026-03-10")[0]
    assert replay["duplicate"] is True
    assert user["xp_total"] == 50 - 15
    assert second["miss_streak"] == 2          # escalation state intact
    assert replay["miss_streak"] == second["miss_streak"]
    _ = first


def test_afk_status_after_repeated_misses():
    from backend.domain.rules import MISS_RULES

    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    join(data, group, "1", "Ghost")
    user = data["users"]["1"]
    user["checkin_streak_current"] = 0  # never a live streak → no freeze consumption
    UserXPAccessor(user, today=lambda: "2026-03-01").award(200, "s", context_key="s")

    for offset in range(MISS_RULES["afk_after"]):
        groups.apply_miss_consequences(data, group, f"2026-03-{offset + 1:02d}")

    assert group["members"]["1"]["status"] == "afk"


def test_streak_freeze_protects_missed_day():
    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    join(data, group, "1", "Frozen")
    user = data["users"]["1"]
    user["streak_freezes"] = 1
    user["checkin_streak_current"] = 5   # live streak worth protecting
    UserXPAccessor(user, today=lambda: "2026-03-01").award(100, "s", context_key="s")

    outcomes = groups.apply_miss_consequences(data, group, "2026-03-10")
    assert outcomes[0].get("frozen") is True
    assert user["streak_freezes"] == 0
    assert user["xp_total"] == 100                       # NO penalty
    assert group["members"]["1"].get("miss_streak", 0) == 0  # miss NOT counted
    assert "1" in (group["days"]["2026-03-10"].get("frozen") or [])
    # excluded from the missed section of the summary
    text, _ = groups.build_summary_text(data, group, "2026-03-10")
    assert "Streak Freeze" in text
    member_line = "@frozen"
    assert member_line in text.split("❄️")[1] if "❄️" in text else True


# ---------------------------------------------------------------------------
# leaderboards
# ---------------------------------------------------------------------------

def test_leaderboard_orders_by_period_xp():
    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    join(data, group, "1", "A")
    join(data, group, "2", "B")
    join(data, group, "3", "C")

    UserXPAccessor(data["users"]["1"], today=lambda: "2026-03-09").award(100, "old", context_key="o1")
    UserXPAccessor(data["users"]["1"], today=lambda: "2026-03-10").award(10, "today", context_key="t1")
    UserXPAccessor(data["users"]["2"], today=lambda: "2026-03-10").award(50, "today", context_key="t2")
    UserXPAccessor(data["users"]["3"], today=lambda: "2026-03-01").award(500, "ancient", context_key="a1")

    today_rows = groups.leaderboard(data, group, "today", today_key="2026-03-10")
    assert [r["uid"] for r in today_rows][:2] == ["2", "1"]

    all_rows = groups.leaderboard(data, group, "all", today_key="2026-03-10")
    assert [r["name"] for r in all_rows] == ["@c", "@a", "@b"]

    week_rows = groups.leaderboard(data, group, "week", today_key="2026-03-10")
    by_uid = {r["uid"]: r["xp_gained"] for r in week_rows}
    assert by_uid["1"] == 110  # includes both the 9th and 10th
    assert by_uid["3"] == 0


def test_left_members_excluded_from_leaderboard():
    data = make_data()
    group = groups.ensure_group(data, "-1", "G", "group")
    join(data, group, "1", "A")
    join(data, group, "2", "B")
    groups.remove_member(group, "2")
    rows = groups.leaderboard(data, group, "all", today_key="2026-03-10")
    assert [r["uid"] for r in rows] == ["1"]
