/** NDJSON JSON-RPC server carrying ApiProxy over the process stdio pair. */

import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import type { Readable, Writable } from 'node:stream'
import type { Context } from '@deepseek-ai/cordis'
import {
  RPC_METHODS,
  RpcId,
  clientRequestSchema,
  type ApiProxy,
  type ServerRequest,
  type ServerResponse,
} from '@deepseek-ai/dsh-host-apiproxy/api'
import { clientResponseSchema } from '@deepseek-ai/dsh-host-apiproxy/api/rpc.schema'
import { toFetchHandler } from '@deepseek-ai/dsh-host-apiproxy'
import type { HostConnectionService } from '@deepseek-ai/dsh-client-connection'
import {
  DESKTOP_PROTOCOL_VERSION,
  cancelParamsSchema,
  connectionCallParamsSchema,
  initializeParamsSchema,
  jsonRpcNotificationSchema,
  jsonRpcRequestSchema,
  type InitializeResult,
  type JsonRpcError,
  type JsonRpcId,
  type JsonRpcNotification,
  type JsonRpcRequest,
  type JsonRpcResponse,
} from './protocol.ts'

const PARSE_ERROR = -32700
const INVALID_REQUEST = -32600
const METHOD_NOT_FOUND = -32601
const INVALID_PARAMS = -32602
const INTERNAL_ERROR = -32603
const PROTOCOL_INCOMPATIBLE = -32001
const NOT_INITIALIZED = -32002

/** Resolved carrier limits. */
export interface StdioJsonRpcServerOptions {
  readonly maxFrameBytes: number
  readonly maxQueuedBytes: number
  readonly serverVersion: string
  readonly writeDiagnostic: (line: string) => void
}

interface PendingRequest {
  readonly abort: AbortController
}

/** Bounded, ordered stdout writer honoring Node stream backpressure. */
class JsonLineWriter {
  private tail = Promise.resolve()
  private queuedBytes = 0
  private closed = false

  constructor(
    private readonly output: Writable,
    private readonly maxQueuedBytes: number,
  ) {}

  write(frame: JsonRpcResponse | JsonRpcNotification): Promise<void> {
    if (this.closed) return Promise.reject(new Error('stdio JSON-RPC writer is closed'))
    const line = `${JSON.stringify(frame)}\n`
    const bytes = Buffer.byteLength(line)
    if (bytes > this.maxQueuedBytes || this.queuedBytes + bytes > this.maxQueuedBytes) {
      return Promise.reject(new Error(`stdio JSON-RPC output queue exceeds ${String(this.maxQueuedBytes)} bytes`))
    }
    this.queuedBytes += bytes
    const task = this.tail.then(async () => {
      if (!this.output.write(line)) await once(this.output, 'drain')
    }).finally(() => { this.queuedBytes -= bytes })
    this.tail = task.catch(() => undefined)
    return task
  }

  async close(): Promise<void> {
    this.closed = true
    await this.tail
  }
}

/** Process-bound server whose lifetime belongs to the stdio carrier plugin. */
export class StdioJsonRpcServer {
  private readonly writer: JsonLineWriter
  private readonly apiFetch: ReturnType<typeof toFetchHandler>
  private readonly pending = new Map<string, PendingRequest>()
  private readonly streams = new AbortController()
  private started = false
  private initialized = false
  private closing = false
  private buffer = ''
  private readonly lineTasks = new Set<Promise<void>>()

  constructor(
    private readonly ctx: Context,
    private readonly api: ApiProxy,
    private readonly connection: HostConnectionService,
    private readonly input: Readable,
    output: Writable,
    private readonly options: StdioJsonRpcServerOptions,
  ) {
    this.writer = new JsonLineWriter(output, options.maxQueuedBytes)
    this.apiFetch = toFetchHandler(api)
  }

  /** Start consuming stdin and return immediately. */
  start(): void {
    if (this.started) throw new Error('stdio JSON-RPC server already started')
    this.started = true
    this.input.setEncoding('utf8')
    this.input.on('data', this.handleData)
    this.input.once('end', this.handleEnd)
    this.input.once('error', this.handleInputError)
    this.input.resume()
  }

  /** Stop accepting frames and abort every in-flight operation. */
  async close(): Promise<void> {
    if (this.closing) return
    this.closing = true
    this.input.off('data', this.handleData)
    this.input.off('end', this.handleEnd)
    this.input.off('error', this.handleInputError)
    this.input.pause()
    this.streams.abort()
    for (const request of this.pending.values()) request.abort.abort()
    this.pending.clear()
    await this.writer.close()
  }

