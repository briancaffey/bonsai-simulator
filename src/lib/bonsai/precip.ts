// What falls from the sky, and what it does to what it lands on.
//
// Snow and rain fall in layers of depth round the eye, each a box that
// travels with the eye and wraps, so the field stands still in the world as
// the eye moves through it: an arm's length of a few large flakes (out of
// focus in a film), a few metres of the ones the eye follows, and two far
// layers that only speckle and grey the distance, which the fog finishes.
// Every flake is one of a dozen generated shapes (flakes.ts) that turns and
// flutters as it falls at its own speed, larger aggregates faster; the air
// carries them all, and gusts run across the field as waves. They are drawn
// as camera-facing quads lit like any surface in the scene (its lights, its
// sky, its fog and exposure), with the light behind them scattered forward,
// so they are grey against a bright sky, pale against a dark wall and warm
// by a lamp. A quad is sheared along its own motion over the shutter, and
// near the lens it spreads into the faint disc a defocused flake becomes.
// Rain is the same system with streaks.
//
// Neither is drawn under a roof: the house, its verandas and the bench's
// lean-to are boxes the shader leaves dry.
//
// Water comes off the eave of the south veranda in a line of drips onto the
// pebble strip, and rings spread on standing water: the basin, the strip,
// and any pond that registers itself with `addRainWater`.
//
// Surfaces outside take `weathered`: wet makes them darker and glossy, snow
// lies on what faces up. The uniforms are shared, set once a frame.

import {
  Group, Float32BufferAttribute, InstancedMesh, RingGeometry, InstancedBufferAttribute,
  InstancedBufferGeometry, Mesh, MeshStandardMaterial, DynamicDrawUsage, DoubleSide, MeshBasicMaterial, Vector2, Vector3, Vector4, Color, type Camera, type Material,
  type WebGLProgramParametersWithUniforms
} from 'three'
import { makeRng, clamp } from './rng'
import { DOORS, WINDOWS, EN } from './layout'

/** The ground under a point (plan.ts), fetched once everything is loaded: plan.ts reaches back here through the pond. */
let floorAt: (x: number, z: number) => Floor | null = () => null
void import('./plan').then(m => { floorAt = m.floorAt })

const smoothstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
import { flakeAtlas, releaseFlakeAtlas, FLAKE_GLSL, FLAKE_CELLS } from './flakes'
import { LENS } from './post'
import type { Floor } from './plan'

/**
 * Set by the game (quality.ts): the share of flakes and drops drawn (the
 * rest are dropped before they reach a pixel), and the canvas's size in
 * pixels, which a flake's size on screen is worked out against (0: from the
 * window, at the device's ratio).
 */
export const PRECIP = { share: 1, w: 0, h: 0 }

/** The air outside as the falling has it this frame: which way it moves (world x, z) and how fast (units a second). */
export const AIR = { dir: new Vector2(0.86, 0.5), speed: 0.3 }

/** Shared by every surface outside: how wet it is, how much snow lies, and how bright snow is in this light. */
export const OUTSIDE = {
  uWet: { value: 0 },
  uSnow: { value: 0 },
  uSnowSky: { value: new Color(0.6, 0.62, 0.66) }
}

/**
 * Let a standard material outside get wet and take snow. `snow` scales how
 * readily snow lies on it (0 never), `wet` how dark and glossy rain makes it.
 */
export function weathered (mat: Material, o: { snow?: number, wet?: number } = {}) {
  const snowK = (o.snow ?? 1).toFixed(2); const wetK = (o.wet ?? 1).toFixed(2)
  const before = mat.onBeforeCompile.bind(mat)
  // Taken now: afterwards the key would read the new hook's text, the same for every material.
  const key = mat.customProgramCacheKey()
  mat.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before(shader, renderer)
    Object.assign(shader.uniforms, OUTSIDE)
    const standard = shader.fragmentShader.includes('roughnessFactor')
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWxW;\nvarying vec3 vWxN;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWxW = (inverse(viewMatrix) * mvPosition).xyz;\nvWxN = (vec4(transformedNormal, 0.0) * viewMatrix).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWxW;\nvarying vec3 vWxN;\nuniform float uWet; uniform float uSnow; uniform vec3 uSnowSky;\nfloat wxH (vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat wxN (vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wxH(i), wxH(i + vec2(1.0, 0.0)), f.x), mix(wxH(i + vec2(0.0, 1.0)), wxH(i + vec2(1.0, 1.0)), f.x), f.y); }\n' + EAVE_GLSL)
      .replace('#include <emissivemap_fragment>', [
        '#include <emissivemap_fragment>',
        '{',
        // The surface's own lie, not its bumps, decides where snow stays; the bumps break its edge a little.
        '  vec3 wxN_ = normalize(mix(normalize(vWxN), normalize((vec4(normal, 0.0) * viewMatrix).xyz), 0.25));',
        `  float wetK = uWet * ${wetK} * (0.55 + 0.45 * smoothstep(-0.3, 0.7, wxN_.y));`,
        '  diffuseColor.rgb *= 1.0 - 0.42 * wetK;',
        '  totalEmissiveRadiance *= 1.0 - 0.4 * wetK;',
        standard ? '  roughnessFactor = mix(roughnessFactor, max(roughnessFactor * 0.55, 0.3), wetK * smoothstep(0.3, 0.9, wxN_.y));' : '',
        // Snow: on what faces up. It comes as patches that spread and join, each one white where it is,
        // never a white wash over everything; on a slope it holds only where it can, and its edge is broken.
        '  float pn = wxN(vWxW.xz * 3.1) * 0.55 + wxN(vWxW.xz * 11.0) * 0.3 + wxN(vWxW.xz * 37.0) * 0.15;',
        // Where the ground meets a face it turns up gently, and the edge of what it holds wanders with the patches.
        `  float lie = smoothstep(0.18 + 0.2 * pn, 0.72, wxN_.y) * ${snowK};`,
        // Under the eaves the ground stays bare, but the line is soft: snow blown in under the edge, thinning inward,
        // and a little more just outside it, where what slides off the roof lands.
        '  float eave = wxEave(vWxW);',
        '  lie *= (1.0 - eave) * (1.0 + 0.35 * smoothstep(0.0, 0.25, wxOut) * (1.0 - smoothstep(0.25, 0.9, wxOut)) * step(vWxW.y, 0.5));',
        '  float cover = smoothstep(0.0, 0.07, uSnow * lie * 1.25 - (1.0 - uSnow) * 0.62 * pn - 0.06 * (1.0 - pn));',
        // Fresh snow is not a white paint: a little grain in its brightness.
        '  float grain = 0.94 + 0.06 * wxH(floor(vWxW.xz * 160.0));',
        '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.88, 0.91) * grain, cover);',
        standard ? '  roughnessFactor = mix(roughnessFactor, 0.82, cover);' : '',
        '  totalEmissiveRadiance = mix(totalEmissiveRadiance, uSnowSky * (0.9 + 0.1 * pn), cover);',
        '}'
      ].join('\n'))
  }
  mat.customProgramCacheKey = () => key + `|wx${snowK}/${wetK}`
  return mat
}

