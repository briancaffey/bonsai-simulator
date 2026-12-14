// Nature's variation, part three: solids that a hand has made and the
// weather has had. An eased box (no knife edges), a plank that can cup and
// bow, a post not quite square and not quite straight, a pole or cane with
// taper, crook, knots and nodes. Every geometry carries the `weather`
// attribute (variationWeather.ts) and UVs in scene units (1 uv = 1 unit =
// 40 cm), with the grain along v.
//
// Triangle costs are stated with each builder; `tris(geo)` counts them.

import { BufferAttribute, BufferGeometry, Matrix3, Matrix4, Vector3 } from 'three'
import { hash3 } from './rng'
import { MM, noise1 } from './variation'
import { WEATHER } from './variationWeather'

/** Level of detail: near (a hand's breadth), mid (across the room), far (across the garden). */
export type Lod = 'near' | 'mid' | 'far'

/** Triangles in a geometry. */
export const tris = (geo: BufferGeometry): number => (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3

/** Collects vertices with the four attributes, and triangles wound to face their normals. */
class Builder {
  p: number[] = []; n: number[] = []; uv: number[] = []; w: number[] = []; idx: number[] = []
  vert (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, w0: number, w1: number, w2: number, w3: number): number {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v); this.w.push(w0, w1, w2, w3)
    return this.p.length / 3 - 1
  }
  /** A triangle, turned so it faces the way its vertex normals do; slivers are dropped. */
  tri (a: number, b: number, c: number) {
    const P = this.p; const N = this.n
    const ax = P[a * 3] as number; const ay = P[a * 3 + 1] as number; const az = P[a * 3 + 2] as number
    const ux = (P[b * 3] as number) - ax; const uy = (P[b * 3 + 1] as number) - ay; const uz = (P[b * 3 + 2] as number) - az
    const vx = (P[c * 3] as number) - ax; const vy = (P[c * 3 + 1] as number) - ay; const vz = (P[c * 3 + 2] as number) - az
    const cx = uy * vz - uz * vy; const cy = uz * vx - ux * vz; const cz = ux * vy - uy * vx
    if (cx * cx + cy * cy + cz * cz < 1e-14) { return }
    const nx = (N[a * 3] as number) + (N[b * 3] as number) + (N[c * 3] as number)
    const ny = (N[a * 3 + 1] as number) + (N[b * 3 + 1] as number) + (N[c * 3 + 1] as number)
    const nz = (N[a * 3 + 2] as number) + (N[b * 3 + 2] as number) + (N[c * 3 + 2] as number)
    if (cx * nx + cy * ny + cz * nz >= 0) { this.idx.push(a, b, c) } else { this.idx.push(a, c, b) }
  }
  quad (a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d) }
  build (): BufferGeometry {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.n), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2))
    g.setAttribute(WEATHER, new BufferAttribute(new Float32Array(this.w), 4))
    g.setIndex(this.idx)
    g.computeBoundingSphere()
    return g
  }
}

/**
 * Bend a built geometry by `fn` (which moves a point in place), carrying the
 * normals through the bend properly (by the cofactor of the bend's Jacobian),
 * so a bowed post shades as a bowed post. Once, at build time.
 */
export function deform (geo: BufferGeometry, fn: (p: Vector3) => void, eps = 1e-3): BufferGeometry {
  const pos = geo.getAttribute('position'); const nor = geo.getAttribute('normal')
  const p = new Vector3(); const a = new Vector3(); const b = new Vector3()
  const j0 = new Vector3(); const j1 = new Vector3(); const j2 = new Vector3(); const n = new Vector3(); const t = new Vector3()
  const col = (out: Vector3, k: number, x: number, y: number, z: number) => {
    a.set(x, y, z).setComponent(k, (k === 0 ? x : k === 1 ? y : z) + eps); fn(a)
    b.set(x, y, z).setComponent(k, (k === 0 ? x : k === 1 ? y : z) - eps); fn(b)
    return out.subVectors(a, b)
  }
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); const y = pos.getY(i); const z = pos.getZ(i)
    col(j0, 0, x, y, z); col(j1, 1, x, y, z); col(j2, 2, x, y, z)
    n.fromBufferAttribute(nor, i)
    t.crossVectors(j1, j2).multiplyScalar(n.x)
    t.addScaledVector(a.crossVectors(j2, j0), n.y)
    t.addScaledVector(b.crossVectors(j0, j1), n.z)
    t.normalize()
    p.set(x, y, z); fn(p)
    pos.setXYZ(i, p.x, p.y, p.z); nor.setXYZ(i, t.x, t.y, t.z)
  }
  pos.needsUpdate = true; nor.needsUpdate = true
  geo.computeBoundingSphere()
  return geo
}

