// The owner's car: a Toyota Crown of the S120 generation (August 1983 to
// September 1987), the four-door pillared hardtop, Royal Saloon, in the
// 5-number size of the 2-litre cars. Built from code (rule 4 allows a model,
// but none of this car exists under a free licence, and the shape is
// straight lines and flat planes that code can hold).
//
// What the real thing is (Toyota's own lineage pages; photographs of the
// hardtop and the sedan from every side on Wikimedia Commons; catalogue
// drawings of the time):
// - 4,690 mm long, 1,690 wide, 1,410 high (the hardtop; the sedan 1,435-1,445),
//   wheelbase 2,720 mm. The 2.8-litre Royal Saloon had longer bumpers (4,860 by
//   1,720) and a 3-number plate; this is the 2-litre (1G-GEU), class 5x, so
//   its plate reads 55. Tread about 1,430 front, 1,440 rear. Tyres
//   195/70 HR14 on 14-inch alloy wheels with many fine radial fins and the lug
//   nuts round a centre cap.
// - The shape: a long, nearly flat bonnet whose middle stands a little proud
//   between two creases that run toward the grille; the bonnet's side edges
//   sit between the wings' flat tops; one crisp shoulder crease runs the whole
//   length at the top of the sides, straight and almost level, rising a few
//   centimetres from nose to tail. The sides fall nearly plumb and tuck under
//   at the sill. Wheel arches round and unflared.
// - The face: an upright grille of fine vertical chrome bars in a chrome
//   frame with the crown at its head; either side a large rectangular
//   headlamp, and an amber corner lamp wrapping round onto the wing. The
//   bumpers are not chrome on this car: body colour, wrapped in resin, with
//   a broad black rubber band and a thin bright line on it, running round
//   the corners to the wheel arches; amber lamps at their ends in front.
// - The glasshouse: a thin A pillar; the hardtop's door glass has no frame,
//   and the B pillar is hidden behind it in black; a broad, crisp C pillar
//   in body colour carries a small crown; the rear screen fairly upright;
//   a squared boot. Chrome drip mouldings along the roof edge, chrome round
//   the screens and along the window line.
// - The tail: wide lamps across the back in smoked red with an amber band
//   and a bright line through them, the plate in a recess between, a small
//   crown above and TOYOTA CROWN at the right of the boot lid.
// - Fender mirrors on the front wings (Japan allowed door mirrors only from
//   1983, and the early cars still wore them on the wings); chrome flap door
//   handles; a black side moulding; a chrome sill strip; mud flaps lettered
//   CROWN; the aerial on the right rear wing; the fuel flap on the left.
// - Japan drives on the left: the steering wheel is on the right.
//
// Measured from the side and rear photographs of the hardtop (scaled by the
// 2,720 mm wheelbase): the roof from the screen's header to the top of the
// rear screen about 1.34 m; the C pillar about 0.31 m wide along the roof and
// 0.62 m along the belt to the boot (the rear door's glass ends over the front
// of the rear wheel arch), and seen square from behind about 0.25 m of it
// either side of the rear screen, 0.37 m round its curve; the rear screen
// about 0.30 m long in plan for a 0.38 m drop, about 52 degrees from level,
// narrower than the roof (0.94 m at its top, 1.04 m at its foot); the roof rail
// over the side glass about 55 mm of paint between drip and window chrome.
//
// Colour: dark blue metallic (the shade of the period's ダークブルー
// メタリック). An older owner's Crown was more often a dark, sober colour
// than the white of the young 'high-society car' buyers; a dark lacquer
// also shows best what makes a kept car beautiful, the sky sliding along its
// panels. The interior is grey velour, with lace on the headrests and the
// seat backs and a tissue box in a lace cover on the parcel shelf.
//
// Coordinates: metres, x forward from the middle of the wheelbase, y up from
// the ground, z to the right. The root is scaled to the scene (M = 2.5).

import { Vector3, Matrix4, Color, type BufferGeometry } from 'three'
import { Shape, CH, LAMP, PART, curve, tyre, stations, vehicleUniforms, farPatch, patchEdge, type Lod, type Station, type VehicleSpec } from './vehicleParts'
import { ATLAS, vehicleAtlas } from './plates'
import { clamp, smooth, lerp } from './rng'


/** The ground it is parked on (vehicles.ts lays it near; far, the body draws it): centre, half length and width, metres. */
export const CROWN_PATCH = { cx: -0.2, cz: 0, hl: 3.3, hw: 1.7, seed: 1.3 }
// ---------------------------------------------------------------- dimensions

export const CROWN = {
  length: 4.69, width: 1.69, height: 1.41, wheelbase: 2.72, trackF: 1.43, trackR: 1.44,
  /** 195/70 R14: 14 x 25.4 + 2 x 0.7 x 195 mm across. */
  tyreR: 0.314, tyreW: 0.195, rimR: 0.178,
  /** The axles' height: the radius less the tyre's squash under the car's weight. */
  hub: 0.302
}
const AX = CROWN.wheelbase / 2
const XF = 2.235 // the face of the grille and the bonnet's nose
const XR = -2.355 // the boot lid's tail
const ARCH_R = 0.395

/** Paint and trim. */
const BLUE = new Color('#20335a')
const SILVER = new Color('#b8bcc0')
const GREY_VELOUR = new Color('#4c4c52')
const LINER = new Color('#55524d')
const DASH = new Color('#2f3033')
const CARPET = new Color('#3b3e46')
const SATIN = new Color('#121314')
const RED_LENS = new Color('#a3141a')
const AMBER_LENS = new Color('#e7860f')
const CLEAR_LENS = new Color('#d8dde0')

// ---------------------------------------------------------------- the lines of the body

/** The shoulder crease's height: straight, rising a little from nose to tail. */
const yBelt = (x: number) => 0.80 + (XF - x) * 0.0312
/** Its half width: full along the doors, drawn in a little at the corners in plan. */
const zC = (x: number) => 0.838 - 0.042 * smooth(1.75, XF, x) ** 2 - 0.034 * smooth(-1.85, XR, x) ** 2
/** Where the window glass meets the door's top, inboard of the crease. */
const zG = (x: number) => zC(x) - 0.072
const yG = (x: number) => yBelt(x) + 0.012

const XWS = 0.80 // the windscreen's foot
const XRF = 0.02 // the roof's front
const XRR = -1.32 // the roof's back: a long roof, the C pillar broad and upright behind the rear door
const XBL = -1.62 // the rear screen's foot: a modest screen, set steeply
const xBonnet = 0.88

/** The glasshouse's centre line: screen, roof, rear screen. */
const yTop = curve([[XWS, 0.915], [0.55, 1.07], [0.3, 1.215], [0.1, 1.335], [XRF, 1.368], [-0.15, 1.39], [-0.5, 1.398], [-0.9, 1.393], [-1.12, 1.385], [XRR, 1.368], [-1.37, 1.31], [-1.5, 1.135], [XBL, 0.99]])
/** The top's edge (the roof's drip line, the pillars): half width and height. */
const zEdge = curve([[XWS, 0.765], [0.5, 0.71], [0.2, 0.655], [XRF, 0.625], [-0.5, 0.605], [-1.0, 0.61], [XRR, 0.628], [-1.48, 0.69], [XBL, 0.765]])
function yEdge (x: number) {
  if (x >= XRF) { return lerp(1.334, yG(XWS) + 0.018, (x - XRF) / (XWS - XRF)) }
  if (x <= XRR) { return lerp(1.338, yG(XBL), (XRR - x) / (XRR - XBL)) }
  return lerp(1.334, 1.338, (XRF - x) / (XRF - XRR)) + 0.004 * Math.sin((XRF - x) / (XRF - XRR) * Math.PI)
}

/** The wheel arches: the opening's lower edge at x. */
function archY (x: number) {
  for (const xa of [AX, -AX]) {
    const d = Math.abs(x - xa)
    if (d < ARCH_R) { return CROWN.hub + Math.sqrt(ARCH_R * ARCH_R - d * d) }
  }
  return -1
}

/** The side's section: how far out from the crease's plane at height y (the tuck under at the sill, the fullness of the doors). */
function sideOut (x: number, y: number) {
  const yb = yBelt(x)
  const roll = 0.0105 * smooth(0, 0.075, yb - y)
  // The shoulder crease: a crisp lip along the top, a few millimetres proud, to catch a line of light.
  const crease = 0.004 * (1 - smooth(0.004, 0.016, yb - y))
  const tuck = 0.085 * (1 - smooth(0.17, 0.43, y)) ** 2
  return roll + crease - tuck
}

// ---------------------------------------------------------------- the build

interface Q { st: number, lv: number, deck: number, gh: number, ghz: number, arch: number, wheel: Lod }
const QUALITY: Record<Lod, Q> = {
  near: { st: 0.028, lv: 16, deck: 22, gh: 0.035, ghz: 12, arch: 28, wheel: 'near' },
  mid: { st: 0.06, lv: 10, deck: 12, gh: 0.07, ghz: 8, arch: 16, wheel: 'mid' },
  far: { st: 0.35, lv: 2, deck: 3, gh: 0.32, ghz: 2, arch: 4, wheel: 'far' }
}

/** The door shut lines along the side, and where each door ends. */
const DOOR_F = 0.785; const DOOR_B = -0.285; const DOOR_R = -1.005
const PART_C = { doorFR: 6, doorFL: 7, doorRR: 8, doorRL: 9, bonnet: 10, boot: 11, needleS: 12, needleT: 13, wiperA: 14, wiperB: 15 } as const
/**
 * The binnacle's dials, in the root's metres: their faces stand plumb at `GX`, facing the driver, centred at `GY`;
 * the speedometer outboard (right), the tachometer inboard. The needles turn about x on their own pivots.
 */
const GX = 0.43; const GY = 0.855; const GZ_S = 0.36 + 0.078; const GZ_T = 0.36 - 0.078

