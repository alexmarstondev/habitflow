from __future__ import annotations

import base64
import json
import math
from datetime import date, datetime
from functools import lru_cache
import os
from pathlib import Path
from typing import Any, Callable

import httpx
from fastapi import HTTPException

from ..migrations import ensure_latest_user_shape

MEAL_NAMES = {
    "breakfast": "صبحانه",
    "lunch": "ناهار",
    "dinner": "شام",
    "snack": "میان‌وعده",
}

# The food database is a seeded catalog (data/foods_seed.json), not a list
# embedded in a component or a service literal (Section 9.7.4).
SEED_PATH = Path(__file__).resolve().parent.parent / "data" / "foods_seed.json"

MAX_CALORIES_PER_100G = 900
MAX_QUANTITY = 50
MIN_TARGET_CALORIES = 1200

ACTIVITY_MULTIPLIERS = {
    "sedentary": 1.2,
    "light": 1.375,
    "moderate": 1.55,
    "active": 1.725,
    "very_active": 1.9,
}
GOAL_ADJUSTMENT = {"lose": -500, "maintain": 0, "gain": 300}


@lru_cache(maxsize=1)
def _load_seed() -> tuple[dict[str, Any], ...]:
    """Load the seeded catalog once; malformed rows are skipped, not fatal."""
    try:
        raw = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ()
    rows: list[dict[str, Any]] = []
    for row in raw.get("foods", []):
        try:
            rows.append({
                "id": str(row["id"]),
                "name": str(row["name"]),
                "category": str(row["category"]),
                "per_100g": tuple(float(value) for value in row["per_100g"]),
                "portions": [(str(unit), str(label), float(grams)) for unit, label, grams in row["portions"]],
            })
        except (KeyError, TypeError, ValueError):
            continue
    return tuple(rows)


def seeded_foods() -> tuple[dict[str, Any], ...]:
    return _load_seed()


# Kept as a module-level name for existing importers; it is an immutable snapshot.
FOODS = _load_seed()


def normalize_query(value: str) -> str:
    return value.strip().lower().replace("ي", "ی").replace("ك", "ک").replace("‌", " ")


def ensure_nutrition(user: dict[str, Any]) -> dict[str, Any]:
    ensure_latest_user_shape(user)
    nutrition = user["nutrition"]
    # Per-day water counters (ml). Created on first read so existing JSON
    # stores pick the feature up with no migration.
    if not isinstance(nutrition.get("water"), dict):
        nutrition["water"] = {}
    return nutrition


def _food_by_id(user: dict[str, Any], food_id: str) -> dict[str, Any] | None:
    foods = [*FOODS, *[food for food in ensure_nutrition(user).get("custom_foods", []) if isinstance(food, dict)]]
    return next((food for food in foods if food.get("id") == food_id), None)


def _portion(food: dict[str, Any], unit: str) -> tuple[str, float]:
    """Resolve a portion unit for this food.

    Section 17: a unit with no matching portion row is an error, never a silent
    fallback to a generic gram weight.
    """
    for portion_unit, label, grams in food["portions"]:
        if portion_unit == unit:
            return label, float(grams)
    raise HTTPException(status_code=400, detail=f"واحد «{unit}» برای این غذا تعریف نشده است.")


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
        **({"barcode": food["barcode"]} if food.get("barcode") else {}),
    }


def search_foods(
    query: str = "",
    limit: int = 12,
    custom_foods: list[dict[str, Any]] | None = None,
    favorites: list[str] | None = None,
    recent: list[str] | None = None,
) -> list[dict[str, Any]]:
    """Search ordered favorites -> recent -> alphabetical (Section 9.7.4)."""
    needle = normalize_query(query)
    rows = [*FOODS, *[food for food in (custom_foods or []) if isinstance(food, dict)]]
    if needle:
        rows = [
            food for food in rows
            if needle in normalize_query(str(food.get("name", ""))) or needle in normalize_query(str(food.get("category", "")))
        ]
    favorite_ids = set(favorites or [])
    recent_ids = set(recent or [])

    def sort_key(food: dict[str, Any]) -> tuple[int, int, str]:
        food_id = str(food.get("id"))
        return (0 if food_id in favorite_ids else 1, 0 if food_id in recent_ids else 1, str(food.get("name", "")))

    return [food_result(food) for food in sorted(rows, key=sort_key)[: max(1, min(limit, 50))]]


