// The larger house, as numbers. Nothing is drawn from this file yet and
// nothing imports it: it is the plan of the enlargement written down once,
// so that the pieces that build it (the outside, the plan and walking, then
// one room per agent) read the same rectangles, lines and heights instead of
// each working them out again. `docs/HOUSE.md` says what the rooms are and
// why; `docs/PLAN.md` (branch 5) says who builds what, in what order.
//
// Plain data only: no three.js, no Vue. A later step that needs a number
// imports it from here; when a step changes a number, it changes it here.
// `scripts/layout-check.mjs` checks the geometry: rooms that do not overlap,
// doors on the walls between their two places, the mat grid, roofs that
// clear each other, vehicles clear of walls and the road.
//
// Scale: a unit is 40 cm. -x is south, +x north, +z west, -z east. The
// house grows east (-z), into the yard that was left open for it.

// ---------------------------------------------------------------- module and levels

/** One tatami is 5 by 2.5 units (2.0 by 1.0 m; `HouseKit.tatami()` in room.ts). A ken is 5. The plan keeps to a 2.5 grid. */
export const GRID = 2.5
export const MAT = { long: 5, short: 2.5, area: 12.5 }

/**
 * Floor levels (y). The tatami and the boards are the existing rooms' own
 * (`FLOOR` in room.ts, `BOARD_Y` and `DOMA` in hearth.ts); the bath is a step
 * down for its tiles and drain; outside is the shelf the house stands on.
 */
export const LEVEL = { tatami: -0.8, boards: -0.82, bath: -1.0, earth: -1.3, ground: -1.35 } as const

/** What is underfoot, as plan.ts names it (plan.ts `Surface`, which this file does not import). */
export type Ground = 'tatami' | 'boards' | 'earth' | 'gravel' | 'stone' | 'moss' | 'tile'

// ---------------------------------------------------------------- the new places

/** The places the enlargement adds. Step 3 adds them to `ZoneId` in doors.ts. */
export type NewZoneId = 'higashi' | 'toritsugi' | 'tsuginoma' | 'butsuma' | 'nando' | 'sagyoba' | 'roka' | 'furo' | 'naka' | 'yard'
/** The places that exist now (doors.ts `ZoneId`). */
export type OldZoneId = 'zashiki' | 'south' | 'chanoma' | 'west' | 'genkan' | 'daidokoro' | 'north'
export type AnyZoneId = OldZoneId | NewZoneId

export interface Rect { x0: number, x1: number, z0: number, z1: number }
/** A floor: a rectangle at a height, on a surface. Step 3 turns these into plan.ts `Floor`s. */
export interface FloorRect extends Rect { y: number, ground: Ground, what: string }
export interface Place {
  id: NewZoneId
  what: string
  /** The ground it covers, for knowing where the eye is (plan.ts `Zone.box`); a place of two boxes is listed as two zones. */
  boxes: Rect[]
  /** Its floors, which together fill the boxes (outdoor places: their own ground only). */
  floors: FloorRect[]
  /** Mats, where it is a matted room. */
  mats?: number
  /** The room file that builds it (steps 4 to 13), and that owns its doors. */
  owner: string
  /** Under the house's roofs (house.ts `ROOFED`), or out in the open air. */
  roofed: boolean
}

/**
 * The outer faces of the new walls. The wing's long walls stand on the same
 * lines as the house's own (outer faces 0.06 outside the 2.5 grid, as the
 * existing x = 17.56 and z = -5.06), so the wing is two ken wide (x 4.94..15.06)
 * and six ken long (z -5.06..-35.06).
 */
export const WING = { x0: 4.94, x1: 15.06, z0: -35.06, z1: -5.06 }
/** The lean-to along the wing's north side: the corridor (to x 17.53, the house's own north wall line), then the bath annex (to x 20). */
export const GEYA = { x: 17.53, annexX: 20, annexZ: -22.5 }
/** The workroom's lean-to on the wing's south side, at its east end. */
export const SAGYO_GEYA = { x: -0.06, z1: -27.5 }
/** The glazed veranda's outer line (1.84 wide, as the west veranda): along corridor A at z -6.9, along the wing at x 3.1. */
export const EN = { z: -6.9, x: 3.1 }

