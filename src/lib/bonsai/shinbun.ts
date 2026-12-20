// The newspaper on the living-room table, and the papers in the rack.
//
// What a Japanese broadsheet of the mid 1980s is, from front pages of the
// Asahi, Yomiuri, Mainichi and regional papers of Shōwa 55-62:
//
// - The page is 406 by 545 mm (the 新聞 broadsheet), read right to left and
//   top to bottom. Body type runs in 15 bands (段) stacked down the page, each
//   about 34 mm tall; in each band the lines run down, one beside the next,
//   from the right. In 1985 a band held 14 characters a line (15 until the
//   early 1980s, 13, then 12 and 11 later as type grew); the type was a
//   flattened Mincho, wider than tall. Thin rules divide the bands.
// - The masthead (題字) is a vertical block at the top right: the name in a
//   heavy brush or seal face over a patterned, screened ground. Across the
//   very top a thin strip in horizontal type carries the date in the era
//   calendar (昭和60年（1985年）4月23日 火曜日), the issue number (日刊
//   第xxxxx号), the publisher, and on every paper the line (第三種郵便物認可),
//   its postal licence; the edition (13版) sits at the top left.
// - The lead headline stands beside the masthead, vertical, in very heavy
//   Gothic, often white out of a black or screened band; its decks are in
//   Mincho, smaller as they go. A halftone photograph spans several bands,
//   its caption under it in small Gothic ending ＝date, place.
// - Small boxes: the weather (天気) with sun, cloud and umbrella; the day's
//   contents (きょうの紙面) with page numbers; the front-page column at the
//   bottom left in a ruled box (like 天声人語), its paragraphs run on and
//   divided by ▼.
// - Along the foot, the lower three bands are eight book advertisements
//   (三段八割), each a box with the title in bold, a line, the publisher's
//   name across its foot and the price.
// - The outer sheet opened flat shows the front page on the right and the
//   last page on the left: the television and radio page (ラテ欄), channels
//   in boxes across the top, each a narrow column of programmes written
//   across, times first, morning above and the evening larger below; radio
//   under it. Inside pages: the stock tables, a four-panel comic drawn as a
//   vertical strip, the go problem with its diagram, sports with a large
//   photograph, classified advertisements.
// - Newsprint: grey-cream, fibres in it, the reverse page showing through
//   faintly; ink a soft warm black, never quite solid; the screened bands
//   a little out of register. Papers come folded in half across the middle
//   and at the spine, and keep both creases standing when opened.
//
// Built here: an invented regional paper, 山里新報 (shinbunText.ts), drawn
// on one canvas: the open spread (the front page and the television page),
// the inside spread behind it at a third of the size (seen where the corner
// is turned down and under the edge that hangs over the table), and four
// earlier front pages for the rack. The canvas is kept as one channel of
// grey (R8, a quarter of the memory of colour): the paper's warmth is the
// material's colour and its yellowed edges the vertex colour. The two
// creases are a small normal map. The open paper and the rack's papers are
// one mesh, so the room draws no more than before; the rack's papers answer
// "what is this?" for the rack.

import {
  BufferGeometry, BoxGeometry, DataTexture, DoubleSide, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter,
  Matrix4, Mesh, MeshStandardMaterial, NoColorSpace, RedFormat, UnsignedByteType, Vector2,
  ClampToEdgeWrapping, CanvasTexture, type Intersection, type Object3D, type Raycaster
} from 'three'
import { makeRng, rand, smooth } from './rng'
import { canvas, hasJapaneseFont, drawn } from './textures'
import { merge } from './roomParts'
import type { HouseKit } from './room'
import type { Shades } from './roomsFrame'
import { FRONT, BEFORE, FILLER, CHANNELS, TV, TV_NOTES, RADIO, RADIO_PROGRAMS, TV_PICK, ADS, AD_COPY, INSIDE, PAPER, eraDate, type Story } from './shinbunText'

const MINCHO = '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif'
const GOTHIC = '"Hiragino Kaku Gothic StdN", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans CJK JP", sans-serif'

/** The day of the paper on the table: no simulation date reaches the room, so a spring Tuesday of Shōwa 60. */
export const PAPER_DAY = new Date(1985, 3, 23)

// ---------------------------------------------------------------- the canvas
// One canvas of grey. F: the open spread, two pages of 1536 by 2064 (3.78 px a millimetre).
// B: the spread behind it, two pages of 512. S: four earlier front pages, the top 130 mm of each. E: a strip of folded edges.
const AW = 3072; const AH = 2752
const F = { x: 0, y: 0, w: 3072, h: 2064 }
const B = { x: 0, y: 2064, w: 1024, h: 688 }
const S = { x: 1024, y: 2064, w: 2048, h: 656 }
const E = { x: 1024, y: 2720, w: 2048, h: 32 }
const PW = 406; const PH = 545
/** The type area, in millimetres on the page, and the bands. */
const L = 13; const R = 393; const TOP = 20; const DAN = 34.07
const danY = (d: number) => TOP + d * DAN
const BODY = 2.62
const PITCH = 3.2
const SQ = 0.88
const INK = 'rgb(34,34,34)'
const PAPERC = 'rgb(244,244,244)'

type Ctx = CanvasRenderingContext2D
interface Page {
  ctx: Ctx, lod: boolean, yMax: number, r: () => number
  /** What body type must keep out of (headlines with their decks, photographs, captions, the map), with a margin. */
  keepOut: Rect[]
  /** The headlines and decks as set, and every line of body type as set: the check compares them. */
  heads: Rect[]
  body: Rect[]
  /** Where each line of body type began and what with, so no two lines side by side begin alike. */
  starts: Array<{ x: number, d: number, key: string }>
}
/** x0, y0, x1, y1 in millimetres on the page. */
type Rect = [number, number, number, number]
const meets = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
/** Reserve a rectangle: nothing in body type is set across it. */
const reserve = (p: Page, r: Rect, margin = 1.2, head = true) => {
  p.keepOut.push([r[0] - margin, r[1] - margin, r[2] + margin, r[3] + margin])
  if (head) { p.heads.push(r) }
}

/**
 * Whether the system has Japanese type (hasJapaneseFont, textures.ts). Without it every character would be a
 * box (tofu); the paper is then greeked instead: each character a stroke of ink in the same place, heavy type
 * as heavy bars, so the page keeps its columns, headlines and rhythm and shows no boxes.
 */
let greek = false
/** A cheap scatter for the greeked strokes' broken rhythm. */
const hash = (x: number, y: number) => { const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return h - Math.floor(h) }
function greekCell (ctx: Ctx, cx: number, cy: number, size: number) {
  if (hash(cx, cy) < 0.1) { return }
  const heavy = /^(900|800|700)/.test(ctx.font)
  if (heavy) { ctx.fillRect(cx - size * 0.36, cy - size * 0.4, size * 0.72, size * 0.8) } else { ctx.fillRect(cx - size * 0.11, cy - size * 0.5, size * 0.22, size) }
}

// ---------------------------------------------------------------- vertical type
const HANG = '、。，．'
const SMALL = 'ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ'
const TURN = 'ー－―‐…‥〜～（）「」『』〈〉《》【】［］＝=-'

/** Split into cells: one character each, or a ⟨run⟩ set upright across one cell. */
function cells (s: string) {
  const out: string[] = []
  for (let i = 0; i < s.length; i++) {
    const ch = s[i] as string
    if (ch === '⟨') { const j = s.indexOf('⟩', i); out.push(s.slice(i + 1, j)); i = j } else { out.push(ch) }
  }
  return out
}

/** One character in a vertical line, centred on (cx, cy), in a cell `size` across. */
function glyph (ctx: Ctx, ch: string, cx: number, cy: number, size: number) {
  if (ch === '\u3000' || ch === ' ') { return }
  if (greek) { if (!HANG.includes(ch)) { greekCell(ctx, cx, cy, size) } return }
  if (ch.length > 1 || (ch >= '0' && ch <= '9')) {
    // Tate-chu-yoko: the digits across, squeezed into the cell.
    const w = ctx.measureText(ch).width
    const k = Math.min(1, size * 0.96 / Math.max(w, 0.001))
    ctx.save(); ctx.translate(cx, cy); ctx.scale(k, 1); ctx.fillText(ch, 0, 0); ctx.restore()
    return
  }
  if (HANG.includes(ch)) { ctx.fillText(ch, cx + size * 0.58, cy - size * 0.56); return }
  if (SMALL.includes(ch)) { ctx.fillText(ch, cx + size * 0.1, cy - size * 0.1); return }
  if (TURN.includes(ch)) { ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.PI / 2); ctx.fillText(ch, 0, 0); ctx.restore(); return }
  ctx.fillText(ch, cx, cy)
}

/** A single vertical line of `s` from (cx, y0) down, each cell `size` and `step` apart. Returns where it ended. */
function vline (ctx: Ctx, s: string, cx: number, y0: number, size: number, font: string, step = size, squash = 1) {
  ctx.font = font
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  const cs = cells(s)
  ctx.save(); ctx.translate(cx, y0); ctx.scale(1, squash)
  cs.forEach((ch, i) => glyph(ctx, ch, 0, (i + 0.5) * step / squash, size))
  ctx.restore()
  return y0 + cs.length * step
}

/** A cursor through a story's text: its own words, then more from the pool, never running dry. */
class Text {
  private cs: string[]
  i = 0
  constructor (body: string, more: string[], r: () => number) {
    let t = body
    // The general prose in an order of its own for each story, starting at a paragraph of its own; then the story again.
    const extra = more.slice().sort(() => r() - 0.5)
    const from = Math.floor(r() * Math.max(1, extra.length))
    for (let k = 0; k < extra.length; k++) { t += extra[(from + k) % extra.length] as string }
    t += body
    this.cs = cells(t.replace(/\n/g, '¶'))
  }

  /** The next few characters, without moving. */
  key (n = 8) { let s = ''; for (let k = 0; k < n; k++) { s += this.cs[(this.i + k) % this.cs.length] } return s }
  /** On past the end of the next sentence. */
  skipSentence () { for (let k = 0; k < 200; k++) { const ch = this.next(); if (ch === '。' || ch === '¶') { break } } }
  peek () { return this.cs[this.i % this.cs.length] as string }
  next () { return this.cs[this.i++ % this.cs.length] as string }
}

