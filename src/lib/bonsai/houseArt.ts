// Pictures of the house drawn on canvases alone (no three, no document
// beyond a canvas), so that a worker can draw them (drawers.ts) as well as
// the page: the entrance's frosted glass (genkan.ts) and the kitchen sink's
// steel (daidokoro.ts).

import { makeRng, lerp, smooth, noise3 } from './rng'
import { canvas } from './textures'

/** The glass's pictures as canvases (`frostedTexture`): the light through it, and its pattern's normals. */
export function frostedPictures (seed: number): { light: HTMLCanvasElement, pattern: HTMLCanvasElement } {
  const W = 512; const H = 512; const Q = W / 4
  const { c, ctx } = canvas(W, H)
  const r = makeRng(seed)
  // The day outside, across both leaves (half the width): blurred bands and shapes.
  ctx.filter = 'blur(10px)'
  const sky = ctx.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#5a5a58'); sky.addColorStop(0.07, '#7c7e7c'); sky.addColorStop(0.12, '#e2e8ec'); sky.addColorStop(0.42, '#d8e0e2')
  sky.addColorStop(0.5, '#9aa88a'); sky.addColorStop(0.66, '#6f7d5c'); sky.addColorStop(0.74, '#a6a294'); sky.addColorStop(1, '#bab4a6')
  ctx.fillStyle = sky; ctx.fillRect(-20, -20, Q * 2 + 40, H + 40)
  // The gate's roof and posts, dark, straight ahead; the pine beside it.
  ctx.fillStyle = 'rgba(52,50,48,0.8)'; ctx.fillRect(Q * 0.55, H * 0.4, Q * 0.9, H * 0.05)
  ctx.fillStyle = 'rgba(70,64,56,0.6)'; ctx.fillRect(Q * 0.65, H * 0.44, Q * 0.08, H * 0.26); ctx.fillRect(Q * 1.27, H * 0.44, Q * 0.08, H * 0.26)
  ctx.fillStyle = 'rgba(60,78,50,0.55)'; ctx.beginPath(); ctx.ellipse(Q * 0.25, H * 0.4, Q * 0.3, H * 0.1, 0, 0, Math.PI * 2); ctx.fill()
  for (let i = 0; i < 14; i++) { ctx.fillStyle = `rgba(${60 + r() * 40},${80 + r() * 30},${50 + r() * 20},0.35)`; ctx.beginPath(); ctx.ellipse(r() * Q * 2, H * (0.48 + r() * 0.16), 10 + r() * 30, 8 + r() * 20, 0, 0, Math.PI * 2); ctx.fill() }
  // The bars and rails of the lattice, just outside the glass: softer than the frame, but plain.
  ctx.filter = 'blur(2px)'
  ctx.fillStyle = 'rgba(40,32,24,0.78)'
  for (let leaf = 0; leaf < 2; leaf++) {
    for (let i = 0; i < 15; i++) { ctx.fillRect(leaf * Q + (i + 0.5) / 15 * Q - 1.6, 0, 3.2, H) }
    for (const y of [0.33, 0.66]) { ctx.fillRect(leaf * Q, H * (1 - y) - 1.5, Q, 3) }
  }
  // The hall from outside, across both leaves (mirrored as it is seen): warm and dim, the lamp low at the east end.
  ctx.filter = 'blur(14px)'
  const hall = ctx.createLinearGradient(0, 0, 0, H)
  hall.addColorStop(0, '#3c3226'); hall.addColorStop(0.5, '#6a563e'); hall.addColorStop(0.85, '#8c7254'); hall.addColorStop(1, '#5e4c38')
  ctx.fillStyle = hall; ctx.fillRect(Q * 2 - 20, -20, Q * 2 + 40, H + 40)
  const lamp = ctx.createRadialGradient(Q * 2 + Q * 0.15, H * 0.82, 4, Q * 2 + Q * 0.15, H * 0.82, Q * 0.9)
  lamp.addColorStop(0, 'rgba(255,214,160,0.95)'); lamp.addColorStop(0.4, 'rgba(230,170,110,0.5)'); lamp.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = lamp; ctx.fillRect(Q * 2, 0, Q * 2, H)
  ctx.fillStyle = 'rgba(30,24,18,0.55)'; ctx.fillRect(Q * 2 + Q * 0.35, H * 0.55, Q * 0.6, H * 0.45)
  ctx.fillStyle = 'rgba(255,236,200,0.12)'; ctx.fillRect(Q * 3.1, H * 0.3, Q * 0.6, H * 0.5)
  ctx.filter = 'none'
  // The pattern: small facets, each tilted its own way.
  const P = 128
  const pc = canvas(P, P * 2)
  const img = pc.ctx.createImageData(P, P * 2)
  const cells: Array<[number, number, number, number]> = []
  for (let i = 0; i < 260; i++) { cells.push([r() * P, r() * P * 2, r() - 0.5, r() - 0.5]) }
  for (let y = 0; y < P * 2; y++) {
    for (let x = 0; x < P; x++) {
      let best = 1e9; let nx = 0; let ny = 0
      for (const [cx, cy, a, b] of cells) {
        let dx = Math.abs(x - cx); let dy = Math.abs(y - cy)
        dx = Math.min(dx, P - dx); dy = Math.min(dy, P * 2 - dy)
        const d = dx * dx + dy * dy
        if (d < best) { best = d; nx = a; ny = b }
      }
      const k = 1 / Math.hypot(nx * 0.6, ny * 0.6, 1)
      const i = (y * P + x) * 4
      img.data[i] = Math.round((nx * 0.6 * k * 0.5 + 0.5) * 255); img.data[i + 1] = Math.round((ny * 0.6 * k * 0.5 + 0.5) * 255); img.data[i + 2] = Math.round((k * 0.5 + 0.5) * 255); img.data[i + 3] = 255
    }
  }
  pc.ctx.putImageData(img, 0, 0)
  return { light: c, pattern: pc.c }
}

