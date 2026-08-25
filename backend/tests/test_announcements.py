"""Announcement system: once per destination, restart-safe, partial-failure safe."""
from __future__ import annotations

import asyncio

import pytest

from backend.services import announcements


@pytest.fixture(autouse=True)
def _zero_send_delay(monkeypatch):
    """Keep tests fast: no real pacing between announcement sends."""
    monkeypatch.setattr(announcements, "INTERVAL_BETWEEN_SENDS", 0)


def make_data(user_ids, group_ids):
    return {
        "version": 4,
        "users": {uid: {"display_name": uid} for uid in user_ids},
        "groups": {gid: {"id": gid, "title": gid, "active": True, "members": {}}
                   for gid in group_ids},
        "announcements": {},
    }


class FakeBot:
    def __init__(self, fail_for=None):
        self.sent = []
        self.fail_for = set(fail_for or [])

    async def send_message(self, chat_id, text, parse_mode=None):
        if str(chat_id) in self.fail_for:
            raise RuntimeError("blocked bot")
        self.sent.append((str(chat_id), text))


def run(coro):
    return asyncio.new_event_loop().run_until_complete(coro)


def test_sends_exactly_once_per_destination():
    data = make_data(["u1", "u2"], ["g1"])
    app = type("App", (), {"bot": FakeBot()})()

    sent_first = run(announcements.process_announcements(app, data))
    assert sent_first == 3
    assert len(app.bot.sent) == 3

    # restart / second pass → nothing re-sent
    sent_again = run(announcements.process_announcements(app, data))
    assert sent_again == 0
    assert len(app.bot.sent) == 3

    state = data["announcements"]["habitflow_major_update_v1"]
    assert state["users"]["u1"]["status"] == "sent"
    assert state["groups"]["g1"]["status"] == "sent"
    assert state["completed_at"] is not None


def test_partial_failure_retries_later_and_does_not_block_others():
    data = make_data(["ok_user", "bad_user"], ["g1"])
    app = type("App", (), {"bot": FakeBot(fail_for={"bad_user"})})()

    run(announcements.process_announcements(app, data))
    state = data["announcements"]["habitflow_major_update_v1"]
    assert state["users"]["ok_user"]["status"] == "sent"
    assert state["users"]["bad_user"]["status"] == "failed"
    assert state["groups"]["g1"]["status"] == "sent"   # failure did not block others
    assert state.get("completed_at") is None           # not complete yet

    # retry pass with a healthy bot delivers the failed destination exactly once more
    app2 = type("App", (), {"bot": FakeBot()})()
    before = len(app2.bot.sent)
    run(announcements.process_announcements(app2, data))
    retried = [c for c in app2.bot.sent if c[0] == "bad_user"]
    assert len(retried) == 1
    assert before <= 1
    assert data["announcements"]["habitflow_major_update_v1"]["completed_at"] is not None


def test_rate_budget_limits_messages_per_pass():
    many = [f"u{i}" for i in range(50)]
    data = make_data(many, [])
    app = type("App", (), {"bot": FakeBot()})()

    sent = run(announcements.process_announcements(app, data))
    assert sent == announcements.BUDGET_PER_PASS          # capped
    pending_before = announcements.pending_destinations(data, "habitflow_major_update_v1")[0]
    assert len(pending_before) == 50 - announcements.BUDGET_PER_PASS

    # subsequent passes drain the queue
    total = sent
    guard = 0
    while pending_before and guard < 10:
        total += run(announcements.process_announcements(app, data))
        pending_before = announcements.pending_destinations(data, "habitflow_major_update_v1")[0]
        guard += 1
    assert total == 50


def test_test_users_are_excluded_from_broadcast():
    data = make_data(["real1", "test:dev"], [])
    app = type("App", (), {"bot": FakeBot()})()
    run(announcements.process_announcements(app, data))
    recipients = {c[0] for c in app.bot.sent}
    assert "test:dev" not in recipients
    assert "real1" in recipients


def test_unknown_announcement_id_is_noop():
    data = make_data(["u1"], ["g1"])
    users, groups = announcements.pending_destinations(data, "does_not_exist")
    assert users == [] and groups == []