export const PLACES: Place[] = [
  {
    // Steps 3 (frame) and 11 (engawaEast.ts). The round paper window of the bonsai room now lights it.
    id: 'higashi',
    what: 'The glazed east veranda: corridor A behind the bonsai room, then the engawa along the wing\'s south face',
    boxes: [{ x0: -5, x1: 4.94, z0: EN.z, z1: -5.06 }, { x0: EN.x, x1: 4.94, z0: -27.5, z1: EN.z }],
    floors: [
      { x0: -5, x1: 4.94, z0: EN.z, z1: -5.06, y: LEVEL.boards, ground: 'boards', what: 'corridor A' },
      { x0: EN.x, x1: 4.94, z0: -27.5, z1: EN.z, y: LEVEL.boards, ground: 'boards', what: 'the wing\'s engawa' }
    ],
    owner: 'engawaEast.ts',
    roofed: true
  },
  {
    // Steps 3 and 4. Entered from the landing; the passage leads to the veranda for guests going to the bonsai room.
    id: 'toritsugi',
    what: 'The entry passage with its cupboard (boards), then the guests\' hall of three mats',
    boxes: [{ x0: 4.94, x1: 15.06, z0: -10, z1: -5.06 }],
    floors: [
      { x0: 4.94, x1: 7.5, z0: -10, z1: -5.06, y: LEVEL.boards, ground: 'boards', what: 'the passage and its cupboard' },
      { x0: 7.5, x1: 15.06, z0: -10, z1: -5.06, y: LEVEL.tatami, ground: 'tatami', what: 'the hall, three mats' }
    ],
    mats: 3,
    owner: 'toritsugi.ts',
    roofed: true
  },
  {
    // Steps 3 and 5. The second formal room; its four fusuma under the carved transom open it into the butsuma.
    id: 'tsuginoma',
    what: 'The second formal room, eight mats',
    boxes: [{ x0: 4.94, x1: 15.06, z0: -20, z1: -10 }],
    floors: [{ x0: 4.94, x1: 15.06, z0: -20, z1: -10, y: LEVEL.tatami, ground: 'tatami', what: 'eight mats' }],
    mats: 8,
    owner: 'tsuginoma.ts',
    roofed: true
  },
  {
    // Steps 3 and 6. The altar stands in the band on the north side, facing south, with cupboards beside it.
    id: 'butsuma',
    what: 'The altar room, four and a half mats, and the band of boards with the butsudan',
    boxes: [{ x0: 4.94, x1: 15.06, z0: -27.5, z1: -20 }],
    floors: [
      { x0: 4.94, x1: 12.5, z0: -27.5, z1: -20, y: LEVEL.tatami, ground: 'tatami', what: 'four and a half mats' },
      { x0: 12.5, x1: 15.06, z0: -27.5, z1: -20, y: LEVEL.tatami, ground: 'boards', what: 'the butsudan\'s band (1.5 mats of boards, flush with the mats)' }
    ],
    mats: 4.5,
    owner: 'butsuma.ts',
    roofed: true
  },
  {
    // Steps 3 and 7. No window but a small barred one in the east wall.
    id: 'nando',
    what: 'The store room, three mats',
    boxes: [{ x0: 10, x1: 15.06, z0: -35.06, z1: -27.5 }],
    floors: [{ x0: 10, x1: 15.06, z0: -35.06, z1: -27.5, y: LEVEL.tatami, ground: 'tatami', what: 'three mats' }],
    mats: 3,
    owner: 'nando.ts',
    roofed: true
  },
  {
    // Steps 3 and 9. Boards inside the wing, an earth floor under the south lean-to, big doors to the yard.
    id: 'sagyoba',
    what: 'The grower\'s workroom: three mats of boards, three of earth floor',
    boxes: [{ x0: SAGYO_GEYA.x, x1: 10, z0: -35.06, z1: SAGYO_GEYA.z1 }],
    floors: [
      { x0: 4.94, x1: 10, z0: -35.06, z1: -27.5, y: LEVEL.boards, ground: 'boards', what: 'the bench floor' },
      { x0: SAGYO_GEYA.x, x1: 4.94, z0: -35.06, z1: -27.5, y: LEVEL.earth, ground: 'earth', what: 'the earth floor under the lean-to' }
    ],
    owner: 'sagyoba.ts',
    roofed: true
  },
  {
    // Steps 3 and 10. The landing (z -5.06..-7.5) is where guests step up from the shikidai.
    id: 'roka',
    what: 'The north corridor under the lean-to, with the shikidai landing at its west end',
    boxes: [{ x0: 15.06, x1: GEYA.x, z0: -25, z1: -5.06 }],
    floors: [{ x0: 15.06, x1: GEYA.x, z0: -25, z1: -5.06, y: LEVEL.boards, ground: 'boards', what: 'polished boards' }],
    owner: 'roka.ts',
    roofed: true
  },
  {
    // Steps 3 and 8. Washroom, bath, and the toilet in its own small box at the corridor's end.
    id: 'furo',
    what: 'The washroom, the bath, and the toilet',
    boxes: [{ x0: 15.06, x1: GEYA.annexX, z0: -35.06, z1: -25 }, { x0: GEYA.x, x1: GEYA.annexX, z0: -25, z1: GEYA.annexZ }],
    floors: [
      { x0: 15.06, x1: GEYA.annexX, z0: -30, z1: -25, y: LEVEL.boards, ground: 'boards', what: 'the washroom, two mats' },
      { x0: 15.06, x1: GEYA.annexX, z0: -35.06, z1: -30, y: LEVEL.bath, ground: 'tile', what: 'the bath, two mats, small blue tiles' },
      { x0: GEYA.x, x1: GEYA.annexX, z0: -25, z1: GEYA.annexZ, y: LEVEL.boards, ground: 'boards', what: 'the toilet' }
    ],
    owner: 'furo.ts',
    roofed: true
  },
  {
    // Steps 3 and 12. Benches of trees and the nursery, in full winter sun south of the wing.
    id: 'naka',
    what: 'The grower\'s court: gravel and moss, benches, the nursery, a tap',
    boxes: [{ x0: -5, x1: EN.x, z0: -27.5, z1: EN.z }],
    floors: [{ x0: -5, x1: EN.x, z0: -27.5, z1: EN.z, y: LEVEL.ground, ground: 'gravel', what: 'gravel, with moss where it stays damp' }],
    owner: 'naka.ts',
    roofed: false
  },
  {
    // Steps 3 and 13. Looked up last of all places (it overlaps the others' boxes on purpose).
    id: 'yard',
    what: 'The yard: south of the court, east of the wing, and the north strip east of z -12',
    boxes: [{ x0: -40, x1: 60, z0: -60, z1: -12 }],
    floors: [{ x0: -13.8, x1: 23.4, z0: -50, z1: -9.6, y: LEVEL.ground, ground: 'earth', what: 'level earth, gravel under the carport' }],
    owner: 'yard.ts',
    roofed: false
  }
]

/**
 * The outdoor places' boxes as they become (plan.ts `ZONES`): `south` and
 * `north` stop at z -12, where `yard` takes over. Step 3.
 */
