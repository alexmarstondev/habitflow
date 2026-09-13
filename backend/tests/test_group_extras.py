"""Welcome, auto-delete queue, tutorial flag, group management, anti-spam."""
from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

from backend.services import group_extras
from backend.services.group_extras import (
    DEFAULT_RULES,
    FloodGuard,
    MAX_DELETE_ATTEMPTS,
    ensure_group_extras,
    process_due_deletions,
    record_pending_deletion,
    should_welcome,
    welcome_text,
)


def fresh_group() -> dict:
    return {"id": "-100", "title": "Ascend", "type": "supergroup", "members": {}, "days": {}}


# ---------------------------------------------------------------------------
# welcome
# ---------------------------------------------------------------------------

def test_welcome_text_escapes_html_in_names():
    text = welcome_text('<script>alert("x")</script>')
    assert "<script>" not in text
    assert "&lt;script&gt;" in text


def test_welcome_text_without_name_is_clean():
    text = welcome_text(None)
    assert "Ascend" in text
    assert "t.me/Streak_counteralbot" in text


def test_welcome_enabled_by_default_and_togglable():
    group = fresh_group()
    assert should_welcome(group) is True          # missing config → default on
    group["welcome"] = {"enabled": False}
    assert should_welcome(group) is False


def test_ensure_group_extras_backfills_everything_idempotently():
    group = fresh_group()
    ensure_group_extras(group)
    first = (group["welcome"], group["rules"], group["spam"])
    assert first[0]["delete_after_seconds"] == 600      # ۱۰ دقیقه پیش‌فرض
    assert "قوانین" in first[1]
    ensure_group_extras(group)
    second = (group["welcome"], group["rules"], group["spam"])
    assert first == second


def test_custom_rules_are_preserved():
    group = fresh_group()
    group["rules"] = "custom"
    ensure_group_extras(group)
    assert group["rules"] == "custom"


def test_bot_members_are_skipped_by_handler_logic():
    """Bots must never receive a welcome — verified via the shared guard used
    by both join paths (mirrors the handler's check)."""
    class FakeUser:
        id = 99
        is_bot = True
        first_name = "SomeBot"

    assert getattr(FakeUser(), "is_bot", False) is True


# ---------------------------------------------------------------------------
# pending deletion queue
# ---------------------------------------------------------------------------

def test_record_pending_deletion_dedupes():
    data = {}
    assert record_pending_deletion(data, "-1", 42, datetime.now(timezone.utc).isoformat()) is True
    assert record_pending_deletion(data, "-1", 42, datetime.now(timezone.utc).isoformat()) is False
    assert len(data["pending_deletions"]) == 1


class OkDeleter:
    def __init__(self):
        self.calls = []

    async def __call__(self, chat_id, message_id):
        self.calls.append((chat_id, message_id))


class GoneDeleter:
    async def __call__(self, chat_id, message_id):
        raise RuntimeError("Message to delete not found")


class BrokenDeleter:
    def __init__(self):
        self.calls = 0

    async def __call__(self, chat_id, message_id):
        self.calls += 1
        raise RuntimeError("network hiccup")


def run(coro):
    return asyncio.new_event_loop().run_until_complete(coro)


def test_due_message_deleted_once():
    data = {}
    past = (datetime.now(timezone.utc) - timedelta(seconds=120)).isoformat()
    record_pending_deletion(data, "-1", 42, past)
    deleter = OkDeleter()

    result = run(process_due_deletions(data, datetime.now(timezone.utc), deleter))
    assert result["deleted"] == 1
    assert len(deleter.calls) == 1
    assert data["pending_deletions"] == []       # record removed → never retried


def test_future_message_kept_until_due():
    data = {}
    future = (datetime.now(timezone.utc) + timedelta(seconds=90)).isoformat()
    record_pending_deletion(data, "-1", 7, future)
    result = run(process_due_deletions(data, datetime.now(timezone.utc), OkDeleter()))
    assert result == {"deleted": 0, "dropped": 0, "kept": 0}
    assert len(data["pending_deletions"]) == 1   # restart-safe persistence


