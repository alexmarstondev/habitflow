"""Spaces v1 — per-group focus rooms (docs/SPACES_RESEARCH.md).

Service unit tests use a fake clock; API tests go through the real FastAPI
app (REST + WebSocket), reusing the browser-session cookie auth.
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

import backend.api as api
from backend import main as habitflow
from backend.api import SESSION_COOKIE, _create_browser_session, app
from backend.services import spaces
from backend.services.spaces import SpaceError, SpaceService


@pytest.fixture(autouse=True)
def _fresh_spaces():
    spaces.service.reset()
    yield
    spaces.service.reset()


class FakeClock:
    def __init__(self, start: int = 1_000_000) -> None:
        self.now = start

    def __call__(self) -> int:
        return self.now

    def advance(self, ms: int) -> None:
        self.now += ms


# ---------------------------------------------------------------------------
# service: presence
# ---------------------------------------------------------------------------

def test_presence_join_heartbeat_leave_and_is_me():
    svc = SpaceService(clock=FakeClock())
    svc.touch("-1", "u1", "Ali")
    snap = svc.snapshot("-1", "u1")
    assert [p["user_id"] for p in snap["presence"]] == ["u1"]
    assert snap["presence"][0]["is_me"] is True
    assert snap["presence"][0]["state"] == "idle"
    other = svc.snapshot("-1", "u2")
    assert other["presence"][0]["is_me"] is False
    svc.leave("-1", "u1")
    assert svc.snapshot("-1", "u1")["presence"] == []


def test_presence_ttl_evicts_stale_entries():
    clock = FakeClock()
    svc = SpaceService(clock=clock)
    svc.touch("-1", "u1", "Ali")
    clock.advance(int((spaces.PRESENCE_TTL_SECONDS - 5) * 1000))
    assert len(svc.snapshot("-1", "u1")["presence"]) == 1
    clock.advance(10_000)
    assert svc.snapshot("-1", "u1")["presence"] == []


def test_ws_presence_refreshes_and_releases_immediately():
    clock = FakeClock()
    svc = SpaceService(clock=clock)
    svc.touch("-1", "u1", "Ali", ws=True)
    clock.advance(120_000)  # well past TTL — the live socket must not expire
    assert len(svc.snapshot("-1", "u1")["presence"]) == 1
    svc.release_ws("-1", "u1")
    assert svc.snapshot("-1", "u1")["presence"] == []


# ---------------------------------------------------------------------------
# service: shared timer
# ---------------------------------------------------------------------------

def test_timer_start_is_server_authoritative_and_marks_presence_focusing():
    clock = FakeClock()
    svc = SpaceService(clock=clock)
    svc.start_timer("-1", "u1", "Ali", 25)
    snap = svc.snapshot("-1", "u1")
    timer = snap["timer"]
    assert timer["length_min"] == 25
    assert timer["started_at"] == clock.now
    assert timer["ends_at"] == clock.now + 25 * 60 * 1000
    assert timer["started_by"] == "u1"
    assert snap["presence"][0]["state"] == "focusing"
    assert snap["lengths"] == [25, 50]


def test_timer_rejects_invalid_length_and_double_start():
    svc = SpaceService(clock=FakeClock())
    with pytest.raises(SpaceError) as bad:
        svc.start_timer("-1", "u1", "Ali", 15)
    assert bad.value.code == 422
    svc.start_timer("-1", "u1", "Ali", 50)
    with pytest.raises(SpaceError) as conflict:
        svc.start_timer("-1", "u2", "Sara", 25)
    assert conflict.value.code == 409


def test_timer_expires_on_server_clock_and_stop_clears():
    clock = FakeClock()
    svc = SpaceService(clock=clock)
    svc.start_timer("-1", "u1", "Ali", 25)
    clock.advance(25 * 60 * 1000 + 1)
    svc.touch("-1", "u1", "Ali")  # presence TTL is shorter than a 25-min timer
    snap = svc.snapshot("-1", "u1")
    assert snap["timer"] is None
    assert snap["presence"][0]["state"] == "idle"
    svc.start_timer("-1", "u1", "Ali", 50)
    svc.stop_timer("-1")
    assert svc.snapshot("-1", "u1")["timer"] is None


# ---------------------------------------------------------------------------
# service: ephemeral chat
# ---------------------------------------------------------------------------

def test_message_validation_and_cleanup():
    svc = SpaceService(clock=FakeClock())
    with pytest.raises(SpaceError) as empty:
        svc.add_message("-1", "u1", "Ali", "   ")
    assert empty.value.code == 422
    with pytest.raises(SpaceError) as long:
        svc.add_message("-1", "u1", "Ali", "x" * (spaces.CHAT_MAX_LEN + 1))
    assert long.value.code == 422
    sent = svc.add_message("-1", "u1", "Ali", "  امروز\tکد  می‌زنم ")
    assert sent["text"] == "امروز کد می‌زنم"
    snap = svc.snapshot("-1", "u2")
    assert snap["messages"][0]["is_me"] is False
    svc.add_message("-1", "u2", "Sara", "منم هستم")
    assert [m["text"] for m in svc.snapshot("-1", "u1")["messages"]] == ["امروز کد می‌زنم", "منم هستم"]


def test_message_keeps_only_live_window():
    svc = SpaceService(clock=FakeClock())
    for index in range(spaces.CHAT_KEEP + 5):
        svc.flood = type("NoFlood", (), {"register": staticmethod(lambda *a: False)})()
        svc.add_message("-1", "u1", "Ali", f"m{index}")
    messages = svc.snapshot("-1", "u1")["messages"]
    assert len(messages) == spaces.CHAT_KEEP
    assert messages[0]["text"] == "m5"
    assert messages[-1]["text"] == f"m{spaces.CHAT_KEEP + 4}"


def test_flood_guard_rejects_burst_per_user():
    svc = SpaceService(clock=FakeClock())
    # FloodGuard uses real wall-clock time; a tight burst crosses the line.
    for index in range(8):
        svc.add_message("-1", "u1", "Ali", f"m{index}")
    with pytest.raises(SpaceError) as flood:
        svc.add_message("-1", "u1", "Ali", "m8")
    assert flood.value.code == 429
    # another member is unaffected by u1's burst
    svc.add_message("-1", "u2", "Sara", "سلام")


# ---------------------------------------------------------------------------
# API: REST snapshot / heartbeat / timer / messages
# ---------------------------------------------------------------------------

def _user(uid: str) -> str:
    habitflow.data.setdefault("users", {}).setdefault(uid, {
        "display_name": uid, "habits": [], "days": {}, "focus_sessions": [],
    })
    return uid


def _client(uid: str) -> TestClient:
    _user(uid)
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, _create_browser_session(uid))
    return client


def _seed_group(chat_id: str = "-1009100") -> str:
    habitflow.data.setdefault("groups", {})[chat_id] = {
        "id": chat_id, "title": "اتاق تست", "chat_type": "group", "active": True,
        "members": {
            "u-owner": {"status": "active", "role": "owner", "first_name": "علی", "username": "ali"},
            "u-member": {"status": "active", "role": "member", "first_name": "سارا"},
            "u-friend": {"status": "active", "role": "member", "username": "reza"},
        },
    }
    for uid in ("u-owner", "u-member", "u-friend", "u-outsider"):
        _user(uid)
    return chat_id


def test_room_requires_membership_and_authentication():
    chat_id = _seed_group()
    assert TestClient(app).get(f"/api/spaces/{chat_id}").status_code == 401
    assert _client("u-outsider").get(f"/api/spaces/{chat_id}").status_code == 403
    body = _client("u-member").get(f"/api/spaces/{chat_id}").json()
    assert body["title"] == "اتاق تست"
    assert body["presence"] == [] and body["timer"] is None and body["messages"] == []
    assert body["lengths"] == [25, 50]


def test_rest_heartbeat_presence_and_leave():
    chat_id = _seed_group()
    first = _client("u-member")
    second = _client("u-owner")
    snap = first.post(f"/api/spaces/{chat_id}/heartbeat").json()
    assert [p["name"] for p in snap["presence"]] == ["سارا"]
    assert snap["presence"][0]["is_me"] is True
    seen = second.post(f"/api/spaces/{chat_id}/heartbeat").json()
    names = {p["name"]: p for p in seen["presence"]}
    assert set(names) == {"سارا", "@ali"}
    assert names["سارا"]["is_me"] is False
    after = second.post(f"/api/spaces/{chat_id}/leave").json()
    assert [p["name"] for p in after["presence"]] == ["سارا"]


def test_rest_timer_flow_and_refusals():
    chat_id = _seed_group()
    client = _client("u-member")
    ok = client.post(f"/api/spaces/{chat_id}/timer", json={"action": "start", "length_min": 25})
    assert ok.status_code == 200
    timer = ok.json()["timer"]
    assert timer["length_min"] == 25 and timer["started_by_name"] == "سارا"
    assert ok.json()["presence"][0]["state"] == "focusing"
    assert client.post(f"/api/spaces/{chat_id}/timer", json={"action": "start", "length_min": 50}).status_code == 409
    assert client.post(f"/api/spaces/{chat_id}/timer", json={"action": "start", "length_min": 15}).status_code == 422
    stopped = client.post(f"/api/spaces/{chat_id}/timer", json={"action": "stop"})
    assert stopped.status_code == 200 and stopped.json()["timer"] is None


def test_rest_message_reaches_other_member_and_flood_is_429():
    chat_id = _seed_group()
    sender = _client("u-member")
    reader = _client("u-owner")
    body = sender.post(f"/api/spaces/{chat_id}/messages", json={"text": "امروز کد می‌زنم"})
    assert body.status_code == 200
    messages = reader.get(f"/api/spaces/{chat_id}").json()["messages"]
    assert messages[-1]["text"] == "امروز کد می‌زنم"
    assert messages[-1]["name"] == "سارا"
    assert messages[-1]["is_me"] is False
    assert sender.post(f"/api/spaces/{chat_id}/messages", json={"text": ""}).status_code == 422
    for _ in range(7):
        assert sender.post(f"/api/spaces/{chat_id}/messages", json={"text": "باز"}).status_code == 200
    flooded = sender.post(f"/api/spaces/{chat_id}/messages", json={"text": "یکی بیشتر"})
    assert flooded.status_code == 429
    # the other member's own quota is untouched
    assert reader.post(f"/api/spaces/{chat_id}/messages", json={"text": "من ok هستم"}).status_code == 200


# ---------------------------------------------------------------------------
# API: WebSocket transport
# ---------------------------------------------------------------------------

def _ws_client(uid: str):
    _user(uid)
    client = TestClient(app)
    token = _create_browser_session(uid)
    return client, token


def test_ws_requires_auth_and_membership():
    chat_id = _seed_group()
    anon = TestClient(app)
    with pytest.raises(WebSocketDisconnect):
        with anon.websocket_connect(f"/api/spaces/ws/{chat_id}"):
            pass
    _client, token = _ws_client("u-outsider")
    outsider = TestClient(app)
    with pytest.raises(WebSocketDisconnect):
        with outsider.websocket_connect(
            f"/api/spaces/ws/{chat_id}",
            headers={"cookie": f"{SESSION_COOKIE}={token}"},
        ):
            pass


def test_ws_snapshot_stream_and_actions_broadcast_across_clients():
    chat_id = _seed_group()
    ca, ta = _ws_client("u-member")
    cb, tb = _ws_client("u-owner")
    with ca.websocket_connect(f"/api/spaces/ws/{chat_id}", headers={"cookie": f"{SESSION_COOKIE}={ta}"}) as wa:
        first = wa.receive_json()
        assert first["type"] == "snapshot"
        assert any(p["name"] == "سارا" and p["is_me"] for p in first["presence"])
        with cb.websocket_connect(f"/api/spaces/ws/{chat_id}", headers={"cookie": f"{SESSION_COOKIE}={tb}"}) as wb:
            # second member joins → first socket is pushed a fresh snapshot
            joined = wa.receive_json()
            assert {p["name"] for p in joined["presence"]} >= {"سارا", "@ali"}
            # member starts the shared timer over the socket
            wa.send_json({"type": "timer", "action": "start", "length_min": 50})
            timer_snap = wa.receive_json()
            while timer_snap.get("timer") is None:
                timer_snap = wa.receive_json()
            assert timer_snap["timer"]["length_min"] == 50
            assert timer_snap["timer"]["started_by"] == "u-member"
            # owner sees the same server-authoritative timer
            owner_snap = wb.receive_json()
            while owner_snap.get("timer") is None:
                owner_snap = wb.receive_json()
            assert owner_snap["timer"]["started_by_name"] == "سارا"
            # chat over the socket
            wa.send_json({"type": "message", "text": "بریم"})
            owner_msgs = wb.receive_json()
            while not any(m["text"] == "بریم" for m in owner_msgs.get("messages", [])):
                owner_msgs = wb.receive_json()
            sent = [m for m in owner_msgs["messages"] if m["text"] == "بریم"][0]
            assert sent["name"] == "سارا" and sent["is_me"] is False
            # domain refusal comes back as an error frame, not a dead socket
            wa.send_json({"type": "timer", "action": "start", "length_min": 25})
            err = wa.receive_json()
            while err.get("type") != "error":
                err = wa.receive_json()
            assert err["code"] == 409
    # sockets closed → presence released
    assert spaces.service.snapshot(chat_id, "u-member")["presence"] == []
