// The pictures of the second formal room (tsuginoma.ts), drawn once when the
// room is built: the carved transom's openwork of pine and cranes, the ink
// landscape across the four fusuma under it, the mica-printed paper of the
// other fusuma, the certificate over the head rail, and the kotatsu's quilt.
//
// From life. A ranma (欄間) of the kind made at Inami for houses like this
// is a board of cedar or paulownia some 3 to 5 cm thick, carved through from
// both sides (透かし彫り) so the motif stands free against the next room's
// light: pine and crane (松に鶴) is the commonest wish for long life. The
// wood is left bare and goes honey-grey. Fusuma between the formal rooms
// are papered with torinoko (鳥の子), a smooth cream paper, often painted in
// ink as one landscape running across all four doors; the plainer doors are
// karakami, paper block-printed with a pattern in mica (雲母) that shows only
// when the light rakes it: here the rising-steam lines (立涌). Prize
// certificates (賞状) from the bonsai shows hang over the head rail in a gilt
// frame. A kotatsu quilt of the early 1980s is quilted cotton printed with
// big flowers on a rust or brown ground. Names on the certificate are
// invented.

import type { CanvasTexture } from 'three'
import { canvas, tex, normalFromHeight, hasJapaneseFont, drawn } from './textures'
import { makeRng, rand, clamp, lerp, smooth, fbm3, noise3 } from './rng'

type Ctx = CanvasRenderingContext2D
type P = [number, number]

// ---------------------------------------------------------------- drawing helpers

const cr = (a: P, b: P, c: P, d: P, t: number): P => {
  const t2 = t * t; const t3 = t2 * t
  const f = (p0: number, p1: number, p2: number, p3: number) => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3)
  return [f(a[0], b[0], c[0], d[0]), f(a[1], b[1], c[1], d[1])]
}

/** A smooth path through the points (Catmull-Rom), as many samples a span as asked. */
function smoothPath (pts: P[], n = 16): P[] {
  if (pts.length < 2) { return pts }
  const out: P[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[Math.max(0, i - 1)] as P; const b = pts[i] as P; const c = pts[i + 1] as P; const d = pts[Math.min(pts.length - 1, i + 2)] as P
    for (let k = 0; k < n; k++) { out.push(cr(a, b, c, d, k / n)) }
  }
  out.push(pts[pts.length - 1] as P)
  return out
}

/** A ribbon along a smooth path through `pts`, its width `w(t)` along it (t 0..1); filled. */
function ribbon (ctx: Ctx, pts: P[], w: (t: number) => number, n = 16) {
  const s = smoothPath(pts, n)
  const L: P[] = []; const R: P[] = []
  for (let i = 0; i < s.length; i++) {
    const a = s[Math.max(0, i - 1)] as P; const b = s[Math.min(s.length - 1, i + 1)] as P
    let dx = b[0] - a[0]; let dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l
    const h = w(i / (s.length - 1)) / 2
    const p = s[i] as P
    L.push([p[0] - dy * h, p[1] + dx * h]); R.push([p[0] + dy * h, p[1] - dx * h])
  }
  ctx.beginPath()
  ctx.moveTo((L[0] as P)[0], (L[0] as P)[1])
  for (const p of L) { ctx.lineTo(p[0], p[1]) }
  for (let i = R.length - 1; i >= 0; i--) { ctx.lineTo((R[i] as P)[0], (R[i] as P)[1]) }
  ctx.closePath(); ctx.fill()
}

/** A line along a smooth path (stroked with the context's current width). */
function line (ctx: Ctx, pts: P[], n = 10) {
  const s = smoothPath(pts, n)
  ctx.beginPath(); ctx.moveTo((s[0] as P)[0], (s[0] as P)[1])
  for (const p of s) { ctx.lineTo(p[0], p[1]) }
  ctx.stroke()
}

/** A separable box blur of a field, `r` texels each way, not wrapped. */
function blur (src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h); const out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    let sum = 0; let n = 0
    for (let i = 0; i <= r && i < w; i++) { sum += src[y * w + i] as number; n++ }
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = sum / n
      const add = x + r + 1; const sub = x - r
      if (add < w) { sum += src[y * w + add] as number; n++ }
      if (sub >= 0) { sum -= src[y * w + sub] as number; n-- }
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0; let n = 0
    for (let i = 0; i <= r && i < h; i++) { sum += tmp[i * w + x] as number; n++ }
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / n
      const add = y + r + 1; const sub = y - r
      if (add < h) { sum += tmp[add * w + x] as number; n++ }
      if (sub >= 0) { sum -= tmp[sub * w + x] as number; n-- }
    }
  }
  return out
}

// ---------------------------------------------------------------- the transom

/**
 * Where the carving is, in world units: two panels in the wall at z = -20,
 * one either side of the paired posts at x = 10, from the lintel's top to the
 * transom's top rail. The texture holds panel A (south) in its upper half and
 * B in its lower.
 */
export const RANMA = { y0: 3.72, y1: 4.8, panels: [[5.06, 9.72], [10.28, 14.94]] as ReadonlyArray<readonly [number, number]> }

const RW = 1024; const RH = 256

/**
 * The openwork of pine and cranes, as one picture with its alpha (wood or
 * air) and its relief: the colour of bare cedar gone honey-grey, darker down
 * in the cuts, the grain running along the board; and a normal map of the
 * carving's relief. Drawn in world units, so the picture is true however
 * the texture's texels fall.
 */
export function ranmaTextures (seed: number): { map: CanvasTexture, normal: CanvasTexture } {
  // Drawn off the page's thread; until it comes, the openwork is all air.
  const W = RW; const H = RH * 2
  const d = drawn('ranma', [seed], { map: { w: W, h: H, fill: '' }, normal: { w: W, h: H, fill: 'rgb(128,128,255)' } }, () => ranmaPictures(seed))
  const map = tex(d.c.map, { repeat: false })
  const normal = tex(d.c.normal, { srgb: false, repeat: false })
  void d.ready.then(() => { map.needsUpdate = true; normal.needsUpdate = true })
  return { map, normal }
}

