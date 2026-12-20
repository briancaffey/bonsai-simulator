// Where the owner's car and his kei truck stand: on the open ground east of
// the house (landform.ts, YARD), the Crown on a patch of gravel with its nose
// to the road, backed in against a concrete wheel stop as a careful driver
// parks; the truck nearer the gate, left at a casual angle as a working
// vehicle is. A soft contact shadow under each, the tyres' prints darker; a
// few old oil spots on the gravel; the truck on earth worn bare, two ruts
// leading in from the road. The yard itself is another piece's work:
// this lays only the modest patch the vehicles need.
//
// Cost: each vehicle is one opaque draw and one of glass (vehicleParts.ts),
// at three levels of detail by the eye's distance; its sun shadow is one
// coarse hull on the shadow-only layer. When a vehicle is far its ground
// (the gravel, the truck's worn earth), its contact shadow, the oil and the
// wheel stop are left out, and its far body draws a flat patch in their
// place: from the air the two add four draws, two bodies and two hulls. From
// inside the house nothing is drawn: the yard is behind the garden wall.

import {
  Group, Mesh, PlaneGeometry, BufferGeometry, Float32BufferAttribute, MeshBasicMaterial, MeshStandardMaterial, CanvasTexture, SRGBColorSpace, Vector3, type Camera, type Material
} from 'three'
import { Vehicle, vehicleMaterial, glassMaterial, patchEdge, M } from './vehicleParts'
import { crownSpec, CROWN_PATCH } from './car'
import { keiSpec, KEI_PATCH } from './keiTruck'
import { heightAt, YARD, SHELF } from './landform'
import { indoors } from './light'
import { PARKED as LAID_OUT } from './layout'
import { canvas } from './textures'
import { easedBox } from './variationShapes'
import { surface } from './surfaces'
import { weathered } from './precip'
import { makeRng, rand } from './rng'
import { finish, type Steps } from './steps'

export interface Vehicles {
  group: Group
  crown: Vehicle
  kei: Vehicle
  setView (view: 'room' | 'out' | 'aerial'): void
  /** Whether a point is within `gap` of either vehicle, where it stands now. */
  blocks (x: number, z: number, gap: number): boolean
  update (camera: Camera): void
  dispose (): void
}

/**
 * Where they stand: [x, z] of the root (mid-wheelbase), the heading (radians about y, 0 is +x: north, toward the road).
 * The Crown by the drive-in where the carport will be, the truck at the workroom's big doors (layout.ts).
 */
export const PARKED = LAID_OUT

/** Whether a point (the scene's units) lies within `gap` of a vehicle's footprint, wherever it stands and whichever way it faces. */
export function underVehicle (v: Vehicle, x: number, z: number, gap: number): boolean {
  const e = v.group.matrixWorld.elements
  let fx = e[0] as number; let fz = e[2] as number
  const l = Math.hypot(fx, fz) || 1
  fx /= l; fz /= l
  const dx = x - v.group.position.x; const dz = z - v.group.position.z
  const [hl, hw] = v.spec.footprint
  return Math.abs(dx * fx + dz * fz) < hl * M + gap && Math.abs(dz * fx - dx * fz) < hw * M + gap
}

/** A soft shadow under a vehicle, darker under the tyres: a canvas of its footprint. */
function contactShadow (len: number, wid: number, wheels: Array<[number, number]>, tyreW: number): { mesh: Mesh, dispose (): void } {
  const W = 256; const H = 128
  const { c, ctx } = canvas(W, H)
  const sx = W / (len * 2 + 0.8); const sz = H / (wid * 2 + 0.8)
  const px = (x: number) => W / 2 + x * sx; const pz = (z: number) => H / 2 + z * sz
  // White on black: the green channel is how dark the ground goes. A soft pool under the body, darker under each tyre.
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  ctx.filter = 'blur(9px)'
  ctx.fillStyle = 'rgb(150,150,150)'
  ctx.fillRect(px(-len * 0.9), pz(-wid * 0.82), len * 1.8 * sx, wid * 1.64 * sz)
  ctx.filter = 'blur(3px)'
  ctx.fillStyle = 'rgb(235,235,235)'
  for (const [x, z] of wheels) { ctx.fillRect(px(x - 0.15), pz(z - tyreW / 2), 0.3 * sx, tyreW * sz) }
  ctx.filter = 'none'
  const t = new CanvasTexture(c)
  const geo = new PlaneGeometry(len * 2 + 0.8, wid * 2 + 0.8)
  geo.rotateX(-Math.PI / 2)
  const mat = new MeshBasicMaterial({ alphaMap: t, color: 0x000000, transparent: true, depthWrite: false, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -2 })
  const mesh = new Mesh(geo, mat)
  mesh.position.y = 0.004
  mesh.renderOrder = 1
  mesh.name = 'contactShadow'
  return { mesh, dispose () { geo.dispose(); mat.dispose(); t.dispose() } }
}

