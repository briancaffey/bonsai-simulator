// How daylight reaches things: the one light model every lit material shares.
//
// Daylight is three lights: the sun's beam, the sky's dome, and the bounce
// from the ground. Out in the garden all three fall on everything. Under the
// eaves the dome is cut off above, and in a room only the slice of sky seen
// through the open screens reaches the mats, so the light falls off from the
// sill toward the back of the room and corners and the undersides of eaves go
// dark. That is worked out here from the house's plan (how far a point is
// under the roof, how high the opening above it is) and applied in three's
// own shader chunks to the hemisphere light, to the environment's light, and
// to the room's fill, which is light that comes in through the openings.
//
// Also here: fog that thins with height (the valley pales and cools, the
// ridges stand clear), the eye's exposure by place and hour, where the sun's
// shadow is fitted, the sky photographed for the environment outdoors, and
// which things in the gardens cast shadows.
//
// Nothing here imports Vue. The chunks are patched when this module loads,
// before anything is drawn; the patch is active only in a scene with fog (the
// house in its valley), so the tree thumbnails and the like are lit as before.

import {
  ShaderChunk, FogExp2, Vector3, Color, Scene, Mesh, MeshBasicMaterial, CircleGeometry, BufferGeometry, Float32BufferAttribute, DoubleSide,
  Box3, Sphere, Frustum, Matrix4, type InstancedMesh, type Camera, type Object3D, type Material, type PMREMGenerator, type WebGLRenderTarget, type Texture
} from 'three'
import { BEAM, CEIL } from './room'
import { lerp, clamp, smooth } from './rng'

// ---------------------------------------------------------------- the plan, as light sees it

/** The roofs' drip lines (houseShell.ts): the main roof, and the copper pent roof over the west veranda. */
const ROOF = { x0: -7.36, x1: 19.86, z0: -7.36, z1: 7.36, eave: 5.33 }
const PENT = { x0: -8.08, x1: 13.15, z1: 8.08, eave: 3.8 }
/**
 * The wing's roof (layout.ts WING_ROOF), its box run on under the main roof so
 * that the two read as one where they join; and the lower roofs round it, the
 * lean-tos and the copper pent over the glazed veranda, each as a box with
 * its eave's height and how it rises inward (layout.ts LEAN_TOS, EAST_PENT).
 */
const WING_R = { x0: 2.64, x1: 17.36, z0: -37.36, z1: 0, eave: 5.33 }
const LOW: ReadonlyArray<{ x0: number, x1: number, z0: number, z1: number, eave: number }> = [
  { x0: 15.06, x1: 18.7, z0: -35.6, z1: -5.06, eave: 4.3 },
  { x0: 18.7, x1: 21.2, z0: -35.6, z1: -21.66, eave: 3.55 },
  { x0: -1.2, x1: 4.94, z0: -35.6, z1: -26.9, eave: 3.55 },
  { x0: -8.08, x1: 5.08, z0: -8.08, z1: -4.92, eave: 3.8 },
  { x0: 1.92, x1: 5.08, z0: -27.5, z1: -4.92, eave: 3.8 }
]
/** The rooms inside their walls, and where their walls open: screens to the south and west, windows and a door elsewhere. */
const WALLS = { x0: -5, x1: 17.53, z0: -5, z1: 5 }
/**
 * The wing and its lean-tos within their walls (layout.ts FOOTPRINT): shut
 * behind storm shutters until their rooms are built, so dim. Each box is
 * inside only under its own roof: below the highest of its planes, each
 * [y at the origin, rise along x, rise along z], a hand under the roof's
 * seat and over the rooms' ceilings (wing.ts: the lean-tos' falling 0.3 a
 * unit from their heads, 5.4 on the wing's walls; the copper pent's 0.1614
 * from its eaves, 3.765 at z -8.08 and x 1.92, meeting in its valley). The
 * boxes' sides are the outer walls' faces, so a surface is tested a step
 * along its normal (`WING_STEP`): an outer face falls outside, a room's own
 * face of the same wall inside, and no point sits on the line between.
 */
type Plane = readonly [number, number, number]
const lean = (head: number, fall: 1 | -1): Plane => [5.2 + fall * 0.3 * head, -fall * 0.3, 0]
const PENT_A: Plane = [3.565 + 0.1614 * 8.08, 0, 0.1614]
const PENT_W: Plane = [3.565 - 0.1614 * 1.92, 0.1614, 0]
const WING_IN: ReadonlyArray<{ x0: number, x1: number, z0: number, z1: number, roof: readonly Plane[] }> = [
  { x0: 4.94, x1: 15.06, z0: -35.06, z1: -5.06, roof: [[5.5, 0, 0]] },
  { x0: 15.06, x1: 17.53, z0: -22.5, z1: -5.06, roof: [lean(15.06, 1)] }, { x0: 15.06, x1: 20, z0: -35.06, z1: -22.5, roof: [lean(15.06, 1)] },
  { x0: -0.06, x1: 4.94, z0: -35.06, z1: -27.5, roof: [lean(4.94, -1)] },
  { x0: 3.1, x1: 4.94, z0: -27.5, z1: -6.9, roof: [PENT_W] }, { x0: -5, x1: 4.94, z0: -6.9, z1: -5.06, roof: [PENT_A, PENT_W] }
]
const WING_STEP = 0.05
/**
 * And it is inside only as far in as the plaster of the rooms (wing.ts, 0.16
 * in from an outer wall's face): the reveal of an open window or door, in the
 * wall's thickness, takes the light of the eaves outside it, not the rooms'.
 */
const WING_SKIN = 0.14
/**
 * How much of the bonsai room's evening fill (room.ts, the warm directional
 * light) and of its photograph (the environment) is taken from the wing's
 * rooms once the lamps are lit: they are lit by their own lamps, and without
 * this the fill washed them all one even amber. A room's own fittings in its
 * outer wall's thickness (a window's sashes, seen from inside) count as the
 * room, not the reveal: their materials say so with the define `WING_ROOM`.
 */
const WING_DARK = 0.7
const WEST_SCREENS = 12.5
const GROUND = -1.35

const inWing = (x: number, z: number, y = 0) => WING_IN.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 && r.roof.some(([c, gx, gz]) => y < c + gx * x + gz * z))
/** Whether a point is inside the rooms' walls: the house's, and the wing's. */
export const indoors = (x: number, z: number) => (x > WALLS.x0 && x < WALLS.x1 && z > WALLS.z0 && z < WALLS.z1) || inWing(x, z)