function buildCrown (lod: Lod) {
  const q = QUALITY[lod]
  const near = lod === 'near'
  const far = lod === 'far'
  const S = new Shape()
  const G = new Shape()
  const paint = () => S.set({ ch: CH.paint, col: BLUE, grime: 0 })

  // ------------------------------------------------------------ the sides, below the crease
  S.both((side) => {
    paint()
    const gapsX = far ? [] : [DOOR_F, DOOR_B, DOOR_R]
    const keep = [AX + ARCH_R, AX - ARCH_R, -AX + ARCH_R, -AX - ARCH_R, AX + ARCH_R + 0.0008, AX - ARCH_R - 0.0008, -AX + ARCH_R + 0.0008, -AX - ARCH_R - 0.0008, 2.10, 2.15, -2.2]
    // Near the arches the stations close up so the curve is round.
    const xs = stations(-2.33, 2.225, q.st, gapsX, keep, !far)
    if (!far) {
      for (const xa of [AX, -AX]) {
        for (let k = 1; k < q.arch; k++) {
          const t = xa - ARCH_R + 2 * ARCH_R * k / q.arch
          if (xs.every(s => Math.abs(s.t - t) > 0.006)) { xs.push({ t, inset: 0, gap: false }) }
        }
      }
      xs.sort((a, b) => a.t - b.t)
    }
    // Each station a column from its foot (the sill, the arch, the bumper's top at the ends) to the crease.
    const cols: Vector3[][] = []
    const meta: Station[] = []
    for (const s of xs) {
      const x = s.t
      const yb = yBelt(x)
      const a = archY(x)
      // The foot: the sill, the arch, and at the ends rising smoothly to sit on the bumper.
      let y0 = a > 0 ? a : lerp(0.18, 0.42, smooth(1.76, 1.84, Math.abs(x)))
      if (a > 0 && Math.abs(x) > 1.76) { y0 = Math.max(a, lerp(0.18, 0.42, smooth(1.76, 1.84, Math.abs(x)))) }
      const ys: number[] = []
      for (let j = 0; j <= q.lv; j++) {
        // Levels closer together at the crease and the tuck.
        const v = j / q.lv
        const vv = v < 0.5 ? 0.5 * (2 * v) ** 1.25 : 1 - 0.5 * (2 - 2 * v) ** 1.6
        ys.push(lerp(y0, yb, vv))
      }
      if (!far) {
        // Two levels just under the top, for the crease's lip.
        const below = ys[q.lv - 2] as number
        ys.splice(q.lv - 1, 1, Math.max(yb - 0.016, lerp(below, yb, 0.33)), Math.max(yb - 0.006, lerp(below, yb, 0.66)))
      }
      const col = ys.map(y => new Vector3(x, y, zC(x) + sideOut(x, y) - s.inset))
      cols.push(col)
      meta.push(s)
    }
    // Which door or wing each column is on, for the part that moves it.
    const partOf = (x: number) => x > DOOR_F ? PART.body : x > DOOR_B ? (side > 0 ? PART_C.doorFR : PART_C.doorFL) : x > DOOR_R ? (side > 0 ? PART_C.doorRR : PART_C.doorRL) : PART.body
    // Split the columns into runs on one part each, so a door's skin swings with it.
    let start = 0
    const flush = (end: number) => {
      if (end - start < 1) { return }
      const run = cols.slice(start, end + 1)
      const mrun = meta.slice(start, end + 1)
      const xm = ((run[0] as Vector3[])[0] as Vector3).x * 0.5 + ((run[run.length - 1] as Vector3[])[0] as Vector3).x * 0.5
      S.part = partOf(xm)
      S.patch(run, {
        pick: (i, j) => {
          const m = mrun[i + 1] as Station
          if (m.gap) { return { ch: CH.trim, col: '#050505' } }
          const p = (run[i] as Vector3[])[j] as Vector3
          // The amber corner lamp wraps onto the wing at the front.
          if (p.x > 2.11 && p.y > 0.605 && p.y < 0.76) { return { ch: CH.lens, col: AMBER_LENS, lamp: side > 0 ? LAMP.indRight : LAMP.indLeft } }
          // The tail lamps wrap round the rear corners.
          if (p.x < -2.27 && p.y > 0.64 && p.y < 0.835) { return { ch: CH.lens, col: p.y > 0.735 ? RED_LENS : AMBER_LENS, lamp: p.y > 0.735 ? LAMP.tail : (side > 0 ? LAMP.indRight : LAMP.indLeft) } }
          // The sill under the bright strip: a darker tone, stone-chip paint.
          if (p.y < 0.232 && p.y > 0.15 && archY(p.x) < 0) { return { ch: CH.satin, col: '#16181c', grime: 0.3 } }
          // Dust low down, and more just behind the wheels.
          const behind = Math.max(smooth(0.5, 0.1, Math.abs(p.x - (AX - ARCH_R - 0.1))), smooth(0.5, 0.1, Math.abs(p.x - (-AX - ARCH_R - 0.1))))
          return { grime: (1 - smooth(0.2, 0.5, p.y)) * 0.3 + behind * 0.08 * (1 - smooth(0.25, 0.6, p.y)) }
        }
      })
      S.part = PART.body
    }
    for (let i = 1; i < cols.length; i++) {
      const m = meta[i] as Station
      if (m.gap) {
        // A shut line: the groove's floor belongs to the panel behind; break the run at its far edge.
        flush(i - 1)
        // The groove's floor between i-1 and i, on the body.
        S.part = PART.body
        S.patch([cols[i - 1] as Vector3[], cols[i] as Vector3[]], { pick: () => ({ ch: CH.trim, col: '#060606' }) })
        start = i
      }
    }
    flush(cols.length - 1)

    if (!far) {
      // The arch's lip turning in, and the dark well behind it.
      for (const xa of [AX, -AX]) {
        const rim: Vector3[] = []; const inner: Vector3[] = []; const deep: Vector3[] = []
        const n = q.arch
        for (let k = 0; k <= n + 2; k++) {
          let x: number; let y: number
          if (k === 0) { x = xa + ARCH_R; y = 0.2 } else if (k === n + 2) { x = xa - ARCH_R; y = 0.2 } else {
            const a = (k - 1) / n * Math.PI
            x = xa + Math.cos(a) * ARCH_R; y = CROWN.hub + Math.sin(a) * ARCH_R
          }
          const z = zC(x) + sideOut(x, y)
          rim.push(new Vector3(x, y, z))
          inner.push(new Vector3(x, y, z - 0.045))
          deep.push(new Vector3(x, y, z - 0.33))
        }
        S.set({ ch: CH.paint, col: BLUE, grime: 0.1 })
        S.patch([rim, inner], { flip: true })
        S.set({ ch: CH.under, col: '#0a0a09', grime: 0.05 })
        // The well: the liner as a drum from the lip inward, down to the sill at both ends, closed at its inner end,
        // every face both ways: nothing of the ground beyond shows through it.
        const deepAll = deep.map(p => new Vector3(p.x, p.y, zC(xa) - 0.34))
        S.patch([inner, deepAll], { flip: true })
        S.patch([deepAll, inner], { flip: true })
        const c = new Vector3(xa, 0.24, zC(xa) - 0.34)
        for (let k = 0; k < deepAll.length - 1; k++) {
          const a = deepAll[k] as Vector3; const b = deepAll[k + 1] as Vector3
          S.face(c, b, a, a); S.face(c, a, b, b)
        }
      }
    }

    // ------------------------------------------------------------ trim along the side
    if (!far) {
      // The black side moulding with its bright line, from wheel arch to wheel arch and on the wings.
      const strip = (x0: number, x1: number, y0: number, y1: number, out: number, ch: number, col: string, part: number) => {
        const n = Math.max(2, Math.ceil((x0 - x1) / q.st))
        const rows: Vector3[][] = []
        for (let i = 0; i <= n; i++) {
          const x = lerp(x0, x1, i / n)
          const zb = (y: number) => zC(x) + sideOut(x, y)
          rows.push([new Vector3(x, y0, zb(y0) - 0.002), new Vector3(x, y0 + 0.003, zb(y0) + out), new Vector3(x, y1 - 0.003, zb(y1) + out), new Vector3(x, y1, zb(y1) - 0.002)])
        }
        S.set({ ch, col, part, grime: 0.1 })
        S.patch(rows, { flip: true })
        S.set({ part: PART.body })
      }
      const ym0 = 0.505; const ym1 = 0.548
      for (const [x0, x1, p] of [[DOOR_F - 0.006, DOOR_B + 0.006, side > 0 ? PART_C.doorFR : PART_C.doorFL], [DOOR_B - 0.006, DOOR_R + 0.006, side > 0 ? PART_C.doorRR : PART_C.doorRL], [1.86, AX + ARCH_R + 0.01, PART.body], [AX - ARCH_R - 0.01, DOOR_F + 0.006, PART.body], [DOOR_R - 0.006, -AX + ARCH_R + 0.01, PART.body], [-AX - ARCH_R - 0.01, -1.86, PART.body]] as Array<[number, number, number]>) {
        if (archY(x0) > 0 && archY(x0) < ym1) { continue }
        strip(x0, x1, ym0, ym1, 0.009, CH.trim, '#0a0a0a', p)
        if (near) { strip(x0, x1, ym1 - 0.012, ym1 - 0.004, 0.0105, CH.chrome, '#ffffff', p) }
      }
      // The chrome sill strip under the doors.
      for (const [x0, x1, p] of [[DOOR_F - 0.004, DOOR_B + 0.004, side > 0 ? PART_C.doorFR : PART_C.doorFL], [DOOR_B - 0.004, -AX + ARCH_R + 0.02, side > 0 ? PART_C.doorRR : PART_C.doorRL], [AX - ARCH_R - 0.02, DOOR_F + 0.004, PART.body]] as Array<[number, number, number]>) {
        strip(x0, x1, 0.235, 0.262, 0.003, CH.chrome, '#ffffff', p)
      }
    }
  })

  // ------------------------------------------------------------ the decks: bonnet, wings' tops, door tops, boot
  {
    // The bonnet: proud in the middle between two creases running toward the grille, rolling down at its nose.
    const bonnetY = (x: number, z: number) => {
      const zc = zC(x); const az = Math.abs(z)
      const t = az / zc
      const ridge = lerp(0.40, 0.355, smooth(xBonnet, XF, x))
      const raise = 0.011 * (1 - smooth(ridge - 0.012, ridge + 0.012, az)) * (1 - 0.5 * smooth(1.9, XF, x))
      const crown = 0.026 * (1 - t * t)
      // The bonnet falls a little toward the nose, then rolls over it.
      const nose = -0.028 * smooth(2.17, XF, x) ** 2 - 0.018 * smooth(xBonnet, XF, x)
      const roll = -0.004 * smooth(zc - 0.025, zc, az)
      return yBelt(x) + crown + raise + nose + roll
    }
    const bootY = (x: number, z: number) => {
      const zc = zC(x); const t = Math.abs(z) / zc
      // Level to the tail, where it turns up in a slight lip before the edge.
      return yBelt(x) + 0.018 * (1 - t * t) + 0.006 * smooth(-2.24, -2.31, x) - 0.008 * smooth(-2.33, XR, x) - 0.004 * smooth(zc - 0.02, zc, Math.abs(z)) + 0.012 * smooth(-1.75, XBL, x)
    }
    const deck = (x0: number, x1: number, yOf: (x: number, z: number) => number, gapZ: number, gapX: number[], part: number, ridgeKeep: boolean) => {
      S.both((side) => {
        void side
        const xs = stations(x0, x1, q.st * 1.2, far ? [] : gapX, [], !far)
        const zs = stations(0, 1, 1 / q.deck, far ? [] : [gapZ], ridgeKeep ? [0.43, 0.47, 0.5] : [], !far)
        const g: Vector3[][] = []
        for (const sx of xs) {
          const row: Vector3[] = []
          for (const sz of zs) {
            const z = sz.t * zC(sx.t)
            row.push(new Vector3(sx.t, yOf(sx.t, z) - sz.inset - sx.inset, z))
          }
          g.push(row)
        }
        paint()
        S.patch(g, {
          pick: (i, j) => {
            const gz = zs[j + 1] as Station; const gx = xs[i + 1] as Station
            if (gz.gap || gx.gap) { return { ch: CH.trim, col: '#050505' } }
            // The bonnet and the boot lid inside their shut lines move; the wings' tops stay.
            const zz = (zs[j] as Station).t
            return { grime: 0.05 }
            void zz
          }
        })
        void part
      })
    }
    deck(XF, xBonnet, bonnetY, 0.835, [xBonnet + 0.012], PART_C.bonnet, true)
    deck(XBL, XR, bootY, 0.83, [XBL - 0.03], PART_C.boot, false)
    // The Royal Saloon's mascot: a small chrome crown standing on the bonnet's nose, on a little foot.
    if (!far) {
      const mx = 2.1; const my = bonnetY(mx, 0)
      S.set({ ch: CH.chrome, col: '#ffffff', grime: 0 })
      S.rbox(mx, my + 0.006, 0, 0.022, 0.007, 0.012, 0.005, 1)
      S.box(mx + 0.004, my + 0.02, 0, 0.004, 0.01, 0.003)
      S.set({ ch: CH.decalChrome })
      S.decal(new Vector3(mx + 0.002, my + 0.046, 0), new Vector3(0, 0, 1), new Vector3(0, 1, 0), 0.02, 0.02, ATLAS.crownEmblem)
      S.decal(new Vector3(mx + 0.006, my + 0.046, 0), new Vector3(0, 0, -1), new Vector3(0, 1, 0), 0.02, 0.02, ATLAS.crownEmblem)
    }
    // The bonnet's nose: rolls under to the grille's top.
    S.both(() => {
      paint()
      const n = far ? 3 : 18
      const rows: Vector3[][] = []
      for (let i = 0; i <= n; i++) {
        const z = i / n * zC(XF)
        const y = bonnetY(XF, z)
        rows.push([new Vector3(XF, y, z), new Vector3(XF + 0.004, y - 0.02, z), new Vector3(XF - 0.01, y - 0.034, z)])
      }
      S.patch(rows)
    })
    // The cowl between the bonnet's back edge and the screen's foot, a grille of black slots.
    S.both(() => {
      S.set({ ch: CH.satin, col: '#141516' })
      const rows: Vector3[][] = []
      const n = far ? 2 : 10
      for (let i = 0; i <= n; i++) {
        const z = i / n * (zC(xBonnet) - 0.08)
        rows.push([new Vector3(xBonnet, bonnetY(xBonnet, z) - 0.004, z), new Vector3(XWS + 0.012, yTop(XWS) - 0.06 * (z / 0.76) ** 2 - 0.008, z)])
      }
      S.patch(rows, { flip: true })
    })
    // The door tops and the rear wings' tops along the cabin: a narrow sill to the glass, a chrome moulding at its inner edge.
    S.both((side) => {
      const xs = stations(XBL, xBonnet, q.st, far ? [] : [DOOR_F, DOOR_B, DOOR_R], [XWS], !far)
      const fr = far ? [0, 1] : [0, 0.35, 0.55, 0.62, 1]
      const g: Vector3[][] = []
      for (const sx of xs) {
        const x = sx.t
        const row: Vector3[] = []
        for (const f of fr) {
          const z = lerp(zC(x), zG(x), f) - sx.inset * (1 - f)
          const y = yBelt(x) + 0.012 * f - (f > 0.58 ? 0.002 : 0) - sx.inset
          row.push(new Vector3(x, y, z))
        }
        g.push(row)
      }
      paint()
      S.patch(g, {
        pick: (i, j) => {
          const gx = xs[i + 1] as Station
          const x = (xs[i] as Station).t
          const part = x > DOOR_F || x < DOOR_R ? PART.body : x > DOOR_B ? (side > 0 ? PART_C.doorFR : PART_C.doorFL) : (side > 0 ? PART_C.doorRR : PART_C.doorRL)
          S.part = part
          if (gx.gap) { return { ch: CH.trim, col: '#050505' } }
          if (j >= 2) { return { ch: CH.chrome, col: '#ffffff' } }
          return {}
        }
      })
      S.part = PART.body
    })
  }

  // ------------------------------------------------------------ the glasshouse
  {
    const xs = stations(XBL, XWS, q.gh, [], [XRF, XRR, 0.785, 0.035, XRR - 0.015, XBL + 0.015, DOOR_B, DOOR_B - 0.04, DOOR_R + 0.015, 0.76, 0.06])
    // The top: screen, roof and rear screen, across from the middle to the edge.
    const topZ: number[] = []
    for (let k = 0; k <= q.ghz; k++) { topZ.push(k / q.ghz) }
    if (!far) { topZ.push(0.9, 0.925, 0.94); topZ.sort((a, b) => a - b) }
    const topAt = (x: number, f: number) => {
      const ze = zEdge(x)
      const yt = yTop(x); const ye = yEdge(x)
      return new Vector3(x, lerp(yt, ye, f * f), f * ze)
    }
    // The rear screen narrower than the roof, so the C pillars stand broad either side of it seen from behind.
    const backHalf = (x: number) => lerp(0.47, 0.52, clamp((XRR - x) / (XRR - XBL)))
    S.both(() => {
      const g = xs.map(s => topAt(s.t, 0)).map((_, i) => topZ.map(f => topAt((xs[i] as Station).t, f)))
      paint()
      S.patch(g, {
        flip: true,
        pick: (i, j) => {
          const x = ((xs[i] as Station).t + (xs[i + 1] as Station).t) / 2
          const f = ((topZ[j] as number) + (topZ[j + 1] as number)) / 2
          const z = f * zEdge(x)
          if (far) {
            if (x > XRF + 0.01 || x < XRR - 0.02) { return { ch: CH.satin, col: '#0d1012' } }
            return {}
          }
          // The windscreen, in its chrome frame.
          if (x > XRF && x < XWS) {
            if (x > 0.785 || x < 0.035) { return { ch: CH.chrome, col: '#ffffff' } }
            if (f < 0.9) { return { into: G, grime: 0, inset: 0.004 } }
            if (f < 0.925) { return { ch: CH.chrome, col: '#ffffff' } }
            return {}
          }
          // The rear screen.
          if (x < XRR && x > XBL) {
            if (x < XBL + 0.015 || x > XRR - 0.015) { return z < backHalf(x) + 0.016 ? { ch: CH.chrome, col: '#ffffff' } : {} }
            if (z < backHalf(x)) { return { into: G, grime: 0, inset: 0.004 } }
            if (z < backHalf(x) + 0.016) { return { ch: CH.chrome, col: '#ffffff' } }
            return {}
          }
          return {}
        }
      })
    })
    // The sides of the glasshouse: from the window line up to the edge.
    const lv = far ? 1 : near ? 8 : 4
    const vs: number[] = []
    for (let k = 0; k <= lv; k++) { vs.push(k / lv) }
    const sideAt = (x: number, v: number) => {
      const yg = yG(x); const ye = yEdge(x)
      // The glass leans in (tumblehome) and bows a touch.
      const y = lerp(yg, ye, v)
      const z = lerp(zG(x), zEdge(x), v) + 0.012 * Math.sin(v * Math.PI)
      return new Vector3(x, y, z)
    }
    // The roof rail over the glass: the padded roof's edge, 5.5 cm of paint between the drip and the window's chrome.
    const band = (x: number) => x > XRF ? 0.07 : x < XRR ? 0.05 : 0.055
    S.both((side) => {
      // Rows of the side: levels by height, with the band under the edge and the window's foot as their own.
      const g: Vector3[][] = []
      const vsx = (x: number) => {
        const yg = yG(x); const ye = yEdge(x)
        const h = Math.max(ye - yg, 1e-4)
        const extra = far ? [] : [clamp(0.012 / h), clamp(1 - band(x) / h), clamp(1 - (band(x) - 0.009) / h), clamp(1 - 0.007 / h)]
        return [...vs, ...extra].sort((a, b) => a - b)
      }
      const count = vsx(0).length
      for (const s of xs) {
        const l = vsx(s.t)
        g.push(l.slice(0, count).map(v => sideAt(s.t, v)))
      }
      paint()
      S.patch(g, {
        pick: (i, j) => {
          S.part = PART.body
          const x = ((xs[i] as Station).t + (xs[i + 1] as Station).t) / 2
          const l = vsx(x)
          const v = ((l[j] as number) + (l[j + 1] as number)) / 2
          const h = Math.max(yEdge(x) - yG(x), 1e-4)
          const y = yG(x) + v * h
          const part = x > DOOR_B ? (side > 0 ? PART_C.doorFR : PART_C.doorFL) : x > DOOR_R ? (side > 0 ? PART_C.doorRR : PART_C.doorRL) : PART.body
          if (far) { return x > XRR - 0.05 ? { ch: CH.satin, col: '#0d1012' } : {} }
          if (y > yEdge(x) - band(x)) {
            // The pillar or the roof rail in paint, the window's chrome surround under it and the drip moulding over it.
            if (y < yEdge(x) - band(x) + 0.009 || y > yEdge(x) - 0.007) { return { ch: CH.chrome, col: '#ffffff' } }
            return {}
          }
          // The bright beltline under the glass.
          if (y < yG(x) + 0.012) { return { ch: CH.chrome, col: '#ffffff' } }
          // The hidden B pillar, black between the frameless glasses.
          if (x < DOOR_B + 0.002 && x > DOOR_B - 0.04) { return { ch: CH.satin, col: '#0b0b0c' } }
          if (x > DOOR_R + 0.015 && x < XWS - 0.01) {
            S.part = part
            return { into: G, grime: 0, inset: 0.003 }
          }
          return {}
        }
      })
      S.part = PART.body
    })

    // Inside: the headliner, and the pillars' trim, facing in.
    if (!far) {
      const xin = stations(XRR - 0.03, XRF + 0.04, q.gh * 1.5, [])
      S.both(() => {
        S.set({ ch: CH.velour, col: LINER })
        const g = xin.map(s => topZ.map(f => topAt(s.t, f).add(new Vector3(0, -0.02, 0)).multiplyScalar(1)))
        for (const row of g) { for (const p of row) { p.z *= 0.97 } }
        S.patch(g)
        // The sail's inside.
        const xc = stations(XBL + 0.02, DOOR_R + 0.01, q.gh, [])
        const sg = xc.map(s => vs.map(v => sideAt(s.t, v).add(new Vector3(0, 0, -0.03))))
        S.set({ ch: CH.plastic, col: '#8d8a84' })
        S.patch(sg, { flip: true })
      })
    }
    // From the seat, the inside of the glasshouse's frame: what faces out is not drawn from within, so the screen's
    // frame, the A pillars and the roof rail over the doors have their own inner trim, a hand's thickness inside the
    // skin, grey moulded plastic on the pillars and the lining's cloth along the rail. Only near: from outside it is
    // hidden behind the paint.
    if (near) {
      const TRIM = '#45464a'
      S.both(() => {
        // The screen's sides: the pillars' faces toward the cabin, from the screen's chrome out to the edge.
        const xa = xs.filter(s => s.t > XRF - 0.03 && s.t < XWS + 0.001)
        const g = xa.map(s => topZ.map(f => topAt(s.t, f).add(new Vector3(0, -0.018, 0)).multiply(new Vector3(1, 1, 0.975))))
        S.patch(g, {
          pick: (i, j) => {
            const x = ((xa[i] as Station).t + (xa[i + 1] as Station).t) / 2
            const f = ((topZ[j] as number) + (topZ[j + 1] as number)) / 2
            if (x > XRF + 0.012 && x < XWS && f > 0.9) { return { ch: CH.plastic, col: TRIM, grime: 0 } }
            return false
          }
        })
        // The sides above the belt from the pillar back to the rear door: the pillar's foot, the roof rail over the
        // frameless glasses, the hidden B pillar's black.
        const xb = xs.filter(s => s.t > DOOR_R - 0.01)
        const g2 = xb.map(s => {
          const h = Math.max(yEdge(s.t) - yG(s.t), 1e-4)
          const lvl = [...vs, clamp(0.012 / h), clamp(1 - (band(s.t) + 0.006) / h), clamp(1 - (band(s.t) - 0.009) / h)].sort((a, b) => a - b)
          return lvl.map(v => { const p = sideAt(s.t, v); p.z -= 0.022; return p })
        })
        S.patch(g2, {
          flip: true,
          pick: (i, j) => {
            const x = ((xb[i] as Station).t + (xb[i + 1] as Station).t) / 2
            const p = ((g2[i] as Vector3[])[j] as Vector3).clone().add((g2[i + 1] as Vector3[])[j + 1] as Vector3).multiplyScalar(0.5)
            if (p.y > yEdge(x) - band(x) - 0.004) { return { ch: CH.velour, col: LINER, grime: 0 } }
            if (x > XWS - 0.012) { return { ch: CH.plastic, col: TRIM, grime: 0 } }
            if (x < DOOR_B + 0.002 && x > DOOR_B - 0.04) { return { ch: CH.satin, col: '#0b0b0c', grime: 0 } }
            return false
          }
        })
        // The header: the lining's front edge turned down to the screen's top.
        const hz = stations(-0.62, 0.62, 0.1, [])
        S.set({ ch: CH.velour, col: LINER, grime: 0 })
        S.patch([hz.map(s => new Vector3(XRF + 0.04, yTop(XRF + 0.04) - 0.02 - 0.03 * (s.t / 0.62) ** 2, s.t * 0.97)), hz.map(s => new Vector3(XRF + 0.01, yTop(XRF + 0.01) - 0.028 - 0.03 * (s.t / 0.62) ** 2, s.t * 0.97))], { flip: true })
        // The sun visor, folded up against the lining, its hinge rod and the clip.
        S.set({ ch: CH.vinyl, col: '#5e5d60' })
        S.rbox(-0.06, yTop(-0.06) - 0.042, 0.36, 0.085, 0.012, 0.19, 0.01, 2)
        S.set({ ch: CH.chrome, col: '#ffffff', grime: 0.1 })
        S.tube([new Vector3(0.03, yTop(0.03) - 0.03, 0.56), new Vector3(0.03, yTop(0.03) - 0.035, 0.17)], 0.004, 5)
        S.set({ ch: CH.plastic, col: TRIM })
        S.box(0.02, yTop(0.02) - 0.03, 0.12, 0.012, 0.008, 0.012)
      })
      // The door tops inside: a padded capping from the card up to the glass's foot, on each door.
      S.both((side) => {
        for (const [x0, x1, part] of [[DOOR_F - 0.02, DOOR_B + 0.01, side > 0 ? PART_C.doorFR : PART_C.doorFL], [DOOR_B - 0.01, DOOR_R + 0.01, side > 0 ? PART_C.doorRR : PART_C.doorRL]] as Array<[number, number, number]>) {
          S.part = part
          const rows = stations(x1, x0, 0.1, []).map(s => {
            const x = s.t; const yb = yBelt(x)
            return [new Vector3(x, yb - 0.035, 0.712), new Vector3(x, yb - 0.006, 0.716), new Vector3(x, yb + 0.004, 0.735), new Vector3(x, yb + 0.008, zG(x) - 0.004)]
          })
          S.set({ ch: CH.vinyl, col: '#4a4b50', grime: 0 })
          S.patch(rows, { flip: true })
        }
        S.part = PART.body
      })
    }
  }

  // ------------------------------------------------------------ the face
  {
    const yFaceTop = (z: number) => yBelt(XF) - 0.028 + 0.026 * (1 - (z / 0.84) ** 2) - 0.034
    // The recessed black panel behind grille and lamps.
    S.set({ ch: CH.satin, col: SATIN, grime: 0.1 })
    S.both(() => {
      const n = far ? 2 : 10
      const rows: Vector3[][] = []
      for (let i = 0; i <= n; i++) {
        const z = i / n * (zC(XF) - 0.006)
        const xf = XF - 0.03 - 0.03 * (z / 0.84) ** 4
        rows.push([new Vector3(xf, 0.53, z), new Vector3(xf, yFaceTop(z), z)])
      }
      S.patch(rows, { flip: true })
    })
    if (!far) {
      // The headlamps: big rectangles, clear glass with fine flutes, a chrome surround; and the amber corner lamps.
      S.both((side) => {
        const z0 = 0.385; const z1 = 0.715; const y0 = 0.604; const y1 = 0.762
        const xAt = (z: number) => XF - 0.012 - 0.03 * (z / 0.84) ** 4
        S.set({ ch: CH.chrome, col: '#ffffff', grime: 0.05 })
        // Bezel: a frame of four bars.
        const bar = (za: number, zb: number, ya: number, yb: number) => {
          const xa = xAt(za); const xb = xAt(zb)
          S.face(new Vector3(xa + 0.006, ya, za), new Vector3(xb + 0.006, ya, zb), new Vector3(xb + 0.006, yb, zb), new Vector3(xa + 0.006, yb, za))
        }
        bar(z0 - 0.012, z1 + 0.004, y1, y1 + 0.012); bar(z0 - 0.012, z1 + 0.004, y0 - 0.012, y0)
        bar(z0 - 0.012, z0, y0, y1)
        // The lens: main beam inner, dipped outer, behind one glass; its reflector shows as rows of facets.
        const n = near ? 14 : 4
        const rows: Vector3[][] = []
        for (let i = 0; i <= n; i++) {
          const z = lerp(z0, z1, i / n)
          rows.push([0, 0.25, 0.5, 0.75, 1].map(f => new Vector3(xAt(z) - 0.004 * Math.sin(f * Math.PI), lerp(y0, y1, f), z)))
        }
        S.set({ ch: CH.lens, col: CLEAR_LENS, lamp: LAMP.head })
        S.patch(rows, { flip: true })
        if (near) {
          // The divider between the two beams.
          S.set({ ch: CH.chrome, col: '#ffffff', lamp: LAMP.none })
          const zm = lerp(z0, z1, 0.5)
          S.face(new Vector3(xAt(zm) + 0.003, y0, zm - 0.004), new Vector3(xAt(zm) + 0.003, y0, zm + 0.004), new Vector3(xAt(zm) + 0.003, y1, zm + 0.004), new Vector3(xAt(zm) + 0.003, y1, zm - 0.004))
        }
        // The corner lamp on the face, then wrapping (the side's own cells carry the rest).
        const c0 = z1 + 0.004; const c1 = zC(XF) - 0.004
        const cr: Vector3[][] = []
        const m = near ? 6 : 2
        for (let i = 0; i <= m; i++) {
          const z = lerp(c0, c1, i / m)
          cr.push([new Vector3(xAt(z), y0, z), new Vector3(xAt(z), y1, z)])
        }
        S.set({ ch: CH.lens, col: AMBER_LENS, lamp: side > 0 ? LAMP.indRight : LAMP.indLeft })
        S.patch(cr, { flip: true })
        // Round the corner: a short curved run from the face to the side.
        const k = near ? 5 : 2
        const cc: Vector3[][] = []
        for (let i = 0; i <= k; i++) {
          const a = i / k * Math.PI / 2
          const cx = 2.12; const cz = zC(2.12) - 0.1
          const rx = xAt(c1) - cx; const rz = zC(2.12) - cz
          const x = cx + Math.cos(a) * rx; const z = cz + Math.sin(a) * rz
          cc.push([new Vector3(x, y0, Math.max(z, c1 - 0.002)), new Vector3(x, y1, Math.max(z, c1 - 0.002))])
        }
        S.patch(cc, { flip: true })
        S.set({ lamp: LAMP.none })
        // The wing's corner above and below the lamp, in paint.
        paint()
        for (const [ya, yb] of [[y1, yFaceTop(c1) + 0.03], [0.53, y0]] as Array<[number, number]>) {
          const pc: Vector3[][] = []
          for (let i = 0; i <= k; i++) {
            const a = i / k * Math.PI / 2
            const cx = 2.12; const cz = zC(2.12) - 0.1
            const rx = xAt(c1) - cx; const rz = zC(2.12) - cz
            const x = cx + Math.cos(a) * rx; const z = cz + Math.sin(a) * rz
            pc.push([new Vector3(x, ya, z), new Vector3(x, Math.min(yb, yBelt(x)), z)])
          }
          S.patch(pc, { flip: true })
          const pf: Vector3[][] = []
          for (let i = 0; i <= 2; i++) {
            const z = lerp(c0 - 0.02, c1, i / 2)
            pf.push([new Vector3(xAt(z) + 0.001, ya, z), new Vector3(xAt(z) + 0.001, ya === y1 ? Math.min(yFaceTop(z), y1 + 0.03) : yb, z)])
          }
          S.patch(pf, { flip: true })
        }
      })
      // The grille: a chrome frame, fine vertical bars, a crossbar, and the crown.
      {
        const gz = 0.355; const gy0 = 0.566; const gy1 = 0.772; const gx = XF - 0.004
        S.set({ ch: CH.chrome, col: '#ffffff', lamp: LAMP.none, grime: 0.05 })
        const fr = 0.016
        const frame: Array<[number, number, number, number]> = [[-gz - fr, gz + fr, gy1, gy1 + fr], [-gz - fr, gz + fr, gy0 - fr, gy0], [-gz - fr, -gz, gy0, gy1], [gz, gz + fr, gy0, gy1]]
        for (const [za, zb, ya, yb] of frame) { S.rbox(gx + 0.008, (ya + yb) / 2, (za + zb) / 2, 0.012, (yb - ya) / 2, (zb - za) / 2, 0.006, near ? 2 : 1) }
        const bars = near ? 33 : 13
        for (let i = 0; i < bars; i++) {
          const z = lerp(-gz + 0.01, gz - 0.01, i / (bars - 1))
          S.box(gx - 0.002, (gy0 + gy1) / 2, z, 0.014, (gy1 - gy0) / 2, near ? 0.0025 : 0.005, '-x')
        }
        // The black depth behind the bars.
        S.set({ ch: CH.satin, col: '#050505' })
        S.face(new Vector3(gx - 0.03, gy0, gz), new Vector3(gx - 0.03, gy0, -gz), new Vector3(gx - 0.03, gy1, -gz), new Vector3(gx - 0.03, gy1, gz))
        if (near) {
          // The crown, chrome on a little plinth at the grille's head.
          S.set({ ch: CH.decalChrome })
          S.decal(new Vector3(gx + 0.016, 0.7275, 0), new Vector3(0, 0, -1), new Vector3(0, 1, 0), 0.045, 0.0375, ATLAS.crownEmblem)
        }
      }
    }
  }

  // ------------------------------------------------------------ the tail
  {
    const yTail = (x: number) => yBelt(x) - 0.004
    const tailX = (z: number) => XR + 0.004 + (-2.33 - XR - 0.004) * (z / zC(XR)) ** 4
    S.both((side) => {
      const n = far ? 3 : near ? 24 : 8
      // (The recess's walls are their own thin rows, so the lenses in it stand plumb rather than slanting out to the
      // surround: a slanted lens mirrors the ground or the sky across its whole width and reads pink.)
      const lv = far ? [0.43, 0.84] : [0.43, 0.6, 0.64, 0.645, 0.6455, 0.69, 0.692, 0.73, 0.735, 0.74, 0.8345, 0.835, 0.84, 0.842, 0.86]
      const rows: Vector3[][] = []
      for (let i = 0; i <= n; i++) {
        const z = i / n * zC(XR)
        // The corners turn forward to meet the sides' ends.
        const xr = tailX(z)
        rows.push([...lv.map(y => new Vector3(xr + (y > 0.645 && y < 0.835 && z > 0.19 ? 0.012 : 0), y, z)), new Vector3(XR - 0.002, yTail(XR) - 0.012, z)])
      }
      const zl0 = 0.2; const zl1 = 0.83
      paint()
      S.patch(rows, {
        pick: (i, j) => {
          const z = (i + 0.5) / n * zC(XR)
          const y = ((lv[j] ?? 0.86) + (lv[j + 1] ?? 0.9)) / 2
          if (far) { return y > 0.6 && y < 0.84 ? { ch: CH.lens, col: RED_LENS, lamp: LAMP.tail } : {} }
          if (y > 0.84 && y < 0.842) { return { ch: CH.trim, col: '#050505' } }
          // The lamps sit back behind their lenses: a chrome surround round the recess, its walls bright.
          const z0 = i / n * zC(XR); const z1 = (i + 1) / n * zC(XR)
          if (((y > 0.64 && y < 0.645) || (y > 0.835 && y < 0.84)) && z1 > zl0) { return { ch: CH.chrome, col: '#ffffff' } }
          if (y > 0.645 && y < 0.835 && z0 < zl0 + 0.004 && z1 > zl0) { return { ch: CH.chrome, col: '#ffffff' } }
          if (((y > 0.645 && y < 0.6455) || (y > 0.8345 && y < 0.835)) && z1 > zl0) { return { ch: CH.chrome, col: '#ffffff' } }
          if (y > 0.645 && y < 0.835) {
            if (z > zl0 && z < zl1) {
              // Red above, the bright line, an amber band, then red and the white reversing lamp inboard.
              if (y > 0.73 && y < 0.74) { return { ch: CH.chrome, col: '#ffffff' } }
              if (y > 0.74) { return { ch: CH.lens, col: RED_LENS, lamp: z > 0.45 ? LAMP.brake : LAMP.tail } }
              if (y > 0.692) { return { ch: CH.lens, col: AMBER_LENS, lamp: side > 0 ? LAMP.indRight : LAMP.indLeft } }
              if (z < 0.36) { return { ch: CH.lens, col: CLEAR_LENS, lamp: LAMP.reverse } }
              return { ch: CH.lens, col: RED_LENS, lamp: LAMP.tail }
            }
            // Between the lamps: the reflector garnish round the plate.
            if (z <= zl0) { return { ch: CH.lens, col: '#5a0d10', lamp: LAMP.none } }
          }
          return {}
        }
      })
    })
    if (!far) {
      // The plate's recess and the plate, its lamp above, the bolts and the seal.
      const px = XR - 0.006; const pw = 0.165; const ph = 0.0825; const py = 0.735
      S.set({ ch: CH.satin, col: '#0c0c0c' })
      S.box(px + 0.01, py, 0, 0.012, ph + 0.012, pw + 0.012, '+x')
      S.set({ ch: CH.decal })
      S.decal(new Vector3(px - 0.004, py, 0), new Vector3(0, 0, 1), new Vector3(0, 1, 0), pw, ph, ATLAS.carPlate)
      S.set({ ch: CH.chrome, col: '#ffffff' })
      // The bolts: the left one (seen from behind, the car's right) under the seal.
      S.at(px - 0.006, py + ph - 0.0285, 0.115, () => { S.with(new Matrix4().makeRotationZ(Math.PI / 2), () => S.lathe([[0, 0.012], [0.006, 0.011], [0.008, 0]], 10)) })
      S.at(px - 0.006, py + ph - 0.0285, -0.115, () => { S.with(new Matrix4().makeRotationZ(Math.PI / 2), () => S.lathe([[0, 0.009], [0.003, 0.008], [0.004, 0]], 8)) })
      S.set({ ch: CH.lens, col: CLEAR_LENS, lamp: LAMP.plate })
      S.box(px + 0.002, py + ph + 0.02, 0, 0.012, 0.006, 0.05)
      S.set({ lamp: LAMP.none })
      if (near) {
        // The lettering on the boot lid's face: TOYOTA CROWN at the right, the grade's script at the left.
        S.set({ ch: CH.decalChrome })
        S.decal(new Vector3(tailX(0.6) - 0.0025, 0.851, 0.6), new Vector3(0, 0, 1), new Vector3(0, 1, 0), 0.17, 0.0085, ATLAS.toyotaCrown)
        S.decal(new Vector3(tailX(0.58) - 0.0025, 0.851, -0.58), new Vector3(0, 0, 1), new Vector3(0, 1, 0), 0.12, 0.0095, ATLAS.royalSaloon)
      }
    }
  }

  // ------------------------------------------------------------ the bumpers
  {
    const bumper = (front: boolean) => {
      const sg = front ? 1 : -1
      const xFace = front ? 2.30 : -2.39
      const xEnd = front ? 1.80 : -1.80
      const halfW = 0.832
      const cr = 0.16
      // The plan path: across the face, round the corner, back along the side.
      const path: Array<{ x: number, z: number, nx: number, nz: number }> = []
      const nA = far ? 2 : near ? 14 : 5; const nC = far ? 2 : near ? 10 : 4; const nS = far ? 1 : near ? 8 : 3
      for (let i = 0; i <= nA; i++) {
        const z = (halfW - cr) * i / nA
        path.push({ x: xFace - sg * 0.02 * (z / halfW) ** 2, z, nx: sg, nz: 0 })
      }
      const cx = xFace - sg * (cr + 0.02 * ((halfW - cr) / halfW) ** 2); const cz = halfW - cr
      for (let i = 1; i <= nC; i++) {
        const a = i / nC * Math.PI / 2
        path.push({ x: cx + sg * Math.cos(a) * cr, z: cz + Math.sin(a) * cr, nx: sg * Math.cos(a), nz: Math.sin(a) })
      }
      const xs0 = cx
      for (let i = 1; i <= nS; i++) {
        const x = lerp(xs0, xEnd, i / nS)
        path.push({ x, z: halfW - 0.008 * (i / nS), nx: 0, nz: 1 })
      }
      // The section: [out from the path, y] from the top back edge round the face to the underside.
      const sec: Array<[number, number, number]> = far
        ? [[-0.05, 0.53, CH.paint], [0, 0.5, CH.paint], [0, 0.3, CH.paint], [-0.06, 0.27, CH.paint]]
        : [[-0.07, 0.535, CH.paint], [-0.03, 0.54, CH.paint], [-0.008, 0.532, CH.paint], [0, 0.515, CH.paint], [0.002, 0.48, CH.paint],
          [0.002, 0.468, CH.chrome], [0.012, 0.466, CH.chrome], [0.012, 0.458, CH.trim], [0.016, 0.45, CH.trim], [0.016, 0.39, CH.trim], [0.01, 0.384, CH.trim], [0.0, 0.382, CH.paint],
          [-0.004, 0.33, CH.paint], [-0.016, 0.29, CH.paint], [-0.04, 0.27, CH.paint], [-0.09, 0.265, CH.under]]
      S.both((side) => {
        const g: Vector3[][] = path.map(p => sec.map(([o, y]) => new Vector3(p.x + p.nx * o, y, p.z + p.nz * o)))
        S.set({ ch: CH.paint, col: BLUE, grime: 0.3 })
        S.patch(g, {
          flip: !front,
          pick: (i, j) => {
            const ch = (sec[j + 1] as [number, number, number])[2] === CH.chrome || (sec[j] as [number, number, number])[2] === CH.chrome ? CH.chrome
              : (sec[j + 1] as [number, number, number])[2] === CH.trim ? CH.trim : (sec[j] as [number, number, number])[2] === CH.under ? CH.under : CH.paint
            const p = path[i] as { x: number, z: number }
            const y = ((sec[j] as [number, number, number])[1] + (sec[j + 1] as [number, number, number])[1]) / 2
            // The amber lamps set in the black band at the front's ends.
            if (front && ch === CH.trim && p.z > 0.6 && p.z < 0.79 && y > 0.39 && y < 0.45 && !far) { return { ch: CH.lens, col: AMBER_LENS, lamp: side > 0 ? LAMP.indRight : LAMP.indLeft } }
            return { ch, col: ch === CH.trim ? '#0b0b0b' : ch === CH.under ? '#111' : BLUE, grime: 0.3 + 0.4 * (1 - smooth(0.27, 0.5, y)) }
          }
        })
        if (front && !far) {
          // The fog lamps below the band, square, clear.
          S.set({ ch: CH.satin, col: '#0a0a0a' })
          S.box(xFace - 0.01, 0.325, 0.6, 0.015, 0.035, 0.085)
          S.set({ ch: CH.lens, col: CLEAR_LENS, lamp: LAMP.fog })
          S.face(new Vector3(xFace + 0.006, 0.295, 0.53), new Vector3(xFace + 0.006, 0.295, 0.67), new Vector3(xFace + 0.006, 0.355, 0.67), new Vector3(xFace + 0.006, 0.355, 0.53))
          S.set({ lamp: LAMP.none })
        }
      })
      // The underside behind the bumper, dark.
      S.set({ ch: CH.under, col: '#0e0e0e', grime: 0.6 })
      S.face(new Vector3(xFace - sg * 0.09, 0.265, -halfW), new Vector3(xFace - sg * 0.09, 0.265, halfW), new Vector3(xEnd, 0.3, halfW), new Vector3(xEnd, 0.3, -halfW))
    }
    bumper(true); bumper(false)
    if (!far) {
      // The front plate in its holder at the bumper's foot.
      const px = 2.296; const pw = 0.165; const ph = 0.0825; const py = 0.335
      S.set({ ch: CH.satin, col: '#0a0a0a' })
      S.box(px - 0.006, py, 0, 0.006, ph + 0.008, pw + 0.008)
      S.set({ ch: CH.decal })
      S.decal(new Vector3(px + 0.001, py, 0), new Vector3(0, 0, -1), new Vector3(0, 1, 0), pw, ph, ATLAS.carPlate)
      S.set({ ch: CH.chrome, col: '#ffffff' })
      for (const z of [-0.115, 0.115]) { S.at(px + 0.002, py + ph - 0.0285, z, () => { S.with(new Matrix4().makeRotationZ(-Math.PI / 2), () => S.lathe([[0, 0.009], [0.003, 0.008], [0.004, 0]], 8)) }) }
    }
  }

  // ------------------------------------------------------------ underneath
  S.set({ ch: CH.under, col: '#101010', grime: 0.8, part: PART.body })
  S.face(new Vector3(1.85, 0.2, -0.8), new Vector3(1.85, 0.2, 0.8), new Vector3(-1.85, 0.2, 0.8), new Vector3(-1.85, 0.2, -0.8))
  S.face(new Vector3(-1.85, 0.2, -0.8), new Vector3(-1.85, 0.2, 0.8), new Vector3(1.85, 0.2, 0.8), new Vector3(1.85, 0.2, -0.8))
  if (!far) {
    // The exhaust: one pipe out under the right of the rear bumper, a chrome tip.
    S.set({ ch: CH.under, col: '#2a2522' })
    S.tube([new Vector3(-1.2, 0.2, 0.38), new Vector3(-2.0, 0.21, 0.45), new Vector3(-2.36, 0.235, 0.5)], 0.028, 8)
    S.set({ ch: CH.chrome, col: '#ffffff', grime: 0.5 })
    S.tube([new Vector3(-2.33, 0.235, 0.5), new Vector3(-2.43, 0.237, 0.5)], 0.032, 10)
    S.set({ ch: CH.satin, col: '#050403' })
    S.at(-2.429, 0.237, 0.5, () => S.lathe([[0, 0.027], [0, 0]], 10, true), 0, 0, 0)
  }

  // ------------------------------------------------------------ the wheels
  {
    const wheelAt: Array<[number, number, number]> = [[PART.wheelFL, AX, -CROWN.trackF / 2], [PART.wheelFR, AX, CROWN.trackF / 2], [PART.wheelRL, -AX, -CROWN.trackR / 2], [PART.wheelRR, -AX, CROWN.trackR / 2]]
    for (const [id, x, z] of wheelAt) {
      S.set({ part: id })
      const out = z > 0 ? 1 : -1
      S.at(x, CROWN.hub, z, () => {
        // Built with the outside toward +z, mirrored for the left.
        S.with(new Matrix4().makeScale(1, 1, out), () => wheel(S, q.wheel))
      })
    }
    S.set({ part: PART.body })
  }

  // ------------------------------------------------------------ the small parts outside
  if (!far) {
    // Fender mirrors on the front wings: a black aerofoil shell on a short raked stalk, wider than it is tall,
    // the glass facing back and toed in toward the driver.
    S.both(() => {
      const mx = 1.5; const mz = zC(1.5) - 0.07
      const by = yBelt(mx) + 0.02
      S.set({ ch: CH.satin, col: '#121314', grime: 0.1 })
      S.rbox(mx, by - 0.002, mz, 0.035, 0.01, 0.02, 0.004, 1)
      S.tube([new Vector3(mx, by, mz), new Vector3(mx - 0.012, by + 0.055, mz + 0.006), new Vector3(mx - 0.02, by + 0.085, mz + 0.012)], 0.0075, 6)
      S.at(mx - 0.03, by + 0.11, mz + 0.02, () => {
        // The shell: a rounded wedge, its nose forward.
        S.rbox(0.008, 0, 0, 0.032, 0.03, 0.052, 0.022, near ? 3 : 1)
        S.rbox(0.032, 0, 0, 0.016, 0.022, 0.044, 0.016, near ? 2 : 1)
        S.set({ ch: CH.reflector, col: '#6a7276' })
        S.at(-0.025, 0, 0, () => S.face(new Vector3(0, -0.024, -0.046), new Vector3(0, -0.024, 0.046), new Vector3(0, 0.024, 0.046), new Vector3(0, 0.024, -0.046)))
      }, -0.12)
    })
    S.both((side) => {
      // The door handles: a chrome flap on each door, a black recess, a keyhole on the front ones.
      for (const [hx, p, key] of [[-0.19, 'f', true], [-0.92, 'r', false]] as Array<[number, string, boolean]>) {
        const hy = yBelt(hx) - 0.075
        const hz = zC(hx) + sideOut(hx, hy)
        S.part = p === 'f' ? (side > 0 ? PART_C.doorFR : PART_C.doorFL) : (side > 0 ? PART_C.doorRR : PART_C.doorRL)
        S.set({ ch: CH.trim, col: '#060606' })
        S.box(hx, hy, hz - 0.002, 0.065, 0.02, 0.004)
        S.set({ ch: CH.chrome, col: '#ffffff', grime: 0.15 })
        S.rbox(hx, hy + 0.002, hz + 0.004, 0.06, 0.016, 0.004, 0.003, near ? 2 : 1)
        if (key && near) {
          S.set({ ch: CH.chrome })
          S.at(hx + 0.095, hy, hz + 0.001, () => S.with(new Matrix4().makeRotationX(Math.PI / 2), () => S.lathe([[0, 0.011], [0.003, 0.01], [0.004, 0]], 10)))
        }
        void p
      }
    })
    // Door handles and mirrors are on the doors: give their vertices to the doors' parts.
    // The aerial, on the right rear wing.
    S.set({ ch: CH.chrome, col: '#ffffff', grime: 0 })
    S.tube([new Vector3(-1.78, yBelt(-1.78) - 0.005, zC(-1.78) - 0.03), new Vector3(-1.9, yBelt(-1.78) + 0.82, zC(-1.78) - 0.03)], [0.0035, 0.0015], 5)
    S.set({ ch: CH.trim, col: '#111' })
    S.box(-1.78, yBelt(-1.78), zC(-1.78) - 0.03, 0.012, 0.006, 0.012)
    // Wipers parked at the screen's foot, the washer jets on the cowl.
    S.set({ ch: CH.satin, col: '#0c0c0c', grime: 0.1 })
    // Each on its own pivot: they sweep up the screen in rain (drive.ts).
    for (const [z0, z1, part] of [[0.62, -0.05, PART_C.wiperA], [-0.05, -0.68, PART_C.wiperB]] as Array<[number, number, number]>) {
      const y0 = yTop(XWS) - 0.01
      S.part = part
      S.tube([new Vector3(XWS + 0.02, y0, z0), new Vector3(XWS + 0.01, y0 + 0.012, (z0 + z1) / 2), new Vector3(XWS - 0.005, y0 + 0.02, z1)], 0.006, 5)
      S.box(XWS + 0.025, y0 - 0.01, z0, 0.02, 0.012, 0.015)
    }
    S.part = PART.body
    if (near) {
      for (const z of [-0.2, 0.2]) { S.box(xBonnet - 0.02, yBelt(xBonnet) + 0.012, z, 0.008, 0.006, 0.006) }
    }
    // Mud flaps behind each wheel; the rear ones lettered.
    S.both(() => {
      for (const [xa, rear] of [[AX - ARCH_R - 0.01, false], [-AX - ARCH_R - 0.01, true]] as Array<[number, boolean]>) {
        const zf = zC(xa) - 0.03
        S.set({ ch: CH.trim, col: '#0b0b0b', grime: 0.6 })
        S.box(xa, 0.2, zf - 0.07, 0.004, 0.1, 0.09)
        if (rear && near) {
          S.set({ ch: CH.decal })
          S.decal(new Vector3(xa - 0.0045, 0.16, zf - 0.07), new Vector3(0, 0, 1), new Vector3(0, 1, 0), 0.08, 0.02, ATLAS.crownFlap)
        }
      }
    })
    // The fuel flap's line on the left rear wing, a square groove.
    if (near) {
      S.set({ ch: CH.trim, col: '#050505' })
      const fx = -1.2; const fy = 0.8
      const fz = -(zC(fx) + sideOut(fx, fy)) - 0.0008
      for (const [a, b, c, d] of [[-0.085, 0.085, 0.06, 0.063], [-0.085, 0.085, -0.063, -0.06], [-0.085, -0.082, -0.06, 0.06], [0.082, 0.085, -0.06, 0.06]] as Array<[number, number, number, number]>) {
        S.face(new Vector3(fx + a, fy + c, fz), new Vector3(fx + b, fy + c, fz), new Vector3(fx + b, fy + d, fz), new Vector3(fx + a, fy + d, fz))
      }
    }
    // Badges: Royal Saloon on the front wings, the crown on each C pillar.
    if (near) {
      S.both((side) => {
        void side
        const bx = 0.98; const by = 0.738
        const bz = zC(bx) + sideOut(bx, by) + 0.0015
        S.set({ ch: CH.decalChrome })
        S.decal(new Vector3(bx, by, bz), new Vector3(1, 0, 0), new Vector3(0, 1, 0), 0.11, 0.0175, ATLAS.royalSaloon)
        // The crown on the C pillar, on the slope of the sail.
        const cx = -1.2; const v = 0.45
        const lo = new Vector3(cx, yG(cx), zG(cx)); const hi = new Vector3(cx, yEdge(cx), zEdge(cx))
        const up = hi.clone().sub(lo).normalize()
        const p = lo.lerp(hi, v)
        p.z += 0.012 * Math.sin(v * Math.PI) + 0.002
        S.decal(p, new Vector3(1, 0, 0), up, 0.022, 0.022, ATLAS.crownEmblem)
      })
    }
  }

  // ------------------------------------------------------------ inside
  if (!far) { cabin(S, lod) }

  // Inspection stickers inside the screen at its head.
  if (near) {
    S.set({ ch: CH.decal, part: PART.body })
    const x = 0.12
    const up = new Vector3(XRF - XWS, yTop(XRF) - yTop(XWS), 0).normalize()
    S.decal(new Vector3(x, yTop(x) - 0.012, 0.05), new Vector3(0, 0, -1), up, 0.06, 0.03, ATLAS.stickers)
  }

  // The gravel's edge: loose stones kicked out over the earth, near enough to see one by one.
  if (near) {
    const P = CROWN_PATCH
    let h = 7
    const rnd = () => { h = (h * 16807) % 2147483647; return h / 2147483647 }
    for (let k = 0; k < 46; k++) {
      const th = rnd() * Math.PI * 2
      const [ex, ez] = patchEdge(P.hl, P.hw, th, P.seed)
      const f = 0.97 + rnd() * 0.12
      const sz = 0.008 + rnd() * 0.014
      S.set({ ch: CH.ground, col: rnd() > 0.5 ? '#9a9286' : '#776d62', grime: 0, part: PART.body })
      S.at(P.cx + ex * f, sz * 0.5, P.cz + ez * f, () => S.box(0, 0, 0, sz, sz * 0.6, sz * 0.8), rnd() * 3)
    }
  }
  // From far the patch it stands on is drawn with it: one draw fewer from the air.
  if (far) { const P = CROWN_PATCH; farPatch(S, P.cx, P.cz, P.hl, P.hw, P.seed, '#5b574f') }
  return { opaque: S.geometry(), glass: far ? null : G.geometry() }
}

