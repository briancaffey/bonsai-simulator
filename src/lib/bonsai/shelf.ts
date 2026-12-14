// The shelf view (`/?shelf`, `/?shelf=moss`): a workshop scene that shows
// one surface at a time on a sphere, a hand-sized block with softened edges
// and a slab a little over a metre wide, on a neutral ground in a yard (a
// house wall, an earth wall, trees: something for metal to reflect), under a
// sky rendered here in code. Keys: ← → step through the surfaces, 1–5 the
// light (noon, overcast, low sun, wet, sun behind), V the view (default,
// near, far, grazing, run: eight boards, tiles, stones or blocks side by
// side), W wet on and off. `window.__shelf` lets scripts photograph it.
//
// No Vue here; nothing of it is loaded by the main page.

import {
  ACESFilmicToneMapping, AmbientLight, BackSide, BoxGeometry, BufferGeometry, Color, CylinderGeometry, DirectionalLight, IcosahedronGeometry, InstancedMesh, Matrix4,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Quaternion, Scene, ShaderMaterial, SphereGeometry,
  SRGBColorSpace, Vector3, WebGLRenderer, Group, Float32BufferAttribute, Euler, CircleGeometry,
  type WebGLRenderTarget
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { attachShelf, detachShelf, RECIPES, SURFACE_NAMES, UNIT, type SurfaceName, type SurfaceMaterial } from './surfaces'

type LightName = 'noon' | 'overcast' | 'low' | 'wet' | 'behind'
type ViewName = 'default' | 'near' | 'far' | 'grazing' | 'run'
const VIEWS: ViewName[] = ['default', 'near', 'far', 'grazing', 'run']

interface Sky { sun: Vector3, sunColor: Color, sunI: number, zenith: Color, horizon: Color, ground: Color, glow: number, wet: number, exposure: number }

const deg = Math.PI / 180
const dir = (elev: number, az: number) => new Vector3(Math.cos(elev * deg) * Math.sin(az * deg), Math.sin(elev * deg), Math.cos(elev * deg) * Math.cos(az * deg))

// Radiances are linear and rough: a clear noon sky gives about a fifth of the
// sun's light on the ground, an overcast one about a third of a clear day.
const LIGHTS: Record<LightName, Sky> = {
  noon: { sun: dir(58, 72), sunColor: new Color(1, 0.97, 0.92), sunI: 4.2, zenith: new Color(0.16, 0.3, 0.62), horizon: new Color(0.55, 0.62, 0.72), ground: new Color(0.16, 0.15, 0.13), glow: 0.6, wet: 0, exposure: 0.85 },
  overcast: { sun: dir(55, 35), sunColor: new Color(1, 1, 1), sunI: 0.25, zenith: new Color(0.62, 0.64, 0.68), horizon: new Color(0.42, 0.44, 0.47), ground: new Color(0.09, 0.09, 0.085), glow: 0.1, wet: 0, exposure: 1.35 },
  low: { sun: dir(9, 58), sunColor: new Color(1, 0.62, 0.34), sunI: 2.6, zenith: new Color(0.1, 0.16, 0.36), horizon: new Color(0.62, 0.5, 0.42), ground: new Color(0.09, 0.07, 0.06), glow: 1.6, wet: 0, exposure: 1.0 },
  wet: { sun: dir(55, 35), sunColor: new Color(1, 1, 1), sunI: 0.2, zenith: new Color(0.5, 0.52, 0.56), horizon: new Color(0.34, 0.36, 0.39), ground: new Color(0.06, 0.06, 0.06), glow: 0.1, wet: 1, exposure: 1.5 },
  // Late afternoon sun behind the piece, low: for paper, and for what glows at its edges against the light (moss).
  behind: { sun: dir(22, 195), sunColor: new Color(1, 0.8, 0.6), sunI: 3.2, zenith: new Color(0.12, 0.2, 0.42), horizon: new Color(0.6, 0.55, 0.5), ground: new Color(0.1, 0.09, 0.08), glow: 1.2, wet: 0, exposure: 0.95 }
}

const skyMaterial = () => new ShaderMaterial({
  side: BackSide, depthWrite: false,
  uniforms: { sun: { value: new Vector3() }, sunColor: { value: new Color() }, zenith: { value: new Color() }, horizon: { value: new Color() }, ground: { value: new Color() }, glow: { value: 0 } },
  vertexShader: 'varying vec3 vD; void main () { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform vec3 sun; uniform vec3 sunColor; uniform vec3 zenith; uniform vec3 horizon; uniform vec3 ground; uniform float glow;
    varying vec3 vD;
    void main () {
      vec3 d = normalize(vD);
      float t = max(d.y, 0.0);
      vec3 c = mix(horizon, zenith, pow(t, 0.45));
      float mu = max(dot(d, sun), 0.0);
      c += sunColor * glow * (0.25 * pow(mu, 6.0) + 0.8 * pow(mu, 48.0));
      c += sunColor * smoothstep(0.9997, 0.99985, mu) * 30.0 * glow;
      // The ground below the horizon: a soft grey-brown, lit by the sky.
      vec3 g = ground * (1.0 + 0.3 * mu);
      c = mix(g, c, smoothstep(-0.04, 0.02, d.y));
      gl_FragColor = vec4(c, 1.0);
    }`
})

/** UVs in world units, projected along each face's main axis. */
function worldUV (g: BufferGeometry, scale = 1) {
  const p = g.getAttribute('position'); const n = g.getAttribute('normal')
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)); const ay = Math.abs(n.getY(i)); const az = Math.abs(n.getZ(i))
    let u: number; let v: number
    if (ay >= ax && ay >= az) { u = p.getX(i); v = -p.getZ(i) * Math.sign(n.getY(i) || 1) } else if (ax >= az) { u = -p.getZ(i) * Math.sign(n.getX(i)); v = p.getY(i) } else { u = p.getX(i) * Math.sign(n.getZ(i)); v = p.getY(i) }
    uv[i * 2] = u * scale; uv[i * 2 + 1] = v * scale
  }
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return g
}

// ---------------------------------------------------------------- what is round the bench
//
// Metal shows what is round it, so the bench stands in a yard: the house wall
// behind the eye (white plaster over a dark board skirt, under deep eaves), an
// earth wall to the left, a mass of trees beyond, and the ground. They are lit
// on the processor (each vertex its albedo times the sun and sky it faces), so
// one flat material serves all of them, in the scene and in the environment.

interface Prop { geo: BufferGeometry, albedo: (p: Vector3, i: number) => Color, shade: number }

const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }

function lump (r: number, seed: number) {
  const g = mergeVertices(new IcosahedronGeometry(r, 3).deleteAttribute('normal').deleteAttribute('uv'))
  const p = g.getAttribute('position')
  const v = new Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const k = 1 + 0.18 * Math.sin(v.x * 2.1 / r + seed) * Math.sin(v.y * 2.7 / r + seed * 2) + 0.1 * Math.sin(v.z * 5.3 / r + seed * 3) + 0.06 * Math.sin((v.x + v.y) * 9 / r)
    v.multiplyScalar(k); v.y *= 0.8
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  return g
}

function yard (): Prop[] {
  const U = UNIT
  const at = (g: BufferGeometry, x: number, y: number, z: number, ry = 0) => { g.rotateY(ry); g.translate(x * U, y * U, z * U); return g }
  const plaster = new Color(0.72, 0.7, 0.65); const board = new Color(0.1, 0.075, 0.06); const roof = new Color(0.07, 0.07, 0.075); const earth = new Color(0.36, 0.28, 0.2)
  const props: Prop[] = []
  // The house: 12 m of wall 7 m behind the eye, posts every 1.8 m, a board skirt, eaves 0.9 m deep.
  props.push({ geo: at(new BoxGeometry(12 * U, 1.7 * U, 0.15 * U), -1, 1.85, 7.2), albedo: () => plaster, shade: 1 })
  props.push({ geo: at(new BoxGeometry(12 * U, 1.0 * U, 0.2 * U), -1, 0.5, 7.15), albedo: (_p, i) => board.clone().multiplyScalar(0.85 + 0.3 * rnd(Math.floor(i / 24))), shade: 1 })
  for (let k = 0; k < 7; k++) { props.push({ geo: at(new BoxGeometry(0.12 * U, 2.7 * U, 0.12 * U), -6.4 + k * 1.8, 1.35, 7.05), albedo: () => board, shade: 1 }) }
  props.push({ geo: at(new BoxGeometry(13 * U, 0.25 * U, 1.6 * U), -1, 2.85, 6.6), albedo: () => roof, shade: 0.5 })
  // The earth wall to the left, with its tiled cap.
  props.push({ geo: at(new BoxGeometry(0.3 * U, 1.9 * U, 14 * U), -7.5, 0.95, -1), albedo: () => earth, shade: 1 })
  props.push({ geo: at(new BoxGeometry(0.6 * U, 0.15 * U, 14.2 * U), -7.5, 1.95, -1), albedo: () => roof, shade: 1 })
  // Trees beyond: dark clumps of foliage on a couple of trunks.
  const leaf = (p: Vector3, i: number) => new Color(0.05, 0.075, 0.03).multiplyScalar(0.7 + 0.6 * rnd(i * 0.37 + p.y)).lerp(new Color(0.09, 0.1, 0.04), 0.4 * rnd(i))
  for (let k = 0; k < 9; k++) {
    const x = -7 + k * 1.9 + rnd(k) * 1.2; const z = -10 - rnd(k + 9) * 3; const r = 1.6 + rnd(k + 3) * 1.4; const y = 2.6 + rnd(k + 5) * 3
    props.push({ geo: at(lump(r * U, k), x, y, z, rnd(k) * 6), albedo: leaf, shade: 0.55 })
  }
  for (let k = 0; k < 3; k++) { props.push({ geo: at(new CylinderGeometry(0.12 * U, 0.2 * U, 3 * U, 8), -4 + k * 4.5, 1.5, -10.5 - k), albedo: () => new Color(0.08, 0.06, 0.05), shade: 0.6 }) }
  for (const p of props) { if (p.geo.getAttribute('uv')) { p.geo.deleteAttribute('uv') } }
  return props
}

/** Light the yard's vertices for this sky: albedo times the sun and the sky each faces. */
function lightYard (props: Prop[], L: { sun: Vector3, sunColor: Color, sunI: number, zenith: Color, horizon: Color, ground: Color }) {
  const n = new Vector3(); const p = new Vector3(); const c = new Color(); const sky = new Color(); const up = new Color()
  const top = L.zenith.clone().lerp(L.horizon, 0.4)
  for (const pr of props) {
    const pos = pr.geo.getAttribute('position'); const nor = pr.geo.getAttribute('normal')
    let col = pr.geo.getAttribute('color') as Float32BufferAttribute | undefined
    if (!col) { col = new Float32BufferAttribute(new Float32Array(pos.count * 3), 3); pr.geo.setAttribute('color', col) }
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i); n.fromBufferAttribute(nor, i)
      const a = pr.albedo(p, i)
      up.copy(L.ground).lerp(top, 0.5 + 0.5 * n.y)
      sky.copy(L.horizon).lerp(up, Math.abs(n.y))
      const sunK = Math.max(0, n.dot(L.sun)) * L.sunI / Math.PI * pr.shade
      c.copy(L.sunColor).multiplyScalar(sunK).add(sky).multiply(a)
      col.setXYZ(i, c.r, c.g, c.b)
    }
    col.needsUpdate = true
  }
}

// ---------------------------------------------------------------- a run of eight

/** One smoked pantile (sangawara), about 30 cm square: a trough and a roll, a little thick, in world units. */
function pantile () {
  const U = UNIT; const w = 0.3 * U; const len = 0.3 * U; const t = 0.016 * U; const rise = 0.045 * U
  const nx = 24; const nz = 6
  const lip = w - 0.265 * U
  // The roll and the trough, and the lip that tucks under the next tile's roll.
  const prof = (x: number) => { const u = x / w + 0.5; return rise * (0.5 - 0.5 * Math.cos(u * Math.PI * 2)) * 0.9 + rise * 0.1 * Math.sin(u * Math.PI * 4) - t * 1.2 * (1 - Math.min(1, Math.max(0, (x + w / 2) / (lip * 1.4)))) }
  const pos: number[] = []; const idx: number[] = []
  for (let side = 0; side < 2; side++) {
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) { const x = -w / 2 + w * i / nx; pos.push(x, prof(x) + (side ? 0 : t), len * j / nz) }
    }
    const o = side * (nx + 1) * (nz + 1)
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = o + j * (nx + 1) + i
        if (side) { idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1) } else { idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2) }
      }
    }
  }
  // The lower end's thickness.
  const o = pos.length / 3
  for (let i = 0; i <= nx; i++) { const x = -w / 2 + w * i / nx; pos.push(x, prof(x) + t, 0, x, prof(x), 0) }
  for (let i = 0; i < nx; i++) { const a = o + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  // UVs in world units along the tile's own face.
  const uv: number[] = []
  for (let i = 0; i < pos.length / 3; i++) { uv.push(pos[i * 3] as number, pos[i * 3 + 2] as number) }
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return g
}

/** A river stone: a flattened lump. */
function pebble () {
  const g = new IcosahedronGeometry(0.05 * UNIT, 4)
  const p = g.getAttribute('position'); const v = new Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize()
    const k = 1 + 0.08 * Math.sin(v.x * 3.1 + 1) * Math.sin(v.z * 2.3 + 2) + 0.04 * Math.sin(v.y * 5 + v.x * 4)
    v.multiplyScalar(0.05 * UNIT * k); v.x *= 1.35; v.y *= 0.55
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  return g
}

export function openShelf (host: HTMLElement) {
  host.innerHTML = ''
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const shelf = attachShelf(renderer)
  shelf.timing = true

  const scene = new Scene()
  const camera = new PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.02, 400)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true

  // The sky, drawn as the background and rendered into the environment.
  const skyMat = skyMaterial()
  const skyMesh = new Mesh(new SphereGeometry(150, 48, 24), skyMat)
  scene.add(skyMesh)
  const envScene = new Scene()
  const envSky = new Mesh(new SphereGeometry(120, 48, 24), skyMat)
  envScene.add(envSky)
  const pmrem = new PMREMGenerator(renderer)
  let env: WebGLRenderTarget | null = null
  // The yard, in the scene and (seen from just above the bench) in the environment.
  const props = yard()
  const yardMat = new MeshBasicMaterial({ vertexColors: true })
  const yardGroup = new Group(); const envYard = new Group()
  for (const p of props) { yardGroup.add(new Mesh(p.geo, yardMat)); envYard.add(new Mesh(p.geo, yardMat)) }
  const envGround = new Mesh(new CircleGeometry(60, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: 0x000000 }))
  envYard.add(envGround)
  envYard.position.y = -0.25 * UNIT
  scene.add(yardGroup); envScene.add(envYard)

  const sun = new DirectionalLight(0xffffff, 1)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  const sc = sun.shadow.camera
  sc.left = -5; sc.right = 5; sc.top = 5; sc.bottom = -5; sc.near = 0.5; sc.far = 40
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.02
  scene.add(sun, sun.target)
  scene.add(new AmbientLight(0xffffff, 0))

  // The neutral ground: 18 % grey, matt.
  const groundMat = new MeshStandardMaterial({ color: new Color(0.18, 0.18, 0.18), roughness: 0.95 })
  const ground = new Mesh(new PlaneGeometry(120, 120), groundMat)
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  scene.add(ground)

  // The three pieces, sized in world units (2.5 to a metre).
  const S = 1.2 * UNIT
  const slabGeo = worldUV(new BoxGeometry(S, 0.03 * UNIT, S))
  const bigGeo = worldUV(new BoxGeometry(6 * UNIT, 0.03 * UNIT, 6 * UNIT))
  const blockGeo = worldUV(new RoundedBoxGeometry(0.15 * UNIT, 0.09 * UNIT, 0.11 * UNIT, 4, 0.012 * UNIT))
  const sphereGeo = new SphereGeometry(0.11 * UNIT, 96, 64)
  const set = new Group()
  scene.add(set)
  const slab = new Mesh(slabGeo); const big = new Mesh(bigGeo); const block = new Mesh(blockGeo); const ball = new Mesh(sphereGeo)
  for (const m of [slab, big, block, ball]) { m.castShadow = true; m.receiveShadow = true; set.add(m) }

  // The run: eight of a thing side by side, each its own piece (no two alike, or it is not finished).
  const runGroup = new Group()
  scene.add(runGroup)
  let runWidth = 1
  const tileGeo = pantile(); const pebbleGeo = pebble()
  const clearRun = () => {
    for (const o of [...runGroup.children]) {
      runGroup.remove(o)
      const g = (o as Mesh).geometry
      if (g !== tileGeo && g !== pebbleGeo && g !== blockGeo) { g.dispose() }
      if (o instanceof InstancedMesh) { o.dispose() }
    }
  }
  const buildRun = (R: (typeof RECIPES)[SurfaceName]) => {
    clearRun()
    const upright = R.shelf.pose === 'upright'
    const m4 = new Matrix4(); const q = new Quaternion(); const e = new Euler(); const sc = new Vector3(1, 1, 1); const p = new Vector3()
    if (R.shelf.boards) {
      // Boards: eight, a few millimetres apart, each its own column of the floor (or the fence).
      const bw = R.shelf.boards[0] * UNIT; const gap = 0.006 * UNIT; const pitch = bw + gap; const len = 1.0 * UNIT
      const m = shelf.material(name, { boards: [pitch, 100 * UNIT], side: 0, frame: R.shelf.frame ? { foot: 0, top: len } : undefined })
      mats.push(m)
      for (let i = 0; i < 8; i++) {
        const g = new BoxGeometry(bw, 0.02 * UNIT, len)
        if (upright) { g.rotateX(Math.PI / 2); g.translate((i - 4 + 0.5) * pitch, len / 2 + 0.02 * UNIT, -0.2 * UNIT) } else { g.translate((i - 4 + 0.5) * pitch, 0.01 * UNIT, 0) }
        const b = new Mesh(worldUV(g), m); b.castShadow = true; b.receiveShadow = true
        runGroup.add(b)
      }
      runWidth = 8 * pitch
      return
    }
    const tile = R === RECIPES.roofTile
    const stone = R === RECIPES.riverStone
    const geo = tile ? tileGeo : stone ? pebbleGeo : blockGeo
    const m = shelf.material(name, stone ? { mapping: 'box' } : {})
    mats.push(m)
    const im = new InstancedMesh(geo, m, 8)
    const pitch = tile ? 0.265 * UNIT : stone ? 0.15 * UNIT : 0.19 * UNIT
    for (let i = 0; i < 8; i++) {
      const x = (i - 3.5) * pitch
      if (tile) {
        // Two courses of four on a roof of about 25 degrees, the upper course's lower ends lapping the lower's heads.
        const c = Math.floor(i / 4); const j = i % 4
        const rise = 0.42; const exp = 0.235 * UNIT
        e.set(rise + 0.06, Math.PI, 0.012 * Math.sin(i * 2.3)); p.set((j - 1.5) * pitch, 0.05 * UNIT + c * exp * Math.sin(rise) + 0.02 * UNIT * c, 0.25 * UNIT - c * exp * Math.cos(rise))
      } else if (stone) {
        e.set(0.1 * Math.sin(i * 1.7), i * 1.9, 0.08 * Math.cos(i * 2.9)); p.set(x, 0.026 * UNIT, 0.05 * UNIT * Math.sin(i * 2.1))
        sc.setScalar(0.8 + 0.35 * rnd(i + 0.5))
      } else {
        e.set(0, 0.25 * Math.sin(i * 1.3), 0); p.set(x, 0.045 * UNIT, 0)
      }
      m4.compose(p, q.setFromEuler(e), sc)
      im.setMatrixAt(i, m4)
    }
    im.castShadow = true; im.receiveShadow = true
    runGroup.add(im)
    runWidth = tile ? 4.2 * pitch : 8 * pitch
  }

  let name: SurfaceName = SURFACE_NAMES[0] as SurfaceName
  let light: LightName = 'noon'
  let view: ViewName = 'default'
  let wet = 0
  let mats: SurfaceMaterial[] = []

  const label = document.createElement('div')
  label.style.cssText = 'position:fixed;left:16px;bottom:14px;font:12px/1.5 system-ui,sans-serif;color:rgba(255,255,255,0.82);text-shadow:0 1px 2px rgba(0,0,0,0.7);pointer-events:none;letter-spacing:0.02em'
  host.appendChild(label)

  const pose = () => RECIPES[name].shelf.pose
  const place = () => {
    const upright = pose() === 'upright'
    const far = view === 'far'
    const run = view === 'run'
    slab.visible = !far && !run; big.visible = far; block.visible = !run; ball.visible = !run; runGroup.visible = run
    const target = far ? big : slab
    if (upright) {
      target.rotation.set(Math.PI / 2, 0, 0)
      const w = far ? 6 * UNIT : S
      target.position.set(0, w / 2, -0.35 * UNIT)
      ball.position.set(-0.22 * UNIT, 0.11 * UNIT, 0.1 * UNIT)
      block.position.set(0.2 * UNIT, 0.045 * UNIT, 0.12 * UNIT)
    } else {
      target.rotation.set(0, 0, 0)
      target.position.set(0, 0.015 * UNIT, 0)
      ball.position.set(-0.22 * UNIT, 0.03 * UNIT + 0.11 * UNIT, 0.12 * UNIT)
      block.position.set(0.2 * UNIT, 0.03 * UNIT + 0.045 * UNIT, 0.16 * UNIT)
    }
    block.rotation.y = 0.5
    // The eye.
    const y0 = upright ? 0.45 * UNIT : 0.05 * UNIT
    if (view === 'default') { camera.position.set(0.25 * UNIT, upright ? 0.75 * UNIT : 0.95 * UNIT, 1.45 * UNIT); controls.target.set(0, y0, 0) }
    if (view === 'near') { camera.position.set(0.28 * UNIT, block.position.y + 0.07 * UNIT, block.position.z + 0.12 * UNIT); controls.target.copy(block.position).add(new Vector3(-0.02 * UNIT, 0.02 * UNIT, 0)) }
    if (view === 'far') { camera.position.set(1.2 * UNIT, 1.6 * UNIT, 5 * UNIT); controls.target.set(0, upright ? 1.2 * UNIT : 0, -0.5 * UNIT) }
    if (view === 'grazing') {
      const s = LIGHTS[light].sun
      const away = new Vector3(-s.x, 0, -s.z).normalize()
      camera.position.copy(away.multiplyScalar(0.9 * UNIT)).setY(upright ? 0.4 * UNIT : 0.16 * UNIT)
      if (upright) { camera.position.set(1.1 * UNIT, 0.5 * UNIT, 0.1 * UNIT) }
      controls.target.set(0, upright ? 0.5 * UNIT : 0.02 * UNIT, upright ? -0.35 * UNIT : 0)
    }
    if (run) {
      const d = Math.max(runWidth, 0.9 * UNIT) * (name === 'roofTile' ? 1.25 : 1.2)
      if (upright && RECIPES[name].shelf.boards) { camera.position.set(0.15 * d, 0.55 * UNIT, 0.95 * d + 0.3 * UNIT); controls.target.set(0, 0.45 * UNIT, -0.2 * UNIT) } else { camera.position.set(0.12 * d, 0.62 * d, 0.78 * d); controls.target.set(0, 0, 0) }
    }
    camera.near = view === 'near' ? 0.01 : 0.05
    camera.updateProjectionMatrix()
    controls.update()
  }

  const show = (n: string) => {
    const want = (SURFACE_NAMES.find(x => x === n) ?? SURFACE_NAMES.find(x => x.toLowerCase().startsWith(n.toLowerCase()))) as SurfaceName | undefined
    if (!want) { return null }
    name = want
    const R = RECIPES[name]
    const boards = R.shelf.boards
    const flat = shelf.material(name, { boards: boards ? [boards[0] * UNIT, boards[1] * UNIT] : undefined, side: 0, frame: R.shelf.frame ? { foot: 0, top: view === 'far' ? 6 * UNIT : S } : undefined })
    const ballM = shelf.material(name, { mapping: 'box' })
    const blockM = shelf.material(name, {})
    slab.material = flat; big.material = flat; ball.material = ballM; block.material = blockM
    mats = [flat, ballM, blockM]
    if (view === 'run') { buildRun(R) } else { clearRun() }
    // A worn path across the floors that take one.
    if (name === 'floorBoards' || name === 'asphalt' || name === 'tatami') { flat.surface.wear(0, [-S * 0.5, 0.1 * UNIT], [S * 0.5, -0.2 * UNIT], 0.18 * UNIT) }
    applyWet()
    applyLight()
    place()
    const st = shelf.stats().find(s => s.name === name)
    const transmissive = R.mat && 'transmission' in R.mat
    for (const m of [slab, big, block, ball]) { m.castShadow = !transmissive }
    label.innerHTML = `<div style="font-size:15px">${R.ja} <span style="opacity:0.7">${R.en}</span></div>` +
      `<div style="opacity:0.6">${name} · ${st ? `${st.size[0]}×${st.size[1]} · ${st.mb.toFixed(1)} MB · ${st.ms.toFixed(0)} ms` : ''} · ${light}${wet > 0 ? ' · wet ' + wet.toFixed(1) : ''} · ${view}</div>`
    const url = new URL(location.href)
    url.searchParams.set('shelf', name)
    history.replaceState(null, '', url)
    return st ?? null
  }

  const applyWet = () => { for (const m of mats) { m.surface.wet(wet) } }
  const applyLight = () => {
    const L = LIGHTS[light]
    const u = skyMat.uniforms
    u.sun!.value.copy(L.sun); u.sunColor!.value.copy(L.sunColor); u.zenith!.value.copy(L.zenith); u.horizon!.value.copy(L.horizon); u.ground!.value.copy(L.ground); u.glow!.value = L.glow
    lightYard(props, L)
    // The ground round the bench as the environment sees it: the 18 % grey, lit by sun and sky.
    const skyAvg = L.zenith.clone().lerp(L.horizon, 0.5)
    ;(envGround.material as MeshBasicMaterial).color.copy(L.sunColor).multiplyScalar(Math.max(0, L.sun.y) * L.sunI / Math.PI).add(skyAvg).multiplyScalar(0.18)
    env?.dispose()
    env = pmrem.fromScene(envScene, 0, 0.1, 400)
    scene.environment = env.texture
    sun.color.copy(L.sunColor)
    sun.intensity = L.sunI
    sun.position.copy(L.sun).multiplyScalar(15)
    sun.target.position.set(0, 0, 0)
    renderer.toneMappingExposure = L.exposure
    // Paper: what comes through it from behind is the sky there, and the sun if it is behind.
    const back = L.horizon.clone().multiplyScalar(1.2)
    if (L.sun.z < 0) { back.add(L.sunColor.clone().multiplyScalar(L.sunI * -L.sun.z * 0.3)) }
    for (const m of mats) { m.surface.backlight(back) }
  }

  const setLight = (n: string) => {
    if (!(n in LIGHTS)) { return }
    light = n as LightName
    wet = LIGHTS[light].wet
    show(name)
  }

  const onKey = (e: KeyboardEvent) => {
    const i = SURFACE_NAMES.indexOf(name)
    if (e.key === 'ArrowRight' || e.key === ']') { show(SURFACE_NAMES[(i + 1) % SURFACE_NAMES.length] as string) }
    if (e.key === 'ArrowLeft' || e.key === '[') { show(SURFACE_NAMES[(i - 1 + SURFACE_NAMES.length) % SURFACE_NAMES.length] as string) }
    const lights: LightName[] = ['noon', 'overcast', 'low', 'wet', 'behind']
    if (e.key >= '1' && e.key <= '5') { setLight(lights[Number(e.key) - 1] as string) }
    if (e.key === 'w' || e.key === 'W') { wet = wet > 0 ? 0 : 1; show(name) }
    if (e.key === 'v' || e.key === 'V') { view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length] as ViewName; show(name) }
  }
  window.addEventListener('keydown', onKey)
  const onResize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight)
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
  }
  window.addEventListener('resize', onResize)

  let raf = 0
  let frames = 0
  const loop = () => {
    raf = requestAnimationFrame(loop)
    controls.update()
    renderer.render(scene, camera)
    frames++
  }

  const first = new URLSearchParams(location.search).get('shelf')
  show(first || name)
  loop()

  const api = {
    names: () => [...SURFACE_NAMES],
    show: (n: string) => show(n),
    light: (n: string) => { setLight(n); return light },
    wet: (x: number) => { wet = x; show(name); return wet },
    view: (v: string) => { if ((VIEWS as string[]).includes(v)) { view = v as ViewName; show(name) } return view },
    /** Everything baked so far, and the total texture memory in MB. */
    stats: () => ({ surfaces: shelf.stats(), mb: shelf.bytes() / 1048576 }),
    frames: () => frames,
    /** Each baked surface baked again with its shader compiled: the bake alone, in ms. */
    warm: () => shelf.stats().map(st => ({ name: st.name, ms: shelf.measure(st.name) })),
    info: () => ({ ...renderer.info.render, textures: renderer.info.memory.textures, renderer: renderer.getContext().getParameter(renderer.getContext().VERSION) as string }),
    dispose: () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
      controls.dispose()
      detachShelf()
      env?.dispose(); pmrem.dispose()
      clearRun()
      for (const g of [slabGeo, bigGeo, blockGeo, sphereGeo, tileGeo, pebbleGeo, skyMesh.geometry, envSky.geometry, ground.geometry, envGround.geometry, ...props.map(p => p.geo)]) { g.dispose() }
      skyMat.dispose(); groundMat.dispose(); yardMat.dispose(); (envGround.material as MeshBasicMaterial).dispose()
      renderer.dispose()
      host.innerHTML = ''
    }
  }
  ;(window as unknown as { __shelf: typeof api }).__shelf = api
  return api
}
