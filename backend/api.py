from datetime import date, datetime, timedelta
import hashlib
import hmac
import json
import os
from pathlib import Path
from typing import Any, Optional
from time import time
from urllib.parse import parse_qsl

import jdatetime
from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

try:
    from . import main as habitflow
except ImportError:
    import main as habitflow


app = FastAPI(
    title="HabitFlow API",
    version="1.0.0",
)

FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS",
            "http://127.0.0.1:5173,http://localhost:5173",
        ).split(",")
        if origin.strip()
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class NotePayload(BaseModel):
    note: str = Field(default="", max_length=4000)


class HabitPayload(BaseModel):
    name: str = Field(default="", min_length=1, max_length=60)


def authenticated_user_id(
    user_id: int,
    telegram_init_data: Optional[str],
) -> int:
    """Validate Telegram WebApp data in production; allow local DEBUG fallback."""
    if os.getenv("DEBUG", "false").lower() == "true":
        return user_id
    if not telegram_init_data:
        raise HTTPException(status_code=401, detail="Telegram authentication required.")

    values = dict(parse_qsl(telegram_init_data, keep_blank_values=True))
    received_hash = values.pop("hash", "")
    auth_date = values.get("auth_date", "")
    bot_token = os.getenv("BOT_TOKEN", "").strip()
    if not received_hash or not auth_date or not bot_token:
        raise HTTPException(status_code=401, detail="Invalid Telegram authentication.")
    try:
        if time() - int(auth_date) > 86400:
            raise ValueError
    except ValueError as error:
        raise HTTPException(status_code=401, detail="Invalid Telegram authentication.") from error

    data_check_string = "\n".join(f"{key}={value}" for key, value in sorted(values.items()))
    secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    expected_hash = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_hash, received_hash):
        raise HTTPException(status_code=401, detail="Invalid Telegram authentication.")
    try:
        telegram_user_id = int(json.loads(values["user"])["id"])
    except (KeyError, TypeError, ValueError, json.JSONDecodeError) as error:
        raise HTTPException(status_code=401, detail="Invalid Telegram authentication.") from error
    if telegram_user_id != user_id:
        raise HTTPException(status_code=403, detail="Telegram user mismatch.")
    return telegram_user_id


def require_authenticated_user(
    user_id: int,
    telegram_init_data: Optional[str] = Header(default=None, alias="X-Telegram-Init-Data"),
) -> dict:
    return habitflow.get_user(authenticated_user_id(user_id, telegram_init_data))


def parse_date(value: str) -> date:
    try:
        return date.fromisoformat(value)
    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail="تاریخ باید با فرمت YYYY-MM-DD باشد.",
        ) from error


def jalali_month_dates(year: int, month: int) -> list[date]:
    try:
        start = jdatetime.date(year, month, 1).togregorian()
        if month == 12:
            next_month = jdatetime.date(year + 1, 1, 1).togregorian()
        else:
            next_month = jdatetime.date(year, month + 1, 1).togregorian()
    except (ValueError, TypeError) as error:
        raise HTTPException(
            status_code=400,
            detail="سال یا ماه شمسی نامعتبر است.",
        ) from error

    days = []
    current = start
    while current < next_month:
        days.append(current)
        current += timedelta(days=1)
    return days


def active_habits_for_date(user_id: int, target_date: date) -> list[dict]:
    user = habitflow.get_user(user_id)
    result = []
    target_datetime = datetime.combine(target_date, datetime.min.time())

    for habit in user.get("habits", []):
        if not habit.get("active", True) and not habit.get("deleted_at"):
            continue

        try:
            created_at = datetime.fromisoformat(habit["created_at"])
        except (KeyError, TypeError, ValueError):
            created_at = datetime.min

        deleted_at = habit.get("deleted_at")
        try:
            deleted_datetime = datetime.fromisoformat(deleted_at) if deleted_at else None
        except (TypeError, ValueError):
            deleted_datetime = None

        if created_at.date() <= target_date and (
            deleted_datetime is None or target_datetime < deleted_datetime
        ):
            result.append(habit)

    return result


