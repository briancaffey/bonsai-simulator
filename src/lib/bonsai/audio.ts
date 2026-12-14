// All sound is synthesised with the Web Audio API: no samples are loaded.
// Effects are modelled on what makes the sound: wood and metal are a few
// damped, inharmonic resonances rung by a short burst of noise; leaves, soil
// and the saw are band-limited noise that swells and dies away. Every voice
// rises from silence and returns to it before it stops, so nothing clicks.
// The music is a generative piece for plucked strings (Karplus-Strong) and a
// breathy flute, wandering over the miyako-bushi pentatonic scale.

import { makeRng, rand, pick, type Rng } from './rng'

// D, E flat, G, A, B flat: the "in" scale of koto music.
const SCALE = [0, 1, 5, 7, 8]
const ROOT = 50

export class BonsaiAudio {
  private ctx: BaseAudioContext | null = null
  private master!: GainNode
  private sfx!: GainNode
  private music!: GainNode
  private reverb!: ConvolverNode
  private noise!: AudioBuffer
  private plucks = new Map<number, AudioBuffer>()
  private timer: ReturnType<typeof setInterval> | null = null
  private nextNote = 0
  private nextFlute = 0
  private nextChime = 0
  private degree = 7
  private r: Rng = makeRng(Date.now() & 0xffff)
  private musicOn = false
  private sfxVol = 0.8
  private musicVol = 0.55
  private waterOn = true
  private hiss: { src: AudioBufferSourceNode, gain: GainNode, filter: BiquadFilterNode } | null = null
  private nextPatter = 0
  /** The trickle into the pond: a thread of water falling, and the bubbles it makes. */
  private trickle: { src: AudioBufferSourceNode, gain: GainNode } | null = null
  private nextBubble = 0
  /** The effects' volume; `sfx` is where they go in, ahead of it. */
  private sfxOut!: GainNode
  /** A send for things heard from outside: mostly room, little direct sound. */
  private far!: GainNode
  private taps: AudioBuffer[] = []
  private curves = new Map<string, Float32Array>()
  private recent: Record<string, number[]> = {}
  /** Added to the clock, so effects can be laid out along an offline render. */
  private offset = 0

