from __future__ import annotations

import asyncio
import logging
import os
import threading
import traceback

import uvicorn
from telegram import Update

if os.getenv("HABITFLOW_DATA_DIR"):
    # Ensure persistent data exists before the app modules load their stores.
    # Never overwrites existing data; seeds only an empty directory.
    from . import bootstrap_data

    _bootstrap_exit = bootstrap_data.main()
    if _bootstrap_exit != 0:
        raise SystemExit(
            f"data bootstrap failed with exit code {_bootstrap_exit}"
        )

from .api import app
from .main import BOT_TOKEN, create_application
from .runtime_status import safe_error_summary, set_bot_error, set_bot_started, set_bot_stopped
from .services.bot_runtime import clear_bot_runtime, set_bot_runtime


logger = logging.getLogger("HabitFlow.production")
bot_stop_event = threading.Event()


async def run_bot() -> None:
    application = None
    try:
        logger.info("[BOT] Creating Telegram application")
        application = create_application()
        await application.initialize()
        if application.updater is None:
            raise RuntimeError("Telegram updater is unavailable.")

        if application.post_init is not None:
            await application.post_init(application)
        logger.info("[BOT] Starting Telegram polling")
        # Polling is the canonical production update mechanism. A leftover
        # webhook (e.g. from an earlier experiment) would make getUpdates
        # fail with 409 Conflict, so always clear it before polling.
        try:
            await application.bot.delete_webhook(drop_pending_updates=False)
        except Exception:
            logger.warning("[BOT] Could not clear webhook (may not be set)")
        await application.updater.start_polling(
            allowed_updates=Update.ALL_TYPES,
            drop_pending_updates=False,
        )
        await application.start()
        set_bot_runtime(application, asyncio.get_event_loop())
        set_bot_started(True)
        logger.info("[BOT] Telegram polling started successfully")
        await asyncio.to_thread(bot_stop_event.wait)
    except Exception as error:
        set_bot_error(error, BOT_TOKEN)
        safe_traceback = traceback.format_exc().replace(BOT_TOKEN, "[REDACTED]")
        logger.error(
            "[BOT] Telegram polling error: %s\n%s",
            safe_error_summary(error, BOT_TOKEN),
            safe_traceback,
        )
    finally:
        set_bot_started(False)
        set_bot_stopped(True)
        clear_bot_runtime()
        if application is not None:
            try:
                if application.updater is not None and application.updater.running:
                    await application.updater.stop()
                if application.running:
                    await application.stop()
                if application.post_shutdown is not None:
                    await application.post_shutdown(application)
                await application.shutdown()
            except Exception:
                logger.exception("[BOT] Telegram polling shutdown error")
        logger.info("[BOT] Telegram polling stopped")


def bot_thread_main() -> None:
    asyncio.run(run_bot())


def run_http_server() -> None:
    port = int(os.getenv("PORT", "8000"))
    # The desktop bundle sets HOST=127.0.0.1 so local data never leaves the
    # machine; server deployments keep the historical 0.0.0.0 default.
    host = os.getenv("HOST", "0.0.0.0")
    logger.info("[HTTP] Starting HTTP server on %s:%s", host, port)
    uvicorn.run(app, host=host, port=port, log_level="info")


def main() -> None:
    logger.info("[BOOT] HabitFlow production starting")
    logger.info("[BOT] BOT_TOKEN configured: %s", "yes" if BOT_TOKEN else "no")
    bot_thread = None
    if BOT_TOKEN:
        bot_stop_event.clear()
        bot_thread = threading.Thread(
            target=bot_thread_main,
            name="telegram-bot",
            daemon=False,
        )
        bot_thread.start()
    else:
        logger.warning("[BOT] BOT_TOKEN is missing; Telegram polling is disabled")

    try:
        run_http_server()
    finally:
        logger.info("[SHUTDOWN] Production shutting down")
        bot_stop_event.set()
        if bot_thread is not None:
            bot_thread.join(timeout=30)
            if bot_thread.is_alive():
                logger.error("[SHUTDOWN] Telegram bot did not stop within 30 seconds")


if __name__ == "__main__":
    main()