/**
 * Flow text into the bands from d0 to d1 between x0 and x1 (mm), right to left in each band, band after band.
 * `span(d)` can narrow the band (for a headline or a photograph). Draws the band rules between. Body type: flattened Mincho.
 */
function flow (p: Page, t: Text, x0: number, x1: number, d0: number, d1: number, span?: (d: number) => [number, number] | null, rules = true) {
  const { ctx } = p
  const n = 14
  const cellH = (DAN - 1.6) / n
  ctx.fillStyle = INK
  ctx.font = `${BODY}px ${MINCHO}`
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  for (let d = d0; d <= d1; d++) {
    const s = span ? span(d) : [x0, x1] as [number, number]
    if (!s) { continue }
    const [a, b] = s
    const y0 = danY(d) + 0.8
    const y1 = y0 + n * cellH
    // The rule under the band runs under the lines set in it, broken where a headline or photograph stands.
    let run: [number, number] | null = null
    const rule = () => { if (run && rules && d < d1) { ctx.fillStyle = INK; ctx.fillRect(run[0], danY(d + 1) - 0.12, run[1] - run[0], 0.24) } run = null }
    let first = true
    for (let x = b - BODY / 2 - 0.3; x - BODY / 2 > a; x -= PITCH) {
      const line: Rect = [x - BODY / 2, y0, x + BODY / 2, y1]
      if (p.keepOut.some(k => meets(k, line))) { rule(); continue }
      run = run ? [x - PITCH / 2, run[1]] : [x - PITCH / 2, x + PITCH / 2]
      if (run[1] > b) { run[1] = b }
      if (run[0] < a) { run[0] = a }
      // A new paragraph starts on a new line, one cell in.
      let k = 0
      if (t.peek() === '¶') { t.next(); if (!first) { k = 1 } }
      first = false
      // Never two lines side by side (in this story or the next) beginning with the same words.
      for (let tries = 0; tries < 6 && p.starts.some(o => o.d === d && Math.abs(o.x - x) < PITCH * 1.6 && o.key === t.key()); tries++) { t.skipSentence() }
      p.starts.push({ x, d, key: t.key() })
      p.body.push(line)
      if (y0 > p.yMax) { for (let j = 0; j < n; j++) { if (t.next() === '¶') { break } } continue }
      ctx.fillStyle = INK
      if (p.lod) {
        // Far: the line as a broken run of grey, its length the line's.
        ctx.globalAlpha = 0.32
        let y = y0 + k * cellH
        while (y < y1) { const len = rand(p.r, 2, 14) * cellH; ctx.fillRect(x - BODY * 0.3, y, BODY * 0.6, Math.min(len, y1 - y)); y += len + cellH * rand(p.r, 0.3, 1.2) }
        ctx.globalAlpha = 1
        for (let j = 0; j < 40; j++) { if (t.next() === '¶') { break } }
        continue
      }
      ctx.save(); ctx.translate(x, y0); ctx.scale(1, SQ)
      for (; k < n; k++) {
        const ch = t.peek()
        if (ch === '¶') { break }
        t.next()
        glyph(ctx, ch, 0, (k + 0.5) * cellH / SQ, BODY)
      }
      // No line starts with a comma or full stop: it hangs below the last cell (ぶら下げ).
      if (HANG.includes(t.peek())) { glyph(ctx, t.next(), 0, (n + 0.5) * cellH / SQ, BODY) }
      ctx.restore()
    }
    rule()
  }
}

/** Headline and decks, right to left from x1, in the top of a block. Returns the width used. */
function heads (p: Page, s: Story, x1: number, y0: number, h: number, o: { size: number, band?: boolean, gothic?: boolean } ) {
  const { ctx } = p
  let x = x1
  const len = cells(s.head).length
  const size = Math.min(o.size, (h - 4) / len)
  const w = size * 1.18
  if (o.band) {
    // White out of black: the black a hair off the letters' register.
    ctx.fillStyle = INK
    ctx.fillRect(x - w - 0.6, y0, w + 0.6, Math.min(h, len * size + 5))
    ctx.fillStyle = 'rgba(34,34,34,0.18)'
    ctx.fillRect(x - w - 0.2, y0 + 0.4, w + 0.6, Math.min(h, len * size + 5))
    ctx.fillStyle = PAPERC
    vline(ctx, s.head, x - w / 2 + 0.25, y0 + 2.5 + 0.2, size, `900 ${size}px ${GOTHIC}`)
  } else {
    ctx.fillStyle = INK
    vline(ctx, s.head, x - w / 2, y0 + 1.5, size, `${o.gothic === false ? '800' : '900'} ${size}px ${o.gothic === false ? MINCHO : GOTHIC}`)
  }
  let bottom = y0 + (o.band ? Math.min(h, len * size + 5) : 1.5 + len * size)
  x -= w + 1.6
  ctx.fillStyle = INK
  s.subs.forEach((sub, i) => {
    const n = cells(sub).length
    const sz = Math.min(size * (i === 0 ? 0.56 : 0.42), (h - 4) / n)
    vline(ctx, sub, x - sz / 2, y0 + 2 + i * 1.5, sz, `${i === 0 ? 700 : 600} ${sz}px ${MINCHO}`)
    bottom = Math.max(bottom, y0 + 2 + i * 1.5 + n * sz)
    x -= sz * 1.25 + 0.8
  })
  // The headline's whole rectangle, decks and all, is kept clear of body type.
  reserve(p, [x + 0.4, y0, x1, bottom])
  return x1 - x
}

/** A screen of dots at 45 degrees, for tints and photographs. */
function screenPattern (ctx: Ctx, cell: number, k: number) {
  const { c, ctx: x } = canvas(cell * 2, cell * 2)
  x.fillStyle = PAPERC; x.fillRect(0, 0, cell * 2, cell * 2)
  x.fillStyle = INK
  const rr = cell * Math.sqrt(k) * 0.56
  for (const [a, b] of [[0, 0], [cell, cell], [cell * 2, 0], [0, cell * 2], [cell * 2, cell * 2]]) { x.beginPath(); x.arc(a as number, b as number, rr, 0, Math.PI * 2); x.fill() }
  return ctx.createPattern(c, 'repeat') as CanvasPattern
}

/**
 * A halftone: the picture drawn by `paint` into a small canvas of tones, then set as dots on a 45 degree screen.
 * Pitch in mm; the dots are big enough to see close, as a 65-line screen on newsprint is.
 */
function halftone (p: Page, x: number, y: number, w: number, h: number, pitch: number, paint: (c: Ctx, w: number, h: number) => void) {
  const { ctx } = p
  const sw = 220; const sh = Math.round(sw * h / w)
  const { ctx: pc } = canvas(sw, sh)
  paint(pc, sw, sh)
  const img = pc.getImageData(0, 0, sw, sh).data
  const tone = (u: number, v: number) => {
    const i = (Math.min(sh - 1, Math.max(0, Math.floor(v * sh))) * sw + Math.min(sw - 1, Math.max(0, Math.floor(u * sw)))) * 4
    return 1 - (img[i] as number) / 255
  }
  ctx.save()
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip()
  ctx.fillStyle = PAPERC; ctx.fillRect(x, y, w, h)
  ctx.fillStyle = INK
  const c45 = Math.SQRT1_2
  const n = Math.ceil((w + h) / pitch) + 2
  for (let i = -n; i <= n; i++) {
    for (let j = 0; j <= 2 * n; j++) {
      // The screen's grid turned 45 degrees about the picture's corner.
      const gx = (i + j) * pitch * c45; const gy = (j - i) * pitch * c45
      if (gx < -pitch || gy < -pitch || gx > w + pitch || gy > h + pitch) { continue }
      const d = tone(gx / w, gy / h)
      if (d < 0.04) { continue }
      const rad = pitch * 0.62 * Math.sqrt(d) * (0.94 + p.r() * 0.12)
      ctx.beginPath(); ctx.arc(x + gx, y + gy, rad, 0, Math.PI * 2); ctx.fill()
    }
  }
  ctx.restore()
  ctx.fillStyle = INK
  ctx.fillRect(x, y, w, 0.25); ctx.fillRect(x, y + h - 0.25, w, 0.25); ctx.fillRect(x, y, 0.25, h); ctx.fillRect(x + w - 0.25, y, 0.25, h)
}

