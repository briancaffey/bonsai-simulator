// The altar room (仏間): four and a half mats, and on its north side a band
// of boards flush with them, made into a recess under a lintel, where the
// family altar stands facing south with cupboards beside it. Shoji onto the
// engawa, the transom's fusuma from the tsugi-no-ma, the store's fusuma.
//
// The tradition kept to is Soto Zen (曹洞宗), the temple of most farming
// villages in the north-east, and the altar is the black and gold kind the
// north-east makes (金仏壇, as Yamagata and Akita make them): a cabinet on a
// base of drawers, mirror-black lacquer outside (呂色), gilt brass fittings
// (錺金具) at every corner and hinge, folding doors whose insides are gold,
// a second pair of gilt lattice doors, and inside everything gold leaf laid
// in squares of three and a half sun: a stepped dais (須弥壇) with a little
// temple canopy (宮殿) over the seated Shakyamuni, the two founders' names
// hung either side, the tablets of the dead on the second step, the day's
// rice and tea and a stand of mandarins on the third, and on the lowest the
// five vessels (五具足): the incense bowl in the middle, a candle each side,
// chrysanthemums outside them. A pair of electric lanterns (吊灯籠) hangs
// from the gilt ceiling. Before it, the sutra desk with the bell (りん) on
// its cushion and its striker, the wooden fish (木魚) on the floor beside,
// a cushion on the mats; on the rail of the east wall, the photographs of
// the dead, glass catching the light. At night the candles and the inner
// lamps light it, and nothing else.
//
// The names on the tablets are invented. No one is drawn: the photographs
// are tone under glass, the founders are their names.

import {
  AdditiveBlending, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Matrix4,
  Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry,
  Sprite, SpriteMaterial, TorusGeometry, Vector2, Vector3,
  type Material, type Object3D
} from 'three'
import type { Floor, Solid, Wall } from './plan'
import type { DoorPlan } from './doors'
import type { HouseKit } from './room'
import { PLACES, LEVEL, type Rect } from './layout'
import { buildPlace, floorsOf, wallsOf, plansOwnedBy, CEIL_OF, type Built } from './wing'
import { merge, at, lathe, tube, tint } from './roomParts'
import { eased } from './roomFabric'
import { RoomFrame, Shades, houseStuff } from './roomsFrame'
import { furnitureWood } from './chanoma'
import { clothSurface } from './roomTextures'
import { glowTexture } from './hearth'
import { canvas, tex, hasJapaneseFont } from './textures'
import { surface } from './surfaces'
import { kitchenLamp } from './light'
import { makeRng, rand, lerp, type Rng } from './rng'
import { finish, type Steps } from './steps'

export const BUTSUMA: Rect = (PLACES.find(p => p.id === 'butsuma') as { boxes: Rect[] }).boxes[0] as Rect
const CEIL = 5.2
CEIL_OF.set('butsuma', () => CEIL)

type RGB = [number, number, number]
const Y = LEVEL.tatami

/** The altar: its footprint on the band of boards, back to the north wall, and its top. */
const BD = { x0: 13.12, x1: 14.92, z0: -24.82, z1: -21.92, top: 3.55 }
const ZC = (BD.z0 + BD.z1) / 2
/** The recess: the lintel's front line, its underside, the partitions either side of the altar's bay, and the cupboard bay. */
const REC = { x: 12.56, lintel: 4.0, east: -25.0, west: -21.8, back: 14.99, corner: -27.37 }
/** The sutra desk, the cushion before it, the wooden fish beside it. */
const DESK = { x: 12.02, z: ZC, w: 1.5, d: 0.8, h: 0.72 }
const SEAT = { x: 10.85, z: ZC + 0.08 }
const FISH = { x: 11.95, z: -24.78 }

export const BUTSUMA_FLOORS: Floor[] = floorsOf('butsuma')
export const BUTSUMA_WALLS: Wall[] = wallsOf('butsuma')
export const BUTSUMA_DOORS: DoorPlan[] = plansOwnedBy('butsuma.ts')
/** The band of boards with the altar, the cupboards and the recess's posts; the desk; the wooden fish. The west end of the band stays open, the way in from the tsugi-no-ma. */
export const BUTSUMA_SOLIDS: Solid[] = [
  { x0: REC.x - 0.12, x1: 15.06, z0: -27.5, z1: REC.west + 0.1 },
  { x0: DESK.x - DESK.d / 2, x1: DESK.x + DESK.d / 2, z0: DESK.z - DESK.w / 2, z1: DESK.z + DESK.w / 2 },
  { x: FISH.x, z: FISH.z, r: 0.3 }
]

/** Four mats turning round a half mat (四畳半), in cells of a third of the matted part, x then z. */
const LAY: ReadonlyArray<readonly [number, number, number, number]> = [[0, 2, 0, 1], [2, 3, 0, 2], [1, 3, 2, 3], [0, 1, 1, 3], [1, 2, 1, 2]]

// ---------------------------------------------------------------- pictures

/** Gold leaf as it is laid: squares of about 11 cm, each a little its own colour, the seams where they overlap a hair darker and duller. Colour and roughness. */
function leafTextures (seed: number) {
  const N = 8; const S = 32; const W = N * S
  const r = makeRng(seed)
  const a = canvas(W, W); const b = canvas(W, W)
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = 0.97 + r() * 0.05; const warm = r() * 0.03
      a.ctx.fillStyle = `rgb(${Math.round(240 * k)},${Math.round(184 * k * (1 - warm))},${Math.round(88 * k * (1 - warm * 2))})`
      a.ctx.fillRect(i * S, j * S, S, S)
      const g = Math.round(62 + r() * 8)
      b.ctx.fillStyle = `rgb(${g},${g},${g})`; b.ctx.fillRect(i * S, j * S, S, S)
      // The overlap of the next leaf along two edges, and now and then a crease.
      a.ctx.fillStyle = 'rgba(120,80,30,0.07)'; a.ctx.fillRect(i * S, j * S, S, 1); a.ctx.fillRect(i * S, j * S, 1, S)
      b.ctx.fillStyle = 'rgb(80,80,80)'; b.ctx.fillRect(i * S, j * S, S, 1); b.ctx.fillRect(i * S, j * S, 1, S)
      if (r() < 0.2) {
        a.ctx.strokeStyle = 'rgba(110,70,20,0.1)'; b.ctx.strokeStyle = 'rgb(100,100,100)'
        const x0 = i * S + r() * S; const y0 = j * S + r() * S
        for (const c of [a.ctx, b.ctx]) { c.lineWidth = 0.8; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + rand(r, -9, 9), y0 + rand(r, -9, 9)); c.stroke() }
      }
    }
  }
  // Old leaf goes a little brown where smoke has reached it, in soft clouds.
  for (let n = 0; n < 14; n++) {
    const x = r() * W; const y = r() * W; const rr = rand(r, 20, 60)
    const gr = a.ctx.createRadialGradient(x, y, 0, x, y, rr)
    gr.addColorStop(0, 'rgba(90,60,20,0.07)'); gr.addColorStop(1, 'rgba(90,60,20,0)')
    a.ctx.fillStyle = gr; a.ctx.fillRect(0, 0, W, W)
  }
  const map = tex(a.c); const rough = tex(b.c, { srgb: false })
  return { map, rough }
}

/** Where each picture is in the atlas, as uv rectangles [u0, v0, u1, v1]. */
type UV = readonly [number, number, number, number]
const AT = 1024
const uvOf = (x: number, y: number, w: number, h: number): UV => [x / AT, 1 - (y + h) / AT, (x + w) / AT, 1 - y / AT]
const ATLAS = {
  ihai: [0, 1, 2, 3].map(i => uvOf(i * 100, 0, 96, 384)),
  iei: [0, 1, 2, 3].map(i => uvOf(i * 210, 400, 200, 250)),
  jiku: [0, 1].map(i => uvOf(840 + i * 90, 0, 80, 320)),
  fusuma: uvOf(0, 660, 256, 128),
  kyohon: uvOf(260, 660, 256, 128),
  senko: uvOf(520, 660, 128, 64),
  match: uvOf(660, 660, 96, 48),
  rosoku: uvOf(520, 730, 128, 64),
  okashi: uvOf(660, 730, 160, 80),
  kakocho: uvOf(830, 660, 96, 140)
}

/** The tablets' names: the ancestors' box, the grandfather, the grandmother lately dead, the son lost in the war. Invented. */
const NAMES: Array<{ top?: string, name: string, foot?: string }> = [
  { name: '先祖代々之霊位' },
  { name: '徳翁良田居士', foot: '位' },
  { top: '新円寂', name: '貞室妙春大姉', foot: '位' },
  { name: '義光院勇道武功居士', foot: '霊位' }
]

/**
 * Everything printed, painted or photographed in the room, in one picture:
 * the tablets' faces (gold on black lacquer), the photographs of the dead
 * (tone only, no face: grey, a darker shape of shoulders, a paler blur), the
 * founders' names on their scrolls, the cupboards' door paper, the sutra
 * book open, the boxes of incense, matches, candles and sweets.
 */
