"""External provider sync adapters.

GitHub uses the official public REST API (no token required for basic public
data, 60 req/h unauthenticated). Duolingo / TryHackMe intentionally return a
clear "unavailable" result instead of scraping brittle unofficial endpoints —
the architecture is ready for real integrations later.
"""
from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib import request as urlreq

logger = logging.getLogger("HabitFlow.connections")

GITHUB_API = "https://api.github.com"
USER_AGENT = "HabitFlow-growth-os"
SYNC_TIMEOUT = 12


class SyncError(Exception):
    """Raised when a provider cannot deliver data right now."""


def _http_json(url: str) -> Any:
    req = urlreq.Request(url, headers={
        "User-Agent": USER_AGENT,
        "Accept": "application/vnd.github+json",
    })
    with urlreq.urlopen(req, timeout=SYNC_TIMEOUT) as resp:
        return json.load(resp)


# ---------------------------------------------------------------------------
# github
# ---------------------------------------------------------------------------

def fetch_github_profile(username: str) -> dict[str, Any]:
    """Validate a username and pull basic public profile fields."""
    try:
        data = _http_json(f"{GITHUB_API}/users/{username}")
    except Exception as error:
        status = getattr(getattr(error, "fp", None), "status", None) or getattr(error, "code", None)
        if status == 404:
            raise SyncError("کاربر GitHub پیدا نشد.")
        if status == 403:
            raise SyncError("محدودیت موقت API گیت‌هاب؛ کمی بعد دوباره تلاش کن.")
        raise SyncError("اتصال به GitHub برقرار نشد.") from error

    return {
        "login": str(data.get("login", username)),
        "name": data.get("name") or "",
        "avatar_url": data.get("avatar_url") or "",
        "public_repos": int(data.get("public_repos") or 0),
        "followers": int(data.get("followers") or 0),
    }


def fetch_github_activity(username: str, days: int = 30,
                          now_utc: datetime | None = None) -> tuple[dict[str, int], dict[str, Any]]:
    """Daily public-event counts for the last ``days`` days.

    GitHub's events API exposes up to ~300 recent events (~90 days). We treat
    any public event as one unit of coding activity — an honest approximation,
    never fabricated. ``now_utc`` is injectable for deterministic tests.
    """
    now_utc = now_utc or datetime.now(timezone.utc)
    counts: dict[str, int] = {}
    per_type: dict[str, int] = {}
    try:
        events = _http_json(f"{GITHUB_API}/users/{username}/events/public?per_page=100")
        if not isinstance(events, list):
            raise SyncError("پاسخ غیرمنتظره از GitHub.")
    except SyncError:
        raise
    except Exception as error:
        logger.info("GitHub events fetch failed: %s", type(error).__name__)
        raise SyncError("دریافت فعالیت GitHub موقتاً ناموفق بود.") from error

    cutoff = now_utc - timedelta(days=days)
    for event in events:
        created = str(event.get("created_at", ""))
        if not created:
            continue
        day_key = created[:10]
        try:
            event_dt = datetime.fromisoformat(created.replace("Z", "+00:00"))
        except ValueError:
            continue
        if event_dt < cutoff:
            continue
        counts[day_key] = counts.get(day_key, 0) + 1
        etype = str(event.get("type", "Event")).replace("Event", "")
        per_type[etype] = per_type.get(etype, 0) + 1

    week_count = sum(
        c for d, c in counts.items()
        if datetime.strptime(d, "%Y-%m-%d").replace(tzinfo=timezone.utc) >= now_utc - timedelta(days=7)
    )
    snapshot = {
        "total_events_window": sum(counts.values()),
        "week_events": week_count,
        "event_types": per_type,
    }
    return counts, snapshot


def sync_github(user: dict[str, Any]) -> dict[str, Any]:
    """Full GitHub sync pipeline: validate → fetch → merge → snapshot."""
    from .personal_os import (
        connect_provider,
        get_connection,
        mark_sync,
        merge_external_activity,
        prune_external_activity,
    )

    connection = get_connection(user, "github")
    if connection is None:
        raise SyncError("GitHub متصل نیست.")

    username = str(connection.get("username") or "")
    profile = fetch_github_profile(username)
    counts, activity_snapshot = fetch_github_activity(username)

    merged = merge_external_activity(user, "github", counts)
    prune_external_activity(user)

    snapshot = {**profile, **activity_snapshot}
    mark_sync(connection, "ok", snapshot=snapshot)
    return {"connection": connection, "merged_days": merged, "snapshot": snapshot}


def sync_provider(user: dict[str, Any], provider: str) -> dict[str, Any]:
    if provider == "github":
        return sync_github(user)
    raise SyncError("همگام‌سازی این سرویس هنوز فعال نشده است.")
