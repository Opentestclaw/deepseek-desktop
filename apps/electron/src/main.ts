/** Electron Main entry for the official local Harness Web surface. */

import { app, BrowserWindow, dialog, session, shell } from 'electron'
import { BackendSupervisor } from './main/backend.ts'
import { isTrustedBackendUrl, resolveBackendCommand } from './main/runtime.ts'

let window: BrowserWindow | undefined
let backendUrl: string | undefined
let quitting = false

const backend = new BackendSupervisor(resolveBackendCommand({
  environment: process.env,
  homePath: app.getPath('home'),
  isPackaged: app.isPackaged,
  resourcesPath: process.resourcesPath,
}), {
  onUnexpectedExit: (message) => {
    if (quitting) return
    dialog.showErrorBox('DeepSeek Harness stopped', message)
    app.quit()
  },
})

function externalHttpUrl(value: string): boolean {
  try {
    const protocol = new URL(value).protocol
    return protocol === 'https:' || protocol === 'http:'
  } catch {
    return false
  }
}

function createWindow(url: string): BrowserWindow {
  const created = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 640,
    title: 'DeepSeek Harness',
    backgroundColor: '#f7f8fa',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
    },
  })
  created.webContents.setWindowOpenHandler(({ url: requested }) => {
    if (externalHttpUrl(requested) && !isTrustedBackendUrl(requested, url)) void shell.openExternal(requested)
    return { action: 'deny' }
  })
  created.webContents.on('will-navigate', (event, requested) => {
    if (isTrustedBackendUrl(requested, url)) return
    event.preventDefault()
    if (externalHttpUrl(requested)) void shell.openExternal(requested)
  })
  created.on('closed', () => {
    if (window === created) window = undefined
  })
  void created.loadURL(url)
  return created
}

void app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => { callback(false) })
  try {
    backendUrl = await backend.start()
    window = createWindow(backendUrl)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    dialog.showErrorBox('DeepSeek Harness could not start', message)
    app.quit()
  }
})

app.on('activate', () => {
  if (window === undefined && backendUrl !== undefined) window = createWindow(backendUrl)
})
app.on('window-all-closed', () => { app.quit() })
app.on('before-quit', (event) => {
  if (quitting) return
  quitting = true
  event.preventDefault()
  void backend.stop().finally(() => { app.exit(0) })
})
