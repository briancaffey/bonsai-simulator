// Filming: a shot written as plain data, played back by a clock that only
// moves when it is told to, and drawn through one light post pass.
//
// A shot is a camera path (keys of eye and look-at point, or eye and
// yaw/pitch, with a lens in millimetres) and the state of the world while it
// runs (day, hour, weather, snow, doors, which tree stands where). The game
// steps the whole simulation by a fixed amount per frame while a film plays,
// so frames taken one at a time at any speed make an even clip.
//
// Everything here exists only while a film plays; normal play never sees it.
// See docs/FILM.md for how to write a shot.

import {
  Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, DepthTexture,
  HalfFloatType, UnsignedIntType, LinearFilter, type PerspectiveCamera, type WebGLRenderer
} from 'three'
import type { Look, WeatherId } from './sky'

export type V3 = [number, number, number]
/** A number that may change during the shot: one value, or keys of [time, value], eased between each pair unless `ease` is 'linear'. */
export type Track = number | Array<[number, number]> | { keys: Array<[number, number]>, ease?: 'smooth' | 'linear' }

export interface CamKey {
  /** Seconds from the start of the shot. */
  t: number
  /** Where the eye is. */
  eye: V3
  /** What it looks at. Give this, or yaw and pitch. */
  at?: V3
  /** Degrees; 0 looks toward -z (east), 90 toward -x (south). */
  yaw?: number
  /** Degrees up from level. */
  pitch?: number
  /** Focal length in millimetres, 35 mm equivalent along the long side of the frame: 24 wide to 135 long. */
  lens?: number
  /** Degrees of roll, clockwise. */
  roll?: number
  /** Where the lens is focused: a distance in units, or a point. Without it, the look-at point, else 6 units. */
  focus?: number | V3
  /** Come to rest here. The first and last keys do unless this is false; between, a key is passed through. */
  stop?: boolean
}

export interface FilmLook {
  /** Depth of field, as a share of what the lens and aperture would really give: 0 is all sharp. */
  dof?: number
  /** The aperture, as an f-number. */
  fstop?: number
  /** Film grain, 0..1. */
  grain?: number
  /** Darkening toward the corners, 0..1. */
  vignette?: number
  /** Softening of the brightest highlights, 0..1. */
  rolloff?: number
  /** Exposure, as a multiple of the usual. */
  exposure?: Track
}

export interface FilmWorld {
  /** Day of the game's year, 0..119: spring from 0, summer from 30, autumn from 60, winter from 90. */
  day?: number
  /** Hour of the day, local sun time; may move during the shot. */
  hour?: Track
  weather?: WeatherId
  /** What the weather is doing, each overriding the weather's own: rain, snow (falling), wind, mist, grey, cloud, haze. */
  sky?: Partial<Record<keyof Look, Track>>
  /** Snow lying on the ground, 0..1. */
  snow?: Track
  /** How wet everything outside is, 0..1. */
  wet?: Track
  /** Snow on the trees standing in the open, 0..1. What slides off is not put back; it fills again as snow falls. */
  treeSnow?: Track
  /** Moments (seconds) when the tree nearest the eye in the open lets a clump of its snow go. */
  shed?: number[]
  /** How far open each door is, by its id, 0..1. Doors not named are as a visit starts them. */
  doors?: Record<string, Track>
  /** Which tree stands on which spot: a species or a tree's number, by spot id ("bench:1"). */
  trees?: Record<string, string | number>
  /** Leaves hidden: on every tree, or on the trees of these species. */
  bare?: boolean | string[]
  /**
   * The bonsai's leaves through the shot: how far `out` of the bud they are
   * (0..1), and the share that has let go and fallen (`fall`, 0..1), on the
   * trees of these `species` (every tree if none are named).
   */
  leaves?: { out?: Track, fall?: Track, species?: string[] }
}

export interface Shot {
  name?: string
  /** Length in seconds. */
  duration: number
  camera: CamKey[]
  world?: FilmWorld
  look?: FilmLook
  /** Where the clocks that drive water, wind and fish start, so a shot looks the same every time. */
  clock?: number
  /** The moment for a single still, in seconds. */
  still?: number
}

export interface PlayOptions {
  /** Pixels wide and high; 1920×1080 unless given. */
  size?: [number, number]
  /** Step only when told to (for capture). Otherwise it plays in real time. */
  paused?: boolean
  /** Frames per second that `step()` with no argument advances by. */
  fps?: number
}

