// Sliding doors. A shoji or a pair of fusuma is one number, how far open,
// which eases toward where it was asked to be. Its layout is plain data
// (`DoorPlan`), read by the plan of the house for walking and by the rooms
// that build the panels; `SlidingDoor` moves the panels.

import { Box3, Vector3, type Object3D } from 'three'

/**
 * The places of the house: the rooms, and the gardens round them (`north` is
 * the approach from the gate and the road). The wing adds its rooms, the
 * glazed veranda (`higashi`), the grower's court (`naka`) and the yard
 * (layout.ts `PLACES`).
 */
export type ZoneId = 'zashiki' | 'south' | 'chanoma' | 'west' | 'genkan' | 'daidokoro' | 'north' |
  'higashi' | 'toritsugi' | 'tsuginoma' | 'butsuma' | 'nando' | 'sagyoba' | 'roka' | 'furo' | 'naka' | 'yard'

export interface DoorPlan {
  id: string
  /**
   * A gate swings on its post: its first panel is the leaf, the second stands still.
   * A `mon` is the roofed gate: two board leaves, each swung in on its own post.
   * A `koshi` is a lattice door, an `itado` a plain board door: both slide, and are heavier than paper.
   * A `garasu` is a glazed door, wavy glass in a light wooden frame, sliding.
   */
  kind: 'shoji' | 'fusuma' | 'gate' | 'mon' | 'koshi' | 'itado' | 'garasu'
  /** The axis the wall, and so the panels, run along. */
  axis: 'x' | 'z'
  /** Where the wall stands on the other axis. */
  line: number
  /** The part of the wall the two sliding panels close, along `axis`. */
  span: readonly [number, number]
  /** Width of each sliding panel. */
  width: number
  /**
   * The two sliding panels: where each one's centre is shut and open. They may
   * part, or one may slide over the other (引き違い); a door of one leaf has a
   * second panel that stays out of its span.
   */
  panels: readonly [{ shut: number, open: number }, { shut: number, open: number }]
  /** Where the panels' track is, across the wall from `line`. */
  track: number
  /** How far open at the start of a visit. */
  start: number
  /** The places on either side, the first on the low side of `line`. */
  zones: readonly [ZoneId, ZoneId]
}

/** The open stretch of wall between the two panels, along the axis, or null while it is shut: the widest part of the span neither covers. */
export function gapOf (d: DoorPlan, open: number): [number, number] | null {
  const cover = d.panels.map(p => {
    const c = p.shut + (p.open - p.shut) * open
    return [c - d.width / 2, c + d.width / 2] as const
  }).sort((a, b) => a[0] - b[0])
  let best: [number, number] | null = null
  let from = d.span[0]
  for (const [a, b] of [...cover, [d.span[1], Infinity] as const]) {
    const to = Math.min(a, d.span[1])
    if (to - from > 0.02 && (!best || to - from > best[1] - best[0])) { best = [from, to] }
    from = Math.max(from, b)
  }
  return best
}

const ease = (t: number) => t * t * (3 - 2 * t)

export class SlidingDoor {
  readonly plan: DoorPlan
  /** The panels that move, each placed with its centre on the wall. */
  readonly panels: [Object3D, Object3D]
  /** Everything belonging to the door, for showing it from either side. */
  readonly group: Object3D
  /** How far open, 0..1, eased. */
  open: number
  goal: number
  private from: number
  private t = 1
  private readonly secs: number

  constructor (plan: DoorPlan, group: Object3D, panels: [Object3D, Object3D]) {
    this.plan = plan
    this.group = group
    this.panels = panels
    this.open = this.goal = this.from = plan.start
    // Fusuma are heavier and are slid a little more slowly.
    this.secs = { shoji: 0.85, fusuma: 1.05, gate: 1.2, mon: 1.6, koshi: 1.15, itado: 1.1, garasu: 0.95 }[plan.kind]
    group.userData.door = plan.id
    this.place()
  }

  /** Slide it the other way. Returns whether it is now opening. */
  toggle (): boolean {
    this.set(this.goal > 0.5 ? 0 : 1)
    return this.goal > 0.5
  }

  set (goal: number, now = false) {
    this.from = this.open; this.goal = goal; this.t = now ? 1 : 0
    if (now) { this.open = goal; this.place() }
  }

  get moving () { return this.t < 1 }

  update (dt: number) {
    if (this.t >= 1) { return }
    // The time taken is in proportion to how far it has to go.
    const dist = Math.max(0.05, Math.abs(this.goal - this.from))
    this.t = Math.min(1, this.t + dt / (this.secs * Math.sqrt(dist)))
    this.open = this.from + (this.goal - this.from) * ease(this.t)
    this.place()
  }

  gap () { return gapOf(this.plan, this.open) }

  /** The opening as a box, for deciding whether what lies beyond can be seen: a glazed door is seen through open or shut. */
  portal (out: Box3, floor: number, top: number): Box3 | null {
    const g = this.plan.kind === 'garasu' ? this.plan.span : this.gap()
    if (!g) { return null }
    const p = this.plan
    if (p.axis === 'x') { out.min.set(g[0], floor, p.line - 0.05); out.max.set(g[1], top, p.line + 0.05) } else { out.min.set(p.line - 0.05, floor, g[0]); out.max.set(p.line + 0.05, top, g[1]) }
    return out
  }

  private place () {
    const p = this.plan
    if (p.kind === 'gate') {
      // Swung back on its post through most of a right angle.
      this.panels[0].rotation.y = this.open * 1.55
      return
    }
    if (p.kind === 'mon') {
      // Both leaves swung in, each on its own post, the far one a little behind the near.
      this.panels[0].rotation.y = this.open * 1.45
      this.panels[1].rotation.y = -this.open * 1.4
      return
    }
    this.panels.forEach((obj, i) => {
      const s = p.panels[i as 0 | 1]
      const c = s.shut + (s.open - s.shut) * this.open
      if (p.axis === 'x') { obj.position.x = c } else { obj.position.z = c }
    })
  }
}

/** A point on a door's wall, for pointing at it. */
export function doorCentre (d: DoorPlan, y: number): Vector3 {
  const c = (d.span[0] + d.span[1]) / 2
  return d.axis === 'x' ? new Vector3(c, y, d.line) : new Vector3(d.line, y, c)
}