export const OUTDOOR_BOXES: Record<'north' | 'south' | 'west', Rect> = {
  north: { x0: 17.53, x1: 60, z0: -12, z1: 4.6 },
  south: { x0: -40, x1: -5, z0: -12, z1: 8.34 },
  west: { x0: -40, x1: 40, z0: 5, z1: 40 }
}
/** The order zones are looked up in (plan.ts `zoneAt`): rooms first, then the court, then the gardens, the yard last. */
export const ZONE_ORDER: AnyZoneId[] = [
  'zashiki', 'chanoma', 'genkan', 'daidokoro',
  'higashi', 'toritsugi', 'tsuginoma', 'butsuma', 'nando', 'sagyoba', 'roka', 'furo',
  'naka', 'north', 'south', 'west', 'yard'
]
/** The places with open sky over them (step 3: `OUTDOOR` in plan.ts, for game.ts's weather and light by place). */
export const OUTDOOR: AnyZoneId[] = ['north', 'south', 'west', 'naka', 'yard']
/** Which existing outdoor place's weather and light a new outdoor place borrows (step 3, game.ts). */
export const OUTDOOR_LIKE: Record<'naka' | 'yard', 'south' | 'north'> = { naka: 'south', yard: 'north' }

// ---------------------------------------------------------------- walls

/**
 * A wall line: the face a walker keeps clear of, and where a door or window
 * can be. `outer` walls are seen from outside (step 2 builds their skin, with
 * storm shutters over every opening); the others are partitions (step 3).
 * `sides` are the two places it parts, the first on the low side of `line`.
 */
export interface WallLine {
  id: string
  axis: 'x' | 'z'
  line: number
  from: number
  to: number
  sides: readonly [AnyZoneId, AnyZoneId]
  outer: boolean
  what: string
}

const WL = (id: string, axis: 'x' | 'z', line: number, from: number, to: number, sides: readonly [AnyZoneId, AnyZoneId], outer: boolean, what: string): WallLine => ({ id, axis, line, from, to, sides, outer, what })

export const WALL_LINES: WallLine[] = [
  // The existing east walls, which stay solid but for one opening: the bonsai room's (alcove, shelf, round window) and the living room's (tree board, closets).
  WL('zashikiEast', 'x', -5.06, -5, 4.94, ['higashi', 'zashiki'], false, 'the bonsai room\'s east wall, now behind corridor A'),
  WL('chanomaEast', 'x', -5.06, 4.94, 12.5, ['toritsugi', 'chanoma'], false, 'the living room\'s east wall, now behind the passage and the hall'),
  WL('genkanEast', 'x', -5.06, 12.5, 17.53, ['roka', 'genkan'], false, 'the entrance\'s east wall: the hall part solid, the earth floor\'s opened for the shikidai'),
  // Corridor A's south end, and the court's fence on the south, with the wicket.
  WL('higashiSouth', 'z', -5, EN.z, -5.06, ['south', 'higashi'], true, 'the end of corridor A, a glazed door to the south veranda'),
  WL('nakaFence', 'z', -5, -27.5, EN.z, ['south', 'naka'], true, 'a bamboo fence between the court and the bamboo bank and south yard'),
  // The engawa's glass, along corridor A and along the wing.
  WL('enGlassA', 'x', EN.z, -5, EN.x, ['naka', 'higashi'], true, 'glazed doors and their storm-shutter box, corridor A'),
  WL('enGlassB', 'z', EN.x, -27.5, EN.z, ['naka', 'higashi'], true, 'glazed doors and their storm-shutter box, the wing\'s engawa'),
  // The wing's south wall, behind the engawa: shoji into each room.
  WL('wingSouth', 'z', 4.94, -27.5, -5.06, ['higashi', 'tsuginoma'], false, 'the wing\'s south wall behind the engawa (toritsugi, tsugi-no-ma, butsuma)'),
  // The wing's cross walls.
  WL('toritsugiEast', 'x', -10, 4.94, 15.06, ['tsuginoma', 'toritsugi'], false, 'between the hall and the tsugi-no-ma'),
  WL('ranma', 'x', -20, 4.94, 15.06, ['butsuma', 'tsuginoma'], false, 'four fusuma under the carved transom'),
  WL('butsumaEast', 'x', -27.5, -5, 15.06, ['sagyoba', 'butsuma'], false, 'the court fence (x < 0), the workroom\'s west wall, the butsuma\'s east wall (sides vary along it)'),
  WL('nandoWest', 'z', 10, -35.06, -27.5, ['sagyoba', 'nando'], false, 'between the workroom\'s boards and the store'),
  WL('sagyoSouth', 'z', SAGYO_GEYA.x, -35.06, -27.5, ['yard', 'sagyoba'], true, 'the workroom lean-to\'s south wall, its big board doors'),
  WL('wingEast', 'x', -35.06, SAGYO_GEYA.x, GEYA.annexX, ['yard', 'sagyoba'], true, 'the east end: workroom, store, bath'),
  // The wing's north wall, behind the corridor and the bath.
  WL('wingNorth', 'z', 15.06, -35.06, -5.06, ['tsuginoma', 'roka'], false, 'the wing\'s north wall (toritsugi, tsugi-no-ma, butsuma, store against the corridor and the bath)'),
  WL('rokaNorth', 'z', GEYA.x, GEYA.annexZ, -5.06, ['roka', 'north'], true, 'the corridor\'s north wall, its sash windows on the north strip'),
  WL('benjoWest', 'x', GEYA.annexZ, GEYA.x, GEYA.annexX, ['furo', 'north'], true, 'the toilet\'s west wall'),
  WL('benjoSide', 'z', GEYA.x, -25, GEYA.annexZ, ['roka', 'furo'], false, 'between the corridor\'s end and the toilet'),
  WL('furoNorth', 'z', GEYA.annexX, -35.06, GEYA.annexZ, ['furo', 'north'], true, 'the annex\'s north wall: toilet, washroom and bath windows'),
  WL('datsuiWest', 'x', -25, 15.06, GEYA.annexX, ['furo', 'roka'], false, 'the corridor\'s end and the toilet\'s door wall'),
  WL('yudonoWest', 'x', -30, 15.06, GEYA.annexX, ['furo', 'furo'], false, 'between the washroom and the bath')
]

// ---------------------------------------------------------------- doors and openings

/** The door kinds of doors.ts, and a new one: `garasu`, a glazed sliding door (wavy glass in a wooden frame). Step 3 adds it. */
export type DoorKind = 'shoji' | 'fusuma' | 'gate' | 'mon' | 'koshi' | 'itado' | 'garasu'

