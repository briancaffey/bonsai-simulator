// The things a family keeps in its living room, beyond the table and the
// brazier: a pendulum clock on the wall between the doors, ticking, with
// the tear-off calendar under it showing today; an ink sketch of a pine in a
// frame over the lintel; a lamp with a paper shade hung low over the table,
// lit as the light goes; and a go board by the shoji with a game left half
// played, the lids of the bowls off, a cushion either side.

import {
  Group, Mesh, PlaneGeometry, CylinderGeometry, SphereGeometry, BoxGeometry, CircleGeometry,
  MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, Color, Vector3, Matrix4, DoubleSide, AdditiveBlending
} from 'three'
import { lerp } from './rng'
import { woodBox, merge, at, lathe, tube, cushion, type Part } from './roomParts'
import { FLOOR, CEIL, BEAM, type HouseKit } from './room'
import { maker, calendarTexture, inkPineTexture, goBoardTexture, goGame, glowTexture } from './hearth'

/** The go board: where it stands. */
export const GOBAN = { x: 7.0, z: 2.55 }
/** The clock: on the wall between the doors to the entrance and the kitchen, facing into the room. */
export const CLOCK = { x: 12.47, y: BEAM - 0.85, z: -0.1 }

export interface Warmth {
  setSun (v: number): void
  update (time: number): void
}

