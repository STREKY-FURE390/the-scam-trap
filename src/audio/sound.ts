/*
 * All sound is synthesised with the Web Audio API, so there are no audio files.
 * The AudioContext is only created after the first user gesture (no autoplay).
 */
export type Sfx = 'click' | 'hover' | 'notify' | 'warning' | 'success' | 'fail' | 'mission' | 'clue' | 'whoosh' | 'heart' | 'buzz' | 'swipe' | 'cash'

class SoundEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private ambNodes: AudioNode[] = []
  private ambGain: GainNode | null = null
  private ringTimer: number | null = null
  volume = 0.7
  muted = false
  ambienceWanted = false

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AC) return
      this.ctx = new AC()
      this.master = this.ctx.createGain()
      this.master.connect(this.ctx.destination)
      this.applyVolume()
      if (this.ambienceWanted) this.startAmbience()
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }
  get ready() {
    return !!this.ctx
  }

  setVolume(v: number, muted: boolean) {
    this.volume = v
    this.muted = muted
    this.applyVolume()
  }
  private applyVolume() {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05)
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0, slideTo?: number) {
    if (!this.ctx || !this.master) return
    const t = this.ctx.currentTime + delay
    const o = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(this.master)
    o.start(t)
    o.stop(t + dur + 0.05)
  }

  play(name: Sfx) {
    if (!this.ctx) return
    switch (name) {
      case 'click':
        this.tone(1400, 0.05, 'square', 0.04)
        break
      case 'hover':
        this.tone(2200, 0.03, 'sine', 0.015)
        break
      case 'notify':
        this.tone(1318, 0.18, 'sine', 0.18)
        this.tone(1760, 0.32, 'sine', 0.16, 0.12)
        break
      case 'warning':
        for (let i = 0; i < 3; i++) this.tone(880, 0.16, 'sawtooth', 0.08, i * 0.22, 440)
        break
      case 'success':
        ;[523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.12, i * 0.08))
        break
      case 'fail':
        this.tone(160, 0.7, 'sawtooth', 0.14, 0, 55)
        this.tone(110, 0.9, 'sine', 0.2, 0.05, 40)
        break
      case 'mission':
        ;[392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.6, 'triangle', 0.1, i * 0.11))
        this.tone(130, 1.4, 'sine', 0.18)
        break
      case 'clue':
        this.tone(988, 0.12, 'sine', 0.12)
        this.tone(1480, 0.22, 'sine', 0.1, 0.08)
        break
      case 'whoosh':
        this.noiseBurst(0.6)
        break
      case 'heart':
        this.tone(62, 0.14, 'sine', 0.5)
        this.tone(55, 0.18, 'sine', 0.38, 0.17)
        break
      case 'buzz':
        this.tone(170, 0.09, 'square', 0.05)
        this.tone(170, 0.09, 'square', 0.05, 0.14)
        break
      case 'swipe':
        this.tone(600, 0.12, 'sine', 0.06, 0, 1200)
        break
      case 'cash':
        this.tone(300, 0.25, 'sawtooth', 0.09, 0, 90)
        this.tone(200, 0.5, 'square', 0.05, 0.1, 60)
        break
    }
  }

  private noiseBurst(dur: number) {
    if (!this.ctx || !this.master) return
    const len = Math.floor(this.ctx.sampleRate * dur)
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / len)
    const src = this.ctx.createBufferSource()
    const f = this.ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.setValueAtTime(400, this.ctx.currentTime)
    f.frequency.exponentialRampToValueAtTime(3000, this.ctx.currentTime + dur)
    const g = this.ctx.createGain()
    g.gain.value = 0.12
    src.buffer = buf
    src.connect(f).connect(g).connect(this.master)
    src.start()
  }

  /** Phone ring pattern; returns a stop function. */
  ring(durationMs = 4000): () => void {
    this.stopRing()
    if (!this.ctx) return () => {}
    const burst = () => {
      for (let i = 0; i < 8; i++) {
        this.tone(440, 0.05, 'sine', 0.07, i * 0.05)
        this.tone(480, 0.05, 'sine', 0.07, i * 0.05)
      }
    }
    burst()
    this.ringTimer = window.setInterval(burst, 1200)
    const stopAt = window.setTimeout(() => this.stopRing(), durationMs)
    return () => {
      clearTimeout(stopAt)
      this.stopRing()
    }
  }
  stopRing() {
    if (this.ringTimer) clearInterval(this.ringTimer)
    this.ringTimer = null
  }

  setAmbience(on: boolean) {
    this.ambienceWanted = on
    if (on) this.startAmbience()
    else this.stopAmbience()
  }
  private startAmbience() {
    if (!this.ctx || !this.master || this.ambNodes.length) return
    const ctx = this.ctx
    this.ambGain = ctx.createGain()
    this.ambGain.gain.setValueAtTime(0, ctx.currentTime)
    this.ambGain.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 3)
    this.ambGain.connect(this.master)
    // Low drone
    const d1 = ctx.createOscillator()
    d1.frequency.value = 55
    const d2 = ctx.createOscillator()
    d2.frequency.value = 82.4
    d2.detune.value = 7
    const dg = ctx.createGain()
    dg.gain.value = 0.06
    d1.connect(dg)
    d2.connect(dg)
    dg.connect(this.ambGain)
    // City rumble: filtered noise with a slow swell
    const buf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate)
    const data = buf.getChannelData(0)
    let last = 0
    for (let i = 0; i < data.length; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02
      data[i] = last * 3.5
    }
    const n = ctx.createBufferSource()
    n.buffer = buf
    n.loop = true
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 500
    const ng = ctx.createGain()
    ng.gain.value = 0.25
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 0.07
    const lfoG = ctx.createGain()
    lfoG.gain.value = 0.12
    lfo.connect(lfoG).connect(ng.gain)
    n.connect(lp).connect(ng).connect(this.ambGain)
    ;[d1, d2, n, lfo].forEach((s) => s.start())
    this.ambNodes = [d1, d2, n, lfo]
  }
  private stopAmbience() {
    if (!this.ctx || !this.ambGain) return
    const g = this.ambGain
    const nodes = this.ambNodes
    g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4)
    window.setTimeout(() => {
      nodes.forEach((n) => (n as OscillatorNode).stop())
      g.disconnect()
    }, 1500)
    this.ambNodes = []
    this.ambGain = null
  }
  /** Lower ambience while a video with its own soundtrack plays. */
  duck(on: boolean) {
    if (this.ambGain && this.ctx) this.ambGain.gain.setTargetAtTime(on ? 0.08 : 0.5, this.ctx.currentTime, 0.4)
  }
}

export const sound = new SoundEngine()
