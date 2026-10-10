"""Build a labelled contact sheet of search *candidates* for manual selection.

Openverse's relevance ranking repeatedly returns the wrong subject for a scene
(a laptop on grass for "green grass field"), and no text filter catches that.
So candidates are fetched and shown, and the chosen id is pinned into the plan.
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch_wallpapers import (  # noqa: E402
    BLOCKED_HOSTS,
    UA,
    read_json,
    search,
    text_of,
)

TMP = Path.home() / "AppData" / "Local" / "Temp" / "opencode" / "candidates"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--theme", required=True)
    ap.add_argument("--query", required=True)
    ap.add_argument("--limit", type=int, default=18)
    ap.add_argument("--plan", default=str(Path(__file__).resolve().parent / "wallpaper-plan.json"))
    args = ap.parse_args()

    plans = {p["theme"]: p for p in read_json(Path(args.plan))}
    plan = plans[args.theme]
    reject = [w.lower() for w in plan.get("reject", [])]

    out = TMP / args.theme
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob("*.jpg"):
        old.unlink()

    results = search(args.query, page_size=20)
    manifest = []
    for item in results:
        if len(manifest) >= args.limit:
            break
        host = urllib.parse.urlparse(item.get("url") or "").netloc.lower()
        if any(bad in host for bad in BLOCKED_HOSTS):
            # Watermarked previews look clean in a thumbnail and are unusable.
            continue
        hay = f"{text_of(item, 'title')} " + " ".join(
            t.get("name", "") for t in (item.get("tags") or [])
        ).lower()
        if any(w in hay for w in reject):
            continue
        idx = len(manifest)
        try:
            req = urllib.request.Request(item["url"], headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as resp:
                data = resp.read(4_000_000)
            (out / f"{idx:02d}.jpg").write_bytes(data)
        except Exception as exc:  # noqa: BLE001
            print(f"  skip {idx} ({exc})", file=sys.stderr)
            continue
        manifest.append(
            {
                "idx": idx,
                "id": item["id"],
                "title": text_of(item, "title")[:90],
                "creator": item.get("creator"),
                "license": item.get("license"),
                "size": f"{item['width']}x{item['height']}",
            }
        )

    (TMP / f"{args.theme}.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"{len(manifest)} candidates -> {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())