/** The photograph: the prize juniper on its stand, against the hall's plain backdrop. Light is 255. */
function paintBonsai (c: Ctx, w: number, h: number, r: () => number) {
  const bg = c.createLinearGradient(0, 0, w * 0.3, h)
  bg.addColorStop(0, '#d8d8d8'); bg.addColorStop(0.7, '#a9a9a9'); bg.addColorStop(1, '#8a8a8a')
  c.fillStyle = bg; c.fillRect(0, 0, w, h)
  // The display shelf and its cloth, the stand's dark top, the pot.
  c.fillStyle = '#3a3a3a'; c.fillRect(0, h * 0.86, w, h * 0.14)
  c.fillStyle = '#5c5c5c'; c.fillRect(0, h * 0.86, w, h * 0.015)
  c.fillStyle = '#232323'; c.fillRect(w * 0.18, h * 0.76, w * 0.64, h * 0.05)
  c.fillRect(w * 0.2, h * 0.81, w * 0.04, h * 0.05); c.fillRect(w * 0.76, h * 0.81, w * 0.04, h * 0.05)
  c.fillStyle = '#4b4b4b'; c.fillRect(w * 0.31, h * 0.66, w * 0.38, h * 0.1)
  c.fillStyle = '#787878'; c.fillRect(w * 0.3, h * 0.655, w * 0.4, h * 0.018)
  c.fillStyle = '#2e2e2e'; c.fillRect(w * 0.34, h * 0.745, w * 0.05, h * 0.016); c.fillRect(w * 0.61, h * 0.745, w * 0.05, h * 0.016)
  // The trunk: a twist rising from the soil, leaning left then over to the right; white deadwood running up it.
  const trunk = (off: number, width: number, col: string) => {
    c.strokeStyle = col; c.lineWidth = width; c.lineCap = 'round'
    c.beginPath(); c.moveTo(w * 0.52 + off, h * 0.66)
    c.bezierCurveTo(w * 0.36 + off, h * 0.56, w * 0.62 + off, h * 0.46, w * 0.46 + off, h * 0.36)
    c.bezierCurveTo(w * 0.36 + off, h * 0.29, w * 0.5 + off, h * 0.22, w * 0.6 + off, h * 0.2)
    c.stroke()
  }
  // Thick at the root, thinning to the apex: the same curve drawn narrower and shorter, again and again.
  for (let k = 0; k < 6; k++) {
    c.save(); c.beginPath(); c.rect(0, h * (0.2 + k * 0.08), w, h); c.clip()
    trunk(0, w * (0.03 + k * 0.012), k % 2 ? '#353535' : '#3d3d3d')
    c.restore()
  }
  trunk(w * 0.01, w * 0.018, '#e6e6e6')
  trunk(-w * 0.014, w * 0.008, '#cfcfcf')
  trunk(w * 0.016, w * 0.004, '#9a9a9a')
  // Branches out to the pads.
  c.strokeStyle = '#333'; c.lineWidth = w * 0.012
  const pads: Array<[number, number, number]> = [[0.27, 0.42, 0.13], [0.72, 0.37, 0.14], [0.56, 0.18, 0.12], [0.36, 0.26, 0.1], [0.8, 0.52, 0.08], [0.44, 0.1, 0.07]]
  for (const [px, py] of pads) { c.beginPath(); c.moveTo(w * 0.48, h * 0.38); c.quadraticCurveTo(w * (px + 0.48) / 2, h * (py + 0.42) / 2, w * px, h * py); c.stroke() }
  // Foliage pads: dark masses, lit along their tops.
  for (const [px, py, s] of pads) {
    for (let k = 0; k < 160; k++) {
      const a = r() * Math.PI * 2; const d = Math.sqrt(r())
      const x = w * (px + Math.cos(a) * d * s); const y = h * (py + Math.sin(a) * d * s * 0.42)
      const lit = (h * py - y) / (h * s * 0.42)
      const g = Math.round(40 + 70 * Math.max(0, lit) + r() * 30)
      c.fillStyle = `rgb(${g},${g},${g})`
      c.beginPath(); c.arc(x, y, w * rand(r, 0.007, 0.022), 0, Math.PI * 2); c.fill()
    }
  }
  // The name card on the shelf.
  c.fillStyle = '#efefef'; c.fillRect(w * 0.83, h * 0.79, w * 0.1, h * 0.06)
}

/** The second photograph: carp streamers on a line over a river, hills behind. */
function paintKoi (c: Ctx, w: number, h: number, r: () => number) {
  c.fillStyle = '#e2e2e2'; c.fillRect(0, 0, w, h)
  c.fillStyle = '#8c8c8c'
  c.beginPath(); c.moveTo(0, h * 0.62)
  for (let i = 0; i <= 10; i++) { c.lineTo(w * i / 10, h * (0.5 + 0.1 * Math.sin(i * 1.3) + r() * 0.04)) }
  c.lineTo(w, h); c.lineTo(0, h); c.fill()
  c.fillStyle = '#5a5a5a'; c.fillRect(0, h * 0.78, w, h * 0.22)
  c.fillStyle = '#9a9a9a'; for (let i = 0; i < 30; i++) { c.fillRect(r() * w, h * (0.8 + r() * 0.18), w * 0.06, 1) }
  c.strokeStyle = '#333'; c.lineWidth = 1
  for (const [y0, y1] of [[0.18, 0.3], [0.34, 0.46]]) {
    c.beginPath(); c.moveTo(0, h * (y0 as number)); c.quadraticCurveTo(w / 2, h * ((y1 as number) + 0.06), w, h * (y0 as number)); c.stroke()
    for (let i = 0; i < 7; i++) {
      const u = (i + 0.5) / 7; const y = h * ((y0 as number) + ((y1 as number) + 0.06 - (y0 as number)) * 4 * u * (1 - u) * 0.5)
      const dark = i % 3 === 0 ? '#202020' : i % 3 === 1 ? '#6a6a6a' : '#b0b0b0'
      c.fillStyle = dark
      c.beginPath(); c.ellipse(w * u + w * 0.03, y + h * 0.05, w * 0.035, h * 0.03, 0.3, 0, Math.PI * 2); c.fill()
      c.beginPath(); c.moveTo(w * u + w * 0.06, y + h * 0.06); c.lineTo(w * u + w * 0.09, y + h * 0.04); c.lineTo(w * u + w * 0.085, y + h * 0.1); c.fill()
    }
  }
}

/** Newsprint: the grey-cream ground, fibres, and the reverse page showing faintly through. */
function newsprint (ctx: Ctx, x: number, y: number, w: number, h: number, r: () => number, through: HTMLCanvasElement | null, tx?: [number, number, number, number]) {
  ctx.fillStyle = PAPERC; ctx.fillRect(x, y, w, h)
  if (through && tx) {
    // The page behind, mirrored, soft, a few percent.
    ctx.save(); ctx.globalAlpha = 0.075; ctx.filter = 'blur(1.5px)'
    ctx.translate(x + w, y); ctx.scale(-1, 1)
    ctx.drawImage(through, tx[0], tx[1], tx[2], tx[3], 0, 0, w, h)
    ctx.restore()
  }
  const n = Math.round(w * h / 900)
  for (let i = 0; i < n; i++) {
    const g = r() < 0.75 ? 205 + Math.floor(r() * 30) : 252
    ctx.strokeStyle = `rgba(${g},${g},${g},${rand(r, 0.25, 0.6)})`
    ctx.lineWidth = rand(r, 0.3, 0.9)
    const fx = x + r() * w; const fy = y + r() * h; const a = r() * Math.PI; const l = rand(r, 1.5, 6)
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.quadraticCurveTo(fx + Math.cos(a) * l * 0.5 + rand(r, -1, 1), fy + Math.sin(a) * l * 0.5 + rand(r, -1, 1), fx + Math.cos(a) * l, fy + Math.sin(a) * l); ctx.stroke()
  }
  // Mottle: the sheet a little uneven.
  for (let i = 0; i < n / 20; i++) {
    const g = r() < 0.5 ? 0 : 255
    const mx = x + r() * w; const my = y + r() * h; const mr = rand(r, 6, 30)
    const mg = ctx.createRadialGradient(mx, my, 0, mx, my, mr)
    mg.addColorStop(0, `rgba(${g},${g},${g},0.03)`); mg.addColorStop(1, `rgba(${g},${g},${g},0)`)
    ctx.fillStyle = mg; ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2)
  }
}

/** Plain horizontal type, left to right, as in the top strip and the television listings. */
function htext (ctx: Ctx, s: string, x: number, y: number, size: number, font: string, align: CanvasTextAlign = 'left', maxW?: number) {
  ctx.font = font; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'
  if (greek) {
    // A bar the text's length: heavy type heavy, small type a hairline.
    const w = Math.min(ctx.measureText(s).width, maxW ?? Infinity)
    const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x
    const heavy = /^(900|800|700)/.test(font)
    for (let k = 0; k < w; k += size * 1.1) { if (hash(x0 + k, y) > 0.12) { ctx.fillRect(x0 + k, y - size * (heavy ? 0.75 : 0.45), Math.min(size, w - k), size * (heavy ? 0.7 : 0.2)) } }
    return
  }
  if (maxW !== undefined) { ctx.fillText(s, x, y, maxW) } else { ctx.fillText(s, x, y) }
}

const box = (ctx: Ctx, x: number, y: number, w: number, h: number, t = 0.25) => {
  ctx.fillRect(x, y, w, t); ctx.fillRect(x, y + h - t, w, t); ctx.fillRect(x, y, t, h); ctx.fillRect(x + w - t, y, t, h)
}

/** The strip across the top of a page: date, issue, licence; the page number at the outer corner. */
function topStrip (p: Page, day: Date, page: number, section: string, front: boolean) {
  const { ctx } = p
  const e = eraDate(day)
  ctx.fillStyle = INK
  const date = `昭和${e.showa}年（${e.y}年）${e.m}月${e.day}日\u3000${e.week}曜日`
  if (front) {
    htext(ctx, date, R, 9.5, 3.2, `500 3.2px ${MINCHO}`, 'right')
    htext(ctx, `日刊\u3000第${PAPER.issue - Math.round((PAPER_DAY.getTime() - day.getTime()) / 864e5)}号`, R, 15.2, 3, `500 3px ${MINCHO}`, 'right')
    htext(ctx, `発行所\u3000${PAPER.company}`, (L + R) / 2 + 30, 15.2, 2.8, `500 2.8px ${MINCHO}`, 'center')
    htext(ctx, '（第三種郵便物認可）', (L + R) / 2 + 30, 9.5, 2.8, `500 2.8px ${MINCHO}`, 'center')
    // The edition, in a box at the top left.
    box(ctx, L, 5, 13, 9, 0.3)
    htext(ctx, '13版', L + 6.5, 11.6, 4.6, `900 4.6px ${GOTHIC}`, 'center')
  } else {
    const left = page % 2 === 0
    const num = `（${page}）`
    const line = `第${PAPER.issue}号\u3000\u3000${PAPER.name}\u3000\u3000${date}`
    htext(ctx, left ? num : line, L, 13, left ? 5 : 2.8, left ? `900 5px ${GOTHIC}` : `500 2.8px ${MINCHO}`, 'left')
    htext(ctx, left ? line : num, R, 13, left ? 2.8 : 5, left ? `500 2.8px ${MINCHO}` : `900 5px ${GOTHIC}`, 'right')
    htext(ctx, section, (L + R) / 2, 13.5, 5, `900 5px ${GOTHIC}`, 'center')
  }
  ctx.fillRect(L, 17.6, R - L, 0.5); ctx.fillRect(L, 18.4, R - L, 0.18)
}

