from __future__ import annotations

import asyncio
import logging
import os
import hashlib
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


logger = logging.getLogger("HabitFlow.production")
bot_stop_event = threading.Event()


def _webhook_secret() -> "str | None":
    tok = os.getenv("BOT_TOKEN")
    if not tok:
        return None
    return hashlib.sha256(tok.encode()).hexdigest()[:32]


def _resolve_webhook_host() -> "str | None":
    """Webhook URL to register with Telegram, or None to fall back to polling.

    Only explicit WEBHOOK_URL enables webhook mode.  RAILWAY_PUBLIC_DOMAIN is
    *not* used for auto-detection because the webhook path in api.py needs
    thorough testing before being the default.
    """
    return os.getenv("WEBHOOK_URL") or None


async def run_bot() -> None:
    application = None
    use_webhook = False
    webhook_host = _resolve_webhook_host()
    app_started = False
    try:
        logger.info("[BOT] Creating Telegram application")
        application = create_application()
        await application.initialize()
        # Publish the live application + event loop so the HTTP API can deliver
        # reports/announcements through the same bot connection.
        from .services.bot_runtime import set_bot_runtime
        set_bot_runtime(application, asyncio.get_event_loop())
        if application.updater is None:
            raise RuntimeError("Telegram updater is unavailable.")

        if application.post_init is not None:
            await application.post_init(application)

        if webhook_host:
            try:
                secret = os.getenv("WEBHOOK_SECRET") or _webhook_secret()
                wh_url = f"{webhook_host}?secret={secret}" if secret else webhook_host
                await application.bot.set_webhook(url=wh_url, drop_pending_updates=True)
                logger.info("[BOT] Webhook registered: %s", webhook_host)
                use_webhook = True
            except Exception as wh_error:
                logger.error(
                    "[BOT] Webhook setup failed, falling back to polling: %s", wh_error
                )

        if use_webhook:
            # Start the dispatcher AFTER set_webhook so we don't process
            # updates before the webhook URL is registered.
            await application.start()
            app_started = True
            set_bot_started(True)
            logger.info("[BOT] Telegram webhook mode active")
            await asyncio.to_thread(bot_stop_event.wait)
        else:
            # Ensure any stale webhook from a previous deployment is removed
            # so Telegram routes updates to long-polling instead.
            try:
                await application.bot.delete_webhook(drop_pending_updates=True)
            except Exception:
                logger.exception("[BOT] delete_webhook before polling failed")
            logger.info("[BOT] Starting Telegram polling")
            await application.updater.start_polling(
                allowed_updates=Update.ALL_TYPES,
                drop_pending_updates=False,
            )
            await application.start()
            app_started = True
            set_bot_started(True)
            logger.info("[BOT] Telegram polling started successfully")
            await asyncio.to_thread(bot_stop_event.wait)
    except Exception as error:
        set_bot_error(error, BOT_TOKEN)
        safe_traceback = traceback.format_exc().replace(BOT_TOKEN, "[REDACTED]")
        logger.error(
            "[BOT] Telegram runtime error: %s\n%s",
            safe_error_summary(error, BOT_TOKEN),
            safe_traceback,
        )
    finally:
        set_bot_started(False)
        set_bot_stopped(True)
        if application is not None:
            try:
                if use_webhook:
                    try:
                        await application.bot.delete_webhook()
                    except Exception:
                        logger.exception("[BOT] delete_webhook failed")
                if application.updater is not None and application.updater.running:
                    await application.updater.stop()
                if app_started and application.running:
                    await application.stop()
                if application.post_shutdown is not None:
                    await application.post_shutdown(application)
                await application.shutdown()
            except Exception:
                logger.exception("[BOT] Telegram shutdown error")
        logger.info("[BOT] Telegram stopped")


def bot_thread_main() -> None:
    asyncio.run(run_bot())


def run_http_server() -> None:
    port = int(os.getenv("PORT", "8000"))
    logger.info("[HTTP] Starting HTTP server on 0.0.0.0:%s", port)
    uvicorn.run(app, host="0.0.0.0", port=port, log_level="info")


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