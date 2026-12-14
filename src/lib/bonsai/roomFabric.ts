// The fixed fabric of the rooms: timber, plaster, mats and paper, built as a
// carpenter and a plasterer would, and gathered into one geometry per
// material so a whole room's frame is one draw call.
//
// Every piece is its own: a `surfVar` attribute (surfaces.ts, variation
// 'attribute') gives each its own tone, warmth and piece of the texture, and
// a vertex colour carries what the hands and the years have done to it
// (darker where it is held, dust at the foot of a wall, the shadow where
// plaster meets a post). UVs are in scene units, the grain along v, as the
// shelf of surfaces wants them.
//
// Real sizes (a unit is 40 cm): posts about 10.5 cm square, the lintel
// (鴨居) 4.5 cm deep over the screens at 1.76 m, the head rail (長押) about
// 9 cm tall and proud of the posts, the ceiling (竿縁天井) at 2.4 m of thin
// boards on battens 45 cm apart, the mats (畳) 5.5 cm thick with cloth
// borders 3 cm wide, the plaster (聚楽壁) a centimetre behind the face of
// the timber.

import { BufferAttribute, BufferGeometry, Matrix3, Matrix4, PlaneGeometry, Vector3 } from 'three'
import { unit } from './variation'
import { easedBox, deform, type EasedOpts } from './variationShapes'
import { WEATHER } from './variationWeather'

type RGB = [number, number, number]
/** Colour a vertex by where it is: its world position, its weather (dirt, damp, wear, exposure) and its world normal. */
export type Shade = (p: Vector3, w: [number, number, number, number], n: Vector3) => number | RGB

export interface PieceOpts {
  /** The piece's own tone and warmth, 0..1 (seeded when not given). */
  tone?: number
  warm?: number
  /** A colour multiplied in, as a grey level or rgb. */
  color?: number | RGB
  shade?: Shade
}

interface Piece { geo: BufferGeometry, m?: Matrix4, sv: [number, number, number, number], color: RGB, shade?: Shade }

const _p = new Vector3(); const _n = new Vector3(); const _nm = new Matrix3()
const W4: [number, number, number, number] = [0, 0, 0, 1]

/**
 * An eased box whose texture runs on round its arrises (see below); pieces
 * under 2 cm are left square, the rest eased by at least 4 mm.
 */
export function eased (w: number, h: number, d: number, o: EasedOpts = {}): BufferGeometry {
  const r = o.r ?? 0.015
  if (Math.min(w, h, d) < 0.05) { return easedBox(w, h, d, { ...o, lod: 'far' }) }
  const geo = easedBox(w, h, d, { lod: 'mid', ...o, r: Math.max(r, 0.01) })
  // The helper gives each vertex of an arris the texture coordinates of the
  // face it starts from, so across the arris they jump, and the jump flashes
  // white. Lay them again, continuous round the section: along the grain, v;
  // round it, u.
  const H = [w, h, d]
  const grain = o.grain ?? H.indexOf(Math.max(w, h, d))
  const [b, c] = [0, 1, 2].filter(a => a !== grain) as [number, number]
  const [uo, vo] = o.uv ?? [0, 0]
  const p = geo.getAttribute('position'); const uv = geo.getAttribute('uv'); const nr = geo.getAttribute('normal')
  for (let i = 0; i < p.count; i++) {
    const q = [p.getX(i), p.getY(i), p.getZ(i)]
    // On the end grain v would not change at all, and a face whose texture
    // coordinates do not change in one direction is as bad as a jump: skew it.
    const end = Math.abs([nr.getX(i), nr.getY(i), nr.getZ(i)][grain] as number)
    uv.setXY(i, (q[b] as number) + (q[c] as number) + uo, (q[grain] as number) + 0.5 * end * ((q[b] as number) - (q[c] as number)) + vo)
  }
  return geo
}

/**
 * Pieces gathered for one material, each with its own variation, joined into
 * one indexed geometry with position, normal, uv, color and surfVar. The
 * pieces are disposed when it is built.
 */
