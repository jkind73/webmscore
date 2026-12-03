import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { InputFileFormat, Positions } from 'webmscore/schemas'
import {
  DEFAULT_APP_SETTINGS,
  PEDAL_PRESETS,
  deleteBinaryScoreFile,
  getInitialState,
  loadPersistedState,
  readBinaryScoreFile,
  saveBinaryScoreFile,
  savePersistedState,
} from './store/libraryStore'
import {
  DEFAULT_CUSTOM_SETTINGS,
  type AppSettings,
  type LibrarySection,
  type PageLayoutMode,
  type PaperTheme,
  type PedalConfig,
  type ScoreCustomSettings,
  type ScoreFormat,
  type ScoreItem,
  type SetList,
} from './types'
import {
  configureSoundFont,
  exportScoreFormat,
  loadDemoBytes,
  openScoreSession,
  renderScorePageSvg,
  synthesizePartStems,
  synthesizeScorePcm,
  type RenderedScoreSession,
} from './engine/mscoreClient'
import { transformMsczArchive } from './engine/mscxTransform'
import { ScoreAudioEngine, type StemData } from './engine/audioEngine'
import { openPdfSession, renderPdfPageDataUrl, type PdfSession } from './engine/pdfRenderer'
import { TitleBar } from './components/TitleBar'
import { Sidebar } from './components/Sidebar'
import { CatalogView } from './components/CatalogView'
import { OnlineStoreView } from './components/OnlineStoreView'
import { LibraryView } from './components/LibraryView'
import { SetListsView } from './components/SetListsView'
import { ScoreViewer } from './components/ScoreViewer'
import { PlaybackBar, type AudioTrackState } from './components/PlaybackBar'
import { CustomizeDrawer, type ExportKind } from './components/CustomizeDrawer'
import { PerformanceMode } from './components/PerformanceMode'
import { ImportModal } from './components/ImportModal'
import { SettingsModal, type SoundFontChoice } from './components/SettingsModal'

const SUPPORTED_SCORE_EXTS = new Set<string>([
  'mscz', 'mscx', 'mxl', 'musicxml', 'xml',
  'mid', 'midi', 'kar',
  'gtp', 'gp3', 'gp4', 'gp5', 'gpx', 'gp', 'ptb',
  'pdf',
])

function getExt(fileName: string): string {
  const parts = fileName.split('.')
  return parts.length > 1 ? parts.pop()!.toLowerCase() : ''
}

function stripExt(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '')
}

function downloadBlobBrowser(fileName: string, bytes: Uint8Array, mime = 'application/octet-stream') {
  const blob = new Blob([new Uint8Array(bytes)], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function parseGoogleDriveDownloadUrl(inputUrl: string): string {
  const m1 = inputUrl.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/)
  if (m1) return `https://drive.google.com/uc?export=download&id=${m1[1]}`
  const m2 = inputUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/)
  if (inputUrl.includes('drive.google.com') && m2) {
    return `https://drive.google.com/uc?export=download&id=${m2[1]}`
  }
  return inputUrl
}

