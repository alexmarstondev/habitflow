"""Friends: request lifecycle, pairing invariants, and the API surface.

The pair key is the load-bearing invariant — "A added B" and "B added A" must
never become two rows — so most of these tests exist to prove that one rule
holds from every direction, including through the HTTP layer.
"""
from __future__ import annotations

from fastapi.testclient import TestClient

from backend import main as habitflow
from backend.api import SESSION_COOKIE, _create_browser_session, app
from backend.services import friends


def make_data() -> dict:
    return {"version": 3, "users": {}}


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

def test_send_then_accept_creates_exactly_one_pair():
    data = make_data()
    assert friends.send_request(data, "a", "b") == "sent"
    # The request is pending in one direction only.
    assert friends.lists(data, "a")["outgoing"] == ["b"]
    assert friends.lists(data, "b")["incoming"] == ["a"]
    # A duplicate send is a no-op, not a second row.
    assert friends.send_request(data, "a", "b") == "pending"
    assert len(data["friend_requests"]) == 1

    assert friends.respond(data, responder="b", requester="a", accept=True) == "accepted"
    assert data["friend_requests"] == []
    assert friends.are_friends(data, "a", "b") is True
    assert friends.are_friends(data, "b", "a") is True
    # One pair, one key — regardless of which side is asked.
    assert len(data["friendships"]) == 1
    assert set(friends.friend_ids(data, "a")) == {"b"}
    assert set(friends.friend_ids(data, "b")) == {"a"}


def test_pair_key_is_direction_independent():
    assert friends.pair_key("a", "b") == friends.pair_key("b", "a")
    # Int and str uids collide on purpose: auth hands out ints for Telegram.
    assert friends.pair_key(42, "x") == friends.pair_key("x", 42)


def test_mutual_requests_become_friends_without_two_confirms():
    data = make_data()
    friends.send_request(data, "a", "b")
    # b asking a back is an acceptance in disguise (Section: friends UX).
    assert friends.send_request(data, "b", "a") == "mutual"
    assert data["friend_requests"] == []
    assert friends.are_friends(data, "a", "b") is True


def test_declining_leaves_no_state_behind():
    data = make_data()
    friends.send_request(data, "a", "b")
    assert friends.respond(data, responder="b", requester="a", accept=False) == "declined"
    assert data["friend_requests"] == []
    assert data.get("friendships", {}) == {}
    # Answering a request that is gone is an explicit not_found, not a crash.
    assert friends.respond(data, responder="b", requester="a", accept=True) == "not_found"


def test_self_and_already_friends_are_refused_before_any_write():
    data = make_data()
    assert friends.send_request(data, "a", "a") == "self"
    assert "friend_requests" not in data or data["friend_requests"] == []

    friends.send_request(data, "a", "b")
    friends.respond(data, responder="b", requester="a", accept=True)
    assert friends.send_request(data, "a", "b") == "already_friends"
    assert len(data["friendships"]) == 1


def test_cancel_works_from_either_side_and_unfriend_removes_the_pair():
    data = make_data()
    friends.send_request(data, "a", "b")
    # The target can decline by withdrawing the row too.
    assert friends.cancel_request(data, "b", "a") == "dropped"
    assert data["friend_requests"] == []

    friends.send_request(data, "a", "b")
    assert friends.cancel_request(data, "a", "b") == "dropped"
    assert friends.cancel_request(data, "a", "b") == "not_found"

    friends.send_request(data, "a", "b")
    friends.respond(data, responder="b", requester="a", accept=True)
    assert friends.remove_friend(data, "b", "a") == "removed"
    assert friends.are_friends(data, "a", "b") is False
    assert friends.remove_friend(data, "b", "a") == "not_found"


def test_relation_reports_every_state():
    data = make_data()
    assert friends.relation(data, "a", "b") == "none"
    friends.send_request(data, "a", "b")
    assert friends.relation(data, "a", "b") == "outgoing"
    assert friends.relation(data, "b", "a") == "incoming"
    friends.respond(data, responder="b", requester="a", accept=True)
    assert friends.relation(data, "a", "b") == "friend"
    assert friends.relation(data, "b", "a") == "friend"


# ---------------------------------------------------------------------------
# API level
# ---------------------------------------------------------------------------

def test_api_request_accept_and_list_round_trip():
    _seed("fr-a", "Ali")
    _seed("fr-b", "Sara")
    try:
        assert _client("fr-a").post(
            "/api/friends/request", json={"user_id": "fr-b"},
        ).json() == {"status": "sent"}

        as_b = _client("fr-b")
        inbox = as_b.get("/api/friends").json()
        assert [row["user_id"] for row in inbox["incoming"]] == ["fr-a"]
        assert inbox["friends"] == [] and inbox["outgoing"] == []

        assert as_b.post(
            "/api/friends/respond", json={"user_id": "fr-a", "accept": True},
        ).json() == {"status": "accepted"}

        for uid in ("fr-a", "fr-b"):
            box = _client(uid).get("/api/friends").json()
            assert [row["user_id"] for row in box["friends"]] == [
                "fr-b" if uid == "fr-a" else "fr-a"
            ]
            assert box["incoming"] == [] and box["outgoing"] == []
    finally:
        _cleanup(["fr-a", "fr-b"])


