"""Shared pytest fixtures.

Sets an isolated data directory BEFORE any backend import so tests never
touch the repository's real data files, then imports the backend package.
"""
from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

import pytest

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

_TMP = tempfile.mkdtemp(prefix="habitflow-tests-")
os.environ["HABITFLOW_DATA_DIR"] = os.path.join(_TMP, "data")
os.environ["BOT_TOKEN"] = ""
os.environ.setdefault("USER_TIMEZONE", "Asia/Tehran")


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    """Clear in-memory auth rate-limiting between tests.

    The limiter is keyed per (bucket, client IP) and uses real wall-clock
    time, so the entire test session would otherwise share a single 300s
    window and exhaust the 10-event cap. Resetting between tests keeps the
    suite deterministic without touching production behaviour.
    """
    yield
    from backend.services.accounts import auth_limiter

    auth_limiter._events.clear()


@pytest.fixture()
def sample_user() -> dict:
    return {
        "display_name": "Tester",
        "habits": [
            {"id": "h1", "name": "Read", "active": True, "created_at": "2026-01-01T00:00:00"},
            {"id": "h2", "name": "Run", "active": True, "created_at": "2026-01-01T00:00:00"},
        ],
        "days": {
            "2026-03-01": {
                "completed_habits": ["h1"],
                "completed_at": {},
                "habit_snapshot": [{"id": "h1", "name": "Read"}, {"id": "h2", "name": "Run"}],
                "checklist": [],
                "note": "",
                "submitted": True,
                "submitted_at": None,
                "report": None,
            },
            "2026-03-02": {
                "completed_habits": ["h1", "h2"],
                "completed_at": {},
                "habit_snapshot": [{"id": "h1", "name": "Read"}, {"id": "h2", "name": "Run"}],
                "checklist": [],
                "note": "",
                "submitted": True,
                "submitted_at": None,
                "report": None,
            },
        },
        "streaks": {},
    }


@pytest.fixture()
def fresh_group() -> dict:
    from backend.services.groups import DEFAULT_DEADLINE, DEFAULT_TIMEZONE

    return {
        "id": "-100123",
        "title": "Test Arena",
        "type": "supergroup",
        "timezone": DEFAULT_TIMEZONE,
        "deadline": DEFAULT_DEADLINE,
        "reminder_minutes_before": [60],
        "created_by": 1,
        "created_at": "2026-03-01T00:00:00",
        "active": True,
        "members": {},
        "days": {},
        "settings": {},
    }
