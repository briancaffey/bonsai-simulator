// The house as places (zones): the bonsai room, the south veranda with the
// dry garden, the living room, the west veranda with the west garden. Each
// frame the place the eye is in is drawn, and whatever can be seen from it
// through an open door or open air, place by place: an opening's outline on
// the screen is clipped to the outline it was seen through, and where
// nothing is left nothing more is drawn. A closed screen shows its paper,
// lit from behind, and nothing beyond it.
//
// The living room, the west veranda and the west garden with its pond, the
// entrance, the kitchen and the approach from the gate are built a little
// after the page opens, a place at a time between frames (`steps`), or at
// once if they are needed sooner. The east wing, its veranda and lean-tos,
// the court and the yard are built after that (`wingStepper`), or at once
// when the eye goes in (`buildWing`).

import { Box3, Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3, Vector4, type Camera, type Object3D, type Raycaster } from 'three'
import type { Season } from './species'
import { FLOOR, BEAM, type Room } from './room'
import { buildChanomaSteps, type Chanoma } from './chanoma'
import { buildEngawaSteps, type Engawa } from './engawa'
import { LINKS, DOORS, OUTDOOR, zoneAt, walled, type ZoneId } from './plan'
import { SlidingDoor } from './doors'
import { buildBench, type Bench } from './bench'
import { buildWestGardenSteps, GATE, type WestGarden } from './pond'
import { buildGenkanSteps, type Genkan } from './genkan'
import { buildDaidokoroSteps, type Daidokoro } from './daidokoro'
import { buildKadoSteps, type Kado } from './kado'
import { DOMA } from './hearth'
import { CLOCK } from './chanomaWarmth'
import type { Built } from './wing'
import { buildEngawaEastSteps } from './engawaEast'
import { buildToritsugiSteps } from './toritsugi'
import { buildTsuginomaSteps } from './tsuginoma'
import { buildButsumaSteps } from './butsuma'
import { buildNandoSteps } from './nando'
import { buildSagyobaSteps } from './sagyoba'
import { buildRokaSteps } from './roka'
import { buildFuroSteps } from './furo'
import { buildNakaSteps } from './naka'
import { buildYardSteps } from './yard'
import type { HouseKit } from './room'
import type { Steps } from './steps'

const CLOCK_AT = new Vector3(CLOCK.x, CLOCK.y, CLOCK.z)
/** The places under the roof; the small things under the eaves, and the tools left out on the benches, that no eye in the air can see. */
const ROOFED = new Set<ZoneId>(['zashiki', 'chanoma', 'genkan', 'daidokoro', 'higashi', 'toritsugi', 'tsuginoma', 'butsuma', 'nando', 'sagyoba', 'roka', 'furo'])
/** The places of the second pass, and who builds each. */
const WING: Array<[ZoneId, (kit: HouseKit) => Steps<Built>]> = [
  ['higashi', buildEngawaEastSteps], ['toritsugi', buildToritsugiSteps], ['tsuginoma', buildTsuginomaSteps], ['butsuma', buildButsumaSteps], ['nando', buildNandoSteps],
  ['sagyoba', buildSagyobaSteps], ['roka', buildRokaSteps], ['furo', buildFuroSteps], ['naka', buildNakaSteps], ['yard', buildYardSteps]
]
/** A place's steps as the house's: a pause between its parts is an empty step (nothing yet to compile). */
function * parts<T> (g: Steps<T>): Generator<Object3D[], T> {
  for (;;) {
    const r = g.next()
    if (r.done) { return r.value }
    yield []
  }
}
const WING_IDS = new Set(WING.map(([id]) => id))
const UNSEEN = new Set(['furin', 'geta', 'hyosatsu', 'tebukuro', 'hoki',
  // Under the eaves and the porch of the larger house, and too small to be made out from the air.
  'enchozu', 'katteguchi', 'koshido', 'nandoMado', 'rokaMado', 'kumorigarasu', 'tetsugoshi', 'zori', 'kutsunugi', 'esa', 'kibako'])
/** The doors in the house's outer walls, drawn from outside when shut: the lattice door and the back door; the court's gates. */
const OUTER = new Set(['genkan', 'katte', 'shiori2', 'nakaYard'])
/** The layer the sun's shadow camera sees and the eye does not (room.ts): the stand-ins. */
const SHADOW_ONLY = 1

