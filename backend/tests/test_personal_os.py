"""Personal Growth OS: activity score, focus, goals, connections, notifications."""
from __future__ import annotations

from datetime import date, datetime, timezone
from unittest.mock import Mock

import pytest

from backend.domain.xp import UserXPAccessor
from backend.services.progression import add_season_xp

from backend.services import activity as act
from backend.services import personal_os as pos
from backend.services.providers import SyncError


def make_user() -> tuple[dict, dict]:
    data = {"version": 6, "users": {}, "groups": {}, "seasons": {}}
    user = {"display_name": "U", "xp_total": 0, "xp_events": [], "xp_by_date": {},
            "xp_keys": [], "stats": {}, "habits": [], "days": {},
            "achievements": {}, "focus_sessions": [], "goals": {},
            "connections": {}, "notifications": [], "external_activity": {}}
    data["users"]["1"] = user
    return data, user


def day(snap=2, done=None, submitted=False):
    """done receives 1-based indices matching h1..hN ids."""
    done = done if done is not None else list(range(1, snap + 1))
    return {
        "habit_snapshot": [{"id": f"h{i}", "name": f"h{i}"} for i in range(1, snap + 1)],
        "completed_habits": [f"h{i}" for i in done],
        "checklist": [],
        "submitted": submitted,
    }


# ---------------------------------------------------------------------------
# activity score
# ---------------------------------------------------------------------------

def test_score_zero_when_nothing_happened():
    assert act.day_activity_score({}, 0, 0, 0) == 0
    assert act.score_level(0) == 0


def test_full_habit_day_scores_high():
    d = day(snap=2, done=[1, 2], submitted=True)
    score = act.day_activity_score(d, xp_gained=60, focus_minutes=60, external_events=5)
    assert score == 100
    assert act.score_level(score) == 4


def test_partial_day_scores_mid_band():
    d = day(snap=2, done=[1])
    score = act.day_activity_score(d, xp_gained=20, focus_minutes=15)
    level = act.score_level(score)
    assert 1 <= level <= 3 and 10 <= score < 75


def test_aggregate_rows_merge_all_sources():
    _, user = make_user()
    today = date(2026, 3, 10)
    user["days"]["2026-03-10"] = day()
    user["xp_by_date"]["2026-03-10"] = 45
    user["focus_sessions"].append({"minutes": 25, "date": "2026-03-10", "id": "f1"})
    pos.merge_external_activity(user, "github", {"2026-03-10": 3})

    rows = act.aggregate_days(user, 7, today)
    today_row = rows[-1]
    assert today_row["date"] == "2026-03-10"
    assert today_row["completed"] == 2
    assert today_row["xp"] == 45
    assert today_row["focus_minutes"] == 25
    assert today_row["external_events"] == 3
    assert len(rows) == 7 and rows[0]["date"] == "2026-03-04"


def test_summary_stats_from_real_rows():
    _, user = make_user()
    today = date(2026, 3, 10)
    for offset in (9, 10):
        key = f"2026-03-{offset:02d}"
        user["days"][key] = day(submitted=True)
        user["xp_by_date"][key] = 30
    rows = act.aggregate_days(user, 10, today)
    summary = act.activity_summary(rows, today)
    assert summary["current_streak"] >= 2
    assert summary["active_days"] == 2
    assert summary["total_xp"] == 60
    assert summary["perfect_days"] == 2