// ---------------------------------------------------------------- tracks

const smooth = (s: number) => s * s * (3 - 2 * s)

/** The value of a track at a time. */
export function trackAt (tr: Track, t: number): number {
  if (typeof tr === 'number') { return tr }
  const keys = Array.isArray(tr) ? tr : tr.keys
  const lin = !Array.isArray(tr) && tr.ease === 'linear'
  const first = keys[0]
  if (!first) { return 0 }
  if (t <= first[0]) { return first[1] }
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i] as [number, number]; const b = keys[i + 1] as [number, number]
    if (t <= b[0]) {
      const s = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 1
      return a[1] + (b[1] - a[1]) * (lin ? s : smooth(s))
    }
  }
  return (keys[keys.length - 1] as [number, number])[1]
}

// ---------------------------------------------------------------- the camera's path

/** Horizontal field of view of a 36 mm wide frame behind a lens, in radians. */
export const LONG_SIDE_MM = 36
export const fovOf = (mm: number, aspect: number) => {
  const half = Math.atan(LONG_SIDE_MM / 2 / mm)
  // The long side of the frame takes the 36 mm; the vertical angle follows from the shape.
  const v = aspect >= 1 ? Math.atan(Math.tan(half) / aspect) : half
  return 2 * v * 180 / Math.PI
}

export interface CamAt { eye: Vector3, dir: Vector3, roll: number, lens: number, focus: number }

/**
 * A path through the keys: each channel is a cubic through the key values,
 * timed by the keys, with the speed at each passed-through key taken from
 * its neighbours, so there is no jolt at a key; at a key that stops, and at
 * the ends, the speed is zero, so it eases in and out.
 */
export class CameraPath {
  private times: number[]
  private stops: boolean[]
  /** Per channel, per key. */
  private ch: number[][] = []
  private tan: number[][] = []
  private mode: 'at' | 'angles'
  private focusPoint: Array<V3 | null>

  constructor (keys: CamKey[]) {
    const ks = [...keys].sort((a, b) => a.t - b.t)
    if (!ks.length) { ks.push({ t: 0, eye: [0, 1.95, 4], at: [0, 0.6, 0] }) }
    this.times = ks.map(k => k.t)
    const n = ks.length
    this.stops = ks.map((k, i) => k.stop ?? (i === 0 || i === n - 1))
    this.mode = ks.every(k => k.at) ? 'at' : 'angles'
    const D = Math.PI / 180
    // Angles: from a look-at point where that is what a key gives, then unwrapped so each turn takes the short way.
    let lastYaw = 0
    const angles = ks.map((k, i) => {
      let yaw: number; let pitch: number
      if (k.at) {
        const d = new Vector3(k.at[0] - k.eye[0], k.at[1] - k.eye[1], k.at[2] - k.eye[2]).normalize()
        yaw = Math.atan2(-d.x, -d.z); pitch = Math.asin(Math.max(-1, Math.min(1, d.y)))
      } else {
        yaw = (k.yaw ?? 0) * D; pitch = (k.pitch ?? 0) * D
      }
      if (i > 0) { while (yaw - lastYaw > Math.PI) { yaw -= 2 * Math.PI } while (yaw - lastYaw < -Math.PI) { yaw += 2 * Math.PI } }
      lastYaw = yaw
      return [yaw, pitch]
    })
    let lens = 35; let roll = 0
    const lenses = ks.map((k) => { lens = k.lens ?? lens; return Math.log(Math.max(8, Math.min(400, lens))) })
    const rolls = ks.map((k) => { roll = k.roll ?? roll; return roll * D })
    this.focusPoint = ks.map(k => Array.isArray(k.focus) ? k.focus : null)
    let fd = -1
    const focus = ks.map((k) => {
      if (typeof k.focus === 'number') { fd = k.focus } else if (k.at && !k.focus) { fd = Math.hypot(k.at[0] - k.eye[0], k.at[1] - k.eye[1], k.at[2] - k.eye[2]) }
      return fd
    })
    const fill = focus.find(f => f > 0) ?? 6
    for (let i = 0; i < n; i++) { if ((focus[i] as number) <= 0) { focus[i] = fill } }
    for (let c = 0; c < 3; c++) { this.ch.push(ks.map(k => k.eye[c] as number)) }
    if (this.mode === 'at') {
      for (let c = 0; c < 3; c++) { this.ch.push(ks.map(k => (k.at as V3)[c] as number)) }
    } else {
      this.ch.push(angles.map(a => a[0] as number), angles.map(a => a[1] as number))
    }
    this.ch.push(lenses, rolls, focus.map(f => Math.log(f)))
    this.tan = this.ch.map(v => this.tangents(v))
  }

