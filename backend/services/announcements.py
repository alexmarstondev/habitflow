"""Controlled announcement broadcasting.

Announcements are registered in code with stable IDs and delivered exactly
once per user/group. Delivery state persists in the data store, so restarts
never re-send. Each processing pass has a rate budget; Telegram errors
(including FloodWait) mark destinations for retry instead of crashing.
"""
from __future__ import annotations

import asyncio
import logging
from typing import Any

logger = logging.getLogger("HabitFlow.announcements")

BUDGET_PER_PASS = 20           # messages per pass (rate limiting)
INTERVAL_BETWEEN_SENDS = 1.5   # seconds between individual sends
MAX_ATTEMPTS = 3

ANNOUNCEMENTS: dict[str, dict[str, str]] = {
    "habitflow_major_update_v1": {
        "user_text": (
            "🚀 <b>HabitFlow کلی ارتقا پیدا کرده!</b>\n\n"
            "سلام 👋\n"
            "یه آپدیت بزرگ برای HabitFlow منتشر شده و از این به بعد قراره پیگیری عادت‌هات خیلی جذاب‌تر و رقابتی‌تر باشه 🔥\n\n"
            "✨ <b>چه چیزهایی جدید شده؟</b>\n\n"
            "⚡ <b>سیستم XP و Level</b>\n"
            "با انجام فعالیت‌ها XP می‌گیری، Level آپ می‌کنی و عنوان‌های جدید باز می‌کنی.\n\n"
            "🔥 <b>سیستم Streak</b>\n"
            "روزهای متوالی فعالیتت ثبت می‌شن تا رکورد شخصی خودت رو بسازی.\n\n"
            "🏅 <b>Achievements</b>\n"
            "دستاوردهای مختلف باز کن و Badge جمع کن.\n\n"
            "📊 <b>آمار و Heatmap</b>\n"
            "حالا می‌تونی استمرار و فعالیت چند ماه اخیرت رو به شکل واضح ببینی.\n\n"
            "👥 <b>سیستم گروهی جدید</b>\n"
            "اگر هم در HabitFlow هستی و هم عضو گروهی باشی که ربات داخلشه، لازم نیست جداگانه وارد چالش بشی؛ سیستم به‌صورت خودکار فعالیت گروهی رو برای کاربران شناخته‌شده دنبال می‌کنه.\n\n"
            "🏆 <b>رقابت و Leaderboard</b>\n"
            "رتبه‌بندی روزانه، هفتگی، ماهانه و کلی.\n\n"
            "🎯 <b>چالش‌ها و رقابت‌های جدید</b>\n"
            "چالش‌های هفتگی، Seasonها و جوایز جدید به HabitFlow اضافه شدن یا در حال فعال شدن هستن.\n\n"
            "🌙 <b>گزارش شبانه گروه</b>\n"
            "هر شب مشخص می‌شه چه کسانی فعالیتشون رو تحویل دادن، قهرمان روز کی بوده و رتبه‌ها چطور تغییر کردن.\n\n"
            "🔥 این فقط یه Habit Tracker نیست...\n"
            "از این به بعد HabitFlow قراره تبدیل بشه به جایی برای ساختن استمرار، رقابت با خودت و شکست دادن رکوردهای قبلیت.\n\n"
            "<b>شروع کن، استریکت رو بساز و برو برای صدر جدول 🏆</b>"
        ),
        "group_text": (
            "🚀 <b>HabitFlow ارتقا پیدا کرد!</b>\n\n"
            "از امروز سیستم گروهی HabitFlow خیلی جدی‌تر و جذاب‌تر شده 🔥\n\n"
            "دیگه لازم نیست برای ورود به رقابت دستور /join بزنید.\n\n"
            "اگر:\n"
            "🤖 قبلاً در HabitFlow حساب دارید\n"
            "و\n"
            "👥 عضو این گروه هستید\n\n"
            "سیستم می‌تونه فعالیت گروهی شما رو به‌صورت خودکار دنبال کنه.\n\n"
            "━━━━━━━━━━━━━━\n\n"
            "✨ <b>امکانات جدید</b>\n\n"
            "⚡ XP و Level\n"
            "🔥 Streak\n"
            "🏅 Achievement و Badge\n"
            "🏆 رتبه‌بندی روزانه، هفتگی، ماهانه و کلی\n"
            "🌙 گزارش شبانه فعالیت گروه\n"
            "🥇 انتخاب قهرمان روز\n"
            "🎯 چالش‌های جدید\n"
            "📊 آمار و پیشرفت شخصی\n\n"
            "━━━━━━━━━━━━━━\n\n"
            "هر روز فعالیتت رو تحویل بده، XP بگیر، استریکت رو حفظ کن و برای صدر جدول رقابت کن 🔥\n\n"
            "شب‌ها هم گزارش مشخص می‌کنه:\n"
            "✅ چه کسانی فعالیتشون رو انجام دادن\n"
            "❌ چه کسانی جا موندن\n"
            "🏆 و قهرمان امروز کی بوده\n\n"
            "<b>ببینیم کی می‌تونه طولانی‌ترین Streak و بیشترین XP رو بگیره 👀🔥</b>"
        ),
    },
}


def ensure_announcement_state(data: dict[str, Any], announcement_id: str) -> dict[str, Any]:
    registry: dict[str, Any] = data.setdefault("announcements", {})
    state = registry.get(announcement_id)
    if not isinstance(state, dict):
        state = {"users": {}, "groups": {}, "started_at": None, "completed_at": None}
        registry[announcement_id] = state
    state.setdefault("users", {})
    state.setdefault("groups", {})
    return state


