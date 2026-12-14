// The card's small view: the thing asked about, alone, turning slowly on a
// quiet ground, to be turned, panned and zoomed.
//
// It is drawn by a renderer of its own, on the card's canvas, made when a
// card with a thing opens and let go when it closes: its context, its
// environment, the geometries and materials it made, and the listeners its
// renderer left on the scene's materials. The main renderer is never
// touched, and with no card open nothing here exists.
//
// What is drawn is the scene's own geometry and materials, not copies of
// them, in fresh meshes at the thing's place in the world: so the season,
// the snow and the wet on it are as they are now, and shaders that read the
// world position see the same place. A thing held up to be looked at is
// still: every value its shaders take from the world (the wind, the land's
// clock, the wet, the snow) is held as it was when the card opened while the
// view draws, and given back after; what moves by its instances (snow
// settling on a tree) is copied as it was. The scene's environment belongs
// to the main context and cannot be shared with this one: the view has a
// neutral room of its own to reflect.
//
// Beside anything larger than a person can hold stands a surveyor's ranging
// pole, two metres in bands of twenty centimetres: the only way, in an empty
// card, to tell a tree in a pot from a tree on a hill.
//
// What is a thing (ask.ts): a merged piece is its run of the merged
// geometry; an instance is that one instance; a group with a name is the
// whole group when it is no larger than a room; anything larger (the land,
// a long wall, a roof) is the piece of it round the point asked about.
//
// Nothing here imports Vue.