  /** Must be called from a user gesture; browsers will not start audio otherwise. */
  start () {
    if (this.ctx) { if (this.ctx.state === 'suspended') { void (this.ctx as AudioContext).resume() } return }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) { return }
    this.build(new AC())
    if (this.musicOn) { this.setMusic(true) }
  }

  /**
   * The music alone, rendered faster than real time into a buffer: the same
   * instruments and the same wandering line as in the room.
   */
  static async renderMusic (seconds: number, seed = 7): Promise<AudioBuffer> {
    const off = new OfflineAudioContext(2, Math.floor(44100 * seconds), 44100)
    const a = new BonsaiAudio()
    a.r = makeRng(seed)
    a.build(off)
    a.musicOn = true
    a.music.gain.value = a.musicVol
    a.nextNote = 0.8; a.nextFlute = 9; a.nextChime = 15
    a.schedule(seconds - 5)
    return off.startRendering()
  }

  /**
   * Effects alone, rendered into a buffer for measuring. `script` is handed
   * `at(time, fn)`: `fn` gets the instance and calls effects as the game
   * would, and they sound `time` seconds into the buffer.
   */
  static async renderEffects (seconds: number, script: (at: (time: number, fn: (a: BonsaiAudio) => void) => void) => void, sampleRate = 44100): Promise<AudioBuffer> {
    const off = new OfflineAudioContext(2, Math.floor(sampleRate * seconds), sampleRate)
    const a = new BonsaiAudio()
    a.build(off)
    script((time, fn) => { a.offset = time; fn(a) })
    return off.startRendering()
  }

  private build (ctx: BaseAudioContext) {
    this.ctx = ctx
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -14; comp.ratio.value = 4
    this.master = ctx.createGain(); this.master.gain.value = 0.9
    this.master.connect(comp).connect(ctx.destination)
    this.music = ctx.createGain(); this.music.gain.value = 0; this.music.connect(this.master)

    // Effects have a path of their own, so a loud one cannot make the
    // compressor duck the music. Instead of a compressor they pass under a
    // soft ceiling that is exactly linear below 0.6 and has nothing to pump.
    // The shaper's table covers -1..1, so the signal is halved into it and
    // doubled out, and the table is written for levels up to 2.
    const ceil = ctx.createWaveShaper()
    const shape = new Float32Array(2049)
    for (let i = 0; i < shape.length; i++) {
      const x = (i / 1024 - 1) * 2
      const ax = Math.abs(x)
      shape[i] = Math.sign(x) * (ax < 0.6 ? ax : 0.6 + 0.35 * Math.tanh((ax - 0.6) / 0.35)) / 2
    }
    ceil.curve = shape
    const half = ctx.createGain(); half.gain.value = 0.5
    const twice = ctx.createGain(); twice.gain.value = 2
    this.sfxOut = ctx.createGain(); this.sfxOut.gain.value = this.sfxVol
    this.sfxOut.connect(half).connect(ceil).connect(twice).connect(ctx.destination)
    this.sfx = ctx.createGain(); this.sfx.connect(this.sfxOut)

    // White noise, reused by every effect.
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) { d[i] = Math.random() * 2 - 1 }

    // A room: decaying noise as an impulse response.
    const len = Math.floor(ctx.sampleRate * 3.2)
    const ir = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const x = ir.getChannelData(ch)
      let lp = 0
      for (let i = 0; i < len; i++) {
        const t = i / len
        lp += (Math.random() * 2 - 1 - lp) * (0.5 - 0.42 * t)
        x[i] = lp * Math.pow(1 - t, 2.6)
      }
    }
    this.reverb = ctx.createConvolver(); this.reverb.buffer = ir
    const wet = ctx.createGain(); wet.gain.value = 0.5
    this.reverb.connect(wet).connect(this.music)

    // The room the effects are heard in: small, matted, quick to die away.
    const rl = Math.floor(ctx.sampleRate * 0.7)
    const rir = ctx.createBuffer(2, rl, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const x = rir.getChannelData(ch)
      let lp = 0
      for (let i = 0; i < rl; i++) {
        const t = i / rl
        lp += (Math.random() * 2 - 1 - lp) * (0.45 - 0.38 * t)
        x[i] = lp * Math.pow(1 - t, 3.2) * Math.min(1, i / 60)
      }
    }
    const room = ctx.createConvolver(); room.buffer = rir
    const roomWet = ctx.createGain(); roomWet.gain.value = 0.5
    room.connect(roomWet).connect(this.sfxOut)
    const send = ctx.createGain(); send.gain.value = 0.16
    this.sfx.connect(send).connect(room)
    this.far = ctx.createGain()
    this.far.connect(room)
    const farDry = ctx.createGain(); farDry.gain.value = 0.25
    this.far.connect(farDry).connect(this.sfxOut)

    this.taps = []
    // What strikes a resonator: a few milliseconds of noise under a window, so it starts and ends at nothing.
    for (let k = 0; k < 4; k++) {
      const n = Math.floor(ctx.sampleRate * 0.005)
      const buf = ctx.createBuffer(1, n, ctx.sampleRate)
      const x = buf.getChannelData(0)
      for (let i = 0; i < n; i++) { x[i] = (Math.random() * 2 - 1) * Math.pow(Math.sin(Math.PI * i / (n - 1)), 2) }
      this.taps.push(buf)
    }
  }

  setSfxVolume (v: number) { this.sfxVol = v; if (this.ctx) { this.sfxOut.gain.value = v } }
  setMusicVolume (v: number) { this.musicVol = v; if (this.ctx && this.musicOn) { this.music.gain.setTargetAtTime(v, this.ctx.currentTime, 0.3) } }

  setMusic (on: boolean) {
    this.musicOn = on
    if (!this.ctx) { return }
    const now = this.ctx.currentTime
    this.music.gain.setTargetAtTime(on ? this.musicVol : 0, now, on ? 1.2 : 0.4)
    if (on && !this.timer) {
      this.nextNote = now + 0.4; this.nextFlute = now + 9; this.nextChime = now + 16
      this.timer = setInterval(() => this.schedule(), 180)
    } else if (!on && this.timer) {
      clearInterval(this.timer); this.timer = null
    }
  }

  dispose () {
    if (this.timer) { clearInterval(this.timer) }
    this.stopWorld()
    this.timer = null
    this.hiss = null
    this.trickle = null
    this.engine = null
    this.crunch = null
    if (this.ctx) { void (this.ctx as AudioContext).close?.() }
    this.ctx = null
  }

  // ------------------------------------------------------------ primitives

  private now () { return (this.ctx as BaseAudioContext).currentTime + this.offset }

  /**
   * An envelope as a table, starting and ending at exactly zero.
   * 'hit': up in `a` of its length, then dying away, the faster the larger `b`.
   * 'swell': a hump, peaking early for `a` below 1 and late above it; `b` flattens the top.
   */
  private curve (kind: 'hit' | 'swell', a: number, b: number): Float32Array {
    const key = `${kind}:${a}:${b}`
    const hit = this.curves.get(key)
    if (hit) { return hit }
    const n = 256
    const c = new Float32Array(n)
    for (let i = 1; i < n - 1; i++) {
      const x = i / (n - 1)
      if (kind === 'hit') {
        const u = (x - a) / (1 - a)
        c[i] = x < a ? 0.5 - 0.5 * Math.cos(Math.PI * x / a) : Math.exp(-b * u) * (0.5 + 0.5 * Math.cos(Math.PI * u))
      } else {
        c[i] = Math.pow(Math.sin(Math.PI * Math.pow(x, a)), b)
      }
    }
    this.curves.set(key, c)
    return c
  }

  /** Whether another voice of this kind may start; returns how many are already sounding, or -1 for "too many". */
  private voice (kind: string, t: number, window: number, max: number) {
    const list = (this.recent[kind] ??= [])
    while (list.length && (list[0] as number) < t - window) { list.shift() }
    if (list.length >= max) { return -1 }
    list.push(t)
    return list.length - 1
  }

  /**
   * Filtered noise under an envelope: the stuff of leaves, soil, breath and
   * saw teeth. The source runs from before the envelope opens until after it
   * has closed, so it is never heard starting or stopping.
   */
  private noiseVoice (when: number, dur: number, o: { type: BiquadFilterType, f: number, f1?: number, q: number, gain: number, env: Float32Array, dest?: AudioNode, lp?: number }) {
    const ctx = this.ctx as BaseAudioContext
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true
    const f = ctx.createBiquadFilter(); f.type = o.type; f.Q.value = o.q
    f.frequency.setValueAtTime(o.f, when)
    if (o.f1) { f.frequency.exponentialRampToValueAtTime(o.f1, when + dur) }
    const env = ctx.createGain(); env.gain.value = 0
    env.gain.setValueCurveAtTime(o.env, when, dur)
    const level = ctx.createGain(); level.gain.value = o.gain
    let tail: AudioNode = src.connect(f)
    if (o.lp) { const l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = o.lp; l.Q.value = 0.5; tail = tail.connect(l) }
    tail.connect(env).connect(level).connect(o.dest ?? this.sfx)
    src.start(when, Math.random() * 1.7); src.stop(when + dur + 0.03)
    return env
  }

  /**
   * Something struck: a windowed tick of noise rings a few resonances, each
   * `[frequency, sharpness, level]`. They are not harmonics of one another,
   * which is what makes it wood or steel and not a note. `tone` dulls the blow.
   */
  private strike (when: number, modes: ReadonlyArray<readonly [number, number, number]>, level: number, o: { dest?: AudioNode, tone?: number, thud?: number } = {}) {
    const ctx = this.ctx as BaseAudioContext
    const src = ctx.createBufferSource(); src.buffer = this.taps[Math.floor(Math.random() * this.taps.length)] as AudioBuffer
    const dest = o.dest ?? this.sfx
    let head: AudioNode = src
    if (o.tone) { const l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = o.tone; l.Q.value = 0.5; head = src.connect(l) }
    const drive = ctx.createGain(); drive.gain.value = level
    head.connect(drive)
    for (const [freq, q, g] of modes) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q
      // A narrow resonance lets less of the blow through; make up for it so `g` means loudness.
      const out = ctx.createGain(); out.gain.value = g * Math.sqrt(q) * 2.2
      drive.connect(bp).connect(out).connect(dest)
    }
    // The dull body of the blow itself, under the ring.
    if (o.thud) { const l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = o.thud; l.Q.value = 0.7; const g = ctx.createGain(); g.gain.value = 1.4; drive.connect(l).connect(g).connect(dest) }
    src.start(when)
  }

  /** A pure partial under an envelope, for glass. */
  private partial (when: number, dur: number, freq: number, gain: number, env: Float32Array, dest: AudioNode) {
    const ctx = this.ctx as BaseAudioContext
    const o = ctx.createOscillator(); o.frequency.value = freq
    const g = ctx.createGain(); g.gain.value = 0
    g.gain.setValueCurveAtTime(env, when, dur)
    const level = ctx.createGain(); level.gain.value = gain
    o.connect(g).connect(level).connect(dest)
    o.start(when); o.stop(when + dur + 0.03)
  }

  // ------------------------------------------------------------ effects

  /** Shears closing. `thickness` 0..1 adds the crack of heavier wood. */
  snip (thickness: number) {
    if (!this.ctx) { return }
    const t = this.now()
    const k = Math.min(1, Math.max(0, thickness))
    // The blades slide over one another: a quick bright hiss that sharpens as they close...
    this.noiseVoice(t, 0.05, { type: 'bandpass', f: 4200, f1: 8200, q: 1.1, gain: 0.2, env: this.curve('swell', 1.6, 1.4) })
    // ...and meet with a snick, the steel ringing for a moment.
    const r = 1 + (Math.random() - 0.5) * 0.06
    this.strike(t + 0.034, [[3350 * r, 26, 0.5], [5720 * r, 38, 0.42], [8930 * r, 30, 0.22]], 0.3)
    // The wood: a twig parts with a tick, a branch with a short dry crack.
    this.strike(t + 0.026, [[1250 - 500 * k, 5, 0.5], [2300 - 700 * k, 6, 0.3]], 0.1 + 0.12 * k, { tone: 5000 })
    if (k > 0.15) {
      this.strike(t + 0.022, [[310 - 110 * k, 7, 0.6], [760 - 220 * k, 8, 0.45], [1420 - 300 * k, 6, 0.25]], 0.25 * k + 0.05, { tone: 3500, thud: 500 })
      this.noiseVoice(t + 0.018, 0.05 + 0.05 * k, { type: 'bandpass', f: 1500 - 500 * k, f1: 700, q: 0.8, gain: 0.12 * k, env: this.curve('hit', 0.08, 3) })
    }
  }

  /** Leaves landing: one soft breath of noise, uneven like foliage settling, never a patter of ticks. */
  rustle (amount: number) {
    if (!this.ctx) { return }
    const t = this.now()
    const others = this.voice('rustle', t, 0.25, 5)
    if (others < 0) { return }
    const k = Math.min(1, Math.max(0, amount))
    const g = (0.05 + 0.1 * k) / (1 + others * 0.7)
    const dur = 0.2 + 0.16 * k + Math.random() * 0.06
    const f = 2600 + Math.random() * 1800
    this.noiseVoice(t, dur, { type: 'bandpass', f, f1: f * 0.7, q: 0.6, gain: g, env: this.curve('swell', 0.55, 1.5), lp: 6500 })
    // A second, shorter breath a moment later, higher: the leaves on top.
    this.noiseVoice(t + 0.03 + Math.random() * 0.05, dur * 0.55, { type: 'bandpass', f: f * 1.7, q: 0.9, gain: g * 0.55, env: this.curve('swell', 0.7, 2), lp: 8000 })
  }

  /** Wood landing on wood. */
  knock (amount: number) {
    if (!this.ctx) { return }
    const t = this.now()
    const others = this.voice('knock', t, 0.12, 4)
    if (others < 0) { return }
    const k = Math.min(1, Math.max(0, amount))
    const f = (470 - 190 * k) * (0.9 + Math.random() * 0.2)
    // A stick is a bar: its overtones sit at 2.76 and 5.4 times the fundamental, not 2 and 3.
    this.strike(t, [[f, 9, 0.6], [f * 2.76, 11, 0.32], [f * 5.4, 9, 0.13]], (0.36 + 0.75 * k) / (1 + others * 0.6), { tone: 2600 + 2500 * k, thud: 320 })
  }

  /** Clippings dropped in the basket: a soft landing on woven cane, and the leaves settling. */
  drop () {
    if (!this.ctx) { return }
    const t = this.now()
    this.strike(t, [[150, 3, 0.7], [265, 5, 0.4], [540, 6, 0.16]], 0.9, { tone: 1400, thud: 220 })
    this.noiseVoice(t + 0.01, 0.26, { type: 'bandpass', f: 2100, f1: 1300, q: 0.6, gain: 0.1, env: this.curve('swell', 0.5, 1.4), lp: 5000 })
    this.noiseVoice(t + 0.07, 0.16, { type: 'bandpass', f: 3600, q: 0.9, gain: 0.035, env: this.curve('swell', 0.7, 2), lp: 7000 })
  }

  /** A tool or a switch touched: a small dry tap of wood. */
  click () {
    if (!this.ctx) { return }
    const r = 0.94 + Math.random() * 0.12
    this.strike(this.now(), [[1180 * r, 9, 0.5], [2900 * r, 10, 0.3], [5300 * r, 7, 0.12]], 0.26, { tone: 6000 })
  }

  /**
   * The watering can, for as long as it pours: a hiss of fine spray with
   * droplets pattering on soil. `level` is how hard it is pouring, 0..1.
   */
  setWater (level: number) {
    if (!this.ctx) { return }
    const ctx = this.ctx
    const on = this.waterOn ? level : 0
    const t = this.now()
    if (on > 0.01 && !this.hiss) {
      const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 0.6
      const g = ctx.createGain(); g.gain.value = 0
      src.connect(f).connect(g).connect(this.sfx)
      src.start(t)
      this.hiss = { src, gain: g, filter: f }
    }
    if (!this.hiss) { return }
    if (on <= 0.01) {
      // Run it down to nothing, and only then stop the source.
      const h = this.hiss; this.hiss = null
      h.gain.gain.cancelScheduledValues(t)
      h.gain.gain.setTargetAtTime(0, t, 0.05)
      h.src.stop(t + 0.6)
      return
    }
    this.hiss.gain.gain.setTargetAtTime(0.1 * on, t, 0.12)
    this.hiss.filter.frequency.setTargetAtTime(1700 + 1100 * on + Math.random() * 300, t, 0.2)
    if (on > 0.05 && t > this.nextPatter) {
      // Drops on soil and moss: small wet taps of noise, each at its own pitch, and now and then a fuller one.
      const n = 1 + Math.floor(on * 3)
      for (let k = 0; k < n; k++) {
        const f0 = 900 + Math.random() * 2600
        this.noiseVoice(t + Math.random() * 0.08, 0.018 + Math.random() * 0.02, { type: 'bandpass', f: f0, f1: f0 * 0.7, q: 2.5, gain: 0.05 * on * (0.5 + Math.random() * 0.5), env: this.curve('hit', 0.12, 2.5) })
      }
      if (Math.random() < 0.3) { this.strike(t + Math.random() * 0.06, [[380 + Math.random() * 300, 5, 0.5]], 0.03 * on, { tone: 1500 }) }
      this.nextPatter = t + 0.07
    }
  }

  setWaterSound (on: boolean) { this.waterOn = on; if (!on) { this.setWater(0) } }

  /**
   * One stroke of the saw. The game calls this at each change of direction
   * and every 0.16 s or so within a stroke; each call is a breath of noise
   * a little longer than that, so strokes run into one another. The teeth
   * make it grainy, the wood gives it its pitch, and the pull (the cutting
   * stroke of a Japanese saw) is lower, longer and fuller than the push.
   */
  rasp (pull: boolean, amount: number) {
    if (!this.ctx) { return }
    const ctx = this.ctx
    const t = this.now()
    const k = Math.min(1, Math.max(0, amount))
    const dur = (pull ? 0.25 : 0.2) + 0.07 * k
    const level = (pull ? 0.6 : 0.42) * (0.75 + 0.35 * k)
    const env = this.curve('swell', pull ? 0.8 : 0.6, 0.8)
    const body = pull ? 1150 - 350 * k : 1750 - 450 * k
    // Teeth passing: the noise is chopped at the rate they meet the wood, quickest mid-stroke.
    const grain = ctx.createGain(); grain.gain.value = 0.62
    const lfo = ctx.createOscillator(); lfo.type = 'triangle'
    const rate = (pull ? 70 : 95) * (0.9 + Math.random() * 0.2)
    lfo.frequency.setValueAtTime(rate * 0.55, t)
    lfo.frequency.linearRampToValueAtTime(rate, t + dur * 0.5)
    lfo.frequency.linearRampToValueAtTime(rate * 0.5, t + dur)
    const depth = ctx.createGain(); depth.gain.value = 0.38
    lfo.connect(depth).connect(grain.gain)
    lfo.start(t); lfo.stop(t + dur + 0.03)
    grain.connect(this.sfx)
    this.noiseVoice(t, dur, { type: 'bandpass', f: body * 0.9, f1: body * 1.1, q: 1.3, gain: level, env, dest: grain, lp: 5200 })
    // The wood answering under the blade, and the fine hiss of the teeth above it.
    this.noiseVoice(t, dur, { type: 'bandpass', f: (pull ? 430 : 520) - 120 * k, q: 3.5, gain: level * 0.55, env, dest: grain })
    this.noiseVoice(t, dur, { type: 'highpass', f: 4800, q: 0.5, gain: level * (pull ? 0.1 : 0.16), env: this.curve('swell', pull ? 0.9 : 0.6, 1.2), lp: 9000 })
  }

  /** A camera shutter: the mirror goes up, the curtain runs, the mirror comes back. */
  shutter () {
    if (!this.ctx) { return }
    const t = this.now()
    this.strike(t, [[1350, 7, 0.5], [2850, 9, 0.4], [4700, 8, 0.25]], 0.4, { tone: 7000, thud: 400 })
    this.noiseVoice(t + 0.012, 0.05, { type: 'bandpass', f: 2600, f1: 1700, q: 1.2, gain: 0.12, env: this.curve('swell', 0.6, 1.2) })
    this.strike(t + 0.062, [[1050, 8, 0.5], [2300, 9, 0.35], [3900, 7, 0.2]], 0.32, { tone: 5500, thud: 300 })
  }

  /** The deer scarer in the garden: a length of bamboo tips over and knocks on stone. */
  thock () {
    if (!this.ctx) { return }
    const t = this.now()
    const f = 540 * (0.97 + Math.random() * 0.06)
    // A stopped tube of bamboo: the air in it and the wall of it both speak.
    this.strike(t, [[f, 16, 0.6], [f * 2.32, 14, 0.3], [f * 3.86, 10, 0.14], [185, 4, 0.35]], 2, { dest: this.far, tone: 4200, thud: 260 })
  }

  /** Something lifted out of the soil with tweezers: grit parting, and the tips touching. */
  pick () {
    if (!this.ctx) { return }
    const t = this.now()
    this.noiseVoice(t, 0.06, { type: 'bandpass', f: 1900, f1: 3600, q: 1.4, gain: 0.16, env: this.curve('swell', 0.6, 1.3) })
    this.strike(t + 0.03, [[5200, 30, 0.4], [7900, 34, 0.3]], 0.09)
  }

  /** Something small set down on soil: fertiliser. Three soft pats, each quieter. */
  pat () {
    if (!this.ctx) { return }
    const t = this.now()
    for (let i = 0; i < 3; i++) {
      const at = t + i * 0.085 + Math.random() * 0.012
      const g = 1 - i * 0.25
      this.strike(at, [[165 - i * 12, 2.5, 0.7], [330, 3, 0.3]], 0.75 * g, { tone: 1100, thud: 260 })
      this.noiseVoice(at, 0.045, { type: 'bandpass', f: 1500, f1: 900, q: 0.8, gain: 0.09 * g, env: this.curve('hit', 0.15, 2.5) })
    }
  }

  /** A tree carried across the room: its tray slides over the wood, and is set down. */
  slide () {
    if (!this.ctx) { return }
    const t = this.now()
    this.noiseVoice(t, 0.5, { type: 'bandpass', f: 520, f1: 880, q: 0.7, gain: 0.16, env: this.curve('swell', 0.7, 0.9), lp: 2600 })
    this.noiseVoice(t, 0.5, { type: 'bandpass', f: 2400, q: 0.8, gain: 0.03, env: this.curve('swell', 0.7, 1.2), lp: 5000 })
    this.strike(t + 0.6, [[128, 3, 0.7], [236, 5, 0.4], [610, 6, 0.14]], 0.7, { tone: 1600, thud: 240 })
  }

  /**
   * A potted tree set down after being carried, `delay` seconds from now: the
   * feet of its stand meet the surface, the weight settles, and the glazed
   * pot rings once, faintly. On wood a low hollow knock; on stone a harder,
   * shorter one with a little grit; on a mat almost nothing but the weight.
   */
  potDown (on: 'wood' | 'stone' | 'mat', delay = 0) {
    if (!this.ctx) { return }
    const t = this.now() + delay
    const r = () => 0.94 + Math.random() * 0.12
    // A breath of the stand's feet finding their place, just before.
    this.noiseVoice(Math.max(this.now(), t - 0.06), 0.08, { type: 'bandpass', f: on === 'stone' ? 2400 : 1300, q: 0.9, gain: on === 'mat' ? 0.02 : 0.035, env: this.curve('swell', 0.6, 1.3), lp: 5000 })
    if (on === 'wood') {
      const f = 165 * r()
      this.strike(t, [[f, 4, 0.7], [f * 2.4, 6, 0.32], [f * 6.1, 8, 0.1]], 0.42, { tone: 1400, thud: 200 })
      // One foot lands a moment after the other.
      this.strike(t + 0.035 + Math.random() * 0.02, [[f * 1.1, 5, 0.6], [f * 2.6, 6, 0.25]], 0.18, { tone: 1200, thud: 180 })
    } else if (on === 'stone') {
      const f = 620 * r()
      this.strike(t, [[f, 8, 0.6], [f * 2.3, 10, 0.3], [f * 4.4, 9, 0.12]], 0.2, { tone: 3200, thud: 260 })
      this.noiseVoice(t, 0.07, { type: 'bandpass', f: 3200, f1: 2200, q: 1.1, gain: 0.03, env: this.curve('hit', 0.1, 2.5) })
    } else {
      this.strike(t, [[110 * r(), 2, 0.7], [210, 3, 0.25]], 0.3, { tone: 600, thud: 150 })
    }
    // The pot itself: fired clay answers with a short, high ring.
    const c = 1850 * r()
    this.strike(t + 0.004, [[c, 34, 0.25], [c * 2.71, 40, 0.12]], 0.045, { tone: 9000 })
  }

  /** A potted tree lifted: the stand's feet leave the surface with a soft scrape. */
  potUp () {
    if (!this.ctx) { return }
    const t = this.now()
    this.noiseVoice(t, 0.14, { type: 'bandpass', f: 900, f1: 1500, q: 0.8, gain: 0.035, env: this.curve('swell', 0.4, 1.2), lp: 4000 })
    this.strike(t + 0.03, [[240 * (0.94 + Math.random() * 0.12), 5, 0.5], [610, 7, 0.2]], 0.08, { tone: 1600, thud: 200 })
  }

  /**
   * A sliding screen run along its track: wood on wood, a soft long hiss
   * that swells and fades, the paper drumming faintly, and a small knock as
   * it comes to rest. Fusuma are heavier: lower, longer, a duller knock.
   */
  screen (kind: 'shoji' | 'fusuma', opening: boolean) {
    if (!this.ctx) { return }
    const t = this.now()
    const heavy = kind === 'fusuma'
    const dur = (heavy ? 0.95 : 0.75) * (0.92 + Math.random() * 0.16)
    const f = (heavy ? 420 : 640) * (opening ? 1 : 0.92) * (0.94 + Math.random() * 0.12)
    this.noiseVoice(t, dur, { type: 'bandpass', f, f1: f * 1.25, q: 0.9, gain: heavy ? 0.075 : 0.06, env: this.curve('swell', 0.85, 0.7), lp: 2400 })
    // The grain of the runner over the sill: a rougher, quieter layer above.
    this.noiseVoice(t + 0.04, dur * 0.8, { type: 'bandpass', f: f * 3.4, q: 1.6, gain: 0.014, env: this.curve('swell', 0.7, 1.2), lp: 5200 })
    // The paper, or the board, answering.
    this.noiseVoice(t + 0.02, dur * 0.9, { type: 'lowpass', f: heavy ? 180 : 260, q: 0.7, gain: heavy ? 0.06 : 0.035, env: this.curve('swell', 0.9, 0.8) })
    const r = 0.94 + Math.random() * 0.12
    this.strike(t + dur * 0.97, heavy ? [[190 * r, 5, 0.6], [430 * r, 7, 0.3], [980 * r, 6, 0.1]] : [[300 * r, 6, 0.5], [760 * r, 8, 0.3], [1700 * r, 7, 0.12]], heavy ? 0.22 : 0.15, { tone: 1800, thud: 220 })
  }

  /**
   * One footstep, by what is underfoot: on tatami a soft brushed pad, on
   * boards a low knock that now and then creaks, on gravel a crunch, on
   * stone a dry tap, on earth and moss almost nothing. `soft` is for moving
   * on the knees; `pace` (0..1) is how quickly the walker is going. No two
   * steps are quite the same.
   */
  footstep (surface: 'tatami' | 'boards' | 'earth' | 'gravel' | 'stone' | 'moss', soft: boolean, pace = 1) {
    if (!this.ctx) { return }
    const t = this.now()
    const v = (soft ? 0.45 : 1) * (0.55 + 0.45 * Math.min(1, pace)) * (0.85 + Math.random() * 0.3)
    const r = () => 0.92 + Math.random() * 0.16
    switch (surface) {
      case 'tatami': {
        // Socks on woven rush: a brush of noise, low and short, over a muffled weight.
        const f = 1100 * r()
        this.noiseVoice(t, 0.13 * r(), { type: 'bandpass', f, f1: f * 0.6, q: 0.8, gain: 0.05 * v, env: this.curve('swell', 0.45, 1.2), lp: 3400 })
        this.strike(t + 0.012, [[95 * r(), 2, 0.7], [180 * r(), 3, 0.25]], 0.16 * v, { tone: 500, thud: 140 })
        break
      }
      case 'boards': {
        // A heel on a board over a hollow: a low knock, the board ringing a little.
        const f = 150 * r()
        this.strike(t, [[f, 5, 0.6], [f * 2.3, 7, 0.28], [f * 5.1, 8, 0.08]], 0.2 * v, { tone: 1500, thud: 210 })
        this.noiseVoice(t, 0.07, { type: 'bandpass', f: 700 * r(), q: 0.9, gain: 0.018 * v, env: this.curve('hit', 0.1, 2.5) })
        if (Math.random() < 0.13) {
          // The board gives a little against its nail: a short rising creak.
          const c = 520 * r(); const d = 0.16 + Math.random() * 0.12
          this.noiseVoice(t + 0.05, d, { type: 'bandpass', f: c, f1: c * (1.15 + Math.random() * 0.2), q: 22, gain: 0.055 * v, env: this.curve('swell', 0.6, 1.4) })
          this.noiseVoice(t + 0.05, d, { type: 'bandpass', f: c * 2.02, f1: c * 2.4, q: 26, gain: 0.025 * v, env: this.curve('swell', 0.6, 1.4) })
        }
        break
      }
      case 'gravel': {
        // Stones shifting under the sole: a quick scatter of small grains over a soft crunch.
        this.noiseVoice(t, 0.16 * r(), { type: 'bandpass', f: 1500 * r(), f1: 900, q: 0.7, gain: 0.05 * v, env: this.curve('swell', 0.35, 1.3), lp: 6000 })
        const n = 7 + Math.floor(Math.random() * 6)
        for (let i = 0; i < n; i++) {
          const f0 = 2200 + Math.random() * 3800
          this.noiseVoice(t + Math.random() * 0.14, 0.012 + Math.random() * 0.015, { type: 'bandpass', f: f0, q: 3, gain: 0.03 * v * (0.4 + Math.random() * 0.6), env: this.curve('hit', 0.15, 3) })
        }
        break
      }
      case 'stone': {
        // A dry tap of a wooden sole on granite.
        const f = 1250 * r()
        this.strike(t, [[f, 9, 0.5], [f * 2.4, 10, 0.3], [f * 4.1, 8, 0.1]], 0.06 * v, { tone: 3800, thud: 170 })
        this.noiseVoice(t, 0.04, { type: 'bandpass', f: 2600, q: 1.2, gain: 0.012 * v, env: this.curve('hit', 0.1, 3) })
        break
      }
      case 'earth':
      case 'moss': {
        // Almost nothing: a soft weight on something that gives.
        this.noiseVoice(t, 0.12, { type: 'lowpass', f: surface === 'moss' ? 260 : 380, q: 0.6, gain: (surface === 'moss' ? 0.025 : 0.04) * v, env: this.curve('swell', 0.4, 1.4) })
        break
      }
    }
  }

  /**
   * A bubble in water: a pure tone that rises as the bubble comes up and
   * dies within a few hundredths of a second. The sound of a drop landing,
   * or of a fish taking air.
   */
  private bubble (when: number, f0: number, dur: number, gain: number, dest: AudioNode = this.sfx) {
    const ctx = this.ctx as BaseAudioContext
    const o = ctx.createOscillator()
    o.frequency.setValueAtTime(f0, when)
    o.frequency.exponentialRampToValueAtTime(f0 * (1.5 + Math.random() * 0.4), when + dur)
    const g = ctx.createGain(); g.gain.value = 0
    g.gain.setValueCurveAtTime(this.curve('hit', 0.08, 4), when, dur)
    const level = ctx.createGain(); level.gain.value = gain
    o.connect(g).connect(level).connect(dest)
    o.start(when); o.stop(when + dur + 0.03)
  }

  /**
   * The bamboo pipe trickling into the pond, for as long as it is heard:
   * `level` 0..1 is how near it is. A soft, high wash of falling water, and
   * small bubbles where the thread of it enters the pond.
   */
  setTrickle (level: number) {
    if (!this.ctx) { return }
    const ctx = this.ctx
    const on = this.waterOn ? Math.max(0, Math.min(1, level)) : 0
    const t = this.now()
    if (on > 0.01 && !this.trickle) {
      const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 0.9
      const g = ctx.createGain(); g.gain.value = 0
      src.connect(f).connect(g).connect(this.far)
      src.start(t, Math.random())
      this.trickle = { src, gain: g }
    }
    if (!this.trickle) { return }
    if (on <= 0.01) {
      const tr = this.trickle; this.trickle = null
      tr.gain.gain.cancelScheduledValues(t)
      tr.gain.gain.setTargetAtTime(0, t, 0.2)
      tr.src.stop(t + 1.5)
      return
    }
    // Never quite steady: the thread of water wavers.
    this.trickle.gain.gain.setTargetAtTime(0.03 * on * (0.8 + 0.4 * Math.random()), t, 0.15)
    if (t > this.nextBubble) {
      const n = 1 + Math.floor(Math.random() * 2)
      for (let k = 0; k < n; k++) { this.bubble(t + Math.random() * 0.06, 900 + Math.random() * 1500, 0.02 + Math.random() * 0.03, 0.025 * on, this.far) }
      this.nextBubble = t + 0.05 + Math.random() * 0.12
    }
  }

  /**
   * Something breaking the pond's surface: a fish rising to take air or
   * food, or a pinch of food landing. `amount` 0..1, already softened for
   * distance. A dull slap of water and a bubble or two.
   */
  plop (amount: number) {
    if (!this.ctx || amount < 0.01) { return }
    const t = this.now()
    const others = this.voice('plop', t, 0.15, 4)
    if (others < 0) { return }
    const k = Math.min(1, amount)
    this.noiseVoice(t, 0.07 + 0.06 * k, { type: 'lowpass', f: 500 + 700 * k, q: 0.8, gain: 0.07 * k, env: this.curve('hit', 0.1, 3), dest: this.far })
    this.bubble(t + 0.01, 260 + Math.random() * 220, 0.05 + 0.04 * k, 0.05 * k, this.far)
    if (k > 0.25) { this.bubble(t + 0.04 + Math.random() * 0.05, 500 + Math.random() * 500, 0.03, 0.025 * k, this.far) }
  }

  /**
   * Snow letting go of a branch outside: a hush of powder as it slides, then
   * a soft, dull landing on the snow below. `x` is where, -1 left to 1 right.
   */
  clump (when: number, x: number, size = 1) {
    if (!this.ctx || !this.outdoor) { return }
    const dest = this.pan(x)
    const k = Math.max(0.3, Math.min(1.5, size))
    this.noiseVoice(when, 0.4, { type: 'bandpass', f: 2800, f1: 1600, q: 0.7, gain: 0.018 * k, env: this.curve('swell', 0.5, 2), dest })
    this.noiseVoice(when + 0.34, 0.26, { type: 'lowpass', f: 300, f1: 120, q: 0.9, gain: 0.3 * k, env: this.curve('hit', 0.06, 4), dest })
    this.noiseVoice(when + 0.35, 0.45, { type: 'bandpass', f: 1100, q: 0.6, gain: 0.025 * k, env: this.curve('hit', 0.05, 5), dest })
  }

  /** The wicket gate: light bamboo swinging on its post, a dry creak, and a hollow knock as it comes to. */
  gate (opening: boolean) {
    if (!this.ctx) { return }
    const t = this.now()
    const c = (opening ? 420 : 380) * (0.92 + Math.random() * 0.16)
    this.noiseVoice(t + 0.05, 0.5, { type: 'bandpass', f: c, f1: c * (opening ? 1.3 : 0.85), q: 18, gain: 0.03, env: this.curve('swell', 0.6, 1.3) })
    this.noiseVoice(t, 0.6, { type: 'bandpass', f: 1400, q: 0.8, gain: 0.012, env: this.curve('swell', 0.7, 1.2), lp: 4000 })
    const f = 610 * (0.95 + Math.random() * 0.1)
    this.strike(t + 1.1, [[f, 12, 0.5], [f * 2.4, 10, 0.25], [f * 4.1, 8, 0.1]], 0.35, { tone: 3600, thud: 240 })
  }

  /** A glass wind bell, far off: the clapper ticks the rim and the glass sings, its partials beating a little. */
  chime (when?: number) {
    if (!this.ctx) { return }
    const t = when ?? this.now()
    const base = 2100 + Math.random() * 500
    for (const [m, g, d] of [[1, 0.032, 2.3], [1.004, 0.014, 2.1], [1.52, 0.019, 1.6], [2.31, 0.011, 1.1], [3.18, 0.005, 0.7]] as const) {
      this.partial(t, d, base * m, g, this.curve('hit', 0.004 / d, 4.5), this.reverb)
    }
    this.strike(t, [[base * 2.31, 12, 0.5], [base * 3.9, 10, 0.3]], 0.012, { dest: this.reverb })
  }

  // ------------------------------------------------------------ the hearth: doors, fire, pot lid, clock

  /**
   * The doors of the entrance, the kitchen and the gate. The lattice door
   * runs on iron wheels in a groove in the stone sill: a heavier, rumbling
   * slide with the lattice rattling in its frame, and a solid knock. A board
   * door is the screen's run, duller, ending on a thump; the gate's leaves
   * swing on wooden pivots with a long low creak and close on a deep knock.
   */
  door (kind: 'koshi' | 'itado' | 'mon', opening: boolean) {
    if (!this.ctx) { return }
    const t = this.now()
    const rnd = () => 0.94 + Math.random() * 0.12
    if (kind === 'mon') {
      const c = (opening ? 210 : 190) * rnd()
      this.noiseVoice(t + 0.05, 1.1, { type: 'bandpass', f: c, f1: c * (opening ? 1.35 : 0.8), q: 16, gain: 0.04, env: this.curve('swell', 0.6, 1.1) })
      this.noiseVoice(t, 1.2, { type: 'lowpass', f: 160, q: 0.7, gain: 0.05, env: this.curve('swell', 0.8, 1) })
      const f = 150 * rnd()
      this.strike(t + 1.55, [[f, 6, 0.7], [f * 2.3, 7, 0.3], [f * 4.4, 6, 0.1]], 0.3, { tone: 1400, thud: 160 })
      return
    }
    const koshi = kind === 'koshi'
    const dur = (koshi ? 1.05 : 0.95) * rnd()
    const f = (koshi ? 300 : 360) * (opening ? 1 : 0.93) * rnd()
    this.noiseVoice(t, dur, { type: 'bandpass', f, f1: f * 1.2, q: 0.8, gain: koshi ? 0.09 : 0.075, env: this.curve('swell', 0.8, 0.6), lp: 2000 })
    this.noiseVoice(t + 0.02, dur * 0.95, { type: 'lowpass', f: 120, q: 0.7, gain: koshi ? 0.09 : 0.06, env: this.curve('swell', 0.9, 0.7) })
    if (koshi) {
      // The wheels in the groove, and the lattice and its glass of paper rattling a little.
      this.noiseVoice(t + 0.03, dur * 0.85, { type: 'bandpass', f: 2600, q: 3, gain: 0.012, env: this.curve('swell', 0.6, 1.5), lp: 6000 })
      for (let i = 0; i < 3; i++) { this.strike(t + 0.15 + Math.random() * dur * 0.7, [[1300 * rnd(), 9, 0.4], [2900 * rnd(), 8, 0.2]], 0.03, { tone: 4000 }) }
    }
    const r = rnd()
    this.strike(t + dur * 0.97, [[160 * r, 5, 0.6], [380 * r, 6, 0.3], [900 * r, 6, 0.1]], koshi ? 0.3 : 0.24, { tone: 1600, thud: 200 })
  }

  private hearthNext = { crack: 0, lid: 0, tick: 0 }
  /**
   * Called every frame with how near the stove and the clock are (0 for out
   * of hearing, 1 for beside them): the fire's small cracks and pops, now
   * and then the rice pot's heavy lid lifting on the steam and settling, and
   * the clock's tick.
   */
  hearth (fire: number, clock: number) {
    if (!this.ctx) { return }
    const t = this.now()
    const n = this.hearthNext
    if (fire > 0.02 && t > n.crack) {
      // A pop: a short bright click, sometimes a little cluster of them, and the soft roar under it.
      const k = fire * (0.5 + Math.random() * 0.5)
      this.strike(t, [[1800 + Math.random() * 2400, 4, 0.5], [5200 + Math.random() * 1500, 5, 0.2]], 0.05 * k, { tone: 7000 })
      if (Math.random() < 0.3) { this.strike(t + 0.04 + Math.random() * 0.06, [[2400 + Math.random() * 2000, 4, 0.5]], 0.03 * k, { tone: 6000 }) }
      this.noiseVoice(t, 0.9, { type: 'lowpass', f: 300, q: 0.6, gain: 0.03 * fire, env: this.curve('swell', 1, 0.6) })
      n.crack = t + 0.15 + Math.random() * Math.random() * 1.4
    }
    if (fire > 0.02 && t > n.lid) {
      if (n.lid > 0) {
        // The lid lifts a hair on the steam and drops back: two or three soft knocks of wood on iron.
        const f = 520 * (0.95 + Math.random() * 0.1)
        for (let i = 0; i < 2 + Math.floor(Math.random() * 2); i++) {
          this.strike(t + i * (0.07 + Math.random() * 0.05), [[f, 7, 0.5], [f * 2.7, 8, 0.25]], 0.05 * fire * (1 - i * 0.25), { tone: 2400, thud: 300 })
        }
        this.noiseVoice(t, 0.5, { type: 'highpass', f: 3000, q: 0.5, gain: 0.008 * fire, env: this.curve('swell', 0.5, 1) })
      }
      n.lid = t + 5 + Math.random() * 9
    }
    if (clock > 0.02) {
      if (t > n.tick + 1.5) { n.tick = Math.ceil(t) }
      if (t > n.tick) {
        // Tick, tock: the escapement, slightly different each way.
        const odd = Math.round(n.tick) % 2 === 0
        this.strike(n.tick, [[odd ? 3100 : 2700, 12, 0.5], [odd ? 6400 : 5900, 10, 0.2]], 0.018 * clock, { tone: 9000, thud: 900 })
        n.tick += 1
      }
    }
  }

  // ------------------------------------------------------------ music

  private pluckBuffer (midi: number): AudioBuffer {
    const hit = this.plucks.get(midi)
    if (hit) { return hit }
    const ctx = this.ctx as BaseAudioContext
    const sr = ctx.sampleRate
    const freq = 440 * Math.pow(2, (midi - 69) / 12)
    const N = Math.round(sr / freq)
    const len = Math.floor(sr * 3.6)
    const buf = ctx.createBuffer(1, len, sr)
    const y = buf.getChannelData(0)
    // Excite the string with a filtered noise burst, plucked off-centre so
    // some harmonics are missing, as on a koto.
    let lp = 0
    const pos = Math.floor(N * 0.18)
    const ex = new Float32Array(N)
    for (let i = 0; i < N; i++) { lp += (Math.random() * 2 - 1 - lp) * 0.55; ex[i] = lp }
    for (let i = 0; i < N; i++) { y[i] = (ex[i] as number) - (ex[(i + pos) % N] as number) * 0.9 }
    const damp = 0.9965 - (midi - 50) * 0.00012
    for (let i = N; i < len; i++) { y[i] = damp * 0.5 * ((y[i - N] as number) + (y[i - N + 1] as number)) }
    // Soften the very first samples so the attack is a pluck, not a click.
    for (let i = 0; i < 64; i++) { y[i] = (y[i] as number) * (i / 64) }
    this.plucks.set(midi, buf)
    return buf
  }

  private pluck (when: number, midi: number, gain: number, bend = 0) {
    const ctx = this.ctx as BaseAudioContext
    const src = ctx.createBufferSource(); src.buffer = this.pluckBuffer(midi)
    if (bend) {
      // Press behind the bridge: the note sags and returns.
      src.playbackRate.setValueAtTime(1, when + 0.12)
      src.playbackRate.linearRampToValueAtTime(Math.pow(2, bend / 12), when + 0.45)
      src.playbackRate.linearRampToValueAtTime(1, when + 1.1)
    }
    const g = ctx.createGain(); g.gain.value = gain
    const pan = ctx.createStereoPanner(); pan.pan.value = (midi - 62) / 40
    src.connect(g).connect(pan)
    pan.connect(this.music); pan.connect(this.reverb)
    src.start(when)
  }

  private flute (when: number, midi: number, dur: number) {
    const ctx = this.ctx as BaseAudioContext
    const f = 440 * Math.pow(2, (midi - 69) / 12)
    const o = ctx.createOscillator(); o.type = 'sine'
    const o2 = ctx.createOscillator(); o2.type = 'triangle'
    // Shakuhachi notes begin flat and are lifted into pitch.
    for (const osc of [o, o2]) {
      osc.frequency.setValueAtTime(f * 0.955, when)
      osc.frequency.exponentialRampToValueAtTime(f, when + 0.5)
      osc.frequency.setValueAtTime(f, when + dur - 0.6)
      osc.frequency.exponentialRampToValueAtTime(f * 0.97, when + dur)
    }
    const vib = ctx.createOscillator(); vib.frequency.value = 4.6
    const vg = ctx.createGain()
    vg.gain.setValueAtTime(0, when); vg.gain.linearRampToValueAtTime(f * 0.012, when + dur * 0.7)
    vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, when)
    g.gain.exponentialRampToValueAtTime(0.085, when + 0.45)
    g.gain.setValueAtTime(0.085, when + dur - 0.9)
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur)
    const g2 = ctx.createGain(); g2.gain.value = 0.25
    o.connect(g); o2.connect(g2).connect(g)
    // Breath: noise blown across the pipe.
    const br = ctx.createBufferSource(); br.buffer = this.noise; br.loop = true
    const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = f * 2; bf.Q.value = 1.5
    const bg = ctx.createGain()
    bg.gain.setValueAtTime(0.0001, when)
    bg.gain.exponentialRampToValueAtTime(0.5, when + 0.12)
    bg.gain.exponentialRampToValueAtTime(0.12, when + 0.7)
    bg.gain.setValueAtTime(0.12, when + dur - 0.4)
    bg.gain.exponentialRampToValueAtTime(0.0001, when + dur)
    br.connect(bf).connect(bg).connect(g)
    g.connect(this.music); g.connect(this.reverb)
    for (const s of [o, o2, vib]) { s.start(when); s.stop(when + dur + 0.05) }
    br.start(when); br.stop(when + dur + 0.05)
  }

  private note (deg: number) {
    const oct = Math.floor(deg / SCALE.length)
    return ROOT + 12 * oct + (SCALE[((deg % SCALE.length) + SCALE.length) % SCALE.length] as number)
  }

  private schedule (until?: number) {
    const ctx = this.ctx
    if (!ctx || !this.musicOn) { return }
    const r = this.r
    const horizon = until ?? ctx.currentTime + 0.5
    while (this.nextNote < horizon) {
      const t = this.nextNote
      const roll = r()
      if (roll < 0.14) {
        // A run across the strings.
        const dir = r() < 0.5 ? 1 : -1
        const n = 4 + Math.floor(r() * 3)
        for (let i = 0; i < n; i++) { this.pluck(t + i * rand(r, 0.07, 0.1), this.note(this.degree + dir * i), 0.2 + 0.03 * i) }
        this.degree += dir * (n - 1)
        this.nextNote += rand(r, 2.6, 4.2)
      } else if (roll < 0.3) {
        // Octave with the bass string.
        this.pluck(t, this.note(this.degree - 5), 0.34)
        this.pluck(t + 0.03, this.note(this.degree), 0.26)
        this.nextNote += rand(r, 2.2, 3.4)
      } else if (roll < 0.42) {
        // Silence is part of it.
        this.nextNote += rand(r, 2.5, 4.5)
      } else {
        this.degree += pick(r, [-2, -1, -1, 1, 1, 2, 3, -3])
        this.pluck(t, this.note(this.degree), rand(r, 0.24, 0.36), r() < 0.22 ? pick(r, [1, 2]) : 0)
        this.nextNote += pick(r, [0.62, 1.24, 1.24, 1.86, 2.48]) * rand(r, 0.92, 1.1)
      }
      // Keep the line in the instrument's range, drifting home.
      if (this.degree > 13) { this.degree -= 4 }
      if (this.degree < 3) { this.degree += 4 }
    }
    while (this.nextFlute < horizon) {
      const d = pick(r, [5, 7, 8, 10])
      const dur = rand(r, 3.5, 6)
      this.flute(this.nextFlute, this.note(d) + 12, dur)
      if (r() < 0.5) { this.flute(this.nextFlute + dur * 0.92, this.note(d - 1) + 12, rand(r, 3, 4.5)) }
      this.nextFlute += rand(r, 18, 34)
    }
    while (this.nextChime < horizon) {
      this.chime(this.nextChime)
      if (r() < 0.6) { this.chime(this.nextChime + rand(r, 0.25, 0.7)) }
      this.nextChime += rand(r, 22, 50)
    }
  }

  // ------------------------------------------------------------ the world outside (sky piece)
  //
  // What is heard from outside, all made here: birds by season and hour,
  // insects, the rain on the tiles and leaves, drips from the eave, the wind
  // in the cedars. Never all at once and never constant: each voice comes
  // now and then, and long stretches are quiet. Heard from the room it is
  // further off and duller; in rain the birds stop, and in snow nearly
  // everything does.

  private outdoor: { bus: GainNode, dull: BiquadFilterNode, rain: { g: GainNode, f: BiquadFilterNode, low: GainNode }, wind: { g: GainNode, f: BiquadFilterNode } } | null = null
  private world = { season: 'spring', hour: 10, rain: 0, snow: 0, wind: 0.3, inside: 0, open: 1 }
  private nextCall: Record<string, number> = {}
  private worldTimer: ReturnType<typeof setInterval> | null = null

  /**
   * Tell the sound outside how things are: the season and hour, the rain,
   * snow and wind falling (0..1), and how far inside the listener is (0 out
   * in it, 1 in the room with the screens shut).
   */
  setWorld (w: { season: string, hour: number, rain: number, snow: number, wind: number, inside: number }) {
    Object.assign(this.world, w)
    if (!this.ctx || this.offset) { return }
    this.applyWorld(this.ctx.currentTime)
    if (!this.worldTimer) { this.worldTimer = setInterval(() => this.stepWorld(), 250) }
  }

  /** The steady part of the sound outside, from `world`: gliding there from `t`, or set at once. */
  private applyWorld (t: number, now = false) {
    if (!this.outdoor) { this.buildOutdoor() }
    const o = this.outdoor
    if (!o) { return }
    const w = this.world
    const to = (p: AudioParam, v: number, tc: number) => { if (now) { p.value = v } else { p.setTargetAtTime(v, t, tc) } }
    // Through screens and walls: quieter and duller.
    to(o.dull.frequency, lerpN(9000, 1600, w.inside), 0.6)
    to(o.bus.gain, lerpN(1, 0.45, w.inside), 0.6)
    // Rain: a hiss on the leaves and gravel and a soft roar on the tiles, as hard as it falls.
    to(o.rain.g.gain, 0.05 * w.rain, 1.5)
    to(o.rain.low.gain, 0.06 * w.rain * (0.4 + 0.6 * w.inside), 1.5)
    to(o.rain.f.frequency, 2600 + 1800 * w.rain, 2)
  }

  /**
   * The sound of one place for `seconds`, rendered faster than real time:
   * the weather, the birds and insects of its season and hour, and what is
   * near (the fire, the clock, the pond's trickle, a fish rising), with
   * `events` laid along it, each `[time, effect, ...its arguments]`. For
   * filming: the same voices the room makes, on a clock of their own.
   */
  static async renderPlace (seconds: number, p: Place, sampleRate = 48000): Promise<AudioBuffer> {
    const off = new OfflineAudioContext(2, Math.floor(sampleRate * seconds), sampleRate)
    const a = new BonsaiAudio()
    a.build(off)
    Object.assign(a.world, { season: p.season, hour: p.hour, rain: p.rain ?? 0, snow: p.snow ?? 0, wind: p.wind ?? 0.3, inside: p.inside ?? 0 })
    a.applyWorld(0, true)
    const events = [...(p.events ?? [])].sort((x, y) => x[0] - y[0])
    const step = 1 / 30
    for (let i = 0, t = 0; t < seconds; i++, t = i * step) {
      a.offset = t
      if (i % 8 === 0) { a.stepWorld(t) }
      if (p.fire || p.clock) { a.hearth(p.fire ?? 0, p.clock ?? 0) }
      if (p.trickle) { a.setTrickle(p.trickle) }
      if (p.fish && Math.random() < p.fish * step / 60) { a.plop(0.3 + Math.random() * 0.5) }
      while (events.length && (events[0] as PlaceEvent)[0] <= t) {
        const [at, name, ...args] = events.shift() as PlaceEvent
        a.offset = at
        a.placeEvent(at, name, args)
      }
    }
    return off.startRendering()
  }

  private placeEvent (t: number, name: PlaceEvent[1], args: unknown[]) {
    const x = typeof args[0] === 'number' ? args[0] : 0
    switch (name) {
      case 'snip': this.snip(x || 0.3); break
      case 'screen': this.screen(args[0] as 'shoji' | 'fusuma', args[1] !== false); break
      case 'door': this.door(args[0] as 'koshi' | 'itado' | 'mon', args[1] !== false); break
      case 'gate': this.gate(args[0] !== false); break
      case 'chime': this.chime(t); break
      case 'plop': this.plop(x || 0.5); break
      case 'clump': this.clump(t, x, typeof args[1] === 'number' ? args[1] : 1); break
      case 'thock': this.thock(); break
      case 'uguisu': this.uguisu(t, x); break
      case 'suzume': this.suzume(t, x); break
      case 'karasu': this.karasu(t, x); break
      case 'tobi': this.tobi(t, x); break
      case 'mushi': this.mushi(t, x); break
      case 'fukuro': this.fukuro(t, x); break
      case 'higurashi': this.higurashi(t, x); break
      case 'semi': this.semi(t, x); break
    }
  }

  private buildOutdoor () {
    const ctx = this.ctx as BaseAudioContext
    const bus = ctx.createGain(); bus.gain.value = 0
    const dull = ctx.createBiquadFilter(); dull.type = 'lowpass'; dull.frequency.value = 9000; dull.Q.value = 0.4
    bus.connect(dull).connect(this.sfxOut)
    const loop = (type: BiquadFilterType, f: number, q: number) => {
      const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true
      const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = q
      const g = ctx.createGain(); g.gain.value = 0
      src.connect(flt).connect(g).connect(bus)
      src.start(ctx.currentTime, Math.random() * 1.5)
      return { g, f: flt }
    }
    const hiss = loop('bandpass', 3200, 0.5)
    const roar = loop('lowpass', 500, 0.3)
    const wind = loop('lowpass', 380, 0.6)
    this.outdoor = { bus, dull, rain: { g: hiss.g, f: hiss.f, low: roar.g }, wind }
  }

  private stepWorld (at?: number) {
    if (!this.ctx || !this.outdoor) { return }
    const t = at ?? this.ctx.currentTime
    const w = this.world
    const o = this.outdoor
    const h = w.hour
    const r = Math.random
    const quiet = Math.max(w.rain > 0.15 ? 1 : 0, w.snow > 0.15 ? 1 : 0)
    const day = h > 5 && h < 18.5
    const due = (k: string, gap: number) => {
      const at = this.nextCall[k]
      if (at === undefined) { this.nextCall[k] = t + gap * (0.3 + r()); return false }
      if (t < at) { return false }
      this.nextCall[k] = t + gap * (0.6 + r() * 0.8)
      return true
    }
    // The wind comes in gusts through the cedars and bamboo.
    if (due('gust', 7)) {
      const k = (0.15 + w.wind) * (w.snow > 0.2 ? 0.5 : 1)
      o.wind.g.gain.setTargetAtTime(0.05 * k * (0.4 + r() * 0.8), t, 1.6 + r() * 2)
      o.wind.f.frequency.setTargetAtTime(260 + r() * 400 * k, t, 2)
    }
    // Rain: drips off the eave, and the odd heavier drop on a leaf.
    if (w.rain > 0.05 && due('drip', 0.9 / (0.3 + w.rain))) {
      const n = 1 + Math.floor(r() * 3 * w.rain)
      for (let i = 0; i < n; i++) {
        const f = 1400 + r() * 2200
        this.strike(t + r() * 0.5, [[f, 14, 0.5], [f * 2.3, 10, 0.2]], 0.05 + 0.05 * r(), { dest: this.pan(r() * 1.6 - 0.8), tone: 7000 })
      }
    }
    if (quiet) { return }
    const s = w.season
    // Spring: the bush warbler, by day; most in the morning.
    if (s === 'spring' && day && due('uguisu', h < 10 ? 26 : 50)) { this.uguisu(t, r() * 1.4 - 0.7) }
    // Early summer: the lesser cuckoo, mornings and now and then at night.
    if (s === 'summer' && (h < 9 || h > 21) && due('hototogisu', 70)) { this.hototogisu(t, r() * 1.4 - 0.7) }
    // Summer afternoons: cicadas in the trees, in long swells; at dusk, the evening cicada.
    if (s === 'summer' && h > 11 && h < 17.5 && due('semi', 24)) { this.semi(t, r() * 1.2 - 0.6) }
    if (s === 'summer' && h > 17.8 && h < 19.6 && due('higurashi', 16)) { this.higurashi(t, r() * 1.4 - 0.7) }
    // Autumn evenings and nights: crickets, and the bell cricket.
    if ((s === 'autumn' || (s === 'summer' && h > 20)) && (h > 17.5 || h < 4) && due('mushi', 3)) { this.mushi(t, r() * 1.6 - 0.8) }
    // Sparrows at the eaves in the mornings, all year.
    if (h > 5.5 && h < 9.5 && due('suzume', 9)) { this.suzume(t, r() * 1.2 - 0.6) }
    // A crow somewhere off in the valley; a kite overhead on clear days.
    if (day && due('karasu', 80)) { this.karasu(t, r() * 1.8 - 0.9) }
    if (day && h > 9 && h < 16 && s !== 'winter' && due('tobi', 140)) { this.tobi(t, r() * 1.2 - 0.6) }
    // Winter nights: an owl, far off.
    if (s === 'winter' && (h > 20 || h < 4) && due('fukuro', 45)) { this.fukuro(t, r() * 1.4 - 0.7) }
  }

  /** A place to the side, roughly. */
  private pan (x: number): AudioNode {
    const ctx = this.ctx as BaseAudioContext
    const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, x))
    p.connect((this.outdoor as NonNullable<typeof this.outdoor>).bus)
    return p
  }

  /** A whistled note: a pure tone along a path of pitches, under an envelope. */
  private whistle (when: number, dur: number, path: number[], gain: number, dest: AudioNode, o: { env?: Float32Array, vib?: number, type?: OscillatorType } = {}) {
    const ctx = this.ctx as BaseAudioContext
    const osc = ctx.createOscillator(); osc.type = o.type ?? 'sine'
    osc.frequency.setValueCurveAtTime(Float32Array.from(path), when, dur)
    if (o.vib) {
      const lfo = ctx.createOscillator(); lfo.frequency.value = 6 + Math.random() * 3
      const d = ctx.createGain(); d.gain.value = o.vib
      lfo.connect(d).connect(osc.frequency); lfo.start(when); lfo.stop(when + dur + 0.05)
    }
    const g = ctx.createGain(); g.gain.value = 0
    g.gain.setValueCurveAtTime(o.env ?? this.curve('swell', 0.4, 0.5), when, dur)
    const lvl = ctx.createGain(); lvl.gain.value = gain
    osc.connect(g).connect(lvl).connect(dest)
    osc.start(when); osc.stop(when + dur + 0.03)
  }

  /** Hō… hokekyo. A long held note, then the quick phrase that ends on a falling flourish. */
  private uguisu (t: number, x: number) {
    const d = this.pan(x)
    const k = 0.9 + Math.random() * 0.2
    this.whistle(t, 1.3, [1150 * k, 1180 * k, 1200 * k, 1190 * k], 0.05, d, { vib: 6 })
    this.whistle(t + 1.45, 0.18, [1700 * k, 2500 * k], 0.045, d)
    this.whistle(t + 1.68, 0.12, [2350 * k, 2250 * k], 0.05, d)
    this.whistle(t + 1.84, 0.32, [2900 * k, 2700 * k, 2100 * k, 1700 * k], 0.05, d, { env: this.curve('hit', 0.1, 1.5) })
  }

  /** Tokkyo-kyokakyoku: a quick, sharp run of notes. */
  private hototogisu (t: number, x: number) {
    const d = this.pan(x)
    const notes = [1500, 2100, 1900, 1600, 2200, 1700]
    notes.forEach((f, i) => this.whistle(t + i * 0.16, 0.13, [f * 0.9, f, f * 0.95], 0.035, d, { type: 'triangle' }))
  }

  /** Cicadas: a buzzing sizzle that swells and falls away over many seconds. */
  private semi (t: number, x: number) {
    const ctx = this.ctx as BaseAudioContext
    const dur = 7 + Math.random() * 7
    const env = this.noiseVoice(t, dur, { type: 'bandpass', f: 4800 + Math.random() * 1200, q: 3, gain: 0.05, env: this.curve('swell', 0.6, 0.8), dest: this.pan(x) })
    // The buzz: a fast flutter in its loudness.
    const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 55 + Math.random() * 30
    const depth = ctx.createGain(); depth.gain.value = 0.35
    lfo.connect(depth).connect(env.gain); lfo.start(t); lfo.stop(t + dur)
  }

  /** Kana-kana-kana: a high pulsing call that falls and fades. */
  private higurashi (t: number, x: number) {
    const d = this.pan(x)
    const n = 14 + Math.floor(Math.random() * 10)
    for (let i = 0; i < n; i++) {
      const k = i / n
      this.whistle(t + i * 0.09, 0.07, [4500 - 500 * k, 4300 - 500 * k], 0.03 * (1 - k * 0.8), d, { env: this.curve('hit', 0.2, 1.2) })
    }
  }

  /** Crickets: two or three bright pulses; the bell cricket's longer ringing ri-in. */
  private mushi (t: number, x: number) {
    const d = this.pan(x)
    if (Math.random() < 0.4) {
      this.whistle(t, 0.5, [4300, 4350, 4300], 0.035, d, { vib: 30, env: this.curve('swell', 0.3, 0.7) })
    } else {
      const f = 3800 + Math.random() * 1000
      const n = 2 + Math.floor(Math.random() * 3)
      for (let i = 0; i < n; i++) { this.whistle(t + i * 0.06, 0.04, [f, f], 0.03, d, { env: this.curve('hit', 0.2, 1) }) }
    }
  }

  /** Sparrows: a few quick chirps. */
  private suzume (t: number, x: number) {
    const d = this.pan(x)
    const n = 2 + Math.floor(Math.random() * 5)
    let at = t
    for (let i = 0; i < n; i++) {
      const f = 3600 + Math.random() * 900
      this.whistle(at, 0.06, [f, f * 0.78], 0.03, d, { env: this.curve('hit', 0.15, 1.3) })
      at += 0.12 + Math.random() * 0.3
    }
  }

  /** A crow, far off: a hoarse kaa, two or three times. */
  private karasu (t: number, x: number) {
    const ctx = this.ctx as BaseAudioContext
    const d = this.pan(x)
    const n = 1 + Math.floor(Math.random() * 3)
    for (let i = 0; i < n; i++) {
      const at = t + i * (0.5 + Math.random() * 0.2)
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 2
      const far = ctx.createBiquadFilter(); far.type = 'lowpass'; far.frequency.value = 2600
      f.connect(far).connect(d)
      this.whistle(at, 0.38, [560, 600, 540, 470], 0.06, f, { type: 'sawtooth', env: this.curve('swell', 0.25, 0.6) })
    }
  }

  /** The black kite: pii-hyororo, a high whistle sliding down into a trill. */
  private tobi (t: number, x: number) {
    const d = this.pan(x)
    this.whistle(t, 0.7, [2200, 2600, 2650, 2500], 0.03, d)
    const path: number[] = []
    for (let i = 0; i < 24; i++) { path.push(2400 - i * 25 + (i % 2 ? 160 : -160)) }
    this.whistle(t + 0.75, 1.1, path, 0.025, d, { env: this.curve('swell', 0.3, 0.4) })
  }

  /** An owl, far off in the cold: soft low hoots in its pattern. */
  private fukuro (t: number, x: number) {
    const d = this.pan(x)
    const hoots: Array<[number, number, number]> = [[0, 0.35, 430], [0.55, 0.2, 400], [0.85, 0.2, 410], [1.2, 0.45, 380], [1.9, 0.5, 360]]
    for (const [at, dur, f] of hoots) { this.whistle(t + at, dur, [f * 0.95, f, f * 0.93], 0.04, d, { env: this.curve('swell', 0.4, 0.4) }) }
  }

  stopWorld () {
    if (this.worldTimer) { clearInterval(this.worldTimer) }
    this.worldTimer = null
  }

  // ------------------------------------------------------------ the car and the truck
  // Not heard by anyone yet: kept quiet and plain. An engine is its firing
  // pulse (three a turn for the Crown's six, the kei's three-cylinder
  // two-stroke the same at twice the revs) as two detuned saw waves through a
  // low-pass that opens with the throttle, under a breath of filtered noise;
  // the kei's has a square partial and more noise, which is the buzz. Tyres
  // on gravel are noise chopped into grains. Everything runs up from silence
  // and back down to it before the sources stop.

  private engine: { kind: 'crown' | 'kei', a: OscillatorNode, b: OscillatorNode, sq: OscillatorNode, lp: BiquadFilterNode, gain: GainNode, sqGain: GainNode, hiss: AudioBufferSourceNode, hissF: BiquadFilterNode, hissGain: GainNode } | null = null
  private crunch: { src: AudioBufferSourceNode, f: BiquadFilterNode, gain: GainNode } | null = null
  private nextGrain = 0

  /**
   * The engine of the vehicle driven: `rpm` 0 (idle) .. 1 (high), `load` how
   * hard it is pulling 0..1. `kind` null runs it down and stops it.
   */
  setEngine (kind: 'crown' | 'kei' | null, rpm = 0, load = 0) {
    if (!this.ctx) { return }
    const ctx = this.ctx
    const t = this.now()
    if (this.engine && (kind === null || kind !== this.engine.kind)) {
      const e = this.engine; this.engine = null
      for (const g of [e.gain, e.hissGain]) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.12) }
      for (const o of [e.a, e.b, e.sq, e.hiss]) { o.stop(t + 1) }
    }
    if (kind === null) { return }
    if (!this.engine) {
      const a = ctx.createOscillator(); a.type = 'sawtooth'
      const b = ctx.createOscillator(); b.type = 'sawtooth'; b.detune.value = kind === 'crown' ? 9 : 14
      const sq = ctx.createOscillator(); sq.type = 'square'
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.7; lp.frequency.value = 200
      const gain = ctx.createGain(); gain.gain.value = 0
      const sqGain = ctx.createGain(); sqGain.gain.value = kind === 'kei' ? 0.35 : 0
      const hiss = ctx.createBufferSource(); hiss.buffer = this.noise; hiss.loop = true
      const hissF = ctx.createBiquadFilter(); hissF.type = 'bandpass'; hissF.Q.value = 0.9; hissF.frequency.value = 400
      const hissGain = ctx.createGain(); hissGain.gain.value = 0
      a.connect(lp); b.connect(lp); sq.connect(sqGain).connect(lp)
      lp.connect(gain).connect(this.sfx)
      hiss.connect(hissF).connect(hissGain).connect(this.sfx)
      for (const o of [a, b, sq]) { o.start(t) }
      hiss.start(t, Math.random() * 1.7)
      this.engine = { kind, a, b, sq, lp, gain, sqGain, hiss, hissF, hissGain }
    }
    const e = this.engine
    const r = Math.max(0, Math.min(1, rpm)); const l = Math.max(0, Math.min(1, load))
    // Firing frequency: the Crown idles at 650 rpm and turns 2,600 at most here; the kei idles at 1,100 and buzzes to 5,000.
    const f = kind === 'crown' ? (650 + r * 1950) / 60 * 3 : (1100 + r * 3900) / 60 * 3
    for (const o of [e.a, e.b]) { o.frequency.setTargetAtTime(f, t, 0.08) }
    e.sq.frequency.setTargetAtTime(f * 0.5, t, 0.08)
    e.lp.frequency.setTargetAtTime((kind === 'crown' ? 180 : 420) + f * (kind === 'crown' ? 1.6 : 2.6) * (0.6 + 0.8 * l), t, 0.1)
    e.gain.gain.setTargetAtTime((kind === 'crown' ? 0.035 : 0.03) * (0.55 + 0.3 * r + 0.25 * l), t, 0.1)
    e.hissF.frequency.setTargetAtTime(f * (kind === 'crown' ? 4 : 6), t, 0.1)
    e.hissGain.gain.setTargetAtTime((kind === 'crown' ? 0.006 : 0.012) * (0.4 + r + l), t, 0.1)
  }

  /** Tyres on gravel or earth: `amount` 0..1 of the wheels on it, `speed` metres a second. */
  setTyres (amount: number, speed: number) {
    if (!this.ctx) { return }
    const ctx = this.ctx
    const t = this.now()
    const on = Math.min(1, amount * Math.min(1, speed / 4))
    if (on > 0.01 && !this.crunch) {
      const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.7
      const gain = ctx.createGain(); gain.gain.value = 0
      src.connect(f).connect(gain).connect(this.sfx)
      src.start(t)
      this.crunch = { src, f, gain }
    }
    if (!this.crunch) { return }
    if (on <= 0.01) {
      const c = this.crunch; this.crunch = null
      c.gain.gain.cancelScheduledValues(t); c.gain.gain.setTargetAtTime(0, t, 0.06); c.src.stop(t + 0.6)
      return
    }
    this.crunch.gain.gain.setTargetAtTime(0.025 * on, t, 0.08)
    // Grains: a stone flicked or crushed now and then, more of them the faster.
    if (t > this.nextGrain) {
      const f0 = 1200 + Math.random() * 2800
      this.noiseVoice(t + Math.random() * 0.03, 0.02 + Math.random() * 0.02, { type: 'bandpass', f: f0, f1: f0 * 0.8, q: 3, gain: 0.035 * on, env: this.curve('hit', 0.1, 3) })
      this.nextGrain = t + 0.03 + 0.12 * (1 - on) * Math.random()
    }
  }

  /** A car door shut (or opened: the latch's click, softer): a padded steel box closing on its seal. */
  carDoor (shut: boolean, kind: 'crown' | 'kei') {
    if (!this.ctx) { return }
    const t = this.now()
    if (!shut) {
      this.strike(t, [[2400, 14, 0.4], [3900, 12, 0.2]], 0.05, { tone: 5000 })
      return
    }
    // The Crown's door is heavy and dull; the kei's thin and tinny.
    const low = kind === 'crown' ? 95 : 150
    this.strike(t, [[low, 4, 1], [low * 2.7, 5, 0.4], [kind === 'crown' ? 610 : 980, 9, 0.25]], kind === 'crown' ? 0.32 : 0.26, { tone: kind === 'crown' ? 900 : 2200, thud: 160 })
    this.strike(t + 0.012, [[2600, 14, 0.3]], 0.04, { tone: 5000 })
  }

  /** The indicator's relay: a dry tick, the off-beat a little lower. */
  indicator (on: boolean) {
    if (!this.ctx) { return }
    const t = this.now()
    this.strike(t, [[on ? 3100 : 2600, 16, 0.5], [on ? 5200 : 4300, 14, 0.2]], 0.035, { tone: 6000 })
  }

  /** Bumping into something slowly: a dull knock through the body. */
  bump (amount: number) {
    if (!this.ctx) { return }
    const t = this.now()
    const a = Math.max(0, Math.min(1, amount))
    if (this.voice('bump', t, 0.3, 1) < 0) { return }
    this.strike(t, [[70, 3, 1], [190, 4, 0.5], [520, 7, 0.2]], 0.15 + 0.35 * a, { tone: 700, thud: 120 })
  }
}

