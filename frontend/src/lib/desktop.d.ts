import type { NowPlayingTrack, RadioCommand } from '../lib/radio'

/** Radio state mirrored to the always-on-top desktop overlay window. */
export type RadioStatePayload = {
  stationId: string
  playing: boolean
  track: NowPlayingTrack | null
  loading: boolean
}

/**
 * The Electron bridge exposed by desktop/preload.js. Everything is optional:
 * on the web `window.zentraDesktop` is undefined and the app behaves exactly
 * as before (the overlay window simply does not exist there).
 */
export type ZentraDesktop = {
  platform: string
  pushRadioState: (state: RadioStatePayload) => void
  onRadioState: (handler: (state: RadioStatePayload) => void) => () => void
  pushRadioCommand: (command: RadioCommand) => void
  onRadioCommand: (handler: (command: RadioCommand) => void) => () => void
  toggleOverlay: () => void
  closeOverlay: () => void
  /** Restyle the native caption strip (frameless Windows shell) to the active theme. */
  setCaptionStyle?: (color: string, symbolColor: string) => void
  /** Hardware media keys forwarded by the shell (see lib/mediaKeys.ts). */
  onMediaKey?: (handler: (key: 'play-pause' | 'next') => void) => () => void
  /** Start-with-Windows (Electron login item) — desktop only. */
  getAutostart?: () => Promise<boolean>
  setAutostart?: (enabled: boolean) => void
}

declare global {
  interface Window {
    zentraDesktop?: ZentraDesktop
  }
}
