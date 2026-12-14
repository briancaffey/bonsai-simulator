// What the car and the kei truck are made of, and how they move: one
// geometry builder, one material that carries every surface of a vehicle in
// a single draw call (paint, chrome, rubber, lenses, cloth, the plate), the
// glass in a second, and the frame that turns wheels, swings doors and lights
// lamps without a draw call of its own.
//
// How it is drawn. Each vertex knows its surface (a channel: paint, chrome,
// tyre ...), the part it belongs to (body, a wheel, a door, the steering
// wheel ...), the lamp it is a lens of, and how much grime it carries. A part
// is a pivot (an Object3D under the vehicle's root, named): moving it moves
// a matrix in a uniform array, and the vertex shader carries the part's
// vertices with it. So a wheel turns, a front wheel steers, a door swings on
// its hinge and the body rolls on its springs, and the vehicle is still one
// opaque mesh and one glass mesh, at three levels of detail. Lamps are
// uniforms: a lens glows by its own colour when its lamp is on.
//
// The surfaces were studied as the shelf's were (docs/SURFACES.md: carPaint,
// chrome, rubber, truckEnamel are the same things): the vehicles use their own
// material only so that all of them fit one draw call. Metallic paint is a
// colour coat with flake under a clear lacquer; chrome a cold mirror; tyre
// rubber very dark grey, never black, greying in the sidewall's recesses; a
// lamp's lens is clear coloured plastic over a faceted reflector; velour has
// a sheen across its pile; a single-stage white enamel chalks where the sun
// falls and rust blooms at its seams. Dust gathers low on the body, where the
// wheels throw it, and on what faces up; rain beads on the lacquer; snow lies
// on what is flat.
//
// Scale: everything is built in metres, x forward, y up, z to the vehicle's
// right; the root is scaled to the scene's units (M = 2.5 to the metre).

import {
  BufferGeometry, Float32BufferAttribute, Matrix3, Matrix4, Vector3, Vector4, Color, Object3D, Group, Mesh,
  MeshPhysicalMaterial, MeshBasicMaterial, DoubleSide, FrontSide, CanvasTexture, type IUniform, type ColorRepresentation
} from 'three'
import { OUTSIDE } from './precip'

/** The scene's units to the metre. */
export const M = 2.5

/** The surface a vertex is. */
export const CH = {
  paint: 0,
  chrome: 1,
  /** Black rubber: seals, the bumper strips, the tyre's tread blocks seen from afar. */
  trim: 2,
  /** Satin black: plastic, painted black steel, the grille's back, pillars blacked out. */
  satin: 3,
  tyre: 4,
  /** Painted steel: a rim, a bed, the chassis; takes the vertex colour, no lacquer. */
  steel: 5,
  /** A lamp's lens: clear coloured plastic over a faceted reflector. */
  lens: 6,
  /** Painted from the atlas: colour and alpha (the plate, the lettering). */
  decal: 7,
  /** Chrome where the atlas has alpha: badges and script. */
  decalChrome: 8,
  velour: 9,
  vinyl: 10,
  /** Crocheted lace: its holes are cut out. */
  lace: 11,
  carpet: 12,
  /** The underside: dark, gritty, rusty. */
  under: 13,
  /** Wood: a crate's boards, the dashboard's trim. */
  wood: 14,
  /** The chrome reflector behind a lens, and the lamp's bulb. */
  reflector: 15,
  /** Dull matte plastic: the dashboard, door cards, consoles. */
  plastic: 16,
  /** Rope and cord. */
  rope: 17,
  /** Lit plastic: the gauges' faces (decal with a glow when the lamps are on). */
  gauge: 18,
  /** The ground a parked vehicle stands on, seen from far: gravel or bare earth in its vertex colour. */
  ground: 19
} as const

/** The lamps, by index into the lamp uniform. */
export const LAMP = { none: 0, head: 1, tail: 2, brake: 3, indLeft: 4, indRight: 5, plate: 6, reverse: 7, dash: 8, fog: 9, side: 10 } as const
export const LAMPS = 11

/** The parts that move, by index into the part matrices; a vehicle names its own above these. */
export const PART = { body: 0, wheelFL: 1, wheelFR: 2, wheelRL: 3, wheelRR: 4, steering: 5 } as const
export const PARTS = 16

export type Lod = 'near' | 'mid' | 'far'

// ---------------------------------------------------------------- the builder

const _v = new Vector3(); const _n = new Vector3(); const _a = new Vector3(); const _b = new Vector3()

/**
 * Builds a vehicle's geometry: a transform stack, a current channel, part,
 * lamp, colour and grime, and shapes (quads, boxes, tubes, lathes, patches).
 * A mirroring transform is allowed: winding is turned for it.
 */
export class Shape {
  pos: number[] = []; nor: number[] = []; col: number[] = []; uv: number[] = []; inf: number[] = []; idx: number[] = []
  c = new Color(1, 1, 1)
  ch: number = CH.paint
  part: number = PART.body
  lamp: number = LAMP.none
  grime = 0
  M = new Matrix4()
  N = new Matrix3()
  private stack: Matrix4[] = []
  private flipped = false

  get n () { return this.pos.length / 3 }
  /** Whether the current frame mirrors (lettering must then run the other way). */
  get mirrored () { return this.flipped }
  get tris () { return this.idx.length / 3 }

  set (o: { ch?: number, col?: ColorRepresentation, part?: number, lamp?: number, grime?: number }) {
    if (o.ch !== undefined) { this.ch = o.ch }
    if (o.col !== undefined) { this.c.set(o.col) }
    if (o.part !== undefined) { this.part = o.part }
    if (o.lamp !== undefined) { this.lamp = o.lamp }
    if (o.grime !== undefined) { this.grime = o.grime }
    return this
  }

  /** Run `fn` with a transform applied after the current one. */
  with (m: Matrix4, fn: () => void) {
    this.stack.push(this.M.clone())
    this.M.multiply(m)
    this.sync()
    fn()
    this.M.copy(this.stack.pop() as Matrix4)
    this.sync()
  }

  /** Run `fn` at a place, turned about y, then x, then z (radians). */
  at (x: number, y: number, z: number, fn: () => void, ry = 0, rx = 0, rz = 0, s: number | [number, number, number] = 1) {
    const m = new Matrix4().makeTranslation(x, y, z)
    if (ry) { m.multiply(new Matrix4().makeRotationY(ry)) }
    if (rx) { m.multiply(new Matrix4().makeRotationX(rx)) }
    if (rz) { m.multiply(new Matrix4().makeRotationZ(rz)) }
    if (s !== 1) { const k = typeof s === 'number' ? [s, s, s] : s; m.multiply(new Matrix4().makeScale(k[0] as number, k[1] as number, k[2] as number)) }
    this.with(m, fn)
  }

  /** Run `fn` twice: as it is, and mirrored to the other side (z to -z). */
  both (fn: (side: 1 | -1) => void) {
    fn(1)
    this.with(new Matrix4().makeScale(1, 1, -1), () => fn(-1))
  }

  private sync () {
    this.N.getNormalMatrix(this.M)
    this.flipped = this.M.determinant() < 0
  }

  /** A vertex, in the current frame. */
  v (x: number, y: number, z: number, nx: number, ny: number, nz: number, u = 0, w = 0) {
    _v.set(x, y, z).applyMatrix4(this.M)
    _n.set(nx, ny, nz).applyMatrix3(this.N).normalize()
    this.pos.push(_v.x, _v.y, _v.z); this.nor.push(_n.x, _n.y, _n.z)
    this.col.push(this.c.r, this.c.g, this.c.b); this.uv.push(u, w)
    this.inf.push(this.ch, this.part, this.lamp, this.grime)
    return this.n - 1
  }
  vv (p: Vector3, n: Vector3, u = 0, w = 0) { return this.v(p.x, p.y, p.z, n.x, n.y, n.z, u, w) }

