import React, { useEffect, useState } from 'react'
import {
  X,
  Upload,
  Cloud,
  FolderSearch,
  Link2,
  FileText,
  Music,
  Loader2,
  CheckCircle2,
} from 'lucide-react'

interface CloudSyncEntry {
  provider: string
  fileName: string
  filePath: string
  sizeBytes: number
  ext: string
}

interface ImportModalProps {
  open: boolean
  initialTab?: 'local' | 'cloud'
  onClose: () => void
  onImportFiles: (files: File[]) => Promise<void>
  onImportNativeFiles: (files: { name: string; ext: string; data: Uint8Array }[], source?: 'imported' | 'cloud') => Promise<void>
  onImportGoogleDriveUrl: (url: string, titleHint?: string) => Promise<void>
}

const ACCEPTED_EXTS =
  '.pdf,.mscz,.mscx,.mxl,.musicxml,.xml,.mid,.midi,.kar,.gtp,.gp3,.gp4,.gp5,.gpx,.gp,.ptb'

export const ImportModal: React.FC<ImportModalProps> = ({
  open,
  initialTab = 'local',
  onClose,
  onImportFiles,
  onImportNativeFiles,
  onImportGoogleDriveUrl,
}) => {
  const [tab, setTab] = useState<'local' | 'cloud'>(initialTab)
  const [busy, setBusy] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [cloudFolders, setCloudFolders] = useState<string[]>([])
  const [cloudFiles, setCloudFiles] = useState<CloudSyncEntry[]>([])
  const [driveUrl, setDriveUrl] = useState('')
  const [driveTitle, setDriveTitle] = useState('')

  useEffect(() => {
    if (open) {
      setTab(initialTab)
      setStatusMsg(null)
      setErrorMsg(null)
    }
  }, [open, initialTab])

  useEffect(() => {
    if (!open || tab !== 'cloud') return
    let active = true
    ;(async () => {
      if (window.desktopAPI) {
        const folders = await window.desktopAPI.detectCloudFolders()
        const entries: CloudSyncEntry[] = []
        for (const folder of folders) {
          const found = await window.desktopAPI.scanFolderForScores(folder.path)
          for (const f of found) {
            entries.push({
              provider: folder.provider,
              fileName: f.name,
              filePath: f.path,
              sizeBytes: f.size,
              ext: f.ext,
            })
          }
        }
        if (active) {
          setCloudFolders(folders.map((f) => `${f.provider} (${f.path})`))
          setCloudFiles(entries)
        }
      }
    })()
    return () => {
      active = false
    }
  }, [open, tab])

  if (!open) return null

  const handleNativeBrowse = async () => {
    setErrorMsg(null)
    if (window.desktopAPI) {
      const files = await window.desktopAPI.openScoreDialog()
      if (!files.length) return
      setBusy(true)
      try {
        await onImportNativeFiles(
          files.map((f) => ({ name: f.name, ext: f.ext, data: new Uint8Array(f.data) })),
          'imported',
        )
        setStatusMsg(`Imported ${files.length} file(s) into your library.`)
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err))
      } finally {
        setBusy(false)
      }
    }
  }

  const handlePickCustomFolder = async () => {
    if (!window.desktopAPI) return
    const folder = await window.desktopAPI.pickFolderDialog()
    if (!folder) return
    setBusy(true)
    try {
      const found = await window.desktopAPI.scanFolderForScores(folder)
      setCloudFolders((prev) => [...prev, `Custom (${folder})`])
      setCloudFiles((prev) => [
        ...prev,
        ...found.map((f) => ({
          provider: 'Custom Folder',
          fileName: f.name,
          filePath: f.path,
          sizeBytes: f.size,
          ext: f.ext,
        })),
      ])
    } finally {
      setBusy(false)
    }
  }

  const handleBrowserFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) return
    setErrorMsg(null)
    setBusy(true)
    try {
      await onImportFiles(Array.from(fileList))
      setStatusMsg(`Imported ${fileList.length} file(s) into your library.`)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleDriveFetch = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!driveUrl.trim()) return
    setErrorMsg(null)
    setBusy(true)
    try {
      await onImportGoogleDriveUrl(driveUrl.trim(), driveTitle.trim() || undefined)
      setStatusMsg('Imported file from Google Drive / URL.')
      setDriveUrl('')
      setDriveTitle('')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Import Sheet Music &amp; PDFs</h2>
            <p className="muted">
              Supports PDF, MuseScore (.mscz/.mscx), MusicXML (.mxl/.musicxml), MIDI (.mid), and Guitar Pro
            </p>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-tabs">
          <button className={tab === 'local' ? 'active' : ''} onClick={() => setTab('local')}>
            <Upload size={15} /> Local Files &amp; Drag-Drop
          </button>
          <button className={tab === 'cloud' ? 'active' : ''} onClick={() => setTab('cloud')}>
            <Cloud size={15} /> Google Drive &amp; Cloud Sync
          </button>
        </div>

        <div className="modal-body">
          {statusMsg && (
            <div className="alert alert-success">
              <CheckCircle2 size={16} /> {statusMsg}
            </div>
          )}
          {errorMsg && <div className="alert alert-error">{errorMsg}</div>}

          {tab === 'local' ? (
            <div className="import-local-panel">
              <label
                className="dropzone-box"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  handleBrowserFiles(e.dataTransfer.files)
                }}
              >
                <input
                  type="file"
                  multiple
                  accept={ACCEPTED_EXTS}
                  onChange={(e) => handleBrowserFiles(e.target.files)}
                  hidden
                />
                {busy ? <Loader2 size={32} className="spin" /> : <Upload size={32} />}
                <strong>Drop sheet music files here or click to browse</strong>
                <span>
                  PDFs open in the PDF &amp; Set List Viewer; notation files unlock instant transposition,
                  note scaling, and SoundFont audio playback.
                </span>
              </label>

              {window.desktopAPI && (
                <div className="native-browse-row">
                  <button className="btn btn-primary" disabled={busy} onClick={handleNativeBrowse}>
                    <FolderSearch size={15} /> Browse Windows Explorer...
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="import-cloud-panel">
              <form className="drive-url-form" onSubmit={handleDriveFetch}>
                <h4>
                  <Link2 size={15} /> Import via Google Drive Link or Direct URL
                </h4>
                <p className="muted">
                  Paste a shared Google Drive file link (<code>drive.google.com/file/d/...</code>) or direct
                  URL to a PDF, MSCZ, MusicXML, or MIDI file.
                </p>
                <div className="drive-inputs">
                  <input
                    type="url"
                    placeholder="https://drive.google.com/file/d/..."
                    value={driveUrl}
                    onChange={(e) => setDriveUrl(e.target.value)}
                    required
                  />
                  <input
                    type="text"
                    placeholder="Optional Title"
                    value={driveTitle}
                    onChange={(e) => setDriveTitle(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                    {busy ? <Loader2 size={14} className="spin" /> : 'Fetch & Import'}
                  </button>
                </div>
              </form>

              <div className="cloud-scan-section">
                <div className="row-between">
                  <h4>
                    <Cloud size={15} /> Windows Cloud Drive Folders
                  </h4>
                  {window.desktopAPI && (
                    <button className="btn btn-secondary btn-xs" onClick={handlePickCustomFolder}>
                      <FolderSearch size={13} /> Scan Custom Folder
                    </button>
                  )}
                </div>
                {cloudFolders.length === 0 ? (
                  <p className="muted">
                    No local Google Drive, OneDrive, or Dropbox desktop sync folders detected on this machine.
                    Use the Google Drive link importer above or scan a local folder.
                  </p>
                ) : (
                  <>
                    <p className="muted">Scanning: {cloudFolders.join(' · ')}</p>
                    {cloudFiles.length === 0 ? (
                      <p className="muted">No sheet music files found in your synced cloud folders.</p>
                    ) : (
                      <div className="cloud-files-list">
                        {cloudFiles.map((f) => (
                          <div key={f.filePath} className="cloud-file-row">
                            {f.ext === 'pdf' ? <FileText size={16} /> : <Music size={16} />}
                            <div className="cloud-file-info">
                              <strong>{f.fileName}</strong>
                              <span>
                                {f.provider} · {(f.sizeBytes / 1024).toFixed(0)} KB
                              </span>
                            </div>
                            <button
                              className="btn btn-secondary btn-xs"
                              disabled={busy}
                              onClick={async () => {
                                if (!window.desktopAPI) return
                                setBusy(true)
                                try {
                                  const data = await window.desktopAPI.readFileByPath(f.filePath)
                                  await onImportNativeFiles(
                                    [{ name: f.fileName, ext: f.ext, data: new Uint8Array(data) }],
                                    'cloud',
                                  )
                                  setStatusMsg(`Imported "${f.fileName}" from ${f.provider}.`)
                                } catch (err) {
                                  setErrorMsg(err instanceof Error ? err.message : String(err))
                                } finally {
                                  setBusy(false)
                                }
                              }}
                            >
                              Import
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
