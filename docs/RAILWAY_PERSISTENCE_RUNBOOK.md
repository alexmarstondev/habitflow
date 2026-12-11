# Railway Persistence Runbook — backup, volume attach, restore, rollback

**Status: prepared 2026-12-10. NOT executed.** Every step below is a procedure
for a human with Railway dashboard access. No production data, volume,
environment variable or deployment was changed while writing this document.

Target: make `habitflow_data.json` survive redeploys by attaching a Railway
Volume at `/data`, without ever losing the data that is currently live.

## Why this is needed (verified from the repo)

- `Dockerfile:12` sets `HABITFLOW_DATA_DIR=/data`; `railway.toml:6` runs
  `python -m backend.bootstrap_data` as the pre-deploy command.
- `backend/bootstrap_data.py` seeds `/data/habitflow_data.json` **only into an
  empty directory** and never overwrites an existing store.
- Without a Volume, `/data` is container-ephemeral: every deploy gets a fresh
  empty container, the seed is installed again, and **all user data resets to
  the image seed**. This is the confirmed root cause of the data/login loss on
  updates.
- The application already defends itself: `HABITFLOW_ALLOW_NEW_DATA` defaults
  to `false` for `/data` (an empty data directory aborts startup instead of
  serving an empty database), writes are atomic (`temp file → fsync →
  os.replace`), every save keeps `habitflow_data.backup.json` plus 10
  timestamped backups, and a corrupted store is quarantined as
  `habitflow_data.corrupted.<timestamp>.json` and refuses to start rather than
  being replaced.

## Preconditions (read-only)

1. Dashboard → project → service → **Variables**: `HABITFLOW_DATA_DIR` is
   `/data` (set by the Dockerfile; confirm nothing overrides it).
2. `GET https://<your-domain>/api/persistence/status` (no auth required) and
   record `users_count`, `data_size`, `last_save`, `integrity`. It must say
   `"status": "ok"` before you touch anything.
3. `GET /api/status` → record `commit` (what is actually deployed).
4. Service runs **one replica**. The JSON store has no cross-process locking;
   it is single-replica only until a real database exists.

## Step 1 — Back up the live store (before any change)

**Primary path — Railway dashboard shell (needs no CLI login):**

1. Dashboard → service → **Shell** (Connect → Shell) into the running container.
2. `ls -la /data` — expect `habitflow_data.json`, `habitflow_data.backup.json`,
   `.habitflow_data_initialized` and `habitflow_data.backup.<ts>.json` files.
3. Record the hash:
   `sha256sum /data/habitflow_data.json`
4. Read the file out (base64 avoids console mangling of UTF-8/Persian text):
   `base64 -w0 /data/habitflow_data.json`
   For a large store, compress first: `gzip -c /data/habitflow_data.json | base64 -w0`.
   Copy the complete output — if the shell truncates, split the file first
   (`split -b 40000 /data/habitflow_data.json /tmp/part_`) and base64 each part.

**Local verification gate — do not proceed until this passes:**

```powershell
# decode the base64 (or gunzip first) into backup.json, then:
python -c "import hashlib,pathlib; p=pathlib.Path('backup.json'); print(hashlib.sha256(p.read_bytes()).hexdigest())"
python -c "import sys; sys.path.insert(0,'.'); from backend.recovery_tool import summarize; print(summarize(__import__('pathlib').Path('backup.json')))"
```

- The SHA-256 must equal the container hash from step 3.
- `summarize()` must print `users`/`habits`/`days` counts matching
  `/api/persistence/status` (`users_count`) and a sane `version`.
- Keep **two copies** of this file (different disks). It is the source of
  truth for everything below.

Optional alternative if the `railway` CLI is authenticated: the same commands
via `railway ssh`. (Currently blocked: `railway login` needs the user to
complete browser authorization promptly — see `docs/HANDOFF.md`.)

## Step 2 — Attach the volume

Dashboard → service → **Volume** → Add Volume → mount path **`/data`** →
create. The service redeploys automatically.

> **The new volume starts EMPTY.** The pre-deploy bootstrap will immediately
> seed it with the image's demo store — that is *not* user data. Restore your
> verified backup right away (Step 3). Never attach a volume over `/data`
> without a verified backup in hand: the mount hides whatever the container
> had at that path.

## Step 3 — Restore the verified backup into the volume

Shell into the container (menu labels may differ slightly by Railway version;
use whatever opens an interactive shell on the service):

```sh
cd /app
# 1. Write the decoded backup (paste the base64 from Step 1; gzip first if used):
echo '<BASE64>' | base64 -d > /data/restore.tmp.json          # gunzip -c … if compressed
sha256sum /data/restore.tmp.json                              # MUST equal the Step 1 hash
python -c "import sys; sys.path.insert(0,'/app'); from backend.recovery_tool import summarize; print(summarize(__import__('pathlib').Path('/data/restore.tmp.json')))"
#    counts MUST match the backup summary before installing.

# 2. Install: move the seed aside, put the verified file in place (atomic rename):
mv /data/habitflow_data.json /data/seed-backup.json
mv /data/restore.tmp.json /data/habitflow_data.json
```

**Ordering matters.** The running process still holds the seeded store in
memory, and its next write would overwrite your restore. Prefer stopping the
service first (scale to zero / pause if your plan offers it), restore, then
start it again. If you cannot stop it: restore and **immediately** restart or
redeploy the service (Deploys → Redeploy latest), before anyone writes data.
On the next start the pre-deploy bootstrap validates the existing file and
preserves it (`bootstrap_data.py` returns 0 without touching it).

## Step 4 — Verify persistence (the only proof that counts)

1. `GET /api/persistence/status` → `"status": "ok"`, `users_count` equals the
   backup count, `data_exists: true`, `integrity: "ok"`, `data_path` inside
   `/data`.
2. Create a canary record: sign in, add a habit, complete it once.
3. Redeploy the service (Deploys → Redeploy latest).
4. After the deploy: `users_count` unchanged **and** the canary habit is still
   there. Only now is the volume proven persistent.
5. Record evidence (status JSON before/after + canary screenshot) in
   `docs/QA_MATRIX.md`.

## Step 5 — Rollback

- **Bad restore:** re-run Step 3 with the same verified local backup (never
  delete it). If the store on the volume is corrupted, also check the app's own
  copies first: `/data/habitflow_data.backup.json` (previous save) and the
  `habitflow_data.backup.<ts>.json` rotation — install one of those the same
  way, hash-verified.
- **Volume causes problems → detach it** (dashboard → Volume → detach). The
  volume keeps its contents when detached, but the service falls back to
  ephemeral `/data` and will re-seed on the next deploy — users would see seed
  data until the volume is re-attached. Your local verified backup remains the
  source of truth either way.
- **Bad deployment → roll back the code:** Dashboard → Deployments → previous
  healthy deployment → Redeploy (or `git revert` + push `main`).
- **Emergency restore at any time:** the Step 3 procedure works whenever the
  app is down or the store is missing/corrupt — `load_data()` fails safe
  (refuses to start) instead of silently serving an empty database.

## Rules that never change

1. Backup first, verify the hash, *then* touch storage. Never the reverse.
2. One replica while the store is a JSON file.
3. No production change (volume, variable, deploy) without explicit human
   approval. This document is a procedure, not a record of executed work.
4. Never paste tokens, passwords or raw user data into issues, commits, logs
   or this file — hashes and counts only.
