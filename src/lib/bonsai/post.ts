// The picture after the scene is drawn: one pipeline for play and for films.
//
// The scene is drawn into a half-float target, multisampled so edges stay
// clean, with its depth kept. From the depth alone, at half the size of the
// window in CSS pixels, comes the contact shade where things meet and in
// corners (ambient occlusion), blurred with care not to cross edges. One last
// pass puts it together: the shade, the exposure, the tone mapping and a
// little dither so the sky does not band; and in a film, the lens as well
// (depth of field, vignette, highlight roll-off and grain).
//
// What the machine cannot afford is given up by level (quality.ts): the
// multisampling, then the broad scale of the shade, then the shade itself
// (`aoScales`); the picture is still whole without them. Where the canvas
// is drawn at fewer pixels than the screen has, the last pass sharpens a
// little, so the browser's stretch to the screen does not leave it soft.

import {
  Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Matrix4, WebGLRenderTarget, DepthTexture,
  HalfFloatType, UnsignedIntType, LinearFilter, NearestFilter, RGFormat, type PerspectiveCamera, type WebGLRenderer, type IUniform
} from 'three'
import { LONG_SIDE_MM } from './film'

/** How a frame is finished. Everything but `film` is the same in play and in films. */
export interface Grade {
  /** The lens, in a film only: focal length (mm), focus distance (units), aperture, how much depth of field, grain, vignette, roll-off of highlights, frame number. */
  film?: { lens: number, focus: number, fstop: number, dof: number, grain: number, vignette: number, rolloff: number, seed: number }
}

/**
 * The lens of the frame being drawn, for what draws its own blur (the
 * falling snow, precip.ts): `a` the circle of confusion far behind the plane
 * of focus in pixels (0 without depth of field), `focus` in units, `max` the
 * largest blur. Set before the scene is drawn.
 */
export const LENS = { a: 0, focus: 5, max: 1 }

const VERT = /* glsl */`
varying vec2 vUv;
void main () { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`

/**
 * Contact shade from depth: the view position and its normal are rebuilt from
 * the depth buffer, and points round it within a reach of about 20 cm (more
 * far away, so the land and the trees from above get some) are counted as
 * cover by how far they rise over the surface. Writes the shade and the view
 * depth, for the blur to keep to its own surface.
 */
const AO_FRAG = /* glsl */`
#include <common>
uniform sampler2D tDepth;
uniform mat4 uProjInv;
uniform vec2 uTexel;
uniform float uPxPerUnit;
uniform float uFarScale;
varying vec2 vUv;

vec3 viewAt (vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}

void main () {
  float d = texture2D(tDepth, vUv).x;
  if (d >= 0.99999) { gl_FragColor = vec4(1.0, 1e5, 0.0, 1.0); return; }
  vec3 P = viewAt(vUv);
  // The normal from the nearer neighbour on each side, so edges do not smear it.
  vec3 l = viewAt(vUv - vec2(uTexel.x, 0.0)); vec3 r = viewAt(vUv + vec2(uTexel.x, 0.0));
  vec3 b = viewAt(vUv - vec2(0.0, uTexel.y)); vec3 t = viewAt(vUv + vec2(0.0, uTexel.y));
  vec3 dx = abs(l.z - P.z) < abs(r.z - P.z) ? P - l : r - P;
  vec3 dy = abs(b.z - P.z) < abs(t.z - P.z) ? P - b : t - P;
  vec3 N = normalize(cross(dx, dy));
  float z = -P.z;
  // Two scales: a tight band where a thing stands on another (12 cm, 0.3 units), and the broad dimming of corners and undersides (half a metre).
  float Rs = 0.3 + z * 0.006; float Rl = 1.25 + z * 0.02;
  float pxS = min(Rs * uPxPerUnit / z, 60.0); float pxL = min(Rl * uPxPerUnit / z, 110.0);
  if (pxL < 1.5) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; }
  // Interleaved gradient noise turns the spiral from pixel to pixel; the blur evens it out.
  float spin = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float occS = 0.0; float occL = 0.0;
  const int N_S = 6;
  for (int i = 0; i < 2 * N_S; i++) {
    bool small = i < N_S;
    // At a low level the broad scale is not sampled: the corners keep the tight band.
    if (!small && uFarScale < 0.5) { break; }
    float f = (float(small ? i : i - N_S) + 0.5) / float(N_S);
    float a = spin + float(i) * 2.39996323;
    float R = small ? Rs : Rl;
    vec2 o = vec2(cos(a), sin(a)) * (small ? pxS : pxL) * f * f;
    vec3 S = viewAt(vUv + o * uTexel);
    vec3 v = S - P;
    float vv = dot(v, v);
    float k = max(0.0, dot(v, N) / sqrt(vv + 1e-6) - 0.08) * max(0.0, 1.0 - vv / (R * R));
    if (small) { occS += k; } else { occL += k; }
  }
  float ao = clamp(1.0 - (3.2 * occS + 2.0 * occL) / float(N_S), 0.0, 1.0);
  gl_FragColor = vec4(ao, z, 0.0, 1.0);
}
`

