// How much of the picture this machine can afford: a pixel budget, a ladder
// of quality levels, and a small controller that walks it.
//
// The canvas is capped by its total pixels, not by its ratio: a 1440×900
// window on a retina screen draws about 2.35 million pixels (the default,
// "balanced") rather than 5.2 million, a phone is not penalised, and a 4K
// monitor is not drawn at 8 million. The interface stays at native
// sharpness; only the canvas is scaled. "Native" draws every device pixel,
// "light" about 1.3 million.
//
// Below the budget, the levels give up, in order of least seen per
// millisecond saved (measured at 2880×1800 on the desktop: the numbers are
// in the commit that added this file). Level 0 is the picture as it was
// designed and is what the measure and films use.
//
// The controller is a state machine with hysteresis. It starts where what
// can be known at once puts it (the graphics card's name where the browser
// gives it, the processor count and memory, a phone's touch and small
// screen), and corrects from the first frames the card times. Then it steps
// down quickly when frames are late (two in ten over a second, not while
// the game is still loading), and back up slowly: only after a long calm,
// with the card's time well inside the frame where the browser times it,
// or as a trial where it does not. A trial that fails puts the level above
// out of reach for twice as long each time, and where the card is not timed
// a level that failed twice is not tried again, so it never see-saws: at
// worst two short dips, a minute apart.
//
// Nothing here imports three or Vue: it is arithmetic, tested on its own.

export type PixelChoice = 'light' | 'balanced' | 'native'

/** Total pixels drawn at each choice. */
export const PIXEL_BUDGET: Record<PixelChoice, number> = { light: 1.3e6, balanced: 2.35e6, native: Infinity }

/** What a level keeps. */
export interface Level {
  /** Short name for the counter and the reports. */
  name: string
  /** The pixel ratio as a share of what the budget allows. */
  scale: number
  /** Contact shade: 2 both scales, 1 only the near one, 0 none. */
  ao: 0 | 1 | 2
  /** Multisampling allowed (post.ts picks the count by pixel size); off is none. */
  msaa: boolean
  /** The sun's shadow map is redrawn every this many frames. */
  shadowEvery: number
  /** The sun's shadow map, texels a side: 4096 holds 32 MB on the card, 2048 eight (room.ts). */
  shadow: number
  /** The shelf's surfaces: 0 whole, 1 from their second mipmap down, a quarter of the memory and softer only a hand's breadth away (surfaces.ts). */
  surfaces: 0 | 1
  /** The pond's mirror: its size as a share of the picture's, and how often it is drawn; 0 leaves only the environment map. */
  mirror: number
  mirrorEvery: number
  /** Share of falling snow and rain drawn. */
  precip: number
}

export const LEVELS: readonly Level[] = [
  { name: 'full', scale: 1, ao: 2, msaa: true, shadowEvery: 1, shadow: 4096, surfaces: 0, mirror: 0.5, mirrorEvery: 2, precip: 1 },
  { name: 'trim', scale: 1, ao: 2, msaa: false, shadowEvery: 2, shadow: 4096, surfaces: 0, mirror: 0.4, mirrorEvery: 3, precip: 1 },
  { name: 'near-shade', scale: 0.85, ao: 1, msaa: false, shadowEvery: 2, shadow: 2048, surfaces: 1, mirror: 0.35, mirrorEvery: 3, precip: 0.75 },
  { name: 'smaller', scale: 0.72, ao: 1, msaa: false, shadowEvery: 3, shadow: 2048, surfaces: 1, mirror: 0.3, mirrorEvery: 4, precip: 0.6 },
  { name: 'no-shade', scale: 0.62, ao: 0, msaa: false, shadowEvery: 3, shadow: 2048, surfaces: 1, mirror: 0.25, mirrorEvery: 4, precip: 0.5 },
  { name: 'least', scale: 0.5, ao: 0, msaa: false, shadowEvery: 4, shadow: 2048, surfaces: 1, mirror: 0, mirrorEvery: 4, precip: 0.4 }
]

/**
 * The pond's mirror (pondWater.ts), as the level has it: its resolution as a
 * share of the picture's, and drawn every this many frames; `scale` 0 leaves
 * only the environment map in the water. Here rather than there because the
 * pond loads later, apart from the game.
 */
export const MIRROR = { scale: 0.5, every: 2 }

