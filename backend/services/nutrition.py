from __future__ import annotations

import base64
from datetime import date, datetime, timedelta
from typing import Any

from fastapi import HTTPException

from ..migrations import ensure_latest_user_shape

MEAL_NAMES = {
    "breakfast": "صبحانه",
    "lunch": "ناهار",
    "dinner": "شام",
    "snack": "میان‌وعده",
}

UNIT_GRAMS = {
    "g": 1,
    "kg": 1000,
    "tablespoon": 15,
    "teaspoon": 5,
    "cup": 240,
    "glass": 240,
    "plate": 250,
    "hand": 90,
    "piece": 50,
    "slice": 35,
    "bowl": 300,
}

FOODS: list[dict[str, Any]] = [
    {"id": "ghormeh-sabzi", "name": "قورمه سبزی", "category": "خورشت‌ها", "per_100g": (220, 7, 12, 15), "portions": [("g", "۱۰۰ گرم", 100), ("plate", "۱ بشقاب", 250), ("bowl", "۱ کاسه", 300)]},
    {"id": "ghimeh", "name": "قیمه", "category": "خورشت‌ها", "per_100g": (190, 9, 14, 11), "portions": [("g", "۱۰۰ گرم", 100), ("plate", "۱ بشقاب", 250)]},
    {"id": "fesenjan", "name": "فسنجان", "category": "خورشت‌ها", "per_100g": (310, 11, 13, 24), "portions": [("g", "۱۰۰ گرم", 100), ("bowl", "۱ کاسه", 250)]},
    {"id": "abgoosht", "name": "آبگوشت", "category": "خورشت‌ها", "per_100g": (230, 18, 9, 14), "portions": [("g", "۱۰۰ گرم", 100), ("bowl", "۱ کاسه", 350)]},
    {"id": "zeshak-polo", "name": "زرشک پلو", "category": "پلوها", "per_100g": (250, 8, 42, 7), "portions": [("g", "۱۰۰ گرم", 100), ("plate", "۱ بشقاب", 300)]},
    {"id": "adas-polo", "name": "عدس پلو", "category": "پلوها", "per_100g": (230, 9, 35, 7), "portions": [("g", "۱۰۰ گرم", 100), ("plate", "۱ بشقاب", 300)]},
    {"id": "lobia-polo", "name": "لوبیا پلو", "category": "پلوها", "per_100g": (240, 8, 36, 8), "portions": [("g", "۱۰۰ گرم", 100), ("plate", "۱ بشقاب", 300)]},
    {"id": "polo", "name": "برنج", "category": "برنج", "per_100g": (130, 2.7, 28, 0.3), "portions": [("g", "۱۰۰ گرم", 100), ("plate", "۱ بشقاب", 250)]},
    {"id": "kabab-kobide", "name": "کباب کوبیده", "category": "کباب", "per_100g": (320, 20, 5, 25), "portions": [("g", "۱۰۰ گرم", 100), ("piece", "۱ عدد", 120)]},
    {"id": "joojeh", "name": "جوجه کباب", "category": "کباب", "per_100g": (250, 27, 3, 15), "portions": [("g", "۱۰۰ گرم", 100), ("piece", "۱ تکه", 130)]},
    {"id": "mirza-qasemi", "name": "میرزا قاسمی", "category": "غذاهای خانگی", "per_100g": (210, 8, 13, 14), "portions": [("g", "۱۰۰ گرم", 100), ("piece", "۱ عدد", 100)]},
    {"id": "kashk-bademjan", "name": "کشک بادمجان", "category": "غذاهای خانگی", "per_100g": (170, 6, 14, 10), "portions": [("g", "۱۰۰ گرم", 100), ("plate", "۱ بشقاب", 250)]},
    {"id": "omelette", "name": "املت", "category": "صبحانه", "per_100g": (155, 11, 2, 12), "portions": [("g", "۱۰۰ گرم", 100), ("piece", "۱ عدد", 120)]},
    {"id": "nimehro", "name": "نیمرو", "category": "صبحانه", "per_100g": (180, 13, 1, 14), "portions": [("g", "۱۰۰ گرم", 100), ("piece", "۱ عدد", 110)]},
    {"id": "nan-sangak", "name": "نان سنگک", "category": "نان", "per_100g": (260, 9, 52, 2), "portions": [("g", "۱۰۰ گرم", 100), ("hand", "۱ کف دست", 70), ("piece", "۱ کف کوچک", 45)]},
    {"id": "nan-barbari", "name": "نان بربری", "category": "نان", "per_100g": (285, 9, 57, 2), "portions": [("g", "۱۰۰ گرم", 100), ("piece", "۱ کف بزرگ", 100)]},
    {"id": "nan-lavash", "name": "نان لواش", "category": "نان", "per_100g": (275, 8, 55, 3), "portions": [("g", "۱۰۰ گرم", 100), ("piece", "۱ عدد", 70)]},
    {"id": "mast", "name": "ماست", "category": "لبنیات", "per_100g": (60, 3.5, 4, 3.5), "portions": [("g", "۱۰۰ گرم", 100), ("bowl", "۱ کاسه", 200), ("tablespoon", "۱ قاشق", 25)]},
    {"id": "doogh", "name": "دوغ", "category": "نوشیدنی", "per_100g": (45, 1.5, 4, 2.5), "portions": [("glass", "۱ لیوان", 240), ("g", "۱۰۰ گرم", 100)]},
    {"id": "tea", "name": "چای", "category": "نوشیدنی", "per_100g": (2, 0, 0.3, 0), "portions": [("cup", "۱ فنجان", 220), ("glass", "۱ لیوان", 240)]},
    {"id": "apple", "name": "سیب", "category": "میوه", "per_100g": (52, 0.3, 14, 0.2), "portions": [("g", "۱۰۰ گرم", 100), ("piece", "۱ عدد", 180)]},
    {"id": "banana", "name": "موز", "category": "میوه", "per_100g": (89, 1.1, 23, 0.3), "portions": [("g", "۱۰۰ گرم", 100), ("piece", "۱ عدد", 120)]},
    {"id": "tomato", "name": "گوجه‌فرنگی", "category": "سبزیجات", "per_100g": (18, 0.9, 3.9, 0.2), "portions": [("g", "۱۰۰ گرم", 100), ("piece", "۱ عدد", 120)]},
    {"id": "cucumber", "name": "خیار", "category": "سبزیجات", "per_100g": (15, 0.7, 3.6, 0.1), "portions": [("g", "۱۰۰ گرم", 100), ("piece", "۱ عدد", 150)]},
    {"id": "pizza", "name": "پیتزا", "category": "فست‌فود", "per_100g": (266, 11, 33, 10), "portions": [("g", "۱۰۰ گرم", 100), ("piece", "۱ تکه", 110)]},
    {"id": "hamburger", "name": "همبرگر", "category": "فست‌فود", "per_100g": (250, 14, 18, 13), "portions": [("g", "۱۰۰ گرم", 100), ("piece", "۱ عدد", 180)]},
    {"id": "cake", "name": "کیک", "category": "شیرینی", "per_100g": (350, 5, 48, 16), "portions": [("piece", "۱ تکه", 80), ("g", "۱۰۰ گرم", 100)]},
    {"id": "donut", "name": "دونات", "category": "شیرینی", "per_100g": (420, 6, 55, 22), "portions": [("piece", "۱ عدد", 60), ("g", "۱۰۰ گرم", 100)]},
    {"id": "ice-cream", "name": "بستنی", "category": "دسر", "per_100g": (207, 3.5, 24, 11), "portions": [("g", "۱۰۰ گرم", 100), ("bowl", "۱ کاسه", 120)]},
    {"id": "salad", "name": "سالاد", "category": "غذاهای خانگی", "per_100g": (55, 2, 5, 3), "portions": [("bowl", "۱ کاسه", 250), ("plate", "۱ بشقاب", 180)]},
]


