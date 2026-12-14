// Nature's variation, part two: where water goes. Masks computed from the
// geometry (not painted) and a small shader chunk that turns them into
// surface: darker where dirt runs, greener where water stays, smoother and
// paler where hands, feet and wind have worn the edges, silver where the sun
// and rain have bleached the top and the south face.
//
// The chunk knows nothing of textures: it works on whatever diffuse colour
// and roughness the material has already arrived at, after its own maps. So
// the shelf of surfaces (surfaces.ts) calls `weatherChunk(shader, opts)` from
// inside its own onBeforeCompile, and anything else calls `applyWeather`.
//
// ## The attributes
//
// Per vertex, optional, `weather` (vec4, each 0..1):
//   x  dirt      grime the geometry knows of (under a drip line, in a joint)
//   y  damp      how long water stays here: a crevice, the foot of a stone,
//                the lap under the next tile. Moss and lichen grow on damp.
//   z  wear      exposure of an edge or a place feet and hands go
//   w  exposure  open sky above: 1 in the open, 0 under an eave. Rain
//                streaks and sun-bleach need it; without the attribute it is 1.
// Per instance, optional, `iWeather` (vec4): added to the above, so one
// stone of a family can be dirtier than its neighbours (range -1..1).
// Per instance, optional, `iVary` (vec4):
//   xy  texture offset in UV units, so no two boards show the same figure
//   z   roughness offset (-0.3..0.3)
//   w   age, 0..1: scales the whole weathering of that piece
// Per instance, optional, `iShape` (vec4), with opts.shape:
//   'board': x cup (units; + lifts the edges), y twist (radians, end to end),
//            z bow (units; + sags the middle), w unused. Local frame: length
//            along z, width along x, thickness along y; `shapeHalf` is the
//            shared geometry's half size.
//   'lump':  x amplitude (units), yzw a seed offset: each instance of one
//            stone geometry swells differently, so forty stones from two
//            shapes do not read as clones.
//
// From the world the chunk adds what orientation decides: splash-back on
// the bottom 30 cm of a vertical face, rain streaks down vertical faces,
// moss favouring up- and north-facing damp (+x is north here), bleach
// favouring the top and the south. The ground height is a uniform.

import { BufferAttribute, Color, Vector3, type BufferGeometry, type Material, type WebGLProgramParametersWithUniforms, type IUniform } from 'three'

export const WEATHER = 'weather'
export const I_WEATHER = 'iWeather'
export const I_VARY = 'iVary'
export const I_SHAPE = 'iShape'

export interface WeatherLook {
  /** Strength of each effect, 0..1 (defaults in brackets). Dirt (0.6). */
  dirt?: number
  /** Moss and lichen (0.7). */
  moss?: number
  /** Wear (0.6). */
  wear?: number
  /** Sun-bleach (0.5). */
  bleach?: number
  /** Splash-back from the ground on vertical faces, bottom 30 cm (0.6). */
  splash?: number
  /** Rain streaks down open vertical faces (0.4). */
  streak?: number
  /** Damp rising at the foot, from the ground (0.5): stones in moss want it, stepping stones do not. */
  foot?: number
  /** Worn edges go pale (+1: abraded stone, weathered wood) or dark (-1: handled and polished) (0.6). */
  wearTone?: number
  dirtColor?: Color | string
  mossColor?: Color | string
  lichenColor?: Color | string
  /** World height of the ground (y). */
  ground?: number
}

export interface WeatherOpts extends WeatherLook {
  /** The geometry has a `weather` attribute. */
  vertex?: boolean
  /** The InstancedMesh has `iWeather`. */
  instance?: boolean
  /** The InstancedMesh has `iVary`. */
  vary?: boolean
  /** Per-instance shape from `iShape`. */
  shape?: 'board' | 'lump' | null
  /** Half size of the shared geometry, for shape 'board'. */
  shapeHalf?: [number, number, number]
}

/** Shared by every weathered material: 1 shows the masks as colour (dirt red, moss green, bleach blue, wear white). */
export const weatherDebug: IUniform<number> = { value: 0 }

