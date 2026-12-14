// The things a family keeps in its living room, beyond the hearth and the
// table: a pendulum clock on the post between the doors, ticking, with the
// tear-off calendar under it showing today; an ink sketch of a pine in a
// frame over the painted fusuma; a lamp with a frosted glass shade hung low
// over the table, a pull-cord from its socket, lit as the light goes; and a
// go board by the shoji with a game left half played, the lids of the bowls
// off and turned up with the captured stones in them.
//
// From life: the 柱時計 of the period is a wall clock in a dark-stained case,
// an eight-sided frame round the dial over a box with a glass door where the
// brass pendulum swings; it hangs on a post, not a wall, hence its name. The
// 日めくり calendar hangs on a nail under it. The 1980s pendant (ペンダント
// ライト) is a milk-glass dome or a shade of paper on a frame, on a flex from a
// ceiling rose, with a long pull-string. The go board (碁盤) is a block of
// kaya with four legs carved like gardenia fruit; its lines are lacquer.
//
// Each thing is one or two draws: the go board, its legs, lines and bowls one
// mesh; all its stones one instanced mesh.

import {
  Group, Mesh, PlaneGeometry, CylinderGeometry, SphereGeometry, BoxGeometry, InstancedMesh,
  MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, Color, Vector3, Matrix4, AdditiveBlending,
  type BufferGeometry, type Material, type Object3D
} from 'three'
import { makeRng, lerp, rand } from './rng'
import { canvas, tex } from './textures'
import { merge, at, lathe, tube, tint, uvMap, type Part } from './roomParts'
import { eased } from './roomFabric'
import { FLOOR, CEIL, BEAM, type HouseKit } from './room'
import { goGame, glowTexture } from './hearth'
import type { Shades } from './roomsFrame'

/** The go board: where it stands. */
export const GOBAN = { x: 6.3, z: 3.0 }
/** The clock: on the face of the post between the doors to the entrance and the kitchen, facing into the room. */
export const CLOCK = { x: 12.22, y: BEAM - 0.85, z: -0.1 }

export interface Warmth {
  setSun (v: number): void
  update (time: number): void
}

/** The clock's dial: white enamel, black numerals round a ring, the maker's name. */
function dialTexture () {
  const W = 256
  const { c, ctx } = canvas(W, W)
  ctx.fillStyle = '#efe9da'; ctx.fillRect(0, 0, W, W)
  const g = ctx.createRadialGradient(W / 2, W / 2, W * 0.3, W / 2, W / 2, W * 0.55)
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(120,100,60,0.25)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, W)
  ctx.strokeStyle = '#1c1a18'; ctx.lineWidth = 2
  ctx.beginPath(); ctx.arc(W / 2, W / 2, W * 0.4, 0, Math.PI * 2); ctx.stroke()
  ctx.beginPath(); ctx.arc(W / 2, W / 2, W * 0.36, 0, Math.PI * 2); ctx.stroke()
  ctx.fillStyle = '#1c1a18'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.font = 'bold 26px Georgia, serif'
  for (let i = 1; i <= 12; i++) {
    const a = i / 12 * Math.PI * 2
    ctx.fillText(String(i), W / 2 + Math.sin(a) * W * 0.3, W / 2 - Math.cos(a) * W * 0.3)
  }
  for (let i = 0; i < 60; i++) {
    const a = i / 60 * Math.PI * 2
    const r0 = W * 0.36; const r1 = W * (i % 5 ? 0.38 : 0.4)
    ctx.beginPath(); ctx.moveTo(W / 2 + Math.sin(a) * r0, W / 2 - Math.cos(a) * r0); ctx.lineTo(W / 2 + Math.sin(a) * r1, W / 2 - Math.cos(a) * r1); ctx.stroke()
  }
  ctx.font = '12px Georgia, serif'; ctx.fillText('SEIKOSHA', W / 2, W * 0.64)
  return tex(c, { repeat: false })
}

