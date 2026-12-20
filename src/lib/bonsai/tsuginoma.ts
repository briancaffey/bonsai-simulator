// The second formal room (次の間), eight mats, before the altar room. It is
// used on occasions: the new year's visits, a wake, the bonsai society's
// meeting; most days it stands empty with its doors shut, and in winter the
// kotatsu is set up in it, because it takes the low sun all day.
//
// From life, a country house of the 1980s:
// - over the four fusuma into the altar room, a carved transom (欄間) of pine
//   and cranes, pierced through, the bare wood gone honey-grey, the next
//   room's light behind it (tsuginomaArt.ts);
// - the four fusuma under it painted as one ink landscape on cream paper, in
//   black lacquer frames, with bronze pulls lacquered black inside; the other
//   doors papered in karakami, printed in mica that shows only when light
//   rakes it;
// - snow-viewing shoji (雪見障子) onto the engawa: glass in the lower part and
//   a small paper sash in front of it that slides up, so the court is seen
//   from the mats; one sash left down;
// - the guest cushions stacked under a cloth by the hall door; one by the
//   glass, pressed where someone knelt to look out; the folded table leaning
//   on its edge against the wall, legs folded;
// - a square paper pendant at the middle of the ceiling, lit after dark;
// - over the corridor door, a certificate from a bonsai show in its frame;
// - in winter, the kotatsu under the lamp, its quilt over the frame and the
//   board on top, a basket of mandarins, its cord across the mats to the
//   socket by the corridor door, its switch lying where it was let go;
// - mats gone from green to straw, palest where the sun reaches from the
//   engawa, the way from the hall door to the altar room worn lighter.
// Names on the certificate and the painting are invented.

import {
  AdditiveBlending, BoxGeometry, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, Path, PlaneGeometry, Shape, ShapeGeometry, SphereGeometry, Vector2, Vector3,
  type Material, type Object3D
} from 'three'
import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import type { Season } from './species'
import { PLACES, type Rect } from './layout'
import { buildPlace, floorsOf, wallsOf, plansOwnedBy, specOf, stuffOf, doorBase, doorHead, CEIL_OF, type Built } from './wing'
import { FLOOR } from './room'
import { Shades } from './roomsFrame'
import { Fabric, eased, linedPanel, barLines } from './roomFabric'
import { merge, at, uvMap, tint, lathe, tube, type Part } from './roomParts'
import { glowTexture } from './hearth'
import { clothSurface, lanternPaperTexture } from './roomTextures'
import { furnitureWood } from './chanoma'
import { OUTSIDE } from './precip'
import { makeRng, rand, lerp, clamp, smooth, fbm3 } from './rng'
import { ranmaTextures, beyondTexture, sansuiTexture, karakamiTextures, shojoTexture, quiltTextures, RANMA, SANSUI_PLAIN } from './tsuginomaArt'
import { finish, type Steps } from './steps'

export const TSUGINOMA: Rect = (PLACES.find(p => p.id === 'tsuginoma') as { boxes: Rect[] }).boxes[0] as Rect
const CEIL = 5.2
CEIL_OF.set('tsuginoma', () => CEIL)

type RGB = [number, number, number]

// ---------------------------------------------------------------- where things are

/** The folded table, on its long edge against the hall wall, legs to the room: its ends, its width (now its height), its lean. */
const ZATAKU = { x0: 5.45, x1: 8.45, wide: 1.9, lean: 0.12, wall: -10.07 }
/** The guest cushions, five, under their cloth, by the hall door's jamb. */
const STACK = { x: 9.12, z: -10.86, n: 5, ry: 0.04 }
/** The one left by the glass, where someone knelt to look at the court. */
const PRESSED = { x: 6.05, z: -17.9, ry: Math.PI / 2 + 0.22 }
/** The kotatsu (winter), under the lamp: its frame's half-width, its height, its quilt's half-width. */
const KOTATSU = { x: 10, z: -15, half: 1.0, h: 0.92, quilt: 2.4 }
/** The lamp at the middle of the ceiling: the shade's half-width, its foot and its height. */
const LAMP = { x: 10, z: -15, half: 0.5, foot: 3.95, tall: 0.62 }
/** The socket low on the north wall, by the corridor door. */
const SOCKET = { x: 14.985, y: FLOOR + 0.36, z: -18.6 }
/** The transom in world units: its sill (behind the nageshi), the carving's foot and head, the top rail's top. */
const CARVE = { sill: 3.72, y0: 3.92, y1: 4.85, top: 4.95 }

export const TSUGINOMA_FLOORS: Floor[] = floorsOf('tsuginoma')
export const TSUGINOMA_WALLS: Wall[] = wallsOf('tsuginoma')
export const TSUGINOMA_DOORS: DoorPlan[] = plansOwnedBy('tsuginoma.ts')
/** The kotatsu's ground: out of the way but in winter, when `live` sets it. */
const KOTATSU_SOLID = { x0: -999, x1: -998, z0: -999, z1: -998 }
const KOTATSU_REACH = KOTATSU.quilt - 0.35
export const TSUGINOMA_SOLIDS: Solid[] = [
  { x0: ZATAKU.x0, x1: ZATAKU.x1, z0: ZATAKU.wall - 0.45, z1: ZATAKU.wall },
  { x0: STACK.x - 0.7, x1: STACK.x + 0.7, z0: STACK.z - 0.7, z1: -10.07 },
  KOTATSU_SOLID
]

/** Eight mats round two in the middle, laid so no four corners meet: cells of a quarter of the room, x then z. */
const LAY: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 2, 0, 1], [2, 4, 0, 1], [0, 1, 1, 3], [1, 3, 1, 2], [1, 3, 2, 3], [3, 4, 1, 3], [0, 2, 3, 4], [2, 4, 3, 4]
]

// ---------------------------------------------------------------- small helpers

type Named = Part & { info: string }

/** Merge named parts into one geometry, each part's run kept for "what is this?" (ask.ts). */
function mergeNamed (parts: Named[]): BufferGeometry {
  const counts = parts.map(p => p.geo.index ? p.geo.index.count : p.geo.getAttribute('position').count)
  const geo = merge(parts)
  const runs: Array<{ start: number, count: number, info: string }> = []
  let o = 0
  parts.forEach((p, i) => {
    const n = counts[i] as number
    const last = runs[runs.length - 1]
    if (last && last.info === p.info) { last.count += n } else { runs.push({ start: o, count: n, info: p.info }) }
    o += n
  })
  geo.userData.infoRanges = runs
  return geo
}

const hue = (geo: BufferGeometry, c: RGB) => tint(geo, () => c)

