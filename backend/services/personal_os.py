"""Personal Growth OS core: focus sessions, goals, connections, notifications,
daily/weekly reviews. All state lives in the user record; every reward path is
idempotent via context keys or recorded markers.
"""
from __future__ import annotations

import uuid
from datetime import date as date_cls, datetime, timedelta
from typing import Any

from ..domain.focus_tests import (
    normalize_quality,
    normalize_test_result,
    planned_vs_actual,
)
from ..domain.xp import UserXPAccessor
from .progression import week_start

MAX_FOCUS_SESSIONS_KEPT = 500
MAX_NOTIFICATIONS_KEPT = 100


def _focus_datetime(value: Any) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value))
    except (TypeError, ValueError):
        return None
    return parsed.replace(tzinfo=parsed.tzinfo or datetime.now().astimezone().tzinfo)


def _focus_elapsed(session: dict[str, Any], now: datetime | None = None) -> tuple[int, int]:
    now = now or datetime.now().astimezone()
    started = _focus_datetime(session.get("started_at"))
    if started is None:
        return 0, 0
    status = str(session.get("status") or "active")
    end = _focus_datetime(session.get("paused_at")) if status == "paused" else now
    if end is None or end < started:
        end = started
    actual = max(0, int((end - started).total_seconds()))
    paused = max(0, int(session.get("paused_seconds", 0) or 0))
    return actual, max(0, actual - paused)


def _decorate_focus_session(session: dict[str, Any], now: datetime | None = None) -> dict[str, Any]:
    actual, focused = _focus_elapsed(session, now)
    if session.get("status") in {"active", "paused"}:
        session["actual_seconds"] = actual
        session["focus_seconds"] = focused
        session["paused_duration_seconds"] = max(0, int(session.get("paused_seconds", 0) or 0))
        session["actual_duration"] = round(actual / 60, 2)
        session["focus_duration"] = round(focused / 60, 2)
        session["paused_duration"] = round(session["paused_duration_seconds"] / 60, 2)
    session["remaining_seconds"] = max(0, int(session.get("target_minutes", 0) or 0) * 60 - focused)
    return session


def create_focus_session(data: dict[str, Any], uid: str, *, planned_duration: int,
                        session_id: str | None = None, label: str = "", subject: str = "",
                        topic: str = "", goal: str = "", difficulty: str = "medium",
                        mode: str = "simple", has_tests: bool = False,
                        planned_tests: int | None = None, quality: int | None = None,
                        now_iso: str | None = None,
                        save: Any = None) -> dict[str, Any]:
    planned_duration = int(planned_duration)
    if planned_duration < 1 or planned_duration > 480:
        raise ValueError("planned_duration must be between 1 and 480")
    if has_tests and (planned_tests is None or int(planned_tests) < 1):
        raise ValueError("planned_tests is required when has_tests is true")
    user = data.setdefault("users", {}).setdefault(uid, {})
    sessions: list[dict[str, Any]] = user.setdefault("focus_sessions", [])
    sid = str(session_id or uuid.uuid4().hex[:16])
    existing = next((item for item in sessions if isinstance(item, dict) and str(item.get("id")) == sid), None)
    if existing is not None:
        return existing
    now = now_iso or datetime.now().astimezone().isoformat()
    # `minutes` starts at the plan because a session that has not finished has
    # no real duration yet; _decorate_focus_session replaces it with the truth
    # as soon as there is one.
    session = {
        "id": sid,
        "minutes": planned_duration,
        "target_minutes": planned_duration,
        "planned_duration": planned_duration,
        "actual_seconds": 0,
        "focus_seconds": 0,
        "paused_seconds": 0,
        "actual_duration": 0,
        "focus_duration": 0,
        "paused_duration": 0,
        "started_at": now,
        "ended_at": None,
        "paused_at": None,
        "status": "active",
        "label": str(label)[:120],
        "session_name": str(label)[:120],
        "subject": str(subject)[:120],
        "topic": str(topic)[:500],
        "objective": str(topic or goal)[:500],
        "goal": str(goal)[:500],
        "difficulty": difficulty if difficulty in {"easy", "medium", "hard"} else "medium",
        "mode": mode if mode in {"simple", "study"} else "simple",
        "has_tests": bool(has_tests),
        "planned_tests": int(planned_tests) if has_tests and planned_tests is not None else None,
        "quality": normalize_quality(quality),
        "notes": "",
        "part_type": "study" if mode == "study" else "review",
        "date": now[:10],
        "at": now,
        "xp": 0,
    }
    sessions.append(session)
    if len(sessions) > MAX_FOCUS_SESSIONS_KEPT:
        del sessions[: len(sessions) - MAX_FOCUS_SESSIONS_KEPT]
    if save is not None:
        save()
    return session


def active_focus_session(user: dict[str, Any]) -> dict[str, Any] | None:
    sessions = [item for item in user.get("focus_sessions", []) if isinstance(item, dict) and item.get("status") in {"active", "paused"}]
    if not sessions:
        return None
    return _decorate_focus_session(max(sessions, key=lambda item: str(item.get("started_at") or "")))


