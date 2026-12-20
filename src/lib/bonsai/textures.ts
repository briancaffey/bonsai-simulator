// Every texture in the scene is painted here at load time, on canvases,
// from noise. Nothing is downloaded.
//
// The surfaces painted pixel by pixel (bark, wood, plaster, soil, moss,
// stone, gravel, grit, bamboo, weave) are painted by paintCore.ts, off the
// page's thread where a worker can be had (textureWorker.ts): the call
// returns at once with the textures in the surface's mean colour, and their
// pixels arrive a moment later, the same pixels as if painted here.
// `texturesPending()` and `texturesPainted()` say when they all have.

import { CanvasTexture, RepeatWrapping, SRGBColorSpace, NoColorSpace, LinearMipmapLinearFilter, type Texture } from 'three'
import { makeRng, rand, lerp, smooth, pfbm2, pnoise2, type Rng } from './rng'
import type { BarkId } from './species'
import { paintField, normalField, paintJob, jobInfo, jobMean, hex, mix, type RGB, type PaintJob, type PaintResult } from './paintCore'
import type { DrawerName } from './drawers'

export { hex, mix, type RGB }

/**
 * A canvas and its 2D context. In a worker (drawers.ts, run by textureWorker.ts) it is an OffscreenCanvas, typed as
 * the page's own: the drawing calls are the same, and what it draws is handed back as a picture (`drawn`).
 */
export function canvas (w: number, h: number, opts?: CanvasRenderingContext2DSettings) {
  if (typeof document === 'undefined') {
    const o = new OffscreenCanvas(w, h)
    return { c: o as unknown as HTMLCanvasElement, ctx: o.getContext('2d', opts) as unknown as CanvasRenderingContext2D }
  }
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return { c, ctx: c.getContext('2d', opts) as CanvasRenderingContext2D }
}

let japanese: boolean | null = null
/**
 * Whether the system can draw Japanese in a canvas. Checked once: a kanji in the Japanese faces the canvases ask
 * for, set beside another kanji and an unassigned code point. Where no font has the glyphs, all three come out as
 * the same box (tofu), or as nothing; where one does, the two kanji differ from each other and from the box.
 * A canvas that writes Japanese can greek its text instead of printing boxes.
 */
export function hasJapaneseFont () {
  if (japanese !== null) { return japanese }
  const S = 40
  const { ctx } = canvas(S, S, { willReadFrequently: true })
  ctx.font = '32px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans CJK JP", serif'
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  const ink = (ch: string) => {
    ctx.clearRect(0, 0, S, S); ctx.fillStyle = '#000'; ctx.fillText(ch, S / 2, S / 2)
    const d = ctx.getImageData(0, 0, S, S).data
    const a = new Uint8Array(S * S)
    for (let i = 0; i < a.length; i++) { a[i] = d[i * 4 + 3] as number }
    return a
  }
  const differ = (a: Uint8Array, b: Uint8Array) => { let n = 0; for (let i = 0; i < a.length; i++) { n += Math.abs((a[i] as number) - (b[i] as number)) } return n > 255 * 20 }
  const ei = ink('永'); const utsu = ink('鬱'); const none = ink('\u{10FFFD}')
  let inked = 0
  for (const v of ei) { inked += v }
  japanese = inked > 255 * 20 && differ(ei, utsu) && differ(ei, none)
  return japanese
}

export function tex (c: HTMLCanvasElement, opts: { repeat?: boolean, srgb?: boolean, aniso?: number } = {}): CanvasTexture {
  const t = new CanvasTexture(c)
  t.colorSpace = opts.srgb === false ? NoColorSpace : SRGBColorSpace
  if (opts.repeat !== false) { t.wrapS = t.wrapT = RepeatWrapping }
  t.minFilter = LinearMipmapLinearFilter
  t.anisotropy = opts.aniso ?? 8
  return t
}

/** Paint a canvas pixel by pixel. `fn` gets u, v in [0, 1) and returns colour and height. */
export function paint (w: number, h: number, fn: (u: number, v: number) => { c: RGB, h?: number }) {
  const { c, ctx } = canvas(w, h)
  const p = paintField(w, h, fn)
  ctx.putImageData(new ImageData(p.rgba, w, h), 0, 0)
  return { c, ctx, height: p.height }
}

/** Tangent-space normal map from a tileable height field. */
export function normalFromHeight (height: Float32Array, w: number, h: number, strength: number): HTMLCanvasElement {
  const { c, ctx } = canvas(w, h)
  ctx.putImageData(new ImageData(normalField(height, w, h, strength), w, h), 0, 0)
  return c
}

export interface Surface { map: Texture, normalMap: Texture, roughness: number }



// ---------------------------------------------------------------- bark



// ---------------------------------------------------------------- painted off the thread

let mode: 'worker' | 'here' = 'worker'
/** Paint the pixel-by-pixel surfaces here and at once ('here'), or in workers ('worker', where the page can have them). */
export function paintSurfacesIn (m: 'worker' | 'here') { mode = m }

interface Job { resolve: (r: never) => void, reject: (e: unknown) => void, worker: number }
/** What a worker can paint: a surface of paintCore.ts, or a spray of leaves (gardenLeaves.ts). */
export type WorkerJob = PaintJob | { kind: 'spray', args: [string] } | { kind: 'draw', name: DrawerName, args: unknown[] }
let pool: Worker[] | null | undefined
const busy: number[] = []
const jobs = new Map<number, Job>()
let nextJob = 1
let idle: ReturnType<typeof setTimeout> | null = null
const inFlight = new Set<Promise<unknown>>()
const whenDone = new WeakMap<Texture, Promise<void>>()

