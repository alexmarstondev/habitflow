"""Spaces v1 — per-group, text-only focus rooms with live presence.

Decision + scope: docs/SPACES_RESEARCH.md ("Decision"). One room per existing
group (keyed by the Telegram ``chat_id``); rooms add no identity, discovery or
role surface of their own — authorization and names stay in the groups
service / API layer, which calls into this registry.

Live state is deliberately **ephemeral, in-memory, single-process**: a process
restart reopens every room empty (rooms are "a timer with company", not a
chat archive). Room *definitions* are the groups themselves, already persisted
to ``/data``. Multi-process scaling would need a broadcast layer; v1 runs one
service instance (see Finding 4 of the research doc).

Transport-agnostic: the REST snapshot/heartbeat endpoints and the WebSocket
loop both call the same methods, so a client cut off from the WebSocket still
converges on the 60s-style poll fallback.
"""
from __future__ import annotations

import itertools
from datetime import datetime, timezone
from typing import Any, Callable

from .group_extras import FloodGuard

PRESENCE_TTL_SECONDS = 55.0
TIMER_LENGTHS_MINUTES: tuple[int, ...] = (25, 50)
CHAT_KEEP = 50
CHAT_MAX_LEN = 280


class SpaceError(Exception):
    """Domain refusal carrying an HTTP-ish status code and Persian detail."""

    def __init__(self, code: int, detail: str) -> None:
        super().__init__(detail)
        self.code = code
        self.detail = detail


def _epoch_ms() -> int:
    return int(datetime.now(timezone.utc).timestamp() * 1000)


