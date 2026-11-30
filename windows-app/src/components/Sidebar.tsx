import React from 'react'
import {
  Compass,
  Library,
  Heart,
  Bookmark,
  FileText,
  DownloadCloud,
  ListMusic,
  Music,
  Settings,
  Footprints,
  Globe,
} from 'lucide-react'
import type { LibrarySection, ScoreItem, SetList } from '../types'

interface SidebarProps {
  section: LibrarySection
  onNavigate: (s: LibrarySection) => void
  scores: ScoreItem[]
  setLists: SetList[]
  activeScore: ScoreItem | null
  pedalProfileLabel: string
  onOpenSettings: (tab?: 'general' | 'pedal') => void
}

export const Sidebar: React.FC<SidebarProps> = ({
  section,
  onNavigate,
  scores,
  setLists,
  activeScore,
  pedalProfileLabel,
  onOpenSettings,
}) => {
  const counts = {
    all: scores.length,
    favorites: scores.filter((s) => s.isFavorite).length,
    wishlist: scores.filter((s) => s.isWishlisted).length,
    pdfs: scores.filter((s) => s.format === 'pdf').length,
    offline: scores.filter((s) => s.isDownloadedOffline).length,
    setlists: setLists.length,
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-group">
        <div className="sidebar-label">Discover</div>
        <button
          className={`nav-item ${section === 'catalog' ? 'active' : ''}`}
          onClick={() => onNavigate('catalog')}
        >
          <Compass size={17} />
          <span>PASS Catalog</span>
          <span className="nav-badge">{counts.all}</span>
        </button>
        <button
          className={`nav-item ${section === 'store' ? 'active' : ''}`}
          onClick={() => onNavigate('store')}
        >
          <Globe size={17} />
          <span>Online Store &amp; Login</span>
        </button>
      </div>

      <div className="sidebar-group">
        <div className="sidebar-label">My Music Library</div>
        <button
          className={`nav-item ${section === 'library' ? 'active' : ''}`}
          onClick={() => onNavigate('library')}
        >
          <Library size={17} />
          <span>All Scores</span>
          <span className="nav-badge">{counts.all}</span>
        </button>
        <button
          className={`nav-item ${section === 'favorites' ? 'active' : ''}`}
          onClick={() => onNavigate('favorites')}
        >
          <Heart size={17} />
          <span>Favorites</span>
          <span className="nav-badge">{counts.favorites}</span>
        </button>
        <button
          className={`nav-item ${section === 'wishlist' ? 'active' : ''}`}
          onClick={() => onNavigate('wishlist')}
        >
          <Bookmark size={17} />
          <span>Wishlist</span>
          <span className="nav-badge">{counts.wishlist}</span>
        </button>
        <button
          className={`nav-item ${section === 'pdfs' ? 'active' : ''}`}
          onClick={() => onNavigate('pdfs')}
        >
          <FileText size={17} />
          <span>Uploaded PDFs</span>
          <span className="nav-badge">{counts.pdfs}</span>
        </button>
        <button
          className={`nav-item ${section === 'offline' ? 'active' : ''}`}
          onClick={() => onNavigate('offline')}
        >
          <DownloadCloud size={17} />
          <span>Offline Ready</span>
          <span className="nav-badge">{counts.offline}</span>
        </button>
      </div>

      <div className="sidebar-group">
        <div className="sidebar-label">Performance</div>
        <button
          className={`nav-item ${section === 'setlists' ? 'active' : ''}`}
          onClick={() => onNavigate('setlists')}
        >
          <ListMusic size={17} />
          <span>Set Lists</span>
          <span className="nav-badge">{counts.setlists}</span>
        </button>
      </div>

      {activeScore && (
        <div className="sidebar-group">
          <div className="sidebar-label">Now Open</div>
          <button
            className={`now-playing-card ${section === 'viewer' ? 'active' : ''}`}
            onClick={() => onNavigate('viewer')}
          >
            <div className="now-playing-icon">
              <Music size={16} />
            </div>
            <div className="now-playing-meta">
              <div className="now-playing-title">{activeScore.title}</div>
              <div className="now-playing-sub">
                {activeScore.composer || activeScore.instrumentLabel}
              </div>
            </div>
          </button>
        </div>
      )}

      <div className="sidebar-footer">
        <button className="pedal-status-btn" onClick={() => onOpenSettings('pedal')}>
          <Footprints size={15} />
          <div>
            <div className="pedal-status-title">Page Pedal Ready</div>
            <div className="pedal-status-sub">{pedalProfileLabel}</div>
          </div>
          <Settings size={13} className="muted" />
        </button>
      </div>
    </aside>
  )
}