function workers (): Worker[] | null {
  if (pool !== undefined) { return pool }
  try {
    if (typeof Worker === 'undefined') { throw new Error('no workers') }
    const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1))
    pool = []
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./textureWorker.ts', import.meta.url), { type: 'module' })
      w.onmessage = (e: MessageEvent<{ id: number, error?: string }>) => {
        const j = jobs.get(e.data.id)
        if (!j) { return }
        jobs.delete(e.data.id); busy[j.worker]!--
        if (e.data.error) { j.reject(new Error(e.data.error)) } else { j.resolve(e.data as never) }
        rest()
      }
      // A worker that cannot start (or dies) hands its jobs back to be painted here.
      w.onerror = () => {
        for (const [id, j] of jobs) { if (j.worker === i) { jobs.delete(id); j.reject(new Error('worker failed')) } }
        busy[i] = Infinity
      }
      pool.push(w); busy[i] = 0
    }
  } catch { pool = null }
  return pool
}

/** With nothing left to paint for a few seconds, let the workers go (they start again if asked). */
function rest () {
  if (idle) { clearTimeout(idle) }
  if (jobs.size) { return }
  idle = setTimeout(() => {
    if (jobs.size || !pool) { return }
    for (const w of pool) { w.terminate() }
    pool = undefined; busy.length = 0
  }, 5000)
}

function send<T> (job: WorkerJob): Promise<T> | null {
  const ws = workers()
  if (!ws) { return null }
  let k = 0
  for (let i = 1; i < ws.length; i++) { if ((busy[i] as number) < (busy[k] as number)) { k = i } }
  if (!Number.isFinite(busy[k] as number)) { return null }
  const id = nextJob++
  if (idle) { clearTimeout(idle); idle = null }
  return new Promise((resolve, reject) => {
    jobs.set(id, { resolve, reject, worker: k }); busy[k]!++
    ws[k]!.postMessage({ id, job })
  })
}

/**
 * A pixel-by-pixel surface, as canvases and textures at once. In a worker,
 * the canvases start in the surface's mean colour (and a flat normal) and
 * are painted, and the textures uploaded again, when the pixels arrive.
 */
function painted (job: PaintJob): Surface {
  const { w, h, roughness } = jobInfo(job)
  const col = canvas(w, h); const nor = canvas(w, h)
  const fill = (r: PaintResult) => {
    col.ctx.putImageData(new ImageData(r.rgba, w, h), 0, 0)
    nor.ctx.putImageData(new ImageData(r.normal, w, h), 0, 0)
    map.needsUpdate = true; normalMap.needsUpdate = true
  }
  const away = mode === 'worker' ? send<PaintResult>(job) : null
  if (!away) { fill(paintJob(job)) } else {
    const m = jobMean(job)
    col.ctx.fillStyle = `rgb(${Math.round(m[0])},${Math.round(m[1])},${Math.round(m[2])})`; col.ctx.fillRect(0, 0, w, h)
    nor.ctx.fillStyle = 'rgb(128,128,255)'; nor.ctx.fillRect(0, 0, w, h)
  }
  const map = tex(col.c); const normalMap = tex(nor.c, { srgb: false })
  if (away) {
    const done = away.then(fill, () => fill(paintJob(job)))
    inFlight.add(done)
    void done.finally(() => inFlight.delete(done))
    whenDone.set(map, done); whenDone.set(normalMap, done)
  }
  return { map, normalMap, roughness }
}

/**
 * Paint something in a worker, for a caller that makes its own textures
 * (gardenLeaves.ts): the result, or null where painting here is the rule or
 * no worker can be had. Counted in `texturesPending` until it arrives.
 */
export function paintAway<T> (job: WorkerJob): Promise<T> | null {
  const away = mode === 'worker' ? send<T>(job) : null
  if (away) {
    const done = away.then(() => undefined, () => undefined)
    inFlight.add(done)
    void done.finally(() => inFlight.delete(done))
  }
  return away
}

let offscreen: boolean | undefined
/** Whether a worker can draw on a canvas of its own (an OffscreenCanvas with a 2D context). */
function canDrawAway () {
  if (offscreen === undefined) {
    try { offscreen = typeof OffscreenCanvas !== 'undefined' && !!new OffscreenCanvas(1, 1).getContext('2d') } catch { offscreen = false }
  }
  return offscreen
}

/** Canvases drawn by `drawn`, and when their pictures are in them, with whatever else the drawer returned. */
export interface Drawing<C extends string> { c: Record<C, HTMLCanvasElement>, ready: Promise<Record<string, unknown>> }

/**
 * Canvases drawn by one of drawers.ts's drawers, in a worker on a canvas of
 * its own: returned at once, each `shape` filled with its stand-in (a CSS
 * colour, or '' to leave it clear), and drawn over when the worker's
 * pictures arrive; `ready` resolves then, with the drawer's other results
 * (typed arrays, plain data). Where no worker can draw, `here` draws them on
 * this thread now (it must return the same canvases and results as the
 * drawer). The caller marks its textures for upload in `ready`.
 */
export function drawn<C extends string> (name: DrawerName, args: unknown[], shape: Record<C, { w: number, h: number, fill: string }>, here: () => Record<string, unknown>): Drawing<C> {
  const away = mode === 'worker' && canDrawAway() ? send<Record<string, unknown>>({ kind: 'draw', name, args }) : null
  const keys = Object.keys(shape) as C[]
  if (!away) {
    const r = here()
    const c = {} as Record<C, HTMLCanvasElement>
    for (const k of keys) { c[k] = r[k] as HTMLCanvasElement }
    return { c, ready: Promise.resolve(r) }
  }
  const c = {} as Record<C, HTMLCanvasElement>
  for (const k of keys) {
    const s = shape[k]
    const { c: cv, ctx } = canvas(s.w, s.h)
    if (s.fill) { ctx.fillStyle = s.fill; ctx.fillRect(0, 0, s.w, s.h) }
    c[k] = cv
  }
  const put = (r: Record<string, unknown>) => {
    for (const k of keys) {
      const from = r[k] as CanvasImageSource & { close?: () => void }
      const ctx = c[k].getContext('2d') as CanvasRenderingContext2D
      ctx.globalCompositeOperation = 'copy'
      ctx.drawImage(from, 0, 0)
      ctx.globalCompositeOperation = 'source-over'
      from.close?.()
    }
    return r
  }
  const ready = away.then(put, () => put(here()))
  inFlight.add(ready)
  void ready.finally(() => inFlight.delete(ready))
  return { c, ready }
}

