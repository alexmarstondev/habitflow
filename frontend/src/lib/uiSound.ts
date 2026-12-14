let ctx: AudioContext | null = null

const SOUND_KEY = 'zentra_ui_sound'

interface Tone {
  type: OscillatorType
  from: number
  to: number
  dur?: number
  gain?: number
}

// One short, quiet click identity per theme. Low gain, ~70ms envelopes:
// the UI stays usable and never plays over user audio.
const THEME_TONES: Record<string, Tone> = {
  'cyberpunk-2077': { type: 'square', from: 880, to: 220, gain: 0.12 },
  pixel: { type: 'square', from: 440, to: 880, gain: 0.09 },
  duolingo: { type: 'sine', from: 620, to: 880, gain: 0.14 },
  'duolingo-dark': { type: 'sine', from: 523, to: 740, gain: 0.12 },
  spotify: { type: 'triangle', from: 262, to: 392, gain: 0.1 },
  'tokyo-night': { type: 'triangle', from: 330, to: 494, gain: 0.1 },
  ocean: { type: 'sine', from: 220, to: 330, gain: 0.1 },
  frost: { type: 'sine', from: 233, to: 349, gain: 0.1 },
  forest: { type: 'triangle', from: 174, to: 261, gain: 0.11 },
  nature: { type: 'triangle', from: 196, to: 294, gain: 0.11 },
  love: { type: 'sine', from: 392, to: 523, gain: 0.1 },
  pastel: { type: 'sine', from: 440, to: 622, gain: 0.1 },
  'rose-quartz': { type: 'sine', from: 466, to: 587, gain: 0.1 },
  midnight: { type: 'sine', from: 196, to: 294, gain: 0.09 },
  academia: { type: 'triangle', from: 294, to: 440, gain: 0.08 },
  cosmic: { type: 'sine', from: 261, to: 784, gain: 0.08 },
  'cyber-lab': { type: 'square', from: 600, to: 900, gain: 0.07 },
  'dark-rpg': { type: 'triangle', from: 196, to: 147, gain: 0.1 },
  manhunt: { type: 'sawtooth', from: 174, to: 58, gain: 0.07 },
}

const DEFAULT_TONE: Tone = { type: 'sine', from: 440, to: 330, gain: 0.09 }

function ensureCtx(): AudioContext | null {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  if (!ctx) ctx = new Ctor()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

export function isUiSoundEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== '0'
  } catch {
    return true
  }
}

export function setUiSoundEnabled(value: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, value ? '1' : '0')
  } catch {
    /* storage unavailable / private mode */
  }
}

function currentTheme(): string {
  return document.documentElement.dataset.theme || 'midnight'
}

function toneFor(theme: string): Tone {
  return THEME_TONES[theme] || DEFAULT_TONE
}

function playTone(tone: Tone, delay = 0, dur = 0.07): void {
  const ac = ensureCtx()
  if (!ac) return
  const gain = tone.gain ?? 0.1
  const t = ac.currentTime + delay
  const osc = ac.createOscillator()
  const g = ac.createGain()
  osc.type = tone.type
  osc.frequency.setValueAtTime(tone.from, t)
  osc.frequency.exponentialRampToValueAtTime(tone.to, t + (tone.dur ?? dur))
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, t + (tone.dur ?? dur) + 0.02)
  osc.connect(g).connect(ac.destination)
  osc.start(t)
  osc.stop(t + (tone.dur ?? dur) + 0.04)
}

function playClick(theme?: string): void {
  playTone(toneFor(theme ?? currentTheme()))
}

// Two chirps so the preview is unmistakable against a click.
function playPreview(theme?: string): void {
  const tone = toneFor(theme ?? currentTheme())
  playTone(tone, 0, 0.09)
  playTone({ ...tone, from: tone.from * 1.5, to: tone.to * 1.5 }, 0.11, 0.09)
}

export function playUiClick(): void {
  if (!isUiSoundEnabled()) return
  playClick()
}

export function playUiSoundPreview(): void {
  playPreview()
}

export function initUiSound(): void {
  document.addEventListener('pointerdown', (event) => {
    if (!isUiSoundEnabled()) return
    const target = event.target as HTMLElement | null
    if (target?.closest('[data-no-sound]')) return
    if (target?.closest('button, .btn, .btn3d, a, [role="radio"], [role="tab"]')) playClick()
  }, { passive: true })
}