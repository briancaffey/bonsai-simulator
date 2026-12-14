// "What is this?" on everything: stand at places all over the property,
// walk the scene graph from each (only what is drawn from there is visible),
// and say for every visible mesh which entry of things.ts asking about it
// would open. Those that answer to nothing are listed by name and place,
// with a count by place; so are keys that have no entry in a language.
//
//   node scripts/ask-audit.mjs                 (after npm run build)
//   node scripts/ask-audit.mjs --json out.json also write every row
//   node scripts/ask-audit.mjs --all           list the meshes that answer too
//
// A piece whose triangles say more than one place on the card's second line
// (a gutter half over the garden) is listed too.
//
//   node scripts/ask-audit.mjs --look look-out  open the card on a few things
//                                              and save a picture of each
//
// Options: --port (4202), --url <running app>. Uses the graphics card
// (scripts/chrome.mjs); CHROME_PATH or the installed Chrome.
// A merged mesh (roomFabric.ts) is listed by the runs of it that each named
// piece occupies; instanced and batched meshes once, by kind.

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { launchOptions } from './chrome.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && i + 1 < args.length && !args[i + 1].startsWith('--') ? args[i + 1] : fallback
}
const flag = name => args.includes(`--${name}`)
const port = Number(opt('port', 4202))
const PI = Math.PI

/** Where to stand: on foot [x, z, yaw, pitch, kneel], or aloft [round, down, distance]; doors opened first. */
const PLACES = [
  { name: 'table' },
  { name: 'bonsai room', stand: [-2.5, 2.5, 0.7, -0.1] },
  { name: 'living room', stand: [9.2, -2.8, PI + 0.08, -0.12, true], doors: { chanomaWest: 1, fusuma: 1 } },
  { name: 'kitchen', stand: [15.5, 2.5, PI / 2, -0.1] },
  { name: 'entrance', stand: [15.5, -2.5, PI / 2, -0.1] },
  { name: 'pond garden', stand: [2.5, 6.3, PI, -0.38] },
  { name: 'dry garden', stand: [-6.5, -2, 0, -0.2] },
  { name: 'gate', stand: [25.7, -2.6, PI / 2, 0.02], doors: { mon: 1 } },
  { name: 'east yard', stand: [21.5, -8.8, 2.1, -0.02] },
  { name: 'glazed veranda', stand: [3.9, -9, PI + 0.3, -0.1] },
  { name: 'glazed veranda, the sitting place', stand: [4.4, -21, PI - 0.15, -0.35] },
  { name: 'corridor A', stand: [3.6, -6.0, PI / 2, -0.15] },
  { name: 'the court door\'s stone', stand: [-1.2, -10.5, 0.15, -0.3] },
  { name: 'guests\' hall', stand: [16.2, -6.5, PI / 2, -0.05], doors: { toritsugiRoka: 1 } },
  { name: 'tsugi-no-ma', stand: [9.5, -11.5, 0, -0.1, true], doors: { ranmaA: 1, ranmaB: 1, tsuginomaEn: 1 } },
  { name: 'butsuma', stand: [8, -24, PI, -0.1] },
  { name: 'butsuma altar', stand: [10.3, -23.3, -PI / 2, -0.12] },
  { name: 'store', stand: [12.5, -30, PI / 2, -0.1] },
  { name: 'workroom', stand: [7.5, -31, PI / 2, -0.15] },
  { name: 'corridor', stand: [16.3, -8, 0, -0.05] },
  { name: 'bath', stand: [17.5, -27, 0, -0.15], doors: { yudono: 1 } },
  { name: 'court', stand: [-2.5, -25, PI + 0.25, -0.05] },
  { name: 'yard', stand: [21.5, -49, 2.29, -0.05] },
  { name: 'aerial', aloft: [-0.853, 1.12, 140] }
]

async function waitFor (u, ms) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try { if ((await fetch(u)).ok) { return true } } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 300))
  }
  return false
}