type Rect = [number, number, number, number]
const FULL: Rect = [-1, -1, 1, 1]
/**
 * A window in the outer wall shows the room behind it only to an eye near
 * enough and square enough to it to look in (in units; and the eye must be off
 * the wall by at least half its distance). Farther off, or along the wall, the
 * room behind reads as a dark slot between the bars, and its dark back stands in.
 */
const SEE_IN = 9.5
const SEE_IN_SLANT = 0.5
/** Through a shut glass door, a little farther than through a window: the whole door is clear glass. */
const SEE_GLASS = 14

export class House {
  private room: Room
  private groups: Record<ZoneId, Group | null>
  private chanoma: Chanoma | null = null
  private engawa: Engawa | null = null
  private genkan: Genkan | null = null
  private daidokoro: Daidokoro | null = null
  private kado: Kado | null = null
  /**
   * Dark backs for the openings in the house's outer wall (the lattice door,
   * the kitchen window, the back door), drawn from outside when the room
   * behind is not, so nothing is seen through the house.
   */
  private plugs: Array<{ mesh: Mesh, zone: ZoneId }> = []
  /** The kitchen window's frame and screen: seen from the kitchen and from outside alike. */
  private sill: Object3D | null = null
  /** The west garden: the pond, its koi, the benches and the potting bench. */
  garden: WestGarden | null = null
  private season: Season = 'spring'
  private sunDir = new Vector3(0, 1, 0)
  /** The bench for trees in the dry garden: small, so it is built with the garden. */
  private bench: Bench
  private sun = 1
  /** The doors that exist so far. */
  doors: SlidingDoor[]
  /** Where the eye is. */
  here: ZoneId = 'zashiki'
  /** What was drawn last frame, for checks. */
  shown: ZoneId[] = []
  private m = new Matrix4()
  private box = new Box3()
  /** From the air: the shadow camera's layers before, and what was hidden. */
  private aloft: { mask: number, hid: Object3D[], built: string } | null = null

  constructor (room: Room) {
    this.room = room
    this.groups = {
      zashiki: room.zones.zashiki, south: room.zones.south, chanoma: null, west: null, genkan: null, daidokoro: null, north: null,
      higashi: null, toritsugi: null, tsuginoma: null, butsuma: null, nando: null, sagyoba: null, roka: null, furo: null, naka: null, yard: null
    }
    this.doors = [...room.doors]
    this.bench = buildBench(room.kit)
    room.zones.south.add(this.bench.group)
  }

  /** Whether the first pass (the living room, the west veranda and garden, the north end) is built and in the house. */
  get built () { return this.first }
  private first = false
  /** Whether the second pass (the wing and the court) is built. */
  get wingBuilt () { return this.wing }
  private wing = false
  private firstSteps: Generator<Object3D[]> | null = null
  private wingSteps: Generator<Object3D[]> | null = null

  /**
   * The house beyond the bonsai room, a place at a time: each step builds one
   * place and yields what it made, not yet in the house, so its shaders can be
   * compiled before it is ever drawn; the next step puts it in. Shared with
   * `build`, which finishes at once whatever is left (the eye got there
   * first, or a film or a check wants it).
   */
  steps (): Generator<Object3D[]> {
    this.firstSteps ??= this.buildFirst()
    return this.firstSteps
  }

  /** The second pass a place at a time, as `steps`; it finishes the first pass first. */
  wingStepper (): Generator<Object3D[]> {
    this.wingSteps ??= this.buildWingPlaces()
    return this.wingSteps
  }

  /** Build the living room and the west veranda, the north end, if they are not built yet: all of it, now. */
  build () {
    const g = this.steps()
    while (!this.first) { if (g.next().done) { break } }
  }

  /** Build the east wing, its veranda and lean-tos, the court and the yard, now; what it made, to be compiled. */
  buildWing (): Object3D[] {
    this.build()
    const made: Object3D[] = []
    const g = this.wingStepper()
    while (!this.wing) {
      const r = g.next()
      if (r.done) { break }
      made.push(...r.value)
    }
    return made
  }

