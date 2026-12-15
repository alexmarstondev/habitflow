"""Calorie tracker: seeded catalog, portion integrity, profile/BMR, ranges."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from backend.api import SESSION_COOKIE, _create_browser_session, app
import backend.api as api
from backend.services import nutrition


def _client(uid: str) -> TestClient:
    api.habitflow.data.setdefault("users", {}).setdefault(uid, {
        "display_name": "Nutrition Tester", "habits": [], "days": {}, "focus_sessions": [],
    })
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, _create_browser_session(uid))
    return client


def test_food_catalog_is_seeded_data_not_a_component_list():
    assert len(nutrition.FOODS) >= 30
    assert all(food["portions"] for food in nutrition.FOODS)
    # Idempotent: loading the seed twice yields the same rows.
    assert nutrition.seeded_foods() == nutrition.seeded_foods()


def test_unknown_portion_unit_is_rejected_not_silently_converted():
    food = nutrition.FOODS[0]
    with pytest.raises(Exception) as error:
        nutrition.food_result(food, 1, "hand")   # not defined for this food
    assert getattr(error.value, "status_code", None) == 400


def test_search_orders_favorites_then_recent_then_alphabetical():
    rows = nutrition.search_foods("", 50, [], ["doogh"], ["apple"])
    assert [row["id"] for row in rows[:2]] == ["doogh", "apple"]   # favorite, then recent
    rest = [row["name"] for row in rows[2:]]
    assert rest == sorted(rest)                                     # then alphabetical by name


def test_custom_food_calories_are_bounded():
    user = {"nutrition": {"entries": [], "targets": {}, "favorites": [], "recent": [], "custom_foods": []}}
    food = nutrition.create_custom_food(user, name="تست", category="", calories=5000, protein=1, carbs=1, fat=1)
    assert food["calories"] == nutrition.MAX_CALORIES_PER_100G
    with pytest.raises(Exception) as error:
        nutrition.create_custom_food(user, name="صفر", category="", calories=0, protein=1, carbs=1, fat=1)
    assert getattr(error.value, "status_code", None) == 422


def test_entry_snapshots_macros_at_log_time():
    user = {"nutrition": {"entries": [], "targets": {}, "favorites": [], "recent": [], "custom_foods": []}}
    entry = nutrition.add_entry(user, food_id="polo", meal="lunch", quantity=2, unit="plate", day="2026-03-10")
    assert entry["calories"] > 0 and entry["grams"] == 500
    original = entry["calories"]
    food = next(row for row in nutrition.FOODS if row["id"] == "polo")
    food["per_100g"] = (999, 0, 0, 0)          # simulate a later catalog correction
    assert nutrition.day_payload(user, "2026-03-10")["totals"]["calories"] == original


def test_quantity_bounds_are_enforced():
    user = {"nutrition": {"entries": [], "targets": {}, "favorites": [], "recent": [], "custom_foods": []}}
    for bad in (0, -1, 51):
        with pytest.raises(Exception):
            nutrition.add_entry(user, food_id="polo", meal="lunch", quantity=bad, unit="plate")


def test_mifflin_st_jeor_target_and_profile_persistence():
    client = _client("nutrition-profile-user")
    assert client.get("/api/nutrition/profile").json()["profile"] is None
    saved = client.put("/api/nutrition/profile", json={
        "weight_kg": 80, "height_cm": 180, "age": 30, "sex": "male",
        "activity_level": "moderate", "goal": "lose",
    })
    assert saved.status_code == 200, saved.text
    expected = nutrition.calculate_target_calories(80, 180, 30, "male", "moderate", "lose")
    assert saved.json()["profile"]["target_calories"] == expected
    assert expected >= nutrition.MIN_TARGET_CALORIES
    # Reload from the JSON store: the profile survives a "restart".
    stored = api.habitflow.load_data()["users"]["nutrition-profile-user"]["nutrition"]["profile"]
    assert stored["weight_kg"] == 80 and stored["target_calories"] == expected
    assert client.get("/api/nutrition/profile").json()["profile"]["goal"] == "lose"
    # The day payload exposes the profile so the UI can show the derived target.
    assert client.get("/api/nutrition/day").json()["profile"]["target_calories"] == expected


def test_weight_log_updates_profile_and_target():
    client = _client("nutrition-weight-user")
    client.put("/api/nutrition/profile", json={
        "weight_kg": 80, "height_cm": 180, "age": 30, "sex": "male",
        "activity_level": "moderate", "goal": "maintain",
    })
    response = client.post("/api/nutrition/weight", json={"weight_kg": 78.5, "date": "2026-03-10"})
    assert response.status_code == 200, response.text
    day = client.get("/api/nutrition/day").json()
    assert day["weight_log"][-1]["weight_kg"] == 78.5
    assert day["profile"]["weight_kg"] == 78.5
    assert client.post("/api/nutrition/weight", json={"weight_kg": 900}).status_code == 422


def test_nutrition_summary_aggregates_real_days():
    client = _client("nutrition-summary-user")
    client.put("/api/nutrition/profile", json={
        "weight_kg": 70, "height_cm": 175, "age": 30, "sex": "female",
        "activity_level": "light", "goal": "maintain",
    })
    target = api.habitflow.data["users"]["nutrition-summary-user"]["nutrition"]["targets"]["calories"]
    user = api.habitflow.get_user("nutrition-summary-user")
    for day, portion in (("2026-03-09", 1), ("2026-03-10", 1)):
        nutrition.add_entry(user, food_id="polo", meal="lunch", quantity=portion, unit="plate", day=day)
    summary = client.get("/api/nutrition/summary?from=2026-03-01&to=2026-03-10").json()
    assert summary["logged_days"] == 2
    assert summary["avg_calories"] > 0
    assert 0 <= summary["adherence_pct"] <= 100
    assert summary["days"][0]["date"] == "2026-03-09"
    assert target > 0


def test_unknown_portion_unit_returns_400_from_the_api():
    client = _client("nutrition-portion-user")
    response = client.post("/api/nutrition/entries", json={
        "food_id": "polo", "meal": "lunch", "quantity": 1, "unit": "hand",
    })
    assert response.status_code == 400, response.text


def test_water_log_accumulates_per_day_corrects_and_bounds_input():
    client = _client("water-user")
    assert client.get("/api/nutrition/day").json()["water_ml"] == 0
    for _ in range(3):
        assert client.post("/api/nutrition/water", json={"ml": 250}).status_code == 200
    assert client.get("/api/nutrition/day").json()["water_ml"] == 750
    # A correction floors the day at zero instead of going negative.
    assert client.post("/api/nutrition/water", json={"ml": -2000}).status_code == 200
    assert client.get("/api/nutrition/day").json()["water_ml"] == 0
    # Out-of-range amounts are rejected, not silently clamped.
    assert client.post("/api/nutrition/water", json={"ml": 5000}).status_code == 422
    assert client.post("/api/nutrition/water", json={"ml": -5000}).status_code == 422
