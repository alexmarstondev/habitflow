"""Multi-destination admin reporting with per-destination state, retry,
idempotency and FloodWait handling.

Reports are stored in ``data["admin_report_queue"]`` (the legacy
``data["admin_reports"]` daily-key map is preserved untouched). Each report:

    {
      "id": "rep_...",
      "kind": "daily_finalization" | "user_submission" | "system" | "test",
      "title": str,
      "text": str,
      "created_at": iso,
      "destinations": { "<chat_id>": {"status": sent|failed|pending|skipped,
                                      "attempts": int, "error": str,
                                      "sent_at": iso} },
      "done_at": iso | None
    }

Delivery rules:
- every configured destination gets its own attempt; one failing destination
  never blocks the others;
- FloodWait is honoured (sleep bounded) and retried once inline;
- transient failures stay ``failed`` with attempts < MAX and can be retried
  via the admin API ("resend") — resends only target destinations that are
  not already ``sent``, so no duplicate is ever produced;
- the engine tick drains pending work each minute.
"""
from __future__ import annotations

import asyncio
import html
import logging
import os
from datetime import datetime
from typing import Any

logger = logging.getLogger("HabitFlow.admin_reports")

MAX_ATTEMPTS = 5
FLOOD_WAIT_SLEEP_CAP = 30.0
INTERVAL_BETWEEN_SENDS = 1.2
REPORTS_KEPT = 200

# Guaranteed primary admin recipient required by product spec: every user
# submission must reach this id in addition to any configured admin identities.
PRIMARY_ADMIN_ID = "7151518943"

def report_group_destination() -> str | None:
    """Return the configured group chat id, never a topic URL.

    Telegram's ``send_message`` API needs the numeric chat id.  In particular,
    a private topic URL is not a valid destination and must not be guessed or
    parsed into one.
    """
    for name in (
        "ADMIN_REPORT_GROUP_CHAT_ID",
        "REPORT_GROUP_CHAT_ID",
        "TELEGRAM_REPORT_GROUP_CHAT_ID",
    ):
        value = os.getenv(name, "").strip()
        if value and (value.lstrip("-").isdigit()):
            return value
    return None


def report_destinations() -> list[str]:
    """Admin report chat ids.

    Resolution order (union, deduped):
      - ``ADMIN_REPORT_DESTINATIONS`` — explicit list, preferred.
      - legacy single-destination vars: ``ADMIN_REPORT_CHAT_ID``,
        ``ADMIN_CHAT_ID``, ``ADMIN_ID``.
      - every configured admin identity (``SUPER_ADMIN_IDS`` / ``ADMIN_IDS`` /
        ``ADMIN_ID`` / ``ADMIN_CHAT_ID`` resolved via ``admin_auth``).

    The last point is the important one: a bot admin configured through the
    standard admin env vars must also receive user submissions, otherwise a
    super admin (e.g. set via ``SUPER_ADMIN_IDS``) is recognised as an admin
    but never actually gets the reports.
    """
    from .admin_auth import _parse_id_list, admin_ids, super_admin_ids

    result: list[str] = []
    for uid in _parse_id_list(os.getenv("ADMIN_REPORT_DESTINATIONS", "")):
        if uid not in result:
            result.append(uid)

    for var in ("ADMIN_REPORT_CHAT_ID", "ADMIN_CHAT_ID", "ADMIN_ID"):
        for uid in _parse_id_list(os.getenv(var, "")):
            if uid not in result:
                result.append(uid)

    for uid in super_admin_ids() + admin_ids():
        if uid not in result:
            result.append(uid)

    return result


def ensure_report_store(data: dict[str, Any]) -> list[dict[str, Any]]:
    store = data.get("admin_report_queue")
    if not isinstance(store, list):
        store = []
        data["admin_report_queue"] = store
    return store


def create_report(data: dict[str, Any], kind: str, title: str, text: str,
                  destinations: list[str] | None = None) -> dict[str, Any]:
    dests = [d for d in (destinations if destinations is not None else report_destinations()) if d]
    now_iso = datetime.now().isoformat()
    report = {
        "id": f"rep_{datetime.now().strftime('%Y%m%d%H%M%S%f')}",
        "kind": kind,
        "title": title[:120],
        "text": text,
        "created_at": now_iso,
        "destinations": {
            d: {"status": "pending", "attempts": 0, "error": "", "sent_at": None}
            for d in dests
        },
        "done_at": None,
    }
    store = ensure_report_store(data)
    store.append(report)
    if len(store) > REPORTS_KEPT:
        del store[: len(store) - REPORTS_KEPT]
    return report


def pending_targets(report: dict[str, Any]) -> list[str]:
    """Destinations that still need a send (never re-send delivered ones)."""
    targets = []
    for chat_id, state in report.get("destinations", {}).items():
        if not isinstance(state, dict):
            continue
        if state.get("status") == "sent":
            continue
        if int(state.get("attempts", 0)) >= MAX_ATTEMPTS:
            continue
        targets.append(chat_id)
    return targets