// ---------------------------------------------------------------- the eased box

export interface EasedOpts {
  /** Edge radius in units (default 0.012, 5 mm: a plane's chamfer). */
  r?: number
  /** Override the radius of one edge: along axis `a` (0 x, 1 y, 2 z) at the signs of the other two, in axis order. */
  edge?: (a: number, s1: number, s2: number, r: number) => number
  /** Where weather and hands come from (default up): edges facing it are rounder and more worn. */
  exposed?: [number, number, number]
  /** How much rounder the exposed edges are (default 1: up to twice the radius). */
  rounder?: number
  /** How handled and weathered, 0..1 (default 0.5): the wear channel on the edges. */
  wear?: number
  /** Wear on the faces that look at `exposed` too (a tread, a bench top). */
  faceWear?: number
  /** Damp and dirt where nothing else says, and exposure (default 1). */
  damp?: number
  dirt?: number
  exposure?: number
  /** Extra cuts across each axis (local coordinates), for bending. */
  cuts?: [number[]?, number[]?, number[]?]
  lod?: Lod
  /** Faces left off: '+x', '-y' ... (what nobody will see: a board's underside). */
  skip?: string[]
  /** Grain axis; the longest by default. */
  grain?: number
  /** Texture offset, so two pieces do not show the same figure. */
  uv?: [number, number]
  seed?: number
}

const AX: Array<[number, number, number]> = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]

/**
 * A box with eased edges and corners, as a planed timber has: 6 faces, 12
 * edge strips and 8 corner patches. The strips take their normals from the
 * faces either side, so at `mid` a single chamfer shades as a round and
 * catches the light along the arris.
 *
 * Cost: far 12 triangles (a plain box), mid 44, near 108 (each edge two
 * strips and each corner a fan of six). Cuts add 2 triangles per face cell
 * and per edge segment they cross: a board with a cut down the middle and
 * three across costs 96 at mid with its underside left off.
 *
 * Every edge's radius differs a little (a plane takes off what the hand
 * gives it), the edges facing `exposed` are rounder and carry wear in the
 * `weather` attribute. Centred on the origin.
 */