def test_api_refuses_self_unknown_and_guest_targets():
    _seed("fr-self")
    _seed("fr-guest", "Guest", guest=True)
    try:
        client = _client("fr-self")
        assert client.post("/api/friends/request", json={"user_id": "fr-self"}).status_code == 400
        assert client.post("/api/friends/request", json={"user_id": "missing"}).status_code == 404
        assert client.post("/api/friends/request", json={"user_id": "fr-guest"}).status_code == 404
        # Responding to a request that was never sent is a 404, not a silent ok.
        assert client.post(
            "/api/friends/respond", json={"user_id": "fr-x", "accept": True},
        ).status_code == 404
        assert client.delete("/api/friends/fr-x").status_code == 404
    finally:
        _cleanup(["fr-self", "fr-guest"])


def test_api_search_matches_public_identity_and_hides_the_rest():
    _seed("fr-me", "Mina")
    _seed("fr-match", "Sara Karimi", username="sara_k")
    _seed("fr-deleted", "Ghost", display_name="Deleted Account")
    _seed("fr-guest", "Guesty", guest=True)
    try:
        client = _client("fr-me")
        by_username = client.get("/api/friends/search", params={"q": "sara_k"}).json()["users"]
        assert [row["user_id"] for row in by_username] == ["fr-match"]
        assert by_username[0]["relation"] == "none"
        # Display-name substring works too (case-insensitive).
        names = client.get("/api/friends/search", params={"q": "sara"}).json()["users"]
        assert [row["user_id"] for row in names] == ["fr-match"]
        # The requester, deleted accounts and guests never appear.
        assert client.get("/api/friends/search", params={"q": "mina"}).json()["users"] == []
        assert client.get("/api/friends/search", params={"q": "ghost"}).json()["users"] == []
        assert client.get("/api/friends/search", params={"q": "guest"}).json()["users"] == []
        # Too-short needles return nothing instead of listing the whole store.
        assert client.get("/api/friends/search", params={"q": "s"}).json()["users"] == []
        # Once the request is out, the relation is visible to the searcher.
        client.post("/api/friends/request", json={"user_id": "fr-match"})
        again = client.get("/api/friends/search", params={"q": "sara_k"}).json()["users"]
        assert again[0]["relation"] == "outgoing"
    finally:
        _cleanup(["fr-me", "fr-match", "fr-deleted", "fr-guest"])


def test_api_search_never_serializes_the_account_state_string():
    _seed("fr-me2", "Mina")
    _seed("fr-del2", "Old", display_name="Deleted Account")
    try:
        body = _client("fr-me2").get("/api/friends/search", params={"q": "old"}).text
        assert "Deleted Account" not in body
    finally:
        _cleanup(["fr-me2", "fr-del2"])


def test_api_unfriend_removes_the_pair_from_both_sides():
    _seed("fr-u1")
    _seed("fr-u2")
    try:
        _client("fr-u1").post("/api/friends/request", json={"user_id": "fr-u2"})
        _client("fr-u2").post("/api/friends/respond", json={"user_id": "fr-u1", "accept": True})

        assert _client("fr-u1").delete("/api/friends/fr-u2").json() == {"status": "removed"}
        for uid in ("fr-u1", "fr-u2"):
            assert _client(uid).get("/api/friends").json()["friends"] == []
    finally:
        _cleanup(["fr-u1", "fr-u2"])


def test_leaderboard_friends_scope_ranks_direct_friends_and_nobody_else():
    """The دوستان board must show accepted friends, not only group peers."""
    _seed("fr-lb", "Leader")
    _seed("fr-pal", "Pal", xp_total=90000)
    _seed("fr-stranger", "Stranger", xp_total=80000)
    try:
        client = _client("fr-lb")
        client.post("/api/friends/request", json={"user_id": "fr-pal"})
        _client("fr-pal").post("/api/friends/respond", json={"user_id": "fr-lb", "accept": True})

        def ids(scope: str) -> set[str]:
            body = client.get(f"/api/leaderboard?period=all&scope={scope}&window=10").json()
            return {row["user_id"] for row in body["top3"]} | {row["user_id"] for row in body["window"]}

        global_ids, friend_ids = ids("global"), ids("friends")
        # The stranger outranks the friend globally, so their absence below is
        # the scope filter working — not a ranking coincidence.
        assert {"fr-pal", "fr-stranger"} <= global_ids
        assert "fr-pal" in friend_ids, "friend missing from the friends board"
        assert "fr-stranger" not in friend_ids, "stranger leaked into the friends board"
    finally:
        _cleanup(["fr-lb", "fr-pal", "fr-stranger"])


def test_friends_requires_a_registered_account():
    _seed("fr-gate", guest=True)
    try:
        assert _client("fr-gate").get("/api/friends").status_code == 403
        assert _client("fr-gate").get("/api/friends/search", params={"q": "anything"}).status_code == 403
    finally:
        _cleanup(["fr-gate"])