/** Share of a level surface's sky light that comes through one side, open up to `tan` of elevation: half the azimuths, sin² of the angle. */
const band = (tan: number) => 0.5 * tan * tan / (1 + tan * tan)

/**
 * How open to the sky and to the ground a point is, as shares of what it would
 * have in the open: x for light from above, y from below. 1 in the open
 * garden, about a half under the eaves, a fifth in the middle of a room.
 */
export function skyOpen (x: number, y: number, z: number, out = { up: 1, down: 1 }) {
  if (inWing(x, z, y)) { out.up = 0.04; out.down = 0.04; return out }
  if (indoors(x, z) && y < CEIL) {
    // Inside: the sky seen through each opening, up to the lintel or the eave beyond it, whichever is lower.
    const through = (d: number, dEave: number) => Math.max(0, Math.min((BEAM - y) / Math.max(d, 1e-3), (PENT.eave - y) / Math.max(dEave, 1e-3)))
    let up = 0.025 + band(through(x - WALLS.x0, x - PENT.x0))
    up += band(through(WALLS.z1 - z, PENT.z1 - z)) * (x < WEST_SCREENS ? 1 : 0.25)
    up += band(Math.max(0, BEAM - y) / Math.max(WALLS.x1 - x, 1e-3)) * 0.2
    up += band(Math.max(0, BEAM - y) / Math.max(z - WALLS.z0, 1e-3)) * 0.15
    out.up = Math.min(up, 1)
    out.down = 0.5 * out.up + 0.02
    return out
  }
  const westEdge = x < PENT.x1 ? PENT.z1 : ROOF.z1
  let depth = Math.min(x - ROOF.x0, ROOF.x1 - x, z - ROOF.z0, westEdge - z)
  // Under the wing, or one of the low roofs round it: the deepest roof over the point is the one that counts.
  const dWing = Math.min(x - WING_R.x0, WING_R.x1 - x, z - WING_R.z0, WING_R.z1 - z)
  let low = 0
  for (const r of LOW) { const d = Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z); if (d > 0 && d > depth && d > dWing) { low = r.eave; depth = d } }
  if (dWing > depth) { depth = dWing; low = 0 }
  if (depth > 0 && low > 0) {
    if (y > low + 0.3 * depth) { out.up = 1; out.down = 1; return out }
    out.up = band(Math.max(0, low - y) / depth)
    out.down = Math.min(1, band(Math.max(0, y - GROUND) / depth) + 0.15)
    return out
  }
  if (depth > 0 && dWing === depth) {
    if (y > WING_R.eave + 0.5 * depth - 0.3) { out.up = 1; out.down = 1; return out }
    out.up = band(Math.max(0, WING_R.eave - y) / depth)
    out.down = Math.min(1, band(Math.max(0, y - GROUND) / depth) + 0.15)
    return out
  }
  if (depth <= 0) {
    // Out from under the roof: the house still hides the sky low on its side.
    out.up = 1 - band(Math.max(0, ROOF.eave + 0.8 - y) / Math.max(-depth, 1e-3))
    out.down = 1
    return out
  }
  // On top of a roof (the main roof rises 0.56 a unit in from its eave, the pent roof 0.16): open sky.
  const dMain = Math.min(x - ROOF.x0, ROOF.x1 - x, z - ROOF.z0, ROOF.z1 - z)
  const roofY = dMain > 0 ? ROOF.eave + 0.56 * dMain : PENT.eave + 0.16 * (PENT.z1 - z)
  if (y > roofY - 0.3) { out.up = 1; out.down = 1; return out }
  // Under the eaves: the sky below the drip line above, the ground below.
  const eave = (x < WALLS.x0 + 0.1 || z > WALLS.z1 - 0.1) ? PENT.eave : ROOF.eave
  out.up = band(Math.max(0, eave - y) / depth)
  out.down = Math.min(1, band(Math.max(0, y - GROUND) / depth) + 0.15)
  return out
}

const f = (v: number) => v.toFixed(3)