// ---------------------------------------------------------------- shelter

/** Roofs over the ground, as boxes: x0, z0, x1, z1, and the height under which it is dry. */
const ROOFS: Array<[number, number, number, number, number]> = [
  // The house under its main roof, the south veranda's eave included.
  [-8.1, -7.2, 19, 7.2, 6.2],
  // The west veranda under its pent roof.
  [-5, 6.8, 12.8, 8.5, 4.4],
  // The wing under its roof (layout.ts WING_ROOF), and the lower roofs round it: the corridor's lean-to, the bath annex's,
  // the workroom's (LEAN_TOS), and the copper pent over corridor A and along the engawa (EAST_PENT).
  [2.8, -37.2, 17.2, -7, 6.0],
  [15.06, -35.45, 18.55, -5.06, 4.25],
  [18.55, -35.45, 21.05, -21.8, 3.5],
  [-1.05, -35.45, 4.94, -27.05, 3.5],
  [-8.0, -8.0, 5.0, -5, 3.75],
  [2.0, -27.4, 5.0, -8, 3.75],
  [6.7, -48.7, 21.3, -40.4, 3.5] // the yard's carport (yard.ts, step 13)
]

/**
 * The vehicles, as boxes turned about the upright, under whose roofs nothing
 * falls: per vehicle, (centre x, centre z, cos heading, sin heading) and
 * (half length, half width, bottom, top), in units. drive.ts sets them each
 * frame; a top below the bottom leaves one out.
 */
export const CAR_BOXES = [new Vector4(0, 0, 1, 0), new Vector4(0, 0, 1, 0)]
export const CAR_SIZES = [new Vector4(0, 0, 0, -1), new Vector4(0, 0, 0, -1)]

/**
 * Where the lit house shows, for the glow of its screens at night on what
 * falls before them, as boxes x0, z0, x1, z1: the old house inside its
 * eaves, and each opening of the enlargement (layout.ts) once its storm
 * shutters are down, a hand either side of its line. The veranda's glazing
 * goes with its door to the court (houseWing.ts). Flakes take their light
 * from the nearest.
 */
const GLOW_BOXES: Vector4[] = (() => {
  const boxes = [new Vector4(-5.6, -6.6, 17, 6.6)]
  const line = (axis: 'x' | 'z', at: number, a: number, b: number) => {
    boxes.push(axis === 'x' ? new Vector4(Math.min(a, b), at - 0.05, Math.max(a, b), at + 0.05) : new Vector4(at - 0.05, Math.min(a, b), at + 0.05, Math.max(a, b)))
  }
  const outside = ['north', 'south', 'west', 'naka', 'yard']
  for (const o of [...DOORS, ...WINDOWS]) {
    if (o.shut || ('kind' in o && o.kind === 'gate') || !o.zones.some(z => outside.includes(z))) { continue }
    if (o.id === 'higashiNaka') { line('x', EN.z, -5, EN.x); line('z', EN.x, -27.5, EN.z); continue }
    line(o.axis, o.line, o.span[0], o.span[1])
  }
  return boxes
})()
/** How bright and warm the screens' glow is now (set each frame). */
const GLOW = new Color(0, 0, 0)

/**
 * For lying snow at ground level (below 0.5): how far under a roof a point is
 * (0 outside, 1 well under), softly, with the line broken by noise; and in
 * `wxOut` how far outside the nearest eave it is, in units.
 */
const EAVE_GLSL = `
float wxOut;
float wxEave (vec3 p) {
  float under = 0.0; wxOut = 9.0;
  if (p.y > 0.5) { return 0.0; }
  ${ROOFS.map(r => `{
    vec2 d = min(p.xz - vec2(${r[0].toFixed(2)}, ${r[1].toFixed(2)}), vec2(${r[2].toFixed(2)}, ${r[3].toFixed(2)}) - p.xz);
    float inside = min(d.x, d.y);
    float n = wxN(p.xz * 4.0) * 0.25 + wxN(p.xz * 13.0) * 0.1;
    under = max(under, smoothstep(-0.05, 0.55, inside - n + 0.1));
    if (inside < 0.0) { wxOut = min(wxOut, -inside); } else { wxOut = 0.0; }
  }`).join('\n  ')}
  return under;
}
`

// ---------------------------------------------------------------- water

const waters: Vector4[] = []
let watersDirty = true
/** Somewhere rain makes rings: a disc of water (or wet pebbles) at a height. Any pond can call this. */
export function addRainWater (x: number, y: number, z: number, r: number) {
  if (waters.length >= 16) { return }
  waters.push(new Vector4(x, y, z, r)); watersDirty = true
}

// ---------------------------------------------------------------- the falling

const SHELTER_GLSL = `
uniform vec4 uRoofA[${ROOFS.length}]; uniform float uRoofY[${ROOFS.length}];
uniform vec4 uCarA[2]; uniform vec4 uCarB[2];
float sheltered (vec3 p) {
  for (int i = 0; i < ${ROOFS.length}; i++) {
    vec4 b = uRoofA[i];
    if (p.x > b.x && p.x < b.z && p.z > b.y && p.z < b.w && p.y < uRoofY[i]) { return 1.0; }
  }
  for (int i = 0; i < 2; i++) {
    vec2 d = p.xz - uCarA[i].xy;
    float lx = d.x * uCarA[i].z - d.y * uCarA[i].w; float lz = d.x * uCarA[i].w + d.y * uCarA[i].z;
    if (abs(lx) < uCarB[i].x && abs(lz) < uCarB[i].y && p.y > uCarB[i].z && p.y < uCarB[i].w) { return 1.0; }
  }
  return 0.0;
}
`

/**
 * A layer of what falls: how many, the box they wrap in (units), how far
 * ahead of the eye its middle is, the view depths over which it fades in and
 * out, and how much larger its flakes are drawn than they are (a far layer
 * is sparse, so each flake stands for several).
 */