  private * buildWingPlaces (): Generator<Object3D[]> {
    // The first pass stands before the second: it is what the second is seen through.
    while (!this.first) { const r = this.steps().next(); if (r.done) { break } yield r.value }
    const kit = this.room.kit
    const root = this.room.group
    for (const [id, make] of WING) {
      if (this.groups[id]) { continue }
      const b = yield * parts(make(kit))
      yield [b.group, ...b.doors.map(d => d.group)]
      // Hidden until the next frame's culling says otherwise.
      b.group.visible = false
      this.groups[id] = b.group
      root.add(b.group)
      for (const d of b.doors) { d.group.visible = false; root.add(d.group); this.doors.push(d) }
    }
    this.wing = true
  }

  private * buildFirst (): Generator<Object3D[]> {
    const kit = this.room.kit
    const root = this.room.group
    const c = yield * parts(buildChanomaSteps(kit))
    c.setSun(this.sun); c.setSeason(this.season)
    yield [c.group, ...c.doors.map(d => d.group)]
    this.chanoma = c
    this.groups.chanoma = c.group
    root.add(c.group)
    for (const d of c.doors) { root.add(d.group); this.doors.push(d) }
    const e = yield * parts(buildEngawaSteps(kit))
    e.setSun(this.sun)
    yield [e.group]
    const w = yield * parts(buildWestGardenSteps(kit))
    w.setSun(this.sun); w.setSeason(this.season)
    // The wicket gate is a door between the dry garden and the west garden.
    const gate = new SlidingDoor(GATE, w.gate.group, w.gate.panels)
    yield [w.group, gate.group]
    this.engawa = e
    this.garden = w
    const west = new Group()
    west.add(e.group, this.room.westWall, w.group)
    this.groups.west = west
    root.add(west)
    root.add(gate.group)
    this.doors.push(gate)
    // The north end of the house: the entrance, the kitchen, the approach.
    const gk = yield * parts(buildGenkanSteps(kit))
    gk.setSun(this.sun); gk.setSeason(this.season)
    yield [gk.group, ...gk.doors.map(d => d.group)]
    const dk = yield * parts(buildDaidokoroSteps(kit))
    dk.setSun(this.sun); dk.setSeason(this.season)
    yield [dk.group, ...dk.doors.map(d => d.group)]
    const kd = yield * parts(buildKadoSteps(kit))
    kd.setSun(this.sun); kd.setSeason(this.season)
    // Dark at every hour: seen from outside, by day or under its lamp at night, the room behind reads dark at these openings.
    const plugMat = kit.keep(new MeshBasicMaterial({ color: '#16120f' }))
    const plugs: Array<{ mesh: Mesh, zone: ZoneId }> = []
    for (const [w, h, x, y, z, ry, zone] of [
      [3.9, 3.3 - DOMA + 0.1, 17.46, (DOMA + 3.4) / 2, -2.5, Math.PI / 2, 'genkan'],
      [1.5, 1.4, 17.46, 1.9, 3.3, Math.PI / 2, 'daidokoro'],
      [1.7, 2.9 - DOMA + 0.1, 15.55, (DOMA + 3.0) / 2, 4.96, 0, 'daidokoro']
    ] as const) {
      const m = new Mesh(kit.keep(new PlaneGeometry(w, h)), plugMat)
      m.position.set(x, y, z); m.rotation.y = ry
      m.visible = false
      m.raycast = () => {}
      plugs.push({ mesh: m, zone })
    }
    yield [kd.group, ...kd.doors.map(d => d.group), ...plugs.map(p => p.mesh)]
    this.genkan = gk; this.daidokoro = dk; this.kado = kd
    this.groups.genkan = gk.group
    this.groups.daidokoro = dk.group
    this.groups.north = kd.group
    root.add(gk.group, dk.group, kd.group)
    for (const d of [...gk.doors, ...dk.doors, ...kd.doors]) { root.add(d.group); this.doors.push(d) }
    for (const p of plugs) { root.add(p.mesh); this.plugs.push(p) }
    // The kitchen window's frame stays when the kitchen behind it is not drawn.
    const sill = dk.group.children.find(o => o.userData.info === 'mado')
    if (sill) { root.attach(sill); this.sill = sill }
    // The sun and the season as they are now: either may have moved while the places were being built.
    this.first = true
    this.setSun(this.sun); this.setSeason(this.season)
  }

