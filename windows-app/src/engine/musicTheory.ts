export interface KeySignatureInfo {
  fifths: number
  major: string
  minor: string
  shortLabel: string
  pitchClass: number // 0 = C, 1 = C#/Db, ..., 11 = B
}

export const KEY_SIGNATURES: KeySignatureInfo[] = [
  { fifths: -7, major: 'C♭ Major', minor: 'A♭ Minor', shortLabel: 'C♭', pitchClass: 11 },
  { fifths: -6, major: 'G♭ Major', minor: 'E♭ Minor', shortLabel: 'G♭', pitchClass: 6 },
  { fifths: -5, major: 'D♭ Major', minor: 'B♭ Minor', shortLabel: 'D♭', pitchClass: 1 },
  { fifths: -4, major: 'A♭ Major', minor: 'F Minor', shortLabel: 'A♭', pitchClass: 8 },
  { fifths: -3, major: 'E♭ Major', minor: 'C Minor', shortLabel: 'E♭', pitchClass: 3 },
  { fifths: -2, major: 'B♭ Major', minor: 'G Minor', shortLabel: 'B♭', pitchClass: 10 },
  { fifths: -1, major: 'F Major', minor: 'D Minor', shortLabel: 'F', pitchClass: 5 },
  { fifths: 0, major: 'C Major', minor: 'A Minor', shortLabel: 'C', pitchClass: 0 },
  { fifths: 1, major: 'G Major', minor: 'E Minor', shortLabel: 'G', pitchClass: 7 },
  { fifths: 2, major: 'D Major', minor: 'B Minor', shortLabel: 'D', pitchClass: 2 },
  { fifths: 3, major: 'A Major', minor: 'F♯ Minor', shortLabel: 'A', pitchClass: 9 },
  { fifths: 4, major: 'E Major', minor: 'C♯ Minor', shortLabel: 'E', pitchClass: 4 },
  { fifths: 5, major: 'B Major', minor: 'G♯ Minor', shortLabel: 'B', pitchClass: 11 },
  { fifths: 6, major: 'F♯ Major', minor: 'D♯ Minor', shortLabel: 'F♯', pitchClass: 6 },
  { fifths: 7, major: 'C♯ Major', minor: 'A♯ Minor', shortLabel: 'C♯', pitchClass: 1 },
]

export const CHROMATIC_KEY_OPTIONS = [
  { semitoneOffset: 0, label: '0 (Original)' },
  { semitoneOffset: 1, label: '+1' },
  { semitoneOffset: 2, label: '+2' },
  { semitoneOffset: 3, label: '+3' },
  { semitoneOffset: 4, label: '+4' },
  { semitoneOffset: 5, label: '+5' },
  { semitoneOffset: 6, label: '+6 / -6' },
  { semitoneOffset: -5, label: '-5' },
  { semitoneOffset: -4, label: '-4' },
  { semitoneOffset: -3, label: '-3' },
  { semitoneOffset: -2, label: '-2' },
  { semitoneOffset: -1, label: '-1' },
]

export function getKeyInfo(fifths: number): KeySignatureInfo {
  const clamped = Math.max(-7, Math.min(7, Math.round(fifths)))
  return KEY_SIGNATURES.find((k) => k.fifths === clamped) || KEY_SIGNATURES[7]
}

/**
 * Given original keySig (fifths in -7..+7) and semitone delta (-11..+11),
 * compute target fifths in -6..+6 and exact deltaFifths on the circle of fifths.
 */
