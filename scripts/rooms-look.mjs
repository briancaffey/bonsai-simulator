// Look at the other rooms of the house: the living room with its sunken
// hearth, the kitchen and the entrance, from their doors, at each wall and
// close, at 8 am, noon and night, saved as pictures so a change can be judged
// by eye, before beside after.
//
//   node scripts/rooms-look.mjs --tag before         into look-out/rooms/before/
//   node scripts/rooms-look.mjs --tag after --only hearth-close --hours 21
//   node scripts/rooms-look.mjs --calls --at living  draw calls by group (table, living, kitchen, entrance, hearth)
//   node scripts/rooms-look.mjs --dir rooms3 --tag before --set third   the third round's views into look-out/rooms3/before/
//
// Options: --port (4198), --url <running app>, --size 1440x900, --hours 8,12,21,
// --dir (rooms), --set (all views, or `third`: the third round's list). A view
// may carry its own `hours` and `day` (the season); `table` stands at the table.
// Stand views use debug.stand (the eye as a visitor's); close views use the
// film camera, paused and stepped. look-out/ is not committed.

import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { launchOptions, rendererOf, isSoftware } from './chrome.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && i + 1 < args.length && !args[i + 1].startsWith('--') ? args[i + 1] : fallback
}
const flag = name => args.includes(`--${name}`)
const PI = Math.PI

