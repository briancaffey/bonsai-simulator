// Small textures for the west garden's plants, drawn on a canvas when the
// garden is built: a fern frond, a fallen maple leaf, and the fine mesh of a
// soil sieve. All are pale, so instance colours can tint them by season.

import type { CanvasTexture } from 'three'
import { canvas, tex } from './textures'
import { makeRng, rand, lerp } from './rng'

/** One fern frond, its stalk up the middle from the bottom: leaflets in pairs, each lobed, smaller toward both ends. */
export function fernTexture (seed: number): CanvasTexture {
  const W = 128; const H = 512
  const { c, ctx } = canvas(W, H)
  const r = makeRng(seed)
  ctx.clearRect(0, 0, W, H)
  ctx.strokeStyle = 'rgb(150,160,110)'; ctx.lineWidth = 3
  ctx.beginPath(); ctx.moveTo(W / 2, H); ctx.lineTo(W / 2, 6); ctx.stroke()
  const n = 26
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1)
    const y = lerp(H * 0.9, 10, t)
    // Longest a third of the way up, tapering to the tip.
    const len = (W * 0.47) * Math.sin(Math.PI * Math.min(1, 0.18 + t * 0.95)) * (1 - 0.15 * t)
    for (const side of [-1, 1]) {
      const v = Math.floor(rand(r, 185, 245))
      ctx.fillStyle = `rgb(${v - 40},${v},${v - 70})`
      ctx.save()
      ctx.translate(W / 2, y + side * 2)
      ctx.rotate(side * (Math.PI / 2 - 0.35 - 0.25 * t))
      // A leaflet: a row of small lobes along a midrib.
      const lobes = 5
      for (let k = 0; k < lobes; k++) {
        const u = (k + 0.5) / lobes
        const w = 4.5 * (1 - 0.6 * u) * (0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, 0.2 + t)))
        ctx.beginPath(); ctx.ellipse(0, -u * len, w, len / lobes * 0.62, 0, 0, Math.PI * 2); ctx.fill()
      }
      ctx.restore()
    }
  }
  return tex(c, { repeat: false, aniso: 4 })
}

/** A fallen maple leaf, five-pointed, white veins on pale: instance colours make it red, orange or brown. */
export function leafTexture (): CanvasTexture {
  const S = 64
  const { c, ctx } = canvas(S, S)
  ctx.clearRect(0, 0, S, S)
  ctx.fillStyle = 'rgb(235,235,235)'
  ctx.beginPath()
  const lobes = [-1.25, -0.62, 0, 0.62, 1.25]
  const R = [16, 24, 29, 24, 16]
  const cx = S / 2; const cy = S * 0.62
  ctx.moveTo(cx, cy)
  lobes.forEach((a, i) => {
    const rr = R[i] as number
    const a0 = a - 0.28; const a1 = a + 0.28
    ctx.lineTo(cx + Math.sin(a0) * rr * 0.45, cy - Math.cos(a0) * rr * 0.45)
    ctx.lineTo(cx + Math.sin(a) * rr, cy - Math.cos(a) * rr)
    ctx.lineTo(cx + Math.sin(a1) * rr * 0.45, cy - Math.cos(a1) * rr * 0.45)
  })
  ctx.closePath(); ctx.fill()
  ctx.strokeStyle = 'rgb(190,180,170)'; ctx.lineWidth = 1
  for (const a of lobes) { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(a) * 20, cy - Math.cos(a) * 20); ctx.stroke() }
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + 12); ctx.stroke()
  return tex(c, { repeat: false, aniso: 4 })
}

/** The wire mesh of a soil sieve: a square grid of fine wire, clear between. */
export function sieveTexture (): CanvasTexture {
  const S = 128
  const { c, ctx } = canvas(S, S)
  ctx.clearRect(0, 0, S, S)
  ctx.strokeStyle = 'rgb(150,150,145)'; ctx.lineWidth = 1.6
  for (let i = 0; i <= 16; i++) {
    const p = i * S / 16
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke()
  }
  return tex(c, { aniso: 4 })
}