/** The carving's colour (with its alpha) and its normal map, as canvases (`ranmaTextures`). */
export function ranmaPictures (seed: number): { map: HTMLCanvasElement, normal: HTMLCanvasElement } {
  const r = makeRng(seed)
  const W = RW; const H = RH * 2
  const hc = canvas(W, H); const gc = canvas(W, H)
  const hx = hc.ctx; const gx = gc.ctx
  hx.fillStyle = '#000'; hx.fillRect(0, 0, W, H)
  gx.fillStyle = '#000'; gx.fillRect(0, 0, W, H)
  const { y0, y1 } = RANMA
  const sy = RH / (y1 - y0)

  // Each motif is drawn into the height picture, its grey its height (the pine's needles stand proud, the clouds lie back),
  // and its carved lines into the groove picture; both through each panel's window in turn.
  const draw = (fn: (h: Ctx, g: Ctx) => void) => {
    RANMA.panels.forEach(([x0, x1], k) => {
      const sx = W / (x1 - x0)
      for (const ctx of [hx, gx]) {
        ctx.save()
        ctx.beginPath(); ctx.rect(0, k * RH, W, RH); ctx.clip()
        // World (x, y) to the texture: x across, y up the wall to rows down the panel.
        ctx.setTransform(sx, 0, 0, -sy, -x0 * sx, k * RH + y1 * sy)
      }
      fn(hx, gx)
      hx.restore(); gx.restore()
    })
  }
  const grey = (v: number) => { const c = Math.round(clamp(v) * 255); return `rgb(${c},${c},${c})` }
  // Overlaps keep the higher: a crane's wing over a cloud.
  hx.globalCompositeOperation = 'lighten'

  // ---- the frame's lip: a thin border of wood all round each panel
  draw((h) => {
    h.fillStyle = grey(0.5)
    for (const [x0, x1] of RANMA.panels) {
      h.fillRect(x0, y0, x1 - x0, 0.025); h.fillRect(x0, y1 - 0.025, x1 - x0, 0.025)
      h.fillRect(x0, y0, 0.025, y1 - y0); h.fillRect(x1 - 0.025, y0, 0.025, y1 - y0)
    }
  })

  // ---- clouds: long streaming bands with curled heads, lying low in the relief
  const cloud = (h: Ctx, g: Ctx, pts: P[], w0: number, curls: Array<[number, number, number]>) => {
    h.fillStyle = grey(0.42)
    ribbon(h, pts, t => w0 * (0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, 0.08 + t * 1.1))), 14)
    for (const [cx, cy, rr] of curls) {
      h.beginPath(); h.arc(cx, cy, rr, 0, Math.PI * 2); h.fill()
      // The curl's spiral cut in.
      g.strokeStyle = '#fff'; g.lineWidth = 0.012
      g.beginPath()
      for (let a = 0; a < Math.PI * 3.2; a += 0.15) { const q = rr * (0.85 - a / (Math.PI * 4)); g.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q) }
      g.stroke()
    }
    g.strokeStyle = '#fff'; g.lineWidth = 0.01
    line(g, pts.map(([x, y]) => [x, y + w0 * 0.15] as P), 14)
    line(g, pts.map(([x, y]) => [x, y - w0 * 0.18] as P), 14)
  }
  /** Waves along the foot: a band, its crests curling over every so often. */
  const waves = (h: Ctx, g: Ctx, x0: number, x1: number) => {
    h.fillStyle = grey(0.5)
    h.fillRect(x0, y0, x1 - x0, 0.07)
    for (let x = x0 + 0.12; x < x1; x += 0.3) {
      const rr = 0.055 + 0.015 * Math.sin(x * 7)
      h.beginPath(); h.arc(x, y0 + 0.07, rr, 0, Math.PI * 2); h.fill()
      g.strokeStyle = '#fff'; g.lineWidth = 0.009
      g.beginPath()
      for (let a = 0; a < Math.PI * 2.6; a += 0.2) { const q = rr * (0.9 - a / (Math.PI * 3.4)); g.lineTo(x + Math.cos(a + 1) * q, y0 + 0.07 + Math.sin(a + 1) * q) }
      g.stroke()
    }
    g.lineWidth = 0.008
    line(g, [[x0, y0 + 0.035], [x1, y0 + 0.035]], 2)
  }
  draw((h, g) => {
    cloud(h, g, [[10.2, 3.95], [11.0, 4.0], [11.9, 3.9], [12.9, 3.97], [13.8, 3.9], [15.0, 3.96]], 0.15, [[11.0, 4.0, 0.08], [12.9, 3.97, 0.075], [14.55, 3.93, 0.07]])
    cloud(h, g, [[12.4, 4.82], [13.0, 4.7], [13.7, 4.74], [14.4, 4.66], [15.0, 4.7]], 0.13, [[13.05, 4.71, 0.07], [14.0, 4.71, 0.065]])
    cloud(h, g, [[10.2, 4.42], [10.6, 4.38], [11.05, 4.45]], 0.1, [[10.62, 4.39, 0.055]])
    cloud(h, g, [[7.6, 4.34], [8.3, 4.38], [9.0, 4.32], [9.8, 4.37]], 0.12, [[8.3, 4.38, 0.06], [9.35, 4.34, 0.055]])
    waves(h, g, 7.0, 9.8)
    waves(h, g, 10.2, 15.0)
    // The sun, low over the far clouds: a disc in a ring.
    h.fillStyle = grey(0.55)
    h.beginPath(); h.arc(14.25, 4.38, 0.17, 0, Math.PI * 2); h.fill()
    g.strokeStyle = '#fff'; g.lineWidth = 0.014
    g.beginPath(); g.arc(14.25, 4.38, 0.13, 0, Math.PI * 2); g.stroke()
  })

  // ---- the pine: a trunk from the rock at the lower left, twisting up, its branch sweeping right over the top into the next panel
  const trunk: P[] = [[5.45, 3.7], [5.72, 3.93], [5.58, 4.18], [5.92, 4.44], [6.55, 4.56], [7.35, 4.52], [8.25, 4.63], [9.15, 4.58], [9.9, 4.63], [10.7, 4.66], [11.4, 4.72], [11.95, 4.7]]
  const branch: P[] = [[5.78, 4.3], [6.3, 4.14], [6.95, 4.06], [7.55, 4.1], [8.0, 4.05]]
  const twig: P[] = [[5.7, 4.12], [5.4, 4.28], [5.2, 4.36]]
  const pads: Array<[number, number, number]> = [
    [5.32, 4.6, 0.3], [5.95, 4.64, 0.34], [6.75, 4.64, 0.36], [7.6, 4.66, 0.34], [8.45, 4.67, 0.32], [9.25, 4.66, 0.3],
    [10.45, 4.68, 0.27], [11.15, 4.7, 0.25], [11.75, 4.7, 0.17],
    [6.3, 4.2, 0.3], [7.05, 4.16, 0.32], [7.78, 4.15, 0.26], [8.2, 4.1, 0.16], [5.2, 4.42, 0.2],
    [6.35, 4.55, 0.22], [7.2, 4.53, 0.24], [8.05, 4.57, 0.22], [8.85, 4.55, 0.2]
  ]
  draw((h, g) => {
    // The rock it grows from, high in the relief, its faces cut in.
    h.fillStyle = grey(0.66)
    h.beginPath(); h.moveTo(5.0, y0)
    const rock: P[] = [[5.0, 3.98], [5.22, 4.02], [5.4, 3.9], [5.75, 3.86], [6.1, 3.95], [6.45, 3.84], [6.85, 3.8], [7.2, 3.76], [7.45, y0]]
    for (const p of smoothPath(rock, 6)) { h.lineTo(p[0], p[1]) }
    h.closePath(); h.fill()
    g.strokeStyle = '#fff'; g.lineWidth = 0.011
    line(g, [[5.15, 3.8], [5.35, 3.86], [5.5, 3.78]]); line(g, [[5.9, 3.76], [6.15, 3.86], [6.4, 3.78]]); line(g, [[6.6, 3.74], [6.85, 3.75]])
    h.fillStyle = grey(0.82)
    ribbon(h, trunk, t => lerp(0.26, 0.06, Math.pow(t, 0.7)), 18)
    ribbon(h, branch, t => lerp(0.11, 0.04, t), 14)
    ribbon(h, twig, t => lerp(0.07, 0.03, t), 10)
    // The bark: long cuts running with the trunk, broken here and there into plates, closer where it narrows.
    g.strokeStyle = '#fff'; g.lineWidth = 0.007
    const s = smoothPath(trunk, 18)
    for (const k of [-0.62, -0.3, 0.02, 0.34, 0.66]) {
      let run: P[] = []
      for (let i = 0; i < s.length - 1; i++) {
        const p = s[i] as P; const q = s[i + 1] as P
        const dx = q[0] - p[0]; const dy = q[1] - p[1]; const l = Math.hypot(dx, dy) || 1
        const wdt = lerp(0.26, 0.06, Math.pow(i / s.length, 0.7)) / 2
        const off = (k + 0.08 * Math.sin(i * 0.9 + k * 7)) * wdt
        run.push([p[0] - dy / l * off, p[1] + dx / l * off])
        if (r() < 0.04 || i === s.length - 2) { if (run.length > 2) { line(g, run, 2) } run = [] }
      }
    }
    // The needle pads: domed fans, each its own height, the needles cut in as lines radiating from the foot, the pad's edge cut round.
    for (const [cx, cy, rr] of pads) {
      h.fillStyle = grey(rand(r, 0.86, 1))
      h.beginPath()
      h.ellipse(cx, cy - rr * 0.06, rr, rr * 0.46, 0, 0, Math.PI)
      h.ellipse(cx, cy - rr * 0.06, rr, rr * 0.12, 0, Math.PI, Math.PI * 2)
      h.fill()
      g.strokeStyle = '#fff'; g.lineWidth = 0.006
      const n = Math.round(rr * 80)
      for (let i = 0; i <= n; i++) {
        const a = Math.PI * (0.05 + 0.9 * i / n)
        const fx = cx + Math.cos(a) * rr * 0.1; const fy = cy - rr * 0.16
        g.beginPath(); g.moveTo(fx, fy); g.lineTo(cx + Math.cos(a) * rr * 0.96, cy - rr * 0.06 + Math.sin(a) * rr * 0.44); g.stroke()
      }
      g.lineWidth = 0.012
      g.beginPath(); g.ellipse(cx, cy - rr * 0.06, rr * 1.0, rr * 0.46, 0, 0.02, Math.PI - 0.02); g.stroke()
      g.lineWidth = 0.009
      g.beginPath(); g.ellipse(cx, cy - rr * 0.06, rr * 0.6, rr * 0.27, 0, 0.2, Math.PI - 0.2); g.stroke()
    }
  })

  // ---- cranes: two flying toward the pine, one standing on the shore beneath it
  const crane = (h: Ctx, g: Ctx, cx: number, cy: number, s: number, dir: 1 | -1, pose: 'fly' | 'glide' | 'stand') => {
    h.fillStyle = grey(1)
    g.strokeStyle = '#fff'
    const X = (dx: number) => cx + dir * dx * s
    const Y = (dy: number) => cy + dy * s
    if (pose === 'stand') {
      // Body upright-ish, the folded wings a bustle at the tail, the neck an S, legs to the ground.
      h.beginPath(); h.ellipse(cx, cy, 0.15 * s, 0.085 * s, dir * -0.35, 0, Math.PI * 2); h.fill()
      ribbon(h, [[X(-0.12), Y(-0.02)], [X(-0.22), Y(-0.07)], [X(-0.27), Y(-0.04)]], t => lerp(0.09, 0.03, t) * s)
      ribbon(h, [[X(0.1), Y(0.04)], [X(0.15), Y(0.17)], [X(0.1), Y(0.3)], [X(0.15), Y(0.4)]], t => lerp(0.05, 0.028, t) * s)
      h.beginPath(); h.arc(X(0.16), Y(0.41), 0.027 * s, 0, Math.PI * 2); h.fill()
      ribbon(h, [[X(0.17), Y(0.415)], [X(0.29), Y(0.395)]], t => lerp(0.022, 0.004, t) * s)
      for (const lx of [-0.02, 0.04]) { ribbon(h, [[X(lx), Y(-0.05)], [X(lx + 0.01), Y(-0.25)], [X(lx), Y((y0 + 0.06 - cy) / s)]], () => 0.016 * s) }
      g.lineWidth = 0.006
      for (let i = 0; i < 6; i++) { line(g, [[X(-0.08 + i * 0.03), Y(0.05)], [X(-0.14 + i * 0.025), Y(-0.03)], [X(-0.24 + i * 0.012), Y(-0.06)]]) }
      return
    }
    // In flight: the body, the neck straight out, the legs trailing, and the wings in feathers.
    h.beginPath(); h.ellipse(cx, cy, 0.17 * s, 0.065 * s, dir * 0.06, 0, Math.PI * 2); h.fill()
    ribbon(h, [[X(0.12), Y(0.02)], [X(0.28), Y(0.07)], [X(0.42), Y(0.08)]], t => lerp(0.045, 0.026, t) * s)
    h.beginPath(); h.arc(X(0.44), Y(0.085), 0.03 * s, 0, Math.PI * 2); h.fill()
    ribbon(h, [[X(0.46), Y(0.085)], [X(0.57), Y(0.07)]], t => lerp(0.022, 0.004, t) * s)
    for (const ly of [-0.015, 0.012]) { ribbon(h, [[X(-0.12), Y(ly)], [X(-0.3), Y(ly - 0.03)], [X(-0.47), Y(ly - 0.05)]], t => lerp(0.016, 0.01, t) * s) }
    // The tail, short and fanned.
    ribbon(h, [[X(-0.14), Y(0.0)], [X(-0.24), Y(0.02)]], t => lerp(0.06, 0.08, t) * s)
    const wing = (up: number, len: number, k: number) => {
      // `up` is the wing's angle from straight ahead, upward positive: the arm out to the wrist, the primaries fanned from it.
      const sx = X(0.02); const syy = Y(0.03)
      const wx = sx + Math.cos(up) * 0.22 * s * dir; const wy = syy + Math.sin(up) * 0.22 * s
      h.beginPath(); h.moveTo(X(-0.1), Y(0.0)); h.lineTo(X(0.1), Y(0.04)); h.lineTo(wx + dir * 0.05 * s, wy); h.lineTo(wx - dir * 0.08 * s, wy - 0.02 * s); h.closePath(); h.fill()
      for (let i = 0; i < 8; i++) {
        const a = up + (i - 3.5) * 0.16 * k
        const L = len * s * (0.8 + 0.25 * Math.sin(Math.PI * i / 7))
        const tip: P = [wx + Math.cos(a) * L * dir, wy + Math.sin(a) * L]
        ribbon(h, [[wx, wy], [(wx + tip[0]) / 2, (wy + tip[1]) / 2 + 0.01 * s], tip], t => lerp(0.07, 0.022, t) * s, 8)
        g.lineWidth = 0.005
        line(g, [[wx, wy], [(wx + tip[0]) / 2, (wy + tip[1]) / 2 + 0.01 * s], [lerp(wx, tip[0], 0.9), lerp(wy, tip[1], 0.9)]], 6)
      }
    }
    if (pose === 'fly') { wing(1.95, 0.42, 1); wing(2.35, 0.36, 0.8) } else { wing(2.75, 0.4, 0.7); wing(0.35 + Math.PI, 0.3, 0.6) }
    g.lineWidth = 0.006
    line(g, [[X(0.12), Y(0.0)], [X(-0.12), Y(-0.01)]])
  }
  draw((h, g) => {
    crane(h, g, 12.1, 4.3, 1.35, -1, 'fly')
    crane(h, g, 13.6, 4.42, 1.0, -1, 'glide')
    crane(h, g, 8.7, 4.02, 1.05, 1, 'stand')
  })
  hx.globalCompositeOperation = 'source-over'

  // ---- from the pictures, the relief and the colour
  const hd = hx.getImageData(0, 0, W, H).data; const gd = gx.getImageData(0, 0, W, H).data
  const n = W * H
  const hh = new Float32Array(n); const mask = new Float32Array(n); const groove = new Float32Array(n)
  for (let i = 0; i < n; i++) { hh[i] = (hd[i * 4] as number) / 255; mask[i] = hh[i] as number > 0.1 ? 1 : 0; groove[i] = (gd[i * 4] as number) / 255 }
  // Rounded into the cuts: the edges fall away.
  const soft = blur(blur(mask, W, H, 3), W, H, 2)
  const gsoft = blur(groove, W, H, 1)
  const height = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const m = mask[i] as number
    height[i] = m * ((hh[i] as number) * (0.35 + 0.65 * smooth(0.25, 0.95, soft[i] as number)) - 0.28 * (gsoft[i] as number))
  }
  const out = canvas(W, H)
  const img = out.ctx.createImageData(W, H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x
      const m = mask[i] as number
      const ht = height[i] as number
      // Grain along the board (x), with a slow wave; the cut faces and grooves darker, the high places rubbed paler.
      const grain = 0.9 + 0.07 * noise3(x * 0.012, y * 0.6, 0.5, seed) + 0.04 * fbm3(x * 0.004, y * 0.05, 1.3, 3, seed + 7)
      const k = grain * (0.52 + 0.55 * clamp(ht)) * (1 - 0.35 * (gsoft[i] as number))
      img.data[i * 4] = clamp(0.76 * k) * 255
      img.data[i * 4 + 1] = clamp(0.66 * k) * 255
      img.data[i * 4 + 2] = clamp(0.52 * k) * 255
      img.data[i * 4 + 3] = m > 0.5 ? 255 : 0
    }
  }
  out.ctx.putImageData(img, 0, 0)
  return { map: out.c, normal: normalFromHeight(height, W, H, 7) }
}

