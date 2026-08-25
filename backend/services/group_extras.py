"""Group welcome / auto-delete / rules / anti-spam helpers.

Pure, store-driven logic so every behaviour is unit-testable without Telegram.
Bot-side wiring lives in backend/main.py.
"""
from __future__ import annotations

import html
from collections import defaultdict, deque
from datetime import datetime, timedelta
from typing import Any, Callable

BOT_URL = "https://t.me/Streak_counteralbot"
DEFAULT_DELETE_AFTER_SECONDS = 600
MAX_DELETE_ATTEMPTS = 5

DEFAULT_RULES = (
    "📜 <b>قوانین Ascend</b>\n\n"
    "۱. با احترام با بقیه صحبت کن.\n"
    "۲. اسپم، تبلیغات و پیام‌های تکراری ممنوع است.\n"
    "۳. توهین، آزار و ایجاد مزاحمت ممنوع است.\n"
    "۴. بحث‌ها تا حد ممکن در راستای پیشرفت فردی و فضای سالم گروه باشد.\n"
    "۵. به حریم خصوصی دیگران احترام بگذار."
)

# Flood guard: clearly abnormal chatter only.
FLOOD_WINDOW_SECONDS = 10.0
FLOOD_MAX_MESSAGES = 8


# ---------------------------------------------------------------------------
# group settings shape
# ---------------------------------------------------------------------------

def ensure_group_extras(group: dict[str, Any]) -> None:
    """Backfill welcome/rules/spam settings. Idempotent, additive only."""
    welcome = group.get("welcome")
    if not isinstance(welcome, dict):
        group["welcome"] = {
            "enabled": True,
            "auto_delete": True,
            "delete_after_seconds": DEFAULT_DELETE_AFTER_SECONDS,
        }
    else:
        welcome.setdefault("enabled", True)
        welcome.setdefault("auto_delete", True)
        welcome.setdefault("delete_after_seconds", DEFAULT_DELETE_AFTER_SECONDS)

    if not isinstance(group.get("rules"), str) or not group.get("rules"):
        group["rules"] = DEFAULT_RULES

    spam = group.get("spam")
    if not isinstance(spam, dict):
        group["spam"] = {"enabled": True}
    else:
        spam.setdefault("enabled", True)


def should_welcome(group: dict[str, Any]) -> bool:
    welcome = group.get("welcome") or {}
    return bool(welcome.get("enabled", True))


def welcome_text(first_name: str | None) -> str:
    """Persian welcome with HTML-escaped name (omitted when unavailable)."""
    greeting = "👋 به Ascend خوش اومدی!"
    if first_name:
        safe = html.escape(str(first_name)[:64])
        greeting = f"👋 به Ascend خوش اومدی، <b>{safe}</b>!"
    return "\n".join([
        greeting,
        "",
        "اینجا قراره با هم برای بهتر شدن، ساختن عادت‌های خوب و پیشرفت روزانه تلاش کنیم. 🚀",
        "",
        f"برای ثبت پیشرفت و استفاده از امکانات گروه، اول وارد ربات شو و حسابت رو فعال کن:",
        f'🤖 <a href="{BOT_URL}">@Streak_counteralbot</a>',
        "",
        "بعد از فعال‌سازی، فعالیتت در گروه می‌تونه وارد سیستم پیشرفت HabitFlow بشه. 🔥",
    ])


# ---------------------------------------------------------------------------
# pending deletions (restart-safe queue)
# ---------------------------------------------------------------------------

def record_pending_deletion(data: dict[str, Any], chat_id: int | str,
                            message_id: int, delete_at_iso: str) -> bool:
    """Queue a message for later deletion. Deduped by (chat,message)."""
    pending: list[dict[str, Any]] = data.setdefault("pending_deletions", [])
    key = f"{chat_id}:{message_id}"
    if any(f"{r.get('chat_id')}:{r.get('message_id')}" == key for r in pending):
        return False
    pending.append({
        "chat_id": str(chat_id),
        "message_id": int(message_id),
        "delete_at": delete_at_iso,
        "attempts": 0,
    })
    return True


async def process_due_deletions(data: dict[str, Any], now: datetime,
                                deleter: Callable[[Any, int], Any]) -> dict[str, int]:
    """Delete every queued message whose time has come.

    ``deleter(chat_id, message_id)`` must be an awaitable performing the
    Telegram call. Outcomes:
      - success or already-gone  → record removed
      - transient error          → attempts += 1, retried next pass until cap
    """
    pending: list[dict[str, Any]] = data.setdefault("pending_deletions", [])
    remaining: list[dict[str, Any]] = []
    result = {"deleted": 0, "dropped": 0, "kept": 0}

    for record in pending:
        due_at = _parse_iso(record.get("delete_at"))
        if due_at is None or due_at > now:
            remaining.append(record)
            continue
        if int(record.get("attempts", 0)) >= MAX_DELETE_ATTEMPTS:
            result["dropped"] += 1
            continue
        try:
            await deleter(record.get("chat_id"), int(record.get("message_id", 0)))
            result["deleted"] += 1
        except Exception as error:
            if is_already_gone_error(error):
                result["dropped"] += 1
            else:
                logger.warning("Deferred deletion failed (%s)", type(error).__name__)
                record["attempts"] = int(record.get("attempts", 0)) + 1
                record["last_error"] = type(error).__name__
                if record["attempts"] >= MAX_DELETE_ATTEMPTS:
                    result["dropped"] += 1
                else:
                    remaining.append(record)
                    result["kept"] += 1
        else:
            continue

    data["pending_deletions"] = remaining
    return result


class _AlreadyGone(Exception):
    """Raised by adapters when Telegram reports the message no longer exists."""


def is_already_gone_error(error: BaseException) -> bool:
    text = str(error).lower()
    markers = ("message to delete not found", "message_id_invalid",
               "message cannot be deleted", "chat not found")
    return any(m in text for m in markers)


import logging

logger = logging.getLogger("HabitFlow.group_extras")


def _parse_iso(value: Any) -> datetime | None:
    try:
        parsed = datetime.fromisoformat(str(value))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=datetime.now().astimezone().tzinfo)
        return parsed
    except (TypeError, ValueError):
        return None


# ---------------------------------------------------------------------------
# anti-spam (conservative sliding window)
# ---------------------------------------------------------------------------

class FloodGuard:
    """Sliding-window detector. Only flags clearly abnormal flooding."""

    def __init__(self, window_seconds: float = FLOOD_WINDOW_SECONDS,
                 max_messages: int = FLOOD_MAX_MESSAGES, clock: Callable[[], float] | None = None) -> None:
        self._window = window_seconds
        self._max = max_messages
        self._clock = clock or datetime.now().timestamp
        self._history: dict[tuple[int, int], deque] = defaultdict(lambda: deque(maxlen=64))

    def register(self, chat_id: int | str, user_id: int | str) -> bool:
        """Record a message. Returns True when this message crosses the flood line."""
        key = (str(chat_id), str(user_id))
        now = self._clock()
        history = self._history[key]
        history.append(now)
        while history and now - history[0] > self._window:
            history.popleft()
        return len(history) > self._max


def spam_enabled(group: dict[str, Any]) -> bool:
    spam = group.get("spam") or {}
    return bool(spam.get("enabled", True))
