import React, { useMemo, useState } from 'react'
import {
  Play,
  Heart,
  Bookmark,
  DownloadCloud,
  CheckCircle2,
  Trash2,
  Upload,
  Cloud,
  ArrowUpDown,
  FileText,
  Music,
  ListPlus,
} from 'lucide-react'
import type { LibrarySection, ScoreItem, SetList } from '../types'
import { getKeyInfo } from '../engine/musicTheory'

interface LibraryViewProps {
  mode: Extract<LibrarySection, 'library' | 'favorites' | 'wishlist' | 'pdfs' | 'offline'>
  scores: ScoreItem[]
  setLists: SetList[]
  searchQuery: string
  onOpenScore: (score: ScoreItem) => void
  onToggleFavorite: (id: string) => void
  onToggleWishlist: (id: string) => void
  onToggleOffline: (id: string) => void
  onDeleteScore: (id: string) => void
  onAddToSetList: (scoreId: string, setListId: string) => void
  onOpenImport: () => void
  onDropFiles: (files: FileList) => void
}

const TITLES: Record<LibraryViewProps['mode'], { title: string; subtitle: string }> = {
  library: {
    title: 'My Music Library',
    subtitle: 'All your interactive arrangements and uploaded sheet music PDFs, synced locally for instant access.',
  },
  favorites: {
    title: 'Bookmarked Favorites',
    subtitle: 'Your starred scores for quick rehearsal and performance access.',
  },
  wishlist: {
    title: 'Wishlist & Saved Scores',
    subtitle: 'Arrangements you saved for future practice or purchase.',
  },
  pdfs: {
    title: 'Uploaded Sheet Music PDFs',
    subtitle: 'Bring the music you already own — read, organize in set lists, and turn pages with your pedal.',
  },
  offline: {
    title: 'Offline Downloads',
    subtitle: 'Cached scores ready to open and play anywhere with zero internet connection.',
  },
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  mode,
  scores,
  setLists,
  searchQuery,
  onOpenScore,
  onToggleFavorite,
  onToggleWishlist,
  onToggleOffline,
  onDeleteScore,
  onAddToSetList,
  onOpenImport,
  onDropFiles,
}) => {
  const [sortBy, setSortBy] = useState<'recent' | 'title' | 'composer' | 'duration'>('recent')
  const [dragActive, setDragActive] = useState(false)
  const [setListMenuId, setSetListMenuId] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const base = scores.filter((s) => {
      if (mode === 'favorites' && !s.isFavorite) return false
      if (mode === 'wishlist' && !s.isWishlisted) return false
      if (mode === 'pdfs' && s.format !== 'pdf') return false
      if (mode === 'offline' && !s.isDownloadedOffline) return false
      if (!q) return true
      return (
        s.title.toLowerCase().includes(q)
        || s.composer.toLowerCase().includes(q)
        || s.instrumentLabel.toLowerCase().includes(q)
      )
    })

    return [...base].sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title)
      if (sortBy === 'composer') return (a.composer || '').localeCompare(b.composer || '')
      if (sortBy === 'duration') return (b.duration || 0) - (a.duration || 0)
      return (b.lastOpenedAt || b.addedAt) - (a.lastOpenedAt || a.addedAt)
    })
  }, [scores, mode, searchQuery, sortBy])

  const meta = TITLES[mode]

  return (
    <div
      className={`page-scroll ${dragActive ? 'drop-highlight' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setDragActive(true)
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragActive(false)
        if (e.dataTransfer.files?.length) {
          onDropFiles(e.dataTransfer.files)
        }
      }}
    >
      <div className="section-header">
        <div>
          <h1>{meta.title}</h1>
          <p className="muted">{meta.subtitle}</p>
        </div>

        <div className="header-actions">
          <div className="sort-control">
            <ArrowUpDown size={14} />
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}>
              <option value="recent">Recently Opened</option>
              <option value="title">Title (A–Z)</option>
              <option value="composer">Composer</option>
              <option value="duration">Duration</option>
            </select>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={onOpenImport}>
            <Cloud size={14} />
            Cloud / Google Drive
          </button>
          <button className="btn btn-primary btn-sm" onClick={onOpenImport}>
            <Upload size={14} />
            Upload PDF / Score
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            {mode === 'pdfs' ? <FileText size={32} /> : <Music size={32} />}
          </div>
          <h3>No scores in {meta.title}</h3>
          <p>
            Drag and drop <code>.pdf</code>, <code>.mscz</code>, <code>.mscx</code>,{' '}
            <code>.musicxml</code>, <code>.mid</code>, or Guitar Pro files anywhere here, or
            bookmark scores from the PASS Catalog.
          </p>
          <button className="btn btn-primary" onClick={onOpenImport}>
            <Upload size={15} />
            Import Sheet Music or PDF
          </button>
        </div>
      ) : (
        <div className="library-table-wrap">
          <table className="library-table">
            <thead>
              <tr>
                <th>Title &amp; Composer</th>
                <th>Format</th>
                <th>Instrument</th>
                <th>Key / Size</th>
                <th>Pages</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const keyInfo = getKeyInfo(item.keysig + item.customSettings.transposeSemitones)
                const transposed = item.customSettings.transposeSemitones !== 0
                const scaled = Math.abs(item.customSettings.noteSizeScale - 1) > 0.01
                return (
                  <tr key={item.id}>
                    <td>
                      <button className="table-title-btn" onClick={() => onOpenScore(item)}>
                        <strong>{item.title}</strong>
                        <span>{item.composer || 'Traditional'}</span>
                      </button>
                    </td>
                    <td>
                      <span className={`badge ${item.format === 'pdf' ? 'badge-pdf' : 'badge-format'}`}>
                        {item.format.toUpperCase()}
                      </span>
                    </td>
                    <td>{item.instrumentLabel}</td>
                    <td>
                      {item.format === 'pdf' ? (
                        <span className="muted">—</span>
                      ) : (
                        <span className="custom-tags">
                          <span>{keyInfo.shortLabel}{transposed ? ` (${item.customSettings.transposeSemitones > 0 ? '+' : ''}${item.customSettings.transposeSemitones})` : ''}</span>
                          {scaled && <span className="tag">{Math.round(item.customSettings.noteSizeScale * 100)}%</span>}
                        </span>
                      )}
                    </td>
                    <td>{item.pages || '—'}</td>
                    <td>
                      <div className="table-actions">
                        <button className="btn btn-primary btn-xs" onClick={() => onOpenScore(item)}>
                          <Play size={12} /> Open
                        </button>
                        <button
                          className={`icon-btn-sm ${item.isFavorite ? 'is-active-heart' : ''}`}
                          onClick={() => onToggleFavorite(item.id)}
                          title="Favorite"
                        >
                          <Heart size={14} fill={item.isFavorite ? 'currentColor' : 'none'} />
                        </button>
                        <button
                          className={`icon-btn-sm ${item.isWishlisted ? 'is-active-gold' : ''}`}
                          onClick={() => onToggleWishlist(item.id)}
                          title="Wishlist"
                        >
                          <Bookmark size={14} fill={item.isWishlisted ? 'currentColor' : 'none'} />
                        </button>
                        <button
                          className={`icon-btn-sm ${item.isDownloadedOffline ? 'is-active-green' : ''}`}
                          onClick={() => onToggleOffline(item.id)}
                          title="Offline Download"
                        >
                          {item.isDownloadedOffline ? <CheckCircle2 size={14} /> : <DownloadCloud size={14} />}
                        </button>
                        <div className="relative">
                          <button
                            className="icon-btn-sm"
                            onClick={() => setSetListMenuId(setListMenuId === item.id ? null : item.id)}
                            title="Add to Set List"
                          >
                            <ListPlus size={14} />
                          </button>
                          {setListMenuId === item.id && (
                            <div className="popover-menu" onMouseLeave={() => setSetListMenuId(null)}>
                              <div className="popover-header">Add to Set List</div>
                              {setLists.map((sl) => (
                                <button
                                  key={sl.id}
                                  className="popover-item"
                                  onClick={() => {
                                    onAddToSetList(item.id, sl.id)
                                    setSetListMenuId(null)
                                  }}
                                >
                                  {sl.name}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        {item.sourceType !== 'demo' && (
                          <button
                            className="icon-btn-sm danger"
                            onClick={() => onDeleteScore(item.id)}
                            title="Remove imported score"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
