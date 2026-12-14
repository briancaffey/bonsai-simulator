// The kei truck: a Suzuki Carry of the ST30 generation (March 1979 to 1985),
// the flat-bed truck with three drop sides, white. Chosen over the Hijet and
// the Sambar of those years because the Carry is the one the photographs of
// the time show best from every side (the cab-over face with its round lamps
// in square black bezels, the door cut round the front wheel, the bed), and
// because it was the commonest kei truck in the country's fields.
//
// What the real thing is (Wikipedia's Carry article and its sources;
// photographs of ST30 and ST90 trucks and vans on Wikimedia Commons):
// - Kei limits of 1976 to 1990: at most 3.2 m long, 1.4 m wide, 2 m high,
//   550 cc. The truck is 3,195 mm long, 1,395 wide, about 1,660 high, on a
//   1,840 mm wheelbase; the ST30's 539 cc two-stroke three sits under the
//   seat, the front wheels under the cab's floor. Tyres 5.00-10 on 10-inch
//   steel wheels, a little chrome cap on each.
// - The cab: a flat face, two round lamps in square black bezels, a black
//   grille band between them with the S at its middle, SUZUKI above, three
//   pressed lines under each lamp; a black steel bumper with the amber
//   lamps at its ends; a flat windscreen leaning back a little, two wipers;
//   the door's lower edge cut round the front wheel; a chrome pull handle;
//   an amber repeater high on the cab's front corner; a mirror on a stalk.
// - The bed: a steel deck with pressed ribs along it, a drop side on each
//   side and at the tail, each on hinges at its foot, held up by lever
//   latches at the corners; rope hooks under the sides' edge; a headboard
//   with a guard frame of tubes behind the cab; the tail lamps under the
//   bed's corners; mud flaps.
// - Inside: a vinyl bench, a thin wheel on a steep column, a long shifter
//   from the floor, a plain painted dash with one gauge.
// - Years of farm work: the single-stage white gone chalky, rust at the
//   seams and the bed's edges, dried mud in the arches.
//
// Coordinates as for the Crown (car.ts): metres, x forward from the middle
// of the wheelbase, y up, z to the right. Japan drives on the left: the
// wheel is on the right.

import { Vector3, Matrix4, Color, type BufferGeometry } from 'three'
import { Shape, CH, LAMP, PART, curve, tyre, stations, vehicleUniforms, farPatch, type Lod, type Station, type VehicleSpec } from './vehicleParts'
import { ATLAS, vehicleAtlas } from './plates'
import { clamp, lerp, makeRng } from './rng'

/** The ground it is parked on (vehicles.ts lays it near; far, the body draws it): centre, half length and width, metres. */
export const KEI_PATCH = { cx: -0.25, cz: 0, hl: 2.5, hw: 1.25, seed: 4.1 }

export const CARRY = {
  length: 3.195, width: 1.395, height: 1.66, wheelbase: 1.84, trackF: 1.17, trackR: 1.15,
  /** 5.00-10: a ten-inch rim and five inches of section, near 490 mm across. */
  tyreR: 0.244, tyreW: 0.132, rimR: 0.127,
  hub: 0.236
}
const AX = CARRY.wheelbase / 2
const XB = 0.2 // the back of the cab
const DECK = 0.66 // the bed's floor
const BED0 = 0.12; const BED1 = -1.71 // the bed's front (headboard) and tail
const BEDW = 0.685 // the bed's half width
const GATE = 0.28 // the drop sides' height
const ARCH_R = 0.305

const WHITE = new Color('#e9e8e2')
const BLACK = new Color('#141414')
const VINYL = new Color('#3c4450')
const RED_LENS = new Color('#a3141a')
const AMBER_LENS = new Color('#e7860f')
const CLEAR_LENS = new Color('#d8dde0')
const CRATE = new Color('#9b7a52')

/** The cab's face at each height: the lower face nearly plumb, then the screen leaning back. */
const xFront = curve([[0.42, 1.445], [0.6, 1.447], [1.0, 1.432], [1.075, 1.427], [1.1, 1.405], [1.35, 1.315], [1.58, 1.228], [1.64, 1.198]])
/** The cab's half width at each height: tumblehome above the belt. */
const zHalf = curve([[0.42, 0.688], [0.6, 0.6975], [1.075, 0.6975], [1.1, 0.69], [1.6, 0.645], [1.64, 0.632]])
const DOOR_F = 1.29; const DOOR_B = 0.47

function archY (x: number) {
  const d = Math.abs(x - AX)
  return d < ARCH_R ? CARRY.hub + Math.sqrt(ARCH_R * ARCH_R - d * d) : -1
}

interface Q { side: number, ring: number, wheel: Lod }
const QUALITY: Record<Lod, Q> = {
  near: { side: 0.03, ring: 1, wheel: 'near' },
  mid: { side: 0.1, ring: 0.5, wheel: 'mid' },
  far: { side: 0.4, ring: 0.2, wheel: 'far' }
}
const PART_K = { doorR: 6, doorL: 7, gateR: 8, gateL: 9, gateT: 10, needleS: 11, wiperA: 12, wiperB: 13 } as const
/** The speedometer's face, in its pod on the dash before the driver: plumb, facing back, its middle here. */
const DIAL = { x: 1.213, y: 1.17, z: 0.3, r: 0.046 }
/** The steering wheel's middle. */
const WHEEL = { x: 1.06, y: 1.17, z: 0.3 }

