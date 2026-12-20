// Paints textures.ts's surfaces (paintCore.ts), the garden's sprays of
// leaves (gardenLeaves.ts) and the pictures of drawers.ts off the page's
// thread: a job in, its pixels out, the buffers handed over, not copied.
// A drawer draws on OffscreenCanvases (textures.ts `canvas`), which go back
// as ImageBitmaps.

import { paintJob } from './paintCore'
import { paintSpray, type SprayKind } from './gardenLeaves'
import { DRAWERS } from './drawers'
import type { WorkerJob } from './textures'

const post = (m: unknown, transfer: Transferable[]) => { (self as unknown as Worker).postMessage(m, transfer) }

self.onmessage = (e: MessageEvent<{ id: number, job: WorkerJob }>) => {
  const { id, job } = e.data
  try {
    if (job.kind === 'spray') {
      const r = paintSpray(job.args[0] as SprayKind)
      post({ id, ...r }, [r.grey.buffer, r.det.buffer])
      return
    }
    if (job.kind === 'draw') {
      const r = (DRAWERS[job.name] as (...a: unknown[]) => Record<string, unknown>)(...job.args)
      const out: Record<string, unknown> = { id }
      const transfer: Transferable[] = []
      for (const [k, v] of Object.entries(r)) {
        if (typeof OffscreenCanvas !== 'undefined' && v instanceof OffscreenCanvas) {
          const b = v.transferToImageBitmap(); out[k] = b; transfer.push(b)
        } else if (ArrayBuffer.isView(v) && !transfer.includes(v.buffer as ArrayBuffer)) {
          out[k] = v; transfer.push(v.buffer as ArrayBuffer)
        } else { out[k] = v }
      }
      post(out, transfer)
      return
    }
    const r = paintJob(job)
    post({ id, ...r }, [r.rgba.buffer, r.normal.buffer])
  } catch (err) {
    post({ id, error: String(err) }, [])
  }
}
