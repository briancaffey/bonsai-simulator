// What the collection stands on and grows in, made the way a grower makes
// them (collection.ts sets the trees on them):
//
// - a stepped stand for the shohin (雛壇 *hinadan*): three shelves of cedar
//   board on two side frames, the back one highest, so each palm-sized tree
//   is in the sun and can be seen over the one in front;
// - a monkey pole (猿棒): one thick post, set on a concrete block and braced,
//   with a turning board on top, for the biggest tree, which is turned a
//   quarter every week or two so that it grows evenly;
// - a tall stand for the cascade, four legs and a small top, so the trunk
//   can fall below the pot as it would over a cliff;
// - the nursery: planks laid on hollow concrete blocks, young stock in black
//   plastic and terracotta training pots, a wooden grow box, a tray of
//   cuttings, and air layers wrapped on a branch;
// - small things: a sheet of newspaper, a tree's root mass combed out, a
//   moss ball on a dish, an accent planting in a shallow pot.
//
// The timber and the concrete of one place are each one mesh (`Part`s,
// merged by the caller). The small things are coloured geometry that goes
// into the cheap trees' own merged mesh (treeLod.ts).

import { BufferGeometry, CylinderGeometry, BoxGeometry, PlaneGeometry, Float32BufferAttribute, Color, Matrix4, Vector3 } from 'three'
import { makeRng, rand, type Rng } from './rng'
import { lump } from './pot'
import { woodBox, at, tube, lathe, type Part } from './roomParts'
import { GARDEN_BOUNDS } from './garden'

const GY = GARDEN_BOUNDS.y

/** Small coloured geometry for the cheap mesh: what it is, where, its colour, what it answers to. */
export interface Bit { geo: BufferGeometry, m: Matrix4, color: Color, info: string }

/** Where a tree stands on a stand: the point its pot (with no stand of its own) is set on. */
export interface Seat { at: Vector3 }

// ---------------------------------------------------------------- the stepped stand for shohin

/**
 * Three shelves rising toward the back, `w` wide, the front one `h0` above
 * the ground: placed by `m` (local -z is the front). Returns the timber and
 * where each shelf's trees sit, front first.
 */
export function shohinStand (r: Rng, m: Matrix4, w = 2.6): { wood: Part[], stone: Part[], shelves: Array<{ y: number, z: number }> } {
  const wood: Part[] = []; const stone: Part[] = []
  const put = (geo: BufferGeometry, local: Matrix4) => wood.push({ geo, m: local.premultiply(m) })
  const shelves = [{ y: GY + 1.55, z: -0.5 }, { y: GY + 2.0, z: 0 }, { y: GY + 2.45, z: 0.5 }]
  for (const s of shelves) {
    // One wide board for each shelf, a little out of true.
    put(woodBox(w, 0.06, 0.42, { r: 0.01, grain: 'x', off: r() }), at(rand(r, -0.02, 0.02), s.y - 0.03, s.z, rand(r, -0.005, 0.005)))
    // A batten under it, front and back.
    for (const dz of [-0.16, 0.16]) { put(woodBox(w - 0.1, 0.06, 0.05, { r: 0.006, grain: 'x', off: r() }), at(0, s.y - 0.09, s.z + dz)) }
  }
  // Two side frames: a raking front leg, an upright back one, rails between.
  for (const sx of [-1, 1]) {
    const x = sx * (w / 2 - 0.12)
    put(woodBox(0.09, 2.45 - 0.05, 0.09, { r: 0.008, grain: 'y', off: r() }), at(x, GY + (2.45 - 0.05) / 2, 0.68))
    const front = new Vector3(x, GY, -0.78); const top = new Vector3(x, GY + 2.4, 0.62)
    const len = front.distanceTo(top)
    put(woodBox(0.09, len, 0.09, { r: 0.008, grain: 'y', off: r() }), at(x, (front.y + top.y) / 2, (front.z + top.z) / 2, 0, Math.atan2(top.z - front.z, top.y - front.y)))
    for (const s of shelves) { put(woodBox(0.06, 0.07, 1.6, { r: 0.006, grain: 'z', off: r() }), at(x + sx * 0.075, s.y - 0.09, 0)) }
    // Each foot on a flat stone, off the wet ground.
    for (const z of [-0.78, 0.68]) { stone.push({ geo: new BoxGeometry(0.26, 0.08, 0.26), m: at(x, GY + 0.02, z, rand(r, -0.3, 0.3)).premultiply(m) }) }
  }
  // A rail along the back, low, to stop it racking.
  put(woodBox(w - 0.2, 0.07, 0.05, { r: 0.006, grain: 'x', off: r() }), at(0, GY + 0.45, 0.68))
  return { wood, stone, shelves }
}

