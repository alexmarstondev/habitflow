"""Focus test-review arithmetic — the single place the invariants live.

Spec (Focus redesign, §3):
    attempted = correct + wrong
    unanswered = total - attempted
    accuracy   = correct / attempted   (0 when attempted is 0)

Everything that writes test counts goes through :func:`normalize_test_result`, so
the same rules apply whether the counts arrive at session creation, at
completion, or in a later correction. Two copies of this arithmetic is how
``correct + wrong > total`` and a ``NaN`` accuracy reached the database in the
first place.
"""
from __future__ import annotations

from typing import Any

# The review asks for at most this many questions in one part.
MAX_TESTS_PER_PART = 10000


class InvalidTestResult(ValueError):
    """The submitted counts cannot describe any real set of questions."""


def _as_count(value: Any, field: str) -> int:
    """Coerce to a non-negative int, or refuse. ``bool`` is not a count."""
    if isinstance(value, bool):
        raise InvalidTestResult(f"{field} must be a number")
    if value is None or value == "":
        return 0
    try:
        number = int(value)
    except (TypeError, ValueError) as exc:
        raise InvalidTestResult(f"{field} must be a number") from exc
    if number < 0:
        raise InvalidTestResult(f"{field} cannot be negative")
    return number


def normalize_test_result(*, total: Any, correct: Any, wrong: Any,
                          unanswered: Any = None) -> dict[str, Any]:
    """Validate and derive one test review.

    Raises :class:`InvalidTestResult` for any combination that cannot happen:
    a negative count, ``correct + wrong`` above ``total``, a total above the
    ceiling, or a client-supplied ``unanswered`` that disagrees with the derived
    one. Never returns ``NaN`` — accuracy of an unattempted part is ``0``.
    """
    # The leading phrases are the long-standing contract asserted by
    # test_focus_golden_invariants.py; the specific detail after them is new.
    try:
        total_n = _as_count(total, "total")
        correct_n = _as_count(correct, "correct")
        wrong_n = _as_count(wrong, "wrong")
    except InvalidTestResult as error:
        raise InvalidTestResult(f"invalid test counts: {error}") from error

    if total_n > MAX_TESTS_PER_PART:
        raise InvalidTestResult("invalid test counts: total is above the maximum questions per part")
    if correct_n + wrong_n > total_n:
        raise InvalidTestResult(
            f"invalid test counts: correct + wrong ({correct_n + wrong_n}) cannot exceed total ({total_n})"
        )

    derived_unanswered = total_n - correct_n - wrong_n
    if unanswered is not None and unanswered != "":
        if _as_count(unanswered, "unanswered") != derived_unanswered:
            raise InvalidTestResult(
                "unanswered count does not match total - attempted "
                f"(expected {derived_unanswered})"
            )

    attempted = correct_n + wrong_n
    # 0 when nothing was attempted: 0/0 is NaN and NaN must never be persisted
    # or displayed.
    #
    # `tests_accuracy` keeps the long-standing stored contract — a fraction in
    # 0..1 rounded to four places, which achievements and the XP bonus already
    # read. The percentage is carried alongside it for display only, so no
    # existing session changes meaning.
    ratio = round(correct_n / attempted, 4) if attempted else 0

    return {
        "has_tests": True,
        "tests_total": total_n,
        "tests_correct": correct_n,
        "tests_wrong": wrong_n,
        "tests_attempted": attempted,
        "tests_unanswered": derived_unanswered,
        "tests_accuracy": ratio,
        "tests_accuracy_percent": round(ratio * 100, 2),
    }


def planned_vs_actual(*, planned_minutes: Any, actual_seconds: Any,
                      focus_seconds: Any = None,
                      paused_seconds: Any = 0) -> dict[str, Any]:
    """Keep the plan and the reality apart (Focus redesign, §1).

    ``planned_minutes`` is the intention and is stored verbatim.
    ``actual_seconds`` is wall clock — focus plus pause — and ``focus_seconds``
    is the time actually spent concentrating. A part planned for 90 minutes and
    finished at 15 must never report 90 as its duration anywhere.
    """
    try:
        planned = int(planned_minutes)
    except (TypeError, ValueError) as exc:
        raise ValueError("planned_minutes must be an integer") from exc
    if planned < 1:
        raise ValueError("planned_minutes must be at least 1")

    def _seconds(value: Any) -> int:
        try:
            number = int(value)
        except (TypeError, ValueError):
            return 0
        return max(0, number)

    actual = _seconds(actual_seconds)
    paused = _seconds(paused_seconds)
    # focus can never exceed wall clock: a pause is not focused time.
    focused = min(actual, _seconds(focus_seconds)) if focus_seconds else max(0, actual - paused)

    return {
        "planned_duration": planned,
        "planned_minutes": planned,
        "target_minutes": planned,
        "actual_seconds": actual,
        "actual_duration": round(actual / 60, 2),
        "focus_seconds": focused,
        "focus_duration": round(focused / 60, 2),
        "paused_seconds": paused,
        "paused_duration": round(paused / 60, 2),
        "paused_duration_seconds": paused,
        # Reported in whole minutes, rounded up, and never borrowed from the plan.
        # The floor of 1 matches the legacy `minutes` contract the API validates
        # with ge=1 — a part opened and abandoned within a minute still records
        # 1, which is far closer to the truth than borrowing the plan's 90.
        "minutes": max(1, -(-focused // 60)),
        "over_planned": focused > planned * 60,
    }


QUALITY_MIN = 1
QUALITY_MAX = 5

#: 1..5 as a judgement of the part, not of the person.
QUALITY_LABELS: dict[int, str] = {
    1: "پراکنده",
    2: "ضعیف",
    3: "معمولی",
    4: "خوب",
    5: "عالی",
}


def normalize_quality(value: Any) -> int | None:
    """Clamp a quality rating into 1..5, or ``None`` when unset."""
    if value is None or value == "":
        return None
    try:
        rating = int(value)
    except (TypeError, ValueError):
        return None
    return max(QUALITY_MIN, min(QUALITY_MAX, rating))