import React, { useEffect, useState } from 'react'
import { X, Footprints, Volume2, Download, Upload, FolderOpen } from 'lucide-react'
import type { PedalConfig, PedalProfile } from '../types'
import { PEDAL_PRESETS } from '../store/libraryStore'

export interface SoundFontChoice {
  mode: 'fluid' | 'msbasic' | 'custom'
  label: string
  customBytes?: Uint8Array
}

interface SettingsModalProps {
  open: boolean
  pedalConfig: PedalConfig
  soundFont: SoundFontChoice
  onClose: () => void
  onSavePedalConfig: (cfg: PedalConfig) => void
  onChangeSoundFont: (sf: SoundFontChoice) => void
  onExportBackup: () => void
  onImportBackup: (file: File) => void
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  pedalConfig,
  soundFont,
  onClose,
  onSavePedalConfig,
  onChangeSoundFont,
  onExportBackup,
  onImportBackup,
}) => {
  const [capturing, setCapturing] = useState<'prev' | 'next' | 'play' | null>(null)

  useEffect(() => {
    if (!capturing) return
    const handleKey = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const nextCfg: PedalConfig = {
        ...pedalConfig,
        profile: 'custom',
        prevPageKeys: capturing === 'prev' ? [e.code] : pedalConfig.prevPageKeys,
        nextPageKeys: capturing === 'next' ? [e.code] : pedalConfig.nextPageKeys,
        playPauseKeys: capturing === 'play' ? [e.code] : pedalConfig.playPauseKeys,
      }
      onSavePedalConfig(nextCfg)
      setCapturing(null)
    }
    window.addEventListener('keydown', handleKey, true)
    return () => window.removeEventListener('keydown', handleKey, true)
  }, [capturing, pedalConfig, onSavePedalConfig])

  if (!open) return null

  const applyProfile = (profile: PedalProfile) => {
    if (profile === 'custom') {
      onSavePedalConfig({ ...pedalConfig, profile: 'custom' })
      return
    }
    const p = PEDAL_PRESETS[profile]
    onSavePedalConfig({
      ...pedalConfig,
      profile,
      prevPageKeys: [...p.prev],
      nextPageKeys: [...p.next],
      playPauseKeys: [...p.play],
    })
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>App Settings &amp; Hardware</h2>
            <p className="muted">Configure Bluetooth page-turn pedals, SoundFonts, and library sync</p>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body settings-stack">
          <section className="settings-block">
            <div className="settings-block-head">
              <h4>
                <Footprints size={16} /> Bluetooth Page-Turn Pedal (AirTurn / PageFlip / STOMP)
              </h4>
              <label className="toggle-inline">
                <input
                  type="checkbox"
                  checked={pedalConfig.enabled}
                  onChange={(e) => onSavePedalConfig({ ...pedalConfig, enabled: e.target.checked })}
                />
                <span>Enabled</span>
              </label>
            </div>

            <label className="field-label">Pedal Hardware Profile</label>
            <select
              value={pedalConfig.profile}
              onChange={(e) => applyProfile(e.target.value as PedalProfile)}
            >
              {Object.entries(PEDAL_PRESETS).map(([k, val]) => (
                <option key={k} value={k}>
                  {val.label}
                </option>
              ))}
            </select>

            <div className="pedal-bind-grid">
              <div className="pedal-bind-box">
                <span>Previous Page</span>
                <strong>{pedalConfig.prevPageKeys.join(', ')}</strong>
                <button
                  className={`btn btn-xs ${capturing === 'prev' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setCapturing('prev')}
                >
                  {capturing === 'prev' ? 'Press Pedal / Key...' : 'Bind Key'}
                </button>
              </div>
              <div className="pedal-bind-box">
                <span>Next Page</span>
                <strong>{pedalConfig.nextPageKeys.join(', ')}</strong>
                <button
                  className={`btn btn-xs ${capturing === 'next' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setCapturing('next')}
                >
                  {capturing === 'next' ? 'Press Pedal / Key...' : 'Bind Key'}
                </button>
              </div>
              <div className="pedal-bind-box">
                <span>Play / Pause</span>
                <strong>{pedalConfig.playPauseKeys.join(', ')}</strong>
                <button
                  className={`btn btn-xs ${capturing === 'play' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setCapturing('play')}
                >
                  {capturing === 'play' ? 'Press Pedal / Key...' : 'Bind Key'}
                </button>
              </div>
            </div>
          </section>

          <section className="settings-block">
            <h4>
              <Volume2 size={16} /> SoundFont Synthesis Engine
            </h4>
            <p className="muted">
              Used by <code>webmscore</code> for multi-track audio playback and WAV/OGG exports.
            </p>
            <select
              value={soundFont.mode}
              onChange={(e) => {
                const mode = e.target.value as SoundFontChoice['mode']
                if (mode === 'fluid') {
                  onChangeSoundFont({ mode: 'fluid', label: 'FluidR3Mono_GM.sf3 (Bundled 24 MB)' })
                } else if (mode === 'msbasic') {
                  onChangeSoundFont({ mode: 'msbasic', label: 'MS Basic.sf3 (MuseScore Studio 51 MB)' })
                }
              }}
            >
              <option value="fluid">FluidR3Mono_GM.sf3 (Bundled · Fast &amp; Crisp)</option>
              <option value="msbasic">MS Basic.sf3 (Repo SoundFont · Rich Orchestral)</option>
              {soundFont.mode === 'custom' && (
                <option value="custom">{soundFont.label}</option>
              )}
            </select>

            <div className="row-gap mt-8">
              <label className="btn btn-secondary btn-xs">
                <FolderOpen size={13} /> Load Custom .sf3 / .sf2 SoundFont
                <input
                  type="file"
                  accept=".sf2,.sf3"
                  hidden
                  onChange={async (e) => {
                    const f = e.target.files?.[0]
                    if (!f) return
                    const buf = new Uint8Array(await f.arrayBuffer())
                    onChangeSoundFont({
                      mode: 'custom',
                      label: `${f.name} (${(buf.byteLength / 1024 / 1024).toFixed(1)} MB)`,
                      customBytes: buf,
                    })
                  }}
                />
              </label>
            </div>
          </section>

          <section className="settings-block">
            <h4>Library Backup &amp; Cross-Device Sync</h4>
            <p className="muted">
              Export your favorites, set lists, and custom transpositions as a JSON bundle to sync with another Windows/Mac device.
            </p>
            <div className="row-gap">
              <button className="btn btn-secondary btn-sm" onClick={onExportBackup}>
                <Download size={14} /> Export Sync Bundle
              </button>
              <label className="btn btn-secondary btn-sm">
                <Upload size={14} /> Restore Sync Bundle
                <input
                  type="file"
                  accept=".json"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) onImportBackup(f)
                  }}
                />
              </label>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
