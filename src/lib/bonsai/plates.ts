// The vehicles' lettering, drawn once on a canvas: the number plates, the
// badges, the tyres' sidewall lettering, the gauges and the stickers on the
// windscreen. One texture for both vehicles' atlas (vehicleParts.ts samples
// it only where a vertex says decal).
//
// The plates, as they were in the 1980s (photographs of plates of the time,
// and the rules of the Road Transport Vehicle Act):
// - A private passenger car: white, the characters dark green, embossed into
//   the pressed aluminium. On the upper line the issuing office's name in
//   kanji and the class number in two digits: 5 is a small (5-number) car,
//   which is what a 2-litre Crown of 4.69 by 1.69 m is. On the main line a
//   hiragana at the left, then up to four digits, two and two with a dash
//   between (fewer digits are padded with raised dots). 330 by 165 mm.
// - A kei goods vehicle: yellow with black characters (from 1975), the class
//   number 40 (a four-wheeled kei for goods), the same layout and size.
// - The rear plate's left bolt is covered by the seal (封印), an aluminium
//   cap stamped by the transport office: a plate cannot be taken off
//   without breaking it.
// The office is Gunma (群馬), a rural prefecture of hills, mulberry and
// konnyaku fields: country this house could stand in. The numbers are made
// up, not anyone's.

import { CanvasTexture, SRGBColorSpace, LinearMipmapLinearFilter, ClampToEdgeWrapping } from 'three'
import { canvas } from './textures'

const SIZE = 1024

/** Where each picture lies in the atlas, as [u0, v0, u1, v1] (v from the bottom, as the UVs want it). */
export const ATLAS = {
  carPlate: px(0, 0, 512, 256),
  keiPlate: px(512, 0, 1024, 256),
  carTyre: px(0, 256, 1024, 320),
  keiTyre: px(0, 320, 1024, 384),
  royalSaloon: px(0, 384, 512, 512),
  toyotaCrown: px(512, 384, 1024, 448),
  suzuki: px(512, 448, 1024, 512),
  crownEmblem: px(0, 512, 256, 768),
  carGauges: px(256, 512, 512, 640),
  stickers: px(512, 512, 768, 640),
  crownFlap: px(768, 512, 1024, 576),
  keiGauge: px(768, 576, 1024, 704),
  tissue: px(256, 640, 512, 768),
  carryBadge: px(512, 640, 768, 704),
  sBadge: px(768, 704, 832, 768),
  white: px(1000, 1000, 1004, 1004)
}

function px (x0: number, y0: number, x1: number, y1: number): [number, number, number, number] {
  return [x0 / SIZE, 1 - y1 / SIZE, x1 / SIZE, 1 - y0 / SIZE]
}

const GOTHIC = '"Hiragino Sans", "Yu Gothic", "Noto Sans CJK JP", "Noto Sans JP", sans-serif'
const SANS = '"Helvetica Neue", Arial, "Noto Sans", sans-serif'
const SCRIPT = '"Brush Script MT", "Segoe Script", "URW Chancery L", "Z003", cursive'

/** The plate's characters: office, class, kana, number (two pairs). */
export const CROWN_PLATE = { office: '群馬', cls: '55', kana: 'さ', num: ['31', '78'] }
export const CARRY_PLATE = { office: '群馬', cls: '40', kana: 'う', num: ['20', '64'] }

