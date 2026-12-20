// PNG in and out with nothing but Node's zlib, for the measure's pictures
// (scripts/look-diff.mjs). Reads 8-bit greyscale, grey+alpha, RGB and RGBA,
// not interlaced, which is what Chrome's screenshots are; writes RGBA.
import { inflateSync, deflateSync } from 'node:zlib'

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) { c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1 } return c })
const crc32 = (buf) => { let c = -1; for (const b of buf) { c = CRC[(c ^ b) & 255] ^ (c >>> 8) } return (c ^ -1) >>> 0 }

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

/** Decode a PNG buffer to { width, height, data: Uint8Array RGBA }. */
export function decodePng (buf) {
  if (!buf.subarray(0, 8).equals(SIGNATURE)) { throw new Error('not a PNG') }
  let pos = 8
  let width = 0; let height = 0; let depth = 0; let type = 0; let interlace = 0
  const idat = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos)
    const kind = buf.toString('ascii', pos + 4, pos + 8)
    const body = buf.subarray(pos + 8, pos + 8 + len)
    if (kind === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4)
      depth = body[8]; type = body[9]; interlace = body[12]
    } else if (kind === 'IDAT') { idat.push(body) } else if (kind === 'IEND') { break }
    pos += 12 + len
  }
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[type]
  if (depth !== 8 || !channels || interlace) { throw new Error(`unsupported PNG (depth ${depth}, colour type ${type}, interlace ${interlace})`) }
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * channels
  const px = new Uint8Array(stride * height)
  let prev = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    const out = px.subarray(y * stride, (y + 1) * stride)
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? out[i - channels] : 0
      const b = prev[i]
      const c = i >= channels ? prev[i - channels] : 0
      let v = line[i]
      if (f === 1) { v += a } else if (f === 2) { v += b } else if (f === 3) { v += (a + b) >> 1 } else if (f === 4) {
        const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c)
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      out[i] = v & 255
    }
    prev = out
  }
  const data = new Uint8Array(width * height * 4)
  for (let i = 0, j = 0; i < width * height; i++, j += channels) {
    const o = i * 4
    if (channels >= 3) { data[o] = px[j]; data[o + 1] = px[j + 1]; data[o + 2] = px[j + 2] } else { data[o] = data[o + 1] = data[o + 2] = px[j] }
    data[o + 3] = channels === 4 ? px[j + 3] : channels === 2 ? px[j + 1] : 255
  }
  return { width, height, data }
}

function chunk (kind, body) {
  const len = Buffer.alloc(4); len.writeUInt32BE(body.length)
  const head = Buffer.concat([Buffer.from(kind, 'ascii'), body])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(head))
  return Buffer.concat([len, head, crc])
}

/** Encode RGBA pixels as a PNG buffer (no filtering: these are throwaway pictures). */
export function encodePng ({ width, height, data }) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0
    Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1)
  }
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))])
}
