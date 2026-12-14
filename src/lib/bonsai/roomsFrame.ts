// The frame of the other rooms (the living room, the kitchen, the entrance),
// built as the bonsai room's is (room.ts) and of the same stuff, so that a
// doorway between them shows no seam: posts of hinoki gone honey-grey, sills
// and lintels with a groove for each track, a head rail tapering to its top
// and mitred at the corners, earth plaster a centimetre behind the timber,
// a rail round the ceiling and a ceiling of thin cedar boards on battens.
// Everything here is gathered into one geometry per material per room, each
// piece keeping its own tone (`surfVar`) and its vertex colour for what use
// and smoke have done to it.
//
// Also: contact shade gathered into one mesh a shape (its strength in the
// vertex alpha), and the room's own materials taken from the shelf with the
// same options the bonsai room uses, so they are the same materials.

import { BufferGeometry, Float32BufferAttribute, Matrix4, Mesh, PlaneGeometry, Vector3, type Material, type Object3D } from 'three'
import { Fabric, panel, linedPanel, rail, tatami, type Shade, type PieceOpts } from './roomFabric'
import { merge, at } from './roomParts'
import { surface, type SurfaceMaterial } from './surfaces'
import { post as woodPost, type EasedOpts } from './variationShapes'
import { vary } from './variation'
import { FLOOR, type HouseKit } from './room'

type RGB = [number, number, number]
/** Members of the frame, by kind (as room.ts): posts the lightest, rails and lintels darker with age. */
export const MEMBER = { post: [1.0, 0.98, 0.95] as RGB, rail: [0.84, 0.81, 0.78] as RGB, sill: [0.92, 0.89, 0.85] as RGB }
/** The lintel's height over its groove, the groove's depth, the head rail's height and depth (room.ts). */
export const KH = 0.12
export const GROOVE = 0.035
export const NH = 0.22
export const ND = 0.085

const coloured = <T extends { vertexColors: boolean }>(m: T): T => { m.vertexColors = true; return m }

/** The house's stuff, from the shelf: the same calls as room.ts make, so the same materials. */
export function houseStuff (kit: HouseKit) {
  const s = kit.seed
  return {
    timber: kit.bars as SurfaceMaterial,
    sugi: coloured(surface('cypressNew', { seed: s + 27, age: 0.3, variation: 'attribute', tint: '#f6ecdc', grey: 0.4, matte: 0.85, bump: 0.35 })),
    earth: coloured(surface('tsuchikabe', { seed: s + 23, age: 0.2, tint: '#f4ead8', bump: 0.3, grey: 0.38 })),
    ceiling: coloured(surface('cedarOld', { seed: s + 22, age: 0.1, boards: [0.82, 11], tint: '#d8c4ae', grey: 0.3, matte: 0.7, bump: 0.3 })),
    rush: kit.mat as SurfaceMaterial,
    cloth: kit.heri
  }
}

/** Posts darker and polished where hands go, greyer at the foot (room.ts). */
export const handled = (floor: number): Shade => (p, w) => {
  const hand = Math.max(0, w[2] - 0.25)
  const foot = 1 - 0.08 * Math.exp(-Math.max(0, p.y - floor) / 0.3)
  return (1 - 0.22 * hand) * foot
}

export interface FrameOpts {
  /** The floor the room's walls stand on. */
  floor?: number
  /** A tone over everything at a point (smoke, the dark of a corner): multiplied into each vertex colour. */
  tone?: (p: Vector3) => number | RGB
}

/**
 * One room's fixed fabric: timber, plaster, ceiling boards and mats, each a
 * `Fabric`, built into one mesh apiece by `build`.
 */
export class RoomFrame {
  wood: Fabric; plaster: Fabric; ceil: Fabric; mats: Fabric; heri: Fabric
  readonly floor: number
  private tone?: (p: Vector3) => number | RGB
  private n = 0

  constructor (readonly seed: number, o: FrameOpts = {}) {
    this.wood = new Fabric(seed + 1); this.plaster = new Fabric(seed + 2); this.ceil = new Fabric(seed + 3)
    this.mats = new Fabric(seed + 4); this.heri = new Fabric(seed + 5)
    this.floor = o.floor ?? FLOOR
    this.tone = o.tone
  }

  /** A shade with the room's tone laid over it. */
  shade (s?: Shade): Shade | undefined {
    const t = this.tone
    if (!t) { return s }
    return (p, w, n) => {
      const a = s ? s(p, w, n) : 1; const b = t(p)
      const A: RGB = typeof a === 'number' ? [a, a, a] : a; const B: RGB = typeof b === 'number' ? [b, b, b] : b
      return [A[0] * B[0], A[1] * B[1], A[2] * B[2]]
    }
  }

