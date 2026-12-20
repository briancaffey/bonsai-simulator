// The pond's water: what moves on it, what it reflects, and what it does to
// whatever is under it.
//
// What a clear garden pond looks like by day from standing height (from
// photographs of koi and garden ponds, from pond keepers' notes, and from the
// optics): a well-kept pond is clear enough to see the bottom at 75 cm (the
// trade's own test), tinted tea-green by tannin and algae. A person sees it
// as water by its edges and its surface, not by any colour of its own: a
// bright thread of meniscus where it meets each stone, a dark wet band just
// above, stones greener and darker below with algae on their tops; the bed's
// pebbles bent and swimming as ripples pass, nearer than they are; a moving
// net of sunlight on the bed and on the fish, sharp in the shallows; sparks
// of the sun on ripple facets on the sun's side; the sky's sheen growing
// across the far third, the bed fading under it; dark reflections of wall
// and trees with clouds between; floating leaves, each with its shadow on
// the bed a little apart; pollen and dust gathered in the lee. Photographers
// use a polariser to take the sheen off and see in: without one, the far
// water is mostly sky. Midday sun gives glare on the surface.
//
// A pond is nearly clear looking straight down and nearly a mirror at a
// grazing angle (Fresnel: about 2 % reflected head on, all of it along the
// surface). So the surface itself draws only what it reflects: the sky and
// the garden, by a mirror pass rendered small every second frame with a
// culled set of things (the sky, the wall, the bank and its stones, the
// lantern, the bridge, the trees nearby at their coarse level), and the
// place's environment map where the mirror has nothing or is turned off;
// and the sun's glints, which the sun's shadow puts out. Its opacity is the
// Fresnel term, so what is under it shows through by exactly the rest.
//
// What is under it (the bed, the stones, the fish) darkens and colours itself
// by the water it is seen through (`underwater`): absorbed along the way down
// for the light and up for the eye, red and blue taken first, so a garden
// pond's tea-green, and hazed toward the water's own colour by scattering.
// The bed's pattern is shifted by the slope of the surface (refraction), and
// the sun on it gathers into bright lines where the surface is curved
// (caustics from the same ripples).
//
// The surface moves by a small simulated height field over the pond (a wave
// equation on a grid of 6.5 cm cells, stepped at a fixed 60 Hz by the game's
// own clock, so a film comes out the same each time): fish rising, food,
// the trickle and the bigger raindrops disturb it; rings spread at the speed
// of real ripples, cross, are thrown back by the bank, and fade. The fine
// things the grid cannot hold are drawn in the shader: the wind's cat's-paws,
// which cross in gusts and leave the lee of the bank calm, and the small
// short-lived rings of rain with their crowns.
//
// Scale: a unit is 40 cm.

import {
  Mesh, MeshPhysicalMaterial, DataTexture, RedFormat, FloatType, LinearFilter, NearestFilter, ClampToEdgeWrapping,
  WebGLRenderTarget, HalfFloatType, MeshLambertMaterial, DoubleSide, InstancedMesh, InstancedBufferAttribute, PerspectiveCamera, Matrix4, Vector2, Vector3, Vector4, Plane, Color, Light,
  type BufferGeometry, type Camera, type Object3D, type Scene, type WebGLRenderer, type IUniform, type BoxGeometry, type MeshStandardMaterial
} from 'three'
// The mirror's size as a share of the picture's and how often it is drawn: the adaptive quality's (quality.ts).
import { MIRROR } from './quality'
import { makeRng, type Rng } from './rng'
import { GLSL_NOISE, type Shader } from './outdoor'
import { zoneAt } from './plan'

/** The layer the mirror pass sees: what is worth seeing in the water. */
export const REFLECT_LAYER = 3

/** Cell size of the height field, in units (6.5 cm). */
const CELL = 0.065
/** The speed of a ripple, units a second (about 34 cm/s, as rings from a fish spread). */
const WAVE_C = 0.85
/** The simulation's fixed step. */
const STEP = 1 / 60
/** How fast a ring dies away by itself (per second), and faster near the stony bank. */
const LOSS = 0.38
const EDGE_LOSS = 2.2
/** In the mirror, one leaf cluster in this many stands for them all. */
const LEAF_STRIDE = 6

/**
 * Water's colour, per unit of depth (40 cm): absorption (blue taken by the
 * tannin of a garden pond, red by the water itself, green least: a tea-green
 * tint), and scattering by what floats in it. Clear to the bottom at 57 cm,
 * a metre and more of visibility; a fish 30 cm down is greener and dimmer.
 */
const SIGMA_A = new Vector3(0.3, 0.12, 0.45)
const SIGMA_S = 0.3
/** The water's own colour lit from above (single scattering): a green haze. */
const BODY_ALBEDO = new Color(0.022, 0.034, 0.026)
/** The grid cannot hold ripples shorter than about 10 cm; the slopes it does hold are steepened by this much to stand for them. */
const SIM_TILT = 2.2

export interface WaterShape {
  /** Signed distance to the water's edge, negative over the water. */
  sdf (x: number, z: number): number
  /** The same in GLSL (`float pondSdf(vec2)`), with `float bedDepth(vec2)`. */
  glsl: string
  y: number
  /** Where the trickle falls. */
  fall: { x: number, z: number }
}