/** A thing's group in the room, named. */
function part (parent: Object3D, info: string): Group {
  const g = new Group()
  g.userData.info = info
  parent.add(g)
  return g
}

/** A grid of points as one indexed surface (rows i, columns j), UVs from `uv`. */
function grid (P: Vector3[][], uv: (i: number, j: number) => [number, number]): BufferGeometry {
  const rows = P.length; const cols = (P[0] as Vector3[]).length
  const pos = new Float32Array(rows * cols * 3); const tc = new Float32Array(rows * cols * 2)
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const p = (P[i] as Vector3[])[j] as Vector3
      const k = i * cols + j
      pos.set([p.x, p.y, p.z], k * 3)
      tc.set(uv(i, j), k * 2)
    }
  }
  const idx: number[] = []
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j
      idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new Float32BufferAttribute(tc, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// ---------------------------------------------------------------- the doors' new faces

/** The pull (引手): a bronze rim, its recess lacquered black; lying in its socket, its face toward +y (room.ts's). */
function pullGeo (): BufferGeometry {
  const g = lathe([[0.084, 0.003], [0.083, 0.006], [0.078, 0.008], [0.068, 0.0075], [0.064, 0.004], [0.062, -0.003], [0.06, -0.02], [0.054, -0.026], [0, -0.027]], 24)
  const p = g.getAttribute('position'); const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) { const k = p.getY(i) < -0.004 ? 0.12 : 1; col.set([k, k, k], i * 3) }
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  return g
}

interface Papers { sansui: Material, karakami: Material }

/**
 * One fusuma, lying along local x, centred, its faces toward ±z: the black
 * lacquer frame, the two papers (the +z face may carry a quarter `q` of the
 * landscape), and the pulls on both faces, near the stile at `side`.
 */
function fusumaLeaf (kit: HouseKit, papers: Papers, pg: Group, w: number, H0: number, H1: number, side: number, front: { q: number } | null, seed: number) {
  const S = 0.05; const D = 0.045; const RAIL = 0.055
  const fw = w - S * 2 + 0.01; const fh = H1 - H0 - RAIL * 2 + 0.01
  const cy = (H0 + H1) / 2
  const px = side * (w / 2 - 0.3); const PY = FLOOR + 1.95
  const face = (hx: number) => {
    const s = new Shape()
    s.moveTo(-fw / 2, -fh / 2); s.lineTo(fw / 2, -fh / 2); s.lineTo(fw / 2, fh / 2); s.lineTo(-fw / 2, fh / 2); s.closePath()
    const hole = new Path(); hole.absarc(hx, PY - cy, 0.0625, 0, Math.PI * 2, true)
    s.holes.push(hole)
    return new ShapeGeometry(s, 12)
  }
  const tile = (p: Vector3): [number, number] => [p.x / 0.5, (p.y + cy) / 0.5]
  const frontGeo = front ? uvMap(face(px), (p) => [(front.q + p.x / fw + 0.5) / 4, SANSUI_PLAIN + (p.y / fh + 0.5) * (1 - SANSUI_PLAIN)]) : uvMap(face(px), tile)
  frontGeo.applyMatrix4(at(0, cy, D / 2 - 0.004))
  // The back, turned: its pull's hole at -px before the turn is at px after. Behind the painting, plain paper (the strip under it).
  const backGeo = uvMap(face(-px), front ? (p) => [(front.q + p.x / fw + 0.5) / 4, (0.1 + 0.8 * (p.y / fh + 0.5)) * SANSUI_PLAIN] : tile)
  backGeo.applyMatrix4(at(0, cy, -D / 2 + 0.004, Math.PI))
  const frame: Part[] = []
  const h0 = H0 + 0.004; const h1 = H1 - 0.012
  for (const s of [-1, 1]) { frame.push({ geo: eased(S, h1 - h0, D, { grain: 1, seed: seed + s }), m: at(s * (w / 2 - S / 2), (h0 + h1) / 2, 0) }) }
  for (const [y0, y1] of [[h0, h0 + RAIL], [h1 - RAIL, h1]] as const) { frame.push({ geo: eased(w - S * 2 + 0.004, y1 - y0, D - 0.004, { grain: 0, seed: seed + 3 }), m: at(0, (y0 + y1) / 2, 0) }) }
  const p1 = pullGeo(); p1.rotateX(Math.PI / 2)
  const p2 = pullGeo(); p2.rotateX(-Math.PI / 2)
  const pulls: Part[] = [{ geo: p1, m: at(px, PY, D / 2 - 0.004) }, { geo: p2, m: at(px, PY, -D / 2 + 0.004) }]
  // The frame alone casts: the paper and the pulls lie within it.
  const add = (geo: BufferGeometry, mat: Material, info: string, cast: boolean) => {
    const m = new Mesh(kit.keep(geo), mat)
    m.castShadow = cast; m.receiveShadow = true
    m.userData.info = info
    pg.add(m)
    return m
  }
  add(merge(frame), kit.lacquer, 'fusuma', true)
  add(merge(pulls), kit.pull, 'hikite', false)
  if (front) {
    const counts = [frontGeo, backGeo].map(gg => gg.index ? gg.index.count : gg.getAttribute('position').count)
    const m = add(merge([{ geo: frontGeo }, { geo: backGeo }]), papers.sansui, 'sansui', false)
    m.geometry.userData.infoRanges = [{ start: 0, count: counts[0], info: 'sansui' }, { start: counts[0], count: counts[1], info: 'torinoko' }]
  } else {
    add(merge([{ geo: frontGeo }, { geo: backGeo }]), papers.karakami, 'karakami', false)
  }
}

/**
 * One snow-viewing shoji, lying along local x, centred, the room toward +z:
 * a frame of cedar, glass in its lower part behind a small paper sash that
 * slides up and down in grooves in the stiles (孫障子: up, the glass is clear),
 * the lattice above with its paper on the engawa's side.
 */