export interface DoorSpec {
  id: string
  kind: DoorKind
  /** The axis the wall runs along, where it stands on the other axis, and the part of it the door closes (doors.ts `DoorPlan`). */
  axis: 'x' | 'z'
  line: number
  span: readonly [number, number]
  /** The places either side, the first on the low side of `line`. */
  zones: readonly [AnyZoneId, AnyZoneId]
  /** Open at the start of a visit (every new door starts shut but one). */
  open: boolean
  /** Closed by board storm shutters until its room is built: step 2 builds the shutters; the room's step takes them down and sets this false. */
  shut: boolean
  /** The room file that builds its panels. */
  owner: string
  what: string
}

/**
 * Every door of the enlargement. `DoorPlan` has two panels, so four fusuma
 * are written as two doors (`ranmaA`, `ranmaB`). Doors that face the open
 * air start behind storm shutters (`shut`); gates do not.
 */
export const DOORS: DoorSpec[] = [
  { id: 'higashiS', kind: 'garasu', axis: 'z', line: -5, span: [-6.85, -5.15], zones: ['south', 'higashi'], open: false, shut: false, owner: 'engawaEast.ts', what: 'from the south veranda into corridor A' },
  { id: 'shiori2', kind: 'gate', axis: 'z', line: -5, span: [-9.0, -7.15], zones: ['south', 'naka'], open: false, shut: false, owner: 'naka.ts', what: 'a wicket from the dry garden\'s gravel into the court' },
  { id: 'higashiNaka', kind: 'garasu', axis: 'x', line: EN.z, span: [-1, 1], zones: ['naka', 'higashi'], open: false, shut: false, owner: 'engawaEast.ts', what: 'from corridor A down a stone into the court' },
  { id: 'higashiToritsugi', kind: 'shoji', axis: 'z', line: 4.94, span: [EN.z, -5.15], zones: ['higashi', 'toritsugi'], open: true, shut: false, owner: 'toritsugi.ts', what: 'from the passage onto the veranda, the guests\' way to the bonsai room' },
  { id: 'shikidai', kind: 'shoji', axis: 'x', line: -5.06, span: [15.15, 17.35], zones: ['roka', 'genkan'], open: false, shut: false, owner: 'toritsugi.ts', what: 'from the earth floor up the shikidai onto the landing (genkan.ts makes the opening, step 3)' },
  { id: 'toritsugiRoka', kind: 'shoji', axis: 'z', line: 15.06, span: [-9.8, -5.3], zones: ['toritsugi', 'roka'], open: false, shut: false, owner: 'toritsugi.ts', what: 'from the landing south into the hall' },
  { id: 'toritsugiTsugi', kind: 'fusuma', axis: 'x', line: -10, span: [10, 15], zones: ['tsuginoma', 'toritsugi'], open: false, shut: false, owner: 'tsuginoma.ts', what: 'from the hall into the tsugi-no-ma' },
  { id: 'tsuginomaEn', kind: 'shoji', axis: 'z', line: 4.94, span: [-19.9, -10.1], zones: ['higashi', 'tsuginoma'], open: false, shut: false, owner: 'tsuginoma.ts', what: 'snow-viewing shoji onto the engawa, the court\'s trees seen from the mats' },
  { id: 'tsuginomaRoka', kind: 'fusuma', axis: 'z', line: 15.06, span: [-17.5, -12.5], zones: ['tsuginoma', 'roka'], open: false, shut: false, owner: 'tsuginoma.ts', what: 'from the corridor into the tsugi-no-ma' },
  { id: 'ranmaA', kind: 'fusuma', axis: 'x', line: -20, span: [5, 10], zones: ['butsuma', 'tsuginoma'], open: false, shut: false, owner: 'tsuginoma.ts', what: 'the south pair of the four fusuma under the transom' },
  { id: 'ranmaB', kind: 'fusuma', axis: 'x', line: -20, span: [10, 15], zones: ['butsuma', 'tsuginoma'], open: false, shut: false, owner: 'tsuginoma.ts', what: 'the north pair' },
  { id: 'butsumaEn', kind: 'shoji', axis: 'z', line: 4.94, span: [-27.3, -20.2], zones: ['higashi', 'butsuma'], open: false, shut: false, owner: 'butsuma.ts', what: 'onto the engawa' },
  { id: 'butsumaNando', kind: 'fusuma', axis: 'x', line: -27.5, span: [10.1, 12.4], zones: ['nando', 'butsuma'], open: false, shut: false, owner: 'nando.ts', what: 'from the butsuma into the store' },
  { id: 'nandoSagyo', kind: 'itado', axis: 'z', line: 10, span: [-34.6, -31.4], zones: ['sagyoba', 'nando'], open: false, shut: false, owner: 'nando.ts', what: 'from the workroom into the store' },
  { id: 'enSagyo', kind: 'itado', axis: 'x', line: -27.5, span: [3.2, 4.85], zones: ['sagyoba', 'higashi'], open: false, shut: false, owner: 'sagyoba.ts', what: 'from the engawa\'s end down into the workroom' },
  { id: 'sagyoNaka', kind: 'garasu', axis: 'x', line: -27.5, span: [0.3, 2.9], zones: ['sagyoba', 'naka'], open: false, shut: false, owner: 'sagyoba.ts', what: 'from the workroom\'s earth floor into the court' },
  { id: 'sagyoYard', kind: 'itado', axis: 'z', line: SAGYO_GEYA.x, span: [-34.5, -28.5], zones: ['yard', 'sagyoba'], open: false, shut: true, owner: 'sagyoba.ts', what: 'the big board doors to the yard, where the truck stands' },
  { id: 'datsui', kind: 'itado', axis: 'x', line: -25, span: [15.2, 17.4], zones: ['furo', 'roka'], open: false, shut: false, owner: 'furo.ts', what: 'from the corridor\'s end into the washroom' },
  { id: 'yudono', kind: 'garasu', axis: 'x', line: -30, span: [16.0, 18.0], zones: ['furo', 'furo'], open: false, shut: false, owner: 'furo.ts', what: 'frosted glass into the bath' },
  { id: 'benjo', kind: 'itado', axis: 'x', line: -25, span: [17.9, 19.6], zones: ['furo', 'furo'], open: false, shut: false, owner: 'furo.ts', what: 'from the washroom into the toilet' },
  { id: 'nakaYard', kind: 'gate', axis: 'x', line: -27.5, span: [-4.5, -2.5], zones: ['yard', 'naka'], open: false, shut: false, owner: 'naka.ts', what: 'the court\'s gate to the yard; its leaf swings into the court' }
]