/** The pixel ratio never goes under this, whatever the level: below it the picture is mush. */
export const MIN_RATIO = 0.5

/**
 * The pixel ratio to draw at: the device's, unless that is over the budget
 * for this window, then scaled by the level.
 */
export function pixelRatioFor (cssW: number, cssH: number, dpr: number, choice: PixelChoice, scale = 1) {
  const area = Math.max(1, cssW * cssH)
  const top = Math.min(dpr, choice === 'native' ? 3 : 2.75, Math.sqrt(PIXEL_BUDGET[choice] / area))
  // Rounded down, so the budget is never passed.
  return Math.max(Math.min(MIN_RATIO, dpr), Math.floor(top * scale * 100) / 100)
}

/** What can be known about the machine before a frame is drawn. */
export interface Device {
  /** The unmasked renderer string, or '' where the browser keeps it. */
  renderer: string
  cores: number
  /** In GB; 0 where the browser does not say. */
  memory: number
  touch: boolean
  /** The screen's shorter side, CSS pixels. */
  screenMin: number
}

/** The class of graphics card a renderer string names, and the level to start at for it. */
export function startLevel (d: Device): { level: number, why: string } {
  const r = d.renderer.toLowerCase()
  const phone = d.touch && d.screenMin < 600
  let level: number
  let why: string
  if (/swiftshader|llvmpipe|software|microsoft basic/.test(r)) { level = LEVELS.length - 1; why = 'software renderer' } else if (/nvidia|geforce|quadro|rtx|radeon (rx|pro)|\brx ?\d{3,4}|arc a\d|apple m\d (pro|max|ultra)/.test(r)) { level = 0; why = 'discrete card' } else if (/apple m\d|apple gpu/.test(r)) { level = phone ? 3 : 1; why = phone ? 'phone' : 'apple silicon' } else if (/intel|uhd|iris|radeon\(tm\)|radeon graphics|vega \d+ graphics/.test(r)) { level = 2; why = 'integrated card' } else if (/adreno|mali|powervr|apple a\d/.test(r) || phone) { level = 3; why = 'phone' } else { level = 1; why = r ? 'unknown card' : 'card not named' }
  if ((d.cores && d.cores <= 4) || (d.memory && d.memory <= 4)) { level = Math.min(LEVELS.length - 1, level + 1); why += ', small machine' }
  return { level, why }
}

/** One frame, as the controller sees it. */
export interface Sample {
  /** rAF to rAF, ms. */
  frameMs: number
  /** The card's time for the frame, ms, where the browser times it. */
  gpuMs: number | null
  /** The processor's time in the frame, ms: a long one is not the card's fault. */
  cpuMs: number
  /** The game is still loading or generating: no judgement. */
  busy: boolean
}

/** A frame later than this missed a 60 Hz refresh. */
const LATE_MS = 20
/** Frames remembered for the late count (about a second). */
const WINDOW = 60
/** Down when this share of the window is late. */
const DOWN_SHARE = 0.2
/** At least this long at a level before stepping down again (ms), so a step has time to show. */
const DOWN_GAP = 1200
/** Up only after this long without a late burst (ms), the first time; doubled for each failed trial of that level. */
const UP_CALM = 12_000
const UP_CALM_MAX = 240_000
/** With the card timed: up only if the frame's card time is under this (ms) over the calm. */
const UP_GPU = 7
/** With the card timed: the card alone over this (ms) is reason to step down even without late frames counted. */
const DOWN_GPU = 15
/** A trial up that goes late within this long (ms) has failed. */
const TRIAL = 5000

export class QualityController {
  level: number
  /** Why it last changed, for the counter and the tests. */
  reason: string
  /** Changes so far: [time ms, level, reason]. */
  readonly history: Array<[number, number, string]> = []
  private late = new Uint8Array(WINDOW)
  private n = 0
  private gpu = new Float32Array(WINDOW)
  private gpuN = 0
  private changedAt = 0
  private calmSince = 0
  private trialFrom = -1
  private trialAt = 0
  private calmNeed = new Array<number>(LEVELS.length).fill(UP_CALM)
  /** Failed trials of each level: without the card's own time to go by, a level that failed twice is not tried again. */
  private failed = new Array<number>(LEVELS.length).fill(0)
  private startDone = false