/**
 * The calendar as one picture: a red card from the rice merchant with the
 * block of leaves on it, today's on top, the day large in the middle in red
 * on a Sunday; a white margin at the foot for the block's edges.
 */
function calendarAtlas (date: Date) {
  const W = 192; const H = 320
  const { c, ctx } = canvas(W, H)
  ctx.fillStyle = '#f4efe4'; ctx.fillRect(0, 0, W, H)
  // The card.
  ctx.fillStyle = '#a8382c'; ctx.fillRect(0, 0, W, 300)
  ctx.fillStyle = 'rgba(250,220,160,0.85)'
  for (let i = 0; i < 6; i++) { ctx.fillRect(W * 0.5 - 30 + i * 10, 14, 7, 9) }
  // The block's top leaf.
  const lx = 22; const ly = 52; const lw = W - 44; const lh = 230
  ctx.fillStyle = '#efe8d8'; ctx.fillRect(lx, ly, lw, lh)
  const sunday = date.getDay() === 0
  ctx.fillStyle = sunday ? '#a8231c' : '#1c1a18'
  ctx.font = 'bold 96px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText(String(date.getDate()), lx + lw / 2, ly + lh * 0.52)
  ctx.font = 'bold 22px Georgia, serif'
  ctx.fillText(String(date.getMonth() + 1), lx + 18, ly + 20)
  ctx.fillStyle = 'rgba(30,28,26,0.55)'
  const r = makeRng(date.getDate() * 31 + date.getMonth())
  for (const [x, y0, n] of [[lx + lw - 12, ly + 12, 7], [lx + 10, ly + 50, 5], [lx + lw - 12, ly + 150, 6]] as const) {
    for (let i = 0; i < n; i++) { ctx.fillRect(x - 4, y0 + i * 10, 7, 6 - (r() < 0.3 ? 3 : 0)) }
  }
  ctx.fillRect(lx + lw / 2 - 40, ly + lh - 22, 80, 6)
  // The torn stub of yesterday's leaf at the top.
  ctx.fillStyle = '#f7f2e8'; ctx.fillRect(lx, ly - 6, lw, 8)
  return tex(c, { repeat: false })
}

/**
 * An ink sketch of a pine on paper, with its frame's wood painted round it
 * so frame and picture are one: a trunk that leans and turns back, pads of
 * needles in dabs of grey wash, empty paper round it, a small red seal.
 */