/** A blur along one axis that keeps to surfaces at the same depth. */
const BLUR_FRAG = /* glsl */`
uniform sampler2D tAO;
uniform vec2 uStep;
varying vec2 vUv;
void main () {
  vec2 c = texture2D(tAO, vUv).rg;
  float sum = c.r; float wsum = 1.0;
  for (int i = -4; i <= 4; i++) {
    if (i == 0) { continue; }
    vec2 s = texture2D(tAO, vUv + uStep * float(i)).rg;
    float w = exp(-float(i * i) / 12.0) * exp(-abs(s.g - c.g) / (c.g * 0.03 + 0.01) * 1.5);
    sum += s.r * w; wsum += w;
  }
  gl_FragColor = vec4(sum / wsum, c.g, 0.0, 1.0);
}
`

const FRAG = /* glsl */`
#include <common>
#include <packing>
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tAO;
uniform vec2 uRes;
uniform vec2 uAORes;
uniform float uAO;
uniform float uNear, uFar;
uniform float uFocus;
uniform float uA;
uniform float uMax;
uniform float uStep;
uniform float uGrain, uVignette, uRoll, uSeed;
uniform float uSharp;
varying vec2 vUv;

float zAt (vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, uNear, uFar); }
float cocOf (float z) { return min(uA * abs(1.0 - uFocus / z), uMax); }
float hash (vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

/** The shade at a pixel, from the four nearest of the half-size shade, each as far as it lies at the same depth. */
float aoAt (vec2 uv, float z) {
  vec2 p = uv * uAORes - 0.5;
  vec2 f = fract(p); vec2 b = (floor(p) + 0.5) / uAORes;
  vec2 dx = vec2(1.0 / uAORes.x, 0.0); vec2 dy = vec2(0.0, 1.0 / uAORes.y);
  vec2 s0 = texture2D(tAO, b).rg; vec2 s1 = texture2D(tAO, b + dx).rg;
  vec2 s2 = texture2D(tAO, b + dy).rg; vec2 s3 = texture2D(tAO, b + dx + dy).rg;
  vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  vec4 dz = abs(vec4(s0.g, s1.g, s2.g, s3.g) - z) / (z * 0.04 + 0.02);
  w *= 1.0 / (1.0 + dz * dz) + 1e-3;
  return dot(vec4(s0.r, s1.r, s2.r, s3.r), w) / (w.x + w.y + w.z + w.w);
}

void main () {
  vec3 col = texture2D(tColor, vUv).rgb;
  if (uSharp > 0.0) {
    // Drawn at fewer pixels than the screen's, and stretched to it by the browser: a light unsharp mask of the four
    // neighbours, held back where the contrast is already high (as contrast-adaptive sharpening does), so a fine
    // line (a lattice bar, a needle, print on paper) keeps its edge and nothing rings.
    vec2 px = 1.0 / uRes;
    vec3 n = texture2D(tColor, vUv + vec2(0.0, px.y)).rgb; vec3 s = texture2D(tColor, vUv - vec2(0.0, px.y)).rgb;
    vec3 e = texture2D(tColor, vUv + vec2(px.x, 0.0)).rgb; vec3 w = texture2D(tColor, vUv - vec2(px.x, 0.0)).rgb;
    vec3 lo = min(col, min(min(n, s), min(e, w))); vec3 hi = max(col, max(max(n, s), max(e, w)));
    vec3 amp = sqrt(clamp(min(lo, 1.0 - min(hi, 1.0)) / max(hi, 1e-4), 0.0, 1.0));
    vec3 k = -amp * uSharp * 0.2;
    col = max((col + (n + s + e + w) * k) / (1.0 + 4.0 * k), 0.0);
  }
  float cz = zAt(vUv);
  // The shade darkens what the sky and the room light; a little less where the surface is brightly lit.
  if (uAO > 0.0) {
    float ao = aoAt(vUv, cz);
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col *= mix(1.0, ao, uAO * (1.0 - 0.35 * smoothstep(0.6, 3.0, lum)));
  }
  if (uA > 0.0) {
    // One pass of gathered bokeh: a golden-angle spiral out to the largest blur, each sample counted as far as its own blur reaches.
    float cs = cocOf(cz);
    float tot = 1.0;
    float r = uStep;
    for (int i = 0; i < 200; i++) {
      if (r >= uMax) { break; }
      float ang = float(i) * 2.39996323;
      vec2 tc = vUv + vec2(cos(ang), sin(ang)) * r / uRes;
      vec3 sc = texture2D(tColor, tc).rgb;
      if (uAO > 0.0) { sc *= mix(1.0, texture2D(tAO, tc).r, uAO); }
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
  // Grain in a film, finest in the middle tones; otherwise only enough noise to break up banding in smooth gradients.
  float y = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
  float g = hash(gl_FragCoord.xy + uSeed * 17.31) + hash(gl_FragCoord.xy * 1.37 - uSeed * 3.7) - 1.0;
  gl_FragColor.rgb += g * max(uGrain * 0.06 * (0.35 + y * (1.0 - y) * 2.6), 1.0 / 255.0);
}
`

