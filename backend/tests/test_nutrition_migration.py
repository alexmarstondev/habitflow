from backend.migrations import LATEST_VERSION, run_migrations


def test_v8_adds_nutrition_without_touching_existing_records():
    payload = {
        "version": 7,
        "users": {"1": {"habits": [{"id": "h1", "name": "Read"}], "days": {"2026-01-01": {"completed_habits": ["h1"]}}, "xp_total": 120, "xp_events": [{"id": "xp1", "amount": 120}]}},
        "custom": {"keep": True},
    }
    applied = run_migrations(payload)
    assert applied[0] == "v7->v8"   # later migrations may append to the chain
    assert payload["version"] == LATEST_VERSION
    user = payload["users"]["1"]
    assert user["habits"][0]["name"] == "Read"
    assert user["days"]["2026-01-01"]["completed_habits"] == ["h1"]
    assert user["xp_total"] == 120
    assert user["nutrition"]["entries"] == []
    assert user["nutrition"]["targets"]["calories"] == 2000
    assert payload["custom"] == {"keep": True}
    assert run_migrations(payload) == []