function yukimiLeaf (kit: HouseKit, pg: Group, w: number, H0: number, H1: number, up: boolean, seed: number) {
  const S = stuffOf(kit)
  const wood = new Fabric(seed); const paper = new Fabric(seed + 1)
  const ST = 0.075; const T = 0.07; const FOOT = 0.2; const HEAD = 0.09; const MID = 0.06
  const g0 = H0 + FOOT; const g1 = g0 + 1.38
  const u0 = g1 + MID; const u1 = H1 - HEAD
  const inner = w - ST * 2
  // The frame.
  for (const s of [-1, 1]) { wood.put(eased(ST, H1 - H0, T, { grain: 1, r: 0.005, seed: seed + s }), at(s * (w / 2 - ST / 2), (H0 + H1) / 2, 0)) }
  wood.put(eased(inner + 0.01, FOOT, T - 0.006, { grain: 0, r: 0.005 }), at(0, H0 + FOOT / 2, 0), { color: 0.9 })
  wood.put(eased(inner + 0.01, MID, T - 0.01, { grain: 0, r: 0.004 }), at(0, g1 + MID / 2, 0))
  wood.put(eased(inner + 0.01, HEAD, T - 0.008, { grain: 0, r: 0.004 }), at(0, H1 - HEAD / 2, 0))
  // The paper, the bars' shade laid along its lines.
  const shadeOf = (cx: number, cy: number, xs: number[], ys: number[], bar: number) => (p: Vector3): RGB => {
    const k = xs.some(a => Math.abs(p.x - cx - a) < bar / 2 + 0.002) || ys.some(a => Math.abs(p.y - cy - a) < bar / 2 + 0.002) ? 0.72 : 1
    return [k, k, k * 0.98]
  }
  /** A lattice lw by lh centred at (0, ly), cols by rows, its bars from z0 toward +z, its paper at pz. */
  const lattice = (lw: number, lh: number, ly: number, cols: number, rows: number, bar: number, depth: number, z0: number, pz: number) => {
    const xs: number[] = []; const ys: number[] = []
    for (let i = 1; i < cols; i++) { xs.push(-lw / 2 + lw * i / cols) }
    for (let j = 1; j < rows; j++) { ys.push(-lh / 2 + lh * j / rows) }
    for (const x of xs) { wood.put(eased(bar, lh + 0.006, depth, { grain: 1, r: 0.002 }), at(x, ly, z0 + depth / 2), { color: 1.04 }) }
    for (const y of ys) { wood.put(eased(lw + 0.006, bar, depth - 0.004, { grain: 0, r: 0.002 }), at(0, ly + y, z0 + (depth - 0.004) / 2), { color: 1.04 }) }
    paper.put(linedPanel(barLines(lw, xs, bar, 0.004), barLines(lh, ys, bar, 0.004)), at(0, ly, pz), { shade: shadeOf(0, ly, xs, ys, bar) })
  }
  // The main lattice: four across, seven up, flush with the frame on the paper's side.
  lattice(inner, u1 - u0, (u0 + u1) / 2, 4, 7, 0.024, 0.032, -T / 2, -T / 2 - 0.0015)
  // The small sash: its own frame, three by three, paper on its glass side; it rides in front of the glass, or up in front of the lattice.
  const mh = g1 - g0 + 0.07; const mw = inner + 0.02
  const my0 = up ? g1 - 0.02 : g0 - 0.03
  const mz = T / 2 - 0.018
  const MS = 0.03; const MR = 0.04
  for (const s of [-1, 1]) { wood.put(eased(MS, mh, 0.026, { grain: 1, r: 0.003 }), at(s * (mw / 2 - MS / 2), my0 + mh / 2, mz)) }
  for (const y of [my0 + MR / 2, my0 + mh - MR / 2]) { wood.put(eased(mw - MS * 2 + 0.006, MR, 0.024, { grain: 0, r: 0.003 }), at(0, y, mz)) }
  lattice(mw - MS * 2, mh - MR * 2, my0 + mh / 2, 4, 3, 0.02, 0.018, mz - 0.011, mz - 0.0125)
  // The glass, in the frame's grooves.
  const pane = new PlaneGeometry(inner + 0.012, g1 - g0 + 0.012)
  pane.translate(0, (g0 + g1) / 2, -0.008)
  const add = (geo: BufferGeometry, mat: Material, cast: boolean, order = 0) => {
    const m = new Mesh(kit.keep(geo), mat)
    m.castShadow = cast; m.receiveShadow = true
    m.userData.info = 'yukimiShoji'
    if (order) { m.renderOrder = order }
    pg.add(m)
  }
  add(wood.build(), S.house.sugi, true)
  add(paper.build(), kit.paper, false)
  add(pane, S.glass, false, 2)
}

// ---------------------------------------------------------------- the room

