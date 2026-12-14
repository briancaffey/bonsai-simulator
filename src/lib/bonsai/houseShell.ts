// The house seen from outside: a hip-and-gable (irimoya) roof of smoked
// tiles on deep eaves with their rafters showing, copper pent roofs over the
// verandas, a tiled pent along the east and over the entrance, plastered and
// timbered outer walls with a dark boarded lower half, the plot wall round
// the north and east with its tiled coping, a roofed gate on arms (腕木門),
// and a thread of smoke from the kitchen vent.
//
// The tiles, ridges and copings are laid by roofs.ts; everything else here
// is merged into one mesh per material. Every surface faces outward: from
// inside the rooms none of it is drawn.

import {
  Group, Mesh, Points, BufferGeometry, Float32BufferAttribute, BufferAttribute, ExtrudeGeometry, CylinderGeometry, LatheGeometry, CircleGeometry, Shape,
  MeshStandardMaterial, MeshLambertMaterial, ShaderMaterial, Color, Vector2, Vector3, Matrix4, Matrix3, Quaternion, Euler, NormalBlending, type Material, type Camera, type WebGLProgramParametersWithUniforms
} from 'three'
import { makeRng, lerp, smooth } from './rng'
import { woodSurface, plasterSurface } from './textures'
import { heightAt, PLOT, GATE, SHELF } from './landform'
import { WEST_WALL, GARDEN_BOUNDS } from './garden'
import { weathered } from './precip'
import { applyWeather } from './variationWeather'
import { noise1, sag, unit, varyN } from './variation'
import { post } from './variationShapes'
import { TILE } from './variationRuns'
import { TileField, ShadowShell, laySlope, layRidge, layCoping, tileMaterial, woodMaterial, hook, roofEye, TILE_LOOK } from './roofs'
import type { Season } from './species'
import type { Wind } from './garden'
import type { LandShade } from './landShade'
import { WING_ROOF, WING, MAIN_ROOF, EAST_PENT, PLOT_WALL, inFootprint } from './layout'
import { buildWing } from './houseWing'

export interface HouseShell {
  group: Group
  setSun (v: number): void
  setSeason (season: Season): void
  setView (view: 'room' | 'out' | 'aerial'): void
  /** Advance what moves; with the camera, the roofs' tiles are given the detail their distance asks. */
  update (time: number, dt: number, camera?: Camera): void
  dispose (): void
}

/** The floor inside, and the room's own eave over the south veranda (see room.ts). */
const FLOOR = -0.8
const HISASHI = { x0: -8.08, x1: -4.92, y0: 3.765, slope: 0.1614 }

// ---------------------------------------------------------------- the main roof
/** The outer faces of the house's walls, and the top of the walls, where the rafters rest. */
const WALLS = { x0: -5.06, x1: 17.56, z: 5.06 }
const TOP = 6.25
/** How far the eaves stand out from the walls: 92 cm, as a farmhouse of tile has them. */
const EAVE_OUT = 2.3
/**
 * The roof: eave line, half-width, pitch (0.56: 5.6 sun), how far in from the
 * ends the hips run before the gables (d), how far the gable's verge
 * overhangs its wall (o), the slope's concave sag (照り), the lift of the
 * eave at the corners (軒反り) and over what distance, and the ridge's sag.
 */
const ROOF = { x0: WALLS.x0 - EAVE_OUT, x1: WALLS.x1 + EAVE_OUT, w: WALLS.z + EAVE_OUT, s: 0.56, d: 4.0, o: 0.5, conc: 0.08, lift: 0.24, liftR: 5.5, sag: 0.04 }
const COS = 1 / Math.hypot(1, ROOF.s)
/** From the tiles' seat down: the sheathing's underside (the soffit) and the rafters' underside. */
const SOFFIT = 0.13; const RAFTER = 0.15
const conc = (r: number) => -ROOF.conc * 4 * (r / ROOF.w) * (1 - r / ROOF.w)
/** The seat at the eave, so the rafters' undersides land on the wall tops. */
const YE = TOP + SOFFIT + RAFTER - ROOF.s * EAVE_OUT - conc(EAVE_OUT)
/** The main ridge's run, verge to verge. */
const RIDGE_X = [ROOF.x0 + ROOF.d - ROOF.o, ROOF.x1 - ROOF.d + ROOF.o] as const
const CORNERS: Array<[number, number]> = [[ROOF.x0, -ROOF.w], [ROOF.x0, ROOF.w], [ROOF.x1, -ROOF.w], [ROOF.x1, ROOF.w]]

// ---------------------------------------------------------------- the wing's roof
/**
 * The wing (layout.ts `WING_ROOF`): an L off the main roof's east slope, its
 * eaves at the main roof's height, a gentler pitch, the same sag in the slope
 * and the same lift at its outer corners; hipped at the east end, its ridge
 * on x = 10 dying into the main slope, a valley either side where the two
 * meet. `WR.w` is its half-width, eave to ridge, the same as the main's.
 */
const WR = {
  x0: WING_ROOF.eaves.x0, x1: WING_ROOF.eaves.x1, ze: WING_ROOF.eaves.z0, w: (WING_ROOF.eaves.x1 - WING_ROOF.eaves.x0) / 2,
  s: WING_ROOF.pitch, top: WING_ROOF.top, ridgeX: WING_ROOF.ridge.x, hipZ: WING_ROOF.ridge.z0, sag: 0.03
}
const COSW = 1 / Math.hypot(1, WR.s)
/** The corners whose eaves lift: the main roof's four and the wing's two at its east end. */
const LIFTS: Array<[number, number]> = [...CORNERS, [WR.x0, WR.ze], [WR.x1, WR.ze]]
const lift = (x: number, z: number) => {
  let dc = Infinity
  for (const [cx, cz] of LIFTS) { dc = Math.min(dc, Math.hypot(x - cx, z - cz)) }
  return ROOF.lift * Math.pow(Math.max(0, 1 - dc / ROOF.liftR), 2)
}
const ridgeSag = (x: number) => sag(Math.min(1, Math.max(0, (x - RIDGE_X[0]) / (RIDGE_X[1] - RIDGE_X[0]))), ROOF.sag) + 0.006 * noise1(x * 0.7, 91)
/** Where the tiles rest, `r` in from the eave at (x, z). */
const seat = (r: number, x: number, z: number) => YE + ROOF.s * r + conc(r) + lift(x, z) - ridgeSag(x) * Math.pow(r / ROOF.w, 2)

/** The wing's seat at its eave: its rafters rest on its own wall tops, 0.14 under the main's, so the eaves meet level. */
const YEW = WR.top + SOFFIT + RAFTER - WR.s * EAVE_OUT - conc(EAVE_OUT)
/** Where the wing's ridge begins, dying into the main slope (found below), and its sag between there and the hips. */
const wingSag = (z: number) => sag(Math.min(1, Math.max(0, (z - WR.hipZ) / (WING_ROOF.ridge.z1 - WR.hipZ))), WR.sag)
/** Where the wing's tiles rest, `r` in from its nearest eave at (x, z). */
const seatW = (r: number, x: number, z: number) => YEW + WR.s * r + conc(r) + lift(x, z) - wingSag(z) * Math.pow(r / WR.w, 2)
/** The main roof's east slope at (x, z), and the wing's south and north slopes. */
const mainE = (x: number, z: number) => seat(ROOF.w + z, x, z)
const wingS = (x: number, z: number) => seatW(x - WR.x0, x, z)
const wingN = (x: number, z: number) => seatW(WR.x1 - x, x, z)
/** Where f changes sign between a and b, or null. */
function root (f: (t: number) => number, a: number, b: number): number | null {
  let fa = f(a); const fb = f(b)
  if (fa * fb > 0) { return null }
  for (let i = 0; i < 40; i++) {
    const m = (a + b) / 2; const fm = f(m)
    if ((fm < 0) === (fa < 0)) { a = m; fa = fm } else { b = m }
  }
  return (a + b) / 2
}
/** The valleys: along the main slope at `z`, where the wing's south and north slopes rise through it (null where they do not). */
const valleyX = (z: number): [number, number] | null => {
  const s = root(x => wingS(x, z) - mainE(x, z), WR.x0 - 0.6, WR.ridgeX)
  const n = root(x => wingN(x, z) - mainE(x, z), WR.ridgeX, WR.x1 + 0.6)
  return s === null && n === null ? null : [s ?? WR.ridgeX, n ?? WR.ridgeX]
}
/** Along the wing at `x`, where its slope runs into the main one. */
const valleyZ = (x: number) => root(z => mainE(x, z) - (x < WR.ridgeX ? wingS(x, z) : wingN(x, z)), -ROOF.w - 1, 0.5) ?? 0
/** Where the wing's ridge meets the main slope. */
const RIDGE_JOIN = root(z => mainE(WR.ridgeX, z) - seatW(WR.w, WR.ridgeX, z), -ROOF.w, 0) ?? WING_ROOF.ridge.z1
/**
 * The valleys in plan, foot to top (`VALLEY_N` points each): the copper
 * trough is laid along them, and the tiles either side are cut on them.
 */
const VALLEY_N = 24
const VALLEY_LINES: Array<Array<[number, number]>> = [-1, 1].map(side => Array.from({ length: VALLEY_N + 1 }, (_, i) => {
  const x = lerp(side < 0 ? WR.x0 : WR.x1, WR.ridgeX, i / VALLEY_N)
  return [x, i === VALLEY_N ? RIDGE_JOIN : valleyZ(x)] as [number, number]
}))
/**
 * The open channel of copper left either side of a valley's line, square to
 * it in plan: the tiles are cut on a line this far off it (as a roofer
 * snaps a chalk line and cuts each tile on it), and the copper's turned-up
 * edges stand just inside their cut ends. About 7 cm.
 */
const VALLEY_GAP = 0.17
/** How far past the valley's line the courses are laid, to be cut back to it. */
const VALLEY_OVER = 0.9
/**
 * Cut the tiles on the valleys' lines, in the tile shader: a tile of the main
 * slope (its own up leaning to -z) keeps what lies up the main slope from its
 * valley's line, a tile of the wing's slopes what lies on the wing's side,
 * each `VALLEY_GAP` clear of the line, as far as the courses were laid past
 * it. Ridge pieces, which face up, are left whole, as is everything away
 * from the valleys.
 */
