import json
import logging
import os
import shutil
import threading
import uuid
from zoneinfo import ZoneInfo
from datetime import datetime, date, timedelta, time as datetime_time
from functools import wraps
from pathlib import Path
from typing import Any, Optional
from urllib.parse import urlparse, unquote

import html

from dotenv import load_dotenv
from telegram import (
    Update,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    ReplyKeyboardMarkup,
    MenuButtonCommands,
    WebAppInfo,
)
from telegram.constants import ParseMode

# Structured habit schedules (domain is the single source of truth).
from .domain import schedules as _schedules
# Display-name rules live in the domain so services can use them without
# importing this module (which would be circular).
from .domain.names import (  # noqa: F401  (re-exported for api.py)
    TOMBSTONE_DISPLAY_NAMES,
    is_deleted_account,
    public_display_name,
    resolved_display_name,
)
from telegram.error import (
    BadRequest,
    InvalidToken,
    NetworkError,
    TelegramError,
)
from telegram.ext import (
    Application,
    CallbackQueryHandler,
    ChatMemberHandler,
    CommandHandler,
    ContextTypes,
    ConversationHandler,
    MessageHandler,
    filters,
)

# ============================================================
# PATHS
# ============================================================

BASE_DIR = Path(__file__).resolve().parent
PROJECT_DIR = BASE_DIR.parent

ENV_PATHS = [
    BASE_DIR / ".env",
    PROJECT_DIR / ".env",
]

for env_path in ENV_PATHS:
    if env_path.exists():
        load_dotenv(env_path)
        break

DATA_DIR = Path(os.getenv("HABITFLOW_DATA_DIR", str(BASE_DIR))).expanduser()
DATA_DIR.mkdir(parents=True, exist_ok=True)
DATA_FILE = DATA_DIR / "habitflow_data.json"
DATA_BACKUP_FILE = DATA_DIR / "habitflow_data.backup.json"
DATA_INITIALIZED_MARKER = DATA_DIR / ".habitflow_data_initialized"
DATA_METADATA_FILE = DATA_DIR / ".habitflow_store.json"
ALLOW_NEW_DATA = os.getenv(
    "HABITFLOW_ALLOW_NEW_DATA",
    "false" if DATA_DIR == Path("/data") else "true",
).lower() == "true"
# The log lives next to the code by default (dev/tests). The desktop bundle
# points it elsewhere via HABITFLOW_LOG_FILE — it must NEVER be written inside
# DATA_DIR, because load_data() treats a non-empty data directory as a safety
# violation and refuses to run.
LOG_FILE = Path(os.getenv("HABITFLOW_LOG_FILE", str(BASE_DIR / "habitflow.log")))
DATA_LOCK = threading.RLock()
LAST_SAVE_AT: Optional[str] = None
LAST_BACKUP_AT: Optional[str] = None
DATA_INTEGRITY = "ok"
DATA_LAST_ERROR: Optional[str] = None

# Every save snapshots a timestamped copy of the data file. Without pruning
# these accumulate unboundedly and can exhaust the persistent volume quota,
# after which EVERY save fails (silent total persistence outage). Keep the
# newest ones only.
TIMESTAMPED_BACKUP_KEEP = 10


def synchronized(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        with DATA_LOCK:
            return function(*args, **kwargs)

    return wrapper

# ============================================================
# CONFIG
# ============================================================

BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
# Env-gated alternate Telegram Bot API endpoint — must include the trailing
# "/bot" (e.g. http://127.0.0.1:8081/bot). Unset keeps Telegram's official
# https://api.telegram.org/bot. Two real uses: the e2e bot-runtime tests run
# the genuine polling loop against a local stub through this switch, and a
# deployment that cannot reach api.telegram.org can point at a self-hosted or
# mirror Bot API server instead.
BOT_API_BASE_URL = os.getenv("BOT_API_BASE_URL", "").strip()
WEBAPP_URL = os.getenv("WEBAPP_URL", "").strip()
if not WEBAPP_URL:
    # On Railway the public domain is injected as an env var. Use it so the
    # Mini App menu button / inline buttons always point at the live deployment
    # instead of a stale hardcoded URL.
    _railway_domain = os.getenv("RAILWAY_PUBLIC_DOMAIN", "").strip()
    if _railway_domain:
        WEBAPP_URL = f"https://{_railway_domain}"
if not WEBAPP_URL:
    WEBAPP_URL = "https://zentraa.up.railway.app"
WEBAPP_URL = WEBAPP_URL.strip()
ZENTRA_GROUP_INVITE = "https://t.me/+s4Xs2WY21cEwNTE0"
ZENTRA_GROUP_TOPIC = "https://t.me/c/3794134453/549"

# Admin identities & report destinations resolve from env ONLY:
#   roles      → services/admin_auth.py  (SUPER_ADMIN_IDS, ADMIN_ID, ADMIN_CHAT_ID, …)
#   reports    → services/admin_reports.py (ADMIN_REPORT_DESTINATIONS + legacy fallbacks)
# Nothing sensitive is defaulted or hardcoded here anymore.

REMINDER_HOUR = int(os.getenv("REMINDER_HOUR", "20"))
REMINDER_MINUTE = int(os.getenv("REMINDER_MINUTE", "0"))
FINALIZATION_HOUR = int(os.getenv("FINALIZATION_HOUR", "23"))
FINALIZATION_MINUTE = int(os.getenv("FINALIZATION_MINUTE", "55"))

# Day boundary: anything before 02:00 belongs to the previous calendar day.
# All day-key calculations (habits, streaks, XP, reports, checklist, calendar,
# bot reports AND web finalization) must funnel through ``effective_day_date``
# so the boundary stays consistent everywhere (single source of truth).
DAY_BOUNDARY_HOUR = int(os.getenv("DAY_BOUNDARY_HOUR", "2"))
DAY_BOUNDARY_MINUTE = int(os.getenv("DAY_BOUNDARY_MINUTE", "0"))
USER_TIMEZONE = os.getenv("USER_TIMEZONE", "Asia/Tehran")
try:
    SCHEDULE_TIMEZONE = ZoneInfo(USER_TIMEZONE)
except Exception:
    print(f"Invalid USER_TIMEZONE {USER_TIMEZONE!r}; using UTC.")
    SCHEDULE_TIMEZONE = ZoneInfo("UTC")

DEBUG = os.getenv("DEBUG", "false").lower() == "true"

# ------------------------------------------------------------
# GAMIFICATION RULES (single source of truth: backend/domain/rules.py)
# ------------------------------------------------------------
from .domain import rules as _domain_rules  # noqa: E402

GAMIFICATION_XP = _domain_rules.XP
ACHIEVEMENT_XP = _domain_rules.ACHIEVEMENT_XP
MISS_RULES = _domain_rules.MISS_RULES

# ============================================================
# LOGGING
# ============================================================

logging.basicConfig(
    level=logging.DEBUG if DEBUG else logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    handlers=[
        logging.FileHandler(LOG_FILE, encoding="utf-8"),
        logging.StreamHandler(),
    ],
)
# Telegram Bot API URLs include the bot token. Keep transport logs quiet so
# credentials cannot be written to Railway logs.
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)

logger = logging.getLogger("Zentra")

if WEBAPP_URL:
    parsed_webapp_url = urlparse(WEBAPP_URL)
    if parsed_webapp_url.scheme != "https" or not parsed_webapp_url.netloc:
        logger.warning("WEBAPP_URL is invalid; the Mini App button is disabled.")
        WEBAPP_URL = ""
    else:
        WEBAPP_URL = f"{parsed_webapp_url.scheme}://{parsed_webapp_url.netloc}{parsed_webapp_url.path.rstrip('/')}"

if not WEBAPP_URL:
    logger.warning(
        "WEBAPP_URL is not configured; the Mini App button is disabled."
    )

# ============================================================
# CONVERSATION STATES
# ============================================================

ADD_HABIT = 1
ADD_CHECKLIST = 2
ADD_NOTE = 3

# Schedule selection sub-states for the add-habit conversation.
ADD_HABIT_SCHEDULE = 4    # choose a schedule type (inline keyboard)
ADD_HABIT_INTERVAL = 5    # awaiting interval-day count (text)
ADD_HABIT_TIMES = 6       # awaiting times-per-week/month count (text)
ADD_HABIT_WEEKDAYS = 7    # awaiting weekday selection (inline keyboard)

# حداکثر طول اسم عادت
MAX_HABIT_NAME_LENGTH = 25

TEXT_FILTER = (
    filters.TEXT
    & ~filters.COMMAND
    # PTB's COMMAND filter relies on bot_command ENTITIES, which real Telegram
    # clients attach but bridged/synthetic messages may omit. Exclude any
    # "/"-prefixed text as well so a command can never be captured as a habit
    # name, checklist item or daily note (and /cancel always hits the fallback).
    & ~filters.Regex(r"^/")
)

# ============================================================
# DATA HELPERS
# ============================================================

def empty_data() -> dict:
    return {
        "version": 2,
        "users": {},
        "admin_reports": {},
    }


def load_data() -> dict:
    """
    خواندن امن فایل JSON.
    اگر فایل وجود نداشته باشد یا خراب باشد،
    ساختار خالی برمی‌گرداند.
    """

    if not DATA_FILE.exists():
        if DATA_INITIALIZED_MARKER.exists() or any(DATA_DIR.iterdir()):
            raise RuntimeError(
                f"Data file is missing from an initialized or non-empty data directory: {DATA_FILE}"
            )
        if not ALLOW_NEW_DATA:
            raise RuntimeError(
                f"Data directory is empty and initialization is disabled: {DATA_DIR}"
            )
        return empty_data()

    try:
        with open(DATA_FILE, "r", encoding="utf-8") as file:
            raw = json.load(file)

        if not isinstance(raw, dict):
            logger.warning("Data file root is not a dictionary.")
            backup_path = DATA_FILE.with_name(
                f"{DATA_FILE.stem}.invalid.{datetime.now().strftime('%Y%m%d%H%M%S')}.json"
            )
            shutil.copy2(DATA_FILE, backup_path)
            raise RuntimeError(
                f"Data file has an invalid structure; refusing to replace it: {DATA_FILE}"
            )

        return raw

    except json.JSONDecodeError as error:
        logger.exception("JSON file is corrupted.")
        backup_path = DATA_FILE.with_name(
            f"{DATA_FILE.stem}.corrupted.{datetime.now().strftime('%Y%m%d%H%M%S')}.json"
        )

        try:
            shutil.copy2(DATA_FILE, backup_path)
            logger.warning(
                "Corrupted data file moved to %s",
                backup_path
            )
        except Exception:
            logger.exception("Could not backup corrupted JSON.")

        raise RuntimeError(
            f"Data file is corrupted; refusing to replace it: {DATA_FILE}"
        ) from error

    except OSError as error:
        logger.exception("Could not load data.")
        raise RuntimeError(
            f"Data file could not be read; refusing to start with empty data: {DATA_FILE}"
        ) from error


def _prune_timestamped_backups() -> None:
    """Keep only the newest TIMESTAMPED_BACKUP_KEEP timestamped data backups."""
    try:
        candidates = sorted(
            DATA_DIR.glob(f"{DATA_FILE.stem}.backup.*.json"),
            key=lambda path: path.name,
        )
        for old_backup in candidates[:-TIMESTAMPED_BACKUP_KEEP]:
            try:
                old_backup.unlink()
            except OSError:
                logger.exception("Could not prune old backup %s", old_backup)
    except OSError:
        logger.exception("Could not list timestamped backups for pruning.")


def save_data(data_to_save: dict) -> None:
    """
    ذخیره امن‌تر با فایل موقت.
    """

    global LAST_BACKUP_AT, LAST_SAVE_AT, DATA_INTEGRITY, DATA_LAST_ERROR

    if not isinstance(data_to_save, dict) or not isinstance(data_to_save.get("users"), dict):
        DATA_INTEGRITY = "error"
        raise ValueError("Refusing to save data with an invalid root/users structure.")

    temp_file = DATA_FILE.with_suffix(".tmp")

    with DATA_LOCK:
        try:
            # Free space FIRST: if the volume ever filled up, a post-save
            # prune would never run (the save itself fails first).
            _prune_timestamped_backups()

            with open(temp_file, "w", encoding="utf-8") as file:
                json.dump(
                    data_to_save,
                    file,
                    ensure_ascii=False,
                    indent=2,
                )
                file.flush()
                os.fsync(file.fileno())

            if DATA_FILE.exists():
                shutil.copy2(DATA_FILE, DATA_BACKUP_FILE)
                timestamped_backup = DATA_DIR / (
                    f"{DATA_FILE.stem}.backup.{datetime.now().strftime('%Y%m%d%H%M%S%f')}.json"
                )
                shutil.copy2(DATA_FILE, timestamped_backup)
                LAST_BACKUP_AT = datetime.now().isoformat()
            os.replace(temp_file, DATA_FILE)
            DATA_INITIALIZED_MARKER.touch(exist_ok=True)

            with open(DATA_FILE, "r", encoding="utf-8") as file:
                saved_data = json.load(file)
            if not isinstance(saved_data, dict) or not isinstance(saved_data.get("users"), dict):
                raise RuntimeError("Saved data failed post-write validation.")
            LAST_SAVE_AT = datetime.now().isoformat()
            DATA_INTEGRITY = "ok"
            DATA_LAST_ERROR = None
            if DATA_METADATA_FILE.exists():
                metadata = ensure_store_metadata()
                metadata["last_successful_save"] = LAST_SAVE_AT
                metadata["last_backup"] = LAST_BACKUP_AT or ""
                temporary_metadata = DATA_METADATA_FILE.with_suffix(".tmp")
                with open(temporary_metadata, "w", encoding="utf-8") as file:
                    json.dump(metadata, file, ensure_ascii=True, indent=2)
                    file.flush()
                    os.fsync(file.fileno())
                os.replace(temporary_metadata, DATA_METADATA_FILE)

        except Exception as save_error:
            DATA_INTEGRITY = "error"
            # Make the real cause observable via /api/persistence/status so a
            # silent persistence outage can be diagnosed without shell access.
            DATA_LAST_ERROR = (
                f"{type(save_error).__name__}: {save_error}"
            )[:500]
            logger.exception("Could not save data; existing data was left untouched.")

            try:
                if temp_file.exists():
                    temp_file.unlink()
            except OSError:
                logger.exception("Could not remove temporary data file.")
            raise


def make_id(prefix: str) -> str:
    """
    تمام IDها string هستند.

    مثال:
    habit_20260822111729573268
    check_20260822111729573268

    بنابراین هیچ‌جا نباید int(id) انجام شود.
    """

    timestamp = datetime.now().strftime("%Y%m%d%H%M%S%f")
    return f"{prefix}_{timestamp}"


def normalize_data(raw: Any) -> dict:
    """
    سازگاری با داده‌های قدیمی.

    مهم:
    IDهای قدیمی عددی یا string هر دو به string تبدیل می‌شوند.
    بنابراین مشکل:
    ValueError: invalid literal for int()
    دیگر نباید رخ دهد.
    """

    if not isinstance(raw, dict):
        raw = {}

    raw.setdefault("version", 2)
    raw.setdefault("users", {})
    raw.setdefault("admin_reports", {})
    raw.setdefault("admin_report_queue", [])
    raw.setdefault("audit_log", [])
    raw.setdefault("link_codes", {})

    if not isinstance(raw["users"], dict):
        raw["users"] = {}
    if not isinstance(raw["admin_reports"], dict):
        raw["admin_reports"] = {}
    if not isinstance(raw["admin_report_queue"], list):
        raw["admin_report_queue"] = []
    if not isinstance(raw["audit_log"], list):
        raw["audit_log"] = []
    if not isinstance(raw["link_codes"], dict):
        raw["link_codes"] = {}

    # global bot settings (v7): additive defaults only
    from .services.admin_auth import ensure_bot_settings as _ensure_bot_settings

    _ensure_bot_settings(raw)

    for user_id, user in list(raw["users"].items()):

        if not isinstance(user, dict):
            raw["users"][user_id] = {}
            user = raw["users"][user_id]

        user.setdefault("habits", [])
        user.setdefault("days", {})
        user.setdefault("created_at", datetime.now().isoformat())
        user.setdefault("display_name", "")
        user.setdefault("streaks", {})

        if not isinstance(user["habits"], list):
            user["habits"] = []

        if not isinstance(user["days"], dict):
            user["days"] = {}
        if not isinstance(user["streaks"], dict):
            user["streaks"] = {}

        # ----------------------------------------------------
        # NORMALIZE HABITS
        # ----------------------------------------------------

        valid_habits = []

        for habit in user["habits"]:

            if not isinstance(habit, dict):
                continue

            habit_id = habit.get("id")

            if habit_id is None or str(habit_id).strip() == "":
                habit["id"] = make_id("habit")
            else:
                habit["id"] = str(habit_id)

            habit["name"] = str(
                habit.get("name", "بدون نام")
            ).strip() or "بدون نام"

            habit["active"] = bool(
                habit.get("active", True)
            )

            habit.setdefault(
                "created_at",
                datetime.now().isoformat(),
            )

            valid_habits.append(habit)

        user["habits"] = valid_habits

        # ----------------------------------------------------
        # NORMALIZE DAYS
        # ----------------------------------------------------

        for day_key, day in list(user["days"].items()):

            if not isinstance(day, dict):
                user["days"][day_key] = {}
                day = user["days"][day_key]

            day.setdefault("completed_habits", [])
            day.setdefault("checklist", [])
            day.setdefault("note", "")
            day.setdefault("submitted", False)
            day.setdefault("submitted_at", None)
            day.setdefault("habit_snapshot", [])
            day.setdefault("completed_at", {})
            day.setdefault("report", None)

            if not isinstance(day["completed_habits"], list):
                day["completed_habits"] = []

            if not isinstance(day["checklist"], list):
                day["checklist"] = []

            if not isinstance(day["habit_snapshot"], list):
                day["habit_snapshot"] = []
            if not isinstance(day["completed_at"], dict):
                day["completed_at"] = {}

            # Older records only had completion IDs. Reconstruct their
            # historical habit list once, then never derive it again.
            if not day["habit_snapshot"]:
                try:
                    target_date = date.fromisoformat(str(day_key))
                except ValueError:
                    target_date = None
                if target_date is not None:
                    for habit in user["habits"]:
                        try:
                            created_date = datetime.fromisoformat(
                                habit.get("created_at", "")
                            ).date()
                        except (TypeError, ValueError):
                            created_date = date.min
                        deleted_at = habit.get("deleted_at")
                        try:
                            deleted_date = datetime.fromisoformat(deleted_at).date() if deleted_at else None
                        except (TypeError, ValueError):
                            deleted_date = None
                        if created_date <= target_date and (
                            deleted_date is None or target_date < deleted_date
                        ):
                            day["habit_snapshot"].append({
                                "id": str(habit["id"]),
                                "name": habit["name"],
                            })

            # همه IDهای completion را string کن
            normalized_completed = []

            for habit_id in day["completed_habits"]:

                if habit_id is None:
                    continue

                habit_id = str(habit_id)

                if habit_id not in normalized_completed:
                    normalized_completed.append(habit_id)

            day["completed_habits"] = normalized_completed

            # ------------------------------------------------
            # NORMALIZE CHECKLIST
            # ------------------------------------------------

            valid_checklist = []

            for item in day["checklist"]:

                if not isinstance(item, dict):
                    continue

                item_id = item.get("id")

                if item_id is None or str(item_id).strip() == "":
                    item["id"] = make_id("check")
                else:
                    item["id"] = str(item_id)

                # پشتیبانی از نسخه‌های احتمالی قبلی
                if "text" not in item:
                    item["text"] = item.get("name", "")

                item["text"] = str(
                    item.get("text", "")
                ).strip()

                item["done"] = bool(
                    item.get("done", False)
                )

                valid_checklist.append(item)

            day["checklist"] = valid_checklist

            day["note"] = str(
                day.get("note", "")
            )

            day["submitted"] = bool(
                day.get("submitted", False)
            )

    return raw


