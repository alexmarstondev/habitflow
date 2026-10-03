"""Achievements unlock exactly once; API security gates behave."""
from __future__ import annotations

from backend.domain import achievements as ach
from backend.domain.xp import UserXPAccessor


def make_user() -> dict:
    return {"habits": [], "days": {}, "achievements": {}, "stats": {}, "xp_total": 0,
            "xp_events": [], "xp_by_date": {}, "xp_keys": []}


def ctx(**overrides) -> dict:
    base = {
        "level": 1, "best_habit_streak": 0, "checkin_streak_best": 0,
        "checkin_total": 0, "perfect_total": 0, "champion_wins": 0,
        "early_count": 0, "habits_completed_total": 0,
        "comeback": False, "night_owl_hit": False,
    }
    base.update(overrides)
    return base


def test_first_step_unlocks_once():
    user = make_user()
    assert ach.evaluate(user, ctx(habits_completed_total=1)) == ["first_step"]

    user["achievements"]["first_step"] = {"unlocked_at": "now"}
    assert ach.evaluate(user, ctx(habits_completed_total=5)) == []


def test_secret_achievements_hidden_until_unlocked():
    user = make_user()
    view = ach.public_view(user)
    night_owl = next(a for a in view if a["key"] == "night_owl")
    assert night_owl["title"] == "???"

    user["achievements"]["night_owl"] = {"unlocked_at": "now"}
    view = ach.public_view(user)
    night_owl = next(a for a in view if a["key"] == "night_owl")
    assert night_owl["title"] == "جغد شب"


def test_level_achievement_requires_real_level():
    user = make_user()
    assert ach.evaluate(user, ctx(level=4)) == []
    assert "level_5" in ach.evaluate(user, ctx(level=5))


def test_champion_dynasty_needs_five_wins():
    user = make_user()
    assert "champion" in ach.evaluate(user, ctx(champion_wins=1))
    user["achievements"]["champion"] = {"unlocked_at": "n"}
    # champion itself must NOT unlock twice; dynasty appears at 5 wins
    assert "champion" not in ach.evaluate(user, ctx(champion_wins=5))
    assert "champion_5" in ach.evaluate(user, ctx(champion_wins=5))


def test_predicate_crash_does_not_break_evaluation():
    def boom(_ctx):
        raise RuntimeError("boom")

    custom = {"key": "x", "title": "X", "emoji": "x", "description": "",
              "secret": False, "predicate": boom}
    saved = list(ach.ACHIEVEMENTS)
    ach.ACHIEVEMENTS.append(custom)
    try:
        user = make_user()
        assert ach.evaluate(user, ctx()) == []  # no crash
        assert not ach._safe(boom, {})
    finally:
        ach.ACHIEVEMENTS[:] = saved


def test_context_combines_stats_and_live_streaks(sample_user):
    from backend.domain.streaks import checkin_summary
    from datetime import date

    checkin = checkin_summary(sample_user["days"], date(2026, 3, 2))
    context = ach.build_context(
        total_xp=1200,
        user_stats={"champion_wins": 2},
        habit_best_streak=8,
        checkin=checkin,
        perfect={"total": 11, "best": 3, "current": 1},
        habits_completed_total=42,
    )
    user = make_user()
    unlocked = set(ach.evaluate(user, context))
    assert {"first_step", "on_fire", "perfectionist", "champion",
            "level_5"} <= unlocked
    # only 2 check-ins and best streak 2 → long-streak achievements stay locked
    assert "consistent" not in unlocked
    assert "checkin_7" not in unlocked


# ---------------------------------------------------------------------------
# API auth gates
# ---------------------------------------------------------------------------

def test_test_login_blocked_in_production(monkeypatch):
    from fastapi.testclient import TestClient
    from backend.api import app

    monkeypatch.delenv("DEBUG", raising=False)
    client = TestClient(app)
    response = client.post("/api/auth/test-login", json={"identifier": "hacker"})
    assert response.status_code == 403


def test_test_login_allowed_in_debug(monkeypatch, tmp_path):
    from fastapi.testclient import TestClient
    from backend import main as hf
    from backend.api import app

    monkeypatch.setenv("DEBUG", "true")
    client = TestClient(app)
    response = client.post("/api/auth/test-login", json={"identifier": "tester1"})
    assert response.status_code == 200
    assert response.json()["authenticated"] is True
    # session cookie issued
    assert any(c.name == "habitflow_session" for c in client.cookies.jar)


def test_protected_endpoint_rejects_anonymous():
    from fastapi.testclient import TestClient
    from backend.api import app

    client = TestClient(app)
    response = client.get("/api/habits")
    assert response.status_code in (401, 403)


def test_leaderboard_returns_top_three_and_bounded_current_window():
    from fastapi.testclient import TestClient
    from backend.api import SESSION_COOKIE, _create_browser_session, app
    from backend import main as habitflow

    users = habitflow.data.setdefault("users", {})
    for index in range(6):
        users[f"lb-{index}"] = {"display_name": f"User {index}", "xp_total": 100 - index * 10, "xp_events": [], "xp_by_date": {}}
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, _create_browser_session("lb-5"))
    body = client.get("/api/leaderboard?period=all&window=1").json()
    assert [row["rank"] for row in body["top3"]] == [1, 2, 3]
    assert body["current"]["user_id"] == "lb-5"
    assert "lb-5" in [row["user_id"] for row in body["window"]]
    # The full table is never serialized (Section 9.9 / Section 20).
    assert "leaderboard" not in body
    # window=1 → top 3 pinned plus at most one row above and below the user.
    current_rank = body["current"]["rank"]
    for row in body["window"]:
        assert row["rank"] <= 3 or abs(row["rank"] - current_rank) <= 1


