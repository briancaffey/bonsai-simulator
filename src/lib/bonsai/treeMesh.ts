// Turns a skeleton into geometry: swept tubes for the wood, flat caps where
// it has been cut, and instanced cards for the foliage.

import { BufferGeometry, BufferAttribute, Float32BufferAttribute, Sphere, Vector3, Matrix4, Color, type InstancedMesh } from 'three'
import { makeRng, rand, clamp, lerp, smooth, fbm3 } from './rng'
import { subtree, type TNode } from './tree'
import type { BarkId, FoliageKind, FoliageLook } from './species'
import { barkRelief } from './bark'

export interface Wood {
  geometry: BufferGeometry
  caps: BufferGeometry
  /** For each bark vertex, the index of the node it belongs to. */
  vertNode: Int32Array
  nodes: TNode[]
}

export interface WoodOptions {
  origin: Vector3
  seed: number
  /** Flare the base into surface roots. Only the planted tree has them. */
  flare: boolean
  /** Carve this bark's relief into the thick wood. Without it the wood is smooth. */
  bark?: BarkId
}

const UP = new Vector3(0, 1, 0)
const TILE = 0.11

/** Sides of a ring of bark: more on thick wood, which is seen close and carries relief. */
const sides = (r: number) => r > 0.05 ? 36 : r > 0.034 ? 28 : r > 0.022 ? 20 : r > 0.013 ? 13 : r > 0.0075 ? 9 : r > 0.0045 ? 7 : 5

/** How deep each bark is carved, as a share of the limb's radius. */
const DEPTH: Record<BarkId, number> = { pine: 0.2, juniper: 0.16, elm: 0.1, maple: 0.03, sakura: 0.04 }
/** Depth of the relief on wood of radius r: none on twigs. */
const reliefDepth = (bark: BarkId | undefined, r: number) => bark ? r * DEPTH[bark] * smooth(0.014, 0.045, r) : 0
const K0 = new Vector3(); const K1 = new Vector3(); const K2 = new Vector3()
/** A point on the centripetal Catmull-Rom curve between p1 (t = 0) and p2 (t = 1). */
function catmull (p0: Vector3, p1: Vector3, p2: Vector3, p3: Vector3, t: number, out: Vector3): Vector3 {
  const t1 = Math.max(1e-5, Math.sqrt(p0.distanceTo(p1)))
  const t2 = t1 + Math.max(1e-5, Math.sqrt(p1.distanceTo(p2)))
  const t3 = t2 + Math.max(1e-5, Math.sqrt(p2.distanceTo(p3)))
  const x = lerp(t1, t2, t)
  const a1 = K0.copy(p0).multiplyScalar((t1 - x) / t1).addScaledVector(p1, x / t1)
  const a2 = K1.copy(p1).multiplyScalar((t2 - x) / (t2 - t1)).addScaledVector(p2, (x - t1) / (t2 - t1))
  const a3 = K2.copy(p2).multiplyScalar((t3 - x) / (t3 - t2)).addScaledVector(p3, (x - t2) / (t3 - t2))
  a1.multiplyScalar((t2 - x) / t2).addScaledVector(a2, x / t2)
  a2.multiplyScalar((t3 - x) / (t3 - t1)).addScaledVector(a3, (x - t1) / (t3 - t1))
  return out.copy(a1).multiplyScalar((t2 - x) / (t2 - t1)).addScaledVector(a2, (x - t1) / (t2 - t1))
}

/** How a side branch rises out of its parent. */
interface Collar {
  /** Where it leaves the parent's centre line, its direction and length to its first node. */
  at: Vector3
  dir: Vector3
  len: number
  /** Where the branch's centre line comes out through the parent's surface. */
  out: number
  /** The branch's own radius, its flared radius at the parent, and how fast the flare draws in. */
  rb: number
  rf: number
  fall: number
  /** Width of the fillet into the parent, and how far along the parent the fold's shade reaches. */
  blend: number
  reach: number
  /** Within this distance of the branch's centre line the parent's bark is smooth. */
  calm: number
  /**
   * How much of a fillet the joint takes: all of it for a branch leaving a
   * thicker limb at an angle, none for a fork of two near-equal stems
   * running side by side, which are better left as two.
   */
  fillet: number
  /** How far along the branch the fillet reaches. */
  end: number
  /** Cut off at or inside the parent's bark: nothing of it is left standing. */
  flush: boolean
}

/** Branches thinner than this have no collar. */
const THIN = 0.006

function collarOf (from: TNode, first: TNode): Collar | null {
  const next = from.children[0]
  if (from.cut || !next || next === first) { return null }
  const dir = first.pos.clone().sub(from.pos)
  const len = dir.length()
  if (len < 1e-5) { return null }
  dir.multiplyScalar(1 / len)
  const along = next.pos.clone().sub(from.parent ? from.parent.pos : from.pos)
  if (along.lengthSq() < 1e-12) { along.copy(from.dir) }
  along.normalize()
  const sinA = along.cross(dir).length()
  const sin = Math.max(0.35, sinA)
  const R = from.radius; const rb = first.radius
  // A thin branch simply starts inside its parent, as twigs always have.
  if (rb < THIN) { return null }
  const rf = Math.max(rb, Math.min(rb * 1.35, R * 0.9))
  const fall = rb * 1.2 + R * 0.12; const blend = rb * 0.9 + R * 0.15
  const flush = first.cut && len < R / sin + rb * 0.25
  // A slender branch whose first node sits right at the bark has too few
  // rings to shape a fillet from; it starts inside its parent, as twigs do.
  if (!flush && rb < 0.012 && len < R / sin + fall * 1.5) { return null }
  return {
    at: from.pos, dir, len, out: R / sin, rb, rf, fall, blend,
    reach: R / sin + rf * 3 + rb, calm: rf + blend * 1.3, end: R / sin + fall * 5,
    fillet: smooth(0.12, 0.4, sinA) * smooth(0.97, 0.7, rb / R) * smooth(THIN, THIN * 1.5, rb),
    flush
  }
}

