"""Radio proxy: allowlist, passthrough, and honest failures.

Every test monkeypatches the two upstream helpers, so the suite never
touches the network — a green run must not depend on SomaFM being up.
"""
from __future__ import annotations

import io
import re

from fastapi.testclient import TestClient

from backend import api as api_module
from backend.api import RADIO_STATIONS, app


def _client() -> TestClient:
    return TestClient(app)


def test_unknown_station_is_404_on_both_endpoints():
    client = _client()
    assert client.get("/api/radio/stream/nope").status_code == 404
    assert client.get("/api/radio/nowplaying/nope").status_code == 404


def test_path_traversal_and_junk_never_reach_the_upstream():
    client = _client()
    for junk in ["..%2F..%2Fetc", "GROOVESALAD", "groovesalad-128-mp3", "a.b"]:
        assert client.get(f"/api/radio/stream/{junk}").status_code == 404, junk
        assert client.get(f"/api/radio/nowplaying/{junk}").status_code == 404, junk


def test_allowlist_ids_are_url_safe_and_unique():
    assert RADIO_STATIONS, "allowlist must not be empty"
    assert len(RADIO_STATIONS) == len(set(RADIO_STATIONS))
    for station in RADIO_STATIONS:
        assert re.fullmatch(r"[a-z0-9]+", station), station


def test_nowplaying_returns_the_upstream_payload(monkeypatch):
    monkeypatch.setattr(
        api_module,
        "_radio_fetch_songs",
        lambda url: {"songs": [{"title": "Jelly Dub", "artist": "Coppe"}]},
    )
    response = _client().get("/api/radio/nowplaying/groovesalad")
    assert response.status_code == 200
    assert response.json()["songs"][0]["title"] == "Jelly Dub"


def test_nowplaying_upstream_failure_is_a_502_not_a_crash(monkeypatch):
    def boom(url: str) -> dict:
        raise OSError("offline")

    monkeypatch.setattr(api_module, "_radio_fetch_songs", boom)
    assert _client().get("/api/radio/nowplaying/fluid").status_code == 502


def test_nowplaying_rejects_non_object_payloads(monkeypatch):
    # Only fake the socket: the REAL helper must do the parsing and reject a
    # JSON array with an honest 502 instead of leaking it to clients.
    class FakeResponse(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *exc):
            self.close()
            return False

    monkeypatch.setattr(
        api_module.urllib.request,
        "urlopen",
        lambda url, timeout=0: FakeResponse(b"[1, 2, 3]"),
    )
    assert _client().get("/api/radio/nowplaying/fluid").status_code == 502


def test_stream_pumps_upstream_bytes_as_audio(monkeypatch):
    fake = io.BytesIO(b"ID3fake-mp3-bytes")
    monkeypatch.setattr(api_module, "_radio_open_stream", lambda url: fake)
    response = _client().get("/api/radio/stream/groovesalad")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("audio/mpeg")
    assert response.headers.get("cache-control") == "no-store"
    assert response.content == b"ID3fake-mp3-bytes"
    assert fake.closed, "the upstream socket must be closed after the pump"


def test_stream_upstream_failure_is_a_502(monkeypatch):
    def boom(url: str):
        raise OSError("offline")

    monkeypatch.setattr(api_module, "_radio_open_stream", boom)
    assert _client().get("/api/radio/stream/fluid").status_code == 502