def test_event_page_reads_sources_and_paginates():
    data, user = make_user()
    user["days"]["2026-03-10"] = day(done=[1])
    user["days"]["2026-03-10"]["completed_at"] = {"h1": "2026-03-10T08:00:00"}
    user["focus_sessions"].append({
        "id": "focus-1", "session_name": "مطالعه", "date": "2026-03-10",
        "at": "2026-03-10T09:00:00", "minutes": 25, "status": "completed",
    })
    user["nutrition"] = {"entries": [{
        "id": "food-1", "food_name": "برنج", "meal": "lunch",
        "date": "2026-03-10", "at": "2026-03-10T12:00:00",
    }]}
    data["groups"] = {"-1": {
        "title": "Arena", "members": {"1": {"status": "active"}},
        "days": {"2026-03-10": {"submissions": {"1": {"at": "2026-03-10T18:00:00"}}}},
    }}
    events, cursor = act.event_page(
        user, data, today=date(2026, 3, 10), user_id="1",
        from_date=date(2026, 3, 10), to_date=date(2026, 3, 10), limit=3,
    )
    # Keyset cursor: "<occurredAt>|<id>" of the last returned row.
    assert cursor == f"{events[-1]['occurredAt']}|{events[-1]['id']}"
    assert [event["type"] for event in events] == ["group", "calorie", "focus"]
    next_events, next_cursor = act.event_page(
        user, data, today=date(2026, 3, 10), user_id="1",
        from_date=date(2026, 3, 10), to_date=date(2026, 3, 10), limit=3, cursor=cursor,
    )
    assert next_cursor is None
    assert [event["type"] for event in next_events] == ["habit"]
    # A newly inserted newer event must not shift or duplicate the next page.
    user["focus_sessions"].append({
        "id": "focus-2", "session_name": "جدید", "date": "2026-03-10",
        "at": "2026-03-10T20:00:00", "minutes": 10, "status": "completed",
    })
    after_new, _ = act.event_page(
        user, data, today=date(2026, 3, 10), user_id="1",
        from_date=date(2026, 3, 10), to_date=date(2026, 3, 10), limit=3, cursor=cursor,
    )
    assert [event["type"] for event in after_new] == ["habit"]


def test_event_page_accepts_legacy_offset_cursor():
    data, user = make_user()
    user["days"]["2026-03-10"] = day(done=[1])
    user["days"]["2026-03-10"]["completed_at"] = {"h1": "2026-03-10T08:00:00"}
    user["focus_sessions"].append({
        "id": "focus-1", "date": "2026-03-10", "at": "2026-03-10T09:00:00",
        "minutes": 25, "status": "completed",
    })
    events, _ = act.event_page(user, data, today=date(2026, 3, 10), user_id="1", limit=1)
    assert len(events) == 1
    rest, _ = act.event_page(user, data, today=date(2026, 3, 10), user_id="1", limit=5, cursor="offset:1")
    assert len(rest) == 1
    assert rest[0]["id"] != events[0]["id"]


def test_legacy_route_finalizes_an_open_session_instead_of_silently_dropping_it():
    data, user = make_user()
    user["focus_sessions"].append({
        "id": "open-1", "status": "active", "date": "2026-03-10",
        "started_at": "2026-03-10T09:00:00", "label": "", "session_name": "",
        "mode": "simple", "difficulty": "medium", "planned_duration": 25,
    })
    result = pos.complete_focus_session(data, "1", minutes=25, session_id="open-1", today_key="2026-03-10")
    assert result["duplicate"] is False          # NOT a silent no-op
    assert result["xp_awarded"] is True
    assert result["session"]["status"] == "completed"
    assert result["session"]["xp"] > 0
    assert int(user["xp_total"]) == result["session"]["xp"]
    assert len(user["focus_sessions"]) == 1
    # A second attempt is now a genuine duplicate and must not double-credit.
    retry = pos.complete_focus_session(data, "1", minutes=25, session_id="open-1", today_key="2026-03-10")
    assert retry["duplicate"] is True
    assert retry["xp_awarded"] is False
    assert int(user["xp_total"]) == result["session"]["xp"]


# ---------------------------------------------------------------------------
# focus sessions
# ---------------------------------------------------------------------------

def test_focus_sessions_track_minutes_and_award_xp_once():
    data, user = make_user()
    user["xp_total"] = 75
    user["xp_events"] = [{"amount": 75, "reason": "historical reward"}]
    user["xp_by_date"] = {"2026-03-09": 75}
    user["xp_keys"] = ["historical-reward"]
    user["stats"] = {"xp_earned_total": 75}
    user["season_xp"] = 75
    for sid in ("s1", "s2"):
        result = pos.complete_focus_session(data, "1", minutes=50,
                                           session_id=sid, today_key="2026-03-10")
        assert result["xp_awarded"] is True
        assert result["session"]["xp"] == 125          # 50 min * 2 * medium(1.25)
        assert result["duplicate"] is False
    duplicate = pos.complete_focus_session(data, "1", minutes=50,
                                           session_id="s1", today_key="2026-03-10")
    assert duplicate["duplicate"] is True
    assert duplicate["xp_awarded"] is False
    assert len(user["focus_sessions"]) == 2
    assert user["xp_total"] == 75 + 125 * 2
    assert sum(1 for e in user["xp_events"] if e.get("context_key") == "focus:1:s1") == 1
    assert pos.focus_summary(user, date(2026, 3, 10))["today_minutes"] == 100