// The rooms of the north end: the living room with its hearth, the kitchen, the entrance.
// Each view is shot at every hour of --hours (8,12,21 by default) as <view>-<hour>.png.
// stand: [x, z, yaw, pitch, kneel]; cam: [eye, at, lens]; doors: opened for the view.
const ALL_DOORS = { fusuma: 1, chanomaWest: 1, chanomaDaidokoro: 1, genkanChanoma: 1, genkanDaidokoro: 1, genkan: 1 }
const VIEWS = {
  // The living room.
  'living-door': { stand: [5.7, 0.2, -PI / 2, -0.08], doors: ALL_DOORS },
  'living-n': { stand: [6.2, 0.3, -PI / 2, 0.02, true], doors: { chanomaWest: 1 } },
  'living-s': { stand: [12.0, -1.6, PI / 2 - 0.15, 0.0, true], doors: { chanomaWest: 1 } },
  'living-e': { stand: [8.6, 4.4, 0.05, 0.0, true], doors: {} },
  'living-w': { stand: [9.2, -2.8, PI + 0.08, -0.12, true], doors: { chanomaWest: 1, fusuma: 1 } },
  'hearth-close': { cam: [[10.6, 0.7, -2.9], [8.9, -0.6, -1.1], 34], doors: { chanomaWest: 1 } },
  'living-table': { cam: [[11.4, 0.9, 4.6], [9.5, -0.2, 2.6], 34], doors: { chanomaWest: 1 } },
  // The kitchen.
  'kitchen-door': { stand: [12.95, 0.9, -PI / 2 - 0.3, -0.1], doors: ALL_DOORS },
  'kitchen-n': { stand: [13.3, 2.4, -PI / 2, 0.05], doors: {} },
  'kitchen-w': { stand: [15.3, 0.6, PI, -0.05], doors: {} },
  'kitchen-s': { stand: [16.6, 3.4, PI / 2 - 0.3, 0.0], doors: {} },
  'kitchen-up': { stand: [14.2, 1.6, -PI / 2 + 0.2, 0.55], doors: {} },
  'counter-close': { cam: [[15.0, 1.25, 2.2], [17.2, 0.1, 3.7], 34], doors: {} },
  'stove-close': { cam: [[14.6, 1.0, 3.2], [16.6, 0.0, 1.2], 34], doors: {} },
  // The entrance.
  'entrance-out': { stand: [19.8, -2.5, PI / 2, -0.12], doors: { genkan: 1, genkanChanoma: 1 } },
  'entrance-in': { stand: [13.2, -2.6, -PI / 2, -0.05], doors: { genkan: 1 } },
  'entrance-e': { stand: [15.8, -0.9, 0.1, -0.1], doors: {} },
  'entrance-w': { stand: [15.9, -4.2, PI, -0.1], doors: { genkanDaidokoro: 1 } },
  'entrance-hall': { stand: [16.9, -2.0, PI / 2, -0.15], doors: { genkanChanoma: 1 } },
  // The third round: the kitchen's lamp and sink, the television, the entrance's glass, the alcove by the season.
  'kitchen-kneel': { stand: [13.3, 2.4, -PI / 2 + 0.1, 0.12, true], doors: {}, hours: [12, 18.3, 21] },
  'sink-close': { cam: [[15.5, 1.25, 2.2], [17.15, 0.45, 3.4], 34], doors: {}, hours: [12, 21] },
  'sink-near': { cam: [[16.2, 1.0, 2.75], [17.1, 0.5, 3.5], 30], doors: {}, hours: [12, 21] },
  'lamp-up': { cam: [[14.0, 0.6, 2.2], [15.95, 3.0, 3.3], 34], doors: {}, hours: [12, 21] },
  'tv-close': { cam: [[7.7, 0.55, -2.5], [5.95, 0.35, -3.3], 34], doors: { chanomaWest: 1 }, hours: [12, 21] },
  'tv-side': { cam: [[7.3, 0.45, -4.4], [5.95, 0.4, -3.2], 34], doors: { chanomaWest: 1 }, hours: [12] },
  'glass-in': { cam: [[15.2, 0.7, -1.4], [17.5, 0.9, -2.6], 34], doors: {}, hours: [12, 18.3, 21] },
  'glass-out': { cam: [[21.6, 0.7, -1.6], [17.5, 0.8, -2.5], 34], doors: {}, hours: [12, 18.3, 21] },
  'alcove-spring': { cam: [[-0.6, 0.9, -1.6], [-2.4, 0.2, -4.9], 35], doors: {}, day: 12, hours: [10, 21] },
  'alcove-summer': { cam: [[-0.6, 0.9, -1.6], [-2.4, 0.2, -4.9], 35], doors: {}, day: 42, hours: [10] },
  'alcove-autumn': { cam: [[-0.6, 0.9, -1.6], [-2.4, 0.2, -4.9], 35], doors: {}, day: 72, hours: [10] },
  'alcove-winter': { cam: [[-0.6, 0.9, -1.6], [-2.4, 0.2, -4.9], 35], doors: {}, day: 102, hours: [10] },
  'alcove-close': { cam: [[-0.7, -0.05, -3.0], [-1.6, -0.45, -4.6], 32], doors: {}, day: 12, hours: [10] },
  'alcove-kneel': { stand: [-1.9, -1.2, 0, -0.05, true], doors: {}, day: 12, hours: [10] },
  // The altar room (butsuma.ts): from its three doors, toward each wall, close on the altar and what is before it; rain and snow through the open shoji.
  'butsuma-en': { stand: [3.9, -23.6, -PI / 2 + 0.05, -0.06], doors: { butsumaEn: 1 } },
  'butsuma-ranma': { stand: [8.9, -18.9, -0.75, -0.08], doors: { ranmaA: 1, ranmaB: 1 } },
  'butsuma-nando': { stand: [11.85, -29.0, PI + 0.12, -0.06], doors: { butsumaNando: 1 } },
  'butsuma-n': { stand: [6.4, -23.4, -PI / 2, 0.04, true], doors: {} },
  'butsuma-s': { stand: [11.2, -23.4, PI / 2, -0.04, true], doors: {} },
  'butsuma-e': { stand: [8.4, -20.6, 0.05, 0.12], doors: {} },
  'butsuma-w': { stand: [8.4, -26.9, PI, -0.02], doors: { ranmaA: 1, ranmaB: 1 } },
  'butsudan-close': { cam: [[11.9, 1.0, -23.35], [14.4, 1.15, -23.37], 34], doors: {} },
  'butsudan-steps': { cam: [[12.7, 0.75, -22.6], [13.8, 0.8, -23.5], 34], doors: {} },
  'butsudan-desk': { cam: [[10.9, 0.45, -22.3], [12.1, -0.15, -23.1], 34], doors: {} },
  'butsuma-iei': { cam: [[8.4, 1.4, -24.2], [7.7, 4.3, -27.4], 34], doors: {} },
  'butsuma-cupboard': { cam: [[11.5, 1.0, -24.4], [13.9, 0.5, -26.3], 34], doors: {} },
  'butsuma-rain': { stand: [10.6, -24.2, PI / 2 + 0.1, -0.02, true], doors: { butsumaEn: 1 }, weather: 'rain', day: 40, hours: [12] },
  'butsuma-snow': { stand: [10.6, -24.2, PI / 2 + 0.1, -0.02, true], doors: { butsumaEn: 1 }, weather: 'snow', day: 100, hours: [12] },
  // The guests' hall (toritsugi.ts) and the entrance's shikidai, shoe cupboard and umbrella stand (genkan.ts): `--set toritsugi`.
  'hall-landing': { stand: [16.2, -6.5, PI / 2, -0.05], doors: {} },
  'hall-n': { stand: [8.9, -6.4, -PI / 2 + 0.2, -0.05], doors: {} },
  'hall-w': { stand: [9.0, -8.6, PI + 0.5, -0.1], doors: {} },
  'hall-kneel': { stand: [13.8, -7.0, PI / 2 + 0.25, 0.0, true], doors: {} },
  'hall-passage': { stand: [6.2, -5.6, 0.1, -0.12], doors: {} },
  'hall-flower': { cam: [[11.95, -0.25, -5.95], [11.35, -0.15, -5.47], 26], doors: {}, hours: [12] },
  'hall-phone': { cam: [[6.7, 1.2, -6.6], [5.4, 0.8, -7.75], 32], doors: {}, hours: [12, 21] },
  'hall-shikidai': { stand: [16.0, -2.0, 0.05, -0.2], doors: {} },
  'hall-getabako': { stand: [16.4, -3.6, PI, -0.15], doors: {}, hours: [12] },
  // Step 5, the tsugi-no-ma (tsuginoma.ts): from the hall door, at each wall, close on the transom, the table and cushions, the lamp; the kotatsu in winter.
  'tsugi-hall': { cam: [[13.9, 2.9, -8.6], [9.0, 1.0, -18.5], 40], doors: { toritsugiTsugi: 1 } },
  'tsugi-ranma': { cam: [[10.0, 1.35, -11.2], [10.0, 3.6, -20], 42], doors: {} },
  'tsugi-carve': { cam: [[8.2, 2.7, -17.4], [7.6, 4.35, -20], 34], doors: {}, hours: [12, 21] },
  'tsugi-glass': { cam: [[10.5, 1.15, -14.2], [4.9, 0.35, -15.2], 42], doors: {} },
  'tsugi-north': { cam: [[6.6, 2.4, -14.0], [15.0, 3.0, -15.2], 44], doors: {} },
  'tsugi-west': { cam: [[13.0, 2.4, -18.0], [7.6, 0.6, -10.2], 44], doors: {} },
  'tsugi-stack': { cam: [[10.9, 1.6, -12.6], [9.1, 0.0, -10.9], 34], doors: {}, hours: [12] },
  'tsugi-kotatsu': { cam: [[13.4, 2.3, -11.6], [10.0, 0.2, -15.0], 42], doors: {}, day: 102 },
  'tsugi-engawa': { cam: [[3.5, 0.55, -10.6], [5.6, 0.15, -15.5], 40], doors: {} },
  // Shot first in a set (the page opens there): the eye is never brought back to it.
  'table-view': { table: true, doors: {}, day: 12, hours: [10, 21] },
  // Step 8: the washroom, the bath and the toilet (furo.ts), and the boiler outside. --set furo
  'furo-door': { cam: [[16.3, 2.9, -23.6], [18.3, 1.0, -28.6], 40], doors: { datsui: 1 } },
  'datsui-n': { cam: [[15.6, 2.8, -27.5], [19.8, 1.0, -27.6], 46], doors: {} },
  'datsui-s': { cam: [[19.3, 2.7, -27.4], [15.1, 1.6, -27.8], 46], doors: {} },
  'datsui-e': { cam: [[17.2, 2.8, -25.5], [17.2, 0.8, -30], 46], doors: { yudono: 1 } },
  'datsui-w': { cam: [[17.4, 2.8, -29.5], [17.6, 1.0, -25], 46], doors: { datsui: 1, benjo: 1 } },
  'basin-close': { cam: [[16.9, 2.3, -26.6], [15.2, 1.4, -27.7], 38], doors: {} },
  'washer-close': { cam: [[17.0, 2.6, -26.6], [19.4, 0.6, -28.0], 38], doors: {} },
  'yudono-door': { cam: [[17.0, 2.8, -28.2], [18.5, 0.0, -33.5], 40], doors: { yudono: 1 } },
  'bath-e': { cam: [[15.5, 2.5, -30.5], [19.2, 0.2, -34.6], 46], doors: {} },
  'bath-w': { cam: [[16.2, 2.4, -34.6], [17.4, 0.6, -30], 46], doors: { yudono: 1 } },
  'bath-s': { cam: [[18.9, 2.3, -30.8], [15.1, 0.6, -33.6], 46], doors: {} },
  'tub-close': { cam: [[16.9, 1.7, -31.2], [18.8, 0.2, -33.6], 38], doors: {} },
  'floor-close': { cam: [[17.6, 1.9, -30.8], [16.0, -1.0, -33.4], 40], doors: {} },
  'benjo-in': { cam: [[18.8, 2.8, -27.0], [18.8, -0.5, -23.0], 44], doors: { benjo: 1 } },
  'benjo-close': { cam: [[18.6, 2.5, -24.9], [18.9, -0.2, -22.7], 50], doors: { benjo: 1 } },
  'boiler-out': { cam: [[23.2, 1.3, -29.2], [20.5, 0.0, -33.2], 40], doors: {}, hours: [8, 12, 17.6, 21] },
  'flue-out': { cam: [[28.5, 1.2, -27.5], [20.8, 4.6, -32.6], 34], doors: {}, hours: [8, 17.6, 19, 21] },
  'annex-out': { cam: [[23.0, 1.6, -26.0], [20.0, 1.8, -31.5], 44], doors: {}, hours: [12, 17.6, 21] },
  'annex-rain': { cam: [[23.0, 1.6, -26.0], [20.0, 1.8, -31.5], 44], doors: {}, weather: 'rain', wet: 1, hours: [12, 18] },
  'annex-snow': { cam: [[23.0, 1.6, -26.0], [20.0, 1.8, -31.5], 44], doors: {}, weather: 'snow', snow: 0.8, day: 100, hours: [12] },
  'window-rain': { cam: [[17.2, 2.3, -31.2], [20, 1.9, -32.8], 40], doors: {}, weather: 'rain', wet: 1, hours: [12, 21] },
  'window-snow': { cam: [[17.4, 2.6, -27.6], [20, 2.2, -27.3], 40], doors: {}, weather: 'snow', snow: 0.8, day: 100, hours: [12] },
  // Step 7: the store (nando.ts), from its two doors, toward each wall, close on its things; the window in rain and snow, and from the yard. --set nando
  'nando-in': { cam: [[11.9, 2.9, -27.3], [12.6, 1.2, -34.8], 28], doors: { butsumaNando: 1 } },
  'nando-sagyo': { cam: [[9.3, 2.8, -32.2], [14.5, 1.4, -30.0], 28], doors: { nandoSagyo: 1 } },
  'nando-n': { cam: [[10.5, 2.8, -31.4], [14.9, 1.6, -30.6], 28], doors: {} },
  'nando-s': { cam: [[13.0, 2.8, -31.8], [10.1, 1.0, -29.4], 28], doors: {} },
  'nando-e': { cam: [[12.0, 2.7, -28.2], [12.6, 1.8, -35.0], 28], doors: {} },
  'nando-w': { cam: [[12.3, 2.8, -34.2], [11.6, 1.2, -27.6], 28], doors: { butsumaNando: 1 } },
  'nando-futon': { cam: [[11.4, 2.3, -31.9], [14.5, 2.0, -31.2], 32], doors: {} },
  'nando-tansu': { cam: [[11.4, 2.4, -32.2], [14.6, 1.6, -33.8], 32], doors: {} },
  'nando-low': { cam: [[12.0, 2.3, -31.6], [12.1, 1.2, -34.8], 32], doors: {} },
  'nando-mishin': { cam: [[12.3, 2.3, -29.6], [10.5, 1.2, -28.7], 32], doors: {} },
  'nando-kyodai': { cam: [[12.2, 2.1, -31.2], [10.4, 1.0, -30.6], 32], doors: {} },
  'nando-books': { cam: [[12.0, 2.0, -32.4], [10.5, -0.3, -34.0], 32], doors: {} },
  'nando-drawer': { cam: [[12.3, 2.0, -32.9], [12.0, 0.7, -34.0], 32], doors: {} },
  'nando-bulb': { cam: [[11.2, 2.0, -29.4], [12.1, 4.3, -31.0], 32], doors: {}, hours: [12, 21] },
  'nando-rain': { cam: [[12.6, 2.6, -32.0], [12.8, 2.5, -35.2], 32], doors: {}, weather: 'rain', wet: 1, day: 40, hours: [12] },
  'nando-snow': { cam: [[12.6, 2.6, -32.0], [12.8, 2.5, -35.2], 32], doors: {}, weather: 'snow', snow: 0.8, day: 100, hours: [12] },
  'nando-out': { cam: [[13.6, 1.4, -40.5], [12.75, 2.4, -35.06], 32], doors: {}, hours: [12, 21] },
  // Step 12: the grower's court (naka.ts): from the wicket, corridor A's door, the gate and the workroom's door; toward the bench and the glass;
  // close on the tap, the bench, the stand, the nursery and the fence; rain and snow; from the engawa through the glass.  --set naka
  'naka-wicket': { stand: [-4.0, -8.4, -0.35, -0.12], doors: { shiori2: 1 } },
  'naka-door': { stand: [0.0, -7.7, 0.05, -0.15], doors: {} },
  'naka-gate': { stand: [-3.4, -26.6, PI - 0.2, -0.1], doors: { nakaYard: 1 } },
  'naka-workroom': { stand: [1.6, -26.7, PI + 0.35, -0.12], doors: {} },
  'naka-s': { stand: [1.0, -17.5, PI / 2, -0.16], doors: {} },
  'naka-n': { stand: [-2.75, -17.0, -PI / 2, -0.04], doors: {} },
  'naka-tap': { cam: [[0.5, 0.55, -9.4], [-1.3, -0.75, -11.4], 36], doors: {} },
  'naka-bench': { cam: [[-1.7, 0.95, -15.0], [-3.95, 0.35, -18.0], 36], doors: {} },
  'naka-stand': { cam: [[0.4, 0.95, -21.3], [-1.25, -0.1, -24.0], 36], doors: {} },
  'naka-nursery': { cam: [[2.3, 1.2, -13.6], [0.0, -0.6, -18.6], 38], doors: {} },
  'naka-fence': { cam: [[-3.1, 0.35, -9.6], [-5.0, -0.3, -11.2], 34], doors: {} },
  'naka-rain': { stand: [-2.75, -10.4, 0.1, -0.2], doors: {}, weather: 'rain', wet: 1, hours: [12] },
  'naka-summer': { stand: [-2.75, -10.4, 0.1, -0.2], doors: {}, day: 40, hours: [12] },
  'naka-snow': { stand: [-2.75, -10.4, 0.1, -0.2], doors: {}, weather: 'snow', snow: 0.8, day: 100, hours: [12] },
  'naka-above': { cam: [[3.0, 3.6, -7.6], [-2.2, -1.0, -19.0], 40], doors: {} },
  // Step 10: the north corridor (roka.ts): from its doors, toward each wall, close on its things; the windows in rain and snow, and from outside. --set roka
  'roka-landing': { stand: [16.3, -6.2, 0, -0.06], doors: {} },
  'roka-end': { stand: [16.45, -24.3, PI, -0.06], doors: {} },
  'roka-hall': { stand: [12.2, -7.6, -PI / 2 - 0.25, -0.05], doors: { toritsugiRoka: 1 } },
  'roka-tsugi': { stand: [11.8, -15.2, -PI / 2 + 0.2, -0.05], doors: { tsuginomaRoka: 1 } },
  'roka-datsui': { stand: [16.8, -27.2, PI, -0.04], doors: { datsui: 1 } },
  'roka-n': { cam: [[15.35, 2.4, -14.4], [17.5, 1.7, -15.8], 50], doors: {} },
  'roka-s': { cam: [[17.2, 2.5, -13.4], [15.1, 1.6, -16.4], 50], doors: {} },
  'roka-floor': { cam: [[16.15, 0.15, -6.6], [16.6, -0.55, -16], 40], doors: {} },
  'roka-chart': { cam: [[16.3, 2.2, -19.2], [15.19, 2.05, -20.0], 34], doors: {} },
  'roka-broom': { cam: [[16.9, 2.1, -20.6], [15.2, 1.0, -22.6], 40], doors: {} },
  'roka-window': { cam: [[16.2, 2.4, -13.1], [17.5, 1.7, -15.3], 36], doors: {} },
  'roka-calendar': { cam: [[16.7, 2.9, -10.4], [15.13, 2.85, -11.2], 34], doors: {} },
  'roka-lamp': { cam: [[16.6, 1.4, -15.0], [16.2, 4.4, -18.75], 44], doors: {} },
  'roka-zokin': { cam: [[16.1, 2.1, -21.6], [17.45, 1.5, -23.8], 40], doors: {} },
  'roka-rain': { cam: [[16.0, 2.6, -13.0], [17.6, 2.0, -15.4], 44], doors: {}, weather: 'rain', wet: 1, hours: [12, 21] },
  'roka-snow': { cam: [[16.0, 2.6, -13.0], [17.6, 2.0, -15.4], 44], doors: {}, weather: 'snow', snow: 0.8, day: 100, hours: [8, 12] },
  'roka-out': { cam: [[22.6, 1.8, -11.8], [17.5, 2.2, -15.5], 44], doors: {}, hours: [12, 21] },
  // Step 9: the workroom (sagyoba.ts), boards and earth floor, and its doors on the yard and the court. --set sagyoba
  'sagyo-door': { cam: [[4.0, 2.6, -26.4], [4.6, 0.0, -33.5], 44], doors: { enSagyo: 1 } },
  'sagyo-stand': { stand: [9.2, -28.3, 0.65, -0.12, false], doors: { sagyoYard: 1 } },
  'sagyo-bench': { cam: [[7.3, 2.7, -32.2], [7.05, 0.7, -34.5], 44], doors: {} },
  'sagyo-tree': { cam: [[7.0, 1.9, -32.9], [7.05, 1.35, -34.1], 34], doors: {} },
  'sagyo-tools': { cam: [[8.1, 2.0, -32.9], [8.15, 0.86, -34.0], 36], doors: {} },
  'sagyo-n': { cam: [[5.6, 2.8, -30.2], [9.9, 2.0, -29.9], 52], doors: {} },
  'sagyo-shelves': { cam: [[7.4, 2.8, -32.0], [7.4, 1.4, -27.6], 50], doors: {} },
  'sagyo-earth': { cam: [[8.8, 3.2, -29.4], [2.0, -0.6, -32.6], 48], doors: { sagyoYard: 1 } },
  'sagyo-bins': { cam: [[3.0, 2.2, -31.4], [2.5, -0.4, -34.6], 44], doors: {} },
  'sagyo-stove': { cam: [[2.6, 1.5, -30.2], [4.0, 0.3, -32.5], 42], doors: {}, day: 100 },
  'sagyo-yard': { cam: [[4.3, 2.6, -31.2], [-3.0, 0.8, -31.0], 48], doors: { sagyoYard: 1 } },
  'sagyo-from-yard': { cam: [[-4.5, 2.6, -29.8], [2.5, 0.4, -31.6], 46], doors: { sagyoYard: 1 } },
  'sagyo-window-out': { cam: [[4.0, 2.4, -41.0], [6.0, 1.8, -35.0], 42], doors: {} },
  'sagyo-rain': { cam: [[1.6, 2.6, -31.0], [2.6, -0.9, -27.7], 50], doors: {}, weather: 'rain', wet: 1, hours: [12, 21] },
  'sagyo-snow': { cam: [[7.3, 2.8, -32.0], [7.3, 1.8, -36.0], 46], doors: {}, weather: 'snow', snow: 0.8, day: 100, hours: [12, 21] },
  // Step 11: the glazed east veranda (engawaEast.ts): corridor A and the wing's engawa, from each door, along it, close on what is in it;
  // seen through the glass from the hall, the tsugi-no-ma and the court; rain and snow looking out. --set higashi
  'en-hall': { stand: [6.4, -6.1, PI / 2, -0.05], doors: {} },
  'en-south': { stand: [-6.4, -6.0, -PI / 2, -0.05], doors: {} },
  'en-a-in': { stand: [-4.3, -6.1, -PI / 2, -0.04], doors: {} },
  'en-corner': { stand: [4.1, -5.8, 0.03, -0.07], doors: {} },
  'en-along': { stand: [4.35, -26.6, PI - 0.06, -0.08], doors: {} },
  'en-out': { stand: [4.5, -15.2, PI / 2 - 0.1, -0.05], doors: {} },
  'en-wall': { stand: [3.4, -21.5, -PI / 2 + 0.35, -0.06], doors: {} },
  'en-court-door': { stand: [0.5, -5.7, 0.05, -0.1], doors: {} },
  'en-sit': { stand: [4.4, -17.6, PI / 2 + 0.2, -0.04, true], doors: {} },
  'en-tea': { cam: [[4.55, 0.6, -17.0], [3.45, -0.75, -18.6], 34], doors: {}, hours: [12, 21] },
  'en-chime': { cam: [[4.4, 1.2, -16.4], [3.45, 2.6, -17.6], 34], doors: {}, hours: [12, 21] },
  'en-paper': { cam: [[4.9, 0.6, -16.5], [4.45, -0.8, -17.0], 30], doors: {}, hours: [12] },
  'en-stone': { cam: [[-0.15, 0.6, -10.4], [0.45, -1.2, -7.2], 34], doors: {}, hours: [8, 12] },
  'en-tobukuro': { cam: [[-0.8, 0.4, -24.0], [2.6, -0.6, -26.3], 36], doors: {}, hours: [12] },
  'en-marumado': { cam: [[2.6, 0.9, -6.7], [2.6, 0.9, -4.9], 50], doors: {}, hours: [12, 21] },
  'en-from-court': { stand: [-3.2, -16.0, -PI / 2, 0.0], doors: {} },
  'en-from-tsugi': { stand: [9.0, -15.0, PI / 2, -0.04, true], doors: {} },
  'en-rain': { stand: [4.4, -17.6, PI / 2 + 0.2, -0.02, true], doors: {}, weather: 'rain', wet: 1, day: 40, hours: [12, 21] },
  'en-snow': { stand: [4.4, -17.6, PI / 2 + 0.2, -0.02, true], doors: {}, weather: 'snow', snow: 0.8, day: 100, hours: [12] },
  // The yard (step 13): from each way in and toward each side, close on its things, in rain and in snow. `--set yard`.
  'yard-measure': { stand: [21.5, -49, 2.29, -0.05], doors: {} },
  'yard-drive': { stand: [33.5, -41.5, PI / 2 + 0.1, -0.12], doors: {} },
  'yard-lane': { stand: [22, -38.5, 1.36, -0.08], doors: {} },
  'yard-carport': { stand: [14, -35.6, 0.05, 0.02], doors: {} },
  'yard-hedge': { stand: [-5, -37, 0.62, -0.05], doors: {} },
  'yard-wash': { stand: [-11.8, -37.5, 3.27, 0.04], doors: {} },
  'yard-strip': { stand: [21.8, -37.4, PI, -0.05], doors: {} },
  'yard-back': { stand: [-11, -47.6, -1.75, -0.03], doors: {} },
  'carport-close': { cam: [[11.8, 1.1, -40.2], [14.5, 3.4, -45.5], 30], doors: {}, hours: [12] },
  'carport-foot': { cam: [[9.4, -0.2, -45.8], [7.25, -1.0, -48], 32], doors: {}, hours: [12] },
  'carport-gutter': { cam: [[4.2, 1.0, -45.5], [7.2, 2.4, -48.8], 32], doors: {}, hours: [12] },
  'drive-in-close': { cam: [[25.5, 1.6, -35.6], [31.5, -0.6, -43.5], 34], doors: {}, hours: [12] },
  'drive-in-up': { stand: [24.2, -44, -1.45, -0.12], doors: {}, hours: [12] },
  'veg-close': { cam: [[0.2, 1.3, -40.2], [-4.2, -0.9, -45.5], 34], doors: {}, hours: [12], day: 100 },
  'veg-summer': { cam: [[0.2, 1.3, -40.2], [-4.2, -0.9, -45.5], 34], doors: {}, hours: [12], day: 42 },
  'wash-close': { cam: [[-5.8, 1.9, -16.8], [-10.4, 2.1, -21.2], 34], doors: {}, hours: [12] },
  'tarp-close': { cam: [[-7.6, 0.9, -42.6], [-11.8, -0.7, -47], 34], doors: {}, hours: [12] },
  'basin-close': { cam: [[21.6, 1.1, -13.6], [18.5, -0.5, -15.4], 34], doors: {}, hours: [12], day: 100 },
  'road-west-end': { cam: [[46.5, -1.0, 84.3], [70, -2.4, 96.5], 34], doors: {}, hours: [12] },
  'yard-rain': { stand: [14, -35.6, 0.05, 0.02], doors: {}, hours: [12], weather: 'rain' },
  'wash-rain': { cam: [[-5.8, 1.9, -16.8], [-10.4, 2.1, -21.2], 34], doors: {}, hours: [12], weather: 'rain' },
  'yard-snow': { stand: [-5, -37, 0.62, -0.05], doors: {}, hours: [12], day: 105, weather: 'snow' }
}
const YARD_SET = Object.keys(VIEWS).filter(k => /^(yard|carport|drive-in|veg|wash|tarp|basin|road-west)/.test(k))
const THIRD = ['table-view', 'kitchen-door', 'kitchen-n', 'kitchen-kneel', 'kitchen-s', 'counter-close', 'stove-close', 'sink-close', 'sink-near', 'lamp-up',
  'living-door', 'living-w', 'living-s', 'tv-close', 'tv-side', 'entrance-out', 'entrance-in', 'entrance-hall', 'glass-in', 'glass-out',
  'alcove-spring', 'alcove-summer', 'alcove-autumn', 'alcove-winter', 'alcove-close', 'alcove-kneel']