/** A window in an outer wall: the part of the wall, sill and head heights (y). All start behind storm shutters. */
export interface WindowSpec {
  id: string
  axis: 'x' | 'z'
  line: number
  span: readonly [number, number]
  sill: number
  head: number
  /** The room inside, and the place it looks onto. */
  zones: readonly [AnyZoneId, AnyZoneId]
  shut: boolean
  owner: string
  what: string
}

/**
 * The windows of the outer walls (proposed: a room's step may move one by a
 * mat). Seen only through `looksIn` (house.ts): near and square to the glass.
 * Step 2 builds a dark backing behind each, so nothing is seen through it
 * from outside while the room is not drawn.
 */
export const WINDOWS: WindowSpec[] = [
  { id: 'rokaW1', axis: 'z', line: GEYA.x, span: [-11.5, -8.5], sill: 0.9, head: 3.6, zones: ['roka', 'north'], shut: false, owner: 'roka.ts', what: 'sash window on the north strip' },
  { id: 'rokaW2', axis: 'z', line: GEYA.x, span: [-16.5, -13.5], sill: 0.9, head: 3.6, zones: ['roka', 'north'], shut: false, owner: 'roka.ts', what: 'sash window, the stone basin and nandina outside' },
  { id: 'rokaW3', axis: 'z', line: GEYA.x, span: [-21.5, -18.5], sill: 0.9, head: 3.6, zones: ['roka', 'north'], shut: false, owner: 'roka.ts', what: 'sash window' },
  { id: 'benjoW', axis: 'z', line: GEYA.annexX, span: [-24.2, -23.2], sill: 2.2, head: 3.1, zones: ['furo', 'north'], shut: false, owner: 'furo.ts', what: 'the toilet\'s small high window, barred' },
  { id: 'datsuiW', axis: 'z', line: GEYA.annexX, span: [-29, -26], sill: 1.4, head: 3.0, zones: ['furo', 'north'], shut: false, owner: 'furo.ts', what: 'washroom window over the washer' },
  { id: 'yudonoW', axis: 'z', line: GEYA.annexX, span: [-34, -31], sill: 1.2, head: 3.0, zones: ['furo', 'north'], shut: false, owner: 'furo.ts', what: 'the bath\'s frosted window to the back' },
  { id: 'nandoW', axis: 'x', line: -35.06, span: [12, 13.5], sill: 2.0, head: 3.0, zones: ['yard', 'nando'], shut: false, owner: 'nando.ts', what: 'the store\'s one small barred window' },
  { id: 'sagyoW1', axis: 'x', line: -35.06, span: [5.5, 9.5], sill: 1.0, head: 3.6, zones: ['yard', 'sagyoba'], shut: true, owner: 'sagyoba.ts', what: 'the workroom\'s window over the bench' },
  { id: 'sagyoW2', axis: 'x', line: -35.06, span: [1, 4], sill: 0.6, head: 3.0, zones: ['yard', 'sagyoba'], shut: true, owner: 'sagyoba.ts', what: 'the earth floor\'s window' },
  { id: 'nandoW', axis: 'x', line: -35.06, span: [12, 13.5], sill: 2.0, head: 3.0, zones: ['yard', 'nando'], shut: true, owner: 'nando.ts', what: 'the store\'s one small barred window' },
  { id: 'sagyoW1', axis: 'x', line: -35.06, span: [5.5, 9.5], sill: 1.0, head: 3.6, zones: ['yard', 'sagyoba'], shut: false, owner: 'sagyoba.ts', what: 'the workroom\'s window over the bench' },
  { id: 'sagyoW2', axis: 'x', line: -35.06, span: [1, 4], sill: 0.6, head: 3.0, zones: ['yard', 'sagyoba'], shut: false, owner: 'sagyoba.ts', what: 'the earth floor\'s window' }
]

/**
 * Where the existing house is opened. Step 3 (plan.ts and genkan.ts) and
 * step 4 (the shoe cupboard and umbrella stand).
 */
export const OPENED = {
  /** The earth floor's east wall (z -5.06) opens for the shikidai; the step itself is a board on the earth floor. */
  shikidai: { line: -5.06, span: [15.15, 17.35] as const, step: { x0: 15.15, x1: 17.35, z0: -5.0, z1: -4.35, y: -1.06 } },
  /**
   * The shoe cupboard (genkan.ts `GETA`, now x 14.78..16.98 against the east
   * wall) moves to the earth floor's west wall, the partition with the
   * kitchen (z -0.06..-0.9); the umbrella stand (now at 17.1, -0.4) moves to
   * its north end, clear of the lattice door's inner leaf.
   */
  shoeCupboard: { x0: 15.0, x1: 16.9, z0: -0.9, z1: -0.06 },
  umbrella: { x: 17.15, z: -1.25 },
  /** The walker's wall W(-5, gz0, -5, -5) in plan.ts (gz0 = -9.34) becomes: wall z -5..-5.15, door higashiS, post -6.85..-7.15, wicket shiori2, wall -9.0..-9.34. */
  southEastWall: { line: -5, keep: [[-5.15, -5], [-7.15, -6.85], [-9.34, -9.0]] as ReadonlyArray<readonly [number, number]> }
}