def normalize_query(value: str) -> str:
    return value.strip().lower().replace("ي", "ی").replace("ك", "ک").replace("\u200c", " ")


def ensure_nutrition(user: dict[str, Any]) -> dict[str, Any]:
    ensure_latest_user_shape(user)
    return user["nutrition"]


def _food_by_id(user: dict[str, Any], food_id: str) -> dict[str, Any] | None:
    foods = [*FOODS, *[food for food in ensure_nutrition(user).get("custom_foods", []) if isinstance(food, dict)]]
    return next((food for food in foods if food.get("id") == food_id), None)


def _portion(food: dict[str, Any], unit: str) -> tuple[str, float]:
    for portion_unit, label, grams in food["portions"]:
        if portion_unit == unit:
            return label, float(grams)
    if unit in UNIT_GRAMS:
        return unit, float(UNIT_GRAMS[unit])
    raise HTTPException(status_code=422, detail="واحد اندازه‌گیری معتبر نیست.")


def food_result(food: dict[str, Any], quantity: float = 1, unit: str | None = None) -> dict[str, Any]:
    selected_unit = unit or food["portions"][0][0]
    label, grams = _portion(food, selected_unit)
    scale = grams * quantity / 100
    calories, protein, carbs, fat = food["per_100g"]
    return {
        "id": food["id"],
        "name": food["name"],
        "category": food["category"],
        "unit": selected_unit,
        "portion": label,
        "quantity": quantity,
        "grams": round(grams * quantity, 1),
        "calories": round(calories * scale, 1),
        "protein": round(protein * scale, 1),
        "carbs": round(carbs * scale, 1),
        "fat": round(fat * scale, 1),
        "portions": [{"unit": u, "label": l, "grams": g} for u, l, g in food["portions"]],
    }