  private readonly handleData = (chunk: string): void => {
    this.buffer += chunk
    if (Buffer.byteLength(this.buffer) > this.options.maxFrameBytes && !this.buffer.includes('\n')) {
      void this.failTransport(new Error(`stdio JSON-RPC frame exceeds ${String(this.options.maxFrameBytes)} bytes`))
      return
    }
    let boundary = this.buffer.indexOf('\n')
    while (boundary >= 0) {
      const line = this.buffer.slice(0, boundary).replace(/\r$/, '')
      this.buffer = this.buffer.slice(boundary + 1)
      if (Buffer.byteLength(line) > this.options.maxFrameBytes) {
        void this.failTransport(new Error(`stdio JSON-RPC frame exceeds ${String(this.options.maxFrameBytes)} bytes`))
        return
      }
      if (line !== '') this.scheduleLine(line)
      boundary = this.buffer.indexOf('\n')
    }
  }

  private readonly handleEnd = (): void => {
    if (this.buffer.trim() !== '') this.scheduleLine(this.buffer.replace(/\r$/, ''))
    this.buffer = ''
    void this.finishInput()
  }

  private readonly handleInputError = (error: Error): void => { void this.failTransport(error) }

  private scheduleLine(line: string): void {
    const task = this.handleLine(line)
      .catch((error: unknown) => this.failTransport(error))
      .finally(() => { this.lineTasks.delete(task) })
    this.lineTasks.add(task)
  }

  private async finishInput(): Promise<void> {
    await Promise.allSettled([...this.lineTasks])
    await this.requestExit(0)
  }

  private async handleLine(line: string): Promise<void> {
    let value: unknown
    try {
      value = JSON.parse(line)
    } catch (error) {
      await this.writeError(null, PARSE_ERROR, 'invalid JSON', String(error))
      return
    }
    const request = jsonRpcRequestSchema.safeParse(value)
    if (request.success) {
      await this.handleRequest(request.data)
      return
    }
    const notification = jsonRpcNotificationSchema.safeParse(value)
    if (notification.success) {
      this.handleNotification(notification.data)
      return
    }
    await this.writeError(null, INVALID_REQUEST, 'invalid JSON-RPC frame', request.error.issues)
  }

  private async handleRequest(request: JsonRpcRequest): Promise<void> {
    const key = idKey(request.id)
    if (this.pending.has(key)) {
      await this.writeError(request.id, INVALID_REQUEST, 'duplicate in-flight request id')
      return
    }
    const abort = new AbortController()
    this.pending.set(key, { abort })
    try {
      const result = await this.dispatch(request, abort.signal)
      await this.writer.write({ jsonrpc: '2.0', id: request.id, result })
      if (request.method === 'shutdown') await this.requestExit(0)
    } catch (error) {
      const rpcError = error instanceof RpcTransportError
        ? error.rpcError
        : { code: INTERNAL_ERROR, message: 'transport handler failed', data: String(error) }
      await this.writer.write({ jsonrpc: '2.0', id: request.id, error: rpcError })
    } finally {
      this.pending.delete(key)
    }
  }

