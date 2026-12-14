// Driving the Crown and the kei truck along the lane and round the yard.
//
// What it is meant to feel like: a slow country road, not a racing game. The
// Crown is a big soft saloon of 1985 with an automatic gearbox: it gathers
// speed smoothly, wafts, lifts its nose a little as it pulls away and dips it
// when the brakes go on, and leans into a bend. The Suzuki Carry is light and
// busy, slower, and bounces on its leaf springs over every rough patch. On
// this lane neither goes much past 40 and 30 km/h.
//
// The model. A kinematic bicycle about the middle of the wheelbase with each
// vehicle's real wheelbase and a real lock (turning circles of about 5.2 m
// and 3.6 m radius at the outer front wheel), steering that is slower and
// shorter at speed and centres itself as the car rolls; the engine's pull
// falling away toward the top speed, engine braking and rolling resistance,
// gravity along the slope, brakes, a handbrake, and reverse once stopped.
// The body sits on its four wheels, each on the ground under it, so the car
// lies truly on slopes and cambers; on top of that the body pitches and rolls
// on springs by the acceleration it feels. Collisions are soft: a step that
// would put any part of the car off the open ground (the wall, the rail, a
// bank, the wood, the plot), against a pole, the nursery or the other vehicle
// is shortened or turned to slide along, and the speed goes with it; it is
// never taken through, and a step that would not make things worse is always
// allowed, so a held reverse always backs out. Toward the land's ends the
// speed allowed falls smoothly to nothing.
//
// The eye sits at the driver's eye on the right (Japan drives on the left),
// moves with the body and turns with the head; a close chase view behind is
// the other. One spot light rides on the car being driven, for its
// headlamps, and casts no shadow.
//
// Scale: the scene's units (2.5 to the metre) for places; metres and metres a
// second for the vehicle's own dimensions and speed.

import { Vector3, Quaternion, Euler, Matrix4, SpotLight, Object3D, type Scene, type Camera } from 'three'
import { M, type Vehicle } from './vehicleParts'
import { PARKED, type Vehicles } from './vehicles'
import { outdoorAt, overhang, groundY, NURSERY, ROAD_OPEN } from './plan'
import { nearest, along, ROAD, LAND, YARD } from './landform'
import { roadPosts } from './road'
import { CARPORT_POSTS } from './yardPlan'
import { CAR_BOXES, CAR_SIZES } from './precip'
import { CAR_LAMP } from './carLamp'
import { inFootprint, COURT, PLOT_WALL } from './layout'

/** The dipped beam's strength (carLamp.ts: the hot spot's, a metre off), and the tail lamps'. */
const BEAM = 2400
const TAIL = 0.5
import type { BonsaiAudio } from './audio'

export type CarId = 'crown' | 'kei'
export type DriveView = 'cabin' | 'chase'
export type Pose = [number, number, number]
export interface DriveSave { crown: Pose, kei: Pose, last: CarId }

/** How each one goes. Speeds in m/s, accelerations in m/s², angles in radians, springs in hertz. */
interface Feel {
  top: number
  reverse: number
  accel: number
  /** How quickly the foot goes down and comes up, a second. */
  pedal: number
  brake: number
  /** Engine braking and rolling, at rest and growing with speed. */
  drag: number
  /** The bicycle angle at full lock. */
  lock: number
  /** The body's pitch and roll for each m/s² felt, its spring and damping, how much it bounces on rough ground. */
  pitch: number
  roll: number
  hz: number
  damp: number
  bounce: number
  /** How high (m) the bumpers stand: ground rising less than this may pass under the ends. */
  clear: number
}

/** The bicycle angle that turns the outer front wheel on a circle of radius `r`. */
const lockFor = (wheelbase: number, track: number, r: number) => Math.atan(wheelbase / (Math.sqrt(r * r - wheelbase * wheelbase) - track / 2))

const FEEL: Record<CarId, Feel> = {
  // The Crown: 2.72 m wheelbase, 5.2 m turning radius, a smooth soft pull, soft springs.
  crown: { top: 11.2, reverse: 2.4, accel: 1.8, pedal: 1.6, brake: 5.0, drag: 0.3, lock: lockFor(2.72, 1.43, 5.2), pitch: 0.012, roll: 0.018, hz: 0.95, damp: 0.42, bounce: 0.0025, clear: 0.4 },
  // The Carry: 1.84 m wheelbase, 3.6 m, light and quick to the pedal but slower, stiff leaf springs that bounce.
  kei: { top: 8.4, reverse: 2.2, accel: 1.35, pedal: 3.2, brake: 4.6, drag: 0.45, lock: lockFor(1.84, 1.17, 3.6), pitch: 0.007, roll: 0.012, hz: 1.75, damp: 0.28, bounce: 0.009, clear: 0.42 }
}

/** Slower than this (m/s), one may get out. */
const WALKING = 1.5
/** The time it takes to get in or out, seconds. */
const BOARD = 1.7

const UP = new Vector3(0, 1, 0)
const tmpV = new Vector3(); const tmpQ = new Quaternion(); const tmpE = new Euler(0, 0, 0, 'YXZ')
const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k) }

/** A vehicle's state on the ground. */
interface Car {
  id: CarId
  v: Vehicle
  feel: Feel
  /** The root (mid-wheelbase, on the ground), scene units; heading, radians (0 faces +x, north). */
  x: number
  z: number
  yaw: number
  /** Speed along its heading, m/s; the front wheels' angle; the pedals as they are now. */
  speed: number
  steer: number
  throttle: number
  braking: number
  /** The body on its springs: pitch, roll and heave, and their rates. */
  bp: number
  bpv: number
  br: number
  brv: number
  bh: number
  bhv: number
  /** Where the body's rough-ground kicks have got to. */
  rough: number
  /** Points round the body's outline and the wheels, metres in its own frame. */
  outline: Array<[number, number]>
  wheels: Array<[number, number]>
  half: [number, number]
}

