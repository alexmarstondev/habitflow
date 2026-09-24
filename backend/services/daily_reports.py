"""Daily report data and formatting from persisted user day records."""
from __future__ import annotations

from html import escape
from typing import Any


def progress_bar(percent: int) -> str:
    percent = max(0, min(100, int(percent)))
    filled = round(percent / 10)
    return "█" * filled + "░" * (10 - filled)


def daily_report_stats(day: dict[str, Any]) -> dict[str, int]:
    habits = day.get("habit_snapshot") or []
    completed_ids = {str(item) for item in day.get("completed_habits", [])}
    checklist = day.get("checklist") or []
    completed_habits = sum(1 for habit in habits if str(habit.get("id")) in completed_ids)
    completed_checklist = sum(1 for item in checklist if item.get("done", False))
    total_items = len(habits) + len(checklist)
    completed_items = completed_habits + completed_checklist
    return {
        "total_habits": len(habits),
        "completed_habits": completed_habits,
        "total_checklist": len(checklist),
        "completed_checklist": completed_checklist,
        "total_items": total_items,
        "completed_items": completed_items,
        "progress": round(completed_items / total_items * 100) if total_items else 0,
    }


def format_daily_report(*, day_key: str, day: dict[str, Any],
                        stats: dict[str, Any], full_name: str | None = None,
                        focus_sessions: list[dict[str, Any]] | None = None) -> str:
    lines = ["📊 <b>گزارش روزانه Zentra</b>", "",
             f"📅 <b>تاریخ:</b> {escape(day_key)}"]
    if full_name:
        lines.append(f"👤 <b>کاربر:</b> {escape(full_name)}")
    lines.extend(["", f"📈 <b>پیشرفت کلی:</b> {stats['progress']}%",
                  progress_bar(stats["progress"]), "",
                  f"🔁 <b>عادت‌ها ({stats['completed_habits']}/{stats['total_habits']}):</b>"])
    completed_ids = {str(item) for item in day.get("completed_habits", [])}
    habits = day.get("habit_snapshot") or []
    if habits:
        for habit in habits:
            status = "✅" if str(habit.get("id")) in completed_ids else "⬜"
            lines.append(f"{status} {escape(str(habit.get('name', '')))}")
    else:
        lines.append("— هنوز عادتی نداری")
    lines.extend(["", f"📋 <b>چک‌لیست امروز ({stats['completed_checklist']}/{stats['total_checklist']}):</b>"])
    checklist = day.get("checklist") or []
    if checklist:
        for item in checklist:
            status = "✅" if item.get("done", False) else "⬜"
            lines.append(f"{status} {escape(str(item.get('text', '')))}")
    else:
        lines.append("— موردی برای امروز ثبت نشده")
    note = str(day.get("note", "") or "").strip()
    lines.extend(["", "📝 <b>توضیحات روز:</b>", escape(note) if note else "— بدون توضیح", ""])
    lines.append("📌 <b>وضعیت:</b> گزارش ثبت شده" if day.get("submitted")
                 else "⏳ <b>وضعیت:</b> هنوز ثبت نهایی نشده")
    sessions = focus_sessions or []
    if sessions:
        lines.extend(["", "🎯 <b>جلسه‌های تمرکز:</b>"])
        total = 0
        for session in sessions:
            minutes = int(session.get("minutes", 0) or 0)
            total += minutes
            title = session.get("subject") or session.get("label") or "Focus"
            lines.extend([
                f"📚 {escape(str(title))} · ⏱ {minutes} دقیقه",
                f"🎯 هدف: {escape(str(session.get('objective', '') or '—'))}",
            ])
            if session.get("completed_work"):
                lines.append(f"✅ انجام‌شده: {escape(str(session['completed_work']))}")
            if session.get("exercises") is not None:
                lines.append(f"📝 تست/تمرین: {session['exercises']}")
            if session.get("pages") is not None:
                lines.append(f"📄 صفحات: {session['pages']}")
            if session.get("progress") is not None:
                lines.append(f"📈 پیشرفت: {session['progress']}٪")
            if session.get("focus_score") is not None:
                lines.append(f"🧠 تمرکز: {session['focus_score']}/10")
            if session.get("next_step"):
                lines.append(f"🔁 جلسه بعد: {escape(str(session['next_step']))}")
        lines.extend(["", f"⏱ مجموع تمرکز: {total} دقیقه"])
    return "\n".join(lines)


def daily_report_payload(*, day_key: str, day: dict[str, Any],
                         stats: dict[str, Any], text: str,
                         focus_sessions: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    return {"date": day_key, "stats": stats, "habits": day.get("habit_snapshot") or [],
            "checklist": day.get("checklist") or [], "note": str(day.get("note", "") or ""),
            "submitted": bool(day.get("submitted")), "focus_sessions": focus_sessions or [],
            "text": text}