# ---------------------------------------------------------------------------
# Barcode lookup — Open Food Facts proxy (docs/NUTRITION_RESEARCH.md #4)
# ---------------------------------------------------------------------------
# OFF is keyless and free for reads, requires a descriptive User-Agent and
# allows 15 product reads/min/IP (never search-as-you-type). Its data is ODbL
# and attributed in Settings → درباره. Iran coverage is thin (~642 products),
# so every miss degrades to manual entry instead of guessing numbers.
OFF_PRODUCT_URL = os.getenv("OFF_API_URL", "https://world.openfoodfacts.org/api/v3/product").rstrip("/")
OFF_USER_AGENT = "Zentra/0.1.0-alpha.2 (https://github.com/alexmarstondev/habitflow)"
OFF_FIELDS = "code,product_name,product_name_fa,product_name_en,generic_name,brands,quantity,nutriments"
OFF_TIMEOUT_SECONDS = 8.0
OFF_SOURCE = "Open Food Facts"
BARCODE_LENGTHS = {8, 12, 13, 14}   # EAN-8, UPC-A, EAN-13, GTIN-14


def normalize_barcode(raw: str) -> str:
    """Strip spaces/hyphens; accept only 8/12/13/14 ASCII digits (GS1 lengths)."""
    cleaned = "".join(ch for ch in str(raw or "") if ch not in " \t-")
    if len(cleaned) > 14 or not cleaned.isascii() or not cleaned.isdigit() or len(cleaned) not in BARCODE_LENGTHS:
        raise HTTPException(status_code=422, detail="بارکد باید ۸ تا ۱۴ رقم باشد.")
    return cleaned


def _finite_number(value: Any) -> float | None:
    if isinstance(value, bool) or value is None:
        return None
    try:
        if isinstance(value, str):
            value = value.strip().replace(",", ".")
            if not value:
                return None
        number = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(number) or number < 0:
        return None
    return number


def _clean_text(value: Any, limit: int) -> str:
    if not isinstance(value, str):
        return ""
    return " ".join(value.split())[:limit].strip()


def _off_http_get(barcode: str) -> tuple[int, Any]:
    with httpx.Client(timeout=OFF_TIMEOUT_SECONDS) as client:
        response = client.get(
            f"{OFF_PRODUCT_URL}/{barcode}",
            params={"fields": OFF_FIELDS},
            headers={"User-Agent": OFF_USER_AGENT, "Accept": "application/json"},
        )
    try:
        body = response.json()
    except ValueError:
        body = None
    return response.status_code, body


def _fetch_off_product(barcode: str, fetch: Callable[[str], tuple[int, Any]] | None = None) -> tuple[int, Any]:
    """One off-box read; any transport failure becomes "no answer"."""
    try:
        return (fetch or _off_http_get)(barcode)
    except Exception:   # noqa: BLE001 — proxy: upstream failures must degrade, not 500
        return 0, None


def barcode_per_100g(product: dict[str, Any]) -> dict[str, float] | None:
    """Per-100 g energy/macros from an OFF product; None when energy is absent.

    OFF stores values as strings or numbers, sometimes with a comma decimal,
    and kJ-only energy on some products. Missing macros count as 0 g — the same
    convention nutrition labels use — but missing energy never invents a value.
    """
    nutriments = product.get("nutriments")
    if not isinstance(nutriments, dict):
        return None
    calories = _finite_number(nutriments.get("energy-kcal_100g"))
    if calories is None:
        kilojoules = _finite_number(nutriments.get("energy_100g"))
        if kilojoules is None:
            return None
        calories = kilojoules / 4.184
    calories = round(min(float(MAX_CALORIES_PER_100G), calories), 1)
    if calories <= 0:
        return None
    protein = _finite_number(nutriments.get("proteins_100g"))
    if protein is None:
        protein = _finite_number(nutriments.get("protein_100g"))
    return {
        "calories": calories,
        "protein": round(min(100.0, protein or 0.0), 1),
        "carbs": round(min(100.0, _finite_number(nutriments.get("carbohydrates_100g")) or 0.0), 1),
        "fat": round(min(100.0, _finite_number(nutriments.get("fat_100g")) or 0.0), 1),
    }


