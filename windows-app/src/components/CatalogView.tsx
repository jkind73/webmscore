import React, { useMemo, useState } from 'react'
import {
  Play,
  Heart,
  Bookmark,
  DownloadCloud,
  CheckCircle2,
  ListPlus,
  Crown,
  Sliders,
  Music,
  FileText,
  Sparkles,
} from 'lucide-react'
import type { ScoreItem, SetList } from '../types'
import { getKeyInfo } from '../engine/musicTheory'

interface CatalogViewProps {
  scores: ScoreItem[]
  setLists: SetList[]
  searchQuery: string
  onOpenScore: (score: ScoreItem) => void
  onToggleFavorite: (id: string) => void
  onToggleWishlist: (id: string) => void
  onToggleOffline: (id: string) => void
  onAddToSetList: (scoreId: string, setListId: string) => void
}

function formatDuration(sec: number): string {
  if (!sec || sec <= 0) return '—'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

export const CatalogView: React.FC<CatalogViewProps> = ({
  scores,
  setLists,
  searchQuery,
  onOpenScore,
  onToggleFavorite,
  onToggleWishlist,
  onToggleOffline,
  onAddToSetList,
}) => {
  const [genreFilter, setGenreFilter] = useState<string>('All')
  const [difficultyFilter, setDifficultyFilter] = useState<string>('All')
  const [instrumentFilter, setInstrumentFilter] = useState<string>('All')
  const [setListMenuScoreId, setSetListMenuScoreId] = useState<string | null>(null)

  const genres = useMemo(
    () => ['All', ...Array.from(new Set(scores.map((s) => s.genre)))],
    [scores],
  )
  const instruments = useMemo(
    () => ['All', ...Array.from(new Set(scores.map((s) => s.instrumentLabel)))],
    [scores],
  )

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return scores.filter((s) => {
      if (genreFilter !== 'All' && s.genre !== genreFilter) return false
      if (difficultyFilter !== 'All' && s.difficulty !== difficultyFilter) return false
      if (instrumentFilter !== 'All' && s.instrumentLabel !== instrumentFilter) return false
      if (!q) return true
      return (
        s.title.toLowerCase().includes(q)
        || s.composer.toLowerCase().includes(q)
        || s.instrumentLabel.toLowerCase().includes(q)
        || s.genre.toLowerCase().includes(q)
        || s.parts.some((p) => p.name.toLowerCase().includes(q))
      )
    })
  }, [scores, searchQuery, genreFilter, difficultyFilter, instrumentFilter])

  return (
    <div className="page-scroll">
      <section className="hero-banner">
        <div className="hero-copy">
          <div className="hero-eyebrow">
            <Crown size={14} />
            SHEET MUSIC DIRECT · PASS WINDOWS EDITION
          </div>
          <h1>Interactive Digital Sheet Music, Tailored to You</h1>
          <p>
            Instantly transpose to any key, reflow music note size for easier reading or fewer page
            turns, practice with multi-track playback &amp; metronome, organize custom set lists, and
            perform offline with Bluetooth pedal support.
          </p>
          <div className="hero-highlights">
            <span><Sliders size={14} /> Real-Time Transposition &amp; Note Reflow</span>
            <span><Sparkles size={14} /> SoundFont Audio &amp; Multi-Track Mixer</span>
            <span><DownloadCloud size={14} /> Offline Mode &amp; PDF Uploads</span>
          </div>
        </div>
      </section>

      <div className="filter-bar">
        <div className="filter-group">
          <label>Genre</label>
          <select value={genreFilter} onChange={(e) => setGenreFilter(e.target.value)}>
            {genres.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>

        <div className="filter-group">
          <label>Instrument</label>
          <select value={instrumentFilter} onChange={(e) => setInstrumentFilter(e.target.value)}>
            {instruments.map((inst) => <option key={inst} value={inst}>{inst}</option>)}
          </select>
        </div>

        <div className="filter-group">
          <label>Difficulty</label>
          <select value={difficultyFilter} onChange={(e) => setDifficultyFilter(e.target.value)}>
            {['All', 'Beginner', 'Easy', 'Intermediate', 'Advanced'].map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>

        <div className="filter-count">
          Showing <strong>{filtered.length}</strong> of {scores.length} scores
        </div>
      </div>

      <div className="score-grid">
        {filtered.map((item) => {
          const keyInfo = getKeyInfo(item.keysig + item.customSettings.transposeSemitones)
          const isPdf = item.format === 'pdf'
          return (
            <div key={item.id} className="score-card">
              <div className="score-card-top" onClick={() => onOpenScore(item)}>
                <div className="score-card-badges">
                  {item.isPassTitle && (
                    <span className="badge badge-pass">PASS</span>
                  )}
                  <span className="badge badge-format">
                    {isPdf ? <><FileText size={11} /> PDF</> : <><Music size={11} /> Interactive</>}
                  </span>
                  <span className="badge badge-diff">{item.difficulty}</span>
                </div>
                <h3 className="score-card-title">{item.title}</h3>
                {item.subtitle && <div className="score-card-subtitle">{item.subtitle}</div>}
                <div className="score-card-composer">
                  {item.composer || 'Traditional'} · {item.instrumentLabel}
                </div>
              </div>

              <div className="score-card-specs">
                {!isPdf ? (
                  <>
                    <span>Key: <strong>{keyInfo.shortLabel}</strong></span>
                    <span>Time: <strong>{item.timesig}</strong></span>
                    <span>{item.pages} pg</span>
                    <span>{formatDuration(item.duration)}</span>
                  </>
                ) : (
                  <>
                    <span>User PDF</span>
                    <span>{item.pages || '?'} pages</span>
                  </>
                )}
              </div>

              <div className="score-card-tags">
                <span className="tag">{item.genre}</span>
                {item.hasLyrics && <span className="tag">Lyrics</span>}
                {item.hasHarmonies && <span className="tag">Chords</span>}
                {item.parts.length > 1 && <span className="tag">{item.parts.length} Parts</span>}
              </div>

              <div className="score-card-actions">
                <button className="btn btn-primary btn-sm flex-1" onClick={() => onOpenScore(item)}>
                  <Play size={13} />
                  Open &amp; Play
                </button>

                <button
                  className={`icon-btn-sm ${item.isFavorite ? 'is-active-heart' : ''}`}
                  onClick={() => onToggleFavorite(item.id)}
                  title={item.isFavorite ? 'Remove from Favorites' : 'Bookmark Favorite'}
                >
                  <Heart size={15} fill={item.isFavorite ? 'currentColor' : 'none'} />
                </button>

                <button
                  className={`icon-btn-sm ${item.isWishlisted ? 'is-active-gold' : ''}`}
                  onClick={() => onToggleWishlist(item.id)}
                  title={item.isWishlisted ? 'Remove from Wishlist' : 'Add to Wishlist'}
                >
                  <Bookmark size={15} fill={item.isWishlisted ? 'currentColor' : 'none'} />
                </button>

                <button
                  className={`icon-btn-sm ${item.isDownloadedOffline ? 'is-active-green' : ''}`}
                  onClick={() => onToggleOffline(item.id)}
                  title={item.isDownloadedOffline ? 'Available Offline' : 'Download for Offline Use'}
                >
                  {item.isDownloadedOffline ? <CheckCircle2 size={15} /> : <DownloadCloud size={15} />}
                </button>

                <div className="relative">
                  <button
                    className="icon-btn-sm"
                    onClick={() => setSetListMenuScoreId(setListMenuScoreId === item.id ? null : item.id)}
                    title="Add to Set List"
                  >
                    <ListPlus size={15} />
                  </button>
                  {setListMenuScoreId === item.id && (
                    <div className="popover-menu" onMouseLeave={() => setSetListMenuScoreId(null)}>
                      <div className="popover-header">Add to Set List</div>
                      {setLists.length === 0 ? (
                        <div className="popover-empty">No set lists yet</div>
                      ) : (
                        setLists.map((sl) => (
                          <button
                            key={sl.id}
                            className="popover-item"
                            onClick={() => {
                              onAddToSetList(item.id, sl.id)
                              setSetListMenuScoreId(null)
                            }}
                          >
                            {sl.name}
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