export function easedBox (w: number, h: number, d: number, o: EasedOpts = {}): BufferGeometry {
  const H = [w / 2, h / 2, d / 2]
  const lod = o.lod ?? 'mid'
  const seed = o.seed ?? 0
  const ex = o.exposed ?? [0, 1, 0]
  const exl = Math.hypot(ex[0], ex[1], ex[2]) || 1
  const E = [ex[0] / exl, ex[1] / exl, ex[2] / exl]
  const skip = new Set(o.skip ?? [])
  const faceSkipped = (a: number, s: number) => skip.has((s > 0 ? '+' : '-') + 'xyz'[a])
  const grain = o.grain ?? (w >= h && w >= d ? 0 : h >= d ? 1 : 2)
  const [uo, vo] = o.uv ?? [0, 0]
  const wear0 = o.wear ?? 0.5; const damp = o.damp ?? 0; const dirt = o.dirt ?? 0; const expo = o.exposure ?? 1
  const base = o.r ?? 0.012
  // Radii of the twelve edges: R[a*4 + (s1>0)*2 + (s2>0)].
  const R = new Float64Array(12); const WEAR = new Float64Array(12)
  for (let a = 0; a < 3; a++) {
    const b = a === 0 ? 1 : 0; const c = a === 2 ? 1 : 2
    for (let k = 0; k < 4; k++) {
      const s1 = k & 2 ? 1 : -1; const s2 = k & 1 ? 1 : -1
      const facing = Math.max(0, (s1 * (E[b] as number) + s2 * (E[c] as number)) / Math.SQRT2)
      let r = base * (1 + (o.rounder ?? 1) * facing) * (0.8 + 0.4 * hash3(a, k, 1, seed))
      if (o.edge) { r = o.edge(a, s1, s2, r) }
      r = Math.min(r, 0.45 * Math.min(H[b] as number, H[c] as number) * 2 * 0.9)
      if (lod === 'far' || faceSkipped(b, s1) || faceSkipped(c, s2)) { r = 0 }
      R[a * 4 + k] = r
      WEAR[a * 4 + k] = wear0 * (0.3 + 0.7 * facing) * (0.7 + 0.6 * hash3(a, k, 2, seed))
    }
  }
  /** The radius of the edge between face (n, sn) and face (m, sm). */
  const er = (n: number, sn: number, m: number, sm: number) => {
    const a = 3 - n - m
    const [b, sb, c, sc] = n < m ? [n, sn, m, sm] : [m, sm, n, sn]
    void b; void c
    return R[a * 4 + (sb > 0 ? 2 : 0) + (sc > 0 ? 1 : 0)] as number
  }
  const ewear = (n: number, sn: number, m: number, sm: number) => {
    const a = 3 - n - m
    const sb = n < m ? sn : sm; const sc = n < m ? sm : sn
    return WEAR[a * 4 + (sb > 0 ? 2 : 0) + (sc > 0 ? 1 : 0)] as number
  }
  const maxR = Math.max(...R)
  const cuts = [0, 1, 2].map(a => lod === 'far' ? [] : (o.cuts?.[a] ?? []).filter(x => Math.abs(x) < (H[a] as number) - maxR - 1e-4).sort((x, y) => x - y))
  /** Coordinates along axis `a` across face (n, sn): from one edge's inset to the other's, through the cuts. */
  const span = (a: number, n: number, sn: number) => [-(H[a] as number) + er(n, sn, a, -1), ...(cuts[a] as number[]), (H[a] as number) - er(n, sn, a, 1)]
  const B = new Builder()
  const P = [0, 0, 0]
  // Texture coordinates run on round the section, the same on both sides of
  // each arris (u: across, the sum of the two coordinates square to the
  // grain; v: along the grain), so nothing jumps across an eased edge. On the
  // end grain v is skewed a little so that it changes across the face too
  // (a frame taken from screen derivatives needs both to change).
  const [ga, gb] = [0, 1, 2].filter(a => a !== grain) as [number, number]
  const uvOf = (n: number): [number, number] => {
    const across = (P[ga] as number) + (P[gb] as number)
    if (n !== grain) { return [across + uo, (P[grain] as number) + vo] }
    return [across + uo, (P[grain] as number) + 0.5 * ((P[ga] as number) - (P[gb] as number)) + vo]
  }
  const put = (n: number, nx: number, ny: number, nz: number, wear: number) => {
    const [u, v] = uvOf(n)
    return B.vert(P[0] as number, P[1] as number, P[2] as number, nx, ny, nz, u, v, dirt, damp, wear, expo)
  }

  // Faces.
  for (let n = 0; n < 3; n++) {
    for (const sn of [-1, 1]) {
      if (faceSkipped(n, sn)) { continue }
      const u = n === 0 ? 1 : 0; const v = n === 2 ? 1 : 2
      const U = span(u, n, sn); const V = span(v, n, sn)
      const nrm = AX[n] as [number, number, number]
      const fw = (o.faceWear ?? 0) * Math.max(0, sn * (E[n] as number))
      const first = B.p.length / 3
      for (let j = 0; j < V.length; j++) {
        for (let i = 0; i < U.length; i++) {
          P[n] = sn * (H[n] as number); P[u] = U[i] as number; P[v] = V[j] as number
          put(n, nrm[0] * sn, nrm[1] * sn, nrm[2] * sn, fw)
        }
      }
      for (let j = 0; j < V.length - 1; j++) {
        for (let i = 0; i < U.length - 1; i++) {
          const k = first + j * U.length + i
          B.quad(k, k + 1, k + 1 + U.length, k + U.length)
        }
      }
    }
  }

  // Edges.
  const S = Math.SQRT1_2
  for (let a = 0; a < 3; a++) {
    const b = a === 0 ? 1 : 0; const c = a === 2 ? 1 : 2
    for (const sb of [-1, 1]) {
      for (const sc of [-1, 1]) {
        const r = er(b, sb, c, sc)
        if (r <= 0) { continue }
        const wr = ewear(b, sb, c, sc)
        const LB = span(a, b, sb); const LC = span(a, c, sc)
        const nb = (AX[b] as number[]).map(x => x * sb); const nc = (AX[c] as number[]).map(x => x * sc)
        const rows: number[][] = [[], [], []]
        for (let k = 0; k < LB.length; k++) {
          P[a] = LB[k] as number; P[b] = sb * (H[b] as number); P[c] = sc * ((H[c] as number) - r)
          rows[0]!.push(put(b, nb[0] as number, nb[1] as number, nb[2] as number, wr * (lod === 'near' ? 0.6 : 1)))
          if (lod === 'near') {
            P[a] = ((LB[k] as number) + (LC[k] as number)) / 2
            P[b] = sb * ((H[b] as number) - r + r * S); P[c] = sc * ((H[c] as number) - r + r * S)
            rows[1]!.push(put(b, ((nb[0] as number) + (nc[0] as number)) * S, ((nb[1] as number) + (nc[1] as number)) * S, ((nb[2] as number) + (nc[2] as number)) * S, wr))
          }
          P[a] = LC[k] as number; P[c] = sc * (H[c] as number); P[b] = sb * ((H[b] as number) - r)
          rows[2]!.push(put(c, nc[0] as number, nc[1] as number, nc[2] as number, wr * (lod === 'near' ? 0.6 : 1)))
        }
        const strips = lod === 'near' ? [[0, 1], [1, 2]] : [[0, 2]]
        for (const [s0, s1] of strips) {
          const r0 = rows[s0 as number] as number[]; const r1 = rows[s1 as number] as number[]
          for (let k = 0; k < r0.length - 1; k++) { B.quad(r0[k] as number, r0[k + 1] as number, r1[k + 1] as number, r1[k] as number) }
        }
      }
    }
  }

  // Corners.
  for (let k = 0; k < 8; k++) {
    const s = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1]
    if ([0, 1, 2].some(a => faceSkipped(a, s[a] as number))) { continue }
    const rxy = er(0, s[0] as number, 1, s[1] as number); const rxz = er(0, s[0] as number, 2, s[2] as number); const ryz = er(1, s[1] as number, 2, s[2] as number)
    if (rxy + rxz + ryz <= 0) { continue }
    const wr = Math.max(ewear(0, s[0] as number, 1, s[1] as number), ewear(0, s[0] as number, 2, s[2] as number), ewear(1, s[1] as number, 2, s[2] as number)) * 1.15
    const corner = (n: number) => {
      for (let a = 0; a < 3; a++) { P[a] = a === n ? (s[a] as number) * (H[a] as number) : (s[a] as number) * ((H[a] as number) - er(n, s[n] as number, a, s[a] as number)) }
      const nrm = AX[n] as number[]
      return put(n, (nrm[0] as number) * (s[n] as number), (nrm[1] as number) * (s[n] as number), (nrm[2] as number) * (s[n] as number), wr)
    }
    const cx = corner(0); const cy = corner(1); const cz = corner(2)
    if (lod !== 'near') { B.tri(cx, cy, cz); continue }
    // Near: the three edge midpoints at this end, and a point on the sphere between them.
    const mid = (m: number, q: number, r: number) => {
      const a = 3 - m - q
      P[a] = (s[a] as number) * ((H[a] as number) - (er(m, s[m] as number, a, s[a] as number) + er(q, s[q] as number, a, s[a] as number)) / 2)
      P[m] = (s[m] as number) * ((H[m] as number) - r + r * S); P[q] = (s[q] as number) * ((H[q] as number) - r + r * S)
      const nn = [0, 0, 0]; nn[m] = (s[m] as number) * S; nn[q] = (s[q] as number) * S
      return put(m, nn[0] as number, nn[1] as number, nn[2] as number, wr)
    }
    const mxy = mid(0, 1, rxy); const myz = mid(1, 2, ryz); const mxz = mid(0, 2, rxz)
    const ra = (rxy + rxz + ryz) / 3; const q = 1 / Math.sqrt(3)
    for (let a = 0; a < 3; a++) { P[a] = (s[a] as number) * ((H[a] as number) - ra + ra * q) }
    const ctr = put(0, (s[0] as number) * q, (s[1] as number) * q, (s[2] as number) * q, wr)
    const ring = [cx, mxy, cy, myz, cz, mxz]
    for (let i = 0; i < 6; i++) { B.tri(ctr, ring[i] as number, ring[(i + 1) % 6] as number) }
  }
  return B.build()
}

