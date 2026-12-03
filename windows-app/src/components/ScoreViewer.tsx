import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Columns2,
  File as FileIcon,
  ScrollText,
  ZoomIn,
  ZoomOut,
  Sliders,
  Maximize2,
  Heart,
  DownloadCloud,
  CheckCircle2,
  Printer,
  Footprints,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import type { Positions } from 'webmscore/schemas'
import type { PageLayoutMode, PaperTheme, PedalConfig, ScoreItem } from '../types'
import { getKeyInfo } from '../engine/musicTheory'

interface ScoreViewerProps {
  score: ScoreItem
  pageCount: number
  currentPage: number
  loading: boolean
  loadingStatus: string
  error: string | null
  svgPages: Record<number, string>
  pdfPages: Record<number, string>
  measurePositions: Positions | null
  segmentPositions: Positions | null
  activeMeasureId: number | null
  activeSegmentId: number | null
  loopStartMeasureId: number | null
  loopEndMeasureId: number | null
  layout: PageLayoutMode
  paperTheme: PaperTheme
  zoom: number
  isPlaying: boolean
  pedalConfig: PedalConfig
  onBack: () => void
  onPageChange: (page: number) => void
  onLayoutChange: (layout: PageLayoutMode) => void
  onPaperThemeChange: (paper: PaperTheme) => void
  onZoomChange: (zoom: number) => void
  onClickMeasure: (measureId: number) => void
  onToggleCustomize: () => void
  onEnterPerformance: () => void
  onToggleFavorite: () => void
  onToggleOffline: () => void
  onPrint: () => void
  onOpenSettings: () => void
  onRequestPageRender: (pages: number[]) => void
  onRetryLoad: () => void
}

