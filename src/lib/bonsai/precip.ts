// What falls from the sky, and what it does to what it lands on.
//
// Rain is a few thousand fine streaks and snow a few thousand flakes in a
// box that travels with the eye and looks ahead of it. They move on the
// graphics card alone: each knows where it started and the time, and wraps
// round the box, so the field stands still in the world as the eye moves
// through it. Neither is drawn under a roof: the house, its verandas and
// the bench's lean-to are boxes the shader leaves dry.
//
// Water comes off the eave of the south veranda in a line of drips onto the
// pebble strip, and rings spread on standing water: the basin, the strip,
// and any pond that registers itself with `addRainWater`.
//
// Surfaces outside take `weathered`: wet makes them darker and glossy, snow
// lies on what faces up. The uniforms are shared, set once a frame.

import {
  Group, BufferGeometry, Float32BufferAttribute, LineSegments, Points, ShaderMaterial, InstancedMesh, RingGeometry, InstancedBufferAttribute,
  MeshBasicMaterial, Vector3, Vector4, Color, NormalBlending, type Camera, type Material, type WebGLProgramParametersWithUniforms
} from 'three'
import { makeRng, clamp } from './rng'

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
      .replace('#include <common>', '#include <common>\nvarying vec3 vWxW;\nvarying vec3 vWxN;\nuniform float uWet; uniform float uSnow; uniform vec3 uSnowSky;\nfloat wxH (vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat wxN (vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wxH(i), wxH(i + vec2(1.0, 0.0)), f.x), mix(wxH(i + vec2(0.0, 1.0)), wxH(i + vec2(1.0, 1.0)), f.x), f.y); }')
      .replace('#include <emissivemap_fragment>', [
        '#include <emissivemap_fragment>',
        '{',
        // The surface's own lie, not its bumps, decides where snow stays; the bumps break its edge a little.
        '  vec3 wxN_ = normalize(mix(normalize(vWxN), normalize((vec4(normal, 0.0) * viewMatrix).xyz), 0.25));',
        `  float wetK = uWet * ${wetK} * (0.55 + 0.45 * smoothstep(-0.3, 0.7, wxN_.y));`,
        '  diffuseColor.rgb *= 1.0 - 0.42 * wetK;',
        '  totalEmissiveRadiance *= 1.0 - 0.4 * wetK;',
        standard ? '  roughnessFactor = mix(roughnessFactor, max(roughnessFactor * 0.55, 0.3), wetK * smoothstep(0.3, 0.9, wxN_.y));' : '',
        // Snow: on what faces up, patchy while it is thin, a soft blanket when deep.
        `  float lie = smoothstep(0.3, 0.75, wxN_.y) * ${snowK};`,
        '  float pn = wxN(vWxW.xz * 3.1) * 0.6 + wxN(vWxW.xz * 11.0) * 0.4;',
        '  float cover = smoothstep(0.0, 0.18, uSnow * lie * 1.25 - (1.0 - uSnow) * 0.55 * pn - 0.05 * (1.0 - pn));',
        '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.98), cover);',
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
  [-5, 6.8, 12.8, 8.5, 4.4]
]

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
float sheltered (vec3 p) {
  for (int i = 0; i < ${ROOFS.length}; i++) {
    vec4 b = uRoofA[i];
    if (p.x > b.x && p.x < b.z && p.z > b.y && p.z < b.w && p.y < uRoofY[i]) { return 1.0; }
  }
  return 0.0;
}
`
const shelterUniforms = () => ({
  uRoofA: { value: ROOFS.map(r => new Vector4(r[0], r[1], r[2], r[3])) },
  uRoofY: { value: ROOFS.map(r => r[4]) }
})

/** How the falling is drawn this frame. */
/** `px`: the height of the picture in pixels, when it is not the window's (a film). */
export interface PrecipNow { rain: number, snow: number, wind: number, light: number, time: number, px?: number }

export interface Precip {
  group: Group
  update (camera: Camera, now: PrecipNow, wet: number): void
  dispose (): void
}

export function buildPrecip (seed: number): Precip {
  const g = new Group()
  g.name = 'precip'
  const r = makeRng(seed)
  const disposables: Array<{ dispose(): void }> = []
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x }
  const common = {
    uTime: { value: 0 },
    uCentre: { value: new Vector3() },
    uBox: { value: new Vector3(18, 12, 18) },
    uWind: { value: new Vector3(0.6, 0, 0.3) },
    uEye: { value: new Vector3() },
    ...shelterUniforms()
  }

  // ------------------------------------------------------------ rain
  const NR = 5200
  const rp = new Float32Array(NR * 2 * 3); const rs = new Float32Array(NR * 2 * 4)
  for (let i = 0; i < NR; i++) {
    const a = r(); const b = r(); const c = r(); const d = r()
    for (let e = 0; e < 2; e++) {
      rp[(i * 2 + e) * 3 + 1] = e
      rs.set([a, b, c, d], (i * 2 + e) * 4)
    }
  }
  const rainGeo = keep(new BufferGeometry())
  rainGeo.setAttribute('position', new Float32BufferAttribute(rp, 3))
  rainGeo.setAttribute('aSeed', new Float32BufferAttribute(rs, 4))
  const rainU = { ...common, uAmount: { value: 0 }, uLen: { value: 0.55 }, uFall: { value: 14 }, uCol: { value: new Color() } }
  const rainMat = keep(new ShaderMaterial({
    uniforms: rainU,
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
    vertexShader: `
      uniform float uTime; uniform vec3 uCentre; uniform vec3 uBox; uniform vec3 uWind; uniform vec3 uEye; uniform float uAmount; uniform float uLen; uniform float uFall;
      attribute vec4 aSeed;
      varying float vA;
      ${SHELTER_GLSL}
      void main () {
        float speed = uFall * (0.85 + 0.3 * aSeed.w);
        vec3 vel = vec3(uWind.x, -speed, uWind.z);
        vec3 lo = uCentre - uBox * 0.5;
        vec3 p = aSeed.xyz * uBox + vel * uTime;
        p = mod(p - lo, uBox) + lo;
        // The tail is behind the head along the way it falls.
        p -= normalize(vel) * uLen * position.y;
        float show = step(aSeed.w, uAmount) * (1.0 - sheltered(p));
        float d = length(p - uEye);
        // Near the eye a streak is a blur; at the sides of the box it thins out, so its edge is never seen.
        vec2 e = abs(p.xz - uCentre.xz) / uBox.xz;
        show *= smoothstep(0.35, 1.2, d) * (1.0 - smoothstep(0.36, 0.5, max(e.x, e.y)));
        vA = show * (0.55 - 0.35 * position.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uCol; varying float vA;
      void main () {
        if (vA < 0.01) discard;
        gl_FragColor = vec4(uCol, vA * 0.42);
        #include <colorspace_fragment>
      }`
  }))
  const rain = new LineSegments(rainGeo, rainMat)
  rain.frustumCulled = false
  rain.renderOrder = 6
  rain.raycast = () => {}
  g.add(rain)

  // ------------------------------------------------------------ snow
  const NS = 9000
  const sp = new Float32Array(NS * 3); const ss = new Float32Array(NS * 4)
  for (let i = 0; i < NS; i++) { ss.set([r(), r(), r(), r()], i * 4) }
  const snowGeo = keep(new BufferGeometry())
  snowGeo.setAttribute('position', new Float32BufferAttribute(sp, 3))
  snowGeo.setAttribute('aSeed', new Float32BufferAttribute(ss, 4))
  const snowU = { ...common, uAmount: { value: 0 }, uFall: { value: 0.9 }, uSize: { value: 1 }, uScale: { value: 600 }, uCol: { value: new Color() } }
  const snowMat = keep(new ShaderMaterial({
    uniforms: snowU,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float uTime; uniform vec3 uCentre; uniform vec3 uBox; uniform vec3 uWind; uniform vec3 uEye; uniform float uAmount; uniform float uFall; uniform float uSize; uniform float uScale;
      attribute vec4 aSeed;
      varying float vA;
      ${SHELTER_GLSL}
      void main () {
        float speed = uFall * (0.7 + 0.6 * aSeed.w);
        vec3 lo = uCentre - uBox * 0.5;
        vec3 p = aSeed.xyz * uBox + vec3(uWind.x, -speed, uWind.z) * uTime;
        // Each flake wanders as it falls.
        float ph = aSeed.w * 40.0;
        p.x += sin(uTime * (0.7 + aSeed.x) + ph) * 0.25 + sin(uTime * 2.1 + ph * 1.7) * 0.05;
        p.z += cos(uTime * (0.6 + aSeed.z) + ph * 1.3) * 0.25;
        p = mod(p - lo, uBox) + lo;
        float show = step(aSeed.w, uAmount) * (1.0 - sheltered(p));
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vec2 e = abs(p.xz - uCentre.xz) / uBox.xz;
        show *= smoothstep(0.12, 0.5, d) * (1.0 - smoothstep(0.36, 0.5, max(e.x, e.y)));
        vA = show;
        // Flakes of two or three sizes, a few millimetres to a centimetre or so.
        float size = uSize * 0.03 * (0.45 + aSeed.y * aSeed.y * 1.4);
        gl_PointSize = show > 0.0 ? clamp(size * uScale / max(d, 0.05), 1.0, 48.0) : 0.0;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uCol; varying float vA;
      void main () {
        vec2 c = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.15, length(c)) * vA;
        if (a < 0.02) discard;
        gl_FragColor = vec4(uCol, a * 0.9);
        #include <colorspace_fragment>
      }`
  }))
  const snow = new Points(snowGeo, snowMat)
  snow.frustumCulled = false
  snow.renderOrder = 6
  snow.raycast = () => {}
  g.add(snow)

  // ------------------------------------------------------------ drips from the eave
  // The south veranda's eave edge, its tiles' lips every 0.34 or so; the drops fall to the pebbles.
  const EAVE = { x: -8.02, y: 3.74, z0: -6.9, z1: 6.8, ground: -1.33 }
  const ND = 44
  const dp = new Float32Array(ND * 2 * 3); const ds = new Float32Array(ND * 2 * 2)
  for (let i = 0; i < ND; i++) {
    const z = EAVE.z0 + (i + 0.5) * (EAVE.z1 - EAVE.z0) / ND
    for (let e = 0; e < 2; e++) {
      dp.set([EAVE.x + (r() - 0.5) * 0.04, e, z], (i * 2 + e) * 3)
      ds.set([r(), 0.7 + r() * 0.6], (i * 2 + e) * 2)
    }
  }
  const dripGeo = keep(new BufferGeometry())
  dripGeo.setAttribute('position', new Float32BufferAttribute(dp, 3))
  dripGeo.setAttribute('aSeed', new Float32BufferAttribute(ds, 2))
  const dripU = { uTime: common.uTime, uRate: { value: 0 }, uCol: rainU.uCol }
  const dripMat = keep(new ShaderMaterial({
    uniforms: dripU,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float uTime; uniform float uRate;
      attribute vec2 aSeed;
      varying float vA;
      void main () {
        // Each lip lets a drop go every so often; it falls under gravity and is gone at the ground.
        float period = 1.0 / max(uRate * aSeed.y, 0.05);
        float t = mod(uTime + aSeed.x * period, period);
        float h = ${(EAVE.y - EAVE.ground).toFixed(2)};
        float fall = 0.5 * 24.0 * t * t;
        float y = ${EAVE.y.toFixed(2)} - min(fall, h) + position.y * min(0.07 + t * 0.6, 0.35);
        vA = step(fall, h) * step(0.06, uRate) * (0.7 - 0.4 * position.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(position.x, y, position.z, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uCol; varying float vA;
      void main () {
        if (vA < 0.01) discard;
        gl_FragColor = vec4(uCol, vA * 0.6);
        #include <colorspace_fragment>
      }`
  }))
  const drips = new LineSegments(dripGeo, dripMat)
  drips.frustumCulled = false
  drips.renderOrder = 6
  drips.raycast = () => {}
  g.add(drips)
  // Where they land, the strip takes their rings, and so do the basin and any pond.
  for (let i = 0; i < 6; i++) { addRainWater(EAVE.x + 0.05, EAVE.ground + 0.02, EAVE.z0 + (i + 0.5) * (EAVE.z1 - EAVE.z0) / 6, 0.06) }

  // ------------------------------------------------------------ rings
  const NRING = 180
  const ringGeo = keep(new RingGeometry(0.8, 1, 24))
  ringGeo.rotateX(-Math.PI / 2)
  const ringSeed = new Float32Array(NRING * 2)
  for (let i = 0; i < NRING; i++) { ringSeed[i * 2] = r(); ringSeed[i * 2 + 1] = r() }
  ringGeo.setAttribute('aSeed', new InstancedBufferAttribute(ringSeed, 2))
  const ringU = { uTime: common.uTime, uWater: { value: [] as Vector4[] }, uRain: { value: 0 }, uCol: { value: new Color() } }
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

  const fwd = new Vector3(); const eye = new Vector3()
  return {
    group: g,
    update (camera, now, wet) {
      common.uTime.value = now.time
      camera.getWorldPosition(eye)
      common.uEye.value.copy(eye)
      // The box looks ahead of the eye, and grows with the eye's height over the ground, for the view from above.
      camera.getWorldDirection(fwd)
      const up = clamp((eye.y + 1.4) / 14, 1, 12)
      const box = common.uBox.value.set(20, 12, 20).multiplyScalar(up)
      fwd.y = 0
      if (fwd.lengthSq() > 1e-6) { fwd.normalize() }
      common.uCentre.value.copy(eye).addScaledVector(fwd, box.x * 0.36)
      common.uCentre.value.y = eye.y + box.y * 0.1
      common.uWind.value.set(0.4 + now.wind * 2.4, 0, 0.25 + now.wind * 1.2)
      // Light falls on what falls: grey in rain, white snow, dim at night.
      const l = 0.12 + 0.88 * now.light
      rainU.uCol.value.setRGB(0.72 * l, 0.76 * l, 0.82 * l)
      rainU.uAmount.value = now.rain
      rainU.uLen.value = 0.55 * Math.sqrt(up)
      snowU.uCol.value.setRGB(0.9 * l + 0.04, 0.92 * l + 0.04, 0.96 * l + 0.05)
      snowU.uAmount.value = now.snow
      snowU.uSize.value = up
      // A point's size in pixels per unit at unit distance.
      const h = (camera as unknown as { projectionMatrix: { elements: number[] } }).projectionMatrix.elements[5] as number
      snowU.uScale.value = h * 0.5 * (now.px ?? (typeof window !== 'undefined' ? window.innerHeight * Math.min(window.devicePixelRatio || 1, 2) : 800))
      rain.visible = now.rain > 0.01
      snow.visible = now.snow > 0.01
      // The eave drips while it rains and for a while after.
      dripU.uRate.value = now.rain > 0.02 ? 1.2 + now.rain * 3 : clamp(wet - 0.25) * 1.2
      drips.visible = dripU.uRate.value > 0.06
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
    dispose () { for (const d of disposables) { d.dispose() }; rings.dispose() }
  }
}