  door (id: string) { return this.doors.find(d => d.plan.id === id) }

  /** How well the stove and the clock can be heard from `p`: 0 out of hearing, 1 beside them. */
  hearing (p: Vector3): { fire: number, clock: number } {
    const near = (zone: ZoneId, at: Vector3 | null, reach: number) => at && this.shown.includes(zone) ? Math.max(0, 1 - p.distanceTo(at) / reach) ** 2 : 0
    return { fire: near('daidokoro', this.daidokoro?.fire ?? null, 9), clock: near('chanoma', this.chanoma ? CLOCK_AT : null, 8) }
  }

  /** How far open a door is; one not yet built is as its plan starts it. */
  open = (id: string) => this.door(id)?.open ?? DOORS.find(d => d.id === id)?.start ?? 0

  setSun (v: number) {
    this.sun = v
    this.chanoma?.setSun(v); this.engawa?.setSun(v); this.bench.setSun(v); this.garden?.setSun(v)
    this.genkan?.setSun(v); this.daidokoro?.setSun(v); this.kado?.setSun(v)
  }

  setSeason (season: Season) {
    this.season = season
    this.garden?.setSeason(season)
    this.genkan?.setSeason(season); this.daidokoro?.setSeason(season); this.kado?.setSeason(season); this.chanoma?.setSeason(season)
  }

  /** Show what can be seen from the camera, move the doors, and stir what moves. */
  update (camera: Camera, time: number, dt: number) {
    for (const d of this.doors) { d.update(dt) }
    const p = camera.position
    this.here = zoneAt(p.x, p.z, this.here)
    if (!this.first && this.here !== 'zashiki' && this.here !== 'south') { this.build() }
    if (!this.wing && WING_IDS.has(this.here)) { this.buildWing() }
    const seen = this.visible(camera)
    for (const [id, grp] of Object.entries(this.groups) as Array<[ZoneId, Group | null]>) {
      if (grp) { grp.visible = seen.has(id) }
    }
    // A door shows from either side; the gate, out in the west garden's corner, only with the west garden.
    // From outside the north end, its outer doors are drawn even when neither side is: shut, each is part of the wall that shades the ground beyond.
    const outside = OUTDOOR.has(this.here) && this.here !== 'south'
    for (const d of this.doors) {
      const [a, b] = d.plan.zones
      d.group.visible = d.plan.id === 'shiorido' ? seen.has('west') : seen.has(a) || seen.has(b) || (outside && OUTER.has(d.plan.id))
    }
    this.shown = [...seen]
    for (const [id] of WING) { const live = this.groups[id]?.userData.live as ((season: Season, sun: number, time: number) => void) | undefined; if (live && seen.has(id)) { live(this.season, this.sun, time) } }
    if (this.chanoma && seen.has('chanoma')) { this.chanoma.update(time, dt) }
    if (this.daidokoro && seen.has('daidokoro')) { this.daidokoro.update(time, dt) }
    // Seen from outside, an opening whose room is not drawn shows dark.
    for (const p of this.plugs) { p.mesh.visible = outside && !seen.has(p.zone) }
    if (this.sill) { this.sill.visible = seen.has('daidokoro') || seen.has('north') }
    // The pond moves only while it is seen; the fish live on meanwhile, cheaply.
    if (this.garden) {
      const sun = this.room.sun
      this.sunDir.copy(sun.position).sub(sun.target.position).normalize()
      this.garden.update(time, dt, this.sunDir, p, seen.has('west'))
    }
  }

  /** From above: the verandas and gardens, the doors seen from outside; the rooms under the roof are not drawn. */
  showOutside (also = false) {
    // With `also`, the gardens are added to what is seen already: a camera filming over a wall or a roof.
    for (const [id, grp] of Object.entries(this.groups) as Array<[ZoneId, Group | null]>) { if (grp) { grp.visible = (also && grp.visible) || OUTDOOR.has(id) } }
    // Doors between two rooms under the roof are not seen from the air.
    for (const d of this.doors) { d.group.visible = also || !d.plan.zones.every(z => ROOFED.has(z)) }
    const out = [...OUTDOOR].filter(id => this.groups[id])
    const shown = also ? [...new Set<ZoneId>([...this.shown, ...out])] : out
    for (const p of this.plugs) { p.mesh.visible = !also || !shown.includes(p.zone) }
    if (this.sill) { this.sill.visible = true }
    this.shown = shown
  }