interface Layer { n: number, box: [number, number, number], ahead: number, fade: [number, number, number, number], size: number, alpha: number }

// Densities at the heaviest: about 5 flakes in a cube of 40 cm near the eye
// (80 a cubic metre: real heavy snow has more, mostly too small to see),
// far fewer further off, where each flake is drawn larger to stand for the
// several that are there, and the fog takes over.
const SNOW_LAYERS: Layer[] = [
  { n: 520, box: [3, 3, 3], ahead: 1, fade: [0.12, 0.3, 1.7, 2.2], size: 1, alpha: 1 },
  { n: 16000, box: [12, 8, 12], ahead: 4.5, fade: [1.7, 2.2, 7, 8.5], size: 1.6, alpha: 1 },
  { n: 14000, box: [34, 16, 34], ahead: 14, fade: [7, 8.5, 21, 25], size: 3.4, alpha: 0.9 },
  { n: 10000, box: [100, 36, 100], ahead: 42, fade: [21, 25, 65, 80], size: 7, alpha: 0.7 }
]
// Rain at its heaviest: a near layer of long blurred streaks, the drops the eye
// follows, and two far layers that only grey the distance into a veil.
const RAIN_LAYERS: Layer[] = [
  { n: 900, box: [3.4, 5, 3.4], ahead: 1.2, fade: [0.25, 0.5, 2.2, 2.8], size: 1, alpha: 1 },
  { n: 16000, box: [12, 10, 12], ahead: 4.5, fade: [2.2, 2.8, 8, 10], size: 1.2, alpha: 1 },
  { n: 9000, box: [36, 22, 36], ahead: 15, fade: [8, 10, 26, 32], size: 2.2, alpha: 0.9 },
  { n: 9000, box: [100, 40, 100], ahead: 45, fade: [26, 32, 70, 90], size: 4.5, alpha: 0.75 }
]
const NL = 4
/** Speed classes: each flake falls at one of these, so its offset can be kept exactly on the processor. */
const NC = 6
/** Terminal speeds, units a second (2.5 to a metre): snow 0.8 to 1.3 m/s, larger aggregates faster; rain 5.5 to 8 m/s. */
const SNOW_SPEED = Array.from({ length: NC }, (_, c) => 2.0 + c * 0.24)
const RAIN_SPEED = Array.from({ length: NC }, (_, c) => 14 + c * 1.3)

/** The instanced quads of one kind, every layer in one draw. */
function quads (layers: Layer[], seed: number) {
  const r = makeRng(seed)
  const n = layers.reduce((a, l) => a + l.n, 0)
  const g = new InstancedBufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3))
  g.setAttribute('normal', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  const seeds = new Float32Array(n * 4); const kind = new Float32Array(n * 4)
  let i = 0
  layers.forEach((l, li) => {
    for (let k = 0; k < l.n; k++, i++) {
      seeds.set([r(), r(), r(), r()], i * 4)
      // Layer; size (most small, a few large); shape; phase.
      // Mostly aggregates; now and then a single dendrite, a plate or a pellet.
      // A large one is always an aggregate: single crystals are small.
      const w = r(); const size = r()
      const shape = w < 0.7 || size > 0.55 ? Math.floor(r() * 6) : w < 0.8 ? 6 + Math.floor(r() * 3) : 9 + Math.floor(r() * 3)
      kind.set([li, size, shape, r()], i * 4)
    }
  })
  g.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4))
  g.setAttribute('aFlake', new InstancedBufferAttribute(kind, 4))
  g.instanceCount = n
  return g
}

/** Per-layer uniforms of one kind. */
function layerUniforms () {
  return {
    uBox: { value: Array.from({ length: NL }, () => new Vector3(1, 1, 1)) },
    uCentre: { value: Array.from({ length: NL }, () => new Vector3()) },
    uFade: { value: Array.from({ length: NL }, () => new Vector4(0, 0, 1, 2)) },
    uLayer: { value: Array.from({ length: NL }, () => new Vector2(1, 1)) },
    uFall: { value: new Array<number>(NL * NC).fill(0) },
    uDrift: { value: Array.from({ length: NL }, () => new Vector2()) },
    uAir: { value: new Vector2() },
    uAmount: { value: 0 },
    uShare: { value: 1 },
    uWindDir: { value: new Vector2(0.86, 0.5) },
    uWindSpeed: { value: 0 },
    uGust: { value: 0 },
    uScale: { value: 600 },
    uPx: { value: new Vector2(1440, 900) },
    uCocA: { value: 0 },
    uFocus: { value: 5 },
    uCocMax: { value: 30 },
    uShutter: { value: 1 / 60 },
    uSpeed: { value: new Array<number>(NC).fill(1) },
    uRoofA: { value: ROOFS.map(r => new Vector4(r[0], r[1], r[2], r[3])) },
    uRoofY: { value: ROOFS.map(r => r[4]) },
    uCarA: { value: CAR_BOXES },
    uCarB: { value: CAR_SIZES },
    uGlowBox: { value: GLOW_BOXES },
    uGlow: { value: GLOW }
  }
}
type LayerU = ReturnType<typeof layerUniforms> & { uTime: { value: number }, uFlakes: { value: unknown } }

