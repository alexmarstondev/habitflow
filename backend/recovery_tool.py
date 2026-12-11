from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Any


class RecoveryError(RuntimeError):
    pass


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def summarize(path: Path) -> dict[str, Any]:
    if not path.is_file():
        raise RecoveryError(f"Recovery source is not a file: {path}")
    try:
        with path.open("r", encoding="utf-8") as file:
            payload = json.load(file)
    except (OSError, json.JSONDecodeError) as error:
        raise RecoveryError(f"Recovery source is not valid JSON: {path}") from error
    if not isinstance(payload, dict) or not isinstance(payload.get("users"), dict):
        raise RecoveryError("Recovery source does not contain a valid users object.")

    users = payload["users"]
    habits = 0
    days = 0
    for user in users.values():
        if not isinstance(user, dict):
            raise RecoveryError("Recovery source contains an invalid user record.")
        user_habits = user.get("habits", [])
        user_days = user.get("days", {})
        if not isinstance(user_habits, list) or not isinstance(user_days, dict):
            raise RecoveryError("Recovery source contains an invalid user schema.")
        for habit in user_habits:
            if not isinstance(habit, dict) or not habit.get("id") or not isinstance(habit.get("name", ""), str):
                raise RecoveryError("Recovery source contains an invalid habit record.")
        for day_key, day in user_days.items():
            if not isinstance(day_key, str) or not isinstance(day, dict):
                raise RecoveryError("Recovery source contains an invalid day record.")
        habits += len(user_habits)
        days += len(user_days)

    return {
        "path": str(path.resolve()),
        "size": path.stat().st_size,
        "sha256": sha256(path),
        "version": payload.get("version"),
        "users": len(users),
        "habits": habits,
        "days": days,
    }


def print_report(label: str, summary: dict[str, Any]) -> None:
    print(
        f"{label}: path={summary['path']} size={summary['size']} "
        f"sha256={summary['sha256']} version={summary['version']} "
        f"users={summary['users']} habits={summary['habits']} days={summary['days']}"
    )


def make_source_backup(source: Path, recovery_dir: Path) -> Path:
    recovery_dir.mkdir(parents=True, exist_ok=False)
    backup = recovery_dir / f"{source.stem}.recovery.{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}{source.suffix}"
    shutil.copy2(source, backup)
    if sha256(source) != sha256(backup):
        raise RecoveryError("Source backup hash verification failed.")
    return backup


def recover(source: Path, destination: Path, recovery_dir: Path) -> None:
    source_summary = summarize(source)
    if destination.exists():
        raise RecoveryError(f"Refusing recovery because destination already exists: {destination}")
    backup = make_source_backup(source, recovery_dir)
    print_report("SOURCE", source_summary)
    print(f"SOURCE_BACKUP: path={backup.resolve()} sha256={sha256(backup)}")

    destination.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile("wb", dir=destination.parent, delete=False) as temporary:
        temporary_path = Path(temporary.name)
        with source.open("rb") as source_file:
            shutil.copyfileobj(source_file, temporary)
        temporary.flush()
        os.fsync(temporary.fileno())

    try:
        if sha256(source) != source_summary["sha256"] or sha256(source) != sha256(temporary_path):
            raise RecoveryError("Temporary recovery copy hash verification failed.")
        try:
            # hardlink_to(target) links AT self, so the link must be created at
            # the destination, pointing at the verified temp file. The reversed
            # order links the temp file to a not-yet-existing destination and
            # always fails with FileNotFoundError.
            destination.hardlink_to(temporary_path)
        except FileExistsError as error:
            raise RecoveryError(f"Refusing recovery because destination appeared during copy: {destination}") from error
        temporary_path.unlink()
        # Writable handle: fsync/FlushFileBuffers fails with EBADF on a
        # read-only descriptor (Windows), which aborted every recovery.
        with destination.open("r+b") as installed:
            os.fsync(installed.fileno())
    except Exception:
        temporary_path.unlink(missing_ok=True)
        raise

    destination_summary = summarize(destination)
    if source_summary["sha256"] != destination_summary["sha256"]:
        raise RecoveryError("Destination validation hash does not match source.")
    if any(source_summary[key] != destination_summary[key] for key in ("users", "habits", "days")):
        raise RecoveryError("Destination validation counts do not match source.")
    print_report("DESTINATION", destination_summary)


def main() -> int:
    parser = argparse.ArgumentParser(description="Explicit, non-automatic HabitFlow data recovery.")
    parser.add_argument("--source", type=Path, required=True, help="Explicit JSON recovery source")
    parser.add_argument("--destination", type=Path, required=True, help="New destination; must not already exist")
    parser.add_argument("--recovery-dir", type=Path, required=True, help="New directory for source backup; must not exist")
    parser.add_argument("--confirm", action="store_true", help="Perform recovery; without it, only print the dry-run report")
    args = parser.parse_args()

    try:
        source = args.source.resolve()
        destination = args.destination.resolve()
        recovery_dir = args.recovery_dir.resolve()
        source_summary = summarize(source)
        print_report("DRY_RUN_SOURCE", source_summary)
        print(f"DRY_RUN_DESTINATION: path={destination} exists={destination.exists()}")
        print(f"DRY_RUN_RECOVERY_DIR: path={recovery_dir} exists={recovery_dir.exists()}")
        if destination.exists():
            raise RecoveryError(f"Refusing recovery because destination already exists: {destination}")
        if recovery_dir.exists():
            raise RecoveryError(f"Refusing recovery because recovery directory already exists: {recovery_dir}")
        if not args.confirm:
            print("DRY RUN ONLY: no files were written.")
            return 0
        recover(source, destination, recovery_dir)
        print("RECOVERY COMPLETE: source and destination hashes/counts verified.")
        return 0
    except RecoveryError as error:
        print(f"RECOVERY ABORTED: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