  tri (a: number, b: number, c: number) { if (this.flipped) { this.idx.push(a, c, b) } else { this.idx.push(a, b, c) } }
  quad (a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d) }

  /** A flat quad, corners counter-clockwise seen from the front; optional uvs per corner. */
  face (a: Vector3, b: Vector3, c: Vector3, d: Vector3, uvs?: number[]) {
    const n = _a.subVectors(c, a).cross(_b.subVectors(d, b)).normalize().clone()
    const u = uvs ?? [0, 0, 1, 0, 1, 1, 0, 1]
    const i = this.vv(a, n, u[0], u[1]); const j = this.vv(b, n, u[2], u[3]); const k = this.vv(c, n, u[4], u[5]); const l = this.vv(d, n, u[6], u[7])
    this.quad(i, j, k, l)
  }

  /**
   * A picture from the atlas on a flat quad: centred at `c`, `r` its
   * rightward and `u` its upward direction as the viewer sees it, `hw` and
   * `hh` its half sizes, `rect` the atlas's [u0, v0, u1, v1]. It faces r x u
   * and reads the right way round even in a mirrored frame.
   */
  decal (c: Vector3, r: Vector3, u: Vector3, hw: number, hh: number, rect: readonly [number, number, number, number]) {
    const [u0, v0, u1, v1] = rect
    const R = r.clone().multiplyScalar(hw); const U = u.clone().multiplyScalar(hh)
    const a = c.clone().sub(R).sub(U); const b = c.clone().add(R).sub(U); const cc = c.clone().add(R).add(U); const d = c.clone().sub(R).add(U)
    // In a mirrored frame the world sees the quad from the other side: swap left and right so it still reads.
    if (this.flipped) { this.face(b, a, d, cc, [u0, v0, u1, v0, u1, v1, u0, v1]) } else { this.face(a, b, cc, d, [u0, v0, u1, v0, u1, v1, u0, v1]) }
  }

  /** A box from its centre and half-sizes, with its six faces; `skip` names faces left off (+x -x +y -y +z -z). */
  box (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, skip = '') {
    const P = (sx: number, sy: number, sz: number) => new Vector3(cx + sx * hx, cy + sy * hy, cz + sz * hz)
    if (!skip.includes('+y')) { this.face(P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1)) }
    if (!skip.includes('-y')) { this.face(P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)) }
    if (!skip.includes('+x')) { this.face(P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1)) }
    if (!skip.includes('-x')) { this.face(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1)) }
    if (!skip.includes('+z')) { this.face(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)) }
    if (!skip.includes('-z')) { this.face(P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1)) }
  }

  /**
   * A box with its edges rounded by `r` (one segment per edge at `seg` 1, a
   * quarter round at more): the way a pressed or moulded part catches light.
   */
  rbox (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, r: number, seg = 2) {
    // The rounded-box rule: a point of the box's surface goes to the nearest point of the inner box, out by r along the way it came.
    const rr = Math.min(r, hx, hy, hz)
    const ih = [hx - rr, hy - rr, hz - rr]
    const s = Math.max(1, seg)
    const axis = (h: number, i: number) => {
      const out: number[] = [-h]
      for (let k = 1; k < s; k++) { out.push(-i - rr * Math.cos(k / s * Math.PI / 2)) }
      out.push(-i, i)
      for (let k = s - 1; k >= 1; k--) { out.push(i + rr * Math.cos(k / s * Math.PI / 2)) }
      out.push(h)
      return out
    }
    const ax = [axis(hx, ih[0] as number), axis(hy, ih[1] as number), axis(hz, ih[2] as number)]
    const put = (p: Vector3) => {
      const q = new Vector3(Math.max(-(ih[0] as number), Math.min(ih[0] as number, p.x)), Math.max(-(ih[1] as number), Math.min(ih[1] as number, p.y)), Math.max(-(ih[2] as number), Math.min(ih[2] as number, p.z)))
      const n = p.clone().sub(q)
      if (n.lengthSq() < 1e-12) { n.set(0, 0, 0) } else { n.normalize() }
      const o = q.addScaledVector(n, rr)
      return this.v(cx + o.x, cy + o.y, cz + o.z, n.x, n.y, n.z)
    }
    // Six faces: [fixed axis, sign, u axis, v axis]; u x v points out.
    const faces: Array<[number, number, number, number]> = [[0, 1, 1, 2], [0, -1, 2, 1], [1, 1, 2, 0], [1, -1, 0, 2], [2, 1, 0, 1], [2, -1, 1, 0]]
    const h = [hx, hy, hz]
    for (const [f, sg, ua, va] of faces) {
      const U = ax[ua] as number[]; const V = ax[va] as number[]
      const start = this.n
      for (const vv of V) {
        for (const uu of U) {
          const p = new Vector3()
          p.setComponent(f, sg * (h[f] as number)); p.setComponent(ua, uu); p.setComponent(va, vv)
          put(p)
        }
      }
      const W = U.length
      for (let j = 0; j < V.length - 1; j++) {
        for (let i = 0; i < W - 1; i++) {
          const a = start + j * W + i
          this.quad(a, a + 1, a + W + 1, a + W)
        }
      }
    }
  }

  /** A tube along a path, radius per point (or one), `sides` round, ends optionally capped. */
  tube (path: Vector3[], r: number | number[], sides = 6, caps = false, up = new Vector3(0, 1, 0)) {
    const N = path.length
    const t = new Vector3(); const a = new Vector3(); const b = new Vector3()
    const start = this.n
    for (let i = 0; i < N; i++) {
      const p = path[i] as Vector3
      t.subVectors(path[Math.min(N - 1, i + 1)] as Vector3, path[Math.max(0, i - 1)] as Vector3).normalize()
      a.copy(Math.abs(t.dot(up)) > 0.95 ? new Vector3(1, 0, 0) : up).cross(t).normalize()
      b.crossVectors(t, a)
      const rr = typeof r === 'number' ? r : (r[i] as number)
      for (let j = 0; j <= sides; j++) {
        const ang = j / sides * Math.PI * 2
        const n = a.clone().multiplyScalar(Math.cos(ang)).addScaledVector(b, Math.sin(ang))
        this.vv(p.clone().addScaledVector(n, rr), n, j / sides, i / Math.max(1, N - 1))
      }
    }
    const W = sides + 1
    for (let i = 0; i < N - 1; i++) {
      for (let j = 0; j < sides; j++) {
        const p = start + i * W + j
        this.quad(p, p + 1, p + W + 1, p + W)
      }
    }
    if (caps) {
      for (const [i, sg] of [[0, -1], [N - 1, 1]] as const) {
        t.subVectors(path[Math.min(N - 1, i + 1)] as Vector3, path[Math.max(0, i - 1)] as Vector3).normalize().multiplyScalar(sg)
        const c = this.vv(path[i] as Vector3, t)
        for (let j = 0; j < sides; j++) {
          const p = start + i * W + j; const q = p + 1
          if (sg > 0) { this.tri(c, p, q) } else { this.tri(c, q, p) }
        }
      }
    }
  }

  /**
   * A body of revolution about the local x axis (a wheel's axle): `prof` is
   * [x, r] pairs along the axis; normals from the profile; `seg` round.
   * Pass `smooth` false for a profile with corners (each span its own normals).
   */
  lathe (prof: Array<[number, number]>, seg: number, smooth = true, a0 = 0, a1 = Math.PI * 2) {
    const P = prof.length
    const nrm: Array<[number, number]> = []
    for (let i = 0; i < P; i++) {
      const p0 = prof[Math.max(0, i - 1)] as [number, number]; const p1 = prof[Math.min(P - 1, i + 1)] as [number, number]
      const dx = p1[0] - p0[0]; const dr = p1[1] - p0[1]
      const l = Math.hypot(dx, dr) || 1
      nrm.push([-dr / l, dx / l])
    }
    const ring = (i: number, nx: number, nr: number) => {
      const [x, r] = prof[i] as [number, number]
      const s = this.n
      for (let j = 0; j <= seg; j++) {
        const a = a0 + (a1 - a0) * j / seg
        const c = Math.cos(a); const sn = Math.sin(a)
        this.v(x, r * c, r * sn, nx, nr * c, nr * sn, j / seg, i / (P - 1))
      }
      return s
    }
    if (smooth) {
      const starts: number[] = []
      for (let i = 0; i < P; i++) { const nn = nrm[i] as [number, number]; starts.push(ring(i, nn[0], nn[1])) }
      for (let i = 0; i < P - 1; i++) {
        const A = starts[i] as number; const B = starts[i + 1] as number
        for (let j = 0; j < seg; j++) { this.quad(A + j, A + j + 1, B + j + 1, B + j) }
      }
    } else {
      for (let i = 0; i < P - 1; i++) {
        const [x0, r0] = prof[i] as [number, number]; const [x1, r1] = prof[i + 1] as [number, number]
        const dx = x1 - x0; const dr = r1 - r0; const l = Math.hypot(dx, dr) || 1
        const A = ring(i, -dr / l, dx / l); const B = ring(i + 1, -dr / l, dx / l)
        for (let j = 0; j < seg; j++) { this.quad(A + j, A + j + 1, B + j + 1, B + j) }
      }
    }
  }

  /**
   * A surface through a grid of points (rows i, columns j), its normals from
   * the grid. `pick(i, j)` may give each cell its own surface, or false to
   * leave it out (a window cut from a panel); `into` takes cells for another
   * builder (the glass). `flip` turns it to face the other way.
   */
  patch (g: Vector3[][], o: { flip?: boolean, pick?: (i: number, j: number) => false | { ch?: number, col?: ColorRepresentation, into?: Shape, grime?: number, lamp?: number, inset?: number }, uv?: (i: number, j: number) => [number, number] } = {}) {
    const R = g.length; const C = (g[0] as Vector3[]).length
    const P = (i: number, j: number) => (g[Math.max(0, Math.min(R - 1, i))] as Vector3[])[Math.max(0, Math.min(C - 1, j))] as Vector3
    const nrm: Vector3[][] = []
    for (let i = 0; i < R; i++) {
      const row: Vector3[] = []
      for (let j = 0; j < C; j++) {
        const du = _a.subVectors(P(i + 1, j), P(i - 1, j))
        const dv = _b.subVectors(P(i, j + 1), P(i, j - 1))
        const n = new Vector3().crossVectors(du, dv)
        if (n.lengthSq() < 1e-14) {
          // A collapsed edge (a row or a column shrunk to a point): take its direction from the neighbours on either side.
          const pickDir = (cands: Vector3[]) => cands.find(c => c.lengthSq() > 1e-14) ?? cands[0] as Vector3
          const du2 = pickDir([du.clone(), new Vector3().subVectors(P(i + 1, j + 1), P(i - 1, j + 1)), new Vector3().subVectors(P(i + 1, j - 1), P(i - 1, j - 1))])
          const dv2 = pickDir([dv.clone(), new Vector3().subVectors(P(i + 1, j + 1), P(i + 1, j - 1)), new Vector3().subVectors(P(i - 1, j + 1), P(i - 1, j - 1))])
          n.crossVectors(du2, dv2)
        }
        n.normalize()
        if (o.flip) { n.negate() }
        row.push(n)
      }
      nrm.push(row)
    }
    const keep = { ch: this.ch, col: this.c.clone(), grime: this.grime, lamp: this.lamp }
    for (let i = 0; i < R - 1; i++) {
      for (let j = 0; j < C - 1; j++) {
        const k = o.pick ? o.pick(i, j) : {}
        if (k === false) { continue }
        const S = k.into ?? this
        if (S !== this) { S.part = this.part; S.M.copy(this.M); S.sync() }
        S.ch = k.ch ?? keep.ch
        if (k.col !== undefined) { S.c.set(k.col) } else { S.c.copy(keep.col) }
        S.grime = k.grime ?? keep.grime
        S.lamp = k.lamp ?? keep.lamp
        const ins = k.inset ?? 0
        const corner = (a: number, b: number) => {
          const p = P(a, b); const n = (nrm[a] as Vector3[])[b] as Vector3
          const uvv = o.uv ? o.uv(a, b) : [b / (C - 1), a / (R - 1)]
          return S.v(p.x - n.x * ins, p.y - n.y * ins, p.z - n.z * ins, n.x, n.y, n.z, uvv[0], uvv[1])
        }
        const a = corner(i, j); const b = corner(i + 1, j); const c = corner(i + 1, j + 1); const d = corner(i, j + 1)
        if (o.flip) { S.quad(a, d, c, b) } else { S.quad(a, b, c, d) }
      }
    }
    this.ch = keep.ch; this.c.copy(keep.col); this.grime = keep.grime; this.lamp = keep.lamp
  }

  /** A flat outline (counter-clockwise points in x, y) extruded `depth` along z, front at z = 0 facing +z. */
  slab (pts: Array<[number, number]>, depth: number, sides = true, uvOf?: (x: number, y: number) => [number, number]) {
    const n = pts.length
    let cx = 0; let cy = 0
    for (const [x, y] of pts) { cx += x; cy += y }
    cx /= n; cy /= n
    const uvf = uvOf ?? ((x: number, y: number) => [x, y] as [number, number])
    const c0 = this.v(cx, cy, 0, 0, 0, 1, ...uvf(cx, cy))
    const ring: number[] = []
    for (const [x, y] of pts) { ring.push(this.v(x, y, 0, 0, 0, 1, ...uvf(x, y))) }
    for (let i = 0; i < n; i++) { this.tri(c0, ring[i] as number, ring[(i + 1) % n] as number) }
    if (sides && depth > 0) {
      for (let i = 0; i < n; i++) {
        const [x0, y0] = pts[i] as [number, number]; const [x1, y1] = pts[(i + 1) % n] as [number, number]
        const dx = x1 - x0; const dy = y1 - y0; const l = Math.hypot(dx, dy) || 1
        const nx = dy / l; const ny = -dx / l
        const a = this.v(x0, y0, 0, nx, ny, 0); const b = this.v(x0, y0, -depth, nx, ny, 0)
        const c = this.v(x1, y1, -depth, nx, ny, 0); const d = this.v(x1, y1, 0, nx, ny, 0)
        this.quad(a, b, c, d)
      }
    }
  }

  /** Append another builder's geometry as it is. */
  add (o: Shape) {
    const base = this.n
    this.pos.push(...o.pos); this.nor.push(...o.nor); this.col.push(...o.col); this.uv.push(...o.uv); this.inf.push(...o.inf)
    for (const i of o.idx) { this.idx.push(i + base) }
  }

  geometry (): BufferGeometry {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3))
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3))
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    g.setAttribute('aInfo', new Float32BufferAttribute(this.inf, 4))
    g.setIndex(this.n > 65535 ? this.idx : this.idx)
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}