/** Where a flake or drop is this frame: shared by snow and rain. Sets p (world), mv (view), show, d (depth), cls. */
const PLACE_GLSL = /* glsl */`
uniform float uTime;
uniform vec3 uBox[${NL}]; uniform vec3 uCentre[${NL}]; uniform vec4 uFade[${NL}]; uniform vec2 uLayer[${NL}];
uniform float uFall[${NL * NC}]; uniform vec2 uDrift[${NL}]; uniform vec2 uAir;
uniform float uAmount; uniform float uShare; uniform vec2 uWindDir; uniform float uWindSpeed; uniform float uGust;
uniform float uScale; uniform vec2 uPx; uniform float uCocA; uniform float uFocus; uniform float uCocMax; uniform float uShutter;
uniform float uSpeed[${NC}];
attribute vec4 aSeed; attribute vec4 aFlake;
varying vec2 vFlakeUv; varying float vCell; varying float vA; varying float vBias; varying float vBokeh;
uniform vec4 uGlowBox[${GLOW_BOXES.length}]; varying vec3 vGlowL;
// At night the house's paper screens glow: toward the nearest of it, in view space.
vec3 glowL (vec3 p) {
  vec3 near = vec3(1e4);
  for (int i = 0; i < ${GLOW_BOXES.length}; i++) {
    vec4 b = uGlowBox[i];
    vec3 q = vec3(clamp(p.x, b.x, b.z), clamp(p.y, -0.8, 2.2), clamp(p.z, b.y, b.w)) - p;
    if (dot(q, q) < dot(near, near)) { near = q; }
  }
  return (viewMatrix * vec4(near, 0.0)).xyz;
}
${SHELTER_GLSL}
float pxH (vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pxN (vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(pxH(i), pxH(i + vec2(1.0, 0.0)), f.x), mix(pxH(i + vec2(0.0, 1.0)), pxH(i + vec2(1.0, 1.0)), f.x), f.y); }
`
const PLACE_MAIN = /* glsl */`
  int L = int(aFlake.x + 0.5);
  int cls = int(aFlake.y * ${(NC - 0.001).toFixed(3)});
  vec3 box = uBox[L];
  vec3 lo = uCentre[L] - box * 0.5;
  vec3 p = aSeed.xyz * box + vec3(uDrift[L].x, -uFall[L * ${NC} + cls], uDrift[L].y);
  p = mod(p - lo, box) + lo;
  // Gusts: waves of stronger wind running across the field with the wind, and a little lift in them.
  vec2 side = vec2(-uWindDir.y, uWindDir.x);
  float g = 0.6 * sin(dot(p.xz, uWindDir) * 0.42 - uTime * 0.85 + 1.7 * sin(dot(p.xz, side) * 0.19 + uTime * 0.05))
          + 0.4 * sin(dot(p.xz, uWindDir * 0.13 + side * 0.09) - uTime * 0.33);
  p.xz += uWindDir * g * uGust;
  p.y += g * uGust * 0.12;
  float ph = aFlake.w * 6.2832;
  // How dense the fall is here: patches carried with the air, so the snow comes in sheets.
  float dens = 0.35 + 1.3 * pxN((p.xz - uAir) * 0.09 + vec2(ph * 0.0, uTime * 0.015));
  float show = smoothstep(aSeed.w, aSeed.w + 0.06, uAmount * dens) * (1.0 - sheltered(p));
  // At a lower quality only a share of them, chosen by a hash of their own so the same ones stay.
  if (uShare < 1.0 && fract(aSeed.x * 91.7 + aSeed.y * 37.3) >= uShare) { show = 0.0; }
  vec4 fade = uFade[L];
  vec3 e = abs(p - uCentre[L]) / box;
  show *= 1.0 - smoothstep(0.43, 0.5, max(max(e.x, e.z), e.y));
`

