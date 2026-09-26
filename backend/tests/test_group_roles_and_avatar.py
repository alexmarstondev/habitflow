"""Group authorization (Section 9.12) and avatar upload validation (Section 17)."""
from __future__ import annotations

import base64

from fastapi.testclient import TestClient

from backend.api import SESSION_COOKIE, _create_browser_session, app
import backend.api as api
from backend import main as habitflow
from backend.services import groups as groups_service


def _client(uid: str) -> TestClient:
    habitflow.data.setdefault("users", {}).setdefault(uid, {
        "display_name": uid, "habits": [], "days": {}, "focus_sessions": [],
    })
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, _create_browser_session(uid))
    return client


def _seed_group() -> str:
    chat_id = "-1009000"
    habitflow.data.setdefault("groups", {})[chat_id] = {
        "id": chat_id, "title": "گروه آزمون", "chat_type": "group", "active": True,
        "members": {
            "owner-1": {"status": "active", "role": "owner", "first_name": "مالک"},
            "admin-1": {"status": "active", "role": "admin", "first_name": "ادمین"},
            "member-1": {"status": "active", "role": "member", "first_name": "عضو"},
        },
    }
    for uid in ("owner-1", "admin-1", "member-1"):
        habitflow.data.setdefault("users", {}).setdefault(uid, {"display_name": uid, "habits": [], "days": {}})
    return chat_id


def test_member_role_defaults_and_rank():
    assert groups_service.member_role({}) == "member"
    assert groups_service.member_role({"role": "bogus"}) == "member"
    assert groups_service.has_role({"role": "owner"}, "admin") is True
    assert groups_service.has_role({"role": "member"}, "admin") is False
    assert groups_service.has_role({"role": "admin"}, "owner") is False


def test_group_detail_reports_server_side_role():
    chat_id = _seed_group()
    try:
        body = _client("member-1").get(f"/api/groups/{chat_id}").json()
        assert body["group"]["current_user_role"] == "member"
        roles = {m["user_id"]: m["role"] for m in body["members"]}
        assert roles == {"owner-1": "owner", "admin-1": "admin", "member-1": "member"}
    finally:
        habitflow.data["groups"].pop(chat_id, None)


def test_rename_requires_admin_role_server_side():
    chat_id = _seed_group()
    try:
        payload = {"title": "عنوان جدید"}
        assert _client("member-1").patch(f"/api/groups/{chat_id}", json=payload).status_code == 403
        assert _client("admin-1").patch(f"/api/groups/{chat_id}", json=payload).status_code == 200
        assert habitflow.data["groups"][chat_id]["title"] == "عنوان جدید"
        # A non-member is rejected outright.
        assert _client("outsider-9").patch(f"/api/groups/{chat_id}", json=payload).status_code == 403
    finally:
        habitflow.data["groups"].pop(chat_id, None)


def test_only_owner_can_change_admin_roles_and_nobody_self_promotes():
    chat_id = _seed_group()
    try:
        url = f"/api/groups/{chat_id}/members/member-1/role"
        assert _client("admin-1").post(url, json={"role": "admin"}).status_code == 403
        assert _client("owner-1").post(url, json={"role": "admin"}).status_code == 200
        assert habitflow.data["groups"][chat_id]["members"]["member-1"]["role"] == "admin"
        self_url = f"/api/groups/{chat_id}/members/owner-1/role"
        assert _client("owner-1").post(self_url, json={"role": "member"}).status_code == 403
    finally:
        habitflow.data["groups"].pop(chat_id, None)


def test_member_removal_requires_admin_and_blocks_self():
    chat_id = _seed_group()
    try:
        url = f"/api/groups/{chat_id}/members/member-1"
        assert _client("member-1").delete(url).status_code == 403
        assert _client("admin-1").delete(url).status_code == 200
        self_url = f"/api/groups/{chat_id}/members/admin-1"
        assert _client("admin-1").delete(self_url).status_code == 403
    finally:
        habitflow.data["groups"].pop(chat_id, None)


def test_telegram_connected_requires_a_verified_link():
    client = _client("email:unlinked")
    assert client.get("/api/telegram/connection").json()["connected"] is False
    user = habitflow.get_user("email:unlinked")
    user["email_auth"] = {"telegram_linked": True}          # flag without an id
    assert client.get("/api/telegram/connection").json()["connected"] is False
    user["email_auth"]["telegram_linked_id"] = "99887766"
    assert client.get("/api/telegram/connection").json()["connected"] is True
    user["email_auth"]["telegram_linked_id"] = "not-a-number"
    assert client.get("/api/telegram/connection").json()["connected"] is False


def test_avatar_upload_validates_real_image_bytes():
    client = _client("avatar-validate")
    # A declared image MIME type with non-image bytes must be refused.
    svg = base64.b64encode(b"<svg onload=alert(1)></svg>").decode()
    assert client.post("/api/profile/avatar", json={"data_url": f"data:image/svg+xml;base64,{svg}"}).status_code == 415
    # A real 1x1 PNG is accepted and stored server-side.
    png = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
    )
    ok = client.post("/api/profile/avatar", json={"data_url": f"data:image/png;base64,{base64.b64encode(png).decode()}"})
    assert ok.status_code == 200, ok.text
    assert habitflow.load_data()["users"]["avatar-validate"]["avatar_data"].startswith("data:image/png;base64,")
    assert client.delete("/api/profile/avatar").json()["ok"] is True
    assert "avatar_data" not in habitflow.load_data()["users"]["avatar-validate"]
