"""Bootstrap safety: the mechanism protecting production data at startup."""
from __future__ import annotations

import hashlib
import json

import pytest

from backend import bootstrap_data


def run_bootstrap(data_dir, seed_file=None):
    original_data = bootstrap_data.__dict__.get("_", None)
    import os

    old_dir = os.environ.get("HABITFLOW_DATA_DIR")
    old_seed = os.environ.get("HABITFLOW_SEED_FILE")
    os.environ["HABITFLOW_DATA_DIR"] = str(data_dir)
    if seed_file is not None:
        os.environ["HABITFLOW_SEED_FILE"] = str(seed_file)
    try:
        return bootstrap_data.main()
    finally:
        if old_dir is None:
            os.environ.pop("HABITFLOW_DATA_DIR", None)
        else:
            os.environ["HABITFLOW_DATA_DIR"] = old_dir
        if old_seed is None:
            os.environ.pop("HABITFLOW_SEED_FILE", None)
        else:
            os.environ["HABITFLOW_SEED_FILE"] = old_seed
    _ = original_data


@pytest.fixture()
def seed(tmp_path):
    seed_file = tmp_path / "seed.json"
    payload = {"version": 3, "users": {"1": {"habits": [], "days": {}}}, "groups": {}}
    seed_file.write_text(json.dumps(payload), encoding="utf-8")
    return seed_file


def test_seeds_empty_directory(tmp_path, seed):
    target_dir = tmp_path / "data"
    assert run_bootstrap(target_dir, seed) == 0

    installed = target_dir / "habitflow_data.json"
    assert installed.exists()
    assert hashlib.sha256(installed.read_bytes()).hexdigest() == \
        hashlib.sha256(seed.read_bytes()).hexdigest()
    # staging file cleaned up
    assert not (target_dir / "habitflow_data.bootstrap.tmp").exists()


def test_never_overwrites_existing_valid_file(tmp_path, seed):
    target_dir = tmp_path / "data"
    target_dir.mkdir()
    existing = target_dir / "habitflow_data.json"
    existing_payload = {"version": 3, "users": {"999": {"habits": [], "days": {}}}, "groups": {}}
    existing.write_text(json.dumps(existing_payload), encoding="utf-8")
    before = existing.read_bytes()

    assert run_bootstrap(target_dir, seed) == 0
    assert existing.read_bytes() == before  # untouched byte-for-byte


def test_refuses_non_empty_directory_without_data_file(tmp_path, seed):
    target_dir = tmp_path / "data"
    target_dir.mkdir()
    (target_dir / "mystery.bin").write_bytes(b"?")

    assert run_bootstrap(target_dir, seed) == 2
    assert not (target_dir / "habitflow_data.json").exists()


def test_lost_and_found_is_tolerated(tmp_path, seed):
    """Linux ext4 volumes contain lost+found; it must not block seeding."""
    target_dir = tmp_path / "data"
    target_dir.mkdir()
    (target_dir / "lost+found").mkdir()

    assert run_bootstrap(target_dir, seed) == 0
    assert (target_dir / "habitflow_data.json").exists()


def test_corrupt_target_fails_without_touching_it(tmp_path, seed):
    target_dir = tmp_path / "data"
    target_dir.mkdir()
    corrupt = target_dir / "habitflow_data.json"
    corrupt.write_text("{not json", encoding="utf-8")

    assert run_bootstrap(target_dir, seed) == 1
    assert corrupt.read_text(encoding="utf-8") == "{not json"


def test_missing_seed_in_empty_dir_is_fatal(tmp_path):
    target_dir = tmp_path / "data"
    missing_seed = tmp_path / "nope.json"
    assert run_bootstrap(target_dir, missing_seed) == 1
    assert not (target_dir / "habitflow_data.json").exists()


def test_invalid_seed_json_rejected(tmp_path):
    bad_seed = tmp_path / "bad.json"
    bad_seed.write_text("{broken", encoding="utf-8")
    target_dir = tmp_path / "data"
    assert run_bootstrap(target_dir, bad_seed) == 1


def test_concurrent_install_preserves_winner(tmp_path, seed):
    """If another process installs between check and link, we keep theirs."""
    target_dir = tmp_path / "data"
    target_dir.mkdir()
    target = target_dir / "habitflow_data.json"

    original_link = __import__("os").link

    def racing_link(src, dst):
        # simulate a competing writer winning just before us
        dst.write_bytes(b'{"version":3,"users":{"winner":{}}}')
        raise FileExistsError(dst)

    import os as os_mod
    os_mod.link = racing_link
    try:
        assert run_bootstrap(target_dir, seed) == 0
    finally:
        os_mod.link = original_link

    assert b"winner" in target.read_bytes()


# ---------------------------------------------------------------------------
# Store metadata self-healing (regression: a corrupt .habitflow_store.json
# used to make EVERY save_data raise forever -> silent total persistence loss)
# ---------------------------------------------------------------------------

def test_corrupt_store_metadata_self_heals(tmp_path, monkeypatch):
    import backend.main as habitflow

    bad = tmp_path / ".habitflow_store.json"
    bad.write_text('{"store_id": "corrupt-truncated', encoding="utf-8")
    monkeypatch.setattr(habitflow, "DATA_METADATA_FILE", bad)

    metadata = habitflow.ensure_store_metadata()

    assert isinstance(metadata.get("store_id"), str) and metadata["store_id"]
    # The file on disk is now valid JSON with a fresh store id.
    reloaded = json.loads(bad.read_text(encoding="utf-8"))
    assert reloaded["store_id"] == metadata["store_id"]


def test_missing_store_metadata_is_created(tmp_path, monkeypatch):
    import backend.main as habitflow

    missing = tmp_path / ".habitflow_store.json"
    monkeypatch.setattr(habitflow, "DATA_METADATA_FILE", missing)

    metadata = habitflow.ensure_store_metadata()

    assert missing.exists()
    assert isinstance(metadata.get("store_id"), str)