function valleyCut (shader: WebGLProgramParametersWithUniforms) {
  const v2 = (p: [number, number]) => `vec2(${p[0].toFixed(4)}, ${p[1].toFixed(4)})`
  const [S, N] = VALLEY_LINES as [Array<[number, number]>, Array<[number, number]>]
  const top = Math.max(...VALLEY_LINES.flat().map(p => p[1])) + 0.3
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vVcW;\nvarying vec2 vVcN;')
    .replace('#include <project_vertex>', [
      '#include <project_vertex>',
      '#ifdef USE_INSTANCING',
      '  vVcW = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;',
      '  vVcN = normalize( ( modelMatrix * instanceMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ).xz;',
      '#else',
      '  vVcW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vVcN = vec2( 0.0 );',
      '#endif'
    ].join('\n'))
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
varying vec3 vVcW;
varying vec2 vVcN;
const vec2 VALLEY_S[${VALLEY_N + 1}] = vec2[${VALLEY_N + 1}](${S.map(v2).join(', ')});
const vec2 VALLEY_N[${VALLEY_N + 1}] = vec2[${VALLEY_N + 1}](${N.map(v2).join(', ')});
// How far a point in plan lies off a valley's line, square to it: + up the main slope (+z), - on the wing's side.
float valleyOff (vec2 L[${VALLEY_N + 1}], vec2 p) {
  for (int i = 0; i < ${VALLEY_N}; i++) {
    vec2 a = L[i]; vec2 b = L[i + 1];
    if ((p.x - a.x) * (p.x - b.x) <= 0.0 && abs(b.x - a.x) > 1e-5) {
      float s = (b.y - a.y) / (b.x - a.x);
      return (p.y - (a.y + s * (p.x - a.x))) / sqrt(1.0 + s * s);
    }
  }
  return 1e3;
}`)
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  if (vVcW.y > 4.5 && vVcW.x > ${WR.x0.toFixed(3)} && vVcW.x < ${WR.x1.toFixed(3)} && vVcW.z < ${top.toFixed(3)} && vVcW.z > ${(-ROOF.w - 1).toFixed(3)} && dot(vVcN, vVcN) > 0.04) {
    float off = vVcW.x < ${WR.ridgeX.toFixed(3)} ? valleyOff(VALLEY_S, vVcW.xz) : valleyOff(VALLEY_N, vVcW.xz);
    bool mainSlope = vVcN.y < -abs(vVcN.x);
    // (The main roof's hipped end faces as the wing's north slope does, but lies well up the main slope from the valley.)
    if (mainSlope ? off < ${VALLEY_GAP.toFixed(3)} : off > ${(-VALLEY_GAP).toFixed(3)} && off < ${(VALLEY_OVER + 0.7).toFixed(3)}) { discard; }
  }`)
}
/** The kitchen's smoke vent rides the ridge. */
/** How far in from the eave's corner a hip's ridge stops. */
const HIP_END = 0.3
const VENT = { x: 14.2, len: 2.0, half: 0.55, h: 0.75 }

// ---------------------------------------------------------------- the pent roofs
/** The tiled pent along the east wall and round the corner over the entrance: depth, pitch, seat at the wall, its free ends. */
const NE = { p: 1.6, s: 0.45, top: 4.35, xs: -4.3, zn: 0.5 }
/** The copper pents: their north end, and where the rain chain hangs. */
const PENT = { xw: 13.15, chain: 3.4 }

/** Collects one material's geometry, with a colour per vertex. */
export class Mesher {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = []
  /** The colour multiplied into every vertex added. */
  rgb: [number, number, number] = [1, 1, 1]
  /** Runs of the index by what they are (ask.ts): `mark` starts one; '' goes back to the mesh's own name. */
  private runs: Array<{ start: number, count: number, info: string }> = []
  mark (info: string) { this.runs.push({ start: this.idx.length, count: 0, info }) }
  private v = new Vector3(); private n = new Vector3()
  vert (p: Vector3, n: Vector3, u: number, v: number, c = 1) {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v); this.col.push(c * this.rgb[0], c * this.rgb[1], c * this.rgb[2])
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
  /** A triangle of vertices already added, wound so it faces up. */
  upTri (a: number, b: number, c: number) {
    const P = this.pos
    const ux = (P[b * 3] as number) - (P[a * 3] as number); const uz = (P[b * 3 + 2] as number) - (P[a * 3 + 2] as number)
    const vx = (P[c * 3] as number) - (P[a * 3] as number); const vz = (P[c * 3 + 2] as number) - (P[a * 3 + 2] as number)
    // The face's normal is u × v (three's front is anticlockwise); its y decides.
    if (uz * vx - ux * vz > 0) { this.idx.push(a, b, c) } else { this.idx.push(a, c, b) }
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
  /** Another geometry, placed by `m`, shaded `c`. */
  add (geo: BufferGeometry, m: Matrix4, c = 1) {
    const p = geo.getAttribute('position'); const n = geo.getAttribute('normal'); const t = geo.getAttribute('uv')
    const nm = new Matrix3().getNormalMatrix(m)
    const base = this.pos.length / 3
    const v = new Vector3(); const w = new Vector3()
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); w.fromBufferAttribute(n, i).applyMatrix3(nm).normalize()
      this.vert(v, w, t ? t.getX(i) : 0, t ? t.getY(i) : 0, c)
    }
    if (geo.index) { for (let i = 0; i < geo.index.count; i++) { this.idx.push(base + geo.index.getX(i)) } } else { for (let i = 0; i < p.count; i++) { this.idx.push(base + i) } }
  }
  /** A round pipe along a polyline, `sides` round. */
  tube (pts: Vector3[], r: number, sides = 6, c = 1) {
    const rings: number[][] = []
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)] as Vector3; const b = pts[Math.min(pts.length - 1, i + 1)] as Vector3
      const d = b.clone().sub(a).normalize()
      const s = Math.abs(d.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)
      const e1 = s.clone().cross(d).normalize(); const e2 = d.clone().cross(e1)
      const ring: number[] = []
      for (let k = 0; k <= sides; k++) {
        const a2 = k / sides * Math.PI * 2
        const nv = e1.clone().multiplyScalar(Math.cos(a2)).addScaledVector(e2, Math.sin(a2))
        ring.push(this.vert((pts[i] as Vector3).clone().addScaledVector(nv, r), nv, k / sides, i, c))
      }
      rings.push(ring)
    }
    for (let i = 0; i < rings.length - 1; i++) {
      const a = rings[i] as number[]; const b = rings[i + 1] as number[]
      for (let k = 0; k < sides; k++) { this.idx.push(a[k] as number, b[k] as number, a[k + 1] as number, a[k + 1] as number, b[k] as number, b[k + 1] as number) }
    }
  }
  /** A half-round gutter from a to b, open above, radius r: its outside and its inside. */
  gutter (a: Vector3, b: Vector3, r: number, c = 1) {
    const d = b.clone().sub(a).normalize()
    const side = new Vector3(0, 1, 0).cross(d).normalize(); const up = new Vector3(0, 1, 0)
    const segs = 6
    for (const inner of [false, true]) {
      const ra = inner ? r - 0.012 : r
      const A: number[] = []; const B: number[] = []
      for (let k = 0; k <= segs; k++) {
        const t = Math.PI + Math.PI * k / segs
        const nv = side.clone().multiplyScalar(Math.cos(t)).addScaledVector(up, Math.sin(t))
        const nn = inner ? nv.clone().negate() : nv
        A.push(this.vert(a.clone().addScaledVector(nv, ra), nn, k / segs, 0, inner ? c * 0.8 : c))
        B.push(this.vert(b.clone().addScaledVector(nv, ra), nn, k / segs, a.distanceTo(b), inner ? c * 0.8 : c))
      }
      for (let k = 0; k < segs; k++) {
        const p = A[k] as number; const q = A[k + 1] as number; const s = B[k] as number; const t = B[k + 1] as number
        if (inner) { this.idx.push(p, q, s, q, t, s) } else { this.idx.push(p, s, q, q, s, t) }
      }
    }
    // The rolled bead along its outer lip.
    this.tube([a.clone().addScaledVector(side, -r), b.clone().addScaledVector(side, -r)], 0.018, 5, c)
    this.tube([a.clone().addScaledVector(side, r), b.clone().addScaledVector(side, r)], 0.012, 4, c)
  }
  build (): BufferGeometry {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3))
    g.setIndex(this.idx)
    this.runs.forEach((r, i) => { r.count = (this.runs[i + 1]?.start ?? this.idx.length) - r.start })
    const runs = this.runs.filter(r => r.info && r.count > 0)
    if (runs.length) { g.userData.infoRanges = runs }
    return g
  }
}

/**
 * An ogre tile (鬼瓦) standing at a ridge's end, `h` tall, its base at the
 * origin, facing +z: a slab flaring to two feet and rounding over the top,
 * a raised border inside its edge and a boss at its heart.
 */
function oniGeometry (): BufferGeometry[] {
  const outline = (k: number, cy: number) => {
    const P = (x: number, y: number) => new Vector2(x * k, cy + (y - cy) * k)
    const s = new Shape()
    const pts = [P(-0.62, 0), P(-0.42, 0.2), P(-0.44, 0.45), P(-0.5, 0.8), P(-0.3, 0.97), P(0, 1.05), P(0.3, 0.97), P(0.5, 0.8), P(0.44, 0.45), P(0.42, 0.2), P(0.62, 0)]
    s.moveTo((pts[0] as Vector2).x, (pts[0] as Vector2).y)
    for (let i = 1; i < pts.length - 1; i += 2) { s.quadraticCurveTo((pts[i] as Vector2).x, (pts[i] as Vector2).y, (pts[i + 1] as Vector2).x, (pts[i + 1] as Vector2).y) }
    s.lineTo((pts[0] as Vector2).x, (pts[0] as Vector2).y)
    return s
  }
  const body = new ExtrudeGeometry(outline(1, 0.5), { depth: 0.16, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1, curveSegments: 4 })
  const band = outline(0.84, 0.5); band.holes.push(outline(0.66, 0.5))
  const rim = new ExtrudeGeometry(band, { depth: 0.035, bevelEnabled: false, curveSegments: 4 })
  rim.translate(0, 0, 0.17)
  const boss = new CylinderGeometry(0.15, 0.18, 0.08, 14)
  boss.rotateX(Math.PI / 2); boss.translate(0, 0.52, 0.2)
  return [body, rim, boss]
}

