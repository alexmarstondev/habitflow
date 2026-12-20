"""Google Health API client — the platform Google named as Google Fit's successor.

Google Fit's APIs (including the REST API we would once have used) are supported
only until the end of 2026, and new Fit signups closed in May 2024 — the
research and decision live in ``docs/GOOGLE_FIT_RESEARCH.md``. Google's own
migration guide points cloud integrations at the **Google Health API**, whose
v4beta discovery document and endpoints we verified live from this network on
2026-12-20 (discovery 200; data endpoint answers 401 without a token, i.e. the
route exists).

This module is the whole integration surface:

 - ``build_auth_url`` — the consent URL (read-only scopes, offline access so a
   refresh token survives; no write scope is ever requested);
 - ``ensure_access_token`` — refresh-when-expiring, storing the new token back
   on the caller's connection dict;
 - ``fetch_steps`` / ``fetch_weight`` — a trailing civil-day window from the
   two documented read paths: ``dataPoints:dailyRollUp`` for steps and a
   ``dataPoints.list`` with the documented ``weight.sample_time.civil_time``
   filter for weight;
 - ``sync`` — orchestration that stores exactly what Google returned.

Honesty rules that live here:

 - ``enabled()`` gates everything on ``GOOGLE_HEALTH_CLIENT_ID`` /
   ``GOOGLE_HEALTH_CLIENT_SECRET``: an unconfigured deployment answers 404 and
   the UI renders no row at all, so a button can never promise a provider the
   backend cannot complete;
 - nothing is ever invented: an empty answer is stored as empty, and every
   failure raises ``GoogleHealthError`` whose message is the Persian string the
   caller shows verbatim (no fake totals, no "0 steps" when the request failed);
 - HTTP and token exchange sit in module-level functions so tests can
   monkeypatch them instead of reaching the network.
"""
from __future__ import annotations

import os
from datetime import date, datetime, timedelta, timezone
from time import time
from typing import Any
from urllib.parse import urlencode

import httpx

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
API_BASE = "https://health.googleapis.com/v4beta"

# Read-only, per data domain — the Restricted-scope review mentioned in the
# research doc applies to exactly these. Write scopes are deliberately absent:
# Zentra reads steps and weight; it never writes health data back.
SCOPE = " ".join((
    "openid",
    "email",
    "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
    "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
))

WINDOW_DAYS = 14
TOKEN_REFRESH_MARGIN_SECONDS = 60
DEFAULT_EXPIRES_IN = 3600

# Persian, user-facing; raised verbatim into HTTPException.detail.
MSG_CONNECT_FAILED = "اتصال Google Health انجام نشد."
MSG_RECONNECT = "اتصال Google Health منقضی شده؛ دوباره وصل کن."
MSG_UNREACHABLE = "ارتباط با Google Health برقرار نشد."
MSG_NOT_CONNECTED = "اول Google Health را وصل کن."
MSG_DISABLED = "اتصال Google Health فعال نیست."


class GoogleHealthError(Exception):
    """A sync/token failure whose message is shown to the user verbatim."""


def enabled() -> bool:
    return bool(
        os.getenv("GOOGLE_HEALTH_CLIENT_ID", "").strip()
        and os.getenv("GOOGLE_HEALTH_CLIENT_SECRET", "").strip()
    )


def build_auth_url(redirect_uri: str, state: str) -> str:
    params = {
        "client_id": os.getenv("GOOGLE_HEALTH_CLIENT_ID", "").strip(),
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": SCOPE,
        "access_type": "offline",
        "prompt": "consent",
        "state": state,
    }
    return AUTH_URL + "?" + urlencode(params)


def token_request(data: dict[str, Any], failure: str) -> dict[str, Any]:
    """POST to Google's token endpoint. `failure` is the Persian message used
    for every refusal — the caller knows whether it means "retry" or
    "reconnect", this module does not."""
    try:
        with httpx.Client(timeout=15.0) as client:
            response = client.post(TOKEN_URL, data=data, headers={"Accept": "application/json"})
        payload = response.json()
    except Exception as exc:  # network down, non-JSON body, timeout
        raise GoogleHealthError(failure) from exc
    if response.status_code != 200 or not isinstance(payload, dict) or not payload.get("access_token"):
        raise GoogleHealthError(failure)
    return payload


def health_request(
    method: str,
    path: str,
    *,
    access_token: str,
    params: dict[str, str] | None = None,
    json_body: dict[str, Any] | None = None,
) -> dict[str, Any]:
    try:
        with httpx.Client(timeout=15.0) as client:
            response = client.request(
                method,
                API_BASE + path,
                params=params,
                json=json_body,
                headers={
                    "Authorization": f"Bearer {access_token}",
                    "Accept": "application/json",
                },
            )
    except Exception as exc:
        raise GoogleHealthError(MSG_UNREACHABLE) from exc
    if response.status_code in (401, 403):
        raise GoogleHealthError(MSG_RECONNECT)
    if response.status_code != 200:
        raise GoogleHealthError(MSG_UNREACHABLE)
    try:
        payload = response.json()
    except Exception as exc:
        raise GoogleHealthError(MSG_UNREACHABLE) from exc
    if not isinstance(payload, dict):
        raise GoogleHealthError(MSG_UNREACHABLE)
    return payload


