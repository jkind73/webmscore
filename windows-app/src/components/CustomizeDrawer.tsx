import React from 'react'
import {
  X,
  RotateCcw,
  Download,
  Music2,
  FileText,
  FileAudio,
  Sparkles,
  Loader2,
} from 'lucide-react'
import type { ScoreMetadata } from 'webmscore/schemas'
import type { ScoreCustomSettings, ScoreItem } from '../types'
import { GM_INSTRUMENTS, getTranspositionTargets } from '../engine/musicTheory'

export type ExportKind = 'pdf' | 'musicxml' | 'mxl' | 'mscz' | 'midi' | 'wav' | 'ogg' | 'png'

interface CustomizeDrawerProps {
  open: boolean
  score: ScoreItem
  metadata: ScoreMetadata | null
  busy: boolean
  exportingFormat: ExportKind | null
  onClose: () => void
  onApplySettings: (next: ScoreCustomSettings) => void
  onRevertOriginal: () => void
  onExport: (format: ExportKind) => void
}

export const CustomizeDrawer: React.FC<CustomizeDrawerProps> = ({
  open,
  score,
  metadata,
  busy,
  exportingFormat,
  onClose,
  onApplySettings,
  onRevertOriginal,
  onExport,
}) => {
  if (!open) return null

  const settings = score.customSettings
  const isPdf = score.format === 'pdf'
  const targets = getTranspositionTargets(score.keysig, settings.preferFlats)
  const excerpts = metadata?.excerpts || []
  const parts = metadata?.parts || []

  const handleTranspose = (semitones: number) => {
    onApplySettings({
      ...settings,
      transposeSemitones: Math.max(-11, Math.min(11, semitones)),
    })
  }

  const handleScale = (noteSizeScale: number) => {
    onApplySettings({
      ...settings,
      noteSizeScale: Math.max(0.7, Math.min(1.5, +noteSizeScale.toFixed(2))),
    })
  }

  const handleExcerpt = (excerptId: number) => {
    onApplySettings({
      ...settings,
      excerptId,
    })
  }

  const handlePartInstrument = (partIndex: number, program: number) => {
    onApplySettings({
      ...settings,
      instrumentOverrides: {
        ...settings.instrumentOverrides,
        [partIndex]: program,
      },
    })
  }

  return (
    <aside className="customize-drawer">
      <div className="drawer-header">
        <div>
          <h3>Customize &amp; Export</h3>
          <p className="muted">Instant engraving, transposition &amp; audio exports</p>
        </div>
        <button className="icon-btn" onClick={onClose}>
          <X size={18} />
        </button>
      </div>

      <div className="drawer-body">
        {isPdf ? (
          <div className="drawer-card">
            <h4>PDF Sheet Music</h4>
            <p className="muted">
              Instant key transposition and note-size reflow are powered by MuseScore engraving on
              interactive scores (<code>.mscz</code>, <code>.mscx</code>, <code>.musicxml</code>,{' '}
              <code>.mid</code>, Guitar Pro).
            </p>
            <button
              className="btn btn-secondary btn-sm"
              disabled={exportingFormat !== null}
              onClick={() => onExport('pdf')}
            >
              <Download size={14} /> Save Copy of PDF
            </button>
          </div>
        ) : (
          <>
            <div className="drawer-card">
              <div className="drawer-card-head">
                <h4>
                  <Sparkles size={15} /> Instant Key Transposition
                </h4>
                {settings.transposeSemitones !== 0 && (
                  <button className="btn-link-xs" onClick={() => handleTranspose(0)}>
                    Reset
                  </button>
                )}
              </div>

              <div className="transpose-stepper">
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={busy || settings.transposeSemitones <= -11}
                  onClick={() => handleTranspose(settings.transposeSemitones - 1)}
                >
                  −1 Semitone
                </button>
                <div className="transpose-readout">
                  <strong>
                    {settings.transposeSemitones === 0
                      ? 'Original Key'
                      : `${settings.transposeSemitones > 0 ? '+' : ''}${settings.transposeSemitones} st`}
                  </strong>
                  <span>
                    {targets.find((t) => t.semitones === settings.transposeSemitones)?.label || ''}
                  </span>
                </div>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={busy || settings.transposeSemitones >= 11}
                  onClick={() => handleTranspose(settings.transposeSemitones + 1)}
                >
                  +1 Semitone
                </button>
              </div>

              <label className="field-label">Jump Directly to Target Key</label>
              <select
                value={settings.transposeSemitones}
                disabled={busy}
                onChange={(e) => handleTranspose(Number(e.target.value))}
              >
                {targets.map((t) => (
                  <option key={t.semitones} value={t.semitones}>
                    {t.label} ({t.semitones === 0 ? 'Original' : `${t.semitones > 0 ? '+' : ''}${t.semitones} st`})
                  </option>
                ))}
              </select>

              <label className="toggle-inline mt-8">
                <input
                  type="checkbox"
                  checked={settings.preferFlats}
                  disabled={busy}
                  onChange={(e) => onApplySettings({ ...settings, preferFlats: e.target.checked })}
                />
                <span>Prefer flats on enharmonic keys (F♯ / G♭)</span>
              </label>
            </div>

            <div className="drawer-card">
              <div className="drawer-card-head">
                <h4>Adjustable Note &amp; Staff Size</h4>
                <span>{Math.round(settings.noteSizeScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.4}
                step={0.05}
                value={settings.noteSizeScale}
                disabled={busy}
                onChange={(e) => handleScale(Number(e.target.value))}
                className="full-range"
              />
              <div className="preset-pills">
                {[0.8, 0.9, 1.0, 1.15, 1.3].map((preset) => (
                  <button
                    key={preset}
                    disabled={busy}
                    className={`preset-pill ${Math.abs(settings.noteSizeScale - preset) < 0.02 ? 'active' : ''}`}
                    onClick={() => handleScale(preset)}
                  >
                    {Math.round(preset * 100)}%
                  </button>
                ))}
              </div>
            </div>

            {excerpts.length > 0 && (
              <div className="drawer-card">
                <div className="drawer-card-head">
                  <h4>Linked Parts / Excerpts</h4>
                </div>
                <select
                  value={settings.excerptId}
                  disabled={busy}
                  onChange={(e) => handleExcerpt(Number(e.target.value))}
                >
                  <option value={-1}>Full Score (All Parts)</option>
                  {excerpts.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      Part: {ex.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {parts.length > 0 && (
              <div className="drawer-card">
                <div className="drawer-card-head">
                  <h4>Playback Instrument Switching</h4>
                </div>
                <div className="parts-instrument-list">
                  {parts.map((part, idx) => {
                    const currentProg =
                      settings.instrumentOverrides[idx] !== undefined
                        ? settings.instrumentOverrides[idx]
                        : part.program
                    return (
                      <div key={`${part.name}-${idx}`} className="part-inst-row">
                        <span>{part.name || part.instrumentName || `Part ${idx + 1}`}</span>
                        <select
                          value={currentProg}
                          disabled={busy}
                          onChange={(e) => handlePartInstrument(idx, Number(e.target.value))}
                        >
                          {GM_INSTRUMENTS.map((gm) => (
                            <option key={gm.program} value={gm.program}>
                              {gm.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            <button
              className="btn btn-secondary full-width"
              disabled={busy}
              onClick={onRevertOriginal}
            >
              <RotateCcw size={14} /> Revert to Original Arrangement
            </button>

            <div className="drawer-card">
              <div className="drawer-card-head">
                <h4>Export Customized Score &amp; Audio</h4>
              </div>
              <div className="export-grid">
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={exportingFormat !== null}
                  onClick={() => onExport('pdf')}
                >
                  {exportingFormat === 'pdf' ? <Loader2 size={14} className="spin" /> : <FileText size={14} />}
                  PDF Sheet
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={exportingFormat !== null}
                  onClick={() => onExport('wav')}
                >
                  {exportingFormat === 'wav' ? <Loader2 size={14} className="spin" /> : <FileAudio size={14} />}
                  WAV Audio
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={exportingFormat !== null}
                  onClick={() => onExport('ogg')}
                >
                  {exportingFormat === 'ogg' ? <Loader2 size={14} className="spin" /> : <FileAudio size={14} />}
                  OGG Audio
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={exportingFormat !== null}
                  onClick={() => onExport('midi')}
                >
                  {exportingFormat === 'midi' ? <Loader2 size={14} className="spin" /> : <Music2 size={14} />}
                  MIDI File
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={exportingFormat !== null}
                  onClick={() => onExport('musicxml')}
                >
                  <Download size={14} /> MusicXML
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={exportingFormat !== null}
                  onClick={() => onExport('mscz')}
                >
                  <Download size={14} /> MSCZ
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={exportingFormat !== null}
                  onClick={() => onExport('png')}
                >
                  <Download size={14} /> PNG Page
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  )
}