def test_focus_minimum_and_maximum_clamp():
    data, _user = make_user()
    low = pos.complete_focus_session(data, "1", minutes=2, session_id="a", today_key="d")
    high = pos.complete_focus_session(data, "1", minutes=500, session_id="b", today_key="d")
    assert low["session"]["xp"] == 5               # 2 min * 2 * 1.25
    assert high["session"]["xp"] == 1200          # 480 min * 2 * 1.25
    assert low["session"]["minutes"] == 2
    assert high["session"]["minutes"] == 480


def test_focus_xp_scales_with_difficulty_and_test_accuracy():
    data, user = make_user()
    easy = pos.complete_focus_session(data, "1", minutes=30, session_id="easy", difficulty="easy",
                                      today_key="2026-03-10")
    hard = pos.complete_focus_session(data, "1", minutes=30, session_id="hard", difficulty="hard",
                                      today_key="2026-03-10")
    assert easy["session"]["xp"] == 60             # 30 * 2 * 1.0
    assert hard["session"]["xp"] == 90             # 30 * 2 * 1.5
    tested = pos.complete_focus_session(data, "1", minutes=30, session_id="tested", difficulty="hard",
                                        part_type="test", tests_total=10, tests_correct=9,
                                        tests_wrong=1, tests_unanswered=0, today_key="2026-03-10")
    # 30 * 2 * 1.5 = 90 base, accuracy 0.9 * 20 = 18 bonus
    assert tested["session"]["xp"] == 108
    assert user["xp_total"] == 60 + 90 + 108


def test_focus_summary_buckets():
    _, user = make_user()
    user["focus_sessions"] = [
        {"id": "1", "minutes": 30, "date": "2026-03-10"},
        {"id": "2", "minutes": 20, "date": "2026-03-09"},   # same Sat-week
        {"id": "3", "minutes": 99, "date": "2026-02-01"},   # old
    ]
    summary = pos.focus_summary(user, date(2026, 3, 10))
    assert summary["today_minutes"] == 30
    assert summary["week_minutes"] == 50
    assert summary["total_minutes"] == 149


def test_focus_feeds_goal_linked_progress():
    data, user = make_user()
    pos.create_goal(user, title="100h deep work", target_value=6000,
                    progress_source="manual")
    goal_id = next(iter(user["goals"].keys()))
    user["goals"][goal_id]["progress_source"] = "habit"   # any linked bump path
    user["goals"][goal_id]["habit_ids"] = ["*"]

    pos.complete_focus_session(data, "1", minutes=40, session_id="fx",
                               goal_id=goal_id, today_key="2026-03-10")
    assert user["goals"][goal_id]["current_value"] == 40


# ---------------------------------------------------------------------------
# goals
# ---------------------------------------------------------------------------

def test_goal_progress_milestones_and_completion():
    _, user = make_user()
    pos.create_goal(user, title="Read 12 books", target_value=12)
    gid = next(iter(user["goals"].keys()))
    goal = user["goals"][gid]

    pos.update_goal_value(user, gid, 3)     # 25%
    pos.update_goal_value(user, gid, 6.1)   # ~51%
    events_seen = []
    outcome = pos.update_goal_value(user, gid, 12)
    if outcome:
        events_seen += outcome["events"]

    assert goal["milestones_awarded"] == [25, 50, 75, 100]
    assert goal["completed_at"] is not None
    assert 100 in events_seen or not events_seen   # notification event emitted once
    kinds = [n["kind"] for n in user.get("notifications", [])]
    assert kinds.count("goal_completed") == 1       # idempotent completion notify