  constructor (start: number, why: string, now = 0) {
    this.level = Math.max(0, Math.min(LEVELS.length - 1, start))
    this.reason = `start: ${why}`
    this.changedAt = now; this.calmSince = now
    this.history.push([now, this.level, this.reason])
  }

  get current (): Level { return LEVELS[this.level] as Level }

  /** Put the level somewhere by hand (the setting, the measure); the memory of trials is kept. */
  set (level: number, reason: string, now: number) {
    if (!this.go(level, reason, now)) { this.changedAt = now; this.calmSince = now; this.late.fill(0); this.n = 0 }
    this.trialFrom = -1
  }

  private go (level: number, reason: string, now: number) {
    level = Math.max(0, Math.min(LEVELS.length - 1, level))
    if (level === this.level) { return false }
    this.level = level
    this.reason = reason
    this.changedAt = now; this.calmSince = now
    this.late.fill(0); this.n = 0; this.gpuN = 0
    this.history.push([now, level, reason])
    if (this.history.length > 64) { this.history.shift() }
    return true
  }

  /** One frame; returns true when the level changed. */
  sample (s: Sample, now: number): boolean {
    if (s.frameMs <= 0 || s.frameMs > 250) { return false }
    if (s.gpuMs !== null && s.gpuMs > 0) { this.gpu[this.gpuN % WINDOW] = s.gpuMs; this.gpuN++ }
    // From the first second of frames the card has timed, straight to the level that fits, once: downward only.
    if (!this.startDone && this.gpuN >= 45) {
      this.startDone = true
      const g = this.gpuMedian()
      if (g > 12) {
        // Each level costs about four fifths of the one above; far enough down that the card has room.
        const steps = Math.ceil(Math.log(g / 10) / Math.log(1 / 0.8))
        if (this.go(this.level + steps, `first second: card ${g.toFixed(1)} ms`, now)) { return true }
      }
    }
    if (s.busy) { this.calmSince = now; return false }
    // A late frame the processor held up says nothing about the pixels, either way.
    if (s.frameMs > LATE_MS && s.cpuMs >= 12) { return false }
    const late = s.frameMs > LATE_MS ? 1 : 0
    this.late[this.n % WINDOW] = late; this.n++
    if (late) { this.calmSince = now }
    const seen = Math.min(this.n, WINDOW)
    let count = 0
    for (let i = 0; i < seen; i++) { count += this.late[i] as number }
    const timed = this.gpuN >= 20
    const g = timed ? this.gpuMedian() : 0
    // Down, quickly.
    if (now - this.changedAt > DOWN_GAP && seen >= 30 && (count / WINDOW >= DOWN_SHARE || (timed && g > DOWN_GPU))) {
      if (this.trialFrom >= 0 && now - this.trialAt < TRIAL && this.level === this.trialFrom - 1) {
        // The trial failed: back, and that level is out of reach for twice as long.
        const lv = this.trialFrom
        this.calmNeed[lv - 1] = Math.min(UP_CALM_MAX, (this.calmNeed[lv - 1] as number) * 2)
        this.failed[lv - 1] = (this.failed[lv - 1] as number) + 1
        this.trialFrom = -1
        return this.go(lv, `trial of ${LEVELS[lv - 1]?.name} failed: ${count} late of ${WINDOW}`, now)
      }
      if (this.level < LEVELS.length - 1) {
        return this.go(this.level + 1, timed && g > DOWN_GPU && count / WINDOW < DOWN_SHARE ? `card ${g.toFixed(1)} ms` : `${count} late of ${WINDOW}`, now)
      }
      return false
    }
    if (this.trialFrom >= 0 && now - this.trialAt >= TRIAL) { this.trialFrom = -1 }
    // Up, slowly.
    if (this.level > 0 && now - this.calmSince > (this.calmNeed[this.level - 1] as number) && now - this.changedAt > (this.calmNeed[this.level - 1] as number)) {
      if (timed ? g > UP_GPU : (this.failed[this.level - 1] as number) >= 2) { return false }
      const from = this.level
      this.trialFrom = from; this.trialAt = now
      return this.go(from - 1, timed ? `room: card ${g.toFixed(1)} ms` : 'calm: trying the level above', now)
    }
    return false
  }

  private gpuMedian () {
    const k = Math.min(this.gpuN, WINDOW)
    const a = Array.from(this.gpu.subarray(0, k)).sort((x, y) => x - y)
    return a[k >> 1] ?? 0
  }
}
