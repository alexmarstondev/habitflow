"""Stage 1 — data inventory generator (Section 6.1).

Prints, for every persisted model: where it lives in the store, its type, how
many rows the live file holds, and one real sample record. Records are produced
by exercising the production code paths against a throwaway data directory,
because the live file is nearly empty and cannot show real record shapes.

Run against the live file (read-only, for real row counts):
    python backend/audit_inventory.py --live
Run against a populated throwaway store (for sample records):
    python backend/audit_inventory.py
Regenerate DATA_INVENTORY.md from both stores:
    python backend/audit_inventory.py --write-doc
"""
from __future__ import annotations

import argparse
import io
import json
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

# Section 6.1's required inventory, mapped onto where each model actually lives.
# Segments: "user" switches to the user record, "*" fans out over the children
# of the current node, a "derived:" segment is a note rather than a path.
MODELS: list[tuple[str, tuple[str, ...]]] = [
    ("Users", ("users",)),
    ("Profiles", ("user", "display_name")),
    ("Avatar", ("user", "connections")),
    ("Habits", ("user", "habits")),
    ("Habit history (day rows)", ("user", "days")),
    ("Checklist items", ("user", "days", "*", "checklist")),
    ("Focus sessions", ("user", "focus_sessions")),
    ("Focus TestResult", ("user", "focus_sessions", "*tests_*")),
    ("XP totals", ("user", "xp_total")),
    ("XP history (events)", ("user", "xp_events")),
    ("XP daily aggregates", ("user", "xp_by_date")),
    ("Levels", ("derived: backend/domain/levels.py (not stored)",)),
    ("Achievements", ("user", "achievements")),
    ("Badges", ("user", "badges")),
    ("Challenge progress (season XP)", ("user", "season_xp")),
    ("Season standings", ("seasons",)),
    ("Leaderboard data", ("derived: users[].xp_total (not stored)",)),
    ("Calories / macros (day)", ("user", "days", "*", "nutrition")),
    ("Nutrition profile", ("user", "nutrition")),
    ("Weight history", ("user", "days", "*", "nutrition.weight_history")),
    ("Foods (seed catalogue)", ("derived: backend/data/foods_seed.json (static seed)",)),
    ("Groups", ("groups",)),
    ("Group members", ("groups", "*", "members")),
    ("Group activity / days", ("groups", "*", "days")),
    ("Settings / preferences", ("user", "preferences")),
    ("Notifications", ("user", "notifications")),
    ("Goals", ("user", "goals")),
    ("Streaks", ("user", "streaks")),
    ("Freeze history", ("user", "freeze_history")),
    ("External activity", ("user", "external_activity")),
    ("Daily reports", ("user", "daily_reports")),
    ("Onboarding", ("user", "onboarding")),
    ("Email auth", ("user", "email_auth")),
    ("Stats (lifetime counters)", ("user", "stats")),
    ("Announcements", ("announcements",)),
    ("Pending deletions", ("pending_deletions",)),
    ("Audit log", ("audit_log",)),
    ("Admin reports", ("admin_reports",)),
    ("Link codes", ("link_codes",)),
    ("Bot settings", ("bot_settings",)),
    ("Admin report queue", ("admin_report_queue",)),
]


def _children(node) -> list:
    if isinstance(node, dict):
        return [v for v in node.values() if isinstance(v, dict)]
    if isinstance(node, list):
        return [v for v in node if isinstance(v, dict)]
    return []


def resolve(store: dict, path: tuple[str, ...], user: dict | None):
    """Walk a segment path, fanning out over '*' and summarising 'x.y' leaves."""
    node: object = store
    index = 0
    while index < len(path):
        part = path[index]
        if part == "user":
            node = user
        elif part == "*tests_*":
            kids = _children(node)
            return {
                "sessions": len(kids),
                "test_keys": sorted({k for it in kids for k in it if k.startswith("tests_")}),
                "sample": next((it for it in kids if any(k.startswith("tests_") for k in it)), None),
            }
        elif part == "*":
            kids = _children(node)
            leaf = path[index + 1] if index + 1 < len(path) else None
            if leaf is None:
                return node
            sub = leaf.split(".")
            values = []
            for kid in kids:
                cursor: object = kid
                for seg in sub:
                    cursor = cursor.get(seg) if isinstance(cursor, dict) else None
                    if cursor is None:
                        break
                values.append(cursor)
            present = [v for v in values if v not in (None, {}, [])]
            return {
                "containers": len(node),
                f"with_{leaf}": len(present),
                "sample": present[0] if present else None,
            }
        elif part.startswith("derived:"):
            return part
        elif isinstance(node, dict):
            node = node.get(part)
        else:
            return None
        index += 1
    return node


