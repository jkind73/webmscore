import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { buildSync } from 'esbuild'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const APP_ROOT = path.resolve(__dirname, '..')
const REPO_ROOT = path.resolve(APP_ROOT, '..')
const require = createRequire(import.meta.url)

function bundleTs(relPath) {
  const out = path.join('/tmp', path.basename(relPath, '.ts') + '.cjs')
  buildSync({
    entryPoints: [path.join(APP_ROOT, relPath)],
    bundle: true,
    platform: 'node',
    outfile: out,
  })
  return require(out)
}

test('musicTheory transposition math and GM instrument table', () => {
  const { computeTranspositionDelta, getTranspositionTargets, GM_INSTRUMENTS } = bundleTs(
    'src/engine/musicTheory.ts',
  )
  const gToA = computeTranspositionDelta(1, 2, false)
  assert.equal(gToA.targetFifths, 3)
  assert.equal(gToA.deltaFifths, 2)
  assert.equal(getTranspositionTargets(0).length, 12)
  assert.ok(GM_INSTRUMENTS.length >= 25)
})

test('WSOLA pitch-preserving time stretching scales duration accurately', () => {
  const { timeStretchStereoWSOLA } = bundleTs('src/engine/audioEngine.ts')
  const sampleRate = 44100
  const len = 44100
  const l = new Float32Array(len)
  const r = new Float32Array(len)
  for (let i = 0; i < len; i++) {
    l[i] = Math.sin((2 * Math.PI * 440 * i) / sampleRate)
    r[i] = l[i]
  }
  const slow = timeStretchStereoWSOLA(l, r, 0.75, sampleRate)
  const fast = timeStretchStereoWSOLA(l, r, 1.5, sampleRate)
  assert.ok(slow.left.length > len * 1.2)
  assert.ok(fast.left.length < len * 0.75)
})

test('webmscore + transformMsczArchive transposes, scales note size, and synthesizes audio', async () => {
  Object.defineProperty(globalThis, 'navigator', {
    value: { userAgent: 'node' },
    writable: true,
    configurable: true,
  })
  delete globalThis.fetch

  const WebMscore = require(path.join(APP_ROOT, 'node_modules/webmscore/webmscore.nodejs.cjs'))
  const { transformMsczArchive } = bundleTs('src/engine/mscxTransform.ts')

  await WebMscore.ready
  const raw = new Uint8Array(fs.readFileSync(path.join(REPO_ROOT, 'demos/Amazing_grace.mscz')))
  const sOrig = await WebMscore.load('mscz', raw)
  const metaOrig = await sOrig.metadata()
  const baseMscz = await sOrig.saveMsc('mscz')

  const transformed = transformMsczArchive(baseMscz, {
    originalKeySig: metaOrig.keysig,
    transposeSemitones: 2,
    preferFlats: false,
    noteSizeScale: 1.35,
    instrumentOverrides: { 0: 40 },
  })

  const sNew = await WebMscore.load('mscz', new Uint8Array(transformed))
  const metaNew = await sNew.metadata()
  assert.equal(metaNew.keysig, metaOrig.keysig + 2)
  assert.ok(metaNew.pages > metaOrig.pages)

  const svg = await sNew.saveSvg(0, true)
  assert.ok(svg.includes('<svg'))

  const pdf = await sNew.savePdf()
  assert.equal(Buffer.from(pdf).subarray(0, 4).toString(), '%PDF')

  const sf = new Uint8Array(fs.readFileSync(path.join(REPO_ROOT, 'share/sound/FluidR3Mono_GM.sf3')))
  await sNew.setSoundFont(sf)
  const fn = await sNew.synthAudioBatch(0, 200)
  const batch = await fn()
  let peak = 0
  for (const r of batch) {
    const f = new Float32Array(r.chunk.buffer, r.chunk.byteOffset, r.chunk.byteLength / 4)
    for (let i = 0; i < f.length; i++) peak = Math.max(peak, Math.abs(f[i]))
  }
  assert.ok(peak > 0.001)
})