  /**
   * From the air: only the stand-ins cast into the sun's map (the roof's, the
   * walls', the garden trees', the poles'), and what hangs under the eaves is
   * not drawn. Put back exactly as it was on coming down.
   */
  setAerial (on: boolean) {
    // The rest of the house may be built while the eye is up.
    if (on === !!this.aloft && (!on || this.aloft?.built === `${this.built}${this.wing}`)) { return }
    const layers = this.room.sun.shadow.camera.layers
    if (on) {
      const a = this.aloft ?? { mask: layers.mask, hid: [] as Object3D[], built: '' }
      a.built = `${this.built}${this.wing}`
      const hid: Object3D[] = []
      this.room.group.traverse((o) => { if (o.visible && UNSEEN.has(o.userData.info)) { hid.push(o) } })
      for (const o of hid) { o.visible = false; a.hid.push(o) }
      this.aloft = a
      layers.set(SHADOW_ONLY)
    } else if (this.aloft) {
      layers.mask = this.aloft.mask
      for (const o of this.aloft.hid) { o.visible = true }
      this.aloft = null
    }
  }

  /** Draw as from the table: the room and the south garden only, for photographing the room's light. */
  asAtTable (fn: () => void) {
    const was = new Map<Object3D, boolean>()
    const set = (o: Object3D | null, v: boolean) => { if (o) { was.set(o, o.visible); o.visible = v } }
    for (const [id, grp] of Object.entries(this.groups) as Array<[ZoneId, Group | null]>) { set(grp, id === 'zashiki' || id === 'south') }
    for (const d of this.doors) { set(d.group, d.plan.zones.includes('zashiki')) }
    for (const p of this.plugs) { set(p.mesh, false) }
    set(this.sill, false)
    fn()
    for (const [o, v] of was) { o.visible = v }
  }

  /** The door under a ray, if it is near enough and nothing stands between. */
  pick (ray: Raycaster, from: Vector3, reach = 5): SlidingDoor | null {
    const groups = this.doors.map(d => d.group).filter(gp => gp.visible)
    for (const hit of ray.intersectObjects(groups, true)) {
      if (hit.distance > reach) { break }
      let shown = true; let id: string | null = null
      for (let o: Object3D | null = hit.object; o; o = o.parent) {
        if (!o.visible) { shown = false; break }
        if (!id && typeof o.userData.door === 'string') { id = o.userData.door }
      }
      if (!shown || !id) { continue }
      // Not through a wall: the door's own wall is not counted.
      const d = this.door(id) as SlidingDoor
      const c = d.plan
      const near = c.axis === 'x' ? new Vector3(hit.point.x, 0, c.line - Math.sign(c.line - from.z) * 0.05) : new Vector3(c.line - Math.sign(c.line - from.x) * 0.05, 0, hit.point.z)
      if (walled(from.x, from.z, near.x, near.z)) { continue }
      return d
    }
    return null
  }

  /** The door the walker is facing and near enough to slide, if any. */
  facing (x: number, z: number, yaw: number, reach = 2.6): SlidingDoor | null {
    const fx = -Math.sin(yaw); const fz = -Math.cos(yaw)
    let best: SlidingDoor | null = null; let bestD = reach
    for (const d of this.doors) {
      const c = d.plan
      // The nearest point of the door's stretch of wall.
      const along = Math.max(c.span[0], Math.min(c.span[1], c.axis === 'x' ? x : z))
      const px = c.axis === 'x' ? along : c.line; const pz = c.axis === 'x' ? c.line : along
      const dx = px - x; const dz = pz - z; const dist = Math.hypot(dx, dz)
      if (dist > bestD) { continue }
      if (dist > 0.4 && (dx * fx + dz * fz) / dist < 0.45) { continue }
      if (walled(x, z, px - Math.sign(dx) * 0.05, pz - Math.sign(dz) * 0.05)) { continue }
      best = d; bestD = dist
    }
    return best
  }

