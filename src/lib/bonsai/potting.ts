// The potting bench (植え替え台) in the corner of the west garden, between
// the end of the house and the bonsai benches: a plank table under a pent
// roof on four posts, where trees are repotted in early spring and wired in
// autumn. Empty pots are stacked on the shelf beneath, in several shapes;
// on the table a turntable, a soil sieve, a coil of training wire, a heap
// of cut wire ends swept together and a little spilled akadama; a bag of
// akadama on the ground, its top rolled down, and a watering can.
//
// A handful of draw calls: the wood in one mesh, the pots in one (their
// glazes in vertex colours), the wire in one, and so on.

import { Group, Mesh, CylinderGeometry, TorusGeometry, BufferGeometry, Float32BufferAttribute, Vector2, Vector3, Matrix4, Quaternion, DoubleSide, type Material } from 'three'
import { makeRng, rand, lerp, type Rng } from './rng'
import { lump } from './pot'
import { woodBox, merge, at, tube, lathe, type Part } from './roomParts'
import { GARDEN_BOUNDS } from './garden'
import { sieveTexture } from './westTextures'
import type { HouseKit } from './room'
import type { Outdoor } from './outdoor'

const GY = GARDEN_BOUNDS.y
/** The table: its top from x0 to x1 (against the north wall) and z0 to z1, at `top`. */
export const POTTING = { x0: 17.35, x1: 18.7, z0: 5.45, z1: 8.15, top: GY + 2.0 }

/** Give a geometry one colour, as vertex colours. */
function paint (geo: BufferGeometry, hex: string, vary = 0, r?: Rng): BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo
  if (g !== geo) { geo.dispose() }
  const n = g.getAttribute('position').count
  const c = parseInt(hex.slice(1), 16)
  const k = 1 + (r ? rand(r, -vary, vary) : 0)
  const rgb = [((c >> 16) & 255) / 255 * k, ((c >> 8) & 255) / 255 * k, (c & 255) / 255 * k].map(v => Math.pow(Math.min(1, v), 2.2))
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { col.set(rgb, i * 3) }
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  return g
}

/**
 * An empty bonsai pot, standing on y = 0: a wall with a rim, the inside
 * visible. `sides` 4 makes it rectangular (turned square to the axes), many
 * makes it round; it is stretched along x by `long`.
 */
function emptyPot (w: number, h: number, sides: number, long: number): BufferGeometry {
  const geo = lathe([[0, 0], [w * 0.92, 0], [w, h * 0.12], [w * 1.03, h * 0.9], [w * 1.07, h], [w * 0.97, h], [w * 0.93, h * 0.2], [0, h * 0.2]], sides)
  if (sides === 4) { geo.rotateY(Math.PI / 4); geo.scale(Math.SQRT2, 1, Math.SQRT2) }
  geo.scale(long, 1, 1)
  geo.computeVertexNormals()
  return geo
}

