/** Sandboxed preload exposing fixed, typed operations to the Renderer. */

import { contextBridge, ipcRenderer } from 'electron'
import type {
  ClientRequest,
  ClientResponse,
  RpcReceipt,
  ServerRequest,
  ServerResponse,
} from '@deepseek-ai/dsh-host-apiproxy/api'
import type { ConnectionCallParams } from '@deepseek-ai/dsh-host-stdio-jsonrpc/protocol'
import { IPC } from './shared/ipc.ts'

function subscribe(channel: typeof IPC.eventMux | typeof IPC.eventHost, listener: (message: ServerRequest) => void): () => void {
  if (typeof listener !== 'function') throw new TypeError('electron: event listener must be a function')
  const wrapped = (_event: Electron.IpcRendererEvent, message: ServerRequest): void => { listener(message) }
  ipcRenderer.on(channel, wrapped)
  return () => { ipcRenderer.removeListener(channel, wrapped) }
}

const bridge = Object.freeze({
  api: Object.freeze({
    invoke: (method: string, request: ClientRequest): Promise<ServerResponse> =>
      ipcRenderer.invoke(IPC.apiInvoke, method, request) as Promise<ServerResponse>,
    respond: (response: ClientResponse): Promise<RpcReceipt> =>
      ipcRenderer.invoke(IPC.apiRespond, response) as Promise<RpcReceipt>,
    cancel: (rpcId: string): void => { ipcRenderer.send(IPC.apiCancel, rpcId) },
  }),
  rpc: Object.freeze({
    call: (params: ConnectionCallParams): Promise<ServerResponse> =>
      ipcRenderer.invoke(IPC.rpcCall, params) as Promise<ServerResponse>,
  }),
  events: Object.freeze({
    subscribeMux: (listener: (message: ServerRequest) => void): (() => void) => subscribe(IPC.eventMux, listener),
    subscribeHost: (listener: (message: ServerRequest) => void): (() => void) => subscribe(IPC.eventHost, listener),
  }),
  native: Object.freeze({
    pickDirectory: (request: ClientRequest): Promise<ServerResponse> =>
      ipcRenderer.invoke(IPC.nativePickDirectory, request) as Promise<ServerResponse>,
    openPath: (request: ClientRequest): Promise<ServerResponse> =>
      ipcRenderer.invoke(IPC.nativeOpenPath, request) as Promise<ServerResponse>,
  }),
  window: Object.freeze({
    minimize: (): void => { ipcRenderer.send(IPC.windowMinimize) },
    toggleMaximize: (): void => { ipcRenderer.send(IPC.windowToggleMaximize) },
    close: (): void => { ipcRenderer.send(IPC.windowClose) },
  }),
})

contextBridge.exposeInMainWorld('dshDesktop', bridge)
