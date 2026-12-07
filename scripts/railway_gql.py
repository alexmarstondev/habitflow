"""Minimal Railway GraphQL client for this project's deploys.

Cloudflare blocks Python/curl but lets Windows PowerShell through, so the POST
is done by powershell.exe (scripts/railway_post.ps1) and the JSON is parsed
here. The token comes from $env:RAILWAY_TOKEN / RAILWAY_TOKEN only — it is
never written to any file.

Usage:
    python scripts/railway_gql.py '<graphql query>' [variables-json]
"""
from __future__ import annotations

import base64
import json
import os
import pathlib
import subprocess
import sys
import time

POST_PS = pathlib.Path(__file__).resolve().parent / "railway_post.ps1"
ENDPOINT = "https://backboard.railway.com/graphql/v2"


def _post_via_powershell(payload: str) -> str:
    env = os.environ.copy()
    env["RQ_BODY"] = payload
    proc = subprocess.run(
        [
            "powershell", "-NoProfile", "-ExecutionPolicy", "Bypass",
            "-File", str(POST_PS),
        ],
        env=env,
        capture_output=True,
        timeout=120,
    )
    out = proc.stdout.decode("ascii", errors="replace").strip()
    if proc.returncode != 0 or not out:
        err = proc.stderr.decode(errors="replace")
        raise RuntimeError(f"transport failed (rc={proc.returncode}): {err[:400]}")
    return base64.b64decode(out).decode("utf-8")


def gql(query: str, variables: dict | None = None) -> dict:
    token = os.environ.get("RAILWAY_TOKEN", "").strip()
    if not token:
        raise RuntimeError("RAILWAY_TOKEN is not set")
    payload = json.dumps({"query": query, "variables": variables or {}})
    last_error: Exception | None = None
    for attempt in range(1, 11):
        try:
            body = _post_via_powershell(payload)
            data = json.loads(body)
        except (RuntimeError, json.JSONDecodeError) as exc:
            # Transport failure / Cloudflare challenge — retry with backoff.
            last_error = exc
            time.sleep(min(2 * attempt, 20))
            continue
        if data.get("errors"):
            # Real API-level errors never improve with retrying.
            raise RuntimeError(json.dumps(data["errors"], ensure_ascii=False))
        return data["data"]
    raise RuntimeError(str(last_error))


if __name__ == "__main__":
    result = gql(sys.argv[1], json.loads(sys.argv[2]) if len(sys.argv) > 2 else None)
    print(json.dumps(result, indent=2, ensure_ascii=False))