export interface PondWater {
  mesh: Mesh
  /** Uniforms for whatever lies under the water (`underwater`). */
  under: Record<string, IUniform>
  /** A mark in the surface: `amp` of displacement (units), over `r`, and if `hz`, oscillating for `dur` seconds. */
  poke (x: number, z: number, amp: number, r?: number, hz?: number, dur?: number): void
  /** The height of the surface above still water at a point. */
  heightAt (x: number, z: number): number
  /** Its slope (dh/dx, dh/dz). */
  slopeAt (x: number, z: number): [number, number]
  /** Rain falling (0..1), wind (0..1). */
  setWeather (rain: number, wind: number): void
  setSun (v: number): void
  /** Winter: the water is cold and still; nothing changes in the material but the wind's hold on it. */
  setCold (cold: boolean): void
  /** After dark: the lit screens of the house are worth seeing in the water. */
  setNight (night: boolean): void
  update (time: number, dt: number, sunDir: Vector3): void
  /** The wind's direction over the water, a unit vector in x, z. */
  wind (): [number, number]
  /** The mirror pass: on, or only the environment map (for the adaptive quality to pull). */
  reflections: boolean
  /** The things the mirror should also see, from the garden itself. */
  reflect (...objects: Object3D[]): void
  /** For the record: the mirror's target size, and the height field's. */
  stats (): { mirror: [number, number], grid: [number, number], cells: number, stepMs: number }
}

/** GLSL: the height field, sampled; `simGrad` its slope, `simLap` its curvature. */
const GLSL_SIM = [
  'uniform sampler2D uSim; uniform vec4 uSimBox; uniform float uSimH;',
  'float simH(vec2 p) { return texture2D(uSim, (p - uSimBox.xy) * uSimBox.zw).r; }',
  'vec2 simGrad(vec2 p) { vec2 e = vec2(uSimH, 0.0); return vec2(simH(p + e.xy) - simH(p - e.xy), simH(p + e.yx) - simH(p - e.yx)) / (2.0 * uSimH); }',
  'float simLap(vec2 p) { vec2 e = vec2(uSimH, 0.0); return (simH(p + e.xy) + simH(p - e.xy) + simH(p + e.yx) + simH(p - e.yx) - 4.0 * simH(p)) / (uSimH * uSimH); }'
].join('\n')

/** GLSL for a vertex under the water: the surface's slope over it, as far as it bends what is seen through it. */
const GLSL_BEND = [
  'uniform float uWaterY; uniform float uTime; uniform float uWind; uniform vec2 uWindDir;',
  GLSL_SIM,
  'vec2 uwBend(vec2 p) {',
  `  vec2 g = simGrad(p) * ${SIM_TILT.toFixed(2)};`,
  '  g += vec2(cos(dot(p, vec2(0.8, 0.6)) * 2.3 + uTime * 0.7), cos(dot(p, vec2(-0.5, 0.86)) * 3.1 + uTime * 0.9)) * 0.004;',
  // The wind's small waves, a slow shiver even when it is still.
  '  vec2 q = p * 5.0 - uWindDir * uTime * 1.3;',
  '  g += vec2(sin(q.x + 1.7 * sin(q.y * 0.7)), sin(q.y * 1.2 + 1.3 * sin(q.x * 0.8))) * (0.006 + 0.03 * uWind);',
  '  return g;',
  '}'
].join('\n')

/** GLSL for what lies under the water: absorption and haze toward the eye, refraction and caustics. */
const GLSL_UNDER = [
  'uniform float uWaterY; uniform vec3 uSigmaA; uniform float uSigmaS; uniform vec3 uBody; uniform vec3 uSunW; uniform float uTime; uniform float uWind; uniform vec2 uWindDir;',
  GLSL_SIM,
  // How far through the water the eye looks to reach a point, and the light to reach it from the sun.
  'float uwCosT(float c) { c = clamp(c, 0.02, 1.0); return sqrt(1.0 - (1.0 - c * c) / 1.7689); }',
  'vec3 uwSeen(vec3 c, vec3 P) {',
  '  float d = uWaterY - P.y;',
  '  if (d <= 0.0) return c;',
  '  vec3 V = normalize(cameraPosition - P);',
  '  float up = d / uwCosT(V.y);',
  '  float down = d / max(uwCosT(uSunW.y), 0.3);',
  '  float T = exp(-uSigmaS * up);',
  '  return c * exp(-uSigmaA * (up + down)) * T + uBody * (1.0 - T);',
  '}',
  // The sun through a moving surface: bright where the rings and the swell focus it, and the ever-moving net of the
  // small ripples, two layers drifting across each other; sharp in the shallows, broader and fainter in the deep.
  'float uwNet(vec2 cp, float t) {',
  '  return abs(sin(cp.x + sin(cp.y * 1.3 + t * 0.6) + t * 0.35) * sin(cp.y * 1.1 + sin(cp.x * 0.9 - t * 0.5)));',
  '}',
  'float uwCaustic(vec3 P) {',
  '  float d = uWaterY - P.y;',
  '  if (d <= 0.0) return 1.0;',
  `  float c = 1.0 - clamp(simLap(P.xz) * d * 0.9 * ${SIM_TILT.toFixed(2)}, -1.4, 0.75);`,
  '  float sharp = mix(12.0, 5.0, smoothstep(0.05, 1.2, d));',
  '  float a1 = uwNet(P.xz * 3.1 + uWindDir * uTime * 0.3, uTime * 0.9);',
  '  float a2 = uwNet(P.xz * 4.3 + vec2(3.7, 1.9) - uWindDir.yx * uTime * 0.22, uTime * 0.7 + 2.0);',
  '  float web = (pow(1.0 - a1, sharp) + pow(1.0 - a2, sharp)) * (0.7 + 0.8 * uWind) * smoothstep(0.0, 0.06, d) * mix(1.0, 0.5, smoothstep(0.3, 1.4, d));',
  '  return max(c, 0.0) * 0.82 + web * 1.0;',
  '}'
].join('\n')