// ---------------------------------------------------------------- the monkey pole

/** One post with a turning board on top, `top` high, at `x, z`. */
export function monkeyPole (r: Rng, x: number, z: number, top: number): { wood: Part[], stone: Part[] } {
  const wood: Part[] = []; const stone: Part[] = []
  const block = 0.475
  // A hollow block sunk to half its height, the post grouted into it.
  stone.push({ geo: new BoxGeometry(0.98, block, 0.98), m: at(x, GY + block / 2 - 0.2, z, 0.12) })
  stone.push({ geo: new CylinderGeometry(0.3, 0.34, 0.08, 10), m: at(x, GY + block - 0.2 + 0.04, z) })
  const postH = top - 0.12 - (GY + 0.2)
  // A thick round post of cedar, a little tapered, its bark long gone.
  wood.push({ geo: tube([new Vector3(0, 0, 0), new Vector3(0, postH, 0)], t => 0.2 - 0.03 * t, 10), m: at(x, GY + 0.2, z) })
  // Four short braces under the head.
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + 0.12
    const out = new Vector3(Math.cos(a), 0, Math.sin(a))
    const p0 = new Vector3(x, top - 0.75, z).addScaledVector(out, 0.17)
    const p1 = new Vector3(x, top - 0.16, z).addScaledVector(out, 0.52)
    wood.push({ geo: tube([p0, p1], () => 0.04, 6) })
  }
  // The head: a square board, and a round one on a pin over it, that turns.
  wood.push({ geo: woodBox(1.25, 0.08, 1.25, { r: 0.012, grain: 'x', off: r() }), m: at(x, top - 0.12, z, 0.12) })
  wood.push({ geo: new CylinderGeometry(0.6, 0.6, 0.05, 24), m: at(x, top - 0.025, z) })
  return { wood, stone }
}

// ---------------------------------------------------------------- the tall stand

/** A tall stand for a cascade: four splayed legs, rails, a small top at `top`. */
export function tallStand (r: Rng, x: number, z: number, top: number, yaw: number): { wood: Part[], stone: Part[] } {
  const wood: Part[] = []; const stone: Part[] = []
  const m = at(x, 0, z, yaw)
  const put = (geo: BufferGeometry, local: Matrix4) => wood.push({ geo, m: local.premultiply(m) })
  const h = top - GY
  const t = 0.34; const b = 0.46
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const p0 = new Vector3(sx * b, GY, sz * b); const p1 = new Vector3(sx * t, top - 0.05, sz * t)
    const len = p0.distanceTo(p1)
    const d = p1.clone().sub(p0).normalize()
    const local = new Matrix4().lookAt(new Vector3(), d, new Vector3(0, 0, 1)).multiply(new Matrix4().makeRotationX(Math.PI / 2))
    local.setPosition(p0.clone().add(p1).multiplyScalar(0.5))
    put(woodBox(0.08, len, 0.08, { r: 0.008, grain: 'y', off: r() }), local)
    stone.push({ geo: new BoxGeometry(0.2, 0.06, 0.2), m: at(sx * b, GY + 0.01, sz * b).premultiply(m) })
  }
  // Rails a third of the way up and under the top, on all four sides.
  for (const f of [0.3, 0.93]) {
    const s = b + (t - b) * f
    const y = GY + h * f
    put(woodBox(s * 2, 0.06, 0.05, { r: 0.006, grain: 'x', off: r() }), at(0, y, -s))
    put(woodBox(s * 2, 0.06, 0.05, { r: 0.006, grain: 'x', off: r() }), at(0, y, s))
    put(woodBox(0.05, 0.06, s * 2, { r: 0.006, grain: 'z', off: r() }), at(-s, y, 0))
    put(woodBox(0.05, 0.06, s * 2, { r: 0.006, grain: 'z', off: r() }), at(s, y, 0))
  }
  put(woodBox(0.86, 0.06, 0.86, { r: 0.01, grain: 'x', off: r() }), at(0, top - 0.03, 0))
  void h
  return { wood, stone }
}