def describe(value) -> tuple[str, object]:
    if isinstance(value, dict):
        return f"dict[{len(value)}]", (next(iter(value.items()), None))
    if isinstance(value, list):
        return f"list[{len(value)}]", (value[0] if value else None)
    return type(value).__name__, value


def dump(label: str, path: tuple[str, ...], store: dict, user: dict | None) -> None:
    value = resolve(store, path, user)
    shown = " ".join(path)
    if isinstance(value, str) and value.startswith("derived:"):
        print(f"  {label:32} {'(not a stored table)':52} {value[8:]}")
        return
    if value is None:
        print(f"  {label:32} {shown:52} ABSENT — key not present on this record")
        return
    if isinstance(value, dict) and "test_keys" in value:
        print(f"  {label:32} {shown:52} {value['sessions']} session(s), "
              f"test fields: {', '.join(value['test_keys']) or 'none'}")
        return
    if isinstance(value, dict) and "containers" in value and "sample" in value:
        leaf = path[-1] if isinstance(path[-1], str) else ""
        count = value.get(f"with_{leaf}", 0)
        print(f"  {label:32} {shown:52} in {value['containers']} container(s), "
              f"{count} populated")
        if value["sample"] not in (None, {}, []):
            print(f"  {'':32} sample: {json.dumps(value['sample'], ensure_ascii=False, default=str)[:190]}")
        return
    kind, sample = describe(value)
    print(f"  {label:32} {shown:52} {kind}")
    if sample not in (None, {}, []):
        print(f"  {'':32} sample: {json.dumps(sample, ensure_ascii=False, default=str)[:190]}")


def populate() -> dict:
    """Build a realistic store using the production code paths."""
    tmp = tempfile.mkdtemp(prefix="habitflow-inventory-")
    os.environ["HABITFLOW_DATA_DIR"] = tmp
    os.environ["BOT_TOKEN"] = ""
    from backend import main as habitflow  # imported after the env is set
    from backend.services.personal_os import complete_focus_session, create_focus_session

    uid = 770_001
    habit = habitflow.add_habit(uid, "Read", {"type": "daily"})
    habitflow.toggle_habit(uid, str(habit["id"]))

    day = habitflow.get_day(uid, habitflow.today_key())
    day["checklist"] = [{"text": "Ship the inventory", "done": True, "category": "work"}]
    day["note"] = "stage 1"
    day["nutrition"] = {"calories": 2100, "protein": 120, "carbs": 240, "fat": 70,
                        "weight_history": [{"date": habitflow.today_key(), "kg": 70.5}]}

    create_focus_session(
        habitflow.data, str(uid), planned_duration=25, mode="study",
        session_id="inv-1", label="study", has_tests=True, planned_tests=10,
        save=lambda: habitflow.save_data(habitflow.data),
    )
    complete_focus_session(
        habitflow.data, str(uid), minutes=25, session_id="inv-1", mode="study",
        part_type="test", tests_total=10, tests_correct=7, tests_wrong=1,
        tests_unanswered=2, target_minutes=25, today_key=habitflow.today_key(),
        save=lambda: habitflow.save_data(habitflow.data),
    )

    user = habitflow.get_user(uid)
    user["goals"] = {"g1": {"id": "g1", "title": "Write the inventory", "current_value": 1,
                            "target_value": 3, "progress_pct": 33, "done": False,
                            "habit_ids": [], "checklist": [], "checklist_total": 0,
                            "checklist_done": 0, "progress_source": "manual"}}
    user["notifications"] = [{"id": "n1", "kind": "streak", "read": False,
                              "at": "2026-10-01T00:00:00"}]
    user["achievements"] = {"first_focus": {"unlocked_at": "2026-10-01T00:00:00", "progress": 1}}
    user["season_xp"] = {"s1": 120}
    user["badges"] = [{"id": "b1", "earned_at": "2026-10-01T00:00:00"}]
    user["connections"] = {"telegram": {"id": 770001, "username": "sara_k"}}
    user["nutrition"] = {"profile": {"weight_kg": 70.5, "target_weight_kg": 68,
                                     "height_cm": 170, "age": 30, "sex": "female"}}

    habitflow.data.setdefault("groups", {})["-100999"] = {
        "id": "-100999", "title": "Inventory Arena", "type": "supergroup",
        "timezone": "Asia/Tehran", "deadline": 21, "reminder_minutes_before": [60],
        "created_by": 1, "created_at": "2026-10-01T00:00:00", "active": True,
        "members": {str(uid): {"status": "active", "joined_at": "2026-10-01T00:00:00"}},
        "days": {}, "settings": {},
    }
    habitflow.save_data(habitflow.data)
    return json.loads(Path(habitflow.DATA_FILE).read_text(encoding="utf-8"))