def lookup_barcode(raw: str, *, fetch: Callable[[str], tuple[int, Any]] | None = None) -> dict[str, Any]:
    """Proxy one Open Food Facts product read for a barcode.

    Never raises for upstream problems: callers get ``found: False`` with an
    honest ``reason`` (``not_found`` / ``no_nutrition`` / ``unavailable``) so the
    UI can fall back to manual entry. ``name``/``brand``/``quantity`` are filled
    whenever OFF knows the product (useful to prefill quick-add on no_nutrition).
    """
    barcode = normalize_barcode(raw)
    result: dict[str, Any] = {
        "barcode": barcode, "found": False, "reason": "", "name": "", "brand": "",
        "quantity": "", "per_100g": None, "source": OFF_SOURCE,
    }
    status_code, body = _fetch_off_product(barcode, fetch)
    if status_code == 404:
        return {**result, "reason": "not_found"}
    if status_code != 200 or not isinstance(body, dict):
        return {**result, "reason": "unavailable"}
    product = body.get("product")
    if not isinstance(product, dict):
        return {**result, "reason": "not_found" if body.get("status") == "failure" else "unavailable"}
    name = (
        _clean_text(product.get("product_name"), 80)
        or _clean_text(product.get("product_name_fa"), 80)
        or _clean_text(product.get("product_name_en"), 80)
        or _clean_text(product.get("generic_name"), 80)
        or f"محصول {barcode}"
    )
    brand = _clean_text(str(product.get("brands") or "").split(",")[0], 40)
    quantity = _clean_text(product.get("quantity"), 40)
    per_100g = barcode_per_100g(product)
    if per_100g is None:
        return {**result, "reason": "no_nutrition", "name": name, "brand": brand, "quantity": quantity}
    return {
        **result, "found": True, "reason": "", "name": name, "brand": brand,
        "quantity": quantity, "per_100g": per_100g,
    }


def create_custom_food(user: dict[str, Any], *, name: str, category: str, calories: float, protein: float, carbs: float, fat: float, barcode: str = "") -> dict[str, Any]:
    nutrition = ensure_nutrition(user)
    clean_name = name.strip()[:80]
    if not clean_name:
        raise HTTPException(status_code=422, detail="نام غذا الزامی است.")
    bounded_calories = max(0, min(MAX_CALORIES_PER_100G, round(float(calories), 1)))
    if bounded_calories <= 0:
        raise HTTPException(status_code=422, detail="کالری هر ۱۰۰ گرم باید بین ۱ و ۹۰۰ باشد.")
    clean_barcode = normalize_barcode(barcode) if str(barcode or "").strip() else ""
    per_100g = (
        bounded_calories,
        max(0, min(100, round(float(protein), 1))),
        max(0, min(100, round(float(carbs), 1))),
        max(0, min(100, round(float(fat), 1))),
    )
    clean_category = category.strip()[:40] or "غذای سفارشی"
    custom_foods = nutrition.setdefault("custom_foods", [])
    if clean_barcode:
        # Re-scanning the same product refreshes its saved row instead of piling up duplicates.
        existing = next((food for food in custom_foods if isinstance(food, dict) and food.get("barcode") == clean_barcode), None)
        if existing is not None:
            existing.update({"name": clean_name, "category": clean_category, "per_100g": per_100g})
            return food_result(existing)
    stamp = datetime.now().timestamp()
    food = {
        "id": f"custom-{base64.urlsafe_b64encode(f'{clean_name}:{stamp}'.encode()).decode().rstrip('=')[:16]}",
        "name": clean_name,
        "category": clean_category,
        "per_100g": per_100g,
        "portions": [("g", "۱۰۰ گرم", 100), ("piece", "۱ واحد", 100)],
        "barcode": clean_barcode,
    }
    custom_foods.append(food)
    return food_result(food)