def ensure_access_token(conn: dict[str, Any], now: float | None = None) -> str:
    """A usable access token, refreshing when the stored one is (nearly) dead.

    Mutates `conn` in place with the fresh token/expiry so the caller's save
    persists it; a deployment without a refresh token keeps using what it has
    until Google refuses, at which point the user is told to reconnect.
    """
    now = time() if now is None else now
    access = str(conn.get("access_token") or "")
    expires_at = int(conn.get("expires_at") or 0)
    if access and expires_at > now + TOKEN_REFRESH_MARGIN_SECONDS:
        return access
    refresh = str(conn.get("refresh_token") or "")
    if not refresh:
        if access:
            return access
        raise GoogleHealthError(MSG_RECONNECT)
    payload = token_request(
        {
            "grant_type": "refresh_token",
            "refresh_token": refresh,
            "client_id": os.getenv("GOOGLE_HEALTH_CLIENT_ID", "").strip(),
            "client_secret": os.getenv("GOOGLE_HEALTH_CLIENT_SECRET", "").strip(),
        },
        failure=MSG_RECONNECT,
    )
    conn["access_token"] = str(payload["access_token"])
    conn["expires_at"] = int(now) + int(payload.get("expires_in") or DEFAULT_EXPIRES_IN)
    if payload.get("refresh_token"):
        conn["refresh_token"] = str(payload["refresh_token"])
    return conn["access_token"]


def _civil(year: int, month: int, day: int) -> dict[str, int]:
    return {"year": year, "month": month, "day": day}


def _window(today: str, days: int) -> tuple[date, date]:
    """Inclusive start and exclusive end of the trailing civil-day window.

    `today` comes from the app's own day-boundary helper, so the window the
    user sees matches the rest of Zentra rather than the server's raw clock.
    """
    end = date.fromisoformat(today) + timedelta(days=1)
    return end - timedelta(days=days), end


def _civil_to_iso(value: Any) -> str | None:
    """`{"date": {"year":…}}` → `YYYY-MM-DD`, or None when absent/junk."""
    if not isinstance(value, dict):
        return None
    day = value.get("date") if isinstance(value.get("date"), dict) else value
    try:
        return date(int(day["year"]), int(day["month"]), int(day["day"])).isoformat()
    except (KeyError, TypeError, ValueError):
        return None


def fetch_steps(access_token: str, today: str, days: int = WINDOW_DAYS) -> list[dict[str, Any]]:
    """Daily step totals, newest first, straight from Google's rollups.

    The count arrives as a string (`StepsRollupValue.countSum`); unparsable
    values become 0 only for rows Google actually sent — a failed request
    raises instead, so "no data" and "request failed" can never look alike.
    """
    start, end = _window(today, days)
    payload = health_request(
        "POST",
        "/users/me/dataTypes/steps/dataPoints:dailyRollUp",
        access_token=access_token,
        json_body={
            "range": {
                "start": _civil(start.year, start.month, start.day),
                "end": _civil(end.year, end.month, end.day),
            },
            "pageSize": days,
        },
    )
    rows: list[dict[str, Any]] = []
    for point in payload.get("rollupDataPoints") or []:
        if not isinstance(point, dict):
            continue
        day = _civil_to_iso(point.get("civilStartTime"))
        if not day:
            continue
        raw = (point.get("steps") or {}).get("countSum")
        try:
            count = int(float(str(raw))) if raw is not None else 0
        except (TypeError, ValueError):
            count = 0
        rows.append({"date": day, "steps": max(count, 0)})
    rows.sort(key=lambda row: row["date"], reverse=True)
    return rows


def fetch_weight(access_token: str, today: str, days: int = WINDOW_DAYS) -> list[dict[str, Any]]:
    """Weight samples in the window (kg, one decimal), newest first.

    Uses the filter syntax Google documents for sample civil time; grams are
    converted here so no view ever does unit maths.
    """
    start, end = _window(today, days)
    time_filter = (
        f'weight.sample_time.civil_time >= "{start.isoformat()}" '
        f'AND weight.sample_time.civil_time < "{end.isoformat()}"'
    )
    payload = health_request(
        "GET",
        "/users/me/dataTypes/weight/dataPoints",
        access_token=access_token,
        params={"filter": time_filter, "pageSize": "100"},
    )
    rows: list[dict[str, Any]] = []
    for point in payload.get("dataPoints") or []:
        if not isinstance(point, dict):
            continue
        grams = (point.get("weight") or {}).get("weightGrams")
        try:
            kg = round(float(grams) / 1000.0, 1)
        except (TypeError, ValueError):
            continue
        sample = point.get("sampleTime") if isinstance(point.get("sampleTime"), dict) else {}
        day = _civil_to_iso(sample.get("civilTime"))
        if not day:
            physical = str(sample.get("physicalTime") or "")
            day = physical[:10] if len(physical) >= 10 else None
        if not day:
            continue
        rows.append({"date": day, "kg": kg})
    rows.sort(key=lambda row: row["date"], reverse=True)
    return rows


def sync(user: dict[str, Any], today: str, now: float | None = None) -> dict[str, Any]:
    """Pull the window, store it on the user, return what was stored.

    The connection dict is mutated in place (fresh access token) and both
    `google_health` and `google_health_data` are written onto `user`; the
    caller performs the single save.
    """
    conn = user.get("google_health")
    if not isinstance(conn, dict):
        conn = {}
        user["google_health"] = conn
    token = ensure_access_token(conn, now=now)
    data = {
        "synced_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "steps": fetch_steps(token, today),
        "weight": fetch_weight(token, today),
    }
    user["google_health_data"] = data
    return data