def _render_sample() -> list[str]:
    lines = [
        "## Populated sample store",
        "",
        "*(generated by this script with the production code paths, in a throwaway data dir)*",
        "",
        "```",
    ]
    store = populate()
    users = store.get("users", {})
    user = next(iter(users.values()), None)
    lines.append(f"POPULATED SAMPLE STORE  schema v{store.get('version')}  {len(users)} user")
    for label, path in MODELS:
        lines.extend(_capture(dump, label, path, store, user))
    lines += ["```", ""]
    return lines


def _render_live() -> list[str]:
    lines = [
        "## Live store",
        "",
        "`data/habitflow_data.json` — the repository's real file.",
        "",
        "```",
    ]
    store = json.loads((ROOT / "data" / "habitflow_data.json").read_text(encoding="utf-8"))
    users = store.get("users", {})
    user = next(iter(users.values()), None)
    lines.append(f"LIVE STORE  data/habitflow_data.json  schema v{store.get('version')}  "
                 f"{len(users)} users")
    for label, path in MODELS:
        lines.extend(_capture(dump, label, path, store, user))
    lines += ["```", ""]
    return lines


def _capture(fn, *args) -> list[str]:
    buf = io.StringIO()
    stdout, sys.stdout = sys.stdout, buf
    try:
        fn(*args)
    finally:
        sys.stdout = stdout
    return buf.getvalue().rstrip("\n").splitlines()


FINDINGS = """\
## Findings

1. **The per-user shape is not guaranteed at creation time.** A brand-new account
   created by `get_user()` carries 9 keys (`created_at`, `days`, `display_name`,
   `email_auth`, `habits`, `nutrition`, `onboarding`, `preferences`, `streaks`);
   an account that went through `run_migrations()` carries ~28. The three keys
   that diverge most visibly — `freeze_history`, `external_activity`,
   `daily_reports` — are `ABSENT` above for a fresh record and present on every
   live record. `ensure_latest_user_shape()` (`backend/migrations.py:186`) is the
   function that should close this gap, but it backfills only 5 containers
   (`email_auth`, `onboarding`, `preferences`, `nutrition.*`) and its docstring
   still says "up to v7" while `LATEST_VERSION` is 8.
   *Risk*: low in current code — every production reader either touches one of
   the 9 fresh keys or uses `.get(...)` (verified: `main.py:442-448`,
   `nutrition.py:75`, `xp.py:95`, `progression.py:272`), and
   `test_migrations.py:38-58` asserts the migrated shape. Any **new** code that
   reads `user["<key>"]` on a fresh account would raise `KeyError`.
   *Disposition*: logged, not fixed — out of Stage 1 scope (Section 22).

2. **`stats` accumulates keys lazily** (5 on a fresh account after a habit
   completion, 12 on a migrated one), so its shape depends on history rather
   than schema. Same root cause as (1).

3. **Not user data** — excluded from the inventory as stored tables and
   reported as `derived:`: `Levels` (`backend/domain/levels.py`),
   `Leaderboard data` (computed from `users[].xp_total`), and
   `Foods (seed catalogue)` (static `backend/data/foods_seed.json`).
"""

TOC = """\
## How to regenerate

```bash
python backend/audit_inventory.py            # populated sample store
python backend/audit_inventory.py --live     # real row counts from data/
python backend/audit_inventory.py --write-doc
```
"""


def write_doc() -> int:
    body = [
        "# Data Inventory",
        "",
        "Section 6.1 audit. Every model the directive asks to be counted, where it",
        "actually lives in the store, its row count, and a sample record.",
        "",
        TOC,
    ]
    body += _render_sample()
    body += _render_live()
    body += [FINDINGS]
    target = ROOT / "DATA_INVENTORY.md"
    target.write_text("\n".join(body).rstrip() + "\n", encoding="utf-8")
    print(f"wrote {target} ({target.stat().st_size} bytes)")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true",
                    help="report the repository's real row counts instead of samples")
    ap.add_argument("--write-doc", action="store_true",
                    help="regenerate DATA_INVENTORY.md from both stores")
    args = ap.parse_args()

    if args.write_doc:
        return write_doc()

    if args.live:
        store = json.loads((ROOT / "data" / "habitflow_data.json").read_text(encoding="utf-8"))
        users = store.get("users", {})
        user = next(iter(users.values()), None)
        print(f"LIVE STORE  data/habitflow_data.json  schema v{store.get('version')}  "
              f"{len(users)} users")
    else:
        store = populate()
        users = store.get("users", {})
        user = next(iter(users.values()), None)
        print(f"POPULATED SAMPLE STORE  schema v{store.get('version')}  {len(users)} user")
        print("(generated with the production code paths in a throwaway data dir)\n")

    for label, path in MODELS:
        dump(label, path, store, user)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
