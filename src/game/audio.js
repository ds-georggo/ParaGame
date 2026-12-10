class SoundEngine {
  constructor() {
    this.ctx = null
    this.muted = false
    this.lastChompAt = 0
    this.lastClickAt = 0
  }

  ensureContext() {
    if (this.muted) return null
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext
      if (!AudioCtx) return null
      this.ctx = new AudioCtx()
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
    return this.ctx
  }

  setMuted(muted) {
    this.muted = Boolean(muted)
  }

  isMuted() {
    return this.muted
  }

  playSelect() {
    const ctx = this.ensureContext()
    if (!ctx) return
    const now = ctx.currentTime
    if (now - this.lastClickAt < 0.05) return
    this.lastClickAt = now

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(520, now)
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.05)
    gain.gain.setValueAtTime(0.06, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.065)
  }

  playCommand() {
    const ctx = this.ensureContext()
    if (!ctx) return
    const now = ctx.currentTime

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(420, now)
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.07)
    gain.gain.setValueAtTime(0.07, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.1)
  }

  playSpawn(unitType) {
    if (unitType === 'trex') {
      this.playTrexRoar()
      return
    }
    const ctx = this.ensureContext()
    if (!ctx) return
    const now = ctx.currentTime

    if (unitType === 'raptor') {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(780, now)
      osc.frequency.exponentialRampToValueAtTime(1180, now + 0.06)
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.18)

      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = 1100
      filter.Q.value = 2.5

      gain.gain.setValueAtTime(0.09, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2)

      osc.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.21)
    } else {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(175, now)
      osc.frequency.exponentialRampToValueAtTime(88, now + 0.24)
      gain.gain.setValueAtTime(0.14, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.27)
    }
  }

  playTrexRoar() {
    const ctx = this.ensureContext()
    if (!ctx) return
    const now = ctx.currentTime
    const dur = 0.85

    const osc = ctx.createOscillator()
    const lfo = ctx.createOscillator()
    const lfoGain = ctx.createGain()
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()

    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(165, now)
    osc.frequency.exponentialRampToValueAtTime(215, now + 0.14)
    osc.frequency.exponentialRampToValueAtTime(62, now + dur)

    lfo.frequency.setValueAtTime(28, now)
    lfoGain.gain.setValueAtTime(24, now)
    lfo.connect(lfoGain)
    lfoGain.connect(osc.frequency)

    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(950, now)
    filter.frequency.exponentialRampToValueAtTime(280, now + dur)
    filter.Q.value = 3.2

    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.22, now + 0.08)
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur)

    osc.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)

    const bufferSize = Math.floor(ctx.sampleRate * dur)
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize)
    }
    const noise = ctx.createBufferSource()
    noise.buffer = buffer
    const nFilter = ctx.createBiquadFilter()
    nFilter.type = 'bandpass'
    nFilter.frequency.setValueAtTime(600, now)
    nFilter.frequency.exponentialRampToValueAtTime(220, now + dur)
    nFilter.Q.value = 1.4
    const nGain = ctx.createGain()
    nGain.gain.setValueAtTime(0.14, now)
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur)

    noise.connect(nFilter)
    nFilter.connect(nGain)
    nGain.connect(ctx.destination)

    osc.start(now)
    lfo.start(now)
    noise.start(now)
    osc.stop(now + dur + 0.02)
    lfo.stop(now + dur + 0.02)
    noise.stop(now + dur + 0.02)
  }

  playChomp(isApex = false) {
    const ctx = this.ensureContext()
    if (!ctx) return
    const now = ctx.currentTime
    if (now - this.lastChompAt < (isApex ? 0.08 : 0.14)) return
    this.lastChompAt = now

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = isApex ? 'sawtooth' : 'square'
    osc.frequency.setValueAtTime(isApex ? 150 : 280, now)
    osc.frequency.exponentialRampToValueAtTime(isApex ? 45 : 95, now + (isApex ? 0.16 : 0.07))

    gain.gain.setValueAtTime(isApex ? 0.14 : 0.055, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isApex ? 0.18 : 0.08))

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = isApex ? 480 : 900

    osc.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + (isApex ? 0.2 : 0.09))
  }

  playCampCaptured(isMine = true) {
    const ctx = this.ensureContext()
    if (!ctx) return
    const now = ctx.currentTime

    const notes = isMine ? [440, 554.37, 659.25, 880] : [311.13, 277.18, 220]
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = isMine ? 'triangle' : 'sawtooth'
      const t = now + idx * 0.075
      osc.frequency.setValueAtTime(freq, t)
      gain.gain.setValueAtTime(0.001, t)
      gain.gain.linearRampToValueAtTime(isMine ? 0.11 : 0.07, t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32)

      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = isMine ? 2200 : 800

      osc.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.34)
    })
  }

  playDominationAlarm(secondsLeft) {
    const ctx = this.ensureContext()
    if (!ctx) return
    const now = ctx.currentTime
    const urgent = secondsLeft <= 5

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(urgent ? 740 : 540, now)
    osc.frequency.exponentialRampToValueAtTime(urgent ? 520 : 390, now + 0.18)

    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = urgent ? 900 : 650

    gain.gain.setValueAtTime(0.09, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22)

    osc.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.24)
  }

  playMatchEnd(victory) {
    const ctx = this.ensureContext()
    if (!ctx) return
    const now = ctx.currentTime
    const notes = victory ? [392, 493.88, 587.33, 783.99] : [293.66, 261.63, 220, 174.61]
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      const t = now + i * 0.14
      osc.frequency.setValueAtTime(freq, t)
      gain.gain.setValueAtTime(0.14, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.58)
    })
  }
}

export const soundEngine = new SoundEngine()