  private tangents (v: number[]): number[] {
    const t = this.times; const n = v.length
    return v.map((_, i) => {
      if (this.stops[i] || n < 2) { return 0 }
      const a = Math.max(0, i - 1); const b = Math.min(n - 1, i + 1)
      const dt = (t[b] as number) - (t[a] as number)
      return dt > 0 ? ((v[b] as number) - (v[a] as number)) / dt : 0
    })
  }

  /** Every channel at a time. */
  private sample (t: number, out: number[]) {
    const T = this.times; const n = T.length
    let i = 0
    while (i < n - 2 && t > (T[i + 1] as number)) { i++ }
    const t0 = T[i] as number; const t1 = T[Math.min(i + 1, n - 1)] as number
    const h = t1 - t0
    const s = h > 0 ? Math.max(0, Math.min(1, (t - t0) / h)) : 0
    const s2 = s * s; const s3 = s2 * s
    const h00 = 2 * s3 - 3 * s2 + 1; const h10 = s3 - 2 * s2 + s; const h01 = -2 * s3 + 3 * s2; const h11 = s3 - s2
    const j = Math.min(i + 1, n - 1)
    for (let c = 0; c < this.ch.length; c++) {
      const v = this.ch[c] as number[]; const m = this.tan[c] as number[]
      out[c] = h00 * (v[i] as number) + h10 * h * (m[i] as number) + h01 * (v[j] as number) + h11 * h * (m[j] as number)
    }
    return i
  }

  private buf: number[] = []
  at (t: number, out: CamAt): CamAt {
    const b = this.buf
    const i = this.sample(t, b)
    out.eye.set(b[0] as number, b[1] as number, b[2] as number)
    let k = 3
    if (this.mode === 'at') {
      out.dir.set((b[3] as number) - out.eye.x, (b[4] as number) - out.eye.y, (b[5] as number) - out.eye.z).normalize()
      k = 6
    } else {
      const yaw = b[3] as number; const pitch = b[4] as number
      out.dir.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
      k = 5
    }
    out.lens = Math.exp(b[k] as number)
    out.roll = b[k + 1] as number
    out.focus = Math.exp(b[k + 2] as number)
    // A key focused on a point holds focus on it, measured along the view, until the next key.
    const fp = this.focusPoint[i]
    if (fp) { out.focus = Math.max(0.1, (fp[0] - out.eye.x) * out.dir.x + (fp[1] - out.eye.y) * out.dir.y + (fp[2] - out.eye.z) * out.dir.z) }
    return out
  }
}

// ---------------------------------------------------------------- the film look

const VERT = /* glsl */`
varying vec2 vUv;
void main () { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`

const FRAG = /* glsl */`
#include <common>
#include <packing>
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 uRes;
uniform float uNear, uFar;
uniform float uFocus;
uniform float uA;
uniform float uMax;
uniform float uStep;
uniform float uGrain, uVignette, uRoll, uSeed;
varying vec2 vUv;

float zAt (vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, uNear, uFar); }
float cocOf (float z) { return min(uA * abs(1.0 - uFocus / z), uMax); }
float hash (vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

void main () {
  vec3 col = texture2D(tColor, vUv).rgb;
  if (uA > 0.0) {
    // One pass of gathered bokeh: a golden-angle spiral out to the largest blur, each sample counted as far as its own blur reaches.
    float cz = zAt(vUv);
    float cs = cocOf(cz);
    float tot = 1.0;
    float r = uStep;
    for (int i = 0; i < 200; i++) {
      if (r >= uMax) { break; }
      float ang = float(i) * 2.39996323;
      vec2 tc = vUv + vec2(cos(ang), sin(ang)) * r / uRes;
      vec3 sc = texture2D(tColor, tc).rgb;
      float sz = zAt(tc);
      float ss = cocOf(sz);
      // What is behind the point in focus does not spill over it.
      if (sz > cz) { ss = clamp(ss, 0.0, cs * 2.0); }
      float m = smoothstep(r - 0.5, r + 0.5, ss);
      col += mix(col / tot, sc, m);
      tot += 1.0;
      r += uStep / r;
    }
    col /= tot;
  }
  // The corners a little darker, as an old lens leaves them.
  vec2 d = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  col *= mix(1.0, 1.0 - smoothstep(0.25, 1.15, length(d)), uVignette);
  // The brightest light eases into white rather than meeting it at a line.
  float l = max(max(col.r, col.g), col.b);
  float knee = 0.75;
  if (l > knee && uRoll > 0.0) { col *= (knee + (l - knee) / (1.0 + uRoll * (l - knee))) / l; }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Grain, finest in the middle tones, different every frame but the same every time the frame is drawn.
  float y = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
  float g = hash(gl_FragCoord.xy + uSeed * 17.31) + hash(gl_FragCoord.xy * 1.37 - uSeed * 3.7) - 1.0;
  gl_FragColor.rgb += g * uGrain * 0.06 * (0.35 + y * (1.0 - y) * 2.6);
}
`