function buildCarry (lod: Lod) {
  const q = QUALITY[lod]
  const near = lod === 'near'
  const far = lod === 'far'
  const S = new Shape()
  const G = new Shape()
  const paint = (grime = 0) => S.set({ ch: CH.paint, col: WHITE, grime })

  // ------------------------------------------------------------ the cab: rings of its plan, height by height
  const ys = far ? [0.42, 1.08, 1.64] : near
    ? [0.42, 0.44, 0.47, 0.5, 0.53, 0.56, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1.0, 1.04, 1.07, 1.085, 1.1, 1.12, 1.135, 1.2, 1.3, 1.4, 1.5, 1.52, 1.535, 1.58, 1.61, 1.64]
    : [0.42, 0.48, 0.56, 0.7, 0.85, 1.0, 1.075, 1.1, 1.135, 1.3, 1.52, 1.535, 1.6, 1.64]
  const rb = 0.035; const rf = far ? 0.06 : 0.07
  const sideSt = stations(XB + rb, 1.4, q.side, far ? [] : [DOOR_F, DOOR_B], [AX - ARCH_R, AX + ARCH_R, 0.52, 1.0, 1.03, 1.25, 1.27], !far)
  const nArc = far ? 1 : near ? 6 : 3
  // A half ring at height y: from the back's middle round the right side to the face's middle. Each point keeps what it is.
  interface RP { p: Vector3, seg: 'back' | 'side' | 'front' | 'corner', st?: Station }
  const ring = (y: number): RP[] => {
    const zh = zHalf(y); const xf = xFront(y)
    const out: RP[] = []
    const nb = far ? 2 : Math.ceil(6 * q.ring) + 1
    for (let i = 0; i <= nb; i++) { out.push({ p: new Vector3(XB, y, (zh - rb) * i / nb), seg: 'back' }) }
    for (let i = 1; i <= nArc; i++) { const a = i / nArc * Math.PI / 2; out.push({ p: new Vector3(XB + rb - Math.cos(a) * rb, y, zh - rb + Math.sin(a) * rb), seg: 'corner' }) }
    for (const st of sideSt) {
      // Every ring has every station, so the columns of the grid run true; those past the face's corner fold onto it.
      const x = Math.min(Math.max(st.t, XB + rb + 1e-4), xf - rf - 1e-4)
      out.push({ p: new Vector3(x, y, zh - st.inset), seg: 'side', st })
    }
    for (let i = 0; i <= nArc; i++) { const a = i / nArc * Math.PI / 2; out.push({ p: new Vector3(xf - rf + Math.sin(a) * rf, y, zh - rf + Math.cos(a) * rf), seg: 'corner' }) }
    const nf = far ? 2 : Math.ceil(10 * q.ring) + 1
    for (let i = 1; i <= nf; i++) { out.push({ p: new Vector3(xf, y, (zh - rf) * (1 - i / nf)), seg: 'front' }) }
    return out
  }
  S.both((side) => {
    const rings = ys.map(ring)
    const count = Math.min(...rings.map(r => r.length))
    // The side's foot follows the front wheel's arch.
    const grid = rings.map(r => r.slice(0, count).map(rp => {
      const p = rp.p.clone()
      if (rp.seg === 'side' || rp.seg === 'corner') { const a = archY(p.x); if (a > 0 && p.y < a && p.z > 0.5) { p.y = a } }
      return p
    }))
    const meta = (rings[0] as RP[]).slice(0, count)
    paint()
    S.patch(grid, {
      flip: true,
      pick: (i, j) => {
        const y0 = ys[i] as number; const y1 = ys[i + 1] as number; const y = (y0 + y1) / 2
        const a = meta[j] as RP; const b = meta[j + 1] as RP
        const p = ((grid[i] as Vector3[])[j] as Vector3).clone().add((grid[i + 1] as Vector3[])[j + 1] as Vector3).multiplyScalar(0.5)
        S.part = PART.body
        if (far) {
          if (y > 1.1 && (a.seg === 'front' || (a.seg === 'side' && p.x > 0.5))) { return { ch: CH.satin, col: '#0e1112' } }
          return { grime: 0.2 }
        }
        const onDoor = a.seg === 'side' && p.x < DOOR_F && p.x > DOOR_B
        if (onDoor) { S.part = side > 0 ? PART_K.doorR : PART_K.doorL }
        // A shut line, where its station has not been folded onto the face's corner.
        const xb = ((grid[i] as Vector3[])[j + 1] as Vector3).x
        if (b.st?.gap && a.seg === 'side' && Math.abs(xb - b.st.t) < 1e-3) { S.part = PART.body; return { ch: CH.trim, col: '#060606' } }
        // The windscreen, in its rubber.
        if (a.seg === 'front' && y > 1.1 && y < 1.6) {
          if (y < 1.12 || y > 1.58) { return { ch: CH.trim, col: '#0a0a0a' } }
          return { into: G, inset: 0.004 }
        }
        if (a.seg === 'corner' && p.x > 1.0 && y > 1.1) { return { ch: CH.paint, col: WHITE, grime: 0.15 } }
        // The door's window in its frame, and the small fixed glass behind it.
        if (a.seg === 'side' && y > 1.135 && y < 1.52) {
          // The quarter light ahead of the winding glass, behind its black frame.
          if (p.x > 1.0 && p.x < 1.03) { return { ch: CH.satin, col: '#0c0c0c' } }
          if (p.x > 0.52 && p.x < 1.25) { return { into: G, inset: 0.006 } }
        }
        // The rear window.
        if (a.seg === 'back' && y > 1.12 && y < 1.45 && p.z < 0.46) { return p.z > 0.44 || y < 1.135 || y > 1.435 ? { ch: CH.trim, col: '#0a0a0a' } : { into: G, inset: 0.004 } }
        // Seams: rust and dirt where panels meet and low down.
        const seam = (a.seg === 'corner' ? 0.5 : 0) + (y < 0.5 ? 0.6 : 0) + (y > 1.07 && y < 1.1 ? 0.35 : 0) +
          // Road dirt thrown up low along the flanks, heaviest just behind the front wheel and toward the back corner.
          0.25 * clamp((0.72 - y) / 0.3) * (a.seg === 'side' || a.seg === 'corner' ? 1 : 0.5) + (a.seg === 'side' && p.x < AX - ARCH_R && p.x > AX - ARCH_R - 0.3 && y < 0.8 ? 0.2 : 0)
        return { grime: seam }
      }
    })
    S.part = PART.body
    if (!far) {
      // The roof: a shallow crown over the last ring, with the gutters along its edge.
      const top = ring(1.64).slice(0, count).map(rp => rp.p)
      const cx = (XB + xFront(1.64)) / 2
      const rows: Vector3[][] = [top]
      for (const [k, dy] of [[0.97, 0.012], [0.8, 0.022], [0.4, 0.028], [0.0, 0.03]] as Array<[number, number]>) {
        rows.push(top.map(p => new Vector3(cx + (p.x - cx) * k, 1.64 + dy, p.z * k)))
      }
      paint(0.25)
      S.patch(rows, { flip: true })
      // The arch's lip and the well, mud dried in it.
      const n = near ? 18 : 8
      const rim: Vector3[] = []; const deep: Vector3[] = []
      for (let k = 0; k <= n; k++) {
        const a = k / n * Math.PI
        const x = AX + Math.cos(a) * ARCH_R; const y = Math.max(0.42, CARRY.hub + Math.sin(a) * ARCH_R)
        rim.push(new Vector3(x, y, zHalf(0.5) - 0.002))
        deep.push(new Vector3(x, y, zHalf(0.5) - 0.3))
      }
      S.set({ ch: CH.under, col: '#4a3a28', grime: 1 })
      S.patch([rim, deep], { flip: true })
      S.patch([deep, rim], { flip: true })
      // The arch's lip: the pressed edge of the panel turned out round the wheel, a line of light on its top.
      const lip = rim.map(p => { const d = new Vector3(p.x - AX, p.y - CARRY.hub, 0).normalize(); return new Vector3(p.x + d.x * 0.018, p.y + d.y * 0.018, p.z + 0.008) })
      paint(0.5)
      S.patch([lip, rim])
      S.patch([rim, lip])
      // The underside of the cab.
      S.set({ ch: CH.under, col: '#151412', grime: 0.8 })
      S.face(new Vector3(1.44, 0.42, 0), new Vector3(1.44, 0.42, 0.69), new Vector3(XB, 0.42, 0.69), new Vector3(XB, 0.42, 0))
    }
  })

  // ------------------------------------------------------------ the face
  if (!far) {
    const xf = (y: number) => xFront(y) + 0.002
    S.both((side) => {
      // The lamps: round, in square black bezels.
      const lz = 0.5; const ly = 0.725
      S.set({ ch: CH.satin, col: BLACK, grime: 0.1 })
      S.rbox(xf(ly) + 0.008, ly, lz, 0.012, 0.1, 0.1, 0.02, near ? 2 : 1)
      S.at(xf(ly) + 0.02, ly, lz, () => {
        // The lathe turns about x: the lamp faces forward.
        S.set({ ch: CH.chrome, col: '#ffffff' })
        S.lathe([[-0.004, 0.085], [0.004, 0.084], [0.006, 0.077]], near ? 28 : 12)
        S.set({ ch: CH.lens, col: CLEAR_LENS, lamp: LAMP.head })
        S.lathe([[0.004, 0.077], [0.012, 0.06], [0.017, 0.03], [0.019, 0.0]], near ? 28 : 12)
        S.set({ lamp: LAMP.none })
      })
      // The grille band to the middle: black, with slats.
      S.set({ ch: CH.satin, col: BLACK })
      S.box(xf(0.72) + 0.006, 0.72, 0.2, 0.006, 0.045, 0.19)
      if (near) {
        S.set({ ch: CH.satin, col: '#262626' })
        for (let k = 0; k < 6; k++) { S.box(xf(0.72) + 0.013, 0.684 + k * 0.0145, 0.2, 0.003, 0.003, 0.17) }
      }
      // The pressed lines under the lamps.
      paint(0.2)
      for (let k = 0; k < 3; k++) { S.box(xf(0.6) + 0.002, 0.585 + k * 0.022, lz - 0.02, 0.003, 0.004, 0.11) }
      // The amber repeater high on the cab's corner.
      S.set({ ch: CH.lens, col: AMBER_LENS, lamp: side > 0 ? LAMP.indRight : LAMP.indLeft })
      S.box(xFront(1.5) - 0.09, 1.5, zHalf(1.5) + 0.004, 0.025, 0.012, 0.006)
      S.set({ lamp: LAMP.none })
    })
    // The S between the grilles, SUZUKI above.
    S.set({ ch: CH.satin, col: '#2a2a2a' })
    S.box(xf(0.72) + 0.008, 0.72, 0, 0.008, 0.048, 0.022)
    if (near) {
      S.set({ ch: CH.decalChrome })
      S.decal(new Vector3(xf(0.72) + 0.017, 0.72, 0), new Vector3(0, 0, -1), new Vector3(0, 1, 0), 0.016, 0.03, ATLAS.sBadge)
      S.decal(new Vector3(xf(0.86) + 0.002, 0.86, 0), new Vector3(0, 0, -1), new Vector3(0, 1, 0), 0.13, 0.017, ATLAS.suzuki)
    }
    // The bumper: black steel, round the corners, amber lamps at its ends; the plate on it.
    S.set({ ch: CH.satin, col: '#161616', grime: 0.4 })
    S.rbox(1.47, 0.39, 0, 0.03, 0.08, 0.7, 0.012, near ? 2 : 1)
    S.both((side) => {
      S.set({ ch: CH.satin, col: '#161616', grime: 0.4 })
      S.rbox(1.38, 0.39, 0.685, 0.08, 0.08, 0.02, 0.01, 1)
      S.set({ ch: CH.lens, col: AMBER_LENS, lamp: side > 0 ? LAMP.indRight : LAMP.indLeft })
      S.box(1.502, 0.395, 0.6, 0.004, 0.022, 0.05)
      S.set({ lamp: LAMP.none })
    })
    S.set({ ch: CH.decal })
    S.decal(new Vector3(1.503, 0.39, -0.24), new Vector3(0, 0, -1), new Vector3(0, 1, 0), 0.165, 0.0825, ATLAS.keiPlate)
    S.set({ ch: CH.chrome, col: '#ffffff', grime: 0.5 })
    for (const z of [-0.355, -0.125]) { S.at(1.505, 0.4185, z, () => S.with(new Matrix4().makeRotationZ(-Math.PI / 2), () => S.lathe([[0, 0.008], [0.003, 0.007], [0.004, 0]], 6))) }
    // Wipers at the screen's foot.
    S.set({ ch: CH.satin, col: '#0c0c0c', grime: 0.1 })
    for (const z of [0.55, -0.12]) {
      S.part = z > 0 ? PART_K.wiperA : PART_K.wiperB
      S.tube([new Vector3(xFront(1.12) + 0.012, 1.12, z), new Vector3(xFront(1.13) + 0.012, 1.13, z - 0.22), new Vector3(xFront(1.16) + 0.008, 1.16, z - 0.42)], 0.005, 4)
      S.box(xFront(1.1) + 0.02, 1.1, z, 0.015, 0.012, 0.012)
      if (near) {
        // The blade: a pressed steel bridge holding the rubber on the glass, its clips along it.
        const p0 = new Vector3(xFront(1.127) + 0.006, 1.127, z - 0.03); const p1 = new Vector3(xFront(1.158) + 0.005, 1.158, z - 0.45)
        S.tube([p0, p1], 0.0042, 4)
        S.set({ ch: CH.trim, col: '#050505' })
        S.tube([p0.clone().add(new Vector3(-0.004, 0, 0)), p1.clone().add(new Vector3(-0.004, 0, 0))], 0.0022, 3)
        S.set({ ch: CH.satin, col: '#0c0c0c' })
        for (const f of [0.2, 0.5, 0.8]) { const p = p0.clone().lerp(p1, f); S.box(p.x + 0.002, p.y, p.z, 0.004, 0.006, 0.012) }
      }
    }
    S.part = PART.body
    // The cowl's intake under the screen: a row of short slots pressed in the face.
    if (near) {
      S.set({ ch: CH.trim, col: '#050505', grime: 0.3 })
      for (let k = 0; k < 16; k++) {
        const z = lerp(-0.48, 0.48, k / 15)
        S.box(xFront(1.05) + 0.0008, 1.05, z, 0.0012, 0.0045, 0.022, '-x')
      }
    }
  }

  // ------------------------------------------------------------ the door's fittings
  if (!far) {
    S.both((side) => {
      S.part = side > 0 ? PART_K.doorR : PART_K.doorL
      // The pull handle, chrome, and its black recess.
      const hz = zHalf(1.0)
      S.set({ ch: CH.satin, col: '#090909' })
      S.box(0.58, 1.0, hz - 0.001, 0.05, 0.016, 0.003)
      S.set({ ch: CH.chrome, col: '#ffffff', grime: 0.3 })
      S.rbox(0.58, 1.003, hz + 0.008, 0.045, 0.008, 0.006, 0.004, 1)
      // The mirror on its stalk from the door's front corner, below the glass: a small oblong head, about 12 by 9 cm
      // as the kei trucks of the time had, held out past the cab's side and a little ahead of the door glass.
      S.set({ ch: CH.satin, col: '#121212', grime: 0.2 })
      S.box(1.235, 1.1, hz + 0.004, 0.022, 0.02, 0.006)
      S.tube([new Vector3(1.235, 1.1, hz + 0.006), new Vector3(1.26, 1.16, hz + 0.08), new Vector3(1.28, 1.2, hz + 0.135)], 0.006, 5)
      S.rbox(1.29, 1.255, hz + 0.15, 0.015, 0.06, 0.045, 0.012, near ? 2 : 1)
      S.set({ ch: CH.reflector, col: '#6a7276' })
      S.face(new Vector3(1.274, 1.2, hz + 0.11), new Vector3(1.274, 1.2, hz + 0.19), new Vector3(1.274, 1.31, hz + 0.19), new Vector3(1.274, 1.31, hz + 0.11))
      // The window's frame: a thin painted channel round the glass.
      paint(0.2)
      const zw = (y: number) => zHalf(y) + 0.003
      for (const [x0, x1, y0, y1] of [[0.5, 1.27, 1.515, 1.535], [0.5, 0.52, 1.12, 1.535], [1.25, 1.27, 1.12, 1.535]] as Array<[number, number, number, number]>) {
        S.face(new Vector3(x0, y0, zw(y0)), new Vector3(x1, y0, zw(y0)), new Vector3(x1, y1, zw(y1)), new Vector3(x0, y1, zw(y1)))
      }
      // The glass's run channel: black rubber inside the frame, and the outer weatherstrip along the door's top
      // edge where the glass drops into it.
      S.set({ ch: CH.trim, col: '#0b0b0b', grime: 0.2 })
      const zr = (y: number) => zHalf(y) + 0.0035
      for (const [x0, x1, y0, y1] of [[0.52, 1.25, 1.505, 1.515], [0.52, 0.53, 1.135, 1.515], [1.24, 1.25, 1.135, 1.515], [0.5, 1.27, 1.118, 1.136]] as Array<[number, number, number, number]>) {
        S.face(new Vector3(x0, y0, zr(y0)), new Vector3(x1, y0, zr(y0)), new Vector3(x1, y1, zr(y1)), new Vector3(x0, y1, zr(y1)))
      }
      // The lock's barrel ahead of the handle.
      if (near) {
        S.set({ ch: CH.chrome, col: '#ffffff', grime: 0.4 })
        S.at(0.665, 1.0, hz + 0.001, () => S.with(new Matrix4().makeRotationY(-Math.PI / 2), () => S.lathe([[0, 0.009], [0.003, 0.008], [0.004, 0]], 10)))
      }
      // The door's lower shut line: level under the door, then round the front wheel's arch, a hand's width clear of it.
      S.set({ ch: CH.trim, col: '#070707', grime: 0.4 })
      {
        const R = ARCH_R + 0.04; const y0 = 0.47
        const dx = Math.sqrt(R * R - (y0 - CARRY.hub) ** 2)
        const pts: Array<[number, number]> = [[DOOR_B, y0], [AX - dx, y0]]
        const n = near ? 14 : 6
        for (let k = 1; k < n; k++) {
          const t0 = Math.atan2(y0 - CARRY.hub, -dx); const t1 = Math.atan2(y0 - CARRY.hub, dx)
          const t = lerp(t0, t1, k / n)
          pts.push([AX + Math.cos(t) * R, CARRY.hub + Math.sin(t) * R])
        }
        pts.push([AX + dx, y0], [DOOR_F, y0])
        for (let k = 0; k < pts.length - 1; k++) {
          const [xa, ya] = pts[k] as [number, number]; const [xb, yb] = pts[k + 1] as [number, number]
          const nx = -(yb - ya); const ny = xb - xa; const l = Math.hypot(nx, ny) || 1
          const w = 0.0022
          const ox = nx / l * w; const oy = ny / l * w
          const z = (y: number) => zHalf(y) + 0.0009
          S.face(new Vector3(xa - ox, ya - oy, z(ya)), new Vector3(xb - ox, yb - oy, z(yb)), new Vector3(xb + ox, yb + oy, z(yb)), new Vector3(xa + ox, ya + oy, z(ya)))
        }
      }
      S.part = PART.body
      // The intake on the cab's flank behind the door: a pressed panel of louvres, each slot a shadow under a lip.
      if (near) {
        const zv = zHalf(0.95)
        for (let k = 0; k < 6; k++) {
          const y = 0.88 + k * 0.024
          S.set({ ch: CH.trim, col: '#060606', grime: 0.5 })
          S.face(new Vector3(0.27, y - 0.006, zv + 0.0006), new Vector3(0.41, y - 0.006, zv + 0.0006), new Vector3(0.41, y + 0.006, zv + 0.0006), new Vector3(0.27, y + 0.006, zv + 0.0006))
          paint(0.45)
          S.face(new Vector3(0.27, y + 0.006, zv + 0.0006), new Vector3(0.41, y + 0.006, zv + 0.0006), new Vector3(0.41, y + 0.009, zv + 0.006), new Vector3(0.27, y + 0.009, zv + 0.006))
        }
      }
    })
  }

  // ------------------------------------------------------------ the bed
  {
    // The deck: a steel floor with pressed ribs along it, its edges rusting.
    const ribs = far ? 0 : 9
    S.set({ ch: CH.paint, col: WHITE, grime: 0.3 })
    S.box((BED0 + BED1) / 2, DECK - 0.025, 0, (BED0 - BED1) / 2, 0.025, BEDW, far ? '' : '')
    S.set({ ch: CH.paint, col: WHITE, grime: 0.55 })
    for (let k = 0; k < ribs; k++) {
      const z = lerp(-BEDW + 0.08, BEDW - 0.08, k / (ribs - 1))
      S.rbox((BED0 + BED1) / 2, DECK + 0.004, z, (BED0 - BED1) / 2 - 0.03, 0.006, 0.018, 0.005, 1)
    }
    // The sill under each drop side, a channel where the hinges and hooks are.
    S.set({ ch: CH.paint, col: WHITE, grime: 0.7 })
    S.both(() => { S.box((BED0 + BED1) / 2, DECK - 0.045, BEDW + 0.005, (BED0 - BED1) / 2, 0.035, 0.02) })
    S.box(BED1 - 0.005, DECK - 0.045, 0, 0.02, 0.035, BEDW)
    // The headboard and the guard frame of tubes above it.
    S.set({ ch: CH.paint, col: WHITE, grime: 0.4 })
    S.box(BED0 + 0.012, DECK + 0.17, 0, 0.012, 0.17, BEDW + 0.01)
    if (!far) {
      S.set({ ch: CH.paint, col: WHITE, grime: 0.45 })
      const top = 1.58
      S.both(() => { S.tube([new Vector3(BED0 + 0.012, DECK + 0.33, BEDW - 0.02), new Vector3(BED0 + 0.012, top, BEDW - 0.04)], 0.018, near ? 8 : 5) })
      S.tube([new Vector3(BED0 + 0.012, top, -BEDW + 0.04), new Vector3(BED0 + 0.012, top, BEDW - 0.04)], 0.018, near ? 8 : 5)
      const bars = near ? 9 : 4
      for (let k = 0; k < bars; k++) {
        const z = lerp(-BEDW + 0.12, BEDW - 0.12, k / (bars - 1))
        S.tube([new Vector3(BED0 + 0.012, DECK + 0.33, z), new Vector3(BED0 + 0.012, top, z)], 0.007, 5)
      }
      S.tube([new Vector3(BED0 + 0.012, 1.15, -BEDW + 0.03), new Vector3(BED0 + 0.012, 1.15, BEDW - 0.03)], 0.01, 5)
    }
    // The drop sides on their hinges: pressed panels with a rolled top rail.
    const gate = (part: number, x0: number, x1: number, z: number, along: 'x' | 'z') => {
      S.part = part
      S.set({ ch: CH.paint, col: WHITE, grime: 0.5 })
      const t = 0.014
      if (along === 'x') {
        S.box((x0 + x1) / 2, DECK + GATE / 2, z, (x0 - x1) / 2, GATE / 2, t)
        if (!far) {
          S.set({ grime: 0.75 })
          S.rbox((x0 + x1) / 2, DECK + GATE - 0.01, z, (x0 - x1) / 2, 0.016, t + 0.006, 0.01, 1)
          S.set({ grime: 0.45 })
          for (const yy of [0.09, 0.18]) { S.rbox((x0 + x1) / 2, DECK + yy, z + Math.sign(z) * 0.008, (x0 - x1) / 2 - 0.05, 0.014, 0.006, 0.006, 1) }
        }
      } else {
        S.box(x0, DECK + GATE / 2, 0, t, GATE / 2, BEDW)
        if (!far) {
          S.set({ grime: 0.75 })
          S.rbox(x0, DECK + GATE - 0.01, 0, t + 0.006, 0.016, BEDW, 0.01, 1)
          S.set({ grime: 0.45 })
          for (const yy of [0.09, 0.18]) { S.rbox(x0 - 0.008, DECK + yy, 0, 0.006, 0.014, BEDW - 0.05, 0.006, 1) }
        }
      }
      S.part = PART.body
    }
    gate(PART_K.gateR, BED0 - 0.03, BED1 + 0.02, BEDW + 0.014, 'x')
    gate(PART_K.gateL, BED0 - 0.03, BED1 + 0.02, -BEDW - 0.014, 'x')
    gate(PART_K.gateT, BED1 - 0.016, 0, 0, 'z')
    if (!far) {
      // Hinges at the sides' feet, rope hooks under the sill, lever latches at the tail's corners.
      S.both((side) => {
        const zo = BEDW + 0.028
        // The hinges: a knuckle on the pin at the side's foot, one leaf down the sill, the other up the side.
        for (const x of [-0.12, -0.75, -1.4]) {
          S.set({ ch: CH.steel, col: '#cfcfc8', grime: 0.85 })
          S.at(x, DECK - 0.002, zo + 0.006, () => S.lathe([[-0.035, 0.0085], [0.035, 0.0085]], near ? 8 : 5, false))
          S.box(x, DECK - 0.03, zo - 0.008, 0.028, 0.024, 0.003)
          S.part = side > 0 ? PART_K.gateR : PART_K.gateL
          S.box(x, DECK + 0.03, zo + 0.002, 0.026, 0.028, 0.003)
          S.part = PART.body
        }
        // Rope hooks: bent rod welded under the sill's lip, open downward and out.
        S.set({ ch: CH.steel, col: '#c9c8c0', grime: 0.9 })
        for (const x of [0.06, -0.38, -0.82, -1.26, -1.62]) {
          S.tube([new Vector3(x, DECK - 0.07, BEDW + 0.022), new Vector3(x, DECK - 0.1, BEDW + 0.045), new Vector3(x, DECK - 0.095, BEDW + 0.068), new Vector3(x, DECK - 0.072, BEDW + 0.074)], 0.0055, 5)
          S.box(x, DECK - 0.066, BEDW + 0.024, 0.016, 0.008, 0.002)
        }
        // The lever latches at each end of the side: a plate on the side's end, the lever across it, and on the
        // post (the headboard's, the tail's) the catch it closes over.
        if (near) {
          for (const [x, dir] of [[BED0 - 0.06, 1], [BED1 + 0.05, -1]] as Array<[number, number]>) {
            S.part = side > 0 ? PART_K.gateR : PART_K.gateL
            S.set({ ch: CH.steel, col: '#d2d1ca', grime: 0.8 })
            S.box(x, DECK + 0.2, zo + 0.004, 0.022, 0.032, 0.003)
            S.at(x, DECK + 0.2, zo + 0.012, () => S.box(dir * 0.012, 0, 0, 0.032, 0.006, 0.005), 0, 0, dir * 0.35)
            S.part = dir > 0 ? PART.body : PART_K.gateT
            S.set({ ch: CH.steel, col: '#bdbcb5', grime: 0.9 })
            S.box(x + dir * 0.042, DECK + 0.2, zo + 0.006, 0.008, 0.012, 0.008)
            S.part = PART.body
          }
        }
        S.set({ ch: CH.steel, col: '#cfcfc8', grime: 0.8 })
      })
      // The tail's hooks, two under its sill.
      S.set({ ch: CH.steel, col: '#c9c8c0', grime: 0.9 })
      for (const z of [-0.45, 0.45]) {
        S.tube([new Vector3(BED1 - 0.02, DECK - 0.07, z), new Vector3(BED1 - 0.045, DECK - 0.1, z), new Vector3(BED1 - 0.068, DECK - 0.095, z), new Vector3(BED1 - 0.074, DECK - 0.072, z)], 0.0055, 5)
      }
      // What a working bed carries: dry soil swept into the troughs between the ribs and along the sides' feet,
      // a few dead leaves, a twist of string.
      const r = makeRng(31)
      S.set({ ch: CH.ground, col: '#7a6448', grime: 0, part: PART.body })
      const blots = near ? 26 : 9
      for (let k = 0; k < blots; k++) {
        // More toward the corners and the sides, where a broom does not reach.
        const edge = r() < 0.55
        const x = edge ? (r() < 0.5 ? lerp(BED1 + 0.05, BED1 + 0.4, r()) : lerp(-1.2, 0.05, r())) : lerp(BED1 + 0.1, BED0 - 0.1, r())
        const z = edge ? (r() < 0.5 ? -1 : 1) * lerp(BEDW - 0.12, BEDW - 0.02, r()) : lerp(-BEDW + 0.1, BEDW - 0.1, r())
        const rad = lerp(0.03, edge ? 0.12 : 0.07, r())
        // Dry soil is pale, a little darker than the dusty white it lies on: low contrast, never a hole.
        const tone = 0.85 + 0.2 * r()
        S.set({ col: new Color('#a8957a').multiplyScalar(tone) })
        const n = near ? 14 : 6
        const ph = r() * 6
        const pts: Vector3[] = []
        for (let i = 0; i < n; i++) {
          const a = i / n * Math.PI * 2
          const rr = rad * (0.78 + 0.16 * Math.sin(a * 2 + ph) + 0.08 * Math.sin(a * 5 + ph * 2))
          // Long along the bed: the troughs between the ribs run fore and aft.
          pts.push(new Vector3(x + Math.cos(a) * rr * 1.8, DECK + 0.0015, Math.max(-BEDW + 0.005, Math.min(BEDW - 0.005, z + Math.sin(a) * rr * 0.6))))
        }
        const c = new Vector3(x, DECK + 0.0025, Math.max(-BEDW + 0.005, Math.min(BEDW - 0.005, z)))
        for (let i = 0; i < n; i++) { const a = pts[i] as Vector3; const b = pts[(i + 1) % n] as Vector3; S.face(c, b, a, a) }
      }
      if (near) {
        for (let k = 0; k < 9; k++) {
          const x = lerp(BED1 + 0.06, BED0 - 0.08, r()); const z = lerp(-BEDW + 0.05, BEDW - 0.05, r())
          S.set({ ch: CH.ground, col: r() < 0.5 ? '#6d4a26' : '#8a6a38' })
          S.at(x, DECK + 0.009, z, () => S.face(new Vector3(-0.025, 0, 0), new Vector3(0, 0.002, 0.012), new Vector3(0.028, 0, 0), new Vector3(0, 0.002, -0.011)), r() * 6)
        }
      }
    }
    // Under the bed: the frame, the tail lamps at the corners, the plate on its bracket, mud flaps.
    S.set({ ch: CH.under, col: '#1a1714', grime: 0.8 })
    S.both(() => { S.box(-0.6, 0.47, 0.42, 1.1, 0.06, 0.03) })
    S.box(-0.4, 0.49, 0, 0.03, 0.06, 0.42)
    S.box(BED1 + 0.04, 0.5, 0, 0.03, 0.04, 0.62)
    S.both((side) => {
      S.set({ ch: CH.satin, col: '#111', grime: 0.4 })
      S.box(BED1 + 0.02, 0.52, 0.56, 0.03, 0.05, 0.09)
      if (!far) {
        S.set({ ch: CH.lens, col: RED_LENS, lamp: LAMP.tail })
        S.box(BED1 - 0.012, 0.535, 0.59, 0.003, 0.03, 0.05)
        S.set({ ch: CH.lens, col: AMBER_LENS, lamp: side > 0 ? LAMP.indRight : LAMP.indLeft })
        S.box(BED1 - 0.012, 0.535, 0.515, 0.003, 0.03, 0.022)
        S.set({ ch: CH.lens, col: CLEAR_LENS, lamp: LAMP.reverse })
        S.box(BED1 - 0.012, 0.495, 0.56, 0.003, 0.008, 0.06)
        S.set({ lamp: LAMP.none, ch: CH.trim, col: '#0b0b0b', grime: 0.7 })
        // The mud flaps: black rubber hung from a steel strip, the rear ones behind the wheels under the bed, the
        // front ones behind the front wheels under the cab; their lower edges curl back a little and carry dried mud.
        for (const [xf, z0, z1, y0, y1] of [[-AX - 0.27, 0.47, 0.66, 0.13, 0.43], [AX - 0.31, 0.52, 0.66, 0.2, 0.42]] as Array<[number, number, number, number, number]>) {
          S.set({ ch: CH.trim, col: '#0b0b0b', grime: 0.3 })
          const rows: Vector3[][] = []
          for (const f of [0, 0.5, 0.85, 1]) {
            const y = lerp(y1, y0, f)
            const back = 0.03 * Math.max(0, f - 0.5) ** 2 * 4
            rows.push([new Vector3(xf - back, y, z0), new Vector3(xf - back, y, z1)])
          }
          S.patch(rows, { pick: (i) => ({ grime: i >= 2 ? 0.6 : 0.25 }) })
          S.patch(rows, { flip: true, pick: (i) => ({ grime: i >= 2 ? 0.6 : 0.25 }) })
          S.set({ ch: CH.steel, col: '#2a2826', grime: 0.9 })
          S.box(xf + 0.004, y1 - 0.015, (z0 + z1) / 2, 0.004, 0.015, (z1 - z0) / 2 + 0.005)
          S.set({ ch: CH.under, col: '#5a4630', grime: 1 })
          S.box(xf + 0.0015, y0 + 0.04, (z0 + z1) / 2, 0.0015, 0.035, (z1 - z0) / 2 - 0.01)
        }
      } else {
        S.set({ ch: CH.lens, col: RED_LENS, lamp: LAMP.tail })
        S.box(BED1 - 0.012, 0.52, 0.56, 0.003, 0.04, 0.08)
      }
    })
    if (!far) {
      S.set({ ch: CH.decal, lamp: LAMP.none })
      S.decal(new Vector3(BED1 - 0.02, 0.46, 0), new Vector3(0, 0, 1), new Vector3(0, 1, 0), 0.165, 0.0825, ATLAS.keiPlate)
      S.set({ ch: CH.satin, col: '#111' })
      S.box(BED1 - 0.01, 0.46, 0, 0.008, 0.09, 0.17)
      S.set({ ch: CH.chrome, col: '#ffffff', grime: 0.6 })
      S.at(BED1 - 0.024, 0.46 + 0.054, 0.115, () => { S.with(new Matrix4().makeRotationZ(Math.PI / 2), () => S.lathe([[0, 0.012], [0.006, 0.011], [0.008, 0]], 8)) })
      S.at(BED1 - 0.024, 0.46 + 0.054, -0.115, () => { S.with(new Matrix4().makeRotationZ(Math.PI / 2), () => S.lathe([[0, 0.008], [0.003, 0.007], [0.004, 0]], 6)) })
      S.set({ ch: CH.lens, col: CLEAR_LENS, lamp: LAMP.plate })
      S.box(BED1 - 0.02, 0.56, 0, 0.012, 0.01, 0.04)
      S.set({ lamp: LAMP.none })
    }
  }

  // ------------------------------------------------------------ the wheels
  {
    const at: Array<[number, number, number]> = [[PART.wheelFL, AX, -CARRY.trackF / 2], [PART.wheelFR, AX, CARRY.trackF / 2], [PART.wheelRL, -AX, -CARRY.trackR / 2], [PART.wheelRR, -AX, CARRY.trackR / 2]]
    for (const [id, x, z] of at) {
      S.set({ part: id })
      S.at(x, CARRY.hub, z, () => { S.with(new Matrix4().makeScale(1, 1, z > 0 ? 1 : -1), () => steelWheel(S, q.wheel)) })
    }
    S.set({ part: PART.body })
  }

  // ------------------------------------------------------------ inside, and the load
  if (!far) {
    cab(S, lod)
    load(S, lod)
  }

  // From far the patch it stands on is drawn with it: one draw fewer from the air.
  if (far) { const P = KEI_PATCH; farPatch(S, P.cx, P.cz, P.hl, P.hw, P.seed, '#4c3f31') }
  return { opaque: S.geometry(), glass: far ? null : G.geometry() }
}