/** The Royal Saloon's alloy wheel: a polished lip, a dish of fine radial fins, the lug nuts round a centre cap; and the tyre. */
function wheel (S: Shape, lod: Lod) {
  const { tyreR: r, tyreW: w, rimR: rr } = CROWN
  tyre(S, r, w, rr, lod, { letters: ATLAS.carTyre })
  const seg = lod === 'near' ? 48 : lod === 'mid' ? 20 : 8
  const face = w / 2 - 0.01
  // The rim: lip, then the face falling in to the hub; built along x and turned to lie along z.
  S.with(new Matrix4().makeRotationY(-Math.PI / 2), () => {
    S.set({ ch: CH.chrome, col: '#ffffff', grime: 0.3 })
    S.lathe([[-w / 2 + 0.01, rr - 0.004], [face - 0.002, rr], [face + 0.004, rr - 0.003], [face + 0.004, rr - 0.016], [face - 0.004, rr - 0.02]], seg)
    S.set({ ch: CH.paint, col: SILVER, grime: 0.35 })
    S.lathe([[face - 0.004, rr - 0.02], [face - 0.012, rr - 0.03], [face - 0.026, 0.07], [face - 0.026, 0.05]], seg)
    // The well behind, dark.
    S.set({ ch: CH.under, col: '#1a1a1a' })
    S.lathe([[face - 0.03, 0.05], [-w / 2 + 0.02, 0.05], [-w / 2 + 0.01, rr - 0.004]], Math.max(6, seg / 3))
    // The centre cap and its crown.
    S.set({ ch: CH.chrome, col: '#ffffff', grime: 0.1 })
    S.lathe([[face - 0.026, 0.05], [face - 0.012, 0.048], [face - 0.002, 0.036], [face + 0.002, 0.0]], seg)
  })
  if (lod === 'far') { return }
  // The fins: thin radial blades standing from the dish, in pairs.
  S.set({ ch: CH.paint, col: SILVER, grime: 0.35 })
  // Many fine fins at every level: fewer and fatter they read as a star. Away from near only their tops.
  const fins = 36
  for (let k = 0; k < fins; k++) {
    const a = k / fins * Math.PI * 2
    const c = Math.cos(a); const s = Math.sin(a)
    const r0 = 0.072; const r1 = rr - 0.024
    const z0 = face - 0.024; const z1 = face - 0.006
    const t = 0.0028
    const px = -s * t; const py = c * t
    const P = (rad: number, z: number, side: number) => new Vector3(c * rad + px * side, s * rad + py * side, z)
    S.face(P(r0, z1, -1), P(r1, z1, -1), P(r1, z1, 1), P(r0, z1, 1))
    if (lod === 'near') {
      S.face(P(r0, z0, 1), P(r1, z0, 1), P(r1, z1, 1), P(r0, z1, 1))
      S.face(P(r1, z0, -1), P(r0, z0, -1), P(r0, z1, -1), P(r1, z1, -1))
    }
  }
  // Five lug nuts on a 114.3 mm circle.
  S.set({ ch: CH.chrome, col: '#ffffff', grime: 0.2 })
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * Math.PI * 2 + 0.3
    S.at(Math.cos(a) * 0.057, Math.sin(a) * 0.057, face - 0.02, () => {
      S.with(new Matrix4().makeRotationY(-Math.PI / 2), () => S.lathe([[0, 0.011], [0.012, 0.011], [0.016, 0.006], [0.017, 0]], 6, false))
    })
  }
  if (lod === 'near') {
    S.set({ ch: CH.decalChrome })
    S.decal(new Vector3(0, 0, face + 0.0045), new Vector3(1, 0, 0), new Vector3(0, 1, 0), 0.022, 0.022, ATLAS.crownEmblem)
  }
}

