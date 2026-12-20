// The measure: how long frames take and how much each one draws, for the
// debug counter (`?fps`, F2) and for `scripts/measure.mjs` (docs/MEASURE.md).
//
// Off, it costs nothing but the call: `begin` and `end` return at once. On
// (the counter shown, or a measurement running), every frame is recorded
// into fixed rings, with no allocation per frame: the interval from the last
// frame (rAF to rAF), the processor time spent in it, the GPU time where the
// browser offers timer queries, and what was drawn. three resets
// `renderer.info` at the start of every `render()`, so the thumbnails, the
// room's reflections and a film pass would each wipe what came before; while
// this is on the reset is ours, once a frame, and the counts cover everything
// drawn between `begin` and `end`, shadow passes included.
//
// Counts (calls, triangles, points, lines) are reported as the worst frame
// in the window, not the median: some passes are drawn only every so many
// frames (the pond's mirror every second frame, shadows at the shadow
// interval), so neighbouring frames differ and a median or a single frame
// flickers between runs. The worst frame is what a frame can cost, and it is
// the same every run. The medians are kept beside them.

import { Vector2, type WebGLRenderer, type Scene, type WebGLRenderTarget } from 'three'

/**
 * What the simulator may cost (docs/MEASURE.md, the budget). Each limit is
 * read by a measure: `scripts/measure.mjs` for a frame, `scripts/measure-load.mjs`
 * for the page standing up. The reasoning is beside each; do not loosen one
 * to make a build pass.
 */
export const BUDGET = {
  /** Draw calls and triangles in the worst frame anywhere: counts are the same on every machine. */
  calls: 350,
  triangles: 1_500_000,
  /** A frame that holds 60 a second (room for a 60 Hz display's jitter; a missed frame shows as 33 ms): means something only on the laptop, with `?fps`. */
  frameMs: 18,
  /**
   * Texture memory (`GLMemory`: every texture and renderbuffer the page has
   * allocated on the card and not deleted), at every viewpoint: an
   * integrated GPU shares the machine's memory and a browser tab gets a
   * fraction of it; a phone gets less. 128 MB leaves the canvas, its
   * multisampled copy and the driver's own room beside it on a 4 to 8 GB laptop.
   */
  textureMB: 128,
  /**
   * The card's time for a frame at device scale 2 (a retina laptop's
   * screen), on the desktop's RTX 4090. A ROUGH PROXY: a laptop's integrated
   * GPU is taken as about 25 times slower than the 4090, so the 16.7 ms of a
   * 60 Hz frame there is about 0.65 ms here. The laptop with `?fps` is the real judge.
   */
  gpuMsRatio2: 0.65,
  /**
   * The page standing up, judged at the measure-load pass with the processor
   * slowed four times (the laptop's stand-in): the opening view drawn within
   * 5 s of navigation (a visitor waits that long for a picture, not ten);
   * no task on the main thread over 400 ms once the picture is up (longer
   * is a freeze the visitor feels as a stutter while looking); and
   * everything built (`debug.settled()`) within 25 s.
   */
  firstFrameMs: 5000,
  longTaskAfterFirstMs: 400,
  settledMs: 25_000
}
/** What the counter (`?fps`) marks: a frame's own limits. */
export type Budget = Pick<typeof BUDGET, 'calls' | 'triangles' | 'frameMs'>

/** Frames kept: about six seconds at 2500 frames a second, uncapped. */
const RING = 16384
/** Timer queries in flight: the card answers a few frames late. */
const QUERIES = 8

export interface PerfSnapshot {
  fps: number
  frameMs: { median: number, p99: number, max: number }
  cpuMs: { median: number, p99: number }
  /** Null where the browser gives no timer queries. */
  gpuMs: number | null
  /** The worst frame's draw calls and triangles in the window (see the top of this file). */
  calls: number
  triangles: number
  /** The median frame's, for comparison: it moves with passes drawn only every few frames. */
  callsMedian: number
  trianglesMedian: number
  points: number
  lines: number
  geometries: number
  textures: number
  programs: number
  /** Images on the card, MB: textures and renderbuffers as allocated (`GLMemory`); the canvas's own buffers are not in it. */
  textureMB: number
  /** The same, split: textures (with their mipmaps), renderbuffers (multisampled colour and depth), and how many of each. */
  memory: { textureMB: number, renderbufferMB: number, textures: number, renderbuffers: number }
  pixelRatio: number
  shadowEvery: number
  size: [number, number]
}