/** The light of the next room seen through the transom: its ceiling of boards going away above, its upper wall paler below. */
export function beyondTexture (seed: number): CanvasTexture {
  const r = makeRng(seed)
  const W = 256; const H = 64
  const { c, ctx } = canvas(W, H)
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, '#5c4a3a'); g.addColorStop(0.45, '#8a7560'); g.addColorStop(0.7, '#cfc1a8'); g.addColorStop(1, '#e2d6c0')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
  // The ceiling's battens, crossing the view; the far wall's rail.
  ctx.strokeStyle = 'rgba(40,30,22,0.45)'
  for (let y = 4; y < H * 0.5; y += rand(r, 5, 8)) { ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y + rand(r, -1, 1)); ctx.stroke() }
  ctx.fillStyle = 'rgba(60,46,34,0.5)'; ctx.fillRect(0, H * 0.58, W, 2)
  // Brighter toward the south, where that room's shoji are.
  const s = ctx.createLinearGradient(0, 0, W, 0)
  s.addColorStop(0, 'rgba(255,248,235,0.35)'); s.addColorStop(0.6, 'rgba(255,248,235,0)')
  ctx.fillStyle = s; ctx.fillRect(0, 0, W, H)
  return tex(c, { repeat: false })
}

// ---------------------------------------------------------------- the fusuma