/** One place's sound, for `BonsaiAudio.renderPlace`. */
export interface Place {
  season: string
  hour: number
  /** Rain, snow and wind, 0..1, as the weather would have them. */
  rain?: number
  snow?: number
  wind?: number
  /** How far inside the listener is: 0 out in it, 1 in a room with the screens shut. */
  inside?: number
  /** How near the stove and the clock are, 0..1. */
  fire?: number
  clock?: number
  /** How near the pond's trickle is, 0..1. */
  trickle?: number
  /** Fish rising, about this many a minute. */
  fish?: number
  events?: PlaceEvent[]
}

/** `[seconds, effect, ...arguments]`: a screen or door sliding, the gate, the wind bell, a fish, snow sliding off a branch (`clump`, where and how much), the deer scarer's knock (`thock`), a bird or an insect (its argument is where, -1 left to 1 right). */
export type PlaceEvent = [number, 'snip' | 'screen' | 'door' | 'gate' | 'chime' | 'plop' | 'clump' | 'thock' | 'uguisu' | 'suzume' | 'karasu' | 'tobi' | 'mushi' | 'fukuro' | 'higurashi' | 'semi', ...unknown[]]

function lerpN (a: number, b: number, k: number) { return a + (b - a) * Math.max(0, Math.min(1, k)) }
