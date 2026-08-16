/** Electron Main: secure BrowserWindow, native actions, and dsh supervision. */

import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import {
  serverResponseSchema,
  type ClientRequest,
  type RpcError,
  type ServerResponse,
} from '@deepseek-ai/dsh-host-apiproxy/api'
import { rpcReceiptSchema } from '@deepseek-ai/dsh-host-apiproxy/api/rpc.schema'
import { hostOpenPathRequestSchema } from '@deepseek-ai/dsh-host-apiproxy/api/host.schema'
import { IPC } from './shared/ipc.ts'
import { HarnessSupervisor, disconnectEnvelope } from './main/jsonrpc-child.ts'
import {
  isTrustedIpcSender,
  parseApiInvocation,
  parseApiResponse,
  parseCancelToken,
  parseConnectionCall,
  parseNativeRequest,
} from './main/ipc-validation.ts'

const rendererUrl = requiredEnvironment('DSH_ELECTRON_RENDERER_URL')
const rendererOrigin = new URL(rendererUrl).origin
const supervisor = new HarnessSupervisor({
  nodePath: requiredEnvironment('DSH_ELECTRON_NODE'),
  repositoryRoot: requiredEnvironment('DSH_REPOSITORY_ROOT'),
})
let window: BrowserWindow | undefined
let quitting = false

function requiredEnvironment(name: string): string {
  const value = process.env[name]
  if (value === undefined || value === '') throw new Error(`electron: missing ${name}`)
  return value
}

function isTrustedSender(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
  return window !== undefined && isTrustedIpcSender({
    sender: event.sender,
    expectedSender: window.webContents,
    senderFrame: event.senderFrame,
    mainFrame: event.sender.mainFrame,
    senderFrameUrl: event.senderFrame?.url,
    rendererOrigin,
  })
}

function assertSender(event: IpcMainEvent | IpcMainInvokeEvent): void {
  if (!isTrustedSender(event)) throw new Error('electron: IPC sender or origin is not trusted')
}

function response(request: ClientRequest, result: ServerResponse['result']): ServerResponse {
  return { type: 'server-response', rpcId: request.rpcId, result }
}

function internalError(request: ClientRequest, message: string): ServerResponse {
  const error: RpcError = { code: 'internal', message, details: {} }
  return response(request, { ok: false, error })
}

function registerIpc(): void {
  ipcMain.handle(IPC.apiInvoke, async (event, method: unknown, value: unknown) => {
    assertSender(event)
    const request = parseApiInvocation(method, value)
    return serverResponseSchema.parse(await supervisor.request(request.method, request, request.rpcId))
  })
  ipcMain.handle(IPC.apiRespond, async (event, value: unknown) => {
    assertSender(event)
    const request = parseApiResponse(value)
    return rpcReceiptSchema.parse(await supervisor.request('api.respond', request, request.rpcId))
  })
  ipcMain.on(IPC.apiCancel, (event, value: unknown) => {
    const token = parseCancelToken(value)
    if (!isTrustedSender(event) || token === undefined) return
    supervisor.cancel(token)
  })
  ipcMain.handle(IPC.rpcCall, async (event, value: unknown) => {
    assertSender(event)
    const call = parseConnectionCall(value)
    return serverResponseSchema.parse(await supervisor.request('connection.call', call, call.request.rpcId))
  })
  ipcMain.handle(IPC.nativePickDirectory, async (event, value: unknown) => {
    assertSender(event)
    const request = parseNativeRequest(value, 'host.pickDirectory')
    const result = await dialog.showOpenDialog(window as BrowserWindow, {
      properties: ['openDirectory', 'createDirectory'],
    })
    return response(request, { ok: true, value: { path: result.canceled ? null : result.filePaths[0] ?? null } })
  })
  ipcMain.handle(IPC.nativeOpenPath, async (event, value: unknown) => {
    assertSender(event)
    const request = parseNativeRequest(value, 'host.openPath')
    const payload = hostOpenPathRequestSchema.parse(request.payload)
    const failure = await shell.openPath(payload.path)
    return failure === '' ? response(request, { ok: true, value: { opened: true } }) : internalError(request, failure)
  })
  ipcMain.on(IPC.windowMinimize, (event) => { if (isTrustedSender(event)) window?.minimize() })
  ipcMain.on(IPC.windowToggleMaximize, (event) => {
    if (!isTrustedSender(event) || window === undefined) return
    if (window.isMaximized()) window.unmaximize()
    else window.maximize()
  })
  ipcMain.on(IPC.windowClose, (event) => { if (isTrustedSender(event)) window?.close() })
}

function createWindow(): BrowserWindow {
  const created = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 640,
    title: 'DeepSeek Harness',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: join(fileURLToPath(new URL('.', import.meta.url)), 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
    },
  })
  created.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalUrl(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  created.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin === rendererOrigin) return
    event.preventDefault()
    if (isExternalUrl(url)) void shell.openExternal(url)
  })
  void created.loadURL(rendererUrl)
  created.on('closed', () => { window = undefined })
  return created
}

function isExternalUrl(value: string): boolean {
  try {
    const protocol = new URL(value).protocol
    return protocol === 'https:' || protocol === 'http:'
  } catch {
    return false
  }
}

supervisor.on('events.mux', (message) => { window?.webContents.send(IPC.eventMux, message) })
supervisor.on('events.host', (message) => { window?.webContents.send(IPC.eventHost, message) })
supervisor.on('failed', (error: Error) => {
  const message = disconnectEnvelope(error)
  window?.webContents.send(IPC.eventMux, message)
  window?.webContents.send(IPC.eventHost, message)
})

void app.whenReady().then(() => {
  registerIpc()
  window = createWindow()
  supervisor.start()
})

app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) window = createWindow() })
app.on('window-all-closed', () => { app.quit() })
app.on('before-quit', (event) => {
  if (quitting) return
  quitting = true
  event.preventDefault()
  void supervisor.stop().finally(() => { app.quit() })
})
