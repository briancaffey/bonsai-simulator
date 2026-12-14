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
  ShaderChunk, FogExp2, Vector3, Color, Scene, Mesh, MeshBasicMaterial, CircleGeometry,
  Box3, type Object3D, type Material, type PMREMGenerator, type WebGLRenderTarget, type Texture
} from 'three'
import { BEAM, CEIL } from './room'
import { lerp, clamp, smooth } from './rng'

// ---------------------------------------------------------------- the plan, as light sees it

/** The roofs' drip lines (houseShell.ts): the main roof, and the copper pent roof over the west veranda. */
const ROOF = { x0: -7.36, x1: 19.86, z0: -7.36, z1: 7.36, eave: 5.33 }
const PENT = { x0: -8.08, x1: 13.15, z1: 8.08, eave: 3.8 }
/** The rooms inside their walls, and where their walls open: screens to the south and west, windows and a door elsewhere. */
const WALLS = { x0: -5, x1: 17.53, z0: -5, z1: 5 }
const WEST_SCREENS = 12.5
const GROUND = -1.35

/** Whether a point is inside the rooms' walls. */
export const indoors = (x: number, z: number) => x > WALLS.x0 && x < WALLS.x1 && z > WALLS.z0 && z < WALLS.z1

/** Share of a level surface's sky light that comes through one side, open up to `tan` of elevation: half the azimuths, sin² of the angle. */
const band = (tan: number) => 0.5 * tan * tan / (1 + tan * tan)

/**
 * How open to the sky and to the ground a point is, as shares of what it would
 * have in the open: x for light from above, y from below. 1 in the open
 * garden, about a half under the eaves, a fifth in the middle of a room.
 */
export function skyOpen (x: number, y: number, z: number, out = { up: 1, down: 1 }) {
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
  const depth = Math.min(x - ROOF.x0, ROOF.x1 - x, z - ROOF.z0, westEdge - z)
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
vec2 skyOpen (vec3 p) {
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
  far = 0
  get near () { return this.density * 0.45 }
}

// ---------------------------------------------------------------- the chunks

let installed = false
/** Patch three's shader chunks with the light model. Idempotent. */
function install () {
  if (installed) { return }
  installed = true
  const C = ShaderChunk as unknown as Record<string, string>
  C.lights_pars_begin = `#ifdef USE_FOG\n${SKY_GLSL}\n#endif\n` + C.lights_pars_begin
  const begin = C.lights_fragment_begin as string
  const hemiCall = 'irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );'
  const dirInfo = 'getDirectionalLightInfo( directionalLight, directLight );'
  if (!begin.includes(hemiCall) || !begin.includes(dirInfo)) { throw new Error('light.ts: three\'s lights chunk has changed') }
  C.lights_fragment_begin = begin
    .replace('IncidentLight directLight;', [
      'IncidentLight directLight;',
      '#ifdef USE_FOG',
      '  vec2 skyVis = skyOpen( cameraPosition + ( vec4( geometryPosition, 0.0 ) * viewMatrix ).xyz );',
      '  float skyAmb = mix( skyVis.y, skyVis.x, ( vec4( geometryNormal, 0.0 ) * viewMatrix ).y * 0.5 + 0.5 );',
      '#endif'
    ].join('\n'))
    // The room's fill is light come in through the openings: it lights what is under the roof, not the open garden.
    .replace(dirInfo, [
      dirInfo,
      '#if defined( USE_FOG ) && !( defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS ) )',
      '  directLight.color *= 1.0 - skyVis.x;',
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
  // The sky's environment, when it is the one lighting the scene, reaches under the roof only as far as the sky does.
  C.lights_fragment_end = [
    '#if defined( USE_FOG )',
    '  float envVis = mix( 1.0, skyAmb, fogFar );',
    '  #if defined( RE_IndirectDiffuse )',
    '    iblIrradiance *= envVis;',
    '  #endif',
    '  #if defined( RE_IndirectSpecular )',
    '    radiance *= envVis; clearcoatRadiance *= envVis;',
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
  const hour = Math.min(1.7, Math.pow(0.85 / Math.max(light + 0.06, 0.1), 0.3))
  return clamp(place * Math.max(1, hour), 0.8, 4)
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
  if (mode === 'aerial') { out.set(2, 0, 4); return 44 }
  const ahead = inside ? 5 : 8
  const flat = Math.hypot(dir.x, dir.z) || 1
  out.set(eye.x + dir.x / flat * ahead, Math.min(eye.y, 2), eye.z + dir.z / flat * ahead)
  // A film camera high over the house sees more of it.
  const high = mode === 'film' ? clamp((eye.y - 4) / 30, 0, 1) : 0
  return lerp(inside ? 11 : 17, 40, high)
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
    const rt = this.pmrem.fromScene(this.scene, 0.02, 0.5, 3000, { size: 64, position: new Vector3(0, 1.5, 0) })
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
 * is marked `userData.far`.
 */
export function castIn (root: Object3D, least = 0.06) {
  const scale = new Vector3()
  root.traverse((o) => {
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
    m.castShadow = tall > least
  })
}

/**
 * Which casters the one shadow map draws, by where the eye is. Indoors and at
 * the table, all of them. Walking outside, nothing small inside the rooms: the
 * roof already shades it, and its shadows on the mats hardly show through a
 * door. From the air, also nothing in the gardens lower than a person: at
 * that distance a texel is a hand's width, and only trees, walls and the house
 * read. What is switched off is remembered and switched back on; meshes made
 * since keep whatever their makers gave them.
 */
export class Casters {
  private off: Mesh[] = []
  private mode: 'all' | 'out' | 'aerial' = 'all'
  private box = new Box3()
  private c = new Vector3()

  set (scene: Object3D, mode: 'all' | 'out' | 'aerial', again = false) {
    if (mode === this.mode && !again) { return }
    this.mode = mode
    for (const m of this.off) { m.castShadow = true }
    this.off.length = 0
    if (mode === 'all') { return }
    scene.traverse((o) => {
      const m = o as Mesh
      if (!m.isMesh || !m.castShadow || o.userData.keepShadow) { return }
      const g = m.geometry
      if (!g.boundingBox) { g.computeBoundingBox() }
      if (!g.boundingBox) { return }
      this.box.copy(g.boundingBox).applyMatrix4(m.matrixWorld)
      const size = this.box.getSize(this.c)
      if (Math.max(size.x, size.y, size.z) > 6) { return }
      this.box.getCenter(this.c)
      const inside = indoors(this.c.x, this.c.z) && this.c.y < CEIL
      if (inside || (mode === 'aerial' && size.y < 4)) { m.castShadow = false; this.off.push(m) }
    })
  }
}
