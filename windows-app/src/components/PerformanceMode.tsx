import React, { useEffect, useState } from 'react'
import {
  X,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  Columns2,
  File as FileIcon,
  SkipBack,
  SkipForward,
  Footprints,
} from 'lucide-react'
import type { PaperTheme, PedalConfig, ScoreItem, SetList } from '../types'

interface PerformanceModeProps {
  score: ScoreItem
  setList: SetList | null
  setListIndex: number
  pageCount: number
  currentPage: number
  paperTheme: PaperTheme
  svgPages: Record<number, string>
  pdfPages: Record<number, string>
  isPlaying: boolean
  pedalConfig: PedalConfig
  onPageChange: (page: number) => void
  onTogglePlay: () => void
  onSelectSetListIndex: (idx: number) => void
  onExit: () => void
  onRequestPageRender: (pages: number[]) => void
}

export const PerformanceMode: React.FC<PerformanceModeProps> = ({
  score,
  setList,
  setListIndex,
  pageCount,
  currentPage,
  paperTheme,
  svgPages,
  pdfPages,
  isPlaying,
  pedalConfig,
  onPageChange,
  onTogglePlay,
  onSelectSetListIndex,
  onExit,
  onRequestPageRender,
}) => {
  const [twoPage, setTwoPage] = useState(true)
  const [hudVisible, setHudVisible] = useState(true)

  const pagesToShow = twoPage
    ? (() => {
        const start = currentPage % 2 === 0 ? currentPage : currentPage - 1
        return start + 1 < pageCount ? [start, start + 1] : [start]
      })()
    : [currentPage]

  useEffect(() => {
    onRequestPageRender(pagesToShow)
  }, [pagesToShow.join(','), onRequestPageRender])

  useEffect(() => {
    window.desktopAPI?.setPerformanceMode(true)
    return () => {
      window.desktopAPI?.setPerformanceMode(false)
    }
  }, [])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const resetTimer = () => {
      setHudVisible(true)
      clearTimeout(timer)
      timer = setTimeout(() => setHudVisible(false), 3200)
    }
    resetTimer()
    window.addEventListener('mousemove', resetTimer)
    window.addEventListener('keydown', resetTimer)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('mousemove', resetTimer)
      window.removeEventListener('keydown', resetTimer)
    }
  }, [])

  const step = twoPage ? 2 : 1
  const currentNote = setList?.entries[setListIndex]?.notes

  return (
    <div className="performance-overlay">
      <div className={`perf-hud-top ${hudVisible ? 'visible' : 'hidden'}`}>
        <div className="perf-title-block">
          <strong>{score.title}</strong>
          <span>
            {setList ? `${setList.name} · Song ${setListIndex + 1}/${setList.entries.length}` : score.composer || score.instrumentLabel}
            {currentNote ? ` · Cue: ${currentNote}` : ''}
          </span>
        </div>

        <div className="perf-controls">
          {pedalConfig.enabled && (
            <span className="perf-pedal-badge">
              <Footprints size={13} /> {pedalConfig.prevPageKeys[0] || 'ArrowLeft'} / {pedalConfig.nextPageKeys[0] || 'ArrowRight'}
            </span>
          )}
          {score.format !== 'pdf' && (
            <button className="btn btn-secondary btn-sm" onClick={onTogglePlay}>
              {isPlaying ? <Pause size={14} /> : <Play size={14} />}
              {isPlaying ? 'Pause' : 'Play'}
            </button>
          )}
          <button className="btn btn-secondary btn-sm" onClick={() => setTwoPage((v) => !v)}>
            {twoPage ? <FileIcon size={14} /> : <Columns2 size={14} />}
            {twoPage ? '1 Page' : '2 Pages'}
          </button>
          {setList && setList.entries.length > 1 && (
            <>
              <button
                className="btn btn-secondary btn-sm"
                disabled={setListIndex <= 0}
                onClick={() => onSelectSetListIndex(setListIndex - 1)}
              >
                <SkipBack size={14} /> Prev Song
              </button>
              <button
                className="btn btn-secondary btn-sm"
                disabled={setListIndex >= setList.entries.length - 1}
                onClick={() => onSelectSetListIndex(setListIndex + 1)}
              >
                Next Song <SkipForward size={14} />
              </button>
            </>
          )}
          <button className="btn btn-primary btn-sm" onClick={onExit}>
            <X size={14} /> Exit (Esc)
          </button>
        </div>
      </div>

      <div className="perf-stage">
        <button
          className="perf-tap-zone left"
          disabled={currentPage <= 0}
          onClick={() => onPageChange(Math.max(0, currentPage - step))}
          title="Previous Page"
        >
          <ChevronLeft size={32} />
        </button>

        <div className={`perf-pages ${twoPage && pagesToShow.length === 2 ? 'spread' : 'single'}`}>
          {pagesToShow.map((p) => (
            <div key={p} className={`perf-page-sheet paper-${paperTheme}`}>
              {score.format === 'pdf' ? (
                pdfPages[p] ? (
                  <img src={pdfPages[p]} alt={`Page ${p + 1}`} />
                ) : (
                  <div className="perf-loading">Loading page {p + 1}...</div>
                )
              ) : svgPages[p] ? (
                <div className="sheet-svg-host" dangerouslySetInnerHTML={{ __html: svgPages[p] }} />
              ) : (
                <div className="perf-loading">Engraving page {p + 1}...</div>
              )}
            </div>
          ))}
        </div>

        <button
          className="perf-tap-zone right"
          disabled={currentPage + (twoPage ? (currentPage % 2 === 0 ? 2 : 1) : 1) >= pageCount}
          onClick={() => onPageChange(Math.min(pageCount - 1, currentPage + step))}
          title="Next Page"
        >
          <ChevronRight size={32} />
        </button>
      </div>

      <div className={`perf-hud-bottom ${hudVisible ? 'visible' : 'hidden'}`}>
        <span>
          Page {currentPage + 1} of {pageCount}
        </span>
      </div>
    </div>
  )
}
