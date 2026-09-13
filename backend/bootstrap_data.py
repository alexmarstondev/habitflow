"""One-time safe bootstrap of the persistent data file.

Intended to run as a Railway pre-deploy command (`python -m backend.bootstrap_data`)
before the application starts. Guarantees:

- An existing ``habitflow_data.json`` is NEVER overwritten, modified, or deleted.
- Seeding happens only from the seed file shipped inside the image, and only
  into an EMPTY data directory.
- The seed is validated as JSON before copying; the staged copy is verified
  against the source SHA-256 before installation and re-verified afterwards.
- Installation is atomic and collision-safe via ``os.link`` (no-clobber).
- The script never generates data; it either installs the exact seed bytes or
  fails safely with a non-zero exit code.
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
from pathlib import Path

def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def resolve_seed_file() -> Path:
    """Resolve at call time so deployments/tests can control it via env."""
    return Path(os.getenv("HABITFLOW_SEED_FILE", "/app/seed/habitflow_data.json"))


def validate_store(path: Path) -> None:
    with open(path, "r", encoding="utf-8") as handle:
        raw = json.load(handle)
    if not isinstance(raw, dict) or not isinstance(raw.get("users"), dict):
        raise RuntimeError(f"Invalid store structure: {path}")


def main() -> int:
    seed_file = resolve_seed_file()
    data_dir = Path(os.getenv("HABITFLOW_DATA_DIR", "/data")).expanduser()
    target = data_dir / "habitflow_data.json"

    if target.exists():
        try:
            validate_store(target)
        except (OSError, json.JSONDecodeError) as error:
            print(
                f"[BOOTSTRAP] FATAL: existing data file is invalid and will "
                f"NOT be touched: {target} ({error})",
                file=sys.stderr,
            )
            return 1
        print(
            f"[BOOTSTRAP] Existing data file preserved: "
            f"path={target} size={target.stat().st_size} "
            f"sha256={sha256_of(target)}"
        )
        return 0

    if not seed_file.exists():
        print(
            f"[BOOTSTRAP] FATAL: no existing data file and seed is missing: {seed_file}",
            file=sys.stderr,
        )
        return 1

    if data_dir.is_dir():
        entries = sorted(
            entry.name
            for entry in data_dir.iterdir()
            if entry.name != "lost+found"
        )
    else:
        entries = []

    if entries:
        print(
            "[BOOTSTRAP] FATAL: refusing to seed a non-empty data directory "
            f"({data_dir}) containing: {entries}",
            file=sys.stderr,
        )
        return 2

    try:
        validate_store(seed_file)
    except (OSError, json.JSONDecodeError) as error:
        print(
            f"[BOOTSTRAP] FATAL: seed file is not a valid store: {seed_file} ({error})",
            file=sys.stderr,
        )
        return 1
    source_sha = sha256_of(seed_file)

    data_dir.mkdir(parents=True, exist_ok=True)
    temporary = data_dir / "habitflow_data.bootstrap.tmp"

    with open(seed_file, "rb") as src, open(temporary, "wb") as dst:
        dst.write(src.read())
        dst.flush()
        os.fsync(dst.fileno())

    if sha256_of(temporary) != source_sha:
        raise RuntimeError("Bootstrap staging failed hash verification.")

    try:
        os.link(temporary, target)
    except FileExistsError:
        print(
            f"[BOOTSTRAP] Data file appeared concurrently; preserved as-is: {target}"
        )
        temporary.unlink(missing_ok=True)
        return 0

    temporary.unlink(missing_ok=True)

    try:
        directory_fd = os.open(data_dir, os.O_RDONLY)
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)
    except OSError:
        pass

    installed_sha = sha256_of(target)
    if installed_sha != source_sha:
        raise RuntimeError("Installed data file does not match seed hash.")

    print(
        f"[BOOTSTRAP] Seeded data file: path={target} "
        f"size={target.stat().st_size} sha256={installed_sha}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