  /** A timber of w × h × d centred at (x, y, z), its grain along `grain` (0 x, 1 y, 2 z). */
  box (w: number, h: number, d: number, x: number, y: number, z: number, o: EasedOpts & PieceOpts & { ry?: number } = {}) {
    this.wood.box(w, h, d, x, y, z, { r: 0.006, ...o, shade: this.shade(o.shade) })
  }

  /** A post standing from y0, h tall, w by d, centred at (x, z). */
  post (x: number, z: number, y0: number, h: number, w = 0.26, d = w) {
    this.wood.put(woodPost(h, w, d, this.seed * 13 + this.n++, { r: 0.012, wear: 0.5 }), at(x, y0, z), { color: MEMBER.post, shade: this.shade(handled(this.floor)) })
  }

  /**
   * A sill (up 1, its top at y) or a lintel (up -1, its underside at y) along
   * a wall from a to b: `axis` is the way the wall runs ('x' or 'z'); e0 and
   * e1 its edges across the wall; a groove `gw` wide for each track.
   */
  grooved (axis: 'x' | 'z', a: number, b: number, tracks: number[], gw: number, e0: number, e1: number, y: number, up: 1 | -1) {
    const lo = Math.min(e0, e1); const hi = Math.max(e0, e1)
    const len = Math.abs(b - a); const mid = (a + b) / 2
    const color = up > 0 ? MEMBER.sill : MEMBER.rail
    const put = (c0: number, c1: number, y0: number, y1: number) => {
      const d = c1 - c0; const h = y1 - y0
      if (axis === 'z') { this.box(d, h, len, (c0 + c1) / 2, (y0 + y1) / 2, mid, { grain: 2, r: 0.004, color }) } else { this.box(len, h, d, mid, (y0 + y1) / 2, (c0 + c1) / 2, { grain: 0, r: 0.004, color }) }
    }
    if (up > 0) { put(lo, hi, y - 0.06, y - GROOVE + 0.005) } else { put(lo, hi, y + GROOVE, y + KH) }
    let c = lo
    for (const t of [...tracks].sort((p, q) => p - q)) {
      if (t - gw / 2 - c > 0.004) { put(c, t - gw / 2, up > 0 ? y - GROOVE + 0.005 : y, up > 0 ? y + 0.005 : y + GROOVE) }
      c = t + gw / 2
    }
    if (hi - c > 0.004) { put(c, hi, up > 0 ? y - GROOVE + 0.005 : y, up > 0 ? y + 0.005 : y + GROOVE) }
  }

  /** A false lintel (付鴨居) on a solid wall: the lintel's line carried on, KH tall, its underside at y, on the face at `line` facing `face`. */
  falseLintel (axis: 'x' | 'z', a: number, b: number, line: number, face: 1 | -1, y: number) {
    const len = Math.abs(b - a); const mid = (a + b) / 2; const c = line + face * 0.025
    if (axis === 'z') { this.box(0.05, KH, len, c, y + KH / 2, mid, { grain: 2, color: MEMBER.rail }) } else { this.box(len, KH, 0.05, mid, y + KH / 2, c, { grain: 0, color: MEMBER.rail }) }
  }

  /** The strip at the foot of a solid wall where the mats meet it (畳寄せ). */
  footStrip (axis: 'x' | 'z', a: number, b: number, line: number, face: 1 | -1, y = this.floor) {
    const len = Math.abs(b - a); const mid = (a + b) / 2; const c = line + face * 0.03
    if (axis === 'z') { this.box(0.06, 0.02, len, c, y - 0.008, mid, { grain: 2, r: 0.004, color: 0.85 }) } else { this.box(len, 0.02, 0.06, mid, y - 0.008, c, { grain: 0, r: 0.004, color: 0.85 }) }
  }

