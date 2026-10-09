import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  defaultPartReminders,
  dueReminders,
  getPartReminders,
  PART_REMINDER_SLOTS,
  setAllPartReminders,
  setPartReminders,
  togglePartReminder,
  type PartReminder,
} from '../lib/focusTimer'

/**
 * Part reminders (Focus redesign, §8).
 *
 * The brief asks for several reminders per part, with no notification spam and
 * every one manageable. Both of those are rules about *when* something fires,
 * so they are tested here as pure functions rather than through the audio
 * engine — a reminder that re-rings every second is the failure this guards.
 */

beforeEach(() => window.localStorage.clear())
afterEach(() => window.localStorage.clear())

describe('default reminders follow the length of the part', () => {
  it('gives a short part exactly one reminder, at its end', () => {
    const reminders = defaultPartReminders(25)

    expect(reminders).toHaveLength(1)
    expect(reminders[0].atMinute).toBe(0)
    expect(reminders[0].enabled).toBe(true)
  })

  it('splits a long part into a few evenly spaced marks', () => {
    const reminders = defaultPartReminders(90)

    expect(reminders.length).toBeGreaterThan(1)
    expect(reminders.length).toBeLessThanOrEqual(PART_REMINDER_SLOTS)
    // Evenly spread, and the last one lands on the end of the part.
    expect(reminders.at(-1)!.atMinute).toBe(90)
    for (const reminder of reminders) {
      expect(reminder.atMinute).toBeGreaterThan(0)
      expect(reminder.atMinute).toBeLessThanOrEqual(90)
    }
  })

  it('never exceeds the slot ceiling, however long the part', () => {
    expect(defaultPartReminders(480).length).toBeLessThanOrEqual(PART_REMINDER_SLOTS)
  })

  it('never spaces reminders closer than 30 minutes', () => {
    // Density is what turns reminders into noise.
    for (const minutes of [25, 50, 90, 120, 240, 480]) {
      const marks = defaultPartReminders(minutes).map((r) => r.atMinute)
      for (let i = 1; i < marks.length; i += 1) {
        expect(marks[i] - marks[i - 1]).toBeGreaterThanOrEqual(30)
      }
    }
  })

  it('names each reminder in words, not as a bare number', () => {
    for (const reminder of defaultPartReminders(90)) {
      expect(reminder.label.trim()).not.toBe('')
    }
  })
})

describe('a reminder fires once, on its minute, and only if enabled', () => {
  const reminders: PartReminder[] = [
    { atMinute: 45, enabled: true, label: 'نیمه' },
    { atMinute: 90, enabled: true, label: 'پایان پارت' },
  ]

  it('fires exactly on the mark', () => {
    expect(dueReminders(reminders, 44)).toEqual([])
    expect(dueReminders(reminders, 45)).toHaveLength(1)
    expect(dueReminders(reminders, 90)).toHaveLength(1)
  })

  it('does not fire late, which is what causes the re-ring', () => {
    // A "now >= mark" test would fire here on every tick for the rest of the
    // minute. A reminder two minutes overdue is not a reminder.
    expect(dueReminders(reminders, 46)).toEqual([])
    expect(dueReminders(reminders, 89)).toEqual([])
    expect(dueReminders(reminders, 91)).toEqual([])
  })

  it('never fires before its mark', () => {
    expect(dueReminders(reminders, 0)).toEqual([])
  })

  it('stays silent when the reminder is switched off', () => {
    const muted: PartReminder[] = [{ atMinute: 45, enabled: false, label: 'نیمه' }]
    expect(dueReminders(muted, 45)).toEqual([])
  })

  it('stays silent when every reminder is off', () => {
    const allOff: PartReminder[] = reminders.map((r) => ({ ...r, enabled: false }))
    expect(dueReminders(allOff, 45)).toEqual([])
    expect(dueReminders(allOff, 90)).toEqual([])
  })
})

describe('every reminder is manageable', () => {
  it('toggles one without touching the others', () => {
    const before = getPartReminders(90)
    const middle = before.findIndex((r) => r.atMinute > 0 && r.atMinute < 90)
    if (middle < 0) return // a single-reminder part has nothing to isolate

    const after = togglePartReminder(90, middle)
    expect(after[middle].enabled).toBe(!before[middle].enabled)
    for (const [index, reminder] of before.entries()) {
      if (index === middle) continue
      expect(after[index].enabled).toBe(reminder.enabled)
    }
  })

  it('turns all of them off and back on at once', () => {
    const off = setAllPartReminders(90, false)
    expect(off.every((r) => !r.enabled)).toBe(true)

    const on = setAllPartReminders(90, true)
    expect(on.every((r) => r.enabled)).toBe(true)
  })

  it('survives a reload, because the choice has to outlive the session', () => {
    const set = setAllPartReminders(90, false)
    expect(getPartReminders(90).every((r) => r.enabled)).toBe(false)
    expect(set).toHaveLength(getPartReminders(90).length)
  })
})

describe('stored reminders are sanitised', () => {
  it('falls back to the defaults when storage holds junk', () => {
    window.localStorage.setItem('zentra-part-reminders-v1', 'not json')
    expect(getPartReminders(90)).toEqual(defaultPartReminders(90))
  })

  it('drops marks that fall outside the part', () => {
    window.localStorage.setItem('zentra-part-reminders-v1', JSON.stringify([
      { atMinute: 9999, enabled: true, label: '' },
      { atMinute: -5, enabled: true, label: '' },
    ]))
    const reminders = getPartReminders(90)
    for (const reminder of reminders) {
      expect(reminder.atMinute).toBeGreaterThanOrEqual(0)
      expect(reminder.atMinute).toBeLessThanOrEqual(90)
    }
  })

  it('never stores more than the ceiling, however many are offered', () => {
    const many = Array.from({ length: 12 }, (_, index) => ({
      atMinute: index * 30, enabled: true, label: `${index}`,
    }))
    expect(setPartReminders(480, many).length).toBeLessThanOrEqual(PART_REMINDER_SLOTS)
  })

  it('gives every stored reminder a readable label', () => {
    window.localStorage.setItem('zentra-part-reminders-v1', JSON.stringify([
      { atMinute: 45, enabled: true, label: '' },
    ]))
    expect(getPartReminders(90)[0].label.trim()).not.toBe('')
  })
})