interface TimerExt { TIME_ELAPSED_EXT: number, GPU_DISJOINT_EXT: number }

export class Perf {
  readonly budget = BUDGET
  private shown = false
  private measuring = false
  private active = false
  private interval = new Float32Array(0)
  private cpu = new Float32Array(0)
  private calls = new Float32Array(0)
  private tris = new Float32Array(0)
  private points = new Float32Array(0)
  private lines = new Float32Array(0)
  private gpu = new Float32Array(0)
  private scratch = new Float32Array(0)
  /** Frames recorded since the reset (the rings hold the last RING of them), and GPU times received. */
  private n = 0
  private gpuN = 0
  private last = 0
  private t0 = 0
  private gl: WebGL2RenderingContext
  private ext: TimerExt | null = null
  private free: WebGLQuery[] = []
  private pending: WebGLQuery[] = []
  private running: WebGLQuery | null = null
  private drawn = new Vector2()
  /** What is on the card, as allocated (see `GLMemory`). */
  readonly memory: GLMemory

  constructor (
    private renderer: WebGLRenderer,
    private scene: Scene,
    /** What the game knows that three does not: the shadow interval, and render targets no material holds. */
    private extra: () => { shadowEvery: number, targets: Array<WebGLRenderTarget | null> }
  ) {
    this.gl = renderer.getContext() as WebGL2RenderingContext
    // Normally already watching from the renderer's birth (`watchMemory` in game.ts); late, it sees only what comes after.
    this.memory = watchMemory(renderer)
  }

  /** The counter on screen. */
  show (on: boolean) { this.shown = on; this.wake() }
  /** A measurement from outside: on until the page goes. */
  measure () { this.measuring = true; this.wake() }

  private wake () {
    const on = this.shown || this.measuring
    if (on === this.active) { return }
    this.active = on
    this.renderer.info.autoReset = !on
    if (on && !this.interval.length) {
      for (const k of ['interval', 'cpu', 'calls', 'tris', 'points', 'lines', 'gpu', 'scratch'] as const) { this[k] = new Float32Array(RING) }
      this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null
    }
    if (!on) { this.dropQueries() }
    this.reset()
  }

  /** Whether frames are being timed here (the card's timer is then this file's, not the adaptive quality's). */
  get on () { return this.active }
  /** The card's time for the newest frame it has answered for, ms; null where it does not time. */
  lastGpu (): number | null { return this.ext && this.gpuN > 0 ? this.gpu[(this.gpuN - 1) % RING] as number : null }

  /** Forget what has been recorded. */
  reset () { this.n = 0; this.gpuN = 0; this.last = 0 }

  /** At the start of a frame, with the frame's rAF time. */
  begin (now: number) {
    if (!this.active) { return }
    if (this.last) { this.interval[this.n % RING] = now - this.last } else { this.interval[this.n % RING] = -1 }
    this.last = now
    this.renderer.info.reset()
    if (this.ext) { this.readQueries(); this.startQuery() }
    this.t0 = performance.now()
  }

  /** At the end of a frame, after everything has been drawn. */
  end () {
    if (!this.active) { return }
    const i = this.n % RING
    this.cpu[i] = performance.now() - this.t0
    if (this.running && this.ext) { this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.pending.push(this.running); this.running = null }
    const r = this.renderer.info.render
    this.calls[i] = r.calls; this.tris[i] = r.triangles; this.points[i] = r.points; this.lines[i] = r.lines
    this.n++
  }

