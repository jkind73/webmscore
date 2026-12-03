import type WebMscoreType from 'webmscore'
import type { InputFileFormat, Positions, ScoreMetadata, SynthRes } from 'webmscore/schemas'
import { transformMsczArchive } from './mscxTransform'
import type { ScoreCustomSettings } from '../types'

declare global {
  interface Window {
    WebMscore: typeof WebMscoreType
  }
}

let cachedSoundFont: Uint8Array | null = null
let activeSoundFontKey = 'FluidR3Mono_GM.sf3'
let customSoundFontBytes: Uint8Array | null = null

export function configureSoundFont(mode: 'fluid' | 'msbasic' | 'custom', customBytes?: Uint8Array) {
  if (mode === 'custom' && customBytes) {
    customSoundFontBytes = customBytes
    activeSoundFontKey = 'custom'
    cachedSoundFont = customBytes
  } else {
    const nextFile = mode === 'msbasic' ? 'MS Basic.sf3' : 'FluidR3Mono_GM.sf3'
    if (activeSoundFontKey !== nextFile) {
      activeSoundFontKey = nextFile
      cachedSoundFont = null
      customSoundFontBytes = null
    }
  }
}

export async function loadSoundFontBytes(): Promise<Uint8Array> {
  if (customSoundFontBytes) return customSoundFontBytes
  if (cachedSoundFont) return cachedSoundFont
  const fileName = activeSoundFontKey === 'MS Basic.sf3' ? 'MS Basic.sf3' : 'FluidR3Mono_GM.sf3'
  if (window.desktopAPI) {
    const bytes = await window.desktopAPI.readSoundFont(fileName)
    if (bytes && bytes.byteLength > 0) {
      cachedSoundFont = new Uint8Array(bytes)
      return cachedSoundFont
    }
  }
  const resp = await fetch(`./soundfonts/${encodeURIComponent(fileName)}`)
  if (!resp.ok) throw new Error(`Failed to load SoundFont ${fileName}`)
  cachedSoundFont = new Uint8Array(await resp.arrayBuffer())
  return cachedSoundFont
}

export async function loadDemoBytes(demoFileName: string): Promise<Uint8Array> {
  if (window.desktopAPI) {
    const bytes = await window.desktopAPI.readDemoFile(demoFileName)
    if (bytes && bytes.byteLength > 0) return new Uint8Array(bytes)
  }
  const resp = await fetch(`./demos/${encodeURIComponent(demoFileName)}`)
  if (!resp.ok) throw new Error(`Failed to load demo score: ${demoFileName}`)
  return new Uint8Array(await resp.arrayBuffer())
}

export interface RenderedScoreSession {
  score: WebMscoreType
  baseMscz: Uint8Array
  originalKeySig: number
  metadata: ScoreMetadata
  pages: number
  positions: Positions
  measurePositions: Positions
  svgCache: Map<number, string>
}

function getWebMscoreClass(): typeof WebMscoreType {
  if (typeof window === 'undefined' || !window.WebMscore) {
    throw new Error('WebMscore runtime not loaded')
  }
  return window.WebMscore
}

/**
 * Load a score (applying transpose, note size Spatium reflow, instrument overrides, and excerpt selection)
 * inside an isolated WebMscore Web Worker.
 */
export async function openScoreSession(
  rawFormat: InputFileFormat,
  rawData: Uint8Array,
  settings: ScoreCustomSettings,
  cachedBaseMscz?: Uint8Array,
  knownOriginalKeySig?: number,
): Promise<RenderedScoreSession> {
  const WM = getWebMscoreClass()
  await WM.ready

  let baseMscz = cachedBaseMscz
  let originalKeySig = knownOriginalKeySig

  // Normalize any format into MuseScore 4 `.mscz` once so Spatium & Transposition work universally
  if (!baseMscz || originalKeySig === undefined) {
    const probe = await WM.load(rawFormat, new Uint8Array(rawData))
    try {
      const probeMeta = await probe.metadata()
      originalKeySig = probeMeta.keysig
      baseMscz = await probe.saveMsc('mscz')
    } finally {
      probe.destroy(false)
    }
  }

  const transformedMscz = transformMsczArchive(baseMscz, {
    originalKeySig,
    transposeSemitones: settings.transposeSemitones,
    preferFlats: settings.preferFlats,
    noteSizeScale: settings.noteSizeScale,
    instrumentOverrides: settings.instrumentOverrides,
  })

  const score = await WM.load('mscz', new Uint8Array(transformedMscz))
  await score.generateExcerpts()
  if (settings.excerptId >= 0) {
    await score.setExcerptId(settings.excerptId)
  }

  const metadata = await score.metadata()
  const pages = await score.npages()
  const [positions, measurePositions] = await Promise.all([
    score.segmentPositions(),
    score.measurePositions(),
  ])

  return {
    score,
    baseMscz,
    originalKeySig,
    metadata,
    pages,
    positions,
    measurePositions,
    svgCache: new Map(),
  }
}

