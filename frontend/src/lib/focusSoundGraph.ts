/**
 * Web Audio graphs for the Focus soundscape (generated, no asset files).
 *
 * Split out of FocusPage so the page owns state and layout while this file
 * owns nothing but how a track sounds: one entry point, `buildGraph`, returns
 * a started source plus the metadata (timers, extra sources, LFO) the page
 * needs to tear the graph down cleanly.
 */

export type SoundKey = 'rain' | 'cafe' | 'forest' | 'ocean' | 'brown' | 'white' | 'keyboard' | 'library' | 'fire'

function makeNoiseBuffer(ctx: AudioContext, kind: 'white' | 'brown') {
  const len = ctx.sampleRate * 2
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  if (kind === 'white') {
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
  } else {
    let last = 0
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1
      last = (last + 0.02 * white) / 1.02
      data[i] = last * 3.2
    }
  }
  return buffer
}

function makeClickBuffer(ctx: AudioContext) {
  const len = Math.floor(ctx.sampleRate * 0.06)
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < len; i++) {
    const env = Math.pow(1 - i / len, 3.2)
    data[i] = (Math.random() * 2 - 1) * env
  }
  return buffer
}

export function buildGraph(ctx: AudioContext, key: SoundKey, dest: AudioNode) {
  const src = ctx.createBufferSource()
  const delayedTimers: number[] = []
  const extraSources: AudioScheduledSourceNode[] = []
  const extraTimers: number[] = []
  const usesNoise = key === 'rain' || key === 'ocean' || key === 'brown' || key === 'white'
  const brown = key === 'brown' || key === 'ocean'
  src.buffer = makeNoiseBuffer(ctx, brown ? 'brown' : 'white')
  src.loop = true

  const out = ctx.createGain()
  // These soundscapes use their own tone layers; leaving the generic noise
  // connected made cafe, library and fire all sound like wind.
  out.gain.value = usesNoise ? 1 : 0
  let node: AudioNode = src

  const connect = (n: AudioNode) => { node.connect(n); node = n }
  const playTone = (frequency: number, duration: number, level: number, type: OscillatorType = 'sine') => {
    const tone = ctx.createOscillator()
    const gain = ctx.createGain()
    tone.type = type
    tone.frequency.value = frequency
    gain.gain.setValueAtTime(0.0001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(level, ctx.currentTime + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration)
    tone.connect(gain); gain.connect(dest)
    tone.start(); tone.stop(ctx.currentTime + duration + 0.03)
    extraSources.push(tone)
  }

  const playNoiseTone = (frequency: number, duration: number, level: number) => {
    const tone = ctx.createBufferSource()
    tone.buffer = makeClickBuffer(ctx)
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = 1.2
    const gain = ctx.createGain()
    gain.gain.value = level
    tone.connect(filter); filter.connect(gain); gain.connect(dest)
    tone.start(); tone.stop(ctx.currentTime + duration)
    extraSources.push(tone)
  }

  const playAmbientChime = (frequency: number, level = 0.08) => {
    const tone = ctx.createOscillator()
    const gain = ctx.createGain()
    tone.type = 'sine'
    tone.frequency.value = frequency
    gain.gain.setValueAtTime(0.0001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(level, ctx.currentTime + 0.08)
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.7)
    tone.connect(gain); gain.connect(dest)
    tone.start(); tone.stop(ctx.currentTime + 0.75)
    extraSources.push(tone)
  }

  if (key === 'rain') {
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 8200
    connect(hp); connect(lp)
  } else if (key === 'cafe') {
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.8
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3600
    connect(bp); connect(lp)
    const cafeTicker = window.setInterval(() => {
      playNoiseTone(240 + Math.random() * 500, 0.11, 0.045)
      if (Math.random() > 0.5) playTone(620 + Math.random() * 400, 0.05, 0.012, 'sine')
    }, 420)
    playNoiseTone(480, 0.16, 0.12)
    extraTimers.push(cafeTicker)
  } else if (key === 'forest') {
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1600; bp.Q.value = 0.7
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200
    connect(bp); connect(lp)
    const forestTicker = window.setInterval(() => {
      playTone(1200 + Math.random() * 700, 0.16, 0.035, 'sine')
    }, 3200 + Math.random() * 2400)
    playAmbientChime(1680, 0.12)
    extraTimers.push(forestTicker)
  } else if (key === 'ocean') {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 480; lp.Q.value = 0.8
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 260
    lfo.connect(lfoGain); lfoGain.connect(lp.frequency); lfo.start()
    connect(lp)
    ;(src as unknown as { _lfo?: OscillatorNode })._lfo = lfo
  } else if (key === 'keyboard') {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400
    connect(lp)
    const click = makeClickBuffer(ctx)
    const playClick = (at?: number) => {
      const c = ctx.createBufferSource(); c.buffer = click
      const g = ctx.createGain(); g.gain.value = 0.55
      c.connect(g); g.connect(dest)
      try { c.start(at) } catch { /* context was closed between ticks */ }
    }
    const ticker = window.setInterval(() => {
      playClick()
      if (Math.random() < 0.45) {
        delayedTimers.push(window.setTimeout(() => playClick(), 120))
      }
    }, 260)
    ;(src as unknown as { _ticker?: number })._ticker = ticker as unknown as number
  } else if (key === 'library') {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 620
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 90
    connect(hp); connect(lp)
    const libraryTicker = window.setInterval(() => {
      playNoiseTone(700 + Math.random() * 300, 0.045, 0.025)
    }, 5200)
    playNoiseTone(480, 0.08, 0.08)
    extraTimers.push(libraryTicker)
  } else if (key === 'fire') {
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 430; bp.Q.value = 0.8
    connect(bp)
    const fireTicker = window.setInterval(() => {
      playNoiseTone(120 + Math.random() * 220, 0.07, 0.06)
      if (Math.random() > 0.6) playTone(500 + Math.random() * 1000, 0.025, 0.03, 'square')
    }, 180)
    playNoiseTone(180, 0.12, 0.14)
    extraTimers.push(fireTicker)
  } else if (key === 'white') {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6500
    connect(lp)
  } else {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 460
    connect(lp)
  }

  node.connect(out); out.connect(dest)
  src.start()
  ;(src as unknown as { _delayedTimers?: number[] })._delayedTimers = delayedTimers
  ;(src as unknown as { _extraSources?: AudioScheduledSourceNode[]; _extraTimers?: number[] })._extraSources = extraSources
  ;(src as unknown as { _extraSources?: AudioScheduledSourceNode[]; _extraTimers?: number[] })._extraTimers = extraTimers
  return src
}