// ---------------------------------------------------------------- planks, posts

export interface PlankOpts extends EasedOpts {
  /** Cup across the width (units; + lifts the edges) and bow along the length (+ sags). Baked in. */
  cup?: number
  bow?: number
  /** Twist end to end, radians. */
  twist?: number
}

/**
 * A plank, its length along z, width along x, thickness along y: the top
 * edges eased more than the bottom ones (hands and feet), cut down the
 * middle and three times across so it can cup, bow and twist (baked here,
 * or per instance by the weather chunk's 'board' shape, which needs those
 * cuts). Underside left off unless asked. Cost with the default cuts: far 10,
 * mid 52, near 96; with one cut each way the same.
 */
export function plank (len: number, w: number, t: number, o: PlankOpts = {}): BufferGeometry {
  const geo = easedBox(w, t, len, {
    r: 0.008, rounder: 1.2, skip: ['-y'], grain: 2,
    cuts: [[0], [], [-len / 4, 0, len / 4]],
    ...o
  })
  const cup = o.cup ?? 0; const bw = o.bow ?? 0; const tw = o.twist ?? 0
  if (cup || bw || tw) {
    deform(geo, p => {
      const cx = p.x / (w / 2); const cz = p.z / (len / 2)
      p.y += cup * cx * cx - bw * (1 - cz * cz)
      const a = tw * cz * 0.5; const c = Math.cos(a); const s = Math.sin(a)
      const x = p.x * c - p.y * s; p.y = p.x * s + p.y * c; p.x = x
    })
  }
  return geo
}

