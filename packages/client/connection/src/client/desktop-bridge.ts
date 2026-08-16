/** Narrow preload contract consumed by the Electron connection carrier. */

import type {
  ClientRequest,
  ClientResponse,
  RpcReceipt,
  ServerRequest,
  ServerResponse,
} from './api.ts'

/** Generic Connection call passed through Electron Main. */
export interface DesktopConnectionCall {
  readonly channel: string
  readonly endpoint: string
  readonly request: ClientRequest
}

/** Only the privileged operations exposed by Electron preload. */
export interface DesktopBridge {
  readonly api: {
    invoke(method: string, request: ClientRequest): Promise<ServerResponse>
    respond(response: ClientResponse): Promise<RpcReceipt>
    cancel(rpcId: string): void
  }
  readonly rpc: {
    call(params: DesktopConnectionCall): Promise<ServerResponse>
  }
  readonly events: {
    subscribeMux(listener: (message: ServerRequest) => void): () => void
    subscribeHost(listener: (message: ServerRequest) => void): () => void
  }
  readonly native: {
    pickDirectory(request: ClientRequest): Promise<ServerResponse>
    openPath(request: ClientRequest): Promise<ServerResponse>
  }
  readonly window: {
    minimize(): void
    toggleMaximize(): void
    close(): void
  }
}

declare global {
  /** Electron preload publishes this single frozen bridge. */
  var dshDesktop: DesktopBridge | undefined
}

/**
 * Read the preload bridge without assuming a DOM Window global.
 * @returns the Electron bridge when preload installed it.
 */
export function desktopBridge(): DesktopBridge | undefined {
  return globalThis.dshDesktop
}
