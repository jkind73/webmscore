import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  powerSaveBlocker,
  session,
  shell,
  WebContentsView,
} from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SMD_PARTITION = 'persist:sheetmusicdirect'
const SMD_HOME_URL = 'https://www.sheetmusicdirect.com/app'

const SCORE_EXTENSIONS = [
  'mscz', 'mscx', 'mxl', 'musicxml', 'xml',
  'mid', 'midi', 'kar',
  'gtp', 'gp3', 'gp4', 'gp5', 'gpx', 'gp', 'ptb',
  'pdf',
]

let mainWindow: BrowserWindow | null = null
let storeView: WebContentsView | null = null
let storeViewAttached = false
let storeDownloadHooked = false
let wakeLockId: number | null = null
let pendingExternalFiles: string[] = []

function getUserDataPaths() {
  const base = app.getPath('userData')
  const scoresDir = path.join(base, 'scores')
  fs.mkdirSync(scoresDir, { recursive: true })
  return {
    base,
    scoresDir,
    libraryJson: path.join(base, 'library-state.json'),
    windowStateJson: path.join(base, 'window-state.json'),
  }
}

function resolveAssetPath(...parts: string[]): string | null {
  const candidates = [
    path.join(process.resourcesPath || '', 'assets', ...parts),
    path.resolve(__dirname, '../resources', ...parts),
    path.resolve(__dirname, '../../..', ...parts),
    path.resolve(__dirname, '..', ...parts),
  ]
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c
  }
  return null
}

function loadWindowState() {
  try {
    const { windowStateJson } = getUserDataPaths()
    if (fs.existsSync(windowStateJson)) {
      return JSON.parse(fs.readFileSync(windowStateJson, 'utf8'))
    }
  } catch {
    // ignore corrupt state
  }
  return { width: 1380, height: 880, maximized: false }
}

function saveWindowState(win: BrowserWindow) {
  try {
    const { windowStateJson } = getUserDataPaths()
    const maximized = win.isMaximized()
    const bounds = win.getNormalBounds()
    fs.writeFileSync(windowStateJson, JSON.stringify({ ...bounds, maximized }, null, 2))
  } catch {
    // ignore
  }
}

function extractScoreArgPaths(argv: string[]): string[] {
  const out: string[] = []
  for (const arg of argv.slice(1)) {
    if (arg.startsWith('-')) continue
    const ext = path.extname(arg).slice(1).toLowerCase()
    if (SCORE_EXTENSIONS.includes(ext) && fs.existsSync(arg)) {
      out.push(arg)
    }
  }
  return out
}

function sendExternalFileToRenderer(filePath: string) {
  if (!mainWindow) {
    pendingExternalFiles.push(filePath)
    return
  }
  try {
    const buf = fs.readFileSync(filePath)
    const ext = path.extname(filePath).slice(1).toLowerCase()
    mainWindow.webContents.send('app:openExternalFile', {
      name: path.basename(filePath),
      path: filePath,
      ext,
      data: new Uint8Array(buf),
    })
  } catch (err) {
    console.error('Failed reading external file:', filePath, err)
  }
}