function plate (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, bg: string, fg: string, p: typeof CROWN_PLATE) {
  ctx.save()
  ctx.translate(x, y)
  // The pressed rim: a raised border a few millimetres in, and the plate's own edge.
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)
  const k = w / 330
  ctx.strokeStyle = fg
  ctx.globalAlpha = 0.25
  ctx.lineWidth = 2 * k
  roundRect(ctx, 4 * k, 4 * k, w - 8 * k, h - 8 * k, 8 * k)
  ctx.stroke()
  ctx.globalAlpha = 1
  // Bolt holes on the upper line, beside the office name.
  ctx.fillStyle = 'rgba(0,0,0,0.55)'
  for (const bx of [w * 0.5 - 115 * k, w * 0.5 + 115 * k]) { ctx.beginPath(); ctx.arc(bx, 22 * k, 5.5 * k, 0, Math.PI * 2); ctx.fill() }
  ctx.fillStyle = fg
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'center'
  // Upper line: office and class.
  ctx.font = `700 ${34 * k}px ${GOTHIC}`
  ctx.fillText(`${p.office} ${p.cls}`, w * 0.5, 52 * k)
  // Main line: kana small at the left, the number large.
  ctx.font = `700 ${40 * k}px ${GOTHIC}`
  ctx.fillText(p.kana, 38 * k, 138 * k)
  ctx.font = `700 ${92 * k}px ${SANS}`
  const num = `${p.num[0]}-${p.num[1]}`
  ctx.save()
  ctx.translate(w * 0.56, 148 * k)
  ctx.scale(0.86, 1.08)
  ctx.fillText(num, 0, 0)
  ctx.restore()
  // A little road grime in the corners and along the bottom.
  const gr = ctx.createLinearGradient(0, h * 0.7, 0, h)
  gr.addColorStop(0, 'rgba(90,80,60,0)')
  gr.addColorStop(1, 'rgba(90,80,60,0.18)')
  ctx.fillStyle = gr
  ctx.fillRect(0, 0, w, h)
  ctx.restore()
}

function roundRect (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

/** Sidewall lettering round a tyre: drawn straight, wrapped by the geometry; dark raised letters, a touch lighter than the rubber. */
function tyreText (ctx: CanvasRenderingContext2D, y: number, text: string) {
  ctx.clearRect(0, y, SIZE, 64)
  ctx.fillStyle = 'rgba(66,64,62,1)'
  ctx.font = `700 34px ${SANS}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const parts = text.split('|')
  parts.forEach((t, i) => { ctx.fillText(t, (i + 0.5) * SIZE / parts.length, y + 32) })
}

/** The crown: a five-pointed coronet with its band, the Crown's mark since 1955. */
function crown (ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(s, s)
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.moveTo(-50, 30); ctx.lineTo(-58, -28); ctx.lineTo(-30, 0); ctx.lineTo(-16, -40); ctx.lineTo(0, -6)
  ctx.lineTo(16, -40); ctx.lineTo(30, 0); ctx.lineTo(58, -28); ctx.lineTo(50, 30); ctx.closePath(); ctx.fill()
  ctx.fillRect(-52, 34, 104, 14)
  for (const [x, y] of [[-58, -32], [-16, -46], [16, -46], [58, -32], [0, -14]]) { ctx.beginPath(); ctx.arc(x as number, y as number, 7, 0, Math.PI * 2); ctx.fill() }
  ctx.beginPath(); ctx.moveTo(0, -78); ctx.lineTo(0, -50); ctx.lineWidth = 6; ctx.strokeStyle = '#fff'; ctx.stroke()
  ctx.beginPath(); ctx.moveTo(-10, -66); ctx.lineTo(10, -66); ctx.stroke()
  ctx.restore()
}

/** A round gauge: rim, ticks, numbers, needle at rest. */
function gauge (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, max: number, step: number, label: string) {
  ctx.save()
  ctx.fillStyle = '#0d0f10'
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill()
  ctx.strokeStyle = '#e8eef0'; ctx.fillStyle = '#e8eef0'
  const a0 = Math.PI * 0.75; const a1 = Math.PI * 2.25
  for (let v = 0; v <= max; v += step / 2) {
    const a = a0 + (a1 - a0) * v / max
    const big = v % step === 0
    ctx.lineWidth = big ? 2.5 : 1.2
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9); ctx.lineTo(cx + Math.cos(a) * r * (big ? 0.74 : 0.8), cy + Math.sin(a) * r * (big ? 0.74 : 0.8)); ctx.stroke()
    if (big) {
      ctx.font = `600 ${r * 0.17}px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(String(v), cx + Math.cos(a) * r * 0.58, cy + Math.sin(a) * r * 0.58)
    }
  }
  ctx.font = `500 ${r * 0.13}px ${SANS}`
  ctx.fillText(label, cx, cy + r * 0.42)
  ctx.strokeStyle = '#ff7a2a'; ctx.lineWidth = 3
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a0) * r * 0.8, cy + Math.sin(a0) * r * 0.8); ctx.stroke()
  ctx.restore()
}