export function computeTranspositionDelta(
  originalFifths: number,
  semitones: number,
  preferFlats = false,
): { targetFifths: number; deltaFifths: number; deltaSemitones: number } {
  const normSemi = ((semitones % 12) + 12) % 12
  if (normSemi === 0) {
    return { targetFifths: originalFifths, deltaFifths: 0, deltaSemitones: 0 }
  }
  const origKey = getKeyInfo(originalFifths)
  const targetPC = (origKey.pitchClass + normSemi) % 12

  // Find candidate keys matching target pitch class
  const candidates = KEY_SIGNATURES.filter((k) => k.pitchClass === targetPC && Math.abs(k.fifths) <= 6)
  let chosen = candidates[0] || KEY_SIGNATURES[7]
  if (candidates.length > 1) {
    chosen = preferFlats
      ? candidates.reduce((a, b) => (a.fifths < b.fifths ? a : b))
      : candidates.reduce((a, b) => (Math.abs(a.fifths) <= Math.abs(b.fifths) ? a : b))
  }

  // Signed semitone shift keeping voice leading close (-6..+6)
  let signedSemi = semitones
  if (signedSemi > 6) signedSemi -= 12
  if (signedSemi < -6) signedSemi += 12

  return {
    targetFifths: chosen.fifths,
    deltaFifths: chosen.fifths - originalFifths,
    deltaSemitones: signedSemi,
  }
}

export interface TranspositionTarget {
  semitones: number
  label: string
  keyInfo: KeySignatureInfo
}

export function getTranspositionTargets(originalFifths: number, preferFlats = false): TranspositionTarget[] {
  const offsets = [0, 1, 2, 3, 4, 5, 6, -5, -4, -3, -2, -1]
  return offsets.map((semitones) => {
    const { targetFifths } = computeTranspositionDelta(originalFifths, semitones, preferFlats)
    const keyInfo = getKeyInfo(targetFifths)
    return {
      semitones,
      label: `${keyInfo.shortLabel} (${keyInfo.major})`,
      keyInfo,
    }
  })
}

export interface GmInstrument {
  program: number
  name: string
  category: string
}

export const GM_INSTRUMENTS: GmInstrument[] = [
  { program: 0, name: 'Acoustic Grand Piano', category: 'Piano' },
  { program: 1, name: 'Bright Acoustic Piano', category: 'Piano' },
  { program: 4, name: 'Electric Piano 1 (Rhodes)', category: 'Piano' },
  { program: 6, name: 'Harpsichord', category: 'Piano' },
  { program: 11, name: 'Vibraphone', category: 'Chromatic' },
  { program: 12, name: 'Marimba', category: 'Chromatic' },
  { program: 19, name: 'Church Organ', category: 'Organ' },
  { program: 21, name: 'Accordion', category: 'Organ' },
  { program: 24, name: 'Nylon String Guitar', category: 'Guitar' },
  { program: 25, name: 'Steel String Guitar', category: 'Guitar' },
  { program: 26, name: 'Jazz Electric Guitar', category: 'Guitar' },
  { program: 27, name: 'Clean Electric Guitar', category: 'Guitar' },
  { program: 32, name: 'Acoustic Bass', category: 'Bass' },
  { program: 33, name: 'Electric Bass (Finger)', category: 'Bass' },
  { program: 40, name: 'Violin', category: 'Strings' },
  { program: 41, name: 'Viola', category: 'Strings' },
  { program: 42, name: 'Cello', category: 'Strings' },
  { program: 43, name: 'Contrabass', category: 'Strings' },
  { program: 46, name: 'Orchestral Harp', category: 'Strings' },
  { program: 48, name: 'String Ensemble 1', category: 'Ensemble' },
  { program: 52, name: 'Choir Aahs', category: 'Voice' },
  { program: 53, name: 'Voice Oohs', category: 'Voice' },
  { program: 56, name: 'Trumpet', category: 'Brass' },
  { program: 57, name: 'Trombone', category: 'Brass' },
  { program: 58, name: 'Tuba', category: 'Brass' },
  { program: 60, name: 'French Horn', category: 'Brass' },
  { program: 65, name: 'Alto Sax', category: 'Reed' },
  { program: 66, name: 'Tenor Sax', category: 'Reed' },
  { program: 68, name: 'Oboe', category: 'Reed' },
  { program: 70, name: 'Bassoon', category: 'Reed' },
  { program: 71, name: 'Clarinet', category: 'Reed' },
  { program: 73, name: 'Flute', category: 'Pipe' },
]

export function getGmInstrumentName(program: number): string {
  return GM_INSTRUMENTS.find((g) => g.program === program)?.name || `GM Program ${program}`
}