export type SinkAt = { drain: [number, number], drainer: [number, number, number, number], bowl: [number, number, number, number], ribs: number }

/** The sink top's colour, roughness and metalness, and normals, as canvases (`sinkTextures`). */
export function sinkPictures (seed: number, at: SinkAt): { map: HTMLCanvasElement, orm: HTMLCanvasElement, normal: HTMLCanvasElement } {
  const N = 256
  const r = makeRng(seed)
  const hgt = new Float32Array(N * N); const rough = new Float32Array(N * N); const lime = new Float32Array(N * N); const dirt = new Float32Array(N * N)
  // The brushing: a random value per row, drifting slowly along it.
  const row = Array.from({ length: N }, () => r())
  const [du0, du1, dv0, dv1] = at.drainer
  const [bu0, bu1, bv0, bv1] = at.bowl
  const spots: Array<[number, number, number]> = []
  for (let i = 0; i < 70; i++) {
    // Most of the drops dried where water stands: in the bowl, on the drainer, under the tap.
    const k = r()
    const u = k < 0.5 ? lerp(bu0, bu1, r()) : k < 0.85 ? lerp(du0, du1, r()) : r()
    const v = k < 0.5 ? lerp(bv0, bv1, r()) : k < 0.85 ? lerp(dv0, dv1, r()) : r()
    spots.push([u, v, 0.006 + r() * 0.02])
  }
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N; const v = y / N; const i = y * N + x
      const brush = ((row[y] as number) - 0.5) * 0.6 + noise3(u * 6, v * 90, 0, seed % 97) * 0.4
      let h = brush * 0.012
      const inDrainer = u > du0 && u < du1 && v > dv0 && v < dv1
      if (inDrainer) {
        // Ribs pressed across the front-to-back, running toward the bowl.
        const ph = (v - dv0) * at.ribs
        const k2 = Math.min(smooth(du0, du0 + 0.03, u), smooth(du1, du1 - 0.03, u), smooth(dv0, dv0 + 0.02, v), smooth(dv1, dv1 - 0.02, v))
        h += k2 * (0.5 - 0.5 * Math.cos(ph * Math.PI * 2)) * 2.2
      }
      // Limescale: rings where drops dried, a tide line round the drain, a film along the drainer's grooves.
      let l = 0
      for (const [su, sv, sr] of spots) {
        const d = Math.hypot(u - su, v - sv) / sr
        if (d < 1.3) { l = Math.max(l, Math.exp(-Math.pow((d - 1) / 0.18, 2)) * 0.8 + (d < 1 ? 0.15 : 0)) }
      }
      const dd = Math.hypot(u - at.drain[0], (v - at.drain[1]) * 1.3)
      l = Math.max(l, Math.exp(-Math.pow((dd - 0.13) / 0.025, 2)) * 0.6)
      if (inDrainer) { l = Math.max(l, 0.25 * Math.pow(0.5 + 0.5 * Math.cos((v - dv0) * at.ribs * Math.PI * 2), 6) * (0.5 + 0.5 * noise3(u * 30, v * 30, 1, 5))) }
      const inBowl = u > bu0 && u < bu1 && v > bv0 && v < bv1
      // The bowl's floor scuffed by pans: rougher, in swirls.
      const scuff = inBowl ? 0.06 * (0.5 + 0.5 * noise3(u * 40, v * 40, 3, 11)) : 0
      // The first rows are kept plain: the sink's other pieces (its apron, splash-back, lip) take their finish from there.
      const kept = v < 0.035 ? 0 : 1
      hgt[i] = h; lime[i] = Math.min(1, l) * kept; rough[i] = 0.26 + brush * 0.05 + scuff
      dirt[i] = Math.exp(-Math.pow(dd / 0.09, 2)) * 0.4 * kept
    }
  }
  const make = (fn: (i: number) => [number, number, number]) => {
    const { c, ctx } = canvas(N, N)
    const img = ctx.createImageData(N, N)
    for (let i = 0; i < N * N; i++) { const [a, b, d] = fn(i); img.data[i * 4] = a; img.data[i * 4 + 1] = b; img.data[i * 4 + 2] = d; img.data[i * 4 + 3] = 255 }
    ctx.putImageData(img, 0, 0)
    return c
  }
  const map = make((i) => {
    const l = lime[i] as number; const k = 1 - (dirt[i] as number)
    return [Math.round(255 * k * lerp(1, 0.97, l)), Math.round(255 * k * lerp(1, 0.96, l)), Math.round(255 * k * lerp(1, 0.9, l))]
  })
  const orm = make((i) => {
    const l = lime[i] as number
    return [255, Math.round(255 * Math.min(1, lerp(rough[i] as number, 0.75, l) + (dirt[i] as number) * 0.3)), Math.round(255 * lerp(1, 0.2, l))]
  })
  const normal = make((i) => {
    const x = i % N; const y = Math.floor(i / N)
    const hx = (hgt[y * N + Math.min(N - 1, x + 1)] as number) - (hgt[y * N + Math.max(0, x - 1)] as number)
    const hy = (hgt[Math.min(N - 1, y + 1) * N + x] as number) - (hgt[Math.max(0, y - 1) * N + x] as number)
    const nx = -hx * 0.5; const ny = hy * 0.5; const nz = 1
    const k = 1 / Math.hypot(nx, ny, nz)
    return [Math.round((nx * k * 0.5 + 0.5) * 255), Math.round((ny * k * 0.5 + 0.5) * 255), Math.round((nz * k * 0.5 + 0.5) * 255)]
  })
  return { map, orm, normal }
}