/** The face of one fusuma in the landscape, in world units: width and height of its paper. */
export const FACE = { w: 2.43, h: 4.37 }
const SWATCH_PX = 64
/** The part of the landscape's texture (from v = 0) that is plain paper: the strip under the painting. */
export const SANSUI_PLAIN = SWATCH_PX / (640 + SWATCH_PX)

/**
 * An ink landscape (山水) on cream torinoko, run across the four fusuma under
 * the transom, left to right as the room sees them, each a quarter of the
 * picture: a rocky point with two pines; a crag with a waterfall in mist; open
 * water with a boat drawn up; far mountains, geese, the painter's name and his
 * red seal. Most of it is paper: the mist and the water are left empty. The
 * paper is darker at its foot, where feet and brooms touch it, and greyed
 * where hands slide the doors, by the pulls (`pulls`: each quarter's pull, -1
 * at its left edge or 1 at its right).
 */
export function sansuiTexture (seed: number, pulls: number[]): CanvasTexture {
  const r = makeRng(seed)
  const W = 1664; const PH = 640; const H = PH + SWATCH_PX
  const { c, ctx } = canvas(W, H)
  const UW = FACE.w * 4; const UH = FACE.h
  const kx = W / UW; const ky = PH / UH
  // Under the painting, a strip of the same paper left plain: the doors' backs, which the altar room sees, take it.
  ctx.fillStyle = '#e9dfc8'; ctx.fillRect(0, PH, W, SWATCH_PX)
  // Units: X across all four (0..9.72), Y down from the top (0..4.37).
  ctx.setTransform(kx, 0, 0, ky, 0, 0)
  ctx.fillStyle = '#ebe1c9'; ctx.fillRect(0, 0, UW, UH)
  // The paper's own cloud: fibres and a faint mottle.
  ctx.globalAlpha = 0.05
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = r() < 0.5 ? '#fff8ea' : '#bfae8c'
    const x = r() * UW; const y = r() * UH
    ctx.fillRect(x, y, rand(r, 0.01, 0.05), rand(r, 0.002, 0.006))
  }
  ctx.globalAlpha = 1
  const ink = (a: number) => `rgba(24,22,20,${a})`
  const paper = (a: number) => `rgba(235,225,201,${a})`

  /** A range of mountains: its ridge from noise over x0..x1, at `base` Y, peaks up to `rise`, inked `a` at the ridge and fading down into mist over `fade`. */
  const range = (x0: number, x1: number, base: number, rise: number, a: number, fade: number, s: number, peaks: Array<[number, number, number]> = []) => {
    // The range tapers into the mist at either end, its ink with it.
    const env = (x: number) => smooth(x0, x0 + Math.min(0.6, (x1 - x0) / 3), x) * (1 - smooth(x1 - Math.min(0.6, (x1 - x0) / 3), x1, x))
    const ridge = (x: number) => {
      let y = base - rise * (0.35 + 0.35 * fbm3(x * 0.9, s, 0.3, 4, seed + s * 13) + 0.1 * Math.sin(x * 2.1 + s))
      for (const [px, pw, ph] of peaks) { y -= ph * Math.exp(-(((x - px) / pw) ** 2)) }
      return lerp(base, y, 0.3 + 0.7 * env(x))
    }
    ctx.save()
    ctx.filter = `blur(${(0.012 * kx).toFixed(1)}px)`
    for (let x = x0; x < x1; x += 0.012) {
      const y = ridge(x)
      const g = ctx.createLinearGradient(0, y, 0, y + fade)
      const e = env(x)
      g.addColorStop(0, ink(a * e)); g.addColorStop(0.25, ink(a * 0.7 * e)); g.addColorStop(1, ink(0))
      ctx.fillStyle = g
      ctx.fillRect(x, y, 0.014, fade)
    }
    ctx.restore()
    // Texture strokes (皴) down the slopes, denser near the ridge.
    ctx.lineCap = 'round'
    for (let i = 0; i < (x1 - x0) * 60 * a; i++) {
      const x = rand(r, x0, x1); const y = ridge(x) + Math.pow(r(), 2) * fade * 0.6
      const slope = (ridge(x + 0.02) - ridge(x - 0.02)) / 0.04
      ctx.strokeStyle = ink(a * env(x) * rand(r, 0.5, 1.1))
      ctx.lineWidth = rand(r, 0.004, 0.012)
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rand(r, -0.02, 0.02) - slope * 0.02, y + rand(r, 0.03, 0.09)); ctx.stroke()
    }
    return ridge
  }
  const mist = (y: number, h: number, a = 1) => {
    const g = ctx.createLinearGradient(0, y - h, 0, y + h)
    g.addColorStop(0, paper(0)); g.addColorStop(0.5, paper(a)); g.addColorStop(1, paper(0))
    ctx.fillStyle = g; ctx.fillRect(0, y - h, UW, h * 2)
  }

  // Far: a pale range across the right half and a far peak behind the crag.
  range(4.2, 9.72, 2.25, 0.75, 0.16, 0.55, 1, [[8.2, 0.5, 0.35], [6.0, 0.35, 0.18]])
  range(1.8, 4.6, 2.0, 0.6, 0.14, 0.5, 2, [[3.2, 0.3, 0.5]])
  mist(2.35, 0.25)
  // Middle: the crag with its waterfall, the far shore's low hills.
  const crag = range(2.1, 5.0, 3.05, 0.9, 0.42, 0.9, 3, [[3.55, 0.28, 0.85], [2.75, 0.3, 0.35]])
  range(6.6, 9.72, 3.2, 0.32, 0.3, 0.35, 4, [[8.9, 0.4, 0.12]])
  // The fall: a thread of paper left in the crag, wavering, lost in the mist below.
  ctx.save()
  ctx.filter = `blur(${(0.006 * kx).toFixed(1)}px)`
  for (let y = crag(3.62) + 0.25; y < 3.3; y += 0.01) {
    const w = 0.035 + 0.02 * Math.sin(y * 9)
    ctx.fillStyle = paper(0.95)
    ctx.fillRect(3.62 + 0.03 * Math.sin(y * 5) - w / 2, y, w, 0.012)
  }
  ctx.restore()
  mist(3.15, 0.3, 0.95)
  // Near: the rocky point at the left, dark, its foot in the water; the wash lighter in its hollows.
  range(-0.6, 2.3, 3.95, 0.5, 0.75, 0.8, 5, [[0.35, 0.7, 0.55], [1.0, 0.3, 0.12]])
  mist(3.98, 0.08, 0.9)
  // Two pines on the point: dry-brush trunks leaning out over the water, needles in fans.
  const pine = (base: P, pts: P[], w: number, clusters: P[]) => {
    // The trunk in dry brush: several passes, each a little off, the bark's scales dabbed on.
    for (let k = 0; k < 6; k++) {
      ctx.fillStyle = ink(rand(r, 0.25, 0.5))
      const off = (k - 2.5) * w * 0.12
      ribbon(ctx, [base, ...pts].map(([x, y]) => [x + off * 0.5, y + off * 0.15] as P), t => w * lerp(1.15, 0.35, t) * rand(r, 0.55, 0.85), 10)
    }
    const sp = smoothPath([base, ...pts], 10)
    for (let i = 0; i < sp.length; i += 3) {
      const p = sp[i] as P
      ctx.fillStyle = ink(rand(r, 0.5, 0.8))
      ctx.beginPath(); ctx.ellipse(p[0] + rand(r, -w / 3, w / 3), p[1], w * 0.2, w * 0.1, rand(r, -0.5, 0.5), 0, Math.PI * 2); ctx.fill()
    }
    // The needles: a pale wash under each cluster, then strokes fanned from it, darkest at the top.
    ctx.lineCap = 'round'
    for (const [cx, cy] of clusters) {
      ctx.save()
      ctx.filter = `blur(${(0.03 * kx).toFixed(1)}px)`
      ctx.fillStyle = ink(0.28)
      ctx.beginPath(); ctx.ellipse(cx, cy - 0.02, 0.2, 0.07, 0, 0, Math.PI * 2); ctx.fill()
      ctx.restore()
      for (let i = 0; i < 70; i++) {
        const a = rand(r, -Math.PI * 0.97, -Math.PI * 0.03)
        const L = rand(r, 0.06, 0.15)
        const sx = cx + rand(r, -0.07, 0.07); const sy = cy + rand(r, -0.01, 0.03)
        ctx.strokeStyle = ink(rand(r, 0.45, 0.9)); ctx.lineWidth = rand(r, 0.004, 0.009)
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(a) * L * 1.5, sy + Math.sin(a) * L * 0.6); ctx.stroke()
      }
    }
  }
  pine([0.55, 3.12], [[0.62, 2.7], [0.85, 2.35], [1.3, 2.1], [1.75, 2.05]], 0.07, [[0.8, 2.4], [1.15, 2.15], [1.55, 2.08], [1.85, 2.1], [0.6, 2.75]])
  pine([0.95, 3.2], [[1.0, 2.95], [1.25, 2.78], [1.6, 2.72]], 0.045, [[1.25, 2.8], [1.55, 2.73]])
  // Reeds at the water's edge, and the water's few lines.
  for (let i = 0; i < 26; i++) {
    const x = rand(r, 1.4, 2.3); const y = rand(r, 3.75, 3.95)
    ctx.strokeStyle = ink(rand(r, 0.3, 0.6)); ctx.lineWidth = 0.005
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 0.02, y - 0.08, x + rand(r, 0.02, 0.06), y - rand(r, 0.12, 0.22)); ctx.stroke()
  }
  ctx.strokeStyle = ink(0.18); ctx.lineWidth = 0.005
  for (let i = 0; i < 14; i++) { const x = rand(r, 2.2, 8.5); const y = rand(r, 3.45, 3.95); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rand(r, 0.1, 0.35), y + rand(r, -0.005, 0.005)); ctx.stroke() }
  // A boat drawn up by the far shore, nobody in it, its pole leaning.
  ctx.fillStyle = ink(0.7)
  ctx.beginPath(); ctx.moveTo(6.05, 3.42); ctx.quadraticCurveTo(6.25, 3.47, 6.48, 3.41); ctx.lineTo(6.44, 3.44); ctx.quadraticCurveTo(6.25, 3.5, 6.08, 3.445); ctx.closePath(); ctx.fill()
  ctx.strokeStyle = ink(0.6); ctx.lineWidth = 0.006
  ctx.beginPath(); ctx.moveTo(6.3, 3.45); ctx.lineTo(6.42, 3.05); ctx.stroke()
  // Geese going over, small.
  ctx.lineWidth = 0.007
  for (let i = 0; i < 6; i++) {
    const x = 7.1 + i * 0.16 + rand(r, -0.02, 0.02); const y = 0.95 + i * 0.07 + rand(r, -0.02, 0.02)
    ctx.strokeStyle = ink(0.55)
    ctx.beginPath(); ctx.moveTo(x - 0.035, y - 0.012); ctx.quadraticCurveTo(x - 0.01, y - 0.004, x, y + 0.006); ctx.quadraticCurveTo(x + 0.012, y - 0.006, x + 0.04, y - 0.014); ctx.stroke()
  }
  // The painter's name and his seal, down the right edge of the last door. Invented: 翠石.
  const sx = 9.45
  if (hasJapaneseFont()) {
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = ink(0.82)
    ctx.font = `${Math.round(0.14 * ky)}px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif`
    ctx.textAlign = 'center'; ctx.textBaseline = 'top'
    ;['翠', '石', '写'].forEach((ch, i) => ctx.fillText(ch, sx * kx, (2.55 + i * 0.16) * ky))
    ctx.restore()
  } else {
    ctx.strokeStyle = ink(0.8); ctx.lineWidth = 0.012
    for (let i = 0; i < 3; i++) { const y = 2.6 + i * 0.16; ctx.beginPath(); ctx.moveTo(sx - 0.05, y); ctx.lineTo(sx + 0.05, y + 0.02); ctx.moveTo(sx, y - 0.04); ctx.lineTo(sx - 0.01, y + 0.08); ctx.stroke() }
  }
  ctx.fillStyle = 'rgba(176,42,30,0.85)'
  ctx.fillRect(sx - 0.06, 3.07, 0.12, 0.12)
  ctx.fillStyle = paper(0.9)
  for (let i = 0; i < 9; i++) { ctx.fillRect(sx - 0.045 + rand(r, 0, 0.07), 3.085 + rand(r, 0, 0.08), rand(r, 0.01, 0.04), 0.008) }

  // Age: yellower and dustier toward the foot, foxing here and there, grey where hands slide each door.
  const foot = ctx.createLinearGradient(0, UH * 0.82, 0, UH)
  foot.addColorStop(0, 'rgba(120,96,60,0)'); foot.addColorStop(1, 'rgba(120,96,60,0.22)')
  ctx.fillStyle = foot; ctx.fillRect(0, UH * 0.82, UW, UH * 0.18)
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = `rgba(150,110,60,${rand(r, 0.04, 0.12)})`
    ctx.beginPath(); ctx.arc(r() * UW, r() * UH, rand(r, 0.004, 0.018), 0, Math.PI * 2); ctx.fill()
  }
  ctx.save()
  ctx.filter = `blur(${(0.05 * kx).toFixed(1)}px)`
  pulls.forEach((side, q) => {
    const px = q * FACE.w + FACE.w / 2 + side * (FACE.w / 2 - 0.3)
    ctx.fillStyle = 'rgba(90,72,50,0.13)'
    ctx.beginPath(); ctx.ellipse(px, UH - 1.95, 0.14, 0.32, 0, 0, Math.PI * 2); ctx.fill()
  })
  ctx.restore()
  // Where one door meets the next, the picture is carried over: but each paper was hung by hand, and the seams darken a little.
  ctx.fillStyle = 'rgba(110,90,60,0.12)'
  for (let q = 1; q < 4; q++) { ctx.fillRect(q * FACE.w - 0.01, 0, 0.02, UH) }
  return tex(c, { repeat: false, aniso: 8 })
}

