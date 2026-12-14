// The enlargement seen from outside (docs/HOUSE.md, layout.ts): the wing's
// walls and its east end, the north corridor's lean-to with the bath annex
// at its end, the workroom's lean-to, the glazed veranda carried round
// behind the bonsai room and along the wing, and the undersides of the
// copper pent over it. Every opening in them is closed by board storm
// shutters (雨戸) while its room is not built (`shut` in layout.ts), each
// window with a dark backing; the lean-tos are roofed in painted
// batten-seam sheet (瓦棒葺き), as such additions were from the 1950s on;
// the bath's kerosene boiler has its tin chimney.
//
// Everything is added to the house shell's own meshers (houseShell.ts), one
// mesh per material, so the whole of it costs no draw call of its own but
// the sheet metal's. The wing's tiled roof, its valleys and gutters are laid
// with the main roof in houseShell.ts.

import { Vector3, Color, Matrix4, CylinderGeometry, ConeGeometry } from 'three'
import { lerp, smooth } from './rng'
import { noise1, unit, varyN } from './variation'
import { heightAt, SHELF } from './landform'
import { WING, GEYA, SAGYO_GEYA, EN, LEAN_TOS, EAST_PENT, DOORS, WINDOWS, BOILER, LEVEL, PLACES } from './layout'
import type { Mesher } from './houseShell'

/** What the shell lends: its meshers, its helpers, and the copper pent's seat. */
export interface WingKit {
  seed: number
  plaster: Mesher, board: Mesher, timber: Mesher, stone: Mesher, soffit: Mesher, tin: Mesher
  at: (x: number, y: number, z: number, ry?: number, rx?: number, rz?: number) => Matrix4
  beam: (m: Mesher, a: Vector3, b: Vector3, w: number, h: number, k?: number, shade?: number) => void
  /** An outer wall, as houseShell.ts builds the house's: footing line a to b, boards to `boardTop`, plaster to `top`, posts, holes [t0, t1, y0, y1]. */
  wall: (ax: number, az: number, bx: number, bz: number, y0: number, boardTop: number, top: number, posts: number[], plaster?: boolean, holes?: Array<[number, number, number, number]>) => void
}

const V3 = (x: number, y: number, z: number) => new Vector3(x, y, z)
const FLOOR = LEVEL.tatami
/** The wing's wall top (layout.ts WING_ROOF.top). */
const TOPW = 6.11
/** The lean-tos: the sheet's seat falls `pitch` a unit out from the head; under it 4 cm of boards and 12 cm rafters on the wall plate. */
const [GL, SL] = LEAN_TOS as [typeof LEAN_TOS[0], typeof LEAN_TOS[1]]
const geyaY = (x: number) => GL.head.y - GL.pitch * (x - GL.head.line)
const sagyoY = (x: number) => SL.head.y - SL.pitch * (SL.head.line - x)
const UNDER = 0.16
/** The lintel over doors and the glazing, as the rooms' (room.ts BEAM). */
const HEAD = 3.6
/** How far in from an outer wall's face its inside is drawn: a hand behind a room's own plaster (wing.ts: 0.16 in on an outer edge). */
const INNER = 0.13
/** The copper pent's underside, `run` in from its eave (as room.ts lays the south veranda's). */
const pentUnder = (run: number) => EAST_PENT.y0 + EAST_PENT.pitch * run

/** Whether the opening an id names is still behind its storm shutters. The glazing of the veranda goes with its door to the court. */
const shut = (id: string) => (DOORS.find(d => d.id === id) ?? WINDOWS.find(w => w.id === id))?.shut ?? false

