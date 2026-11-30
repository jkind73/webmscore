import { contextBridge, ipcRenderer } from 'electron'

export interface OpenFileResult {
  name: string
  path: string
  ext: string
  data: Uint8Array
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