/** The masthead: the name stacked in a heavy, roughened face, white-edged, over a screened ground of mountain ridges. */
function masthead (p: Page, x: number, y: number, w: number, h: number) {
  const { ctx, r } = p
  ctx.save()
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip()
  ctx.fillStyle = screenPattern(ctx, 0.9, 0.16)
  ctx.fillRect(x, y, w, h)
  // Ridges of mountains, a little darker, across the ground.
  for (let k = 0; k < 7; k++) {
    ctx.fillStyle = screenPattern(ctx, 0.9, 0.22 + k * 0.03)
    ctx.beginPath(); ctx.moveTo(x, y + h * (0.2 + k * 0.13))
    for (let i = 0; i <= 12; i++) { ctx.lineTo(x + w * i / 12, y + h * (0.2 + k * 0.13) - (i % 2 === 0 ? 0 : rand(r, 3, 8))) }
    ctx.lineTo(x + w, y + h * (0.24 + k * 0.13)); ctx.lineTo(x, y + h * (0.24 + k * 0.13)); ctx.fill()
  }
  ctx.restore()
  const name = cells(PAPER.name)
  const size = Math.min(w * 0.8, (h - 10) / name.length)
  const font = `900 ${size}px ${MINCHO}`
  ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  name.forEach((ch, i) => {
    const cx = x + w / 2; const cy = y + 5 + (i + 0.5) * size
    if (greek) { ctx.fillStyle = INK; ctx.fillRect(cx - size * 0.4, cy - size * 0.42, size * 0.8, size * 0.84); return }
    ctx.lineJoin = 'round'
    ctx.strokeStyle = PAPERC; ctx.lineWidth = size * 0.12; ctx.strokeText(ch, cx, cy)
    // A brush's edge: the letter laid down three times a hair apart, one a little lighter.
    ctx.fillStyle = INK
    ctx.fillText(ch, cx, cy)
    ctx.fillText(ch, cx + size * 0.012, cy + size * 0.016)
    ctx.fillStyle = 'rgba(34,34,34,0.5)'; ctx.fillText(ch, cx - size * 0.014, cy + size * 0.01)
    // Dry-brush scratches through the heavy strokes.
    ctx.strokeStyle = 'rgba(244,244,244,0.35)'; ctx.lineWidth = 0.12
    for (let k = 0; k < 10; k++) {
      const xx = cx + rand(r, -0.42, 0.42) * size; const yy = cy + rand(r, -0.42, 0.42) * size; const l = rand(r, 0.04, 0.12) * size
      ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx + l * 0.25, yy + l); ctx.stroke()
    }
  })
  ctx.fillStyle = INK
  box(ctx, x, y, w, h, 0.35)
}

/** The weather box: a row of symbols over the forecast, set vertically. */
function weatherBox (p: Page, x: number, y: number, w: number, h: number) {
  const { ctx } = p
  const W8 = FRONT.weather
  ctx.fillStyle = INK
  box(ctx, x, y, w, h, 0.3)
  ctx.fillRect(x, y, w, 6.5)
  ctx.fillStyle = PAPERC
  htext(ctx, W8.title, x + w / 2, y + 4.8, 4, `900 4px ${GOTHIC}`, 'center')
  ctx.fillStyle = INK
  ctx.strokeStyle = INK
  W8.icons.forEach((kind, i) => {
    const cx = x + w - 6 - i * ((w - 8) / 4) - 1; const cy = y + 12.5
    ctx.lineWidth = 0.5
    if (kind === 'sun') {
      ctx.beginPath(); ctx.arc(cx, cy, 2.4, 0, Math.PI * 2); ctx.stroke()
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 3.2, cy + Math.sin(a) * 3.2); ctx.lineTo(cx + Math.cos(a) * 4.4, cy + Math.sin(a) * 4.4); ctx.stroke() }
    } else if (kind === 'cloud') {
      ctx.beginPath(); ctx.arc(cx - 1.6, cy + 0.6, 1.9, 0, Math.PI * 2); ctx.arc(cx + 0.4, cy - 0.6, 2.4, 0, Math.PI * 2); ctx.arc(cx + 2.2, cy + 0.8, 1.7, 0, Math.PI * 2); ctx.fill()
    } else {
      ctx.beginPath(); ctx.arc(cx, cy, 3.4, Math.PI, 0); ctx.fill()
      ctx.fillRect(cx - 0.25, cy, 0.5, 3.6)
      ctx.beginPath(); ctx.arc(cx - 0.9, cy + 3.6, 0.9, 0, Math.PI); ctx.stroke()
    }
  })
  // The forecast lines, right to left.
  let lx = x + w - 3.5
  for (const line of W8.lines) {
    ctx.fillStyle = INK
    vline(ctx, line, lx, y + 19, 3.2, `600 3.2px ${MINCHO}`, 3.2)
    lx -= 4.6
  }
}

/** The contents box: a title in a black bar down its right side, then the pages, one a line. */
function indexBox (p: Page, x: number, y: number, w: number, h: number) {
  const { ctx } = p
  const I = FRONT.index
  ctx.fillStyle = INK
  box(ctx, x, y, w, h, 0.35); box(ctx, x + 0.9, y + 0.9, w - 1.8, h - 1.8, 0.15)
  ctx.fillRect(x + w - 8, y + 0.9, 7.1, h - 1.8)
  ctx.fillStyle = PAPERC
  vline(ctx, I.title, x + w - 4.45, y + 4, 4.8, `900 4.8px ${GOTHIC}`, 5.6)
  ctx.fillStyle = INK
  let lx = x + w - 11.5
  for (const it of I.items) {
    const [a, b] = it.split('\u3000')
    vline(ctx, '◇' + (a ?? ''), lx, y + 3, 3.4, `800 3.4px ${GOTHIC}`, 3.4)
    if (b !== undefined) { const rest = it.slice((a ?? '').length + 1); vline(ctx, rest, lx, y + 3 + 3.4 * ((a ?? '').length + 2), 3.2, `500 3.2px ${MINCHO}`, 3.2) }
    lx -= 4.6
  }
}

/** The front-page column in its ruled box, its name in a black block. */
function column (p: Page, x0: number, x1: number, d0: number, d1: number, t: Text) {
  const { ctx } = p
  const y0 = danY(d0) + 0.6; const y1 = danY(d1 + 1) - 0.6
  ctx.fillStyle = INK
  box(ctx, x0, y0, x1 - x0, y1 - y0, 0.5); box(ctx, x0 + 1, y0 + 1, x1 - x0 - 2, y1 - y0 - 2, 0.15)
  ctx.fillRect(x1 - 9, y0 + 1, 8, 24)
  ctx.fillStyle = PAPERC
  vline(ctx, FRONT.column.title, x1 - 5, y0 + 3, 5.6, `900 5.6px ${MINCHO}`, 6.4)
  flow(p, t, x0 + 1.5, x1 - 1.5, d0, d1, (d) => d === d0 ? [x0 + 1.5, x1 - 10.5] : [x0 + 1.5, x1 - 1.5], false)
}