/** How many painted surfaces are still on their way. */
export function texturesPending () { return inFlight.size }

/** When every painted surface asked for so far has its pixels (or one texture has, if given). */
export function texturesPainted (t?: Texture): Promise<void> {
  if (t) { return whenDone.get(t) ?? Promise.resolve() }
  return Promise.all([...inFlight]).then(() => undefined)
}

export function barkSurface (species: BarkId, seed: number): Surface {
  return painted({ kind: 'bark', args: [species, seed] })
}

// ---------------------------------------------------------------- foliage

export type FoliageTexture = 'pine' | 'juniper' | 'maple' | 'elm' | 'cherryLeaf' | 'blossom' | 'willow' | 'ginkgo' | 'oval' | 'wisteria' | 'cedar' | 'berry'

/**
 * Foliage cards are painted in greys; the instance colour gives the hue, so
 * one texture serves every season.
 */
export function foliageTexture (kind: FoliageTexture): CanvasTexture {
  const S = 256
  const { c, ctx } = canvas(S, S)
  const r = makeRng(kind.length * 7919 + kind.charCodeAt(0))
  ctx.clearRect(0, 0, S, S)
  const grey = (v: number) => `rgb(${v},${v},${v})`
  if (kind === 'pine') {
    // Needles fanning from the tip of the shoot.
    ctx.lineCap = 'round'
    for (let i = 0; i < 90; i++) {
      const a = rand(r, -1, 1) * 0.95
      const len = rand(r, 130, 238) * (1 - 0.25 * Math.abs(a))
      const g = Math.floor(rand(r, 120, 255))
      ctx.strokeStyle = grey(g)
      ctx.lineWidth = rand(r, 2.2, 3.6)
      ctx.beginPath()
      ctx.moveTo(128 + rand(r, -4, 4), 252)
      const bend = rand(r, -18, 18)
      ctx.quadraticCurveTo(128 + Math.sin(a) * len * 0.5 + bend, 252 - Math.cos(a) * len * 0.5, 128 + Math.sin(a) * len, 252 - Math.cos(a) * len)
      ctx.stroke()
    }
  } else if (kind === 'juniper') {
    // A spray of scale foliage: cords of overlapping scales, branching.
    const cord = (x: number, y: number, ang: number, len: number, w: number, depth: number) => {
      const steps = Math.floor(len / (w * 0.9))
      for (let i = 0; i < steps; i++) {
        const t = i / steps
        ang += rand(r, -0.12, 0.12)
        x += Math.sin(ang) * w * 0.9; y -= Math.cos(ang) * w * 0.9
        ctx.fillStyle = grey(Math.floor(lerp(110, 250, t) * rand(r, 0.82, 1)))
        ctx.beginPath()
        ctx.ellipse(x, y, w * (1 - 0.4 * t), w * 1.25, ang, 0, Math.PI * 2)
        ctx.fill()
        if (depth > 0 && i > 1 && i % 3 === 0) {
          const side = (i / 3) % 2 ? 1 : -1
          cord(x, y, ang + side * rand(r, 0.5, 0.9), len * (1 - t) * 0.7, w * 0.8, depth - 1)
        }
      }
    }
    for (let i = 0; i < 5; i++) { cord(128 + rand(r, -8, 8), 254, rand(r, -0.7, 0.7), rand(r, 170, 225), 10, 2) }
  } else if (kind === 'blossom') {
    // Five notched petals.
    ctx.translate(128, 128)
    for (let i = 0; i < 5; i++) {
      ctx.save()
      ctx.rotate(i * Math.PI * 2 / 5)
      const g = ctx.createLinearGradient(0, -18, 0, -122)
      g.addColorStop(0, grey(170)); g.addColorStop(0.35, grey(238)); g.addColorStop(1, grey(255))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(0, -12)
      ctx.bezierCurveTo(-62, -40, -58, -112, -16, -120)
      ctx.lineTo(0, -104)
      ctx.lineTo(16, -120)
      ctx.bezierCurveTo(58, -112, 62, -40, 0, -12)
      ctx.fill()
      ctx.restore()
    }
    ctx.fillStyle = grey(120)
    ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = grey(150); ctx.lineWidth = 2.5
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 38, Math.sin(a) * 38); ctx.stroke()
      ctx.beginPath(); ctx.arc(Math.cos(a) * 38, Math.sin(a) * 38, 3.5, 0, Math.PI * 2); ctx.fillStyle = grey(210); ctx.fill()
    }
  } else if (kind === 'maple') {
    // Palmate: seven pointed lobes from the top of the petiole.
    const cx = 128; const cy = 168
    const lobes: Array<[number, number, number]> = [[0, 160, 30], [-0.62, 138, 27], [0.62, 138, 27], [-1.22, 112, 24], [1.22, 112, 24], [-1.95, 70, 19], [1.95, 70, 19]]
    const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 150)
    g.addColorStop(0, grey(200)); g.addColorStop(1, grey(255))
    ctx.fillStyle = g
    for (const [a, len, w] of lobes) {
      ctx.save()
      ctx.translate(cx, cy); ctx.rotate(a)
      ctx.beginPath()
      ctx.moveTo(0, 6)
      // Serrated edge up one side and down the other.
      const teeth = 5
      for (let i = 1; i <= teeth; i++) {
        const t = i / (teeth + 1)
        const ww = w * Math.sin(Math.PI * Math.pow(t, 0.75)) * 1.05
        ctx.lineTo(-ww - 5, -len * t + 5); ctx.lineTo(-ww, -len * t - 4)
      }
      ctx.lineTo(0, -len)
      for (let i = teeth; i >= 1; i--) {
        const t = i / (teeth + 1)
        const ww = w * Math.sin(Math.PI * Math.pow(t, 0.75)) * 1.05
        ctx.lineTo(ww, -len * t - 4); ctx.lineTo(ww + 5, -len * t + 5)
      }
      ctx.closePath(); ctx.fill()
      ctx.strokeStyle = grey(150); ctx.lineWidth = 2
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -len * 0.92); ctx.stroke()
      ctx.restore()
    }
    ctx.strokeStyle = grey(165); ctx.lineWidth = 4
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(128, 256); ctx.stroke()
  } else if (kind === 'willow') {
    // A hanging shoot with small narrow leaves all down it, each drooping
    // from the stem. The card is about five times as long as it is wide, so
    // the drawing is squeezed sideways by as much to come out in proportion.
    const k = 5
    ctx.save(); ctx.scale(k, 1)
    const mid = S / k / 2
    ctx.strokeStyle = grey(150); ctx.lineWidth = 1.3
    ctx.beginPath(); ctx.moveTo(mid, 0)
    const bendAt = (y: number) => mid + Math.sin(y / S * 4.2) * 1.6
    for (let y = 8; y <= 250; y += 8) { ctx.lineTo(bendAt(y), y) }
    ctx.stroke()
    const n = 34
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1)
      const y = 3 + t * 216; const side = i % 2 ? 1 : -1
      const len = rand(r, 27, 40) * (1 - 0.3 * t * t)
      ctx.save(); ctx.translate(bendAt(y), y); ctx.rotate(Math.PI / 2 - side * rand(r, 0.3, 0.72))
      const v = Math.floor(rand(r, 175, 255))
      const g = ctx.createLinearGradient(0, -3, 0, 3)
      g.addColorStop(0, grey(v - 45)); g.addColorStop(0.5, grey(v)); g.addColorStop(1, grey(v - 55))
      ctx.fillStyle = g
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(len * 0.4, -3.4, len, 0); ctx.quadraticCurveTo(len * 0.4, 3.4, 0, 0); ctx.fill()
      ctx.restore()
    }
    ctx.restore()
  } else if (kind === 'ginkgo') {
    // A fan with a notch at the top, on a long stalk.
    const g = ctx.createRadialGradient(128, 210, 20, 128, 210, 190)
    g.addColorStop(0, grey(190)); g.addColorStop(1, grey(255))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(128, 206)
    const n = 26
    for (let i = 0; i <= n; i++) {
      const a = lerp(-1.18, 1.18, i / n)
      const notch = 1 - 0.2 * Math.exp(-Math.pow(a / 0.1, 2))
      const rr = (172 + 10 * Math.sin(i * 2.1)) * notch
      ctx.lineTo(128 + Math.sin(a) * rr, 206 - Math.cos(a) * rr)
    }
    ctx.closePath(); ctx.fill()
    ctx.strokeStyle = grey(165); ctx.lineWidth = 1.5
    for (let i = 0; i < 17; i++) {
      const a = lerp(-1.1, 1.1, i / 16)
      ctx.beginPath(); ctx.moveTo(128, 206); ctx.lineTo(128 + Math.sin(a) * 160, 206 - Math.cos(a) * 160); ctx.stroke()
    }
    ctx.lineWidth = 5
    ctx.beginPath(); ctx.moveTo(128, 256); ctx.lineTo(128, 204); ctx.stroke()
  } else if (kind === 'oval') {
    // A smooth leathery leaf with a pale midrib.
    const g = ctx.createLinearGradient(56, 0, 200, 0)
    g.addColorStop(0, grey(190)); g.addColorStop(0.45, grey(255)); g.addColorStop(1, grey(180))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(128, 236)
    ctx.bezierCurveTo(40, 200, 44, 60, 128, 10)
    ctx.bezierCurveTo(212, 60, 216, 200, 128, 236)
    ctx.fill()
    ctx.strokeStyle = grey(225); ctx.lineWidth = 4
    ctx.beginPath(); ctx.moveTo(128, 256); ctx.lineTo(128, 22); ctx.stroke()
    ctx.strokeStyle = grey(170); ctx.lineWidth = 1.5
    for (let i = 1; i <= 6; i++) {
      const y = lerp(220, 50, i / 7); const w = 58 * Math.sin(Math.PI * i / 7)
      ctx.beginPath(); ctx.moveTo(128, y); ctx.quadraticCurveTo(128 - w * 0.6, y - 10, 128 - w, y - 26); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(128, y); ctx.quadraticCurveTo(128 + w * 0.6, y - 10, 128 + w, y - 26); ctx.stroke()
    }
  } else if (kind === 'wisteria') {
    // A raceme: pea flowers down a hanging stalk, largest at the top, buds at the tip.
    ctx.strokeStyle = grey(140); ctx.lineWidth = 2.5
    ctx.beginPath(); ctx.moveTo(128, 0); ctx.quadraticCurveTo(136, 130, 128, 250); ctx.stroke()
    for (let i = 0; i < 46; i++) {
      const t = Math.pow(i / 45, 0.85)
      const y = 6 + t * 240; const spread = 46 * (1 - t * 0.82)
      const x = 128 + rand(r, -1, 1) * spread
      const sz = lerp(17, 5, t) * rand(r, 0.8, 1.15)
      const v = Math.floor(lerp(255, 150, t) * rand(r, 0.85, 1))
      ctx.fillStyle = grey(v)
      ctx.beginPath(); ctx.ellipse(x, y, sz, sz * 0.8, rand(r, -0.6, 0.6), 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = grey(Math.max(90, v - 70))
      ctx.beginPath(); ctx.ellipse(x, y + sz * 0.35, sz * 0.5, sz * 0.4, 0, 0, Math.PI * 2); ctx.fill()
    }
  } else if (kind === 'cedar') {
    // Plumes of short awl-shaped needles packed along each shoot.
    ctx.lineCap = 'round'
    const plume = (x: number, y: number, ang: number, len: number) => {
      const steps = Math.floor(len / 7)
      for (let i = 0; i < steps; i++) {
        const t = i / steps
        ang += rand(r, -0.06, 0.06)
        x += Math.sin(ang) * 7; y -= Math.cos(ang) * 7
        for (const side of [-1, 1]) {
          const a = ang + side * rand(r, 0.5, 0.9)
          const l = lerp(26, 12, t) * rand(r, 0.8, 1.1)
          ctx.strokeStyle = grey(Math.floor(lerp(120, 250, t) * rand(r, 0.8, 1)))
          ctx.lineWidth = lerp(5, 3, t)
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.sin(a) * l, y - Math.cos(a) * l); ctx.stroke()
        }
      }
    }
    for (let i = 0; i < 6; i++) { plume(128 + rand(r, -10, 10), 254, rand(r, -0.75, 0.75), rand(r, 150, 226)) }
  } else if (kind === 'berry') {
    // A spur with two turning leaves and a few small apples on long stalks.
    const leaf = (ang: number, len: number) => {
      ctx.save(); ctx.translate(128, 150); ctx.rotate(ang)
      ctx.fillStyle = grey(150)
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(len * 0.4, -len * 0.3, len, 0); ctx.quadraticCurveTo(len * 0.4, len * 0.3, 0, 0); ctx.fill()
      ctx.restore()
    }
    leaf(-2.4, 105); leaf(-0.7, 100)
    ctx.strokeStyle = grey(120); ctx.lineWidth = 3
    ctx.beginPath(); ctx.moveTo(128, 256); ctx.lineTo(128, 150); ctx.stroke()
    for (const [x, y, rad] of [[86, 76, 34], [150, 56, 38], [180, 128, 30]] as const) {
      ctx.strokeStyle = grey(120); ctx.lineWidth = 2.5
      ctx.beginPath(); ctx.moveTo(128, 150); ctx.quadraticCurveTo((128 + x) / 2, y + 50, x, y + rad * 0.8); ctx.stroke()
      const g = ctx.createRadialGradient(x - rad * 0.3, y - rad * 0.3, 2, x, y, rad)
      g.addColorStop(0, grey(255)); g.addColorStop(0.35, grey(235)); g.addColorStop(1, grey(165))
      ctx.fillStyle = g
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill()
    }
  } else {
    // A simple serrate leaf: broad for elm, longer and pointed for cherry.
    const wide = kind === 'elm' ? 62 : 50
    const top = kind === 'elm' ? 22 : 6
    const base = 226
    const g = ctx.createLinearGradient(60, 0, 196, 0)
    g.addColorStop(0, grey(215)); g.addColorStop(0.5, grey(255)); g.addColorStop(1, grey(205))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(128, base)
    const teeth = 13
    const outline = (t: number) => wide * Math.pow(Math.sin(Math.PI * Math.pow(t, kind === 'elm' ? 0.8 : 0.62)), 0.8)
    for (let i = 1; i <= teeth; i++) {
      const t = i / (teeth + 1); const y = lerp(base, top, t)
      ctx.lineTo(128 - outline(t) - 3, y + 5); ctx.lineTo(128 - outline(t) + 3, y - 4)
    }
    ctx.lineTo(128, top)
    for (let i = teeth; i >= 1; i--) {
      const t = i / (teeth + 1); const y = lerp(base, top, t)
      ctx.lineTo(128 + outline(t) - 3, y - 4); ctx.lineTo(128 + outline(t) + 3, y + 5)
    }
    ctx.closePath(); ctx.fill()
    ctx.strokeStyle = grey(160); ctx.lineWidth = 3
    ctx.beginPath(); ctx.moveTo(128, 256); ctx.lineTo(128, top + 6); ctx.stroke()
    ctx.lineWidth = 1.5
    for (let i = 1; i <= 7; i++) {
      const t = i / 8; const y = lerp(base, top, t)
      ctx.beginPath(); ctx.moveTo(128, y); ctx.lineTo(128 - outline(t) * 0.9, y - 16); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(128, y); ctx.lineTo(128 + outline(t) * 0.9, y - 16); ctx.stroke()
    }
  }
  const t = tex(c, { repeat: false, aniso: 4 })
  return t
}