  private startQuery () {
    const q = this.free.pop() ?? (this.pending.length + 1 < QUERIES ? this.gl.createQuery() : null)
    if (!q || !this.ext) { return }
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q)
    this.running = q
  }

  private readQueries () {
    const gl = this.gl
    const ext = this.ext as TimerExt
    // A disjoint (the card's clock jumped) spoils every answer in flight.
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) { this.free.push(...this.pending); this.pending.length = 0; return }
    while (this.pending.length) {
      const q = this.pending[0] as WebGLQuery
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { break }
      this.gpu[this.gpuN % RING] = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6
      this.gpuN++
      this.free.push(this.pending.shift() as WebGLQuery)
    }
  }

  private dropQueries () {
    if (this.running && this.ext) { this.gl.endQuery(this.ext.TIME_ELAPSED_EXT) }
    for (const q of [...this.free, ...this.pending, ...(this.running ? [this.running] : [])]) { this.gl.deleteQuery(q) }
    this.free = []; this.pending = []; this.running = null
  }

  /**
   * What the recorded frames say: all of them since the reset (up to the
   * ring's length), or only those of the last `seconds`.
   */
  snapshot (seconds = Infinity): PerfSnapshot {
    const total = Math.min(this.n, RING)
    // The newest frames back to the window's start.
    let count = 0; let ms = 0
    while (count < total) {
      const v = this.interval[(this.n - 1 - count + RING) % RING] as number
      if (ms > seconds * 1000) { break }
      if (v >= 0) { ms += v }
      count++
    }
    const frames = this.stats(this.interval, this.n, count, true)
    const cpu = this.stats(this.cpu, this.n, count)
    const gpuCount = Math.min(this.gpuN, RING, count)
    const x = this.extra()
    const size = this.renderer.getDrawingBufferSize(this.drawn)
    const info = this.renderer.info
    return {
      fps: ms > 0 ? (frames.n / ms) * 1000 : 0,
      frameMs: { median: frames.median, p99: frames.p99, max: frames.max },
      cpuMs: { median: cpu.median, p99: cpu.p99 },
      gpuMs: this.ext && gpuCount > 0 ? this.stats(this.gpu, this.gpuN, gpuCount).median : null,
      calls: this.stats(this.calls, this.n, count).max,
      triangles: this.stats(this.tris, this.n, count).max,
      callsMedian: this.stats(this.calls, this.n, count).median,
      trianglesMedian: this.stats(this.tris, this.n, count).median,
      points: this.stats(this.points, this.n, count).max,
      lines: this.stats(this.lines, this.n, count).max,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length ?? 0,
      textureMB: this.memory.bytes() / MB,
      memory: { textureMB: this.memory.textureBytes / MB, renderbufferMB: this.memory.renderbufferBytes / MB, textures: this.memory.textures.size, renderbuffers: this.memory.renderbuffers.size },
      pixelRatio: this.renderer.getPixelRatio(),
      shadowEvery: x.shadowEvery,
      size: [size.x, size.y]
    }
  }

  /** Median, worst 1 % and worst of the newest `count` values of a ring; `skip` leaves out the -1 of a frame with no interval. */
  private stats (ring: Float32Array, written: number, count: number, skip = false) {
    let k = 0
    for (let j = 0; j < count; j++) {
      const v = ring[(written - 1 - j + RING) % RING] as number
      if (!skip || v >= 0) { this.scratch[k++] = v }
    }
    if (!k) { return { n: 0, median: 0, p99: 0, max: 0 } }
    const s = this.scratch.subarray(0, k).sort()
    return { n: k, median: s[k >> 1] as number, p99: s[Math.min(k - 1, Math.floor(k * 0.99))] as number, max: s[k - 1] as number }
  }


  /**
   * The images on the card, in bytes: every texture and renderbuffer the
   * page has allocated through this renderer's context and not deleted
   * (`GLMemory`). Kept for callers of the old estimate.
   */
  textureBytes (): number { return this.memory.bytes() }
}

const MB = 1024 * 1024

/** One allocation on the card, as it was asked for. */
export interface GLImage {
  /** The internal format's name, or its number where it is not in `FORMATS`. */
  format: string
  w: number
  h: number
  /** Cube faces (6), array layers or depth, else 1. */
  layers: number
  /** Mip levels allocated (textures), or samples (renderbuffers; 0 is none). */
  levels: number
  bytes: number
}

