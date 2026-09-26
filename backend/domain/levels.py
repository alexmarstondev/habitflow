"""Level system: XP thresholds and titles.

Level curve: cumulative XP required to reach level L (1-indexed) is
``50 * (L - 1) * L // 2`` — i.e. 0, 100, 300, 600, 1000, ...
Quadratic growth keeps early levels fast and later ones meaningful.
"""
from __future__ import annotations

from typing import Any

LEVEL_TITLES: list[tuple[int, str, str]] = [
    # (min_level, title, emoji)
    (1, "Rookie", "🌱"),
    (5, "Builder", "🛠️"),
    (10, "Warrior", "⚔️"),
    (20, "Machine", "🤖"),
    (30, "Beast", "🐺"),
    (40, "Titan", "🗿"),
    (50, "Legend", "👑"),
]

MAX_LEVEL = 999


def xp_for_level(level: int) -> int:
    """Total cumulative XP needed to *reach* ``level``."""
    if level <= 1:
        return 0
    level = min(level, MAX_LEVEL)
    return 50 * (level - 1) * level // 2


def level_from_xp(total_xp: int) -> int:
    """Derive the current level from a total XP amount."""
    if total_xp <= 0:
        return 1
    level = 1
    while level < MAX_LEVEL and xp_for_level(level + 1) <= total_xp:
        level += 1
    return level


def level_progress(total_xp: int) -> dict[str, Any]:
    """Full progress snapshot for UI rendering."""
    current = level_from_xp(total_xp)
    floor = xp_for_level(current)
    ceiling = xp_for_level(current + 1)
    into = total_xp - floor
    span = max(ceiling - floor, 1)
    title, emoji = level_title(current)
    next_title, next_emoji = level_title(current + 1)
    return {
        "level": current,
        "title": title,
        "emoji": emoji,
        "xp_total": total_xp,
        "xp_level_start": floor,
        "xp_next_level": ceiling,
        "xp_into_level": into,
        # Never expose a zero denominator: the UI renders "into / for_next".
        "xp_for_next": max(ceiling - total_xp, 1),
        "progress": round(into / span * 100),
        "next_title": next_title,
        "next_emoji": next_emoji,
    }


def level_title(level: int) -> tuple[str, str]:
    chosen = LEVEL_TITLES[0][1], LEVEL_TITLES[0][2]
    for min_level, title, emoji in LEVEL_TITLES:
        if level >= min_level:
            chosen = (title, emoji)
    return chosen