type U = Record<string, IUniform>

function quadPass (frag: string, uniforms: U, toneMapped = false) {
  const mat = new ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped })
  return mat
}

export class Post {
  /** Contact shade: both scales (2), only the near one (1), or none (0); the adaptive quality steps it down. */
  aoScales: 0 | 1 | 2 = 2
  /** Multisampling allowed at all (the count still goes by pixel size, `setSize`). */
  msaa = true
  /** How much to sharpen: set where the canvas has fewer pixels than the screen. */
  sharp = 0
  private rt: WebGLRenderTarget
  private aoA: WebGLRenderTarget
  private aoB: WebGLRenderTarget
  private quad = new Mesh(new PlaneGeometry(2, 2))
  private scene = new Scene()
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private aoMat: ShaderMaterial
  private blurMat: ShaderMaterial
  private mat: ShaderMaterial
  private size = new Vector2(1, 1)
  private aoSize = new Vector2(1, 1)
  private css = new Vector2(1, 1)
  private projInv = new Matrix4()

  constructor () {
    this.rt = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4, depthTexture: new DepthTexture(1, 1, UnsignedIntType), minFilter: LinearFilter, magFilter: LinearFilter })
    const half = { type: HalfFloatType, format: RGFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false }
    this.aoA = new WebGLRenderTarget(1, 1, half)
    this.aoB = new WebGLRenderTarget(1, 1, half)
    const depth = this.rt.depthTexture as DepthTexture
    this.aoMat = quadPass(AO_FRAG, { tDepth: { value: depth }, uProjInv: { value: this.projInv }, uTexel: { value: new Vector2() }, uPxPerUnit: { value: 1 }, uFarScale: { value: 1 } })
    this.blurMat = quadPass(BLUR_FRAG, { tAO: { value: null }, uStep: { value: new Vector2() } })
    this.mat = quadPass(FRAG, {
      tColor: { value: this.rt.texture },
      tDepth: { value: depth },
      tAO: { value: this.aoA.texture },
      uRes: { value: new Vector2() }, uAORes: { value: new Vector2() }, uAO: { value: 0 },
      uNear: { value: 0.05 }, uFar: { value: 3000 },
      uFocus: { value: 5 }, uA: { value: 0 }, uMax: { value: 1 }, uStep: { value: 1 },
      uGrain: { value: 0 }, uVignette: { value: 0 }, uRoll: { value: 0 }, uSeed: { value: 0 }, uSharp: { value: 0 }
    }, true)
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
  }

  /**
   * The size drawn, in pixels of the canvas, and the window's size in CSS
   * pixels, which the shade is drawn at half of whatever the pixel ratio.
   * Multisampling by how small the pixels are: four samples at one device
   * pixel to a CSS pixel, two a little above, none at a retina ratio of 2,
   * where an edge's stair is a quarter the size and four half-float samples
   * of a 2880×1800 canvas would hold over 300 MB (none: about 60 MB). Films
   * draw at their own size with one CSS pixel each, so keep four. Under a
   * ratio of one (a weak machine), and wherever `msaa` is off, none.
   */
  setSize (w: number, h: number, cssW: number, cssH: number) {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h))
    const ratio = Math.sqrt((w * h) / Math.max(1, cssW * cssH))
    const samples = !this.msaa ? 0 : ratio > 1.6 ? 0 : ratio > 1.2 || w * h > 2.4e6 ? 2 : 4
    if (samples !== this.rt.samples) { this.rt.dispose(); this.rt.samples = samples }
    this.rt.setSize(w, h)
    this.size.set(w, h)
    this.css.set(cssW, cssH)
    this.sizeShade()
  }

  /** The shade's targets at half the window; without the shade (the lowest levels) a texel each. */
  private sizeShade () {
    const on = this.aoScales > 0
    const aw = on ? Math.max(1, Math.round(this.css.x / 2)) : 1; const ah = on ? Math.max(1, Math.round(this.css.y / 2)) : 1
    if (aw === this.aoSize.x && ah === this.aoSize.y) { return }
    this.aoA.setSize(aw, ah); this.aoB.setSize(aw, ah)
    this.aoSize.set(aw, ah)
  }

  /** Compile its own shaders ahead of the first frame (game.ts, begin), each for the target it draws into. */
  compile (renderer: WebGLRenderer): Promise<unknown> {
    const was = renderer.getRenderTarget()
    const all: Array<Promise<unknown>> = []
    for (const [mat, target] of [[this.aoMat, this.aoA], [this.blurMat, this.aoB], [this.mat, was]] as const) {
      this.quad.material = mat
      renderer.setRenderTarget(target)
      all.push(renderer.compileAsync(this.scene, this.cam).catch(() => {}))
    }
    renderer.setRenderTarget(was)
    return Promise.all(all)
  }

  /** The targets it holds on the card, for the measure (perf.ts). */
  targets () { return [this.rt, this.aoA, this.aoB] }

  private draw (renderer: WebGLRenderer, mat: ShaderMaterial, target: WebGLRenderTarget | null) {
    this.quad.material = mat
    renderer.setRenderTarget(target)
    renderer.render(this.scene, this.cam)
  }

  /** Draw the scene through the whole pipeline to the canvas. */
  render (renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, o: Grade = {}) {
    const was = renderer.getRenderTarget()
    const fl = o.film
    if (fl) {
      const L = fl.lens / 1000; const S = Math.max(fl.focus * 0.4, L * 1.5)
      LENS.a = L * L / (Math.max(0.7, fl.fstop) * (S - L)) * 1000 / LONG_SIDE_MM * Math.max(this.size.x, this.size.y) * Math.max(0, fl.dof || 0)
      LENS.focus = fl.focus; LENS.max = Math.max(this.size.x, this.size.y) * 0.014
    } else { LENS.a = 0 }
    renderer.setRenderTarget(this.rt)
    renderer.render(scene, camera)
    const u = this.mat.uniforms as unknown as Record<'uAO' | 'uNear' | 'uFar' | 'uA' | 'uMax' | 'uStep' | 'uFocus' | 'uGrain' | 'uVignette' | 'uRoll' | 'uSeed', { value: number }>
    const ao = this.aoScales > 0
    this.sizeShade()
    u.uAO.value = ao ? 0.85 : 0
    ;(this.mat.uniforms.uSharp as IUniform<number>).value = fl ? 0 : this.sharp
    if (ao) {
      const au = this.aoMat.uniforms
      ;(au.uFarScale as IUniform<number>).value = this.aoScales > 1 ? 1 : 0
      this.projInv.copy(camera.projectionMatrixInverse)
      ;(au.uTexel as IUniform<Vector2>).value.set(1 / this.aoSize.x, 1 / this.aoSize.y)
      // Pixels of the shade's target a unit covers at a distance of one unit.
      ;(au.uPxPerUnit as IUniform<number>).value = camera.projectionMatrix.elements[5] * this.aoSize.y / 2
      this.draw(renderer, this.aoMat, this.aoA)
      const bu = this.blurMat.uniforms as unknown as { tAO: IUniform, uStep: IUniform<Vector2> }
      bu.tAO.value = this.aoA.texture; bu.uStep.value.set(1 / this.aoSize.x, 0)
      this.draw(renderer, this.blurMat, this.aoB)
      bu.tAO.value = this.aoB.texture; bu.uStep.value.set(0, 1 / this.aoSize.y)
      this.draw(renderer, this.blurMat, this.aoA)
    }
    const w = this.size.x; const h = this.size.y
    ;(this.mat.uniforms.uRes as IUniform<Vector2>).value.set(w, h)
    ;(this.mat.uniforms.uAORes as IUniform<Vector2>).value.copy(this.aoSize)
    u.uNear.value = camera.near; u.uFar.value = camera.far
    const f = o.film
    if (f) {
      // The circle of confusion far behind the plane of focus, in pixels: f² / (N (S - f)), on a 36 mm frame.
      const fl = f.lens / 1000; const S = Math.max(f.focus * 0.4, fl * 1.5)
      const coc = fl * fl / (Math.max(0.7, f.fstop) * (S - fl)) * 1000 / LONG_SIDE_MM * Math.max(w, h)
      u.uA.value = coc * Math.max(0, f.dof)
      // The largest blur drawn, about one and a half per cent of the frame, and samples enough to fill it.
      const max = Math.max(w, h) * 0.014
      u.uMax.value = max
      u.uStep.value = Math.max(0.6, max * max / (2 * 150))
      u.uFocus.value = f.focus
      u.uGrain.value = f.grain; u.uVignette.value = f.vignette; u.uRoll.value = f.rolloff * 2.5; u.uSeed.value = f.seed % 997
    } else {
      u.uA.value = 0; u.uGrain.value = 0; u.uVignette.value = 0; u.uRoll.value = 0
    }
    this.draw(renderer, this.mat, was)
  }

  dispose () {
    this.rt.depthTexture?.dispose()
    this.rt.dispose(); this.aoA.dispose(); this.aoB.dispose()
    this.quad.geometry.dispose()
    this.aoMat.dispose(); this.blurMat.dispose(); this.mat.dispose()
  }
}