/** The same in GLSL, for the shader chunks. */
const SKY_GLSL = /* glsl */`
float skyBand (float t) { return 0.5 * t * t / (1.0 + t * t); }
bool wingIn (vec3 q) {
  return ${WING_IN.map(r => `(q.x > ${f(r.x0)} && q.x < ${f(r.x1)} && q.z > ${f(r.z0)} && q.z < ${f(r.z1)} && (${r.roof.map(([c, gx, gz]) => `q.y < ${f(c)} + ${f(gx)} * q.x + ${f(gz)} * q.z`).join(' || ')}))`).join(' ||\n    ')};
}
bool wingRoom (vec3 p, vec3 n) {
#ifdef WING_ROOM
  return true;
#endif
  vec3 q = p + n * ${f(WING_STEP)};
  return wingIn(q) && wingIn(q + vec3(${f(WING_SKIN)}, 0.0, 0.0)) && wingIn(q - vec3(${f(WING_SKIN)}, 0.0, 0.0)) && wingIn(q + vec3(0.0, 0.0, ${f(WING_SKIN)})) && wingIn(q - vec3(0.0, 0.0, ${f(WING_SKIN)}));
}
vec2 skyOpen (vec3 p, vec3 n) {
  if (wingRoom(p, n)) { return vec2(0.04); }
  if (p.x > ${f(WALLS.x0)} && p.x < ${f(WALLS.x1)} && p.z > ${f(WALLS.z0)} && p.z < ${f(WALLS.z1)} && p.y < ${f(CEIL)}) {
    float lint = ${f(BEAM)} - p.y; float pent = ${f(PENT.eave)} - p.y;
    float up = 0.025 + skyBand(max(0.0, min(lint / max(p.x - ${f(WALLS.x0)}, 1e-3), pent / max(p.x - ${f(PENT.x0)}, 1e-3))));
    up += skyBand(max(0.0, min(lint / max(${f(WALLS.z1)} - p.z, 1e-3), pent / max(${f(PENT.z1)} - p.z, 1e-3)))) * (p.x < ${f(WEST_SCREENS)} ? 1.0 : 0.25);
    up += skyBand(max(0.0, lint) / max(${f(WALLS.x1)} - p.x, 1e-3)) * 0.2;
    up += skyBand(max(0.0, lint) / max(p.z - ${f(WALLS.z0)}, 1e-3)) * 0.15;
    up = min(up, 1.0);
    return vec2(up, 0.5 * up + 0.02);
  }
  float westEdge = p.x < ${f(PENT.x1)} ? ${f(PENT.z1)} : ${f(ROOF.z1)};
  float depth = min(min(p.x - ${f(ROOF.x0)}, ${f(ROOF.x1)} - p.x), min(p.z - ${f(ROOF.z0)}, westEdge - p.z));
  float dWing = min(min(p.x - ${f(WING_R.x0)}, ${f(WING_R.x1)} - p.x), min(p.z - ${f(WING_R.z0)}, ${f(WING_R.z1)} - p.z));
  float low = 0.0;
${LOW.map(r => `  { float d = min(min(p.x - ${f(r.x0)}, ${f(r.x1)} - p.x), min(p.z - ${f(r.z0)}, ${f(r.z1)} - p.z)); if (d > 0.0 && d > depth && d > dWing) { low = ${f(r.eave)}; depth = d; } }`).join('\n')}
  if (dWing > depth) { depth = dWing; low = 0.0; }
  if (depth > 0.0 && low > 0.0) {
    if (p.y > low + 0.3 * depth) { return vec2(1.0); }
    return vec2(skyBand(max(0.0, low - p.y) / depth), min(1.0, skyBand(max(0.0, p.y - ${f(GROUND)}) / depth) + 0.15));
  }
  if (depth > 0.0 && dWing == depth) {
    if (p.y > ${f(WING_R.eave - 0.3)} + 0.5 * depth) { return vec2(1.0); }
    return vec2(skyBand(max(0.0, ${f(WING_R.eave)} - p.y) / depth), min(1.0, skyBand(max(0.0, p.y - ${f(GROUND)}) / depth) + 0.15));
  }
  if (depth <= 0.0) { return vec2(1.0 - skyBand(max(0.0, ${f(ROOF.eave + 0.8)} - p.y) / max(-depth, 1e-3)), 1.0); }
  float dMain = min(min(p.x - ${f(ROOF.x0)}, ${f(ROOF.x1)} - p.x), min(p.z - ${f(ROOF.z0)}, ${f(ROOF.z1)} - p.z));
  float roofY = dMain > 0.0 ? ${f(ROOF.eave)} + 0.56 * dMain : ${f(PENT.eave)} + 0.16 * (${f(PENT.z1)} - p.z);
  if (p.y > roofY - 0.3) { return vec2(1.0); }
  float eave = (p.x < ${f(WALLS.x0 + 0.1)} || p.z > ${f(WALLS.z1 - 0.1)}) ? ${f(PENT.eave)} : ${f(ROOF.eave)};
  return vec2(skyBand(max(0.0, eave - p.y) / depth), min(1.0, skyBand(max(0.0, p.y - ${f(GROUND)}) / depth) + 0.15));
}
`

// ---------------------------------------------------------------- the fog

/** Fog lies thickest at the valley floor and thins upward, halving about every 70 units (28 m). */
const FOG_BASE = -12
const FOG_FALL = 0.01

/**
 * The valley's air. Exponential fog whose density thins with height, so the
 * light is integrated along each ray: near the ground the distance goes pale
 * and cool, high ridges against the sky stay clearer. `density` is the old
 * knob (land.ts sets it by the weather); `far` says whether the environment
 * now lighting the scene is the open sky's (1) or the room's (0).
 *
 * Both reach the shaders as the fog's near and far, which three refreshes on
 * every material every frame: so this object claims to be a linear fog too.
 */
export class SkyFog extends FogExp2 {
  readonly isFog = true
  private env = 0
  get near () { return this.density * 0.45 }
  /** Carries a second number to the shaders, as 2 × (the kitchen's lamp in 255ths) on top of the environment's 0 or 1. */
  get far () { return this.env + 2 * Math.round(clamp(kitchenLamp.on, 0, 1) * 255) }
  set far (v: number) { this.env = v }
}

/**
 * How far the kitchen's lamp is lit: 0 by day, 1 after dark. The kitchen
 * (daidokoro.ts) switches it on as the light goes; it reaches the shaders
 * with the fog's far (above).
 */
export const kitchenLamp = { on: 0 }

// ---------------------------------------------------------------- the kitchen's lamp

/**
 * The kitchen after dark is lit by one lamp (daidokoro.ts, LAMP): a ring
 * fluorescent tube under a shallow white shade, hung over the way between the
 * stove and the sink. It is drawn here, in the shaders, rather than as one of
 * three's lights: it lights only inside the kitchen's walls (a light of three's
 * would shine through them into the living room and out onto the north
 * garden), and the big things in the room shadow it, as boxes tested along
 * the way to four points round the ring. Above the shade only its bounce
 * reaches. Inside the kitchen, while it is lit, the evening fill and the
 * photograph of the lamplit bonsai room give way to it.
 *
 * If the kitchen's plan or its furniture move, change them here.
 */