def add_entry(user: dict[str, Any], *, food_id: str, meal: str, quantity: float, unit: str, day: str | None = None, now_iso: str | None = None) -> dict[str, Any]:
    if meal not in MEAL_NAMES:
        raise HTTPException(status_code=422, detail="وعده معتبر نیست.")
    if quantity <= 0 or quantity > MAX_QUANTITY:
        raise HTTPException(status_code=422, detail=f"مقدار باید بین ۰٫۱ و {MAX_QUANTITY} باشد.")
    food = _food_by_id(user, food_id)
    if food is None:
        raise HTTPException(status_code=404, detail="غذا پیدا نشد.")
    result = food_result(food, quantity, unit)
    nutrition = ensure_nutrition(user)
    # Macros are snapshotted at log time; a later edit to the catalog must never
    # rewrite history (Section 9.7.1 data-integrity rule).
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
    if quantity <= 0 or quantity > MAX_QUANTITY:
        raise HTTPException(status_code=422, detail=f"مقدار باید بین ۰٫۱ و {MAX_QUANTITY} باشد.")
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
        "profile": profile_payload(user),
        "targets": nutrition["targets"],
        "totals": totals,
        "remaining": {key: round(float(nutrition["targets"].get(key, 0)) - value, 1) for key, value in totals.items()},
        "meals": meals,
        "favorites": nutrition.get("favorites", []),
        "recent": nutrition.get("recent", []),
        "weight_log": list(nutrition.get("weight_log", []))[-30:],
        "water_ml": round(float(nutrition.get("water", {}).get(day, 0)), 1),
    }


def add_water(user: dict[str, Any], ml: float, day: str | None = None) -> float:
    """Add ``ml`` to a day's water counter; a negative corrects, floor at 0."""
    nutrition = ensure_nutrition(user)
    day = day or date.today().isoformat()
    water = nutrition["water"]
    water[day] = round(max(0.0, float(water.get(day, 0)) + float(ml)), 1)
    return water[day]


def range_summary(user: dict[str, Any], start: str, end: str) -> dict[str, Any]:
    """Per-day nutrition totals across a range plus target adherence.

    Read-only aggregation over the existing ``nutrition.entries`` list; no new
    storage and no synthesized numbers — days without entries are reported with
    zero totals so the caller can show a real empty state.
    """
    nutrition = ensure_nutrition(user)
    targets = nutrition["targets"]
    by_day: dict[str, list[dict[str, Any]]] = {}
    for entry in nutrition["entries"]:
        day = str(entry.get("date") or "")
        if start <= day <= end:
            by_day.setdefault(day, []).append(entry)
    days: list[dict[str, Any]] = []
    for day in sorted(by_day):
        rows = by_day[day]
        totals = {key: round(sum(float(row.get(key, 0)) for row in rows), 1) for key in ("calories", "protein", "carbs", "fat")}
        days.append({"date": day, "totals": totals, "entries": len(rows)})
    target_calories = float(targets.get("calories", 0) or 0)
    logged = [day for day in days if day["totals"]["calories"] > 0]
    within = [
        day for day in logged
        if target_calories > 0 and abs(day["totals"]["calories"] - target_calories) / target_calories <= 0.1
    ]
    return {
        "from": start,
        "to": end,
        "targets": targets,
        "days": days,
        "logged_days": len(logged),
        "within_target_days": len(within),
        "adherence_pct": round(len(within) / len(logged) * 100, 1) if logged else 0,
        "avg_calories": round(sum(day["totals"]["calories"] for day in logged) / len(logged), 1) if logged else 0,
        "avg_protein": round(sum(day["totals"]["protein"] for day in logged) / len(logged), 1) if logged else 0,
    }


def toggle_favorite(user: dict[str, Any], food_id: str, value: bool | None = None) -> bool:
    nutrition = ensure_nutrition(user)
    favorites = nutrition.setdefault("favorites", [])
    if value is None:
        value = food_id not in favorites
    if value and food_id not in favorites:
        favorites.append(food_id)
    elif not value:
        nutrition["favorites"] = [item for item in favorites if item != food_id]
    return bool(value)


def update_targets(user: dict[str, Any], targets: dict[str, float]) -> dict[str, float]:
    nutrition = ensure_nutrition(user)
    clean = {
        "calories": max(MIN_TARGET_CALORIES, min(6000, round(float(targets.get("calories", 2000)), 1))),
        "protein": max(0, min(600, round(float(targets.get("protein", 120)), 1))),
        "carbs": max(0, min(1000, round(float(targets.get("carbs", 250)), 1))),
        "fat": max(0, min(300, round(float(targets.get("fat", 65)), 1))),
    }
    nutrition["targets"] = clean
    return clean


