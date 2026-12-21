// The simulator itself: scene, input, the collection of trees, the tools,
// clippings, care and time.

import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Vector2, Vector3, Color, Ray, Plane, MOUSE, TOUCH, Raycaster, Quaternion, Euler, Box3, Sphere, type BufferGeometry,
  PCFShadowMap, NeutralToneMapping, SRGBColorSpace, PMREMGenerator, CanvasTexture, InstancedMesh, RingGeometry, MeshBasicMaterial, Frustum, Box3 as Box, Matrix4, SpotLight,
  type Material, type WebGLRenderTarget, type Object3D
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { attachShelf, detachShelf, shelf } from './surfaces'
import { makeRng, rand, clamp, lerp, smooth as smoothstep } from './rng'
import { SPECIES, barkOf, type SpeciesId, type StyleId, type Season } from './species'
import { subtree, type TNode } from './tree'
import { buildWood, type Wood } from './treeMesh'
import { dropTexture, texturesPending } from './textures'
import { newSeed } from './code'
import * as roomParts from './room'
import { House } from './house'
import { clear as standable, roadInfo, floorAt, zoneAt, walled, roadEnd, edgeEnd, inPlot, SOLID_GAP, ZONES, OUTDOOR, LIKE, type Surface } from './plan'
import { SPOTS, PLACES, VIEW_BOX, spotAt, spotById, spotsOf, parseSpot, type PlaceId, type Spot } from './spots'
import { BENCH, WEST_BENCHES } from './bench'
import { pondSdf, WATER_Y } from './pond'
import { buildRoom, tableSpot, FLOOR, TABLE, BASKET, CAN_REST, SHELF, MAX_TABLE, TOOL_ROLL, type Room } from './room'
import { Body, type World } from './physics'
import { BonsaiAudio } from './audio'
import { ToolKit, WateringCan, cutMarker, TOOL_ORDER, TOOL_REACH, type PotTarget } from './tools'
import { TreeAssets } from './assets'
import { Specimen, type SpecimenData } from './specimen'
import { Collection } from './collection'
import { disposePotSurfaces } from './pot'
import { Thumbnailer } from './thumbs'
import { Perf, watchMemory } from './perf'
import type { Land } from './land'
import type { Drive, CarId, DriveView, DriveSave } from './drive'
import { Weather, LOOKS, type WeatherChoice, type WeatherId, type SkyNow, type Look } from './sky'
import { CameraPath, fovOf, trackAt, type Shot, type PlayOptions, type CamAt } from './film'
import { Post } from './post'
import { QualityController, LEVELS, MIRROR, pixelRatioFor, startLevel, type Sample } from './quality'
import { Eye, SkyEnv, SkyFog, Casters, castIn, roofShade, standIns, exposureFor, shadowFocus, viewOpen, indoors, photograph } from './light'
import { buildPrecip, OUTSIDE, PRECIP, type Precip } from './precip'
import { buildTreeSnow, type TreeSnow } from './treeSnow'
import { answer, audit, whereIs, type Answer, type AuditRow, type Where } from './ask'
import { LookView, lookLive } from './lookView'
import {
  stepCare, runSchedule, pour, feed, waterUse, lightScore, sunAt, outlook, newCare, defaultSchedule, seasonOf,
  SEASON_DAYS, YEAR_DAYS, DRY_AT, type Schedule, type Outlook
} from './care'
import {
  loadGame, saveGame, saveLocal, keepStorage, addPhoto, getPhoto, defaultSettings,
  type Settings, type SaveData, type ToolId
} from './store'

export const MAX_TREES = MAX_TABLE + SHELF.length
export const VERSION = '1.2'

export interface TreeInfo {
  id: number
  species: SpeciesId
  style: StyleId
  /** The place it stands (see spots.ts), and its number there. */
  where: PlaceId
  slot: number
  moisture: number
  nutrients: number
  cakes: number
  health: number
  soggy: number
  /** How full the pot is: foliage relative to what the roots can support. */
  fill: number
  /** Days in the collection. */
  age: number
  cuts: number
  /** Moisture used per day, and days until the soil is dry. */
  use: number
  dryIn: number
  light: number
  loose: boolean
  tied: boolean
  weeds: number
  glass: boolean
  /** Changes when the tree does, so pictures of it know to be redrawn. */
  stamp: string
}

export interface Message { key: string, args?: Record<string, string | number> }
/** Something that happened, for the activity feed. */
export interface Event extends Message { id: number, day: number }

export type HoverInfo =
  | { kind: 'cut', share: number, ok: boolean, saw: number, look: boolean }
  | { kind: 'shelf' | 'turn' | 'can' | 'piece' | 'soil' | 'stone' | 'weed' | 'wire' | 'book' }
  | { kind: 'tool', tool: ToolId, down: boolean }
  | { kind: 'tree', species: SpeciesId }
  // On foot: a tree within reach to pick up, a spot to set the one carried down on (or one too small for it), or just carrying.
  | { kind: 'lift' | 'carry', species: SpeciesId }
  | { kind: 'set' | 'big', place: PlaceId }
  // On foot at the pond's edge, nothing in the hands: E or a click scatters a pinch of food.
  | { kind: 'feed' }

export interface GameState {
  day: number
  season: Season
  /** The share of the day's light the trees get under today's sky, as care reads it. */
  sun: number
  /** The hour of the day, local solar time, 0..24. Not the clock: the days pass under it. */
  hour: number
  /** The weather asked for, or 'auto' to let it come with the season. */
  weather: WeatherChoice
  speed: number
  music: boolean
  focus: number
  trees: TreeInfo[]
  onTable: number
  cuts: number
  tidied: number
  clippings: number
  hint: Message | null
  events: Event[]
  /** What the pointer is over. */
  hover: HoverInfo | null
  canUndo: boolean
  schedule: Schedule
  settings: Settings
  wallPhoto: number
  /** Walking about on foot, as against circling the table. */
  walk: boolean
  /** The thing the player asked about, by its key; null when nothing is open. */
  about: string | null
  /** Where the thing asked about is, for the card's second line; null when the card was not opened from the scene. */
  aboutAt: Where | null
  /** Where on the picture it is, 0..1 across and down, so the card can open beside it. */
  aboutXY: [number, number] | null
  /** Goes up by one each time the book on the table is opened. */
  guide: number
  /** Whether the browser has agreed to keep the saved garden. */
  kept: boolean
  /** Looking down on the house and its valley from above. */
  aerial: boolean
  /** A tool is in the hand; false when it has been put down. Not saved: a visit begins with the tool in hand. */
  held: boolean
  /** The leaves of the tree in focus are hidden, to the eye only, so its branches can be read. Not saved. */
  bare: boolean
  /** On foot and kneeling, at the height of someone sitting at the table. */
  kneel: boolean
  /** The tree being carried on foot, or -1. Not saved: a tree in the hands is saved where it was picked up. */
  carrying: number
  /** At the wheel (drive.ts): which vehicle, the view, and whether slow enough to get out; null on foot. */
  drive: { car: CarId, view: DriveView, still: boolean } | null
  /** On foot beside a vehicle's driver's door: which one E would get into. */
  door: CarId | null
  /** The picture as drawn: the canvas in pixels, and the adaptive quality's level (quality.ts). */
  render?: { w: number, h: number, level: number, name: string }
}

interface Piece {
  group: Group
  body: Body
  wood: Wood
  foliage: InstancedMesh | null
  leafiness: number
  size: number
  state: 'free' | 'bin' | 'sweep'
  t: number
  from: Vector3
  lastSound: number
}

type Hover =
  | { kind: 'cut', spec: Specimen, node: TNode, t: number, point: Vector3, radius: number }
  | { kind: 'piece', piece: Piece }
  | { kind: 'turn', spec: Specimen }
  | { kind: 'shelf', spec: Specimen }
  | { kind: 'can' }
  | { kind: 'tool', tool: ToolId }
  | { kind: 'soil', spec: Specimen, x: number, z: number, point: Vector3 }
  | { kind: 'stone', spec: Specimen, index: number, point: Vector3 }
  | { kind: 'weed', spec: Specimen, index: number, point: Vector3 }
  | { kind: 'wire', spec: Specimen }
  | { kind: 'book' }
  | { kind: 'tree', spec: Specimen }

/** On foot: a tree to pick up, or a spot to set the carried one on (or one too small for it). */
type Aim = { kind: 'lift', spec: Specimen } | { kind: 'take', id: string, species: SpeciesId } | { kind: 'set' | 'big', spot: Spot, at: Vector3 } | null

/** A film in progress: the shot, its time, the lens, and what was there before, to be put back. */
interface Filming {
  shot: Shot
  path: CameraPath
  /** Seconds into the shot. */
  t: number
  /** Playing in real time, as against stepped from outside. */
  live: boolean
  fps: number
  size: [number, number]
  /** Frames drawn, for the grain. */
  frame: number
  /** The time up to which the shot's sheds of snow have been let go. */
  shedAt: number
  cam: CamAt
  weather: WeatherId
  /** The clock, the snow and the wet when the shot began, so it can be begun again. */
  clock0: number
  snow0: number
  wet0: number
  was: {
    save: SaveData
    pos: Vector3, quat: Quaternion, fov: number, near: number, target: Vector3, enabled: boolean, autoRotate: boolean
    aerial: boolean, dayF: number, hour: number, choice: WeatherChoice, target0: WeatherId, look: Look, snow: number, wet: number
    doors: Array<[string, number]>, trees: Array<{ spec: Specimen, where: PlaceId, slot: number, snow: number }>
    clock: number, shadowEvery: number
  }
}

const DAY_SECONDS = 12
/** The exposure of the open garden at noon; light.ts scales it for the place and the hour. */
const EXPOSURE = 1.45
/** The thickest limb that training wire will bend, as a radius. */
const WIRE_REACH = 0.028
/** The book on the table. */
const BOOK: Vector3 = (roomParts as unknown as { BOOK?: Vector3 }).BOOK ?? new Vector3(-1.25, 0.03, 0.9)
/** Eye height of someone standing, above the floor they stand on (about 1.45 m: a unit is about 40 cm). */
const EYE = 3.6
/** How long a finger is held still to ask what a thing is, in ms. */
const LONG_PRESS = 550
/** How long the work after the first frame (`pump`) goes on at a time before the page may draw, in ms. */
const STEP_BUDGET = 6
/** The same, while the visitor waits on something not yet built (the land, to rise over it). */
const HURRY_BUDGET = 40
/** Eye height of someone kneeling in seiza at the table: level with the trees on it. */
const KNEEL = 1.95
/** Walking pace, in units a second: indoors (about 1.3 m/s), out of doors (about 1.45 m/s), and on the knees. */
const PACE = 3.25
const PACE_OUT = 3.65
const KNEEL_PACE = 1.1
/** Seconds the pace takes to come up from a standstill, and to die away again. */
const EASE_IN = 0.15
const EASE_OUT = 0.12
/** Turning the head from the keys, in radians a second: round (90 degrees), and up and down (60). */
const TURN_RATE = Math.PI / 2
const NOD_RATE = Math.PI / 3
/** Seconds the turning takes to come up to its rate, and to stop: a tap nudges, a hold sweeps. */
const TURN_IN = 0.12
const TURN_OUT = 0.1
/** How far the head tips down and up, the same from the keys as from a drag. */
const PITCH_MIN = -1.2
const PITCH_MAX = 1.1
/** Distance covered by one step, standing and on the knees. */
const STRIDE = 1.3
const KNEEL_STRIDE = 0.55
const UP = new Vector3(0, 1, 0)
/** How far from the feet a tree can be picked up or set down, along the floor (about 1.4 m). */
const REACH = 3.4
/** Walking with a tree in the hands is slower. */
const CARRY_PACE = 0.7
/** Seconds a tree takes from the hands to its spot. */
const SET_DOWN = 0.55
// Scratch for the hands, reused every frame.
const RING_M = new Matrix4(); const RING_C = new Color(); const HOLD = new Vector3()
/** The pond's surface, for aiming food at it; and how near its edge the walker must stand to feed the fish. */
const WATER = new Plane(new Vector3(0, 1, 0), -WATER_Y)
const FEED_EDGE = 2.4
/**
 * The garden a newcomer walks into: nine trees, each a different species,
 * each chosen by eye from its seed. Three stand on the table, left to right,
 * with the pine in the middle; six fill the shelf.
 */
const STARTERS: Array<{ species: SpeciesId, style: StyleId, seed: number, where: PlaceId, slot: number }> = [
  { species: 'maple', style: 'moyogi', seed: 49169, where: 'table', slot: 0 },
  { species: 'pine', style: 'moyogi', seed: 41119, where: 'table', slot: 1 },
  { species: 'juniper', style: 'hankengai', seed: 9836, where: 'table', slot: 2 },
  { species: 'sakura', style: 'moyogi', seed: 1786, where: 'shelf', slot: 0 },
  { species: 'elm', style: 'hokidachi', seed: 9312, where: 'shelf', slot: 1 },
  { species: 'willow', style: 'shidare', seed: 49300, where: 'shelf', slot: 2 },
  { species: 'wisteria', style: 'shidare', seed: 33724, where: 'shelf', slot: 3 },
  { species: 'cedar', style: 'yoseue', seed: 17493, where: 'shelf', slot: 4 },
  { species: 'ficus', style: 'ishizuki', seed: 49169, where: 'shelf', slot: 5 }
]
/** The camera's look-at point may not leave this box, which is the room less a margin. */
const ROOM = { x0: -3.6, x1: 4.3, y0: -0.4, y1: 3.0, z0: -4.3, z1: 3.3 }
/** The open screens on the garden side: from inside, the land is drawn only when these are in view. */
const OPENING = new Box(new Vector3(-5.6, -1.4, -2.1), new Vector3(-4.8, 4.4, 1.0))
/** From above, the camera circles this point and keeps clear of the roof. */
/**
 * The view from above: the house it is framed on, how far beyond the house it
 * looks (a share of the distance), so the house sits low in the frame with
 * the valley opening past it, where the flight ends, and the roof to keep out of.
 */
const AERIAL = {
  house: new Vector3(6, -2, -10),
  /** The lens from above, and how far below the middle of the picture the house sits (a share of half the lens). */
  fov: 45, low: 0.62,
  /** Where the flight up ends: south-west of the house, near enough that the house and its gardens fill the lower middle. */
  end: new Vector3(-90, 59, 86),
  roof: new Box(new Vector3(-9.5, -2, -38.5), new Vector3(22, 12.5, 10))
}

export class BonsaiGame {
  readonly state: GameState
  readonly audio = new BonsaiAudio()
  private container: HTMLElement
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera: PerspectiveCamera
  private controls: OrbitControls
  private assets = new TreeAssets()
  private thumbs: Thumbnailer
  private room: Room
  /** The house's places: which are drawn, and the doors between them. */
  private house: House
  /** What is underfoot, on foot; null at the table. */
  underfoot: Surface | null = null
  private stepGone = 0
  private trees: Specimen[] = []
  private nextId = 1
  private nextEvent = 1
  private dayF = 0
  private pieces: Piece[] = []
  private undos: Array<{ spec: Specimen, piece: Piece, undo: () => boolean }> = []
  private world: World = { floor: FLOOR, boxes: [], pots: [], limbs: [] }
  private worldDirty = true
  private kit = new ToolKit(TOOL_ROLL)
  private marker = cutMarker()
  private can: WateringCan
  private pots: PotTarget[] = []
  private hover: Hover | null = null
  private drag: { piece: Piece, plane: Plane } | null = null
  private turn: { spec: Specimen, x: number, yaw: number, moved: boolean } | null = null
  private sawing: { hover: Extract<Hover, { kind: 'cut' }>, progress: number, x: number, y: number, dir: number, sound: number } | null = null
  private strip = false
  private pointer = new Vector2(-9, -9)
  private pointerInside = false
  private byMouse = false
  private down: { x: number, y: number, hover: Hover | null } | null = null
  private ray = new Ray()
  private clock = 0
  private last = 0
  private raf = 0
  private frameNo = 0
  private active = true
  private turnNext = 0
  private stateTimer = 0
  private saveTimer = 0
  private dirty = false
  private camGoal: { target: Vector3, pos: Vector3 | null } | null = null
  /** The tree the camera is on, or -1 when it is standing back from the table. */
  private camTree = -1
  /** A tool just picked up, held near the eye to be looked at before it is used. */
  private showing: { t: number, from: Vector3 } | null = null
  private showBox = new Box3()
  /** A limb being bent with wire. */
  private bending: { spec: Specimen, node: TNode, grab: Vector3, plane: Plane, total: number, drawn: number } | null = null
  /** On foot: where the walker stands, where they look, and which way they are moving. */
  private feet = { x: 0.2, z: 2.9, yaw: 0, pitch: -0.12, fwd: 0, side: 0, y: FLOOR, eye: EYE, vx: 0, vz: 0 }
  /** Which way the feet were last turned to get round something: -1, 0 or 1. */
  private steer = 0
  /** The head turned from the keys: which way (-1, 0 or 1, left and up positive), and how fast now, in radians a second. */
  private head = { yaw: 0, pitch: 0, vy: 0, vp: 0 }
  /** The hand is empty: the tool in use lies in the roll and nothing can be cut. */
  private empty = false
  private looking: { x: number, y: number } | null = null
  private asking: { x: number, y: number } | null = null
  /** The next click asks "what is this?" instead of acting: for screens with no right button. */
  askNext = false
  /** What the open card is about, in the scene (ask.ts): never put in the state, which Vue watches. */
  private asked: Answer | null = null
  /** A finger held still on the screen, which asks when it has been held long enough. */
  private press: { id: number, x: number, y: number, timer: number } | null = null
  /** A long press has asked: the lifting of that finger does nothing else. */
  private pressAsked = false
  /** When the pointer was last looked under, in ask mode, for the cursor. */
  private askLooked = 0
  /** The card's own small view of the thing (lookView.ts), while a card with one is open. */
  private look: LookView | null = null
  private caster = new Raycaster()
  private onState: (s: GameState) => void
  private pmrem: PMREMGenerator
  // ---- the light (light.ts, post.ts): the picture's pipeline, the eye's exposure, the environment by place
  private post = new Post()
  private eye = new Eye()
  /** The film's own exposure on top of the eye's. */
  private exposureScale = 1
  private lastEye = new Vector3()
  /** The room photographed from the table, and the open sky and ground, for the environment. */
  private env: WebGLRenderTarget | null = null
  private skyEnv: SkyEnv | null = null
  /** Where the environment was taken for: 'room', or an outdoor place. */
  private envPlace = 'room'
  private roomStale = true
  private castDone = { house: false, land: false, west: false }
  private casters = new Casters()
  private roofShade = roofShade()
  private standIns: BufferGeometry[] = []
  private castersStale = false
  /** The sun's map was drawn for the room's photograph: drawn again for the eye at the next frame. */
  private shadowsAgain = false
  private castMode = ''
  /** Where the sun's shadow map reaches while walking. */
  private shadowCover = new Sphere()
  private focusAt = new Vector3()
  private envTimer = 0
  private pixelRatio = 1
  /** The adaptive quality (quality.ts): made at the first resize, when the card is known. */
  private quality: QualityController | null = null
  /** The card's time for a frame, by this file's own timer queries while the measure's (perf.ts) are off. */
  private gpuT: { tried: boolean, ext: { TIME_ELAPSED_EXT: number, GPU_DISJOINT_EXT: number } | null, running: WebGLQuery | null, pending: WebGLQuery[], free: WebGLQuery[], last: number | null, perfLast: number | null } = { tried: false, ext: null, running: null, pending: [], free: [], last: null, perfLast: null }
  private frameT0 = 0
  private shadowEvery = 1
  private disposed = false
  private land: Land | null = null
  /** Driving the car or the truck (drive.ts), once the land is built; and where they were saved, until then. */
  private drive: Drive | null = null
  private savedCars: DriveSave | null = null
  /** The way up out of the room and back: a curve the camera follows, with where it looks. */
  private flight: { t: number, pts: Vector3[], from: Vector3, to: Vector3, up: boolean } | null = null
  private frustum = new Frustum()
  private aerialTarget = AERIAL.house.clone()
  /** For filming and checks: let the camera go where it is put. */
  private freeCam = false
  /** How the land is being seen, and the glass in the room that would have it drawn twice. */
  private landView: 'room' | 'out' | 'aerial' | '' = ''
  private farHidden = false
  private glass: Array<{ mat: { transmission: number }, was: number }> = []
  /** The lens at the table, for the shape of the frame. */
  private lens = 36
  /** A tree in the hands, on foot: where it is held, which way it is turned, and how far through a stride the walker is. */
  private carry: { spec: Specimen, pos: Vector3, turn: number, phase: number } | null = null
  /** What the walker is aiming at: a tree to pick up, or a spot to set the carried one down on. */
  private aimAt: Aim = null
  /** Where a pinch of food would land, on foot at the pond's edge with empty hands. */
  private feedAt: Vector3 | null = null
  /** Quiet rings on the empty spots, shown only while a tree is carried. */
  private rings: InstancedMesh
  // ---- the sky (sky.ts): the sun by hour and season, and the weather
  private weather = new Weather()
  private sky!: SkyNow
  private skyTimer = 0
  private envLight = -1
  /** What the weather has already been said to have done, so each is said once a spell. */
  private told = { rain: false, snow: false, parched: -99 }
  /** Rain and snow falling round the eye, the eave's drips and the rings on water. */
  private precip: Precip | null = null
  /** Snow lying on the trees that stand out in it. */
  private treeSnow: TreeSnow = buildTreeSnow()
  /** The garden's own trees, set out round the property and drawn cheaply until approached (collection.ts). */
  private collection: Collection
  /** The spot of the tree the camera circles, when it stands away from the bonsai room's table and shelf. */
  private viewSpot: Spot | null = null
  /** The view the eye rose into the air from, to come down to again. */
  private below: { target: Vector3, pos: Vector3, spot: Spot | null, tree: number } | null = null
  /** A film playing (film.ts): the shot, where in it, and everything to put back when it stops. Null in normal play. */
  private filming: Filming | null = null
  /** The measure (perf.ts): the debug counter and `scripts/measure.mjs` read it. */
  readonly perf: Perf
  /** For the measure: resolution and shadows give no ground while it runs. */
  private holdQuality = false
  /** The land's fog (light.ts), in the scene from the start; the land takes it over when it comes. */
  private fog = new SkyFog('#c4d0d8', 0.0011)
  /** Dark, in the place of the headlamps' light until the vehicles come (drive.ts). */
  private lampStandIn = new SpotLight('#fff1d6', 0, 120, 0.5, 0.55, 1.2)
  /** Work left after the first frame (`pump`): each job a series of steps, in the order it is wanted. */
  private work: Array<{ name: string, steps: Iterator<Promise<unknown> | undefined>, waiting: boolean, n: number }> = []
  private pumpTimer = 0
  /** Whether the browser links shaders off the main thread and says when they are done (KHR_parallel_shader_compile). */
  private parallel = false
  /** Whether the frames have begun; and what to tell once the first is drawn. */
  private started = false
  private firstFrame: (() => void) | null = null
  /** The first frame failed: the page is told, and says so, rather than waiting on it. */
  private firstFrameFailed: ((e: unknown) => void) | null = null
  private roomCompiled: Promise<unknown> = Promise.resolve()
  /** The visitor asked to rise over the valley before it was built: the work goes faster, and the eye rises when it is. */
  private hurry = false
  private wantAerial = false

  /** Read what was saved, then build the room. */
  static async create (container: HTMLElement, onState: (s: GameState) => void): Promise<BonsaiGame> {
    performance.mark('bonsai:start')
    const saved = await loadGame()
    const game = new BonsaiGame(container, onState, saved)
    await game.begin()
    void keepStorage().then((ok) => { game.state.kept = ok })
    return game
  }

  /**
   * The opening view, ready to be seen: its shaders compiled in parallel
   * where the browser can (KHR_parallel_shader_compile), so the first frame
   * waits on none of them; then the first frame drawn, the room photographed
   * for its light within it (`tick`). Resolves once it is on the screen. Everything else is
   * built after, a step at a time between frames (`pump`), nearest first.
   */
  private async begin () {
    performance.mark('bonsai:built')
    // Not waited on for long: where linking is slow, the first frame links what is left itself.
    await Promise.race([
      Promise.all([this.roomCompiled, this.compile([this.scene]), this.post.compile(this.renderer)]),
      new Promise(resolve => setTimeout(resolve, 2000))
    ])
    if (this.disposed) { return }
    performance.mark('bonsai:compiled')
    this.started = true
    await new Promise<void>((resolve, reject) => {
      this.firstFrame = resolve
      this.firstFrameFailed = reject
      this.last = performance.now()
      if (this.active) { this.raf = requestAnimationFrame(this.frame) } else { resolve() }
    })
    // Then the rest, in the order it can be seen: the valley (the garden opening looks out on it), the house beyond the
    // room a place at a time, the wing and the court; last, whatever is still hidden is compiled before it is shown.
    this.work.push(
      { name: 'precip', n: 0, steps: this.precipJob(), waiting: false },
      { name: 'land', n: 0, steps: this.landJob(), waiting: false },
      { name: 'house', n: 0, steps: this.placesJob(this.house.steps()), waiting: false },
      // The wing after the first pass and the land: the shadows' stand-ins are taken from what stands before it (light.ts).
      { name: 'wing', n: 0, steps: this.placesJob(this.house.wingStepper(), () => this.house.built && !!this.land), waiting: false },
      { name: 'rest', n: 0, steps: this.restJob(), waiting: false }
    )
    // Not before the next frame is painted: the page's own controls appear with it.
    requestAnimationFrame(() => { this.schedule() })
  }

  private constructor (container: HTMLElement, onState: (s: GameState) => void, saved: SaveData | null) {
    performance.mark('bonsai:fields')
    this.container = container
    this.onState = onState
    this.state = {
      day: 0, season: 'spring', sun: 0.75, hour: 10.5, weather: 'auto', speed: 1, music: false, focus: -1, trees: [], onTable: 0, cuts: 0, tidied: 0, clippings: 0,
      hint: null, events: [], hover: null, canUndo: false, schedule: defaultSchedule(), settings: defaultSettings(), wallPhoto: -1, kept: false, walk: false, about: null, aboutAt: null, aboutXY: null, guide: 0, held: true, bare: false, kneel: false, carrying: -1, aerial: false, drive: null, door: null
    }

    // Every frame is drawn through the post pipeline (post.ts), which has its own multisampling: the canvas needs none.
    const renderer = this.renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
    // What it allocates on the card is watched from now, for the measure (perf.ts).
    watchMemory(renderer)
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
    renderer.setPixelRatio(this.pixelRatio)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFShadowMap
    renderer.shadowMap.autoUpdate = false
    // Khronos neutral, chosen by pictures: greens stay green and wood warm, and bright paper and water ease into white.
    // ACES pushed greens to yellow and crushed the rooms; AgX greyed everything.
    renderer.toneMapping = NeutralToneMapping
    renderer.outputColorSpace = SRGBColorSpace
    container.appendChild(renderer.domElement)
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.touchAction = 'none'
    attachShelf(renderer)

    this.scene.background = new Color('#14110d')
    // The scene has its fog (the land's, light.ts) and the headlamps' spot light (drive.ts) from the first frame, though
    // neither has arrived: both are part of every material's shader, and each arriving later would have every material
    // in the house compiled again.
    this.scene.fog = this.fog
    this.lampStandIn.target.position.set(0, -1, 0)
    this.scene.add(this.lampStandIn, this.lampStandIn.target)
    // Shader errors are looked for while developing; in a built page looking would wait on every program's link.
    renderer.debug.checkShaderErrors = !!import.meta.env.DEV
    this.parallel = renderer.extensions.has('KHR_parallel_shader_compile')
    this.pmrem = new PMREMGenerator(renderer)
    // Until the room itself has been photographed, light it with a neutral one.
    this.env = this.pmrem.fromScene(new RoomEnvironment(), 0.04)
    this.scene.environment = this.env.texture
    this.scene.environmentIntensity = 0.3

    this.camera = new PerspectiveCamera(36, 1, 0.05, 3000)
    this.camera.position.set(1.25, 1.3, 2.75)
    const c = this.controls = new OrbitControls(this.camera, renderer.domElement)
    c.enableDamping = true
    c.dampingFactor = 0.08
    // Left drag turns the view, right or middle drag slides it, the wheel leans in.
    c.enablePan = true
    c.screenSpacePanning = true
    c.panSpeed = 0.8
    c.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.PAN }
    c.touches = { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN }
    c.minDistance = 0.9
    c.maxDistance = 6.6
    c.minPolarAngle = 0.1 * Math.PI
    c.maxPolarAngle = 0.56 * Math.PI
    c.rotateSpeed = 0.6
    c.zoomSpeed = 0.7
    c.autoRotate = true
    c.autoRotateSpeed = 0.25
    c.target.set(0, 0.7, 0)
    c.addEventListener('start', this.onOrbit)