/** A typed array that grows as it is filled, far cheaper to fill than a plain array. */
class Grow<A extends Float32Array | Uint32Array> {
  a: A
  length = 0
  constructor (private make: (n: number) => A, size: number) { this.a = make(size) }
  private room (k: number) {
    if (this.length + k > this.a.length) {
      const b = this.make(Math.max(this.a.length * 2, this.length + k))
      b.set(this.a); this.a = b
    }
  }

  push (x: number) { this.room(1); this.a[this.length++] = x }
  push2 (x: number, y: number) { this.room(2); const a = this.a; const n = this.length; a[n] = x; a[n + 1] = y; this.length = n + 2 }
  push3 (x: number, y: number, z: number) { this.room(3); const a = this.a; const n = this.length; a[n] = x; a[n + 1] = y; a[n + 2] = z; this.length = n + 3 }
  take (): A { return this.a.slice(0, this.length) as A }
}
const f32 = (n: number) => new Float32Array(n)
const u32 = (n: number) => new Uint32Array(n)
/**
 * The buffers a build fills, kept from one build to the next: a tree is
 * rebuilt after every cut, and only what it ends with is copied out.
 */
const BUF = {
  pos: new Grow(f32, 1 << 16), nor: new Grow(f32, 1 << 16), uv: new Grow(f32, 1 << 15), tint: new Grow(f32, 1 << 16),
  idx: new Grow(u32, 1 << 17), vn: new Grow(u32, 1 << 14), mossy: new Grow(f32, 1 << 14), occ: new Grow(f32, 1 << 14),
  join: new Grow(f32, 1 << 16),
  /** How much each vertex of the tube being built takes its parent's normal. */
  tw: new Grow(f32, 1 << 12)
}

/** Cosines and sines round a ring of m sides, shared by every ring with that many. */
const TRIG = new Map<number, Float64Array>()
function trig (m: number): Float64Array {
  let t = TRIG.get(m)
  if (!t) {
    t = new Float64Array((m + 1) * 2)
    for (let j = 0; j <= m; j++) { t[j * 2] = Math.cos(j / m * Math.PI * 2); t[j * 2 + 1] = Math.sin(j / m * Math.PI * 2) }
    TRIG.set(m, t)
  }
  return t
}

