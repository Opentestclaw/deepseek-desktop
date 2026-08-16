import { PassThrough } from 'node:stream'
import { Context } from '@deepseek-ai/cordis'
import { provideCmdline } from '@deepseek-ai/dsh-cmdline'
import { HostConnectionService } from '@deepseek-ai/dsh-client-connection'
import {
  RPC_METHODS,
  RpcId,
  type ApiProxy,
  type HostFrame,
  type MuxFrame,
  type RequestPayload,
  type RpcRequest,
} from '@deepseek-ai/dsh-host-apiproxy/api'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StdioJsonRpcServer } from '../src/server.ts'

interface Harness {
  readonly ctx: Context
  readonly input: PassThrough
  readonly server: StdioJsonRpcServer
  readonly exit: ReturnType<typeof vi.fn<(code: number) => void>>
  readonly diagnostic: ReturnType<typeof vi.fn<(line: string) => void>>
  next(predicate?: (frame: Record<string, unknown>) => boolean): Promise<Record<string, unknown>>
  send(frame: unknown): void
}

const running: StdioJsonRpcServer[] = []

afterEach(async () => {
  await Promise.all(running.splice(0).map(server => server.close()))
})

async function * stream<F>(frame: F | undefined, signal: AbortSignal): AsyncGenerator<RpcRequest<F>> {
  if (frame !== undefined) yield { rpcId: RpcId('event'), payload: frame }
  if (!signal.aborted) {
    await new Promise<void>((resolve) => {
      signal.addEventListener('abort', () => { resolve() }, { once: true })
    })
  }
}

function fakeApi(options: { events?: boolean } = {}): ApiProxy {
  const mux: MuxFrame | undefined = options.events === true
    ? { type: 'session/subscribed', sessionId: 'session-1' as never, lastSeq: -1 }
    : undefined
  const host: HostFrame | undefined = options.events === true
    ? { type: 'host/session-removed', sessionId: 'session-1' as never }
    : undefined
  return {
    sessions: {
      list: (request: RpcRequest<RequestPayload<'session.list'>>) => Promise.resolve({
        rpcId: request.rpcId,
        result: { ok: false, error: { code: 'internal', message: 'business failure', details: {} } },
      }),
      async search(request: RpcRequest<RequestPayload<'session.search'>>, signal: AbortSignal) {
        if (!signal.aborted) {
          await new Promise<void>((resolve) => {
            signal.addEventListener('abort', () => { resolve() }, { once: true })
          })
        }
        return {
          rpcId: request.rpcId,
          result: { ok: false, error: { code: 'cancelled', message: 'cancelled', details: {} } },
        }
      },
    },
    host: {
      describe: (request: RpcRequest<RequestPayload<'host.describe'>>) => Promise.resolve({
        rpcId: request.rpcId,
        result: { ok: true, value: { version: 'test', cwd: '/workspace', attachedSessions: 0, canOpenPath: true } },
      }),
    },
    events: {
      mux: (_request: RpcRequest<{}>, signal: AbortSignal) => stream(mux, signal),
      host: (_request: RpcRequest<{}>, signal: AbortSignal) => stream(host, signal),
    },
    respond: () => Promise.resolve({ accepted: true }),
  } as unknown as ApiProxy
}

function createHarness(
  api: ApiProxy = fakeApi(),
  limits: { maxFrameBytes?: number; maxQueuedBytes?: number } = {},
): Harness {
  const ctx = new Context()
  const exit = vi.fn<(code: number) => void>()
  provideCmdline(ctx, { args: [], exit })
  const connection = new HostConnectionService(ctx, [])
  connection.rpc.intercept(
    '/api',
    endpoint => endpoint === 'echo/run',
    async (_endpoint, payload) => ({ ok: true, value: payload }),
    { authority: 'loopback' },
  )
  connection.rpc.handle(
    '/rpc',
    async (_endpoint, payload) => ({ ok: true, value: payload }),
    { authority: 'trusted-host' },
  )
  const input = new PassThrough()
  const output = new PassThrough()
  const diagnostic = vi.fn<(line: string) => void>()
  const server = new StdioJsonRpcServer(ctx, api, connection, input, output, {
    maxFrameBytes: limits.maxFrameBytes ?? 1024 * 1024,
    maxQueuedBytes: limits.maxQueuedBytes ?? 1024 * 1024,
    serverVersion: 'test-server',
    writeDiagnostic: diagnostic,
  })
  running.push(server)
  const frames: Record<string, unknown>[] = []
  const listeners = new Set<() => void>()
  let buffer = ''
  output.setEncoding('utf8')
  output.on('data', (chunk: string) => {
    buffer += chunk
    let boundary = buffer.indexOf('\n')
    while (boundary >= 0) {
      const line = buffer.slice(0, boundary)
      buffer = buffer.slice(boundary + 1)
      if (line !== '') frames.push(JSON.parse(line) as Record<string, unknown>)
      boundary = buffer.indexOf('\n')
    }
    for (const listener of [...listeners]) listener()
  })
  server.start()
  return {
    ctx,
    input,
    server,
    exit,
    diagnostic,
    send(frame) { input.write(`${typeof frame === 'string' ? frame : JSON.stringify(frame)}\n`) },
    async next(predicate = () => true) {
      const take = (): Record<string, unknown> | undefined => {
        const index = frames.findIndex(predicate)
        if (index < 0) return undefined
        return frames.splice(index, 1)[0]
      }
      const existing = take()
      if (existing !== undefined) return existing
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          listeners.delete(wake)
          reject(new Error('timed out waiting for JSON-RPC frame'))
        }, 2_000)
        const wake = (): void => {
          const frame = take()
          if (frame === undefined) return
          clearTimeout(timer)
          listeners.delete(wake)
          resolve(frame)
        }
        listeners.add(wake)
      })
    },
  }
}