def pending_destinations(data: dict[str, Any], announcement_id: str) -> tuple[list[str], list[str]]:
    """(user_ids_needing_send, group_ids_needing_send)."""
    definition = ANNOUNCEMENTS.get(announcement_id)
    if definition is None:
        return [], []
    state = ensure_announcement_state(data, announcement_id)

    def needs(record: dict[str, Any], key: str) -> bool:
        entry = record.get(key)
        if not isinstance(entry, dict):
            return True
        status = str(entry.get("status") or "")
        attempts = int(entry.get("attempts") or 0)
        return status != "sent" and attempts < MAX_ATTEMPTS

    # Only Telegram-reachable private accounts can receive user broadcasts:
    # never email/test namespaces, never negative group-shaped ids, and
    # never merged tombstones.
    def _dm_capable(uid: Any) -> bool:
        key = str(uid)
        if not key or key.startswith(("-", "email:", "test:")):
            return False
        row = data.get("users", {}).get(uid)
        return not (isinstance(row, dict) and isinstance(row.get("merged_into"), str))

    users = [uid for uid in data.get("users", {}).keys()
             if _dm_capable(uid) and needs(state["users"], uid)]
    groups = [gid for gid, group in data.get("groups", {}).items()
              if isinstance(group, dict) and group.get("active")
              and needs(state["groups"], gid)]
    return users, groups


def record_result(state: dict[str, Any], kind: str, key: str,
                  status: str, error: str = "") -> None:
    bucket: dict[str, Any] = state.setdefault(kind, {})
    entry = bucket.get(key)
    if not isinstance(entry, dict):
        entry = {"attempts": 0}
    entry["attempts"] = int(entry.get("attempts", 0)) + 1
    entry["status"] = status
    entry["last_error"] = error[:200]
    if status == "sent":
        from datetime import datetime

        entry["sent_at"] = datetime.now().isoformat()
    bucket[key] = entry


_pass_running = False


async def process_announcements(app: Any, data: dict[str, Any] | None = None) -> int:
    """Deliver pending announcements within one rate-limited pass.

    ``data`` defaults to the live store; tests may inject an isolated dict.
    Returns the number of messages actually sent this pass. Overlapping passes
    (slow pass vs next minute-tick) are prevented with a synchronous flag —
    checked and set before the first await.
    """
    global _pass_running
    if _pass_running:
        return 0

    live_data = data is None
    if data is None:
        from .. import main as habitflow
        from .admin_auth import global_enabled

        data = habitflow.data
        if not global_enabled(data, "announcements"):
            return 0

    _pass_running = True
    try:
        return await _process_inner(app, data, retire_legacy=live_data)
    finally:
        _pass_running = False


async def _process_inner(
    app: Any,
    data: dict[str, Any] | None,
    *,
    retire_legacy: bool = False,
) -> int:
    sent_total = 0
    if data is None:
        from .. import main as habitflow

        data = habitflow.data

        def _persist() -> None:
            habitflow.save_data(habitflow.data)
    else:
        def _persist() -> None:
            return None

    for announcement_id, definition in ANNOUNCEMENTS.items():
        state = ensure_announcement_state(data, announcement_id)
        if retire_legacy and announcement_id == "habitflow_major_update_v1":
            # Retire and forget the legacy broadcast; message IDs were never tracked.
            data.setdefault("announcements", {}).pop(announcement_id, None)
            _persist()
            continue
        users, groups = pending_destinations(data, announcement_id)
        if not users and not groups:
            continue

        if not state.get("started_at"):
            from datetime import datetime

            state["started_at"] = datetime.now().isoformat()

        budget = BUDGET_PER_PASS
        dirty = False

        async def deliver(chat_id: Any, text: str) -> bool:
            try:
                await app.bot.send_message(chat_id=chat_id, text=text, parse_mode="HTML")
                return True
            except Exception as error:
                retry_after = getattr(error, "retry_after", None)
                if retry_after:
                    await asyncio.sleep(min(float(retry_after), 30))
                    try:
                        await app.bot.send_message(chat_id=chat_id, text=text, parse_mode="HTML")
                        return True
                    except Exception as retry_error:
                        logger.warning("Announcement retry failed for %s: %s", chat_id, retry_error)
                        return False
                logger.info("Announcement to %s failed (will retry): %s", chat_id, type(error).__name__)
                return False

        for uid in list(users):
            if budget <= 0:
                break
            ok = await deliver(uid, definition["user_text"])
            record_result(state, "users", uid, "sent" if ok else "failed")
            dirty = True
            budget -= 1
            sent_total += 1 if ok else 0
            await asyncio.sleep(INTERVAL_BETWEEN_SENDS)

        for gid in list(groups):
            if budget <= 0:
                break
            ok = await deliver(gid, definition["group_text"])
            record_result(state, "groups", gid, "sent" if ok else "failed")
            dirty = True
            budget -= 1
            sent_total += 1 if ok else 0
            await asyncio.sleep(INTERVAL_BETWEEN_SENDS)

        remaining_users, remaining_groups = pending_destinations(data, announcement_id)
        if not remaining_users and not remaining_groups and not state.get("completed_at"):
            from datetime import datetime

            state["completed_at"] = datetime.now().isoformat()

        if dirty or sent_total:
            _persist()

    return sent_total