const KITCHEN = { x0: 12.44, x1: 17.62, z0: -0.02, z1: 5.06, top: CEIL + 1.0 }
export const KITCHEN_LAMP = { x: 15.95, y: 3.15, z: 2.4, r: 0.28, color: [1.0, 0.97, 0.9] as const, power: 12 }
/** What stands between the lamp and the room: [x0, y0, z0, x1, y1, z1]. */
const KITCHEN_BLOCKS: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  // The sink's top, round its bowl (daidokoro.ts: the bowl from x 16.39 to 17.35, z 3.2 to 4.01).
  [16.25, 0.58, 2.5, 17.53, 0.67, 3.2], [16.25, 0.58, 4.01, 17.53, 0.67, 4.1], [16.25, 0.58, 3.2, 16.39, 0.67, 4.01], [17.35, 0.58, 3.2, 17.53, 0.67, 4.01],
  [16.1, -1.3, 0.1, 17.5, 0.0, 2.42], // the stove
  [12.62, -0.82, 4.42, 14.42, 1.1, 4.97], // the cupboard
  [12.62, 1.9, 4.6, 14.42, 1.96, 4.97], // the shelves
  [12.62, 2.6, 4.6, 14.42, 2.66, 4.97],
  [12.6, -0.82, 3.18, 13.78, 1.95, 4.36], // the refrigerator
  [16.65, -1.3, 4.08, 17.4, 0.05, 4.92] // the water jar
]
const v3 = (x: number, y: number, z: number) => `vec3( ${f(x)}, ${f(y)}, ${f(z)} )`
const KITCHEN_GLSL = /* glsl */`
float kitchenLampOn () { return floor( fogFar * 0.5 + 0.25 ) / 255.0; }
float envFar () { return fogFar - 2.0 * floor( fogFar * 0.5 + 0.25 ); }
float kitchenIn (vec3 p, vec3 n) {
  float box = step( ${f(KITCHEN.x0)}, p.x ) * step( p.x, ${f(KITCHEN.x1)} ) * step( ${f(KITCHEN.z0)}, p.z ) * step( p.z, ${f(KITCHEN.z1)} ) * step( p.y, ${f(KITCHEN.top)} );
  // The walls' other faces, turned away from the kitchen, belong to the rooms and the garden beyond.
  float away = step( p.x, ${f(KITCHEN.x0 + 0.16)} ) * step( 0.5, - n.x ) + step( ${f(KITCHEN.x1 - 0.16)}, p.x ) * step( 0.5, n.x )
    + step( p.z, ${f(KITCHEN.z0 + 0.16)} ) * step( 0.5, - n.z ) + step( ${f(KITCHEN.z1 - 0.12)}, p.z ) * step( 0.5, n.z );
  return box * ( 1.0 - min( away, 1.0 ) );
}
float kitchenBlocked (vec3 o, vec3 d, vec3 lo, vec3 hi) {
  vec3 inv = 1.0 / d;
  vec3 t0 = ( lo - o ) * inv; vec3 t1 = ( hi - o ) * inv;
  vec3 tn = min( t0, t1 ); vec3 tf = max( t0, t1 );
  float a = max( max( tn.x, tn.y ), tn.z ); float b = min( min( tf.x, tf.y ), tf.z );
  return ( b > max( a, 0.0 ) && a < 1.0 ) ? 1.0 : 0.0;
}
float kitchenSees (vec3 o, vec3 lamp) {
  vec3 d = lamp - o;
  d = vec3( abs( d.x ) < 1e-4 ? 1e-4 : d.x, abs( d.y ) < 1e-4 ? 1e-4 : d.y, abs( d.z ) < 1e-4 ? 1e-4 : d.z );
  float shut = 0.0;
${KITCHEN_BLOCKS.map(([a, b, c, x, y, z]) => `  shut = max( shut, kitchenBlocked( o, d, ${v3(a, b, c)}, ${v3(x, y, z)} ) );`).join('\n')}
  return 1.0 - shut;
}
`

// ---------------------------------------------------------------- the chunks