export function * buildTsuginomaSteps (kit: HouseKit): Steps<Built> {
  const R = TSUGINOMA
  const cx = (R.x1 - R.x0) / 4; const cz = (R.z1 - R.z0) / 4
  const built = buildPlace(kit, {
    id: 'tsuginoma', owner: 'tsuginoma.ts', seed: kit.seed + 2200, ceil: CEIL, formal: true,
    mats: LAY.map(([i0, i1, j0, j1]) => [R.x0 + i0 * cx, R.x0 + i1 * cx, R.z0 + j0 * cz, R.z0 + j1 * cz] as const)
  })
  const g = built.group
  const { keep } = kit
  const S = stuffOf(kit)
  const r = makeRng(kit.seed + 2210)
  const shades = new Shades()

  // ------------------------------------------------------------ the doors, new faces on the house's leaves
  const kara = karakamiTextures(kit.seed + 2212)
  keep(kara.map); keep(kara.rough)
  const papers: Papers = {
    sansui: keep(new MeshStandardMaterial({ map: keep(sansuiTexture(kit.seed + 2211, [-1, 1, -1, 1])), roughness: 0.86, normalMap: kit.speckle.normalMap, normalScale: new Vector2(0.12, 0.12) })),
    karakami: keep(new MeshStandardMaterial({ map: kara.map, roughnessMap: kara.rough, roughness: 1, normalMap: kit.speckle.normalMap, normalScale: new Vector2(0.1, 0.1) }))
  }
  /** The transom's four, by where they stand: left to right as the room sees them (+x to the right, facing the altar room). */
  const ranmaLeaves: Array<{ leaf: Group, x: number, w: number, side: number, H0: number, H1: number }> = []
  for (const d of built.doors) {
    const spec = specOf(d.plan.id)
    const H0 = doorBase(spec); const H1 = doorHead(spec)
    const [s0, s1] = spec.span
    const four = s1 - s0 > 6.5
    const leaves = d.group.children.filter((c): c is Group => c instanceof Group)
    for (const leaf of leaves) {
      const moving = (d.panels as Object3D[]).includes(leaf)
      const w = moving || !four ? d.plan.width : (s1 - s0) / 4 + 0.03
      // Out with the plain panel the house made.
      for (const c of [...leaf.children]) {
        c.traverse(o => { const m = o as Mesh; if (m.isMesh) { m.geometry.dispose() } })
        leaf.remove(c)
      }
      const along = spec.axis === 'x' ? leaf.position.x : leaf.position.z
      const mid = (s0 + s1) / 2
      if (spec.kind === 'shoji') {
        // One small sash left down: on the still panel by the hall.
        yukimiLeaf(kit, leaf, w, H0 + 0.01, H1 - 0.01, moving || along < mid, kit.seed + 2300 + Math.round(along * 10))
        leaf.userData.info = 'yukimiShoji'
        continue
      }
      // A pair's pulls are at its outer ends. A z-axis door's leaf is turned: its local +x runs to world -z.
      const side = (along < mid ? -1 : 1) * (spec.axis === 'z' ? -1 : 1)
      if (d.plan.id === 'ranmaA' || d.plan.id === 'ranmaB') {
        ranmaLeaves.push({ leaf, x: along, w, side, H0, H1 })
        continue
      }
      fusumaLeaf(kit, papers, leaf, w, H0, H1, side, null, kit.seed + 2320 + Math.round(along * 10))
    }
  }
  ranmaLeaves.sort((a, b) => a.x - b.x).forEach((l, q) => fusumaLeaf(kit, papers, l.leaf, l.w, l.H0, l.H1, l.side, { q }, kit.seed + 2340 + Math.round(l.x * 10)))

  yield
  // ------------------------------------------------------------ the transom
  {
    const art = ranmaTextures(kit.seed + 2215)
    keep(art.map); keep(art.normal)
    const mat = keep(new MeshStandardMaterial({ map: art.map, normalMap: art.normal, normalScale: new Vector2(1.2, 1.2), alphaTest: 0.5, side: DoubleSide, vertexColors: true, roughness: 0.86 }))
    // Each panel hung with the pair of doors under it, so it is drawn from either room and answers for that pair.
    RANMA.panels.forEach(([x0, x1], k) => {
      const quads: Part[] = []
      // Sheets through the board's thickness: the cut walls read darker the deeper they go.
      for (const [dz, c] of [[0.045, 1], [0.032, 0.72], [0.019, 0.6], [0.006, 0.52], [-0.007, 0.46], [-0.02, 0.42], [-0.033, 0.4], [-0.045, 0.5]] as const) {
        const q = new PlaneGeometry(x1 - x0, CARVE.y1 - CARVE.y0)
        const uv = q.getAttribute('uv')
        for (let i = 0; i < uv.count; i++) { uv.setY(i, (k === 0 ? 0.5 : 0) + uv.getY(i) * 0.5) }
        hue(q, [c, c * 0.98, c * 0.95])
        quads.push({ geo: q, m: at((x0 + x1) / 2, (CARVE.y0 + CARVE.y1) / 2, -20 + dz) })
      }
      const carving = new Mesh(keep(merge(quads)), mat)
      carving.userData.info = 'ranma'
      carving.receiveShadow = true
      // Its frame: the sill under it (behind the nageshi), the stiles beside the posts, the top rail.
      const fr = new Fabric(kit.seed + 2216 + k)
      fr.box(x1 - x0 + 0.12, CARVE.y0 - CARVE.sill, 0.1, (x0 + x1) / 2, (CARVE.sill + CARVE.y0) / 2, -20, { grain: 0, r: 0.004, color: 0.8, info: 'ranma' })
      fr.box(x1 - x0 + 0.12, CARVE.top - CARVE.y1, 0.12, (x0 + x1) / 2, (CARVE.y1 + CARVE.top) / 2, -20, { grain: 0, r: 0.006, color: 0.82, info: 'ranma' })
      for (const x of [x0 - 0.03, x1 + 0.03]) { fr.box(0.06, CARVE.y1 - CARVE.y0, 0.11, x, (CARVE.y0 + CARVE.y1) / 2, -20, { grain: 1, r: 0.004, color: 0.82, info: 'ranma' }) }
      const frame = new Mesh(keep(fr.build()), S.house.timber)
      frame.userData.info = 'ranma'; frame.receiveShadow = true
      const holder = built.doors.find(d => d.plan.id === (k === 0 ? 'ranmaA' : 'ranmaB'))?.group ?? g
      holder.add(carving, frame)
    })
  }
  // What is seen through it: the next room's ceiling and upper wall in that room's light (lit in `live`).
  const beyond = keep(new MeshStandardMaterial({ color: '#000000', emissive: new Color('#ffffff'), emissiveMap: keep(beyondTexture(kit.seed + 2217)), emissiveIntensity: 0.4, roughness: 1 }))
  {
    const back = new Mesh(keep(new PlaneGeometry(10.1, CARVE.top - CARVE.sill + 0.04)), beyond)
    back.position.set(10, (CARVE.sill + CARVE.top) / 2, -20.062)
    back.userData.info = 'ranma'
    g.add(back)
  }
  // This side's plaster over the transom doors goes: the carving stands there.
  for (const o of g.children) {
    const m = o as Mesh
    if (!m.isMesh || m.material !== S.house.earth) { continue }
    const p = m.geometry.getAttribute('position')
    let moved = false
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i)
      if (Math.abs(z + 19.93) < 0.005 && x > 4.999 && x < 15.001 && y > 3.69 && y < CARVE.top) { p.setY(i, CARVE.top); moved = true }
    }
    if (moved) { p.needsUpdate = true; m.geometry.computeBoundingSphere(); m.geometry.computeBoundingBox() }
  }

  yield
  // ------------------------------------------------------------ the mats: straw, faded by the sun, worn on the way through
  {
    const sunAt = (x: number) => Math.exp(-(x - R.x0) / 2.4)
    const path = (x: number, z: number) => {
      // From the hall door (x 12.5..15) toward the altar room, and in from the corridor door.
      const a = Math.exp(-((x - 13.4) ** 2) / 0.9) * smooth(-10, -11, z)
      const b = Math.exp(-((z + 15) ** 2) / 1.6) * smooth(12.5, 14.5, x)
      return Math.min(1, a + b * 0.8)
    }
    const kept = (x: number, z: number) => {
      const k = Math.max(0, 1 - Math.max(Math.abs(x - KOTATSU.x), Math.abs(z - KOTATSU.z)) / 1.9)
      const s = Math.max(Math.abs(x - STACK.x), Math.abs(z - STACK.z)) < 0.7 ? 1 : 0
      return Math.min(1, smooth(0, 0.3, k) * 0.6 + s)
    }
    for (const o of g.children) {
      const m = o as Mesh
      if (!m.isMesh || (m.material !== S.house.rush && m.material !== S.house.cloth)) { continue }
      const heri = m.material === S.house.cloth
      const p = m.geometry.getAttribute('position'); const c = m.geometry.getAttribute('color')
      if (!c) { continue }
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i); const z = p.getZ(i)
        const wear = path(x, z); const under = kept(x, z)
        const n = fbm3(x * 0.35, z * 0.35, 0.7, 3, 41)
        // Aged straw over the green; the sun takes it paler and greyer still; under the kotatsu and the stack, greener.
        const fade = clamp(sunAt(x) * 0.9 + 0.06 * n)
        const age = clamp(1 - 0.55 * under)
        let rr = heri ? 1.0 : lerp(1, 1.42, age); let gg = heri ? 0.97 : lerp(1, 1.34, age); let bb = heri ? 0.92 : lerp(1, 1.95, age)
        rr *= lerp(1, 1.04, wear); gg *= lerp(1, 1.03, wear); bb *= lerp(1, 1.04, wear)
        let cr = c.getX(i) * rr; let cg = c.getY(i) * gg; let cb = c.getZ(i) * bb
        // The sun's fading: toward the grey of the straw's own lightness, and a little lighter.
        const lum = 0.3 * cr + 0.59 * cg + 0.11 * cb
        const dk = 0.22 * fade + 0.1 * wear
        cr = lerp(cr, lum * 1.05, dk) * (1 + 0.05 * fade); cg = lerp(cg, lum, dk) * (1 + 0.05 * fade); cb = lerp(cb, lum * 0.88, dk) * (1 + 0.05 * fade)
        const t = 1 + 0.035 * n
        c.setXYZ(i, cr * t, cg * t, cb * t)
      }
      c.needsUpdate = true
      if (!heri) {
        const ranges = m.geometry.userData.infoRanges as Array<{ info: string }> | undefined
        for (const rg of ranges ?? []) { if (rg.info === 'tatami') { rg.info = 'tatamiYake' } }
        if (m.userData.info === 'tatami') { m.userData.info = 'tatamiYake' }
      }
    }
  }

  yield
  // ------------------------------------------------------------ the folded table, and the socket
  {
    const t = part(g, 'oritatami')
    const black: RGB = [0.035, 0.03, 0.028]; const under: RGB = [0.3, 0.12, 0.07]; const brass: RGB = [0.75, 0.58, 0.28]
    const L = ZATAKU.x1 - ZATAKU.x0; const Wd = ZATAKU.wide
    const parts: Named[] = []
    // Standing on its long edge, its top to the wall (+z), its underside to the room; local y runs up what was its width.
    const base = at((ZATAKU.x0 + ZATAKU.x1) / 2, FLOOR, ZATAKU.wall - 0.006 - Wd * Math.sin(ZATAKU.lean), 0, ZATAKU.lean)
    const put = (geo: BufferGeometry, c: RGB, x: number, y: number, z: number) => parts.push({ geo: hue(geo, c), m: base.clone().multiply(at(x, y, z)), info: 'oritatami' })
    put(eased(L, Wd, 0.07, { grain: 0, r: 0.012 }), black, 0, Wd / 2, -0.035)
    // The underside, lacquered brown and dull, inside the black edge.
    put(eased(L - 0.07, Wd - 0.07, 0.004, { lod: 'far' }), [0.16, 0.085, 0.055], 0, Wd / 2, -0.071)
    // The frame under the top, and the four legs folded flat into it, each on its brass hinge.
    for (const s of [-1, 1]) {
      put(eased(L - 0.1, 0.05, 0.05, { grain: 0, r: 0.006 }), under, 0, Wd / 2 + s * (Wd / 2 - 0.08), -0.095)
      put(eased(0.05, Wd - 0.2, 0.05, { grain: 1, r: 0.006 }), under, s * (L / 2 - 0.08), Wd / 2, -0.095)
    }
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const lx = sx * (L / 2 - 0.3); const y0 = Wd / 2 + sy * (Wd / 2 - 0.18)
        put(eased(0.13, 0.72, 0.1, { grain: 1, r: 0.01 }), under, lx, y0 - sy * 0.36, -0.12)
        put(eased(0.17, 0.09, 0.012, { grain: 0, r: 0.002 }), brass, lx, y0 - sy * 0.03, -0.172)
      }
    }
    // The edge it stands on, rubbed through the black to the brown.
    put(eased(L - 0.04, 0.012, 0.074, { grain: 0, r: 0.004 }), [0.12, 0.07, 0.05], 0, 0.006, -0.036)
    // The socket: a plate of ivory plastic, two outlets, low on the corridor wall.
    parts.push({ geo: hue(eased(0.012, 0.3, 0.18, { grain: 1, r: 0.004 }), [0.82, 0.79, 0.7]), m: at(SOCKET.x - 0.006, SOCKET.y, SOCKET.z), info: 'konsento' })
    for (const dy of [-0.065, 0.065]) {
      for (const dz of [-0.022, 0.022]) { parts.push({ geo: hue(eased(0.004, 0.035, 0.008, { lod: 'far' }), [0.08, 0.07, 0.06]), m: at(SOCKET.x - 0.013, SOCKET.y + dy, SOCKET.z + dz), info: 'konsento' }) }
    }
    const mat = keep(new MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2, roughnessMap: kit.speckle.map }))
    const m = new Mesh(keep(mergeNamed(parts)), mat)
    m.castShadow = true; m.receiveShadow = true
    t.add(m)
    shades.flat((ZATAKU.x0 + ZATAKU.x1) / 2, FLOOR + 0.004, ZATAKU.wall - 0.25, L + 0.3, 0.6, 0.55)
    shades.upright((ZATAKU.x0 + ZATAKU.x1) / 2, FLOOR + 0.9, ZATAKU.wall - 0.003, L + 0.2, 1.8, 0.35, Math.PI)
  }

  yield
  // ------------------------------------------------------------ the cushions: five under a cloth, one by the glass
  {
    const cushions = part(g, 'kyakuZabuton')
    const cloth = clothSurface('#ffffff', '#4a4040', 'kasuri', kit.seed + 2230)
    keep(cloth.map); keep(cloth.normalMap)
    const mat = keep(new MeshStandardMaterial({ map: cloth.map, normalMap: cloth.normalMap, normalScale: new Vector2(0.7, 0.7), roughness: 0.9, vertexColors: true }))
    const wine: RGB = [0.34, 0.13, 0.11]
    const list: Named[] = []
    const one = (x: number, y: number, z: number, ry: number, press: number, squash: number, info: string) => {
      const b = kit.pad.body.clone()
      const p = b.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const px = p.getX(i); const pz = p.getZ(i); const py = p.getY(i)
        const d = Math.exp(-((px * px) / 0.14 + ((pz - 0.08) * (pz - 0.08)) / 0.1))
        p.setY(i, py * (1 - press * d) * squash)
        const out = 1 + 0.04 * press * (1 - d)
        p.setX(i, px * out); p.setZ(i, pz * out)
      }
      b.computeVertexNormals()
      const tr = kit.pad.trim.clone()
      tr.scale(1, squash, 1)
      const m = at(x, y, z, ry)
      list.push({ geo: hue(b, wine), m, info }, { geo: hue(tr, [wine[0] * 0.45, wine[1] * 0.45, wine[2] * 0.45]), m: m.clone(), info })
    }
    // The stack: each pressed by those above it, laid by hand, not quite square.
    let y = FLOOR
    for (let i = 0; i < STACK.n; i++) {
      const squash = 0.62 + 0.08 * i
      one(STACK.x + rand(r, -0.03, 0.03), y, STACK.z + rand(r, -0.03, 0.03), STACK.ry + rand(r, -0.05, 0.05), 0, squash, 'kyakuZabuton')
      y += 0.17 * squash * 0.98
    }
    one(PRESSED.x, FLOOR, PRESSED.z, PRESSED.ry, 0.5, 0.85, 'zabuton')
    const cm = new Mesh(keep(mergeNamed(list)), mat)
    cm.castShadow = true; cm.receiveShadow = true
    cushions.add(cm)
    shades.flat(STACK.x, FLOOR + 0.004, STACK.z, 1.75, 1.75, 0.6, 'rect', STACK.ry)
    shades.flat(PRESSED.x, FLOOR + 0.004, PRESSED.z, 1.7, 1.7, 0.45, 'rect', PRESSED.ry)

    // The cloth over the stack: a square of off-white cotton thrown on corner-wise, so its corners hang down the stack's sides and the cushions' corners show.
    const top = y + 0.012
    const half = 0.64; const size = 0.82; const turn = STACK.ry + Math.PI / 4 + 0.06
    const n = 40
    const P: Vector3[][] = []
    const cs = Math.cos(turn); const sn = Math.sin(turn); const c0 = Math.cos(STACK.ry); const s0 = Math.sin(STACK.ry)
    for (let i = 0; i <= n; i++) {
      const row: Vector3[] = []
      for (let j = 0; j <= n; j++) {
        const u = (j / n * 2 - 1) * size; const v = (i / n * 2 - 1) * size
        // Into the stack's own frame (a, b), where its top is a square.
        const wx = u * cs + v * sn; const wz = -u * sn + v * cs
        const a = wx * c0 - wz * s0; const b = wx * s0 + wz * c0
        const d = Math.max(Math.abs(a), Math.abs(b)); const len = Math.hypot(a, b)
        let out = len; let hy = top + 0.004 * fbm3(u * 3, v * 3, 2, 2, 7)
        if (d > half) {
          // Over the edge and down the side, bellied a little by the cushions, folding as it falls.
          const s = len * (1 - half / d)
          const e = len * half / d
          const k = Math.min(1, s / 0.14)
          out = e + 0.05 * Math.sin(k * Math.PI / 2) + Math.max(0, s - 0.14) * 0.05 + 0.04 * Math.sin((Math.abs(a) > Math.abs(b) ? b : a) * 10 + s * 7) * smooth(0, 0.3, s)
          hy = top - 0.09 * (1 - Math.cos(k * Math.PI / 2)) - Math.max(0, s - 0.14)
          if (hy < FLOOR + 0.012) { out += FLOOR + 0.012 - hy; hy = FLOOR + 0.012 }
        }
        const f = len > 1e-6 ? out / len : 0
        const qa = a * f; const qb = b * f
        // Back from the stack's frame to the world.
        row.push(new Vector3(STACK.x + qa * c0 + qb * s0, hy, STACK.z - qa * s0 + qb * c0))
      }
      P.push(row)
    }
    const sheet = grid(P, (i, j) => [j / n * size * 2 / 0.55, i / n * size * 2 / 0.55])
    const cover = clothSurface('#ece6d8', '#7d8697', 'kasuri', kit.seed + 2231)
    keep(cover.map); keep(cover.normalMap)
    const cmat = keep(new MeshStandardMaterial({ map: cover.map, normalMap: cover.normalMap, normalScale: new Vector2(0.5, 0.5), roughness: 0.95, side: DoubleSide }))
    const sm = new Mesh(keep(sheet), cmat)
    sm.castShadow = true; sm.receiveShadow = true
    sm.userData.info = 'kyakuZabuton'
    cushions.add(sm)
  }

  yield
  // ------------------------------------------------------------ the lamp
  const lampPaper = keep(new MeshStandardMaterial({ color: '#f1e6cf', map: keep(lanternPaperTexture(kit.seed + 2240)), emissive: new Color('#ffe0ae'), emissiveIntensity: 0.05, roughness: 0.9, side: DoubleSide }))
  const pool = keep(new MeshBasicMaterial({ map: keep(glowTexture()), color: '#ffcf96', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))
  {
    const lamp = part(g, 'washiLamp')
    const { x, z, half: hw, foot, tall } = LAMP
    const wood = new Fabric(kit.seed + 2241)
    const o = { color: 0.62, info: 'washiLamp' }
    // Four corner posts, rails at the top and the foot, bars across the faces, a board over the top.
    for (const sx of [-1, 1]) { for (const sz of [-1, 1]) { wood.box(0.035, tall, 0.035, x + sx * hw, foot + tall / 2, z + sz * hw, { grain: 1, r: 0.004, ...o }) } }
    for (const yy of [foot + 0.02, foot + tall - 0.02]) {
      for (const s of [-1, 1]) {
        wood.box(hw * 2 + 0.035, 0.04, 0.03, x, yy, z + s * hw, { grain: 0, r: 0.004, ...o })
        wood.box(0.03, 0.04, hw * 2 + 0.035, x + s * hw, yy, z, { grain: 2, r: 0.004, ...o })
      }
    }
    for (const s of [-1, 1]) {
      for (const k of [1, 2, 3]) {
        const yy = foot + tall * k / 4
        wood.box(hw * 2, 0.014, 0.012, x, yy, z + s * (hw + 0.012), { grain: 0, r: 0.002, ...o })
        wood.box(0.012, 0.014, hw * 2, x + s * (hw + 0.012), yy, z, { grain: 2, r: 0.002, ...o })
      }
    }
    wood.box(hw * 2 + 0.1, 0.03, hw * 2 + 0.1, x, foot + tall + 0.015, z, { grain: 0, r: 0.006, ...o })
    const wm = new Mesh(keep(wood.build()), furnitureWood(kit))
    wm.castShadow = true; wm.receiveShadow = true
    lamp.add(wm)
    // The paper, on the four sides and under.
    const sides: Part[] = []
    for (let k = 0; k < 4; k++) {
      sides.push({ geo: new PlaneGeometry(hw * 2, tall - 0.04), m: at(x + Math.sin(k * Math.PI / 2) * (hw - 0.004), foot + tall / 2, z + Math.cos(k * Math.PI / 2) * (hw - 0.004), k * Math.PI / 2) })
    }
    const bottom = new PlaneGeometry(hw * 2, hw * 2); bottom.rotateX(Math.PI / 2)
    sides.push({ geo: bottom, m: at(x, foot + 0.03, z) })
    const pm = new Mesh(keep(merge(sides)), lampPaper)
    pm.userData.info = 'washiLamp'
    lamp.add(pm)
    // The flex from the ceiling's hook to the board; the pull-string down through the shade to a bead at the hand.
    const fit: Part[] = []
    fit.push({ geo: tube([new Vector3(x, CEIL - 0.04, z), new Vector3(x, foot + tall + 0.03, z)], () => 0.009, 6) })
    fit.push({ geo: lathe([[0, 0], [0.07, 0], [0.075, 0.03], [0.05, 0.045], [0, 0.045]], 16), m: at(x, CEIL - 0.045, z) })
    fit.push({ geo: tube([new Vector3(x + 0.04, foot + tall - 0.08, z + 0.03), new Vector3(x + 0.05, foot - 0.2, z + 0.04), new Vector3(x + 0.05, foot - 0.95, z + 0.04)], () => 0.004, 4) })
    fit.push({ geo: new SphereGeometry(0.022, 8, 6), m: at(x + 0.05, foot - 0.97, z + 0.04) })
    const fm = new Mesh(keep(merge(fit)), keep(new MeshStandardMaterial({ color: '#2e2a26', roughness: 0.6 })))
    fm.userData.info = 'washiLamp'
    lamp.add(fm)
    // Its light on the mats after dark.
    const pg = new PlaneGeometry(8, 8); pg.rotateX(-Math.PI / 2)
    const pmesh = new Mesh(keep(pg), pool)
    pmesh.position.set(x, FLOOR + 0.01, z)
    pmesh.raycast = () => {}
    pmesh.renderOrder = 2
    lamp.add(pmesh)
  }

  yield
  // ------------------------------------------------------------ the certificate over the corridor door
  {
    const cert = part(g, 'bonsaiShojo')
    const pw = 1.32; const ph = 0.99; const tilt = 0.14
    const face = uvMap(new PlaneGeometry(pw, ph), (p) => [p.x / pw + 0.5, p.y / ph + 0.5])
    const edges = uvMap(new BoxGeometry(pw, ph, 0.035), () => [0.01, 0.5])
    const geo = merge([{ geo: face, m: at(0, 0, 0.018) }, { geo: edges }])
    geo.translate(0, ph / 2, 0)
    const m = new Mesh(keep(geo), keep(new MeshStandardMaterial({ map: keep(shojoTexture(kit.seed + 2250)), roughness: 0.5 })))
    // Hung from a hook under the ceiling rail: its foot against the wall, its top out from it, looking down into the room.
    const wx = 14.99 - 0.02; const fy = 3.99
    m.position.set(wx, fy, -15)
    m.rotation.set(tilt, -Math.PI / 2, 0, 'YXZ')
    m.castShadow = true
    cert.add(m)
    const tx = wx - Math.sin(tilt) * ph; const ty = fy + Math.cos(tilt) * ph
    const cord = tube([new Vector3(tx, ty, -15 - 0.4), new Vector3(14.985, 5.1, -15), new Vector3(tx, ty, -15 + 0.4)], () => 0.004, 4)
    const cm = new Mesh(keep(cord), keep(new MeshStandardMaterial({ color: '#d8cfb8', roughness: 0.8 })))
    cm.userData.info = 'bonsaiShojo'
    cert.add(cm)
    shades.upright(14.985, fy + ph / 2, -15, pw + 0.15, ph + 0.15, 0.25, -Math.PI / 2)
  }

  yield
  // ------------------------------------------------------------ the kotatsu (winter)
  const kotatsu = part(g, 'kotatsu')
  kotatsu.visible = false
  {
    const { x, z, half, h, quilt } = KOTATSU
    // The quilt over the frame, falling to the mats all round and spread out on them, the corners in folds: its section, out from the middle.
    const prof: Array<[number, number]> = [[0, h], [half, h], [half + 0.1, h - 0.03], [half + 0.17, h - 0.14], [half + 0.22, h * 0.55], [half + 0.27, 0.16], [half + 0.36, 0.05], [half + 0.5, 0.03], [quilt + 1, 0.03]]
    const arc: number[] = [0]
    for (let i = 1; i < prof.length; i++) { const a = prof[i - 1] as [number, number]; const b = prof[i] as [number, number]; arc.push((arc[i - 1] as number) + Math.hypot(b[0] - a[0], b[1] - a[1])) }
    const along = (s: number): [number, number] => {
      for (let i = 1; i < prof.length; i++) {
        if (s <= (arc[i] as number) || i === prof.length - 1) {
          const a = prof[i - 1] as [number, number]; const b = prof[i] as [number, number]
          const t = clamp((s - (arc[i - 1] as number)) / ((arc[i] as number) - (arc[i - 1] as number)))
          return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]
        }
      }
      return prof[prof.length - 1] as [number, number]
    }
    const n = 64
    const P: Vector3[][] = []
    for (let i = 0; i <= n; i++) {
      const row: Vector3[] = []
      for (let j = 0; j <= n; j++) {
        const u = (j / n * 2 - 1) * quilt; const v = (i / n * 2 - 1) * quilt
        const d = Math.max(Math.abs(u), Math.abs(v))
        const [rr, hy] = along(d)
        const edge = Math.abs(u) > Math.abs(v) ? v : u
        const hang = smooth(half + 0.05, half + 0.25, rr) * (1 - smooth(half + 0.45, half + 0.8, rr))
        const fold = 0.07 * Math.sin(edge * 6.5 + Math.sign(u + v) * 1.3) * hang + 0.05 * fbm3(u * 1.3, v * 1.3, 5, 2, 13) * smooth(half, half + 0.6, rr)
        const k = d > 1e-6 ? (rr + fold) / d : 0
        const lift = rr > half + 0.4 ? 0.02 * Math.max(0, fbm3(u * 1.8, v * 1.8, 9, 2, 17)) : 0
        row.push(new Vector3(x + u * k, FLOOR + hy + lift, z + v * k))
      }
      P.push(row)
    }
    const qt = quiltTextures(kit.seed + 2260)
    keep(qt.map); keep(qt.normal)
    const qm = new Mesh(keep(grid(P, (i, j) => [j / n * quilt * 2 / 0.8, i / n * quilt * 2 / 0.8])), keep(new MeshStandardMaterial({ map: qt.map, normalMap: qt.normal, normalScale: new Vector2(1.2, 1.2), roughness: 0.95, side: DoubleSide })))
    qm.castShadow = true; qm.receiveShadow = true
    qm.userData.info = 'kotatsu'
    kotatsu.add(qm)
    // The board on top: wood-grained, a little bigger than the frame.
    const top = new Fabric(kit.seed + 2261)
    top.box(half * 2 + 0.2, 0.06, half * 2 + 0.2, x, FLOOR + h + 0.035, z, { grain: 0, r: 0.012, color: [0.95, 0.82, 0.66], info: 'kotatsu' })
    const tm = new Mesh(keep(top.build()), furnitureWood(kit))
    tm.receiveShadow = true
    kotatsu.add(tm)
    // A basket of mandarins on it, and one peeled, its peel opened like a flower.
    const fruit: Named[] = []
    const bx = x + 0.25; const bz = z - 0.2; const by = FLOOR + h + 0.065
    fruit.push({ geo: hue(lathe([[0, 0], [0.28, 0], [0.33, 0.04], [0.36, 0.1], [0.34, 0.1], [0.31, 0.05], [0.27, 0.02], [0, 0.02]], 28), [0.62, 0.46, 0.26]), m: at(bx, by, bz), info: 'mikan' })
    const orange: RGB = [0.95, 0.45, 0.06]
    for (const [dx, dy, dz] of [[0, 0.08, 0], [0.15, 0.08, 0.06], [-0.13, 0.08, 0.08], [0.04, 0.08, -0.15], [-0.08, 0.08, -0.1], [0.03, 0.2, 0.02]] as const) {
      const s = new SphereGeometry(0.1, 14, 10); s.scale(1, 0.8, 1)
      fruit.push({ geo: hue(s, orange), m: at(bx + dx, by + dy, bz + dz, rand(r, 0, 6)), info: 'mikan' })
    }
    const px = x - 0.45; const pz = z + 0.35; const py = FLOOR + h + 0.07
    const flesh = new SphereGeometry(0.075, 12, 8); flesh.scale(1, 0.78, 1)
    fruit.push({ geo: hue(flesh, [0.98, 0.66, 0.24]), m: at(px, py + 0.055, pz), info: 'mikan' })
    for (let k = 0; k < 6; k++) {
      const petal = new PlaneGeometry(0.07, 0.12, 1, 2)
      const pp = petal.getAttribute('position')
      for (let i = 0; i < pp.count; i++) { const yy = pp.getY(i) + 0.06; pp.setZ(i, -0.03 * (yy / 0.12) ** 2) }
      petal.translate(0, 0.06, 0); petal.rotateX(-Math.PI / 2 + 0.25)
      petal.computeVertexNormals()
      fruit.push({ geo: hue(petal, [0.92, 0.42, 0.06]), m: at(px, py, pz, k * Math.PI / 3), info: 'mikan' })
    }
    // Its cord, out from under the quilt to the socket, the switch on it lying on the mat.
    const sw = new Vector3(x + quilt - 0.05, FLOOR + 0.03, z - 0.9)
    const pts = [new Vector3(x + quilt - 0.6, FLOOR + 0.05, z - 0.95), sw, new Vector3(x + quilt + 0.6, FLOOR + 0.014, z - 1.4), new Vector3(13.6, FLOOR + 0.014, -17.2), new Vector3(14.7, FLOOR + 0.014, -18.35), new Vector3(14.93, FLOOR + 0.05, -18.55), new Vector3(SOCKET.x - 0.03, SOCKET.y - 0.065, SOCKET.z)]
    const cordParts: Named[] = [
      { geo: hue(tube(pts, () => 0.012, 6), [0.36, 0.3, 0.26]), info: 'kotatsu' },
      { geo: hue(eased(0.1, 0.035, 0.18, { r: 0.012 }), [0.84, 0.8, 0.7]), m: at(sw.x, FLOOR + 0.018, sw.z, 0.5), info: 'kotatsu' },
      { geo: hue(eased(0.03, 0.06, 0.035, { lod: 'far' }), [0.84, 0.8, 0.7]), m: at(SOCKET.x - 0.03, SOCKET.y - 0.065, SOCKET.z), info: 'konsento' }
    ]
    // The fruit and the cord in one: small things of one finish, told apart by their colour.
    const fm = new Mesh(keep(mergeNamed([...fruit, ...cordParts])), keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.55, side: DoubleSide, normalMap: kit.speckle.normalMap, normalScale: new Vector2(0.4, 0.4) })))
    fm.receiveShadow = true
    kotatsu.add(fm)
    const ks = new Shades()
    ks.flat(x, FLOOR + 0.004, z, quilt * 2 + 0.6, quilt * 2 + 0.6, 0.5, 'round')
    ks.build(kotatsu, kit)
  }

  shades.build(g, kit)

  yield
  // ------------------------------------------------------------ live: the season, the light
  let winter: boolean | null = null
  g.userData.live = (season: Season, sun: number) => {
    const w = season === 'winter'
    if (w !== winter) {
      winter = w
      kotatsu.visible = w
      const k = w ? KOTATSU_REACH : 0
      KOTATSU_SOLID.x0 = w ? KOTATSU.x - k : -999; KOTATSU_SOLID.x1 = w ? KOTATSU.x + k : -998
      KOTATSU_SOLID.z0 = w ? KOTATSU.z - k : -999; KOTATSU_SOLID.z1 = w ? KOTATSU.z + k : -998
    }
    // The lamp is put on as the light goes; the next room is lit by its own shoji by day, and dark by night.
    const on = 1 - Math.min(1, sun * 1.6)
    lampPaper.emissiveIntensity = lerp(0.03, 1.5, on)
    pool.opacity = 0.2 * on
    const dull = 1 - 0.35 * OUTSIDE.uWet.value - 0.15 * OUTSIDE.uSnow.value
    beyond.emissiveIntensity = (0.025 + 0.42 * clamp(sun * 1.2)) * dull + 0.05 * on
  }
  return built
}

/** All at once (`buildTsuginomaSteps`, a part at a time). */
export function buildTsuginoma (kit: HouseKit): Built { return finish(buildTsuginomaSteps(kit)) }
