// The grower's court (中庭): the ground between the glazed veranda, the
// workroom and the bamboo bank, in full winter sun. Gravel, a low fence of
// bamboo on posts along its west and south sides, a wicket from the dry
// garden's gravel and a gate to the yard. Empty for now; its benches, the
// nursery, the tap and the moss come with its own step.

import { CylinderGeometry, Group, Mesh, PlaneGeometry } from 'three'
import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import { PLACES, LEVEL, SAGYO_GEYA, type Rect } from './layout'
import { floorsOf, cutWalls, plansOwnedBy, specOf, slidingDoor, stuffOf, type Built } from './wing'
import { woodBox, merge, at, type Part } from './roomParts'
import { makeRng } from './rng'

export const NAKA: Rect = (PLACES.find(p => p.id === 'naka') as { boxes: Rect[] }).boxes[0] as Rect
/** Where the dry garden's east wall meets the court's fence (plan.ts `gz0`). */
const WALL_END = -9.34

/** The fence: along x = -5 from the dry garden's wall to the corner, then along z -27.5 to the workroom's wall. */
const FENCES = [
  { axis: 'z' as const, line: NAKA.x0, from: NAKA.z0, to: WALL_END },
  { axis: 'x' as const, line: NAKA.z0, from: NAKA.x0, to: SAGYO_GEYA.x }
]

export const NAKA_FLOORS: Floor[] = floorsOf('naka', 0)
export const NAKA_WALLS: Wall[] = FENCES.flatMap(f => cutWalls(f.axis, f.line, f.from, f.to))
export const NAKA_DOORS: DoorPlan[] = plansOwnedBy('naka.ts')
export const NAKA_SOLIDS: Solid[] = []

/** The fence's height, about a metre: the court is seen over it from the yard. */
const FH = 2.4

export function buildNaka (kit: HouseKit): Built {
  const g = new Group()
  g.userData.info = 'nakaniwa'
  const S = stuffOf(kit)
  const r = makeRng(kit.seed + 2900)
  const Y = LEVEL.ground
  // The gravel, a hair over the ground it is laid on.
  {
    const w = NAKA.x1 - NAKA.x0; const d = NAKA.z1 - NAKA.z0
    const geo = new PlaneGeometry(w, d, 4, 8)
    const uv = geo.getAttribute('uv'); const p = geo.getAttribute('position')
    for (let i = 0; i < uv.count; i++) { uv.setXY(i, (NAKA.x0 + NAKA.x1) / 2 + p.getX(i), (NAKA.z0 + NAKA.z1) / 2 - p.getY(i)) }
    const m = new Mesh(kit.keep(geo), S.gravel)
    m.rotation.x = -Math.PI / 2
    m.position.set((NAKA.x0 + NAKA.x1) / 2, Y + 0.015, (NAKA.z0 + NAKA.z1) / 2)
    m.receiveShadow = true
    m.userData.info = 'nakaniwa'
    g.add(m)
  }
  // The fence (四つ目垣): posts of chestnut every metre or so, three rails of bamboo, canes upright between, a gap for the gate.
  const posts: Part[] = []; const canes: Part[] = []
  const gateSpan = specOf('nakaYard').span
  for (const f of FENCES) {
    const P = (u: number, k = 0): [number, number] => f.axis === 'x' ? [u, f.line + k] : [f.line + k, u]
    const n = Math.max(1, Math.round((f.to - f.from) / 2.4))
    for (let i = 0; i <= n; i++) {
      const u = f.from + (f.to - f.from) * i / n
      if (u > gateSpan[0] - 0.3 && u < gateSpan[1] + 0.3 && f.axis === 'x') { continue }
      const [x, z] = P(u)
      posts.push({ geo: woodBox(0.11, FH + 0.3, 0.11, { grain: 'y', r: 0.015, off: r() }), m: at(x, Y + (FH + 0.3) / 2 - 0.3, z, r() * 0.2) })
    }
    const runs: Array<[number, number]> = f.axis === 'x' ? [[f.from, gateSpan[0] - 0.08], [gateSpan[1] + 0.08, f.to]] : [[f.from, f.to]]
    for (const [a, b] of runs) {
      if (b - a < 0.1) { continue }
      for (const y of [0.55, 1.35, 2.15]) {
        const geo = new CylinderGeometry(0.022, 0.022, b - a, 7, 1)
        const [x, z] = P((a + b) / 2, 0.07)
        canes.push({ geo, m: f.axis === 'x' ? at(x, Y + y, z, 0, 0, Math.PI / 2) : at(x, Y + y, z, 0, Math.PI / 2) })
      }
      for (let u = a + 0.28; u < b - 0.1; u += 0.62) {
        const [x, z] = P(u + (r() - 0.5) * 0.04, -0.01)
        canes.push({ geo: new CylinderGeometry(0.019, 0.021, FH - 0.1, 7, 1), m: at(x, Y + (FH - 0.1) / 2, z, r() * 3) })
      }
    }
  }
  const pm = new Mesh(kit.keep(merge(posts)), kit.post); pm.castShadow = true; pm.receiveShadow = true; pm.userData.info = 'fence'; g.add(pm)
  const cm = new Mesh(kit.keep(merge(canes)), S.bamboo); cm.castShadow = true; cm.receiveShadow = true; cm.userData.info = 'fence'; g.add(cm)
  const doors = NAKA_DOORS.map(d => slidingDoor(kit, specOf(d.id), r))
  return { group: g, doors }
}