function inkPineAtlas (seed: number) {
  const W = 768; const H = 288; const B = 16
  const { c, ctx } = canvas(W, H)
  const r = makeRng(seed)
  // The frame's wood: a dark stained cedar, its grain along the rails.
  ctx.fillStyle = '#4a3424'; ctx.fillRect(0, 0, W, H)
  for (let i = 0; i < 80; i++) { ctx.fillStyle = `rgba(${r() < 0.5 ? '30,20,14' : '110,80,56'},${rand(r, 0.1, 0.3)})`; ctx.fillRect(0, rand(r, 0, H), W, rand(r, 0.5, 2)) }
  ctx.save(); ctx.beginPath(); ctx.rect(B, B, W - B * 2, H - B * 2); ctx.clip()
  ctx.fillStyle = '#ece3cf'; ctx.fillRect(0, 0, W, H)
  ctx.translate(0, 16)
  for (let i = 0; i < 1200; i++) { ctx.fillStyle = `rgba(120,100,70,${rand(r, 0.02, 0.06)})`; ctx.fillRect(rand(r, 0, W), rand(r, -16, H), rand(r, 1, 3), rand(r, 1, 3)) }
  const trunk: Array<[number, number]> = [[250, 250], [262, 205], [250, 165], [282, 128], [340, 104], [400, 96]]
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  for (let pass = 0; pass < 3; pass++) {
    ctx.strokeStyle = `rgba(30,26,22,${0.5 - pass * 0.12})`
    ctx.lineWidth = 16 - pass * 4
    ctx.beginPath()
    trunk.forEach(([x, y], i) => { const jx = rand(r, -2, 2); if (i) { ctx.lineTo(x + jx, y + pass * 2) } else { ctx.moveTo(x + jx, y) } })
    ctx.stroke()
  }
  ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(30,26,22,0.6)'
  ctx.beginPath(); ctx.moveTo(262, 190); ctx.quadraticCurveTo(330, 180, 420, 196); ctx.stroke()
  for (const [cx, cy, s] of [[405, 92, 1.2], [445, 190, 0.9], [300, 118, 0.7], [520, 108, 0.6]] as const) {
    const wash = ctx.createRadialGradient(cx, cy, 4, cx, cy, 70 * s)
    wash.addColorStop(0, 'rgba(40,46,40,0.28)'); wash.addColorStop(1, 'rgba(40,46,40,0)')
    ctx.fillStyle = wash; ctx.beginPath(); ctx.ellipse(cx, cy, 80 * s, 30 * s, 0, 0, Math.PI * 2); ctx.fill()
    for (let i = 0; i < 70 * s; i++) {
      const x = cx + rand(r, -70, 70) * s; const y = cy + rand(r, -18, 14) * s
      const a = rand(r, -2.6, -0.5); const l = rand(r, 6, 13)
      ctx.strokeStyle = `rgba(22,26,22,${rand(r, 0.35, 0.75)})`; ctx.lineWidth = rand(r, 1, 2.2)
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke()
    }
  }
  ctx.fillStyle = 'rgba(30,26,22,0.6)'
  for (let i = 0; i < 6; i++) { ctx.fillRect(668 + rand(r, -2, 2), 30 + i * 22, 12, 14 - (r() < 0.3 ? 5 : 0)) }
  ctx.fillStyle = '#a8322a'; ctx.fillRect(664, 176, 22, 22)
  ctx.fillStyle = '#ece3cf'; ctx.fillRect(668, 180, 6, 14); ctx.fillRect(677, 180, 5, 6)
  ctx.restore()
  return tex(c, { repeat: false })
}