/** The cabin: seats in grey velour with lace, the dashboard and its binnacle, the wheel on the right, door cards, the parcel shelf. */
function cabin (S: Shape, lod: Lod) {
  const near = lod === 'near'
  const seg = near ? 3 : 1
  S.set({ part: PART.body, grime: 0 })
  // The floor and the tunnel.
  S.set({ ch: CH.carpet, col: CARPET })
  S.face(new Vector3(0.75, 0.3, -0.72), new Vector3(0.75, 0.3, 0.72), new Vector3(-1.6, 0.3, 0.72), new Vector3(-1.6, 0.3, -0.72))
  S.box(-0.2, 0.36, 0, 0.95, 0.07, 0.11, '-y')
  // The bulkhead behind the rear seat, under the shelf.
  S.set({ ch: CH.plastic, col: '#3b3a3c' })
  S.face(new Vector3(-1.6, 0.3, 0.72), new Vector3(-1.6, 0.3, -0.72), new Vector3(-1.6, 0.97, -0.72), new Vector3(-1.6, 0.97, 0.72))
  // Door cards: grey vinyl below, velour inserts, a pull and an armrest; the front ones on the doors.
  S.both((side) => {
    for (const [x0, x1, part] of [[DOOR_F - 0.02, DOOR_B + 0.01, side > 0 ? PART_C.doorFR : PART_C.doorFL], [DOOR_B - 0.01, DOOR_R + 0.01, side > 0 ? PART_C.doorRR : PART_C.doorRL]] as Array<[number, number, number]>) {
      S.part = part
      const zi = 0.715
      S.set({ ch: CH.plastic, col: '#55565a' })
      S.face(new Vector3(x0, 0.3, zi), new Vector3(x1, 0.3, zi), new Vector3(x1, yBelt(x1) - 0.005, zi), new Vector3(x0, yBelt(x0) - 0.005, zi))
      S.set({ ch: CH.velour, col: GREY_VELOUR })
      S.face(new Vector3(x0 - 0.04, 0.5, zi - 0.006), new Vector3(x1 + 0.04, 0.5, zi - 0.006), new Vector3(x1 + 0.04, 0.76, zi - 0.006), new Vector3(x0 - 0.04, 0.76, zi - 0.006))
      S.set({ ch: CH.plastic, col: '#4a4b4f' })
      S.box((x0 + x1) / 2 - 0.05, 0.62, zi - 0.03, Math.abs(x0 - x1) * 0.3, 0.025, 0.03)
      S.set({ ch: CH.wood, col: '#6b3f22' })
      S.box((x0 + x1) / 2, yBelt(x0) - 0.04, zi - 0.008, Math.abs(x0 - x1) * 0.46, 0.012, 0.006)
    }
    S.part = PART.body
  })
  // A seat: cushion and back as rounded boxes in velour; the headrest; lace over the headrest and the back's top.
  const seat = (x: number, z: number, w: number, front: boolean) => {
    S.set({ ch: CH.velour, col: GREY_VELOUR })
    const cy = front ? 0.47 : 0.45
    S.rbox(x - 0.22, cy, z, 0.26, 0.07, w, 0.05, seg)
    // The back, leaning back about 22 degrees.
    S.at(x - 0.5, cy + 0.05, z, () => {
      S.rbox(0, 0.3, 0, 0.07, 0.31, w, 0.05, seg)
      if (near) {
        // Pleats: shallow rolls across the back.
        for (let k = 0; k < 4; k++) { S.rbox(0.068, 0.1 + k * 0.11, 0, 0.012, 0.045, w * 0.8, 0.012, 1) }
      }
      if (front) {
        S.rbox(-0.01, 0.7, 0, 0.055, 0.1, 0.13, 0.04, seg)
        S.tube([new Vector3(-0.01, 0.58, -0.07), new Vector3(-0.01, 0.62, -0.07)], 0.006, 5)
        S.tube([new Vector3(-0.01, 0.58, 0.07), new Vector3(-0.01, 0.62, 0.07)], 0.006, 5)
        if (near) {
          S.set({ ch: CH.lace })
          // The lace cap over the headrest, a little bigger than it, hanging at the front.
          S.rbox(0.0, 0.71, 0, 0.061, 0.095, 0.137, 0.045, seg)
        }
      } else if (near) {
        S.set({ ch: CH.lace })
        S.rbox(0.002, 0.52, 0, 0.074, 0.09, w * 0.96, 0.04, seg)
      }
      if (near && front) {
        S.set({ ch: CH.lace })
        // A lace runner across the back's top half.
        S.rbox(0.0, 0.44, 0, 0.075, 0.13, w * 1.005, 0.05, seg)
      }
    }, 0, 0, 0.38)
  }
  seat(-0.12, 0.36, 0.25, true)
  seat(-0.12, -0.36, 0.25, true)
  // The rear bench, its back clear of the rear screen.
  seat(-0.8, 0, 0.66, false)
  // The rear seat's headrests (the Royal Saloon had them), lace-capped.
  if (near) {
    for (const z of [-0.42, 0.42]) {
      S.set({ ch: CH.velour, col: GREY_VELOUR })
      S.rbox(-1.38, 1.15, z, 0.05, 0.07, 0.13, 0.035, seg)
      S.set({ ch: CH.lace })
      S.rbox(-1.38, 1.155, z, 0.056, 0.075, 0.136, 0.04, seg)
    }
  }
  // The parcel shelf, and on it a box of tissues in a lace cover.
  S.set({ ch: CH.carpet, col: '#2e3036' })
  S.face(new Vector3(-1.6, 0.97, -0.72), new Vector3(-1.6, 0.97, 0.72), new Vector3(XBL + 0.02, yG(XBL) - 0.002, 0.72), new Vector3(XBL + 0.02, yG(XBL) - 0.002, -0.72))
  if (near) {
    S.set({ ch: CH.decal })
    const tx = -1.66; const ty = 0.975 + 0.04; const tz = 0.3
    S.decal(new Vector3(tx, ty + 0.036, tz), new Vector3(0, 0, 1), new Vector3(1, 0, 0), 0.12, 0.06, ATLAS.tissue)
    S.set({ ch: CH.lace })
    S.rbox(tx, ty, tz, 0.065, 0.04, 0.125, 0.02, 2)
    S.set({ ch: CH.velour, col: '#f0eeea' })
    S.rbox(tx, ty + 0.045, tz, 0.012, 0.015, 0.02, 0.01, 1)
  }
  // The dashboard, as an S120's: long and low, a padded top running the width under the screen, the binnacle's hood
  // over two big dials before the driver, the console with the radio and the heater's panel, wood along the face.
  // The pad: padded vinyl with a fine pebble grain. (It starts behind the dials, so they stand clear in front of it
  // under their hood.)
  S.set({ ch: CH.vinyl, col: DASH })
  S.rbox(0.62, 0.85, 0, 0.16, 0.072, 0.7, 0.04, seg)
  S.set({ ch: CH.plastic, col: DASH })
  S.rbox(0.4, 0.82, -0.285, 0.08, 0.04, 0.415, 0.03, seg)
  S.rbox(0.42, 0.67, 0, 0.12, 0.13, 0.69, 0.03, seg)
  S.rbox(0.35, 0.55, 0, 0.12, 0.22, 0.12, 0.02, seg)
  // The binnacle: a box behind the dials, and the hood over them with its lip forward toward the driver.
  S.set({ col: '#232427' })
  S.box(GX + 0.04, GY - 0.005, 0.36, 0.036, 0.075, 0.215)
  S.set({ col: DASH })
  S.rbox(GX + 0.03, GY + 0.083, 0.36, 0.06, 0.016, 0.225, 0.014, seg)
  S.rbox(GX - 0.027, GY + 0.071, 0.36, 0.008, 0.012, 0.222, 0.006, 1)
  // The wood along the passenger's side of the face, between the outer vent and the middle ones.
  S.set({ ch: CH.wood, col: '#5d3519' })
  S.box(0.317, 0.835, -0.385, 0.006, 0.016, 0.185)
  if (near) {
    // The dials, lit with the lamps; thin bright bezels; the small fuel and water gauges either side.
    S.set({ ch: CH.gauge, lamp: LAMP.dash })
    const R = 0.06
    S.decal(new Vector3(GX, GY, GZ_S), new Vector3(0, 0, 1), new Vector3(0, 1, 0), R, R, ATLAS.crownSpeedo)
    S.decal(new Vector3(GX, GY, GZ_T), new Vector3(0, 0, 1), new Vector3(0, 1, 0), R, R, ATLAS.crownTacho)
    S.decal(new Vector3(GX, GY - 0.02, 0.36 + 0.178), new Vector3(0, 0, 1), new Vector3(0, 1, 0), 0.03, 0.03, ATLAS.crownTemp)
    S.decal(new Vector3(GX, GY - 0.02, 0.36 - 0.178), new Vector3(0, 0, 1), new Vector3(0, 1, 0), 0.03, 0.03, ATLAS.crownFuel)
    S.set({ ch: CH.chrome, col: '#9a9ea3', lamp: LAMP.none })
    for (const z of [GZ_S, GZ_T]) {
      const ring: Vector3[] = []
      for (let k = 0; k <= 24; k++) { const a = k / 24 * Math.PI * 2; ring.push(new Vector3(GX - 0.003, GY + Math.cos(a) * (R + 0.002), z + Math.sin(a) * (R + 0.002))) }
      S.tube(ring, 0.0025, 4)
    }
    // The needles, orange, lit with the dials, each on its pivot at its dial's middle, made pointing straight up.
    for (const [z, part, len] of [[GZ_S, PART_C.needleS, 0.048], [GZ_T, PART_C.needleT, 0.048]] as Array<[number, number, number]>) {
      S.set({ part, ch: CH.plastic, col: '#ff6a1a', lamp: LAMP.dash })
      S.box(GX - 0.006, GY + len / 2 - 0.006, z, 0.0012, len / 2, 0.0016)
      S.set({ ch: CH.plastic, col: '#101010', lamp: LAMP.none })
      S.box(GX - 0.008, GY, z, 0.002, 0.006, 0.006)
    }
    // The small gauges' needles stay where they read: three-quarters full, the water warm.
    for (const z of [0.36 + 0.178, 0.36 - 0.178]) {
      S.set({ part: PART.body, ch: CH.plastic, col: '#ff6a1a', lamp: LAMP.dash })
      S.box(GX - 0.003, GY - 0.02 + 0.014, z + (z > 0.36 ? -0.004 : 0.004), 0.001, 0.012, 0.0012)
    }
    S.set({ part: PART.body, lamp: LAMP.none })
    // The radio and the heater's panel on the console's face, lit faintly at night; a knob either end of the radio.
    S.set({ ch: CH.gauge, lamp: LAMP.dash })
    S.decal(new Vector3(0.297, 0.772, -0.02), new Vector3(0, 0, 1), new Vector3(0, 1, 0), 0.09, 0.0225, ATLAS.crownRadio)
    S.decal(new Vector3(0.297, 0.715, -0.02), new Vector3(0, 0, 1), new Vector3(0, 1, 0), 0.09, 0.0225, ATLAS.crownHeater)
    S.set({ ch: CH.plastic, col: '#2c2d30', lamp: LAMP.none })
    for (const z of [-0.02 - 0.073, -0.02 + 0.075]) { S.box(0.289, 0.769, z, 0.008, 0.009, 0.009) }
    // The air vents, oblong, with their slats: two in the middle over the radio, one at each end of the face.
    const vent = (x: number, y: number, z: number, hw: number) => {
      S.set({ ch: CH.plastic, col: '#141518', lamp: LAMP.none })
      S.box(x, y, z, 0.005, 0.021, hw)
      S.set({ col: '#34353a' })
      for (let k = 0; k < 4; k++) { S.box(x - 0.004, y - 0.0135 + k * 0.009, z, 0.003, 0.0022, hw - 0.004) }
      S.box(x - 0.006, y, z, 0.004, 0.016, 0.003)
    }
    vent(0.316, 0.835, -0.075, 0.048); vent(0.316, 0.835, 0.04, 0.048)
    vent(0.316, 0.835, -0.62, 0.042)
    vent(0.455, 0.83, 0.635, 0.04)
    // The glovebox's lid in the lower face before the passenger: its shut line, the lock.
    S.set({ ch: CH.plastic, col: '#0c0c0d' })
    for (const [y0, y1, z0, z1] of [[0.618, 0.622, -0.6, -0.25], [0.758, 0.762, -0.6, -0.25], [0.618, 0.762, -0.602, -0.598], [0.618, 0.762, -0.252, -0.248]] as Array<[number, number, number, number]>) {
      S.box(0.299, (y0 + y1) / 2, (z0 + z1) / 2, 0.0015, (y1 - y0) / 2, (z1 - z0) / 2)
    }
    S.set({ ch: CH.chrome, col: '#ffffff' })
    S.box(0.296, 0.735, -0.425, 0.003, 0.009, 0.022)
    // The clock in the middle of the pad's face, its dark glass lit faintly green at night.
    S.set({ ch: CH.plastic, col: '#121214' })
    S.box(0.458, 0.893, -0.02, 0.006, 0.016, 0.042)
    S.set({ ch: CH.satin, col: '#070908' })
    S.box(0.452, 0.893, -0.02, 0.001, 0.009, 0.032)
    // Its digits: a narrow green readout, which is all that glows.
    S.set({ ch: CH.lens, col: '#0b100e', lamp: LAMP.dash })
    S.box(0.4505, 0.893, -0.02, 0.0006, 0.0045, 0.018)
    S.set({ lamp: LAMP.none })
    // The shift lever: the Royal Saloon's automatic, on the floor.
    S.set({ ch: CH.plastic, col: '#1c1c1d' })
    S.box(0.05, 0.44, 0, 0.1, 0.012, 0.06)
    S.set({ ch: CH.chrome, col: '#ffffff' })
    S.tube([new Vector3(0.05, 0.44, 0.02), new Vector3(0.02, 0.56, 0.02)], 0.007, 6)
    S.set({ ch: CH.plastic, col: '#202022' })
    S.rbox(0.02, 0.575, 0.02, 0.022, 0.03, 0.018, 0.012, 2)
    // The rear-view mirror, high in the middle of the screen: its stem from the roof, a dark housing, the glass.
    S.set({ ch: CH.plastic, col: '#1b1b1c' })
    S.tube([new Vector3(0.15, yTop(0.15) - 0.015, 0.02), new Vector3(0.125, 1.27, 0.02)], 0.006, 5)
    S.rbox(0.12, 1.25, 0.02, 0.014, 0.032, 0.1, 0.01, 2)
    S.set({ ch: CH.reflector, col: '#7d8488' })
    S.face(new Vector3(0.105, 1.225, 0.115), new Vector3(0.105, 1.225, -0.075), new Vector3(0.105, 1.275, -0.075), new Vector3(0.105, 1.275, 0.115))
  }
  // The steering wheel, on its own pivot: a thin black rim, two spokes falling in a shallow V, the wide horn pad.
  const sx = 0.24; const sy = 0.82; const sz = 0.36; const tilt = 0.42
  // The stalks on the column behind the wheel, which do not turn with it: lamps and indicators right, wipers left.
  S.set({ ch: CH.plastic, col: '#19191a' })
  {
    const cx = sx + Math.cos(tilt) * 0.075; const cy = sy - Math.sin(tilt) * 0.075
    S.rbox(cx, cy, sz, 0.045, 0.04, 0.04, 0.015, near ? 2 : 1)
    // The column's shroud on to the dash, a tapered sleeve under the binnacle.
    S.tube([new Vector3(sx + Math.cos(tilt) * 0.1, sy - Math.sin(tilt) * 0.1, sz), new Vector3(sx + Math.cos(tilt) * 0.24, sy - Math.sin(tilt) * 0.24, sz)], [0.038, 0.05], near ? 10 : 6)
    for (const k of [1, -1]) {
      S.tube([new Vector3(cx - 0.01, cy + 0.005, sz + k * 0.035), new Vector3(cx - 0.035, cy + 0.012, sz + k * 0.15)], 0.0055, 5)
      S.box(cx - 0.036, cy + 0.012, sz + k * 0.155, 0.008, 0.008, 0.012)
    }
  }
  S.set({ part: PART.steering, ch: CH.plastic, col: '#1d1d1f' })
  S.at(sx, sy, sz, () => {
    // The wheel's plane: square to the column, which falls forward at `tilt` from level.
    S.with(new Matrix4().makeRotationZ(-tilt), () => {
      const rim: Vector3[] = []
      const n = near ? 36 : 12
      for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2; rim.push(new Vector3(0, Math.cos(a) * 0.19, Math.sin(a) * 0.19)) }
      S.tube(rim, 0.0105, near ? 8 : 4)
      for (const k of [1, -1]) { S.tube([new Vector3(0.012, -0.02, k * 0.05), new Vector3(0.004, -0.07, k * 0.183)], 0.011, 5) }
      S.rbox(0.022, -0.025, 0, 0.024, 0.045, 0.08, 0.025, seg)
      if (near) {
        S.set({ ch: CH.decalChrome })
        S.decal(new Vector3(-0.003, -0.02, 0), new Vector3(0, 0, 1), new Vector3(0, 1, 0), 0.016, 0.016, ATLAS.crownEmblem)
        S.set({ ch: CH.plastic, col: '#1d1d1f' })
      }
      S.tube([new Vector3(0.03, 0, 0), new Vector3(0.3, 0, 0)], 0.032, 6)
    })
  })
  S.set({ part: PART.body })
}

