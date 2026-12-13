"""CSV import (add-only merge into an existing account).

Completions are only ever appended, identity/security fields are never
touched, a structurally broken file must leave the store untouched, and
re-importing the same file must be a no-op.
"""
from __future__ import annotations

import uuid

import pytest
from fastapi.testclient import TestClient

from backend import api
from backend.api import app


@pytest.fixture(autouse=True)
def bot_username(monkeypatch):
    monkeypatch.setenv("BOT_USERNAME", "test_zentra_bot")


@pytest.fixture(autouse=True)
def isolate_store():
    """The session shares one data dir; restore the collections we touch."""
    data = api.habitflow.data
    keys = ("users", "sessions", "groups", "google_oauth_states", "audit_log")
    snapshot = {key: __import__("copy").deepcopy(data.get(key)) for key in keys}
    yield
    for key, value in snapshot.items():
        if value is None:
            data.pop(key, None)
        else:
            data[key] = value


def uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def client_for(user_id: str) -> TestClient:
    client = TestClient(app)
    token = api._create_browser_session(user_id)
    client.cookies.set(api.SESSION_COOKIE, token)
    return client


def make_user(user_id: str, **extra) -> dict:
    user = {
        "display_name": "Test User",
        "habits": [],
        "days": {},
        "streaks": {},
        "created_at": "2026-01-01T00:00:00",
    }
    user.update(extra)
    api.habitflow.data.setdefault("users", {})[user_id] = user
    return user


def import_csv(client: TestClient, content: str):
    return client.post("/api/account/import-csv", json={"content": content})


def test_import_appends_completions_and_creates_missing_habits():
    user_id = uid("csv")
    make_user(user_id, habits=[{"id": "h-water", "name": "آب", "active": True}])
    client = client_for(user_id)

    response = import_csv(
        client,
        "date,habit\n"
        "1404-09-20,آب\n"      # Jalali -> 2025-12-11
        "2025-12-10,ورزش\n",   # Gregorian
    )
    assert response.status_code == 200
    assert response.json() == {"ok": True, "habits": 1, "completed": 2, "skipped": 0}

    user = api.habitflow.data["users"][user_id]
    assert [h["name"] for h in user["habits"]] == ["آب", "ورزش"]
    assert user["days"]["2025-12-11"]["completed_habits"] == ["h-water"]
    new_id = user["habits"][1]["id"]
    assert user["days"]["2025-12-10"]["completed_habits"] == [new_id]
    assert new_id in user["days"]["2025-12-10"]["completed_at"]


def test_import_handles_persian_digits_semicolons_and_done_flags():
    user_id = uid("csv-fa")
    make_user(user_id, habits=[{"id": "h1", "name": "آب"}])
    client = client_for(user_id)

    response = import_csv(
        client,
        "date;habit;done\n"
        "۱۴۰۴/۰۹/۲۰;آب;بله\n"    # Persian digits + slashes + truthy
        "۱۴۰۴/۰۹/۲۱;آب;نشده\n"   # falsy: silent, not a completion, not an error
        "۱۴۰۴/۰۹/۲۲;آب;شاید\n",  # unknown value: counted as skipped
    )
    assert response.status_code == 200
    assert response.json() == {"ok": True, "habits": 0, "completed": 1, "skipped": 1}

    user = api.habitflow.data["users"][user_id]
    assert user["days"]["2025-12-11"]["completed_habits"] == ["h1"]
    assert "2025-12-12" not in user["days"]


def test_import_accepts_bom_capitalized_headers_and_slash_dates():
    user_id = uid("csv-bom")
    make_user(user_id, habits=[{"id": "h1", "name": "آب"}])
    client = client_for(user_id)

    response = import_csv(client, "\ufeffDate, Habit\n1404/09/20,آب\n")
    assert response.status_code == 200
    assert response.json()["completed"] == 1
    days = api.habitflow.data["users"][user_id]["days"]
    assert days["2025-12-11"]["completed_habits"] == ["h1"]


def test_bad_rows_are_skipped_while_good_rows_still_apply():
    user_id = uid("csv-rows")
    make_user(user_id, habits=[{"id": "h1", "name": "آب"}])
    client = client_for(user_id)

    response = import_csv(
        client,
        "date,habit\n"
        "not-a-date,آب\n"      # unparseable date
        "2025-12-10,آب\n"      # the only good row
        ",آب\n"                # empty date
        "2025-12-11,\n"        # empty habit name
        "2099-01-01,آب\n",     # future date
    )
    assert response.status_code == 200
    assert response.json() == {"ok": True, "habits": 0, "completed": 1, "skipped": 4}

    user = api.habitflow.data["users"][user_id]
    assert user["days"]["2025-12-10"]["completed_habits"] == ["h1"]
    assert "2099-01-01" not in user["days"]


@pytest.mark.parametrize(
    "content",
    [
        "",                                # empty file
        "when,what\n2025-12-10,آب\n",     # missing date/habit columns
        "date,habit\nnot-a-date,آب\n",     # zero valid rows
        "date,habit\n2099-01-01,آب\n",     # only-future rows: zero valid
    ],
)
def test_import_rejects_broken_files_without_touching_data(content):
    user_id = uid("csv-bad")
    make_user(user_id, habits=[{"id": "keep", "name": "existing"}])
    client = client_for(user_id)

    response = import_csv(client, content)
    assert response.status_code == 400
    user = api.habitflow.data["users"][user_id]
    assert [h["id"] for h in user["habits"]] == ["keep"]
    assert user["days"] == {}


def test_import_requires_a_registered_account():
    anonymous = TestClient(app)
    assert (
        anonymous.post(
            "/api/account/import-csv", json={"content": "date,habit\n"}
        ).status_code
        >= 400
    )

    guest = TestClient(app)
    guest.post("/api/auth/guest", json={"display_name": "مهمان"})
    assert import_csv(guest, "date,habit\n2025-12-10,آب\n").status_code == 403


def test_reimporting_the_same_file_adds_nothing_twice():
    user_id = uid("csv-idem")
    make_user(user_id)
    client = client_for(user_id)
    content = "date,habit\n1404-09-20,آب\n1404-09-21,آب\n"

    first = import_csv(client, content).json()
    second = import_csv(client, content).json()

    assert first == {"ok": True, "habits": 1, "completed": 2, "skipped": 0}
    assert second == {"ok": True, "habits": 0, "completed": 0, "skipped": 0}
    user = api.habitflow.data["users"][user_id]
    assert len(user["habits"]) == 1
    assert user["days"]["2025-12-11"]["completed_habits"] == [
        user["habits"][0]["id"]
    ]
    assert user["days"]["2025-12-12"]["completed_habits"] == [
        user["habits"][0]["id"]
    ]


def test_import_never_touches_identity_and_bumps_lifetime_stat():
    user_id = uid("csv-id")
    make_user(
        user_id,
        display_name="Owner",
        email_auth={"password_hash": "hash"},
        two_factor={"secret": "s3cret"},
        stats={"habits_completed_total": 50},
    )
    client = client_for(user_id)

    response = import_csv(client, "date,habit\n2025-12-10,آب\n2025-12-11,آب\n")
    assert response.status_code == 200

    user = api.habitflow.data["users"][user_id]
    assert user["display_name"] == "Owner"
    assert user["email_auth"] == {"password_hash": "hash"}
    assert user["two_factor"] == {"secret": "s3cret"}
    assert user["stats"]["habits_completed_total"] == 52
    assert any(
        row.get("action") == "account.csv_imported" and row.get("target") == user_id
        for row in (api.habitflow.data.get("audit_log") or [])
        if isinstance(row, dict)
    )
