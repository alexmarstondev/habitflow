"""
Wallpaper fetch + build pipeline for Zentra.

Sources only CC0 / Public Domain Mark imagery via the Openverse API, so every
shipped file has a licence that permits commercial use and derivatives with no
share-alike obligation. Nothing is hotlinked: each image is downloaded,
recomposed to the exact sizes the shell asks for, and written into the repo as
WebP.

Run from the repo root with the project venv:
  .venv\\Scripts\\python.exe tools\\fetch_wallpapers.py --plan tools/wallpaper-plan.json
"""

from __future__ import annotations

import argparse
import http.client
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path

from PIL import Image, ImageFilter, ImageOps

API = "https://api.openverse.org/v1/images/"
UA = "ZentraWallpaperPipeline/1.0 (theme wallpapers; contact via repo)"
REPO = Path(__file__).resolve().parents[1]
OUT_DIR = REPO / "frontend" / "public" / "wallpapers"
RAW_DIR = REPO / "tools" / ".wallpaper-cache"

DESKTOP = (1920, 1080)
PORTRAIT = (1080, 2340)

# Scenes whose subject sits centre-frame. A landscape crop of these loses the
# subject entirely on a phone, so they get a second hand-cropped portrait file.
PORTRAIT_THEMES = {"forest", "frost", "nature"}

# Hosts that serve a watermarked preview rather than the original file. These
# come back as ordinary `large` search hits and look fine in a thumbnail, so
# they have to be rejected by host or the shipped asset carries someone else's
# logo across it.
BLOCKED_HOSTS = (
    "cdn.stocksnap.io",
    "pngtree.com",
    "img.pngtree.com",
    "4pexels.com",
    "shutterstock",
    "alamy",
    "istockphoto",
    "gettyimages",
    "dreamstime",
    "123rf",
    "depositphotos",
    "canstockphoto",
    "enviropixel",
    "wallpapercave",
    "wallpaperaccess",
)

# Artwork and line drawings are not atmospheres: a painted diner is not a neon
# city, and a rendered scene carries baked-in light that fights the theme tint.
BLOCKED_WORDS = (
    "illustration",
    "illustrated",
    "drawing",
    "drawn",
    "painting",
    "painted",
    "render",
    "rendered",
    "artwork",
    "art ",
    "clipart",
    "vector",
    "sketch",
    "engraving",
    "etching",
    "lithograph",
    "woodcut",
    "aquatint",
    "drawing",
    "photogravure",
    "still life",
    "still-life",
    "cartoon",
    "comic",
    "poster",
    "logo",
    "sign",
    "text",
    "screenshot",
    "scan",
    "page",
    "cover",
    "album",
    "book",
    "title",
    "quote",
    "wallpaper hd",
    "wallpaper 4k",
    "background hd",
    "enviropixel",
    "map",
    "diagram",
    "chart",
    "portrait",
    "selfie",
    "face",
)


@dataclass
class Plan:
    theme: str
    queries: list[str]
    focal: str
    tint: str
    # How much the image is pushed down so foreground text stays legible.
    # Dark themes need almost nothing; light themes need a real scrim.
    scrim: float = 0.55
    max_download_mb: float = 14.0
    # Minimum luma spread of the source. Fog and empty skies sit near 0 and
    # render as a grey card; real scenes with a subject sit well above 20.
    min_spread: float = 20.0
    # A specific Openverse id to use instead of searching. Set once a candidate
    # has been chosen by eye, so re-runs reproduce the same asset.
    pin: str | None = None
    reject: list[str] = field(default_factory=list)


TRANSIENT = (
    urllib.error.URLError,
    TimeoutError,
    http.client.RemoteDisconnected,
    http.client.IncompleteRead,
    ConnectionError,
)


def http_get(url: str, timeout: int = 45, attempts: int = 4) -> bytes:
    """Fetch with backoff. The upstream host drops connections under a long
    sequential crawl, and anonymous clients get 401 once the rate limiter
    decides they are hammering it — both are worth waiting out."""
    last: Exception | None = None
    for attempt in range(attempts):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except urllib.error.HTTPError as exc:
            if exc.code not in (401, 429, 500, 502, 503):
                raise
            last = exc
            time.sleep(3.0 * (attempt + 1))
        except TRANSIENT as exc:
            last = exc
            time.sleep(1.5 * (attempt + 1))
    raise last if last else RuntimeError(f"unreachable: {url}")