const TORITSUGI = ['table-view', 'hall-landing', 'hall-n', 'hall-w', 'hall-kneel', 'hall-passage', 'hall-flower', 'hall-phone', 'hall-shikidai', 'hall-getabako']
const only = opt('only', '')
const startsWith = (...pre) => ['table-view', ...Object.keys(VIEWS).filter(v => pre.some(p => v.startsWith(p)))]
const SETS = { third: THIRD, toritsugi: TORITSUGI, furo: startsWith('furo-', 'datsui-', 'bath-', 'benjo-', 'basin-', 'boiler-', 'flue-', 'annex-', 'window-'), nando: startsWith('nando-'), naka: startsWith('naka-'), roka: startsWith('roka-'), sagyoba: startsWith('sagyo-'), higashi: startsWith('en-'), yard: YARD_SET }
const views = only ? only.split(',') : SETS[opt('set', '')] ?? Object.keys(VIEWS)
for (const v of views) { if (!VIEWS[v]) { console.error(`no view ${v}: ${Object.keys(VIEWS).join(' ')}`); process.exit(1) } }
const tag = opt('tag', 'now')
const [W, H] = opt('size', '1440x900').split('x').map(Number)
const port = Number(opt('port', 4198))
const hours = opt('hours', '8,12,21').split(',').map(Number)
const out = resolve(root, 'look-out', opt('dir', 'rooms'), tag)
mkdirSync(out, { recursive: true })

