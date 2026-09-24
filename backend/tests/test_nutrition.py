from backend.services import nutrition


def test_food_search_and_portion_conversion():
    foods = nutrition.search_foods("برنج")
    assert foods[0]["name"] == "برنج"
    assert foods[0]["calories"] == 130
    plate = next(item for item in foods[0]["portions"] if item["unit"] == "plate")
    assert plate["grams"] == 250


def test_day_payload_does_not_create_nan_or_infinity():
    user = {"nutrition": {"version": 1, "targets": {"calories": 2000, "protein": 120, "carbs": 250, "fat": 65}, "entries": [], "favorites": [], "recent": []}}
    nutrition.add_entry(user, food_id="polo", meal="lunch", quantity=1, unit="plate", day="2026-03-02")
    payload = nutrition.day_payload(user, "2026-03-02")
    assert payload["totals"]["calories"] == 325
    assert payload["meals"]["lunch"]["calories"] == 325
    assert all(isinstance(value, (int, float)) for value in payload["totals"].values())


def test_invalid_test_totals_are_not_created_in_nutrition():
    user = {"nutrition": {"version": 1, "targets": {"calories": 2000, "protein": 120, "carbs": 250, "fat": 65}, "entries": [], "favorites": [], "recent": []}}
    entry = nutrition.add_entry(user, food_id="tea", meal="snack", quantity=1, unit="cup", day="2026-03-02")
    assert entry["calories"] >= 0
