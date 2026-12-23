// Procedural Web Audio soundscape for 1561 Nuremberg.
// Zero external asset dependencies: dawn wind, distant church bell, parchment rustle,
// alcove chimes, falling-orb whistle & boom, and rift shimmer.

export interface AudioEngine {
  unlock: () => void
  toggleMute: () => boolean
  isMuted: () => boolean
  playTransition: () => void
  playAlcoveChime: (index: number) => void
  playOrbFall: () => void
  playOrbImpact: () => void
  playRiftOpen: () => void
}

export function buildAudio(): AudioEngine {
  let ctx: AudioContext | null = null
  let master: GainNode | null = null
  let windGain: GainNode | null = null
  let muted = false
  let unlocked = false

  function ensureContext() {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AC) return null
      ctx = new AC()
      master = ctx.createGain()
      master.gain.value = muted ? 0 : 0.45
      master.connect(ctx.destination)
    }
    if (ctx.state === 'suspended') {
      void ctx.resume()
    }
    return ctx
  }

  function startWind() {
    if (!ctx || !master || windGain) return
    const bufferSize = ctx.sampleRate * 4
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let last = 0
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1
      last = (last + 0.025 * white) / 1.025
      data[i] = last * 2.2
    }
    const noise = ctx.createBufferSource()
    noise.buffer = buffer
    noise.loop = true

    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = 260
    filter.Q.value = 0.9

    windGain = ctx.createGain()
    windGain.gain.value = 0.08

    // Gentle wind LFO
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 0.14
    const lfoGain = ctx.createGain()
    lfoGain.gain.value = 95
    lfo.connect(lfoGain)
    lfoGain.connect(filter.frequency)
    lfo.start()

    noise.connect(filter)
    filter.connect(windGain)
    windGain.connect(master)
    noise.start()
  }

  function unlock() {
    if (unlocked) return
    const c = ensureContext()
    if (!c) return
    unlocked = true
    startWind()
  }

  function toggleMute() {
    muted = !muted
    if (master && ctx) {
      master.gain.setTargetAtTime(muted ? 0 : 0.45, ctx.currentTime, 0.08)
    }
    return muted
  }

  function playBell(freq: number, duration: number, volume: number, delay = 0) {
    const c = ensureContext()
    if (!c || !master) return
    const now = c.currentTime + delay
    const partials = [1, 2.0, 2.756, 3.98]
    partials.forEach((p, idx) => {
      const osc = c.createOscillator()
      const gain = c.createGain()
      osc.type = idx === 0 ? 'sine' : 'triangle'
      osc.frequency.setValueAtTime(freq * p, now)
      const amp = volume / (idx * 1.45 + 1)
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.linearRampToValueAtTime(amp, now + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration / (idx * 0.4 + 1))
      osc.connect(gain)
      gain.connect(master!)
      osc.start(now)
      osc.stop(now + duration + 0.2)
    })
  }

  function playTransition() {
    unlock()
    const c = ensureContext()
    if (!c || !master) return
    const now = c.currentTime
    // Soft parchment sweep
    const len = c.sampleRate * 1.6
    const buf = c.createBuffer(1, len, c.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI)
    }
    const src = c.createBufferSource()
    src.buffer = buf
    const filter = c.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(220, now)
    filter.frequency.exponentialRampToValueAtTime(1600, now + 0.7)
    filter.frequency.exponentialRampToValueAtTime(340, now + 1.5)
    const g = c.createGain()
    g.gain.setValueAtTime(0.18, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.55)
    src.connect(filter)
    filter.connect(g)
    g.connect(master)
    src.start(now)

    // Distant Nuremberg dawn bell
    playBell(196, 4.6, 0.24, 0.35)
    playBell(293.66, 3.8, 0.12, 1.15)
  }

  function playAlcoveChime(index: number) {
    const notes = [293.66, 349.23, 440]
    playBell(notes[index % notes.length], 2.8, 0.22)
    playBell(notes[index % notes.length] * 1.5, 2.2, 0.1, 0.12)
  }

  function playOrbFall() {
    const c = ensureContext()
    if (!c || !master) return
    const now = c.currentTime
    const osc = c.createOscillator()
    const g = c.createGain()
    osc.type = 'sawtooth'
    const filter = c.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 600
    osc.frequency.setValueAtTime(420, now)
    osc.frequency.exponentialRampToValueAtTime(72, now + 2.1)
    g.gain.setValueAtTime(0.0001, now)
    g.gain.linearRampToValueAtTime(0.16, now + 0.35)
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.2)
    osc.connect(filter)
    filter.connect(g)
    g.connect(master)
    osc.start(now)
    osc.stop(now + 2.25)
  }

  function playOrbImpact() {
    const c = ensureContext()
    if (!c || !master) return
    const now = c.currentTime
    // Sub boom
    const osc = c.createOscillator()
    const og = c.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(115, now)
    osc.frequency.exponentialRampToValueAtTime(28, now + 1.8)
    og.gain.setValueAtTime(0.42, now)
    og.gain.exponentialRampToValueAtTime(0.001, now + 2.2)
    osc.connect(og)
    og.connect(master)
    osc.start(now)
    osc.stop(now + 2.25)

    // Debris noise burst
    const len = c.sampleRate * 2.6
    const buf = c.createBuffer(1, len, c.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (c.sampleRate * 0.9))
    }
    const src = c.createBufferSource()
    src.buffer = buf
    const filter = c.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(980, now)
    filter.frequency.exponentialRampToValueAtTime(140, now + 2.4)
    const ng = c.createGain()
    ng.gain.value = 0.28
    src.connect(filter)
    filter.connect(ng)
    ng.connect(master)
    src.start(now)
  }

  function playRiftOpen() {
    playBell(261.63, 4.2, 0.16, 0)
    playBell(329.63, 4.2, 0.14, 0.25)
    playBell(392.0, 4.5, 0.14, 0.5)
    playBell(523.25, 4.8, 0.12, 0.85)
  }

  return {
    unlock,
    toggleMute,
    isMuted: () => muted,
    playTransition,
    playAlcoveChime,
    playOrbFall,
    playOrbImpact,
    playRiftOpen,
  }
}
