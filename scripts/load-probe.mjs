// A first probe of what the measure does not see: how long the page takes to
// stand, how long the main thread is blocked while it does (long tasks), and
// what a frame costs at a laptop's pixel density. Run after `npm run build`:
//   node scripts/load-probe.mjs
// Three passes: 1440x900 at pixel ratio 1, at pixel ratio 2, and at ratio 1
// with the processor slowed four times (roughly a laptop).
import { chromium } from '@playwright/test'
import { launchOptions, uncappedArgs } from './chrome.mjs'
import { spawn } from 'node:child_process'
const srv = spawn('npx', ['vite', 'preview', '--port', '4297', '--strictPort'], { stdio: 'ignore' })
await new Promise(r => setTimeout(r, 2500))
const browser = await chromium.launch(launchOptions(uncappedArgs))
for (const [name, dsf, thr] of [['dpr1', 1, 1], ['dpr2', 2, 1], ['dpr1-cpu4x', 1, 4]]) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: dsf })
  const page = await ctx.newPage()
  if (thr > 1) { const c = await ctx.newCDPSession(page); await c.send('Emulation.setCPUThrottlingRate', { rate: thr }) }
  await page.addInitScript(() => {
    window.__long = []; new PerformanceObserver(l => { for (const e of l.getEntries()) {window.__long.push([Math.round(e.startTime), Math.round(e.duration)])} }).observe({ entryTypes: ['longtask'] })
  })
  const t0 = Date.now()
  await page.goto('http://localhost:4297/?notour')
  await page.waitForFunction(() => !!window.__bonsai, null, { timeout: 180000 })
  const tGame = Date.now() - t0
  await page.waitForFunction(() => !!window.__bonsai?.debug.land() && !!window.__bonsai.debug.drive?.(), null, { timeout: 180000 })
  const tLand = Date.now() - t0
  await page.waitForFunction(() => window.__bonsai.debug.settled(), null, { timeout: 180000, polling: 100 })
  const tSettled = Date.now() - t0
  await page.evaluate(() => window.__bonsai.debug.measuring?.(true))
  await page.evaluate(() => window.__bonsai.debug.perfReset())
  await page.waitForTimeout(4000)
  const p = await page.evaluate(() => window.__bonsai.debug.perf())
  const long = await page.evaluate(() => window.__long)
  const tot = long.reduce((a, b) => a + b[1], 0)
  console.log(name, { tGame, tLand, tSettled, fps: p.fps, gpu: p.gpuMs, cpu: p.cpuMs.median, size: p.size, pr: p.pixelRatio, longTasks: long.length, longTotalMs: tot, worst: long.sort((a, b) => b[1] - a[1]).slice(0, 8) })
  await ctx.close()
}
await browser.close(); srv.kill()
