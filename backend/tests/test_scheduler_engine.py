"""Scheduler engine: reminder dedup, single summary, catch-up behaviour."""
from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

from backend.services import groups as G
from backend.services.scheduler_engine import (
    catchup_past_days,
    process_group_day,
)


def tz_utc(day: int, hour: int, minute: int = 0) -> datetime:
    return datetime(2026, 3, day, hour, minute, tzinfo=ZoneInfo("UTC"))


def setup_group() -> tuple[dict, dict]:
    data = {"version": 3, "users": {}, "groups": {}}
    group = G.ensure_group(data, "-1", "Arena", "supergroup")
    for uid, name in (("1", "A"), ("2", "B")):
        G.upsert_member(group, uid, username=name.lower(), first_name=name)
        data["users"].setdefault(uid, {
            "display_name": name, "xp_total": 0, "xp_events": [],
            "xp_by_date": {}, "xp_keys": [], "stats": {},
            "habits": [], "days": {}, "streaks": {},
        })
        group["members"][uid]["joined_at"] = "2026-03-08T00:00:00"
    return data, group


def test_reminder_fires_once_inside_window():
    data, group = setup_group()
    # Tehran = UTC+3:30 → 21:30 local = deadline-1.5h → inside 60min? No: 90min.
    # Use 22:30 UTC+3:30 == 19:00 UTC; minutes_left = 30 → within [60] window.
    first = process_group_day(data, group, now_utc=tz_utc(10, 19, 0))
    second = process_group_day(data, group, now_utc=tz_utc(10, 19, 5))

    assert len(first["reminders"]) == 1
    assert second["reminders"] == []          # deduplicated
    day_record = group["days"]["2026-03-10"]
    assert 60 in day_record["reminders_sent"]


def test_no_summary_before_deadline():
    data, group = setup_group()
    result = process_group_day(data, group, now_utc=tz_utc(10, 12))
    assert result["summary"] is False
    assert group["days"]["2026-03-10"].get("summary_sent_at") is None


def test_summary_fires_exactly_once_after_deadline():
    data, group = setup_group()

    r1 = process_group_day(data, group, now_utc=tz_utc(10, 20))   # 23:30 local — past deadline
    r2 = process_group_day(data, group, now_utc=tz_utc(10, 20, 1))
    r3 = process_group_day(data, group, now_utc=tz_utc(10, 20, 2))

    assert r1["summary"] is True
    assert r2["summary"] is False
    assert r3["summary"] is False

    summary_text = r1["summary_text"]
    assert "DAILY ACCOUNTABILITY REPORT" in summary_text
    # both members missed (nobody submitted) and penalties were applied
    assert "MISSED TODAY (2)" in summary_text
    day_record = group["days"]["2026-03-10"]
    assert day_record["summary_sent_at"] is not None
    # miss penalties applied (streak >= 2 on this synthetic run? no: first miss each)
    assert all(m.get("last_missed_day") == "2026-03-10" for m in group["members"].values())


def test_new_local_day_resets_cycle():
    data, group = setup_group()
    process_group_day(data, group, now_utc=tz_utc(10, 20))     # finalize Mar 10
    result = process_group_day(data, group, now_utc=tz_utc(11, 8))  # next morning
    assert result["summary"] is False                          # new day, not due yet
    assert "2026-03-11" in group["days"]


def test_champion_award_once_via_context_key():
    from backend.domain.xp import UserXPAccessor

    data, group = setup_group()
    G.submit_checkin(data, group, "1", now_local=datetime(
        2026, 3, 10, 9, 0, tzinfo=ZoneInfo("Asia/Tehran")))
    UserXPAccessor(data["users"]["1"], today=lambda: "2026-03-10").award(
        40, "work", context_key="w")

    process_group_day(data, group, now_utc=tz_utc(10, 20))
    total_once = data["users"]["1"]["xp_total"]

    # replay the same day's processing must not re-award champion XP
    day_record = group["days"]["2026-03-10"]
    day_record["summary_sent_at"] = None       # force the guard off (worst case)
    again = process_group_day(data, group, now_utc=tz_utc(10, 20, 5))
    assert again["summary"] is True            # it would re-run…
    assert data["users"]["1"]["xp_total"] == total_once  # …but XP is deduped
    assert data["users"]["1"]["stats"]["champion_wins"] == 1


def test_catchup_finalizes_stale_day_once(monkeypatch):
    from backend.services import scheduler_engine

    # Real "now" is far from the synthetic March dates; widen the window.
    monkeypatch.setattr(scheduler_engine, "CATCHUP_DAYS", 400)

    data, group = setup_group()
    # a submission happened on the 8th but the app was down across its deadline
    G.submit_checkin(data, group, "1", now_local=datetime(
        2026, 3, 8, 9, 0, tzinfo=ZoneInfo("Asia/Tehran")))

    fired = scheduler_engine.catchup_past_days(data)
    assert len(fired) == 1
    assert fired[0]["catchup_for"] == "2026-03-08"
    assert group["days"]["2026-03-08"]["summary_sent_at"]

    fired_again = catchup_past_days(data)
    assert fired_again == []