export function * buildVehiclesSteps (seed: number): Steps<Vehicles> {
  const g = new Group()
  g.name = 'vehicles'
  g.userData.ownShadow = true
  const disposables: Array<{ dispose (): void }> = []
  const r = makeRng(seed)

  const make = (spec: ReturnType<typeof crownSpec>) => {
    const v = new Vehicle(spec, vehicleMaterial(spec.uniforms), glassMaterial(spec.uniforms, spec.glassTint))
    return v
  }
  const crown = make(crownSpec())
  yield
  const kei = make(keiSpec())
  yield
  const place = (v: Vehicle, p: { x: number, z: number, yaw: number }) => {
    v.group.position.set(p.x, heightAt(p.x, p.z), p.z)
    v.group.rotation.y = p.yaw
    v.group.updateMatrixWorld(true)
    const [hl, hw] = v.spec.footprint
    const wb = v.wheelbase / 2; const tr = v.track / 2
    const cs = contactShadow(hl, hw, [[wb, -tr], [wb, tr], [-wb, -tr], [-wb, tr]], v === crown ? 0.19 : 0.13)
    v.group.add(cs.mesh)
    disposables.push(cs)
    g.add(v.group)
    return cs.mesh
  }
  const shadows = [place(crown, PARKED.crown), place(kei, PARKED.kei)]
  kei.setSteer(-0.18)
  crown.setSteer(0)

  // ------------------------------------------------------------ the patch
  // Gravel laid over the yard's earth where the car stands, its edge ragged; old oil under the engine; a wheel stop.
  const pc = PARKED.crown
  const pk = PARKED.kei
  /** A point in a parked vehicle's own metres, in the scene, on the ground (plus `lift`). */
  const onGround = (p: { x: number, z: number, yaw: number }, x: number, z: number, lift: number) => {
    const c = Math.cos(p.yaw); const sn = Math.sin(p.yaw)
    const wx = p.x + (x * c + z * sn) * M; const wz = p.z + (-x * sn + z * c) * M
    return new Vector3(wx, heightAt(wx, wz) + lift, wz)
  }
  // The gravel: rings from the middle out to its wandering edge; the outer rings sink into the earth a little
  // unevenly, so the edge is where the stones run out, not a cut line.
  const patchGeo = (() => {
    const P = CROWN_PATCH
    const fr = [0, 0.35, 0.65, 0.84, 0.92, 0.97, 1.0, 1.03, 1.07]
    const n = 96
    const pos: number[] = []; const uv: number[] = []; const idx: number[] = []
    for (let i = 0; i < fr.length; i++) {
      for (let k = 0; k <= n; k++) {
        const th = k / n * Math.PI * 2
        const [ex, ez] = patchEdge(P.hl, P.hw, th, P.seed)
        const f = fr[i] as number
        const wob = 0.5 + 0.5 * Math.sin(th * 17 + i * 1.7) * Math.sin(th * 7 + 0.4)
        const lift = f < 0.9 ? 0.022 : 0.022 - (f - 0.9) * (0.35 + 0.5 * wob)
        const w = onGround(pc, P.cx + ex * f, P.cz + ez * f, lift)
        pos.push(w.x, w.y, w.z); uv.push(w.x, w.z)
      }
    }
    for (let i = 0; i < fr.length - 1; i++) {
      for (let k = 0; k < n; k++) {
        const a = i * (n + 1) + k; const b = a + n + 1
        idx.push(a, a + 1, b, a + 1, b + 1, b)
      }
    }
    const gg = new BufferGeometry()
    gg.setAttribute('position', new Float32BufferAttribute(pos, 3))
    gg.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    gg.setIndex(idx)
    gg.computeVertexNormals()
    return gg
  })()
  const gravel = surface('gravel', { seed: 23, age: 0.6, mapping: 'uv' })
  // Rain darkens it and snow lies on it as on the yard around. The shelf keeps one material per recipe and seed,
  // and this one is the patch's alone: weather it once, however many times the land is built.
  const outside = (m: Material) => { if (!m.userData.weathered) { weathered(m); m.userData.weathered = true } }
  outside(gravel)
  const patch = new Mesh(patchGeo, gravel)
  patch.receiveShadow = true
  patch.name = 'parking'
  patch.userData.info = 'crown'
  g.add(patch)
  disposables.push(patchGeo)

  // The truck's ground: grass worn to bare earth where it stands, and two ruts where it comes in from the gate.
  const earth = (() => {
    const P = KEI_PATCH
    const x0 = P.cx - P.hl - 0.4; const x1 = P.cx + P.hl + 3.2; const zw = P.hw + 0.4
    const W = 512; const H = 192
    const { c, ctx } = canvas(W, H)
    const px = (x: number) => (x - x0) / (x1 - x0) * W; const pz = (z: number) => (z + zw) / (2 * zw) * H
    ctx.clearRect(0, 0, W, H)
    // The worn ground: the patch's outline, its edge blurred into the grass.
    ctx.filter = 'blur(10px)'
    ctx.fillStyle = 'rgba(104,86,64,0.92)'
    ctx.beginPath()
    for (let k = 0; k <= 64; k++) {
      const [ex, ez] = patchEdge(P.hl * 0.92, P.hw * 0.85, k / 64 * Math.PI * 2, P.seed)
      if (k === 0) { ctx.moveTo(px(P.cx + ex), pz(P.cz + ez)) } else { ctx.lineTo(px(P.cx + ex), pz(P.cz + ez)) }
    }
    ctx.fill()
    // The ruts: under each track of wheels, from behind the rear axle out past the nose, fading as the grass takes them back.
    ctx.filter = 'blur(3px)'
    for (const z of [-0.585, 0.585]) {
      const gr = ctx.createLinearGradient(px(-1.3), 0, px(x1), 0)
      gr.addColorStop(0, 'rgba(70,56,40,0)'); gr.addColorStop(0.12, 'rgba(70,56,40,0.85)'); gr.addColorStop(0.6, 'rgba(78,62,44,0.75)'); gr.addColorStop(1, 'rgba(80,64,46,0)')
      ctx.fillStyle = gr
      ctx.fillRect(px(-1.3), pz(z - 0.09), px(x1) - px(-1.3), pz(0.09) - pz(-0.09))
    }
    // Specks of grit and a few pale stones.
    ctx.filter = 'none'
    // Only where there is earth already: drawn atop, they keep its feathered alpha.
    ctx.globalCompositeOperation = 'source-atop'
    for (let k = 0; k < 900; k++) {
      ctx.fillStyle = rand(r, 0, 1) > 0.5 ? 'rgba(150,138,118,0.6)' : 'rgba(48,38,28,0.5)'
      ctx.fillRect(rand(r, 0, W), rand(r, 0, H), rand(r, 1, 2.5), rand(r, 1, 2.5))
    }
    ctx.globalCompositeOperation = 'source-over'
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    const nx = 24; const nz = 8
    const pos: number[] = []; const uv: number[] = []; const idx: number[] = []
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j <= nz; j++) {
        const x = x0 + (x1 - x0) * i / nx; const z = -zw + 2 * zw * j / nz
        const w = onGround(pk, x, z, 0.012)
        pos.push(w.x, w.y, w.z); uv.push(i / nx, 1 - j / nz)
      }
    }
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const a = i * (nz + 1) + j; const b = a + nz + 1
        idx.push(a, a + 1, b, a + 1, b + 1, b)
      }
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    const mat = new MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1 })
    outside(mat)
    const m = new Mesh(geo, mat)
    m.receiveShadow = true
    m.renderOrder = 1
    m.name = 'keiGround'
    m.userData.info = 'keitora'
    disposables.push(geo, mat, t)
    return m
  })()
  g.add(earth)

  // Oil: a few dark stains where the engine and the gearbox have stood, old ones paler.
  const oil = (() => {
    const W = 256; const H = 128
    const { c, ctx } = canvas(W, H)
    ctx.clearRect(0, 0, W, H)
    for (let k = 0; k < 7; k++) {
      const x = rand(r, 0.52, 0.75) * W; const y = rand(r, 0.35, 0.65) * H; const rad = rand(r, 6, 18)
      const gr = ctx.createRadialGradient(x, y, 0, x, y, rad)
      const a = rand(r, 0.25, 0.6)
      gr.addColorStop(0, `rgba(8,6,4,${a})`); gr.addColorStop(0.7, `rgba(14,10,6,${a * 0.6})`); gr.addColorStop(1, 'rgba(14,10,6,0)')
      ctx.fillStyle = gr
      ctx.beginPath(); ctx.ellipse(x, y, rad * 1.4, rad, rand(r, 0, 3), 0, Math.PI * 2); ctx.fill()
    }
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    const geo = new PlaneGeometry(4.4 * M, 2.2 * M)
    geo.rotateX(-Math.PI / 2)
    const mat = new MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.25, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1 })
    const m = new Mesh(geo, mat)
    m.position.set(pc.x, SHELF + 0.03, pc.z)
    m.rotation.y = pc.yaw
    m.receiveShadow = true
    m.name = 'oil'
    disposables.push(geo, mat, t)
    return m
  })()
  g.add(oil)

  // The wheel stop: a precast concrete block behind the rear wheels, chipped at its ends.
  const stopGeo = easedBox(1.6 * M, 0.1 * M, 0.14 * M, { lod: 'mid', r: 0.012 * M, seed: 5, wear: 0.6 })
  const concrete = surface('concrete', { seed: 41, age: 0.8, mapping: 'box' })
  outside(concrete)
  const stop = new Mesh(stopGeo as BufferGeometry, concrete)
  {
    const back = -(crown.wheelbase / 2 + 0.62) * M
    stop.position.set(pc.x + Math.cos(pc.yaw) * back, SHELF + 0.05 * M, pc.z - Math.sin(pc.yaw) * back)
    stop.rotation.y = pc.yaw + Math.PI / 2
  }
  stop.receiveShadow = true
  stop.name = 'wheelStop'
  stop.userData.info = 'crown'
  g.add(stop)
  disposables.push(stopGeo as BufferGeometry)

  let view: 'room' | 'out' | 'aerial' = 'out'
  const eye = new Vector3()
  // Each vehicle's own ground and shade go when it is far: its far body draws the patch itself.
  const nearCrown = [patch, oil, stop]
  const nearKei = [earth]
  /** Whether a vehicle stands off its place (by more than a hand, or turned). */
  const away = (v: Vehicle, p: { x: number, z: number, yaw: number }) => {
    const yaw = (v.group.userData.yaw as number | undefined) ?? v.group.rotation.y
    return Math.hypot(v.group.position.x - p.x, v.group.position.z - p.z) > 0.25 || Math.abs(Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw))) > 0.03
  }
  return {
    group: g,
    crown,
    kei,
    setView (v) { view = v },
    blocks: (x, z, gap) => underVehicle(crown, x, z, gap) || underVehicle(kei, x, z, gap),
    update (camera: Camera) {
      camera.getWorldPosition(eye)
      // Inside the house, or looking out from the bonnet room, the yard is behind walls.
      const inside = indoors(eye.x, eye.z) && eye.y < 4.5
      g.visible = view !== 'room' && !inside
      if (!g.visible) { return }
      crown.update(eye); kei.update(eye)
      // Driven away, a vehicle leaves its ground behind: the patch, the oil and the stop are drawn where they lie, and its far body no longer carries them.
      const awayC = away(crown, PARKED.crown); const awayK = away(kei, PARKED.kei)
      crown.spec.uniforms.uAway.value = awayC ? 1 : 0
      kei.spec.uniforms.uAway.value = awayK ? 1 : 0
      for (const m of nearCrown) { if (m) { m.visible = awayC || crown.level !== 'far' } }
      for (const m of nearKei) { if (m) { m.visible = awayK || kei.level !== 'far' } }
      // The contact shade goes with the vehicle.
      if (shadows[0]) { shadows[0].visible = crown.level !== 'far' }
      if (shadows[1]) { shadows[1].visible = kei.level !== 'far' }
      void YARD
    },
    dispose () {
      crown.dispose(); kei.dispose()
      for (const d of disposables) { d.dispose() }
    }
  }
}

/** All at once (`buildVehiclesSteps`, a part at a time). */
export function buildVehicles (seed: number): Vehicles { return finish(buildVehiclesSteps(seed)) }
