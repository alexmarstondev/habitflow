"""Focus redesign: the plan must never be reported as the reality.

Two rules are enforced here rather than being trusted to each caller:

* Planned and actual stay separate numbers. A part planned for 90 minutes and
  finished at 15 stores 15 as its duration and 90 as the plan.
* The test review is only ever written through
  :func:`normalize_test_result`, so ``attempted = correct + wrong``,
  ``unanswered = total - attempted`` and ``accuracy = correct / attempted``
  hold everywhere, with 0 — never NaN — when nothing was attempted.
"""
import json
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from backend.domain.focus_tests import (
    InvalidTestResult,
    normalize_quality,
    normalize_test_result,
    planned_vs_actual,
)

BACKEND_ROOT = Path(__file__).resolve().parents[1]


# ---------------------------------------------------------------------------
# planned vs actual
# ---------------------------------------------------------------------------

def test_a_90_minute_plan_finished_at_15_records_15():
    result = planned_vs_actual(planned_minutes=90, actual_seconds=15 * 60)

    assert result["planned_duration"] == 90
    assert result["actual_seconds"] == 900
    assert result["actual_duration"] == 15.0
    assert result["minutes"] == 15
    # The plan never leaks into the duration.
    assert result["actual_duration"] != result["planned_duration"]


def test_wall_clock_includes_pauses_but_focused_time_does_not():
    result = planned_vs_actual(
        planned_minutes=60, actual_seconds=3600, focus_seconds=1800, paused_seconds=1800,
    )

    assert result["actual_duration"] == 60.0, "wall clock is focus plus pause"
    assert result["focus_duration"] == 30.0, "a pause is not focused time"
    assert result["minutes"] == 30


def test_focused_time_can_never_exceed_the_wall_clock():
    result = planned_vs_actual(
        planned_minutes=60, actual_seconds=600, focus_seconds=9999, paused_seconds=0,
    )

    assert result["focus_seconds"] <= result["actual_seconds"]


def test_overrunning_the_plan_is_recorded_not_capped():
    result = planned_vs_actual(planned_minutes=25, actual_seconds=40 * 60)

    assert result["actual_duration"] == 40.0
    assert result["over_planned"] is True
    assert result["planned_duration"] == 25


def test_a_plan_below_one_minute_is_refused():
    with pytest.raises(ValueError):
        planned_vs_actual(planned_minutes=0, actual_seconds=60)


def test_seconds_below_one_minute_do_not_round_away_to_nothing():
    # A part opened and abandoned immediately must not vanish.
    result = planned_vs_actual(planned_minutes=90, actual_seconds=5)

    assert result["minutes"] == 1
    assert result["actual_seconds"] == 5


# ---------------------------------------------------------------------------
# test review invariants
# ---------------------------------------------------------------------------

def test_the_specified_case_is_exact():
    """5 total, 3 correct, 1 wrong, 1 unattempted."""
    review = normalize_test_result(total=5, correct=3, wrong=1)

    assert review["tests_total"] == 5
    assert review["tests_attempted"] == 4 == review["tests_correct"] + review["tests_wrong"]
    assert review["tests_unanswered"] == 1
    assert review["tests_accuracy"] == 0.75
    assert review["tests_accuracy_percent"] == 75.0


def test_attempted_is_always_correct_plus_wrong():
    for total, correct, wrong in [(20, 12, 5), (7, 0, 0), (3, 1, 2), (100, 33, 33)]:
        review = normalize_test_result(total=total, correct=correct, wrong=wrong)
        assert review["tests_attempted"] == correct + wrong
        assert review["tests_unanswered"] == total - (correct + wrong)


def test_attempting_nothing_yields_zero_accuracy_not_nan():
    review = normalize_test_result(total=10, correct=0, wrong=0)

    assert review["tests_attempted"] == 0
    assert review["tests_unanswered"] == 10
    assert review["tests_accuracy"] == 0
    assert review["tests_accuracy"] == review["tests_accuracy"]  # NaN != NaN
    # And it must survive a JSON round trip, which NaN would not.
    assert "NaN" not in json.dumps(review)


def test_more_correct_than_total_is_refused():
    with pytest.raises(InvalidTestResult):
        normalize_test_result(total=5, correct=5, wrong=1)


def test_correct_plus_wrong_above_total_is_refused():
    with pytest.raises(InvalidTestResult):
        normalize_test_result(total=10, correct=8, wrong=4)


