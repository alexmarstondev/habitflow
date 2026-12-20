"""Google Health connect/sync/disconnect — the Google Fit successor.

Pins the honesty contract: an unconfigured deployment answers 404 and never
hands out a consent URL, the OAuth state is cookie-bound, sync stores exactly
what Google returned and keeps the previous good window on failure (no zeros
standing in for an error), and disconnect forgets tokens *and* data. The HTTP
layers are monkeypatched — nothing here reaches the network.
"""
from __future__ import annotations

import uuid
from time import time
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient

from backend import main as habitflow
from backend.api import (
    GOOGLE_HEALTH_STATE_COOKIE,
    SESSION_COOKIE,
    _create_browser_session,
    app,
)
from backend.services import google_health as gh

CLIENT = "health-client.apps.googleusercontent.com"
SECRET = "health-secret"
TODAY = "2026-12-20"


@pytest.fixture(autouse=True)
def health_env(monkeypatch):
    monkeypatch.delenv("GOOGLE_HEALTH_CLIENT_ID", raising=False)
    monkeypatch.delenv("GOOGLE_HEALTH_CLIENT_SECRET", raising=False)


def _configure(monkeypatch) -> None:
    monkeypatch.setenv("GOOGLE_HEALTH_CLIENT_ID", CLIENT)
    monkeypatch.setenv("GOOGLE_HEALTH_CLIENT_SECRET", SECRET)


def _client() -> tuple[str, TestClient]:
    uid = f"gh-{uuid.uuid4().hex[:12]}"
    habitflow.data.setdefault("users", {})[uid] = {
        "display_name": uid, "habits": [], "days": {}, "focus_sessions": [],
    }
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, _create_browser_session(uid))
    return uid, client


def _mint_state(uid: str, client: TestClient, *, ttl: int = 600) -> str:
    state = uuid.uuid4().hex
    habitflow.data.setdefault("google_health_states", {})[state] = {
        "user_id": uid,
        "expires_at": int(time()) + ttl,
    }
    client.cookies.set(GOOGLE_HEALTH_STATE_COOKIE, state)
    return state


def _connect(uid: str, client: TestClient) -> None:
    habitflow.get_user(uid)["google_health"] = {
        "refresh_token": "refresh-x",
        "access_token": "access-x",
        "expires_at": int(time()) + 3600,
        "scope": gh.SCOPE,
        "connected_at": "2026-12-20T00:00:00+00:00",
    }


# ---------------------------------------------------------------- status / gate

def test_unconfigured_deployment_hides_everything():
    uid, client = _client()
    status = client.get("/api/google-health/status").json()
    assert status == {"configured": False, "connected": False, "synced_at": None,
                      "steps": [], "weight": []}
    connect = client.get("/api/google-health/connect")
    assert connect.status_code == 404
    assert connect.json()["detail"] == gh.MSG_DISABLED
    # Sync is gated too: no stored connection can outlive the configuration.
    _connect(uid, client)
    assert client.post("/api/google-health/sync").status_code == 404


def test_status_reports_connection_and_stored_window(monkeypatch):
    _configure(monkeypatch)
    uid, client = _client()
    _connect(uid, client)
    habitflow.get_user(uid)["google_health_data"] = {
        "synced_at": "2026-12-20T08:00:00+00:00",
        "steps": [{"date": TODAY, "steps": 8000}],
        "weight": [{"date": TODAY, "kg": 70.5}],
    }
    status = client.get("/api/google-health/status").json()
    assert status["configured"] is True
    assert status["connected"] is True
    assert status["synced_at"] == "2026-12-20T08:00:00+00:00"
    assert status["steps"][0]["steps"] == 8000
    assert status["weight"][0]["kg"] == 70.5


def test_auth_modes_reports_the_connection_capability(monkeypatch):
    """One call answers "what is this deployment configured for?"."""
    from backend.api import auth_modes

    assert auth_modes()["google_health"] is False
    _configure(monkeypatch)
    assert auth_modes()["google_health"] is True