data_file_was_present = DATA_FILE.exists()
data = load_data()

from .migrations import run_migrations as _run_migrations


def ensure_store_metadata() -> dict[str, str]:
    if DATA_METADATA_FILE.exists():
        try:
            with open(DATA_METADATA_FILE, "r", encoding="utf-8") as file:
                metadata = json.load(file)
            if not isinstance(metadata, dict) or not isinstance(metadata.get("store_id"), str):
                raise ValueError("invalid metadata structure")
            return metadata
        except (OSError, ValueError, json.JSONDecodeError) as error:
            # The metadata file is pure bookkeeping (store_id, timestamps).
            # If it is corrupt we must NOT fail every future save: archive it
            # and regenerate. Previously a corrupt metadata file made
            # save_data raise forever, silently breaking ALL persistence.
            archive_path = DATA_METADATA_FILE.with_name(
                f"{DATA_METADATA_FILE.name}.corrupt.{datetime.now().strftime('%Y%m%d%H%M%S')}"
            )
            try:
                shutil.copy2(DATA_METADATA_FILE, archive_path)
                logger.warning(
                    "Corrupt store metadata archived to %s (%s); regenerating.",
                    archive_path,
                    error,
                )
            except OSError:
                logger.exception("Could not archive corrupt store metadata.")
    metadata = {
        "store_id": str(uuid.uuid4()),
        "initialized_at": datetime.now().isoformat(),
        "schema_version": str(data.get("version", 2)),
        "last_successful_save": datetime.now().isoformat() if not data_file_was_present else "",
        "last_backup": "",
    }
    temporary_metadata = DATA_METADATA_FILE.with_suffix(".tmp")
    with open(temporary_metadata, "w", encoding="utf-8") as file:
        json.dump(metadata, file, ensure_ascii=True, indent=2)
        file.flush()
        os.fsync(file.fileno())
    os.replace(temporary_metadata, DATA_METADATA_FILE)
    return metadata


_applied_migrations = _run_migrations(data)
data = normalize_data(data)
if _applied_migrations:
    # save_data snapshots a timestamped backup before rewriting, giving every
    # schema upgrade a rollback path on the persistent volume.
    logger.info("[DATA] Applied schema migrations: %s", ", ".join(_applied_migrations))
    save_data(data)
if not data_file_was_present:
    save_data(data)
else:
    DATA_INITIALIZED_MARKER.touch(exist_ok=True)


store_metadata = ensure_store_metadata()


def persistence_status() -> dict[str, Any]:
    try:
        file_exists = DATA_FILE.exists()
        file_size = DATA_FILE.stat().st_size if file_exists else 0
    except OSError:
        file_exists = False
        file_size = 0
    users = data.get("users", {})
    # Prefer the in-memory timestamps: they are live for the running process
    # (store_metadata is a boot-time snapshot that goes stale as saves happen).
    last_save = LAST_SAVE_AT or store_metadata.get("last_successful_save")
    last_backup = LAST_BACKUP_AT or store_metadata.get("last_backup")
    habits_count = sum(
        len(user.get("habits", []))
        for user in users.values()
        if isinstance(user, dict) and isinstance(user.get("habits", []), list)
    ) if isinstance(users, dict) else 0
    return {
        "status": "ok" if DATA_INTEGRITY == "ok" and file_exists else "error",
        "data_path": str(DATA_FILE),
        "data_exists": file_exists,
        "data_size": file_size,
        "users_count": len(users) if isinstance(users, dict) else 0,
        "habits_count": habits_count,
        "last_save": last_save,
        "last_backup": last_backup,
        "integrity": DATA_INTEGRITY,
        "last_save_error": DATA_LAST_ERROR,
    }

try:
    data_users = data.get("users", {})
    data_user_count = len(data_users) if isinstance(data_users, dict) else 0
    data_file_size = DATA_FILE.stat().st_size if DATA_FILE.exists() else 0
    logger.info(
        "[DATA] path=%s file_exists=%s file_size=%s users=%s",
        DATA_DIR.resolve(),
        DATA_FILE.exists(),
        data_file_size,
        data_user_count,
    )
except OSError:
    logger.exception("[DATA] Could not read data store metadata")

# ============================================================
# USER / DAY HELPERS
# ============================================================

def user_key(user_id: int) -> str:
    return str(user_id)


@synchronized
def get_user(user_id: int) -> dict:
    # Follow merged_into tombstone chains so the bot always operates on the
    # SAME account the web/Mini App uses. Without this, a merged user's bot
    # writes would land on a tombstone object (no "habits"/"days" keys),
    # crashing every handler and silently diverging state from the web app.
    key = resolve_canonical_uid(user_id)

    if key not in data["users"]:
        from .migrations import ensure_latest_user_shape

        data["users"][key] = {
            "habits": [],
            "days": {},
            "created_at": datetime.now().isoformat(),
            "display_name": "",
            "streaks": {},
        }
        ensure_latest_user_shape(data["users"][key])
        save_data(data)

    return data["users"][key]


def effective_day_date(now: datetime) -> date:
    """Map a wall-clock instant to the system "day" key.

    Before ``DAY_BOUNDARY_HOUR:DAY_BOUNDARY_MINUTE`` the instant belongs to
    the previous calendar day. Used by the bot AND the web API so both agree
    on which day record a submission belongs to.
    """
    if now.time() < datetime_time(DAY_BOUNDARY_HOUR, DAY_BOUNDARY_MINUTE):
        return now.date() - timedelta(days=1)
    return now.date()


def today_key() -> str:
    return effective_day_date(
        datetime.now(SCHEDULE_TIMEZONE)
    ).isoformat()


@synchronized
def get_day(user_id: int, day_key: Optional[str] = None) -> dict:
    """
    هر روز داده جدا دارد.

    پس با عوض شدن تاریخ:
    completed_habits روز جدید خالی است
    checklist روز جدید خالی است
    note روز جدید خالی است

    اما اطلاعات روزهای قبل باقی می‌ماند.
    """

    user = get_user(user_id)

    if day_key is None:
        day_key = today_key()

    if day_key not in user["days"]:
        habit_snapshot = [
            {"id": str(habit["id"]), "name": habit["name"]}
            for habit in user["habits"]
            if habit.get("active", True)
        ]
        user["days"][day_key] = {
            "completed_habits": [],
            "completed_at": {},
            "habit_snapshot": habit_snapshot,
            "checklist": [],
            "note": "",
            "submitted": False,
            "submitted_at": None,
            "report": None,
        }
        save_data(data)

    return user["days"][day_key]


def get_today(user_id: int) -> dict:
    return get_day(user_id)


def get_active_habits(user_id: int) -> list:
    user = get_user(user_id)

    return [
        habit
        for habit in user["habits"]
        if habit.get("active", True)
    ]


@synchronized
def record_user_display_name(user_id: int, display_name: str) -> None:
    user = get_user(user_id)
    display_name = display_name.strip()
    if display_name and user.get("display_name") != display_name:
        user["display_name"] = display_name
        save_data(data)


# Telegram deleted-account placeholders and merge tombstones are handled by
# backend/domain/names.py — imported above so every surface shares one rule.

@synchronized
def resolve_canonical_uid(telegram_user_id) -> str:
    """Follow merged_into tombstone chains to find the live account key.

    Returns the canonical uid string. If the user has not been merged, returns
    the original ``str(telegram_user_id)``.
    """
    uid = str(telegram_user_id)
    visited = set()
    max_depth = 20
    for _ in range(max_depth):
        if uid in visited:
            break
        visited.add(uid)
        user = data.get("users", {}).get(uid)
        if not isinstance(user, dict):
            break
        merged = user.get("merged_into")
        if isinstance(merged, str) and merged:
            uid = merged
        else:
            break
    return uid


def record_telegram_identity(user_id: int, username: str = "", first_name: str = "", last_name: str = "", full_name: str = "", photo_url: str = "") -> None:
    """Cache Telegram identity fields (display only — IDs remain the key)."""
    user = get_user(user_id)
    changed = False
    if username and user.get("username") != username:
        user["username"] = username
        changed = True
    if first_name and user.get("first_name") != first_name:
        user["first_name"] = first_name
        changed = True
    if last_name and user.get("last_name") != last_name:
        user["last_name"] = last_name
        changed = True
    if full_name and user.get("display_name") != full_name:
        user["display_name"] = full_name
        changed = True
    if photo_url and user.get("photo_url") != photo_url:
        user["photo_url"] = photo_url
        changed = True
    if changed:
        save_data(data)


@synchronized
def backfill_telegram_display_name(user_id: int, tg_user) -> None:
    """Fill blank name fields from the Telegram profile at login time.

    The bot deep-link login creates the account with an empty ``display_name``,
    so a brand-new account reached Settings with both the display name and the
    Telegram username rendering as dashes (Section 0.6). Only *empty* fields are
    filled — a name the user already set is never overwritten.
    """
    if not tg_user:
        return
    user = get_user(user_id)
    changed = False
    full_name = (getattr(tg_user, "full_name", "") or "").strip()
    if full_name and not public_display_name(user):
        user["display_name"] = full_name
        changed = True
    username = (getattr(tg_user, "username", "") or "").lstrip("@")
    if username and not str(user.get("username") or "").strip():
        user["username"] = username
        changed = True
    if changed:
        save_data(data)


def habit_streaks(user_id: int, habit_id: str) -> dict[str, int]:
    """Calculate one habit's current and best streak from immutable day records."""
    habit_id = str(habit_id)
    user = get_user(user_id)
    completed_dates = []
    for day_key, day in user.get("days", {}).items():
        if habit_id in {str(item) for item in day.get("completed_habits", [])}:
            try:
                completed_dates.append(date.fromisoformat(day_key))
            except ValueError:
                continue
    completed_dates = sorted(set(completed_dates))
    best = 0
    run = 0
    previous = None
    for completed_date in completed_dates:
        run = run + 1 if previous and completed_date == previous + timedelta(days=1) else 1
        best = max(best, run)
        previous = completed_date

    completed = set(completed_dates)
    current = 0
    cursor = date.fromisoformat(today_key())
    while cursor in completed:
        current += 1
        cursor -= timedelta(days=1)
    stored_best = get_user(user_id).get("streaks", {}).get(habit_id, {}).get("best", 0)
    return {"current": current, "best": max(best, int(stored_best or 0))}


def user_habit_streaks(user_id: int) -> list[dict[str, Any]]:
    user = get_user(user_id)
    return [
        {
            "id": str(habit["id"]),
            "name": habit.get("name", ""),
            **habit_streaks(user_id, str(habit["id"])),
        }
        for habit in user.get("habits", [])
    ]


# ============================================================
# GAMIFICATION SERVICES (XP / levels / achievements / groups)
# ============================================================

def award_xp(
    user_id: int | str,
    amount: int,
    reason: str,
    context_key: Optional[str] = None,
    chat_id: Optional[int | str] = None,
) -> tuple[bool, int]:
    """Idempotent XP mutation on the live data store (mirrors season ledger)."""
    from .domain.xp import UserXPAccessor
    from .services.progression import add_season_xp

    uid = str(user_id)
    users = data.setdefault("users", {})
    user = users.get(uid)
    if not isinstance(user, dict):
        return False, 0

    accessor = UserXPAccessor(
        user,
        today=today_key,  # aggregate under the schedule timezone's date
    )
    applied, total = accessor.award(amount, reason, context_key=context_key, chat_id=chat_id)
    if applied:
        try:
            add_season_xp(user, amount, data.get("seasons", {}).get("current"))
        except Exception:
            logger.exception("Season XP mirroring failed")
        save_data(data)
    return applied, total


def habits_completed_total(user_id: int) -> int:
    """Lifetime single-habit completions across all day records."""
    user = get_user(user_id)
    count = 0
    for day in user.get("days", {}).values():
        if isinstance(day, dict):
            count += len(day.get("completed_habits", []))
    stats = user.get("stats", {})
    return int(stats.get("habits_completed_total", 0)) or count


def sync_user_gamification_state() -> None:
    """Recompute streak fields + evaluate achievements for every known user.

    Called by the nightly engine and after meaningful actions. Cheap at the
    current scale; each user's streaks are derived from immutable records.
    """
    for uid, row in list(data.get("users", {}).items()):
        if not isinstance(row, dict) or isinstance(row.get("merged_into"), str):
            continue   # merged tombstones are no longer players
        try:
            evaluate_user_gamification(uid)
        except Exception:
            logger.exception("Gamification sync failed for user %s", uid)


def evaluate_user_gamification(user_id: int | str) -> dict[str, Any]:
    """Refresh streak aggregates and unlock any due achievements for one user."""
    from .domain import achievements as ach
    from .domain import levels, streaks as streaks_domain
    from .domain.xp import UserXPAccessor

    uid = str(user_id)
    user = data.get("users", {}).get(uid)
    if not isinstance(user, dict):
        return {}

    today = date.fromisoformat(today_key())
    checkin = streaks_domain.checkin_summary(user.get("days", {}), today)
    perfect = streaks_domain.perfect_summary(user.get("days", {}), today)

    user["checkin_streak_current"] = checkin["current"]
    user["checkin_streak_best"] = max(checkin["best"], int(user.get("checkin_streak_best", 0)))
    stats = user.setdefault("stats", {})
    stats["perfect_days"] = max(int(stats.get("perfect_days", 0)), perfect["total"])
    best_habit = 0
    for habit in user.get("habits", []):
        best_habit = max(best_habit, habit_streaks(uid, str(habit["id"]))["best"])
    stats["best_habit_streak"] = max(int(stats.get("best_habit_streak", 0)), best_habit)

    context = ach.build_context(
        total_xp=int(user.get("xp_total", 0)),
        user_stats=stats,
        habit_best_streak=best_habit,
        checkin=checkin,
        perfect=perfect,
        habits_completed_total=habits_completed_total(uid),
        comeback=bool(stats.pop("_comeback_flag", False)),
        night_owl_hit=bool(stats.get("late_saves")),
        **ach.activity_totals(user),
    )

    unlocked: list[dict[str, str]] = []
    store_mutated = False
    for key in ach.evaluate(user, context):
        user.setdefault("achievements", {})[key] = {
            "unlocked_at": datetime.now().isoformat(),
        }
        definition = ach.BY_KEY[key]
        unlocked.append({"key": key, "title": definition["title"], "emoji": definition["emoji"]})
        accessor = UserXPAccessor(user)
        accessor.award(
            ach.xp_reward(key),
            reason=f"achievement:{key}",
            context_key=f"ach:{key}:{uid}",
        )
        store_mutated = True
        try:
            from .services.personal_os import add_notification

            add_notification(
                user,
                kind="achievement",
                title=f"🏅 {definition['emoji']} {definition['title']}",
                text=definition.get("description", ""),
            )
        except Exception:
            pass

    # level-up notification (only when the stored mirror increases)
    profile = levels.level_progress(int(user.get("xp_total", 0)))
    try:
        stats = user.setdefault("stats", {})
        previous_level = int(stats.get("level_seen", 1))
        if profile["level"] > previous_level:
            stats["level_seen"] = profile["level"]
            store_mutated = True
            from .services.personal_os import add_notification

            add_notification(
                user,
                kind="level_up",
                title=f"⭐ به Level {profile['level']} رسیدی!",
                text=f"{profile['emoji']} {profile['title']}",
            )
    except Exception:
        pass

    if store_mutated or unlocked:
        save_data(data)

    # Streak freeze grants at level milestones (10, 20, 30 ...).
    try:
        from .services.progression import grant_level_freezes

        if grant_level_freezes(user, profile["level"]):
            save_data(data)
    except Exception:
        logger.exception("Freeze grant failed for %s", uid)

    return {
        "profile": profile,
        "checkin": checkin,
        "perfect": perfect,
        "unlocked": unlocked,
    }


def _profile_goals(user: dict[str, Any], uid: str) -> list[dict[str, Any]]:
    """Active goals for the profile view (Section 9.14), from the same store."""
    from .services.personal_os import list_goals

    try:
        return [dict(goal) for goal in list_goals(user) if not goal.get("done")][:3]
    except Exception:  # a goal listing failure must not break the profile
        return []


def _profile_focus(user: dict[str, Any], today: date) -> dict[str, Any]:
    from .services.personal_os import focus_summary

    try:
        return focus_summary(user, today)
    except Exception:
        return {"today_minutes": 0, "week_minutes": 0, "total_minutes": 0, "sessions_count": 0}


def build_profile_view(user_id: int | str) -> dict[str, Any]:
    """Everything a profile card needs — shared by bot and website."""
    from .domain import achievements as ach
    from .domain import levels, streaks as streaks_domain

    uid = str(user_id)
    user = get_user(uid)  # type: ignore[arg-type]
    today = date.fromisoformat(today_key())
    checkin = streaks_domain.checkin_summary(user.get("days", {}), today)
    perfect = streaks_domain.perfect_summary(user.get("days", {}), today)
    profile = levels.level_progress(int(user.get("xp_total", 0)))

    groups_view = []
    from .services.groups import resolve_member as _resolve_group_member

    for group in data.get("groups", {}).values():
        if not isinstance(group, dict):
            continue
        _key, member = _resolve_group_member(group, uid, user)
        if member is not None:
            groups_view.append({"id": group.get("id") or _key, "title": group.get("title", ""), "role": member.get("source", "auto")})

    # progression extras (season / weekly challenge / freezes)
    season = None
    try:
        from .services.progression import (
            current_season as _current_season,
            ensure_current_season as _ensure_season,
            season_standings as _season_standings,
            season_xp_for as _season_xp,
        )

        _ensure_season(data, today)
        active = _current_season(data)
        if isinstance(active, dict):
            _season_rows_all, rows_top = _season_standings(data, limit=10)
            my_row = next((r for r in rows_top if r["uid"] == uid), None)
            season = {
                "id": active["id"],
                "title": active.get("title", ""),
                "number": active.get("number"),
                "ends_at": active.get("end_date"),
                "xp": _season_xp(user, active["id"]),
                "rank": my_row["rank"] if my_row else None,
                "top": [{"rank": r["rank"], "name": r["name"], "xp": r["xp"]} for r in rows_top[:5]],
            }
    except Exception:
        logger.exception("Season profile block failed")

    weekly = None
    try:
        from .services.progression import weekly_progress as _weekly_progress

        weekly = _weekly_progress(user, today)
    except Exception:
        logger.exception("Weekly challenge block failed")

    habit_best_streak = max(
        (habit_streaks(uid, str(habit.get("id")))["best"] for habit in user.get("habits", [])),
        default=0,
    )
    achievement_context = ach.build_context(
        total_xp=int(user.get("xp_total", 0)),
        user_stats=user.get("stats", {}),
        habit_best_streak=habit_best_streak,
        checkin=checkin,
        perfect=perfect,
        habits_completed_total=habits_completed_total(uid),
        **ach.activity_totals(user),
    )

    return {
        "user_id": uid,
        "display_name": public_display_name(user),
        "username": user.get("username") or None,
        "first_name": user.get("first_name", ""),
        "last_name": user.get("last_name", ""),
        "photo_url": user.get("photo_url") or None,
        "level": profile,
        "checkin_streak": checkin,
        "perfect_days": perfect,
        "achievements": ach.public_view_with_context(user, achievement_context),
        "achievements_unlocked": len(user.get("achievements", {})),
        "groups": groups_view,
        "streak_freezes": int(user.get("streak_freezes", 0)),
        "badges": list(user.get("badges", []))[-12:],
        "season": season,
        "weekly_challenge": weekly,
        "goals": _profile_goals(user, uid),
        "focus": _profile_focus(user, today),
        "today": {
            "date": today.isoformat(),
            "submitted": bool(get_today(uid).get("submitted")),  # type: ignore[arg-type]
            "progress": get_day_statistics(uid)["progress"],  # type: ignore[arg-type]
        },
    }