async function waitFor (u, ms) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try { if ((await fetch(u)).ok) { return true } } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 300))
  }
  return false
}

let server = null
let url = opt('url', '')
if (!url) {
  const dist = resolve(root, 'dist')
  if (!existsSync(join(dist, 'index.html'))) { console.error('no build: npm run build first'); process.exit(1) }
  url = `http://localhost:${port}/`
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort', '--outDir', dist], { cwd: root, stdio: 'ignore', detached: true })
  if (!(await waitFor(url, 30_000))) { console.error(`the preview did not start on port ${port}`); process.exit(1) }
}
const stopServer = () => { if (server) { try { process.kill(-server.pid) } catch { /* gone */ } server = null } }
process.on('SIGINT', () => { stopServer(); process.exit(130) })

const browser = await chromium.launch(launchOptions([]))
try {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()) } })
  await page.goto(`${url}?notour`)
  const gpu = await rendererOf(page)
  if (isSoftware(gpu)) { throw new Error(`drawing in software (${gpu})`) }
  await page.waitForFunction(() => !!window.__bonsai?.debug.land(), null, { timeout: 120_000 })
  await page.waitForTimeout(2500)

  if (flag('nan')) {
    // Every mesh whose positions hold a NaN, by its label.
    const bad = await page.evaluate(() => {
      const out = []
      window.__bonsai.scene.traverse(o => {
        const a = o.geometry?.getAttribute?.('position'); if (!a) { return }
        for (let i = 0; i < a.array.length; i++) { if (!Number.isFinite(a.array[i])) { const n = []; for (let p = o; p; p = p.parent) { if (p.userData?.info) { n.push(p.userData.info) } } out.push(`${n.join('<') || '(none)'} ${o.type} ${a.count}`); break } }
      })
      return out
    })
    console.log(bad.join('\n') || 'no NaN')
  }
  if (flag('calls')) {
    // Count the table view's draw calls by the labelled group each object belongs to.
    // --at living, --at veranda: the measure's living-room or veranda-pond viewpoint instead of the table.
    const at = opt('at', 'table')
    await page.evaluate((at) => {
      const g = window.__bonsai; const d = g.debug
      if (at === 'gate') {
        // The measure's gate viewpoint.
        g.setSpeed(0); d.quality(true)
        d.sky({ day: 66, hour: 16.3, weather: 'fair' }); d.door('mon', 1)
        d.stand(25.7, -2.6, Math.PI / 2, 0.02)
      } else if (at === 'living') {
        g.setSpeed(0); d.quality(true)
        d.sky({ day: 74, hour: 15.5, weather: 'clear' }); d.door('chanomaWest', 1); d.door('fusuma', 1)
        d.stand(9.2, -2.8, Math.PI + 0.08, -0.12, true)
      } else if (at === 'kitchen' || at === 'entrance' || at === 'hearth') {
        g.setSpeed(0); d.quality(true)
        d.sky({ day: 74, hour: 11, weather: 'clear' })
        if (at === 'kitchen') { d.stand(13.3, 2.4, -Math.PI / 2, 0.05) } else if (at === 'entrance') { d.door('genkan', 1); d.stand(19.8, -2.5, Math.PI / 2, -0.12) } else { d.door('chanomaWest', 1); d.stand(8.6, -3.0, Math.PI, -0.3, true) }
      } else if (at === 'veranda') {
        // The measure's veranda-pond viewpoint.
        g.setSpeed(0); d.quality(true)
        d.sky({ day: 40, hour: 12, weather: 'clear' }); d.stand(2.5, 6.3, Math.PI, -0.38)
      } else { d.sky({ day: 40, hour: 10, weather: 'fair' }) }
      document.documentElement.classList.add('bonsai-filming')
    }, at)
    await page.waitForTimeout(4000)
    const res = await page.evaluate(async () => {
      const g = window.__bonsai
      const r = g.renderer
      const counts = new Map()
      const label = (o) => {
        const names = []
        for (let p = o; p; p = p.parent) { if (p.userData?.info) { names.push(p.userData.info) } else if (p.name && p.parent?.type === 'Scene') { names.push(`#${p.name}`) } }
        const mat = Array.isArray(o.material) ? 'multi' : (o.material?.name || o.material?.type || '?')
        const geo = o.geometry?.type ?? '?'
        const none = names.length ? '' : ` {${o.parent?.type}/${o.parent?.parent?.type} ${geo} ${o.renderOrder} ${o.material?.color?.getHexString?.()}}`
        return `${names.slice(0, 2).join('<') || '(none)'} ${o.type} ${mat}${none}`
      }
      const orig = r.renderBufferDirect
      const tops = new Map()
      const zoneOf = new Map()
      for (const [z, grp] of Object.entries(g.house?.groups ?? {})) { if (grp) { zoneOf.set(grp, z) } }
      let total = 0
      const glass = new Set()
      r.renderBufferDirect = function (cam, scene, geo, mat, obj) {
        total++
        // A material that lets light through (transmission) makes three draw every opaque thing twice.
        if (mat.transmission > 0) { glass.add(label(obj)) }
        const k = label(obj) + (cam !== g.camera ? ` [${cam.type}${cam.layers?.mask}]` : '')
        const chain = []
        for (let p = obj; p; p = p.parent) { if (p.userData?.info) { chain.push(p.userData.info) } else if (p.name && p.parent?.type === 'Scene') { chain.push(`#${p.name}`) } }
        let zone = ''
        for (let p = obj; p; p = p.parent) { if (zoneOf.has(p)) { zone = zoneOf.get(p); break } }
        const top = `${zone ? zone.toUpperCase() + ':' : ''}${chain.slice(-2).reverse().join('>') || '(none)'}` + (cam !== g.camera ? ' [shadow]' : '')
        const t = tops.get(top) ?? { n: 0, tris: 0, objs: new Set() }
        t.objs.add(obj.id); t.n++; t.tris += (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3 * (obj.count ?? 1)
        tops.set(top, t)
        const c = counts.get(k) ?? { n: 0, tris: 0, objs: new Set() }
        c.objs.add(obj.id); c.n++
        const idx = geo.index ? geo.index.count : geo.getAttribute('position').count
        c.tris += idx / 3 * (obj.count ?? 1)
        counts.set(k, c)
        return orig.apply(this, arguments)
      }
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
      counts.clear(); tops.clear(); total = 0
      await new Promise(done => requestAnimationFrame(done))
      r.renderBufferDirect = orig
      // calls, triangles, then how many objects made those calls (fewer than the calls: some drawn twice, as in a transmission pass).
      const fmt = ([k, v]) => `${String(v.n).padStart(4)} ${String(Math.round(v.tris)).padStart(8)} ${String(v.objs?.size ?? '').padStart(3)}  ${k}`
      const byCalls = [...tops.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 25).map(fmt)
      const zones = new Map()
      for (const [k, v] of tops) { const z = k.includes(':') ? k.split(':')[0] : '(outside house)'; const t = zones.get(z) ?? { n: 0, tris: 0, objs: new Set() }; t.n += v.n; t.tris += v.tris; for (const o of v.objs) { t.objs.add(o) } zones.set(z, t) }
      byCalls.unshift(...[...zones.entries()].sort((a, b) => b[1].n - a[1].n).map(fmt), '--')
      const byTris = [...tops.entries()].sort((a, b) => b[1].tris - a[1].tris).slice(0, 15).map(fmt)
      return { glass: [...glass], total, byCalls, byTris, info: g.debug.info(), rows: [...counts.entries()].sort((a, b) => b[1].n - a[1].n).map(fmt) }
    })
    console.log(`total ${res.total} (info calls ${res.info.calls}, tris ${res.info.triangles})`)
    if (res.glass.length) { console.log('transmission (every opaque thing drawn twice): ' + res.glass.join('; ')) }
    console.log('-- by group, calls\n' + res.byCalls.join('\n'))
    console.log('-- by group, triangles\n' + res.byTris.join('\n'))
    console.log('-- by label\n' + res.rows.join('\n'))
  } else if (process.argv.includes('--probe')) {
    // The room's photograph (the environment indoors): its brightness, and any pixel that is not a number.
    const res = await page.evaluate(async () => {
      const g = window.__bonsai
      const out = []
      const shot = () => {
        const c = g.renderer.domElement
        const k = document.createElement('canvas'); k.width = 64; k.height = 40
        const x = k.getContext('2d'); x.drawImage(c, 0, 0, 64, 40)
        const d = x.getImageData(0, 0, 64, 40).data
        let s = 0; for (let i = 0; i < d.length; i += 4) { s += d[i] + d[i + 1] + d[i + 2] }
        return (s / (d.length / 4) / 3).toFixed(1)
      }
      const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
      await frame(); out.push('as is ' + shot())
      const env = g.scene.environment
      g.scene.environment = null; await frame(); out.push('no env ' + shot())
      g.scene.environment = env; await frame()
      let n = 0; let nan = 0
      g.scene.traverse(o => { const a = o.geometry?.getAttribute?.('uv'); if (!a) { return } n++; for (let i = 0; i < a.array.length; i++) { if (!Number.isFinite(a.array[i])) { nan++; break } } })
      out.push(`uv sets ${n} with nan ${nan}`)
      const mats = new Map()
      g.scene.traverse(o => { if (o.isMesh && !Array.isArray(o.material)) { const k = o.material.name || o.material.type; if (!mats.has(k)) { mats.set(k, new Set()) } mats.get(k).add(o.material) } })
      for (const [k, set] of mats) {
        for (const m of set) { m.visible = false }
        g.refreshEnv(true); await frame(); await frame()
        out.push(`without ${k}: ${shot()}`)
        for (const m of set) { m.visible = true }
      }
      g.refreshEnv(true); await frame(); await frame(); out.push('again ' + shot())
      g.scene.traverse(o => { if (o.material?.anisotropy > 0) { out.push(o.userData.info ?? o.parent?.userData?.info ?? '?'); o.material.anisotropy = 0 } })
      g.refreshEnv(true); await frame(); await frame(); out.push('no anisotropy ' + shot())
      return out.join(' | ')
    })
    console.log(res)
  } else {
    await page.evaluate(() => document.documentElement.classList.add('bonsai-filming'))
    for (const v of views) {
      const at = VIEWS[v]
      for (const hour of (opt('hours', '') ? hours : at.hours ?? hours)) {
        const world = { day: at.day ?? 74, hour, weather: at.weather ?? 'clear', ...(at.snow ? { snow: at.snow } : {}), ...(at.wet ? { wet: at.wet } : {}) }
        const file = join(out, `${v}-${hour}.png`)
        if (at.cam) {
          const [eye, look, lens] = at.cam
          const data = await page.evaluate(async ({ eye, look, lens, world, doors }) => {
            const g = window.__bonsai
            g.debug.door('south', 1)
            g.film.play({ name: 'look', duration: 2, world: { ...world, doors: { south: 1, ...doors } }, camera: [{ t: 0, eye, at: look, lens }, { t: 2, eye, at: look, lens }], look: { dof: 0, grain: 0, vignette: 0, rolloff: 0 } }, { paused: true, size: [1440, 900] })
            for (let i = 0; i < 6; i++) { g.film.step(0.1); await new Promise(r => setTimeout(r, 120)) }
            await new Promise(r => setTimeout(r, 600))
            g.film.step(0.05)
            const d = g.film.frame()
            g.film.stop()
            return d
          }, { eye, look, lens, world, doors: at.doors })
          writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'))
        } else {
          await page.evaluate(({ world, stand, doors, table }) => {
            const g = window.__bonsai
            g.debug.sky(world)
            for (const id of ['south', 'west', 'fusuma', 'chanomaWest', 'chanomaDaidokoro', 'genkanChanoma', 'genkanDaidokoro', 'genkan', 'katte']) { g.debug.door(id, doors[id] ?? 0) }
            g.debug.door('south', 1)
            for (const [id, v] of Object.entries(doors)) { g.debug.door(id, v) }
            // The table: the view the page opens on, so it is shot first, before the eye has moved.
            if (!table) { g.debug.stand(...stand) }
          }, { world, stand: at.stand, doors: at.doors, table: !!at.table })
          await page.waitForTimeout(2600)
          await page.screenshot({ path: file })
        }
        console.log(file)
      }
    }
  }
  if (errors.length) { console.warn(`page errors:\n  ${[...new Set(errors)].slice(0, 12).join('\n  ')}`) }
  await context.close()
} finally {
  await browser.close()
  stopServer()
}