def test_anonymous_status_is_401():
    _client()
    assert TestClient(app).get("/api/google-health/status").status_code == 401


# ---------------------------------------------------------------- connect

def test_connect_returns_a_read_only_consent_url(monkeypatch):
    _configure(monkeypatch)
    uid, client = _client()
    response = client.get("/api/google-health/connect")
    assert response.status_code == 200
    url = response.json()["url"]
    parsed = urlparse(url)
    assert parsed.scheme == "https"
    assert parsed.netloc == "accounts.google.com"
    params = parse_qs(parsed.query)
    assert params["client_id"] == [CLIENT]
    assert params["response_type"] == ["code"]
    assert params["access_type"] == ["offline"]       # refresh token for syncs
    assert params["prompt"] == ["consent"]
    assert params["redirect_uri"][0].endswith("/api/google-health/callback")
    scope = params["scope"][0]
    assert "googlehealth.activity_and_fitness.readonly" in scope
    assert "googlehealth.health_metrics_and_measurements.readonly" in scope
    assert "writeonly" not in scope                     # read-only, never write
    state = params["state"][0]
    assert habitflow.data["google_health_states"][state]["user_id"] == uid
    assert client.cookies.get(GOOGLE_HEALTH_STATE_COOKIE) == state


def test_connect_requires_a_session(monkeypatch):
    _configure(monkeypatch)
    assert TestClient(app).get("/api/google-health/connect").status_code == 401


# ---------------------------------------------------------------- callback

def _location(response) -> str:
    assert response.status_code in (302, 307), response.status_code
    return response.headers["location"]


def test_callback_rejects_a_forged_state(monkeypatch):
    _configure(monkeypatch)
    uid, client = _client()
    # Cookie and query state disagree: the login-flow rule, same here.
    habitflow.data.setdefault("google_health_states", {})["querystate"] = {
        "user_id": uid, "expires_at": int(time()) + 600,
    }
    response = client.get(
        "/api/google-health/callback?code=x&state=querystate", follow_redirects=False,
    )
    assert "?health=failed" in _location(response)
    assert "google_health" not in habitflow.get_user(uid)


def test_callback_treats_denied_consent_as_a_choice_not_a_crash(monkeypatch):
    _configure(monkeypatch)
    uid, client = _client()
    state = _mint_state(uid, client)
    response = client.get(
        f"/api/google-health/callback?error=access_denied&state={state}",
        follow_redirects=False,
    )
    assert "?health=denied" in _location(response)
    assert "google_health" not in habitflow.get_user(uid)
    # The one-shot state is spent either way.
    assert state not in (habitflow.data.get("google_health_states") or {})


def test_callback_success_stores_tokens_and_redirects_home(monkeypatch):
    _configure(monkeypatch)
    uid, client = _client()
    state = _mint_state(uid, client)
    seen: dict = {}

    def fake_token_request(data, failure):
        seen.update(data)
        return {"access_token": "at-new", "refresh_token": "rt-new",
                "expires_in": 3600, "scope": gh.SCOPE}

    monkeypatch.setattr(gh, "token_request", fake_token_request)
    response = client.get(
        f"/api/google-health/callback?code=good-code&state={state}",
        follow_redirects=False,
    )
    assert "?health=ok" in _location(response)
    assert seen["code"] == "good-code"
    assert seen["client_id"] == CLIENT
    assert seen["grant_type"] == "authorization_code"
    stored = habitflow.get_user(uid)["google_health"]
    assert stored["refresh_token"] == "rt-new"
    assert stored["access_token"] == "at-new"
    assert stored["expires_at"] > int(time())
    assert state not in (habitflow.data.get("google_health_states") or {})


def test_callback_exchange_failure_is_reported_not_hidden(monkeypatch):
    _configure(monkeypatch)
    uid, client = _client()
    state = _mint_state(uid, client)

    def boom(data, failure):
        raise gh.GoogleHealthError(failure)

    monkeypatch.setattr(gh, "token_request", boom)
    response = client.get(
        f"/api/google-health/callback?code=bad&state={state}",
        follow_redirects=False,
    )
    assert "?health=failed" in _location(response)
    assert "google_health" not in habitflow.get_user(uid)