def test_leaderboard_windows_around_a_mid_table_viewer_rank_15_of_26():
    """Section 0.8: a viewer at #15 of 26 must see their own neighbourhood.

    The earlier test only exercised a rank-6 viewer of 6, which cannot
    distinguish "window centred on me" from "just show the top 3".
    """
    from fastapi.testclient import TestClient
    from backend.api import SESSION_COOKIE, _create_browser_session, app
    from backend import main as habitflow

    users = habitflow.data.setdefault("users", {})
    created = [f"w26-{index}" for index in range(26)]
    # 1e6 scale keeps this seed clear of xp totals other tests leave behind.
    for index, uid in enumerate(created):
        users[uid] = {"display_name": f"W{index}", "xp_total": 1_000_000 - index * 1_000,
                      "xp_events": [], "xp_by_date": {}}
    try:
        client = TestClient(app)
        client.cookies.set(SESSION_COOKIE, _create_browser_session("w26-14"))
        body = client.get("/api/leaderboard?period=all&window=2").json()
        assert body["current"]["user_id"] == "w26-14"
        assert body["current"]["rank"] == 15
        ranks = {row["rank"] for row in body["window"]}
        assert {1, 2, 3} <= ranks          # podium stays pinned
        assert {13, 14, 15, 16, 17} <= ranks  # window centred on #15
        assert len(ranks) > 3              # more than the top 3 came back
        assert body["total_ranked"] >= 26
    finally:
        for uid in created:
            users.pop(uid, None)


def test_leaderboard_scope_narrows_to_group_members():
    from fastapi.testclient import TestClient
    from backend.api import SESSION_COOKIE, _create_browser_session, app
    from backend import main as habitflow

    users = habitflow.data.setdefault("users", {})
    created_users = ["scope-a", "scope-b", "scope-out"]
    users["scope-a"] = {"display_name": "A", "xp_total": 50, "xp_events": [], "xp_by_date": {}}
    users["scope-b"] = {"display_name": "B", "xp_total": 40, "xp_events": [], "xp_by_date": {}}
    users["scope-out"] = {"display_name": "Out", "xp_total": 999, "xp_events": [], "xp_by_date": {}}
    habitflow.data.setdefault("groups", {})["scope-group"] = {
        "title": "گروه", "members": {
            "scope-a": {"status": "active"}, "scope-b": {"status": "active"},
        },
    }
    try:
        client = TestClient(app)
        client.cookies.set(SESSION_COOKIE, _create_browser_session("scope-a"))
        scoped = client.get("/api/leaderboard?period=all&scope=friends").json()
        ids = {row["user_id"] for row in scoped["window"]} | {row["user_id"] for row in scoped["top3"]}
        assert "scope-out" not in ids
        assert "scope-b" in ids
        assert client.get("/api/leaderboard?scope=nope").status_code == 400
    finally:
        for uid in created_users:
            users.pop(uid, None)
        habitflow.data.get("groups", {}).pop("scope-group", None)


def test_leaderboard_never_pods_zero_score_rows():
    """Section 9.9 / "podium with no ranked rows".

    Zero-XP members stay ranked (the viewer can find themselves) but never
    occupy podium seats, an all-zero board returns no rows at all so the
    frontend renders its empty state, and a lone scorer yields a top3 shorter
    than three (which the frontend correctly shows as a plain list).
    """
    from fastapi.testclient import TestClient
    from backend.api import SESSION_COOKIE, _create_browser_session, app
    from backend import main as habitflow

    users = habitflow.data.setdefault("users", {})
    created = ["pod-a", "pod-b", "pod-c"]
    for uid in created:
        users[uid] = {"display_name": uid, "xp_total": 0, "xp_events": [], "xp_by_date": {}}
    habitflow.data.setdefault("groups", {})["pod-group"] = {
        "title": "گروه", "members": {uid: {"status": "active"} for uid in created},
    }
    try:
        client = TestClient(app)
        client.cookies.set(SESSION_COOKIE, _create_browser_session("pod-a"))
        # Scoped to the group so other tests' leftover users can't pollute it.
        empty = client.get("/api/leaderboard?period=all&scope=friends").json()
        assert empty["top3"] == []
        assert empty["window"] == []
        assert empty["total_ranked"] == 3

        users["pod-b"]["xp_total"] = 70
        users["pod-b"]["xp_events"] = [{"id": "e1", "amount": 70, "reason": "focus session", "at": "2026-10-02T12:00:00"}]
        users["pod-b"]["xp_by_date"] = {"2026-10-02": 70}
        lone = client.get("/api/leaderboard?period=all&scope=friends").json()
        assert [row["user_id"] for row in lone["top3"]] == ["pod-b"]
        ids = [row["user_id"] for row in lone["window"]]
        assert ids[0] == "pod-b", "the scorer keeps the pinned seat"
        # The zero-XP viewer keeps their own seat in the window, just unpinned.
        viewer_row = next(row for row in lone["window"] if row["user_id"] == "pod-a")
        assert viewer_row["rank"] == 2
        assert lone["total_ranked"] == 3
    finally:
        for uid in created:
            users.pop(uid, None)
        habitflow.data.get("groups", {}).pop("pod-group", None)


def test_persistence_status_hides_secrets():
    """The diagnostics endpoint must never leak tokens or paths with secrets."""
    from fastapi.testclient import TestClient
    from backend.api import app

    client = TestClient(app)
    body = client.get("/api/persistence/status").json()
    raw = str(body).lower()
    assert "token" not in raw and "bot" not in raw