export const ScoreViewer: React.FC<ScoreViewerProps> = ({
  score,
  pageCount,
  currentPage,
  loading,
  loadingStatus,
  error,
  svgPages,
  pdfPages,
  measurePositions,
  segmentPositions,
  activeMeasureId,
  activeSegmentId,
  loopStartMeasureId,
  loopEndMeasureId,
  layout,
  paperTheme,
  zoom,
  isPlaying,
  pedalConfig,
  onBack,
  onPageChange,
  onLayoutChange,
  onPaperThemeChange,
  onZoomChange,
  onClickMeasure,
  onToggleCustomize,
  onEnterPerformance,
  onToggleFavorite,
  onToggleOffline,
  onPrint,
  onOpenSettings,
  onRequestPageRender,
  onRetryLoad,
}) => {
  const scrollAreaRef = useRef<HTMLDivElement>(null)
  const [turnPulse, setTurnPulse] = useState<'next' | 'prev' | null>(null)
  const prevPageRef = useRef(currentPage)

  const visiblePages = useMemo(() => {
    if (pageCount <= 0) return []
    if (layout === 'scroll') {
      return Array.from({ length: pageCount }, (_, i) => i)
    }
    if (layout === 'spread') {
      const evenStart = currentPage % 2 === 0 ? currentPage : currentPage - 1
      const list = [evenStart]
      if (evenStart + 1 < pageCount) list.push(evenStart + 1)
      return list
    }
    return [currentPage]
  }, [pageCount, currentPage, layout])

  useEffect(() => {
    if (visiblePages.length > 0) {
      const preload = new Set(visiblePages)
      const last = visiblePages[visiblePages.length - 1]
      if (last + 1 < pageCount) preload.add(last + 1)
      if (visiblePages[0] - 1 >= 0) preload.add(visiblePages[0] - 1)
      onRequestPageRender([...preload])
    }
  }, [visiblePages, pageCount, onRequestPageRender])

  useEffect(() => {
    if (prevPageRef.current !== currentPage) {
      setTurnPulse(currentPage > prevPageRef.current ? 'next' : 'prev')
      prevPageRef.current = currentPage
      const t = setTimeout(() => setTurnPulse(null), 220)
      return () => clearTimeout(t)
    }
  }, [currentPage])

  const step = layout === 'spread' ? 2 : 1
  const canPrev = currentPage > 0
  const canNext = currentPage + (layout === 'spread' ? (currentPage % 2 === 0 ? 2 : 1) : 1) < pageCount

  const effectiveKey = getKeyInfo(score.keysig + score.customSettings.transposeSemitones)
  const isCustomized =
    score.customSettings.transposeSemitones !== 0 ||
    Math.abs(score.customSettings.noteSizeScale - 1) > 0.01 ||
    score.customSettings.excerptId >= 0 ||
    Object.keys(score.customSettings.instrumentOverrides).length > 0

  const renderPage = (pageIndex: number) => {
    const svgContent = svgPages[pageIndex]
    const pdfImg = pdfPages[pageIndex]
    const pageW = measurePositions?.pageSize?.width || 0
    const pageH = measurePositions?.pageSize?.height || 0

    const measuresOnPage = measurePositions?.elements.filter((el) => el.page === pageIndex) || []
    const activeMeasure = measuresOnPage.find((el) => el.id === activeMeasureId) || null
    const activeSegment =
      segmentPositions?.elements.find((el) => el.page === pageIndex && el.id === activeSegmentId) || null

    const loopRange =
      loopStartMeasureId !== null && loopEndMeasureId !== null
        ? measuresOnPage.filter((el) => el.id >= loopStartMeasureId && el.id <= loopEndMeasureId)
        : []

    const pageWidthPx = layout === 'spread' ? Math.round(520 * zoom) : Math.round(780 * zoom)

    return (
      <div
        key={pageIndex}
        className={`sheet-page-card paper-${paperTheme} ${turnPulse ? `turn-${turnPulse}` : ''}`}
        style={{ width: `${pageWidthPx}px` }}
      >
        <div className="sheet-page-inner">
          {score.format === 'pdf' ? (
            pdfImg ? (
              <img src={pdfImg} alt={`${score.title} page ${pageIndex + 1}`} className="sheet-pdf-img" />
            ) : (
              <div className="page-loading-placeholder">
                <Loader2 size={24} className="spin" />
                <span>Rendering PDF page {pageIndex + 1}...</span>
              </div>
            )
          ) : svgContent ? (
            <div
              className="sheet-svg-host"
              dangerouslySetInnerHTML={{ __html: svgContent }}
            />
          ) : (
            <div className="page-loading-placeholder">
              <Loader2 size={24} className="spin" />
              <span>Engraving page {pageIndex + 1}...</span>
            </div>
          )}

          {score.format !== 'pdf' && pageW > 0 && pageH > 0 && (
            <div className="sheet-overlay-layer">
              {loopRange.map((m) => (
                <div
                  key={`loop-${m.id}`}
                  className="overlay-loop-measure"
                  style={{
                    left: `${(m.x / pageW) * 100}%`,
                    top: `${(m.y / pageH) * 100}%`,
                    width: `${(m.sx / pageW) * 100}%`,
                    height: `${(m.sy / pageH) * 100}%`,
                  }}
                />
              ))}

              {activeMeasure && (
                <div
                  className={`overlay-active-measure ${isPlaying ? 'playing' : ''}`}
                  style={{
                    left: `${(activeMeasure.x / pageW) * 100}%`,
                    top: `${(activeMeasure.y / pageH) * 100}%`,
                    width: `${(activeMeasure.sx / pageW) * 100}%`,
                    height: `${(activeMeasure.sy / pageH) * 100}%`,
                  }}
                />
              )}

              {activeSegment && isPlaying && (
                <div
                  className="overlay-playhead-line"
                  style={{
                    left: `${(activeSegment.x / pageW) * 100}%`,
                    top: `${(activeSegment.y / pageH) * 100}%`,
                    height: `${Math.max(activeSegment.sy / pageH, 0.03) * 100}%`,
                  }}
                />
              )}

              {measuresOnPage.map((m) => (
                <button
                  key={`hit-${m.id}`}
                  className="overlay-measure-hitbox"
                  title={`Jump to measure ${m.id + 1}`}
                  onClick={() => onClickMeasure(m.id)}
                  style={{
                    left: `${(m.x / pageW) * 100}%`,
                    top: `${(m.y / pageH) * 100}%`,
                    width: `${(m.sx / pageW) * 100}%`,
                    height: `${(m.sy / pageH) * 100}%`,
                  }}
                />
              ))}
            </div>
          )}
        </div>

        <div className="sheet-page-footer">
          <span>
            Page {pageIndex + 1} of {pageCount}
          </span>
        </div>
      </div>
    )
  }

  return (
    <div className="viewer-shell">
      <div className="viewer-toolbar">
        <div className="viewer-toolbar-left">
          <button className="btn btn-secondary btn-sm" onClick={onBack}>
            <ArrowLeft size={14} /> Library
          </button>

          <div className="viewer-score-meta">
            <strong>{score.title}</strong>
            <span>
              {score.composer || score.instrumentLabel}
              {score.format !== 'pdf' && ` · Key: ${effectiveKey.shortLabel}`}
              {isCustomized && <em className="customized-pill">Customized</em>}
            </span>
          </div>
        </div>

        <div className="viewer-toolbar-center">
          <div className="segmented-control">
            <button
              className={layout === 'single' ? 'active' : ''}
              onClick={() => onLayoutChange('single')}
              title="Single Page View"
            >
              <FileIcon size={14} />
              <span>1 Page</span>
            </button>
            <button
              className={layout === 'spread' ? 'active' : ''}
              onClick={() => onLayoutChange('spread')}
              title="Two-Page Spread"
            >
              <Columns2 size={14} />
              <span>2 Pages</span>
            </button>
            <button
              className={layout === 'scroll' ? 'active' : ''}
              onClick={() => onLayoutChange('scroll')}
              title="Continuous Vertical Scroll"
            >
              <ScrollText size={14} />
              <span>Scroll</span>
            </button>
          </div>

          <div className="paper-theme-dots" title="Paper Reading Mode">
            <button
              className={`paper-dot dot-white ${paperTheme === 'white' ? 'active' : ''}`}
              onClick={() => onPaperThemeChange('white')}
              title="Crisp White Paper"
            />
            <button
              className={`paper-dot dot-ivory ${paperTheme === 'ivory' ? 'active' : ''}`}
              onClick={() => onPaperThemeChange('ivory')}
              title="Warm Ivory Paper"
            />
            <button
              className={`paper-dot dot-night ${paperTheme === 'night' ? 'active' : ''}`}
              onClick={() => onPaperThemeChange('night')}
              title="Night Stage Paper"
            />
          </div>

          <div className="zoom-controls">
            <button
              className="icon-btn-sm"
              onClick={() => onZoomChange(Math.max(0.6, +(zoom - 0.1).toFixed(2)))}
              title="Zoom Out"
            >
              <ZoomOut size={15} />
            </button>
            <span className="zoom-label">{Math.round(zoom * 100)}%</span>
            <button
              className="icon-btn-sm"
              onClick={() => onZoomChange(Math.min(1.8, +(zoom + 0.1).toFixed(2)))}
              title="Zoom In"
            >
              <ZoomIn size={15} />
            </button>
          </div>
        </div>

        <div className="viewer-toolbar-right">
          {pedalConfig.enabled && (
            <button className="pedal-pill" onClick={onOpenSettings} title="Bluetooth Pedal Key Bindings">
              <Footprints size={13} />
              <span>Pedal Ready</span>
            </button>
          )}
          <button
            className={`icon-btn ${score.isFavorite ? 'is-active-heart' : ''}`}
            onClick={onToggleFavorite}
            title="Bookmark Favorite"
          >
            <Heart size={16} fill={score.isFavorite ? 'currentColor' : 'none'} />
          </button>
          <button
            className={`icon-btn ${score.isDownloadedOffline ? 'is-active-green' : ''}`}
            onClick={onToggleOffline}
            title="Available Offline"
          >
            {score.isDownloadedOffline ? <CheckCircle2 size={16} /> : <DownloadCloud size={16} />}
          </button>
          <button className="icon-btn" onClick={onPrint} title="Print Sheet Music">
            <Printer size={16} />
          </button>
          <button className="btn btn-secondary btn-sm" onClick={onToggleCustomize}>
            <Sliders size={14} />
            Customize &amp; Export
          </button>
          <button className="btn btn-primary btn-sm" onClick={onEnterPerformance}>
            <Maximize2 size={14} />
            Performance Mode
          </button>
        </div>
      </div>

      <div className="viewer-canvas-wrap" ref={scrollAreaRef}>
        {loading ? (
          <div className="viewer-center-state">
            <Loader2 size={34} className="spin" />
            <h3>Engraving Sheet Music</h3>
            <p className="muted">{loadingStatus || 'Loading notation engine...'}</p>
          </div>
        ) : error ? (
          <div className="viewer-center-state">
            <h3>Unable to Render Score</h3>
            <p className="muted">{error}</p>
            <button className="btn btn-primary" onClick={onRetryLoad}>
              <RefreshCw size={15} /> Retry
            </button>
          </div>
        ) : (
          <>
            {layout !== 'scroll' && pageCount > 1 && (
              <button
                className="page-turn-gutter left"
                disabled={!canPrev}
                onClick={() => onPageChange(Math.max(0, currentPage - step))}
                title={`Previous Page (${pedalConfig.prevPageKeys[0] || 'ArrowLeft'})`}
              >
                <ChevronLeft size={26} />
              </button>
            )}

            <div className={`pages-stage layout-${layout}`}>
              {visiblePages.map((p) => renderPage(p))}
            </div>

            {layout !== 'scroll' && pageCount > 1 && (
              <button
                className="page-turn-gutter right"
                disabled={!canNext}
                onClick={() => onPageChange(Math.min(pageCount - 1, currentPage + step))}
                title={`Next Page (${pedalConfig.nextPageKeys[0] || 'ArrowRight'})`}
              >
                <ChevronRight size={26} />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