// ---------------------------------------------------------------- the material

/** The uniforms a vehicle's materials share. */
export interface VehicleUniforms {
  uPart: IUniform<Matrix4[]>
  uLamp: IUniform<number[]>
  uAtlas: IUniform<CanvasTexture | null>
  /** Paint: how chalky (single-stage enamel) 0..1, how much the flake shows 0..1. */
  uChalk: IUniform<number>
  uFlake: IUniform<number>
  /** The tyre's flattening below the ground, local y. */
  uGround: IUniform<number>
  /** How dusty the whole vehicle is, 0..1. */
  uDust: IUniform<number>
  /** 1 when the vehicle has been driven off its parking place: the ground drawn with it (the far patch, the loose stones) stays behind. */
  uAway: IUniform<number>
  /** 1 while the eye sits inside this vehicle: its glass is seen through as glass is from inside, not as the mirror it is from outside. */
  uInside: IUniform<number>
  /**
   * The wipers, for the drops on the screen: (phase through a stroke 0..1, seconds a stroke takes, 1 while they
   * work or have worked, seconds since they last parked); and the rate at which the rain sets drops back on the
   * glass, a share of the most there can be a second.
   */
  uWipe: IUniform<Vector4>
  uWipeRate: IUniform<number>
  /** Where they sweep: the screen's foot height and its slant length a metre of height, the two pivots' z; the blades' reach and sweep. */
  uWipeGeo: IUniform<Vector4>
  uWipeArm: IUniform<Vector4>
}

export function vehicleUniforms (atlas: CanvasTexture | null): VehicleUniforms {
  return {
    uPart: { value: Array.from({ length: PARTS }, () => new Matrix4()) },
    uLamp: { value: new Array(LAMPS).fill(0) },
    uAtlas: { value: atlas },
    uChalk: { value: 0 },
    uFlake: { value: 1 },
    uGround: { value: 0 },
    uDust: { value: 0.3 },
    uAway: { value: 0 },
    uInside: { value: 0 },
    uWipe: { value: new Vector4(0, 1.3, 0, 1000) },
    uWipeRate: { value: 0 },
    uWipeGeo: { value: new Vector4(0, 1, 0, 0) },
    uWipeArm: { value: new Vector4(0, 0, 0, 0) }
  }
}

const NOISE = /* glsl */`
float vH (vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vH2 (vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vN (vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(vH(i), vH(i + vec3(1, 0, 0)), f.x), mix(vH(i + vec3(0, 1, 0)), vH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(vH(i + vec3(0, 0, 1)), vH(i + vec3(1, 0, 1)), f.x), mix(vH(i + vec3(0, 1, 1)), vH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float vF (vec3 p) { return vN(p) * 0.5 + vN(p * 2.03) * 0.3 + vN(p * 4.1) * 0.2; }
`

const VERT_HEAD = /* glsl */`
attribute vec4 aInfo;
uniform mat4 uPart[${PARTS}];
uniform float uGround;
uniform float uAway;
varying vec4 vInfo;
varying vec3 vObj;
varying vec3 vObjN;
varying vec3 vWorldN;
varying vec3 vWorldP;
varying vec2 vUvA;
`

/** The part's matrix: carries its vertices and normals (vertex shader). */
const VERT_NORMAL = /* glsl */`
int partI = int(aInfo.y + 0.5);
mat4 partM = uPart[partI];
vec3 objectNormal = mat3(partM) * vec3(normal);
#ifdef USE_TANGENT
  vec3 objectTangent = vec3(tangent.xyz);
#endif
`

const VERT_POS = /* glsl */`
vec3 transformed = (partM * vec4(position, 1.0)).xyz;
vInfo = aInfo;
vUvA = uv;
vObj = position;
vObjN = normal;
// A tyre flattens where it meets the ground: the contact patch, a little bulge to the side.
if (partI >= 1 && partI <= 4 && aInfo.x > 3.5 && aInfo.x < 4.5 && transformed.y < uGround) {
  float pen = uGround - transformed.y;
  transformed.y = uGround;
  vec3 axle = (partM * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  transformed.z += sign(transformed.z - axle.z) * pen * 0.25;
}
// Away from its place, the patch of ground it was parked on is not carried along: folded to nothing. (Only what
// lies at the ground: the soil in the truck's bed rides with it.)
if (uAway > 0.5 && aInfo.x > 18.5 && aInfo.x < 19.5 && position.y < 0.1) { transformed = vec3(0.0); }
`

const VERT_WORLD = /* glsl */`
#include <worldpos_vertex>
vWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWorldN = normalize(mat3(modelMatrix) * objectNormal);
`

/**
 * The opaque material of a vehicle: every surface in one program, chosen per
 * vertex. Rain and snow follow the scene's (precip.ts, OUTSIDE).
 */