/** Bytes a texel by internal format. Three-channel formats are counted as four: cards store them padded. */
const FORMATS: Record<number, [string, number]> = {
  0x8229: ['R8', 1], 0x822B: ['RG8', 2], 0x8051: ['RGB8', 4], 0x8058: ['RGBA8', 4], 0x8C41: ['SRGB8', 4], 0x8C43: ['SRGB8_ALPHA8', 4],
  0x822D: ['R16F', 2], 0x822F: ['RG16F', 4], 0x881B: ['RGB16F', 8], 0x881A: ['RGBA16F', 8],
  0x822E: ['R32F', 4], 0x8230: ['RG32F', 8], 0x8815: ['RGB32F', 16], 0x8814: ['RGBA32F', 16],
  0x8C3A: ['R11F_G11F_B10F', 4], 0x8C3D: ['RGB9_E5', 4], 0x8059: ['RGB10_A2', 4], 0x8D62: ['RGB565', 2], 0x8056: ['RGBA4', 2], 0x8057: ['RGB5_A1', 2],
  0x8232: ['R8UI', 1], 0x8231: ['R8I', 1], 0x8234: ['R16UI', 2], 0x8236: ['R32UI', 4], 0x8238: ['RG8UI', 2], 0x823C: ['RG32UI', 8], 0x8D7C: ['RGBA8UI', 4], 0x8D70: ['RGBA32UI', 16],
  0x81A5: ['D16', 2], 0x81A6: ['D24', 4], 0x8CAC: ['D32F', 4], 0x88F0: ['D24S8', 4], 0x8CAD: ['D32FS8', 8], 0x8D48: ['S8', 1],
  // Unsized (texImage2D in the WebGL 1 manner): bytes by the type, below.
  0x1908: ['RGBA', 4], 0x1907: ['RGB', 4], 0x1909: ['LUMINANCE', 1], 0x190A: ['LUMINANCE_ALPHA', 2], 0x1906: ['ALPHA', 1], 0x1902: ['DEPTH', 4]
}
/** Per channel, by type, for the unsized formats. */
const TYPE_BYTES: Record<number, number> = { 0x1401: 1, 0x1400: 1, 0x1403: 2, 0x1402: 2, 0x140B: 2, 0x8D61: 2, 0x1405: 4, 0x1404: 4, 0x1406: 4 }
const UNSIZED_CHANNELS: Record<number, number> = { 0x1908: 4, 0x1907: 4, 0x1909: 1, 0x190A: 2, 0x1906: 1, 0x1902: 1 }

function texelBytes (internal: number, type?: number) {
  const ch = UNSIZED_CHANNELS[internal]
  if (ch !== undefined && type !== undefined) { return ch === 3 ? 4 : ch * (TYPE_BYTES[type] ?? 1) }
  return FORMATS[internal]?.[1] ?? 4
}
const formatName = (internal: number) => FORMATS[internal]?.[0] ?? `0x${internal.toString(16)}`

/**
 * What the page holds on the graphics card in images, from the allocations
 * themselves: the context's `texStorage*`, `texImage*` and
 * `renderbufferStorage*` calls are watched (and the deletes), and each
 * texture or renderbuffer is counted at the size, format, mip levels, faces
 * and samples it was given. So it sees what three's own estimate cannot (a
 * render target's multisampled buffers, the PMREM generator's working cubes,
 * a texture kept only in a closure) and does not count a texture never
 * uploaded. Only the allocating calls are wrapped, never a per-frame one,
 * so it costs nothing while the counter is off; it must be installed when
 * the renderer is made to see everything (`watchMemory`).
 *
 * What it still cannot see: the canvas's own drawing buffer (outside the
 * budget, docs/MEASURE.md), whatever the driver pads, aligns or keeps
 * beside an image, and other contexts (the card view's renderer, lookView.ts).
 */
export class GLMemory {
  readonly textures = new Map<WebGLTexture, GLImage>()
  readonly renderbuffers = new Map<WebGLRenderbuffer, GLImage>()
  textureBytes = 0
  renderbufferBytes = 0
  /** Texture levels allocated one at a time (`texImage2D`): face and level to bytes. */
  private levels = new Map<WebGLTexture, Map<number, number>>()