export function buildWood (root: TNode, opts: WoodOptions): Wood {
  const nodes = subtree(root)
  nodes.forEach((n, i) => { n.index = i })

  const { pos, nor, uv, tint, idx, vn, mossy, occ, join, tw } = BUF
  for (const g of Object.values(BUF)) { g.length = 0 }
  const cpos: number[] = []; const cnor: number[] = []; const cidx: number[] = []

  const rs = makeRng(opts.seed)
  const lobes = 4 + Math.floor(rs() * 3)
  const ph1 = rs() * 6.28; const ph2 = rs() * 6.28
  const o = opts.origin
  const bark = opts.bark

  const T = new Vector3(); const N = new Vector3(); const B = new Vector3(); const d = new Vector3(); const w = new Vector3()
  const q = new Vector3(); const A = new Vector3(); const np = new Vector3(); const e = new Vector3(); const f = new Vector3()

  /** How far the base spreads into root buttresses (nebari) at height y, in direction dir. */
  const nebari = (y: number, dir: Vector3) => {
    // Well above the soil the flare has died away.
    if (y > 0.3) { return 1 }
    const az = Math.atan2(dir.z, dir.x)
    const lobe = Math.pow(0.5 + 0.5 * Math.cos(lobes * az + ph1), 1.5) + 0.4 * (0.5 + 0.5 * Math.cos((lobes + 3) * az + ph2))
    return 1 + 0.5 * Math.exp(-Math.max(y, -0.03) / 0.04) * (0.35 + 0.65 * lobe)
  }

  const collars = new Map<TNode, Collar | null>()
  const collar = (from: TNode, first: TNode) => {
    let c = collars.get(first)
    if (c === undefined) { c = collarOf(from, first); collars.set(first, c) }
    return c
  }

  type Pt = { p: Vector3, r: number, n: TNode, collar: boolean }
  const starts: Array<{ from: TNode | null, first: TNode, rootParent: boolean }> = [{ from: null, first: root, rootParent: false }]

  // The rings of the tube being built: where each starts, its sides, how far along it is, and whether it is lit from its own shape.
  const ringAt: number[] = []; const ringM: number[] = []; const ringV: number[] = []; const ringLit: number[] = []; const ringStr: number[] = []; const ringNear: number[] = []
  const near: Collar[] = []
  /**
   * The rings of every tube built so far (centre, frame and distance along),
   * and the ring at each node, so that a collar can take on the bark of the
   * limb it grows out of.
   */
  interface Tube {
    c: number[], r: number[], f: number[], v: number[], uRep: number
    /**
     * The gnarl of each ring, a slow swelling and hollowing of the limb:
     * `gn` samples round ring i from `go[i]` in `gv`, as factors on its radius.
     * It is sampled rather than worked out at every vertex because it is slow to compute.
     */
    go: number[], gn: number[], gv: number[]
  }
  /** The gnarl of ring i of a tube a share of the way round it. */
  const gnarlOf = (tube: Tube, i: number, share: number) => {
    const g = tube.gn[i] as number
    if (!g) { return 1 }
    const x = share * g; const k = Math.floor(x); const t = x - k
    const o0 = tube.go[i] as number
    return lerp(tube.gv[o0 + (((k % g) + g) % g)] as number, tube.gv[o0 + ((((k + 1) % g) + g) % g)] as number, t)
  }
  /** The parent's radius factor (gnarl) at direction dir from its centre line, between rings seg and seg + 1. */
  let seg = 0; let segT = 0
  const parentGnarl = (tube: Tube, dir: Vector3) => {
    const F = tube.f
    const share = (k: number) => {
      const b = k * 9
      const a = Math.atan2(dir.x * (F[b + 3] as number) + dir.y * (F[b + 4] as number) + dir.z * (F[b + 5] as number), dir.x * (F[b] as number) + dir.y * (F[b + 1] as number) + dir.z * (F[b + 2] as number))
      return a / (2 * Math.PI) + (a < 0 ? 1 : 0)
    }
    const g0 = gnarlOf(tube, seg, share(seg))
    return seg + 1 < tube.r.length ? lerp(g0, gnarlOf(tube, seg + 1, share(seg + 1)), segT) : g0
  }
  /** The tube and ring each node was built into. */
  const home = new Map<TNode, { tube: Tube, i: number }>()
  /** Texture coordinates on the parent, set by parentUv. */
  let ju = 0; let jv = 0
  /**
   * The point on the parent's centre line nearest q, into A, as the parent
   * tube was actually built (through its rounded bends), searching either
   * side of ring k; returns the parent's radius there.
   */
  const onTube = (tube: Tube, k: number) => {
    let best = Infinity; let rad = tube.r[k] as number
    const C = tube.c; const n = tube.r.length
    for (let i = Math.max(0, k - 1); i < Math.min(n - 1, k + 1); i++) {
      const a = i * 3; const b = a + 3
      w.set(C[a] as number, C[a + 1] as number, C[a + 2] as number)
      e.set((C[b] as number) - w.x, (C[b + 1] as number) - w.y, (C[b + 2] as number) - w.z)
      const l2 = e.lengthSq()
      const t = l2 > 1e-12 ? clamp(f.copy(q).sub(w).dot(e) / l2) : 0
      f.copy(w).addScaledVector(e, t)
      const dd = f.distanceToSquared(q)
      if (dd < best) { best = dd; A.copy(f); rad = lerp(tube.r[i] as number, tube.r[i + 1] as number, t); seg = i; segT = t }
    }
    return rad
  }

  /** The parent's ring nearest p. */
  const nearestRing = (at: { tube: Tube, i: number }, p: Vector3) => {
    const { tube } = at
    let best = at.i; let bd = Infinity
    for (let k = Math.max(0, at.i - 12); k < Math.min(tube.v.length, at.i + 13); k++) {
      const dd = p.distanceToSquared(f.set(tube.c[k * 3] as number, tube.c[k * 3 + 1] as number, tube.c[k * 3 + 2] as number))
      if (dd < bd) { bd = dd; best = k }
    }
    return best
  }
  /** The parent's texture coordinates at q (near its ring `best`), for a collar growing out of it at `c`, into ju/jv. */
  const parentUv = (tube: Tube, best: number, c: Collar) => {
    const F = tube.f; const b = best * 9
    f.set(tube.c[best * 3] as number, tube.c[best * 3 + 1] as number, tube.c[best * 3 + 2] as number)
    e.copy(q).sub(f)
    const x = e.x * (F[b] as number) + e.y * (F[b + 1] as number) + e.z * (F[b + 2] as number)
    const y = e.x * (F[b + 3] as number) + e.y * (F[b + 4] as number) + e.z * (F[b + 5] as number)
    const along = e.x * (F[b + 6] as number) + e.y * (F[b + 7] as number) + e.z * (F[b + 8] as number)
    // Measured from the side the branch leaves on, so it does not wrap round within the collar.
    const ref = Math.atan2(c.dir.x * (F[b + 3] as number) + c.dir.y * (F[b + 4] as number) + c.dir.z * (F[b + 5] as number),
      c.dir.x * (F[b] as number) + c.dir.y * (F[b + 1] as number) + c.dir.z * (F[b + 2] as number))
    let ang = Math.atan2(y, x) - ref
    ang -= Math.round(ang / (2 * Math.PI)) * 2 * Math.PI
    ju = (ref + ang) / (2 * Math.PI) * tube.uRep
    jv = (tube.v[best] as number) + along / TILE
  }
  /** Collect the joints at node x that could shade a ring centred at c. */
  const nearBy = (x: TNode | null | undefined, c: Vector3, r: number, own: Collar | null) => {
    if (!x || x.cut) { return }
    for (let k = 1; k < x.children.length; k++) {
      const cc = collar(x, x.children[k] as TNode)
      if (!cc || cc === own || cc.fillet <= 0 || cc.flush || c.distanceTo(cc.at) >= cc.reach) { continue }
      // Only if some point of a ring of radius r about c can be touched by the fold.
      const t = f.copy(c).sub(cc.at).dot(cc.dir)
      const reach = r * 1.4
      if (t < -cc.rf - reach) { continue }
      if (f.addScaledVector(cc.dir, -t).length() - reach > Math.max(cc.rf * 2, cc.calm + cc.rf + cc.blend)) { continue }
      near.push(cc)
    }
  }
  /** A position on the ring starting at vertex `at` with m sides, a share of the way round, into e. */
  const ringPoint = (at: number, m: number, share: number) => {
    const x = share * m; const j = Math.min(m - 1, Math.floor(x)); const t = x - j
    const a = (at + j) * 3
    const P = pos.a
    return e.set(lerp(P[a] as number, P[a + 3] as number, t), lerp(P[a + 1] as number, P[a + 4] as number, t), lerp(P[a + 2] as number, P[a + 5] as number, t))
  }

  const cap = (c: Vector3, t: Vector3, at: number, m: number, flip: boolean) => {
    const base = cpos.length / 3
    const s = flip ? -1 : 1
    cpos.push(c.x - o.x, c.y - o.y, c.z - o.z); cnor.push(t.x * s, t.y * s, t.z * s)
    for (let j = 0; j < m; j++) {
      const a = (at + j) * 3
      cpos.push((pos.a[a] as number) + t.x * s * 0.0004, (pos.a[a + 1] as number) + t.y * s * 0.0004, (pos.a[a + 2] as number) + t.z * s * 0.0004)
      cnor.push(t.x * s, t.y * s, t.z * s)
    }
    for (let j = 0; j < m; j++) {
      const a = base + 1 + j; const b = base + 1 + (j + 1) % m
      if (flip) { cidx.push(base, b, a) } else { cidx.push(base, a, b) }
    }
  }

  while (starts.length) {
    const { from, first, rootParent } = starts.pop() as { from: TNode | null, first: TNode, rootParent: boolean }
    const isRootChain = !from && opts.flare
    const ctl: Pt[] = []
    const col = from ? collar(from, first) : null
    if (col) {
      // A branch leaves its parent through a collar: wide where it is rooted
      // in the limb, drawing in to its own girth a little clear of the bark.
      const ss = col.rb > 0.012
        ? [0.45 * col.out, 0.8 * col.out, col.out, col.out + col.fall * 0.4, col.out + col.fall, col.out + col.fall * 2.1, col.out + col.fall * 3.8]
        : [0.5 * col.out, col.out, col.out + col.fall * 0.7, col.out + col.fall * 2.2]
      for (const s of ss) {
        if (s > col.len * 0.8 && ctl.length) { break }
        const sc = Math.min(s, col.len * 0.5)
        // Inside the parent the collar narrows back to the branch's own girth, so
        // that where a rising branch's underside leaves the bark it does not stand out as a skirt.
        const r = col.rb + (col.rf - col.rb) * (sc < col.out ? smooth(0.4 * col.out, col.out, sc) : Math.exp(-(sc - col.out) / col.fall))
        ctl.push({ p: col.at.clone().addScaledVector(col.dir, sc), r, n: first, collar: true })
      }
    } else if (from) {
      ctl.push({ p: from.pos, r: Math.min(first.radius * 1.12, from.radius), n: first, collar: false })
    } else if (opts.flare) {
      ctl.push({ p: root.pos.clone().addScaledVector(UP, -0.07), r: root.radius, n: root, collar: false })
    }
    let n = first
    for (;;) {
      ctl.push({ p: n.pos, r: n.radius, n, collar: false })
      if (n.cut) {
        for (const c of n.children) { starts.push({ from: n, first: c, rootParent: isRootChain }) }
        break
      }
      for (let i = 1; i < n.children.length; i++) { starts.push({ from: n, first: n.children[i] as TNode, rootParent: isRootChain }) }
      const main = n.children[0]
      if (!main) { break }
      n = main
    }
    if (ctl.length < 2) { continue }

    // Round the elbows: where the line turns sharply, or the wood is thick
    // enough to carry relief, rings are added along a smooth curve through
    // the nodes. The nodes themselves stay where they are.
    const pts: Pt[] = [ctl[0] as Pt]
    const turn = (i: number) => {
      const a = ctl[i - 1]; const b = ctl[i] as Pt; const c = ctl[i + 1]
      if (!a || !c) { return 0 }
      e.copy(b.p).sub(a.p); f.copy(c.p).sub(b.p)
      const l = e.length() * f.length()
      return l > 1e-12 ? Math.acos(clamp(e.dot(f) / l, -1, 1)) : 0
    }
    for (let i = 0; i + 1 < ctl.length; i++) {
      const a = ctl[i] as Pt; const b = ctl[i + 1] as Pt
      const r = (a.r + b.r) / 2
      let k = 0
      // Twigs are too fine for an elbow to show.
      if (r > 0.007 && !(a.collar && b.collar)) {
        const len = a.p.distanceTo(b.p)
        const bend = Math.max(turn(i), turn(i + 1))
        if (bend > 0.2) { k = Math.min(2, Math.ceil(bend / 0.25) - 1) }
        if (r > 0.022 && bark) { k = Math.max(k, Math.ceil(len / (2 * Math.PI * r / sides(r) * 2)) - 1) }
        k = Math.min(k, 14, Math.floor(len / 0.004))
      }
      if (k > 0) {
        const p0 = ctl[i - 1] ? (ctl[i - 1] as Pt).p : w.copy(a.p).multiplyScalar(2).sub(b.p).clone()
        const p3 = ctl[i + 2] ? (ctl[i + 2] as Pt).p : w.copy(b.p).multiplyScalar(2).sub(a.p).clone()
        for (let s = 1; s <= k; s++) {
          const t = s / (k + 1)
          pts.push({ p: catmull(p0, a.p, b.p, p3, t, new Vector3()), r: lerp(a.r, b.r, t), n: t < 0.5 ? a.n : b.n, collar: a.collar })
        }
      }
      pts.push(b)
    }

    const last = pts[pts.length - 1] as Pt
    const uRep = Math.max(1, Math.round(2 * Math.PI * (col ? col.rb : (pts[0] as Pt).r) / TILE))
    let v = rs() * 4
    const base = pos.length / 3
    ringAt.length = 0; ringM.length = 0; ringV.length = 0; ringLit.length = 0
    const tube: Tube = { c: [], r: [], f: [], v: [], uRep, go: [], gn: [], gv: [] }
    const parentAt = from ? home.get(from) : undefined
    // Only a limb thick enough to carry a filleted branch keeps its rings for one to find.
    const keep = (pts[0] as Pt).r >= THIN
    // How far the branch reaches from its parent's centre line.
    const sEnd = col ? f.copy(last.p).sub(col.at).dot(col.dir) : 0
    const long = !!col && sEnd > col.end + col.fall
    // A branch cut at or inside its parent's bark leaves nothing standing.
    if (col && col.flush) { continue }
    // A stub's cut end stays round: the fillet lets go before it.
    const fade = col && last.n.cut ? Math.max(col.rb * 0.3, Math.min(col.fall * 1.2, (sEnd - col.out) * 0.8)) : 0
    // How strongly each ring is blended into the parent: the fillet fades out
    // along the branch, and only rings that still reach the parent's surface take part.
    ringStr.length = 0; ringNear.length = 0
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i] as Pt
      let str = 0; let near = -1
      if (col && col.fillet > 0 && parentAt) {
        q.copy(pt.p)
        const s = f.copy(q).sub(col.at).dot(col.dir)
        str = col.fillet * smooth(col.end, col.end - col.fall * 2.5, s) * (fade ? smooth(sEnd, sEnd - fade, s) : 1)
        if (str > 0) {
          near = nearestRing(parentAt, pt.p)
          q.copy(pt.p)
          const Rl = onTube(parentAt.tube, near)
          if (q.distanceTo(A) - pt.r * 1.4 >= Rl * 1.2 + col.blend) { str = 0 }
        }
      }
      ringStr.push(str); ringNear.push(near)
    }

    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i] as Pt
      const a = (pts[Math.max(0, i - 1)] as Pt).p; const b = (pts[Math.min(pts.length - 1, i + 1)] as Pt).p
      T.copy(b).sub(a)
      if (T.lengthSq() < 1e-12) { T.copy(pt.n.dir) }
      T.normalize()
      if (i === 0) {
        N.copy(Math.abs(T.y) > 0.92 ? w.set(1, 0, 0) : UP).cross(T).normalize()
      } else {
        // Parallel transport keeps the tube from twisting.
        N.addScaledVector(T, -N.dot(T)).normalize()
        v += pt.p.distanceTo((pts[i - 1] as Pt).p) / TILE
      }
      B.copy(T).cross(N)
      const tip = i === pts.length - 1 && !pt.n.cut && pt.n.children.length === 0
      const r = tip ? pt.r * 0.55 : pt.r
      // Where the branch is blended into its parent, enough sides to follow the parent's curve.
      const m = sides(ringStr[i] as number > 0 ? Math.max(pt.r * 1.8, 0.014) : pt.r)
      const dead = pt.n.dead ? clamp(0.35 + pt.n.deadAge / 25) : 0
      // Deadwood keeps its grain but loses the sharpest of its bark.
      const amp = reliefDepth(bark, r) * (1 - 0.25 * dead)
      const str = ringStr[i] as number
      const fillet = str > 0
      // The parent's bark is worn only where both neighbouring rings can wear it too.
      // A short stub, or a branch cut close to the joint, keeps its own bark.
      const wear = fillet && parentAt && long && (i === 0 || (ringStr[i - 1] as number) > 0) && (i === pts.length - 1 || (ringStr[i + 1] as number) > 0) ? str : 0
      const ring = ringNear[i] as number
      // Moss and lichen gather low on an old trunk, thickest in the folds between the roots.
      const moss = isRootChain ? smooth(0.13, 0.0, pt.p.y) * smooth(0.014, 0.04, pt.r) * (1 - dead) : 0
      // Joints close by, whose folds shade this ring.
      near.length = 0
      if (pt.r >= THIN) { nearBy(pt.n, pt.p, r, col); nearBy(pt.n.parent, pt.p, r, col); nearBy(pt.n.children[0], pt.p, r, col) }
      ringAt.push(pos.length / 3 - base); ringM.push(m); ringV.push(v); ringLit.push(amp > 0 || fillet ? 1 : 0)
      if (keep) { tube.c.push(pt.p.x, pt.p.y, pt.p.z); tube.r.push(r); tube.f.push(N.x, N.y, N.z, B.x, B.y, B.z, T.x, T.y, T.z); tube.v.push(v) }
      // The gnarl, sampled round the ring often enough to follow it.
      const gnarl = smooth(0.008, 0.03, r) * 0.2
      const gn = gnarl > 0 ? Math.min(m, 8) : 0
      tube.go.push(tube.gv.length); tube.gn.push(gn)
      for (let k = 0; k < gn; k++) {
        const a = k / gn * Math.PI * 2
        w.copy(pt.p).addScaledVector(N, Math.cos(a) * r).addScaledVector(B, Math.sin(a) * r)
        tube.gv.push(1 + gnarl * fbm3(w.x * 13, w.y * 9, w.z * 13, 2, opts.seed))
      }
      if (keep && !pt.collar && pt.p === pt.n.pos) { home.set(pt.n, { tube, i }) }
      const cs = trig(m)
      for (let j = 0; j <= m; j++) {
        const co = cs[j * 2] as number; const si = cs[j * 2 + 1] as number
        d.set(N.x * co + B.x * si, N.y * co + B.y * si, N.z * co + B.z * si)
        const rr = r * gnarlOf(tube, i, j / m) * (isRootChain ? nebari(pt.p.y, d) : 1)
        q.copy(pt.p).addScaledVector(d, rr)
        // Joints close by shade this part of the limb, and calm its bark,
        // so that a branch rises from smooth wood.
        let dark = 1; let calm = 1
        for (let k = 0; k < near.length; k++) {
          const c = near[k] as Collar
          f.copy(q).sub(c.at)
          const t = f.dot(c.dir)
          if (t <= -c.rf) { continue }
          const dist = f.addScaledVector(c.dir, -t).length()
          // Behind the joint (on the far side of the parent's centre line) the effect fades away.
          const ahead = c.fillet * smooth(-c.rf, c.rf * 0.5, t)
          dark *= 1 - 0.28 * ahead * smooth(c.rf * 2, c.rf * 1.05, dist)
          calm *= 1 - ahead * smooth(c.calm + c.rf + c.blend, c.calm, dist)
        }
        let wt = 0; let rise = 1; let mix = 0
        ju = 0; jv = 0
        if (fillet && col) {
          // Where the collar meets the parent it is blended into the parent's
          // surface (a smooth maximum of the two), so the branch rises out of
          // the bark through a fillet instead of piercing it.
          const ptube = (parentAt as { tube: Tube }).tube
          const Rl = onTube(ptube, ring)
          // Near the parent the collar wears the parent's bark, so the texture runs on across the joint.
          if (wear > 0) { parentUv(ptube, ring, col) }
          np.copy(q).sub(A)
          const dist = np.length()
          // Well clear of the parent nothing changes.
          if (dist > 1e-6 && dist < Rl * 1.35 + col.blend) {
            np.multiplyScalar(1 / dist)
            // Just under the parent's surface as it was built: gnarled, flared, and faceted.
            const floor = Rl * parentGnarl(ptube, np) * (rootParent ? nebari(A.y, np) : 1) * Math.cos(Math.PI / sides(Rl)) - Rl * 0.03
            const k = col.blend
            const h = clamp(0.5 + 0.5 * (dist - floor) / k)
            q.copy(A).addScaledVector(np, lerp(dist, lerp(floor, dist, h) + k * h * (1 - h), str))
            wt = (1 - h) * (1 - h * 0.5) * str
            dark *= 1 - 0.32 * Math.pow(1 - h, 1.5) * str
            rise = lerp(1, h, str)
            mix = (1 - smooth(0.15, 0.95, h)) * wear
          }
        }
        if (amp > 0) {
          // The bark's relief, carved along the radial direction.
          q.addScaledVector(d, amp * calm * rise * barkRelief(bark as BarkId, j / m * uRep, v))
        }
        pos.push3(q.x - o.x, q.y - o.y, q.z - o.z)
        // The radial direction for now, or the parent's normal at a fillet.
        if (wt > 0) { nor.push3(np.x, np.y, np.z) } else { nor.push3(d.x, d.y, d.z) }
        tw.push(wt)
        uv.push2(j / m * uRep, v)
        tint.push3(0, dead, 0)
        vn.push(pt.n.index)
        mossy.push(moss)
        occ.push(dark)
        join.push3(ju, jv, mix)
      }
    }

    // Where there is relief or a fillet, normals come from the surface itself, so it is lit.
    const PA = pos.a; const NA = nor.a
    const P = (k: number) => PA[k] as number
    for (let i = 0; i < pts.length; i++) {
      if (!ringLit[i]) { continue }
      const m = ringM[i] as number; const at = base + (ringAt[i] as number)
      const k0 = Math.max(0, i - 1); const k1 = Math.min(pts.length - 1, i + 1)
      const m0 = ringM[k0] as number; const m1 = ringM[k1] as number
      const at0 = base + (ringAt[k0] as number); const at1 = base + (ringAt[k1] as number)
      for (let j = 0; j <= m; j++) {
        const a = (at + j) * 3
        const jm = (at + (j + m - 1) % m) * 3; const jp = (at + (j + 1) % m) * 3
        T.set(P(jp) - P(jm), P(jp + 1) - P(jm + 1), P(jp + 2) - P(jm + 2))
        if (m0 === m && m1 === m) {
          const b0 = (at0 + j) * 3; const b1 = (at1 + j) * 3
          N.set(P(b1) - P(b0), P(b1 + 1) - P(b0 + 1), P(b1 + 2) - P(b0 + 2))
        } else {
          N.copy(ringPoint(at1, m1, j / m)).sub(ringPoint(at0, m0, j / m))
        }
        d.copy(T).cross(N)
        const l = d.length()
        if (l < 1e-12) { continue }
        d.multiplyScalar(1 / l)
        const wt = tw.a[a / 3 - base] as number
        if (wt > 0) { d.lerp(np.set(NA[a] as number, NA[a + 1] as number, NA[a + 2] as number), wt).normalize() }
        NA[a] = d.x; NA[a + 1] = d.y; NA[a + 2] = d.z
      }
    }

    // Stitch each ring to the next; rings with different numbers of sides are zipped together.
    for (let i = 1; i < pts.length; i++) {
      const r1 = base + (ringAt[i - 1] as number); const r2 = base + (ringAt[i] as number)
      const m1 = ringM[i - 1] as number; const m2 = ringM[i] as number
      let a = 0; let b = 0
      while (a < m1 || b < m2) {
        if (a < m1 && (b >= m2 || (a + 1) / m1 <= (b + 1) / m2)) {
          idx.push3(r1 + a, r1 + a + 1, r2 + b); a++
        } else {
          idx.push3(r1 + a, r2 + b + 1, r2 + b); b++
        }
      }
    }

    const lastRing = pts.length - 1
    if (from && !from.parent && from.cut) {
      // The near end of a piece that has been cut away.
      T.copy((pts[1] as Pt).p).sub((pts[0] as Pt).p).normalize()
      cap((pts[0] as Pt).p, T, base, ringM[0] as number, true)
    }
    T.copy(last.p).sub((pts[lastRing - 1] as Pt).p)
    if (T.lengthSq() < 1e-12) { T.copy(last.n.dir) }
    T.normalize()
    const dead = last.n.dead ? clamp(0.35 + last.n.deadAge / 25) : 0
    if (last.n.cut) {
      cap(last.p, T, base + (ringAt[lastRing] as number), ringM[lastRing] as number, false)
    } else {
      const r = last.r * 0.55
      const apex = pos.length / 3
      pos.push3(last.p.x + T.x * r * 1.5 - o.x, last.p.y + T.y * r * 1.5 - o.y, last.p.z + T.z * r * 1.5 - o.z)
      nor.push3(T.x, T.y, T.z); uv.push2(0.5, (ringV[lastRing] as number) + 0.05)
      tint.push3(0, dead, 0); vn.push(last.n.index); mossy.push(0); occ.push(1); join.push3(0, 0, 0)
      const r2 = base + (ringAt[lastRing] as number)
      const m = ringM[lastRing] as number
      for (let j = 0; j < m; j++) { idx.push3(r2 + j, r2 + j + 1, apex) }
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(pos.take(), 3))
  geometry.setAttribute('normal', new BufferAttribute(nor.take(), 3))
  geometry.setAttribute('uv', new BufferAttribute(uv.take(), 2))
  geometry.setAttribute('aTint', new BufferAttribute(tint.take(), 3))
  geometry.setAttribute('aMoss', new BufferAttribute(mossy.take(), 1))
  geometry.setAttribute('aOcc', new BufferAttribute(occ.take(), 1))
  geometry.setAttribute('aJoin', new BufferAttribute(join.take(), 3))
  geometry.setIndex(new BufferAttribute(idx.take(), 1))
  // The bounding sphere, worked out straight from the positions rather than through the attribute.
  const PA = pos.a; const n3 = pos.length
  let x0 = Infinity; let y0 = Infinity; let z0 = Infinity; let x1 = -Infinity; let y1 = -Infinity; let z1 = -Infinity
  for (let k = 0; k < n3; k += 3) {
    const x = PA[k] as number; const y = PA[k + 1] as number; const z = PA[k + 2] as number
    if (x < x0) { x0 = x } if (x > x1) { x1 = x } if (y < y0) { y0 = y } if (y > y1) { y1 = y } if (z < z0) { z0 = z } if (z > z1) { z1 = z }
  }
  const cx = (x0 + x1) / 2; const cy = (y0 + y1) / 2; const cz = (z0 + z1) / 2
  let r2 = 0
  for (let k = 0; k < n3; k += 3) {
    const dx = (PA[k] as number) - cx; const dy = (PA[k + 1] as number) - cy; const dz = (PA[k + 2] as number) - cz
    const dd = dx * dx + dy * dy + dz * dz
    if (dd > r2) { r2 = dd }
  }
  if (n3) { geometry.boundingSphere = new Sphere(new Vector3(cx, cy, cz), Math.sqrt(r2)) } else { geometry.computeBoundingSphere() }
  const caps = new BufferGeometry()
  caps.setAttribute('position', new Float32BufferAttribute(cpos, 3))
  caps.setAttribute('normal', new Float32BufferAttribute(cnor, 3))
  caps.setIndex(cidx)
  return { geometry, caps, vertNode: new Int32Array(vn.take().buffer), nodes }
}

