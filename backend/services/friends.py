"""Direct account-to-account friendships.

Requests and friendships live in the main data store like every other first
class relation (no second store to fall out of sync). Two rules keep the pair
from ever diverging:

  * a friendship is stored ONCE under a sorted pair key, so "A added B" and
    "B added A" cannot become two different rows;
  * a request is directional and is deleted the moment it is answered —
    accepting creates the pair, declining/cancelling just drops the row.

Every uid is normalised to str(): the store keys users as strings, while the
auth layer hands out ints for Telegram identities.
"""
from __future__ import annotations

import secrets
from datetime import datetime, timezone
from typing import Any

# A request can only exist between real accounts; this is just an abuse cap.
MAX_PENDING_PER_USER = 100


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _requests(data: dict[str, Any]) -> list[dict[str, Any]]:
    rows = data.setdefault("friend_requests", [])
    return rows if isinstance(rows, list) else []


def friendships(data: dict[str, Any]) -> dict[str, Any]:
    pairs = data.setdefault("friendships", {})
    return pairs if isinstance(pairs, dict) else {}


def pair_key(a: Any, b: Any) -> str:
    return "|".join(sorted((str(a), str(b))))


def are_friends(data: dict[str, Any], a: Any, b: Any) -> bool:
    return pair_key(a, b) in friendships(data)


def friend_ids(data: dict[str, Any], uid: Any) -> set[str]:
    me = str(uid)
    out: set[str] = set()
    for key in friendships(data):
        left, sep, right = key.partition("|")
        if not sep:
            continue
        if left == me:
            out.add(right)
        elif right == me:
            out.add(left)
    return out


def _find_request(rows: list[dict[str, Any]], from_uid: Any, to_uid: Any) -> dict[str, Any] | None:
    a, b = str(from_uid), str(to_uid)
    for row in rows:
        if str(row.get("from")) == a and str(row.get("to")) == b:
            return row
    return None


def send_request(data: dict[str, Any], from_uid: Any, to_uid: Any) -> str:
    """Queue (or auto-accept) a friend request. Returns the outcome:

    self | already_friends | pending | sent | mutual | rate_limited
    """
    a, b = str(from_uid), str(to_uid)
    if a == b:
        return "self"
    if are_friends(data, a, b):
        return "already_friends"
    rows = _requests(data)
    if _find_request(rows, a, b):
        return "pending"
    # A request coming back the other way is an acceptance in disguise: both
    # sides already said yes, so materialise the pair instead of stacking two
    # rows that would each need a separate confirm. The standing row runs the
    # other way (from=to_uid, to=from_uid), which is exactly what respond()
    # looks for when responder=from_uid.
    if _find_request(rows, b, a):
        respond(data, responder=a, requester=b, accept=True)
        return "mutual"
    pending_for_me = sum(1 for row in rows if str(row.get("from")) == a)
    if pending_for_me >= MAX_PENDING_PER_USER:
        return "rate_limited"
    rows.append({"from": a, "to": b, "created_at": _now()})
    return "sent"


def respond(data: dict[str, Any], responder: Any, requester: Any, accept: bool) -> str:
    """Answer an incoming request. Returns accepted | declined | not_found."""
    rows = _requests(data)
    row = _find_request(rows, str(requester), str(responder))
    if row is None:
        return "not_found"
    rows.remove(row)
    if accept:
        friendships(data)[pair_key(responder, requester)] = {"created_at": _now()}
        return "accepted"
    return "declined"


def cancel_request(data: dict[str, Any], from_uid: Any, to_uid: Any) -> str:
    """Withdraw an outgoing (or decline an incoming) request: dropped | not_found."""
    rows = _requests(data)
    row = _find_request(rows, from_uid, to_uid) or _find_request(rows, to_uid, from_uid)
    if row is None:
        return "not_found"
    rows.remove(row)
    return "dropped"


def remove_friend(data: dict[str, Any], a: Any, b: Any) -> str:
    """Unfriend. Returns removed | not_found."""
    key = pair_key(a, b)
    if key in friendships(data):
        friendships(data).pop(key, None)
        return "removed"
    return "not_found"


def lists(data: dict[str, Any], uid: Any) -> dict[str, list[str]]:
    """uid's friendships split into accepted / waiting-on-me / waiting-on-them."""
    me = str(uid)
    incoming: list[str] = []
    outgoing: list[str] = []
    for row in _requests(data):
        source, target = str(row.get("from")), str(row.get("to"))
        if target == me:
            incoming.append(source)
        elif source == me:
            outgoing.append(target)
    return {
        "friends": sorted(friend_ids(data, me)),
        "incoming": incoming,
        "outgoing": outgoing,
    }


def relation(data: dict[str, Any], a: Any, b: Any) -> str:
    """How (a, b) currently stands: friend | outgoing | incoming | none."""
    if are_friends(data, a, b):
        return "friend"
    rows = _requests(data)
    if _find_request(rows, a, b):
        return "outgoing"
    if _find_request(rows, b, a):
        return "incoming"
    return "none"


# --- invite links -----------------------------------------------------------
# A link is a credential: anyone holding it can become the sharer's friend, so
# the code is random URL-safe bytes (72 bits — guessing one is not a thing) and
# rotating it is how a shared-around link gets revoked.

def get_or_create_invite(data: dict[str, Any], uid: Any, rotate: bool = False) -> str | None:
    """The account's invite code, minted on first ask.

    None only when the account row itself is gone (the endpoint treats that
    as 404 rather than minting an orphan code).
    """
    user = (data.get("users") or {}).get(str(uid))
    if not isinstance(user, dict):
        return None
    stored = user.get("friend_invite")
    code = stored.get("code") if isinstance(stored, dict) else None
    if not isinstance(code, str) or not code or rotate:
        code = secrets.token_urlsafe(9)
        user["friend_invite"] = {"code": code, "created_at": _now()}
    return code


def find_invite_host(data: dict[str, Any], code: Any) -> str | None:
    """The uid whose link this is; None for blank or unknown codes."""
    needle = str(code or "").strip()
    if not needle:
        return None
    for key, user in (data.get("users") or {}).items():
        if not isinstance(user, dict):
            continue
        stored = user.get("friend_invite")
        if isinstance(stored, dict) and str(stored.get("code") or "") == needle:
            return key
    return None


def accept_invite(data: dict[str, Any], uid: Any, host: Any) -> str:
    """Turn an opened link into a friendship.

    Both sides already consented — the host shared the link, the guest clicked
    it — so no request round-trip is staged: the pair materialises directly,
    and any standing request between the two is dropped (it would only be a
    stale row now). Returns self | already_friends | accepted.
    """
    a, b = str(uid), str(host)
    if a == b:
        return "self"
    if are_friends(data, a, b):
        return "already_friends"
    rows = _requests(data)
    for row in list(rows):
        if {str(row.get("from")), str(row.get("to"))} == {a, b}:
            rows.remove(row)
    friendships(data)[pair_key(a, b)] = {"created_at": _now()}
    return "accepted"
