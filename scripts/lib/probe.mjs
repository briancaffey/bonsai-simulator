// What the load measure (scripts/measure-load.mjs) and the startup test
// (tests/e2e/perf.spec.ts) install in the page before its own script: one
// definition of "the first frame", so the two agree. Passed to Playwright's
// addInitScript, so it must be self-contained.

/**
 * Installed before any of the page's own script. Records, against the
 * page's clock (milliseconds from navigation):
 *   firstFrame  the first requestAnimationFrame callback after the page's
 *               first WebGL draw call into the canvas itself (the default
 *               framebuffer, not a render target such as a shadow map, the
 *               PMREM's or the post pipeline's own); i.e. the first frame in
 *               which the opening view has been drawn to the screen. Taken
 *               at the WebGL level so that it holds however startup is
 *               reordered, and whether or not the game object exists yet.
 *   game        window.__bonsai first exists
 *   land        debug.land() first returns the land
 *   settled     debug.settled() first true (house, wing, land, thumbnails, the collection)
 *   long tasks  from the Long Tasks API (over 50 ms each), with their start.
 * The times are seen from a loop on rAF, so a time is when the main thread
 * was next free to notice: that is also when a visitor could.
 */
export function probe () {
  const L = window.__load = { t: {}, long: [] }
  try {
    new PerformanceObserver(list => { for (const e of list.getEntries()) { L.long.push([e.startTime, e.duration]) } }).observe({ type: 'longtask', buffered: true })
  } catch { /* no long tasks here */ }
  let drawn = false
  const draws = ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']
  const proto = window.WebGL2RenderingContext?.prototype
  const kept = {}
  const unwrap = () => { for (const k of draws) { if (kept[k]) { proto[k] = kept[k] } } }
  if (proto) {
    for (const k of draws) {
      const f = proto[k]
      if (!f) { continue }
      kept[k] = f
      proto[k] = function (...a) {
        if (!drawn && this.getParameter(this.DRAW_FRAMEBUFFER_BINDING) === null && this.canvas?.isConnected && this.canvas.width > 0) {
          drawn = true; L.t.firstDraw = performance.now(); unwrap()
        }
        return f.apply(this, a)
      }
    }
  }
  const tick = () => {
    const now = performance.now()
    if (drawn && L.t.firstFrame === undefined) { L.t.firstFrame = now }
    const g = window.__bonsai
    if (g) {
      if (L.t.game === undefined) { L.t.game = now }
      try { if (L.t.land === undefined && g.debug.land()) { L.t.land = now } } catch { /* not yet */ }
      try { if (L.t.settled === undefined && g.debug.settled()) { L.t.settled = now } } catch { /* not yet */ }
    }
    if (L.t.settled === undefined || L.t.firstFrame === undefined) { requestAnimationFrame(tick) }
  }
  requestAnimationFrame(tick)
}