class SpaceService:
    def __init__(self, clock: Callable[[], int] | None = None) -> None:
        self._clock = clock or _epoch_ms
        self._rooms: dict[str, dict[str, Any]] = {}
        self._ids = itertools.count(1)
        # Reuse the Telegram-side flood-guard detector: same "clearly abnormal
        # chatter only" threshold, keyed per (room, user).
        self.flood = FloodGuard()

    # -- internal ---------------------------------------------------------

    def _room(self, chat_id: str) -> dict[str, Any]:
        key = str(chat_id)
        room = self._rooms.get(key)
        if room is None:
            room = {
                "chat_id": key,
                "presence": {},   # uid -> {name, since, last_seen, ws}
                "timer": None,    # {length_min, started_at, ends_at, started_by, started_by_name}
                "messages": [],   # chronological, capped at CHAT_KEEP
                "version": 0,
            }
            self._rooms[key] = room
        return room

    def _bump(self, room: dict[str, Any]) -> None:
        room["version"] += 1

    def _prune(self, room: dict[str, Any], now: int) -> None:
        ttl_ms = int(PRESENCE_TTL_SECONDS * 1000)
        changed = False
        for uid in list(room["presence"]):
            entry = room["presence"][uid]
            if not entry.get("ws") and now - int(entry.get("last_seen", 0)) > ttl_ms:
                room["presence"].pop(uid, None)
                changed = True
        timer = room.get("timer")
        if timer is not None and now >= int(timer.get("ends_at", 0)):
            room["timer"] = None
            changed = True
        if changed:
            self._bump(room)

    # -- actions ----------------------------------------------------------

    def touch(self, chat_id: str, user_id: str, name: str, ws: bool = False) -> None:
        """Join (first touch) or heartbeat an existing presence entry."""
        room = self._room(chat_id)
        now = self._clock()
        self._prune(room, now)
        uid = str(user_id)
        entry = room["presence"].get(uid)
        if entry is None:
            room["presence"][uid] = {
                "name": name, "since": now, "last_seen": now, "ws": bool(ws),
            }
            self._bump(room)
            return
        entry["name"] = name or entry.get("name", "")
        entry["last_seen"] = now
        entry["ws"] = bool(entry.get("ws")) or bool(ws)

    def release_ws(self, chat_id: str, user_id: str) -> None:
        """A socket closed: drop the entry unless a REST heartbeat is fresh."""
        room = self._rooms.get(str(chat_id))
        if room is None:
            return
        uid = str(user_id)
        entry = room["presence"].get(uid)
        if entry is None:
            return
        entry["ws"] = False
        # Explicit leave is immediate; a dropped socket is dropped too (the
        # client re-joins on reconnect). Keeping ghost presence longer than a
        # dropped connection would just lie about who is in the room.
        room["presence"].pop(uid, None)
        self._bump(room)

    def leave(self, chat_id: str, user_id: str) -> None:
        room = self._rooms.get(str(chat_id))
        if room is None:
            return
        if room["presence"].pop(str(user_id), None) is not None:
            self._bump(room)

    def start_timer(self, chat_id: str, user_id: str, name: str, length_min: int) -> None:
        if length_min not in TIMER_LENGTHS_MINUTES:
            raise SpaceError(422, "مدت جلسه باید ۲۵ یا ۵۰ دقیقه باشد.")
        room = self._room(chat_id)
        now = self._clock()
        self._prune(room, now)
        if room["timer"] is not None:
            raise SpaceError(409, "تایمر اتاق همین حالا در حال اجراست.")
        self.touch(chat_id, user_id, name)
        room["timer"] = {
            "length_min": length_min,
            "started_at": now,
            "ends_at": now + length_min * 60 * 1000,
            "started_by": str(user_id),
            "started_by_name": name,
        }
        self._bump(room)

    def stop_timer(self, chat_id: str) -> None:
        room = self._rooms.get(str(chat_id))
        if room is None or room["timer"] is None:
            return
        room["timer"] = None
        self._bump(room)

    def add_message(self, chat_id: str, user_id: str, name: str, text: str) -> dict[str, Any]:
        cleaned = " ".join(str(text or "").split()).strip()
        if not cleaned:
            raise SpaceError(422, "متن پیام خالی است.")
        if len(cleaned) > CHAT_MAX_LEN:
            raise SpaceError(422, "پیام خیلی طولانی است.")
        room = self._room(chat_id)
        now = self._clock()
        self._prune(room, now)
        if self.flood.register(str(chat_id), str(user_id)):
            raise SpaceError(429, "کمی آرام‌تر؛ پیام‌ها پشت سر هم زیاد شد.")
        self.touch(chat_id, user_id, name)
        message = {
            "id": f"m{next(self._ids)}",
            "user_id": str(user_id),
            "name": name,
            "text": cleaned,
            "at": now,
        }
        room["messages"].append(message)
        if len(room["messages"]) > CHAT_KEEP:
            room["messages"] = room["messages"][-CHAT_KEEP:]
        self._bump(room)
        return message

    # -- read model -------------------------------------------------------

    def snapshot(self, chat_id: str, viewer_id: str, title: str = "") -> dict[str, Any]:
        room = self._room(chat_id)
        now = self._clock()
        self._prune(room, now)
        timer = room["timer"]
        viewer = str(viewer_id)
        focusing = timer is not None
        presence = [
            {
                "user_id": uid,
                "name": entry.get("name", ""),
                "since": entry.get("since"),
                "state": "focusing" if focusing else "idle",
                "is_me": uid == viewer,
            }
            for uid, entry in room["presence"].items()
        ]
        messages = [
            {**msg, "is_me": msg["user_id"] == viewer}
            for msg in room["messages"]
        ]
        return {
            "chat_id": room["chat_id"],
            "title": title,
            "version": room["version"],
            "server_now": now,
            "lengths": list(TIMER_LENGTHS_MINUTES),
            "timer": dict(timer) if timer is not None else None,
            "presence": presence,
            "messages": messages,
        }

    def reset(self) -> None:
        """Test/QA hook: drop all rooms and flood history."""
        self._rooms.clear()
        self.flood = FloodGuard()


service = SpaceService()
