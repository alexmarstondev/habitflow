# HabitFlow deployment

## Railway

The single Railway service uses:

- Build: `pip install -r requirements.txt && npm --prefix frontend ci && npm --prefix frontend run build`
- Start: `python -m backend.production`

Railway supplies `PORT` automatically. The production server binds to `0.0.0.0`, serves `frontend/dist`, and runs the existing bot polling application exactly once.

Set these Railway variables:

```text
BOT_TOKEN=<secret>
WEBAPP_URL=https://<railway-domain>
ADMIN_ID=<optional Telegram user id>
DEBUG=false
```

`CORS_ORIGINS` is only needed when a separate development origin calls the API. Production uses the same origin.

## Local verification

```powershell
.\venv\Scripts\python.exe -m py_compile backend\main.py backend\api.py backend\api_server.py backend\production.py
cd frontend
npm.cmd ci
npm.cmd run build
npm.cmd run lint
```

Run the local API with `python backend/api_server.py`, then open the frontend with `npm.cmd run dev`.

## BotFather

1. Use `/setdomain` and register the Railway HTTPS domain.
2. Configure the Mini App menu button with `/setmenubutton` if the persistent menu entry is desired.

## Limitations

The app still stores data in `backend/habitflow_data.json`. The file is excluded from git, but Railway's ephemeral filesystem is not database persistence; a replacement/redeploy can lose data. Attach a Railway Volume at the storage path or migrate the storage layer to PostgreSQL later.

Telegram `initData` is sent by the frontend but is not server-side HMAC validated yet. The current `user_id` query parameter remains for compatibility and must not be treated as authentication until validation is added.
