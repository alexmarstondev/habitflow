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
from urllib.parse import urlparse

from dotenv import load_dotenv
from telegram import (
    Update,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    WebAppInfo,
)
from telegram.constants import ParseMode
from telegram.error import (
    BadRequest,
    InvalidToken,
    NetworkError,
    TelegramError,
)
from telegram.ext import (
    Application,
    CallbackQueryHandler,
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
LOG_FILE = BASE_DIR / "habitflow.log"
DATA_LOCK = threading.RLock()
LAST_SAVE_AT: Optional[str] = None
LAST_BACKUP_AT: Optional[str] = None
DATA_INTEGRITY = "ok"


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
WEBAPP_URL = os.getenv(
    "WEBAPP_URL",
    "https://habitflow-production-ec72.up.railway.app",
).strip()

ADMIN_ID_RAW = os.getenv("ADMIN_ID", "").strip()
try:
    ADMIN_ID = int(ADMIN_ID_RAW) if ADMIN_ID_RAW else None
except ValueError:
    ADMIN_ID = None

ADMIN_REPORT_CHAT_ID_RAW = os.getenv("ADMIN_REPORT_CHAT_ID", "7151518943").strip()
try:
    ADMIN_REPORT_CHAT_ID = int(ADMIN_REPORT_CHAT_ID_RAW) if ADMIN_REPORT_CHAT_ID_RAW else None
except ValueError:
    ADMIN_REPORT_CHAT_ID = None

REMINDER_HOUR = int(os.getenv("REMINDER_HOUR", "20"))
REMINDER_MINUTE = int(os.getenv("REMINDER_MINUTE", "0"))
FINALIZATION_HOUR = int(os.getenv("FINALIZATION_HOUR", "23"))
FINALIZATION_MINUTE = int(os.getenv("FINALIZATION_MINUTE", "55"))
USER_TIMEZONE = os.getenv("USER_TIMEZONE", "Asia/Tehran")
try:
    SCHEDULE_TIMEZONE = ZoneInfo(USER_TIMEZONE)
except Exception:
    print(f"Invalid USER_TIMEZONE {USER_TIMEZONE!r}; using UTC.")
    SCHEDULE_TIMEZONE = ZoneInfo("UTC")

DEBUG = os.getenv("DEBUG", "false").lower() == "true"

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

logger = logging.getLogger("HabitFlow")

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

# حداکثر طول اسم عادت
MAX_HABIT_NAME_LENGTH = 25

TEXT_FILTER = (
    filters.TEXT
    & ~filters.COMMAND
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


def save_data(data_to_save: dict) -> None:
    """
    ذخیره امن‌تر با فایل موقت.
    """

    global LAST_BACKUP_AT, LAST_SAVE_AT, DATA_INTEGRITY

    if not isinstance(data_to_save, dict) or not isinstance(data_to_save.get("users"), dict):
        DATA_INTEGRITY = "error"
        raise ValueError("Refusing to save data with an invalid root/users structure.")

    temp_file = DATA_FILE.with_suffix(".tmp")

    with DATA_LOCK:
        try:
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

        except Exception:
            DATA_INTEGRITY = "error"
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

    if not isinstance(raw["users"], dict):
        raw["users"] = {}
    if not isinstance(raw["admin_reports"], dict):
        raw["admin_reports"] = {}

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
data = normalize_data(load_data())
if not data_file_was_present:
    save_data(data)
else:
    DATA_INITIALIZED_MARKER.touch(exist_ok=True)


def ensure_store_metadata() -> dict[str, str]:
    if DATA_METADATA_FILE.exists():
        try:
            with open(DATA_METADATA_FILE, "r", encoding="utf-8") as file:
                metadata = json.load(file)
            if not isinstance(metadata, dict) or not isinstance(metadata.get("store_id"), str):
                raise RuntimeError(f"Invalid store metadata: {DATA_METADATA_FILE}")
            return metadata
        except (OSError, json.JSONDecodeError) as error:
            raise RuntimeError(f"Could not read store metadata: {DATA_METADATA_FILE}") from error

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


store_metadata = ensure_store_metadata()


def persistence_status() -> dict[str, Any]:
    try:
        file_exists = DATA_FILE.exists()
        file_size = DATA_FILE.stat().st_size if file_exists else 0
    except OSError:
        file_exists = False
        file_size = 0
    users = data.get("users", {})
    last_save = store_metadata.get("last_successful_save") or LAST_SAVE_AT
    last_backup = store_metadata.get("last_backup") or LAST_BACKUP_AT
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
    key = user_key(user_id)

    if key not in data["users"]:
        data["users"][key] = {
            "habits": [],
            "days": {},
            "created_at": datetime.now().isoformat(),
            "display_name": "",
            "streaks": {},
        }
        save_data(data)

    return data["users"][key]


def today_key() -> str:
    return datetime.now(SCHEDULE_TIMEZONE).date().isoformat()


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
# HABIT LOGIC
# ============================================================

@synchronized
def add_habit(user_id: int, name: str) -> dict:
    user = get_user(user_id)

    habit = {
        "id": make_id("habit"),
        "name": name.strip(),
        "active": True,
        "created_at": datetime.now().isoformat(),
    }

    user["habits"].append(habit)
    today = get_today(user_id)
    today.setdefault("habit_snapshot", []).append({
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
    """

    habit = find_habit(user_id, habit_id)

    if habit is None:
        return False

    habit["active"] = False
    habit["deleted_at"] = datetime.now().isoformat()
    save_data(data)

    return True


# ============================================================
# CHECKLIST LOGIC
# ============================================================

@synchronized
def add_daily_checklist_item(
    user_id: int,
    text: str,
) -> dict:

    today = get_today(user_id)

    item = {
        "id": make_id("check"),
        "text": text.strip(),
        "done": False,
    }

    today["checklist"].append(item)
    save_data(data)

    return item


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

    lines.append("📊 <b>گزارش روزانه HabitFlow</b>")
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


def users_with_activity(day_key: str) -> list[tuple[int, dict, dict]]:
    result = []
    for user_id, user in data.get("users", {}).items():
        day = user.get("days", {}).get(day_key)
        if not isinstance(day, dict) and any(
            habit.get("active", True) for habit in user.get("habits", [])
        ):
            day = get_day(int(user_id), day_key)
        if not isinstance(day, dict):
            continue
        stats = get_day_statistics(int(user_id), day_key)
        if stats["total_items"] or day.get("submitted"):
            result.append((int(user_id), user, day))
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
        "📊 <b>گزارش نهایی HabitFlow</b>",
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
            name = user.get("display_name") or f"کاربر {user_id}"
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
        if not mark_reminder_sent(user_id, day_key):
            continue
        await context.bot.send_message(
            chat_id=user_id,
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
    if ADMIN_REPORT_CHAT_ID is not None:
        await context.bot.send_message(
            chat_id=ADMIN_REPORT_CHAT_ID,
            text=report,
            parse_mode=ParseMode.HTML,
        )


# ============================================================
# KEYBOARDS
# ============================================================

def main_menu_keyboard() -> InlineKeyboardMarkup:

    keyboard = [
        [
            InlineKeyboardButton(
                "📅 امروز",
                callback_data="today",
            ),
            InlineKeyboardButton(
                "➕ افزودن عادت",
                callback_data="add_habit",
            ),
        ],
        [
            InlineKeyboardButton(
                "📋 چک‌لیست امروز",
                callback_data="show_checklist",
            ),
            InlineKeyboardButton(
                "📝 توضیحات روز",
                callback_data="daily_note",
            ),
        ],
        [
            InlineKeyboardButton(
                "📊 گزارش امروز",
                callback_data="daily_report",
            ),
        ],
        [
            InlineKeyboardButton(
                "🗂 تاریخچه روزها",
                callback_data=f"history:{(date.fromisoformat(today_key()) - timedelta(days=1)).isoformat()}",
            ),
        ],
        [
            InlineKeyboardButton(
                "📨 ثبت نهایی روز",
                callback_data="submit_report",
            ),
        ],
    ]

    if WEBAPP_URL:
        keyboard.insert(0, [InlineKeyboardButton(
            "📊 باز کردن HabitFlow",
            web_app=WebAppInfo(url=WEBAPP_URL),
        )])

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
            await query.answer()
        except TelegramError:
            pass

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
        f"🌱 <b>HabitFlow — امروز</b>\n\n"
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
# SAFE HANDLER DECORATOR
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

    get_user(user.id)

    text = (
        f"🌱 <b>سلام {user.first_name}!</b>\n\n"
        "به HabitFlow خوش اومدی.\n\n"
        "اینجا می‌تونی:\n"
        "🔁 عادت‌های دائمی بسازی\n"
        "📋 برای هر روز چک‌لیست جدا داشته باشی\n"
        "📝 توضیحات روز ثبت کنی\n"
        "📊 گزارش کامل بگیری\n"
        "📨 گزارش نهایی روزت رو ثبت کنی\n\n"
        "از دکمه‌های زیر شروع کن 👇"
    )

    await update.effective_message.reply_text(
        text,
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

    habit = add_habit(
        user.id,
        name,
    )

    await update.effective_message.reply_text(
        f"✅ عادت «{habit['name']}» اضافه شد.",
    )

    await show_today(update, context)

    return ConversationHandler.END


# ============================================================
# CONVERSATION: ADD CHECKLIST
# ============================================================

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

@safe_handler
async def toggle_habit_callback(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:

    query = update.callback_query
    user = update.effective_user

    if query is None or user is None:
        return

    await query.answer()

    try:
        habit_id = str(
            query.data.split(":", 1)[1]
        )
    except (IndexError, AttributeError):
        return

    habit = find_habit(
        user.id,
        habit_id,
    )

    if habit is None:
        await query.answer(
            "این عادت پیدا نشد.",
            show_alert=True,
        )
        return

    new_status = toggle_habit(
        user.id,
        habit_id,
    )

    if new_status:
        message = (
            f"🔥 «{habit['name']}» انجام شد!"
        )
    else:
        message = (
            f"↩️ تیک «{habit['name']}» برداشته شد."
        )

    try:
        await query.answer(message)
    except TelegramError:
        pass

    await show_today(update, context)


# ============================================================
# CALLBACK: DELETE HABIT
# ============================================================


@safe_handler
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
        await query.answer(
            "شناسه عادت نامعتبر است.",
            show_alert=True,
        )
        return

    habit = find_habit(
        user.id,
        habit_id,
    )

    if habit is None:
        await query.answer(
            "عادت پیدا نشد.",
            show_alert=True,
        )
        return

    habit_name = habit["name"]

    success = delete_habit(
        user.id,
        habit_id,
    )

    if not success:
        await query.answer(
            "حذف عادت ناموفق بود.",
            show_alert=True,
        )
        return

    await query.answer(
        f"🗑 «{habit_name}» حذف شد."
    )

    # همیشه کیبورد را بعد از حذف از نو بساز
    habits = get_active_habits(user.id)
    stats = get_day_statistics(user.id)

    text = (
        f"🌱 <b>HabitFlow — امروز</b>\n\n"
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

    await query.edit_message_text(
        text=text,
        reply_markup=habits_keyboard(user.id),
        parse_mode=ParseMode.HTML,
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

    await query.answer()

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
        await query.answer(
            "این مورد پیدا نشد.",
            show_alert=True,
        )
        return

    await show_checklist(update, context)


# ============================================================
# CALLBACK: SUBMIT REPORT
# ============================================================

@safe_handler
async def submit_report(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:

    query = update.callback_query
    user = update.effective_user

    if query is None or user is None:
        return

    await query.answer()

    today = get_today(user.id)

    report = build_daily_report(
        user.id,
        user.full_name,
    )

    today["submitted"] = True
    today["submitted_at"] = datetime.now().isoformat()
    today["report"] = report

    save_data(data)

    # --------------------------------------------------------
    # SEND TO ADMIN
    # --------------------------------------------------------

    if ADMIN_REPORT_CHAT_ID is not None:

        try:
            await context.bot.send_message(
                chat_id=ADMIN_REPORT_CHAT_ID,
                text=(
                    "📨 <b>گزارش جدید HabitFlow</b>\n\n"
                    + report
                ),
                parse_mode=ParseMode.HTML,
            )

            await query.answer(
                "📨 گزارش برای ادمین ارسال و ثبت شد."
            )

        except TelegramError:
            logger.exception(
                "Could not send report to admin."
            )

            await query.answer(
                "⚠️ گزارش ذخیره شد، اما ارسال برای ادمین ناموفق بود.",
                show_alert=True,
            )

    else:

        await query.answer(
            "📌 گزارش با موفقیت ثبت شد."
        )

    await show_daily_report(update, context)


# ============================================================
# CALLBACK ROUTER
# ============================================================

@safe_handler
async def callback_router(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:

    query = update.callback_query

    if query is None:
        return

    data_value = query.data or ""

    if data_value == "today":

        await show_today(update, context)

    elif data_value == "show_checklist":

        await show_checklist(update, context)

    elif data_value == "daily_report":

        await show_daily_report(update, context)

    elif data_value == "submit_report":

        await submit_report(update, context)

    elif data_value == "main_menu":

        await safe_edit_or_reply(
            update,
            "🏠 <b>منوی اصلی HabitFlow</b>\n\n"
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
        await show_historical_day(update, context, data_value.split(":", 1)[1])

    else:

        try:
            await query.answer()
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
async def unknown_text(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
) -> None:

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

        logger.info(
            "HabitFlow is ready."
        )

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

def create_application() -> Application:
    if not BOT_TOKEN:
        raise RuntimeError(
            "BOT_TOKEN پیدا نشد. فایل .env را بررسی کن."
        )
    logger.info("[BOT] Creating Telegram application")

    application = (
        Application.builder()
        .token(BOT_TOKEN)
        .post_init(post_init)
        .build()
    )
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
            CallbackQueryHandler(
                ask_checklist_item,
                pattern=r"^add_checklist$",
            ),
            CallbackQueryHandler(
                ask_daily_note,
                pattern=r"^daily_note$",
            ),
        ],
        states={
            ADD_HABIT: [
                MessageHandler(
                    TEXT_FILTER,
                    receive_habit_name,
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
                    filters.ALL,
                    conversation_timeout,
                ),
            ],
        },
        fallbacks=[
            CommandHandler(
                "cancel",
                cancel_command,
            ),
        ],
        conversation_timeout=600,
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