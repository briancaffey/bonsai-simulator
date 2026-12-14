// Photograph the shelf of surfaces: every surface under each light, and in
// the near, far, grazing and run (eight pieces side by side) views at noon,
// into look-out/shelf/ (or --out), with a contact sheet per light and a
// table of sizes, memory and baking time.
//
//   npm run build && node scripts/shelf-look.mjs
//   BASE_URL=http://localhost:5183 node scripts/shelf-look.mjs --only moss --lights noon,wet --views default,near --out look-out/moss
//
// Without BASE_URL it serves the build itself on PORT (4183) and stops it after.
import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { launchOptions, rendererOf, isSoftware } from './chrome.mjs'

const args = process.argv.slice(2)
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d }
const port = Number(process.env.PORT || 4183)
const base = process.env.BASE_URL || `http://localhost:${port}`
const out = opt('out', 'look-out/shelf')
mkdirSync(out, { recursive: true })

let server = null
if (!process.env.BASE_URL) {
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { stdio: 'ignore' })
  for (let i = 0; i < 60; i++) {
    try { await fetch(base); break } catch { await new Promise(r => setTimeout(r, 500)) }
  }
}

const browser = await chromium.launch(launchOptions())
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') { errors.push(m.text().slice(0, 600)) } })
try {
  await page.goto(base + '/?shelf')
  const renderer = await rendererOf(page)
  console.log('renderer:', renderer)
  if (isSoftware(renderer)) { throw new Error('software renderer: refusing to photograph') }
  await page.waitForFunction(() => !!window.__shelf, null, { timeout: 60_000 })
  const only = opt('only', '')
  const names = (await page.evaluate(() => window.__shelf.names())).filter(n => !only || only.split(',').some(o => n.toLowerCase().startsWith(o.toLowerCase())))
  const lights = opt('lights', 'noon,overcast,low,wet').split(',')
  const views = opt('views', 'default,near,far,grazing,run').split(',')
  const settle = async () => {
    const f = await page.evaluate(() => window.__shelf.frames())
    await page.waitForFunction(n => window.__shelf.frames() > n + 3, f)
  }
  const shots = []
  for (const n of names) {
    for (const l of lights) {
      for (const v of views) {
        if (v !== 'default' && l !== 'noon' && !args.includes('--all')) { continue }
        await page.evaluate(([n, l, v]) => { window.__shelf.light(l); window.__shelf.view(v); window.__shelf.show(n) }, [n, l, v])
        await settle()
        const file = `${out}/${n}-${l}-${v}.png`
        await page.screenshot({ path: file })
        shots.push({ n, l, v, file })
      }
    }
    process.stdout.write(n + ' ')
  }
  console.log()
  const stats = await page.evaluate(() => window.__shelf.stats())
  const info = await page.evaluate(() => window.__shelf.info())
  // The bake alone, with every shader already compiled: the best of three.
  const warm = {}
  for (let k = 0; k < 3; k++) {
    for (const w of await page.evaluate(() => window.__shelf.warm())) { warm[w.name] = Math.min(warm[w.name] ?? Infinity, w.ms) }
  }
  writeFileSync(`${out}/stats.json`, JSON.stringify({ stats, warm, info, errors }, null, 2))
  console.log('surfaces baked:', stats.surfaces.length, 'texture MB:', stats.mb.toFixed(1))
  console.log('name           size         memory   first  warm')
  for (const s of stats.surfaces) { console.log(`${s.name.padEnd(14)} ${String(s.size[0] + '×' + s.size[1]).padEnd(10)} ${s.mb.toFixed(2).padStart(6)} MB ${s.ms.toFixed(0).padStart(5)} ms ${warm[s.name].toFixed(1).padStart(5)} ms`) }

  // Contact sheets: one per light (default view), and one of the noon views.
  const sheet = async (title, pick, file, cols = 6) => {
    const list = shots.filter(pick)
    if (!list.length) { return }
    const html = `<html><body style="margin:0;background:#222;color:#ddd;font:12px system-ui"><div style="padding:6px 8px">${title}</div><div style="display:grid;grid-template-columns:repeat(${cols},1fr);gap:4px;padding:4px">` +
      list.map(s => `<figure style="margin:0"><img style="width:100%;display:block" src="${s.file.split('/').pop()}"><figcaption style="padding:2px 4px">${s.n} · ${s.l} · ${s.v}</figcaption></figure>`).join('') + '</div></body></html>'
    const p2 = await browser.newPage({ viewport: { width: 1800, height: 1000 } })
    // A page beside the pictures, so the sheet loads them as files rather than one huge page.
    const htmlFile = file.replace(/\.png$/, '.html')
    writeFileSync(htmlFile, html)
    await p2.goto('file://' + resolve(htmlFile))
    await p2.screenshot({ path: file, fullPage: true })
    await p2.close()
  }
  for (const l of lights) { await sheet(`shelf · ${l}`, s => s.l === l && s.v === 'default', `${out}/sheet-${l}.png`) }
  await sheet('shelf · noon · near, far, grazing', s => s.l === 'noon' && s.v !== 'default' && s.v !== 'run', `${out}/sheet-views.png`, 6)
  await sheet('shelf · noon · runs of eight', s => s.l === 'noon' && s.v === 'run', `${out}/sheet-run.png`, 6)
  if (errors.length) { console.log(`${errors.length} PAGE ERRORS (see stats.json); first:\n` + errors[0]); process.exitCode = 1 }
} finally {
  await browser.close()
  if (server) { server.kill() }
}
