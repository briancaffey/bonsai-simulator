// Photograph the variation workshop (/?vary): every exhibit from a visitor's
// standing eye, close on the old and on the new at a hand's breadth, and in
// raking light; then a contact sheet of them all. Into look-out/vary/.
//
//   npm run build && npx vite preview --port 4184 --strictPort &
//   BASE_URL=http://localhost:4184 node scripts/vary-look.mjs [exhibit ...] [--far] [--mask]
//
// --far shows the new at its far level of detail; --mask shows the weather
// masks as colour (dirt red, moss green, bleach blue, wear white).
//
// Uses the installed Chrome on the graphics card (scripts/chrome.mjs) and
// refuses to go on in software rendering.
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launchOptions, rendererOf, isSoftware } from './chrome.mjs'

const base = process.env.BASE_URL || `http://localhost:${process.env.PORT || 4184}`
const args = process.argv.slice(2)
const far = args.includes('--far')
const mask = args.includes('--mask')
const tag = (far ? '-far' : '') + (mask ? '-mask' : '')
const only = args.filter(a => !a.startsWith('--'))
const out = join('look-out', 'vary')
mkdirSync(out, { recursive: true })

const browser = await chromium.launch(launchOptions())
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', e => errors.push(e.message))
await page.goto(`${base}/?vary`)
const renderer = await rendererOf(page)
if (isSoftware(renderer)) { console.error(`software rendering (${renderer}); not looking`); await browser.close(); process.exit(1) }
await page.waitForFunction(() => window.__vary?.ready, null, { timeout: 120_000 })
if (mask) { await page.evaluate(() => window.__vary.mask(true)) }
const names = only.length ? only : await page.evaluate(() => window.__vary.names())
const views = await page.evaluate(() => window.__vary.views())
const shots = []
for (const name of names) {
  for (const view of views) {
    await page.evaluate(([n, v, l]) => window.__vary.show(n, v, l), [name, view, far ? 'far' : 'mid'])
    const file = join(out, `${name}-${view}${tag}.png`)
    await page.screenshot({ path: file })
    shots.push({ name, view, file })
    console.log(file)
  }
}
const stats = await page.evaluate(() => window.__vary.stats())
writeFileSync(join(out, 'stats.json'), JSON.stringify(stats, null, 2))

// The contact sheet: a row per exhibit, a column per view.
const cell = 360
const html = `<html><body style="margin:0;background:#222;font:13px sans-serif;color:#ddd">
${names.map(n => `<div style="display:flex;align-items:center"><div style="width:90px;padding:4px">${n}<br><small>old ${stats[n].old.calls}/${stats[n].old.tris}<br>new ${stats[n].new.calls}/${stats[n].new.tris}<br>far ${stats[n].far.tris}</small></div>${
  shots.filter(s => s.name === n).map(s => `<img style="width:${cell}px;height:${cell * 900 / 1440}px;margin:1px" src="data:image/png;base64,${readFileSync(s.file).toString('base64')}">`).join('')}</div>`).join('\n')}
</body></html>`
const sheet = await browser.newPage({ viewport: { width: 90 + (cell + 2) * views.length, height: 400 } })
await sheet.setContent(html)
await sheet.screenshot({ path: join(out, `contact${tag}.png`), fullPage: true })
console.log(join(out, `contact${tag}.png`))
console.log(JSON.stringify(stats))
if (errors.length) { console.error('page errors:', errors) }
await browser.close()
