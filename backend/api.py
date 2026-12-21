from datetime import date, datetime, timedelta, time as datetime_time
import asyncio
import base64
import binascii
import csv
import hashlib
import hmac
import html
import io
import json
import os
import logging
import re
import secrets
import httpx
from pathlib import Path
from typing import Any, Optional, Literal
from time import time
from urllib.parse import parse_qsl
from zoneinfo import ZoneInfo

import jdatetime
from urllib.request import urlopen
from fastapi import Body, Cookie, FastAPI, Header, HTTPException, Query, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

from .domain.focus_tests import InvalidTestResult, normalize_test_result

try:
    from . import main as habitflow
    from .runtime_status import snapshot as runtime_status
except ImportError:
    import main as habitflow
    from runtime_status import snapshot as runtime_status


app = FastAPI(
    title="HabitFlow API",
    version="1.0.0",
)

logger = logging.getLogger("HabitFlow.api")

FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"

app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip().rstrip("/") for origin in os.getenv("CORS_ORIGINS", "http://127.0.0.1:5173,http://localhost:5173").split(",") if origin.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class NotePayload(BaseModel):
    note: str = Field(default="", max_length=4000)


class ProfileUpdatePayload(BaseModel):
    display_name: str = Field(default="", max_length=80)
    photo_url: str = Field(default="", max_length=500)
    avatar_icon: str = Field(default="", max_length=8)