export class Fabric {
  private parts: Piece[] = []
  private i = 0
  constructor (readonly seed: number) {}

  get size () { return this.parts.length }

  put (geo: BufferGeometry, m?: Matrix4, o: PieceOpts = {}) {
    const k = this.i++
    const c = o.color ?? 1
    this.parts.push({
      geo,
      m,
      sv: [o.tone ?? unit(this.seed, k, 1), o.warm ?? unit(this.seed, k, 2), unit(this.seed, k, 3), unit(this.seed, k, 4)],
      color: typeof c === 'number' ? [c, c, c] : c,
      shade: o.shade
    })
  }

  /** A planed timber with eased edges, centred at (x, y, z), turned by ry, rx, rz. */
  box (w: number, h: number, d: number, x: number, y: number, z: number, o: EasedOpts & PieceOpts & { ry?: number, rx?: number, rz?: number } = {}) {
    this.put(eased(w, h, d, { seed: this.seed * 31 + this.i, ...o }), at(x, y, z, o.ry, o.rx, o.rz), o)
  }

  build (): BufferGeometry {
    let nv = 0; let ni = 0
    for (const { geo } of this.parts) {
      nv += geo.getAttribute('position').count
      ni += geo.index ? geo.index.count : geo.getAttribute('position').count
    }
    const pos = new Float32Array(nv * 3); const nor = new Float32Array(nv * 3); const uv = new Float32Array(nv * 2)
    const col = new Float32Array(nv * 3); const sv = new Float32Array(nv * 4)
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni)
    let o = 0; let oi = 0
    for (const { geo, m, sv: v4, color, shade } of this.parts) {
      const P = geo.getAttribute('position'); const N = geo.getAttribute('normal'); const T = geo.getAttribute('uv')
      const C = geo.getAttribute('color'); const WA = geo.getAttribute(WEATHER)
      if (m) { _nm.getNormalMatrix(m) }
      for (let i = 0; i < P.count; i++) {
        const j = o + i
        _p.fromBufferAttribute(P, i); if (m) { _p.applyMatrix4(m) }
        _n.fromBufferAttribute(N, i); if (m) { _n.applyMatrix3(_nm).normalize() }
        pos[j * 3] = _p.x; pos[j * 3 + 1] = _p.y; pos[j * 3 + 2] = _p.z
        nor[j * 3] = _n.x; nor[j * 3 + 1] = _n.y; nor[j * 3 + 2] = _n.z
        if (T) { uv[j * 2] = T.getX(i); uv[j * 2 + 1] = T.getY(i) }
        let r = color[0]; let g = color[1]; let b = color[2]
        if (C) { r *= C.getX(i); g *= C.getY(i); b *= C.getZ(i) }
        if (shade) {
          if (WA) { W4[0] = WA.getX(i); W4[1] = WA.getY(i); W4[2] = WA.getZ(i); W4[3] = WA.getW(i) } else { W4[0] = W4[1] = W4[2] = 0; W4[3] = 1 }
          const s = shade(_p, W4, _n)
          if (typeof s === 'number') { r *= s; g *= s; b *= s } else { r *= s[0]; g *= s[1]; b *= s[2] }
        }
        col[j * 3] = r; col[j * 3 + 1] = g; col[j * 3 + 2] = b
        sv.set(v4, j * 4)
      }
      if (geo.index) {
        for (let i = 0; i < geo.index.count; i++) { idx[oi + i] = geo.index.getX(i) + o }
        oi += geo.index.count
      } else {
        for (let i = 0; i < P.count; i++) { idx[oi + i] = i + o }
        oi += P.count
      }
      o += P.count
      geo.dispose()
    }
    this.parts = []
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(pos, 3))
    g.setAttribute('normal', new BufferAttribute(nor, 3))
    g.setAttribute('uv', new BufferAttribute(uv, 2))
    g.setAttribute('color', new BufferAttribute(col, 3))
    g.setAttribute('surfVar', new BufferAttribute(sv, 4))
    g.setIndex(new BufferAttribute(idx, 1))
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}