// ---------------------------------------------------------------- room

export function woodSurface (c1: string, c2: string, seed: number, rings = 30): Surface {
  return painted({ kind: 'wood', args: [c1, c2, seed, rings] })
}

export function plasterSurface (c1: string, c2: string, seed: number): Surface {
  return painted({ kind: 'plaster', args: [c1, c2, seed] })
}

/** Akadama: baked clay granules, a few millimetres across. */
export function soilSurface (seed: number): Surface {
  return painted({ kind: 'soil', args: [seed] })
}

function washi (ctx: CanvasRenderingContext2D, w: number, h: number, r: Rng, base: string) {
  ctx.fillStyle = base
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < (w * h) / 900; i++) {
    const x = rand(r, 0, w); const y = rand(r, 0, h); const a = rand(r, 0, Math.PI * 2); const l = rand(r, 6, 30)
    ctx.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(120,100,70,0.07)'
    ctx.lineWidth = rand(r, 0.5, 1.4)
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + rand(r, -4, 4), y + Math.sin(a) * l * 0.5 + rand(r, -4, 4), x + Math.cos(a) * l, y + Math.sin(a) * l)
    ctx.stroke()
  }
}

/** A shoji panel: paper behind a lattice. Used as both colour and glow. */
export function shojiTexture (cols: number, rows: number, seed: number): CanvasTexture {
  const W = 512; const H = 1024
  const { c, ctx } = canvas(W, H)
  const r = makeRng(seed)
  washi(ctx, W, H, r, '#f4ecd8')
  // Soft unevenness of daylight through paper.
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, 'rgba(255,250,235,0.25)'); g.addColorStop(1, 'rgba(190,170,130,0.22)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#3a2618'
  const frame = 26
  ctx.fillRect(0, 0, W, frame); ctx.fillRect(0, H - frame * 1.6, W, frame * 1.6)
  ctx.fillRect(0, 0, frame, H); ctx.fillRect(W - frame, 0, frame, H)
  const bar = 7
  for (let i = 1; i < cols; i++) { ctx.fillRect(frame + (W - 2 * frame) * i / cols - bar / 2, 0, bar, H) }
  for (let j = 1; j < rows; j++) { ctx.fillRect(0, frame + (H - 2.6 * frame) * j / rows - bar / 2, W, bar) }
  return tex(c, { repeat: false })
}