let installed = false
/** Patch three's shader chunks with the light model. Idempotent. */
function install () {
  if (installed) { return }
  installed = true
  const C = ShaderChunk as unknown as Record<string, string>
  C.lights_pars_begin = `#ifdef USE_FOG\n${SKY_GLSL}\n${KITCHEN_GLSL}\n#endif\n` + C.lights_pars_begin
  const begin = C.lights_fragment_begin as string
  const hemiCall = 'irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );'
  const dirInfo = 'getDirectionalLightInfo( directionalLight, directLight );'
  if (!begin.includes(hemiCall) || !begin.includes(dirInfo)) { throw new Error('light.ts: three\'s lights chunk has changed') }
  C.lights_fragment_begin = begin
    .replace('IncidentLight directLight;', [
      'IncidentLight directLight;',
      '#ifdef USE_FOG',
      '  vec2 skyVis = skyOpen( cameraPosition + ( vec4( geometryPosition, 0.0 ) * viewMatrix ).xyz, ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz );',
      '  float skyAmb = mix( skyVis.y, skyVis.x, ( vec4( geometryNormal, 0.0 ) * viewMatrix ).y * 0.5 + 0.5 );',
      '  vec3 kitchenAt = cameraPosition + ( vec4( geometryPosition, 0.0 ) * viewMatrix ).xyz;',
      '  float kitchenNight = kitchenLampOn() * kitchenIn( kitchenAt, ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz );',
      // The wing's rooms after dark: the bonsai room's lamp (the fill) and its photograph do not reach them; their own lamps do (wing.ts rooms).
      '  float wingNight = kitchenLampOn() > 0.0 && wingRoom( kitchenAt, ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz ) ? ' + f(WING_DARK) + ' * kitchenLampOn() : 0.0;',
      '#endif'
    ].join('\n'))
    // The room's fill is light come in through the openings: it lights what is under the roof, not the open garden.
    .replace(dirInfo, [
      dirInfo,
      '#if defined( USE_FOG ) && !( defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS ) )',
      '  directLight.color *= ( 1.0 - skyVis.x ) * ( 1.0 - 0.93 * kitchenNight ) * ( 1.0 - wingNight );',
      '#endif'
    ].join('\n'))
    .replace(hemiCall, [
      '#ifdef USE_FOG',
      '  skyHemi = hemisphereLights[ i ]; skyHemi.skyColor *= skyVis.x; skyHemi.groundColor *= skyVis.y;',
      '  irradiance += getHemisphereLightIrradiance( skyHemi, geometryNormal );',
      '#else',
      '  ' + hemiCall,
      '#endif'
    ].join('\n'))
    .replace('#if ( NUM_HEMI_LIGHTS > 0 )', '#if ( NUM_HEMI_LIGHTS > 0 )\n\tHemisphereLight skyHemi;')
  // The kitchen's lamp: its light straight from the tubes, shadowed by what stands in the way, and its bounce off the room.
  C.lights_fragment_begin += '\n' + [
    '#if defined( USE_FOG ) && defined( RE_Direct )',
    'if ( kitchenNight > 0.0 ) {',
    '  vec3 kLamp = ' + v3(KITCHEN_LAMP.x, KITCHEN_LAMP.y, KITCHEN_LAMP.z) + ';',
    '  vec3 kN = ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz;',
    '  vec3 kFrom = kitchenAt + kN * 0.03;',
    '  float kR = ' + f(KITCHEN_LAMP.r) + ';',
    '  float kSee = 0.25 * ( kitchenSees( kFrom, kLamp + vec3( kR, 0.0, 0.0 ) ) + kitchenSees( kFrom, kLamp - vec3( kR, 0.0, 0.0 ) ) + kitchenSees( kFrom, kLamp + vec3( 0.0, 0.0, kR ) ) + kitchenSees( kFrom, kLamp - vec3( 0.0, 0.0, kR ) ) );',
    '  vec3 kTo = kLamp - kitchenAt;',
    '  float kD2 = dot( kTo, kTo );',
    '  vec3 kDir = kTo * inversesqrt( kD2 );',
    // The shade: nothing straight up past its rim; a little spills round its edge.
    '  float kShade = mix( 0.03, 1.0, smoothstep( -0.04, 0.16, kDir.y ) );',
    '  vec3 kCol = vec3( ' + KITCHEN_LAMP.color.map(f).join(', ') + ' ) * ' + f(KITCHEN_LAMP.power) + ' * kitchenNight;',
    '  directLight.direction = normalize( ( viewMatrix * vec4( kDir, 0.0 ) ).xyz );',
    // (The fitting itself, within a hand of the tubes, takes its light from its own glow.)
    '  directLight.color = kCol * kSee * kShade * smoothstep( 0.04, 0.4, kD2 ) / max( kD2, 0.25 );',
    '  directLight.visible = true;',
    '  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );',
    '  #if defined( RE_IndirectDiffuse )',
    // The bounce: off the earth floor, the plaster and the smoked roof, warmer and much weaker, falling off slowly; least under things.
    '  irradiance += kCol * vec3( 0.95, 0.86, 0.72 ) * 0.05 * mix( 0.4, 1.0, kSee ) / ( 1.0 + kD2 * 0.22 );',
    '  #endif',
    '}',
    '#endif'
  ].join('\n')
  // The sky's environment, when it is the one lighting the scene, reaches under the roof only as far as the sky does.
  C.lights_fragment_end = [
    '#if defined( USE_FOG )',
    '  float envFlag = envFar();',
    '  float envVis = mix( 1.0, skyAmb, envFlag );',
    // In the kitchen after dark the photograph of the lamplit bonsai room is not what is round it. (Its glossy things
    // reflect a picture of the kitchen's own: daidokoro.ts.)
    '  float envKitchen = 1.0 - 0.85 * kitchenNight;',
    '  #if defined( RE_IndirectDiffuse )',
    '    iblIrradiance *= envVis * envKitchen * ( 1.0 - wingNight );',
    // The photographed sky is bluer than the light it gives: the bounce from the ground and the garden warms what is in shade.
    '    iblIrradiance = mix( iblIrradiance, vec3( dot( iblIrradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) ), 0.5 * envFlag );',
    '  #endif',
    '  #if defined( RE_IndirectSpecular )',
    '    radiance *= envVis * ( 1.0 - wingNight ); clearcoatRadiance *= envVis * ( 1.0 - wingNight );',
    '  #endif',
    '#endif',
    C.lights_fragment_end
  ].join('\n')
  // Fog by height: each point's world position, and the fog integrated along the ray to it.
  C.fog_pars_vertex = '#ifdef USE_FOG\n\tvarying float vFogDepth;\n\tvarying vec3 vFogWorld;\n#endif\n'
  C.fog_vertex = '#ifdef USE_FOG\n\tvFogDepth = - mvPosition.z;\n\tvFogWorld = cameraPosition + ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;\n#endif\n'
  C.fog_pars_fragment = [
    '#ifdef USE_FOG',
    '\tuniform vec3 fogColor;',
    '\tvarying float vFogDepth;',
    '\tvarying vec3 vFogWorld;',
    '\tuniform float fogNear;',
    '\tuniform float fogFar;',
    '\t#ifdef FOG_EXP2',
    '\t\tuniform float fogDensity;',
    '\t#endif',
    '#endif'
  ].join('\n')
  C.fog_fragment = [
    '#ifdef USE_FOG',
    '\t#ifdef FOG_EXP2',
    '\t\tvec3 fogRay = vFogWorld - cameraPosition;',
    '\t\tfloat fogK = ' + f(FOG_FALL) + ' * fogRay.y;',
    '\t\tfloat fogLine = abs( fogK ) > 1e-4 ? ( 1.0 - exp( - fogK ) ) / fogK : 1.0;',
    '\t\tfloat fogOD = fogNear * length( fogRay ) * min( exp( - ' + f(FOG_FALL) + ' * ( cameraPosition.y - ' + f(FOG_BASE) + ' ) ) * fogLine, 3.0 );',
    '\t\tfloat fogFactor = 1.0 - exp( - fogOD );',
    // Air scatters colour out as well as light in: the distance greys before it whitens.
    '\t\tgl_FragColor.rgb = mix( gl_FragColor.rgb, vec3( dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) ), fogFactor * 0.4 );',
    '\t#else',
    '\t\tfloat fogFactor = smoothstep( fogNear, fogFar, vFogDepth );',
    '\t#endif',
    '\tgl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );',
    '#endif'
  ].join('\n')
}
install()

// ---------------------------------------------------------------- the eye

/**
 * The exposure the eye settles at: up indoors, where the light is a fraction
 * of the garden's, and up as the day fails, but never so far that dusk looks
 * like noon or night like day. `open` is the sky openness where the eye is.
 */
export function exposureFor (open: number, light: number) {
  // Indoors by day the eye opens up for the sky's share that reaches it; after dark the lamps, not the sky, light the room.
  const place = Math.pow(1 / Math.max(open, 0.2), 0.55 * smooth(0.05, 0.45, light))
  // After dark it opens further, most out under the open sky where nothing is lit; in a lamplit room less.
  const hour = Math.min(lerp(1.7, 3.2, smooth(0.3, 0.8, open)), Math.pow(0.85 / Math.max(light + 0.06, 0.1), 0.5))
  return clamp(place * Math.max(1, hour), 0.8, 5)
}

/** How open to the sky what the eye sees is: where it stands, and along its view a few steps out. */
export function viewOpen (eye: Vector3, dir: Vector3) {
  const o = { up: 1, down: 1 }
  let sum = skyOpen(eye.x, eye.y, eye.z, o).up * 0.35
  for (const k of [2, 5, 10]) {
    sum += skyOpen(eye.x + dir.x * k, Math.max(GROUND + 0.5, eye.y + dir.y * k), eye.z + dir.z * k, o).up * 0.65 / 3
  }
  return sum
}

/** The eye adapting: eased in steps of light (log), a little faster to bright than to dark, never overshooting. */
export class Eye {
  value = 1
  update (goal: number, dt: number) {
    const tau = goal < this.value ? 0.7 : 1.3
    this.value = Math.exp(lerp(Math.log(this.value), Math.log(goal), 1 - Math.exp(-dt / tau)))
    return this.value
  }
}

// ---------------------------------------------------------------- the sun's shadow

/**
 * Where the sun's shadow map is centred and how far it reaches, for the way
 * the scene is being seen: around a point ahead of the eye, the size of what
 * is in view from there; from above, the house and its gardens.
 */
