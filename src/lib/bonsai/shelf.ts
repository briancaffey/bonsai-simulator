// The shelf view (`/?shelf`, `/?shelf=moss`): a workshop scene that shows
// one surface at a time on a sphere, a hand-sized block with softened edges
// and a slab a little over a metre wide, on a neutral ground, under a sky
// rendered here in code. Keys: ← → step through the surfaces, 1–4 the light
// (noon, overcast, low sun, wet), V the view (default, near, far, grazing),
// W wet on and off. `window.__shelf` lets scripts photograph it.
//
// No Vue here; nothing of it is loaded by the main page.

import {
  ACESFilmicToneMapping, AmbientLight, BackSide, BoxGeometry, BufferGeometry, Color, DirectionalLight, Mesh, MeshStandardMaterial, PCFShadowMap,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer, Group, Float32BufferAttribute,
  type WebGLRenderTarget
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { attachShelf, detachShelf, RECIPES, SURFACE_NAMES, UNIT, type SurfaceName, type SurfaceMaterial } from './surfaces'

type LightName = 'noon' | 'overcast' | 'low' | 'wet'
type ViewName = 'default' | 'near' | 'far' | 'grazing'

interface Sky { sun: Vector3, sunColor: Color, sunI: number, zenith: Color, horizon: Color, ground: Color, glow: number, wet: number, exposure: number }

const deg = Math.PI / 180
const dir = (elev: number, az: number) => new Vector3(Math.cos(elev * deg) * Math.sin(az * deg), Math.sin(elev * deg), Math.cos(elev * deg) * Math.cos(az * deg))

// Radiances are linear and rough: a clear noon sky gives about a fifth of the
// sun's light on the ground, an overcast one about a third of a clear day.
const LIGHTS: Record<LightName, Sky> = {
  noon: { sun: dir(58, 72), sunColor: new Color(1, 0.97, 0.92), sunI: 4.2, zenith: new Color(0.16, 0.3, 0.62), horizon: new Color(0.55, 0.62, 0.72), ground: new Color(0.16, 0.15, 0.13), glow: 0.6, wet: 0, exposure: 0.85 },
  overcast: { sun: dir(55, 35), sunColor: new Color(1, 1, 1), sunI: 0.25, zenith: new Color(0.62, 0.64, 0.68), horizon: new Color(0.42, 0.44, 0.47), ground: new Color(0.09, 0.09, 0.085), glow: 0.1, wet: 0, exposure: 1.35 },
  low: { sun: dir(9, 58), sunColor: new Color(1, 0.62, 0.34), sunI: 2.6, zenith: new Color(0.1, 0.16, 0.36), horizon: new Color(0.62, 0.5, 0.42), ground: new Color(0.09, 0.07, 0.06), glow: 1.6, wet: 0, exposure: 1.0 },
  wet: { sun: dir(55, 35), sunColor: new Color(1, 1, 1), sunI: 0.2, zenith: new Color(0.5, 0.52, 0.56), horizon: new Color(0.34, 0.36, 0.39), ground: new Color(0.06, 0.06, 0.06), glow: 0.1, wet: 1, exposure: 1.5 }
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
  const envSky = new Mesh(new SphereGeometry(10, 48, 24), skyMat)
  envScene.add(envSky)
  const pmrem = new PMREMGenerator(renderer)
  let env: WebGLRenderTarget | null = null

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
    slab.visible = !far; big.visible = far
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
    const flat = shelf.material(name, { boards: boards ? [boards[0] * UNIT, boards[1] * UNIT] : undefined, side: 0 })
    const ballM = shelf.material(name, { mapping: 'box' })
    const blockM = shelf.material(name, {})
    slab.material = flat; big.material = flat; ball.material = ballM; block.material = blockM
    mats = [flat, ballM, blockM]
    // A worn path across the floors that take one.
    if (name === 'floorBoards' || name === 'asphalt') { flat.surface.wear(0, [-S * 0.5, 0.1 * UNIT], [S * 0.5, -0.2 * UNIT], 0.18 * UNIT) }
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
    env?.dispose()
    env = pmrem.fromScene(envScene, 0, 0.1, 50)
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
    const lights: LightName[] = ['noon', 'overcast', 'low', 'wet']
    if (e.key >= '1' && e.key <= '4') { setLight(lights[Number(e.key) - 1] as string) }
    if (e.key === 'w' || e.key === 'W') { wet = wet > 0 ? 0 : 1; show(name) }
    if (e.key === 'v' || e.key === 'V') { const vs: ViewName[] = ['default', 'near', 'far', 'grazing']; view = vs[(vs.indexOf(view) + 1) % vs.length] as ViewName; show(name) }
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
    view: (v: string) => { if (['default', 'near', 'far', 'grazing'].includes(v)) { view = v as ViewName; show(name) } return view },
    /** Everything baked so far, and the total texture memory in MB. */
    stats: () => ({ surfaces: shelf.stats(), mb: shelf.bytes() / 1048576 }),
    frames: () => frames,
    info: () => ({ ...renderer.info.render, textures: renderer.info.memory.textures, renderer: renderer.getContext().getParameter(renderer.getContext().VERSION) as string }),
    dispose: () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
      controls.dispose()
      detachShelf()
      env?.dispose(); pmrem.dispose()
      for (const g of [slabGeo, bigGeo, blockGeo, sphereGeo, skyMesh.geometry, envSky.geometry, ground.geometry]) { g.dispose() }
      skyMat.dispose(); groundMat.dispose()
      renderer.dispose()
      host.innerHTML = ''
    }
  }
  ;(window as unknown as { __shelf: typeof api }).__shelf = api
  return api
}