export interface PostOpts extends EasedOpts {
  /** Bow at mid-height in units (default 1.5 mm per metre, seeded in direction). */
  bow?: number
  /** Taper: how much narrower at the top, as a fraction (default 0.01). */
  taper?: number
  /** Out of square: shear of the section, radians (default 0.006). */
  rhomb?: number
  /** Twist end to end, radians (default 0.012). */
  twist?: number
  /** Rings up the height (default 4 at mid, 6 near). */
  rings?: number
}

/**
 * A post, standing on y = 0, `h` tall: not quite square (the section a
 * little out of true), not quite straight (a slow bow and a twist, as a
 * sawn log releases its stresses), a little narrower at the top, corners
 * worn round at hand height and the foot damp. Lean is placement's work
 * (variation.ts `lean`). Cost with the default rings: far 12, mid 92, near 228.
 */
export function post (h: number, w: number, d: number, seed: number, o: PostOpts = {}): BufferGeometry {
  const lod = o.lod ?? 'mid'
  const rings = o.rings ?? (lod === 'near' ? 6 : 4)
  const cuts: number[] = []
  for (let i = 1; i < rings; i++) { cuts.push(-h / 2 + h * i / rings) }
  const geo = easedBox(w, h, d, { r: 0.015, rounder: 0.3, exposed: [-1, 0, 0], grain: 1, seed, wear: 0.45, cuts: [[], cuts, []], ...o })
  // Worn round at the height hands go (0.9 to 1.3 m), damp at the foot.
  const wa = geo.getAttribute(WEATHER) as BufferAttribute
  const pa = geo.getAttribute('position')
  for (let i = 0; i < pa.count; i++) {
    const y = pa.getY(i) + h / 2
    const hand = Math.exp(-Math.pow((y - 1.1 * 2.5) / 0.6, 2))
    wa.setZ(i, Math.min(1, wa.getZ(i) * (1 + 1.2 * hand)))
    wa.setY(i, Math.max(wa.getY(i), 0.6 * Math.max(0, 1 - y / 0.5)))
  }
  const bw = o.bow ?? 0.0015 * h; const tp = o.taper ?? 0.01; const rh = o.rhomb ?? 0.006; const tw = o.twist ?? 0.012
  const ang = hash3(seed, 3, 0, 9) * Math.PI * 2
  const dx = Math.cos(ang); const dz = Math.sin(ang)
  deform(geo, p => {
    const t = p.y / h + 0.5
    const k = 1 - tp * t
    p.x *= k; p.z *= k
    p.x += p.z * Math.tan(rh)
    const a = tw * (t - 0.5); const c = Math.cos(a); const s = Math.sin(a)
    const x = p.x * c - p.z * s; p.z = p.x * s + p.z * c; p.x = x
    const b = bw * 4 * t * (1 - t) + bw * 0.3 * noise1(t * 3, seed)
    p.x += dx * b; p.z += dz * b
    p.y += h / 2
  })
  return geo
}

// ---------------------------------------------------------------- poles, logs, canes

export interface PoleOpts {
  /** Radius at the foot and the top. */
  r0: number
  r1?: number
  /** Sides round (default 8 mid, 12 near, 5 far) and rings along (default by length). */
  radial?: number
  rings?: number
  lod?: Lod
  /** Sideways crook as a fraction of the length (default 0.004). */
  crook?: number
  /** Out of round, fraction (default 0.04). */
  oval?: number
  /** Knots: bumps of this many radii (0.15), this many of them. */
  knots?: number
  knotSize?: number
  /** Bamboo nodes: positions along (0..1); each a ridge 6 % proud. */
  nodes?: number[]
  /** Cap the top (bamboo cut above a node) and the foot. */
  caps?: boolean
  /** Built centred along z (for instancing with the 'board' shape) rather than standing on y = 0. */
  alongZ?: boolean
  /** Damp toward the foot and wear (0..1). */
  wear?: number
  seed?: number
}