/** Hanging scroll: an enso over a line of calligraphy, mounted on silk. */
export function scrollTexture (seed: number): CanvasTexture {
  const W = 384; const H = 1024
  const { c, ctx } = canvas(W, H)
  const r = makeRng(seed)
  // Silk mount.
  ctx.fillStyle = '#5b6248'; ctx.fillRect(0, 0, W, H)
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = `rgba(${r() < 0.5 ? '210,190,120' : '30,40,20'},0.12)`
    ctx.fillRect(rand(r, 0, W), rand(r, 0, H), rand(r, 2, 9), 1)
  }
  ctx.fillStyle = '#a58c4e'; ctx.fillRect(34, 150, W - 68, 22); ctx.fillRect(34, H - 232, W - 68, 22)
  ctx.save()
  ctx.translate(46, 172)
  const pw = W - 92; const ph = H - 404
  ctx.beginPath(); ctx.rect(0, 0, pw, ph); ctx.clip()
  washi(ctx, pw, ph, r, '#efe6cf')
  // Enso: one breath, one stroke, left open.
  const cx = pw / 2; const cy = 190; const R = 96
  const a0 = rand(r, -0.4, 0.4)
  for (let pass = 0; pass < 26; pass++) {
    const off = rand(r, -9, 9)
    ctx.strokeStyle = `rgba(22,20,18,${rand(r, 0.1, 0.5)})`
    ctx.lineWidth = rand(r, 1, 6)
    ctx.beginPath()
    ctx.arc(cx, cy, R + off, a0 + rand(r, 0, 0.12), a0 + Math.PI * 2 * rand(r, 0.9, 0.95))
    ctx.stroke()
  }
  ctx.fillStyle = '#191715'
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.font = '600 76px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", "Songti SC", serif'
  const text = ['一', '期', '一', '会']
  text.forEach((ch, i) => ctx.fillText(ch, cx, 350 + i * 68))
  // Seal.
  ctx.fillStyle = '#b3261a'; ctx.fillRect(pw - 62, ph - 64, 38, 38)
  ctx.fillStyle = '#efe6cf'; ctx.font = '600 24px "Hiragino Mincho ProN", "Yu Mincho", serif'
  ctx.fillText('盆', pw - 43, ph - 44)
  ctx.restore()
  // Roller ends.
  ctx.fillStyle = '#2a1a10'; ctx.fillRect(10, H - 30, W - 20, 18)
  return tex(c, { repeat: false })
}

