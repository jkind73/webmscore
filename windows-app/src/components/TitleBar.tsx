import React from 'react'
import {
  Search,
  Upload,
  Sun,
  Moon,
  Settings,
  Crown,
  WifiOff,
  HardDrive,
  Music2,
} from 'lucide-react'
import type { LibrarySection } from '../types'

interface TitleBarProps {
  section: LibrarySection
  searchQuery: string
  onSearchChange: (q: string) => void
  theme: 'dark' | 'light'
  onToggleTheme: () => void
  passActive: boolean
  offlineCount: number
  isElectron: boolean
  onOpenImport: () => void
  onOpenSettings: () => void
  onNavigate: (s: LibrarySection) => void
}

export const TitleBar: React.FC<TitleBarProps> = ({
  section,
  searchQuery,
  onSearchChange,
  theme,
  onToggleTheme,
  passActive,
  offlineCount,
  isElectron,
  onOpenImport,
  onOpenSettings,
  onNavigate,
}) => {
  return (
    <header className="titlebar" data-electron={isElectron ? 'true' : 'false'}>
      <div className="titlebar-left">
        <button
          className="brand-btn"
          onClick={() => onNavigate('catalog')}
          title="Sheet Music Direct — Windows Desktop"
        >
          <span className="brand-logo">
            <Music2 size={16} strokeWidth={2.4} />
          </span>
          <span className="brand-text">
            <strong>Sheet Music Direct</strong>
            <span className="brand-sub">PASS · Windows</span>
          </span>
        </button>

        {passActive && (
          <span className="pass-pill" title="PASS Unlimited Interactive Streaming Active">
            <Crown size={12} />
            PASS Unlimited
          </span>
        )}
      </div>

      <div className="titlebar-center">
        <div className="search-box">
          <Search size={15} className="search-icon" />
          <input
            id="global-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => {
              onSearchChange(e.target.value)
              if (section === 'viewer' || section === 'setlists') {
                onNavigate('catalog')
              }
            }}
            placeholder="Search 2.2M+ arrangements, composers, instruments, lyrics..."
          />
          {searchQuery && (
            <button className="search-clear" onClick={() => onSearchChange('')}>
              ×
            </button>
          )}
        </div>
      </div>

      <div className={`titlebar-right ${isElectron ? 'electron-win-pad' : ''}`}>
        <span className="offline-pill" title={`${offlineCount} scores cached for offline playback`}>
          <HardDrive size={13} />
          {offlineCount} Offline
        </span>

        <button className="btn btn-primary btn-sm" onClick={onOpenImport}>
          <Upload size={14} />
          Import PDF / Score
        </button>

        <button
          className="icon-btn"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>

        <button className="icon-btn" onClick={onOpenSettings} title="Pedal & App Settings (Ctrl+,)">
          <Settings size={16} />
        </button>
      </div>
    </header>
  )
}