/**
 * A log, pole or cane of length `len`: tapering, slightly oval, with a
 * crook that wanders, knots' bumps, and for bamboo a ridge at each node.
 * UVs in units: u round the circumference, v along. Weather: damp at the
 * foot, wear on the bumps. Cost: 2 · radial · segments plus caps (radial − 2
 * each); each node adds three rings (none at far): a 1.1 m cane with 6
 * sides, four rings and three nodes is 144 at mid or near, 48 at far.
 */
export function pole (len: number, o: PoleOpts): BufferGeometry {
  const lod = o.lod ?? 'mid'
  const seed = o.seed ?? 0
  const n = o.radial ?? (lod === 'near' ? 12 : lod === 'far' ? 5 : 8)
  const r0 = o.r0; const r1 = o.r1 ?? o.r0 * 0.85
  const nodes = (o.nodes ?? []).slice().sort((a, b) => a - b)
  // Rings: evenly by length, plus one at each node (and either side of it near).
  const ts = new Set<number>()
  const base = o.rings ?? Math.max(1, Math.round(len / (lod === 'near' ? 0.25 : lod === 'far' ? 2 : 0.6)))
  for (let i = 0; i <= base; i++) { ts.add(i / base) }
  const nodeW = Math.min(0.02, 0.012 * 2.5 / len)
  // A node is a ring proud of the culm, so it needs a ring either side of it, or it spreads into a spindle.
  for (const t of nodes) {
    ts.add(t)
    if (lod !== 'far') { ts.add(Math.max(0, t - nodeW)); ts.add(Math.min(1, t + nodeW)) }
  }
  const T = [...ts].sort((a, b) => a - b)
  const knots: Array<[number, number, number]> = []
  for (let k = 0; k < (o.knots ?? 0); k++) { knots.push([0.1 + 0.8 * hash3(k, 1, 0, seed), hash3(k, 2, 0, seed) * Math.PI * 2, (o.knotSize ?? 0.15) * (0.6 + 0.8 * hash3(k, 3, 0, seed))]) }
  const crook = (o.crook ?? 0.004) * len
  const oval = o.oval ?? 0.04
  const ovA = hash3(seed, 5, 0) * Math.PI
  const wear = o.wear ?? 0.3
  const B = new Builder()
  const radius = (t: number, a: number) => {
    let r = r0 + (r1 - r0) * t
    r *= 1 + oval * Math.cos(2 * (a - ovA))
    for (const tn of nodes) { r *= 1 + 0.06 * Math.max(0, 1 - Math.abs(t - tn) / (nodeW * 1.5)) }
    let bump = 0
    for (const [tk, ak, sk] of knots) {
      const da = Math.atan2(Math.sin(a - ak), Math.cos(a - ak))
      bump += sk * Math.exp(-(da * da) / 0.25 - Math.pow((t - tk) * len / (r0 * 1.2), 2))
    }
    return { r: r * (1 + bump), bump }
  }
  const centre = (t: number): [number, number] => [crook * noise1(t * 2.2, seed), crook * noise1(t * 2.2 + 7, seed + 1)]
  const rows: number[][] = []
  const pt = new Vector3(); const prev = new Vector3(); const next = new Vector3()
  for (const t of T) {
    const row: number[] = []
    const [cx, cz] = centre(t)
    // The slope of the radius and centre, for the normal.
    const dt = 0.01
    for (let j = 0; j <= n; j++) {
      const a = (j / n) * Math.PI * 2
      const { r, bump } = radius(t, a)
      const ca = Math.cos(a); const sa = Math.sin(a)
      pt.set(cx + ca * r, t * len, cz + sa * r)
      // Normal: across the surface, tilted by how fast the radius changes along it.
      const rp = radius(Math.min(1, t + dt), a).r; const rm = radius(Math.max(0, t - dt), a).r
      const [px, pz] = centre(Math.min(1, t + dt)); const [mx, mz] = centre(Math.max(0, t - dt))
      prev.set(mx + ca * rm, Math.max(0, t - dt) * len, mz + sa * rm); next.set(px + ca * rp, Math.min(1, t + dt) * len, pz + sa * rp)
      const along = next.sub(prev).normalize()
      const nr = new Vector3(ca, 0, sa)
      nr.addScaledVector(along, -nr.dot(along)).normalize()
      const damp = Math.max(0, 1 - t * len / 0.6) * 0.6
      row.push(B.vert(pt.x, pt.y, pt.z, nr.x, nr.y, nr.z, a / (Math.PI * 2) * Math.PI * 2 * r0, t * len, 0, damp, Math.min(1, wear * (0.4 + bump * 4)), 1))
    }
    rows.push(row)
  }
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i] as number[]; const b = rows[i + 1] as number[]
    for (let j = 0; j < n; j++) { B.quad(a[j] as number, a[j + 1] as number, b[j + 1] as number, b[j] as number) }
  }
  if (o.caps) {
    for (const [ri, ny] of [[0, -1], [rows.length - 1, 1]] as Array<[number, number]>) {
      const row = rows[ri] as number[]
      const first = B.p.length / 3
      for (let j = 0; j < n; j++) {
        const k = row[j] as number
        B.vert(B.p[k * 3] as number, B.p[k * 3 + 1] as number, B.p[k * 3 + 2] as number, 0, ny, 0, (B.p[k * 3] as number), (B.p[k * 3 + 2] as number), 0, ny < 0 ? 0.6 : 0, 0.3, 1)
      }
      for (let j = 1; j < n - 1; j++) { B.tri(first, first + j, first + j + 1) }
    }
  }
  const geo = B.build()
  if (o.alongZ) {
    geo.translate(0, -len / 2, 0)
    geo.rotateX(Math.PI / 2)
  }
  return geo
}