/**
 * Karakami (唐紙): a pale putty paper block-printed in mica with the
 * rising-steam lines (立涌), one tile of two columns, 0.6 units square. The map,
 * and the roughness: the mica is glossier than the paper, so the pattern
 * shows when the light rakes across it.
 */
export function karakamiTextures (seed: number): { map: CanvasTexture, rough: CanvasTexture } {
  const r = makeRng(seed)
  const W = 256
  const a = canvas(W, W); const b = canvas(W, W)
  a.ctx.fillStyle = '#ddd2b9'; a.ctx.fillRect(0, 0, W, W)
  b.ctx.fillStyle = '#d8d8d8'; b.ctx.fillRect(0, 0, W, W)
  // The paper's fibres.
  for (let i = 0; i < 900; i++) {
    a.ctx.fillStyle = r() < 0.5 ? 'rgba(255,250,236,0.07)' : 'rgba(150,130,100,0.06)'
    a.ctx.fillRect(r() * W, r() * W, rand(r, 2, 8), 1)
  }
  // Two columns of rising steam: pairs of curves swelling apart and drawing together, twice up the tile.
  const col = W / 2
  const P = W / 2
  for (const ctx of [a.ctx, b.ctx]) {
    ctx.fillStyle = ctx === a.ctx ? 'rgba(238,231,212,0.75)' : '#6a6a6a'
    for (let k = 0; k < 2; k++) {
      const cx = (k + 0.5) * col
      for (const s of [-1, 1]) {
        ctx.beginPath()
        for (let y = -2; y <= W + 2; y += 2) {
          const d = col * (0.24 + 0.12 * Math.cos(2 * Math.PI * y / P + (k ? Math.PI : 0)))
          const x = cx + s * d
          if (y === -2) { ctx.moveTo(x - 4, y) } else { ctx.lineTo(x - 4, y) }
        }
        for (let y = W + 2; y >= -2; y -= 2) {
          const d = col * (0.24 + 0.12 * Math.cos(2 * Math.PI * y / P + (k ? Math.PI : 0)))
          ctx.lineTo(cx + s * d + 4, y)
        }
        ctx.closePath(); ctx.fill()
      }
    }
  }
  // Mica is uneven: printed by hand from a block, it lies thick in places and skips in others.
  a.ctx.globalCompositeOperation = 'multiply'
  for (let i = 0; i < 60; i++) {
    a.ctx.fillStyle = `rgba(200,190,170,${rand(r, 0.05, 0.15)})`
    a.ctx.beginPath(); a.ctx.arc(r() * W, r() * W, rand(r, 4, 14), 0, Math.PI * 2); a.ctx.fill()
  }
  a.ctx.globalCompositeOperation = 'source-over'
  const map = tex(a.c)
  const rough = tex(b.c, { srgb: false })
  return { map, rough }
}

