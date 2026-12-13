// The house seen from outside: a hip-and-gable (irimoya) roof of grey
// kawara tiles with real courses and ridges, copper pent roofs over the
// verandas, plastered and timbered outer walls with a dark boarded lower
// half, the plot wall round the west and north sides with a roofed gate,
// and a thread of smoke from the kitchen vent.
//
// Every surface faces outward: from inside the room none of it is drawn, and
// nothing here reaches below the room's ceiling except outside its walls.
// One material per surface for the whole property, as the room does.

import {
  Group, Mesh, Points, BufferGeometry, Float32BufferAttribute, BufferAttribute,
  MeshStandardMaterial, MeshLambertMaterial, ShaderMaterial, Color, Vector3, Matrix4, Quaternion, Euler, NormalBlending, type Material
} from 'three'
import { makeRng, lerp, smooth, hash3 } from './rng'
import { woodSurface, plasterSurface } from './textures'
import { heightAt, PLOT, GATE, SHELF } from './landform'
import { WEST_WALL } from './garden'
import { OUTSIDE } from './precip'
import type { Season } from './species'
import type { Wind } from './garden'
import type { LandShade } from './landShade'

export interface HouseShell {
  group: Group
  setSun (v: number): void
  setSeason (season: Season): void
  /** Snow lying on the roofs, 0..1. */
  setSnow (amount: number): void
  setView (view: 'room' | 'out' | 'aerial'): void
  update (time: number, dt: number): void
  dispose (): void
}

/** The floor inside, and the room's own eave over the south veranda (see room.ts). */
const FLOOR = -0.8
const HISASHI = { x0: -8.08, x1: -4.92, y0: 3.765, slope: 0.1614 }

// ---------------------------------------------------------------- the main roof
const ROOF = { x0: -8.9, x1: 18.95, w: 6.45, ye: 5.75, s: 0.56, d: 4.0, o: 0.5 }
const COS = 1 / Math.hypot(1, ROOF.s); const SIN = ROOF.s * COS
const YR = ROOF.ye + ROOF.s * ROOF.w
const YG = ROOF.ye + ROOF.s * ROOF.d
/** The kitchen's smoke vent sits on the ridge. */
const VENT = { x: 14.2, len: 2.0 }

/** Collects one material's geometry. */
class Mesher {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = []
  private v = new Vector3(); private n = new Vector3()
  vert (p: Vector3, n: Vector3, u: number, v: number, c = 1) {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v); this.col.push(c, c, c)
    return this.pos.length / 3 - 1
  }
  /** A flat four-cornered panel, corners anticlockwise seen from the side `n` faces; texture in world units / `k`. */
  quad (a: Vector3, b: Vector3, c: Vector3, d: Vector3, k = 1, shade: [number, number, number, number] = [1, 1, 1, 1]) {
    const n = this.n.subVectors(b, a).cross(this.v.subVectors(d, a)).normalize().clone()
    const ab = a.distanceTo(b); const ad = a.distanceTo(d)
    const i0 = this.vert(a, n, 0, 0, shade[0]); const i1 = this.vert(b, n, ab / k, 0, shade[1])
    const i2 = this.vert(c, n, ab / k, ad / k, shade[2]); const i3 = this.vert(d, n, 0, ad / k, shade[3])
    this.idx.push(i0, i1, i2, i0, i2, i3)
  }
  tri (a: Vector3, b: Vector3, c: Vector3, k = 1, shade = 1) {
    const n = this.n.subVectors(b, a).cross(this.v.subVectors(c, a)).normalize().clone()
    const i0 = this.vert(a, n, 0, 0, shade); const i1 = this.vert(b, n, a.distanceTo(b) / k, 0, shade); const i2 = this.vert(c, n, 0, a.distanceTo(c) / k, shade)
    this.idx.push(i0, i1, i2)
  }
  /** A box, centred, sized then placed by `m`; its underside left off unless asked for. */
  box (m: Matrix4, sx: number, sy: number, sz: number, k = 1, shade = 1, skipBottom = true) {
    const P = (x: number, y: number, z: number) => new Vector3(x * sx / 2, y * sy / 2, z * sz / 2).applyMatrix4(m)
    const F: Array<[number[], number[], number[], number[]]> = [
      [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]],
      [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]],
      [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]
    ]
    F.forEach((f, i) => {
      if (skipBottom && i === 3) { return }
      const [a, b, c, d] = f.map(q => P(q[0] as number, q[1] as number, q[2] as number)) as [Vector3, Vector3, Vector3, Vector3]
      this.quad(a, b, c, d, k, [shade, shade, shade, shade])
    })
  }
  build (): BufferGeometry {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3))
    g.setIndex(this.idx)
    return g
  }
}

const PERIOD = 0.62; const COURSE = 0.6