/** A ten-inch pressed steel wheel, painted, with four nuts and a small chrome cap; on its tyre. */
function steelWheel (S: Shape, lod: Lod) {
  const { tyreR: r, tyreW: w, rimR: rr } = CARRY
  tyre(S, r, w, rr, lod, { letters: ATLAS.keiTyre })
  const seg = lod === 'near' ? 36 : lod === 'mid' ? 16 : 8
  const face = w / 2 - 0.012
  S.with(new Matrix4().makeRotationY(-Math.PI / 2), () => {
    S.set({ ch: CH.steel, col: '#d6d6cf', grime: 0.6 })
    S.lathe([[-w / 2 + 0.01, rr - 0.004], [face, rr], [face + 0.003, rr - 0.008], [face - 0.012, rr - 0.018], [face - 0.014, 0.085], [face - 0.004, 0.075], [face - 0.002, 0.05]], seg)
    S.set({ ch: CH.under, col: '#1a1a1a' })
    S.lathe([[face - 0.014, 0.085], [-w / 2 + 0.01, rr - 0.004]], Math.max(6, seg / 3))
    // The disc's back, seen through the far wheel from the side: both faces.
    S.lathe([[face - 0.02, 0], [face - 0.02, rr - 0.006]], Math.max(6, seg / 2))
    S.lathe([[face - 0.02, rr - 0.006], [face - 0.02, 0]], Math.max(6, seg / 2))
    S.set({ ch: CH.chrome, col: '#ffffff', grime: 0.4 })
    S.lathe([[face - 0.002, 0.052], [face + 0.012, 0.045], [face + 0.022, 0.025], [face + 0.025, 0]], seg)
  })
  if (lod === 'far') { return }
  // The wheel's vent holes as dark ovals, and four nuts.
  S.set({ ch: CH.under, col: '#0a0a0a' })
  for (let k = 0; k < 4; k++) {
    const a = (k + 0.5) / 4 * Math.PI * 2
    S.at(Math.cos(a) * 0.095, Math.sin(a) * 0.095, face - 0.0135, () => { S.with(new Matrix4().makeRotationZ(a), () => S.box(0, 0, 0, 0.012, 0.007, 0.001)) })
  }
}

