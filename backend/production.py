import os
import threading

import uvicorn
from telegram import Update

from .api import app
from .main import create_application


def run_http_server() -> None:
    port = int(os.getenv("PORT", "8000"))
    print(
        f"HabitFlow HTTP server starting on 0.0.0.0:{port}",
        flush=True,
    )
    uvicorn.run(app, host="0.0.0.0", port=port, log_level="info")


def main() -> None:
    http_thread = threading.Thread(
        target=run_http_server,
        name="http-server",
        daemon=True,
    )
    http_thread.start()
    create_application().run_polling(
        allowed_updates=Update.ALL_TYPES,
        drop_pending_updates=False,
    )


if __name__ == "__main__":
    main()