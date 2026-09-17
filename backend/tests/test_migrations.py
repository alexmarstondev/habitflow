"""Persistence safety: migrations must be additive, idempotent and lossless."""
from __future__ import annotations

from backend.migrations import LATEST_VERSION, run_migrations


def _v2_payload() -> dict:
    return {
        "version": 2,
        "users": {
            "111": {
                "display_name": "Arsham",
                "habits": [{"id": "h1", "name": "Read", "active": True, "created_at": "2026-01-01T00:00:00"}],
                "days": {
                    "2026-03-01": {
                        "completed_habits": ["h1"],
                        "habit_snapshot": [{"id": "h1", "name": "Read"}],
                        "checklist": [],
                        "note": "keep me",
                        "submitted": True,
                    }
                },
                "streaks": {"h1": {"best": 3}},
            },
        },
        "admin_reports": {"2026-03-01": {"sent_at": "x", "report": "y"}},
        "custom_future_key": {"anything": [1, 2, 3]},
    }


def test_migration_upgrades_version_and_adds_fields():
    payload = _v2_payload()
    applied = run_migrations(payload)
    assert applied == ["v2->v3", "v3->v4", "v4->v5", "v5->v6", "v6->v7", "v7->v8"]
    assert payload["version"] == LATEST_VERSION

    user = payload["users"]["111"]
    assert user["xp_total"] == 0
    assert user["xp_events"] == []
    assert user["achievements"] == {}
    assert isinstance(payload["groups"], dict)
    # v4 additions
    assert user["streak_freezes"] == 0
    assert user["season_xp"] == {}
    assert isinstance(payload["seasons"], dict)
    assert isinstance(payload["announcements"], dict)
    # v6 additions
    assert user["focus_sessions"] == []
    assert user["goals"] == {}
    assert user["connections"] == {}
    assert user["notifications"] == []
    # v7 additions
    assert payload["bot_settings"]["bot_enabled"] is True
    assert isinstance(payload["audit_log"], list)
    assert isinstance(payload["admin_report_queue"], list)
    assert user["email_auth"] == {}
    assert user["onboarding"]["done"] is False
    assert user["daily_reports"] == {}


def test_migration_preserves_existing_data():
    payload = _v2_payload()
    run_migrations(payload)

    user = payload["users"]["111"]
    assert user["display_name"] == "Arsham"
    assert user["days"]["2026-03-01"]["note"] == "keep me"
    assert user["days"]["2026-03-01"]["completed_habits"] == ["h1"]
    assert user["streaks"] == {"h1": {"best": 3}}
    assert payload["admin_reports"]["2026-03-01"]["sent_at"] == "x"
    # unknown top-level keys survive (forward compatibility)
    assert payload["custom_future_key"] == {"anything": [1, 2, 3]}


def test_migration_is_idempotent():
    payload = _v2_payload()
    first = run_migrations(payload)
    second = run_migrations(payload)
    assert first == ["v2->v3", "v3->v4", "v4->v5", "v5->v6", "v6->v7", "v7->v8"]
    assert second == []
    assert payload["version"] == LATEST_VERSION


def test_migration_does_not_clobber_populated_economy():
    payload = _v2_payload()
    payload["users"]["111"]["xp_total"] = 777
    payload["users"]["111"]["xp_events"] = [{"id": "e1", "amount": 777, "reason": "seed"}]
    run_migrations(payload)
    user = payload["users"]["111"]
    assert user["xp_total"] == 777
    assert len(user["xp_events"]) == 1