  /**
   * The head rail (長押) on the faces of the posts at `line`, facing `face`
   * (+1 toward +x or +z), from a to b; its foot at y; mitred where `mitre` says.
   */
  nageshi (axis: 'x' | 'z', a: number, b: number, line: number, face: 1 | -1, y: number, mitre: Array<-1 | 1> = [-1, 1]) {
    const len = Math.abs(b - a); const mid = (a + b) / 2
    const geo = rail(len, NH, ND, { taper: 0.6, mitre, r: 0.006 })
    // rail() lies along x with its back at z = -ND/2 and its front toward +z.
    const c = line + face * ND / 2
    let m: Matrix4
    if (axis === 'x') { m = at(mid, y + NH / 2, c, face > 0 ? 0 : Math.PI) } else { m = at(c, y + NH / 2, mid, face > 0 ? Math.PI / 2 : -Math.PI / 2) }
    // A mitre at the low end of a run turned round is at its other end: rail() mitres by its own x.
    this.wood.put(geo, m, { color: MEMBER.rail, shade: this.shade() })
  }

  /** The rail round the ceiling (回り縁), against the plaster at `line` facing `face`, from a to b, its top at y; mitred both ends. */
  ceilingRail (axis: 'x' | 'z', a: number, b: number, line: number, face: 1 | -1, y: number, h = 0.12, d = 0.1) {
    const len = Math.abs(b - a); const mid = (a + b) / 2; const c = line + face * d / 2
    const geo = rail(len, h, d, { r: 0.006 })
    const m = axis === 'x' ? at(mid, y - h / 2, c, face > 0 ? 0 : Math.PI) : at(c, y - h / 2, mid, face > 0 ? Math.PI / 2 : -Math.PI / 2)
    this.wood.put(geo, m, { color: 0.8, shade: this.shade() })
  }

  /**
   * Plaster on the wall at `line`, facing `face`, from a to b along it and y0
   * to y1: dust toward the floor, darker into its angles against the timber.
   */
  wall (axis: 'x' | 'z', line: number, face: 1 | -1, a: number, b: number, y0: number, y1: number, k = 1) {
    if (Math.abs(b - a) < 0.005 || y1 - y0 < 0.005) { return }
    const lo = Math.min(a, b); const hi = Math.max(a, b)
    const w = hi - lo; const h = y1 - y0
    const ry = axis === 'x' ? (face > 0 ? 0 : Math.PI) : (face > 0 ? Math.PI / 2 : -Math.PI / 2)
    const u0 = (lo + hi) / 2 * (axis === 'x' ? 1 : -1)
    const geo = panel(w, h, 0.36, u0, (y0 + y1) / 2)
    const m = axis === 'x' ? at((lo + hi) / 2, (y0 + y1) / 2, line, ry) : at(line, (y0 + y1) / 2, (lo + hi) / 2, ry)
    const floor = this.floor
    const sh: Shade = (p, _w, n) => {
      const along = Math.abs(n.x) > 0.5 ? p.z : p.x
      const edge = Math.min(along - lo, hi - along, p.y - y0, y1 - p.y)
      const corner = 1 - 0.16 * Math.exp(-Math.max(0, edge) / 0.06)
      const foot = 1 - 0.1 * Math.exp(-Math.max(0, p.y - floor) / 0.45)
      return [k * corner * foot, k * corner * foot * 0.995, k * corner * foot * 0.985]
    }
    this.plaster.put(geo, m, { shade: this.shade(sh) })
  }

  /**
   * A boarded ceiling (竿縁天井) over x0..x1, z0..z1 at height y: battens
   * every 45 cm running along x, boards across them along z, each board
   * dark into its angle against a batten.
   */
  ceiling (x0: number, x1: number, z0: number, z1: number, y: number, o: { battens?: boolean, color?: number } = {}) {
    const cx = (x0 + x1) / 2; const cz = (z0 + z1) / 2
    const W = x1 - x0; const D = z1 - z0
    const battens: number[] = []
    if (o.battens !== false) {
      for (let z = z0 + 0.55; z < z1 - 0.3; z += 1.1) { battens.push(z + vary(this.seed, battens.length, 0.01, 5)) }
      for (const z of battens) { this.box(W - 0.02, 0.06, 0.075, cx, y - 0.03, z, { grain: 0, color: 0.62 }) }
    }
    const ys = new Set<number>([-D / 2, D / 2])
    for (let v = -D / 2; v < D / 2; v += 0.55) { ys.add(Math.round(v * 1e4) / 1e4) }
    for (const b of battens) { for (const d of [-0.2, -0.09, -0.0375, 0.0375, 0.09, 0.2]) { ys.add(Math.round((b - cz + d) * 1e4) / 1e4) } }
    const xs: number[] = []
    for (let x = -W / 2; x <= W / 2 + 1e-6; x += 0.5) { xs.push(x) }
    if (xs[xs.length - 1] as number < W / 2 - 1e-6) { xs.push(W / 2) }
    const geo = linedPanel(xs, [...ys].filter(v => v >= -D / 2 && v <= D / 2).sort((a, b) => a - b), cx, cz)
    const base = o.color ?? 1
    this.ceil.put(geo, at(cx, y, cz, 0, Math.PI / 2), {
      shade: this.shade((p) => {
        let d = 9
        for (const b of battens) { d = Math.min(d, Math.abs(p.z - b)) }
        const k = base * (1 - 0.2 * Math.exp(-Math.max(0, d - 0.0375) / 0.06))
        return [k, k * 0.99, k * 0.97]
      })
    })
  }