  private async dispatch(request: JsonRpcRequest, signal: AbortSignal): Promise<unknown> {
    if (request.method === 'initialize') return this.initialize(request.params)
    if (request.method === 'shutdown') return {}
    if (!this.initialized) throw new RpcTransportError(NOT_INITIALIZED, 'initialize must complete before other requests')

    if (request.method === 'api.respond') {
      const parsed = clientResponseSchema.safeParse(request.params)
      if (!parsed.success) throw new RpcTransportError(INVALID_PARAMS, 'invalid api.respond params', parsed.error.issues)
      return this.api.respond(parsed.data)
    }
    if (request.method === 'connection.call') {
      const parsed = connectionCallParamsSchema.safeParse(request.params)
      if (!parsed.success) throw new RpcTransportError(INVALID_PARAMS, 'invalid connection.call params', parsed.error.issues)
      if (parsed.data.request.method !== parsed.data.endpoint) {
        throw new RpcTransportError(INVALID_PARAMS, 'connection.call request method does not match endpoint')
      }
      const selected = await this.connection.dispatchLocal(
        parsed.data.channel,
        parsed.data.endpoint,
        parsed.data.request.payload,
        signal,
      )
      if (selected.kind === 'not-found') throw new RpcTransportError(METHOD_NOT_FOUND, 'Connection endpoint is not registered')
      const response: ServerResponse = {
        type: 'server-response',
        rpcId: parsed.data.request.rpcId,
        result: selected.result,
      }
      return response
    }
    if (!RPC_METHODS.includes(request.method as (typeof RPC_METHODS)[number])) {
      throw new RpcTransportError(METHOD_NOT_FOUND, `unknown ApiProxy method ${JSON.stringify(request.method)}`)
    }
    const envelope = clientRequestSchema.safeParse(request.params)
    if (!envelope.success) throw new RpcTransportError(INVALID_PARAMS, `invalid ${request.method} params`, envelope.error.issues)
    if (envelope.data.method !== request.method) {
      throw new RpcTransportError(INVALID_PARAMS, 'ApiProxy envelope method does not match JSON-RPC method')
    }
    const response = await this.apiFetch.fetch(new Request(`http://dsh.internal/api/${request.method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(envelope.data),
      signal,
    }))
    if (!response.ok) throw new RpcTransportError(INTERNAL_ERROR, `ApiProxy carrier returned HTTP ${String(response.status)}`, await response.text())
    return response.json()
  }

  private initialize(params: unknown): InitializeResult {
    const parsed = initializeParamsSchema.safeParse(params)
    if (!parsed.success) throw new RpcTransportError(INVALID_PARAMS, 'invalid initialize params', parsed.error.issues)
    if (this.initialized) throw new RpcTransportError(INVALID_REQUEST, 'desktop transport is already initialized')
    if (parsed.data.protocol.min > DESKTOP_PROTOCOL_VERSION || parsed.data.protocol.max < DESKTOP_PROTOCOL_VERSION) {
      throw new RpcTransportError(PROTOCOL_INCOMPATIBLE, 'desktop protocol ranges do not overlap', {
        client: parsed.data.protocol,
        server: DESKTOP_PROTOCOL_VERSION,
      })
    }
    this.initialized = true
    this.startEventStreams()
    return {
      serverInfo: { name: '@deepseek-ai/dsh-host-stdio-jsonrpc', version: this.options.serverVersion },
      protocolVersion: DESKTOP_PROTOCOL_VERSION,
      capabilities: { apiMethods: RPC_METHODS, eventStreams: ['mux', 'host'], genericRpc: true },
    }
  }

  private handleNotification(notification: JsonRpcNotification): void {
    if (notification.method !== '$/cancelRequest') return
    const parsed = cancelParamsSchema.safeParse(notification.params)
    if (!parsed.success) return
    this.pending.get(idKey(parsed.data.id))?.abort.abort()
  }

  private startEventStreams(): void {
    const publish = async (
      method: 'events.mux' | 'events.host',
      frames: AsyncIterable<{ rpcId: ReturnType<typeof RpcId>; payload: { type: string } }>,
    ): Promise<void> => {
      try {
        for await (const frame of frames) {
          const message: ServerRequest = {
            type: 'server-request',
            rpcId: frame.rpcId,
            method: frame.payload.type,
            payload: frame.payload,
          }
          await this.writer.write({ jsonrpc: '2.0', method, params: message })
        }
      } catch (error) {
        if (!this.streams.signal.aborted) await this.failTransport(error)
      }
    }
    void publish('events.mux', this.api.events.mux({ rpcId: RpcId(randomUUID()), payload: {} }, this.streams.signal))
    void publish('events.host', this.api.events.host({ rpcId: RpcId(randomUUID()), payload: {} }, this.streams.signal))
  }

  private writeError(id: JsonRpcId | null, code: number, message: string, data?: unknown): Promise<void> {
    const error: JsonRpcError = { code, message, ...data === undefined ? {} : { data } }
    return this.writer.write({ jsonrpc: '2.0', id, error })
  }

  private async failTransport(error: unknown): Promise<void> {
    const message = `stdio JSON-RPC transport failed: ${String(error)}`
    this.ctx.logger.error(message)
    this.options.writeDiagnostic(`${message}\n`)
    await this.requestExit(1)
  }

  private async requestExit(code: number): Promise<void> {
    if (this.closing) return
    await this.close()
    const exit = this.ctx.get('appExit')
    if (exit === undefined) throw new Error('stdio JSON-RPC requires the dsh launcher appExit service')
    exit(code)
  }
}

class RpcTransportError extends Error {
  readonly rpcError: JsonRpcError

  constructor(code: number, message: string, data?: unknown) {
    super(message)
    this.name = 'RpcTransportError'
    this.rpcError = { code, message, ...data === undefined ? {} : { data } }
  }
}

function idKey(id: JsonRpcId): string {
  return `${typeof id}:${String(id)}`
}