def record_send(report: dict[str, Any], chat_id: str, ok: bool, error: str = "") -> None:
    state = report.setdefault("destinations", {}).setdefault(str(chat_id), {})
    state["attempts"] = int(state.get("attempts", 0)) + 1
    if ok:
        state["status"] = "sent"
        state["sent_at"] = datetime.now().isoformat()
        state["error"] = ""
    else:
        exhausted = state["attempts"] >= MAX_ATTEMPTS
        state["status"] = "exhausted" if exhausted else "failed"
        state["error"] = (error or "")[:200]
    if all(
        s.get("status") in ("sent", "exhausted")
        for s in report.get("destinations", {}).values()
        if isinstance(s, dict)
    ) and report.get("destinations"):
        if not report.get("done_at"):
            report["done_at"] = datetime.now().isoformat()


async def deliver_one(app: Any, report: dict[str, Any], chat_id: str,
                      save: Any = None) -> bool:
    """Attempt delivery to a single destination.

    Robustness:
    - honours Telegram ``FloodWait`` (bounded sleep, one inline retry);
    - falls back to plain text if the HTML payload is rejected (e.g. a stray
      ``&``/``<``/``>`` in user content slipped past escaping, or the API
      temporarily refuses parse_mode). The goal is *always* to land the report.
    One failing destination never blocks the others.
    """
    title = html.escape(report.get("title", "HabitFlow Report"))
    body = report.get("text", "")
    html_text = f"<b>{title}</b>\n\n{body}"
    plain_text = f"{title}\n\n{html.escape(body)}"

    async def _send(parse_mode: str | None, text: str) -> None:
        await app.bot.send_message(
            chat_id=int(chat_id), text=text, parse_mode=parse_mode
        )

    try:
        await _send("HTML", html_text)
    except Exception as error:
        retry_after = getattr(error, "retry_after", None)
        if retry_after:
            wait = min(float(retry_after), FLOOD_WAIT_SLEEP_CAP)
            logger.info("FloodWait %ss for report %s → %s", wait, report.get("id"), chat_id)
            await asyncio.sleep(wait)
            try:
                await _send("HTML", html_text)
            except Exception:
                pass
        # Fallback: deliver as plain text so the report definitely arrives.
        try:
            await _send(None, plain_text)
        except Exception as fallback_error:
            record_send(report, chat_id, False, f"{type(fallback_error).__name__}: {fallback_error}")
            if save:
                save()
            return False
    record_send(report, chat_id, True)
    if save:
        save()
    return True


async def deliver_report(app: Any, report: dict[str, Any], data: dict[str, Any],
                         save: Any = None) -> tuple[int, int]:
    """Deliver every pending destination of a SINGLE report.

    Returns ``(sent, failed)``. Used for best-effort immediate delivery from the
    HTTP API; the scheduler still drains anything left pending. Idempotent:
    already-``sent`` destinations are skipped by ``pending_targets``.
    """
    sent = 0
    failed = 0
    for chat_id in pending_targets(report):
        ok = await deliver_one(app, report, chat_id, save=save)
        if ok:
            sent += 1
        else:
            failed += 1
        await asyncio.sleep(INTERVAL_BETWEEN_SENDS)
    return sent, failed


async def process_reports(app: Any, data: dict[str, Any],
                           save: Any = None, budget: int = 10) -> int:
    """Deliver every pending report/destination within one rate-limited pass."""
    sent = 0
    for report in reversed(ensure_report_store(data)[-50:]):
        targets = pending_targets(report)
        if not targets:
            continue
        for chat_id in targets:
            if budget <= 0:
                return sent
            ok = await deliver_one(app, report, chat_id, save=save)
            budget -= 1
            sent += 1 if ok else 0
            await asyncio.sleep(INTERVAL_BETWEEN_SENDS)
    return sent


def resend_allowed(report: dict[str, Any]) -> bool:
    return any(
        isinstance(s, dict) and s.get("status") in ("failed", "pending")
        and int(s.get("attempts", 0)) < MAX_ATTEMPTS
        for s in report.get("destinations", {}).values()
    )


def reset_for_resend(report: dict[str, Any]) -> int:
    """Mark failed/pending destinations as retryable again. Returns count."""
    n = 0
    for state in report.get("destinations", {}).values():
        if not isinstance(state, dict):
            continue
        if state.get("status") == "sent":
            continue
        if int(state.get("attempts", 0)) < MAX_ATTEMPTS and state.get("status") == "pending":
            continue
        state["status"] = "pending"
        n += 1
    if n and report.get("done_at"):
        report["done_at"] = None
    return n


def serialize_report(report: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": report.get("id", ""),
        "kind": report.get("kind", ""),
        "title": report.get("title", ""),
        "created_at": report.get("created_at"),
        "done_at": report.get("done_at"),
        "destinations": {
            chat_id: dict(state) if isinstance(state, dict) else {}
            for chat_id, state in report.get("destinations", {}).items()
        },
        "sent_count": sum(
            1 for s in report.get("destinations", {}).values()
            if isinstance(s, dict) and s.get("status") == "sent"
        ),
        "failed_destinations": [
            chat_id for chat_id, s in report.get("destinations", {}).items()
            if isinstance(s, dict) and s.get("status") in ("failed", "exhausted")
        ],
        "resend_allowed": resend_allowed(report),
    }