/**
 * A field of sangawara: wave-shaped tiles laid in rows down the slope and in
 * overlapping courses across it. The slope starts at `o` and runs along `U`
 * (the eave) and up `V`; at a distance v up the slope it spans u from lo(v)
 * to hi(v). Rows of the grid are added at `breaks` so a sudden change of
 * width (a gable's overhang) is kept sharp.
 */
function tiles (m: Mesher, o: Vector3, U: Vector3, V: Vector3, vMax: number, lo: (v: number) => number, hi: (v: number) => number, seed: number, breaks: number[] = []) {
  const N = new Vector3().crossVectors(V, U).normalize()
  if (N.y < 0) { N.negate() }
  const vs: number[] = []
  for (let c = 0; c * COURSE < vMax; c++) {
    for (const f of [0, 0.5, 0.94]) { const v = (c + f) * COURSE; if (v < vMax) { vs.push(v) } }
  }
  for (const b of breaks) { vs.push(b - 0.001, b) }
  vs.push(vMax)
  vs.sort((a, b) => a - b)
  const width = Math.max(...vs.map(v => hi(v) - lo(v)))
  const cols = Math.max(2, Math.ceil(width / (PERIOD / 6)))
  const p = new Vector3()
  const start = m.pos.length / 3
  for (const v of vs) {
    const a = lo(v); const b = hi(v)
    const f = (v / COURSE) % 1
    // Each course stands proud at its lower edge, where it laps the one below.
    const lap = 0.05 * (1 - f)
    for (let i = 0; i <= cols; i++) {
      const u = lerp(a, b, i / cols)
      const t = ((u / PERIOD) % 1 + 1) % 1
      const wave = 0.075 * (Math.sin(t * Math.PI * 2) + 0.32 * Math.sin(t * Math.PI * 4))
      const h = wave + lap
      p.copy(o).addScaledVector(U, u).addScaledVector(V, v).addScaledVector(N, h)
      // Each tile a little different in tone; the edges of the field darker.
      const tile = hash3(Math.floor(u / PERIOD), Math.floor(v / COURSE), 0, seed)
      const shade = (0.78 + 0.3 * tile) * (0.82 + 0.18 * (0.5 + 0.5 * Math.sin(t * Math.PI * 2 + 1.2)))
      m.vert(p, N, u / PERIOD, v / COURSE, shade)
    }
  }
  const w = cols + 1
  const flip = new Vector3().crossVectors(U, V).dot(N) < 0
  for (let j = 0; j < vs.length - 1; j++) {
    for (let i = 0; i < cols; i++) {
      const a = start + j * w + i
      if (flip) { m.idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1) } else { m.idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w) }
    }
  }
  // Normals from the surface itself, so the waves catch the light.
  const pos = m.pos; const nor = m.nor
  const P = (k: number) => new Vector3(pos[k * 3] as number, pos[k * 3 + 1] as number, pos[k * 3 + 2] as number)
  for (let j = 0; j < vs.length; j++) {
    for (let i = 0; i <= cols; i++) {
      const k = start + j * w + i
      const du = P(start + j * w + Math.min(cols, i + 1)).sub(P(start + j * w + Math.max(0, i - 1)))
      const dv = P(start + Math.min(vs.length - 1, j + 1) * w + i).sub(P(start + Math.max(0, j - 1) * w + i))
      const n = new Vector3().crossVectors(dv, du).normalize()
      if (n.dot(N) < 0) { n.negate() }
      if (!Number.isFinite(n.x)) { n.copy(N) }
      nor[k * 3] = n.x; nor[k * 3 + 1] = n.y; nor[k * 3 + 2] = n.z
    }
  }
  return N
}