def search(query: str, page_size: int = 20) -> list[dict]:
    """One Openverse page. Any transient failure returns nothing rather than aborting."""
    params = urllib.parse.urlencode(
        {
            "q": query,
            # cc0/pdm carry no obligations at all; `by` requires attribution,
            # which is recorded per file in the licence inventory. `by-sa` is
            # deliberately excluded — share-alike would reach the whole bundle.
            "license": "cc0,pdm,by",
            "size": "large",
            "page_size": str(page_size),
            "mature": "false",
        }
    )
    url = f"{API}?{params}"
    try:
        payload = json.loads(http_get(url, timeout=40).decode("utf-8"))
    except (*TRANSIENT, json.JSONDecodeError, OSError) as exc:
        print(f"    search failed for {query!r}: {exc}", file=sys.stderr)
        return []
    return payload.get("results", [])


def usable(item: dict, plan: Plan) -> str | None:
    """Return a rejection reason, or None when the candidate may be downloaded."""
    w, h = item.get("width") or 0, item.get("height") or 0
    if w < DESKTOP[0] or h < 800:
        return f"too small ({w}x{h})"
    # Wallpapers are letterboxed by CSS, so a very tall or very wide source
    # loses most of itself to the crop.
    ratio = w / h
    if not (1.2 <= ratio <= 2.6):
        return f"aspect {ratio:.2f}"

    url = item.get("url") or ""
    # Some providers report the real byte size, which avoids pulling a 30 MB
    # TIFF only to reject it after the download.
    reported = item.get("filesize")
    if reported and reported > plan.max_download_mb * 1024 * 1024:
        return f"reported size {reported / 1e6:.0f} MB"
    host = urllib.parse.urlparse(url).netloc.lower()
    if any(bad in host for bad in BLOCKED_HOSTS):
        return f"watermarked host {host}"
    if not url.lower().split("?")[0].endswith((".jpg", ".jpeg", ".png", ".webp")):
        return "unsupported extension"

    # Cheap title+tag pass first; the description screen runs in describe().
    tags = " ".join(t.get("name", "") for t in (item.get("tags") or []))
    return screened_out(f"{text_of(item, 'title')} {tags}".lower(), plan)


def text_of(item: dict, field_name: str) -> str:
    raw = item.get(field_name)
    if isinstance(raw, list):
        raw = " ".join(str(v) for v in raw)
    # Titles are sometimes HTML scraped from the host page, and a book cover
    # titled "…There Are No Barriers…" otherwise slips past a scene query.
    return re.sub(r"<[^>]+>", " ", str(raw or ""))


def screened_out(text: str, plan: Plan) -> str | None:
    for word in BLOCKED_WORDS:
        if word in text:
            return f"says {word.strip()!r}"
    for word in plan.reject:
        if word.lower() in text:
            return f"plan rejects {word.strip()!r}"
    return None


def describe(item: dict) -> str:
    """Full text for a candidate, including the description.

    The search payload carries only a title and tags, and those lie often enough
    that a 19th-century engraving titled "Boys bathing river playing fields" gets
    picked for a night-meadow wallpaper. The detail endpoint has the description,
    so shortlisted candidates are re-screened with it.
    """
    parts = [text_of(item, "title")]
    parts += [t.get("name", "") for t in (item.get("tags") or [])]
    url = item.get("detail_url")
    if url:
        try:
            detail = json.loads(http_get(url, timeout=30).decode("utf-8"))
            parts.append(text_of(detail, "description"))
            parts.append(text_of(detail, "attribution"))
        except (*TRANSIENT, json.JSONDecodeError, OSError):
            pass  # best effort; the title screen already ran
    return " ".join(p for p in parts if p).lower()


