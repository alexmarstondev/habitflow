"""RFC 6238 TOTP and one-time backup codes — stdlib only.

Authenticator apps (Google Authenticator, Aegis, 1Password, …) speak
SHA-1 / 30 s / 6 digits; generating and checking that is ~30 lines of
hmac/struct, so no dependency is needed. Codes are accepted across a
±1-step window to absorb phone-clock drift.

Backup codes are 16 high-entropy bits-of-choice characters printed once;
only their SHA-256 digests are ever stored, and verification is
constant-time per entry.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import struct
import time
import urllib.parse

DIGITS = 6
STEP_SECONDS = 30
WINDOW_STEPS = 1
BACKUP_CODE_COUNT = 10
# Unambiguous alphabet: no 0/O and no 1/I, so a photo of a printed code still
# types back correctly.
_BACKUP_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def new_secret() -> str:
    """20 random bytes as unpadded base32 — the standard otpauth secret."""
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def _key(secret: str) -> bytes:
    padded = secret + "=" * (-len(secret) % 8)
    return base64.b32decode(padded, casefold=True)


def _hotp(key: bytes, counter: int) -> str:
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    value = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(value % (10**DIGITS)).zfill(DIGITS)


def current_code(secret: str, at: float | None = None) -> str:
    """The code an authenticator app shows right now (or at `at`)."""
    moment = time.time() if at is None else at
    return _hotp(_key(secret), int(moment // STEP_SECONDS))


def verify_code(secret: str, code: str, at: float | None = None) -> bool:
    """True for the current or adjacent step's code (±1 window for clock drift)."""
    clean = "".join(ch for ch in str(code).strip() if ch.isdigit())
    if len(clean) != DIGITS or not secret:
        return False
    key = _key(secret)
    counter = int((time.time() if at is None else at) // STEP_SECONDS)
    valid = False
    for delta in range(-WINDOW_STEPS, WINDOW_STEPS + 1):
        valid |= hmac.compare_digest(_hotp(key, counter + delta), clean)
    return bool(valid)


def otpauth_url(secret: str, account: str, issuer: str = "ZENTRA") -> str:
    """The URL a QR code encodes; apps parse issuer + account from the label."""
    label = urllib.parse.quote(f"{issuer}:{account}", safe="")
    query = urllib.parse.urlencode({
        "secret": secret,
        "issuer": issuer,
        "algorithm": "SHA1",
        "digits": DIGITS,
        "period": STEP_SECONDS,
    })
    return f"otpauth://totp/{label}?{query}"


def new_backup_codes(count: int = BACKUP_CODE_COUNT) -> list[str]:
    """Fresh one-time codes, shown to the user exactly once (XXXX-XXXX)."""
    return [
        "-".join(
            "".join(secrets.choice(_BACKUP_ALPHABET) for _ in range(4))
            for _ in range(2)
        )
        for _ in range(count)
    ]


def normalize_backup_code(code: str) -> str:
    return "".join(ch for ch in str(code).strip().upper() if ch.isalnum())


def hash_backup_code(code: str) -> str:
    return hashlib.sha256(normalize_backup_code(code).encode("utf-8")).hexdigest()


def verify_backup_code(stored: list[str], code: str) -> int | None:
    """Index of the matching still-unused code, or None. Checks every entry
    (constant-time per comparison) so the position never leaks early."""
    target = normalize_backup_code(code)
    if not target:
        return None
    digest = hashlib.sha256(target.encode("utf-8")).hexdigest()
    found: int | None = None
    for index, stored_digest in enumerate(stored):
        if hmac.compare_digest(str(stored_digest), digest):
            found = index
    return found
