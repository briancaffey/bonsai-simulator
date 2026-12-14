// The guests' hall's things, as shapes and pictures (toritsugi.ts places
// them; genkan.ts borrows the slipper and the shoe). From what such things
// were in a country house about 1985:
//
// - The two-fold screen (二曲屏風): two panels of paper on a light frame
//   joined by paper hinges, a black lacquered edge round the whole, a narrow
//   border of brocade, gilt corner fittings. Ink bamboo on it (墨竹): culms
//   brushed in one stroke a joint, a dark hook at each node, leaves pressed
//   down from the base and lifted off to a point, the near ones black, the
//   far ones pale; much of it left empty.
// - A framed calligraphy over the lintel (扁額): four large characters on
//   old paper, read right to left, a signature and two seals.
// - The black telephone (黒電話, the 600 type of the 1960s to 80s): a heavy
//   body with a sloped front, a dial of ten holes over a white number ring, a
//   chrome finger stop, the handset across its cradle and a coiled cord.
// - A camellia (藪椿) as tea people put it in a bamboo vase: one flower not
//   quite open, its petals rounded and overlapping in a cup round a column of
//   yellow-tipped stamens, the leaves thick, dark and glossy, finely toothed.
//   In summer a rose of Sharon (木槿), white with a red eye; in autumn a
//   balloon flower (桔梗) with its bud.
// - The vase (竹花入): a length of madake cut so a node is its floor, a
//   window cut in the front above the middle node (一重切), the skin smoked
//   brown, a crack down the back that has opened and been left.

import {
  BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Matrix4, Path, Shape, ShapeGeometry, Vector3, type CanvasTexture
} from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { makeRng, noise3, type Rng } from './rng'
import { canvas, tex, hasJapaneseFont } from './textures'
import { merge, at, lathe, tube, tint, surface as skin, type Part } from './roomParts'

type RGB = [number, number, number]

// ---------------------------------------------------------------- the atlas

/** Where each picture lies in the hall's one texture, in pixels of a 1024 square (x, y, w, h; y down). */
export const ATLAS = {
  size: 1024,
  /** The screen's two panels side by side, each 300 by 656, the brocade border inside each. */
  paint: [0, 0, 600, 656] as const,
  back: [624, 0, 400, 180] as const,
  lace: [624, 196, 400, 400] as const,
  board: [0, 672, 672, 252] as const,
  book: [688, 612, 160, 220] as const,
  yellow: [688, 840, 160, 150] as const,
  note: [864, 612, 150, 196] as const,
  edge: [864, 816, 150, 24] as const,
  cloth: [864, 848, 150, 150] as const
}
type Region = readonly [number, number, number, number]

/** A texture coordinate inside a region: u, v from 0 to 1 across it (v up). */
export const inRegion = (r: Region, u: number, v: number): [number, number] =>
  [(r[0] + u * r[2]) / ATLAS.size, 1 - (r[1] + (1 - v) * r[3]) / ATLAS.size]

/** Re-map a geometry's 0..1 texture coordinates into a region of the atlas. */
export function toRegion (geo: BufferGeometry, r: Region, fn?: (u: number, v: number) => [number, number]) {
  const uv = geo.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) {
    const [u, v] = fn ? fn(uv.getX(i), uv.getY(i)) : [uv.getX(i), uv.getY(i)]
    const [a, b] = inRegion(r, u, v)
    uv.setXY(i, a, b)
  }
  return geo
}

