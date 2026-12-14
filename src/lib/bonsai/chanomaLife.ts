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

import { Group, Mesh, BoxGeometry, CylinderGeometry, SphereGeometry, PlaneGeometry, CircleGeometry, TorusGeometry, MeshStandardMaterial, MeshPhysicalMaterial, Vector3, type BufferGeometry, type Material, type Object3D } from 'three'
import { makeRng, rand, noise3 } from './rng'
import { merge, at, lathe, tube, tint, uvMap, type Part } from './roomParts'
import { canvas, tex } from './textures'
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

/**
 * The television's case: the printed wood-grain of its cabinet (the top three
 * quarters), and below, the printed faces of its two dials and a plain corner
 * the other parts take their colour over.
 */
function tvTexture (seed: number) {
  const N = 512
  const { c, ctx } = canvas(N, N)
  const r = makeRng(seed)
  // The print: a warm walnut, its figure in long dark lines that drift and wave, a few cathedral arches.
  ctx.fillStyle = '#6e4a2c'; ctx.fillRect(0, 0, N, N * 0.75)
  for (let i = 0; i < 260; i++) {
    const y = r() * N * 0.75; const a = 2 + r() * 6; const ph = r() * 6
    ctx.strokeStyle = `rgba(${r() < 0.7 ? '40,22,10' : '150,105,62'},${0.12 + r() * 0.25})`
    ctx.lineWidth = 0.6 + r() * 2.2
    ctx.beginPath()
    for (let x = 0; x <= N; x += 8) { const yy = y + Math.sin(x / N * Math.PI * a + ph) * (2 + r() * 0.5) + noise3(x * 0.01, y * 0.02, 0, seed % 50) * 6; if (x === 0) { ctx.moveTo(x, yy) } else { ctx.lineTo(x, yy) } }
    ctx.stroke()
  }
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, N * 0.75, N, N * 0.25)
  // The dials' faces: brushed silver, numbers round the edge, the pointer.
  const dial = (cx: number, nums: string[]) => {
    const cy = N * 0.875; const R = N * 0.115
    const g = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.3, 2, cx, cy, R)
    g.addColorStop(0, '#e8e8e4'); g.addColorStop(1, '#9c9c98')
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#1a1a1a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `bold ${Math.round(R * 0.2)}px sans-serif`
    nums.forEach((t, i) => { const a = -Math.PI / 2 + i / nums.length * Math.PI * 2; ctx.fillText(t, cx + Math.cos(a) * R * 0.75, cy + Math.sin(a) * R * 0.75) })
    ctx.fillStyle = '#2a2a2a'; ctx.beginPath(); ctx.arc(cx, cy, R * 0.32, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#c03020'; ctx.fillRect(cx - 2, cy - R * 0.6, 4, R * 0.3)
  }
  dial(N * 0.125, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'])
  dial(N * 0.375, ['U', '13', '20', '30', '40', '50', '62', '', ''])
  return tex(c, { repeat: false })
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
  // A colour set of the mid-eighties, an 18-inch tube, from photographs of living rooms of the time: a cabinet of printed
  // wood-grain on chipboard, its edges rounded; the face a dark plastic bezel round a convex grey-green tube with rounded
  // corners; to its right a silver panel with the VHF dial (1 to 12) and the UHF dial, the small knobs, the push switch, and
  // a grille of slots for the speaker; the flat brown feeder from the roof aerial looping from its back to the terminal on the
  // wall. On its own low stand, the video deck on the shelf beneath; a lace cloth and a kokeshi on top. Off, its glass shows the
  // room and the window, and the reflection moves as the eye does (the room's photograph, no render of its own).
  // Built facing +z, turned to face the room. The cabinet, stand, deck and things on top are one mesh; the glass another.
  {
    const T = LIFE.tv
    const W = 1.3; const H = 1.02; const D = 0.95; const SH = 0.82
    const plain = (geo: BufferGeometry) => uvMap(geo, () => [0.88, 0.08])
    const grained = (geo: BufferGeometry) => uvMap(geo, (q, n) => {
      const ax = Math.abs(n.x); const ay = Math.abs(n.y); const az = Math.abs(n.z)
      const u = ay > ax && ay > az ? 0.5 + q.x * 0.55 + q.z * 0.05 : az > ax ? 0.5 + q.x * 0.55 : 0.5 + q.z * 0.55
      const v = ay > ax && ay > az ? 0.3 + 0.6 * (0.5 + q.z * 0.5) : 0.27 + 0.7 * Math.min(1, Math.max(0, q.y / 2.0))
      return [u, v]
    })
    // Each part is coloured by its vertex colour over the case texture: the grain (white keeps the print), or the plain corner.
    const p: Part[] = []
    const wood = (w2: number, h2: number, d2: number, x: number, y: number, z: number, rr = 0.008, k: RGB = [1, 1, 1]): Part => ({ geo: hue(grained(rr > 0 ? eased(w2, h2, d2, { r: rr, lod: 'far' }) : new BoxGeometry(w2, h2, d2)), k), m: at(x, y, z) })
    const flat = (w2: number, h2: number, d2: number, x: number, y: number, z: number, c: RGB, rr = 0): Part => ({ geo: hue(plain(rr > 0 ? eased(w2, h2, d2, { r: rr, lod: 'far' }) : new BoxGeometry(w2, h2, d2)), c), m: at(x, y, z) })
    // The stand: a low cabinet of the same print, open in front.
    p.push(wood(W + 0.1, 0.05, D, 0, SH - 0.025, 0, 0.012))
    for (const s2 of [-1, 1]) { p.push(wood(0.05, SH - 0.05, D, s2 * (W / 2 + 0.025), (SH - 0.05) / 2, 0)) }
    p.push(wood(W + 0.1, 0.04, D, 0, 0.06, 0, 0))
    p.push(flat(W, SH - 0.1, 0.02, 0, (SH - 0.05) / 2, -D / 2 + 0.01, [0.16, 0.1, 0.06]))
    // The video deck: a silver-grey case, the cassette door, a row of piano keys, the dark window of its clock.
    const vy = 0.19
    p.push(flat(1.05, 0.22, 0.75, 0, vy, 0.02, [0.5, 0.5, 0.5], 0.006))
    p.push(flat(1.02, 0.18, 0.01, 0, vy + 0.005, 0.4, [0.62, 0.62, 0.6]))
    p.push(flat(0.46, 0.08, 0.008, -0.2, vy + 0.03, 0.408, [0.1, 0.1, 0.1]))
    for (let i = 0; i < 7; i++) { p.push(flat(0.05, 0.03, 0.04, 0.12 + i * 0.054, vy - 0.045, 0.41, i === 0 ? [0.55, 0.12, 0.1] : [0.78, 0.78, 0.76], 0)) }
    p.push(flat(0.16, 0.045, 0.006, 0.3, vy + 0.04, 0.408, [0.04, 0.07, 0.05]))
    // The set: the cabinet, and its face of dark plastic.
    const y0 = SH + H / 2
    p.push(wood(W, H, D, 0, y0, 0, 0.05))
    p.push(flat(W - 0.08, H - 0.08, 0.03, 0, y0, D / 2 + 0.006, [0.12, 0.11, 0.1], 0.02))
    // The tube's bezel: a frame of the dark plastic stepping in to the glass.
    const sx = -0.15; const sw = 0.84; const sh2 = 0.64
    for (const s2 of [-1, 1]) {
      p.push(flat(sw + 0.1, 0.05, 0.04, sx, y0 + s2 * (sh2 / 2 + 0.03), D / 2 + 0.03, [0.07, 0.07, 0.07], 0.012))
      p.push(flat(0.05, sh2 + 0.1, 0.04, sx + s2 * (sw / 2 + 0.03), y0, D / 2 + 0.03, [0.07, 0.07, 0.07], 0.012))
    }
    // The panel: brushed silver; the two dials, their knurled knobs and printed faces; the small knobs; the push switch; the grille.
    const px = 0.465
    p.push(flat(0.26, H - 0.16, 0.012, px, y0, D / 2 + 0.024, [0.7, 0.7, 0.68]))
    const dialFace = (rr: number, x: number, y: number, region: number) => {
      const f2 = new CircleGeometry(rr, 28)
      uvMap(f2, (_q, _n, u, v) => [region * 0.25 + 0.01 + u * 0.23, 0.01 + v * 0.23])
      return { geo: hue(f2, [1, 1, 1]), m: at(x, y, D / 2 + 0.072) }
    }
    for (const [dy, rr, region] of [[0.3, 0.075, 0], [0.11, 0.055, 1]] as const) {
      const knob = new CylinderGeometry(rr, rr * 1.04, 0.04, 48); knob.rotateX(Math.PI / 2)
      const kp = knob.getAttribute('position')
      for (let i = 0; i < kp.count; i++) { const a2 = Math.atan2(kp.getY(i), kp.getX(i)); const k2 = 1 + 0.03 * Math.cos(a2 * 12); if (Math.hypot(kp.getX(i), kp.getY(i)) > rr * 0.9) { kp.setX(i, kp.getX(i) * k2); kp.setY(i, kp.getY(i) * k2) } }
      knob.computeVertexNormals()
      p.push({ geo: hue(plain(knob), [0.2, 0.2, 0.2]), m: at(px, y0 + dy, D / 2 + 0.05) })
      p.push(dialFace(rr * 0.82, px, y0 + dy, region))
    }
    for (const dx of [-0.07, 0.0, 0.07]) {
      const k3 = new CylinderGeometry(0.018, 0.02, 0.03, 12); k3.rotateX(Math.PI / 2)
      p.push({ geo: hue(plain(k3), [0.15, 0.15, 0.15]), m: at(px + dx, y0 - 0.02, D / 2 + 0.045) })
    }
    p.push(flat(0.09, 0.04, 0.03, px, y0 - 0.09, D / 2 + 0.035, [0.82, 0.82, 0.8], 0.006))
    for (let i = 0; i < 9; i++) { p.push(flat(0.2, 0.009, 0.006, px, y0 - 0.16 - i * 0.024, D / 2 + 0.031, [0.05, 0.05, 0.05])) }
    // The maker's badge, under the tube, unreadable at this distance.
    p.push(flat(0.16, 0.025, 0.006, sx, y0 - sh2 / 2 - 0.035, D / 2 + 0.05, [0.85, 0.83, 0.78]))
    // The feeder: flat brown twin-lead, from the terminal on the back down behind the stand and along the floor to the wall.
    {
      const lead = tube([new Vector3(0.3, y0 + 0.3, -D / 2 - 0.01), new Vector3(0.35, y0 + 0.1, -D / 2 - 0.08), new Vector3(0.45, SH - 0.2, -D / 2 - 0.12), new Vector3(0.62, 0.012, -D / 2 - 0.15), new Vector3(0.85, 0.012, -D / 2 - 0.2), new Vector3(0.95, 0.15, -D / 2 - 0.26)], () => 0.009, 4)
      p.push({ geo: hue(plain(lead), [0.32, 0.22, 0.14]) })
      // The wall terminal it ends at: a small cream plate on the skirting.
      p.push(flat(0.1, 0.12, 0.03, 0.95, 0.2, -D / 2 - 0.27, [0.86, 0.84, 0.76], 0.008))
    }
    // The lace cloth on top, hanging over the front, and a kokeshi doll standing on it.
    const lace = new CircleGeometry(0.42, 24); lace.rotateX(-Math.PI / 2)
    const lp2 = lace.getAttribute('position')
    for (let i = 0; i < lp2.count; i++) { const d = Math.hypot(lp2.getX(i), lp2.getZ(i)); if (d > 0.3) { lp2.setY(i, -(d - 0.3) * 0.15) } }
    p.push({ geo: hue(plain(lace), (q) => { const a2 = Math.atan2(q.z, q.x); const w2 = 0.9 + 0.08 * Math.sin(a2 * 24); return [w2, w2, w2 * 0.97] }), m: at(0.1, SH + H + 0.004, 0.15) })
    const body = lathe([[0, 0], [0.05, 0], [0.055, 0.02], [0.045, 0.12], [0.05, 0.2], [0.03, 0.22], [0, 0.22]], 16)
    p.push({ geo: hue(plain(body), (q) => q.y > 0.05 && q.y < 0.18 && Math.sin(q.y * 90) > 0.3 ? [0.75, 0.12, 0.1] : [0.86, 0.72, 0.5]), m: at(0.32, SH + H + 0.005, 0.18) })
    const head = new SphereGeometry(0.06, 14, 10); head.scale(1, 0.9, 0.95)
    p.push({ geo: hue(plain(head), (q) => q.y > 0.015 ? [0.08, 0.07, 0.07] : [0.94, 0.88, 0.8]), m: at(0.32, SH + H + 0.27, 0.18) })
    const caseMat = keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.4, map: keep(tvTexture(kit.seed + 1510)) }))
    thing('terebi', p, caseMat, T.x, FLOOR, T.z, Math.PI / 2)
    // The tube: a bulging face with rounded corners, dark grey-green glass, glossy.
    const scr = new PlaneGeometry(sw, sh2, 16, 12)
    const sp = scr.getAttribute('position')
    for (let i = 0; i < sp.count; i++) {
      const u = sp.getX(i) / (sw / 2); const v = sp.getY(i) / (sh2 / 2)
      // Corners rounded: the tube's face is a rounded rectangle; what lies past a corner's arc is drawn onto it.
      const cr = 0.11; const hx = sw / 2 - cr; const hy = sh2 / 2 - cr
      let x = sp.getX(i); let y = sp.getY(i)
      const dx = Math.abs(x) - hx; const dy = Math.abs(y) - hy
      if (dx > 0 && dy > 0) { const k = Math.min(1, cr / Math.hypot(dx, dy)); x = Math.sign(x) * (hx + dx * k); y = Math.sign(y) * (hy + dy * k) }
      sp.setXYZ(i, x, y, 0.05 * (1 - u * u * 0.85) * (1 - v * v * 0.85))
    }
    scr.computeVertexNormals()
    const glass = keep(new MeshPhysicalMaterial({ color: '#232926', roughness: 0.07, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.04, envMapIntensity: 1.5 }))
    const tg = new Group(); tg.position.set(T.x, FLOOR, T.z); tg.rotation.y = Math.PI / 2; g.add(tg)
    const tube2 = new Mesh(keep(scr), glass)
    tube2.position.set(sx, y0, D / 2 + 0.035)
    tube2.userData.info = 'terebi'
    tg.add(tube2)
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
