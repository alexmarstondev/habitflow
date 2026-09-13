"""Email accounts must never break Telegram-side batch flows:
nightly finalization, reminders, gamification sync and broadcasts."""
from __future__ import annotations

import backend.main as habitflow
from backend.main import numeric_uid, users_with_activity
from backend.services.accounts import create_email_account
from backend.services.announcements import pending_destinations


def _reset_users() -> dict:
    habitflow.data["users"] = {}
    return habitflow.data


def test_numeric_uid_handles_all_key_shapes():
    assert numeric_uid("1538326285") == 1538326285
    assert numeric_uid(42) == 42
    assert numeric_uid("email:user@example.com") is None
    assert numeric_uid("test:demo") is None
    assert numeric_uid(None) is None


def test_users_with_activity_includes_email_accounts_without_crashing():
    data = _reset_users()
    tg = data["users"].setdefault("100", {"habits": [], "days": {}})
    tg["habits"] = [{"id": "h1", "name": "Read", "active": True,
                     "created_at": "2026-01-01T00:00:00"}]
    # Email account with active habits and NO day record yet — this used to
    # crash int() conversion inside the nightly flow.
    create_email_account(data, "nightly@example.com", "strongpass123")
    email_user = data["users"]["email:nightly@example.com"]
    email_user["habits"] = [{"id": "h2", "name": "Code", "active": True,
                             "created_at": "2026-01-01T00:00:00"}]

    rows = users_with_activity(habitflow.today_key())
    keys = {uid for uid, _user, _day in rows}
    assert "email:nightly@example.com" in keys
    assert "100" in keys
    # every row key is a string now
    assert all(isinstance(uid, str) for uid, _u, _d in rows)


def test_merged_tombstones_never_appear_as_active_users():
    data = _reset_users()
    source = data["users"].setdefault("200", {"habits": [], "days": {}})
    source["merged_into"] = "300"
    rows = users_with_activity(habitflow.today_key())
    assert all(uid != "200" for uid, _u, _d in rows)


def test_broadcast_destinations_skip_email_test_and_tombstone_accounts():
    data = _reset_users()
    data["users"]["111"] = {"display_name": "tg"}
    data["users"]["-100222"] = {"display_name": "tg negative"}   # legacy group-style id
    create_email_account(data, "quiet@example.com", "strongpass123")
    data["users"]["333"] = {"display_name": "tombstone", "merged_into": "111"}
    data["users"]["test:sim"] = {"display_name": "sim"}

    users, groups = pending_destinations(data, "habitflow_major_update_v1")
    assert "111" in users
    assert "-100222" not in users            # group-shaped ids are not DMs
    assert "email:quiet@example.com" not in users
    assert "333" not in users
    assert "test:sim" not in users
    _ = groups


def test_gamification_sync_skips_tombstones(monkeypatch):
    data = _reset_users()
    data["users"]["400"] = {"display_name": "gone", "merged_into": "111"}
    called: list[str] = []
    monkeypatch.setattr(habitflow, "evaluate_user_gamification",
                        lambda uid: called.append(uid) or {})
    habitflow.sync_user_gamification_state()
    assert "400" not in called
