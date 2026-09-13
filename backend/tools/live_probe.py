"""Live Telegram bot diagnostic (read-only).

Run this INSIDE the running container (or via `railway run`) to prove the
deployed bot's runtime state. It NEVER prints the bot token.

Checks:
  1. getMe            -> token valid, bot identity
  2. getWebhookInfo   -> webhook vs polling mode
  3. git HEAD         -> which commit is actually deployed/running
  4. getUpdates probe -> if it returns 409 Conflict, ANOTHER process is already
                         polling this token (a second bot instance). This is the
                         #1 cause of "buttons do nothing / Something went wrong":
                         two processes fight over the same callback updates.

Usage:
    BOT_TOKEN=... python -m backend.tools.live_probe
(or rely on .env being loaded by the caller)
"""
from __future__ import annotations

import asyncio
import os
import subprocess


def _load_token() -> str:
    tok = os.getenv("BOT_TOKEN")
    if tok:
        return tok
    try:
        with open(".env", encoding="utf-8") as fh:
            for line in fh:
                if line.startswith("BOT_TOKEN"):
                    return line.split("=", 1)[1].strip().strip('"').strip("'")
    except Exception:
        pass
    return ""


def _git_head() -> str:
    try:
        return subprocess.check_output(
            ["git", "rev-parse", "HEAD"], stderr=subprocess.DEVNULL
        ).decode().strip()
    except Exception:
        return "unknown"


async def main() -> None:
    tok = _load_token()
    if not tok:
        print("RESULT token=MISSING")
        return

    from telegram import Bot

    bot = Bot(tok)
    me = await bot.get_me()
    print("RESULT getMe_id=", me.id, "username=", me.username, "name=", me.first_name)

    wh = await bot.get_webhook_info()
    print("RESULT webhook_url=", repr(wh.url), "pending=", wh.pending_update_count)

    try:
        updates = await bot.get_updates(timeout=3, limit=5)
        print("RESULT getUpdates=OK count=", len(updates),
              "(no other poller detected; bot is NOT currently polling)")
    except Exception as e:
        msg = str(e)
        conflict = "Conflict" in msg or "terminated by other" in msg
        print("RESULT getUpdates=", "CONFLICT_another_poller_active" if conflict else "ERROR",
              msg[:120])

    print("RESULT deployed_commit=", _git_head())


if __name__ == "__main__":
    asyncio.run(main())
