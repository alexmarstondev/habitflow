"""XP auditability (Section 9.8 / 0.8).

Section 9.8 requires every displayed XP total to be reconstructable by summing
that user's event log, and 0.8 asks which failure mode produces a total the log
cannot explain. Reading the implementation answers it precisely:

``UserXPAccessor.total()`` returns the fast aggregate ``xp_total``, which
accumulates without bound, while ``xp_events`` is capped at
``rules.MAX_XP_EVENTS_KEPT`` (500) and the **oldest events are deleted** once the
cap is reached. A user past that cap therefore has a total their log cannot
rebuild, and before this milestone nothing reported that.

These tests lock the healthy invariant, the idempotency that stops a replayed
award inflating the total, and the truncation case itself - so the bounded audit
trail is a known, asserted property rather than a surprise found in production.
No stored XP is modified anywhere in this file.
"""

from __future__ import annotations

from backend.domain import rules
from backend.domain.xp import UserXPAccessor


def _user() -> dict:
    return {"id": 1}


def test_total_is_reconstructable_from_events_for_a_normal_user() -> None:
    user = _user()
    xp = UserXPAccessor(user)

    xp.award(10, "focus", context_key="focus:s1")
    xp.award(15, "habit", context_key="habit:h1")

    audit = xp.audit()
    assert audit["total"] == 25
    assert audit["event_sum"] == 25
    assert audit["drift"] == 0
    assert audit["reconcilable"] is True
    assert audit["truncated"] is False


def test_replaying_a_context_key_awards_nothing() -> None:
    """The idempotency that keeps a retried completion from inflating a total."""
    user = _user()
    xp = UserXPAccessor(user)

    applied_first, total_first = xp.award(20, "focus", context_key="focus:s1")
    applied_replay, total_replay = xp.award(20, "focus", context_key="focus:s1")

    assert applied_first is True
    assert applied_replay is False
    assert total_first == total_replay == 20
    assert len(user["xp_events"]) == 1
    assert xp.audit()["reconcilable"] is True


def test_exceeding_the_event_cap_is_reported_rather_than_hidden() -> None:
    """The failure mode behind "my total has no explanation" in the log.

    This documents a real, bounded limit of the design: past the cap the oldest
    events are dropped, so the displayed total can no longer be rebuilt from the
    log. The point of the test is that ``audit()`` says so instead of the product
    quietly presenting a number it cannot back up.
    """
    user = _user()
    xp = UserXPAccessor(user)

    for index in range(rules.MAX_XP_EVENTS_KEPT + 20):
        xp.award(1, "focus", context_key=f"focus:{index}")

    audit = xp.audit()
    assert audit["total"] == rules.MAX_XP_EVENTS_KEPT + 20
    assert audit["retained"] == rules.MAX_XP_EVENTS_KEPT
    assert audit["cap"] == rules.MAX_XP_EVENTS_KEPT
    assert audit["truncated"] is True
    # The 20 trimmed events are exactly the drift the log can no longer explain.
    assert audit["drift"] == 20
    assert audit["reconcilable"] is False


def test_audit_is_read_only() -> None:
    """A diagnosis must never be the thing that changes a user's XP."""
    user = _user()
    xp = UserXPAccessor(user)
    xp.award(30, "focus", context_key="focus:s1")

    before = dict(user)
    xp.audit()

    assert user == before