  /** A tatami over x0..x1, z0..z1 (its long side the longer), top at the floor, each a hair apart and its own. */
  mat (x0: number, x1: number, z0: number, z1: number, shade?: Shade) {
    const alongX = x1 - x0 > z1 - z0
    const gap = 0.0015; const i = this.n++
    const len = (alongX ? x1 - x0 : z1 - z0) - gap * 2; const wid = (alongX ? z1 - z0 : x1 - x0) - gap * 2
    const t = tatami(len, wid, 0.075, 0.14)
    const m = at((x0 + x1) / 2, this.floor + vary(this.seed, i, 0.004, 3), (z0 + z1) / 2, alongX ? Math.PI / 2 : 0, 0, vary(this.seed, i, 0.0006, 4))
    this.mats.put(t.mat, m, { shade: this.shade(shade) })
    this.heri.put(t.heri, m)
  }

  /** Each non-empty fabric as a mesh in `parent`. */
  build (parent: Object3D, kit: HouseKit, mats: { wood: Material, plaster: Material, ceil: Material, mats?: Material, heri?: Material }, labels: { wood?: string, plaster?: string, ceil?: string, mats?: string } = {}) {
    const out: Mesh[] = []
    const put = (f: Fabric, mat: Material | undefined, info: string | undefined, cast = false) => {
      if (!f.size || !mat) { return }
      const m = new Mesh(kit.keep(f.build()), mat)
      m.receiveShadow = true; m.castShadow = cast
      if (info) { m.userData.info = info }
      parent.add(m); out.push(m)
    }
    put(this.wood, mats.wood, labels.wood ?? 'beams')
    put(this.plaster, mats.plaster, labels.plaster ?? 'plaster')
    put(this.ceil, mats.ceil, labels.ceil ?? 'beams', true)
    put(this.mats, mats.mats, labels.mats ?? 'tatami')
    put(this.heri, mats.heri, labels.mats ?? 'tatami')
    return out
  }
}

/**
 * Contact shade, gathered: one mesh a shape, each patch's strength in its
 * vertex alpha; the material is the house's, so it fades with the daylight.
 */
export class Shades {
  private list = { rect: [] as Array<{ geo: BufferGeometry, m: Matrix4, a: number }>, round: [] as Array<{ geo: BufferGeometry, m: Matrix4, a: number }> }
  /** A patch lying flat at (x, y, z), w by d, turned by ry. */
  flat (x: number, y: number, z: number, w: number, d: number, a = 0.6, shape: 'rect' | 'round' = 'rect', ry = 0) {
    const geo = new PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2)
    this.list[shape].push({ geo, m: at(x, y, z, ry).multiply(new Matrix4().makeScale(w, 1, d)), a })
  }

  /** A patch upright on a wall, facing ry (0 faces +z). */
  upright (x: number, y: number, z: number, w: number, h: number, a = 0.4, ry = 0) {
    this.list.rect.push({ geo: new PlaneGeometry(w, h), m: at(x, y, z, ry), a })
  }

  build (parent: Object3D, kit: HouseKit) {
    for (const shape of ['rect', 'round'] as const) {
      const l = this.list[shape]
      if (!l.length) { continue }
      const geo = merge(l.map(({ geo, m }) => ({ geo, m })))
      const n = geo.getAttribute('position').count
      const col = new Float32Array(n * 4)
      let o = 0
      for (const { a } of l) { for (let i = 0; i < 6; i++) { col.set([1, 1, 1, a], (o + i) * 4) } o += 6 }
      geo.setAttribute('color', new Float32BufferAttribute(col, 4))
      const mat = kit.shade(shape, 1)
      mat.vertexColors = true
      const mesh = new Mesh(kit.keep(geo), mat)
      mesh.raycast = () => {}
      mesh.renderOrder = 1
      mesh.receiveShadow = false
      parent.add(mesh)
      l.length = 0
    }
  }
}