export interface WeatherUniforms {
  wAmount: IUniform<number[]>
  wTerms: IUniform<number[]>
  wDirt: IUniform<Color>
  wMoss: IUniform<Color>
  wLichen: IUniform<Color>
  wGround: IUniform<number>
  wNorth: IUniform<Vector3>
  wHalf: IUniform<Vector3>
  wDebug: IUniform<number>
}

/** The uniforms for one look; keep and change them live if wanted. */
export function weatherUniforms (o: WeatherOpts = {}): WeatherUniforms {
  return {
    wAmount: { value: [o.dirt ?? 0.6, o.moss ?? 0.7, o.wear ?? 0.6, o.bleach ?? 0.5] },
    wTerms: { value: [o.splash ?? 0.6, o.streak ?? 0.4, o.foot ?? 0.5, o.wearTone ?? 0.6] },
    wDirt: { value: new Color(o.dirtColor ?? '#3b3428') },
    wMoss: { value: new Color(o.mossColor ?? '#4f6a2a') },
    wLichen: { value: new Color(o.lichenColor ?? '#a9ad94') },
    wGround: { value: o.ground ?? 0 },
    wNorth: { value: new Vector3(1, 0, 0) },
    wHalf: { value: new Vector3(...(o.shapeHalf ?? [0.5, 0.5, 0.5])) },
    wDebug: weatherDebug
  }
}

const NOISE = /* glsl */`
float wHash (vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float wNoise (vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wHash(i), wHash(i + vec3(1, 0, 0)), f.x), mix(wHash(i + vec3(0, 1, 0)), wHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(wHash(i + vec3(0, 0, 1)), wHash(i + vec3(1, 0, 1)), f.x), mix(wHash(i + vec3(0, 1, 1)), wHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
`

/**
 * Add the weathering to a shader, from inside an onBeforeCompile. Changes
 * nothing a material sets up itself; call it after any of your own edits
 * that replace the same includes (it keeps the include it hooks onto).
 */
