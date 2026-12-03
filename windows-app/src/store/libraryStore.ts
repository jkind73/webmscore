import { PRELOADED_CATALOG } from '../data/catalog'
import type { AppSettings, PedalConfig, PedalProfile, ScoreItem, SetList } from '../types'

const LS_KEY = 'smd_windows_library_v1'
const IDB_NAME = 'smd_windows_offline_files'
const IDB_STORE = 'scores'

export const PEDAL_PRESETS: Record<PedalProfile, { label: string; next: string[]; prev: string[]; play: string[] }> = {
  airturn: {
    label: 'AirTurn (PageUp / PageDown)',
    next: ['PageDown', 'ArrowRight'],
    prev: ['PageUp', 'ArrowLeft'],
    play: ['Space'],
  },
  stomp: {
    label: 'STOMP Bluetooth Pedal (Left / Right Arrow)',
    next: ['ArrowRight', 'ArrowDown'],
    prev: ['ArrowLeft', 'ArrowUp'],
    play: ['Enter'],
  },
  pageflip: {
    label: 'PageFlip Firefly / Butterfly (Space / Enter)',
    next: ['PageDown', 'ArrowDown', 'Enter'],
    prev: ['PageUp', 'ArrowUp', 'Backspace'],
    play: ['KeyP'],
  },
  spacebar: {
    label: 'Keyboard Presentation (Space = Next)',
    next: ['Space', 'ArrowRight', 'PageDown'],
    prev: ['Backspace', 'ArrowLeft', 'PageUp'],
    play: ['KeyK'],
  },
  custom: {
    label: 'Custom Key Mapping',
    next: ['PageDown', 'ArrowRight'],
    prev: ['PageUp', 'ArrowLeft'],
    play: ['KeyP'],
  },
}

export const DEFAULT_PEDAL_CONFIG: PedalConfig = {
  enabled: true,
  profile: 'stomp',
  nextPageKeys: ['ArrowRight', 'PageDown'],
  prevPageKeys: ['ArrowLeft', 'PageUp'],
  playPauseKeys: ['Space'],
  visualFlash: true,
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'dark',
  defaultLayout: 'single',
  defaultPaperTheme: 'white',
  autoTurnPages: true,
  metronomeEnabled: false,
  metronomeVolume: 0.55,
  passSubscriptionActive: true,
  syncFolderPath: null,
  pedal: DEFAULT_PEDAL_CONFIG,
}

export interface PersistedState {
  scores: ScoreItem[]
  setLists: SetList[]
  settings: AppSettings
}

export function getInitialState(): PersistedState {
  return {
    scores: PRELOADED_CATALOG,
    setLists: [
      {
        id: 'setlist-sunday',
        name: 'Sunday Morning Service',
        description: 'Choral and hymn arrangements with quick key transposition',
        venueOrOccasion: 'Main Sanctuary',
        createdAt: 1700000100000,
        updatedAt: 1700000100000,
        entries: [
          { id: 'sl-1', scoreId: 'demo-amazing-grace', notes: 'Choir A cappella intro, then full SATB' },
          { id: 'sl-2', scoreId: 'demo-adeste', notes: 'Congregational descant on verse 3' },
        ],
      },
      {
        id: 'setlist-jazz',
        name: 'Friday Night Jazz Set',
        description: 'Swing & shuffle charts for piano and brass',
        venueOrOccasion: 'Blue Note Lounge',
        createdAt: 1700000200000,
        updatedAt: 1700000200000,
        entries: [
          { id: 'sl-3', scoreId: 'demo-all-dudes', notes: 'Open with shuffle feel' },
          { id: 'sl-4', scoreId: 'demo-reunion', notes: 'Slow ballad feature' },
          { id: 'sl-5', scoreId: 'demo-brassed-up', notes: 'Big brass closer' },
        ],
      },
    ],
    settings: DEFAULT_APP_SETTINGS,
  }
}

export async function loadPersistedState(): Promise<PersistedState> {
  try {
    let raw: string | null = null
    if (window.desktopAPI) {
      raw = await window.desktopAPI.loadLibraryState()
    } else {
      raw = localStorage.getItem(LS_KEY)
    }
    if (!raw) return getInitialState()
    const parsed = JSON.parse(raw) as Partial<PersistedState>
    const init = getInitialState()

    // Merge any newly added demo scores if missing
    const existingIds = new Set((parsed.scores || []).map((s) => s.id))
    const mergedScores = [
      ...(parsed.scores || []),
      ...init.scores.filter((s) => !existingIds.has(s.id)),
    ]

    return {
      scores: mergedScores,
      setLists: parsed.setLists || init.setLists,
      settings: {
        ...DEFAULT_APP_SETTINGS,
        ...(parsed.settings || {}),
        pedal: {
          ...DEFAULT_PEDAL_CONFIG,
          ...(parsed.settings?.pedal || {}),
        },
      },
    }
  } catch {
    return getInitialState()
  }
}

export async function savePersistedState(state: PersistedState): Promise<void> {
  const json = JSON.stringify(state, null, 2)
  if (window.desktopAPI) {
    await window.desktopAPI.saveLibraryState(json)
  } else {
    localStorage.setItem(LS_KEY, json)
  }
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function saveBinaryScoreFile(id: string, ext: string, data: Uint8Array): Promise<void> {
  if (window.desktopAPI) {
    await window.desktopAPI.saveOfflineScore(id, ext, data)
    return
  }
  const db = await openIdb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite')
    tx.objectStore(IDB_STORE).put(new Uint8Array(data), `${id}.${ext}`)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

export async function readBinaryScoreFile(id: string, ext: string): Promise<Uint8Array | null> {
  if (window.desktopAPI) {
    const res = await window.desktopAPI.readOfflineScore(id, ext)
    return res ? new Uint8Array(res) : null
  }
  const db = await openIdb()
  return new Promise<Uint8Array | null>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly')
    const req = tx.objectStore(IDB_STORE).get(`${id}.${ext}`)
    req.onsuccess = () => resolve(req.result ? new Uint8Array(req.result) : null)
    req.onerror = () => reject(req.error)
  })
}

export async function deleteBinaryScoreFile(id: string, ext: string): Promise<void> {
  if (window.desktopAPI) {
    await window.desktopAPI.deleteOfflineScore(id, ext)
    return
  }
  const db = await openIdb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite')
    tx.objectStore(IDB_STORE).delete(`${id}.${ext}`)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}