// ---------------------------------------------------------------- the certificate

/**
 * A certificate of a prize at a bonsai show, in its frame: the frame's gilt
 * moulding in the picture's border, the paper inside with its printed border
 * of phoenix and clouds, the title and the text in columns, the date in the
 * era's years (昭和五十九年, 1984), the society's red seal. The names are
 * invented. Front only: the frame's sides take the border's colour.
 */
export function shojoTexture (seed: number): CanvasTexture {
  const r = makeRng(seed)
  const W = 512; const H = 384
  const { c, ctx } = canvas(W, H)
  // The frame: dark wood with a gilt inner lip.
  ctx.fillStyle = '#3a2a1c'; ctx.fillRect(0, 0, W, H)
  const F = 30
  const gilt = ctx.createLinearGradient(0, 0, W, H)
  gilt.addColorStop(0, '#b89848'); gilt.addColorStop(0.5, '#e0c878'); gilt.addColorStop(1, '#a08038')
  ctx.fillStyle = gilt; ctx.fillRect(F - 8, F - 8, W - 2 * F + 16, H - 2 * F + 16)
  // The paper, a little yellowed.
  ctx.fillStyle = '#f1ead8'; ctx.fillRect(F, F, W - 2 * F, H - 2 * F)
  // Its printed border: a band of gold with small cloud scrolls.
  ctx.strokeStyle = 'rgba(176,140,70,0.9)'; ctx.lineWidth = 2
  ctx.strokeRect(F + 12, F + 12, W - 2 * F - 24, H - 2 * F - 24)
  ctx.lineWidth = 1
  ctx.strokeRect(F + 22, F + 22, W - 2 * F - 44, H - 2 * F - 44)
  for (let x = F + 18; x < W - F - 18; x += 14) {
    for (const y of [F + 17, H - F - 17]) { ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 1.5); ctx.stroke() }
  }
  for (let y = F + 18; y < H - F - 18; y += 14) {
    for (const x of [F + 17, W - F - 17]) { ctx.beginPath(); ctx.arc(x, y, 4, Math.PI, Math.PI * 2.5); ctx.stroke() }
  }
  // The text: vertical columns from the right. Greeked where the system has no Japanese face.
  const cols = [
    { s: '賞状', size: 40, x: W - F - 60, y: F + 48, gap: 52 },
    { s: '特選', size: 22, x: W - F - 112, y: F + 50, gap: 26 },
    { s: '黒松　銘　磯の翁', size: 17, x: W - F - 148, y: F + 50, gap: 20 },
    { s: '右は第十二回東山盆栽展において', size: 15, x: W - F - 190, y: F + 50, gap: 17 },
    { s: '頭書の成績を収められました', size: 15, x: W - F - 214, y: F + 50, gap: 17 },
    { s: 'よってここに之を賞します', size: 15, x: W - F - 238, y: F + 50, gap: 17 },
    { s: '昭和五十九年十一月三日', size: 14, x: W - F - 290, y: F + 70, gap: 16 },
    { s: '東山盆栽会　会長　北村良平', size: 15, x: W - F - 326, y: F + 70, gap: 17 }
  ]
  ctx.fillStyle = '#1e1a16'
  if (hasJapaneseFont()) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'top'
    for (const t of cols) {
      ctx.font = `${t.size}px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif`
      ;[...t.s].forEach((ch, i) => ctx.fillText(ch, t.x, t.y + i * t.gap))
    }
  } else {
    for (const t of cols) {
      for (let i = 0; i < t.s.length; i++) {
        if (t.s[i] === '　') { continue }
        const x = t.x; const y = t.y + i * t.gap
        ctx.lineWidth = Math.max(1, t.size / 12); ctx.strokeStyle = '#1e1a16'
        for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(x - t.size * 0.4, y + rand(r, 2, t.size - 2)); ctx.lineTo(x + t.size * 0.4, y + rand(r, 2, t.size - 2)); ctx.stroke() }
        ctx.beginPath(); ctx.moveTo(x + rand(r, -4, 4), y + 1); ctx.lineTo(x + rand(r, -4, 4), y + t.size - 2); ctx.stroke()
      }
    }
  }
  // The society's seal over the name.
  ctx.fillStyle = 'rgba(190,40,30,0.8)'
  ctx.fillRect(W - F - 344, F + 260, 30, 30)
  ctx.fillStyle = 'rgba(241,234,216,0.85)'
  for (let i = 0; i < 6; i++) { ctx.fillRect(W - F - 340 + rand(r, 0, 20), F + 264 + rand(r, 0, 20), rand(r, 3, 9), 2) }
  // Age: foxing, and the paper browner at its edges behind the glass.
  for (let i = 0; i < 30; i++) {
    ctx.fillStyle = `rgba(160,120,60,${rand(r, 0.05, 0.14)})`
    ctx.beginPath(); ctx.arc(F + r() * (W - 2 * F), F + r() * (H - 2 * F), rand(r, 1, 3), 0, Math.PI * 2); ctx.fill()
  }
  const edge = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.6)
  edge.addColorStop(0, 'rgba(150,120,70,0)'); edge.addColorStop(1, 'rgba(150,120,70,0.18)')
  ctx.fillStyle = edge; ctx.fillRect(F, F, W - 2 * F, H - 2 * F)
  return tex(c, { repeat: false })
}