export interface DriveHost {
  scene: Scene
  camera: Camera
  audio: BonsaiAudio
  vehicles: Vehicles
  /** Whether someone could stand at a point on foot. */
  canStand (x: number, z: number): boolean
}

/** What getting in or out is doing: from where to where, how far through, and on which side. */
interface Boarding { out: boolean, t: number, side: 1 | -1, from: Vector3, fromQ: Quaternion, to: Vector3, door: string, thunk: boolean, opened: boolean }

/**
 * Where the road is closed to driving, by distance along it: where it is
 * closed to walking (plan.ts), or sooner where it runs out across the land's
 * edge at a slant. Short of each end there is a passing place to turn round
 * in (landform.ts BAYS).
 */
let ends: [number, number] | null = null
function driveEnds (): [number, number] {
  if (ends) { return ends }
  const inside = (s: number) => {
    const p = along(ROAD, s)
    for (const k of [-5.5, 5.5]) {
      const x = p.x - p.dz * k; const z = p.z + p.dx * k
      if (x < LAND.x0 + 3.2 || x > LAND.x1 - 3.2 || z < LAND.z0 + 3.2 || z > LAND.z1 - 3.2) { return false }
    }
    return true
  }
  let a = ROAD_OPEN[0]; while (a < ROAD_OPEN[1] && !inside(a)) { a += 0.5 }
  let b = ROAD_OPEN[1]; while (b > a && !inside(b)) { b -= 0.5 }
  ends = [a, b]
  return ends
}

export class Drive {
  /** The vehicle being driven (or got into, or out of), or null on foot. */
  car: CarId | null = null
  view: DriveView = 'cabin'
  last: CarId = 'crown'
  /** Headlamps: on by themselves at dusk and in rain until H says otherwise. */
  private lampsSet: boolean | null = null
  private dusk = false
  private indicator: 'left' | 'right' | null = null
  private turned = false
  private blink = 0
  private handbrake = false
  private reverseHold = 0
  private board: Boarding | null = null
  private cars: Record<CarId, Car>
  private posts = [...roadPosts(), ...CARPORT_POSTS]
  private host: DriveHost
  private lamp: SpotLight
  private lampAim = new Object3D()
  private eyeQ = new Quaternion()
  private chase = new Vector3()
  private chaseSet = false
  private bumped = 0
  /** When the walker last finished getting out, so a held E does not climb straight back in. */
  private outAt = -10
  private clock = 0

  constructor (host: DriveHost) {
    this.host = host
    const make = (id: CarId, v: Vehicle): Car => {
      const [hl, hw] = v.spec.footprint
      // Inside the footprint by a little: it is a generous box for the contact shade.
      const L = hl - 0.12; const W = hw - 0.12
      const outline: Array<[number, number]> = []
      const n = Math.ceil(2 * L / 0.4); const m = Math.ceil(2 * W / 0.4)
      for (let i = 0; i <= n; i++) { const x = -L + 2 * L * i / n; outline.push([x, -W], [x, W]) }
      for (let j = 1; j < m; j++) { const z = -W + 2 * W * j / m; outline.push([-L, z], [L, z]) }
      // The tyres' outer edges, front and back: where the vehicle actually stands.
      const wl = v.wheelbase / 2 + 0.3; const wt = v.track / 2 + 0.1
      const wheels: Array<[number, number]> = [[wl, -wt], [wl, wt], [-wl, -wt], [-wl, wt]]
      const p = PARKED[id]
      return { id, v, feel: FEEL[id], x: p.x, z: p.z, yaw: p.yaw, speed: 0, steer: 0, throttle: 0, braking: 0, bp: 0, bpv: 0, br: 0, brv: 0, bh: 0, bhv: 0, rough: 0, outline, wheels, half: [L, W] }
    }
    this.cars = { crown: make('crown', host.vehicles.crown), kei: make('kei', host.vehicles.kei) }
    // The kei was left with its wheels turned.
    this.cars.kei.steer = -0.18
    // One spot light for the headlamps, kept in the scene from the start so no material is rebuilt when it comes on; dark until then.
    this.lamp = new SpotLight('#fff1d6', 0, 120, 0.5, 0.55, 1.2)
    this.lamp.castShadow = false
    this.lamp.target = this.lampAim
    this.lamp.visible = true
    host.scene.add(this.lamp, this.lampAim)
    for (const id of ['crown', 'kei'] as const) { this.settle(this.cars[id], 0) }
  }

  // ------------------------------------------------------------ where they are

  /** Where each vehicle is, and which was driven last, for saving. */
  poses (): DriveSave {
    const p = (c: Car): Pose => [Math.round(c.x * 1000) / 1000, Math.round(c.z * 1000) / 1000, Math.round(c.yaw * 10000) / 10000]
    return { crown: p(this.cars.crown), kei: p(this.cars.kei), last: this.last }
  }