/**
 * Seeing between places through open air or glass (plan.ts `Link.box`:
 * x0 x1 y0 y1 z0 z1). Step 3. There is no link from the bonsai room into
 * anything new (its round window is paper), and none from `south` but
 * through the two doors.
 */
export const LINK_BOXES: Array<{ a: AnyZoneId, b: AnyZoneId, box: readonly [number, number, number, number, number, number], what: string, glazed?: boolean }> = [
  // Step 11: a wall of glass, seen through from anywhere it is in view (`glazed`), not only near and square as a window is.
  { a: 'higashi', b: 'naka', box: [-5, EN.x, LEVEL.tatami, 3.6, EN.z - 0.05, EN.z + 0.05], what: 'corridor A\'s glass', glazed: true },
  { a: 'higashi', b: 'naka', box: [EN.x - 0.05, EN.x + 0.05, LEVEL.tatami, 3.6, -27.5, EN.z], what: 'the engawa\'s glass', glazed: true },
  { a: 'naka', b: 'yard', box: [-5, 0, -0.15, 6, -27.6, -27.4], what: 'over the court\'s east fence' },
  { a: 'north', b: 'yard', box: [17.5, 23.6, LEVEL.ground, 6, -12.05, -11.95], what: 'along the north strip' },
  // Step 5 (tsuginoma.ts): the snow-viewing shoji's glass, seen through with the shoji shut.
  { a: 'tsuginoma', b: 'higashi', box: [4.89, 4.99, -0.59, 0.79, -19.9, -10.1], what: 'the snow-viewing glass' },
  // Step 7 (nando.ts): the store's barred window, its glass seen through to the yard.
  { a: 'nando', b: 'yard', box: [12, 13.5, 2.0, 3.0, -35.11, -35.01], what: 'the store\'s barred window' },
  // Step 10 (roka.ts): the corridor's three windows, onto the north strip (the first) and the yard's part of it past z -12.
  { a: 'roka', b: 'north', box: [GEYA.x - 0.12, GEYA.x + 0.02, 0.9, 3.6, -11.5, -8.5], what: 'the corridor\'s first window' },
  { a: 'roka', b: 'yard', box: [GEYA.x - 0.12, GEYA.x + 0.02, 0.9, 3.6, -16.5, -13.5], what: 'the corridor\'s middle window, the basin and the nandina' },
  { a: 'roka', b: 'yard', box: [GEYA.x - 0.12, GEYA.x + 0.02, 0.9, 3.6, -21.5, -18.5], what: 'the corridor\'s far window' },
  // Step 9 (sagyoba.ts): the workroom's two windows on the yard, and the glazed door to the court, seen through shut.
  { a: 'sagyoba', b: 'yard', box: [5.5, 9.5, 1.0, 3.6, -35.11, -35.01], what: 'the window over the bench' },
  { a: 'sagyoba', b: 'yard', box: [1, 4, 0.6, 3.0, -35.11, -35.01], what: 'the earth floor\'s window' },
  { a: 'sagyoba', b: 'naka', box: [0.3, 2.9, -1.3, 3.6, -27.55, -27.45], what: 'the glazed door to the court' },
  // Step 13: from the road and the drive-in (plan.ts counts them as the approach, `north`), into the yard over the plot wall and the hedge.
  { a: 'north', b: 'yard', box: [23.65, 23.85, LEVEL.ground, 9, -50.5, -12], what: 'over the plot wall and the hedge from the road, and up the drive-in' }
]

// ---------------------------------------------------------------- the roofs

/**
 * The main roof as it is (houseShell.ts): walls, wall top, eave overhang,
 * pitch, eave seat (where the tiles rest at the eave; the rafters' undersides
 * are 0.28 lower), the ridge seat, the ridge's run, the kitchen vent's roof.
 * Kept, but for its east eave, which is cut between the wing's valleys, and
 * the east run of the tiled north-east pent, which goes. Step 2.
 */
export const MAIN_ROOF = {
  walls: { x0: -5.06, x1: 17.56, z0: -5.06, z1: 5.06 },
  top: 6.25,
  out: 2.3,
  pitch: 0.56,
  /** The slope's concave sag (照り) and the corners' lift (軒反り), as houseShell.ts `ROOF`. */
  conc: 0.08,
  lift: 0.24,
  liftR: 5.5,
  eaveY: 5.31,
  ridgeY: 9.43,
  ridge: { z: 0, x0: -3.86, x1: 16.36 },
  /** Seat to rafter underside (houseShell.ts `SOFFIT + RAFTER`). */
  under: 0.28,
  ventRoof: { x0: 12.9, x1: 15.5, z0: -0.85, z1: 0.85 },
  /** The east eave (z -7.36) is cut away between these, where the wing's valleys begin. */
  eastEaveCut: [2.64, 17.36] as const,
  /** The tiled pent along the east wall and over the entrance (houseShell.ts `NE`): its east run goes; the north run over the lattice door stays, ending at z -5.06 under the corridor lean-to's verge. */
  nePent: { top: 4.35, depth: 1.6, pitch: 0.45, keep: { x0: 17.56, x1: 19.16, z0: -5.06, z1: 0.5 } }
}

/**
 * The wing: an L with a hipped east end, its ridge on x = 10 dying into the
 * main roof's east slope below the main ridge. Its eaves are at the main
 * roof's height so the two meet level at the valleys' feet; at the lower
 * pitch that puts its wall top 0.14 under the main's (the rafters rest on
 * the wall top, as houseShell.ts `YE` has it).
 */