export function buildHouseShell (seed: number, wind: Wind, shade: LandShade): HouseShell {
  const g = new Group()
  g.name = 'house'
  const r = makeRng(seed)
  const disposables: Array<{ dispose(): void }> = []
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x }

  const plasterM = new Mesher(); const boardM = new Mesher(); const timberM = new Mesher(); const stoneM = new Mesher()
  const copperM = new Mesher(); const soffitM = new Mesher(); const oniM = new Mesher(); const tinM = new Mesher()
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
  const onis = oniGeometry()
  /** An ogre tile `h` tall at `base`, facing `out` (horizontal). */
  const oni = (base: Vector3, out: Vector3, h: number, s: number) => {
    const f = out.clone().setY(0).normalize(); const up = V3(0, 1, 0); const x = up.clone().cross(f)
    const m = new Matrix4().makeBasis(x, up, f).scale(V3(h, h, h)).setPosition(base)
    const tone = 0.95 + 0.1 * unit(seed, s)
    onis.forEach((o, i) => oniM.add(o, m, tone * (i === 2 ? 0.9 : 1)))
  }

  // ------------------------------------------------------------ the tiles
  const land = (s: Parameters<LandShade['apply']>[0]) => shade.apply(s)
  const tileMat = keep(tileMaterial(land)); const woodMat = keep(woodMaterial(land))
  hook(tileMat, valleyCut, 'valley')
  const field = new TileField(tileMat, woodMat)
  const shadow = new ShadowShell()

  // (The main roof casts through light.ts's roofShade; the shell below is for the smaller roofs.)
  // ------------------------------------------------------------ main roof
  const { x0: X0, x1: X1, w: W, d: DD, o: OO } = ROOF
  const vergeX = [X0 + DD - OO, X1 - DD + OO] as const
  const upperCols = Math.round((vergeX[1] - vergeX[0]) / TILE.pitch)
  // The two long slopes: hipped at the foot, gabled above, the columns set out verge to verge.
  // The east one is laid in three parts: south of the wing, north of it (the "ear" over the
  // landing), and whole above where the wing's ridge dies into it; each course cut short of the
  // valleys, where the copper shows.
  for (const sz of [1, -1]) {
    const range = (v: number): [number, number] => { const rr = v * COS; return rr < DD ? [X0 + rr, X1 - rr] : [vergeX[0], vergeX[1]] }
    laySlope(field, {
      at: (u, v, out) => { const rr = v * COS; const z = sz * (W - rr); return out.set(u, seat(rr, u, z), z) },
      range,
      // Each course runs on past the valleys' lines to whole tiles, and the shader cuts it back to them (valleyCut).
      ranges: sz > 0 ? undefined : (v) => {
        const [lo, hi] = range(v)
        const cut = valleyX(-(W - v * COS))
        if (!cut) { return [[lo, hi]] }
        const p = (vergeX[1] - vergeX[0]) / upperCols
        const a = Math.min(hi, vergeX[0] + Math.ceil((cut[0] + VALLEY_OVER - vergeX[0]) / p) * p)
        const b = Math.max(lo, vergeX[0] + Math.floor((cut[1] - VALLEY_OVER - vergeX[0]) / p) * p)
        return a >= b ? [[lo, hi]] : [[lo, a], [b, hi]]
      },
      vTop: W / COS, u0: vergeX[0], pitch: (vergeX[1] - vergeX[0]) / upperCols,
      verge: [true, true], vergeFrom: DD / COS,
      seed: seed + (sz > 0 ? 1 : 2), mossReach: 1.4
    })
  }
  // The wing: its south and north slopes from the hips at the east end to the valleys, and the hipped end.
  for (const side of [-1, 1]) {
    const ex = side < 0 ? WR.x0 : WR.x1
    laySlope(field, {
      at: (u, v, out) => { const rr = v * COSW; const x = ex - side * rr; return out.set(x, seatW(rr, x, u), u) },
      range: (v) => { const rr = v * COSW; return [WR.ze + rr, WR.ze + Math.ceil((valleyZ(ex - side * rr) + VALLEY_OVER - WR.ze) / TILE.pitch) * TILE.pitch] },
      vTop: WR.w / COSW, u0: WR.ze, pitch: TILE.pitch,
      seed: seed + (side < 0 ? 5 : 6), mossReach: 1.4, damp: side > 0 ? 0.25 : 0
    })
  }
  laySlope(field, {
    at: (u, v, out) => { const rr = v * COSW; const z = WR.ze + rr; return out.set(u, seatW(rr, u, z), z) },
    range: (v) => { const rr = v * COSW; return [WR.x0 + rr, WR.x1 - rr] },
    vTop: WR.w / COSW, u0: WR.ridgeX - TILE.pitch / 2,
    seed: seed + 7, mossReach: 1.6, damp: 0.1
  })
  // The hipped ends, up to the foot of each gable; the north one stays damp.
  for (const sx of [1, -1]) {
    laySlope(field, {
      at: (u, v, out) => { const rr = v * COS; const x = sx > 0 ? X0 + rr : X1 - rr; return out.set(x, seat(rr, x, u), u) },
      range: (v) => { const rr = v * COS; return [-(W - rr), W - rr] },
      vTop: DD / COS, u0: -TILE.pitch / 2,
      seed: seed + (sx > 0 ? 3 : 4), mossReach: 1.6, damp: sx < 0 ? 0.3 : 0
    })
  }
  // The main ridge, broken by the smoke vent; the verges' ridges down to the gables' feet; the hips; the gables' feet.
  const ridgeAt = (x: number) => seat(W, x, 0) + 0.03
  let ridgeTop = 0
  for (const [a, b] of [[vergeX[0] - 0.05, VENT.x - VENT.len / 2], [VENT.x + VENT.len / 2, vergeX[1] + 0.05]] as const) {
    ridgeTop = layRidge(field, { path: (t, out) => { const x = lerp(a, b, t); return out.set(x, ridgeAt(x), 0) }, layers: 5, cap: 0.2, seed: seed + 40 + a, drop: ROOF.s })
  }
  for (const [ix, xv] of [[0, vergeX[0] + 0.33], [1, vergeX[1] - 0.33]] as const) {
    for (const sz of [1, -1]) {
      layRidge(field, {
        path: (t, out) => { const rr = lerp(W, DD, t); const z = sz * (W - rr); return out.set(xv, seat(rr, xv, z) + 0.03, z) },
        layers: 3, cap: 0.15, seed: seed + 50 + ix * 2 + sz, drop: 0.15, scale: 0.9
      })
      // Its foot: a small ogre tile looking down the verge.
      const rr = DD + 0.05; const z = sz * (W - rr)
      oni(V3(xv, seat(rr, xv, z) - 0.02, z), V3(0, 0, sz), 0.55, 60 + ix * 2 + sz)
      // The hip, from the gable's foot down to the eave's corner, which lifts.
      const hx = ix === 0 ? X0 + DD : X1 - DD
      const ex = ix === 0 ? X0 : X1
      layRidge(field, {
        path: (t, out) => { const rr2 = lerp(DD, HIP_END, t); const x = lerp(hx, ex + (ix === 0 ? HIP_END : -HIP_END), t); const zz = sz * (W - rr2); return out.set(x, seat(rr2, x, zz) + 0.03, zz) },
        layers: 3, cap: 0.16, seed: seed + 70 + ix * 2 + sz, drop: 0.4, scale: 0.9
      })
      // Below it, a row of caps runs on over the cut tiles to the corner's lifted tip.
      layRidge(field, {
        path: (t, out) => { const rr2 = lerp(HIP_END + 0.05, 0.04, t); const x = ex + (ix === 0 ? rr2 : -rr2); const zz = sz * (W - rr2); return out.set(x, seat(rr2, x, zz) + 0.03, zz) },
        layers: 0, cap: 0.15, seed: seed + 75 + ix * 2 + sz, drop: 0.4, scale: 0.9, bed: false
      })
      // The hip ends a little short of the corner in a small ogre tile.
      const ox = ex + (ix === 0 ? HIP_END - 0.05 : -HIP_END + 0.05); const oz = sz * (W - HIP_END + 0.05)
      oni(V3(ox, seat(HIP_END - 0.05, ox, oz) + 0.02, oz), V3(ix === 0 ? -1 : 1, 0, sz), 0.55, 80 + ix * 2 + sz)
    }
    // The foot of the gable: two noshi courses where the hipped end meets the gable's wall.
    const gx = ix === 0 ? X0 + DD + 0.02 : X1 - DD - 0.02
    layRidge(field, { path: (t, out) => { const z = lerp(-(W - DD), W - DD, t); return out.set(gx, seat(DD, gx, z) + 0.03, z) }, layers: 2, cap: 0.13, seed: seed + 90 + ix, drop: 0.3, scale: 0.85 })
    // The great ogre tiles at the main ridge's ends.
    const ox = ix === 0 ? vergeX[0] - 0.08 : vergeX[1] + 0.08
    oni(V3(ox, ridgeAt(ox) - 0.02, 0), V3(ix === 0 ? -1 : 1, 0, 0), 1.05, 90 + ix)
  }

  // The wing's ridge, from where the hips meet over the east end to where it dies into the main slope; the
  // hips down to its corners, each ending in a small ogre tile, and a larger one where they meet the ridge.
  const ridgeW = (z: number) => seatW(WR.w, WR.ridgeX, z) + 0.03
  const wingTop = layRidge(field, { path: (t, out) => { const z = lerp(WR.hipZ - 0.05, RIDGE_JOIN + 0.12, t); return out.set(WR.ridgeX, ridgeW(z), z) }, layers: 4, cap: 0.18, seed: seed + 400, drop: WR.s })
  oni(V3(WR.ridgeX, ridgeW(WR.hipZ) - 0.02, WR.hipZ - 0.12), V3(0, 0, -1), wingTop + 0.4, 401)
  for (const side of [-1, 1]) {
    const ex = side < 0 ? WR.x0 : WR.x1
    const hp = (rr: number, out: Vector3) => { const x = ex - side * rr; const z = WR.ze + rr; return out.set(x, seatW(rr, x, z) + 0.03, z) }
    layRidge(field, { path: (t, out) => hp(lerp(WR.w, HIP_END, t), out), layers: 3, cap: 0.16, seed: seed + 410 + side, drop: 0.35, scale: 0.9 })
    layRidge(field, { path: (t, out) => hp(lerp(HIP_END + 0.05, 0.04, t), out), layers: 0, cap: 0.15, seed: seed + 412 + side, drop: 0.35, scale: 0.9, bed: false })
    const tip = hp(HIP_END - 0.05, new Vector3())
    oni(tip.setY(tip.y - 0.01), V3(-side, 0, -1), 0.55, 415 + side)
  }
  // The valleys: a trough of copper sheet under the tiles' cut ends, from each eave corner up to where the wing's ridge
  // dies, a little green where the water runs, brown at its sides under the tiles.
  {
    copperM.mark('tanidoi')
    const c = new Color()
    // Across it, square to its line: [how far off the line, how far over the slope there]. Just inside the tiles' cut
    // ends, a turned-up edge (立ち上がり) that keeps water off the tiles' undersides, folded down at once to pass under
    // the tiles' troughs; between the two, the flat channel.
    const ACROSS: Array<[number, number]> = [[-0.42, -0.06], [-VALLEY_GAP - 0.01, -0.04], [-VALLEY_GAP + 0.035, 0.035], [-VALLEY_GAP + 0.06, 0.0], [0, -0.02], [VALLEY_GAP - 0.06, 0.0], [VALLEY_GAP - 0.035, 0.035], [VALLEY_GAP + 0.01, -0.04], [0.42, -0.06]]
    for (const [si, side] of [-1, 1].entries()) {
      const n = VALLEY_N
      const L = VALLEY_LINES[si] as Array<[number, number]>
      const rows: number[][] = []
      for (let i = 0; i <= n; i++) {
        const t = i / n
        const [x, z] = L[i] as [number, number]
        const [xa, za] = L[Math.max(0, i - 1)] as [number, number]; const [xb, zb] = L[Math.min(n, i + 1)] as [number, number]
        // Square to the line in plan, toward the main slope (+z).
        const d = V3(xb - xa, 0, zb - za).normalize(); const perp = V3(-d.z, 0, d.x)
        if (perp.z < 0) { perp.negate() }
        const row: number[] = []
        ACROSS.forEach(([o, lift], k) => {
          const px = x + perp.x * o; const pz = z + perp.z * o
          // Up the main slope on its side, up the wing's on the other; the channel follows the lower of the two.
          const sy = o > 0 ? mainE(px, pz) : side < 0 ? wingS(px, pz) : wingN(px, pz)
          const p = V3(px, Math.min(sy, mainE(px, pz), side < 0 ? wingS(px, pz) : wingN(px, pz)) + lift, pz)
          if (Math.abs(o) > 0.3) { p.y = sy + lift }
          patina(c, p, i * 0.7 + side, Math.abs(o) < VALLEY_GAP ? 0.1 : 0.7, Math.abs(o) < VALLEY_GAP - 0.05 ? 0.9 : 0.45)
          if (Math.abs(Math.abs(o) - VALLEY_GAP + 0.035) < 1e-3) { c.multiplyScalar(1.12) }
          copperM.rgb = [c.r, c.g, c.b]
          row.push(copperM.vert(p, V3(0, 1, 0), k / 2, t * 8))
        })
        rows.push(row)
      }
      for (let i = 0; i < n; i++) {
        const a = rows[i] as number[]; const b = rows[i + 1] as number[]
        for (let k = 0; k < ACROSS.length - 1; k++) {
          const p = a[k] as number; const q = a[k + 1] as number; const r2 = b[k] as number; const s2 = b[k + 1] as number
          copperM.upTri(p, q, r2); copperM.upTri(q, s2, r2)
        }
      }
    }
    copperM.mark('')
  }

  // The gables: boards under a lattice of battens (狐格子), bargeboards along the verges, a hanging fish at the apex.
  for (const [ix, sx] of [[0, 1], [1, -1]] as const) {
    const gx = ix === 0 ? X0 + DD + 0.1 : X1 - DD - 0.1
    const half = W - DD
    const under = (z: number) => seat(W - Math.abs(z), gx, z) - SOFFIT - 0.05
    const a = V3(gx, seat(DD, gx, -half) + 0.12, -sx * half); const b = V3(gx, seat(DD, gx, half) + 0.12, sx * half); const c = V3(gx, under(0), 0)
    boardM.tri(a, b, c, 0.8, 0.5)
    for (let z = -half + 0.22; z < half; z += 0.28) { beam(timberM, V3(gx - sx * 0.04, a.y + 0.04, z), V3(gx - sx * 0.04, under(z) - 0.03, z), 0.05, 0.05, 1, 0.5) }
    for (let y = a.y + 0.5; y < c.y - 0.1; y += 0.5) {
      const zh = Math.max(0, W - (y - YE) / ROOF.s) - 0.05
      const hz = Math.min(half, (c.y - y) / ROOF.s)
      if (hz > 0.1) { beam(timberM, V3(gx - sx * 0.05, y, -hz), V3(gx - sx * 0.05, y, hz), 0.04, 0.04, 1, 0.45) }
      void zh
    }
    const bx = ix === 0 ? vergeX[0] + 0.04 : vergeX[1] - 0.04
    for (const sz of [1, -1]) {
      // The bargeboard follows the verge's curve, from the ridge to the gable's foot.
      const pts: Vector3[] = []
      for (let i = 0; i <= 6; i++) { const rr = lerp(W, DD, i / 6); const z = sz * (W - rr); pts.push(V3(bx, seat(rr, bx, z) - 0.24, z)) }
      for (let i = 0; i < 6; i++) { beam(timberM, pts[i] as Vector3, pts[i + 1] as Vector3, 0.09, 0.4, 1, 0.85) }
      // The underside of the verge's overhang, between bargeboard and gable.
      for (let i = 0; i < 6; i++) {
        const r0 = lerp(W, DD, i / 6); const r1 = lerp(W, DD, (i + 1) / 6)
        const z0 = sz * (W - r0); const z1 = sz * (W - r1)
        const p = [V3(bx, seat(r0, bx, z0) - SOFFIT, z0), V3(gx, seat(r0, gx, z0) - SOFFIT, z0), V3(gx, seat(r1, gx, z1) - SOFFIT, z1), V3(bx, seat(r1, bx, z1) - SOFFIT, z1)] as const
        if (sz * sx > 0) { soffitM.quad(p[0], p[1], p[2], p[3], 1, [0.6, 0.6, 0.6, 0.6]) } else { soffitM.quad(p[3], p[2], p[1], p[0], 1, [0.6, 0.6, 0.6, 0.6]) }
      }
    }
    timberM.box(at(bx - sx * 0.02, ridgeAt(bx) - 0.75, 0), 0.08, 0.6, 0.45, 1, 0.8, false)
  }

  // The smoke vent (煙出し): a louvred box on the ridge under a little roof of its own.
  const vy = ridgeAt(VENT.x) + VENT.h
  {
    const vx0 = VENT.x - VENT.len / 2; const vx1 = VENT.x + VENT.len / 2
    const y0 = ridgeAt(VENT.x) - 0.3
    timberM.mark('kemuridashi'); boardM.mark('kemuridashi')
    for (const sz of [1, -1]) {
      for (let i = 0; i < 5; i++) {
        const y = y0 + 0.4 + i * 0.13
        timberM.box(at(VENT.x, y, sz * VENT.half, 0, sz * 0.6), VENT.len, 0.11, 0.025, 1, 0.55, false)
      }
      for (const x of [vx0, vx1]) { timberM.box(at(x, (y0 + vy) / 2, sz * VENT.half), 0.08, vy - y0, 0.08, 1, 0.7, false) }
    }
    for (const x of [vx0, vx1]) { boardM.box(at(x, (y0 + vy) / 2, 0), 0.04, vy - y0, VENT.half * 2, 0.6, 0.45, false) }
    timberM.mark(''); boardM.mark('')
    const ve = 0.85; const vs = 0.6; const vc = 1 / Math.hypot(1, vs)
    for (const sz of [1, -1]) {
      laySlope(field, {
        at: (u, v, out) => { const rr = v * vc; return out.set(u, vy + rr * vs, sz * (ve - rr)) },
        range: () => [vx0 - 0.3, vx1 + 0.3], vTop: ve / vc, u0: vx0 - 0.3, pitch: (VENT.len + 0.6) / 4, verge: [true, true],
        seed: seed + 130 + sz, mossReach: 0.3, shadow
      })
    }
    const vt = layRidge(field, { path: (t, out) => out.set(lerp(vx0 - 0.35, vx1 + 0.35, t), vy + ve * vs + 0.02, 0), layers: 2, cap: 0.12, seed: seed + 133, drop: vs, scale: 0.8, shadow })
    for (const [x, s] of [[vx0 - 0.4, -1], [vx1 + 0.4, 1]] as const) { oni(V3(x, vy + ve * vs - 0.02, 0), V3(s, 0, 0), vt + 0.15, 140 + s) }
  }

  // ------------------------------------------------------------ the eaves
  // Seen from below: rafters (垂木) on the wall plates, the sheathing boards
  // over them, a hip rafter (隅木) at each corner, a board along their ends
  // (広小舞), boards closing the gaps over the walls, and a copper gutter
  // hung level on iron hooks under the eave tiles.
  {
    /**
     * Each side of eave: its run along the eave line, a point `rr` in from it,
     * the seat there, how far in its underside runs from the eave (`rMin`, more
     * than nothing where a valley takes the corner) and to (`rMax`: the wall,
     * or a hip), the wall plate under it and which way is out.
     */
    interface Side { u0: number, u1: number, pt: (u: number, rr: number) => Vector3, seat: (rr: number, x: number, z: number) => number, rMin: (u: number) => number, rMax: (u: number) => number, wall: Array<[Vector3, Vector3, number]>, out: Vector3 }
    const inCorner = (u: number) => u > WR.x0 && u < WR.x1
    const sides: Side[] = [
      // The main roof's east eave is cut between the valleys' feet: there the wing's eaves take over.
      { u0: X0, u1: X1, pt: (u, rr) => V3(u, 0, -(W - rr)), seat, rMin: u => inCorner(u) ? Math.max(0, W + valleyZ(u)) : 0, rMax: u => Math.max(0, Math.min(EAVE_OUT, u - X0, X1 - u)), wall: [[V3(WALLS.x0, 0, -WALLS.z - 0.02), V3(WING.x0, 0, -WALLS.z - 0.02), TOP], [V3(WING.x1, 0, -WALLS.z - 0.02), V3(WALLS.x1, 0, -WALLS.z - 0.02), TOP]], out: V3(0, 0, -1) },
      { u0: X0, u1: X1, pt: (u, rr) => V3(u, 0, W - rr), seat, rMin: () => 0, rMax: u => Math.max(0, Math.min(EAVE_OUT, u - X0, X1 - u)), wall: [[V3(WALLS.x0, 0, WALLS.z + 0.02), V3(WALLS.x1, 0, WALLS.z + 0.02), TOP]], out: V3(0, 0, 1) },
      { u0: -W, u1: W, pt: (u, rr) => V3(X0 + rr, 0, u), seat, rMin: () => 0, rMax: u => Math.max(0, Math.min(EAVE_OUT, u + W, W - u)), wall: [[V3(WALLS.x0 - 0.02, 0, -WALLS.z), V3(WALLS.x0 - 0.02, 0, WALLS.z), TOP]], out: V3(-1, 0, 0) },
      { u0: -W, u1: W, pt: (u, rr) => V3(X1 - rr, 0, u), seat, rMin: () => 0, rMax: u => Math.max(0, Math.min(EAVE_OUT, u + W, W - u)), wall: [[V3(WALLS.x1 + 0.02, 0, -WALLS.z), V3(WALLS.x1 + 0.02, 0, WALLS.z), TOP]], out: V3(1, 0, 0) },
      // The wing's south and north eaves, from the hips at the east end to the main wall, the valley taking the inside corner; and its east end.
      { u0: WR.ze, u1: -WALLS.z, pt: (u, rr) => V3(WR.x0 + rr, 0, u), seat: seatW, rMin: u => u > -W ? Math.max(0, (valleyX(u)?.[0] ?? WR.x0) - WR.x0) : 0, rMax: u => Math.max(0, Math.min(EAVE_OUT, u - WR.ze)), wall: [[V3(WING.x0 - 0.02, 0, WING.z0), V3(WING.x0 - 0.02, 0, -WALLS.z), WR.top]], out: V3(-1, 0, 0) },
      { u0: WR.ze, u1: -WALLS.z, pt: (u, rr) => V3(WR.x1 - rr, 0, u), seat: seatW, rMin: u => u > -W ? Math.max(0, WR.x1 - (valleyX(u)?.[1] ?? WR.x1)) : 0, rMax: u => Math.max(0, Math.min(EAVE_OUT, u - WR.ze)), wall: [[V3(WING.x1 + 0.02, 0, WING.z0), V3(WING.x1 + 0.02, 0, -WALLS.z), WR.top]], out: V3(1, 0, 0) },
      { u0: WR.x0, u1: WR.x1, pt: (u, rr) => V3(u, 0, WR.ze + rr), seat: seatW, rMin: () => 0, rMax: u => Math.max(0, Math.min(EAVE_OUT, u - WR.x0, WR.x1 - u)), wall: [[V3(WING.x0, 0, WING.z0 - 0.02), V3(WING.x1, 0, WING.z0 - 0.02), WR.top]], out: V3(0, 0, -1) }
    ]
    for (const [si, s] of sides.entries()) {
      const sv = (p: Vector3, rr: number, below: number) => p.setY(s.seat(rr, p.x, p.z) - below)
      const span = s.u1 - s.u0
      // The sheathing's underside, board by board (each its own shade), from the eave or the valley to the wall or the hip.
      const nb = 5; const nu = Math.ceil(span / 0.6)
      for (let b = 0; b < nb; b++) {
        const tone = 0.82 + 0.18 * unit(seed + si, b, 3)
        for (let i = 0; i < nu; i++) {
          const ua = s.u0 + span * i / nu; const ub = s.u0 + span * (i + 1) / nu
          const la = s.rMin(ua); const fa = Math.max(la, s.rMax(ua)); const lb = s.rMin(ub); const fb = Math.max(lb, s.rMax(ub))
          if (fa - la < 1e-3 && fb - lb < 1e-3) { continue }
          const ra0 = lerp(la, fa, b / nb); const ra1 = lerp(la, fa, (b + 1) / nb); const rb0 = lerp(lb, fb, b / nb); const rb1 = lerp(lb, fb, (b + 1) / nb)
          const q = [sv(s.pt(ua, ra0), ra0, SOFFIT), sv(s.pt(ub, rb0), rb0, SOFFIT), sv(s.pt(ub, rb1), rb1, SOFFIT), sv(s.pt(ua, ra1), ra1, SOFFIT)] as const
          const n = q[1].clone().sub(q[0]).cross(q[3].clone().sub(q[0]))
          if (n.y < 0) { soffitM.quad(q[0], q[1], q[2], q[3], 1, [tone, tone, tone * 0.8, tone * 0.8]) } else { soffitM.quad(q[3], q[2], q[1], q[0], 1, [tone * 0.8, tone * 0.8, tone, tone]) }
        }
      }
      // Rafters, every 30 cm or so, set out by hand; those past the walls' corners stop at the hip rafter, those in a valley's corner at the valley.
      const pitch = 0.75
      for (let u = s.u0 + 0.35; u < s.u1 - 0.3; u += pitch) {
        const uu = u + varyN(seed + si, Math.round(u * 10), 0.02)
        const top = s.rMax(uu); const bot = Math.max(0.05, s.rMin(uu))
        if (top - bot < 0.25) { continue }
        const a = sv(s.pt(uu, top), top, SOFFIT + RAFTER / 2); const b = sv(s.pt(uu, bot), bot, SOFFIT + RAFTER / 2)
        beam(timberM, a, b, 0.1, RAFTER, 1, 0.75 + 0.15 * unit(seed + si, Math.round(u * 10), 5))
      }
      // The board along the rafters' ends, following the eave's lift, where the eave is this roof's.
      const nf = Math.ceil(span / 1.2)
      for (let i = 0; i < nf; i++) {
        const ua = s.u0 + span * i / nf; const ub = s.u0 + span * (i + 1) / nf
        if (s.rMin(ua) > 0.02 || s.rMin(ub) > 0.02) { continue }
        beam(timberM, sv(s.pt(ua, 0.02), 0.02, 0.1), sv(s.pt(ub, 0.02), 0.02, 0.1), 0.2, 0.07, 1, 0.8)
      }
      // Boards closing the gaps between rafters over the wall plate.
      for (const [wa, wb, wt] of s.wall) {
        const yTopA = s.seat(EAVE_OUT, wa.x, wa.z) - SOFFIT; const yTopB = s.seat(EAVE_OUT, wb.x, wb.z) - SOFFIT
        const qa = [wa.clone().setY(wt - 0.02), wb.clone().setY(wt - 0.02), wb.clone().setY(yTopB), wa.clone().setY(yTopA)] as const
        const nq = qa[1].clone().sub(qa[0]).cross(qa[3].clone().sub(qa[0]))
        if (nq.dot(s.out) > 0) { soffitM.quad(qa[0], qa[1], qa[2], qa[3], 1, [0.45, 0.45, 0.4, 0.4]) } else { soffitM.quad(qa[3], qa[2], qa[1], qa[0], 1, [0.4, 0.4, 0.45, 0.45]) }
      }
    }
    // Hip rafters, from each wall corner out past the eave's corner: the main roof's four and the wing's two.
    const hips: Array<[number, number, number, number, typeof seat]> = [
      ...CORNERS.map(([cx, cz]) => [cx < 0 ? WALLS.x0 : WALLS.x1, Math.sign(cz) * WALLS.z, cx, cz, seat] as [number, number, number, number, typeof seat]),
      [WING.x0, WING.z0, WR.x0, WR.ze, seatW], [WING.x1, WING.z0, WR.x1, WR.ze, seatW]
    ]
    for (const [wx, wz, cx, cz, st] of hips) {
      const a = V3(wx, st(EAVE_OUT, wx, wz) - SOFFIT - 0.14, wz)
      const ex = cx - Math.sign(cx - wx) * 0.036; const ez = cz - Math.sign(cz - wz) * 0.04
      const b = V3(ex, st(0, cx, cz) - SOFFIT - 0.14, ez)
      beam(timberM, a, b, 0.16, 0.24, 1, 0.7)
    }
    // The valley rafters (谷木), from the inside corners of the walls out to the valleys' feet.
    for (const [wx, cx] of [[WING.x0, WR.x0], [WING.x1, WR.x1]] as const) {
      const vx = valleyX(-WALLS.z)?.[cx < WR.ridgeX ? 0 : 1] ?? wx
      const a = V3(wx, mainE(vx, -WALLS.z) - SOFFIT - 0.16, -WALLS.z)
      const b = V3(cx + Math.sign(wx - cx) * 0.04, seat(0, cx, -W) - SOFFIT - 0.16, -W + 0.04)
      beam(timberM, a, b, 0.16, 0.22, 1, 0.65)
    }
    // The gutter: hung level a little under the lowest eave tile, all round the L, falling to the north-west and the wing's east corners.
    const gy = YE - 0.22
    const go = 0.16
    copperM.mark('toi')
    copperM.rgb = [1, 1, 1]
    const ring = [
      V3(X0 - go, gy + 0.03, -W - go), V3(WR.x0 - go, gy + 0.025, -W - go), V3(WR.x0 - go, gy, WR.ze - go), V3(WR.x1 + go, gy, WR.ze - go),
      V3(WR.x1 + go, gy + 0.02, -W - go), V3(X1 + go, gy + 0.015, -W - go), V3(X1 + go, gy, W + go), V3(X0 - go, gy + 0.02, W + go)
    ]
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i] as Vector3; const b = ring[(i + 1) % ring.length] as Vector3
      const d = b.clone().sub(a).normalize()
      copperM.rgb = patinaRGB(0.35, i, 0.7)
      copperM.gutter(a.clone().addScaledVector(d, -0.14), b.clone().addScaledVector(d, 0.14), 0.13)
      // Iron hooks every 90 cm, from the board at the rafters' ends round under the gutter.
      copperM.rgb = [0.16, 0.15, 0.14]
      const len = a.distanceTo(b)
      // The ring runs clockwise seen from above: out is to the left of the way it runs.
      const out = V3(d.z, 0, -d.x)
      for (let t = 0.6; t < len - 0.4; t += 2.25) {
        const p = a.clone().addScaledVector(d, t)
        const e = p.clone().addScaledVector(out, -go)
        const y0 = seat(0, e.x, e.z) - 0.12
        beam(copperM, V3(e.x, y0, e.z), V3(e.x, gy, e.z), 0.035, 0.012)
        beam(copperM, V3(e.x, gy - 0.135, e.z), p.clone().setY(gy - 0.135).addScaledVector(out, 0.14), 0.035, 0.012)
      }
    }
    // The drain: from the gutter at the north-west, back to the kitchen's wall and down it.
    copperM.mark('tatedoi')
    copperM.rgb = patinaRGB(0.3, 9, 0.7)
    const foot = heightAt(17.0, WALLS.z + 0.12)
    const pipe = [V3(X1 - 0.9, gy - 0.12, W + go), V3(X1 - 0.9, gy - 0.45, W + go - 0.1), V3(17.0, gy - 1.3, WALLS.z + 0.14), V3(17.0, gy - 1.6, WALLS.z + 0.14), V3(17.0, foot + 0.25, WALLS.z + 0.14), V3(17.0, foot + 0.12, WALLS.z + 0.32)]
    copperM.tube(pipe, 0.055, 7)
    copperM.rgb = [0.16, 0.15, 0.14]
    for (let y = foot + 0.8; y < gy - 1.7; y += 1.6) { copperM.box(at(17.0, y, WALLS.z + 0.08), 0.14, 0.04, 0.12, 1, 1, false) }
    stoneM.box(at(17.0, foot + 0.04, WALLS.z + 0.45), 0.4, 0.12, 0.5, 0.8, 0.7, false)
    // And from the wing's east corners: back toward the end wall, out round the lean-to's verge below, and down the wall.
    // (On the south, clear of the workroom's window; on the north, the corner, past the lean-tos' verges below, then back under their eaves.)
    for (const [x, s] of [[4.5, 31], [WR.x1 + go, 32]] as const) {
      copperM.mark('tatedoi')
      copperM.rgb = patinaRGB(0.4, s, 0.7)
      const zw = WING.z0 - 0.16; const zg = WR.ze - go
      const f = heightAt(x, zw)
      copperM.tube([V3(x, gy - 0.1, zg), V3(x, gy - 0.4, zg), V3(x, 3.2, zg), V3(x, 2.6, zw), V3(x, f + 0.25, zw), V3(x, f + 0.12, zw - 0.18)], 0.055, 7)
      copperM.rgb = [0.16, 0.15, 0.14]
      for (let y = f + 0.8; y < 2.5; y += 1.2) { copperM.box(at(x, y, zw + 0.08), 0.14, 0.04, 0.12, 1, 1, false) }
      stoneM.box(at(x, f + 0.04, zw - 0.32), 0.4, 0.12, 0.5, 0.8, 0.7, false)
    }
  }

  // ------------------------------------------------------------ copper pent roofs
  // Copper sheet on battens with standing seams, over the south veranda (the
  // eave's underside is the room's, room.ts) and round the hip to the west
  // veranda (engawa.ts); and round the other hip at the south-east, over the
  // glazed corridor behind the bonsai room and along the wing's engawa, with a
  // valley in the inside corner (layout.ts EAST_PENT). Under the main roof's
  // eave the rain hardly reaches it and it stays the brown of oxide; out
  // beyond the drip line it has gone green, and green streaks run down where
  // water runs.
  const H = HISASHI
  const hy = (run: number) => H.y0 + run * H.slope + 0.05
  const span = H.x1 - H.x0
  const EP = EAST_PENT
  {
    /** A panel: its eave line's points `run` up from the eave, and where along `u` it starts and ends up the slope (a hip, a valley, the wall). */
    type Panel = { pt: (u: number, run: number) => Vector3, u0: number, u1: number, runMin: (u: number) => number, runMax: (u: number) => number, wetLine: (p: Vector3) => number, out: Vector3, head: [number, number] }
    const panels: Panel[] = [
      // South: eave along x = x0, between the hips at the south-east and south-west corners.
      { pt: (u, run) => V3(H.x0 + run, hy(run), u), u0: EP.hip[0][1], u1: -H.x0, runMin: () => 0, runMax: u => Math.min(span, -H.x0 - u, u - EP.hip[0][1]), wetLine: p => smooth(0.05, -0.25, p.x - X0), out: V3(-1, 0, 0), head: [EP.hip[1][1], -H.x1] },
      // West: eave along z = -x0, from the corner to the north end.
      { pt: (u, run) => V3(u, hy(run), -H.x0 - run), u0: H.x0, u1: PENT.xw, runMin: () => 0, runMax: u => Math.min(span, u - H.x0), wetLine: p => smooth(-0.05, 0.25, p.z - W), out: V3(0, 0, 1), head: [-H.x1, PENT.xw] },
      // Over corridor A: eave along z = -8.08, from the south-east hip to the valley.
      { pt: (u, run) => V3(u, hy(run), EP.alongA.eave + run), u0: EP.alongA.x0, u1: EP.valley[1][0], runMin: u => Math.max(0, u - EP.alongA.x1), runMax: u => Math.min(span, u - EP.alongA.x0), wetLine: p => smooth(0.05, -0.25, p.z + W), out: V3(0, 0, -1), head: [EP.hip[1][0], EP.valley[1][0]] },
      // Along the wing's engawa: eave along x = 1.92, from its end under the workroom's lean-to to the valley.
      { pt: (u, run) => V3(EP.alongWing.eave + run, hy(run), u), u0: EP.alongWing.z0, u1: EP.valley[1][1], runMin: u => Math.max(0, u - EP.alongWing.z1), runMax: () => span, wetLine: p => smooth(0.05, -0.25, p.x - WR.x0), out: V3(-1, 0, 0), head: [EP.alongWing.z0, EP.valley[1][1]] }
    ]
    const c = new Color()
    copperM.mark('doban')
    for (const pn of panels) {
      const n = Math.ceil((pn.u1 - pn.u0) / 0.15); const rows = 6
      const nrm = pn.pt(0, 1).sub(pn.pt(0, 0)).cross(pn.pt(1, 0).sub(pn.pt(0, 0))).normalize()
      if (nrm.y < 0) { nrm.negate() }
      const idx: number[][] = []
      for (let i = 0; i <= n; i++) {
        const u = lerp(pn.u0, pn.u1, i / n)
        const r0 = Math.min(pn.runMin(u), span); const r1 = Math.max(r0, pn.runMax(u))
        const col: number[] = []
        for (let j = 0; j <= rows; j++) {
          const run = lerp(r0, r1, j / rows)
          const p = pn.pt(u, run)
          patina(c, p, u, run / span, pn.wetLine(p))
          copperM.rgb = [c.r, c.g, c.b]
          col.push(copperM.vert(p, nrm, u, run))
        }
        idx.push(col)
      }
      for (let i = 0; i < n; i++) {
        const a = idx[i] as number[]; const b = idx[i + 1] as number[]
        for (let j = 0; j < rows; j++) {
          copperM.upTri(a[j] as number, b[j] as number, a[j + 1] as number); copperM.upTri(a[j + 1] as number, b[j] as number, b[j + 1] as number)
        }
      }
      // Standing seams down the slope, a little paler on top where the rain beats.
      for (let u = pn.u0 + 0.45; u < pn.u1 - 0.1; u += 0.9) {
        const r0 = Math.max(0.02, pn.runMin(u) + 0.04); const r1 = pn.runMax(u)
        if (r1 - r0 < 0.15) { continue }
        const p = pn.pt(u, 0)
        patina(c, p, u, 0.3, pn.wetLine(p))
        copperM.rgb = [c.r * 1.2, c.g * 1.2, c.b * 1.2]
        beam(copperM, pn.pt(u, r0).add(V3(0, 0.03, 0)), pn.pt(u, r1).add(V3(0, 0.03, 0)), 0.03, 0.05, 0.4)
      }
      // The eave's edge rolled over a bead, and the drip folded down, as far as the valley.
      let ue = pn.u1
      while (ue > pn.u0 && pn.runMin(ue) > 0) { ue -= 0.02 }
      const e0 = pn.pt(pn.u0, 0); const e1 = pn.pt(ue, 0)
      const outv = pn.out
      patina(c, e0, 0, 0, 1); copperM.rgb = [c.r * 1.05, c.g * 1.05, c.b * 1.05]
      copperM.tube([e0.clone().addScaledVector(outv, 0.02).add(V3(0, -0.01, 0)), e1.clone().addScaledVector(outv, 0.02).add(V3(0, -0.01, 0))], 0.03, 6)
      copperM.rgb = [c.r * 0.8, c.g * 0.8, c.b * 0.8]
      beam(copperM, e0.clone().addScaledVector(outv, 0.03).add(V3(0, -0.07, 0)), e1.clone().addScaledVector(outv, 0.03).add(V3(0, -0.07, 0)), 0.012, 0.08)
      // The flashing turned up against the wall at its head.
      const h0 = pn.pt(pn.head[0], span); const h1 = pn.pt(pn.head[1], span)
      copperM.rgb = [0.42, 0.3, 0.2]
      beam(copperM, h0.clone().add(V3(0, 0.1, 0)).addScaledVector(outv, 0.03), h1.clone().add(V3(0, 0.1, 0)).addScaledVector(outv, 0.03), 0.015, 0.2)
    }
    // The hips' rolls, corner to corner, south-west and south-east.
    patina(c, V3(H.x0, 0, -H.x0), 0, 0.2, 1); copperM.rgb = [c.r, c.g, c.b]
    copperM.tube([V3(H.x1, hy(span) + 0.04, -H.x1), V3(H.x0 - 0.02, hy(0) + 0.03, -H.x0 + 0.02)], 0.045, 6)
    patina(c, V3(H.x0, 0, H.x0), 0, 0.2, 1); copperM.rgb = [c.r, c.g, c.b]
    copperM.tube([V3(EP.hip[1][0], hy(span) + 0.04, EP.hip[1][1]), V3(EP.hip[0][0] - 0.02, hy(0) + 0.03, EP.hip[0][1] - 0.02)], 0.045, 6)
    // The valley in the inside corner: a channel of copper a shade greener where the water gathers.
    copperM.mark('tanidoi')
    patina(c, V3(2, 0, -7), 3, 0.1, 0.9); copperM.rgb = [c.r * 0.9, c.g * 0.95, c.b * 0.95]
    {
      const [[ax, az], [bx, bz]] = EP.valley
      const va = V3(ax, hy(0) - 0.012, az); const vb = V3(bx, hy(span) - 0.012, bz)
      const across = V3(1, 0, -1).normalize().multiplyScalar(0.16)
      const i0 = copperM.vert(va.clone().add(across).setY(va.y + 0.028), V3(0, 1, 0), 0, 0); const i1 = copperM.vert(va, V3(0, 1, 0), 0.5, 0); const i2 = copperM.vert(va.clone().sub(across).setY(va.y + 0.028), V3(0, 1, 0), 1, 0)
      const j0 = copperM.vert(vb.clone().add(across).setY(vb.y + 0.028), V3(0, 1, 0), 0, 1); const j1 = copperM.vert(vb, V3(0, 1, 0), 0.5, 1); const j2 = copperM.vert(vb.clone().sub(across).setY(vb.y + 0.028), V3(0, 1, 0), 1, 1)
      copperM.upTri(i0, i1, j0); copperM.upTri(i1, j1, j0); copperM.upTri(i1, i2, j1); copperM.upTri(i2, j2, j1)
    }
    copperM.mark('doban')
    // The verges at the free ends: the west pent's north end, the wing's at the workroom.
    copperM.rgb = [0.4, 0.3, 0.2]
    beam(copperM, V3(PENT.xw + 0.02, hy(0), -H.x0), V3(PENT.xw + 0.02, hy(span), -H.x1), 0.02, 0.1)
    beam(copperM, V3(EP.alongWing.eave, hy(0), EP.alongWing.z0 - 0.02), V3(EP.alongWing.head, hy(span), EP.alongWing.z0 - 0.02), 0.02, 0.1)
    // The gutter round the pents: from the engawa's end, round the inside corner and the south-east hip, along the south and
    // the west to the rain chain; at the engawa's end a downpipe; the chain into a stone basin.
    const gy = hy(0) - 0.24; const go = 0.12
    const gRun = [
      V3(EP.alongWing.eave - go, gy, EP.alongWing.z0 + 0.12), V3(EP.alongWing.eave - go, gy + 0.01, EP.alongA.eave - go), V3(H.x0 - go, gy + 0.03, EP.alongA.eave - go),
      V3(H.x0 - go, gy + 0.03, -H.x0 + go), V3(PENT.xw + 0.1, gy + 0.02, -H.x0 + go)
    ]
    copperM.mark('toi')
    copperM.rgb = patinaRGB(0.6, 21, 0.75)
    for (let i = 0; i < gRun.length - 1; i++) {
      const a = gRun[i] as Vector3; const b = gRun[i + 1] as Vector3
      const d = b.clone().sub(a).normalize()
      copperM.gutter(i > 0 ? a.clone().addScaledVector(d, -0.13) : a, i < gRun.length - 2 ? b.clone().addScaledVector(d, 0.13) : b, 0.11)
    }
    copperM.rgb = [0.16, 0.15, 0.14]
    for (let z = EP.alongA.eave + 0.6; z < 7.5; z += 2.25) { beam(copperM, V3(H.x0 - 0.02, hy(0) - 0.08, z), V3(H.x0 - go - 0.12, gy - 0.12, z), 0.03, 0.012) }
    for (let x = -7.4; x < PENT.xw; x += 2.25) { beam(copperM, V3(x, hy(0) - 0.08, -H.x0 + 0.02), V3(x, gy - 0.12, -H.x0 + go + 0.12), 0.03, 0.012) }
    for (let x = -7.4; x < EP.alongWing.eave; x += 2.25) { beam(copperM, V3(x, hy(0) - 0.08, EP.alongA.eave - 0.02), V3(x, gy - 0.12, EP.alongA.eave - go - 0.12), 0.03, 0.012) }
    for (let z = EP.alongWing.z0 + 0.6; z < EP.alongA.eave; z += 2.25) { beam(copperM, V3(EP.alongWing.eave - 0.02, hy(0) - 0.08, z), V3(EP.alongWing.eave - go - 0.12, gy - 0.12, z), 0.03, 0.012) }
    copperM.mark('tatedoi')
    copperM.rgb = patinaRGB(0.5, 25, 0.7)
    {
      const px = EP.alongWing.eave - go; const pz = EP.alongWing.z0 + 0.25
      const f = heightAt(px, pz)
      copperM.tube([V3(px, gy - 0.05, pz), V3(px, gy - 0.4, pz), V3(px, f + 0.25, pz), V3(px - 0.18, f + 0.1, pz)], 0.05, 7)
      copperM.rgb = [0.16, 0.15, 0.14]
      stoneM.box(at(px - 0.3, f + 0.04, pz), 0.5, 0.12, 0.4, 0.8, 0.7, false)
    }
    const cz = -H.x0 + go; const cx = PENT.chain
    const ground = GARDEN_BOUNDS.y
    const basinTop = ground + 0.32
    copperM.mark('kusaritoi'); stoneM.mark('kusaritoi')
    copperM.rgb = patinaRGB(0.5, 23, 0.7)
    let k = 0
    const link = new LatheGeometry([0, 1, 2, 3, 4, 5, 6].map(i => new Vector2(0.045 + 0.009 * Math.cos(i / 6 * Math.PI * 2), 0.009 * Math.sin(i / 6 * Math.PI * 2))), 8)
    link.rotateX(Math.PI / 2); link.scale(1, 1.6, 1)
    for (let y = gy - 0.12; y > basinTop + 0.05; y -= 0.11, k++) {
      // Rings of drawn copper, each turned a quarter from the last and each its own shade.
      copperM.add(link, at(cx, y, cz, k % 2 ? Math.PI / 2 : 0), 0.85 + 0.3 * unit(seed, k, 4))
    }
    link.dispose()
    // The stone basin it hangs into, water in it.
    const basin = new LatheGeometry([[0, 0.12], [0.24, 0.13], [0.3, 0.2], [0.33, 0.32], [0.42, 0.33], [0.45, 0.22], [0.42, 0.04], [0.3, -0.04], [0, -0.05]].map(([x, y]) => new Vector2(x, y)), 14)
    stoneM.add(basin, at(cx, ground, cz), 0.8); basin.dispose()
    const water = new CircleGeometry(0.31, 14); water.rotateX(-Math.PI / 2)
    stoneM.add(water, at(cx, basinTop - 0.04, cz), 0.18); water.dispose()
    stoneM.mark('')
  }

  // ------------------------------------------------------------ the tiled pent over the entrance
  // Over the lattice door, a shallow tiled pent (庇) on arms (腕木) through the
  // wall posts, each arm with its knee brace, an outer purlin on the arms'
  // ends, rafters, a board along their ends, and copper flashing where it
  // meets the wall. Its run along the east wall went when the wing was built:
  // it now ends in a verge at the corner, under the corridor lean-to's.
  {
    const cosN = 1 / Math.hypot(1, NE.s)
    const ye = NE.top - NE.p * NE.s
    const ex = WALLS.x1 + NE.p
    const zs = MAIN_ROOF.nePent.keep.z0
    laySlope(field, {
      at: (u, v, out) => { const rr = v * cosN; return out.set(ex - rr, ye + rr * NE.s, u) },
      range: () => [zs, NE.zn], vTop: NE.p / cosN, u0: NE.zn - TILE.pitch * 9, verge: [true, true],
      seed: seed + 151, mossReach: 0.8, damp: 0.3, shadow
    })
    // Flashing against the wall over the top course.
    copperM.mark('doban')
    copperM.rgb = [0.4, 0.29, 0.19]
    beam(copperM, V3(WALLS.x1 + 0.04, NE.top + 0.18, zs - 0.05), V3(WALLS.x1 + 0.04, NE.top + 0.18, NE.zn + 0.05), 0.03, 0.3)
    // The frame: under the seat, the sheathing and rafters; the purlin 25 cm in from the eave.
    const under = (rr: number) => ye + rr * NE.s - SOFFIT
    const purl = 0.3
    const purlY = under(purl) - RAFTER
    // Arms through the wall's posts.
    for (const z of [-4.6, 0.25]) {
      const p = V3(WALLS.x1, 0, z); const o = V3(1, 0, 0)
      const a = p.clone().addScaledVector(o, -0.05).setY(purlY - 0.17); const b = p.clone().addScaledVector(o, NE.p - purl + 0.12).setY(purlY - 0.17)
      beam(timberM, a, b, 0.12, 0.16, 1, 0.85)
      // The knee brace, from the post below to the arm's middle.
      beam(timberM, p.clone().addScaledVector(o, 0.04).setY(purlY - 1.05), p.clone().addScaledVector(o, 0.75).setY(purlY - 0.27), 0.09, 0.1, 1, 0.8)
    }
    beam(timberM, V3(ex - purl, purlY - 0.07, zs + 0.05), V3(ex - purl, purlY - 0.07, NE.zn - 0.1), 0.14, 0.14, 1, 0.85)
    // Rafters and the sheathing's underside.
    for (let z = NE.zn - 0.2; z > zs + 0.15; z -= 0.75) { beam(timberM, V3(ex - NE.p, under(NE.p) - RAFTER / 2, z), V3(ex - 0.04, under(0.04) - RAFTER / 2, z), 0.08, 0.1, 1, 0.75) }
    const nN = Math.ceil((NE.zn - zs) / 0.8)
    for (let i = 0; i < nN; i++) {
      const za = lerp(zs, NE.zn, i / nN); const zb = lerp(zs, NE.zn, (i + 1) / nN)
      soffitM.quad(V3(ex, under(0), za), V3(ex - NE.p, under(NE.p), za), V3(ex - NE.p, under(NE.p), zb), V3(ex, under(0), zb), 1, [0.7, 0.5, 0.5, 0.7])
    }
    beam(timberM, V3(ex + 0.02, under(0) + 0.02, zs), V3(ex + 0.02, under(0) + 0.02, NE.zn), 0.05, 0.12, 1, 0.8)
    // The bargeboard at the new verge.
    beam(timberM, V3(ex + 0.05, under(0) - 0.05, zs - 0.04), V3(WALLS.x1, under(NE.p) - 0.05, zs - 0.04), 0.06, 0.24, 1, 0.8)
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
  // East: from the bonsai room's corner to the wing, behind the glazed corridor now, over a stone footing; the rest
  // of the old east wall is inside the wing. Over the landing, a frieze above the corridor's lean-to closes the roof's end.
  wall(WING.x0, -5.06, -5.06, -5.06, FLOOR, 1.7, TOP, [0, 3.69, 6.19, 10])
  stoneM.box(at((WING.x0 - 5.15) / 2, (SHELF + FLOOR) / 2, -5.1), WING.x0 + 5.15, FLOOR - SHELF + 0.05, 0.16, 0.8, 0.75, false)
  wall(WALLS.x1, -5.06, WING.x1, -5.06, 4.5, 4.5, TOP, [0])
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
  // and its tiled coping (roofs.ts), round the north approach and the east yard.
  let copeY = SHELF + 2.52 + 0.13
  const plotWall = (ax: number, az: number, bx: number, bz: number) => {
    const a = V3(ax, 0, az); const b = V3(bx, 0, bz)
    const len = a.distanceTo(b); const dir = b.clone().sub(a).normalize()
    const out = V3(-dir.z, 0, dir.x)
    let y0 = Infinity
    for (let t = 0; t <= len; t += 1) { const p = a.clone().addScaledVector(dir, t); y0 = Math.min(y0, heightAt(p.x + out.x * 0.5, p.z + out.z * 0.5), heightAt(p.x - out.x * 0.5, p.z - out.z * 0.5)) }
    const yb = Math.max(y0, SHELF)
    const yTop = yb + 2.52
    copeY = Math.max(copeY, yTop + 0.13)
    // Footing, sunk into whatever the ground does.
    beam(stoneM, a.clone().setY(y0 - 0.6), b.clone().setY(y0 - 0.6), 0.66, yb + 0.55 - (y0 - 0.6) + 0.6, 1.2, 0.75)
    for (const s of [1, -1]) {
      const o = out.clone().multiplyScalar(s * 0.25)
      const p0 = a.clone().add(o); const p1 = b.clone().add(o)
      const q0 = s > 0 ? p0 : p1; const q1 = s > 0 ? p1 : p0
      plasterM.quad(q0.clone().setY(yb + 0.5), q1.clone().setY(yb + 0.5), q1.clone().setY(yTop), q0.clone().setY(yTop), 1.6, [0.9, 0.9, 0.7, 0.7])
    }
    beam(timberM, a.clone().setY(yTop + 0.06), b.clone().setY(yTop + 0.06), 0.68, 0.14, 1, 0.6)
    for (let t = 1.7; t < len - 0.5; t += 3.4) { beam(timberM, a.clone().addScaledVector(dir, t).addScaledVector(out, 0.27).setY(yb + 0.5), a.clone().addScaledVector(dir, t).addScaledVector(out, 0.27).setY(yTop), 0.1, 0.06, 1, 0.8) }
  }
  const WX1 = PLOT.x1; const WZ0 = -9.45
  /** Where the north approach's wall meets the west garden's, and the gate's posts. */
  const NZ = 4.6
  const POST = { half: 0.225, z: 1.825 }
  const postFace = POST.z + POST.half
  // The west garden's walls are the garden's own (garden.ts); these close the north approach and run along the east.
  plotWall(WX1, NZ, WX1, GATE.z + 2.0)
  plotWall(WX1, NZ, WEST_WALL.x1, NZ)
  // The east run along z = -9.45 went when the wing was built; the north run carries on past the house to the drive-in,
  // where it ends at a post (layout.ts PLOT_WALL).
  const END = PLOT_WALL.extend.from
  const endPost = { half: 0.24, z: END - 0.02 }
  plotWall(WX1, GATE.z - 2.0, WX1, endPost.z + endPost.half)
  void WZ0
  // Their coping: from the gate's posts round the corners and on to the end post; at x = 19.26 under the west garden's.
  layCoping(field, { pts: [[WX1, GATE.z - postFace], [WX1, endPost.z + endPost.half]], y: copeY, half: 0.25, ends: ['stop', 'stop'], seed: seed + 200 }, shadow)
  {
    // The end post: a squared timber on a stone, a little taller than the coping, capped against the rain.
    const pg = post(copeY + 0.75 - SHELF, endPost.half * 2, endPost.half * 2, seed + 240, { lod: 'mid', wear: 0.5 })
    timberM.mark('hashira')
    timberM.add(pg, at(WX1, SHELF - 0.02, endPost.z), 0.9); pg.dispose()
    timberM.box(at(WX1, copeY + 0.78, endPost.z), endPost.half * 2 + 0.12, 0.07, endPost.half * 2 + 0.12, 1, 0.7, false)
    timberM.mark('')
    stoneM.box(at(WX1, SHELF + 0.02, endPost.z, 0.15), 0.8, 0.2, 0.75, 0.6, 0.8, false)
  }
  layCoping(field, { pts: [[WX1, GATE.z + postFace], [WX1, NZ], [WEST_WALL.x1 + 0.26, NZ]], y: copeY, half: 0.25, ends: ['stop', 'stop'], seed: seed + 220 }, shadow)

  // ------------------------------------------------------------ the gate
  // A gate on arms (腕木門), as a modest country house has: two posts on
  // stones, a tie through them at the leaves' height, arms through their
  // heads carrying purlins front and back, a lintel beam (冠木) over the
  // arms, a ridge purlin on struts, rafters, and a small gabled roof of tile.
  {
    const gx = WX1; const gz = GATE.z; const gy = SHELF
    const G = { arm: 5.25, armH: 0.25, kab: 5.55, kabH: 0.42, purl: 1.35, out: 2.15, verge: 3.0, s: 0.55 }
    for (const dz of [-POST.z, POST.z]) {
      const pg = post(G.arm + G.armH + 0.15, POST.half * 2, POST.half * 2, seed + 300 + dz, { lod: 'mid', wear: 0.4 })
      timberM.add(pg, at(gx, gy - 0.02, gz + dz), 0.95); pg.dispose()
      stoneM.box(at(gx, gy + 0.02, gz + dz, 0.2), 0.75, 0.2, 0.7, 0.6, 0.8, false)
      // The arm through the post's head.
      beam(timberM, V3(gx - 1.55, gy + G.arm + G.armH / 2, gz + dz), V3(gx + 1.55, gy + G.arm + G.armH / 2, gz + dz), 0.2, G.armH, 1, 0.9)
    }
    // The tie at the top of the leaves, and the lintel over the arms, both through the posts.
    beam(timberM, V3(gx, gy + 3.25, gz - postFace - 0.12), V3(gx, gy + 3.25, gz + postFace + 0.12), 0.13, 0.22, 1, 0.85)
    beam(timberM, V3(gx, gy + G.kab + G.kabH / 2, gz - postFace - 0.45), V3(gx, gy + G.kab + G.kabH / 2, gz + postFace + 0.45), 0.34, G.kabH, 1, 0.85)
    // Purlins on the arms' ends; the rafters on them rise to the ridge purlin.
    const purlTop = gy + G.arm + G.armH + 0.18
    const rafterTop = purlTop + RAFTER - 0.03
    const seatG = (x: number) => rafterTop + SOFFIT + (G.purl - Math.abs(x - gx)) * G.s
    for (const s of [1, -1]) { beam(timberM, V3(gx + s * G.purl, purlTop - 0.09, gz - G.verge + 0.1), V3(gx + s * G.purl, purlTop - 0.09, gz + G.verge - 0.1), 0.17, 0.18, 1, 0.85) }
    const ridgePurl = seatG(gx) - SOFFIT - RAFTER
    beam(timberM, V3(gx, ridgePurl - 0.1, gz - G.verge + 0.05), V3(gx, ridgePurl - 0.1, gz + G.verge - 0.05), 0.18, 0.2, 1, 0.8)
    for (const dz of [-POST.z, POST.z]) { beam(timberM, V3(gx, gy + G.kab + G.kabH, gz + dz), V3(gx, ridgePurl - 0.2, gz + dz), 0.16, 0.16, 1, 0.85) }
    for (let z = gz - G.verge + 0.15; z < gz + G.verge - 0.1; z += 0.55) {
      for (const s of [1, -1]) {
        beam(timberM, V3(gx, seatG(gx) - SOFFIT - RAFTER / 2, z), V3(gx + s * (G.out - 0.05), seatG(gx + s * (G.out - 0.05)) - SOFFIT - RAFTER / 2, z), 0.08, RAFTER, 1, 0.75)
      }
    }
    // The sheathing's underside, the boards at the rafters' ends, the bargeboards, the hanging fish.
    for (const s of [1, -1]) {
      const a = V3(gx, seatG(gx) - SOFFIT, gz - G.verge); const b = V3(gx, seatG(gx) - SOFFIT, gz + G.verge)
      const c = V3(gx + s * G.out, seatG(gx + s * G.out) - SOFFIT, gz + G.verge); const d = V3(gx + s * G.out, seatG(gx + s * G.out) - SOFFIT, gz - G.verge)
      if (s > 0) { soffitM.quad(a, d, c, b, 1, [0.55, 0.8, 0.8, 0.55]) } else { soffitM.quad(a, b, c, d, 1, [0.55, 0.55, 0.8, 0.8]) }
      beam(timberM, V3(gx + s * (G.out - 0.02), seatG(gx + s * G.out) - 0.1, gz - G.verge), V3(gx + s * (G.out - 0.02), seatG(gx + s * G.out) - 0.1, gz + G.verge), 0.16, 0.07, 1, 0.8)
      for (const e of [-1, 1]) {
        beam(timberM, V3(gx, seatG(gx) - 0.22, gz + e * (G.verge + 0.02)), V3(gx + s * (G.out + 0.05), seatG(gx + s * (G.out + 0.05)) - 0.22, gz + e * (G.verge + 0.02)), 0.07, 0.32, 1, 0.85)
      }
    }
    for (const e of [-1, 1]) { timberM.box(at(gx, seatG(gx) - 0.6, gz + e * (G.verge + 0.05)), 0.32, 0.38, 0.06, 1, 0.8, false) }
    // The roof: two slopes, verge to verge, sleeves at both ends.
    const cosG = 1 / Math.hypot(1, G.s)
    for (const s of [1, -1]) {
      laySlope(field, {
        at: (u, v, out) => { const rr = v * cosG; const x = gx + s * (G.out - rr); return out.set(x, seatG(x), u) },
        range: () => [gz - G.verge, gz + G.verge], vTop: G.out / cosG, u0: gz - G.verge, pitch: (2 * G.verge) / Math.round(2 * G.verge / TILE.pitch),
        verge: [true, true], seed: seed + 310 + s, mossReach: 0.6, damp: s < 0 ? 0.2 : 0, shadow
      })
    }
    const gt = layRidge(field, { path: (t, out) => out.set(gx, seatG(gx) + 0.03, lerp(gz - G.verge - 0.05, gz + G.verge + 0.05, t)), layers: 3, cap: 0.15, seed: seed + 320, drop: G.s, scale: 0.9, shadow })
    for (const e of [-1, 1]) { oni(V3(gx, seatG(gx) - 0.02, gz + e * (G.verge + 0.1)), V3(0, 0, e), gt + 0.25, 330 + e) }
  }

  // ------------------------------------------------------------ the wing, its lean-tos, the glazed veranda's line
  buildWing({ seed, plaster: plasterM, board: boardM, timber: timberM, stone: stoneM, soffit: soffitM, tin: tinM, at, beam, wall })

  // ------------------------------------------------------------ materials
  const plaster = plasterSurface('#ebe7dc', '#d9d2c2', seed + 1)
  const dark = woodSurface('#3b2d22', '#5c4636', seed + 2, 14)
  const timber = woodSurface('#3c2a1c', '#6a4a30', seed + 3, 30)
  for (const s of [plaster, dark, timber]) { keep(s.map); keep(s.normalMap) }
  const copper = keep(new MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, metalness: 0.15, vertexColors: true, envMapIntensity: 0.6 }))
  weathered(copper, { snow: 1, wet: 1 })
  const oniMat = keep(new MeshStandardMaterial({ color: '#5e6368', roughness: 0.5, metalness: 0.22, vertexColors: true, envMapIntensity: 0.8 }))
  applyWeather(oniMat, { ...TILE_LOOK })
  weathered(oniMat, { snow: 1, wet: 1 })
  const mats: Record<string, Material> = {
    plaster: keep(new MeshLambertMaterial({ map: plaster.map, color: '#f4f1ea', vertexColors: true })),
    board: keep(new MeshLambertMaterial({ map: dark.map, color: '#a89c90', vertexColors: true })),
    timber: keep(new MeshLambertMaterial({ map: timber.map, vertexColors: true })),
    stone: keep(new MeshLambertMaterial({ color: '#8e8b82', vertexColors: true })),
    soffit: keep(new MeshLambertMaterial({ map: timber.map, color: '#9a8270', vertexColors: true }))
  }
  // The land's light on everything: cloud shadows and the low sun's rim.
  for (const m of Object.values(mats)) {
    const before = m.onBeforeCompile.bind(m)
    m.onBeforeCompile = (shader, renderer) => { before(shader, renderer); shade.apply(shader) }
  }
  // Painted sheet on the lean-tos: a dull paint over steel, a little sheen where it is wet.
  const tin = keep(new MeshStandardMaterial({ color: '#ffffff', roughness: 0.72, metalness: 0.1, vertexColors: true, envMapIntensity: 0.5 }))
  weathered(tin, { snow: 1, wet: 1 })
  hook(copper, land, 'land'); hook(oniMat, land, 'land'); hook(tin, land, 'land')
  const add = (m: Mesher, mat: Material, info: string) => {
    const mesh = new Mesh(keep(m.build()), mat)
    mesh.userData.info = info
    g.add(mesh)
    return mesh
  }
  add(plasterM, mats.plaster as Material, 'plaster')
  add(boardM, mats.board as Material, 'shitamiita')
  add(timberM, mats.timber as Material, 'hisashi')
  add(stoneM, mats.stone as Material, 'soseki')
  add(copperM, copper, 'doban')
  add(soffitM, mats.soffit as Material, 'hisashi')
  add(oniM, oniMat, 'onigawara')
  add(tinM, tin, 'geya')
  for (const o of onis) { o.dispose() }
  g.add(field.build(V3(6, 20, -30)))
  const shell = shadow.build()
  shell.userData.ownShadow = true
  keep(shell.geometry); keep(shell.material as Material)
  g.add(shell)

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
  const vent = V3(VENT.x, vy + 0.3, 0.6)
  void ridgeTop

  g.traverse((o) => { o.castShadow = false; o.receiveShadow = false })

  return {
    group: g,
    setSun (v: number) { smokeU.uColor.value.set('#dcdcd6').multiplyScalar(lerp(0.25, 1, v)) },
    setSeason () {},
    setView () {},
    update (time: number, _dt: number, camera?: Camera) {
      if (camera) {
        roofEye.at.setFromMatrixPosition(camera.matrixWorld); roofEye.seen = true
        const e = roofEye.at
        const inside = e.y < TOP && ((e.x > WALLS.x0 && e.x < WALLS.x1 && e.z > -WALLS.z && e.z < WALLS.z) || inFootprint(e.x, e.z))
        field.update(e, inside ? 2.5 : 1)
      }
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
    dispose () { field.dispose(); for (const d of disposables) { d.dispose() } }
  }
}

