"""The toggle endpoint's two modes: flip (default) and explicit target state.

`done` is what the frontend's offline queue replays — a request that states
the outcome must be safe to send twice, because the original may have reached
the server before the connection dropped.
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

import backend.main as habitflow


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("DEBUG", "true")
    return TestClient(__import__("backend.api", fromlist=["app"]).app)


@pytest.fixture()
def journey(client):
    """Registered account with one habit and today's key."""
    habitflow.data["users"] = {}
    habitflow.data.get("sessions", {}).clear()
    response = client.post("/api/auth/register", json={
        "email": "toggle@example.com", "password": "strongpass123", "display_name": "Toggle",
    })
    assert response.status_code == 200
    habit = client.post("/api/habits", json={"name": "آب خوردن"}).json()
    board = client.get("/api/dashboard").json()
    return client, str(habit["id"]), board["today"]


def _state(client, habit_id: str) -> bool:
    board = client.get("/api/dashboard").json()
    return bool(next(h["completed"] for h in board["habits"] if h["id"] == habit_id))


def test_done_true_sets_it_and_a_replay_does_not_flip_it_back(journey):
    client, habit_id, today = journey
    first = client.post(f"/api/habits/{habit_id}/toggle", params={"date": today, "done": "true"})
    assert first.status_code == 200 and first.json()["completed"] is True

    # The offline queue may replay a request that had already landed.
    replay = client.post(f"/api/habits/{habit_id}/toggle", params={"date": today, "done": "true"})
    assert replay.status_code == 200 and replay.json()["completed"] is True
    assert _state(client, habit_id) is True


def test_done_false_clears_it_and_a_replay_leaves_it_cleared(journey):
    client, habit_id, today = journey
    client.post(f"/api/habits/{habit_id}/toggle", params={"date": today, "done": "true"})
    cleared = client.post(f"/api/habits/{habit_id}/toggle", params={"date": today, "done": "false"})
    assert cleared.status_code == 200 and cleared.json()["completed"] is False

    replay = client.post(f"/api/habits/{habit_id}/toggle", params={"date": today, "done": "false"})
    assert replay.status_code == 200 and replay.json()["completed"] is False
    assert _state(client, habit_id) is False


def test_without_done_it_still_flips_every_time(journey):
    client, habit_id, today = journey
    assert client.post(f"/api/habits/{habit_id}/toggle",
                       params={"date": today}).json()["completed"] is True
    assert client.post(f"/api/habits/{habit_id}/toggle",
                       params={"date": today}).json()["completed"] is False
    assert _state(client, habit_id) is False


def test_done_cannot_write_a_past_date(journey):
    client, habit_id, _today = journey
    # Any non-today date is read-only, whatever the intent says.
    response = client.post(f"/api/habits/{habit_id}/toggle",
                           params={"date": "2020-01-01", "done": "true"})
    assert response.status_code == 409


def test_done_for_a_deleted_habit_is_404(journey):
    client, _, today = journey
    response = client.post("/api/habits/no-such-habit/toggle", params={"date": today, "done": "true"})
    assert response.status_code == 404
