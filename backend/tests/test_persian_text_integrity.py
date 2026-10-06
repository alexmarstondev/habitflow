"""Persian text integrity (Section 23).

Thirty error strings in ``api.py`` had been saved after being decoded as
cp1252, so every one of them reached the browser as latin-1 letter soup: a user
typing a wrong password was answered with mojibake instead of Persian. The
strings are fixed; this guards them so the corruption cannot come back through an
editor or a copy-paste. The damaged text is described here rather than quoted so
this file does not trip its own guard.

How the damage is recognised
----------------------------
Persian is above U+00FF and never survives a cp1252 encode, so it cannot be
mistaken for mojibake. Mojibake is the *inverse*: every character in the damaged
run still carries its original single byte as its code point, so mapping the run
back to bytes and decoding as UTF-8 returns the original Persian. That makes the
check exact instead of a guess at suspicious characters - an earlier C1-control
version of this guard matched nothing at all, because this particular corruption
happened to contain no C1 bytes.
"""

from __future__ import annotations

import re
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
PERSIAN = re.compile("[" + chr(0x600) + "-" + chr(0x6FF) + "]")

# cp1252 code points above U+00FF, mapped back to the byte they came from.
HIGH = {
    0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85,
    0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A,
    0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92,
    0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
    0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C,
    0x017E: 0x9E, 0x0178: 0x9F,
}
NON_ASCII_RUN = re.compile("[^\x00-\x7f]+")


def _run_bytes(run: str) -> bytes | None:
    out = bytearray()
    for char in run:
        code = ord(char)
        if code <= 0xFF:
            out.append(code)
        elif code in HIGH:
            out.append(HIGH[code])
        else:
            return None
    return bytes(out)


def mojibake_runs(line: str) -> list[str]:
    """Runs of a line that are cp1252-decoded UTF-8 rather than real text."""
    found = []
    for run in NON_ASCII_RUN.findall(line):
        raw = _run_bytes(run)
        if raw is None:
            continue
        try:
            back = raw.decode("utf-8")
        except UnicodeDecodeError:
            continue
        if back != run and PERSIAN.search(back):
            found.append(run)
    return found


def _scan(root: Path, suffixes: set[str]) -> list[str]:
    offenders: list[str] = []
    for path in sorted(root.rglob("*")):
        if path.suffix not in suffixes or not path.is_file():
            continue
        if "__pycache__" in path.parts or "node_modules" in path.parts:
            continue
        text = path.read_text(encoding="utf-8")
        for number, line in enumerate(text.splitlines(), start=1):
            if mojibake_runs(line):
                offenders.append(f"{path.relative_to(root)}:{number}")
    return offenders


def test_no_mojibake_in_backend_sources() -> None:
    offenders = _scan(BACKEND_ROOT, {".py"})
    assert not offenders, "cp1252-decoded text found at: " + ", ".join(offenders)


def test_no_mojibake_in_frontend_sources() -> None:
    """Same corruption, same detector - the CSS carried two damaged comments."""
    offenders = _scan(BACKEND_ROOT.parent / "frontend" / "src", {".ts", ".tsx", ".css"})
    assert not offenders, "cp1252-decoded text found at: " + ", ".join(offenders)


def test_detector_actually_catches_the_original_damage() -> None:
    """Falsification: build mojibake the way the editor did, then detect it.

    Without this, a detector that quietly matches nothing would look identical to
    a clean bill of health - which is exactly what the first version of this
    guard did.
    """
    healthy = "ایمیل یا رمز عبور اشتباه است."
    damaged = healthy.encode("utf-8").decode("cp1252")
    assert damaged != healthy
    assert PERSIAN.search(healthy)
    assert mojibake_runs(f'detail="{damaged}"'), "detector missed known mojibake"
    assert not mojibake_runs(f'detail="{healthy}"'), "detector flagged healthy Persian"
    # A ZWNJ round-trips through a C1 byte, which is the case a naive
    # "suspicious characters" check tends to miss.
    zwnj = "تلاش‌های زیاد"
    damaged_zwnj = zwnj.encode("utf-8").decode("cp1252")
    assert mojibake_runs(f'detail="{damaged_zwnj}"'), "detector missed ZWNJ mojibake"


def test_wrong_password_returns_readable_persian() -> None:
    """The user-visible path itself: the API must not answer in mojibake."""
    from fastapi.testclient import TestClient

    from backend.api import app

    response = TestClient(app).post(
        "/api/auth/email-login",
        json={"email": "nobody@zentra.test", "password": "wrong-password"},
    )
    assert response.status_code == 401, response.text
    detail = str(response.json()["detail"])
    assert not mojibake_runs(detail), f"mojibake in API error: {detail!r}"
    assert PERSIAN.search(detail), f"error message is not Persian: {detail!r}"