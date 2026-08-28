"""Backward-compatible add-ons: goal checklists and habit icon/color.

Existing goals/habits must keep working exactly as before when the new
optional fields are absent.
"""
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
    _clear()
    resp = client.post("/api/auth/register", json={
        "email": "hooks@example.com", "password": "strongpass123",
        "display_name": "Hooks"})
    assert resp.status_code == 200
    return client


def _clear():
    habitflow.data["users"] = {}
    habitflow.data.get("sessions", {}).clear()


def test_legacy_goal_unchanged_without_checklist(client, authed):
    api = authed
    goal = api.post("/api/goals", json={"title": "Read 12 books", "target_value": 12, "unit": "کتاب"})
    assert goal.status_code == 200
    goal_id = goal.json()["id"]
    assert "checklist" not in goal.json() or not goal.json().get("checklist")

    patched = api.patch(f"/api/goals/{goal_id}", json={"value": 6})
    assert patched.status_code == 200
    rows = api.get("/api/goals").json()["goals"]
    row = next(r for r in rows if r["id"] == goal_id)
    assert row["progress_pct"] == 50
    assert row["done"] is False
    assert row["checklist_total"] == 0


def test_checklist_goal_progress_and_toggle(client, authed):
    api = authed
    goal = api.post("/api/goals", json={
        "title": "Launch side project", "target_value": 100,
        "checklist": ["Finish basics", "Build prototype", "Ship to production"],
        "icon": "🚀", "color": "#38bdf8"})
    assert goal.status_code == 200
    goal_id = goal.json()["id"]
    assert goal.json()["icon"] == "🚀"
    assert goal.json()["color"] == "#38bdf8"
    assert len(goal.json()["checklist"]) == 3

    rows = api.get("/api/goals").json()["goals"]
    row = next(r for r in rows if r["id"] == goal_id)
    assert row["progress_pct"] == 0
    assert row["checklist_total"] == 3
    assert row["checklist_done"] == 0

    # toggle first item
    toggled = api.patch(f"/api/goals/{goal_id}/checklist", json={"index": 0})
    assert toggled.status_code == 200
    assert toggled.json()["checklist_done"] == 1
    assert toggled.json()["progress_pct"] == 33

    # toggle all -> done
    for i in (1, 2):
        api.patch(f"/api/goals/{goal_id}/checklist", json={"index": i})
    rows = api.get("/api/goals").json()["goals"]
    row = next(r for r in rows if r["id"] == goal_id)
    assert row["done"] is True
    assert row["progress_pct"] == 100

    # invalid index
    bad = api.patch(f"/api/goals/{goal_id}/checklist", json={"index": 99})
    assert bad.status_code == 404


def test_habit_icon_color_roundtrip(client, authed):
    api = authed
    created = api.post("/api/habits", json={
        "name": "Morning run", "schedule": {"type": "daily"},
        "icon": "running", "color": "#22c6a0"})
    assert created.status_code == 200
    habit_id = created.json()["id"]

    rows = api.get("/api/habits").json()["habits"]
    row = next(r for r in rows if r["id"] == habit_id)
    assert row["icon"] == "running"
    assert row["color"] == "#22c6a0"

    updated = api.patch(f"/api/habits/{habit_id}", json={"icon": "dumbbell", "color": "#a78bfa"})
    assert updated.status_code == 200
    rows = api.get("/api/habits").json()["habits"]
    row = next(r for r in rows if r["id"] == habit_id)
    assert row["icon"] == "dumbbell"
    assert row["color"] == "#a78bfa"


def test_legacy_habit_unchanged_without_icon_color(client, authed):
    api = authed
    created = api.post("/api/habits", json={"name": "Legacy habit", "schedule": {"type": "daily"}})
    assert created.status_code == 200
    rows = api.get("/api/habits").json()["habits"]
    row = next(r for r in rows if r["id"] == created.json()["id"])
    assert row.get("icon", "") == ""
    assert row.get("color", "") == ""


