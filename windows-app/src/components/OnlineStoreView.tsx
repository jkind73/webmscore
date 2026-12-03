import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  LogIn,
  LogOut,
  ShoppingBag,
  Crown,
  BookOpen,
  ShieldCheck,
  ExternalLink,
  DownloadCloud,
} from 'lucide-react'
import type { StoreStatus } from '../../electron/preload'

interface OnlineStoreViewProps {
  suspended: boolean
}

const QUICK_URLS = [
  { label: 'Storefront', url: 'https://www.sheetmusicdirect.com/', icon: ShoppingBag },
  { label: 'PASS Web App', url: 'https://www.sheetmusicdirect.com/app', icon: Crown },
  { label: 'My Library', url: 'https://www.sheetmusicdirect.com/en-US/Account/MyMusic', icon: BookOpen },
  { label: 'Account Sign In', url: 'https://www.sheetmusicdirect.com/en-US/Account/Login', icon: LogIn },
]

export const OnlineStoreView: React.FC<OnlineStoreViewProps> = ({ suspended }) => {
  const hostRef = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<StoreStatus>({
    url: 'https://www.sheetmusicdirect.com/en-US/Account/Login',
    title: 'Sheet Music Direct',
    canGoBack: false,
    canGoForward: false,
    hasSessionCookies: false,
  })
  const [addressInput, setAddressInput] = useState(status.url)

  const isElectron = Boolean(window.desktopAPI)

  useEffect(() => {
    if (!window.desktopAPI) return
    const offStatus = window.desktopAPI.onStoreStatus((st) => {
      setStatus(st)
      setAddressInput(st.url)
    })
    return () => {
      offStatus()
    }
  }, [])

  useEffect(() => {
    if (!window.desktopAPI) return
    const el = hostRef.current
    if (!el || suspended) {
      void window.desktopAPI.storeDetach()
      return
    }

    const measure = () => {
      const r = el.getBoundingClientRect()
      return { x: r.left, y: r.top, width: r.width, height: r.height }
    }

    void window.desktopAPI
      .storeAttach(measure(), 'https://www.sheetmusicdirect.com/en-US/Account/Login')
      .then((st) => {
        setStatus(st)
        setAddressInput(st.url)
      })

    const ro = new ResizeObserver(() => {
      if (!suspended) {
        void window.desktopAPI?.storeSetBounds(measure())
      }
    })
    ro.observe(el)

    return () => {
      ro.disconnect()
      void window.desktopAPI?.storeDetach()
    }
  }, [suspended])

  const navigate = (url: string) => {
    const normalized = url.startsWith('http') ? url : `https://${url}`
    setAddressInput(normalized)
    void window.desktopAPI?.storeNavigate(normalized)
  }

  return (
    <div className="store-shell">
      <div className="store-toolbar">
        <div className="store-nav-btns">
          <button
            className="icon-btn-sm"
            disabled={!isElectron || !status.canGoBack}
            onClick={() => void window.desktopAPI?.storeGoBack()}
            title="Back"
          >
            <ArrowLeft size={15} />
          </button>
          <button
            className="icon-btn-sm"
            disabled={!isElectron || !status.canGoForward}
            onClick={() => void window.desktopAPI?.storeGoForward()}
            title="Forward"
          >
            <ArrowRight size={15} />
          </button>
          <button
            className="icon-btn-sm"
            disabled={!isElectron}
            onClick={() => void window.desktopAPI?.storeReload()}
            title="Reload"
          >
            <RotateCw size={14} />
          </button>
        </div>

        <form
          className="store-address-form"
          onSubmit={(e) => {
            e.preventDefault()
            navigate(addressInput)
          }}
        >
          <ShieldCheck size={14} className="store-ssl-icon" />
          <input
            type="text"
            value={addressInput}
            onChange={(e) => setAddressInput(e.target.value)}
            disabled={!isElectron}
          />
        </form>

        <div className="store-quick-links">
          {QUICK_URLS.map((q) => {
            const Icon = q.icon
            return (
              <button
                key={q.url}
                className="btn btn-secondary btn-xs"
                disabled={!isElectron}
                onClick={() => navigate(q.url)}
              >
                <Icon size={12} />
                {q.label}
              </button>
            )
          })}
        </div>

        <div className="store-auth-status">
          <span className={`session-badge ${status.hasSessionCookies ? 'online' : ''}`}>
            {status.hasSessionCookies ? 'Session Active' : 'Not Signed In'}
          </span>
          {status.hasSessionCookies && isElectron && (
            <button
              className="btn btn-secondary btn-xs"
              onClick={() => void window.desktopAPI?.storeSignOut()}
              title="Clear Sheet Music Direct session cookies"
            >
              <LogOut size={12} /> Sign Out
            </button>
          )}
        </div>
      </div>

      <div className="store-info-strip">
        <DownloadCloud size={14} />
        <span>
          Sign in directly on <strong>sheetmusicdirect.com</strong> using your own credentials
          (stored solely in Electron&apos;s persistent cookie session). Any purchased PDF or score
          downloaded here is automatically imported into your offline library.
        </span>
      </div>

      {isElectron ? (
        <div className="store-webview-host" ref={hostRef}>
          {suspended && (
            <div className="store-suspended-note">
              Store view paused while modal or Performance Mode is open.
            </div>
          )}
        </div>
      ) : (
        <div className="store-browser-fallback">
          <div className="empty-state">
            <ShoppingBag size={36} />
            <h3>Desktop Electron Session Required for Embedded Store Login</h3>
            <p>
              <code>sheetmusicdirect.com</code> restricts third-party browser iframes via security
              headers, so embedded credential login and automatic download-to-library capture run
              inside the native Windows Electron shell (<code>WebContentsView</code> with{' '}
              <code>persist:sheetmusicdirect</code> cookies).
            </p>
            <div className="row-gap">
              <a
                className="btn btn-primary"
                href="https://www.sheetmusicdirect.com/en-US/Account/Login"
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={14} /> Open Sheet Music Direct Login in Browser
              </a>
            </div>
            <p className="muted">
              On Windows, run <code>npm run dev:electron</code> or build the <code>.exe</code>{' '}
              with <code>npm run pack:win</code> to use the embedded online store directly inside the
              app.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
