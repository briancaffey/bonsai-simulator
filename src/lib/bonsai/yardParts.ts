// The yard's pieces as geometry, in the scene's coordinates: each thing is
// laid where it stands and coloured by where it is (rust low on a post, dirt
// at a tarp's hem), then the pieces of one material are joined into one draw
// that still says, triangle by triangle, which thing was hit (ask.ts runs).
//
// Scale as everywhere: a unit is 40 cm.

import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, Vector3, Quaternion, Matrix4 } from 'three'
import { merge, surface, tube } from './roomParts'
import type { RGB } from './textures'
import type { InfoRange } from './ask'

/** A colour for a point of a piece, in the scene's coordinates. */
export type Paint = RGB | ((p: Vector3, n: Vector3) => RGB)

/**
 * Pieces of one material, kept by the thing each belongs to, joined at the
 * end into one indexed geometry with its runs (ask.ts `infoRanges`).
 */
export class Bag {
  private by = new Map<string, BufferGeometry[]>()
  /** Put a piece in: moved by `m` if given, then coloured. */
  add (info: string, geo: BufferGeometry, paint: Paint = [1, 1, 1], m?: Matrix4): this {
    let g = geo.index ? geo.toNonIndexed() : geo
    if (g !== geo) { geo.dispose() }
    if (m) { g.applyMatrix4(m) }
    if (!g.hasAttribute('normal')) { g.computeVertexNormals() }
    if (!g.hasAttribute('uv')) { g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2)) }
    g = paintGeo(g, paint)
    const list = this.by.get(info) ?? []
    list.push(g)
    this.by.set(info, list)
    return this
  }

  get empty () { return this.by.size === 0 }

  /** One geometry for everything put in, indexed, with the run each thing occupies. */
  build (): BufferGeometry {
    const ranges: InfoRange[] = []
    const all: Array<{ geo: BufferGeometry }> = []
    let start = 0
    for (const [info, list] of this.by) {
      const g = merge(list.map(geo => ({ geo })))
      const n = g.getAttribute('position').count
      ranges.push({ start, count: n, info })
      start += n
      all.push({ geo: g })
    }
    this.by.clear()
    const out = all.length === 1 ? (all[0] as { geo: BufferGeometry }).geo : merge(all)
    const n = out.getAttribute('position').count
    const idx = new Uint32Array(n)
    for (let i = 0; i < n; i++) { idx[i] = i }
    out.setIndex(Array.from(idx))
    out.userData.infoRanges = ranges
    out.computeBoundingSphere()
    return out
  }
}

/** Colour every vertex of a geometry (already where it stands). */
export function paintGeo (g: BufferGeometry, paint: Paint): BufferGeometry {
  const pos = g.getAttribute('position'); const nor = g.getAttribute('normal')
  const col = new Float32Array(pos.count * 3)
  const p = new Vector3(); const n = new Vector3()
  for (let i = 0; i < pos.count; i++) {
    const c = typeof paint === 'function' ? paint(p.fromBufferAttribute(pos, i), n.fromBufferAttribute(nor, i)) : paint
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]
  }
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  return g
}

/** A straight pipe from a to b, radius r, with `radial` sides. */
export function pipe (a: Vector3, b: Vector3, r: number, radial = 8): BufferGeometry {
  return tube([a, b], () => r, radial)
}

/** A short cylinder (a cap, a bolt, a nut) centred at c along the direction d. */
export function stub (c: Vector3, d: Vector3, r: number, len: number, radial = 8, r2 = r): BufferGeometry {
  const g = new CylinderGeometry(r2, r, len, radial, 1, false)
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize())
  g.applyMatrix4(new Matrix4().compose(c, q, new Vector3(1, 1, 1)))
  return g
}

/** A grid of points (rows along i, columns along j) as a surface, its uv in world units across (u) and along (v) if asked. */
export function sheet (rows: Vector3[][], uv?: (i: number, j: number, p: Vector3) => [number, number]): BufferGeometry {
  return surface(rows, uv ? { uv } : {})
}

/** The same surface again, facing the other way (for a thing seen from both sides that must shade right on each). */
export function backOf (g: BufferGeometry, lift = 0): BufferGeometry {
  const b = g.clone()
  const nor = b.getAttribute('normal'); const pos = b.getAttribute('position')
  for (let i = 0; i < nor.count; i++) {
    nor.setXYZ(i, -nor.getX(i), -nor.getY(i), -nor.getZ(i))
    pos.setXYZ(i, pos.getX(i) - nor.getX(i) * lift, pos.getY(i) - nor.getY(i) * lift, pos.getZ(i) - nor.getZ(i) * lift)
  }
  const idx = b.index
  if (idx) {
    const a = idx.array as ArrayLike<number>
    const out: number[] = []
    for (let i = 0; i < a.length; i += 3) { out.push(a[i] as number, a[i + 2] as number, a[i + 1] as number) }
    b.setIndex(out)
  }
  return b
}

export const mixRGB = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
export const scaleRGB = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k]
/** sRGB hex to linear RGB, as vertex colours want it. */
export const lin = (h: string): RGB => {
  const v = parseInt(h.replace('#', ''), 16)
  const f = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
  return [f((v >> 16) & 255), f((v >> 8) & 255), f(v & 255)]
}