/** The eight book advertisements across the foot: three bands high. */
function footAds (p: Page, d0: number) {
  const { ctx } = p
  const y0 = danY(d0) + 0.8; const y1 = danY(15) - 0.2
  const w = (R - L) / 8
  ctx.fillStyle = INK
  ctx.fillRect(L, y0 - 0.9, R - L, 0.6)
  ADS.forEach(([pub, title, line, price], i) => {
    // Right to left, as the page is read.
    const x1 = R - i * w; const x0 = x1 - w + 1.2
    ctx.fillStyle = INK
    box(ctx, x0, y0, x1 - x0, y1 - y0, 0.3)
    const big = Math.min(8.4, (y1 - y0 - 20) / cells(title).length)
    vline(ctx, title, x1 - 6.5, y0 + 3, big, `900 ${big}px ${i % 2 === 0 ? GOTHIC : MINCHO}`)
    vline(ctx, line, x1 - 14, y0 + 3, 3, `500 3px ${MINCHO}`)
    if (!p.lod) {
      // A few lines of praise from the publisher.
      const t = new Text(AD_COPY, [], p.r)
      ctx.font = `2.4px ${MINCHO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      for (let x = x1 - 18.5; x > x0 + 5; x -= 2.9) {
        for (let k = 0; k < 24; k++) { const ch = t.next(); if (ch !== '¶') { glyph(ctx, ch, x, y0 + 3 + (k + 0.5) * 2.4, 2.4) } }
      }
    }
    vline(ctx, price, x0 + 2.8, y0 + 3, 2.8, `700 2.8px ${GOTHIC}`)
    // The publisher's name across the foot, white on black.
    ctx.fillStyle = INK; ctx.fillRect(x0 + 0.3, y1 - 8, x1 - x0 - 0.6, 7.7)
    ctx.fillStyle = PAPERC
    htext(ctx, pub, (x0 + x1) / 2, y1 - 2.6, 5, `900 5px ${i % 3 === 0 ? MINCHO : GOTHIC}`, 'center', x1 - x0 - 3)
  })
}

/** A front page. `story` the lead; the full day's page if `full`, else one built from the lead and a second story. */
function frontPage (p: Page, day: Date, lead: Story, second: Story, full: boolean) {
  const { ctx, r } = p
  topStrip(p, day, 1, '', true)
  masthead(p, R - 47, TOP, 47, danY(4) - TOP - 0.8)
  if (p.yMax > danY(4)) { weatherBox(p, R - 47, danY(4) + 0.8, 47, DAN * 2 - 1.6) }
  ctx.fillStyle = INK
  ctx.fillRect(R - 48.6, TOP, 0.3, DAN * 6)
  // The lead: headline white out of black beside the masthead, decks, the photograph, the article round it.
  const lx1 = R - 50
  const used = heads(p, lead, lx1, TOP + 0.5, DAN * 4 - 1.2, { size: 21, band: true })
  const t = new Text(lead.body, FILLER, r)
  const photo = full ? { x0: L + 140, x1: lx1 - used - 2 } : null
  if (photo) {
    halftone(p, photo.x0, TOP + 1.5, photo.x1 - photo.x0, DAN * 4 - 3.2, 0.95, (c, w, h) => paintBonsai(c, w, h, r))
    reserve(p, [photo.x0, TOP + 1.5, photo.x1, TOP + DAN * 4 - 1.7], 1.2, false)
    // The caption, small Gothic, at the left of the band under the photograph.
    ctx.fillStyle = INK
    let cx = photo.x0 + 16
    const cap = cells(FRONT.lead.caption)
    const per = 13
    for (let i = 0; i < cap.length; i += per) { vline(ctx, (i === 0 ? '▲' : '') + cap.slice(i, i + per).join(''), cx, danY(4) + 1.2, 2.4, `500 2.4px ${GOTHIC}`, 2.4); cx -= 3 }
    reserve(p, [cx + 1.5, danY(4) + 1.2, photo.x0 + 17.2, danY(4) + 1.2 + (per + 1) * 2.4])
  }
  void used
  flow(p, t, L + 140, lx1, 0, 5)
  ctx.fillStyle = INK
  ctx.fillRect(L + 138.6, TOP, 0.3, DAN * 6)
  // The second story, left of the lead; the contents box at the left edge.
  indexBox(p, L, TOP + 0.6, 46, DAN * 4 - 1.4)
  {
    const x0 = L + 48; const x1 = L + 137
    heads(p, second, x1, TOP + 0.8, DAN * 3 - 1, { size: 8.4 })
    flow(p, new Text(second.body, FILLER, r), x0, x1, 0, 5)
    ctx.fillStyle = INK; ctx.fillRect(x0 - 1.4, TOP, 0.3, DAN * 6)
  }
  {
    const s = full ? FRONT.safe : { head: '催し', subs: ['県内の主な行事'], body: FILLER.join('') }
    heads(p, s, L + 46, danY(4) + 1, DAN * 2 - 2, { size: 6.4 })
    flow(p, new Text(s.body, FILLER, r), L, L + 46, 4, 5)
  }
  // A heavy rule under the top half.
  ctx.fillStyle = INK; ctx.fillRect(L, danY(6) - 0.5, R - L, 0.7)
  if (p.yMax < danY(6)) { return }
  // The middle: the rice forecast and the bypass on the right, the carp streamers in the middle, the column and the fair at the left.
  const rx0 = R - 136
  {
    const s = FRONT.rice
    heads(p, s, R, danY(6) + 1, DAN * 2 - 2, { size: 9 })
    flow(p, new Text(s.body, FILLER, r), rx0, R, 6, 8)
    ctx.fillStyle = INK; ctx.fillRect(rx0, danY(9) - 0.4, R - rx0, 0.5)
  }
  {
    const s = FRONT.bypass
    const u = heads(p, s, R, danY(9) + 1, DAN * 3 - 2, { size: 8.4 })
    // A small map of the new road beside its headline.
    const mx1 = R - u - 1; const mx0 = mx1 - 40; const my0 = danY(9) + 1.5; const my1 = danY(11) - 1.5
    mapOfBypass(p, mx0, my0, mx1 - mx0, my1 - my0)
    reserve(p, [mx0, my0, mx1, my1], 1.2, false)
    flow(p, new Text(s.body, FILLER, r), rx0, R, 9, 11)
  }
  ctx.fillStyle = INK; ctx.fillRect(rx0 - 1.4, danY(6), 0.3, DAN * 6)
  const kx0 = L + 120; const kx1 = rx0 - 2.8
  {
    const s = FRONT.koi
    const u = heads(p, s, kx1, danY(6) + 1, DAN * 3 - 2, { size: 9.6, gothic: false })
    const px1 = kx1 - u - 1.5; const px0 = px1 - 62
    halftone(p, px0, danY(6) + 1.5, px1 - px0, DAN * 2 - 3, 0.95, (c, w, h) => paintKoi(c, w, h, r))
    reserve(p, [px0, danY(6) + 1.5, px1, danY(8) - 1.5], 1.2, false)
    ctx.fillStyle = INK
    const cap = cells(FRONT.koi.caption)
    let cx = px0 - 1.8
    for (let i = 0; i < cap.length; i += 13) { vline(ctx, (i === 0 ? '▲' : '') + cap.slice(i, i + 13).join(''), cx, danY(6) + 1.5, 2.4, `500 2.4px ${GOTHIC}`, 2.4); cx -= 3 }
    reserve(p, [cx + 1.5, danY(6) + 1.5, px0 - 0.3, danY(6) + 1.5 + 14 * 2.4])
    flow(p, new Text(s.body, FILLER, r), kx0, kx1, 6, 11)
  }
  ctx.fillStyle = INK; ctx.fillRect(kx0 - 1.4, danY(6), 0.3, DAN * 6)
  {
    const s = FRONT.fair
    heads(p, s, L + 117, danY(6) + 1, DAN * 2 - 2, { size: 7.2 })
    flow(p, new Text(s.body, FILLER, r), L, L + 117, 6, 7)
  }
  column(p, L + 50, L + 117, 8, 11, new Text(FRONT.column.body, [], r))
  {
    const s = FRONT.briefs
    heads(p, s, L + 48, danY(8) + 1, DAN * 2 - 2, { size: 6.4 })
    flow(p, new Text(s.body, FILLER, r), L, L + 48, 8, 11)
    ctx.fillStyle = INK; ctx.fillRect(L + 48.8, danY(8), 0.3, DAN * 4)
  }
  footAds(p, 12)
}

/** The bypass map: the old road through the town, the new one round it, the river and the new bridge. */
function mapOfBypass (p: Page, x: number, y: number, w: number, h: number) {
  const { ctx } = p
  ctx.fillStyle = INK; box(ctx, x, y, w, h, 0.3)
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip()
  ctx.fillStyle = screenPattern(ctx, 0.8, 0.12)
  ctx.beginPath(); ctx.ellipse(x + w * 0.45, y + h * 0.5, w * 0.16, h * 0.12, 0.2, 0, Math.PI * 2); ctx.fill()
  ctx.strokeStyle = INK; ctx.lineWidth = 0.4; ctx.setLineDash([1.2, 0.8])
  ctx.beginPath(); ctx.moveTo(x + w * 0.1, y); ctx.bezierCurveTo(x + w * 0.3, y + h * 0.4, x + w * 0.1, y + h * 0.7, x + w * 0.3, y + h); ctx.stroke()
  ctx.setLineDash([])
  ctx.lineWidth = 0.6
  ctx.beginPath(); ctx.moveTo(x + w * 0.5, y); ctx.lineTo(x + w * 0.45, y + h); ctx.stroke()
  ctx.lineWidth = 1.6
  ctx.beginPath(); ctx.moveTo(x + w * 0.5, y + h * 0.05); ctx.bezierCurveTo(x + w * 0.9, y + h * 0.3, x + w * 0.85, y + h * 0.7, x + w * 0.45, y + h * 0.95); ctx.stroke()
  ctx.restore()
  ctx.fillStyle = INK
  vline(ctx, 'バイパス', x + w * 0.88, y + h * 0.3, 2.6, `800 2.6px ${GOTHIC}`)
  vline(ctx, '杉沢町', x + w * 0.38, y + h * 0.33, 2.4, `600 2.4px ${MINCHO}`)
  vline(ctx, '杉沢川', x + w * 0.18, y + h * 0.1, 2.2, `500 2.2px ${MINCHO}`)
  vline(ctx, '大川町へ', x + w * 0.52, y + h * 0.7, 2.2, `500 2.2px ${MINCHO}`)
}

/** The television and radio page: channels across, programmes written across under each, evening larger, radio beneath. */
function tvPage (p: Page, day: Date) {
  const { ctx, r } = p
  topStrip(p, day, 24, 'テレビ・ラジオ', false)
  const n = CHANNELS.length
  const cw = (R - L) / n
  const tiers: Array<[number, number, number, number]> = [[TOP, 232, 0, 2.15], [234, 430, 1, 2.75]]
  for (const [y0, y1, tier, size] of tiers) {
    CHANNELS.forEach((name, i) => {
      const x0 = L + i * cw
      ctx.fillStyle = INK
      ctx.fillRect(x0 + 0.3, y0 + 0.3, cw - 0.6, 7)
      ctx.fillStyle = PAPERC
      htext(ctx, `${[1, 3, 5, 6, 8, 10, 12][i]}\u3000${name}`, x0 + cw / 2, y0 + 5.6, 4, `900 4px ${GOTHIC}`, 'center', cw - 2)
      ctx.fillStyle = INK
      ctx.fillRect(x0 + cw - 0.15, y0, 0.3, y1 - y0)
      // The evening is the list's later half.
      const all = TV[i] ?? []
      const cut = Math.ceil(all.length * 0.55)
      const items = tier === 0 ? all.slice(0, cut) : all.slice(cut)
      let y = y0 + 7 + size * 1.5
      // Under each programme its contents and cast in smaller type, as many lines as the column's length allows.
      const spare = Math.max(0, Math.floor(((y1 - y0 - 9) - items.length * size * 1.6) / (size * 1.12)))
      const tc = size * 2.75
      items.forEach(([time, title, note], j) => {
        if (y > y1 - size) { return }
        ctx.fillStyle = INK
        htext(ctx, time, x0 + tc - 0.6, y, size, `800 ${size}px ${GOTHIC}`, 'right')
        htext(ctx, title, x0 + tc + 0.4, y, size, `700 ${size}px ${GOTHIC}`, 'left', cw - tc - 1.5)
        y += size * 1.25
        const lines = Math.floor(spare * (j + 1) / items.length) - Math.floor(spare * j / items.length)
        for (let k = 0; k < lines && y < y1 - size; k++) {
          let s = k === 0 && note ? note + '\u3000' : ''
          const fit = Math.floor((cw - tc - 2) / (size * 0.86))
          while (cells(s).length < fit) { s += (TV_NOTES[Math.floor(r() * TV_NOTES.length)] as string) + '\u3000' }
          htext(ctx, (k === 0 ? '▽' : '') + s, x0 + tc + 0.4, y, size * 0.86, `${size * 0.86}px ${MINCHO}`, 'left', cw - tc - 1.5)
          y += size * 1.12
        }
        y += size * 0.35
      })
      ctx.fillRect(x0, y1 - 0.3, cw, 0.3)
    })
  }
  // Radio: four stations along the bottom, and the evening's picks set vertically beside them.
  const ry0 = 434; const ry1 = 492
  ctx.fillStyle = INK; ctx.fillRect(L, ry0 - 1.5, R - L, 0.8)
  const rw = 70
  RADIO.forEach((name, i) => {
    const x0 = L + i * rw
    ctx.fillStyle = INK; ctx.fillRect(x0 + 0.3, ry0, rw - 0.6, 5.5)
    ctx.fillStyle = PAPERC; htext(ctx, name, x0 + rw / 2, ry0 + 4.3, 3.6, `900 3.6px ${GOTHIC}`, 'center')
    ctx.fillStyle = INK
    let y = ry0 + 9; let hh = 5
    while (y < ry1) {
      const prog = RADIO_PROGRAMS[Math.floor(r() * RADIO_PROGRAMS.length)] as string
      htext(ctx, `${hh}.${r() < 0.5 ? '00' : '30'}\u3000${prog}`, x0 + 1, y, 2.1, `600 2.1px ${GOTHIC}`, 'left', rw / 2 - 2)
      htext(ctx, `${hh + 12 > 24 ? hh - 12 : hh + 12}.${r() < 0.5 ? '05' : '40'}\u3000${RADIO_PROGRAMS[Math.floor(r() * RADIO_PROGRAMS.length)]}`, x0 + rw / 2, y, 2.1, `600 2.1px ${GOTHIC}`, 'left', rw / 2 - 2)
      y += 2.6; hh = (hh + 1) % 12 || 1
    }
    ctx.fillRect(x0 + rw - 0.15, ry0, 0.3, ry1 - ry0)
  })
  {
    const x0 = L + 4 * rw + 1; const x1 = R
    ctx.fillStyle = INK; box(ctx, x0, ry0, x1 - x0, ry1 - ry0, 0.4)
    ctx.fillRect(x1 - 7, ry0, 7, ry1 - ry0)
    ctx.fillStyle = PAPERC; vline(ctx, TV_PICK.head, x1 - 3.5, ry0 + 2, 4.2, `900 4.2px ${GOTHIC}`, 4.6)
    ctx.fillStyle = INK
    const t = new Text(TV_PICK.body, [TV_PICK.body], r)
    ctx.font = `${BODY}px ${MINCHO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    for (let x = x1 - 9; x > x0 + 2; x -= PITCH) {
      ctx.save(); ctx.translate(x, ry0 + 2); ctx.scale(1, SQ)
      for (let k = 0; k < 20; k++) { const ch = t.next(); if (ch !== '¶') { glyph(ctx, ch, 0, (k + 0.5) * BODY, BODY) } }
      ctx.restore()
    }
  }
  // The foot: three advertisements for things the house might buy.
  const fy0 = 496; const fy1 = 531
  const ads: Array<[string, string, string]> = [['ヤマト電機', 'カラーテレビ\u3000新発売', '二十型\u3000リモコン付き'], ['山里信用金庫', '春の定期預金', 'お近くの窓口へ'], ['大川酒造', '銘酒\u3000白沢', '山の水で仕込みました']]
  const aw = (R - L) / 3
  ads.forEach(([who, big, line], i) => {
    const x0 = L + i * aw + 0.6; const x1 = x0 + aw - 1.2
    ctx.fillStyle = INK; box(ctx, x0, fy0, x1 - x0, fy1 - fy0, 0.4)
    htext(ctx, big, (x0 + x1) / 2, fy0 + 14, 9, `900 9px ${i === 2 ? MINCHO : GOTHIC}`, 'center', x1 - x0 - 6)
    htext(ctx, line, (x0 + x1) / 2, fy0 + 22, 4, `600 4px ${MINCHO}`, 'center')
    ctx.fillRect(x0 + 0.4, fy1 - 8, x1 - x0 - 0.8, 7.6)
    ctx.fillStyle = PAPERC; htext(ctx, who, (x0 + x1) / 2, fy1 - 2.4, 5, `900 5px ${GOTHIC}`, 'center')
  })
}

/** An inside page in less detail (it is seen only at the turned corner and the edge over the table): headlines, ruled columns, boxes. */
function insidePage (p: Page, day: Date, page: number) {
  const { ctx, r } = p
  const social = page === 23
  topStrip(p, day, page, social ? '社会' : '総合', false)
  const heads2 = social ? INSIDE.social : INSIDE.two
  const t = new Text(FILLER.join(''), FILLER, r)
  // The top half: a big story on the right, then two more.
  const blocks: Array<[number, number, number, number, string, number]> = [
    [R - 150, R, 0, 5, heads2[0] as string, 14], [R - 270, R - 152, 0, 5, heads2[1] as string, 9], [L, R - 272, 0, 5, heads2[2] as string, 8]
  ]
  for (const [x0, x1, d0, d1, head, size] of blocks) {
    heads(p, { head, subs: [`関連記事\u3000⟨${page}⟩面`], body: '' }, x1, danY(d0) + 1, DAN * 3, { size, band: size > 12 })
    flow(p, t, x0, x1, d0, d1)
    ctx.fillStyle = INK; ctx.fillRect(x0 - 1.4, danY(d0), 0.3, DAN * (d1 - d0 + 1))
  }
  ctx.fillStyle = INK; ctx.fillRect(L, danY(6) - 0.5, R - L, 0.7)
  if (social) {
    // The four-panel comic, a vertical strip at the top of the lower half; the go problem beside it.
    const cx1 = L + 52; const cy0 = danY(6) + 1
    for (let k = 0; k < 4; k++) {
      const y = cy0 + 8 + k * 44
      box(ctx, L, y, cx1 - L, 42, 0.6)
      ctx.lineWidth = 0.7; ctx.strokeStyle = INK
      ctx.beginPath(); ctx.arc(L + 18 + k * 2, y + 22, 7, 0, Math.PI * 2); ctx.stroke()
      ctx.beginPath(); ctx.arc(L + 36 - k * 3, y + 26, 6, 0, Math.PI * 2); ctx.stroke()
      ctx.fillRect(L + 16 + k * 2, y + 21, 0.9, 0.9); ctx.fillRect(L + 20 + k * 2, y + 21, 0.9, 0.9)
      vline(ctx, ['いい天気', 'そうですね', 'あら雨', 'まあまあ'][k] as string, cx1 - 4, y + 3, 3, `600 3px ${GOTHIC}`)
    }
    htext(ctx, 'やまさとさん', (L + cx1) / 2, cy0 + 6, 4.4, `900 4.4px ${GOTHIC}`, 'center')
    const gx = cx1 + 6; const gy = cy0 + 6; const gs = 64
    box(ctx, gx, gy, gs, gs, 0.6)
    ctx.lineWidth = 0.25
    for (let i = 0; i < 13; i++) {
      ctx.beginPath(); ctx.moveTo(gx + 2 + i * 5, gy + 2); ctx.lineTo(gx + 2 + i * 5, gy + 62); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(gx + 2, gy + 2 + i * 5); ctx.lineTo(gx + 62, gy + 2 + i * 5); ctx.stroke()
    }
    for (let k = 0; k < 18; k++) {
      const i = Math.floor(r() * 12); const j = Math.floor(r() * 12)
      ctx.beginPath(); ctx.arc(gx + 2 + i * 5, gy + 2 + j * 5, 2.3, 0, Math.PI * 2)
      if (k % 2) { ctx.fillStyle = PAPERC; ctx.fill(); ctx.stroke(); ctx.fillStyle = INK } else { ctx.fill() }
    }
    htext(ctx, '詰碁\u3000黒先活き', gx + gs / 2, gy + gs + 6, 4, `800 4px ${GOTHIC}`, 'center')
    flow(p, t, gx + gs + 4, R, 6, 11)
  } else {
    // The editorial in its box on the right, the stock table across the bottom.
    const ex0 = R - 120
    box(ctx, ex0, danY(6) + 0.8, R - ex0, DAN * 4 - 1.6, 0.5)
    vline(ctx, '社説', R - 6, danY(6) + 4, 8, `900 8px ${MINCHO}`)
    vline(ctx, INSIDE.two[0] as string, R - 15, danY(6) + 4, 6, `800 6px ${MINCHO}`)
    flow(p, t, ex0 + 1.5, R - 20, 6, 9, undefined, false)
    flow(p, t, L, ex0 - 3, 6, 9)
    const sy0 = danY(10) + 1; const sy1 = danY(15) - 1
    ctx.fillStyle = INK; box(ctx, L, sy0, R - L, sy1 - sy0, 0.5)
    htext(ctx, '株式\u3000東証一部\u3000終値', L + 4, sy0 + 6, 4.6, `900 4.6px ${GOTHIC}`, 'left')
    // The table: columns of tiny names and figures.
    for (let x = L + 2; x < R - 30; x += 30) {
      for (let y = sy0 + 10; y < sy1 - 2; y += 2.2) {
        ctx.globalAlpha = 0.7
        ctx.fillRect(x, y - 1.3, rand(r, 8, 13), 1.2)
        ctx.fillRect(x + 16, y - 1.3, rand(r, 4, 7), 1.2)
        ctx.globalAlpha = 1
      }
      ctx.fillRect(x + 27.5, sy0 + 9, 0.2, sy1 - sy0 - 10)
    }
  }
}

// ---------------------------------------------------------------- the canvases
export interface PaperCanvases {
  atlas: HTMLCanvasElement, normal: HTMLCanvasElement
  /** Each page drawn, and where a headline meets body type or another headline (none, if the layout is right). */
  check: Array<{ page: string, heads: number, lines: number, clashes: string[] }>
  /** True if the system had no Japanese type and the paper was greeked. */
  greek: boolean
}

/**
 * The top of the newest of the rack's front pages alone (the first of
 * `BEFORE`), drawn as `paintNewspaper` draws it into its atlas at S: for a
 * paper seen elsewhere (engawaEast.ts), at a ninth of the whole sheet's cost.
 */
export function paintRackFront (seed: number, day = PAPER_DAY, o: { greek?: boolean } = {}): HTMLCanvasElement {
  const r = makeRng(seed)
  greek = o.greek ?? !hasJapaneseFont()
  const W = S.w / 2; const H = S.h / 2; const ss = W / PW
  const { c, ctx } = canvas(W, H)
  ctx.fillStyle = PAPERC; ctx.fillRect(0, 0, W, H)
  newsprint(ctx, 0, 0, W, H, r, null)
  const b = BEFORE[0] as (typeof BEFORE)[number]
  ctx.save(); ctx.scale(ss, ss)
  ctx.beginPath(); ctx.rect(0, 0, PW, H / ss); ctx.clip()
  frontPage({ ctx, lod: true, yMax: H / ss, r, keepOut: [], heads: [], body: [], starts: [] }, new Date(day.getTime() - 864e5), b.lead, b.second, false)
  ctx.restore()
  greek = false
  // Ink spreads a little into newsprint, as on the whole sheet.
  const { c: soft, ctx: sx } = canvas(W, H)
  sx.filter = 'blur(0.45px)'; sx.drawImage(c, 0, 0)
  return soft
}

/** Draw the whole paper: the open spread, what is behind it, the four earlier front pages, the folded edges; and the creases. */
export function paintNewspaper (seed: number, day = PAPER_DAY, o: { greek?: boolean } = {}): PaperCanvases {
  const r = makeRng(seed)
  greek = o.greek ?? !hasJapaneseFont()
  const check: PaperCanvases['check'] = []
  const { c, ctx } = canvas(AW, AH)
  ctx.fillStyle = PAPERC; ctx.fillRect(0, 0, AW, AH)
  const pageAt = (x: number, y: number, s: number, lod: boolean, yMax: number, draw: (p: Page) => void, name = '') => {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s)
    ctx.beginPath(); ctx.rect(0, 0, PW, yMax); ctx.clip()
    const p: Page = { ctx, lod, yMax, r, keepOut: [], heads: [], body: [], starts: [] }
    draw(p)
    ctx.restore()
    if (name) {
      // Only what can be seen counts (the rack's fronts are drawn to their top 130 mm).
      const seen = (q: Rect) => q[1] < yMax
      const hs = p.heads.filter(seen); const ls = p.body.filter(seen)
      const clashes: string[] = []
      const f = (q: Rect) => q.map(v => v.toFixed(0)).join(',')
      hs.forEach((h, i) => {
        for (const l of ls) { if (meets(h, l)) { clashes.push(`headline ${f(h)} meets a line ${f(l)}`); break } }
        for (let j = i + 1; j < hs.length; j++) { if (meets(h, hs[j] as Rect)) { clashes.push(`headline ${f(h)} meets headline ${f(hs[j] as Rect)}`) } }
      })
      check.push({ page: name, heads: hs.length, lines: ls.length, clashes })
    }
  }
  // Behind: pages 2 and 23 (page 2 is the back of the front page, 23 of the television page), small and plain.
  const bs = B.w / 2 / PW
  newsprint(ctx, B.x, B.y, B.w, B.h, r, null)
  pageAt(B.x, B.y, bs, true, PH, (p) => insidePage(p, day, 2))
  pageAt(B.x + B.w / 2, B.y, bs, true, PH, (p) => insidePage(p, day, 23))
  // The open spread, the back showing faintly through each page.
  const fs = F.w / 2 / PW
  newsprint(ctx, F.x, F.y, F.w / 2, F.h, r, c, [B.x + B.w / 2, B.y, B.w / 2, B.h])
  newsprint(ctx, F.x + F.w / 2, F.y, F.w / 2, F.h, r, c, [B.x, B.y, B.w / 2, B.h])
  pageAt(F.x, F.y, fs, false, PH, (p) => tvPage(p, day))
  pageAt(F.x + F.w / 2, F.y, fs, false, PH, (p) => frontPage(p, day, FRONT.lead, FRONT.plum, true), 'front')
  // The rack: the tops of four earlier front pages.
  const ss = S.w / 2 / PW
  BEFORE.forEach((b, i) => {
    const x = S.x + (i % 2) * S.w / 2; const y = S.y + Math.floor(i / 2) * S.h / 2
    newsprint(ctx, x, y, S.w / 2, S.h / 2, r, null)
    const d = new Date(day.getTime() - (i + 1) * 864e5)
    pageAt(x, y, ss, true, S.h / 2 / ss, (p) => frontPage(p, d, b.lead, b.second, false), `rack front ${i + 1} (${d.getMonth() + 1}/${d.getDate()})`)
  })
  // The folded edges: many layers of paper seen end on.
  for (let y = E.y; y < E.y + E.h; y++) {
    const g = 200 + Math.floor(r() * 50)
    ctx.fillStyle = `rgb(${g},${g},${g})`; ctx.fillRect(E.x, y, E.w, 1)
  }
  // Ink spreads a little into newsprint: soften the whole sheet by a fraction of a pixel.
  const { c: soft, ctx: sx } = canvas(AW, AH)
  sx.filter = 'blur(0.45px)'; sx.drawImage(c, 0, 0)
  // Yellowed, frayed edges on every page of the spread.
  const fray = (x: number, y: number, w: number, h: number, k: number) => {
    for (const [ex, ey, ew, eh] of [[x, y, w, k], [x, y + h - k, w, k], [x, y, k, h], [x + w - k, y, k, h]] as const) {
      const g = sx.createLinearGradient(ex, ey, ex + (ew === k ? ew : 0), ey + (eh === k ? eh : 0))
      const inner = (ex === x && ew === k) || (ey === y && eh === k)
      g.addColorStop(inner ? 0 : 1, 'rgba(150,150,150,0.35)'); g.addColorStop(inner ? 1 : 0, 'rgba(150,150,150,0)')
      sx.fillStyle = g; sx.fillRect(ex, ey, ew, eh)
    }
  }
  sx.filter = 'none'
  fray(F.x, F.y, F.w, F.h, 10); fray(B.x, B.y, B.w, B.h, 4)

  // The creases: the spine down the middle of the spread and the fold across the middle of the pages, both standing up.
  const { c: nc, ctx: nx } = canvas(NW, NH)
  nx.fillStyle = 'rgb(128,128,255)'; nx.fillRect(0, 0, NW, NH)
  const sx2 = NW / AW; const sy2 = NH / AH
  const ridge = (vertical: boolean, at: number, from: number, to: number, k: number) => {
    for (let o = -3; o <= 3; o++) {
      if (o === 0) { continue }
      const a = Math.round(128 + Math.sign(o) * k * Math.exp(-Math.abs(o) / 1.6))
      nx.fillStyle = vertical ? `rgb(${a},128,250)` : `rgb(128,${256 - a},250)`
      if (vertical) { nx.fillRect(at + o, from, 1, to - from) } else { nx.fillRect(from, at + o, to - from, 1) }
    }
  }
  ridge(true, Math.round((F.x + F.w / 2) * sx2), F.y * sy2, (F.y + F.h) * sy2, 70)
  ridge(false, Math.round((F.y + F.h / 2) * sy2), F.x * sx2, (F.x + F.w) * sx2, 50)
  // Soft wrinkles where it was held.
  for (let i = 0; i < 40; i++) {
    const x = r() * F.w * sx2; const y = r() * F.h * sy2; const a = r() * Math.PI
    const g = nx.createLinearGradient(x, y, x + Math.cos(a) * 6, y + Math.sin(a) * 6)
    const dx = Math.round(Math.cos(a) * 18); const dy = Math.round(Math.sin(a) * 18)
    g.addColorStop(0, `rgba(${128 + dx},${128 + dy},250,0)`); g.addColorStop(0.5, `rgba(${128 + dx},${128 + dy},250,0.5)`); g.addColorStop(1, `rgba(${128 + dx},${128 + dy},250,0)`)
    nx.fillStyle = g; nx.fillRect(x - 6, y - 6, 12, 12)
  }
  greek = false
  return { atlas: soft, normal: nc, check, greek: o.greek ?? !hasJapaneseFont() }
}

/** The size of the creases' normal map. */
const NW = 512; const NH = Math.round(NW * AH / AW)
/** The sheet's mean grey (red of the atlas), shown until it is drawn. */
const GREY = 214

/**
 * The paper as the mesh takes it: the atlas's grey (its red, one byte a
 * texel), the creases' normals, the layout's check. Drawn in a worker
 * (drawers.ts) where one can draw, otherwise here.
 */
export function newspaperPixels (seed: number) {
  const paint = paintNewspaper(seed)
  // One channel of grey: read back the canvas and keep its red.
  const px = paint.atlas.getContext('2d')?.getImageData(0, 0, AW, AH).data
  const grey = new Uint8Array(AW * AH)
  if (px) { for (let i = 0; i < grey.length; i++) { grey[i] = px[i * 4] as number } }
  paint.atlas.width = paint.atlas.height = 1
  return { grey, normal: paint.normal, check: paint.check, greek: paint.greek }
}

// ---------------------------------------------------------------- the paper
export interface RackPaper { x: number, y: number, z: number, lean: number }

/** The spread on the table: real size, put down across the table's middle, away from the cup and the tray. */
const SPREAD = { w: PW * 2 / 400, d: PH / 400 }
const PUT = { dx: 0.04, dz: -0.18, ry: Math.PI - 0.35 }
/** The corner turned down: the top outer corner of the television page; legs of the fold. */
const EAR = 0.14

/**
 * The paper and the rack's papers as one mesh of one material: the spread (two pages, creased at the spine and across the
 * middle, sagging over the table's rim, one corner turned down so its back shows) and the folded papers standing in the rack.
 */
export function buildShinbun (kit: HouseKit, shades: Shades, o: { table: { x: number, z: number, top: number, r: number }, rack: RackPaper[], rackMesh: Object3D | null }) {
  const { keep } = kit
  const T = o.table
  // Drawn off the page's thread: until it comes, a sheet of its mean grey and flat.
  const seed = kit.seed + 210
  const grey = new Uint8Array(AW * AH).fill(GREY)
  const paint = drawn('newspaper', [seed], { normal: { w: NW, h: NH, fill: 'rgb(128,128,255)' } }, () => newspaperPixels(seed))
  const map = keep(new DataTexture(grey, AW, AH, RedFormat, UnsignedByteType))
  map.colorSpace = NoColorSpace
  map.generateMipmaps = true; map.minFilter = LinearMipmapLinearFilter; map.magFilter = LinearFilter
  map.wrapS = map.wrapT = ClampToEdgeWrapping
  map.anisotropy = 8; map.unpackAlignment = 1
  map.needsUpdate = true
  const normalMap = keep(new CanvasTexture(paint.c.normal))
  normalMap.colorSpace = NoColorSpace; normalMap.minFilter = LinearMipmapLinearFilter; normalMap.anisotropy = 4
  // Rows top first, as the grey map's are.
  normalMap.flipY = false
  normalMap.wrapS = normalMap.wrapT = ClampToEdgeWrapping
  const mat = keep(new MeshStandardMaterial({ color: '#efe5cf', map, normalMap, normalScale: new Vector2(0.6, 0.6), roughness: 0.93, side: DoubleSide, vertexColors: true }))
  // The map is grey in one channel, stored as drawn: decode it, and on the back of the spread read the inside pages.
  const FV = (F.y + F.h) / AH
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
#ifdef USE_MAP
  vec2 nuv = vMapUv;
  if (!gl_FrontFacing && nuv.y < ${FV.toFixed(6)}) { nuv = vec2((1.0 - nuv.x) * ${(B.w / AW).toFixed(6)}, ${FV.toFixed(6)} + nuv.y / ${FV.toFixed(6)} * ${(B.h / AH).toFixed(6)}); }
  float ink = texture2D(map, nuv).r;
  diffuseColor.rgb *= pow(vec3(ink), vec3(2.2));
#endif`)
  }
  mat.customProgramCacheKey = () => 'shinbun-r8'

  // ------------------------------------------------ the spread
  // Grid lines: close at the edges (the corner fold runs along the cells' diagonals), at the creases, and every 10 cm between.
  const W = SPREAD.w; const D = SPREAD.d
  const s = EAR / 4
  const stops = (half: number) => {
    const v = new Set<number>()
    for (let k = 0; k <= 4; k++) { v.add(-half + k * s); v.add(half - k * s) }
    v.add(0); v.add(-0.012); v.add(0.012)
    const inner = half - 4 * s
    for (const side of [-1, 1]) {
      const n = Math.max(1, Math.round((inner - 0.012) / 0.1))
      for (let k = 1; k < n; k++) { v.add(side * (0.012 + (inner - 0.012) * k / n)) }
    }
    return [...v].sort((a, b) => a - b)
  }
  const us = stops(W / 2); const vs = stops(D / 2)
  const cx = T.x + PUT.dx; const cz = T.z + PUT.dz
  const cs = Math.cos(PUT.ry); const sn = Math.sin(PUT.ry)
  const pos: number[] = []; const uv: number[] = []; const col: number[] = []; const sums: number[] = []
  const rr = makeRng(kit.seed + 215)
  // The paper stands out flat a couple of centimetres past the rim before it bends (and so no long triangle cuts under the rounded edge).
  const lip = T.r + 0.05
  const bend = 0.24
  for (const v of vs) {
    for (const u of us) {
      // The corner turned down: points beyond the fold line are folded over onto the page, a little lifted.
      let lu = u; let lv = v; let lift = 0
      const a = u + W / 2; const b = D / 2 - v
      sums.push(a + b)
      if (a + b < EAR - 1e-6) {
        const fa = EAR - b; const fb = EAR - a
        lu = fa - W / 2; lv = D / 2 - fb
        lift = 0.0022 + 0.09 * (EAR - (a + b)) / Math.SQRT2
      }
      // On the table: local (u along the spread, v up the page) to the room.
      // Turned about y by ry: u runs (cos, -sin) in x, z; the page's up (-z before turning) runs (-sin, -cos).
      let x = cx + lu * cs - lv * sn
      let z = cz - lu * sn - lv * cs
      // Half a millimetre off the table. The creases stand: the spine, and the fold across the middle of the pages.
      // All of it stays under the lamp's pool of light on the table (chanomaWarmth.ts, 1.6 mm up), which would otherwise be hidden by it.
      // Toward the rim the pool has faded to little, and the creases may stand their full height (2.5 mm).
      const dx = x - T.x; const dz = z - T.z; const d = Math.hypot(dx, dz)
      const free = smooth(0.9, 1.06, d)
      const stand = (1 + 1.6 * free) * (0.0024 * Math.exp(-(lu * lu) / 0.0004) + 0.0018 * Math.exp(-(lv * lv) / 0.0004)) + 0.0003 * Math.sin(lu * 7 + 1.3) * Math.sin(lv * 5 + 0.4)
      let y = T.top + Math.min(0.0037 + 0.0033 * free, 0.0014 + stand) + lift
      // Over the rim it bends down round the edge, as paper does: arc length kept.
      if (d > lip) {
        const sArc = d - lip; const ang = sArc / bend
        const horiz = bend * Math.sin(Math.min(ang, Math.PI / 2))
        const drop = bend * (1 - Math.cos(Math.min(ang, Math.PI / 2))) + Math.max(0, sArc - bend * Math.PI / 2)
        const k = (lip + horiz) / d
        x = T.x + dx * k; z = T.z + dz * k; y -= drop
      }
      pos.push(x, y, z)
      // Atlas coordinates: the spread's region, its top row first.
      uv.push((u + W / 2) / W * F.w / AW, (F.y + (D / 2 - v) / D * F.h) / AH)
      // Yellowed toward the edges, a little uneven.
      const edge = Math.min(a, W - a, b, D - b)
      const yel = Math.exp(-edge / 0.025)
      const n = 1 - 0.02 * rr()
      col.push(n * (1 - 0.02 * yel), n * (1 - 0.06 * yel), n * (1 - 0.16 * yel))
    }
  }
  const nu = us.length
  const idx: number[] = []
  const twins = new Map<number, number>()
  const twin = (k: number) => {
    let t = twins.get(k)
    if (t === undefined) {
      t = pos.length / 3
      pos.push(pos[k * 3] as number, pos[k * 3 + 1] as number, pos[k * 3 + 2] as number)
      uv.push(uv[k * 2] as number, uv[k * 2 + 1] as number); col.push(col[k * 3] as number, col[k * 3 + 1] as number, col[k * 3 + 2] as number)
      twins.set(k, t)
    }
    return t
  }
  for (let j = 0; j < vs.length - 1; j++) {
    for (let i = 0; i < nu - 1; i++) {
      const p00 = j * nu + i; const p10 = p00 + 1; const p01 = p00 + nu; const p11 = p01 + 1
      // In the corner the diagonal runs along the fold line; elsewhere either way.
      const corner = (us[i] as number) + W / 2 < EAR + 1e-6 && D / 2 - (vs[j] as number) < EAR + 1e-6
      const tris = corner ? [[p00, p01, p11], [p00, p11, p10]] : [[p00, p01, p10], [p10, p01, p11]]
      for (const tri of tris) {
        // The turned-down flap has its own vertices along the fold, so its normals are not averaged with the page's.
        const f = tri.map(k => sums[k] as number)
        const flap = Math.max(...f) <= EAR + 1e-6 && Math.min(...f) < EAR - 1e-6
        idx.push(...tri.map(k => flap && Math.abs((sums[k] as number) - EAR) < 1e-6 ? twin(k) : k))
      }
    }
  }
  const spread = new BufferGeometry()
  spread.setAttribute('position', new Float32BufferAttribute(pos, 3))
  spread.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  spread.setAttribute('color', new Float32BufferAttribute(col, 3))
  spread.setIndex(idx)
  // Facing up: the winding must give normals up. If it is the other way, flip it.
  spread.computeVertexNormals()
  const ny = spread.getAttribute('normal').getY(Math.floor(nu * vs.length / 2))
  if (ny < 0) {
    for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1] as number; idx[k + 1] = idx[k + 2] as number; idx[k + 2] = t }
    spread.setIndex(idx); spread.computeVertexNormals()
  }
  const spreadFaces = idx.length / 3

  // ------------------------------------------------ the rack's papers
  // Each folded to a sixteenth (13.6 by 20.3 cm) and stood on edge, the masthead's corner outward on one face.
  const parts: BufferGeometry[] = [spread]
  o.rack.forEach((rp, i) => {
    const th = 0.016; const wz = 0.34; const hy = 0.51
    const b = new BoxGeometry(th, hy, wz)
    const cell = i % 4
    const sx0 = S.x + (cell % 2) * S.w / 2; const sy0 = S.y + Math.floor(cell / 2) * S.h / 2
    const half = S.w / 4
    const a = b.getAttribute('uv')
    const cl: number[] = []
    for (let k = 0; k < a.count; k++) {
      const face = Math.floor(k / 4)
      const fu = a.getX(k); const fv = a.getY(k)
      let U: number; let V: number
      if (face === 0 || face === 1) {
        // +x shows the top right of the front page (the masthead's corner), -x the top left; the sheet stood on its side.
        const x0 = face === 0 ? sx0 + half : sx0
        U = (x0 + (face === 0 ? fv : 1 - fv) * half) / AW
        V = (sy0 + (face === 0 ? 1 - fu : fu) * (S.h / 2)) / AH
      } else {
        U = (E.x + fu * E.w * 0.2 + i * 37) / AW; V = (E.y + fv * E.h) / AH
      }
      a.setXY(k, U, V)
      cl.push(0.97, 0.95, 0.9)
    }
    b.setAttribute('color', new Float32BufferAttribute(cl, 3))
    b.applyMatrix4(new Matrix4().makeRotationZ(rp.lean).setPosition(rp.x, rp.y, rp.z))
    parts.push(b)
  })
  const geo = keep(parts.length > 1 ? merge(parts.map(g => ({ geo: g }))) : spread)
  const mesh = new Mesh(geo, mat)
  // For the look script: the layout's check and whether the paper was greeked.
  mesh.userData.paper = null
  void paint.ready.then((r) => {
    grey.set(r.grey as Uint8Array)
    map.needsUpdate = true; normalMap.needsUpdate = true
    mesh.userData.paper = { check: r.check, greek: r.greek }
  })
  mesh.receiveShadow = true
  // The rack's papers answer for the rack.
  if (o.rackMesh) {
    const rack = o.rackMesh
    mesh.raycast = function (caster: Raycaster, hits: Intersection[]) {
      const mine: Intersection[] = []
      Mesh.prototype.raycast.call(this, caster, mine)
      for (const h of mine) { if ((h.faceIndex ?? 0) >= spreadFaces) { h.object = rack } hits.push(h) }
    }
  }
  // Its shadow on the table, soft round the edges; and the ashtray's on the paper.
  shades.flat(cx, T.top + 0.0006, cz, W * 0.98, D * 0.98, 0.32, 'rect', PUT.ry)
  // The ashtray stands on the television page (chanomaLife.ts puts it there); its shade falls on the paper, not under it.
  shades.flat(T.x + 0.45, T.top + 0.003, T.z - 0.35, 0.3, 0.3, 0.5, 'round')
  return mesh
}
