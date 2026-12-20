// The tools' painted surfaces (toolParts.ts): forged steel, copper, leather,
// cloth and handle wood, each colour, height, roughness and metalness from
// one function. Canvases alone, so that a worker can paint them (drawers.ts).

import { canvas, normalFromHeight, hex, mix, type RGB } from './textures'
import { clamp, smooth, pfbm2, pworley2 } from './rng'

interface ToolRecipe { w: number, h: number, strength: number, at: (u: number, v: number) => { c: RGB, h: number, r: number, m: number } }

const RECIPES = {
  /** Forged steel under black oxide: hammer facets, mill scale, a few pits, the high spots rubbed grey. */
  forged: (): ToolRecipe => {
    const base = hex('#19191c'); const scaleC = hex('#2c2b2d'); const blue = hex('#252d3a'); const brown = hex('#34271e'); const bare = hex('#74777c')
    return {
      w: 256, h: 256, strength: 3.2,
      at: (u, v) => {
        const blow = pworley2(u * 7, v * 7, 7, 7, 11)
        const facet = smooth(0.05, 0.8, blow.f1)
        const scale = pfbm2(u * 36, v * 36, 36, 36, 3, 5)
        const pit = pworley2(u * 40, v * 40, 40, 40, 7)
        const pits = pit.id > 0.72 ? 1 - smooth(0.05, 0.3, pit.f1) : 0
        const heat = pfbm2(u * 3, v * 3, 3, 3, 3, 9)
        const rubbed = smooth(0.55, 0.9, facet) * smooth(0.45, 0.75, scale)
        let c = mix(base, scaleC, scale)
        c = mix(c, blue, smooth(0.55, 0.85, heat) * 0.55)
        c = mix(c, brown, smooth(0.55, 0.85, 1 - heat) * 0.45)
        c = mix(c, bare, rubbed * 0.16)
        c = mix(c, hex('#0c0c0d'), pits * 0.7)
        return { c, h: facet * 0.6 + scale * 0.28 - pits * 0.5, r: 0.5 - rubbed * 0.14 + pits * 0.25 + scale * 0.14, m: 0.85 - pits * 0.4 }
      }
    }
  },
  /** Planished copper: overlapping hammer marks, tarnish in the hollows and a little verdigris. */
  copper: (): ToolRecipe => {
    const bright = hex('#c9834c'); const warm = hex('#a8643a'); const dark = hex('#6e3f28'); const green = hex('#5f9482')
    return {
      w: 256, h: 256, strength: 2.6,
      at: (u, v) => {
        const a = pworley2(u * 9, v * 9, 9, 9, 3)
        const b = pworley2(u * 9 + 0.5, v * 9 + 0.5, 9, 9, 17)
        const dish = Math.min(smooth(0, 0.7, a.f1), 0.25 + smooth(0, 0.7, b.f1))
        const cloud = pfbm2(u * 4, v * 4, 4, 4, 4, 21)
        const fine = pfbm2(u * 60, v * 60, 60, 60, 2, 2)
        const patina = smooth(0.62, 0.8, cloud) * smooth(0.45, 0.9, dish) * (0.5 + 0.5 * fine)
        let c = mix(bright, warm, cloud)
        c = mix(c, dark, smooth(0.35, 1, dish) * 0.55 + fine * 0.12)
        c = mix(c, green, patina * 0.6)
        return { c, h: dish * 0.8 + fine * 0.06, r: 0.26 + dish * 0.2 + patina * 0.4 + fine * 0.08, m: 1 - patina * 0.7 }
      }
    }
  },
  /** Vegetable-tanned leather: pebbled grain, creases, the colour worn uneven. */
  leather: (): ToolRecipe => {
    const a = hex('#6b4226'); const b = hex('#4a2a17'); const d = hex('#2a160c')
    return {
      w: 256, h: 256, strength: 2.2,
      at: (u, v) => {
        const g = pworley2(u * 34, v * 34, 34, 34, 4)
        const grain = smooth(0.02, 0.32, g.f2 - g.f1)
        const crease = Math.abs(pfbm2(u * 5, v * 5, 5, 5, 3, 8) - 0.5) * 2
        const wear = pfbm2(u * 2, v * 2, 2, 2, 4, 12)
        let c = mix(b, a, wear)
        c = mix(d, c, 0.55 + 0.45 * grain)
        c = mix(d, c, smooth(0, 0.12, crease) * 0.35 + 0.65)
        return { c, h: grain * 0.6 + smooth(0, 0.1, crease) * 0.4, r: 0.62 + 0.25 * (1 - grain) + 0.1 * wear, m: 0 }
      }
    }
  },
  /** Indigo-dyed cotton: a plain weave with slubs, faded a little in patches. */
  cloth: (): ToolRecipe => {
    const deep = hex('#172238'); const mid = hex('#25385a'); const pale = hex('#3d5478')
    return {
      w: 256, h: 256, strength: 2.4,
      at: (u, v) => {
        const n = 64
        const x = u * n; const y = v * n
        const over = (Math.floor(x) + Math.floor(y)) % 2 === 0
        const fx = x % 1; const fy = y % 1
        const dome = Math.sin((over ? fy : fx) * Math.PI) * (0.7 + 0.3 * Math.sin((over ? fx : fy) * Math.PI))
        const slub = pfbm2(u * (over ? 8 : 64), v * (over ? 64 : 8), over ? 8 : 64, over ? 64 : 8, 2, 3)
        const fade = pfbm2(u * 3, v * 3, 3, 3, 3, 14)
        let c = mix(deep, mid, slub * 0.7 + fade * 0.4)
        c = mix(c, pale, smooth(0.6, 0.9, slub) * 0.35)
        c = mix(hex('#0d1528'), c, 0.45 + 0.55 * dome)
        return { c, h: dome, r: 0.95, m: 0 }
      }
    }
  },
  /** Pale magnolia wood for handles, the grain running along the handle. */
  wood: (): ToolRecipe => {
    const a = hex('#c8a26a'); const b = hex('#b48c56'); const d = hex('#8a6336')
    return {
      w: 128, h: 256, strength: 1.4,
      at: (u, v) => {
        const warp = pfbm2(u * 2, v * 2, 2, 2, 3, 31)
        const g = 0.5 + 0.5 * Math.sin((u * 9 + warp * 1.6) * Math.PI * 2)
        const pore = pfbm2(u * 64, v * 6, 64, 6, 2, 33)
        const hand = pfbm2(u * 2, v * 3, 2, 3, 3, 35)
        let c = mix(a, b, Math.pow(g, 1.8) * 0.45 + pore * 0.4)
        c = mix(c, d, smooth(0.55, 0.9, hand) * 0.4)
        return { c, h: g * 0.4 + pore * 0.6, r: 0.5 + pore * 0.2 - smooth(0.55, 0.9, hand) * 0.12, m: 0 }
      }
    }
  }
}