function atlasTexture (seed: number) {
  const { c, ctx } = canvas(AT, AT)
  const r = makeRng(seed)
  const jp = hasJapaneseFont()
  const MINCHO = '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif'
  ctx.fillStyle = '#d8cfbf'; ctx.fillRect(0, 0, AT, AT)
  /** A column of characters down from (x, y), each `size` high; where no font has them, brush marks in their place. */
  const column = (s: string, x: number, y: number, size: number, color: string, weight = 600) => {
    ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.font = `${weight} ${size}px ${MINCHO}`
    for (let i = 0; i < s.length; i++) {
      const cy = y + size * (i + 0.5)
      if (jp) { ctx.fillText(s[i] as string, x, cy); continue }
      for (let k = 0; k < 3; k++) { ctx.fillRect(x - size * 0.35 + r() * size * 0.2, cy - size * 0.35 + k * size * 0.3, size * rand(r, 0.4, 0.7), size * 0.08) }
    }
  }

  // The tablets: black lacquer, a faint sheen at the edge, the name in gold.
  NAMES.forEach((t, i) => {
    const x = i * 100; const w = 96; const h = 384
    ctx.fillStyle = '#0d0a09'; ctx.fillRect(x, 0, w, h)
    const g = ctx.createLinearGradient(x, 0, x + w, 0)
    g.addColorStop(0, 'rgba(255,240,220,0.06)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(255,240,220,0.05)')
    ctx.fillStyle = g; ctx.fillRect(x, 0, w, h)
    ctx.strokeStyle = '#a88440'; ctx.lineWidth = 2; ctx.strokeRect(x + 5, 5, w - 10, h - 10)
    const gold = '#e0b860'
    let y = 18
    if (t.top) { column(t.top, x + w / 2, y, 20, gold); y += 20 * t.top.length + 8 }
    const room = h - y - 16 - (t.foot ? 30 * t.foot.length + 4 : 0)
    const size = Math.min(52, room / t.name.length)
    column(t.name, x + w / 2, y, size, gold, 700)
    if (t.foot) { column(t.foot, x + w / 2, h - 14 - 28 * t.foot.length, 28, gold) }
  })

  // The photographs of the dead: two old ones in sepia in an oval mount, one in black and white, one in faded colour.
  const PH: Array<{ bg: [string, string], cloth: string, skin: string, oval: boolean, fade: number, mat: string }> = [
    { bg: ['#b49c7a', '#6c5844'], cloth: '#2c241c', skin: '#cdb898', oval: true, fade: 0.28, mat: '#cfc6b2' },
    { bg: ['#a89074', '#5e4c3a'], cloth: '#3a3026', skin: '#c4ad8e', oval: true, fade: 0.22, mat: '#d6ccb8' },
    { bg: ['#9c9c98', '#4e4e4c'], cloth: '#262626', skin: '#a4a4a0', oval: false, fade: 0.1, mat: '#1a1a1a' },
    { bg: ['#9eaab4', '#5e6a74'], cloth: '#34343a', skin: '#b8a496', oval: false, fade: 0.2, mat: '#e2dcd0' }
  ]
  PH.forEach((p, i) => {
    const x = i * 210; const y = 400; const w = 200; const h = 250
    ctx.fillStyle = p.mat; ctx.fillRect(x, y, w, h)
    const m = p.oval ? 22 : 14
    ctx.save()
    ctx.beginPath()
    if (p.oval) { ctx.ellipse(x + w / 2, y + h / 2, w / 2 - m, h / 2 - m, 0, 0, Math.PI * 2) } else { ctx.rect(x + m, y + m, w - 2 * m, h - 2 * m) }
    ctx.clip()
    const g = ctx.createLinearGradient(x, y, x, y + h)
    g.addColorStop(0, p.bg[0]); g.addColorStop(1, p.bg[1])
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h)
    // Only tone: a dark mass of clothes rising to the shoulders, a paler blur above, blurred past any feature.
    ctx.filter = 'blur(12px)'
    ctx.fillStyle = p.cloth
    ctx.beginPath(); ctx.ellipse(x + w / 2, y + h * 1.02, w * 0.46, h * 0.4, 0, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = p.skin
    ctx.beginPath(); ctx.ellipse(x + w / 2 + rand(r, -4, 4), y + h * 0.42, w * 0.15, h * 0.19, 0, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = p.cloth
    ctx.beginPath(); ctx.ellipse(x + w / 2, y + h * 0.3, w * 0.16, h * 0.08, 0, 0, Math.PI * 2); ctx.fill()
    ctx.filter = 'none'
    // Grain, and the fading of years on a wall facing a window.
    for (let k = 0; k < 2500; k++) { ctx.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${rand(r, 0.02, 0.07)})`; ctx.fillRect(x + r() * w, y + r() * h, 1.5, 1.5) }
    ctx.fillStyle = `rgba(250,244,230,${p.fade})`; ctx.fillRect(x, y, w, h)
    if (p.oval) {
      const v = ctx.createRadialGradient(x + w / 2, y + h / 2, w * 0.3, x + w / 2, y + h / 2, w * 0.62)
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(60,44,30,0.35)')
      ctx.fillStyle = v; ctx.fillRect(x, y, w, h)
    }
    ctx.restore()
  })

  // The founders' scrolls: brocade round a strip of paper with a name in ink.
  ;['承陽大師', '常済大師'].forEach((s, i) => {
    const x = 840 + i * 90; const w = 80; const h = 320
    ctx.fillStyle = '#5a3a24'; ctx.fillRect(x, 0, w, h)
    for (let k = 0; k < 60; k++) { ctx.fillStyle = `rgba(220,180,90,${rand(r, 0.1, 0.3)})`; ctx.fillRect(x + r() * w, r() * h, 2, 2) }
    ctx.fillStyle = '#e6dcc4'; ctx.fillRect(x + 12, 40, w - 24, h - 90)
    ctx.fillStyle = 'rgba(120,100,70,0.15)'; ctx.fillRect(x + 12, 40, w - 24, h - 90)
    column(s, x + w / 2, 70, 34, '#1c1814', 700)
  })

  // The cupboards' door paper: cream, flecked with gold dust.
  {
    const [x, y, w, h] = [0, 660, 256, 128]
    ctx.fillStyle = '#e8dcc0'; ctx.fillRect(x, y, w, h)
    for (let k = 0; k < 900; k++) { ctx.fillStyle = `rgba(${rand(r, 180, 220)},${rand(r, 140, 170)},60,${rand(r, 0.25, 0.7)})`; ctx.fillRect(x + r() * w, y + Math.pow(r(), 1.8) * h, rand(r, 0.6, 2), rand(r, 0.6, 2)) }
    for (let k = 0; k < 30; k++) { ctx.fillStyle = `rgba(120,100,70,${rand(r, 0.02, 0.06)})`; ctx.fillRect(x + r() * w, y + r() * h, rand(r, 10, 40), rand(r, 4, 20)) }
  }
  // The sutra book, open: columns of the Heart Sutra on folded paper.
  {
    const [x, y, w, h] = [260, 660, 256, 128]
    ctx.fillStyle = '#efe6d2'; ctx.fillRect(x, y, w, h)
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(x + w / 2 - 2, y, 4, h)
    const sutra = '観自在菩薩行深般若波羅蜜多時照見五蘊皆空度一切苦厄舎利子色不異空空不異色色即是空空即是色受想行識亦復如是'
    let k = 0
    for (let col = 0; col < 14; col++) {
      const cx = x + w - 12 - col * 17 - (col >= 7 ? 8 : 0)
      column(sutra.slice(k, k + 7), cx, y + 10, 15, '#1a1612', 500); k += 7
    }
  }
  // The box of incense: purple paper, a name in gold.
  { const [x, y, w, h] = [520, 660, 128, 64]; ctx.fillStyle = '#4a2c52'; ctx.fillRect(x, y, w, h); ctx.fillStyle = '#d8b460'; ctx.fillRect(x + 6, y + 6, w - 12, 2); ctx.fillRect(x + 6, y + h - 8, w - 12, 2); ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(-Math.PI / 2); ctx.restore(); column('毎日香', x + w / 2, y + 8, 16, '#e8c870') }
  // A box of matches: red, a white band.
  { const [x, y, w, h] = [660, 660, 96, 48]; ctx.fillStyle = '#b8322a'; ctx.fillRect(x, y, w, h); ctx.fillStyle = '#f0e8d8'; ctx.fillRect(x + 8, y + 16, w - 16, 16); ctx.fillStyle = '#1a1a1a'; ctx.fillRect(x + 20, y + 21, w - 40, 6) }
  // A box of candles.
  { const [x, y, w, h] = [520, 730, 128, 64]; ctx.fillStyle = '#f2ece0'; ctx.fillRect(x, y, w, h); ctx.fillStyle = '#c03a2c'; ctx.fillRect(x, y, 22, h); column('ローソク', x + 70, y + 4, 14, '#2a2420') }
  // A box of sweets offered, in its wrapping, with the paper band.
  { const [x, y, w, h] = [660, 730, 160, 80]; ctx.fillStyle = '#ece6da'; ctx.fillRect(x, y, w, h); ctx.fillStyle = '#7a8aa8'; for (let k = 0; k < 8; k++) { ctx.fillRect(x + k * 20 + 4, y, 3, h) } ctx.fillStyle = '#f8f6f0'; ctx.fillRect(x + w / 2 - 22, y, 44, h); column('御供', x + w / 2, y + 10, 26, '#1a1612') }
  // The register of the dead: a brocade cover with a slip.
  { const [x, y, w, h] = [830, 660, 96, 140]; ctx.fillStyle = '#3c2a48'; ctx.fillRect(x, y, w, h); for (let k = 0; k < 80; k++) { ctx.fillStyle = `rgba(210,170,90,${rand(r, 0.15, 0.4)})`; ctx.fillRect(x + r() * w, y + r() * h, 2, 2) } ctx.fillStyle = '#efe6d0'; ctx.fillRect(x + w - 30, y + 12, 20, 80); column('過去帳', x + w - 20, y + 16, 22, '#1a1612') }
  return tex(c, { repeat: false })
}

// ---------------------------------------------------------------- the altar's own light

/**
 * The candles and the two lamps in the altar, as four small lights drawn in
 * the shaders of this room's own materials only (as light.ts does the
 * kitchen's lamp): no light of three's, which would reach through the walls
 * and change every material in the house. They light what stands in the
 * altar and before it, and nothing in the cupboard bay behind its partition.
 * The room's fabric (mats, walls, ceiling) takes their light as soft pools
 * instead. `n` is how far they are lit, 0 by day.
 */
const ALTAR_LIGHT = {
  n: { value: 0 },
  pos: { value: [0, 1, 2, 3].map(() => new Vector3()) },
  col: { value: [new Color(0.8, 0.46, 0.2), new Color(0.8, 0.46, 0.2), new Color(0.8, 0.6, 0.38), new Color(0.8, 0.6, 0.38)] }
}
function altarLit<M extends Material> (m: M): M {
  const prev = m.onBeforeCompile
  const prevKey = m.customProgramCacheKey.bind(m)
  m.onBeforeCompile = (sh, renderer) => {
    prev.call(m, sh, renderer)
    sh.uniforms.uAltarN = ALTAR_LIGHT.n; sh.uniforms.uAltarP = ALTAR_LIGHT.pos; sh.uniforms.uAltarC = ALTAR_LIGHT.col
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAltarW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvAltarW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAltarW;\nuniform float uAltarN;\nuniform vec3 uAltarP[ 4 ];\nuniform vec3 uAltarC[ 4 ];')
      .replace('#include <lights_fragment_end>', /* glsl */`
        // Not into the cupboard bay beside the altar: its partition is between.
        if ( uAltarN > 0.001 && !( vAltarW.x > ${(REC.x - 0.1).toFixed(2)} && vAltarW.z < ${REC.east.toFixed(2)} ) ) {
          IncidentLight al;
          al.visible = true;
          for ( int i = 0; i < 4; i ++ ) {
            vec3 lp = ( viewMatrix * vec4( uAltarP[ i ], 1.0 ) ).xyz;
            vec3 d = lp - geometryPosition;
            float dist = max( length( d ), 0.02 );
            al.direction = d / dist;
            al.color = uAltarC[ i ] * uAltarN / ( 0.06 + dist * dist );
            RE_Direct( al, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
          }
        }
        #include <lights_fragment_end>`)
  }
  m.customProgramCacheKey = () => prevKey() + '|altar-light'
  m.needsUpdate = true
  return m
}

// ---------------------------------------------------------------- the build

/** Pieces for one material, each named, joined into one geometry whose runs keep their names. */
class Bin {
  private parts: Array<{ geo: BufferGeometry, m?: Matrix4, info: string }> = []
  put (info: string, geo: BufferGeometry, m?: Matrix4) { this.parts.push({ geo, m, info }) }
  get size () { return this.parts.length }
  build (): BufferGeometry {
    const counts = this.parts.map(p => p.geo.index ? p.geo.index.count : p.geo.getAttribute('position').count)
    const geo = merge(this.parts.map(({ geo, m }) => ({ geo, m })))
    const runs: Array<{ start: number, count: number, info: string }> = []
    let o = 0
    this.parts.forEach((p, i) => {
      const n = counts[i] as number
      const last = runs[runs.length - 1]
      if (last && last.info === p.info) { last.count += n } else { runs.push({ start: o, count: n, info: p.info }) }
      o += n
    })
    geo.userData.infoRanges = runs
    this.parts = []
    return geo
  }
}

const hue = (geo: BufferGeometry, c: RGB | ((p: Vector3) => RGB)) => tint(geo, typeof c === 'function' ? c : () => c)

/** A plane w by h facing +z, its texture a rectangle of the atlas. */
function card (w: number, h: number, uv: UV): BufferGeometry {
  const g = new PlaneGeometry(w, h)
  const a = g.getAttribute('uv')
  for (let i = 0; i < a.count; i++) { a.setXY(i, lerp(uv[0], uv[2], a.getX(i)), lerp(uv[1], uv[3], a.getY(i))) }
  return g
}

export function * buildButsumaSteps (kit: HouseKit): Steps<Built> {
  const x0 = BUTSUMA.x0; const x1 = 12.5; const z0 = BUTSUMA.z0
  const cx = (x1 - x0) / 3; const cz = (BUTSUMA.z1 - z0) / 3
  const built = buildPlace(kit, {
    id: 'butsuma', owner: 'butsuma.ts', seed: kit.seed + 2300, ceil: CEIL, formal: true,
    mats: LAY.map(([i0, i1, j0, j1]) => [x0 + i0 * cx, x0 + i1 * cx, z0 + j0 * cz, z0 + j1 * cz] as const)
  })
  const g = built.group
  const room = new Group()
  room.userData.info = 'butsuma'
  g.add(room)
  yield
  yield * furnish(kit, room)
  return built
}

/** All at once (`buildButsumaSteps`, a part at a time). */
export function buildButsuma (kit: HouseKit): Built { return finish(buildButsumaSteps(kit)) }

function * furnish (kit: HouseKit, g: Group): Steps<void> {
  const { keep } = kit
  const r = makeRng(kit.seed + 2390)
  const stuff = houseStuff(kit)
  const shades = new Shades()

  // ------------------------------------------------------------ materials
  // Mirror-black lacquer, rubbed to a deep shine (呂色): the altar, the desk, the frames, the tablets' bodies.
  const lacquer = keep(new MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 0.2 }))
  const leaf = leafTextures(kit.seed + 2391)
  keep(leaf.map); keep(leaf.rough)
  // Gold leaf, all through the inside; at night the lamps in it make it glow.
  const gold = keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, map: leaf.map, roughnessMap: leaf.rough, roughness: 1, metalness: 1, emissive: new Color('#ffb45a'), emissiveMap: leaf.map, emissiveIntensity: 0 }))
  // Brass: the fittings outside, the vessels, the bell.
  const brass = surface('brass', { seed: kit.seed + 2392, age: 0.4, mapping: 'box' })
  brass.vertexColors = true
  const atlas = keep(atlasTexture(kit.seed + 2393))
  // Under glass and lacquer: the photographs and the tablets' faces.
  const glossy = keep(new MeshPhysicalMaterial({ color: '#ffffff', map: atlas, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.8 }))
  // Paper, cloth and card: the scrolls, the door paper, the book, the boxes.
  const paper = keep(new MeshStandardMaterial({ color: '#ffffff', map: atlas, roughness: 0.85 }))
  // What grows and is eaten: rice, mandarins, chrysanthemums, the candle's wax, ash, the wooden fish, the beads.
  const food = keep(new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.55, map: kit.speckle.map, normalMap: kit.speckle.normalMap, normalScale: new Vector2(0.4, 0.4) }))
  const wood = furnitureWood(kit)
  const cloth = clothSurface('#ffffff', '#ded4d4', 'stripe', kit.seed + 2394)
  keep(cloth.map); keep(cloth.normalMap)
  const velvet = keep(new MeshStandardMaterial({ map: cloth.map, normalMap: cloth.normalMap, normalScale: new Vector2(0.6, 0.6), roughness: 0.95, vertexColors: true, sheen: 1 } as ConstructorParameters<typeof MeshStandardMaterial>[0]))
  // The lanterns' panels: frosted glass, the bulbs behind them lit at night.
  const lampGlass = keep(new MeshStandardMaterial({ color: '#f2e4c4', roughness: 0.5, emissive: new Color('#ffb45a'), emissiveIntensity: 0.02 }))

  for (const m of [lacquer, gold, brass, glossy, paper, food, velvet]) { altarLit(m) }

  const B = { lacquer: new Bin(), gold: new Bin(), brass: new Bin(), glossy: new Bin(), paper: new Bin(), food: new Bin(), wood: new Bin(), velvet: new Bin() }
  const black: RGB = [0.022, 0.018, 0.016]
  const lac = (info: string, w: number, h: number, d: number, x: number, y: number, z: number, o: { r?: number, col?: RGB, ry?: number } = {}) =>
    B.lacquer.put(info, hue(eased(w, h, d, { r: o.r ?? 0.008 }), o.col ?? black), at(x, y, z, o.ry ?? 0))
  const gilt = (info: string, w: number, h: number, d: number, x: number, y: number, z: number, col: RGB = [1, 1, 1], ry = 0) =>
    B.gold.put(info, hue(eased(w, h, d, { r: Math.min(0.006, Math.min(w, h, d) / 3) }), col), at(x, y, z, ry))
  const fit = (info: string, w: number, h: number, d: number, x: number, y: number, z: number) =>
    B.brass.put(info, hue(eased(w, h, d, { r: Math.min(0.004, Math.min(w, h, d) / 3), lod: 'far' }), [1.08, 0.98, 0.78]), at(x, y, z))

  yield
  // ------------------------------------------------------------ the recess: posts, partitions, the lintel and the wall over it
  {
    const F = new RoomFrame(kit.seed + 2395)
    const h = REC.lintel - Y
    F.post(REC.x, REC.east, Y, h + 0.02, 0.2, 0.2)
    F.post(REC.x, REC.west, Y, h + 0.02, 0.2, 0.2)
    // The partitions between the bays, plaster both faces, floor to ceiling.
    for (const z of [REC.east, REC.west]) {
      F.wall('x', z - 0.05, -1, REC.x + 0.1, REC.back, Y, CEIL)
      F.wall('x', z + 0.05, 1, REC.x + 0.1, REC.back, Y, CEIL)
    }
    // The lintel (落とし掛け): a squared length of dark cedar across the recess, higher than the room's head rail.
    F.box(0.2, 0.24, REC.west + 0.1 - REC.corner, REC.x, REC.lintel + 0.12, (REC.west + 0.1 + REC.corner) / 2, { grain: 2, r: 0.008, color: [0.62, 0.55, 0.5] })
    // The small wall over it, both faces, and its end.
    F.wall('z', REC.x - 0.1, -1, REC.corner, REC.west + 0.1, REC.lintel + 0.24, CEIL)
    F.wall('z', REC.x + 0.1, 1, REC.corner, REC.west + 0.1, REC.lintel + 0.24, CEIL)
    F.box(0.2, CEIL - REC.lintel - 0.24, 0.02, REC.x, (CEIL + REC.lintel + 0.24) / 2, REC.west + 0.1, { grain: 1, color: [0.85, 0.8, 0.76] })
    F.build(g, kit, { wood: stuff.timber, plaster: stuff.earth, ceil: stuff.ceiling }, { wood: 'otoshigake', plaster: 'plaster' })
  }

  yield
  // ------------------------------------------------------------ the altar's cabinet
  const K = 'kinbutsudan'
  const W = BD.z1 - BD.z0; const D = BD.x1 - BD.x0
  const fx = BD.x0 // its front
  const yB = Y + 0.12 // plinth top
  const yL = 0.3 // the lower cabinet's top
  const yU = 0.45 // the inner floor, the lowest step
  const yR = 2.95 // the carved band's foot
  const yT = 3.3 // the body's top
  const oz0 = BD.z0 + 0.16; const oz1 = BD.z1 - 0.16 // the opening
  {
    // The plinth, a little proud all round; the lower cabinet with two doors and two drawers; the pull-out shelf's front.
    lac(K, D + 0.06, 0.12, W + 0.08, (BD.x0 + BD.x1) / 2 - 0.02, Y + 0.06, ZC, { r: 0.01 })
    lac(K, D, yL - yB, W, (BD.x0 + BD.x1) / 2, (yL + yB) / 2, ZC, { r: 0.006 })
    for (const s of [-1, 1]) {
      const zz = ZC + s * W / 4
      // A door of the lower cabinet: its frame stands a hair proud, the panel inside.
      lac(K, 0.03, 0.58, W / 2 - 0.12, fx - 0.012, Y + 0.48, zz, { r: 0.006 })
      fit(K, 0.01, 0.06, 0.06, fx - 0.03, Y + 0.48, zz - s * (W / 4 - 0.14))
      // Its hinge plates and a corner piece at each corner.
      for (const yy of [Y + 0.24, Y + 0.72]) { fit(K, 0.008, 0.05, 0.1, fx - 0.03, yy, ZC + s * (W / 2 - 0.12)) }
      // A drawer above it, with a bail pull.
      lac(K, 0.03, 0.18, W / 2 - 0.12, fx - 0.012, yL - 0.13, zz, { r: 0.005 })
      B.brass.put(K, hue(new TorusGeometry(0.035, 0.006, 6, 16, Math.PI), [1.05, 0.96, 0.78]), at(fx - 0.035, yL - 0.12, zz, -Math.PI / 2, 0, Math.PI))
      fit(K, 0.008, 0.04, 0.11, fx - 0.03, yL - 0.1, zz)
    }
    // The pull-out shelf (膳引), pushed in: its edge and two small knobs.
    lac(K, D - 0.06, yU - yL, W - 0.06, (BD.x0 + BD.x1) / 2 + 0.03, (yU + yL) / 2, ZC, { r: 0.004, col: [0.07, 0.055, 0.05] })
    for (const s of [-1, 1]) { B.brass.put(K, hue(new SphereGeometry(0.018, 8, 6), [1.05, 0.96, 0.78]), at(fx - 0.02, (yU + yL) / 2, ZC + s * 0.6)) }
    // The body: sides, back, top and the cornice in two steps, gilt edges on the cornice.
    for (const s of [-1, 1]) { lac(K, D, yT - yU, 0.08, (BD.x0 + BD.x1) / 2, (yT + yU) / 2, s < 0 ? BD.z0 + 0.04 : BD.z1 - 0.04) }
    lac(K, 0.05, yT - yU, W, BD.x1 - 0.025, (yT + yU) / 2, ZC)
    lac(K, D + 0.04, 0.1, W + 0.06, (BD.x0 + BD.x1) / 2 - 0.02, yT + 0.05, ZC)
    lac(K, D + 0.12, 0.14, W + 0.18, (BD.x0 + BD.x1) / 2 - 0.05, yT + 0.17, ZC, { r: 0.014 })
    lac(K, D + 0.02, 0.04, W + 0.02, (BD.x0 + BD.x1) / 2, BD.top - 0.02, ZC)
    fit(K, 0.012, 0.025, W + 0.18, BD.x0 - 0.115, yT + 0.17, ZC)
    for (const s of [-1, 1]) {
      fit(K, D + 0.12, 0.025, 0.012, (BD.x0 + BD.x1) / 2 - 0.05, yT + 0.17, ZC + s * (W / 2 + 0.096))
      // The cornice's corner caps.
      fit(K, 0.12, 0.15, 0.012, BD.x0 - 0.05, yT + 0.17, ZC + s * (W / 2 + 0.097))
      fit(K, 0.013, 0.15, 0.12, BD.x0 - 0.116, yT + 0.17, ZC + s * (W / 2 + 0.04))
    }
    // The front pillars, black, each with gilt capitals and feet, and a gilt inner pillar.
    for (const s of [-1, 1]) {
      const pz = s < 0 ? BD.z0 + 0.08 : BD.z1 - 0.08
      lac(K, 0.12, yT - yU, 0.16, fx + 0.06, (yT + yU) / 2, pz)
      for (const yy of [yU + 0.06, yT - 0.06]) { fit(K, 0.13, 0.08, 0.17, fx + 0.06, yy, pz) }
      fit(K, 0.13, 0.03, 0.17, fx + 0.06, (yU + yT) / 2, pz)
      gilt(K, 0.06, yR - yU, 0.05, fx + 0.16, (yR + yU) / 2, s < 0 ? oz0 + 0.025 : oz1 - 0.025)
    }
  }

  yield
  // ------------------------------------------------------------ inside: gold leaf, steps, canopy, the image
  const xb = BD.x1 - 0.06 // the inner back
  const IN = { x0: fx + 0.12, x1: xb, z0: oz0, z1: oz1, y0: yU, y1: 3.2 }
  {
    const gw = IN.z1 - IN.z0
    gilt(K, 0.02, IN.y1 - IN.y0, gw, xb - 0.01, (IN.y0 + IN.y1) / 2, ZC)
    for (const s of [-1, 1]) { gilt(K, IN.x1 - IN.x0, IN.y1 - IN.y0, 0.02, (IN.x0 + IN.x1) / 2, (IN.y0 + IN.y1) / 2, s < 0 ? IN.z0 + 0.01 : IN.z1 - 0.01) }
    // A coffered gilt ceiling: gold panels between black ribs.
    gilt(K, IN.x1 - IN.x0, 0.02, gw, (IN.x0 + IN.x1) / 2, IN.y1, ZC)
    for (let i = 1; i < 4; i++) { lac(K, IN.x1 - IN.x0, 0.025, 0.02, (IN.x0 + IN.x1) / 2, IN.y1 - 0.02, IN.z0 + gw * i / 4, { r: 0.004 }) }
    lac(K, 0.02, 0.025, gw, (IN.x0 + IN.x1) / 2, IN.y1 - 0.02, ZC, { r: 0.004 })
    // The inner floor: gilt, a black lacquer lip at its front.
    gilt(K, IN.x1 - IN.x0 + 0.1, 0.03, gw, (IN.x0 + IN.x1) / 2 - 0.05, yU + 0.015, ZC)
    lac(K, 0.03, 0.04, gw, IN.x0 - 0.1, yU + 0.02, ZC, { r: 0.006 })
    // The steps: the third, the second; each gilt on top and front, a black edge along its nose.
    const step = (xa: number, top: number, za: number, zb: number) => {
      gilt(K, xb - xa, top - yU, zb - za, (xa + xb) / 2, (yU + top) / 2, (za + zb) / 2, [0.96, 0.94, 0.9])
      lac(K, 0.025, 0.03, zb - za, xa - 0.012, top - 0.015, (za + zb) / 2, { r: 0.006 })
    }
    step(13.86, 0.86, IN.z0, IN.z1)
    step(14.2, 1.26, IN.z0, IN.z1)
    // The dais (須弥壇): broad at foot and top, drawn in at the waist, the waist's panels painted.
    const dz0 = ZC - 0.6; const dz1 = ZC + 0.6
    gilt(K, xb - 14.42, 0.07, dz1 - dz0, (14.42 + xb) / 2, 1.295, ZC)
    for (let i = 0; i < 5; i++) {
      const col: RGB = i % 2 ? [0.34, 0.11, 0.08] : [0.13, 0.22, 0.17]
      gilt(K, 0.02, 0.14, (dz1 - dz0 - 0.2) / 5 - 0.05, 14.48, 1.42, dz0 + 0.1 + (i + 0.5) * (dz1 - dz0 - 0.2) / 5, col)
    }
    gilt(K, xb - 14.5, 0.2, dz1 - dz0 - 0.16, (14.5 + xb) / 2, 1.42, ZC)
    gilt(K, xb - 14.4, 0.07, dz1 - dz0 + 0.04, (14.4 + xb) / 2, 1.555, ZC)
    const top = 1.59
    // The canopy (宮殿): two gilt pillars, three stepped tiers of brackets, a roof with flared eaves, a jewel on top.
    const kx = 14.62
    for (const s of [-1, 1]) { gilt(K, 0.035, 2.72 - top, 0.035, 14.46, (top + 2.72) / 2, ZC + s * 0.5) }
    for (let i = 0; i < 3; i++) { gilt(K, 0.42 + i * 0.06, 0.05, 1.12 + i * 0.08, kx - i * 0.03, 2.74 + i * 0.055, ZC, i === 1 ? [0.9, 0.86, 0.8] : [1, 1, 1]) }
    {
      const roof = lathe([[0.78, 0], [0.74, 0.03], [0.62, 0.07], [0.4, 0.14], [0.16, 0.22], [0.02, 0.27], [0, 0.27]], 4, 0)
      roof.rotateY(Math.PI / 4)
      roof.scale(0.42, 1, 0.9)
      B.gold.put('kuden', hue(roof, [1, 0.97, 0.92]), at(kx - 0.06, 2.89, ZC))
      B.gold.put('kuden', hue(lathe([[0, 0], [0.04, 0.01], [0.05, 0.04], [0.03, 0.08], [0.012, 0.1], [0, 0.12]], 10), [1, 1, 1]), at(kx - 0.06, 3.15, ZC))
      // A fringe of hanging gilt drops along the canopy's front.
      for (let i = 0; i < 11; i++) { B.gold.put('kuden', hue(new CylinderGeometry(0.004, 0.004, 0.09, 4), [1, 1, 1]), at(14.38, 2.68, ZC - 0.5 + i * 0.1)) }
    }
    // The image: Shakyamuni seated on a lotus, hands in his lap, a boat-shaped halo behind; small, gilt, and deep in the canopy's shade.
    {
      const sx = 14.6; const by = top
      const petals = lathe([[0, 0], [0.13, 0], [0.15, 0.02], [0.17, 0.05], [0.18, 0.08], [0.14, 0.09], [0, 0.09]], 16)
      const pp = petals.getAttribute('position')
      for (let i = 0; i < pp.count; i++) { const a = Math.atan2(pp.getZ(i), pp.getX(i)); const k = 1 + 0.08 * Math.abs(Math.sin(a * 4)) * Math.min(1, pp.getY(i) / 0.09); pp.setX(i, pp.getX(i) * k); pp.setZ(i, pp.getZ(i) * k) }
      petals.computeVertexNormals()
      B.gold.put('honzon', hue(petals, [0.9, 0.84, 0.74]), at(sx, by, ZC))
      const blob = (rx: number, ry: number, rz: number, x: number, y: number, z: number, col: RGB) => {
        const e = new SphereGeometry(1, 16, 12); e.scale(rx, ry, rz)
        B.gold.put('honzon', hue(e, col), at(x, y, z))
      }
      // The folded legs, broad across; the body; the shoulders under the robe; the hands; the head and its crown of curls.
      blob(0.1, 0.045, 0.15, sx - 0.02, by + 0.13, ZC, [1, 0.95, 0.85])
      blob(0.055, 0.11, 0.075, sx + 0.01, by + 0.25, ZC, [1, 0.96, 0.86])
      blob(0.05, 0.035, 0.1, sx + 0.012, by + 0.325, ZC, [1, 0.96, 0.86])
      for (const s of [-1, 1]) { B.gold.put('honzon', hue(tube([new Vector3(sx + 0.01, by + 0.33, ZC + s * 0.085), new Vector3(sx - 0.01, by + 0.25, ZC + s * 0.1), new Vector3(sx - 0.05, by + 0.18, ZC + s * 0.05)], (u) => 0.028 - 0.008 * u, 8), [0.98, 0.93, 0.83])) }
      blob(0.03, 0.022, 0.05, sx - 0.07, by + 0.17, ZC, [0.95, 0.9, 0.8])
      blob(0.012, 0.03, 0.018, sx + 0.008, by + 0.37, ZC, [1, 0.95, 0.85])
      blob(0.036, 0.042, 0.034, sx + 0.005, by + 0.415, ZC, [1, 0.95, 0.85])
      blob(0.02, 0.018, 0.02, sx + 0.008, by + 0.458, ZC, [0.72, 0.62, 0.48])
      // The halo: a pointed oval with a flame edge, and a round one for the head inside it.
      const halo = new CircleGeometry(0.2, 32)
      const hp = halo.getAttribute('position')
      for (let i = 1; i < hp.count; i++) {
        const x = hp.getX(i); const y = hp.getY(i)
        const pt = y > 0 ? 1 + 0.5 * (y / 0.2) ** 2 : 1
        const flame = 1 + 0.07 * Math.max(0, Math.sin(Math.atan2(y, x) * 11))
        hp.setXY(i, x * 0.62 * flame / Math.sqrt(pt), y * 1.35 * flame * (y > 0 ? 1.08 : 1))
      }
      B.gold.put('honzon', hue(halo, [0.9, 0.84, 0.72]), at(sx + 0.1, by + 0.33, ZC, -Math.PI / 2))
      B.gold.put('honzon', hue(new TorusGeometry(0.075, 0.006, 5, 24), [1, 0.95, 0.85]), at(sx + 0.09, by + 0.42, ZC, -Math.PI / 2))
    }
    // The founders' names on two scrolls on the back wall, either side of the canopy.
    for (const [i, z] of [[0, ZC - 0.9], [1, ZC + 0.9]] as const) {
      B.paper.put('sanzon', card(0.26, 1.04, ATLAS.jiku[i] as UV), at(xb - 0.025, 2.38, z, -Math.PI / 2))
      B.wood.put('sanzon', hue(new CylinderGeometry(0.012, 0.012, 0.32, 8), [0.4, 0.3, 0.24]), at(xb - 0.035, 1.85, z, 0, Math.PI / 2))
    }
    // The lanterns hung from the gilt ceiling (吊灯籠): six-sided, a gilt cap and foot, frosted panels, a fringe of drops.
    for (const [j, z] of [IN.z0 + 0.22, IN.z1 - 0.22].entries()) {
      const lx = IN.x0 + 0.3; const ly = 2.62
      ALTAR_LIGHT.pos.value[2 + j]?.set(lx, ly + 0.1, z)
      B.brass.put('tsuridoro', hue(new CylinderGeometry(0.004, 0.004, IN.y1 - ly - 0.32, 4), [1.05, 0.95, 0.75]), at(lx, (IN.y1 + ly + 0.32) / 2, z))
      B.gold.put('tsuridoro', hue(lathe([[0, 0.2], [0.1, 0.17], [0.15, 0.13], [0.14, 0.11], [0.09, 0.11]], 6), [1, 1, 1]), at(lx, ly + 0.08, z))
      B.gold.put('tsuridoro', hue(lathe([[0.09, 0], [0.11, -0.02], [0.06, -0.06], [0.02, -0.08], [0, -0.1]], 6), [1, 1, 1]), at(lx, ly - 0.02, z))
      B.gold.put('tsuridoro', hue(lathe([[0, 0.29], [0.012, 0.28], [0.014, 0.33], [0, 0.34]], 6), [1, 1, 1]), at(lx, ly, z))
      for (let k = 0; k < 6; k++) {
        const a = (k + 0.5) / 6 * Math.PI * 2
        B.gold.put('tsuridoro', hue(new CylinderGeometry(0.007, 0.007, 0.22, 4), [1, 1, 1]), at(lx + Math.cos(a) * 0.1, ly + 0.09, z + Math.sin(a) * 0.1))
        B.gold.put('tsuridoro', hue(new CylinderGeometry(0.003, 0.003, 0.14, 3), [1, 1, 1]), at(lx + Math.cos(a) * 0.125, ly - 0.06 - (k % 2) * 0.03, z + Math.sin(a) * 0.125))
      }
      const lamp = lathe([[0.088, -0.005], [0.088, 0.215]], 6, 0)
      lamp.rotateY(Math.PI / 6)
      const m = new Mesh(keep(lamp), lampGlass)
      m.position.set(lx, ly - 0.01, z); m.userData.info = 'tsuridoro'
      g.add(m)
    }
    // The carved band over the opening (欄間): a black frame round a gilt panel of clouds and a phoenix, painted here and there.
    lac(K, 0.08, yT - yR, oz1 - oz0, fx + 0.06, (yR + yT) / 2, ZC, { r: 0.005 })
    gilt(K, 0.03, yT - yR - 0.08, oz1 - oz0 - 0.08, fx + 0.01, (yR + yT) / 2, ZC, [0.92, 0.88, 0.8])
    {
      // The carving: clouds rolling across in low relief, gilt, a peony here and there painted red and its leaves green, the hollows dark.
      const cw = oz1 - oz0 - 0.1; const ch = yT - yR - 0.08
      const relief = new PlaneGeometry(cw, ch, 96, 12)
      const rp = relief.getAttribute('position')
      const hs: number[] = []
      for (let i = 0; i < rp.count; i++) {
        const u = rp.getX(i) / cw; const v = rp.getY(i) / ch
        const swirl = Math.sin(u * 34 + Math.sin(v * 9 + u * 5) * 2.2) * Math.cos(v * 13 + Math.sin(u * 11) * 1.6)
        const flower = Math.exp(-(((u * 6 + 3) % 2 - 1) ** 2 * 8 + v * v * 30))
        const h = Math.max(0, swirl) * 0.014 + flower * 0.02
        hs.push(h)
        rp.setZ(i, h)
      }
      relief.computeVertexNormals()
      let n = 0
      hue(relief, (q) => {
        const h = hs[n++] as number
        const u = q.x / cw
        const flower = Math.exp(-(((u * 6 + 3) % 2 - 1) ** 2 * 8 + (q.y / ch) ** 2 * 30))
        const k = 0.45 + 0.55 * Math.min(1, h / 0.012)
        if (flower > 0.5) { return [0.72 * k, 0.24 * k, 0.18 * k] }
        if (flower > 0.2) { return [0.3 * k, 0.48 * k, 0.32 * k] }
        return [k, k * 0.96, k * 0.9]
      })
      B.gold.put(K, relief, at(fx - 0.006, (yR + yT) / 2, ZC, -Math.PI / 2))
    }
    // The outer doors, two leaves a side, folded back flat against the bay's sides: black outside, gold leaf within, gilt hinge plates.
    const leafW = (oz1 - oz0) / 4 + 0.01; const lh = yT - yU - 0.06
    for (const s of [-1, 1]) {
      const hz = s < 0 ? BD.z0 + 0.005 : BD.z1 - 0.005
      // The first leaf turns out on its hinge at the front corner and stands square to the front; the second folds back along it.
      for (const k of [0, 1]) {
        const xm = fx - leafW / 2 - 0.01; const zz = hz - s * (0.025 + k * 0.045)
        lac(K, leafW, lh, 0.025, xm, (yU + yT) / 2, zz, { r: 0.005, ry: 0 })
        // Within (toward the altar's middle on the first, toward the bay side on the second): gold, with a black frame.
        const inward = k === 0 ? -s : s
        gilt(K, leafW - 0.06, lh - 0.08, 0.004, xm, (yU + yT) / 2, zz + inward * 0.0145, [0.72, 0.6, 0.42])
        for (const yy of [yU + 0.25, yT - 0.3, (yU + yT) / 2]) { fit(K, 0.06, 0.05, 0.03, fx - 0.01 - k * (leafW - 0.04), yy, zz) }
      }
      // The inner lattice doors (障子), open square inside the front: a gilt frame and a fine gilt lattice.
      const iz = s < 0 ? oz0 + 0.06 : oz1 - 0.06
      const sw = 0.6; const sx0 = fx + 0.2
      for (const [w, h, x, y] of [[sw, 0.035, sx0 + sw / 2, yU + 0.04], [sw, 0.035, sx0 + sw / 2, yR - 0.06], [0.035, yR - yU - 0.1, sx0 + 0.02, (yU + yR) / 2], [0.035, yR - yU - 0.1, sx0 + sw - 0.02, (yU + yR) / 2]] as const) {
        gilt(K, w, h, 0.03, x, y, iz)
      }
      for (let i = 1; i < 6; i++) { gilt(K, 0.008, yR - yU - 0.14, 0.012, sx0 + sw * i / 6, (yU + yR) / 2, iz) }
      for (let i = 1; i < 14; i++) { gilt(K, sw - 0.04, 0.008, 0.012, sx0 + sw / 2, yU + 0.05 + (yR - yU - 0.12) * i / 14, iz) }
    }
  }

  yield
  // ------------------------------------------------------------ on the steps: tablets, rice and tea, offerings, the five vessels
  const sticks: Vector3[] = []
  const flames: Vector3[] = []
  {
    // The tablets on the second step, two either side of the dais; the ancestors' box on the right, the newest on the left.
    const ty = 1.26
    const tabs = [{ z: ZC + 0.98, i: 0, w: 0.2, h: 0.46, box: true }, { z: ZC + 0.72, i: 1, w: 0.13, h: 0.4 }, { z: ZC - 0.72, i: 2, w: 0.13, h: 0.4 }, { z: ZC - 0.98, i: 3, w: 0.14, h: 0.42 }]
    for (const t of tabs) {
      const tx = 14.48 + (t.box ? 0.04 : 0)
      // The base: a step of black, a gilt lotus or cloud, a black block.
      lac('ihai', 0.14, 0.04, t.w + 0.08, tx, ty + 0.02, t.z)
      B.gold.put('ihai', hue(lathe([[0, 0], [0.06, 0], [0.075, 0.02], [0.08, 0.045], [0.06, 0.05], [0, 0.05]], 10), [1, 0.96, 0.88]), at(tx, ty + 0.04, t.z, 0, 0, 0).multiply(new Matrix4().makeScale(0.9, 1, (t.w + 0.05) / 0.16)))
      lac('ihai', 0.08, 0.05, t.w + 0.02, tx, ty + 0.115, t.z)
      const by = ty + 0.14
      if (t.box) {
        // The ancestors' box (繰出位牌): slips for each of the old dead stand in it, the front reads for them all.
        lac('ihai', 0.13, t.h, t.w, tx, by + t.h / 2, t.z, { r: 0.006 })
        B.glossy.put('ihai', card(t.w - 0.04, t.h - 0.05, ATLAS.ihai[t.i] as UV), at(tx - 0.0655, by + t.h / 2, t.z, -Math.PI / 2))
        lac('ihai', 0.17, 0.04, t.w + 0.05, tx, by + t.h + 0.02, t.z, { r: 0.01 })
        lac('ihai', 0.13, 0.03, t.w + 0.01, tx, by + t.h + 0.055, t.z, { r: 0.008 })
        B.gold.put('ihai', hue(new SphereGeometry(0.018, 8, 6), [1, 0.95, 0.8]), at(tx, by + t.h + 0.08, t.z))
        continue
      }
      lac('ihai', 0.035, t.h, t.w, tx, by + t.h / 2, t.z, { r: 0.004 })
      B.glossy.put('ihai', card(t.w - 0.02, t.h - 0.03, ATLAS.ihai[t.i] as UV), at(tx - 0.0181, by + t.h / 2, t.z, -Math.PI / 2))
      // The cap: a gilt cloud scrolled over the top.
      B.gold.put('ihai', hue(tube([new Vector3(0, 0, -t.w / 2 - 0.02), new Vector3(0, 0.035, -t.w / 4), new Vector3(0, 0.05, 0), new Vector3(0, 0.035, t.w / 4), new Vector3(0, 0, t.w / 2 + 0.02)], (u) => 0.022 - 0.008 * Math.abs(u - 0.5), 8), [1, 0.96, 0.86]), at(tx, by + t.h - 0.005, t.z))
    }
    // The register of the dead (過去帳) on its stand, in the middle of the second step, open at today.
    B.paper.put('kakocho', card(0.12, 0.17, ATLAS.kakocho), at(14.26, 1.36, ZC, -Math.PI / 2, 0, 0).multiply(new Matrix4().makeRotationX(-0.35)))
    lac('kakocho', 0.08, 0.09, 0.16, 14.3, 1.3, ZC)

    // The third step: rice in its brass cup on a stem, heaped as it is offered; tea in a lidded cup; the stands of offerings.
    const sy = 0.86
    const rx = 13.98
    B.brass.put('buppan', hue(lathe([[0, 0], [0.05, 0], [0.052, 0.01], [0.022, 0.025], [0.018, 0.07], [0.03, 0.085], [0.07, 0.1], [0.085, 0.14], [0.08, 0.145], [0.064, 0.105], [0, 0.1]], 22), [1.05, 0.96, 0.8]), at(rx, sy, ZC - 0.22))
    B.food.put('buppan', hue(lathe([[0, 0], [0.075, 0], [0.074, 0.02], [0.062, 0.06], [0.04, 0.085], [0.012, 0.095], [0, 0.096]], 18, 12), (p) => { const k = 0.93 + 0.07 * Math.sin(p.x * 900 + p.y * 700) * Math.sin(p.z * 800); return [0.98 * k, 0.97 * k, 0.94 * k] }), at(rx, sy + 0.137, ZC - 0.22))
    B.brass.put('chato', hue(lathe([[0, 0], [0.045, 0], [0.046, 0.008], [0.025, 0.02], [0.03, 0.03], [0.06, 0.06], [0.064, 0.11], [0.06, 0.112], [0.056, 0.065], [0, 0.06]], 22), [1.04, 0.95, 0.78]), at(rx, sy, ZC + 0.22))
    B.brass.put('chato', hue(lathe([[0, 0.05], [0.015, 0.05], [0.015, 0.035], [0.045, 0.03], [0.067, 0.006], [0.068, 0], [0, 0.002]], 22), [1.04, 0.95, 0.78]), at(rx, sy + 0.112, ZC + 0.22))
    // The offering stands (高坏), red lacquer: mandarins heaped on the left, white and pink sugar sweets on the right.
    for (const [z, what] of [[ZC - 0.72, 'mikan'], [ZC + 0.72, 'okashi']] as const) {
      const sx = 14.06
      B.lacquer.put('kumotsu', hue(lathe([[0, 0], [0.09, 0], [0.09, 0.012], [0.035, 0.03], [0.028, 0.12], [0.06, 0.135], [0.12, 0.15], [0.12, 0.165], [0, 0.165]], 24), [0.42, 0.08, 0.05]), at(sx, sy, z))
      if (what === 'mikan') {
        // Five, a pyramid: four on the stand, one on top, each its own.
        const spots = [[0.05, 0.05], [-0.05, 0.05], [0.05, -0.05], [-0.05, -0.05]]
        spots.forEach(([dx, dz], i) => B.food.put('kumotsu', mikan(r, 0.052 + r() * 0.006), at(sx + (dx as number), sy + 0.165 + 0.042, z + (dz as number), i)))
        B.food.put('kumotsu', mikan(r, 0.05), at(sx, sy + 0.165 + 0.115, z, 0.7))
      } else {
        for (let i = 0; i < 7; i++) {
          const a = i / 7 * Math.PI * 2; const d = i ? 0.06 : 0
          const pink = i % 3 === 1
          B.food.put('kumotsu', hue(lathe([[0, 0], [0.032, 0], [0.034, 0.012], [0.026, 0.03], [0, 0.034]], 12), pink ? [0.95, 0.72, 0.74] : [0.96, 0.95, 0.9]), at(sx + Math.cos(a) * d, sy + 0.165 + (i ? 0 : 0.03), z + Math.sin(a) * d))
        }
      }
    }

    // The lowest step: the five vessels, all brass. The incense bowl on three feet, its ash, one stick of incense burning (Soto stands one).
    const vx = 13.5
    B.brass.put('koro', hue(lathe([[0, 0.03], [0.07, 0.03], [0.1, 0.05], [0.115, 0.09], [0.11, 0.13], [0.095, 0.15], [0.1, 0.16], [0.094, 0.165], [0.086, 0.152], [0, 0.15]], 28, 20), [1.02, 0.92, 0.74]), at(vx, yU, ZC))
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.5; B.brass.put('koro', hue(lathe([[0, 0], [0.014, 0], [0.018, 0.02], [0.012, 0.04], [0, 0.04]], 8), [1, 0.9, 0.72]), at(vx + Math.cos(a) * 0.07, yU, ZC + Math.sin(a) * 0.07)) }
    const ash = new CircleGeometry(0.086, 20); ash.rotateX(-Math.PI / 2)
    B.food.put('koro', hue(ash, (p) => { const k = 0.78 + 0.12 * Math.sin(p.x * 140) * Math.sin(p.z * 120); return [k, k * 0.98, k * 0.95] }), at(vx, yU + 0.15, ZC))
    // The stubs of earlier sticks, burnt down to the ash.
    for (let i = 0; i < 4; i++) { B.food.put('koro', hue(new CylinderGeometry(0.0035, 0.0035, 0.02 + r() * 0.02, 5), [0.24, 0.26, 0.2]), at(vx + rand(r, -0.05, 0.05), yU + 0.16, ZC + rand(r, -0.05, 0.05))) }
    const stickTop = yU + 0.15 + 0.22
    B.food.put('senko', hue(new CylinderGeometry(0.0038, 0.0038, 0.22, 6), [0.26, 0.32, 0.2]), at(vx + 0.01, yU + 0.15 + 0.11, ZC - 0.01, 0, 0, 0.04))
    B.food.put('senko', hue(new SphereGeometry(0.006, 6, 4), [0.55, 0.52, 0.48]), at(vx + 0.006, stickTop, ZC - 0.01))
    sticks.push(new Vector3(vx + 0.005, stickTop + 0.005, ZC - 0.01))
    // Candlesticks, a pair: a stepped foot, a stem with knops, a drip pan, a spike; white candles burned to different heights, the wax run down.
    for (const [s, left] of [[-1, 0.13], [1, 0.09]] as const) {
      const z = ZC + s * 0.45
      B.brass.put('shokudai', hue(lathe([[0, 0], [0.065, 0], [0.068, 0.012], [0.04, 0.03], [0.022, 0.05], [0.016, 0.12], [0.026, 0.135], [0.016, 0.15], [0.014, 0.24], [0.06, 0.255], [0.064, 0.268], [0.02, 0.27], [0, 0.27]], 22), [1.04, 0.93, 0.74]), at(vx, yU, z))
      const cy = yU + 0.27
      const candle = lathe([[0, 0], [0.019, 0], [0.019, left - 0.012], [0.016, left - 0.004], [0.006, left], [0, left]], 14)
      B.food.put('shokudai', hue(candle, [0.97, 0.95, 0.9]), at(vx, cy, z))
      // A run of wax down its side, and the black wick.
      B.food.put('shokudai', hue(tube([new Vector3(0.017, left - 0.005, 0), new Vector3(0.02, left * 0.6, 0.004), new Vector3(0.021, left * 0.25, 0.002), new Vector3(0.024, 0.004, 0.006)], (u) => 0.005 + u * 0.003, 5), [0.96, 0.94, 0.88]), at(vx, cy, z, s * 1.2))
      B.food.put('shokudai', hue(new CylinderGeometry(0.0018, 0.002, 0.014, 4), [0.1, 0.08, 0.07]), at(vx, cy + left + 0.006, z))
      flames.push(new Vector3(vx, cy + left + 0.012, z))
    }
    // Flower vases, a pair, each with chrysanthemums, white and yellow, among their leaves.
    for (const s of [-1, 1]) {
      const z = ZC + s * 0.95
      B.brass.put('kebyo', hue(lathe([[0, 0], [0.06, 0], [0.065, 0.015], [0.05, 0.04], [0.06, 0.1], [0.07, 0.16], [0.055, 0.25], [0.035, 0.3], [0.04, 0.34], [0.06, 0.38], [0.055, 0.385], [0.03, 0.35], [0, 0.35]], 22, 30), [1.03, 0.92, 0.72]), at(vx + 0.02, yU, z))
      chrysanthemums(B.food, r, new Vector3(vx + 0.02, yU + 0.37, z), s)
    }
  }

  flames.forEach((p, i) => ALTAR_LIGHT.pos.value[i]?.copy(p).add(new Vector3(0, 0.03, 0)))
  // Contact shade under what stands on the steps.
  for (const [x, y, z, w, a] of [
    [13.98, 0.86, ZC - 0.22, 0.2, 0.5], [13.98, 0.86, ZC + 0.22, 0.2, 0.5], [14.06, 0.86, ZC - 0.72, 0.3, 0.5], [14.06, 0.86, ZC + 0.72, 0.3, 0.5],
    [13.5, yU, ZC, 0.34, 0.55], [13.5, yU, ZC - 0.45, 0.2, 0.5], [13.5, yU, ZC + 0.45, 0.2, 0.5], [13.52, yU, ZC - 0.95, 0.2, 0.5], [13.52, yU, ZC + 0.95, 0.2, 0.5],
    [14.6, 1.59, ZC, 0.4, 0.45]
  ] as const) { shades.flat(x, y + 0.003, z, w, w, a, 'round') }
  for (const z of [ZC + 0.98, ZC + 0.72, ZC - 0.72, ZC - 0.98]) { shades.flat(14.5, 1.263, z, 0.24, 0.3, 0.5) }

  yield
  // ------------------------------------------------------------ the sutra desk, the bell, the wooden fish, the cushion
  {
    const kx = DESK.x; const kz = DESK.z; const top = Y + DESK.h
    const KD = 'kyozukue'
    // The top, its ends turned up into scrolls (筆返し); two end panels for legs, cut away below; a rail low between them.
    lac(KD, DESK.d, 0.045, DESK.w, kx, top - 0.0225, kz, { r: 0.01 })
    for (const s of [-1, 1]) {
      B.lacquer.put(KD, hue(tube([new Vector3(-DESK.d / 2, 0, 0), new Vector3(DESK.d / 2, 0, 0)], () => 0.028, 10), black), at(kx, top + 0.005, kz + s * (DESK.w / 2 - 0.02)))
      lac(KD, DESK.d - 0.1, DESK.h - 0.06, 0.05, kx, Y + (DESK.h - 0.06) / 2, kz + s * (DESK.w / 2 - 0.14), { r: 0.008 })
      lac(KD, DESK.d - 0.04, 0.06, 0.09, kx, Y + 0.03, kz + s * (DESK.w / 2 - 0.14), { r: 0.012 })
    }
    lac(KD, 0.04, 0.05, DESK.w - 0.3, kx + DESK.d / 2 - 0.12, Y + 0.18, kz)
    shades.flat(kx, Y + 0.004, kz, DESK.d + 0.4, DESK.w + 0.3, 0.45)
    // The bell on the right: a bronze bowl on its stand of black lacquer, on its red cushion, the striker laid beside.
    const bz = kz + 0.45; const bx = kx - 0.04
    B.lacquer.put('rin', hue(lathe([[0, 0], [0.13, 0], [0.13, 0.03], [0.11, 0.045], [0, 0.045]], 6), black), at(bx, top, bz, Math.PI / 6))
    {
      const p = kit.pad.body.clone()
      p.scale(0.17, 0.8, 0.17)
      B.velvet.put('rin', hue(p, [0.62, 0.12, 0.1]), at(bx, top + 0.045, bz, 0.2))
    }
    const rinY = top + 0.045 + 0.08
    B.brass.put('rin', hue(lathe([[0, 0], [0.04, 0.002], [0.07, 0.02], [0.09, 0.06], [0.098, 0.1], [0.1, 0.13], [0.095, 0.132], [0.092, 0.1], [0.084, 0.06], [0.064, 0.026], [0.035, 0.012], [0, 0.01]], 32, 30), (p) => p.y > 0.12 ? [1.1, 1.0, 0.82] : [0.66, 0.5, 0.34]), at(bx, rinY, bz))
    B.wood.put('rin', hue(tube([new Vector3(0, 0, 0), new Vector3(0, 0.004, 0.26)], (u) => 0.009 - u * 0.002, 6), [0.5, 0.36, 0.26]), at(bx - 0.2, top + 0.01, bz - 0.12, 0.3))
    B.velvet.put('rin', hue(new SphereGeometry(0.018, 8, 6), [0.82, 0.78, 0.7]), at(bx - 0.2 + Math.sin(0.3) * 0.26, top + 0.014, bz - 0.12 + Math.cos(0.3) * 0.26))
    // The sutra book on the middle, open, on a small folding stand; the prayer beads laid in a loop.
    B.paper.put('kyohon', card(0.34, 0.17, ATLAS.kyohon), at(kx + 0.02, top + 0.08, kz - 0.06, -Math.PI / 2).multiply(new Matrix4().makeRotationX(-0.7)))
    lac('kyohon', 0.1, 0.02, 0.36, kx + 0.07, top + 0.01, kz - 0.06, { r: 0.004 })
    lac('kyohon', 0.015, 0.14, 0.3, kx + 0.08, top + 0.07, kz - 0.06, { r: 0.004, ry: 0 })
    {
      const beads: Vector3[] = []
      for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2; beads.push(new Vector3(Math.cos(a) * 0.09 * (1 + 0.25 * Math.sin(a * 2)), 0.008, Math.sin(a) * 0.07)) }
      beads.forEach((p, i) => { if (i < 40) { B.food.put('juzu', hue(new SphereGeometry(0.0085, 6, 4), [0.3, 0.17, 0.12]), at(kx - 0.24 + p.x, top + p.y, kz - 0.32 + p.z)) } })
      B.velvet.put('juzu', hue(lathe([[0, 0], [0.006, 0], [0.012, 0.05], [0.014, 0.08], [0, 0.082]], 8), [0.42, 0.2, 0.5]), at(kx - 0.3, top + 0.008, kz - 0.4, 0.4, Math.PI / 2 - 0.05))
    }
    // The box of incense with its lid off beside it, the matches, the tin for spent matches.
    B.paper.put('butsugu', card(0.16, 0.08, ATLAS.senko), at(kx - 0.06, top + 0.031, kz - 0.56, 0, -Math.PI / 2))
    B.wood.put('butsugu', hue(eased(0.16, 0.03, 0.08, { r: 0.003 }), [0.32, 0.18, 0.34]), at(kx - 0.06, top + 0.015, kz - 0.56))
    B.wood.put('butsugu', hue(eased(0.17, 0.012, 0.09, { r: 0.003 }), [0.3, 0.16, 0.32]), at(kx + 0.16, top + 0.006, kz - 0.58, 0.25))
    for (let i = 0; i < 6; i++) { B.food.put('butsugu', hue(new CylinderGeometry(0.0035, 0.0035, 0.13, 5), [0.26, 0.32, 0.2]), at(kx - 0.06 + rand(r, -0.05, 0.05), top + 0.033, kz - 0.56 + rand(r, -0.02, 0.02), 0, 0, Math.PI / 2 + rand(r, -0.05, 0.05))) }
    B.paper.put('butsugu', card(0.1, 0.05, ATLAS.match), at(kx + 0.18, top + 0.017, kz - 0.36, 0.3, -Math.PI / 2))
    B.wood.put('butsugu', hue(eased(0.1, 0.016, 0.05, { r: 0.002 }), [0.7, 0.22, 0.18]), at(kx + 0.18, top + 0.008, kz - 0.36, 0.3))
    B.brass.put('butsugu', hue(lathe([[0, 0], [0.035, 0], [0.036, 0.04], [0.03, 0.042], [0.03, 0.006], [0, 0.006]], 16), [0.85, 0.75, 0.6]), at(kx + 0.22, top, kz - 0.18))
    B.food.put('butsugu', hue(new CylinderGeometry(0.0015, 0.0015, 0.04, 3), [0.12, 0.1, 0.09]), at(kx + 0.22, top + 0.03, kz - 0.18, 0, 0.4, 0.2))
    shades.flat(bx, top + 0.003, bz, 0.4, 0.4, 0.4, 'round')

    // The wooden fish (木魚) on its own cushion on the mats to the left, its striker on it: camphor, lacquered red-brown, its mouth a slot.
    {
      const p = kit.pad.body.clone(); p.scale(0.42, 0.9, 0.42)
      B.velvet.put('mokugyo', hue(p, [0.36, 0.18, 0.34]), at(FISH.x, Y, FISH.z, 0.15))
      const body = new SphereGeometry(0.2, 22, 16)
      const pp = body.getAttribute('position')
      for (let i = 0; i < pp.count; i++) {
        const x = pp.getX(i); const y = pp.getY(i); const z = pp.getZ(i)
        // Flattened, its slot cut across the front, its two fish curled round the top as low relief.
        const slot = Math.exp(-((y + 0.01) * (y + 0.01)) / 0.0006) * Math.max(0, -x / 0.2)
        const scales = 0.006 * Math.sin(z * 60 + y * 40) * Math.max(0, y / 0.2)
        const k = 1 - 0.18 * slot + scales
        pp.setXYZ(i, x * k * 1.05, y * (y < 0 ? 0.7 : 0.88) * k, z * k)
      }
      body.computeVertexNormals()
      B.food.put('mokugyo', hue(body, (q) => { const d = Math.exp(-((q.y + 0.01) ** 2) / 0.0008) * Math.max(0, -q.x / 0.2); return [0.48 - 0.3 * d, 0.2 - 0.12 * d, 0.12 - 0.08 * d] }), at(FISH.x, Y + 0.18, FISH.z, -0.1))
      B.food.put('mokugyo', hue(tube([new Vector3(0, 0, 0), new Vector3(0.02, 0.01, 0.3)], () => 0.01, 6), [0.5, 0.36, 0.26]), at(FISH.x + 0.18, Y + 0.08, FISH.z + 0.08, 0.5))
      B.velvet.put('mokugyo', hue(new SphereGeometry(0.035, 10, 8), [0.24, 0.2, 0.2]), at(FISH.x + 0.18 + 0.15, Y + 0.09, FISH.z + 0.08 + 0.26))
      shades.flat(FISH.x, Y + 0.004, FISH.z, 0.9, 0.9, 0.5, 'round')
    }

    // The cushion before the desk, a deep purple, sat in this morning.
    {
      const b = kit.pad.body.clone()
      const p = b.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const px = p.getX(i); const pz = p.getZ(i); const y = p.getY(i)
        const d = Math.exp(-((px - 0.05) * (px - 0.05) / 0.14 + (pz * pz) / 0.1))
        p.setY(i, y * (1 - 0.45 * d)); p.setX(i, px * (1 + 0.03 * (1 - d))); p.setZ(i, pz * (1 + 0.03 * (1 - d)))
      }
      b.computeVertexNormals()
      b.scale(1.06, 1.05, 1.06)
      B.velvet.put('zabuton', hue(b, [0.3, 0.16, 0.32]), at(SEAT.x, Y, SEAT.z, Math.PI / 2 + 0.06))
      B.velvet.put('zabuton', hue(kit.pad.trim.clone().scale(1.06, 1.05, 1.06), [0.6, 0.48, 0.24]), at(SEAT.x, Y, SEAT.z, Math.PI / 2 + 0.06))
      shades.flat(SEAT.x, Y + 0.004, SEAT.z, 1.8, 1.8, 0.45, 'rect', 0.06)
    }
  }

  yield
  // ------------------------------------------------------------ the cupboards beside it: low (地袋) and high (天袋)
  {
    const cz0 = -27.27; const cz1 = REC.east - 0.07; const cxf = 13.06; const cxb = 14.86
    const cw = cz1 - cz0; const czc = (cz0 + cz1) / 2
    const cupboard = (info: string, y0: number, y1: number) => {
      // The carcass of keyaki; a top board a little proud; two small sliding doors of gold-flecked paper in black lacquer frames, round brass pulls.
      B.wood.put(info, hue(eased(cxb - cxf, y1 - y0, cw, { r: 0.006 }), [0.62, 0.46, 0.34]), at((cxf + cxb) / 2, (y0 + y1) / 2, czc))
      B.wood.put(info, hue(eased(cxb - cxf + 0.05, 0.05, cw + 0.02, { r: 0.008 }), [0.7, 0.52, 0.38]), at((cxf + cxb) / 2 - 0.025, y1 - 0.025, czc))
      B.wood.put(info, hue(eased(cxb - cxf + 0.03, 0.04, cw + 0.01, { r: 0.006 }), [0.58, 0.42, 0.3]), at((cxf + cxb) / 2 - 0.015, y0 + 0.02, czc))
      const dw = cw / 2 + 0.02; const dh = y1 - y0 - 0.1
      for (const k of [0, 1]) {
        const dz = cz0 + dw / 2 + k * (cw - dw); const dx = cxf - 0.02 - (k ? 0.03 : 0)
        B.paper.put(info, card(dw - 0.06, dh - 0.06, ATLAS.fusuma), at(dx - 0.012, y0 + 0.05 + dh / 2, dz, -Math.PI / 2))
        for (const [w, h, y, z] of [[dw, 0.03, y0 + 0.065, dz], [dw, 0.03, y0 + 0.035 + dh, dz], [0.03, dh, y0 + 0.05 + dh / 2, dz - dw / 2 + 0.015], [0.03, dh, y0 + 0.05 + dh / 2, dz + dw / 2 - 0.015]] as const) {
          lac(info, 0.025, h, w, dx, y, z, { r: 0.004, col: [0.06, 0.045, 0.04] })
        }
        B.brass.put(info, hue(new CylinderGeometry(0.03, 0.03, 0.008, 14), [0.9, 0.8, 0.6]), at(dx - 0.016, y0 + 0.05 + dh / 2, dz + (k ? -1 : 1) * (dw / 2 - 0.1), 0, 0, Math.PI / 2))
      }
    }
    cupboard('jibukuro', Y, 0.18)
    cupboard('tenbukuro', 2.95, REC.lintel - 0.02)
    // On the low cupboard: what the altar is kept with. Spare candles, incense, the sweets given at the last visit, the sutra books.
    const ty = 0.18
    B.paper.put('butsugu', card(0.32, 0.16, ATLAS.rosoku), at(13.4, ty + 0.081, -26.9, 0, -Math.PI / 2))
    B.wood.put('butsugu', hue(eased(0.32, 0.08, 0.16, { r: 0.003 }), [0.95, 0.93, 0.88]), at(13.4, ty + 0.04, -26.9))
    B.paper.put('osonae', card(0.6, 0.3, ATLAS.okashi), at(13.55, ty + 0.141, -26.15, 0.08, -Math.PI / 2))
    B.wood.put('osonae', hue(eased(0.6, 0.14, 0.3, { r: 0.004 }), [0.92, 0.9, 0.86]), at(13.55, ty + 0.07, -26.15, 0.08))
    for (let i = 0; i < 3; i++) {
      B.wood.put('kyohon', hue(eased(0.4, 0.04, 0.16, { r: 0.004 }), i === 1 ? [0.3, 0.22, 0.4] : [0.22, 0.2, 0.3]), at(14.4, ty + 0.02 + i * 0.041, -25.65, 0.05 * (i - 1)))
    }
    B.paper.put('butsugu', card(0.2, 0.1, ATLAS.senko), at(14.4, ty + 0.032, -26.6, 0.4, -Math.PI / 2))
    B.wood.put('butsugu', hue(eased(0.2, 0.03, 0.1, { r: 0.003 }), [0.32, 0.18, 0.34]), at(14.4, ty + 0.015, -26.6, 0.4))
    shades.flat(13.95, Y + 0.004, czc, cxb - cxf + 0.4, cw + 0.2, 0.4)
  }

  yield
  // ------------------------------------------------------------ the photographs of the dead on the east wall's head rail
  {
    const wallZ = -27.5; const rail = 3.92; const tilt = 0.2
    const FW = 0.92; const FH = 1.12
    const xs = [5.95, 7.1, 8.25, 9.4]
    xs.forEach((x, i) => {
      // The frame stands on the rail's top, its foot against the rail's face, leaning forward on its cord.
      const m = at(x, rail, wallZ + 0.235, 0, tilt).multiply(at(0, FH / 2, 0))
      const frame = (w: number, h: number, px: number, py: number) => B.lacquer.put('iei', hue(eased(w, h, 0.05, { r: 0.006 }), [0.04, 0.034, 0.03]), m.clone().multiply(at(px, py, 0)))
      frame(FW, 0.08, 0, FH / 2 - 0.04); frame(FW, 0.08, 0, -FH / 2 + 0.04)
      frame(0.08, FH - 0.16, -FW / 2 + 0.04, 0); frame(0.08, FH - 0.16, FW / 2 - 0.04, 0)
      B.lacquer.put('iei', hue(new PlaneGeometry(FW - 0.1, FH - 0.1), [0.05, 0.045, 0.04]), m.clone().multiply(at(0, 0, -0.02, Math.PI)))
      // A thin gilt fillet inside the frame.
      for (const [w, h, px, py] of [[FW - 0.16, 0.012, 0, FH / 2 - 0.085], [FW - 0.16, 0.012, 0, -FH / 2 + 0.085], [0.012, FH - 0.18, -FW / 2 + 0.085, 0], [0.012, FH - 0.18, FW / 2 - 0.085, 0]] as const) {
        B.brass.put('iei', hue(eased(w, h, 0.02, { lod: 'far' }), [1.05, 0.95, 0.75]), m.clone().multiply(at(px, py, 0.012)))
      }
      // The photograph under its glass: one face, glossy.
      B.glossy.put('iei', card(FW - 0.16, FH - 0.16, ATLAS.iei[i] as UV), m.clone().multiply(at(0, 0, 0.01)))
      // The cord from the frame's top corners up to a hook in the rail.
      const topL = new Vector3(-FW / 2 + 0.1, FH / 2, -0.02).applyMatrix4(m); const topR = new Vector3(FW / 2 - 0.1, FH / 2, -0.02).applyMatrix4(m)
      const hook = new Vector3(x, rail + FH - 0.06, wallZ + 0.09)
      for (const t of [topL, topR]) { B.lacquer.put('iei', hue(tube([t, t.clone().lerp(hook, 0.5).add(new Vector3(0, -0.015, 0)), hook], () => 0.003, 4), [0.12, 0.1, 0.08]), undefined) }
      B.brass.put('iei', hue(new CylinderGeometry(0.008, 0.008, 0.05, 6), [0.6, 0.55, 0.5]), at(x, hook.y, wallZ + 0.1, 0, Math.PI / 2 - 0.3))
    })
    shades.upright(7.67, rail + 0.6, wallZ + 0.075, 5, 1.4, 0.18, 0)
  }

  yield
  // ------------------------------------------------------------ contact shade: the altar, the recess
  shades.flat(13.95, Y + 0.004, ZC, D + 0.5, W + 0.5, 0.6)
  shades.flat(12.9, Y + 0.004, ZC, 0.8, W, 0.3)

  yield
  // ------------------------------------------------------------ build the bins
  const mesh = (geo: BufferGeometry, mat: Material, info: string, cast = false) => {
    const m = new Mesh(keep(geo), mat)
    m.userData.info = info; m.castShadow = cast; m.receiveShadow = true
    g.add(m)
    return m
  }
  mesh(B.lacquer.build(), lacquer, K, true)
  // The gold inside is lit from the front: darker toward the back, under the carved band and into the corners, brown-gold in the shade.
  const goldGeo = B.gold.build()
  {
    const p = goldGeo.getAttribute('position'); const c = goldGeo.getAttribute('color')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i)
      if (x < fx + 0.1 || x > BD.x1 || z < BD.z0 || z > BD.z1 || y < yU - 0.01 || y > IN.y1 + 0.01) { continue }
      const deep = (x - fx) / (xb - fx)
      const under = Math.max(0, Math.min(1, (y - 2.3) / (IN.y1 - 2.3)))
      const side = Math.exp(-Math.min(z - IN.z0, IN.z1 - z) / 0.18)
      const k = (1 - 0.38 * deep) * (1 - 0.3 * under) * (1 - 0.25 * side)
      c.setXYZ(i, c.getX(i) * k, c.getY(i) * k * 0.97, c.getZ(i) * k * 0.92)
    }
  }
  const goldMesh = mesh(goldGeo, gold, K)
  mesh(B.brass.build(), brass, 'butsugu')
  mesh(B.glossy.build(), glossy, 'iei')
  mesh(B.paper.build(), paper, 'butsugu')
  mesh(B.food.build(), food, 'kumotsu')
  mesh(B.wood.build(), wood, 'jibukuro', true)
  mesh(B.velvet.build(), velvet, 'zabuton')
  shades.build(g, kit)
  void goldMesh

  yield
  // ------------------------------------------------------------ light: the candles, the lamps, and their glow
  const glowTex = keep(glowTexture())
  // Pools of their light, added: on the altar's gold inside, the boards and mats before it, the ceiling over it, the walls either side.
  const poolMat = keep(new MeshBasicMaterial({ map: glowTex, color: '#ffffff', vertexColors: true, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))
  const pools = new Bin()
  const pool = (w: number, h: number, m: Matrix4, c: RGB) => pools.put('kinbutsudan', hue(new PlaneGeometry(w, h), c), m)
  const warm: RGB = [1.0, 0.56, 0.22]
  const k = (s: number): RGB => [warm[0] * s, warm[1] * s, warm[2] * s]
  pool(2.6, 2.6, at(xb - 0.04, 1.6, ZC, -Math.PI / 2), k(0.55))
  pool(1.6, 1.4, at(13.72, 0.87, ZC, 0, -Math.PI / 2), k(0.5))
  pool(1.6, 1.0, at(13.55, IN.y1 - 0.03, ZC, 0, Math.PI / 2), k(0.45))
  pool(5.0, 5.0, at(12.2, Y + 0.012, ZC, 0, -Math.PI / 2), k(0.32))
  pool(9.5, 8.5, at(10.0, Y + 0.014, ZC - 0.5, 0, -Math.PI / 2), k(0.12))
  pool(4.4, 2.2, at(REC.x - 0.105, 4.5, ZC, -Math.PI / 2), k(0.2))
  pool(6.0, 6.0, at(11.6, CEIL - 0.02, ZC, 0, Math.PI / 2), k(0.16))
  for (const [z, f] of [[REC.east + 0.055, 1], [REC.west - 0.055, -1]] as const) { pool(2.4, 3.6, at(13.1, 1.3, z, f > 0 ? 0 : Math.PI), k(0.22)) }
  pool(6.5, 3.2, at(7.7, 3.2, -27.42, 0), k(0.08))
  const poolMesh = mesh(pools.build(), poolMat, 'kinbutsudan')
  poolMesh.receiveShadow = false; poolMesh.renderOrder = 2; poolMesh.raycast = () => {}
  poolMesh.visible = false

  // The flames: each a small teardrop, white at the heart, orange at the edge, blue at the foot; a halo round each.
  const flameMat = keep(new MeshBasicMaterial({ color: '#ffffff', vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false }))
  const flameGeo = keep(hue(lathe([[0, 0], [0.006, 0.004], [0.011, 0.016], [0.012, 0.03], [0.009, 0.046], [0.004, 0.06], [0, 0.07]], 12, 16), (p) => {
    const t = p.y / 0.07; const core = Math.max(0, 1 - p.x / 0.008) * (1 - t)
    return t < 0.12 ? [0.25, 0.35, 0.9] : [1.0, 0.62 + 0.3 * core, 0.22 + 0.5 * core]
  }))
  const haloMat = keep(new SpriteMaterial({ map: glowTex, color: '#ffa64a', transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false }))
  const lit: Array<{ flame: Mesh, halo: Sprite, seed: number }> = flames.map((p, i) => {
    const flame = new Mesh(flameGeo, flameMat)
    flame.position.copy(p); flame.userData.info = 'shokudai'; flame.raycast = () => {}
    const halo = new Sprite(haloMat)
    halo.position.copy(p).add(new Vector3(0, 0.03, 0)); halo.scale.setScalar(0.32); halo.raycast = () => {}
    halo.userData.info = 'shokudai'
    flame.visible = halo.visible = false
    g.add(flame, halo)
    return { flame, halo, seed: i * 1.7 + 0.3 }
  })

  yield
  // ------------------------------------------------------------ the incense smoke: one ribbon, turned to face the eye, curling as it rises
  const smoke = incense(kit, sticks[0] as Vector3)
  g.add(smoke.mesh)
  let night = -1
  smoke.mesh.onBeforeRender = () => {
    const t = performance.now() / 1000
    smoke.time.value = t
    // The kitchen's lamp goes on as the light goes (light.ts): that is the hour the altar's lamps and candles are lit.
    const n = kitchenLamp.on
    if (Math.abs(n - night) > 0.01) {
      night = n
      gold.emissiveIntensity = 0.06 * n
      lampGlass.emissiveIntensity = 0.02 + 2.4 * n
      poolMat.opacity = n
      poolMesh.visible = n > 0.02
      smoke.light(n)
      for (const l of lit) { l.flame.visible = l.halo.visible = n > 0.3 }
    }
    ALTAR_LIGHT.n.value = n * (1 + 0.04 * Math.sin(t * 9.1) + 0.03 * Math.sin(t * 23.7))
    if (n > 0.3) {
      // A candle's flame never rests: it leans and stretches with the air, and its halo breathes with it.
      for (const l of lit) {
        const f = 1 + 0.12 * Math.sin(t * 9.1 + l.seed) + 0.07 * Math.sin(t * 23.7 + l.seed * 3) + 0.05 * Math.sin(t * 2.3 + l.seed)
        l.flame.scale.set(1 / Math.sqrt(f), f, 1 / Math.sqrt(f))
        l.flame.rotation.z = 0.05 * Math.sin(t * 1.7 + l.seed); l.flame.rotation.x = 0.04 * Math.sin(t * 2.1 + l.seed * 2)
        haloMat.opacity = 0.5 + 0.06 * Math.sin(t * 7.3)
        l.halo.scale.setScalar(0.3 * (0.94 + 0.06 * f))
      }
    }
  }
}

