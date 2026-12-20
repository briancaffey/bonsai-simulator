// The yard (裏庭): south of the court, east of the wing, and the north strip
// past z -12, closed toward the wood by a hedge and cut a little into the
// foot of the hill (landform.ts YARD). A working yard of about 1985, as such
// yards were: the Crown under a carport of scaffold pipe and corrugated iron
// that the owner put up himself, by a concrete drive-in down from the road;
// the truck's ruts along the lane to the workroom's doors; a drying pole
// with the day's washing, taken in when it rains or snows and before dark;
// a few rows of vegetables (daikon, negi and tied hakusai in the cold half
// of the year; tomatoes on bamboo, aubergines and negi in the warm); a heap
// of soil under a blue tarp held down with blocks and a tyre; a kanamemochi
// hedge clipped flat.
//
// What the real thing taught (photographs of farm carports of the period,
// and the trade's tables): scaffold pipe is 48.6 mm, galvanised, joined by
// bolted right-angle and swivel clamps; the posts stand in hollow concrete
// blocks or a dug footing filled with mortar; a mono-pitch roof falls about
// one in twelve to a half-round gutter of grey PVC; the corrugated sheets
// (76 mm pitch, 655 mm wide) run down the slope and overlap two and a half
// waves at the side, held to pipe purlins by hooked bolts with domed washers
// on the crests, and it is round those, at the cut edges and at the drip
// edge that the zinc goes first and rust runs down the sheet. Under the car
// the gravel is dark with old oil. The pipe ends wear yellow plastic caps.
//
// Cost (the HOUSE.md table: 10 to 15 draws): the steel (pipes, clamps,
// fixings, the drying stands), the sheets, the painted and plastic things
// (gutter, caps, poles, hoe, tyre), the concrete (feet, blocks, the
// drive-in), the hedge, the crops, the washing, the tarp, the soil ridges,
// the ground's wear and the north strip's path: eleven draws and one shadow
// caster for the carport. Everything shares its material with its kind.

import {
  Group, Mesh, MeshStandardMaterial, MeshBasicMaterial, DoubleSide, Vector3, Vector2, BufferGeometry, Float32BufferAttribute, CanvasTexture,
  SRGBColorSpace, BoxGeometry, TorusGeometry, IcosahedronGeometry, Shape, ShapeGeometry, Matrix4, Quaternion, Euler, type Material
} from 'three'
import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import { PLACES, PLOT_WALL, PARKED, COURT, inFootprint, type Rect } from './layout'
import type { Built } from './wing'
import type { Season } from './species'
import { heightAt, driveInAt, DRIVE_IN, SHELF } from './landform'
import { makeRng, rand, fbm3, noise3, smooth, lerp, clamp, type Rng } from './rng'
import { canvas, hedgeSurface, soilSurface, type RGB } from './textures'
import { surface as shelfSurface } from './surfaces'
import { weathered } from './precip'
import { easedBox } from './variationShapes'
import { lathe, tube } from './roomParts'
import { Bag, pipe, stub, sheet, backOf, lin, mixRGB, scaleRGB, type Paint } from './yardParts'
import { buildStripPath, stripPlants, intoApproach } from './kado'
import { YARD_NOW, POST_X, POST_Z, ROW_X, BEAM_Y, ROOF, WASH, VEG, TARP } from './yardPlan'
import { finish, type Steps } from './steps'

export { YARD_NOW }
const G = SHELF
/** Scaffold pipe: 48.6 mm across. */
const PR = 0.0608

export const YARD_PLACE: Rect = (PLACES.find(p => p.id === 'yard') as { boxes: Rect[] }).boxes[0] as Rect

export const YARD_FLOORS: Floor[] = []
export const YARD_WALLS: Wall[] = PLOT_WALL.hedge.map(([a, b]) => ({ a: [a[0], a[1]], b: [b[0], b[1]] }))
export const YARD_DOORS: DoorPlan[] = []
export const YARD_SOLIDS: Solid[] = [
  ...POST_Z.flatMap((z, i) => ROW_X[i]!.map(x => ({ x, z, r: 0.14 }))),
  { x: WASH.x, z: WASH.z0, r: 0.42 }, { x: WASH.x, z: WASH.z1, r: 0.42 },
  { x0: VEG.x0, x1: VEG.x1, z0: VEG.z0, z1: VEG.z1 },
  { x0: TARP.x0 - 0.2, x1: TARP.x1 + 0.2, z0: TARP.z0, z1: TARP.z1 + 0.2 }
]

// ---------------------------------------------------------------- colours

const ZINC = lin('#a7acaa'); const ZINC_DARK = lin('#7f8483'); const ZINC_WHITE = lin('#c9ccc6')
const RUST = lin('#7b4a2a'); const RUST_DARK = lin('#4e3324')
const YELLOW = lin('#d6ad1e'); const PVC = lin('#b9b6ac'); const PVC_DIRT = lin('#8a8778')

/** A pipe's colour along it: galvanised, mottled, rusting toward the ground and where water stands. */
const zincAt = (seed: number): Paint => (p) => {
  const n = noise3(p.x * 3.1, p.y * 3.1, p.z * 3.1, seed)
  const m = noise3(p.x * 0.7, p.y * 0.7, p.z * 0.7, seed + 3)
  let c = mixRGB(ZINC, ZINC_DARK, clamp(0.35 + 0.45 * m))
  c = mixRGB(c, ZINC_WHITE, clamp(n * 1.4 - 0.5) * 0.6)
  const low = 1 - smooth(G + 0.05, G + 0.8, p.y)
  c = mixRGB(c, RUST, clamp(low * (0.5 + 0.5 * n) + clamp(n - 0.62) * 1.2))
  return c
}

// ---------------------------------------------------------------- textures