export function vehicleMaterial (u: VehicleUniforms): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.5, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03,
    sheen: 0.01, sheenRoughness: 0.5, sheenColor: new Color(0, 0, 0), side: FrontSide
  })
  m.name = 'vehicle'
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u, OUTSIDE)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_HEAD)
      .replace('#include <beginnormal_vertex>', VERT_NORMAL)
      .replace('#include <begin_vertex>', VERT_POS)
      .replace('#include <worldpos_vertex>', VERT_WORLD)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uLamp[${LAMPS}];
        uniform sampler2D uAtlas;
        uniform float uChalk; uniform float uFlake; uniform float uDust;
        uniform float uWet; uniform float uSnow; uniform vec3 uSnowSky; uniform float uInside;
        varying vec4 vInfo; varying vec3 vObj; varying vec3 vObjN; varying vec3 vWorldN; varying vec3 vWorldP; varying vec2 vUvA;
        ${NOISE}
        float vCh; float vRough; float vMetal; float vCoat; vec3 vSheen; float vHgt; float vWetK; float vSnowK;`)
      .replace('#include <color_fragment>', /* glsl */`
        #include <color_fragment>
        vCh = floor(vInfo.x + 0.5);
        float grime = vInfo.w;
        vRough = 0.5; vMetal = 0.0; vCoat = 0.0; vSheen = vec3(0.0); vHgt = 0.0;
        vec3 base = diffuseColor.rgb;
        vec3 up = normalize(vWorldN);
        float low = 1.0 - smoothstep(0.12, 0.62, vObj.y);
        float dustN = vF(vObj * 7.0);
        if (vCh == 0.0) {
          // Paint: colour coat; metallic flake glints under the lacquer; single-stage enamel chalks instead.
          float fl = vH(floor(vObj * 2400.0));
          diffuseColor.rgb = base * (1.0 + uFlake * 0.35 * (step(0.82, fl) * (fl - 0.82) * 6.0 - 0.15));
          vRough = mix(0.2, 0.5, uChalk);
          vMetal = 0.35 * uFlake;
          vCoat = mix(1.0, 0.25, uChalk);
          float chalk = uChalk * (0.6 + 0.4 * smoothstep(0.0, 0.8, up.y)) * (0.7 + 0.6 * vF(vObj * 3.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.85, 0.80), clamp(chalk * 0.25, 0.0, 1.0));
          vRough += chalk * 0.25;
          // Rust where the vertex says (seams, edges): blooms with a halo of brown.
          float rustN = vF(vObj * 23.0);
          float rust = smoothstep(0.55, 0.85, grime * 0.9 + rustN * 0.55 - 0.35) * step(0.01, uChalk);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.42, 0.2, 0.08), vec3(0.24, 0.11, 0.05), vN(vObj * 90.0)), rust);
          vRough = mix(vRough, 0.85, rust); vCoat *= 1.0 - rust; vMetal *= 1.0 - rust;
        } else if (vCh == 1.0 || vCh == 15.0) {
          // A reflector takes its vertex colour: white in a lamp's bowl, darker for a mirror's silvered glass.
          diffuseColor.rgb = vCh == 1.0 ? vec3(0.86, 0.87, 0.88) : vec3(0.92) * base;
          vRough = 0.07 + 0.08 * vN(vObj * 60.0) * uChalk + 0.03 * grime;
          vMetal = 1.0;
          float pit = step(0.985 - 0.04 * grime, vH(floor(vObj * 900.0)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.35, 0.22, 0.12), pit * 0.7);
          vRough = mix(vRough, 0.6, pit);
        } else if (vCh == 2.0) {
          diffuseColor.rgb = base * 0.045 / max(base.g, 0.001) * 0.9;
          diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.03));
          vRough = 0.62;
        } else if (vCh == 3.0) {
          diffuseColor.rgb = base;
          vRough = 0.45; vCoat = 0.15;
        } else if (vCh == 4.0) {
          // Tyre: very dark grey, greyer in the shoulders where dust settles.
          float side = abs(vObjN.z);
          diffuseColor.rgb = vec3(0.034, 0.034, 0.035) * (0.9 + 0.2 * vN(vObj * 200.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.12, 0.1), (0.1 + 0.2 * grime) * dustN * side);
          vRough = 0.86;
        } else if (vCh == 5.0) {
          diffuseColor.rgb = base;
          vRough = 0.42 + 0.2 * grime; vCoat = 0.1;
          float rust = smoothstep(0.6, 0.9, grime * 0.8 + vF(vObj * 30.0) * 0.5 - 0.2);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.17, 0.07), rust);
        } else if (vCh == 6.0) {
          // A lens: clear coloured plastic; behind it a faceted reflector catching light in rows.
          // Small square prisms moulded into the glass, fluted down their middles; the silvered bowl shows through.
          vec2 lq = vec2((vObj.z + vObj.x) * 130.0, vObj.y * 100.0);
          vec2 lf = abs(fract(lq) - 0.5) * 2.0;
          float prism = 1.0 - pow(max(lf.x, lf.y), 8.0) * 0.3;
          float flute = 0.5 + 0.5 * cos(fract(lq.x) * 6.2832);
          diffuseColor.rgb = base * (0.6 + 0.2 * flute) * prism;
          vRough = 0.08; vCoat = 1.0; vMetal = 0.55;
          // A red lens is deep, nearly black-red by day: thick tinted acrylic over the silvered bowl, which shows
          // through only as a sparkle where a facet turns the light back; horizontal ribs moulded across it in rows.
          if (base.r > base.g * 4.0 + 0.02 && base.r > base.b * 4.0 + 0.02) {
            float rib = smoothstep(0.0, 0.12, abs(fract(vObj.y * 42.0) - 0.5));
            diffuseColor.rgb = vec3(0.16, 0.006, 0.008) * (0.55 + 0.45 * rib) * (0.75 + 0.25 * flute) * prism;
            float spark = step(0.975, vH(floor(vec3(lq, vObj.z * 7.0))));
            vMetal = mix(0.1, 0.85, spark);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.03, 0.025), spark);
            vRough = mix(0.12, 0.06, spark); vCoat = 0.6;
          }
        } else if (vCh == 7.0 || vCh == 8.0 || vCh == 18.0) {
          vec4 t = texture2D(uAtlas, vUvA);
          if (vCh == 8.0) {
            if (t.a < 0.5) discard;
            diffuseColor.rgb = vec3(0.86); vMetal = 1.0; vRough = 0.1 + 0.3 * (1.0 - t.r);
          } else {
            if (t.a < 0.3) discard;
            diffuseColor.rgb = t.rgb;
            vRough = vCh == 18.0 ? 0.3 : 0.4; vHgt = 1.0 - dot(t.rgb, vec3(0.33));
          }
        } else if (vCh == 9.0) {
          // Velour: a soft pile; its sheen runs across it.
          diffuseColor.rgb = base * (0.92 + 0.12 * vN(vObj * 300.0));
          vRough = 0.9; vSheen = base * 1.6 + 0.04;
        } else if (vCh == 10.0) {
          diffuseColor.rgb = base * (0.95 + 0.08 * vN(vObj * 400.0));
          vRough = 0.48; vCoat = 0.1;
        } else if (vCh == 11.0) {
          // Lace: a crochet of rings and a net between, the holes cut out.
          vec2 q = vUvA * vec2(90.0, 90.0);
          vec2 cell = fract(q) - 0.5;
          float ring = abs(length(cell) - 0.3);
          vec2 q2 = fract(q * 4.0) - 0.5;
          float net = min(abs(q2.x), abs(q2.y));
          if (ring > 0.07 && net > 0.08 && length(cell) > 0.12) discard;
          // Cotton, a little yellowed: not paper white, which glares through the tinted glass.
          diffuseColor.rgb = vec3(0.78, 0.76, 0.71);
          vRough = 0.85; vSheen = vec3(0.3);
        } else if (vCh == 12.0) {
          diffuseColor.rgb = base * (0.85 + 0.25 * vN(vObj * 500.0));
          vRough = 0.95; vSheen = base;
        } else if (vCh == 13.0) {
          diffuseColor.rgb = mix(vec3(0.05, 0.045, 0.04), vec3(0.16, 0.1, 0.06), vF(vObj * 9.0) * (0.4 + grime));
          vRough = 0.9;
        } else if (vCh == 19.0) {
          // Toward its edge (the grime slot) fewer and fewer specks of it are drawn, scattered: the ground beneath
          // shows between them, so seen from far it thins out instead of ending at a line.
          if (grime > 0.0 && vN(vObj * 3.2) * 0.75 + vH(floor(vWorldP * 10.0)) * 0.25 < grime * 1.05 - 0.05) discard;
          diffuseColor.rgb = base * (0.85 + 0.3 * vN(vObj * 40.0));
          vRough = 0.95;
        } else if (vCh == 14.0) {
          // Wood: grain along the board (u), each board its own tone.
          float g = vN(vec3(vUvA.x * 3.0, vUvA.y * 60.0, 0.0)) * 0.6 + vN(vec3(vUvA.x * 12.0, vUvA.y * 240.0, 1.0)) * 0.4;
          diffuseColor.rgb = base * (0.8 + 0.35 * g);
          vRough = 0.75;
        } else if (vCh == 16.0) {
          diffuseColor.rgb = base * (0.96 + 0.06 * vN(vObj * 600.0));
          vRough = 0.7;
        } else if (vCh == 17.0) {
          float tw = fract((vUvA.x * 4.0 + vUvA.y * 60.0));
          diffuseColor.rgb = base * (0.75 + 0.35 * smoothstep(0.0, 0.5, tw) * smoothstep(1.0, 0.5, tw));
          vRough = 0.95;
        }
        // Dust: thrown up by the wheels along the sills and the lower panels, settled on what faces up.
        if (vCh != 6.0 && vCh != 11.0 && vCh < 7.0 || vCh == 13.0 || vCh == 16.0) {
          // On what faces up an even film, only its finest grain varying; low on the flanks, heavier toward the sills.
          float film = 0.14 * smoothstep(0.6, 1.0, up.y) * (0.85 + 0.15 * vN(vObj * 80.0));
          float d = uDust * (low * (0.55 + 0.45 * dustN) + film + 0.5 * grime * (0.6 + 0.4 * dustN));
          // Tyres are dressed black; what dust they carry is grey, and little of it.
          if (vCh == 4.0) { d *= 0.3; }
          d = clamp(d, 0.0, 0.85);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.38, 0.32), d * 0.55);
          vRough = mix(vRough, 0.8, d * 0.8); vCoat *= 1.0 - d * 0.7;
        }
        // Rain: darker cloth and rubber, beads on the lacquer and the glass (in the normal), wet gloss below.
        vWetK = uWet;
        if (vCh == 4.0 || vCh == 9.0 || vCh == 13.0) { diffuseColor.rgb *= 1.0 - 0.35 * vWetK * step(vObj.y, 0.7); }
        // Snow, on what is flat and faces up, in drifts that thin to the edges.
        float pn = vN(vWorldP * 1.4) * 0.6 + vN(vWorldP * 5.0) * 0.4;
        vSnowK = smoothstep(0.0, 0.08, uSnow * smoothstep(0.55 + 0.25 * pn, 0.92, up.y) * 1.2 - (1.0 - uSnow) * 0.5 * pn - 0.05);
        if (vCh == 11.0 || vCh == 9.0 || vCh == 12.0 || vCh == 16.0 || vCh == 10.0) { vSnowK = 0.0; }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.88, 0.91) * (0.95 + 0.05 * vH(floor(vWorldP * 60.0))), vSnowK);
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(vRough, 0.8, vSnowK);
        roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.5, vWetK * (vCh == 0.0 || vCh == 4.0 || vCh == 5.0 || vCh == 3.0 ? 1.0 : 0.3));`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = vMetal * (1.0 - vSnowK);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // Rain beads on lacquer and chrome: little domes, by the derivatives of their height.
          float bead = 0.0;
          if (vWetK > 0.01 && (vCh == 0.0 || vCh == 1.0 || vCh == 6.0)) {
            vec3 q = vObj * 90.0;
            vec3 cq = floor(q);
            vec3 f = fract(q) - 0.5 - (vec3(vH(cq), vH(cq + 7.1), vH(cq + 3.3)) - 0.5) * 0.4;
            float r = 0.12 + 0.16 * vH(cq + 1.7);
            float dd = length(f);
            // Fewer than a cell each, and gone where a cell is under a few pixels: there they only sparkle.
            bead = step(0.55, vH(cq + 9.0)) * smoothstep(r, 0.0, dd) * vWetK * (1.0 - smoothstep(0.2, 0.5, length(fwidth(q))));
          }
          float h = bead * 0.003 + vHgt * 0.0007;
          if (h > 0.0) {
            vec2 dh = vec2(dFdx(h), dFdy(h));
            vec3 sx = normalize(dFdx(-vViewPosition)); vec3 sy = normalize(dFdy(-vViewPosition));
            vec3 r1 = cross(sy, normal); vec3 r2 = cross(normal, sx);
            float det = dot(sx, r1);
            vec3 g = sign(det) * (dh.x * r1 + dh.y * r2);
            normal = normalize(abs(det) * normal - g * 30.0);
          }
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          int li = int(vInfo.z + 0.5);
          float lit = 0.0;
          ${Array.from({ length: LAMPS }, (_, i) => `if (li == ${i}) { lit = uLamp[${i}]; }`).join(' ')}
          if (li > 0 && lit > 0.0) {
            vec3 lc = vCh == 15.0 ? vec3(1.0, 0.92, 0.78) : diffuseColor.rgb / max(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), 0.01);
            float fac = vCh == 6.0 ? 0.8 + 0.2 * cos(fract((vObj.z + vObj.x) * 130.0) * 6.2832) : 1.0;
            // Red glass lit from behind stays red: a white-hot core reads pink.
            float hot = vCh == 18.0 ? 0.4 : (lc.g < 0.5 && lc.b < 0.5 ? 1.1 : 3.0);
            // The dials and the radio, lit at night from behind through green filters, as the cars of the time had them.
            // Only what is printed light on them glows: the black between stays dark.
            if (vCh == 18.0) { lc = diffuseColor.rgb * 2.2 * mix(vec3(1.0), vec3(0.45, 1.0, 0.62), smoothstep(0.4, 0.9, lit)); }
            // A lit red lens: the bulb's glow is brightest at the middle of each moulded cell and along each rib, and
            // stays red: held under the level where the picture's tone curve would bleach it to pink.
            if (vCh == 6.0 && lc.r > 0.9 && lc.g < 0.25 && lc.b < 0.25) {
              vec2 cq = vec2((vObj.z + vObj.x) * 130.0, vObj.y * 100.0);
              vec2 cf = abs(fract(cq) - 0.5) * 2.0;
              float cell = 1.0 - 0.45 * max(cf.x, cf.y) * max(cf.x, cf.y);
              float ribL = smoothstep(0.0, 0.12, abs(fract(vObj.y * 42.0) - 0.5));
              lc = vec3(1.0, 0.045, 0.02); fac = cell * (0.75 + 0.25 * ribL); hot = 0.55;
            }
            totalEmissiveRadiance += lc * lit * fac * hot;
          }
        }`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        // The scene's sky map is warm and pale toward its horizon: at full strength a dark lacquer seen along
        // its length turns the colour of that horizon, so paint takes less of it than chrome and glass do.
        // Inside the cabin the sky is mostly roof: the cloth, the carpet, the dash and the lace see little of it.
        if (vCh == 9.0 || vCh == 10.0 || vCh == 11.0 || vCh == 12.0 || vCh == 16.0) {
          // Seen from the seat, the eye has adapted to the cabin: what faces the glass and the sky through it (the
          // dash's top, the cappings) reads in its forms, not as a dark mass.
          float seen = uInside * (0.5 + 0.5 * smoothstep(0.0, 0.9, normalize(vWorldN).y));
          iblIrradiance *= mix(0.18, 0.5, seen); radiance *= 0.2;
          // And the sun reaches in only in patches, through tinted glass: the cabin reads dark from outside.
          reflectedLight.directDiffuse *= 0.4; reflectedLight.directSpecular *= 0.4;
        }
        // Looking down on a roof, the pale zenith would sit on its crown as a blotch: less of it there. Seen along
        // the roof from beside the car it keeps the sky's sheen, or the roof goes black and the car looks open.
        if (vCh == 0.0) {
          float fromAbove = smoothstep(0.45, 0.85, normalize(cameraPosition - vWorldP).y);
          float zen = mix(0.45, 0.22, smoothstep(0.75, 1.0, normalize(vWorldN).y) * fromAbove);
          radiance *= zen;
          #ifdef USE_CLEARCOAT
          clearcoatRadiance *= zen;
          #endif
        }`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.clearcoat = vCoat * (1.0 - vSnowK);
        material.sheenColor = vSheen;`)
  }
  m.customProgramCacheKey = () => 'vehicle-4'
  return m
}