export const App: React.FC = () => {
  const [hydrated, setHydrated] = useState(false)
  const [scores, setScores] = useState<ScoreItem[]>(() => getInitialState().scores)
  const [setLists, setSetLists] = useState<SetList[]>(() => getInitialState().setLists)
  const [settings, setSettings] = useState<AppSettings>(() => DEFAULT_APP_SETTINGS)

  const [section, setSection] = useState<LibrarySection>('catalog')
  const [searchQuery, setSearchQuery] = useState('')
  const [activeScoreId, setActiveScoreId] = useState<string | null>(null)

  const [layout, setLayout] = useState<PageLayoutMode>('single')
  const [paperTheme, setPaperTheme] = useState<PaperTheme>('white')
  const [zoom, setZoom] = useState(1.0)

  const [customizeOpen, setCustomizeOpen] = useState(false)
  const [importModal, setImportModal] = useState<{ open: boolean; tab: 'local' | 'cloud' }>({
    open: false,
    tab: 'local',
  })
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [soundFont, setSoundFont] = useState<SoundFontChoice>({
    mode: 'fluid',
    label: 'FluidR3Mono_GM.sf3 (Bundled 24 MB)',
  })

  const [performanceActive, setPerformanceActive] = useState(false)
  const [activeSetList, setActiveSetList] = useState<SetList | null>(null)
  const [activeSetListIdx, setActiveSetListIdx] = useState(0)

  // Active score runtime state
  const [viewerLoading, setViewerLoading] = useState(false)
  const [viewerStatus, setViewerStatus] = useState('')
  const [viewerError, setViewerError] = useState<string | null>(null)
  const [pageCount, setPageCount] = useState(0)
  const [currentPage, setCurrentPage] = useState(0)
  const [svgPages, setSvgPages] = useState<Record<number, string>>({})
  const [pdfPages, setPdfPages] = useState<Record<number, string>>({})
  const [measurePositions, setMeasurePositions] = useState<Positions | null>(null)
  const [segmentPositions, setSegmentPositions] = useState<Positions | null>(null)
  const [exportingFormat, setExportingFormat] = useState<ExportKind | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  // Audio playback runtime state
  const [isPlaying, setIsPlaying] = useState(false)
  const [synthesizing, setSynthesizing] = useState(false)
  const [synthProgress, setSynthProgress] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [tempoRate, setTempoRate] = useState(1.0)
  const [masterVolume, setMasterVolume] = useState(0.95)
  const [activeMeasureId, setActiveMeasureId] = useState<number | null>(null)
  const [activeSegmentId, setActiveSegmentId] = useState<number | null>(null)
  const [loopEnabled, setLoopEnabled] = useState(false)
  const [loopStartMeasureId, setLoopStartMeasureId] = useState<number | null>(null)
  const [loopEndMeasureId, setLoopEndMeasureId] = useState<number | null>(null)

  const sessionRef = useRef<RenderedScoreSession | null>(null)
  const pdfSessionRef = useRef<PdfSession | null>(null)
  const baseCacheRef = useRef<Map<string, { baseMscz: Uint8Array; originalKeySig: number }>>(new Map())
  const audioKeyRef = useRef<string>('')
  const stemsLoadedKeyRef = useRef<string>('')
  const audioEngineRef = useRef<ScoreAudioEngine | null>(null)
  const loadGenRef = useRef(0)

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur))
    }, 3200)
  }, [])

  // Hydrate persisted state
  useEffect(() => {
    let alive = true
    loadPersistedState().then((st) => {
      if (!alive) return
      setScores(st.scores)
      setSetLists(st.setLists)
      setSettings(st.settings)
      setLayout(st.settings.defaultLayout)
      setPaperTheme(st.settings.defaultPaperTheme)
      setHydrated(true)
    })
    return () => {
      alive = false
    }
  }, [])

  // Sync theme to document & Electron titlebar
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme
    window.desktopAPI?.setTitleBarTheme(settings.theme === 'dark')
  }, [settings.theme])

  // Debounced persistence
  useEffect(() => {
    if (!hydrated) return
    const timer = setTimeout(() => {
      void savePersistedState({ scores, setLists, settings })
    }, 350)
    return () => clearTimeout(timer)
  }, [scores, setLists, settings, hydrated])

  const activeScore = useMemo(
    () => scores.find((s) => s.id === activeScoreId) || null,
    [scores, activeScoreId],
  )

  const measurePositionsRef = useRef<Positions | null>(null)
  const segmentPositionsRef = useRef<Positions | null>(null)
  const autoTurnRef = useRef(settings.autoTurnPages)
  measurePositionsRef.current = measurePositions
  segmentPositionsRef.current = segmentPositions
  autoTurnRef.current = settings.autoTurnPages

  // Initialize Web Audio engine once
  useEffect(() => {
    const engine = new ScoreAudioEngine({
      onTick: (t) => {
        setCurrentTime(t)
        const tMs = t * 1000
        const mPos = measurePositionsRef.current
        if (mPos && mPos.events.length > 0) {
          let lo = 0
          let hi = mPos.events.length - 1
          let found = mPos.events[0].elid
          while (lo <= hi) {
            const mid = (lo + hi) >> 1
            if (mPos.events[mid].position <= tMs) {
              found = mPos.events[mid].elid
              lo = mid + 1
            } else {
              hi = mid - 1
            }
          }
          setActiveMeasureId(found)
          if (autoTurnRef.current) {
            const el = mPos.elements.find((e) => e.id === found)
            if (el) {
              setCurrentPage((prev) => (prev !== el.page ? el.page : prev))
            }
          }
        }

        const sPos = segmentPositionsRef.current
        if (sPos && sPos.events.length > 0) {
          let lo = 0
          let hi = sPos.events.length - 1
          let foundSeg = sPos.events[0].elid
          while (lo <= hi) {
            const mid = (lo + hi) >> 1
            if (sPos.events[mid].position <= tMs) {
              foundSeg = sPos.events[mid].elid
              lo = mid + 1
            } else {
              hi = mid - 1
            }
          }
          setActiveSegmentId(foundSeg)
        }
      },
      onEnded: () => {
        setIsPlaying(false)
      },
    })
    audioEngineRef.current = engine
    return () => {
      engine.dispose()
      sessionRef.current?.score.destroy(false)
    }
  }, [])

  // Sync metronome & master volume to audio engine
  useEffect(() => {
    audioEngineRef.current?.setMetronome(settings.metronomeEnabled, settings.metronomeVolume)
  }, [settings.metronomeEnabled, settings.metronomeVolume])

  useEffect(() => {
    audioEngineRef.current?.setMasterVolume(masterVolume)
  }, [masterVolume])

  const cleanupCurrentSession = useCallback(() => {
    audioEngineRef.current?.stop()
    setIsPlaying(false)
    setCurrentTime(0)
    setActiveMeasureId(null)
    setActiveSegmentId(null)
    if (sessionRef.current) {
      try {
        sessionRef.current.score.destroy(false)
      } catch {
        // ignore
      }
      sessionRef.current = null
    }
    pdfSessionRef.current = null
    setSvgPages({})
    setPdfPages({})
    setMeasurePositions(null)
    setSegmentPositions(null)
    audioKeyRef.current = ''
    stemsLoadedKeyRef.current = ''
  }, [])

  const loadScoreIntoViewer = useCallback(
    async (score: ScoreItem, overrideSettings?: ScoreCustomSettings) => {
      const gen = ++loadGenRef.current
      cleanupCurrentSession()
      setViewerLoading(true)
      setViewerError(null)
      setViewerStatus(`Loading "${score.title}"...`)
      setCurrentPage(0)
      setLoopEnabled(false)
      setLoopStartMeasureId(null)
      setLoopEndMeasureId(null)

      const effectiveSettings = overrideSettings || score.customSettings

      try {
        if (score.format === 'pdf') {
          setViewerStatus('Rendering PDF pages...')
          const bytes = await readBinaryScoreFile(score.id, 'pdf')
          if (!bytes) throw new Error('PDF file not found in local offline cache.')
          const pdfSession = await openPdfSession(bytes)
          if (gen !== loadGenRef.current) return
          pdfSessionRef.current = pdfSession
          setPageCount(pdfSession.pages)
          setDuration(0)
          const firstPage = await renderPdfPageDataUrl(pdfSession, 0)
          if (gen !== loadGenRef.current) return
          setPdfPages({ 0: firstPage.dataUrl })
          setScores((prev) =>
            prev.map((s) =>
              s.id === score.id ? { ...s, pages: pdfSession.pages, lastOpenedAt: Date.now() } : s,
            ),
          )
          setViewerLoading(false)
          return
        }

        // Interactive MuseScore / MusicXML / MIDI / Guitar Pro score
        let cached = baseCacheRef.current.get(score.id)
        let rawBytes: Uint8Array | null = null
        if (!cached) {
          setViewerStatus('Reading score archive...')
          if (score.sourceType === 'demo' && score.demoFileName) {
            rawBytes = await loadDemoBytes(score.demoFileName)
          } else {
            rawBytes = await readBinaryScoreFile(score.id, score.format)
          }
          if (!rawBytes) {
            throw new Error(`Score file "${score.title}" is missing from local storage.`)
          }
        }

        setViewerStatus('Engraving notation with MuseScore WebAssembly...')
        const session = await openScoreSession(
          score.format as InputFileFormat,
          rawBytes || new Uint8Array(),
          effectiveSettings,
          cached?.baseMscz,
          cached?.originalKeySig,
        )

        if (gen !== loadGenRef.current) {
          session.score.destroy(false)
          return
        }

        if (!cached) {
          baseCacheRef.current.set(score.id, {
            baseMscz: session.baseMscz,
            originalKeySig: session.originalKeySig,
          })
        }

        sessionRef.current = session
        setPageCount(session.pages)
        setMeasurePositions(session.measurePositions)
        setSegmentPositions(session.positions)
        setDuration(session.metadata.duration || 0)
        audioEngineRef.current?.setMeasureTiming(
          session.measurePositions,
          session.metadata.timesig || score.timesig,
        )
        audioEngineRef.current?.setMixerState(
          effectiveSettings.mutedParts,
          effectiveSettings.soloParts,
          effectiveSettings.partVolumes,
        )

        // Render page 0 immediately
        const firstSvg = await renderScorePageSvg(session, 0)
        if (gen !== loadGenRef.current) return
        setSvgPages({ 0: firstSvg })

        // Sync metadata back to score item
        setScores((prev) =>
          prev.map((s) =>
            s.id === score.id
              ? {
                  ...s,
                  pages: session.pages,
                  measures: session.metadata.measures,
                  duration: session.metadata.duration,
                  keysig: session.originalKeySig,
                  timesig: session.metadata.timesig || s.timesig,
                  tempo: session.metadata.tempo || s.tempo,
                  parts: session.metadata.parts.map((p, idx) => ({
                    index: idx,
                    name: p.name || p.instrumentName || `Part ${idx + 1}`,
                    instrumentId: p.instrumentId,
                    program: p.program,
                    hasPitchedStaff: p.hasPitchedStaff === 'true',
                    hasTabStaff: p.hasTabStaff === 'true',
                    hasDrumStaff: p.hasDrumStaff === 'true',
                  })),
                  lastOpenedAt: Date.now(),
                }
              : s,
          ),
        )
        setViewerLoading(false)
      } catch (err) {
        if (gen !== loadGenRef.current) return
        setViewerError(err instanceof Error ? err.message : String(err))
        setViewerLoading(false)
      }
    },
    [cleanupCurrentSession],
  )

  const handleOpenScore = useCallback(
    (score: ScoreItem) => {
      setActiveScoreId(score.id)
      setSection('viewer')
      void loadScoreIntoViewer(score)
    },
    [loadScoreIntoViewer],
  )

  const handleRequestPageRender = useCallback(
    async (pages: number[]) => {
      const pdf = pdfSessionRef.current
      if (pdf) {
        for (const p of pages) {
          if (p < 0 || p >= pdf.pages) continue
          setPdfPages((prev) => {
            if (prev[p]) return prev
            void renderPdfPageDataUrl(pdf, p).then((res) => {
              setPdfPages((latest) => ({ ...latest, [p]: res.dataUrl }))
            })
            return prev
          })
        }
        return
      }

      const session = sessionRef.current
      if (!session) return
      for (const p of pages) {
        if (p < 0 || p >= session.pages) continue
        if (session.svgCache.has(p)) {
          setSvgPages((prev) => (prev[p] ? prev : { ...prev, [p]: session.svgCache.get(p)! }))
          continue
        }
        try {
          const svg = await renderScorePageSvg(session, p)
          if (sessionRef.current === session) {
            setSvgPages((prev) => ({ ...prev, [p]: svg }))
          }
        } catch {
          // ignore if session swapped
        }
      }
    },
    [],
  )

  const buildSynthKey = (score: ScoreItem, sfMode: SoundFontChoice) =>
    `${score.id}:${score.customSettings.transposeSemitones}:${score.customSettings.excerptId}:${JSON.stringify(score.customSettings.instrumentOverrides)}:${sfMode.mode}:${sfMode.label}`

  const ensureAudioReady = useCallback(
    async (needStems = false) => {
      const score = activeScore
      const session = sessionRef.current
      const engine = audioEngineRef.current
      if (!score || !session || !engine) return false

      const key = buildSynthKey(score, soundFont)
      if (needStems && stemsLoadedKeyRef.current === key && engine.hasStems()) {
        return true
      }
      if (!needStems && audioKeyRef.current === key && engine.hasAudio()) {
        return true
      }

      setSynthesizing(true)
      setSynthProgress(0)
      try {
        if (needStems && session.metadata.parts.length > 1) {
          const partCount = session.metadata.parts.length
          const stems: StemData[] = await synthesizePartStems(
            session.baseMscz,
            score.customSettings,
            session.originalKeySig,
            partCount,
            (partIdx, pct) => {
              setSynthProgress(Math.round(((partIdx + pct / 100) / partCount) * 100))
            },
          )
          engine.setPartStems(stems)
          engine.setMixerState(
            score.customSettings.mutedParts,
            score.customSettings.soloParts,
            score.customSettings.partVolumes,
          )
          audioKeyRef.current = key
          stemsLoadedKeyRef.current = key
          setDuration(engine.getDuration())
        } else {
          const transformed = transformMsczArchive(session.baseMscz, {
            originalKeySig: session.originalKeySig,
            transposeSemitones: score.customSettings.transposeSemitones,
            preferFlats: score.customSettings.preferFlats,
            noteSizeScale: score.customSettings.noteSizeScale,
            instrumentOverrides: score.customSettings.instrumentOverrides,
          })
          const pcm = await synthesizeScorePcm(
            transformed,
            score.customSettings.excerptId,
            (pct) => setSynthProgress(pct),
          )
          engine.setMixBuffer(pcm)
          audioKeyRef.current = key
          setDuration(pcm.duration)
        }
        return true
      } catch (err) {
        showToast(`Audio synthesis failed: ${err instanceof Error ? err.message : String(err)}`)
        return false
      } finally {
        setSynthesizing(false)
      }
    },
    [activeScore, soundFont, showToast],
  )

  const handleTogglePlay = useCallback(async () => {
    const engine = audioEngineRef.current
    if (!engine || !activeScore || activeScore.format === 'pdf') return
    if (engine.isPlaying()) {
      engine.pause()
      setIsPlaying(false)
      return
    }
    const hasMixerOverrides =
      Object.values(activeScore.customSettings.mutedParts).some(Boolean) ||
      Object.values(activeScore.customSettings.soloParts).some(Boolean)
    const ok = await ensureAudioReady(hasMixerOverrides)
    if (!ok) return
    await engine.play()
    setIsPlaying(true)
  }, [activeScore, ensureAudioReady])

  const handleStop = useCallback(() => {
    audioEngineRef.current?.stop()
    setIsPlaying(false)
  }, [])

  const handleSeek = useCallback((sec: number) => {
    audioEngineRef.current?.seek(sec)
    setCurrentTime(sec)
  }, [])

  const handleJumpMeasure = useCallback(
    async (measureId: number) => {
      if (!measurePositions || !activeScore || activeScore.format === 'pdf') return
      const ev = measurePositions.events.find((e) => e.elid === measureId)
      const sec = ev ? ev.position / 1000 : 0
      setActiveMeasureId(measureId)
      const el = measurePositions.elements.find((e) => e.id === measureId)
      if (el) setCurrentPage(el.page)

      const engine = audioEngineRef.current
      if (!engine) return
      if (!engine.hasAudio()) {
        const ok = await ensureAudioReady(false)
        if (!ok) return
      }
      engine.seek(sec)
      setCurrentTime(sec)
    },
    [measurePositions, activeScore, ensureAudioReady],
  )

  const handleApplyCustomSettings = useCallback(
    (next: ScoreCustomSettings) => {
      if (!activeScore) return
      setScores((prev) =>
        prev.map((s) => (s.id === activeScore.id ? { ...s, customSettings: next } : s)),
      )
      void loadScoreIntoViewer({ ...activeScore, customSettings: next }, next)
    },
    [activeScore, loadScoreIntoViewer],
  )

  const handleRevertOriginal = useCallback(() => {
    if (!activeScore) return
    const reset: ScoreCustomSettings = {
      ...DEFAULT_CUSTOM_SETTINGS,
      instrumentOverrides: {},
      mutedParts: {},
      soloParts: {},
      partVolumes: {},
    }
    handleApplyCustomSettings(reset)
    showToast('Reverted score to original arrangement.')
  }, [activeScore, handleApplyCustomSettings, showToast])

  const handleTrackChange = useCallback(
    async (index: number, patch: Partial<AudioTrackState>) => {
      if (!activeScore) return
      const prevSettings = activeScore.customSettings
      const nextSettings: ScoreCustomSettings = {
        ...prevSettings,
        mutedParts: {
          ...prevSettings.mutedParts,
          ...(patch.muted !== undefined ? { [index]: patch.muted } : {}),
        },
        soloParts: {
          ...prevSettings.soloParts,
          ...(patch.solo !== undefined ? { [index]: patch.solo } : {}),
        },
        partVolumes: {
          ...prevSettings.partVolumes,
          ...(patch.volume !== undefined ? { [index]: patch.volume } : {}),
        },
      }
      setScores((prev) =>
        prev.map((s) => (s.id === activeScore.id ? { ...s, customSettings: nextSettings } : s)),
      )
      const engine = audioEngineRef.current
      if (!engine) return
      engine.setMixerState(
        nextSettings.mutedParts,
        nextSettings.soloParts,
        nextSettings.partVolumes,
      )
      if (!engine.hasStems() && activeScore.parts.length > 1) {
        const wasPlaying = engine.isPlaying()
        const cur = engine.getCurrentScoreTime()
        if (wasPlaying) engine.pause()
        const ok = await ensureAudioReady(true)
        if (ok && wasPlaying) {
          await engine.play(cur)
          setIsPlaying(true)
        }
      }
    },
    [activeScore, ensureAudioReady],
  )

  const handleExport = useCallback(
    async (kind: ExportKind) => {
      if (!activeScore) return
      setExportingFormat(kind)
      try {
        let data: Uint8Array
        if (activeScore.format === 'pdf' && kind === 'pdf') {
          const raw = await readBinaryScoreFile(activeScore.id, 'pdf')
          if (!raw) throw new Error('PDF not found')
          data = raw
        } else {
          const session = sessionRef.current
          if (!session) throw new Error('Score is not loaded')
          data = await exportScoreFormat(session, kind, currentPage)
        }

        const extMap: Record<ExportKind, string> = {
          pdf: 'pdf',
          musicxml: 'musicxml',
          mxl: 'mxl',
          mscz: 'mscz',
          midi: 'mid',
          wav: 'wav',
          ogg: 'ogg',
          png: 'png',
        }
        const safeTitle = activeScore.title.replace(/[^a-zA-Z0-9_-]+/g, '_')
        const fileName = `${safeTitle}.${extMap[kind]}`

        if (window.desktopAPI) {
          const savedPath = await window.desktopAPI.saveExportFile(
            fileName,
            [{ name: `${kind.toUpperCase()} File`, extensions: [extMap[kind]] }],
            data,
          )
          if (savedPath) showToast(`Saved export to ${savedPath}`)
        } else {
          downloadBlobBrowser(fileName, data)
          showToast(`Downloaded ${fileName}`)
        }
      } catch (err) {
        showToast(`Export failed: ${err instanceof Error ? err.message : String(err)}`)
      } finally {
        setExportingFormat(null)
      }
    },
    [activeScore, currentPage, showToast],
  )

  // Sync loop boundaries to engine
  useEffect(() => {
    const engine = audioEngineRef.current
    if (!engine || !measurePositions) return
    if (loopEnabled && loopStartMeasureId !== null && loopEndMeasureId !== null) {
      const a = Math.min(loopStartMeasureId, loopEndMeasureId)
      const b = Math.max(loopStartMeasureId, loopEndMeasureId)
      const evA = measurePositions.events.find((e) => e.elid === a)
      const nextAfterB = measurePositions.events.find((e) => e.elid === b + 1)
      const startSec = evA ? evA.position / 1000 : 0
      const endSec = nextAfterB ? nextAfterB.position / 1000 : duration
      engine.setLoop(true, startSec, endSec)
    } else {
      engine.setLoop(false, 0, duration)
    }
  }, [loopEnabled, loopStartMeasureId, loopEndMeasureId, measurePositions, duration])

  // Import helper (probes metadata cleanly via WebMscore or PDF.js)
  const ingestRawFiles = useCallback(
    async (
      items: { name: string; ext: string; data: Uint8Array }[],
      sourceType: 'imported' | 'cloud' = 'imported',
    ) => {
      const added: ScoreItem[] = []
      for (const item of items) {
        const ext = item.ext.toLowerCase()
        if (!SUPPORTED_SCORE_EXTS.has(ext)) continue
        const id = `${sourceType}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        await saveBinaryScoreFile(id, ext, item.data)

        if (ext === 'pdf') {
          let pages = 1
          try {
            const pdf = await openPdfSession(item.data)
            pages = pdf.pages
          } catch {
            // fallback page count
          }
          added.push({
            id,
            title: stripExt(item.name),
            composer: 'Uploaded PDF',
            instrumentLabel: 'PDF Sheet Music',
            genre: 'Personal Library',
            difficulty: 'Intermediate',
            format: 'pdf',
            sourceType,
            pages,
            measures: 0,
            duration: 0,
            keysig: 0,
            timesig: '4/4',
            tempo: 2,
            hasLyrics: false,
            hasHarmonies: false,
            parts: [],
            isPassTitle: false,
            isFavorite: false,
            isWishlisted: false,
            isDownloadedOffline: true,
            addedAt: Date.now(),
            customSettings: { ...DEFAULT_CUSTOM_SETTINGS },
          })
        } else {
          let title = stripExt(item.name)
          let composer = 'Imported Arrangement'
          let pages = 1
          let measures = 0
          let dur = 0
          let keysig = 0
          let timesig = '4/4'
          let tempo = 2
          let hasLyrics = false
          let hasHarmonies = false
          let parts: ScoreItem['parts'] = []

          if (window.WebMscore) {
            await window.WebMscore.ready
            const probe = await window.WebMscore.load(ext as InputFileFormat, new Uint8Array(item.data))
            try {
              const meta = await probe.metadata()
              title = meta.title || title
              composer = meta.composer || composer
              pages = meta.pages || 1
              measures = meta.measures || 0
              dur = meta.duration || 0
              keysig = meta.keysig || 0
              timesig = meta.timesig || '4/4'
              tempo = meta.tempo || 2
              hasLyrics = meta.hasLyrics === 'true'
              hasHarmonies = meta.hasHarmonies === 'true'
              parts = meta.parts.map((p, idx) => ({
                index: idx,
                name: p.name || p.instrumentName || `Part ${idx + 1}`,
                instrumentId: p.instrumentId,
                program: p.program,
                hasPitchedStaff: p.hasPitchedStaff === 'true',
                hasTabStaff: p.hasTabStaff === 'true',
                hasDrumStaff: p.hasDrumStaff === 'true',
              }))
            } finally {
              probe.destroy(false)
            }
          }

          added.push({
            id,
            title,
            composer,
            instrumentLabel: parts[0]?.name || 'Ensemble',
            genre: 'Imported Score',
            difficulty: 'Intermediate',
            format: ext as ScoreFormat,
            sourceType,
            pages,
            measures,
            duration: dur,
            keysig,
            timesig,
            tempo,
            hasLyrics,
            hasHarmonies,
            parts,
            isPassTitle: false,
            isFavorite: false,
            isWishlisted: false,
            isDownloadedOffline: true,
            addedAt: Date.now(),
            customSettings: { ...DEFAULT_CUSTOM_SETTINGS },
          })
        }
      }

      if (added.length > 0) {
        setScores((prev) => [...added, ...prev])
        handleOpenScore(added[0])
      }
    },
    [handleOpenScore],
  )

  const handleImportFiles = useCallback(
    async (files: File[]) => {
      const prepared = await Promise.all(
        files.map(async (f) => ({
          name: f.name,
          ext: getExt(f.name),
          data: new Uint8Array(await f.arrayBuffer()),
        })),
      )
      await ingestRawFiles(prepared, 'imported')
    },
    [ingestRawFiles],
  )

  const handleImportGoogleDriveUrl = useCallback(
    async (rawUrl: string, titleHint?: string) => {
      const dlUrl = parseGoogleDriveDownloadUrl(rawUrl)
      let bytes: Uint8Array
      let fileName = titleHint ? `${titleHint}.pdf` : 'Cloud_Sheet_Music.pdf'

      if (window.desktopAPI) {
        const res = await window.desktopAPI.fetchRemoteUrl(dlUrl)
        if (!res.ok || !res.data) {
          throw new Error(res.error || `Failed fetching URL (${res.status})`)
        }
        bytes = new Uint8Array(res.data)
        if (res.fileName) fileName = res.fileName
      } else {
        const resp = await fetch(dlUrl)
        if (!resp.ok) throw new Error(`HTTP ${resp.status} while downloading from URL`)
        bytes = new Uint8Array(await resp.arrayBuffer())
      }

      // Sniff magic bytes (%PDF vs ZIP/MSCZ vs XML) if extension unknown
      let ext = getExt(fileName)
      if (!SUPPORTED_SCORE_EXTS.has(ext)) {
        const head = new TextDecoder().decode(bytes.slice(0, 16))
        if (head.startsWith('%PDF')) ext = 'pdf'
        else if (bytes[0] === 0x50 && bytes[1] === 0x4b) ext = 'mscz'
        else if (head.includes('<?xml') || head.includes('<score-partwise')) ext = 'musicxml'
        else if (head.startsWith('MThd')) ext = 'mid'
        else ext = 'pdf'
        fileName = `${titleHint || 'Imported_Score'}.${ext}`
      }

      await ingestRawFiles([{ name: fileName, ext, data: bytes }], 'cloud')
    },
    [ingestRawFiles],
  )

  // Global Bluetooth pedal & keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT'
      if (inInput) return

      if (e.key === 'Escape' && performanceActive) {
        e.preventDefault()
        setPerformanceActive(false)
        return
      }

      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault()
        setSettingsOpen(true)
        return
      }

      if (section !== 'viewer' && !performanceActive) return

      const pedal = settings.pedal
      const step = layout === 'spread' || performanceActive ? 2 : 1

      if (pedal.enabled && pedal.nextPageKeys.includes(e.code)) {
        e.preventDefault()
        setCurrentPage((p) => Math.min(Math.max(0, pageCount - 1), p + step))
        return
      }
      if (pedal.enabled && pedal.prevPageKeys.includes(e.code)) {
        e.preventDefault()
        setCurrentPage((p) => Math.max(0, p - step))
        return
      }
      if (pedal.enabled && pedal.playPauseKeys.includes(e.code)) {
        e.preventDefault()
        void handleTogglePlay()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [section, performanceActive, settings.pedal, layout, pageCount, handleTogglePlay])

  // Native Electron menu & file-open association events
  useEffect(() => {
    if (!window.desktopAPI) return
    const offMenu = window.desktopAPI.onMenuCommand((cmd, payload) => {
      if (cmd === 'open-file') setImportModal({ open: true, tab: 'local' })
      else if (cmd === 'open-cloud-import') setImportModal({ open: true, tab: 'cloud' })
      else if (cmd === 'nav' && typeof payload === 'string') setSection(payload as LibrarySection)
      else if (cmd === 'layout' && typeof payload === 'string') setLayout(payload as PageLayoutMode)
      else if (cmd === 'toggle-performance') {
        if (activeScore) setPerformanceActive((v) => !v)
      } else if (cmd === 'toggle-customize') {
        if (activeScore) setCustomizeOpen((v) => !v)
      } else if (cmd === 'toggle-play') void handleTogglePlay()
      else if (cmd === 'stop-playback') handleStop()
      else if (cmd === 'toggle-metronome') {
        setSettings((s) => ({ ...s, metronomeEnabled: !s.metronomeEnabled }))
      } else if (cmd === 'open-settings') setSettingsOpen(true)
      else if (cmd === 'print') void window.desktopAPI?.printCurrentView()
      else if (cmd === 'export' && typeof payload === 'string') {
        void handleExport(payload as ExportKind)
      } else if (cmd === 'transpose-delta' && typeof payload === 'number' && activeScore) {
        handleApplyCustomSettings({
          ...activeScore.customSettings,
          transposeSemitones: Math.max(
            -11,
            Math.min(11, activeScore.customSettings.transposeSemitones + payload),
          ),
        })
      } else if (cmd === 'transpose-reset' && activeScore) {
        handleApplyCustomSettings({ ...activeScore.customSettings, transposeSemitones: 0 })
      }
    })

    const offExt = window.desktopAPI.onExternalFileOpen((file) => {
      void ingestRawFiles([{ name: file.name, ext: file.ext, data: new Uint8Array(file.data) }], 'imported')
    })

    const offStoreDownload = window.desktopAPI.onStoreDownloadedFile((file) => {
      showToast(`Captured download "${file.name}" into your library!`)
      void ingestRawFiles([{ name: file.name, ext: file.ext, data: new Uint8Array(file.data) }], 'cloud')
    })

    return () => {
      offMenu()
      offExt()
      offStoreDownload()
    }
  }, [activeScore, handleTogglePlay, handleStop, handleExport, handleApplyCustomSettings, ingestRawFiles, showToast])

  const tracks: AudioTrackState[] = useMemo(() => {
    if (!activeScore) return []
    return activeScore.parts.map((p, idx) => ({
      index: idx,
      name: p.name,
      muted: !!activeScore.customSettings.mutedParts[idx],
      solo: !!activeScore.customSettings.soloParts[idx],
      volume: activeScore.customSettings.partVolumes[idx] ?? 1.0,
    }))
  }, [activeScore])

  const toggleScoreFlag = (id: string, field: 'isFavorite' | 'isWishlisted' | 'isDownloadedOffline') => {
    setScores((prev) => prev.map((s) => (s.id === id ? { ...s, [field]: !s[field] } : s)))
  }

  const handleAddToSetList = (scoreId: string, setListId: string) => {
    setSetLists((prev) =>
      prev.map((sl) =>
        sl.id === setListId
          ? {
              ...sl,
              updatedAt: Date.now(),
              entries: [
                ...sl.entries,
                { id: `sl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, scoreId },
              ],
            }
          : sl,
      ),
    )
    const target = setLists.find((s) => s.id === setListId)
    showToast(`Added to "${target?.name || 'Set List'}"`)
  }

  const handlePerformSetList = (sl: SetList, startIndex = 0) => {
    const entry = sl.entries[startIndex]
    const sc = scores.find((s) => s.id === entry?.scoreId)
    if (!sc) return
    setActiveSetList(sl)
    setActiveSetListIdx(startIndex)
    setActiveScoreId(sc.id)
    setSection('viewer')
    setPerformanceActive(true)
    void loadScoreIntoViewer(sc)
  }

  const handlePrint = async () => {
    if (window.desktopAPI) {
      await window.desktopAPI.printCurrentView()
    } else {
      window.print()
    }
  }

  const handleExportBackup = () => {
    const json = JSON.stringify({ scores, setLists, settings }, null, 2)
    downloadBlobBrowser('SheetMusicDirect_Library_Backup.json', new TextEncoder().encode(json), 'application/json')
    showToast('Exported library sync bundle.')
  }

  const handleImportBackup = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text())
      if (Array.isArray(parsed.scores)) setScores(parsed.scores)
      if (Array.isArray(parsed.setLists)) setSetLists(parsed.setLists)
      if (parsed.settings) setSettings((prev) => ({ ...prev, ...parsed.settings }))
      showToast('Restored library backup!')
    } catch {
      showToast('Invalid backup JSON file.')
    }
  }

  const offlineCount = scores.filter((s) => s.isDownloadedOffline).length
  const baseBpm = activeScore ? Math.round((activeScore.tempo || 2) * 60) : 120

  return (
    <div className="app-shell">
      <TitleBar
        section={section}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        theme={settings.theme}
        onToggleTheme={() =>
          setSettings((s) => ({ ...s, theme: s.theme === 'dark' ? 'light' : 'dark' }))
        }
        passActive={settings.passSubscriptionActive}
        offlineCount={offlineCount}
        isElectron={Boolean(window.desktopAPI)}
        onOpenImport={() => setImportModal({ open: true, tab: 'local' })}
        onOpenSettings={() => setSettingsOpen(true)}
        onNavigate={(s) => setSection(s)}
      />

      <div className="workspace-body">
        <Sidebar
          section={section}
          onNavigate={setSection}
          scores={scores}
          setLists={setLists}
          activeScore={activeScore}
          pedalProfileLabel={PEDAL_PRESETS[settings.pedal.profile]?.label || 'Custom'}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <main className="main-content">
          {section === 'catalog' && (
            <CatalogView
              scores={scores}
              setLists={setLists}
              searchQuery={searchQuery}
              onOpenScore={handleOpenScore}
              onToggleFavorite={(id) => toggleScoreFlag(id, 'isFavorite')}
              onToggleWishlist={(id) => toggleScoreFlag(id, 'isWishlisted')}
              onToggleOffline={(id) => toggleScoreFlag(id, 'isDownloadedOffline')}
              onAddToSetList={handleAddToSetList}
            />
          )}

          {section === 'store' && (
            <OnlineStoreView
              suspended={importModal.open || settingsOpen || performanceActive}
            />
          )}

          {(section === 'library' ||
            section === 'favorites' ||
            section === 'wishlist' ||
            section === 'pdfs' ||
            section === 'offline') && (
            <LibraryView
              mode={section}
              scores={scores}
              setLists={setLists}
              searchQuery={searchQuery}
              onOpenScore={handleOpenScore}
              onToggleFavorite={(id) => toggleScoreFlag(id, 'isFavorite')}
              onToggleWishlist={(id) => toggleScoreFlag(id, 'isWishlisted')}
              onToggleOffline={(id) => toggleScoreFlag(id, 'isDownloadedOffline')}
              onDeleteScore={(id) => {
                const target = scores.find((s) => s.id === id)
                if (target) void deleteBinaryScoreFile(target.id, target.format)
                setScores((prev) => prev.filter((s) => s.id !== id))
                if (activeScoreId === id) {
                  setActiveScoreId(null)
                  setSection('library')
                }
              }}
              onAddToSetList={handleAddToSetList}
              onOpenImport={() => setImportModal({ open: true, tab: 'local' })}
              onDropFiles={(fl) => void handleImportFiles(Array.from(fl))}
            />
          )}

          {section === 'setlists' && (
            <SetListsView
              setLists={setLists}
              scores={scores}
              onCreateSetList={(name, description, venueOrOccasion) => {
                const created: SetList = {
                  id: `setlist-${Date.now()}`,
                  name,
                  description,
                  venueOrOccasion,
                  createdAt: Date.now(),
                  updatedAt: Date.now(),
                  entries: [],
                }
                setSetLists((prev) => [created, ...prev])
              }}
              onUpdateSetList={(updated) =>
                setSetLists((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
              }
              onDeleteSetList={(id) => setSetLists((prev) => prev.filter((s) => s.id !== id))}
              onPerformSetList={handlePerformSetList}
              onOpenScore={handleOpenScore}
            />
          )}

          {section === 'viewer' && activeScore && (
            <div className="viewer-workspace">
              <div className="viewer-main-row">
                <ScoreViewer
                  score={activeScore}
                  pageCount={pageCount}
                  currentPage={currentPage}
                  loading={viewerLoading}
                  loadingStatus={viewerStatus}
                  error={viewerError}
                  svgPages={svgPages}
                  pdfPages={pdfPages}
                  measurePositions={measurePositions}
                  segmentPositions={segmentPositions}
                  activeMeasureId={activeMeasureId}
                  activeSegmentId={activeSegmentId}
                  loopStartMeasureId={loopStartMeasureId}
                  loopEndMeasureId={loopEndMeasureId}
                  layout={layout}
                  paperTheme={paperTheme}
                  zoom={zoom}
                  isPlaying={isPlaying}
                  pedalConfig={settings.pedal}
                  onBack={() => setSection('library')}
                  onPageChange={setCurrentPage}
                  onLayoutChange={setLayout}
                  onPaperThemeChange={setPaperTheme}
                  onZoomChange={setZoom}
                  onClickMeasure={(mId) => void handleJumpMeasure(mId)}
                  onToggleCustomize={() => setCustomizeOpen((v) => !v)}
                  onEnterPerformance={() => {
                    setActiveSetList(null)
                    setPerformanceActive(true)
                  }}
                  onToggleFavorite={() => toggleScoreFlag(activeScore.id, 'isFavorite')}
                  onToggleOffline={() => toggleScoreFlag(activeScore.id, 'isDownloadedOffline')}
                  onPrint={() => void handlePrint()}
                  onOpenSettings={() => setSettingsOpen(true)}
                  onRequestPageRender={(pages) => void handleRequestPageRender(pages)}
                  onRetryLoad={() => void loadScoreIntoViewer(activeScore)}
                />

                <CustomizeDrawer
                  open={customizeOpen}
                  score={activeScore}
                  metadata={sessionRef.current?.metadata || null}
                  busy={viewerLoading}
                  exportingFormat={exportingFormat}
                  onClose={() => setCustomizeOpen(false)}
                  onApplySettings={handleApplyCustomSettings}
                  onRevertOriginal={handleRevertOriginal}
                  onExport={(kind) => void handleExport(kind)}
                />
              </div>

              <PlaybackBar
                isPdf={activeScore.format === 'pdf'}
                isPlaying={isPlaying}
                synthesizing={synthesizing}
                synthProgress={synthProgress}
                currentTime={currentTime}
                duration={duration}
                tempoRate={tempoRate}
                baseBpm={baseBpm}
                metronomeEnabled={settings.metronomeEnabled}
                metronomeVolume={settings.metronomeVolume}
                masterVolume={masterVolume}
                loopEnabled={loopEnabled}
                loopStartMeasureId={loopStartMeasureId}
                loopEndMeasureId={loopEndMeasureId}
                activeMeasureId={activeMeasureId}
                measureCount={activeScore.measures}
                tracks={tracks}
                currentPage={currentPage}
                pageCount={pageCount}
                onTogglePlay={() => void handleTogglePlay()}
                onStop={handleStop}
                onSeek={handleSeek}
                onTempoChange={(r) => {
                  setTempoRate(r)
                  audioEngineRef.current?.setTempo(r)
                }}
                onToggleMetronome={() =>
                  setSettings((s) => ({ ...s, metronomeEnabled: !s.metronomeEnabled }))
                }
                onMetronomeVolumeChange={(v) =>
                  setSettings((s) => ({ ...s, metronomeVolume: v }))
                }
                onMasterVolumeChange={setMasterVolume}
                onToggleLoop={() => setLoopEnabled((v) => !v)}
                onSetLoopStart={() => setLoopStartMeasureId(activeMeasureId ?? 0)}
                onSetLoopEnd={() => {
                  setLoopEndMeasureId(activeMeasureId ?? Math.max(0, activeScore.measures - 1))
                  if (loopStartMeasureId !== null) setLoopEnabled(true)
                }}
                onClearLoop={() => {
                  setLoopEnabled(false)
                  setLoopStartMeasureId(null)
                  setLoopEndMeasureId(null)
                }}
                onJumpMeasure={(m) => void handleJumpMeasure(m)}
                onTrackChange={(idx, patch) => void handleTrackChange(idx, patch)}
                onPageChange={setCurrentPage}
              />
            </div>
          )}
        </main>
      </div>

      {performanceActive && activeScore && (
        <PerformanceMode
          score={activeScore}
          setList={activeSetList}
          setListIndex={activeSetListIdx}
          pageCount={pageCount}
          currentPage={currentPage}
          paperTheme={paperTheme}
          svgPages={svgPages}
          pdfPages={pdfPages}
          isPlaying={isPlaying}
          pedalConfig={settings.pedal}
          onPageChange={setCurrentPage}
          onTogglePlay={() => void handleTogglePlay()}
          onSelectSetListIndex={(idx) => {
            if (!activeSetList) return
            handlePerformSetList(activeSetList, idx)
          }}
          onExit={() => setPerformanceActive(false)}
          onRequestPageRender={(pages) => void handleRequestPageRender(pages)}
        />
      )}

      <ImportModal
        open={importModal.open}
        initialTab={importModal.tab}
        onClose={() => setImportModal((v) => ({ ...v, open: false }))}
        onImportFiles={handleImportFiles}
        onImportNativeFiles={ingestRawFiles}
        onImportGoogleDriveUrl={handleImportGoogleDriveUrl}
      />

      <SettingsModal
        open={settingsOpen}
        pedalConfig={settings.pedal}
        soundFont={soundFont}
        onClose={() => setSettingsOpen(false)}
        onSavePedalConfig={(pedal: PedalConfig) => setSettings((s) => ({ ...s, pedal }))}
        onChangeSoundFont={(sf) => {
          setSoundFont(sf)
          configureSoundFont(sf.mode, sf.customBytes)
          audioKeyRef.current = ''
          stemsLoadedKeyRef.current = ''
          showToast(`SoundFont switched to ${sf.label}`)
        }}
        onExportBackup={handleExportBackup}
        onImportBackup={(f) => void handleImportBackup(f)}
      />

      {toast && <div className="toast-banner">{toast}</div>}
    </div>
  )
}

export default App
