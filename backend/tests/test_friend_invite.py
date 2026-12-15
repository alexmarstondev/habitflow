"""Friend invite links: mint/rotate, preview, and the accept shortcut.

The link is a credential — anyone holding it becomes the sharer's friend —
so these tests pin what makes it safe to share: only real accounts own one,
rotation kills the old code, and opening it only ever creates the friendship
between the two accounts involved (no silent requests, no third parties).
"""
from __future__ import annotations

from fastapi.testclient import TestClient

from backend import main as habitflow
from backend.api import SESSION_COOKIE, _create_browser_session, app
from backend.services import friends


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
    for store in ("friend_requests", "friendships"):
        habitflow.data.pop(store, None)


def _client(uid: str) -> TestClient:
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, _create_browser_session(uid))
    return client


# ---------------------------------------------------------------------------
# service level
# ---------------------------------------------------------------------------

def test_service_mint_is_stable_and_rotation_replaces_the_code():
    data = {"version": 3, "users": {"a": {"display_name": "A"}}}
    first = friends.get_or_create_invite(data, "a")
    assert first
    # Second ask returns the same link — one code per account by default.
    assert friends.get_or_create_invite(data, "a") == first
    assert friends.find_invite_host(data, first) == "a"

    rotated = friends.get_or_create_invite(data, "a", rotate=True)
    assert rotated and rotated != first
    # The old link is dead the moment it is replaced.
    assert friends.find_invite_host(data, first) is None
    assert friends.find_invite_host(data, rotated) == "a"
    # Blank and unknown codes resolve to nothing instead of some account.
    assert friends.find_invite_host(data, "") is None
    assert friends.find_invite_host(data, "nope") is None


def test_service_accept_direct_friendship_and_request_cleanup():
    data = {"version": 3, "users": {"a": {}, "b": {}}}
    # A standing request between the pair becomes stale the moment the link
    # answers it — accepting must not leave a pending row behind.
    friends.send_request(data, "a", "b")
    assert friends.accept_invite(data, "b", "a") == "accepted"
    assert data["friend_requests"] == []
    assert friends.are_friends(data, "a", "b") is True
    assert len(data["friendships"]) == 1
    # Reopening the link is a no-op, and your own link is not a shortcut.
    assert friends.accept_invite(data, "b", "a") == "already_friends"
    assert friends.accept_invite(data, "a", "a") == "self"


# ---------------------------------------------------------------------------
# API level
# ---------------------------------------------------------------------------

def test_api_invite_mints_once_and_rotation_kills_the_old_link():
    _seed("inv-host", "Ali")
    _seed("inv-guest", "Sara")
    try:
        host = _client("inv-host")
        first = host.post("/api/friends/invite").json()["code"]
        # A second call hands back the same link (get-or-create, not re-mint).
        assert host.post("/api/friends/invite").json()["code"] == first

        viewer = _client("inv-guest")
        preview = viewer.get(f"/api/friends/invite/{first}")
        assert preview.status_code == 200
        assert preview.json()["user_id"] == "inv-host"
        assert preview.json()["name"] == "Ali"
        assert preview.json()["relation"] == "none"

        rotated = host.post("/api/friends/invite", json={"rotate": True}).json()["code"]
        assert rotated != first
        assert viewer.get(f"/api/friends/invite/{first}").status_code == 404
        assert viewer.get(f"/api/friends/invite/{rotated}").status_code == 200
    finally:
        _cleanup(["inv-host", "inv-guest"])


def test_api_accept_creates_the_friendship_and_cleans_pending_requests():
    _seed("inv-a", "Ali")
    _seed("inv-b", "Sara")
    try:
        code = _client("inv-a").post("/api/friends/invite").json()["code"]
        # A normal request is already in flight when the link is opened.
        _client("inv-a").post("/api/friends/request", json={"user_id": "inv-b"})
        incoming = _client("inv-b").get("/api/friends").json()["incoming"]
        assert [row["user_id"] for row in incoming] == ["inv-a"]

        result = _client("inv-b").post(f"/api/friends/invite/{code}/accept")
        assert result.json() == {"status": "accepted"}
        # The stale request is gone; both sides list each other as friends.
        for uid, other in (("inv-a", "inv-b"), ("inv-b", "inv-a")):
            box = _client(uid).get("/api/friends").json()
            assert [row["user_id"] for row in box["friends"]] == [other]
            assert box["incoming"] == [] and box["outgoing"] == []
        # The preview now reports the relation too.
        assert _client("inv-b").get(
            f"/api/friends/invite/{code}"
        ).json()["relation"] == "friend"
        # Reopening is idempotent, never a second pair.
        assert _client("inv-b").post(
            f"/api/friends/invite/{code}/accept"
        ).json() == {"status": "already_friends"}
        assert len(habitflow.data.get("friendships", {})) == 1
    finally:
        _cleanup(["inv-a", "inv-b"])


def test_api_invite_edge_cases_self_unknown_and_gates():
    _seed("inv-self", "Mina")
    _seed("inv-guest", "Goly", guest=True)
    try:
        client = _client("inv-self")
        code = client.post("/api/friends/invite").json()["code"]
        # Your own link is not a way to friend yourself.
        assert client.post(f"/api/friends/invite/{code}/accept").json() == {"status": "self"}
        # Unknown codes are 404 on both read and write, with one Persian detail.
        for path in ("/api/friends/invite/nope", "/api/friends/invite/nope/accept"):
            response = client.post(path) if path.endswith("accept") else client.get(path)
            assert response.status_code == 404
            assert response.json()["detail"] == "این لینک دعوت معتبر نیست یا منقضی شده است."
        # Guests and anonymous callers never touch invite links.
        assert _client("inv-guest").post("/api/friends/invite").status_code == 403
        assert TestClient(app).get(f"/api/friends/invite/{code}").status_code == 401
        assert TestClient(app).post("/api/friends/invite").status_code == 401
    finally:
        _cleanup(["inv-self", "inv-guest"])