# ============================================================
# HABIT LOGIC
# ============================================================

@synchronized
def add_habit(user_id: int, name: str, schedule: Optional[dict] = None, **extra) -> dict:
    user = get_user(user_id)

    habit = {
        "id": make_id("habit"),
        "name": name.strip(),
        "active": True,
        "created_at": datetime.now().isoformat(),
    }

    if schedule is not None:
        habit["schedule"] = schedule

    for key in ("icon", "color", "description", "goal", "reminder", "category"):
        val = extra.pop(key, None)
        if val is not None:
            habit[key] = val

    user["habits"].append(habit)
    today = get_today(user_id)
    # get_day may have just materialized today's row from user["habits"],
    # which already contains this habit — append only when genuinely
    # missing, or the first habit of a fresh day counts twice.
    snapshot = today.setdefault("habit_snapshot", [])
    if not any(str(entry.get("id")) == str(habit["id"]) for entry in snapshot):
        snapshot.append({
            "id": habit["id"],
            "name": habit["name"],
        })
    save_data(data)

    return habit


def find_habit(
    user_id: int,
    habit_id: str,
) -> Optional[dict]:

    habit_id = str(habit_id)

    user = get_user(user_id)

    for habit in user["habits"]:
        if str(habit.get("id")) == habit_id:
            return habit

    return None


@synchronized
def update_habit(
    user_id: int,
    habit_id: str,
    name: Optional[str] = None,
    schedule: Optional[dict] = None,
    icon: Optional[str] = None,
    color: Optional[str] = None,
    description: Optional[str] = None,
    goal: Optional[str] = None,
    reminder: Optional[str] = None,
    category: Optional[str] = None,
) -> Optional[dict]:
    habit = find_habit(user_id, habit_id)
    if habit is None:
        return None

    if name is not None:
        habit["name"] = name.strip()
    if schedule is not None:
        habit["schedule"] = schedule
    if icon is not None:
        habit["icon"] = icon
    if color is not None:
        habit["color"] = color
    if description is not None:
        habit["description"] = description
    if goal is not None:
        habit["goal"] = goal
    if reminder is not None:
        habit["reminder"] = reminder
    if category is not None:
        habit["category"] = category

    save_data(data)
    return habit


@synchronized
def archive_habit(
    user_id: int,
    habit_id: str,
    archived: bool,
) -> bool:
    habit = find_habit(user_id, habit_id)
    if habit is None:
        return False

    habit["archived"] = archived
    save_data(data)
    return True


@synchronized
def toggle_habit(
    user_id: int,
    habit_id: str,
) -> bool:
    """
    True = الان تیک خورده
    False = الان تیک برداشته شده
    """

    habit_id = str(habit_id)

    today = get_today(user_id)

    completed = [
        str(item)
        for item in today.get("completed_habits", [])
    ]

    today["completed_habits"] = completed

    if habit_id in completed:
        completed.remove(habit_id)
        today.setdefault("completed_at", {}).pop(habit_id, None)
        save_data(data)
        return False

    completed.append(habit_id)
    today.setdefault("completed_at", {})[habit_id] = datetime.now().isoformat()
    user = get_user(user_id)
    stored_streak = user.setdefault("streaks", {}).setdefault(habit_id, {"best": 0})
    stored_streak["best"] = max(int(stored_streak.get("best", 0)), habit_streaks(user_id, habit_id)["best"])
    save_data(data)

    # ---- gamification hooks (idempotent, never crash the bot) ----
    try:
        stats = user.setdefault("stats", {})
        stats["habits_completed_total"] = habits_completed_total(user_id)
        snapshot = today.get("habit_snapshot", [])
        if snapshot and all(str(h.get("id")) in completed for h in snapshot):
            award_xp(
                user_id,
                GAMIFICATION_XP["perfect_day"],
                reason="perfect day",
                context_key=f"perfect:{user_id}:{today_key()}",
            )
        evaluate_user_gamification(user_id)
    except Exception:
        logger.exception("Gamification hook failed after habit toggle")

    return True


def is_habit_completed(
    user_id: int,
    habit_id: str,
) -> bool:

    habit_id = str(habit_id)
    today = get_today(user_id)

    completed = [
        str(item)
        for item in today.get("completed_habits", [])
    ]

    return habit_id in completed


@synchronized
def delete_habit(
    user_id: int,
    habit_id: str,
) -> bool:
    """
    Soft delete.
    اطلاعات قدیمی پاک نمی‌شوند.
    فقط Habit دیگر در لیست فعال نمایش داده نمی‌شود.

    Today's habit_snapshot is live (add_habit appends to it), so the entry
    must come off again here — the reconstruction rule already excludes
    habits deleted on the target day, and without this the deleted habit
    stays in today's stats as an un-completable phantom. Past days keep
    their frozen snapshots.
    """

    habit = find_habit(user_id, habit_id)

    if habit is None:
        return False

    habit["active"] = False
    habit["deleted_at"] = datetime.now().isoformat()

    today = get_today(user_id)
    today["habit_snapshot"] = [
        entry
        for entry in today.get("habit_snapshot", [])
        if str(entry.get("id")) != str(habit_id)
    ]

    save_data(data)

    return True


# ============================================================
# CHECKLIST LOGIC
# ============================================================

@synchronized
def add_daily_checklist_item(
    user_id: int,
    text: str,
    category: str = "",
    icon: str = "",
    priority: str = "normal",
    day_key: Optional[str] = None,
) -> dict:

    today = get_day(user_id, day_key)

    item = {
        "id": make_id("check"),
        "text": text.strip(),
        "done": False,
        "category": category.strip(),
        "icon": icon.strip(),
        "priority": priority.strip() or "normal",
    }

    today["checklist"].append(item)
    save_data(data)

    return item


@synchronized
def edit_daily_checklist_item(
    user_id: int,
    item_id: str,
    text: Optional[str] = None,
    category: Optional[str] = None,
    icon: Optional[str] = None,
    priority: Optional[str] = None,
    done: Optional[bool] = None,
    day_key: Optional[str] = None,
) -> Optional[dict]:
    item_id = str(item_id)
    today = get_day(user_id, day_key)

    for item in today["checklist"]:
        if str(item.get("id")) != item_id:
            continue
        if text is not None:
            cleaned_text = text.strip()
            if not cleaned_text:
                return None
            item["text"] = cleaned_text
        if category is not None:
            item["category"] = category.strip()
        if icon is not None:
            item["icon"] = icon.strip()
        if priority is not None:
            item["priority"] = priority.strip() or "normal"
        if done is not None:
            item["done"] = bool(done)
        save_data(data)
        return item

    return None


@synchronized
def delete_daily_checklist_item(user_id: int, item_id: str, day_key: Optional[str] = None) -> bool:
    item_id = str(item_id)
    today = get_day(user_id, day_key)
    original_count = len(today["checklist"])
    today["checklist"] = [
        item for item in today["checklist"]
        if str(item.get("id")) != item_id
    ]
    if len(today["checklist"]) == original_count:
        return False
    save_data(data)
    return True


@synchronized
def reorder_daily_checklist(user_id: int, order: list[str], day_key: Optional[str] = None) -> list[str]:
    today = get_day(user_id, day_key)
    items_by_id = {str(item.get("id")): item for item in today["checklist"]}
    requested_ids = [str(item_id) for item_id in order]
    ordered_items = [
        items_by_id[item_id] for item_id in requested_ids
        if item_id in items_by_id
    ]
    ordered_ids = {str(item.get("id")) for item in ordered_items}
    ordered_items.extend(
        item for item in today["checklist"]
        if str(item.get("id")) not in ordered_ids
    )
    today["checklist"] = ordered_items
    save_data(data)
    return [str(item.get("id")) for item in ordered_items]


@synchronized
def toggle_checklist_item(
    user_id: int,
    item_id: str,
) -> Optional[bool]:

    item_id = str(item_id)

    today = get_today(user_id)

    for item in today["checklist"]:

        if str(item.get("id")) == item_id:

            item["done"] = not bool(
                item.get("done", False)
            )

            save_data(data)

            return item["done"]

    return None


# ============================================================
# CHECKLIST ARCHIVE / DAY FINALIZATION
# (Ported from the premium-redesign architecture: the web Mini App's
# /api/day/finalize endpoint depends on these; the bot's day keys are the
# same records so bot + web stay in sync.)
# ============================================================

@synchronized
def archive_today_checklist(user_id: int, day_key: Optional[str] = None) -> Optional[dict]:
    """Persist the current day's checklist into history and clear it.

    The archived entry is never deleted; users can review previous checklists
    later from ``user["checklist_archive"]``.
    """
    if day_key is None:
        day_key = today_key()

    user = get_user(user_id)
    day = get_day(user_id, day_key)
    checklist = day.get("checklist", [])

    completed = [it.get("text", "") for it in checklist if it.get("done")]
    unfinished = [it.get("text", "") for it in checklist if not it.get("done")]

    archive = user.setdefault("checklist_archive", [])
    entry = {
        "date": day_key,
        "completed_items": completed,
        "unfinished_items": unfinished,
        "created_at": datetime.now(SCHEDULE_TIMEZONE).isoformat(),
    }
    archive.append(entry)

    # Clear today's checklist so a fresh tomorrow list can be built.
    day["checklist"] = []
    save_data(data)
    return entry


@synchronized
def finalize_user_day(
    user_id: int,
    action: str = "keep",
    now: Optional[datetime] = None,
) -> dict[str, Any]:
    """Handle the "Finalize Day" flow.

    Before 19:00 (local): only the report is submitted, the checklist is left
    untouched (``action`` is ignored).

    After 19:00 and before the 02:00 boundary:
      * action == "archive" -> submit report, archive today's checklist, and
        prime an empty checklist for the next calendar day.
      * action == "keep"    -> submit report, keep the checklist until reset.
    """
    if now is None:
        now = datetime.now(SCHEDULE_TIMEZONE)

    now_time = now.time()
    # Finalization window spans midnight: 19:00 -> 23:59 and 00:00 -> 01:59
    # (i.e. everything at/after 19:00 up until the 02:00 day boundary).
    in_window = now_time >= datetime_time(19, 0) or now_time < datetime_time(
        DAY_BOUNDARY_HOUR, DAY_BOUNDARY_MINUTE
    )

    user = get_user(user_id)
    day_key = effective_day_date(now).isoformat()
    day = get_day(user_id, day_key)

    # Always record the final submission.
    stats = get_day_statistics(user_id, day_key)
    day["submitted"] = True
    day["submitted_at"] = now.isoformat()
    day["report"] = {
        "summary": (
            f"{stats['completed_items']}/{stats['total_items']} completed "
            f"({stats['progress']}%)"
        ),
        "submitted_at": now.isoformat(),
    }
    save_data(data)

    archived = False
    archived_entry = None
    if in_window and action == "archive":
        archived_entry = archive_today_checklist(user_id, day_key)
        archived = archived_entry is not None
        # Prime an empty checklist for the next calendar day so the editor is
        # ready when the user opens tomorrow's planning view.
        next_day = (effective_day_date(now) + timedelta(days=1)).isoformat()
        if next_day not in user["days"]:
            user["days"][next_day] = {
                "completed_habits": [],
                "completed_at": {},
                "habit_snapshot": [
                    {"id": str(h["id"]), "name": h["name"]}
                    for h in user["habits"] if h.get("active", True)
                ],
                "checklist": [],
                "note": "",
                "submitted": False,
                "submitted_at": None,
                "report": None,
            }
        else:
            user["days"][next_day].setdefault("checklist", [])
        save_data(data)

    return {
        "submitted": True,
        "submitted_at": day["submitted_at"],
        "show_checklist_finalization": in_window,
        "archived": archived,
        "archived_entry": archived_entry,
        "action": action if in_window else "report-only",
    }


# ============================================================
# NOTE LOGIC
# ============================================================

@synchronized
def set_daily_note(
    user_id: int,
    note: str,
) -> None:

    today = get_today(user_id)

    today["note"] = note.strip()

    save_data(data)


# ============================================================
# REPORT LOGIC
# ============================================================

def get_day_statistics(
    user_id: int,
    day_key: Optional[str] = None,
) -> dict:

    if day_key is None:
        day_key = today_key()

    user = get_user(user_id)
    day = get_day(user_id, day_key)

    active_habits = day.get("habit_snapshot", [])

    completed_ids = {
        str(habit_id)
        for habit_id in day.get("completed_habits", [])
    }

    total_habits = len(active_habits)

    completed_habits = sum(
        1
        for habit in active_habits
        if str(habit["id"]) in completed_ids
    )

    checklist = day.get("checklist", [])

    total_checklist = len(checklist)

    completed_checklist = sum(
        1
        for item in checklist
        if item.get("done", False)
    )

    total_items = total_habits + total_checklist
    completed_items = (
        completed_habits + completed_checklist
    )

    if total_items == 0:
        progress = 0
    else:
        progress = round(
            (completed_items / total_items) * 100
        )

    return {
        "total_habits": total_habits,
        "completed_habits": completed_habits,
        "total_checklist": total_checklist,
        "completed_checklist": completed_checklist,
        "total_items": total_items,
        "completed_items": completed_items,
        "progress": progress,
    }


def progress_bar(percent: int) -> str:
    percent = max(0, min(100, percent))

    blocks = 10
    filled = round(percent / 10)

    return (
        "█" * filled
        + "░" * (blocks - filled)
    )


def build_daily_report(
    user_id: int,
    full_name: Optional[str] = None,
) -> str:

    user = get_user(user_id)
    day = get_today(user_id)
    stats = get_day_statistics(user_id)

    active_habits = day.get("habit_snapshot", [])

    completed_ids = {
        str(habit_id)
        for habit_id in day.get(
            "completed_habits",
            [],
        )
    }

    lines = []

    lines.append("📊 <b>گزارش روزانه Zentra</b>")
    lines.append("")
    lines.append(f"📅 <b>تاریخ:</b> {today_key()}")

    if full_name:
        lines.append(f"👤 <b>کاربر:</b> {full_name}")

    lines.append("")
    lines.append(
        f"📈 <b>پیشرفت کلی:</b> {stats['progress']}%"
    )
    lines.append(progress_bar(stats["progress"]))

    lines.append("")

    # --------------------------------------------------------
    # HABITS
    # --------------------------------------------------------

    lines.append(
        f"🔁 <b>عادت‌ها "
        f"({stats['completed_habits']}/{stats['total_habits']}):</b>"
    )

    if active_habits:

        for habit in active_habits:

            done = (
                str(habit["id"])
                in completed_ids
            )

            status = "✅" if done else "⬜"

            lines.append(
                f"{status} {habit['name']}"
            )

    else:
        lines.append("— هنوز عادتی نداری")

    lines.append("")

    # --------------------------------------------------------
    # CHECKLIST
    # --------------------------------------------------------

    lines.append(
        f"📋 <b>چک‌لیست امروز "
        f"({stats['completed_checklist']}/{stats['total_checklist']}):</b>"
    )

    checklist = day.get("checklist", [])

    if checklist:

        for item in checklist:

            status = (
                "✅"
                if item.get("done", False)
                else "⬜"
            )

            lines.append(
                f"{status} {item.get('text', '')}"
            )

    else:
        lines.append("— موردی برای امروز ثبت نشده")

    lines.append("")

    # --------------------------------------------------------
    # NOTE
    # --------------------------------------------------------

    lines.append("📝 <b>توضیحات روز:</b>")

    note = day.get("note", "").strip()

    if note:
        lines.append(note)
    else:
        lines.append("— بدون توضیح")

    lines.append("")

    if day.get("submitted", False):
        lines.append("📌 <b>وضعیت:</b> گزارش ثبت شده")
    else:
        lines.append("⏳ <b>وضعیت:</b> هنوز ثبت نهایی نشده")

    return "\n".join(lines)


def numeric_uid(user_key: Any) -> Optional[int]:
    """Telegram numeric id of a user key, or None for email/test accounts."""
    try:
        return int(user_key)
    except (TypeError, ValueError):
        return None


def users_with_activity(day_key: str) -> list[tuple[str, dict, dict]]:
    """Users owing activity for ``day_key``. Keys stay strings so email
    accounts are reported too; Telegram-only flows must skip non-numeric ids."""
    result = []
    for user_id, user in data.get("users", {}).items():
        if not isinstance(user, dict) or isinstance(user.get("merged_into"), str):
            continue   # merged tombstones are history, never active users
        day = user.get("days", {}).get(day_key)
        if not isinstance(day, dict) and any(
            habit.get("active", True) for habit in user.get("habits", [])
        ):
            day = get_day(str(user_id), day_key)
        if not isinstance(day, dict):
            continue
        stats = get_day_statistics(str(user_id), day_key)
        if stats["total_items"] or day.get("submitted"):
            result.append((str(user_id), user, day))
    return result


def build_admin_daily_report(day_key: Optional[str] = None) -> str:
    day_key = day_key or today_key()
    records = users_with_activity(day_key)
    complete = []
    partial = []
    inactive = []
    no_report = []
    for user_id, user, day in records:
        stats = get_day_statistics(user_id, day_key)
        entry = (user_id, user, day, stats)
        if stats["total_items"] and stats["completed_items"] == 0:
            inactive.append(entry)
        elif stats["total_items"] and stats["completed_items"] == stats["total_items"]:
            complete.append(entry)
        else:
            partial.append(entry)
        if not day.get("submitted", False):
            no_report.append(entry)

    lines = [
        "📊 <b>گزارش نهایی Zentra</b>",
        f"📅 تاریخ: {day_key}",
        f"👥 کاربران فعال: {len(records)}",
        f"🏆 تکمیل کامل: {len(complete)}",
        f"🟢 فعالیت ناقص: {len(partial)}",
        f"🔴 بدون فعالیت: {len(inactive)}",
        f"📝 گزارش ثبت‌شده: {len(records) - len(no_report)}/{len(records)}",
    ]

    def section(title: str, entries: list[tuple[int, dict, dict, dict]]) -> None:
        lines.extend(["", "━━━━━━━━━━━━", title])
        for user_id, user, day, stats in entries:
            name = public_display_name(user) or f"کاربر {user_id}"
            lines.extend([
                f"👤 {name} ({user_id})",
                f"📈 {stats['completed_items']}/{stats['total_items']} — {stats['progress']}%",
                f"📝 {'ثبت شده' if day.get('submitted') else 'ثبت نشده'}",
            ])
            streaks = user_habit_streaks(user_id)
            if streaks:
                lines.append("🔥 " + " | ".join(
                    f"{item['name']}: {item['current']}/{item['best']}"
                    for item in streaks
                ))

    section("🏆 تکمیل کامل", complete)
    section("🟢 فعالیت ناقص", partial)
    section("🔴 بدون فعالیت", inactive)
    section("🟡 گزارش ندادند", no_report)
    return "\n".join(lines)


def mark_reminder_sent(user_id: int, day_key: Optional[str] = None) -> bool:
    day = get_day(user_id, day_key)
    if day.get("reminder_sent_at") or day.get("submitted"):
        return False
    if not day.get("habit_snapshot"):
        return False
    day["reminder_sent_at"] = datetime.now().isoformat()
    save_data(data)
    return True


def mark_day_finalized(day_key: Optional[str] = None) -> bool:
    day_key = day_key or today_key()
    changed = False
    for user_id, user, day in users_with_activity(day_key):
        if not day.get("finalized_at"):
            day["finalized_at"] = datetime.now().isoformat()
            changed = True
    if changed:
        save_data(data)
    return changed


