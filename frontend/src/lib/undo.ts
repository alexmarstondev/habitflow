/**
 * The last habit toggle, remembered so Ctrl/Cmd+Shift+Z can take it back.
 *
 * Recording happens inside `api.toggleHabit` — the one choke point every
 * view's toggle passes through — so this module stays dependency-free and
 * `api` can import it without a cycle. The caller performs the undo itself
 * (App owns the shortcut, the reload and the feedback).
 */
export type LastToggle = { id: string; date: string }

let last: LastToggle | null = null

export function recordToggle(id: string, date: string): void {
  last = { id, date }
}

/** Take the record (clearing it), so one press can only undo once. */
export function takeLastToggle(): LastToggle | null {
  const entry = last
  last = null
  return entry
}
