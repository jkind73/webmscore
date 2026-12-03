import type { InputFileFormat, Positions, ScoreMetadata } from 'webmscore/schemas'

export type ScoreFormat = InputFileFormat | 'pdf'

export type PageLayoutMode = 'single' | 'spread' | 'scroll'
export type PaperTheme = 'white' | 'ivory' | 'night'

export type LibrarySection =
  | 'catalog'
  | 'store'
  | 'library'
  | 'favorites'
  | 'wishlist'
  | 'pdfs'
  | 'offline'
  | 'setlists'
  | 'viewer'

export interface ScorePartInfo {
  index: number
  name: string
  instrumentId: string
  program: number
  hasPitchedStaff: boolean
  hasTabStaff: boolean
  hasDrumStaff: boolean
}

export interface ScoreCustomSettings {
  /** Semitones offset from original key (-11 to +11) */
  transposeSemitones: number
  /** Prefer flat spelling when enharmonic */
  preferFlats: boolean
  /** Note size multiplier (0.7 to 1.8, default 1.0 => Spatium 1.76389mm) */
  noteSizeScale: number
  /** Active excerpt id (-1 = full score, 0..N = individual part excerpt) */
  excerptId: number
  /** Per-part instrument GM program overrides (partIndex -> gmProgram) */
  instrumentOverrides: Record<number, number>
  /** Per-part mute state */
  mutedParts: Record<number, boolean>
  /** Per-part solo state */
  soloParts: Record<number, boolean>
  /** Per-part volume (0..1.5, default 1.0) */
  partVolumes: Record<number, number>
}

export interface ScoreItem {
  id: string
  title: string
  subtitle?: string
  composer: string
  arranger?: string
  instrumentLabel: string
  genre: string
  difficulty: 'Beginner' | 'Easy' | 'Intermediate' | 'Advanced'
  format: ScoreFormat
  sourceType: 'demo' | 'imported' | 'cloud'
  /** Filename under /demos or local storage */
  demoFileName?: string
  pages: number
  measures: number
  duration: number
  keysig: number
  timesig: string
  tempo: number
  hasLyrics: boolean
  hasHarmonies: boolean
  parts: ScorePartInfo[]
  isPassTitle: boolean
  isFavorite: boolean
  isWishlisted: boolean
  isDownloadedOffline: boolean
  addedAt: number
  lastOpenedAt?: number
  customSettings: ScoreCustomSettings
}

export interface SetListEntry {
  id: string
  scoreId: string
  notes?: string
  overrideTranspose?: number
  overrideNoteSize?: number
}

export interface SetList {
  id: string
  name: string
  description: string
  venueOrOccasion?: string
  createdAt: number
  updatedAt: number
  entries: SetListEntry[]
}

export type PedalProfile = 'airturn' | 'stomp' | 'pageflip' | 'spacebar' | 'custom'

export interface PedalConfig {
  enabled: boolean
  profile: PedalProfile
  nextPageKeys: string[]
  prevPageKeys: string[]
  playPauseKeys: string[]
  visualFlash: boolean
}

export interface AppSettings {
  theme: 'dark' | 'light'
  defaultLayout: PageLayoutMode
  defaultPaperTheme: PaperTheme
  autoTurnPages: boolean
  metronomeEnabled: boolean
  metronomeVolume: number
  passSubscriptionActive: boolean
  syncFolderPath: string | null
  pedal: PedalConfig
}

export interface LoadedScoreRuntime {
  scoreId: string
  format: ScoreFormat
  pages: number
  metadata: ScoreMetadata | null
  positions: Positions | null
  isPdf: boolean
  originalKeySig: number
  appliedTranspose: number
  appliedNoteSize: number
  activeExcerptId: number
}

export const DEFAULT_CUSTOM_SETTINGS: ScoreCustomSettings = {
  transposeSemitones: 0,
  preferFlats: false,
  noteSizeScale: 1.0,
  excerptId: -1,
  instrumentOverrides: {},
  mutedParts: {},
  soloParts: {},
  partVolumes: {},
}