async def send_daily_reminders(context: ContextTypes.DEFAULT_TYPE) -> None:
    day_key = today_key()
    for user_id, user, day in users_with_activity(day_key):
        if numeric_uid(user_id) is None:
            continue   # email accounts have no Telegram chat to remind
        if not mark_reminder_sent(user_id, day_key):
            continue
        await context.bot.send_message(
            chat_id=numeric_uid(user_id),
            text=(
                "⏰ گزارش امروزت رو هنوز ثبت نکردی.\n\n"
                "چند دقیقه وقت بذار و گزارش امروزت رو ثبت کن.\n\n"
                "🔥 بعضی از استریک‌هات هنوز قابل حفظ شدن هستن."
            ),
        )


async def finalize_day(context: ContextTypes.DEFAULT_TYPE) -> None:
    day_key = today_key()
    if data.get("admin_reports", {}).get(day_key):
        return
    report = build_admin_daily_report(day_key)
    mark_day_finalized(day_key)
    data.setdefault("admin_reports", {})[day_key] = {
        "sent_at": datetime.now().isoformat(),
        "report": report,
    }
    save_data(data)
    # Multi-destination delivery: queued, retried and tracked per destination.
    from .services.admin_reports import create_report

    create_report(
        data, "daily_finalization",
        title=f"گزارش نهایی Zentra — {day_key}",
        text=report,
    )
    save_data(data)


async def group_engine_tick(context: ContextTypes.DEFAULT_TYPE) -> None:
    """Minute tick driving group reminders, deadlines and nightly summaries."""
    from .services.scheduler_engine import engine_tick

    await engine_tick(context.application)

    # Welcome auto-delete queue (restart-safe, idempotent).
    try:
        from datetime import datetime as _dt, timezone as _tz

        from .services.group_extras import (
            is_already_gone_error,
            process_due_deletions,
        )

        async def _delete(chat_id, message_id):
            try:
                await context.bot.delete_message(chat_id=int(chat_id), message_id=int(message_id))
            except TelegramError as error:
                if is_already_gone_error(error):
                    from .services.group_extras import _AlreadyGone

                    raise _AlreadyGone() from error
                raise

        result = await process_due_deletions(
            data, _dt.now(_tz.utc), _delete,
        )
        if result["deleted"] or result["dropped"]:
            save_data(data)
            logger.info("[GROUP] Welcome deletions: %s", result)
    except Exception:
        logger.exception("Welcome auto-delete pass failed")


async def catchup_on_startup(context: ContextTypes.DEFAULT_TYPE) -> None:
    """After restarts, finalize any group days that missed their deadline."""
    from .services.scheduler_engine import catchup_past_days

    try:
        fired = catchup_past_days(data)
        if fired:
            save_data(data)
            for item in fired:
                try:
                    await context.bot.send_message(
                        chat_id=item["chat_id"], text=item["text"], parse_mode=ParseMode.HTML,
                    )
                except TelegramError:
                    logger.exception("Catchup send failed for %s", item["chat_id"])
    except Exception:
        logger.exception("Group catchup failed")


# ============================================================
# KEYBOARDS
# ============================================================

def main_menu_keyboard() -> InlineKeyboardMarkup:
    keyboard: list[list[InlineKeyboardButton]] = []
    if WEBAPP_URL:
        keyboard.append([InlineKeyboardButton("🚀 باز کردن سایت", web_app=WebAppInfo(url=WEBAPP_URL))])
    keyboard.extend([
        [InlineKeyboardButton("📅 امروز", callback_data="today")],
        [InlineKeyboardButton("➕ افزودن عادت", callback_data="add_habit")],
        [InlineKeyboardButton("📋 چک‌لیست امروز", callback_data="show_checklist"), InlineKeyboardButton("📝 توضیحات روز", callback_data="daily_note")],
        [InlineKeyboardButton("📊 گزارش امروز", callback_data="daily_report"), InlineKeyboardButton("📨 ثبت نهایی روز", callback_data="submit_report")],
        [InlineKeyboardButton("🎖 پروفایل من", callback_data="profile")],
        [InlineKeyboardButton("🗂 تاریخچه روزها", callback_data=f"history:{today_key()}")],
        [InlineKeyboardButton("👥 ورود به گروه Zentra", url=ZENTRA_GROUP_INVITE)],
        [InlineKeyboardButton("🏠 منوی اصلی", callback_data="main_menu")],
    ])
    return InlineKeyboardMarkup(keyboard)


def habits_keyboard(
    user_id: int,
) -> InlineKeyboardMarkup:

    keyboard = []

    for habit in get_active_habits(user_id):

        habit_id = str(habit["id"])

        done = is_habit_completed(
            user_id,
            habit_id,
        )

        icon = "✅" if done else "⭕"

        keyboard.append([
            InlineKeyboardButton(
                f"{icon} {habit['name']}",
                callback_data=f"habit:{habit_id}",
            ),
            InlineKeyboardButton(
                "🗑",
                callback_data=f"delete:{habit_id}",
            ),
        ])

    keyboard.append([
        InlineKeyboardButton(
            "➕ افزودن عادت",
            callback_data="add_habit",
        ),
    ])

    keyboard.append([
        InlineKeyboardButton(
            "📋 چک‌لیست امروز",
            callback_data="show_checklist",
        ),
        InlineKeyboardButton(
            "📝 یادداشت روز",
            callback_data="daily_note",
        ),
    ])

    keyboard.append([
        InlineKeyboardButton(
            "📊 گزارش",
            callback_data="daily_report",
        ),
        InlineKeyboardButton(
            "📨 ثبت نهایی",
            callback_data="submit_report",
        ),
    ])

    keyboard.append([
        InlineKeyboardButton(
            "🏠 منوی اصلی",
            callback_data="main_menu",
        ),
    ])

    return InlineKeyboardMarkup(keyboard)


def checklist_keyboard(
    user_id: int,
) -> InlineKeyboardMarkup:

    today = get_today(user_id)

    keyboard = []

    for item in today["checklist"]:

        item_id = str(item["id"])

        icon = (
            "✅"
            if item.get("done", False)
            else "⭕"
        )

        keyboard.append([
            InlineKeyboardButton(
                f"{icon} {item.get('text', '')}",
                callback_data=f"check:{item_id}",
            ),
        ])

    keyboard.append([
        InlineKeyboardButton(
            "➕ افزودن مورد",
            callback_data="add_checklist",
        ),
    ])

    keyboard.append([
        InlineKeyboardButton(
            "⬅️ بازگشت به امروز",
            callback_data="today",
        ),
    ])

    keyboard.append([
        InlineKeyboardButton(
            "🏠 منوی اصلی",
            callback_data="main_menu",
        ),
    ])

    return InlineKeyboardMarkup(keyboard)


def history_keyboard(user_id: int, day_key: str) -> InlineKeyboardMarkup:
    user = get_user(user_id)
    stored_dates = sorted(
        key for key in user.get("days", {})
        if isinstance(key, str)
    )
    try:
        position = stored_dates.index(day_key)
    except ValueError:
        position = len(stored_dates)

    navigation = []
    if position > 0:
        navigation.append(InlineKeyboardButton("⬅️ روز قبل", callback_data=f"history:{stored_dates[position - 1]}"))
    if position + 1 < len(stored_dates) and stored_dates[position + 1] <= today_key():
        navigation.append(InlineKeyboardButton("روز بعد ➡️", callback_data=f"history:{stored_dates[position + 1]}"))

    keyboard = [navigation] if navigation else []
    if day_key != today_key():
        keyboard.append([InlineKeyboardButton("📅 امروز", callback_data="today")])
    keyboard.append([InlineKeyboardButton("🏠 منوی اصلی", callback_data="main_menu")])
    return InlineKeyboardMarkup(keyboard)


def report_keyboard() -> InlineKeyboardMarkup:

    return InlineKeyboardMarkup([
        [
            InlineKeyboardButton(
                "📨 ثبت نهایی روز",
                callback_data="submit_report",
            ),
        ],
        [
            InlineKeyboardButton(
                "⬅️ بازگشت",
                callback_data="today",
            ),
        ],
        [
            InlineKeyboardButton(
                "🏠 منوی اصلی",
                callback_data="main_menu",
            ),
        ],
    ])


# ============================================================
# UI FUNCTIONS
# ============================================================

async def safe_edit_or_reply(
    update: Update,
    text: str,
    reply_markup: Optional[InlineKeyboardMarkup] = None,
    parse_mode: Optional[str] = ParseMode.HTML,
) -> None:

    query = update.callback_query

    if query:

        try:
            await query.edit_message_text(
                text=text,
                reply_markup=reply_markup,
                parse_mode=parse_mode,
            )
            return

        except BadRequest as error:

            if "Message is not modified" in str(error):
                return

            logger.warning(
                "Could not edit message: %s",
                error,
            )

        except TelegramError:
            logger.exception("Telegram edit error.")

    if update.effective_message:

        await update.effective_message.reply_text(
            text=text,
            reply_markup=reply_markup,
            parse_mode=parse_mode,
        )