def pause_focus_session(user: dict[str, Any], session_id: str, *, now_iso: str | None = None,
                        save: Any = None) -> dict[str, Any] | None:
    session = next((item for item in user.get("focus_sessions", []) if isinstance(item, dict) and str(item.get("id")) == str(session_id)), None)
    if session is None or session.get("status") != "active":
        return None
    session["paused_at"] = now_iso or datetime.now().astimezone().isoformat()
    session["status"] = "paused"
    _decorate_focus_session(session)
    if save is not None:
        save()
    return session


def resume_focus_session(user: dict[str, Any], session_id: str, *, now_iso: str | None = None,
                         save: Any = None) -> dict[str, Any] | None:
    session = next((item for item in user.get("focus_sessions", []) if isinstance(item, dict) and str(item.get("id")) == str(session_id)), None)
    if session is None or session.get("status") != "paused":
        return None
    now = _focus_datetime(now_iso) or datetime.now().astimezone()
    paused_at = _focus_datetime(session.get("paused_at")) or now
    session["paused_seconds"] = max(0, int(session.get("paused_seconds", 0) or 0) + int((now - paused_at).total_seconds()))
    session["paused_at"] = None
    session["status"] = "active"
    _decorate_focus_session(session, now)
    if save is not None:
        save()
    return session


def complete_active_focus_session(data: dict[str, Any], uid: str, session_id: str, *,
                                  now_iso: str | None = None,
                                  test_result: dict[str, Any] | None = None,
                                  quality: int | None = None,
                                  notes: str = "",
                                  save: Any = None) -> dict[str, Any] | None:
    user = data.setdefault("users", {}).get(uid)
    if not isinstance(user, dict):
        return None
    session = next((item for item in user.get("focus_sessions", []) if isinstance(item, dict) and str(item.get("id")) == str(session_id)), None)
    if session is None:
        return None
    if session.get("status") == "completed":
        # Retry after a lost response must stay idempotent: no double XP, no
        # second session row, and the same payload is returned to the client.
        # The first attempt may have mutated memory and then failed on save(), so
        # this path must still flush - otherwise it answers 200, the client drops
        # its draft, and the session never reaches disk. Inner writers take
        # save=None so exactly one full-file write happens per request.
        if test_result:
            session.update(normalize_test_result(
                total=test_result.get("total"),
                correct=test_result.get("correct", 0),
                wrong=test_result.get("wrong", 0),
                unanswered=test_result.get("unanswered"),
            ))
            award_focus_xp(user, session, uid, test_result=session, save=None)
        if save is not None:
            save()
        return session
    if session.get("status") not in {"active", "paused"}:
        return None
    now = _focus_datetime(now_iso) or datetime.now().astimezone()
    if session.get("status") == "paused":
        end = _focus_datetime(session.get("paused_at")) or now
        paused = max(0, int(session.get("paused_seconds", 0) or 0))
    else:
        end = now
        paused = max(0, int(session.get("paused_seconds", 0) or 0))
    started = _focus_datetime(session.get("started_at")) or end
    # Wall clock from the real start/end stamps — the plan is never substituted
    # here, so a part planned for 90 and finished at 15 records 15.
    timing = planned_vs_actual(
        planned_minutes=session.get("target_minutes") or session.get("planned_duration") or 1,
        actual_seconds=int((end - started).total_seconds()),
        focus_seconds=max(0, int((end - started).total_seconds()) - paused),
        paused_seconds=paused,
    )
    actual = timing["actual_seconds"]
    focused = timing["focus_seconds"]
    session.update({
        "status": "completed",
        "ended_at": end.isoformat(),
        "paused_at": None,
        "planned_duration": timing["planned_duration"],
        "actual_seconds": actual,
        "focus_seconds": focused,
        "paused_seconds": paused,
        "actual_duration": timing["actual_duration"],
        "focus_duration": timing["focus_duration"],
        "paused_duration": timing["paused_duration"],
        "paused_duration_seconds": paused,
        "minutes": timing["minutes"],
        "at": end.isoformat(),
    })
    goal_id = session.get("goal_id")
    rating = normalize_quality(quality)
    if rating is not None:
        session["quality"] = rating
    if notes:
        session["notes"] = str(notes)[:1000]
    if test_result:
        # test_result is already normalized by the caller; re-normalizing keeps
        # this function safe for direct service callers too.
        session.update(normalize_test_result(
            total=test_result.get("total"),
            correct=test_result.get("correct", 0),
            wrong=test_result.get("wrong", 0),
            unanswered=test_result.get("unanswered"),
        ))
    award_focus_xp(user, session, uid, test_result=session, save=None)
    if goal_id:
        _bump_goal_progress(data, uid, str(goal_id), round(focused / 60, 2), save=save)
    if save is not None:
        save()
    return session


