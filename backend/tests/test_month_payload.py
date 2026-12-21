"""month_payload's per-habit day maps are keyed by ISO date.

D1 (audit probe 3): the keys used to be Jalali day-of-month strings ("1"…"31"),
so the habit strip — which indexes cells by date — never matched a completion
and rendered all 30 cells flat grey. Every other day map in the store is
keyed by ISO date; this pins that contract on the payload that feeds the strip.
"""
from __future__ import annotations

import jdatetime

from backend import main as habitflow
from backend.api import month_payload


def test_habit_days_are_keyed_by_iso_date_not_day_of_month():
    user = habitflow.get_user(991)
    user["habits"] = [
        {"id": "h1", "name": "Read", "active": True, "created_at": "2026-01-01T00:00:00"},
    ]
    done_iso = jdatetime.date(1405, 9, 15).togregorian().isoformat()
    user["days"] = {done_iso: {"completed_habits": ["h1"]}}

    payload = month_payload(991, 1405, 9)
    habit = next(h for h in payload["habits"] if h["id"] == "h1")

    # The completed day resolves by its ISO key…
    assert habit["days"][done_iso] is True
    # …every key is an ISO date of the month, never a day-of-month number…
    assert all(len(key) == 10 and key[4] == "-" and key[7] == "-" for key in habit["days"])
    assert "15" not in habit["days"]
    # …and a day without a completion is an explicit false, not missing.
    other = next(key for key in habit["days"] if key != done_iso)
    assert habit["days"][other] is False