export function buildWing (k: WingKit) {
  const { seed, plaster, board, timber, stone, soffit, tin, at, beam, wall } = k
  const c = new Color()

  // ------------------------------------------------------------ storm shutters
  /**
   * Board storm shutters (雨戸) closing an opening: panels as wide as a mat is
   * short, each a frame of stiles and rails with boards let in and battens
   * across them, run along a track outside the wall face, under a head
   * track and over a sill. Weathered as outdoor cedar is: grey where the
   * rain reaches, darker toward the foot where it splashes, each board its
   * own shade. `p` is the opening's start on the wall face, `dir` along it,
   * `out` away from the house. Behind a window, a dark backing.
   */
  const shutters = (p: Vector3, dir: Vector3, out: Vector3, len: number, y0: number, y1: number, s: number, window = false) => {
    board.mark('amado'); timber.mark('amado')
    // Cedar weathered silver-brown: paler than the wall's boards, which the eave keeps dark.
    board.rgb = [1.5, 1.42, 1.34]
    const n = Math.max(1, Math.round(len / (window ? 1.6 : 2.2)))
    const w = len / n
    const face = 0.1
    const P = (t: number, y: number, o: number) => p.clone().addScaledVector(dir, t).addScaledVector(out, o).setY(y)
    const rail = (t0: number, t1: number, ya: number, yb: number, o: number, depth: number, tone: number) => {
      board.box(new Matrix4().makeBasis(dir, V3(0, 1, 0), out).setPosition(P((t0 + t1) / 2, (ya + yb) / 2, o)), t1 - t0, yb - ya, depth, 1, tone, false)
    }
    // The tracks, head and sill, the whole run.
    beam(timber, P(-0.08, y1 + 0.06, face), P(len + 0.08, y1 + 0.06, face), 0.17, 0.12, 1, 0.75)
    beam(timber, P(-0.08, y0 - 0.05, face), P(len + 0.08, y0 - 0.05, face), 0.17, 0.1, 1, 0.7)
    for (let i = 0; i < n; i++) {
      const id = s * 37 + i
      const t0 = i * w + 0.004; const t1 = (i + 1) * w - 0.004
      // Each panel leans a hair in its track.
      const o = face + varyN(seed + 61, id, 0.006)
      const age = 0.78 + 0.22 * unit(seed + 62, id)
      // The stiles and rails.
      const sw = window ? 0.07 : 0.09
      rail(t0, t0 + sw, y0, y1, o + 0.03, 0.06, age * 0.92)
      rail(t1 - sw, t1, y0, y1, o + 0.03, 0.06, age * 0.92)
      rail(t0 + sw, t1 - sw, y1 - 0.1, y1, o + 0.03, 0.06, age)
      rail(t0 + sw, t1 - sw, y0, y0 + (window ? 0.1 : 0.15), o + 0.03, 0.06, age * 0.8)
      // The boards let in between, upright, with a hairline between each; darker toward the foot where the rain splashes.
      const inner = (t1 - sw) - (t0 + sw)
      const nb = Math.max(2, Math.round(inner / 0.3))
      const bw = inner / nb
      const bTop = y1 - 0.1; const bBot = y0 + (window ? 0.1 : 0.15)
      // Behind the boards, the gaps show dark.
      board.quad(P(t0 + sw, bBot, o - 0.002), P(t1 - sw, bBot, o - 0.002), P(t1 - sw, bTop, o - 0.002), P(t0 + sw, bTop, o - 0.002), 1, [0.12, 0.12, 0.12, 0.12])
      for (let b = 0; b < nb; b++) {
        const ta = t0 + sw + b * bw + 0.006; const tb = t0 + sw + (b + 1) * bw - 0.006
        const tone = age * (0.82 + 0.3 * unit(seed + 63, id * 11 + b))
        const foot = tone * 0.72; const head = tone * (1.02 + 0.06 * noise1(id + b * 0.3, 64))
        // Each board a little proud or sunk, and its middle a touch lighter where it has cupped.
        const ob = o + 0.012 + varyN(seed + 65, id * 11 + b, 0.004)
        const tm = (ta + tb) / 2
        board.quad(P(ta, bBot, ob), P(tm, bBot, ob + 0.003), P(tm, bTop, ob + 0.003), P(ta, bTop, ob), 0.9, [foot, foot * 1.04, head * 1.04, head])
        board.quad(P(tm, bBot, ob + 0.003), P(tb, bBot, ob), P(tb, bTop, ob), P(tm, bTop, ob + 0.003), 0.9, [foot * 1.04, foot, head, head * 1.04])
      }
      // Battens across the boards (押縁), every 70 cm or so.
      const nr = Math.max(1, Math.round((bTop - bBot) / 1.75))
      for (let j = 1; j <= nr; j++) {
        const y = lerp(bBot, bTop, j / (nr + 1))
        rail(t0 + sw, t1 - sw, y - 0.035, y + 0.035, o + 0.04, 0.04, age * lerp(0.78, 1, (y - y0) / (y1 - y0)))
      }
      // A finger hole worn dark at the closing stile.
      board.quad(P(t1 - sw - 0.1, y0 + 1.9, o + 0.0605), P(t1 - sw - 0.02, y0 + 1.9, o + 0.0605), P(t1 - sw - 0.02, y0 + 2.08, o + 0.0605), P(t1 - sw - 0.1, y0 + 2.08, o + 0.0605), 1, [0.25, 0.25, 0.25, 0.25])
    }
    board.rgb = [1, 1, 1]
    if (window) {
      // Behind the shutter, the window's dark backing, a hand inside the wall; its reveals.
      const d = -0.22
      const q = (a: Vector3, b: Vector3, cc: Vector3, dd: Vector3) => board.quad(a, b, cc, dd, 1, [0.05, 0.05, 0.05, 0.05])
      q(P(0, y0, d), P(len, y0, d), P(len, y1, d), P(0, y1, d))
      q(P(len, y0, d), P(len, y0, 0), P(len, y1, 0), P(len, y1, d))
      q(P(0, y0, 0), P(0, y0, d), P(0, y1, d), P(0, y1, 0))
      q(P(0, y1, d), P(len, y1, d), P(len, y1, 0), P(0, y1, 0))
      // The casing round it, and a sill that throws the water off.
      timber.mark('amado')
      beam(timber, P(-0.1, y1 + 0.18, 0.04), P(len + 0.1, y1 + 0.18, 0.04), 0.08, 0.1, 1, 0.7)
      beam(timber, P(-0.12, y0 - 0.14, 0.08), P(len + 0.12, y0 - 0.14, 0.08), 0.18, 0.06, 1, 0.6)
    }
    board.mark(''); timber.mark('')
  }

  /** The openings of an outer wall from a to b, as holes along it, with their shutters (layout.ts DOORS and WINDOWS on its line). */
  const openings = (ax: number, az: number, bx: number, bz: number, floor: number) => {
    const a = V3(ax, 0, az); const dir = V3(bx - ax, 0, bz - az).normalize()
    const out = V3(-dir.z, 0, dir.x)
    // The axis the wall runs along, and where it stands on the other.
    const along = dir.x !== 0 ? 'x' : 'z'
    const line = along === 'x' ? az : ax
    const holes: Array<[number, number, number, number]> = []
    const open: boolean[] = []
    const put = (span: readonly [number, number], y0: number, y1: number, id: string, window: boolean) => {
      const ta = along === 'x' ? (span[0] - ax) * dir.x : (span[0] - az) * dir.z
      const tb = along === 'x' ? (span[1] - ax) * dir.x : (span[1] - az) * dir.z
      const t0 = Math.min(ta, tb); const t1 = Math.max(ta, tb)
      holes.push([t0, t1, y0, y1]); open.push(!shut(id))
      if (shut(id)) { shutters(a.clone().addScaledVector(dir, t0), dir, out, t1 - t0, y0, y1, holes.length + Math.round(line * 7), window) }
    }
    for (const d of DOORS) { if (d.kind !== 'gate' && d.axis === along && Math.abs(d.line - line) < 0.01) { put(d.span, floor, d.zones.includes('yard') ? HEAD - 0.4 : HEAD, d.id, false) } }
    for (const w of WINDOWS) { if (w.axis === along && Math.abs(w.line - line) < 0.01) { put(w.span, w.sill, w.head, w.id, true) } }
    return Object.assign(holes, { open })
  }

  /**
   * The inside of an outer wall from a to b (as `wall` builds its outside):
   * a plain plaster face `INNER` in from the outer one, a hand behind where
   * a room puts its own plaster (wing.ts, an outer edge's inset), so a room
   * that is drawn hides it; and at each opening whose shutters are down, its
   * reveal: the jambs, the head and the sill through the wall's thickness,
   * behind the room's own frame. While a room is not drawn (from outside, a
   * window seen from afar or aslant: house.ts), what is seen through its
   * openings is the dim inside of the house, not the far side of it.
   */
  const inside = (ax: number, az: number, bx: number, bz: number, y0: number, top: number, holes: Array<[number, number, number, number]>, open: boolean[]) => {
    const a = V3(ax, 0, az); const dir = V3(bx - ax, 0, bz - az); const len = dir.length(); dir.normalize()
    const into = V3(dir.z, 0, -dir.x)
    const P = (t: number, y: number, d = INNER) => a.clone().addScaledVector(dir, t).addScaledVector(into, d).setY(y)
    const cuts = [...new Set([0, len, ...holes.flatMap(h => [h[0], h[1]])])].filter(t => t >= 0 && t <= len).sort((p, q) => p - q)
    for (let i = 0; i < cuts.length - 1; i++) {
      const t0 = cuts[i] as number; const t1 = cuts[i + 1] as number
      // The bands of this strip above and below any opening across it.
      let bands: Array<[number, number]> = [[y0, top]]
      for (const h of holes) {
        if (h[0] > t0 + 1e-4 || h[1] < t1 - 1e-4) { continue }
        bands = bands.flatMap(([p, q]) => [[p, Math.min(q, h[2])], [Math.max(p, h[3]), q]] as Array<[number, number]>).filter(([p, q]) => q - p > 1e-3)
      }
      // Facing in: wound the other way round from the outside's.
      for (const [p, q] of bands) { plaster.quad(P(t1, p), P(t0, p), P(t0, q), P(t1, q), 1.6, [0.7, 0.7, 0.8, 0.8]) }
    }
    plaster.mark('')
    timber.mark('hashira')
    holes.forEach((h, i) => {
      if (!open[i]) { return }
      // A hair outside the hole, so that a room's own posts and frame, on the hole's edges, hide them whole.
      const t0 = h[0] - 0.008; const t1 = h[1] + 0.008; const ya = h[2] - 0.008; const yb = h[3] + 0.008
      const q = (m: Mesher, p0: Vector3, p1: Vector3, p2: Vector3, p3: Vector3, s: number) => m.quad(p0, p1, p2, p3, 1, [s, s, s, s])
      // The jambs face into the opening, the head down, the sill up.
      q(timber, P(t0, ya, 0), P(t0, ya), P(t0, yb), P(t0, yb, 0), 0.7)
      q(timber, P(t1, ya), P(t1, ya, 0), P(t1, yb, 0), P(t1, yb), 0.7)
      q(timber, P(t0, yb, 0), P(t0, yb), P(t1, yb), P(t1, yb, 0), 0.55)
      q(board, P(t1, ya, 0), P(t1, ya), P(t0, ya), P(t0, ya, 0), 0.8)
    })
    timber.mark('')
  }
  /** Where the enlargement's walls were drawn from outside, to be given their insides once the shutters are placed. */
  const walls: Array<Parameters<typeof inside>> = []

  /** A footing of fieldstone along a wall's foot, from below the ground up to `y`. */
  const footing = (ax: number, az: number, bx: number, bz: number, y: number) => {
    const lo = Math.min(heightAt(ax, az), heightAt(bx, bz), heightAt((ax + bx) / 2, (az + bz) / 2)) - 0.25
    const len = Math.hypot(bx - ax, bz - az)
    const dir = V3(bx - ax, 0, bz - az).normalize()
    stone.mark('soseki')
    // In stones of their own length and shade, not one cast strip.
    for (let t = 0; t < len - 0.05;) {
      const l = Math.min(len - t, 0.9 + 0.8 * unit(seed + 70, Math.round((ax + az + t) * 10)))
      const m = V3(ax, 0, az).addScaledVector(dir, t + l / 2)
      const top = y + varyN(seed + 71, Math.round(t * 10 + ax), 0.025)
      stone.box(new Matrix4().makeBasis(dir, V3(0, 1, 0), V3(-dir.z, 0, dir.x)).setPosition(m.setY((lo + top) / 2)), l - 0.025, top - lo, 0.2, 0.8, 0.68 + 0.16 * unit(seed + 72, Math.round(t * 10 + az)), false)
      t += l
    }
    stone.mark('')
  }

  /** A plaster gable over a wall from a to b, from `y` at its top up to the sloped line ya..yb (the lean-to's underside). */
  const slopeTop = (ax: number, az: number, bx: number, bz: number, y: number, ya: number, yb: number) => {
    const A = V3(ax, y, az); const B = V3(bx, y, bz)
    if (Math.max(ya, yb) - y < 0.01) { return }
    plaster.quad(A, B, B.clone().setY(Math.max(y, yb)), A.clone().setY(Math.max(y, ya)), 1.6, [0.75, 0.75, 0.62, 0.62])
    beam(timber, V3(ax, ya - 0.06, az).add(V3(bz - az, 0, ax - bx).normalize().multiplyScalar(-0.05)), V3(bx, yb - 0.06, bz).add(V3(bz - az, 0, ax - bx).normalize().multiplyScalar(-0.05)), 0.1, 0.12, 1, 0.6)
  }

  // ------------------------------------------------------------ the wing's walls
  // Above the copper pent on the south and the lean-to on the north, only a
  // frieze of plaster up to the wing's eaves shows; the east end is whole,
  // boarded below and plastered above, with the workroom's and the store's
  // windows.
  wall(WING.x0, WING.z0, WING.x0, -27.5, sagyoY(WING.x0) - 0.12, sagyoY(WING.x0) - 0.12, TOPW, [0, 7.56])
  wall(WING.x0, -27.5, WING.x0, WING.z1, 4.22, 4.22, TOPW, [0, 7.5, 12.5, 17.5, 22.44])
  wall(WING.x1, WING.z1, WING.x1, WING.z0, geyaY(WING.x1) - 0.12, geyaY(WING.x1) - 0.12, TOPW, [0, 5, 10, 15, 20, 25, 30])
  {
    const holes = openings(WING.x1, WING.z0, WING.x0, WING.z0, FLOOR)
    wall(WING.x1, WING.z0, WING.x0, WING.z0, FLOOR, 1.7, TOPW, [0, 5.06, 10.12], true, holes)
    walls.push([WING.x1, WING.z0, WING.x0, WING.z0, LEVEL.earth, TOPW, holes, holes.open])
    footing(WING.x1, WING.z0 - 0.06, WING.x0, WING.z0 - 0.06, FLOOR - 0.02)
  }

  // ------------------------------------------------------------ the corridor's lean-to and the bath annex
  {
    const top = geyaY(GEYA.x) - UNDER
    const holes = openings(GEYA.x, WING.z1, GEYA.x, GEYA.annexZ, FLOOR)
    wall(GEYA.x, WING.z1, GEYA.x, GEYA.annexZ, FLOOR, 1.7, top, [0, 2.44, 7.44, 12.44, 17.44], true, holes)
    walls.push([GEYA.x, WING.z1, GEYA.x, GEYA.annexZ, FLOOR, top, holes, holes.open])
    footing(GEYA.x + 0.06, WING.z1, GEYA.x + 0.06, GEYA.annexZ, FLOOR - 0.02)
    // The toilet's west wall, its top following the roof down.
    const tA = geyaY(GEYA.x) - UNDER; const tB = geyaY(GEYA.annexX) - UNDER
    wall(GEYA.x, GEYA.annexZ, GEYA.annexX, GEYA.annexZ, FLOOR, 1.7, tB, [0, 2.47])
    walls.push([GEYA.x, GEYA.annexZ, GEYA.annexX, GEYA.annexZ, FLOOR, tB, [], []])
    slopeTop(GEYA.x, GEYA.annexZ + 0.06, GEYA.annexX, GEYA.annexZ + 0.06, tB, tA, tB)
    footing(GEYA.x, GEYA.annexZ + 0.06, GEYA.annexX, GEYA.annexZ + 0.06, FLOOR - 0.02)
    // The annex's north wall, with the toilet's, the washroom's and the bath's windows.
    const ah = openings(GEYA.annexX, GEYA.annexZ, GEYA.annexX, WING.z0, FLOOR)
    wall(GEYA.annexX, GEYA.annexZ, GEYA.annexX, WING.z0, FLOOR, 1.7, tB, [0, 2.5, 7.5, 12.56], true, ah)
    walls.push([GEYA.annexX, GEYA.annexZ, GEYA.annexX, WING.z0, LEVEL.bath, tB, ah, ah.open])
    footing(GEYA.annexX + 0.06, GEYA.annexZ, GEYA.annexX + 0.06, WING.z0, FLOOR - 0.02)
    // Its east end, from the annex's corner to the wing's, under the lean-to's slope.
    wall(GEYA.annexX, WING.z0, WING.x1, WING.z0, FLOOR, 1.7, tB, [0, 2.47])
    walls.push([GEYA.annexX, WING.z0, WING.x1, WING.z0, LEVEL.bath, tB, [], []])
    slopeTop(GEYA.annexX, WING.z0 - 0.06, WING.x1, WING.z0 - 0.06, tB, tB, geyaY(WING.x1) - UNDER)
    footing(GEYA.annexX, WING.z0 - 0.06, WING.x1, WING.z0 - 0.06, FLOOR - 0.02)
  }

  // ------------------------------------------------------------ the workroom's lean-to
  {
    const earth = LEVEL.earth + 0.05
    const lo = sagyoY(SAGYO_GEYA.x) - UNDER; const hi = sagyoY(WING.x0) - UNDER
    // South, with the big doors to the yard.
    const sh = openings(SAGYO_GEYA.x, WING.z0, SAGYO_GEYA.x, SAGYO_GEYA.z1, earth)
    wall(SAGYO_GEYA.x, WING.z0, SAGYO_GEYA.x, SAGYO_GEYA.z1, earth, 1.7, lo, [0, 7.56], true, sh)
    walls.push([SAGYO_GEYA.x, WING.z0, SAGYO_GEYA.x, SAGYO_GEYA.z1, earth, lo, sh, sh.open])
    footing(SAGYO_GEYA.x - 0.06, WING.z0, SAGYO_GEYA.x - 0.06, SAGYO_GEYA.z1, earth - 0.02)
    // East, with the earth floor's window.
    const eh = openings(WING.x0, WING.z0, SAGYO_GEYA.x, WING.z0, earth)
    wall(WING.x0, WING.z0, SAGYO_GEYA.x, WING.z0, earth, 1.7, lo, [0, 5], true, eh)
    walls.push([WING.x0, WING.z0, SAGYO_GEYA.x, WING.z0, earth, lo, eh, eh.open])
    slopeTop(WING.x0, WING.z0 - 0.06, SAGYO_GEYA.x, WING.z0 - 0.06, lo, hi, lo)
    footing(WING.x0, WING.z0 - 0.06, SAGYO_GEYA.x, WING.z0 - 0.06, earth - 0.02)
    // West, to the court, with its glazed door; past the glazing's line, only above the copper pent.
    const wh = openings(SAGYO_GEYA.x, SAGYO_GEYA.z1, EN.x, SAGYO_GEYA.z1, earth)
    wall(SAGYO_GEYA.x, SAGYO_GEYA.z1, EN.x, SAGYO_GEYA.z1, earth, 1.7, lo, [0, EN.x - SAGYO_GEYA.x], true, wh)
    walls.push([SAGYO_GEYA.x, SAGYO_GEYA.z1, EN.x, SAGYO_GEYA.z1, earth, lo, wh, wh.open])
    slopeTop(SAGYO_GEYA.x, SAGYO_GEYA.z1 + 0.06, EN.x, SAGYO_GEYA.z1 + 0.06, lo, lo, sagyoY(EN.x) - UNDER)
    footing(SAGYO_GEYA.x, SAGYO_GEYA.z1 + 0.06, EN.x, SAGYO_GEYA.z1 + 0.06, earth - 0.02)
    const pTop = pentUnder(EN.x - EAST_PENT.alongWing.eave) + 0.25
    wall(EN.x, SAGYO_GEYA.z1, WING.x0, SAGYO_GEYA.z1, pTop, pTop, sagyoY(EN.x) - UNDER, [])
    slopeTop(EN.x, SAGYO_GEYA.z1 + 0.06, WING.x0, SAGYO_GEYA.z1 + 0.06, sagyoY(EN.x) - UNDER, sagyoY(EN.x) - UNDER, hi)
  }

  // ------------------------------------------------------------ inside the walls
  // The walls' insides and their openings' reveals; and under each new room a
  // floor of dark boards a little below its own, so the ground is not seen
  // through a window while the room is not drawn.
  for (const w of walls) { inside(...w) }
  board.mark('')
  for (const p of PLACES) {
    if (!p.roofed) { continue }
    for (const f of p.floors) {
      const y = f.y - 0.03
      board.quad(V3(f.x0, y, f.z0), V3(f.x0, y, f.z1), V3(f.x1, y, f.z1), V3(f.x1, y, f.z0), 1, [0.3, 0.3, 0.3, 0.3])
    }
  }
  board.mark('')

  // ------------------------------------------------------------ the glazed veranda's outer line
  // Along corridor A and the wing's engawa: under the copper pent, a sill
  // beam on a boarded skirt and stones, posts at the corners, a head beam
  // and the beam the pent's rafters rest on; between them the glazed doors,
  // behind their storm shutters until the veranda is built, and at the far
  // end the box the shutters are kept in by day (戸袋).
  {
    const wet = (run: number) => pentUnder(run)
    const enY = LEVEL.boards
    const runA = { a: V3(EN.x, 0, EN.z), b: V3(-5, 0, EN.z) }
    const runB = { a: V3(EN.x, 0, -27.5), b: V3(EN.x, 0, EN.z) }
    const underAt = (p: Vector3) => Math.max(wet(p.z - EAST_PENT.alongA.eave), wet(p.x - EAST_PENT.alongWing.eave))
    for (const [ri, r] of [runA, runB].entries()) {
      const dir = r.b.clone().sub(r.a); const len = dir.length(); dir.normalize()
      const out = V3(-dir.z, 0, dir.x)
      const P = (t: number, y: number, o = 0) => r.a.clone().addScaledVector(dir, t).addScaledVector(out, o).setY(y)
      // The skirt under the floor's edge, its boards upright, down into the ground; the sill beam over it.
      const g0 = Math.min(heightAt(r.a.x, r.a.z), heightAt(r.b.x, r.b.z)) - 0.1
      board.mark('engawa')
      for (let t = 0; t < len - 0.01; t += 0.3) {
        const t1 = Math.min(len, t + 0.3)
        const tone = 0.62 + 0.18 * unit(seed + 80 + ri, Math.round(t * 10))
        board.quad(P(t, g0, 0.04), P(t1, g0, 0.04), P(t1, enY - 0.16, 0.04), P(t, enY - 0.16, 0.04), 0.8, [tone * 0.7, tone * 0.7, tone, tone])
      }
      board.mark('')
      timber.mark('engawa')
      beam(timber, P(0, enY - 0.1, 0.02), P(len, enY - 0.1, 0.02), 0.18, 0.16, 1, 0.75)
      footing(P(0, 0, 0.12).x, P(0, 0, 0.12).z, P(len, 0, 0.12).x, P(len, 0, 0.12).z, g0 + 0.18)
      // The head beam, the small wall over it, and the beam under the rafters.
      const ua = underAt(P(0, 0, 0)); const ub = underAt(P(len, 0, 0))
      beam(timber, P(0, HEAD + 0.06, 0.02), P(len, HEAD + 0.06, 0.02), 0.14, 0.12, 1, 0.8)
      board.quad(P(0, HEAD + 0.12, 0.01), P(len, HEAD + 0.12, 0.01), P(len, ub - 0.16, 0.01), P(0, ua - 0.16, 0.01), 0.8, [0.6, 0.6, 0.55, 0.55])
      beam(timber, P(0, (ua + ub) / 2 - 0.09, 0.03), P(len, (ua + ub) / 2 - 0.09, 0.03), 0.16, 0.16, 1, 0.7)
      timber.mark('')
      if (shut('higashiNaka')) {
        // Shut along their whole length; the end bay of the engawa is the shutter box's.
        const boxLen = ri === 1 ? 2.3 : 0
        shutters(P(boxLen, 0, 0), dir, out, len - boxLen, enY, HEAD, 90 + ri)
      }
    }
    // The posts at the corners, on stones.
    timber.mark('hashira')
    for (const [x, z] of [[EN.x, EN.z], [-5, EN.z], [EN.x, -27.5]] as const) {
      const g = heightAt(x, z)
      const top = underAt(V3(x, 0, z)) - 0.02
      timber.box(at(x, (g + 0.1 + top) / 2, z), 0.24, top - g - 0.1, 0.24, 1, 0.85, false)
      stone.box(at(x, g + 0.04, z, 0.3), 0.5, 0.16, 0.48, 0.8, 0.72, false)
    }
    timber.mark('')
    // The shutter box at the engawa's south end: boards on a frame, standing out from the line.
    board.mark('amado')
    {
      const x0 = EN.x - 0.62; const x1 = EN.x - 0.04; const z0 = -27.5; const z1 = -25.2
      const yb = enY - 0.06; const yt = HEAD + 0.12
      // Its face, in upright boards, and its ends.
      for (let z = z0; z < z1 - 0.01; z += 0.29) {
        const za = z; const zb = Math.min(z1, z + 0.29) - 0.006
        const tone = 0.7 + 0.25 * unit(seed + 84, Math.round(z * 10))
        board.quad(V3(x0, yb, za), V3(x0, yb, zb), V3(x0, yt, zb), V3(x0, yt, za), 0.9, [tone * 0.75, tone * 0.75, tone, tone])
      }
      board.quad(V3(x1, yb, z1), V3(x0, yb, z1), V3(x0, yt, z1), V3(x1, yt, z1), 0.9, [0.6, 0.6, 0.75, 0.75])
      board.box(at((x0 + x1) / 2, yt + 0.04, (z0 + z1) / 2), x1 - x0 + 0.1, 0.08, z1 - z0 + 0.08, 1, 0.65, false)
      for (const y of [yb + 1.2, yb + 2.6]) { board.box(at(x0 - 0.02, y, (z0 + z1) / 2), 0.03, 0.06, z1 - z0, 1, 0.6, false) }
    }
    board.mark('')

    // The end of corridor A, to the south veranda: a glazed door behind its shutters, and over it the small wall up to the pent.
    {
      const zA = EN.z; const zB = WING.z1
      if (shut('higashiS')) { shutters(V3(-5, 0, -6.85), V3(0, 0, 1), V3(-1, 0, 0), 1.7, enY, HEAD, 95) }
      timber.mark('engawa')
      beam(timber, V3(-5.02, HEAD + 0.06, zA), V3(-5.02, HEAD + 0.06, zB), 0.14, 0.12, 1, 0.8)
      timber.mark('')
      const ua = wet(zA - EAST_PENT.alongA.eave); const ub = wet(zB - EAST_PENT.alongA.eave)
      board.quad(V3(-5.03, HEAD + 0.12, zA), V3(-5.03, HEAD + 0.12, zB), V3(-5.03, ub - 0.02, zB), V3(-5.03, ua - 0.02, zA), 0.8, [0.6, 0.6, 0.55, 0.55])
      // Its sill, and the skirt under it.
      const g = heightAt(-5.1, -6)
      board.quad(V3(-5.04, g - 0.1, zA), V3(-5.04, g - 0.1, zB), V3(-5.04, enY - 0.16, zB), V3(-5.04, enY - 0.16, zA), 0.8, [0.5, 0.5, 0.7, 0.7])
    }
  }

  // ------------------------------------------------------------ under the copper pent
  // The boarded underside of the pent and its rafters, over corridor A, the
  // engawa, and the south veranda's eave where it now runs on to the
  // south-east hip (the rest of that is room.ts's); a hip rafter and a
  // valley rafter at the corners.
  {
    const EP = EAST_PENT
    const span = EP.depth
    type U = { pt: (u: number, run: number) => Vector3, u0: number, u1: number, rMin: (u: number) => number, rMax: (u: number) => number, step: number }
    const parts: U[] = [
      { pt: (u, run) => V3(u, pentUnder(run), EP.alongA.eave + run), u0: EP.alongA.x0, u1: EP.valley[1][0], rMin: u => Math.max(0, u - EP.alongA.x1), rMax: u => Math.min(span, u - EP.alongA.x0), step: 0.5 },
      { pt: (u, run) => V3(EP.alongWing.eave + run, pentUnder(run), u), u0: EP.alongWing.z0, u1: EP.valley[1][1], rMin: u => Math.max(0, u - EP.alongWing.z1), rMax: () => span, step: 0.5 },
      { pt: (u, run) => V3(EP.alongA.x0 + run, pentUnder(run), u), u0: EP.hip[0][1], u1: -7, rMin: () => 0, rMax: u => Math.min(span, u - EP.hip[0][1]), step: 0.5 }
    ]
    soffit.mark('hisashi'); timber.mark('hisashi')
    for (const [pi, pt] of parts.entries()) {
      const n = Math.ceil((pt.u1 - pt.u0) / 0.55)
      for (let i = 0; i < n; i++) {
        const ua = lerp(pt.u0, pt.u1, i / n); const ub = lerp(pt.u0, pt.u1, (i + 1) / n)
        const tone = 0.78 + 0.2 * unit(seed + 90 + pi, i)
        for (let j = 0; j < 3; j++) {
          const r = (u: number, f: number) => { const lo = Math.min(span, pt.rMin(u)); return lerp(lo, Math.max(lo, pt.rMax(u)), f) }
          const q = [pt.pt(ua, r(ua, j / 3)), pt.pt(ub, r(ub, j / 3)), pt.pt(ub, r(ub, (j + 1) / 3)), pt.pt(ua, r(ua, (j + 1) / 3))]
          const a = soffit.vert(q[0] as Vector3, V3(0, -1, 0), 0, 0, tone); const b = soffit.vert(q[1] as Vector3, V3(0, -1, 0), ub - ua, 0, tone)
          const cc = soffit.vert(q[2] as Vector3, V3(0, -1, 0), ub - ua, 1, tone * 0.85); const d = soffit.vert(q[3] as Vector3, V3(0, -1, 0), 0, 1, tone * 0.85)
          // Face down.
          soffit.upTri(a, b, cc); soffit.upTri(a, cc, d)
          const m = soffit.idx.length
          for (let e = m - 6; e < m; e += 3) { const t = soffit.idx[e + 1] as number; soffit.idx[e + 1] = soffit.idx[e + 2] as number; soffit.idx[e + 2] = t }
        }
      }
      // Rafters, every 20 cm, from the eave or the valley to the wall or the hip.
      for (let u = pt.u0 + 0.25; u < pt.u1 - 0.1; u += pt.step) {
        const r0 = Math.max(0.04, pt.rMin(u)); const r1 = pt.rMax(u) - 0.05
        if (r1 - r0 < 0.2) { continue }
        beam(timber, pt.pt(u, r0).add(V3(0, -0.06, 0)), pt.pt(u, r1).add(V3(0, -0.06, 0)), 0.085, 0.11, 1, 0.7 + 0.2 * unit(seed + 95 + pi, Math.round(u * 10)))
      }
    }
    // The hip rafter at the south-east corner and the valley rafter in the inside one.
    beam(timber, V3(EP.hip[1][0] - 0.1, pentUnder(span) - 0.12, EP.hip[1][1] - 0.1), V3(EP.hip[0][0] + 0.03, pentUnder(0) - 0.1, EP.hip[0][1] + 0.03), 0.12, 0.16, 1, 0.65)
    beam(timber, V3(EP.valley[1][0] - 0.1, pentUnder(span) - 0.12, EP.valley[1][1] - 0.1), V3(EP.valley[0][0] + 0.03, pentUnder(0) - 0.1, EP.valley[0][1] + 0.03), 0.12, 0.16, 1, 0.65)
    soffit.mark(''); timber.mark('')
  }

  // ------------------------------------------------------------ the lean-tos' roofs
  // Painted sheet over battens (瓦棒葺き): the sheet turned up over a wooden
  // batten every 45 cm, running down the slope, a drip folded over the
  // fascia at the eave and a cover over the verge. Thirty years of sun have
  // chalked the oxide red toward brown, palest high on the battens; rust
  // shows at the nail heads and runs where the water leaves the eave.
  const PAINT = new Color('#552e24'); const CHALK = new Color('#735a50'); const RUST = new Color('#5e3418')
  const paint = (out: Color, x: number, z: number, run: number, onBatten: boolean) => {
    out.copy(PAINT).lerp(CHALK, Math.min(1, 0.15 + 0.3 * (0.5 + 0.5 * noise1(z * 0.21 + x * 0.05, 120)) + (onBatten ? 0.2 : 0)))
    // Rust streaks down from the eave's end of each bay, and in patches.
    const streak = Math.max(0, noise1(z * 2.3, 121)) * smooth(1.3, 0, run)
    out.lerp(RUST, Math.min(0.7, streak * 0.8 + Math.max(0, noise1(x * 1.3 + z * 0.7, 122) - 0.55)))
    return out
  }
  interface Lean { head: number, fall: number, y: (x: number) => number, rects: Array<{ x0: number, x1: number, z0: number, z1: number }>, eaves: Array<{ x: number, z0: number, z1: number }>, verges: Array<{ z: number, x0: number, x1: number, end: 1 | -1 }>, wall: (x: number, z: number) => boolean }
  const leans: Lean[] = [
    {
      head: GL.head.line, fall: 1, y: geyaY,
      rects: [{ x0: WING.x1, x1: 18.7, z0: -35.6, z1: WING.z1 }, { x0: 18.7, x1: 21.2, z0: -35.6, z1: -21.66 }],
      eaves: GL.eaves.map(e => ({ x: e.x, z0: e.z0, z1: e.z1 })),
      verges: [{ z: WING.z1, x0: WING.x1, x1: 18.7, end: 1 }, { z: -21.66, x0: 18.7, x1: 21.2, end: 1 }, { z: -35.6, x0: WING.x1, x1: 21.2, end: -1 }],
      wall: (x, z) => (x < GEYA.x && z > GEYA.annexZ) || (x < GEYA.annexX && z > WING.z0 && z <= GEYA.annexZ)
    },
    {
      head: SL.head.line, fall: -1, y: sagyoY,
      rects: [{ x0: -1.2, x1: WING.x0, z0: -35.6, z1: -26.9 }],
      eaves: SL.eaves.map(e => ({ x: e.x, z0: e.z0, z1: e.z1 })),
      verges: [{ z: -26.9, x0: -1.2, x1: WING.x0, end: 1 }, { z: -35.6, x0: -1.2, x1: WING.x0, end: -1 }],
      wall: (x, z) => x > SAGYO_GEYA.x && z > WING.z0 && z < SAGYO_GEYA.z1
    }
  ]
  for (const [li, L] of leans.entries()) {
    const up = V3(L.fall * GL.pitch, 1, 0).normalize()
    const S = (x: number, z: number, lift = 0.02) => V3(x, L.y(x) + lift, z)
    tin.mark('geya')
    for (const r of L.rects) {
      // The sheet, in bays between the battens.
      const nz = Math.ceil((r.z1 - r.z0) / 0.5); const nx = Math.max(2, Math.ceil((r.x1 - r.x0) / 0.8))
      const rows: number[][] = []
      for (let i = 0; i <= nz; i++) {
        const z = lerp(r.z0, r.z1, i / nz); const row: number[] = []
        for (let j = 0; j <= nx; j++) {
          const x = lerp(r.x0, r.x1, j / nx)
          const eaveRun = Math.min(...L.eaves.filter(e => z >= e.z0 - 0.01 && z <= e.z1 + 0.01).map(e => Math.abs(e.x - x)), 9)
          paint(c, x, z, eaveRun, false)
          tin.rgb = [c.r, c.g, c.b]
          row.push(tin.vert(S(x, z), up, x, z))
        }
        rows.push(row)
      }
      for (let i = 0; i < nz; i++) {
        for (let j = 0; j < nx; j++) {
          const a = (rows[i] as number[])[j] as number; const b = (rows[i] as number[])[j + 1] as number; const d = (rows[i + 1] as number[])[j] as number; const e = (rows[i + 1] as number[])[j + 1] as number
          tin.upTri(a, b, e); tin.upTri(a, e, d)
        }
      }
      // The battens, sheet-covered, down the slope; the end ones at the verges.
      for (let z = r.z0 + 0.05; z <= r.z1 - 0.04; z += 1.1) {
        const xa = L.fall > 0 ? r.x0 + 0.02 : r.x1 - 0.02
        const xb = L.fall > 0 ? r.x1 + 0.02 : r.x0 - 0.02
        paint(c, (xa + xb) / 2, z, 2, true)
        tin.rgb = [c.r, c.g, c.b]
        beam(tin, S(xa, z, 0.05), S(xb, z, 0.05), 0.1, 0.08, 1, 1)
      }
    }
    // At each eave, the drip folded over the fascia; below it the fascia board.
    for (const e of L.eaves) {
      const ex = e.x + L.fall * 0.03
      paint(c, ex, e.z0, 0, false); tin.rgb = [c.r * 0.9, c.g * 0.9, c.b * 0.9]
      beam(tin, V3(ex, L.y(e.x) - 0.03, e.z0), V3(ex, L.y(e.x) - 0.03, e.z1), 0.025, 0.12, 1, 1)
      timber.mark('geya')
      beam(timber, V3(e.x - L.fall * 0.02, L.y(e.x) - 0.13, e.z0), V3(e.x - L.fall * 0.02, L.y(e.x) - 0.13, e.z1), 0.045, 0.2, 1, 0.7)
      timber.mark('')
    }
    // The verges: a cover sheet over the edge, a bargeboard under it.
    for (const v of L.verges) {
      paint(c, v.x0, v.z, 1, true); tin.rgb = [c.r * 0.95, c.g * 0.95, c.b * 0.95]
      const zz = v.z + v.end * 0.035
      beam(tin, V3(v.x0, L.y(v.x0) + 0.07, zz), V3(v.x1, L.y(v.x1) + 0.07, zz), 0.06, 0.16, 1, 1)
      timber.mark('geya')
      beam(timber, V3(v.x0, L.y(v.x0) - 0.12, v.z - v.end * 0.01), V3(v.x1, L.y(v.x1) - 0.12, v.z - v.end * 0.01), 0.05, 0.22, 1, 0.72)
      timber.mark('')
    }
    // The head: the sheet turned up against the wing's wall under a flashing.
    paint(c, L.head, -20, 3, true); tin.rgb = [c.r, c.g, c.b]
    const zs = L.rects.map(r => [r.z0, r.z1]).flat()
    beam(tin, V3(L.head + L.fall * 0.03, L.y(L.head) + 0.14, Math.min(...zs)), V3(L.head + L.fall * 0.03, L.y(L.head) + 0.14, Math.max(...zs)), 0.03, 0.26, 1, 1)
    tin.mark('')
    // Underneath, the boards, all over (inside, the rooms' ceilings will hang under them); where it overhangs the walls,
    // the rafters every 45 cm.
    soffit.mark('geya'); timber.mark('geya')
    for (const r of L.rects) {
      for (let z = r.z0; z < r.z1 - 0.01; z += 0.45) {
        const z1 = Math.min(r.z1, z + 0.45)
        const nx = Math.max(1, Math.ceil((r.x1 - r.x0) / 0.8))
        const tone = 0.7 + 0.2 * unit(seed + 130 + li, Math.round(z * 10))
        for (let j = 0; j < nx; j++) {
          const xa = lerp(r.x0, r.x1, j / nx); const xb = lerp(r.x0, r.x1, (j + 1) / nx)
          const a = soffit.vert(V3(xa, L.y(xa) - 0.045, z), V3(0, -1, 0), xa, z, tone); const b = soffit.vert(V3(xb, L.y(xb) - 0.045, z), V3(0, -1, 0), xb, z, tone)
          const cc = soffit.vert(V3(xb, L.y(xb) - 0.045, z1), V3(0, -1, 0), xb, z1, tone); const d = soffit.vert(V3(xa, L.y(xa) - 0.045, z1), V3(0, -1, 0), xa, z1, tone)
          soffit.upTri(a, b, cc); soffit.upTri(a, cc, d)
          const m = soffit.idx.length
          for (let e = m - 6; e < m; e += 3) { const t = soffit.idx[e + 1] as number; soffit.idx[e + 1] = soffit.idx[e + 2] as number; soffit.idx[e + 2] = t }
        }
        // A rafter at the bay's line, where it is outside the walls.
        let xa: number | null = null
        for (let j = 0; j <= 24; j++) {
          const x = lerp(r.x0, r.x1, j / 24)
          const outside = !L.wall(x, z)
          if (outside && xa === null) { xa = x }
          if ((!outside || j === 24) && xa !== null) {
            const xb = outside ? x : lerp(r.x0, r.x1, (j - 0.5) / 24)
            if (Math.abs(xb - xa) > 0.2) { beam(timber, V3(xa, L.y(xa) - 0.1, z + 0.02), V3(xb, L.y(xb) - 0.1, z + 0.02), 0.07, 0.11, 1, 0.6 + 0.2 * unit(seed + 133, Math.round(z * 10))) }
            xa = null
          }
        }
      }
    }
    soffit.mark(''); timber.mark('')
  }

  // ------------------------------------------------------------ the lean-tos' gutters
  // Half-round galvanised gutters on hooks, grey where the zinc has dulled; a
  // downpipe from each to the ground, a swan-neck back to the wall.
  const zinc = (k: number) => { tin.rgb = [0.42 * k, 0.43 * k, 0.43 * k] }
  const leanGutter = (x: number, out: number, z0: number, z1: number, y: number, pipeZ: number, wallX: number, wallZ: number) => {
    tin.mark('geya'); zinc(1)
    tin.gutter(V3(x + out * 0.13, y - 0.12, z0), V3(x + out * 0.13, y - 0.13, z1), 0.09)
    zinc(0.5)
    for (let z = z0 + 0.4; z < z1 - 0.2; z += 2.0) { beam(tin, V3(x - out * 0.02, y - 0.05, z), V3(x + out * 0.24, y - 0.22, z), 0.025, 0.01) }
    zinc(0.95)
    const f = heightAt(wallX, wallZ)
    tin.tube([V3(x + out * 0.13, y - 0.18, pipeZ), V3(x + out * 0.13, y - 0.5, pipeZ), V3(wallX, y - 1.0, wallZ), V3(wallX, f + 0.25, wallZ), V3(wallX + out * 0.18, f + 0.1, wallZ)], 0.045, 6)
    zinc(0.4)
    for (let yy = f + 0.9; yy < y - 1.2; yy += 1.5) { tin.box(at(wallX - out * 0.07, yy, wallZ), 0.1, 0.035, 0.1, 1, 1, false) }
    tin.mark('')
    stone.box(at(wallX + out * 0.32, f + 0.04, wallZ), 0.45, 0.1, 0.4, 0.8, 0.7, false)
  }
  leanGutter(18.7, 1, -21.66, WING.z1, geyaY(18.7), -21.75, GEYA.x + 0.15, GEYA.annexZ + 0.2)
  leanGutter(21.2, 1, -35.6, -21.66, geyaY(21.2), -35.45, GEYA.annexX + 0.15, WING.z0 + 0.25)
  leanGutter(-1.2, -1, -35.6, -26.9, sagyoY(-1.2), -35.45, SAGYO_GEYA.x - 0.15, WING.z0 + 0.25)

  // ------------------------------------------------------------ the boiler's chimney
  // A galvanised flue from the kerosene boiler outside the bath, up the wall
  // on brackets and through the lean-to's eave under a rain cap: a tin hat
  // that keeps the rain out and lets the smoke away. The boiler is the bath's.
  {
    const { x, z, chimneyTop } = BOILER
    tin.mark('entotsu'); zinc(0.85)
    const r = 0.1
    const base = heightAt(x, z) + 1.55
    tin.tube([V3(GEYA.annexX + 0.05, base - 0.25, z), V3(x - 0.15, base - 0.25, z), V3(x, base, z), V3(x, chimneyTop - 0.15, z)], r, 8)
    zinc(0.7)
    // The collar where it passes the roof, and the brackets to the wall.
    const ry = geyaY(x)
    const collar = new CylinderGeometry(0.16, 0.24, 0.16, 10).translate(0, 0.08, 0)
    tin.add(collar, at(x, ry, z), 1); collar.dispose()
    for (const y of [base + 0.9, base + 2.1]) { beam(tin, V3(GEYA.annexX + 0.02, y, z), V3(x, y, z), 0.04, 0.03) }
    // The hat, on three legs, a hand over the pipe's mouth.
    zinc(0.75)
    const hat = new ConeGeometry(0.32, 0.22, 12, 1, true).translate(0, 0.11, 0)
    const lip = new ConeGeometry(0.32, 0.05, 12, 1, true).rotateX(Math.PI).translate(0, -0.025, 0)
    tin.add(hat, at(x, chimneyTop - 0.02, z), 1); tin.add(lip, at(x, chimneyTop - 0.02, z), 0.6)
    hat.dispose(); lip.dispose()
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3
      beam(tin, V3(x + Math.cos(a) * 0.09, chimneyTop - 0.16, z + Math.sin(a) * 0.09), V3(x + Math.cos(a) * 0.12, chimneyTop, z + Math.sin(a) * 0.12), 0.02, 0.02)
    }
    // Soot at the mouth, and down the pipe a little.
    tin.rgb = [0.08, 0.08, 0.075]
    tin.tube([V3(x, chimneyTop - 0.35, z), V3(x, chimneyTop - 0.12, z)], r + 0.004, 8)
    tin.mark('')
  }
  void SHELF
}