def abandon_focus_session(user: dict[str, Any], session_id: str, *, now_iso: str | None = None,
                          save: Any = None) -> dict[str, Any] | None:
    session = next((item for item in user.get("focus_sessions", []) if isinstance(item, dict) and str(item.get("id")) == str(session_id)), None)
    if session is None or session.get("status") not in {"active", "paused"}:
        return None
    now = _focus_datetime(now_iso) or datetime.now().astimezone()
    end = _focus_datetime(session.get("paused_at")) or now if session.get("status") == "paused" else now
    started = _focus_datetime(session.get("started_at")) or end
    actual = max(0, int((end - started).total_seconds()))
    paused = max(0, int(session.get("paused_seconds", 0) or 0))
    session.update({
        "status": "abandoned",
        "ended_at": end.isoformat(),
        "paused_at": None,
        "actual_seconds": actual,
        "focus_seconds": max(0, actual - paused),
        "paused_seconds": paused,
        "actual_duration": round(actual / 60, 2),
        "focus_duration": round(max(0, actual - paused) / 60, 2),
        "paused_duration": round(paused / 60, 2),
        "at": end.isoformat(),
    })
    if save is not None:
        save()
    return session


def set_focus_test_result(user: dict[str, Any], session_id: str, *, total: int,
                          correct: int, wrong: int, unanswered: int | None = None,
                          save: Any = None) -> dict[str, Any] | None:
    session = next((item for item in user.get("focus_sessions", []) if isinstance(item, dict) and str(item.get("id")) == str(session_id)), None)
    if session is None or session.get("status") not in {"active", "paused", "completed"}:
        return None
    # One implementation of the invariants, shared with completion and with
    # later corrections: attempted = correct + wrong, unanswered = total -
    # attempted, accuracy = correct / attempted with 0 when nothing was
    # attempted. Refuses impossible counts instead of storing a NaN accuracy.
    session.update(normalize_test_result(
        total=total, correct=correct, wrong=wrong, unanswered=unanswered,
    ))
    if save is not None:
        save()
    return session


# ---------------------------------------------------------------------------
# focus sessions
# ---------------------------------------------------------------------------

DIFFICULTY_MULTIPLIER = {"easy": 1.0, "medium": 1.25, "hard": 1.5}
XP_PER_FOCUS_MINUTE = 2


def focus_xp_for_minutes(minutes: float, difficulty: str = "medium", test_result: dict[str, Any] | None = None) -> int:
    multiplier = DIFFICULTY_MULTIPLIER.get(str(difficulty or "medium"), DIFFICULTY_MULTIPLIER["medium"])
    base = max(0, float(minutes or 0)) * XP_PER_FOCUS_MINUTE * multiplier
    bonus = 0
    if test_result:
        attempted = int(test_result.get("tests_attempted") or 0)
        accuracy = float(test_result.get("tests_accuracy") or 0)
        if attempted > 0:
            bonus = int(accuracy * 20 + 0.5)
    return int(base + bonus + 0.5)


def award_focus_xp(user: dict[str, Any], session: dict[str, Any], uid: str, *,
                   test_result: dict[str, Any] | None = None,
                   today_key: str | None = None, save: Any = None) -> bool:
    minutes = session.get("focus_duration")
    if minutes is None:
        minutes = float(session.get("focus_seconds", 0) or 0) / 60
    amount = focus_xp_for_minutes(float(minutes), str(session.get("difficulty") or "medium"), test_result)
    accessor = UserXPAccessor(user, save=save, today=lambda: today_key or date_cls.today().isoformat())
    applied, _ = accessor.award(amount, reason="focus session", context_key=f"focus:{uid}:{session.get('id')}")
    session["xp"] = amount if applied else int(session.get("xp", 0) or 0)
    return applied