export async function renderScorePageSvg(session: RenderedScoreSession, pageIndex: number): Promise<string> {
  const cached = session.svgCache.get(pageIndex)
  if (cached) return cached
  const svg = await session.score.saveSvg(pageIndex, true)
  session.svgCache.set(pageIndex, svg)
  return svg
}

/**
 * Synthesize stereo float32 PCM audio (44100 Hz) for either the active score/excerpt
 * or a specific part excerpt index (-1 = full mix).
 */
export async function synthesizeScorePcm(
  msczBytes: Uint8Array,
  excerptId = -1,
  onProgress?: (pct: number) => void,
): Promise<{ left: Float32Array; right: Float32Array; sampleRate: number; duration: number }> {
  const WM = getWebMscoreClass()
  await WM.ready
  const sf = await loadSoundFontBytes()
  const workerScore = await WM.load('mscz', new Uint8Array(msczBytes))

  try {
    await workerScore.setSoundFont(new Uint8Array(sf))
    if (excerptId >= 0) {
      await workerScore.generateExcerpts()
      await workerScore.setExcerptId(excerptId)
    }
    const meta = await workerScore.metadata()
    const estDuration = Math.max(1, meta.duration || 10)
    const fn = await workerScore.synthAudioBatch(0, 64)

    const leftChunks: Float32Array[] = []
    const rightChunks: Float32Array[] = []
    let totalSamples = 0
    const FRAME = 512

    while (true) {
      const batch: SynthRes[] = await fn()
      let isDone = false
      for (const r of batch) {
        if (r.chunk.byteLength >= FRAME * 2 * 4) {
          const floats = new Float32Array(r.chunk.buffer, r.chunk.byteOffset, r.chunk.byteLength / 4)
          const l = floats.slice(0, FRAME)
          const right = floats.slice(FRAME, FRAME * 2)
          leftChunks.push(l)
          rightChunks.push(right)
          totalSamples += FRAME
        }
        if (r.endTime > 0 && onProgress) {
          onProgress(Math.min(99, Math.round((r.endTime / estDuration) * 100)))
        }
        if (r.done) {
          isDone = true
          break
        }
      }
      if (isDone) break
    }

    const left = new Float32Array(totalSamples)
    const right = new Float32Array(totalSamples)
    let offset = 0
    for (let i = 0; i < leftChunks.length; i++) {
      left.set(leftChunks[i], offset)
      right.set(rightChunks[i], offset)
      offset += leftChunks[i].length
    }
    onProgress?.(100)
    return { left, right, sampleRate: 44100, duration: totalSamples / 44100 }
  } finally {
    workerScore.destroy(false)
  }
}

/**
 * Synthesize individual per-part stems when multi-track mixer is requested.
 */
export async function synthesizePartStems(
  baseMscz: Uint8Array,
  settings: ScoreCustomSettings,
  originalKeySig: number,
  partCount: number,
  onProgress?: (partIdx: number, pct: number) => void,
): Promise<Array<{ left: Float32Array; right: Float32Array; sampleRate: number; duration: number }>> {
  const transformed = transformMsczArchive(baseMscz, {
    originalKeySig,
    transposeSemitones: settings.transposeSemitones,
    preferFlats: settings.preferFlats,
    noteSizeScale: settings.noteSizeScale,
    instrumentOverrides: settings.instrumentOverrides,
  })

  const stems: Array<{ left: Float32Array; right: Float32Array; sampleRate: number; duration: number }> = []
  for (let i = 0; i < partCount; i++) {
    const stem = await synthesizeScorePcm(transformed, i, (pct) => onProgress?.(i, pct))
    stems.push(stem)
  }
  return stems
}

export async function exportScoreFormat(
  session: RenderedScoreSession,
  kind: 'pdf' | 'musicxml' | 'mxl' | 'mscz' | 'midi' | 'wav' | 'ogg' | 'png',
  pageIndex = 0,
): Promise<Uint8Array> {
  if (kind === 'pdf') return session.score.savePdf()
  if (kind === 'png') return session.score.savePng(pageIndex, true, false)
  if (kind === 'musicxml') return new TextEncoder().encode(await session.score.saveXml())
  if (kind === 'mxl') return session.score.saveMxl()
  if (kind === 'mscz') return session.score.saveMsc('mscz')
  if (kind === 'midi') return session.score.saveMidi(true, true)

  // Audio export requires soundfont loaded in the session worker
  const sf = await loadSoundFontBytes()
  await session.score.setSoundFont(new Uint8Array(sf))
  return session.score.saveAudio(kind)
}