/**
 * The glass: clear, faintly green, reflecting more at a glancing angle, and
 * seen through to the cabin; rain runs on it and dust lies on the rear deck's.
 */
export function glassMaterial (u: VehicleUniforms, tint: ColorRepresentation = '#9fb3ad'): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({
    color: new Color(tint), roughness: 0.03, metalness: 0, transparent: true, opacity: 1, depthWrite: false, side: DoubleSide, envMapIntensity: 1.25
  })
  m.name = 'vehicleGlass'
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u, OUTSIDE)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_HEAD)
      .replace('#include <beginnormal_vertex>', VERT_NORMAL)
      .replace('#include <begin_vertex>', VERT_POS)
      .replace('#include <worldpos_vertex>', VERT_WORLD)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uWet; uniform float uSnow; uniform float uDust; uniform float uLamp[${LAMPS}]; uniform float uInside;
        uniform vec4 uWipe; uniform float uWipeRate; uniform vec4 uWipeGeo; uniform vec4 uWipeArm;
        varying vec4 vInfo; varying vec3 vObj; varying vec3 vObjN; varying vec3 vWorldN; varying vec3 vWorldP; varying vec2 vUvA;
        ${NOISE}
        // How long since a blade last swept this point of the screen, in seconds (long where none reaches).
        float wipeSince (vec3 o, vec3 on) {
          if (uWipe.z < 0.5 || on.x < 0.25 || uWipeArm.x <= 0.0) { return 1000.0; }
          vec2 uv = vec2(o.z, (o.y - uWipeGeo.x) * uWipeGeo.y);
          float best = 1000.0;
          for (int i = 0; i < 2; i++) {
            vec2 d = uv - vec2(i == 0 ? uWipeGeo.z : uWipeGeo.w, 0.0);
            float r = length(d);
            if (r < uWipeArm.x * 0.22 || r > uWipeArm.x) { continue; }
            // Parked the blade lies toward -z (an angle of pi); it sweeps up through uWipeArm.y.
            float f = (3.14159 - atan(d.y, d.x)) / uWipeArm.y;
            if (f < 0.0 || f > 1.0) { continue; }
            // The blade's angle goes as (1 - cos 2 pi phase) / 2: it passes f going up at p1 and coming down at p2.
            float p = uWipe.x; float p1 = acos(1.0 - 2.0 * f) / 6.28318; float p2 = 1.0 - p1;
            float t = p < p1 ? p - p2 + 1.0 : (p < p2 ? p - p1 : p - p2);
            best = min(best, t * uWipe.y + uWipe.w);
          }
          return best;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float gTint = vInfo.w;
        float gDrop = 0.0; vec2 gDf = vec2(0.0); float gDd = 1.0; float gDr = 0.2;
        // Outside in daylight a car's glass shows the sky and what is round it, green-grey, the cabin a dim shape
        // behind: drawn as a tinted mirror (most of its colour goes to what it reflects) over a darkened view in.
        // With the glass drawn nearly metallic this colour is how much it reflects: about 0.55, green-grey.
        diffuseColor.rgb = vec3(0.5, 0.57, 0.54) * mix(1.0, 0.8, gTint);
        // Seen from outside it is not a mirror but glass: two faces of it reflect what is above them, a few per cent
        // square on and much more at a slant (Fresnel, which the lighting below does), and what comes through from
        // the cabin is the cabin's own shade, dim and green behind the tint. The body of the glass is that shade.
        if (uInside < 0.5) { diffuseColor.rgb = vec3(0.010, 0.014, 0.013) * mix(1.0, 0.7, gTint); }`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = uInside > 0.5 ? 0.82 : 0.0;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float gDust = uDust * smoothstep(0.55, 0.9, vF(vObj * 9.0)) * 0.25;
        roughnessFactor = 0.03 + gDust;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (uWet > 0.01) {
          // Drops on the glass, and runs where they have joined and slid.
          // On the glass's own face (across it, and up it however it leans), each cell with a drop or none, scattered
          // within it and of its own size.
          // (Up a screen leaning back, x falls as y rises: y - 0.6 x grows about as the distance up the glass does.)
          vec2 gq = (abs(vObjN.z) > 0.5 ? vec2(vObj.x, vObj.y) : vec2(vObj.z, vObj.y - sign(vObjN.x) * vObj.x * 0.6)) * 55.0;
          vec2 cg = floor(gq);
          vec3 cq = vec3(cg, floor(vObj.x * 4.0));
          vec2 f = fract(gq) - 0.5 - (vec2(vH(cq + 1.3), vH(cq + 5.9)) - 0.5) * 0.5;
          float d = length(f * vec2(1.0, 0.85));
          float rd = 0.1 + 0.2 * vH(cq + 3.7);
          // Fewer where a blade has passed lately: the rain sets them back at its rate.
          float dens = clamp(wipeSince(vObj, vObjN) * uWipeRate, 0.0, 1.0);
          if (uWipeRate <= 0.0) { dens = 1.0; }
          float h = step(1.0 - 0.6 * dens, vH(cq)) * smoothstep(rd, rd * 0.4, d) * uWet;
          gDrop = h; gDf = f; gDd = d; gDr = rd;
          vec2 dh = vec2(dFdx(h), dFdy(h));
          vec3 sx = normalize(dFdx(-vViewPosition)); vec3 sy = normalize(dFdy(-vViewPosition));
          vec3 r1 = cross(sy, normal); vec3 r2 = cross(normal, sx);
          float det = dot(sx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2) * 0.12);
        }`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        // From outside, what the glass mirrors near the level is the wood and the hillside round it, not the open
        // sky the scene's map holds there: only what it sends up steeply is sky; the rest is dark green-grey.
        if (uInside < 0.5) {
          vec3 gr = (vec4(reflect(-geometryViewDir, geometryNormal), 0.0) * viewMatrix).xyz;
          // Two faces reflect, the outer and the inner: about twice what one surface of glass gives.
          radiance *= mix(vec3(0.14, 0.17, 0.15), vec3(1.0), smoothstep(0.45, 0.92, gr.y)) * 1.8;
        }`)
      .replace('#include <opaque_fragment>', `
        {
          float ndv = abs(dot(normalize(normal), normalize(vViewPosition)));
          // Square on the cabin shows dimly through the tint (its seats and wheel made out in their shade); at a
          // slant the reflection takes over.
          float fres = pow(1.0 - ndv, 3.0);
          float a = clamp(0.72 + fres * 0.26 + vInfo.w * 0.1, 0.0, 0.98);
          // From the driver's seat the cabin is dark and the day bright: the screen is clear, reflecting only at a slant.
          // Drops on it catch the light from inside: each a bright speck against what is beyond.
          if (uInside > 0.5) { a = clamp(0.07 + fres * 0.45 + vInfo.w * 0.18 + gDrop * 0.75, 0.0, 0.9); }
          diffuseColor.a = a;
          // Seen from inside, a drop is a small lens: dark through its middle, the sky caught bright along its top.
          if (uInside > 0.5 && gDrop > 0.0) {
            float lit = smoothstep(-0.05, 0.25, gDf.y) * smoothstep(gDr, gDr * 0.5, gDd);
            vec3 caught = clamp(outgoingLight * 2.5 + 0.02, 0.0, 1.0);
            outgoingLight = mix(outgoingLight, mix(outgoingLight * 0.25, caught, lit), gDrop * 0.85);
          }
        }
        #include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => 'vehicle-glass-7'
  return m
}