/** How much of the fusuma texture's height, at the bottom, is plain paper for the backs. */
export const FUSUMA_PLAIN = 64 / 576

/** Sliding door painting: mountains in mist on dull gold; under it a strip of plain paper. */
export function fusumaTexture (seed: number): CanvasTexture {
  const W = 1024; const H = 512
  // Below the painting, a strip of plain paper for the doors' backs (FUSUMA_PLAIN of the height).
  const { c, ctx } = canvas(W, H + 64)
  {
    ctx.fillStyle = '#e8dfca'; ctx.fillRect(0, H, W, 64)
    const rp = makeRng(seed + 9)
    // Kozo fibre and the faint mica of a printed paper, nothing that the stretch along the door would show.
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = `rgba(${rand(rp, 0, 1) < 0.5 ? '255,250,236' : '170,150,120'},${rand(rp, 0.03, 0.1)})`
      ctx.fillRect(rand(rp, 0, W), H + rand(rp, 0, 64), rand(rp, 1, 3), rand(rp, 1, 2))
    }
  }
  const r = makeRng(seed)
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, '#d9c48c'); g.addColorStop(0.6, '#e6d8ae'); g.addColorStop(1, '#cdb67c')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
  // Gold leaf squares, barely visible.
  for (let y = 0; y < H; y += 64) {
    for (let x = 0; x < W; x += 64) {
      ctx.fillStyle = `rgba(255,240,190,${rand(r, 0, 0.12)})`
      ctx.fillRect(x + 1, y + 1, 62, 62)
    }
  }
  // Ridges, far to near, each with mist at its foot.
  for (let layer = 0; layer < 4; layer++) {
    const base = 230 + layer * 62
    const ampl = 120 - layer * 18
    ctx.beginPath(); ctx.moveTo(0, H)
    for (let x = 0; x <= W; x += 4) {
      const n = pfbm2(x / W * 4 + layer * 3.3, layer * 1.7, 4, 8, 5, seed + layer)
      const peak = Math.pow(pnoise2(x / W * 2 + layer, 0.3, 2, 2, seed + 20 + layer), 2)
      ctx.lineTo(x, base - n * ampl * 0.6 - peak * ampl)
    }
    ctx.lineTo(W, H); ctx.closePath()
    const lg = ctx.createLinearGradient(0, base - ampl, 0, base + 90)
    const ink = 70 - layer * 14
    lg.addColorStop(0, `rgba(${ink},${ink + 6},${ink + 4},${0.42 + layer * 0.12})`)
    lg.addColorStop(1, 'rgba(230,220,180,0)')
    ctx.fillStyle = lg; ctx.fill()
  }
  // A sun, low and red.
  ctx.fillStyle = 'rgba(176,48,30,0.8)'
  ctx.beginPath(); ctx.arc(W * rand(r, 0.62, 0.8), 120, 34, 0, Math.PI * 2); ctx.fill()
  // A skein of birds.
  ctx.strokeStyle = 'rgba(30,28,26,0.7)'; ctx.lineWidth = 2
  const bx = W * rand(r, 0.2, 0.4)
  for (let i = 0; i < 7; i++) {
    const x = bx + i * 20 + rand(r, -4, 4); const y = 150 - Math.abs(i - 3) * 9 + rand(r, -3, 3)
    ctx.beginPath(); ctx.moveTo(x - 7, y - 3); ctx.quadraticCurveTo(x - 3, y - 6, x, y); ctx.quadraticCurveTo(x + 3, y - 6, x + 7, y - 3); ctx.stroke()
  }
  return tex(c, { repeat: false })
}