export function shadowFocus (eye: Vector3, dir: Vector3, mode: 'walk' | 'aerial' | 'film', inside: boolean, out: Vector3): number {
  if (mode === 'aerial') { out.set(5, 0, -12); return 50 }
  const ahead = inside ? 5 : 8
  const flat = Math.hypot(dir.x, dir.z) || 1
  out.set(eye.x + dir.x / flat * ahead, Math.min(eye.y, 2), eye.z + dir.z / flat * ahead)
  // A film camera high over the house sees more of it.
  const high = mode === 'film' ? clamp((eye.y - 4) / 30, 0, 1) : 0
  return lerp(inside ? 11 : 17, 40, high)
}

// ---------------------------------------------------------------- photographs for the environment

/** Glass that refracts, as a photograph sees it: the same, see-through without the refraction (`photograph`). */
const seeThrough = new WeakMap<Material, Material>()

/**
 * Photograph a scene for the light and reflections it gives (three's PMREM,
 * `fromScene`), and let go of what a photograph leaves on the card. Glass
 * that refracts (the wind bell, the glazed panes) is drawn for the
 * photograph as plain see-through glass: three draws refracting glass
 * through a multisampled target of its own for every camera that sees it,
 * and a photograph's six cameras are new each time, so every photograph of
 * the room kept about 4 MB more on the card for good. And the generator's
 * working cube (4 MB) is freed after: a photograph is taken now and then,
 * not every frame.
 */
export function photograph (pmrem: PMREMGenerator, scene: Scene, sigma: number, near: number, far: number, o: { size?: number, position?: Vector3 }): WebGLRenderTarget {
  const swapped: Array<[Mesh, Material | Material[]]> = []
  const plain = (m: Material) => {
    const t = (m as Material & { transmission?: number }).transmission ?? 0
    if (t <= 0) { return m }
    let p = seeThrough.get(m)
    if (!p) {
      p = m.clone()
      const q = p as Material & { transmission: number, opacity: number, transparent: boolean, depthWrite: boolean }
      q.transmission = 0; q.transparent = true; q.depthWrite = false
      // What refracting glass lets through, as a share: the more it transmits, the less of it is seen.
      q.opacity = Math.min(q.opacity, 1 - 0.9 * t)
      seeThrough.set(m, p)
    }
    return p
  }
  scene.traverseVisible((x) => {
    const mesh = x as Mesh
    const m = mesh.material as Material | Material[] | undefined
    if (!m) { return }
    const all = Array.isArray(m) ? m : [m]
    if (!all.some(y => ((y as Material & { transmission?: number }).transmission ?? 0) > 0)) { return }
    swapped.push([mesh, m])
    mesh.material = Array.isArray(m) ? m.map(plain) : plain(m)
  })
  const rt = pmrem.fromScene(scene, sigma, near, far, o)
  for (const [mesh, m] of swapped) { mesh.material = m }
  const g = pmrem as unknown as { _sourceTarget: WebGLRenderTarget | null }
  g._sourceTarget?.dispose(); g._sourceTarget = null
  return rt
}

// ---------------------------------------------------------------- the sky as an environment

/** What lies on the ground in each outdoor place, for the light it throws back up. */
const GROUNDS: Record<string, string> = { south: '#a9a49a', west: '#5f6a3c', north: '#8a8270', aerial: '#5e6a44' }

/**
 * The open sky and the ground, photographed for the environment outdoors:
 * the land's own sky dome over a disc the colour of the ground, lit by the
 * same sun and sky. Kept for each kind of ground until the sky changes.
 */
export class SkyEnv {
  private scene = new Scene()
  private ground: Mesh
  private groundMat = new MeshBasicMaterial({ color: '#606040' })
  private cache = new Map<string, WebGLRenderTarget>()
  private col = new Color()

  constructor (private pmrem: PMREMGenerator) {
    this.ground = new Mesh(new CircleGeometry(400, 24), this.groundMat)
    this.ground.rotation.x = -Math.PI / 2
    this.ground.position.y = GROUND
    this.scene.add(this.ground)
  }

  /** Borrow the land's sky dome (its geometry and material, not a copy). */
  setSky (sky: Object3D) {
    const m = sky as Mesh
    const dome = new Mesh(m.geometry, m.material as Material)
    dome.position.copy(m.position)
    dome.frustumCulled = false
    dome.renderOrder = -10
    this.scene.add(dome)
  }

  /** The photographs held, for the measure (perf.ts). */
  targets () { return [...this.cache.values()] }

  /** The sky changed: every photograph is old. */
  stale () { for (const rt of this.cache.values()) { rt.dispose() } this.cache.clear() }

  /**
   * The environment for a place: from the cache, or photographed now. `sun`
   * and `sky` are the light falling on the ground (linear colours with
   * their intensity), from the room's sun and hemisphere.
   */
  get (place: string, sunLight: Color, sunUp: number, skyLight: Color): Texture {
    const hit = this.cache.get(place)
    if (hit) { return hit.texture }
    const albedo = this.col.set(GROUNDS[place] ?? GROUNDS.aerial as string)
    // Lambert: albedo × (sun × cos + sky), over π, as the ground is seen.
    this.groundMat.color.copy(sunLight).multiplyScalar(Math.max(0, sunUp)).add(skyLight).multiply(albedo).multiplyScalar(1 / Math.PI)
    const rt = photograph(this.pmrem, this.scene, 0.02, 0.5, 3000, { size: 64, position: new Vector3(0, 1.5, 0) })
    this.cache.set(place, rt)
    return rt.texture
  }

  dispose () {
    this.stale()
    this.ground.geometry.dispose(); this.groundMat.dispose()
  }
}

// ---------------------------------------------------------------- what casts

/**
 * Let the solid things of a garden cast shadows and everything in it receive
 * them: stones, lanterns, walls, shrubs, posts. What stands lower than
 * `least` (world units) does not cast (ground, gravel, water, small stones);
 * nor does what is not lit (water, glows, sky), what is transparent, or what
 * is marked `userData.far`, or what mostly faces up (see `lying`); and what
 * is marked `userData.ownShadow` is left alone, with all below it.
 */
/** Whether a geometry mostly faces up (moss, gravel, mats, ground): it shows shadows, it does not make them. */
function lying (g: BufferGeometry) {
  const n = g.getAttribute('normal')
  if (!n) { return false }
  const step = Math.max(1, Math.floor(n.count / 400))
  let up = 0; let k = 0
  for (let i = 0; i < n.count; i += step) { up += Math.abs(n.getY(i)); k++ }
  return up / k > 0.85
}