def test_negative_counts_are_refused():
    for kwargs in ({"total": 10, "correct": -1, "wrong": 0},
                   {"total": 10, "correct": 0, "wrong": -2},
                   {"total": -5, "correct": 0, "wrong": 0}):
        with pytest.raises(InvalidTestResult):
            normalize_test_result(**kwargs)


def test_an_explicit_unanswered_that_disagrees_is_refused():
    with pytest.raises(InvalidTestResult, match="unanswered"):
        normalize_test_result(total=20, correct=12, wrong=5, unanswered=4)


def test_an_explicit_unanswered_that_agrees_is_accepted():
    review = normalize_test_result(total=20, correct=12, wrong=5, unanswered=3)
    assert review["tests_unanswered"] == 3


def test_a_total_above_the_ceiling_is_refused():
    with pytest.raises(InvalidTestResult):
        normalize_test_result(total=10001, correct=1, wrong=1)


def test_the_legacy_error_phrases_are_preserved():
    """Existing callers and tests match on these strings."""
    with pytest.raises(ValueError, match="invalid test counts"):
        normalize_test_result(total=5, correct=5, wrong=1)
    with pytest.raises(ValueError, match="unanswered count does not match total"):
        normalize_test_result(total=20, correct=12, wrong=5, unanswered=4)


def test_a_boolean_is_not_a_count():
    with pytest.raises(InvalidTestResult):
        normalize_test_result(total=True, correct=1, wrong=0)


# ---------------------------------------------------------------------------
# quality
# ---------------------------------------------------------------------------

def test_quality_is_clamped_into_one_to_five():
    assert normalize_quality(0) == 1
    assert normalize_quality(3) == 3
    assert normalize_quality(99) == 5


def test_unset_quality_stays_unset():
    assert normalize_quality(None) is None
    assert normalize_quality("") is None


# ---------------------------------------------------------------------------
# persistence across a real process restart
# ---------------------------------------------------------------------------

PERSISTENCE_SCRIPT = r"""
import json, sys
sys.path.insert(0, {repo!r})

from backend.domain import focus_tests

timing = focus_tests.planned_vs_actual(planned_minutes=90, actual_seconds=15 * 60)
review = focus_tests.normalize_test_result(total=5, correct=3, wrong=1)

record = {{
    "planned_duration": timing["planned_duration"],
    "actual_seconds": timing["actual_seconds"],
    "minutes": timing["minutes"],
    "quality": focus_tests.normalize_quality(4),
    "notes": "chapter three draft",
    **review,
}}
print(json.dumps(record))
"""


def test_the_recorded_part_survives_a_real_process_restart():
    """Written to disk by one interpreter, read back by a fresh one.

    A restart cannot be simulated in-process: this is a subprocess that writes a
    JSON file and a second one that reads it back, so the values genuinely
    round-trip through the filesystem rather than through memory.
    """
    target = Path(pytest.importorskip("tempfile").gettempdir()) / "zentra_focus_persistence.json"
    script = PERSISTENCE_SCRIPT.format(repo=str(BACKEND_ROOT.parent))

    written = subprocess.run(
        [sys.executable, "-c", script], capture_output=True, text=True, check=True,
    )
    target.write_text(written.stdout, encoding="utf-8")

    read_back = subprocess.run(
        [sys.executable, "-c", (
            "import json,sys;d=json.load(open(sys.argv[1],encoding='utf-8'));"
            "print(json.dumps({'planned':d['planned_duration'],'actual':d['actual_seconds'],"
            "'minutes':d['minutes'],'quality':d['quality'],'notes':d['notes'],"
            "'attempted':d['tests_attempted'],'unanswered':d['tests_unanswered'],"
            "'accuracy':d['tests_accuracy']}))"
        ), str(target)],
        capture_output=True, text=True, check=True,
    )
    restored = json.loads(read_back.stdout)

    assert restored == {
        "planned": 90,
        "actual": 900,
        "minutes": 15,
        "quality": 4,
        "notes": "chapter three draft",
        "attempted": 4,
        "unanswered": 1,
        "accuracy": 0.75,
    }
    assert restored["actual"] != restored["planned"], "the plan is never the record"


def test_a_session_recorded_as_iso_timestamps_round_trips():
    started = datetime(2026, 3, 10, 9, 0, tzinfo=timezone.utc)
    ended = started + timedelta(minutes=15)

    assert (ended - started) == timedelta(minutes=15)
    assert json.loads(json.dumps({"s": started.isoformat(), "e": ended.isoformat()}))["e"] == ended.isoformat()