/** The post pass: depth of field, vignette, highlight roll-off and grain, drawn from one render target. */
export class FilmPass {
  private rt: WebGLRenderTarget
  private quad: Mesh
  private mat: ShaderMaterial
  private scene = new Scene()
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private size = new Vector2()

  constructor (w: number, h: number) {
    this.rt = new WebGLRenderTarget(w, h, { type: HalfFloatType, samples: 4, depthTexture: new DepthTexture(w, h, UnsignedIntType), minFilter: LinearFilter, magFilter: LinearFilter })
    this.mat = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        tColor: { value: this.rt.texture },
        tDepth: { value: this.rt.depthTexture },
        uRes: { value: new Vector2(w, h) },
        uNear: { value: 0.05 }, uFar: { value: 3000 },
        uFocus: { value: 5 }, uA: { value: 0 }, uMax: { value: 1 }, uStep: { value: 1 },
        uGrain: { value: 0 }, uVignette: { value: 0 }, uRoll: { value: 0 }, uSeed: { value: 0 }
      },
      depthTest: false,
      depthWrite: false
    })
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.mat)
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
    this.size.set(w, h)
  }

  setSize (w: number, h: number) {
    this.rt.setSize(w, h)
    this.size.set(w, h)
    ;(this.mat.uniforms.uRes as { value: Vector2 }).value.set(w, h)
  }

  /**
   * Draw the scene through the lens. `cam` gives the lens (mm), focus
   * distance (units) and aperture; a unit is 40 cm.
   */
  render (renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, o: { lens: number, focus: number, fstop: number, dof: number, grain: number, vignette: number, rolloff: number, seed: number }) {
    const u = this.mat.uniforms as unknown as Record<'uA' | 'uMax' | 'uStep' | 'uFocus' | 'uNear' | 'uFar' | 'uGrain' | 'uVignette' | 'uRoll' | 'uSeed', { value: number }>
    const w = this.size.x; const h = this.size.y
    // The circle of confusion far behind the plane of focus, in pixels: f² / (N (S - f)), on a 36 mm frame.
    const f = o.lens / 1000; const S = Math.max(o.focus * 0.4, f * 1.5)
    const coc = f * f / (Math.max(0.7, o.fstop) * (S - f)) * 1000 / LONG_SIDE_MM * Math.max(w, h)
    u.uA.value = coc * Math.max(0, o.dof)
    // The largest blur drawn, about one and a half per cent of the frame, and samples enough to fill it.
    const max = Math.max(w, h) * 0.014
    u.uMax.value = max
    u.uStep.value = Math.max(0.6, max * max / (2 * 150))
    u.uFocus.value = o.focus
    u.uNear.value = camera.near; u.uFar.value = camera.far
    u.uGrain.value = o.grain; u.uVignette.value = o.vignette; u.uRoll.value = o.rolloff * 2.5; u.uSeed.value = o.seed % 997
    renderer.setRenderTarget(this.rt)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    renderer.render(this.scene, this.cam)
  }

  dispose () {
    this.rt.depthTexture?.dispose()
    this.rt.dispose()
    this.quad.geometry.dispose()
    this.mat.dispose()
  }
}
