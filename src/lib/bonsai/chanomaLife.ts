// What a family's living room in the countryside held in the 1980s, beyond
// the hearth and the table, from photographs of the time and of rooms kept as
// they were: a colour television in a wood-grain case on a low stand, the
// video deck on the shelf under it, a lace cloth on top and a kokeshi doll;
// a low bookcase of paperbacks, magazines and the photograph album; a rack
// of old newspapers; a legless chair (座椅子) at the table; the tea tray with
// its caddy; a heavy glass ashtray; a small family altar (仏壇) on the tea
// chest, its doors open on the gilt inside. By the season: an electric fan
// and the pig-shaped holder of a mosquito coil in summer, a paraffin stove
// with a kettle on it in winter.
//
// Each thing is one mesh of one material with its colours in the vertex
// colour, so the room gains a draw for each thing and no more.

import { Group, Mesh, BoxGeometry, CylinderGeometry, SphereGeometry, PlaneGeometry, CircleGeometry, TorusGeometry, MeshStandardMaterial, Vector3, type BufferGeometry, type Material, type Object3D } from 'three'
import { makeRng, rand } from './rng'
import { merge, at, lathe, tube, tint, type Part } from './roomParts'
import { eased } from './roomFabric'
import { FLOOR, type HouseKit } from './room'
import type { Shades } from './roomsFrame'
import type { Season } from './species'

type RGB = [number, number, number]

/** Where the larger things stand (the room's solids are made from these). */
export const LIFE = {
  tv: { x: 5.62, z: -3.3, w: 1.4, d: 1.05 },
  books: { x: 5.3, z: -1.55, w: 1.3, d: 0.42 },
  rack: { x: 5.32, z: -0.5 }
}

export interface Life {
  setSeason (s: Season): void
  /** The rack, and where its folded papers stand (they are drawn with the newspaper on the table, shinbun.ts). */
  rack: Mesh
  rackPapers: Array<{ x: number, y: number, z: number, lean: number }>
}

