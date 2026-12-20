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

import {
  NearestMipmapNearestFilter, NearestMipmapLinearFilter, LinearMipmapNearestFilter, LinearMipmapLinearFilter,
  RedFormat, RedIntegerFormat, RGFormat, RGIntegerFormat, AlphaFormat, DepthFormat, DepthStencilFormat,
  UnsignedByteType, ByteType, ShortType, UnsignedShortType, HalfFloatType, UnsignedShort4444Type, UnsignedShort5551Type, Vector2,
  type WebGLRenderer, type Scene, type Texture, type WebGLRenderTarget, type RenderTarget, type Material, type Object3D, type Light, type LightShadow
} from 'three'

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
   * Texture memory, estimated (`textureBytes`), at every viewpoint: an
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
  textureMB: number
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
  private bytes = 0
  private bytesAt = -1e9
  private drawn = new Vector2()

  constructor (
    private renderer: WebGLRenderer,
    private scene: Scene,
    /** What the game knows that three does not: the shadow interval, and render targets no material holds. */
    private extra: () => { shadowEvery: number, targets: Array<WebGLRenderTarget | null> }
  ) {
    this.gl = renderer.getContext() as WebGL2RenderingContext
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
      textureMB: this.textureMB(),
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

  /** The texture estimate, walked at most every two seconds. */
  private textureMB () {
    const now = performance.now()
    if (now - this.bytesAt > 2000) { this.bytes = this.textureBytes(); this.bytesAt = now }
    return this.bytes / (1024 * 1024)
  }

  /**
   * An estimate of the texture memory on the card, in bytes: every texture a
   * material in the scene holds (in its properties or its uniforms), the
   * scene's background and environment, the shadow maps, and the render
   * targets the game names; each counted once, width × height × bytes a
   * pixel, × 4/3 where it has mipmaps, × 6 for a cube, × samples where
   * multisampled, with a depth buffer where it has one.
   *
   * What it cannot see: the canvas's own drawing buffer and its multisampled
   * copy (antialias); three's internal target for transmissive materials
   * (the size of the canvas, half float, mipmapped) and the PMREM
   * generator's working targets; textures still on the card that nothing in
   * the scene holds any more; whatever the driver pads or aligns. And it
   * counts a texture on a hidden object as if it had been uploaded, which it
   * is only once that object has been drawn.
   */
  textureBytes (): number {
    const seen = new Set<Texture>()
    let bytes = 0
    const add = (t: unknown) => {
      const tex = t as Texture | null
      if (!tex || !tex.isTexture || seen.has(tex)) { return }
      seen.add(tex)
      bytes += textureSize(tex)
    }
    const target = (rt: RenderTarget | null | undefined) => {
      if (!rt) { return }
      const samples = Math.max(1, rt.samples)
      for (const t of rt.textures) {
        if (!seen.has(t)) { add(t); if (rt.samples > 0) { bytes += rt.width * rt.height * bytesPerPixel(t) * samples } }
      }
      if (rt.depthTexture) { add(rt.depthTexture) } else if (rt.depthBuffer) { bytes += rt.width * rt.height * 4 * samples }
    }
    const material = (m: Material) => {
      for (const v of Object.values(m)) { add(v) }
      const u = (m as Material & { uniforms?: Record<string, { value: unknown }> }).uniforms
      if (u) { for (const x of Object.values(u)) { add(x?.value) } }
    }
    this.scene.traverse((o: Object3D) => {
      const m = (o as Object3D & { material?: Material | Material[] }).material
      if (m) { for (const x of Array.isArray(m) ? m : [m]) { material(x) } }
      const light = o as Light & { shadow?: LightShadow }
      if (light.isLight && light.shadow) { target(light.shadow.map) }
    })
    add(this.scene.background)
    add(this.scene.environment)
    for (const rt of this.extra().targets) { target(rt) }
    return bytes
  }
}

const MIPMAPPED = new Set<number>([NearestMipmapNearestFilter, NearestMipmapLinearFilter, LinearMipmapNearestFilter, LinearMipmapLinearFilter])

function bytesPerPixel (t: Texture) {
  const type = t.type as number
  if (type === UnsignedShort4444Type || type === UnsignedShort5551Type) { return 2 }
  const format = t.format as number
  if (format === DepthStencilFormat) { return 4 }
  const channels = format === RedFormat || format === RedIntegerFormat || format === AlphaFormat || format === DepthFormat ? 1
    : format === RGFormat || format === RGIntegerFormat ? 2 : 4
  const per = type === UnsignedByteType || type === ByteType ? 1
    : type === ShortType || type === UnsignedShortType || type === HalfFloatType ? 2 : 4
  return channels * per
}

function textureSize (t: Texture) {
  const mips = (t as Texture & { mipmaps?: Array<{ data?: ArrayBufferView }> }).mipmaps
  // Compressed: the sizes are in the data.
  if ((t as Texture & { isCompressedTexture?: boolean }).isCompressedTexture && mips?.length) {
    return mips.reduce((a, m) => a + (m.data?.byteLength ?? 0), 0)
  }
  const cube = (t as Texture & { isCubeTexture?: boolean }).isCubeTexture
  const img = (cube && Array.isArray(t.image) ? t.image[0] : t.image) as { width?: number, height?: number, depth?: number } | undefined
  const w = img?.width ?? 0; const h = img?.height ?? 0
  const layers = cube ? 6 : Math.max(1, img?.depth ?? 1)
  const mipped = t.generateMipmaps && MIPMAPPED.has(t.minFilter as number) ? 4 / 3 : 1
  return w * h * layers * bytesPerPixel(t) * mipped
}