// ---------------------------------------------------------------- the frame

/** How a part moves: its pivot, where it is at rest, and its index. */
interface PartSlot { id: number, pivot: Object3D, rest: Matrix4 }

export interface LampState { head?: number, tail?: number, brake?: number, indicator?: 'left' | 'right' | 'both' | null, plate?: number, reverse?: number, dash?: number, fog?: number }

/** What the driving piece needs from a vehicle. */
export interface Drivable {
  /** The root: place it, turn it (y), and it carries everything. */
  group: Group
  /** The body on its springs: roll it (x) and pitch it (z) about the root. */
  body: Object3D
  setLamps (s: LampState): void
  /** The front wheels' angle (radians, + to the left); the steering wheel turns with it. */
  setSteer (angle: number): void
  /** Roll the wheels on by a distance travelled (metres, + forward). */
  spinWheels (distance: number): void
  /** Open a door (0 shut .. 1 wide). */
  setDoor (id: string, open: number): void
  /** The wiper blades, as a share of their sweep: 0 parked, 1 at the top of the stroke. */
  setWipers (at: number): void
  /** The dials' needles, each as a share of its scale (0..1): the speedometer's, and the tachometer's where there is one. */
  setGauges (speed: number, revs: number): void
  /** The doors there are. */
  doors: string[]
  /** Where the driver sits, in the root's metres (x forward, y up, z right), and the eye's height above the ground there. */
  seat: Vector3
  eyeHeight: number
  /** The wheels' rolling radius, metres; the wheelbase; the front track. */
  wheelRadius: number
  wheelbase: number
  track: number
  /** Where a tree in its pot may be set (the truck's bed), in the root's metres. */
  places: Vector3[]
}

export interface VehicleLevel { opaque: BufferGeometry, glass: BufferGeometry | null }

export interface VehicleSpec {
  name: string
  info: string
  /** The "what is this?" key of a smaller thing on the vehicle, by a vertex's channel, part and place; none for the vehicle itself. */
  infoAt?: (ch: number, part: number, p: Vector3) => string | undefined
  levels: Record<Lod, VehicleLevel>
  /** A coarse hull for the sun's shadow map. */
  shadow: BufferGeometry
  atlas: CanvasTexture | null
  uniforms: VehicleUniforms
  /** Pivots by name: where each hinge or axle is, its parent ('body' or 'root'), its part index. */
  pivots: Array<{ name: string, id: number, at: [number, number, number], parent?: string }>
  doors: Record<string, { pivot: string, axis: 'y' | 'z' | 'x', angle: number }>
  steerRatio: number
  /** The steering column's axis, pointing from the wheel toward the driver. */
  column: [number, number, number]
  seat: [number, number, number]
  eyeHeight: number
  wheelRadius: number
  wheelbase: number
  track: number
  places?: Array<[number, number, number]>
  /** Under the vehicle, the contact shadow's half-length and half-width. */
  footprint: [number, number]
  glassTint?: ColorRepresentation
  /**
   * The wipers: the axis they turn about (the screen's normal), the screen's foot height and slant length per metre
   * of height, the two pivots' z, the blades' reach and how far they sweep (radians). Their pivots are 'wiperA', 'wiperB'.
   */
  wipers?: { axis: [number, number, number], foot: number, slant: number, z: [number, number], reach: number, sweep: number }
}

const tmpAxis = new Vector3()

/** Distances in metres where the levels change, with a margin so they do not flicker. */
const NEAR = 13; const FAR = 48; const HYST = 1.5

/**
 * A vehicle in the scene: the root and its pivots, three levels of detail
 * (repacked only when the level changes), the glass, a coarse stand-in that
 * casts its shadow, and a soft contact shadow on the ground under it.
 */
export class Vehicle implements Drivable {
  group = new Group()
  body = new Object3D()
  doors: string[]
  seat: Vector3
  eyeHeight: number
  wheelRadius: number
  wheelbase: number
  track: number
  places: Vector3[]
  level: Lod = 'far'
  opaque: Mesh
  glass: Mesh
  private slots: PartSlot[] = []
  private pivots = new Map<string, Object3D>()
  private spin = 0
  private steer = 0
  private dirty = true
  private disposables: Array<{ dispose (): void }> = []
  private eyeLocal = new Vector3()
  private rel = new Matrix4()
  private inv = new Matrix4()