/**
 * Let a standard material lie under the water: what is below the surface is
 * seen through it (absorbed, hazed), and lit through it (caustics). Wants the
 * `under` uniforms of the pond's water. `caustics` modulates the direct light.
 */
export function underwater (shader: Shader, under: Record<string, IUniform>, o: { caustics?: boolean } = {}) {
  Object.assign(shader.uniforms, under)
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vUWP;\n${GLSL_BEND}`)
    .replace('#include <project_vertex>', [
      '#include <project_vertex>',
      'vec4 uwp = vec4(transformed, 1.0);',
      '#ifdef USE_INSTANCING',
      'uwp = instanceMatrix * uwp;',
      '#endif',
      'vUWP = (modelMatrix * uwp).xyz;',
      // Seen through the surface, what is under it is nearer than it is (about by the index, 1.33) and swims as the
      // ripples pass over it; lit, shaded and coloured where it really is.
      '{',
      '  float uwd = uWaterY - vUWP.y;',
      '  if (uwd > 0.0) {',
      '    vec3 seen = vUWP + vec3(0.0, uwd * 0.25, 0.0);',
      '    seen.xz -= uwBend(vUWP.xz) * uwd * 0.7;',
      '    gl_Position = projectionMatrix * viewMatrix * vec4(seen, 1.0);',
      '  }',
      '}'
    ].join('\n'))
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vUWP;\n${GLSL_UNDER}`)
    .replace('#include <opaque_fragment>', 'outgoingLight = uwSeen(outgoingLight, vUWP);\n#include <opaque_fragment>')
  if (o.caustics) {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= uwCaustic(vUWP);')
  }
}

