"""Friends kudos: one-tap daily encouragement delivered through notifications.

Pins the rules that keep it honest and abuse-free: only accepted friends can
be cheered, the same pair gets one send per Tehran day, the notification
carries the recipient's real streak (or a neutral line when it is zero), and
the daily bookkeeping never grows without bound.
"""
from __future__ import annotations

from fastapi.testclient import TestClient

from backend import main as habitflow
from backend.api import SESSION_COOKIE, _create_browser_session, app
from backend.services import kudos


def _seed(uid: str, name: str = "", **extra) -> None:
    users = habitflow.data.setdefault("users", {})
    users[uid] = {
        "display_name": name or uid, "habits": [], "days": {},
        "xp_total": 0, "xp_events": [], "xp_by_date": {}, **extra,
    }


def _cleanup(uids: list[str]) -> None:
    users = habitflow.data.setdefault("users", {})
    for uid in uids:
        users.pop(uid, None)
    for store in ("friend_requests", "friendships", "kudos"):
        habitflow.data.pop(store, None)


def _client(uid: str) -> TestClient:
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, _create_browser_session(uid))
    return client


def _befriend(a: str, b: str) -> None:
    _client(a).post("/api/friends/request", json={"user_id": b})
    _client(b).post("/api/friends/respond", json={"user_id": a, "accept": True})


# ---------------------------------------------------------------------------
# service level
# ---------------------------------------------------------------------------

def test_record_is_once_per_pair_per_day_and_drops_old_days():
    data: dict = {"users": {}}
    assert kudos.sent_today(data, "a", "2026-12-19") == set()

    assert kudos.record(data, "a", "b", today="2026-12-19") == "sent"
    assert kudos.record(data, "a", "b", today="2026-12-19") == "already"
    assert kudos.sent_today(data, "a", "2026-12-19") == {"b"}
    # Another sender, another recipient: independent.
    assert kudos.record(data, "a", "c", today="2026-12-19") == "sent"
    assert kudos.record(data, "b", "a", today="2026-12-19") == "sent"
    assert kudos.sent_today(data, "a", "2026-12-19") == {"b", "c"}

    # A new day resets the limit and prunes yesterday's log rows.
    assert kudos.record(data, "a", "b", today="2026-12-20") == "sent"
    assert data["kudos"] == [{"from": "a", "to": "b", "day": "2026-12-20"}]
    assert kudos.sent_today(data, "a", "2026-12-19") == set()
    assert kudos.sent_today(data, "a", "2026-12-20") == {"b"}


# ---------------------------------------------------------------------------
# API level
# ---------------------------------------------------------------------------

def test_kudos_notifies_friend_with_real_streak_and_is_once_per_day():
    _seed("ku-a", "Ali")
    _seed("ku-b", "Sara", checkin_streak_current=5)
    _seed("ku-c", "Reza")
    try:
        _befriend("ku-a", "ku-b")
        _befriend("ku-a", "ku-c")
        sender = _client("ku-a")

        res = sender.post("/api/friends/ku-b/kudos")
        assert res.status_code == 200
        assert res.json() == {"status": "sent"}

        inbox = _client("ku-b").get("/api/notifications").json()
        assert inbox["unread"] == 1
        note = inbox["notifications"][0]
        assert note["kind"] == "kudos"
        assert note["title"] == "Ali بهت آفرین گفت"
        assert "5 روز پشت‌سرهم" in note["text"]

        # The sender's own list shows who has already been cheered today.
        rows = {row["user_id"]: row for row in sender.get("/api/friends").json()["friends"]}
        assert rows["ku-b"]["kudos_sent"] is True
        assert rows["ku-c"]["kudos_sent"] is False

        # The same pair cannot be cheered twice in one day — and no duplicate
        # notification is written.
        assert sender.post("/api/friends/ku-b/kudos").json() == {"status": "already"}
        assert len(_client("ku-b").get("/api/notifications").json()["notifications"]) == 1

        # A friend with no streak gets the neutral sentence instead of "0".
        assert sender.post("/api/friends/ku-c/kudos").json() == {"status": "sent"}
        note_c = _client("ku-c").get("/api/notifications").json()["notifications"][0]
        assert note_c["title"] == "Ali بهت آفرین گفت"
        assert note_c["text"] == "یک تشویق کوچک برای ادامهٔ امروز."
    finally:
        _cleanup(["ku-a", "ku-b", "ku-c"])


def test_kudos_refusals_cover_self_pending_strangers_guests_and_auth():
    _seed("ku-me", "Mina")
    _seed("ku-pending", "Pal")
    _seed("ku-stranger", "Stranger")
    _seed("ku-guest", "Guesty", guest=True)
    _seed("ku-guest-caller", guest=True)
    try:
        me = _client("ku-me")
        assert me.post("/api/friends/ku-me/kudos").status_code == 400
        assert me.post("/api/friends/unknown-uid/kudos").status_code == 404
        assert me.post("/api/friends/ku-guest/kudos").status_code == 404

        # A pending request is not a friendship yet.
        me.post("/api/friends/request", json={"user_id": "ku-pending"})
        assert me.post("/api/friends/ku-pending/kudos").status_code == 403
        assert me.post("/api/friends/ku-stranger/kudos").status_code == 403
        assert _client("ku-guest-caller").post("/api/friends/ku-me/kudos").status_code == 403
        assert TestClient(app).post("/api/friends/ku-pending/kudos").status_code == 401

        # Refusals leave no notification and no kudos log row behind.
        assert _client("ku-pending").get("/api/notifications").json()["notifications"] == []
        assert habitflow.data.get("kudos") in (None, [])
    finally:
        _cleanup(["ku-me", "ku-pending", "ku-stranger", "ku-guest", "ku-guest-caller"])
