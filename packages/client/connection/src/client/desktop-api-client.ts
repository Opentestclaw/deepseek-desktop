/** Electron ApiProxy carrier over the preload bridge. */

import {
  RpcId,
  serverRequestSchema,
  serverResponseSchema,
  type ApiProxy,
  type ClientRequest,
  type HostFrame,
  type MuxFrame,
  type RpcRequest,
  type ServerRequest,
} from '@deepseek-ai/dsh-host-apiproxy/api'
import { hostFrameSchema, muxFrameSchema } from '@deepseek-ai/dsh-host-apiproxy/api/events.schema'
import { AbstractApiClient } from './api.ts'
import type { ClientConnectionRpc } from '../rpc.ts'
import type { DesktopBridge } from './desktop-bridge.ts'
import { randomUuid } from './random-uuid.ts'

type StreamItem<F> = { kind: 'frame'; envelope: RpcRequest<F> } | { kind: 'end' }

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new Error('This operation was aborted')
}

async function bridgeCall<T>(
  call: () => Promise<T>,
  signal: AbortSignal | null | undefined,
  cancel: () => void,
): Promise<T> {
  if (signal === undefined || signal === null) return call()
  if (signal.aborted) {
    cancel()
    throw abortError(signal)
  }
  return new Promise<T>((resolve, reject) => {
    const abort = (): void => {
      cancel()
      reject(abortError(signal))
    }
    signal.addEventListener('abort', abort, { once: true })
    call().then(resolve, reject).finally(() => { signal.removeEventListener('abort', abort) })
  })
}

/** ApiProxy client whose physical calls and notifications use Electron IPC. */
export class DesktopApiClient extends AbstractApiClient {
  constructor(private readonly bridge: DesktopBridge) {
    super()
  }

  protected async doFetch(input: URL, init?: RequestInit): Promise<Response> {
    if (init?.method !== 'POST' || typeof init.body !== 'string') return new Response('not found', { status: 404 })
    const body = JSON.parse(init.body) as unknown
    if (input.pathname === '/api/respond') {
      const response = body as Parameters<DesktopBridge['api']['respond']>[0]
      return Response.json(await bridgeCall(
        () => this.bridge.api.respond(response),
        init.signal,
        () => { this.bridge.api.cancel(response.rpcId) },
      ))
    }
    if (!input.pathname.startsWith('/api/')) return new Response('not found', { status: 404 })
    const method = input.pathname.slice('/api/'.length)
    const request = body as ClientRequest
    const response = await bridgeCall(
      () => method === 'host.pickDirectory'
        ? this.bridge.native.pickDirectory(request)
        : method === 'host.openPath'
          ? this.bridge.native.openPath(request)
          : this.bridge.api.invoke(method, request),
      init.signal,
      () => { this.bridge.api.cancel(request.rpcId) },
    )
    return Response.json(response)
  }

  protected override openMux(
    _payload: Parameters<ApiProxy['events']['mux']>[0]['payload'],
    signal: AbortSignal,
    onOpen?: () => void,
  ): AsyncIterable<RpcRequest<MuxFrame>> {
    return this.readNotifications(signal, listener => this.bridge.events.subscribeMux(listener), muxFrameSchema, onOpen)
  }

  protected override openHost(
    _payload: Parameters<ApiProxy['events']['host']>[0]['payload'],
    signal: AbortSignal,
    onOpen?: () => void,
  ): AsyncIterable<RpcRequest<HostFrame>> {
    return this.readNotifications(signal, listener => this.bridge.events.subscribeHost(listener), hostFrameSchema, onOpen)
  }

  private async *readNotifications<F extends MuxFrame | HostFrame>(
    signal: AbortSignal,
    subscribe: (listener: (message: ServerRequest) => void) => () => void,
    frameSchema: { parse(value: unknown): F },
    onOpen?: () => void,
  ): AsyncGenerator<RpcRequest<F>> {
    const inbox: StreamItem<F>[] = []
    let wake: (() => void) | undefined
    const enqueue = (item: StreamItem<F>): void => {
      inbox.push(item)
      wake?.()
      wake = undefined
    }
    const unsubscribe = subscribe((value) => {
      try {
        const full = serverRequestSchema.parse(value)
        const frame = frameSchema.parse(full.payload)
        this.onEnvelope(full)
        enqueue({ kind: 'frame', envelope: { rpcId: full.rpcId, payload: frame } })
      } catch (error) {
        console.error('[client-connection] dropping malformed Electron event:', error)
      }
    })
    const abort = (): void => { enqueue({ kind: 'end' }) }
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) abort()
    onOpen?.()
    try {
      while (true) {
        while (inbox.length > 0) {
          const item = inbox.shift() as StreamItem<F>
          if (item.kind === 'end') return
          yield item.envelope
        }
        await new Promise<void>((resolve) => { wake = resolve })
      }
    } finally {
      signal.removeEventListener('abort', abort)
      unsubscribe()
    }
  }
}

/**
 * Build generic Connection RPC over the same preload bridge.
 * @param bridge - fixed Electron preload operations.
 * @returns Connection RPC client sharing the desktop process carrier.
 */
export function createDesktopConnectionRpc(bridge: DesktopBridge): ClientConnectionRpc {
  return {
    async call(channel, endpoint, payload, signal) {
      const rpcId = RpcId(randomUuid())
      const request: ClientRequest = { type: 'client-request', rpcId, method: endpoint, payload }
      const full = serverResponseSchema.parse(await bridgeCall(
        () => bridge.rpc.call({ channel, endpoint, request }),
        signal,
        () => { bridge.api.cancel(rpcId) },
      ))
      if (full.rpcId !== rpcId) throw new Error(`rpcId mismatch for ${endpoint}: sent ${rpcId}, got ${full.rpcId}`)
      return full.result
    },
  }
}