// ---------------------------------------------------------------- the kotatsu's quilt

/**
 * The kotatsu quilt (こたつ布団), printed cotton of about 1980: big round
 * flowers in cream and ochre with brown leaves on a rust ground, quilted in
 * a diamond lattice so each diamond puffs a little. One tile, about 0.8 units
 * square; the map and the normal of the quilting.
 */
export function quiltTextures (seed: number): { map: CanvasTexture, normal: CanvasTexture } {
  const r = makeRng(seed)
  const W = 256
  const { c, ctx } = canvas(W, W)
  ctx.fillStyle = '#7d3a24'; ctx.fillRect(0, 0, W, W)
  // A smaller print in the ground: dots of a darker red.
  ctx.fillStyle = 'rgba(90,30,20,0.5)'
  for (let i = 0; i < 160; i++) { ctx.beginPath(); ctx.arc(r() * W, r() * W, rand(r, 1, 2.5), 0, Math.PI * 2); ctx.fill() }
  // Flowers: two whole and their wrapped neighbours, so the tile repeats.
  const flower = (cx: number, cy: number, R: number, petal: string, heart: string) => {
    for (const ox of [-W, 0, W]) {
      for (const oy of [-W, 0, W]) {
        const x = cx + ox; const y = cy + oy
        if (x < -R * 1.6 || x > W + R * 1.6 || y < -R * 1.6 || y > W + R * 1.6) { continue }
        // Leaves first, behind.
        ctx.fillStyle = '#4a3a22'
        for (let k = 0; k < 3; k++) {
          const a = k * 2.1 + 0.4
          ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * R * 1.05, y + Math.sin(a) * R * 1.05, R * 0.55, R * 0.22, a, 0, Math.PI * 2); ctx.fill()
        }
        ctx.fillStyle = petal
        for (let k = 0; k < 8; k++) {
          const a = k * Math.PI / 4
          ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * R * 0.55, y + Math.sin(a) * R * 0.55, R * 0.48, R * 0.3, a, 0, Math.PI * 2); ctx.fill()
        }
        ctx.fillStyle = heart
        ctx.beginPath(); ctx.arc(x, y, R * 0.3, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = 'rgba(60,30,10,0.35)'
        for (let k = 0; k < 10; k++) { ctx.beginPath(); ctx.arc(x + rand(r, -R * 0.2, R * 0.2), y + rand(r, -R * 0.2, R * 0.2), 1.2, 0, Math.PI * 2); ctx.fill() }
      }
    }
  }
  flower(64, 70, 30, '#d6c29a', '#b07a2c')
  flower(190, 182, 25, '#c4924a', '#7a421c')
  flower(204, 44, 13, '#d6c29a', '#b07a2c')
  flower(110, 200, 11, '#c4924a', '#7a421c')
  // The quilting: stitched lines in a diamond lattice, each line a run of stitches.
  const height = new Float32Array(W * W)
  const S = W / 4
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const u = ((x + y) % S) / S; const v = (((x - y) % S) + S) % S / S
      const puff = Math.sin(Math.PI * u) * Math.sin(Math.PI * v)
      height[y * W + x] = Math.pow(puff, 0.6)
    }
  }
  ctx.strokeStyle = 'rgba(50,20,10,0.45)'; ctx.lineWidth = 1; ctx.setLineDash([3, 2])
  for (let k = -W; k < 2 * W; k += S) {
    ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k + W, W); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(k, W); ctx.lineTo(k + W, 0); ctx.stroke()
  }
  ctx.setLineDash([])
  // The puffs catch the light, the stitched lines lie in shade.
  const img = ctx.getImageData(0, 0, W, W)
  for (let i = 0; i < W * W; i++) {
    const k = 0.78 + 0.28 * (height[i] as number)
    img.data[i * 4] = clamp((img.data[i * 4] as number) * k / 255) * 255
    img.data[i * 4 + 1] = clamp((img.data[i * 4 + 1] as number) * k / 255) * 255
    img.data[i * 4 + 2] = clamp((img.data[i * 4 + 2] as number) * k / 255) * 255
  }
  ctx.putImageData(img, 0, 0)
  return { map: tex(c), normal: tex(normalFromHeight(height, W, W, 2.5), { srgb: false }) }
}