# ---------------------------------------------------------------- sync

def test_sync_stores_exactly_what_google_returned(monkeypatch):
    _configure(monkeypatch)
    uid, client = _client()
    _connect(uid, client)
    monkeypatch.setattr(gh, "fetch_steps",
                        lambda token, today, days=gh.WINDOW_DAYS:
                        [{"date": TODAY, "steps": 8432}])
    monkeypatch.setattr(gh, "fetch_weight",
                        lambda token, today, days=gh.WINDOW_DAYS:
                        [{"date": TODAY, "kg": 70.5}])
    response = client.post("/api/google-health/sync")
    assert response.status_code == 200
    payload = response.json()
    assert payload["connected"] is True
    assert payload["steps"] == [{"date": TODAY, "steps": 8432}]
    assert payload["weight"] == [{"date": TODAY, "kg": 70.5}]
    assert payload["synced_at"]
    stored = habitflow.get_user(uid)["google_health_data"]
    assert stored["steps"] == payload["steps"]
    assert stored["weight"] == payload["weight"]


def test_sync_without_a_connection_is_a_409_not_a_promise(monkeypatch):
    _configure(monkeypatch)
    _uid, client = _client()
    response = client.post("/api/google-health/sync")
    assert response.status_code == 409
    assert response.json()["detail"] == gh.MSG_NOT_CONNECTED


def test_sync_failure_keeps_the_previous_window(monkeypatch):
    _configure(monkeypatch)
    uid, client = _client()
    _connect(uid, client)
    good = {"synced_at": "2026-12-19T08:00:00+00:00",
            "steps": [{"date": "2026-12-19", "steps": 5000}], "weight": []}
    habitflow.get_user(uid)["google_health_data"] = dict(good)

    def unreachable(token, today, days=gh.WINDOW_DAYS):
        raise gh.GoogleHealthError(gh.MSG_UNREACHABLE)

    monkeypatch.setattr(gh, "fetch_steps", unreachable)
    response = client.post("/api/google-health/sync")
    assert response.status_code == 502
    assert response.json()["detail"] == gh.MSG_UNREACHABLE
    assert habitflow.get_user(uid)["google_health_data"] == good


def test_sync_refreshes_an_expiring_token(monkeypatch):
    _configure(monkeypatch)
    uid, client = _client()
    _connect(uid, client)
    habitflow.get_user(uid)["google_health"]["expires_at"] = int(time()) - 10
    calls: list[dict] = []

    def fake_token_request(data, failure):
        calls.append(data)
        return {"access_token": "at-refreshed", "expires_in": 3600}

    monkeypatch.setattr(gh, "token_request", fake_token_request)
    monkeypatch.setattr(gh, "fetch_steps", lambda token, today, days=gh.WINDOW_DAYS: [])
    monkeypatch.setattr(gh, "fetch_weight", lambda token, today, days=gh.WINDOW_DAYS: [])
    response = client.post("/api/google-health/sync")
    assert response.status_code == 200
    assert calls and calls[0]["grant_type"] == "refresh_token"
    assert calls[0]["refresh_token"] == "refresh-x"
    assert habitflow.get_user(uid)["google_health"]["access_token"] == "at-refreshed"


# ---------------------------------------------------------------- disconnect

def test_disconnect_forgets_tokens_and_data(monkeypatch):
    _configure(monkeypatch)
    uid, client = _client()
    _connect(uid, client)
    habitflow.get_user(uid)["google_health_data"] = {
        "synced_at": "2026-12-20T08:00:00+00:00",
        "steps": [{"date": TODAY, "steps": 100}], "weight": [],
    }
    assert client.post("/api/google-health/disconnect").json() == {"ok": True}
    user = habitflow.get_user(uid)
    assert "google_health" not in user
    assert "google_health_data" not in user
    status = client.get("/api/google-health/status").json()
    assert status["connected"] is False
    assert status["steps"] == [] and status["synced_at"] is None