def pick(plan: Plan, seen: set[str]) -> dict | None:
    """Resolve the plan's pinned candidate, else walk the queries in order.

    A pin exists because relevance search is unreliable: it answered "green
    grass field" with a laptop sitting on grass. Once a candidate has been
    chosen by eye it is recorded by id so re-runs are reproducible.
    """
    if plan.pin:
        url = f"{API}{plan.pin}/"
        try:
            item = json.loads(http_get(url, timeout=40).decode("utf-8"))
        except (*TRANSIENT, json.JSONDecodeError, OSError) as exc:
            print(f"    pinned id unreachable ({exc}); falling back to search")
        else:
            reason = usable(item, plan)
            if reason:
                print(f"    pinned id rejected: {reason}; falling back to search")
            else:
                print(f"    using pinned {plan.pin}: {text_of(item, 'title')[:70]}")
                return item

    for query in plan.queries:
        for item in search(query):
            if item.get("id") in seen:
                continue
            reason = usable(item, plan)
            if reason:
                continue
            reason = screened_out(describe(item), plan)
            if reason:
                print(f"    skip {item['id']}: {reason}")
                seen.add(item["id"])
                continue
            print(f"    picked {item['id']} from {query!r}: {text_of(item, 'title')[:70]}")
            seen.add(item["id"])
            return item
        time.sleep(0.4)
    return None


def download(item: dict, plan: Plan, limit_mb: float) -> Path:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    dest = RAW_DIR / f"{plan.theme}.bin"
    data = http_get(item["url"], timeout=90)
    if len(data) > limit_mb * 1024 * 1024:
        raise RuntimeError(f"{plan.theme}: {len(data) / 1e6:.1f} MB exceeds {limit_mb} MB")
    dest.write_bytes(data)
    return dest


def open_image(path: Path) -> Image.Image:
    img = Image.open(path)
    if img.mode != "RGB":
        img = img.convert("RGB")
    return img


def compose(src: Image.Image, size: tuple[int, int], scrim: float) -> Image.Image:
    """Cover-crop to `size`, darken for legibility, and trim the source's noise.

    Every wallpaper sits behind body text through a scrim already, so the extra
    darkening here is deliberately light — enough to stop a bright sky fighting
    the shell, not enough to turn the image into a grey card.
    """
    img = ImageOps.fit(src, size, method=Image.LANCZOS, centering=(0.5, 0.45))
    if scrim > 0:
        img = Image.blend(img, Image.new("RGB", size, (0, 0, 0)), scrim)
    # A touch of blur hides JPEG mush and low-res sources at 1080p.
    return img.filter(ImageFilter.GaussianBlur(radius=0.4))


def save_webp(img: Image.Image, dest: Path, quality: int = 72) -> int:
    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, "WEBP", quality=quality, method=6)
    return dest.stat().st_size


def contrast(img: Image.Image) -> float:
    """RMS spread of luma. A near-flat frame has almost none.

    Fog, empty sky and blurred gradients are technically valid photos that
    render as a grey rectangle behind the shell, so flat candidates are
    rejected in favour of one with an actual subject.
    """
    small = img.convert("L").resize((160, 90), Image.BILINEAR)
    hist = small.histogram()
    total = sum(hist)
    mean = sum(i * n for i, n in enumerate(hist)) / total
    return (sum(n * (i - mean) ** 2 for i, n in enumerate(hist)) / total) ** 0.5