// ---------------------------------------------------------------- the nursery

/** Hollow concrete blocks (39 by 19 by 19 cm, laid on their sides two high) with two planks over them, from x0 to x1 at z. */
export function plankRun (r: Rng, x0: number, x1: number, z: number, high: number): { wood: Part[], stone: Part[], top: number } {
  const wood: Part[] = []; const stone: Part[] = []
  const B = { l: 0.975, w: 0.475, h: 0.475 }
  const top = GY + B.h * high + 0.05
  const span = x1 - x0
  const piers = Math.max(2, Math.round(span / 2.2) + 1)
  for (let i = 0; i < piers; i++) {
    const x = x0 + 0.3 + (span - 0.6) * i / (piers - 1) + rand(r, -0.06, 0.06)
    for (let k = 0; k < high; k++) {
      // Across the run, the cores showing at the ends: two cells of a block, as two boxes with a gap.
      const y = GY + B.h * (k + 0.5)
      const yaw = Math.PI / 2 + rand(r, -0.04, 0.04)
      stone.push({ geo: new BoxGeometry(B.l, B.h, B.w), m: at(x, y, z, yaw) })
    }
  }
  // Two rough planks, a finger's gap between them.
  for (const s of [-1, 1]) {
    wood.push({ geo: woodBox(span, 0.05, 0.27, { r: 0.006, grain: 'x', off: r() }), m: at((x0 + x1) / 2 + rand(r, -0.04, 0.04), top - 0.025, z + s * 0.15, rand(r, -0.006, 0.006)) })
  }
  return { wood, stone, top }
}

/** A grow box: rough boards nailed into a frame, filled with soil, `w` by `d` at x, z, standing on two battens. */
export function growBox (r: Rng, x: number, z: number, w: number, d: number, h: number, yaw: number): { wood: Part[], bits: Bit[], soilY: number } {
  const wood: Part[] = []
  const m = at(x, 0, z, yaw)
  const put = (geo: BufferGeometry, local: Matrix4) => wood.push({ geo, m: local.premultiply(m) })
  const base = GY + 0.08
  for (const sx of [-1, 1]) { put(woodBox(0.08, 0.08, d + 0.1, { r: 0.006, grain: 'z', off: r() }), at(sx * (w / 2 - 0.15), GY + 0.04, 0)) }
  put(woodBox(w, 0.04, d, { grain: 'x', off: r() }), at(0, base + 0.02, 0))
  for (const sz of [-1, 1]) { put(woodBox(w, h, 0.045, { r: 0.004, grain: 'x', off: r() }), at(0, base + h / 2, sz * (d / 2 - 0.022))) }
  for (const sx of [-1, 1]) { put(woodBox(0.045, h, d - 0.09, { r: 0.004, grain: 'z', off: r() }), at(sx * (w / 2 - 0.022), base + h / 2, 0)) }
  const soilY = base + h - 0.05
  const soil = new PlaneGeometry(w - 0.09, d - 0.09)
  soil.rotateX(-Math.PI / 2)
  const bits: Bit[] = [{ geo: soil, m: at(0, soilY, 0).premultiply(m), color: new Color('#5a4232'), info: 'kibako' }]
  return { wood, bits, soilY }
}

/** A training pot: black plastic, thin-walled with a rolled rim, or terracotta, thicker. Standing on y = 0; `r` the rim's radius. */
export function trainingPot (kind: 'plastic' | 'terracotta', rr: number, h: number): BufferGeometry {
  const plastic = kind === 'plastic'
  const pts: Array<[number, number]> = plastic
    ? [[0, 0], [rr * 0.78, 0], [rr * 0.8, 0.01], [rr * 0.97, h - 0.03], [rr * 1.04, h - 0.025], [rr * 1.04, h], [rr * 0.95, h], [rr * 0.93, h - 0.05], [0, h - 0.06]]
    : [[0, 0], [rr * 0.72, 0], [rr * 0.74, 0.02], [rr * 0.92, h * 0.8], [rr * 1.05, h * 0.82], [rr * 1.06, h], [rr * 0.9, h], [rr * 0.86, h - 0.05], [0, h - 0.06]]
  const geo = lathe(pts, 14)
  geo.computeVertexNormals()
  return geo
}

