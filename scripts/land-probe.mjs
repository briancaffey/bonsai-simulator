// What the land costs at a measured viewpoint: calls and triangles with each
// of the land's parts hidden in turn. For the land's own work, not the measure.
//   BASE_URL=http://localhost:4193 node scripts/land-probe.mjs aerial gate
import { chromium } from '@playwright/test'
import { launchOptions, uncappedArgs } from './chrome.mjs'
const PI = Math.PI
// As in scripts/measure.mjs (importing it would run it).
const VIEWPOINTS = [
  { name: 'table', world: { weather: 'fair' }, eye: { table: true } },
  { name: 'living-room', world: { day: 74, hour: 15.5, weather: 'clear', doors: { chanomaWest: 1, fusuma: 1 } }, eye: { stand: [9.2, -2.8, PI + 0.08, -0.12, true] } },
  { name: 'veranda-pond', world: { day: 40, hour: 12, weather: 'clear' }, eye: { stand: [2.5, 6.3, PI, -0.38] } },
  { name: 'gate', world: { day: 66, hour: 16.3, weather: 'fair', doors: { mon: 1 } }, eye: { stand: [25.7, -2.6, PI / 2, 0.02] } },
  { name: 'east-yard', world: { day: 20, hour: 10, weather: 'fair' }, eye: { stand: [21.5, -8.8, 2.1, -0.02] } },
  { name: 'aerial', world: { day: 12, hour: 9.5, weather: 'fair' }, eye: { aloft: [-0.853, 1.12, 140] } }
]
const base = process.env.BASE_URL || 'http://localhost:4193'
const names = process.argv.slice(2)
const browser = await chromium.launch(launchOptions(uncappedArgs))
for (const vp of VIEWPOINTS.filter(v => !names.length || names.includes(v.name))) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto(`${base}/?notour`)
  await page.waitForFunction(() => !!window.__bonsai?.debug.land(), null, { timeout: 120_000 })
  await page.evaluate((vp) => {
    const g = window.__bonsai; const d = g.debug; const w = vp.world
    g.setSpeed(0); d.quality(true)
    d.sky({ day: w.day, hour: w.hour, weather: w.weather, snow: w.snow, wet: w.wet })
    for (const [id, open] of Object.entries(w.doors ?? {})) { d.door(id, open) }
    const e = vp.eye
    if (e.table) { d.orbit(0) }
    if (e.stand) { d.stand(...e.stand) }
    if (e.aloft) { d.aloft(...e.aloft) }
  }, vp)
  await page.waitForTimeout(5000)
  if (process.env.SCENE) { await page.evaluate(() => { window.__SCENE = true }) }
  const res = await page.evaluate(async () => {
    const d = window.__bonsai.debug
    const land = d.land()
    const read = async () => { d.perfReset(); await new Promise(r => setTimeout(r, 700)); const s = d.perf(0.5); return [Math.round(s.calls), Math.round(s.triangles)] }
    const out = { all: await read(), visible: land.group.visible }
    for (const c of land.group.children) {
      const was = c.visible; c.visible = false
      const r = await read(); c.visible = was
      out[(c.name || c.userData.info || c.type) + ':' + c.uuid.slice(0, 4)] = [out.all[0] - r[0], out.all[1] - r[1]]
    }
    if (window.__SCENE) {
      // Every part of the scene, by hiding it from the camera through its layers (visibility is reset each frame).
      const scene = land.group.parent
      const hide = async (o) => {
        const saved = []
        o.traverse(x => { saved.push([x, x.layers.mask]); x.layers.set(30) })
        const r = await read()
        for (const [x, m] of saved) { x.layers.mask = m }
        return [out.all[0] - r[0], out.all[1] - r[1]]
      }
      for (const c of scene.children) {
        const k = (c.name || c.type) + ':' + c.uuid.slice(0, 4)
        out['S ' + k] = await hide(c)
        if (c.children.length > 3 && c !== land.group) {
          for (const cc of c.children) { const v = await hide(cc); if (v[0] > 1) { out['  ' + k + '/' + (cc.name || cc.userData.info || cc.type) + ':' + cc.uuid.slice(0, 4)] = v } }
        }
      }
    }
    return out
  })
  console.log(vp.name, JSON.stringify(res))
  await page.close()
}
await browser.close()