/** The sheets as seen from above and below: each its own age of zinc, rust round the fixings and down from them, the drip edge, the laps. */
function sheetTexture (r: Rng, sheets: Array<{ x0: number, x1: number, age: number }>, fix: Array<[number, number]>): CanvasTexture {
  const W = 1024; const H = 512
  const { c, ctx } = canvas(W, H)
  const px = (x: number) => (x - ROOF.x0) / (ROOF.x1 - ROOF.x0) * W
  const pz = (z: number) => (z - ROOF.z0) / (ROOF.z1 - ROOF.z0) * H
  ctx.fillStyle = '#9da19f'; ctx.fillRect(0, 0, W, H)
  for (const s of sheets) {
    const a = s.age
    const base: [number, number, number] = [Math.round(lerp(178, 128, a)), Math.round(lerp(182, 131, a)), Math.round(lerp(180, 128, a))]
    ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`
    ctx.fillRect(px(s.x0), 0, px(s.x1) - px(s.x0), H)
    // The zinc's spangle and its dull patches: blotches of light and dark grey.
    for (let k = 0; k < 160; k++) {
      const x = rand(r, px(s.x0), px(s.x1)); const y = rand(r, 0, H); const rad = rand(r, 3, 22)
      const l = rand(r, -26, 22)
      ctx.fillStyle = `rgba(${base[0] + l},${base[1] + l},${base[2] + l},${rand(r, 0.15, 0.45)})`
      ctx.beginPath(); ctx.ellipse(x, y, rad * rand(r, 0.6, 1.6), rad, rand(r, 0, 3), 0, Math.PI * 2); ctx.fill()
    }
    // White rust in old sheets: pale bloom along the flutes.
    if (a > 0.5) {
      for (let k = 0; k < 40; k++) {
        const x = rand(r, px(s.x0), px(s.x1)); const y0 = rand(r, 0, H)
        ctx.fillStyle = `rgba(214,214,206,${rand(r, 0.08, 0.22)})`
        ctx.fillRect(x, y0, rand(r, 1, 4), rand(r, 20, 120))
      }
    }
    // The cut edge of a lap, where the zinc is thin: a line of rust down its length.
    ctx.fillStyle = `rgba(120,68,36,${0.12 + 0.35 * a})`
    ctx.fillRect(px(s.x1) - 2, 0, 3, H)
  }
  // Round each fixing, rust; and from it, a streak down the slope toward the low edge (z0, the top of the canvas).
  for (const [x, z] of fix) {
    const age = sheets.find(s => x >= s.x0 && x < s.x1)?.age ?? 0.5
    const X = px(x); const Y = pz(z)
    const g = ctx.createRadialGradient(X, Y, 0, X, Y, 7 + 6 * age)
    g.addColorStop(0, `rgba(96,52,26,${0.5 + 0.4 * age})`); g.addColorStop(1, 'rgba(110,60,30,0)')
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X, Y, 7 + 6 * age, 0, Math.PI * 2); ctx.fill()
    if (r() < 0.35 + 0.6 * age) {
      const len = rand(r, 25, 90) * (0.4 + age)
      const sg = ctx.createLinearGradient(X, Y, X, Y - len)
      sg.addColorStop(0, `rgba(118,66,32,${0.35 * age + 0.1})`); sg.addColorStop(1, 'rgba(118,66,32,0)')
      ctx.fillStyle = sg; ctx.fillRect(X - rand(r, 1, 3), Y - len, rand(r, 2, 6), len)
    }
  }
  // The drip edge: rust and dirt where the water leaves the sheet; moss in the laps' shadow at the low end.
  const dg = ctx.createLinearGradient(0, 0, 0, 40)
  dg.addColorStop(0, 'rgba(92,58,34,0.75)'); dg.addColorStop(1, 'rgba(92,58,34,0)')
  ctx.fillStyle = dg; ctx.fillRect(0, 0, W, 40)
  for (let k = 0; k < 120; k++) {
    ctx.fillStyle = `rgba(${rand(r, 60, 90)},${rand(r, 72, 96)},${rand(r, 40, 55)},${rand(r, 0.15, 0.4)})`
    ctx.beginPath(); ctx.ellipse(rand(r, 0, W), rand(r, 0, 26), rand(r, 2, 9), rand(r, 1, 4), 0, 0, Math.PI * 2); ctx.fill()
  }
  // Leaves and grit lodged against the purlins' lines, seen from above.
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

/**
 * The yard's ground as it is worn (a layer over the land's, in its own
 * triangles): packed earth along the lane and the truck's ruts, the
 * Crown's tracks out to the drive-in, the paths that are walked, the
 * trampled ground under the washing, the loose soil round the rows, the
 * splash at the downpipe and the gravel thrown out from the carport.
 */
function wearTexture (r: Rng, R: { x0: number, x1: number, z0: number, z1: number }): CanvasTexture {
  const W = 1024; const H = 1024
  const { c, ctx } = canvas(W, H)
  ctx.clearRect(0, 0, W, H)
  const sx = W / (R.x1 - R.x0); const sz = H / (R.z1 - R.z0)
  const P = (x: number, z: number): [number, number] => [(x - R.x0) * sx, (z - R.z0) * sz]
  const band = (pts: Array<[number, number]>, width: number, col: string, blur: number) => {
    ctx.filter = `blur(${blur}px)`
    ctx.strokeStyle = col; ctx.lineWidth = width * sx; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    ctx.beginPath()
    pts.forEach(([x, z], i) => { const [a, b] = P(x, z); if (i === 0) { ctx.moveTo(a, b) } else { ctx.lineTo(a, b) } })
    ctx.stroke()
    ctx.filter = 'none'
  }
  const blob = (x: number, z: number, rx: number, rz: number, col: string, blur: number) => {
    ctx.filter = `blur(${blur}px)`
    const [a, b] = P(x, z)
    ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(a, b, rx * sx, rz * sz, 0, 0, Math.PI * 2); ctx.fill()
    ctx.filter = 'none'
  }
  const wobble = (pts: Array<[number, number]>, amp: number) => {
    const out: Array<[number, number]> = []
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i] as [number, number]; const [bx, bz] = pts[i + 1] as [number, number]
      const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8))
      for (let k = 0; k < n; k++) {
        const t = k / n
        out.push([lerp(ax, bx, t) + amp * noise3(ax + t * 3, az, 1.3, 17), lerp(az, bz, t) + amp * noise3(az + t * 3, ax, 4.1, 19)])
      }
    }
    out.push(pts[pts.length - 1] as [number, number])
    return out
  }
  // The ground is never one colour: patches of thicker grass and moss, of bare earth, of plantain and clover, at every size.
  for (let k = 0; k < 900; k++) {
    const x = rand(r, R.x0, R.x1); const z = rand(r, R.z0, R.z1)
    const big = r() < 0.15
    const s = big ? rand(r, 1.2, 3.2) : rand(r, 0.2, 0.9)
    const kind = r()
    const col = kind < 0.4 ? `rgba(62,76,40,${rand(r, 0.12, 0.3)})` : kind < 0.75 ? `rgba(118,98,72,${rand(r, 0.1, 0.28)})` : `rgba(150,146,104,${rand(r, 0.08, 0.2)})`
    blob(x, z, s * rand(r, 0.6, 1.4), s * rand(r, 0.6, 1.4), col, big ? 10 : 3)
  }
  // The working ground: grass worn thin over the east yard, thickest by the carport and along the lane.
  blob(8, -41.5, 17, 6.5, 'rgba(126,108,82,0.38)', 26)
  blob(-6.5, -33, 4.5, 5, 'rgba(120,102,78,0.42)', 20)
  // The lane: a band of packed earth, two ruts in it, and the truck's turn in to its place.
  const lane: Array<[number, number]> = [[25, -38.4], [16, -38.6], [8, -38.3], [1, -37.6], [-3.2, -36.2], [-6.6, -33.9], [-8.4, -31.6]]
  band(wobble(lane, 0.25), 4.6, 'rgba(128,108,82,0.55)', 9)
  for (const off of [-1.45, 1.45]) {
    const rut = lane.map(([x, z], i) => {
      const [nx, nz] = lane[Math.min(lane.length - 1, i + 1)] as [number, number]; const [px_, pz_] = lane[Math.max(0, i - 1)] as [number, number]
      const dx = nx - px_; const dz = nz - pz_; const l = Math.hypot(dx, dz) || 1
      return [x - dz / l * off, z + dx / l * off] as [number, number]
    })
    band(wobble(rut, 0.12), 0.75, 'rgba(84,68,50,0.7)', 3)
    band(wobble(rut, 0.1), 0.35, 'rgba(70,56,42,0.55)', 1.5)
  }
  // The Crown's tracks from its place out to the drive-in's foot.
  for (const off of [-1.79, 1.79]) {
    band(wobble([[9, PARKED.crown.z + off], [18, PARKED.crown.z + off], [25, PARKED.crown.z + off * 1.05 + 0.4]], 0.06), 0.6, 'rgba(88,74,56,0.55)', 3)
  }
  // Paths that are walked: from the court's gate round the truck to the lane, to the washing, to the rows, up the north strip.
  const foot = 'rgba(112,94,70,0.6)'
  band(wobble([[-3.5, -28.2], [-1.6, -31], [-1.2, -34.6], [0.5, -37.2]], 0.3), 1.2, foot, 6)
  band(wobble([[-3.6, -28.2], [-5.8, -26.6], [-8.2, -24.5], [-8.6, -19.8], [-8.4, -15.6]], 0.3), 1.0, foot, 6)
  band(wobble([[0.5, -37.2], [-0.6, -40.4], [-2.9, -42.1], [-3.1, -48.7]], 0.25), 0.9, foot, 6)
  band(wobble([[0.5, -37.2], [10, -36.6], [19.5, -36.4], [21.6, -35.6], [21.8, -33]], 0.3), 1.0, foot, 6)
  band(wobble([[-11.6, -42.2], [-9.8, -40], [-6.5, -38.8]], 0.3), 0.9, foot, 6)
  // Under the washing, trampled bare along the pole.
  blob(WASH.x + 0.5, (WASH.z0 + WASH.z1) / 2, 1.3, 4.6, 'rgba(116,98,74,0.55)', 10)
  // Round the rows: loose dark soil, worked; the furrows' paths trodden.
  blob((VEG.x0 + VEG.x1) / 2, (VEG.z0 + VEG.z1) / 2, (VEG.x1 - VEG.x0) / 2 + 0.6, (VEG.z1 - VEG.z0) / 2 + 0.45, 'rgba(78,62,46,0.85)', 6)
  // The tarp's heap: soil spilled at its foot.
  blob((TARP.x0 + TARP.x1) / 2 + 0.6, TARP.z1 + 0.2, 1.8, 0.9, 'rgba(92,70,50,0.6)', 7)
  // The downpipe's outlet: a dark splash, pebbles washed out; the drip under the gutter's low corner.
  blob(7.0, -49.55, 0.6, 0.45, 'rgba(52,44,36,0.75)', 4)
  // Gravel thrown out from the carport's floor into the lane and onto the drive-in's foot.
  ctx.filter = 'none'
  for (let k = 0; k < 2600; k++) {
    const x = rand(r, 5.5, 25); const z = rand(r, -49.5, -39)
    const inside = x > ROOF.x0 + 0.2 && x < ROOF.x1 && z > -48.4 && z < -40.8
    if (inside && r() < 0.8) { continue }
    const d = Math.max(ROOF.x0 - x, x - ROOF.x1, -48.4 - z, z + 40.8, 0)
    if (r() > Math.exp(-d * 0.9)) { continue }
    const [a, b] = P(x, z)
    const l = rand(r, 130, 200)
    ctx.fillStyle = `rgba(${l},${l - 4},${l - 12},${rand(r, 0.5, 0.95)})`
    ctx.fillRect(a, b, rand(r, 1, 2.6), rand(r, 1, 2.6))
  }
  // Grit and small stones in the worn ground, only where it is worn.
  ctx.globalCompositeOperation = 'source-atop'
  for (let k = 0; k < 9000; k++) {
    const l = r() < 0.5 ? rand(r, 140, 175) : rand(r, 50, 75)
    ctx.fillStyle = `rgba(${l},${l - 8},${l - 18},${rand(r, 0.25, 0.6)})`
    ctx.fillRect(rand(r, 0, W), rand(r, 0, H), rand(r, 1, 2.2), rand(r, 1, 2.2))
  }
  ctx.globalCompositeOperation = 'source-over'
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

// ---------------------------------------------------------------- the build

export function * buildYardSteps (kit: HouseKit): Steps<Built> {
  const g = new Group()
  g.userData.info = 'yard'
  g.userData.ownShadow = true
  const { keep } = kit
  const r = makeRng(kit.seed + 1300)
  const add = (geo: BufferGeometry, mat: Material, info: string, o: { cast?: boolean, receive?: boolean, order?: number } = {}) => {
    const m = new Mesh(keep(geo), mat)
    m.castShadow = !!o.cast; m.receiveShadow = o.receive ?? true
    m.userData.info = info
    if (o.order) { m.renderOrder = o.order }
    g.add(m)
    return m
  }
  /** A material outside: wet in rain, white in snow where it faces up. */
  const outside = <T extends Material>(m: T, o: { snow?: number, wet?: number } = {}): T => { if (!m.userData.weathered) { weathered(m, o); m.userData.weathered = true } return m }

  const steel = keep(outside(new MeshStandardMaterial({ vertexColors: true, metalness: 0.65, roughness: 0.48 }), { snow: 0.4 }))
  const painted = keep(outside(new MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.62 }), { snow: 0.6 }))
  const concrete = outside(shelfSurface('concrete', { seed: 41, age: 0.8, mapping: 'box' }))

  const steelBag = new Bag(); const paintBag = new Bag(); const concreteBag = new Bag(); const driveBag = new Bag()

  // ------------------------------------------------------------ the carport
  {
    const gy = (x: number, z: number) => heightAt(x, z)
    const zLo = POST_Z[0]; const zHi = POST_Z[1]
    /** The beams' centres, clamped to the posts' inner sides. */
    const beamZ = { lo: zLo + 2 * PR, hi: zHi - 2 * PR }
    /** The rafters' centres over a z: on the beams, falling with them. */
    const rafterY = (z: number) => lerp(BEAM_Y.lo, BEAM_Y.hi, (z - beamZ.lo) / (beamZ.hi - beamZ.lo)) + 2 * PR
    const purlinZ = [-48.35, -46.42, -44.5, -42.58, -40.66]
    const purlinY = (z: number) => rafterY(z) + 2 * PR
    /** The sheets' underside over a z. */
    const roofY = (z: number) => purlinY(z) + PR
    const clamps: Array<{ a: Vector3, da: Vector3, b: Vector3, db: Vector3 }> = []
    const caps: Array<{ p: Vector3, d: Vector3 }> = []
    const X = new Vector3(1, 0, 0); const Y = new Vector3(0, 1, 0); const Z = new Vector3(0, 0, 1)
    const run = (a: Vector3, b: Vector3, seed: number, capA = true, capB = true) => {
      steelBag.add('carport', pipe(a, b, PR, 8), zincAt(seed))
      const d = b.clone().sub(a).normalize()
      if (capA) { caps.push({ p: a, d: d.clone().negate() }) }
      if (capB) { caps.push({ p: b, d }) }
    }
    // Posts, beams, rafters, purlins.
    POST_Z.forEach((z, zi) => {
      const by = zi === 0 ? BEAM_Y.lo : BEAM_Y.hi
      for (const [xi, x] of ROW_X[zi]!.entries()) {
        run(new Vector3(x, gy(x, z) - 0.3, z), new Vector3(x, by + 0.3, z), 10 + xi + zi * 4, false, true)
        clamps.push({ a: new Vector3(x, by, z), da: Y, b: new Vector3(x, by, zi === 0 ? beamZ.lo : beamZ.hi), db: X })
      }
      const bz = zi === 0 ? beamZ.lo : beamZ.hi
      run(new Vector3(ROOF.x0 + 0.05, by, bz), new Vector3(ROOF.x1 - 0.1, by, bz), 30 + zi)
    })
    for (const x of POST_X) {
      const rx = x + 2 * PR
      const z0 = ROOF.z0 + 0.15; const z1 = ROOF.z1 - 0.1
      run(new Vector3(rx, rafterY(z0), z0), new Vector3(rx, rafterY(z1), z1), 40 + x)
      clamps.push({ a: new Vector3(x, BEAM_Y.lo, beamZ.lo), da: X, b: new Vector3(rx, rafterY(beamZ.lo), beamZ.lo), db: Z })
      clamps.push({ a: new Vector3(x, BEAM_Y.hi, beamZ.hi), da: X, b: new Vector3(rx, rafterY(beamZ.hi), beamZ.hi), db: Z })
      for (const pz of purlinZ) { clamps.push({ a: new Vector3(rx, rafterY(pz), pz), da: Z, b: new Vector3(rx, purlinY(pz), pz), db: X }) }
    }
    for (const [i, pz] of purlinZ.entries()) { run(new Vector3(ROOF.x0 + 0.12, purlinY(pz), pz), new Vector3(ROOF.x1 - 0.05, purlinY(pz), pz), 50 + i) }
    // Knee braces from each post to its beam, and at the end posts across to the rafter; one long diagonal across the back.
    POST_Z.forEach((z, zi) => {
      const by = zi === 0 ? BEAM_Y.lo : BEAM_Y.hi
      const bz = zi === 0 ? beamZ.lo : beamZ.hi
      const side = zi === 0 ? -1 : 1
      const xs = ROW_X[zi]!
      xs.forEach((x, xi) => {
        for (const dir of [-1, 1]) {
          // The lane side's last post braces the beam both ways: the beam runs on past it to the roof's end.
          if ((xi === 0 && dir < 0) || (xi === xs.length - 1 && dir > 0 && zi === 0)) { continue }
          const a = new Vector3(x, by - 1.15, z + side * 2 * PR); const b = new Vector3(x + dir * 1.15, by - 0.02, bz + side * 4 * PR)
          run(a, b, 60 + xi * 2 + dir, true, true)
          clamps.push({ a: new Vector3(x, a.y, z), da: Y, b: a, db: b.clone().sub(a).normalize() })
          clamps.push({ a: new Vector3(b.x, by, bz), da: X, b, db: a.clone().sub(b).normalize() })
        }
      })
    })
    for (const x of [POST_X[0], POST_X[POST_X.length - 1]] as number[]) {
      for (const [zi, z] of POST_Z.entries()) {
        if (!(ROW_X[zi] as readonly number[]).includes(x)) { continue }
        const by = zi === 0 ? BEAM_Y.lo : BEAM_Y.hi
        const dir = zi === 0 ? 1 : -1
        const a = new Vector3(x - 2 * PR, by - 1.2, z); const bz = z + dir * 1.25; const b = new Vector3(x + 2 * PR - 2 * PR, rafterY(bz) - 2 * PR, bz)
        run(a, b, 70 + zi, true, true)
        clamps.push({ a: new Vector3(x, a.y, z), da: Y, b: a, db: b.clone().sub(a).normalize() })
      }
    }
    {
      const x = POST_X[0] - 2 * PR
      const a = new Vector3(x, gy(x, zLo) + 0.55, zLo + 0.15); const b = new Vector3(x, BEAM_Y.hi - 0.35, zHi - 0.15)
      run(a, b, 80)
      clamps.push({ a: new Vector3(POST_X[0], a.y, zLo), da: Y, b: a, db: b.clone().sub(a).normalize() }, { a: new Vector3(POST_X[0], b.y, zHi), da: Y, b, db: a.clone().sub(b).normalize() })
    }
    // The clamps: a band round each pipe, the plate between, a bolt and its nut; duller than the pipe, rust at the bolt.
    const clampPaint: Paint = (p) => {
      const n = noise3(p.x * 9, p.y * 9, p.z * 9, 4)
      return mixRGB(mixRGB(ZINC_DARK, ZINC, 0.35 + 0.3 * n), RUST, clamp(0.25 + 0.5 * n))
    }
    for (const c of clamps) {
      const mid = c.a.clone().add(c.b).multiplyScalar(0.5)
      steelBag.add('carport', stub(c.a, c.da, PR * 1.42, 0.13, 8), clampPaint)
      steelBag.add('carport', stub(c.b, c.db, PR * 1.42, 0.13, 8), clampPaint)
      const across = c.da.clone().cross(c.db)
      if (across.lengthSq() < 1e-6) { across.copy(c.da).cross(Y) }
      across.normalize()
      steelBag.add('carport', stub(mid, c.b.clone().sub(c.a), PR * 0.9, c.a.distanceTo(c.b) + 0.02, 6), clampPaint)
      const bolt = mid.clone().addScaledVector(across, PR * 1.6)
      steelBag.add('carport', stub(bolt, across, 0.026, 0.12, 6), (p) => mixRGB(RUST, RUST_DARK, 0.4 + 0.3 * noise3(p.x * 20, p.y * 20, p.z * 20, 9)))
    }
    // The yellow caps on the pipe ends; two have gone, and the pipe shows dark inside.
    caps.forEach((c, i) => {
      if (i % 11 === 5) {
        paintBag.add('carport', stub(c.p.clone().addScaledVector(c.d, 0.002), c.d, PR * 0.86, 0.004, 8), lin('#161514'))
        return
      }
      const col = i % 13 === 7 ? lin('#262422') : mixRGB(YELLOW, lin('#b49a5a'), rand(r, 0, 0.5))
      paintBag.add('carport', stub(c.p.clone().addScaledVector(c.d, 0.035), c.d, PR * 1.18, 0.075, 8, PR * 1.1), col)
    })

    // The sheets: eleven of them, each 655 mm wide, overlapping two and a half waves; one newer than the rest.
    const P = 0.19; const D = 0.045; const SW = 1.64; const LAP = 2.5 * P
    const sheets: Array<{ x0: number, x1: number, age: number }> = []
    const fix: Array<[number, number]> = []
    let x0 = ROOF.x0
    let k = 0
    const sheetParts: BufferGeometry[] = []
    while (x0 < ROOF.x1 - 0.3) {
      const x1 = Math.min(ROOF.x1, x0 + SW)
      const age = k === 6 ? 0.15 : clamp(0.55 + rand(r, -0.25, 0.4))
      sheets.push({ x0, x1, age })
      const lift = (k % 2) * 0.014
      const cols = Math.max(4, Math.round((x1 - x0) / P * 6))
      const rows: Vector3[][] = []
      const along = 14
      for (let i = 0; i <= along; i++) {
        const z = lerp(ROOF.z0, ROOF.z1, i / along)
        const row: Vector3[] = []
        for (let j = 0; j <= cols; j++) {
          const x = lerp(x0, x1, j / cols)
          const wave = D * 0.5 * (1 - Math.cos((x - x0) / P * Math.PI * 2))
          // A sheet is not flat: it sags a little between purlins, and its free edges lift.
          const sag = -0.012 * Math.abs(Math.sin((z - ROOF.z0) / 1.92 * Math.PI))
          const edge = 0.02 * (1 - smooth(0, 0.35, x1 - x)) * smooth(-48.4, -48.72, z)
          row.push(new Vector3(x, roofY(z) + wave + lift + sag + edge, z))
        }
        rows.push(row)
      }
      sheetParts.push(sheet(rows, (_i, _j, p) => [(p.x - ROOF.x0) / (ROOF.x1 - ROOF.x0), (p.z - ROOF.z0) / (ROOF.z1 - ROOF.z0)]))
      // Hooked bolts through the crests, three to a sheet on each purlin; their domed washers.
      for (const pz of purlinZ) {
        for (const f of [0.18, 0.52, 0.86]) {
          const cx = x0 + Math.round(((x1 - x0) * f) / P) * P + P / 2
          if (cx > x1 - 0.05) { continue }
          fix.push([cx, pz])
          const top = roofY(pz) + D + lift + 0.004
          steelBag.add('carport', lathe([[0, 0.022], [0.025, 0.014], [0.034, 0]], 6).translate(cx, top, pz), (p) => mixRGB(RUST, ZINC_DARK, 0.2 + 0.5 * clamp(noise3(p.x * 30, 0, p.z * 30, 3) + 0.3)))
        }
      }
      if (x1 >= ROOF.x1) { break }
      x0 = x1 - LAP
      k++
    }
    const sheetTex = keep(sheetTexture(r, sheets, fix))
    const sheetMat = keep(outside(new MeshStandardMaterial({ map: sheetTex, metalness: 0.55, roughness: 0.52, side: DoubleSide }), { snow: 1, wet: 0.6 }))
    {
      const geo = new BufferGeometry()
      const all = sheetParts.map(s => s.index ? s.toNonIndexed() : s)
      let n = 0
      for (const s of all) { n += s.getAttribute('position').count }
      const pos = new Float32Array(n * 3); const nor = new Float32Array(n * 3); const uv = new Float32Array(n * 2)
      let o = 0
      for (const s of all) {
        const c = s.getAttribute('position').count
        pos.set(s.getAttribute('position').array as Float32Array, o * 3); nor.set(s.getAttribute('normal').array as Float32Array, o * 3); uv.set(s.getAttribute('uv').array as Float32Array, o * 2)
        o += c
        s.dispose()
      }
      for (const s of sheetParts) { s.dispose() }
      geo.setAttribute('position', new Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
      add(geo, sheetMat, 'carport')
    }

    // The gutter: half-round grey PVC on hangers under the low edge, falling to the back; its downpipe down the back post.
    {
      const gz = ROOF.z0 - 0.06; const R = 0.13
      const yAt = (x: number) => roofY(ROOF.z0) - 0.2 - 0.04 * (x - ROOF.x0) / (ROOF.x1 - ROOF.x0) * -1 - 0.04
      const rows: Vector3[][] = []
      for (let i = 0; i <= 24; i++) {
        const x = lerp(ROOF.x0 - 0.05, ROOF.x1 + 0.05, i / 24)
        const row: Vector3[] = []
        for (let j = 0; j <= 10; j++) {
          const a = Math.PI * (j / 10)
          row.push(new Vector3(x, yAt(x) - Math.sin(a) * R, gz + Math.cos(a) * R))
        }
        // The rolled lips.
        rows.push(row)
      }
      const gutPaint: Paint = (p) => mixRGB(PVC, PVC_DIRT, clamp(0.3 + 0.6 * noise3(p.x * 2, p.y * 4, p.z * 2, 5)) * (p.y < yAt(p.x) - R * 0.6 ? 1 : 0.4))
      const gutter = sheet(rows)
      paintBag.add('toi', gutter, gutPaint)
      const back = gutter.clone()
      const bn = back.getAttribute('normal')
      for (let i = 0; i < bn.count; i++) { bn.setXYZ(i, -bn.getX(i), -bn.getY(i), -bn.getZ(i)) }
      const bi = back.index?.array as ArrayLike<number>
      const flipped: number[] = []
      for (let i = 0; i < bi.length; i += 3) { flipped.push(bi[i] as number, bi[i + 2] as number, bi[i + 1] as number) }
      back.setIndex(flipped)
      paintBag.add('toi', back, gutPaint)
      for (const end of [ROOF.x0 - 0.05, ROOF.x1 + 0.05]) {
        paintBag.add('toi', stub(new Vector3(end, yAt(end) - R * 0.5, gz), X, R * 0.98, 0.02, 10), PVC)
      }
      for (const lip of [-1, 1]) { paintBag.add('toi', pipe(new Vector3(ROOF.x0 - 0.05, yAt(ROOF.x0), gz + lip * R), new Vector3(ROOF.x1 + 0.05, yAt(ROOF.x1), gz + lip * R), 0.016, 5), PVC) }
      // Hangers: a strap from the purlin over the lips, every 60 cm.
      for (let x = ROOF.x0 + 0.4; x < ROOF.x1; x += 1.5) {
        const y = yAt(x)
        steelBag.add('toi', tube([new Vector3(x, purlinY(-48.35) - 0.02, -48.35), new Vector3(x, y + 0.04, gz + R), new Vector3(x, y, gz + R)], () => 0.012, 4), clampPaint)
        const strap: Vector3[] = []
        for (let j = 0; j <= 8; j++) { const a = Math.PI * j / 8; strap.push(new Vector3(x, y - Math.sin(a) * (R + 0.012), gz + Math.cos(a) * (R + 0.012))) }
        steelBag.add('toi', tube(strap, () => 0.01, 4), clampPaint)
      }
      // The downpipe: out of the gutter's back end, down beside the back post, a shoe turned out onto a splash stone.
      const dx = ROOF.x0 + 0.35; const dz = gz
      const top = yAt(dx) - R * 0.8
      const foot = gy(dx, dz - 0.55) + 0.18
      const path = [new Vector3(dx, top, dz), new Vector3(dx, top - 0.35, dz - 0.08), new Vector3(dx, foot + 0.35, dz - 0.08), new Vector3(dx, foot + 0.12, dz - 0.2), new Vector3(dx, foot, dz - 0.55)]
      paintBag.add('tatedoi', tube(path, () => 0.075, 10), (p) => mixRGB(PVC, lin('#5e6a44'), clamp((foot + 0.6 - p.y) * 1.4) * 0.6))
      for (const y of [foot + 1.2, top - 1.6]) {
        steelBag.add('tatedoi', tube([new Vector3(dx, y, dz - 0.08), new Vector3(POST_X[0], y, zLo)], () => 0.012, 4), clampPaint)
      }
      concreteBag.add('tatedoi', easedBox(0.55, 0.08, 0.75, { lod: 'far', r: 0.02, seed: 7 }) as BufferGeometry, [1, 1, 1], new Matrix4().makeTranslation(dx, gy(dx, dz - 0.6) + 0.02, dz - 0.6))
    }

    // The feet: each post stood in a hollow concrete block sunk to its top, mortar packed round the pipe.
    POST_Z.forEach((z, zi) => {
      ROW_X[zi]!.forEach((x, i) => {
        const y = gy(x, z)
        const rot = new Matrix4().makeRotationY(rand(r, -0.06, 0.06) + (i % 2 ? Math.PI / 2 : 0))
        concreteBag.add('carport', easedBox(0.975, 0.375, 0.475, { lod: 'far', r: 0.02, seed: 20 + i, wear: 0.7 }) as BufferGeometry, [1, 1, 1], new Matrix4().makeTranslation(x, y - 0.12, z).multiply(rot))
        concreteBag.add('carport', lathe([[0, 0.1], [PR + 0.012, 0.1], [0.16, 0.03], [0.2, 0]], 10).translate(x, y + 0.065, z), [1, 1, 1])
      })
    })

    // The sun's shadow: the roof and the frame as one coarse caster, drawn only into the shadow map.
    {
      const parts: BufferGeometry[] = []
      const slab = new BufferGeometry()
      const y0 = roofY(ROOF.z0) + 0.03; const y1 = roofY(ROOF.z1) + 0.03
      slab.setAttribute('position', new Float32BufferAttribute([ROOF.x0, y0, ROOF.z0, ROOF.x1, y0, ROOF.z0, ROOF.x1, y1, ROOF.z1, ROOF.x0, y0, ROOF.z0, ROOF.x1, y1, ROOF.z1, ROOF.x0, y1, ROOF.z1], 3))
      slab.computeVertexNormals()
      parts.push(slab)
      POST_Z.forEach((z, zi) => {
        const by = zi === 0 ? BEAM_Y.lo : BEAM_Y.hi
        for (const x of ROW_X[zi]!) { parts.push(new BoxGeometry(0.12, by - G, 0.12).toNonIndexed().translate(x, (by + G) / 2, z)) }
        parts.push(new BoxGeometry(ROOF.x1 - ROOF.x0, 0.12, 0.12).toNonIndexed().translate((ROOF.x0 + ROOF.x1) / 2, by, z))
      })
      let n = 0
      for (const p of parts) { n += p.getAttribute('position').count }
      const pos = new Float32Array(n * 3)
      let o = 0
      for (const p of parts) { pos.set(p.getAttribute('position').array as Float32Array, o * 3); o += p.getAttribute('position').count; p.dispose() }
      const cg = keep(new BufferGeometry())
      cg.setAttribute('position', new Float32BufferAttribute(pos, 3))
      cg.computeVertexNormals()
      const caster = new Mesh(cg, keep(new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide })))
      caster.layers.set(1)
      caster.castShadow = true; caster.receiveShadow = false
      caster.raycast = () => {}
      caster.userData.info = 'carport'
      g.add(caster)
    }
  }

  yield
  // ------------------------------------------------------------ the drive-in
  // A slab of concrete from the gutter down to the yard, on the land as graded (landform.ts DRIVE_IN): its edge
  // stands a little proud of the ground at the sides and the foot.
  {
    const D = DRIVE_IN
    /** The x on a line of z where the drive-in is `t` of the way up. */
    const xAt = (t: number, z: number) => {
      let lo = D.foot - 3; let hi = 42
      for (let i = 0; i < 26; i++) {
        const m = (lo + hi) / 2
        const di = driveInAt(m, z)
        const tm = di ? di.t : (m < D.foot ? 0 : 1)
        const below = t <= 0 ? m < D.foot + t * 3 : tm < t
        if (below) { lo = m } else { hi = m }
      }
      return (lo + hi) / 2
    }
    const NT = 26; const NZ = 18
    const top: Vector3[][] = []
    for (let i = 0; i <= NT; i++) {
      const t = i === 0 ? -0.025 : (i - 1) / (NT - 1)
      const w = Math.max(0, t) ** 2
      const lo = lerp(D.z0, D.mouth[0], w) + 0.08; const hi = lerp(D.z1, D.mouth[1], w) - 0.08
      const row: Vector3[] = []
      for (let j = 0; j <= NZ; j++) {
        const z = lerp(lo, hi, j / NZ)
        const x = i === 0 ? D.foot - 0.25 : xAt(t, z)
        const di = driveInAt(x, z)
        row.push(new Vector3(x, Math.max(di ? di.y : G, heightAt(x, z)) + 0.1, z))
      }
      top.push(row)
    }
    // Rows run up the slope and across it: turned to face the sky.
    const slab = backOf(sheet(top))
    driveBag.add('driveIn', slab, [1, 1, 1])
    // Its edges: a face down into the ground along both sides and the foot.
    const skirt = (line: Vector3[]) => {
      const rows = [line, line.map(p => new Vector3(p.x, p.y - 0.3, p.z))]
      const face = sheet(rows)
      driveBag.add('driveIn', face, [1, 1, 1]); driveBag.add('driveIn', backOf(face), [1, 1, 1])
    }
    skirt(top.map(row => row[0] as Vector3).reverse())
    skirt(top.map(row => row[row.length - 1] as Vector3))
    skirt((top[0] as Vector3[]).slice())
  }

  yield
  // ------------------------------------------------------------ the drying pole
  {
    const poleY = G + WASH.y + 3.0
    // Two stands: a round concrete base, a painted pipe post, an arm at the top with two hooks for the poles.
    const blue = lin('#6f8fa3')
    for (const z of [WASH.z0, WASH.z1]) {
      const y = heightAt(WASH.x, z)
      concreteBag.add('monohoshi', lathe([[0, 0.42], [0.36, 0.42], [0.42, 0.32], [0.46, 0.0], [0, 0]], 14).translate(WASH.x, y - 0.05, z), [1, 1, 1])
      paintBag.add('monohoshi', pipe(new Vector3(WASH.x, y + 0.3, z), new Vector3(WASH.x, poleY + 0.25, z), 0.065, 8), (p) => mixRGB(blue, RUST, clamp((y + 0.9 - p.y) * 0.8) * 0.6 + clamp(noise3(p.x * 9, p.y * 9, p.z * 9, 2) - 0.55)))
      paintBag.add('monohoshi', pipe(new Vector3(WASH.x - 0.9, poleY + 0.18, z), new Vector3(WASH.x + 0.9, poleY + 0.18, z), 0.045, 6), blue)
      for (const s of [-0.7, 0.7]) {
        paintBag.add('monohoshi', tube([new Vector3(WASH.x + s, poleY + 0.18, z), new Vector3(WASH.x + s, poleY + 0.05, z), new Vector3(WASH.x + s + Math.sign(s) * 0.1, poleY, z), new Vector3(WASH.x + s + Math.sign(s) * 0.12, poleY + 0.1, z)], () => 0.016, 5), blue)
      }
    }
    // The poles: steel sleeved in green PVC, a little longer than the stands are apart; the second one empty.
    const green = lin('#4f7b5a')
    for (const s of [-0.7, 0.7]) {
      const x = WASH.x + s + Math.sign(s) * 0.09
      paintBag.add('monohoshi', pipe(new Vector3(x, poleY + 0.05, WASH.z0 + 0.7), new Vector3(x, poleY + 0.05, WASH.z1 - 0.5), 0.07, 8), (p) => mixRGB(green, lin('#7d917a'), 0.3 + 0.3 * noise3(p.z * 0.8, 0, 0, 6)))
      paintBag.add('monohoshi', stub(new Vector3(x, poleY + 0.05, WASH.z0 + 0.72), new Vector3(0, 0, 1), 0.074, 0.05, 8), lin('#2c3a30'))
      paintBag.add('monohoshi', stub(new Vector3(x, poleY + 0.05, WASH.z1 - 0.52), new Vector3(0, 0, -1), 0.074, 0.05, 8), lin('#2c3a30'))
    }
  }

  yield
  // ------------------------------------------------------------ the washing
  const clothBag = new Bag()
  {
    const x = WASH.x - 0.7 - 0.09
    const poleY = G + WASH.y + 3.0 + 0.05
    const hang = (z: number) => new Vector3(x, poleY, z)
    // A towel over the pole: folded in half, the two halves not quite even.
    const towel = (z: number, w: number, len: number, col: RGB, stripe?: RGB) => {
      const rows: Vector3[][] = []
      const n = 14
      for (let i = 0; i <= n; i++) {
        const v = lerp(-len, len * 0.92, i / n)
        const row: Vector3[] = []
        for (let j = 0; j <= 6; j++) {
          const u = lerp(-w / 2, w / 2, j / 6)
          const a = clamp(Math.abs(v) / 0.12)
          const over = 0.075 * Math.sign(v) * Math.sin(a * Math.PI / 2)
          const y = Math.abs(v) < 0.12 ? poleY + 0.075 * Math.cos(v / 0.12 * Math.PI / 2) : poleY - (Math.abs(v) - 0.12)
          const fold = 0.025 * Math.sin(u * 7 + v * 2) * smooth(0.2, 0.8, Math.abs(v))
          row.push(new Vector3(x + over + fold, y, z + u + 0.02 * Math.sin(v * 3)))
        }
        rows.push(row)
      }
      const geo = sheet(rows)
      clothBag.add('sentakumono', geo, (p) => {
        const sh = 0.85 + 0.15 * noise3(p.y * 6, p.z * 6, 0, 3)
        const c = stripe && Math.abs(p.y - (poleY - len * 0.75)) < 0.07 ? stripe : col
        return scaleRGB(c, sh)
      })
    }
    // A garment on a wire hanger, its face along the pole: from an outline, a little full and creased.
    const onHanger = (z: number, outline: Array<[number, number]>, col: RGB, depth = 0.05, rot = 0) => {
      const s = new Shape()
      outline.forEach(([u, v], i) => { if (i === 0) { s.moveTo(u, v) } else { s.lineTo(u, v) } })
      const geo = new ShapeGeometry(s, 4)
      const pos = geo.getAttribute('position')
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i); const v = pos.getY(i)
        pos.setXYZ(i, x + depth * Math.cos(u * 2.2) * (0.6 + 0.4 * Math.sin(v * 5)) + 0.02 * Math.sin(v * 9 + u * 4), poleY - 0.32 + v, z + u)
      }
      geo.computeVertexNormals()
      if (rot) { geo.translate(-x, 0, -z).rotateX(rot).translate(x, 0, z) }
      clothBag.add('sentakumono', geo, (p) => scaleRGB(col, 0.86 + 0.14 * noise3(p.y * 5, p.z * 5, 1, 7)))
      const back = geo.clone()
      const idx = back.index?.array as ArrayLike<number> | undefined
      if (idx) { const f: number[] = []; for (let i = 0; i < idx.length; i += 3) { f.push(idx[i] as number, idx[i + 2] as number, idx[i + 1] as number) } back.setIndex(f) }
      const bn = back.getAttribute('normal'); for (let i = 0; i < bn.count; i++) { bn.setXYZ(i, -bn.getX(i), -bn.getY(i), -bn.getZ(i)) }
      clothBag.add('sentakumono', back, (p) => scaleRGB(col, 0.8 + 0.14 * noise3(p.y * 5, p.z * 5, 1, 7)))
      // The hanger: a hook over the pole and the shoulders' wire.
      const h = hang(z)
      clothBag.add('sentakumono', tube([new Vector3(x, poleY - 0.32, z - 0.5), new Vector3(x, poleY - 0.18, z), new Vector3(x, poleY - 0.32, z + 0.5)], () => 0.01, 4), lin('#c9c9c4'))
      clothBag.add('sentakumono', tube([new Vector3(x, poleY - 0.18, z), new Vector3(x, h.y + 0.02, z), new Vector3(x + 0.07, h.y + 0.1, z), new Vector3(x + 0.12, h.y + 0.04, z)], () => 0.01, 4), lin('#c9c9c4'))
    }
    const shirt: Array<[number, number]> = [[-0.5, 0.02], [-0.18, 0.12], [0, 0.06], [0.18, 0.12], [0.5, 0.02], [0.92, -0.55], [0.7, -0.75], [0.48, -0.45], [0.46, -1.7], [-0.46, -1.72], [-0.48, -0.45], [-0.7, -0.75], [-0.92, -0.55]]
    const trousers: Array<[number, number]> = [[-0.46, 0], [0.46, 0], [0.5, -2.35], [0.08, -2.4], [0.02, -0.8], [-0.04, -0.8], [-0.1, -2.4], [-0.52, -2.35]]
    const apron: Array<[number, number]> = [[-0.42, 0.04], [0, 0.1], [0.42, 0.04], [0.7, -0.4], [0.96, -1.2], [0.62, -1.3], [0.55, -2.05], [-0.55, -2.05], [-0.62, -1.3], [-0.96, -1.2], [-0.7, -0.4]]
    towel(-15.9, 0.85, 1.05, lin('#e9e6dc'), lin('#6f8fb8'))
    onHanger(-17.4, shirt, lin('#e8e6e0'))
    onHanger(-18.8, shirt, lin('#8d8a74'), 0.06)
    onHanger(-20.3, trousers, lin('#6f6a54'), 0.04)
    towel(-21.65, 0.85, 1.0, lin('#d8cfb0'))
    onHanger(-22.9, apron, lin('#f0efe8'), 0.05)
    // A square pinch hanger: work gloves, socks and two handkerchiefs on its pegs.
    {
      const z0 = -24.1; const cx = x; const y0 = poleY - 0.55
      const frame = [new Vector3(cx, y0, z0 - 0.6), new Vector3(cx, y0, z0 + 0.6)]
      clothBag.add('sentakumono', pipe(frame[0] as Vector3, frame[1] as Vector3, 0.02, 5), lin('#b8c9d6'))
      clothBag.add('sentakumono', tube([new Vector3(cx, y0, z0 - 0.5), new Vector3(cx, poleY - 0.1, z0), new Vector3(cx, y0, z0 + 0.5)], () => 0.01, 4), lin('#b8c9d6'))
      clothBag.add('sentakumono', tube([new Vector3(cx, poleY - 0.1, z0), new Vector3(cx, poleY + 0.06, z0), new Vector3(cx + 0.09, poleY + 0.1, z0)], () => 0.012, 4), lin('#b8c9d6'))
      const items: Array<[number, number, number, RGB]> = [[-0.48, 0.22, 0.5, lin('#ece7d8')], [-0.2, 0.2, 0.45, lin('#ece7d8')], [0.08, 0.16, 0.55, lin('#3c3c44')], [0.28, 0.16, 0.55, lin('#3c3c44')], [0.5, 0.26, 0.4, lin('#d8d0e6')]]
      for (const [u, w, h, col] of items) {
        const rows: Vector3[][] = []
        for (let i = 0; i <= 4; i++) {
          const row: Vector3[] = []
          for (let j = 0; j <= 2; j++) { row.push(new Vector3(cx + 0.015 * Math.sin(i + j), y0 - 0.03 - h * i / 4, z0 + u + (j / 2 - 0.5) * w * (1 - 0.15 * i / 4))) }
          rows.push(row)
        }
        clothBag.add('sentakumono', sheet(rows), col)
        clothBag.add('sentakumono', new BoxGeometry(0.03, 0.08, 0.035).translate(cx, y0 - 0.02, z0 + u), lin('#e2c94a'))
      }
    }
  }

  yield
  // ------------------------------------------------------------ the rows
  const cropsWinter = new Bag(); const cropsSummer = new Bag()
  const soilBag = new Bag()
  {
    const ridgeW = 1.05; const ridgeH = 0.28
    const soil = lin('#4a3c30'); const soilDry = lin('#6e5e4c')
    const ridge = (cx: number, high: number, w = ridgeW) => {
      const rows: Vector3[][] = []
      const n = 22
      for (let i = 0; i <= n; i++) {
        const z = lerp(VEG.z0 + 0.15, VEG.z1 - 0.15, i / n)
        const row: Vector3[] = []
        for (let j = 0; j <= 8; j++) {
          const a = (j / 8) * 2 - 1
          const x = cx + a * (w * 0.5 + 0.35)
          const prof = Math.max(0, 1 - Math.abs(a) ** 2.6)
          const end = smooth(0, 0.5, Math.min(z - VEG.z0 - 0.15, VEG.z1 - 0.15 - z))
          row.push(new Vector3(x, heightAt(x, z) - 0.03 + prof * high * end + 0.025 * noise3(x * 3, z * 3, 0, 11), z))
        }
        rows.push(row)
      }
      soilBag.add('hatake', sheet(rows, (_i, _j, p) => [p.x / 0.55, p.z / 0.55]), (p) => mixRGB(soil, soilDry, clamp(0.4 + 0.6 * noise3(p.x * 2.5, p.z * 2.5, 2, 5))))
    }
    VEG.ridges.forEach((cx, i) => ridge(cx, i === 2 || i === 4 ? ridgeH * 1.9 : ridgeH))

    const leaf = lin('#2f4f26'); const leafPale = lin('#5a7a3c'); const leafYellow = lin('#9a9248')
    /** A daikon: its pale green shoulder out of the soil, a rosette of lobed leaves arching out. */
    const daikon = (bag: Bag, x: number, z: number, size: number, rr: Rng) => {
      const y = heightAt(x, z) + ridgeH - 0.03
      const sh = rand(rr, 0.12, 0.3) * size
      bag.add('daikon', lathe([[0, -0.05], [0.095, -0.05], [0.1, sh * 0.6], [0.088, sh], [0.035, sh + 0.035], [0, sh + 0.04]], 10).translate(x, y, z), (p) => mixRGB(lin('#d9e0c4'), lin('#8fae6a'), smooth(y - 0.02, y + sh * 0.7, p.y)))
      const nL = Math.round(rand(rr, 9, 14))
      for (let k = 0; k < nL; k++) {
        const az = (k / nL) * Math.PI * 2 + rand(rr, -0.2, 0.2)
        const L = rand(rr, 0.9, 1.3) * size
        const lift = rand(rr, 0.9, 1.35)
        const ca = Math.cos(az); const sa = Math.sin(az)
        const rows: Vector3[][] = []
        for (let i = 0; i <= 9; i++) {
          const t = i / 9
          // Up from the crown and arching out, the outer leaves lying over toward the ground.
          const out = Math.sin(t * Math.PI * 0.5) * L * 0.9
          const up = Math.sin(t * Math.PI * 0.75) * L * 0.38 * lift - t * t * 0.32 * L
          const w = 0.12 * size * (0.35 + 0.65 * Math.abs(Math.sin(t * Math.PI * 4.5))) * Math.sin(Math.PI * Math.min(1, t * 1.1))
          const c = new Vector3(x + ca * (0.05 + out), y + sh + up, z + sa * (0.05 + out))
          rows.push([c.clone().add(new Vector3(-sa * w, 0.02, ca * w)), c.clone().add(new Vector3(0, 0.03 * Math.sin(t * 3), 0)), c.clone().add(new Vector3(sa * w, 0.02, -ca * w))])
        }
        const outer = k < 2 ? rand(rr, 0.2, 0.6) : 0
        bag.add('daikon', sheet(rows), (p) => mixRGB(mixRGB(leaf, leafPale, clamp(0.15 + 0.3 * noise3(p.x * 6, p.y * 6, p.z * 6, 2))), leafYellow, outer))
      }
    }
    /** A negi: a fan of hollow leaves out of an earthed-up ridge, the white part buried; some tips broken over. */
    const negi = (bag: Bag, x: number, z: number, rr: Rng, high: number) => {
      const y = heightAt(x, z) + high - 0.05
      const nL = Math.round(rand(rr, 3, 6))
      const plane = rand(rr, -0.4, 0.4) + Math.PI / 2
      // Earthed up to where the leaves part: only a pale green neck shows.
      const neck = rand(rr, 0.04, 0.12)
      bag.add('negi', pipe(new Vector3(x, y - 0.05, z), new Vector3(x, y + neck, z), 0.042, 5), (p) => mixRGB(lin('#c9d4ae'), lin('#6f8f58'), smooth(y, y + neck, p.y)))
      for (let k = 0; k < nL; k++) {
        const s = (k / Math.max(1, nL - 1) - 0.5) * 2
        const L = rand(rr, 1.0, 1.55)
        const lean = s * rand(rr, 0.25, 0.6)
        const broken = rr() < 0.25
        const pts: Vector3[] = []
        for (let i = 0; i <= 5; i++) {
          const t = i / 5
          const bend = broken && t > 0.6 ? (t - 0.6) * 2.2 : 0
          pts.push(new Vector3(x + Math.cos(plane) * (lean * t * L * 0.5 + bend * 0.3), y + neck + t * L * (1 - 0.3 * Math.abs(lean)) - bend * bend * 0.6, z + Math.sin(plane) * (lean * t * L * 0.5 + bend * 0.3)))
        }
        bag.add('negi', tube(pts, (t) => 0.03 * (1 - 0.75 * t), 4), (p) => mixRGB(mixRGB(lin('#3c5e44'), lin('#56785a'), clamp(noise3(p.x * 9, p.y * 3, p.z * 9, 4) + 0.3)), leafYellow, clamp((p.y - y - L * 0.8) * 1.3) * (broken ? 0.9 : 0.25)))
      }
    }
    /** A hakusai in winter: the outer leaves drawn up round the head and tied with straw against the frost. */
    const hakusai = (bag: Bag, x: number, z: number, rr: Rng) => {
      const y = heightAt(x, z) + ridgeH - 0.04
      const h = rand(rr, 0.85, 1.0); const R = rand(rr, 0.3, 0.36)
      // The outer leaves drawn up round it: their ribs pale and broad down the faces, the blades crinkled between, the tips gathered at the top.
      const head = lathe([[0, 0], [R * 0.7, 0.02], [R * 0.95, h * 0.18], [R, h * 0.4], [R * 0.9, h * 0.7], [R * 0.62, h * 0.88], [R * 0.35, h * 0.97], [0.05, h * 1.02], [0, h * 1.0]], 22).translate(x, y, z)
      const hp = head.getAttribute('position')
      const leaves = Math.round(rand(rr, 5, 7)); const turn = rand(rr, 0, 6.28)
      const ribAt = (px: number, pz: number) => Math.cos(((Math.atan2(pz - z, px - x) + turn) * leaves)) * 0.5 + 0.5
      for (let i = 0; i < hp.count; i++) {
        const px = hp.getX(i); const py = hp.getY(i); const pz = hp.getZ(i)
        const rr0 = Math.hypot(px - x, pz - z)
        if (rr0 < 1e-4) { continue }
        const k = 1 + 0.07 * noise3(px * 14, py * 14, pz * 14, 17) - 0.05 * ribAt(px, pz) * smooth(0.1, 0.5, (py - y) / h)
        hp.setX(i, x + (px - x) * k); hp.setZ(i, z + (pz - z) * k)
      }
      head.computeVertexNormals()
      bag.add('hakusai', head, (p) => {
        const n = noise3(p.x * 10, p.y * 10, p.z * 10, 13)
        const rib = 1 - ribAt(p.x, p.z)
        let c = mixRGB(lin('#4c6a32'), lin('#7f9a4e'), clamp(0.35 + n))
        c = mixRGB(c, lin('#d8dcb4'), clamp(rib * 3 - 2.2) * (1 - smooth(0.6, 0.95, (p.y - y) / h)) * 0.45)
        return mixRGB(c, lin('#8a7a46'), clamp((p.y - y - h * 0.8) * 3) * 0.5)
      })
      // The straw tie near the top.
      const ring: Vector3[] = []
      for (let j = 0; j <= 14; j++) { const a = j / 14 * Math.PI * 2; ring.push(new Vector3(x + Math.cos(a) * R * 0.72, y + h * 0.82, z + Math.sin(a) * R * 0.72)) }
      bag.add('hakusai', tube(ring, () => 0.018, 4), lin('#b89c5e'))
      // Two or three outer leaves fallen loose at the foot, frost-browned at their edges.
      for (let k = 0; k < 3; k++) {
        const a = rand(rr, 0, Math.PI * 2)
        const rows: Vector3[][] = []
        for (let i = 0; i <= 4; i++) {
          const t = i / 4
          const c = new Vector3(x + Math.cos(a) * (R * 0.8 + t * 0.45), y + 0.05 + Math.sin(t * 2.5) * 0.12, z + Math.sin(a) * (R * 0.8 + t * 0.45))
          const w = 0.22 * Math.sin(Math.PI * Math.min(1, 0.15 + t))
          rows.push([c.clone().add(new Vector3(-Math.sin(a) * w, 0, Math.cos(a) * w)), c.clone().add(new Vector3(0, -0.03, 0)), c.clone().add(new Vector3(Math.sin(a) * w, 0, -Math.cos(a) * w))])
        }
        bag.add('hakusai', sheet(rows), mixRGB(lin('#6b7a3e'), lin('#8b7344'), rand(rr, 0.2, 0.7)))
      }
    }
    const rw = makeRng(kit.seed + 1340)
    const along = (cx: number, step: number, fn: (x: number, z: number, i: number) => void, skip = 0) => {
      let i = 0
      for (let z = VEG.z0 + 0.55; z < VEG.z1 - 0.4; z += step * rand(rw, 0.9, 1.1)) { if (i >= skip) { fn(cx + rand(rw, -0.06, 0.06), z, i) } i++ }
    }
    const [r0, r1, r2, r3, r4, r5] = VEG.ridges
    // Winter: two rows of daikon (the near end of one already pulled), negi on the earthed-up ridges, a row of tied hakusai, one row cleared.
    along(r0, 0.78, (x, z) => daikon(cropsWinter, x, z, rand(rw, 0.85, 1.1), rw))
    along(r1, 0.78, (x, z) => daikon(cropsWinter, x, z, rand(rw, 0.85, 1.1), rw), 3)
    along(r2, 0.16, (x, z) => negi(cropsWinter, x, z, rw, ridgeH * 1.9))
    along(r3, 1.15, (x, z) => hakusai(cropsWinter, x, z, rw))
    along(r4, 0.16, (x, z) => negi(cropsWinter, x, z, rw, ridgeH * 1.9))
    void r5
    // Summer: tomatoes up an A-frame of bamboo over two ridges, aubergines, negi, and edamame.
    {
      const bamboo = lin('#a89a68')
      const ys = (x: number, z: number) => heightAt(x, z) + ridgeH
      for (let z = VEG.z0 + 0.7; z < VEG.z1 - 0.4; z += 1.15) {
        const top = new Vector3((r0 + r1) / 2, ys(r0, z) + 4.4, z)
        for (const cx of [r0, r1]) { cropsSummer.add('hatake', pipe(new Vector3(cx, ys(cx, z) - 0.3, z), top.clone().add(new Vector3((cx - top.x) * -0.08, 0.15, 0)), 0.04, 5), bamboo) }
      }
      cropsSummer.add('hatake', pipe(new Vector3((r0 + r1) / 2, ys(r0, VEG.z0) + 4.35, VEG.z0 + 0.4), new Vector3((r0 + r1) / 2, ys(r0, VEG.z1) + 4.35, VEG.z1 - 0.3), 0.04, 5), bamboo)
      const bush = (cx: number, z: number, h: number, spread: number, fruit: RGB | null, info: string) => {
        const y = ys(cx, z)
        for (let k = 0; k < 7; k++) {
          const c = new Vector3(cx + rand(rw, -spread, spread) * 0.5, y + rand(rw, 0.25, 1) * h, z + rand(rw, -spread, spread) * 0.5)
          const lump = new IcosahedronGeometry(rand(rw, 0.28, 0.45) * spread, 1)
          const p = lump.getAttribute('position')
          for (let i = 0; i < p.count; i++) { const s = 1 + 0.35 * noise3(p.getX(i) * 5 + c.x, p.getY(i) * 5, p.getZ(i) * 5 + c.z, 21); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * 0.8, p.getZ(i) * s) }
          lump.computeVertexNormals()
          cropsSummer.add(info, lump.translate(c.x, c.y, c.z), (q) => mixRGB(lin('#2f5a26'), lin('#6c9a40'), clamp(0.4 + noise3(q.x * 6, q.y * 6, q.z * 6, 3))))
          if (fruit && rw() < 0.7) { cropsSummer.add(info, new IcosahedronGeometry(0.11, 1).translate(c.x + rand(rw, -0.2, 0.2), c.y - 0.2, c.z + rand(rw, -0.2, 0.2)), fruit) }
        }
        cropsSummer.add(info, pipe(new Vector3(cx, y - 0.05, z), new Vector3(cx, y + h * 0.8, z), 0.03, 4), lin('#5a6a3a'))
      }
      for (const cx of [r0, r1]) { along(cx, 1.15, (x, z) => bush(x, z, 3.4, 1.1, rw() < 0.5 ? lin('#c0331e') : lin('#6f9a3a'), 'hatake')) }
      along(r2, 0.16, (x, z) => negi(cropsSummer, x, z, rw, ridgeH * 1.9))
      along(r3, 1.2, (x, z) => bush(x, z, 1.7, 1.3, lin('#33203f'), 'hatake'))
      along(r4, 0.16, (x, z) => negi(cropsSummer, x, z, rw, ridgeH * 1.9))
      along(r5, 0.9, (x, z) => bush(x, z, 1.0, 1.0, null, 'hatake'))
    }
    // Left mid-work at the end of the cleared row: a hoe across the furrow, and a flat basket with two daikon pulled.
    {
      const hx = r5 - 0.2; const hz = VEG.z1 - 1.4
      const y = heightAt(hx, hz) + 0.05
      const a = new Vector3(hx - 1.1, y + 0.08, hz + 1.5); const b = new Vector3(hx + 0.6, y + 0.04, hz - 1.6)
      paintBag.add('kuwa', pipe(a, b, 0.05, 6), (p) => mixRGB(lin('#8a7050'), lin('#5c4a36'), clamp(noise3(p.x * 4, p.z * 4, 0, 8) + 0.4)))
      const dir = b.clone().sub(a).normalize()
      const blade = new BoxGeometry(0.62, 0.025, 0.55).translate(0, 0, 0.27)
      const m = new Matrix4().compose(b.clone().add(new Vector3(0, 0.02, 0)), new Quaternion().setFromEuler(new Euler(0.2, Math.atan2(dir.x, dir.z), 0)), new Vector3(1, 1, 1))
      steelBag.add('kuwa', blade, (p) => mixRGB(lin('#56524c'), RUST, clamp(0.3 + noise3(p.x * 9, p.z * 9, 0, 6))), m)
      const bx = VEG.x1 + 0.9; const bz = VEG.z1 - 0.5
      const by = heightAt(bx, bz)
      cropsWinter.add('zaru', lathe([[0, 0.02], [0.55, 0.04], [0.68, 0.2], [0.64, 0.22], [0.52, 0.08], [0, 0.07]], 18).translate(bx, by, bz), lin('#a7895a'))
      for (const k of [0, 1]) {
        const p0 = new Vector3(bx - 0.4 + k * 0.25, by + 0.2, bz - 0.25 + k * 0.4); const p1 = p0.clone().add(new Vector3(0.75, 0.05, 0.15 - k * 0.25))
        cropsWinter.add('daikon', tube([p0, p0.clone().lerp(p1, 0.5), p1], (t) => 0.1 * (1 - 0.6 * t * t), 8), (p) => mixRGB(lin('#a9c08a'), lin('#efefe4'), smooth(p0.x, p0.x + 0.3, p.x)))
        for (let j = 0; j < 4; j++) {
          const rows: Vector3[][] = []
          for (let i = 0; i <= 5; i++) {
            const t = i / 5
            const c = p0.clone().add(new Vector3(-t * 0.9, 0.05 + Math.sin(t * 2) * 0.1, (j - 1.5) * 0.12 * t))
            rows.push([c.clone().add(new Vector3(0, 0, -0.08)), c.clone().add(new Vector3(0, 0.02, 0)), c.clone().add(new Vector3(0, 0, 0.08))])
          }
          cropsWinter.add('daikon', sheet(rows), leaf)
        }
      }
    }
  }

  yield
  // ------------------------------------------------------------ the tarp over the soil
  const tarpBag = new Bag()
  {
    const cx = (TARP.x0 + TARP.x1) / 2; const cz = (TARP.z0 + TARP.z1) / 2
    const hx = (TARP.x1 - TARP.x0) / 2; const hz = (TARP.z1 - TARP.z0) / 2
    const heap = (x: number, z: number) => {
      const u = (x - cx) / (hx * 0.78); const v = (z - cz) / (hz * 0.82)
      const d = Math.hypot(u, v * 0.95)
      // A heap tipped from a barrow: rounded over, its sides at the soil's own slope, the tarp hanging off it.
      return (d < 1 ? 1.05 * Math.cos(d * Math.PI / 2) ** 0.7 * (1 - 0.12 * v) : 0) + 0.06 * noise3(x * 2, z * 2, 0, 31)
    }
    const rows: Vector3[][] = []
    const NX = 26; const NZ = 34
    for (let i = 0; i <= NZ; i++) {
      const z = lerp(TARP.z0, TARP.z1, i / NZ)
      const row: Vector3[] = []
      for (let j = 0; j <= NX; j++) {
        const x = lerp(TARP.x0, TARP.x1, j / NX)
        const edge = Math.min(x - TARP.x0, TARP.x1 - x, z - TARP.z0, TARP.z1 - z)
        // Creases: folds radiating from the heap down onto the ground, the hem lifting where nothing holds it.
        const fold = 0.05 * Math.abs(Math.sin(Math.atan2(z - cz, x - cx) * 7 + noise3(x, z, 2, 4))) * smooth(0, 0.9, edge) + 0.03 * noise3(x * 4, z * 4, 1, 32)
        const hem = 0.06 * (1 - smooth(0, 0.25, edge)) * (0.5 + 0.5 * Math.sin(x * 5 + z * 3))
        row.push(new Vector3(x, heightAt(x, z) + 0.02 + heap(x, z) + fold + hem, z))
      }
      rows.push(row)
    }
    const blueT = lin('#2b5ea8'); const faded = lin('#6b8bb0'); const dirt = lin('#6a5640')
    tarpBag.add('bluesheet', sheet(rows), (p) => {
      const top = clamp((p.y - G) / 1.2)
      let c = mixRGB(blueT, faded, top * 0.75 + 0.15 * noise3(p.x * 3, p.z * 3, 0, 5))
      const low = 1 - smooth(G + 0.02, G + 0.35, p.y)
      c = mixRGB(c, dirt, clamp(low * 0.7 + clamp(noise3(p.x * 2, p.z * 2, 9, 2) - 0.4)))
      return c
    })
    // Blocks along the edges, and an old tyre on the top where the wind gets under.
    const blockAt = (x: number, z: number, ry: number) => {
      const y = heightAt(x, z) + heap(x, z) * 0.3 + 0.08
      const m = new Matrix4().compose(new Vector3(x, y + 0.19, z), new Quaternion().setFromEuler(new Euler(rand(r, -0.08, 0.08), ry, rand(r, -0.08, 0.08))), new Vector3(1, 1, 1))
      concreteBag.add('bluesheet', easedBox(0.975, 0.375, 0.475, { lod: 'far', r: 0.015, seed: Math.round(x * 10), wear: 0.8 }) as BufferGeometry, [1, 1, 1], m)
      for (const s of [-0.24, 0.24]) {
        paintBag.add('bluesheet', new BoxGeometry(0.3, 0.01, 0.26).translate(s, 0.19, 0).applyMatrix4(m), lin('#1e1c1a'))
      }
    }
    blockAt(TARP.x0 + 0.35, TARP.z0 + 1.2, 0.1)
    blockAt(TARP.x1 - 0.3, TARP.z0 + 0.6, 1.5)
    blockAt(TARP.x1 - 0.3, cz + 0.4, 1.62)
    blockAt(TARP.x0 + 0.3, TARP.z1 - 0.9, -0.15)
    blockAt(cx + 0.2, TARP.z1 - 0.25, 0.05)
    const ty = heightAt(cx, cz) + heap(cx + 0.1, cz - 0.3) + 0.05
    const tyre = new TorusGeometry(0.62, 0.21, 8, 22).rotateX(Math.PI / 2)
    paintBag.add('bluesheet', tyre, (p) => mixRGB(lin('#1b1b1a'), lin('#3a3833'), clamp(noise3(p.x * 6, p.z * 6, 0, 3) + 0.3)), new Matrix4().compose(new Vector3(cx + 0.1, ty, cz - 0.3), new Quaternion().setFromEuler(new Euler(0.1, 0.4, 0.06)), new Vector3(1, 1, 1)))
  }

  yield
  // ------------------------------------------------------------ the hedge
  // Kanamemochi clipped flat, a little over a metre and a half, thin and woody at its foot.
  let hedge: Mesh
  {
    const line: Array<[number, number]> = [[23.95, -47.7], [23.95, -50.35], [-14.15, -50.35], [-14.15, -16.4]]
    const pts: Array<{ x: number, z: number, tx: number, tz: number, s: number }> = []
    let s = 0
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i] as [number, number]; const [bx, bz] = line[i + 1] as [number, number]
      const L = Math.hypot(bx - ax, bz - az); const n = Math.ceil(L / 0.3)
      for (let k = i === 0 ? 0 : 1; k <= n; k++) {
        const t = k / n
        pts.push({ x: lerp(ax, bx, t), z: lerp(az, bz, t), tx: (bx - ax) / L, tz: (bz - az) / L, s: s + t * L })
      }
      s += L
    }
    // Round the corners: the tangents eased through each.
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1] as typeof pts[0]; const b = pts[i + 1] as typeof pts[0]; const p = pts[i] as typeof pts[0]
      const tx = (a.tx + b.tx + p.tx); const tz = (a.tz + b.tz + p.tz); const l = Math.hypot(tx, tz) || 1
      p.tx = tx / l; p.tz = tz / l
    }
    const prof: Array<[number, number]> = [[-0.52, -0.2], [-0.56, 0.5], [-0.7, 1.3], [-0.74, 2.5], [-0.71, 3.2], [-0.56, 3.55], [-0.25, 3.68], [0.05, 3.7], [0.35, 3.66], [0.6, 3.5], [0.72, 3.15], [0.74, 2.3], [0.68, 1.2], [0.54, 0.45], [0.5, -0.2]]
    const rows: Vector3[][] = []
    for (const p of pts) {
      const nx = p.tz; const nz = -p.tx
      const base = heightAt(p.x, p.z)
      const end = Math.min(p.s, s - p.s)
      const taper = smooth(0, 0.6, end)
      const row: Vector3[] = []
      for (let j = 0; j < prof.length; j++) {
        const [a, h] = prof[j] as [number, number]
        const hh = h * (0.75 + 0.25 * taper) + 0.08 * fbm3(p.s * 0.15, 3, 0, 2, 41)
        // Growth since the last clipping: lumps on the faces and the top.
        const x0 = p.x + nx * a; const z0 = p.z + nz * a
        const bump = 0.13 * fbm3(x0 * 0.9, hh * 0.9, z0 * 0.9, 2, 43) + 0.05 * noise3(x0 * 3.5, hh * 3.5, z0 * 3.5, 45)
        const outA = Math.sign(a) * Math.max(0, bump) * (h > 0.3 ? 1 : 0.3)
        const upH = h > 3.3 ? Math.max(0, bump) * 0.8 : 0
        row.push(new Vector3(x0 + nx * outA, base + hh + upH, z0 + nz * outA))
      }
      rows.push(row)
    }
    // Along the hedge by distance, up its faces by height, and over its top by the way across.
    const geo = sheet(rows, (i, j, q) => [(pts[i] as typeof pts[0]).s / 2.6, (q.y - G) / 2.6 + (j > 4 && j < 10 ? (prof[j] as [number, number])[0] / 2.6 : 0)])
    const hs = hedgeSurface(kit.seed + 1310)
    keep(hs.map); keep(hs.normalMap)
    const hedgeMat = keep(outside(new MeshStandardMaterial({ map: hs.map, normalMap: hs.normalMap, normalScale: new Vector2(1.3, 1.3), vertexColors: true, roughness: 0.82, metalness: 0 }), { snow: 1, wet: 0.7 }))
    const deep = lin('#3c4a30'); const lit = lin('#8e9672'); const stem = lin('#3a3022'); const red = lin('#a2563c')
    paintGeoInto(geo, (p) => {
      const base = heightAt(p.x, p.z)
      const h = p.y - base
      const n = fbm3(p.x * 0.35, p.y * 0.35, p.z * 0.35, 2, 47)
      let c = mixRGB(deep, lit, clamp(0.45 + 0.6 * n))
      c = mixRGB(c, stem, 1 - smooth(0.1, 1.1, h))
      // A few red shoots of new growth where it was clipped last: kanamemochi's red.
      c = mixRGB(c, red, clamp((n - 0.28) * 2.2) * smooth(2.6, 3.4, h) * 0.55)
      return c
    })
    hedge = add(geo, hedgeMat, 'ikegaki', { cast: true })
  }

  yield
  // ------------------------------------------------------------ the ground's wear
  {
    const R = { x0: -14, x1: 25, z0: -50, z1: -9 }
    const wearTex = keep(wearTexture(r, R))
    const wearMat = keep(outside(new MeshStandardMaterial({ map: wearTex, transparent: true, depthWrite: false, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { snow: 1, wet: 1 }))
    const nx = R.x1 - R.x0; const nz = R.z1 - R.z0
    const pos: number[] = []; const uv: number[] = []; const idx: number[] = []
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j <= nz; j++) {
        const x = R.x0 + i; const z = R.z0 + j
        pos.push(x, heightAt(x, z) + 0.004, z); uv.push(i / nx, 1 - j / nz)
      }
    }
    // Only the cells that are yard: not the wing, its lean-tos or the court; and none where nothing is worn.
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const x = R.x0 + i + 0.5; const z = R.z0 + j + 0.5
        if (inFootprint(x, z, 0.4) || (x > COURT.x0 - 0.4 && x < COURT.x1 + 0.4 && z > COURT.z0 - 0.4 && z < COURT.z1 + 0.4)) { continue }
        if (z > -35 && x > -4.5 && x < 20) { continue }
        const a = i * (nz + 1) + j; const b = a + 1; const c = a + nz + 1; const d = c + 1
        idx.push(a, b, c, b, d, c)
      }
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    add(geo, wearMat, 'yard', { order: 1 })
  }

  yield
  // ------------------------------------------------------------ the north strip's path, east of the old wall's line
  g.add(buildStripPath(kit, 'yard'))
  stripPlants(g)

  yield
  // ------------------------------------------------------------ into draws
  const soilS = soilSurface(kit.seed + 1320)
  keep(soilS.map); keep(soilS.normalMap)
  soilS.map.repeat.set(1, 1); soilS.normalMap.repeat.set(1, 1)
  const soilMat = keep(outside(new MeshStandardMaterial({ map: soilS.map, normalMap: soilS.normalMap, vertexColors: true, roughness: 1, metalness: 0 }), { snow: 1, wet: 1 }))
  const leafMat = keep(outside(new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0, side: DoubleSide }), { snow: 0.55, wet: 0.5 }))
  const clothMat = keep(new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, side: DoubleSide }))
  const tarpMat = keep(outside(new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, side: DoubleSide }), { snow: 1, wet: 0.6 }))
  add(steelBag.build(), steel, 'carport')
  add(paintBag.build(), painted, 'carport')
  add(concreteBag.build(), concrete, 'carport')
  // The drive-in lies out beyond the plot, where the road is: drawn with the approach (kado.ts `intoApproach`).
  // Its own pour: older, darker with the dirt the wheels bring up from the yard.
  const driveMat = outside(shelfSurface('concrete', { seed: 47, age: 1, mapping: 'box' }))
  driveMat.color.setRGB(0.72, 0.7, 0.66)
  intoApproach(add(driveBag.build(), driveMat, 'driveIn'))
  add(soilBag.build(), soilMat, 'hatake')
  add(tarpBag.build(), tarpMat, 'bluesheet')
  const winterGeo = keep(cropsWinter.build()); const summerGeo = keep(cropsSummer.build())
  const crops = add(winterGeo, leafMat, 'hatake')
  const cloth = add(clothBag.build(), clothMat, 'sentakumono', { cast: true })

  // The season's rows, and the washing out only on a dry day, by daylight: asked whenever any of them is drawn.
  let shownSeason: Season | null = null
  const clothCount = cloth.geometry.index?.count ?? 0
  const now = () => {
    if (YARD_NOW.season !== shownSeason) {
      shownSeason = YARD_NOW.season
      crops.geometry = shownSeason === 'winter' || shownSeason === 'autumn' ? winterGeo : summerGeo
    }
    const out = YARD_NOW.light > 0.42 && YARD_NOW.rain < 0.12 && YARD_NOW.snow < 0.12
    cloth.geometry.setDrawRange(0, out ? clothCount : 0)
  }
  crops.onBeforeRender = now
  cloth.onBeforeRender = now
  cloth.onBeforeShadow = now
  hedge.onBeforeRender = now
  now()

  return { group: g, doors: [] }
}

/** All at once (`buildYardSteps`, a part at a time). */
export function buildYard (kit: HouseKit): Built { return finish(buildYardSteps(kit)) }

/** Colour a geometry where it stands (yardParts.ts paintGeo, for one not put in a bag). */
function paintGeoInto (g: BufferGeometry, paint: Paint) {
  const pos = g.getAttribute('position')
  const col = new Float32Array(pos.count * 3)
  const p = new Vector3(); const n = new Vector3()
  for (let i = 0; i < pos.count; i++) {
    const c = typeof paint === 'function' ? paint(p.fromBufferAttribute(pos, i), n) : paint
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]
  }
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
}
