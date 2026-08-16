import { describe, expect, it, vi } from 'vitest'
import { RpcId, type ServerRequest, type ServerResponse } from '../src/client/api.ts'
import { DesktopApiClient, createDesktopConnectionRpc } from '../src/client/desktop-api-client.ts'
import type { DesktopBridge } from '../src/client/desktop-bridge.ts'

interface BridgeHarness {
  readonly bridge: DesktopBridge
  readonly invoke: ReturnType<typeof vi.fn<DesktopBridge['api']['invoke']>>
  readonly respond: ReturnType<typeof vi.fn<DesktopBridge['api']['respond']>>
  readonly cancel: ReturnType<typeof vi.fn<DesktopBridge['api']['cancel']>>
  readonly rpc: ReturnType<typeof vi.fn<DesktopBridge['rpc']['call']>>
  emitMux(message: ServerRequest): void
  emitHost(message: ServerRequest): void
}

function harness(): BridgeHarness {
  const mux = new Set<(message: ServerRequest) => void>()
  const host = new Set<(message: ServerRequest) => void>()
  const invoke = vi.fn<DesktopBridge['api']['invoke']>(async (_method, request) => ({
    type: 'server-response',
    rpcId: request.rpcId,
    result: {
      ok: true,
      value: { version: 'desktop', cwd: '/workspace', attachedSessions: 0, canOpenPath: true },
    },
  }))
  const respond = vi.fn<DesktopBridge['api']['respond']>(async () => ({ accepted: true }))
  const cancel = vi.fn<DesktopBridge['api']['cancel']>()
  const rpc = vi.fn<DesktopBridge['rpc']['call']>(async ({ request }) => ({
    type: 'server-response', rpcId: request.rpcId, result: { ok: true, value: request.payload },
  }))
  const bridge: DesktopBridge = {
    api: { invoke, respond, cancel },
    rpc: { call: rpc },
    events: {
      subscribeMux(listener) { mux.add(listener); return () => { mux.delete(listener) } },
      subscribeHost(listener) { host.add(listener); return () => { host.delete(listener) } },
    },
    native: {
      pickDirectory: async request => ({
        type: 'server-response', rpcId: request.rpcId, result: { ok: true, value: { path: '/picked' } },
      }),
      openPath: async request => ({
        type: 'server-response', rpcId: request.rpcId, result: { ok: true, value: { opened: true } },
      }),
    },
    window: { minimize() {}, toggleMaximize() {}, close() {} },
  }
  return {
    bridge,
    invoke,
    respond,
    cancel,
    rpc,
    emitMux(message) { for (const listener of mux) listener(message) },
    emitHost(message) { for (const listener of host) listener(message) },
  }
}

describe('Electron client carrier', () => {
  it('uses the preload bridge for unary ApiProxy calls and native methods', async () => {
    const face = harness()
    const client = new DesktopApiClient(face.bridge)
    expect((await client.host.describe({})).result).toMatchObject({ ok: true, value: { version: 'desktop' } })
    expect(face.invoke).toHaveBeenCalledWith('host.describe', expect.objectContaining({ method: 'host.describe' }))
    expect((await client.host.pickDirectory({})).result).toEqual({ ok: true, value: { path: '/picked' } })
    expect(face.invoke).toHaveBeenCalledTimes(1)
    expect((await client.host.openPath({ path: '/workspace/file' })).result).toEqual({ ok: true, value: { opened: true } })
  })

  it('carries ClientResponse receipts through the dedicated bridge operation', async () => {
    const face = harness()
    const client = new DesktopApiClient(face.bridge)
    const response = { type: 'client-response' as const, rpcId: RpcId('answer'), result: { ok: true as const, value: {} } }
    await expect(client.respond(response)).resolves.toEqual({ accepted: true })
    expect(face.respond).toHaveBeenCalledWith(response)
  })

  it('rejects promptly on abort and propagates the request id to Main', async () => {
    const face = harness()
    face.invoke.mockImplementation(() => new Promise<ServerResponse>(() => {}))
    const client = new DesktopApiClient(face.bridge)
    const abort = new AbortController()
    const pending = client.host.describe({}, abort.signal)
    await vi.waitFor(() => { expect(face.invoke).toHaveBeenCalledOnce() })
    const request = face.invoke.mock.calls[0]?.[1]
    abort.abort(new Error('test abort'))
    await expect(pending).rejects.toThrow('test abort')
    expect(face.cancel).toHaveBeenCalledWith(request?.rpcId)
  })

  it('turns both preload event channels into the shared async stream contract', async () => {
    const face = harness()
    const client = new DesktopApiClient(face.bridge)
    const muxAbort = new AbortController()
    const hostAbort = new AbortController()
    const muxOpen = vi.fn()
    const hostOpen = vi.fn()
    const mux = client.events.mux({}, muxAbort.signal, muxOpen)[Symbol.asyncIterator]()
    const host = client.events.host({}, hostAbort.signal, hostOpen)[Symbol.asyncIterator]()
    const muxNext = mux.next()
    const hostNext = host.next()
    expect(muxOpen).toHaveBeenCalledOnce()
    expect(hostOpen).toHaveBeenCalledOnce()
    face.emitMux({
      type: 'server-request', rpcId: RpcId('mux'), method: 'session/subscribed',
      payload: { type: 'session/subscribed', sessionId: 'session-1', lastSeq: -1 },
    })
    face.emitHost({
      type: 'server-request', rpcId: RpcId('host'), method: 'host/session-removed',
      payload: { type: 'host/session-removed', sessionId: 'session-1' },
    })
    await expect(muxNext).resolves.toMatchObject({ value: { payload: { type: 'session/subscribed' } } })
    await expect(hostNext).resolves.toMatchObject({ value: { payload: { type: 'host/session-removed' } } })
    muxAbort.abort()
    hostAbort.abort()
    await mux.return?.()
    await host.return?.()
  })

  it('uses the same cancellation and response envelope rules for Connection RPC', async () => {
    const face = harness()
    const rpc = createDesktopConnectionRpc(face.bridge)
    await expect(rpc.call('/api', 'goals/create', { title: 'goal' })).resolves.toEqual({
      ok: true, value: { title: 'goal' },
    })
    expect(face.rpc).toHaveBeenCalledOnce()
    expect(face.rpc.mock.calls[0]?.[0]).toMatchObject({
      channel: '/api', endpoint: 'goals/create', request: { method: 'goals/create' },
    })

    face.rpc.mockImplementation(() => new Promise<ServerResponse>(() => {}))
    const abort = new AbortController()
    const pending = rpc.call('/api', 'goals/create', {}, abort.signal)
    await vi.waitFor(() => { expect(face.rpc).toHaveBeenCalledTimes(2) })
    abort.abort()
    await expect(pending).rejects.toThrow(/aborted/i)
    expect(face.cancel).toHaveBeenCalledOnce()
  })
})