export function castIn (root: Object3D, least = 0.06) {
  const scale = new Vector3()
  const walk = (o: Object3D) => {
    // What settles its own shadow (the garden trees' stand-ins, the roof's) is left as it is.
    if (o.userData.ownShadow) { return }
    for (const c of o.children) { walk(c) }
    const m = o as Mesh
    if (!m.isMesh) { return }
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as Material & { isMeshStandardMaterial?: boolean, isMeshLambertMaterial?: boolean, transparent: boolean }
    const lit = !!(mat.isMeshStandardMaterial || mat.isMeshLambertMaterial)
    m.receiveShadow = lit
    if (!lit || mat.transparent || o.userData.far) { m.castShadow = false; return }
    const g = m.geometry
    if (!g.boundingBox) { g.computeBoundingBox() }
    const b = g.boundingBox
    m.getWorldScale(scale)
    const tall = b ? (b.max.y - b.min.y) * Math.abs(scale.y) : 1
    m.castShadow = tall > least && !lying(g)
  }
  walk(root)
}

/**
 * Which casters the one shadow map draws, by where the eye is. At the table
 * and in films, all of them. Walking, indoors or out, a thing casts only if
 * where its shadow falls (on the floor or the ground along the sun from it)
 * is inside the map's reach, and it or that place is in view: the rest could
 * only shade what is not seen. Outside,
 * also nothing small inside the rooms: the roof already shades it. From the
 * air, nothing inside and nothing in the gardens lower than a person: at that
 * distance a texel is a hand's width, and only trees, walls and the house
 * read. What is switched off is remembered and switched back on; meshes made
 * since keep whatever their makers gave them.
 */
export type CastMode = 'all' | 'in' | 'out' | 'aerial'
export class Casters {
  private off: Mesh[] = []
  private tested: Array<{ m: Mesh, s: Sphere }> = []
  private mode: CastMode = 'all'
  private box = new Box3()
  private c = new Vector3()
  private frustum = new Frustum()
  private pv = new Matrix4()
  private fall = new Sphere()

  set (scene: Object3D, mode: CastMode, again: boolean, eye: Camera, sunDir: Vector3, cover: Sphere) {
    if (mode !== this.mode || again) { this.sort(scene, mode) }
    if (mode !== 'in' && mode !== 'out') { return }
    this.frustum.setFromProjectionMatrix(this.pv.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse))
    const down = Math.max(0.15, -sunDir.y)
    for (const { m, s } of this.tested) {
      const t = Math.min(30, Math.max(0, s.center.y + 1) / down)
      this.fall.center.copy(s.center).addScaledVector(sunDir, t)
      this.fall.radius = s.radius + 0.5
      // Its shadow must fall where the map reaches, and be seen.
      m.castShadow = cover.intersectsSphere(this.fall) && (this.frustum.intersectsSphere(s) || this.frustum.intersectsSphere(this.fall))
    }
  }

  private sort (scene: Object3D, mode: CastMode) {
    this.mode = mode
    for (const m of this.off) { m.castShadow = true }
    for (const o of this.tested) { o.m.castShadow = true }
    this.off.length = 0; this.tested.length = 0
    if (mode === 'all') { return }
    scene.traverse((o) => {
      const m = o as Mesh
      if (!m.isMesh || !m.castShadow) { return }
      const im = m as InstancedMesh
      if (im.isInstancedMesh) {
        if (!im.boundingBox) { im.computeBoundingBox() }
        this.box.copy(im.boundingBox as Box3)
      } else {
        const g = m.geometry
        if (!g.boundingBox) { g.computeBoundingBox() }
        if (!g.boundingBox) { return }
        this.box.copy(g.boundingBox)
      }
      this.box.applyMatrix4(m.matrixWorld)
      if (mode !== 'aerial') { this.tested.push({ m, s: this.box.getBoundingSphere(new Sphere()) }) }
      // Whole buildings, walls and roofs are left to the frustum test alone.
      const size = this.box.getSize(this.c)
      if (Math.max(size.x, size.y, size.z) > 6) { return }
      this.box.getCenter(this.c)
      const inside = indoors(this.c.x, this.c.z) && this.c.y < CEIL
      if ((mode !== 'in' && inside) || (mode === 'aerial' && size.y < 4)) { m.castShadow = false; this.off.push(m); if (mode !== 'aerial') { this.tested.pop() } }
    })
  }
}

/**
 * The main roof's shadow without its tiles: the hip-and-gable's outline
 * (houseShell.ts: eaves 2.3 out from the walls, hipped four units in from
 * each end, gabled above with the verges 0.5 out past the gables) as a few
 * triangles drawn only into the sun's shadow map, standing in for the tiles,
 * which cast nothing. It lies a little under the tiles' seat (the slope sags
 * up to 8 cm in its middle) so the tiles never shade themselves. If the
 * roof's shape changes in houseShell.ts, change it here.
 */