export const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): Matrix4 => {
  const m = new Matrix4()
  if (rz) { m.premultiply(new Matrix4().makeRotationZ(rz)) }
  if (rx) { m.premultiply(new Matrix4().makeRotationX(rx)) }
  if (ry) { m.premultiply(new Matrix4().makeRotationY(ry)) }
  return m.setPosition(x, y, z)
}

// ---------------------------------------------------------------- shapes

/**
 * A rail with its ends mitred for an inside corner: `len` along x at the
 * back (z = -d/2), the front shorter by its depth at either mitred end.
 * `taper` makes the front lean back toward the top (the head rail, 長押,
 * thick at the foot and thin at the top). `mitre` says which ends: -1, 1 or 0 for both.
 */
export function rail (len: number, h: number, d: number, o: EasedOpts & { taper?: number, mitre?: Array<-1 | 1> } = {}): BufferGeometry {
  const ramp = Math.min(0.2, len / 4)
  const geo = eased(len, h, d, { grain: 0, ...o, cuts: [[-len / 2 + ramp, len / 2 - ramp], [], []] })
  const tp = o.taper ?? 0; const ends = o.mitre ?? [-1, 1]
  deform(geo, p => {
    const t = (p.y + h / 2) / h
    // How far in front of the back face, after the taper.
    const front = (p.z + d / 2) * (1 - tp * t)
    p.z = -d / 2 + front
    for (const s of ends) {
      const e = s * p.x - (len / 2 - ramp)
      if (e > 0) { p.x -= s * front * (e / ramp) }
    }
  })
  return geo
}

/**
 * A flat panel of `w` by `h` facing +z, centred, divided into cells about
 * `cell` across so a vertex colour can follow it; UVs in units from (u0, v0).
 */
export function panel (w: number, h: number, cell = 0.4, u0 = 0, v0 = 0): BufferGeometry {
  const geo = new PlaneGeometry(w, h, Math.max(1, Math.ceil(w / cell)), Math.max(1, Math.ceil(h / cell)))
  const p = geo.getAttribute('position'); const uv = geo.getAttribute('uv')
  for (let i = 0; i < p.count; i++) { uv.setXY(i, p.getX(i) + u0, p.getY(i) + v0) }
  return geo
}

/**
 * A plane facing +z whose vertices fall on the given lines across and up
 * (sorted, from -w/2 to w/2 and -h/2 to h/2): for paper, so the shadow of
 * each lattice bar can be laid exactly along it in the vertex colour.
 */
