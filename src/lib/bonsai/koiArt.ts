// The koi's patterns (koi.ts), painted on a canvas alone, so that a worker
// can paint them (drawers.ts) as well as the page.

import { Color } from 'three'
import { makeRng, rand, smooth, noise3 } from './rng'
import { canvas } from './textures'

export type Variety = 'kohaku' | 'tancho' | 'sanke' | 'showa' | 'ogon' | 'platinum' | 'asagi' | 'chagoi'
export const FISH: Array<{ kind: Variety, size: number }> = [
  { kind: 'kohaku', size: 1.4 }, { kind: 'showa', size: 1.3 }, { kind: 'ogon', size: 1.15 }, { kind: 'sanke', size: 1.25 },
  { kind: 'tancho', size: 1.1 }, { kind: 'asagi', size: 1.35 }, { kind: 'kohaku', size: 0.95 }, { kind: 'sanke', size: 1.05 },
  { kind: 'platinum', size: 0.9 }, { kind: 'chagoi', size: 1.5 }
]
export const ROWS = FISH.length
/** The body's length, in the fish's own units (koi.ts). */
export const BODY = 0.8
export const hex = (h: string) => new Color(h)

/** The patterns as a canvas (`koiTexture`). */
export function koiPicture (seed: number): { map: HTMLCanvasElement } {
  const W = 512; const H = 64
  const { c, ctx } = canvas(W, H * ROWS)
  const img = ctx.createImageData(W, H * ROWS)
  const white = hex('#ebe2cc'); const red = hex('#bf3a16'); const sumi = hex('#211e1f'); const belly = hex('#e0d9c8')
  const col = new Color()
  FISH.forEach((f, row) => {
    const r = makeRng(seed + row * 17)
    /** A patch: centre along the body (t) and round it (a, 0 the spine), its half length and how far down the sides it wraps. */
    type Blob = { t: number, a: number, rt: number, ra: number }
    /** Patches in steps along the back (段, dan), each wrapping over it. */
    const steps = (n: number, t0: number, t1: number, wrap: [number, number]): Blob[] => {
      const out: Blob[] = []
      const span = (t1 - t0) / n
      for (let i = 0; i < n; i++) {
        if (r() < 0.15 && n > 2) { continue }
        out.push({ t: t0 + span * (i + 0.5) + rand(r, -0.2, 0.2) * span, a: rand(r, -0.15, 0.15), rt: span * rand(r, 0.38, 0.55), ra: rand(r, wrap[0], wrap[1]) })
      }
      return out
    }
    const field = (bs: Blob[], t: number, a: number) => {
      let m = -9
      for (const b of bs) { m = Math.max(m, 1 - ((t - b.t) / b.rt) ** 2 - ((a - b.a) / b.ra) ** 2) }
      return m
    }
    const head: Blob = { t: rand(r, 0.065, 0.085), a: 0, rt: rand(r, 0.035, 0.05), ra: rand(r, 0.22, 0.4) }
    const hi = f.kind === 'kohaku' || f.kind === 'sanke'
      ? [head, ...steps(2 + Math.floor(r() * 2), 0.17, 0.7, [0.32, 0.62])]
      : f.kind === 'showa' ? steps(3, 0.08, 0.68, [0.3, 0.55])
        : f.kind === 'tancho' ? [{ t: 0.075, a: 0, rt: 0.032, ra: 0.2 }] : []
    const sumiBlobs: Blob[] = f.kind === 'sanke'
      ? Array.from({ length: 3 + Math.floor(r() * 3) }, () => ({ t: rand(r, 0.28, 0.72), a: rand(r, -0.55, 0.55), rt: rand(r, 0.018, 0.04), ra: rand(r, 0.07, 0.15) }))
      : f.kind === 'showa'
        ? [...Array.from({ length: 5 }, () => ({ t: rand(r, 0.12, 0.78), a: rand(r, -0.7, 0.7), rt: rand(r, 0.05, 0.1), ra: rand(r, 0.3, 0.7) })),
          // The head split by a stroke of black (menware), and the black of the shoulder.
          { t: 0.06, a: rand(r, -0.1, 0.1), rt: 0.05, ra: 0.08 }]
        : []
    const lat = rand(r, -0.02, 0.02)
    for (let y = 0; y < H; y++) {
      // Round the body: a = 0 along the spine, ±1 at the belly.
      const v = y / (H - 1)
      const a = (v - 0.5) * 2
      const side = Math.abs(a)
      for (let x = 0; x < W; x++) {
        const u = x / (W - 1)
        let alpha = 1
        if (u < 0.8) {
          const t = u / 0.8 * BODY
          // The scales: each a cell, its back edge a rim; the colours keep to scales at their edges.
          const su = t * 46; const sv = a * 14 + (Math.floor(su) % 2) * 0.5
          const fu = su - Math.floor(su); const fv = sv - Math.floor(sv)
          const rim = smooth(0.62, 0.95, Math.hypot((fu - 0.3) * 1.0, (fv - 0.5) * 1.25) * 1.2)
          const scaleN = noise3(Math.floor(su) * 0.37, Math.floor(sv) * 0.41, row, seed + 5)
          const rag = 0.3 * noise3(t * 55, a * 8, row, seed) + 0.1 * noise3(t * 140, a * 22, row, seed + 1)
          const low = smooth(0.55, 0.95, side)
          switch (f.kind) {
            case 'ogon': col.set('#c98a22').lerp(hex('#f6d270'), (1 - low) * 0.85).lerp(hex('#fff0b0'), rim * 0.3); break
            case 'platinum': col.set('#cfcdc6').lerp(hex('#f8f7f2'), (1 - low) * 0.8).lerp(hex('#ffffff'), rim * 0.3); break
            case 'chagoi': col.set('#6a4a2a').lerp(hex('#9a7445'), (1 - low) * 0.5).lerp(hex('#c4a070'), rim * 0.55).lerp(belly, low * 0.5); break
            case 'asagi': {
              // Blue-grey with a net of paler scale edges over the back; red on the cheeks and low along the sides.
              col.set('#4f6a80').lerp(hex('#a9bccb'), rim * 0.75).lerp(hex('#dfe5e8'), smooth(0.12, 0.0, t) * 0.75)
              if (side > 0.5 + 0.08 * rag + lat || (t < 0.14 && side > 0.28)) { col.set('#cf5a28').lerp(belly, smooth(0.8, 0.98, side)) }
              break
            }
            default: {
              col.copy(white)
              if (side < 0.78) {
                const m = field(hi, t, a) + rag * 0.5
                // The edge behind a patch is crisp (kiwa); in front it is blurred, red under white scales (sashi).
                const front = hi.some(b => t < b.t - b.rt * 0.3 && Math.abs(t - (b.t - b.rt)) < 0.04)
                const k = front ? smooth(-0.15, 0.2, m + (scaleN - 0.5) * 0.25 - rim * 0.15) : smooth(-0.03, 0.03, m)
                col.lerp(red, k * (1 - smooth(0.55, 0.78, side)))
              }
              // Sumi lies under the scales: its edges soft, greyer where it thins.
              if (f.kind === 'showa') { col.lerp(sumi, smooth(-0.12, 0.22, field(sumiBlobs, t, a * 0.8) + rag)) }
              if (f.kind === 'sanke' && side < 0.62 && t > 0.2) { col.lerp(sumi, smooth(-0.1, 0.2, field(sumiBlobs, t, a) + rag * 0.6)) }
              col.lerp(belly, low * 0.4)
            }
          }
          // Each scale's edge a little darker: a soft net over the back (fukurin), fainter on white.
          col.multiplyScalar(1 - (0.07 + 0.08 * smooth(0.6, 0.1, col.r + col.g + col.b - 1.6)) * rim + 0.03 * (scaleN - 0.5))
          // The head smooth, a little darker at the lips.
          if (t < 0.025) { col.multiplyScalar(0.82 + 7 * t) }
        } else {
          // The fins, root to tip, white and clear toward their edges; showa black at the pectorals' root, sanke stripes, asagi red.
          const fins = u >= 0.9
          const k = fins ? (u - 0.9) / 0.1 : (u - 0.8) / 0.1
          col.set(f.kind === 'ogon' ? '#e8b850' : f.kind === 'platinum' ? '#eeece4' : f.kind === 'chagoi' ? '#7a5a38' : '#e9e4da')
          if (fins && f.kind === 'showa') { col.lerp(sumi, 1 - smooth(0.25, 0.55, k)) }
          if (f.kind === 'sanke' && Math.sin(k * 30 + v * 4) > 0.55) { col.lerp(sumi, 0.85) }
          if (f.kind === 'asagi') { col.lerp(hex('#d36a36'), 1 - smooth(0.3, 0.9, k)) }
          if (!fins && (f.kind === 'kohaku' || f.kind === 'sanke') && k < 0.2) { col.lerp(red, 0.4) }
          // Fine rays, the membrane between them clearer; the edge paler and clearest of all.
          const ray = Math.pow(0.5 + 0.5 * Math.sin(v * 70), 3)
          col.multiplyScalar(0.92 + 0.12 * ray).lerp(hex('#f3efe6'), smooth(0.7, 1, k) * 0.6)
          alpha = Math.min(1, (0.78 - 0.42 * smooth(0.1, 1, k)) * (0.6 + 0.4 * ray) + (col.r + col.g + col.b < 1 ? 0.2 : 0))
        }
        const o = ((row * H + y) * W + x) * 4
        img.data[o] = Math.round(Math.min(1, col.r) * 255); img.data[o + 1] = Math.round(Math.min(1, col.g) * 255); img.data[o + 2] = Math.round(Math.min(1, col.b) * 255); img.data[o + 3] = Math.round(alpha * 255)
      }
    }
  })
  ctx.putImageData(img, 0, 0)
  return { map: c }
}
