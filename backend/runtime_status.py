from __future__ import annotations

from threading import Lock
from typing import Any, Optional

_lock = Lock()
_bot_started = False
_bot_last_error: Optional[str] = None
_bot_stopped = False


def set_bot_started(value: bool) -> None:
    global _bot_started
    with _lock:
        _bot_started = value


def safe_error_summary(error: BaseException, secret: str = "") -> str:
    summary = f"{type(error).__name__}: {str(error)[:500]}"
    return summary.replace(secret, "[REDACTED]") if secret else summary


def set_bot_error(error: BaseException, secret: str = "") -> None:
    global _bot_last_error, _bot_started
    summary = safe_error_summary(error, secret)
    with _lock:
        _bot_started = False
        _bot_last_error = summary


def set_bot_stopped(value: bool) -> None:
    global _bot_stopped
    with _lock:
        _bot_stopped = value


def snapshot(bot_configured: bool) -> dict[str, Any]:
    with _lock:
        return {
            "status": "ok",
            "http": "running",
            "bot_configured": bot_configured,
            "bot_started": _bot_started,
            "bot_last_error": _bot_last_error,
            "bot_stopped": _bot_stopped,
        }