export function roofShade (): Mesh {
  const { x0, x1, z1: w } = ROOF
  const eave = ROOF.eave - 0.14
  const d = 4; const s = 0.56; const o = 0.5
  const yg = eave + s * d; const yr = eave + s * w
  const a = x0 + d; const b = x1 - d
  // The upper slopes run out over the gables to the verges.
  const av = a - o; const bv = b + o
  const quads: number[][][] = [
    // The long slopes, eave to the gables' feet, then to the ridge.
    [[x0, eave, w], [x1, eave, w], [b, yg, w - d], [a, yg, w - d]], [[av, yg, w - d], [bv, yg, w - d], [bv, yr, 0], [av, yr, 0]],
    [[x1, eave, -w], [x0, eave, -w], [a, yg, d - w], [b, yg, d - w]], [[bv, yg, d - w], [av, yg, d - w], [av, yr, 0], [bv, yr, 0]],
    // The hipped feet at the ends.
    [[x0, eave, -w], [x0, eave, w], [a, yg, w - d], [a, yg, d - w]], [[x1, eave, w], [x1, eave, -w], [b, yg, d - w], [b, yg, w - d]],
    // The gables (a quad folded to a triangle).
    [[a, yg, d - w], [a, yg, w - d], [a, yr, 0], [a, yr, 0]], [[b, yg, w - d], [b, yg, d - w], [b, yr, 0], [b, yr, 0]]
  ]
  // The wing (layout.ts WING_ROOF): its two long slopes from the hipped east end to where its ridge dies into the main roof, and the hip.
  {
    const { x0: p0, x1: p1, z0: pe } = WING_R
    const rx = (p0 + p1) / 2; const ry = eave + 0.5 * (rx - p0); const hz = pe + (rx - p0)
    quads.push([[p0, eave, pe], [p0, eave, -w], [rx, ry, -0.74], [rx, ry, hz]], [[p1, eave, -w], [p1, eave, pe], [rx, ry, hz], [rx, ry, -0.74]], [[p0, eave, pe], [p1, eave, pe], [rx, ry, hz], [rx, ry, hz]])
  }
  // The lean-tos, falling 0.3 a unit away from the wing's walls (layout.ts LEAN_TOS).
  const lean = (h: number, x: number, fall: number) => 5.4 - 0.22 - 0.3 * fall * (x - h)
  for (const [x0, x1, z0, z1, h, fall] of [[15.06, 18.7, -35.6, -5.06, 15.06, 1], [18.7, 21.2, -35.6, -21.66, 15.06, 1], [-1.2, 4.94, -35.6, -26.9, 4.94, -1]] as const) {
    quads.push([[x0, lean(h, x0, fall), z0], [x1, lean(h, x1, fall), z0], [x1, lean(h, x1, fall), z1], [x0, lean(h, x0, fall), z1]])
  }
  const pos: number[] = []
  for (const [p, q, r, t] of quads as number[][][]) { pos.push(...(p as number[]), ...(q as number[]), ...(r as number[]), ...(p as number[]), ...(r as number[]), ...(t as number[])) }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  const m = new Mesh(geo, new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide }))
  m.layers.set(SHADOW_ONLY)
  m.castShadow = true
  m.name = 'roofShade'
  m.userData.ownShadow = true
  return m
}

/** The layer the sun's shadow camera sees and the eye does not (room.ts). */
const SHADOW_ONLY = 1

const unseen = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide })

/**
 * A coarse copy of a heavy, still caster for the shadow map alone: its
 * vertices gathered into cells `cell` units wide (each cell's mean), the
 * triangles that collapse dropped. The outline moves by less than a cell,
 * which at the map's density is a soft edge's width; the tiles of a wall cap
 * or the facets of a stone vanish, and with them most of the triangles. The
 * copy is the mesh's child, so it follows it and hides with it; the mesh
 * itself then casts nothing. An instanced mesh's copies are baked into the
 * one stand-in. Returns the copy, or null if it saves too little.
 */
export function standIn (mesh: Mesh, cell = 0.1): Mesh | null {
  const g = mesh.geometry
  const pos = g.getAttribute('position')
  if (!pos) { return null }
  const idx = g.index
  // An instanced mesh is baked: every copy's vertices, in the mesh's own space.
  const im = mesh as InstancedMesh
  const copies = im.isInstancedMesh ? im.count : 1
  const per = pos.count; const perTri = (idx ? idx.count : pos.count) / 3
  const nTri = perTri * copies
  const s = new Vector3(); mesh.getWorldScale(s)
  const cx = cell / Math.abs(s.x || 1); const cy = cell / Math.abs(s.y || 1); const cz = cell / Math.abs(s.z || 1)
  const cellOf = new Int32Array(per * copies)
  const keys = new Map<string, number>()
  const sum: number[] = []; const n: number[] = []
  const M = new Matrix4(); const v = new Vector3()
  for (let j = 0; j < copies; j++) {
    if (im.isInstancedMesh) { im.getMatrixAt(j, M) }
    for (let i = 0; i < per; i++) {
      v.fromBufferAttribute(pos, i)
      if (im.isInstancedMesh) { v.applyMatrix4(M) }
      const k = `${Math.round(v.x / cx)},${Math.round(v.y / cy)},${Math.round(v.z / cz)}`
      let c = keys.get(k)
      if (c === undefined) { c = n.length; keys.set(k, c); n.push(0); sum.push(0, 0, 0) }
      cellOf[j * per + i] = c
      sum[c * 3] = (sum[c * 3] as number) + v.x; sum[c * 3 + 1] = (sum[c * 3 + 1] as number) + v.y; sum[c * 3 + 2] = (sum[c * 3 + 2] as number) + v.z
      n[c] = (n[c] as number) + 1
    }
  }
  const corner = (t: number, k: number) => {
    const j = Math.floor(t / perTri); const tt = t - j * perTri
    return cellOf[j * per + (idx ? idx.getX(tt * 3 + k) : tt * 3 + k)] as number
  }
  const tris: number[] = []
  const seen = new Set<string>()
  for (let t = 0; t < nTri; t++) {
    const a = corner(t, 0); const b = corner(t, 1); const c = corner(t, 2)
    if (a === b || b === c || a === c) { continue }
    const k = [a, b, c].sort((p, q) => p - q).join(',')
    if (seen.has(k)) { continue }
    seen.add(k)
    tris.push(a, b, c)
  }
  if (tris.length / 3 > nTri * 0.6) { return null }
  const out = new Float32Array(n.length * 3)
  for (let c = 0; c < n.length; c++) {
    const k = n[c] as number
    out[c * 3] = (sum[c * 3] as number) / k; out[c * 3 + 1] = (sum[c * 3 + 1] as number) / k; out[c * 3 + 2] = (sum[c * 3 + 2] as number) / k
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(out, 3))
  geo.setIndex(tris)
  const m = new Mesh(geo, unseen)
  m.frustumCulled = mesh.frustumCulled
  m.layers.set(SHADOW_ONLY)
  m.castShadow = true
  m.userData.ownShadow = true
  mesh.add(m)
  mesh.castShadow = false
  mesh.userData.ownShadow = true
  return m
}

/** Stand-ins for every caster under a root heavier than `least` triangles; their geometries, for disposal. */
export function standIns (root: Object3D, least = 6000): BufferGeometry[] {
  const made: BufferGeometry[] = []
  const walk = (o: Object3D) => {
    if (o.userData.ownShadow) { return }
    for (const c of [...o.children]) { walk(c) }
    const m = o as Mesh
    if (!m.isMesh || !m.castShadow) { return }
    const g = m.geometry
    const tris = (g.index ? g.index.count : (g.getAttribute('position')?.count ?? 0)) / 3 * ((m as InstancedMesh).isInstancedMesh ? (m as InstancedMesh).count : 1)
    if (tris < least) { return }
    const s = standIn(m)
    if (s) { made.push(s.geometry) }
  }
  walk(root)
  return made
}
