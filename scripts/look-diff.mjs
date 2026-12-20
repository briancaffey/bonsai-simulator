// Did the picture change? Compare two folders of same-named PNGs (the measure
// writes one per viewpoint into measure-out/<label>/) and say, per picture,
// how much differs, with a side-by-side and a heat map. docs/MEASURE.md.
//
//   node scripts/look-diff.mjs <dirA> <dirB>                 the table, pictures in <dirB>-vs-<nameA>/
//   node scripts/look-diff.mjs <dirA> <dirB> --out dir       the pictures there instead
//   node scripts/look-diff.mjs <dirA> <dirB> --floor f.json  beside each, the noise floor a diff of two runs of one build gave
//   node scripts/look-diff.mjs <dirA> <dirB> --strict        exit 1 if any picture is over the limits
//
// Two numbers a picture:
//   changed  the share of pixels whose largest channel moved by more than
//            --pixel (16 of 255): where anything visibly differs at all;
//   score    the mean absolute difference, in 0..255, of the luminance after
//            a blur of about 7 pixels: a perceptual-ish number, small for
//            noise and grain and shimmer, large where shapes or tones moved.
// --strict fails a picture whose score is over --max-score (default 3) or,
// with --floor, over the floor's score times 2 plus 1; and whose changed
// share is over --max-changed (default 0.25). The defaults were set from the
// noise floor of two runs of one build (docs/MEASURE.md); change them only
// with that in hand.
//
// Limits: the scene moves (water, koi, leaves, snow and rain, the clouds),
// so two runs of the same build differ; the measure stops the day's clock
// and freezes the frame for the picture, which removes most, not all, of it
// (what moves by its own state, such as koi and falling snow, is where it
// happened to be). Read every number against the floor. It sees pictures,
// not intent: a change it calls small can still be wrong, and one it calls
// large can be right. Pictures of different sizes are not compared.

import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { decodePng, encodePng } from './lib/png.mjs'

const lum = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]

/** A separable box blur, twice (close to a Gaussian), of a float image. */
function blur (src, w, h, r) {
  const tmp = new Float32Array(src.length)
  let a = src; const b = tmp
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) {
      let s = 0; const row = y * w
      for (let x = -r; x <= r; x++) { s += a[row + Math.min(w - 1, Math.max(0, x))] }
      for (let x = 0; x < w; x++) {
        b[row + x] = s / (2 * r + 1)
        s += a[row + Math.min(w - 1, x + r + 1)] - a[row + Math.max(0, x - r)]
      }
    }
    const c = new Float32Array(src.length)
    for (let x = 0; x < w; x++) {
      let s = 0
      for (let y = -r; y <= r; y++) { s += b[Math.min(h - 1, Math.max(0, y)) * w + x] }
      for (let y = 0; y < h; y++) {
        c[y * w + x] = s / (2 * r + 1)
        s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]
      }
    }
    a = c
  }
  return a
}

/** Heat: black, red, yellow, white as the difference grows (full at 64 of 255). */
function heat (v) {
  const t = Math.min(1, v / 64)
  return [Math.min(255, t * 3 * 255), Math.max(0, Math.min(255, (t * 3 - 1) * 255)), Math.max(0, Math.min(255, (t * 3 - 2) * 255))]
}

/** Compare two decoded pictures; returns the numbers and the side-by-side (A | B | heat), at half size. */
export function diffImages (A, B, { pixel = 16 } = {}) {
  const { width: w, height: h } = A
  const n = w * h
  let changed = 0
  const la = new Float32Array(n); const lb = new Float32Array(n); const px = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const o = i * 4
    const m = Math.max(Math.abs(A.data[o] - B.data[o]), Math.abs(A.data[o + 1] - B.data[o + 1]), Math.abs(A.data[o + 2] - B.data[o + 2]))
    px[i] = m
    if (m > pixel) { changed++ }
    la[i] = lum(A.data, o); lb[i] = lum(B.data, o)
  }
  const r = Math.max(1, Math.round(Math.min(w, h) / 300))
  const ba = blur(la, w, h, r); const bb = blur(lb, w, h, r)
  let sum = 0
  for (let i = 0; i < n; i++) { sum += Math.abs(ba[i] - bb[i]) }
  // The side-by-side, half size: each output pixel the mean of four (the heat the worst of four, so a speck is not lost).
  const hw = w >> 1; const hh = h >> 1
  const out = new Uint8Array(hw * 3 * hh * 4)
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < hw; x++) {
      const src = [(2 * y) * w + 2 * x, (2 * y) * w + 2 * x + 1, (2 * y + 1) * w + 2 * x, (2 * y + 1) * w + 2 * x + 1]
      for (const [k, img] of [[0, A], [1, B]]) {
        const o = (y * hw * 3 + k * hw + x) * 4
        for (let c = 0; c < 3; c++) { out[o + c] = (img.data[src[0] * 4 + c] + img.data[src[1] * 4 + c] + img.data[src[2] * 4 + c] + img.data[src[3] * 4 + c]) / 4 }
        out[o + 3] = 255
      }
      const v = Math.max(px[src[0]], px[src[1]], px[src[2]], px[src[3]])
      const [hr, hg, hb] = heat(v)
      const o = (y * hw * 3 + 2 * hw + x) * 4
      out[o] = hr; out[o + 1] = hg; out[o + 2] = hb; out[o + 3] = 255
    }
  }
  return { changed: changed / n, score: sum / n, side: { width: hw * 3, height: hh, data: out } }
}