export const WING_ROOF = {
  walls: WING,
  top: 6.11,
  out: 2.3,
  pitch: 0.5,
  eaveY: 5.31,
  ridgeY: 8.99,
  /** Eave lines: north and south, and the hipped east end. */
  eaves: { x0: 2.64, x1: 17.36, z0: -37.36 },
  /** The ridge on x 10, from where it meets the main east slope to where the hips of the east end begin. */
  ridge: { x: 10, z0: -30, z1: -0.74 },
  /** The valleys, eave corner to the ridge's end. */
  valleys: [[[2.64, -7.36], [10, -0.74]], [[17.36, -7.36], [10, -0.74]]] as ReadonlyArray<readonly [readonly [number, number], readonly [number, number]]>,
  /** The north-east "ear": the main east eave kept over the landing, x 17.36..19.86. */
  ear: { x0: 17.36, x1: 19.86, z: -7.36 }
}

/**
 * The lean-tos (下屋): separate low tiled roofs, each with its head on the
 * wing's wall well under the wing's eave, so the wing's eave stands over them
 * as a second tier. The corridor and bath lean-to is one plane: its eave
 * steps out from x 18.7 to 21.2 where the annex begins. Its west verge sits
 * over the end of the kept entrance pent; it passes under the main roof's
 * north-east ear above the landing. `head` is the tile seat where it meets
 * the wing's wall; it falls `pitch` per unit outward. Their east verges stop
 * at z -35.6, under the wing's hipped end. Because they sit under the wing's
 * full eave, the bath annex's outer wall is low (about 1.8 m under the
 * rafters): a sloping ceiling, as lean-to baths have.
 */
export const LEAN_TOS = [
  {
    id: 'geya',
    what: 'over the north corridor, the landing, and the bath annex',
    head: { axis: 'z' as const, line: 15.06, y: 5.4 },
    pitch: 0.3,
    /** Its outline in plan, eaves and verges, x z. */
    outline: [[15.06, -5.06], [18.7, -5.06], [18.7, -21.66], [21.2, -21.66], [21.2, -35.6], [15.06, -35.6]] as ReadonlyArray<readonly [number, number]>,
    /** Its eaves: over the corridor, and over the annex. */
    eaves: [{ x: 18.7, z0: -21.66, z1: -5.06 }, { x: 21.2, z0: -35.6, z1: -21.66 }]
  },
  {
    id: 'sagyoGeya',
    what: 'over the workroom\'s earth floor',
    head: { axis: 'z' as const, line: 4.94, y: 5.4 },
    pitch: 0.3,
    outline: [[4.94, -26.9], [-1.2, -26.9], [-1.2, -35.6], [4.94, -35.6]] as ReadonlyArray<readonly [number, number]>,
    eaves: [{ x: -1.2, z0: -35.6, z1: -26.9 }]
  }
]

/**
 * The copper pent carried round from the south veranda: over corridor A and
 * along the wing's engawa, as the south and west pents are (houseShell.ts
 * `HISASHI`: base y at the eave 3.765, pitch 0.1614, 3.16 deep). A hip roll
 * at the south-east corner like the south-west one; a copper valley in the
 * inside corner. The south pent's verge at z -7 goes; it runs on to the hip.
 */
export const EAST_PENT = {
  y0: 3.765,
  pitch: 0.1614,
  depth: 3.16,
  /** Over corridor A: head in the bonsai room's wall at z -4.92, eave at z -8.08, from the south-east hip to the valley. */
  alongA: { head: -4.92, eave: -8.08, x0: -8.08, x1: 1.92 },
  /** Along the wing's engawa: head in the wing's wall at x 5.08, eave at x 1.92, to its end under the workroom lean-to's verge. */
  alongWing: { head: 5.08, eave: 1.92, z0: -27.5, z1: -8.08 },
  hip: [[-8.08, -8.08], [-4.92, -4.92]] as const,
  valley: [[1.92, -8.08], [5.08, -4.92]] as const
}

/** The bath's kerosene boiler outside its north wall, and its tin chimney up past the lean-to's eave. Step 8. */
export const BOILER = { x: 20.8, z: -32.6, chimneyTop: 6.6 }

// ---------------------------------------------------------------- outside

/**
 * The plot wall (houseShell.ts, kado.ts): the east run along z -9.45 goes; the
 * north run along x 23.6 carries on east to z -38, coping and all, and ends
 * at a post by the drive-in. A hedge closes the rest of the yard toward the
 * wood. Step 2 (the wall), step 3 (kado.ts's walker walls), step 13 (the hedge).
 */
export const PLOT_WALL = {
  remove: { axis: 'x' as const, line: -9.45, from: -4.9, to: 23.6 },
  extend: { axis: 'z' as const, line: 23.6, from: -38, to: -9.45 },
  driveIn: { axis: 'z' as const, line: 23.6, span: [-48, -38] as const },
  hedge: [[[23.6, -48], [23.6, -50]], [[23.6, -50], [-13.8, -50]], [[-13.8, -50], [-13.8, -9.6]]] as ReadonlyArray<readonly [readonly [number, number], readonly [number, number]]>
}
/** `PLOT` in landform.ts stays as it is: land.ts tests it before later draws, so changing it would re-roll the forest. */
export const PLOT_UNCHANGED = { x0: -13.8, x1: 23.6, z0: -9.6, z1: 21.6 }
/** `YARD.z0` in landform.ts, from -44 to -50: a small cut into the foot of the hill. Step 13. */
export const YARD_Z0 = -50

/**
 * Where the vehicles stand (vehicles.ts `PARKED`, and its copy in
 * scripts/car-look.mjs): both are inside the wing where they are now, so
 * step 2 moves them. The Crown under the carport, nose to the drive-in; the
 * truck by the workroom's big doors. The truck reaches its place from the
 * drive-in along `LANE`, between the wing's east end and the carport; the
 * driving's rule that the yard's south part (x < 3) is not driven over
 * (drive.ts `groundKind`) becomes "not into the court".
 */
export const PARKED = {
  crown: { x: 14, z: -44.5, yaw: 0.02 },
  kei: { x: -6, z: -31.5, yaw: 0.3 }
}
/** The carport: galvanised pipe posts at its corners and corrugated sheet over. Step 13. */
export const CARPORT = { x0: 7, x1: 21.5, z0: -48, z1: -41, roofY: 4.4 }
/** The way the truck goes between the wing's east wall and the carport: about 2.4 m wide. */
export const LANE = { x0: -10, x1: 23.6, z0: CARPORT.z1, z1: -35.06 }