// ---------------------------------------------------------------- foliage

/**
 * The shape one foliage instance draws. Each is a small cluster, not one
 * card: a tuft of crossed cards for needles and scales, a pair of leaves, a
 * pair of flowers, or a hanging shoot seen from two sides. Every vertex
 * has y = 0 where the cluster is attached and y = 1 at its far end.
 */
export function foliageGeometry (kind: FoliageKind): BufferGeometry {
  const pos: number[] = []; const nor: number[] = []; const uv: number[] = []; const idx: number[] = []
  const v = new Vector3(); const n = new Vector3()
  const m = new Matrix4()
  /** A grid of points pushed through `m`; `at` gives position, normal and uv for each (x, y). */
  const card = (xs: number[], ys: number[], at: (x: number, y: number) => [number, number, number, number, number, number, number, number]) => {
    const base = pos.length / 3
    for (const y of ys) {
      for (const x of xs) {
        const a = at(x, y)
        v.set(a[0], a[1], a[2]).applyMatrix4(m); n.set(a[3], a[4], a[5]).transformDirection(m)
        pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); uv.push(a[6], a[7])
      }
    }
    const w = xs.length
    for (let j = 0; j < ys.length - 1; j++) {
      for (let i = 0; i < w - 1; i++) {
        const a = base + j * w + i
        idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w)
      }
    }
  }
  if (kind === 'needle' || kind === 'scale') {
    // An inner ring of upright cards and an outer ring leaning away from
    // them, all shaded as one dome, so the tuft has a middle and an edge.
    const lean = kind === 'needle' ? 0.6 : 0.95
    for (let k = 0; k < 6; k++) {
      const outer = k >= 3
      const a = k * Math.PI / 3 + (outer ? Math.PI / 6 : 0)
      m.makeRotationY(a)
      if (outer) { m.multiply(new Matrix4().makeRotationX(lean)).scale(new Vector3(0.82, 0.8, 0.82)) }
      card([-0.5, 0.5], [0, 1], (x, y) => [x * (1 + 0.15 * y), y, 0, x * 1.6, 0.55 + y * 0.5, outer ? 0.5 : 0, x + 0.5, y])
    }
  } else if (kind === 'hang') {
    // A hanging shoot: two long cards crossed about it, curving a little.
    for (let k = 0; k < 2; k++) {
      m.makeRotationY(k * Math.PI / 2 + 0.3)
      card([-0.5, 0.5], [0, 0.25, 0.5, 0.75, 1], (x, y) => [x, y, 0.07 * y * y, x * 0.9, -0.1, 1, x + 0.5, 1 - y])
    }
  } else if (kind === 'blossom') {
    // Two flowers of a cluster, facing a little apart.
    card([-0.5, 0.5], [-0.5, 0.5], (x, y) => [x, y, 0, x * 0.4, y * 0.4, 1, x + 0.5, y + 0.5])
    m.makeRotationY(1.15).multiply(new Matrix4().makeRotationX(-0.5)).scale(new Vector3(0.82, 0.82, 0.82)).setPosition(0.42, 0.22, -0.3)
    card([-0.5, 0.5], [-0.5, 0.5], (x, y) => [x, y, 0, x * 0.4, y * 0.4, 1, x + 0.5, y + 0.5])
  } else {
    // Two leaves from one bud, each folded along its midrib, set apart like a pair of wings.
    const leaf = (x: number, y: number): [number, number, number, number, number, number, number, number] =>
      [x, y, Math.abs(x) * 0.3 - 0.14 * y * y, -Math.sign(x) * 0.32, 0.2 * y, 1, x + 0.5, y]
    m.makeRotationZ(0.3)
    card([-0.5, 0, 0.5], [0, 1], leaf)
    m.makeRotationY(2.3).multiply(new Matrix4().makeRotationX(0.75)).multiply(new Matrix4().makeRotationZ(-0.35)).scale(new Vector3(0.86, 0.86, 0.86))
    card([-0.5, 0, 0.5], [0, 1], leaf)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

const SICK = new Color('#a08a48')
const X = new Vector3(); const Y = new Vector3(); const Z = new Vector3(); const P = new Vector3(); const D = new Vector3()
const M = new Matrix4(); const C = new Color(); const C0 = new Color(); const C1 = new Color()
/** How far apart leaves still belong to one mass of foliage. */
const PAD: Record<FoliageKind, number> = { needle: 0.075, scale: 0.08, leaf: 0.075, blossom: 0.07, hang: 0.09, none: 0.08 }

/** How many cards a set of nodes needs. */
export function foliageCount (nodes: TNode[], look: FoliageLook): number {
  if (look.kind === 'none') { return 0 }
  let c = 0
  for (const n of nodes) { if (n.leafy) { c += look.perNode } }
  return c
}

/**
 * Write one cluster per leaf into an instanced mesh. Placement is seeded by
 * the node, so a leaf stays put when the tree is rebuilt and when its branch
 * is cut off and becomes a separate object. Returns the instance -> node map.
 *
 * Each cluster also learns where it sits in the mass of foliage around it:
 * the direction out of that mass goes to the shader (the `aPad` attribute,
 * if the mesh has one) so a pad is lit as a rounded whole, and clusters
 * deep inside or underneath are darkened.
 */
export function layoutFoliage (mesh: InstancedMesh, nodes: TNode[], look: FoliageLook, origin: Vector3, health: number): Int32Array {
  const map: number[] = []
  if (look.kind === 'none') { mesh.count = 0; return Int32Array.from(map) }
  C0.set(look.colors[0]); C1.set(look.colors[1])
  const pad = mesh.geometry.getAttribute('aPad') as BufferAttribute | undefined
  // The leafy nodes, binned, so each can find the middle of its neighbourhood.
  const cell = PAD[look.kind]
  const bins = new Map<number, [number, number, number, number]>()
  const key = (x: number, y: number, z: number) => ((Math.floor(x / cell) + 512) * 1024 + Math.floor(y / cell) + 512) * 1024 + Math.floor(z / cell) + 512
  for (const n of nodes) {
    if (!n.leafy) { continue }
    const k = key(n.pos.x, n.pos.y, n.pos.z)
    const b = bins.get(k)
    if (b) { b[0] += n.pos.x; b[1] += n.pos.y; b[2] += n.pos.z; b[3]++ } else { bins.set(k, [n.pos.x, n.pos.y, n.pos.z, 1]) }
  }
  const willow = look.kind === 'hang' && look.texture === 'willow'
  let k = 0
  for (const n of nodes) {
    if (!n.leafy) { continue }
    const r = makeRng(n.id * 7919)
    const parent = n.parent ? n.parent.pos : n.pos
    const young = clamp(1 - n.age / 16)
    // The middle of the foliage round this node, and how much of it there is.
    let cx = 0; let cy = 0; let cz = 0; let cn = 0
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const b = bins.get(key(n.pos.x + dx * cell, n.pos.y + dy * cell, n.pos.z + dz * cell))
          if (b) { cx += b[0]; cy += b[1]; cz += b[2]; cn += b[3] }
        }
      }
    }
    cx /= cn; cy /= cn; cz /= cn
    const crowd = clamp((cn - 2) / 14)
    for (let j = 0; j < look.perNode; j++) {
      if (k >= mesh.instanceMatrix.count) { break }
      const along = look.perNode > 1 ? rand(r, 0, 0.7) : 0
      P.copy(n.pos).lerp(parent, along)
      P.x += rand(r, -1, 1) * 0.008; P.y += rand(r, -1, 1) * 0.008; P.z += rand(r, -1, 1) * 0.008
      // Out of the mass, with a lift so that the top of a pad faces the sky.
      D.set(P.x - cx, P.y - cy + cell * 0.45, P.z - cz)
      const off = D.length()
      if (off > 1e-5) { D.multiplyScalar(1 / off) } else { D.set(0, 1, 0) }
      let sx = look.size; let sy = look.size
      const grow = 0.55 + 0.45 * clamp(n.age / 10)
      if (look.kind === 'leaf') {
        // Leaves stand out from the shoot and turn their faces out of the crown.
        const yaw = rand(r, 0, Math.PI * 2)
        Y.set(Math.cos(yaw), rand(r, -0.35, 0.25), Math.sin(yaw)).addScaledVector(n.dir, 0.45).addScaledVector(D, 0.35 * crowd).normalize()
        Z.set(rand(r, -0.5, 0.5), 1, rand(r, -0.5, 0.5)).addScaledVector(D, 0.6)
        Z.addScaledVector(Y, -Z.dot(Y)).normalize()
        X.copy(Y).cross(Z)
        const s = rand(r, 0.62, 1.2) * grow
        sx *= s; sy *= s
      } else if (look.kind === 'hang') {
        // Hangs from the shoot: the card's own up axis points at the floor.
        const sway = willow ? 0.09 : 0.16
        Y.set(rand(r, -sway, sway), -1, rand(r, -sway, sway)).normalize()
        const yaw = rand(r, 0, Math.PI * 2)
        X.set(Math.cos(yaw), 0, Math.sin(yaw))
        X.addScaledVector(Y, -X.dot(Y)).normalize()
        Z.copy(X).cross(Y)
        const s = rand(r, 0.7, 1.2) * grow
        // A willow's shoots are whips: several times as long as they are wide.
        if (willow) { sx *= s * 0.42; sy *= s * rand(r, 1.7, 2.6) } else { sx *= s * 0.62; sy *= s }
      } else if (look.kind === 'blossom') {
        // Flowers face out of the cluster they belong to.
        Z.set(rand(r, -1, 1), rand(r, -0.3, 1), rand(r, -1, 1)).addScaledVector(D, 0.9 * crowd).normalize()
        X.set(rand(r, -1, 1), rand(r, -1, 1), rand(r, -1, 1))
        X.addScaledVector(Z, -X.dot(Z)).normalize()
        Y.copy(Z).cross(X)
        P.x += rand(r, -1, 1) * 0.016; P.y += rand(r, -1, 1) * 0.016; P.z += rand(r, -1, 1) * 0.016
        const s = rand(r, 0.7, 1.15)
        sx *= s; sy *= s
      } else {
        const up = look.kind === 'needle' ? 0.85 : 0.95
        const jit = look.kind === 'needle' ? 0.3 : 0.5
        Y.set(rand(r, -1, 1) * jit, up, rand(r, -1, 1) * jit).addScaledVector(n.dir, 0.5).addScaledVector(D, 0.3 * crowd).normalize()
        const yaw = rand(r, 0, Math.PI * 2)
        X.set(Math.cos(yaw), 0, Math.sin(yaw))
        X.addScaledVector(Y, -X.dot(Y)).normalize()
        Z.copy(X).cross(Y)
        const s = rand(r, 0.75, 1.2) * grow
        sy *= s; sx *= s * (look.kind === 'needle' ? 0.95 : 1.05)
      }
      M.set(
        X.x * sx, Y.x * sy, Z.x * sx, P.x - origin.x,
        X.y * sx, Y.y * sy, Z.y * sx, P.y - origin.y,
        X.z * sx, Y.z * sy, Z.z * sx, P.z - origin.z,
        0, 0, 0, 1
      )
      mesh.setMatrixAt(k, M)
      // Deep in a crowded mass, and on its underside, less light arrives.
      const depth = smooth(0, cell * 1.1, off)
      const shade = lerp(1, (0.5 + 0.5 * depth) * (0.78 + 0.22 * smooth(-0.7, 0.2, D.y)), crowd)
      if (pad) { pad.setXYZW(k, D.x, D.y, D.z, crowd) }
      C.copy(C0).lerp(C1, clamp(r() * 0.8 + young * 0.6))
      C.offsetHSL(rand(r, -0.018, 0.018), 0, 0)
      C.multiplyScalar((0.6 + 0.4 * n.light) * rand(r, 0.86, 1.1) * (0.72 + 0.4 * shade))
      if (health < 1) { C.lerp(SICK, (1 - health) * 0.75) }
      mesh.setColorAt(k, C)
      map.push(n.index)
      k++
    }
  }
  mesh.count = k
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) { mesh.instanceColor.needsUpdate = true }
  if (pad) { pad.needsUpdate = true }
  return Int32Array.from(map)
}
