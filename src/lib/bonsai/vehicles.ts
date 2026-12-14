// Where the owner's car and his kei truck stand: on the open ground east of
// the house (landform.ts, YARD), the Crown on a patch of gravel with its nose
// to the road, backed in against a concrete wheel stop as a careful driver
// parks; the truck nearer the gate, left at a casual angle as a working
// vehicle is. A soft contact shadow under each, the tyres' prints darker; a
// few old oil spots on the gravel. The yard itself is another piece's work:
// this lays only the modest patch the vehicles need.
//
// Cost: each vehicle is one opaque draw and one of glass (vehicleParts.ts),
// at three levels of detail by the eye's distance; its sun shadow is one
// coarse hull on the shadow-only layer; the contact shadows, the oil and the
// wheel stop are left out from far away. From inside the house nothing is
// drawn: the yard is behind the garden wall.

import {
  Group, Mesh, PlaneGeometry, MeshBasicMaterial, MeshStandardMaterial, CanvasTexture, SRGBColorSpace, Vector3, type Camera, type BufferGeometry, type Material
} from 'three'
import { Vehicle, vehicleMaterial, glassMaterial, M } from './vehicleParts'
import { crownSpec } from './car'
import { keiSpec } from './keiTruck'
import { heightAt, YARD, SHELF } from './landform'
import { indoors } from './light'
import { canvas } from './textures'
import { easedBox } from './variationShapes'
import { surface } from './surfaces'
import { weathered } from './precip'
import { makeRng, rand } from './rng'

export interface Vehicles {
  group: Group
  crown: Vehicle
  kei: Vehicle
  setView (view: 'room' | 'out' | 'aerial'): void
  update (camera: Camera): void
  dispose (): void
}

/** Where they stand: [x, z] of the root (mid-wheelbase), the heading (radians about y, 0 is +x: north, toward the road). */
export const PARKED = {
  crown: { x: 9.2, z: -17.2, yaw: 0.02 },
  kei: { x: 17.6, z: -13.4, yaw: 0.42 }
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

export function buildVehicles (seed: number): Vehicles {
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
  const kei = make(keiSpec())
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
  const patchGeo = new PlaneGeometry(6.6 * M, 3.4 * M, 24, 12)
  patchGeo.rotateX(-Math.PI / 2)
  {
    const pos = patchGeo.getAttribute('position')
    const uv = patchGeo.getAttribute('uv')
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i); const z = pos.getZ(i)
      // Ragged edges: the gravel thins out into the earth.
      const ex = Math.abs(x) / (3.3 * M); const ez = Math.abs(z) / (1.7 * M)
      const edge = Math.max(ex, ez)
      const k = edge > 0.92 ? 1 + 0.06 * Math.sin(x * 3.1 + z * 2.3) : 1
      pos.setXYZ(i, x * k, 0.02 - 0.03 * Math.max(0, edge - 0.85), z * k)
      uv.setXY(i, (x * k) / 1, (z * k) / 1)
    }
  }
  const gravel = surface('gravel', { seed: 23, age: 0.6, mapping: 'uv' })
  // Rain darkens it and snow lies on it as on the yard around. The shelf keeps one material per recipe and seed,
  // and this one is the patch's alone: weather it once, however many times the land is built.
  const outside = (m: Material) => { if (!m.userData.weathered) { weathered(m); m.userData.weathered = true } }
  outside(gravel)
  const patch = new Mesh(patchGeo, gravel)
  patch.position.set(pc.x - 0.2 * M, SHELF + 0.005, pc.z)
  patch.rotation.y = pc.yaw
  patch.receiveShadow = true
  patch.name = 'parking'
  patch.userData.info = 'crown'
  g.add(patch)
  disposables.push(patchGeo)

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
  const near = [oil, stop, ...shadows]
  return {
    group: g,
    crown,
    kei,
    setView (v) { view = v },
    update (camera: Camera) {
      camera.getWorldPosition(eye)
      // Inside the house, or looking out from the bonnet room, the yard is behind walls.
      const inside = indoors(eye.x, eye.z) && eye.y < 4.5
      g.visible = view !== 'room' && !inside
      if (!g.visible) { return }
      crown.update(eye); kei.update(eye)
      const far = crown.level === 'far' && kei.level === 'far'
      for (const m of near) { m.visible = !far }
      void YARD
    },
    dispose () {
      crown.dispose(); kei.dispose()
      for (const d of disposables) { d.dispose() }
    }
  }
}