export function buildPotting (kit: HouseKit, out: Outdoor): { group: Group } {
  const g = new Group()
  g.userData.info = 'potting'
  const r = makeRng(kit.seed + 600)
  const { keep } = kit
  const add = (geo: BufferGeometry, mat: Material, info?: string) => {
    const m = new Mesh(keep(geo), mat)
    if (info) { m.userData.info = info }
    g.add(m)
    return m
  }
  const P = POTTING
  const XM = (P.x0 + P.x1) / 2; const ZM = (P.z0 + P.z1) / 2

  // ------------------------------------------------------------ the bench and its roof
  const wood: Part[] = []
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, o: { grain?: 'x' | 'y' | 'z', ry?: number, rz?: number, rx?: number } = {}) =>
    wood.push({ geo: woodBox(w, h, d, { r: 0.01, grain: o.grain, off: r() }), m: at(x, y, z, o.ry ?? 0, o.rx ?? 0, o.rz ?? 0) })
  // Three planks for the top, worn and stained.
  const pw = (P.z1 - P.z0) / 3
  for (let i = 0; i < 3; i++) { box(P.x1 - P.x0, 0.08, pw - 0.015, XM, P.top - 0.04, P.z0 + pw * (i + 0.5), { grain: 'z' }) }
  // Legs, a shelf low down for the pots, rails.
  for (const x of [P.x0 + 0.08, P.x1 - 0.08]) {
    for (const z of [P.z0 + 0.1, P.z1 - 0.1]) { box(0.1, P.top - GY - 0.08, 0.1, x, (P.top - 0.08 + GY) / 2, z, { grain: 'y' }) }
  }
  for (let i = 0; i < 4; i++) { box(P.x1 - P.x0 - 0.1, 0.05, (P.z1 - P.z0 - 0.15) / 4 - 0.02, XM, GY + 0.55, P.z0 + 0.08 + (P.z1 - P.z0 - 0.15) / 4 * (i + 0.5), { grain: 'z' }) }
  for (const x of [P.x0 + 0.08, P.x1 - 0.08]) { box(0.06, 0.08, P.z1 - P.z0 - 0.1, x, GY + 0.5, ZM, { grain: 'z' }) }
  // The roof: four posts, higher against the wall, two beams, rafters and boards, falling toward the garden.
  const RX0 = P.x0 - 1.0; const RX1 = P.x1 + 0.2; const RZ0 = P.z0 - 0.3; const RZ1 = P.z1 + 0.32
  const hi = GY + 5.0; const lo = GY + 4.45
  for (const [x, h] of [[RX0 + 0.25, lo], [RX1 - 0.12, hi]] as const) {
    for (const z of [RZ0 + 0.12, RZ1 - 0.12]) { box(0.12, h - GY, 0.12, x, (h + GY) / 2, z, { grain: 'y' }) }
    box(0.1, 0.14, RZ1 - RZ0 + 0.2, x, h + 0.05, (RZ0 + RZ1) / 2, { grain: 'z' })
  }
  const pitch = Math.atan2(hi - lo, (RX1 - 0.12) - (RX0 + 0.25))
  const span = Math.hypot(hi - lo, RX1 - RX0) + 0.5
  for (let z = RZ0; z <= RZ1 + 0.01; z += (RZ1 - RZ0) / 4) { box(span, 0.07, 0.06, (RX0 + RX1) / 2 - 0.1, (hi + lo) / 2 + 0.16, z, { grain: 'x', rz: pitch }) }
  const boards = Math.ceil((RZ1 - RZ0 + 0.5) / 0.3)
  for (let i = 0; i < boards; i++) {
    const z = RZ0 - 0.25 + (i + 0.5) * (RZ1 - RZ0 + 0.5) / boards
    box(span, 0.025, (RZ1 - RZ0 + 0.5) / boards + 0.03, (RX0 + RX1) / 2 - 0.1, (hi + lo) / 2 + 0.21 + (i % 2) * 0.012, z, { grain: 'x', rz: pitch })
  }
  // The turntable on the table: a disc on a low drum, and the sieve's frame.
  const ttX = XM + 0.05; const ttZ = P.z0 + 0.75
  // The turntable and the sieve's frame answer by their own names: where each starts in the merged timber.
  const vertsOf = (list: Part[]) => list.reduce((n, p) => n + (p.geo.index ? p.geo.index.count : p.geo.getAttribute('position').count), 0)
  const ttFrom = vertsOf(wood)
  wood.push({ geo: new CylinderGeometry(0.22, 0.25, 0.07, 20), m: at(ttX, P.top + 0.035, ttZ) })
  wood.push({ geo: new CylinderGeometry(0.4, 0.4, 0.04, 28), m: at(ttX, P.top + 0.09, ttZ) })
  const svX = XM + 0.1; const svZ = P.z1 - 0.55
  const ttTo = vertsOf(wood)
  wood.push({ geo: lathe([[0.34, 0], [0.36, 0], [0.36, 0.11], [0.34, 0.11]], 28), m: at(svX, P.top + 0.005, svZ) })
  const woodMat = out.mat({ map: kit.woods.cedar.map, normalMap: kit.woods.cedar.normalMap, normalScale: new Vector2(1.2, 1.2), color: '#a39b8c', roughness: 0.9 }, 0.12, 'pottingwood', { snow: true })
  const benchWood = merge(wood)
  benchWood.userData.infoRanges = [{ start: 0, count: ttFrom, info: 'potting' }, { start: ttFrom, count: ttTo - ttFrom, info: 'kaitendai' }]
  add(benchWood, woodMat)
  // The sieve's mesh, and the dark soil passed through it beneath.
  const meshMat = out.mat({ map: keep(sieveTexture()), alphaTest: 0.4, side: DoubleSide, color: '#bdbab2', roughness: 0.5, metalness: 0.4 }, 0.1, 'sieve')
  const sieve = add(new CylinderGeometry(0.34, 0.34, 0.001, 28, 1), meshMat, 'potting')
  sieve.position.set(svX, P.top + 0.03, svZ)

  // ------------------------------------------------------------ pots, empty and stacked
  const pots: Part[] = []
  const clay = ['#7a5844', '#6c625b', '#86634c', '#5e5550']; const glaze = ['#3e5f7a', '#5f7656', '#8b9aa3', '#6a3f34']
  const stack = (x: number, y: number, z: number, n: number, w: number, h: number, sides: number, long: number, colours: string[]) => {
    for (let i = 0; i < n; i++) {
      // Each sits down inside the one beneath it, a little smaller, a little turned.
      const k = 1 - i * 0.1
      pots.push({ geo: paint(emptyPot(w * k, h * k, sides, long), colours[i % colours.length] as string, 0.08, r), m: at(x + rand(r, -0.02, 0.02), y + i * h * 0.55, z + rand(r, -0.02, 0.02), rand(r, -0.08, 0.08)) })
    }
  }
  const shelf = GY + 0.575
  stack(XM, shelf, P.z0 + 0.5, 4, 0.3, 0.2, 28, 1, clay)
  stack(XM, shelf, ZM + 0.05, 3, 0.3, 0.16, 4, 1.35, [clay[1] as string, clay[0] as string, clay[3] as string])
  stack(XM - 0.05, shelf, P.z1 - 0.55, 3, 0.28, 0.13, 28, 1.3, [glaze[0] as string, glaze[2] as string, glaze[1] as string])
  // On the ground beside the bench, a deep cascade pot and a shallow glazed one leaning against it.
  pots.push({ geo: paint(emptyPot(0.25, 0.55, 4, 1), clay[3] as string), m: at(P.x0 - 0.45, GY, P.z0 + 0.35, 0.2) })
  pots.push({ geo: paint(emptyPot(0.32, 0.1, 28, 1.4), glaze[3] as string), m: at(P.x0 - 0.42, GY + 0.28, P.z0 + 0.85, 0.3, 0, 1.15) })
  // One on the table waiting for a tree.
  pots.push({ geo: paint(emptyPot(0.3, 0.14, 4, 1.4), clay[0] as string), m: at(XM - 0.05, P.top, P.z0 + 1.75, 0.1) })
  const potMat = out.mat({ vertexColors: true, roughness: 0.62, color: '#ffffff', map: kit.speckle.map }, 0.12, 'pots', { snow: true })
  add(merge(pots), potMat, 'pot')

  // ------------------------------------------------------------ wire
  // A coil of copper training wire, and the ends cut off trees swept into a little heap.
  const wire: Part[] = []
  const coil: Vector3[] = []
  for (let i = 0; i <= 260; i++) {
    const a = i / 260 * Math.PI * 2 * 9
    const rr = 0.19 + 0.012 * Math.sin(a * 0.37) + 0.006 * (i % 7) / 7
    coil.push(new Vector3(Math.cos(a) * rr, 0.012 + (i / 260) * 0.035 + 0.006 * Math.sin(a * 3.1), Math.sin(a) * rr))
  }
  wire.push({ geo: tube(coil, () => 0.007, 5), m: at(P.x0 + 0.38, P.top, P.z0 + 1.15) })
  const heapX = P.x0 + 0.3; const heapZ = P.z1 - 1.25
  for (let i = 0; i < 46; i++) {
    const a = rand(r, 0, Math.PI * 2); const d = Math.sqrt(r()) * 0.12
    const len = rand(r, 0.04, 0.16)
    const yaw = rand(r, 0, Math.PI * 2)
    const bendy = [0, 0.5, 1].map(t => new Vector3(Math.cos(yaw) * (t - 0.5) * len, Math.sin(t * Math.PI) * len * rand(r, 0, 0.35), Math.sin(yaw) * (t - 0.5) * len))
    wire.push({ geo: tube(bendy, () => rand(r, 0.003, 0.006), 4), m: at(heapX + Math.cos(a) * d, P.top + 0.008 + (0.12 - d) * 0.12, heapZ + Math.sin(a) * d) })
  }
  const wireMat = out.mat({ color: '#b06a3a', roughness: 0.35, metalness: 0.75 }, 0.1, 'wire')
  add(merge(wire), wireMat, 'potting')

  // ------------------------------------------------------------ akadama
  // Three bags, one its top rolled down and open, two still sealed and laid one on the other, on the ground at the end of the bench; a few grains spilled on the table.
  const bagGeo = lump(2, 0.05, kit.seed + 601)
  const bp = bagGeo.getAttribute('position')
  const bc = new Float32Array(bp.count * 3)
  for (let i = 0; i < bp.count; i++) {
    let x = bp.getX(i); let y = bp.getY(i); const z = bp.getZ(i)
    // Square-shouldered, sagging, flat on the ground, the rolled top a little narrower.
    y = Math.max(-0.95, y)
    x = x * (1 + 0.25 * (1 - Math.abs(y)))
    bp.setXYZ(i, x * 0.32, (y + 0.95) * 0.36, z * 0.22)
    const band = y > -0.1 && y < 0.35 ? 1 : 0
    const v = band ? [0.62, 0.14, 0.1] : [0.6, 0.5, 0.36]
    const k = y > 0.75 ? 0.8 : 1
    bc.set(v.map(c => Math.pow(c * k, 2.2)), i * 3)
  }
  bagGeo.setAttribute('color', new Float32BufferAttribute(bc, 3))
  bagGeo.computeVertexNormals()
  // The sealed ones: the same sack lying flat, a pillow of 14 litres, squarer and lower.
  const flat = bagGeo.clone()
  flat.scale(1.35, 0.42, 1.25)
  const bags = merge([
    { geo: bagGeo, m: at(P.x0 - 0.5, GY, P.z1 - 0.2, 0.4) },
    { geo: flat.clone(), m: at(P.x0 - 0.55, GY, P.z1 - 0.85, 1.75) },
    { geo: flat, m: at(P.x0 - 0.52, GY + 0.27, P.z1 - 0.82, 1.62, 0.03) }
  ])
  bags.computeBoundingSphere()
  const bagMat = out.mat({ vertexColors: true, roughness: 0.85, map: kit.speckle.map }, 0.12, 'bag', { snow: true })
  add(bags, bagMat, 'akadamabukuro')
  const grains: Part[] = []
  const grain = lump(0, 0.3, kit.seed + 602)
  for (let i = 0; i < 60; i++) {
    const a = rand(r, 0, Math.PI * 2); const d = Math.pow(r(), 0.7) * 0.3
    const s = rand(r, 0.012, 0.022)
    const m = at(svX + 0.05 + Math.cos(a) * d * 1.3, P.top + s * 0.6, svZ - 0.3 + Math.sin(a) * d * 0.6, rand(r, 0, 3))
    m.scale(new Vector3(s, s * 0.8, s))
    grains.push({ geo: grain.clone(), m })
  }
  // And a heap of it under the sieve, where it was shaken through.
  const pile = lump(2, 0.1, kit.seed + 603)
  grains.push({ geo: pile, m: new Matrix4().compose(new Vector3(svX, P.top - 0.01, svZ), new Quaternion(), new Vector3(0.26, 0.05, 0.26)) })
  grain.dispose()
  const soilMat = out.mat({ color: '#9a5634', roughness: 0.95, map: kit.speckle.map }, 0.12, 'akadama')
  add(merge(grains), soilMat, 'akadama')

  // ------------------------------------------------------------ the watering can
  // Galvanised, plain, its long spout toward the garden.
  const can: Part[] = []
  can.push({ geo: lathe([[0, 0], [0.19, 0], [0.2, 0.02], [0.2, 0.36], [0.205, 0.38], [0.19, 0.39], [0.17, 0.36], [0.17, 0.05], [0, 0.05]], 24) })
  const sp = [new Vector3(-0.16, 0.06, 0), new Vector3(-0.35, 0.2, 0), new Vector3(-0.58, 0.42, 0)]
  can.push({ geo: tube(sp, t => lerp(0.035, 0.018, t), 8) })
  can.push({ geo: lathe([[0.017, 0], [0.05, 0.06], [0.055, 0.07], [0, 0.075]], 14), m: new Matrix4().makeRotationZ(-0.8).setPosition(-0.58, 0.42, 0) })
  can.push({ geo: new TorusGeometry(0.16, 0.016, 6, 16, Math.PI), m: at(0.02, 0.39, 0, 0, Math.PI / 2, 0) })
  const canMat = out.mat({ color: '#9fa4a3', roughness: 0.4, metalness: 0.65 }, 0.1, 'can', { snow: true })
  const canMesh = add(merge(can), canMat, 'potting')
  canMesh.position.set(P.x0 - 0.75, GY, P.z1 + 0.05)
  canMesh.rotation.y = 2.6

  g.traverse(o => { o.castShadow = false; o.receiveShadow = false })
  return { group: g }
}