/**
 * Compare every PNG of `dirA` with the same-named one in `dirB`; writes
 * <name>.png side-by-sides and diff.json into `out`. Returns the rows.
 */
export function diffFolders (dirA, dirB, out, { pixel = 16, floor = null, maxScore = 3, maxChanged = 0.25 } = {}) {
  mkdirSync(out, { recursive: true })
  const names = readdirSync(dirA).filter(f => f.endsWith('.png') && existsSync(join(dirB, f))).sort()
  const floors = new Map((floor?.pictures ?? []).map(p => [p.name, p]))
  const rows = []
  for (const f of names) {
    const name = f.replace(/\.png$/, '')
    const A = decodePng(readFileSync(join(dirA, f)))
    const B = decodePng(readFileSync(join(dirB, f)))
    if (A.width !== B.width || A.height !== B.height) {
      rows.push({ name, error: `sizes differ: ${A.width}×${A.height} and ${B.width}×${B.height}`, over: true })
      continue
    }
    const d = diffImages(A, B, { pixel })
    writeFileSync(join(out, f), encodePng(d.side))
    const fl = floors.get(name)
    const scoreLimit = fl ? Math.min(maxScore, fl.score * 2 + 1) : maxScore
    rows.push({ name, changed: d.changed, score: d.score, floor: fl ? { changed: fl.changed, score: fl.score } : null, over: d.score > scoreLimit || d.changed > maxChanged })
  }
  const missing = readdirSync(dirA).filter(f => f.endsWith('.png') && !existsSync(join(dirB, f)))
  writeFileSync(join(out, 'diff.json'), JSON.stringify({ a: resolve(dirA), b: resolve(dirB), pixel, maxScore, maxChanged, missing, pictures: rows }, null, 2))
  return { rows, missing }
}

/** The table, as markdown lines. */
export function diffTable ({ rows, missing }) {
  const pct = v => `${(v * 100).toFixed(2)} %`
  const lines = ['| picture | changed | score | floor changed | floor score |', '| --- | --- | --- | --- | --- |']
  for (const r of rows) {
    if (r.error) { lines.push(`| ${r.name} ! | ${r.error} | | | |`); continue }
    lines.push(`| ${r.name}${r.over ? ' !' : ''} | ${pct(r.changed)} | ${r.score.toFixed(2)} | ${r.floor ? pct(r.floor.changed) : '-'} | ${r.floor ? r.floor.score.toFixed(2) : '-'} |`)
  }
  if (missing.length) { lines.push('', `only in the first folder: ${missing.join(', ')}`) }
  return lines
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback }
  const valued = new Set(['out', 'floor', 'pixel', 'max-score', 'max-changed'])
  const positional = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && valued.has(args[i - 1].replace(/^--/, ''))))
  const [dirA, dirB] = positional
  if (!dirA || !dirB) { console.error('usage: node scripts/look-diff.mjs <dirA> <dirB> [--out dir] [--floor diff.json] [--pixel 16] [--max-score 3] [--max-changed 0.25] [--strict]'); process.exit(2) }
  const out = resolve(opt('out', `${resolve(dirB)}-vs-${basename(resolve(dirA))}`))
  const floorPath = opt('floor', '')
  const res = diffFolders(dirA, dirB, out, {
    pixel: Number(opt('pixel', 16)),
    floor: floorPath ? JSON.parse(readFileSync(floorPath, 'utf8')) : null,
    maxScore: Number(opt('max-score', 3)),
    maxChanged: Number(opt('max-changed', 0.25))
  })
  console.log(diffTable(res).join('\n'))
  console.log(`\nside-by-sides (first | second | heat) and diff.json in ${out}/`)
  if (args.includes('--strict') && res.rows.some(r => r.over)) { process.exit(1) }
}
