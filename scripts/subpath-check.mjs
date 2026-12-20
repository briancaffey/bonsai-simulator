// Is the build deployable under a sub-path? GitHub Pages serves a project
// site at https://<user>.github.io/<repository>/, so every URL the page asks
// for must be relative (vite.config.ts, `base: './'`). This serves dist/
// under /bonsai-simulator/ and loads the simulator, ?shelf and ?vary in it:
// every request must stay under the sub-path and this host, none may fail,
// the fonts must load, and each page must come up without an error.
//
//   npm run build && npm run check:subpath          (--port n, 4293; --base /x/)
//
// It needs the graphics card for the game to come up (docs/A2.md).

import { readFileSync, readdirSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { launchOptions } from './chrome.mjs'
import { serveDist } from './lib/serve.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback }
const base = opt('base', '/bonsai-simulator/')
const port = Number(opt('port', 4293))
const problems = []

// What the built files say, before anything is served: no root-absolute URL to an asset.
const dist = join(root, 'dist')
const html = readFileSync(join(dist, 'index.html'), 'utf8')
for (const m of html.matchAll(/(?:src|href)="(\/[^"/][^"]*)"/g)) { problems.push(`index.html asks for ${m[1]} from the root`) }
for (const f of readdirSync(join(dist, 'assets'))) {
  const text = readFileSync(join(dist, 'assets', f), 'utf8')
  for (const m of text.matchAll(/url\(\s*['"]?(\/[^'")/][^'")]*)/g)) { problems.push(`${f}: url(${m[1]}) from the root`) }
  for (const m of text.matchAll(/["'`](\/(?:assets|fonts)\/[^"'`]+)["'`]/g)) { problems.push(`${f}: ${m[1]} from the root`) }
}

const { url, stop } = await serveDist(root, { port, base })
const host = new URL(url).host
const browser = await chromium.launch(launchOptions())
const pages = [
  { name: 'the simulator', query: '?notour', ready: () => !!window.__bonsai },
  { name: '?shelf', query: '?shelf=mossCushion', ready: () => !!window.__shelf },
  { name: '?vary', query: '?vary', ready: () => document.querySelectorAll('canvas').length > 0 }
]
try {
  for (const p of pages) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await context.newPage()
    const seen = []
    page.on('pageerror', e => problems.push(`${p.name}: page error ${e.message}`))
    page.on('requestfailed', r => problems.push(`${p.name}: ${r.url()} failed (${r.failure()?.errorText})`))
    page.on('response', r => { if (r.status() >= 400) { problems.push(`${p.name}: ${r.url()} answered ${r.status()}`) } })
    page.on('request', r => {
      const u = new URL(r.url())
      if (u.protocol === 'data:' || u.protocol === 'blob:') { return }
      seen.push(u.pathname)
      if (u.host !== host) { problems.push(`${p.name}: asked another host, ${r.url()}`) } else if (!u.pathname.startsWith(base)) { problems.push(`${p.name}: ${u.pathname} is outside ${base}`) }
    })
    await page.goto(url + p.query)
    try { await page.waitForFunction(p.ready, null, { timeout: 120_000 }) } catch { problems.push(`${p.name}: did not come up within two minutes`) }
    await page.waitForTimeout(1500)
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready
      return [...document.fonts].map(f => ({ family: f.family, status: f.status }))
    })
    const montserrat = fonts.filter(f => /montserrat/i.test(f.family))
    if (montserrat.some(f => f.status === 'error')) { problems.push(`${p.name}: a font failed: ${JSON.stringify(montserrat)}`) }
    const fontFiles = seen.filter(s => s.endsWith('.woff2'))
    console.log(`${p.name}: ${seen.length} requests, all under ${base}${fontFiles.length ? `; fonts ${fontFiles.map(f => f.split('/').pop()).join(', ')}` : '; no font requested yet'} (${montserrat.map(f => f.status).join(', ') || 'none declared'})`)
    await context.close()
  }
} finally {
  await browser.close()
  stop()
}
if (problems.length) {
  console.log(`\n${problems.length} problem${problems.length > 1 ? 's' : ''} under ${base}:`)
  for (const p of [...new Set(problems)]) { console.log(`- ${p}`) }
  process.exit(1)
}
console.log(`\nthe build works under ${base}`)
