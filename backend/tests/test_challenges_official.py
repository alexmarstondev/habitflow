"""Section 9.10: official challenge catalogue — categories, progress, claims."""
from datetime import date, timedelta

from fastapi.testclient import TestClient

from backend import main as habitflow
from backend.api import SESSION_COOKIE, _create_browser_session, app
from backend.services import progression


def _week_day(today: date, offset: int) -> str:
    return (progression.week_start(today) + timedelta(days=offset)).isoformat()


def _done_user(today: date | None = None) -> dict:
    # Default to the app's effective day so callers that also hit the API
    # (which derives "today" from today_key()) stay inside the same week.
    today = today or date.today()
    user: dict = {
        "display_name": "کاربر چالش", "xp_total": 0, "xp_events": [], "xp_by_date": {},
        "xp_keys": [], "days": {}, "focus_sessions": [], "habits": [], "badges": [],
        "season_xp": {},
    }
    for i, (minutes, correct, wrong) in enumerate([(350, 20, 10), (250, 15, 5)]):
        user["focus_sessions"].append({
            "id": f"ch-s{i}", "status": "completed", "minutes": minutes,
            "date": _week_day(today, i), "tests_correct": correct, "tests_wrong": wrong,
        })
    # Out-of-window noise that must never count toward this week.
    user["focus_sessions"].append({
        "id": "ch-old", "status": "completed", "minutes": 9999,
        "date": (progression.week_start(today) - timedelta(days=1)).isoformat(),
        "tests_correct": 400, "tests_wrong": 100,
    })
    for offset in range(7):
        user["days"][_week_day(today, offset)] = {"nutrition": {"entries": [{"kcal": 100}]}}
    return user


def test_extra_challenges_track_real_week_progress():
    today = date.today()
    user = _done_user()
    items = {item["key"]: item for item in progression.extra_challenge_progress(user, today)}

    assert items["focus_10h"]["progress"] == 600 and items["focus_10h"]["done"] is True
    assert items["study_50_tests"]["progress"] == 50 and items["study_50_tests"]["done"] is True
    assert items["log_7_days"]["progress"] == 7 and items["log_7_days"]["done"] is True
    assert {item["category"] for item in items.values()} == {"focus", "study", "health"}
    # Section 9.10 naming rule: short, human titles — never AI quest-speak.
    for item in items.values():
        lowered = item["title"].lower()
        assert "champion" not in lowered and "quest" not in lowered


def test_extra_challenges_respect_incomplete_weeks():
    today = date.today()
    user = {
        "display_name": "کاربر ناتمام", "xp_total": 0, "xp_events": [], "xp_by_date": {},
        "xp_keys": [], "days": {}, "focus_sessions": [
            {"id": "only", "status": "completed", "minutes": 100, "date": _week_day(today, 0),
             "tests_correct": 4, "tests_wrong": 1},
        ],
    }
    items = {item["key"]: item for item in progression.extra_challenge_progress(user, today)}
    assert items["focus_10h"]["done"] is False and items["focus_10h"]["progress"] == 100
    assert items["study_50_tests"]["done"] is False
    assert items["log_7_days"]["done"] is False and items["log_7_days"]["progress"] == 0


def test_extra_challenge_claims_award_once_per_week():
    from backend.domain.xp import UserXPAccessor

    today = date.today()
    user = _done_user()
    data = {"users": {"900": user}, "groups": {}, "seasons": {}}

    first = progression.claim_extra_challenges(data, "900", today, save=lambda: None)
    second = progression.claim_extra_challenges(data, "900", today, save=lambda: None)

    assert {award["key"] for award in first} == {"focus_10h", "study_50_tests", "log_7_days"}
    assert second == []
    claimed = [e for e in user["xp_events"] if str(e.get("reason", "")).startswith("challenge:")]
    assert sum(int(e["amount"]) for e in claimed) == 150
    # The API's `claimed` flag reads the same ledger keys the award wrote.
    accessor = UserXPAccessor(user)
    for key in ("focus_10h", "study_50_tests", "log_7_days"):
        assert accessor.has_context(f"challenge:{key}:{progression.iso_week_key(today)}:900")


def test_weekly_category_taxonomy_matches_the_spec():
    assert set(progression.WEEKLY_CATEGORY.values()) <= {"consistency", "habits"}
    assert progression.WEEKLY_CATEGORY["perfect_three"] == "habits"
    assert progression.WEEKLY_CATEGORY["no_miss"] == "consistency"


def test_api_challenges_ships_computed_categories_and_group_avatars():
    # The API derives its day from today_key() (Tehran, with a day-boundary
    # rollback). Using date.today() here failed in the early morning when the
    # two disagreed by a day and the submitted record fell out of the window.
    today = date.fromisoformat(habitflow.today_key())
    users = habitflow.data.setdefault("users", {})
    uid = "ch-api-user"
    created = [uid, "ch-api-mate"]
    users[uid] = _done_user(today)
    users[uid]["days"][today.isoformat()] = {"submitted": True, "nutrition": {"entries": [{}]}}
    users["ch-api-mate"] = {"display_name": "هم‌گروهی", "xp_total": 0, "xp_events": [],
                            "xp_by_date": {}, "xp_keys": [], "days": {}, "habits": []}
    habitflow.data.setdefault("groups", {})["ch-api-group"] = {
        "title": "گروه چالش", "active": True, "deadline": "20:00",
        "members": {uid: {"status": "active"}, "ch-api-mate": {"status": "active"}},
    }
    try:
        client = TestClient(app)
        client.cookies.set(SESSION_COOKIE, _create_browser_session(uid))
        body = client.get("/api/challenges").json()
        official, groups = body["official"], body["groups"]

        categories = {c["category"] for c in official} | {c["category"] for c in groups}
        assert {"focus", "study", "health", "community"} <= categories

        by_id = {c["id"]: c for c in official}
        assert by_id["extra:focus_10h"]["target"] == 600
        assert by_id["extra:focus_10h"]["claimed"] is False
        assert by_id["extra:study_50_tests"]["unit"] == "تست"

        weekly = next(c for c in official if str(c["id"]).startswith("weekly:"))
        assert weekly["end_date"], "the weekly challenge must expose its deadline"
        assert weekly["unit"] == "روز"
        assert weekly["category"] in {"consistency", "habits"}
        assert weekly["participant_count"] >= 1

        group_card = next(c for c in groups if c["id"] == "ch-api-group")
        assert group_card["participant_avatars"]
        assert group_card["participant_avatars"][0]["name"]
        assert group_card["deadline"] == "20:00"
    finally:
        for user_id in created:
            users.pop(user_id, None)
        habitflow.data.get("groups", {}).pop("ch-api-group", None)