def complete_focus_session(data: dict[str, Any], uid: str, *, minutes: int,
                           session_id: str | None = None, label: str = "",
                           session_name: str = "", mode: str = "simple",
                           category: str | None = None, goal_id: str | None = None,
                           subject: str = "", objective: str = "",
                           difficulty: str = "medium", completed_work: str = "",
                           exercises: int | None = None, pages: int | None = None,
                           progress: int | None = None, focus_score: int | None = None,
                           next_step: str = "",
                           target_minutes: int | None = None,
                           actual_seconds: int | None = None,
                           started_at: str | None = None,
                           ended_at: str | None = None,
                           paused_seconds: int = 0,
                           focus_seconds: int | None = None,
                           part_type: str = "study",
                           has_tests: bool | None = None,
                           planned_tests: int | None = None,
                           quality: int | None = None,
                           notes: str = "",
                           tests_total: int | None = None,
                           tests_correct: int | None = None,
                           tests_wrong: int | None = None,
                           tests_unanswered: int | None = None,
                           now_iso: str | None = None, today_key: str | None = None,
                           save: Any = None) -> dict[str, Any]:
    """Record a finished focus session with idempotent session tracking."""
    try:
        minutes = int(minutes)
    except (TypeError, ValueError) as exc:
        raise ValueError("minutes must be an integer") from exc
    # Preserve historical service semantics for non-HTTP callers; the API
    # validates the range before reaching this layer.
    minutes = max(1, min(minutes, 480))
    target = max(1, min(int(target_minutes or minutes), 480))
    # Planned and actual stay separate. `minutes` is what the client measured,
    # never the plan: a part planned for 90 and finished at 15 stores 15.
    timing = planned_vs_actual(
        planned_minutes=target,
        actual_seconds=actual_seconds if actual_seconds is not None else minutes * 60,
        focus_seconds=focus_seconds,
        paused_seconds=paused_seconds,
    )
    actual = max(1, timing["actual_seconds"])
    paused = timing["paused_seconds"]
    net_focus = max(1, timing["focus_seconds"])
    valid_part_types = {"study", "test", "review", "study_test"}
    part_type = part_type if part_type in valid_part_types else "study"
    if tests_total is not None:
        # One implementation of the review invariants; refuses impossible
        # counts rather than persisting a NaN accuracy.
        review = normalize_test_result(
            total=tests_total, correct=tests_correct or 0, wrong=tests_wrong or 0,
            unanswered=tests_unanswered,
        )
        tests_total = review["tests_total"]
        tests_correct = review["tests_correct"]
        tests_wrong = review["tests_wrong"]
        tests_unanswered = review["tests_unanswered"]
        tests_attempted = review["tests_attempted"]
        tests_accuracy = review["tests_accuracy"]
    else:
        tests_correct = tests_wrong = tests_unanswered = None
        tests_attempted = None
        tests_accuracy = None
    sid = str(session_id or uuid.uuid4().hex[:16])
    user = data.setdefault("users", {}).setdefault(uid, {})
    sessions: list[dict[str, Any]] = user.setdefault("focus_sessions", [])

    day_key = today_key or date_cls.today().isoformat()
    existing = next((s for s in sessions if s.get("id") == sid), None)
    if existing is not None:
        # An OPEN session with this id is not a duplicate submission — it is the
        # same session being finished through the legacy route. Returning it as a
        # duplicate would silently lose the session AND its XP, so finalize it.
        if existing.get("status") in {"active", "paused"}:
            existing.update({
                "minutes": minutes,
                "target_minutes": target,
                "planned_duration": target,
                "actual_seconds": actual,
                "focus_seconds": net_focus,
                "actual_duration": round(actual / 60, 2),
                "focus_duration": round(net_focus / 60, 2),
                "paused_duration": round(paused / 60, 2),
                "paused_duration_seconds": paused,
                "status": "completed",
                "paused_at": None,
                "ended_at": ended_at or now_iso or datetime.now().isoformat(),
                "label": str(label)[:120] or existing.get("label", ""),
                "session_name": str(session_name or label)[:120] or existing.get("session_name", ""),
                "mode": mode if mode in {"simple", "study"} else existing.get("mode", "simple"),
                "subject": str(subject)[:120] or existing.get("subject", ""),
                "objective": str(objective)[:500] or existing.get("objective", ""),
                "difficulty": difficulty if difficulty in {"easy", "medium", "hard"} else existing.get("difficulty", "medium"),
                "tests_total": tests_total,
                "tests_correct": tests_correct,
                "tests_wrong": tests_wrong,
                "tests_unanswered": tests_unanswered,
                "tests_attempted": tests_attempted,
                "tests_accuracy": tests_accuracy,
                "tests_accuracy_percent": tests_accuracy * 100 if tests_accuracy else 0,
                "quality": normalize_quality(quality) if quality is not None else existing.get("quality"),
                "notes": str(notes)[:1000] or existing.get("notes", ""),
                "date": existing.get("date") or day_key,
                "at": now_iso or datetime.now().isoformat(),
                "xp": 0,
            })
            applied = award_focus_xp(
                user, existing, uid, test_result=existing,
                today_key=str(existing.get("date") or day_key), save=None,
            )
            if save is not None:
                save()
            return {"session": existing, "xp_awarded": applied, "duplicate": False,
                    "total_after": int(user.get("xp_total", 0))}
        # Reached on retry after a lost response. Nothing new was computed here,
        # but the attempt that created `existing` may have died inside save(), so
        # flush before claiming success - a 200 here makes the client discard the
        # only surviving copy of the session.
        if save is not None:
            save()
        return {"session": existing, "xp_awarded": False, "xp": int(existing.get("xp", 0)),
                "duplicate": True}

    session = {
        "id": sid,
        "minutes": minutes,
        "target_minutes": target,
        "planned_duration": target,
        "actual_seconds": actual,
        "focus_seconds": net_focus,
        "actual_duration": round(actual / 60, 2),
        "focus_duration": round(net_focus / 60, 2),
        "paused_duration": round(paused / 60, 2),
        "paused_duration_seconds": paused,
        "status": "completed",
        "paused_at": None,
        "started_at": started_at,
        "ended_at": ended_at or now_iso or datetime.now().isoformat(),
        "label": str(label)[:120],
        "session_name": str(session_name or label)[:120],
        "mode": mode if mode in {"simple", "study"} else "simple",
        "category": category,
        "goal_id": goal_id,
        "subject": str(subject)[:120],
        "objective": str(objective)[:500],
        "difficulty": difficulty if difficulty in {"easy", "medium", "hard"} else "medium",
        "completed_work": str(completed_work)[:1000],
        "exercises": exercises,
        "pages": pages,
        "progress": progress,
        "focus_score": focus_score,
        "next_step": str(next_step)[:500],
        "part_type": part_type,
        "tests_total": tests_total,
        "tests_correct": tests_correct,
        "tests_wrong": tests_wrong,
        "tests_unanswered": tests_unanswered,
        "tests_attempted": tests_attempted,
        "tests_accuracy": tests_accuracy,
        "tests_accuracy_percent": tests_accuracy * 100 if tests_accuracy else 0,
        "has_tests": True if tests_total is not None else False,
        "planned_tests": int(planned_tests) if planned_tests is not None else None,
        "quality": normalize_quality(quality),
        "notes": str(notes)[:1000],
        "date": day_key,
        "at": now_iso or datetime.now().isoformat(),
        "xp": 0,
    }
    sessions.append(session)
    if len(sessions) > MAX_FOCUS_SESSIONS_KEPT:
        del sessions[: len(sessions) - MAX_FOCUS_SESSIONS_KEPT]

    applied = award_focus_xp(user, session, uid, test_result=session, today_key=day_key, save=None)

    if goal_id:
        _bump_goal_progress(data, uid, str(goal_id), minutes, save=save)

    if save is not None:
        save()
    return {"session": session, "xp_awarded": applied, "duplicate": False,
            "total_after": int(user.get("xp_total", 0))}