    performance.mark('bonsai:renderer')
    this.room = buildRoom(7, this.assets.uniforms)
    performance.mark('bonsai:room')
    this.house = new House(this.room)
    this.can = new WateringCan(CAN_REST, dropTexture())
    this.thumbs = new Thumbnailer(renderer, this.assets)
    this.perf = new Perf(renderer, this.scene, () => ({ shadowEvery: this.shadowEvery, targets: [this.env, ...this.post.targets(), ...(this.skyEnv?.targets() ?? [])] }))
    this.scene.add(this.room.group, this.kit.hand, this.kit.roll, this.kit.sawdust, this.marker, this.can.group, this.can.spray)
    // The rings: a thin line, a little lighter than what it lies on, never blinking.
    const ring = new RingGeometry(0.93, 1, 56)
    ring.rotateX(-Math.PI / 2)
    this.rings = new InstancedMesh(ring, new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), SPOTS.length)
    this.rings.count = 0
    this.rings.frustumCulled = false
    this.rings.renderOrder = 2
    this.rings.raycast = () => {}
    this.scene.add(this.rings)
    this.scene.add(this.treeSnow.group)
    this.collection = new Collection({ assets: this.assets, kit: this.room.kit, blob: this.room.blob, release: (t) => { this.treeSnow.forget(t) } })
    this.scene.add(this.collection.group)

    const el = renderer.domElement
    el.addEventListener('pointermove', this.onMove)
    el.addEventListener('pointerdown', this.onDown, { capture: true })
    el.addEventListener('pointerup', this.onUp)
    el.addEventListener('pointercancel', this.onUp)
    el.addEventListener('pointerleave', this.onLeave)
    el.addEventListener('pointerdown', this.onAskDown)
    el.addEventListener('pointerup', this.onAskUp)
    el.addEventListener('pointermove', this.onAskMove)
    el.addEventListener('pointercancel', this.onAskCancel)
    el.addEventListener('contextmenu', this.onContext)
    document.addEventListener('visibilitychange', this.onVisibility)
    window.addEventListener('pagehide', this.onHide)

    this.weather.settle(0, this.state.hour)
    this.applySky()
    performance.mark('bonsai:rest-of-room')
    // The room's shaders link in the background while the trees are grown.
    this.roomCompiled = this.compile([this.scene])
    this.restore(saved)
    performance.mark('bonsai:trees')
    // Rain and snow round the eye: at once if the garden opens on wet weather, otherwise the first thing built after.
    { const look = this.sky.look; if (look.rain > 0 || look.snow > 0 || this.sky.wet > 0) { this.addPrecip() } }
    this.resize()
    this.frameAll(false)
    // A new garden opens on the tree in the middle of the table.
    if (!saved) { this.present(false) }
  }

  // ------------------------------------------------------------ after the first frame

  /**
   * Run the work left after the first frame, a step at a time: the first job
   * that is not waiting takes steps until a few milliseconds have gone, then
   * the page draws its frames before the next pump. A step that yields a
   * promise (a module loading, shaders compiling) lets the jobs after it go
   * on meanwhile, and its own job resumes when the promise settles.
   */
  private pump = () => {
    this.pumpTimer = 0
    if (this.disposed) { return }
    const t0 = performance.now()
    const scheduling = (navigator as Navigator & { scheduling?: { isInputPending?: () => boolean } }).scheduling
    while (performance.now() - t0 < (this.hurry ? HURRY_BUDGET : STEP_BUDGET)) {
      // A hand on the controls is answered before the next step.
      if (scheduling?.isInputPending?.()) { break }
      const job = this.work.find(j => !j.waiting)
      if (!job) { break }
      const t = performance.now()
      const r = job.steps.next()
      // A step long enough to be felt is named in the page's timeline, for the load probe.
      job.n++
      if (performance.now() - t > 16) { performance.measure(`bonsai:${job.name}:${job.n}`, { start: t }) }
      if (r.done) { this.work.splice(this.work.indexOf(job), 1); performance.mark(`bonsai:${job.name}-done`); continue }
      if (r.value) {
        job.waiting = true
        void r.value.catch(() => {}).then(() => { job.waiting = false; this.schedule() })
      }
    }
    // A step that ran over (a slow machine) is followed by a frame before the next.
    if (this.work.some(j => !j.waiting)) { this.schedule(performance.now() - t0 > 2 * (this.hurry ? HURRY_BUDGET : STEP_BUDGET)) }
  }

  private schedule (afterFrame = false) {
    if (this.pumpTimer || this.disposed) { return }
    if (!afterFrame) { this.pumpTimer = window.setTimeout(this.pump, 0); return }
    // After the next frame is drawn, or a tenth of a second where none is (a hidden page).
    let gone = false
    const go = () => { if (gone || this.disposed) { return } gone = true; window.clearTimeout(t); this.pumpTimer = window.setTimeout(this.pump, 0) }
    const t = window.setTimeout(go, 100)
    this.pumpTimer = t
    requestAnimationFrame(go)
  }

  /**
   * Compile the shaders of `parts` (in the scene or not yet in it) as the
   * main pass will draw them: into the picture's own target, with the scene's
   * lights, fog and environment, hidden things included. The programs link in
   * the background where the browser can; resolves when every one is linked.
   */
  private compile (parts: Object3D[]): Promise<unknown> {
    const r = this.renderer
    // A mesh with no vertices (the stand-ins "What is this?" answers with, road.ts) can share a drawn mesh's material.
    // Compiled for it, the material would be left on the program for a mesh without normals (flat shading), and three
    // keeps that program when the drawn mesh comes to be drawn: its faces then light the room's photograph with NaN.
    const blank: Array<[Mesh, Mesh['material']]> = []
    for (const p of parts) {
      p.traverse((o) => { const m = o as Mesh; if (m.isMesh && m.material && !m.geometry?.getAttribute('position')) { blank.push([m, m.material]) } })
    }
    for (const [m] of blank) { (m as { material: unknown }).material = null }
    const was = r.getRenderTarget()
    r.setRenderTarget(this.post.targets()[0] ?? null)
    // Without KHR_parallel_shader_compile, asking whether a program is linked waits for it: the programs are only
    // started here, and each links where it is first drawn, as it would have anyway.
    const all = this.parallel
      ? parts.map(o => r.compileAsync(o, this.camera, this.scene).catch(() => {}))
      : parts.map((o) => { r.compile(o, this.camera, this.scene); return Promise.resolve() })
    r.setRenderTarget(was)
    for (const [m, mat] of blank) { m.material = mat }
    return Promise.all(all)
  }

  /** The rain and snow round the eye (precip.ts), into the scene. */
  private addPrecip () {
    if (this.precip || this.disposed) { return }
    this.precip = buildPrecip(91)
    this.scene.add(this.precip.group)
    this.stepPrecip()
  }

  /** The rain and snow for this moment: what falls, and which of its parts are shown (none is drawn before this has run once). */
  private stepPrecip () {
    const look = this.sky.look
    this.precip?.update(this.camera, { rain: look.rain, snow: look.snow, wind: look.wind, light: this.sky.light, time: this.clock, px: this.filming?.size[1] }, this.sky.wet)
  }

  /** The rain and snow, when the garden opened dry: compiled, then put in the scene. */
  private * precipJob (): Generator<Promise<unknown> | undefined> {
    if (this.precip) { return }
    const p = buildPrecip(91)
    yield this.compile([p.group])
    if (this.disposed || this.precip) { p.dispose(); return }
    this.precip = p
    this.scene.add(p.group)
    this.stepPrecip()
  }

  /**
   * Places of the house as they are built: each is compiled before the next
   * step puts it in the house. Not begun until `after` (the wing waits for
   * the first pass, whose steps it would otherwise take while they compile).
   */
  private * placesJob (places: Generator<Object3D[]>, after = () => true): Generator<Promise<unknown> | undefined> {
    while (!after()) { yield new Promise(resolve => setTimeout(resolve, 50)) }
    for (;;) {
      const r = places.next()
      if (r.done || this.disposed) { return }
      yield r.value.length ? this.compile(r.value) : undefined
    }
  }

  /** The valley round the house, a part at a time; compiled before it is put in the scene, then the vehicles. */
  private * landJob (): Generator<Promise<unknown> | undefined> {
    const got: { mods?: [typeof import('./land'), typeof import('./drive')] } = {}
    yield Promise.all([import('./land'), import('./drive')]).then((m) => { got.mods = m })
    if (!got.mods || this.disposed) { return }
    const [{ landSteps }, { Drive }] = got.mods
    const season = this.state.season
    const steps = landSteps(31, this.assets, this.fog, season)
    let r = steps.next()
    while (!r.done) { yield; r = steps.next() }
    const land = r.value
    if (this.state.season !== season) { land.setSeason(this.state.season) }
    land.setSky(this.sky)
    yield * this.compileParts(land.group, 2, false)
    if (this.disposed) { land.dispose(); return }
    this.land = land
    // The headlamps' own light takes the stand-in's place in the same frame.
    this.lampStandIn.removeFromParent(); this.lampStandIn.target.removeFromParent()
    this.drive = new Drive({
      scene: this.scene, camera: this.camera, audio: this.audio, vehicles: land.vehicles,
      canStand: (x, z) => { const f = floorAt(x, z); return !!f && f.surface !== 'water' && this.clear(x, z, f.y) }
    })
    this.drive.place(this.savedCars)
    this.scene.add(land.group)
    // The open sky, photographed for the light outdoors, is the land's own dome.
    const dome = land.group.children.find(o => o.userData.info === 'sky')
    if (dome) { this.skyEnv = new SkyEnv(this.pmrem); this.skyEnv.setSky(dome) }
    // The painted distance behind the garden gives way to the real one.
    this.room.group.traverse((o) => {
      if (o.userData.far) { o.visible = false }
      // Glass that refracts what is behind it makes the renderer draw the scene twice.
      const m = (o as Mesh).material as { transmission?: number } | undefined
      if (m && typeof m.transmission === 'number' && m.transmission > 0 && !this.glass.some(x => x.mat === m)) { this.glass.push({ mat: m as { transmission: number }, was: m.transmission }) }
    })
    this.hurry = false
    if (this.wantAerial) { this.wantAerial = false; if (!this.state.walk && !this.drive?.car && !this.filming) { this.viewAerial() } }
  }

  /**
   * Last, once the garden's own trees are all built: everything in the scene
   * compiled, a part at a time, hidden things too (the full trees kept for
   * someone on foot, levels of detail, the vehicles' cabins), so that nothing
   * is compiled in the frame it first comes into view.
   */
  private * restJob (): Generator<Promise<unknown> | undefined> {
    while (!this.collection.ready || !this.land || this.work.length > 1) { yield new Promise(resolve => setTimeout(resolve, 100)) }
    yield * this.compileParts(this.scene, 3)
  }

  /**
   * Compile what is under `root` a part at a time (its children, theirs, to
   * `depth`): working out which shader each thing needs is itself some
   * milliseconds for the larger parts. Resolved when all are linked. With
   * `gently`, a part that needed new shaders is waited on before the next,
   * so the card is not handed a flood of them while frames are being drawn
   * (for what is already on show); otherwise all go at once, sooner.
   */
  private * compileParts (root: Object3D, depth: number, gently = true): Generator<Promise<unknown> | undefined> {
    const parts: Object3D[] = []
    const split = (o: Object3D, d: number) => { if (d > 0 && o.children.length > 1) { for (const c of o.children) { split(c, d - 1) } } else { parts.push(o) } }
    split(root, depth)
    const all: Array<Promise<unknown>> = []
    for (const o of parts) {
      const had = this.renderer.info.programs?.length ?? 0
      const ready = this.compile([o])
      all.push(ready)
      yield gently && (this.renderer.info.programs?.length ?? 0) > had ? ready : undefined
    }
    yield Promise.all(all)
  }

  /** Build the second pass (the wing, the court, the yard) now, if it is not built, and compile what it made. */
  private buildWing () {
    if (this.disposed || this.house.wingBuilt) { return }
    // What casts outside is settled on the first pass before the wing stands (as when the wing came later): the wing's
    // own things do not cast into the sun's map, or its rooms are darker than they are.
    this.house.build()
    if (this.castHouse()) { this.castersStale = true }
    void this.compile(this.house.buildWing())
  }

  /** The gardens and the house outside made to cast, once the first pass is built; whether it was done now. */
  private castHouse () {
    if (this.castDone.house || !this.house.built || !this.house.garden) { return false }
    this.castDone.house = true
    castIn(this.room.zones.south)
    // Out in the gardens only what stands knee-high or more casts (stones, lanterns, shrubs, fences): the contact shade does the rest.
    castIn(this.house.garden.group.parent ?? this.house.garden.group, 1.2)
    return true
  }

  // ------------------------------------------------------------ the collection

  private restore (d: SaveData | null) {
    const s = this.state
    this.savedCars = d?.cars ?? null
    if (this.drive && d?.cars) { this.drive.place(d.cars) }
    if (d) {
      this.dayF = d.day; s.day = Math.floor(d.day); s.season = seasonOf(s.day)
      s.speed = d.speed; s.tidied = d.tidied
      s.schedule = { ...defaultSchedule(), ...d.schedule }
      s.settings = { ...defaultSettings(), ...d.settings }
      this.nextId = d.nextId
      s.hour = typeof d.hour === 'number' ? d.hour : 10.5
      s.weather = this.weather.choice = d.weather ?? 'auto'
      this.weather.settle(this.dayF, s.hour)
      this.applySky()
      for (const t of d.trees) {
        try { this.adopt(t) } catch (e) { console.error('A saved tree could not be restored', e) }
      }
      s.focus = this.trees.some(t => t.id === d.focus) ? d.focus : -1
      this.collection.setTaken(d.taken ?? [])
      if (typeof d.wallPhoto === 'number' && d.wallPhoto >= 0) { void this.hangPhoto(d.wallPhoto) }
    } else {
      // A new garden looks after itself until its owner decides otherwise.
      s.schedule = { ...defaultSchedule(), water: 'dry', feed: 'days', feedEvery: 40 }
    }
    if (!this.trees.length) {
      this.plantStarters()
      s.focus = this.table()[1]?.id ?? -1
    }
    this.collection.setSeason(s.season)
    this.applySettings()
    this.layout(false)
    if (!this.spec(s.focus)) { s.focus = (this.table()[0] ?? this.trees[0])?.id ?? -1 }
    this.pushState()
  }

  private plantStarters () {
    for (const t of STARTERS) { this.adopt(this.fresh(t.species, t.style, `${t.where}:${t.slot}`, t.seed)) }
  }

  /** Give every tree away and begin again with the nine the garden starts with, on the first day of spring. */
  startOver () {
    this.carry = null; this.aimAt = null; this.state.carrying = -1
    for (const t of this.trees) { t.dispose() }
    this.trees = []
    this.undos = []
    this.hover = null
    for (const p of this.pieces) { this.disposePiece(p) }
    this.pieces = []
    const s = this.state
    this.dayF = 0; s.day = 0; s.season = seasonOf(0); s.cuts = 0; s.tidied = 0; s.events = []
    this.applySeason()
    this.collection.reset()
    this.plantStarters()
    this.layout(false)
    s.focus = this.table()[1]?.id ?? -1
    this.showHover()
    this.present(false)
    void this.save()
    this.pushState()
  }

  /** Bring the camera round to the tree in focus. */
  lookAtFocus () { if (this.spec(this.state.focus)) { this.setFocus(this.state.focus, true) } }

  /**
   * The view the garden opens on: the tree in focus seen whole, a little from
   * the left and a little from above, with the alcove behind it.
   */
  present (glide: boolean) {
    const spec = this.spec(this.state.focus)
    if (!spec) { return }
    this.controls.autoRotate = false
    this.camTree = spec.id
    if (this.away(spec)) { this.viewAway(spec, glide); return }
    const target = spec.mid(new Vector3())
    target.y += 0.08
    const az = 0.42; const polar = 1.3; const dist = 3.35
    const pos = new Vector3(target.x + dist * Math.sin(polar) * Math.sin(az), target.y + dist * Math.cos(polar), target.z + dist * Math.sin(polar) * Math.cos(az))
    this.goTo(target, pos, null, glide)
  }

  private pickStyle (species: SpeciesId, seed: number): StyleId {
    const r = makeRng(seed ^ 0x9e3779b9)
    const w = SPECIES[species].styles
    const ids = Object.keys(w) as StyleId[]
    let total = 0
    for (const id of ids) { total += w[id] as number }
    let roll = r() * total
    for (const id of ids) { roll -= w[id] as number; if (roll <= 0) { return id } }
    return ids[0] as StyleId
  }

  /** The style a species would choose for itself with this seed. */
  styleFor (species: SpeciesId, style: StyleId | 'random', seed: number): StyleId {
    return style === 'random' ? this.pickStyle(species, seed) : style
  }

  private fresh (species: SpeciesId, style: StyleId | 'random', spot: string, seed = newSeed()): SpecimenData {
    const care = newCare()
    care.lastWater = care.lastFeed = this.state.day
    return { id: this.nextId++, species, style: this.styleFor(species, style, seed), seed, yaw: 0, spot, care, cuts: 0, born: this.state.day }
  }

  private adopt (d: SpecimenData): Specimen {
    // A spot this version does not know is read as the shelf's first; `layout` finds it room.
    const at = parseSpot(d.spot)
    const spec = new Specimen(this.assets, { ...d, spot: `${at.place}:${at.slot}` }, this.state.season, this.room.blob)
    this.trees.push(spec)
    this.scene.add(spec.group)
    return spec
  }

  private spec (id: number) { return this.trees.find(t => t.id === id) }
  /** The trees on the table, left to right. One being carried is not on it. */
  private table () { return this.trees.filter(t => t.where === 'table' && t !== this.carry?.spec).sort((a, b) => a.slot - b.slot) }

  /**
   * Put every tree where it belongs. `sides` says which way a tree's path
   * should bow, so that two changing places go round each other.
   */
  private layout (animate: boolean, sides?: Map<Specimen, number>, ease?: { spec: Specimen, dur: number }) {
    // Two trees on one spot (from an old or edited save): the second finds the next free one.
    const taken = new Set<string>()
    for (const t of this.trees) {
      if (t.where === 'table' || t === this.carry?.spec) { continue }
      let sp = spotAt(t.where, t.slot)
      if (!sp || taken.has(sp.id)) { sp = SPOTS.find(o => o.place !== 'table' && !taken.has(o.id) && !this.trees.some(u => u !== t && u.where === o.place && u.slot === o.slot)) }
      if (!sp) { t.where = 'table'; t.slot = 99; continue }
      t.where = sp.place; t.slot = sp.slot
      taken.add(sp.id)
    }
    const put = (t: Specimen, pos: Vector3, face: number, zone: string) => {
      const side = sides?.get(t) ?? 0
      // A tree going to another part of the house does not pass through the walls: it is simply there.
      const near = zoneAt(t.group.position.x, t.group.position.z, 'zashiki') === zone
      if (ease?.spec === t) {
        t.place(pos, ease.dur > 0, 0, 0.12, 0, ease.dur)
      } else {
        t.place(pos, animate && near, side, side ? 0.3 : 0)
      }
      t.setFace(face, (animate || ease?.spec === t) && near)
    }
    const all = [...this.table()]
    all.forEach((t, i) => { t.slot = i; put(t, tableSpot(i, all.length), 0, 'zashiki') })
    for (const t of this.trees) {
      if (t.where === 'table' || t === this.carry?.spec) { continue }
      const sp = spotAt(t.where, t.slot) as Spot
      put(t, sp.at, sp.face, sp.zone)
    }
    this.room.setAlcoveTree(this.trees.some(t => t.where === 'toko' && t !== this.carry?.spec))
    this.state.onTable = all.length
    this.worldDirty = true
    this.saveSoon()
  }

  /** Whether a tree stands somewhere other than the table and the shelf. */
  private away (t: Specimen) { return t.where !== 'table' && t.where !== 'shelf' }

  /** The spot a tree stands on. On the table, the one its number names (the layout spreads them out). */
  private spotOf (t: Specimen): Spot { return spotAt(t.where, Math.min(t.slot, MAX_TABLE - 1)) ?? SPOTS[MAX_TABLE] as Spot }

  /** Whether a stand of this tree's size fits a spot. */
  private fits (sp: Spot, t: Specimen) { return Math.max(t.pot.stand.hx, t.pot.stand.hz) <= sp.size + 1e-6 }

  /** Whether a spot has room, not counting `except` (the tree that would go there). The table has room while it holds fewer than three. */
  private spotFree (sp: Spot, except?: Specimen): boolean {
    if (sp.place === 'table') { return this.trees.filter(t => t.where === 'table' && t !== except && t !== this.carry?.spec).length < MAX_TABLE }
    return !this.trees.some(t => t !== except && t.where === sp.place && t.slot === sp.slot) && !this.collection.holds(sp.id)
  }

  /** The first spot in a place where this tree could go now, or null. */
  private freeSpot (place: PlaceId, t: Specimen): Spot | null {
    return spotsOf(place).find(sp => this.fits(sp, t) && this.spotFree(sp, t)) ?? null
  }

  /** The places a tree could be sent to now: each has room for it, and it is not there already. */
  freePlaces (id: number): PlaceId[] {
    const t = this.spec(id)
    if (!t || t === this.carry?.spec) { return [] }
    return PLACES.filter(p => p !== t.where && this.freeSpot(p, t) !== null)
  }

  /**
   * Send a tree to a place, from the table view: it goes the way trees go
   * between the table and the shelf, and nobody has to walk.
   */
  sendTree (id: number, place: PlaceId) {
    const t = this.spec(id)
    if (!t || t.moving || t === this.carry?.spec || t.where === place) { return }
    if (place === 'table' || place === 'shelf') { this.moveTree(id, place); return }
    const sp = this.freeSpot(place, t)
    if (!sp) { return }
    const wasTable = t.where === 'table'
    t.where = sp.place; t.slot = sp.slot
    if (wasTable) { t.stale = true }
    if (this.camTree === id) { this.camTree = -1 }
    this.audio.start(); this.audio.slide()
    this.layout(true, new Map([[t, 1]]))
    this.log('sent', { species: t.speciesId, place })
    this.pushState()
  }

  private freeShelf (): number {
    for (let i = 0; i < SHELF.length; i++) {
      if (!this.trees.some(t => t.where === 'shelf' && t.slot === i)) { return i }
    }
    return -1
  }

  /** Grow a new tree. It goes on the table if there is room, otherwise on the shelf. */
  addTree (opts: { species?: SpeciesId, style?: StyleId | 'random', seed?: number }): boolean {
    if (this.trees.length >= MAX_TREES) { this.log('full'); return false }
    const onTable = this.table().length < MAX_TABLE
    const d = this.fresh(opts.species ?? 'pine', opts.style ?? 'random', onTable ? 'table:99' : `shelf:${this.freeShelf()}`, opts.seed)
    const spec = this.adopt(d)
    // It is carried in from the alcove side.
    spec.group.position.set(-3.5, 0.2, -3.2)
    this.layout(true, new Map([[spec, 1]]))
    this.audio.slide()
    this.state.focus = spec.id
    if (onTable) { this.frameAll(true) }
    this.log(onTable ? 'grew' : 'toShelf', { species: d.species })
    this.pushState()
    return true
  }

  removeTree (id: number) {
    const spec = this.spec(id)
    if (!spec) { return }
    this.trees = this.trees.filter(t => t !== spec)
    this.undos = this.undos.filter(u => u.spec !== spec)
    if (this.hover && 'spec' in this.hover && this.hover.spec === spec) { this.hover = null; this.showHover() }
    this.log('gave', { species: spec.speciesId })
    spec.dispose()
    this.layout(true)
    if (this.state.focus === id) { this.state.focus = (this.table()[0] ?? this.trees[0])?.id ?? -1 }
    this.pushState()
  }

  /** Carry a tree to the table or the shelf, from wherever it stands. */
  moveTree (id: number, to: 'table' | 'shelf') {
    const spec = this.spec(id)
    if (!spec || spec.where === to || spec.moving || spec === this.carry?.spec) { return }
    const sides = new Map<Specimen, number>([[spec, 1]])
    if (to === 'shelf') {
      const slot = this.freeShelf()
      if (slot < 0) { this.log('shelfFull'); return }
      spec.where = 'shelf'; spec.slot = slot
      if (this.state.focus === id) { this.state.focus = this.table()[0]?.id ?? id }
    } else {
      const table = this.table()
      if (table.length >= MAX_TABLE) {
        // The table is full: the tree being worked on changes places with it,
        // each going round the other.
        const out = this.spec(this.state.focus)?.where === 'table' ? this.spec(this.state.focus) as Specimen : table[table.length - 1] as Specimen
        out.where = spec.where; const s = spec.slot; spec.slot = out.slot; out.slot = s
        // It takes the other's place, if its stand fits there; otherwise the shelf.
        const there = spotAt(out.where, out.slot)
        if (there && !this.fits(there, out)) { const free = this.freeShelf(); if (free >= 0) { out.where = 'shelf'; out.slot = free } }
        out.stale = true
        sides.set(out, 1)
      } else {
        spec.slot = 99
      }
      spec.where = 'table'
      this.state.focus = id
    }
    spec.stale = true
    this.audio.start(); this.audio.slide()
    this.layout(true, sides)
    this.log(to === 'table' ? 'toTable' : 'toShelfMove', { species: spec.speciesId })
    this.pushState()
  }

  /** Move a tree one place along the table, changing places with its neighbour. */
  shiftOnTable (id: number, by: number) {
    const table = this.table()
    const i = table.findIndex(t => t.id === id)
    const j = i + by
    if (i < 0 || j < 0 || j >= table.length) { return }
    const a = table[i] as Specimen; const b = table[j] as Specimen
    if (a.moving || b.moving) { return }
    a.slot = j; b.slot = i
    this.audio.start(); this.audio.slide()
    // Both bow to their own left, which puts one in front and one behind.
    this.layout(true, new Map([[a, 1], [b, 1]]))
    this.pushState()
  }

  /** Make a tree the one the meters describe; optionally turn the camera to it. */
  setFocus (id: number, look: boolean) {
    const spec = this.spec(id)
    if (!spec) { return }
    this.state.focus = id
    if (look && spec !== this.carry?.spec) {
      this.controls.autoRotate = false
      if (this.away(spec)) {
        this.viewAway(spec, true)
      } else {
        this.camTree = id
        const target = spec.mid(new Vector3())
        if (spec.where === 'shelf') {
          this.goTo(target, new Vector3(target.x - 0.9, target.y + 0.9, target.z + 3.6))
        } else {
          const off = this.viewSpot ? new Vector3(0.9, 0.9, 2.4) : this.camera.position.clone().sub(this.controls.target)
          this.goTo(target, target.clone().add(off.setLength(2.7)))
        }
      }
      this.worldDirty = true
    }
    this.pushState()
  }

  /**
   * Go and look at a tree that stands elsewhere in the house: from the side
   * it is meant to be seen from, far enough off to see it whole, circling it
   * only on that side so the walls stay behind the camera.
   */
  private viewAway (spec: Specimen, glide: boolean) {
    const sp = this.spotOf(spec)
    this.camTree = spec.id
    const target = spec.mid(new Vector3())
    target.y += 0.05
    const dist = clamp(spec.radius * 3.8, 2.4, 4.0)
    const polar = 1.22
    const pos = new Vector3(target.x + dist * Math.sin(polar) * Math.sin(sp.face), target.y + dist * Math.cos(polar), target.z + dist * Math.sin(polar) * Math.cos(sp.face))
    this.goTo(target, pos, sp.zone === 'zashiki' ? null : sp, glide)
  }

  /**
   * Send the camera to look at `target` from `pos`. Looking at a tree that
   * stands outside the bonsai room, `spot` keeps it on that tree's side.
   * Between two parts of the house the camera cuts rather than flying
   * through a wall.
   */
  private goTo (target: Vector3, pos: Vector3 | null, spot: Spot | null = null, glide = true) {
    this.viewSpot = spot
    const c = this.controls
    c.minAzimuthAngle = spot ? spot.face - 1.25 : -Infinity
    c.maxAzimuthAngle = spot ? spot.face + 1.25 : Infinity
    const p = this.camera.position
    const from = zoneAt(p.x, p.z, this.house.here)
    const cut = !!pos && zoneAt(pos.x, pos.z, from) !== from
    if (glide && !cut) { this.camGoal = { target, pos }; return }
    this.camGoal = null
    c.target.copy(target)
    if (pos) { p.copy(pos) }
    c.update()
  }

  /** Look at the nth tree: 1 to 3 across the table, then the shelf, then the rest of the house. */
  focusNumber (n: number) {
    const rank = (t: Specimen) => PLACES.indexOf(t.where) * 100 + t.slot
    const order = [...this.table(), ...this.trees.filter(t => t.where !== 'table').sort((a, b) => rank(a) - rank(b))]
    const t = order[n - 1]
    if (t) { this.setFocus(t.id, true) }
  }

  /** Stand back far enough to see everything on the table. */
  frameAll (animate: boolean) {
    this.camTree = -1
    const table = this.table()
    const n = Math.max(1, table.length)
    let y = 0.7
    if (table.length) {
      y = 0
      for (const t of table) { y += t.pot.baseY + t.centre.y }
      y /= table.length
    }
    const target = new Vector3(0, y, -0.2)
    const dist = [3.0, 4.1, 5.2][n - 1] as number
    // Coming back from elsewhere in the house, the table is seen from the front.
    const off = (this.viewSpot ? new Vector3(0.6, 0.55, 1) : this.camera.position.clone().sub(this.controls.target)).setLength(dist)
    this.goTo(target, target.clone().add(off), null, animate)
  }

  /** Turn to look at the shelf, or out at the garden. */
  viewShelf () {
    this.camTree = -1
    this.controls.autoRotate = false
    this.goTo(new Vector3(2.6, 0.75, -3.7), new Vector3(1.2, 1.9, 2.4))
  }

  viewGarden () {
    this.camTree = -1
    this.controls.autoRotate = false
    // Stand at the near corner of the table, clear of the trees on it, and look out.
    this.goTo(new Vector3(-4.6, 0.5, -0.6), new Vector3(-1.2, 1.3, 1.6))
  }

  /** Rise out through the open screens and circle slowly over the house and its valley. */
  viewAerial () {
    if (this.state.aerial) { return }
    if (!this.land) { this.hurry = this.wantAerial = true; return }
    if (this.state.walk) { this.setWalk(false) }
    const goal = this.camGoal
    this.below = { target: (goal?.target ?? this.controls.target).clone(), pos: (goal?.pos ?? this.camera.position).clone(), spot: this.viewSpot, tree: this.camTree }
    this.state.aerial = true
    this.camTree = -1
    this.camGoal = null
    this.hover = null; this.showHover()
    this.kit.hold(false)
    const from = this.camera.position.clone()
    const end = AERIAL.end.clone()
    // Out low under the eaves over the dry garden first, then up and round behind the house.
    this.aerialTarget.copy(AERIAL.house)
    this.flight = { t: 0, up: true, from: this.controls.target.clone(), to: this.aerialAim(end), pts: [from, new Vector3(-34, -14, -2), new Vector3(-110, 110, 40), end] }
    this.controls.enabled = false
    this.controls.autoRotate = false
    this.setAerialLook(true)
    this.pushState()
  }

  /** Come back down to the view the camera went up from. With `fly`, by the way it went up. */
  leaveAerial (fly = true) {
    if (!this.state.aerial) { return }
    if (fly) {
      const back = this.below ?? this.tableView()
      this.flight = { t: 0, up: false, from: this.controls.target.clone(), to: back.target, pts: [this.camera.position.clone(), new Vector3(-70, 140, -40), new Vector3(-34, -14, -2), back.pos] }
      this.controls.enabled = false
      this.controls.autoRotate = false
      return
    }
    this.flight = null
    this.landed()
  }

  /** Where the camera stands to see the whole table. */
  private tableView () {
    const target = new Vector3(0, 0.6, -0.2)
    return { target, pos: new Vector3(1.6, 2.1, 3.6) }
  }

  private landed () {
    this.state.aerial = false
    this.setAerialLook(false)
    this.controls.enabled = !this.state.walk
    const b = this.below
    this.below = null
    if (b) { this.goTo(b.target, b.pos, b.spot, false); this.camTree = b.tree } else { this.frameAll(false) }
    this.pushState()
  }

  /** The orbit's limits, the lens, and what is drawn, from above or in the room. */
  private setAerialLook (on: boolean) {
    const c = this.controls
    // Near enough that the house is the subject, far enough to see it in its valley.
    c.minDistance = on ? 110 : 0.9
    c.maxDistance = on ? 300 : 6.6
    // Oblique from above, never straight down and never so low the trees fill the picture.
    c.minPolarAngle = on ? 0.3 * Math.PI : 0.1 * Math.PI
    c.maxPolarAngle = on ? 0.4 * Math.PI : 0.56 * Math.PI
    c.enablePan = !on
    c.autoRotateSpeed = on ? 0.18 : 0.25
    c.zoomSpeed = on ? 1 : 0.7
    this.camera.near = on ? 0.5 : 0.05
    this.camera.updateProjectionMatrix()
    // The bonsai and the things on the table are not seen from up here.
    for (const t of this.trees) { t.group.visible = !on }
    for (const p of this.pieces) { p.group.visible = !on }
    for (const o of [this.kit.hand, this.kit.roll, this.kit.sawdust, this.can.group, this.can.spray]) { o.visible = !on }
    // The cut marker comes back with the next branch pointed at, not before.
    this.marker.visible = false
  }

  private stepFlight (dt: number) {
    const f = this.flight
    if (!f) { return }
    f.t = Math.min(1, f.t + dt / 4.2)
    const e = f.t * f.t * (3 - 2 * f.t)
    const [a, b, c, d] = f.pts as [Vector3, Vector3, Vector3, Vector3]
    const u = 1 - e
    this.camera.position.set(0, 0, 0)
      .addScaledVector(a, u * u * u).addScaledVector(b, 3 * u * u * e).addScaledVector(c, 3 * u * e * e).addScaledVector(d, e * e * e)
    // Look ahead early on, then settle on the house (or the table).
    const look = smoothstep(0.15, 0.75, e)
    this.controls.target.lerpVectors(f.from, f.to, look)
    this.camera.lookAt(this.controls.target)
    if (f.t >= 1) {
      this.flight = null
      if (f.up) {
        this.controls.enabled = true
        this.controls.autoRotate = true
        this.controls.update()
      } else {
        this.landed()
      }
    }
  }

  rotate (id: number, by: number) {
    const spec = this.spec(id)
    if (!spec) { return }
    spec.setYaw(spec.yaw + by)
    this.worldDirty = true
    this.saveSoon()
  }

  // ------------------------------------------------------------ public controls

  /** Set the hour of the day (0..24). */
  setHour (h: number) {
    this.state.hour = clamp(h, 0, 24)
    this.applySky()
    this.saveSoon()
  }

  /** Choose the weather, or 'auto' to let it come by itself. It changes over a minute or so. */
  setWeather (w: WeatherChoice) {
    this.state.weather = this.weather.choice = w
    this.applySky()
    this.saveSoon()
    this.pushState()
  }

  /** The weather moves on, and the sky is handed to everything it lights. */
  private stepSky (dt: number) {
    this.weather.step(dt, this.dayF, this.state.hour, this.sky.light)
    this.skyTimer += dt
    // Five times a second is plenty for light that changes over a minute.
    if (this.skyTimer > 0.2) { this.skyTimer = 0; this.applySky() }
  }

  /** Whether the screens to the garden stand open, any of them. */
  private screensOpen () {
    return this.house.doors.some(d => d.open > 0.3 && (d.plan.id === 'south' || d.plan.id === 'west'))
  }

  /** Snow on the trees outside, built while it falls and melting with the snow on the ground. */
  private stepTreeSnow (dt: number) {
    const sky = this.sky
    // The collection's trees take snow only while they are drawn full; the cheap ones carry it in their material.
    const full = this.collection.fullTrees()
    const open = new Set(full.filter(f => f.open).map(f => f.spec))
    this.treeSnow.update(dt, { falling: sky.look.snow, lying: sky.snow, sunDir: sky.sunDir, direct: sky.direct, light: sky.light, px: this.filming?.size[1] },
      [...this.trees, ...full.map(f => f.spec)], t => t !== this.carry?.spec && (t.id < 0 ? open.has(t) : this.spotOf(t).exposure.sky === 'open'), this.camera.position, this.spec(this.state.focus) ?? null)
  }

  /** Light everything from the sky as it is now. */
  private applySky () {
    const s = this.state
    const sky = this.sky = this.weather.now(this.dayF, s.hour)
    const look = sky.look
    const moon = sky.sunAlt < -4 && sky.moonAlt > 3
    this.room.setSun(sky.light)
    this.room.setSunDir(moon ? sky.moonDir : sky.sunDir, moon ? (0.25 + 0.75 * sky.moonFull) * (1 - look.grey) : sky.direct, moon)
    this.house.setSun(sky.light)
    this.collection.setWet(sky.wet)
    const u = this.assets.uniforms
    // Leaves glow with the sun behind them only when there is a sun to see.
    u.uSun.value = sky.light * (0.25 + 0.75 * sky.direct)
    u.uBreeze.value = 0.6 + look.wind * 1.4
    this.land?.setSky(sky)
    this.room.setRain(look.rain)
    this.house.garden?.setWeather(look.rain, look.wind)
    OUTSIDE.uWet.value = sky.wet
    // What is heard outside: from the room it comes through the screens, duller; from above, far off.
    const out = this.state.aerial ? 0.5 : (this.state.walk && this.house.here !== 'zashiki' && this.house.here !== 'chanoma') ? 0 : this.screensOpen() ? 0.45 : 0.85
    this.audio.setWorld({ season: s.season, hour: s.hour, rain: look.rain, snow: look.snow, wind: look.wind, inside: out })
    OUTSIDE.uSnow.value = sky.snow
    OUTSIDE.uSnowSky.value.setRGB(0.17, 0.18, 0.2).multiplyScalar(lerp(0.03, 1, sky.light))
    // What the trees get from the day: less under a grey sky.
    s.sun = 0.75 * (1 - 0.35 * look.grey - 0.1 * look.mist)
    // The room has changed: photograph it again for the reflections, shortly.
    // A film, whose light may change by the second, takes it at once and in small steps, so reflections do not jump.
    if (Math.abs(sky.light - this.envLight) > (this.filming ? 0.0015 : 0.04)) { this.envLight = sky.light; this.envTimer = this.filming ? 1e-6 : 0.35 }
  }

  setSpeed (v: number) { this.state.speed = Math.max(0, v); this.dirty = true }

  setSchedule (s: Partial<Schedule>) {
    Object.assign(this.state.schedule, s)
    this.state.schedule.waterEvery = clamp(Math.round(this.state.schedule.waterEvery), 1, 60)
    this.state.schedule.feedEvery = clamp(Math.round(this.state.schedule.feedEvery), 5, 120)
    this.saveSoon()
    this.pushState()
  }

  setSettings (s: Partial<Settings>) {
    const guide = this.state.settings.guide
    const pixels = this.state.settings.pixels
    Object.assign(this.state.settings, s)
    if (pixels !== this.state.settings.pixels) { this.resize() }
    this.applySettings(guide !== this.state.settings.guide)
    this.saveSoon()
    this.pushState()
  }

  private applySettings (redraw = true) {
    const st = this.state.settings
    this.audio.setWaterSound(st.waterSound)
    this.can.shown = st.showCan
    this.room.setTableWood(st.tableWood)
    if (this.kit.active !== st.tool) { this.kit.select(st.tool); this.kit.setOut(!this.empty) }
    if (redraw) { for (const t of this.trees) { t.stale = true } }
  }

  /** Take up a tool from the roll. Asked for the tool already in the hand, it is put down instead. */
  setTool (tool: ToolId) {
    if (this.state.settings.tool === tool) {
      if (this.empty) { this.takeUp() } else { this.putDown() }
      return
    }
    this.state.settings.tool = tool
    this.empty = false
    this.state.held = true
    this.kit.select(tool)
    // Bring it up to the eye for a moment: a new tool is looked at before it is used.
    this.showing = { t: 0, from: this.kit.slot(tool, new Vector3()) }
    this.audio.start(); this.audio.click()
    this.hover = null; this.showHover()
    this.saveSoon()
    this.pushState()
  }

  /** Put the tool back in the roll and leave the hand empty. */
  putDown () {
    if (this.empty) { return }
    this.empty = true
    this.state.held = false
    this.showing = null
    this.sawing = null; this.bending = null
    this.kit.setOut(false)
    this.audio.start(); this.audio.click()
    this.refreshHover()
    this.pushState()
  }

  /** Take the tool last used out of the roll again. */
  private takeUp () {
    if (!this.empty) { return }
    this.empty = false
    this.state.held = true
    const tool = this.state.settings.tool
    this.kit.setOut(true)
    // If it is still on its way home it is simply taken back; otherwise it is lifted and looked at, as any tool is.
    if (!this.kit.busy) { this.showing = { t: 0, from: this.kit.slot(tool, new Vector3()) } }
    this.audio.start(); this.audio.click()
    this.refreshHover()
    this.pushState()
  }

  /** Look again at what is under the pointer, after the hand has changed. */
  private refreshHover () {
    this.hover = null
    if (this.pointerInside && this.byMouse && !this.state.walk) { this.updateHover() } else { this.showHover() }
  }

  /** Hide the leaves of the tree in focus, to the eye only, or show them again. */
  setBare (on: boolean) {
    if (on === this.state.bare) { return }
    this.state.bare = on
    for (const t of this.trees) { t.setBare(on && t.id === this.state.focus) }
    this.showHover()
    this.pushState()
  }

  /** Make a pot glass to see the roots, or put it back. */
  setGlass (id: number, on: boolean) {
    const spec = this.spec(id)
    if (!spec) { return }
    spec.setGlass(on)
    this.pushState()
  }

  setMusic (on: boolean) {
    this.state.music = on
    this.audio.start()
    this.audio.setMusic(on)
  }

  setSeason (season: Season) {
    const i = ['spring', 'summer', 'autumn', 'winter'].indexOf(season)
    const year = Math.floor(this.dayF / YEAR_DAYS)
    let day = year * YEAR_DAYS + i * SEASON_DAYS
    if (day < this.state.day) { day += YEAR_DAYS }
    // The calendar jumps; the trees' own clocks for water and food jump with it.
    const skip = day - this.state.day
    for (const t of this.trees) { t.care.lastWater += skip; t.care.lastFeed += skip }
    this.dayF = day; this.state.day = day
    this.applySeason()
    this.weather.settle(day, this.state.hour)
    this.applySky()
    this.pushState()
  }

  /** Water one tree, or the one in focus. */
  water (id?: number) {
    const spec = this.spec(id ?? this.state.focus)
    if (!spec) { return }
    this.audio.start()
    if (spec.where === 'table' && spec !== this.carry?.spec && this.state.settings.waterAnim) {
      if (!this.can.busy) { this.can.pour([spec.id], this.camera) }
    } else {
      pour(spec.care, this.state.day)
      this.audio.click()
    }
    this.log('wateredOne', { species: spec.speciesId })
    this.dirty = true
  }

  /** Water every tree: the can goes round the table, the shelf is watered quietly. */
  waterAll () {
    this.audio.start()
    const table = this.table()
    for (const t of this.trees) {
      if (t.where !== 'table' || t === this.carry?.spec || !this.state.settings.waterAnim) { pour(t.care, this.state.day) }
    }
    if (this.state.settings.waterAnim && !this.can.busy) { this.can.pour(table.map(t => t.id), this.camera) }
    this.log('watered', { n: this.trees.length })
    this.dirty = true
  }

  feed (id?: number) {
    const spec = this.spec(id ?? this.state.focus)
    if (!spec) { return }
    this.audio.start(); this.audio.pat()
    feed(spec.care, this.state.day)
    spec.pot.setCakes(spec.care.cakes)
    this.log('fedOne', { species: spec.speciesId })
    this.dirty = true
    this.pushState()
  }

  feedAll () {
    this.audio.start(); this.audio.pat()
    for (const t of this.trees) { feed(t.care, this.state.day); t.pot.setCakes(t.care.cakes) }
    this.log('fed', { n: this.trees.length })
    this.dirty = true
    this.pushState()
  }

  /** Send every clipping to the basket. */
  sweep () {
    this.audio.start()
    let i = 0
    for (const p of this.pieces) {
      if (p.state !== 'free') { continue }
      p.state = 'sweep'; p.t = -i * 0.1; p.from.copy(p.body.pos); p.body.held = false
      i++
    }
    if (i) { this.log('swept', { n: i }) }
    this.undos = []
  }

  /** Put the last cutting back, if nothing has grown from the wound since. */
  undo () {
    const u = this.undos.pop()
    if (!u) { return }
    if (u.piece.state === 'free' && u.undo()) {
      this.disposePiece(u.piece)
      this.pieces = this.pieces.filter(p => p !== u.piece)
      u.spec.cuts = Math.max(0, u.spec.cuts - 1)
      u.spec.rebuild(this.state.settings.guide)
      this.worldDirty = true
      this.saveSoon()
      this.audio.click()
      this.log('undone')
    } else {
      this.log('tooLate')
    }
    this.pushState()
  }

  /** What a year under the current schedule holds for each tree. */
  outlooks (): Record<number, Outlook> {
    const out: Record<number, Outlook> = {}
    for (const t of this.trees) { out[t.id] = outlook(t.care, t.species, 0.72, t.fill, this.state.schedule, this.state.day, this.spotOf(t).exposure) }
    return out
  }

  /** Measurements of one tree. */
  info (id: number) {
    const t = this.spec(id)
    return t ? { ...t.measure(), lean: t.lean, shape: t.pot.shape, seed: t.seed } : null
  }

  /** A small picture of a tree that could be grown. */
  preview (species: SpeciesId, style: StyleId, seed: number) { return this.thumbs.preview(species, style, seed, this.state.season) }
  /** A small picture of a tree in the collection. */
  portrait (id: number, stamp: string) {
    const t = this.spec(id)
    return t ? this.thumbs.portrait(t, stamp) : Promise.resolve('')
  }

  private draw (clean: boolean) {
    const tools = [this.kit.hand.visible, this.marker.visible]
    if (clean) {
      this.kit.hand.visible = false; this.marker.visible = false
      for (const t of this.trees) { t.highlight(null) }
    }
    this.renderer.render(this.scene, this.camera)
    this.kit.hand.visible = tools[0] as boolean; this.marker.visible = tools[1] as boolean
  }

  /** Photograph the view and keep it in the photo book. Resolves to the photo's number. */
  async takePhoto (): Promise<number> {
    this.audio.start(); this.audio.shutter()
    this.draw(true)
    const canvas = this.renderer.domElement
    // Keep photographs to a sensible size however large the window is.
    const scale = Math.min(1, 1600 / canvas.width)
    const out = document.createElement('canvas')
    out.width = Math.round(canvas.width * scale); out.height = Math.round(canvas.height * scale)
    ;(out.getContext('2d') as CanvasRenderingContext2D).drawImage(canvas, 0, 0, out.width, out.height)
    const blob = await new Promise<Blob | null>(resolve => out.toBlob(resolve, 'image/jpeg', 0.9))
    if (!blob) { return -1 }
    const f = this.spec(this.state.focus)
    const id = await addPhoto({ at: Date.now(), day: this.state.day, title: f ? f.speciesId : '', blob })
    this.log(id >= 0 ? 'photo' : 'photoFailed')
    return id
  }

  /** Hang a photograph from the book in the frame on the wall; -1 takes it down. */
  async hangPhoto (id: number) {
    this.state.wallPhoto = id
    if (id < 0) { this.room.setWallPhoto(null); this.saveSoon(); this.pushState(); return }
    const p = await getPhoto(id)
    if (!p || this.disposed) { this.state.wallPhoto = -1; return }
    const bitmap = await createImageBitmap(p.blob)
    // Crop to the frame, which is three by two.
    const c = document.createElement('canvas')
    c.width = 768; c.height = 512
    const want = c.width / c.height; const have = bitmap.width / bitmap.height
    const sw = have > want ? bitmap.height * want : bitmap.width
    const sh = have > want ? bitmap.height : bitmap.width / want
    ;(c.getContext('2d') as CanvasRenderingContext2D).drawImage(bitmap, (bitmap.width - sw) / 2, (bitmap.height - sh) / 2, sw, sh, 0, 0, c.width, c.height)
    const tex = new CanvasTexture(c)
    tex.colorSpace = SRGBColorSpace
    this.room.setWallPhoto(tex)
    this.envTimer = 0.3
    this.saveSoon()
    this.pushState()
  }

  setActive (on: boolean) {
    if (on === this.active) { return }
    this.active = on
    if (on && !this.disposed && this.started) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame) }
    if (!on) { this.audio.setWater(0); this.audio.setTrickle(0); void this.save() }
  }

  resize () {
    if (this.filming) { this.filmSize(); return }
    const w = Math.max(1, this.container.clientWidth); const h = Math.max(1, this.container.clientHeight)
    const q = this.quality ?? this.startQuality()
    const level = q.current
    // The pixels: the device's, unless over the budget for this window; then the level's share of that (quality.ts).
    const dpr = window.devicePixelRatio || 1
    this.pixelRatio = pixelRatioFor(w, h, dpr, this.state.settings.pixels ?? 'balanced', level.scale)
    // What the level keeps of the rest.
    this.post.aoScales = level.ao
    this.post.msaa = level.msaa
    this.shadowEvery = level.shadowEvery
    this.room.setShadowMap(this.renderer, level.shadow); shelf().setDetail(level.surfaces)
    MIRROR.scale = level.mirror; MIRROR.every = level.mirrorEvery
    PRECIP.share = level.precip
    // Fewer pixels than the screen has: the browser stretches the canvas, and the last pass sharpens to make up for it.
    const under = dpr / this.pixelRatio
    this.post.sharp = under > 1.05 ? Math.min(1, (under - 1) * 1.2) * 0.55 : 0
    this.renderer.setPixelRatio(this.pixelRatio)
    this.renderer.setSize(w, h, false)
    const bw = this.renderer.domElement.width; const bh = this.renderer.domElement.height
    this.post.setSize(bw, bh, w, h)
    PRECIP.w = bw; PRECIP.h = bh
    this.state.render = { w: bw, h: bh, level: q.level, name: level.name }
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    this.camera.aspect = w / h
    // Keep the whole tree in view in a tall, narrow frame.
    this.lens = w / h < 0.8 ? 56 : w / h < 1.2 ? 44 : 36
    this.camera.fov = this.fovGoal()
    // The controls cover the bottom of the frame, so the picture is drawn a
    // little high: what the camera looks at sits above the middle, and the
    // front of the table, with the tool roll on it, stays in sight.
    this.camera.setViewOffset(w, h, 0, Math.round(h * 0.085), w, h)
    this.camera.updateProjectionMatrix()
  }

  /**
   * The lens: narrow at the table, to keep a tree whole and undistorted,
   * wider on foot, nearer what the eye takes in, so the room can be walked.
   */
  private fovGoal () {
    // From a driver's seat the lens is wider still: the wheel and the dash are close, and the road must show over them.
    if (this.drive?.inCabin) { return Math.min(70, this.lens * 1.75) }
    return this.state.aerial ? AERIAL.fov : this.state.walk ? Math.min(66, this.lens * 1.45) : this.lens
  }

  private snapshot (): SaveData {
    // Nothing a film does is kept: while one plays, the garden is saved as it was before.
    if (this.filming) { return this.filming.was.save }
    const s = this.state
    return {
      v: 7, at: Date.now(), day: this.dayF, hour: s.hour, weather: s.weather, speed: s.speed, focus: s.focus, nextId: this.nextId, tidied: s.tidied,
      schedule: s.schedule, settings: s.settings, wallPhoto: s.wallPhoto, trees: this.trees.map(t => t.data()), taken: this.collection.taken(),
      cars: this.drive?.poses() ?? this.savedCars ?? undefined
    }
  }

  /** Write the garden to the browser's storage. */
  async save (): Promise<boolean> {
    if (this.disposed || !this.trees.length) { return false }
    this.dirty = false
    this.saveTimer = 0
    return saveGame(this.snapshot())
  }

  /** Something worth keeping has changed: save within a couple of seconds. */
  private saveSoon () { this.dirty = true; this.saveTimer = Math.max(this.saveTimer, 13) }

  dispose () {
    if (this.trees.length) { saveLocal(this.snapshot()); void saveGame(this.snapshot()) }
    this.disposed = true
    window.clearTimeout(this.pumpTimer)
    if (this.filming) { this.filming = null; document.documentElement.classList.remove('bonsai-filming') }
    cancelAnimationFrame(this.raf)
    const el = this.renderer.domElement
    el.removeEventListener('pointermove', this.onMove)
    el.removeEventListener('pointerdown', this.onDown, { capture: true })
    el.removeEventListener('pointerup', this.onUp)
    el.removeEventListener('pointercancel', this.onUp)
    el.removeEventListener('pointerleave', this.onLeave)
    el.removeEventListener('pointerdown', this.onAskDown)
    el.removeEventListener('pointerup', this.onAskUp)
    el.removeEventListener('pointermove', this.onAskMove)
    el.removeEventListener('pointercancel', this.onAskCancel)
    el.removeEventListener('contextmenu', this.onContext)
    this.closeLook()
    document.removeEventListener('visibilitychange', this.onVisibility)
    window.removeEventListener('pagehide', this.onHide)
    for (const p of this.pieces) { this.disposePiece(p) }
    for (const t of this.trees) { t.dispose() }
    this.collection.dispose()
    this.controls.removeEventListener('start', this.onOrbit)
    this.controls.dispose()
    this.audio.dispose()
    this.room.dispose()
    this.land?.dispose()
    this.precip?.dispose()
    this.treeSnow.dispose()
    this.thumbs.dispose()
    this.assets.dispose()
    disposePotSurfaces()
    this.kit.dispose(); this.can.dispose()
    this.rings.geometry.dispose(); (this.rings.material as Material).dispose(); this.rings.dispose()
    this.marker.geometry.dispose(); (this.marker.material as Material).dispose()
    this.env?.dispose()
    this.skyEnv?.dispose()
    this.post.dispose()
    this.roofShade.geometry.dispose(); (this.roofShade.material as Material).dispose()
    for (const g of this.standIns) { g.dispose() }
    this.pmrem.dispose()
    detachShelf()
    this.renderer.dispose()
    el.remove()
  }

  // ------------------------------------------------------------ filming (film.ts)

  /**
   * Filming, from outside (`window.__bonsai.film`): play a shot, step it a
   * frame at a time, take each frame, and stop, which puts everything back.
   */
  readonly film = {
    /** Begin a shot. With `paused` it moves only when stepped. */
    play: (shot: Shot, o: PlayOptions = {}) => this.filmPlay(shot, o),
    /** Move on by `dt` seconds (a frame, by default) and draw. Returns the time in the shot. */
    step: (dt?: number) => {
      const f = this.filming
      if (!f) { return -1 }
      this.filmStep(dt ?? 1 / f.fps, true)
      return f.t
    },
    /** Go to a time in the shot: forward by even steps, or from the start again to go back. */
    seek: (t: number) => this.filmSeek(t),
    /** Step and return the frame as a data URL, taken at once, before the browser shows it. */
    frame: (dt?: number, type = 'image/png', quality?: number) => {
      const f = this.filming
      if (!f) { return '' }
      this.filmStep(dt ?? 1 / f.fps, true)
      return this.renderer.domElement.toDataURL(type, quality)
    },
    /** Stop, and put the camera, the tool, the sky, the doors and the trees back as they were. */
    stop: () => this.filmStop(),
    /** Where the film is: for checks. */
    state: () => {
      const f = this.filming
      const p = this.camera.position; const d = this.camera.getWorldDirection(new Vector3())
      return { playing: !!f, t: f?.t ?? 0, duration: f?.shot.duration ?? 0, size: f?.size ?? null, eye: [p.x, p.y, p.z], dir: [d.x, d.y, d.z], fov: this.camera.fov, lens: f?.cam.lens ?? 0, focus: f?.cam.focus ?? 0, shown: [...this.house.shown] }
    }
  }

  private filmPlay (shot: Shot, o: PlayOptions) {
    if (this.filming) { this.filmStop() }
    if (this.carry) { this.putBack() }
    this.house.build()
    const s = this.state
    const cam = this.camera
    const doors = this.house.doors
    const was: Filming['was'] = {
      save: this.snapshot(),
      pos: cam.position.clone(), quat: cam.quaternion.clone(), fov: cam.fov, near: cam.near, target: this.controls.target.clone(),
      enabled: this.controls.enabled, autoRotate: this.controls.autoRotate,
      aerial: s.aerial, dayF: this.dayF, hour: s.hour, choice: this.weather.choice, target0: this.weather.target, look: { ...this.weather.look },
      snow: this.weather.snow, wet: this.weather.wet,
      doors: doors.map(d => [d.plan.id, d.goal] as [string, number]),
      trees: this.trees.map(t => ({ spec: t, where: t.where, slot: t.slot, snow: this.treeSnow.info(t).amount })),
      clock: this.clock, shadowEvery: this.shadowEvery
    }
    // Nothing of play is left in the picture: no hover, no tool held up, no glide in progress.
    this.hover = null; this.showHover()
    this.showing = null; this.sawing = null; this.drag = null; this.turn = null; this.bending = null
    this.camGoal = null; this.flight = null
    this.controls.enabled = false; this.controls.autoRotate = false
    this.rings.count = 0
    if (s.aerial) { this.setAerialLook(false) }
    const size: [number, number] = o.size ?? [1920, 1080]
    const w = shot.world ?? {}
    const weather = w.weather ?? 'fair'
    const f: Filming = {
      shot, path: new CameraPath(shot.camera), t: 0, live: !o.paused, fps: o.fps ?? 30, size, frame: 0, shedAt: -1,
      cam: { eye: new Vector3(), dir: new Vector3(0, 0, -1), roll: 0, lens: 35, focus: 5 },
      weather, clock0: shot.clock ?? 100, snow0: 0, wet0: 0, was
    }
    this.filming = f
    document.documentElement.classList.add('bonsai-filming')
    this.filmSize()
    this.shadowEvery = 1
    // The world as the shot sets it: the day, the weather and what it has left lying, the doors, the trees.
    if (typeof w.day === 'number') { this.dayF = w.day; s.day = Math.floor(w.day) }
    s.season = seasonOf(s.day)
    this.applySeason()
    s.hour = trackAt(w.hour ?? 10, 0)
    this.weather.choice = weather
    this.weather.settle(this.dayF, s.hour)
    f.snow0 = this.weather.snow; f.wet0 = this.weather.wet
    for (const d of doors) { d.set(d.plan.start, true) }
    this.filmPlace(w.trees ?? {})
    for (const t of this.trees) {
      const b = w.bare
      t.setBare(b === true || (Array.isArray(b) && b.includes(t.speciesId)))
      t.rebuild(false)
    }
    this.filmBegin()
  }

  /** From the top of the shot: the clock to where the shot says, then a moment for things to settle before the first frame. */
  private filmBegin () {
    const f = this.filming as Filming
    f.t = 0; f.frame = 0; f.shedAt = -1
    this.clock = f.clock0
    for (let i = 0; i < 45; i++) { this.filmStep(1 / 30, false, true) }
    // The reflections, taken now and not at the next drawn frame, or the first frames show the old light.
    // The shadows too, which are drawn with the frame: the photograph would carry the old day's sun.
    this.envTimer = 0; this.renderer.shadowMap.needsUpdate = true; this.refreshEnv(true)
    // The eye already used to the light of the first frame.
    this.eye.value = this.exposureGoal()
  }

  /** Put the trees the shot names on their spots; one already there changes places with it. */
  private filmPlace (trees: Record<string, string | number>) {
    for (const [id, who] of Object.entries(trees)) {
      const sp = spotById(id)
      const t = typeof who === 'number' ? this.spec(who) : this.trees.find(x => x.speciesId === who)
      if (!sp || !t) { continue }
      const other = this.trees.find(x => x !== t && x.where === sp.place && x.slot === sp.slot && sp.place !== 'table')
      if (other) { other.where = t.where; other.slot = t.slot }
      t.where = sp.place; t.slot = sp.slot
    }
    this.layout(false)
  }

  /** The canvas at the film's size, whatever the size of the window; the picture fitted into the window to be watched. */
  private filmSize () {
    const f = this.filming
    if (!f) { return }
    const [w, h] = f.size
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(w, h, false)
    const el = this.renderer.domElement
    el.style.width = '100%'; el.style.height = '100%'; el.style.objectFit = 'contain'; el.style.background = '#000'
    this.camera.aspect = w / h
    this.camera.clearViewOffset()
    this.camera.updateProjectionMatrix()
    // A film is drawn at the top level, whatever the machine: it takes the time it needs.
    const top = LEVELS[0] as (typeof LEVELS)[number]
    this.post.aoScales = top.ao; this.post.msaa = top.msaa; this.post.sharp = 0
    this.room.setShadowMap(this.renderer, top.shadow); shelf().setDetail(top.surfaces)
    MIRROR.scale = top.mirror; MIRROR.every = top.mirrorEvery
    PRECIP.share = 1
    this.post.setSize(w, h, w, h)
  }

  /** Move the film on by `dt`: the camera and the world to the new time, then one frame of everything else. */
  private filmStep (dt: number, draw: boolean, hold = false) {
    const f = this.filming as Filming
    if (!hold) { f.t = Math.min(f.shot.duration, f.t + dt) }
    this.clock += dt
    this.frameNo++
    this.filmCamera()
    this.filmDoors()
    this.tick(dt, dt, draw)
    if (draw) { f.frame++ }
  }

  private filmSeek (t: number) {
    const f = this.filming
    if (!f) { return -1 }
    const goal = clamp(t, 0, f.shot.duration)
    if (goal < f.t - 1e-6) { this.filmBegin() }
    const dt = 1 / f.fps
    while (goal - f.t > dt * 0.5) { this.filmStep(dt, false) }
    this.filmStep(Math.max(0, goal - f.t), true)
    return f.t
  }

  /** The camera from the path at the film's time. */
  private filmCamera () {
    const f = this.filming as Filming
    const c = f.path.at(f.t, f.cam)
    const cam = this.camera
    cam.position.copy(c.eye)
    cam.up.set(0, 1, 0)
    cam.lookAt(c.eye.x + c.dir.x, c.eye.y + c.dir.y, c.eye.z + c.dir.z)
    if (c.roll) { cam.rotateZ(-c.roll) }
    cam.fov = fovOf(c.lens, cam.aspect)
    // High up, the near plane moves out, for depth enough across the valley.
    cam.near = clamp(0.05 + Math.max(0, c.eye.y - 6) * 0.008, 0.05, 0.6)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    this.controls.target.copy(c.eye).addScaledVector(c.dir, c.focus)
  }

  private filmDoors () {
    const f = this.filming as Filming
    for (const [id, tr] of Object.entries(f.shot.world?.doors ?? {})) { this.house.door(id)?.set(clamp(trackAt(tr, f.t), 0, 1), true) }
  }

  /** The sky at the film's time: the hour, the weather held as the shot has it, the snow and the wet. */
  private filmSky () {
    const f = this.filming as Filming
    const w = f.shot.world ?? {}
    const t = f.t
    this.state.hour = ((trackAt(w.hour ?? 10, t) % 24) + 24) % 24
    const look = this.weather.look as unknown as Record<string, number>
    Object.assign(look, LOOKS[f.weather])
    for (const [k, tr] of Object.entries(w.sky ?? {})) { if (tr !== undefined) { look[k] = clamp(trackAt(tr, t), 0, 1) } }
    this.weather.snow = clamp(w.snow !== undefined ? trackAt(w.snow, t) : f.snow0, 0, 1)
    this.weather.wet = clamp(w.wet !== undefined ? trackAt(w.wet, t) : f.wet0, 0, 1)
    this.applySky()
    this.exposureScale = f.shot.look?.exposure !== undefined ? trackAt(f.shot.look.exposure, t) : 1
  }

  /** Snow on the trees outside, if the shot says how much; and any tree changed by the season redrawn at once. */
  private filmTrees () {
    const f = this.filming as Filming
    const w = f.shot.world ?? {}
    const tr = w.treeSnow
    const open = this.trees.filter(t => this.spotOf(t).exposure.sky === 'open')
    for (const t of this.trees) {
      if (t.stale && !t.moving) { t.rebuild(false) }
      if (tr !== undefined && open.includes(t)) { this.treeSnow.hold(t, clamp(trackAt(tr, f.t), 0, 1)) }
    }
    // The leaves as the shot has them: coming out of the bud, or letting go.
    const lv = w.leaves
    if (lv) {
      for (const t of this.trees) {
        if (lv.species && !lv.species.includes(t.speciesId)) { continue }
        const floor = t.space.worldToLocal(t.group.getWorldPosition(new Vector3())).y
        t.filmLeaves({ out: trackAt(lv.out ?? 1, f.t), fall: trackAt(lv.fall ?? 0, f.t), t: f.t, floor })
      }
    }
    // A clump let go at the moments the shot names, from the tree nearest the eye.
    if (w.shed?.some(s => s > f.shedAt && s <= f.t)) {
      const eye = this.camera.position
      const near = open.reduce<Specimen | null>((a, t) => !a || t.group.position.distanceToSquared(eye) < a.group.position.distanceToSquared(eye) ? t : a, null)
      if (near) { this.treeSnow.shed(near, 0.13) }
    }
    f.shedAt = f.t
  }

  /** A film's frame: the same light and pipeline as play, with the lens of the shot. */
  private filmDraw (f: Filming) {
    const k = f.shot.look ?? {}
    this.post.render(this.renderer, this.scene, this.camera, {
      film: {
        lens: f.cam.lens, focus: f.cam.focus, fstop: k.fstop ?? 4, dof: k.dof ?? 0,
        grain: k.grain ?? 0.35, vignette: k.vignette ?? 0.35, rolloff: k.rolloff ?? 0.4, seed: f.frame
      }
    })
  }

  private filmStop () {
    const f = this.filming
    if (!f) { return }
    this.filming = null
    document.documentElement.classList.remove('bonsai-filming')
    const el = this.renderer.domElement
    el.style.objectFit = ''; el.style.background = ''
    const w = f.was
    const s = this.state
    this.clock = w.clock
    this.shadowEvery = w.shadowEvery
    this.exposureScale = 1
    // The garden as it was: trees on their spots, their snow, the doors, the day and the sky.
    for (const x of w.trees) {
      if (!this.trees.includes(x.spec)) { continue }
      x.spec.where = x.where; x.spec.slot = x.slot
      x.spec.filmLeaves(null)
      x.spec.setBare(false)
      x.spec.stale = true
      if (Math.abs(this.treeSnow.info(x.spec).amount - x.snow) > 0.01) { this.treeSnow.set(x.spec, x.snow) }
    }
    this.layout(false)
    for (const [id, open] of w.doors) { this.house.door(id)?.set(open, true) }
    const day = Math.floor(w.dayF)
    this.dayF = w.dayF; s.hour = w.hour
    if (day !== s.day || seasonOf(day) !== s.season) { s.day = day; this.applySeason() }
    s.day = day
    this.weather.choice = w.choice; this.weather.target = w.target0
    Object.assign(this.weather.look, w.look)
    this.weather.snow = w.snow; this.weather.wet = w.wet
    this.applySky()
    this.envTimer = 0.05
    // The camera where it was, and the controls and the view from above as they were.
    const cam = this.camera
    cam.position.copy(w.pos); cam.quaternion.copy(w.quat); cam.fov = w.fov; cam.near = w.near; cam.up.set(0, 1, 0)
    this.controls.target.copy(w.target)
    this.controls.enabled = w.enabled; this.controls.autoRotate = w.autoRotate
    if (w.aerial) { this.setAerialLook(true) }
    this.resize()
    this.last = performance.now()
    this.pushState()
  }

  // ------------------------------------------------------------ the branch view

  /**
   * A diagram of a tree's structure for the branch view. It is not a picture
   * of the tree: every limb is drawn straight, and each side branch is laid
   * flat to the left or right of the limb it leaves, so nothing hides behind
   * anything else. Lengths and thicknesses are the real ones.
   *
   * Eight numbers a segment: both ends, thickness, flags (1 leafy, 2 dead,
   * 4 this year's overlong growth, 8 the first segment of a side branch),
   * the node's id, and the id of the node where its limb begins (-1 on a trunk).
   * With `under`, only the part of the tree beyond that node is returned.
   */
  diagram (id: number, under = -1): Float64Array {
    const spec = this.spec(id)
    if (!spec) { return new Float64Array(0) }
    const out: number[] = []
    const spread = [0, 1.08, 0.74, 0.54, 0.46]
    const stack: Array<{ n: TNode, x: number, y: number, ang: number, limb: number, show: boolean }> = [{ n: spec.tree.root, x: 0, y: 0, ang: 0, limb: -1, show: under < 0 }]
    while (stack.length) {
      const f = stack.pop() as { n: TNode, x: number, y: number, ang: number, limb: number, show: boolean }
      let sides = 0
      f.n.children.forEach((c, i) => {
        // The first child carries the limb on in a straight line; the others leave it, alternately left and right.
        const side = i === 0 ? 0 : ((f.n.index + sides++) % 2 ? 1 : -1)
        const ang = f.ang + side * (spread[Math.min(4, Math.max(1, c.order))] as number)
        const len = c.pos.distanceTo(f.n.pos)
        const x = f.x + Math.sin(ang) * len; const y = f.y + Math.cos(ang) * len
        const limb = i === 0 ? f.limb : c.id
        const show = f.show || c.id === under
        if (show && c.pos.y >= 0) {
          out.push(f.x, f.y, x, y, (c.radius + f.n.radius) / 2, (c.leafy ? 1 : 0) + (c.dead ? 2 : 0) + (c.ext > 2 ? 4 : 0) + (i > 0 && f.n.parent ? 8 : 0), c.id, f.n.parent ? limb : -1)
        }
        stack.push({ n: c, x, y, ang, limb: f.n.parent ? limb : -1, show })
      })
    }
    return Float64Array.from(out)
  }

  /**
   * The limb worth zooming in on for a node: the branch it belongs to, or,
   * if that is only a twig, the branch the twig grows from. Returns the id
   * of the limb's first node, or -1 for the trunk.
   */
  limbOf (id: number, node: number, atLeast = 14): number {
    const spec = this.spec(id)
    let n = spec?.wood.nodes.find(x => x.id === node)
    if (!spec || !n) { return -1 }
    for (;;) {
      // Back to where this limb leaves its parent.
      while (n.parent && n.parent.children[0] === n) { n = n.parent }
      const p: TNode | null = n.parent
      if (!p || !p.parent) { return -1 }
      // Big enough to be worth a view of its own, or already a main branch.
      let up: TNode = p
      while (up.parent && up.parent.children[0] === up) { up = up.parent }
      if (subtree(n).length >= atLeast || !up.parent || !up.parent.parent) { return n.id }
      n = p
    }
  }

  /** Point the tool at a place on a branch chosen in the branch view. `node` is the node's id. */
  aim (id: number, node: number, t: number) {
    const spec = this.spec(id)
    const n = node < 0 ? undefined : spec?.wood.nodes.find(x => x.id === node)
    if (!spec || !n || !n.parent || !n.parent.parent || spec.where !== 'table') { this.hover = null; this.showHover(); return }
    const p = n.parent
    this.hover = { kind: 'cut', spec, node: n, t, radius: lerp(p.radius, n.radius, t), point: spec.toWorld(p.pos.clone().lerp(n.pos, t)) }
    this.showHover()
  }

  /** Cut where the tool is aimed. With the saw this goes straight through. */
  fire () {
    const h = this.hover
    if (h && h.kind === 'cut') { this.tryCut(h, true) }
  }

  /** Node under the pointer in the room, for the branch view to mark. */
  aimed (): { id: number, node: number, radius: number, share: number, ok: boolean } | null {
    const h = this.hover
    return h && h.kind === 'cut' ? { id: h.spec.id, node: h.node.id, radius: h.radius, share: h.spec.leafShare(h.node), ok: this.reaches(h) } : null
  }

  /** Hooks for automated checks. */
  debug = {
    /** Every visible mesh and what asking about it would say (ask.ts): `scripts/ask-audit.mjs` reads it. */
    askAudit: (): AuditRow[] => audit(this.scene, new Set<Object3D>([this.kit.hand, this.marker])),
    /** Ask about the thing at a point of the screen (-1..1 each way), as a right-click there would. */
    askAt: (x: number, y: number) => { this.askWith(new Vector2(x, y)); return this.state.about },
    /** Where on the page a thing with this key can be pointed at now (a grid over the picture, nearest the middle first), or null. */
    find: (key: string) => {
      const rect = this.renderer.domElement.getBoundingClientRect()
      const at = new Vector2()
      for (let r = 0; r <= 0.95; r += 0.05) {
        for (let k = 0; k < Math.max(1, Math.round(r * 40)); k++) {
          const t = k / Math.max(1, Math.round(r * 40)) * Math.PI * 2
          at.set(Math.cos(t) * r, Math.sin(t) * r)
          if (this.answerAt(at)?.key === key) { return { x: rect.left + (at.x + 1) / 2 * rect.width, y: rect.top + (1 - at.y) / 2 * rect.height } }
        }
      }
      return null
    },
    /** How many of the cards' small renderers are alive: 0 with no card open, never more than 1. */
    lookLive: () => lookLive(),
    /** The card's view: its centre pixel, a fingerprint of its picture, and its own draw calls and triangles. */
    vehicles: () => this.land?.group.getObjectByName('vehicles')?.children.map(o => o.userData.vehicle).filter(Boolean),
    /** Driving: which vehicle is driven, its speed (m/s) and view, and where both stand ([x, z, heading]). */
    drive: () => this.drive ? { trace: this.drive.trace, car: this.drive.car, speed: this.drive.speed, view: this.drive.view, boarding: this.drive.boarding, poses: this.drive.poses(), door: this.state.door } : null,
    /** The road's centre line at a distance along it, and how far along it a point is: for scripted drives. */
    road: (s?: number, x?: number, z?: number) => roadInfo(s, x, z),
    /** Out of the vehicle at once, beside it. */
    getOut: () => { this.leaveCar() },
    /** Put a vehicle at a pose ([x, z, heading]) while on foot; one that cannot stand there goes home. */
    carAt: (id: CarId, x: number, z: number, yaw: number) => { const d = this.drive; if (d && !d.car) { const p = d.poses(); p[id] = [x, z, yaw]; d.place(p) } },
    /** Get into a vehicle at once from wherever the walker is (for checks and pictures). */
    getIn: (id: CarId) => { if (this.drive && !this.drive.car) { if (!this.state.walk) { this.setWalk(true) } this.getIn(id) } },
    look: () => this.look?.sample() ?? null,
    tree: () => this.spec(this.state.focus)?.tree,
    spec: (id?: number) => this.spec(id ?? this.state.focus),
    trees: () => this.trees,
    pieces: () => this.pieces.length,
    eye: () => ({ x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z }),
    info: () => ({ ...this.renderer.info.render, pixelRatio: this.pixelRatio, shadowEvery: this.shadowEvery }),
    /** The renderer itself, for timing what a slow frame did (scripts/drive-look.mjs --spikes). */
    renderer: () => this.renderer,
    /** Where the eye is in the house, what is drawn, and what is underfoot. */
    house: () => ({ here: this.house.here, shown: this.house.shown, underfoot: this.underfoot, built: this.house.built, wing: this.house.wingBuilt, doors: Object.fromEntries(this.house.doors.map(d => [d.plan.id, Math.round(d.open * 100) / 100])) }),
    /** Slide a door at once, for checks and pictures. */
    door: (id: string, open: number) => { this.buildWing(); this.house.door(id)?.set(open, true) },
    /** Stand on foot at a point, facing `yaw` (0 is toward -z), kneeling or not. */
    stand: (x: number, z: number, yaw: number, pitch = -0.1, kneel = false) => {
      this.house.build()
      this.buildWing()
      if (this.drive?.car) { this.leaveCar() }
      if (!this.state.walk) { this.setWalk(true) }
      const f = this.feet
      f.x = x; f.z = z; f.yaw = yaw; f.pitch = pitch; f.vx = f.vz = 0
      f.y = floorAt(x, z)?.y ?? f.y
      this.state.kneel = kneel
      f.eye = kneel ? KNEEL : EYE
      this.pushState()
    },
    cutRandom: (minOrder = 1) => {
      const spec = this.spec(this.state.focus)
      if (!spec) { return false }
      const c = spec.tree.nodes.filter(n => n.order >= minOrder && n.parent && n.parent.parent && n.children.length > 0)
      const n = c[Math.floor(Math.random() * c.length)]
      if (n) { this.doCut({ kind: 'cut', spec, node: n, t: 0.5, point: new Vector3(), radius: n.radius }) }
      return !!n
    },
    cut: (n: TNode, t = 0.5) => {
      const spec = this.spec(this.state.focus)
      if (spec) { this.doCut({ kind: 'cut', spec, node: n, t, point: new Vector3(), radius: n.radius }) }
    },
    hover: () => {
      const h = this.hover
      return h ? (h.kind === 'cut' ? { kind: h.kind, order: h.node.order, radius: h.radius, id: h.node.id } : { kind: h.kind }) : null
    },
    days: (n: number, g = 1) => {
      const spec = this.spec(this.state.focus)
      if (!spec) { return }
      for (let i = 0; i < n; i++) { spec.tree.growDay(g) }
      spec.rebuild(this.state.settings.guide); this.worldDirty = true
    },
    view: (az: number, polar: number, dist: number, target?: [number, number, number]) => {
      this.controls.autoRotate = false
      const t = target ? new Vector3(...target) : this.controls.target.clone()
      this.goTo(t, new Vector3(t.x + dist * Math.sin(polar) * Math.sin(az), t.y + dist * Math.cos(polar), t.z + dist * Math.sin(polar) * Math.cos(az)), null, false)
    },
    /** Glide the camera to a view, for filming. */
    fly: (az: number, polar: number, dist: number, target: [number, number, number]) => {
      this.controls.autoRotate = false
      const t = new Vector3(...target)
      this.goTo(t, new Vector3(t.x + dist * Math.sin(polar) * Math.sin(az), t.y + dist * Math.cos(polar), t.z + dist * Math.sin(polar) * Math.cos(az)))
    },
    /** Spots: which tree stands on each, for checks. */
    spots: () => SPOTS.map(sp => ({ id: sp.id, zone: sp.zone, tree: this.trees.find(t => t !== this.carry?.spec && t.where === sp.place && t.slot === sp.slot)?.id ?? -1 })),
    /** The tree in the hands, or -1. */
    carrying: () => this.carry?.spec.id ?? -1,
    /** The koi: where each is and what it is doing, and how much food is afloat. */
    koi: () => this.house.garden ? { fish: this.house.garden.koi.where(), food: this.house.garden.koi.floating() } : null,
    /** Where a pinch of food would land now, on foot. */
    feedAt: () => this.feedAt ? { x: this.feedAt.x, z: this.feedAt.z } : null,
    /** What the walker is aiming at. */
    aim: () => this.aimAt ? (this.aimAt.kind === 'lift' ? { kind: 'lift', id: this.aimAt.spec.id } : this.aimAt.kind === 'take' ? { kind: 'take', id: this.aimAt.id } : { kind: this.aimAt.kind, spot: this.aimAt.spot.id }) : null,
    /** Where a spot is on the screen. */
    spot: (id: string) => {
      const sp = SPOTS.find(o => o.id === id)
      return sp ? this.toScreen(sp.at.clone().add(new Vector3(0, 0.3, 0))) : null
    },
    /** The sky at once, for checks and pictures: hour, weather (settled at once), snow and wetness lying, the day. */
    sky: (o: { hour?: number, weather?: WeatherChoice, snow?: number, wet?: number, day?: number }) => {
      const s = this.state
      if (typeof o.day === 'number') { this.dayF = o.day; s.day = Math.floor(o.day); this.applySeason() }
      if (typeof o.hour === 'number') { s.hour = o.hour }
      if (o.weather) { s.weather = this.weather.choice = o.weather }
      this.weather.settle(this.dayF, s.hour)
      if (typeof o.snow === 'number') { this.weather.snow = o.snow }
      if (typeof o.wet === 'number') { this.weather.wet = o.wet }
      this.applySky()
      this.envTimer = 0.05
      this.pushState()
      const k = this.sky
      return { target: this.weather.target, sunAlt: k.sunAlt, light: k.light, direct: k.direct, snow: k.snow, wet: k.wet, look: { ...k.look } }
    },
    /** Look at a tree from its own side: how far, how far down from overhead, and how far round from straight on. */
    lookAt: (id: number, dist: number, polar = 1.2, round = 0, up = 0) => {
      const spec = this.spec(id)
      if (!spec) { return null }
      if (this.state.walk) { this.setWalk(false) }
      const sp = this.spotOf(spec)
      const t = spec.mid(new Vector3()); t.y += up
      const az = sp.face + round
      this.goTo(t, new Vector3(t.x + dist * Math.sin(polar) * Math.sin(az), t.y + dist * Math.cos(polar), t.z + dist * Math.sin(polar) * Math.cos(az)), sp.zone === 'zashiki' ? null : sp, false)
      this.camTree = id
      this.state.focus = id
      return { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z }
    },
    /** Snow on one tree: set its load at once if given, else read it. Shake it with `shake`. */
    treeSnow: (id: number, amount?: number, shake?: boolean) => {
      const spec = this.spec(id)
      if (!spec) { return null }
      if (typeof amount === 'number') { this.treeSnow.set(spec, amount) }
      if (shake) { this.treeSnow.shake(spec) }
      return this.treeSnow.info(spec)
    },
    orbit: (speed: number) => { this.camGoal = null; this.controls.autoRotate = speed !== 0; this.controls.autoRotateSpeed = speed },
    /** Jump straight to a view from above: angle round, angle down from overhead, distance. */
    aloft: (az: number, polar: number, dist: number, target?: [number, number, number], free = false) => {
      this.freeCam = free
      if (!this.state.aerial) { this.viewAerial() }
      this.flight = null
      this.controls.enabled = true
      this.controls.autoRotate = false
      const t = this.aerialTarget.set(...(target ?? [AERIAL.house.x, AERIAL.house.y, AERIAL.house.z]))
      this.camera.position.set(t.x + dist * Math.sin(polar) * Math.sin(az), t.y + dist * Math.cos(polar), t.z + dist * Math.sin(polar) * Math.cos(az))
      this.stepAerial()
    },
    land: () => this.land,
    /** The measure: what the frames since `perfReset` say (or only the last `seconds` of them). */
    perf: (seconds?: number) => this.perf.snapshot(seconds),
    /** Start measuring, or start again: the record so far is forgotten. */
    perfReset: () => { this.perf.measure(); this.perf.reset() },
    budget: () => this.perf.budget,
    /** Hold the picture at the top level (or at `level`), or let it adapt again: the measure holds it. */
    quality: (hold: boolean, level = 0) => {
      this.holdQuality = hold
      const q = this.quality ?? this.startQuality()
      if (hold) { q.set(level, 'held', performance.now()); this.resize() }
      return { pixelRatio: this.pixelRatio, shadowEvery: this.shadowEvery, level: q.level }
    },
    /** What the adaptive quality is doing: the level and its name, the canvas, the pixel choice, why it last changed, and the changes so far. */
    qualityState: () => {
      const q = this.quality ?? this.startQuality()
      const c = this.renderer.domElement
      return { level: q.level, name: q.current.name, levels: LEVELS.length, held: this.holdQuality, pixelRatio: this.pixelRatio, size: [c.width, c.height] as [number, number], pixels: this.state.settings.pixels, reason: q.reason, history: q.history.map(x => [...x]) }
    },
    /** The knobs the levels turn, to try one at a time: the post pipeline, the pond's mirror, the falling snow and rain. Changes last until the next resize. */
    knobs: () => ({ post: this.post, mirror: MIRROR, precip: PRECIP }),
    /**
     * Drive the adaptive quality with made-up frames, to see what it does on a
     * machine this is not (a weak card cannot be imitated by slowing this one).
     * Each frame: [frame ms, card ms or null, processor ms, busy]; `dt` the
     * time between them (the frame ms if not given). Returns the levels it went through.
     */
    qualityFeed: (frames: Array<[number, number | null, number?, boolean?]>, from?: number) => {
      const q = this.quality ?? this.startQuality()
      if (from !== undefined) { q.set(from, 'fed', this.qualityClock) }
      const seen: number[] = [q.level]
      for (const [ms, gpu, cpu, busy] of frames) {
        this.qualityClock += ms
        if (q.sample({ frameMs: ms, gpuMs: gpu, cpuMs: cpu ?? 2, busy: !!busy }, this.qualityClock)) { seen.push(q.level); this.resize() }
      }
      return { levels: seen, level: q.level, reason: q.reason }
    },
    /** Put trees on spots, as a film does: spot id to species or tree number. */
    place: (trees: Record<string, string | number>) => this.filmPlace(trees),
    /** Whether the house and the land are built and no thumbnail is waiting. */
    settled: () => this.house.built && this.house.wingBuilt && this.room.westReady() && !!this.land && !this.thumbs.busy && this.collection.ready && !this.work.length && texturesPending() === 0,
    /** The garden's own trees: each one's level, where it is, whether it has been taken. `shown`: draw them or not, to see what they cost. */
    collection: (shown?: boolean) => { if (shown !== undefined) { this.collection.group.visible = shown } return this.collection.info() },
    piece: () => {
      const p = this.pieces.find(x => x.state === 'free')
      return p ? this.toScreen(p.body.pos.clone()) : null
    },
    basket: () => this.toScreen(new Vector3(BASKET.x, BASKET.h + 0.25, BASKET.z)),
    weed: (id?: number) => {
      const t = this.spec(id ?? this.state.focus) as Specimen
      t.setWeeds([...t.weeds, { x: t.pot.hx * 0.45, z: t.pot.hz * 0.3, s: 1 }, { x: -t.pot.hx * 0.4, z: t.pot.hz * 0.45, s: 0.8 }])
    },
    project: (n: TNode, id?: number) => this.toScreen((this.spec(id ?? this.state.focus) as Specimen).toWorld(n.pos.clone())),
    screen: (x: number, y: number, z: number) => this.toScreen(new Vector3(x, y, z)),
    can: () => this.toScreen(this.can.centre.clone()),
    tool: (id: ToolId) => this.toScreen(this.kit.slot(id, new Vector3())),
    soil: (id?: number, x = 0.2, z = 0.1) => {
      const t = this.spec(id ?? this.state.focus) as Specimen
      return this.toScreen(t.potToWorld(new Vector3(x, t.pot.soilAt(x, z) ?? t.pot.soilY, z)))
    }
  }

  private toScreen (v: Vector3) {
    v.project(this.camera)
    const rect = this.renderer.domElement.getBoundingClientRect()
    return { x: rect.left + (v.x * 0.5 + 0.5) * rect.width, y: rect.top + (-v.y * 0.5 + 0.5) * rect.height }
  }

  // ------------------------------------------------------------ world

  /** The surfaces clippings can land on, and the pots the can can reach. */
  private rebuildWorld () {
    const table = this.table()
    if (table.some(t => t.moving)) { return }
    this.worldDirty = false
    const w = this.world
    w.boxes = [{ x: 0, z: 0, hx: TABLE.hx, hz: TABLE.hz, top: 0 }]
    w.pots = []; w.limbs = []
    w.floor = FLOOR
    this.pots = []
    // A tree being worked on where it stands, away from the table: clippings fall round it, to the floor or the ground there.
    const there = this.spec(this.camTree)
    const work = there && this.workable(there) && there.where !== 'table' ? [there] : []
    if (work.length) {
      const p = (work[0] as Specimen).group.position
      w.floor = floorAt(p.x, p.z)?.y ?? FLOOR
      // The planks of the bench it stands on catch what falls.
      for (const b of [BENCH, ...WEST_BENCHES]) {
        if (p.x > b.x0 - 0.1 && p.x < b.x1 + 0.1 && p.z > b.z0 - 0.1 && p.z < b.z1 + 0.1) { w.boxes.push({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, hx: (b.x1 - b.x0) / 2, hz: (b.z1 - b.z0) / 2, top: b.top }) }
      }
    }
    for (const t of [...table, ...work]) {
      const p = t.group.position
      // Stands are square to the world only on the table; elsewhere they may be turned, so the box is the larger way.
      const hw = t.where === 'table' ? t.pot.stand.hx : Math.max(t.pot.stand.hx, t.pot.stand.hz)
      const hd = t.where === 'table' ? t.pot.stand.hz : hw
      w.boxes.push({ x: p.x, z: p.z, hx: hw, hz: hd, top: p.y + t.pot.standTop })
      w.pots.push({ x: p.x, z: p.z, hx: t.pot.hx, hz: t.pot.hz, power: t.pot.power, yaw: t.yaw + t.group.rotation.y, top: p.y + t.pot.rimY - 0.02 })
      t.limbs(w.limbs)
      if (t.where === 'table') { this.pots.push({ id: t.id, x: p.x, z: p.z, r: Math.min(t.pot.hx, t.pot.hz), rim: t.pot.rimY, soil: t.pot.soilY }) }
    }
  }

  /** Whether the tools reach a tree: one on the table, or one the camera has gone to where it stands. Not the shelf, and not on foot. */
  private workable (t: Specimen) {
    if (t === this.carry?.spec || t.moving) { return false }
    return t.where === 'table' || (this.away(t) && this.camTree === t.id && !this.state.walk)
  }

  /** How much faster than usual a pot outside dries today: hard sun in summer, under a clear sky. */
  private heat (season: Season) {
    const look = this.sky.look
    const k = season === 'summer' ? 1 : season === 'spring' ? 0.4 : season === 'autumn' ? 0.25 : 0
    return 1 + 0.45 * k * (1 - look.grey) * (1 - 0.5 * look.cloud) * (1 - look.rain)
  }

  private applySeason () {
    const s = this.state
    s.season = seasonOf(s.day)
    for (const t of this.trees) { t.setSeason(s.season) }
    this.collection.setSeason(s.season)
    this.room.setSeason(s.season, s.day)
    this.land?.setSeason(s.season)
    this.house.setSeason(s.season)
    // New leaves, new casters: the shadow's culling (light.ts, Casters) sorts them again.
    this.castersStale = true
  }

  /**
   * The light and reflections everything takes from its surroundings, from
   * where the eye is (`envPlace`): indoors, the room photographed from the
   * table; outdoors, the open sky over the ground of that place (light.ts).
   * With `again` the light has changed: the place's photograph is taken
   * afresh now, the others when they are next needed.
   */
  private refreshEnv (again = false) {
    if (again) { this.roomStale = true; this.skyEnv?.stale() }
    const fog = this.fog
    const place = this.envPlace
    if (place === 'room' || !this.skyEnv) {
      if (this.roomStale) { this.photographRoom() }
      if (this.env) { this.scene.environment = this.env.texture }
      this.scene.environmentIntensity = 0.95
      if (fog) { fog.far = 0 }
      return
    }
    const sun = this.room.sun
    const sky = this.sky
    const sunLight = new Color().copy(sun.color).multiplyScalar(sun.intensity)
    const skyLight = new Color('#c4d2e8').lerp(new Color('#b4b8bc'), sky.look.grey).multiplyScalar(lerp(0.03, 1.1, sky.light))
    this.scene.environment = this.skyEnv.get(place, sunLight, sky.direct > 0 ? sky.sunDir.y : 0, skyLight)
    this.scene.environmentIntensity = 0.8
    if (fog) { fog.far = 1 }
  }

  /** Photograph the room from the table, to light and reflect in everything indoors. */
  private photographRoom () {
    const hidden = [this.kit.hand, this.marker, this.can.group, this.can.spray, ...this.trees.map(t => t.group), ...this.pieces.map(p => p.group)]
    const was = hidden.map(o => o.visible)
    for (const o of hidden) { o.visible = false }
    const old = this.env
    const fog = this.fog
    if (old) { this.scene.environment = old.texture }
    if (fog) { fog.far = 0 }
    this.scene.environmentIntensity = 0.25
    let env: WebGLRenderTarget | null = null
    // In the room's own shadows: the sun's map fitted round the table, as when the eye is there, not round the eye
    // wherever it is (the wing, the garden); there the room would be photographed in full sun, and every room lit by
    // the photograph too bright. The map is drawn for the eye again at the next frame.
    this.room.setShadowFocus(null)
    this.renderer.shadowMap.needsUpdate = true
    this.shadowsAgain = true
    // The tool roll is on the table, whether or not the room is drawn from where the eye is.
    const roll = this.kit.roll.visible
    this.kit.roll.visible = true
    this.house.asAtTable(() => { env = photograph(this.pmrem, this.scene, 0.035, 0.1, 60, { size: 128, position: new Vector3(0, 1.5, 0.4) }) })
    this.kit.roll.visible = roll
    this.env = env as unknown as WebGLRenderTarget
    hidden.forEach((o, i) => { o.visible = was[i] as boolean })
    this.roomStale = false
    old?.dispose()
  }

  // ------------------------------------------------------------ picking

  private setRay () {
    this.ray.origin.setFromMatrixPosition(this.camera.matrixWorld)
    this.ray.direction.set(this.pointer.x, this.pointer.y, 0.5).unproject(this.camera).sub(this.ray.origin).normalize()
  }

  /** Distance along the ray to a sphere, or -1. */
  private hitSphere (c: Vector3, r: number): number {
    const oc = c.clone().sub(this.ray.origin)
    const s = oc.dot(this.ray.direction)
    if (s < 0) { return -1 }
    return oc.lengthSq() - s * s < r * r ? s : -1
  }

  private updateHover () {
    // With a tree in the hands, or from above, nothing is taken up: no tool, no pot, no clipping.
    if (this.carry || this.state.aerial || this.flight) { this.hover = null; this.showHover(); return }
    this.setRay()
    const O = this.ray.origin; const D = this.ray.direction
    const tool = this.state.settings.tool
    const empty = this.empty
    let best: Hover | null = null
    let bestScore = Infinity

    // Clippings: a sphere around each is close enough.
    const oc = new Vector3()
    for (const p of this.pieces) {
      if (p.state !== 'free') { continue }
      for (const cp of p.body.points) {
        oc.copy(cp.local).applyQuaternion(p.body.quat).add(p.body.pos).sub(O)
        const s = oc.dot(D)
        if (s < 0) { continue }
        const d2 = oc.lengthSq() - s * s
        const rr = Math.max(cp.r * 1.3, 0.035)
        // A clipping lying against the tree is still the easier thing to mean.
        if (d2 < rr * rr && s - 0.25 < bestScore) { bestScore = s - 0.25; best = { kind: 'piece', piece: p } }
      }
    }

    // With the tweezers in hand, a weed or a stone under the pointer is what
    // is meant, whatever foliage hangs in front of it.
    if (tool === 'tweezers' && !empty) {
      for (const spec of this.trees) {
        if (!this.workable(spec)) { continue }
        const hit = this.hitSoil(spec)
        if (hit && hit.hover.kind !== 'soil' && hit.s < bestScore + 100) { best = hit.hover; bestScore = -1e6 }
      }
    }

    // Branches of the trees on the table: nearest approach of the ray to each
    // segment, with a little slack so thin twigs are not fiddly to hit. The
    // tweezers only take what they can pinch; the wire tool takes no wood.
    const lo = new Vector3(); const ld = new Vector3(); const u = new Vector3(); const w0 = new Vector3(); const c = new Vector3()
    const snap = [0, 0.011, 0.03][this.state.settings.snap] as number
    if (!empty) {
      for (const spec of this.trees) {
        if (!this.workable(spec)) { continue }
        if (this.hitSphere(spec.mid(c), spec.radius + 0.05) < 0) { continue }
        spec.toLocalRay(O, D, lo, ld)
        for (const n of spec.wood.nodes) {
          const par = n.parent
          if (!par || !par.parent || n.pos.y < 0.004) { continue }
          if (tool === 'tweezers' && n.radius > TOOL_REACH.tweezers) { continue }
          if (tool === 'wire' && n.radius > WIRE_REACH) { continue }
          u.copy(n.pos).sub(par.pos)
          w0.copy(lo).sub(par.pos)
          const b = ld.dot(u); const cc = u.dot(u); const d = ld.dot(w0); const e = u.dot(w0)
          const den = cc - b * b
          let t = den > 1e-9 ? (e - b * d) / den : 0
          t = clamp(t)
          const s = t * b - d
          if (s < 0.05) { continue }
          const px = lo.x + ld.x * s - (par.pos.x + u.x * t)
          const py = lo.y + ld.y * s - (par.pos.y + u.y * t)
          const pz = lo.z + ld.z * s - (par.pos.z + u.z * t)
          const dist = Math.hypot(px, py, pz)
          const radius = lerp(par.radius, n.radius, t)
          const tol = Math.max(radius, 0.005 + 0.0045 * s)
          if (dist > tol) { continue }
          // Wood the pointer is squarely on beats a twig it merely passes near.
          const score = dist < radius ? s - Math.min(radius, 0.03) * 6 : s + (dist / tol) * 0.03 + 100
          if (score < bestScore) {
            bestScore = score
            // Close to where a side branch leaves its parent, the cut jumps to the base.
            if (snap > 0 && par.children[0] !== n && t * Math.sqrt(cc) < snap) { t = 0 }
            best = { kind: 'cut', spec, node: n, t, radius, point: spec.toWorld(new Vector3(par.pos.x + u.x * t, par.pos.y + u.y * t, par.pos.z + u.z * t)) }
          }
        }
      }
    }

    if (!best) {
      let near = Infinity
      // The tools in the roll.
      const at = new Vector3()
      for (const id of TOOL_ORDER) {
        this.kit.slot(id, at)
        for (const dz of [-0.14, 0, 0.14]) {
          const s = this.hitSphere(c.set(at.x, at.y, at.z + dz), 0.08)
          // The place of the tool in the hand is a place to put it down.
          if (s > 0 && s < near) { near = s; best = { kind: 'tool', tool: id } }
        }
      }
      // The book on the table.
      { const s = this.hitSphere(BOOK, 0.17); if (s > 0 && s < near) { near = s; best = { kind: 'book' } } }
      // The can, a pot to turn, or a tree on the shelf.
      if (this.can.idle && this.state.settings.showCan) {
        const s = this.hitSphere(this.can.centre, 0.17)
        if (s > 0 && s < near) { near = s; best = { kind: 'can' } }
      }
      for (const spec of this.trees) {
        if (spec.moving) { continue }
        if (this.workable(spec)) {
          // The soil, for the tweezers: weeds to pull, stones to lift or set down.
          if (tool === 'tweezers' && !empty) {
            const hit = this.hitSoil(spec)
            if (hit && hit.s < near) { near = hit.s; best = hit.hover }
          }
          const s = this.hitBase(spec, tool !== 'tweezers' || empty)
          if (s > 0 && s < near) { near = s; best = tool === 'wire' && !empty ? { kind: 'wire', spec } : { kind: 'turn', spec } }
        } else {
          const s = this.hitSphere(spec.mid(c), spec.radius * 0.75)
          // On the shelf a click brings it to the table; anywhere else it is gone to and looked at.
          if (s > 0 && s < near) { near = s; best = spec.where === 'shelf' ? { kind: 'shelf', spec } : { kind: 'tree', spec } }
        }
      }
      // With nothing in the hand a tree on the table is only looked at: the round of its crown is near enough.
      if (empty && !best && !this.state.walk) {
        for (const spec of this.trees) {
          if (!this.workable(spec)) { continue }
          const s = this.hitSphere(spec.mid(c), spec.radius * 0.8)
          if (s > 0 && s < near) { near = s; best = { kind: 'tree', spec } }
        }
      }
    }
    this.hover = best
    this.showHover()
  }

  /** Where the ray meets the soil of a pot, and what is there. */
  private hitSoil (spec: Specimen): { s: number, hover: Hover } | null {
    const O = this.ray.origin; const D = this.ray.direction
    if (D.y > -0.02) { return null }
    const y = spec.group.position.y + spec.pot.soilY + 0.012
    const s = (y - O.y) / D.y
    if (s <= 0) { return null }
    const world = new Vector3(O.x + D.x * s, y, O.z + D.z * s)
    const local = spec.worldToPot(world.clone())
    if (spec.pot.soilAt(local.x, local.z) === null) { return null }
    for (let i = 0; i < spec.weeds.length; i++) {
      const w = spec.weeds[i] as { x: number, z: number }
      if (Math.hypot(w.x - local.x, w.z - local.z) < 0.055) { return { s, hover: { kind: 'weed', spec, index: i, point: world } } }
    }
    for (let i = 0; i < spec.stones.length; i++) {
      const st = spec.stones[i] as { x: number, z: number, s: number }
      if (Math.hypot(st.x - local.x, st.z - local.z) < st.s * 1.2) { return { s, hover: { kind: 'stone', spec, index: i, point: world } } }
    }
    if (Math.hypot(local.x, local.z) < spec.tree.girth * 1.6) { return null }
    // A stone needs room: not hard against the wall of the pot.
    if (!spec.pot.inside(local.x, local.z, 0.2)) { return null }
    return { s, hover: { kind: 'soil', spec, x: local.x, z: local.z, point: world } }
  }

  /**
   * Distance along the ray to the base of a tree (its stand, its pot, or
   * the soil in it), or -1.
   */
  private hitBase (spec: Specimen, soil: boolean): number {
    const O = this.ray.origin; const D = this.ray.direction
    const p = spec.group.position
    let best = -1
    const take = (s: number) => { if (s > 0 && (best < 0 || s < best)) { best = s } }
    // The pot, as an upright cylinder.
    const ox = O.x - p.x; const oz = O.z - p.z
    const rr = spec.pot.radius * 0.94
    const a = D.x * D.x + D.z * D.z
    const b = 2 * (ox * D.x + oz * D.z)
    const c = ox * ox + oz * oz - rr * rr
    const disc = b * b - 4 * a * c
    if (disc >= 0 && a > 1e-9) {
      const s = (-b - Math.sqrt(disc)) / (2 * a)
      const y = O.y + D.y * s
      if (y > p.y + spec.pot.standTop - 0.01 && y < p.y + spec.pot.rimY + 0.01) { take(s) }
    }
    // The top of the stand, and the soil.
    if (D.y < -0.02) {
      const st = (p.y + spec.pot.standTop - O.y) / D.y
      if (Math.abs(O.x + D.x * st - p.x) < spec.pot.stand.hx && Math.abs(O.z + D.z * st - p.z) < spec.pot.stand.hz) { take(st) }
      if (soil) {
        const ss = (p.y + spec.pot.soilY - O.y) / D.y
        const local = spec.worldToPot(new Vector3(O.x + D.x * ss, p.y + spec.pot.soilY, O.z + D.z * ss))
        if (spec.pot.soilAt(local.x, local.z) !== null) { take(ss) }
      }
    }
    return best
  }

  /** True when the camera is on one tree and this is another: a click then means "look at this one". */
  private elsewhere (spec: Specimen) { return this.camTree !== -1 && this.camTree !== spec.id }

  /** Whether the tool in hand can take this wood. */
  private reaches (h: Extract<Hover, { kind: 'cut' }>) {
    const tool = this.state.settings.tool
    return h.radius <= (tool === 'wire' ? WIRE_REACH : TOOL_REACH[tool] ?? 0)
  }

  private showHover () {
    const h = this.hover
    const el = this.renderer.domElement
    for (const t of this.trees) { t.highlight(h && h.kind === 'cut' && h.spec === t ? h.node : null) }
    let cursor = 'default'
    if (this.showing) {
      this.marker.visible = false
    } else if (h && h.kind === 'cut') {
      const ok = this.reaches(h)
      // A cut aimed from the branch view with the hand empty is marked, but no tool comes to it.
      if (this.empty) {
        this.kit.hold(false)
      } else {
        this.kit.hold(true)
        this.kit.place(h.point, h.spec.dirToWorld(h.node.dir.clone()), this.camera, h.radius)
        // A finger is not followed by a hand: the tool is simply there.
        if (!this.byMouse) { this.kit.settle() }
        cursor = 'none'
      }
      this.marker.visible = true
      this.marker.position.copy(h.point)
      this.marker.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), h.spec.dirToWorld(h.node.dir.clone()))
      this.marker.scale.setScalar(Math.max(h.radius * 1.5, 0.006))
      ;(this.marker.material as unknown as { color: Color }).color.set(ok ? '#ff5a2a' : '#8a8a8a')
    } else if (h && (h.kind === 'soil' || h.kind === 'stone' || h.kind === 'weed')) {
      this.kit.hold(true)
      this.kit.point(h.point, this.camera)
      if (!this.byMouse) { this.kit.settle() }
      this.marker.visible = false
      cursor = 'none'
    } else {
      this.marker.visible = false
      if (!this.empty && this.inHand()) {
        // Over anything else the tool still rides under the pointer, as it would in the hand, until it is put down.
        this.setRay()
        const reach = clamp(this.camera.position.distanceTo(this.controls.target) * 0.82, 1.2, 4.5)
        this.kit.hold(true)
        this.kit.point(this.ray.origin.clone().addScaledVector(this.ray.direction, reach), this.camera)
      } else if (this.byMouse || this.empty) {
        this.kit.hold(false)
      } else {
        this.kit.drop()
      }
      cursor = !h ? 'default' : h.kind === 'turn' ? 'ew-resize' : h.kind === 'shelf' || h.kind === 'tool' || h.kind === 'wire' || h.kind === 'book' || h.kind === 'tree' ? 'pointer' : 'grab'
    }
    el.style.cursor = cursor
    // Tell the interface what is under the pointer.
    const prev = this.state.hover
    const plain: HoverInfo | null = !h
      ? null
      : h.kind === 'cut'
        ? { kind: 'cut', share: h.spec.leafShare(h.node), ok: this.reaches(h), saw: this.sawing ? this.sawing.progress : 0, look: this.elsewhere(h.spec) }
        : h.kind === 'tool'
          ? { kind: 'tool', tool: h.tool, down: h.tool === this.state.settings.tool && !this.empty }
          : h.kind === 'tree' ? { kind: 'tree', species: h.spec.speciesId } : { kind: h.kind }
    // On foot, what the hands would do comes first.
    const next = this.state.walk && (this.aimAt || this.carry) ? this.aimInfo() : this.state.walk && this.feedAt ? { kind: 'feed' as const } : plain
    const same = JSON.stringify(prev) === JSON.stringify(next)
    const spec = h && 'spec' in h ? h.spec : null
    if (spec && h && h.kind !== 'shelf' && spec.id !== this.state.focus) { this.state.focus = spec.id; this.state.hover = next; this.pushState(); return }
    if (!same) { this.state.hover = next; this.pushState() }
  }

  /** Whether a tool should be shown riding the pointer: a mouse, inside the room, doing nothing else. */
  private inHand () {
    return this.byMouse && this.pointerInside && !this.state.walk && !this.state.aerial && !this.down && !this.drag && !this.turn && !this.can.held && !this.askNext
  }

  private setPointer (ev: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointer.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1)
  }

  private onOrbit = () => { this.camGoal = null }

  private onMove = (ev: PointerEvent) => {
    this.pointerInside = true
    this.byMouse = ev.pointerType === 'mouse'
    this.setPointer(ev)
    if (this.drag) {
      this.setRay()
      const hit = this.ray.intersectPlane(this.drag.plane, new Vector3())
      if (hit) {
        hit.y = Math.max(hit.y, 0.04)
        this.drag.piece.body.target.copy(hit)
        this.room.setBasketGlow(Math.hypot(hit.x - BASKET.x, hit.z - BASKET.z) < BASKET.r * 1.5)
      }
      return
    }
    if (this.turn) {
      const dx = ev.clientX - this.turn.x
      if (Math.abs(dx) > 4) { this.turn.moved = true }
      if (this.turn.moved) { this.turn.spec.setYaw(this.turn.yaw + dx * 0.012) }
      return
    }
    if (this.can.held) {
      this.setRay()
      const hit = this.ray.intersectPlane(new Plane(UP, -0.62), new Vector3())
      if (hit) { this.can.moveTo(clamp(hit.x, -3, 3), clamp(hit.z, -1.9, 1.7)) }
      return
    }
    const bend = this.bending
    if (bend) {
      // The grabbed point follows the pointer, in the plane that faces the camera, about the joint.
      this.setRay()
      const hit = this.ray.intersectPlane(bend.plane, new Vector3())
      if (hit) {
        const pivot = bend.spec.toWorld((bend.node.parent as TNode).pos.clone())
        const from = bend.grab.clone().sub(pivot); const to = hit.clone().sub(pivot)
        if (from.lengthSq() > 1e-8 && to.lengthSq() > 1e-8) {
          const reach = from.length()
          const q = new Quaternion().setFromUnitVectors(from.normalize(), to.normalize())
          let angle = 2 * Math.acos(clamp(Math.abs(q.w)))
          // Wood bends only so far before it breaks: about sixty degrees in one go,
          // and never in a snap, however close to the joint it was grabbed.
          const most = Math.min(0.2, 1.05 - bend.total)
          if (angle > most && angle > 1e-6) { q.slerp(new Quaternion(), 1 - most / angle); angle = most }
          if (angle > 0.004) {
            bend.total += angle
            bend.spec.bend(bend.node, q)
            bend.grab.copy(from.applyQuaternion(q).multiplyScalar(reach).add(pivot))
            if (this.clock - bend.drawn > 0.05) { bend.drawn = this.clock; bend.spec.rebuild(this.state.settings.guide) }
          }
        }
      }
      return
    }
    if (this.looking) {
      this.feet.yaw -= (ev.clientX - this.looking.x) * 0.0042
      this.feet.pitch = clamp(this.feet.pitch - (ev.clientY - this.looking.y) * 0.0036, PITCH_MIN, PITCH_MAX)
      this.looking = { x: ev.clientX, y: ev.clientY }
      return
    }
    const saw = this.sawing
    if (saw) {
      // Every stroke takes the blade a little deeper; thick wood takes many.
      const dx = ev.clientX - saw.x; const dy = ev.clientY - saw.y
      const dist = Math.hypot(dx, dy)
      if (dist < 2) { return }
      saw.x = ev.clientX; saw.y = ev.clientY
      saw.progress += dist / (260 + saw.hover.radius * 22000)
      this.kit.saw(dist / 26, saw.hover.point)
      // The blade works its way through as the cut deepens.
      ;(this.kit as unknown as { bite: number }).bite = Math.min(1, saw.progress)
      this.kit.place(saw.hover.point, saw.hover.spec.dirToWorld(saw.hover.node.dir.clone()), this.camera, saw.hover.radius)
      const dir = Math.sign(dx || dy)
      if ((dir !== saw.dir && dist > 3) || this.clock - saw.sound > 0.16) {
        saw.dir = dir; saw.sound = this.clock
        this.audio.rasp(dir > 0, clamp(saw.hover.radius / 0.05))
      }
      if (saw.progress >= 1) {
        this.sawing = null
        // The press that sawed is used up: letting go must not count as a click.
        this.down = null
        ;(this.kit as unknown as { bite: number }).bite = 0
        this.doCut(saw.hover)
      } else {
        this.state.hover = { kind: 'cut', share: saw.hover.spec.leafShare(saw.hover.node), ok: true, saw: saw.progress, look: false }
      }
      return
    }
    const d = this.down
    if (d && d.hover && d.hover.kind === 'cut' && !this.empty && this.state.settings.tool === 'shears' && !this.elsewhere(d.hover.spec)) {
      // Pressing on a shoot and sweeping across others trims each as the
      // blades pass: twigs only, never a branch.
      if (!this.strip && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 10) { this.strip = true }
      if (this.strip) {
        this.updateHover()
        const h = this.hover
        if (h && h.kind === 'cut' && h.radius < 0.0075) { this.doCut(h) }
      }
      return
    }
    if (d && ev.pointerType !== 'mouse' && !d.hover) { return }
    if (ev.buttons && !d?.hover) { return }
    this.updateHover()
  }

  private onDown = (ev: PointerEvent) => {
    this.audio.start()
    this.controls.autoRotate = false
    if (ev.button !== 0) { return }
    this.showing = null
    this.setPointer(ev)
    this.updateHover()
    if (this.askNext) { return }
    this.down = { x: ev.clientX, y: ev.clientY, hover: this.hover }
    this.strip = false
    const h = this.hover
    // A tree looked at with an empty hand may still be dragged past, to turn the view.
    if (h && h.kind !== 'tree') {
      this.controls.enabled = false
      this.renderer.domElement.setPointerCapture(ev.pointerId)
    }
    if (h && h.kind === 'piece') {
      const p = h.piece
      const normal = this.camera.getWorldDirection(new Vector3()).negate()
      this.drag = { piece: p, plane: new Plane().setFromNormalAndCoplanarPoint(normal, p.body.pos) }
      p.body.held = true; p.body.wake(); p.body.target.copy(p.body.pos)
      this.renderer.domElement.style.cursor = 'grabbing'
    } else if (h && h.kind === 'turn') {
      this.turn = { spec: h.spec, x: ev.clientX, yaw: h.spec.yaw, moved: false }
    } else if (h && h.kind === 'can') {
      this.can.hold(true)
      this.can.moveTo(this.can.centre.x, this.can.centre.z)
      this.renderer.domElement.style.cursor = 'grabbing'
    } else if (h && h.kind === 'cut' && this.empty) {
      // Marked from the branch view; the room's click does nothing with it.
    } else if (h && h.kind === 'cut' && this.state.settings.tool === 'saw' && !this.elsewhere(h.spec)) {
      this.sawing = { hover: h, progress: 0, x: ev.clientX, y: ev.clientY, dir: 0, sound: -1 }
    } else if (h && h.kind === 'cut' && this.state.settings.tool === 'wire' && !this.elsewhere(h.spec)) {
      const normal = this.camera.getWorldDirection(new Vector3()).negate()
      this.bending = { spec: h.spec, node: h.node, grab: h.point.clone(), plane: new Plane().setFromNormalAndCoplanarPoint(normal, h.point), total: 0, drawn: 0 }
    } else if (!h && this.state.walk) {
      // On foot, dragging on nothing turns the head.
      this.looking = { x: ev.clientX, y: ev.clientY }
      this.renderer.domElement.setPointerCapture(ev.pointerId)
    }
  }

  private onUp = (ev: PointerEvent) => {
    const d = this.down
    this.down = null
    this.controls.enabled = !this.state.walk && !this.flight
    // A finger held long enough has asked: lifting it does nothing more.
    if (this.pressAsked) {
      this.pressAsked = false
      this.looking = null; this.turn = null
      if (this.state.aerial) { this.controls.autoRotate = true }
      return
    }
    if (this.askNext && ev.button === 0) {
      this.askNext = false
      this.ask(ev)
      return
    }
    if (this.state.aerial) { this.controls.autoRotate = true; return }
    if (this.looking) {
      this.looking = null
      // A click, not a drag: on a tree within reach it is picked up, on a spot the tree in the hands is set down, on a screen the screen slides.
      if (d && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 8) {
        this.setPointer(ev)
        this.interact(true)
      }
      return
    }
    if (this.bending) {
      const b = this.bending
      this.bending = null
      if (b.total > 0.01) {
        b.spec.rebuild(this.state.settings.guide)
        this.worldDirty = true
        this.audio.click()
        this.log('bent', { deg: Math.round(b.total * 57.3) })
      } else if (b.node.wired) {
        // A click with the cutter on a wired limb takes the wire off; the bend stays.
        b.spec.tree.wire(b.node, false)
        b.spec.rebuild(this.state.settings.guide)
        this.audio.snip(0)
        this.log('wireOff')
      } else {
        this.log('wireHow')
      }
      this.saveSoon()
      this.updateHover()
      return
    }
    if (this.drag) {
      const p = this.drag.piece
      this.drag = null
      p.body.held = false
      this.room.setBasketGlow(false)
      const b = p.body.pos
      if (Math.hypot(b.x - BASKET.x, b.z - BASKET.z) < BASKET.r * 1.5 && b.y < BASKET.h + 0.9) { this.bin(p) }
      this.updateHover()
      return
    }
    if (this.turn) {
      const t = this.turn
      this.turn = null
      if (t.moved) {
        this.worldDirty = true
        this.saveSoon()
      } else if (this.state.walk) {
        // On foot a click on a pot picks the tree up.
        this.interact(true)
      } else {
        // A click on a pot, without turning it: look at that tree and circle it.
        this.setFocus(t.spec.id, true)
      }
      return
    }
    if (this.can.held) {
      this.can.hold(false)
      this.updateHover()
      return
    }
    if (this.sawing) {
      // Let go before the wood is through: the cut is left unfinished.
      if (this.sawing.progress > 0.02) { this.log('sawMore') }
      this.sawing = null
      ;(this.kit as unknown as { bite: number }).bite = 0
      this.updateHover()
      return
    }
    const still = d && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 8
    if (d && d.hover && still && !this.strip) {
      const h = d.hover
      if (h.kind === 'cut') { if (this.elsewhere(h.spec)) { this.setFocus(h.spec.id, true) } else { this.tryCut(h, false) } }
      if (h.kind === 'shelf' || h.kind === 'tree') {
        // On foot a tree is picked up; from the table, one on the shelf is brought over and one elsewhere is gone to.
        if (this.state.walk) { this.setPointer(ev); this.interact(true) } else if (h.kind === 'shelf') { this.moveTree(h.spec.id, 'table') } else { this.setFocus(h.spec.id, true) }
      }
      if (h.kind === 'tool') { this.setTool(h.tool) }
      if (h.kind === 'book') { this.state.guide++; this.audio.slide(); this.pushState() }
      if (h.kind === 'wire') { this.toggleWire(h.spec) }
      if (h.kind === 'weed') { this.pullWeed(h.spec, h.index) }
      if (h.kind === 'stone') { this.liftStone(h.spec, h.index) }
      if (h.kind === 'soil') { this.setStone(h.spec, h.x, h.z) }
    }
    this.strip = false
    if (ev.pointerType !== 'mouse') {
      this.hover = null; this.showHover()
    }
  }

  private onLeave = () => {
    this.pointerInside = false
    if (!this.drag && !this.turn && !this.can.held && !this.sawing && !this.bending) { this.hover = null; this.showHover() }
  }

  // ------------------------------------------------------------ asking

  // What is this? Everywhere, on everything, the same ways: right-click
  // without dragging, a click after the ? button, a finger held still, and on
  // foot the ? key, which asks about the middle of the view.
  private onContext = (ev: MouseEvent) => { ev.preventDefault() }
  private onAskDown = (ev: PointerEvent) => {
    if (ev.button === 2) { this.asking = { x: ev.clientX, y: ev.clientY } }
    // A screen has no right button: a finger held still asks instead.
    if (ev.pointerType !== 'mouse' && ev.isPrimary && !this.askNext) {
      this.cancelPress()
      const x = ev.clientX; const y = ev.clientY
      this.press = { id: ev.pointerId, x, y, timer: window.setTimeout(() => this.pressed(x, y), LONG_PRESS) }
    }
  }

  private onAskMove = (ev: PointerEvent) => {
    const p = this.press
    if (p && ev.pointerId === p.id && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 10) { this.cancelPress() }
    // Waiting to ask, the pointer is looked under now and then, and the cursor says whether anything there would answer.
    if (this.askNext && ev.pointerType === 'mouse') {
      const now = performance.now()
      if (now - this.askLooked > 90) {
        this.askLooked = now
        this.setPointer(ev)
        this.renderer.domElement.toggleAttribute('data-ask', !!this.answerAt(this.pointer))
      }
    }
  }

  private onAskCancel = () => { this.cancelPress(); this.asking = null }

  private cancelPress () {
    if (this.press) { window.clearTimeout(this.press.timer); this.press = null }
  }

  /** A finger has been held still long enough: ask, unless it is busy carrying, bending or sawing something. */
  private pressed (x: number, y: number) {
    this.press = null
    if (this.drag || this.can.held || this.sawing || this.bending || this.strip || this.turn?.moved) { return }
    this.pressAsked = true
    this.looking = null
    this.turn = null
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.askWith(new Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1))
  }

  private onAskUp = (ev: PointerEvent) => {
    if (this.press && ev.pointerId === this.press.id) { this.cancelPress() }
    const a = this.asking
    this.asking = null
    if (ev.button === 2 && a && Math.hypot(ev.clientX - a.x, ev.clientY - a.y) < 6) { this.ask(ev) }
  }

  /** Find what is under the pointer and say what it is called. */
  private ask (ev: PointerEvent) {
    this.setPointer(ev)
    this.askWith(this.pointer)
  }

  /** On foot, the ? key: what is in the middle of the view, where the small ring is. */
  askCentre () { this.askWith(new Vector2(0, 0)) }

  /** The nearest named thing at a point of the screen (-1..1 each way). */
  private answerAt (at: Vector2): Answer | null {
    this.caster.setFromCamera(at, this.camera)
    // Far enough for the hills across the valley.
    this.caster.far = 1500
    // Things that swim and drift (instances never culled, so never re-bounded) are found where they are now, not where they started.
    this.scene.traverse((o) => { const m = o as InstancedMesh; if (m.isInstancedMesh && !m.frustumCulled) { m.boundingSphere = null } })
    return answer(this.caster.intersectObjects(this.scene.children, true), new Set<Object3D>([this.kit.hand, this.marker]))
  }

  private askWith (at: Vector2) {
    const a = this.answerAt(at)
    // A tree in a pot is shown whole, pot and stand and all.
    const tree = a?.key.startsWith('species:') ? this.trees.find(t => { for (let o: Object3D | null = a.mesh; o; o = o.parent) { if (o === t.group) { return true } } return false }) : undefined
    if (a && tree) { a.owner = tree.group }
    const own = a && !tree ? this.collection.ownerOf(a.mesh) : null
    if (a && own) { a.owner = own }
    if (a && (a.key === 'pot' || a.key === 'stand')) {
      // Spots: the pot of a tree in the hands is about carrying; of one in the alcove, about showing a tree there.
      const owner = this.trees.find(t => { for (let o: Object3D | null = a.mesh; o; o = o.parent) { if (o === t.group) { return true } } return false })
      if (owner === this.carry?.spec) { a.key = 'hakobu' } else if (owner && (owner.where === 'toko' || owner.where === 'jiita' || owner.where === 'genkan')) { a.key = 'kazari' }
    }
    this.closeLook()
    this.asked = a
    this.state.about = a?.key ?? null
    this.state.aboutAt = a ? whereIs(a.point, a.key) : null
    const v = a ? a.point.clone().project(this.camera) : null
    this.state.aboutXY = v ? [(v.x + 1) / 2, (1 - v.y) / 2] : null
    if (a) { this.audio.click() }
    this.pushState()
  }

  /** Put the question away. */
  closeAbout () { this.closeLook(); this.asked = null; this.state.about = null; this.state.aboutAt = null; this.state.aboutXY = null; this.pushState() }
  /** Show an entry from things.ts by its key: a card with words only, as nothing in the scene was pointed at. */
  showAbout (key: string) { this.closeLook(); this.asked = null; this.state.about = key; this.state.aboutAt = null; this.state.aboutXY = null; this.audio.click(); this.pushState() }

  /**
   * The card's small view of the thing asked about, drawn into its canvas by
   * a renderer of its own (lookView.ts). Whether there was a thing to show.
   */
  openLook (canvas: HTMLCanvasElement): boolean {
    this.closeLook()
    if (!this.asked) { return false }
    const u = this.assets.uniforms
    try {
      this.look = new LookView(canvas, this.asked, { wind: [u.uTime, u.uBreeze], sunDir: u.uSunDir, sun: u.uSun, main: this.renderer }, this.camera.position.clone())
    } catch (e) {
      // No context to be had (too many open, or none at all): the card keeps its words.
      console.warn(e)
      return false
    }
    return true
  }

  /** Let the card's view go: its renderer, its context and everything it made. */
  closeLook () { this.look?.dispose(); this.look = null }

  /** Back to how the card's view first showed the thing. */
  resetLook () { this.look?.reset() }

  // ------------------------------------------------------------ on foot

  /** Get up and walk about, or kneel at the table again. */
  setWalk (on: boolean) {
    if (on === this.state.walk) { return }
    // Leaving the walk from the driver's seat, one steps out first, and the car stays where it stopped.
    if (!on && this.drive?.car) { this.leaveCar() }
    if (on && this.state.aerial) { this.leaveAerial(false) }
    this.state.walk = on
    this.controls.enabled = !on
    this.controls.autoRotate = false
    this.camGoal = null
    this.camTree = -1
    if (on) {
      // Stand up where the camera is, facing the way it faces.
      const p = this.camera.position
      const f = this.feet
      f.x = p.x; f.z = p.z
      if (!this.viewSpot) { f.x = clamp(p.x, -4.3, 4.3); f.z = clamp(p.z, -4.3, 4.3) }
      const under = floorAt(f.x, f.z)
      if (!under || !this.clear(f.x, f.z, under.y)) { f.x = 0.2; f.z = 2.9 }
      this.goTo(this.controls.target.clone(), null, null, false)
      const d = this.camera.getWorldDirection(new Vector3())
      f.yaw = Math.atan2(-d.x, -d.z); f.pitch = clamp(Math.asin(clamp(d.y, -1, 1)), -0.6, 0.4)
      f.fwd = f.side = 0; f.vx = f.vz = 0
      this.head = { yaw: 0, pitch: 0, vy: 0, vp: 0 }
      // Up from the table one starts on the knees, at the height the table was being looked at from,
      // and the eye eases from where the camera was.
      f.y = floorAt(f.x, f.z)?.y ?? FLOOR
      this.stepGone = 0
      this.state.kneel = true
      f.eye = clamp(p.y - f.y, KNEEL * 0.8, EYE * 1.2)
    } else {
      // Sitting down again, a tree still in the hands goes back where it came from.
      if (this.carry) { this.putBack() }
      this.aimAt = null
      this.rings.count = 0
      this.state.kneel = false
      this.underfoot = null
      this.frameAll(false)
    }
    this.pushState()
  }

  /** Kneel at the height of someone sitting at the table, or stand up. Only on foot. */
  setKneel (on: boolean) {
    if (!this.state.walk || on === this.state.kneel) { return }
    this.state.kneel = on
    this.pushState()
  }

  /** Which way the walker is being told to go: -1, 0 or 1 on each axis. */
  setMove (fwd: number, side: number) { this.feet.fwd = fwd; this.feet.side = side }

  /** Which way the walker is being told to look: -1, 0 or 1, to the left and up. */
  setLook (yaw: number, pitch: number) { this.head.yaw = yaw; this.head.pitch = pitch }

  /** Turn the head at an even rate while a key is held, easing to it and away from it. */
  private turnHead (dt: number) {
    const h = this.head; const f = this.feet
    const ease = (v: number, want: number, full: number) => {
      const most = full / (want ? TURN_IN : TURN_OUT) * dt
      const goal = want * full
      return Math.abs(goal - v) <= most ? goal : v + Math.sign(goal - v) * most
    }
    h.vy = ease(h.vy, h.yaw, TURN_RATE)
    h.vp = ease(h.vp, h.pitch, NOD_RATE)
    f.yaw += h.vy * dt
    const pitch = clamp(f.pitch + h.vp * dt, PITCH_MIN, PITCH_MAX)
    // At the end of its travel the head stops there, rather than easing back from beyond it.
    if (pitch !== f.pitch + h.vp * dt) { h.vp = 0 }
    f.pitch = pitch
  }

  /** Whether a person standing on a floor at height `from` can stand at a point: the plan of the house says. */
  private clear (x: number, z: number, from: number): boolean {
    if (!standable(x, z, from, this.house.open)) { return false }
    // Trees set down on the verandas are walked round; the other spots stand on furniture that already is.
    for (const t of this.trees) {
      if ((t.where !== 'south' && t.where !== 'west') || t === this.carry?.spec) { continue }
      const p = t.group.position
      if (Math.hypot(x - p.x, z - p.z) < Math.max(t.pot.stand.hx, t.pot.stand.hz) + SOLID_GAP) { return false }
    }
    // The collection's stands on the open lawn.
    for (const c of this.collection.solids) { if (Math.hypot(x - c.x, z - c.z) < c.r + SOLID_GAP) { return false } }
    // Outside, the car and the truck are walked round, wherever they were left.
    const v = this.land?.vehicles
    if (v && !inPlot(x, z, 0) && v.blocks(x, z, SOLID_GAP)) { return false }
    return true
  }

  /** Slide the door the walker is facing, if one is near enough. Returns whether one moved. */
  useDoor (): boolean {
    if (!this.state.walk) { return false }
    const f = this.feet
    const d = this.house.facing(f.x, f.z, f.yaw)
    if (!d) { return false }
    this.slideDoor(d.plan.id)
    return true
  }

  // ------------------------------------------------------------ carrying a tree

  /**
   * What E does on foot, and a click: pick up the tree aimed at, set the one
   * in the hands down on the spot aimed at, or slide the door in front. With
   * a tree in the hands and nothing to set it on or slide, it goes back
   * where it came from. `byPointer`: a click, aimed where the pointer is.
   */
  interact (byPointer = false): boolean {
    if (!this.state.walk) { return false }
    this.audio.start()
    // At the wheel, E gets out; beside a driver's door, it gets in.
    if (this.drive?.car) { if (!byPointer) { this.getOut() } return true }
    if (!byPointer && this.state.door && !this.carry) { this.getIn(this.state.door); return true }
    const aim = this.findAim(byPointer)
    if (aim?.kind === 'lift') { this.lift(aim.spec); return true }
    if (aim?.kind === 'take') { this.takeTree(aim.id); return true }
    if (aim?.kind === 'set') { this.setDown(aim.spot); return true }
    if (aim?.kind === 'big') { this.log('tooBig', { place: aim.spot.place }); return true }
    // At the pond's edge: a pinch of food for the koi.
    const food = this.feedPoint(byPointer)
    if (food && this.house.garden?.feed(food.x, food.z)) { return true }
    // Nothing for the hands: the door in front, if there is one.
    if (byPointer) {
      this.caster.setFromCamera(this.pointer, this.camera)
      const door = this.house.pick(this.caster, this.camera.position)
      if (door) { this.slideDoor(door.plan.id); return true }
    } else if (this.useDoor()) {
      return true
    }
    if (this.carry) { this.putBack(); return true }
    return false
  }

  /** Put the tree in the hands back where it was picked up. */
  putBack () {
    const c = this.carry
    if (!c) { return }
    this.carry = null; this.aimAt = null
    this.state.carrying = -1
    const t = c.spec
    t.setCarried(false)
    t.group.rotation.x = t.group.rotation.z = 0
    // Within sight it is carried back; from another part of the house it is simply there again.
    const sp = this.spotOf(t)
    const near = this.house.shown.includes(sp.zone)
    this.layout(true, undefined, { spec: t, dur: near ? 0.7 : 0 })
    if (near) { this.audio.potDown(sp.rest, 0.7) }
    this.showHover()
    this.pushState()
  }

  private lift (t: Specimen) {
    if (t.moving || this.carry) { return }
    this.carry = { spec: t, pos: t.group.position.clone(), turn: t.group.rotation.y, phase: 0 }
    // Lifting it shakes its snow off.
    this.treeSnow.shake(t)
    this.aimAt = null
    this.state.carrying = t.id
    this.state.focus = t.id
    if (this.camTree === t.id) { this.camTree = -1 }
    t.setCarried(true)
    this.hover = null
    this.audio.potUp()
    // The others on the table stay where they are until this one is set down somewhere.
    this.worldDirty = true
    this.room.setAlcoveTree(this.trees.some(o => o.where === 'toko' && o !== t))
    this.showHover()
    this.pushState()
  }

  /**
   * Pick up one of the garden's own trees: from now on it is a working tree,
   * saved and cared for, standing (until set down elsewhere) on the spot it
   * came from; the collection leaves that place to it.
   */
  private takeTree (id: string) {
    if (this.carry) { return }
    const d = this.collection.take(id, this.nextId++, this.state.day)
    if (!d) { return }
    const spec = this.adopt(d)
    this.layout(false)
    spec.group.visible = true
    this.collection.setOccupied(this.occupiedSpots())
    this.saveSoon()
    this.lift(spec)
  }

  /** The spots a working tree stands on (one in the hands keeps its own). */
  private occupiedSpots (): Set<string> {
    const out = new Set<string>()
    for (const t of this.trees) { if (t.where !== 'table') { out.add(`${t.where}:${t.slot}`) } }
    return out
  }

  /**
   * Once a frame: the garden's own trees, at the level the eye wants. The
   * player's trees drawn near the eye outdoors count against how many may be
   * drawn full at once.
   */
  private stepCollection (aloft: boolean) {
    const eye = this.camera.position
    this.collection.setOccupied(this.occupiedSpots())
    let near = 0
    for (const t of this.trees) {
      if (!t.group.visible || t.where === 'table' || t.where === 'shelf' || t.where === 'toko' || t.where === 'jiita') { continue }
      if (eye.distanceTo(t.group.position) < 8.6) { near++ }
    }
    this.collection.update(eye, this.house.shown, aloft, near, this.camera.getWorldDirection(new Vector3()))
  }

  private setDown (sp: Spot) {
    const c = this.carry
    if (!c) { return }
    const t = c.spec
    this.carry = null; this.aimAt = null
    this.state.carrying = -1
    t.setCarried(false)
    t.group.rotation.x = t.group.rotation.z = 0
    const wasTable = t.where === 'table'
    t.where = sp.place; t.slot = sp.place === 'table' ? 99 : sp.slot
    // Only a tree on the table casts a shadow; its meshes are redrawn when that changes.
    if (wasTable !== (sp.place === 'table')) { t.stale = true }
    this.layout(true, undefined, { spec: t, dur: SET_DOWN })
    this.audio.potDown(sp.rest, SET_DOWN)
    this.log('placed', { species: t.speciesId, place: sp.place })
    this.showHover()
    this.pushState()
  }

  /** Where a tree may be set down now: the empty spots, and the table's next place if it has one. */
  private targets (): Array<{ spot: Spot, at: Vector3 }> {
    const out: Array<{ spot: Spot, at: Vector3 }> = []
    const onTable = this.table().length
    if (onTable < MAX_TABLE) { out.push({ spot: SPOTS[0] as Spot, at: tableSpot(onTable, onTable + 1) }) }
    for (const sp of SPOTS) {
      if (sp.place !== 'table' && this.spotFree(sp, this.carry?.spec)) { out.push({ spot: sp, at: sp.at }) }
    }
    return out
  }

  /**
   * Where a pinch of food would land: the water where the pointer (or the
   * eye) meets it, within reach, with the walker at the pond's edge and
   * nothing in the hands; failing that, the water a little way ahead.
   */
  private feedPoint (byPointer: boolean): Vector3 | null {
    if (!this.state.walk || this.carry || !this.house.garden || !this.house.shown.includes('west')) { return null }
    const f = this.feet
    if (pondSdf(f.x, f.z) > FEED_EDGE) { return null }
    const near = (p: Vector3) => Math.hypot(p.x - f.x, p.z - f.z) <= REACH && pondSdf(p.x, p.z) < -0.25
    for (const r of byPointer ? [true] : this.pointerInside ? [true, false] : [false]) {
      this.aimRay(r)
      const hit = this.ray.intersectPlane(WATER, new Vector3())
      if (hit && near(hit)) { return hit }
    }
    if (byPointer) { return null }
    for (const d of [1.4, 1.9, 2.5]) {
      const p = new Vector3(f.x - Math.sin(f.yaw) * d, WATER_Y, f.z - Math.cos(f.yaw) * d)
      if (near(p)) { return p }
    }
    return null
  }

  /** The ray from the eye along the pointer, or straight ahead. */
  private aimRay (byPointer: boolean) {
    if (byPointer) { this.setRay(); return }
    this.ray.origin.setFromMatrixPosition(this.camera.matrixWorld)
    this.camera.getWorldDirection(this.ray.direction)
  }

  /**
   * What the walker is aiming at with the pointer (or, for a key, the
   * pointer if it is over the picture, else straight ahead): within reach,
   * not through a wall, the nearest along the ray.
   */
  private findAim (byPointer: boolean): Aim {
    const rays = byPointer ? [true] : this.pointerInside ? [true, false] : [false]
    for (const r of rays) {
      this.aimRay(r)
      const hit = this.aimAlong()
      if (hit) { return hit }
    }
    // Nothing under the eye: the nearest within reach in the way the walker faces, so a tree in the hands need not be looked past.
    return byPointer ? null : this.aimAhead()
  }

  /** The tree or spot within reach most nearly straight ahead, within a narrow fan. */
  private aimAhead (): Aim {
    const f = this.feet
    const fx = -Math.sin(f.yaw); const fz = -Math.cos(f.yaw)
    let best: Aim = null; let bestS = Infinity
    const score = (p: Vector3) => {
      const dx = p.x - f.x; const dz = p.z - f.z
      const d = Math.hypot(dx, dz)
      if (d > REACH || d < 0.3 || walled(f.x, f.z, p.x, p.z)) { return Infinity }
      const cos = (dx * fx + dz * fz) / d
      // About thirty degrees either side.
      return cos < 0.86 ? Infinity : d * (2 - cos)
    }
    if (this.carry) {
      const held = this.carry.spec
      for (const { spot, at } of this.targets()) {
        if (!this.house.shown.includes(spot.zone)) { continue }
        const s = score(at)
        if (s < bestS) { bestS = s; best = { kind: this.fits(spot, held) ? 'set' : 'big', spot, at } }
      }
    } else {
      for (const t of this.trees) {
        if (t.moving || !t.group.visible) { continue }
        const s = score(t.group.position)
        if (s < bestS) { bestS = s; best = { kind: 'lift', spec: t } }
      }
      for (const c of this.collection.liftable()) {
        if (!this.house.shown.includes(c.zone)) { continue }
        const s = score(c.seat)
        if (s < bestS) { bestS = s; best = { kind: 'take', id: c.id, species: c.species } }
      }
    }
    return best
  }

  private aimAlong (): Aim {
    const f = this.feet
    const c = new Vector3()
    let best: Aim = null; let bestS = Infinity
    const within = (p: Vector3) => Math.hypot(p.x - f.x, p.z - f.z) <= REACH && !walled(f.x, f.z, p.x, p.z)
    if (this.carry) {
      const held = this.carry.spec
      for (const { spot, at } of this.targets()) {
        if (!within(at) || !this.house.shown.includes(spot.zone)) { continue }
        // Where the pot would stand, generously: a ball resting on the spot.
        const r = Math.max(0.5, spot.size)
        const s = this.hitSphere(c.set(at.x, at.y + r * 0.6, at.z), r)
        if (s > 0 && s < bestS) { bestS = s; best = { kind: this.fits(spot, held) ? 'set' : 'big', spot, at } }
      }
    } else {
      for (const t of this.trees) {
        if (t.moving || !t.group.visible || !within(t.group.position)) { continue }
        const a = this.hitSphere(t.mid(c), Math.max(t.radius * 0.8, 0.35))
        const b = this.hitBase(t, true)
        const s = a > 0 && b > 0 ? Math.min(a, b) : Math.max(a, b)
        if (s > 0 && s < bestS) { bestS = s; best = { kind: 'lift', spec: t } }
      }
      for (const t of this.collection.liftable()) {
        if (!this.house.shown.includes(t.zone) || !within(t.seat)) { continue }
        const s = this.hitSphere(t.mid, Math.max(t.radius * 0.8, 0.35))
        if (s > 0 && s < bestS) { bestS = s; best = { kind: 'take', id: t.id, species: t.species } }
      }
    }
    return best
  }

  /** What the line at the foot of the picture says about the hands. */
  private aimInfo (): HoverInfo | null {
    const a = this.aimAt
    if (a?.kind === 'lift') { return { kind: 'lift', species: a.spec.speciesId } }
    if (a?.kind === 'take') { return { kind: 'lift', species: a.species } }
    if (a) { return { kind: a.kind, place: a.spot.place } }
    return this.carry ? { kind: 'carry', species: this.carry.spec.speciesId } : null
  }

  /** Each frame on foot: what is aimed at, the rings on the empty spots, and the tree in the hands. */
  private stepHands (dt: number) {
    if (!this.state.walk) { return }
    const was = this.aimAt
    // What E would take: under the pointer, else under the eye, else straight ahead.
    this.aimAt = this.looking || this.down ? null : this.findAim(false)
    const same = was === this.aimAt || (!!was && !!this.aimAt && was.kind === this.aimAt.kind &&
      (was.kind === 'lift' ? was.spec === (this.aimAt as { spec: Specimen }).spec : was.kind === 'take' ? was.id === (this.aimAt as { id: string }).id : was.spot === (this.aimAt as { spot: Spot }).spot))
    const fed = !!this.feedAt
    this.feedAt = this.aimAt || this.looking || this.down ? null : this.feedPoint(false)
    if (!same || fed !== !!this.feedAt) { this.showHover() }
    this.drawRings()
    this.holdTree(dt)
  }

  /** A faint ring on each empty spot in sight, while a tree is carried; the one aimed at a little brighter. */
  private drawRings () {
    const rings = this.rings
    rings.count = 0
    if (!this.carry) { return }
    const m = RING_M; const col = RING_C
    const aimed = this.aimAt && this.aimAt.kind !== 'lift' && this.aimAt.kind !== 'take' ? this.aimAt.at : null
    const f = this.feet
    for (const { spot, at } of this.targets()) {
      if (!this.house.shown.includes(spot.zone) || Math.hypot(at.x - f.x, at.z - f.z) > 16) { continue }
      const r = spot.place === 'table' ? 0.62 : Math.min(spot.size, 0.62)
      m.makeScale(r, 1, r).setPosition(at.x, at.y + 0.004, at.z)
      rings.setMatrixAt(rings.count, m)
      const fit = this.fits(spot, this.carry.spec)
      rings.setColorAt(rings.count, col.set(at === aimed ? (fit ? '#fff6e0' : '#b9a89a') : fit ? '#9c9686' : '#5e5850'))
      rings.count++
    }
    rings.instanceMatrix.needsUpdate = true
    if (rings.instanceColor) { rings.instanceColor.needsUpdate = true }
  }

  /**
   * The tree in the hands: carried in front, low and a little to the right so
   * the way ahead stays clear, turning with the walker a moment behind, and
   * rocking a little with each step.
   */
  private holdTree (dt: number) {
    const c = this.carry
    if (!c) { return }
    const f = this.feet
    const kneeling = f.eye < (EYE + KNEEL) / 2
    const ahead = kneeling ? 1.05 : 1.4; const right = kneeling ? 0.55 : 0.85; const below = kneeling ? 0.95 : 1.65
    const sy = Math.sin(f.yaw); const cy = Math.cos(f.yaw)
    const pace = Math.min(1, Math.hypot(f.vx, f.vz) / PACE)
    const stride = this.state.kneel ? KNEEL_STRIDE : STRIDE
    c.phase = this.stepGone / stride * Math.PI * 2
    const bob = Math.abs(Math.sin(c.phase)) * 0.035 * pace
    const goal = HOLD.set(f.x - sy * ahead + cy * right, f.y + f.eye - below - bob, f.z - cy * ahead - sy * right)
    c.pos.lerp(goal, 1 - Math.exp(-dt * 9))
    const turn = Math.atan2(Math.sin(f.yaw - c.turn), Math.cos(f.yaw - c.turn))
    c.turn += turn * (1 - Math.exp(-dt * 7))
    const t = c.spec
    t.group.position.copy(c.pos)
    t.setFace(c.turn, false)
    // A sway from side to side with the steps, and a lean into a turn.
    t.group.rotation.z = Math.sin(c.phase) * 0.035 * pace - clamp(turn, -0.4, 0.4) * 0.12
    t.group.rotation.x = -0.02 * pace
    t.group.updateMatrixWorld(true)
  }

  /** The pond, heard: the trickle by where it falls, and a fish rising or food landing, softer the farther off. */
  private pondSounds () {
    const gd = this.house.garden
    if (!gd) { return }
    const seen = this.house.shown.includes('west')
    const ear = this.camera.position
    const far = (x: number, z: number) => 1 / (1 + Math.max(0, Math.hypot(x - ear.x, z - ear.z) - 1.5) * 0.35)
    this.audio.setTrickle(seen ? far(gd.trickle.x, gd.trickle.z) : 0)
    for (const s of gd.sounds()) { if (seen) { this.audio.plop(s.amount * far(s.x, s.z)) } }
  }

  /** Slide a door open or shut, by its id; `open` says which, or it goes the other way. */
  slideDoor (id: string, open?: boolean) {
    const d = this.house.door(id)
    if (!d) { return }
    // The rooms beyond are built before they can be seen.
    this.house.build()
    const opening = open ?? d.goal < 0.5
    if (opening === d.goal > 0.5 && !d.moving) { return }
    d.set(opening ? 1 : 0)
    this.audio.start()
    const kind = d.plan.kind
    if (kind === 'gate') { this.audio.gate(opening) } else if (kind === 'shoji' || kind === 'fusuma') { this.audio.screen(kind, opening) } else { this.audio.door(kind === 'garasu' ? 'koshi' : kind, opening) }
  }

  /**
   * As much of a step (dx, dz) as the feet can take. Blocked, they go along a
   * wall by the part of the step that runs with it, or are turned off the
   * step a little at a time (up to 80 degrees, with the step shortened to
   * what is left of it in the way wanted) until they are clear: so the round
   * end of a jamb, a post or a stone steers the walker past it rather than
   * stopping him dead. Each place tried is checked whole, so nothing is ever
   * passed through, a shut screen included.
   */
  private slide (dx: number, dz: number, from: number): [number, number] {
    const f = this.feet
    if (this.clear(f.x + dx, f.z + dz, from)) { return [dx, dz] }
    const len2 = dx * dx + dz * dz
    // Each way to try with how much of the step it keeps; along the axes first, as most walls run.
    const ways: Array<{ x: number, z: number, gain: number, side: number }> = [
      { x: dx, z: 0, gain: dx * dx / len2, side: 0 },
      { x: 0, z: dz, gain: dz * dz / len2, side: 0 }
    ]
    for (let deg = 8; deg <= 80; deg += 8) {
      const a = deg * Math.PI / 180; const c = Math.cos(a); const s = Math.sin(a)
      for (const side of [-1, 1]) {
        ways.push({ x: (dx * c - dz * s * side) * c, z: (dz * c + dx * s * side) * c, gain: c * c, side })
      }
    }
    // The way turned to last is kept to when it does about as well, so the eye does not dither at a post.
    const score = (w: { gain: number, side: number }) => w.gain + (w.side !== 0 && w.side === this.steer ? 0.03 : 0)
    ways.sort((a, b) => score(b) - score(a))
    for (const w of ways) {
      if (w.gain < 0.02) { break }
      if (this.clear(f.x + w.x, f.z + w.z, from)) {
        if (w.side) { this.steer = w.side }
        return [w.x, w.z]
      }
    }
    return [0, 0]
  }

  private stepWalk (dt: number) {
    const f = this.feet
    if (this.drive?.car) { this.stepDrive(dt); return }
    const kneel = this.state.kneel
    this.turnHead(dt)
    const under = floorAt(f.x, f.z)
    // A little quicker out of doors than in the rooms, on the verandas and over the earth floors.
    const zone = zoneAt(f.x, f.z, this.house.here)
    const out = OUTDOOR.has(zone) && under?.surface !== 'boards'
    const full = kneel ? KNEEL_PACE : out ? PACE_OUT : PACE
    // The pace wanted, which the feet reach and leave at an even rate, over a moment rather than at once.
    // The direction is one of length one, so going diagonally is no quicker than going straight.
    let wx = 0; let wz = 0
    if (f.fwd || f.side) {
      const sp = full * (this.carry ? CARRY_PACE : 1) / Math.hypot(f.fwd, f.side)
      wx = (-Math.sin(f.yaw) * f.fwd + Math.cos(f.yaw) * f.side) * sp
      wz = (-Math.cos(f.yaw) * f.fwd - Math.sin(f.yaw) * f.side) * sp
    }
    // Toward the land's ends the road closes gently: the part of the pace that goes on out along it dies away.
    if (under && under.rank < 0) {
      for (const end of [roadEnd(f.x, f.z), edgeEnd(f.x, f.z)]) {
        const out = wx * end.dx + wz * end.dz
        if (end.k > 0 && out > 0) { wx -= end.dx * out * end.k; wz -= end.dz * out * end.k }
      }
    }
    const gx = wx - f.vx; const gz = wz - f.vz
    const gap = Math.hypot(gx, gz)
    const most = full / (wx || wz ? EASE_IN : EASE_OUT) * dt
    if (gap <= most) { f.vx = wx; f.vz = wz } else { f.vx += gx / gap * most; f.vz += gz / gap * most }
    const from = under?.y ?? f.y
    if (f.vx || f.vz) {
      const dx = f.vx * dt; const dz = f.vz * dt
      // Slide along whatever is in the way, or round it; what the way does not allow is not walked.
      const [mx, mz] = this.slide(dx, dz, from)
      f.x += mx; f.z += mz
      if (mx !== dx || mz !== dz) { f.vx = mx / dt; f.vz = mz / dt }
      // A footstep each stride, of whatever is underfoot.
      const pace = Math.hypot(f.vx, f.vz)
      this.stepGone += pace * dt
      const stride = kneel ? KNEEL_STRIDE : STRIDE
      if (this.stepGone >= stride) {
        this.stepGone -= stride
        const at = floorAt(f.x, f.z)
        if (at && at.surface !== 'water') { this.audio.footstep(at.surface, kneel, Math.min(1, pace / full)) }
      }
    } else {
      // Standing still, the next step starts afresh.
      this.stepGone = Math.min(this.stepGone, (kneel ? KNEEL_STRIDE : STRIDE) * 0.6)
    }
    // The rooms and the verandas are raised; the gardens are a step down.
    const here = floorAt(f.x, f.z)
    this.underfoot = here?.surface ?? null
    const ground = here?.y ?? f.y
    f.y += (ground - f.y) * (1 - Math.exp(-dt * 10))
    // Kneeling and getting up take a little over half a second.
    f.eye += ((kneel ? KNEEL : EYE) - f.eye) * (1 - Math.exp(-dt * 4.5))
    this.camera.position.set(f.x, f.y + f.eye, f.z)
    this.camera.quaternion.setFromEuler(new Euler(f.pitch, f.yaw, 0, 'YXZ'))
    // Beside a driver's door, E gets in: say so.
    const door = this.drive && !this.carry && here && here.rank < 0 ? this.drive.doorNear(f.x, f.z) : null
    if (door !== this.state.door) { this.state.door = door; this.pushState() }
  }

  // ------------------------------------------------------------ at the wheel (drive.ts)

  /** Get into the vehicle whose door the walker is beside. */
  private getIn (id: CarId) {
    const d = this.drive
    if (!d || this.carry) { return }
    d.enter(id)
    const f = this.feet
    // The head now turns within the cabin: its yaw and pitch are the head's, relative to the car.
    f.yaw = 0; f.pitch = -0.06; f.vx = f.vz = 0
    this.head = { yaw: 0, pitch: 0, vy: 0, vp: 0 }
    this.state.door = null
    this.state.kneel = false
    this.state.drive = { car: id, view: 'cabin', still: true }
    this.aimAt = null; this.feedAt = null; this.showHover()
    this.pushState()
  }

  /** E or V when stopped: get out, beside the door. Returns whether it began. */
  getOut (): boolean { return !!this.drive?.leave() }

  /** Standing again after getting out, at a point beside the car, facing along it. */
  private stoodUp (at: { x: number, z: number, yaw: number }) {
    const f = this.feet
    f.x = at.x; f.z = at.z; f.yaw = at.yaw; f.pitch = -0.05
    f.vx = f.vz = 0; f.fwd = f.side = 0
    f.y = floorAt(at.x, at.z)?.y ?? f.y
    f.eye = EYE
    this.head = { yaw: 0, pitch: 0, vy: 0, vp: 0 }
    this.state.drive = null
    this.saveSoon()
    this.pushState()
  }

  /** Out of the car at once where it stands (a view button, the air, Escape). */
  private leaveCar () {
    const at = this.drive?.abandon()
    if (at) { this.stoodUp(at); this.camera.position.set(this.feet.x, this.feet.y + EYE, this.feet.z) }
  }

  /** The keys that mean something at the wheel; returns whether the key was taken. `down` false is its release. */
  driveKey (key: string, down: boolean): boolean {
    const d = this.drive
    if (!d?.car) { return false }
    if (key === ' ') { d.setHandbrake(down); return true }
    if (!down) { return false }
    if (key === 'v') { if (d.boarding) { return true } if (Math.abs(d.speed) < 1.5) { this.getOut() } else { d.cycleView(); this.syncDrive() } return true }
    if (key === 'c') { if (!d.boarding) { d.cycleView(); this.syncDrive() } return true }
    if (key === 'e') { this.getOut(); return true }
    if (key === 'h') { d.toggleLamps(); return true }
    if (key === ',') { d.indicate('left'); return true }
    if (key === '.') { d.indicate('right'); return true }
    return false
  }

  private syncDrive () {
    const d = this.drive
    const s = this.state
    const now = d?.car ? { car: d.car, view: d.view, still: Math.abs(d.speed) < 1.5 } : null
    const was = s.drive
    if (!now !== !was || (now && was && (now.car !== was.car || now.view !== was.view || now.still !== was.still))) { s.drive = now; this.pushState() }
  }

  private stepDrive (dt: number) {
    const d = this.drive as Drive
    const f = this.feet
    this.turnHead(dt)
    // The head turns about a hundred degrees each way and, driving on with nothing held, comes gently back to the road.
    f.yaw = clamp(f.yaw, -1.75, 1.75)
    f.pitch = clamp(f.pitch, -0.75, 0.5)
    if (Math.abs(d.speed) > 2 && !this.head.yaw && !this.head.pitch && !this.looking) {
      const k = 1 - Math.exp(-dt * 0.9)
      f.yaw -= f.yaw * k; f.pitch += (-0.06 - f.pitch) * k
    }
    d.setSky(this.sky.light, this.sky.look.rain)
    const out = d.step(dt, f.fwd, f.side, { yaw: f.yaw, pitch: f.pitch })
    if (out) { this.stoodUp(out); return }
    this.underfoot = null
    this.syncDrive()
  }

  private onVisibility = () => { this.last = performance.now(); if (document.hidden) { saveLocal(this.snapshot()); void this.save() } }
  private onHide = () => { if (this.trees.length) { saveLocal(this.snapshot()); void saveGame(this.snapshot()) } }

  // ------------------------------------------------------------ the tools at work

  /** Cut if the tool can; say why not if it cannot. */
  private tryCut (h: Extract<Hover, { kind: 'cut' }>, direct: boolean) {
    // Nothing is cut with an empty hand, except from the branch view, where a cut is chosen on purpose.
    if (this.empty && !direct) { return }
    const tool = this.state.settings.tool
    if (tool === 'wire') { return }
    if (tool === 'knife') {
      // The knife does not cut a branch off: it strips it, and the branch becomes deadwood.
      if (!this.reaches(h) || h.node.order === 0) { this.log('jinNo'); this.audio.knock(0.2); return }
      const spec = h.spec
      spec.tree.strip(h.node)
      this.audio.rasp(true, 0.3)
      this.kit.cut()
      spec.rebuild(this.state.settings.guide)
      this.worldDirty = true
      this.log('jin', { species: spec.speciesId })
      this.saveSoon()
      this.pushState()
      return
    }
    if (!this.reaches(h)) { this.log(h.radius > TOOL_REACH.cutter ? 'needSaw' : 'needCutter'); this.audio.knock(0.2); return }
    // The saw is worked by strokes in the room; from the branch view it goes straight through.
    if (tool === 'saw' && !direct) { this.log('sawHow'); return }
    // A branch cutter bites flush: close to a fork it takes the limb off at the collar.
    if (tool === 'cutter' && h.t < 0.4) { h.t = 0 }
    this.doCut(h)
  }

  private doCut (h: Extract<Hover, { kind: 'cut' }>) {
    const spec = h.spec
    const res = spec.tree.cutAt(h.node, h.t)
    if (!res) { return }
    this.audio.snip(clamp((h.radius - 0.004) / 0.03))
    this.kit.cut()
    // Cutting a branch brings down the snow on and around it.
    this.treeSnow.shake(spec, h.point.lengthSq() > 0 ? h.point : undefined)
    const piece = this.spawnPiece(spec, res.piece)
    spec.rebuild(this.state.settings.guide)
    spec.cuts++
    this.undos.push({ spec, piece, undo: res.undo })
    if (this.undos.length > 12) { this.undos.shift() }
    this.worldDirty = true
    this.saveSoon()
    this.hover = null
    if (this.pointerInside && !this.strip) { this.updateHover() } else { this.showHover() }
    this.pushState()
  }

  private toggleWire (spec: Specimen) {
    spec.setTied(!spec.tied)
    this.audio.click()
    this.log(spec.tied ? 'wired' : 'unwired', { species: spec.speciesId })
    this.saveSoon()
    this.pushState()
  }

  private pullWeed (spec: Specimen, index: number) {
    spec.setWeeds(spec.weeds.filter((_, i) => i !== index))
    this.audio.pick()
    this.kit.cut()
    this.log('weeded')
    this.saveSoon()
    this.hover = null; this.updateHover()
  }

  private liftStone (spec: Specimen, index: number) {
    spec.setStones(spec.stones.filter((_, i) => i !== index))
    this.audio.pick()
    this.saveSoon()
    this.hover = null; this.updateHover()
  }

  private setStone (spec: Specimen, x: number, z: number) {
    if (spec.stones.length >= 24) { this.log('stonesFull'); return }
    spec.setStones([...spec.stones, { x, z, s: rand(Math.random, 0.02, 0.05), r: rand(Math.random, 0, 6.28), k: Math.floor(Math.random() * 1e6) }])
    this.audio.knock(0.25)
    this.saveSoon()
    this.hover = null; this.updateHover()
  }

  private spawnPiece (spec: Specimen, root: TNode): Piece {
    const nodes = subtree(root)
    const look = spec.look
    // Mass and centre of mass: wood by volume, plus a little for each leaf cluster.
    const com = new Vector3(); let mass = 0; let leafMass = 0
    const mid = new Vector3()
    for (const n of nodes) {
      if (n.parent) {
        const len = n.pos.distanceTo(n.parent.pos)
        const r = (n.radius + n.parent.radius) / 2
        const m = Math.PI * r * r * len
        mid.copy(n.pos).add(n.parent.pos).multiplyScalar(0.5)
        com.addScaledVector(mid, m); mass += m
      }
      if (n.leafy && look.kind !== 'none') { com.addScaledVector(n.pos, 2.5e-6); mass += 2.5e-6; leafMass += 2.5e-6 }
    }
    if (mass <= 0) { com.copy(root.pos); mass = 1e-6 } else { com.multiplyScalar(1 / mass) }

    const wood = buildWood(root, { origin: com, seed: spec.tree.seed, flare: false, bark: barkOf(spec.speciesId) })
    const group = new Group()
    const wm = new Mesh(wood.geometry, this.assets.bark(spec.speciesId)); const cm = new Mesh(wood.caps, this.assets.capMat)
    wm.castShadow = cm.castShadow = true; wm.receiveShadow = true
    group.add(wm, cm)
    const fol = this.assets.makeFoliage(wood.nodes, look, com, spec.care.health, 1)
    if (fol.mesh) { fol.mesh.frustumCulled = false; group.add(fol.mesh) }
    this.scene.add(group)

    const body = new Body()
    body.pos.copy(spec.toWorld(com.clone()))
    body.quat.setFromAxisAngle(UP, spec.yaw)
    let size = 0.02; let inertia = 0
    const step = Math.max(1, Math.floor(nodes.length / 22))
    nodes.forEach((n, i) => {
      const d = n.pos.distanceTo(com)
      size = Math.max(size, d)
      inertia += d * d
      const end = n.children.length === 0 || n === root
      if (!end && i % step !== 0) { return }
      const soft = n.leafy && look.kind !== 'none'
      body.points.push({ local: n.pos.clone().sub(com), r: Math.max(n.radius, soft ? look.size * 0.13 : 0.003), soft })
    })
    body.radius = size
    body.leafiness = clamp(leafMass / mass * 1.4)
    body.invInertia = 1 / Math.max(2e-4, 0.67 * inertia / nodes.length)
    // A cut branch springs away from the trunk a little as it lets go.
    const out = new Vector3(com.x, 0, com.z)
    if (out.lengthSq() > 1e-6) { out.normalize().applyQuaternion(body.quat) }
    body.vel.copy(out).multiplyScalar(0.22).add(new Vector3(0, 0.12, 0))
    body.ang.set(rand(Math.random, -1.4, 1.4), rand(Math.random, -0.8, 0.8), rand(Math.random, -1.4, 1.4))
    group.position.copy(body.pos)
    group.quaternion.copy(body.quat)
    const piece: Piece = { group, body, wood, foliage: fol.mesh, leafiness: body.leafiness, size, state: 'free', t: 0, from: new Vector3(), lastSound: -1 }
    this.pieces.push(piece)
    return piece
  }

  private bin (p: Piece) {
    if (p.state === 'bin') { return }
    p.state = 'bin'; p.t = 0; p.from.copy(p.body.pos); p.body.held = false
    this.undos = this.undos.filter(u => u.piece !== p)
    this.audio.drop()
  }

  private disposePiece (p: Piece) {
    this.scene.remove(p.group)
    p.wood.geometry.dispose(); p.wood.caps.dispose()
    p.foliage?.dispose()
  }

  // ------------------------------------------------------------ simulation

  /** Add a line to the activity feed. The same thing twice in a row is counted, not repeated. */
  private log (key: string, args?: Record<string, string | number>) {
    const ev = this.state.events
    const last = ev[ev.length - 1]
    if (last && last.key === key && last.day === this.state.day && JSON.stringify(last.args ?? {}) === JSON.stringify(args ?? {})) { last.id = this.nextEvent++ } else { ev.push({ id: this.nextEvent++, day: this.state.day, key, args }) }
    if (ev.length > 40) { ev.splice(0, ev.length - 40) }
    this.pushState()
  }

  private simulate (dt: number) {
    const s = this.state
    const days = dt * s.speed / DAY_SECONDS
    const before = s.day
    this.dayF += days
    s.day = Math.floor(this.dayF)
    const season = seasonOf(s.day)
    if (season !== s.season) { this.applySeason(); this.log('season', { season }) }

    // The can, held or sent: whatever it pours on takes the water up.
    const pouring = this.can.update(dt, this.pots)
    this.audio.setWater(pouring ? pouring.flow : 0)
    if (pouring) {
      const t = this.spec(pouring.id)
      if (t) {
        t.care.moisture = Math.min(1, t.care.moisture + 0.4 * pouring.flow * dt)
        t.care.lastWater = s.day
        this.dirty = true
      }
    }

    // Once for each new day: the schedule, and whatever sprouts in the soil.
    if (s.day !== before) {
      let watered = 0; let fed = 0
      for (let d = before + 1; d <= Math.min(s.day, before + 3); d++) {
        for (const t of this.trees) {
          const did = runSchedule(t.care, s.schedule, d, season)
          if (did.watered) { watered++ }
          if (did.fed) { fed++; t.pot.setCakes(t.care.cakes) }
          if (season !== 'winter' && t.weeds.length < 6 && Math.random() < 0.035) {
            const a = Math.random() * 6.28; const k = 0.3 + Math.random() * 0.5
            const x = Math.cos(a) * t.pot.hx * k; const z = Math.sin(a) * t.pot.hz * k
            if (t.pot.soilAt(x, z) !== null) { t.weeds.push({ x, z, s: 0.1 }) }
          }
          if (t.weeds.length) {
            for (const w of t.weeds) { w.s = Math.min(1, w.s + 0.04) }
            t.pot.setWeeds(t.weeds)
          }
        }
      }
      if (fed) { this.log('schedFed', { n: fed }) }
      if (watered) { this.log('schedWatered', { n: watered }) }
      this.dirty = true
    }

    // The weather on the trees outside: rain waters those in the open, hard sun dries all outside faster.
    const look = this.sky.look
    const heatOut = this.heat(season)
    let rainedOn: PlaceId | null = null; let snowedOn: PlaceId | null = null
    for (const t of this.trees) {
      const sky = this.spotOf(t).exposure.sky
      if (sky === 'open' && t !== this.carry?.spec) {
        if (look.rain > 0.2 && days > 0) {
          t.care.moisture = Math.max(t.care.moisture, Math.min(0.9, t.care.moisture + look.rain * 3 * days))
          t.care.lastWater = s.day
          rainedOn ??= t.where
        }
        if (look.snow > 0.3) { snowedOn ??= t.where }
      }
    }
    if (rainedOn && !this.told.rain) { this.told.rain = true; this.log('rained', { place: rainedOn }) }
    if (look.rain < 0.05) { this.told.rain = false }
    if (snowedOn && !this.told.snow) { this.told.snow = true; this.log('snowed', { place: snowedOn }) }
    if (look.snow < 0.05) { this.told.snow = false }
    if (heatOut > 1.25 && s.day - this.told.parched > 12 && this.trees.some(t => this.spotOf(t).exposure.sky !== 'indoors')) { this.told.parched = s.day; this.log('parched') }

    for (const t of this.trees) {
      // Where it stands decides how much of the sun reaches it and how fast its soil dries.
      const exposure = this.spotOf(t).exposure
      const g = stepCare(t.care, t.species, { sun: s.sun, season, fill: t.fill, exposure, heat: exposure.sky === 'indoors' ? 1 : heatOut }, days)
      t.pending = Math.min(t.pending + days, 8)
      t.pot.setMoisture(t.care.moisture)
      if (s.day !== before) { t.pot.setCakes(t.care.cakes) }
      if (Math.abs(t.care.health - t.drawnHealth) > 0.05) { t.stale = true }
      if (days > 0) { t.vigour = g }
    }
    // Growth is taken a tree at a time, so a full shelf costs no more per frame than one tree.
    const n = this.trees.length
    if (n) {
      const t = this.trees[this.turnNext++ % n] as Specimen
      if (t.pending >= 1) {
        let k = Math.min(3, Math.floor(t.pending))
        t.pending -= k
        while (k-- > 0) { if (t.tree.growDay(t.vigour)) { t.stale = true } }
      }
    }
    // One mesh at most is rebuilt per frame; the table goes first.
    const stale = this.trees.find(t => t.stale && t.where === 'table' && !t.moving) ?? this.trees.find(t => t.stale && !t.moving && t !== this.carry?.spec)
    if (stale && !this.sawing) {
      stale.rebuild(s.settings.guide)
      if (stale.where === 'table') {
        this.worldDirty = true
        if (this.pointerInside && !this.drag && !this.down) { this.updateHover() }
      }
    }

    // Advice for the tree in focus, most urgent first.
    const f = this.spec(s.focus)
    s.hint = null
    if (f) {
      const c = f.care; const sp = f.species
      const sun = sunAt(s.sun, this.spotOf(f).exposure)
      const light = lightScore(sp, sun)
      const dry = this.trees.filter(t => t !== f && t.care.moisture < 0.18).length
      s.hint = c.moisture < 0.2
        ? { key: 'dry' }
        : c.soggy > 0.45
          ? { key: 'wet' }
          : light < 0.6
            ? { key: sun > sp.light ? 'lessLight' : 'moreLight', args: { species: f.speciesId } }
            : c.nutrients > 1.15
              ? { key: 'rich' }
              : c.nutrients < 0.12 && season !== 'winter'
                ? { key: 'hungry' }
                : f.loose
                  ? { key: 'loose' }
                  : dry
                    ? { key: 'othersDry', args: { n: dry } }
                    : f.weeds.length >= 3
                      ? { key: 'weeds' }
                      : season === 'winter'
                        ? { key: 'winter' }
                        : f.fill > 0.96
                          ? { key: 'full' }
                          : null
    }
  }

  private stepPieces (dt: number) {
    const sub = 2
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i] as Piece
      if (p.state === 'free') {
        for (let k = 0; k < sub; k++) {
          p.body.step(dt / sub, this.world, this.clock)
          if (p.body.impact > 0.45 && this.clock - p.lastSound > 0.14) {
            p.lastSound = this.clock
            const a = clamp(p.body.impact / 3.2) * clamp(0.3 + p.size * 2.5)
            if (p.body.impactSoft || p.leafiness > 0.5) { this.audio.rustle(a) } else { this.audio.knock(a) }
          }
        }
        p.group.position.copy(p.body.pos)
        p.group.quaternion.copy(p.body.quat)
        // Anything that lands in the basket is put away.
        const b = p.body.pos
        if (!p.body.held && Math.hypot(b.x - BASKET.x, b.z - BASKET.z) < BASKET.r * 0.9 && b.y < BASKET.h + 0.12 && b.y > -0.05) { this.bin(p) }
      } else {
        p.t += dt
        if (p.t < 0) { continue }
        const dur = p.state === 'sweep' ? 0.75 : 0.4
        const e = clamp(p.t / dur)
        const ease = e * e * (3 - 2 * e)
        p.group.position.set(lerp(p.from.x, BASKET.x, ease), lerp(p.from.y, 0.07, ease) + (p.state === 'sweep' ? Math.sin(e * Math.PI) * 0.45 : 0), lerp(p.from.z, BASKET.z, ease))
        p.group.rotation.y += dt * 3
        p.group.scale.setScalar(1 - 0.92 * Math.pow(ease, 2))
        if (e >= 1) {
          if (p.state === 'sweep') { this.audio.drop() }
          this.disposePiece(p)
          this.pieces.splice(i, 1)
          this.state.tidied++
        }
      }
    }
    this.state.clippings = this.pieces.length
  }

  private pushState () {
    const s = this.state
    const season = s.season
    s.trees = this.trees.map((t): TreeInfo => {
      const exposure = this.spotOf(t).exposure
      const use = waterUse(t.species, { sun: s.sun, season, fill: t.fill, exposure, heat: exposure.sky === 'indoors' ? 1 : this.heat(season) })
      return {
        id: t.id, species: t.speciesId, style: t.styleId, where: t.where, slot: t.slot,
        moisture: t.care.moisture, nutrients: t.care.nutrients, cakes: t.care.cakes, health: t.care.health, soggy: t.care.soggy,
        fill: t.fill, age: s.day - t.born, cuts: t.cuts, use, dryIn: Math.max(0, (t.care.moisture - DRY_AT) / Math.max(1e-5, use)),
        light: lightScore(t.species, sunAt(s.sun, exposure)), loose: t.loose, tied: t.tied, weeds: t.weeds.length, glass: t.glass,
        stamp: `${t.cuts}/${t.tree.nodes.length}/${t.look.texture}/${Math.round(t.care.health * 10)}`
      }
    })
    s.cuts = this.trees.reduce((n, t) => n + t.cuts, 0)
    s.canUndo = this.undos.length > 0
    this.onState({ ...s, events: [...s.events] })
  }

  /** Slide the view along the floor, for the arrow keys. */
  nudge (dx: number, dz: number) {
    const right = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0).setY(0).normalize()
    const fwd = new Vector3(-right.z, 0, right.x)
    const by = right.multiplyScalar(dx).addScaledVector(fwd, -dz)
    this.camGoal = null
    this.controls.autoRotate = false
    this.controls.target.add(by); this.camera.position.add(by)
  }

  /** Ease the camera toward where it has been asked to look, and keep it in the room. */
  private moveCamera (dt: number) {
    // The lens widens as one stands up to walk, and narrows again at the table.
    const fov = this.fovGoal()
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-dt * 5))
      if (Math.abs(this.camera.fov - fov) <= 0.01) { this.camera.fov = fov }
      this.camera.updateProjectionMatrix()
    }
    if (this.state.walk) { this.stepWalk(dt); return }
    if (this.flight) { this.stepFlight(dt); return }
    if (this.state.aerial) { this.stepAerial(); return }
    const goal = this.camGoal
    if (goal) {
      const k = 1 - Math.exp(-dt * 3.5)
      this.controls.target.lerp(goal.target, k)
      if (goal.pos) { this.camera.position.lerp(goal.pos, k) }
      if (this.controls.target.distanceToSquared(goal.target) < 1e-5 && (!goal.pos || this.camera.position.distanceToSquared(goal.pos) < 1e-4)) { this.camGoal = null }
    }
    // The point the camera circles may be slid about, but not out of the room,
    // or, at a tree elsewhere in the house, not far from it.
    const t = this.controls.target
    const sp = this.viewSpot
    const box = sp ? { x0: sp.at.x - 2, x1: sp.at.x + 2, y0: sp.at.y - 0.5, y1: sp.at.y + 2.5, z0: sp.at.z - 2, z1: sp.at.z + 2 } : ROOM
    const cx = clamp(t.x, box.x0, box.x1); const cy = clamp(t.y, box.y0, box.y1); const cz = clamp(t.z, box.z0, box.z1)
    if (cx !== t.x || cy !== t.y || cz !== t.z) {
      this.camera.position.x += cx - t.x; this.camera.position.y += cy - t.y; this.camera.position.z += cz - t.z
      t.set(cx, cy, cz)
    }
    this.controls.update()
    const p = this.camera.position
    const v = VIEW_BOX[sp ? sp.zone : 'zashiki']
    p.x = clamp(p.x, v.x0, v.x1); p.z = clamp(p.z, v.z0, v.z1); p.y = clamp(p.y, v.y0, v.y1)
  }

  /** Circle over the house, never below the ground nor into the roof. */
  /** Where to look from a point above: over the house, so it sits low in the picture with the hills and the sky beyond it. */
  private aerialAim (eye: Vector3) {
    const c = this.aerialTarget
    const away = new Vector3(c.x - eye.x, 0, c.z - eye.z)
    const flat = Math.max(1, away.length())
    away.normalize()
    const pitch = Math.atan2(c.y - eye.y, flat) + AERIAL.low * AERIAL.fov / 2 * Math.PI / 180
    return eye.clone().addScaledVector(away, Math.cos(pitch) * 100).setY(eye.y + Math.sin(pitch) * 100)
  }

  private stepAerial () {
    // The eye circles the house, and the house stays low in the picture all the way round.
    this.controls.target.copy(this.aerialTarget)
    this.controls.update()
    const p = this.camera.position
    const land = this.land
    let low = land ? land.clearance(p.x, p.z) : 6
    if (land) {
      // Over the wooded hills, rise until the line to the house clears the treetops between.
      const c = this.aerialTarget
      const flat = Math.hypot(c.x - p.x, c.z - p.z)
      // The house's own trees may overlap it a little: that is how it sits among them.
      const last = 1 - 30 / Math.max(flat, 60)
      for (let t = 0.1; t <= last; t += 0.05) {
        const top = land.canopy(lerp(p.x, c.x, t), lerp(p.z, c.z, t)) + 2
        low = Math.max(low, (top - c.y * t) / (1 - t))
      }
    }
    if (p.y < low && !this.freeCam) { p.y = low }
    if (AERIAL.roof.containsPoint(p) && !this.freeCam) { p.y = AERIAL.roof.max.y }
    this.camera.lookAt(this.freeCam ? this.controls.target : this.aerialAim(p))
  }

  /** From inside the room the land is seen only through the open screens. */
  private cullLand () {
    const land = this.land
    if (!land) { return }
    // Stand-ins for the land in the rooms' own distance give way to it, once each is built.
    if (!this.farHidden && this.house.built) {
      this.farHidden = true
      this.room.group.traverse((o) => { if (o.userData.far) { o.visible = false } })
    }
    // A film camera high over the house sees the valley as it is seen from the air.
    const aloft = this.filming ? this.camera.position.y > 30 : this.state.aerial || this.flight
    const shown = this.house.shown
    const here = this.house.here
    const indoors = !aloft && !OUTDOOR.has(here)
    // From the air only the big things cast, and nothing under the roof is drawn.
    this.house.setAerial(!!aloft)
    // The can is shown again by its own step each frame (simulate) once the eye comes down.
    if (aloft && !this.filming) { this.can.group.visible = false }
    // The tool roll, and the can at rest, lie in the bonsai room: not drawn through its walls when the room is not.
    const room = !aloft && shown.includes('zashiki')
    this.kit.roll.visible = room
    if (!room && this.can.idle) { this.can.group.visible = false }
    // Indoors with nothing outside in view, no land; in the bonsai room seeing only the dry garden, only the south of it.
    if (indoors && !shown.some(z => OUTDOOR.has(z))) { land.group.visible = false; return }
    const inside = indoors && this.house.here === 'zashiki' && !shown.includes('west') && !shown.includes('chanoma')
    const view = aloft ? 'aerial' : inside ? 'room' : 'out'
    if (view !== this.landView) {
      this.landView = view
      land.setView(view)
      // Outside, the whole valley would be drawn a second time for the wind bell's glass: let it be plain glass there.
      for (const g of this.glass) { g.mat.transmission = view === 'room' ? g.was : 0 }
    }
    land.group.visible = true
    if (!inside) { return }
    this.camera.updateMatrixWorld()
    this.frustum.setFromProjectionMatrix(new Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse))
    land.group.visible = this.frustum.intersectsBox(OPENING)
  }

  private frame = (now: number) => {
    if (this.disposed || !this.active) { return }
    this.raf = requestAnimationFrame(this.frame)
    const raw = (now - this.last) / 1000
    // The first frame can report a time a hair before the clock was started.
    const dt = clamp(raw, 0, 0.05)
    this.last = now
    // While a film plays, its clock decides: in real time, or only when stepped from outside.
    if (this.filming) {
      if (this.filming.live) { this.filmStep(dt, true) }
      return
    }
    this.clock += dt
    this.frameNo++
    this.frameT0 = performance.now()
    this.gpuBegin()
    this.perf.begin(now)
    if (this.firstFrameFailed) {
      try { this.tick(dt, raw) } catch (e) { cancelAnimationFrame(this.raf); this.firstFrameFailed(e); this.firstFrame = this.firstFrameFailed = null; return }
    } else {
      this.tick(dt, raw)
    }
    this.perf.end()
    if (this.firstFrame) { performance.mark('bonsai:first-frame'); this.firstFrame(); this.firstFrame = this.firstFrameFailed = null }
    this.gpuEnd()
    this.adapt(raw * 1000)
    // When the last surface painted in a worker arrives, the room's photograph (taken of flat stand-ins) is taken again.
    const waiting = texturesPending()
    if (this.texturesWaiting > 0 && waiting === 0) { this.envTimer = 0.01 }
    this.texturesWaiting = waiting
  }

  private texturesWaiting = 0

  /** The adaptive quality's own clock: real time in play, made-up time when fed frames by a test. */
  private qualityClock = 0

  /** The level to start at, from what can be known at once (quality.ts); the first frames timed correct it. */
  private startQuality () {
    const gl = this.renderer.getContext()
    let name = ''
    try {
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '')
    } catch { /* not given */ }
    const nav = navigator as Navigator & { deviceMemory?: number }
    const touch = matchMedia?.('(pointer: coarse)').matches ?? false
    const s = startLevel({ renderer: name, cores: nav.hardwareConcurrency || 0, memory: nav.deviceMemory || 0, touch, screenMin: Math.min(screen.width, screen.height) })
    this.qualityClock = performance.now()
    this.quality = new QualityController(s.level, s.why, this.qualityClock)
    return this.quality
  }

  /** Time the card's work for this frame, where the browser allows, unless the measure is timing it (one timer at a time). */
  private gpuBegin () {
    const t = this.gpuT
    if (this.perf.on || this.holdQuality) { return }
    const gl = this.renderer.getContext() as WebGL2RenderingContext
    if (!t.tried) { t.tried = true; t.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as typeof t.ext }
    const ext = t.ext
    if (!ext) { return }
    // The answers come a few frames late.
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) { t.free.push(...t.pending); t.pending.length = 0 }
    while (t.pending.length) {
      const q = t.pending[0] as WebGLQuery
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { break }
      t.last = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6
      t.free.push(t.pending.shift() as WebGLQuery)
    }
    const q = t.free.pop() ?? (t.pending.length < 4 ? gl.createQuery() : null)
    if (!q) { return }
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q)
    t.running = q
  }

  private gpuEnd () {
    const t = this.gpuT
    if (!t.running || !t.ext) { return }
    const gl = this.renderer.getContext() as WebGL2RenderingContext
    gl.endQuery(t.ext.TIME_ELAPSED_EXT)
    t.pending.push(t.running)
    t.running = null
  }

  /**
   * Give ground when the machine cannot keep up, and take it back when it
   * can (quality.ts). Not while the measure holds it, nor in a film, which
   * takes the time it needs; and loading is not blamed on the pixels.
   */
  private adapt (frameMs: number) {
    const q = this.quality
    if (!q || this.holdQuality || this.filming) { return }
    const t = this.gpuT
    let gpu: number | null = null
    if (this.perf.on) {
      const g = this.perf.lastGpu()
      if (g !== null && g !== t.perfLast) { gpu = g; t.perfLast = g }
    } else if (t.last !== null) { gpu = t.last; t.last = null }
    const now = performance.now()
    this.qualityClock = now
    const busy = !this.house.built || !this.house.wingBuilt || !this.room.westReady() || this.work.length > 0 || texturesPending() > 0 || !this.land || this.thumbs.busy || !this.collection.ready || this.worldDirty || this.clock < 2
    const s: Sample = { frameMs, gpuMs: gpu, cpuMs: now - this.frameT0, busy }
    if (q.sample(s, now)) { this.resize() }
  }

  /** The exposure the eye is heading for, where it is and at this hour. */
  private exposureGoal () {
    const open = this.state.aerial ? 1 : viewOpen(this.camera.position, this.camera.getWorldDirection(new Vector3()))
    // In the driver's seat the eye opens a little to the cabin's shade, and the day outside is bright beyond the screen.
    const cabin = this.drive?.inCabin ? 1.3 : 1
    return EXPOSURE * exposureFor(open, this.sky.light) * this.exposureScale * cabin
  }

  /**
   * The light for this frame, from where the eye is: the sun's shadow fitted
   * round what it can see, the environment of the place, the paper screens lit
   * from their far side, and the eye's exposure easing toward the place's.
   * A jump of the camera (a cut, a teleport) is not eased.
   */
  private light (dt: number, aloft: boolean) {
    const film = !!this.filming
    const cam = this.camera
    const p = cam.position
    const inside = !aloft && p.y < 6 && indoors(p.x, p.z)
    const here = this.house.here
    const place = inside ? 'room' : aloft || p.y > 8 ? 'aerial' : LIKE[here] ?? 'room'
    if (place !== this.envPlace) { this.envPlace = place; this.refreshEnv() }
    this.room.setEyeInside(inside)
    const mode = film ? 'film' : aloft ? 'aerial' : this.state.walk || this.viewSpot ? 'walk' : null
    if (mode) {
      const reach = shadowFocus(p, cam.getWorldDirection(new Vector3()), mode, inside, this.focusAt)
      this.room.setShadowFocus(this.focusAt, reach)
      this.shadowCover.set(this.focusAt, reach)
    } else {
      this.room.setShadowFocus(null)
    }
    // The gardens and the house outside cast, once they are built.
    let built = false
    // (Once the whole first pass is in: the stand-ins below are taken from what stands when both are.)
    if (this.castHouse()) { built = true }
    if (!this.castDone.land && this.land) {
      this.castDone.land = true
      for (const c of this.land.group.children) {
        if (c.name === 'house') {
          castIn(c)
          // The tiles (the ridge's courses and the ogre tiles answer by their own names) cast through a plain stand-in (light.ts, roofShade).
          c.traverse((o) => { if (['kawara', 'munagawara', 'onigawara'].includes(o.userData.info as string)) { o.castShadow = false; o.userData.ownShadow = true } })
          c.add(this.roofShade)
        }
        // The garden trees cast through their stand-ins (gardenTrees.ts: the coarse wood and a third of the leaves), not their full crowns.
        if (c.name === 'gardenTrees') { c.userData.ownShadow = true; c.traverse((o) => { o.castShadow = !!o.userData.caster; o.receiveShadow = (o as Mesh).isMesh }) }
        const m = c as Mesh
        if (m.isMesh && !(m as InstancedMesh).isInstancedMesh && (m.material as Material).type === 'MeshLambertMaterial') { m.receiveShadow = true }
      }
      built = true
    }
    // The west garden's planting is mounted a little at a time after its garden (garden.ts): it settles its own shadows,
    // but the casters are counted again once it stands, and the stand-ins wait for it.
    if (!this.castDone.west && this.castDone.house && this.room.westReady()) {
      this.castDone.west = true
      built = true
    }
    if (built && this.castDone.house && this.castDone.land && this.castDone.west) {
      // The heavy still things (the garden wall's tiled cap, the big stones, the eaves' gutters) cast through coarse copies
      // (light.ts, standIn); not the bonsai room nor any bonsai (the collection settles its own): their trees change under
      // the hand, and a coarse copy taken now would cast the tree as it was. Taken with every caster on, whatever the eye
      // is looking at as they are made: one the view had turned off (Casters, below) would otherwise keep casting in full
      // ever after, and which did would hang on where the eye happened to be.
      this.casters.set(this.scene, 'all', true, cam, this.room.sun.position, this.shadowCover)
      const living = [this.room.zones.zashiki, ...this.trees.map(t => t.group)].map(o => ({ o, was: o.userData.ownShadow as unknown }))
      for (const { o } of living) { o.userData.ownShadow = true }
      this.standIns.push(...standIns(this.scene))
      for (const { o, was } of living) { o.userData.ownShadow = was }
    }
    if (this.castersStale) { this.castersStale = false; built = true }
    // What casts has changed: the room is photographed again in its new shadows.
    if (built && !film) { this.envTimer = Math.min(this.envTimer > 0 ? this.envTimer : 0.05, 0.05) }
    // The casters are sorted again when something was built or the mode changes, by where each stands: what was added
    // or dressed since the last frame has no world matrix yet, and would be sorted as if it stood at the origin, indoors.
    const castMode = film || !mode ? 'all' : inside ? 'in' : aloft ? 'aerial' : 'out'
    if (built || castMode !== this.castMode) { this.scene.updateMatrixWorld(); this.castMode = castMode }
    this.casters.set(this.scene, castMode, built, cam, this.room.sun.target.position.clone().sub(this.room.sun.position).normalize(), this.shadowCover)
    // The collection's trees are all outdoors but one: from inside the house they cast nothing that is seen.
    this.collection.cast = !!film || !mode || !inside
    const jump = p.distanceToSquared(this.lastEye) > 9
    this.lastEye.copy(p)
    const goal = this.exposureGoal()
    this.renderer.toneMappingExposure = jump ? (this.eye.value = goal) : this.eye.update(goal, dt)
  }

  /**
   * Everything that happens in a frame, by `dt` seconds of the one clock that
   * drives the wind, the water, the fish, the weather, the doors and the
   * trees. Wall time reaches it only through `frame`; a film steps it itself.
   */
  private tick (dt: number, raw: number, draw = true) {
    const film = this.filming
    if (!film) { this.simulate(dt); this.stepSky(dt) } else { this.filmSky() }
    let moving = false
    for (const t of this.trees) { if (t.update(dt)) { moving = true } }
    this.stepTreeSnow(dt)
    if (film) { this.filmTrees() }
    if (this.worldDirty && !moving) { this.rebuildWorld() }
    this.stepPieces(dt)
    if (this.room.update(this.clock, dt)) { this.audio.thock() }
    if (!film) { this.moveCamera(dt) }
    const h = this.hover
    if (h && h.kind === 'cut' && !film) {
      if (!this.empty && !this.showing) { this.kit.place(h.point, h.spec.dirToWorld(h.node.dir.clone()), this.camera, h.radius) }
      this.marker.scale.setScalar(Math.max(h.radius * 1.5, 0.006) * (1 + 0.08 * Math.sin(this.clock * 6)))
    }

    // The hand follows where it was asked to be a moment behind; the marker is exact.
    this.kit.update(dt)
    // No tool in the air from above, nor in a film.
    if (this.state.aerial || film) { this.kit.hand.visible = false }
    if (film) { this.marker.visible = false }
    const bare = this.state.bare
    if (!film) { for (const t of this.trees) { t.setBare(bare && t.id === this.state.focus) } }

    const u = this.assets.uniforms
    u.uTime.value = this.clock
    u.uSunDir.value.copy(this.room.sun.position).sub(this.room.sun.target.position).normalize().transformDirection(this.camera.matrixWorldInverse)

    if (this.envTimer > 0) {
      this.envTimer -= dt
      if (this.envTimer <= 0) { this.refreshEnv(true) }
    }
    const show = this.showing
    if (show) {
      // Up from the roll to a hand's breadth from the eye, turned over, and then the hand takes it where it is wanted.
      show.t += dt
      const T = 0.9
      const k = Math.min(1, show.t / 0.3)
      const e = k * k * (3 - 2 * k)
      const hand = this.kit.hand
      const fwd = this.camera.getWorldDirection(new Vector3())
      const up = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1)
      this.kit.hold(true)
      hand.quaternion.copy(this.camera.quaternion).multiply(new Quaternion().setFromEuler(new Euler(0.3, 0.2 + show.t / T * Math.PI * 0.8, -0.75)))
      // Far enough off that the whole tool is in the picture, and held by its middle, not its tip.
      hand.position.set(0, 0, 0)
      hand.updateMatrixWorld(true)
      const box = this.showBox.setFromObject(hand)
      const mid = box.getCenter(new Vector3())
      const size = box.getSize(new Vector3()).length()
      const dist = Math.max(0.7, size / (2 * Math.tan(this.camera.fov * Math.PI / 360)) / 0.62)
      const at = this.camera.position.clone().addScaledVector(fwd, dist).addScaledVector(up, dist * 0.045).sub(mid)
      hand.position.lerpVectors(show.from, at, e)
      this.kit.jump()
      // From the eye it goes straight to work, or home if there is nothing for it to do.
      if (show.t >= T) { this.showing = null; this.showHover() }
    }
    this.house.update(this.camera, this.clock, dt)
    { const h = this.house.hearing(this.camera.position); this.audio.hearth(h.fire, h.clock) }
    this.pondSounds()
    if (!film) { this.stepHands(dt) }
    // From above the whole house is seen at once; a film camera over a wall or the roof sees the gardens as well as what it sees anyway.
    if (film) {
      const p = this.camera.position
      const inside = ZONES.some(z => p.x >= z.box.x0 && p.x <= z.box.x1 && p.z >= z.box.z0 && p.z <= z.box.z1)
      if (!inside || p.y > 4.6) { this.house.showOutside(inside) }
    } else if (this.state.aerial) { this.house.showOutside() }
    // A tree is drawn only when the part of the house it stands in is; the one in the hands always is. From above none are.
    const aloft = this.state.aerial && !film
    for (const t of this.trees) { t.group.visible = !aloft && (t === this.carry?.spec || this.house.shown.includes(this.spotOf(t).zone)) }
    this.stepCollection(aloft)
    if (this.land) { this.cullLand(); if (this.land.group.visible) { this.land.update(this.clock, dt, this.camera) } }
    this.stepPrecip()
    if (!film) { this.thumbs.step() }
    // The first frame is lit by the room itself, photographed now that everything in it has been set for the frame.
    if (this.firstFrame) { this.renderer.shadowMap.needsUpdate = true; this.refreshEnv(true); this.envLight = this.sky.light }
    this.light(dt, aloft)
    // Under cloud, snow or a new moon the sun casts nothing worth a pass: the last map stays, too faint to see, until it shines again.
    // From the air a shadow moves less than a texel a frame: every third frame is enough.
    const faint = this.room.sun.intensity < 0.12
    const every = aloft ? Math.max(3, this.shadowEvery) : this.shadowEvery
    this.renderer.shadowMap.needsUpdate = (film ? draw : !faint && this.frameNo % every === 0) || this.shadowsAgain
    this.shadowsAgain = false
    if (film) {
      if (draw) { this.filmDraw(film) }
    } else {
      this.post.render(this.renderer, this.scene, this.camera)
    }

    this.stateTimer += dt
    if (this.stateTimer > 0.25) { this.stateTimer = 0; this.pushState() }
    this.saveTimer += dt
    if (this.dirty && this.saveTimer > 15 && !film) { void this.save() }
  }
}
