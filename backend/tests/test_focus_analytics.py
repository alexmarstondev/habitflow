"""The figures Progress will read once Focus recording is correct.

Nothing here renders anything: these are the aggregates the Growth Center needs
and that were previously impossible to compute, because a part's plan and its
real duration were the same number.

The rule that matters: ``planned`` and ``actual`` are summed separately. Merged,
they would hide every part the user cut short.
"""
import pytest

from backend.services.personal_os import focus_analytics


def _session(**over):
    base = {
        "id": "s1", "status": "completed", "date": "2026-10-01",
        "minutes": 15, "planned_duration": 90,
        "actual_seconds": 900, "focus_seconds": 900,
        "tests_total": 5, "tests_attempted": 4, "tests_correct": 3,
    }
    base.update(over)
    return base


def test_nothing_recorded_gives_zeroes_not_errors():
    empty = focus_analytics([])

    assert empty["planned_minutes"] == 0
    assert empty["actual_minutes"] == 0
    assert empty["average_session_minutes"] == 0
    assert empty["average_quality"] == 0
    assert empty["tests_accuracy"] == 0
    assert empty["sessions_per_day"] == 0


def test_planned_and_actual_are_summed_separately():
    sessions = [
        _session(id="a", planned_duration=90, focus_seconds=15 * 60, minutes=15),
        _session(id="b", planned_duration=50, focus_seconds=50 * 60, minutes=50),
    ]
    result = focus_analytics(sessions)

    assert result["planned_minutes"] == 140
    assert result["actual_minutes"] == 65
    # The gap is the number worth seeing, and it survives the aggregation.
    assert result["planned_minutes"] - result["actual_minutes"] == 75


def test_the_average_session_is_of_real_time_not_the_plan():
    sessions = [
        _session(id="a", focus_seconds=15 * 60),
        _session(id="b", focus_seconds=45 * 60),
    ]
    assert focus_analytics(sessions)["average_session_minutes"] == 30.0


def test_average_quality_ignores_unrated_parts():
    sessions = [
        _session(id="a", quality=5),
        _session(id="b", quality=3),
        _session(id="c"),  # never rated
    ]
    result = focus_analytics(sessions)

    # 4.0 from the two rated parts, not 2.67 from pretending the third is zero.
    assert result["average_quality"] == 4.0
    assert result["sessions"] == 3


def test_accuracy_is_zero_when_nothing_was_attempted():
    sessions = [_session(id="a", tests_total=5, tests_attempted=0, tests_correct=0)]
    assert focus_analytics(sessions)["tests_accuracy"] == 0


def test_accuracy_is_over_attempted_not_over_total():
    # 3 of 4 attempted correct is 75%, even though 3 of 5 total is 60%.
    sessions = [_session(id="a", tests_total=5, tests_attempted=4, tests_correct=3)]
    assert focus_analytics(sessions)["tests_accuracy"] == 0.75


def test_the_best_session_is_the_longest_actual():
    sessions = [
        _session(id="a", focus_seconds=15 * 60),
        _session(id="b", focus_seconds=90 * 60),
        _session(id="c", focus_seconds=45 * 60),
    ]
    assert focus_analytics(sessions)["best_session_minutes"] == 90


def test_sessions_per_day_counts_real_days():
    sessions = [
        _session(id="a", date="2026-10-01"),
        _session(id="b", date="2026-10-01"),
        _session(id="c", date="2026-10-02"),
    ]
    result = focus_analytics(sessions)

    assert result["days_with_sessions"] == 2
    assert result["sessions_per_day"] == 1.5


def test_a_part_with_no_focus_seconds_falls_back_to_its_recorded_minutes():
    legacy = {"id": "old", "status": "completed", "date": "2026-10-01", "minutes": 25}
    result = focus_analytics([legacy])

    # Sessions recorded before focus_seconds existed must still count.
    assert result["actual_minutes"] == 25
    assert result["average_session_minutes"] == 25.0


def test_planned_falls_back_to_the_legacy_target_field():
    legacy = {
        "id": "old", "status": "completed", "date": "2026-10-01",
        "minutes": 20, "target_minutes": 60, "focus_seconds": 1200,
    }
    assert focus_analytics([legacy])["planned_minutes"] == 60


def test_filtering_is_the_callers_job_and_is_documented_as_such():
    # focus_analytics does not filter by status — focus_summary hands it only
    # finished sessions. This pins that contract so a caller cannot silently
    # start passing live sessions in.
    from backend.services.personal_os import focus_summary

    user = {"focus_sessions": [
        _session(id="done", focus_seconds=60 * 60),
        _session(id="live", status="active", focus_seconds=0),
    ]}
    summary = focus_summary(user, __import__("datetime").date(2026, 10, 1))

    assert summary["sessions_count"] == 1
    assert summary["analytics"]["sessions"] == 1


@pytest.mark.parametrize("field", [
    "planned_minutes", "actual_minutes", "sessions", "average_session_minutes",
    "average_quality", "tests_total", "tests_attempted", "tests_accuracy",
    "best_session_minutes", "sessions_per_day", "days_with_sessions",
])
def test_every_field_is_always_present(field):
    """A missing key is what made the Progress page defensive in the first place."""
    assert field in focus_analytics([])
    assert field in focus_analytics([_session()])