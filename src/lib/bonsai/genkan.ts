// The entrance (玄関): a lattice door from the approach, an earth floor with
// a broad shoe stone, the step up onto a single fine board (上がり框), and a
// narrow hall of boards. Shoes come off on the stone and are left on the
// earth, turned toward the door; the hall is already inside. To the left
// the shoe shelf, one door slid back on the family's sandals; straight ahead
// the plain fusuma into the living room, and beside it a low shelf where one
// small tree greets whoever comes in, with a single flower in a bamboo vase
// on the wall. Oiled-paper umbrellas stand by the door, a sedge hat hangs on
// its peg, and a low lamp is lit at dusk. Outside on the post, the family's
// name on a board, weathered past reading.
//
// From photographs of entrances of the period: the earth floor of tataki goes
// darker and glossier along the line feet take from the door to the step; the
// step stone is a dressed block of granite, its top worn a little hollow; the
// walls are earth plaster set back between posts that stand proud of it, a
// dark board skirting where umbrellas knock; the hall is boarded and its
// ceiling is long boards on battens.
//
// Made of the house's own timber, plaster and paper (`HouseKit`).

import {
  Group, Mesh, PlaneGeometry, CylinderGeometry, TorusGeometry, SphereGeometry, BoxGeometry,
  MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, Color, Vector2, Vector3,
  DoubleSide, AdditiveBlending, Float32BufferAttribute, CircleGeometry, Matrix4, type BufferGeometry
} from 'three'
import { lerp, noise3, makeRng, smooth as smoothstep } from './rng'
import { canvas, tex } from './textures'
import { woodBox, merge, at, lathe, tube, blossom, leaf, tint, type Part } from './roomParts'
import { eased } from './roomFabric'
import { surface } from './surfaces'
import { RoomFrame, houseStuff, KH } from './roomsFrame'
import { FLOOR, CEIL, BEAM, type HouseKit } from './room'
import { SlidingDoor, type DoorPlan } from './doors'
import type { Floor, Solid, Wall } from './plan'
import type { Season } from './species'
import { OPENED } from './layout'
import { NORTH, IN, DOMA, STEP_X, BOARD_Y, PART, maker, sandal, boardDoor, namePlateTexture, glowTexture, matte } from './hearth'
import { toritsugiSun, toritsugiSeason } from './toritsugi'
import { shoe as leatherShoe, slipper } from './toritsugiParts'

export const GENKAN = { x0: NORTH.x0, x1: IN.line, z0: NORTH.z0, z1: NORTH.mid }
/** The hall's wall toward the living room; the living room's own face of it is at x = 12.5, and a door slides inside it. */
const HALL_X = 12.62
/** The top of the lattice door's opening, from the earth floor. */
const HEAD = 3.3
/** The lattice door's two leaves; the inner one is slid over the outer to come in. */
const KOSHI = { z0: -4.4, z1: -0.6, w: 1.9 }
/** The shoe stone, the shelf where a tree is shown, the shoe shelf, the umbrella stand and the lamp. */
const SHOE = { x: 15.02, z: -1.48, rx: 0.42, rz: 0.56, top: -1.06 }
export const GENKAN_SHELF = { x0: HALL_X + 0.02, x1: HALL_X + 1.0, z0: -4.82, z1: -3.18, top: FLOOR + 0.42 }
/**
 * The shoe cupboard, against the hollow wall to the kitchen since the east
 * wall opened for the shikidai (layout.ts `OPENED`). It is made as if its
 * back were at z0 and its doors faced +z, and then turned about its middle.
 */
const GETA = { ...OPENED.shoeCupboard, h: 2.25 }
const STAND = { x: OPENED.umbrella.x, z: OPENED.umbrella.z, r: 0.18 }
/** The opening for the shikidai in the east wall, and the board step on the earth floor before it. */
const SHIKI = OPENED.shikidai
const LAMP = { x: 14.12, z: -4.52 }

export const GENKAN_DOORS: DoorPlan[] = [
  // The lattice door from the approach: the west leaf slides over the east one.
  { id: 'genkan', kind: 'koshi', axis: 'z', line: IN.line, span: [KOSHI.z0, KOSHI.z1], width: KOSHI.w, panels: [{ shut: KOSHI.z0 + KOSHI.w / 2, open: KOSHI.z0 + KOSHI.w / 2 }, { shut: KOSHI.z1 - KOSHI.w / 2, open: KOSHI.z0 + KOSHI.w / 2 + 0.15 }], track: 0, start: 0, zones: ['genkan', 'north'] },
  // One plain fusuma into the living room, sliding into the wall beside it (its second panel is none).
  { id: 'genkanChanoma', kind: 'fusuma', axis: 'z', line: 12.56, span: [-2.5, -0.4], width: 2.1, panels: [{ shut: -1.45, open: -3.5 }, { shut: 40, open: 40 }], track: 0, start: 0, zones: ['chanoma', 'genkan'] },
  // A board door into the kitchen, sliding into the hollow wall between the two earth floors.
  { id: 'genkanDaidokoro', kind: 'itado', axis: 'x', line: NORTH.mid, span: [12.65, 14.45], width: 1.8, panels: [{ shut: -40, open: -40 }, { shut: 13.55, open: 15.3 }], track: 0, start: 0, zones: ['genkan', 'daidokoro'] }
]

export const GENKAN_FLOORS: Floor[] = [
  { x0: NORTH.x0, x1: STEP_X, z0: NORTH.z0, z1: NORTH.mid, y: BOARD_Y, surface: 'boards', rank: 1 },
  { x0: STEP_X, x1: IN.line, z0: NORTH.z0, z1: NORTH.mid, y: DOMA, surface: 'earth', rank: 1 },
  // The shikidai's board, a step up from the earth floor toward the landing.
  { x0: SHIKI.step.x0, x1: SHIKI.step.x1, z0: SHIKI.line, z1: SHIKI.step.z1, y: SHIKI.step.y, surface: 'boards', rank: 2 },
  { x0: SHOE.x, x1: SHOE.x, z0: SHOE.z, z1: SHOE.z, r: SHOE.rx, y: SHOE.top, surface: 'stone', rank: 2 }
]

export const GENKAN_WALLS: Wall[] = [
  { a: [NORTH.x0, NORTH.z0], b: [SHIKI.span[0], NORTH.z0] }, { a: [SHIKI.span[1], NORTH.z0], b: [IN.line, NORTH.z0] },
  { a: [IN.line, NORTH.z0], b: [IN.line, KOSHI.z0] }, { a: [IN.line, KOSHI.z1], b: [IN.line, NORTH.mid] },
  { a: [NORTH.x0, NORTH.mid], b: [12.65, NORTH.mid] }, { a: [14.45, NORTH.mid], b: [IN.line, NORTH.mid] }
]

export const GENKAN_SOLIDS: Solid[] = [
  { x0: GETA.x0, x1: GETA.x1, z0: GETA.z0, z1: GETA.z1 },
  { x0: GENKAN_SHELF.x0, x1: GENKAN_SHELF.x1, z0: GENKAN_SHELF.z0, z1: GENKAN_SHELF.z1 },
  { x: STAND.x, z: STAND.z, r: STAND.r },
  { x: LAMP.x, z: LAMP.z, r: 0.2 }
]

export interface Genkan {
  group: Group
  doors: SlidingDoor[]
  /** Where the low lamp's light comes from. */
  lamp: Vector3
  setSun (v: number): void
  setSeason (season: Season): void
}

/** A certificate of merit in its frame: gilt moulding, the paper with its border, columns of text, the red seal. */
function certificateTexture () {
  const W = 330; const H = 240
  const { c, ctx } = canvas(W, H)
  ctx.fillStyle = '#8a6a2a'; ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#c8a45a'; ctx.fillRect(4, 4, W - 8, H - 8)
  ctx.fillStyle = '#f2ecdc'; ctx.fillRect(18, 18, W - 36, H - 36)
  ctx.strokeStyle = '#a08850'; ctx.lineWidth = 3; ctx.strokeRect(28, 28, W - 56, H - 56)
  ctx.fillStyle = '#1c1a18'
  ctx.font = 'bold 30px serif'; ctx.fillText('賞', W - 70, 75); ctx.fillText('状', W - 70, 110)
  for (let i = 0; i < 12; i++) { ctx.fillRect(W - 100 - i * 16, 44 + (i % 3) * 6, 5, 110 + (i % 4) * 14) }
  ctx.fillStyle = '#b02a20'; ctx.fillRect(56, H - 80, 28, 28)
  return tex(c, { repeat: false })
}