/** A mandarin: a sphere a little flattened, its skin pitted, the stalk end darker; radius `R`. */
function mikan (r: Rng, R: number): BufferGeometry {
  const s = new SphereGeometry(R, 16, 12)
  const p = s.getAttribute('position')
  const ph = r() * 6
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i)
    const k = 1 + 0.025 * Math.sin(Math.atan2(z, x) * 5 + ph) * (1 - Math.abs(y / R))
    p.setXYZ(i, x * k, y * 0.84, z * k)
  }
  s.computeVertexNormals()
  const tone = 0.92 + r() * 0.1
  return hue(s, (q) => {
    const top = Math.max(0, q.y / (R * 0.84))
    const g = top > 0.94 ? 0.5 : 1
    return [1.0 * tone * g, (0.42 + 0.05 * top) * tone * g, 0.03 * g]
  })
}

/**
 * Flowers for one vase (仏花), from `p` (the vase's mouth): a diamond of
 * stems, tallest in the middle, round heads of chrysanthemum of many petals
 * in rings, their lobed leaves thick along the stems and bunched at the
 * mouth; white in one vase and yellow in the other, as a pair is dressed,
 * with a sprig of purple statice.
 */
function chrysanthemums (bin: Bin, r: Rng, p: Vector3, side: number) {
  const heads = 5
  const leafGeo = (w: number, h: number) => {
    const lf = new PlaneGeometry(w, h, 2, 4)
    const lp = lf.getAttribute('position')
    for (let q = 0; q < lp.count; q++) {
      const y = lp.getY(q) / h + 0.5; const x = lp.getX(q)
      const lobe = 1 + 0.35 * Math.sin(y * Math.PI * 3)
      lp.setXYZ(q, x * Math.sin(Math.PI * Math.min(1, y * 1.1)) * lobe, y * h, -Math.abs(x) * 0.5 + y * y * h * 0.3)
    }
    lf.computeVertexNormals()
    return lf
  }
  for (let i = 0; i < heads + 3; i++) {
    const extra = i >= heads
    const u = extra ? rand(r, -1, 1) : i / (heads - 1) * 2 - 1
    const h = extra ? rand(r, 0.18, 0.28) : 0.44 - Math.abs(u) * 0.16 + rand(r, -0.03, 0.03)
    const dir = new Vector3(-0.2 + rand(r, -0.06, 0.06), 1, u * 0.42 + side * 0.08).normalize()
    const end = p.clone().addScaledVector(dir, h)
    const mid = p.clone().addScaledVector(dir, h * 0.5).add(new Vector3(rand(r, -0.015, 0.015), 0, rand(r, -0.02, 0.02)))
    bin.put('kiku', hue(tube([p.clone(), mid, end], () => 0.004, 5), [0.22, 0.34, 0.15]))
    // Leaves along it, more toward the foot.
    const nl = extra ? 4 : 5
    for (let j = 0; j < nl; j++) {
      const t = 0.1 + j * 0.75 / nl + rand(r, -0.03, 0.03)
      const a0 = p.clone().lerp(end, t)
      const s = 1 - t * 0.4
      bin.put('kiku', hue(leafGeo(0.075 * s, 0.11 * s), [0.14 + r() * 0.04, 0.27 + r() * 0.05, 0.11]), at(a0.x, a0.y, a0.z, rand(r, 0, Math.PI * 2), rand(r, 0.6, 1.2)))
    }
    if (extra) {
      if (i === heads) {
        // Statice: a spray of small purple papery heads.
        for (let k = 0; k < 9; k++) { bin.put('kiku', hue(new SphereGeometry(0.011, 5, 4), [0.42, 0.3, 0.62]), at(end.x + rand(r, -0.03, 0.03), end.y + rand(r, 0, 0.05), end.z + rand(r, -0.03, 0.03))) }
      }
      continue
    }
    // The head: rings of petals, the outer flat and spreading, the inner cupped over a green-tinged heart.
    const col: RGB = side < 0 ? [0.95, 0.94, 0.88] : [0.98, 0.76, 0.16]
    const R = rand(r, 0.06, 0.075)
    const petal = new PlaneGeometry(0.024, R, 1, 2)
    petal.translate(0, R / 2, 0)
    const pp = petal.getAttribute('position')
    for (let q = 0; q < pp.count; q++) { const y = pp.getY(q) / R; pp.setZ(q, -y * y * 0.012); pp.setX(q, pp.getX(q) * (1 - 0.5 * Math.abs(y - 0.6))) }
    petal.computeVertexNormals()
    // lookAt turns +z away from the target: aim at the ground behind, so the flower faces up and out to the room.
    const face = new Matrix4().lookAt(new Vector3(0, 0, 0), new Vector3(0.5, -1, 0).normalize(), new Vector3(1, 0, 0))
    for (let ring = 0; ring < 5; ring++) {
      const n = 13 + ring * 2
      for (let q = 0; q < n; q++) {
        const a = (q + ring * 0.41) / n * Math.PI * 2
        const up = 0.12 + ring * 0.3
        const pc = petal.clone().scale(1, 1 - ring * 0.16, 1)
        const shade = 1 - ring * 0.05
        const m = at(end.x, end.y, end.z).multiply(face).multiply(new Matrix4().makeRotationZ(a)).multiply(new Matrix4().makeRotationX(up)).multiply(new Matrix4().makeTranslation(0, 0, ring * 0.004))
        bin.put('kiku', hue(pc, [col[0] * shade, col[1] * shade, col[2] * shade]), m)
      }
    }
    petal.dispose()
    const heart = new Vector3(0, 0, 0.012).applyMatrix4(face)
    bin.put('kiku', hue(new SphereGeometry(R * 0.22, 8, 6), [col[0] * 0.8, col[1] * 0.82, col[2] * 0.55]), at(end.x + heart.x, end.y + heart.y, end.z + heart.z))
  }
}