/** The atlas, drawn. */
export function vehicleAtlas (): CanvasTexture {
  const { c, ctx } = canvas(SIZE, SIZE)
  ctx.clearRect(0, 0, SIZE, SIZE)
  plate(ctx, 0, 0, 512, 256, '#f4f3ee', '#1d4a30', CROWN_PLATE)
  plate(ctx, 512, 0, 512, 256, '#f0c21a', '#151515', CARRY_PLATE)
  tyreText(ctx, 256, 'RADIAL  195/70 HR14|STEEL BELTED  TUBELESS|RADIAL  195/70 HR14|MADE IN JAPAN')
  tyreText(ctx, 320, '5.00-10  6PR  LT|NYLON  TUBE TYPE|5.00-10  6PR  LT|MADE IN JAPAN')
  // Badges: white where chrome (the alpha is the shape).
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.font = `italic 700 78px ${SCRIPT}`
  ctx.fillText('Royal Saloon', 256, 448)
  ctx.font = `700 44px ${SANS}`
  ctx.save(); ctx.translate(768, 416); ctx.scale(1.15, 1); ctx.fillText('T O Y O T A   C R O W N', 0, 0); ctx.restore()
  ctx.font = `800 52px ${SANS}`
  ctx.save(); ctx.translate(768, 480); ctx.scale(1.25, 1); ctx.fillText('SUZUKI', 0, 0); ctx.restore()
  crown(ctx, 128, 660, 1.45)
  // Gauges: the speedometer and the tachometer under one hood.
  ctx.fillStyle = '#121416'; ctx.fillRect(256, 512, 256, 128)
  gauge(ctx, 320, 576, 58, 180, 20, 'km/h')
  gauge(ctx, 448, 576, 58, 8, 1, 'x1000r/min')
  // Stickers on the windscreen: the inspection mark (検査標章), square, and the round check sticker.
  ctx.fillStyle = '#fbfbf6'; ctx.fillRect(512, 512, 128, 128)
  ctx.fillStyle = '#1b3e8a'; ctx.font = `800 64px ${SANS}`; ctx.fillText('62', 576, 560)
  ctx.font = `700 22px ${GOTHIC}`; ctx.fillText('検査標章', 576, 612)
  ctx.fillStyle = '#e9c63c'; ctx.beginPath(); ctx.arc(704, 576, 60, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#1a1a1a'; ctx.font = `800 48px ${SANS}`; ctx.fillText('8', 704, 570)
  ctx.font = `700 16px ${GOTHIC}`; ctx.fillText('点検整備済', 704, 612)
  // CROWN on the mud flaps: white on the black rubber.
  ctx.fillStyle = '#1b1b1b'; ctx.fillRect(768, 512, 256, 64)
  ctx.fillStyle = '#d8d8d4'; ctx.font = `700 34px ${SANS}`; ctx.fillText('C R O W N', 896, 546)
  // The kei truck's single gauge.
  ctx.fillStyle = '#16181a'; ctx.fillRect(768, 576, 256, 128)
  gauge(ctx, 896, 640, 58, 120, 20, 'km/h')
  // A box of tissues with its cover crocheted: the box's print shows through.
  const tg = ctx.createLinearGradient(256, 640, 512, 768)
  tg.addColorStop(0, '#e8d4dc'); tg.addColorStop(1, '#d9c2cf')
  ctx.fillStyle = tg; ctx.fillRect(256, 640, 256, 128)
  ctx.fillStyle = '#b07a92'
  for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(280 + i * 26, 704 + Math.sin(i) * 20, 8, 0, Math.PI * 2); ctx.fill() }
  // CARRY and the S.
  ctx.fillStyle = '#fff'; ctx.font = `800 40px ${SANS}`; ctx.fillText('CARRY', 640, 672)
  ctx.save(); ctx.translate(800, 736); ctx.font = `900 54px ${SANS}`; ctx.fillText('S', 0, 2); ctx.restore()
  ctx.fillStyle = '#fff'; ctx.fillRect(992, 992, 24, 24)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = ClampToEdgeWrapping
  t.minFilter = LinearMipmapLinearFilter
  t.anisotropy = 8
  t.flipY = true
  return t
}