/** The keys of things.ts, by language. */
function thingKeys () {
  const src = readFileSync(resolve(root, 'src/lib/bonsai/things.ts'), 'utf8')
  const out = {}
  for (const lang of ['en', 'ja', 'zh']) {
    const a = src.indexOf(`const ${lang}: Record<string, Thing> = {`)
    const b = src.indexOf('\n}\n', a)
    out[lang] = new Set([...src.slice(a, b).matchAll(/^\s+'?([\w-]+)'?: \{ name:/gm)].map(m => m[1]))
  }
  return out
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

/**
 * Things to open the card on, for --look: where to stand, and the key to
 * point at (a prefix ending in ':' takes the first key that begins so).
 */
const LOOKS = [
  { file: 'tatami', key: 'tatami', stand: [-1.5, 1.5, 0.6, -0.75] },
  { file: 'bonsai', key: 'species:', table: true },
  { file: 'tool', key: 'shears', table: true },
  { file: 'teacup', key: 'yunomi', stand: [8.95, 1.4, PI, -0.7, true] },
  { file: 'gutter', key: 'toi', stand: [-6.5, 0, 1.57, 0.4] },
  { file: 'pine', key: 'matsu', stand: [-6.5, 2, 3.14, 0.2] },
  { file: 'forest', key: 'hinoki', stand: [-6.5, -2, 0, 0.1] }
]

const browser = await chromium.launch(launchOptions([]))
const rows = new Map()
const lookDir = opt('look', '')
if (lookDir) {
  try {
    mkdirSync(lookDir, { recursive: true })
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
    await context.addInitScript(() => { try { localStorage.setItem('bonsai-tour', '1') } catch { /* fine */ } })
    const page = await context.newPage()
    await page.goto(url + '?notour')
    await page.waitForFunction(() => window.__bonsai?.debug?.settled(), null, { timeout: 120_000, polling: 500 })
    await page.evaluate(() => window.__bonsai.debug.sky({ hour: 11, weather: 'clear' }))
    for (const l of LOOKS) {
      await page.evaluate((l) => {
        const d = window.__bonsai.debug
        window.__bonsai.closeAbout()
        for (const [id, open] of Object.entries(l.doors ?? {})) { d.door(id, open) }
        if (l.stand) { d.stand(...l.stand) } else if (window.__bonsai.state.walk) { window.__bonsai.setWalk(false) }
      }, l)
      await page.waitForTimeout(2500)
      // Ask about it where it is on the screen (as a right-click there would): a prefix is looked for over a grid, as find() does for a whole key.
      const got = await page.evaluate((key) => {
        const g = window.__bonsai; const d = g.debug
        const c = g.renderer.domElement.getBoundingClientRect()
        if (!key.endsWith(':')) {
          const at = d.find(key)
          return at ? d.askAt((at.x - c.left) / c.width * 2 - 1, 1 - (at.y - c.top) / c.height * 2) : null
        }
        for (let r = 0; r <= 0.6; r += 0.05) {
          for (let k = 0; k < Math.max(1, Math.round(r * 40)); k++) {
            const t = k / Math.max(1, Math.round(r * 40)) * Math.PI * 2
            const got = d.askAt(Math.cos(t) * r, Math.sin(t) * r)
            if (got?.startsWith(key)) { return got }
          }
        }
        g.closeAbout()
        return null
      }, l.key)
      if (!got) { console.log(`${l.file}: no ${l.key} to be seen from there`); continue }
      await page.waitForSelector('[data-testid="bonsai-about-view"]', { timeout: 10_000 })
      await page.waitForFunction(() => window.__bonsai.debug.look()?.ready, null, { timeout: 20_000, polling: 200 })
      await page.waitForTimeout(600)
      const card = page.locator('.about__card')
      await card.screenshot({ path: join(lookDir, `${l.file}.png`) })
      // Held still, the picture should not change: no wind, no rain, nothing settling.
      await page.getByTestId('bonsai-about-reset').click()
      await page.waitForTimeout(400)
      const a = await page.evaluate(() => window.__bonsai.debug.look().print)
      await page.waitForTimeout(1200)
      const b = await page.evaluate(() => window.__bonsai.debug.look().print)
      const name = await page.locator('#bonsai-about-name').textContent()
      const where = await page.locator('.about__where').textContent().catch(() => '')
      console.log(`${l.file.padEnd(8)} ${String(name).padEnd(22)} ${String(where).padEnd(34)} ${a === b ? 'still' : 'MOVES'}`)
      await page.evaluate(() => window.__bonsai.closeAbout())
    }
  } finally {
    await browser.close()
    stopServer()
  }
  process.exit(0)
}
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
  await context.addInitScript(() => { try { localStorage.setItem('bonsai-tour', '1') } catch { /* fine */ } })
  const page = await context.newPage()
  await page.goto(url + '?notour')
  await page.waitForFunction(() => window.__bonsai?.debug?.settled(), null, { timeout: 120_000, polling: 500 })
  for (const p of PLACES) {
    await page.evaluate((p) => {
      const d = window.__bonsai.debug
      for (const [id, open] of Object.entries(p.doors ?? {})) { d.door(id, open) }
      if (p.stand) { d.stand(...p.stand) } else if (p.aloft) { d.aloft(...p.aloft) } else if (window.__bonsai.state.walk) { window.__bonsai.setWalk(false) }
    }, p)
    await page.waitForTimeout(2500)
    const got = await page.evaluate(() => window.__bonsai.debug.askAudit())
    for (const r of got) {
      const id = r.id + r.path
      if (!rows.has(id)) { rows.set(id, { ...r, from: p.name }) }
    }
    if (p.aloft) { await page.evaluate(() => window.__bonsai.leaveAerial?.()) }
  }
} finally {
  await browser.close()
  stopServer()
}

const keys = thingKeys()
const known = k => k.startsWith('species:') || (keys.en.has(k) && keys.ja.has(k) && keys.zh.has(k))
const all = [...rows.values()]
const nameless = all.filter(r => !r.key)
const unknown = all.filter(r => r.key && !known(r.key))
const byWhere = {}
for (const r of all) {
  const w = byWhere[r.where] ??= { answer: 0, nothing: 0, noEntry: 0, trisNothing: 0 }
  if (!r.key) { w.nothing++; w.trisNothing += r.tris } else if (!known(r.key)) { w.noEntry++ } else { w.answer++ }
}

console.log(`\n${all.length} visible meshes and merged runs, from ${PLACES.length} places`)
console.log(`answer: ${all.length - nameless.length - unknown.length}   answer to nothing: ${nameless.length}   key with no entry: ${unknown.length}\n`)
console.log('| where | answer | nothing | no entry | triangles answering nothing |')
console.log('| --- | --- | --- | --- | --- |')
for (const [w, c] of Object.entries(byWhere).sort()) { console.log(`| ${w} | ${c.answer} | ${c.nothing} | ${c.noEntry} | ${c.trisNothing.toLocaleString('en')} |`) }
if (nameless.length) {
  console.log('\nAnswer to nothing (where, triangles, path):')
  for (const r of nameless.sort((a, b) => a.where.localeCompare(b.where) || b.tris - a.tris)) { console.log(`  ${r.where.padEnd(10)} ${String(r.tris).padStart(7)}  ${r.path}  (${r.hint})`) }
}
if (unknown.length) {
  console.log('\nKeys with no entry in every language (key, where, path):')
  for (const r of unknown) { console.log(`  ${r.key.padEnd(14)} ${r.where.padEnd(10)} ${r.path}`) }
}
// A piece whose triangles answer more than one place: the card's second line changes along it.
const split = all.filter(r => r.key && r.places && Object.keys(r.places).length > 1)
if (split.length) {
  console.log('\nAnswer in more than one place (key, places sampled, path):')
  for (const r of split.sort((a, b) => a.key.localeCompare(b.key))) { console.log(`  ${r.key.padEnd(14)} ${Object.entries(r.places).map(([w, n]) => `${w} ${n}`).join(', ').padEnd(34)} ${r.path}`) }
}
if (flag('all')) {
  console.log('\nEverything (key, where, triangles, path):')
  for (const r of all.sort((a, b) => (a.key ?? '').localeCompare(b.key ?? ''))) { console.log(`  ${(r.key ?? '-').padEnd(14)} ${r.where.padEnd(10)} ${String(r.tris).padStart(7)}  ${r.path}`) }
}
const out = opt('json', '')
if (out) { writeFileSync(out, JSON.stringify(all, null, 1)); console.log(`\nrows in ${out}`) }