function buildNativeMenu() {
  const send = (cmd: string, payload?: unknown) => {
    mainWindow?.webContents.send('menu:command', cmd, payload)
  }

  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: '&File',
      submenu: [
        { label: 'Open Score / PDF...', accelerator: 'CmdOrCtrl+O', click: () => send('open-file') },
        { label: 'Import from Cloud / Google Drive...', click: () => send('open-cloud-import') },
        { type: 'separator' },
        { label: 'Export PDF...', click: () => send('export', 'pdf') },
        { label: 'Export MusicXML...', click: () => send('export', 'musicxml') },
        { label: 'Export MIDI...', click: () => send('export', 'midi') },
        { label: 'Export WAV Audio...', click: () => send('export', 'wav') },
        { type: 'separator' },
        { label: 'Print Sheet Music...', accelerator: 'CmdOrCtrl+P', click: () => send('print') },
        { type: 'separator' },
        { role: 'quit', label: 'E&xit' },
      ],
    },
    {
      label: '&View',
      submenu: [
        { label: 'Discover & PASS Catalog', accelerator: 'CmdOrCtrl+1', click: () => send('nav', 'catalog') },
        { label: 'My Library', accelerator: 'CmdOrCtrl+2', click: () => send('nav', 'library') },
        { label: 'Set Lists', accelerator: 'CmdOrCtrl+3', click: () => send('nav', 'setlists') },
        { type: 'separator' },
        { label: 'Single Page View', click: () => send('layout', 'single') },
        { label: 'Two-Page Spread', click: () => send('layout', 'spread') },
        { label: 'Continuous Scroll', click: () => send('layout', 'scroll') },
        { type: 'separator' },
        { label: 'Performance Mode (Fullscreen)', accelerator: 'F11', click: () => send('toggle-performance') },
        { label: 'Toggle Customize & Mixer', accelerator: 'CmdOrCtrl+M', click: () => send('toggle-customize') },
        { type: 'separator' },
        { role: 'toggleDevTools' },
      ],
    },
    {
      label: '&Playback',
      submenu: [
        { label: 'Play / Pause', accelerator: 'Space', click: () => send('toggle-play') },
        { label: 'Stop & Rewind', accelerator: 'Home', click: () => send('stop-playback') },
        { label: 'Toggle Metronome', accelerator: 'CmdOrCtrl+K', click: () => send('toggle-metronome') },
        { type: 'separator' },
        { label: 'Transpose Up (+1 Semitone)', accelerator: 'CmdOrCtrl+Up', click: () => send('transpose-delta', 1) },
        { label: 'Transpose Down (-1 Semitone)', accelerator: 'CmdOrCtrl+Down', click: () => send('transpose-delta', -1) },
        { label: 'Reset to Original Key', accelerator: 'CmdOrCtrl+0', click: () => send('transpose-reset') },
      ],
    },
    {
      label: '&Settings',
      submenu: [
        { label: 'Bluetooth Pedal & Preferences...', accelerator: 'CmdOrCtrl+,', click: () => send('open-settings') },
        { label: 'Backup Library...', click: () => send('backup-library') },
      ],
    },
    {
      label: '&Help',
      submenu: [
        { label: 'Sheet Music Direct Website', click: () => shell.openExternal('https://www.sheetmusicdirect.com/app') },
        { label: 'Keyboard & Pedal Shortcuts', click: () => send('open-settings', 'pedal') },
      ],
    },
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow() {
  const state = loadWindowState()
  const iconPath = resolveAssetPath('build', 'icon.ico') || resolveAssetPath('build', 'icon.png')

  mainWindow = new BrowserWindow({
    width: state.width || 1380,
    height: state.height || 880,
    x: state.x,
    y: state.y,
    minWidth: 960,
    minHeight: 640,
    title: 'Sheet Music Direct',
    icon: iconPath || undefined,
    backgroundColor: '#0f1117',
    titleBarStyle: process.platform === 'win32' ? 'hidden' : 'default',
    titleBarOverlay: process.platform === 'win32'
      ? { color: '#141720', symbolColor: '#e5e7eb', height: 38 }
      : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  if (state.maximized) {
    mainWindow.maximize()
  }

  mainWindow.on('close', () => {
    if (mainWindow) saveWindowState(mainWindow)
  })

  const devUrl = process.env.VITE_DEV_SERVER_URL || (app.isPackaged ? null : 'http://127.0.0.1:5173')
  if (devUrl && !app.isPackaged) {
    mainWindow.loadURL(devUrl)
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  mainWindow.webContents.on('did-finish-load', () => {
    for (const fp of pendingExternalFiles) {
      sendExternalFileToRenderer(fp)
    }
    pendingExternalFiles = []
  })
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
    for (const fp of extractScoreArgPaths(argv)) {
      sendExternalFileToRenderer(fp)
    }
  })

  pendingExternalFiles.push(...extractScoreArgPaths(process.argv))

  app.whenReady().then(() => {
    buildNativeMenu()
    registerIpcHandlers()
    createWindow()
  })

  app.on('window-all-closed', () => {
    if (wakeLockId !== null && powerSaveBlocker.isStarted(wakeLockId)) {
      powerSaveBlocker.stop(wakeLockId)
    }
    if (process.platform !== 'darwin') app.quit()
  })
}

function registerIpcHandlers() {
  ipcMain.handle('app:version', () => app.getVersion())

  ipcMain.handle('dialog:openScores', async () => {
    if (!mainWindow) return []
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Import Sheet Music or PDF',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'All Sheet Music & PDFs', extensions: SCORE_EXTENSIONS },
        { name: 'MuseScore & MusicXML', extensions: ['mscz', 'mscx', 'mxl', 'musicxml', 'xml'] },
        { name: 'PDF Sheet Music', extensions: ['pdf'] },
        { name: 'MIDI & Guitar Pro', extensions: ['mid', 'midi', 'kar', 'gtp', 'gp3', 'gp4', 'gp5', 'gpx', 'gp', 'ptb'] },
      ],
    })
    if (res.canceled) return []
    return res.filePaths.map((fp) => ({
      name: path.basename(fp),
      path: fp,
      ext: path.extname(fp).slice(1).toLowerCase(),
      data: new Uint8Array(fs.readFileSync(fp)),
    }))
  })

  ipcMain.handle('dialog:pickFolder', async () => {
    if (!mainWindow) return null
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Sheet Music Sync Folder',
      properties: ['openDirectory'],
    })
    return res.canceled ? null : res.filePaths[0] || null
  })

  ipcMain.handle('fs:scanFolder', async (_evt, folderPath: string) => {
    const out: { name: string; path: string; ext: string; size: number }[] = []
    if (!fs.existsSync(folderPath)) return out
    const walk = (dir: string, depth: number) => {
      if (depth > 3) return
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          walk(full, depth + 1)
        } else {
          const ext = path.extname(entry.name).slice(1).toLowerCase()
          if (SCORE_EXTENSIONS.includes(ext)) {
            const st = fs.statSync(full)
            out.push({ name: entry.name, path: full, ext, size: st.size })
          }
        }
      }
    }
    walk(folderPath, 0)
    return out
  })

  ipcMain.handle('fs:readFile', async (_evt, filePath: string) => {
    return new Uint8Array(fs.readFileSync(filePath))
  })

  ipcMain.handle('dialog:saveExport', async (_evt, defaultName: string, filters: Electron.FileFilter[], data: Uint8Array) => {
    if (!mainWindow) return null
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Sheet Music',
      defaultPath: defaultName,
      filters,
    })
    if (res.canceled || !res.filePath) return null
    fs.writeFileSync(res.filePath, Buffer.from(data))
    return res.filePath
  })

  ipcMain.handle('assets:readSoundFont', async (_evt, fileName?: string) => {
    const safe = path.basename(fileName || 'FluidR3Mono_GM.sf3')
    const p = resolveAssetPath('soundfonts', safe)
      || resolveAssetPath('share', 'sound', safe)
    if (!p) return null
    return new Uint8Array(fs.readFileSync(p))
  })

  ipcMain.handle('net:fetchUrl', async (_evt, rawUrl: string) => {
    try {
      const resp = await fetch(rawUrl, { redirect: 'follow' })
      if (!resp.ok) {
        return { ok: false, status: resp.status, error: `HTTP ${resp.status}` }
      }
      const disp = resp.headers.get('content-disposition') || ''
      const match = disp.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i)
      const buf = new Uint8Array(await resp.arrayBuffer())
      return { ok: true, status: resp.status, fileName: match?.[1], data: buf }
    } catch (err) {
      return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('assets:readDemoFile', async (_evt, fileName: string) => {
    const safeName = path.basename(fileName)
    const p = resolveAssetPath('demos', safeName)
      || resolveAssetPath('web-example', safeName)
    if (!p) return null
    return new Uint8Array(fs.readFileSync(p))
  })

  ipcMain.handle('storage:loadLibrary', async () => {
    const { libraryJson } = getUserDataPaths()
    if (!fs.existsSync(libraryJson)) return null
    return fs.readFileSync(libraryJson, 'utf8')
  })

  ipcMain.handle('storage:saveLibrary', async (_evt, json: string) => {
    const { libraryJson } = getUserDataPaths()
    fs.writeFileSync(libraryJson, json, 'utf8')
  })

  ipcMain.handle('storage:saveScoreFile', async (_evt, id: string, ext: string, data: Uint8Array) => {
    const { scoresDir } = getUserDataPaths()
    const safe = id.replace(/[^a-zA-Z0-9_-]/g, '_')
    const fp = path.join(scoresDir, `${safe}.${ext}`)
    fs.writeFileSync(fp, Buffer.from(data))
  })

  ipcMain.handle('storage:readScoreFile', async (_evt, id: string, ext: string) => {
    const { scoresDir } = getUserDataPaths()
    const safe = id.replace(/[^a-zA-Z0-9_-]/g, '_')
    const fp = path.join(scoresDir, `${safe}.${ext}`)
    if (!fs.existsSync(fp)) return null
    return new Uint8Array(fs.readFileSync(fp))
  })

  ipcMain.handle('storage:deleteScoreFile', async (_evt, id: string, ext: string) => {
    const { scoresDir } = getUserDataPaths()
    const safe = id.replace(/[^a-zA-Z0-9_-]/g, '_')
    const fp = path.join(scoresDir, `${safe}.${ext}`)
    if (fs.existsSync(fp)) fs.unlinkSync(fp)
  })

  ipcMain.handle('window:setPerformanceMode', async (_evt, enabled: boolean) => {
    if (!mainWindow) return
    mainWindow.setFullScreen(enabled)
    mainWindow.setMenuBarVisibility(!enabled)
    if (enabled) {
      if (wakeLockId === null || !powerSaveBlocker.isStarted(wakeLockId)) {
        wakeLockId = powerSaveBlocker.start('prevent-display-sleep')
      }
    } else if (wakeLockId !== null && powerSaveBlocker.isStarted(wakeLockId)) {
      powerSaveBlocker.stop(wakeLockId)
      wakeLockId = null
    }
  })

  ipcMain.handle('window:setTitleBarTheme', async (_evt, dark: boolean) => {
    if (!mainWindow || process.platform !== 'win32') return
    mainWindow.setTitleBarOverlay({
      color: dark ? '#141720' : '#ffffff',
      symbolColor: dark ? '#e5e7eb' : '#111827',
      height: 38,
    })
  })

  ipcMain.handle('window:print', async () => {
    if (!mainWindow) return false
    return new Promise<boolean>((resolve) => {
      mainWindow!.webContents.print({ printBackground: true }, (success) => resolve(success))
    })
  })

  ipcMain.handle('fs:detectCloudFolders', async () => {
    const home = os.homedir()
    const candidates = [
      { provider: 'Google Drive', path: 'G:\\My Drive' },
      { provider: 'Google Drive', path: path.join(home, 'Google Drive') },
      { provider: 'Google Drive', path: path.join(home, 'My Drive') },
      { provider: 'OneDrive', path: path.join(home, 'OneDrive') },
      { provider: 'Dropbox', path: path.join(home, 'Dropbox') },
      { provider: 'iCloud Drive', path: path.join(home, 'iCloudDrive') },
      { provider: 'Sheet Music Folder', path: path.join(home, 'Documents', 'Sheet Music') },
    ]
    return candidates.filter((c) => fs.existsSync(c.path))
  })

  async function getStoreStatusPayload() {
    const smdSession = session.fromPartition(SMD_PARTITION)
    const cookies = await smdSession.cookies.get({ domain: 'sheetmusicdirect.com' })
    const wc = storeView?.webContents
    return {
      url: wc ? wc.getURL() || SMD_HOME_URL : SMD_HOME_URL,
      title: wc ? wc.getTitle() || 'Sheet Music Direct' : 'Sheet Music Direct',
      canGoBack: wc ? wc.navigationHistory.canGoBack() : false,
      canGoForward: wc ? wc.navigationHistory.canGoForward() : false,
      hasSessionCookies: cookies.some((c) =>
        /auth|session|token|identity|pass|\.aspnet/i.test(c.name),
      ) || cookies.length > 3,
    }
  }

  function ensureStoreView() {
    if (storeView) return storeView
    const smdSession = session.fromPartition(SMD_PARTITION)

    if (!storeDownloadHooked) {
      storeDownloadHooked = true
      smdSession.on('will-download', (_event, item) => {
        const rawName = item.getFilename() || 'SheetMusicDirect_Download.pdf'
        const ext = path.extname(rawName).slice(1).toLowerCase()
        if (!SCORE_EXTENSIONS.includes(ext)) return

        const { scoresDir } = getUserDataPaths()
        const tmpPath = path.join(scoresDir, `dl-${Date.now()}-${path.basename(rawName)}`)
        item.setSavePath(tmpPath)

        item.once('done', (_doneEvt, state) => {
          if (state === 'completed' && fs.existsSync(tmpPath)) {
            try {
              const data = new Uint8Array(fs.readFileSync(tmpPath))
              fs.unlinkSync(tmpPath)
              mainWindow?.webContents.send('store:downloadedFile', {
                name: rawName,
                path: tmpPath,
                ext,
                data,
              })
            } catch (err) {
              console.error('Failed capturing Sheet Music Direct download:', err)
            }
          }
        })
      })
    }

    storeView = new WebContentsView({
      webPreferences: {
        partition: SMD_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })

    const emitStatus = async () => {
      try {
        const status = await getStoreStatusPayload()
        mainWindow?.webContents.send('store:status', status)
      } catch {
        // ignore if closing
      }
    }

    storeView.webContents.on('did-navigate', () => void emitStatus())
    storeView.webContents.on('did-navigate-in-page', () => void emitStatus())
    storeView.webContents.on('page-title-updated', () => void emitStatus())
    storeView.webContents.on('did-finish-load', () => void emitStatus())

    storeView.webContents.setWindowOpenHandler(({ url }) => {
      if (url.includes('sheetmusicdirect.com') || url.includes('halleonard.com')) {
        void storeView?.webContents.loadURL(url)
      } else {
        void shell.openExternal(url)
      }
      return { action: 'deny' }
    })

    return storeView
  }

  ipcMain.handle('store:attach', async (_evt, bounds: Electron.Rectangle, url?: string) => {
    if (!mainWindow) return getStoreStatusPayload()
    const view = ensureStoreView()
    if (!storeViewAttached) {
      mainWindow.contentView.addChildView(view)
      storeViewAttached = true
    }
    view.setBounds({
      x: Math.round(bounds.x),
      y: Math.round(bounds.y),
      width: Math.max(100, Math.round(bounds.width)),
      height: Math.max(100, Math.round(bounds.height)),
    })
    const currentUrl = view.webContents.getURL()
    if (url && url !== currentUrl) {
      await view.webContents.loadURL(url)
    } else if (!currentUrl) {
      await view.webContents.loadURL(SMD_HOME_URL)
    }
    return getStoreStatusPayload()
  })

  ipcMain.handle('store:setBounds', async (_evt, bounds: Electron.Rectangle) => {
    if (!storeView || !storeViewAttached) return
    storeView.setBounds({
      x: Math.round(bounds.x),
      y: Math.round(bounds.y),
      width: Math.max(100, Math.round(bounds.width)),
      height: Math.max(100, Math.round(bounds.height)),
    })
  })

  ipcMain.handle('store:detach', async () => {
    if (mainWindow && storeView && storeViewAttached) {
      mainWindow.contentView.removeChildView(storeView)
      storeViewAttached = false
    }
  })

  ipcMain.handle('store:navigate', async (_evt, url: string) => {
    const view = ensureStoreView()
    await view.webContents.loadURL(url)
  })

  ipcMain.handle('store:goBack', async () => {
    if (storeView?.webContents.navigationHistory.canGoBack()) {
      storeView.webContents.navigationHistory.goBack()
    }
  })

  ipcMain.handle('store:goForward', async () => {
    if (storeView?.webContents.navigationHistory.canGoForward()) {
      storeView.webContents.navigationHistory.goForward()
    }
  })

  ipcMain.handle('store:reload', async () => {
    storeView?.webContents.reload()
  })

  ipcMain.handle('store:getStatus', async () => getStoreStatusPayload())

  ipcMain.handle('store:signOut', async () => {
    const smdSession = session.fromPartition(SMD_PARTITION)
    await smdSession.clearStorageData()
    await storeView?.webContents.loadURL('https://www.sheetmusicdirect.com/en-US/Account/Login')
  })
}
