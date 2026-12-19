"""One-tap kudos between friends.

A kudos is an encouragement attached to the recipient's real check-in streak
and delivered through the existing in-app notification centre — there is no
second inbox or read model. This module keeps only today's send log so the
same sender cannot cheer the same friend twice in one day (and so the log
stays O(today's sends) instead of growing forever).
"""
from __future__ import annotations

from typing import Any


def _rows(data: dict[str, Any]) -> list[dict[str, Any]]:
    rows = data.get("kudos")
    if not isinstance(rows, list):
        rows = []
        data["kudos"] = rows
    return rows


def sent_today(data: dict[str, Any], uid: Any, today: str) -> set[str]:
    """The uids this account already cheered today."""
    me = str(uid)
    return {
        str(row.get("to"))
        for row in _rows(data)
        if isinstance(row, dict) and str(row.get("day")) == today and str(row.get("from")) == me
    }


def record(data: dict[str, Any], from_uid: Any, to_uid: Any, *, today: str) -> str:
    """Log one kudos send. Returns sent | already.

    Rows from other days are dropped first: they no longer affect the daily
    limit, and the notifications themselves are the durable record.
    """
    sender, target = str(from_uid), str(to_uid)
    rows = _rows(data)
    rows[:] = [
        row for row in rows
        if isinstance(row, dict) and str(row.get("day")) == today
    ]
    if any(str(row.get("from")) == sender and str(row.get("to")) == target for row in rows):
        return "already"
    rows.append({"from": sender, "to": target, "day": today})
    return "sent"
