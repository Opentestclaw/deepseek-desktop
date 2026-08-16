/** Supervised dsh child and correlated JSON-RPC client. */

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { EventEmitter } from 'node:events'
import {
  DESKTOP_PROTOCOL_VERSION,
  desktopEventNotificationSchema,
  initializeResultSchema,
  jsonRpcResponseSchema,
  type InitializeResult,
  type JsonRpcId,
} from '@deepseek-ai/dsh-host-stdio-jsonrpc/protocol'
import type { ServerRequest } from '@deepseek-ai/dsh-host-apiproxy/api'

const MAX_STDOUT_FRAME_BYTES = 160 * 1024 * 1024
const MAX_STDIN_QUEUED_BYTES = 192 * 1024 * 1024
const MAX_STDERR_BYTES = 64 * 1024
const STABLE_GENERATION_MS = 30_000

interface PendingCall {
  readonly resolve: (value: unknown) => void
  readonly reject: (error: Error) => void
  readonly token?: string
}

/** Bounded, serial child-stdin writer. */
class ChildInputWriter {
  private tail = Promise.resolve()
  private queuedBytes = 0

  constructor(private readonly child: ChildProcessWithoutNullStreams) {}

  write(line: string): Promise<void> {
    const bytes = Buffer.byteLength(line)
    if (bytes > MAX_STDOUT_FRAME_BYTES || this.queuedBytes + bytes > MAX_STDIN_QUEUED_BYTES) {
      return Promise.reject(new Error('desktop backend stdin queue limit exceeded'))
    }
    this.queuedBytes += bytes
    const task = this.tail.then(() => new Promise<void>((resolve, reject) => {
      this.child.stdin.write(line, (error) => {
        if (error === null || error === undefined) resolve()
        else reject(error)
      })
    })).finally(() => { this.queuedBytes -= bytes })
    this.tail = task.catch(() => undefined)
    return task
  }
}

/** Configuration passed by the repository development launcher. */
export interface HarnessChildOptions {
  readonly nodePath: string
  readonly repositoryRoot: string
}

/** One running child generation. */
class JsonRpcChild extends EventEmitter {
  private child: ChildProcessWithoutNullStreams | undefined
  private writer: ChildInputWriter | undefined
  private nextId = 1
  private stdoutBuffer = ''
  private stderrTail = ''
  private readonly pending = new Map<JsonRpcId, PendingCall>()
  private readonly tokenIds = new Map<string, JsonRpcId>()
  private stopped = false

  constructor(private readonly options: HarnessChildOptions) {
    super()
  }

  async start(): Promise<InitializeResult> {
    const cli = join(this.options.repositoryRoot, 'apps/cli/src/bin.ts')
    this.child = spawn(
      this.options.nodePath,
      ['--import', 'tsx/esm', cli, '--profile', 'desktop'],
      {
        cwd: this.options.repositoryRoot,
        env: { ...process.env, FORCE_COLOR: '0' },
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: false,
      },
    )
    this.writer = new ChildInputWriter(this.child)
    this.child.stdout.setEncoding('utf8')
    this.child.stderr.setEncoding('utf8')
    this.child.stdout.on('data', (chunk: string) => { this.onStdout(chunk) })
    this.child.stderr.on('data', (chunk: string) => {
      this.stderrTail = (this.stderrTail + chunk).slice(-MAX_STDERR_BYTES)
      this.emit('diagnostic', chunk)
    })
    this.child.once('error', (error) => { this.fail(error) })
    this.child.once('exit', (code, signal) => {
      const detail = this.stderrTail.trim()
      this.fail(new Error(`desktop backend exited (${signal ?? String(code ?? 'unknown')})${detail === '' ? '' : `: ${detail}`}`))
    })
    const result = await this.request('initialize', {
      clientInfo: { name: '@deepseek-ai/dsh-electron', version: '0.1.0-rc.5' },
      protocol: { min: DESKTOP_PROTOCOL_VERSION, max: DESKTOP_PROTOCOL_VERSION },
    })
    return initializeResultSchema.parse(result)
  }