class HabitPayload(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    schedule: dict[str, Any] | None = None
    icon: str = Field(default="", max_length=64)
    color: str = Field(default="", max_length=16)
    description: str = Field(default="", max_length=120)
    goal: str = Field(default="", max_length=80)
    reminder: str = Field(default="", max_length=5)
    # Client-side category registry values (health/learning/… or custom:<name>).
    # Stored server-side so web and desktop share one categorisation.
    category: str = Field(default="", max_length=80)


class HabitUpdatePayload(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    schedule: dict[str, Any] | None = None
    icon: str | None = Field(default=None, max_length=64)
    color: str | None = Field(default=None, max_length=16)
    description: str | None = Field(default=None, max_length=120)
    goal: str | None = Field(default=None, max_length=80)
    reminder: str | None = Field(default=None, max_length=5)
    category: str | None = Field(default=None, max_length=80)


class HabitArchivePayload(BaseModel):
    archived: bool = True


class TelegramLoginPayload(BaseModel):
    id: int
    first_name: str = ""
    last_name: str = ""
    username: str = ""
    photo_url: str = ""
    auth_date: int
    hash: str


class TestLoginPayload(BaseModel):
    identifier: str


class EmailRegisterPayload(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)
    display_name: str = Field(default="", max_length=80)


class EmailLoginPayload(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class TwoFactorCodePayload(BaseModel):
    """A 6-digit TOTP, or one of the one-time backup codes."""
    code: str = Field(min_length=4, max_length=32)


class TwoFactorLoginPayload(BaseModel):
    """Second step of the email login: the challenge email-login issued."""
    token: str = Field(min_length=20, max_length=200)
    code: str = Field(min_length=4, max_length=32)


class PhoneRequestPayload(BaseModel):
    phone: str = Field(min_length=8, max_length=20)


class PhoneVerifyPayload(BaseModel):
    phone: str = Field(min_length=8, max_length=20)
    code: str = Field(min_length=4, max_length=8)
    display_name: str = Field(default="", max_length=80)


class LinkEmailPayload(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class LinkCodePayload(BaseModel):
    code: str = Field(min_length=4, max_length=12)
    confirm: bool = False


class GuestLoginPayload(BaseModel):
    """Optional display name for a guest session (placeholder only)."""
    display_name: str = Field(default="", max_length=60)


class GoogleTokenPayload(BaseModel):
    """A Google ID token minted natively by the Android app (Credential Manager)."""
    id_token: str = Field(min_length=20, max_length=6000)


class DeleteAccountPayload(BaseModel):
    """Explicit, re-authenticated consent for account deletion."""
    confirm: str = Field(default="", max_length=32)
    password: str = Field(default="", max_length=128)


class ReportPayload(BaseModel):
    """User-submitted feedback / bug report sent to the admin destinations."""

    kind: str = Field(default="feedback", max_length=24)
    subject: str = Field(default="", max_length=160)
    message: str = Field(min_length=2, max_length=2000)
    page: str = Field(default="", max_length=80)
    destination: Literal["admins", "group"] = "admins"


class AvatarPayload(BaseModel):
    data_url: str = Field(min_length=32, max_length=3_000_000)


class NutritionEntryPayload(BaseModel):
    food_id: str = Field(min_length=1, max_length=64)
    meal: str = Field(min_length=1, max_length=20)
    quantity: float = Field(gt=0, le=50)
    unit: str = Field(min_length=1, max_length=20)
    date: str | None = Field(default=None, max_length=10)


class NutritionEntryUpdatePayload(BaseModel):
    quantity: float = Field(gt=0, le=50)
    unit: str = Field(min_length=1, max_length=20)


class NutritionTargetsPayload(BaseModel):
    calories: float = Field(ge=800, le=6000)
    protein: float = Field(ge=0, le=600)
    carbs: float = Field(ge=0, le=1000)
    fat: float = Field(ge=0, le=300)


class NutritionProfilePayload(BaseModel):
    weight_kg: float = Field(gt=25, le=300)
    height_cm: float = Field(gt=100, le=250)
    age: int = Field(ge=10, le=100)
    sex: Literal["male", "female"]
    activity_level: Literal["sedentary", "light", "moderate", "active", "very_active"] = "moderate"
    goal: Literal["lose", "maintain", "gain"] = "maintain"
    target_weight_kg: float | None = Field(default=None, gt=25, le=300)


class NutritionWeightPayload(BaseModel):
    weight_kg: float = Field(gt=25, le=300)
    date: str | None = Field(default=None, max_length=10)


class NutritionWaterPayload(BaseModel):
    ml: float = Field(ge=-2000, le=2000)
    date: str | None = Field(default=None, max_length=10)


class NutritionCustomFoodPayload(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    category: str = Field(default="غذای سفارشی", max_length=40)
    calories: float = Field(ge=0, le=1000)
    protein: float = Field(ge=0, le=100)
    carbs: float = Field(ge=0, le=100)
    fat: float = Field(ge=0, le=100)
    # Optional GS1 barcode for foods saved from an Open Food Facts lookup.
    barcode: str = Field(default="", max_length=14)


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",", 1)[0].strip()
    return request.client.host if request.client else "unknown"


def _auth_limiter_guard(request: Request, bucket: str) -> None:
    from .services.accounts import auth_limiter

    key = f"{bucket}:{_client_ip(request)}"
    if not auth_limiter.allow(key):
        raise HTTPException(
            status_code=429,
            detail="تلاش‌های زیاد. لطفاً چند دقیقه بعد دوباره امتحان کن.",
        )


SESSION_COOKIE = "habitflow_session"
# Browser sessions are durable account sessions, not short-lived login
# challenges. The session endpoint renews them before expiry so users do not
# get logged out after an otherwise normal period of use.
SESSION_TTL_SECONDS = 60 * 60 * 24 * 365
SESSION_RENEW_WINDOW_SECONDS = 60 * 60 * 24 * 30
TELEGRAM_LOGIN_NONCE_COOKIE = "habitflow_telegram_login_nonce"
GOOGLE_STATE_COOKIE = "habitflow_google_state"
GOOGLE_STATE_TTL_SECONDS = 600


def _session_store() -> dict[str, dict[str, Any]]:
    sessions = habitflow.data.setdefault("sessions", {})
    if not isinstance(sessions, dict):
        sessions = {}
        habitflow.data["sessions"] = sessions
    return sessions


def _session_digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _create_browser_session(user_id: int | str) -> str:
    token = secrets.token_urlsafe(32)
    _session_store()[_session_digest(token)] = {
        "user_id": user_id,
        "created_at": datetime.utcnow().isoformat(),
        "expires_at": int(time()) + SESSION_TTL_SECONDS,
    }
    habitflow.save_data(habitflow.data)
    return token


def _user_from_session(token: Optional[str]) -> Optional[int | str]:
    if not token:
        return None
    record = _session_store().get(_session_digest(token))
    if not isinstance(record, dict) or int(record.get("expires_at", 0)) <= int(time()):
        return None
    try:
        user_id = record["user_id"]
        if isinstance(user_id, int):
            return user_id
        if not isinstance(user_id, str):
            return None
        # test:* are DEBUG-only simulated accounts; email:* are real accounts.
        if user_id.startswith("test:") or user_id.startswith("email:") \
                or habitflow.data.get("users", {}).get(user_id) is not None:
            return user_id
        return None
    except (KeyError, TypeError, ValueError):
        return None


def _renew_browser_session(token: str) -> int | str | None:
    """Renew a valid session close to expiry and persist the new deadline."""
    user_id = _user_from_session(token)
    if user_id is None:
        return None
    digest = _session_digest(token)
    record = _session_store().get(digest)
    if not isinstance(record, dict):
        return None
    try:
        expires_at = int(record.get("expires_at", 0))
    except (KeyError, TypeError, ValueError):
        return None
    if expires_at <= int(time()):
        return None
    if expires_at - int(time()) <= SESSION_RENEW_WINDOW_SECONDS:
        record["expires_at"] = int(time()) + SESSION_TTL_SECONDS
        habitflow.save_data(habitflow.data)
    return user_id


def _verify_telegram_login(payload: TelegramLoginPayload) -> None:
    bot_token = os.getenv("BOT_TOKEN", "").strip()
    if not bot_token or time() - payload.auth_date > 86400 or payload.auth_date > time() + 60:
        raise HTTPException(status_code=401, detail="Invalid Telegram login.")

    values = payload.model_dump(exclude={"hash"})
    data_check_string = "\n".join(
        f"{key}={value}" for key, value in sorted(values.items()) if value not in ("", None)
    )
    secret_key = hashlib.sha256(bot_token.encode("utf-8")).digest()
    expected_hash = hmac.new(secret_key, data_check_string.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_hash, payload.hash):
        raise HTTPException(status_code=401, detail="Invalid Telegram login.")


def _secure_cookie_for_request(request: Request) -> bool:
    forwarded_proto = request.headers.get("x-forwarded-proto", "").split(",", 1)[0].strip().lower()
    return (forwarded_proto or request.url.scheme).lower() == "https"


def _test_user_key(identifier: str) -> str:
    normalized = identifier.strip()
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,63}", normalized):
        raise HTTPException(status_code=400, detail="شناسه آزمایشی فقط می‌تواند شامل حروف، عدد، نقطه، خط تیره و زیرخط باشد.")
    return f"test:{normalized.lower()}"


def authenticated_user_id(
    user_id: Optional[int],
    authorization: Optional[str],
    session_token: Optional[str] = None,
) -> int | str:
    """Validate Telegram WebApp data in production; allow local DEBUG fallback."""
    session_user_id = _user_from_session(session_token)
    if session_user_id is not None:
        return session_user_id
    if not authorization or not authorization.startswith("tma "):
        logger.warning("Dashboard/API authentication rejected: missing tma authorization")
        raise HTTPException(status_code=401, detail="Telegram authentication required.")
    telegram_init_data = authorization[4:]

    values = dict(parse_qsl(telegram_init_data, keep_blank_values=True))
    received_hash = values.pop("hash", "")
    auth_date = values.get("auth_date", "")
    bot_token = os.getenv("BOT_TOKEN", "").strip()
    if not received_hash or not auth_date or not bot_token:
        logger.warning("Telegram authentication rejected: missing hash, auth_date, or BOT_TOKEN")
        raise HTTPException(status_code=401, detail="Invalid Telegram authentication.")
    try:
        if time() - int(auth_date) > 86400 or int(auth_date) > time() + 60:
            raise ValueError
    except ValueError as error:
        logger.warning("Telegram authentication rejected: invalid or expired auth_date")
        raise HTTPException(status_code=401, detail="Invalid Telegram authentication.") from error

    data_check_string = "\n".join(f"{key}={value}" for key, value in sorted(values.items()))
    # Telegram WebApp spec: secret_key = HMAC_SHA256(key="WebAppData", data=bot_token)
    secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    expected_hash = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_hash, received_hash):
        logger.warning("Telegram authentication rejected: HMAC mismatch")
        raise HTTPException(status_code=401, detail="Invalid Telegram authentication.")
    try:
        telegram_user_id = int(json.loads(values["user"])["id"])
    except (KeyError, TypeError, ValueError, json.JSONDecodeError) as error:
        logger.warning("Telegram authentication rejected: malformed user payload")
        raise HTTPException(status_code=401, detail="Invalid Telegram authentication.") from error

    # Cache display identity so groups/profiles can render names without
    # exposing private data anywhere else.
    try:
        tuser = json.loads(values["user"])
        habitflow.record_telegram_identity(
            telegram_user_id,
            username=str(tuser.get("username") or ""),
            first_name=str(tuser.get("first_name") or ""),
            last_name=str(tuser.get("last_name") or ""),
            full_name=" ".join(p for p in (tuser.get("first_name"), tuser.get("last_name")) if p).strip(),
            photo_url=str(tuser.get("photo_url") or ""),
        )
    except Exception:
        logger.debug("Identity caching skipped", exc_info=True)
    # Route the Telegram id to its canonical (possibly linked web) account so
    # the same identity is used everywhere and no duplicate is created.
    canonical = habitflow.resolve_canonical_uid(telegram_user_id)
    if canonical == str(telegram_user_id):
        # Unlinked Telegram identity: keep the integer contract intact.
        return telegram_user_id
    return canonical


# ---------------------------------------------------------------------------
# Telegram avatar proxy
# ---------------------------------------------------------------------------
# Telegram's initData `photo_url` is a *temporary, token-bearing* CDN link that
# expires within ~1h and leaks the bot token to every client that receives it
# (e.g. the leaderboard). Instead of serving that URL, we resolve a fresh,
# stable file URL server-side via the Bot API and redirect to it. The bot token
# never reaches the browser, and avatars keep working after the original link
# expires. Results are cached in-process with a TTL + failure back-off.
_AVATAR_CACHE: dict[int, tuple[float, bytes, str]] = {}  # uid -> (resolved_at, body, content_type)
_AVATAR_FAIL_UNTIL: dict[int, float] = {}             # uid -> retry_after_ts
_AVATAR_TTL = 3600
_AVATAR_FAIL_TTL = 600


def _resolve_telegram_avatar(uid: int) -> Optional[tuple[bytes, str]]:
    token = os.getenv("BOT_TOKEN", "").strip()
    if not token:
        return None
    now = time()
    cached = _AVATAR_CACHE.get(uid)
    if cached and now - cached[0] < _AVATAR_TTL:
        return cached[1], cached[2]
    if _AVATAR_FAIL_UNTIL.get(uid, 0) > now:
        return None
    base = f"https://api.telegram.org/bot{token}"
    try:
        with urlopen(f"{base}/getUserProfilePhotos?user_id={uid}&limit=1", timeout=4) as resp:
            photos = json.loads(resp.read().decode()).get("result", {}).get("photos", [])
        if not photos:
            _AVATAR_FAIL_UNTIL[uid] = now + _AVATAR_FAIL_TTL
            return None
        file_id = photos[0][-1]["file_id"]  # largest available size
        with urlopen(f"{base}/getFile?file_id={file_id}", timeout=4) as resp:
            file_path = json.loads(resp.read().decode()).get("result", {}).get("file_path")
        if not file_path:
            _AVATAR_FAIL_UNTIL[uid] = now + _AVATAR_FAIL_TTL
            return None
        with urlopen(f"https://api.telegram.org/file/bot{token}/{file_path}", timeout=4) as resp:
            body = resp.read()
            content_type = resp.headers.get_content_type() or "image/jpeg"
        _AVATAR_CACHE[uid] = (now, body, content_type)
        return body, content_type
    except Exception:
        logger.debug("Telegram avatar resolution failed for uid=%s", uid, exc_info=True)
        _AVATAR_FAIL_UNTIL[uid] = now + _AVATAR_FAIL_TTL
        return None


def _avatar_proxy_url(user: dict[str, Any], uid: Any) -> Optional[str]:
    """Return a browser-loadable avatar URL for a user, or None.

    In production (BOT_TOKEN configured) we serve the secure, re-resolving
    /api/avatar/{user_id} route so the bot token never reaches the browser and
    photos never expire. In local/dev without a bot token we fall back to the
    stored (temporary) Telegram URL so avatars still render during development.
    """
    raw = user.get("photo_url")
    if not raw or not os.getenv("BOT_TOKEN", "").strip():
        return None
    try:
        return f"/api/avatar/{int(uid)}"
    except (TypeError, ValueError):
        return None


@app.get("/api/avatar/{user_id}")
def avatar_proxy(
    user_id: int,
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> Response:
    """Resolve and stream a user's current Telegram profile photo.

    The Telegram Bot API URL contains the bot token, so it must never be sent
    to the browser in a redirect or JSON response.
    """
    require_authenticated_user(None, authorization, session_token)
    avatar = _resolve_telegram_avatar(user_id)
    if not avatar:
        raise HTTPException(status_code=404, detail="avatar unavailable")
    body, content_type = avatar
    return Response(
        content=body,
        media_type=content_type,
        headers={"Cache-Control": "private, max-age=3600"},
    )


@app.post("/api/auth/diag")
async def auth_diagnostics(request: Request) -> dict[str, Any]:
    """Safe connectivity diagnostics — booleans only, never echoes secrets.

    The client posts {has_webapp, has_init_data, init_data?}. We validate the
    initData if provided and report ONLY structural flags.
    """
    try:
        payload = await request.json()
    except Exception:
        payload = {}

    init_data = str(payload.get("init_data") or "")
    client_webapp = bool(payload.get("has_webapp"))
    result: dict[str, Any] = {
        "telegram_webapp_detected": client_webapp,
        "init_data_present": bool(init_data),
        "init_data_valid": False,
        "authenticated": False,
        "user_id_present": False,
        "session_active": False,
        "bot_configured": bool(os.getenv("BOT_TOKEN", "").strip()),
    }

    session_token = request.cookies.get(SESSION_COOKIE)
    session_user = _user_from_session(session_token)
    result["session_active"] = session_user is not None
    result["authenticated"] = session_user is not None
    if session_user is not None:
        result["user_id_present"] = True

    if init_data:
        class _Probe:
            authorization = f"tma {init_data}"
        try:
            uid = authenticated_user_id(None, _Probe.authorization, None)
            result["init_data_valid"] = True
            result["authenticated"] = True
            result["user_id_present"] = bool(uid)
        except HTTPException:
            pass
    return result


def require_authenticated_user(
    user_id: Optional[int],
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> int:
    return authenticated_user_id(user_id, authorization, session_token)


def require_registered_user(
    user_id: Optional[int],
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> int | str:
    uid = require_authenticated_user(user_id, authorization, session_token)
    user = (habitflow.data.get("users") or {}).get(str(uid), {})
    if isinstance(user, dict) and user.get("guest") is True:
        raise HTTPException(status_code=403, detail="برای استفاده از این بخش وارد حساب کاربری شو.")
    return uid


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
    day = user.get("days", {}).get(target_date.isoformat())
    if isinstance(day, dict) and day.get("habit_snapshot"):
        return day["habit_snapshot"]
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
            # Keyed by ISO date like every other day map in the store (D1):
            # day-of-month keys could not be resolved by date, so the habit
            # strip never matched a completion and rendered flat grey.
            habit_days[target_date.isoformat()] = habit_id in completed_ids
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


@app.get("/api/status")
def status() -> dict[str, Any]:
    snapshot = runtime_status(bool(habitflow.BOT_TOKEN))
    # Deployment verification: the exact commit Railway built this image from.
    snapshot["commit"] = os.getenv("RAILWAY_GIT_COMMIT_SHA", "")[:12]
    return snapshot


@app.get("/api/persistence/status")
def persistence_status() -> dict[str, Any]:
    return habitflow.persistence_status()


# ============================================================
# GAMIFICATION / GROUPS API
# ============================================================

@app.get("/api/me")
def get_me(user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    view = habitflow.build_profile_view(user_id)
    user = habitflow.get_user(user_id)
    view["photo_url"] = user.get("avatar_data") or _avatar_proxy_url(user, user_id)
    view["avatar_icon"] = user.get("avatar_icon", "")
    return view


@app.patch("/api/me")
def update_me(
    payload: ProfileUpdatePayload,
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    uid = require_registered_user(user_id, authorization, session_token)
    user = habitflow.get_user(uid)
    name = payload.display_name.strip()
    photo_url = payload.photo_url.strip()
    avatar_icon = payload.avatar_icon.strip()
    # The edit form echoes whatever GET /api/me served — for a Telegram photo
    # that is this server's own /api/avatar/{id} proxy, not user input. It used
    # to fail the ^https:// check, so every profile save (name changes
    # included) 422'd for Telegram users. Accept the echo and keep the stored
    # raw URL below, which is what the proxy route resolves from.
    proxy_echo = photo_url.startswith("/api/avatar/")
    if photo_url and not proxy_echo and not re.match(r"^https://", photo_url, re.IGNORECASE):
        raise HTTPException(status_code=422, detail="آدرس تصویر باید با https شروع شود.")
    user["display_name"] = name[:80] or user.get("display_name", "")
    # Avatar priority (Section 9.14): uploaded photo > explicit https photo >
    # chosen emoji icon. Setting one form of identity clears the other so the
    # three never disagree between /api/me, /api/overview and the UI.
    if avatar_icon:
        user["avatar_icon"] = avatar_icon
        user.pop("avatar_data", None)
        user.pop("avatar_updated_at", None)
    else:
        user.pop("avatar_icon", None)
    if proxy_echo:
        pass  # unchanged: keep the raw photo_url the proxy route resolves from
    elif photo_url:
        user["photo_url"] = photo_url
        user.pop("avatar_icon", None)
    else:
        user.pop("photo_url", None)
    habitflow.save_data(habitflow.data)
    return {
        "ok": True,
        "display_name": habitflow.public_display_name(user),
        "photo_url": _avatar_proxy_url(user, uid),
        "avatar_icon": user.get("avatar_icon", ""),
    }


AVATAR_SIGNATURES = {
    "image/png": b"\x89PNG\r\n\x1a\n",
    "image/jpeg": b"\xff\xd8\xff",
    "image/webp": b"RIFF",
}
MAX_AVATAR_BYTES = 2_000_000


def _sniff_image_type(raw: bytes) -> str | None:
    for mime, signature in AVATAR_SIGNATURES.items():
        if raw.startswith(signature):
            if mime == "image/webp" and raw[8:12] != b"WEBP":
                continue
            return mime
    return None


def _validate_avatar_data_url(data_url: str) -> str:
    prefix, encoded = data_url.split(",", 1)
    if not prefix.startswith("data:image/") or not prefix.endswith(";base64") or not encoded:
        raise HTTPException(status_code=422, detail="فرمت تصویر معتبر نیست.")
    try:
        raw = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error) as error:
        raise HTTPException(status_code=422, detail="دادهٔ تصویر قابل خواندن نیست.") from error
    if not raw or len(raw) > MAX_AVATAR_BYTES:
        raise HTTPException(status_code=413, detail="حجم تصویر باید کمتر از ۲ مگابایت باشد.")
    # The declared MIME type is not trusted: the actual bytes decide (Section 17).
    sniffed = _sniff_image_type(raw)
    if sniffed is None:
        raise HTTPException(status_code=415, detail="فقط تصویر PNG، JPEG یا WebP پذیرفته می‌شود.")
    return f"data:{sniffed};base64,{encoded}"


@app.post("/api/profile/avatar")
def upload_avatar(payload: AvatarPayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_registered_user(user_id, authorization, session_token)
    data_url = _validate_avatar_data_url(payload.data_url)
    user = habitflow.get_user(user_id)
    user["avatar_data"] = data_url
    user["avatar_updated_at"] = datetime.now().isoformat()
    # An explicit upload beats any previously chosen emoji icon (Section 9.14).
    user.pop("avatar_icon", None)
    habitflow.save_data(habitflow.data)
    return {"ok": True, "photo_url": data_url, "updated_at": user["avatar_updated_at"]}


@app.delete("/api/profile/avatar")
def remove_avatar(user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_registered_user(user_id, authorization, session_token)
    user = habitflow.get_user(user_id)
    user.pop("avatar_data", None)
    user.pop("avatar_updated_at", None)
    # The visible picture may be the Telegram photo rather than an upload —
    # without popping photo_url, /api/me re-serves it on the very next request
    # and "حذف تصویر" looks like a no-op. (A later Telegram login re-syncs it;
    # that is Telegram's own data, by design.)
    user.pop("photo_url", None)
    habitflow.save_data(habitflow.data)
    return {"ok": True}


@app.get("/api/nutrition/foods")
def nutrition_foods(query: str = Query(default="", max_length=80), limit: int = Query(default=12, ge=1, le=50), user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_registered_user(user_id, authorization, session_token)
    from .services.nutrition import FOODS, search_foods

    user = habitflow.get_user(user_id)
    nutrition = user.get("nutrition", {})
    custom_foods = nutrition.get("custom_foods", [])
    favorites = set(nutrition.get("favorites", []))
    # Ordering (favorites -> recent -> alphabetical) is applied server-side.
    foods = search_foods(query, limit, custom_foods, favorites, nutrition.get("recent", []))
    for food in foods:
        food["favorite"] = food["id"] in favorites
    categories = {food["category"] for food in FOODS}
    categories.update(str(food.get("category", "")) for food in custom_foods if isinstance(food, dict))
    return {"foods": foods, "categories": sorted(category for category in categories if category)}


@app.post("/api/nutrition/custom-foods")
def create_nutrition_custom_food(payload: NutritionCustomFoodPayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_registered_user(user_id, authorization, session_token)
    from .services.nutrition import create_custom_food

    food = create_custom_food(habitflow.get_user(user_id), name=payload.name, category=payload.category, calories=payload.calories, protein=payload.protein, carbs=payload.carbs, fat=payload.fat, barcode=payload.barcode)
    food["favorite"] = False
    habitflow.save_data(habitflow.data)
    return {"ok": True, "food": food}


@app.get("/api/nutrition/barcode/{barcode}")
def nutrition_barcode(barcode: str, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Barcode → per-100 g product values, proxied from Open Food Facts (keyless, ODbL).

    One explicit scan/entry is one OFF read (their rate limit); misses and
    upstream failures come back as ``found: false`` with a reason so the client
    falls back to manual entry. Nothing is stored on behalf of the lookup.
    """
    require_registered_user(user_id, authorization, session_token)
    from .services.nutrition import lookup_barcode

    return lookup_barcode(barcode)


@app.get("/api/nutrition/day")
def nutrition_day(date_value: str | None = Query(default=None, alias="date", max_length=10), user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_registered_user(user_id, authorization, session_token)
    from .services.nutrition import day_payload

    if date_value:
        parse_date(date_value)
    return day_payload(habitflow.get_user(user_id), date_value or habitflow.today_key())


@app.get("/api/nutrition/summary")
def nutrition_summary(
    from_date: str = Query(default="", alias="from", max_length=10),
    to_date: str = Query(default="", alias="to", max_length=10),
    days: int = Query(default=30, ge=1, le=365),
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Real per-day nutrition totals over a range, for the Analytics tab."""
    user_id = require_registered_user(user_id, authorization, session_token)
    from .services.nutrition import range_summary

    end = parse_date(to_date) if to_date else date.fromisoformat(habitflow.today_key())
    start = parse_date(from_date) if from_date else end - timedelta(days=days - 1)
    if start > end:
        start, end = end, start
    return range_summary(habitflow.get_user(user_id), start.isoformat(), end.isoformat())


@app.get("/api/nutrition/profile")
def nutrition_profile(user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Nutrition profile, or null when onboarding has not been completed."""
    user_id = require_registered_user(user_id, authorization, session_token)
    from .services.nutrition import profile_payload

    return {"profile": profile_payload(habitflow.get_user(user_id))}


@app.put("/api/nutrition/profile")
def save_nutrition_profile(payload: NutritionProfilePayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Save the profile and derive the calorie target (Mifflin-St Jeor + TDEE)."""
    user_id = require_registered_user(user_id, authorization, session_token)
    from .services.nutrition import save_profile

    try:
        profile = save_profile(habitflow.get_user(user_id), payload.model_dump())
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    habitflow.save_data(habitflow.data)
    return {"ok": True, "profile": profile}


@app.post("/api/nutrition/weight")
def log_nutrition_weight(payload: NutritionWeightPayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_registered_user(user_id, authorization, session_token)
    from .services.nutrition import log_weight

    try:
        entry = log_weight(habitflow.get_user(user_id), payload.weight_kg, day=payload.date)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    habitflow.save_data(habitflow.data)
    return {"ok": True, "entry": entry}


@app.post("/api/nutrition/water")
def log_nutrition_water(payload: NutritionWaterPayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_registered_user(user_id, authorization, session_token)
    from .services.nutrition import add_water

    if payload.date:
        parse_date(payload.date)
    total = add_water(habitflow.get_user(user_id), payload.ml, day=payload.date or habitflow.today_key())
    habitflow.save_data(habitflow.data)
    return {"ok": True, "water_ml": total, "date": payload.date or habitflow.today_key()}


@app.post("/api/nutrition/entries")
def create_nutrition_entry(payload: NutritionEntryPayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_registered_user(user_id, authorization, session_token)
    from .services.nutrition import add_entry

    if payload.date:
        parse_date(payload.date)
    entry = add_entry(habitflow.get_user(user_id), food_id=payload.food_id, meal=payload.meal, quantity=payload.quantity, unit=payload.unit, day=payload.date or habitflow.today_key())
    habitflow.save_data(habitflow.data)
    return {"ok": True, "entry": entry}


@app.patch("/api/nutrition/entries/{entry_id}")
def update_nutrition_entry(entry_id: str, payload: NutritionEntryUpdatePayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_registered_user(user_id, authorization, session_token)
    from .services.nutrition import update_entry

    entry = update_entry(habitflow.get_user(user_id), entry_id, quantity=payload.quantity, unit=payload.unit)
    if entry is None:
        raise HTTPException(status_code=404, detail="ثبت غذا پیدا نشد.")
    habitflow.save_data(habitflow.data)
    return {"ok": True, "entry": entry}


@app.delete("/api/nutrition/entries/{entry_id}")
def delete_nutrition_entry(entry_id: str, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_registered_user(user_id, authorization, session_token)
    from .services.nutrition import delete_entry

    if not delete_entry(habitflow.get_user(user_id), entry_id):
        raise HTTPException(status_code=404, detail="ثبت غذا پیدا نشد.")
    habitflow.save_data(habitflow.data)
    return {"ok": True}


@app.put("/api/nutrition/targets")
def update_nutrition_targets(payload: NutritionTargetsPayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_registered_user(user_id, authorization, session_token)
    from .services.nutrition import update_targets

    targets = update_targets(habitflow.get_user(user_id), payload.model_dump())
    habitflow.save_data(habitflow.data)
    return {"ok": True, "targets": targets}


@app.post("/api/nutrition/favorites/{food_id}")
def set_nutrition_favorite(food_id: str, value: bool = Query(default=True), user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_registered_user(user_id, authorization, session_token)
    from .services.nutrition import toggle_favorite

    favorite = toggle_favorite(habitflow.get_user(user_id), food_id, value)
    habitflow.save_data(habitflow.data)
    return {"ok": True, "favorite": favorite}


@app.get("/api/achievements")
def get_achievements(user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Achievement vault with server-computed progress (backend authoritative).

    Progress for locked achievements is derived from the SAME evaluation
    context the unlock engine uses — the frontend never guesses rewards.
    """
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .domain import achievements as ach

    user = habitflow.get_user(user_id)
    today = date.fromisoformat(habitflow.today_key())
    checkin = habitflow_streaks_checkin(user, today)
    perfect = habitflow_streaks_perfect(user, today)
    stats = user.get("stats", {})
    context = ach.build_context(
        total_xp=int(user.get("xp_total", 0)),
        user_stats=stats,
        habit_best_streak=int(stats.get("best_habit_streak", 0)),
        checkin=checkin,
        perfect=perfect,
        habits_completed_total=habitflow.habits_completed_total(str(user_id)),
        **ach.activity_totals(user),
    )
    return {
        "achievements": ach.public_view_with_context(user, context),
        "categories": ach.CATEGORY_LABELS,
        "unlocked_count": len(user.get("achievements", {})),
        "total_xp_available": sum(int(a.get("xp", 25)) for a in ach.ACHIEVEMENTS),
    }


def habitflow_streaks_checkin(user: dict[str, Any], today: date) -> dict[str, int]:
    from .domain import streaks as streaks_domain

    return streaks_domain.checkin_summary(user.get("days", {}), today)


def habitflow_streaks_perfect(user: dict[str, Any], today: date) -> dict[str, int]:
    from .domain import streaks as streaks_domain

    return streaks_domain.perfect_summary(user.get("days", {}), today)


# ============================================================
# CHALLENGES (unified view of every real challenge source)
# ============================================================

def _season_status(season: dict[str, Any], today: date) -> str:
    """Upcoming / active / completed derived from the stored season dates."""
    start = season.get("start_date")
    end = season.get("end_date")
    if isinstance(start, str) and start and today < date.fromisoformat(start[:10]):
        return "upcoming"
    if isinstance(end, str) and end and today > date.fromisoformat(end[:10]):
        return "completed"
    return "active"


@app.get("/api/challenges")
def get_challenges(user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Single source of truth for the Challenges page.

    Sources are explicit and labelled:
      - official: HabitFlow weekly challenge (deterministic pool) + season
      - group: real accountability groups the user belongs to
    No external/fake providers are claimed.
    """
    user_id = require_authenticated_user(user_id, authorization, session_token)
    uid = str(user_id)
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    today = date.fromisoformat(habitflow.today_key())

    from .services.progression import (
        WEEKLY_XP_REWARD,
        WEEKLY_CATEGORY,
        current_season,
        ensure_current_season,
        extra_challenge_progress,
        season_standings,
        season_xp_for,
        week_bounds,
        weekly_participants,
        weekly_progress,
    )

    ensure_current_season(habitflow.data, today)

    official: list[dict[str, Any]] = []
    weekly = weekly_progress(user, today)
    week_start = weekly.get("window_start") or None
    w_start, w_end = week_bounds(today)
    official.append({
        "id": f"weekly:{weekly['week']}",
        "source": "official",
        "category": WEEKLY_CATEGORY.get(weekly["key"], "consistency"),
        "title": weekly["title"],
        "description": weekly["description"],
        "duration_days": 7,
        "start_date": week_start or w_start.isoformat(),
        "end_date": w_end.isoformat(),
        "goal": weekly["description"],
        "progress": weekly["progress"],
        "target": weekly["target"],
        "unit": "روز",
        "xp_reward": WEEKLY_XP_REWARD,
        "participant_count": weekly_participants(habitflow.data, w_start, w_end),
        "status": "completed" if weekly["done"] else "active",
        "claimed": weekly["claimed"],
    })

    # Computed focus/study/health challenges (Section 9.10 categories) —
    # progress comes from the same immutable records the activity views use.
    from .domain.xp import UserXPAccessor as _UserXPAccessor

    _xp = _UserXPAccessor(user)
    from .services.progression import iso_week_key as _iso_week_key

    _week = _iso_week_key(today)
    for item in extra_challenge_progress(user, today):
        official.append({
            "id": f"extra:{item['key']}",
            "source": "official",
            "category": item["category"],
            "title": item["title"],
            "description": item["description"],
            "duration_days": item["duration_days"],
            "start_date": item["start_date"],
            "end_date": item["end_date"],
            "goal": item["goal"],
            "progress": item["progress"],
            "target": item["target"],
            "unit": item["unit"],
            "xp_reward": item["xp"],
            "status": "completed" if item["done"] else "active",
            "claimed": _xp.has_context(f"challenge:{item['key']}:{_week}:{uid}"),
        })

    season = current_season(habitflow.data)
    if isinstance(season, dict):
        _rows_all, rows_top = season_standings(habitflow.data, limit=10)
        my_row = next((r for r in rows_top if r["uid"] == uid), None)
        official.append({
            "id": f"season:{season['id']}",
            "source": "official",
            "category": "community",
            "title": season.get("title", ""),
            "description": "فصل رقابت سراسری — امتیاز این فصل جداگانه جمع می‌شود و در پایان، نشان‌های ویژه می‌گیرد.",
            "duration_days": 30,
            "start_date": season.get("start_date"),
            "end_date": season.get("end_date"),
            "goal": "بالاترین امتیاز فصل",
            "progress": season_xp_for(user, season["id"]),
            "target": None,
            "xp_reward": 0,
            "participant_count": len(rows_top),
            "status": _season_status(season, today),
            "rank": my_row["rank"] if my_row else None,
            "top": [{"rank": r["rank"], "name": r["name"], "xp": r["xp"]} for r in rows_top[:5]],
        })

    # group challenges: only REAL groups the user is an active member of
    groups_out: list[dict[str, Any]] = []
    from .services.groups import active_members, member_lookup_keys, resolve_member

    my_keys = member_lookup_keys(uid, user)
    for gid, group in habitflow.data.get("groups", {}).items():
        if not isinstance(group, dict):
            continue
        _gkey, member = resolve_member(group, uid, user)
        if member is None:
            continue
        day = (group.get("days") or {}).get(today.isoformat()) or {}
        subs = day.get("submissions", {})
        members = active_members(group)
        submitted_today = any(k in subs for k in my_keys)
        streak = int(member.get("miss_streak", 0))
        avatars = []
        for member_uid in list(members)[:4]:
            member_user = habitflow.data.get("users", {}).get(member_uid)
            if isinstance(member_user, dict):
                avatars.append({
                    "name": habitflow.resolved_display_name(member_user) or f"کاربر {member_uid}",
                    "photo_url": _avatar_proxy_url(member_user, member_uid),
                })
        groups_out.append({
            "id": str(gid),
            "source": "group",
            "category": "community",
            "title": group.get("title", "") or "گروه بدون نام",
            "description": "چک‌این روزانه قبل از ددلاین گروه",
            "deadline": group.get("deadline"),
            "timezone": group.get("timezone"),
            "member_count": len(members),
            "participant_count": len(members),
            "participant_avatars": avatars,
            "submitted_today": len(subs),
            "my_submitted": submitted_today,
            "status": "active" if group.get("active") else "ended",
        })
        _ = streak

    return {"official": official, "groups": groups_out}


@app.get("/api/xp/history")
def get_xp_history(limit: int = Query(default=20, ge=1, le=100), user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .domain.xp import UserXPAccessor

    user = habitflow.get_user(user_id)
    accessor = UserXPAccessor(user)
    return {"events": accessor.history(limit), "total": accessor.total()}


@app.get("/api/analytics")
def get_analytics(days: int = Query(default=180, ge=7, le=365), user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Real per-day aggregates for the activity heatmap and trend charts."""
    user_id = require_authenticated_user(user_id, authorization, session_token)
    user = habitflow.get_user(user_id)
    today = date.fromisoformat(habitflow.today_key())
    start = today - timedelta(days=days - 1)

    day_rows = []
    for offset in range(days):
        target = start + timedelta(days=offset)
        key = target.isoformat()
        day = user.get("days", {}).get(key) or {}
        snapshot = day.get("habit_snapshot", []) if isinstance(day, dict) else []
        done_ids = {str(i) for i in (day.get("completed_habits", []) or [])}
        completed = sum(1 for h in snapshot if str(h.get("id")) in done_ids)
        total = len(snapshot)
        checklist = day.get("checklist", []) if isinstance(day, dict) else []
        checklist_done = sum(1 for item in checklist if item.get("done"))
        day_rows.append({
            "date": key,
            "completed": completed,
            "total": total,
            "checklist_done": checklist_done,
            "checklist_total": len(checklist),
            "perfect": bool(total > 0 and completed == total),
            "submitted": bool(day.get("submitted")) if isinstance(day, dict) else False,
            "xp_gained": int((user.get("xp_by_date", {}) or {}).get(key, 0)),
        })

    # per-habit completion rates over the window
    habit_rates = []
    for habit in user.get("habits", []):
        if not habit.get("active", True):
            continue
        habit_id = str(habit["id"])
        relevant = 0
        completed_count = 0
        for row in day_rows:
            day = user.get("days", {}).get(row["date"]) or {}
            snap_ids = {str(h.get("id")) for h in (day.get("habit_snapshot", []) or [])}
            if habit_id not in snap_ids:
                continue
            relevant += 1
            if habit_id in {str(i) for i in (day.get("completed_habits", []) or [])}:
                completed_count += 1
        streaks = habitflow.habit_streaks(user_id, habit_id)
        habit_rates.append({
            "id": habit_id,
            "name": habit.get("name", ""),
            "relevant_days": relevant,
            "completed": completed_count,
            "rate": round(completed_count / relevant * 100) if relevant else 0,
            "streak_current": streaks["current"],
            "streak_best": streaks["best"],
        })
    habit_rates.sort(key=lambda item: item["rate"], reverse=True)

    submitted_rows = [row for row in day_rows if row["submitted"]]
    return {
        "days": day_rows,
        "habits": habit_rates,
        "summary": {
            "best_habit": habit_rates[0]["name"] if habit_rates else None,
            "worst_habit": habit_rates[-1]["name"] if habit_rates else None,
            "active_streak": len([r for r in day_rows if r["completed"] > 0]),
            "submission_rate": round(len(submitted_rows) / days * 100),
        },
    }


def _user_group_or_403(chat_id: str, user_id: Any) -> dict[str, Any]:
    from .services.groups import get_group, resolve_member

    group = get_group(habitflow.data, chat_id)
    if group is None:
        raise HTTPException(status_code=404, detail="Group not found.")
    _key, member = resolve_member(group, user_id, habitflow.get_user(str(user_id)))
    if member is None:
        raise HTTPException(status_code=403, detail="You are not a member of this group.")
    return group


@app.get("/api/groups")
def get_my_groups(user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Groups the authenticated user belongs to — participation data only."""
    user_id = require_authenticated_user(user_id, authorization, session_token)
    uid = str(user_id)
    user = habitflow.get_user(user_id)
    result = []
    from .services.groups import (
        active_members, local_today, member_lookup_keys, member_role,
        minutes_until_deadline, now_in_group, resolve_member,
    )

    keys = member_lookup_keys(uid, user)
    for group in habitflow.data.get("groups", {}).values():
        if not isinstance(group, dict):
            continue
        _key, member = resolve_member(group, uid, user)
        if member is None:
            continue
        now_local = now_in_group(group)
        day_key = local_today(group, now_local).isoformat()
        day = (group.get("days") or {}).get(day_key) or {}
        subs = day.get("submissions", {})
        rows = []
        for other_uid, other_member in active_members(group).items():
            sub = subs.get(other_uid)
            rows.append({
                "name": (other_member.get("username") and f"@{other_member['username']}") or other_member.get("first_name", ""),
                "uid": str(other_uid)[:4] + "…",
                "submitted": bool(sub),
                "early": bool(sub and sub.get("early")),
                "at": (sub or {}).get("at"),
                "is_me": str(other_uid) in keys,
            })
        result.append({
            "id": group["id"],
            "title": group.get("title", ""),
            "description": group.get("description") or None,
            "timezone": group.get("timezone"),
            "deadline": group.get("deadline"),
            "minutes_left": round(minutes_until_deadline(group, now_local)),
            "my_submitted": any(k in subs for k in keys),
            "member_count": len(active_members(group)),
            "current_user_role": member_role(member),
            "today": rows,
        })
    return {"groups": result}


@app.get("/api/groups/{chat_id}")
def get_group_detail(chat_id: str, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    group = _user_group_or_403(chat_id, user_id)
    from .services.groups import active_members, leaderboard

    uid = str(user_id)
    from .services.groups import member_lookup_keys, member_role, resolve_member

    keys = member_lookup_keys(uid, habitflow.get_user(user_id))
    _my_key, my_member = resolve_member(group, uid, habitflow.get_user(user_id))
    members = []
    for member_id, member in active_members(group).items():
        members.append({
            "user_id": member_id,
            "name": member.get("first_name") or (f"@{member['username']}" if member.get("username") else "عضو گروه"),
            "role": member_role(member),
            "joined_at": member.get("joined_at"),
            "is_current_user": str(member_id) in keys,
            "telegram_user_id": str(member_id) if str(member_id).isdigit() else None,
        })
    recent_days = []
    for day_key, day in sorted((group.get("days", {}) or {}).items(), reverse=True)[:14]:
        submissions = day.get("submissions", {}) or {}
        recent_days.append({
            "date": day_key,
            "submitted": len(submissions),
            "expected": len(active_members(group)),
            "champion": day.get("champion_uid"),
        })
    today = date.fromisoformat(habitflow.today_key())
    current_day = (group.get("days", {}) or {}).get(today.isoformat()) or {}
    current_submissions = current_day.get("submissions", {}) or {}
    return {
        "group": {
            "id": str(group.get("id", chat_id)),
            "title": group.get("title", ""),
            "description": group.get("description") or None,
            "timezone": group.get("timezone"),
            "deadline": group.get("deadline"),
            "active": bool(group.get("active", True)),
            "member_count": len(members),
            "current_user_role": member_role(my_member),
            "telegram_linked": bool(group.get("telegram_chat_id")),
            "telegram_chat_id": group.get("telegram_chat_id") or None,
        },
        "members": members,
        "activity": recent_days,
        "leaderboard": leaderboard(habitflow.data, group, "all", today_key=habitflow.today_key()),
        "challenges": [{
            "id": str(group.get("id", chat_id)),
            "title": group.get("title") or "چالش گروهی",
            "description": "چک‌این روزانه گروه",
            "goal_value": 1,
            "progress_value": 1 if any(k in current_submissions for k in keys) else 0,
            "status": "active" if group.get("active", True) else "completed",
            "participant_count": len(members),
        }],
        "settings": {"timezone": group.get("timezone"), "deadline": group.get("deadline")},
    }


@app.get("/api/groups/{chat_id}/leaderboard")
def get_group_leaderboard(chat_id: str, period: str = Query(default="all"), user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    if period not in ("today", "week", "month", "all"):
        raise HTTPException(status_code=400, detail="Invalid period.")
    group = _user_group_or_403(chat_id, user_id)
    from .services.groups import format_leaderboard, leaderboard

    rows = leaderboard(habitflow.data, group, period, today_key=habitflow.today_key())
    return {
        "period": period,
        "title": group.get("title", ""),
        "rows": [
            {
                "rank": row["rank"], "name": row["name"], "xp_gained": row["xp_gained"],
                "xp_total": row["xp_total"], "streak": row["checkin_streak"],
            }
            for row in rows
        ],
        "text": format_leaderboard(habitflow.data, group, period, today_key=habitflow.today_key()),
    }


class GroupUpdatePayload(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=400)
    timezone: str | None = Field(default=None, max_length=40)
    deadline: str | None = Field(default=None, max_length=5)
    active: bool | None = None


class GroupMemberRolePayload(BaseModel):
    role: Literal["admin", "member"]


def _group_role_or_403(chat_id: str, user_id: int | str, minimum: str) -> tuple[dict[str, Any], dict[str, Any]]:
    """Resolve the group and re-check the caller's role SERVER-SIDE.

    Membership resolves through the explicit Telegram linking table
    (``email_auth.telegram_linked_id``), never through a client flag.
    """
    from .services.groups import get_group, has_role, resolve_member

    group = get_group(habitflow.data, chat_id)
    _key, member = resolve_member(group, user_id, habitflow.get_user(str(user_id))) if group else (None, None)
    if group is None or member is None:
        raise HTTPException(status_code=403, detail="عضو فعال این گروه نیستی.")
    if not has_role(member, minimum):
        raise HTTPException(status_code=403, detail="این عملیات نیاز به دسترسی بالاتری دارد.")
    return group, member


@app.patch("/api/groups/{chat_id}")
def update_group(chat_id: str, payload: GroupUpdatePayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Rename / edit a group. Requires the admin role, re-checked server-side."""
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.groups import parse_hhmm

    group, _member = _group_role_or_403(chat_id, user_id, "admin")
    if payload.title is not None:
        group["title"] = payload.title.strip()[:80]
    if payload.description is not None:
        group["description"] = payload.description.strip()[:400]
    if payload.timezone is not None:
        group["timezone"] = payload.timezone.strip()[:40]
    if payload.deadline is not None:
        group["deadline"] = parse_hhmm(payload.deadline, str(group.get("deadline") or "23:00"))
    if payload.active is not None:
        group["active"] = bool(payload.active)
    habitflow.save_data(habitflow.data)
    return {"ok": True, "group": {"id": str(group.get("id", chat_id)), "title": group.get("title", ""), "active": bool(group.get("active", True))}}


@app.post("/api/groups/{chat_id}/members/{target_uid}/role")
def set_group_member_role(chat_id: str, target_uid: str, payload: GroupMemberRolePayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Promote/demote. Only the owner may change admin roles; nobody self-promotes."""
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.groups import member_role

    group, _caller = _group_role_or_403(chat_id, user_id, "owner")
    if str(target_uid) == str(user_id):
        raise HTTPException(status_code=403, detail="نمی‌توانی نقش خودت را تغییر بدهی.")
    target = (group.get("members", {}) or {}).get(str(target_uid))
    if not isinstance(target, dict) or target.get("status") != "active":
        raise HTTPException(status_code=404, detail="عضو پیدا نشد.")
    target["role"] = member_role({**target, "role": payload.role})
    if member_role(target) != "admin":
        target["role"] = "member"
    habitflow.save_data(habitflow.data)
    return {"ok": True, "user_id": str(target_uid), "role": target["role"]}


@app.delete("/api/groups/{chat_id}/members/{target_uid}")
def remove_group_member(chat_id: str, target_uid: str, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Remove a member. Owner or admin may do this; a member may remove nobody."""
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.groups import member_role, remove_member

    group, _caller = _group_role_or_403(chat_id, user_id, "admin")
    if str(target_uid) == str(user_id):
        raise HTTPException(status_code=403, detail="نمی‌توانی خودت را حذف کنی.")
    target = (group.get("members", {}) or {}).get(str(target_uid))
    if isinstance(target, dict) and member_role(target) == "owner":
        # The owner can never be removed — there is no ownership-transfer flow.
        raise HTTPException(status_code=403, detail="مالک گروه را نمی‌توان حذف کرد.")
    if not remove_member(group, target_uid):
        raise HTTPException(status_code=404, detail="عضو پیدا نشد.")
    habitflow.save_data(habitflow.data)
    return {"ok": True}


# ============================================================
# SPACES API — per-group focus rooms (docs/SPACES_RESEARCH.md)
# ============================================================


class SpaceTimerPayload(BaseModel):
    action: Literal["start", "stop"]
    length_min: Optional[int] = None


class SpaceMessagePayload(BaseModel):
    text: str = Field(default="", max_length=600)


def _space_identity(chat_id: str, user_id: Any) -> tuple[str, str, str]:
    """Authorize a room request; return (group title, caller key, display name)."""
    from .services.groups import active_members, display_name, member_lookup_keys

    group = _user_group_or_403(chat_id, user_id)
    uid = str(user_id)
    members = active_members(group)
    keys = member_lookup_keys(uid, habitflow.get_user(uid))
    found = next((key for key in keys if key in members), None)
    if found is not None:
        name = display_name(members[found], found)
    else:
        name = (habitflow.get_user(uid).get("display_name") or "").strip() or "عضو گروه"
    return str(group.get("title") or "اتاق تمرکز"), found or uid, name


def _raise_space(error: Any) -> None:
    raise HTTPException(status_code=error.code, detail=error.detail)


@app.get("/api/spaces/{chat_id}")
def get_space_room(chat_id: str, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """REST snapshot — also the degraded fallback when the WebSocket is blocked."""
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services import spaces

    title, ukey, _name = _space_identity(chat_id, user_id)
    return spaces.service.snapshot(chat_id, ukey, title=title)


@app.post("/api/spaces/{chat_id}/heartbeat")
def heartbeat_space_room(chat_id: str, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services import spaces

    title, ukey, name = _space_identity(chat_id, user_id)
    spaces.service.touch(chat_id, ukey, name)
    return spaces.service.snapshot(chat_id, ukey, title=title)


@app.post("/api/spaces/{chat_id}/leave")
def leave_space_room(chat_id: str, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services import spaces

    title, ukey, _name = _space_identity(chat_id, user_id)
    spaces.service.leave(chat_id, ukey)
    return spaces.service.snapshot(chat_id, ukey, title=title)


@app.post("/api/spaces/{chat_id}/timer")
def space_room_timer(chat_id: str, payload: SpaceTimerPayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services import spaces

    title, ukey, name = _space_identity(chat_id, user_id)
    try:
        if payload.action == "start":
            spaces.service.start_timer(chat_id, ukey, name, int(payload.length_min or 0))
        else:
            spaces.service.stop_timer(chat_id)
    except spaces.SpaceError as error:
        _raise_space(error)
    return spaces.service.snapshot(chat_id, ukey, title=title)


@app.post("/api/spaces/{chat_id}/messages")
def space_room_message(chat_id: str, payload: SpaceMessagePayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services import spaces

    title, ukey, name = _space_identity(chat_id, user_id)
    try:
        spaces.service.add_message(chat_id, ukey, name, payload.text)
    except spaces.SpaceError as error:
        _raise_space(error)
    return spaces.service.snapshot(chat_id, ukey, title=title)


@app.websocket("/api/spaces/ws/{chat_id}")
async def spaces_room_socket(websocket: WebSocket, chat_id: str) -> None:
    """Room socket: heartbeat + live snapshot stream (single process, in-memory).

    The server loop ticks every 0.75s: refreshes the caller's presence and
    pushes a snapshot whenever the room version moved (timer/chat/presence).
    Incoming frames are the same small commands as the REST endpoints.
    """
    from .services import spaces

    viewer = _user_from_session(websocket.cookies.get(SESSION_COOKIE))
    if viewer is None:
        await websocket.close(code=4401)
        return
    try:
        title, ukey, name = _space_identity(chat_id, viewer)
    except HTTPException as exc:
        await websocket.close(code=4403 if exc.status_code == 403 else 4404)
        return
    await websocket.accept()
    spaces.service.touch(chat_id, ukey, name, ws=True)
    sent_version = -1
    try:
        while True:
            event: Any = None
            try:
                event = await asyncio.wait_for(websocket.receive_json(), timeout=0.75)
            except asyncio.TimeoutError:
                event = None
            except WebSocketDisconnect:
                break
            except Exception:
                event = None  # malformed frame — ignore; the heartbeat still runs
            spaces.service.touch(chat_id, ukey, name, ws=True)
            if isinstance(event, dict):
                kind = event.get("type")
                try:
                    if kind == "timer" and event.get("action") == "start":
                        spaces.service.start_timer(chat_id, ukey, name, int(event.get("length_min") or 0))
                    elif kind == "timer" and event.get("action") == "stop":
                        spaces.service.stop_timer(chat_id)
                    elif kind == "message":
                        spaces.service.add_message(chat_id, ukey, name, str(event.get("text") or ""))
                    elif kind == "leave":
                        spaces.service.leave(chat_id, ukey)
                        break
                except spaces.SpaceError as error:
                    await websocket.send_json({"type": "error", "code": error.code, "detail": error.detail})
                except (TypeError, ValueError):
                    pass
            snapshot = spaces.service.snapshot(chat_id, ukey, title=title)
            if snapshot["version"] != sent_version:
                sent_version = snapshot["version"]
                await websocket.send_json({"type": "snapshot", **snapshot})
    except WebSocketDisconnect:
        pass
    finally:
        spaces.service.release_ws(chat_id, ukey)


# ============================================================
# PERSONAL GROWTH OS API
# ============================================================

@app.get("/api/activity")
def get_activity(
    days: int = Query(default=365, ge=7, le=365),
    range_name: str = Query(default="all", alias="range"),
    from_date: Optional[str] = Query(default=None, alias="from", max_length=10),
    to_date: Optional[str] = Query(default=None, alias="to", max_length=10),
    types: str = Query(default="", max_length=120),
    cursor: str = Query(default="", max_length=40),
    event_limit: int = Query(default=50, ge=1, le=100),
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Return the existing score rows plus a bounded, derived event feed."""
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.activity import aggregate_days, activity_summary, event_page

    uid = str(user_id)
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    today = date.fromisoformat(habitflow.today_key())
    rows = aggregate_days(user, days, today)
    start = parse_date(from_date) if from_date else None
    end = parse_date(to_date) if to_date else None
    if range_name == "today":
        start = end = today
    elif range_name == "yesterday":
        start = end = today - timedelta(days=1)
    elif range_name == "week":
        start, end = today - timedelta(days=6), today
    elif range_name == "month":
        start, end = today - timedelta(days=29), today
    elif range_name not in ("all", "custom"):
        raise HTTPException(status_code=400, detail="Invalid activity range.")
    if start and end and start > end:
        raise HTTPException(status_code=400, detail="Invalid activity date range.")
    allowed_types = {"focus", "habit", "checklist", "calorie", "achievement", "challenge", "group"}
    requested_types = {item.strip() for item in types.split(",") if item.strip()}
    if requested_types - allowed_types:
        raise HTTPException(status_code=400, detail="Invalid activity type.")
    # The cursor is either a keyset pair ("<occurredAt>|<id>") or the legacy
    # "offset:N" form; validation of the keyset shape happens in event_page.
    if cursor.startswith("offset:"):
        try:
            offset = int(cursor.split(":", 1)[1])
            if offset < 0:
                raise ValueError
        except (TypeError, ValueError) as error:
            raise HTTPException(status_code=400, detail="Invalid activity cursor.") from error
    else:
        offset = 0
    events, next_cursor = event_page(
        user, habitflow.data, today=today, user_id=uid,
        from_date=start, to_date=end, types=requested_types or None,
        limit=event_limit, offset=offset, cursor=cursor or None,
    )
    return {
        "days": rows,
        "summary": activity_summary(rows, today),
        "today": rows[-1] if rows else None,
        "events": events,
        "next_cursor": next_cursor,
    }


@app.get("/api/calendar/history")
def get_calendar_history(days: int = Query(default=400, ge=30, le=3650), user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Return the real per-day snapshot for Calendar heatmaps (Section 9.13).

    Besides habit completion each row carries the compact indicators the day
    cells need — focus minutes, checklist progress, calorie balance — read from
    historical records only, never from a derived "current state".
    """
    user_id = require_authenticated_user(user_id, authorization, session_token)
    user = habitflow.get_user(user_id)
    today = date.fromisoformat(habitflow.today_key())
    start = today - timedelta(days=days - 1)

    focus_by_day: dict[str, int] = {}
    for session in user.get("focus_sessions", []):
        if not isinstance(session, dict) or session.get("status") in {"active", "paused"}:
            continue
        session_day = str(session.get("date", ""))[:10]
        if session_day:
            focus_by_day[session_day] = focus_by_day.get(session_day, 0) + int(session.get("minutes", 0) or 0)

    eaten_by_day: dict[str, int] = {}
    nutrition = user.get("nutrition") if isinstance(user.get("nutrition"), dict) else {}
    for entry in nutrition.get("entries", []):
        if not isinstance(entry, dict):
            continue
        entry_day = str(entry.get("date", ""))[:10]
        if entry_day:
            eaten_by_day[entry_day] = eaten_by_day.get(entry_day, 0) + int(entry.get("calories", 0) or 0)
    target_calories = int((nutrition.get("targets") or {}).get("calories", 0) or 0) or None

    rows: list[dict[str, Any]] = []
    habit_catalog: dict[str, dict[str, Any]] = {}
    for offset in range(days):
        target = start + timedelta(days=offset)
        key = target.isoformat()
        day = user.get("days", {}).get(key)
        day = day if isinstance(day, dict) else {}
        snapshot = day.get("habit_snapshot") or []
        completed_ids = {str(item) for item in day.get("completed_habits", [])}
        habits = []
        for habit in snapshot:
            habit_id = str(habit.get("id"))
            item = {
                "id": habit_id,
                "name": habit.get("name", ""),
                "icon": habit.get("icon", ""),
                "color": habit.get("color", ""),
                "completed": habit_id in completed_ids,
            }
            habits.append(item)
            habit_catalog[habit_id] = {key: value for key, value in item.items() if key != "completed"}
        checklist_items = day.get("checklist")
        checklist = None
        if isinstance(checklist_items, list) and checklist_items:
            checklist = {
                "done": sum(1 for item in checklist_items if isinstance(item, dict) and item.get("done")),
                "total": len(checklist_items),
            }
        rows.append({
            "date": key,
            "completed": sum(1 for item in habits if item["completed"]),
            "total_habits": len(habits),
            "habits": habits,
            "focus_minutes": focus_by_day.get(key, 0),
            "checklist": checklist,
            "calories": {"eaten": eaten_by_day[key], "target": target_calories} if key in eaten_by_day else None,
        })
    metrics = {
        habit_id: habitflow.habit_streaks(user_id, habit_id)
        for habit_id in habit_catalog
    }
    return {
        "today": today.isoformat(),
        "days": rows,
        "habits": list(habit_catalog.values()),
        "metrics": metrics,
    }


@app.get("/api/leaderboard")
def get_leaderboard(
    period: str = Query(default="all"),
    scope: str = Query(default="global"),
    limit: int = Query(default=50, ge=1, le=200),
    window: int = Query(default=2, ge=0, le=10),
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Windowed XP leaderboard (global / friends / group).

    Only the pinned top 3 plus a bounded window around the current user are
    returned; the full table is never serialized (Section 9.9, Section 20).
    """
    current_uid = str(require_authenticated_user(user_id, authorization, session_token))
    from .domain import levels as _levels

    if scope not in {"global", "friends", "group"}:
        raise HTTPException(status_code=400, detail="Invalid leaderboard scope.")
    today = date.fromisoformat(habitflow.today_key())
    if period == "today":
        start = today
    elif period == "week":
        start = today - timedelta(days=6)
    elif period == "month":
        start = today - timedelta(days=29)
    else:
        start = None

    # Scope narrows the candidate set before scoring. "Friends" means direct
    # friendships plus users who share a real group with the requester — never
    # a client-supplied id list.
    allowed: set[str] | None = None
    if scope in {"friends", "group"}:
        allowed = {current_uid}
        from .services import friends as friends_service
        allowed.update(friends_service.friend_ids(habitflow.data, current_uid))
        for group in habitflow.data.get("groups", {}).values():
            if not isinstance(group, dict):
                continue
            members = group.get("members") or {}
            member = members.get(current_uid)
            if not isinstance(member, dict) or member.get("status") != "active":
                continue
            allowed.update(str(uid) for uid, row in members.items()
                           if isinstance(row, dict) and row.get("status") == "active")

    rows: list[dict[str, Any]] = []
    for uid, user in habitflow.data.get("users", {}).items():
        if not isinstance(user, dict):
            continue
        if allowed is not None and str(uid) not in allowed:
            continue
        # Section 0.6: a deleted or merged account is excluded from ranking
        # outright — never merely relabelled, and never allowed to hold a seat.
        if habitflow.is_deleted_account(user):
            continue
        if start is not None:
            xp = sum(
                int(user.get("xp_by_date", {}).get((start + timedelta(days=i)).isoformat(), 0) or 0)
                for i in range((today - start).days + 1)
            )
        else:
            xp = int(user.get("xp_total", 0))
        if xp <= 0 and period != "all":
            continue
        name = habitflow.resolved_display_name(user) or f"کاربر {uid}"
        profile = _levels.level_progress(int(user.get("xp_total", 0)))
        rows.append({
            "user_id": str(uid),
            "name": name,
            "username": user.get("username") or None,
            "photo_url": _avatar_proxy_url(user, uid),
            "level": profile["level"],
            "title": profile["title"],
            "emoji": profile["emoji"],
            "xp": xp,
            "total_xp": int(user.get("xp_total", 0)),
            "streak": int(user.get("checkin_streak_current", 0) or 0),
        })

    rows.sort(key=lambda r: -r["xp"])
    ranked = [{**row, "rank": index + 1} for index, row in enumerate(rows)]
    current = next((row for row in ranked if row["user_id"] == current_uid), None)
    current_index = next((index for index, row in enumerate(ranked) if row["user_id"] == current_uid), None)

    # A podium seat must be earned. Zero-score rows stay ranked (a 0-XP viewer
    # can still find their own position on the all-time board) but are never
    # pinned above the fold, and an all-zero board renders the empty state
    # instead of a podium of zeroes (Section 9.9 / the "podium with no ranked
    # rows" finding).
    scored = [row for row in ranked if row["xp"] > 0]
    top3 = scored[:3]
    if not scored:
        context: list[dict[str, Any]] = []
    else:
        # Pinned top 3, plus a window centred on the viewer when they sit
        # outside it (Section 9.9 windowing, Section 0.8 regression).
        pinned = {row["user_id"]: row for row in top3}
        if current_index is not None:
            for row in ranked[max(0, current_index - window): current_index + window + 1]:
                pinned[row["user_id"]] = row
        context = sorted(pinned.values(), key=lambda row: row["rank"])
    return {
        "period": period,
        "scope": scope,
        "top3": top3,
        "current": current,
        "window": context,
        "total_ranked": len(ranked),
    }


# ============================================================
# FRIENDS (direct account-to-account links)
# ============================================================

class FriendTargetPayload(BaseModel):
    user_id: str = Field(min_length=1, max_length=128)


class FriendRespondPayload(BaseModel):
    user_id: str = Field(min_length=1, max_length=128)
    accept: bool = True


class FriendInvitePayload(BaseModel):
    """rotate=true kills the previously shared link (revoke by replacement)."""
    rotate: bool = False


def _friend_summary(uid: Any) -> dict[str, Any] | None:
    """Public row for one account, or None when it must not be shown."""
    from .domain import levels as _levels

    key = str(uid)
    user = (habitflow.data.get("users") or {}).get(key)
    if not isinstance(user, dict) or habitflow.is_deleted_account(user):
        return None
    if user.get("guest") is True:
        return None
    profile = _levels.level_progress(int(user.get("xp_total", 0) or 0))
    return {
        "user_id": key,
        "name": habitflow.resolved_display_name(user) or f"کاربر {key}",
        "username": user.get("username") or None,
        "photo_url": _avatar_proxy_url(user, key),
        "level": profile["level"],
        "streak": int(user.get("checkin_streak_current", 0) or 0),
    }


def _friend_rows(uids: list[Any]) -> list[dict[str, Any]]:
    return [row for uid in uids if (row := _friend_summary(uid)) is not None]


@app.get("/api/friends")
def get_friends(
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """The signed-in user's friendships, split by state.

    Only the requester's own graph is ever returned — there is no endpoint
    that lists other people's friendships.
    """
    from .services import friends as friends_service
    from .services import kudos as kudos_service

    uid = require_registered_user(user_id, authorization, session_token)
    buckets = friends_service.lists(habitflow.data, uid)
    friends = _friend_rows(buckets["friends"])
    cheered = kudos_service.sent_today(habitflow.data, uid, habitflow.today_key())
    for row in friends:
        row["kudos_sent"] = row["user_id"] in cheered
    return {
        "friends": friends,
        "incoming": _friend_rows(buckets["incoming"]),
        "outgoing": _friend_rows(buckets["outgoing"]),
    }


@app.get("/api/friends/search")
def search_friends(
    q: str = Query(default="", max_length=80),
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Find real accounts by @username or display name — bounded and self-free.

    Matches are a case-insensitive substring test against the two public
    identity fields; deleted accounts, guests and the requester are excluded
    here rather than filtered by the caller.
    """
    from .services import friends as friends_service

    uid = str(require_registered_user(user_id, authorization, session_token))
    needle = q.strip().lstrip("@").casefold()
    if len(needle) < 2:
        return {"users": []}
    matches: list[dict[str, Any]] = []
    for key, user in (habitflow.data.get("users") or {}).items():
        if str(key) == uid or len(matches) >= 20:
            continue
        if not isinstance(user, dict) or habitflow.is_deleted_account(user):
            continue
        if user.get("guest") is True:
            continue
        username = str(user.get("username") or "").casefold()
        name = habitflow.resolved_display_name(user).casefold()
        if needle not in username and needle not in name:
            continue
        row = _friend_summary(key)
        if row is None:
            continue
        row.pop("_friends", None)
        row["relation"] = friends_service.relation(habitflow.data, uid, key)
        matches.append(row)
    return {"users": matches}


@app.post("/api/friends/request")
def post_friend_request(
    payload: FriendTargetPayload,
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    from .services import friends as friends_service

    uid = require_registered_user(user_id, authorization, session_token)
    target = str(payload.user_id).strip()
    user = (habitflow.data.get("users") or {}).get(target)
    if target == str(uid):
        raise HTTPException(status_code=400, detail="نمی‌توانی خودت را دوست اضافه کنی.")
    if not isinstance(user, dict) or habitflow.is_deleted_account(user) or user.get("guest") is True:
        raise HTTPException(status_code=404, detail="چنین کاربری پیدا نشد.")
    outcome = friends_service.send_request(habitflow.data, uid, target)
    habitflow.save_data(habitflow.data)
    return {"status": outcome}


@app.post("/api/friends/respond")
def post_friend_respond(
    payload: FriendRespondPayload,
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    from .services import friends as friends_service

    uid = require_registered_user(user_id, authorization, session_token)
    outcome = friends_service.respond(
        habitflow.data, responder=uid, requester=str(payload.user_id).strip(),
        accept=payload.accept,
    )
    if outcome == "not_found":
        raise HTTPException(status_code=404, detail="درخواستی برای پاسخ دادن وجود ندارد.")
    habitflow.save_data(habitflow.data)
    return {"status": outcome}


@app.delete("/api/friends/{target_uid}")
def delete_friend(
    target_uid: str,
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Unfriend, or withdraw a request in whichever direction it exists."""
    from .services import friends as friends_service

    uid = require_registered_user(user_id, authorization, session_token)
    target = target_uid.strip()
    if friends_service.remove_friend(habitflow.data, uid, target) == "removed":
        habitflow.save_data(habitflow.data)
        return {"status": "removed"}
    outcome = friends_service.cancel_request(habitflow.data, uid, target)
    if outcome == "not_found":
        raise HTTPException(status_code=404, detail="چنین رابطه‌ای بین شما دو نفر وجود ندارد.")
    habitflow.save_data(habitflow.data)
    return {"status": outcome}


@app.post("/api/friends/{target_uid}/kudos")
def post_friend_kudos(
    target_uid: str,
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Send one friend a daily kudos — delivered as an in-app notification.

    Only accepted friends can be cheered; the same pair is limited to once per
    day (Tehran day boundary), and the notification carries the recipient's
    real check-in streak when they have one.
    """
    from .services import friends as friends_service
    from .services import kudos as kudos_service
    from .services.personal_os import add_notification

    uid = require_registered_user(user_id, authorization, session_token)
    target = target_uid.strip()
    if target == str(uid):
        raise HTTPException(status_code=400, detail="نمی‌توانی به خودت آفرین بگویی.")
    users = habitflow.data.get("users") or {}
    target_user = users.get(target)
    if not isinstance(target_user, dict) or habitflow.is_deleted_account(target_user) or target_user.get("guest") is True:
        raise HTTPException(status_code=404, detail="چنین کاربری پیدا نشد.")
    if not friends_service.are_friends(habitflow.data, uid, target):
        raise HTTPException(status_code=403, detail="فقط به دوستانت می‌توانی آفرین بگویی.")

    outcome = kudos_service.record(habitflow.data, uid, target, today=habitflow.today_key())
    if outcome == "already":
        return {"status": "already"}

    sender_user = users.get(str(uid)) if isinstance(users.get(str(uid)), dict) else {}
    sender_name = habitflow.resolved_display_name(sender_user) or "یک دوست"
    streak = int(target_user.get("checkin_streak_current", 0) or 0)
    text = (
        f"{streak} روز پشت‌سرهم — ادامه بده!"
        if streak > 0 else
        "یک تشویق کوچک برای ادامهٔ امروز."
    )
    add_notification(
        target_user,
        kind="kudos",
        title=f"{sender_name} بهت آفرین گفت",
        text=text,
    )
    habitflow.save_data(habitflow.data)
    return {"status": "sent"}


def _invite_host_or_404(code: str) -> str:
    """Resolve an invite code to a public account, or 404 with one sentence."""
    from .services import friends as friends_service

    host = friends_service.find_invite_host(habitflow.data, code)
    # _friend_summary already refuses guests and deleted accounts, so a code
    # owned by one of those reads exactly like an unknown code.
    if host is None or _friend_summary(host) is None:
        raise HTTPException(status_code=404, detail="این لینک دعوت معتبر نیست یا منقضی شده است.")
    return host


@app.post("/api/friends/invite")
def post_friend_invite(
    payload: Optional[FriendInvitePayload] = None,
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Get-or-create the caller's invite code; `{rotate: true}` replaces it."""
    from .services import friends as friends_service

    uid = require_registered_user(user_id, authorization, session_token)
    code = friends_service.get_or_create_invite(
        habitflow.data, uid, rotate=bool(payload and payload.rotate)
    )
    if code is None:
        raise HTTPException(status_code=404, detail="حساب کاربری پیدا نشد.")
    habitflow.save_data(habitflow.data)
    return {"code": code}


@app.get("/api/friends/invite/{code}")
def get_friend_invite(
    code: str,
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Who shared this link — the accept screen's preview. Read-only."""
    from .services import friends as friends_service

    uid = require_registered_user(user_id, authorization, session_token)
    host = _invite_host_or_404(code)
    row = _friend_summary(host)
    row["relation"] = friends_service.relation(habitflow.data, uid, host)
    return row


@app.post("/api/friends/invite/{code}/accept")
def post_friend_invite_accept(
    code: str,
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Open the link: both sides consented, so the friendship is immediate."""
    from .services import friends as friends_service

    uid = require_registered_user(user_id, authorization, session_token)
    host = _invite_host_or_404(code)
    outcome = friends_service.accept_invite(habitflow.data, uid, host)
    habitflow.save_data(habitflow.data)
    return {"status": outcome}


class FocusCompletePayload(BaseModel):
    minutes: int = Field(ge=1, le=480)
    session_id: str | None = Field(default=None, min_length=1, max_length=64)
    label: str = Field(default="", max_length=120)
    session_name: str = Field(default="", max_length=120)
    mode: Literal["simple", "study"] = "simple"
    category: str | None = Field(default=None, max_length=32)
    goal_id: str | None = Field(default=None, max_length=64)
    subject: str = Field(default="", max_length=120)
    objective: str = Field(default="", max_length=500)
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    completed_work: str = Field(default="", max_length=1000)
    exercises: int | None = Field(default=None, ge=0, le=10000)
    pages: int | None = Field(default=None, ge=0, le=10000)
    progress: int | None = Field(default=None, ge=0, le=100)
    focus_score: int | None = Field(default=None, ge=1, le=10)
    next_step: str = Field(default="", max_length=500)
    target_minutes: int | None = Field(default=None, ge=1, le=480)
    # Wall clock is focus plus pause, so it legitimately exceeds the 8h planned
    # maximum: capping it at 28800 rejected every paused long session with a 422
    # and the client's only copy of the session was then discarded.
    actual_seconds: int | None = Field(default=None, ge=1, le=57600)
    started_at: str | None = Field(default=None, max_length=64)
    ended_at: str | None = Field(default=None, max_length=64)
    paused_seconds: int = Field(default=0, ge=0, le=57600)
    focus_seconds: int | None = Field(default=None, ge=1, le=28800)
    part_type: Literal["study", "test", "review", "study_test"] = "study"
    tests_total: int | None = Field(default=None, ge=0, le=10000)
    tests_correct: int | None = Field(default=None, ge=0, le=10000)
    tests_wrong: int | None = Field(default=None, ge=0, le=10000)
    tests_unanswered: int | None = Field(default=None, ge=0, le=10000)


class FocusSessionCreatePayload(BaseModel):
    planned_duration: int = Field(ge=1, le=480)
    session_id: str | None = Field(default=None, min_length=1, max_length=64)
    label: str = Field(default="", max_length=120)
    subject: str = Field(default="", max_length=120)
    topic: str = Field(default="", max_length=500)
    goal: str = Field(default="", max_length=500)
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    mode: Literal["simple", "study"] = "simple"
    has_tests: bool = False
    planned_tests: int | None = Field(default=None, ge=1, le=10000)
    quality: int | None = Field(default=None, ge=1, le=5)


class FocusSessionCompletePayload(BaseModel):
    tests_total: int | None = Field(default=None, ge=0, le=10000)
    tests_correct: int | None = Field(default=None, ge=0, le=10000)
    tests_wrong: int | None = Field(default=None, ge=0, le=10000)
    tests_unanswered: int | None = Field(default=None, ge=0, le=10000)
    quality: int | None = Field(default=None, ge=1, le=5)
    notes: str = Field(default="", max_length=1000)


class FocusTestResultPayload(BaseModel):
    total: int = Field(ge=0, le=10000)
    correct: int = Field(ge=0, le=10000)
    wrong: int = Field(ge=0, le=10000)
    unanswered: int | None = Field(default=None, ge=0, le=10000)


@app.post("/api/focus/complete")
def focus_complete(payload: FocusCompletePayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.personal_os import complete_focus_session, focus_summary

    if payload.part_type in {"test", "study_test"}:
        total = payload.tests_total
        correct = payload.tests_correct
        wrong = payload.tests_wrong
        if total is None or total < 1 or correct is None or wrong is None:
            raise HTTPException(status_code=422, detail="برای پارت تست، تعداد کل، درست و غلط الزامی است.")
        if correct + wrong > total:
            raise HTTPException(status_code=422, detail="مجموع درست و غلط نمی‌تواند از تعداد کل بیشتر باشد.")
        expected_unanswered = total - correct - wrong
        if payload.tests_unanswered is not None and payload.tests_unanswered != expected_unanswered:
            raise HTTPException(status_code=422, detail="تعداد نزده با مجموع تست‌ها مطابقت ندارد.")

    result = complete_focus_session(
        habitflow.data, str(user_id),
        minutes=payload.minutes,
        session_id=payload.session_id or None,
        label=payload.label,
        session_name=payload.session_name,
        mode=payload.mode,
        category=payload.category,
        goal_id=payload.goal_id or None,
        subject=payload.subject,
        objective=payload.objective,
        difficulty=payload.difficulty,
        completed_work=payload.completed_work,
        exercises=payload.exercises,
        pages=payload.pages,
        progress=payload.progress,
        focus_score=payload.focus_score,
        next_step=payload.next_step,
        target_minutes=payload.target_minutes,
        actual_seconds=payload.actual_seconds,
        started_at=payload.started_at,
        ended_at=payload.ended_at,
        paused_seconds=payload.paused_seconds,
        focus_seconds=payload.focus_seconds,
        part_type=payload.part_type,
        tests_total=payload.tests_total,
        tests_correct=payload.tests_correct,
        tests_wrong=payload.tests_wrong,
        tests_unanswered=payload.tests_unanswered,
        today_key=habitflow.today_key(),
        save=lambda: habitflow.save_data(habitflow.data),
    )
    return {
        "session": result["session"],
        "xp_awarded": result["xp_awarded"],
        "duplicate": result["duplicate"],
        "summary": focus_summary(
            habitflow.get_user(user_id), date.fromisoformat(habitflow.today_key())
        ),
    }


@app.post("/api/focus/sessions")
def create_focus_session_endpoint(payload: FocusSessionCreatePayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.personal_os import active_focus_session, create_focus_session

    user = habitflow.get_user(user_id)
    current = active_focus_session(user)
    if current and str(current.get("id")) != str(payload.session_id or ""):
        raise HTTPException(status_code=409, detail="یک جلسه تمرکز فعال از قبل وجود دارد.")
    try:
        session = create_focus_session(
            habitflow.data, str(user_id), planned_duration=payload.planned_duration,
            session_id=payload.session_id, label=payload.label, subject=payload.subject,
            topic=payload.topic, goal=payload.goal, difficulty=payload.difficulty,
            mode=payload.mode, has_tests=payload.has_tests, planned_tests=payload.planned_tests,
            save=lambda: habitflow.save_data(habitflow.data),
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return {"session": session, "duplicate": bool(current and str(current.get("id")) == str(session.get("id")))}


@app.get("/api/focus/sessions/active")
def get_active_focus_session(user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.personal_os import active_focus_session

    return {"session": active_focus_session(habitflow.get_user(user_id))}


@app.patch("/api/focus/sessions/{session_id}/pause")
def pause_focus_session_endpoint(session_id: str, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.personal_os import pause_focus_session

    session = pause_focus_session(habitflow.get_user(user_id), session_id, save=lambda: habitflow.save_data(habitflow.data))
    if session is None:
        raise HTTPException(status_code=409, detail="جلسه تمرکز قابل توقف نیست.")
    return {"session": session}


@app.patch("/api/focus/sessions/{session_id}/resume")
def resume_focus_session_endpoint(session_id: str, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.personal_os import resume_focus_session

    session = resume_focus_session(habitflow.get_user(user_id), session_id, save=lambda: habitflow.save_data(habitflow.data))
    if session is None:
        raise HTTPException(status_code=409, detail="جلسه تمرکز قابل ادامه نیست.")
    return {"session": session}


@app.patch("/api/focus/sessions/{session_id}/abandon")
def abandon_focus_session_endpoint(session_id: str, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.personal_os import abandon_focus_session

    session = abandon_focus_session(habitflow.get_user(user_id), session_id, save=lambda: habitflow.save_data(habitflow.data))
    if session is None:
        raise HTTPException(status_code=409, detail="جلسه تمرکز قابل لغو نیست.")
    return {"session": session}


@app.patch("/api/focus/sessions/{session_id}/complete")
def complete_focus_session_endpoint(session_id: str, payload: FocusSessionCompletePayload | None = None, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    payload = payload or FocusSessionCompletePayload()
    test_result = None
    if payload.tests_total is not None:
        # Validated by the shared domain rule, so the same impossible counts are
        # refused here as in a correction or in the legacy complete route.
        try:
            review = normalize_test_result(
                total=payload.tests_total,
                correct=payload.tests_correct or 0,
                wrong=payload.tests_wrong or 0,
                unanswered=payload.tests_unanswered,
            )
        except InvalidTestResult as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        test_result = {
            "total": review["tests_total"],
            "correct": review["tests_correct"],
            "wrong": review["tests_wrong"],
            "unanswered": review["tests_unanswered"],
        }
    from .services.personal_os import complete_active_focus_session, focus_summary

    user = habitflow.get_user(user_id)
    session = complete_active_focus_session(
        habitflow.data, str(user_id), session_id,
        test_result=test_result, quality=payload.quality, notes=payload.notes,
        save=lambda: habitflow.save_data(habitflow.data),
    )
    if session is None:
        raise HTTPException(status_code=409, detail="جلسه تمرکز فعال یا متوقف نیست.")
    return {"session": session, "summary": focus_summary(user, date.fromisoformat(habitflow.today_key()))}


@app.post("/api/focus/sessions/{session_id}/test-result")
def set_focus_test_result_endpoint(session_id: str, payload: FocusTestResultPayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.personal_os import set_focus_test_result

    try:
        session = set_focus_test_result(habitflow.get_user(user_id), session_id, total=payload.total, correct=payload.correct, wrong=payload.wrong, unanswered=payload.unanswered, save=lambda: habitflow.save_data(habitflow.data))
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    if session is None:
        raise HTTPException(status_code=404, detail="جلسه تمرکز پیدا نشد.")
    return {"session": session}


@app.get("/api/focus/history")
def focus_history(
    limit: int = Query(default=30, ge=1, le=100),
    target_date: Optional[str] = Query(default=None, alias="date"),
    from_date: Optional[str] = Query(default=None, alias="from"),
    to_date: Optional[str] = Query(default=None, alias="to"),
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Focus history, optionally scoped to a range (used by Analytics)."""
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.personal_os import focus_history as _history, focus_summary

    user = habitflow.get_user(user_id)
    today = date.fromisoformat(habitflow.today_key())
    day_key = parse_date(target_date).isoformat() if target_date else None
    sessions = _history(user, limit, day_key=day_key)
    start = parse_date(from_date).isoformat() if from_date else None
    end = parse_date(to_date).isoformat() if to_date else None
    if start or end:
        sessions = [
            session for session in sessions
            if (not start or str(session.get("date", ""))[:10] >= start)
            and (not end or str(session.get("date", ""))[:10] <= end)
        ]
    return {"sessions": sessions, "summary": focus_summary(user, today)}


class FocusUpdatePayload(BaseModel):
    """Correction of a finished part's report.

    Deliberately excludes duration, timestamps and XP: a mis-tapped test count
    must be fixable, but nothing here may rewrite how long the part really took
    or re-award a reward.
    """
    session_name: str | None = Field(default=None, min_length=1, max_length=120)
    subject: str | None = Field(default=None, max_length=120)
    objective: str | None = Field(default=None, max_length=500)
    difficulty: Literal["easy", "medium", "hard"] | None = None
    completed_work: str | None = Field(default=None, max_length=1000)
    exercises: int | None = Field(default=None, ge=0, le=10000)
    pages: int | None = Field(default=None, ge=0, le=10000)
    progress: int | None = Field(default=None, ge=0, le=100)
    focus_score: int | None = Field(default=None, ge=1, le=10)
    next_step: str | None = Field(default=None, max_length=500)
    quality: int | None = Field(default=None, ge=1, le=5)
    notes: str | None = Field(default=None, max_length=1000)
    has_tests: bool | None = None
    tests_total: int | None = Field(default=None, ge=0, le=10000)
    tests_correct: int | None = Field(default=None, ge=0, le=10000)
    tests_wrong: int | None = Field(default=None, ge=0, le=10000)
    tests_unanswered: int | None = Field(default=None, ge=0, le=10000)


@app.get("/api/focus/{session_id}")
def focus_detail(session_id: str, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    user = habitflow.get_user(user_id)
    session = next((s for s in user.get("focus_sessions", []) if isinstance(s, dict) and s.get("id") == session_id), None)
    if session is None:
        raise HTTPException(status_code=404, detail="Focus session not found")
    return {"session": session}


@app.patch("/api/focus/{session_id}")
def focus_update(session_id: str, payload: FocusUpdatePayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.personal_os import update_focus_session

    changes = payload.model_dump(exclude_unset=True)
    try:
        session = update_focus_session(
            habitflow.get_user(user_id), session_id, changes,
            save=lambda: habitflow.save_data(habitflow.data),
        )
    except InvalidTestResult as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    if session is None:
        raise HTTPException(status_code=404, detail="Focus session not found")
    return {"session": session}


@app.get("/api/daily-report")
def get_daily_report(
    target_date: Optional[str] = Query(default=None, alias="date"),
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Return structured data and formatted text for one persisted day."""
    user_id = require_authenticated_user(user_id, authorization, session_token)
    day_key = (parse_date(target_date) if target_date
               else date.fromisoformat(habitflow.today_key())).isoformat()
    user = habitflow.get_user(user_id)
    day = user.get("days", {}).get(day_key)
    day = day if isinstance(day, dict) else {}
    name = habitflow.resolved_display_name(user)
    from .services.daily_reports import daily_report_payload, daily_report_stats, format_daily_report

    stats = daily_report_stats(day)
    sessions = [
        session for session in user.get("focus_sessions", [])
        if isinstance(session, dict) and session.get("status") not in {"active", "paused"}
        and str(session.get("date", ""))[:10] == day_key
    ]
    text = format_daily_report(
        day_key=day_key, day=day, stats=stats, full_name=name or None,
        focus_sessions=sessions,
    )
    return daily_report_payload(
        day_key=day_key, day=day, stats=stats, text=text,
        focus_sessions=sessions,
    )


class GoalPayload(BaseModel):
    title: str = Field(min_length=1, max_length=140)
    description: str = Field(default="", max_length=1000)
    target_value: float = Field(default=100, gt=0)
    unit: str = Field(default="", max_length=24)
    category: str = Field(default="other", max_length=32)
    target_date: str | None = Field(default=None, max_length=10)
    habit_ids: list[str] = Field(default_factory=list, max_length=20)
    progress_source: str = Field(default="manual", max_length=16)
    checklist: list[str] = Field(default_factory=list, max_length=80)
    icon: str = Field(default="🎯", max_length=32)
    color: str = Field(default="", max_length=16)


@app.get("/api/goals")
def get_goals(user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.personal_os import list_goals

    return {"goals": list_goals(habitflow.get_user(user_id))}


@app.post("/api/goals")
def create_goal_endpoint(payload: GoalPayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.personal_os import create_goal

    if payload.target_date:
        parse_date(payload.target_date)
    goal = create_goal(
        habitflow.get_user(user_id),
        title=payload.title.strip(),
        description=payload.description,
        target_value=payload.target_value,
        unit=payload.unit.strip(),
        category=payload.category,
        target_date=payload.target_date,
        habit_ids=[str(h)[:64] for h in payload.habit_ids],
        progress_source=payload.progress_source,
        checklist=[str(item).strip()[:120] for item in payload.checklist if str(item).strip()],
        icon=payload.icon.strip()[:32] or "🎯",
        color=payload.color.strip()[:16],
    )
    habitflow.save_data(habitflow.data)
    return goal


class GoalProgressPayload(BaseModel):
    value: float = Field(ge=0)


@app.patch("/api/goals/{goal_id}")
def update_goal(goal_id: str, payload: GoalProgressPayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.personal_os import update_goal_value

    outcome = update_goal_value(habitflow.get_user(user_id), goal_id, payload.value,
                                save=lambda: habitflow.save_data(habitflow.data))
    if outcome is None:
        raise HTTPException(status_code=404, detail="Goal not found.")
    habitflow.save_data(habitflow.data)
    return {"ok": True, **outcome}


@app.delete("/api/goals/{goal_id}")
def delete_goal(goal_id: str, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    goals = habitflow.get_user(user_id).get("goals", {})
    if goal_id not in goals:
        raise HTTPException(status_code=404, detail="Goal not found.")
    del goals[goal_id]
    habitflow.save_data(habitflow.data)
    return {"ok": True}


class ChecklistTogglePayload(BaseModel):
    index: int = Field(ge=0)


@app.patch("/api/goals/{goal_id}/checklist")
def toggle_goal_checklist(goal_id: str, payload: ChecklistTogglePayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.personal_os import toggle_goal_checklist_item

    outcome = toggle_goal_checklist_item(
        habitflow.get_user(user_id), goal_id, payload.index,
        save=lambda: habitflow.save_data(habitflow.data))
    if outcome is None:
        raise HTTPException(status_code=404, detail="Goal or checklist item not found.")
    habitflow.save_data(habitflow.data)
    return {"ok": True, **outcome}


@app.get("/api/connections")
def get_connections(user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.personal_os import PROVIDERS, get_connection

    user = habitflow.get_user(user_id)
    providers = []
    for key, meta in PROVIDERS.items():
        conn = get_connection(user, key)
        providers.append({
            "provider": key,
            **meta,
            "connection": {
                "username": (conn or {}).get("username"),
                "status": (conn or {}).get("status"),
                "connected_at": (conn or {}).get("connected_at"),
                "last_synced_at": (conn or {}).get("last_synced_at"),
                "sync_status": (conn or {}).get("sync_status"),
                "sync_error": (conn or {}).get("sync_error"),
                "snapshot": (conn or {}).get("snapshot") or {},
            } if conn else None,
        })
    return {"providers": providers}


class ConnectPayload(BaseModel):
    username: str = Field(min_length=1, max_length=80)


@app.post("/api/connections/{provider}/connect")
def connect_provider_endpoint(provider: str, payload: ConnectPayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services import providers as prov
    from .services.personal_os import connect_provider, get_connection

    if provider not in prov.PROVIDERS:
        raise HTTPException(status_code=404, detail="Unknown provider.")

    username = payload.username.strip().lstrip("@")
    if not username.replace("-", "").replace("_", "").isalnum():
        raise HTTPException(status_code=422, detail="شناسه نامعتبر است.")

    user = habitflow.get_user(user_id)

    # GitHub: validate immediately so the UI gets honest feedback.
    sync_error = None
    if provider == "github":
        try:
            prov.fetch_github_profile(username)
        except prov.SyncError as error:
            sync_error = str(error)

    connection = connect_provider(user, provider, username,
                                  now_iso=datetime.utcnow().isoformat() + "Z")
    if sync_error:
        from .services.personal_os import mark_sync

        mark_sync(connection, "error", error=sync_error)
        habitflow.save_data(habitflow.data)
        raise HTTPException(status_code=400, detail=sync_error)

    habitflow.save_data(habitflow.data)
    # best-effort first sync for github
    if provider == "github":
        try:
            prov.sync_github(user)
            habitflow.save_data(habitflow.data)
        except Exception:
            logger.info("Initial GitHub sync deferred", exc_info=True)
    conn = get_connection(user, provider) or {}
    return {"ok": True, "connection": conn}


@app.post("/api/connections/{provider}/disconnect")
def disconnect_provider_endpoint(provider: str, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.personal_os import disconnect_provider

    if not disconnect_provider(habitflow.get_user(user_id), provider):
        raise HTTPException(status_code=404, detail="Not connected.")
    habitflow.save_data(habitflow.data)
    return {"ok": True}


@app.post("/api/connections/{provider}/sync")
def sync_provider_endpoint(provider: str, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services import providers as prov
    from .services.personal_os import get_connection, mark_sync

    user = habitflow.get_user(user_id)
    try:
        result = prov.sync_provider(user, provider)
    except prov.SyncError as error:
        connection = get_connection(user, provider)
        if connection is not None:
            mark_sync(connection, "error", error=str(error))
            habitflow.save_data(habitflow.data)
        raise HTTPException(status_code=503, detail=str(error))

    habitflow.save_data(habitflow.data)
    return {"ok": True, "snapshot": result.get("snapshot", {}),
            "merged_days": result.get("merged_days", 0)}


@app.get("/api/notifications")
def get_notifications(limit: int = Query(default=40, ge=1, le=100), user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.personal_os import unread_count

    user = habitflow.get_user(user_id)
    notes = [n for n in reversed(user.get("notifications", [])) if isinstance(n, dict)][:limit]
    return {"notifications": notes, "unread": unread_count(user)}


class NotificationReadPayload(BaseModel):
    ids: list[str] = Field(default_factory=list, max_length=100)
    all: bool = False


@app.post("/api/notifications/read")
def mark_notifications_read(payload: NotificationReadPayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    user = habitflow.get_user(user_id)
    changed = 0
    for note in user.get("notifications", []):
        if payload.all or note.get("id") in payload.ids:
            if not note.get("read"):
                note["read"] = True
                changed += 1
    if changed:
        habitflow.save_data(habitflow.data)
    return {"ok": True, "changed": changed}


@app.delete("/api/notifications/{note_id}")
def dismiss_notification(note_id: str, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    notes = habitflow.get_user(user_id).get("notifications", [])
    before = len(notes)
    habitflow.get_user(user_id)["notifications"] = [n for n in notes if n.get("id") != note_id]
    removed = len(notes) - len(habitflow.get_user(user_id)["notifications"])
    if not removed:
        raise HTTPException(status_code=404, detail="Notification not found.")
    habitflow.save_data(habitflow.data)
    return {"ok": True}


class ReviewPayload(BaseModel):
    good: str = Field(default="", max_length=2000)
    improve: str = Field(default="", max_length=2000)


@app.get("/api/review/{day_key}")
def get_review(day_key: str, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    parsed = parse_date(day_key)
    day = habitflow.get_day(user_id, parsed.isoformat())
    from .services.personal_os import get_review as _get_review

    return {"date": parsed.isoformat(), **_get_review(day)}


@app.post("/api/review/{day_key}")
def save_review(day_key: str, payload: ReviewPayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    parsed = parse_date(day_key)
    day = habitflow.get_day(user_id, parsed.isoformat())
    from .services.personal_os import set_review as _set_review

    _set_review(day, payload.good, payload.improve)
    habitflow.save_data(habitflow.data)
    return {"ok": True, "date": parsed.isoformat()}


@app.get("/api/weekly-review")
def get_weekly_review(user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.personal_os import weekly_review

    today = date.fromisoformat(habitflow.today_key())
    return weekly_review(habitflow.get_user(user_id), today)


@app.get("/api/overview")
def get_overview(user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Single aggregated payload powering the main dashboard."""
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .services.activity import aggregate_days
    from .services.personal_os import focus_summary, unread_count

    uid = str(user_id)
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    today = date.fromisoformat(habitflow.today_key())

    profile = habitflow.build_profile_view(uid)  # type: ignore[arg-type]
    # Same avatar override as /api/me so the uploaded photo and chosen icon
    # appear on the dashboard, not just on the profile page.
    profile["photo_url"] = user.get("avatar_data") or _avatar_proxy_url(user, user_id)
    profile["avatar_icon"] = user.get("avatar_icon", "")
    week_rows = aggregate_days(user, 7, today)
    unread = unread_count(user)
    focus = focus_summary(user, today)

    rank = None
    first_group = next((g for g in profile.get("groups", [])), None)
    if first_group is not None:
        from .services.groups import get_group, leaderboard

        group = get_group(habitflow.data, first_group["id"])
        if group is not None:
            rows = leaderboard(habitflow.data, group, "all", today_key=habitflow.today_key())
            rank = next((r["rank"] for r in rows if r["uid"] == uid), None)

    return {
        "profile": profile,
        "week_activity": week_rows,
        "focus": focus,
        "unread_notifications": unread,
        "group_rank": rank,
        "jalali_today": profile.get("today", {}).get("date"),
    }


@app.post("/api/auth/telegram")
@app.post("/api/auth/login")
def telegram_login(payload: TelegramLoginPayload, request: Request, response: Response) -> dict[str, Any]:
    _verify_telegram_login(payload)
    user = habitflow.get_user(payload.id)
    display_name = " ".join(part for part in (payload.first_name, payload.last_name) if part).strip()
    if display_name:
        habitflow.record_user_display_name(payload.id, display_name)
    # Section 0.6: the widget verified payload.username and then dropped it, so
    # the Telegram username field in Settings stayed empty for this login mode.
    if payload.username:
        habitflow.record_telegram_identity(payload.id, username=payload.username)
    token = _create_browser_session(payload.id)
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        secure=_secure_cookie_for_request(request),
        samesite="lax",
    )
    return {"authenticated": True, "user": {"id": payload.id, "name": habitflow.public_display_name(user)}}


@app.post("/api/auth/telegram/start")
def telegram_login_start(request: Request) -> dict[str, Any]:
    """Start a browser login completed by the Telegram bot deep link."""
    _auth_limiter_guard(request, "telegram-login")
    from .services import telegram_linking as tlink

    bot_username = os.getenv("BOT_USERNAME", "").strip().lstrip("@")
    if not bot_username:
        bot_username = (habitflow.get_bot_stats().get("username") or "").strip().lstrip("@")
    if not bot_username:
        raise HTTPException(
            status_code=503,
            detail="ورود تلگرام موقتاً در دسترس نیست؛ BOT_USERNAME را در Railway تنظیم کن.",
        )

    browser_nonce = secrets.token_urlsafe(32)
    result = tlink.start_login_request(habitflow.data, browser_nonce)
    habitflow.save_data(habitflow.data)
    payload = {
        **result,
        "bot_username": bot_username,
        "deep_link": f"https://t.me/{bot_username}?start={result['code']}",
    }
    output = Response(content=json.dumps(payload), media_type="application/json")
    output.set_cookie(
        TELEGRAM_LOGIN_NONCE_COOKIE,
        browser_nonce,
        max_age=tlink.POLL_TTL_SECONDS,
        httponly=True,
        secure=_secure_cookie_for_request(request),
        samesite="lax",
        path="/",
    )
    return output


@app.get("/api/auth/telegram/status")
def telegram_login_status(
    request: Request,
    response: Response,
    request_id: str = Query(min_length=8, max_length=64),
    browser_nonce: Optional[str] = Cookie(default=None, alias=TELEGRAM_LOGIN_NONCE_COOKIE),
) -> dict[str, Any]:
    from .services import telegram_linking as tlink

    status = tlink.login_status(habitflow.data, request_id, browser_nonce or "")
    if status is None:
        raise HTTPException(status_code=404, detail="درخواست ورود پیدا نشد.")
    if status.get("status") == "linked" and status.get("uid") and response is not None and request is not None:
        token = _create_browser_session(str(status["uid"]))
        _set_session_cookie(response, request, token)
    return status


@app.post("/api/auth/test-login")
def test_login(payload: TestLoginPayload, request: Request, response: Response) -> dict[str, Any]:
    # Security: simulated logins are a development tool only. They must never
    # be reachable in production where they would allow account takeover.
    debug_mode = os.getenv("DEBUG", "false").strip().lower() == "true"
    if not debug_mode:
        raise HTTPException(status_code=403, detail="Test login is disabled on this server.")
    if not isinstance(payload.identifier, str) or not 1 <= len(payload.identifier.strip()) <= 64:
        raise HTTPException(status_code=400, detail="شناسه آزمایشی باید بین 1 تا 64 کاراکتر باشد.")
    user_id = _test_user_key(payload.identifier)
    user = habitflow.get_user(user_id)  # type: ignore[arg-type]
    token = _create_browser_session(user_id)
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        secure=_secure_cookie_for_request(request),
        path="/",
        samesite="lax",
    )
    return {"authenticated": True, "user": {"id": user_id, "name": habitflow.public_display_name(user) or str(user_id)}}


@app.get("/api/auth/debug-session")
def debug_session(session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = _user_from_session(session_token)
    if user_id is None:
        return {"authenticated": False}
    return {"authenticated": True, "user_id": str(user_id), "auth_source": "session"}


@app.get("/api/auth/session")
def auth_session(
    request: Request,
    response: Response,
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    user_id = _renew_browser_session(session_token) if session_token else None
    if user_id is None:
        raise HTTPException(status_code=401, detail="Not authenticated.")
    _set_session_cookie(response, request, session_token or "")
    user = habitflow.get_user(user_id)
    return {
        "authenticated": True,
        "user": {
            "id": user_id,
            "name": habitflow.public_display_name(user),
            "guest": user.get("guest") is True,
        },
    }


@app.post("/api/auth/logout")
def logout(response: Response, session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, bool]:
    if session_token:
        _session_store().pop(_session_digest(session_token), None)
        habitflow.save_data(habitflow.data)
    response.delete_cookie(SESSION_COOKIE)
    return {"authenticated": False}


# ============================================================
# EMAIL AUTHENTICATION (independent of Telegram)
# ============================================================

@app.post("/api/auth/register")
def email_register(payload: EmailRegisterPayload, request: Request, response: Response) -> dict[str, Any]:
    _auth_limiter_guard(request, "register")
    from .services import accounts as acct
    from .services.admin_auth import audit_log

    email = payload.email.strip()
    if not acct.valid_email(email):
        raise HTTPException(status_code=422, detail="ایمیل معتبر نیست.")
    password_error = acct.validate_password(payload.password)
    if password_error:
        raise HTTPException(status_code=422, detail=password_error)
    if acct.find_user_by_email(habitflow.data, email) is not None:
        # Safe error: never reveal which emails exist beyond this generic one.
        raise HTTPException(status_code=409, detail="این ایمیل قبلاً ثبت شده است. وارد شوید یا ایمیل دیگری انتخاب کنید.")

    user = acct.create_email_account(
        habitflow.data, email, payload.password,
        display_name=payload.display_name.strip(),
    )
    audit_log(habitflow.data, "account.register", None,
              target=acct.email_key(email), summary="Email account created")
    habitflow.save_data(habitflow.data)
    account_key = acct.email_key(email)
    token = _create_browser_session(account_key)
    _set_session_cookie(response, request, token)
    return {"authenticated": True, "user": {"id": account_key, "name": habitflow.public_display_name(user)}}


@app.post("/api/auth/email-login")
def email_login(payload: EmailLoginPayload, request: Request, response: Response) -> dict[str, Any]:
    _auth_limiter_guard(request, "login")
    from .services import accounts as acct

    user = acct.authenticate_email(habitflow.data, payload.email, payload.password)
    if user is None:
        raise HTTPException(status_code=401, detail="ایمیل یا رمز عبور اشتباه است.")
    uid = acct.find_user_by_email(habitflow.data, payload.email)[0]
    if _twofa_enabled(user):
        # Password accepted — hold the session until the second factor passes
        # (see TWO-FACTOR AUTHENTICATION below). No cookie is set here, so a
        # stolen password alone still cannot open the account.
        return {"authenticated": False, "requires_2fa": True,
                "challenge": _create_2fa_challenge(uid)}
    token = _create_browser_session(uid)
    _set_session_cookie(response, request, token)
    return {"authenticated": True, "user": {"id": uid, "name": habitflow.public_display_name(user)}}


def _set_session_cookie(response: Response, request: Request, token: str) -> None:
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        secure=_secure_cookie_for_request(request),
        path="/",
        samesite="lax",
    )


# ============================================================
# TWO-FACTOR AUTHENTICATION (TOTP + backup codes, email login)
#
# Scope: the email/password login is the only method that proves just
# knowledge of a secret — Telegram/Google/phone are already verified by
# their provider — so it is the one that gets the second factor. Setup and
# management require a signed-in, non-guest account that has an email
# password attached.
# ============================================================

TWOFA_CHALLENGE_TTL_SECONDS = 5 * 60


def _twofa_config(user: dict[str, Any]) -> dict[str, Any]:
    cfg = user.get("two_factor")
    return cfg if isinstance(cfg, dict) else {}


def _twofa_enabled(user: dict[str, Any]) -> bool:
    cfg = _twofa_config(user)
    return bool(cfg.get("enabled") and cfg.get("secret"))


def _require_email_password(user: dict[str, Any]) -> None:
    creds = user.get("email_auth")
    if not (isinstance(creds, dict) and creds.get("password_hash")):
        raise HTTPException(
            status_code=409,
            detail="دو مرحله‌ای فقط برای حساب ایمیلی با رمز عبور فعال می‌شود؛ اول ایمیل و رمز عبور را وصل کن.",
        )


def _challenge_store() -> dict[str, dict[str, Any]]:
    store = habitflow.data.setdefault("two_factor_challenges", {})
    if not isinstance(store, dict):
        store = {}
        habitflow.data["two_factor_challenges"] = store
    return store


def _create_2fa_challenge(user_id: int | str) -> str:
    """A single-use, short-lived ticket proving the password step passed.
    Stored hashed (same rule as sessions); no session cookie exists yet."""
    token = secrets.token_urlsafe(32)
    store = _challenge_store()
    now = int(time())
    for stale in [d for d, row in store.items()
                  if not isinstance(row, dict) or int(row.get("expires_at", 0)) <= now]:
        store.pop(stale, None)
    store[_session_digest(token)] = {
        "user_id": user_id,
        "expires_at": now + TWOFA_CHALLENGE_TTL_SECONDS,
        "used": False,
    }
    habitflow.save_data(habitflow.data)
    return token


@app.get("/api/auth/2fa")
def twofa_status(
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    uid = require_registered_user(user_id, authorization, session_token)
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    cfg = _twofa_config(user)
    creds = user.get("email_auth")
    return {
        "enabled": _twofa_enabled(user),
        "pending": bool(cfg.get("secret")) and not cfg.get("enabled"),
        "email_ready": isinstance(creds, dict) and bool(creds.get("password_hash")),
    }


@app.post("/api/auth/2fa/setup")
def twofa_setup(
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Generate (or regenerate) the not-yet-active secret for the QR step."""
    from .services import totp

    uid = require_registered_user(user_id, authorization, session_token)
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    _require_email_password(user)
    if _twofa_enabled(user):
        # Regenerating while enabled would quietly drop the account back to a
        # password-only login — turning setup into a bypass. Disable first,
        # with a real code.
        raise HTTPException(status_code=409,
                            detail="دو مرحله‌ای فعال است؛ اول با کد معتبر غیرفعالش کن.")
    secret = totp.new_secret()
    cfg = _twofa_config(user)
    cfg.update({"secret": secret, "enabled": False, "backup_codes": []})
    user["two_factor"] = cfg
    habitflow.save_data(habitflow.data)
    creds = user.get("email_auth") or {}
    account = str(creds.get("email") or uid)
    return {"secret": secret, "otpauth_url": totp.otpauth_url(secret, account)}


@app.post("/api/auth/2fa/enable")
def twofa_enable(
    payload: TwoFactorCodePayload,
    request: Request,
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Confirm the pending secret with a real code and mint backup codes."""
    from .services import totp
    from .services.admin_auth import audit_log

    _auth_limiter_guard(request, "2fa")
    uid = require_registered_user(user_id, authorization, session_token)
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    cfg = _twofa_config(user)
    if _twofa_enabled(user):
        raise HTTPException(status_code=409, detail="دو مرحله‌ای از قبل فعال است.")
    secret = str(cfg.get("secret") or "")
    if not secret:
        raise HTTPException(status_code=409, detail="اول باید راه‌اندازی را شروع کنی.")
    if not totp.verify_code(secret, payload.code):
        raise HTTPException(status_code=401,
                            detail="کد واردشده درست نیست؛ کد تازه را از برنامهٔ احرازگر بخوان.")
    codes = totp.new_backup_codes()
    cfg.update({
        "enabled": True,
        "confirmed_at": datetime.utcnow().isoformat(),
        "backup_codes": [totp.hash_backup_code(c) for c in codes],
    })
    user["two_factor"] = cfg
    audit_log(habitflow.data, "account.2fa_enabled", uid, target=str(uid),
              summary="Two-factor authentication enabled")
    habitflow.save_data(habitflow.data)
    # Shown exactly once — the server only keeps the digests.
    return {"enabled": True, "backup_codes": codes}


@app.post("/api/auth/2fa/disable")
def twofa_disable(
    payload: TwoFactorCodePayload,
    request: Request,
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Turn 2FA off with a current TOTP or a backup code (which is consumed)."""
    from .services import totp
    from .services.admin_auth import audit_log

    _auth_limiter_guard(request, "2fa")
    uid = require_registered_user(user_id, authorization, session_token)
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    cfg = _twofa_config(user)
    if not _twofa_enabled(user):
        raise HTTPException(status_code=409, detail="دو مرحله‌ای فعال نیست.")
    valid = totp.verify_code(str(cfg.get("secret") or ""), payload.code)
    if not valid:
        valid = totp.verify_backup_code(cfg.get("backup_codes") or [], payload.code) is not None
    if not valid:
        raise HTTPException(status_code=401, detail="کد واردشده درست نیست.")
    user.pop("two_factor", None)
    audit_log(habitflow.data, "account.2fa_disabled", uid, target=str(uid),
              summary="Two-factor authentication disabled")
    habitflow.save_data(habitflow.data)
    return {"enabled": False}


@app.post("/api/auth/2fa/verify")
def twofa_verify(payload: TwoFactorLoginPayload, request: Request, response: Response) -> dict[str, Any]:
    """Second step of the email login: burn the challenge, mint the session."""
    from .services import totp
    from .services.admin_auth import audit_log

    _auth_limiter_guard(request, "2fa")
    store = _challenge_store()
    digest = _session_digest(payload.token)
    record = store.get(digest)
    if (not isinstance(record, dict) or record.get("used")
            or int(record.get("expires_at", 0)) <= int(time())):
        raise HTTPException(status_code=401, detail="جلسهٔ ورود منقضی شده؛ دوباره وارد شو.")
    uid = record["user_id"]
    user = (habitflow.data.get("users") or {}).get(str(uid))
    if not isinstance(user, dict) or not _twofa_enabled(user):
        store.pop(digest, None)
        habitflow.save_data(habitflow.data)
        raise HTTPException(status_code=401, detail="حساب در دسترس نیست.")
    cfg = user["two_factor"]
    valid = totp.verify_code(str(cfg.get("secret") or ""), payload.code)
    if not valid:
        codes = cfg.get("backup_codes") or []
        index = totp.verify_backup_code(codes, payload.code)
        if index is not None:
            codes.pop(index)  # one-time: consume it
            valid = True
    if not valid:
        raise HTTPException(status_code=401, detail="کد واردشده درست نیست.")
    # Single use, burned before any session exists — a replay has nothing left.
    record["used"] = True
    token = _create_browser_session(uid)
    _set_session_cookie(response, request, token)
    habitflow.save_data(habitflow.data)
    audit_log(habitflow.data, "account.login_2fa", uid, target=str(uid),
              summary="Email login completed with two-factor")
    return {"authenticated": True, "user": {"id": uid, "name": habitflow.public_display_name(user)}}


# ============================================================
# GUEST MODE (no registration, ephemeral local profile)
# ============================================================

@app.post("/api/auth/guest")
def guest_login(payload: GuestLoginPayload, request: Request, response: Response) -> dict[str, Any]:
    import uuid

    from .services.admin_auth import audit_log

    guest_id = f"guest:{uuid.uuid4().hex[:12]}"
    name = payload.display_name.strip()[:60] or "مهمان"
    habitflow.data.setdefault("users", {})[guest_id] = {
        "display_name": name,
        "guest": True,
        "habits": [],
        "days": {},
        "streaks": {},
        "created_at": datetime.utcnow().isoformat(),
    }
    audit_log(habitflow.data, "account.guest", guest_id, target=guest_id,
              summary="Guest session created")
    habitflow.save_data(habitflow.data)
    token = _create_browser_session(guest_id)
    _set_session_cookie(response, request, token)
    return {"authenticated": True, "user": {"id": guest_id, "name": name, "guest": True}}


# ============================================================
# PHONE / SMS AUTHENTICATION (registration and login in one step)
# ============================================================

@app.post("/api/auth/phone/request")
def phone_request_code(payload: PhoneRequestPayload, request: Request) -> dict[str, Any]:
    """Send a 5-digit code. Gated on the SMS provider actually being configured."""
    from .services import phone_auth as phone

    _auth_limiter_guard(request, "phone")
    if not phone.enabled():
        raise HTTPException(status_code=503, detail="ورود با شماره تلفن در این نسخه فعال نیست.")
    target = phone.normalize_phone(payload.phone)
    if target is None:
        raise HTTPException(status_code=422, detail="شماره تلفن معتبر نیست. (مثال: 09123456789)")
    try:
        code = phone.request_code(habitflow.data, target)
    except phone.RateLimited as busy:
        raise HTTPException(status_code=429,
                            detail=f"کد تازه {busy.retry_after} ثانیهٔ دیگر قابل درخواست است.")
    try:
        phone.send_sms(target, f"کد ورود زنترا: {code} — تا ۵ دقیقه معتبر است.")
    except phone.SmsNotConfigured:
        raise HTTPException(status_code=503, detail="سرویس پیامک هنوز راه‌اندازی نشده است.")
    except phone.SmsDeliveryError:
        raise HTTPException(status_code=502, detail="ارسال پیامک ناموفق بود؛ کمی بعد دوباره تلاش کن.")
    habitflow.save_data(habitflow.data)
    result: dict[str, Any] = {"ok": True, "phone": target, "cooldown": phone.CODE_RESEND_SECONDS}
    # Debug provider only: no real SMS exists, so the code is handed back for
    # local runs and tests. `enabled()` restricts this branch to that provider.
    if phone.provider_name() == "debug":
        result["debug_code"] = code
    return result


@app.post("/api/auth/phone/verify")
def phone_verify(payload: PhoneVerifyPayload, request: Request, response: Response) -> dict[str, Any]:
    """Consume the code: an existing number signs in, a new one is registered."""
    from .services import phone_auth as phone
    from .services.admin_auth import audit_log

    _auth_limiter_guard(request, "phone")
    if not phone.enabled():
        raise HTTPException(status_code=503, detail="ورود با شماره تلفن در این نسخه فعال نیست.")
    target = phone.normalize_phone(payload.phone)
    if target is None:
        raise HTTPException(status_code=422, detail="شماره تلفن معتبر نیست. (مثال: 09123456789)")
    code = payload.code.strip()
    if not re.fullmatch(r"\d{4,6}", code):
        raise HTTPException(status_code=422, detail="کد پیامک ۵ رقمی است.")
    if not phone.verify_code(habitflow.data, target, code):
        raise HTTPException(status_code=401, detail="کد اشتباه یا منقضی شده است.")

    found = phone.find_user_by_phone(habitflow.data, target)
    created = found is None
    if found is None:
        uid, user = phone.create_phone_account(habitflow.data, target, payload.display_name.strip())
        audit_log(habitflow.data, "account.register", uid, target=uid, summary="Phone account created")
    else:
        uid, user = found
    habitflow.save_data(habitflow.data)
    token = _create_browser_session(uid)
    _set_session_cookie(response, request, token)
    return {"authenticated": True, "created": created,
            "user": {"id": uid, "name": habitflow.public_display_name(user)}}


# ============================================================
# GOOGLE OAUTH (gated on GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)
# ============================================================

@app.get("/api/auth/modes")
def auth_modes() -> dict[str, Any]:
    """Which sign-in methods are actually configured on this deployment.

    The login screen renders only what this returns, so a button can never
    promise a provider the backend cannot complete (Section 9.15).
    """
    google = bool(os.getenv("GOOGLE_CLIENT_ID", "").strip() and os.getenv("GOOGLE_CLIENT_SECRET", "").strip())
    token = os.getenv("BOT_TOKEN", "").strip()
    # D5 (audit §13.3): presence alone lies — a token Telegram rejects (the
    # production token is a known-invalid one) must not advertise bot reach on
    # the login screen. The flag follows the bot thread's last get_me():
    # production only reports started after get_me() succeeded in startup, and
    # set_bot_error clears it the moment Telegram refuses the token.
    telegram_bot = bool(token) and runtime_status(bool(token))["bot_started"]
    from .services import phone_auth as _phone_auth
    from .services import google_health as _google_health

    return {
        "telegram": True,
        "google": google,
        "email": True,
        "telegram_bot": telegram_bot,
        "phone": _phone_auth.enabled(),
        # Not a sign-in method — a connection capability, reported here so one
        # call answers "what is this deployment configured for?" (Google Fit's
        # successor; docs/GOOGLE_FIT_RESEARCH.md).
        "google_health": _google_health.enabled(),
    }


def _google_redirect_base(request: Request) -> str:
    configured = (
        os.getenv("WEBAPP_URL", "").strip()
        or os.getenv("FRONTEND_URL", "").strip()
    ).rstrip("/")
    if configured:
        return configured
    forwarded_proto = request.headers.get("x-forwarded-proto", "").split(",", 1)[0].strip()
    scheme = forwarded_proto or request.url.scheme
    return f"{scheme}://{request.url.netloc}"


def _google_redirect_uri(request: Request) -> str:
    return f"{_google_redirect_base(request)}/api/auth/google/callback"


# Native Android sign-in (Credential Manager) hands the server a Google ID
# token instead of an authorization code. Google's tokeninfo endpoint performs
# the signature check; we then enforce issuer, audience and expiry ourselves so
# a token minted for another app can never become a session here.
GOOGLE_TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"
GOOGLE_ISSUERS = ("accounts.google.com", "https://accounts.google.com")


def _google_allowed_audiences() -> set[str]:
    """Every client ID allowed to mint a token for this backend.

    The web client and the Android client have different IDs, so both are
    accepted; comma/space separated values are supported for extra platforms.
    """
    raw = " ".join(
        os.getenv(name, "") for name in ("GOOGLE_CLIENT_ID", "GOOGLE_ANDROID_CLIENT_ID")
    )
    return {part for part in raw.replace(",", " ").split() if part}


def _verify_google_id_token(id_token: str) -> Optional[dict[str, Any]]:
    """Return verified claims, or None when the token is invalid/foreign."""
    if not id_token:
        return None
    allowed = _google_allowed_audiences()
    if not allowed:
        return None
    try:
        with httpx.Client(timeout=10.0) as client:
            response = client.get(GOOGLE_TOKENINFO_URL, params={"id_token": id_token})
        if response.status_code != 200:
            return None
        claims = response.json()
    except Exception:
        return None
    if not isinstance(claims, dict):
        return None
    if str(claims.get("aud") or "") not in allowed:
        return None
    if str(claims.get("iss") or "") not in GOOGLE_ISSUERS:
        return None
    try:
        if int(claims.get("exp", 0)) <= int(time()):
            return None
    except (TypeError, ValueError):
        return None
    if claims.get("email_verified") in (False, "false", "False"):
        return None
    return claims


def _resolve_google_login_user(sub: str, email: str, display_name: str) -> tuple[str, dict[str, Any]]:
    """Find or create the canonical account for a verified Google identity.

    Both the browser callback and the native token endpoint go through this, so
    a user who signs in on Android lands on the same account the web created.
    """
    uid = f"google:{sub}"
    for candidate_uid, candidate in (habitflow.data.get("users") or {}).items():
        if isinstance(candidate, dict) and (candidate.get("google_auth") or {}).get("sub") == sub:
            uid = str(candidate_uid)
            break
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    user["google_auth"] = {"sub": sub, "email": email}
    user["google_linked"] = True
    user["display_name"] = display_name
    if email:
        user["email"] = email
    user.setdefault("auth_source", "google")
    habitflow.save_data(habitflow.data)
    return uid, user


@app.get("/api/auth/google")
def google_auth_start(request: Request) -> Response:
    """Return the Google authorization URL, or 404 if OAuth is unconfigured."""
    client_id = os.getenv("GOOGLE_CLIENT_ID", "").strip()
    if not client_id:
        raise HTTPException(status_code=404, detail="ورود با گوگل فعال نیست.")
    mode = request.query_params.get("mode", "login")
    if mode not in ("login", "link"):
        raise HTTPException(status_code=400, detail="Invalid Google authentication mode.")
    link_uid = None
    if mode == "link":
        link_uid = _user_from_session(request.cookies.get(SESSION_COOKIE))
        if link_uid is None or str(link_uid).startswith(("google:", "guest:", "test:")):
            raise HTTPException(status_code=401, detail="Sign in with Telegram before linking Google.")
    from urllib.parse import urlencode

    state = secrets.token_urlsafe(32)
    states = habitflow.data.setdefault("google_oauth_states", {})
    states[state] = {
        "mode": mode,
        "user_id": str(link_uid) if link_uid is not None else None,
        "expires_at": int(time()) + GOOGLE_STATE_TTL_SECONDS,
    }
    habitflow.save_data(habitflow.data)
    redirect_uri = _google_redirect_uri(request)
    params = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "access_type": "offline",
        "prompt": "select_account",
        "state": state,
    }
    response = Response(
        content=json.dumps({"url": "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(params)}),
        media_type="application/json",
    )
    response.set_cookie(
        GOOGLE_STATE_COOKIE,
        state,
        max_age=GOOGLE_STATE_TTL_SECONDS,
        httponly=True,
        secure=_secure_cookie_for_request(request),
        samesite="lax",
        path="/",
    )
    return response


@app.get("/api/auth/google/callback")
def google_auth_callback(request: Request, response: Response,
                         code: str = Query(default=""), state: str = Query(default=""),
                         error: str = Query(default=None)) -> RedirectResponse:
    from urllib.parse import urlencode

    base = _google_redirect_base(request)
    expected_state = request.cookies.get(GOOGLE_STATE_COOKIE, "")
    state_row = (habitflow.data.get("google_oauth_states") or {}).get(state)
    if (
        not state
        or not expected_state
        or not hmac.compare_digest(state, expected_state)
        or not isinstance(state_row, dict)
        or int(state_row.get("expires_at", 0)) <= int(time())
    ):
        return RedirectResponse(url=f"{base}/?auth_error=google_state")
    (habitflow.data.get("google_oauth_states") or {}).pop(state, None)
    if error:
        return RedirectResponse(url=f"{base}/?auth_error=google")
    client_id = os.getenv("GOOGLE_CLIENT_ID", "").strip()
    client_secret = os.getenv("GOOGLE_CLIENT_SECRET", "").strip()
    if not client_id or not client_secret:
        return RedirectResponse(url=f"{base}/?auth_error=google")

    redirect_uri = _google_redirect_uri(request)
    try:
        with httpx.Client(timeout=15.0) as client:
            token_resp = client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "code": code,
                    "client_id": client_id,
                    "client_secret": client_secret,
                    "redirect_uri": redirect_uri,
                    "grant_type": "authorization_code",
                },
                headers={"Accept": "application/json"},
            )
            token_data = token_resp.json()
            access_token = token_data.get("access_token")
            if not access_token:
                return RedirectResponse(url=f"{base}/?auth_error=google")
            info_resp = client.get(
                "https://openidconnect.googleapis.com/v1/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            info = info_resp.json()
    except Exception:
        return RedirectResponse(url=f"{base}/?auth_error=google")

    sub = str(info.get("sub") or "").strip()
    if not sub:
        return RedirectResponse(url=f"{base}/?auth_error=google")
    email = (info.get("email") or "").strip()
    display_name = (info.get("name") or email.split("@", 1)[0] or "کاربر گوگل").strip()[:80]

    google_uid = f"google:{sub}"
    link_uid = state_row.get("user_id") if state_row.get("mode") == "link" else None
    if link_uid:
        uid = str(link_uid)
        user = habitflow.get_user(uid)  # type: ignore[arg-type]
        # OAuth proves control of this Google identity.  If it already has a
        # live account, merge that account into the authenticated account
        # instead of silently leaving the user's data stranded or doing
        # nothing.  A target with a different Google identity is ambiguous.
        google_source_uid = None
        for candidate_uid, candidate in (habitflow.data.get("users") or {}).items():
            if not isinstance(candidate, dict) or isinstance(candidate.get("merged_into"), str):
                continue
            if str(candidate_uid) == google_uid or (
                candidate.get("google_auth") or {}
            ).get("sub") == sub:
                google_source_uid = str(candidate_uid)
                break
        target_google_sub = str((user.get("google_auth") or {}).get("sub") or "")
        if target_google_sub and target_google_sub != sub:
            return RedirectResponse(url=f"{base}/?auth_error=google_link_conflict")
        if google_source_uid and google_source_uid != uid:
            from .services import accounts as acct

            acct.merge_accounts(habitflow.data, uid, google_source_uid)
        user["google_auth"] = {"sub": sub, "email": email}
        user["google_linked"] = True
        user["display_name"] = display_name
        if email:
            user["email"] = email
        user.setdefault("auth_source", "google")
        habitflow.save_data(habitflow.data)
    else:
        # A previously linked Google identity must resolve to its canonical
        # account rather than creating a second Google account.
        uid, user = _resolve_google_login_user(sub, email, display_name)

    from .services.admin_auth import audit_log
    audit_log(habitflow.data, "account.google", uid, target=uid,
              summary="Google OAuth sign-in")
    habitflow.save_data(habitflow.data)

    token = _create_browser_session(uid)
    redirect = RedirectResponse(url=f"{base}/?auth=google")
    _set_session_cookie(redirect, request, token)
    redirect.delete_cookie(GOOGLE_STATE_COOKIE, path="/")
    return redirect


@app.post("/api/auth/google/token")
def google_token_login(payload: GoogleTokenPayload, request: Request, response: Response) -> dict[str, Any]:
    """Exchange a natively-minted Google ID token for a browser session.

    The Android app obtains this token through Credential Manager, so no client
    secret or authorization code ever reaches the device. Signature verification
    happens at Google; issuer, audience and expiry are enforced here.
    """
    if not _google_allowed_audiences():
        raise HTTPException(status_code=404, detail="ورود با گوگل فعال نیست.")
    claims = _verify_google_id_token(payload.id_token.strip())
    if claims is None:
        raise HTTPException(status_code=401, detail="ورود با گوگل ناموفق بود.")
    sub = str(claims.get("sub") or "").strip()
    if not sub:
        raise HTTPException(status_code=401, detail="ورود با گوگل ناموفق بود.")
    email = str(claims.get("email") or "").strip()
    display_name = (
        str(claims.get("name") or "").strip() or email.split("@", 1)[0] or "کاربر گوگل"
    )[:80]
    uid, user = _resolve_google_login_user(sub, email, display_name)

    from .services.admin_auth import audit_log

    audit_log(habitflow.data, "account.google", uid, target=uid,
              summary="Google token sign-in (native)")
    habitflow.save_data(habitflow.data)

    token = _create_browser_session(uid)
    _set_session_cookie(response, request, token)
    return {
        "authenticated": True,
        "user": {"id": uid, "name": habitflow.public_display_name(user)},
    }


# ============================================================
# GOOGLE HEALTH (successor to Google Fit; gated on GOOGLE_HEALTH_CLIENT_ID /
# GOOGLE_HEALTH_CLIENT_SECRET — see docs/GOOGLE_FIT_RESEARCH.md)
# ============================================================

GOOGLE_HEALTH_STATE_COOKIE = "habitflow_health_state"
GOOGLE_HEALTH_STATE_TTL_SECONDS = 600


def _google_health_status_payload(user: dict[str, Any]) -> dict[str, Any]:
    conn = user.get("google_health") if isinstance(user.get("google_health"), dict) else {}
    data = user.get("google_health_data") if isinstance(user.get("google_health_data"), dict) else {}
    return {
        "configured": _google_health_enabled(),
        "connected": bool(conn.get("refresh_token") or conn.get("access_token")),
        "synced_at": data.get("synced_at"),
        "steps": data.get("steps") if isinstance(data.get("steps"), list) else [],
        "weight": data.get("weight") if isinstance(data.get("weight"), list) else [],
    }


def _google_health_enabled() -> bool:
    from .services import google_health as _google_health

    return _google_health.enabled()


@app.get("/api/google-health/status")
def google_health_status(
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Everything the UI needs to render (or hide) the connection row.

    `configured` is the honesty gate: false means this deployment never gets a
    row, a button, or a promise — same contract as /api/auth/modes.
    """
    uid = require_registered_user(user_id, authorization, session_token)
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    return _google_health_status_payload(user)


@app.get("/api/google-health/connect")
def google_health_connect(
    request: Request,
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> Response:
    """Return the Google consent URL, or 404 when the deployment has no client."""
    from .services import google_health as _google_health

    uid = require_registered_user(user_id, authorization, session_token)
    if not _google_health.enabled():
        raise HTTPException(status_code=404, detail=_google_health.MSG_DISABLED)
    state = secrets.token_urlsafe(32)
    states = habitflow.data.setdefault("google_health_states", {})
    states[state] = {"user_id": str(uid), "expires_at": int(time()) + GOOGLE_HEALTH_STATE_TTL_SECONDS}
    habitflow.save_data(habitflow.data)
    redirect_uri = f"{_google_redirect_base(request)}/api/google-health/callback"
    url = _google_health.build_auth_url(redirect_uri, state)
    response = Response(content=json.dumps({"url": url}), media_type="application/json")
    response.set_cookie(
        GOOGLE_HEALTH_STATE_COOKIE,
        state,
        max_age=GOOGLE_HEALTH_STATE_TTL_SECONDS,
        httponly=True,
        secure=_secure_cookie_for_request(request),
        samesite="lax",
        path="/",
    )
    return response


@app.get("/api/google-health/callback")
def google_health_callback(
    request: Request,
    code: str = Query(default=""),
    state: str = Query(default=""),
    error: str = Query(default=None),
) -> RedirectResponse:
    """Land back on Settings with an honest query flag either way.

    No silent failures: denied consent (`error=access_denied`), a dead exchange
    and a success each produce their own `?health=` value the Settings page
    turns into a toast — the row itself only ever shows what is actually stored.
    """
    from .services import google_health as _google_health

    base = _google_redirect_base(request)
    settings_url = f"{base}/settings"
    expected_state = request.cookies.get(GOOGLE_HEALTH_STATE_COOKIE, "")
    states = habitflow.data.get("google_health_states") or {}
    state_row = states.get(state)
    valid = (
        bool(state)
        and bool(expected_state)
        and hmac.compare_digest(state, expected_state)
        and isinstance(state_row, dict)
        and int(state_row.get("expires_at", 0)) > int(time())
    )
    if not valid:
        return RedirectResponse(url=f"{settings_url}?health=failed")
    states.pop(state, None)
    habitflow.save_data(habitflow.data)
    if error:
        # The user pressed "cancel" at Google — not a failure, a choice.
        redirect = RedirectResponse(url=f"{settings_url}?health=denied" if error == "access_denied"
                                  else f"{settings_url}?health=failed")
        redirect.delete_cookie(GOOGLE_HEALTH_STATE_COOKIE, path="/")
        return redirect
    if not _google_health.enabled():
        redirect = RedirectResponse(url=f"{settings_url}?health=failed")
        redirect.delete_cookie(GOOGLE_HEALTH_STATE_COOKIE, path="/")
        return redirect
    client_id = os.getenv("GOOGLE_HEALTH_CLIENT_ID", "").strip()
    client_secret = os.getenv("GOOGLE_HEALTH_CLIENT_SECRET", "").strip()
    redirect_uri = f"{base}/api/google-health/callback"
    try:
        tokens = _google_health.token_request(
            {
                "code": code,
                "client_id": client_id,
                "client_secret": client_secret,
                "redirect_uri": redirect_uri,
                "grant_type": "authorization_code",
            },
            failure=_google_health.MSG_CONNECT_FAILED,
        )
    except _google_health.GoogleHealthError:
        redirect = RedirectResponse(url=f"{settings_url}?health=failed")
        redirect.delete_cookie(GOOGLE_HEALTH_STATE_COOKIE, path="/")
        return redirect

    uid = str(state_row.get("user_id") or "")
    user = habitflow.get_user(uid) if uid else None  # type: ignore[arg-type]
    if user is None:
        redirect = RedirectResponse(url=f"{settings_url}?health=failed")
        redirect.delete_cookie(GOOGLE_HEALTH_STATE_COOKIE, path="/")
        return redirect
    from datetime import datetime, timezone

    now = time()
    previous = user.get("google_health") if isinstance(user.get("google_health"), dict) else {}
    user["google_health"] = {
        # A re-connect keeps the old refresh token unless Google rotated it —
        # prompting consent again must not silently drop an existing grant.
        "refresh_token": str(tokens.get("refresh_token") or previous.get("refresh_token") or ""),
        "access_token": str(tokens.get("access_token") or ""),
        "expires_at": int(now) + int(tokens.get("expires_in") or _google_health.DEFAULT_EXPIRES_IN),
        "scope": str(tokens.get("scope") or _google_health.SCOPE),
        "connected_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    habitflow.save_data(habitflow.data)

    from .services.admin_auth import audit_log

    audit_log(habitflow.data, "account.google_health", uid, target=uid,
              summary="Google Health connect")
    habitflow.save_data(habitflow.data)

    redirect = RedirectResponse(url=f"{settings_url}?health=ok")
    redirect.delete_cookie(GOOGLE_HEALTH_STATE_COOKIE, path="/")
    return redirect


@app.post("/api/google-health/sync")
def google_health_sync(
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Pull the trailing window (steps daily rollups + weight samples).

    Failures surface as the service's Persian message and change nothing —
    the previous good sync stays on screen instead of being replaced by zeros.
    """
    from .services import google_health as _google_health

    uid = require_registered_user(user_id, authorization, session_token)
    if not _google_health.enabled():
        raise HTTPException(status_code=404, detail=_google_health.MSG_DISABLED)
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    conn = user.get("google_health") if isinstance(user.get("google_health"), dict) else {}
    if not (conn.get("refresh_token") or conn.get("access_token")):
        raise HTTPException(status_code=409, detail=_google_health.MSG_NOT_CONNECTED)
    try:
        _google_health.sync(user, today=habitflow.today_key())
    except _google_health.GoogleHealthError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    habitflow.save_data(habitflow.data)
    return _google_health_status_payload(user)


@app.post("/api/google-health/disconnect")
def google_health_disconnect(
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Forget the tokens and the synced window for this account."""
    uid = require_registered_user(user_id, authorization, session_token)
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    user.pop("google_health", None)
    user.pop("google_health_data", None)
    habitflow.save_data(habitflow.data)

    from .services.admin_auth import audit_log

    audit_log(habitflow.data, "account.google_health", uid, target=uid,
              summary="Google Health disconnect")
    habitflow.save_data(habitflow.data)
    return {"ok": True}


# ============================================================
# DATA EXPORT & ACCOUNT DELETION (Play / privacy requirements)
# ============================================================

@app.get("/api/account/export")
def account_export(
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Return only the signed-in user's own data, never another user's."""
    from copy import deepcopy

    uid = require_registered_user(user_id, authorization, session_token)
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    groups: list[dict[str, Any]] = []
    for group_id, group in (habitflow.data.get("groups") or {}).items():
        if not isinstance(group, dict):
            continue
        members = group.get("members") or {}
        if not isinstance(members, dict):
            continue
        for member_id, membership in members.items():
            if str(member_id) == str(uid):
                groups.append({"group_id": str(group_id), "membership": deepcopy(membership)})
                break
    profile = deepcopy(user)
    # The TOTP secret and backup-code digests must never leave the server —
    # a stolen export file would otherwise defeat the second factor itself.
    # (Import ignores identity/security fields anyway, so nothing is lost.)
    profile.pop("two_factor", None)
    return {
        "exported_at": datetime.utcnow().isoformat(),
        "user_id": str(uid),
        "profile": profile,
        "group_memberships": groups,
    }


@app.post("/api/account/import")
def account_import(
    payload: dict[str, Any] = Body(...),
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Restore habits, history and streaks from a file produced by the export.

    The file is untrusted input, so only those three data collections are ever
    written: the `user_id` inside it is ignored (a restore always lands on the
    session's own account) and identity/security fields — display name, password
    hash, email, avatar, admin flags — are never copied from it. Shape is
    validated here; the load-time normalizer (main.py) repairs per-record
    details the same way it does for any other stored user.
    """
    from .services.admin_auth import audit_log

    uid = require_registered_user(user_id, authorization, session_token)
    profile = payload.get("profile")
    if not isinstance(profile, dict):
        raise HTTPException(status_code=400, detail="این فایل خروجی زنترا نیست.")
    habits = profile.get("habits")
    days = profile.get("days")
    streaks = profile.get("streaks")
    if not isinstance(habits, list) or not isinstance(days, dict) or not isinstance(streaks, dict):
        raise HTTPException(status_code=400,
                            detail="بخش عادت‌ها، تاریخچه یا دستاوردهای این فایل خراب است.")
    if not all(
        isinstance(habit, dict)
        and str(habit.get("id") or "").strip()
        and str(habit.get("name") or "").strip()
        for habit in habits
    ):
        raise HTTPException(status_code=400,
                            detail="هر عادت داخل فایل باید شناسه و نام معتبر داشته باشد.")

    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    user["habits"] = habits
    user["days"] = days
    user["streaks"] = streaks
    habitflow.save_data(habitflow.data)
    audit_log(habitflow.data, "account.restored", uid, target=uid,
              summary=f"Restored {len(habits)} habits from export")
    return {"ok": True, "habits": len(habits), "days": len(days)}


# --- CSV import (add-only merge; the JSON restore above is the replace path) ---

_CSV_TRUE = {"1", "true", "yes", "y", "x", "✓", "انجام", "بله"}
_CSV_FALSE = {"0", "false", "no", "n", "", "نشده", "خیر"}
_CSV_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")


def _csv_text(value: Any) -> str:
    """Map Persian/Arabic-Indic digits to Latin and trim, for uniform parsing."""
    if not isinstance(value, str):
        return ""
    return value.translate(_CSV_DIGITS).strip()


def _csv_date_key(raw: Any) -> Optional[str]:
    """Parse `YYYY-MM-DD` / `YYYY/MM/DD` (Jalali when the year is under 1700)."""
    text = _csv_text(raw).replace("/", "-")
    parts = text.split("-")
    if len(parts) != 3 or not all(parts):
        return None
    try:
        year, month, day = (int(part) for part in parts)
        if year < 1700:
            return jdatetime.date(year, month, day).togregorian().isoformat()
        return date(year, month, day).isoformat()
    except ValueError:
        return None


@app.post("/api/account/import-csv")
def account_import_csv(
    payload: dict[str, Any] = Body(...),
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Append habit completions from a CSV file; never deletes or rewrites.

    Columns (English headers): `date`, `habit`, optional `done`. Dates are
    Jalali when the year is under 1700, otherwise Gregorian, as `YYYY-MM-DD`
    or `YYYY/MM/DD`. Every row is validated before the first write, so a
    structurally broken file (no header columns, zero valid rows, too big)
    is rejected with 400 and the account stays untouched; row-level problems
    are only counted into `skipped`. Re-importing the same file is a no-op.
    """
    from .services.admin_auth import audit_log

    uid = require_registered_user(user_id, authorization, session_token)
    content = payload.get("content")
    if not isinstance(content, str):
        raise HTTPException(status_code=400, detail="محتوای CSV نامعتبر است.")
    if content.startswith("\ufeff"):
        content = content[1:]
    if not content.strip():
        raise HTTPException(status_code=400, detail="فایل CSV خالی است.")
    if len(content) > 500_000:
        raise HTTPException(status_code=400, detail="حجم CSV بیش از 500 کیلوبایت است.")

    lines = content.splitlines()
    delimiter = ";" if lines[0].count(";") > lines[0].count(",") else ","
    try:
        rows = list(csv.reader(io.StringIO(content), delimiter=delimiter))
    except csv.Error as error:
        raise HTTPException(
            status_code=400, detail="این فایل CSV قابل خواندن نیست."
        ) from error

    header = [_csv_text(cell).lower() for cell in (rows[0] if rows else [])]
    if "date" not in header or "habit" not in header:
        raise HTTPException(
            status_code=400,
            detail="ستون‌های date و habit در این فایل پیدا نشدند.",
        )
    if len(rows) - 1 > 5000:
        raise HTTPException(status_code=400, detail="CSV بیش از 5000 سطر دارد.")
    date_i = header.index("date")
    habit_i = header.index("habit")
    done_i = header.index("done") if "done" in header else None

    # Validate the whole file first — no store mutation happens before this passes.
    today = habitflow.today_key()
    parsed: list[tuple[str, str]] = []
    skipped = 0
    for row in rows[1:]:
        day_key = _csv_date_key(row[date_i]) if date_i < len(row) else None
        name = str(row[habit_i]).strip() if habit_i < len(row) else ""
        if day_key is None or not name or day_key > today:
            skipped += 1
            continue
        if done_i is not None:
            flag = _csv_text(row[done_i] if done_i < len(row) else "").lower()
            if flag in _CSV_FALSE:
                continue  # explicitly not done: not a completion, not an error
            if flag not in _CSV_TRUE:
                skipped += 1
                continue
        parsed.append((day_key, name[:80]))
    if not parsed:
        raise HTTPException(
            status_code=400, detail="هیچ سطر معتبری در این فایل پیدا نشد."
        )

    # Merge: match active habits by normalized name, create the missing ones.
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    live_before = sum(
        len(day.get("completed_habits", []))
        for day in user.get("days", {}).values()
        if isinstance(day, dict)
    )
    by_name = {
        str(habit.get("name", "")).strip().casefold(): habit
        for habit in user.get("habits", [])
        if habit.get("active", True)
    }
    created = 0
    completed = 0
    for day_key, name in parsed:
        habit = by_name.get(name.casefold())
        if habit is None:
            habit = habitflow.add_habit(uid, name)  # type: ignore[arg-type]
            by_name[name.casefold()] = habit
            created += 1
        habit_id = str(habit.get("id"))
        day = habitflow.get_day(uid, day_key)  # type: ignore[arg-type]
        bucket = day.setdefault("completed_habits", [])
        if habit_id in {str(item) for item in bucket}:
            continue  # already recorded — a re-import adds nothing twice
        bucket.append(habit_id)
        day.setdefault("completed_at", {})[habit_id] = datetime.now().isoformat()
        completed += 1

    # Lifetime counter: never shrinks, and counts exactly the rows just
    # added (streaks recompute from day records on read — no write needed).
    stats = user.setdefault("stats", {})
    stored_total = int(stats.get("habits_completed_total", 0) or 0)
    stats["habits_completed_total"] = max(stored_total, live_before) + completed
    habitflow.save_data(habitflow.data)
    audit_log(
        habitflow.data,
        "account.csv_imported",
        uid,
        target=uid,
        summary=f"CSV import: {completed} completions, {created} new habits",
    )
    return {"ok": True, "habits": created, "completed": completed, "skipped": skipped}


@app.delete("/api/account")
def account_delete(
    payload: DeleteAccountPayload,
    response: Response,
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, bool]:
    """Delete the authenticated account after explicit, re-authenticated consent.

    Only the user's own record, sessions, pending OAuth states and group
    memberships are removed. Groups, other users and aggregate reports survive.
    """
    from .services import accounts as acct
    from .services.admin_auth import audit_log

    uid = require_registered_user(user_id, authorization, session_token)
    if payload.confirm != "DELETE":
        raise HTTPException(status_code=400, detail="برای حذف حساب، تأیید لازم است.")
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    credentials = user.get("email_auth") or {}
    if credentials.get("password_hash"):
        if not payload.password or not acct.verify_password(
            payload.password, str(credentials["password_hash"])
        ):
            raise HTTPException(status_code=403, detail="رمز عبور اشتباه است.")

    # Audit before the user row disappears so the event keeps an actor id.
    audit_log(habitflow.data, "account.deleted", uid, target=uid,
              summary="Account deleted by owner")
    (habitflow.data.get("users") or {}).pop(str(uid), None)

    for digest, row in list(_session_store().items()):
        if isinstance(row, dict) and str(row.get("user_id")) == str(uid):
            _session_store().pop(digest, None)
    states = habitflow.data.get("google_oauth_states") or {}
    for state, row in list(states.items()):
        if isinstance(row, dict) and str(row.get("user_id")) == str(uid):
            states.pop(state, None)
    for group in (habitflow.data.get("groups") or {}).values():
        members = group.get("members") if isinstance(group, dict) else None
        if not isinstance(members, dict):
            continue
        for member_id in [key for key in members if str(key) == str(uid)]:
            members.pop(member_id, None)

    habitflow.save_data(habitflow.data)
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"deleted": True}


# ============================================================
# ACCOUNT LINKING (Telegram ⇄ Email)
# ============================================================

@app.get("/api/account/links/status")
def account_links_status(user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    uid = require_authenticated_user(user_id, authorization, session_token)
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    creds = user.get("email_auth") or {}
    is_telegram = not str(uid).startswith(("email:", "test:"))
    return {
        "telegram": {
            "connected": is_telegram or bool(creds.get("telegram_linked")),
            "username": user.get("username"),
            "account_id": str(uid),
        },
        "email": {
            "connected": bool(creds.get("email")),
            "email": creds.get("email"),
        },
    }


@app.post("/api/account/links/email")
def link_set_email(payload: LinkEmailPayload, request: Request, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Attach an email+password to the CURRENT account (e.g. a Telegram user
    who wants website login without Telegram)."""
    uid = require_authenticated_user(user_id, authorization, session_token)
    _auth_limiter_guard(request, "link")
    from .services import accounts as acct
    from .services.admin_auth import audit_log

    email = payload.email.strip()
    if not acct.valid_email(email):
        raise HTTPException(status_code=422, detail="ایمیل معتبر نیست.")
    password_error = acct.validate_password(payload.password)
    if password_error:
        raise HTTPException(status_code=422, detail=password_error)

    existing = acct.find_user_by_email(habitflow.data, email)
    if existing is not None and str(existing[0]) == str(uid):
        pass  # re-attaching own email = password update
    elif existing is not None:
        raise HTTPException(status_code=409, detail="این ایمیل به حساب دیگری متصل است.")

    if not acct.attach_email_credentials(habitflow.data, str(uid), email, payload.password):
        raise HTTPException(status_code=400, detail="اتصال ایمیل ناموفق بود.")
    audit_log(habitflow.data, "account.link_email", str(uid), target=str(uid),
              summary="Email credentials attached to account")
    habitflow.save_data(habitflow.data)
    return {"ok": True, "email": acct.normalize_email(email)}


# ============================================================
# TELEGRAM DESKTOP LINKING (secure code flow)
# ============================================================

class TelegramLinkStartPayload(BaseModel):
    pass


@app.post("/api/telegram/link/start")
def telegram_link_start(request: Request, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Create a short-lived single-use code; the user opens it in Telegram."""
    uid = require_authenticated_user(user_id, authorization, session_token)
    _auth_limiter_guard(request, "tglink")
    from .services import telegram_linking as tlink

    result = tlink.start_link_request(habitflow.data, str(uid))
    habitflow.save_data(habitflow.data)
    bot_username = os.getenv("BOT_USERNAME", "").strip().lstrip("@")
    if not bot_username:
        # best-effort: derive from the running bot's cached stats
        bot_username = (habitflow.get_bot_stats().get("username") or "")
    return {
        **result,
        "bot_username": bot_username or None,
        "deep_link": (
            f"https://t.me/{bot_username}?start={result['code']}"
            if bot_username else None
        ),
    }


@app.get("/api/telegram/link/status")
def telegram_link_status(request_id: str = Query(min_length=8, max_length=64), user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Poll the link request — only the owning account may read it."""
    uid = require_authenticated_user(user_id, authorization, session_token)
    from .services import telegram_linking as tlink

    status = tlink.link_status(habitflow.data, str(uid), request_id)
    if status is None:
        raise HTTPException(status_code=404, detail="Link request not found.")
    return status


@app.post("/api/telegram/unlink")
def telegram_unlink(user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Remove the Telegram binding (reconnect later via a fresh code)."""
    uid = require_authenticated_user(user_id, authorization, session_token)
    from .services import telegram_linking as tlink

    changed = tlink.unlink_telegram(habitflow.data, str(uid))
    habitflow.save_data(habitflow.data)
    return {"ok": True, "changed": changed}


@app.get("/api/telegram/connection")
def telegram_connection_status(user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Honest Telegram connection state for the Connections page."""
    uid = require_authenticated_user(user_id, authorization, session_token)
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    uid_str = str(uid)
    is_native_telegram = not uid_str.startswith(("email:", "test:"))
    creds = user.get("email_auth") or {}
    linked_id = creds.get("telegram_linked_id")
    # A "connected" badge must reflect a real, verified link: either a native
    # Telegram account key or an explicit link with a numeric Telegram id.
    connected = is_native_telegram or (bool(creds.get("telegram_linked")) and str(linked_id or "").isdigit())
    return {
        "connected": connected,
        "mode": "native" if is_native_telegram else ("linked" if connected else "none"),
        "username": user.get("username"),
        "account_id": uid_str,
        "linked_telegram_id": str(linked_id) if linked_id else None,
        "bot_username": os.getenv("BOT_USERNAME", "").strip().lstrip("@")
                        or habitflow.get_bot_stats().get("username"),
    }


@app.post("/api/telegram/group/membership")
async def telegram_group_membership(
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Check membership using Telegram itself when a numeric group id is configured."""
    uid = require_authenticated_user(user_id, authorization, session_token)
    group_id = os.getenv("ZENTRA_GROUP_CHAT_ID", "").strip()
    if not group_id or not group_id.lstrip("-").isdigit():
        raise HTTPException(status_code=503, detail="شناسهٔ عددی گروه هنوز در Railway تنظیم نشده است.")

    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    uid_str = str(uid)
    telegram_id = uid_str if uid_str.isdigit() else str((user.get("email_auth") or {}).get("telegram_linked_id") or "")
    if not telegram_id.isdigit():
        raise HTTPException(status_code=400, detail="ابتدا حساب تلگرام را متصل کن.")

    from .services.bot_runtime import get_bot_runtime
    runtime = get_bot_runtime()
    if runtime is None or runtime[0] is None or runtime[1] is None:
        raise HTTPException(status_code=503, detail="ربات تلگرام فعلاً آماده نیست.")

    app_obj, loop = runtime
    try:
        future = asyncio.run_coroutine_threadsafe(
            app_obj.bot.get_chat_member(int(group_id), int(telegram_id)),
            loop,
        )
        member = await asyncio.wrap_future(future)
    except Exception as exc:
        logger.warning("Telegram group membership check failed: %s", exc)
        raise HTTPException(status_code=502, detail="بررسی عضویت در گروه ناموفق بود.") from exc

    status = str(getattr(member, "status", ""))
    joined = status in {"creator", "administrator", "member", "restricted"}
    return {"joined": joined, "status": status, "group_id": group_id}


@app.post("/api/account/links/code")
def create_link_code_endpoint(user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Generate a short-lived code INSIDE the authenticated MiniApp."""
    uid = require_authenticated_user(user_id, authorization, session_token)
    if str(uid).startswith(("email:", "test:")):
        raise HTTPException(status_code=400, detail="این کد فقط از داخل تلگرام قابل ساخت است.")
    from .services.accounts import create_link_code

    code = create_link_code(habitflow.data, str(uid))
    habitflow.save_data(habitflow.data)
    return {"code": code, "expires_in_seconds": 900}


@app.post("/api/account/links/merge")
def link_merge_endpoint(payload: LinkCodePayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Preview (confirm=false) then perform (confirm=true) a merge of the
    Telegram account identified by `code` into the current account."""
    uid = require_authenticated_user(user_id, authorization, session_token)
    current_uid = str(uid)
    from .services import accounts as acct
    from .services.admin_auth import audit_log

    preview = acct.peek_link_code(habitflow.data, payload.code)
    if preview is None:
        raise HTTPException(status_code=400, detail="کد نامعتبر یا منقضی است.")
    source_uid = preview["source_uid"]
    if source_uid == current_uid:
        raise HTTPException(status_code=400, detail="این کد مربوط به همین حسابت است.")
    if not payload.confirm:
        return {"preview": True, **acct.merge_preview(habitflow.data, current_uid, source_uid)}

    merged = acct.merge_accounts(habitflow.data, current_uid, source_uid)
    audit_log(habitflow.data, "account.merge", current_uid, target=current_uid,
              summary=f"Merged {source_uid} into {current_uid}")
    habitflow.save_data(habitflow.data)
    return {"ok": True, "merged_from": source_uid, "xp_total": int(merged.get("xp_total", 0))}


class OnboardingCompletePayload(BaseModel):
    goal: str = Field(default="", max_length=32)


@app.post("/api/onboarding/complete")
def onboarding_complete(payload: OnboardingCompletePayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Persist onboarding completion so it follows the user across devices."""
    uid = require_authenticated_user(user_id, authorization, session_token)
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    state = user.setdefault("onboarding", {})
    if not isinstance(state, dict):
        state = {}
        user["onboarding"] = state
    already = bool(state.get("done"))
    state["done"] = True
    if payload.goal:
        state["goal"] = payload.goal.strip()[:32]
    state["completed_at"] = datetime.now().isoformat()
    habitflow.save_data(habitflow.data)
    return {"ok": True, "already_done": already}


@app.get("/api/onboarding/status")
def onboarding_status(user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    uid = require_authenticated_user(user_id, authorization, session_token)
    user = habitflow.get_user(uid)  # type: ignore[arg-type]
    state = user.get("onboarding") or {}
    # Users who already completed the BOT tutorial are not shown web onboarding.
    done = (isinstance(state, dict) and bool(state.get("done"))) \
        or bool(user.get("tutorial_completed"))
    return {"done": done,
            "goal": state.get("goal") if isinstance(state, dict) else None}


@app.get("/api/habits")
def get_habits(user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, list[dict]]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    from .domain.schedules import describe_schedule, period_progress, schedule_of

    user = habitflow.get_user(user_id)
    today = date.fromisoformat(habitflow.today_key())
    rows = []
    for habit in habitflow.get_active_habits(user_id):
        row = {
            "id": str(habit["id"]),
        "name": habit.get("name", ""),
        "schedule": schedule_of(habit),
        "schedule_label": describe_schedule(schedule_of(habit)),
        "icon": habit.get("icon", ""),
        "color": habit.get("color", ""),
        "description": habit.get("description", ""),
        "goal": habit.get("goal", ""),
        "reminder": habit.get("reminder", ""),
        "category": habit.get("category", ""),
    }
        try:
            row["period"] = period_progress(habit, user.get("days", {}), today)
        except Exception:
            row["period"] = None
        rows.append(row)
    return {"habits": rows}


@app.post("/api/habits")
def create_habit(payload: HabitPayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_registered_user(user_id, authorization, session_token)
    from .domain.schedules import normalize_schedule

    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="نام عادت نمی‌تواند خالی باشد.")
    schedule = normalize_schedule(payload.schedule)
    # weekday habits must select at least one day (validated server-side)
    if schedule["type"] == "weekdays" and not schedule.get("days_of_week"):
        raise HTTPException(status_code=422, detail="حداقل یک روز هفته را انتخاب کن.")
    return habitflow.add_habit(
        user_id, name, schedule,
        icon=payload.icon.strip()[:64] or None,
        color=payload.color.strip()[:16] or None,
        description=payload.description.strip()[:120] or None,
        goal=payload.goal.strip()[:80] or None,
        reminder=payload.reminder.strip()[:5] or None,
        category=payload.category.strip()[:80] or None,
    )


@app.patch("/api/habits/{habit_id}")
def patch_habit(habit_id: str, payload: HabitUpdatePayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Edit a habit's name and/or schedule."""
    user_id = require_registered_user(user_id, authorization, session_token)
    from .domain.schedules import normalize_schedule

    if habitflow.find_habit(user_id, habit_id) is None:
        raise HTTPException(status_code=404, detail="عادت پیدا نشد.")
    schedule = normalize_schedule(payload.schedule) if payload.schedule is not None else None
    if schedule is not None and schedule["type"] == "weekdays" and not schedule.get("days_of_week"):
        raise HTTPException(status_code=422, detail="حداقل یک روز هفته را انتخاب کن.")
    updated = habitflow.update_habit(
        user_id, habit_id,
        name=payload.name if payload.name else None,
        schedule=schedule,
        icon=payload.icon.strip()[:64] if payload.icon is not None else None,
        color=payload.color.strip()[:16] if payload.color is not None else None,
        description=payload.description.strip()[:120] if payload.description is not None else None,
        goal=payload.goal.strip()[:80] if payload.goal is not None else None,
        reminder=payload.reminder.strip()[:5] if payload.reminder is not None else None,
        category=payload.category.strip()[:80] if payload.category is not None else None,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="عادت پیدا نشد.")
    return {"ok": True, "habit": {"id": str(updated["id"]), "name": updated["name"],
                                  "schedule": updated.get("schedule"),
                                  "icon": updated.get("icon", ""),
                                  "color": updated.get("color", ""),
                                  "description": updated.get("description", ""),
                                  "goal": updated.get("goal", ""),
                                  "reminder": updated.get("reminder", ""),
                                  "category": updated.get("category", "")}}


@app.post("/api/habits/{habit_id}/archive")
def archive_habit_endpoint(habit_id: str, payload: HabitArchivePayload, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Archive (pause) or restore a habit — history is preserved either way."""
    user_id = require_registered_user(user_id, authorization, session_token)
    if not habitflow.archive_habit(user_id, habit_id, bool(payload.archived)):
        raise HTTPException(status_code=404, detail="عادت پیدا نشد.")
    return {"ok": True, "archived": bool(payload.archived)}


@app.delete("/api/habits/{habit_id}")
def delete_habit_endpoint(habit_id: str, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_registered_user(user_id, authorization, session_token)
    if not habitflow.delete_habit(user_id, habit_id):
        raise HTTPException(status_code=404, detail="عادت پیدا نشد.")
    return {"ok": True}


@app.get("/api/month/{year}/{month}")
def get_month(year: int, month: int, user_id: Optional[int] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    return month_payload(user_id, year, month)


@app.get("/api/dashboard")
def get_dashboard(
    user_id: Optional[int] = Query(default=None),
    target_date: Optional[str] = Query(default=None, alias="date"),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    today = date.fromisoformat(habitflow.today_key())
    selected_date = parse_date(target_date) if target_date else today
    selected_key = selected_date.isoformat()
    day = habitflow.get_day(user_id, selected_key)
    jalali_today = jdatetime.date.fromgregorian(date=today)
    jalali_selected = jdatetime.date.fromgregorian(date=selected_date)
    snapshot = day.get("habit_snapshot", [])
    completed_ids = {str(item) for item in day.get("completed_habits", [])}
    habits = [
        {
            "id": str(habit["id"]),
            "name": habit.get("name", ""),
            "completed": str(habit["id"]) in completed_ids,
            "completed_at": day.get("completed_at", {}).get(str(habit["id"])),
            "streak": habitflow.habit_streaks(user_id, str(habit["id"])),
        }
        for habit in snapshot
    ]
    month = month_payload(user_id, jalali_selected.year, jalali_selected.month)
    return {
        "today": today.isoformat(),
        "jalali_today": f"{jalali_today.year:04d}-{jalali_today.month:02d}-{jalali_today.day:02d}",
        "selected_date": selected_key,
        "selected_jalali_date": f"{jalali_selected.year:04d}-{jalali_selected.month:02d}-{jalali_selected.day:02d}",
        "stats": habitflow.get_day_statistics(user_id, selected_key),
        "habits": habits,
        "checklist": day.get("checklist", []),
        "note": day.get("note", ""),
        "report": day.get("report"),
        "month": month,
    }


# ============================================================
# DAILY CHECKLIST API
# ============================================================

class ChecklistItemPayload(BaseModel):
    text: str = Field(min_length=1, max_length=200)
    category: str = Field(default="", max_length=32)
    icon: str = Field(default="", max_length=32)
    priority: str = Field(default="normal", max_length=16)


class ChecklistEditPayload(BaseModel):
    text: Optional[str] = Field(default=None, max_length=200)
    category: Optional[str] = Field(default=None, max_length=32)
    icon: Optional[str] = Field(default=None, max_length=32)
    priority: Optional[str] = Field(default=None, max_length=16)
    done: Optional[bool] = None


class ChecklistReorderPayload(BaseModel):
    order: list[str] = Field(min_length=1, max_length=200)


class FinalizePayload(BaseModel):
    action: str = Field(default="keep", max_length=16)
    now_iso: Optional[str] = None


@app.get("/api/checklist")
def get_checklist(
    target_date: Optional[str] = Query(default=None, alias="date"),
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    selected_date = parse_date(target_date) if target_date else date.fromisoformat(habitflow.today_key())
    selected_key = selected_date.isoformat()
    now = datetime.now(habitflow.SCHEDULE_TIMEZONE)
    now_time = now.time()
    show_finalization = now_time >= datetime_time(19, 0) or now_time < datetime_time(
        habitflow.DAY_BOUNDARY_HOUR, habitflow.DAY_BOUNDARY_MINUTE
    )
    return {
        "day": selected_key,
        "items": habitflow.get_day(user_id, selected_key).get("checklist", []),
        "show_finalization": show_finalization,
        "submitted": bool(habitflow.get_today(user_id).get("submitted")),
    }


@app.post("/api/checklist")
def add_checklist_item(
    payload: ChecklistItemPayload,
    target_date: Optional[str] = Query(default=None, alias="date"),
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    selected_key = parse_date(target_date).isoformat() if target_date else None
    item = habitflow.add_daily_checklist_item(
        user_id,
        payload.text,
        category=payload.category,
        icon=payload.icon,
        priority=payload.priority,
        day_key=selected_key,
    )
    return {"ok": True, "item": item}


@app.patch("/api/checklist/{item_id}")
def edit_checklist_item(
    item_id: str,
    payload: ChecklistEditPayload,
    target_date: Optional[str] = Query(default=None, alias="date"),
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    selected_key = parse_date(target_date).isoformat() if target_date else None
    outcome = habitflow.edit_daily_checklist_item(
        user_id, item_id,
        text=payload.text, category=payload.category,
        icon=payload.icon, priority=payload.priority, done=payload.done,
        day_key=selected_key,
    )
    if outcome is None:
        raise HTTPException(status_code=404, detail="Checklist item not found.")
    return {"ok": True, "item": outcome}


@app.delete("/api/checklist/{item_id}")
def delete_checklist_item(
    item_id: str,
    target_date: Optional[str] = Query(default=None, alias="date"),
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    selected_key = parse_date(target_date).isoformat() if target_date else None
    if not habitflow.delete_daily_checklist_item(user_id, item_id, selected_key):
        raise HTTPException(status_code=404, detail="Checklist item not found.")
    return {"ok": True}


@app.post("/api/checklist/reorder")
def reorder_checklist(
    payload: ChecklistReorderPayload,
    target_date: Optional[str] = Query(default=None, alias="date"),
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    selected_key = parse_date(target_date).isoformat() if target_date else None
    order = habitflow.reorder_daily_checklist(user_id, payload.order, selected_key)
    return {"ok": True, "order": order}


@app.get("/api/checklist/archive")
def get_checklist_archive(
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    user = habitflow.get_user(user_id)
    entries = list(reversed(user.get("checklist_archive", [])))
    return {"entries": entries}


@app.post("/api/day/finalize")
async def finalize_day_endpoint(
    payload: FinalizePayload,
    user_id: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    now = None
    if payload.now_iso:
        try:
            now = datetime.fromisoformat(payload.now_iso)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid now_iso timestamp.")
    outcome = habitflow.finalize_user_day(user_id, action=payload.action, now=now)

    # Claim completed weekly/extra challenges on day submission so web-only
    # users get their rewards (mirrors the telegram /stats + scheduler hooks).
    try:
        from .services.progression import claim_extra_challenges, claim_weekly_if_done

        _today = date.fromisoformat(habitflow.today_key())
        claim_weekly_if_done(habitflow.data, str(user_id), _today, save=lambda: habitflow.save_data(habitflow.data))
        claim_extra_challenges(habitflow.data, str(user_id), _today, save=lambda: habitflow.save_data(habitflow.data))
    except Exception:
        logger.exception("Challenge claim failed during day finalize for %s", user_id)

    # --------------------------------------------------------
    # BUILD + DELIVER REPORT TO TELEGRAM (mirrors bot submit_report)
    # --------------------------------------------------------
    sent = 0
    failed = 0
    queued = False
    try:
        from .services.admin_reports import (
            PRIMARY_ADMIN_ID,
            create_report,
            deliver_report,
            report_group_destination,
            report_destinations,
        )
        from .services.bot_runtime import get_bot_runtime

        user = habitflow.get_user(user_id)
        user_name = ""
        if isinstance(user, dict):
            user_name = user.get("first_name", "") or user.get("display_name", "") or ""

        report_text = habitflow.build_daily_report(user_id, user_name or None)

        # Store the full report text on the day record (matching bot handler).
        now_for_day = now or datetime.now(habitflow.SCHEDULE_TIMEZONE)
        day_key = habitflow.effective_day_date(now_for_day).isoformat()
        day = habitflow.get_day(user_id, day_key)
        day["report"] = report_text
        habitflow.save_data(habitflow.data)

        destinations = report_destinations()
        if PRIMARY_ADMIN_ID not in destinations:
            destinations = [PRIMARY_ADMIN_ID, *destinations]

        if not destinations:
            logger.warning(
                "No admin report destinations configured; finalize for "
                "user %s is stored but NOT delivered.", user_id,
            )
        else:
            report_entry = create_report(
                habitflow.data,
                "user_submission",
                title=f"گزارش روزانه {user_name}" if user_name else "گزارش روزانه HabitFlow",
                text=report_text,
                destinations=destinations,
            )
            habitflow.save_data(habitflow.data)

            app_obj, _loop = get_bot_runtime()
            if app_obj is not None and getattr(app_obj, "bot", None) is not None:
                try:
                    sent, failed = await deliver_report(
                        app_obj, report_entry, habitflow.data,
                        save=lambda: habitflow.save_data(habitflow.data),
                    )
                except Exception as deliver_error:
                    logger.exception(
                        "Immediate admin delivery failed for report %s: %s",
                        report_entry.get("id"), deliver_error,
                    )
                    failed = len(destinations)
            else:
                queued = True
                logger.info(
                    "No live bot runtime; report %s queued for later delivery.",
                    report_entry.get("id"),
                )
    except Exception:
        logger.exception("Report delivery failed for finalize user %s", user_id)

    outcome["report_sent"] = sent
    outcome["report_failed"] = failed
    outcome["report_queued"] = queued
    return {"ok": True, **outcome}


@app.get("/api/stats")
def get_stats(
    user_id: Optional[int] = Query(default=None),
    year: Optional[int] = Query(default=None),
    month: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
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
    user_id: Optional[int] = Query(default=None),
    year: Optional[int] = Query(default=None),
    month: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    user = habitflow.get_user(user_id)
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
def toggle_habit(habit_id: str, user_id: Optional[int] = Query(default=None), target_date: str = Query(..., alias="date"), done: Optional[bool] = Query(default=None), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, Any]:
    """Flip today's tick, or set it explicitly when `done` is given.

    The explicit form exists for the offline queue: a client that lost its
    connection replays the change with the state it meant, so a request that
    had actually landed before the disconnect cannot be applied twice.
    """
    user_id = require_registered_user(user_id, authorization, session_token)
    parsed_date = parse_date(target_date)
    if parsed_date.isoformat() != habitflow.today_key():
        raise HTTPException(status_code=409, detail="رکوردهای روزهای گذشته فقط خواندنی هستند.")
    if habitflow.find_habit(user_id, habit_id) is None:
        raise HTTPException(status_code=404, detail="عادت پیدا نشد.")
    if done is None or habitflow.is_habit_completed(user_id, habit_id) != done:
        is_completed = habitflow.toggle_habit(user_id, habit_id)
    else:
        is_completed = done
    return {"habit_id": habit_id, "date": parsed_date.isoformat(), "completed": is_completed}


@app.post("/api/notes")
def save_note(payload: NotePayload, user_id: Optional[int] = Query(default=None), target_date: Optional[str] = Query(default=None, alias="date"), authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE)) -> dict[str, str]:
    user_id = require_authenticated_user(user_id, authorization, session_token)
    parsed_date = parse_date(target_date) if target_date else date.fromisoformat(habitflow.today_key())
    if parsed_date.isoformat() != habitflow.today_key():
        raise HTTPException(status_code=409, detail="رکوردهای روزهای گذشته فقط خواندنی هستند.")
    day = habitflow.get_day(user_id, parsed_date.isoformat())
    day["note"] = payload.note.strip()
    habitflow.save_data(habitflow.data)
    return {"date": parsed_date.isoformat(), "note": day["note"]}


# ============================================================
# ADMIN CONTROL CENTER API
# ============================================================

from fastapi import Depends  # noqa: E402


def require_admin(
    minimum_role: str,
    user_id: Any,
) -> str:
    """Authorize an already-authenticated user id; returns the role.

    An admin's identity is resolved both from the session uid AND, when that
    uid is a linked web (email) account, from the Telegram id it is bound to —
    so linking Telegram to an email login never silently drops admin access.
    """
    from .services.admin_auth import ROLE_RANK, role_for

    role = role_for(user_id)
    if role is None and isinstance(user_id, str) and user_id.startswith("email:"):
        user = (habitflow.data.get("users") or {}).get(user_id)
        linked = (user or {}).get("email_auth", {}).get("telegram_linked_id") if isinstance(user, dict) else None
        if linked:
            role = role_for(linked)
    if role is None or ROLE_RANK[role] < ROLE_RANK[minimum_role]:
        raise HTTPException(status_code=403, detail="دسترسی مدیریتی لازم را ندارید.")
    return role


def admin_dep(minimum_role: str):
    def dependency(
        user_id: Optional[int] = Query(default=None),
        authorization: Optional[str] = Header(default=None),
        session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
    ) -> dict[str, Any]:
        uid = require_authenticated_user(user_id, authorization, session_token)
        return {"uid": uid, "role": require_admin(minimum_role, uid)}
    return dependency


admin_any = admin_dep("moderator")
admin_full = admin_dep("admin")
super_admin_dep = admin_dep("super_admin")


@app.get("/api/admin/session")
def admin_whoami(principal: dict = Depends(admin_any)) -> dict[str, Any]:
    return {"role": principal["role"], "uid": str(principal["uid"])}


@app.get("/api/admin/overview")
def admin_overview(principal: dict = Depends(admin_any)) -> dict[str, Any]:
    users = habitflow.data.get("users", {})
    today = date.fromisoformat(habitflow.today_key())
    active_today = sum(
        1 for row in users.values()
        if isinstance(row, dict) and isinstance(row.get("days", {}).get(today.isoformat()), dict)
        and row["days"][today.isoformat()].get("completed_habits")
    )
    telegram_users = sum(1 for key in users if not str(key).startswith(("email:", "test:")))
    email_users = sum(1 for key in users if str(key).startswith("email:"))
    groups = habitflow.data.get("groups", {})
    active_groups = [g for g in groups.values() if isinstance(g, dict) and g.get("active")]
    from .services.admin_reports import ensure_report_store

    queue = ensure_report_store(habitflow.data)
    pending_reports = sum(
        1 for report in queue
        if any(isinstance(s, dict) and s.get("status") in ("pending", "failed")
               for s in report.get("destinations", {}).values())
    )
    failed_jobs = sum(1 for r in queue
                      for s in r.get("destinations", {}).values()
                      if isinstance(s, dict) and s.get("status") == "exhausted")
    status = runtime_status(bool(habitflow.BOT_TOKEN))
    return {
        "total_users": len(users),
        "active_today": active_today,
        "telegram_users": telegram_users,
        "email_users": email_users,
        "connected_telegram_users": telegram_users,
        "groups_total": len(groups),
        "groups_active": len(active_groups),
        "bot_status": {
            "configured": bool(habitflow.BOT_TOKEN),
            "started": status.get("bot_started"),
            "last_error": status.get("bot_last_error"),
        },
        "failed_report_destinations": failed_jobs,
        "pending_reports": pending_reports,
    }


@app.get("/api/admin/groups")
def admin_groups(principal: dict = Depends(admin_any)) -> dict[str, Any]:
    from .services.admin_auth import effective_features
    from .services.groups import active_members, expected_members, now_in_group, local_today

    result = []
    today_iso = habitflow.today_key()
    for group in habitflow.data.get("groups", {}).values():
        if not isinstance(group, dict):
            continue
        now_local = now_in_group(group)
        day_key = local_today(group, now_local).isoformat()
        day = (group.get("days") or {}).get(day_key) or {}
        subs = day.get("submissions", {})
        members = active_members(group)
        expected = expected_members(habitflow.data, group)
        completed = len(subs)
        missed = max(len(expected) - completed, 0)
        champion_uid = day.get("champion_uid")
        member = (group.get("members") or {}).get(champion_uid or "", {}) if champion_uid else {}
        welcome_cfg = group.get("welcome") or {}
        last_summary_day = max((group.get("days") or {}).keys(), default=None)
        result.append({
            "id": group["id"],
            "title": group.get("title", ""),
            "type": group.get("type", ""),
            "active": bool(group.get("active")),
            "chat_id": group["id"],
            "member_count": len(members),
            "known_members": len(expected),
            "participants_today": completed,
            "missed_today": missed,
            "timezone": group.get("timezone"),
            "deadline": group.get("deadline"),
            "welcome_enabled": bool(welcome_cfg.get("enabled", True)),
            "auto_delete_seconds": int(welcome_cfg.get("delete_after_seconds", 600)),
            "champion": member.get("first_name") or member.get("username") or None,
            "last_activity": subs and max(s.get("at", "") for s in subs.values() if isinstance(s, dict)) or None,
            "last_summary_date": last_summary_day,
            "features": effective_features(habitflow.data, group),
        })
    return {"groups": result}


class GroupSettingsPatch(BaseModel):
    deadline: str | None = Field(default=None, max_length=5)
    timezone: str | None = Field(default=None, max_length=64)
    summary_hour: str | None = Field(default=None, max_length=5)
    reminder_minutes_before: list[int] | None = Field(default=None, max_length=8)
    welcome_enabled: bool | None = None
    welcome_text: str | None = Field(default=None, max_length=3500)
    welcome_auto_delete: bool | None = None
    delete_after_seconds: int | None = Field(default=None, ge=10, le=86400)
    features: dict[str, bool | None] | None = None
    # --- Bot Management Center: moderation / goodbye / tag ----
    moderation: dict[str, Any] | None = None
    goodbye_enabled: bool | None = None
    goodbye_text: str | None = Field(default=None, max_length=2000)
    goodbye_auto_delete: bool | None = None
    goodbye_delete_after_seconds: int | None = Field(default=None, ge=10, le=86400)
    tag_mention_new_member: bool | None = None
    tag_delete_after_seconds: int | None = Field(default=None, ge=10, le=86400)


@app.patch("/api/admin/groups/{chat_id}")
def admin_update_group(chat_id: str, payload: GroupSettingsPatch, principal: dict = Depends(admin_full)) -> dict[str, Any]:
    """Group settings require the ADMIN role — moderators are read-only."""
    from .services.admin_auth import GROUP_FEATURE_KEYS, audit_feature_change, audit_log, set_group_feature
    from .services.group_extras import ensure_group_extras
    from .services.groups import get_group, parse_hhmm

    group = get_group(habitflow.data, chat_id)
    if group is None:
        raise HTTPException(status_code=404, detail="گروه پیدا نشد.")
    ensure_group_extras(group)

    actor = str(principal["uid"])
    changed = []

    if payload.deadline:
        old = group.get("deadline")
        group["deadline"] = parse_hhmm(payload.deadline, str(group.get("deadline", "23:00")))
        if old != group["deadline"]:
            audit_log(habitflow.data, "group.deadline", actor, target=chat_id,
                      summary=f"{group.get('title')}: {old} → {group['deadline']}")
            changed.append("deadline")
    if payload.timezone:
        try:
            ZoneInfo(payload.timezone)
        except Exception as zone_error:
            raise HTTPException(status_code=422, detail="منطقه زمانی نامعتبر است.") from zone_error
        group["timezone"] = payload.timezone
        changed.append("timezone")
    if payload.summary_hour:
        group["summary_time"] = parse_hhmm(payload.summary_hour, "23:55")
        changed.append("summary_hour")
    if payload.reminder_minutes_before is not None:
        minutes = sorted({int(m) for m in payload.reminder_minutes_before if m > 0})
        group["reminder_minutes_before"] = minutes[:8]
        changed.append("reminders")
    if payload.welcome_enabled is not None:
        group.setdefault("welcome", {})["enabled"] = bool(payload.welcome_enabled)
        changed.append("welcome_enabled")
    if payload.welcome_auto_delete is not None:
        group.setdefault("welcome", {})["auto_delete"] = bool(payload.welcome_auto_delete)
        changed.append("welcome_auto_delete")
    if payload.delete_after_seconds is not None:
        group.setdefault("welcome", {})["delete_after_seconds"] = int(payload.delete_after_seconds)
        changed.append("delete_after_seconds")
    if payload.welcome_text is not None:
        group.setdefault("welcome", {})["text"] = html.escape(payload.welcome_text.strip())
        changed.append("welcome_text")
    if payload.features:
        for key, value in payload.features.items():
            if key in GROUP_FEATURE_KEYS:
                before = (group.get("features") or {}).get(key, "inherit")
                if set_group_feature(habitflow.data, group, key, value):
                    audit_feature_change(habitflow.data, actor, "group", key,
                                         before, value if value is not None else "inherit",
                                         target=chat_id)
                    changed.append(f"feature:{key}")

    # ---- Moderation configuration (sub-toggles default OFF) -------------
    if payload.moderation is not None:
        mod = group.setdefault("moderation", {})
        for key, value in payload.moderation.items():
            if key in ("enabled", "auto_warn", "spam", "flood", "link_filter",
                       "mention_spam", "caps_spam", "repeated", "cleanup"):
                mod[key] = bool(value)
                changed.append(f"moderation.{key}")
            elif key in ("action",):
                if value in ("delete", "warn", "mute"):
                    mod[key] = value
                    changed.append("moderation.action")
            elif key in ("threshold", "window"):
                try:
                    mod[key] = max(1, int(value))
                    changed.append(f"moderation.{key}")
                except (TypeError, ValueError):
                    pass

    # ---- Goodbye configuration ------------------------------------------
    if payload.goodbye_enabled is not None:
        group.setdefault("goodbye", {})["enabled"] = bool(payload.goodbye_enabled)
        changed.append("goodbye_enabled")
    if payload.goodbye_text is not None:
        group.setdefault("goodbye", {})["text"] = html.escape(payload.goodbye_text.strip())
        changed.append("goodbye_text")
    if payload.goodbye_auto_delete is not None:
        group.setdefault("goodbye", {})["auto_delete"] = bool(payload.goodbye_auto_delete)
        changed.append("goodbye_auto_delete")
    if payload.goodbye_delete_after_seconds is not None:
        group.setdefault("goodbye", {})["delete_after_seconds"] = int(payload.goodbye_delete_after_seconds)
        changed.append("goodbye_delete_after_seconds")

    # ---- Tag / mention everyone configuration ---------------------------
    if payload.tag_mention_new_member is not None:
        group.setdefault("tag", {})["mention_new_member"] = bool(payload.tag_mention_new_member)
        changed.append("tag_mention_new_member")
    if payload.tag_delete_after_seconds is not None:
        group.setdefault("tag", {})["delete_after_seconds"] = int(payload.tag_delete_after_seconds)
        changed.append("tag_delete_after_seconds")

    if changed:
        habitflow.save_data(habitflow.data)
        audit_log(habitflow.data, "group.settings", actor, target=chat_id,
                  summary=f"Updated: {', '.join(changed)} ({group.get('title')})")
    return {"ok": True, "changed": changed}


@app.get("/api/admin/groups/{chat_id}/detail")
def admin_group_detail(chat_id: str, principal: dict = Depends(admin_any)) -> dict[str, Any]:
    """Members, leaderboard and recent day records for one group."""
    from .services.group_extras import ensure_group_extras
    from .services.groups import (
        active_members, display_name, get_group, leaderboard,
    )

    group = get_group(habitflow.data, chat_id)
    if group is None:
        raise HTTPException(status_code=404, detail="گروه پیدا نشد.")
    ensure_group_extras(group)

    members = []
    for uid, member in (group.get("members") or {}).items():
        if not isinstance(member, dict):
            continue
        user = habitflow.data.get("users", {}).get(uid) or {}
        members.append({
            "uid": str(uid)[:4] + "…",
            "name": display_name(member, str(uid)),
            "status": member.get("status", "active"),
            "source": member.get("source", "join"),
            "miss_streak": int(member.get("miss_streak", 0)),
            "total_misses": int(member.get("total_misses", 0)),
            "xp": int(user.get("xp_total", 0)),
            "streak": int(user.get("checkin_streak_current", 0)),
        })
    members.sort(key=lambda row: -row["xp"])

    periods = {}
    for period in ("today", "week", "all"):
        rows = leaderboard(habitflow.data, group, period, today_key=habitflow.today_key())[:10]
        periods[period] = [
            {"rank": row["rank"], "name": row["name"], "xp_gained": row["xp_gained"],
             "streak": row["checkin_streak"]}
            for row in rows
        ]

    recent_days = []
    for day_key in sorted((group.get("days") or {}).keys(), reverse=True)[:14]:
        day = group["days"][day_key]
        if not isinstance(day, dict):
            continue
        subs = day.get("submissions") or {}
        champion_uid = day.get("champion_uid")
        champion_member = (group.get("members") or {}).get(champion_uid or "", {}) if champion_uid else {}
        recent_days.append({
            "date": day_key,
            "submitted": len(subs),
            "champion": display_name(champion_member, str(champion_uid)) if champion_member else None,
        })

    from .services.group_extras import goodbye_config, moderation_config, tag_config

    moderation = moderation_config(group)
    tag = tag_config(group)
    goodbye = goodbye_config(group)
    return {
        "members": members,
        "leaderboard": periods,
        "recent_days": recent_days,
        "welcome": {
            "enabled": bool((group.get("welcome") or {}).get("enabled", True)),
            "auto_delete": bool((group.get("welcome") or {}).get("auto_delete", True)),
            "delete_after_seconds": int((group.get("welcome") or {}).get("delete_after_seconds", 600)),
            "custom_text": (group.get("welcome") or {}).get("text"),
        },
        "moderation": {
            "enabled": bool(moderation.get("enabled", False)),
            "action": moderation.get("action", "delete"),
            "threshold": int(moderation.get("threshold", 5)),
            "window": int(moderation.get("window", 10)),
            "spam": bool(moderation.get("spam", False)),
            "flood": bool(moderation.get("flood", False)),
            "link_filter": bool(moderation.get("link_filter", False)),
            "mention_spam": bool(moderation.get("mention_spam", False)),
            "caps_spam": bool(moderation.get("caps_spam", False)),
            "repeated": bool(moderation.get("repeated", False)),
            "cleanup": bool(moderation.get("cleanup", False)),
            "auto_warn": bool(moderation.get("auto_warn", False)),
        },
        "goodbye": {
            "enabled": bool(goodbye.get("enabled", False)),
            "auto_delete": bool(goodbye.get("auto_delete", True)),
            "delete_after_seconds": int(goodbye.get("delete_after_seconds", 600)),
            "text": goodbye.get("text"),
        },
        "tag": {
            "mention_new_member": bool(tag.get("mention_new_member", False)),
            "delete_after_seconds": int(tag.get("delete_after_seconds", 600)),
            "cooldown_seconds": int(tag.get("cooldown_seconds", 3600)),
            "last_tag_at": tag.get("last_tag_at"),
            "feature_enabled": (group.get("features") or {}).get("tag_everyone", False),
        },
    }


@app.post("/api/admin/groups/{chat_id}/test-welcome")
def admin_test_welcome(chat_id: str, principal: dict = Depends(admin_full)) -> dict[str, Any]:
    """Queue a preview welcome message into the group (delivered by the bot's
    engine tick — the API process never touches Telegram directly)."""
    from .services.admin_auth import audit_log
    from .services.group_extras import ensure_group_extras, welcome_text
    from .services.groups import get_group

    group = get_group(habitflow.data, chat_id)
    if group is None:
        raise HTTPException(status_code=404, detail="گروه پیدا نشد.")
    ensure_group_extras(group)

    text = (group["welcome"] or {}).get("text") or welcome_text("Admin Preview")
    outbox: list[Any] = habitflow.data.setdefault("group_outbox", [])
    outbox.append({"chat_id": chat_id, "text": text})
    audit_log(habitflow.data, "group.test_welcome", str(principal["uid"]),
              target=chat_id, summary=f"Test welcome queued for {group.get('title')}")
    habitflow.save_data(habitflow.data)
    return {"queued": True}


@app.post("/api/admin/groups/{chat_id}/tag-everyone")
def admin_tag_everyone(chat_id: str, payload: dict[str, Any] | None = None,
                       principal: dict = Depends(admin_full)) -> dict[str, Any]:
    """Mention every active member of a group (delivered by the bot engine tick).

    Authorized admins only. Rate-limited per group (cooldown in tag config) and
    respects the ``tag_everyone`` feature flag — the bot never tags unless an
    admin explicitly enabled it.
    """
    from .services.group_extras import queue_tag_everyone
    from .services.groups import get_group

    group = get_group(habitflow.data, chat_id)
    if group is None:
        raise HTTPException(status_code=404, detail="گروه پیدا نشد.")
    note = html.escape(((payload or {}).get("message") or "").strip()[:500])
    try:
        count, messages = queue_tag_everyone(
            habitflow.data, group, note=note, actor=str(principal["uid"]))
    except ValueError as error:
        if str(error) == "disabled":
            raise HTTPException(status_code=403, detail="ویژگی Tag Everyone غیرفعال است.")
        if str(error) == "cooldown":
            raise HTTPException(status_code=429,
                                detail="تگ کردن هنوز در دسترس نیست (cooldown فعال است).")
        raise HTTPException(status_code=400, detail="عضو فعالی برای تگ کردن وجود ندارد.")
    habitflow.save_data(habitflow.data)
    return {"queued": True, "estimated_members": count, "messages": messages}


@app.get("/api/admin/bot")
def admin_bot_status(principal: dict = Depends(admin_any)) -> dict[str, Any]:
    """Live bot management overview (real metrics, not mock data)."""
    from . import main as habitflow_main

    groups = habitflow.data.get("groups", {})
    connected = [g for g in groups.values()
                 if isinstance(g, dict) and g.get("active")]
    today_key = habitflow.today_key()
    active_today = 0
    completions_today = 0
    for user in habitflow.data.get("users", {}).values():
        if not isinstance(user, dict) or user.get("merged_into"):
            continue
        day = (user.get("days") or {}).get(today_key)
        if isinstance(day, dict) and (day.get("submitted") or day.get("completed")):
            active_today += 1
        if isinstance(day, dict):
            completions_today += int(day.get("completed", 0))
    stats = habitflow_main.get_bot_stats()
    return {
        "bot_started": stats["started"],
        "username": stats["username"],
        "connected_groups": len(connected),
        "active_users_today": active_today,
        "messages_processed": stats["messages_processed"],
        "commands_processed": stats["commands_processed"],
        "errors": stats["errors"],
        "uptime_seconds": stats["uptime_seconds"],
        "today_completions": completions_today,
        "today_group_submissions": sum(
            len((g.get("days") or {}).get(today_key, {}).get("submissions", {}))
            for g in connected
        ),
    }


@app.get("/api/admin/analytics")
def admin_analytics(principal: dict = Depends(admin_any)) -> dict[str, Any]:
    """Aggregated admin analytics from real stored data."""
    from datetime import datetime, timedelta

    from .services.activity import aggregate_days, activity_summary
    from .services.groups import leaderboard
    from .services.progression import season_standings

    today_key = habitflow.today_key()
    users = habitflow.data.get("users", {})
    groups = habitflow.data.get("groups", {})

    new_users = 0
    xp_today = 0
    completions_today = 0
    for user in users.values():
        if not isinstance(user, dict) or user.get("merged_into"):
            continue
        created = str(user.get("created_at", ""))
        if created[:10] == today_key:
            new_users += 1
        day = (user.get("days") or {}).get(today_key)
        if isinstance(day, dict):
            completions_today += int(day.get("completed", 0))
            xp_today += int(day.get("xp", 0))

    # top groups by today's submissions
    group_activity = []
    for gid, g in groups.items():
        if not isinstance(g, dict) or not g.get("active"):
            continue
        subs = (g.get("days") or {}).get(today_key, {}).get("submissions", {})
        group_activity.append({"id": str(gid), "title": g.get("title", ""),
                                "submissions_today": len(subs)})
    group_activity.sort(key=lambda r: -r["submissions_today"])
    top_groups = group_activity[:8]

    # top users by XP
    top_users = sorted(
        ((str(uid), u) for uid, u in users.items()
         if isinstance(u, dict) and not habitflow.is_deleted_account(u)),
        key=lambda kv: -int(kv[1].get("xp_total", 0)),
    )[:8]
    top_users = [{"uid": uid[:4] + "…", "name": habitflow.resolved_display_name(u)[:24] or "—",
                  "xp": int(u.get("xp_total", 0))} for uid, u in top_users]

    active_groups = sum(1 for g in groups.values()
                        if isinstance(g, dict) and g.get("active"))
    season = season_standings(habitflow.data.get("seasons", {}).get("current"), 8) \
        if habitflow.data.get("seasons", {}).get("current") else []
    moderation_events = sum(
        1 for e in habitflow.data.get("audit_log", [])
        if isinstance(e, dict) and e.get("action") == "moderation.action"
    )
    welcome_msgs = sum(
        1 for e in habitflow.data.get("audit_log", [])
        if isinstance(e, dict) and e.get("action") in ("group.welcome", "group.test_welcome")
    )
    tag_ops = sum(
        1 for e in habitflow.data.get("audit_log", [])
        if isinstance(e, dict) and e.get("action") == "group.tag_everyone"
    )

    return {
        "today_active_users": sum(
            1 for u in users.values()
            if isinstance(u, dict) and not u.get("merged_into")
            and (u.get("days") or {}).get(today_key, {}).get("submitted")
        ),
        "new_users": new_users,
        "completions_today": completions_today,
        "xp_today": xp_today,
        "active_groups": active_groups,
        "total_groups": len(groups),
        "top_groups": top_groups,
        "top_users": top_users,
        "moderation_events": moderation_events,
        "welcome_messages": welcome_msgs,
        "tag_operations": tag_ops,
        "season_standings": season,
    }


@app.get("/api/admin/settings")
def admin_get_settings(principal: dict = Depends(admin_any)) -> dict[str, Any]:
    from .services.admin_auth import GLOBAL_FEATURE_DEFAULTS, ensure_bot_settings
    from .services.admin_reports import report_destinations

    settings = ensure_bot_settings(habitflow.data)
    return {
        "global_features": {key: settings.get(key, default) for key, default in GLOBAL_FEATURE_DEFAULTS.items()},
        "report_destinations_count": len(report_destinations()),
    }


class GlobalSettingsPatch(BaseModel):
    features: dict[str, bool]


@app.patch("/api/admin/settings")
def admin_update_settings(payload: GlobalSettingsPatch, principal: dict = Depends(admin_full)) -> dict[str, Any]:
    from .services.admin_auth import GLOBAL_FEATURE_DEFAULTS, audit_feature_change, set_global_feature

    actor = str(principal["uid"])
    changed = []
    for key, value in payload.features.items():
        if key in GLOBAL_FEATURE_DEFAULTS and set_global_feature(habitflow.data, key, value):
            audit_feature_change(habitflow.data, actor, "global", key,
                                 habitflow.data["bot_settings"].get(key), value)
            changed.append(key)
    if changed:
        habitflow.save_data(habitflow.data)
    return {"ok": True, "changed": changed}


@app.get("/api/admin/users")
def admin_users(limit: int = Query(default=100, ge=1, le=500), q: str = Query(default="", max_length=80), principal: dict = Depends(admin_any)) -> dict[str, Any]:
    query = q.strip().lower()
    rows = []
    for uid_key, user in habitflow.data.get("users", {}).items():
        if not isinstance(user, dict) or habitflow.is_deleted_account(user):
            continue
        creds = user.get("email_auth") or {}
        name = habitflow.resolved_display_name(user)
        handle = user.get("username", "")
        if query and query not in name.lower() and query not in handle.lower() \
                and query not in str(creds.get("email", "")).lower():
            continue
        rows.append({
            "id": str(uid_key),
            "name": name,
            "username": handle,
            "email": creds.get("email"),
            "kind": "telegram" if not str(uid_key).startswith(("email:", "test:")) else "email",
            "level": int((user.get("stats") or {}).get("level_seen", 1)),
            "xp": int(user.get("xp_total", 0)),
            "streak": int(user.get("checkin_streak_current", 0)),
            "created_at": user.get("created_at"),
        })
    rows.sort(key=lambda row: -row["xp"])
    return {"users": rows[:limit], "total": len(rows)}


@app.get("/api/admin/reports")
def admin_reports_list(limit: int = Query(default=30, ge=1, le=100), principal: dict = Depends(admin_any)) -> dict[str, Any]:
    from .services.admin_reports import ensure_report_store, report_destinations, serialize_report

    store = ensure_report_store(habitflow.data)
    destinations = report_destinations()

    # Roll up the latest delivery status for each configured admin destination
    # so the Bot Monitor can show "Admin #1 / #2 status" at a glance.
    destination_statuses: list[dict[str, Any]] = []
    for index, chat_id in enumerate(destinations, start=1):
        latest = None
        for report in reversed(store[-50:]):
            state = (report.get("destinations") or {}).get(str(chat_id))
            if isinstance(state, dict) and state.get("status"):
                latest = state.get("status")
                break
        destination_statuses.append({
            "index": index,
            "chat_id": chat_id,
            "last_status": latest or ("unknown" if store else "no_reports"),
        })

    return {
        "reports": [serialize_report(r) for r in reversed(store[-limit:])],
        "destinations_configured": len(destinations),
        "destination_statuses": destination_statuses,
    }


@app.post("/api/admin/reports/test")
def admin_send_test_report(principal: dict = Depends(super_admin_dep)) -> dict[str, Any]:
    from .services.admin_reports import create_report
    from .services.admin_auth import audit_log

    now_local = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    report = create_report(
        habitflow.data, "test",
        title="🧪 گزارش تست HabitFlow",
        text=f"این یک گزارش آزمایشی است.\n🕒 {now_local}\n✅ اگر این پیام را در همه مقصدهای مدیریتی می‌بینید، مسیر گزارش سالم است.",
    )
    audit_log(habitflow.data, "report.test", str(principal["uid"]), summary="Test report queued")
    habitflow.save_data(habitflow.data)
    from .services.admin_reports import serialize_report

    return {"queued": True, "report": serialize_report(report)}


@app.post("/api/admin/reports/{report_id}/retry")
def admin_retry_report(report_id: str, principal: dict = Depends(admin_full)) -> dict[str, Any]:
    from .services.admin_reports import ensure_report_store, reset_for_resend

    for report in ensure_report_store(habitflow.data):
        if report.get("id") == report_id:
            requeued = reset_for_resend(report)
            if requeued == 0:
                raise HTTPException(status_code=409, detail="این گزارش برای ارسال مجدد مجاز نیست.")
            habitflow.save_data(habitflow.data)
            return {"ok": True, "requeued_destinations": requeued}
    raise HTTPException(status_code=404, detail="گزارش پیدا نشد.")


@app.post("/api/report")
def submit_user_report(
    payload: ReportPayload,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    """Accept a report/feedback from any authenticated user and deliver it to
    the configured admin destinations.

    Delivery is attempted immediately through the live bot connection when one
    is available; otherwise (or on immediate failure) the report is persisted in
    the queue and drained by the scheduler. The response is *honest*: it never
    claims the message was delivered if it was only queued.
    """
    user_id = require_authenticated_user(None, authorization, session_token)
    user = habitflow.get_user(str(user_id))
    first = (user or {}).get("first_name") or ""
    last = (user or {}).get("last_name") or ""
    username = (user or {}).get("username") or ""
    display = " ".join(p for p in (first, last) if p).strip() or username or f"user {user_id}"

    kind_label = {
        "feedback": "Feedback / suggestion",
        "bug": "Bug report",
        "abuse": "Abuse report",
        "other": "Other",
    }.get(payload.kind, "Report")

    subject = (payload.subject or "").strip()
    message = payload.message.strip()
    page = (payload.page or "").strip()
    ip = _client_ip(request)

    title = f"Report {kind_label} - {display}"
    text_lines = [
        f"<b>{html.escape(kind_label)}</b> from <b>{html.escape(display)}</b>",
        f"id <code>{int(user_id)}</code>",
    ]
    if username:
        text_lines.append(f"username: @{html.escape(username)}")
    if subject:
        text_lines.append(f"subject: {html.escape(subject)}")
    if page:
        text_lines.append(f"page: {html.escape(page)}")
    text_lines.append(f"ip: {html.escape(ip)}")
    text_lines.append("")
    text_lines.append(html.escape(message))
    text = "\n".join(text_lines)

    from .services.admin_reports import (
        PRIMARY_ADMIN_ID,
        create_report,
        deliver_report,
        report_group_destination,
        report_destinations,
    )
    from .services.bot_runtime import get_bot_runtime
    from .services.admin_auth import audit_log

    if payload.destination == "group":
        group_id = report_group_destination()
        if group_id is None:
            raise HTTPException(
                status_code=503,
                detail="Group report destination is not configured with a numeric Telegram chat ID.",
            )
        destinations = [group_id]
    else:
        destinations = report_destinations()
        if PRIMARY_ADMIN_ID not in destinations:
            destinations = [PRIMARY_ADMIN_ID, *destinations]
    report = create_report(habitflow.data, "user_submission", title=title, text=text,
                           destinations=destinations)
    habitflow.save_data(habitflow.data)
    audit_log(habitflow.data, "report.submit", str(user_id),
              summary=f"{payload.kind} - {payload.destination} - {len(destinations)} destination(s)")

    delivered = 0
    failed = 0
    app, loop = get_bot_runtime()
    if app is not None and loop is not None and destinations:
        try:
            future = asyncio.run_coroutine_threadsafe(
                deliver_report(app, report, habitflow.data,
                               save=lambda: habitflow.save_data(habitflow.data)),
                loop,
            )
            delivered, failed = future.result(timeout=25)
        except Exception:
            logger.exception("Immediate report delivery failed; will retry via scheduler")
            delivered, failed = 0, 0

    queued = (delivered + failed) == 0 and len(destinations) > 0
    if delivered > 0 and failed == 0:
        message = "Your report was delivered to the admins."
    elif delivered > 0:
        message = "Your report was delivered, but delivery to some admins failed."
    elif failed > 0:
        message = "Your report was saved but delivery to admins failed; it will be retried."
    elif queued:
        message = "Your report was received and will be delivered to the admins shortly."
    else:
        message = "Your report was received, but no admin destinations are configured."
    return {
        "ok": True,
        "report_id": report["id"],
        "delivered": delivered,
        "failed": failed,
        "queued": queued,
        "destinations": len(destinations),
        "destination": payload.destination,
        "message": message,
    }


@app.get("/api/admin/announcements")
def admin_announcements(principal: dict = Depends(admin_any)) -> dict[str, Any]:
    from .services.announcements import ANNOUNCEMENTS, pending_destinations

    registry = habitflow.data.get("announcements", {})
    items = []
    for ann_id, definition in ANNOUNCEMENTS.items():
        if ann_id == "habitflow_major_update_v1":
            continue
        state = registry.get(ann_id) or {}
        users_pending, groups_pending = pending_destinations(habitflow.data, ann_id)
        sent_users = sum(1 for e in (state.get("users") or {}).values()
                         if isinstance(e, dict) and e.get("status") == "sent")
        sent_groups = sum(1 for e in (state.get("groups") or {}).values()
                          if isinstance(e, dict) and e.get("status") == "sent")
        items.append({
            "id": ann_id,
            "completed_at": state.get("completed_at"),
            "sent_users": sent_users,
            "sent_groups": sent_groups,
            "pending_users": len(users_pending),
            "pending_groups": len(groups_pending),
        })
    return {"announcements": items}


@app.get("/api/admin/audit-log")
def admin_audit(limit: int = Query(default=100, ge=1, le=500), principal: dict = Depends(admin_any)) -> dict[str, Any]:
    from .services.admin_auth import recent_audit

    return {"entries": recent_audit(habitflow.data, limit)}


@app.get("/api/admin/health")
def admin_health(principal: dict = Depends(admin_any)) -> dict[str, Any]:
    persistence = habitflow.persistence_status()
    status = runtime_status(bool(habitflow.BOT_TOKEN))
    store = habitflow.data.get("admin_report_queue", [])
    last_failed = None
    for report in reversed(store[-20:]):
        for chat_id, s in report.get("destinations", {}).items():
            if isinstance(s, dict) and s.get("status") in ("failed", "exhausted"):
                last_failed = {"report_id": report.get("id"), "destination": chat_id,
                               "error": s.get("error")}
                break
        if last_failed:
            break
    return {
        "bot": {
            "configured": bool(habitflow.BOT_TOKEN),
            "started": status.get("bot_started"),
            "stopped": status.get("bot_stopped"),
            "last_error": status.get("bot_last_error"),
        },
        "scheduler": {"engine": "minute-tick", "active": status.get("bot_started")},
        "persistence": persistence,
        "last_backup": persistence.get("last_backup"),
        "last_failed_delivery": last_failed,
    }


@app.post("/telegram-webhook")
async def telegram_webhook(request: Request):
    """Receive Telegram webhook updates and feed them into the live bot app.

    Active only in production webhook mode (RAILWAY_PUBLIC_DOMAIN / WEBHOOK_URL).
    A secret (derived from BOT_TOKEN) protects the endpoint from spoofed posts.
    """
    from .services.bot_runtime import get_bot_runtime
    from telegram import Update as TgUpdate

    rt = get_bot_runtime()
    if rt is None or rt[0] is None:
        return Response(status_code=503, content="bot not ready")
    app_obj, loop = rt
    secret = os.getenv("WEBHOOK_SECRET") or _webhook_secret()
    if secret and request.query_params.get("secret") != secret:
        return Response(status_code=403, content="forbidden")
    body = await request.body()
    if not body:
        return Response(status_code=400, content="empty")
    try:
        update = TgUpdate.de_json(json.loads(body), app_obj.bot)
    except Exception:
        logger.exception("webhook: failed to parse update")
        return Response(status_code=400, content="bad update")
    try:
        fut = asyncio.run_coroutine_threadsafe(app_obj.process_update(update), loop)
        fut.result(timeout=30)
    except Exception:
        logger.exception("webhook process_update failed")
        return Response(status_code=500, content="error")
    return Response(status_code=200, content="ok")


def _webhook_secret() -> "str | None":
    tok = os.getenv("BOT_TOKEN")
    if not tok:
        return None
    return hashlib.sha256(tok.encode()).hexdigest()[:32]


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
