"""Section 0.6 — one display-name resolver; deleted accounts never ranked.

The bug showed up on three screens at once because each one resolved a name
independently: Leaderboard re-implemented the lookup inline and leaked the raw
"Deleted Account" state string into a crowned #1 row, while Home and Settings
went through ``public_display_name`` and collapsed to an empty dash. These
tests pin the shared resolver and the query-level exclusion.
"""
from __future__ import annotations

from fastapi.testclient import TestClient

from backend import main as habitflow
from backend.api import SESSION_COOKIE, _create_browser_session, app
from backend.domain import names
from backend.services import progression

DELETED = "Deleted Account"
TODAY = habitflow.today_key()


def _user(xp: int, display_name: str = "", **extra) -> dict:
    return {
        "display_name": display_name, "habits": [], "days": {},
        "xp_total": xp, "xp_events": [], "xp_by_date": {TODAY: xp}, **extra,
    }


def _seed() -> tuple[str, list[str]]:
    users = habitflow.data.setdefault("users", {})
    viewer = "dn-viewer"
    users[viewer] = _user(10, "Viewer")
    live = [f"dn-live-{i}" for i in range(5)]
    for i, uid in enumerate(live):
        users[uid] = _user(100 - i * 10, f"User {i}")
    # Both outrank everyone: a Telegram-deleted account and a merged tombstone.
    deleted, merged = "dn-deleted", "dn-merged"
    users[deleted] = _user(5000, DELETED)
    users[merged] = _user(4000, "Old Name", merged_into="dn-viewer")
    return viewer, [deleted, merged, *live]


def _cleanup(uids: list[str]) -> None:
    users = habitflow.data.setdefault("users", {})
    for uid in uids:
        users.pop(uid, None)


def _ranked_ids(body: dict) -> set[str]:
    return {row["user_id"] for row in body["top3"]} | {row["user_id"] for row in body["window"]}


def test_deleted_and_merged_accounts_are_excluded_from_every_leaderboard_query():
    viewer, seeded = _seed()
    deleted, merged = seeded[0], seeded[1]
    try:
        client = TestClient(app)
        client.cookies.set(SESSION_COOKIE, _create_browser_session(viewer))
        for period in ("all", "today", "week", "month"):
            body = client.get(f"/api/leaderboard?period={period}&scope=global&window=2").json()
            ids = _ranked_ids(body)
            # Both hold the highest XP in the seed, so an unfiltered query would
            # put them at rank 1 — and top3 is always returned in full. Their
            # absence from `ids` therefore proves the query-level exclusion,
            # without asserting an absolute row count (other tests leave users
            # in the shared store).
            assert deleted not in ids, f"{deleted} ranked for period={period}"
            assert merged not in ids, f"{merged} ranked for period={period}"
            assert {row["user_id"] for row in body["top3"]}.isdisjoint({deleted, merged})
            assert DELETED not in str(body)
    finally:
        _cleanup(seeded)


def test_deleted_account_is_excluded_from_the_group_scope_too():
    viewer, seeded = _seed()
    deleted = seeded[0]
    group_id = "dn-group"
    # The viewer must be an active member too, otherwise the scope collapses to
    # just the viewer and the assertion passes without ever ranking anyone.
    habitflow.data.setdefault("groups", {})[group_id] = {
        "title": "گروه", "members": {uid: {"status": "active"} for uid in [viewer, *seeded]},
    }
    try:
        client = TestClient(app)
        client.cookies.set(SESSION_COOKIE, _create_browser_session(viewer))
        body = client.get("/api/leaderboard?period=all&scope=friends").json()
        ids = _ranked_ids(body)
        assert len(ids) > 3, f"scope collapsed to {ids}"
        assert deleted not in ids
        assert DELETED not in str(body)
    finally:
        _cleanup(seeded)
        habitflow.data.get("groups", {}).pop(group_id, None)


def test_the_resolvers_never_return_the_account_state_string():
    state = {"display_name": DELETED}
    assert names.is_deleted_account(state) is True
    assert names.public_display_name(state) == ""
    assert names.resolved_display_name(state) == ""

    merged = {"display_name": "Old Name", "merged_into": "email:someone@example.com"}
    assert names.is_deleted_account(merged) is True

    live = {"display_name": "Sara Karimi", "username": "sara"}
    assert names.is_deleted_account(live) is False
    assert names.public_display_name(live) == "Sara Karimi"
    # Surfaces resolve through the same function the API layer re-exports.
    assert habitflow.public_display_name(state) == ""
    assert habitflow.resolved_display_name(state) == ""


def test_no_surface_renders_the_raw_account_state_as_a_name():
    viewer, seeded = _seed()
    try:
        client = TestClient(app)
        client.cookies.set(SESSION_COOKIE, _create_browser_session(viewer))

        # Leaderboard rows.
        assert DELETED not in str(client.get("/api/leaderboard?period=all").json())
        # Home greeting / profile.
        overview = client.get("/api/overview")
        assert overview.status_code == 200
        assert DELETED not in str(overview.json())
        # Daily report.
        report = client.get("/api/daily-report")
        assert report.status_code == 200
        assert DELETED not in str(report.json())
        # Season standings (Profile / Home "top" strip).
        _, rows = progression.season_standings(habitflow.data, limit=50)
        assert all(DELETED not in str(row["name"]) for row in rows)
    finally:
        _cleanup(seeded)


def test_settings_identity_is_synced_from_the_telegram_login_payload(monkeypatch):
    import backend.api as api

    monkeypatch.setattr(api, "_verify_telegram_login", lambda payload: None)
    client = TestClient(app)
    response = client.post("/api/auth/telegram", json={
        "id": 77001, "first_name": "Sara", "last_name": "Karimi",
        "username": "sara_k", "photo_url": "", "auth_date": 1, "hash": "x",
    })
    assert response.status_code == 200, response.text
    user = habitflow.data["users"]["77001"]
    # Both Settings fields were rendering as dashes because the widget verified
    # payload.username and then dropped it.
    assert user["username"] == "sara_k"
    assert habitflow.public_display_name(user) == "Sara Karimi"
    habitflow.data["users"].pop("77001", None)


def test_bot_deep_link_login_persists_the_telegram_identity():
    from backend.services import telegram_linking as tlink

    started = tlink.start_login_request(habitflow.data, "nonce-06")
    status, info = tlink.complete_link(habitflow.data, started["code"], 77002, "sara_k")
    assert status == "linked", status
    user = habitflow.data["users"]["77002"]
    # The handle was previously written to the request row only.
    assert user["username"] == "sara_k"

    class _TgUser:
        username = "sara_k"
        full_name = "Sara Karimi"

    # The account is created with display_name="" and nothing filled it in.
    assert habitflow.public_display_name(user) == ""
    habitflow.backfill_telegram_display_name(77002, _TgUser())
    user = habitflow.data["users"]["77002"]
    assert habitflow.public_display_name(user) == "Sara Karimi"
    assert user["username"] == "sara_k"
    habitflow.data["users"].pop("77002", None)