/**
 * What the enlargement stands on, wall face to wall face (step 2): the wing,
 * the corridor and its bath annex, the workroom's lean-to, the glazed
 * veranda behind the bonsai room and along the wing. Trees, weeds, rain and
 * wheels keep out of it; with the court (`COURT`) it is what a car saved
 * there is sent home from.
 */
export const FOOTPRINT: Rect[] = [
  { x0: WING.x0, x1: WING.x1, z0: WING.z0, z1: WING.z1 },
  { x0: WING.x1, x1: GEYA.x, z0: GEYA.annexZ, z1: WING.z1 },
  { x0: WING.x1, x1: GEYA.annexX, z0: WING.z0, z1: GEYA.annexZ },
  { x0: SAGYO_GEYA.x, x1: WING.x0, z0: WING.z0, z1: SAGYO_GEYA.z1 },
  { x0: EN.x, x1: WING.x0, z0: SAGYO_GEYA.z1, z1: EN.z },
  { x0: -5, x1: WING.x0, z0: EN.z, z1: WING.z1 }
]
/** The grower's court, fence to glass (the `naka` place's box). */
export const COURT: Rect = { x0: -5, x1: EN.x, z0: -27.5, z1: EN.z }
/** Whether a point is on the footprint, or within `m` of it. */
export const inFootprint = (x: number, z: number, m = 0) => FOOTPRINT.some(r => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m)

/**
 * The nursery (collection.ts `RUN_A`, `RUN_B`, `BOX`) moves into the court,
 * out of the bamboo's winter shade. In the court its runs are turned to run
 * along z, so they face the engawa and the tsugi-no-ma's snow-viewing shoji
 * and stay out from under the copper pent's drip line (x 1.92). Step 12.
 */
export const NURSERY = {
  runA: { x: 0.2, z0: -21.6, z1: -14.3, high: 2 },
  runB: { x: -1.6, z0: -18.4, z1: -14.3, high: 1 },
  box: { x: -1.7, z: -20.0, w: 1.9, d: 1.0 }
}

/**
 * The court's own (step 12, naka.ts): the bench of trees in training along
 * the south fence, planks on piers of upright concrete blocks at working
 * height, its places (spots.ts `naka`) along it; the turntable stand where a
 * tree is worked outdoors; the standpipe. Clear of the wicket, the gate's
 * swing and the ground before the workroom's door.
 */
export const NAKA_BENCH = { x: -3.95, depth: 1.23, z0: -24.2, z1: -11.8, top: LEVEL.ground + 2.04, slots: [-12.75, -14.85, -16.95, -19.05, -21.15, -23.2] }
export const NAKA_TURNTABLE = { x: -1.55, z: -23.35, top: LEVEL.ground + 2.0 }
export const NAKA_TAP = { x: -1.3, z: -11.55 }
/** The nursery runs' plank tops (naka.ts builds them): run A on upright blocks, run B on blocks laid flat. */
export const NURSERY_TOPS = { a: LEVEL.ground + 1.065, b: LEVEL.ground + 0.565 }

/** A stone and gravel path along the north strip from the approach to the yard. Step 13 (kado.ts and yard.ts). */
export const NORTH_PATH = { x0: 20.6, x1: 23.0, z0: -38, z1: -9.3 }

// ---------------------------------------------------------------- the measure

/**
 * Viewpoints added to scripts/measure.mjs in step 3 (`stand`: x, z, yaw,
 * pitch, kneel; yaw 0 looks toward -z, pi/2 toward -x). `east-yard` is kept
 * as it is, for comparison: it now looks at the corridor's corner.
 */
export const MEASURE_VIEWS = [
  { name: 'toritsugi', stand: [16.2, -6.5, Math.PI / 2, -0.05, false], doors: { toritsugiRoka: 1 }, what: 'on the landing, looking south into the hall' },
  { name: 'tsuginoma', stand: [9.5, -11.5, 0, -0.1, true], doors: { ranmaA: 1, ranmaB: 1, tsuginomaEn: 1 }, what: 'kneeling in the tsugi-no-ma, through the transom doors to the butsuma, the engawa open' },
  { name: 'court', stand: [-2.5, -25, Math.PI + 0.25, -0.05, false], doors: {}, what: 'from the court\'s far end, back along the engawa toward the old house' },
  { name: 'yard', stand: [21.5, -49, 2.29, -0.05, false], doors: {}, what: 'by the carport, across the yard to the wing\'s east end' },
  { name: 'butsuma', stand: [6.3, -26.6, -1.98, -0.05, false], doors: { ranmaA: 1, ranmaB: 1 }, what: 'in the altar room\'s far corner, across the mats to the butsudan, the transom doors open' },
  { name: 'furo', stand: [16.4, -26.0, -0.25, -0.15, false], doors: { datsui: 1, yudono: 1 }, what: 'in the washroom at dusk, through the open glass door to the bath and its steam' },
  { name: 'nando', stand: [11.8, -28.1, 0, -0.08, false], doors: { butsumaNando: 1 }, what: 'just inside the store from the altar room, along the narrow way to the barred window' },
  { name: 'roka', stand: [16.3, -6.3, 0, -0.06, false], doors: {}, what: 'on the landing, down the north corridor\'s boards past its three windows to the washroom\'s door' },
  { name: 'sagyoba', stand: [9.2, -28.3, 0.65, -0.12, false], doors: { sagyoYard: 1 }, what: 'in the workroom\'s far corner, over the bench and down the step to the earth floor, the big doors open on the yard' },
  { name: 'engawa-east', stand: [4.35, -26.2, Math.PI - 0.3, -0.06, false], doors: {}, what: 'at the engawa\'s far end, back along it toward the old house, the court through the glass' }
] as const
