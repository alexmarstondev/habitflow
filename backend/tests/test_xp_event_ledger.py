from backend.domain.xp import UserXPAccessor


def test_context_key_is_stored_once():
    user = {"xp_total": 0, "xp_events": [], "xp_by_date": {}, "xp_keys": []}
    applied, _ = UserXPAccessor(user).award(20, "focus", context_key="focus:one")
    assert applied is True
    assert user["xp_keys"] == ["focus:one"]
    assert user["xp_events"][0]["context_key"] == "focus:one"


def test_retry_does_not_duplicate_event_or_total():
    user = {"xp_total": 0, "xp_events": [], "xp_by_date": {}, "xp_keys": []}
    accessor = UserXPAccessor(user)
    accessor.award(20, "focus", context_key="focus:one")
    accessor.award(20, "focus", context_key="focus:one")
    assert user["xp_total"] == 20
    assert len(user["xp_events"]) == 1
    assert user["xp_keys"] == ["focus:one"]