/** The cab inside: the bench, the wheel, the shifter, the dash. */
function cab (S: Shape, lod: Lod) {
  const near = lod === 'near'
  S.set({ part: PART.body, grime: 0.3 })
  S.set({ ch: CH.vinyl, col: '#2a2a2a' })
  S.face(new Vector3(1.4, 0.6, -0.68), new Vector3(1.4, 0.6, 0.68), new Vector3(XB + 0.02, 0.6, 0.68), new Vector3(XB + 0.02, 0.6, -0.68))
  // The bench: one cushion and one back, grey-blue vinyl with piping.
  S.set({ ch: CH.vinyl, col: VINYL, grime: 0.1 })
  S.rbox(0.52, 0.82, 0, 0.24, 0.06, 0.64, 0.04, near ? 2 : 1)
  S.at(XB + 0.08, 0.86, 0, () => { S.rbox(0, 0.24, 0, 0.05, 0.25, 0.64, 0.04, near ? 2 : 1) }, 0, 0, 0.18)
  S.rbox(0.62, 0.7, 0, 0.14, 0.1, 0.64, 0.02, 1)
  // The cab's inside skin: the back wall and the roof lining, the cab's white inside, in its own shade.
  S.set({ ch: CH.plastic, col: '#cfcdc4' })
  S.face(new Vector3(XB + 0.015, 0.6, 0.67), new Vector3(XB + 0.015, 0.6, -0.67), new Vector3(XB + 0.015, 1.62, -0.62), new Vector3(XB + 0.015, 1.62, 0.62))
  S.face(new Vector3(XB + 0.02, 1.62, -0.62), new Vector3(1.2, 1.62, -0.62), new Vector3(1.2, 1.62, 0.62), new Vector3(XB + 0.02, 1.62, 0.62))
  // The header over the screen, between the lining and the screen's rubber, and the two vinyl sun visors folded up.
  S.face(new Vector3(1.2, 1.62, 0.62), new Vector3(1.2, 1.62, -0.62), new Vector3(xFront(1.585) - 0.012, 1.585, -0.6), new Vector3(xFront(1.585) - 0.012, 1.585, 0.6))
  S.set({ ch: CH.vinyl, col: '#8a877e', grime: 0.2 })
  for (const z of [0.31, -0.31]) {
    S.rbox(1.11, 1.605, z, 0.075, 0.008, 0.165, 0.006, 1)
    S.set({ ch: CH.steel, col: '#8d8c86' })
    S.box(1.17, 1.612, z + (z > 0 ? -0.15 : 0.15), 0.01, 0.006, 0.012)
    S.set({ ch: CH.vinyl, col: '#8a877e' })
  }
  if (near) {
    // The small mirror in the middle of the header.
    S.set({ ch: CH.plastic, col: '#1a1a1a' })
    S.tube([new Vector3(1.17, 1.6, 0.0), new Vector3(1.15, 1.56, 0.0)], 0.005, 4)
    S.rbox(1.145, 1.54, 0.0, 0.012, 0.025, 0.075, 0.008, 1)
    S.set({ ch: CH.reflector, col: '#5d6569' })
    S.face(new Vector3(1.132, 1.518, 0.07), new Vector3(1.132, 1.518, -0.07), new Vector3(1.132, 1.562, -0.07), new Vector3(1.132, 1.562, 0.07))
  }
  // The doors inside: a hardboard card in grey vinyl over the lower half, the door's own painted steel above it up
  // to the glass, the frame round the glass; a window winder, a pull, the chrome release.
  S.both((side) => {
    S.part = side > 0 ? PART_K.doorR : PART_K.doorL
    const zi = 0.668
    S.set({ ch: CH.vinyl, col: '#40434a', grime: 0.25 })
    S.face(new Vector3(1.27, 0.6, zi), new Vector3(0.5, 0.6, zi), new Vector3(0.5, 0.97, zi), new Vector3(1.27, 0.97, zi))
    S.set({ ch: CH.plastic, col: '#c7c5bc', grime: 0.15 })
    S.face(new Vector3(1.28, 0.97, zi + 0.004), new Vector3(0.49, 0.97, zi + 0.004), new Vector3(0.49, 1.12, zi + 0.004), new Vector3(1.28, 1.12, zi + 0.004))
    // The window's sill, rolled over toward the glass; the frame round the glass inside.
    S.box(0.885, 1.122, zi + 0.012, 0.395, 0.006, 0.012)
    for (const [x0, x1, y0, y1] of [[0.49, 1.28, 1.515, 1.55], [0.49, 0.525, 1.12, 1.55], [1.245, 1.28, 1.12, 1.55]] as Array<[number, number, number, number]>) {
      S.face(new Vector3(x1, y0, zi + 0.006), new Vector3(x0, y0, zi + 0.006), new Vector3(x0, y1, zi + 0.006), new Vector3(x1, y1, zi + 0.006))
    }
    if (near) {
      // The winder: a boss, the crank's arm and its knob.
      S.set({ ch: CH.chrome, col: '#ffffff', grime: 0.3 })
      S.at(0.68, 0.86, zi - 0.012, () => S.with(new Matrix4().makeRotationY(Math.PI / 2), () => S.lathe([[0, 0.016], [0.012, 0.012], [0.014, 0]], 10)))
      S.at(0.68, 0.86, zi - 0.024, () => S.box(0.04, 0.012, 0, 0.045, 0.006, 0.003), 0, 0, 0.5)
      S.set({ ch: CH.plastic, col: '#151515' })
      S.at(0.68 + Math.cos(0.5) * 0.08, 0.86 + Math.sin(0.5) * 0.08, zi - 0.04, () => S.with(new Matrix4().makeRotationY(Math.PI / 2), () => S.lathe([[-0.012, 0.008], [0.0, 0.01], [0.014, 0.007]], 8, false)))
      // The pull: a black bar on two posts.
      S.box(0.92, 0.95, zi - 0.03, 0.11, 0.01, 0.009)
      for (const x of [0.82, 1.02]) { S.box(x, 0.95, zi - 0.015, 0.01, 0.01, 0.015) }
      // The release, a chrome lever in its cup ahead of the pull.
      S.set({ ch: CH.satin, col: '#1a1a1a' })
      S.box(1.15, 1.02, zi - 0.003, 0.035, 0.018, 0.004)
      S.set({ ch: CH.chrome, col: '#ffffff', grime: 0.3 })
      S.box(1.15, 1.02, zi - 0.01, 0.028, 0.006, 0.004)
    }
    S.part = PART.body
  })
  // The dash, as the Carry's: a painted steel panel the cab's width; along the screen's foot a flat black tray with a
  // rolled lip toward the seat; under it on the passenger's side an open parcel shelf; in the middle the vent and the
  // heater's three levers; before the driver the speedometer's pod; the column through the panel below.
  const IN = '#c3c1b8'
  const dz = 0.645
  S.set({ ch: CH.plastic, col: '#1c1c1c', grime: 0.25 })
  S.box(1.32, 1.085, 0, 0.1, 0.012, dz)
  S.rbox(1.222, 1.1, 0, 0.014, 0.02, dz, 0.01, near ? 2 : 1)
  S.set({ ch: CH.plastic, col: IN, grime: 0.15 })
  // The upper band, the whole width.
  S.box(1.25, 1.035, 0, 0.025, 0.045, dz)
  // Before the driver, down to the column.
  S.box(1.28, 0.9, (0.06 + dz) / 2, 0.03, 0.09, (dz - 0.06) / 2)
  // The parcel shelf: its floor, the dark back of it, its lip, and the panel down to the floor.
  const zs0 = -dz; const zs1 = -0.11; const zm = (zs0 + zs1) / 2; const zh = (zs1 - zs0) / 2
  S.box(1.31, 0.9, zm, 0.08, 0.008, zh)
  S.set({ col: '#2c2b28' })
  S.box(1.385, 0.945, zm, 0.004, 0.045, zh)
  S.set({ col: IN })
  S.box(1.236, 0.912, zm, 0.012, 0.02, zh)
  S.box(1.345, 0.75, zm, 0.01, 0.14, zh)
  // The middle: a black plate with the vent above and the heater's levers in their slots below.
  S.set({ ch: CH.plastic, col: '#171717' })
  S.box(1.226, 0.94, -0.025, 0.006, 0.06, 0.08)
  S.box(1.222, 1.035, -0.025, 0.006, 0.03, 0.08)
  if (near) {
    S.set({ col: '#2e2e2e' })
    for (let k = 0; k < 4; k++) { S.box(1.214, 1.017 + k * 0.012, -0.025, 0.004, 0.003, 0.072) }
    for (let k = 0; k < 3; k++) {
      const y = 0.912 + k * 0.024
      S.set({ col: '#050505' })
      S.box(1.219, y, -0.025, 0.002, 0.0035, 0.06)
      S.set({ ch: CH.chrome, col: '#ffffff', grime: 0.2 })
      S.box(1.21, y, -0.025 + ([-0.03, 0.01, 0.035][k] as number), 0.008, 0.004, 0.004)
      S.set({ ch: CH.plastic, col: '#0c0c0c' })
      S.box(1.2, y, -0.025 + ([-0.03, 0.01, 0.035][k] as number), 0.006, 0.008, 0.009)
      S.set({ ch: CH.plastic, col: '#171717' })
    }
    // Knobs on the driver's side under the pod: the lamps, the wipers, the choke.
    S.set({ ch: CH.plastic, col: '#111' })
    for (const z of [0.12, 0.47, 0.56]) { S.at(1.248, 1.0, z, () => S.with(new Matrix4().makeRotationY(Math.PI / 2), () => S.lathe([[-0.01, 0.012], [0.0, 0.012], [0.012, 0.009], [0.014, 0]], 8, false))) }
  }
  // The speedometer in a small pod standing on the pad, seen through the wheel's upper half.
  S.set({ ch: CH.plastic, col: '#161616' })
  S.rbox(DIAL.x + 0.037, DIAL.y, DIAL.z, 0.035, 0.062, 0.068, 0.02, near ? 2 : 1)
  S.rbox(DIAL.x + 0.02, DIAL.y + 0.058, DIAL.z, 0.03, 0.01, 0.07, 0.008, 1)
  if (near) {
    S.set({ ch: CH.gauge, lamp: LAMP.dash })
    S.decal(new Vector3(DIAL.x, DIAL.y, DIAL.z), new Vector3(0, 0, 1), new Vector3(0, 1, 0), DIAL.r, DIAL.r, ATLAS.keiDial)
    // Its needle on a pivot of its own, made pointing up.
    S.set({ part: PART_K.needleS, ch: CH.plastic, col: '#ff6a1a' })
    S.box(DIAL.x - 0.005, DIAL.y + 0.016, DIAL.z, 0.001, 0.021, 0.0014)
    S.set({ part: PART.body, col: '#0e0e0e', lamp: LAMP.none })
    S.box(DIAL.x - 0.007, DIAL.y, DIAL.z, 0.002, 0.005, 0.005)
  }
  // The A pillars from inside: painted steel between the screen's edge and the door's frame, narrow, in shade.
  S.set({ ch: CH.plastic, col: '#bebcb3', grime: 0.15 })
  S.both(() => {
    const a = (y: number) => new Vector3(xFront(y) - 0.014, y, zHalf(y) - 0.05)
    const b = (y: number) => new Vector3(xFront(y) - 0.05, y, zHalf(y) - 0.014)
    S.face(b(1.12), a(1.12), a(1.6), b(1.6))
  })
  // The long shifter from the floor in its rubber boot, the pattern on its knob.
  S.set({ ch: CH.trim, col: '#111' })
  S.at(0.92, 0.6, 0.02, () => S.with(new Matrix4().makeRotationZ(Math.PI / 2), () => S.lathe([[0, 0.055], [0.03, 0.04], [0.07, 0.016], [0.09, 0.01]], 8)))
  S.set({ ch: CH.steel, col: '#1b1b1b' })
  S.tube([new Vector3(0.92, 0.6, 0.02), new Vector3(0.88, 0.85, 0.03), new Vector3(0.8, 1.05, 0.04)], 0.007, 5)
  S.set({ ch: CH.plastic, col: '#0d0d0d' })
  S.rbox(0.795, 1.07, 0.04, 0.02, 0.02, 0.02, 0.018, 2)
  // The steering wheel on its own pivot: thin, black, three spokes, on a steep column.
  S.set({ part: PART.steering, ch: CH.plastic, col: '#151515' })
  S.at(WHEEL.x, WHEEL.y, WHEEL.z, () => {
    S.with(new Matrix4().makeRotationZ(-0.95), () => {
      const rim: Vector3[] = []
      const n = near ? 28 : 10
      for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2; rim.push(new Vector3(0, Math.cos(a) * 0.18, Math.sin(a) * 0.18)) }
      S.tube(rim, 0.01, near ? 6 : 4)
      for (const a of [Math.PI / 2, -Math.PI / 2, Math.PI]) { S.tube([new Vector3(0, 0, 0), new Vector3(-0.01, Math.cos(a) * 0.17, Math.sin(a) * 0.17)], 0.008, 4) }
      S.rbox(0.0, 0, 0, 0.02, 0.035, 0.035, 0.015, 1)
      S.tube([new Vector3(0.02, 0, 0), new Vector3(0.3, 0, 0)], 0.022, 6)
    })
  })
  S.set({ part: PART.body })
}