export type ToolMap = keyof typeof RECIPES

/** The tools' colour, normal and roughness-metalness maps as canvases; roughness and metalness in the green and blue of one. */
export function toolMapPictures (kind: ToolMap): { map: HTMLCanvasElement, normal: HTMLCanvasElement, orm: HTMLCanvasElement } {
  const { w: W, h: H, strength, at: fn } = RECIPES[kind]()
  const col = canvas(W, H); const orm = canvas(W, H)
  const ci = col.ctx.createImageData(W, H); const oi = orm.ctx.createImageData(W, H)
  const height = new Float32Array(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = fn(x / W, y / H)
      const i = (y * W + x) * 4
      ci.data[i] = o.c[0]; ci.data[i + 1] = o.c[1]; ci.data[i + 2] = o.c[2]; ci.data[i + 3] = 255
      oi.data[i] = 255; oi.data[i + 1] = clamp(o.r) * 255; oi.data[i + 2] = clamp(o.m) * 255; oi.data[i + 3] = 255
      height[y * W + x] = o.h
    }
  }
  col.ctx.putImageData(ci, 0, 0); orm.ctx.putImageData(oi, 0, 0)
  return { map: col.c, normal: normalFromHeight(height, W, H, strength), orm: orm.c }
}

/** A map's size, and its mean colour and roughness-metalness from a coarse grid of its own pixels: what is shown until it is painted. */
export function toolMapMean (kind: ToolMap, n = 12) {
  const R = RECIPES[kind]()
  const c = [0, 0, 0]; const o = [0, 0]
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const p = R.at((x + 0.5) / n, (y + 0.5) / n)
      c[0]! += p.c[0]; c[1]! += p.c[1]; c[2]! += p.c[2]; o[0]! += clamp(p.r); o[1]! += clamp(p.m)
    }
  }
  const k = 1 / (n * n)
  const rgb = (a: number, b: number, d: number) => `rgb(${Math.round(a)},${Math.round(b)},${Math.round(d)})`
  return { w: R.w, h: R.h, map: rgb(c[0]! * k, c[1]! * k, c[2]! * k), orm: rgb(255, o[0]! * k * 255, o[1]! * k * 255) }
}