export function buildWarmth (kit: HouseKit, g: Group, at0: { table: { x: number, z: number, top: number } }): Warmth {
  const M = maker(kit, kit.seed + 900, g)
  const { r, keep, part, add, ghost, batch, shade, wallShade, finishShade, many } = M
  const brass = keep(new MeshStandardMaterial({ color: '#a8823e', roughness: 0.3, metalness: 0.9 }))

  // ------------------------------------------------------------ the clock and the calendar
  const clock = part('hashiradokei')
  const C = CLOCK
  const cw = 0.5; const ch = 1.15; const cd = 0.16
  // The case: a dark wooden box with a glass door over the face above and the pendulum below.
  {
    const cb = batch()
    const back = C.x - cd / 2
    cb.box(cd, ch, 0.04, back, C.y, C.z - cw / 2 + 0.02, { grain: 'y', r: 0.006 })
    cb.box(cd, ch, 0.04, back, C.y, C.z + cw / 2 - 0.02, { grain: 'y', r: 0.006 })
    cb.box(cd + 0.03, 0.06, cw + 0.06, back - 0.015, C.y + ch / 2, C.z, { grain: 'z', r: 0.01 })
    cb.box(cd + 0.03, 0.06, cw + 0.06, back - 0.015, C.y - ch / 2, C.z, { grain: 'z', r: 0.01 })
    // A little pediment.
    cb.box(0.05, 0.08, cw * 0.6, back - 0.06, C.y + ch / 2 + 0.07, C.z, { grain: 'z', r: 0.015 })
    // The frame of the glass door and its bar between face and pendulum.
    for (const y of [C.y + ch / 2 - 0.05, C.y + 0.08, C.y - ch / 2 + 0.05]) { cb.box(0.03, 0.04, cw - 0.06, back - cd / 2 - 0.005, y, C.z, { grain: 'z' }) }
    cb.build(clock, keep(new MeshPhysicalMaterial({ map: kit.woods.dark.map, color: '#8a5a3a', roughness: 0.35, clearcoat: 0.6 })), { cast: true })
    add(clock, new PlaneGeometry(cw - 0.04, ch - 0.04), keep(new MeshStandardMaterial({ color: '#2a1e16', roughness: 0.8 })), C.x - 0.002, C.y, C.z, { ry: -Math.PI / 2 })
    // The face: a white enamel dial with its numbers as marks.
    const dial = new CircleGeometry(0.19, 40)
    const dialMat = keep(new MeshStandardMaterial({ color: '#efe9da', roughness: 0.5 }))
    add(clock, dial, dialMat, C.x - 0.03, C.y + 0.32, C.z, { ry: -Math.PI / 2 })
    const marks: Part[] = []
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2
      marks.push({ geo: new BoxGeometry(0.004, i % 3 ? 0.025 : 0.04, i % 3 ? 0.008 : 0.014), m: at(C.x - 0.034, C.y + 0.32 + Math.cos(a) * 0.155, C.z + Math.sin(a) * 0.155, 0, a) })
    }
    add(clock, merge(marks), kit.dark)
  }
  // The hands, set to the hour of the day as it passes.
  const hands = new Group()
  hands.position.set(C.x - 0.04, C.y + 0.32, C.z)
  clock.add(hands)
  const hour = new Group(); const minute = new Group()
  hands.add(hour, minute)
  add(hour, new BoxGeometry(0.006, 0.1, 0.014), kit.dark, 0, 0.045, 0)
  add(minute, new BoxGeometry(0.006, 0.15, 0.009), kit.dark, -0.004, 0.07, 0)
  // The pendulum behind the glass.
  const pend = new Group()
  pend.position.set(C.x - 0.07, C.y + 0.04, C.z)
  clock.add(pend)
  add(pend, new BoxGeometry(0.006, 0.38, 0.012), brass, 0, -0.19, 0)
  add(pend, new CylinderGeometry(0.06, 0.06, 0.012, 24), brass, 0, -0.4, 0, { rz: Math.PI / 2 })
  // Glass over it all: a faint sheen.
  add(clock, new PlaneGeometry(cw - 0.06, ch - 0.06), keep(new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.05, transmission: 0, transparent: true, opacity: 0.08, depthWrite: false })), C.x - cd - 0.005, C.y, C.z, { ry: -Math.PI / 2, receive: false })
  wallShade(12.495, C.y - 0.05, C.z, cw + 0.25, ch + 0.3, 0.3, -Math.PI / 2)
  // The calendar under it, on a nail: a block of leaves on a card, today's on top.
  const cal = part('himekuri')
  {
    const cy = 1.05; const today = new Date()
    const calTex = keep(calendarTexture(today))
    add(cal, new BoxGeometry(0.004, 0.62, 0.36), keep(new MeshStandardMaterial({ color: '#b8483a', roughness: 0.8 })), 12.495, cy + 0.05, C.z)
    add(cal, new BoxGeometry(0.04, 0.4, 0.3), keep(new MeshStandardMaterial({ color: '#efe8d8', roughness: 0.9 })), 12.475, cy - 0.04, C.z)
    add(cal, new PlaneGeometry(0.3, 0.4), keep(new MeshStandardMaterial({ map: calTex, roughness: 0.9 })), 12.454, cy - 0.04, C.z, { ry: -Math.PI / 2 })
    // A leaf torn off and not quite all of it: a ragged strip at the top.
    add(cal, new BoxGeometry(0.003, 0.025, 0.3), keep(new MeshStandardMaterial({ color: '#f4efe4', roughness: 0.9 })), 12.452, cy + 0.17, C.z)
    wallShade(12.496, cy, C.z, 0.5, 0.8, 0.25, -Math.PI / 2)
  }

  // ------------------------------------------------------------ the ink pine
  // In a plain frame over the painted fusuma on the south wall, facing into the room.
  const pine = part('suibokuga')
  {
    const pw = 2.6; const ph = 0.86; const px = 5.03; const py = BEAM + 0.82
    const fb = batch()
    for (const s of [-1, 1]) {
      fb.box(0.04, 0.06, pw + 0.12, px + 0.02, py + s * (ph / 2 + 0.03), 0, { grain: 'z', r: 0.008 })
      fb.box(0.04, ph + 0.12, 0.06, px + 0.02, py, s * (pw / 2 + 0.03), { grain: 'y', r: 0.008 })
    }
    fb.build(pine, keep(new MeshStandardMaterial({ map: kit.woods.cedar.map, color: '#8a6848', roughness: 0.7 })))
    add(pine, new PlaneGeometry(pw, ph), keep(new MeshStandardMaterial({ map: keep(inkPineTexture(kit.seed + 901)), roughness: 0.95 })), px + 0.012, py, 0, { ry: Math.PI / 2 })
    wallShade(5.006, py - 0.05, 0, pw + 0.3, ph + 0.3, 0.25, Math.PI / 2)
  }

  // ------------------------------------------------------------ the lamp over the table
  const T = at0.table
  const lamp = part('denki')
  const shadeY = BEAM + 0.1
  const lampPaper = keep(new MeshStandardMaterial({ color: '#f4e6c4', map: kit.speckle.map, emissive: new Color('#ffbe70'), emissiveIntensity: 0.2, roughness: 0.85, side: DoubleSide }))
  {
    // A shade of paper on a bamboo frame, wide and shallow, hung on a cord from the ceiling.
    const sh = lathe([[0.1, 0.42], [0.18, 0.4], [0.42, 0.22], [0.56, 0.02], [0.57, 0]], 32)
    add(lamp, sh, lampPaper, T.x, shadeY, T.z, { receive: false })
    const ribs: Part[] = []
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2
      ribs.push({ geo: tube([new Vector3(Math.cos(a) * 0.1, 0.42, Math.sin(a) * 0.1), new Vector3(Math.cos(a) * 0.42, 0.225, Math.sin(a) * 0.42), new Vector3(Math.cos(a) * 0.57, 0.005, Math.sin(a) * 0.57)], () => 0.005, 3) })
    }
    ribs.push({ geo: tube(Array.from({ length: 33 }, (_, i) => new Vector3(Math.cos(i / 32 * Math.PI * 2) * 0.575, 0, Math.sin(i / 32 * Math.PI * 2) * 0.575)), () => 0.008, 4) })
    ribs.push({ geo: new CylinderGeometry(0.004, 0.004, CEIL - shadeY - 0.42, 4), m: at(0, 0.42 + (CEIL - shadeY - 0.42) / 2, 0) })
    add(lamp, merge(ribs), keep(new MeshStandardMaterial({ color: '#4a3a2a', roughness: 0.6 })), T.x, shadeY, T.z)
    add(lamp, new CylinderGeometry(0.05, 0.05, 0.12, 12), kit.dark, T.x, CEIL - 0.06, T.z)
    // The bulb under it, warm.
    add(lamp, new SphereGeometry(0.07, 12, 8), keep(new MeshBasicMaterial({ color: '#fff0d0' })), T.x, shadeY + 0.18, T.z, { receive: false })
    add(lamp, new CylinderGeometry(0.035, 0.04, 0.12, 10), brass, T.x, shadeY + 0.3, T.z)
  }
  // Its light: a pool on the table and a wider one on the mats.
  const glow = keep(glowTexture())
  const poolTable = keep(new MeshBasicMaterial({ map: glow, color: '#ffb468', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))
  const poolFloor = keep(new MeshBasicMaterial({ map: glow, color: '#ff9e50', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))
  ghost(add(lamp, new PlaneGeometry(2.6, 2.6), poolTable, T.x, T.top + 0.004, T.z, { rx: -Math.PI / 2, receive: false })).renderOrder = 2
  ghost(add(lamp, new PlaneGeometry(6, 6), poolFloor, T.x, FLOOR + 0.008, T.z, { rx: -Math.PI / 2, receive: false })).renderOrder = 2

  // ------------------------------------------------------------ the go board
  const go = part('goban')
  const G = GOBAN
  const BW = 1.15; const BT = 0.36; const LEG = 0.22
  {
    const faceTex = keep(goBoardTexture(kit.seed + 902))
    const kaya = keep(new MeshPhysicalMaterial({ map: kit.woods.cedar.map, color: '#f2c880', roughness: 0.45, clearcoat: 0.3 }))
    const block = new Mesh(keep(woodBox(BW, BT, BW * 1.07, { r: 0.015, seg: 2, grain: 'z', off: r() })), kaya)
    block.position.set(G.x, FLOOR + LEG + BT / 2, G.z); block.rotation.y = 0.08
    block.castShadow = true; block.receiveShadow = true
    go.add(block)
    const face = add(go, new PlaneGeometry(BW - 0.01, BW * 1.07 - 0.01), keep(new MeshStandardMaterial({ map: faceTex, roughness: 0.5 })), G.x, FLOOR + LEG + BT + 0.002, G.z, { rx: -Math.PI / 2 })
    face.rotation.set(-Math.PI / 2, 0, 0.08)
    // Four legs carved like gardenia fruit, so it is said, for "no word from the onlooker".
    const legs: Part[] = []
    const leg = lathe([[0, 0], [0.07, 0.0], [0.1, 0.05], [0.11, 0.11], [0.08, 0.18], [0.05, 0.22], [0, 0.22]], 12)
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const lx = sx * BW * 0.32; const lz = sz * BW * 0.34
      legs.push({ geo: leg.clone(), m: at(G.x + lx * Math.cos(0.08) + lz * Math.sin(0.08), FLOOR, G.z - lx * Math.sin(0.08) + lz * Math.cos(0.08)) })
    }
    leg.dispose()
    add(go, merge(legs), kaya, 0, 0, 0, { cast: true })
    shade(G.x, FLOOR + 0.004, G.z, BW + 0.6, BW + 0.7, 0.6)
    // The stones of the game so far.
    const moves = goGame(kit.seed + 903, 58)
    const stone = new SphereGeometry(0.026, 12, 6)
    stone.scale(1, 0.42, 1)
    const m = BW * 0.06; const step = (BW - 2 * m) / 18; const sd = (BW * 1.07 - 2 * m * 1.07) / 18
    const blacks: Array<{ m: Matrix4 }> = []; const whites: Array<{ m: Matrix4 }> = []
    const turn = new Matrix4().makeRotationY(0.08)
    for (const [cx, cy, black] of moves) {
      const p = new Vector3(-BW / 2 + m + cx * step, 0, -BW * 1.07 / 2 + m * 1.07 + cy * sd).applyMatrix4(turn)
      const mm = at(G.x + p.x + (r() - 0.5) * 0.006, FLOOR + LEG + BT + 0.012, G.z + p.z + (r() - 0.5) * 0.006);
      (black ? blacks : whites).push({ m: mm })
    }
    many(stone, keep(new MeshPhysicalMaterial({ color: '#141414', roughness: 0.3, clearcoat: 0.5 })), blacks, go, { cast: true })
    many(stone.clone(), keep(new MeshPhysicalMaterial({ color: '#f2efe8', roughness: 0.25, clearcoat: 0.6 })), whites, go, { cast: true })
    // The two bowls beside the board, lids off and turned up, a few captured stones in each lid.
    const bowl = lathe([[0, 0], [0.08, 0], [0.13, 0.04], [0.15, 0.1], [0.13, 0.17], [0.1, 0.18], [0, 0.18]], 24)
    const lid = lathe([[0, 0.05], [0.1, 0.045], [0.135, 0.02], [0.14, 0], [0.13, 0.002], [0.095, 0.035], [0, 0.04]], 24)
    const mulberry = keep(new MeshPhysicalMaterial({ map: kit.woods.dark.map, color: '#a8683a', roughness: 0.35, clearcoat: 0.6 }))
    const bowls: Part[] = []
    for (const [dx, dz] of [[-0.25, 0.8], [0.3, -0.8]] as const) {
      bowls.push({ geo: bowl.clone(), m: at(G.x + dx, FLOOR, G.z + dz) })
      bowls.push({ geo: lid.clone(), m: at(G.x + dx + 0.3, FLOOR, G.z + dz * 0.95) })
    }
    bowl.dispose(); lid.dispose()
    add(go, merge(bowls), mulberry, 0, 0, 0, { cast: true })
    // A cushion either side, one pressed down: someone has got up from the game.
    const cus = cushion(1.3, 0.16)
    const cloth = keep(new MeshStandardMaterial({ color: '#5a3a48', roughness: 0.9, map: kit.speckle.map }))
    const trim = keep(new MeshStandardMaterial({ color: '#3a2630', roughness: 0.9 }))
    for (const [dz, ry, k] of [[1.3, 0.1, 1], [-1.35, -0.15, 0.7]] as const) {
      const c = add(go, cus.body.clone(), cloth, G.x - 0.05, FLOOR, G.z + dz, { ry, cast: true }); c.scale.y = k
      const t = add(go, cus.trim.clone(), trim, G.x - 0.05, FLOOR, G.z + dz, { ry }); t.scale.y = k
    }
    cus.body.dispose(); cus.trim.dispose()
  }
  finishShade()

  return {
    setSun (v: number) {
      // The lamp is put on as the light goes, and is off in the day.
      const on = 1 - Math.min(1, v * 1.6)
      lampPaper.emissiveIntensity = lerp(0.05, 1.8, on)
      poolTable.opacity = 0.3 * on
      poolFloor.opacity = 0.16 * on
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