export function buildWarmth (kit: HouseKit, g: Group, shades: Shades, wood: Material, at0: { table: { x: number, z: number, top: number } }): Warmth {
  const { keep } = kit
  const r = makeRng(kit.seed + 900)
  const part = (info: string, parent: Object3D = g) => { const x = new Group(); x.userData.info = info; parent.add(x); return x }
  const add = (parent: Object3D, geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0, o: { cast?: boolean, receive?: boolean, ry?: number, rx?: number, rz?: number } = {}) => {
    const m = new Mesh(keep(geo), mat)
    m.position.set(x, y, z); m.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)
    m.castShadow = !!o.cast; m.receiveShadow = o.receive !== false
    parent.add(m)
    return m
  }
  const hue = (geo: BufferGeometry, c: [number, number, number]) => tint(geo, () => c)
  const brass = keep(new MeshStandardMaterial({ color: '#a8823e', roughness: 0.3, metalness: 0.9 }))

  // ------------------------------------------------------------ the clock and the calendar
  const clock = part('hashiradokei')
  const C = CLOCK
  const cw = 0.52; const back = 12.31
  const dialY = C.y + 0.34
  {
    // The case, dark-stained: the eight-sided frame round the dial, the box below with its glass door, a moulding at the foot.
    const stain: [number, number, number] = [0.34, 0.22, 0.15]
    const parts: Part[] = []
    const d = back - C.x
    const oct: Vector3[] = []
    for (let i = 0; i <= 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2; oct.push(new Vector3(0, Math.cos(a) * 0.29, Math.sin(a) * 0.29)) }
    for (let i = 0; i < 8; i++) {
      const a = oct[i] as Vector3; const b = oct[i + 1] as Vector3
      const len = a.distanceTo(b) + 0.03
      const mid = a.clone().add(b).multiplyScalar(0.5)
      const ang = Math.atan2(b.y - a.y, b.z - a.z)
      parts.push({ geo: hue(eased(d * 2, 0.06, len, { grain: 2, r: 0.01 }), stain), m: at(C.x, dialY + mid.y, C.z + mid.z, 0, -ang) })
    }
    parts.push({ geo: hue(eased(d * 2 - 0.02, 0.58, 0.04, { grain: 1, r: 0.008 }), stain), m: at(C.x, dialY, C.z, 0) })
    const boxTop = dialY - 0.27; const boxBot = C.y - 0.5
    for (const s of [-1, 1]) { parts.push({ geo: hue(eased(d * 2, boxTop - boxBot, 0.05, { grain: 1, r: 0.008 }), stain), m: at(C.x, (boxTop + boxBot) / 2, C.z + s * (cw / 2 - 0.025)) }) }
    for (const y of [boxTop, boxBot]) { parts.push({ geo: hue(eased(d * 2 + 0.03, 0.05, cw + 0.04, { grain: 2, r: 0.012 }), stain), m: at(C.x - 0.015, y, C.z) }) }
    // The glass door's frame, and the dark inside of the box behind it.
    for (const y of [boxTop - 0.04, boxBot + 0.04]) { parts.push({ geo: hue(eased(0.03, 0.035, cw - 0.08, { lod: 'far' }), stain), m: at(C.x - d, y, C.z) }) }
    parts.push({ geo: hue(new PlaneGeometry(cw - 0.08, boxTop - boxBot - 0.06), [0.08, 0.06, 0.05]), m: at(back - 0.01, (boxTop + boxBot) / 2, C.z, -Math.PI / 2) })
    add(clock, merge(parts), wood)
    add(clock, new PlaneGeometry(0.42, 0.42), keep(new MeshStandardMaterial({ map: keep(dialTexture()), roughness: 0.45 })), C.x - d + 0.03, dialY, C.z, { ry: -Math.PI / 2 })
    shades.upright(back - 0.004, C.y - 0.05, C.z, cw + 0.2, 1.3, 0.3, -Math.PI / 2)
  }
  // The hands, set to the hour of the day as it passes.
  const hands = new Group()
  hands.position.set(C.x - (back - C.x) + 0.02, dialY, C.z)
  clock.add(hands)
  const hour = new Group(); const minute = new Group()
  hands.add(hour, minute)
  add(hour, new BoxGeometry(0.006, 0.1, 0.014), kit.dark, 0, 0.045, 0)
  add(minute, new BoxGeometry(0.006, 0.15, 0.009), kit.dark, -0.004, 0.07, 0)
  // The pendulum behind the glass.
  const pend = new Group()
  pend.position.set(C.x - 0.02, dialY - 0.3, C.z)
  clock.add(pend)
  add(pend, merge([{ geo: new BoxGeometry(0.006, 0.4, 0.012), m: at(0, -0.2, 0) }, { geo: new CylinderGeometry(0.06, 0.06, 0.012, 20), m: at(0, -0.42, 0, 0, 0, Math.PI / 2) }]), brass)
  // The calendar under it, on a nail in the post.
  const cal = part('himekuri')
  {
    const cy = FLOOR + 2.25; const w = 0.3; const h = 0.5
    const atlas = keep(calendarAtlas(new Date()))
    // UVs: the card and its leaf from the picture; the block's edges from the white at its foot.
    const card = new PlaneGeometry(w, h)
    const block = uvMap(new BoxGeometry(0.035, h * 0.72, w * 0.77), () => [0.5, 0.03])
    // The top leaf's face, on the block's front.
    const leafFace = uvMap(new PlaneGeometry(w * 0.77, h * 0.72), (p) => [0.5 + p.x / (w * 0.77) * (148 / 192), 1 - (52 + 115) / 320 + p.y / (h * 0.72) * (230 / 320)])
    const m = merge([
      { geo: uvMap(card, (p) => [0.5 + p.x / w, 1 - (1 - (p.y / h + 0.5)) * (300 / 320)]), m: at(back - 0.003, cy, C.z, -Math.PI / 2) },
      { geo: block, m: at(back - 0.022, cy - 0.04, C.z) },
      { geo: leafFace, m: at(back - 0.041, cy - 0.04, C.z, -Math.PI / 2) }
    ])
    add(cal, m, keep(new MeshStandardMaterial({ map: atlas, roughness: 0.9 })))
    shades.upright(back - 0.004, cy - 0.02, C.z, 0.42, 0.62, 0.25, -Math.PI / 2)
  }

  // ------------------------------------------------------------ the ink pine
  // In a plain frame over the painted fusuma on the south wall, facing into the room.
  const pine = part('suibokuga')
  {
    const pw = 2.6; const ph = 0.86 + 0.06; const px = 5.1; const py = BEAM + 0.84
    const atlas = keep(inkPineAtlas(kit.seed + 901))
    // A shallow box: its face the picture and frame; its edges from the frame's wood at the picture's corner.
    const face = uvMap(new PlaneGeometry(pw, ph), (p) => [p.x / pw + 0.5, p.y / ph + 0.5])
    const edges = uvMap(new BoxGeometry(pw, ph, 0.03), () => [0.005, 0.5])
    add(pine, merge([{ geo: face, m: at(0, 0, 0.016) }, { geo: edges }]), keep(new MeshStandardMaterial({ map: atlas, roughness: 0.85 })), px + 0.016, py, 0, { ry: Math.PI / 2 })
    shades.upright(5.075, py - 0.05, 0, pw + 0.3, ph + 0.3, 0.25, Math.PI / 2)
  }

  // ------------------------------------------------------------ the lamp over the table
  const T = at0.table
  const lamp = part('denki')
  const shadeY = FLOOR + 2.9
  const glass = keep(new MeshStandardMaterial({ color: '#f6f2ea', emissive: new Color('#ffcf8a'), emissiveIntensity: 0.1, roughness: 0.35, map: kit.speckle.map }))
  {
    // A milk-glass dome with a frilled rim, the bulb under it, on a flex from a rose in the ceiling.
    const dome = lathe([[0.06, 0.36], [0.1, 0.355], [0.2, 0.32], [0.33, 0.22], [0.42, 0.09], [0.45, 0.02], [0.47, 0.0], [0.46, -0.01], [0.43, 0.02], [0.4, 0.08], [0.31, 0.2], [0.19, 0.29], [0.09, 0.32], [0.06, 0.32]], 128)
    const p = dome.getAttribute('position')
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); if (p.getY(i) < 0.05) { p.setY(i, p.getY(i) + 0.008 * Math.sin(a * 16)) } }
    dome.computeVertexNormals()
    add(lamp, merge([{ geo: dome }, { geo: new SphereGeometry(0.075, 14, 10), m: at(0, 0.17, 0) }]), glass, T.x, shadeY, T.z, { receive: false })
    const fit: Part[] = []
    fit.push({ geo: new CylinderGeometry(0.004, 0.004, CEIL - shadeY - 0.42, 5), m: at(0, 0.42 + (CEIL - shadeY - 0.42) / 2, 0) })
    fit.push({ geo: lathe([[0.03, 0.27], [0.04, 0.3], [0.045, 0.4], [0.03, 0.44], [0, 0.45]], 12) })
    fit.push({ geo: new CylinderGeometry(0.06, 0.07, 0.04, 14), m: at(0, CEIL - shadeY - 0.02, 0) })
    // The pull-string, from the socket down through the shade's side to a bead a hand above the table.
    const pull = [new Vector3(0.03, 0.3, 0), new Vector3(0.2, 0.15, 0.04), new Vector3(0.33, -0.2, 0.06), new Vector3(0.34, -0.75, 0.06)]
    fit.push({ geo: tube(pull, () => 0.0035, 4) })
    fit.push({ geo: new SphereGeometry(0.018, 8, 6), m: at(0.34, -0.77, 0.06) })
    add(lamp, merge(fit), keep(new MeshStandardMaterial({ color: '#3a3430', roughness: 0.5 })), T.x, shadeY, T.z)
  }
  // Its light: a pool on the table and a wider one on the mats.
  const pool = keep(new MeshBasicMaterial({ map: keep(glowTexture()), color: '#ffb468', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))
  {
    const a = new PlaneGeometry(2.6, 2.6); a.rotateX(-Math.PI / 2)
    const b = new PlaneGeometry(6, 6); b.rotateX(-Math.PI / 2)
    const m = add(lamp, merge([{ geo: a, m: at(T.x, T.top + 0.004, T.z) }, { geo: b, m: at(T.x, FLOOR + 0.008, T.z) }]), pool, 0, 0, 0, { receive: false })
    m.raycast = () => {}
    m.renderOrder = 2
  }

  // ------------------------------------------------------------ the go board
  const go = part('goban')
  const G = GOBAN
  const BW = 1.15; const BD = BW * 1.07; const BT = 0.36; const LEG = 0.22; const turn = 0.08
  {
    const kaya: [number, number, number] = [1.35, 1.18, 0.86]
    const parts: Part[] = []
    const local = (x: number, y: number, z: number, ry = 0, rx = 0) => at(G.x, FLOOR, G.z, turn).multiply(at(x, y, z, ry, rx))
    parts.push({ geo: hue(eased(BW, BT, BD, { grain: 2, r: 0.018, lod: 'mid' }), kaya), m: local(0, LEG + BT / 2, 0) })
    // The lines, black lacquer a hair proud of the face; the nine star points.
    const m = BW * 0.06; const step = (BW - 2 * m) / 18; const sd = (BD - 2 * m * 1.07) / 18
    const top = LEG + BT + 0.0008
    const ink: [number, number, number] = [0.05, 0.04, 0.035]
    for (let i = 0; i < 19; i++) {
      parts.push({ geo: hue(new BoxGeometry(0.004, 0.0016, BD - 2 * m * 1.07), ink), m: local(-BW / 2 + m + i * step, top, 0) })
      parts.push({ geo: hue(new BoxGeometry(BW - 2 * m, 0.0016, 0.004), ink), m: local(0, top, -BD / 2 + m * 1.07 + i * sd) })
    }
    for (const i of [3, 9, 15]) { for (const j of [3, 9, 15]) { parts.push({ geo: hue(new CylinderGeometry(0.008, 0.008, 0.002, 10), ink), m: local(-BW / 2 + m + i * step, top, -BD / 2 + m * 1.07 + j * sd) }) } }
    // Four legs carved like gardenia fruit (梔子, "no mouth": the onlooker says nothing).
    const leg = lathe([[0, 0], [0.06, 0], [0.085, 0.02], [0.11, 0.07], [0.115, 0.11], [0.1, 0.16], [0.07, 0.2], [0.05, LEG], [0, LEG]], 16, 20)
    const lp = leg.getAttribute('position')
    for (let i = 0; i < lp.count; i++) { const a = Math.atan2(lp.getZ(i), lp.getX(i)); const k = 1 - 0.08 * Math.pow(Math.abs(Math.sin(a * 3)), 3) * Math.sin(Math.PI * Math.min(1, lp.getY(i) / LEG)); lp.setX(i, lp.getX(i) * k); lp.setZ(i, lp.getZ(i) * k) }
    leg.computeVertexNormals()
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) { parts.push({ geo: hue(leg.clone(), kaya), m: local(sx * BW * 0.32, 0, sz * BD * 0.32) }) }
    leg.dispose()
    // The two bowls of mulberry beside the board, lids off and turned up.
    const mulberry: [number, number, number] = [0.62, 0.34, 0.2]
    const bowl = lathe([[0, 0], [0.08, 0], [0.13, 0.04], [0.15, 0.1], [0.13, 0.17], [0.1, 0.18], [0.09, 0.172], [0.11, 0.165], [0.125, 0.1], [0, 0.1]], 24, 20)
    const lid = lathe([[0, 0.05], [0.1, 0.045], [0.135, 0.02], [0.14, 0], [0.13, 0.002], [0.095, 0.035], [0, 0.04]], 24)
    const BOWLS = [[-0.25, 0.8], [0.3, -0.8]] as const
    for (const [dx, dz] of BOWLS) {
      parts.push({ geo: hue(bowl.clone(), mulberry), m: local(dx, 0, dz) })
      parts.push({ geo: hue(lid.clone(), mulberry), m: local(dx + 0.3, 0, dz * 0.95) })
    }
    bowl.dispose(); lid.dispose()
    add(go, merge(parts), wood, 0, 0, 0, { cast: true })
    shades.flat(G.x, FLOOR + 0.004, G.z, BW + 0.6, BW + 0.7, 0.55, 'rect', turn)
    shades.flat(G.x + BOWLS[0][0], FLOOR + 0.004, G.z + BOWLS[0][1], 0.5, 0.5, 0.5, 'round')
    shades.flat(G.x + BOWLS[1][0], FLOOR + 0.004, G.z + BOWLS[1][1], 0.5, 0.5, 0.5, 'round')
    // The stones: the game so far on the board, a heap in each bowl, a few captured in each lid; one instanced mesh, black and white by instance colour.
    const stone = new SphereGeometry(0.026, 12, 6)
    stone.scale(1, 0.42, 1)
    const list: Array<{ m: Matrix4, black: boolean }> = []
    for (const [cx, cy, black] of goGame(kit.seed + 903, 58)) {
      list.push({ m: local(-BW / 2 + m + cx * step + (r() - 0.5) * 0.006, LEG + BT + 0.011, -BD / 2 + m * 1.07 + cy * sd + (r() - 0.5) * 0.006, r() * 3), black })
    }
    BOWLS.forEach(([dx, dz], b) => {
      for (let i = 0; i < 26; i++) {
        const a = rand(r, 0, Math.PI * 2); const d = Math.sqrt(r()) * 0.1
        list.push({ m: local(dx + Math.cos(a) * d, 0.1 + 0.012 + (0.1 - d) * 0.25 + rand(r, 0, 0.02), dz + Math.sin(a) * d, r() * 3, rand(r, -0.3, 0.3)), black: b === 0 })
      }
      for (let i = 0; i < 4 - b; i++) { list.push({ m: local(dx + 0.3 + rand(r, -0.05, 0.05), 0.04, dz * 0.95 + rand(r, -0.05, 0.05), r() * 3), black: b === 1 }) }
    })
    const im = keep(new InstancedMesh(keep(stone), keep(new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.28, clearcoat: 0.6 })), list.length))
    const black = new Color('#151515'); const white = new Color('#f2efe8')
    list.forEach((s, i) => { im.setMatrixAt(i, s.m); im.setColorAt(i, s.black ? black : white) })
    im.receiveShadow = true
    go.add(im)
  }

  return {
    setSun (v: number) {
      // The lamp is put on as the light goes, and is off in the day.
      const on = 1 - Math.min(1, v * 1.6)
      glass.emissiveIntensity = lerp(0.04, 1.6, on)
      pool.opacity = 0.22 * on
    },
    update (time: number) {
      // The pendulum swings once a second each way; the hands keep the hour.
      pend.rotation.x = Math.sin(time * Math.PI) * 0.1
      const now = new Date()
      const mins = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60
      minute.rotation.x = -(mins % 60) / 60 * Math.PI * 2
      hour.rotation.x = -(mins % 720) / 720 * Math.PI * 2
    }
  }
}

export type { Object3D }