/** On the bed: two old fruit crates and a third on top, a coil of rope and a length of it tied off at a hook. */
function load (S: Shape, lod: Lod) {
  const near = lod === 'near'
  const crate = (x: number, y: number, z: number, yaw: number, tone: number) => {
    S.at(x, y, z, () => {
      const L = 0.23; const W = 0.165; const H = 0.15
      S.set({ ch: CH.wood, col: CRATE.clone().multiplyScalar(tone), grime: 0.3 })
      // Corner posts.
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { S.box((sx as number) * (L - 0.012), H, (sz as number) * (W - 0.012), 0.012, H, 0.012) }
      // Slats round the sides with gaps between, and the bottom.
      const rows = near ? 3 : 2
      for (let k = 0; k < rows; k++) {
        const yy = 0.04 + k * (2 * H - 0.06) / (rows - 1)
        S.box(0, yy, W - 0.004, L, 0.028, 0.004); S.box(0, yy, -W + 0.004, L, 0.028, 0.004)
        S.box(L - 0.004, yy, 0, 0.004, 0.028, W); S.box(-L + 0.004, yy, 0, 0.004, 0.028, W)
      }
      S.box(0, 0.006, 0, L, 0.006, W)
    }, yaw)
  }
  crate(-1.38, DECK, 0.36, 0.06, 1)
  crate(-1.38, DECK, -0.08, -0.04, 0.86)
  // The third sits square across the other two, a little back from the headboard.
  crate(-1.38, DECK + 0.3, 0.14, 0.03, 0.93)
  // The rope: a coil lying by the headboard, and a run from the stacked crates to a hook.
  S.set({ ch: CH.rope, col: '#b8a27a', grime: 0.2 })
  const coil: Vector3[] = []
  const turns = 3.2; const n = near ? 90 : 24
  for (let k = 0; k <= n; k++) {
    const a = k / n * turns * Math.PI * 2
    const rad = 0.13 + 0.012 * Math.sin(a * 0.5) + 0.015 * (k / n)
    coil.push(new Vector3(-0.1 + Math.cos(a) * rad, DECK + 0.012 + 0.016 * (k / n) + 0.006 * Math.sin(a * 3), -0.42 + Math.sin(a) * rad))
  }
  S.tube(coil, 0.008, near ? 6 : 4)
  S.tube([new Vector3(-1.2, DECK + 0.6, 0.22), new Vector3(-1.1, DECK + 0.45, 0.45), new Vector3(-1.0, DECK + 0.2, 0.66), new Vector3(-0.95, DECK - 0.07, BEDW + 0.06)], 0.007, 5)
}

