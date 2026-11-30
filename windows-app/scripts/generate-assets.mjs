import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const buildDir = path.resolve(__dirname, '../build')
fs.mkdirSync(buildDir, { recursive: true })

// Pure Node CRC32 + PNG encoder for crisp vector-rasterized app icon
const crcTable = new Uint32Array(256)
for (let n = 0; n < 256; n++) {
  let c = n
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
  }
  crcTable[n] = c >>> 0
}
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crc])
}
function encodePNG(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1)
    raw[rowStart] = 0
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0
  const idat = zlib.deflateSync(raw, { level: 9 })
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

function renderIconRGBA(size) {
  const buf = Buffer.alloc(size * size * 4)
  const r = size * 0.22
  const cx = size / 2
  const cy = size / 2
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4
      // Rounded square SDF
      const dx = Math.max(Math.abs(x + 0.5 - cx) - (size / 2 - r), 0)
      const dy = Math.max(Math.abs(y + 0.5 - cy) - (size / 2 - r), 0)
      const dist = Math.hypot(dx, dy) - r
      if (dist > 0.8) {
        buf[idx + 3] = 0
        continue
      }
      const alpha = Math.max(0, Math.min(1, 0.8 - dist))
      // Rich crimson gradient (#E02D3A -> #A81422)
      const t = (x + y) / (2 * size)
      let cr = Math.round(228 - t * 55)
      let cg = Math.round(44 - t * 24)
      let cb = Math.round(58 - t * 22)

      // White eighth-note / beamed notes glyph inside
      const nx = (x + 0.5) / size
      const ny = (y + 0.5) / size
      // Left notehead (tilted ellipse at 0.34, 0.67)
      const d1 = Math.hypot((nx - 0.34) * 1.1, (ny - 0.68) * 1.45)
      // Right notehead (at 0.64, 0.60)
      const d2 = Math.hypot((nx - 0.64) * 1.1, (ny - 0.61) * 1.45)
      // Stems
      const stem1 = nx >= 0.405 && nx <= 0.465 && ny >= 0.25 && ny <= 0.68
      const stem2 = nx >= 0.705 && nx <= 0.765 && ny >= 0.19 && ny <= 0.61
      // Angled beam connecting top of stems
      const beamY = 0.25 + (nx - 0.405) * ((0.19 - 0.25) / (0.765 - 0.405))
      const inBeam = nx >= 0.405 && nx <= 0.765 && ny >= beamY && ny <= beamY + 0.095
      // Subtle staff lines in background
      const staffLine = [0.34, 0.44, 0.54, 0.64, 0.74].some((ly) => Math.abs(ny - ly) < 0.008) && nx > 0.14 && nx < 0.86

      if (d1 < 0.115 || d2 < 0.115 || stem1 || stem2 || inBeam) {
        cr = 255
        cg = 255
        cb = 255
      } else if (staffLine) {
        cr = Math.round(cr * 0.82 + 255 * 0.18)
        cg = Math.round(cg * 0.82 + 255 * 0.18)
        cb = Math.round(cb * 0.82 + 255 * 0.18)
      }

      buf[idx] = cr
      buf[idx + 1] = cg
      buf[idx + 2] = cb
      buf[idx + 3] = Math.round(alpha * 255)
    }
  }
  return buf
}

// Generate 256x256 PNG and multi-size ICO (16, 32, 48, 64, 128, 256)
const sizes = [16, 32, 48, 64, 128, 256]
const pngs = sizes.map((s) => ({
  size: s,
  data: encodePNG(s, s, renderIconRGBA(s)),
}))

fs.writeFileSync(path.join(buildDir, 'icon.png'), pngs[pngs.length - 1].data)

// Build ICO container (PNG-compressed entries supported on Windows Vista+)
const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0) // reserved
header.writeUInt16LE(1, 2) // icon type
header.writeUInt16LE(pngs.length, 4)

let offset = 6 + pngs.length * 16
const entries = []
for (const p of pngs) {
  const entry = Buffer.alloc(16)
  entry[0] = p.size >= 256 ? 0 : p.size
  entry[1] = p.size >= 256 ? 0 : p.size
  entry[2] = 0
  entry[3] = 0
  entry.writeUInt16LE(1, 4)
  entry.writeUInt16LE(32, 6)
  entry.writeUInt32LE(p.data.length, 8)
  entry.writeUInt32LE(offset, 12)
  offset += p.data.length
  entries.push(entry)
}
const ico = Buffer.concat([header, ...entries, ...pngs.map((p) => p.data)])
fs.writeFileSync(path.join(buildDir, 'icon.ico'), ico)
console.log('Generated build/icon.png and build/icon.ico')