/** Soil showing at the top of a training pot: a disc. */
export function potSoil (rr: number): BufferGeometry {
  const g = new CylinderGeometry(rr, rr, 0.01, 12, 1)
  return g
}

/** A tray of cuttings: a shallow black tray in cells, a cutting in each, two leaves at its tip. */
export function cuttingsTray (r: Rng, w: number, d: number): Array<Omit<Bit, 'm'> & { m: Matrix4 }> {
  const out: Bit[] = []
  out.push({ geo: new BoxGeometry(w, 0.1, d), m: at(0, 0.05, 0), color: new Color('#1d1c1b'), info: 'sashiki' })
  const soil = new PlaneGeometry(w - 0.04, d - 0.04)
  soil.rotateX(-Math.PI / 2)
  out.push({ geo: soil, m: at(0, 0.101, 0), color: new Color('#4c3a2c'), info: 'sashiki' })
  const nx = 7; const nz = 4
  for (let i = 0; i < nx; i++) {
    for (let k = 0; k < nz; k++) {
      if (r() < 0.12) { continue }
      const x = (i + 0.5) / nx * w - w / 2; const z = (k + 0.5) / nz * d - d / 2
      const hgt = rand(r, 0.09, 0.15)
      out.push({ geo: new CylinderGeometry(0.006, 0.008, hgt, 4), m: at(x, 0.1 + hgt / 2, z, 0, rand(r, -0.15, 0.15), rand(r, -0.15, 0.15)), color: new Color('#6a5040'), info: 'sashiki' })
      for (const s of [-1, 1]) {
        const leaf = new PlaneGeometry(0.045, 0.07)
        leaf.translate(0, 0.035, 0)
        out.push({ geo: leaf, m: at(x, 0.1 + hgt, z, rand(r, 0, 6.28), 0, s * 0.9), color: new Color(rand(r, 0, 1) < 0.5 ? '#5d8a3a' : '#6f9a44'), info: 'sashiki' })
      }
    }
  }
  return out
}

/** An air layer: a ball of sphagnum wrapped in clear plastic, tied at both ends, round a branch. */
export function airLayer (seed: number): BufferGeometry {
  const g = lump(1, 0.15, seed)
  g.scale(0.06, 0.085, 0.06)
  return g
}

/** A sheet of newspaper, opened out, a little cockled: off-white, with its columns of print as faint grey bands. */
export function newspaper (r: Rng, w: number, d: number): BufferGeometry {
  const g = new PlaneGeometry(w, d, 16, 10)
  g.rotateX(-Math.PI / 2)
  const p = g.getAttribute('position')
  const col = new Float32Array(p.count * 3)
  const paper = new Color('#d9d4c4'); const ink = new Color('#8a877e'); const c = new Color()
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i); const z = p.getZ(i)
    p.setY(i, 0.004 + 0.006 * Math.sin(x * 9 + z * 4) * rand(r, 0.5, 1))
    // Vertical columns of type, set in bands across the sheet; a masthead strip at one side.
    const u = (x / w + 0.5); const v = (z / d + 0.5)
    const column = Math.floor(u * 16) % 2 === 0 && v > 0.08 && v < 0.92
    const head = u > 0.86 && v > 0.1 && v < 0.5
    c.copy(paper).lerp(ink, head ? 0.55 : column ? 0.22 : 0.05)
    col.set([c.r, c.g, c.b], i * 3)
  }
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  return g
}