def focus_summary(user: dict[str, Any], today: date_cls) -> dict[str, Any]:
    sessions = [s for s in user.get("focus_sessions", []) if isinstance(s, dict) and s.get("status") not in {"active", "paused"}]
    today_iso = today.isoformat()
    week_start_d = week_start(today)
    today_min = sum(int(s.get("minutes", 0)) for s in sessions if str(s.get("date", ""))[:10] == today_iso)
    week_min = 0
    for session in sessions:
        try:
            session_date = date_cls.fromisoformat(str(session.get("date", ""))[:10])
        except ValueError:
            continue
        if week_start_d <= session_date <= today:
            week_min += int(session.get("minutes", 0) or 0)
    total_min = sum(int(s.get("minutes", 0)) for s in sessions)
    return {
        "today_minutes": today_min,
        "week_minutes": week_min,
        "total_minutes": total_min,
        "sessions_count": len(sessions),
        # Data only. The Growth Center reads these; nothing new is surfaced on
        # a dashboard from here.
        "analytics": focus_analytics(sessions),
    }


def focus_analytics(sessions: list[dict[str, Any]]) -> dict[str, Any]:
    """Aggregate figures Progress needs, computed from the recorded sessions.

    Two durations are deliberately kept apart: ``planned`` is the sum of what
    the user intended and ``actual`` is the sum of what they actually spent.
    Averaging them together would hide every part that was cut short, which is
    exactly the number worth seeing.
    """
    if not sessions:
        return {
            "planned_minutes": 0, "actual_minutes": 0, "sessions": 0,
            "average_session_minutes": 0, "average_quality": 0,
            "tests_total": 0, "tests_attempted": 0, "tests_accuracy": 0,
            "best_session_minutes": 0, "sessions_per_day": 0, "days_with_sessions": 0,
        }

    def minutes_of(session: dict[str, Any]) -> int:
        raw = session.get("focus_seconds")
        if raw is None:
            return int(session.get("minutes", 0) or 0)
        return max(0, int(raw) // 60)

    actuals = [minutes_of(s) for s in sessions]
    planneds = [int(s.get("planned_duration") or s.get("target_minutes") or 0) for s in sessions]
    qualities = [int(s["quality"]) for s in sessions if isinstance(s.get("quality"), int)]
    tests_total = sum(int(s.get("tests_total") or 0) for s in sessions)
    tests_attempted = sum(int(s.get("tests_attempted") or 0) for s in sessions)
    tests_correct = sum(int(s.get("tests_correct") or 0) for s in sessions)

    days = {str(s.get("date", ""))[:10] for s in sessions if s.get("date")}
    span = max(1, len(days))

    return {
        "planned_minutes": sum(planneds),
        "actual_minutes": sum(actuals),
        "sessions": len(sessions),
        "average_session_minutes": round(sum(actuals) / len(actuals), 1),
        # Only from parts that were actually rated; never defaulted to a number.
        "average_quality": round(sum(qualities) / len(qualities), 2) if qualities else 0,
        "tests_total": tests_total,
        "tests_attempted": tests_attempted,
        "tests_accuracy": round(tests_correct / tests_attempted, 4) if tests_attempted else 0,
        "best_session_minutes": max(actuals) if actuals else 0,
        "sessions_per_day": round(len(sessions) / span, 2),
        "days_with_sessions": span,
    }


def focus_history(user: dict[str, Any], limit: int = 30, day_key: str | None = None) -> list[dict[str, Any]]:
    rows = [
        s for s in reversed(user.get("focus_sessions", []))
        if isinstance(s, dict) and s.get("status") not in {"active", "paused"}
        and (day_key is None or str(s.get("date", ""))[:10] == day_key)
    ]
    return rows[:limit]


def update_focus_session(user: dict[str, Any], session_id: str,
                         changes: dict[str, Any], *, save: Any = None) -> dict[str, Any] | None:
    """Update report metadata for an owned session without changing its reward.

    Corrections are allowed (the user mis-tapped a test count) but deliberately
    narrow: nothing here can move XP, duration or timestamps, so a corrected
    review can never rewrite the record of how long the part actually took.
    """
    session = next(
        (s for s in user.get("focus_sessions", [])
         if isinstance(s, dict) and str(s.get("id")) == session_id),
        None,
    )
    if session is None:
        return None
    for key, value in changes.items():
        if key in {"session_name", "subject", "objective", "completed_work", "next_step"}:
            session[key] = str(value or "")[:1000]
        elif key in {"difficulty", "exercises", "pages", "progress", "focus_score"}:
            session[key] = value
        elif key == "quality":
            rating = normalize_quality(value)
            if rating is not None:
                session["quality"] = rating
        elif key == "has_tests":
            # Turning tests off clears the review: leaving stale counts behind
            # would make a "no tests" part look like it scored badly.
            session["has_tests"] = bool(value)
            if not value:
                for stale in ("tests_total", "tests_correct", "tests_wrong",
                              "tests_attempted", "tests_unanswered", "tests_accuracy"):
                    session.pop(stale, None)
    # A correction may arrive as the full test block rather than one field.
    if "tests_total" in changes:
        session.update(normalize_test_result(
            total=changes["tests_total"],
            correct=changes.get("tests_correct", 0),
            wrong=changes.get("tests_wrong", 0),
            unanswered=changes.get("tests_unanswered"),
        ))
    if save is not None:
        save()
    return session


# ---------------------------------------------------------------------------
# goals
# ---------------------------------------------------------------------------

GOAL_CATEGORIES = {"health", "learning", "coding", "mind", "language", "work", "creative", "other"}


def create_goal(user: dict[str, Any], *, title: str, description: str = "",
                target_value: float = 100.0, unit: str = "", category: str = "other",
                target_date: str | None = None, habit_ids: list[str] | None = None,
                progress_source: str = "manual", start_date: str | None = None,
                now_iso: str | None = None, checklist: list[str] | None = None,
                icon: str = "🎯", color: str = "") -> dict[str, Any]:
    goals: dict[str, Any] = user.setdefault("goals", {})
    gid = uuid.uuid4().hex[:12]
    clean_checklist = [str(i)[:120] for i in (checklist or []) if str(i).strip()]
    goal = {
        "id": gid,
        "title": str(title)[:140],
        "description": str(description)[:1000],
        "category": category if category in GOAL_CATEGORIES else "other",
        "target_value": float(target_value),
        "current_value": 0.0,
        "unit": str(unit)[:24],
        "start_date": start_date or date_cls.today().isoformat(),
        "target_date": target_date,
        "habit_ids": [str(h) for h in (habit_ids or [])],
        "progress_source": progress_source if progress_source in ("manual", "habit") else "manual",
        "checklist": [{"text": t, "done": False} for t in clean_checklist],
        "icon": str(icon)[:32] or "🎯",
        "color": str(color)[:16],
        "created_at": now_iso or datetime.now().isoformat(),
        "completed_at": None,
        "milestones_awarded": [],
    }
    goals[gid] = goal
    return goal


def _checklist_stats(goal: dict[str, Any]) -> tuple[int, int]:
    """Return (completed_count, total_count) for checklist-based goals."""
    items = goal.get("checklist") or []
    if not isinstance(items, list) or not items:
        return 0, 0
    total = 0
    done = 0
    for it in items:
        if isinstance(it, dict):
            total += 1
            if it.get("done"):
                done += 1
    return done, total


def list_goals(user: dict[str, Any]) -> list[dict[str, Any]]:
    rows = []
    for goal in user.get("goals", {}).values():
        row = dict(goal)
        done_count, total_count = _checklist_stats(goal)
        if total_count:
            row["checklist_done"] = done_count
            row["checklist_total"] = total_count
            pct = min(100, round(done_count / total_count * 100)) if total_count else 0
        else:
            row["checklist_done"] = 0
            row["checklist_total"] = 0
            target = float(goal.get("target_value") or 1)
            pct = min(100, round(float(goal.get("current_value", 0)) / target * 100)) if target else 0
        row["progress_pct"] = pct
        row["done"] = bool(goal.get("completed_at")) or (total_count > 0 and done_count >= total_count)
        rows.append(row)
    rows.sort(key=lambda r: (r.get("completed_at") is not None, r.get("created_at") or ""))
    return rows


def toggle_goal_checklist_item(user: dict[str, Any], goal_id: str, index: int,
                               save: Any = None) -> dict[str, Any] | None:
    goal = user.get("goals", {}).get(goal_id)
    if goal is None:
        return None
    items = goal.get("checklist") or []
    if not isinstance(items, list) or index < 0 or index >= len(items):
        return None
    item = items[index]
    if not isinstance(item, dict):
        return None
    item["done"] = not bool(item.get("done"))
    done_count, total_count = _checklist_stats(goal)
    if done_count >= total_count and not goal.get("completed_at"):
        goal["completed_at"] = datetime.now().isoformat()
    elif done_count < total_count:
        goal["completed_at"] = None
    return {
        "progress_pct": min(100, round(done_count / total_count * 100)) if total_count else 0,
        "done": bool(goal.get("completed_at")),
        "checklist_done": done_count,
        "checklist_total": total_count,
    }


def update_goal_value(user: dict[str, Any], goal_id: str, value: float,
                      save: Any = None) -> dict[str, Any] | None:
    goal = user.get("goals", {}).get(goal_id)
    if goal is None:
        return None
    goal["current_value"] = max(0.0, float(value))
    return _check_goal_milestones(user, goal, save=save)


def _bump_goal_progress(data: dict[str, Any], uid: str, goal_id: str, delta: float,
                        save: Any = None) -> dict[str, Any] | None:
    """Linked-source progress bump (e.g. focus minutes, habit completions)."""
    user = data.get("users", {}).get(uid)
    if not isinstance(user, dict):
        return None
    goal = user.get("goals", {}).get(goal_id)
    if goal is None or goal.get("completed_at"):
        return None
    goal["current_value"] = float(goal.get("current_value", 0)) + float(delta)
    return _check_goal_milestones(user, goal, save=save)


def on_habit_completed(data: dict[str, Any], uid: str, habit_id: str,
                       save: Any = None) -> list[dict[str, Any]]:
    """Auto-progress any habit-linked goal by +1 unit."""
    user = data.get("users", {}).get(uid)
    results: list[dict[str, Any]] = []
    if not isinstance(user, dict):
        return results
    for goal in user.get("goals", {}).values():
        if goal.get("progress_source") == "habit" and str(habit_id) in (goal.get("habit_ids") or []):
            outcome = _bump_goal_progress(data, uid, goal["id"], 1, save=save)
            if outcome:
                results.append(outcome)
    return results


MILESTONES = (25, 50, 75, 100)


def _check_goal_milestones(user: dict[str, Any], goal: dict[str, Any],
                           save: Any = None) -> dict[str, Any] | None:
    """Mark milestones + completion; returns milestone events to notify about."""
    target = float(goal.get("target_value") or 1)
    pct = min(100, round(float(goal.get("current_value", 0)) / target * 100)) if target else 0

    awarded: list[int] = list(goal.get("milestones_awarded") or [])
    new_events: list[int] = []
    for m in MILESTONES:
        if pct >= m and m not in awarded:
            awarded.append(m)
            new_events.append(m)

    completed_now = False
    if pct >= 100 and not goal.get("completed_at"):
        goal["completed_at"] = datetime.now().isoformat()
        completed_now = True
        if 100 not in new_events:
            new_events.append(100)

    goal["milestones_awarded"] = awarded
    for event in new_events:
        kind = "goal_completed" if event >= 100 else f"goal_milestone_{event}"
        add_notification(
            user,
            kind=kind,
            title=("🎯 هدف تکمیل شد!" if event >= 100 else f"🎯 {event}% از هدف"),
            text=goal.get("title", ""),
        )
        if event >= 100:
            badges: list[dict[str, Any]] = user.setdefault("badges", [])
            badges.append({
                "key": f"goal_{goal['id']}",
                "title": f"🎯 {goal.get('title', 'Goal')}",
                "season_id": None,
                "earned_at": date_cls.today().isoformat(),
            })
    if (new_events or completed_now) and save is not None:
        save()
    return {"goal_id": goal["id"], "pct": pct, "events": new_events} if new_events else None


# ---------------------------------------------------------------------------
# connections (extensible provider framework)
# ---------------------------------------------------------------------------

PROVIDERS = {
    "github": {
        "title": "GitHub",
        "emoji": "💻",
        "status": "available",
        "description": "فعالیت عمومی GitHub به Activity Score و Analytics اضافه می‌شود.",
    },
    "duolingo": {
        "title": "Duolingo",
        "emoji": "🌍",
        "status": "upcoming",
        "description": "Duolingo هنوز API عمومی پایدار برای این داده‌ها ندارد؛ به‌زودی.",
    },
    "tryhackme": {
        "title": "TryHackMe",
        "emoji": "🛡️",
        "status": "upcoming",
        "description": "اتصال TryHackMe در نسخه بعدی فعال می‌شود.",
    },
}


def connect_provider(user: dict[str, Any], provider: str, username: str,
                     now_iso: str | None = None) -> dict[str, Any]:
    conns: dict[str, Any] = user.setdefault("connections", {})
    connection = {
        "provider": provider,
        "username": str(username)[:80],
        "status": "connected",
        "connected_at": now_iso or datetime.now().isoformat(),
        "last_synced_at": None,
        "sync_status": "never",
        "snapshot": {},
    }
    conns[provider] = connection
    return connection


def disconnect_provider(user: dict[str, Any], provider: str) -> bool:
    conns = user.setdefault("connections", {})
    if provider in conns:
        del conns[provider]
        return True
    return False


def get_connection(user: dict[str, Any], provider: str) -> dict[str, Any] | None:
    conn = user.get("connections", {}).get(provider)
    return conn if isinstance(conn, dict) else None


def mark_sync(connection: dict[str, Any], status: str, snapshot: dict[str, Any] | None = None,
              error: str = "") -> None:
    connection["last_synced_at"] = datetime.now().isoformat()
    connection["sync_status"] = status
    if error:
        connection["sync_error"] = str(error)[:200]
    elif "sync_error" in connection:
        connection.pop("sync_error", None)
    if snapshot is not None:
        connection["snapshot"] = snapshot


def merge_external_activity(user: dict[str, Any], provider: str,
                            counts_by_date: dict[str, int]) -> int:
    """Merge provider daily counts into the unified external activity map."""
    external: dict[str, Any] = user.setdefault("external_activity", {})
    provider_map: dict[str, Any] = external.setdefault(provider, {})
    changed = 0
    for day_key, count in counts_by_date.items():
        provider_map[day_key] = int(count)
        changed += 1
    # keep the unified view used by the activity engine
    unified: dict[str, int] = external.setdefault("_unified", {})
    all_days = set(unified.keys()) | set(counts_by_date.keys())
    for day_key in all_days:
        total = 0
        for prov_map in external.values():
            if isinstance(prov_map, dict) and prov_map is not unified:
                total += int(prov_map.get(day_key, 0))
        unified[day_key] = total
    return changed


def prune_external_activity(user: dict[str, Any], keep_days: int = 120,
                            today: date_cls | None = None) -> None:
    today = today or date_cls.today()
    cutoff = (today - timedelta(days=keep_days)).isoformat()
    external = user.get("external_activity", {})
    for key in list(external.keys()):
        bucket = external[key]
        if isinstance(bucket, dict):
            for day_key in list(bucket.keys()):
                if day_key < cutoff:
                    del bucket[day_key]


# ---------------------------------------------------------------------------
# notifications
# ---------------------------------------------------------------------------

def add_notification(user: dict[str, Any], *, kind: str, title: str,
                     text: str = "") -> dict[str, Any]:
    notes: list[dict[str, Any]] = user.setdefault("notifications", [])
    note = {
        "id": uuid.uuid4().hex[:12],
        "kind": kind,
        "title": str(title)[:120],
        "text": str(text)[:240],
        "at": datetime.now().isoformat(),
        "read": False,
    }
    notes.append(note)
    if len(notes) > MAX_NOTIFICATIONS_KEPT:
        del notes[: len(notes) - MAX_NOTIFICATIONS_KEPT]
    return note


def unread_count(user: dict[str, Any]) -> int:
    return sum(1 for n in user.get("notifications", []) if not n.get("read"))


# ---------------------------------------------------------------------------
# reviews
# ---------------------------------------------------------------------------

def get_review(day: dict[str, Any]) -> dict[str, str]:
    review = day.get("review")
    if isinstance(review, dict):
        return {"good": str(review.get("good", "")), "improve": str(review.get("improve", ""))}
    return {"good": "", "improve": ""}


def set_review(day: dict[str, Any], good: str, improve: str) -> None:
    day["review"] = {
        "good": str(good)[:2000],
        "improve": str(improve)[:2000],
        "updated_at": datetime.now().isoformat(),
    }


def weekly_review(user: dict[str, Any], today: date_cls) -> dict[str, Any]:
    """This-week vs previous-week comparison built only from real records."""
    def window(start: date_cls, end: date_cls) -> dict[str, Any]:
        days_map = user.get("days", {})
        submitted = perfect = active = 0
        xp = sum(int((user.get("xp_by_date") or {}).get(d.isoformat(), 0))
                 for d in _daterange(start, end))
        focus = 0
        for s in user.get("focus_sessions", []):
            d = str(s.get("date", ""))[:10]
            if start <= date_cls.fromisoformat(d) <= end:
                focus += int(s.get("minutes", 0))
        for d in _daterange(start, end):
            day = days_map.get(d.isoformat()) or {}
            if day.get("submitted"):
                submitted += 1
            snap = day.get("habit_snapshot") or []
            done = {str(i) for i in (day.get("completed_habits") or [])}
            if snap and all(str(h.get("id")) in done for h in snap):
                perfect += 1
            if day.get("submitted") or done:
                active += 1
        return {"submitted": submitted, "perfect": perfect, "active_days": active,
                "xp": xp, "focus_minutes": focus}

    this_start = week_start(today)
    this_end = this_start + timedelta(days=6)
    prev_start = this_start - timedelta(days=7)
    prev_end = this_start - timedelta(days=1)

    current = window(this_start, min(this_end, today))
    previous = window(prev_start, prev_end)

    comparison = {}
    if previous["active_days"] > 0 or previous["xp"] > 0:
        for field in ("submitted", "perfect", "active_days", "xp", "focus_minutes"):
            base = previous[field]
            comparison[field] = (round((current[field] - base) / base * 100)
                                 if base else None)
    else:
        comparison = None

    return {
        "week_start": this_start.isoformat(),
        "current": current,
        "previous": previous,
        "comparison": comparison,
    }


def _daterange(start: date_cls, end: date_cls):
    cursor = start
    while cursor <= end:
        yield cursor
        cursor += timedelta(days=1)