/**
 * One thread of incense smoke from the tip of the stick: a ribbon of rows up
 * its length, each row's two edges pushed apart across the eye in the vertex
 * shader, so it reads from every side. It rises straight for a hand's width,
 * then wavers and curls, widens and thins to nothing a forearm up. Lit as
 * the room is lit (a Lambert material, its shading left as three makes it).
 */
function incense (kit: HouseKit, tip: Vector3) {
  const N = 72; const L = 1.25
  const pos: number[] = []; const uv: number[] = []; const nor: number[] = []; const idx: number[] = []
  for (let i = 0; i <= N; i++) {
    const t = i / N
    for (const s of [0, 1]) { pos.push(tip.x, tip.y + t * L, tip.z); uv.push(s, t); nor.push(-1, 0, 0) }
    if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2) }
  }
  const geo = kit.keep(new BufferGeometry())
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  geo.setIndex(idx)
  const time = { value: 0 }
  const mat = kit.keep(new MeshLambertMaterial({ color: '#b4bcc8', emissive: new Color('#1a1c20'), transparent: true, depthWrite: false, side: DoubleSide }))
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSmokeT = time
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uSmokeT;\nvarying vec2 vSmoke;')
      .replace('#include <begin_vertex>', /* glsl */`
        vec3 transformed = vec3( position );
        {
          float t = uv.y; float T = uSmokeT;
          float rise = t * ${L.toFixed(3)};
          // Laminar for the first part, then it breaks into curls that travel up.
          float turb = smoothstep( 0.12, 0.5, t );
          vec2 off = vec2(
            sin( rise * 7.0 - T * 1.4 ) * 0.012 * t + sin( rise * 17.0 - T * 2.3 + 1.3 ) * 0.03 * turb * t + sin( rise * 31.0 - T * 3.1 ) * 0.012 * turb,
            cos( rise * 6.0 - T * 1.1 + 0.7 ) * 0.014 * t + sin( rise * 15.0 - T * 1.9 + 2.1 ) * 0.035 * turb * t + cos( rise * 27.0 - T * 2.7 ) * 0.012 * turb );
          // The room's air drifts it slowly one way and back.
          off += vec2( sin( T * 0.21 ) * 0.09, cos( T * 0.17 + 1.0 ) * 0.07 ) * t * t;
          transformed.x += off.x; transformed.z += off.y;
          vSmoke = vec2( uv.x * 2.0 - 1.0, t );
        }`)
      .replace('#include <project_vertex>', /* glsl */`
        #include <project_vertex>
        {
          float t = uv.y;
          float w = 0.003 + 0.06 * pow( t, 1.3 ) + 0.02 * smoothstep( 0.2, 0.7, t ) * ( 0.5 + 0.5 * sin( t * 23.0 - uSmokeT * 2.0 ) );
          mvPosition.x += ( uv.x * 2.0 - 1.0 ) * w;
          gl_Position = projectionMatrix * mvPosition;
        }`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSmokeT;\nvarying vec2 vSmoke;')
      .replace('#include <alphatest_fragment>', /* glsl */`
        {
          float s = vSmoke.x; float t = vSmoke.y;
          float across = exp( - s * s * mix( 6.0, 2.5, t ) );
          float body = smoothstep( 0.0, 0.03, t ) * ( 1.0 - smoothstep( 0.45, 1.0, t ) );
          // Thinner and broken where it curls: bands that travel up with the smoke.
          float breakup = mix( 1.0, 0.45 + 0.55 * sin( t * 38.0 - uSmokeT * 2.6 + s * 1.5 ) * sin( t * 17.0 - uSmokeT * 1.3 ), smoothstep( 0.2, 0.6, t ) );
          diffuseColor.a *= across * body * max( breakup, 0.0 ) * mix( 0.2, 0.07, t );
        }
        #include <alphatest_fragment>`)
  }
  mat.customProgramCacheKey = () => 'incense-smoke'
  const mesh = new Mesh(geo, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = 3
  mesh.userData.info = 'senko'
  mesh.raycast = () => {}
  return {
    mesh,
    time,
    /** At night the candles beside it light it warm. */
    light (n: number) { mat.emissive.setRGB(lerp(0.1, 0.42, n), lerp(0.11, 0.26, n), lerp(0.12, 0.12, n)) }
  }
}

export type { Object3D }