async def show_today(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:

    user = update.effective_user

    if user is None:
        return

    record_user_display_name(user.id, user.full_name)

    habits = get_active_habits(user.id)
    stats = get_day_statistics(user.id)

    text = (
        f"🌱 <b>Zentra — امروز</b>\n\n"
        f"📅 {today_key()}\n"
        f"👤 {user.first_name}\n\n"
        f"📈 <b>{stats['progress']}%</b>\n"
        f"{progress_bar(stats['progress'])}\n\n"
        f"🔁 عادت‌ها: "
        f"{stats['completed_habits']}/"
        f"{stats['total_habits']}\n"
        f"📋 چک‌لیست: "
        f"{stats['completed_checklist']}/"
        f"{stats['total_checklist']}\n\n"
    )

    if habits:
        text += (
            "روی هر عادت بزن تا وضعیتش "
            "بین ⭕ و ✅ تغییر کند.\n"
        )
    else:
        text += (
            "هنوز هیچ عادت دائمی اضافه نکردی.\n"
            "از دکمه «افزودن عادت» شروع کن 👇"
        )

    await safe_edit_or_reply(
        update,
        text,
        habits_keyboard(user.id),
    )


async def show_checklist(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:

    user = update.effective_user

    if user is None:
        return

    today = get_today(user.id)

    total = len(today["checklist"])

    done = sum(
        1
        for item in today["checklist"]
        if item.get("done", False)
    )

    text = (
        f"📋 <b>چک‌لیست امروز</b>\n\n"
        f"📅 {today_key()}\n"
        f"📊 انجام شده: {done}/{total}\n\n"
    )

    if total == 0:
        text += (
            "چک‌لیست امروز هنوز خالیه.\n"
            "مثلاً کارهای موقتی امروزت رو اضافه کن."
        )
    else:
        text += (
            "روی هر مورد بزن تا بین "
            "⭕ و ✅ تغییر کند."
        )

    await safe_edit_or_reply(
        update,
        text,
        checklist_keyboard(user.id),
    )


async def show_daily_report(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:

    user = update.effective_user

    if user is None:
        return

    report = build_daily_report(
        user.id,
        user.full_name,
    )

    await safe_edit_or_reply(
        update,
        report,
        report_keyboard(),
    )


async def show_historical_day(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
    day_key: str,
) -> None:
    user = update.effective_user
    if user is None:
        return

    try:
        selected_date = date.fromisoformat(day_key)
    except ValueError:
        return
    if selected_date > date.fromisoformat(today_key()):
        return

    day = get_day(user.id, day_key)
    snapshot = day.get("habit_snapshot", [])
    completed_ids = {str(item) for item in day.get("completed_habits", [])}
    completed = sum(1 for habit in snapshot if str(habit.get("id")) in completed_ids)
    total = len(snapshot)
    text = (
        f"📅 <b>رکورد روزانه</b>\n\n"
        f"تاریخ: {day_key}\n"
        f"📊 عادت‌ها: {completed}/{total}\n\n"
    )
    text += "\n".join(
        f"{'✅' if str(habit.get('id')) in completed_ids else '⬜'} {habit.get('name', '')}"
        for habit in snapshot
    ) or "— عادتی برای این روز ثبت نشده"
    checklist = day.get("checklist", [])
    text += f"\n\n📋 <b>چک‌لیست: {sum(1 for item in checklist if item.get('done'))}/{len(checklist)}</b>"
    if checklist:
        text += "\n" + "\n".join(
            f"{'✅' if item.get('done') else '⬜'} {item.get('text', '')}"
            for item in checklist
        )
    note = day.get("note", "").strip()
    text += f"\n\n📝 <b>یادداشت:</b>\n{note or '— بدون توضیح'}"
    if day.get("submitted"):
        text += "\n\n📌 گزارش این روز ثبت نهایی شده است."

    await safe_edit_or_reply(update, text, history_keyboard(user.id, day_key))


# ============================================================
# SAFE HANDLER DECORATOR (defined early: used by all bot handlers)
# ============================================================

def safe_handler(function):

    @wraps(function)
    async def wrapper(
        update: Update,
        context: ContextTypes.DEFAULT_TYPE,
        *args,
        **kwargs,
    ):

        try:
            return await function(
                update,
                context,
                *args,
                **kwargs,
            )

        except NetworkError:
            logger.exception(
                "Network error inside handler %s",
                function.__name__,
            )

            if update.callback_query:
                try:
                    await update.callback_query.answer(
                        "مشکل موقت اینترنت پیش آمد. دوباره امتحان کن.",
                        show_alert=True,
                    )
                except Exception:
                    pass

        except Exception as error:
            logger.exception(
                "Handler crashed: %s",
                function.__name__,
            )

            await notify_user_of_error(
                update,
                error,
            )

    return wrapper


# ============================================================
# GROUP ACCOUNTABILITY SYSTEM
# ============================================================

_admin_cache: dict[str, tuple[float, set[int]]] = {}


async def _is_group_admin(context: ContextTypes.DEFAULT_TYPE, chat_id: int | str, user_id: int) -> bool:
    """Telegram-admin check with a short TTL cache; creator always allowed."""
    import time as _time

    key = str(chat_id)
    now = _time.time()
    cached = _admin_cache.get(key)
    if cached and now - cached[0] < 60:
        admins = cached[1]
    else:
        try:
            admins = {admin.user.id for admin in await context.bot.get_chat_administrators(chat_id)}
        except TelegramError:
            return False
        _admin_cache[key] = (now, admins)
    if user_id in admins:
        return True
    try:
        chat = await context.bot.get_chat(chat_id)
        return bool(chat.creator_id == user_id)  # type: ignore[attr-defined]
    except TelegramError:
        return False


def _group_or_none(chat_id: Optional[int]) -> Optional[dict]:
    if chat_id is None:
        return None
    from .services.groups import get_group

    return get_group(data, chat_id)


def _member_label(member: dict, uid: str) -> str:
    from .services.groups import display_name

    return display_name(member, uid)


def group_status_board(group: dict, now_local: Any = None) -> str:
    from .services.groups import (
        active_members,
        local_today,
        minutes_until_deadline,
        now_in_group,
    )

    now_local = now_local or now_in_group(group)
    day_key = local_today(group, now_local).isoformat()
    day = ensure_group_day_record(group, day_key)
    subs: dict = day.get("submissions", {})
    members = active_members(group)
    minutes_left = minutes_until_deadline(group, now_local)

    lines = [f"👥 <b>{group.get('title') or 'Accountability Group'}</b>", ""]
    if minutes_left > 0:
        hours_left = max(1, round(minutes_left / 60))
        lines.append(f"⏳ <b>{hours_left}h left</b> to submit today (deadline {group.get('deadline')})")
    else:
        lines.append(f"🌙 Deadline passed ({group.get('deadline')}). Summary coming up!")
    lines.append("")
    lines.append(f"✅ Submitted today: <b>{len(subs)}</b> / {len(members)}")
    if subs:
        for uid in list(subs.keys())[:10]:
            member = group.get("members", {}).get(uid) or {}
            early = "⚡" if subs[uid].get("early") else ""
            lines.append(f"• {_member_label(member, uid)} {early}")
    else:
        lines.append("Nobody yet. Be the first! 🚀")
    lines.append("")
    lines.append("Tap below to check in 👇")
    return "\n".join(lines)


def ensure_group_day_record(group: dict, day_key: str) -> dict:
    from .services.groups import ensure_group_day

    return ensure_group_day(group, day_key)


def group_board_keyboard(group: dict) -> InlineKeyboardMarkup:
    chat_id = group["id"]
    rows = [[InlineKeyboardButton("✅ CHECK IN TODAY", callback_data=f"gcheckin:{chat_id}")]]
    rows.append([
        InlineKeyboardButton("🏆 Today", callback_data=f"glb:{chat_id}:today"),
        InlineKeyboardButton("📅 Week", callback_data=f"glb:{chat_id}:week"),
    ])
    rows.append([
        InlineKeyboardButton("📈 Month", callback_data=f"glb:{chat_id}:month"),
        InlineKeyboardButton("♾ All time", callback_data=f"glb:{chat_id}:all"),
    ])
    rows.append([InlineKeyboardButton("👥 Join challenge", callback_data=f"gjoin:{chat_id}")])
    return InlineKeyboardMarkup(rows)


_recent_welcome: dict[tuple[int, int], float] = {}
WELCOME_DEDUPE_TTL = 600.0
_flood_guard = None
_delete_fail_cooldown: dict[int, float] = {}


def _flood_guard_instance():
    global _flood_guard
    if _flood_guard is None:
        from .services.group_extras import FloodGuard

        _flood_guard = FloodGuard()
    return _flood_guard


async def _send_group_welcome(context: ContextTypes.DEFAULT_TYPE, group: dict, member_user: Any) -> None:
    """Send the Ascend welcome for a newly arrived real member, queue auto-delete.

    Deduped per (chat,user) to stay clean when Telegram double-reports joins.
    Never raises — delivery failures are logged only.
    """
    import time as _time

    from .services.group_extras import (
        BOT_URL,
        record_pending_deletion,
        should_welcome,
        welcome_text,
    )

    chat_id = group.get("id")
    uid = int(member_user.id)
    now_ts = _time.time()

    cache_key = (int(chat_id), uid)
    last = _recent_welcome.get(cache_key)
    if last and now_ts - last < WELCOME_DEDUPE_TTL:
        return
    _recent_welcome[cache_key] = now_ts

    from .services.admin_auth import feature_enabled

    if not should_welcome(group) or not feature_enabled(data, group, "welcome"):
        return

    welcome_cfg = group.get("welcome") or {}
    auto_delete_on = bool(welcome_cfg.get("auto_delete", True)) and \
        feature_enabled(data, group, "welcome_auto_delete")

    text = welcome_text(getattr(member_user, "first_name", None))
    from .services.group_extras import tag_config

    if (group.get("tag") or {}).get("mention_new_member"):
        try:
            mention = (f'<a href="tg://user?id={int(member_user.id)}">'
                       f'{html.escape(getattr(member_user, "first_name", "") or "عضو")}</a>')
            text = f"{mention}\n\n{text}"
        except (TypeError, ValueError):
            pass

    keyboard = InlineKeyboardMarkup([[
        InlineKeyboardButton("🚀 ورود به Zentra", url=BOT_URL),
    ]])
    try:
        sent = await context.bot.send_message(
            chat_id=int(chat_id),
            text=text,
            parse_mode=ParseMode.HTML,
            reply_markup=keyboard,
        )
    except TelegramError as error:
        logger.warning("Welcome send failed for %s in %s: %s",
                       getattr(member_user, "id", "?"), chat_id, type(error).__name__)
        return

    if auto_delete_on:
        seconds = max(10, int(welcome_cfg.get("delete_after_seconds", 60)))
        delete_at = (datetime.now() + timedelta(seconds=seconds)).isoformat()
        if record_pending_deletion(data, chat_id, sent.message_id, delete_at):
            save_data(data)


@safe_handler
async def new_members_arrived(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Service-message path for members joining the group."""
    message = update.effective_message
    chat = update.effective_chat
    if message is None or chat is None or chat.type not in ("group", "supergroup"):
        return
    newcomers = getattr(message, "new_chat_members", None)
    if not newcomers:
        return

    group = _group_or_none(chat.id)
    if group is None:
        return

    from .services.groups import touch_presence, upsert_member

    for member_user in newcomers:
        if getattr(member_user, "is_bot", False):
            continue   # never welcome other bots
        # presence bookkeeping stays consistent with auto-participation rules
        upsert_member(group, member_user.id,
                      username=member_user.username or "",
                      first_name=member_user.first_name or "",
                      now_iso=datetime.now().isoformat())
        touch_presence(group, member_user.id,
                       username=member_user.username or "",
                       first_name=member_user.first_name or "",
                       now_iso=datetime.now().isoformat())
        save_data(data)
        await _send_group_welcome(context, group, member_user)


@safe_handler
async def group_membership_changed(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Track the bot being added to / removed from groups."""
    chat_member = update.my_chat_member
    if chat_member is None:
        return
    chat = chat_member.chat
    if chat.type not in ("group", "supergroup"):
        return

    from .services.groups import deactivate_group, ensure_group

    new_state = chat_member.new_chat_member.status
    old_state = chat_member.old_chat_member.status
    actor = chat_member.from_user.id if chat_member.from_user else None
    now_iso = datetime.now().isoformat()

    if new_state in ("member", "administrator"):
        group = ensure_group(
            data, chat.id, chat.title or "", chat.type,
            created_by=actor, now_iso=now_iso,
        )
        save_data(data)
        logger.info("[GROUP] Bot added to %s (%s)", chat.title, chat.id)
        try:
            await context.bot.send_message(
                chat_id=chat.id,
                text=(
                    "🌱 <b>Zentra activated!</b>\n\n"
                    "Turn this group into an accountability arena:\n"
                    "1️⃣ Everyone joins with <b>/join</b>\n"
                    "2️⃣ Admin sets the deadline with <b>/group</b>\n"
                    "3️⃣ Daily <b>/checkin</b> before the deadline\n"
                    "4️⃣ Nightly summary crowns a champion 👑\n\n"
                    f"Current deadline: <b>{group.get('deadline')}</b> "
                    f"({group.get('timezone')})"
                ),
                parse_mode=ParseMode.HTML,
                reply_markup=group_board_keyboard(group),
            )
        except TelegramError:
            logger.exception("Could not welcome group %s", chat.id)
    elif new_state in ("left", "kicked"):
        group = _group_or_none(chat.id)
        if group is not None:
            deactivate_group(group, now_iso)
            save_data(data)
            logger.info("[GROUP] Bot removed from %s (%s)", chat.title, chat.id)


@safe_handler
async def group_presence_touch(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Auto-participation: any message from a KNOWN Zentra user inside a
    group registers their presence — no /join required.

    Unknown strangers are deliberately ignored so they can never be unfairly
    reported as missing. Also runs the conservative flood guard.
    """
    message = update.effective_message
    user = update.effective_user
    chat = update.effective_chat
    if message is None or user is None or chat is None or chat.type not in ("group", "supergroup"):
        return

    group = data.get("groups", {}).get(str(chat.id))

    record_bot_stat("messages_processed")

    # ---- moderation engine (gated; every rule defaults OFF) ----------
    from .services.group_extras import goodbye_config, moderation_config, moderation_enabled, tag_config

    if group is not None and moderation_enabled(group):
        cfg = moderation_config(group)
        reason = _moderation_should_act(group, message, user, cfg)
        if reason is not None:
            await _moderation_take_action(
                context, chat, message, user, group, cfg,
                cfg.get("action", "delete"),
            )
            return   # do not count moderated chatter as presence

    if group is None:
        return

    if group is None:
        return

    from .services.groups import touch_presence

    created = touch_presence(
        group=group,
        user_id=user.id,
        username=user.username or "",
        first_name=user.first_name or "",
        now_iso=datetime.now().isoformat(),
    )
    if created and str(user.id) in data.get("users", {}):
        save_data(data)


@safe_handler
async def group_member_changed(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Track member join/leave events when Telegram reports them."""
    member_update = update.chat_member
    if member_update is None:
        return
    chat = member_update.chat
    if chat.type not in ("group", "supergroup"):
        return
    group = _group_or_none(chat.id)
    if group is None:
        return

    from .services.groups import touch_presence, upsert_member

    new_status = member_update.new_chat_member.status
    target = member_update.new_chat_member.user
    old_status = member_update.old_chat_member.status

    if new_status == "left" and old_status in ("member", "administrator", "restricted"):
        remove_member_from_group(group, target.id)
        save_data(data)
        # Goodbye message (OFF by default; respects auto-delete window).
        from .services.group_extras import goodbye_config

        cfg = goodbye_config(group)
        if bool(cfg.get("enabled", False)):
            name = html.escape(getattr(target, "first_name", "") or "یکی از اعضا")
            body = (cfg.get("text") or "👋 {name} از گروه رفت.").replace("{name}", name)
            try:
                sent = await context.bot.send_message(
                    chat_id=chat.id, text=body, parse_mode=ParseMode.HTML)
                if bool(cfg.get("auto_delete", True)):
                    from datetime import timedelta

                    from .services.group_extras import record_pending_deletion

                    delete_at = (datetime.now() + timedelta(
                        seconds=max(10, int(cfg.get("delete_after_seconds", 600))))).isoformat()
                    if record_pending_deletion(data, chat.id, sent.message_id, delete_at):
                        save_data(data)
            except TelegramError:
                logger.exception("Goodbye send failed in %s", chat.id)
    elif new_status in ("member", "administrator") and old_status in ("left", "kicked"):
        # fresh arrival (or re-join): presence bookkeeping + welcome
        touch_presence(group, target.id, username=target.username or "",
                       first_name=target.first_name or "",
                       now_iso=datetime.now().isoformat())
        save_data(data)
        if not getattr(target, "is_bot", False):
            await _send_group_welcome(context, group, target)
    _ = upsert_member


def remove_member_from_group(group: dict, uid: int | str) -> bool:
    from .services.groups import remove_member as _remove

    return _remove(group, uid)


@safe_handler
async def group_join(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    user = update.effective_user
    chat = update.effective_chat
    if user is None or chat is None or chat.type not in ("group", "supergroup"):
        return

    from .services.groups import ensure_group, upsert_member

    group = ensure_group(data, chat.id, chat.title or "", chat.type, now_iso=datetime.now().isoformat())
    member = upsert_member(
        group, user.id,
        username=user.username or "",
        first_name=user.first_name or "",
        now_iso=datetime.now().isoformat(),
    )
    # seed the user record so XP economy exists
    get_user(user.id)
    record_user_display_name(user.id, user.full_name)
    save_data(data)

    streak = int(user.get("checkin_streak_current", 0))
    await update.effective_message.reply_text(
        f"⚔️ <b>{user.first_name}</b> به چالش اضافه شد!\n\n"
        + (f"🔥 استریک فعلی: {streak} روز\n" if streak else "")
        + f"⏳ هر روز قبل از ساعت <b>{group.get('deadline')}</b> "
          f"({group.get('timezone')}) با /checkin لیستت رو تحویل بده.\n\n"
        f"💡 اگر قبلاً با ربات کار کرده باشی، حضورت در گروه به‌صورت خودکار هم دنبال می‌شه.",
        parse_mode=ParseMode.HTML,
    )
    _ = member


@safe_handler
async def group_leave(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    user = update.effective_user
    chat = update.effective_chat
    if user is None or chat is None or chat.type not in ("group", "supergroup"):
        return
    from .services.groups import remove_member

    group = _group_or_none(chat.id)
    if group is None or not remove_member(group, user.id):
        await update.effective_message.reply_text("You are not part of this challenge.")
        return
    save_data(data)
    await update.effective_message.reply_text("👋 You left the challenge. Your history stays intact.")


@safe_handler
async def handle_member_leave(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Someone left the group physically."""
    message = update.effective_message
    if message is None or message.left_chat_member is None:
        return
    group = _group_or_none(update.effective_chat.id if update.effective_chat else None)
    if group is not None:
        from .services.groups import remove_member

        remove_member(group, message.left_chat_member.id)
        save_data(data)


async def perform_checkin(user: Any, group: dict, source: str = "command") -> tuple[str, dict]:
    """Shared check-in path used by command + button. Returns (message, result).

    No /join required: any group member can check in; doing so registers them
    explicitly and creates their Zentra account if it didn't exist yet.
    """
    from .services.groups import submit_checkin, now_in_group

    uid = str(user.id)
    upsert_member_for_checkin(group, uid, username=getattr(user, "username", "") or "",
                              first_name=getattr(user, "first_name", "") or "")
    get_user(uid)  # ensure the account exists → user becomes "known"

    now_local = now_in_group(group)
    result = submit_checkin(
        data, group, uid, now_local=now_local, source="checkin",
        save=lambda: save_data(data),
    )

    if result["already"]:
        return "✅ لیست امروزت رو قبلاً تحویل دادی. فردا منتظرتیم!", result

    day_key = now_local.date().isoformat()
    from .services.admin_auth import feature_enabled

    xp_on = feature_enabled(data, group, "xp")
    streak_on = feature_enabled(data, group, "streak")
    xp_parts = [] if xp_on else None

    if xp_on:
        applied, _ = award_xp(
            uid, GAMIFICATION_XP["checkin_base"], reason="daily check-in",
            context_key=f"chk:{group['id']}:{day_key}:{uid}", chat_id=group["id"],
        )
        if applied:
            xp_parts.append(f"+{GAMIFICATION_XP['checkin_base']} تحویل لیست")

        if result["early"]:
            applied_e, _ = award_xp(
                uid, GAMIFICATION_XP["checkin_early_bonus"], reason="early check-in",
                context_key=f"chke:{group['id']}:{day_key}:{uid}", chat_id=group["id"],
            )
            if applied_e:
                xp_parts.append(f"+{GAMIFICATION_XP['checkin_early_bonus']} زودهنگام ⚡")
        if result["first"]:
            applied_f, _ = award_xp(
                uid, GAMIFICATION_XP["first_of_day_bonus"], reason="first of the day",
                context_key=f"chkf:{group['id']}:{day_key}:{uid}", chat_id=group["id"],
            )
            if applied_f:
                xp_parts.append(f"+{GAMIFICATION_XP['first_of_day_bonus']} اولِ روز 🥇")

    # comeback detection + personal day sync
    from .domain.streaks import gap_days_since_last

    days_map = get_user(uid).get("days", {})
    gap_days = gap_days_since_last(days_map, date.fromisoformat(day_key))
    comeback_line = ""
    if gap_days is not None and gap_days >= GAMIFICATION_XP["comeback_gap_days"]:
        stats = get_user(uid).setdefault("stats", {})
        stats["_comeback_flag"] = True

    personal_day = get_day(uid, day_key)
    if not personal_day.get("submitted"):
        personal_day["submitted"] = True
        personal_day["submitted_at"] = datetime.now().isoformat()
    save_data(data)

    sync_result = evaluate_user_gamification(uid) if (xp_on or streak_on) else {}
    total = int(get_user(uid).get("xp_total", 0))
    profile = sync_result.get("profile", {})
    level_line = f"Lv.{profile.get('level')} {profile.get('emoji', '')}" if profile else ""
    streak_now = int(get_user(uid).get("checkin_streak_current", 0)) if streak_on else 0

    newly = sync_result.get("unlocked", [])
    achievement_lines = "".join(
        f"\n🏅 دستاورد جدید: <b>{a['emoji']} {a['title']}</b>"
        for a in newly
    )
    if gap_days is not None and gap_days >= GAMIFICATION_XP["comeback_gap_days"]:
        applied_c = False
        if xp_on:
            applied_c, _ = award_xp(
                uid, GAMIFICATION_XP["comeback_bonus"], reason="comeback",
                context_key=f"comeback:{uid}:{day_key}", chat_id=group["id"],
            )
        comeback_line = f"\n🪃 بازگشت قهرمانانه! +{GAMIFICATION_XP['comeback_bonus']} XP"
        if applied_c:
            xp_parts.append("+30 بازگشت")

    hours_left = max(0, round(result["minutes_left"] / 60))
    timing = f"⚡ {hours_left} ساعت قبل از ددلاین" if result["early"] else f"⏳ {hours_left} ساعت مانده"
    first_line = "\n🥇 اولین نفر امروز!" if result["first"] else ""

    rank_line = ""
    if feature_enabled(data, group, "leaderboard"):
        from .services.groups import leaderboard
        rank_rows = leaderboard(data, group, "today", today_key=day_key)
        my_rank = next((r["rank"] for r in rank_rows if r["uid"] == uid), None)
        rank_line = f"\n🏆 رتبه فعلی گروه: #{my_rank}" if my_rank else ""

    xp_today = int(get_user(uid).get("xp_by_date", {}).get(day_key, 0)) if xp_on else 0

    message = (
        f"🎉 <b>آفرین {getattr(user, 'first_name', '')}!</b>\n\n"
        f"لیست امروزت تحویل شد. ✅\n\n"
        + (f"🔥 استریک فعلی: {streak_now} روز\n" if streak_on else "")
        + (f"⚡ XP امروز: {('+' + str(xp_today)) if xp_today else 'ثبت شده'}\n" if xp_on else "")
        + f"{rank_line}\n"
        f"{timing}{first_line}\n"
        + (f"{level_line} · Σ {total} XP" if level_line else "")
        + f"{achievement_lines}{comeback_line}\n\n"
        f"🔥 زنجیره‌ات رو نشکن!"
    )
    return message, result


def upsert_member_for_checkin(group: dict, uid: str, username: str, first_name: str) -> None:
    """Check-ins act as an explicit opt-in (source='checkin')."""
    from .services.groups import upsert_member

    existing = (group.get("members") or {}).get(uid)
    source = "join" if not isinstance(existing, dict) else "checkin"
    upsert_member(group, uid, username=username, first_name=first_name,
                  now_iso=datetime.now().isoformat(), source=source)


@safe_handler
async def checkin_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    user = update.effective_user
    chat = update.effective_chat
    if user is None or chat is None:
        return
    if chat.type not in ("group", "supergroup"):
        await update.effective_message.reply_text(
            "Check-ins happen inside your accountability group.\n"
            "Add me to a group and use /checkin there!"
        )
        return
    group = _group_or_none(chat.id)
    if group is None or not group.get("active"):
        await update.effective_message.reply_text(
            "This group hasn't activated Zentra yet."
        )
        return

    from .services.admin_auth import feature_enabled, global_enabled

    if not feature_enabled(data, group, "checkin") or not global_enabled(data, "bot_enabled"):
        await update.effective_message.reply_text(
            "🔒 Check-in برای این گروه غیرفعال شده است."
        )
        return

    message, _result = await perform_checkin(user, group, source="command")
    await update.effective_message.reply_text(message, parse_mode=ParseMode.HTML)


@safe_handler
async def checkin_button(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    user = update.effective_user
    if query is None or user is None:
        return
    chat_id = (query.data or "").split(":", 1)[1]
    group = _group_or_none(chat_id)
    if group is None:
        try:
            await query.answer("Group not found.", show_alert=True)
        except TelegramError:
            pass
        return

    # Buttons pressed in other chats (e.g. forwarded): verify membership only.
    message, result = await perform_checkin(user, group, source="button")
    try:
        await query.answer()
    except TelegramError:
        pass
    await safe_edit_or_reply(update, message, group_board_keyboard(group))


@safe_handler
async def leaderboard_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    chat = update.effective_chat
    user = update.effective_user
    if chat is None:
        return
    from .services.groups import format_leaderboard, get_group

    if chat.type in ("group", "supergroup"):
        group = get_group(data, chat.id)
        if group is None:
            await update.effective_message.reply_text("No Zentra challenge in this group yet.")
            return
        text = format_leaderboard(data, group, "today", today_key=today_key())
        await update.effective_message.reply_text(text, parse_mode=ParseMode.HTML,
                                                   reply_markup=group_board_keyboard(group))
        return

    # Private chat: show the user's first active group leaderboard.
    uid = str(user.id) if user else ""
    for group in data.get("groups", {}).values():
        member = isinstance(group, dict) and (group.get("members") or {}).get(uid)
        if member and member.get("status") == "active":
            text = format_leaderboard(data, group, "today", today_key=today_key())
            await update.effective_message.reply_text(text, parse_mode=ParseMode.HTML)
            return
    await update.effective_message.reply_text(
        "You're not in any accountability group yet.\nAdd me to a group and use /join!"
    )


@safe_handler
async def leaderboard_button(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    if query is None:
        return
    parts = (query.data or "").split(":")
    if len(parts) != 3:
        return
    _, chat_id, period = parts
    group = _group_or_none(chat_id)
    if group is None:
        try:
            await query.answer("Group not found.", show_alert=True)
        except TelegramError:
            pass
        return
    from .services.groups import format_leaderboard

    text = format_leaderboard(data, group, period, today_key=today_key())
    try:
        await query.answer()
    except TelegramError:
        pass
    await safe_edit_or_reply(update, text, group_board_keyboard(group))


@safe_handler
async def personal_stats_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    user = update.effective_user
    if user is None:
        return

    # Season rotation + weekly challenge evaluation happen on every stats view.
    try:
        from .services.progression import ensure_current_season, weekly_progress, claim_weekly_if_done, claim_extra_challenges

        today = date.fromisoformat(today_key())
        season = ensure_current_season(data, today)
        save_data(data)
        claim_weekly_if_done(data, str(user.id), today, save=lambda: save_data(data))
        claim_extra_challenges(data, str(user.id), today, save=lambda: save_data(data))
    except Exception:
        logger.exception("Progression pre-step failed in /stats")
        season = None

    result = evaluate_user_gamification(user.id)
    profile = result["profile"]
    checkin = result["checkin"]
    perfect = result["perfect"]
    unlocked_now = result["unlocked"]

    user_record = get_user(user.id)
    unlocked_count = len(user_record.get("achievements", {}))
    freezes = int(user_record.get("streak_freezes", 0))
    bars = "█" * (profile["progress"] // 10) + "░" * (10 - profile["progress"] // 10)

    lines = [
        f"🎖 <b>PERSONAL PROFILE</b>",
        "",
        f"{profile['emoji']} <b>Lv.{profile['level']} — {profile['title']}</b>",
        f"⚡ {profile['xp_total']} XP",
        f"{bars}",
        f"{profile['xp_into_level']}/{profile['xp_next_level'] - profile['xp_level_start']} → next: {profile['next_emoji']} {profile['next_title']}",
        "",
        f"🔥 Check-in streak: <b>{checkin['current']}</b> (best {checkin['best']})",
        f"💯 Perfect days: <b>{perfect['total']}</b>",
        f"❄️ Streak Freezes: <b>{freezes}</b>",
        f"🏅 Achievements: <b>{unlocked_count}</b>",
    ]

    if isinstance(season, dict):
        from .services.progression import season_standings

        _season, rows = season_standings(data, limit=999)
        my_rank = next((r["rank"] for r in rows if r["uid"] == str(user.id)), None)
        season_xp = int((user_record.get("season_xp") or {}).get(season["id"], 0))
        rank_part = f" · رتبه #{my_rank}" if my_rank else ""
        lines.append(f"🏆 {season.get('title')}: {season_xp} XP{rank_part}")

    try:
        from .services.progression import weekly_progress as wp

        wprog = wp(user_record, date.fromisoformat(today_key()))
        lines.append(
            f"🎯 چالش هفته «{wprog['title']}»: {wprog['progress']}/{wprog['target']}"
            + (" ✅" if wprog["done"] else "")
        )
    except Exception:
        logger.exception("Weekly challenge line failed")

    for a in unlocked_now:
        lines.append(f"   ✨ NEW: {a['emoji']} {a['title']}")
    await update.effective_message.reply_text("\n".join(lines), parse_mode=ParseMode.HTML)


@safe_handler
async def season_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Season standings."""
    user = update.effective_user
    if user is None:
        return
    try:
        from .services.progression import ensure_current_season, season_standings

        today = date.fromisoformat(today_key())
        season = ensure_current_season(data, today)
        save_data(data)
    except Exception:
        logger.exception("Season rotation failed in /season")
        season = None

    if not isinstance(season, dict):
        await update.effective_message.reply_text("هنوز Seasonی شروع نشده.")
        return

    _season, rows = season_standings(data, limit=10)
    medals = ["🥇", "🥈", "🥉"]
    lines = [
        f"🏆 <b>{season.get('title')}</b>",
        f"📅 {season.get('start_date')} → {season.get('end_date')}",
        "",
    ]
    if rows:
        for row in rows:
            prefix = medals[row["rank"] - 1] if row["rank"] <= 3 else f"#{row['rank']}"
            lines.append(f"{prefix} {row['name']} — ⚡ {row['xp']} XP")
    else:
        lines.append("هنوز کسی امتیاز نگرفته! اولین نفر باش 💪")
    await update.effective_message.reply_text("\n".join(lines), parse_mode=ParseMode.HTML)


@safe_handler
async def group_settings_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    user = update.effective_user
    chat = update.effective_chat
    if user is None or chat is None or chat.type not in ("group", "supergroup"):
        await update.effective_message.reply_text("دستور /group فقط داخل گروه کار می‌کند.")
        return
    from .services.groups import ensure_group

    group = ensure_group(data, chat.id, chat.title or "", chat.type, now_iso=datetime.now().isoformat())
    save_data(data)

    if not await _is_group_admin(context, chat.id, user.id):
        await update.effective_message.reply_text("🔒 تغییر تنظیمات فقط برای ادمین‌های گروه مجاز است. قوانین را با /rules ببین.")
        return

    welcome_cfg = group.get("welcome") or {}
    keyboard = [
        [InlineKeyboardButton(f"🌙 ددلاین {h}", callback_data=f"gset:{chat.id}:{h}")]
        for h in ("21:00", "22:00", "23:00", "00:00")
    ]
    keyboard.append([
        InlineKeyboardButton(
            f"👋 خوش‌آمد: {'روشن' if welcome_cfg.get('enabled', True) else 'خاموش'}",
            callback_data=f"gsetw:{chat.id}:welcome",
        ),
        InlineKeyboardButton(
            f"🗑 حذف خودکار: {'روشن' if welcome_cfg.get('auto_delete', True) else 'خاموش'}",
            callback_data=f"gsetw:{chat.id}:autodel",
        ),
    ])
    if WEBAPP_URL:
        keyboard.append([InlineKeyboardButton(
            "📊 باز کردن Mini App", web_app=WebAppInfo(url=WEBAPP_URL),
        )])
    text = (
        f"⚙️ <b>{group.get('title')} — تنظیمات گروه</b>\n\n"
        f"⏰ ددلاین روزانه: <b>{group.get('deadline')}</b>\n"
        f"🌍 منطقه زمانی: <b>{group.get('timezone')}</b>\n"
        f"🔔 یادآوری: <b>{'، '.join(str(m) + ' دقیقه قبل' for m in group.get('reminder_minutes_before', []))}</b>\n"
        f"👋 خوش‌آمد جدید: <b>{'فعال' if welcome_cfg.get('enabled', True) else 'غیرفعال'}</b>\n"
        f"🗑 حذف خودکار خوش‌آمد: <b>{'فعال' if welcome_cfg.get('auto_delete', True) else 'غیرفعال'}</b>"
        f" ({welcome_cfg.get('delete_after_seconds', 60)} ثانیه)\n"
        f"🛡 ضداسپم پایه: <b>فعال</b>\n\n"
        f"📜 قوانین با /rules نمایش داده می‌شوند و با /setrules قابل تغییرند."
    )
    await update.effective_message.reply_text(text, parse_mode=ParseMode.HTML,
                                               reply_markup=InlineKeyboardMarkup(keyboard))


@safe_handler
async def rules_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Show the group's rules (defaults provided per group)."""
    chat = update.effective_chat
    if chat is None or chat.type not in ("group", "supergroup"):
        await update.effective_message.reply_text("دستور /rules داخل گروه کار می‌کند.")
        return
    from .services.groups import ensure_group

    group = ensure_group(data, chat.id, chat.title or "", chat.type, now_iso=datetime.now().isoformat())
    save_data(data)
    await update.effective_message.reply_text(str(group.get("rules")), parse_mode=ParseMode.HTML)


@safe_handler
async def set_rules_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """/setrules <text> — admin-only rules replacement."""
    user = update.effective_user
    chat = update.effective_chat
    if user is None or chat is None or chat.type not in ("group", "supergroup"):
        return
    if not await _is_group_admin(context, chat.id, user.id):
        await update.effective_message.reply_text("🔒 تغییر قوانین فقط برای ادمین‌های گروه مجاز است.")
        return

    raw = " ".join(context.args).strip() if context.args else ""
    if not raw:
        await update.effective_message.reply_text(
            "متن قوانین را بعد از دستور بفرست:\n<code>/setrules متن قوانین</code>",
            parse_mode=ParseMode.HTML,
        )
        return
    if len(raw) > 3500:
        await update.effective_message.reply_text("متن قوانین خیلی طولانی است. حداکثر ۳۵۰۰ کاراکتر.")
        return

    from .services.groups import ensure_group

    group = ensure_group(data, chat.id, chat.title or "", chat.type, now_iso=datetime.now().isoformat())
    # store as-is but escaped for safe HTML rendering later
    group["rules"] = html.escape(raw)
    save_data(data)
    await update.effective_message.reply_text("✅ قوانین گروه به‌روزرسانی شد.")


@safe_handler
async def group_welcome_toggle(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """gsetw:<chat_id>:welcome|autodel — admin toggles."""
    query = update.callback_query
    user = update.effective_user
    if query is None or user is None:
        return
    parts = (query.data or "").split(":")
    if len(parts) != 3:
        return
    _, chat_id, what = parts
    if not await _is_group_admin(context, chat_id, user.id):
        try:
            await query.answer("فقط ادمین‌ها.", show_alert=True)
        except TelegramError:
            pass
        return
    group = _group_or_none(chat_id)
    if group is None:
        try:
            await query.answer("گروه پیدا نشد.", show_alert=True)
        except TelegramError:
            pass
        return

    from .services.group_extras import ensure_group_extras

    ensure_group_extras(group)
    welcome_cfg = group["welcome"]
    if what == "welcome":
        welcome_cfg["enabled"] = not bool(welcome_cfg.get("enabled", True))
        label = "خوش‌آمد جدید: " + ("روشن ✅" if welcome_cfg["enabled"] else "خاموش ⛔")
    elif what == "autodel":
        welcome_cfg["auto_delete"] = not bool(welcome_cfg.get("auto_delete", True))
        label = "حذف خودکار خوش‌آمد: " + ("روشن ✅" if welcome_cfg["auto_delete"] else "خاموش ⛔")
    else:
        return
    save_data(data)
    try:
        await query.answer(label)
    except TelegramError:
        pass


@safe_handler
async def group_setting_button(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    user = update.effective_user
    if query is None or user is None:
        return
    parts = (query.data or "").split(":")
    if len(parts) != 3:
        return
    _, chat_id, deadline = parts
    if not await _is_group_admin(context, chat_id, user.id):
        try:
            await query.answer("Admins only.", show_alert=True)
        except TelegramError:
            pass
        return
    from .services.groups import parse_hhmm

    group = _group_or_none(chat_id)
    if group is None:
        try:
            await query.answer("Group not found.", show_alert=True)
        except TelegramError:
            pass
        return
    group["deadline"] = parse_hhmm(deadline, group.get("deadline", "23:00"))
    save_data(data)
    try:
        await query.answer(f"Deadline set to {group['deadline']}")
    except TelegramError:
        pass
    try:
        await query.edit_message_text(
            f"⚙️ Deadline updated: <b>{group['deadline']}</b> ({group.get('timezone')})\n"
            "Reminders fire automatically. 🌙",
            parse_mode=ParseMode.HTML,
        )
    except TelegramError:
        pass




# ============================================================
# ERROR NOTIFICATION
# ============================================================

async def notify_user_of_error(
    update: Update,
    error: Exception,
) -> None:

    logger.error("User-facing error: %s", error)

    try:

        if update.callback_query:
            await update.callback_query.answer(
                "یک خطای موقت رخ داد. دوباره امتحان کن.",
                show_alert=True,
            )
            return

        if update.effective_message:
            await update.effective_message.reply_text(
                "⚠️ یک خطای موقت رخ داد. دوباره امتحان کن."
            )

    except Exception:
        logger.exception(
            "Could not notify user about error."
        )


# ============================================================
# COMMANDS
# ============================================================

@safe_handler
async def start(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:

    user = update.effective_user

    if user is None:
        return

    logger.info("[BOT] /start received from Telegram user")

    record_user_display_name(user.id, user.full_name)

    raw_start = " ".join(context.args).strip() if context.args else ""
    if not raw_start and update.effective_message is not None:
        # Telegram clients and bridges do not all populate context.args
        # consistently for deep links. Recover the payload from the command.
        message_text = (update.effective_message.text or "").strip()
        if message_text.startswith("/start"):
            raw_start = message_text[len("/start"):].strip()
    raw_start = unquote(raw_start)
    if "start=" in raw_start:
        raw_start = raw_start.split("start=", 1)[1].split("&", 1)[0].strip()
    if raw_start.startswith("link_"):
        from .services import telegram_linking as tlink

        status, _ = tlink.complete_link(data, raw_start, user.id, user.username or "")
        # A freshly created login account has no display name until this runs.
        backfill_telegram_display_name(user.id, user)
        save_data(data)
        if status in {"linked", "already"}:
            await update.effective_message.reply_text(
                "✅ اتصال به Zentra تأیید شد.\n\nبرای استفاده از قابلیت‌های گروهی، ابتدا به گروه Zentra بپیوند:",
                reply_markup=InlineKeyboardMarkup([[
                    InlineKeyboardButton("👥 پیوستن به گروه Zentra", url=ZENTRA_GROUP_INVITE),
                ]]),
            )
        elif status == "conflict":
            await update.effective_message.reply_text("⚠️ این حساب تلگرام به حساب دیگری متصل است.")
        else:
            await update.effective_message.reply_text("⚠️ کد ورود نامعتبر یا منقضی شده است. دوباره از سایت تلاش کن.")
        return

    user_record = get_user(user.id)

    gamification = evaluate_user_gamification(user.id)
    profile = gamification.get("profile", {})
    checkin = gamification.get("checkin", {})

    level_line = (
        f"\n{profile.get('emoji', '🌱')} <b>Lv.{profile.get('level', 1)} {profile.get('title', 'Rookie')}</b>"
        f" · ⚡ {profile.get('xp_total', 0)} XP"
        f" · 🔥 {checkin.get('current', 0)}-day streak\n"
    )

    text = (
        f"👋 <b>سلام {user.first_name}!</b>\n"
        f"{level_line}\n"
        "به Zentra خوش اومدی؛ جایی برای ساخت عادت، دنبال کردن پیشرفت و تبدیل رشد روزانه به یک مسیر قابل مشاهده. 🔥\n\n"
        "از دکمه‌های زیر شروع کن 👇"
    )

    await update.effective_message.reply_text(
        text,
        reply_markup=main_menu_keyboard(),
        parse_mode=ParseMode.HTML,
    )



TUTORIAL_TEXT = (
    "👋 به <b>Zentra</b> خوش اومدی!\n\n"
    "این ربات بهت کمک می‌کنه عادت‌هات رو ثبت کنی، استریکت بسازی و پیشرفتت رو دنبال کنی.\n\n"
    "چند قدم ساده تا شروع مونده.\n\n"
    "<b>مرحله ۱ — ساخت عادت 🎯</b>\n"
    "عادت‌هایی که می‌خوای روی اون‌ها تمرکز کنی اضافه کن.\n\n"
    "<b>مرحله ۲ — ثبت روزانه 🔥</b>\n"
    "هر روز انجام شدن عادت‌هات رو ثبت کن تا استریکتت حفظ بشه.\n\n"
    "<b>مرحله ۳ — پیشرفت کن ⚡</b>\n"
    "با استمرار XP بگیر، Level بالاتر برو و پیشرفتت رو دنبال کن."
)


@safe_handler
async def tutorial_done_callback(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """🚀 شروع — completes onboarding and opens the main menu."""
    query = update.callback_query
    user = update.effective_user
    if query is None or user is None:
        return

    user_record = get_user(user.id)
    if not user_record.get("tutorial_completed"):
        user_record["tutorial_completed"] = True
        save_data(data)

    try:
        await query.answer()
    except TelegramError:
        pass
    await update.effective_message.reply_text(
        "🏠 <b>منوی اصلی Zentra</b>\n\n"
        "همه‌چیز آماده‌ست. از گزینه‌های زیر استفاده کن 👇",
        reply_markup=main_menu_keyboard(),
        parse_mode=ParseMode.HTML,
    )


@safe_handler
async def today_command(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:

    await show_today(update, context)


@safe_handler
async def report_command(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:

    await show_daily_report(update, context)


@safe_handler
async def cancel_command(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> int:

    await update.effective_message.reply_text(
        "❌ عملیات لغو شد.",
        reply_markup=main_menu_keyboard(),
    )

    return ConversationHandler.END


# ============================================================
# CONVERSATION: ADD HABIT
# ============================================================

@safe_handler
async def ask_habit_name(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> int:

    query = update.callback_query

    if query:
        await query.answer()

    await update.effective_message.reply_text(
        "➕ <b>افزودن عادت جدید</b>\n\n"
        "اسم عادتی که می‌خوای اضافه کنی رو بفرست.\n\n"
        "مثلاً:\n"
        "ورزش\n"
        "آلمانی\n"
        "مطالعه",
        parse_mode=ParseMode.HTML,
    )

    return ADD_HABIT


@safe_handler
async def receive_habit_name(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> int:

    user = update.effective_user

    if user is None:
        return ConversationHandler.END

    name = (
        update.effective_message.text
        or ""
    ).strip()

    if len(name) < 1:
        await update.effective_message.reply_text(
            "اسم عادت نمی‌تونه خالی باشه."
        )
        return ADD_HABIT

    if len(name) > MAX_HABIT_NAME_LENGTH:
        await update.effective_message.reply_text(
            f"اسم عادت خیلی طولانیه. "
            f"حداکثر {MAX_HABIT_NAME_LENGTH} کاراکتر."
        )
        return ADD_HABIT

    # Stash the validated name and move into schedule selection.
    context.user_data["habit_name"] = name
    context.user_data["habit_weekdays"] = []

    await update.effective_message.reply_text(
        f"✅ اسم عادت: «{name}»\n\n"
        "حالا تناوب عادت رو انتخاب کن (یا هر روز ثابت بمونه):",
        reply_markup=_habit_schedule_type_keyboard(),
        parse_mode=ParseMode.HTML,
    )

    return ADD_HABIT_SCHEDULE


# ---------------------------------------------------------------------------
# Schedule selection helpers & handlers (single source of truth:
# backend/domain/schedules.py normalization).
# ---------------------------------------------------------------------------

# Persian weekday labels (Python ISO: Mon=0 .. Sun=6).
# Persian week ordering: Saturday first.
_HABIT_WEEKDAY_ORDER = [5, 6, 0, 1, 2, 3, 4]
_HABIT_WEEKDAY_LABELS = {
    0: "دوشنبه", 1: "سه‌شنبه", 2: "چهارشنبه",
    3: "پنج‌شنبه", 4: "جمعه", 5: "شنبه", 6: "یکشنبه",
}


def _habit_schedule_type_keyboard() -> InlineKeyboardMarkup:
    keyboard = [
        [
            InlineKeyboardButton("📅 روزانه (هر روز)", callback_data="sched:daily"),
            InlineKeyboardButton("📆 روزهای مشخص", callback_data="sched:weekdays"),
        ],
        [
            InlineKeyboardButton("🔁 X بار در هفته", callback_data="sched:times_per_week"),
            InlineKeyboardButton("📅 X بار در ماه", callback_data="sched:times_per_month"),
        ],
        [
            InlineKeyboardButton("⏱ فاصلهٔ دلخواه", callback_data="sched:interval"),
            InlineKeyboardButton("✖ لغو", callback_data="sched:cancel"),
        ],
    ]
    return InlineKeyboardMarkup(keyboard)


def _weekday_picker_keyboard(selected: list[int]) -> InlineKeyboardMarkup:
    sel = set(selected)
    rows = []
    row = []
    for day in _HABIT_WEEKDAY_ORDER:
        mark = "✅ " if day in sel else ""
        row.append(InlineKeyboardButton(
            f"{mark}{_HABIT_WEEKDAY_LABELS[day]}",
            callback_data=f"wd:{day}",
        ))
        if len(row) == 2:
            rows.append(row)
            row = []
    if row:
        rows.append(row)
    rows.append([
        InlineKeyboardButton("✅ تایید", callback_data="wd:done"),
        InlineKeyboardButton("✖ لغو", callback_data="sched:cancel"),
    ])
    return InlineKeyboardMarkup(rows)


async def _create_habit_with_schedule(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
    schedule: dict,
) -> None:
    """Persist a habit using the validated schedule, answer once, show today."""
    user = update.effective_user
    query = update.callback_query
    name = str(context.user_data.get("habit_name", ""))

    try:
        habit = add_habit(user.id, name, schedule=schedule)
    except Exception:
        logger.exception("Failed to persist scheduled habit for user=%s", user.id)
        try:
            await query.answer(
                "خطا در ذختره‌سازی عادت. دوباره امتحان کن.",
                show_alert=True,
            )
        except TelegramError:
            pass
        return

    label = _schedules.describe_schedule(_schedules.normalize_schedule(schedule))
    try:
        await query.answer(f"✅ عادت «{habit['name']}» ({label}) اضافه شد.")
    except TelegramError:
        pass
    await show_today(update, context)


@safe_handler
async def schedule_type_callback(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> int:
    """Handle schedule-type selection from the inline keyboard."""

    query = update.callback_query
    if query is None:
        return ConversationHandler.END

    data_value = query.data or ""
    # Answer exactly once for this callback path.
    try:
        await query.answer()
    except TelegramError:
        pass

    if data_value == "sched:cancel":
        context.user_data.clear()
        await safe_edit_or_reply(
            update,
            "🏠 <b>منوی اصلی Zentra</b>\n\nاز گزینه‌های زیر استفاده کن 👇",
            main_menu_keyboard(),
        )
        return ConversationHandler.END

    stype = data_value.removeprefix("sched:")

    if stype == "daily":
        await _create_habit_with_schedule(update, context, {"type": "daily"})
        return ConversationHandler.END

    if stype == "weekdays":
        selected = list(context.user_data.get("habit_weekdays", []))
        await query.edit_message_text(
            "روزهای هفته که می‌خوای انجام بدی رو انتخاب کن (چندتا می‌تونه باشه):",
            reply_markup=_weekday_picker_keyboard(selected),
        )
        return ADD_HABIT_WEEKDAYS

    if stype in ("times_per_week", "times_per_month"):
        context.user_data["schedule_type"] = stype
        unit = "هر هفته" if stype == "times_per_week" else "هر ماه"
        await query.edit_message_text(
            f"چند بار {unit}؟ عدد وارد کن (مثلاً ۳):",
            reply_markup=InlineKeyboardMarkup(
                [[InlineKeyboardButton("✖ لغو", callback_data="sched:cancel")]]
            ),
        )
        return ADD_HABIT_TIMES

    if stype == "interval":
        context.user_data["schedule_type"] = "interval"
        await query.edit_message_text(
            "هر چند روز یک‌بار؟ عدد وارد کن (مثلاً ۲ برای هر ۲ روز):",
            reply_markup=InlineKeyboardMarkup(
                [[InlineKeyboardButton("✖ لغو", callback_data="sched:cancel")]]
            ),
        )
        return ADD_HABIT_INTERVAL

    # Unknown schedule type: bail out cleanly.
    try:
        await query.answer("نوع تناوب ناشناخته.", show_alert=True)
    except TelegramError:
        pass
    return ConversationHandler.END


@safe_handler
async def weekday_toggle_callback(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> int:
    """Toggle a day or confirm the weekday selection."""

    query = update.callback_query
    if query is None:
        return ConversationHandler.END

    data_value = query.data or ""

    if data_value == "wd:done":
        selected = list(dict.fromkeys(context.user_data.get("habit_weekdays", [])))
        if not selected:
            try:
                await query.answer(
                    "حداقل یک روز انتخاب کن.", show_alert=True,
                )
            except TelegramError:
                pass
            return ADD_HABIT_WEEKDAYS
        schedule = {"type": "weekdays", "days_of_week": sorted(selected)}
        await _create_habit_with_schedule(update, context, schedule)
        return ConversationHandler.END

    # toggle:wd:N
    try:
        day = int(data_value.split(":")[1])
    except (ValueError, IndexError):
        try:
            await query.answer("روز نامعتبر.", show_alert=True)
        except TelegramError:
            pass
        return ADD_HABIT_WEEKDAYS

    try:
        await query.answer()
    except TelegramError:
        pass

    selected = list(context.user_data.get("habit_weekdays", []))
    if day in selected:
        selected.remove(day)
    else:
        selected.append(day)
    context.user_data["habit_weekdays"] = selected

    await query.edit_message_text(
        "روزهای هفته که می‌خوای انجام بدی رو انتخاب کن (✅ نهایی):",
        reply_markup=_weekday_picker_keyboard(selected),
    )
    return ADD_HABIT_WEEKDAYS


@safe_handler
async def schedule_count_handler(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> int:
    """Handle a numeric reply for times_per_week / times_per_month / interval."""

    user = update.effective_user
    if user is None:
        return ConversationHandler.END

    raw = (update.effective_message.text or "").strip()
    try:
        count = int(raw)
    except ValueError:
        await update.effective_message.reply_text("عدد نامعتبر. دوباره وارد کن (مثلاً ۳):")
        stype = context.user_data.get("schedule_type", "")
        if stype in ("times_per_week", "times_per_month"):
            return ADD_HABIT_TIMES
        return ADD_HABIT_INTERVAL

    if context.user_data.get("habit_name") is None:
        await update.effective_message.reply_text("جلسه منقضی شد. دوباره از منو شروع کن.")
        return ConversationHandler.END

    stype = context.user_data.get("schedule_type", "")
    name = str(context.user_data["habit_name"])

    if stype == "times_per_week":
        schedule = {"type": "times_per_week", "target_count": count}
    elif stype == "times_per_month":
        schedule = {"type": "times_per_month", "target_count": count}
    else:
        schedule = {"type": "interval", "interval_days": count}

    normalized = _schedules.normalize_schedule(schedule)
    if normalized.get("type") != schedule["type"]:
        await update.effective_message.reply_text(
            "مقدار خارج از بازه یا نامعتبر. دوباره از منو عادت بساز رو بزن."
        )
        return ConversationHandler.END

    try:
        habit = add_habit(user.id, name, schedule=normalized)
    except Exception:
        logger.exception("Failed to persist scheduled habit user=%s", user.id)
        await update.effective_message.reply_text(
            "خطا در ذختره‌سازی عادت. دوباره سعی کن یا بعداً اقدام کن."
        )
        return ConversationHandler.END

    label = _schedules.describe_schedule(normalized)
    await update.effective_message.reply_text(
        f"✅ عادت «{habit['name']}» ({label}) اضافه شد.",
    )
    await show_today(update, context)
    return ConversationHandler.END


@safe_handler
async def ask_checklist_item(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> int:

    query = update.callback_query

    if query:
        await query.answer()

    await update.effective_message.reply_text(
        "📋 <b>افزودن مورد به چک‌لیست امروز</b>\n\n"
        "کاری که فقط مربوط به امروز هست رو بفرست.\n\n"
        "مثلاً:\n"
        "خرید کردن\n"
        "تماس با فلانی\n"
        "تحویل پروژه",
        parse_mode=ParseMode.HTML,
    )

    return ADD_CHECKLIST


@safe_handler
async def receive_checklist_item(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> int:

    user = update.effective_user

    if user is None:
        return ConversationHandler.END

    text = (
        update.effective_message.text
        or ""
    ).strip()

    if not text:
        await update.effective_message.reply_text(
            "متن مورد نمی‌تونه خالی باشه."
        )
        return ADD_CHECKLIST

    if len(text) > 200:
        await update.effective_message.reply_text(
            "متن خیلی طولانیه. حداکثر ۲۰۰ کاراکتر."
        )
        return ADD_CHECKLIST

    item = add_daily_checklist_item(
        user.id,
        text,
    )

    await update.effective_message.reply_text(
        f"✅ «{item['text']}» به چک‌لیست امروز اضافه شد."
    )

    await show_checklist(update, context)

    return ConversationHandler.END


# ============================================================
# CONVERSATION: DAILY NOTE
# ============================================================

@safe_handler
async def ask_daily_note(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> int:

    query = update.callback_query

    if query:
        await query.answer()

    user = update.effective_user

    if user is None:
        return ConversationHandler.END

    today = get_today(user.id)
    old_note = today.get("note", "").strip()

    text = (
        "📝 <b>توضیحات روز</b>\n\n"
        "هر چیزی که می‌خوای درباره امروز ثبت کنی بفرست."
    )

    if old_note:
        text += (
            "\n\n<b>توضیح فعلی:</b>\n"
            f"{old_note}\n\n"
            "متن جدید جایگزین توضیح فعلی می‌شود."
        )

    await update.effective_message.reply_text(
        text,
        parse_mode=ParseMode.HTML,
    )

    return ADD_NOTE


@safe_handler
async def receive_daily_note(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> int:

    user = update.effective_user

    if user is None:
        return ConversationHandler.END

    note = (
        update.effective_message.text
        or ""
    ).strip()

    if len(note) > 4000:
        await update.effective_message.reply_text(
            "یادداشت خیلی طولانیه. کوتاه‌ترش کن."
        )
        return ADD_NOTE

    set_daily_note(
        user.id,
        note,
    )

    await update.effective_message.reply_text(
        "✅ توضیحات امروز ذخیره شد."
    )

    await show_today(update, context)

    return ConversationHandler.END


# ============================================================
# CALLBACK: TOGGLE HABIT
# ============================================================

async def toggle_habit_callback(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:

    query = update.callback_query
    user = update.effective_user

    if query is None or user is None:
        return

    try:
        habit_id = str(
            query.data.split(":", 1)[1]
        )
    except (IndexError, AttributeError):
        try:
            await query.answer()
        except TelegramError:
            pass
        return

    habit = find_habit(
        user.id,
        habit_id,
    )

    if habit is None:
        try:
            await query.answer(
                "این عادت پیدا نشد.",
                show_alert=True,
            )
        except TelegramError:
            pass
        return

    new_status = toggle_habit(
        user.id,
        habit_id,
    )

    logger.debug(
        "[BOT] Habit toggled: user=%s habit=%s (%s) -> %s",
        user.id,
        habit.get("name"),
        habit_id,
        "done" if new_status else "undone",
    )

    try:
        await query.answer()
    except TelegramError:
        pass

    await show_today(update, context)


# ============================================================
# CALLBACK: DELETE HABIT
# ============================================================


async def delete_habit_callback(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:

    query = update.callback_query
    user = update.effective_user

    if query is None or user is None:
        return

    try:
        habit_id = str(query.data.split(":", 1)[1])
    except (IndexError, AttributeError):
        try:
            await query.answer(
                "شناسه عادت نامعتبر است.",
                show_alert=True,
            )
        except TelegramError:
            pass
        return

    habit = find_habit(
        user.id,
        habit_id,
    )

    if habit is None:
        try:
            await query.answer(
                "عادت پیدا نشد.",
                show_alert=True,
            )
        except TelegramError:
            pass
        return

    habit_name = habit["name"]

    success = delete_habit(
        user.id,
        habit_id,
    )

    if not success:
        try:
            await query.answer(
                "حذف عادت ناموفق بود.",
                show_alert=True,
            )
        except TelegramError:
            pass
        return

    logger.info(
        "[BOT] Habit deleted: user=%s habit=%s (%s)",
        user.id,
        habit_name,
        habit_id,
    )

    try:
        await query.answer()
    except TelegramError:
        pass

    habits = get_active_habits(user.id)
    stats = get_day_statistics(user.id)

    text = (
        f"🌱 <b>Zentra — امروز</b>\n\n"
        f"📅 {today_key()}\n"
        f"👤 {user.first_name}\n\n"
        f"📈 <b>{stats['progress']}%</b>\n"
        f"{progress_bar(stats['progress'])}\n\n"
        f"🔁 عادت‌ها: "
        f"{stats['completed_habits']}/"
        f"{stats['total_habits']}\n"
        f"📋 چک‌لیست: "
        f"{stats['completed_checklist']}/"
        f"{stats['total_checklist']}\n\n"
    )

    if habits:
        text += (
            "روی هر عادت بزن تا وضعیتش "
            "بین ⭕ و ✅ تغییر کند.\n"
        )
    else:
        text += (
            "هنوز هیچ عادت دائمی اضافه نکردی.\n"
            "از دکمه «➕ افزودن عادت» شروع کن 👇"
        )

    await safe_edit_or_reply(
        update,
        text,
        habits_keyboard(user.id),
    )


# ============================================================
# CALLBACK: TOGGLE CHECKLIST
# ============================================================

@safe_handler
async def toggle_checklist_callback(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:

    query = update.callback_query
    user = update.effective_user

    if query is None or user is None:
        return

    try:
        item_id = str(
            query.data.split(":", 1)[1]
        )
    except (IndexError, AttributeError):
        return

    result = toggle_checklist_item(
        user.id,
        item_id,
    )

    if result is None:
        try:
            await query.answer(
                "این مورد پیدا نشد.",
                show_alert=True,
            )
        except TelegramError:
            pass
        return

    try:
        await query.answer()
    except TelegramError:
        pass

    await show_checklist(update, context)


# ============================================================
# CALLBACK: SUBMIT REPORT
# ============================================================

async def submit_report(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:

    query = update.callback_query
    user = update.effective_user

    if user is None:
        return

    today = get_today(user.id)

    already_submitted = today.get("submitted") and today.get("report") is not None

    report = build_daily_report(
        user.id,
        user.full_name,
    )

    today["submitted"] = True
    today["submitted_at"] = datetime.now().isoformat()
    today["report"] = report

    save_data(data)

    if query is not None:
        try:
            await query.answer()
        except TelegramError:
            pass

    # --------------------------------------------------------
    # SEND TO ALL ADMIN REPORT DESTINATIONS (queued + tracked)
    # --------------------------------------------------------

    if not already_submitted:
        from .services.admin_reports import (
            PRIMARY_ADMIN_ID,
            create_report,
            deliver_report,
            report_destinations,
        )

        # Always include the primary admin + any configured destinations.
        dests = list(dict.fromkeys([PRIMARY_ADMIN_ID] + report_destinations()))
        report_entry = create_report(
            data, "user_submission",
            title=f"گزارش روزانه {user.full_name}",
            text=report,
            destinations=dests,
        )
        save_data(data)

        app_obj = context.application
        if app_obj is not None and getattr(app_obj, "bot", None) is not None:
            try:
                await deliver_report(
                    app_obj, report_entry, data,
                    save=lambda: save_data(data),
                )
            except Exception:
                logger.exception("Immediate report delivery failed for %s", report_entry.get("id"))

    await show_daily_report(update, context)


# ============================================================
# CALLBACK ROUTER
# ============================================================

async def callback_router(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:

    query = update.callback_query

    if query is None:
        return

    data_value = query.data or ""

    try:

        if data_value == "today":
            try:
                await query.answer()
            except TelegramError:
                pass
            await show_today(update, context)

        elif data_value == "show_checklist":
            try:
                await query.answer()
            except TelegramError:
                pass
            await show_checklist(update, context)

        elif data_value == "daily_report":
            try:
                await query.answer()
            except TelegramError:
                pass
            await show_daily_report(update, context)

        elif data_value == "submit_report":
            await submit_report(update, context)

        elif data_value == "main_menu":
            try:
                await query.answer()
            except TelegramError:
                pass
            await safe_edit_or_reply(
                update,
                "🏠 <b>منوی اصلی Zentra</b>\n\n"
                "از گزینه‌های زیر استفاده کن 👇",
                main_menu_keyboard(),
            )

        elif data_value.startswith("habit:"):
            await toggle_habit_callback(
                update,
                context,
            )

        elif data_value.startswith("delete:"):
            await delete_habit_callback(
                update,
                context,
            )

        elif data_value.startswith("check:"):
            await toggle_checklist_callback(
                update,
                context,
            )

        elif data_value.startswith("history:"):
            try:
                await query.answer()
            except TelegramError:
                pass
            await show_historical_day(update, context, data_value.split(":", 1)[1])

        elif data_value == "profile":
            try:
                await query.answer()
            except TelegramError:
                pass
            user = update.effective_user
            if user is not None:
                result = evaluate_user_gamification(user.id)
                profile = result["profile"]
                checkin = result["checkin"]
                perfect = result["perfect"]
                bars = "█" * (profile["progress"] // 10) + "░" * (10 - profile["progress"] // 10)
                text = (
                    f"🎖 <b>پروفایل Zentra</b>\n\n"
                    f"{profile['emoji']} <b>Lv.{profile['level']} — {profile['title']}</b>\n"
                    f"⚡ {profile['xp_total']} XP\n{bars}\n"
                    f"🔥 استریک چک‌این: {checkin['current']} (رکورد {checkin['best']})\n"
                    f"💯 روزهای کامل: {perfect['total']}\n"
                    f"🏅 دستاوردها: {len(get_user(user.id).get('achievements', {}))}\n\n"
                    f"برای جزئیات کامل /stats را بزن."
                )
                await safe_edit_or_reply(update, text)

        elif data_value.startswith("gcheckin:"):
            try:
                await query.answer()
            except TelegramError:
                pass
            await checkin_button(update, context)

        elif data_value.startswith("gjoin:"):
            try:
                await query.answer()
            except TelegramError:
                pass
            await group_join(update, context)

        elif data_value.startswith("glb:"):
            await leaderboard_button(update, context)

        elif data_value.startswith("gset:"):
            await group_setting_button(update, context)

        elif data_value.startswith("gsetw:"):
            await group_welcome_toggle(update, context)

        elif data_value == "tutorial_done":
            await tutorial_done_callback(update, context)

        else:
            try:
                await query.answer()
            except TelegramError:
                pass
            logger.warning("[BOT] Unhandled callback data: %s", data_value)

    except NetworkError as error:
        logger.error(
            "[BOT] Network error in callback router: user=%s callback=%s error=%s",
            update.effective_user.id if update.effective_user else "unknown",
            data_value,
            error,
        )
        try:
            await query.answer(
                "مشکل موقت اینترنت پیش آمد. دوباره امتحان کن.",
                show_alert=True,
            )
        except TelegramError:
            pass

    except Exception as error:
        logger.error(
            "[BOT] Handler error in callback router: user=%s callback=%s error=%s",
            update.effective_user.id if update.effective_user else "unknown",
            data_value,
            error,
            exc_info=True,
        )
        try:
            await query.answer(
                "یک خطای موقت رخ داد. دوباره امتحان کن.",
                show_alert=True,
            )
        except TelegramError:
            pass


# ============================================================
# CONVERSATION TIMEOUT
# ============================================================

@safe_handler
async def conversation_timeout(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> int:

    if update.effective_message:

        await update.effective_message.reply_text(
            "⌛ زمان وارد کردن متن تموم شد.\n"
            "دوباره از منو شروع کن.",
            reply_markup=main_menu_keyboard(),
        )

    return ConversationHandler.END


# ============================================================
# UNKNOWN TEXT
# ============================================================

@safe_handler
async def reply_keyboard_router(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:
    text = (update.effective_message.text or "").strip() if update.effective_message else ""
    handlers = {
        "📅 امروز": show_today,
        "📋 چک‌لیست امروز": show_checklist,
        "📊 گزارش امروز": show_daily_report,
        "🎖 پروفایل من": personal_stats_command,
    }
    handler = handlers.get(text)
    if handler is not None:
        await handler(update, context)
        return
    if text == "👥 ورود به گروه Zentra":
        await update.effective_message.reply_text(
            f"👥 ورود به گروه Zentra:\n{ZENTRA_GROUP_INVITE}",
            reply_markup=main_menu_keyboard(),
        )
        return
    if text == "🗂 تاریخچه روزها":
        await show_historical_day(
            update,
            context,
            (date.fromisoformat(today_key()) - timedelta(days=1)).isoformat(),
        )
        return
    if text == "📨 ثبت نهایی روز":
        await submit_report(update, context)


@safe_handler
async def unknown_text(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:
    chat = update.effective_chat
    if chat is not None and chat.type in ("group", "supergroup"):
        # Never treat random group chatter as bot input.
        return

    await update.effective_message.reply_text(
        "از دکمه‌های زیر استفاده کن 👇",
        reply_markup=main_menu_keyboard(),
    )


# ============================================================
# GLOBAL ERROR HANDLER
# ============================================================

async def error_handler(
    update: object,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:

    logger.exception(
        "Unhandled exception:",
        exc_info=context.error,
    )

    record_bot_stat("errors")

    if isinstance(update, Update):

        try:
            await notify_user_of_error(
                update,
                context.error,
            )
        except Exception:
            logger.exception(
                "Global error notification failed."
            )


# ============================================================
# BOT INITIALIZATION
# ============================================================

async def configure_bot_ui(application: Application) -> None:
    """Configure commands and keep the Telegram chat menu on commands."""
    try:
        # User-facing commands (visible to everyone, in private + groups).
        from telegram import BotCommand, BotCommandScopeDefault, MenuButtonWebApp

        await application.bot.set_my_commands([
            BotCommand("start", "شروع / منوی اصلی"),
            BotCommand("today", "عادت‌های امروز"),
            BotCommand("report", "گزارش امروز"),
            BotCommand("stats", "پروفایل و آمار"),
            BotCommand("checkin", "چک‌این گروهی"),
            BotCommand("leaderboard", "جدول امتیازات گروه"),
            BotCommand("season", "وضعیت فصل"),
            BotCommand("group", "تنظیمات گروه"),
            BotCommand("rules", "قوانین گروه"),
            BotCommand("cancel", "لغو عملیات"),
        ], scope=BotCommandScopeDefault())
        if WEBAPP_URL:
            await application.bot.set_chat_menu_button(menu_button=MenuButtonWebApp(
                text="باز کردن Zentra",
                web_app=WebAppInfo(url=WEBAPP_URL),
            ))
        else:
            await application.bot.set_chat_menu_button(menu_button=MenuButtonCommands())
        # Admin-only commands: shown to group administrators (not regular users).
        from telegram import BotCommandScopeAllChatAdministrators

        await application.bot.set_my_commands([
            BotCommand("admin", "مرکز مدیریت وب"),
            BotCommand("tag", "تگ کردن همه اعضا"),
            BotCommand("moderation", "تنظیمات مدیریت گروه"),
            BotCommand("welcome", "پیام خوش‌آمدگویی"),
            BotCommand("reports", "گزارش‌های مدیریت"),
        ], scope=BotCommandScopeAllChatAdministrators())
        logger.info("[BOT] Scoped command lists configured (WebApp entry point is in main_menu_keyboard)")
    except TelegramError:
        logger.exception("Could not configure the bot UI")


# ---------------------------------------------------------------------------
# Bot runtime statistics (real, in-memory; surfaced via /api/admin/bot)
# ---------------------------------------------------------------------------

BOT_STATS: dict[str, Any] = {
    "messages_processed": 0,
    "commands_processed": 0,
    "errors": 0,
    "started_at": None,
    "username": None,
}


def record_bot_stat(kind: str, amount: int = 1) -> None:
    if kind in BOT_STATS:
        BOT_STATS[kind] = int(BOT_STATS.get(kind, 0)) + amount


def get_bot_stats() -> dict[str, Any]:
    uptime: int | None = None
    if BOT_STATS["started_at"] is not None:
        try:
            uptime = int((datetime.now() - BOT_STATS["started_at"]).total_seconds())
        except Exception:
            uptime = None
    return {
        "started": BOT_STATS["started_at"] is not None,
        "username": BOT_STATS["username"],
        "messages_processed": BOT_STATS["messages_processed"],
        "commands_processed": BOT_STATS["commands_processed"],
        "errors": BOT_STATS["errors"],
        "uptime_seconds": uptime,
    }


# ---------------------------------------------------------------------------
# Moderation engine (real, gated by per-group config; everything default OFF)
# ---------------------------------------------------------------------------

import re as _re

_LINK_RE = _re.compile(r"(https?://|t\.me/|www\.)", _re.IGNORECASE)
_MENTION_RE = _re.compile(r"@\w{3,}|tg://user", _re.IGNORECASE)

_LAST_MSG_HASH: dict[tuple[int, int], str] = {}
_WARN_COOLDOWN: dict[tuple[int, int], float] = {}


def _caps_ratio(text: str) -> float:
    letters = [c for c in text if c.isalpha()]
    if len(letters) < 12:
        return 0.0
    upper = sum(1 for c in letters if c.isupper())
    return upper / len(letters)


def _moderation_should_act(group: dict, message: Any, user: Any,
                           cfg: dict[str, Any]) -> str | None:
    """Return a reason string when a message violates an enabled rule."""
    text = getattr(message, "text", None) or getattr(message, "caption", None) or ""

    if (cfg.get("flood") or cfg.get("spam")) and _flood_guard_instance().register(
            message.chat_id, user.id):
        return "flood"
    if cfg.get("link_filter") and _LINK_RE.search(text):
        return "link"
    if cfg.get("caps_spam") and _caps_ratio(text) > 0.7:
        return "caps"
    if cfg.get("mention_spam"):
        mention_count = len(_MENTION_RE.findall(text))
        if mention_count >= max(2, int(cfg.get("threshold", 5)) // 2):
            return "mention"
    if cfg.get("repeated"):
        key = (int(message.chat_id), int(user.id))
        h = html.escape(text)[:200]
        if _LAST_MSG_HASH.get(key) == h:
            return "repeated"
        _LAST_MSG_HASH[key] = h
    if cfg.get("cleanup") and getattr(message, "forward_origin", None) is not None:
        return "cleanup"
    return None


async def _moderation_take_action(context: ContextTypes.DEFAULT_TYPE, chat: Any,
                                  message: Any, user: Any, group: dict,
                                  cfg: dict[str, Any], action: str) -> None:
    """Delete (and optionally warn / mute) a violating message."""
    import time as _time

    now_ts = _time.time()
    warn = bool(cfg.get("auto_warn"))
    try:
        await context.bot.delete_message(chat_id=chat.id, message_id=message.message_id)
    except TelegramError:
        return  # no delete rights — back off silently (never crash)

    from .services.admin_auth import audit_log
    audit_log(data, "moderation.action", str(user.id),
              target=str(chat.id), summary=f"removed {action} message")

    if action == "mute":
        try:
            member = await context.bot.get_chat_member(chat.id, context.bot.id)
            if getattr(member, "can_restrict_members", False):
                await context.bot.restrict_chat_member(
                    chat.id, user.id,
                    permissions=_chat_permissions_no_messages(),
                    until_date=int(now_ts) + 3600,
                )
        except TelegramError:
            pass

    if warn and now_ts - _WARN_COOLDOWN.get((int(chat.id), int(user.id)), 0) > 300:
        _WARN_COOLDOWN[(int(chat.id), int(user.id))] = now_ts
        try:
            await context.bot.send_message(
                chat_id=chat.id,
                text=f"⚠️ {html.escape(user.first_name or '')} پیامت طبق قوانین گروه حذف شد.",
                parse_mode=ParseMode.HTML,
            )
        except TelegramError:
            pass


def _chat_permissions_no_messages() -> Any:
    from telegram import ChatPermissions
    return ChatPermissions(can_send_messages=False)


async def post_init(
    application: Application,
) -> None:

    try:

        me = await application.bot.get_me()

        logger.info(
            "Bot authenticated as @%s (id=%s)",
            me.username,
            me.id,
        )

        BOT_STATS["started_at"] = datetime.now()
        BOT_STATS["username"] = me.username

        logger.info(
            "Zentra is ready."
        )

        await configure_bot_ui(application)

    except InvalidToken:

        logger.error(
            "BOT_TOKEN نامعتبر است."
        )
        raise

    except TelegramError:

        logger.exception(
            "Could not connect to Telegram API."
        )
        raise


# ============================================================
# MAIN
# ============================================================

async def _is_group_admin(context: ContextTypes.DEFAULT_TYPE, chat_id: int, user_id: int) -> bool:
    try:
        member = await context.bot.get_chat_member(chat_id, user_id)
        return member.status in ("administrator", "creator")
    except TelegramError:
        return False


@safe_handler
async def bot_admin_panel_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Open the web Bot Management Center (Zentra admins only)."""
    record_bot_stat("commands_processed")
    from .services.admin_auth import role_for

    user = update.effective_user
    if user is None or role_for(user.id) is None:
        await update.effective_message.reply_text("⛔ فقط مدیران به مرکز مدیریت دسترسی دارند.")
        return
    await update.effective_message.reply_text(
        "⚙️ <b>Bot Management Center</b>\nبرای مدیریت گروه‌ها، اعضا، مدیریت، تگ و گزارش‌ها وارد پنل وب شو:",
        parse_mode=ParseMode.HTML,
        reply_markup=InlineKeyboardMarkup([[
            InlineKeyboardButton("⚙️ باز کردن مرکز مدیریت", url=WEBAPP_URL),
        ]]),
    )


@safe_handler
async def bot_tag_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Tag everyone in the current group (admins only, rate-limited, real send)."""
    record_bot_stat("commands_processed")
    from .services.group_extras import queue_tag_everyone

    chat = update.effective_chat
    user = update.effective_user
    if chat is None or chat.type not in ("group", "supergroup"):
        await update.effective_message.reply_text("این دستور فقط در گروه کار می‌کند.")
        return
    if not await _is_group_admin(context, chat.id, user.id):
        await update.effective_message.reply_text("⛔ فقط ادمین‌های گروه می‌توانند تگ کنند.")
        return
    group = _group_or_none(chat.id)
    if group is None:
        return
    note = (update.effective_message.text or "").replace("/tag", "").strip()
    try:
        count, messages = queue_tag_everyone(
            data, group, note=html.escape(note[:500]), actor=str(user.id))
    except ValueError as error:
        reply = {
            "disabled": "⛔ ویژگی Tag Everyone غیرفعال است.",
            "cooldown": "⏳ تگ کردن هنوز در دسترس نیست (cooldown فعال است).",
        }.get(str(error), "⚠️ خطا در تگ کردن.")
        await update.effective_message.reply_text(reply)
        return
    if not count:
        await update.effective_message.reply_text("⚠️ عضو فعالی برای تگ کردن وجود ندارد.")
        return
    await update.effective_message.reply_text(
        f"📢 تگ کردن {count} عضو در صف ارسال قرار گرفت (در اولین تیک ربات ارسال می‌شود).")
    save_data(data)


@safe_handler
async def bot_moderation_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Show the current moderation configuration for the group (admins only)."""
    record_bot_stat("commands_processed")
    chat = update.effective_chat
    user = update.effective_user
    if chat is None or chat.type not in ("group", "supergroup"):
        await update.effective_message.reply_text("این دستور فقط در گروه کار می‌کند.")
        return
    if not await _is_group_admin(context, chat.id, user.id):
        await update.effective_message.reply_text("⛔ فقط ادمین‌های گروه می‌توانند تنظیمات را ببینند.")
        return
    group = _group_or_none(chat.id)
    if group is None:
        return
    from .services.group_extras import moderation_config

    cfg = moderation_config(group)
    on = "✅" if cfg.get("enabled") else "⚪"
    lines = [
        f"{on} <b>مدیریت گروه</b>",
        f"  اسپم/فلود: {'✅' if cfg.get('spam') else '⚪'}",
        f"  فیلتر لینک: {'✅' if cfg.get('link_filter') else '⚪'}",
        f"  منشن‌اسپم: {'✅' if cfg.get('mention_spam') else '⚪'}",
        f"  کپس‌اسپم: {'✅' if cfg.get('caps_spam') else '⚪'}",
        f"  پیام تکراری: {'✅' if cfg.get('repeated') else '⚪'}",
        f"  پاکسازی فوروارد: {'✅' if cfg.get('cleanup') else '⚪'}",
        f"  هشدار خودکار: {'✅' if cfg.get('auto_warn') else '⚪'}",
        f"  اکشن: {cfg.get('action','delete')}",
    ]
    await update.effective_message.reply_text("\n".join(lines), parse_mode=ParseMode.HTML)


@safe_handler
async def bot_welcome_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Show the group welcome configuration (admins only)."""
    record_bot_stat("commands_processed")
    chat = update.effective_chat
    user = update.effective_user
    if chat is None or chat.type not in ("group", "supergroup"):
        await update.effective_message.reply_text("این دستور فقط در گروه کار می‌کند.")
        return
    if not await _is_group_admin(context, chat.id, user.id):
        await update.effective_message.reply_text("⛔ فقط ادمین‌های گروه می‌توانند تنظیمات را ببینند.")
        return
    group = _group_or_none(chat.id)
    if group is None:
        return
    welcome = group.get("welcome") or {}
    goodbye = group.get("goodbye") or {}
    text = (
        f"👋 <b>خوش‌آمدگویی</b>: {'✅' if welcome.get('enabled') else '⚪'}\n"
        f"🚪 <b>خداحافظی</b>: {'✅' if goodbye.get('enabled') else '⚪'}\n"
        "تنظیمات دقیق‌تر را از مرکز مدیریت وب تغییر بده."
    )
    await update.effective_message.reply_text(text, parse_mode=ParseMode.HTML)


@safe_handler
async def bot_reports_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Point admins to the web report center."""
    record_bot_stat("commands_processed")
    from .services.admin_auth import role_for

    user = update.effective_user
    if user is None or role_for(user.id) is None:
        await update.effective_message.reply_text("⛔ فقط مدیران به گزارش‌ها دسترسی دارند.")
        return
    await update.effective_message.reply_text(
        "📊 گزارش‌های مدیریت را از مرکز مدیریت وب ببین.",
        reply_markup=InlineKeyboardMarkup([[
            InlineKeyboardButton("📊 باز کردن گزارش‌ها", url=WEBAPP_URL),
        ]]),
    )


def create_application() -> Application:
    if not BOT_TOKEN:
        raise RuntimeError(
            "BOT_TOKEN پیدا نشد. فایل .env را بررسی کن."
        )
    logger.info("[BOT] Creating Telegram application")

    builder = Application.builder().token(BOT_TOKEN).post_init(post_init)
    if BOT_API_BASE_URL:
        builder = builder.base_url(BOT_API_BASE_URL)
    application = builder.build()
    if application.job_queue is not None:
        application.job_queue.run_daily(
            send_daily_reminders,
            time=datetime_time(hour=REMINDER_HOUR, minute=REMINDER_MINUTE, tzinfo=SCHEDULE_TIMEZONE),
            name="daily-report-reminder",
        )
        application.job_queue.run_daily(
            finalize_day,
            time=datetime_time(hour=FINALIZATION_HOUR, minute=FINALIZATION_MINUTE, tzinfo=SCHEDULE_TIMEZONE),
            name="daily-finalization",
        )
        # Group accountability engine: one resilient tick per minute.
        application.job_queue.run_repeating(
            group_engine_tick,
            interval=60,
            first=15,
            name="group-engine",
        )
        application.job_queue.run_once(
            catchup_on_startup,
            when=8,
            name="group-catchup",
        )
    else:
        logger.error("JobQueue unavailable; install python-telegram-bot[job-queue].")

    logger.info("[BOT] Registering handlers")

    # --------------------------------------------------------
    # CONVERSATION HANDLER
    # --------------------------------------------------------

    add_content_conversation = ConversationHandler(
        entry_points=[
            CallbackQueryHandler(
                ask_habit_name,
                pattern=r"^add_habit$",
            ),
            MessageHandler(
                filters.Regex(r"^➕ افزودن عادت$"),
                ask_habit_name,
            ),
            CallbackQueryHandler(
                ask_checklist_item,
                pattern=r"^add_checklist$",
            ),
            CallbackQueryHandler(
                ask_daily_note,
                pattern=r"^daily_note$",
            ),
            MessageHandler(
                filters.Regex(r"^📝 توضیحات روز$"),
                ask_daily_note,
            ),
        ],
        states={
            ADD_HABIT: [
                MessageHandler(
                    TEXT_FILTER,
                    receive_habit_name,
                ),
            ],
            ADD_HABIT_SCHEDULE: [
                CallbackQueryHandler(
                    schedule_type_callback,
                    pattern=r"^sched:(daily|weekdays|times_per_week|times_per_month|interval|cancel)$",
                ),
            ],
            ADD_HABIT_WEEKDAYS: [
                CallbackQueryHandler(
                    weekday_toggle_callback,
                    pattern=r"^wd:(done|\d+)$",
                ),
            ],
            ADD_HABIT_TIMES: [
                MessageHandler(
                    TEXT_FILTER,
                    schedule_count_handler,
                ),
            ],
            ADD_HABIT_INTERVAL: [
                MessageHandler(
                    TEXT_FILTER,
                    schedule_count_handler,
                ),
            ],
            ADD_CHECKLIST: [
                MessageHandler(
                    TEXT_FILTER,
                    receive_checklist_item,
                ),
            ],
            ADD_NOTE: [
                MessageHandler(
                    TEXT_FILTER,
                    receive_daily_note,
                ),
            ],
            ConversationHandler.TIMEOUT: [
                MessageHandler(
                    TEXT_FILTER,
                    conversation_timeout,
                ),
            ],
        },
        fallbacks=[
            CommandHandler(
                "cancel",
                cancel_command,
            ),
            # PTB's CommandHandler requires bot_command entities, which real
            # Telegram clients always attach but bridged/synthetic messages
            # may omit. Accept a bare "/cancel" text as well.
            MessageHandler(
                filters.Regex(r"^/cancel\s*$"),
                cancel_command,
            ),
        ],
        conversation_timeout=600,
        # NOTE: do NOT set per_message=True here. With per_message=True PTB
        # rebuilds the conversation key from the *message id*, and – more
        # importantly – `check_update` returns None for every plain TEXT
        # update (only callback_query updates carry a message context). That
        # made the ADD_HABIT conversation "swallow" the user's habit name:
        # the reply was routed to unknown_text ("از دکمه‌های زیر استفاده کن")
        # instead of receive_habit_name. per_user+per_chat (the defaults)
        # keep one conversation per user/chat and accept normal text input.
        per_message=False,
        name="habitflow_conversation",
        persistent=False,
    )

    application.add_handler(
        add_content_conversation
    )

    # --------------------------------------------------------
    # COMMANDS
    # --------------------------------------------------------

    application.add_handler(
        CommandHandler("start", start)
    )

    application.add_handler(
        CommandHandler("today", today_command)
    )

    application.add_handler(
        CommandHandler("report", report_command)
    )

    application.add_handler(
        CommandHandler("stats", personal_stats_command)
    )

    application.add_handler(
        CommandHandler("join", group_join)
    )

    application.add_handler(
        CommandHandler("leave", group_leave)
    )

    application.add_handler(
        CommandHandler("checkin", checkin_command)
    )

    application.add_handler(
        CommandHandler("leaderboard", leaderboard_command)
    )

    application.add_handler(
        CommandHandler("season", season_command)
    )

    application.add_handler(
        CommandHandler("rules", rules_command)
    )

    application.add_handler(
        CommandHandler("setrules", set_rules_command)
    )

    application.add_handler(
        CommandHandler("group", group_settings_command)
    )

    application.add_handler(
        CommandHandler("cancel", cancel_command)
    )

    # Admin-only web management commands (also exposed via BotCommand scopes).
    application.add_handler(CommandHandler("admin", bot_admin_panel_command))
    application.add_handler(CommandHandler("tag", bot_tag_command))
    application.add_handler(CommandHandler("moderation", bot_moderation_command))
    application.add_handler(CommandHandler("welcome", bot_welcome_command))
    application.add_handler(CommandHandler("reports", bot_reports_command))

    # --------------------------------------------------------
    # GROUP LIFECYCLE
    # --------------------------------------------------------

    application.add_handler(ChatMemberHandler(group_membership_changed, ChatMemberHandler.MY_CHAT_MEMBER))
    application.add_handler(ChatMemberHandler(group_member_changed, ChatMemberHandler.CHAT_MEMBER))
    application.add_handler(MessageHandler(filters.StatusUpdate.LEFT_CHAT_MEMBER, handle_member_leave))
    application.add_handler(MessageHandler(filters.StatusUpdate.NEW_CHAT_MEMBERS, new_members_arrived))
    # Auto-participation presence tracking (known users only) — before the
    # generic fallback so it always sees group chatter first.
    application.add_handler(MessageHandler(
        filters.TEXT & ~filters.COMMAND & (filters.ChatType.GROUP | filters.ChatType.SUPERGROUP),
        group_presence_touch,
    ))

    application.add_handler(
        CommandHandler("cancel", cancel_command)
    )

    # --------------------------------------------------------
    # CALLBACKS
    # --------------------------------------------------------

    application.add_handler(
        CallbackQueryHandler(callback_router)
    )

    # --------------------------------------------------------
    # TEXT FALLBACK
    # --------------------------------------------------------

    application.add_handler(
        MessageHandler(
            TEXT_FILTER & filters.Regex(
                r"^(📅 امروز|📋 چک‌لیست امروز|📊 گزارش امروز|🎖 پروفایل من|👥 ورود به گروه Zentra|🗂 تاریخچه روزها|📨 ثبت نهایی روز)$"
            ),
            reply_keyboard_router,
        )
    )

    application.add_handler(
        MessageHandler(
            TEXT_FILTER,
            unknown_text,
        )
    )

    # --------------------------------------------------------
    # ERRORS
    # --------------------------------------------------------

    application.add_error_handler(
        error_handler
    )

    return application


def main() -> None:
    from .production import main as production_main

    production_main()


if __name__ == "__main__":
    main()