def habit_progress(user_id: int, habit_id: str, dates: list[date]) -> int:
    user = habitflow.get_user(user_id)
    completed = 0
    for target_date in dates:
        day = user.get("days", {}).get(target_date.isoformat(), {})
        completed_ids = {str(item) for item in day.get("completed_habits", [])}
        if habit_id in completed_ids:
            completed += 1
    return round((completed / len(dates)) * 100) if dates else 0


def month_payload(user_id: int, year: int, month: int) -> dict[str, Any]:
    dates = jalali_month_dates(year, month)
    user = habitflow.get_user(user_id)
    habits = []
    seen_ids = set()
    for target_date in dates:
        for habit in active_habits_for_date(user_id, target_date):
            habit_id = str(habit["id"])
            if habit_id not in seen_ids:
                habits.append(habit)
                seen_ids.add(habit_id)

    day_payload = []
    for target_date in dates:
        jalali_day = jdatetime.date.fromgregorian(date=target_date)
        day_payload.append({
            "date": target_date.isoformat(),
            "day": jalali_day.day,
            "weekday": target_date.weekday(),
        })

    habit_payload = []
    for habit in habits:
        habit_id = str(habit["id"])
        habit_days = {}
        for target_date in dates:
            day = user.get("days", {}).get(target_date.isoformat(), {})
            completed_ids = {str(item) for item in day.get("completed_habits", [])}
            habit_days[str(jdatetime.date.fromgregorian(date=target_date).day)] = (
                habit_id in completed_ids
            )
        habit_payload.append({
            "id": habit_id,
            "name": habit["name"],
            "days": habit_days,
            "progress": habit_progress(user_id, habit_id, dates),
        })

    return {
        "year": year,
        "month": month,
        "days": day_payload,
        "habits": habit_payload,
    }


def require_user(user_id: int) -> dict:
    if user_id <= 0:
        raise HTTPException(status_code=400, detail="شناسه کاربر نامعتبر است.")
    return habitflow.get_user(user_id)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/habits")
def get_habits(user_id: int = Query(...), telegram_init_data: Optional[str] = Header(default=None, alias="X-Telegram-Init-Data")) -> dict[str, list[dict]]:
    require_authenticated_user(user_id, telegram_init_data)
    return {"habits": habitflow.get_active_habits(user_id)}


@app.post("/api/habits")
def create_habit(payload: HabitPayload, user_id: int = Query(...), telegram_init_data: Optional[str] = Header(default=None, alias="X-Telegram-Init-Data")) -> dict[str, Any]:
    user = require_authenticated_user(user_id, telegram_init_data)
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="نام عادت نمی‌تواند خالی باشد.")
    if len(name) > 25:
        raise HTTPException(status_code=400, detail="نام عادت باید کوتاه‌تر از 25 حرف باشد.")
    if any(
        habit.get("active", True) and str(habit.get("name", "")).casefold() == name.casefold()
        for habit in user.get("habits", [])
    ):
        raise HTTPException(status_code=409, detail="این عادت قبلاً ثبت شده است.")
    habit = habitflow.add_habit(user_id, name)
    return {"habit": habit}


@app.get("/api/month/{year}/{month}")
def get_month(year: int, month: int, user_id: int = Query(...), telegram_init_data: Optional[str] = Header(default=None, alias="X-Telegram-Init-Data")) -> dict[str, Any]:
    require_authenticated_user(user_id, telegram_init_data)
    return month_payload(user_id, year, month)


@app.get("/api/dashboard")
def get_dashboard(user_id: int = Query(...), telegram_init_data: Optional[str] = Header(default=None, alias="X-Telegram-Init-Data")) -> dict[str, Any]:
    require_authenticated_user(user_id, telegram_init_data)
    today = date.today()
    jalali_today = jdatetime.date.fromgregorian(date=today)
    month = month_payload(user_id, jalali_today.year, jalali_today.month)
    return {
        "today": today.isoformat(),
        "jalali_today": f"{jalali_today.year:04d}-{jalali_today.month:02d}-{jalali_today.day:02d}",
        "stats": habitflow.get_day_statistics(user_id),
        "habits": habitflow.get_active_habits(user_id),
        "month": month,
    }