# ---------------------------------------------------------------------------
# Nutrition profile (weight / height / age / sex) and weight history
# ---------------------------------------------------------------------------

def calculate_bmr(weight_kg: float, height_cm: float, age: int, sex: str) -> float:
    """Mifflin-St Jeor. Needs weight, height, age and sex."""
    base = 10 * weight_kg + 6.25 * height_cm - 5 * age
    return base + 5 if sex == "male" else base - 161


def calculate_target_calories(
    weight_kg: float, height_cm: float, age: int, sex: str, activity_level: str, goal: str,
) -> int:
    bmr = calculate_bmr(weight_kg, height_cm, age, sex)
    tdee = bmr * ACTIVITY_MULTIPLIERS.get(activity_level, ACTIVITY_MULTIPLIERS["moderate"])
    target = tdee + GOAL_ADJUSTMENT.get(goal, 0)
    return max(round(target), MIN_TARGET_CALORIES)   # never suggest an unsafe floor


def profile_payload(user: dict[str, Any]) -> dict[str, Any] | None:
    profile = ensure_nutrition(user).get("profile")
    return dict(profile) if isinstance(profile, dict) else None


def save_profile(user: dict[str, Any], payload: dict[str, Any]) -> dict[str, Any]:
    nutrition = ensure_nutrition(user)
    weight = max(25.0, min(300.0, round(float(payload.get("weight_kg", 0) or 0), 1)))
    height = max(100.0, min(250.0, round(float(payload.get("height_cm", 0) or 0), 1)))
    age = max(10, min(100, int(float(payload.get("age", 0) or 0))))
    sex = "male" if str(payload.get("sex", "")).lower() in {"male", "مرد"} else "female"
    activity = str(payload.get("activity_level", "moderate"))
    if activity not in ACTIVITY_MULTIPLIERS:
        raise HTTPException(status_code=422, detail="سطح فعالیت معتبر نیست.")
    goal = str(payload.get("goal", "maintain"))
    if goal not in GOAL_ADJUSTMENT:
        raise HTTPException(status_code=422, detail="هدف معتبر نیست.")
    if weight <= 25 or height <= 100 or age <= 10:
        raise HTTPException(status_code=422, detail="وزن، قد و سن معتبر نیست.")
    target_weight = max(25.0, min(300.0, round(float(payload.get("target_weight_kg", weight) or weight), 1)))
    profile = {
        "weight_kg": weight,
        "height_cm": height,
        "age": age,
        "sex": sex,
        "activity_level": activity,
        "goal": goal,
        "target_weight_kg": target_weight,
        "target_calories": calculate_target_calories(weight, height, age, sex, activity, goal),
        "updated_at": datetime.now().isoformat(),
    }
    nutrition["profile"] = profile
    # Keep macros consistent with the computed calorie target.
    existing = nutrition.get("targets", {})
    nutrition["targets"] = {
        "calories": profile["target_calories"],
        "protein": existing.get("protein", round(weight * 1.6)),
        "carbs": existing.get("carbs", round(profile["target_calories"] * 0.45 / 4)),
        "fat": existing.get("fat", round(profile["target_calories"] * 0.3 / 9)),
    }
    return profile


def log_weight(user: dict[str, Any], weight_kg: float, *, day: str | None = None, now_iso: str | None = None) -> dict[str, Any]:
    nutrition = ensure_nutrition(user)
    weight = round(float(weight_kg), 1)
    if not 25.0 <= weight <= 300.0:
        raise HTTPException(status_code=422, detail="وزن باید بین ۲۵ تا ۳۰۰ کیلوگرم باشد.")
    entry = {"date": day or date.today().isoformat(), "weight_kg": weight, "at": now_iso or datetime.now().isoformat()}
    log = nutrition.setdefault("weight_log", [])
    log.append(entry)
    del log[: max(0, len(log) - 365)]
    profile = nutrition.get("profile")
    if isinstance(profile, dict):
        profile["weight_kg"] = weight
        profile["target_calories"] = calculate_target_calories(
            float(profile.get("weight_kg", weight)), float(profile.get("height_cm", 170)),
            int(profile.get("age", 30)), str(profile.get("sex", "female")),
            str(profile.get("activity_level", "moderate")), str(profile.get("goal", "maintain")),
        )
    return entry
