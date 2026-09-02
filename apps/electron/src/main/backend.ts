/** Supervise the local Harness Web process and resolve its authenticated URL. */

import { spawn, type ChildProcessByStdio } from 'node:child_process'
import { createInterface } from 'node:readline'
import type { Readable } from 'node:stream'
import type { BackendCommand } from './runtime.ts'

const READY_PREFIX = 'dsh web: '
const STARTUP_TIMEOUT_MS = 60_000
const SHUTDOWN_TIMEOUT_MS = 5_000

/** Parse and validate the local authenticated URL printed by `dsh web`. */
export function parseBackendUrl(line: string): string | undefined {
  if (!line.startsWith(READY_PREFIX)) return undefined
  const raw = line.slice(READY_PREFIX.length).split(' (LAN:', 1)[0]
  if (raw === undefined) return undefined
  try {
    const url = new URL(raw)
    const loopback = url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '[::1]'
    if (url.protocol !== 'http:' || !loopback || url.port === '' || !url.searchParams.has('token')) return undefined
    return url.href
  } catch {
    return undefined
  }
}

/** Options for process failures that happen after readiness. */
export interface BackendSupervisorOptions {
  readonly onUnexpectedExit: (message: string) => void
}

/** Own one local Harness process from spawn through bounded teardown. */
export class BackendSupervisor {
  private child: ChildProcessByStdio<null, Readable, Readable> | undefined
  private stopping = false

  public constructor(
    private readonly command: BackendCommand,
    private readonly options: BackendSupervisorOptions,
  ) {}

  /** Start the backend and resolve only after its authenticated URL is ready. */
  public async start(): Promise<string> {
    if (this.child !== undefined) throw new Error('electron: backend is already running')
    this.stopping = false
    const child = spawn(this.command.executable, [...this.command.args], {
      cwd: this.command.cwd,
      env: { ...process.env, ...this.command.environment },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    this.child = child
    child.stderr.pipe(process.stderr)
    const lines = createInterface({ input: child.stdout })
    lines.on('line', (line) => { console.log(line) })

    let ready = false
    const url = await new Promise<string>((resolvePromise, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`electron: Harness backend did not become ready within ${String(STARTUP_TIMEOUT_MS)}ms`))
        child.kill('SIGTERM')
      }, STARTUP_TIMEOUT_MS)
      timer.unref()

      const finish = (operation: () => void): void => {
        clearTimeout(timer)
        child.off('error', onError)
        child.off('exit', onStartupExit)
        lines.off('line', onLine)
        operation()
      }
      const onError = (error: Error): void => {
        finish(() => { reject(new Error('electron: Harness backend failed to spawn', { cause: error })) })
      }
      const onStartupExit = (code: number | null, signal: NodeJS.Signals | null): void => {
        finish(() => {
          reject(new Error(`electron: Harness backend exited before readiness (${code === null ? `signal ${signal ?? 'unknown'}` : `exit ${String(code)}`})`))
        })
      }
      const onLine = (line: string): void => {
        const parsed = parseBackendUrl(line)
        if (parsed === undefined) return
        ready = true
        finish(() => { resolvePromise(parsed) })
      }
      child.once('error', onError)
      child.once('exit', onStartupExit)
      lines.on('line', onLine)
    })

    child.once('exit', (code, signal) => {
      if (this.child === child) this.child = undefined
      if (!this.stopping && ready) {
        this.options.onUnexpectedExit(
          `Harness backend stopped unexpectedly (${code === null ? `signal ${signal ?? 'unknown'}` : `exit ${String(code)}`})`,
        )
      }
    })
    return url
  }

  /** Request graceful shutdown, then escalate to SIGKILL after a bounded wait. */
  public async stop(): Promise<void> {
    const child = this.child
    if (child === undefined) return
    this.stopping = true
    if (child.exitCode !== null || child.signalCode !== null) {
      this.child = undefined
      return
    }
    child.kill('SIGTERM')
    await new Promise<void>((resolvePromise) => {
      const timer = setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
      }, SHUTDOWN_TIMEOUT_MS)
      timer.unref()
      child.once('exit', () => {
        clearTimeout(timer)
        resolvePromise()
      })
    })
    if (this.child === child) this.child = undefined
  }
}
