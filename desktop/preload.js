/**
 * Preload: the only bridge between the page and the desktop shell.
 * Everything is optional-chained in the page (`window.zentraDesktop?.…`),
 * so the same bundle keeps working unchanged on the web.
 *
 * Two channels, both directions available to whichever window needs them:
 *   radio-state   main window -> overlay   (what is playing right now)
 *   radio-command overlay -> main window   (play/pause/next from the overlay)
 */
'use strict'

const { contextBridge, ipcRenderer } = require('electron')

function subscribe(channel, handler) {
  const listener = (_event, payload) => handler(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

contextBridge.exposeInMainWorld('zentraDesktop', {
  platform: process.platform,
  /** Shell-player state out to the always-on-top overlay window. */
  pushRadioState: (state) => ipcRenderer.send('zentra:radio-state', state),
  /** Listen for state pushed by the shell player (used by the overlay). */
  onRadioState: (handler) => subscribe('zentra:radio-state', handler),
  /** Transport commands issued from the overlay window. */
  pushRadioCommand: (command) => ipcRenderer.send('zentra:radio-command', command),
  /** Listen for those commands (used by the shell player). */
  onRadioCommand: (handler) => subscribe('zentra:radio-command', handler),
  /** Open (or close, if already open) the overlay window. */
  toggleOverlay: () => ipcRenderer.send('zentra:overlay-open'),
  /** Close the overlay from inside it. */
  closeOverlay: () => ipcRenderer.send('zentra:overlay-close'),
  /** Restyle the native caption strip (frameless Windows shell) to the theme. */
  setCaptionStyle: (color, symbolColor) => ipcRenderer.send('zentra:caption-style', { color, symbolColor }),
  /** Hardware media keys forwarded by the shell (policy lives in the page). */
  onMediaKey: (handler) => subscribe('zentra:media-key', handler),
  /** Start-with-Windows (Electron login item), read for the Settings toggle. */
  getAutostart: () => ipcRenderer.invoke('zentra:autostart:get'),
  setAutostart: (enabled) => ipcRenderer.send('zentra:autostart:set', enabled),
})