# ---------------------------------------------------------------- service units

def test_window_is_inclusive_start_exclusive_end():
    start, end = gh._window("2026-12-20", 14)
    assert end.isoformat() == "2026-12-21"      # tomorrow: today included
    assert start.isoformat() == "2026-12-07"    # 14 civil days, start included
    assert (end - start).days == 14


def test_fetch_steps_parses_rollups_newest_first(monkeypatch):
    seen: dict = {}

    def fake_health_request(method, path, *, access_token, params=None, json_body=None):
        seen.update(method=method, path=path, body=json_body, token=access_token)
        return {"rollupDataPoints": [
            {"civilStartTime": {"date": {"year": 2026, "month": 12, "day": 19}},
             "steps": {"countSum": "5000"}},
            {"civilStartTime": {"date": {"year": 2026, "month": 12, "day": 20}},
             "steps": {"countSum": "8432"}},
            {"civilStartTime": {"date": {"year": 2026, "month": 12, "day": 18}},
             "steps": {"countSum": "not-a-number"}},   # junk → 0, row kept
            {"steps": {"countSum": "1"}},               # no date → dropped
        ]}

    monkeypatch.setattr(gh, "health_request", fake_health_request)
    rows = gh.fetch_steps("tok", TODAY)
    assert [row["date"] for row in rows] == ["2026-12-20", "2026-12-19", "2026-12-18"]
    assert rows[0]["steps"] == 8432
    assert rows[2]["steps"] == 0
    assert seen["method"] == "POST"
    assert seen["path"] == "/users/me/dataTypes/steps/dataPoints:dailyRollUp"
    assert seen["body"]["range"]["start"] == {"year": 2026, "month": 12, "day": 7}
    assert seen["body"]["range"]["end"] == {"year": 2026, "month": 12, "day": 21}
    assert seen["token"] == "tok"


def test_fetch_weight_converts_grams_and_uses_the_documented_filter(monkeypatch):
    seen: dict = {}

    def fake_health_request(method, path, *, access_token, params=None, json_body=None):
        seen.update(method=method, path=path, params=params)
        return {"dataPoints": [
            {"weight": {"weightGrams": 70500},
             "sampleTime": {"civilTime": {"date": {"year": 2026, "month": 12, "day": 19}},
                            "physicalTime": "2026-12-19T06:00:00Z"}},
            {"weight": {"weightGrams": 71000},
             "sampleTime": {"physicalTime": "2026-12-20T06:00:00Z"}},  # no civil → physical
            {"weight": {}},   # no weight → skipped
        ]}

    monkeypatch.setattr(gh, "health_request", fake_health_request)
    rows = gh.fetch_weight("tok", TODAY)
    assert rows == [
        {"date": "2026-12-20", "kg": 71.0},
        {"date": "2026-12-19", "kg": 70.5},
    ]
    assert seen["method"] == "GET"
    assert seen["path"] == "/users/me/dataTypes/weight/dataPoints"
    filter_expr = seen["params"]["filter"]
    assert 'weight.sample_time.civil_time >= "2026-12-07"' in filter_expr
    assert 'weight.sample_time.civil_time < "2026-12-21"' in filter_expr


def test_enabled_requires_both_env_vars(monkeypatch):
    monkeypatch.delenv("GOOGLE_HEALTH_CLIENT_ID", raising=False)
    monkeypatch.delenv("GOOGLE_HEALTH_CLIENT_SECRET", raising=False)
    assert gh.enabled() is False
    monkeypatch.setenv("GOOGLE_HEALTH_CLIENT_ID", CLIENT)
    assert gh.enabled() is False
    monkeypatch.setenv("GOOGLE_HEALTH_CLIENT_SECRET", SECRET)
    assert gh.enabled() is True


def test_ensure_access_token_skips_the_network_when_still_fresh():
    conn = {"access_token": "fresh", "refresh_token": "r", "expires_at": 4000}
    assert gh.ensure_access_token(conn, now=1000) == "fresh"
    assert conn["access_token"] == "fresh"