/** A closed oiled-paper umbrella, head down: the folded paper round its shaft, and the bamboo handle above. `len` long, along +y from its tip. */
function umbrella (len: number): { paper: BufferGeometry, wood: BufferGeometry } {
  const p: Array<[number, number]> = []
  // From the head (the tip, at the bottom) the folded paper swells, then draws in toward the runner.
  for (let i = 0; i <= 12; i++) {
    const t = i / 12
    p.push([0.012 + 0.07 * Math.sin(Math.PI * Math.pow(t, 0.7)) * (1 - 0.3 * t), 0.06 + t * len * 0.66])
  }
  const paper = lathe([[0, 0.04], ...p, [0, len * 0.66 + 0.07]], 10)
  // Ridges where the ribs gather the paper.
  const pos = paper.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getZ(i), pos.getX(i)); const k = 1 + 0.12 * Math.cos(a * 10)
    pos.setX(i, pos.getX(i) * k); pos.setZ(i, pos.getZ(i) * k)
  }
  paper.computeVertexNormals()
  const wood = merge([
    { geo: new CylinderGeometry(0.014, 0.014, len, 6), m: at(0, len / 2, 0) },
    { geo: new CylinderGeometry(0.02, 0.016, 0.07, 8), m: at(0, 0.035, 0) },
    { geo: new TorusGeometry(0.03, 0.006, 5, 12), m: at(0, len + 0.02, 0, 0, Math.PI / 2) }
  ])
  return { paper, wood }
}

/**
 * What the lattice door's frosted glass shows, as light: four strips side by
 * side, each 1 wide by 4 high: the day outside as seen from the hall through
 * the east leaf and the west (the eave dark at the top, then the sky, the
 * hedge and the gate's dark roof, the paving; the lattice's bars and rails
 * dark against it), then the hall as seen from outside through each (dim,
 * warm, brightest low by the lamp at the hall's east end, the shoe shelf a
 * darker mass). All of it blurred as such glass blurs. And the pressed
 * pattern, as a normal map: a field of small irregular facets.
 */
function frostedTexture (seed: number) {
  const W = 512; const H = 512; const Q = W / 4
  const { c, ctx } = canvas(W, H)
  const r = makeRng(seed)
  // The day outside, across both leaves (half the width): blurred bands and shapes.
  ctx.filter = 'blur(10px)'
  const sky = ctx.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#5a5a58'); sky.addColorStop(0.07, '#7c7e7c'); sky.addColorStop(0.12, '#e2e8ec'); sky.addColorStop(0.42, '#d8e0e2')
  sky.addColorStop(0.5, '#9aa88a'); sky.addColorStop(0.66, '#6f7d5c'); sky.addColorStop(0.74, '#a6a294'); sky.addColorStop(1, '#bab4a6')
  ctx.fillStyle = sky; ctx.fillRect(-20, -20, Q * 2 + 40, H + 40)
  // The gate's roof and posts, dark, straight ahead; the pine beside it.
  ctx.fillStyle = 'rgba(52,50,48,0.8)'; ctx.fillRect(Q * 0.55, H * 0.4, Q * 0.9, H * 0.05)
  ctx.fillStyle = 'rgba(70,64,56,0.6)'; ctx.fillRect(Q * 0.65, H * 0.44, Q * 0.08, H * 0.26); ctx.fillRect(Q * 1.27, H * 0.44, Q * 0.08, H * 0.26)
  ctx.fillStyle = 'rgba(60,78,50,0.55)'; ctx.beginPath(); ctx.ellipse(Q * 0.25, H * 0.4, Q * 0.3, H * 0.1, 0, 0, Math.PI * 2); ctx.fill()
  for (let i = 0; i < 14; i++) { ctx.fillStyle = `rgba(${60 + r() * 40},${80 + r() * 30},${50 + r() * 20},0.35)`; ctx.beginPath(); ctx.ellipse(r() * Q * 2, H * (0.48 + r() * 0.16), 10 + r() * 30, 8 + r() * 20, 0, 0, Math.PI * 2); ctx.fill() }
  // The bars and rails of the lattice, just outside the glass: softer than the frame, but plain.
  ctx.filter = 'blur(2px)'
  ctx.fillStyle = 'rgba(40,32,24,0.78)'
  for (let leaf = 0; leaf < 2; leaf++) {
    for (let i = 0; i < 15; i++) { ctx.fillRect(leaf * Q + (i + 0.5) / 15 * Q - 1.6, 0, 3.2, H) }
    for (const y of [0.33, 0.66]) { ctx.fillRect(leaf * Q, H * (1 - y) - 1.5, Q, 3) }
  }
  // The hall from outside, across both leaves (mirrored as it is seen): warm and dim, the lamp low at the east end.
  ctx.filter = 'blur(14px)'
  const hall = ctx.createLinearGradient(0, 0, 0, H)
  hall.addColorStop(0, '#3c3226'); hall.addColorStop(0.5, '#6a563e'); hall.addColorStop(0.85, '#8c7254'); hall.addColorStop(1, '#5e4c38')
  ctx.fillStyle = hall; ctx.fillRect(Q * 2 - 20, -20, Q * 2 + 40, H + 40)
  const lamp = ctx.createRadialGradient(Q * 2 + Q * 0.15, H * 0.82, 4, Q * 2 + Q * 0.15, H * 0.82, Q * 0.9)
  lamp.addColorStop(0, 'rgba(255,214,160,0.95)'); lamp.addColorStop(0.4, 'rgba(230,170,110,0.5)'); lamp.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = lamp; ctx.fillRect(Q * 2, 0, Q * 2, H)
  ctx.fillStyle = 'rgba(30,24,18,0.55)'; ctx.fillRect(Q * 2 + Q * 0.35, H * 0.55, Q * 0.6, H * 0.45)
  ctx.fillStyle = 'rgba(255,236,200,0.12)'; ctx.fillRect(Q * 3.1, H * 0.3, Q * 0.6, H * 0.5)
  ctx.filter = 'none'
  const light = tex(c, { repeat: false })
  // The pattern: small facets, each tilted its own way.
  const P = 128
  const pc = canvas(P, P * 2)
  const img = pc.ctx.createImageData(P, P * 2)
  const cells: Array<[number, number, number, number]> = []
  for (let i = 0; i < 260; i++) { cells.push([r() * P, r() * P * 2, r() - 0.5, r() - 0.5]) }
  for (let y = 0; y < P * 2; y++) {
    for (let x = 0; x < P; x++) {
      let best = 1e9; let nx = 0; let ny = 0
      for (const [cx, cy, a, b] of cells) {
        let dx = Math.abs(x - cx); let dy = Math.abs(y - cy)
        dx = Math.min(dx, P - dx); dy = Math.min(dy, P * 2 - dy)
        const d = dx * dx + dy * dy
        if (d < best) { best = d; nx = a; ny = b }
      }
      const k = 1 / Math.hypot(nx * 0.6, ny * 0.6, 1)
      const i = (y * P + x) * 4
      img.data[i] = Math.round((nx * 0.6 * k * 0.5 + 0.5) * 255); img.data[i + 1] = Math.round((ny * 0.6 * k * 0.5 + 0.5) * 255); img.data[i + 2] = Math.round((k * 0.5 + 0.5) * 255); img.data[i + 3] = 255
    }
  }
  pc.ctx.putImageData(img, 0, 0)
  const pattern = tex(pc.c, { srgb: false })
  pattern.repeat.set(5, 6)
  return { light, pattern, dispose () { light.dispose(); pattern.dispose() } }
}