  constructor (gl: WebGL2RenderingContext) {
    const bound = (target: number): WebGLTexture | null => {
      const q = target === gl.TEXTURE_2D ? gl.TEXTURE_BINDING_2D
        : target === gl.TEXTURE_3D ? gl.TEXTURE_BINDING_3D
          : target === gl.TEXTURE_2D_ARRAY ? gl.TEXTURE_BINDING_2D_ARRAY : gl.TEXTURE_BINDING_CUBE_MAP
      return gl.getParameter(q) as WebGLTexture | null
    }
    const setTex = (t: WebGLTexture, img: GLImage) => {
      this.textureBytes += img.bytes - (this.textures.get(t)?.bytes ?? 0)
      this.textures.set(t, img)
    }
    const wrap = <K extends keyof WebGL2RenderingContext>(name: K, before: (...a: any[]) => void) => { // eslint-disable-line @typescript-eslint/no-explicit-any
      const f = gl[name] as unknown as (...a: unknown[]) => unknown
      ;(gl as unknown as Record<string, unknown>)[name] = function (this: unknown, ...a: unknown[]) { before(...a); return f.apply(gl, a) }
    }
    wrap('texStorage2D', (target: number, levels: number, internal: number, w: number, h: number) => {
      const t = bound(target); if (!t) { return }
      // GL truncates a fractional count (three passes log2 + 1 for a size not a power of two).
      levels = Math.floor(levels)
      let px = 0
      for (let l = 0; l < levels; l++) { px += Math.max(1, w >> l) * Math.max(1, h >> l) }
      const layers = target === gl.TEXTURE_CUBE_MAP ? 6 : 1
      this.levels.delete(t)
      setTex(t, { format: formatName(internal), w, h, layers, levels, bytes: px * layers * texelBytes(internal) })
    })
    wrap('texStorage3D', (target: number, levels: number, internal: number, w: number, h: number, d: number) => {
      const t = bound(target); if (!t) { return }
      levels = Math.floor(levels)
      let px = 0
      for (let l = 0; l < levels; l++) { px += Math.max(1, w >> l) * Math.max(1, h >> l) * (target === gl.TEXTURE_3D ? Math.max(1, d >> l) : d) }
      this.levels.delete(t)
      setTex(t, { format: formatName(internal), w, h, layers: d, levels, bytes: px * texelBytes(internal) })
    })
    const level = (target: number, lv: number, internal: number, w: number, h: number, d: number, type?: number) => {
      const face = target >= 0x8515 && target <= 0x851A ? target - 0x8515 : 0
      const t = bound(face || target === 0x8515 ? gl.TEXTURE_CUBE_MAP : target); if (!t) { return }
      // Storage already given (texStorage): texImage would be an error; nothing is allocated.
      const have = this.textures.get(t)
      if (have && !this.levels.has(t)) { return }
      const m = this.levels.get(t) ?? new Map<number, number>()
      this.levels.set(t, m)
      m.set(face * 64 + lv, w * h * d * texelBytes(internal, type))
      let bytes = 0; let levels = 0
      for (const [k, b] of m) { bytes += b; levels = Math.max(levels, (k % 64) + 1) }
      const base = lv === 0 ? { w, h } : { w: have?.w ?? w << lv, h: have?.h ?? h << lv }
      setTex(t, { format: formatName(internal), w: base.w, h: base.h, layers: face || target === 0x8515 ? 6 : d, levels, bytes })
    }
    const size = (src: unknown): [number, number] => {
      const s = src as { videoWidth?: number, videoHeight?: number, displayWidth?: number, displayHeight?: number, width?: number, height?: number } | null
      return [s?.videoWidth || s?.displayWidth || s?.width || 0, s?.videoHeight || s?.displayHeight || s?.height || 0]
    }
    wrap('texImage2D', (...a: unknown[]) => {
      const [target, lv, internal] = a as [number, number, number]
      if (a.length >= 8) { level(target, lv, internal, a[3] as number, a[4] as number, 1, a[7] as number) } else { const [w, h] = size(a[5]); level(target, lv, internal, w, h, 1, a[4] as number) }
    })
    wrap('texImage3D', (...a: unknown[]) => {
      const [target, lv, internal, w, h, d] = a as [number, number, number, number, number, number]
      level(target, lv, internal, w, h, d, a[8] as number)
    })
    wrap('compressedTexImage2D', (...a: unknown[]) => {
      const [target, lv, internal, w, h] = a as [number, number, number, number, number]
      const data = a[6] as ArrayBufferView | number | undefined
      const face = target >= 0x8515 && target <= 0x851A ? target - 0x8515 : 0
      const t = bound(face || target === 0x8515 ? gl.TEXTURE_CUBE_MAP : target); if (!t) { return }
      const m = this.levels.get(t) ?? new Map<number, number>()
      this.levels.set(t, m)
      m.set(face * 64 + lv, typeof data === 'object' && data ? data.byteLength : w * h)
      let bytes = 0; for (const b of m.values()) { bytes += b }
      setTex(t, { format: formatName(internal), w, h, layers: face ? 6 : 1, levels: m.size, bytes })
    })
    // A texture given its levels one at a time and then its mipmaps made on the card (a render target's): the whole chain.
    wrap('generateMipmap', (target: number) => {
      const t = bound(target); const m = t && this.levels.get(t); const have = t && this.textures.get(t)
      if (!t || !m || !have) { return }
      const top = Math.floor(Math.log2(Math.max(have.w, have.h, 1)))
      for (const [k, b0] of [...m]) {
        if (k % 64 !== 0) { continue }
        for (let l = 1; l <= top; l++) { m.set(k + l, b0 * Math.max(1, have.w >> l) * Math.max(1, have.h >> l) / Math.max(1, have.w * have.h)) }
      }
      let bytes = 0; for (const b of m.values()) { bytes += b }
      setTex(t, { ...have, levels: top + 1, bytes })
    })
    wrap('deleteTexture', (t: WebGLTexture | null) => {
      if (!t) { return }
      const had = this.textures.get(t)
      if (had) { this.textureBytes -= had.bytes; this.textures.delete(t) }
      this.levels.delete(t)
    })
    const setRb = (internal: number, w: number, h: number, samples: number) => {
      const rb = gl.getParameter(gl.RENDERBUFFER_BINDING) as WebGLRenderbuffer | null
      if (!rb) { return }
      const img = { format: formatName(internal), w, h, layers: 1, levels: samples, bytes: w * h * texelBytes(internal) * Math.max(1, samples) }
      this.renderbufferBytes += img.bytes - (this.renderbuffers.get(rb)?.bytes ?? 0)
      this.renderbuffers.set(rb, img)
    }
    wrap('renderbufferStorage', (_t: number, internal: number, w: number, h: number) => { setRb(internal, w, h, 0) })
    wrap('renderbufferStorageMultisample', (_t: number, samples: number, internal: number, w: number, h: number) => { setRb(internal, w, h, samples) })
    wrap('deleteRenderbuffer', (rb: WebGLRenderbuffer | null) => {
      const had = rb && this.renderbuffers.get(rb)
      if (had && rb) { this.renderbufferBytes -= had.bytes; this.renderbuffers.delete(rb) }
    })
  }

  /** Everything, in bytes. */
  bytes () { return this.textureBytes + this.renderbufferBytes }

  /** The allocations, largest first, for a closer look (the debug hook, scripts). */
  list (): Array<GLImage & { kind: 'texture' | 'renderbuffer' }> {
    return [
      ...[...this.textures.values()].map(x => ({ ...x, kind: 'texture' as const })),
      ...[...this.renderbuffers.values()].map(x => ({ ...x, kind: 'renderbuffer' as const }))
    ].sort((a, b) => b.bytes - a.bytes)
  }
}

const watched = new WeakMap<WebGL2RenderingContext, GLMemory>()

/**
 * Watch what a renderer's context allocates on the card (`GLMemory`). Call
 * it as soon as the renderer is made, before anything is uploaded; calling
 * it again returns the same watch.
 */
export function watchMemory (renderer: WebGLRenderer): GLMemory {
  const gl = renderer.getContext() as WebGL2RenderingContext
  let m = watched.get(gl)
  if (!m) { m = new GLMemory(gl); watched.set(gl, m) }
  return m
}
