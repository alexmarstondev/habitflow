"""XP economy: idempotent awards/penalties with a full event history.

Every mutation appends an event ``{id, amount, reason, at, context_key?}`` and
updates fast aggregates (``xp_total``, ``xp_by_date``). When a ``context_key``
is supplied the award is deduplicated — retries, duplicate Telegram updates or
scheduler restarts can never double-credit a user.
"""
from __future__ import annotations

import uuid
from datetime import date as date_cls, datetime
from typing import Any

from . import rules


class UserXPAccessor:
    """Thin adapter over the raw user dict so domain logic stays I/O free.

    The caller supplies the user mapping plus callables for persistence and
    duplicate detection scope. ``now`` and ``today`` are injectable for tests.
    """

    def __init__(
        self,
        user: dict[str, Any],
        save: Any = None,
        now: Any = None,
        today: Any = None,
    ) -> None:
        self.user = user
        self._save = save
        self._now = now or (lambda: datetime.now())
        self._today = today or (lambda: date_cls.today().isoformat())

    # -- structure -----------------------------------------------------
    def _ensure(self) -> None:
        self.user.setdefault("xp_total", 0)
        self.user.setdefault("xp_events", [])
        self.user.setdefault("xp_by_date", {})
        self.user.setdefault("xp_keys", [])
        self.user.setdefault("stats", {})

    def _keys(self) -> set[str]:
        return set(self.user.get("xp_keys", []))

    # -- public API ----------------------------------------------------
    def has_context(self, context_key: str) -> bool:
        return context_key in self._keys()

    def total(self) -> int:
        return int(self.user.get("xp_total", 0))

    def gained_on(self, day_key: str) -> int:
        return int(self.user.get("xp_by_date", {}).get(day_key, 0))

    def award(
        self,
        amount: int,
        reason: str,
        context_key: str | None = None,
        chat_id: str | None = None,
    ) -> tuple[bool, int]:
        """Apply an XP delta. Returns (applied?, new_total)."""
        if amount == 0:
            return False, self.total()
        self._ensure()
        keys = self._keys()
        if context_key:
            if context_key in keys:
                return False, self.total()
            stored_keys = list(self.user.get("xp_keys", []))
            stored_keys.append(context_key)
            max_keys = rules.MAX_XP_EVENTS_KEPT * 10
            if len(stored_keys) > max_keys:
                del stored_keys[: len(stored_keys) - max_keys]
            self.user["xp_keys"] = stored_keys

        # The event's day prefix must be the same schedule day the aggregate
        # files it under. Between midnight and DAY_BOUNDARY_HOUR the calendar
        # date is ahead of ``_today()``, and xp_by_date plus the event log would
        # disagree for those two hours (leaderboard windows read xp_by_date).
        today_key = self._today()
        stamp = self._now()
        if stamp.date().isoformat() != today_key:
            try:
                stamp = datetime.combine(date_cls.fromisoformat(today_key), stamp.time())
            except ValueError:
                pass  # a caller's placeholder bucket key must never break an award

        event = {
            "id": uuid.uuid4().hex[:12],
            "amount": int(amount),
            "reason": reason,
            "at": stamp.isoformat(),
        }
        if context_key:
            event["context_key"] = context_key
        if chat_id is not None:
            event["chat_id"] = str(chat_id)

        events: list[dict[str, Any]] = self.user.get("xp_events", [])
        events.append(event)
        if len(events) > rules.MAX_XP_EVENTS_KEPT:
            del events[: len(events) - rules.MAX_XP_EVENTS_KEPT]

        self.user["xp_total"] = int(self.user.get("xp_total", 0)) + int(amount)
        by_date: dict[str, int] = self.user.setdefault("xp_by_date", {})
        # ``_today`` is injectable and must return an ISO date string.
        by_date[today_key] = int(by_date.get(today_key, 0)) + int(amount)

        stats: dict[str, Any] = self.user.setdefault("stats", {})
        if amount > 0:
            stats["xp_earned_total"] = int(stats.get("xp_earned_total", 0)) + amount
        else:
            stats["xp_lost_total"] = int(stats.get("xp_lost_total", 0)) - amount

        if self._save is not None:
            self._save()
        return True, int(self.user["xp_total"])

    def history(self, limit: int = 20) -> list[dict[str, Any]]:
        return list(reversed(self.user.get("xp_events", [])))[:limit]

    def audit(self) -> dict[str, Any]:
        """Reconcile the displayed total against the retained event log.

        ``total()`` reports the fast aggregate ``xp_total``, which accumulates
        forever, while ``xp_events`` is capped at ``rules.MAX_XP_EVENTS_KEPT``
        and the oldest entries are dropped once that cap is reached. Past the cap
        the sum of what remains can no longer rebuild the displayed total, so the
        auditability rule behind section 9.8 stops holding - and nothing in the
        product would say so.

        This reports the gap instead of hiding it. It is deliberately read-only:
        an unexplained number has to be diagnosed before anything is corrected,
        so this never writes XP.
        """
        events = list(self.user.get("xp_events", []))
        event_sum = sum(int(event.get("amount", 0)) for event in events)
        total = int(self.user.get("xp_total", 0))
        at_cap = len(events) >= rules.MAX_XP_EVENTS_KEPT
        return {
            "total": total,
            "event_sum": event_sum,
            "drift": total - event_sum,
            "retained": len(events),
            "cap": rules.MAX_XP_EVENTS_KEPT,
            "truncated": at_cap,
            "reconcilable": total == event_sum,
        }


def ensure_user_economy(user: dict[str, Any]) -> None:
    """Idempotently add economy fields to a user dict (used by migrations)."""
    UserXPAccessor(user)._ensure()  # noqa: SLF001