  /** Put the vehicles where they were saved; one left somewhere impossible goes back to its place in the yard. */
  place (s: DriveSave | null | undefined) {
    if (!s) { return }
    if (s.last === 'crown' || s.last === 'kei') { this.last = s.last }
    for (const id of ['crown', 'kei'] as const) {
      const p = s[id]
      if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)) { continue }
      const c = this.cars[id]
      c.x = p[0]; c.z = p[1]; c.yaw = p[2]
    }
    for (const id of ['crown', 'kei'] as const) {
      const c = this.cars[id]
      if (this.blocked(c, c.x, c.z, c.yaw) > 0 && !this.home(c)) { const h = PARKED[id]; c.x = h.x; c.z = h.z; c.yaw = h.yaw }
      this.settle(c, 0)
    }
  }

  private home (c: Car) { const h = PARKED[c.id]; return Math.hypot(c.x - h.x, c.z - h.z) < 0.3 && Math.abs(c.yaw - h.yaw) < 0.05 }

  /** Speed of the one driven, m/s (0 on foot). */
  get speed () { return this.car ? this.cars[this.car].speed : 0 }
  /** For checks: the driven vehicle's front wheels' angle and how blocked it stands (0 free). */
  get trace () { const c = this.car ? this.cars[this.car] : null; return c ? { steer: c.steer, pen: this.blocked(c, c.x, c.z, c.yaw), throttle: c.throttle, stepMs: this.stepMs } : null }
  /** Getting in or out, as against sitting at the wheel. */
  get boarding () { return !!this.board }

  // ------------------------------------------------------------ getting in and out

  /** The point beside a door, on the ground, a step out from the body: `out` metres from its side. */
  private beside (c: Car, side: 1 | -1, out: number, up = 0) {
    const s = c.v.seat
    return this.local(c, s.x + 0.1, up, side * (c.half[1] + out), new Vector3())
  }

  /** A point in a car's own metres (x forward, y up from the ground, z right) in the scene, on its level ground. */
  private local (c: Car, lx: number, ly: number, lz: number, out: Vector3) {
    const cs = Math.cos(c.yaw); const sn = Math.sin(c.yaw)
    const x = c.x + (lx * cs + lz * sn) * M; const z = c.z + (-lx * sn + lz * cs) * M
    return out.set(x, groundY(x, z) + ly * M, z)
  }

  /** The vehicle whose driver's door a walker standing at (x, z) is beside, or null. */
  doorNear (x: number, z: number): CarId | null {
    if (this.car || this.clock - this.outAt < 0.8) { return null }
    let best: CarId | null = null; let bd = 3.4
    for (const id of ['crown', 'kei'] as const) {
      const d = this.beside(this.cars[id], 1, 0.45)
      const k = Math.hypot(d.x - x, d.z - z)
      if (k < bd) { bd = k; best = id }
    }
    return best
  }

  /** Get in at the driver's door, from where the eye is now. */
  enter (id: CarId) {
    if (this.car) { return }
    const c = this.cars[id]
    this.car = id
    this.last = id
    this.view = 'cabin'
    this.chaseSet = false
    c.speed = 0; c.throttle = 0; c.braking = 0
    this.handbrake = false; this.indicator = null; this.reverseHold = 0
    const cam = this.host.camera
    this.board = { out: false, t: 0, side: 1, from: cam.position.clone(), fromQ: cam.quaternion.clone(), to: new Vector3(), door: 'driver', thunk: false, opened: false }
    this.host.audio.start()
  }

  /** Get out, if slow enough and there is somewhere to stand: the driver's side, or else the other. Returns whether it began. */
  leave (): boolean {
    if (!this.car || this.board) { return false }
    const c = this.cars[this.car]
    if (Math.abs(c.speed) > WALKING) { return false }
    let side: 1 | -1 = 1
    const ok = (sd: 1 | -1) => { const p = this.beside(c, sd, 0.75); return this.host.canStand(p.x, p.z) }
    if (!ok(1)) { if (ok(-1)) { side = -1 } else { return false } }
    c.speed = 0; c.throttle = 0
    const cam = this.host.camera
    const to = this.beside(c, side, 0.75)
    to.y = groundY(to.x, to.z)
    this.board = { out: true, t: 0, side, from: cam.position.clone(), fromQ: cam.quaternion.clone(), to, door: side > 0 ? 'driver' : 'passenger', thunk: false, opened: false }
    this.host.audio.setEngine(null)
    this.host.audio.setTyres(0, 0)
    return true
  }

  /** Out at once, where it stands (a view button, the air): it stops there. Returns where to stand, the heading, and the car. */
  abandon (): { x: number, z: number, yaw: number } | null {
    if (!this.car) { return null }
    const c = this.cars[this.car]
    c.speed = 0; c.throttle = 0; c.braking = 0
    if (this.board) { c.v.setDoor(this.board.door, 0) }
    this.board = null
    let p = this.beside(c, 1, 0.75)
    if (!this.host.canStand(p.x, p.z)) { const q = this.beside(c, -1, 0.75); if (this.host.canStand(q.x, q.z)) { p = q } }
    this.finishOut(c)
    return { x: p.x, z: p.z, yaw: c.yaw - Math.PI / 2 }
  }

  private finishOut (c: Car) {
    this.car = null
    c.v.spec.uniforms.uInside.value = 0
    this.outAt = this.clock
    this.host.audio.setEngine(null)
    this.host.audio.setTyres(0, 0)
    this.lamp.intensity = 0
    c.v.setLamps({ head: 0, tail: 0, brake: 0, reverse: 0, indicator: null, dash: 0 })
    this.indicator = null
    // Left standing, the screen fills with drops again in rain; the needles fall back.
    c.v.spec.uniforms.uWipe.value.z = 0
    c.v.setGauges(0, 0)
    CAR_LAMP.uCarLampOn.value = 0; CAR_LAMP.uCarTailOn.value = 0
  }

  // ------------------------------------------------------------ the controls

  setHandbrake (on: boolean) { this.handbrake = on }
  /** H: the headlamps on or off, whatever the hour. */
  toggleLamps () { this.lampsSet = !this.lampsOn() }
  /** The indicator, left or right; the same again cancels it. */
  indicate (side: 'left' | 'right') {
    this.indicator = this.indicator === side ? null : side
    this.turned = false
    this.blink = 0
    if (this.indicator) { this.host.audio.indicator(true) }
  }

  /** The sky: whether it is dusk or night, or raining, for the headlamps that come on by themselves. */
  setSky (light: number, rain: number) { this.dusk = light < 0.32 || rain > 0.25; this.rain = rain }
  /** How hard it is raining now, 0..1; the wipers' phase through a stroke, and how long they have stood parked. */
  private rain = 0
  private wipeP = 0
  private wipeParked = 0
  private lampsOn () { return this.lampsSet ?? this.dusk }

  /** V while driving: the cabin, then a close view from behind, then the cabin again. */
  cycleView () { this.view = this.view === 'cabin' ? 'chase' : 'cabin'; this.chaseSet = false }

  // ------------------------------------------------------------ the world's say

  /** The ground under a point of the vehicle: what it is, or null where it cannot go. */
  private groundKind (x: number, z: number) {
    // The yard's ground by the drive-in, where the Crown stands, and the drive-in itself, up the road's bank, are the yard's,
    // though the land has not been cut level there yet (layout.ts YARD_Z0, PLOT_WALL.driveIn; step 13).
    // The drive-in's mouth is splayed past the wall's end, so a car turning in from the road has room on the bank.
    const [d0, d1] = PLOT_WALL.driveIn.span
    const o = outdoorAt(x, z) ?? ((z > YARD.z0 + 1.2 && z < -38 && x > YARD.x0 + 1 && x < 34) || (z > d0 && z < d1 + 5 && x > PLOT_WALL.driveIn.line + 0.5 && x < 34) ? 'yard' : null)
    if (!o) { return null }
    // Not into the house and its lean-tos, nor the court (layout.ts FOOTPRINT, COURT), nor over the plot wall's run along the north to the drive-in.
    if (inFootprint(x, z, 0.3)) { return null }
    if (x > COURT.x0 - 0.3 && x < COURT.x1 + 0.3 && z > COURT.z0 - 0.3 && z < COURT.z1 + 0.3) { return null }
    if (Math.abs(x - PLOT_WALL.extend.line) < 0.45 && z > PLOT_WALL.extend.from - 0.6 && z < PLOT_WALL.extend.to) { return null }
    if (x > NURSERY.x0 - 0.3 && x < NURSERY.x1 + 0.3 && z > NURSERY.z0 - 0.3 && z < NURSERY.z1 + 0.3) { return null }
    return o
  }

  /**
   * How badly a pose is blocked: wheels off the ground they may go on, the
   * body's outline over a wall, a rail, wood or a bank higher than its sills,
   * poles inside it, the other vehicle overlapping. 0 is free. The body may
   * hang out over a drop beside the road, as a car's nose does in a turn.
   */
  private blocked (c: Car, x: number, z: number, yaw: number): number {
    const cs = Math.cos(yaw); const sn = Math.sin(yaw)
    let n = 0
    // The ground under the middle: what the bumpers stand above.
    const base = groundY(x, z)
    for (const [lx, lz] of c.wheels) {
      if (!this.groundKind(x + (lx * cs + lz * sn) * M, z + (-lx * sn + lz * cs) * M)) { n += 2 }
    }
    for (const [lx, lz] of c.outline) {
      const wx = x + (lx * cs + lz * sn) * M; const wz = z + (-lx * sn + lz * cs) * M
      if (!this.groundKind(wx, wz) && !(overhang(wx, wz) && groundY(wx, wz) < base + c.feel.clear * M)) { n++ }
    }
    const [L, W] = c.half
    for (const p of this.posts) {
      const dx = (p.x - x) / M; const dz = (p.z - z) / M
      const ax = dx * cs - dz * sn; const az = dx * sn + dz * cs
      const qx = Math.max(0, Math.abs(ax) - L); const qz = Math.max(0, Math.abs(az) - W)
      if (Math.hypot(qx, qz) < p.r / M + 0.05) { n += 3 }
    }
    const o = this.cars[c.id === 'crown' ? 'kei' : 'crown']
    if (this.overlap(x, z, yaw, c.half, o.x, o.z, o.yaw, o.half)) { n += 4 }
    return n
  }

  /** Two boxes on the ground (centres in scene units, half sizes in metres) overlapping: the separating axis test. */
  private overlap (ax: number, az: number, ay: number, ah: [number, number], bx: number, bz: number, by: number, bh: [number, number]) {
    const axes = [[Math.cos(ay), -Math.sin(ay)], [Math.sin(ay), Math.cos(ay)], [Math.cos(by), -Math.sin(by)], [Math.sin(by), Math.cos(by)]]
    const dx = (bx - ax) / M; const dz = (bz - az) / M
    const ext = (h: [number, number], y: number, u: number[]) => h[0] * Math.abs(Math.cos(y) * (u[0] as number) - Math.sin(y) * (u[1] as number)) + h[1] * Math.abs(Math.sin(y) * (u[0] as number) + Math.cos(y) * (u[1] as number))
    for (const u of axes) {
      const d = Math.abs(dx * (u[0] as number) + dz * (u[1] as number))
      if (d > ext(ah, ay, u) + ext(bh, by, u) + 0.06) { return false }
    }
    return true
  }

  /** How far (metres) the road runs on from a point before it is closed, the way the car is going: `along` is how much of its going is along the road (+1 the way distance increases, -1 the other), (fx, fz) its direction. */
  private roadLeft (x: number, z: number, way: number, fx: number, fz: number) {
    const s = nearest(ROAD, x, z).s
    // Along the road, as far as the going is along it: across it, a closed end is no nearer for moving.
    const [s0, s1] = driveEnds()
    const left = (way > 0 ? s1 - s : s - s0) / Math.max(0.15, Math.abs(way))
    // And to the land's cut edge, the way it is going (going away from an edge, it is no limit).
    const gap = (d: number, f: number) => f > 0.05 ? (d - 3) / f : Infinity
    const edge = Math.min(gap(LAND.x1 - x, fx), gap(x - LAND.x0, -fx), gap(LAND.z1 - z, fz), gap(z - LAND.z0, -fz))
    return Math.min(left, edge) / M
  }

  // ------------------------------------------------------------ a frame

  /**
   * Drive for `dt` seconds: `fwd` +1 W, -1 S; `side` +1 D (right), -1 A.
   * Moves the vehicle, its wheels, body and lamps, and the camera (its eye,
   * with the head turned by `head`: yaw left +, pitch up +). Returns 'out'
   * when getting out has finished, with where to stand.
   */
  /** The longest a step has taken (ms), for checks. */
  stepMs = 0
  step (dt: number, fwd: number, side: number, head: { yaw: number, pitch: number }): { x: number, z: number, yaw: number } | null {
    const t0 = performance.now()
    try { return this.stepIn(dt, fwd, side, head) } finally { this.stepMs = Math.max(this.stepMs, performance.now() - t0) }
  }

  private stepIn (dt: number, fwd: number, side: number, head: { yaw: number, pitch: number }): { x: number, z: number, yaw: number } | null {
    this.clock += dt
    const id = this.car
    if (!id) { return null }
    const c = this.cars[id]
    const b = this.board
    if (b) {
      c.v.spec.uniforms.uInside.value = 0
      b.t += dt
      const r = this.boardStep(c, b, head)
      if (r) { return r }
    } else {
      this.physics(c, dt, fwd, side)
    }
    this.settle(c, dt)
    this.lights(c, dt, fwd)
    if (!b) { this.eye(c, dt, head) }
    if (!this.board && this.car) { this.sound(c) }
    return null
  }

  private boardStep (c: Car, b: Boarding, head: { yaw: number, pitch: number }): { x: number, z: number, yaw: number } | null {
    const t = b.t
    const v = c.v
    const cam = this.host.camera
    // The door: open over the first half second, shut over the last.
    const open = ease(t / 0.45) * (1 - ease((t - (BOARD - 0.45)) / 0.4))
    v.setDoor(b.door, open)
    if (!b.opened) { b.opened = true; this.host.audio.carDoor(false, c.id) }
    if (!b.thunk && t > BOARD - 0.08) { b.thunk = true; this.host.audio.carDoor(true, c.id) }
    // The eye: a short eased arc, out past the open door at seat height and in (or the other way).
    const seatEye = this.seatEye(c, tmpV.clone())
    const door = this.beside(c, b.side, 0.55, c.v.eyeHeight * 0.92)
    const from = b.out ? seatEye : b.from
    const to = b.out ? b.to.clone().setY(b.to.y + 3.6) : seatEye
    const k = ease((t - 0.25) / 1.05)
    const a = from.clone().lerp(door, k); const bb = door.clone().lerp(to, k)
    cam.position.copy(a.lerp(bb, k))
    // The head turns from where it looked to straight ahead in the car, or out to stand facing along it.
    const ahead = this.cabinQ(c, 0, -0.06, new Quaternion())
    if (b.out) {
      tmpE.set(-0.05, c.yaw - Math.PI / 2, 0, 'YXZ')
      cam.quaternion.copy(ahead).slerp(tmpQ.setFromEuler(tmpE), k)
    } else {
      cam.quaternion.copy(b.fromQ).slerp(ahead, ease((t - 0.2) / 1.1))
    }
    cam.updateMatrixWorld()
    void head
    if (t >= BOARD) {
      v.setDoor(b.door, 0)
      this.board = null
      if (b.out) {
        this.finishOut(c)
        return { x: b.to.x, z: b.to.z, yaw: c.yaw - Math.PI / 2 }
      }
      this.eyeQ.copy(cam.quaternion)
      this.host.audio.setEngine(c.id, 0, 0)
    }
    return null
  }

  private physics (c: Car, dt: number, fwd: number, side: number) {
    const f = c.feel
    const v = c.speed
    // Pedals. W forward; S brakes while moving forward, and once stopped and still held, reverses (and the other way round).
    let want = 0; let brake = 0
    if (fwd > 0) { if (v < -0.2) { brake = 1 } else { want = 1 } }
    if (fwd < 0) {
      if (v > 0.2) { brake = 1; this.reverseHold = 0 } else {
        this.reverseHold += dt
        if (this.reverseHold > 0.35 || v < -0.05) { want = -1 } else { brake = 1 }
      }
    } else { this.reverseHold = 0 }
    c.throttle += Math.sign(want - c.throttle) * Math.min(Math.abs(want - c.throttle), f.pedal * dt)
    c.braking += Math.sign(brake - c.braking) * Math.min(Math.abs(brake - c.braking), 4 * dt)
    // The ground under the wheels: on grass or gravel it is slower and rougher.
    const rough = this.offRoad(c)
    const top = (c.throttle >= 0 ? f.top : f.reverse) * (1 - 0.45 * rough)
    // Speed allowed toward a closed end: enough to stop comfortably (2 m/s²) in what is left.
    const dir = Math.sign(v || c.throttle)
    let cap = top
    if (dir !== 0) {
      const fx = Math.cos(c.yaw) * dir; const fz = -Math.sin(c.yaw) * dir
      const rd = nearest(ROAD, c.x, c.z)
      // The road's direction of increasing distance, near here.
      const ahead = nearest(ROAD, c.x + fx * 2, c.z + fz * 2).s - rd.s
      const nose = c.half[0] * M
      const left = this.roadLeft(c.x + fx * nose, c.z + fz * nose, Math.max(-1, Math.min(1, ahead / 2)), fx, fz)
      cap = Math.min(top, Math.sqrt(Math.max(0, 2 * 2.0 * (left - 0.6))))
    }
    let a = 0
    const pull = Math.abs(c.throttle)
    if (pull > 0) {
      const s = Math.sign(c.throttle)
      const share = Math.max(0, 1 - (Math.abs(v) / Math.max(0.1, top)) ** 2)
      a += s * f.accel * pull * share * (s * v < -0.2 ? 0 : 1)
    }
    // Engine braking and rolling: more off the road.
    const drag = f.drag + 0.6 * rough + 0.01 * v * v
    // Gravity along the slope: the body's ground pitch (nose up is uphill forward).
    a -= 9.81 * Math.sin(c.v.group.userData.groundPitch as number || 0) * 0.85
    const stop = c.braking * f.brake + (this.handbrake ? 3.5 : 0) + (pull < 0.05 ? drag : drag * 0.3)
    let nv = v + a * dt
    // Brakes and drag act against the motion and never reverse it.
    if (Math.abs(nv) <= stop * dt) { nv = pull > 0.05 && Math.sign(c.throttle) !== 0 && c.braking < 0.1 ? nv : 0 } else { nv -= Math.sign(nv) * stop * dt }
    // Held still on a slope when nothing is asked of it.
    if (pull < 0.05 && Math.abs(nv) < 0.15 && (c.braking > 0.1 || this.handbrake || Math.abs(v) < 0.15)) { nv = 0 }
    if (Math.abs(nv) > cap) { nv = Math.sign(nv) * Math.max(cap, Math.abs(nv) - 4 * dt) }
    // Steering: quicker and fuller at walking pace, slower and shorter at speed; it centres itself as the car rolls.
    const sp = Math.abs(nv)
    const lock = f.lock / (1 + (sp / 7) ** 2)
    const rate = (c.id === 'kei' ? 1.5 : 1.25) / (1 + sp / 6)
    if (side) {
      const goal = -side * lock
      c.steer += Math.sign(goal - c.steer) * Math.min(Math.abs(goal - c.steer), rate * dt)
    } else {
      // (Standing, it comes back slowly too, as one lets the wheel go: so a car held on full lock against something can be backed out straight.)
      const back = (Math.min(1, sp / 2.5) * 1.1 + (sp < 0.3 ? 0.6 : 0)) * dt
      c.steer -= Math.sign(c.steer) * Math.min(Math.abs(c.steer), back)
    }
    c.steer = Math.max(-lock, Math.min(lock, c.steer))
    // The indicator cancels itself when the wheel comes back after a turn the way it was set.
    if (this.indicator) {
      const signed = this.indicator === 'left' ? c.steer : -c.steer
      if (signed > f.lock * 0.3) { this.turned = true }
      if (this.turned && signed < f.lock * 0.06) { this.indicator = null; this.host.audio.indicator(false) }
    }
    // Move, a little at a time, so nothing is jumped through.
    const L = c.v.wheelbase
    const dist = nv * dt
    const steps = Math.max(1, Math.ceil(Math.abs(dist * M) / 0.25))
    let gone = 0
    const start = this.blocked(c, c.x, c.z, c.yaw)
    let pen = start
    for (let i = 0; i < steps; i++) {
      const d = dist / steps
      const beta = Math.atan(0.5 * Math.tan(c.steer))
      const dyaw = d * Math.cos(beta) * Math.tan(c.steer) / L
      const h = c.yaw + dyaw / 2 + beta
      const dx = Math.cos(h) * d * M; const dz = -Math.sin(h) * d * M
      const tries: Array<[number, number, number, number]> = [[dx, dz, dyaw, 1]]
      // Blocked: slide along whatever it is, at angles off the way, keeping what is left of the step; or at least turn less.
      for (const deg of [12, 25, 40, 60, 80]) {
        const r = deg * Math.PI / 180; const cr = Math.cos(r)
        for (const sgn of [1, -1]) {
          const ca = Math.cos(r * sgn); const sa = Math.sin(r * sgn)
          tries.push([(dx * ca - dz * sa) * cr, (dz * ca + dx * sa) * cr, dyaw * 0.5, cr * cr])
        }
      }
      tries.push([dx * 0.3, dz * 0.3, 0, 0.09])
      let took = false
      for (const [tx, tz, ty, keep] of tries) {
        const p = this.blocked(c, c.x + tx, c.z + tz, c.yaw + ty)
        if (p === 0 || p < pen) {
          c.x += tx; c.z += tz; c.yaw += ty
          pen = p
          gone += d * keep
          took = true
          break
        }
      }
      if (!took) { break }
    }
    // What the way allowed is what the speed keeps: a soft stop, never a bounce.
    const kept = dist !== 0 ? Math.max(0, Math.min(1, gone / dist)) : 1
    if (kept < 0.98) {
      const lost = sp * (1 - kept)
      if (lost > 0.6 && this.clock - this.bumped > 0.6) { this.bumped = this.clock; this.host.audio.bump(lost / 6); c.bpv -= Math.sign(nv) * lost * 0.02 }
      // Against something at a crawl it simply stops: no creeping on the spot.
      nv = sp < 0.4 && kept < 0.3 ? 0 : nv * (kept < 0.5 ? kept * 0.6 : kept)
    }
    const old = c.speed
    c.speed = nv
    c.v.spinWheels(gone)
    c.v.setSteer(c.steer)
    // What the body feels: along (pulling away, braking) and across (the bend).
    const along = dt > 0 ? (nv - old) / dt : 0
    const across = nv * nv * Math.tan(c.steer) / L
    const k = c.feel
    const w = 2 * Math.PI * k.hz
    const spring = (x: number, vx: number, goal: number) => vx + (w * w * (goal - x) - 2 * k.damp * w * vx) * dt
    c.bpv = spring(c.bp, c.bpv, Math.max(-0.05, Math.min(0.05, k.pitch * along)))
    c.brv = spring(c.br, c.brv, Math.max(-0.05, Math.min(0.05, k.roll * across)))
    c.bhv = spring(c.bh, c.bhv, 0)
    // Rough ground and the road's patches kick the springs, the kei's far more.
    c.rough += sp * dt
    if (c.rough > 0.7) {
      c.rough = 0
      const kick = k.bounce * (0.4 + 1.6 * rough) * Math.min(1, sp / 4) * (Math.random() - 0.5)
      c.bhv += kick * 22; c.bpv += kick * 6 * (Math.random() - 0.5); c.brv += kick * 4 * (Math.random() - 0.5)
    }
    c.bp += c.bpv * dt; c.br += c.brv * dt; c.bh += c.bhv * dt
  }

  /** How much of the vehicle is off the asphalt, 0..1, by its wheels. */
  private offRoad (c: Car) {
    const L = c.v.wheelbase / 2; const T = c.v.track / 2
    let n = 0
    for (const [lx, lz] of [[L, T], [L, -T], [-L, T], [-L, -T]] as const) {
      const p = this.local(c, lx, 0, lz, tmpV)
      if (this.groundKind(p.x, p.z) !== 'road') { n++ }
    }
    return n / 4
  }

  /** Set the vehicle on its four wheels where it is, the body on its springs. */
  private settle (c: Car, dt: number) {
    void dt
    const g = c.v.group
    const L = c.v.wheelbase / 2; const T = c.v.track / 2
    const fl = this.local(c, L, 0, -T, tmpV).y; const fr = this.local(c, L, 0, T, tmpV).y
    const rl = this.local(c, -L, 0, -T, tmpV).y; const rr = this.local(c, -L, 0, T, tmpV).y
    const pitch = Math.atan2((fl + fr - rl - rr) / 2, 2 * L * M)
    const roll = Math.atan2((fl + rl - fr - rr) / 2, 2 * T * M)
    g.position.set(c.x, (fl + fr + rl + rr) / 4, c.z)
    g.quaternion.setFromAxisAngle(UP, c.yaw)
      .multiply(tmpQ.setFromAxisAngle(tmpV.set(0, 0, 1), pitch))
      .multiply(tmpQ.setFromAxisAngle(tmpV.set(1, 0, 0), roll))
    g.userData.yaw = c.yaw
    g.userData.groundPitch = pitch
    const body = c.v.body
    body.rotation.set(c.br, 0, c.bp)
    body.position.set(0, c.bh, 0)
    g.updateMatrixWorld(true)
    c.v.touch()
    // Nothing falls inside it (precip.ts): its box, from the sills to the roof.
    const i = c.id === 'crown' ? 0 : 1
    const y = g.position.y
    CAR_BOXES[i]!.set(c.x, c.z, Math.cos(c.yaw), Math.sin(c.yaw))
    CAR_SIZES[i]!.set(c.v.spec.footprint[0] * M, c.v.spec.footprint[1] * M, y - 0.5 * M, y + (c.id === 'crown' ? 1.45 : 1.85) * M)
  }

  /** The driver's eye, in the scene, moving with the body. */
  private seatEye (c: Car, out: Vector3) {
    const s = c.v.seat
    // Where a driver's eyes are: in the Crown back in the seat, an arm's length from the wheel; in the kei, sitting
    // up over the front wheels, a little forward of the bench's middle.
    return out.set(s.x + (c.id === 'crown' ? -0.11 : 0.04), c.v.eyeHeight, s.z).applyMatrix4(c.v.body.matrixWorld)
  }

  /** Looking from the seat: the body's turn and the head's. */
  private cabinQ (c: Car, yaw: number, pitch: number, out: Quaternion) {
    c.v.body.getWorldQuaternion(out)
    // Eyes rest a little below level, on the road ahead: the horizon sits above the picture's middle.
    tmpE.set(pitch - (c.id === 'crown' ? 0.035 : 0.08), -Math.PI / 2 + yaw, 0, 'YXZ')
    return out.multiply(tmpQ.setFromEuler(tmpE))
  }

  /** Whether the eye is in the cabin, seated: its glass is then seen from inside. */
  get inCabin () { return !!this.car && !this.board && this.view === 'cabin' }

  private eye (c: Car, dt: number, head: { yaw: number, pitch: number }) {
    const cam = this.host.camera
    c.v.spec.uniforms.uInside.value = this.view === 'cabin' ? 1 : 0
    if (this.view === 'cabin') {
      this.seatEye(c, cam.position)
      const goal = this.cabinQ(c, head.yaw, head.pitch, new Quaternion())
      // A slight lag behind the body's turning, never a jump.
      this.eyeQ.slerp(goal, 1 - Math.exp(-dt * 16))
      cam.quaternion.copy(this.eyeQ)
    } else {
      // Close behind and a little above, swung round by the head, following a moment behind.
      const back = 5.6; const up = 1.9
      const a = c.yaw + Math.PI + head.yaw
      const want = tmpV.set(c.x + Math.cos(a) * back * M, 0, c.z - Math.sin(a) * back * M)
      want.y = Math.max(groundY(want.x, want.z) + 1.0 * M, c.v.group.position.y + up * M)
      if (!this.chaseSet) { this.chase.copy(want); this.chaseSet = true }
      this.chase.lerp(want, 1 - Math.exp(-dt * 4))
      cam.position.copy(this.chase)
      const look = this.local(c, 2.0, 0.9, 0, new Vector3())
      look.y += head.pitch * 6
      const m = new Matrix4().lookAt(cam.position, look, UP)
      cam.quaternion.setFromRotationMatrix(m)
      this.eyeQ.copy(cam.quaternion)
    }
    cam.updateMatrixWorld()
  }

  private lights (c: Car, dt: number, fwd: number) {
    const on = this.lampsOn()
    this.blink += dt
    const flash = this.indicator ? (this.blink % 0.76) < 0.38 : false
    if (this.indicator) {
      const phase = Math.floor(this.blink / 0.38)
      if (phase !== Math.floor((this.blink - dt) / 0.38)) { this.host.audio.indicator(phase % 2 === 0) }
    }
    const braking = (c.braking > 0.2 && Math.abs(c.speed) > 0.05) || (fwd < 0 && c.speed > 0.1)
    const reversing = c.speed < -0.05 || (fwd < 0 && Math.abs(c.speed) < 0.15 && this.reverseHold > 0.2)
    const live = !this.board || !this.board.out
    c.v.setLamps({ head: on && live ? 1 : 0, tail: on && live ? 1 : 0, brake: braking ? 1 : 0, reverse: reversing ? 1 : 0, indicator: flash ? this.indicator : null, dash: live ? (on ? 1 : 0.35) : 0 })
    // The wipers: on by themselves in rain, a stroke every 1.4 s, quicker when it pours; they finish the stroke
    // and park when it stops. The glass's drops are thinned behind the blades and come back at the rain's rate.
    const raining = this.rain > 0.06 && live
    const period = this.rain > 0.5 ? 1.0 : 1.4
    if (raining || this.wipeP > 0) {
      this.wipeP += dt / period
      if (this.wipeP >= 1) { this.wipeP = raining ? this.wipeP % 1 : 0 }
      this.wipeParked = 0
    } else { this.wipeParked += dt }
    c.v.setWipers(0.5 - 0.5 * Math.cos(this.wipeP * Math.PI * 2))
    const u = c.v.spec.uniforms
    u.uWipe.value.set(this.wipeP, period, 1, this.wipeParked)
    u.uWipeRate.value = this.rain * 0.55
    // The dipped beam's shape on the road, the ground and what stands along them (carLamp.ts), and the tail lamps'
    // red behind; brighter tails when braking.
    const L = CAR_LAMP
    const beam = on && live ? BEAM : 0
    L.uCarLampOn.value += (beam - L.uCarLampOn.value) * (1 - Math.exp(-dt * 10))
    if (L.uCarLampOn.value < 1) { L.uCarLampOn.value = beam ? L.uCarLampOn.value : 0 }
    this.local(c, c.half[0] + 0.05, 0.72, 0, L.uCarLampP.value)
    L.uCarLampF.value.set(Math.cos(c.yaw), 0, -Math.sin(c.yaw))
    this.local(c, -c.half[0] - 0.05, 0.85, 0, L.uCarTailP.value)
    L.uCarTailOn.value = live ? (on ? TAIL : 0) + (braking ? TAIL * 2.5 : 0) : 0
    // And a plain spot for everything else in front: the trees over the road, a parked car, someone walking.
    const want = on && live ? 140 : 0
    this.lamp.intensity += (want - this.lamp.intensity) * (1 - Math.exp(-dt * 10))
    this.local(c, c.half[0] + 0.05, 0.72, 0, this.lamp.position)
    this.local(c, c.half[0] + 16, -0.2, 0, this.lampAim.position)
    this.lamp.position.y = c.v.group.position.y + 0.72 * M
    this.lampAim.updateMatrixWorld()
  }

  private sound (c: Car) {
    const sp = Math.abs(c.speed)
    // A rough rev counter: the Crown's automatic changes up at about 12, 24 and 36 km/h; the kei's four on the floor at 10, 18 and 26.
    const steps = c.id === 'crown' ? [3.3, 6.7, 10] : [2.8, 5, 7.2]
    let g = 0
    while (g < steps.length && sp > (steps[g] as number)) { g++ }
    const lo = g === 0 ? 0 : steps[g - 1] as number; const hi = steps[g] ?? c.feel.top
    const within = Math.min(1, (sp - lo) / Math.max(0.1, hi - lo))
    const rpm = (g === 0 ? 0.1 + 0.5 * within : 0.3 + 0.5 * within) * (c.id === 'crown' ? 0.85 : 1) + 0.15 * Math.abs(c.throttle) * (1 - within)
    this.host.audio.setEngine(c.id, rpm, Math.abs(c.throttle))
    // The dials: the Crown's speedometer to 180 km/h and its tachometer to 8000, idling at 800; the kei's to 120.
    c.v.setGauges(sp * 3.6 / (c.id === 'crown' ? 180 : 120), 0.1 + 0.62 * rpm)
    this.host.audio.setTyres(this.offRoad(c), sp)
  }

  /** The other vehicle, standing: kept settled where it is (once, and after a load). */
  settleAll () { for (const id of ['crown', 'kei'] as const) { if (id !== this.car) { this.settle(this.cars[id], 0) } } }

  dispose () {
    this.host.audio.setEngine(null)
    this.host.audio.setTyres(0, 0)
    this.lamp.removeFromParent(); this.lampAim.removeFromParent()
    this.lamp.dispose()
  }
}
