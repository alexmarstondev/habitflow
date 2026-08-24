import os
import threading
import logging

import uvicorn
from telegram import Update

from .api import app
from .main import create_application


logger = logging.getLogger("HabitFlow.production")


def run_http_server() -> None:
    port = int(os.getenv("PORT", "8000"))
    print(
        f"HabitFlow HTTP server starting on 0.0.0.0:{port}",
        flush=True,
    )
    uvicorn.run(app, host="0.0.0.0", port=port, log_level="info")


def main() -> None:
    bot_token = os.getenv("BOT_TOKEN", "").strip()
    if bot_token:
        def run_bot() -> None:
            try:
                create_application().run_polling(
                    allowed_updates=Update.ALL_TYPES,
                    drop_pending_updates=False,
                )
            except Exception:
                logger.exception("Telegram bot stopped; HTTP server remains available.")

        threading.Thread(target=run_bot, name="telegram-bot", daemon=True).start()
    else:
        logger.error("BOT_TOKEN is missing; starting HTTP server without Telegram bot.")

    run_http_server()


if __name__ == "__main__":
    main()