export function buildHouseShell (seed: number, wind: Wind, shade: LandShade): HouseShell {
  const g = new Group()
  g.name = 'house'
  const r = makeRng(seed)
  const disposables: Array<{ dispose(): void }> = []
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x }

  const tileM = new Mesher(); const ridgeM = new Mesher(); const plasterM = new Mesher(); const boardM = new Mesher()
  const timberM = new Mesher(); const stoneM = new Mesher(); const copperM = new Mesher(); const soffitM = new Mesher()
  const V3 = (x: number, y: number, z: number) => new Vector3(x, y, z)
  const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => new Matrix4().compose(V3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'YXZ')), V3(1, 1, 1))
  /** A box from one point to another (its length), `w` wide and `h` deep, upright. */
  const beam = (m: Mesher, a: Vector3, b: Vector3, w: number, h: number, k = 1, shade = 1) => {
    const d = b.clone().sub(a); const len = d.length()
    const mid = a.clone().add(b).multiplyScalar(0.5)
    const q = new Quaternion().setFromUnitVectors(V3(1, 0, 0), d.clone().normalize())
    // Keep the box's own up as near to world up as its direction allows.
    const side = V3(0, 1, 0).applyQuaternion(q)
    const want = V3(0, 1, 0).addScaledVector(d.clone().normalize(), -d.y / len).normalize()
    const twist = Math.atan2(side.clone().cross(want).dot(d.clone().normalize()), side.dot(want))
    q.premultiply(new Quaternion().setFromAxisAngle(d.clone().normalize(), twist))
    m.box(new Matrix4().compose(mid, q, V3(1, 1, 1)), len, h, w, k, shade, false)
  }

  // ------------------------------------------------------------ main roof
  const { x0: X0, x1: X1, w: W, ye: YE, d: D, o: O } = ROOF
  const L = X1 - X0
  const vTop = W / COS
  const vGable = D / COS
  // The two long slopes: hipped at the foot, gabled above.
  for (const sz of [1, -1]) {
    const o = V3(X0, YE, sz * W)
    const U = V3(1, 0, 0); const Vd = V3(0, SIN, -sz * COS)
    tiles(tileM, o, U, Vd, vTop - 0.12,
      v => { const run = v * COS; return run < D ? run : D - O },
      v => { const run = v * COS; return run < D ? L - run : L - D + O },
      seed + (sz > 0 ? 1 : 2), [vGable])
  }
  // The two hipped ends.
  for (const sx of [1, -1]) {
    const o = V3(sx > 0 ? X0 : X1, YE, sx > 0 ? -W : W)
    const U = V3(0, 0, sx); const Vd = V3(sx * COS, SIN, 0)
    tiles(tileM, o, U, Vd, vGable, v => v * COS, v => 2 * W - v * COS, seed + (sx > 0 ? 3 : 4))
  }
  // Ridges: the main one with its stacked noshi tiles and a round cap, the
  // four hips, the short ones along the foot of each gable, and the
  // ogre-tiles at the ends.
  const ridgeTop = YR + 0.06
  for (let i = 0; i < 4; i++) {
    beam(ridgeM, V3(X0 + D - O - 0.1, ridgeTop + i * 0.11, 0), V3(X1 - D + O + 0.1, ridgeTop + i * 0.11, 0), 0.5 - i * 0.06, 0.1, 0.6, 0.85 + 0.05 * i)
  }
  beam(ridgeM, V3(X0 + D - O - 0.2, ridgeTop + 0.48, 0), V3(X1 - D + O + 0.2, ridgeTop + 0.48, 0), 0.3, 0.26, 0.6, 1.05)
  for (const ex of [X0 + D - O - 0.3, X1 - D + O + 0.3]) {
    ridgeM.box(at(ex, ridgeTop + 0.42, 0), 0.22, 1.0, 0.75, 0.5, 0.75, false)
  }
  for (const sx of [1, -1]) {
    for (const sz of [1, -1]) {
      const a = V3(sx > 0 ? X0 : X1, YE + 0.08, sz * W)
      const b = V3(sx > 0 ? X0 + D : X1 - D, YG + 0.08, sz * (W - D))
      beam(ridgeM, a, b, 0.3, 0.16, 0.6, 0.9)
      beam(ridgeM, a.clone().add(V3(0, 0.15, 0)), b.clone().add(V3(0, 0.15, 0)), 0.2, 0.14, 0.6, 1.05)
    }
    // Along the foot of the gable.
    beam(ridgeM, V3(sx > 0 ? X0 + D + 0.05 : X1 - D - 0.05, YG + 0.1, -(W - D)), V3(sx > 0 ? X0 + D + 0.05 : X1 - D - 0.05, YG + 0.1, W - D), 0.32, 0.18, 0.6, 0.95)
  }
  // Round tile ends along every eave.
  const discs = (a: Vector3, b: Vector3, out: Vector3) => {
    const len = a.distanceTo(b); const n = Math.floor(len / PERIOD)
    for (let i = 0; i < n; i++) {
      const p = a.clone().lerp(b, (i + 0.55) / n).addScaledVector(out, 0.03).add(V3(0, 0.07, 0))
      const q = new Quaternion().setFromUnitVectors(V3(0, 1, 0), out)
      ridgeM.box(new Matrix4().compose(p, q, V3(1, 1, 1)), 0.2, 0.06, 0.2, 0.3, 0.8, false)
    }
  }
  discs(V3(X0, YE, W), V3(X1, YE, W), V3(0, -SIN * 0.3, 1).normalize())
  discs(V3(X0, YE, -W), V3(X1, YE, -W), V3(0, -SIN * 0.3, -1).normalize())
  discs(V3(X0, YE, -W), V3(X0, YE, W), V3(-1, -SIN * 0.3, 0).normalize())
  discs(V3(X1, YE, -W), V3(X1, YE, W), V3(1, -SIN * 0.3, 0).normalize())

  // The gables: a dark lattice of battens on boards, under bargeboards.
  for (const sx of [1, -1]) {
    const gx = sx > 0 ? X0 + D + 0.12 : X1 - D - 0.12
    const half = W - D
    const a = V3(gx, YG, -sx * half); const b = V3(gx, YG, sx * half); const c = V3(gx, YR, 0)
    boardM.tri(a, b, c, 0.8, 0.55)
    for (let z = -half + 0.25; z < half; z += 0.3) {
      const top = YR - Math.abs(z) * ROOF.s
      beam(timberM, V3(gx - sx * 0.03, YG + 0.05, z), V3(gx - sx * 0.03, top - 0.08, z), 0.05, 0.05, 1, 0.55)
    }
    // Bargeboards along the slopes, and a hanging fish at the apex.
    const bx = sx > 0 ? X0 + D - O + 0.05 : X1 - D + O - 0.05
    for (const sz of [1, -1]) {
      beam(timberM, V3(bx, YG - 0.25, sz * (half + 0.15)), V3(bx, YR + 0.15, 0), 0.12, 0.45, 1, 0.9)
    }
    timberM.box(at(bx - sx * 0.04, YR - 0.4, 0), 0.08, 0.7, 0.5, 1, 0.85, false)
  }
  // The smoke vent: a little roof riding the ridge over the kitchen.
  {
    const vx = VENT.x; const vy = ridgeTop + 0.9
    boardM.box(at(vx, ridgeTop + 0.35, 0), VENT.len, 0.75, 1.0, 0.5, 0.35, false)
    for (const sz of [1, -1]) {
      const o = V3(vx - VENT.len / 2 - 0.3, vy - 0.32, sz * 1.05)
      tiles(tileM, o, V3(1, 0, 0), V3(0, 0.45, -sz * 0.9).normalize(), 1.15, () => 0, () => VENT.len + 0.6, seed + 9)
    }
    beam(ridgeM, V3(vx - VENT.len / 2 - 0.35, vy + 0.22, 0), V3(vx + VENT.len / 2 + 0.35, vy + 0.22, 0), 0.24, 0.2, 0.6, 1)
  }

  // The underside of the eaves, with the rafters showing.
  const soffitAt = (x: number, z: number) => {
    // Height of the roof's underside above a point outside the walls.
    const fromSide = W - Math.abs(z); const fromEnd = Math.min(x - X0, X1 - x)
    return YE - 0.18 + ROOF.s * Math.min(fromSide, fromEnd)
  }
  {
    const ring: Array<[number, number]> = [[X0, -W], [X1, -W], [X1, W], [X0, W]]
    const inner: Array<[number, number]> = [[-5.05, -5.05], [17.55, -5.05], [17.55, 5.05], [-5.05, 5.05]]
    for (let i = 0; i < 4; i++) {
      const [ax, az] = ring[i] as [number, number]; const [bx, bz] = ring[(i + 1) % 4] as [number, number]
      const [cx, cz] = inner[(i + 1) % 4] as [number, number]; const [dx, dz] = inner[i] as [number, number]
      soffitM.quad(V3(ax, soffitAt(ax, az), az), V3(bx, soffitAt(bx, bz), bz), V3(cx, soffitAt(cx, cz), cz), V3(dx, soffitAt(dx, dz), dz), 1, [1, 1, 0.6, 0.6])
      // The fascia board along the eave.
      const fa = V3(ax, YE - 0.2, az); const fb = V3(bx, YE - 0.2, bz)
      beam(timberM, fa, fb, 0.1, 0.24, 1, 0.75)
    }
    // Rafters on the long sides, every half unit.
    for (let x = X0 + 0.6; x < X1 - 0.5; x += 0.5) {
      for (const sz of [1, -1]) {
        const z0 = sz * 5.05; const z1 = sz * (W - 0.05)
        if (Math.min(x - X0, X1 - x) < W - 5) { continue }
        beam(timberM, V3(x, soffitAt(x, z0) - 0.05, z0), V3(x, soffitAt(x, z1) - 0.05, z1), 0.07, 0.09, 1, 0.7)
      }
    }
  }

  // ------------------------------------------------------------ copper pent roofs
  // Over the south veranda the room already has the eave's underside; the
  // copper goes on top of it, turns the corner with a hip and runs along the
  // west veranda, which gets its own underside, rafters, posts and boards.
  const H = HISASHI
  const hy = (run: number) => H.y0 + run * H.slope + 0.05
  {
    const span = H.x1 - H.x0
    const xw = 13.7
    // South: eave along x = x0 from z = -7 to the corner.
    const sp = [V3(H.x0, hy(0), -7), V3(H.x0, hy(0), -H.x0), V3(H.x1, hy(span), -H.x1), V3(H.x1, hy(span), -7)]
    copperM.quad(sp[0] as Vector3, sp[1] as Vector3, sp[2] as Vector3, sp[3] as Vector3, 0.45)
    // West: eave along z = -x0 from the corner to the kitchen.
    const wp = [V3(H.x0, hy(0), -H.x0), V3(xw, hy(0), -H.x0), V3(xw, hy(span), -H.x1), V3(H.x1, hy(span), -H.x1)]
    copperM.quad(wp[0] as Vector3, wp[1] as Vector3, wp[2] as Vector3, wp[3] as Vector3, 0.45)
    // Standing seams down the slopes.
    for (let z = -6.8; z < -H.x0 - 0.3; z += 0.48) {
      const run = Math.min(span, -H.x0 - z)
      beam(copperM, V3(H.x0, hy(0) + 0.02, z), V3(H.x0 + run, hy(run) + 0.02, z), 0.025, 0.04, 0.4, 1.1)
    }
    for (let x = H.x0 + 0.4; x < xw - 0.2; x += 0.48) {
      const run = Math.min(span, x - H.x0)
      beam(copperM, V3(x, hy(0) + 0.02, -H.x0), V3(x, hy(run) + 0.02, -H.x0 - run), 0.025, 0.04, 0.4, 1.1)
    }
    beam(copperM, V3(H.x0, hy(0) + 0.05, -H.x0), V3(H.x1, hy(span) + 0.05, -H.x1), 0.12, 0.08, 0.4, 0.9)
    beam(copperM, V3(H.x0 - 0.02, hy(0) - 0.05, -7), V3(H.x0 - 0.02, hy(0) - 0.05, -H.x0 + 0.02), 0.06, 0.14, 0.4, 0.8)
    beam(copperM, V3(H.x0, hy(0) - 0.05, -H.x0 + 0.02), V3(xw, hy(0) - 0.05, -H.x0 + 0.02), 0.06, 0.14, 0.4, 0.8)
    // The west veranda itself (boards, posts, the eave's underside and rafters under this roof) is built with the walkable veranda (engawa.ts), not here.
  }

  // ------------------------------------------------------------ walls
  /**
   * An outer wall from (ax, az) to (bx, bz), its face toward `side`: stone
   * footing, then dark boards to `boardTop`, plaster above to `top`, posts
   * at the given distances along it, rails where boards meet plaster.
   * `holes` are openings through it, [t0, t1, y0, y1] along and up: a door
   * or a window whose room is drawn behind it (see hearth.ts).
   */
  const wall = (ax: number, az: number, bx: number, bz: number, y0: number, boardTop: number, top: number, posts: number[], plaster = true, holes: Array<[number, number, number, number]> = []) => {
    const a = V3(ax, 0, az); const b = V3(bx, 0, bz)
    const len = a.distanceTo(b)
    const dir = b.clone().sub(a).normalize()
    const P = (t: number, y: number) => a.clone().addScaledVector(dir, t).setY(y)
    // Deeper shade under the eaves.
    const ao = (y: number) => lerp(1, 0.62, smooth(top - 2.2, top, y))
    // The wall in upright strips between the edges of its openings; in each strip, the bands above and below any opening.
    const cuts = [...new Set([0, len, ...holes.flatMap(h => [h[0], h[1]])])].filter(t => t >= 0 && t <= len).sort((p, q) => p - q)
    const face = (m: Mesher, t0: number, t1: number, ya: number, yb: number, k: number, shade: (y: number) => number) => {
      for (const h of holes) {
        if (h[0] <= t0 + 1e-4 && h[1] >= t1 - 1e-4 && h[2] < yb - 1e-4 && h[3] > ya + 1e-4) {
          if (h[2] > ya) { face(m, t0, t1, ya, Math.min(yb, h[2]), k, shade) }
          if (h[3] < yb) { face(m, t0, t1, Math.max(ya, h[3]), yb, k, shade) }
          return
        }
      }
      if (yb - ya < 1e-4) { return }
      m.quad(P(t0, ya), P(t1, ya), P(t1, yb), P(t0, yb), k, [shade(ya), shade(ya), shade(yb), shade(yb)])
    }
    const boardShade = (y: number) => lerp(0.85, 1, (y - y0) / Math.max(1e-4, boardTop - y0))
    for (let i = 0; i < cuts.length - 1; i++) {
      const t0 = cuts[i] as number; const t1 = cuts[i + 1] as number
      if (boardTop > y0) { face(boardM, t0, t1, y0, boardTop, 1, boardShade) }
      if (plaster && top > boardTop) {
        const mid = (boardTop + top) / 2
        face(plasterM, t0, t1, boardTop, mid, 1.6, ao)
        face(plasterM, t0, t1, mid, top, 1.6, ao)
      }
    }
    const out = V3(-dir.z, 0, dir.x)
    for (const t of posts) { beam(timberM, P(t, y0).addScaledVector(out, 0.04), P(t, top).addScaledVector(out, 0.04), 0.24, 0.12, 1, 0.9) }
    // The rail where boards meet plaster, broken by any opening it would cross.
    const across = holes.filter(h => h[2] < boardTop && h[3] > boardTop).sort((p, q) => p[0] - q[0])
    let from = 0
    for (const h of [...across, [len, len, 0, 0] as [number, number, number, number]]) {
      if (h[0] - from > 0.01) { beam(timberM, P(from, boardTop).addScaledVector(out, 0.05), P(h[0], boardTop).addScaledVector(out, 0.05), 0.1, 0.12, 1, 0.85) }
      from = Math.max(from, h[1])
    }
    beam(timberM, P(0, top - 0.1).addScaledVector(out, 0.05), P(len, top - 0.1).addScaledVector(out, 0.05), 0.12, 0.2, 1, 0.6)
  }
  const TOP = 6.25
  // East: the whole length, over a stone footing.
  wall(17.5, -5.06, -5.06, -5.06, FLOOR, 1.7, TOP, [0, 2.5, 5, 8.75, 12.5, 16.25, 18.75, 22.56])
  stoneM.box(at(6.2, (SHELF + FLOOR) / 2, -5.1), 22.7, FLOOR - SHELF + 0.05, 0.16, 0.8, 0.75, false)
  // North: the entrance with its lattice door, and the kitchen.
  // (The lattice door, the window's bars and the back door are the rooms' own: genkan.ts, kado.ts, daidokoro.ts.)
  // Openings, along the wall from its west end: the kitchen window (z 4.0..2.6), the lattice door (z -0.6..-4.4).
  wall(17.56, 5, 17.56, -5, SHELF, 1.7, TOP, [0, 5, 10], true, [[1.0, 2.4, 1.25, 2.55], [5.6, 9.4, SHELF - 0.1, 3.38]])
  // West: over the veranda only the frieze above the lintels, its back covered; the kitchen's wall in full, with its back door.
  wall(-5.06, 5.06, 12.5, 5.06, 3.62, 3.62, TOP, [0, 10, 17.56])
  // The back door (x 14.75..16.35).
  wall(12.5, 5.06, 17.5, 5.06, SHELF, 1.7, TOP, [0, 5], true, [[2.25, 3.85, SHELF - 0.1, 2.9]])
  // The north end of the west veranda closed by a wall, plastered on both faces.
  wall(12.5, 5.06, 12.5, 6.95, SHELF, 1.2, 4.2, [0, 1.89])
  wall(12.56, 6.95, 12.56, 5.06, SHELF, 1.2, 4.2, [0])
  // South, above the copper roof: the room's wall up to the eaves.
  wall(-5.06, -5.06, -5.06, 5.06, 3.62, 3.62, TOP, [0, 5, 10.12])

  // ------------------------------------------------------------ the plot wall
  // A tsuiji-bei like the dry garden's: fieldstone footing, a plastered body
  // and a small tiled roof, continuing round the west and north to the gate.
  const plotWall = (ax: number, az: number, bx: number, bz: number) => {
    const a = V3(ax, 0, az); const b = V3(bx, 0, bz)
    const len = a.distanceTo(b); const dir = b.clone().sub(a).normalize()
    const out = V3(-dir.z, 0, dir.x)
    let y0 = Infinity
    for (let t = 0; t <= len; t += 1) { const p = a.clone().addScaledVector(dir, t); y0 = Math.min(y0, heightAt(p.x + out.x * 0.5, p.z + out.z * 0.5), heightAt(p.x - out.x * 0.5, p.z - out.z * 0.5)) }
    const yb = Math.max(y0, SHELF)
    const yTop = yb + 2.52
    // Footing, sunk into whatever the ground does.
    beam(stoneM, a.clone().setY(y0 - 0.6), b.clone().setY(y0 - 0.6), 0.66, yb + 0.55 - (y0 - 0.6) + 0.6, 1.2, 0.75)
    for (const s of [1, -1]) {
      const o = out.clone().multiplyScalar(s * 0.25)
      const p0 = a.clone().add(o); const p1 = b.clone().add(o)
      const q0 = s > 0 ? p0 : p1; const q1 = s > 0 ? p1 : p0
      plasterM.quad(q0.clone().setY(yb + 0.5), q1.clone().setY(yb + 0.5), q1.clone().setY(yTop), q0.clone().setY(yTop), 1.6, [0.9, 0.9, 0.7, 0.7])
    }
    beam(timberM, a.clone().setY(yTop + 0.06), b.clone().setY(yTop + 0.06), 0.68, 0.14, 1, 0.6)
    // Its roof: two little slopes of tiles under a round ridge.
    for (const s of [1, -1]) {
      const o = a.clone().setY(yTop + 0.2).addScaledVector(out, s * 0.62)
      const lenU = s > 0 ? dir : dir.clone().negate()
      const start = s > 0 ? o : o.clone().addScaledVector(dir, len)
      tiles(tileM, start, lenU, V3(0, 0.5, 0).addScaledVector(out, -s * 0.86).normalize(), 0.7, () => 0, () => len, seed + 20)
    }
    beam(ridgeM, a.clone().setY(yTop + 0.58), b.clone().setY(yTop + 0.58), 0.26, 0.18, 0.6, 0.95)
    for (let t = 1.7; t < len - 0.5; t += 3.4) { beam(timberM, a.clone().addScaledVector(dir, t).addScaledVector(out, 0.27).setY(yb + 0.5), a.clone().addScaledVector(dir, t).addScaledVector(out, 0.27).setY(yTop), 0.1, 0.06, 1, 0.8) }
  }
  const WX1 = PLOT.x1; const WZ0 = -9.45
  /** Where the north approach's wall meets the west garden's. */
  const NZ = 4.6
  // The west garden's walls are the garden's own (garden.ts); these close the north approach and run along the east.
  plotWall(WX1, NZ, WX1, GATE.z + 2.0)
  plotWall(WX1, NZ, WEST_WALL.x1, NZ)
  plotWall(WX1, GATE.z - 2.0, WX1, WZ0)
  plotWall(WX1, WZ0, -4.9, WZ0)

  // ------------------------------------------------------------ the gate
  {
    const gx = WX1; const gz = GATE.z; const gy = SHELF
    for (const dz of [-1.75, 1.75]) {
      beam(timberM, V3(gx, gy - 0.3, gz + dz), V3(gx, gy + 4.1, gz + dz), 0.3, 0.3, 1, 0.95)
      beam(timberM, V3(gx - 1.1, gy - 0.3, gz + dz), V3(gx - 1.1, gy + 2.6, gz + dz), 0.18, 0.18, 1, 0.9)
      beam(timberM, V3(gx - 1.1, gy + 2.5, gz + dz), V3(gx, gy + 2.5, gz + dz), 0.14, 0.16, 1, 0.9)
      stoneM.box(at(gx, gy + 0.05, gz + dz), 0.55, 0.3, 0.55, 0.6, 0.85, false)
    }
    beam(timberM, V3(gx, gy + 3.7, gz - 2.2), V3(gx, gy + 3.7, gz + 2.2), 0.34, 0.3, 1, 0.85)
    beam(timberM, V3(gx, gy + 4.15, gz - 2.3), V3(gx, gy + 4.15, gz + 2.3), 2.6, 0.12, 1, 0.75)
    // (Its two leaves swing: kado.ts.)
    // The gate's roof, gabled across the way through.
    for (const s of [1, -1]) {
      const o = V3(gx + s * 1.75, gy + 4.25, gz + s * 2.7)
      tiles(tileM, o, V3(0, 0, -s), V3(-s * 0.84, 0.54, 0).normalize(), 2.1, () => 0, () => 5.4, seed + 30)
    }
    beam(ridgeM, V3(gx, gy + 5.45, gz - 2.8), V3(gx, gy + 5.45, gz + 2.8), 0.3, 0.26, 0.6, 1)
    for (const s of [1, -1]) {
      beam(timberM, V3(gx, gy + 5.4, gz + s * 2.72), V3(gx + 1.85, gy + 4.25, gz + s * 2.72), 0.08, 0.3, 1, 0.8)
      beam(timberM, V3(gx, gy + 5.4, gz + s * 2.72), V3(gx - 1.85, gy + 4.25, gz + s * 2.72), 0.08, 0.3, 1, 0.8)
    }
  }

  // ------------------------------------------------------------ materials
  const plaster = plasterSurface('#ebe7dc', '#d9d2c2', seed + 1)
  const dark = woodSurface('#3b2d22', '#5c4636', seed + 2, 14)
  const timber = woodSurface('#3c2a1c', '#6a4a30', seed + 3, 30)
  for (const s of [plaster, dark, timber]) { keep(s.map); keep(s.normalMap) }
  const mats: Record<string, Material> = {
    tile: keep(new MeshStandardMaterial({ color: '#767c82', roughness: 0.6, metalness: 0.15, vertexColors: true, envMapIntensity: 0.6 })),
    ridge: keep(new MeshStandardMaterial({ color: '#686e74', roughness: 0.6, metalness: 0.15, vertexColors: true, envMapIntensity: 0.6 })),
    plaster: keep(new MeshLambertMaterial({ map: plaster.map, color: '#f4f1ea', vertexColors: true })),
    board: keep(new MeshLambertMaterial({ map: dark.map, color: '#a89c90', vertexColors: true })),
    timber: keep(new MeshLambertMaterial({ map: timber.map, vertexColors: true })),
    stone: keep(new MeshLambertMaterial({ color: '#8e8b82', vertexColors: true })),
    copper: keep(new MeshStandardMaterial({ color: '#5f7a68', roughness: 0.55, metalness: 0.45, vertexColors: true, envMapIntensity: 0.5 })),
    soffit: keep(new MeshLambertMaterial({ map: timber.map, color: '#8a7462', vertexColors: true }))
  }
  // Snow lies on the roofs in winter.
  const uSnow = { value: 0 }
  for (const k of ['tile', 'ridge', 'copper'] as const) {
    const m = mats[k] as MeshStandardMaterial
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uSnow = uSnow
      shader.uniforms.uSnowSky = OUTSIDE.uSnowSky
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUpW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvUpW = normal.y;')
      // White where the roof faces up, and lit by the sky as the snow on the ground is (precip.ts), so it reads as snow in a grey light.
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSnow;\nuniform vec3 uSnowSky;\nvarying float vUpW;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat roofSnow = smoothstep(0.45, 0.8, vUpW) * uSnow;\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.98), roofSnow);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = mix(totalEmissiveRadiance, uSnowSky, roofSnow * 0.85);')
        // Snow is matt: no glaze, no metal, whatever the tile under it.
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.0, roofSnow);')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, roofSnow);')
    }
    // Its own program: otherwise it may be given the one already compiled for a plain material of the same kind, without the snow.
    m.customProgramCacheKey = () => 'shellSnow:' + k
  }
  // The land's light on everything: cloud shadows and the low sun's rim.
  for (const m of Object.values(mats)) {
    const before = m.onBeforeCompile.bind(m)
    m.onBeforeCompile = (shader, renderer) => { before(shader, renderer); shade.apply(shader) }
  }
  const add = (m: Mesher, mat: Material, info: string) => {
    const mesh = new Mesh(keep(m.build()), mat)
    mesh.userData.info = info
    g.add(mesh)
    return mesh
  }
  add(tileM, mats.tile as Material, 'kawara')
  add(ridgeM, mats.ridge as Material, 'kawara')
  add(plasterM, mats.plaster as Material, 'plaster')
  add(boardM, mats.board as Material, 'house')
  add(timberM, mats.timber as Material, 'house')
  add(stoneM, mats.stone as Material, 'house')
  add(copperM, mats.copper as Material, 'house')
  add(soffitM, mats.soffit as Material, 'house')

  // ------------------------------------------------------------ smoke
  // A thread of smoke from the kitchen vent: someone has the stove lit.
  const nSmoke = 40
  const sAge = new Float32Array(nSmoke); const sPos = new Float32Array(nSmoke * 3); const sSeed = new Float32Array(nSmoke)
  for (let i = 0; i < nSmoke; i++) { sAge[i] = i / nSmoke; sSeed[i] = r() }
  const smokeGeo = keep(new BufferGeometry())
  smokeGeo.setAttribute('position', new BufferAttribute(sPos, 3))
  smokeGeo.setAttribute('aAge', new BufferAttribute(sAge, 1))
  const smokeU = { uColor: { value: new Color('#d8d8d4') }, uScale: { value: 600 } }
  const smokeMat = keep(new ShaderMaterial({
    uniforms: smokeU,
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
    vertexShader: `
      attribute float aAge; varying float vA;
      uniform float uScale;
      void main () {
        vA = aAge;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = (0.5 + aAge * 3.2) * uScale / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; varying float vA;
      void main () {
        vec2 c = gl_PointCoord - 0.5; float d = dot(c, c) * 4.0;
        float a = (1.0 - d) * smoothstep(0.0, 0.08, vA) * (1.0 - smoothstep(0.35, 1.0, vA)) * 0.16;
        if (a <= 0.0) discard;
        gl_FragColor = vec4(uColor, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  const smoke = new Points(smokeGeo, smokeMat)
  smoke.frustumCulled = false
  smoke.renderOrder = 6
  smoke.raycast = () => {}
  smoke.userData.info = 'smoke'
  g.add(smoke)
  const vent = V3(VENT.x, ridgeTop + 1.1, 0.5)

  g.traverse((o) => { o.castShadow = false; o.receiveShadow = false })

  return {
    group: g,
    setSun (v: number) { smokeU.uColor.value.set('#dcdcd6').multiplyScalar(lerp(0.25, 1, v)) },
    setSeason () {},
    setSnow (amount: number) { uSnow.value = Math.min(1, amount * 1.1) },
    setView () {},
    update (time: number) {
      const breeze = wind.uBreeze.value as number
      for (let i = 0; i < nSmoke; i++) {
        const age = ((time * 0.045 + i / nSmoke) % 1)
        sAge[i] = age
        const s = sSeed[i] as number
        const rise = age * 16
        // It rises, then leans away with the air and wanders.
        sPos[i * 3] = vent.x + Math.sin(time * 0.3 + age * 5 + s) * age * 1.4 - age * age * 4 * breeze
        sPos[i * 3 + 1] = vent.y + rise
        sPos[i * 3 + 2] = vent.z + age * age * 9 * breeze + Math.cos(time * 0.25 + age * 4) * age * 1.2
      }
      smokeGeo.getAttribute('position').needsUpdate = true
      smokeGeo.getAttribute('aAge').needsUpdate = true
    },
    dispose () { for (const d of disposables) { d.dispose() } }
  }
}