export function buildGenkan (kit: HouseKit): Genkan {
  const g = new Group()
  g.userData.info = 'genkan'
  const M = maker(kit, kit.seed + 700, g)
  const { r, keep, part, add, ghost, batch, shade, wallShade, finishShade } = M

  const keyaki = keep(new MeshPhysicalMaterial({
    map: kit.woods.post.map, normalMap: kit.woods.post.normalMap, normalScale: new Vector2(0.4, 0.4), color: '#e8c4a4', roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.3
  }))
  const cedar = keep(new MeshStandardMaterial({ map: kit.woods.cedar.map, normalMap: kit.woods.cedar.normalMap, normalScale: new Vector2(0.5, 0.5), color: '#d2bea6', roughness: 0.7 }))
  const tataki = matte(kit, '#958b7c', { roughness: 0.97, normalScale: new Vector2(1.6, 1.6), vertexColors: true })
  const stone = matte(kit, '#b9b6ac', { roughness: 0.82, normalScale: new Vector2(1.4, 1.4) })

  // ------------------------------------------------------------ floors
  const floors = part('genkan')
  // The hall: boards running along it, as on the verandas.
  const hall = new PlaneGeometry(STEP_X - NORTH.x0, -PART - IN.z0)
  {
    const w = STEP_X - NORTH.x0; const d = -PART - IN.z0
    const uv = hall.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) { uv.setXY(i, uv.getX(i) * w / 1.9, uv.getY(i) * d / 14 * 6.4) }
  }
  add(floors, hall, kit.boards, (NORTH.x0 + STEP_X) / 2, BOARD_Y, (IN.z0 - PART) / 2, { rx: -Math.PI / 2 })
  // The earth floor, beaten hard (三和土, tataki): trodden darker and smoother on the line from the door to the step.
  const earth = new PlaneGeometry(IN.x1 - STEP_X + 0.06, -PART - IN.z0, 24, 36)
  {
    const uv = earth.getAttribute('uv'); const p = earth.getAttribute('position')
    const col = new Float32Array(p.count * 3)
    const cx = (STEP_X + IN.x1 + 0.06) / 2; const cz = (IN.z0 - PART) / 2
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * 2.2, uv.getY(i) * 3.8)
      const x = cx + p.getX(i); const z = cz - p.getY(i)
      // The line: from between the lattice leaves to the step stone, and along the step.
      const ax = IN.x1; const az = (KOSHI.z0 + KOSHI.z1) / 2; const bx = SHOE.x + 0.4; const bz = SHOE.z
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)))
      const d = Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t)
      const step = Math.exp(-Math.pow((x - STEP_X - 0.3) / 0.35, 2)) * 0.5
      const trod = Math.min(1, Math.exp(-Math.pow(d / 0.5, 2)) + step)
      const k = (1 - 0.2 * trod) * (0.95 + 0.07 * noise3(x * 1.4, 1, z * 1.4, 3))
      col[i * 3] = k; col[i * 3 + 1] = k * 0.98; col[i * 3 + 2] = k * 0.95
    }
    earth.setAttribute('color', new Float32BufferAttribute(col, 3))
  }
  add(floors, earth, tataki, (STEP_X + IN.x1 + 0.06) / 2, DOMA, (IN.z0 - PART) / 2, { rx: -Math.PI / 2 })
  // The step up: one board of keyaki along the edge, polished by feet.
  const kamachi = part('agarikamachi')
  add(kamachi, woodBox(0.24, BOARD_Y - DOMA, -PART - IN.z0, { r: 0.012, seg: 2, grain: 'z', u: 1.4, off: r() }), keyaki, STEP_X - 0.06, (BOARD_Y + DOMA) / 2 - 0.001, (IN.z0 - PART) / 2, { cast: true })
  shade(STEP_X + 0.25, DOMA + 0.003, (IN.z0 - PART) / 2, 0.7, -PART - IN.z0, 0.5)
  {
    // The shikidai: one broad board on the earth floor before the opening, a step up toward the landing beyond.
    const t = SHIKI.step
    // A slab of keyaki two fingers thick, its edge eased, on a plinth set well back so it seems to lie on the earth
    // floor's shadow; under the landing's lip a board of the same wood closes the riser.
    const th = 0.09
    const sk = add(kamachi, woodBox(t.x1 - t.x0, th, t.z1 - SHIKI.line, { r: 0.018, seg: 3, grain: 'x', u: 2.2, off: r() }), keyaki, (t.x0 + t.x1) / 2, t.y - th / 2, (t.z1 + SHIKI.line) / 2, { cast: true })
    sk.userData.info = 'shikidai'
    const plinth = batch()
    plinth.box(t.x1 - t.x0 - 0.16, t.y - th - DOMA + 0.002, t.z1 - SHIKI.line - 0.14, (t.x0 + t.x1) / 2, (t.y - th + DOMA) / 2, (t.z1 + SHIKI.line) / 2 - 0.03, { grain: 'x' })
    plinth.box(t.x1 - t.x0, BOARD_Y - t.y - 0.004, 0.05, (t.x0 + t.x1) / 2, (BOARD_Y + t.y) / 2 - 0.002, SHIKI.line + 0.027, { grain: 'x', r: 0.006 })
    plinth.build(part('shikidai', kamachi), cedar, { cast: true })
    shade((t.x0 + t.x1) / 2, DOMA + 0.003, (t.z1 + SHIKI.line) / 2, t.x1 - t.x0 + 0.1, t.z1 - SHIKI.line + 0.2, 0.6)
  }
  // The step stone: a dressed block of granite between the earth and the board, its top worn a little hollow.
  const shoe = part('kutsunugi')
  {
    const sw = SHOE.rx * 2.1; const sd = SHOE.rz * 2.1; const sh = SHOE.top - DOMA + 0.04
    const block = eased(sw, sh, sd, { r: 0.03 })
    const p = block.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > sh / 2 - 0.001) { p.setY(i, p.getY(i) - 0.012 * Math.exp(-((p.getX(i) / (sw * 0.3)) ** 2 + (p.getZ(i) / (sd * 0.3)) ** 2))) }
    }
    block.computeVertexNormals()
    const granite = surface('granite', { seed: kit.seed + 702, age: 0.5 })
    add(shoe, block, granite, SHOE.x, DOMA - 0.04 + sh / 2, SHOE.z, { receive: true, ry: 0.02 })
  }
  shade(SHOE.x, DOMA + 0.004, SHOE.z, SHOE.rx * 3, SHOE.rz * 2.8, 0.55, 'round')

  // ------------------------------------------------------------ walls and ceiling
  const stuff = houseStuff(kit)
  const F = new RoomFrame(kit.seed + 710, { floor: DOMA })
  const jamb = 0.12
  // Posts in the corners and either side of the doors, standing proud of the plaster.
  F.post(HALL_X - 0.04, IN.z0 - 0.0, BOARD_Y - 0.1, CEIL - BOARD_Y + 0.1, 0.16, 0.18)
  F.post(IN.x1, IN.z0, DOMA, CEIL - DOMA, 0.18, 0.18)
  F.post(IN.x1, -PART + 0.03, DOMA, CEIL - DOMA, 0.18, 0.18)
  F.post(STEP_X, -PART + 0.03, DOMA, CEIL - DOMA, 0.2, 0.18)
  F.post(IN.x1, KOSHI.z0 - jamb / 2 - 0.02, DOMA, CEIL - DOMA, 0.18, jamb + 0.04)
  F.post(IN.x1, KOSHI.z1 + jamb / 2 + 0.02, DOMA, CEIL - DOMA, 0.18, jamb + 0.04)
  // East: one face from the earth up, but for the opening to the shikidai, a post at its south side.
  const [s0, s1] = SHIKI.span
  F.post(s0 - 0.09, IN.z0, DOMA, CEIL - DOMA, 0.18, 0.18)
  F.wall('x', IN.z0, 1, NORTH.x0, s0 - 0.18, DOMA, CEIL)
  F.wall('x', IN.z0, 1, s1, IN.x1, DOMA, CEIL)
  F.wall('x', IN.z0, 1, s0 - 0.18, s1, BEAM + KH, CEIL)
  // North, round the lattice door.
  F.wall('z', IN.x1, -1, IN.z0, KOSHI.z0 - jamb, DOMA, CEIL)
  F.wall('z', IN.x1, -1, KOSHI.z1 + jamb, -PART, DOMA, CEIL)
  F.wall('z', IN.x1, -1, KOSHI.z0 - jamb, KOSHI.z1 + jamb, HEAD + 0.15, CEIL)
  // West, the hollow wall to the kitchen, round its door.
  F.wall('x', -PART, -1, 14.45, IN.x1, DOMA, CEIL)
  F.wall('x', -PART, -1, HALL_X, 14.45, BEAM + KH, CEIL)
  // South, toward the living room, round its door.
  F.wall('z', HALL_X, 1, IN.z0, -2.5, BOARD_Y, CEIL)
  F.wall('z', HALL_X, 1, -0.4, -PART, BOARD_Y, CEIL)
  F.wall('z', HALL_X, 1, -2.5, -0.4, BEAM + KH, CEIL)
  // The lintels' line carried round the walls, and the rail where the walls meet the ceiling.
  F.falseLintel('x', HALL_X, IN.x1, IN.z0, 1, BEAM)
  F.falseLintel('x', HALL_X, IN.x1, -PART, -1, BEAM)
  F.falseLintel('z', IN.z0, -PART, HALL_X, 1, BEAM)
  F.ceilingRail('x', HALL_X, IN.x1, IN.z0, 1, CEIL)
  F.ceilingRail('x', HALL_X, IN.x1, -PART, -1, CEIL)
  F.ceilingRail('z', IN.z0, -PART, HALL_X, 1, CEIL)
  F.ceilingRail('z', IN.z0, -PART, IN.x1, -1, CEIL)
  F.ceiling(HALL_X, IN.x1, IN.z0, -PART, CEIL)
  F.footStrip('x', HALL_X, STEP_X, IN.z0, 1, BOARD_Y)
  F.build(part('beams'), kit, { wood: stuff.timber, plaster: stuff.earth, ceil: stuff.ceiling })
  for (const [x, z, ry, len] of [[(NORTH.x0 + IN.x1) / 2, IN.z0 + 0.25, 0, IN.x1 - NORTH.x0], [IN.x1 - 0.25, (IN.z0 - PART) / 2, Math.PI / 2, -PART - IN.z0], [(STEP_X + IN.x1) / 2, -PART - 0.25, 0, IN.x1 - STEP_X]] as const) {
    shade(x, DOMA + 0.003, z, len + 0.6, 0.9, 0.3, 'rect', ry)
  }
  shade((NORTH.x0 + STEP_X) / 2, BOARD_Y + 0.003, IN.z0 + 0.25, STEP_X - NORTH.x0 + 0.4, 0.9, 0.3)
  shade(HALL_X + 0.25, BOARD_Y + 0.003, (IN.z0 - PART) / 2, 0.9, 5.2, 0.3)
  // A dark board wainscot round the earth floor, where wet umbrellas and boots knock the wall.
  const skirt = batch()
  skirt.box(SHIKI.span[0] - 0.18 - STEP_X, 0.46, 0.02, (STEP_X + SHIKI.span[0] - 0.18) / 2, DOMA + 0.23, IN.z0 + 0.01, { grain: 'x', u: 0.6 })
  skirt.box(IN.x1 - STEP_X, 0.46, 0.02, (STEP_X + IN.x1) / 2, DOMA + 0.23, -PART - 0.01, { grain: 'x', u: 0.6 })
  skirt.box(0.02, 0.46, KOSHI.z0 - jamb - IN.z0, IN.x1 - 0.01, DOMA + 0.23, (IN.z0 + KOSHI.z0 - jamb) / 2, { grain: 'z', u: 0.6 })
  skirt.box(0.02, 0.46, -PART - KOSHI.z1 - jamb, IN.x1 - 0.01, DOMA + 0.23, (KOSHI.z1 + jamb - PART) / 2, { grain: 'z', u: 0.6 })
  skirt.build(part('beams'), kit.dark)

  // ------------------------------------------------------------ the shoe shelf
  // A cupboard on the earth floor against the east wall: two sliding doors,
  // one slid back on the sandals of the house; a board on top.
  const geta = part('getabako')
  const G = GETA
  // Turned about its middle: its back to the kitchen wall, its doors toward the lattice door's side of the earth floor.
  geta.rotation.y = Math.PI
  geta.position.set(G.x0 + G.x1, 0, G.z0 + G.z1)
  const gw = G.x1 - G.x0; const gd = G.z1 - G.z0; const gx = (G.x0 + G.x1) / 2; const gz = (G.z0 + G.z1) / 2
  const gb = batch()
  for (const s of [-1, 1]) { gb.box(0.05, G.h - 0.06, gd, gx + s * (gw / 2 - 0.025), DOMA + (G.h - 0.06) / 2, gz, { grain: 'y', r: 0.005 }) }
  gb.box(gw + 0.06, 0.06, gd + 0.05, gx, DOMA + G.h - 0.03, gz + 0.02, { r: 0.012, grain: 'x' })
  gb.box(gw - 0.1, 0.04, gd, gx, DOMA + 0.18, gz, { grain: 'x' })
  gb.box(gw - 0.1, 0.12, 0.04, gx, DOMA + 0.08, G.z1 - 0.04, { grain: 'x' })
  gb.box(gw - 0.1, G.h - 0.1, 0.02, gx, DOMA + G.h / 2, G.z0 + 0.01, { grain: 'y' })
  const SHELVES = [DOMA + 0.85, DOMA + 1.5]
  for (const y of SHELVES) { gb.box(gw - 0.1, 0.035, gd - 0.08, gx, y, gz - 0.02, { grain: 'x' }) }
  // The doors: each a frame of stiles and rails round a thin panel set back in it, a finger pull let in near the meeting
  // edge; the right one shut, the left one slid behind it, so the left half stands open on the shoes.
  const dw = gw / 2 + 0.03; const dh = G.h - 0.3
  const doorsAt = [[gx + dw / 2 - 0.02, G.z1 + 0.012], [gx + dw / 2 - 0.32, G.z1 - 0.022]] as const
  for (const [x, z] of doorsAt) {
    const y0 = DOMA + 0.2
    for (const s of [-1, 1]) { gb.box(0.07, dh, 0.03, x + s * (dw / 2 - 0.035), y0 + dh / 2, z, { grain: 'y', r: 0.004 }) }
    for (const [y, h] of [[y0 + 0.045, 0.09], [y0 + dh * 0.5, 0.05], [y0 + dh - 0.04, 0.08]] as const) { gb.box(dw - 0.14, h, 0.03, x, y, z, { grain: 'x', r: 0.004 }) }
    // The two panels, thinner and set back: the grain up the lower, across the upper, as such doors were made.
    gb.box(dw - 0.14, dh * 0.5 - 0.11, 0.012, x, y0 + 0.09 + (dh * 0.5 - 0.11) / 2, z - 0.006, { grain: 'y', u: 0.5 })
    gb.box(dw - 0.14, dh * 0.5 - 0.09, 0.012, x, y0 + dh * 0.5 + 0.025 + (dh * 0.5 - 0.09) / 2, z - 0.006, { grain: 'y', u: 0.5 })
  }
  // The plinth, set back under the doors, dark where shoes kick it; a keyaki board on top, thicker than the carcase.
  gb.build(geta, cedar, { cast: true })
  const gk = batch()
  gk.box(gw + 0.1, 0.07, gd + 0.08, gx, DOMA + G.h + 0.005, gz + 0.03, { r: 0.014, grain: 'x', u: 1.4 })
  gk.build(geta, keyaki, { cast: true })
  {
    // On the cupboard: a crocheted mat, a small vase with a stem, a lacquered tray with the house keys, the carved
    // bear from a trip north that every such cupboard had. In it, the house's sandals and its shoes, a tin of polish.
    const top = DOMA + G.h + 0.04
    const p: Part[] = []
    // The finger pulls let into the doors: dark ovals, a brass rim.
    for (const [x, z] of doorsAt) {
      const pull = new CircleGeometry(0.035, 14); pull.scale(0.7, 1.3, 1)
      p.push({ geo: tint(pull, () => [0.12, 0.1, 0.09]), m: at(x - dw / 2 + 0.13, DOMA + 1.3, z + 0.0155) })
      const rim = new TorusGeometry(0.036, 0.005, 4, 16); rim.scale(0.7, 1.3, 1)
      p.push({ geo: tint(rim, () => [0.62, 0.5, 0.26]), m: at(x - dw / 2 + 0.13, DOMA + 1.3, z + 0.0155) })
    }
    const lace = new CircleGeometry(0.36, 40); lace.rotateX(-Math.PI / 2); lace.scale(1.3, 1, 1)
    p.push({ geo: tint(lace, (q) => { const a = Math.atan2(q.z, q.x); const d = Math.hypot(q.x / 1.3, q.z); const k = 0.9 + 0.08 * Math.sin(a * 20) * Math.sin(d * 60) - (d > 0.33 ? 0.06 * (0.5 + 0.5 * Math.sin(a * 48)) : 0); return [k, k, k * 0.96] }), m: at(gx - 0.2, top + 0.003, gz + 0.02) })
    // The tray, black lacquer with a red inside, and two keys on a ring with a wooden tag.
    p.push({ geo: tint(lathe([[0, 0], [0.13, 0], [0.14, 0.02], [0.135, 0.022], [0.122, 0.006], [0, 0.006]], 24), (q) => q.y > 0.008 && Math.hypot(q.x, q.z) < 0.13 ? [0.06, 0.05, 0.05] : q.y < 0.007 && Math.hypot(q.x, q.z) < 0.121 ? [0.42, 0.08, 0.06] : [0.06, 0.05, 0.05]), m: at(gx + 0.25, top + 0.004, gz + 0.06) })
    for (const [dx, a] of [[0, 0.3], [0.02, -0.5]] as const) {
      p.push({ geo: tint(new TorusGeometry(0.018, 0.004, 6, 14), () => [0.72, 0.62, 0.38]), m: at(gx + 0.23 + dx, top + 0.014, gz + 0.04, a, Math.PI / 2) })
      p.push({ geo: tint(new BoxGeometry(0.09, 0.005, 0.022), () => [0.7, 0.66, 0.58]), m: at(gx + 0.23 + dx + Math.cos(a) * 0.06, top + 0.012, gz + 0.04 - Math.sin(a) * 0.06, a) })
    }
    p.push({ geo: tint(eased(0.05, 0.012, 0.09, { r: 0.004 }), () => [0.6, 0.45, 0.3]), m: at(gx + 0.3, top + 0.014, gz + 0.11, 0.8) })
    // The bear: crouched on all fours, a salmon in its jaws, cut in a few broad planes.
    {
      const bx = gx - 0.2; const bz = gz + 0.02; const by = top + 0.006
      const brown: [number, number, number] = [0.3, 0.2, 0.13]
      const blob = (sx: number, sy: number, sz: number, x: number, y: number, z: number, c = brown, ry = 0) => p.push({ geo: tint(new SphereGeometry(1, 9, 6), (q) => { const k = 0.85 + 0.15 * Math.sin(q.x * 30 + q.y * 20) * Math.sin(q.z * 25); return [c[0] * k, c[1] * k, c[2] * k] }), m: at(bx + x, by + y, bz + z, ry).multiply(new Matrix4().makeScale(sx, sy, sz)) })
      // The body long and low, the shoulders humped, the head carried low and forward, the muzzle drawn out.
      blob(0.12, 0.075, 0.07, -0.01, 0.115, 0)
      blob(0.075, 0.08, 0.068, 0.07, 0.125, 0)
      blob(0.05, 0.045, 0.045, 0.15, 0.1, 0)
      blob(0.035, 0.024, 0.026, 0.195, 0.088, 0, brown, 0)
      blob(0.012, 0.01, 0.012, 0.228, 0.092, 0, [0.06, 0.04, 0.03])
      for (const [x, z] of [[-0.08, -0.042], [-0.08, 0.042], [0.075, -0.045], [0.075, 0.045]] as const) { blob(0.028, 0.055, 0.026, x, 0.05, z) }
      for (const z of [-0.028, 0.028]) { blob(0.014, 0.014, 0.007, 0.135, 0.142, z, [0.22, 0.14, 0.09]) }
      // The salmon across its jaws, silver-brown, tail down.
      blob(0.075, 0.02, 0.012, 0.21, 0.075, 0.02, [0.55, 0.48, 0.4], 1.35)
      // Its base: a slab of the same wood, the bark left on its edge.
      p.push({ geo: tint(eased(0.38, 0.03, 0.2, { r: 0.01 }), () => [0.36, 0.26, 0.17]), m: at(bx + 0.03, by + 0.015 - 0.006, bz) })
    }
    // A slender vase, a twig of something in season.
    p.push({ geo: tint(lathe([[0, 0], [0.05, 0], [0.06, 0.06], [0.03, 0.2], [0.022, 0.24], [0.03, 0.26], [0, 0.25]], 18), () => [0.32, 0.42, 0.5]), m: at(gx + 0.6, top, gz + 0.02) })
    p.push({ geo: tint(tube([new Vector3(gx + 0.6, top + 0.2, gz + 0.02), new Vector3(gx + 0.66, top + 0.45, gz + 0.06), new Vector3(gx + 0.75, top + 0.62, gz + 0.04)], () => 0.005, 4), () => [0.3, 0.22, 0.15]) })
    // Inside: a man's black shoes on the floor of it beside his geta, a woman's brown ones on the shelf beside her zori,
    // and on the top shelf the polish: a round tin and a brush.
    p.push({ geo: leatherShoe(0.66, [0.05, 0.045, 0.04], 0.1), m: at(G.x0 + 0.5, DOMA + 0.22, gz + 0.0, Math.PI).multiply(at(-0.08, 0, 0, 0.03)) })
    p.push({ geo: leatherShoe(0.66, [0.05, 0.045, 0.04], 0.1), m: at(G.x0 + 0.5, DOMA + 0.22, gz + 0.0, Math.PI).multiply(at(0.08, 0, 0.02, -0.02)) })
    p.push({ geo: leatherShoe(0.58, [0.32, 0.17, 0.09], 0.13), m: at(G.x0 + 0.5, SHELVES[0] as number + 0.02, gz - 0.02, Math.PI).multiply(at(-0.07, 0, 0, 0.02)) })
    p.push({ geo: leatherShoe(0.58, [0.32, 0.17, 0.09], 0.13), m: at(G.x0 + 0.5, SHELVES[0] as number + 0.02, gz - 0.02, Math.PI).multiply(at(0.07, 0, 0.015, -0.03)) })
    p.push({ geo: tint(new CylinderGeometry(0.06, 0.06, 0.035, 18), (q) => q.y > 0.015 ? [0.6, 0.5, 0.2] : [0.45, 0.42, 0.38]), m: at(G.x0 + 0.55, (SHELVES[1] as number) + 0.035, gz + 0.15) })
    p.push({ geo: tint(eased(0.2, 0.035, 0.07, { r: 0.01 }), () => [0.42, 0.28, 0.16]), m: at(G.x0 + 0.5, (SHELVES[1] as number) + 0.07, gz - 0.12, 0.3) })
    p.push({ geo: tint(new BoxGeometry(0.17, 0.03, 0.05), () => [0.1, 0.08, 0.07]), m: at(G.x0 + 0.5, (SHELVES[1] as number) + 0.035, gz - 0.12, 0.3) })
    const ph = add(geta, merge(p), keep(new MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.35, clearcoat: 0.5 })))
    ph.userData.info = 'getabako'
    // The guests' slippers are set out on the landing above the shikidai (toritsugi.ts); for the house's own, a pair
    // on the boards at the step, toes toward the house, kicked a little out of line.
    const sl: Part[] = []
    for (const [z, ry] of [[-3.32, 0.12], [-3.06, -0.05]] as const) {
      sl.push({ geo: slipper(0.62, [0.32, 0.36, 0.44], [0.7, 0.66, 0.58]), m: at(STEP_X - 0.5, BOARD_Y, z, -Math.PI / 2 + ry) })
    }
    const sm = add(part('surippa'), merge(sl), matte(kit, '#ffffff', { roughness: 0.6, vertexColors: true, side: DoubleSide }), 0, 0, 0, { cast: true })
    sm.userData.info = 'surippa'
    // A framed certificate on the hall wall: a school prize, the frame gilt.
    const cert = new Group(); cert.userData.info = 'shojo'; g.add(cert)
    const t = keep(certificateTexture())
    add(cert, new PlaneGeometry(1.1, 0.8), keep(new MeshStandardMaterial({ map: t, roughness: 0.6 })), 13.65, BEAM + 0.75, IN.z0 + 0.03)
    shade(13.65, BOARD_Y + 0.004, IN.z0 + 0.2, 1.6, 0.5, 0.2)
  }
  // What is inside: the house's sandals, a man's geta, a woman's zori, a child's.
  const shoes: Array<{ kind: 'geta' | 'zori', len: number, x: number, y: number, z: number, ry: number }> = [
    { kind: 'geta', len: 0.62, x: G.x0 + 0.2, y: DOMA + 0.22, z: gz - 0.02, ry: 0 },
    { kind: 'zori', len: 0.56, x: G.x0 + 0.19, y: SHELVES[0] as number + 0.02, z: gz - 0.04, ry: 0 },
    { kind: 'geta', len: 0.42, x: G.x0 + 0.2, y: SHELVES[1] as number + 0.02, z: gz - 0.06, ry: 0.06 }
  ]
  // And on the earth by the step, one pair stepped out of and turned to face the door, as is done.
  const inCupboard = shoes.length
  shoes.push({ kind: 'geta', len: 0.6, x: 15.92, y: DOMA, z: -1.62, ry: -Math.PI / 2 + 0.06 }, { kind: 'geta', len: 0.6, x: 15.94, y: DOMA, z: -1.32, ry: -Math.PI / 2 - 0.04 })
  // On the shoe stone, the zori of whoever is at home.
  shoes.push({ kind: 'zori', len: 0.56, x: SHOE.x - 0.02, y: SHOE.top, z: SHOE.z - 0.17, ry: -Math.PI / 2 + 0.1 }, { kind: 'zori', len: 0.56, x: SHOE.x + 0.04, y: SHOE.top, z: SHOE.z + 0.14, ry: -Math.PI / 2 - 0.05 })
  for (const [list, parent] of [[shoes.slice(0, inCupboard), geta], [shoes.slice(inCupboard), g]] as const) {
    const soles: Part[] = []; const thongs: Part[] = []; const rush: Part[] = []
    for (const s of list) {
      const one = sandal(s.kind, s.len, r)
      // Each shoe of the pair either side of its centre line.
      for (const side of [-1, 1]) {
        const m = at(s.x, s.y, s.z, s.ry).multiply(at(side * s.len * 0.25, 0, side * 0.015, side * 0.03))
        ;(s.kind === 'geta' ? soles : rush).push({ geo: one.sole.clone(), m })
        thongs.push({ geo: one.thong.clone(), m: m.clone() })
      }
      one.sole.dispose(); one.thong.dispose()
    }
    const sandals = part('geta', parent)
    const all = [...soles.map(q => ({ geo: tint(q.geo, () => [0.78, 0.66, 0.52]), m: q.m })), ...rush.map(q => ({ geo: tint(q.geo, () => [0.78, 0.71, 0.54]), m: q.m })), ...thongs.map(q => ({ geo: tint(q.geo, () => [0.23, 0.13, 0.15]), m: q.m }))]
    add(sandals, merge(all), matte(kit, '#ffffff', { roughness: 0.9, vertexColors: true }))
  }
  shade(15.93, DOMA + 0.004, -1.47, 0.9, 0.9, 0.45, 'round')
  // Its shade on the earth and on the kitchen wall, in the house's frame (it was made turned).
  shade(gx, DOMA + 0.004, gz - 0.1, gw + 0.5, gd + 0.6, 0.6)
  wallShade(gx, DOMA + G.h / 2, -PART - 0.005, gw + 0.4, G.h + 0.3, 0.3, Math.PI)

  // ------------------------------------------------------------ the shelf for one tree
  // A slab with its natural edge toward the door, on two low blocks: where one small tree is brought to greet a visitor.
  const shelf = part('genkanShelf')
  const S = GENKAN_SHELF
  {
    const sw = S.x1 - S.x0; const sl = S.z1 - S.z0
    const slab = woodBox(sw, 0.08, sl, { r: 0.015, seg: 2, grain: 'z', u: 1.1, off: r() })
    const p = slab.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      if (p.getX(i) > sw / 2 - 0.04) { p.setX(i, p.getX(i) - 0.05 * (1 + Math.sin(p.getZ(i) * 3.1 + 0.6) * 0.6 + Math.sin(p.getZ(i) * 8.3) * 0.2)) }
    }
    slab.computeVertexNormals()
    const sb = batch()
    sb.put(slab, at((S.x0 + S.x1) / 2, S.top - 0.04, (S.z0 + S.z1) / 2))
    for (const z of [S.z0 + 0.14, S.z1 - 0.14]) { sb.box(sw - 0.24, S.top - 0.08 - BOARD_Y, 0.1, (S.x0 + S.x1) / 2 - 0.05, (S.top - 0.08 + BOARD_Y) / 2, z, { grain: 'y', r: 0.01 }) }
    sb.build(shelf, keyaki, { cast: true })
    shade((S.x0 + S.x1) / 2, BOARD_Y + 0.004, (S.z0 + S.z1) / 2, sw + 0.4, sl + 0.4, 0.6)
    wallShade(HALL_X + 0.005, S.top + 0.6, (S.z0 + S.z1) / 2, sl + 0.6, 1.6, 0.25, Math.PI / 2)
  }
  // A bamboo vase hung on the wall beside it, with a single flower.
  const vase = part('kakebana')
  const vz = -2.84; const vy = BOARD_Y + 2.05
  const bamboo = matte(kit, '#b9a46a', { roughness: 0.55 })
  {
    const vb: Part[] = [
      { geo: new CylinderGeometry(0.075, 0.08, 0.6, 14, 1, true), m: at(HALL_X + 0.09, vy, vz) },
      { geo: new CylinderGeometry(0.083, 0.083, 0.035, 14), m: at(HALL_X + 0.09, vy - 0.12, vz) },
      { geo: new CylinderGeometry(0.08, 0.08, 0.02, 14), m: at(HALL_X + 0.09, vy - 0.29, vz) }
    ]
    vb.push({ geo: new CylinderGeometry(0.005, 0.005, 0.06, 5), m: at(HALL_X + 0.03, vy + 0.36, vz, 0, 0, Math.PI / 2) })
    add(vase, merge(vb), bamboo, 0, 0, 0, { cast: true })
    add(vase, tube([new Vector3(HALL_X + 0.02, vy + 0.36, vz), new Vector3(HALL_X + 0.09, vy + 0.33, vz), new Vector3(HALL_X + 0.09, vy + 0.3, vz)], () => 0.003, 4), kit.cord)
    wallShade(HALL_X + 0.006, vy, vz, 0.3, 0.8, 0.3, Math.PI / 2)
  }
  // The flower: a stem out of the vase leaning toward the room, two leaves, one bloom whose colour is the season's.
  const stemTop = new Vector3(HALL_X + 0.32, vy + 0.46, vz + 0.08)
  add(vase, tube([new Vector3(HALL_X + 0.09, vy + 0.1, vz), new Vector3(HALL_X + 0.15, vy + 0.32, vz + 0.02), stemTop], () => 0.006, 5), matte(kit, '#4a5a2e'))
  const leafMat = keep(new MeshStandardMaterial({ color: '#2f4f2a', roughness: 0.55, side: DoubleSide }))
  const leafGeo = leaf(0.12)
  add(vase, merge([
    { geo: leafGeo.clone(), m: at(HALL_X + 0.2, vy + 0.33, vz + 0.04, 0.6, -0.4, 0.3) },
    { geo: leafGeo, m: at(HALL_X + 0.26, vy + 0.4, vz + 0.03, -0.8, -0.2, -0.5) }
  ]), leafMat)
  const bloomMat = keep(new MeshStandardMaterial({ color: '#b8243a', roughness: 0.7, side: DoubleSide, emissive: new Color('#401018'), emissiveIntensity: 0.3 }))
  const bloom = add(vase, blossom(0.075), bloomMat, stemTop.x, stemTop.y, stemTop.z)
  bloom.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(0.8, 0.45, 0.1).normalize())
  add(vase, new SphereGeometry(0.018, 8, 6), matte(kit, '#e8c840'), stemTop.x + 0.012, stemTop.y + 0.008, stemTop.z)

  // ------------------------------------------------------------ the umbrellas, the hat, the lamp
  const kasa = part('bangasa')
  {
    // A glazed stoneware stand: a foot ring, the body swelling a little, a rolled lip; the glaze runs darker toward the foot and pools blue in a band.
    const R = STAND.r
    const body = lathe([[0, 0.02], [R * 0.8, 0.02], [R * 0.82, 0], [R * 0.95, 0], [R * 0.98, 0.05], [R * 1.05, 0.35], [R, 0.7], [R * 0.96, 0.76], [R * 1.04, 0.8], [R * 1.02, 0.82], [R * 0.9, 0.8], [R * 0.88, 0.1], [0, 0.08]], 32, 40)
    tint(body, (q) => { const k = 0.55 + 0.45 * smoothstep(0.0, 0.4, q.y); const band = Math.exp(-Math.pow((q.y - 0.62) / 0.04, 2)); return [k * (0.62 - 0.4 * band), k * (0.58 - 0.25 * band), k * (0.5 + 0.1 * band)] })
    // And the everyday one: a black cloth umbrella, rolled and strapped, its crook handle of cane over the rim.
    const brolly: Part[] = [{ geo: body }]
    {
      const len = 2.1
      const fold = lathe([[0, 0], [0.008, 0], [0.01, 0.12], [0.05, 0.3], [0.065, 0.7], [0.05, 1.3], [0.03, 1.55], [0.014, 1.62], [0, 1.62]], 12, 16)
      tint(fold, (q) => { const k = 0.9 + 0.1 * Math.sin(Math.atan2(q.z, q.x) * 8); return q.y < 0.12 ? [0.6, 0.58, 0.55] : [0.05 * k, 0.05 * k, 0.06 * k] })
      const lean = at(0.04, 0.05, -0.05, 0.4, -0.05, 0.06)
      brolly.push({ geo: fold, m: lean })
      brolly.push({ geo: tint(eased(0.03, 0.06, 0.03, { r: 0.008 }), () => [0.08, 0.08, 0.09]), m: lean.clone().multiply(at(0.055, 0.62, 0)) })
      brolly.push({ geo: tint(new CylinderGeometry(0.008, 0.008, len - 1.62, 8), () => [0.55, 0.55, 0.56]), m: lean.clone().multiply(at(0, 1.62 + (len - 1.62) / 2 - 0.02, 0)) })
      const hook: Vector3[] = []
      for (let i = 0; i <= 14; i++) { const a = Math.PI * i / 14; hook.push(new Vector3(0.06 - Math.cos(a) * 0.06, len + Math.sin(a) * 0.075, 0)) }
      hook.unshift(new Vector3(0, len - 0.2, 0))
      brolly.push({ geo: tint(tube(hook, () => 0.016, 8), () => [0.36, 0.22, 0.12]), m: lean })
    }
    const st = add(kasa, merge(brolly), keep(new MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.3, clearcoat: 0.7, map: kit.speckle.map })), STAND.x, DOMA, STAND.z, { cast: true })
    st.userData.info = 'bangasa'
    shade(STAND.x, DOMA + 0.004, STAND.z, 0.7, 0.7, 0.55, 'round')
    const papers: Part[] = []; const woods: Part[] = []
    for (const [dx, dz, lean, turn, len] of [[-0.05, 0.04, 0.09, 0.5, 2.25], [0.06, -0.05, 0.14, -2.2, 2.2]] as const) {
      const u = umbrella(len)
      const m = at(STAND.x + dx, DOMA + 0.05, STAND.z + dz, turn, lean)
      papers.push({ geo: u.paper, m }); woods.push({ geo: u.wood, m: m.clone() })
    }
    // Oiled paper: one the colour of persimmon tannin, one the dark brown of an old one.
    const pm = add(kasa, merge(papers.slice(0, 1)), keep(new MeshPhysicalMaterial({ color: '#8c3a1e', roughness: 0.45, clearcoat: 0.5, map: kit.speckle.map })), 0, 0, 0, { cast: true })
    add(kasa, merge(papers.slice(1)), keep(new MeshPhysicalMaterial({ color: '#5a3a22', roughness: 0.5, clearcoat: 0.4, map: kit.speckle.map })), 0, 0, 0, { cast: true })
    add(kasa, merge(woods), bamboo, 0, 0, 0, { cast: true })
    pm.userData.info = 'bangasa'
  }
  // A sedge hat on a peg on the kitchen wall, for the garden and the rain.
  const hat = part('sugegasa')
  {
    const hx = 16.25; const hy = 2.25; const hz = -PART
    add(hat, new CylinderGeometry(0.02, 0.02, 0.16, 6), kit.post, hx, hy + 0.32, hz - 0.08, { rx: Math.PI / 2 })
    const cone = lathe([[0.004, 0.33], [0.06, 0.3], [0.28, 0.16], [0.5, 0.02], [0.53, 0], [0.5, 0.008], [0.28, 0.15], [0.06, 0.29], [0, 0.32]], 28)
    const straw = matte(kit, '#c8b282', { roughness: 0.95, normalScale: new Vector2(0.7, 0.7), side: DoubleSide })
    const hm = add(hat, cone, straw, hx, hy, hz - 0.2, { cast: true })
    hm.rotation.set(-Math.PI / 2 + 0.12, 0, 0.1)
    add(hat, tube([new Vector3(hx - 0.2, hy - 0.05, hz - 0.18), new Vector3(hx - 0.05, hy - 0.42, hz - 0.12), new Vector3(hx + 0.18, hy - 0.08, hz - 0.18)], () => 0.006, 4), kit.cord)
    wallShade(hx, hy, hz - 0.005, 1.3, 1.3, 0.3, Math.PI)
  }
  // The low lamp: a paper lantern on legs, by the shoe shelf, lit as the light goes.
  const lampPart = part('andon')
  const lampPaper = keep(new MeshStandardMaterial({ color: '#f3e3bd', map: kit.speckle.map, emissive: new Color('#ffb45e'), emissiveIntensity: 0.4, roughness: 0.9, side: DoubleSide }))
  {
    const L = 0.34; const Lh = 0.62
    add(lampPart, new CylinderGeometry(L * 0.5 * Math.SQRT2, L * 0.5 * Math.SQRT2, Lh, 4, 1, true), lampPaper, LAMP.x, BOARD_Y + 0.18 + Lh / 2, LAMP.z, { ry: Math.PI / 4, receive: false })
    const lb = batch()
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) { lb.box(0.03, Lh + 0.2, 0.03, LAMP.x + sx * L / 2, BOARD_Y + (Lh + 0.2) / 2, LAMP.z + sz * L / 2, { grain: 'y' }) }
    for (const y of [BOARD_Y + 0.18, BOARD_Y + 0.18 + Lh]) {
      for (const s of [-1, 1]) { lb.box(L + 0.03, 0.025, 0.025, LAMP.x, y, LAMP.z + s * L / 2, { grain: 'x' }); lb.box(0.025, 0.025, L + 0.03, LAMP.x + s * L / 2, y, LAMP.z, { grain: 'z' }) }
    }
    lb.box(L, 0.012, L, LAMP.x, BOARD_Y + 0.19, LAMP.z)
    lb.build(lampPart, kit.lacquer, { cast: true })
    shade(LAMP.x, BOARD_Y + 0.004, LAMP.z, 0.7, 0.7, 0.5)
  }
  const pool = keep(new MeshBasicMaterial({ color: '#ffb066', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))
  {
    // The pool of the lamp's light on the boards and the wall.
    pool.map = keep(glowTexture())
    const p = ghost(add(lampPart, new PlaneGeometry(2.2, 2.2), pool, LAMP.x - 0.3, BOARD_Y + 0.006, LAMP.z + 0.3, { rx: -Math.PI / 2, receive: false }))
    p.renderOrder = 2
  }

  finishShade()

  // ------------------------------------------------------------ doors
  // Pressed-pattern frosted glass (型板ガラス): it lets light through and blurs everything behind it to colour and shape.
  // Drawn opaque: the light it passes is its glow, from a picture of what lies beyond each face (frostedTexture), the day's
  // from inside (the lattice's bars dark against it), the hall's lamp from outside after dark. Its own sheen and pattern
  // take the light that falls on it.
  const glassPics = keep(frostedTexture(kit.seed + 712))
  const glassIn = { value: new Color(0, 0, 0) }; const glassOut = { value: new Color(0, 0, 0) }
  const frosted = keep(new MeshStandardMaterial({ color: '#b4bab8', roughness: 0.42, emissive: new Color('#ffffff'), emissiveMap: glassPics.light, normalMap: glassPics.pattern, normalScale: new Vector2(0.35, 0.35), side: DoubleSide }))
  frosted.onBeforeCompile = (sh) => {
    sh.uniforms.glassIn = glassIn; sh.uniforms.glassOut = glassOut
    sh.fragmentShader = 'uniform vec3 glassIn;\nuniform vec3 glassOut;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', [
      '#ifdef USE_EMISSIVEMAP',
      // The front faces the hall: the picture's first half is the day outside; the back, the second half, the hall within.
      '  vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv * vec2( 0.5, 1.0 ) + vec2( gl_FrontFacing ? 0.0 : 0.5, 0.0 ) );',
      '  totalEmissiveRadiance = emissiveColor.rgb * ( gl_FrontFacing ? glassIn : glassOut );',
      // Seen from the hall it shows little of the light on its own face: what comes through it is most of it.
      '  diffuseColor.rgb *= gl_FrontFacing ? 0.3 : 1.0;',
      '#endif'
    ].join('\n'))
  }
  frosted.customProgramCacheKey = () => 'frostedGlass'
  const doors: SlidingDoor[] = []
  const [koshiPlan, chanomaPlan, kitchenPlan] = GENKAN_DOORS as [DoorPlan, DoorPlan, DoorPlan]

  // The lattice door: two leaves in their own tracks, each a frame with boards
  // below and close-set bars above, papered behind; posts, lintel and sill
  // seen from inside and out; the name plate on the post outside.
  {
    const dg = new Group()
    dg.userData.info = 'koshido'
    const fr = batch()
    for (const z of [KOSHI.z0 - jamb / 2, KOSHI.z1 + jamb / 2]) { fr.box(0.2, HEAD - DOMA + 0.15, jamb, IN.line, (DOMA + HEAD + 0.15) / 2, z, { r: 0.01, grain: 'y' }) }
    fr.box(0.2, 0.16, KOSHI.z1 - KOSHI.z0 + jamb * 2 + 0.2, IN.line, HEAD + 0.08, (KOSHI.z0 + KOSHI.z1) / 2, { r: 0.01, grain: 'z' })
    // Outside, a deeper head beam over the door, under the eave.
    fr.box(0.12, 0.22, KOSHI.z1 - KOSHI.z0 + 0.9, IN.line + 0.12, HEAD + 0.3, (KOSHI.z0 + KOSHI.z1) / 2, { r: 0.012, grain: 'z' })
    fr.build(dg, kit.post, { cast: true })
    // The sill: a long granite threshold with the two grooves the leaves run in.
    add(dg, woodBox(0.32, 0.06, KOSHI.z1 - KOSHI.z0 + jamb * 2, { r: 0.01, grain: 'z' }), stone, IN.line, DOMA + 0.0, (KOSHI.z0 + KOSHI.z1) / 2, { receive: true })
    const leafH = HEAD - DOMA - 0.04
    const leafOf = (x: number) => {
      const pg = new Group()
      pg.userData.info = 'koshido'
      const w = KOSHI.w
      const lb = batch()
      const st = 0.085
      for (const s of [-1, 1]) { lb.box(0.06, leafH, st, 0, DOMA + 0.03 + leafH / 2, s * (w / 2 - st / 2), { grain: 'y', r: 0.006 }) }
      lb.box(0.06, 0.1, w - st * 2, 0, DOMA + 0.03 + leafH - 0.05, 0, { grain: 'z' })
      lb.box(0.06, 0.18, w - st * 2, 0, DOMA + 0.03 + 0.09, 0, { grain: 'z' })
      // A low kick board; above it, frosted glass of a pressed pattern behind the lattice, the full height, so the light comes through.
      const mid = DOMA + 0.5
      lb.box(0.06, 0.07, w - st * 2, 0, mid, 0, { grain: 'z' })
      lb.box(0.02, mid - DOMA - 0.24, w - st * 2 + 0.01, 0.008, (mid + DOMA + 0.21) / 2, 0, { grain: 'y', u: 0.5 })
      const n = 15
      const top = DOMA + 0.03 + leafH - 0.1; const bot = mid + 0.035
      for (let i = 0; i < n; i++) { lb.box(0.03, top - bot, 0.022, 0.014, (top + bot) / 2, -w / 2 + st + (i + 0.5) * (w - st * 2) / n, { grain: 'y' }) }
      for (const y of [bot + (top - bot) * 0.33, bot + (top - bot) * 0.66]) { lb.box(0.02, 0.026, w - st * 2, 0.02, y, 0, { grain: 'z' }) }
      lb.build(pg, kit.post, { cast: true })
      // Each leaf its half of the pictures, the east one first.
      const paneGeo = new PlaneGeometry(w - st * 2, top - bot)
      const uv = paneGeo.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) { uv.setX(i, uv.getX(i) * 0.5 + (x > IN.line ? 0 : 0.5)) }
      const pane = new Mesh(keep(paneGeo), frosted)
      pane.position.set(-0.01, (top + bot) / 2, 0); pane.rotation.y = -Math.PI / 2
      // In the house's shadow: the sun reaches its inside face only through the glass, as its glow.
      pane.receiveShadow = true
      pg.add(pane)
      // A brass pull let into the stile, both faces, and the lock plate with its keyhole where the leaves meet.
      const fit: Part[] = []
      for (const sx of [-1, 1]) {
        fit.push({ geo: new BoxGeometry(0.008, 0.2, 0.045), m: at(sx * 0.032, DOMA + 1.55, -w / 2 + st / 2) })
        fit.push({ geo: new BoxGeometry(0.008, 0.12, 0.04), m: at(sx * 0.032, DOMA + 1.3, w / 2 - st / 2) })
      }
      add(pg, merge(fit), keep(new MeshStandardMaterial({ color: '#b8924e', roughness: 0.3, metalness: 0.9 })))
      pg.position.x = x
      dg.add(pg)
      return pg
    }
    // Panel 0 (east) in the outer track, panel 1 (west) in the inner one.
    const p0 = leafOf(IN.line + 0.035); const p1 = leafOf(IN.line - 0.035)
    // The name plate on the wall beside the door, outside.
    const plate = new Group(); plate.userData.info = 'hyosatsu'
    const plateTex = keep(namePlateTexture(kit.seed + 702))
    const plateMat = keep(new MeshStandardMaterial({ map: plateTex, roughness: 0.85 }))
    const pw = 0.28; const ph = 0.95
    const pb = new Mesh(keep(new BoxGeometry(0.03, ph, pw)), [kit.post, kit.post, kit.post, kit.post, kit.post, kit.post])
    pb.position.set(17.575, 2.05, KOSHI.z0 - 0.42)
    const face = new Mesh(keep(new PlaneGeometry(pw - 0.01, ph - 0.01)), plateMat)
    face.position.set(17.592, 2.05, KOSHI.z0 - 0.42); face.rotation.y = Math.PI / 2
    plate.add(pb, face)
    dg.add(plate)
    const door = new SlidingDoor(koshiPlan, dg, [p0, p1])
    doors.push(door)
  }

  // The fusuma into the living room: one leaf, papered plain both sides, sliding into the wall; its frame on both faces.
  {
    const dg = new Group()
    dg.userData.info = 'hikido'
    const fr = batch()
    for (const z of [chanomaPlan.span[0] - 0.04, chanomaPlan.span[1] + 0.04]) { fr.box(0.14, BEAM - FLOOR, 0.08, 12.56, FLOOR + (BEAM - FLOOR) / 2, z, { grain: 'y' }) }
    fr.box(0.2, 0.05, chanomaPlan.span[1] - chanomaPlan.span[0] + 0.1, 12.56, FLOOR - 0.012, (chanomaPlan.span[0] + chanomaPlan.span[1]) / 2, { r: 0.006, grain: 'z' })
    fr.box(0.14, 0.18, chanomaPlan.span[1] - chanomaPlan.span[0] + 0.2, HALL_X + 0.01, BEAM + 0.09, (chanomaPlan.span[0] + chanomaPlan.span[1]) / 2, { r: 0.01, grain: 'z' })
    fr.build(dg, kit.post)
    const leafG = new Group()
    leafG.userData.info = 'fusuma'
    kit.fusumaSet([{ x: 12.56, z: 0, ry: 0, w: chanomaPlan.width, pull: 0.8 }], leafG)
    dg.add(leafG)
    const none = new Group()
    dg.add(none)
    doors.push(new SlidingDoor(chanomaPlan, dg, [leafG, none]))
  }

  // The board door into the kitchen: mairado, sliding into the hollow wall.
  {
    const dg = new Group()
    dg.userData.info = 'itado'
    const fr = batch()
    fr.box(0.08, BEAM - FLOOR, 0.16, kitchenPlan.span[0] - 0.02, FLOOR + (BEAM - FLOOR) / 2, 0, { grain: 'y' })
    // The mouth of the pocket: a post either face.
    for (const s of [-1, 1]) { fr.box(0.06, BEAM - FLOOR, 0.04, kitchenPlan.span[1] + 0.03, FLOOR + (BEAM - FLOOR) / 2, s * (PART - 0.02), { grain: 'y' }) }
    fr.box(kitchenPlan.span[1] - kitchenPlan.span[0] + 0.2, 0.18, 0.16, (kitchenPlan.span[0] + kitchenPlan.span[1]) / 2, BEAM + 0.09, 0, { r: 0.01, grain: 'x' })
    fr.box(kitchenPlan.span[1] - kitchenPlan.span[0] + 0.1, 0.05, 0.16, (kitchenPlan.span[0] + kitchenPlan.span[1]) / 2, FLOOR - 0.012, 0, { r: 0.006, grain: 'x' })
    fr.build(dg, kit.post)
    const leafG = new Group()
    leafG.userData.info = 'itado'
    const bd = boardDoor(kitchenPlan.width, BEAM - FLOOR - 0.02, r)
    add(leafG, bd.panel, cedar, 0, FLOOR + 0.01, 0, { cast: true })
    add(leafG, bd.rails, kit.post, 0, FLOOR + 0.01, 0)
    dg.add(leafG)
    const none = new Group()
    dg.add(none)
    doors.push(new SlidingDoor(kitchenPlan, dg, [none, leafG]))
  }

  const lampAt = new Vector3(LAMP.x, BOARD_Y + 0.5, LAMP.z)
  const dayLight = new Color(1.0, 0.98, 0.94); const dim = new Color()
  const seasonBloom: Record<Season, string> = { spring: '#e8889a', summer: '#4a62c8', autumn: '#7a4aa8', winter: '#b8243a' }

  return {
    group: g,
    doors,
    lamp: lampAt,
    setSun (v: number) {
      // The guests' hall beyond the shikidai is built later and hears of the day from here (toritsugi.ts).
      toritsugiSun(v)
      lampPaper.emissiveIntensity = lerp(2.4, 0.25, v)
      pool.opacity = lerp(0.28, 0, Math.min(1, v * 1.6))
      // By day the frosted glass is the brightest thing in the hall, never white; at dusk it goes blue and then grey. From
      // outside after dark it glows with the lamp in the hall; by day the hall behind it is dim.
      const day = Math.pow(smoothstep(0.01, 0.7, v), 0.6)
      glassIn.value.setRGB(0.62, 0.68, 0.78).lerp(dayLight, smoothstep(0.15, 0.6, v)).multiplyScalar(lerp(0.006, 0.2, day))
      const lit = 1 - smoothstep(0.12, 0.45, v)
      glassOut.value.setRGB(1.0, 0.62, 0.3).multiplyScalar(0.5 * lit).add(dim.setRGB(0.05, 0.05, 0.048).multiplyScalar(day))
    },
    setSeason (season: Season) {
      toritsugiSeason(season)
      bloomMat.color.set(seasonBloom[season])
      bloomMat.emissive.set(seasonBloom[season]).multiplyScalar(0.25)
    }
  }
}