/** A plain hull for the sun's shadow map: the body's box and the glasshouse. */
function hull (): BufferGeometry {
  const S = new Shape()
  // Kept inside the skin everywhere: a hull poking through would shade the panels round it (a pale oval left on
  // the roof's crown and the bonnet's rise where they stood above it).
  S.box(0, 0.52, 0, 2.25, 0.27, 0.78)
  S.box(-0.4, 1.04, 0, 1.05, 0.28, 0.6)
  for (const x of [AX, -AX]) { for (const z of [-0.715, 0.715]) { S.box(x, 0.3, z, 0.3, 0.3, 0.09) } }
  return S.geometry()
}

/** The Crown, parked. */
export function crownSpec (): VehicleSpec {
  const atlas = vehicleAtlas()
  const u = vehicleUniforms(atlas)
  u.uFlake.value = 1; u.uChalk.value = 0; u.uDust.value = 0.32
  const levels = { near: buildCrown('near'), mid: buildCrown('mid'), far: buildCrown('far') }
  return {
    name: 'crown',
    info: 'crown',
    infoAt: (ch, _part, p) => {
      if (ch === CH.lace) { return 'lace' }
      if (ch === CH.decal && Math.abs(p.z) < 0.1 && (p.x < -2.3 || p.x > 2.28)) { return 'numberplate' }
      if (p.x > 1.4 && p.x < 1.58 && p.y > 0.83 && Math.abs(p.z) > 0.6 && Math.abs(p.z) < 0.86) { return 'fendermirror' }
      return undefined
    },
    levels,
    shadow: hull(),
    atlas,
    uniforms: u,
    pivots: [
      { name: 'steerFL', id: -1, at: [AX, CROWN.hub, -CROWN.trackF / 2], parent: 'root' },
      { name: 'steerFR', id: -1, at: [AX, CROWN.hub, CROWN.trackF / 2], parent: 'root' },
      { name: 'wheelFL', id: PART.wheelFL, at: [0, 0, 0], parent: 'steerFL' },
      { name: 'wheelFR', id: PART.wheelFR, at: [0, 0, 0], parent: 'steerFR' },
      { name: 'wheelRL', id: PART.wheelRL, at: [-AX, CROWN.hub, -CROWN.trackR / 2], parent: 'root' },
      { name: 'wheelRR', id: PART.wheelRR, at: [-AX, CROWN.hub, CROWN.trackR / 2], parent: 'root' },
      { name: 'steering', id: PART.steering, at: [0.24, 0.82, 0.36] },
      { name: 'needleS', id: PART_C.needleS, at: [GX - 0.006, GY, GZ_S] },
      { name: 'wiperA', id: PART_C.wiperA, at: [XWS + 0.025, yTop(XWS) - 0.01, 0.62] },
      { name: 'wiperB', id: PART_C.wiperB, at: [XWS + 0.025, yTop(XWS) - 0.01, -0.05] },
      { name: 'needleT', id: PART_C.needleT, at: [GX - 0.006, GY, GZ_T] },
      // Doors hang on hinges at their front edges, a little inboard of the skin.
      { name: 'doorFR', id: PART_C.doorFR, at: [DOOR_F - 0.01, 0.6, 0.8] },
      { name: 'doorFL', id: PART_C.doorFL, at: [DOOR_F - 0.01, 0.6, -0.8] },
      { name: 'doorRR', id: PART_C.doorRR, at: [DOOR_B - 0.01, 0.6, 0.8] },
      { name: 'doorRL', id: PART_C.doorRL, at: [DOOR_B - 0.01, 0.6, -0.8] }
    ],
    doors: {
      driver: { pivot: 'doorFR', axis: 'y', angle: 1.1 },
      passenger: { pivot: 'doorFL', axis: 'y', angle: -1.1 },
      rearRight: { pivot: 'doorRR', axis: 'y', angle: 1.0 },
      rearLeft: { pivot: 'doorRL', axis: 'y', angle: -1.0 }
    },
    steerRatio: 16,
    column: [-Math.cos(0.42), Math.sin(0.42), 0],
    seat: [-0.25, 0.47, 0.36],
    // The screen leans back about 32 degrees: its normal, and 1.9 m up the glass for each metre of height.
    wipers: { axis: [0.527, 0.85, 0], foot: yTop(XWS), slant: 1.9, z: [0.62, -0.05], reach: 0.67, sweep: 1.85 },
    eyeHeight: 1.16,
    wheelRadius: CROWN.tyreR - 0.012,
    wheelbase: CROWN.wheelbase,
    track: CROWN.trackF,
    footprint: [2.45, 0.92]
  }
}
