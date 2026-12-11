"""P0 persistence safety — crash, corruption, backup and concurrency guarantees.

The store is a single JSON file. Everything here defends the one property that
matters for the Alpha: a kill, crash or corrupt write must never be able to
turn live user data into an empty database. Each test pins one guarantee:

- a process killed mid-save leaves a stale ``.tmp`` file that is harmless;
- a corrupted store refuses to start AND keeps the original bytes on disk;
- a missing store in an initialized/production directory never initializes
  empty data;
- every save preserves the previous version as a restorable backup;
- concurrent writers cannot tear the file (the in-process lock serializes);
- ``recovery_tool`` can restore a lost store and refuses destructive reruns.
"""
from __future__ import annotations

import json
import tempfile
import threading
from pathlib import Path

import pytest


@pytest.fixture()
def store(monkeypatch):
    import backend.main as habitflow

    data_dir = Path(tempfile.mkdtemp(prefix="habitflow-safety-")) / "data"
    data_dir.mkdir(exist_ok=True)
    monkeypatch.setattr(habitflow, "DATA_DIR", data_dir)
    monkeypatch.setattr(habitflow, "DATA_FILE", data_dir / "habitflow_data.json")
    monkeypatch.setattr(habitflow, "DATA_BACKUP_FILE", data_dir / "habitflow_data.backup.json")
    monkeypatch.setattr(habitflow, "DATA_METADATA_FILE", data_dir / ".habitflow_store.json")
    monkeypatch.setattr(habitflow, "DATA_INITIALIZED_MARKER", data_dir / ".habitflow_initialized")
    monkeypatch.setattr(habitflow, "data", habitflow.empty_data())
    return habitflow


def _payload(label: str) -> dict:
    return {
        "version": 2,
        "users": {"1": {"display_name": label, "habits": [], "days": {}, "streaks": {}}},
    }


def test_stale_temp_file_from_killed_save_is_harmless(store):
    """A process killed between writing ``.tmp`` and ``os.replace`` leaves a
    partial temp file; the last good store must still load and the next save
    must consume the stale file."""
    habitflow = store
    habitflow.save_data(_payload("before-crash"))

    stale_tmp = habitflow.DATA_FILE.with_suffix(".tmp")
    stale_tmp.write_text('{"users": {"1": {"display_name": "part', encoding="utf-8")

    loaded = habitflow.load_data()
    assert loaded["users"]["1"]["display_name"] == "before-crash"

    habitflow.save_data(_payload("after-restart"))
    assert not stale_tmp.exists(), "the next save must replace the stale temp file"
    reloaded = json.loads(habitflow.DATA_FILE.read_text(encoding="utf-8"))
    assert reloaded["users"]["1"]["display_name"] == "after-restart"


def test_corrupted_store_refuses_to_start_and_keeps_the_bytes(store):
    """Corruption must fail loudly (no silent empty database) while preserving
    the original bytes in place plus a timestamped copy for forensics."""
    habitflow = store
    broken = b'{"users": {"1": {"display_name": "trunc'
    habitflow.DATA_FILE.write_bytes(broken)

    with pytest.raises(RuntimeError, match="corrupted"):
        habitflow.load_data()

    assert habitflow.DATA_FILE.read_bytes() == broken, "the original bytes must not be touched"
    quarantined = list(habitflow.DATA_DIR.glob("habitflow_data.corrupted.*.json"))
    assert len(quarantined) == 1, "corruption must be quarantined as a timestamped copy"
    assert quarantined[0].read_bytes() == broken


def test_missing_store_in_initialized_dir_never_starts_empty(store):
    """If the store vanishes from a directory that was already initialized the
    app must refuse to run instead of serving fresh empty data."""
    habitflow = store
    habitflow.save_data(_payload("precious"))
    habitflow.DATA_FILE.unlink()

    with pytest.raises(RuntimeError, match="missing"):
        habitflow.load_data()