  private visible (camera: Camera): Set<ZoneId> {
    camera.updateMatrixWorld()
    this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const seen = new Map<ZoneId, Rect>([[this.here, FULL]])
    const queue: Array<{ id: ZoneId, rect: Rect, depth: number }> = [{ id: this.here, rect: FULL, depth: 0 }]
    while (queue.length) {
      const { id, rect, depth } = queue.shift() as { id: ZoneId, rect: Rect, depth: number }
      if (depth >= 3) { continue }
      for (const l of LINKS) {
        if (l.a !== id && l.b !== id) { continue }
        const next = l.a === id ? l.b : l.a
        if (!this.groups[next]) { continue }
        let box: Box3 | null
        if (l.door) {
          const d = this.door(l.door)
          box = d ? d.portal(this.box, FLOOR - 0.05, BEAM + 0.05) : null
          // A shut glazed door is seen through as a window is: from near enough, and not too much aslant.
          if (box && d && d.plan.kind === 'garasu' && d.open < 0.05 && !this.looksIn(box, camera.position, SEE_GLASS)) { continue }
        } else {
          const b = l.box as readonly number[]
          box = this.box.set(new Vector3(b[0], b[2], b[4]), new Vector3(b[1], b[3], b[5]))
          if (ROOFED.has(next) && !ROOFED.has(id) && !l.glazed && !this.looksIn(box, camera.position)) { continue }
        }
        if (!box) { continue }
        const r = this.project(box)
        if (!r) { continue }
        const cut: Rect = [Math.max(r[0], rect[0]), Math.max(r[1], rect[1]), Math.min(r[2], rect[2]), Math.min(r[3], rect[3])]
        if (cut[0] >= cut[2] || cut[1] >= cut[3]) { continue }
        const had = seen.get(next)
        if (had) {
          // Seen another way too: widen what it is seen through, but do not go round again.
          seen.set(next, [Math.min(had[0], cut[0]), Math.min(had[1], cut[1]), Math.max(had[2], cut[2]), Math.max(had[3], cut[3])])
          continue
        }
        seen.set(next, cut)
        queue.push({ id: next, rect: cut, depth: depth + 1 })
      }
    }
    return new Set(seen.keys())
  }

  /** Whether the eye is near enough a window (a thin box in a wall) and square enough to it to see into the room behind. */
  private looksIn (b: Box3, eye: Vector3, far = SEE_IN): boolean {
    const c = b.getCenter(this.mid)
    const thin = b.max.x - b.min.x < b.max.z - b.min.z ? 'x' : 'z'
    const dx = eye.x - c.x; const dz = eye.z - c.z
    const d = Math.hypot(dx, dz)
    return d < far && Math.abs(thin === 'x' ? dx : dz) > SEE_IN_SLANT * d
  }

  private mid = new Vector3()

  /**
   * A box's outline on the screen, clipped to it, or null if none of it is
   * in front. The part of the box behind the eye is cut off where the box's
   * edges cross the plane just in front of it, so an opening beside the
   * walker counts only as far as it reaches into view.
   */
  private project (b: Box3): Rect | null {
    const NEAR = 0.05
    const c = this.corners
    for (let i = 0; i < 8; i++) {
      (c[i] as Vector4).set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z, 1).applyMatrix4(this.m)
    }
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity
    const take = (x: number, y: number, w: number) => {
      x /= w; y /= w
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
    }
    for (let i = 0; i < 8; i++) {
      const p = c[i] as Vector4
      if (p.w > NEAR) { take(p.x, p.y, p.w) }
      // Each edge from this corner (to the corner one bit up) that crosses the near plane.
      for (const bit of [1, 2, 4]) {
        if (i & bit) { continue }
        const q = c[i | bit] as Vector4
        if ((p.w > NEAR) === (q.w > NEAR)) { continue }
        const t = (NEAR - p.w) / (q.w - p.w)
        take(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t, NEAR)
      }
    }
    if (x0 === Infinity) { return null }
    if (x1 < -1 || x0 > 1 || y1 < -1 || y0 > 1) { return null }
    return [Math.max(-1, x0), Math.max(-1, y0), Math.min(1, x1), Math.min(1, y1)]
  }

  private corners = Array.from({ length: 8 }, () => new Vector4())
}