export function buildPondWater (shape: WaterShape, geo: BufferGeometry, keep: <T extends { dispose(): void }>(x: T) => T, seed: number): PondWater {
  const r: Rng = makeRng(seed)

  // ------------------------------------------------------------ the height field
  // Over the pond's bounding box, a cell's margin round it.
  let bx0 = Infinity; let bz0 = Infinity; let bx1 = -Infinity; let bz1 = -Infinity
  for (let x = -16; x <= 20; x += 0.1) {
    for (let z = 6; z <= 24; z += 0.1) {
      if (shape.sdf(x, z) < 0) { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); bz0 = Math.min(bz0, z); bz1 = Math.max(bz1, z) }
    }
  }
  bx0 -= CELL * 3; bz0 -= CELL * 3; bx1 += CELL * 3; bz1 += CELL * 3
  const NX = Math.ceil((bx1 - bx0) / CELL); const NZ = Math.ceil((bz1 - bz0) / CELL)
  const NN = NX * NZ
  let cur = new Float32Array(NN); let prev = new Float32Array(NN)
  const cx = (i: number) => bx0 + (i + 0.5) * CELL
  const cz = (j: number) => bz0 + (j + 0.5) * CELL
  // The water cells, each with its four neighbours (itself where a neighbour is bank: the bank reflects as a wall does) and its loss.
  const water: number[] = []
  const sdfAt = new Float32Array(NN)
  for (let j = 0; j < NZ; j++) { for (let i = 0; i < NX; i++) { const k = j * NX + i; sdfAt[k] = shape.sdf(cx(i), cz(j)); if (sdfAt[k] < -0.01) { water.push(k) } } }
  const cells = Int32Array.from(water)
  const wet = new Uint8Array(NN)
  for (const k of cells) { wet[k] = 1 }
  const nb = new Int32Array(cells.length * 4)
  const damp = new Float32Array(cells.length)
  cells.forEach((k, n) => {
    const i = k % NX; const j = (k - i) / NX
    const ns = [i > 0 ? k - 1 : k, i < NX - 1 ? k + 1 : k, j > 0 ? k - NX : k, j < NZ - 1 ? k + NX : k]
    ns.forEach((m, q) => { nb[n * 4 + q] = wet[m] ? m : k })
    const edge = Math.max(0, Math.min(1, 1 + (sdfAt[k] as number) / 0.35))
    damp[n] = Math.exp(-(LOSS + EDGE_LOSS * edge * edge) * STEP)
  })
  const K = (WAVE_C * STEP / CELL) ** 2
  const simTex = keep(new DataTexture(cur, NX, NZ, RedFormat, FloatType))
  simTex.wrapS = simTex.wrapT = ClampToEdgeWrapping
  simTex.magFilter = simTex.minFilter = NearestFilter
  simTex.generateMipmaps = false
  simTex.needsUpdate = true

  /** Disturbances that go on for a while: a fish mouthing, a crumb rocking. */
  const sources: Array<{ x: number, z: number, amp: number, r: number, hz: number, t: number, dur: number }> = []
  const stamp = (x: number, z: number, amp: number, rad: number) => {
    const reach = rad * 2.5
    const i0 = Math.max(0, Math.floor((x - reach - bx0) / CELL)); const i1 = Math.min(NX - 1, Math.ceil((x + reach - bx0) / CELL))
    const j0 = Math.max(0, Math.floor((z - reach - bz0) / CELL)); const j1 = Math.min(NZ - 1, Math.ceil((z + reach - bz0) / CELL))
    const k2 = 1 / (rad * rad)
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const k = j * NX + i
        if (!wet[k]) { continue }
        const dx = cx(i) - x; const dz = cz(j) - z
        cur[k] = (cur[k] as number) + amp * Math.exp(-(dx * dx + dz * dz) * k2)
      }
    }
  }
  let stepMs = 0
  const simStep = (t: number) => {
    for (let s = sources.length - 1; s >= 0; s--) {
      const o = sources[s] as typeof sources[number]
      const a = (t - o.t) / o.dur
      if (a >= 1) { sources.splice(s, 1); continue }
      if (a < 0) { continue }
      stamp(o.x, o.z, o.amp * Math.sin((t - o.t) * o.hz * Math.PI * 2) * Math.sin(Math.PI * a) * STEP * 8, o.r)
    }
    const c = cur; const p = prev
    for (let n = 0; n < cells.length; n++) {
      const k = cells[n] as number
      const v = c[k] as number
      const q = n * 4
      const lap = (c[nb[q] as number] as number) + (c[nb[q + 1] as number] as number) + (c[nb[q + 2] as number] as number) + (c[nb[q + 3] as number] as number) - 4 * v
      p[k] = (2 * v - (p[k] as number) + K * lap) * (damp[n] as number)
    }
    prev = c; cur = p
  }

  // ------------------------------------------------------------ the surface
  const reflU = { value: null as unknown as WebGLRenderTarget['texture'] | null }
  const reflMat = { value: new Matrix4() }
  const reflOn = { value: 0 }
  const uTime = { value: 0 }
  const uRain = { value: 0 }
  const uWind = { value: 0.3 }
  const uWindDir = { value: new Vector2(0.6, 0.8) }
  const simU = {
    uSim: { value: simTex },
    uSimBox: { value: new Vector4(bx0, bz0, 1 / (NX * CELL), 1 / (NZ * CELL)) },
    uSimH: { value: CELL }
  }
  const sunW = { value: new Vector3(0, 1, 0) }
  const body = { value: new Color() }
  const under: Record<string, IUniform> = {
    ...simU, uTime, uWind, uWindDir,
    uWaterY: { value: shape.y }, uSigmaA: { value: SIGMA_A.clone() }, uSigmaS: { value: SIGMA_S }, uBody: body, uSunW: sunW
  }

  const mat = keep(new MeshPhysicalMaterial({ color: '#000000', roughness: 0.045, metalness: 0, ior: 1.333, transparent: true, premultipliedAlpha: true, depthWrite: true }))
  mat.customProgramCacheKey = () => 'pondWater'
  mat.onBeforeCompile = (sh: Shader) => {
    Object.assign(sh.uniforms, simU, { uTime, uRain, uWind, uWindDir, uRefl: reflU, uReflMat: reflMat, uReflOn: reflOn, uSigmaS: under.uSigmaS })
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', [
        '#include <common>',
        'varying vec3 vWP;',
        'uniform float uTime; uniform float uRain; uniform float uWind; uniform vec2 uWindDir; uniform float uSigmaS;',
        'uniform sampler2D uRefl; uniform mat4 uReflMat; uniform float uReflOn;',
        GLSL_NOISE,
        GLSL_SIM,
        shape.glsl,
        // The wind: gusts that cross the water downwind, and in them fine ripples running with it; calm in the lee of the bank.
        'vec2 windGrad(vec2 p, out float gust) {',
        '  vec2 d = uWindDir; vec2 s = vec2(-d.y, d.x);',
        '  vec2 q = p - d * uTime * 1.1;',
        '  float n = vnoise(q * 0.42) * 0.62 + vnoise(q * 1.15 + 3.1) * 0.38;',
        '  float lee = smoothstep(0.2, -1.6, pondSdf(p - d * 1.3));',
        '  gust = smoothstep(0.62 - 0.3 * uWind, 0.9, n) * uWind * mix(0.25, 1.0, lee);',
        '  vec2 g = vec2(0.0);',
        '  for (int i = 0; i < 5; i++) {',
        '    float fi = float(i);',
        '    float a = (fi - 2.0) * 0.33 + 0.12 * sin(fi * 7.1);',
        '    vec2 k = d * cos(a) + s * sin(a);',
        '    float L = 0.06 + 0.035 * fi;',
        '    float w = 6.2831853 / L;',
        // Capillary-gravity ripples of a few centimetres run at about 25 cm/s.
        '    float ph = dot(p, k) * w - uTime * w * 0.6 + fi * 1.7;',
        '    float m = 0.4 + 0.6 * vnoise(p * (2.5 + fi) + fi * 9.3);',
        '    g += k * cos(ph) * m * 0.05;',
        '  }',
        '  return g * gust;',
        '}',
        // Rain: many small rings, each a short life, with a crown of spray at its start.
        'vec2 rainGrad(vec2 p, out float crown) {',
        '  crown = 0.0;',
        '  vec2 g = vec2(0.0);',
        '  if (uRain < 0.01) return g;',
        '  for (int L = 0; L < 2; L++) {',
        '    float cell = 0.26;',
        '    vec2 o = float(L) * vec2(0.37, 0.61);',
        '    vec2 ci = floor(p / cell + o);',
        '    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {',
        '      vec2 c = ci + vec2(float(i), float(j));',
        '      float h1 = hash2(c + float(L) * 13.1); float h2 = hash2(c * 1.7 + 7.7); float h3 = hash2(c * 0.9 - 3.3 + float(L));',
        '      float period = 0.55 + 0.5 * h3;',
        '      float k = floor(uTime / period + h2);',
        '      if (hash2(c + k * 0.173) > uRain * 0.85 + 0.05) continue;',
        '      float life = fract(uTime / period + h2) * period;',
        '      vec2 at = (c - o + 0.15 + 0.7 * vec2(hash2(c + k), hash2(c - k * 1.3))) * cell;',
        '      vec2 dv = p - at; float rr = length(dv);',
        '      float x = rr - life * 0.32;',
        '      float env = exp(-life * 6.0) * smoothstep(0.0, 0.03, life) * (0.6 + 0.6 * h1);',
        '      g += dv / max(rr, 1e-4) * cos(x * 70.0) * exp(-x * x * 900.0) * env * 0.5;',
        '      crown += exp(-life * 40.0) * exp(-rr * rr * 9000.0) * (0.5 + h1);',
        '    }',
        '  }',
        '  return g;',
        '}',
        'float pondF = 0.0; float pondCrown = 0.0; float pondHaze = 0.0; vec2 pondBend = vec2(0.0); float pondSheen = 0.0; float pondFilm = 0.0; vec3 pondRad = vec3(0.0);'
      ].join('\n'))
      .replace('#include <normal_fragment_maps>', [
        'vec2 wp = vWP.xz;',
        'float gust; float crown;',
        `vec2 slope = simGrad(wp) * ${SIM_TILT.toFixed(2)};`,
        // Still water is never quite still: a breath of long, low swell, and over it a faint wandering shiver.
        'slope += vec2(cos(dot(wp, vec2(0.8, 0.6)) * 2.3 + uTime * 0.7), cos(dot(wp, vec2(-0.5, 0.86)) * 3.1 + uTime * 0.9)) * 0.004;',
        'vec2 mq = wp * 2.3 + vec2(uTime * 0.05, -uTime * 0.04);',
        'float m0 = vnoise(mq);',
        'slope += vec2(vnoise(mq + vec2(0.05, 0.0)) - m0, vnoise(mq + vec2(0.0, 0.05)) - m0) * 0.09;',
        // What is big enough to move the reflection about; the wind's ripples and the rain's are finer than the eye
        // resolves across the pond, and blur it instead (below).
        'pondBend = slope;',
        'slope += windGrad(wp, gust) + rainGrad(wp, crown);',
        'vec3 Nw = normalize(vec3(-slope.x, 1.0, -slope.y));',
        'normal = normalize((viewMatrix * vec4(Nw, 0.0)).xyz);',
        'pondCrown = crown;',
        // Gusts roughen it a little: the sky in them is blurred.
        'roughnessFactor = min(1.0, roughnessFactor + gust * 0.12 + uRain * 0.05);',
        'vec3 Vw = normalize(cameraPosition - vWP);',
        'float cv = max(dot(Nw, Vw), 0.0);',
        'pondF = 0.02 + 0.98 * pow(1.0 - cv, 5.0);',
        // Seen at a slant, the small waves turn more of their faces toward the eye than away: the water's reflectance, taken
        // over them, is higher than a flat surface's, and grows with distance (the sky's sheen over the far water).
        'float cvs = max(dot(normalize(vec3(-pondBend.x, 1.0, -pondBend.y)), Vw), 0.0);',
        'pondSheen = max(0.02 + 0.98 * pow(1.0 - cvs * 0.82, 5.0) - pondF, 0.0) + gust * 0.35;',
        // A film of dust and pollen in the lee of the bank, where the wind leaves it: dulls the water, a little paler.
        'pondFilm = smoothstep(-1.4, -0.15, pondSdf(wp + uWindDir * 0.9)) * smoothstep(0.3, 0.75, vnoise(wp * 1.7)) * 0.6;',
        'pondSheen += pondFilm * 0.08;',
        'roughnessFactor = min(1.0, roughnessFactor + pondFilm * 0.25);',
        'pondHaze = smoothstep(0.0, 0.015, bedDepth(wp));',
        // Facets too small to see one by one, always there: on the sun's side they break its image into sparks (the sun's own
        // highlight only; what the water reflects and lets through goes by the waves the eye resolves).
        'vec2 fq = wp * 11.0 + vec2(uTime * 0.9, uTime * 0.6);',
        'vec2 fine = vec2(sin(fq.x + 2.0 * sin(fq.y * 0.63)), sin(fq.y * 1.17 + 2.0 * sin(fq.x * 0.71))) * (0.03 + 0.05 * uWind) * smoothstep(0.35, 0.8, vnoise(wp * 0.9 + uTime * 0.05));',
        'normal = normalize((viewMatrix * vec4(normalize(vec3(-slope.x - fine.x, 1.0, -slope.y - fine.y)), 0.0)).xyz);'
      ].join('\n'))
      .replace('#include <lights_fragment_maps>', [
        '#include <lights_fragment_maps>',
        // The mirror: what it caught, where it caught anything; the environment map elsewhere.
        'vec3 envR = radiance;',
        'if (uReflOn > 0.5) {',
        // A facet tilted by s turns the reflected ray by 2s: seen from the eye, the image moves by about 2s times the distance
        // across the line of sight, and by that over the sine of the grazing angle along it: at a low angle every ripple
        // draws the reflection out toward the eye in streaks.
        '  vec3 toP = vWP - cameraPosition; float D = length(toP);',
        '  vec2 vh = normalize(toP.xz + vec2(1e-5));',
        '  float graze = max(abs(toP.y) / D, 0.25);',
        '  float al = dot(pondBend, vh);',
        '  vec2 off = 2.0 * D * (pondBend - al * vh + vh * al / graze);',
        '  off *= min(1.0, 0.9 / max(length(off), 1e-4));',
        '  vec4 rp = uReflMat * vec4(vWP.x + off.x, vWP.y, vWP.z + off.y, 1.0);',
        '  vec4 m = texture2DProj(uRefl, rp);',
        '  radiance = mix(radiance, m.rgb, m.a * step(0.0, rp.w));',
        '}',
        // In a gust the little facets face every way: the patch shows the sky at large more than any one thing in it.
        'radiance = mix(radiance, envR, clamp(gust * 0.6, 0.0, 0.4));',
        'pondRad = mix(radiance, envR, 0.35);'
      ].join('\n'))
      .replace('#include <opaque_fragment>', [
        // Only what it reflects, and what the eye sees through it by the rest: the bed and the fish draw themselves, seen through water.
        'float pondA = clamp((pondF + pondSheen) * pondHaze + pondCrown * 0.6, 0.0, 1.0);',
        'vec3 pondC = outgoingLight + pondRad * pondSheen * pondHaze + vec3(0.8, 0.82, 0.85) * pondCrown * 0.6 * (ambientLightColor + 0.2);',
        'outgoingLight = pondC / max(pondA, 1e-3);',
        'diffuseColor.a = pondA;',
        '#include <opaque_fragment>'
      ].join('\n'))
  }
  const mesh = new Mesh(geo, mat)
  mesh.position.y = shape.y
  mesh.renderOrder = -1

  // ------------------------------------------------------------ the mirror
  const mirror = keep(new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: true }))
  mirror.texture.generateMipmaps = false
  reflU.value = mirror.texture
  const vcam = new PerspectiveCamera()
  vcam.layers.set(REFLECT_LAYER)
  const plane = new Plane(); const clip = new Vector4(); const qv = new Vector4()
  const camPos = new Vector3(); const rot = new Matrix4(); const look = new Vector3(); const target = new Vector3(); const view = new Vector3()
  const N = new Vector3(0, 1, 0); const onPlane = new Vector3(0, shape.y, 0)
  const size = new Vector2(); const clearC = new Color()
  let frame = 0; let drawnAt = -1; let valid = false; let busy = false
  /** Things from elsewhere in the scene worth seeing in the water, found once (and again after a season changes the trees). */
  let found = false
  const own: Object3D[] = []
  /** Garden trees, by stand-ins drawn only in the mirror. */
  const screens: Mesh[] = []
  let night = false
  const trees: Array<{ group: Object3D, wood: Mesh, src: InstancedMesh | null, crown: InstancedMesh | null, version: number }> = []
  const woodMat = keep(new MeshLambertMaterial({ color: '#5a4a3c' }))
  const leafMat = keep(new MeshLambertMaterial({ alphaTest: 0.42, side: DoubleSide }))
  // Each card stands for six: larger.
  leafMat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed *= 2.0;') }
  leafMat.customProgramCacheKey = () => 'pondMirrorLeaf'
  /** A tree's leaves as the eye sees them (not the copy drawn only for the sun's shadow). */
  const leavesOf = (g: Object3D) => (g.children.find(c => (c as InstancedMesh).isInstancedMesh && c.layers.isEnabled(0) && !c.userData.mirrorOnly && !!(c as InstancedMesh).geometry.getAttribute('aLoS')) ?? null) as InstancedMesh | null
  /** Keep the stand-ins in step with their trees: the season's leaves, their colours, whether they show. */
  const syncTrees = () => {
    for (const t of trees) {
      const now = leavesOf(t.group)
      if (now !== t.src) { t.src = now; t.version = -1 }
      const src = t.src; const crown = t.crown
      t.wood.visible = t.group.visible
      if (!src || !crown) { continue }
      const mt = (src.material as MeshStandardMaterial)
      if (leafMat.map !== mt.map) { leafMat.map = mt.map; leafMat.needsUpdate = true }
      crown.visible = t.group.visible && src.visible && src.instanceMatrix.count > 0
      if (t.version === src.instanceMatrix.version) { continue }
      t.version = src.instanceMatrix.version
      const a = src.instanceMatrix.array; const b = crown.instanceMatrix.array
      const ca = src.instanceColor?.array; const cb = crown.instanceColor?.array
      let n = 0
      for (let k = 0; k < src.instanceMatrix.count && n < crown.instanceMatrix.count; k += LEAF_STRIDE, n++) {
        for (let e = 0; e < 16; e++) { b[n * 16 + e] = a[k * 16 + e] as number }
        if (ca && cb) { for (let e = 0; e < 3; e++) { cb[n * 3 + e] = ca[k * 3 + e] as number } }
      }
      crown.count = n
      crown.instanceMatrix.needsUpdate = true
      if (crown.instanceColor) { crown.instanceColor.needsUpdate = true }
    }
  }
  const tag = (o: Object3D) => o.traverse(c => c.layers.enable(REFLECT_LAYER))
  const find = (scene: Scene) => {
    found = true
    scene.traverse((o) => {
      if (o instanceof Light) { o.layers.enable(REFLECT_LAYER); return }
      const info = o.userData.info as string | undefined
      if (!info) { return }
      if (info === 'sky' && (o as Mesh).isMesh) { o.layers.enable(REFLECT_LAYER); return }
      // The house's west screens, facing the garden: in the water only after dark, when they glow and the house round them does not show.
      if (info === 'shoji' && o.getWorldPosition(new Vector3()).z > 4) {
        o.traverse((c) => { if ((c as Mesh).isMesh && !screens.includes(c as Mesh)) { screens.push(c as Mesh) } })
        return
      }
      if (info === 'gardenwall') {
        // Of the plot walls only the far west run, across the water from the house, and its posts.
        o.traverse((c) => {
          const m = c as Mesh
          if (!m.isMesh) { return }
          if ((m as InstancedMesh).isInstancedMesh) {
            // The posts: the batch of boxes two high.
            const im = m as InstancedMesh
            if ((im.geometry as BoxGeometry).parameters?.height !== 2) { return }
            im.computeBoundingSphere()
            if ((im.boundingSphere?.center.clone().applyMatrix4(im.matrixWorld).z ?? 0) > 7) { im.layers.enable(REFLECT_LAYER) }
            return
          }
          m.geometry.computeBoundingSphere()
          const at = m.geometry.boundingSphere?.center.clone().applyMatrix4(m.matrixWorld)
          if (at && at.z > 18) { m.layers.enable(REFLECT_LAYER) }
        })
        return
      }
      // The garden's own maple, nearest the water and the only tree over it: a stand-in of its own, drawn only in the
      // mirror (the coarse wood, a sixth of the leaf clusters larger, plain matte materials), so its own materials are left alone.
      if (info === 'momiji' && !(o as Mesh).isMesh && o.children.length && Math.abs(o.position.x - 10.75) < 2 && Math.abs(o.position.z - 10.45) < 2 && !trees.some(t => t.group === o)) {
        const meshes = o.children.filter((c): c is Mesh => (c as Mesh).isMesh && !(c as InstancedMesh).isInstancedMesh && !c.userData.mirrorOnly)
        const leaves = leavesOf(o)
        if (meshes.length !== 2) { return }
        const tri = (m: Mesh) => m.geometry.index?.count ?? 0
        const lo = meshes.sort((a, b) => tri(a) - tri(b))[0] as Mesh
        const wood = new Mesh(lo.geometry, woodMat)
        wood.matrixAutoUpdate = false; wood.matrix.copy(lo.matrix)
        let crown: InstancedMesh | null = null
        if (leaves) {
          crown = new InstancedMesh(leaves.geometry, leafMat, Math.ceil(leaves.instanceMatrix.count / LEAF_STRIDE))
          crown.matrixAutoUpdate = false; crown.matrix.copy(leaves.matrix)
          crown.frustumCulled = false
          if (leaves.instanceColor) { crown.instanceColor = new InstancedBufferAttribute(new Float32Array(crown.count * 3), 3) }
        }
        for (const m of [wood, crown]) {
          if (!m) { continue }
          m.layers.set(REFLECT_LAYER); m.userData.mirrorOnly = true
          o.add(m)
        }
        trees.push({ group: o, wood, src: leaves, crown, version: -1 })
      }
    })
    for (const o of own) { tag(o) }
  }

  const reflectNow = (renderer: WebGLRenderer, scene: Scene, camera: Camera) => {
    if (!found) { find(scene) }
    const cam = camera as PerspectiveCamera
    camPos.setFromMatrixPosition(cam.matrixWorld)
    view.subVectors(onPlane.set(camPos.x, shape.y, camPos.z), camPos)
    if (view.dot(N) > 0) { return false }
    view.reflect(N).negate().add(onPlane)
    rot.extractRotation(cam.matrixWorld)
    look.set(0, 0, -1).applyMatrix4(rot).add(camPos)
    target.subVectors(onPlane, look).reflect(N).negate().add(onPlane)
    vcam.position.copy(view)
    vcam.up.set(0, 1, 0).applyMatrix4(rot).reflect(N)
    vcam.lookAt(target)
    vcam.near = cam.near; vcam.far = cam.far
    vcam.updateMatrixWorld()
    vcam.projectionMatrix.copy(cam.projectionMatrix)
    reflMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse)
    // An oblique near plane at the water, so nothing below it is drawn in the mirror.
    plane.setFromNormalAndCoplanarPoint(N, onPlane).applyMatrix4(vcam.matrixWorldInverse)
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant)
    const e = vcam.projectionMatrix.elements
    qv.set((Math.sign(clip.x) + (e[8] as number)) / (e[0] as number), (Math.sign(clip.y) + (e[9] as number)) / (e[5] as number), -1, (1 + (e[10] as number)) / (e[14] as number))
    clip.multiplyScalar(2 / clip.dot(qv))
    e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1 - 0.003; e[14] = clip.w
    vcam.projectionMatrixInverse.copy(vcam.projectionMatrix).invert()

    // The size: a share of whatever the picture is being drawn into.
    const into = renderer.getRenderTarget()
    if (into) { size.set(into.width, into.height) } else { renderer.getDrawingBufferSize(size) }
    const w = Math.max(64, Math.round(size.x * MIRROR.scale)); const h = Math.max(64, Math.round(size.y * MIRROR.scale))
    if (mirror.width !== w || mirror.height !== h) { mirror.setSize(w, h) }

    // Everything as it was, after: target, clear colour, background, shadows.
    const face = renderer.getActiveCubeFace(); const mip = renderer.getActiveMipmapLevel()
    renderer.getClearColor(clearC); const clearA = renderer.getClearAlpha()
    const bg = scene.background
    const auto = renderer.shadowMap.autoUpdate; const need = renderer.shadowMap.needsUpdate
    syncTrees()
    for (const m of screens) { if (night) { m.layers.enable(REFLECT_LAYER) } else { m.layers.disable(REFLECT_LAYER) } }
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false
    scene.background = null
    renderer.setClearColor(0x000000, 0)
    renderer.setRenderTarget(mirror)
    renderer.state.buffers.depth.setMask(true)
    renderer.clear()
    busy = true
    renderer.render(scene, vcam)
    busy = false
    renderer.setRenderTarget(into, face, mip)
    renderer.setClearColor(clearC, clearA)
    scene.background = bg
    renderer.shadowMap.autoUpdate = auto; renderer.shadowMap.needsUpdate = need
    return true
  }

  let reflections = true
  let checked = false
  mesh.onBeforeRender = (renderer, scene, camera) => {
    if (busy) { return }
    if (!checked) {
      // A linear filter for the height field where the card can (most can); else it is read cell by cell.
      checked = true
      if (renderer.extensions.has('OES_texture_float_linear')) { simTex.magFilter = simTex.minFilter = LinearFilter; simTex.needsUpdate = true }
    }
    const p = camera.position
    // Not from inside a room (the pond seen through doors is lit by the place's environment alone), not for a cube camera.
    const inside = p.y < 4.6 && ['zashiki', 'chanoma', 'genkan', 'daidokoro'].includes(zoneAt(p.x, p.z, 'west'))
    if (!reflections || MIRROR.scale <= 0 || inside || camera.parent?.type === 'CubeCamera' || !(camera as PerspectiveCamera).isPerspectiveCamera) { reflOn.value = 0; return }
    if (drawnAt === frame) { return }
    // Every second frame; the matrix it was taken with goes with it, so the picture in the water stays put between.
    if (valid && frame - drawnAt < MIRROR.every) { return }
    drawnAt = frame
    valid = reflectNow(renderer, scene, camera)
    reflOn.value = valid ? 1 : 0
  }

  // ------------------------------------------------------------ the day
  let acc = 0; let simT = 0
  let rain = 0; let windAmt = 0.3; let cold = false
  let sun = 1
  /** The wind's heading over the garden: from the north-west, wandering slowly. */
  const windHeading = (t: number) => 0.9 + 0.5 * Math.sin(t * 0.013) + 0.2 * Math.sin(t * 0.047 + 1)
  const area = cells.length * CELL * CELL
  let trickleNext = 0
  return {
    mesh,
    under,
    poke (x, z, amp, rad = 0.08, hz = 0, dur = 0) {
      if (hz > 0 && dur > 0) { sources.push({ x, z, amp, r: rad, hz, t: simT, dur }) } else { stamp(x, z, amp, rad) }
    },
    heightAt (x, z) {
      const i = Math.floor((x - bx0) / CELL); const j = Math.floor((z - bz0) / CELL)
      if (i < 0 || j < 0 || i >= NX || j >= NZ) { return 0 }
      return cur[j * NX + i] as number
    },
    slopeAt (x, z) {
      const i = Math.floor((x - bx0) / CELL); const j = Math.floor((z - bz0) / CELL)
      if (i < 1 || j < 1 || i >= NX - 1 || j >= NZ - 1) { return [0, 0] }
      const k = j * NX + i
      return [((cur[k + 1] as number) - (cur[k - 1] as number)) / (2 * CELL), ((cur[k + NX] as number) - (cur[k - NX] as number)) / (2 * CELL)]
    },
    setWeather (rn, wn) { rain = rn; windAmt = wn },
    setSun (v) { sun = v },
    setCold (c) { cold = c },
    setNight (n) { night = n },
    wind () { const a = windHeading(uTime.value); return [Math.sin(a), Math.cos(a)] },
    get reflections () { return reflections },
    set reflections (on: boolean) { reflections = on; if (!on) { reflOn.value = 0 } },
    reflect (...objects) { own.push(...objects); for (const o of objects) { tag(o) } found = false },
    stats: () => ({ mirror: [mirror.width, mirror.height], grid: [NX, NZ], cells: cells.length, stepMs }),
    update (time, dt, sunDir) {
      frame++
      uTime.value = time
      sunW.value.copy(sunDir)
      const a = windHeading(time)
      uWindDir.value.set(Math.sin(a), Math.cos(a))
      uWind.value = windAmt * (cold ? 0.35 : 1)
      uRain.value = rain
      // The water's own colour, lit by the sky and the sun from above (single scattering, the light already part-absorbed).
      const light = 0.12 + 1.6 * sun * Math.max(0.15, sunDir.y)
      body.value.copy(BODY_ALBEDO).multiplyScalar(light * (sun > 0.05 ? 1 : 0.4))
      // The surface, at its fixed rate; never more than a few steps behind (a long pause is not caught up).
      acc = Math.min(acc + dt, STEP * 4)
      const t0 = performance.now()
      let stepped = false
      while (acc >= STEP) {
        acc -= STEP; simT += STEP; stepped = true
        // The bigger drops of rain, that the grid can hold; the small ones are in the shader.
        let drops = rain * area * 0.5 * STEP
        while (drops > 0) {
          if (r() < drops) {
            for (let k = 0; k < 8; k++) {
              const n = cells[Math.floor(r() * cells.length)] as number
              const i = n % NX; const j = (n - i) / NX
              if ((sdfAt[n] as number) < -0.1) { stamp(cx(i), cz(j), -0.0035 * (0.5 + r()), 0.05); break }
            }
          }
          drops -= 1
        }
        // The trickle: a thread of water, every drop of it a small ring.
        if (simT >= trickleNext) {
          trickleNext = simT + 0.06 + r() * 0.1
          stamp(shape.fall.x + (r() - 0.5) * 0.05, shape.fall.z + (r() - 0.5) * 0.05, -0.0016 * (0.6 + r()), 0.05)
        }
        simStep(simT)
      }
      if (stepped) {
        simTex.image.data = cur
        simTex.needsUpdate = true
      }
      stepMs = stepMs * 0.95 + (performance.now() - t0) * 0.05
    }
  }
}