/** The far distance beyond the garden: sky, cloud and wooded hills in haze. */
export function skyTexture (seed: number): CanvasTexture {
  const W = 1024; const H = 512
  const { c, ctx } = canvas(W, H)
  const r = makeRng(seed)
  const sky = ctx.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#7fb2dc'); sky.addColorStop(0.45, '#cfe2ea'); sky.addColorStop(0.62, '#f3ecd6'); sky.addColorStop(1, '#dfe4c8')
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H)
  for (let i = 0; i < 26; i++) {
    const x = rand(r, 0, W); const y = rand(r, 30, 230); const w = rand(r, 90, 260)
    const g = ctx.createRadialGradient(x, y, 0, x, y, w)
    g.addColorStop(0, 'rgba(255,255,250,0.32)'); g.addColorStop(1, 'rgba(255,255,250,0)')
    ctx.fillStyle = g
    ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.28); ctx.translate(-x, -y)
    ctx.fillRect(x - w, y - w, w * 2, w * 2); ctx.restore()
  }
  const tones = ['#b9cdc6', '#9bb8a6', '#7a9f84', '#5c8563']
  for (let layer = 0; layer < 4; layer++) {
    ctx.fillStyle = tones[layer] as string
    ctx.beginPath(); ctx.moveTo(0, H)
    for (let x = 0; x <= W; x += 3) {
      const n = pfbm2(x / W * 4 + layer * 2.1, layer, 4, 4, 5, seed + layer)
      // Nearer ridges are ragged with treetops.
      const trees = layer > 1 ? pnoise2(x / W * 120, layer, 120, 4, seed + 9) * 9 * (layer - 1) : 0
      ctx.lineTo(x, 300 + layer * 38 - n * (150 - layer * 22) - trees)
    }
    ctx.lineTo(W, H); ctx.fill()
    const mist = ctx.createLinearGradient(0, 300 + layer * 38 - 30, 0, 300 + layer * 38 + 60)
    mist.addColorStop(0, 'rgba(240,238,220,0)'); mist.addColorStop(1, 'rgba(240,238,220,0.42)')
    ctx.fillStyle = mist; ctx.fillRect(0, 300 + layer * 38 - 30, W, 90)
  }
  return tex(c, { repeat: false })
}

/** Moss: soft green cushions. */
export function mossSurface (seed: number): Surface {
  return painted({ kind: 'moss', args: [seed] })
}

/** Raked gravel: pale grit combed into ridges that run along v. */
export function gravelSurface (seed: number): Surface {
  return painted({ kind: 'gravel', args: [seed] })
}

/** Weathered granite, for the lantern, the basin and the stepping stones. */
export function stoneSurface (seed: number): Surface {
  return painted({ kind: 'stone', args: [seed] })
}

/** One internode of a bamboo culm; tiles up the stem with a ring at each joint. */
export function bambooSurface (seed: number): Surface {
  return painted({ kind: 'bamboo', args: [seed] })
}

/** A spray of bamboo leaves on its twig, drawn pale so each card can be tinted. */
export function bambooLeafTexture (seed: number): CanvasTexture {
  const W = 256
  const { c, ctx } = canvas(W, W)
  const r = makeRng(seed)
  ctx.clearRect(0, 0, W, W)
  // `ang` is measured from straight up the card.
  const leaf = (x: number, y: number, ang: number, len: number) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang - Math.PI / 2)
    const g = ctx.createLinearGradient(0, -9, 0, 9)
    const v = Math.floor(rand(r, 170, 255))
    g.addColorStop(0, `rgb(${v - 45},${v - 28},${v - 70})`); g.addColorStop(0.48, `rgb(${v},${v},${v - 24})`); g.addColorStop(0.52, `rgb(${v - 30},${v - 22},${v - 50})`); g.addColorStop(1, `rgb(${v - 60},${v - 42},${v - 80})`)
    ctx.fillStyle = g
    ctx.beginPath(); ctx.moveTo(0, 0)
    ctx.bezierCurveTo(len * 0.12, -len * 0.14, len * 0.5, -len * 0.1, len, 0)
    ctx.bezierCurveTo(len * 0.5, len * 0.1, len * 0.12, len * 0.14, 0, 0)
    ctx.fill()
    ctx.restore()
  }
  // A twig with leaves in two ranks toward its end, and one at the tip.
  const twig = (x0: number, y0: number, ang: number, len: number, n: number, wide: number) => {
    const x1 = x0 + Math.sin(ang) * len; const y1 = y0 - Math.cos(ang) * len
    ctx.strokeStyle = '#8a8f5a'; ctx.lineWidth = wide
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke()
    for (let i = 0; i < n; i++) {
      const t = 0.35 + 0.65 * i / n
      const side = i % 2 ? 1 : -1
      leaf(lerp(x0, x1, t), lerp(y0, y1, t), ang + side * rand(r, 0.35, 0.95), rand(r, 58, 92))
    }
    leaf(x1, y1, ang + rand(r, -0.2, 0.2), rand(r, 66, 90))
  }
  twig(W / 2, W, 0.5, W * 0.3, 3, 2)
  twig(W / 2, W * 0.9, -0.62, W * 0.34, 4, 2)
  twig(W / 2, W * 0.76, 0.36, W * 0.3, 3, 2)
  twig(W / 2, W, rand(r, -0.05, 0.05), W * 0.62, 6, 3)
  return tex(c, { repeat: false })
}