def build(plan: Plan, item: dict, seen: set[str]) -> list[dict]:
    raw = download(item, plan, plan.max_download_mb)
    src = open_image(raw)

    landscape = compose(src, DESKTOP, plan.scrim)
    # Judge what actually ships, not the source. A wide source with a huge empty
    # sky passes a check on the original but crops to a blank rectangle.
    spread = contrast(landscape)
    if spread < plan.min_spread:
        raise RuntimeError(
            f"{plan.theme}: crop is too flat (spread {spread:.1f} < {plan.min_spread})"
        )
    written: list[dict] = []

    size = save_webp(landscape, OUT_DIR / f"{plan.theme}.webp")
    written.append(
        {
            "file": f"{plan.theme}.webp",
            "width": DESKTOP[0],
            "height": DESKTOP[1],
            "bytes": size,
            "kind": "landscape",
        }
    )
    print(f"    {plan.theme}.webp  {size / 1024:.0f} KB")

    if plan.theme in PORTRAIT_THEMES:
        # Re-crop from the original rather than the landscape: scaling a 1080-tall
        # crop down to 2340 would be a blurry upscale.
        portrait = compose(src, PORTRAIT, plan.scrim)
        pspread = contrast(portrait)
        if pspread < plan.min_spread:
            raise RuntimeError(
                f"{plan.theme}: portrait crop is too flat (spread {pspread:.1f})"
            )
        psize = save_webp(portrait, OUT_DIR / f"{plan.theme}-portrait.webp")
        written.append(
            {
                "file": f"{plan.theme}-portrait.webp",
                "width": PORTRAIT[0],
                "height": PORTRAIT[1],
                "bytes": psize,
                "kind": "portrait",
            }
        )
        print(f"    {plan.theme}-portrait.webp  {psize / 1024:.0f} KB")

    return [
        {
            **entry,
            "theme": plan.theme,
            # Kept so a chosen asset can be pinned back into the plan and
            # rebuilt identically later.
            "openverse_id": item.get("id"),
            "title": item.get("title"),
            "creator": item.get("creator"),
            "creator_url": item.get("creator_url"),
            "license": item.get("license"),
            "license_version": item.get("license_version"),
            "license_url": item.get("license_url"),
            "source_page": item.get("foreign_landing_url"),
            "source_file": item.get("url"),
            "focal": plan.focal,
            "tint": plan.tint,
            "retrieved": time.strftime("%Y-%m-%d"),
        }
        for entry in written
    ]


def read_json(path: Path) -> object:
    # utf-8-sig: the plan has been hand-edited on Windows, where a BOM is easy
    # to introduce, and a BOM is not a licence to fail the whole run.
    return json.loads(path.read_text(encoding="utf-8-sig"))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--plan", default=str(REPO / "tools" / "wallpaper-plan.json"))
    ap.add_argument("--only", action="append", default=[], help="only these theme ids")
    ap.add_argument(
        "--force", action="store_true", help="re-pick themes already in the inventory"
    )
    ap.add_argument("--inventory", default=str(REPO / "tools" / "wallpaper-inventory.json"))
    args = ap.parse_args()

    plans = [Plan(**entry) for entry in read_json(Path(args.plan))]
    if args.only:
        plans = [p for p in plans if p.theme in args.only]

    # Already-fetched themes are skipped unless forced, so a single theme can be
    # re-picked without discarding the other sixteen.
    inv_path = Path(args.inventory)
    existing = read_json(inv_path) if inv_path.exists() else []
    by_file = {row["file"]: row for row in existing}

    seen: set[str] = set()
    failures: list[str] = []
    for plan in plans:
        built = OUT_DIR / f"{plan.theme}.webp"
        if built.exists() and not args.force:
            # Idempotent by default. Relevance search is not reproducible: a
            # re-run will happily swap a chosen night skyline for a rock cliff,
            # so replacing a file that is already on disk has to be asked for.
            print(f"[{plan.theme}] already built, skipping (use --force to replace)")
            continue
        print(f"[{plan.theme}]")
        # A candidate can still fail the flatness check after download, so walk
        # the whole candidate list rather than accepting the first usable one.
        ok = False
        rejected: list[str] = []
        for _ in range(8):
            item = pick(plan, seen)
            if item is None:
                break
            try:
                for row in build(plan, item, seen):
                    by_file[row["file"]] = row
                ok = True
                break
            except (*TRANSIENT, RuntimeError, OSError) as exc:
                rejected.append(str(exc))
                print(f"    rejected: {exc}", file=sys.stderr)
                time.sleep(0.6)
        if not ok:
            for line in rejected:
                print(f"    last failure: {line}", file=sys.stderr)
            print("    NO USABLE CANDIDATE", file=sys.stderr)
            failures.append(plan.theme)

    inv_path.parent.mkdir(parents=True, exist_ok=True)
    inv_path.write_text(
        json.dumps(sorted(by_file.values(), key=lambda r: r["file"]), indent=2, ensure_ascii=False),
        encoding="utf-8",
    )

    print(f"\nwrote {len(by_file)} files, inventory -> {inv_path}")
    if failures:
        print("failed themes: " + ", ".join(failures), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())