/** Places on the bed where a tree in its pot can be set: clear of the crates and the coil, in the root's metres. */
const PLACES: Array<[number, number, number]> = [[-0.32, DECK + 0.01, 0.33], [-0.32, DECK + 0.01, -0.33], [-0.82, DECK + 0.01, 0.33], [-0.82, DECK + 0.01, -0.33], [-0.57, DECK + 0.01, 0]]

function hull (): BufferGeometry {
  const S = new Shape()
  // Inside the skin, so it shades nothing of the truck's own outside.
  S.box(0.8, 1.02, 0, 0.58, 0.58, 0.65)
  S.box((BED0 + BED1) / 2, DECK + GATE / 2 - 0.05, 0, (BED0 - BED1) / 2 - 0.02, GATE / 2 + 0.02, BEDW - 0.03)
  S.box(BED0, 1.1, 0, 0.02, 0.45, BEDW)
  for (const x of [AX, -AX]) { for (const z of [-0.58, 0.58]) { S.box(x, 0.24, z, 0.24, 0.24, 0.07) } }
  return S.geometry()
}

export function keiSpec (): VehicleSpec {
  const atlas = vehicleAtlas()
  const u = vehicleUniforms(atlas)
  u.uFlake.value = 0; u.uChalk.value = 0.65; u.uDust.value = 0.55
  void clamp
  return {
    name: 'keiTruck',
    info: 'keitora',
    infoAt: (ch, _part, p) => {
      if (ch === CH.wood || ch === CH.rope) { return 'crates' }
      if (ch === CH.decal && (p.x > 1.49 || p.x < -1.7) && p.y < 0.7) { return 'numberplate' }
      return undefined
    },
    levels: { near: buildCarry('near'), mid: buildCarry('mid'), far: buildCarry('far') },
    shadow: hull(),
    atlas,
    uniforms: u,
    pivots: [
      { name: 'steerFL', id: -1, at: [AX, CARRY.hub, -CARRY.trackF / 2], parent: 'root' },
      { name: 'steerFR', id: -1, at: [AX, CARRY.hub, CARRY.trackF / 2], parent: 'root' },
      { name: 'wheelFL', id: PART.wheelFL, at: [0, 0, 0], parent: 'steerFL' },
      { name: 'wheelFR', id: PART.wheelFR, at: [0, 0, 0], parent: 'steerFR' },
      { name: 'wheelRL', id: PART.wheelRL, at: [-AX, CARRY.hub, -CARRY.trackR / 2], parent: 'root' },
      { name: 'wheelRR', id: PART.wheelRR, at: [-AX, CARRY.hub, CARRY.trackR / 2], parent: 'root' },
      { name: 'steering', id: PART.steering, at: [WHEEL.x, WHEEL.y, WHEEL.z] },
      { name: 'needleS', id: PART_K.needleS, at: [DIAL.x - 0.005, DIAL.y, DIAL.z] },
      { name: 'wiperA', id: PART_K.wiperA, at: [xFront(1.1) + 0.02, 1.1, 0.55] },
      { name: 'wiperB', id: PART_K.wiperB, at: [xFront(1.1) + 0.02, 1.1, -0.12] },
      { name: 'doorR', id: PART_K.doorR, at: [DOOR_F - 0.01, 0.8, 0.69] },
      { name: 'doorL', id: PART_K.doorL, at: [DOOR_F - 0.01, 0.8, -0.69] },
      { name: 'gateR', id: PART_K.gateR, at: [0, DECK, BEDW + 0.014] },
      { name: 'gateL', id: PART_K.gateL, at: [0, DECK, -BEDW - 0.014] },
      { name: 'gateT', id: PART_K.gateT, at: [BED1 - 0.016, DECK, 0] }
    ],
    doors: {
      driver: { pivot: 'doorR', axis: 'y', angle: 1.15 },
      passenger: { pivot: 'doorL', axis: 'y', angle: -1.15 },
      sideRight: { pivot: 'gateR', axis: 'x', angle: -Math.PI / 2 },
      sideLeft: { pivot: 'gateL', axis: 'x', angle: Math.PI / 2 },
      tail: { pivot: 'gateT', axis: 'z', angle: Math.PI / 2 }
    },
    steerRatio: 14,
    column: [-Math.cos(0.95), Math.sin(0.95), 0],
    seat: [0.52, 0.86, 0.3],
    eyeHeight: 1.45,
    // The flat screen leans back about 20 degrees from upright.
    wipers: { axis: [0.94, 0.34, 0], foot: 1.12, slant: 1.064, z: [0.55, -0.12], reach: 0.44, sweep: 1.75 },
    wheelRadius: CARRY.tyreR - 0.008,
    wheelbase: CARRY.wheelbase,
    track: CARRY.trackF,
    places: PLACES,
    footprint: [1.62, 0.72],
    glassTint: '#a8b6b0'
  }
}