  constructor (public spec: VehicleSpec, matOpaque: MeshPhysicalMaterial, matGlass: MeshPhysicalMaterial) {
    const s = spec
    this.group.name = s.name
    this.group.scale.setScalar(M)
    this.group.userData.info = s.info
    this.group.userData.vehicle = this
    this.body.name = 'body'
    this.group.add(this.body)
    this.doors = Object.keys(s.doors)
    this.seat = new Vector3(...s.seat)
    this.eyeHeight = s.eyeHeight
    if (s.wipers) {
      const w = s.wipers
      s.uniforms.uWipeGeo.value.set(w.foot, w.slant, w.z[0], w.z[1])
      s.uniforms.uWipeArm.value.set(w.reach, w.sweep, 0, 0)
    }
    this.wheelRadius = s.wheelRadius; this.wheelbase = s.wheelbase; this.track = s.track
    this.places = (s.places ?? []).map(p => new Vector3(...p))
    this.pivots.set('root', this.group); this.pivots.set('body', this.body)
    this.slots.push({ id: PART.body, pivot: this.body, rest: new Matrix4() })
    for (const p of s.pivots) {
      const o = new Object3D()
      o.name = p.name
      o.position.set(...p.at)
      ;(this.pivots.get(p.parent ?? 'body') ?? this.body).add(o)
      this.pivots.set(p.name, o)
      if (p.id >= 0) { this.slots.push({ id: p.id, pivot: o, rest: new Matrix4() }) }
    }
    // Where each pivot is at rest, relative to the root.
    for (const sl of this.slots) { this.relative(sl.pivot, sl.rest); sl.rest.invert() }

    this.opaque = new Mesh(s.levels.far.opaque, matOpaque)
    this.opaque.name = `${s.name}Body`
    this.opaque.userData.info = s.info
    this.opaque.receiveShadow = true
    this.opaque.castShadow = false
    this.glass = new Mesh(s.levels.far.glass ?? s.levels.mid.glass ?? new BufferGeometry(), matGlass)
    this.glass.name = `${s.name}Glass`
    this.glass.userData.info = s.info
    this.glass.renderOrder = 2
    this.glass.visible = false
    this.group.add(this.opaque, this.glass)
    this.disposables.push(matOpaque, matGlass)
    // Asked what it is, the body answers for the small things on it too (a mirror, a plate, the lace): a hit on
    // their vertices is handed to a stand-in that is never drawn and carries their key.
    const infoAt = s.infoAt
    if (infoAt) {
      const proxies = new Map<string, Mesh>()
      const proxy = (key: string) => {
        let p = proxies.get(key)
        if (!p) { p = new Mesh(new BufferGeometry(), matOpaque); p.userData.info = key; proxies.set(key, p); this.disposables.push(p.geometry) }
        return p
      }
      const own = Mesh.prototype.raycast
      const at = new Vector3()
      this.opaque.raycast = (rc, hits) => {
        const n = hits.length
        own.call(this.opaque, rc, hits)
        const g = this.opaque.geometry
        const inf = g.getAttribute('aInfo'); const pos = g.getAttribute('position')
        for (let i = n; i < hits.length; i++) {
          const h = hits[i]
          if (!h?.face) { continue }
          const v = h.face.a
          const key = infoAt(inf.getX(v), inf.getY(v), at.set(pos.getX(v), pos.getY(v), pos.getZ(v)))
          if (key) { h.object = proxy(key) }
        }
      }
    }
    for (const l of Object.values(s.levels)) { this.disposables.push(l.opaque); if (l.glass) { this.disposables.push(l.glass) } }
    if (s.atlas) { this.disposables.push(s.atlas) }

    // The sun's shadow, through the coarse hull on the shadow-only layer (light.ts).
    const hull = new Mesh(s.shadow, new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide }))
    hull.layers.set(1)
    hull.castShadow = true
    hull.userData.ownShadow = true
    hull.userData.caster = true
    hull.name = `${s.name}Shade`
    this.group.add(hull)
    this.disposables.push(s.shadow, hull.material as MeshBasicMaterial)
    this.group.userData.ownShadow = true
    this.setLevel('mid')
  }

  /** A pivot's matrix relative to the root. */
  private relative (o: Object3D, out: Matrix4) {
    out.identity()
    let p: Object3D | null = o
    while (p && p !== this.group) { p.updateMatrix(); out.premultiply(p.matrix); p = p.parent }
    return out
  }

  private setLevel (l: Lod) {
    if (l === this.level) { return }
    this.level = l
    const lv = this.spec.levels[l]
    this.opaque.geometry = lv.opaque
    this.glass.visible = !!lv.glass
    if (lv.glass) { this.glass.geometry = lv.glass }
  }

  /** Choose the level of detail by the eye's distance; send the parts' matrices if they moved. */
  update (eye: Vector3) {
    this.eyeLocal.copy(eye).sub(this.group.position)
    const d = this.eyeLocal.length() / M
    const want: Lod = d < NEAR - (this.level === 'near' ? -HYST : HYST) ? 'near' : d < FAR - (this.level === 'far' ? HYST : -HYST) ? 'mid' : 'far'
    this.setLevel(want)
    if (this.dirty) {
      this.dirty = false
      const arr = this.spec.uniforms.uPart.value
      for (const sl of this.slots) {
        this.relative(sl.pivot, this.rel)
        ;(arr[sl.id] as Matrix4).multiplyMatrices(this.rel, sl.rest)
      }
    }
  }

  private pivot (name: string) { return this.pivots.get(name) }

  setLamps (s: LampState) {
    const L = this.spec.uniforms.uLamp.value
    const put = (i: number, v: number | undefined) => { if (v !== undefined) { L[i] = v } }
    put(LAMP.head, s.head); put(LAMP.tail, s.tail); put(LAMP.brake, s.brake); put(LAMP.plate, s.plate); put(LAMP.reverse, s.reverse); put(LAMP.dash, s.dash); put(LAMP.fog, s.fog)
    if (s.tail !== undefined) { L[LAMP.side] = s.tail; if (s.plate === undefined) { L[LAMP.plate] = s.tail } if (s.dash === undefined) { L[LAMP.dash] = s.tail } }
    if (s.indicator !== undefined) {
      L[LAMP.indLeft] = s.indicator === 'left' || s.indicator === 'both' ? 1 : 0
      L[LAMP.indRight] = s.indicator === 'right' || s.indicator === 'both' ? 1 : 0
    }
  }

  setSteer (angle: number) {
    this.steer = angle
    // Ackermann, roughly: the inner wheel turns more.
    const k = this.wheelbase; const t = this.track
    const inner = (a: number) => Math.atan(k / (k / Math.tan(a) - t / 2))
    const outer = (a: number) => Math.atan(k / (k / Math.tan(a) + t / 2))
    const l = Math.abs(angle) < 1e-4 ? 0 : angle > 0 ? inner(angle) : outer(angle)
    const r = Math.abs(angle) < 1e-4 ? 0 : angle > 0 ? outer(angle) : inner(angle)
    const fl = this.pivot('steerFL'); const fr = this.pivot('steerFR')
    if (fl) { fl.rotation.y = l }
    if (fr) { fr.rotation.y = r }
    const sw = this.pivot('steering')
    if (sw) { sw.rotation.x = 0; sw.quaternion.setFromAxisAngle(this.columnAxis(), -angle * this.spec.steerRatio) }
    this.dirty = true
  }

  private columnAxis () { return new Vector3(...this.spec.column).normalize() }

  spinWheels (distance: number) {
    this.spin -= distance / this.wheelRadius
    for (const n of ['wheelFL', 'wheelFR', 'wheelRL', 'wheelRR']) {
      const w = this.pivot(n)
      if (w) { w.rotation.z = this.spin }
    }
    this.dirty = true
  }

  setDoor (id: string, open: number) {
    const d = this.spec.doors[id]
    if (!d) { return }
    const p = this.pivot(d.pivot)
    if (!p) { return }
    p.rotation.set(0, 0, 0)
    p.rotation[d.axis] = d.angle * Math.max(0, Math.min(1, open))
    this.dirty = true
  }

  private wiped = 0
  setWipers (at: number) {
    const w = this.spec.wipers
    if (!w || Math.abs(at - this.wiped) < 1e-4) { return }
    this.wiped = at
    const axis = tmpAxis.set(...w.axis).normalize()
    for (const n of ['wiperA', 'wiperB']) {
      const p = this.pivot(n)
      if (p) { p.quaternion.setFromAxisAngle(axis, at * w.sweep) }
    }
    this.dirty = true
  }

  setGauges (speed: number, revs: number) {
    // The dials sweep three-quarters of a turn clockwise from the lower left; the needles are made pointing up.
    const turn = (n: string, f: number) => {
      const p = this.pivot(n)
      if (!p) { return }
      const a = Math.PI * 1.25 + Math.PI * 1.5 * Math.max(0, Math.min(1, f))
      if (Math.abs(p.rotation.x - a) > 0.004) { p.rotation.x = a; this.dirty = true }
    }
    turn('needleS', speed); turn('needleT', revs)
  }

  /** Mark the parts as moved (after the body or a pivot was turned by hand). */
  touch () { this.dirty = true }

  /** The driver's eye in the scene. */
  driverEye (out = new Vector3()) {
    return out.set(this.seat.x, this.eyeHeight, this.seat.z).applyMatrix4(this.group.matrixWorld)
  }

  /** Triangles drawn now (the level in use, glass included). */
  stats () {
    const t = (g: BufferGeometry | null) => g ? (g.index ? g.index.count : g.getAttribute('position').count) / 3 : 0
    const lv = this.spec.levels[this.level]
    return { level: this.level, tris: t(lv.opaque) + t(lv.glass), calls: 1 + (lv.glass ? 1 : 0) }
  }

  dispose () { for (const d of this.disposables) { d.dispose() } }
}

// ---------------------------------------------------------------- stations with grooves

export interface Station { t: number, inset: number, gap: boolean }

/**
 * Stations along a line from a to b about `step` apart, with grooves at the
 * given places: the panel's edge rolls in to a dark gap 3.5 mm wide and 4 mm
 * deep, as a shut line is.
 */