function initialize(harness: Harness, id: number = 1): Promise<Record<string, unknown>> {
  harness.send({
    jsonrpc: '2.0',
    id,
    method: 'initialize',
    params: { clientInfo: { name: 'test', version: '1' }, protocol: { min: 1, max: 1 } },
  })
  return harness.next(frame => frame.id === id)
}

describe('stdio desktop JSON-RPC carrier', () => {
  it('negotiates revision 1 and advertises every direct ApiProxy method', async () => {
    const harness = createHarness()
    const frame = await initialize(harness)
    expect(frame).toMatchObject({
      jsonrpc: '2.0',
      id: 1,
      result: {
        protocolVersion: 1,
        serverInfo: { version: 'test-server' },
        capabilities: { apiMethods: RPC_METHODS, eventStreams: ['mux', 'host'], genericRpc: true },
      },
    })
  })

  it('rejects incompatible versions and requires initialization', async () => {
    const harness = createHarness()
    harness.send({
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { clientInfo: { name: 'future', version: '2' }, protocol: { min: 2, max: 3 } },
    })
    expect(await harness.next(frame => frame.id === 1)).toMatchObject({ error: { code: -32001 } })
    harness.send({
      jsonrpc: '2.0', id: 2, method: 'host.describe',
      params: { type: 'client-request', rpcId: 'before-init', method: 'host.describe', payload: {} },
    })
    expect(await harness.next(frame => frame.id === 2)).toMatchObject({ error: { code: -32002 } })
  })

  it('carries direct methods while preserving ApiProxy business failures', async () => {
    const harness = createHarness()
    await initialize(harness)
    harness.send({
      jsonrpc: '2.0', id: 2, method: 'host.describe',
      params: { type: 'client-request', rpcId: 'describe', method: 'host.describe', payload: {} },
    })
    expect(await harness.next(frame => frame.id === 2)).toMatchObject({
      result: { type: 'server-response', rpcId: 'describe', result: { ok: true, value: { cwd: '/workspace' } } },
    })
    harness.send({
      jsonrpc: '2.0', id: 3, method: 'session.list',
      params: { type: 'client-request', rpcId: 'list', method: 'session.list', payload: {} },
    })
    expect(await harness.next(frame => frame.id === 3)).toMatchObject({
      result: { type: 'server-response', rpcId: 'list', result: { ok: false, error: { message: 'business failure' } } },
    })
  })

  it('rejects method/envelope mismatches and unknown methods as transport errors', async () => {
    const harness = createHarness()
    await initialize(harness)
    harness.send({
      jsonrpc: '2.0', id: 2, method: 'host.describe',
      params: { type: 'client-request', rpcId: 'wrong', method: 'session.list', payload: {} },
    })
    expect(await harness.next(frame => frame.id === 2)).toMatchObject({ error: { code: -32602 } })
    harness.send({ jsonrpc: '2.0', id: 3, method: 'desktop.fake', params: {} })
    expect(await harness.next(frame => frame.id === 3)).toMatchObject({ error: { code: -32601 } })
  })

  it('recognizes every RpcMethodMap entry through the shared method table', async () => {
    const harness = createHarness()
    await initialize(harness)
    for (const [index, method] of RPC_METHODS.entries()) {
      const id = index + 10
      harness.send({ jsonrpc: '2.0', id, method, params: {} })
      expect(await harness.next(frame => frame.id === id)).toMatchObject({ error: { code: -32602 } })
    }
  })

  it('carries responses and generic Connection RPC', async () => {
    const harness = createHarness()
    await initialize(harness)
    harness.send({
      jsonrpc: '2.0', id: 2, method: 'api.respond',
      params: { type: 'client-response', rpcId: 'answer', result: { ok: true, value: {} } },
    })
    expect(await harness.next(frame => frame.id === 2)).toMatchObject({ result: { accepted: true } })
    harness.send({
      jsonrpc: '2.0', id: 3, method: 'connection.call',
      params: {
        channel: '/api', endpoint: 'echo/run',
        request: { type: 'client-request', rpcId: 'remote', method: 'echo/run', payload: { value: 42 } },
      },
    })
    expect(await harness.next(frame => frame.id === 3)).toMatchObject({
      result: { type: 'server-response', rpcId: 'remote', result: { ok: true, value: { value: 42 } } },
    })
    harness.send({
      jsonrpc: '2.0', id: 4, method: 'connection.call',
      params: {
        channel: '/rpc', endpoint: 'custom/run',
        request: { type: 'client-request', rpcId: 'custom', method: 'custom/run', payload: { value: 7 } },
      },
    })
    expect(await harness.next(frame => frame.id === 4)).toMatchObject({
      result: { type: 'server-response', rpcId: 'custom', result: { ok: true, value: { value: 7 } } },
    })
  })

  it('propagates cancellation and rejects duplicate in-flight ids', async () => {
    const harness = createHarness()
    await initialize(harness)
    const request = {
      jsonrpc: '2.0', id: 9, method: 'session.search',
      params: { type: 'client-request', rpcId: 'search', method: 'session.search', payload: { query: 'wait' } },
    }
    harness.send(request)
    harness.send(request)
    expect(await harness.next(frame => frame.id === 9 && 'error' in frame)).toMatchObject({ error: { code: -32600 } })
    harness.send({ jsonrpc: '2.0', method: '$/cancelRequest', params: { id: 9 } })
    expect(await harness.next(frame => frame.id === 9 && 'result' in frame)).toMatchObject({
      result: { result: { ok: false, error: { code: 'cancelled' } } },
    })
  })

  it('forwards both event streams as full ServerRequest notifications', async () => {
    const harness = createHarness(fakeApi({ events: true }))
    await initialize(harness)
    expect(await harness.next(frame => frame.method === 'events.mux')).toMatchObject({
      params: { type: 'server-request', method: 'session/subscribed', payload: { type: 'session/subscribed' } },
    })
    expect(await harness.next(frame => frame.method === 'events.host')).toMatchObject({
      params: { type: 'server-request', method: 'host/session-removed', payload: { type: 'host/session-removed' } },
    })
  })

  it('reports malformed frames, exits on oversized input, and writes diagnostics only off stdout', async () => {
    const malformed = createHarness()
    malformed.send('{not-json')
    expect(await malformed.next()).toMatchObject({ id: null, error: { code: -32700 } })

    const oversized = createHarness(fakeApi(), { maxFrameBytes: 32 })
    oversized.input.write('x'.repeat(33))
    await vi.waitFor(() => { expect(oversized.exit).toHaveBeenCalledWith(1) })
    expect(oversized.diagnostic).toHaveBeenCalledWith(expect.stringContaining('frame exceeds 32 bytes'))

    const boundedOutput = createHarness(fakeApi(), { maxQueuedBytes: 32 })
    boundedOutput.send({
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { clientInfo: { name: 'test', version: '1' }, protocol: { min: 1, max: 1 } },
    })
    await vi.waitFor(() => { expect(boundedOutput.exit).toHaveBeenCalledWith(1) })
    expect(boundedOutput.diagnostic).toHaveBeenCalledWith(expect.stringContaining('output queue exceeds 32 bytes'))
  })

  it('writes the shutdown response before requesting exit and treats EOF as exit', async () => {
    const shutdown = createHarness()
    await initialize(shutdown)
    shutdown.send({ jsonrpc: '2.0', id: 2, method: 'shutdown' })
    expect(await shutdown.next(frame => frame.id === 2)).toMatchObject({ result: {} })
    await vi.waitFor(() => { expect(shutdown.exit).toHaveBeenCalledWith(0) })

    const eof = createHarness()
    await initialize(eof)
    eof.input.end()
    await vi.waitFor(() => { expect(eof.exit).toHaveBeenCalledWith(0) })
  })
})
