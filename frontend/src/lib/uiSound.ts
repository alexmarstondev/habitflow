let ctx: AudioContext | null = null

function ensureCtx(): AudioContext | null {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  if (!ctx) ctx = new Ctor()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

export function playUiClick(): void {
  const ac = ensureCtx()
  if (!ac) return
  const t = ac.currentTime
  const osc = ac.createOscillator()
  const gain = ac.createGain()
  osc.type = 'square'
  osc.frequency.setValueAtTime(880, t)
  osc.frequency.exponentialRampToValueAtTime(220, t + 0.08)
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(0.12, t + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09)
  osc.connect(gain).connect(ac.destination)
  osc.start(t)
  osc.stop(t + 0.1)
}

export function initUiSound(): void {
  document.addEventListener('pointerdown', (event) => {
    if (document.documentElement.dataset.theme !== 'cyberpunk-2077') return
    const target = event.target as HTMLElement | null
    if (target?.closest('button, .btn, .btn3d, a, [role="radio"], [role="tab"]')) playUiClick()
  }, { passive: true })
}