export function weatherChunk (shader: WebGLProgramParametersWithUniforms, o: WeatherOpts = {}, uniforms: WeatherUniforms = weatherUniforms(o)): WeatherUniforms {
  Object.assign(shader.uniforms, uniforms)
  const defs: string[] = []
  if (o.vertex) { defs.push('#define W_VERTEX') }
  if (o.instance) { defs.push('#define W_INSTANCE') }
  if (o.vary) { defs.push('#define W_VARY') }
  if (o.shape === 'board') { defs.push('#define W_BOARD') }
  if (o.shape === 'lump') { defs.push('#define W_LUMP') }
  const head = defs.join('\n') + '\n'

  shader.vertexShader = head + shader.vertexShader
    .replace('#include <common>', `#include <common>
#ifdef W_VERTEX
attribute vec4 weather;
#endif
#ifdef W_INSTANCE
attribute vec4 iWeather;
#endif
#ifdef W_VARY
attribute vec4 iVary;
#endif
#if defined(W_BOARD) || defined(W_LUMP)
attribute vec4 iShape;
uniform vec3 wHalf;
#endif
varying vec4 vWeather;
varying vec3 vWPos;
varying vec3 vWNor;
varying float vWRough;
${NOISE}`)
    .replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef W_VARY
  #ifdef USE_MAP
  vMapUv += iVary.xy;
  #endif
  #ifdef USE_NORMALMAP
  vNormalMapUv += iVary.xy;
  #endif
  #ifdef USE_ROUGHNESSMAP
  vRoughnessMapUv += iVary.xy;
  #endif
#endif`)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
#ifdef W_BOARD
  {
    // A board's cup, bow and twist: y += cup (x/hx)^2 - bow (1 - (z/hz)^2), then a turn about z.
    float cx = position.x / wHalf.x; float cz = position.z / wHalf.z;
    float fx = iShape.x * 2.0 * cx / wHalf.x; float fz = iShape.z * 2.0 * cz / wHalf.z;
    objectNormal = normalize(vec3(objectNormal.x - fx * objectNormal.y, objectNormal.y, objectNormal.z - fz * objectNormal.y));
    float a = iShape.y * cz * 0.5; float ca = cos(a); float sa = sin(a);
    objectNormal.xy = mat2(ca, sa, -sa, ca) * objectNormal.xy;
  }
#endif`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef W_BOARD
  {
    float cx = position.x / wHalf.x; float cz = position.z / wHalf.z;
    transformed.y += iShape.x * cx * cx - iShape.z * (1.0 - cz * cz);
    float a = iShape.y * cz * 0.5; float ca = cos(a); float sa = sin(a);
    transformed.xy = mat2(ca, sa, -sa, ca) * transformed.xy;
  }
#endif
#ifdef W_LUMP
  // A slow swelling along the normal, different for every instance.
  transformed += objectNormal * iShape.x * (wNoise(position * 1.7 + iShape.yzw * 37.0) * 2.0 - 1.0);
#endif`)
    .replace('#include <project_vertex>', `#include <project_vertex>
  {
    vec4 wp = vec4(transformed, 1.0);
    vec3 wn = objectNormal;
    #ifdef USE_INSTANCING
      wp = instanceMatrix * wp;
      mat3 wim = mat3(instanceMatrix);
      wn /= vec3(dot(wim[0], wim[0]), dot(wim[1], wim[1]), dot(wim[2], wim[2]));
      wn = wim * wn;
    #endif
    wp = modelMatrix * wp;
    vWPos = wp.xyz;
    vWNor = normalize(mat3(modelMatrix) * wn);
    vec4 wv = vec4(0.0, 0.0, 0.0, 1.0);
    #ifdef W_VERTEX
      wv = weather;
    #endif
    #ifdef W_INSTANCE
      wv += iWeather;
    #endif
    vWRough = 0.0;
    #ifdef W_VARY
      wv.xyz *= 0.4 + 0.6 * iVary.w;
      vWRough = iVary.z;
    #endif
    vWeather = clamp(wv, 0.0, 1.0);
  }`)

  shader.fragmentShader = head + shader.fragmentShader
    .replace('#include <common>', `#include <common>
uniform vec4 wAmount;
uniform vec4 wTerms;
uniform vec3 wDirt;
uniform vec3 wMoss;
uniform vec3 wLichen;
uniform float wGround;
uniform vec3 wNorth;
uniform float wDebug;
varying vec4 vWeather;
varying vec3 vWPos;
varying vec3 vWNor;
varying float vWRough;
${NOISE}
vec4 wMask;
vec4 weatherMask () {
  vec3 p = vWPos; vec3 n = normalize(vWNor);
  float h = p.y - wGround;
  float up = max(n.y, 0.0);
  float vert = 1.0 - abs(n.y);
  float north = max(dot(n, wNorth), 0.0);
  float south = max(-dot(n, wNorth), 0.0);
  float big = wNoise(p * 1.3);
  float fine = wNoise(p * 7.0 + 3.1);
  float exposure = vWeather.w;
  // Dirt: splash-back from the ground on the bottom 30 to 40 cm (about 0.9 units) of a vertical
  // face, its top edge ragged; rain streaks down open vertical faces, a few, wide, long and
  // fading as they fall; and what the geometry knows.
  float splash = wTerms.x * vert * (1.0 - smoothstep(0.1, 0.95, h + 0.35 * (big - 0.5))) * (0.6 + 0.5 * fine);
  float run = smoothstep(0.62, 0.92, wNoise(vec3(p.x * 3.2, p.y * 0.28, p.z * 3.2) + 7.0)) * smoothstep(0.3, 0.7, wNoise(vec3(p.x * 0.9, p.y * 0.6, p.z * 0.9)));
  float streak = wTerms.y * vert * exposure * run;
  float dirt = clamp(vWeather.x * (0.7 + 0.6 * fine) + splash + streak, 0.0, 1.0);
  // Damp, and moss where it stays: up- and north-facing, low, broken into cushions.
  float foot = wTerms.z * (1.0 - smoothstep(0.0, 0.6, h));
  float damp = clamp(vWeather.y + foot, 0.0, 1.0);
  float where = damp * (0.6 + 0.5 * up + 0.4 * north - 0.3 * south);
  float moss = smoothstep(0.28, 0.62, where + 0.4 * (big - 0.5) + 0.18 * (fine - 0.5));
  // Wear: on what sticks out, more where the geometry says.
  float wear = vWeather.z * (0.85 + 0.3 * fine);
  // Bleach: the top and the south face, out in the open.
  float bleach = exposure * clamp(0.85 * up + 0.5 * south - 0.1 * north, 0.0, 1.0) * (0.75 + 0.25 * big);
  return vec4(dirt * wAmount.x, moss * wAmount.y, clamp(wear, 0.0, 1.0) * wAmount.z, bleach * wAmount.w);
}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
  {
    wMask = weatherMask();
    vec3 c = diffuseColor.rgb;
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    // Sun and rain: paler and greyer, toward silver.
    c = mix(c, vec3(lum) * 1.3 + 0.015, wMask.w * 0.7);
    // Wear: abraded edges paler (outdoors) or handled edges darker and warmer (indoors).
    c = wTerms.w >= 0.0 ? mix(c, c * 1.25 + 0.02, wMask.z * wTerms.w) : mix(c, c * vec3(0.72, 0.66, 0.6), -wMask.z * wTerms.w);
    // Dirt: a dark film, strongest in the low streaks.
    c = mix(c, c * wDirt * 2.2, wMask.x * 0.85);
    // Damp darkens before anything grows.
    c *= 1.0 - 0.18 * clamp(vWeather.y, 0.0, 1.0) * wAmount.y;
    // Moss in the damp and shade, lichen where it is open: pale rosettes.
    float lich = smoothstep(0.55, 0.62, wNoise(vWPos * 16.0)) * vWeather.w;
    vec3 grow = mix(wMoss * (0.7 + 0.6 * wNoise(vWPos * 23.0)), wLichen, clamp(vWeather.w * 0.8 - vWeather.y * 0.5, 0.0, 1.0));
    c = mix(c, grow, clamp(wMask.y * (0.65 + 0.35 * lich), 0.0, 1.0));
    diffuseColor.rgb = wDebug > 0.5 ? vec3(wMask.x, wMask.y, wMask.w) + wMask.z * 0.6 : c;
  }`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor + vWRough + 0.12 * wMask.x + 0.1 * wMask.y - 0.3 * wMask.z + 0.06 * wMask.w, 0.04, 1.0);`)
  return uniforms
}

/**
 * Give a material the weathering. Keeps any onBeforeCompile it already has
 * (runs it first) and gives it its own program key. Returns the uniforms.
 */
export function applyWeather (material: Material, o: WeatherOpts = {}): WeatherUniforms {
  const u = weatherUniforms(o)
  const before = material.onBeforeCompile
  const key = `weather:${o.vertex ? 1 : 0}${o.instance ? 1 : 0}${o.vary ? 1 : 0}${o.shape ?? ''}`
  const beforeKey = material.customProgramCacheKey.bind(material)
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    weatherChunk(shader, o, u)
  }
  material.customProgramCacheKey = () => beforeKey() + key
  material.needsUpdate = true
  return u
}

// ---------------------------------------------------------------- masks on the CPU

export interface WeatherFill {
  /** Dirt, damp, wear, exposure where nothing else says (0, 0, 0, 1). */
  base?: [number, number, number, number]
  /** Damp toward the geometry's own bottom: a stone's foot, a post's base. Local y below which damp rises, and how much. */
  footY?: number
  footDamp?: number
  /** Exposure from a shelter function of local position (1 open sky, 0 sheltered). */
  shelter?: (x: number, y: number, z: number) => number
}

/**
 * Write a `weather` attribute onto any geometry from its own shape: damp at
 * its foot, exposure from a shelter function. Used for things made elsewhere.
 * Cost: one pass over the vertices, once.
 */
export function fillWeather (geo: BufferGeometry, o: WeatherFill = {}): BufferGeometry {
  const pos = geo.getAttribute('position')
  const b = o.base ?? [0, 0, 0, 1]
  const arr = new Float32Array(pos.count * 4)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); const y = pos.getY(i); const z = pos.getZ(i)
    arr[i * 4] = b[0]
    arr[i * 4 + 1] = b[1] + (o.footY !== undefined ? (o.footDamp ?? 0.6) * Math.max(0, Math.min(1, (o.footY - y) / Math.max(0.01, Math.abs(o.footY) * 0.5 + 0.05))) : 0)
    arr[i * 4 + 2] = b[2]
    arr[i * 4 + 3] = o.shelter ? o.shelter(x, y, z) : b[3]
  }
  geo.setAttribute(WEATHER, new BufferAttribute(arr, 4))
  return geo
}