// ---------------------------------------------------------------- cords

/**
 * A cord, rope or wire along `pts` (open, or `closed` as a loop): rings of
 * `sides` round it, turned a little each ring so the lay of the rope shows in
 * the shading. Weather: exposure 1, a little dirt. Cost: 2 · sides · segments.
 */
export function cord (pts: Vector3[], r: number, sides = 5, closed = false): BufferGeometry {
  const B = new Builder()
  const t = new Vector3(); const a = new Vector3(); const b = new Vector3(); const ref = new Vector3()
  const n = pts.length
  const at = (i: number) => pts[closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i))] as Vector3
  const rings: number[][] = []
  for (let i = 0; i < n + (closed ? 1 : 0); i++) {
    const p = at(i)
    t.subVectors(at(i + 1), at(i - 1)).normalize()
    ref.set(0, 1, 0); if (Math.abs(t.y) > 0.9) { ref.set(1, 0, 0) }
    a.crossVectors(t, ref).normalize(); b.crossVectors(a, t).normalize()
    const row: number[] = []
    for (let j = 0; j <= sides; j++) {
      const ang = j / sides * Math.PI * 2 + i * 0.6
      const ca = Math.cos(ang); const sa = Math.sin(ang)
      const nx = ca * a.x + sa * b.x; const ny = ca * a.y + sa * b.y; const nz = ca * a.z + sa * b.z
      row.push(B.vert(p.x + nx * r, p.y + ny * r, p.z + nz * r, nx, ny, nz, j / sides, i * 0.1, 0.1, 0, 0, 1))
    }
    rings.push(row)
  }
  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i] as number[]; const r1 = rings[i + 1] as number[]
    for (let j = 0; j < sides; j++) { B.quad(r0[j] as number, r0[j + 1] as number, r1[j + 1] as number, r1[j] as number) }
  }
  return B.build()
}

/**
 * The tie where an upright cane crosses a rail: black palm rope lashed in an
 * X, two loops round both. The cane runs along y, the rail along x, the
 * crossing at the origin with the cane at +z (`gap` apart, centre to centre).
 * Cost: far 12 (a box), otherwise 2 · 2 · sides · 8 = 96 at the default three sides.
 */
export function lashing (caneR: number, railR: number, gap: number, lod: Lod = 'mid', sides = 3): BufferGeometry {
  if (lod === 'far') { return easedBox(caneR * 2.4, caneR * 2.4, gap + caneR + railR, { lod: 'far', wear: 0 }) }
  const loops: Piece[] = []
  for (const s of [1, -1]) {
    const d = new Vector3(1, s, 0).normalize()
    const pts: Vector3[] = []
    // Round behind the rail and in front of the cane, hugging both at the sides.
    const A = Math.max(caneR, railR) * 1.2; const zc = gap / 2 + (caneR - railR) / 2; const Bz = gap / 2 + (caneR + railR) / 2 + 2.5 * MM
    for (let i = 0; i < 8; i++) {
      const u = i / 8 * Math.PI * 2
      pts.push(d.clone().multiplyScalar(Math.cos(u) * A).add(new Vector3(0, 0, zc + Math.sin(u) * Bz)))
    }
    loops.push({ geo: cord(pts, 2.2 * MM, sides, true) })
  }
  return mergePieces(loops)
}

// ---------------------------------------------------------------- merging