export function linedPanel (xs: number[], ys: number[], u0 = 0, v0 = 0): BufferGeometry {
  const pos: number[] = []; const nor: number[] = []; const uv: number[] = []; const idx: number[] = []
  for (const y of ys) { for (const x of xs) { pos.push(x, y, 0); nor.push(0, 0, 1); uv.push(x + u0, y + v0) } }
  const nx = xs.length
  for (let j = 0; j < ys.length - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i
      idx.push(a, a + 1, a + nx + 1, a, a + nx + 1, a + nx)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  g.setIndex(idx)
  return g
}

/** The lines of a lattice of bars `bar` wide at `at` (centres) across `span`, with a soft edge `soft` either side. */
export function barLines (span: number, at: number[], bar: number, soft: number): number[] {
  const s = new Set<number>([-span / 2, span / 2])
  for (const c of at) { for (const d of [-bar / 2 - soft, -bar / 2, bar / 2, bar / 2 + soft]) { s.add(Math.round((c + d) * 1e5) / 1e5) } }
  return [...s].filter(x => x >= -span / 2 && x <= span / 2).sort((a, b) => a - b)
}

/** A box of plaster (both faces seen), UVs in units on every face. */
export function plasterBox (w: number, h: number, d: number): BufferGeometry {
  const geo = easedBox(w, h, d, { lod: 'far', grain: 1 })
  return geo
}

/**
 * One tatami, `len` along z and `wid` along x, its top at y = 0: the woven
 * face (u across the mat, v along it, so the rush runs across as it does in
 * life), and its folded ends. The cloth borders are `heri`: on the long
 * sides, a band `hw` wide over the top, rounding down the side.
 */
export function tatami (len: number, wid: number, hw: number, thick: number): { mat: BufferGeometry, heri: BufferGeometry } {
  const inner = wid / 2 - hw
  const top = panel(wid - 2 * hw, len, 0.5)
  top.rotateX(-Math.PI / 2)
  const pieces: Array<{ g: BufferGeometry, m: Matrix4 }> = [{ g: top, m: new Matrix4() }]
  // The ends: the rush turned down over the edge.
  for (const s of [-1, 1]) {
    const e = panel(wid - 2 * hw, thick, 1)
    pieces.push({ g: e, m: at(0, -thick / 2, s * len / 2, s > 0 ? 0 : Math.PI) })
  }
  const mat = joinPlain(pieces)
  // The borders: a flat band over the top, rounding down the side.
  const rr = 0.008; const k = Math.SQRT1_2
  const prof: Array<[number, number]> = [[inner, 0.0012], [wid / 2 - rr, 0.0012], [wid / 2 - rr * (1 - k), 0.0012 - rr * (1 - k)], [wid / 2, 0.0012 - rr], [wid / 2, -thick]]
  const heri = joinPlain(([1, -1] as const).map(s => ({ g: sweep(prof.map(([x, y]) => [s * x, y] as [number, number]), len, s) })))
  return { mat, heri }
}

/**
 * A profile (x, y) swept along z over `len`, centred: its faces turned
 * to the left of the profile's direction (or the right, with `flip` -1),
 * smooth across its bends. UVs: u along
 * the profile, v along z.
 */
export function sweep (prof: Array<[number, number]>, len: number, flip: 1 | -1 = 1): BufferGeometry {
  const n = prof.length
  const segN = (i: number): [number, number] => {
    const a = prof[i] as [number, number]; const b = prof[i + 1] as [number, number]
    const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1
    return [-dy / l, dx / l]
  }
  const pos: number[] = []; const nor: number[] = []; const uv: number[] = []; const idx: number[] = []
  let u = 0
  for (let i = 0; i < n; i++) {
    const p = prof[i] as [number, number]
    const na = i > 0 ? segN(i - 1) : segN(0); const nb = i < n - 1 ? segN(i) : segN(n - 2)
    let nx = (na[0] + nb[0]) * flip; let ny = (na[1] + nb[1]) * flip
    const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l
    if (i > 0) { const q = prof[i - 1] as [number, number]; u += Math.hypot(p[0] - q[0], p[1] - q[1]) }
    for (const z of [-len / 2, len / 2]) { pos.push(p[0], p[1], z); nor.push(nx, ny, 0); uv.push(u, z) }
  }
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2; const b = a + 1; const c = a + 2; const d = a + 3
    // Wound to face the normal.
    const pa = new Vector3(pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]); const pb = new Vector3(pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]); const pc = new Vector3(pos[c * 3], pos[c * 3 + 1], pos[c * 3 + 2])
    const f = pb.sub(pa).cross(pc.sub(pa))
    const want = new Vector3(nor[a * 3] as number, nor[a * 3 + 1] as number, 0)
    if (f.dot(want) >= 0) { idx.push(a, b, c, b, d, c) } else { idx.push(a, c, b, b, c, d) }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  g.setIndex(idx)
  return g
}


/** Join plain pieces (position, normal, uv) into one indexed geometry. */
export function joinPlain (pieces: Array<{ g: BufferGeometry, m?: Matrix4 }>): BufferGeometry {
  const f = new Fabric(0)
  for (const { g, m } of pieces) { f.put(g, m) }
  const out = f.build()
  out.deleteAttribute('surfVar'); out.deleteAttribute('color')
  return out
}
