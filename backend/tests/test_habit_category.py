"""Habit categories live server-side (not in one browser's localStorage):
create → list → patch → list must round-trip the value, and a patch without
the field must leave the stored category alone."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

import backend.main as habitflow


TEST_BOT_TOKEN = "7000000001:TESTTOKEN-fake-for-tests-only"


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("DEBUG", "true")
    monkeypatch.setenv("BOT_TOKEN", TEST_BOT_TOKEN)
    monkeypatch.setenv("SUPER_ADMIN_IDS", "42")
    return TestClient(__import__("backend.api", fromlist=["app"]).app)


@pytest.fixture()
def authed(client):
    def _make(email="cat@example.com"):
        response = client.post("/api/auth/register", json={
            "email": email, "password": "strongpass123", "display_name": "Cat"})
        assert response.status_code == 200
        return client
    return _make


def _clear():
    habitflow.data["users"] = {}
    habitflow.data.get("sessions", {}).clear()


def test_category_roundtrip(authed):
    _clear()
    api = authed()

    created = api.post("/api/habits", json={"name": "Read 20m", "category": "learning"})
    assert created.status_code == 200
    habit_id = created.json()["id"]

    listing = api.get("/api/habits").json()["habits"]
    row = next(h for h in listing if h["id"] == habit_id)
    assert row["category"] == "learning"

    # patch swaps the category and echoes it back
    patched = api.patch(f"/api/habits/{habit_id}", json={"category": "health"})
    assert patched.status_code == 200
    assert patched.json()["habit"]["category"] == "health"

    listing = api.get("/api/habits").json()["habits"]
    row = next(h for h in listing if h["id"] == habit_id)
    assert row["category"] == "health"

    # a patch without the field must not clobber the stored value
    renamed = api.patch(f"/api/habits/{habit_id}", json={"name": "Read 30m"})
    assert renamed.status_code == 200
    listing = api.get("/api/habits").json()["habits"]
    row = next(h for h in listing if h["id"] == habit_id)
    assert row["category"] == "health" and row["name"] == "Read 30m"


def test_category_defaults_to_empty(authed):
    _clear()
    api = authed()

    created = api.post("/api/habits", json={"name": "Water"})
    assert created.status_code == 200
    habit_id = created.json()["id"]

    listing = api.get("/api/habits").json()["habits"]
    row = next(h for h in listing if h["id"] == habit_id)
    assert row["category"] == ""