def search_foods(query: str = "", limit: int = 12, custom_foods: list[dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    needle = normalize_query(query)
    rows = [*FOODS, *[food for food in (custom_foods or []) if isinstance(food, dict)]]
    if needle:
        rows = [food for food in rows if needle in normalize_query(str(food.get("name", ""))) or needle in normalize_query(str(food.get("category", "")))]
    return [food_result(food) for food in rows[: max(1, min(limit, 50))]]


def create_custom_food(user: dict[str, Any], *, name: str, category: str, calories: float, protein: float, carbs: float, fat: float) -> dict[str, Any]:
    nutrition = ensure_nutrition(user)
    clean_name = name.strip()[:80]
    if not clean_name:
        raise HTTPException(status_code=422, detail="نام غذا الزامی است.")
    stamp = datetime.now().timestamp()
    food = {
        "id": f"custom-{base64.urlsafe_b64encode(f'{clean_name}:{stamp}'.encode()).decode().rstrip('=')[:16]}",
        "name": clean_name,
        "category": category.strip()[:40] or "غذای سفارشی",
        "per_100g": (max(0, round(float(calories), 1)), max(0, round(float(protein), 1)), max(0, round(float(carbs), 1)), max(0, round(float(fat), 1))),
        "portions": [("g", "۱۰۰ گرم", 100), ("piece", "۱ واحد", 100)],
    }
    nutrition.setdefault("custom_foods", []).append(food)
    return food_result(food)


def add_entry(user: dict[str, Any], *, food_id: str, meal: str, quantity: float, unit: str, day: str | None = None, now_iso: str | None = None) -> dict[str, Any]:
    if meal not in MEAL_NAMES:
        raise HTTPException(status_code=422, detail="وعده معتبر نیست.")
    if quantity <= 0 or quantity > 50:
        raise HTTPException(status_code=422, detail="مقدار باید بین ۰٫۱ تا ۵۰ باشد.")
    food = _food_by_id(user, food_id)
    if food is None:
        raise HTTPException(status_code=404, detail="غذا پیدا نشد.")
    result = food_result(food, quantity, unit)
    nutrition = ensure_nutrition(user)
    entry = {
        "id": base64.urlsafe_b64encode(f"{food_id}:{datetime.now().timestamp()}".encode()).decode().rstrip("=")[:18],
        "date": day or date.today().isoformat(),
        "meal": meal,
        "food_id": food_id,
        "food_name": food["name"],
        "quantity": quantity,
        "unit": unit,
        "grams": result["grams"],
        "calories": result["calories"],
        "protein": result["protein"],
        "carbs": result["carbs"],
        "fat": result["fat"],
        "at": now_iso or datetime.now().isoformat(),
    }
    nutrition["entries"].append(entry)
    nutrition["recent"] = [food_id, *[item for item in nutrition["recent"] if item != food_id]][:12]
    return entry


def update_entry(user: dict[str, Any], entry_id: str, *, quantity: float, unit: str) -> dict[str, Any] | None:
    nutrition = ensure_nutrition(user)
    entry = next((item for item in nutrition["entries"] if item.get("id") == entry_id), None)
    if entry is None:
        return None
    food = _food_by_id(user, str(entry.get("food_id", "")))
    if food is None:
        return None
    result = food_result(food, quantity, unit)
    entry.update({key: result[key] for key in ("quantity", "unit", "grams", "calories", "protein", "carbs", "fat")})
    return entry


def delete_entry(user: dict[str, Any], entry_id: str) -> bool:
    nutrition = ensure_nutrition(user)
    before = len(nutrition["entries"])
    nutrition["entries"] = [item for item in nutrition["entries"] if item.get("id") != entry_id]
    return len(nutrition["entries"]) != before


def day_payload(user: dict[str, Any], day: str | None = None) -> dict[str, Any]:
    nutrition = ensure_nutrition(user)
    day = day or date.today().isoformat()
    entries = [entry for entry in nutrition["entries"] if entry.get("date") == day]
    totals = {key: round(sum(float(entry.get(key, 0)) for entry in entries), 1) for key in ("calories", "protein", "carbs", "fat")}
    meals = {}
    for meal, label in MEAL_NAMES.items():
        rows = [entry for entry in entries if entry.get("meal") == meal]
        meals[meal] = {
            "label": label,
            "calories": round(sum(float(entry.get("calories", 0)) for entry in rows), 1),
            "entries": rows,
        }
    return {
        "date": day,
        "targets": nutrition["targets"],
        "totals": totals,
        "remaining": {key: round(float(nutrition["targets"].get(key, 0)) - value, 1) for key, value in totals.items()},
        "meals": meals,
        "favorites": nutrition.get("favorites", []),
        "recent": nutrition.get("recent", []),
    }


def toggle_favorite(user: dict[str, Any], food_id: str, value: bool | None = None) -> bool:
    nutrition = ensure_nutrition(user)
    favorites = nutrition.setdefault("favorites", [])
    if value is None:
        value = food_id not in favorites
    if value and food_id not in favorites:
        favorites.append(food_id)
    elif not value:
        favorites = [item for item in favorites if item != food_id]
        nutrition["favorites"] = favorites
    return bool(value)


def update_targets(user: dict[str, Any], targets: dict[str, float]) -> dict[str, float]:
    nutrition = ensure_nutrition(user)
    clean = {
        "calories": max(800, min(6000, round(float(targets.get("calories", 2000)), 1))),
        "protein": max(0, min(600, round(float(targets.get("protein", 120)), 1))),
        "carbs": max(0, min(1000, round(float(targets.get("carbs", 250)), 1))),
        "fat": max(0, min(300, round(float(targets.get("fat", 65)), 1))),
    }
    nutrition["targets"] = clean
    return clean
