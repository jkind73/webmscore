import { unzipSync, zipSync } from 'fflate'
import { computeTranspositionDelta } from './musicTheory'

export const DEFAULT_SPATIUM_MM = 1.76389

export interface ScoreTransformOptions {
  originalKeySig: number
  transposeSemitones: number
  preferFlats: boolean
  noteSizeScale: number
  instrumentOverrides: Record<number, number>
}

function wrapKeySigFifths(fifths: number): number {
  let f = fifths
  while (f > 7) f -= 12
  while (f < -7) f += 12
  return f
}

/**
 * Shift a MuseScore Tonal Pitch Class (TPC) by `deltaFifths` while keeping
 * enharmonic spelling reasonable (-1..33 valid TPC range, where 14 = C, 15 = G, ...).
 */
function shiftTpc(tpc: number, deltaFifths: number): number {
  let next = tpc + deltaFifths
  while (next > 26) next -= 12
  while (next < 2) next += 12
  return next
}

/**
 * Apply Spatium (note size reflow), Key Transposition, and Playback Instrument Overrides
 * directly on a MuseScore 4 `.mscz` archive (produced by `score.saveMsc('mscz')`).
 */
export function transformMsczArchive(
  msczBytes: Uint8Array,
  opts: ScoreTransformOptions,
): Uint8Array {
  const needsNoteSize = Math.abs(opts.noteSizeScale - 1.0) > 0.01
  const needsTranspose = opts.transposeSemitones !== 0
  const hasInstrumentOverrides = Object.keys(opts.instrumentOverrides).length > 0

  if (!needsNoteSize && !needsTranspose && !hasInstrumentOverrides) {
    return msczBytes
  }

  const files = unzipSync(msczBytes)
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()

  // 1. Scale <Spatium> in score_style.mss for genuine engraving note-size reflow
  if (needsNoteSize && files['score_style.mss']) {
    let mss = decoder.decode(files['score_style.mss'])
    const targetSpatium = (DEFAULT_SPATIUM_MM * Math.max(0.65, Math.min(2.0, opts.noteSizeScale))).toFixed(5)
    if (/<Spatium>[^<]+<\/Spatium>/.test(mss)) {
      mss = mss.replace(/<Spatium>[^<]+<\/Spatium>/, `<Spatium>${targetSpatium}</Spatium>`)
    } else if (mss.includes('</Style>')) {
      mss = mss.replace('</Style>', `  <Spatium>${targetSpatium}</Spatium>\n  </Style>`)
    }
    files['score_style.mss'] = encoder.encode(mss)
  }

  // Locate main .mscx file inside the archive
  const mscxEntryName = Object.keys(files).find((k) => !k.includes('/') && k.endsWith('.mscx'))
  if (!mscxEntryName) {
    return msczBytes
  }

  let mscx = decoder.decode(files[mscxEntryName])

  // 2. Apply musical transposition (KeySig, Note pitch/tpc/tpc2, Harmony root/bass)
  if (needsTranspose) {
    const { deltaFifths, deltaSemitones } = computeTranspositionDelta(
      opts.originalKeySig,
      opts.transposeSemitones,
      opts.preferFlats,
    )

    // Update <KeySig> blocks (MuseScore 4 uses <accidental> or <concertKey>/<actualKey>)
    mscx = mscx.replace(/<KeySig>([\s\S]*?)<\/KeySig>/g, (full, inner: string) => {
      let updated = inner
      if (/<accidental>(-?\d+)<\/accidental>/.test(updated)) {
        updated = updated.replace(/<accidental>(-?\d+)<\/accidental>/, (_m, val) => {
          return `<accidental>${wrapKeySigFifths(Number(val) + deltaFifths)}</accidental>`
        })
      } else if (!/<concertKey>/.test(updated) && !/<custom>/.test(updated)) {
        // Explicit C major keySig block with omitted accidental tag
        updated = `\n            <accidental>${wrapKeySigFifths(deltaFifths)}</accidental>` + updated
      }
      updated = updated.replace(/<concertKey>(-?\d+)<\/concertKey>/, (_m, val) => {
        return `<concertKey>${wrapKeySigFifths(Number(val) + deltaFifths)}</concertKey>`
      })
      updated = updated.replace(/<actualKey>(-?\d+)<\/actualKey>/, (_m, val) => {
        return `<actualKey>${wrapKeySigFifths(Number(val) + deltaFifths)}</actualKey>`
      })
      return `<KeySig>${updated}</KeySig>`
    })

    // Update <Note> blocks: pitch, tpc, tpc2 (skip percussion/unpitched notes that lack tpc or have drum staff)
    mscx = mscx.replace(/<Note>([\s\S]*?)<\/Note>/g, (_full, inner: string) => {
      let updated = inner
      updated = updated.replace(/<pitch>(\d+)<\/pitch>/, (_m, p) => {
        const nextPitch = Math.max(21, Math.min(108, Number(p) + deltaSemitones))
        return `<pitch>${nextPitch}</pitch>`
      })
      updated = updated.replace(/<tpc>(-?\d+)<\/tpc>/, (_m, t) => {
        return `<tpc>${shiftTpc(Number(t), deltaFifths)}</tpc>`
      })
      updated = updated.replace(/<tpc2>(-?\d+)<\/tpc2>/, (_m, t) => {
        return `<tpc2>${shiftTpc(Number(t), deltaFifths)}</tpc2>`
      })
      return `<Note>${updated}</Note>`
    })

    // Update <Harmony> chord symbols: <root> and optional <bass>
    mscx = mscx.replace(/<Harmony>([\s\S]*?)<\/Harmony>/g, (_full, inner: string) => {
      let updated = inner
      updated = updated.replace(/<root>(-?\d+)<\/root>/, (_m, r) => {
        return `<root>${shiftTpc(Number(r), deltaFifths)}</root>`
      })
      updated = updated.replace(/<bass>(-?\d+)<\/bass>/, (_m, b) => {
        return `<bass>${shiftTpc(Number(b), deltaFifths)}</bass>`
      })
      return `<Harmony>${updated}</Harmony>`
    })
  }

  // 3. Apply per-part GM instrument program overrides
  if (hasInstrumentOverrides) {
    let partIdx = 0
    mscx = mscx.replace(/<Part(?:\s[^>]*)?>([\s\S]*?)<\/Part>/g, (full, inner: string) => {
      const overrideProgram = opts.instrumentOverrides[partIdx]
      const currentIdx = partIdx
      partIdx++
      if (overrideProgram === undefined) {
        return full
      }
      let replacedFirst = false
      const updatedInner = inner.replace(/<program\s+value="(\d+)"\s*\/>/g, (pm) => {
        if (!replacedFirst) {
          replacedFirst = true
          return `<program value="${overrideProgram}"/>`
        }
        return pm
      })
      return full.replace(inner, updatedInner)
    })
  }

  files[mscxEntryName] = encoder.encode(mscx)
  return zipSync(files, { level: 6 })
}