  request(method: string, params?: unknown, token?: string): Promise<unknown> {
    const child = this.child
    const writer = this.writer
    if (child === undefined || writer === undefined || child.stdin.destroyed) {
      return Promise.reject(new Error('desktop backend is not running'))
    }
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, ...token === undefined ? {} : { token } })
      if (token !== undefined) this.tokenIds.set(token, id)
      const frame = `${JSON.stringify({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) })}\n`
      void writer.write(frame).catch((error: unknown) => {
        this.rejectPending(id, error instanceof Error ? error : new Error(String(error)))
      })
    })
  }

  cancel(token: string): void {
    const id = this.tokenIds.get(token)
    if (id === undefined || this.child?.stdin.destroyed !== false || this.writer === undefined) return
    void this.writer.write(`${JSON.stringify({ jsonrpc: '2.0', method: '$/cancelRequest', params: { id } })}\n`)
      .catch((error: unknown) => {
        this.fail(error instanceof Error ? error : new Error(String(error)))
      })
  }

  async stop(): Promise<void> {
    if (this.stopped) return
    this.stopped = true
    const child = this.child
    if (child === undefined) return
    try {
      await Promise.race([
        this.request('shutdown'),
        new Promise((_, reject) => setTimeout(() => { reject(new Error('shutdown timeout')) }, 2_000)),
      ])
    } catch {
      child.kill('SIGTERM')
    }
    if (child.exitCode === null && child.signalCode === null) {
      await Promise.race([
        new Promise<void>(resolve => child.once('exit', () => { resolve() })),
        new Promise<void>(resolve => setTimeout(resolve, 2_000)),
      ])
    }
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
  }

  private onStdout(chunk: string): void {
    this.stdoutBuffer += chunk
    if (Buffer.byteLength(this.stdoutBuffer) > MAX_STDOUT_FRAME_BYTES && !this.stdoutBuffer.includes('\n')) {
      this.fail(new Error('desktop backend emitted an oversized JSON-RPC frame'))
      return
    }
    let boundary = this.stdoutBuffer.indexOf('\n')
    while (boundary >= 0) {
      const line = this.stdoutBuffer.slice(0, boundary).replace(/\r$/, '')
      this.stdoutBuffer = this.stdoutBuffer.slice(boundary + 1)
      if (Buffer.byteLength(line) > MAX_STDOUT_FRAME_BYTES) {
        this.fail(new Error('desktop backend emitted an oversized JSON-RPC frame'))
        return
      }
      if (line !== '') this.onLine(line)
      boundary = this.stdoutBuffer.indexOf('\n')
    }
  }

  private onLine(line: string): void {
    let value: unknown
    try {
      value = JSON.parse(line)
    } catch (error) {
      this.fail(new Error(`desktop backend corrupted stdout: ${String(error)}`))
      return
    }
    const event = desktopEventNotificationSchema.safeParse(value)
    if (event.success) {
      this.emit(event.data.method, event.data.params)
      return
    }
    const response = jsonRpcResponseSchema.safeParse(value)
    if (!response.success || response.data.id === null) {
      this.fail(new Error('desktop backend emitted an invalid JSON-RPC response'))
      return
    }
    const pending = this.pending.get(response.data.id)
    if (pending === undefined) {
      this.fail(new Error(`desktop backend answered unknown request id ${String(response.data.id)}`))
      return
    }
    this.pending.delete(response.data.id)
    if (pending.token !== undefined) this.tokenIds.delete(pending.token)
    if ('error' in response.data) {
      pending.reject(new Error(`desktop backend JSON-RPC ${String(response.data.error.code)}: ${response.data.error.message}`))
    } else {
      pending.resolve(response.data.result)
    }
  }

  private rejectPending(id: JsonRpcId, error: Error): void {
    const pending = this.pending.get(id)
    if (pending === undefined) return
    this.pending.delete(id)
    if (pending.token !== undefined) this.tokenIds.delete(pending.token)
    pending.reject(error)
  }

  private fail(error: Error): void {
    const child = this.child
    if (child === undefined) return
    this.child = undefined
    this.writer = undefined
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM')
    for (const id of [...this.pending.keys()]) this.rejectPending(id, error)
    this.emit('failed', error)
  }
}

/** Restarting supervisor used by Electron IPC handlers. */
export class HarnessSupervisor extends EventEmitter {
  private child: JsonRpcChild | undefined
  private ready: Promise<JsonRpcChild> | undefined
  private stopped = false
  private retry = 0
  private stableTimer: ReturnType<typeof setTimeout> | undefined
  private retryTimer: ReturnType<typeof setTimeout> | undefined

  constructor(private readonly options: HarnessChildOptions) {
    super()
  }

  start(): void {
    if (this.ready !== undefined) return
    this.trackReady(this.startGeneration())
  }

  async request(method: string, params?: unknown, token?: string): Promise<unknown> {
    this.start()
    return (await this.ready as JsonRpcChild).request(method, params, token)
  }

  cancel(token: string): void {
    this.child?.cancel(token)
  }

  async stop(): Promise<void> {
    this.stopped = true
    if (this.stableTimer !== undefined) clearTimeout(this.stableTimer)
    if (this.retryTimer !== undefined) clearTimeout(this.retryTimer)
    await this.child?.stop()
  }

  private async startGeneration(): Promise<JsonRpcChild> {
    const child = new JsonRpcChild(this.options)
    this.child = child
    child.on('events.mux', (message: ServerRequest) => { this.emit('events.mux', message) })
    child.on('events.host', (message: ServerRequest) => { this.emit('events.host', message) })
    child.on('diagnostic', (message: string) => { this.emit('diagnostic', message) })
    child.once('failed', (error: Error) => { this.onFailure(child, error) })
    try {
      await child.start()
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error))
      this.onFailure(child, failure)
      void child.stop()
      throw failure
    }
    this.stableTimer = setTimeout(() => {
      if (this.child === child) this.retry = 0
    }, STABLE_GENERATION_MS)
    this.stableTimer.unref()
    this.emit('ready')
    return child
  }

  private onFailure(child: JsonRpcChild, error: Error): void {
    if (this.child !== child || this.stopped) return
    this.child = undefined
    if (this.stableTimer !== undefined) clearTimeout(this.stableTimer)
    this.stableTimer = undefined
    this.emit('failed', error)
    this.retry += 1
    const delay = Math.min(10_000, 500 * 2 ** Math.max(0, this.retry - 1))
    const restarting = new Promise<JsonRpcChild>((resolve, reject) => {
      this.retryTimer = setTimeout(() => {
        this.retryTimer = undefined
        if (this.stopped) return
        this.startGeneration().then(resolve, reject)
      }, delay)
      this.retryTimer.unref()
    })
    this.trackReady(restarting)
  }

  private trackReady(generation: Promise<JsonRpcChild>): void {
    this.ready = generation
    void generation.catch(() => undefined)
  }
}

/** Stream-error envelope forcing the shared ConnectionController to reconnect. */
export function disconnectEnvelope(error: Error): ServerRequest {
  return {
    type: 'server-request',
    rpcId: randomUUID() as ServerRequest['rpcId'],
    method: 'stream/error',
    payload: { type: 'stream/error', error: { code: 'internal', message: error.message, details: {} } },
  }
}
