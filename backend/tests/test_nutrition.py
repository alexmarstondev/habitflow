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


def test_custom_food_is_searchable_and_can_be_logged():
    user = {"nutrition": {"version": 1, "targets": {"calories": 2000, "protein": 120, "carbs": 250, "fat": 65}, "entries": [], "favorites": [], "recent": []}}
    food = nutrition.create_custom_food(user, name="آش خانگی", category="خانه", calories=180, protein=8, carbs=25, fat=4)
    assert nutrition.search_foods("آش خانگی", custom_foods=user["nutrition"]["custom_foods"])[0]["id"] == food["id"]
    entry = nutrition.add_entry(user, food_id=food["id"], meal="dinner", quantity=1, unit="g", day="2026-03-02")
    assert entry["food_name"] == "آش خانگی"
    assert entry["calories"] == 180


def test_invalid_test_totals_are_not_created_in_nutrition():
    user = {"nutrition": {"version": 1, "targets": {"calories": 2000, "protein": 120, "carbs": 250, "fat": 65}, "entries": [], "favorites": [], "recent": []}}
    entry = nutrition.add_entry(user, food_id="tea", meal="snack", quantity=1, unit="cup", day="2026-03-02")
    assert entry["calories"] >= 0


def test_seed_catalog_ships_100_plus_foods_covering_every_category():
    """Section 9.7.4: extend the seed to 100+ items covering every FoodCategory."""
    required_categories = {
        "خورشت‌ها", "پلوها", "برنج", "کباب", "صبحانه", "نان", "لبنیات",
        "میوه", "سبزیجات", "نوشیدنی", "شیرینی", "دسر", "فست‌فود",
        "غذاهای خانگی", "تنقلات",
    }
    categories = {food["category"] for food in nutrition.FOODS}
    assert len(nutrition.FOODS) >= 100, f"expected 100+ seeded foods, found {len(nutrition.FOODS)}"
    missing = required_categories - categories
    assert not missing, f"missing seed categories: {sorted(missing)}"