export function stations (a: number, b: number, step: number, gaps: number[], keep: number[] = [], grooves = true): Station[] {
  const out: Station[] = []
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / step))
  for (let i = 0; i <= n; i++) { out.push({ t: a + (b - a) * i / n, inset: 0, gap: false }) }
  for (const k of keep) { if ((k - a) * (k - b) < 0) { out.push({ t: k, inset: 0, gap: false }) } }
  const dir = Math.sign(b - a) || 1
  for (const g of gaps) {
    if ((g - a) * (g - b) >= 0) { continue }
    // Clear the regular stations from the groove's width.
    for (let i = out.length - 1; i >= 0; i--) { if (Math.abs((out[i] as Station).t - g) < 0.011) { out.splice(i, 1) } }
    if (grooves) {
      out.push({ t: g - 0.009, inset: 0, gap: false }, { t: g - 0.0045, inset: 0.0012, gap: false }, { t: g - 0.0018, inset: 0.0045, gap: false },
        { t: g + 0.0018, inset: 0.0045, gap: true }, { t: g + 0.0045, inset: 0.0012, gap: false }, { t: g + 0.009, inset: 0, gap: false })
    } else {
      out.push({ t: g - 0.002, inset: 0.001, gap: false }, { t: g + 0.002, inset: 0.001, gap: true })
    }
  }
  out.sort((p, q) => (p.t - q.t) * dir)
  // A cell is in the groove when its far station is the groove's floor.
  return out
}

// ---------------------------------------------------------------- small shared shapes

/** Points along a cubic Bezier in a plane, for outlines. */
export function bez (a: [number, number], b: [number, number], c: [number, number], d: [number, number], n: number): Array<[number, number]> {
  const out: Array<[number, number]> = []
  for (let i = 0; i <= n; i++) {
    const t = i / n; const s = 1 - t
    out.push([s * s * s * a[0] + 3 * s * s * t * b[0] + 3 * s * t * t * c[0] + t * t * t * d[0], s * s * s * a[1] + 3 * s * s * t * b[1] + 3 * s * t * t * c[1] + t * t * t * d[1]])
  }
  return out
}

/** Linear interpolation through a table of [x, y] knots (sorted by x), smooth between them (Catmull-Rom). */
/**
 * The outline of the patch a vehicle stands on, at angle `th` round its middle: a rounded rectangle of half
 * length `hl` and half width `hw`, its edge wandering in and out as gravel or worn earth does. Metres.
 */
export function patchEdge (hl: number, hw: number, th: number, seed: number): [number, number] {
  const c = Math.cos(th); const s = Math.sin(th)
  // A superellipse: squarish, with round corners.
  const n = 5
  const r = 1 / ((Math.abs(c) / hl) ** n + (Math.abs(s) / hw) ** n) ** (1 / n)
  const k = 1 + 0.05 * Math.sin(5 * th + seed) + 0.03 * Math.sin(11 * th + seed * 2.1) + 0.02 * Math.sin(23 * th + seed * 0.7) + 0.012 * Math.sin(41 * th + seed * 3.3)
  return [c * r * k, s * r * k]
}

/** The patch, seen from far: a flat fan at the ground in its colour, drawn with the vehicle's body. */
export function farPatch (S: Shape, cx: number, cz: number, hl: number, hw: number, seed: number, col: ColorRepresentation) {
  // Its middle solid; then a ring out past the edge whose vertices carry how far it has faded (in the grime slot),
  // which the shader turns into a stipple of fewer and fewer specks: the stones thin out into the yard as the
  // near patch's do, rather than stopping at a line.
  S.set({ ch: CH.ground, col, grime: 0, part: PART.body, lamp: LAMP.none })
  // Few sides: the stipple hides the outline's corners, and it costs no more than the plain fan it replaced.
  const n = 9
  const y = 0.012
  const up = new Vector3(0, 1, 0)
  const at = (k: number, f: number) => { const [x, z] = patchEdge(hl, hw, k / n * Math.PI * 2, seed); return new Vector3(cx + x * f, y, cz + z * f) }
  const c = S.vv(new Vector3(cx, y, cz), up)
  const ringA: number[] = []; const ringB: number[] = []
  for (let k = 0; k < n; k++) { ringA.push(S.vv(at(k, 0.78), up)) }
  S.grime = 1
  for (let k = 0; k < n; k++) { ringB.push(S.vv(at(k, 1.12), up)) }
  S.grime = 0
  for (let k = 0; k < n; k++) {
    const a = ringA[k] as number; const b = ringA[(k + 1) % n] as number
    const a2 = ringB[k] as number; const b2 = ringB[(k + 1) % n] as number
    S.tri(c, b, a)
    S.quad(a, b, b2, a2)
  }
}

export function curve (given: Array<[number, number]>) {
  const knots = [...given].sort((a, b) => a[0] - b[0])
  return (x: number) => {
    const n = knots.length
    if (x <= (knots[0] as [number, number])[0]) { return (knots[0] as [number, number])[1] }
    if (x >= (knots[n - 1] as [number, number])[0]) { return (knots[n - 1] as [number, number])[1] }
    let i = 0
    while (i < n - 2 && (knots[i + 1] as [number, number])[0] < x) { i++ }
    const p1 = knots[i] as [number, number]; const p2 = knots[i + 1] as [number, number]
    const p0 = knots[Math.max(0, i - 1)] as [number, number]; const p3 = knots[Math.min(n - 1, i + 2)] as [number, number]
    const t = (x - p1[0]) / (p2[0] - p1[0] || 1)
    const m1 = (p2[1] - p0[1]) / ((p2[0] - p0[0]) || 1) * (p2[0] - p1[0])
    const m2 = (p3[1] - p1[1]) / ((p3[0] - p1[0]) || 1) * (p2[0] - p1[0])
    const t2 = t * t; const t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2
  }
}

/**
 * A wheel at the origin, its axle along z (the outside toward +z): the tyre
 * (tread blocks near, a smooth band far), the sidewall with its lettering's
 * relief, and the rim given by `rim`. Radius `r`, section width `w`, rim
 * radius `rr`.
 */
export function tyre (S: Shape, r: number, w: number, rr: number, lod: Lod, o: { tread?: 'radial' | 'bias', letters?: [number, number, number, number] } = {}) {
  const seg = lod === 'near' ? 72 : lod === 'mid' ? 28 : 10
  const hw = w / 2
  S.set({ ch: CH.tyre })
  // The section: bead at the rim, sidewall bulging out, shoulder, tread across.
  const prof: Array<[number, number]> = lod === 'far'
    ? [[-hw * 0.9, rr], [-hw, r * 0.86], [-hw * 0.8, r], [hw * 0.8, r], [hw, r * 0.86], [hw * 0.9, rr]]
    : [[-hw * 0.82, rr - 0.004], [-hw * 0.92, rr + 0.02], [-hw * 1.06, rr + (r - rr) * 0.42], [-hw * 0.99, r - 0.03], [-hw * 0.9, r - 0.008], [-hw * 0.7, r], [hw * 0.7, r], [hw * 0.9, r - 0.008], [hw * 0.99, r - 0.03], [hw * 1.06, rr + (r - rr) * 0.42], [hw * 0.92, rr + 0.02], [hw * 0.82, rr - 0.004]]
  // The lathe turns about x: build it about x and turn it so the axle lies along z.
  S.with(new Matrix4().makeRotationY(-Math.PI / 2), () => {
    S.lathe(prof, seg, true)
    if (lod === 'near') {
      // Tread blocks: raised ribs across the crown, in two rows offset, with the grooves between.
      const blocks = 64
      for (let k = 0; k < blocks; k++) {
        const a = k / blocks * Math.PI * 2
        for (const [x0, x1, off] of [[-hw * 0.66, -hw * 0.08, 0], [hw * 0.08, hw * 0.66, 0.5]] as Array<[number, number, number]>) {
          const aa = a + off * (Math.PI * 2 / blocks)
          const da = Math.PI * 2 / blocks * 0.38
          const c0 = Math.cos(aa - da); const s0 = Math.sin(aa - da); const c1 = Math.cos(aa + da); const s1 = Math.sin(aa + da)
          const R = r + 0.0045
          const P = (x: number, c: number, s: number, rad: number) => new Vector3(x, rad * c, rad * s)
          S.face(P(x0, c0, s0, R), P(x1, c0, s0, R), P(x1, c1, s1, R), P(x0, c1, s1, R))
          S.face(P(x0, c0, s0, r), P(x1, c0, s0, r), P(x1, c0, s0, R), P(x0, c0, s0, R))
          S.face(P(x1, c1, s1, r), P(x0, c1, s1, r), P(x0, c1, s1, R), P(x1, c1, s1, R))
        }
      }
    }
  })
  // The lettering on the outer sidewall: raised, from the atlas, as a ring of decal quads.
  if (lod === 'near' && o.letters) {
    const [u0, v0, u1, v1] = o.letters
    S.set({ ch: CH.decal })
    const n = 48; const ri = rr + (r - rr) * 0.34; const ro = rr + (r - rr) * 0.62
    const zf = hw * 1.03 + 0.001
    for (let k = 0; k < n; k++) {
      const a0 = k / n * Math.PI * 2; const a1 = (k + 1) / n * Math.PI * 2
      // Mirrored (a left-hand wheel), the letters run the other way round so they still read.
      const m = S.mirrored ? -1 : 1
      const uA = u0 + (u1 - u0) * k / n * m + (m < 0 ? u1 - u0 : 0); const uB = u0 + (u1 - u0) * (k + 1) / n * m + (m < 0 ? u1 - u0 : 0)
      const p = (a: number, rad: number) => new Vector3(Math.cos(a) * rad, Math.sin(a) * rad, zf)
      S.face(p(a0, ri), p(a1, ri), p(a1, ro), p(a0, ro), [uA, v0, uB, v0, uB, v1, uA, v1])
    }
  }
  S.set({ ch: CH.tyre })
}