export function buildLife (kit: HouseKit, g: Group, shades: Shades, wood: Material, ware: Material, o: { table: { x: number, z: number, top: number }, chest: { x: number, z: number, h: number } }): Life {
  const { keep } = kit
  const r = makeRng(kit.seed + 1500)
  /** Wood-grain veneer, lacquer: a soft sheen, not the glaze's mirror. */
  const sheen = keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.42, map: kit.speckle.map }))
  const matte = keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.85, map: kit.speckle.map }))
  const hue = (geo: BufferGeometry, c: RGB | ((p: Vector3) => RGB)) => tint(geo, typeof c === 'function' ? c : () => c)
  const thing = (info: string, parts: Part[], mat: Material, x: number, y: number, z: number, ry = 0, parent: Object3D = g) => {
    const m = new Mesh(keep(merge(parts)), mat)
    m.position.set(x, y, z); m.rotation.y = ry
    m.receiveShadow = true
    m.userData.info = info
    parent.add(m)
    return m
  }
  let rack: Mesh | null = null
  const rackPapers: Life['rackPapers'] = []
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: RGB, rr = 0.006): Part => ({ geo: hue(rr > 0 ? eased(w, h, d, { r: rr, lod: 'far' }) : new BoxGeometry(w, h, d), c), m: at(x, y, z) })

  // ------------------------------------------------------------ the television
  // Built facing +z, turned to face the room. A wood-grain case with rounded edges, the tube's face bulging, a panel of dials and a speaker grille to its right.
  {
    const T = LIFE.tv
    const W = 1.3; const H = 1.02; const D = 0.95; const SH = 0.82
    const grain: RGB = [0.3, 0.17, 0.09]
    const p: Part[] = []
    // The stand: a low cabinet of the same veneer, open in front, the video deck on its shelf.
    p.push(box(W + 0.1, 0.05, D, 0, SH - 0.025, 0, grain, 0.012))
    for (const s of [-1, 1]) { p.push(box(0.05, SH - 0.05, D, s * (W / 2 + 0.025), (SH - 0.05) / 2, 0, grain, 0.008)) }
    p.push(box(W + 0.1, 0.04, D, 0, 0.06, 0, grain))
    p.push(box(W, SH - 0.1, 0.02, 0, (SH - 0.05) / 2, -D / 2 + 0.01, [0.2, 0.13, 0.08], 0))
    p.push(box(1.05, 0.22, 0.75, 0, 0.19, 0.02, [0.16, 0.16, 0.17]))
    p.push(box(1.0, 0.05, 0.01, 0.0, 0.2, 0.4, [0.7, 0.7, 0.68], 0))
    p.push(box(0.3, 0.035, 0.012, -0.2, 0.25, 0.4, [0.05, 0.05, 0.05], 0))
    // The set.
    const y0 = SH + H / 2
    p.push({ geo: hue(eased(W, H, D, { r: 0.05 }), grain), m: at(0, y0, 0) })
    p.push(box(W - 0.12, H - 0.12, 0.02, 0, y0, D / 2 + 0.005, [0.24, 0.22, 0.2], 0))
    // The tube: a bulging face with rounded corners, dark green-grey glass.
    const scr = new PlaneGeometry(0.82, 0.66, 12, 10)
    const sp = scr.getAttribute('position')
    for (let i = 0; i < sp.count; i++) {
      const u = sp.getX(i) / 0.41; const v = sp.getY(i) / 0.33
      const k = Math.max(Math.abs(u), Math.abs(v)) > 0.9 ? 0.96 : 1
      sp.setXYZ(i, sp.getX(i) * k, sp.getY(i) * k, 0.035 * (1 - u * u * 0.9) * (1 - v * v * 0.9))
    }
    scr.computeVertexNormals()
    p.push({ geo: hue(scr, [0.07, 0.09, 0.085]), m: at(-0.17, y0 + 0.02, D / 2 + 0.016) })
    // The panel: channel dial, volume, the push switch; the grille below.
    p.push(box(0.26, H - 0.2, 0.012, 0.47, y0, D / 2 + 0.017, [0.66, 0.62, 0.55], 0))
    for (const [dy, rr] of [[0.28, 0.07], [0.1, 0.05]] as const) {
      const dial = new CylinderGeometry(rr, rr * 1.05, 0.05, 20); dial.rotateX(Math.PI / 2)
      p.push({ geo: hue(dial, [0.78, 0.77, 0.74]), m: at(0.47, y0 + dy, D / 2 + 0.045) })
    }
    p.push(box(0.08, 0.04, 0.03, 0.47, y0 - 0.05, D / 2 + 0.03, [0.15, 0.15, 0.15], 0))
    for (let i = 0; i < 7; i++) { p.push(box(0.2, 0.012, 0.006, 0.47, y0 - 0.15 - i * 0.03, D / 2 + 0.025, [0.12, 0.1, 0.09], 0)) }
    // The lace cloth on top, hanging over the front, and a kokeshi doll standing on it.
    const lace = new CircleGeometry(0.42, 24); lace.rotateX(-Math.PI / 2)
    const lp = lace.getAttribute('position')
    for (let i = 0; i < lp.count; i++) { const d = Math.hypot(lp.getX(i), lp.getZ(i)); if (d > 0.3) { lp.setY(i, -(d - 0.3) * 0.15) } }
    p.push({ geo: hue(lace, (q) => { const a = Math.atan2(q.z, q.x); const w = 0.9 + 0.08 * Math.sin(a * 24); return [w, w, w * 0.97] }), m: at(0.1, SH + H + 0.004, 0.15) })
    const body = lathe([[0, 0], [0.05, 0], [0.055, 0.02], [0.045, 0.12], [0.05, 0.2], [0.03, 0.22], [0, 0.22]], 16)
    p.push({ geo: hue(body, (q) => q.y > 0.05 && q.y < 0.18 && Math.sin(q.y * 90) > 0.3 ? [0.75, 0.12, 0.1] : [0.86, 0.72, 0.5]), m: at(0.32, SH + H + 0.005, 0.18) })
    const head = new SphereGeometry(0.06, 14, 10); head.scale(1, 0.9, 0.95)
    p.push({ geo: hue(head, (q) => q.y > 0.015 ? [0.08, 0.07, 0.07] : [0.94, 0.88, 0.8]), m: at(0.32, SH + H + 0.27, 0.18) })
    thing('terebi', p, sheen, T.x, FLOOR, T.z, Math.PI / 2)
    shades.flat(T.x, FLOOR + 0.004, T.z, D + 0.5, W + 0.5, 0.6, 'rect', Math.PI / 2)
  }

  // ------------------------------------------------------------ the bookcase, the rack
  {
    const B = LIFE.books
    const H = 1.05
    const shelf = [0.05, 0.53]
    const pw: Part[] = []
    for (const s of [-1, 1]) { pw.push({ geo: eased(B.d, H, 0.04, { r: 0.008, grain: 0 }), m: at(0, H / 2, s * (B.w / 2 - 0.02)) }) }
    pw.push({ geo: eased(B.d + 0.02, 0.04, B.w + 0.02, { r: 0.01, grain: 2 }), m: at(0, H - 0.02, 0) })
    for (const y of shelf) { pw.push({ geo: eased(B.d, 0.03, B.w - 0.08, { r: 0.005, grain: 2 }), m: at(0, y + 0.015, 0) }) }
    pw.push({ geo: eased(0.02, H - 0.04, B.w - 0.06, { r: 0.004, grain: 1 }), m: at(-B.d / 2 + 0.01, H / 2, 0) })
    // The case is plain stained wood: the furniture's own colour, darker.
    for (const q of pw) { hue(q.geo, [0.62, 0.5, 0.42]) }
    thing('honbako', pw, wood, B.x, FLOOR, B.z, 0)
    // Books on edge along each shelf, leaning at the end; magazines lying flat; the album, thick and dark red.
    const pb: Part[] = []
    const spines: RGB[] = [[0.72, 0.68, 0.6], [0.3, 0.35, 0.5], [0.55, 0.2, 0.16], [0.82, 0.78, 0.66], [0.25, 0.4, 0.3], [0.6, 0.5, 0.3], [0.2, 0.2, 0.22]]
    shelf.forEach((y0, k) => {
      let z = -B.w / 2 + 0.08
      const end = k === 0 ? 0.15 : B.w / 2 - 0.12
      while (z < end) {
        const t = rand(r, 0.025, 0.06); const h = rand(r, 0.28, 0.4) * (k === 0 ? 1.1 : 1); const dd = rand(r, 0.2, 0.28)
        pb.push({ geo: hue(new BoxGeometry(dd, h, t), spines[Math.floor(r() * spines.length)] as RGB), m: at(-B.d / 2 + 0.04 + dd / 2, y0 + 0.03 + h / 2, z + t / 2) })
        z += t + 0.002
      }
      if (k === 1) { pb.push({ geo: hue(new BoxGeometry(0.24, 0.34, 0.05), [0.6, 0.55, 0.45]), m: at(-B.d / 2 + 0.16, y0 + 0.2, end + 0.06, 0, 0.35) }) }
    })
    // On the lower shelf's end: the album and a pile of magazines.
    pb.push({ geo: hue(eased(0.3, 0.09, 0.34, { r: 0.012, lod: 'far' }), [0.42, 0.08, 0.08]), m: at(0, shelf[0] as number + 0.075, B.w / 2 - 0.28) })
    for (let i = 0; i < 4; i++) { pb.push({ geo: hue(new BoxGeometry(0.3, 0.012, 0.22), [0.5 + r() * 0.4, 0.4 + r() * 0.4, 0.3 + r() * 0.5]), m: at(0, shelf[0] as number + 0.126 + i * 0.013, B.w / 2 - 0.28, rand(r, -0.1, 0.1)) }) }
    thing('honbako', pb, matte, B.x, FLOOR, B.z, 0)
    shades.flat(B.x, FLOOR + 0.004, B.z, B.d + 0.4, B.w + 0.4, 0.55)
    // The newspaper rack: a little cane-sided box of the week's papers.
    const R = LIFE.rack
    const pr: Part[] = []
    const cane: RGB = [0.7, 0.56, 0.34]
    for (const s of [-1, 1]) {
      pr.push(box(0.36, 0.03, 0.03, 0, 0.42, s * 0.2, cane))
      for (let i = 0; i < 5; i++) { pr.push({ geo: hue(tube([new Vector3(-0.16 + i * 0.08, 0.02, s * 0.2), new Vector3(-0.16 + i * 0.08, 0.42, s * 0.2)], () => 0.008, 4), cane) }) }
    }
    pr.push(box(0.36, 0.02, 0.4, 0, 0.02, 0, cane))
    // The week's papers, each folded small and stood on edge, leaning a little.
    for (let i = 0; i < 6; i++) { rackPapers.push({ x: R.x - 0.07 + i * 0.026, y: FLOOR + 0.285, z: R.z, lean: rand(r, -0.12, 0.12) * 0.5 }) }
    rack = thing('shinbunkake', pr, matte, R.x, FLOOR, R.z, 0)
    shades.flat(R.x, FLOOR + 0.004, R.z, 0.7, 0.7, 0.5)
  }

  // ------------------------------------------------------------ the legless chair, the tray, the ashtray
  const T = o.table
  {
    // Black lacquer over bent ply: the seat frame round the cushion's place, the back rising and curving.
    const pz: Part[] = []
    const black: RGB = [0.06, 0.05, 0.05]
    pz.push(box(1.15, 0.04, 1.2, 0, 0.02, 0, black, 0.015))
    // The back: a bent board leaning back from the seat's rear edge, padded where the shoulders go.
    pz.push({ geo: hue(eased(1.05, 1.0, 0.05, { r: 0.02 }), black), m: at(0, 0.5, -0.66, 0, -0.32) })
    pz.push({ geo: hue(eased(0.92, 0.62, 0.08, { r: 0.035 }), [0.42, 0.3, 0.2]), m: at(0, 0.58, -0.58, 0, -0.32) })
    thing('zaisu', pz, sheen, T.x + 1.78 + 0.08, FLOOR, T.z + 0.3, -Math.PI / 2 + 0.05)
  }
  {
    // The tray, round and red-lacquered, the tin caddy, two cups upside down waiting.
    const pt: Part[] = []
    pt.push({ geo: hue(lathe([[0, 0], [0.3, 0], [0.31, 0.03], [0.3, 0.032], [0.29, 0.012], [0, 0.012]], 32), [0.55, 0.1, 0.07]) })
    pt.push({ geo: hue(new CylinderGeometry(0.06, 0.06, 0.16, 18), (q) => q.y > 0.05 ? [0.7, 0.7, 0.68] : [0.2, 0.42, 0.3]), m: at(0.16, 0.092, -0.1) })
    for (const [x, z] of [[-0.12, -0.12], [-0.02, -0.2]] as const) {
      pt.push({ geo: hue(lathe([[0, 0.07], [0.04, 0.07], [0.045, 0.0], [0.03, 0.0], [0, 0.002]], 16), [0.86, 0.84, 0.78]), m: at(x, 0.012, z) })
    }
    thing('chabon', pt, ware, T.x - 0.25, T.top, T.z + 0.8)
    // The ashtray: heavy cut glass, a cigarette left in its notch.
    const pa: Part[] = []
    const glass = lathe([[0, 0], [0.09, 0], [0.1, 0.01], [0.1, 0.04], [0.085, 0.042], [0.075, 0.015], [0, 0.015]], 8)
    pa.push({ geo: hue(glass, [0.72, 0.76, 0.74]) })
    pa.push({ geo: hue(new CylinderGeometry(0.0045, 0.0045, 0.07, 6), (q) => q.y > 0.025 ? [0.75, 0.55, 0.3] : [0.95, 0.95, 0.93]), m: at(0.06, 0.042, 0, 0, 0, Math.PI / 2 - 0.08) })
    pa.push({ geo: hue(new CylinderGeometry(0.03, 0.03, 0.004, 10), [0.4, 0.4, 0.38]), m: at(0, 0.018, 0) })
    thing('haizara', pa, ware, T.x + 0.45, T.top, T.z - 0.35)
  }

  // ------------------------------------------------------------ the family altar
  {
    // A small cabinet of black lacquer on the tea chest, its doors open: gilt inside, the tablets, a candle stand, the incense bowl, a bell.
    const C = o.chest
    const black: RGB = [0.05, 0.04, 0.04]; const gold: RGB = [0.85, 0.66, 0.3]
    const W = 0.8; const H = 1.05; const D = 0.55
    const pa: Part[] = []
    pa.push(box(D, 0.06, W + 0.08, 0, 0.03, 0, black, 0.01))
    pa.push(box(D, 0.05, W + 0.06, 0, H - 0.025, 0, black, 0.01))
    for (const s of [-1, 1]) { pa.push(box(D, H - 0.1, 0.04, 0, H / 2, s * (W / 2 - 0.02), black)) }
    pa.push(box(0.03, H - 0.1, W - 0.08, D / 2 - 0.02, H / 2, 0, gold, 0))
    pa.push(box(D - 0.1, 0.03, W - 0.08, -0.03, 0.4, 0, gold, 0))
    // The doors standing open toward the room.
    for (const s of [-1, 1]) { pa.push({ geo: hue(new BoxGeometry(0.25, H - 0.12, 0.02), black), m: at(-D / 2 - 0.11, H / 2, s * (W / 2 + 0.06), s * 0.7) }) }
    // Tablets, candle sticks, the bowl, the bell on its cushion.
    for (const z of [-0.12, 0.1]) { pa.push(box(0.04, 0.28, 0.09, 0.05, 0.56, z, black, 0)) }
    for (const z of [-0.28, 0.28]) { pa.push({ geo: hue(lathe([[0, 0], [0.03, 0], [0.012, 0.03], [0.01, 0.16], [0.025, 0.17], [0, 0.18]], 10), gold), m: at(-0.12, 0.06, z) }) }
    pa.push({ geo: hue(lathe([[0, 0], [0.05, 0], [0.07, 0.05], [0.065, 0.06], [0, 0.055]], 14), gold), m: at(-0.14, 0.06, 0) })
    pa.push({ geo: hue(lathe([[0, 0], [0.06, 0.005], [0.065, 0.06], [0.055, 0.065], [0, 0.03]], 14), [0.7, 0.52, 0.28]), m: at(-0.2, 0.06, 0.19) })
    thing('butsudan', pa, sheen, C.x - 0.05, FLOOR + C.h, C.z + 0.35)
  }

  // ------------------------------------------------------------ by the season
  const summer = new Group(); const winter = new Group()
  summer.visible = winter.visible = false
  g.add(summer, winter)
  {
    // The electric fan: a pale blue cage on a stem from a round base, turned toward the table.
    const pf: Part[] = []
    const blue: RGB = [0.62, 0.78, 0.86]; const white: RGB = [0.92, 0.92, 0.9]
    pf.push({ geo: hue(lathe([[0, 0], [0.2, 0], [0.21, 0.04], [0.15, 0.08], [0, 0.08]], 24), white) })
    pf.push({ geo: hue(new CylinderGeometry(0.025, 0.03, 0.9, 10), white), m: at(0, 0.5, 0) })
    pf.push({ geo: hue(eased(0.16, 0.16, 0.22, { r: 0.06 }), white), m: at(0, 1.0, -0.05) })
    for (let i = 0; i < 3; i++) {
      const blade = new CircleGeometry(0.15, 10, 0, 1.1); blade.translate(0.0, 0, 0)
      pf.push({ geo: hue(blade, blue), m: at(0, 1.0, 0.12, 0, 0, i * Math.PI * 2 / 3).multiply(at(0, 0, 0, 0, 0.15)) })
    }
    for (let i = 0; i < 3; i++) { pf.push({ geo: hue(new TorusGeometry(0.12 + i * 0.08, 0.004, 4, 32), white), m: at(0, 1.0, 0.14 + (i === 2 ? -0.02 : 0)) }) }
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; pf.push({ geo: hue(tube([new Vector3(0, 1.0, 0.18), new Vector3(Math.cos(a) * 0.28, 1.0 + Math.sin(a) * 0.28, 0.12), new Vector3(Math.cos(a) * 0.29, 1.0 + Math.sin(a) * 0.29, 0.02)], () => 0.003, 3), white) }) }
    thing('senpuki', pf, ware, T.x + 1.2, FLOOR, T.z - 1.35, 0.4 + Math.PI, summer)
    // The pig that holds the mosquito coil, by the shoji, its smoke going out of its mouth.
    const pp: Part[] = []
    const pig = new SphereGeometry(0.13, 16, 12); pig.scale(1.3, 1, 1)
    pp.push({ geo: hue(pig, [0.7, 0.66, 0.6]) })
    pp.push({ geo: hue(new CylinderGeometry(0.075, 0.075, 0.02, 16), [0.06, 0.06, 0.06]), m: at(0.165, 0, 0, 0, 0, Math.PI / 2) })
    for (const [x, z] of [[-0.08, -0.07], [-0.08, 0.07], [0.08, -0.07], [0.08, 0.07]] as const) { pp.push({ geo: hue(new CylinderGeometry(0.025, 0.03, 0.06, 8), [0.66, 0.62, 0.56]), m: at(x, -0.12, z) }) }
    thing('katoributa', pp, ware, 8.6, FLOOR + 0.15, 4.55, 0.3, summer)
  }
  {
    // A paraffin stove: a round cage of white enamel and chrome, its window, a kettle on its top.
    const ps: Part[] = []
    const white: RGB = [0.86, 0.85, 0.8]; const chrome: RGB = [0.78, 0.78, 0.78]
    ps.push({ geo: hue(lathe([[0, 0], [0.26, 0], [0.27, 0.03], [0.27, 0.15], [0.23, 0.17], [0.23, 0.9], [0.26, 0.92], [0.26, 0.95], [0, 0.96]], 28), (q) => q.y > 0.18 && q.y < 0.88 ? chrome : white) })
    ps.push({ geo: hue(new CylinderGeometry(0.235, 0.235, 0.5, 24, 1, true), [0.95, 0.55, 0.22]), m: at(0, 0.55, 0) })
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; ps.push({ geo: hue(new BoxGeometry(0.012, 0.7, 0.012), chrome), m: at(Math.cos(a) * 0.245, 0.53, Math.sin(a) * 0.245) }) }
    ps.push({ geo: hue(lathe([[0, 0], [0.13, 0], [0.16, 0.06], [0.15, 0.13], [0.08, 0.17], [0.03, 0.2], [0, 0.2]], 24), [0.75, 0.74, 0.7]), m: at(0, 0.96, 0) })
    ps.push({ geo: hue(tube([new Vector3(0.12, 1.02, 0), new Vector3(0.22, 1.08, 0), new Vector3(0.27, 1.12, 0)], t => 0.02 - 0.008 * t, 8), [0.75, 0.74, 0.7]) })
    thing('sutobu', ps, ware, 10.9, FLOOR, 0.9, 0.6, winter)
  }

  return {
    rack: rack as Mesh,
    rackPapers,
    setSeason (s: Season) {
      summer.visible = s === 'summer'
      winter.visible = s === 'winter'
    }
  }
}