@app.get("/api/stats")
def get_stats(
    user_id: int = Query(...),
    year: Optional[int] = Query(default=None),
    month: Optional[int] = Query(default=None),
    telegram_init_data: Optional[str] = Header(default=None, alias="X-Telegram-Init-Data"),
) -> dict[str, Any]:
    require_authenticated_user(user_id, telegram_init_data)
    if (year is None) != (month is None):
        raise HTTPException(status_code=400, detail="سال و ماه باید با هم ارسال شوند.")
    if year is None or month is None:
        return habitflow.get_day_statistics(user_id)

    month_data = month_payload(user_id, year, month)
    total = sum(len([value for value in habit["days"].values() if value]) for habit in month_data["habits"])
    possible = sum(len(habit["days"]) for habit in month_data["habits"])
    return {
        "year": year,
        "month": month,
        "completed": total,
        "total": possible,
        "progress": round((total / possible) * 100) if possible else 0,
        "habits": month_data["habits"],
    }


@app.get("/api/notes")
def get_notes(
    user_id: int = Query(...),
    year: Optional[int] = Query(default=None),
    month: Optional[int] = Query(default=None),
    telegram_init_data: Optional[str] = Header(default=None, alias="X-Telegram-Init-Data"),
) -> dict[str, Any]:
    user = require_authenticated_user(user_id, telegram_init_data)
    if (year is None) != (month is None):
        raise HTTPException(status_code=400, detail="سال و ماه باید با هم ارسال شوند.")
    if year is not None and month is not None:
        dates = jalali_month_dates(year, month)
        notes = {
            target_date.isoformat(): user.get("days", {}).get(target_date.isoformat(), {}).get("note", "")
            for target_date in dates
        }
        return {"year": year, "month": month, "notes": notes}
    return {"date": habitflow.today_key(), "note": habitflow.get_today(user_id).get("note", "")}


@app.post("/api/habits/{habit_id}/toggle")
def toggle_habit(habit_id: str, user_id: int = Query(...), target_date: str = Query(..., alias="date"), telegram_init_data: Optional[str] = Header(default=None, alias="X-Telegram-Init-Data")) -> dict[str, Any]:
    require_authenticated_user(user_id, telegram_init_data)
    parsed_date = parse_date(target_date)
    if parsed_date > date.today():
        raise HTTPException(status_code=400, detail="ثبت عادت برای روزهای آینده ممکن نیست.")
    habit = habitflow.find_habit(user_id, habit_id)
    if habit is None or not habit.get("active", True):
        raise HTTPException(status_code=404, detail="عادت پیدا نشد.")
    day = habitflow.get_day(user_id, parsed_date.isoformat())
    completed = {str(item) for item in day.get("completed_habits", [])}
    if habit_id in completed:
        completed.remove(habit_id)
        is_completed = False
    else:
        completed.add(habit_id)
        is_completed = True
    day["completed_habits"] = list(completed)
    habitflow.save_data(habitflow.data)
    return {"habit_id": habit_id, "date": parsed_date.isoformat(), "completed": is_completed}


@app.post("/api/notes")
def save_note(payload: NotePayload, user_id: int = Query(...), target_date: Optional[str] = Query(default=None, alias="date"), telegram_init_data: Optional[str] = Header(default=None, alias="X-Telegram-Init-Data")) -> dict[str, str]:
    require_authenticated_user(user_id, telegram_init_data)
    parsed_date = parse_date(target_date) if target_date else date.today()
    day = habitflow.get_day(user_id, parsed_date.isoformat())
    day["note"] = payload.note.strip()
    habitflow.save_data(habitflow.data)
    return {"date": parsed_date.isoformat(), "note": day["note"]}


@app.get("/{path:path}")
def serve_frontend(path: str = ""):
    if path == "api" or path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API route not found.")

    if not FRONTEND_DIST.is_dir():
        raise HTTPException(status_code=404, detail="Frontend build not found.")

    requested_file = (FRONTEND_DIST / path).resolve()
    try:
        requested_file.relative_to(FRONTEND_DIST.resolve())
    except ValueError as error:
        raise HTTPException(status_code=404, detail="File not found.") from error

    if requested_file.is_file():
        from fastapi.responses import FileResponse

        return FileResponse(requested_file)

    from fastapi.responses import FileResponse

    index_file = FRONTEND_DIST / "index.html"
    if index_file.is_file():
        return FileResponse(index_file)
    raise HTTPException(status_code=404, detail="Frontend build not found.")
