import React, { useState } from 'react'
import {
  Play,
  Pause,
  Square,
  RotateCcw,
  Volume2,
  VolumeX,
  SlidersHorizontal,
  Repeat,
  Timer,
  Loader2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'

export interface AudioTrackState {
  index: number
  name: string
  muted: boolean
  solo: boolean
  volume: number
}

interface PlaybackBarProps {
  isPdf: boolean
  isPlaying: boolean
  synthesizing: boolean
  synthProgress: number
  currentTime: number
  duration: number
  tempoRate: number
  baseBpm: number
  metronomeEnabled: boolean
  metronomeVolume: number
  masterVolume: number
  loopEnabled: boolean
  loopStartMeasureId: number | null
  loopEndMeasureId: number | null
  activeMeasureId: number | null
  measureCount: number
  tracks: AudioTrackState[]
  currentPage: number
  pageCount: number
  onTogglePlay: () => void
  onStop: () => void
  onSeek: (timeSec: number) => void
  onTempoChange: (rate: number) => void
  onToggleMetronome: () => void
  onMetronomeVolumeChange: (v: number) => void
  onMasterVolumeChange: (v: number) => void
  onToggleLoop: () => void
  onSetLoopStart: () => void
  onSetLoopEnd: () => void
  onClearLoop: () => void
  onJumpMeasure: (measureId: number) => void
  onTrackChange: (index: number, patch: Partial<AudioTrackState>) => void
  onPageChange: (page: number) => void
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const whole = Math.floor(sec)
  const m = Math.floor(whole / 60)
  const s = whole % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export const PlaybackBar: React.FC<PlaybackBarProps> = ({
  isPdf,
  isPlaying,
  synthesizing,
  synthProgress,
  currentTime,
  duration,
  tempoRate,
  baseBpm,
  metronomeEnabled,
  metronomeVolume,
  masterVolume,
  loopEnabled,
  loopStartMeasureId,
  loopEndMeasureId,
  activeMeasureId,
  measureCount,
  tracks,
  currentPage,
  pageCount,
  onTogglePlay,
  onStop,
  onSeek,
  onTempoChange,
  onToggleMetronome,
  onMetronomeVolumeChange,
  onMasterVolumeChange,
  onToggleLoop,
  onSetLoopStart,
  onSetLoopEnd,
  onClearLoop,
  onJumpMeasure,
  onTrackChange,
  onPageChange,
}) => {
  const [showMixer, setShowMixer] = useState(false)
  const effectiveBpm = Math.round((baseBpm || 120) * tempoRate)

  return (
    <div className="playback-bar-wrap">
      {showMixer && !isPdf && (
        <div className="mixer-popover">
          <div className="mixer-popover-head">
            <strong>Multi-Track Mixer &amp; Loop Controls</strong>
            <button className="btn btn-secondary btn-xs" onClick={() => setShowMixer(false)}>
              Close
            </button>
          </div>

          <div className="mixer-section">
            <div className="mixer-loop-row">
              <span>A–B Measure Loop:</span>
              <button className="btn btn-secondary btn-xs" onClick={onSetLoopStart}>
                Set A ({loopStartMeasureId !== null ? `m.${loopStartMeasureId + 1}` : '—'})
              </button>
              <button className="btn btn-secondary btn-xs" onClick={onSetLoopEnd}>
                Set B ({loopEndMeasureId !== null ? `m.${loopEndMeasureId + 1}` : '—'})
              </button>
              <button
                className={`btn btn-xs ${loopEnabled ? 'btn-primary' : 'btn-secondary'}`}
                onClick={onToggleLoop}
                disabled={loopStartMeasureId === null || loopEndMeasureId === null}
              >
                <Repeat size={12} /> {loopEnabled ? 'Loop On' : 'Loop Off'}
              </button>
              {(loopStartMeasureId !== null || loopEndMeasureId !== null) && (
                <button className="btn btn-secondary btn-xs" onClick={onClearLoop}>
                  Clear
                </button>
              )}
            </div>

            <div className="mixer-loop-row">
              <span>Measure Jump:</span>
              <input
                type="number"
                min={1}
                max={Math.max(1, measureCount)}
                value={(activeMeasureId ?? 0) + 1}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(measureCount || 1, Number(e.target.value) || 1))
                  onJumpMeasure(val - 1)
                }}
                className="measure-jump-input"
              />
              <span className="muted">/ {measureCount || '—'} measures</span>
              <span className="spacer" />
              <span>Click Vol:</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={metronomeVolume}
                onChange={(e) => onMetronomeVolumeChange(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="mixer-tracks">
            {tracks.length === 0 ? (
              <div className="muted">Audio stems load when playback starts.</div>
            ) : (
              tracks.map((tr) => (
                <div key={tr.index} className="mixer-track-row">
                  <span className="mixer-track-name" title={tr.name}>
                    {tr.name}
                  </span>
                  <button
                    className={`btn btn-xs ${tr.muted ? 'btn-danger-soft' : 'btn-secondary'}`}
                    onClick={() => onTrackChange(tr.index, { muted: !tr.muted })}
                  >
                    {tr.muted ? 'Muted' : 'M'}
                  </button>
                  <button
                    className={`btn btn-xs ${tr.solo ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => onTrackChange(tr.index, { solo: !tr.solo })}
                  >
                    S
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={tr.volume}
                    onChange={(e) => onTrackChange(tr.index, { volume: Number(e.target.value) })}
                  />
                  <span className="mixer-vol-pct">{Math.round(tr.volume * 100)}%</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <div className="playback-bar">
        {isPdf ? (
          <div className="playback-pdf-notice">
            <span>PDF Score Mode — Use arrows or Bluetooth pedal to turn pages. Audio playback is available on interactive MuseScore/MusicXML/MIDI arrangements.</span>
          </div>
        ) : (
          <>
            <div className="playback-transport">
              <button className="icon-btn-sm" onClick={onStop} title="Rewind to Start">
                <RotateCcw size={15} />
              </button>
              <button
                className="play-main-btn"
                onClick={onTogglePlay}
                disabled={synthesizing}
                title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              >
                {synthesizing ? (
                  <Loader2 size={18} className="spin" />
                ) : isPlaying ? (
                  <Pause size={18} fill="currentColor" />
                ) : (
                  <Play size={18} fill="currentColor" />
                )}
              </button>
              <button className="icon-btn-sm" onClick={onStop} title="Stop">
                <Square size={14} />
              </button>
            </div>

            <div className="playback-timeline">
              <span className="time-code">{formatTime(currentTime)}</span>
              <input
                type="range"
                min={0}
                max={Math.max(0.1, duration)}
                step={0.05}
                value={Math.min(currentTime, duration || 0)}
                onChange={(e) => onSeek(Number(e.target.value))}
                className="seek-slider"
              />
              <span className="time-code">{formatTime(duration)}</span>
              {synthesizing && (
                <span className="synth-badge">Synth {Math.round(synthProgress * 100)}%</span>
              )}
              {activeMeasureId !== null && (
                <span className="measure-pill">m.{activeMeasureId + 1}</span>
              )}
            </div>

            <div className="playback-tools">
              <div className="tempo-control" title="Pitch-Preserving Tempo Control (0.4x – 2.0x)">
                <span className="tempo-label">
                  {Math.round(tempoRate * 100)}% · {effectiveBpm} BPM
                </span>
                <input
                  type="range"
                  min={0.4}
                  max={2.0}
                  step={0.05}
                  value={tempoRate}
                  onChange={(e) => onTempoChange(Number(e.target.value))}
                />
                {Math.abs(tempoRate - 1) > 0.01 && (
                  <button className="btn-link-xs" onClick={() => onTempoChange(1)}>
                    100%
                  </button>
                )}
              </div>

              <button
                className={`btn btn-xs ${metronomeEnabled ? 'btn-primary' : 'btn-secondary'}`}
                onClick={onToggleMetronome}
                title="Toggle Metronome Click Track"
              >
                <Timer size={13} />
                Click
              </button>

              <button
                className={`btn btn-xs ${loopEnabled ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setShowMixer((v) => !v)}
                title="Multi-Track Mixer & A-B Loop"
              >
                <SlidersHorizontal size={13} />
                Mixer ({tracks.length})
              </button>

              <div className="master-vol">
                <button
                  className="icon-btn-sm"
                  onClick={() => onMasterVolumeChange(masterVolume > 0 ? 0 : 0.9)}
                  title="Mute / Unmute"
                >
                  {masterVolume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={masterVolume}
                  onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
                />
              </div>
            </div>
          </>
        )}

        <div className="playback-page-nav">
          <button
            className="icon-btn-sm"
            disabled={currentPage <= 0}
            onClick={() => onPageChange(Math.max(0, currentPage - 1))}
          >
            <ChevronLeft size={15} />
          </button>
          <span>
            {pageCount > 0 ? `${currentPage + 1} / ${pageCount}` : '—'}
          </span>
          <button
            className="icon-btn-sm"
            disabled={currentPage >= pageCount - 1}
            onClick={() => onPageChange(Math.min(pageCount - 1, currentPage + 1))}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
    </div>
  )
}