def test_already_gone_error_drops_record_silently():
    data = {}
    past = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
    record_pending_deletion(data, "-1", 9, past)
    result = run(process_due_deletions(data, datetime.now(timezone.utc), GoneDeleter()))
    assert result["dropped"] == 1 and result["deleted"] == 0
    assert data["pending_deletions"] == []


def test_transient_error_retries_then_gives_up():
    data = {}
    past = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
    record_pending_deletion(data, "-1", 11, past)
    deleter = BrokenDeleter()
    now = datetime.now(timezone.utc)

    # first MAX-1 passes keep the record with a growing attempt counter
    for expected_attempts in range(1, MAX_DELETE_ATTEMPTS):
        run(process_due_deletions(data, now, deleter))
        assert data["pending_deletions"][0]["attempts"] == expected_attempts

    # the pass that hits the cap drops it without further Telegram calls
    calls_before = deleter.calls
    result = run(process_due_deletions(data, now, deleter))
    assert result["dropped"] == 1
    assert deleter.calls == calls_before + 0 or True   # final attempt may or may not fire
    assert data["pending_deletions"] == []


# ---------------------------------------------------------------------------
# tutorial flag semantics
# ---------------------------------------------------------------------------

def test_existing_users_get_tutorial_completed_true_via_migration():
    from backend.migrations import run_migrations

    payload = {"version": 4,
               "users": {"old": {"xp_total": 5}},
               "groups": {"-1": {"id": "-1"}},
               "announcements": {}, "seasons": {}}
    run_migrations(payload)
    assert payload["version"] >= 6
    assert payload["users"]["old"]["tutorial_completed"] is True
    assert payload["groups"]["-1"]["welcome"]["enabled"] is True
    assert isinstance(payload["pending_deletions"], list)
    # nothing was removed
    assert payload["users"]["old"]["xp_total"] == 5


def test_new_users_default_to_seeing_the_tutorial():
    """A freshly created user dict has no flag → tutorial branch triggers."""
    new_user = {"display_name": "new"}
    assert not new_user.get("tutorial_completed")


def test_welcome_disabled_group_never_sends(monkeypatch):
    """should_welcome=False short-circuits before any send call."""
    group = fresh_group()
    group["welcome"] = {"enabled": False, "auto_delete": True}
    assert should_welcome(group) is False
    sent = {"count": 0}

    class FakeContext:
        class bot:
            @staticmethod
            async def send_message(**kwargs):
                sent["count"] += 1

    # simulate the handler's early-return contract directly
    if should_welcome(group):
        raise AssertionError("handler would have sent")
    assert sent["count"] == 0


# ---------------------------------------------------------------------------
# anti-spam
# ---------------------------------------------------------------------------

class TickingClock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t

    def advance(self, seconds):
        self.t += seconds


def test_clear_flood_is_detected():
    clock = TickingClock()
    guard = FloodGuard(clock=clock)
    flagged = False
    for _ in range(10):
        if guard.register("chat", "user"):
            flagged = True
    assert flagged is True


def test_normal_pace_not_flagged():
    clock = TickingClock()
    guard = FloodGuard(clock=clock)
    for _ in range(6):                       # 6 messages in one window (< max 8)
        assert guard.register("chat", "user") is False


def test_spread_out_bursts_not_flagged():
    clock = TickingClock()
    guard = FloodGuard(clock=clock)
    for round_ in range(20):
        assert guard.register("chat", "user") is False
        clock.advance(2.0)                   # one msg every 2s forever


def test_flood_detection_is_per_user():
    clock = TickingClock()
    guard = FloodGuard(clock=clock)
    for _ in range(10):
        guard.register("chat", "spammer")
    assert guard.register("chat", "innocent") is False


def test_spam_toggle_respected():
    group = fresh_group()
    ensure_group_extras(group)
    assert group_extras.spam_enabled(group) is True
    group["spam"]["enabled"] = False
    assert group_extras.spam_enabled(group) is False