/** A tree's root mass, lifted out of its pot and combed out: a flat lump of soil and roots with fine roots trailing. */
export function rootMass (r: Rng, rr: number): Bit[] {
  const out: Bit[] = []
  const ball = lump(2, 0.22, 77)
  ball.scale(rr, rr * 0.38, rr * 0.85)
  ball.translate(0, rr * 0.2, 0)
  out.push({ geo: ball, m: new Matrix4(), color: new Color('#7a5a40'), info: 'nekiri' })
  for (let i = 0; i < 26; i++) {
    const a = rand(r, 0, Math.PI * 2)
    const len = rand(r, 0.5, 1.0) * rr
    const pts = [0, 0.5, 1].map(t => new Vector3(Math.cos(a) * (rr * 0.7 + len * t), rr * 0.15 - 0.08 * rr * t + rand(r, 0, 0.01), Math.sin(a) * (rr * 0.6 + len * t * 0.9)))
    out.push({ geo: tube(pts, t => 0.008 * (1 - 0.7 * t), 4), m: new Matrix4(), color: new Color('#b8925f'), info: 'nekiri' })
  }
  return out
}

/** A moss ball (苔玉 *kokedama*): a small tree's roots in a ball of clay wrapped in moss and tied with thread, on a shallow dish. */
export function mossBall (seed: number): Bit[] {
  const ball = lump(2, 0.12, seed)
  ball.scale(0.17, 0.15, 0.17)
  ball.translate(0, 0.18, 0)
  const dish = lathe([[0, 0], [0.22, 0], [0.26, 0.04], [0.25, 0.045], [0.2, 0.012], [0, 0.012]], 18)
  dish.computeVertexNormals()
  return [
    { geo: dish, m: new Matrix4(), color: new Color('#3c3a3c'), info: 'kokedama' },
    { geo: ball, m: new Matrix4(), color: new Color('#5f7d34'), info: 'kokedama' }
  ]
}

/** An accent planting (草物 *kusamono*): a clump of grass and a few small leaves in a shallow round pot. */
export function accentPlant (r: Rng, kind: 'grass' | 'fern'): Bit[] {
  const out: Bit[] = []
  const pot = lathe([[0, 0], [0.17, 0], [0.2, 0.08], [0.205, 0.1], [0.18, 0.1], [0.165, 0.03], [0, 0.03]], 18)
  pot.computeVertexNormals()
  out.push({ geo: pot, m: new Matrix4(), color: new Color(kind === 'grass' ? '#5b6d78' : '#8a6a52'), info: 'kusamono' })
  const n = kind === 'grass' ? 70 : 10
  for (let i = 0; i < n; i++) {
    const a = rand(r, 0, Math.PI * 2); const d = Math.sqrt(r()) * 0.08
    const len = kind === 'grass' ? rand(r, 0.24, 0.48) : rand(r, 0.12, 0.2)
    const blade = new BufferGeometry()
    const wdt = kind === 'grass' ? 0.012 : 0.05
    blade.setAttribute('position', new Float32BufferAttribute([-wdt, 0, 0, wdt, 0, 0, 0, len, 0], 3))
    blade.setAttribute('normal', new Float32BufferAttribute([0, 0.5, 1, 0, 0.5, 1, 0, 0.5, 1], 3))
    const lean = kind === 'grass' ? rand(r, 0.2, 0.75) : rand(r, 0.5, 1.1)
    out.push({ geo: blade, m: at(Math.cos(a) * d, 0.09, Math.sin(a) * d, a + Math.PI / 2, 0, 0).multiply(new Matrix4().makeRotationX(lean)), color: new Color(kind === 'grass' ? (r() < 0.5 ? '#7a9a48' : '#a4a85a') : '#4f7a3a'), info: 'kusamono' })
  }
  return out
}

/** A bag of akadama, its top rolled down (as potting.ts draws its own). */
export function soilBag (seed: number): BufferGeometry {
  const g = lump(2, 0.05, seed)
  const p = g.getAttribute('position')
  const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i); let y = p.getY(i); const z = p.getZ(i)
    y = Math.max(-0.95, y)
    x = x * (1 + 0.25 * (1 - Math.abs(y)))
    p.setXYZ(i, x * 0.32, (y + 0.95) * 0.3, z * 0.22)
    const band = y > -0.1 && y < 0.35
    const v = band ? [0.62, 0.14, 0.1] : [0.6, 0.5, 0.36]
    col.set(v.map(c => Math.pow(c, 2.2)), i * 3)
  }
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  return g
}

export { makeRng }