// ---------------------------------------------------------------- copper

const BRONZE = new Color('#8a6448'); const GREEN = new Color('#577a6c'); const PALE = new Color('#7d978b')
/**
 * Old copper at a point: the brown of oxide where rain seldom reaches, the
 * green of patina where it does (`wet`), streaks of green running down the
 * slope where water runs most, a paler bloom at the eave's lip, darker
 * toward the wall where dirt settles. `run` is 0 at the eave, 1 at the wall.
 */
function patina (out: Color, p: Vector3, u: number, run: number, wet: number) {
  const streak = Math.max(0, noise1(u * 3.3, 17) * 0.7 + noise1(u * 11.0, 18) * 0.3)
  const g = Math.min(1, Math.max(0, 0.15 + 0.75 * wet + streak * 0.55 * (1 - 0.6 * run) + 0.1 * noise1(p.x * 0.9 + p.z * 0.7, 19)))
  out.copy(BRONZE).lerp(GREEN, g)
  out.lerp(PALE, Math.max(0, 0.35 - run) * g * 0.8)
  out.multiplyScalar(1 - 0.25 * Math.max(0, run - 0.75) * 4)
  return out
}
function patinaRGB (wet: number, s: number, k = 1): [number, number, number] {
  const c = patina(new Color(), new Vector3(s, 0, s), s * 1.7, 0.3, wet)
  return [c.r * k, c.g * k, c.b * k]
}
