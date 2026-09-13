"""Shared handle to the running Telegram application + event loop.

In production the HTTP API (api.py) and the bot polling loop (main.py) run in
the same OS process but on different threads. To let the API deliver reports,
announcements and similar one-off messages through the *live* bot connection
(without spinning up a second bot instance), the bot thread publishes its
application object + running event loop here, and the API reads it back.
"""
from __future__ import annotations

import threading

_app = None
_loop = None
_lock = threading.Lock()


def set_bot_runtime(app, loop) -> None:
    global _app, _loop
    with _lock:
        _app = app
        _loop = loop


def get_bot_runtime():
    with _lock:
        return _app, _loop


def clear_bot_runtime() -> None:
    set_bot_runtime(None, None)