/** Pale grit with nothing raked into it: the garden draws the rake lines itself. */
export function gritSurface (seed: number): Surface {
  return painted({ kind: 'grit', args: [seed] })
}

/** The clipped face of an azalea: small leaves lying every way, the deeper ones in shade. */
export function hedgeSurface (seed: number): Surface {
  const W = 256
  const { c, ctx } = canvas(W, W)
  const r = makeRng(seed)
  ctx.fillStyle = '#132010'; ctx.fillRect(0, 0, W, W)
  const n = 1700
  for (let i = 0; i < n; i++) {
    const x = rand(r, 0, W); const y = rand(r, 0, W); const a = rand(r, 0, Math.PI * 2); const l = rand(r, 5, 9)
    const g = lerp(70, 165, i / n) * rand(r, 0.8, 1.15)
    ctx.fillStyle = `rgb(${Math.floor(g * 0.52)},${Math.floor(g)},${Math.floor(g * 0.36)})`
    // Drawn again across each edge so the tile has no seam.
    for (const ox of [-W, 0, W]) {
      for (const oy of [-W, 0, W]) {
        if (x + ox < -10 || x + ox > W + 10 || y + oy < -10 || y + oy > W + 10) { continue }
        ctx.save(); ctx.translate(x + ox, y + oy); ctx.rotate(a)
        ctx.beginPath(); ctx.ellipse(0, 0, l, l * 0.42, 0, 0, Math.PI * 2); ctx.fill()
        ctx.restore()
      }
    }
  }
  const img = ctx.getImageData(0, 0, W, W).data
  const height = new Float32Array(W * W)
  for (let i = 0; i < W * W; i++) { height[i] = (img[i * 4 + 1] as number) / 255 }
  return { map: tex(c), normalMap: tex(normalFromHeight(height, W, W, 3), { srgb: false }), roughness: 0.82 }
}

/** A soft round patch of shade, for the contact shadows under things. */
export function blobTexture (): CanvasTexture {
  const W = 128
  const { c, ctx } = canvas(W, W)
  const g = ctx.createRadialGradient(W / 2, W / 2, W * 0.12, W / 2, W / 2, W / 2)
  g.addColorStop(0, 'rgba(0,0,0,0.62)'); g.addColorStop(0.55, 'rgba(0,0,0,0.3)'); g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, W)
  return tex(c, { repeat: false })
}

/**
 * What stands between the sun and the open screen: bamboo leaves. Only its
 * shadow is ever seen, falling across the mats.
 */
export function goboTexture (seed: number): CanvasTexture {
  const W = 512
  const { c, ctx } = canvas(W, W)
  const r = makeRng(seed)
  ctx.clearRect(0, 0, W, W)
  ctx.fillStyle = '#000'
  // The stems themselves, jointed, with a twig or two at the joints.
  for (let i = 0; i < 5; i++) {
    const x = W * (0.08 + 0.2 * i) + rand(r, -20, 20); const lean = rand(r, -34, 34)
    const wide = rand(r, 9, 15)
    ctx.strokeStyle = '#000'; ctx.lineCap = 'butt'
    const joints = 6
    for (let j = 0; j < joints; j++) {
      const t0 = j / joints; const t1 = (j + 1) / joints
      ctx.lineWidth = wide
      ctx.beginPath(); ctx.moveTo(x + lean * (1 - t0), W * (1 - t0)); ctx.lineTo(x + lean * (1 - t1), W * (1 - t1) + 3); ctx.stroke()
      ctx.lineWidth = 2.5
      const side = j % 2 ? 1 : -1
      ctx.beginPath(); ctx.moveTo(x + lean * (1 - t1), W * (1 - t1)); ctx.lineTo(x + lean * (1 - t1) + side * rand(r, 40, 90), W * (1 - t1) - rand(r, 10, 50)); ctx.stroke()
    }
  }
  for (let i = 0; i < 520; i++) {
    // Leaves gather toward the top and thin out below.
    const y = W * Math.pow(r(), 1.5); const x = rand(r, 0, W)
    const len = rand(r, 16, 34); const ang = rand(r, 0.2, 1.4) * (r() < 0.5 ? 1 : -1) + Math.PI / 2
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang)
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(len * 0.3, -len * 0.12, len, 0); ctx.quadraticCurveTo(len * 0.3, len * 0.12, 0, 0); ctx.fill()
    ctx.restore()
  }
  return tex(c, { repeat: false })
}

/** A shaft of light: bright along its middle, fading to nothing at the edges and the far end. */
export function beamTexture (): CanvasTexture {
  const W = 64; const H = 256
  const { c, ctx } = canvas(W, H)
  const img = ctx.createImageData(W, H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1); const v = y / (H - 1)
      const a = Math.pow(Math.sin(u * Math.PI), 1.5) * smooth(0, 0.12, v) * Math.pow(1 - v, 1.3)
      const i = (y * W + x) * 4
      img.data[i] = 255; img.data[i + 1] = 244; img.data[i + 2] = 214; img.data[i + 3] = a * 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return tex(c, { repeat: false })
}

/** A droplet: a soft bright dot. */
export function dropTexture (): CanvasTexture {
  const W = 32
  const { c, ctx } = canvas(W, W)
  const g = ctx.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(225,240,255,0.75)'); g.addColorStop(1, 'rgba(210,235,255,0)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, W)
  return tex(c, { repeat: false })
}

/** Woven bamboo for the clippings basket. */
export function weaveSurface (seed: number): Surface {
  return painted({ kind: 'weave', args: [seed] })
}