/** Old paper: a warm ground, its fibres, a few foxing spots, darker toward the edges. */
function oldPaper (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: Rng, base: RGB, age = 1) {
  ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`
  ctx.fillRect(x, y, w, h)
  // Mottle: soft blotches a shade either way.
  for (let i = 0; i < w * h / 900; i++) {
    const cx = x + r() * w; const cy = y + r() * h; const rad = 6 + r() * 30
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad)
    const d = r() < 0.5 ? '120,95,60' : '255,250,235'
    g.addColorStop(0, `rgba(${d},${0.05 * age})`); g.addColorStop(1, `rgba(${d},0)`)
    ctx.fillStyle = g; ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2)
  }
  // Fibres.
  ctx.lineWidth = 0.6
  for (let i = 0; i < w * h / 160; i++) {
    const fx = x + r() * w; const fy = y + r() * h; const a = r() * Math.PI; const l = 2 + r() * 7
    ctx.strokeStyle = r() < 0.5 ? 'rgba(255,252,240,0.22)' : 'rgba(110,90,60,0.12)'
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + Math.cos(a) * l, fy + Math.sin(a) * l); ctx.stroke()
  }
  // Foxing: small rust spots, more toward the foot.
  for (let i = 0; i < w * h / 4000 * age; i++) {
    const fx = x + r() * w; const fy = y + h * Math.pow(r(), 0.6); const rad = 0.6 + r() * 2.2
    ctx.fillStyle = `rgba(${150 + r() * 40},${100 + r() * 20},${50},${0.15 + r() * 0.25})`
    ctx.beginPath(); ctx.arc(fx, fy, rad, 0, Math.PI * 2); ctx.fill()
  }
  // Edges browner, as paper ages from where the air reaches it.
  const e = Math.min(w, h) * 0.18
  for (const [gx0, gy0, gx1, gy1, rx, ry, rw, rh] of [[x, 0, x + e, 0, x, y, e, h], [x + w, 0, x + w - e, 0, x + w - e, y, e, h], [0, y, 0, y + e, x, y, w, e], [0, y + h, 0, y + h - e, x, y + h - e, w, e]] as const) {
    const g = ctx.createLinearGradient(gx0, gy0, gx1, gy1)
    g.addColorStop(0, `rgba(120,85,40,${0.22 * age})`); g.addColorStop(1, 'rgba(120,85,40,0)')
    ctx.fillStyle = g; ctx.fillRect(rx, ry, rw, rh)
  }
}

/** Ink, `a` of it, a little warm as old sumi is. */
const ink = (a: number) => `rgba(22,19,17,${a})`

/**
 * One bamboo leaf, pressed from the base and lifted to a point: from (x, y)
 * along `ang` (radians, canvas y down), `len` long, `wid` at its widest.
 */
function leafStroke (ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, len: number, wid: number, a: number, r: Rng) {
  const c = Math.cos(ang); const s = Math.sin(ang)
  const P = (u: number, v: number): [number, number] => [x + c * u - s * v, y + s * u + c * v]
  const bend = (r() - 0.5) * wid * 0.9
  ctx.fillStyle = ink(a)
  ctx.beginPath()
  ctx.moveTo(...P(0, 0))
  ctx.bezierCurveTo(...P(len * 0.12, -wid * 0.55), ...P(len * 0.45, -wid * 0.62 + bend * 0.5), ...P(len, bend))
  ctx.bezierCurveTo(...P(len * 0.5, wid * 0.5 + bend * 0.5), ...P(len * 0.15, wid * 0.45), ...P(0, 0))
  ctx.fill()
  // The brush laid down hardest at the base: a darker knot there, and the wet edge a touch darker than the middle.
  ctx.fillStyle = ink(a * 0.5)
  ctx.beginPath(); ctx.ellipse(...P(len * 0.08, 0), len * 0.08, wid * 0.42, ang, 0, Math.PI * 2); ctx.fill()
  ctx.strokeStyle = ink(a * 0.25); ctx.lineWidth = 0.7
  ctx.beginPath()
  ctx.moveTo(...P(len * 0.05, -wid * 0.3))
  ctx.bezierCurveTo(...P(len * 0.3, -wid * 0.6), ...P(len * 0.6, -wid * 0.4 + bend * 0.5), ...P(len * 0.96, bend))
  ctx.stroke()
}

/** A culm's joint: one stroke of the side of the brush from y0 up to y1 around x(y), hairs showing where it ran dry. */
function culmStroke (ctx: CanvasRenderingContext2D, xAt: (y: number) => number, y0: number, y1: number, w: number, a: number, r: Rng) {
  const n = 24
  // The body: a flat wash, a little wider at both ends where the brush paused.
  ctx.fillStyle = ink(a * 0.75)
  ctx.beginPath()
  for (let i = 0; i <= n; i++) { const t = i / n; const y = y0 + (y1 - y0) * t; const k = 1 + 0.12 * (Math.exp(-t * 14) + Math.exp(-(1 - t) * 14)); ctx.lineTo(xAt(y) - w / 2 * k, y) }
  for (let i = n; i >= 0; i--) { const t = i / n; const y = y0 + (y1 - y0) * t; const k = 1 + 0.12 * (Math.exp(-t * 14) + Math.exp(-(1 - t) * 14)); ctx.lineTo(xAt(y) + w / 2 * k, y) }
  ctx.closePath(); ctx.fill()
  // The hairs: streaks along it, darker at the edges where ink gathers, broken where it ran dry.
  const hairs = Math.max(6, Math.round(w * 1.4))
  for (let h = 0; h < hairs; h++) {
    const f = (h + 0.5) / hairs - 0.5
    const edge = Math.abs(f) > 0.38
    ctx.strokeStyle = ink(a * (edge ? 0.55 : 0.18 + r() * 0.2)); ctx.lineWidth = 0.6 + r() * 0.8
    const dry = r() < 0.35 ? y0 + (y1 - y0) * (0.4 + r() * 0.5) : y1
    ctx.beginPath(); ctx.moveTo(xAt(y0) + f * w, y0)
    for (let i = 1; i <= 8; i++) { const y = y0 + (dry - y0) * i / 8; ctx.lineTo(xAt(y) + f * w * (1 + 0.04 * Math.sin(i + h)), y) }
    ctx.stroke()
  }
  // Paper showing through where the brush skipped.
  ctx.strokeStyle = 'rgba(236,226,200,0.5)'; ctx.lineWidth = 0.8
  for (let k = 0; k < 3; k++) {
    const f = (r() - 0.5) * 0.6 * w; const ys = y0 + (y1 - y0) * (0.2 + r() * 0.6); const ye = ys + (y1 - y0) * (0.1 + r() * 0.25)
    ctx.beginPath(); ctx.moveTo(xAt(ys) + f, ys); ctx.lineTo(xAt(ye) + f, ye); ctx.stroke()
  }
}

/** The node between two joints: a short dark stroke across, hooked at both ends (the 乙 of the manuals). */
function nodeStroke (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, a: number) {
  ctx.strokeStyle = ink(Math.min(1, a * 1.25)); ctx.lineCap = 'round'
  ctx.lineWidth = Math.max(1.2, w * 0.16)
  ctx.beginPath()
  ctx.moveTo(x - w * 0.62, y - w * 0.12)
  ctx.quadraticCurveTo(x - w * 0.4, y + w * 0.12, x, y + w * 0.04)
  ctx.quadraticCurveTo(x + w * 0.4, y - w * 0.04, x + w * 0.6, y + w * 0.14)
  ctx.stroke()
  ctx.lineCap = 'butt'
}

/** A twig: a thin stroke from a node, with its own nodes, and the leaves at its end. */
function twig (ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, len: number, a: number, r: Rng, leaves: number, leafLen: number) {
  const pts: Array<[number, number]> = []
  let cx = x; let cy = y; let an = ang
  for (let i = 0; i <= 6; i++) { pts.push([cx, cy]); an += (r() - 0.5) * 0.2; cx += Math.cos(an) * len / 6; cy += Math.sin(an) * len / 6 }
  ctx.strokeStyle = ink(a * 0.9); ctx.lineWidth = 1.4
  ctx.beginPath(); ctx.moveTo(pts[0]![0], pts[0]![1])
  for (const p of pts.slice(1)) { ctx.lineTo(p[0], p[1]) }
  ctx.stroke()
  for (const k of [2, 4]) { const p = pts[k]!; ctx.fillStyle = ink(a); ctx.fillRect(p[0] - 1.2, p[1] - 1.2, 2.4, 2.4) }
  // Leaves in a spray at the end and from the last joints: hanging, fanned (the 个 and 介 of the manuals).
  const end = pts[6]!
  for (let i = 0; i < leaves; i++) {
    const from = i < leaves - 2 ? end : pts[4]!
    const la = an + (i - (leaves - 1) / 2) * 0.42 + Math.PI * 0.12 + (r() - 0.5) * 0.3
    leafStroke(ctx, from[0], from[1], la, leafLen * (0.75 + r() * 0.4), leafLen * 0.15, a * (0.85 + r() * 0.15), r)
  }
}

/**
 * Ink bamboo across both panels of the screen: three culms rising from the
 * left panel's foot, the nearest black and the farthest a pale grey, their
 * twigs and leaves reaching over into the right panel; a pale clump of young
 * bamboo at the foot of the right; the rest empty. A signature and a seal on
 * the right panel's lower edge.
 */
function paintBamboo (ctx: CanvasRenderingContext2D, X: number, Y: number, W: number, H: number, seed: number) {
  const r = makeRng(seed)
  const PW = W / 2
  // Each panel: brocade, then the paper inside it.
  const B = 14
  for (let p = 0; p < 2; p++) {
    const px = X + p * PW
    // Brocade: a dark green-brown ground woven with a small gold pattern.
    ctx.fillStyle = '#3c3a2c'; ctx.fillRect(px, Y, PW, H)
    for (let yy = Y; yy < Y + H; yy += 4) {
      for (let xx = px; xx < px + PW; xx += 4) {
        if (((xx - px) / 4 + (yy - Y) / 4) % 3 === 0) { ctx.fillStyle = 'rgba(180,150,90,0.16)'; ctx.fillRect(xx + 1, yy + 1, 2, 2) }
      }
    }
    ctx.strokeStyle = 'rgba(200,170,100,0.3)'; ctx.lineWidth = 1
    ctx.strokeRect(px + B - 2.5, Y + B - 2.5, PW - 2 * B + 5, H - 2 * B + 5)
    oldPaper(ctx, px + B, Y + B, PW - 2 * B, H - 2 * B, r, [226, 214, 186], 1)
  }
  ctx.save()
  ctx.beginPath(); for (let p = 0; p < 2; p++) { ctx.rect(X + p * PW + B, Y + B, PW - 2 * B, H - 2 * B) } ctx.clip()
  ctx.filter = 'blur(0.5px)'
  // The far culm, pale; the middle one; the near one, black. Each leans a little and bows.
  const culms = [
    { x0: X + PW * 0.66, lean: 0.07, bow: 10, w: 9, a: 0.28, top: Y + 30 },
    { x0: X + PW * 0.3, lean: 0.11, bow: -14, w: 12, a: 0.55, top: Y + 10 },
    { x0: X + PW * 0.48, lean: 0.17, bow: 18, w: 15, a: 0.92, top: Y - 10 }
  ]
  const foot = Y + H - B - 6
  for (const c of culms) {
    const xAt = (y: number) => c.x0 + (foot - y) * c.lean + c.bow * Math.sin(Math.PI * (foot - y) / (foot - c.top))
    // Joints shorter near the ground, longest in the middle.
    let y = foot
    let k = 0
    const nodes: number[] = []
    while (y > c.top) {
      const len = (34 + 30 * Math.sin(Math.min(1, k / 7) * Math.PI * 0.6)) * (0.9 + r() * 0.2)
      const y1 = Math.max(c.top, y - len)
      culmStroke(ctx, xAt, y - 0.8, y1 + 0.8, c.w * (1 - 0.25 * (foot - y) / (foot - c.top)), c.a, r)
      nodes.push(y1)
      y = y1 - 1.6; k++
    }
    for (const ny of nodes.slice(0, -1)) { nodeStroke(ctx, xAt(ny), ny, c.w, c.a) }
    // Twigs from the upper nodes, alternately left and right, reaching over toward the right panel.
    for (let i = 3; i < nodes.length - 1; i++) {
      const ny = nodes[i] as number
      const right = (i + Math.round(c.a * 3)) % 2 === 0
      const ang = right ? -0.35 - r() * 0.3 : Math.PI + 0.35 + r() * 0.3
      twig(ctx, xAt(ny) + (right ? 4 : -4), ny, ang, 40 + r() * 70 + (right && c.a > 0.8 ? 120 : 0), c.a, r, 3 + Math.floor(r() * 3), 34 + c.a * 14)
    }
  }
  // A long spray from the near culm across into the right panel: the leaves the eye follows over the fold.
  twig(ctx, X + PW * 0.62, Y + H * 0.3, -0.12, PW * 0.75, 0.85, r, 6, 50)
  twig(ctx, X + PW * 1.25, Y + H * 0.33, 0.4, 70, 0.6, r, 4, 42)
  // Low dwarf bamboo at the foot of the right panel, pale: leaves fanned up from the ground, no culm to be seen.
  for (let i = 0; i < 4; i++) {
    const bx = X + PW * (1.22 + i * 0.13 + r() * 0.05); const by = foot - 2 - r() * 4
    for (let j = 0; j < 4; j++) { leafStroke(ctx, bx + (r() - 0.5) * 6, by, -Math.PI / 2 + (j - 1.5) * 0.45 + (r() - 0.5) * 0.3, 26 + r() * 16, 4.5, 0.2 + r() * 0.1, r) }
  }
  ctx.strokeStyle = ink(0.5); ctx.lineWidth = 1.5
  for (let i = 0; i < 16; i++) {
    const gx = X + PW * (0.2 + r() * 0.6) + (r() < 0.3 ? PW * 0.9 : 0); const gy = foot - r() * 6
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.quadraticCurveTo(gx + (r() - 0.5) * 10, gy - 8, gx + (r() - 0.5) * 18, gy - 12 - r() * 10); ctx.stroke()
  }
  // Moss dots on the ground line (点苔).
  for (let i = 0; i < 22; i++) { ctx.fillStyle = ink(0.4 + r() * 0.5); ctx.beginPath(); ctx.ellipse(X + PW * (0.15 + r() * 0.75), foot - r() * 5, 1.5 + r() * 2.5, 1 + r() * 1.5, r(), 0, Math.PI * 2); ctx.fill() }
  ctx.filter = 'none'
  // The signature, a column of small characters, and the seal under it, low on the right panel.
  const sx = X + PW * 2 - B - 22; const sy = Y + H * 0.58
  ctx.fillStyle = ink(0.8)
  if (hasJapaneseFont()) {
    ctx.font = '14px "Noto Serif CJK JP", "Hiragino Mincho ProN", "Yu Mincho", serif'
    const sign = '春山写'
    for (let i = 0; i < sign.length; i++) { ctx.fillText(sign[i] as string, sx - 7, sy + i * 16) }
  } else {
    for (let i = 0; i < 3; i++) { ctx.fillRect(sx - 5, sy + i * 16 - 10, 10, 2); ctx.fillRect(sx - 1, sy + i * 16 - 12, 2, 12) }
  }
  ctx.fillStyle = 'rgba(176,40,30,0.85)'; ctx.fillRect(sx - 7, sy + 56, 13, 13)
  ctx.fillStyle = 'rgba(236,226,200,0.6)'; ctx.fillRect(sx - 4, sy + 59, 3, 7); ctx.fillRect(sx + 1, sy + 60, 2, 5)
  ctx.restore()
}

/** Four characters brushed large, read from the right, with a signature and two seals at the left: 和敬清寂. */
function paintBoard (ctx: CanvasRenderingContext2D, X: number, Y: number, W: number, H: number, seed: number) {
  const r = makeRng(seed)
  oldPaper(ctx, X, Y, W, H, r, [222, 210, 182], 1.3)
  const text = '寂清敬和'
  const cw = W * 0.2
  const { c: t, ctx: tc } = canvas(Math.ceil(W), Math.ceil(H))
  tc.fillStyle = '#000'
  if (hasJapaneseFont()) {
    // Each character set in type, then made a brush's: wavered, its ink spread and its ends rounded (blurred and cut
    // again), its weight uneven, the brush running dry across it.
    const S = Math.round(H * 0.6); const B = Math.round(S * 1.5)
    for (let i = 0; i < 4; i++) {
      const { c: one, ctx: oc } = canvas(B, B)
      oc.font = `900 ${S}px "Noto Serif CJK JP", "Hiragino Mincho ProN", "Yu Mincho", serif`
      oc.textAlign = 'center'; oc.textBaseline = 'middle'; oc.fillStyle = '#000'
      oc.translate(B / 2, B / 2); oc.rotate((r() - 0.5) * 0.08); oc.scale(1 + (r() - 0.5) * 0.1, 1 + (r() - 0.5) * 0.06)
      oc.fillText(text[i] as string, 0, 0)
      const { c: wv, ctx: wc } = canvas(B, B)
      const ph = r() * 9
      for (let y = 0; y < B; y += 2) { wc.drawImage(one, 0, y, B, 2, 1.4 * Math.sin(y * 0.04 + ph) + 0.5 * Math.sin(y * 0.13 + ph * 2), y, B, 2) }
      const { c: bl, ctx: bc } = canvas(B, B)
      for (let x = 0; x < B; x += 2) { bc.drawImage(wv, x, 0, 2, B, x, 1.1 * Math.sin(x * 0.05 + ph * 1.3), 2, B) }
      const { c: ok, ctx: kc } = canvas(B, B)
      kc.filter = 'blur(1.5px)'; kc.drawImage(bl, 0, 0); kc.filter = 'none'
      const img = kc.getImageData(0, 0, B, B)
      const d = img.data
      for (let p = 0; p < d.length; p += 4) {
        const a = (d[p + 3] as number) / 255
        const k = Math.min(1, Math.max(0, (a - 0.32) / 0.3))
        const px = (p / 4) % B; const py = Math.floor(p / 4 / B)
        const dens = 0.86 + 0.14 * noise3(px * 0.03, py * 0.03, i, seed)
        d[p] = d[p + 1] = d[p + 2] = 0; d[p + 3] = Math.round(255 * k * k * (3 - 2 * k) * dens)
      }
      kc.putImageData(img, 0, 0)
      tc.drawImage(ok, W * 0.21 + i * cw * 1.02 - B / 2, H * 0.5 + (r() - 0.5) * 5 - B / 2)
    }
  } else {
    // No Japanese type: brushed marks of the same weight and place.
    tc.lineCap = 'round'
    for (let i = 0; i < 4; i++) {
      const cx = W * 0.21 + i * cw * 1.02
      for (let k = 0; k < 6; k++) { tc.lineWidth = 6 + r() * 8; tc.beginPath(); tc.moveTo(cx + (r() - 0.5) * cw * 0.7, H * (0.25 + r() * 0.5)); tc.lineTo(cx + (r() - 0.5) * cw * 0.7, H * (0.25 + r() * 0.5)); tc.stroke() }
    }
  }
  // Dry brush: the paper shows through in streaks across the strokes, as the brush ran out.
  tc.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 260; i++) {
    const x = r() * W; const y = r() * H; const a = -0.5 + (r() - 0.5) * 0.6
    tc.strokeStyle = `rgba(0,0,0,${0.25 + r() * 0.6})`; tc.lineWidth = 0.6 + r() * 1.2
    tc.beginPath(); tc.moveTo(x, y); tc.lineTo(x + Math.cos(a) * (8 + r() * 26), y + Math.sin(a) * (8 + r() * 26)); tc.stroke()
  }
  tc.globalCompositeOperation = 'source-over'
  ctx.save()
  ctx.filter = 'blur(0.7px)'
  ctx.globalAlpha = 0.9
  ctx.drawImage(t, X, Y)
  ctx.filter = 'none'
  ctx.globalAlpha = 1
  // The signature, two columns, and the seals.
  ctx.fillStyle = ink(0.75)
  const sx = X + W * 0.055
  if (hasJapaneseFont()) {
    ctx.font = '15px "Noto Serif CJK JP", "Hiragino Mincho ProN", "Yu Mincho", serif'
    const sign = '乙丑春 松翁書'
    for (let i = 0; i < sign.length; i++) { ctx.fillText(sign[i] as string, sx + (i > 3 ? -2 : 16), Y + 40 + (i > 3 ? (i - 4) * 17 : i * 17)) }
  }
  ctx.fillStyle = 'rgba(170,36,28,0.85)'; ctx.fillRect(sx - 2, Y + H - 78, 22, 22)
  ctx.fillStyle = 'rgba(170,36,28,0.8)'; ctx.fillRect(sx, Y + H - 50, 20, 20)
  ctx.fillStyle = 'rgba(222,210,182,0.7)'; ctx.fillRect(sx + 3, Y + H - 74, 4, 14); ctx.fillRect(sx + 10, Y + H - 72, 7, 3); ctx.fillRect(sx + 4, Y + H - 46, 12, 3); ctx.fillRect(sx + 8, Y + H - 44, 3, 11)
  // The seal at the head, right (関防印).
  ctx.fillStyle = 'rgba(170,36,28,0.8)'; ctx.fillRect(X + W - 34, Y + 22, 14, 26)
  ctx.restore()
}

/**
 * Filet crochet in white cotton: a mesh of square holes with some filled in
 * to make roses, and a scalloped edge with picots; transparent where the
 * holes are (the material cuts there).
 */
function paintLace (ctx: CanvasRenderingContext2D, X: number, Y: number, S: number) {
  const N = 72; const c = (S - 24) / N
  const ox = X + 12; const oy = Y + 12
  ctx.clearRect(X, Y, S, S)
  const filled = (i: number, j: number) => {
    const u = (i + 0.5) / N - 0.5; const v = (j + 0.5) / N - 0.5
    // A rose in the middle, one in each corner, a border band of alternating blocks.
    const rose = (cu: number, cv: number, rad: number) => {
      const d = Math.hypot(u - cu, v - cv); const a = Math.atan2(v - cv, u - cu)
      return d < rad * (0.75 + 0.25 * Math.cos(a * 5)) && d > rad * 0.18
    }
    const band = Math.max(Math.abs(u), Math.abs(v))
    if (band > 0.44) { return (i + j) % 2 === 0 }
    if (band > 0.4 && band < 0.42) { return true }
    return rose(0, 0, 0.16) || [[-0.27, -0.27], [0.27, -0.27], [-0.27, 0.27], [0.27, 0.27]].some(([a, b]) => rose(a as number, b as number, 0.09)) ||
      (Math.abs(Math.abs(u) - Math.abs(v)) < 0.02 && band > 0.18 && band < 0.36)
  }
  ctx.fillStyle = '#f4f2ec'
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) { if (filled(i, j)) { ctx.fillRect(ox + i * c, oy + j * c, c + 0.5, c + 0.5) } }
  }
  ctx.strokeStyle = '#f4f2ec'; ctx.lineWidth = 1.9
  for (let i = 0; i <= N; i++) {
    ctx.beginPath(); ctx.moveTo(ox + i * c, oy); ctx.lineTo(ox + i * c, oy + N * c); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(ox, oy + i * c); ctx.lineTo(ox + N * c, oy + i * c); ctx.stroke()
  }
  // The scalloped edge with picots all round.
  ctx.lineWidth = 2
  for (let side = 0; side < 4; side++) {
    for (let k = 0; k < N / 2; k++) {
      const t = (k + 0.5) / (N / 2)
      const [px, py, nx, ny] = side === 0 ? [ox + t * N * c, oy, 0, -1] : side === 1 ? [ox + N * c, oy + t * N * c, 1, 0] : side === 2 ? [ox + t * N * c, oy + N * c, 0, 1] : [ox, oy + t * N * c, -1, 0]
      ctx.beginPath(); ctx.arc(px + nx * 1, py + ny * 1, c * 1.0, side * Math.PI / 2 + Math.PI, side * Math.PI / 2 + Math.PI * 2); ctx.stroke()
      ctx.fillStyle = '#f4f2ec'; ctx.beginPath(); ctx.arc(px + nx * (c + 2.5), py + ny * (c + 2.5), 1.6, 0, Math.PI * 2); ctx.fill()
    }
  }
}

/** The phone book: the directory's pale cover with a coloured band and its title, and the yellow trades book. */
function paintBooks (ctx: CanvasRenderingContext2D, seed: number) {
  const r = makeRng(seed)
  const [bx, by, bw, bh] = ATLAS.book
  ctx.fillStyle = '#e8ecee'; ctx.fillRect(bx, by, bw, bh)
  // A photograph on the cover: hills and a lake, in the soft colours of the time.
  const g = ctx.createLinearGradient(0, by + bh * 0.35, 0, by + bh * 0.78)
  g.addColorStop(0, '#9cc0d8'); g.addColorStop(0.5, '#7a9a6a'); g.addColorStop(1, '#4a6a84')
  ctx.fillStyle = g; ctx.fillRect(bx + 14, by + bh * 0.35, bw - 28, bh * 0.43)
  ctx.fillStyle = '#5a7650'
  ctx.beginPath(); ctx.moveTo(bx + 14, by + bh * 0.62); for (let i = 0; i <= 8; i++) { ctx.lineTo(bx + 14 + (bw - 28) * i / 8, by + bh * (0.52 + 0.06 * Math.sin(i * 1.7) + 0.03 * r())) } ctx.lineTo(bx + bw - 14, by + bh * 0.66); ctx.fill()
  ctx.fillStyle = '#1e4a8a'; ctx.fillRect(bx, by + 10, bw, 34)
  ctx.fillStyle = '#ffffff'
  if (hasJapaneseFont()) {
    ctx.font = 'bold 19px "Noto Sans CJK JP", "Hiragino Sans", sans-serif'; ctx.fillText('電話帳', bx + 12, by + 34)
    ctx.font = '10px "Noto Sans CJK JP", sans-serif'; ctx.fillText('五十音別', bx + bw - 58, by + 33)
    ctx.fillStyle = '#1e2a3a'; ctx.font = '11px "Noto Sans CJK JP", sans-serif'; ctx.fillText('昭和六十年版', bx + 14, by + bh - 18)
  } else {
    ctx.fillRect(bx + 12, by + 20, 64, 12)
  }
  // The yellow trades book.
  const [yx, yy, yw, yh] = ATLAS.yellow
  ctx.fillStyle = '#e8c43a'; ctx.fillRect(yx, yy, yw, yh)
  ctx.fillStyle = '#2a2a2a'
  if (hasJapaneseFont()) { ctx.font = 'bold 18px "Noto Sans CJK JP", sans-serif'; ctx.fillText('職業別', yx + 12, yy + 34) } else { ctx.fillRect(yx + 12, yy + 20, 50, 12) }
  ctx.fillStyle = 'rgba(120,80,20,0.2)'; ctx.fillRect(yx, yy + yh - 18, yw, 18)
  // The notepad's top sheet: pale ruled lines, a number written in ballpoint and a name, a doodle.
  const [nx, ny, nw, nh] = ATLAS.note
  ctx.fillStyle = '#f6f4ec'; ctx.fillRect(nx, ny, nw, nh)
  ctx.strokeStyle = 'rgba(120,150,190,0.45)'; ctx.lineWidth = 1
  for (let y = ny + 26; y < ny + nh; y += 14) { ctx.beginPath(); ctx.moveTo(nx + 6, y); ctx.lineTo(nx + nw - 6, y); ctx.stroke() }
  ctx.strokeStyle = 'rgba(30,50,140,0.85)'; ctx.lineWidth = 1.3
  for (const [y, n] of [[ny + 36, 9], [ny + 50, 6], [ny + 78, 11]] as const) {
    ctx.beginPath(); let x = nx + 12; ctx.moveTo(x, y)
    for (let i = 0; i < n * 3; i++) { x += 2.2 + r() * 1.5; ctx.lineTo(x, y - 2 - r() * 7) ; ctx.lineTo(x + 1, y - r() * 2) }
    ctx.stroke()
  }
  ctx.beginPath(); ctx.ellipse(nx + nw - 40, ny + 130, 16, 10, 0.2, 0, Math.PI * 2); ctx.stroke()
  ctx.fillStyle = 'rgba(200,60,40,0.4)'; ctx.fillRect(nx, ny, nw, 8)
  // Page edges, for the books' three cut sides: fine lines, greyed.
  const [ex, ey, ew, eh] = ATLAS.edge
  ctx.fillStyle = '#e4e0d4'; ctx.fillRect(ex, ey, ew, eh)
  for (let y = ey; y < ey + eh; y += 1.5) { ctx.fillStyle = `rgba(110,100,80,${0.1 + r() * 0.15})`; ctx.fillRect(ex, y, ew, 0.6) }
}

/** Indigo cotton for the guests' cushions in the cupboard: a small white cross pattern (絣). */
function paintCloth (ctx: CanvasRenderingContext2D, r: Rng) {
  const [x, y, w, h] = ATLAS.cloth
  ctx.fillStyle = '#2c3550'; ctx.fillRect(x, y, w, h)
  for (let i = 0; i < 400; i++) { ctx.fillStyle = `rgba(${r() < 0.5 ? '20,24,40' : '70,80,110'},0.3)`; ctx.fillRect(x + r() * w, y + r() * h, 1 + r() * 3, 1) }
  ctx.fillStyle = 'rgba(220,224,230,0.75)'
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 6; j++) {
      const cx = x + (i + 0.5) * w / 6 + (j % 2) * 6; const cy = y + (j + 0.5) * h / 6
      ctx.fillRect(cx - 4, cy - 1, 8, 2); ctx.fillRect(cx - 1, cy - 4, 2, 8)
    }
  }
}

/** The back of the screen: plain paper with a pale pattern printed in mica. */
function paintBack (ctx: CanvasRenderingContext2D, r: Rng) {
  const [x, y, w, h] = ATLAS.back
  oldPaper(ctx, x, y, w, h, r, [204, 196, 172], 0.6)
  ctx.strokeStyle = 'rgba(250,246,232,0.35)'; ctx.lineWidth = 1
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 4; j++) {
      const cx = x + (i + 0.5 + (j % 2) * 0.5) * w / 8; const cy = y + (j + 0.5) * h / 4
      ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.stroke()
      ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.stroke()
    }
  }
}

/** The hall's texture: every printed, painted and woven surface of it in one picture, so they are one draw. */
export function hallAtlas (seed: number): CanvasTexture {
  const { c, ctx } = canvas(ATLAS.size, ATLAS.size)
  const r = makeRng(seed)
  ctx.fillStyle = '#e8e0cc'; ctx.fillRect(0, 0, ATLAS.size, ATLAS.size)
  const [px, py, pw, ph] = ATLAS.paint
  paintBamboo(ctx, px, py, pw, ph, seed + 1)
  paintBack(ctx, r)
  paintLace(ctx, ATLAS.lace[0], ATLAS.lace[1], ATLAS.lace[2])
  const [bx, by, bw, bh] = ATLAS.board
  paintBoard(ctx, bx, by, bw, bh, seed + 2)
  paintBooks(ctx, seed + 3)
  paintCloth(ctx, r)
  return tex(c, { repeat: false })
}

// ---------------------------------------------------------------- shapes

/** A flat piece of a geometry, every vertex the colour `c` (merged things carry their colour in the vertex). */
export const hue = (geo: BufferGeometry, c: RGB | ((p: Vector3) => RGB)) => tint(geo, typeof c === 'function' ? c : () => c)

/** Normals pointed outward and up, for a strip that winds the other way. */
function flipFaces (geo: BufferGeometry) {
  const idx = geo.index
  if (idx) { for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, a) } }
  const n = geo.getAttribute('normal')
  for (let i = 0; i < n.count; i++) { n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)) }
  return geo
}

/**
 * A petal, its base at the origin, lying along +z and cupped upward: `L`
 * long, `W` at its widest, round at the tip (or pointed, `point` 0..1),
 * rising `cup` at the tip and its edges curling up by `curl`. Vertex colour
 * by `col(t, s)`, t from base to tip, s from edge to edge.
 */
export function petal (L: number, W: number, cup: number, curl: number, point: number, col: (t: number, s: number) => RGB, rows = 10, cols = 7) {
  const R: Vector3[][] = []
  for (let i = 0; i <= rows; i++) {
    const t = i / rows
    // Obovate: narrow at the claw, widest past the middle, the tip a round arc (or drawn to a point).
    const round = t < 0.62 ? 0.28 + 0.72 * Math.sin(t / 0.62 * Math.PI / 2) : Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.62) / 0.38, 2)))
    const w = W / 2 * (i === rows ? 0.02 : round * (1 - Math.max(0, point) * Math.pow(Math.max(0, t - 0.5) * 2, 1.4) * 0.55))
    const row: Vector3[] = []
    for (let j = 0; j <= cols; j++) {
      const s = j / cols * 2 - 1
      // Cupped inward through the blade, the rim turned back a little at the tip (a negative `point` is that reflex).
      const y = cup * t * t + curl * s * s * t + 0.004 * Math.sin(s * 9 + t * 7) * t + (point < 0 ? point * L * Math.pow(Math.max(0, t - 0.6) / 0.4, 2) : 0)
      row.push(new Vector3(s * w, y, L * t))
    }
    R.push(row)
  }
  return hue(skin(R, { uv: (i, j) => [j / cols, i / rows] }), (p) => col(Math.min(1, p.z / L), Math.max(-1, Math.min(1, p.x / (W / 2)))))
}

/** Rotate and place a part: its +z axis laid along `dir` with `up` above it, from `p`. */
function laid (geo: BufferGeometry, p: Vector3, dir: Vector3, up = new Vector3(0, 1, 0), scale = 1) {
  const z = dir.clone().normalize()
  const x = new Vector3().crossVectors(up, z)
  if (x.lengthSq() < 1e-8) { x.set(1, 0, 0) }
  x.normalize()
  const y = new Vector3().crossVectors(z, x)
  const m = new Matrix4().makeBasis(x.multiplyScalar(scale), y.multiplyScalar(scale), z.multiplyScalar(scale)).setPosition(p)
  return { geo, m }
}

/**
 * A leaf lying along +z from its stalk: `L` long, elliptic with a short
 * drawn-out tip, finely toothed, the halves folded up a little from the
 * midrib; darker at the rib.
 */
export function broadLeaf (L: number, col: RGB, o: { width?: number, teeth?: number, fold?: number, droop?: number, lobes?: number } = {}) {
  const rows = 9; const cols = 6
  const Wd = (o.width ?? 0.42) * L
  const R: Vector3[][] = []
  for (let i = 0; i <= rows; i++) {
    const t = i / rows
    const tooth = (o.teeth ?? 1) * 0.035 * Math.abs(Math.sin(t * 26))
    const lobe = o.lobes ? 1 + 0.35 * Math.max(0, Math.sin(t * Math.PI * 2.2 - 0.6)) : 1
    const w = i === 0 ? 0.01 * L : Wd / 2 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.82)), 0.75) * (1 - 0.18 * t) * lobe * (1 + tooth)
    const row: Vector3[] = []
    for (let j = 0; j <= cols; j++) {
      const s = j / cols * 2 - 1
      row.push(new Vector3(s * w, (o.fold ?? 0.22) * w * Math.abs(s) - (o.droop ?? 0.12) * L * t * t, L * t))
    }
    R.push(row)
  }
  return hue(skin(R, { uv: (i, j) => [j / cols, i / rows] }), (p) => {
    const rib = Math.abs(p.x) < L * 0.012 ? 1.5 : 1
    const v = 0.92 + 0.1 * Math.sin(p.z * 60 + p.x * 30)
    return [col[0] * rib * v, col[1] * rib * v, col[2] * rib * v]
  })
}

/** A little ball, flattened or drawn out, for buds, anthers and the like. */
const bead = (r: number, w = 6, h = 4) => lathe(Array.from({ length: h + 1 }, (_, i) => { const a = -Math.PI / 2 + Math.PI * i / h; return [Math.cos(a) * r, Math.sin(a) * r] as [number, number] }), w)

/**
 * A camellia, a single flower of the wild kind: `petals` rounded petals,
 * each overlapping the next, cupped into a bowl round a short thick column
 * of stamens (white filaments joined at the foot, yellow anthers), green
 * sepals under it; facing +y from the origin, `R` the flower's radius.
 * `open` from 0 (a bud just showing colour) to 1 (open as a bowl).
 */
export function camellia (R: number, open: number, colour: RGB, r: Rng, petals = 6): BufferGeometry {
  const parts: Part[] = []
  const L = R * 1.02
  // The wild camellia: five petals in a deep cup, each lapped over the next (one edge in, one out: imbricate), their
  // round tips turned back a little; in bud a closed egg. `petals` of them, all near the same lean.
  for (let k = 0; k < petals; k++) {
    const a = k / petals * Math.PI * 2 + (r() - 0.5) * 0.18
    const lean = (0.12 + 0.85 * open) * (0.9 + r() * 0.2)
    const len = L * (0.94 + r() * 0.1)
    const wid = len * (1.05 + r() * 0.15)
    const shade = (t: number, s: number): RGB => {
      // Deeper at the base, lighter in the blade, a fine vein darker; a little white toward the claw.
      const base = Math.exp(-t * 5)
      const vein = 0.94 + 0.06 * Math.cos(s * 22)
      const k2 = (0.82 + 0.18 * t) * vein
      return [Math.min(1, colour[0] * k2 + 0.25 * base), colour[1] * k2 + 0.18 * base, colour[2] * k2 + 0.12 * base]
    }
    const g = petal(len, wid, len * (0.3 - 0.14 * open), len * 0.05, -0.13 * open, shade, 14, 12)
    // The petal's base on a small ring, lifted out to `lean` from upright, and turned on its own axis so that its
    // one edge lies inside its neighbour and the other outside the next.
    const dir = new Vector3(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean))
    const outward = new Vector3(Math.cos(a), 0, Math.sin(a))
    const inward = outward.clone().negate().add(new Vector3(0, 0.001, 0)).applyAxisAngle(dir, 0.32)
    parts.push(laid(g, outward.clone().multiplyScalar(R * 0.1).setY(k * R * 0.006), dir, inward))
  }
  // The stamens: a column of pale filaments, cupped at the foot, flaring at the top, and a crown of yellow anthers.
  const sh = R * (0.45 + 0.35 * open)
  const column = hue(lathe([[0, 0], [R * 0.16, 0], [R * 0.14, sh * 0.4], [R * 0.17, sh * 0.85], [R * 0.22, sh], [R * 0.1, sh * 0.98], [0, sh * 0.95]], 14), (p) => p.y > sh * 0.88 ? [0.95, 0.8, 0.28] : [0.96, 0.93, 0.8])
  parts.push({ geo: column })
  const n = 26
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 * 3.1; const rr = R * (0.06 + 0.16 * ((i * 7) % n) / n)
    parts.push({ geo: hue(bead(R * 0.035, 5, 3), [0.98, 0.78, 0.18]), m: at(Math.cos(a) * rr, sh + R * 0.02 * Math.sin(i), Math.sin(a) * rr) })
  }
  // The style, a single pale thread up through them.
  parts.push({ geo: hue(tube([new Vector3(0, 0, 0), new Vector3(0, sh * 1.08, 0)], () => R * 0.025, 5), [0.92, 0.9, 0.75]) })
  // The sepals: small round green-brown scales overlapping under the petals.
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 + 0.3
    parts.push({ geo: hue(bead(R * 0.16, 7, 4), [0.28, 0.33, 0.16]), m: at(Math.cos(a) * R * 0.1, -R * 0.08, Math.sin(a) * R * 0.1).multiply(new Matrix4().makeScale(1, 0.5, 1)) })
  }
  return merge(parts)
}

/**
 * A flower of five broad petals opened out flat from a funnel: the rose of
 * Sharon (white, a crimson eye) or the balloon flower (pointed lobes,
 * violet-blue with darker veins); facing +y.
 */
export function openFlower (R: number, kind: 'mukuge' | 'kikyo', r: Rng): BufferGeometry {
  const parts: Part[] = []
  const kik = kind === 'kikyo'
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * Math.PI * 2 + (r() - 0.5) * 0.12
    const lean = kik ? 0.95 : 1.05
    const col = (t: number, s: number): RGB => {
      if (kik) { const vein = Math.abs(s) < 0.06 ? 0.7 : 1; return [0.42 * vein + 0.1 * (1 - t), 0.36 * vein + 0.08 * (1 - t), 0.78 * vein] }
      const eye = Math.exp(-t * 7)
      const vein = 0.96 + 0.04 * Math.cos(s * 18)
      return [0.98 * vein - 0.2 * eye, (0.97 - 0.85 * eye) * vein, (0.95 - 0.75 * eye) * vein]
    }
    const g = petal(R, R * (kik ? 0.85 : 1.25), -R * 0.12, R * (kik ? 0.04 : 0.1), kik ? 1 : 0, col)
    const dir = new Vector3(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean))
    const outward = new Vector3(Math.cos(a), 0, Math.sin(a))
    parts.push(laid(g, outward.clone().multiplyScalar(R * 0.08), dir, outward.clone().negate()))
  }
  if (kik) {
    // The style with its five-parted stigma, pale.
    parts.push({ geo: hue(tube([new Vector3(0, 0, 0), new Vector3(0, R * 0.55, 0)], () => R * 0.05, 5), [0.86, 0.84, 0.92]) })
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; parts.push({ geo: hue(tube([new Vector3(0, R * 0.55, 0), new Vector3(Math.cos(a) * R * 0.1, R * 0.62, Math.sin(a) * R * 0.1)], () => R * 0.025, 4), [0.9, 0.88, 0.95]) }) }
  } else {
    // The staminal column: white, dusted yellow at the top, standing well out of the flower.
    parts.push({ geo: hue(tube([new Vector3(0, 0, 0), new Vector3(0.01 * R, R * 0.7, 0.02 * R)], (t) => R * (0.05 - 0.02 * t), 6), [0.97, 0.95, 0.9]) })
    for (let i = 0; i < 18; i++) { const a = i * 2.4; parts.push({ geo: hue(bead(R * 0.03, 4, 3), [0.98, 0.88, 0.45]), m: at(Math.cos(a) * R * 0.06, R * (0.42 + 0.25 * (i / 18)), Math.sin(a) * R * 0.06) }) }
  }
  return merge(parts)
}

/** Lay out a stem from a list of points, with leaves and flowers at its nodes: one geometry, vertex coloured. */
export interface Spray { stems: Vector3[][], stemR: number[], stemCol: RGB, leaves: Array<{ p: Vector3, d: Vector3, L: number, col: RGB, roll?: number, lobes?: number, width?: number }>, flowers: Array<{ geo: BufferGeometry, p: Vector3, d: Vector3 }> }
export function spray (s: Spray): { leafy: BufferGeometry, bloom: BufferGeometry } {
  const parts: Part[] = []; const bloom: Part[] = []
  s.stems.forEach((pts, i) => parts.push({ geo: hue(tube(pts, (t) => (s.stemR[i] ?? 0.008) * (1 - 0.45 * t), 6), (p) => { const k = 0.9 + 0.1 * noise3(p.x * 40, p.y * 40, p.z * 40, 5); return [s.stemCol[0] * k, s.stemCol[1] * k, s.stemCol[2] * k] }) }))
  for (const l of s.leaves) {
    const g = broadLeaf(l.L, l.col, { lobes: l.lobes, width: l.width })
    const up = new Vector3(0, 1, 0).applyAxisAngle(l.d.clone().normalize(), l.roll ?? 0)
    parts.push(laid(g, l.p, l.d, up))
    // The leaf's stalk, short.
    parts.push({ geo: hue(tube([l.p.clone().addScaledVector(l.d.clone().normalize(), -0.012), l.p.clone()], () => 0.003, 4), s.stemCol) })
  }
  for (const f of s.flowers) {
    const m = new Matrix4()
    const q = new Vector3(0, 1, 0)
    const axis = new Vector3().crossVectors(q, f.d.clone().normalize())
    const ang = Math.acos(Math.max(-1, Math.min(1, q.dot(f.d.clone().normalize()))))
    if (axis.lengthSq() > 1e-8) { m.makeRotationAxis(axis.normalize(), ang) }
    m.setPosition(f.p)
    bloom.push({ geo: f.geo, m })
  }
  return { leafy: merge(parts), bloom: merge(bloom) }
}

/** Points along a gently bending stem from `a`, heading `d`, `len` long, curving by `bend` (a vector added at the end). */
export function stemPts (a: Vector3, d: Vector3, len: number, bend: Vector3, n = 8): Vector3[] {
  const out: Vector3[] = []
  const dir = d.clone().normalize()
  for (let i = 0; i <= n; i++) { const t = i / n; out.push(a.clone().addScaledVector(dir, len * t).addScaledVector(bend, t * t)) }
  return out
}

// ---------------------------------------------------------------- the vase

/**
 * A bamboo vase cut 一重切: a length of madake standing on a node, a second
 * node at the middle, the front cut away above it to make a window up to
 * the rim's ring; `H` tall, `R` round. The skin smoked to a warm brown,
 * darker in streaks along the fibres and at the nodes, paler where hands
 * hold it; the cut faces pale and fibrous; a crack down the back, opened a
 * little. Standing on y = 0, the window toward +z. Returns the geometry and
 * the height of the cup the flowers stand in.
 */
export function bambooVase (H: number, R: number, seed: number): { geo: BufferGeometry, cup: number } {
  const T = R * 0.14
  const nodes = [0.0, H * 0.42, H * 0.92]
  const win = { y0: H * 0.47, y1: H * 0.8, half: 1.0 }
  // The crack runs from the rim down the left of the window, as seen from the front.
  const crackA = Math.PI / 2 + 1.32
  const segA = 44
  // Rows: even up the length, close together at each node so its two rings are drawn, and on the window's cuts.
  const ys = new Set<number>()
  for (let j = 0; j <= 34; j++) { ys.add(H * j / 34) }
  for (const n of nodes) { for (let k = -4; k <= 14; k++) { const y = n + k * R * 0.025; if (y >= 0 && y <= H) { ys.add(y) } } }
  ys.add(win.y0); ys.add(win.y1)
  const rowsY = [...ys].map(y => Math.round(y * 1e5) / 1e5).filter((y, i, a) => a.indexOf(y) === i).sort((a, b) => a - b)
  const skinCol = (a: number, y: number): RGB => {
    const streak = 0.8 + 0.2 * (0.5 + 0.5 * Math.sin(a * 23 + 3 * noise3(a, y * 3, 0, seed))) * (0.7 + 0.3 * noise3(a * 3, y * 0.6, 1, seed + 1))
    // At each node: the ridge darker, the sheath's scar under it a pale line.
    let node = 1
    for (const n of nodes) {
      node *= 1 - 0.45 * Math.exp(-Math.pow((y - n - R * 0.12) / (R * 0.05), 2))
      node *= 1 + 0.35 * Math.exp(-Math.pow((y - n - R * 0.02) / (R * 0.018), 2))
    }
    // Smoke: patches darker where it hung longest in the hearth's smoke; paler where hands lift it.
    const smoke = 0.72 + 0.28 * (0.5 + 0.5 * noise3(a * 1.4, y * 2.6, 2, seed + 2))
    const k = streak * node * smoke
    return [0.52 * k, 0.32 * k, 0.15 * k]
  }
  // Node ridges: the skin swells at each, the ridge sharp above the sheath's scar.
  const rAt = (y: number) => R * (1 + nodes.reduce((s, n) => s + 0.055 * Math.exp(-Math.pow((y - n - R * 0.12) / (R * 0.06), 2)) + 0.012 * Math.exp(-Math.pow((y - n - R * 0.02) / (R * 0.03), 2)), 0))
  const inWindow = (a: number, y: number) => y > win.y0 && y < win.y1 && Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < win.half
  // The crack: the wall parted by a hair along a ragged line down the back, from the rim.
  const crackW = (y: number) => y > H * 0.3 ? 0.05 * Math.min(1, (y - H * 0.3) / (H * 0.35)) : 0
  const pos: number[] = []; const col: number[] = []; const nor: number[] = []
  /** A quad a b c d; normals given per corner (the skin's, round), or the face's own. */
  const quad = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, ca: RGB, cb: RGB = ca, cc: RGB = ca, cd: RGB = ca, ns?: [Vector3, Vector3, Vector3, Vector3]) => {
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z)
    col.push(...ca, ...cb, ...cc, ...ca, ...cc, ...cd)
    const f = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a))
    if (f.lengthSq() < 1e-14) { f.subVectors(c, a).cross(new Vector3().subVectors(d, a)) }
    f.normalize()
    const [na, nb, nc, nd] = ns ?? [f, f, f, f]
    for (const n of [na, nb, nc, na, nc, nd]) { nor.push(n.x, n.y, n.z) }
  }
  const radial = (a: number, k: number) => new Vector3(Math.cos(a) * k, 0, Math.sin(a) * k)
  const P = (a: number, y: number, rr: number) => new Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr)
  const angleAt = (i: number, y: number) => {
    // The columns either side of the crack are pulled apart.
    let a = i / segA * Math.PI * 2
    const d = Math.atan2(Math.sin(a - crackA), Math.cos(a - crackA))
    const w = crackW(y) + 0.02 * Math.sin(y * 31) * (crackW(y) > 0 ? 1 : 0)
    if (Math.abs(d) < 0.16) { a += Math.sign(d || 1) * w * (1 - Math.abs(d) / 0.16) }
    return a
  }
  const cut: RGB = [0.66, 0.56, 0.38]; const inner: RGB = [0.62, 0.5, 0.32]; const dark: RGB = [0.18, 0.12, 0.07]
  for (let j = 0; j < rowsY.length - 1; j++) {
    const ya = rowsY[j] as number; const yb = rowsY[j + 1] as number
    for (let i = 0; i < segA; i++) {
      const a0 = i / segA * Math.PI * 2; const a1 = (i + 1) / segA * Math.PI * 2
      const am = (a0 + a1) / 2; const ym = (ya + yb) / 2
      if (inWindow(am, ym)) { continue }
      // The crack itself: a dark slit where two columns meet across it.
      const d0 = Math.atan2(Math.sin(a0 - crackA), Math.cos(a0 - crackA)); const d1 = Math.atan2(Math.sin(a1 - crackA), Math.cos(a1 - crackA))
      const slit = d0 < 0 && d1 >= 0 && crackW(ym) > 0
      const A0 = angleAt(i, ya); const A1 = angleAt(i + 1, ya); const B0 = angleAt(i, yb); const B1 = angleAt(i + 1, yb)
      const c0 = slit ? dark : skinCol(a0, ya); const c1 = slit ? dark : skinCol(a1, ya); const c2 = slit ? dark : skinCol(a1, yb); const c3 = slit ? dark : skinCol(a0, yb)
      // Outside, facing out.
      quad(P(A0, ya, rAt(ya)), P(B0, yb, rAt(yb)), P(B1, yb, rAt(yb)), P(A1, ya, rAt(ya)), c0, c3, c2, c1, [radial(A0, 1), radial(B0, 1), radial(B1, 1), radial(A1, 1)])
      // Inside, facing in (seen through the window and from above).
      if (ya > nodes[0]! + T) {
        quad(P(A0, ya, R - T), P(A1, ya, R - T), P(B1, yb, R - T), P(B0, yb, R - T), inner, inner, inner, inner, [radial(A0, -1), radial(A1, -1), radial(B1, -1), radial(B0, -1)])
      }
    }
  }
  // Cut faces: the rim, the window's edges, and the floors of the two cups (the nodes' diaphragms).
  const ring = (y: number, from: number, to: number, up: boolean) => {
    const n = Math.max(2, Math.round(segA * (to - from) / (Math.PI * 2)))
    for (let i = 0; i < n; i++) {
      const a0 = from + (to - from) * i / n; const a1 = from + (to - from) * (i + 1) / n
      const o0 = P(a0, y, rAt(y)); const o1 = P(a1, y, rAt(y)); const i0 = P(a0, y, R - T); const i1 = P(a1, y, R - T)
      if (up) { quad(o0, i0, i1, o1, cut) } else { quad(o0, o1, i1, i0, cut) }
    }
  }
  ring(H, 0, Math.PI * 2, true)
  const wa0 = Math.PI / 2 - win.half; const wa1 = Math.PI / 2 + win.half
  ring(win.y0, wa0, wa1, true)
  ring(win.y1, wa0, wa1, false)
  for (const a of [wa0, wa1]) {
    const s = a === wa0 ? 1 : -1
    for (let k = 0; k < 6; k++) {
      const y0 = win.y0 + (win.y1 - win.y0) * k / 6; const y1 = win.y0 + (win.y1 - win.y0) * (k + 1) / 6
      const q = [P(a, y0, rAt(y0)), P(a, y1, rAt(y1)), P(a, y1, R - T), P(a, y0, R - T)] as const
      if (s > 0) { quad(q[0], q[3], q[2], q[1], cut) } else { quad(q[0], q[1], q[2], q[3], cut) }
    }
  }
  // The floors of the cups: the node's wall across the bore, dark with old water at the middle one.
  for (const [y, c] of [[nodes[0]! + T, inner], [nodes[1]! + T * 0.6, [0.1, 0.075, 0.05] as RGB]] as const) {
    for (let i = 0; i < segA; i++) {
      const a0 = i / segA * Math.PI * 2; const a1 = (i + 1) / segA * Math.PI * 2
      quad(new Vector3(0, y, 0), P(a1, y, R - T), P(a0, y, R - T), new Vector3(0, y, 0), c)
    }
  }
  // Its foot: the node's underside, closed.
  for (let i = 0; i < segA; i++) {
    const a0 = i / segA * Math.PI * 2; const a1 = (i + 1) / segA * Math.PI * 2
    quad(new Vector3(0, 0.001, 0), P(a0, 0.001, rAt(0)), P(a1, 0.001, rAt(0)), new Vector3(0, 0.001, 0), [0.4, 0.3, 0.18])
  }
  // The hole for hanging, at the back of the ring above the window: a dark spot.
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new Float32BufferAttribute(col, 3))
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  // Its texture coordinates: around it and up it, at the timber's scale (roomParts woodBox), so the fibres run its length.
  const uv: number[] = []
  for (let i = 0; i < pos.length; i += 3) { uv.push(Math.atan2(pos[i + 2] as number, pos[i] as number) * R / 0.9, (pos[i + 1] as number) / 2.2) }
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return { geo, cup: nodes[1]! + T * 0.6 }
}

// ---------------------------------------------------------------- the telephone

/**
 * The black telephone, standing on y = 0, facing +z (the dial on its sloped
 * front), the handset across its cradle along x. Vertex coloured: black
 * body, the white number ring under the black finger wheel, the chrome stop.
 * About 21 cm wide.
 */
export function telephone (): { body: BufferGeometry, cordEnd: Vector3, lineEnd: Vector3 } {
  const parts: Part[] = []
  const black: RGB = [0.035, 0.034, 0.033]
  const W = 0.5
  // The body: the side profile (z forward, y up) extruded across x, its edges rounded.
  const prof = new Shape()
  const pts: Array<[number, number]> = [[-0.26, 0.0], [0.24, 0.0], [0.27, 0.03], [0.26, 0.075], [0.05, 0.19], [-0.16, 0.235], [-0.24, 0.215], [-0.27, 0.12], [-0.27, 0.03]]
  prof.moveTo(pts[0]![0], pts[0]![1])
  for (const p of pts.slice(1)) { prof.lineTo(p[0], p[1]) }
  prof.closePath()
  const body = new ExtrudeGeometry(prof, { depth: W - 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.022, bevelSegments: 3, curveSegments: 4 })
  body.rotateY(-Math.PI / 2)
  body.translate((W - 0.06) / 2, 0.0, 0)
  // Bakelite is moulded: smooth over its rounded edges, not faceted.
  body.deleteAttribute('normal'); body.deleteAttribute('uv')
  const smooth = mergeVertices(body, 1e-4)
  body.dispose()
  smooth.computeVertexNormals()
  smooth.setAttribute('uv', new Float32BufferAttribute(new Float32Array(smooth.getAttribute('position').count * 2), 2))
  parts.push({ geo: hue(smooth, black) })
  // The cradle: a raised saddle along the top's back, a horn at each end, the two hook buttons between.
  for (const s of [-1, 1]) {
    parts.push({ geo: hue(lathe([[0, 0], [0.06, 0], [0.065, 0.03], [0.055, 0.055], [0.0, 0.06]], 14), black), m: at(s * 0.2, 0.225, -0.08).multiply(new Matrix4().makeScale(1, 1, 1.2)) })
    parts.push({ geo: hue(lathe([[0, 0], [0.018, 0], [0.018, 0.03], [0.012, 0.036], [0, 0.036]], 8), [0.12, 0.12, 0.12]), m: at(s * 0.07, 0.24, -0.09) })
  }
  // The handset: a long grip arched over the cradle, the earpiece and the mouthpiece cups at its ends, face down.
  const hy = 0.31
  const grip: Vector3[] = []
  for (let i = 0; i <= 10; i++) { const t = i / 10; grip.push(new Vector3(-0.26 + 0.52 * t, hy + 0.035 * Math.sin(Math.PI * t), -0.08)) }
  parts.push({ geo: hue(tube(grip, (t) => 0.03 + 0.008 * Math.cos(Math.PI * (t - 0.5) * 2), 12), black) })
  for (const s of [-1, 1]) {
    const cup = lathe([[0, 0], [0.04, 0.002], [0.068, 0.012], [0.075, 0.035], [0.07, 0.06], [0.045, 0.075], [0.0, 0.078]], 20)
    cup.rotateX(Math.PI)
    parts.push({ geo: hue(cup, black), m: at(s * 0.235, hy + 0.035, -0.08) })
    // The perforated face of each cup, seen only from below: a dark disc.
    const face = disc(0.05, 20); face.rotateX(Math.PI / 2)
    parts.push({ geo: hue(face, [0.08, 0.08, 0.08]), m: at(s * 0.235, hy - 0.044, -0.08) })
  }
  // The dial on the front slope.
  const a0 = new Vector3(0, 0.075, 0.26); const a1 = new Vector3(0, 0.19, 0.05)
  const slope = a1.clone().sub(a0)
  const tilt = Math.atan2(slope.y, -slope.z)
  const centre = a0.clone().lerp(a1, 0.5).add(new Vector3(0, 0.024, 0.012))
  const face = (geo: BufferGeometry, lift: number, c: RGB | ((p: Vector3) => RGB)) => {
    // Lying in the x-y plane facing +z: tip it back to lie on the slope, facing up and forward.
    const m = new Matrix4().makeRotationX(-(Math.PI / 2 - tilt)).premultiply(new Matrix4().makeTranslation(0, 0, 0))
    const n = new Vector3(0, Math.sin(Math.PI / 2 - tilt), Math.cos(Math.PI / 2 - tilt)).normalize()
    m.setPosition(centre.clone().addScaledVector(n, lift))
    parts.push({ geo: hue(geo, c), m })
  }
  const R = 0.1
  // The white ring with the numbers, the black wheel with its ten holes over it, the white centre with the house's number.
  // The holes run round from the top right, leaving the gap at the stop; a digit printed under each.
  const holeA = (k: number) => Math.PI * 0.32 + k * (Math.PI * 1.45 / 9)
  face(disc(R * 0.98, 40), 0.0, (p) => {
    for (let k = 0; k < 10; k++) {
      const a = holeA(k)
      if (Math.hypot(p.x - Math.cos(a) * R * 0.72, p.y - Math.sin(a) * R * 0.72) < R * 0.06) { return [0.08, 0.08, 0.08] }
    }
    return [0.92, 0.91, 0.87]
  })
  const wheel = new Shape()
  wheel.absarc(0, 0, R, 0, Math.PI * 2, false)
  for (let k = 0; k < 10; k++) {
    const a = holeA(k)
    const h = new Path(); h.absarc(Math.cos(a) * R * 0.72, Math.sin(a) * R * 0.72, R * 0.16, 0, Math.PI * 2, true)
    wheel.holes.push(h)
  }
  const hub = new Path(); hub.absarc(0, 0, R * 0.36, 0, Math.PI * 2, true); wheel.holes.push(hub)
  face(new ExtrudeGeometry(wheel, { depth: 0.012, bevelEnabled: false, curveSegments: 10 }), 0.002, black)
  face(disc(R * 0.35, 24), 0.006, (p) => Math.abs(p.y) < R * 0.05 && Math.abs(p.x) < R * 0.22 ? [0.25, 0.25, 0.25] : [0.94, 0.93, 0.9])
  // The finger stop: a curved chrome hook at the bottom right.
  const stopA = -Math.PI * 0.35
  const stopPts = [0.55, 0.75, 0.95].map(f => new Vector3(Math.cos(stopA) * R * f, Math.sin(stopA) * R * f, 0.022 - 0.01 * f))
  const stop = tube(stopPts, () => 0.006, 6)
  face(stop, 0.0, [0.75, 0.75, 0.74])
  // The cord from the handset's mouthpiece end, coiled, down to the body's left side; the line cord out at the back.
  const coil: Vector3[] = []
  for (let i = 0; i <= 90; i++) {
    const t = i / 90; const a = t * Math.PI * 30
    const c = new Vector3(-0.29 - 0.08 * Math.sin(Math.PI * t), hy - 0.02 - 0.26 * t, -0.08 + 0.1 * t)
    coil.push(c.add(new Vector3(0, Math.cos(a) * 0.011, Math.sin(a) * 0.011)))
  }
  parts.push({ geo: hue(tube(coil, () => 0.004, 4), black) })
  return { body: merge(parts), cordEnd: new Vector3(-0.29, 0.03, 0.02), lineEnd: new Vector3(0, 0.03, -0.29) }
}

/** A flat disc of radius r in the x-y plane, facing +z. */
function disc (r: number, n: number) { const s = new Shape(); s.absarc(0, 0, r, 0, Math.PI * 2, false); return new ShapeGeometry(s, n) }

// ---------------------------------------------------------------- footwear

/** The outline of a sole: `len` long, toe toward +z, as half widths along it. */
const soleHalf = (t: number) => 0.5 * (0.62 + 0.32 * Math.sin(Math.PI * Math.min(1, t * 1.12)) + 0.1 * Math.exp(-Math.pow((t - 0.72) / 0.15, 2))) * Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, t)))), 0.32)
/** Rows along a sole: close together at heel and toe, where the outline turns. */
const along = (i: number, n: number) => (1 - Math.cos(Math.PI * i / n)) / 2

/**
 * A house slipper of leatherette: a flat sole, rounded at heel and toe, and
 * an upper over the front half of the foot, arched and closed at the toe,
 * its opening bound with piping. `len` long, standing on y = 0, toe toward +z,
 * the sole and piping in `trim`, the upper in `col`.
 */
export function slipper (len: number, col: RGB, trim: RGB): BufferGeometry {
  const W = len * 0.37
  const parts: Part[] = []
  const rows = 18; const cols = 10
  const outline = (t: number) => W * soleHalf(t)
  const sole: Vector3[][] = []; const under: Vector3[][] = []
  for (let i = 0; i <= rows; i++) {
    const t = along(i, rows)
    const top: Vector3[] = []; const bot: Vector3[] = []
    for (let j = 0; j <= cols; j++) {
      const s = j / cols * 2 - 1
      const z = len * (t - 0.5)
      top.push(new Vector3(s * outline(t), 0.028 - 0.004 * s * s, z)); bot.push(new Vector3(s * outline(t) * 0.97, 0.002, z))
    }
    sole.push(top); under.push(bot)
  }
  parts.push({ geo: hue(skin(sole), trim) })
  parts.push({ geo: hue(skin(under, { flip: true }), [trim[0] * 0.6, trim[1] * 0.6, trim[2] * 0.6]) })
  // The sole's edge: a band round it.
  const edge: Vector3[][] = [[], []]
  for (let k = 0; k <= 64; k++) {
    const u = k / 64
    const t = along(u < 0.5 ? u * 2 : 2 - u * 2, 1); const s = u < 0.5 ? 1 : -1
    const x = s * outline(t); const z = len * (t - 0.5)
    edge[0]!.push(new Vector3(x * 0.97, 0.002, z)); edge[1]!.push(new Vector3(x, 0.028 - 0.004, z))
  }
  parts.push({ geo: hue(skin(edge), [trim[0] * 0.8, trim[1] * 0.8, trim[2] * 0.8]) })
  // The upper: from the toe back to the opening at 45 % of the length, arched over the foot.
  const up: Vector3[][] = []
  const t0 = 0.42; const urows = 14
  for (let i = 0; i <= urows; i++) {
    // Rows closer toward the toe, where the upper turns down round it.
    const t = 1 - (1 - t0) * Math.pow(i / urows, 1.6)
    const h = len * 0.15 * Math.pow(Math.max(0, Math.min(1, (1 - t) / 0.2)), 0.35) * (1 - 0.15 * (1 - (t - t0) / (1 - t0)))
    const row: Vector3[] = []
    for (let j = 0; j <= cols; j++) {
      const s = j / cols * 2 - 1
      const a = s * Math.PI / 2
      row.push(new Vector3(Math.sin(a) * outline(t) * 1.01, 0.026 + Math.cos(a) * h + 0.006 * Math.sin(i * 1.7 + j), len * (t - 0.5)))
    }
    up.push(row)
  }
  parts.push({ geo: hue(skin(up), (p) => { const k = 0.9 + 0.1 * Math.sin(p.x * 80) * Math.sin(p.z * 60); return [col[0] * k, col[1] * k, col[2] * k] }) })
  parts.push({ geo: hue(skin(up, { flip: true }), [col[0] * 0.5, col[1] * 0.5, col[2] * 0.5]) })
  // The piping round the opening.
  const pipe = (up[urows] as Vector3[]).map(p => p.clone())
  parts.push({ geo: hue(tube(pipe, () => 0.006, 5), trim) })
  return merge(parts)
}

/**
 * A leather shoe: a sole and heel, and an upper drawn up from the sole's
 * edge round the foot to an opening at the heel and a lace-up over the
 * instep; toe toward +z, standing on y = 0. Vertex coloured (`col` the
 * leather, the sole darker).
 */
export function shoe (len: number, col: RGB, high: number): BufferGeometry {
  const W = len * 0.36
  const parts: Part[] = []
  const rows = 20; const cols = 14
  const outline = (t: number) => W * soleHalf(t)
  const R: Vector3[][] = []
  for (let i = 0; i <= rows; i++) {
    const t = along(i, rows)
    // The height of the upper: low at the toe, rising over the instep, down to the opening at the heel.
    const h = len * (t > 0.62 ? 0.1 + 0.2 * Math.pow((1 - t) / 0.38, 0.6) * (1 - Math.pow((1 - t) / 0.38, 4) * 0.2) : t > 0.25 ? 0.22 + 0.06 * (0.62 - t) : high * len * (0.9 + 0.1 * t / 0.25))
    // Over the heel and the back of the instep the top is the opening: the surface dips to the insole there.
    const open = t < 0.45 ? Math.min(1, (0.45 - t) / 0.08) : 0
    const row: Vector3[] = []
    for (let j = 0; j <= cols; j++) {
      const s = j / cols * 2 - 1
      const a = s * Math.PI / 2
      const dip = open * Math.exp(-Math.pow(a / 0.95, 4))
      row.push(new Vector3(Math.sin(a) * outline(t) * 1.02 * (1 - 0.15 * dip), 0.035 + Math.cos(a) * h * Math.sqrt(Math.max(0.05, Math.cos(a))) * (1 - 0.92 * dip), len * (t - 0.5)))
    }
    R.push(row)
  }
  const insole = len * 0.06
  parts.push({ geo: hue(skin(R), (p) => {
    if (p.y < 0.035 + insole && Math.abs(p.x) < W * 0.32 && p.z < len * -0.05) { return [0.32, 0.26, 0.2] }
    const shine = 1 + 0.25 * Math.exp(-Math.pow((p.z - len * 0.4) / (len * 0.08), 2)); return [col[0] * shine, col[1] * shine, col[2] * shine]
  }) })
  parts.push({ geo: hue(skin(R, { flip: true }), [0.3, 0.25, 0.2]) })
  // The sole and the heel block.
  const sole = new ExtrudeGeometry(soleShape(len, W), { depth: 0.03, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1 })
  sole.rotateX(Math.PI / 2); sole.translate(0, 0.036, 0)
  parts.push({ geo: hue(sole, [0.12, 0.1, 0.08]) })
  parts.push({ geo: hue(new ExtrudeGeometry(soleShape(len * 0.3, W * 0.9), { depth: 0.05, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 0.05, -len * 0.33), [0.1, 0.08, 0.07]) })
  // Laces over the instep.
  for (let k = 0; k < 4; k++) {
    const z = len * (0.02 + k * 0.05); const y = len * (0.2 - k * 0.018) + 0.035
    parts.push({ geo: hue(tube([new Vector3(-W * 0.18, y, z), new Vector3(0, y + 0.004, z + 0.004), new Vector3(W * 0.18, y, z)], () => 0.004, 4), [0.08, 0.07, 0.06]) })
  }
  return merge(parts)
}

/** The sole's outline as a shape in x, -z (it is turned flat when used). */
function soleShape (len: number, W: number) {
  const s = new Shape()
  const n = 24
  for (let i = 0; i <= n; i++) { const t = along(i, n); const p = [W * soleHalf(t), len * (t - 0.5)] as const; if (i === 0) { s.moveTo(p[0], p[1]) } else { s.lineTo(p[0], p[1]) } }
  for (let i = n; i >= 0; i--) { const t = along(i, n); s.lineTo(-W * soleHalf(t), len * (t - 0.5)) }
  return s
}

export { flipFaces }