export function snowFlakeMaterial (u: Record<string, { value: unknown }>, rain: boolean) {
  // Water refracts the bright world round it toward the eye: a drop is about as bright as a pale grey thing in the same light.
  const m = new MeshStandardMaterial({ color: rain ? 0xa9b1ba : 0xe8ebef, roughness: 1, metalness: 0, transparent: true, depthWrite: false })
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u)
    const vert = rain
      ? /* glsl */`
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float d = -mv.z;
  show *= smoothstep(fade.x, fade.y, d) * (1.0 - smoothstep(fade.z, fade.w, d));
  // A drop's speed, slanted by the wind; its streak is where it went while the shutter was open.
  vec3 vel = vec3(uWindDir.x * uWindSpeed, -uSpeed[cls], uWindDir.y * uWindSpeed);
  vec4 c0 = projectionMatrix * mv;
  vec4 c1 = projectionMatrix * viewMatrix * vec4(p - vel * uShutter, 1.0);
  vec2 s0 = c0.xy / max(c0.w, 1e-4) * 0.5 * uPx; vec2 s1 = c1.xy / max(c1.w, 1e-4) * 0.5 * uPx;
  vec2 dl = s1 - s0;
  float len = length(dl);
  vec2 ax = len > 1e-3 ? dl / len : vec2(0.0, 1.0);
  // About 2 mm across; never thinner than a pixel, fainter instead.
  float w = 0.0045 * (0.6 + 0.8 * aFlake.y) * uLayer[L].x * uScale / max(d, 0.05);
  float coc = min(uCocA * abs(1.0 - uFocus / max(d, 0.05)), uCocMax);
  float wq = max(w + coc, 1.0);
  // The drop's light is spread along its streak and across its blur: a near streak is long, wide and faint,
  // a far one a thin bright line (the eye sees more of a streak than its share of light, hence the root).
  float spread = sqrt(clamp(w * min(w, 2.0) / (wq * (len + wq)) * 10.0, 0.0, 1.0));
  show *= uLayer[L].y * spread;
  // (Across it, turned so the quad still faces the eye: mirrored, it would be culled.)
  vec2 off = ax * (position.y + 0.5) * (len + wq) + vec2(ax.y, -ax.x) * position.x * wq;
  vec4 mvPosition = mv + vec4(off * d / uScale, 0.0, 0.0);
  if (show < 0.004 || d < 0.05) { mvPosition = vec4(0.0, 0.0, 2.0, 1.0); }
  vFlakeUv = vec2(position.x + 0.5, position.y + 0.5);
  vCell = 0.0; vBias = 0.0; vBokeh = 0.0;
  vA = show;
  // A drop shows what is round it, more of the sky above than of the ground: lit as facing the eye and partly up.
  vec3 fN = normalize(normalize(-mv.xyz) + (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
`
      : /* glsl */`
  // Each flake flutters from side to side as it falls, and turns.
  float fr = 0.5 + 0.9 * fract(aFlake.w * 7.31);
  float amp = 0.006 + 0.022 * aFlake.y;
  p.x += sin(uTime * fr * 6.2832 + ph) * amp;
  p.z += cos(uTime * fr * 5.1 + ph * 1.3) * amp;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float d = -mv.z;
  show *= smoothstep(fade.x, fade.y, d) * (1.0 - smoothstep(fade.z, fade.w, d));
  // Its size (a unit is 40 cm): most 3 to 6 mm, a few aggregates a centimetre and more.
  float sz = (0.007 + 0.035 * pow(aFlake.y, 2.2)) * uLayer[L].x;
  float px = sz * uScale / max(d, 0.05);
  // Out of focus it spreads into a disc of the same light.
  float coc = min(uCocA * abs(1.0 - uFocus / max(d, 0.05)), uCocMax);
  float q = max(px + coc, 1.6);
  float energy = min(1.0, px * px / (q * q));
  // Where it went while the shutter was open, on the screen.
  vec3 vel = vec3(uWindDir.x * uWindSpeed, -uSpeed[cls], uWindDir.y * uWindSpeed);
  vec4 c0 = projectionMatrix * mv;
  vec4 c1 = projectionMatrix * viewMatrix * vec4(p - vel * uShutter, 1.0);
  vec2 dl = (c1.xy / max(c1.w, 1e-4) - c0.xy / max(c0.w, 1e-4)) * 0.5 * uPx;
  float len = length(dl);
  energy *= q / (q + len);
  float ang = ph * 3.0 + uTime * (fract(aFlake.w * 13.7) - 0.5) * 3.0;
  float flip = 0.45 + 0.55 * abs(cos(uTime * fr * 1.9 + ph * 2.0));
  vec2 c = position.xy * vec2(1.0, mix(flip, 1.0, smoothstep(0.0, 1.0, coc / max(px, 0.5))));
  vec2 off = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * c * q - dl * (position.y + 0.5);
  vec4 mvPosition = mv + vec4(off * d / uScale, 0.0, 0.0);
  show *= uLayer[L].y;
  if (show * energy < 0.002 || d < 0.05) { mvPosition = vec4(0.0, 0.0, 2.0, 1.0); }
  vFlakeUv = position.xy + 0.5;
  vCell = aFlake.z;
  // Out of focus, or too small for its shape to be seen, a flake is a soft disc.
  vBokeh = max(smoothstep(0.3, 2.0, coc / max(px, 0.3)), 1.0 - smoothstep(2.5, 7.0, px));
  vBias = log2(1.0 + coc / max(px, 0.5));
  // A dendrite's arms cover less of its square than a clump does: the same light, spread thinner.
  vA = show * min(1.0, energy * mix(1.0, 2.2, vBokeh)) * (0.8 + 0.4 * fract(aFlake.w * 31.0));
  // Lit as a thin thing that faces partly up, to the sky, and partly to the eye.
  vec3 fN = normalize(normalize(-mv.xyz) + (viewMatrix * vec4(0.0, 1.4, 0.0, 0.0)).xyz);
`
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PLACE_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${PLACE_MAIN}\n${vert}`)
      .replace('#include <normal_vertex>', '')
      .replace('#include <project_vertex>', 'gl_Position = projectionMatrix * mvPosition;\nvNormal = fN;\nvGlowL = glowL(p);')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FLAKE_GLSL}\nvarying vec2 vFlakeUv; varying float vCell; varying float vA; varying float vBias; varying float vBokeh;\nvarying vec3 vGlowL; uniform vec3 uGlow;`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', rain
        ? 'float fa = vA * smoothstep(0.5, 0.2, abs(vFlakeUv.x - 0.5)) * smoothstep(0.0, 0.15, vFlakeUv.y) * smoothstep(1.0, 0.8, vFlakeUv.y);\nif (fa < 0.004) discard;\nvec4 diffuseColor = vec4( diffuse, opacity * fa );'
        : `float fa = mix(flakeAt(vFlakeUv, vCell, vBias), flakeAt(vFlakeUv, ${FLAKE_CELLS.disc}.0, 0.0), vBokeh) * vA;\nif (fa < 0.004) discard;\nvec4 diffuseColor = vec4( diffuse, opacity * fa );`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  ${rain ? '' : '// A flake is thin: what lights one side shows through on the other, so it takes light from all round.\n  reflectedLight.indirectDiffuse *= 1.6; reflectedLight.directDiffuse *= 1.3;'}
  // Light from behind a flake or a drop is scattered on toward the eye: a flake against the sun or a lamp glows.
  vec3 V = normalize(vViewPosition);
  float g = ${rain ? '0.8' : '0.55'};
  #if NUM_DIR_LIGHTS > 0
  for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
    float c = dot(V, -directionalLights[i].direction);
    float hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5);
    reflectedLight.directDiffuse += directionalLights[i].color * diffuseColor.rgb * hg * ${rain ? '0.05' : '0.12'};
  }
  #endif
  #if NUM_POINT_LIGHTS > 0
  for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
    vec3 lv = pointLights[i].position - geometryPosition;
    float ld = length(lv);
    float c = dot(V, -lv / ld);
    float hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5);
    reflectedLight.directDiffuse += pointLights[i].color * getDistanceAttenuation(ld, pointLights[i].distance, pointLights[i].decay) * diffuseColor.rgb * (0.3 + hg * ${rain ? '0.08' : '0.15'});
  }
  #endif
  {
    // The glowing screens light what falls before them: a little on the side that faces them,
    // and through it toward the eye when the eye looks at the screens past it.
    float ld = length(vGlowL);
    float c = dot(V, -vGlowL / max(ld, 1e-3));
    float hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5);
    reflectedLight.directDiffuse += uGlow * diffuseColor.rgb * (0.25 + hg * ${rain ? '0.12' : '0.2'}) / (1.0 + ld * ld * 0.25);
  }
}`)
  }
  m.customProgramCacheKey = () => rain ? 'precipRain3' : 'precipSnow3'
  return m
}

/** How the falling is drawn this frame. */
/** `px`: the height of the picture in pixels, when it is not the window's (a film). */
export interface PrecipNow { rain: number, snow: number, wind: number, light: number, time: number, px?: number }

export interface Precip {
  group: Group
  update (camera: Camera, now: PrecipNow, wet: number): void
  dispose (): void
}

/** One kind of falling: its quads, its uniforms, and the offsets kept exactly on the processor. */
class Fall {
  mesh: Mesh
  u: LayerU
  /** Fallen and drifted so far, per layer and class, in double precision; the shader gets them wrapped. */
  private fall = new Float64Array(NC)
  private drift = new Float64Array(2)
  private last = -1
  private slow = -1
  constructor (readonly layers: Layer[], readonly speeds: number[], seed: number, rain: boolean, time: { value: number }, atlas: unknown) {
    const u = layerUniforms() as LayerU
    u.uTime = time
    u.uFlakes = { value: atlas }
    this.u = u
    this.mesh = new Mesh(quads(layers, seed), snowFlakeMaterial(u as unknown as Record<string, { value: unknown }>, rain))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 6
    this.mesh.raycast = () => {}
    this.mesh.visible = false
    for (let c = 0; c < NC; c++) { (u.uSpeed.value[c] as number) = speeds[c] as number }
  }

  /** On by `time`, with this much falling, this wind, from this eye. */
  step (time: number, amount: number, wind: Vector2, windSpeed: number, eye: Vector3, dir: Vector3, up: number, slow = 1) {
    const u = this.u
    // Slower or faster as a whole (light snow falls slower): kept as a rate, so a change does not jump the field.
    if (this.slow < 0) { this.slow = slow }
    const k = this.slow
    let dt = time - this.last
    // A jump in the clock (a film begun, or sought back): every offset from the clock alone, so a shot is the same each time.
    if (this.last < 0 || dt < 0 || dt > 0.5) {
      this.slow = slow
      for (let c = 0; c < NC; c++) { this.fall[c] = (this.speeds[c] as number) * slow * time }
      this.drift[0] = wind.x * windSpeed * time; this.drift[1] = wind.y * windSpeed * time
      dt = 0
    }
    this.last = time
    for (let c = 0; c < NC; c++) { this.fall[c] = (this.fall[c] as number) + (this.speeds[c] as number) * k * dt }
    // The rate eases toward what is asked, so the offsets stay a function of the clock in a film that holds it.
    this.slow += (slow - this.slow) * Math.min(1, dt * 0.5)
    for (let c = 0; c < NC; c++) { (u.uSpeed.value[c] as number) = (this.speeds[c] as number) * this.slow }
    this.drift[0] = (this.drift[0] as number) + wind.x * windSpeed * dt
    this.drift[1] = (this.drift[1] as number) + wind.y * windSpeed * dt
    const md = (a: number, b: number) => ((a % b) + b) % b
    this.layers.forEach((l, i) => {
      const box = (u.uBox.value[i] as Vector3).set(l.box[0], l.box[1], l.box[2]).multiplyScalar(up)
      const c = (u.uCentre.value[i] as Vector3).copy(eye).addScaledVector(dir, l.ahead * up)
      // Nothing falls below the ground: the box is kept mostly above it (the garden is at -1.35).
      c.y = Math.max(c.y, -1.6 + box.y * 0.4)
      ;(u.uFade.value[i] as Vector4).set(l.fade[0] * up, l.fade[1] * up, l.fade[2] * up, l.fade[3] * up)
      ;(u.uLayer.value[i] as Vector2).set(l.size * Math.sqrt(up), l.alpha)
      for (let c = 0; c < NC; c++) { u.uFall.value[i * NC + c] = md(this.fall[c] as number, box.y) }
      ;(u.uDrift.value[i] as Vector2).set(md(this.drift[0] as number, box.x), md(this.drift[1] as number, box.z))
    })
    u.uAir.value.set(md(this.drift[0] as number, 997), md(this.drift[1] as number, 997))
    u.uAmount.value = amount
    u.uWindDir.value.copy(wind)
    u.uWindSpeed.value = windSpeed
    this.mesh.visible = amount > 0.01
  }

  dispose () { this.mesh.geometry.dispose(); (this.mesh.material as Material).dispose() }
}

export function buildPrecip (seed: number): Precip {
  const g = new Group()
  g.name = 'precip'
  const r = makeRng(seed)
  const disposables: Array<{ dispose(): void }> = []
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x }
  const time = { value: 0 }
  const atlas = flakeAtlas()

  const snow = new Fall(SNOW_LAYERS, SNOW_SPEED, seed + 1, false, time, atlas)
  const rain = new Fall(RAIN_LAYERS, RAIN_SPEED, seed + 2, true, time, atlas)
  g.add(snow.mesh, rain.mesh)
  g.userData.fall = [snow, rain]
  // The lens is read as the frame is drawn, after the film has set it.
  let filming = false
  const live = { a: 0 }
  for (const f of [snow, rain]) {
    f.mesh.onBeforeRender = () => {
      // In play there is no lens, but a drop at arm's length is never sharp: a little blur, focused a few metres off.
      f.u.uCocA.value = Math.max(filming && Number.isFinite(LENS.a) ? LENS.a : 0, f === rain ? live.a : 0)
      f.u.uFocus.value = filming && Number.isFinite(LENS.focus) ? LENS.focus : 6
      f.u.uCocMax.value = filming ? Math.max(4, LENS.max * 2.5) : 4
    }
  }

  // ------------------------------------------------------------ drips from the eave, and splashes
  // The south veranda's eave edge. Each tile channel lets a drop go at its own
  // irregular beat; at the ends, where the roof's valleys gather the water, it
  // runs nearly as a stream. A drop falls under gravity, a streak as long as the
  // shutter sees it, and splashes where it lands.
  const EAVE = { x: -8.02, y: 3.74, z0: -8.0, z1: 6.8, ground: -1.33 }
  const LIPS = Array.from({ length: 64 }, (_, i) => {
    const z = EAVE.z0 + (i + 0.3 + 0.4 * r()) * (EAVE.z1 - EAVE.z0) / 64
    const end = Math.min(z - EAVE.z0, EAVE.z1 - z)
    return { x: EAVE.x + (r() - 0.5) * 0.05, z, rate: (0.35 + 1.3 * r() * r()) * (end < 0.5 ? 5 : end < 1.2 ? 2 : 1), ph: r() * 10 }
  })
  const H = EAVE.y - EAVE.ground
  const G = 24.5
  const T_FALL = Math.sqrt(2 * H / G)
  const SPLASH_LIFE = 0.12
  // Splashes of the rain itself near the eye, on whatever it lands on that is not water (the pond rings its own).
  const NSPL = 700
  const spl = Array.from({ length: NSPL }, (_, i) => ({ n: -1, x: 0, y: 0, z: 0, on: false, life: SPLASH_LIFE * (0.8 + 0.5 * r()), ph: r(), s: 0.6 + 0.8 * r(), i }))
  const NBIT = LIPS.length * 3 + LIPS.length + NSPL
  const bitGeo = keep(new InstancedBufferGeometry())
  bitGeo.setAttribute('position', new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3))
  bitGeo.setAttribute('normal', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3))
  bitGeo.setIndex([0, 1, 2, 0, 2, 3])
  const bP = new InstancedBufferAttribute(new Float32Array(NBIT * 4), 4).setUsage(DynamicDrawUsage)
  const bQ = new InstancedBufferAttribute(new Float32Array(NBIT * 4), 4).setUsage(DynamicDrawUsage)
  bitGeo.setAttribute('aP', bP); bitGeo.setAttribute('aQ', bQ)
  bitGeo.instanceCount = 0
  const bitU = { uScale: { value: 600 }, uGlow: { value: GLOW } }
  const bitMat = keep(new MeshStandardMaterial({ color: 0xa9b1ba, roughness: 1, metalness: 0, transparent: true, depthWrite: false, side: DoubleSide }))
  bitMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, bitU)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uScale;
// aP: where (world), and the kind (0 a falling drop, 1 a splash). aQ: a drop's length, width and alpha; a splash's size, age (0..1), seed and alpha.
attribute vec4 aP; attribute vec4 aQ;
varying vec2 vUv; varying float vKind; varying vec2 vQ;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vec4 mvPosition;
  vec3 fN;
  vec4 mv0 = viewMatrix * vec4(aP.xyz, 1.0);
  float d = max(-mv0.z, 0.05);
  vKind = aP.w; vUv = position.xy + 0.5;
  if (aP.w < 0.5) {
    // A drop: a vertical streak from where it is up its length, never thinner than a pixel.
    float wpx = aQ.y * uScale / d;
    float wq = max(wpx, 1.0);
    vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), normalize(cameraPosition - aP.xyz)));
    vec3 w = aP.xyz + side * position.x * wq * d / uScale + vec3(0.0, (position.y + 0.5) * aQ.x, 0.0);
    mvPosition = viewMatrix * vec4(w, 1.0);
    vQ = vec2(aQ.z * wpx / wq, 0.0);
  } else {
    // A splash: a crown of droplets thrown up and out, drawn on a square facing the eye, standing on the ground.
    float sz = max(aQ.x, 1.5 * d / uScale);
    mvPosition = mv0 + vec4(position.x * sz, (position.y + 0.5) * sz * 0.6, 0.0, 0.0);
    vQ = vec2(aQ.w * min(1.0, aQ.x * uScale / d / 3.0), aQ.y);
    vUv.y = vUv.y + aQ.z * 0.0;
  }
  if (aQ.w <= 0.0 && aP.w > 0.5 || aQ.z <= 0.0 && aP.w < 0.5) { mvPosition = vec4(0.0, 0.0, 2.0, 1.0); }
  fN = normalize(normalize(-mvPosition.xyz) + (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);`)
      .replace('#include <normal_vertex>', '')
      .replace('#include <project_vertex>', 'gl_Position = projectionMatrix * mvPosition;\nvNormal = fN;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vUv; varying float vKind; varying vec2 vQ;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `float fa;
  if (vKind < 0.5) {
    fa = vQ.x * smoothstep(0.5, 0.15, abs(vUv.x - 0.5)) * smoothstep(0.0, 0.1, vUv.y);
  } else {
    // Droplets on arcs: out and up, then down, as the splash ages.
    float k = vQ.y;
    fa = 0.0;
    for (int j = 0; j < 7; j++) {
      float a = (float(j) - 3.0) / 3.0;
      float ox = a * (0.12 + 0.34 * k);
      float up = (1.0 - a * a * 0.6) * (0.9 * k - 0.85 * k * k) * 1.3;
      vec2 c = vec2(0.5 + ox, 0.06 + up);
      fa += 1.0 - smoothstep(0.02, 0.055, distance(vUv * vec2(1.0, 0.6), c * vec2(1.0, 0.6)));
    }
    // The flash where it struck, first.
    fa += (1.0 - smoothstep(0.0, 0.25, k)) * (1.0 - smoothstep(0.05, 0.2, length((vUv - vec2(0.5, 0.05)) * vec2(1.0, 2.5))));
    fa = min(fa, 1.0) * vQ.x * (1.0 - k);
  }
  if (fa < 0.004) discard;
  vec4 diffuseColor = vec4( diffuse, opacity * fa );`)
  }
  bitMat.customProgramCacheKey = () => 'rainBits1'
  const bits = new Mesh(bitGeo, bitMat)
  bits.frustumCulled = false
  bits.renderOrder = 6
  bits.raycast = () => {}
  bits.visible = false
  g.add(bits)
  const hash = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x) }
  const roofOver = (x: number, y: number, z: number) => ROOFS.some(b => x > b[0] && x < b[2] && z > b[1] && z < b[3] && y < b[4])
  /** The drops and splashes now: `rate` scales the eave's beat, `rain` how many splash. */
  const stepBits = (t: number, rate: number, rain: number, shutter: number) => {
    const P = bP.array as Float32Array; const Q = bQ.array as Float32Array
    let n = 0
    const put = (x: number, y: number, z: number, kind: number, a: number, b: number, c: number, d: number) => {
      P[n * 4] = x; P[n * 4 + 1] = y; P[n * 4 + 2] = z; P[n * 4 + 3] = kind
      Q[n * 4] = a; Q[n * 4 + 1] = b; Q[n * 4 + 2] = c; Q[n * 4 + 3] = d
      n++
    }
    if (rate > 0.06) {
      LIPS.forEach((lip, i) => {
        const period = 1 / (lip.rate * rate)
        const u = t + lip.ph
        const beat = Math.floor(u / period)
        let landed = -Infinity
        for (let k = 0; k < 3; k++) {
          const nb = beat - k
          // Each beat a little early or late.
          const start = (nb + 0.45 * (hash(i, nb) - 0.5)) * period - lip.ph
          const age = t - start
          if (age < 0) { continue }
          if (age >= T_FALL) { landed = Math.max(landed, start + T_FALL); continue }
          const v = G * age
          const y = EAVE.y - 0.5 * G * age * age
          // Hanging, it swells; falling, it is a streak.
          put(lip.x, y, lip.z, 0, Math.max(0.014, v * shutter), 0.009, 1, 0)
        }
        const since = t - landed
        if (since >= 0 && since < SPLASH_LIFE) { put(lip.x, EAVE.ground + 0.004, lip.z, 1, 0.07, since / SPLASH_LIFE, 1, 0.9) }
      })
    }
    if (rain > 0.02) {
      for (const sp of spl) {
        const u = t / sp.life + sp.ph
        const cyc = Math.floor(u)
        if (cyc !== sp.n) {
          sp.n = cyc
          sp.on = false
          if (hash(sp.i, cyc) < rain) {
            // Somewhere on the ground ahead of the eye, nearer more often.
            const dist = 0.4 + 7 * Math.pow(hash(cyc, sp.i + 0.5), 1.3)
            const ang = Math.atan2(fwd.x, fwd.z) + (hash(sp.i + 0.25, cyc) - 0.5) * 1.5
            const x = eye.x + Math.sin(ang) * dist; const z = eye.z + Math.cos(ang) * dist
            const f = floorAt(x, z)
            if (f && f.surface !== 'water' && !roofOver(x, f.y + 0.05, z)) { sp.on = true; sp.x = x; sp.y = f.y + 0.003; sp.z = z }
          }
        }
        if (sp.on) { put(sp.x, sp.y, sp.z, 1, 0.07 * sp.s, u - cyc, 1, 1) }
      }
    }
    bitGeo.instanceCount = n
    bP.needsUpdate = true; bQ.needsUpdate = true
    bits.visible = n > 0
  }
  // Where they land, the strip takes their rings, and so do the basin and any pond.
  for (let i = 0; i < 6; i++) { addRainWater(EAVE.x + 0.05, EAVE.ground + 0.02, EAVE.z0 + (i + 0.5) * (EAVE.z1 - EAVE.z0) / 6, 0.06) }

  // ------------------------------------------------------------ rings
  const NRING = 180
  const ringGeo = keep(new RingGeometry(0.8, 1, 24))
  ringGeo.rotateX(-Math.PI / 2)
  const ringSeed = new Float32Array(NRING * 2)
  for (let i = 0; i < NRING; i++) { ringSeed[i * 2] = r(); ringSeed[i * 2 + 1] = r() }
  ringGeo.setAttribute('aSeed', new InstancedBufferAttribute(ringSeed, 2))
  const ringU = { uTime: time, uWater: { value: [] as Vector4[] }, uRain: { value: 0 }, uCol: { value: new Color() } }
  const ringMat = keep(new MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
  let nWater = 0
  ringMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, ringU)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime; uniform float uRain; uniform vec4 uWater[${Math.max(1, nWater)}];\nattribute vec2 aSeed;\nvarying float vRing;`)
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        // A ring lives a second, spreading and fading; then it is born again somewhere else on its water.
        'float life = uTime * (0.8 + 0.5 * aSeed.y) + aSeed.x * 7.0;',
        'float cyc = floor(life); float k = fract(life);',
        `int wi = int(mod(float(gl_InstanceID), ${Math.max(1, nWater).toFixed(1)}));`,
        'vec4 w = uWater[wi];',
        'float ha = fract(sin(cyc * 12.9898 + aSeed.x * 78.233) * 43758.5453) * 6.2832;',
        'float hr = sqrt(fract(sin(cyc * 39.346 + aSeed.y * 11.135) * 24634.6345)) * w.w;',
        // Not every ring is born each cycle: fewer in light rain.
        'float born = step(fract(sin(cyc * 3.17 + aSeed.y * 51.7) * 9183.1), uRain);',
        'transformed *= 0.012 + k * 0.07;',
        'transformed += vec3(w.x + cos(ha) * hr, w.y, w.z + sin(ha) * hr);',
        'vRing = born * (1.0 - k) * (1.0 - k);'
      ].join('\n'))
      .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(transformed, 1.0);\ngl_Position = projectionMatrix * mvPosition;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vRing;\nuniform vec3 uCol;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( uCol, opacity * vRing * 0.5 );')
  }
  ringMat.customProgramCacheKey = () => `rings${nWater}`
  const rings = new InstancedMesh(ringGeo, ringMat, NRING)
  rings.frustumCulled = false
  rings.renderOrder = 5
  rings.raycast = () => {}
  g.add(rings)

  const fwd = new Vector3(); const eye = new Vector3(); const wind = new Vector2()
  return {
    group: g,
    update (camera, now, wet) {
      time.value = now.time
      filming = now.px !== undefined
      camera.getWorldPosition(eye)
      camera.getWorldDirection(fwd)
      // The boxes grow with the eye's height over the ground, for the view from above.
      const up = clamp((eye.y + 1.4) / 14, 1, 12)
      // The air moves one way with a slow wander; the weather says how hard.
      const a = 0.52 + 0.25 * Math.sin(now.time * 0.013) + 0.1 * Math.sin(now.time * 0.051)
      wind.set(Math.cos(a), Math.sin(a))
      const ws = 0.3 + now.wind * 4.5
      AIR.dir.copy(wind); AIR.speed = ws
      const px = now.px ?? (PRECIP.h || (typeof window !== 'undefined' ? window.innerHeight * Math.min(window.devicePixelRatio || 1, 2) : 800))
      const pw = filming ? px * (camera as unknown as { aspect: number }).aspect : (PRECIP.w || (typeof window !== 'undefined' ? window.innerWidth * Math.min(window.devicePixelRatio || 1, 2) : 1280))
      // A point's size in pixels per unit at unit distance.
      const h = (camera as unknown as { projectionMatrix: { elements: number[] } }).projectionMatrix.elements[5] as number
      // The shutter, as a photographer of snow sets it: short enough that a flake is a flake, and the nearest smear a little.
      const shutter = 1 / 160
      for (const f of [snow, rain]) {
        f.u.uScale.value = h * 0.5 * px
        f.u.uPx.value.set(pw, px)
        f.u.uShutter.value = f === rain ? 1 / 60 : shutter
        f.u.uGust.value = 0.08 + now.wind * 0.9
        f.u.uShare.value = filming ? 1 : PRECIP.share
      }
      // Light snow is a few flakes, slower; heavy snow the whole field.
      snow.step(now.time, Math.pow(now.snow, 0.8), wind, ws, eye, fwd, up, 0.85 + 0.15 * now.snow)
      // Light rain is a few fine streaks; heavy, the whole field.
      live.a = px * 0.0035
      rain.step(now.time, Math.pow(now.rain, 1.25), wind, ws * 1.2, eye, fwd, up)
      // After dark the screens glow, warm.
      const night = 1 - smoothstep(0.06, 0.4, now.light)
      GLOW.setRGB(1.0, 0.66, 0.36).multiplyScalar(night * 1.8)
      // The eave drips while it rains and for a while after; the rain splashes round the eye.
      const l = 0.12 + 0.88 * now.light
      bitU.uScale.value = h * 0.5 * px
      stepBits(now.time, now.rain > 0.02 ? 0.8 + now.rain * 2.5 : clamp(wet - 0.25) * 0.8, now.rain * now.rain, 1 / 60)
      if (watersDirty) {
        watersDirty = false
        nWater = waters.length
        ringU.uWater.value = waters.slice()
        ringMat.needsUpdate = true
      }
      ringU.uRain.value = now.rain
      ringU.uCol.value.setRGB(0.85 * l, 0.88 * l, 0.92 * l)
      rings.visible = now.rain > 0.02 && nWater > 0
    },
    dispose () {
      for (const d of disposables) { d.dispose() }
      rings.dispose(); snow.dispose(); rain.dispose()
      releaseFlakeAtlas()
    }
  }
}