def test_production_empty_dir_refuses_initialization(store):
    """Production (``/data``) defaults to ``ALLOW_NEW_DATA=false``: an empty
    directory must abort startup rather than seed a blank database."""
    habitflow = store
    monkey_allowed = habitflow.ALLOW_NEW_DATA
    habitflow.ALLOW_NEW_DATA = False
    try:
        with pytest.raises(RuntimeError, match="initialization is disabled"):
            habitflow.load_data()
    finally:
        habitflow.ALLOW_NEW_DATA = monkey_allowed


def test_every_save_preserves_the_previous_version(store):
    """``habitflow_data.backup.json`` must hold the version from BEFORE the
    latest save, so a bad write can be rolled back one step."""
    habitflow = store
    habitflow.save_data(_payload("v1"))
    assert not habitflow.DATA_BACKUP_FILE.exists(), "first save has nothing to roll back to"

    habitflow.save_data(_payload("v2"))
    backup = json.loads(habitflow.DATA_BACKUP_FILE.read_text(encoding="utf-8"))
    assert backup["users"]["1"]["display_name"] == "v1"

    habitflow.save_data(_payload("v3"))
    backup = json.loads(habitflow.DATA_BACKUP_FILE.read_text(encoding="utf-8"))
    assert backup["users"]["1"]["display_name"] == "v2"
    assert not habitflow.DATA_FILE.with_suffix(".tmp").exists()


def test_concurrent_saves_cannot_tear_the_store(store):
    """Multiple request threads saving at once must serialize on DATA_LOCK: the
    file is always valid JSON, integrity stays ok and no temp file survives."""
    habitflow = store
    habitflow.save_data(_payload("seed"))
    errors: list[BaseException] = []

    def writer(index: int) -> None:
        try:
            for round_index in range(5):
                payload = _payload(f"thread-{index}-{round_index}")
                habitflow.save_data(payload)
        except BaseException as error:  # noqa: BLE001 - surfaced after join
            errors.append(error)

    threads = [threading.Thread(target=writer, args=(index,)) for index in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert not errors, f"concurrent saves raised: {errors}"
    on_disk = json.loads(habitflow.DATA_FILE.read_text(encoding="utf-8"))
    assert isinstance(on_disk["users"], dict) and on_disk["users"], "store must stay a valid user map"
    assert habitflow.DATA_INTEGRITY == "ok"
    assert habitflow.DATA_LAST_ERROR is None
    assert not habitflow.DATA_FILE.with_suffix(".tmp").exists()


def test_recovery_tool_restores_a_lost_store_and_refuses_overwrites(store):
    """End-to-end backup/restore: recover() rebuilds a lost store with hash
    verification and a source backup, and never clobbers an existing target."""
    from backend import recovery_tool

    habitflow = store
    habitflow.save_data(_payload("restore-me"))
    source = habitflow.DATA_FILE
    original_bytes = source.read_bytes()

    base = Path(tempfile.mkdtemp(prefix="habitflow-recovery-"))
    destination = base / "restored" / "habitflow_data.json"
    recovery_dir = base / "recovery-backup"

    recovery_tool.recover(source, destination, recovery_dir)

    assert destination.read_bytes() == original_bytes, "restored store must match source bytes"
    backups = list(recovery_dir.glob("*.json"))
    assert len(backups) == 1 and backups[0].read_bytes() == original_bytes

    with pytest.raises(recovery_tool.RecoveryError, match="already exists"):
        recovery_tool.recover(source, destination, base / "second-backup")


def test_recovery_tool_rejects_invalid_sources(tmp_path):
    """A truncated/corrupt file must never be used as a recovery source."""
    from backend import recovery_tool

    invalid = tmp_path / "invalid.json"
    invalid.write_text("{broken", encoding="utf-8")

    with pytest.raises(recovery_tool.RecoveryError, match="not valid JSON"):
        recovery_tool.summarize(invalid)
