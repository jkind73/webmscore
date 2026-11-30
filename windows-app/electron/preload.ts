import { contextBridge, ipcRenderer } from 'electron'

export interface OpenFileResult {
  name: string
  path: string
  ext: string
  data: Uint8Array
}

export interface StoreStatus {
  url: string
  title: string
  canGoBack: boolean
  canGoForward: boolean
  hasSessionCookies: boolean
}

export interface StoreBounds {
  x: number
  y: number
  width: number
  height: number
}

export interface DesktopAPI {
  isElectron: true
  platform: string
  getAppVersion: () => Promise<string>
  openScoreDialog: () => Promise<OpenFileResult[]>
  pickFolderDialog: () => Promise<string | null>
  scanFolderForScores: (folderPath: string) => Promise<{ name: string; path: string; ext: string; size: number }[]>
  readFileByPath: (filePath: string) => Promise<Uint8Array>
  saveExportFile: (defaultName: string, filters: { name: string; extensions: string[] }[], data: Uint8Array) => Promise<string | null>
  readSoundFont: (fileName?: string) => Promise<Uint8Array | null>
  readDemoFile: (fileName: string) => Promise<Uint8Array | null>
  fetchRemoteUrl: (url: string) => Promise<{ ok: boolean; status: number; fileName?: string; data?: Uint8Array; error?: string }>
  loadLibraryState: () => Promise<string | null>
  saveLibraryState: (json: string) => Promise<void>
  saveOfflineScore: (id: string, ext: string, data: Uint8Array) => Promise<void>
  readOfflineScore: (id: string, ext: string) => Promise<Uint8Array | null>
  deleteOfflineScore: (id: string, ext: string) => Promise<void>
  setPerformanceMode: (enabled: boolean) => Promise<void>
  setTitleBarTheme: (dark: boolean) => Promise<void>
  printCurrentView: () => Promise<boolean>
  detectCloudFolders: () => Promise<{ provider: string; path: string }[]>
  storeAttach: (bounds: StoreBounds, url?: string) => Promise<StoreStatus>
  storeSetBounds: (bounds: StoreBounds) => Promise<void>
  storeDetach: () => Promise<void>
  storeNavigate: (url: string) => Promise<void>
  storeGoBack: () => Promise<void>
  storeGoForward: () => Promise<void>
  storeReload: () => Promise<void>
  storeGetStatus: () => Promise<StoreStatus>
  storeSignOut: () => Promise<void>
  onStoreStatus: (cb: (status: StoreStatus) => void) => () => void
  onStoreDownloadedFile: (cb: (file: OpenFileResult) => void) => () => void
  onMenuCommand: (cb: (command: string, payload?: unknown) => void) => () => void
  onExternalFileOpen: (cb: (file: OpenFileResult) => void) => () => void
}

const api: DesktopAPI = {
  isElectron: true,
  platform: process.platform,
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  openScoreDialog: () => ipcRenderer.invoke('dialog:openScores'),
  pickFolderDialog: () => ipcRenderer.invoke('dialog:pickFolder'),
  scanFolderForScores: (folderPath) => ipcRenderer.invoke('fs:scanFolder', folderPath),
  readFileByPath: (filePath) => ipcRenderer.invoke('fs:readFile', filePath),
  saveExportFile: (defaultName, filters, data) => ipcRenderer.invoke('dialog:saveExport', defaultName, filters, data),
  readSoundFont: (fileName) => ipcRenderer.invoke('assets:readSoundFont', fileName),
  readDemoFile: (fileName) => ipcRenderer.invoke('assets:readDemoFile', fileName),
  fetchRemoteUrl: (url) => ipcRenderer.invoke('net:fetchUrl', url),
  loadLibraryState: () => ipcRenderer.invoke('storage:loadLibrary'),
  saveLibraryState: (json) => ipcRenderer.invoke('storage:saveLibrary', json),
  saveOfflineScore: (id, ext, data) => ipcRenderer.invoke('storage:saveScoreFile', id, ext, data),
  readOfflineScore: (id, ext) => ipcRenderer.invoke('storage:readScoreFile', id, ext),
  deleteOfflineScore: (id, ext) => ipcRenderer.invoke('storage:deleteScoreFile', id, ext),
  setPerformanceMode: (enabled) => ipcRenderer.invoke('window:setPerformanceMode', enabled),
  setTitleBarTheme: (dark) => ipcRenderer.invoke('window:setTitleBarTheme', dark),
  printCurrentView: () => ipcRenderer.invoke('window:print'),
  detectCloudFolders: () => ipcRenderer.invoke('fs:detectCloudFolders'),
  storeAttach: (bounds, url) => ipcRenderer.invoke('store:attach', bounds, url),
  storeSetBounds: (bounds) => ipcRenderer.invoke('store:setBounds', bounds),
  storeDetach: () => ipcRenderer.invoke('store:detach'),
  storeNavigate: (url) => ipcRenderer.invoke('store:navigate', url),
  storeGoBack: () => ipcRenderer.invoke('store:goBack'),
  storeGoForward: () => ipcRenderer.invoke('store:goForward'),
  storeReload: () => ipcRenderer.invoke('store:reload'),
  storeGetStatus: () => ipcRenderer.invoke('store:getStatus'),
  storeSignOut: () => ipcRenderer.invoke('store:signOut'),
  onStoreStatus: (cb) => {
    const handler = (_evt: Electron.IpcRendererEvent, status: StoreStatus) => cb(status)
    ipcRenderer.on('store:status', handler)
    return () => ipcRenderer.removeListener('store:status', handler)
  },
  onStoreDownloadedFile: (cb) => {
    const handler = (_evt: Electron.IpcRendererEvent, file: OpenFileResult) => cb(file)
    ipcRenderer.on('store:downloadedFile', handler)
    return () => ipcRenderer.removeListener('store:downloadedFile', handler)
  },
  onMenuCommand: (cb) => {
    const handler = (_evt: Electron.IpcRendererEvent, command: string, payload?: unknown) => cb(command, payload)
    ipcRenderer.on('menu:command', handler)
    return () => ipcRenderer.removeListener('menu:command', handler)
  },
  onExternalFileOpen: (cb) => {
    const handler = (_evt: Electron.IpcRendererEvent, file: OpenFileResult) => cb(file)
    ipcRenderer.on('app:openExternalFile', handler)
    return () => ipcRenderer.removeListener('app:openExternalFile', handler)
  },
}

contextBridge.exposeInMainWorld('desktopAPI', api)