/** A piece to merge: its matrix, and a colour (multiplied with the material's) if it differs from the rest. */
export interface Piece { geo: BufferGeometry, m?: Matrix4, tint?: [number, number, number], vary?: [number, number, number, number] }

/**
 * Join pieces into one geometry (one draw call), keeping position, normal,
 * uv and weather (a piece without weather gets 0, 0, 0, 1). If any piece
 * has a `tint`, a colour attribute is written (white for the rest): give
 * the material vertexColors. If any piece has a `surfVar` attribute or a
 * `vary` (0..1 each, as the shelf's `variation: 'attribute'` reads them),
 * `surfVar` is written, and a piece with neither gets its own from a hash
 * of where it stands, so merged pieces still differ from each other as
 * separate ones would. Indexed. The pieces are disposed.
 */
export function mergePieces (pieces: Piece[]): BufferGeometry {
  let nv = 0; let ni = 0
  const tinted = pieces.some(q => q.tint)
  for (const { geo } of pieces) {
    nv += geo.getAttribute('position').count
    ni += geo.index ? geo.index.count : geo.getAttribute('position').count
  }
  const pos = new Float32Array(nv * 3); const nor = new Float32Array(nv * 3); const uv = new Float32Array(nv * 2); const w = new Float32Array(nv * 4)
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni)
  const col = tinted ? new Float32Array(nv * 3).fill(1) : null
  const varied = pieces.some(q => q.vary || q.geo.getAttribute('surfVar'))
  const sv = varied ? new Float32Array(nv * 4) : null
  const v = new Vector3(); const nm = new Matrix3()
  let o = 0; let oi = 0
  for (const { geo, m, tint, vary } of pieces) {
    const p = geo.getAttribute('position'); const n = geo.getAttribute('normal'); const t = geo.getAttribute('uv'); const wa = geo.getAttribute(WEATHER)
    if (col && tint) { for (let i = 0; i < p.count; i++) { col.set(tint, (o + i) * 3) } }
    if (sv) {
      const own = geo.getAttribute('surfVar')
      if (own && !vary) {
        for (let i = 0; i < p.count; i++) { sv.set([own.getX(i), own.getY(i), own.getZ(i), own.getW(i)], (o + i) * 4) }
      } else {
        v.set(0, 0, 0); if (m) { v.applyMatrix4(m) }
        const qx = Math.round(v.x * 50); const qy = Math.round(v.y * 50); const qz = Math.round(v.z * 50)
        const h = vary ?? [hash3(qx, qy, qz, 11), hash3(qx, qy, qz, 12), hash3(qx, qy, qz, 13), hash3(qx, qy, qz, 14)]
        for (let i = 0; i < p.count; i++) { sv.set(h, (o + i) * 4) }
      }
    }
    if (m) { nm.getNormalMatrix(m) }
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); if (m) { v.applyMatrix4(m) }
      pos[(o + i) * 3] = v.x; pos[(o + i) * 3 + 1] = v.y; pos[(o + i) * 3 + 2] = v.z
      v.fromBufferAttribute(n, i); if (m) { v.applyMatrix3(nm).normalize() }
      nor[(o + i) * 3] = v.x; nor[(o + i) * 3 + 1] = v.y; nor[(o + i) * 3 + 2] = v.z
      if (t) { uv[(o + i) * 2] = t.getX(i); uv[(o + i) * 2 + 1] = t.getY(i) }
      if (wa) {
        w[(o + i) * 4] = wa.getX(i); w[(o + i) * 4 + 1] = wa.getY(i); w[(o + i) * 4 + 2] = wa.getZ(i); w[(o + i) * 4 + 3] = wa.getW(i)
      } else { w[(o + i) * 4 + 3] = 1 }
    }
    if (geo.index) {
      for (let i = 0; i < geo.index.count; i++) { idx[oi + i] = geo.index.getX(i) + o }
      oi += geo.index.count
    } else {
      for (let i = 0; i < p.count; i++) { idx[oi + i] = i + o }
      oi += p.count
    }
    o += p.count
    geo.dispose()
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(pos, 3))
  g.setAttribute('normal', new BufferAttribute(nor, 3))
  g.setAttribute('uv', new BufferAttribute(uv, 2))
  g.setAttribute(WEATHER, new BufferAttribute(w, 4))
  if (col) { g.setAttribute('color', new BufferAttribute(col, 3)) }
  if (sv) { g.setAttribute('surfVar', new BufferAttribute(sv, 4)) }
  g.setIndex(new BufferAttribute(idx, 1))
  g.computeBoundingSphere()
  return g
}
