"""Group owner link + verified Telegram chat link (Section 9.12)."""
from __future__ import annotations

from fastapi.testclient import TestClient

from backend.api import SESSION_COOKIE, _create_browser_session, app
from backend import main as habitflow
from backend.migrations import run_migrations
from backend.services import groups as groups_service


def _client(uid: str) -> TestClient:
    habitflow.data.setdefault("users", {}).setdefault(uid, {
        "display_name": uid, "habits": [], "days": {}, "focus_sessions": [],
    })
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, _create_browser_session(uid))
    return client


def test_creator_becomes_owner_and_group_is_linked():
    data: dict = {}
    group = groups_service.ensure_group(data, -1009111, "گروه تازه", "group",
                                        created_by="email:creator")
    assert group["telegram_chat_id"] == "-1009111"
    member = group["members"]["email:creator"]
    assert member["role"] == "owner"
    assert member["status"] == "active"
    # Re-ensuring an existing group must not disturb the stored owner.
    groups_service.ensure_group(data, -1009111, "عنوان دیگر", "group")
    assert group["members"]["email:creator"]["role"] == "owner"


def test_migration_v9_backfills_owner_and_numeric_link_only():
    payload = {
        "version": 8,
        "groups": {
            "creator-group": {
                "id": "creator-group", "created_by": "u-early",
                "members": {
                    "u-late": {"status": "active", "role": "admin", "joined_at": "2026-01-01"},
                    "u-early": {"status": "active", "role": "member", "joined_at": "2026-02-01"},
                },
            },
            "-1009222": {
                "id": "-1009222",
                "members": {
                    "u-a": {"status": "active", "role": "member", "joined_at": "2026-03-01"},
                    "u-b": {"status": "active", "role": "member", "joined_at": "2026-01-01"},
                },
            },
            "already-owned": {
                "id": "already-owned",
                "members": {"u-c": {"status": "active", "role": "owner"}},
            },
            "no-active": {"id": "no-active", "members": {}},
        },
    }
    run_migrations(payload)
    assert payload["version"] == 9
    groups = payload["groups"]
    # created_by wins even when a different member joined earlier.
    assert groups["creator-group"]["members"]["u-early"]["role"] == "owner"
    assert groups["creator-group"]["members"]["u-late"]["role"] == "admin"
    # No created_by: earliest joined_at becomes owner.
    assert groups["-1009222"]["members"]["u-b"]["role"] == "owner"
    assert groups["-1009222"]["members"]["u-a"]["role"] == "member"
    # An existing owner is untouched; an ownerless-but-empty group stays as-is.
    assert groups["already-owned"]["members"]["u-c"]["role"] == "owner"
    assert "no_active" not in groups["no-active"]["members"]
    # Numeric ids get the verified chat link; non-numeric hand-seeded ids do not.
    assert groups["-1009222"].get("telegram_chat_id") == "-1009222"
    assert "telegram_chat_id" not in groups["creator-group"]
    # The migration is idempotent.
    run_migrations(payload)
    assert groups["-1009222"]["members"]["u-b"]["role"] == "owner"


def test_linked_web_user_gets_group_access_and_role_ops():
    chat_id = "-1009333"
    habitflow.data.setdefault("groups", {})[chat_id] = {
        "id": chat_id, "title": "گروه لینک‌شده", "chat_type": "group", "active": True,
        "telegram_chat_id": chat_id,
        "members": {
            "99887766": {"status": "active", "role": "owner", "first_name": "مالک تلگرام"},
        },
    }
    try:
        # The web account's identity resolves through the explicit linking table.
        user = habitflow.get_user("email:linked-web")
        user["email_auth"] = {"telegram_linked": True, "telegram_linked_id": "99887766"}
        try:
            groups_list = _client("email:linked-web").get("/api/groups").json()["groups"]
            assert [g["id"] for g in groups_list] == [chat_id]
            assert groups_list[0]["current_user_role"] == "owner"

            detail = _client("email:linked-web").get(f"/api/groups/{chat_id}").json()
            assert detail["group"]["current_user_role"] == "owner"
            assert detail["group"]["telegram_chat_id"] == chat_id
            assert detail["challenges"][0]["progress_value"] == 0

            # Role operations follow the resolved role, not the raw uid table.
            ok = _client("email:linked-web").patch(
                f"/api/groups/{chat_id}", json={"title": "عنوان لینک‌شده"},
            )
            assert ok.status_code == 200, ok.text

            # An unrelated web account is rejected outright.
            assert _client("email:stranger").get(f"/api/groups/{chat_id}").status_code == 403
        finally:
            user.pop("email_auth", None)
    finally:
        habitflow.data["groups"].pop(chat_id, None)


def test_admin_cannot_remove_the_owner():
    chat_id = "-1009444"
    habitflow.data.setdefault("groups", {})[chat_id] = {
        "id": chat_id, "title": "گروه حذف مالک", "chat_type": "group", "active": True,
        "members": {
            "owner-7": {"status": "active", "role": "owner", "first_name": "مالک"},
            "admin-7": {"status": "active", "role": "admin", "first_name": "ادمین"},
        },
    }
    try:
        owner_url = f"/api/groups/{chat_id}/members/owner-7"
        assert _client("admin-7").delete(owner_url).status_code == 403
        # Self-removal stays blocked too — the owner cannot leave via this route.
        assert _client("owner-7").delete(owner_url).status_code == 403
        assert habitflow.data["groups"][chat_id]["members"]["owner-7"]["role"] == "owner"
    finally:
        habitflow.data["groups"].pop(chat_id, None)


def test_group_responses_expose_description_and_telegram_fields():
    chat_id = "-1009555"
    habitflow.data.setdefault("groups", {})[chat_id] = {
        "id": chat_id, "title": "گروه توضیح", "description": "توضیح گروه آزمون",
        "chat_type": "group", "active": True, "telegram_chat_id": chat_id,
        "members": {
            "123456789": {"status": "active", "role": "owner", "first_name": "مالک"},
            "desc-member": {"status": "active", "role": "member", "first_name": "عضو"},
        },
    }
    try:
        summary = _client("desc-member").get("/api/groups").json()["groups"][0]
        assert summary["description"] == "توضیح گروه آزمون"
        assert summary["current_user_role"] == "member"

        detail = _client("123456789").get(f"/api/groups/{chat_id}").json()
        assert detail["group"]["description"] == "توضیح گروه آزمون"
        assert detail["group"]["telegram_chat_id"] == chat_id
        by_uid = {m["user_id"]: m for m in detail["members"]}
        # Digit member ids are Telegram ids; email-keyed web members expose none.
        assert by_uid["123456789"]["telegram_user_id"] == "123456789"
        assert by_uid["desc-member"]["telegram_user_id"] is None
        assert "telegram_user_id" in by_uid["desc-member"]
    finally:
        habitflow.data["groups"].pop(chat_id, None)