import {
  WebGLRenderer, Scene, PerspectiveCamera, Mesh, InstancedMesh, BatchedMesh, Group, Object3D, BufferGeometry, BufferAttribute,
  HemisphereLight, DirectionalLight, Color, Vector3, Vector4, Box3, Sphere, Matrix4, Plane, CanvasTexture, PlaneGeometry,
  MeshBasicMaterial, PMREMGenerator, InstancedBufferAttribute, NeutralToneMapping, SRGBColorSpace, DataTexture, RGBAFormat, UnsignedByteType, HalfFloatType, FloatType,
  LinearMipmapLinearFilter, CylinderGeometry, MeshStandardMaterial, NearestFilter, ShaderLib,
  type Material, type IUniform, type WebGLRenderTarget, type Texture
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { solid, type Answer } from './ask'

/** The card's ground: a little darker than its paper. */
const GROUND = '#ddd0b6'
/** A thing with a name is shown whole up to this radius (units of 40 cm); past it, a piece round the point asked about. */
const WHOLE = 16
/** How far round the point asked about the piece of a large thing reaches. */
const PATCH = 2.4
/** World units to the metre. */
const M = 2.5
/** Past this size (its height or its breadth) a thing is more than a person can hold, and the pole stands beside it. */
const HOLD = 1.2 * M
/** The ranging pole: two metres, ten bands. */
const POLE = { h: 2 * M, bands: 10, red: [150, 72, 58], white: [232, 226, 212] }

/** Which of three's own shaders a built-in material is drawn with: its uniforms are three's, set from the material each frame. */
const OWN: Record<string, string> = {
  MeshDepthMaterial: 'depth', MeshDistanceMaterial: 'distance', MeshNormalMaterial: 'normal', MeshBasicMaterial: 'basic', MeshLambertMaterial: 'lambert',
  MeshPhongMaterial: 'phong', MeshToonMaterial: 'toon', MeshStandardMaterial: 'physical', MeshPhysicalMaterial: 'physical', MeshMatcapMaterial: 'matcap',
  LineBasicMaterial: 'basic', LineDashedMaterial: 'dashed', PointsMaterial: 'points', ShadowMaterial: 'shadow', SpriteMaterial: 'sprite'
}

/** What the world changes on a material as it goes (wet darkens and glosses, frost and dust pale): held as it was when the card opened. */
const PROPS = ['color', 'emissive', 'roughness', 'metalness', 'emissiveIntensity', 'opacity', 'envMapIntensity'] as const

/** A copy of a uniform's value to hold, or undefined for what is not held (textures, which are swapped instead; nothing). */
function hold (v: unknown): unknown {
  if (typeof v === 'number' || typeof v === 'boolean') { return v }
  if (!v || typeof v !== 'object' || (v as Texture).isTexture) { return undefined }
  if (Array.isArray(v)) {
    if (v.some(x => x && typeof x === 'object' && ((x as Texture).isTexture || typeof (x as { clone?: unknown }).clone !== 'function'))) { return undefined }
    return v.map(x => (x && typeof x === 'object') ? (x as { clone(): unknown }).clone() : x)
  }
  if (ArrayBuffer.isView(v)) { return (v as Float32Array).slice() }
  const c = v as { clone?: () => unknown }
  return typeof c.clone === 'function' ? c.clone() : undefined
}

let live = 0
/** How many of these views are alive: the test that a closed card lets its renderer go reads it. */
export const lookLive = () => live

/**
 * What the view borrows from the scene for as long as it draws: the wind to
 * hold still, the sun the leaves glow by, and the main renderer, only to read
 * back the textures it baked (surfaces.ts), which live in its context.
 */
export interface LookWorld { wind: IUniform[], sunDir: IUniform<Vector3>, sun: IUniform<number>, main: WebGLRenderer }

/** Somewhere a texture is held: a material's property, or a uniform's value. */
interface Swap { obj: Record<string, unknown>, prop: string, orig: Texture, sub: Texture }

type Listeners = { _listeners?: Record<string, Array<(e: unknown) => void>> }
const disposeListeners = (m: Material) => [...((m as unknown as Listeners)._listeners?.dispose ?? [])]

export class LookView {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(30, 1, 0.01, 400)
  private controls: OrbitControls
  private env: WebGLRenderTarget
  private made: { geos: BufferGeometry[], mats: Material[], texs: Texture[], objs: Array<InstancedMesh | BatchedMesh> } = { geos: [], mats: [], texs: [], objs: [] }
  /** The scene's materials drawn here, and the listeners this renderer put on them. */
  private borrowed = new Set<Material>()
  private mine = new Set<(e: unknown) => void>()
  private raf = 0
  private last = 0
  private dirty = true
  private ready = false
  private gone = false
  private ro: ResizeObserver
  private sunDir = new Vector3()
  private key: DirectionalLight
  private aim = new Object3D()
  /** The world's uniforms the borrowed shaders read, and the values they had when the card opened. */
  private held = new Map<IUniform, unknown>()
  private was: unknown[] = []
  /** And the materials' own values, likewise. */
  private props = new Map<Record<string, unknown>, Array<[string, unknown]>>()
  private propsWas: unknown[] = []
  /** Textures drawn into by the main renderer, read back once into textures of this context; put in place only while this view draws. */
  private copies = new Map<Texture, Texture | null>()
  private swaps: Swap[] = []
  /** Whether the ranging pole stands beside the thing. */
  private scaled = false

  constructor (private canvas: HTMLCanvasElement, a: Answer, private world: LookWorld, from?: Vector3) {
    const r = this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: false })
    live++
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    r.toneMapping = NeutralToneMapping
    r.outputColorSpace = SRGBColorSpace
    r.shadowMap.enabled = false
    this.scene.background = new Color(GROUND)
    const pmrem = new PMREMGenerator(r)
    const room = new RoomEnvironment()
    this.env = pmrem.fromScene(room, 0.04)
    room.dispose()
    pmrem.dispose()
    this.scene.environment = this.env.texture
    this.scene.environmentIntensity = 0.55

    // A soft light from the sky, and one from over the viewer's left shoulder, moving with the eye.
    this.scene.add(new HemisphereLight('#fff6e8', '#8d806c', 1.1))
    this.key = new DirectionalLight('#fff3e2', 1.9)
    this.key.position.set(-0.8, 1.4, 1)
    this.key.target = this.aim
    this.camera.add(this.key)
    this.scene.add(this.camera, this.aim)

    // The thing, and where to look at it from.
    const { root, sphere, crop, box } = this.subject(a)
    this.scene.add(root)
    const foot = !crop && !box.isEmpty() ? this.pole(box, sphere, from) : null
    this.scaled = !!foot
    if (crop) {
      const p = a.point
      r.clippingPlanes = [
        new Plane(new Vector3(1, 0, 0), -(p.x - PATCH)), new Plane(new Vector3(-1, 0, 0), p.x + PATCH),
        new Plane(new Vector3(0, 1, 0), -(p.y - PATCH)), new Plane(new Vector3(0, -1, 0), p.y + PATCH),
        new Plane(new Vector3(0, 0, 1), -(p.z - PATCH)), new Plane(new Vector3(0, 0, -1), p.z + PATCH)
      ]
    } else {
      this.ground(root, sphere, foot)
    }
    this.aim.position.copy(sphere.center)
    const c = this.controls = new OrbitControls(this.camera, canvas)
    c.target.copy(sphere.center)
    const dir = (from ? from.clone().sub(sphere.center) : new Vector3(0.6, 0.5, 1))
    dir.y = Math.max(dir.y, 0.35 * Math.hypot(dir.x, dir.z) + 0.01)
    dir.normalize()
    const dist = sphere.radius / Math.sin((this.camera.fov / 2) * Math.PI / 180) * 1.08
    this.camera.near = Math.max(dist / 400, 0.005)
    this.camera.far = dist * 6 + sphere.radius * 4
    this.camera.updateProjectionMatrix()
    this.camera.position.copy(sphere.center).addScaledVector(dir, dist)
    c.enableDamping = true
    c.dampingFactor = 0.1
    c.screenSpacePanning = true
    c.minDistance = sphere.radius * 0.25
    c.maxDistance = dist * 3.5
    c.rotateSpeed = 0.8
    c.autoRotate = true
    c.autoRotateSpeed = 1.6
    c.update()
    c.saveState()
    // Touched, it stops turning by itself.
    c.addEventListener('start', this.onStart)
    c.addEventListener('change', this.onChange)
    // Every drag and wheel that begins here is the view's alone.
    canvas.addEventListener('wheel', this.swallow, { passive: false })
    canvas.addEventListener('pointerdown', this.hold)
    for (const u of this.world.wind) { this.keep(u) }

    this.ro = new ResizeObserver(() => this.fit())
    this.ro.observe(canvas)
    this.fit()
    void this.compile()
  }

  /** Shaders built off the main thread where the browser can, before the first picture. */
  private async compile () {
    const mats = new Set<Material>()
    this.scene.traverse((o) => {
      const m = (o as Mesh).material
      if (m) { for (const x of Array.isArray(m) ? m : [m]) { mats.add(x) } }
    })
    for (const m of mats) { if (!this.made.mats.includes(m)) { this.borrow(m as unknown as Record<string, unknown>) } }
    const before = new Map<Material, Set<unknown>>()
    for (const m of mats) { before.set(m, new Set(disposeListeners(m))) }
    this.swapIn()
    const done = this.renderer.compileAsync(this.scene, this.camera)
    // The renderer listens on each material from the moment it first sees it: note which listeners are its own.
    for (const m of mats) {
      if (this.made.mats.includes(m)) { continue }
      this.borrowed.add(m)
      for (const f of disposeListeners(m)) { if (!before.get(m)?.has(f)) { this.mine.add(f) } }
      // Uniforms a material's own shader patch made (onBeforeCompile) are known only now.
      const own = (this.renderer.properties.get(m) as { uniforms?: Record<string, IUniform> }).uniforms
      if (own) { for (const u of Object.values(own)) { this.borrow(u as unknown as Record<string, unknown>, ['value']) } }
      // The world's own inputs to its shaders (not three's, which it sets from the material each frame): held as they are now.
      // (A shader material of the world's own may take three's lights and fog too: those are three's, as on a built-in.)
      const lib = (ShaderLib as Record<string, { uniforms: Record<string, IUniform> }>)[OWN[m.type] ?? 'physical']?.uniforms ?? {}
      const all = own ?? (m as unknown as { uniforms?: Record<string, IUniform> }).uniforms
      if (all) { for (const [k, u] of Object.entries(all)) { if (!(k in lib)) { this.keep(u) } } }
      const mp = m as unknown as Record<string, unknown>
      const kept: Array<[string, unknown]> = []
      for (const k of PROPS) { const v = hold(mp[k]); if (v !== undefined) { kept.push([k, v]) } }
      this.props.set(mp, kept)
    }
    this.swapOut()
    try { await done } catch { /* drawn when it can be */ }
    if (this.gone) { return }
    this.ready = true
    this.dirty = true
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.tick)
  }

  private onStart = () => { this.controls.autoRotate = false }
  private onChange = () => { this.dirty = true }
  private swallow = (e: Event) => { e.preventDefault(); e.stopPropagation() }
  private hold = (e: PointerEvent) => { e.stopPropagation() }

  private fit () {
    const w = Math.max(1, this.canvas.clientWidth); const h = Math.max(1, this.canvas.clientHeight)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.dirty = true
  }

  private tick = (now: number) => {
    if (this.gone) { return }
    this.raf = requestAnimationFrame(this.tick)
    const dt = Math.min(0.1, (now - this.last) / 1000)
    this.last = now
    if (this.controls.update(dt) || this.dirty) { this.draw() }
  }

  /** Hold a uniform of the world's at its value now, for as long as the view lives; the sun is this view's own. */
  private keep (u: IUniform | undefined) {
    if (!u || typeof u !== 'object' || this.held.has(u) || u === this.world.sunDir || u === this.world.sun) { return }
    const v = hold(u.value)
    if (v !== undefined) { this.held.set(u, v) }
  }

  /** One picture, with the world held as it was when the card opened and the sun where this view's light is. */
  private draw () {
    this.dirty = false
    const w = this.world
    const dirWas = w.sunDir.value.clone(); const sunWas = w.sun.value
    // Put by reference and given back by reference: what the world wrote meanwhile is untouched.
    let i = 0
    for (const [u, v] of this.held) { this.was[i++] = u.value; u.value = v }
    let j = 0
    for (const [m, kept] of this.props) { for (const [k, v] of kept) { this.propsWas[j++] = m[k]; m[k] = v } }
    this.camera.updateMatrixWorld()
    this.key.getWorldPosition(this.sunDir).sub(this.aim.position).normalize().transformDirection(this.camera.matrixWorldInverse)
    w.sunDir.value.copy(this.sunDir)
    w.sun.value = 0.6
    this.swapIn()
    this.renderer.render(this.scene, this.camera)
    this.swapOut()
    i = 0
    for (const u of this.held.keys()) { u.value = this.was[i++] }
    j = 0
    for (const [m, kept] of this.props) { for (const [k] of kept) { m[k] = this.propsWas[j++] } }
    w.sunDir.value.copy(dirWas); w.sun.value = sunWas
  }

  /** Note the baked textures an object holds (a material's maps, a uniform's value), with copies of them for this context. */
  private borrow (obj: Record<string, unknown>, props: string[] = Object.keys(obj)) {
    for (const k of props) {
      const t = obj[k] as Texture | undefined
      if (t && t.isTexture && t.isRenderTargetTexture && !this.swaps.some(w => w.obj === obj && w.prop === k)) {
        const sub = this.copyOf(t)
        if (sub) { this.swaps.push({ obj, prop: k, orig: t, sub }) }
      }
    }
    // A shader material's uniforms are its own objects: look in them too.
    const u = obj.uniforms as Record<string, IUniform> | undefined
    if (u && typeof u === 'object' && props.length > 1) { for (const x of Object.values(u)) { if (x && typeof x === 'object') { this.borrow(x as unknown as Record<string, unknown>, ['value']) } } }
  }

  /** A texture the main renderer drew, read back from its context into one of this context. */
  private copyOf (t: Texture): Texture | null {
    if (this.copies.has(t)) { return this.copies.get(t) ?? null }
    let out: Texture | null = null
    const rt = t.renderTarget as WebGLRenderTarget | null
    if (rt && rt.isWebGLRenderTarget && !(rt as unknown as { isWebGLCubeRenderTarget?: boolean }).isWebGLCubeRenderTarget && rt.depth <= 1) {
      const w = rt.width; const h = rt.height
      const data = t.type === UnsignedByteType ? new Uint8Array(w * h * 4) : t.type === HalfFloatType ? new Uint16Array(w * h * 4) : t.type === FloatType ? new Float32Array(w * h * 4) : null
      if (data) {
        this.world.main.readRenderTargetPixels(rt, 0, 0, w, h, data, undefined, Math.max(0, rt.textures.indexOf(t)))
        const d = new DataTexture(data, w, h, RGBAFormat, t.type)
        d.wrapS = t.wrapS; d.wrapT = t.wrapT; d.magFilter = t.magFilter; d.anisotropy = t.anisotropy
        d.colorSpace = t.colorSpace; d.channel = t.channel; d.mapping = t.mapping
        d.offset.copy(t.offset); d.repeat.copy(t.repeat); d.center.copy(t.center); d.rotation = t.rotation
        d.matrixAutoUpdate = t.matrixAutoUpdate; d.matrix.copy(t.matrix)
        d.generateMipmaps = t.type === UnsignedByteType
        d.minFilter = d.generateMipmaps ? LinearMipmapLinearFilter : t.minFilter
        d.flipY = false
        d.needsUpdate = true
        this.made.texs.push(d)
        out = d
      }
    }
    this.copies.set(t, out)
    return out
  }

  private swapIn () { for (const w of this.swaps) { w.obj[w.prop] = w.sub } }
  private swapOut () { for (const w of this.swaps) { w.obj[w.prop] = w.orig } }

  /** Back to the first view, still. */
  reset () {
    this.controls.autoRotate = false
    // What is left of a turn still easing out is dropped, so the view comes to rest where it began.
    const c = this.controls as unknown as { _sphericalDelta?: { set(x: number, y: number, z: number): void }, _panOffset?: { set(x: number, y: number, z: number): void } }
    c._sphericalDelta?.set(0, 0, 0); c._panOffset?.set(0, 0, 0)
    this.controls.reset()
    this.dirty = true
  }

  /** For checks: draw now and read the centre pixel, the background, a fingerprint of the picture, what the drawing cost and holds, and whether the pole stands. */
  sample () {
    if (!this.ready) { return { ready: false } }
    this.draw()
    const gl = this.renderer.getContext()
    const W = gl.drawingBufferWidth; const H = gl.drawingBufferHeight
    const px = new Uint8Array(W * H * 4)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px)
    let print = 0
    for (let i = 0; i < px.length; i += 4 * 97) { print = (print * 31 + (px[i] as number) + (px[i + 1] as number) * 3 + (px[i + 2] as number) * 7) % 1000000007 }
    const at = (x: number, y: number) => Array.from(px.subarray((y * W + x) * 4, (y * W + x) * 4 + 3))
    const info = this.renderer.info.render
    const p = this.camera.position.clone().sub(this.controls.target)
    return { ready: true, centre: at(W >> 1, H >> 1), corner: at(2, H - 3), print, calls: info.calls, triangles: info.triangles, size: [W, H], turning: this.controls.autoRotate, pole: this.scaled, memory: { ...this.renderer.info.memory }, round: Math.round(Math.atan2(p.x, p.z) * 1000), up: Math.round(p.y * 1000 / p.length()) }
  }

  dispose () {
    if (this.gone) { return }
    this.gone = true
    live--
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
    this.canvas.removeEventListener('wheel', this.swallow)
    this.canvas.removeEventListener('pointerdown', this.hold)
    this.controls.removeEventListener('start', this.onStart)
    this.controls.removeEventListener('change', this.onChange)
    this.controls.dispose()
    // The renderer first, while its context lives: it lets go of everything it put on the card.
    this.renderer.dispose()
    // Its listeners on the scene's own materials go with it, so nothing of it is kept alive.
    for (const m of this.borrowed) { for (const f of this.mine) { m.removeEventListener('dispose', f) } }
    for (const g of this.made.geos) { g.dispose() }
    for (const m of this.made.mats) { m.dispose() }
    for (const t of this.made.texs) { t.dispose() }
    for (const o of this.made.objs) { o.dispose() }
    this.env.dispose()
    this.renderer.forceContextLoss()
    this.scene.clear()
    this.borrowed.clear(); this.mine.clear(); this.held.clear(); this.was.length = 0; this.props.clear(); this.propsWas.length = 0
  }

  // ---------------------------------------------------------------- the thing

  /** The meshes to draw, at their places in the world; the sphere to frame; whether it is a piece cut from something larger. */
  private subject (a: Answer): { root: Group, sphere: Sphere, crop: boolean, box: Box3 } {
    const root = new Group()
    const put = (o: Mesh, m: Matrix4) => {
      o.matrixAutoUpdate = false
      o.matrix.copy(m)
      o.frustumCulled = false
      root.add(o)
      return o
    }
    const box = new Box3()
    const skip = new Set<Object3D>()
    /** One instance, or one piece of a merged mesh, is one thing however large: never cut down. */
    let single = false

    if (a.range) {
      // A piece of a merged geometry: the same buffers, drawn over its own run only.
      const src = a.mesh.geometry
      const g = new BufferGeometry()
      for (const [k, v] of Object.entries(src.attributes)) { g.setAttribute(k, v) }
      g.setIndex(src.index)
      g.setDrawRange(a.range.start, a.range.count)
      this.made.geos.push(g)
      put(new Mesh(g, a.mesh.material), a.mesh.matrixWorld)
      boxOfRange(src, a.range.start, a.range.count, a.mesh.matrixWorld, box)
      single = true
    } else if (a.batch && a.batchId !== undefined) {
      this.batchInstance(a.batch as unknown as BatchedMesh, a.batchId, put, box)
      single = true
    } else {
      // A named group no larger than a room is shown whole.
      const whole = new Box3()
      if (a.owner !== a.mesh) { a.owner.updateWorldMatrix(true, true); whole.setFromObject(a.owner) }
      const ownerFits = a.owner !== a.mesh && !whole.isEmpty() && whole.getBoundingSphere(new Sphere()).radius <= WHOLE
      if (ownerFits) {
        a.owner.traverseVisible((o) => {
          const m = o as Mesh & { isMesh?: boolean, isBatchedMesh?: boolean, isInstancedMesh?: boolean }
          // What is drawn only into the sun's shadow (on a layer of its own) is not drawn here.
          if (!m.isMesh || m.isBatchedMesh || !solid(m, skip) || !(m.layers.mask & 1)) { return }
          const pos = m.geometry.getAttribute('position')
          if (!pos || pos.count === 0) { return }
          if (m.isInstancedMesh) {
            const src = m as unknown as InstancedMesh
            if (!src.count) { return }
            const im = new InstancedMesh(src.geometry, src.material, src.count)
            // Its instances as they are now: snow that settles or slides on the tree in the world does not move here.
            im.instanceMatrix = new InstancedBufferAttribute((src.instanceMatrix.array as Float32Array).slice(0, src.count * 16), 16)
            if (src.instanceColor) { im.instanceColor = new InstancedBufferAttribute((src.instanceColor.array as Float32Array).slice(0, src.count * 3), 3) }
            this.made.objs.push(im)
            put(im, src.matrixWorld)
            src.computeBoundingBox()
            box.union((src.boundingBox as Box3).clone().applyMatrix4(src.matrixWorld))
          } else {
            put(new Mesh(m.geometry, m.material), m.matrixWorld)
            if (!m.geometry.boundingBox) { m.geometry.computeBoundingBox() }
            box.union((m.geometry.boundingBox as Box3).clone().applyMatrix4(m.matrixWorld))
          }
        })
      } else if ((a.mesh as unknown as { isInstancedMesh?: boolean }).isInstancedMesh && a.instanceId !== undefined) {
        // One of many alike: that one, with its own per-instance values, in its finest shape if a coarser one is drawn now.
        const src = a.mesh as unknown as InstancedMesh
        const fine = (src.userData.fine as BufferGeometry | undefined) ?? src.geometry
        const g = new BufferGeometry()
        for (const [k, v] of Object.entries(fine.attributes)) { if (!(v as InstancedBufferAttribute).isInstancedBufferAttribute) { g.setAttribute(k, v) } }
        g.setIndex(fine.index)
        for (const [k, v] of Object.entries(src.geometry.attributes)) {
          const at = v as InstancedBufferAttribute
          if (at.isInstancedBufferAttribute) { const n = at.itemSize; g.setAttribute(k, new InstancedBufferAttribute(at.array.slice(a.instanceId * n, (a.instanceId + 1) * n), n, at.normalized)) }
        }
        for (const grp of fine.groups) { g.addGroup(grp.start, grp.count, grp.materialIndex) }
        this.made.geos.push(g)
        const im = new InstancedMesh(g, src.material, 1)
        const m4 = new Matrix4()
        src.getMatrixAt(a.instanceId, m4)
        im.setMatrixAt(0, m4)
        if (src.instanceColor) { const c = new Color(); src.getColorAt(a.instanceId, c); im.setColorAt(0, c) }
        this.made.objs.push(im)
        put(im, src.matrixWorld)
        g.computeBoundingBox()
        box.copy(g.boundingBox as Box3).applyMatrix4(m4).applyMatrix4(src.matrixWorld)
        single = true
      } else {
        const m = a.mesh
        put(new Mesh(m.geometry, m.material), m.matrixWorld)
        if (!m.geometry.boundingBox) { m.geometry.computeBoundingBox() }
        box.copy(m.geometry.boundingBox as Box3).applyMatrix4(m.matrixWorld)
      }
    }
    root.updateMatrixWorld(true)
    const sphere = box.isEmpty() ? new Sphere(a.point.clone(), 0.5) : box.getBoundingSphere(new Sphere())
    if (sphere.radius > WHOLE && !single) { return { root, sphere: new Sphere(a.point.clone(), PATCH * 1.2), crop: true, box } }
    sphere.radius = Math.max(sphere.radius, 0.02)
    return { root, sphere, crop: false, box }
  }

  /** One instance of the forest's batch: its shape copied out, in a batch of its own, so its own shader draws it. */
  private batchInstance (b: BatchedMesh, id: number, put: (o: Mesh, m: Matrix4) => Mesh, box: Box3) {
    const shape = b.getGeometryIdAt(id)
    const r = b.getGeometryRangeAt(shape) as { vertexStart: number, vertexCount: number, start: number, count: number }
    const src = b.geometry
    const g = new BufferGeometry()
    for (const [k, v] of Object.entries(src.attributes)) {
      const at = v as BufferAttribute
      const n = at.itemSize
      g.setAttribute(k, new BufferAttribute(at.array.slice(r.vertexStart * n, (r.vertexStart + r.vertexCount) * n), n, at.normalized))
    }
    if (src.index) {
      const ix = src.index.array.slice(r.start, r.start + r.count)
      for (let i = 0; i < ix.length; i++) { ix[i] = (ix[i] as number) - r.vertexStart }
      g.setIndex(new BufferAttribute(ix, 1))
    }
    const one = new BatchedMesh(1, r.vertexCount, g.index ? g.index.count : r.vertexCount, b.material)
    const gid = one.addGeometry(g)
    const iid = one.addInstance(gid)
    const m4 = new Matrix4()
    b.getMatrixAt(id, m4)
    one.setMatrixAt(iid, m4)
    const c = new Vector4()
    try { b.getColorAt(id, c); one.setColorAt(iid, c) } catch { /* no colours */ }
    one.perObjectFrustumCulled = false
    g.dispose()
    this.made.objs.push(one)
    put(one as unknown as Mesh, b.matrixWorld)
    g.computeBoundingBox()
    box.copy(g.boundingBox as Box3).applyMatrix4(m4).applyMatrix4(b.matrixWorld)
  }

  /**
   * A ranging pole standing on the ground beside a thing larger than a person
   * can hold, to the right of it as first seen, a little clear of it; the
   * sphere framed keeps its middle and grows to take it in. Drawn true to size, but never thinner
   * than the eye can find at the card's scale.
   */
  private pole (box: Box3, sphere: Sphere, from?: Vector3): { at: Vector3, r: number } | null {
    const size = box.getSize(new Vector3())
    if (Math.max(size.x, size.y, size.z) < HOLD) { return null }
    const look = (from ? sphere.center.clone().sub(from) : new Vector3(-0.6, 0, -1)).setY(0)
    if (look.lengthSq() < 1e-6) { look.set(0, 0, -1) }
    look.normalize()
    const right = new Vector3(-look.z, 0, look.x)
    // Clear of the thing's footprint along that side, by a little more than the pole's own height would make it crowd.
    const half = Math.abs(right.x) * size.x / 2 + Math.abs(right.z) * size.z / 2
    const at = box.getCenter(new Vector3()).addScaledVector(right, half + Math.max(0.35 * M, Math.min(size.x, size.z) * 0.12))
    at.y = box.min.y
    const r = Math.max(0.015 * M, sphere.radius * 0.008)
    const geo = new CylinderGeometry(r, r, POLE.h, 10, 1).translate(0, POLE.h / 2, 0)
    const n = POLE.bands
    const px = new Uint8Array(n * 4)
    for (let i = 0; i < n; i++) { const c = i % 2 ? POLE.white : POLE.red; px.set([c[0] as number, c[1] as number, c[2] as number, 255], i * 4) }
    const tex = new DataTexture(px, 1, n, RGBAFormat, UnsignedByteType)
    tex.magFilter = tex.minFilter = NearestFilter
    tex.colorSpace = SRGBColorSpace
    tex.needsUpdate = true
    const mat = new MeshStandardMaterial({ map: tex, roughness: 0.7, metalness: 0 })
    const mesh = new Mesh(geo, mat)
    mesh.position.copy(at)
    this.made.geos.push(geo); this.made.mats.push(mat); this.made.texs.push(tex)
    this.scene.add(mesh)
    // The thing stays in the middle of the view; the view widens to take the pole in beside it.
    const c = sphere.center
    sphere.radius = Math.max(sphere.radius, c.distanceTo(at) + r, c.distanceTo(at.clone().setY(at.y + POLE.h)) + r)
    return { at, r }
  }

  /** A soft shadow on a plain ground under the thing. */
  private ground (root: Group, s: Sphere, pole: { at: Vector3, r: number } | null) {
    const box = new Box3().setFromObject(root)
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const x = c.getContext('2d') as CanvasRenderingContext2D
    const grad = x.createRadialGradient(64, 64, 0, 64, 64, 64)
    grad.addColorStop(0, 'rgba(48, 36, 22, 0.42)')
    grad.addColorStop(0.45, 'rgba(48, 36, 22, 0.2)')
    grad.addColorStop(1, 'rgba(48, 36, 22, 0)')
    x.fillStyle = grad
    x.fillRect(0, 0, 128, 128)
    const tex = new CanvasTexture(c)
    tex.colorSpace = SRGBColorSpace
    const geo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    const mat = new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })
    const shadow = new Mesh(geo, mat)
    const w = Math.max(box.max.x - box.min.x, box.max.z - box.min.z, s.radius) * 1.5
    shadow.scale.set(w, 1, w)
    shadow.position.set((box.min.x + box.max.x) / 2, (box.isEmpty() ? s.center.y - s.radius : box.min.y) - 0.002, (box.min.z + box.max.z) / 2)
    shadow.renderOrder = -1
    this.made.geos.push(geo); this.made.mats.push(mat); this.made.texs.push(tex)
    this.scene.add(shadow)
    if (pole) {
      // The pole stands on the same ground: a little shade at its foot.
      const at = new Mesh(geo, mat)
      at.scale.set(pole.r * 9, 1, pole.r * 9)
      at.position.copy(pole.at).setY(shadow.position.y)
      at.renderOrder = -1
      this.scene.add(at)
    }
  }
}

/** The world box of a run of an indexed geometry. */
function boxOfRange (g: BufferGeometry, start: number, count: number, m: Matrix4, out: Box3) {
  const pos = g.getAttribute('position'); const idx = g.index
  const v = new Vector3()
  out.makeEmpty()
  if (!idx) { return out }
  for (let i = start; i < start + count; i++) { out.expandByPoint(v.fromBufferAttribute(pos, idx.getX(i))) }
  return out.applyMatrix4(m)
}