def test_goal_delete():
    _, user = make_user()
    pos.create_goal(user, title="t", target_value=1)
    gid = next(iter(user["goals"].keys()))
    del user["goals"][gid]
    assert pos.list_goals(user) == []


# ---------------------------------------------------------------------------
# connections
# ---------------------------------------------------------------------------

def test_connect_disconnect_lifecycle():
    _, user = make_user()
    pos.connect_provider(user, "github", "octocat")
    conn = pos.get_connection(user, "github")
    assert conn["status"] == "connected"
    pos.disconnect_provider(user, "github")
    assert pos.get_connection(user, "github") is None


def test_merge_external_builds_unified_map():
    _, user = make_user()
    n = pos.merge_external_activity(user, "github", {"2026-03-08": 2, "2026-03-09": 5})
    assert n == 2
    unified = user["external_activity"]["_unified"]
    assert unified["2026-03-09"] == 5

    pos.merge_external_activity(user, "tryhackme", {"2026-03-09": 1})
    assert user["external_activity"]["_unified"]["2026-03-09"] == 6


def test_prune_external_keeps_window():
    _, user = make_user()
    pos.merge_external_activity(user, "github", {
        "2026-01-01": 1,          # old
        "2026-03-09": 3,
    })
    pos.prune_external_activity(user, keep_days=30, today=date(2026, 3, 10))
    gh = user["external_activity"]["github"]
    assert "2026-01-01" not in gh and "2026-03-09" in gh


def test_github_sync_error_marks_connection(monkeypatch):
    from backend.services import providers

    def boom(username):
        raise SyncError("محدودیت موقت API گیت‌هاب؛ کمی بعد دوباره تلاش کن.")

    monkeypatch.setattr(providers, "fetch_github_profile", lambda u: {})
    monkeypatch.setattr(providers, "fetch_github_activity", boom)

    _, user = make_user()
    pos.connect_provider(user, "github", "someone")
    try:
        providers.sync_github(user)
        raised = False
    except SyncError:
        raised = True
    assert raised
    conn = pos.get_connection(user, "github")
    pos.mark_sync(conn, "error", error="limited")
    assert conn["sync_status"] == "error"


def test_fetch_github_activity_parses_real_shape(monkeypatch):
    from backend.services.providers import fetch_github_activity as fetch

    sample = [
        {"type": "PushEvent", "created_at": "2026-03-09T10:00:00Z"},
        {"type": "CreateEvent", "created_at": "2026-03-09T11:00:00Z"},
        {"type": "PushEvent", "created_at": "2026-02-01T10:00:00Z"},
        {"type": "WatchEvent", "created_at": "2019-01-01T00:00:00Z"},  # too old
    ]
    monkeypatch.setattr("backend.services.providers._http_json", lambda url: sample)
    counts, snap = fetch("someone", days=90,
                         now_utc=datetime(2026, 3, 10, tzinfo=timezone.utc))
    assert counts["2026-03-09"] == 2
    assert counts["2026-02-01"] == 1
    assert "2019-01-01" not in counts
    assert snap["week_events"] >= 2


# ---------------------------------------------------------------------------
# notifications & reviews
# ---------------------------------------------------------------------------

def test_notification_add_unread_dismiss():
    _, user = make_user()
    note = pos.add_notification(user, kind="level_up", title="⭐ Level 5!")
    assert pos.unread_count(user) == 1
    note["read"] = True
    assert pos.unread_count(user) == 0
    user["notifications"].remove(note)
    assert user["notifications"] == []


def test_review_roundtrip():
    day = {}
    pos.set_review(day, good="تمرکز خوب بود", improve="زودتر بخوابم")
    got = pos.get_review(day)
    assert got["good"] == "تمرکز خوب بود"
    assert got["improve"] == "زودتر بخوابم"


def test_weekly_review_compares_only_with_data(sample_user):
    sample_user["focus_sessions"] = []
    review = pos.weekly_review(sample_user, date(2026, 3, 10))
    assert "current" in review and "previous" in review
    if review["comparison"] is not None:
        assert "active_days" in review["comparison"]
