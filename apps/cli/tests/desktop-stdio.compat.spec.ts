/** Built desktop-profile process smoke over the real stdio pipe. */

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startMockLlmServer } from '@deepseek-ai/dsh-llm-mock-server'
import { describe, expect, it } from 'vitest'

const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url))
const builtBin = join(repositoryRoot, 'apps/cli/lib/bin.js')
const builtCarrier = join(repositoryRoot, 'packages/host/stdio-jsonrpc/lib/index.js')
const built = existsSync(builtBin) && existsSync(builtCarrier)

interface ProcessHarness {
  readonly child: ChildProcessWithoutNullStreams
  readonly stderr: () => string
  readonly protocolLines: readonly string[]
  call(method: string, params?: unknown): Promise<Record<string, unknown>>
  close(): Promise<number>
}

function startDesktop(cwd: string, overrides: Readonly<Record<string, string>> = {}): ProcessHarness {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    DSH_HOME: join(cwd, '.dsh'),
    DSH_TELEMETRY_DISABLED: '1',
    FORCE_COLOR: '0',
    NODE_NO_WARNINGS: '1',
    ...overrides,
  }
  if (overrides.DEEPSEEK_API_KEY === undefined) delete env.DEEPSEEK_API_KEY
  if (overrides.DEEPSEEK_BASE_URL === undefined) delete env.DEEPSEEK_BASE_URL
  delete env.NODE_OPTIONS
  const child = spawn(process.execPath, [builtBin, '--profile', 'desktop'], {
    cwd,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  let stdoutBuffer = ''
  let stderr = ''
  let nextId = 1
  const lines: string[] = []
  const waiters = new Map<number, { resolve(value: Record<string, unknown>): void; reject(error: Error): void }>()
  child.stderr.on('data', (chunk: string) => { stderr += chunk })
  child.stdout.on('data', (chunk: string) => {
    stdoutBuffer += chunk
    let boundary = stdoutBuffer.indexOf('\n')
    while (boundary >= 0) {
      const line = stdoutBuffer.slice(0, boundary).replace(/\r$/, '')
      stdoutBuffer = stdoutBuffer.slice(boundary + 1)
      if (line !== '') {
        lines.push(line)
        let frame: Record<string, unknown>
        try {
          frame = JSON.parse(line) as Record<string, unknown>
        } catch (error) {
          const failure = new Error(`desktop stdout is not JSON-RPC: ${String(error)}\n${line}`)
          for (const waiter of waiters.values()) waiter.reject(failure)
          waiters.clear()
          return
        }
        if (typeof frame.id === 'number') {
          const waiter = waiters.get(frame.id)
          if (waiter !== undefined) {
            waiters.delete(frame.id)
            waiter.resolve(frame)
          }
        }
      }
      boundary = stdoutBuffer.indexOf('\n')
    }
  })
  child.once('exit', (code, signal) => {
    const failure = new Error(`desktop exited before its response (${signal ?? String(code)}): ${stderr}`)
    for (const waiter of waiters.values()) waiter.reject(failure)
    waiters.clear()
  })
  return {
    child,
    stderr: () => stderr,
    protocolLines: lines,
    call(method, params) {
      const id = nextId++
      const response = new Promise<Record<string, unknown>>((resolve, reject) => {
        waiters.set(id, { resolve, reject })
        setTimeout(() => {
          if (!waiters.delete(id)) return
          reject(new Error(`desktop ${method} timed out: ${stderr}`))
        }, 30_000).unref()
      })
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) })}\n`)
      return response
    },
    close() {
      if (child.exitCode !== null) return Promise.resolve(child.exitCode)
      return new Promise(resolve => child.once('exit', (code) => { resolve(code ?? -1) }))
    },
  }
}

function request(rpcId: string, method: string, payload: unknown): Record<string, unknown> {
  return { type: 'client-request', rpcId, method, payload }
}

async function waitForHistoryText(harness: ProcessHarness, sessionId: string, expected: string): Promise<void> {
  const deadline = Date.now() + 20_000
  let attempt = 0
  while (Date.now() < deadline) {
    const history = await harness.call(
      'session.history',
      request(`model-history-${String(attempt++)}`, 'session.history', { sessionId }),
    )
    if (JSON.stringify(history).includes(expected)) return
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  throw new Error(`desktop model text did not reach session history: ${expected}`)
}

async function waitForRequestCount(requests: readonly unknown[], count: number): Promise<void> {
  const deadline = Date.now() + 20_000
  while (requests.length < count) {
    if (Date.now() >= deadline) throw new Error(`desktop mock model received only ${String(requests.length)} request(s)`)
    await new Promise(resolve => setTimeout(resolve, 25))
  }
}

describe.skipIf(!built)('built desktop stdio profile', () => {
  it('serves ApiProxy and Typert without Web rows, then shuts down cleanly', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'dsh-desktop-stdio-'))
    const apiKey = 'desktop-process-mock-key'
    const model = await startMockLlmServer({
      sequence: ['slow_success', 'stall'],
      apiKey,
      successText: 'desktop stdio streamed response',
      chunkSize: 4,
      chunkDelayMs: 5,
    })
    const harness = startDesktop(cwd, {
      DEEPSEEK_API_KEY: apiKey,
      DEEPSEEK_BASE_URL: model.baseURL,
    })
    try {
      const initialized = await harness.call('initialize', {
        clientInfo: { name: 'process-smoke', version: '1' },
        protocol: { min: 1, max: 1 },
      })
      expect(initialized).toMatchObject({ result: { protocolVersion: 1 } })

      const listed = await harness.call('session.list', request('list', 'session.list', {}))
      expect(listed).toMatchObject({
        result: { type: 'server-response', rpcId: 'list', result: { ok: true, value: { items: [] } } },
      })

      const created = await harness.call('session.create', request('create', 'session.create', { cwd }))
      const createdResult = created.result as { result?: { value?: { sessionId?: string } } }
      const sessionId = createdResult.result?.value?.sessionId
      expect(sessionId).toEqual(expect.any(String))
      if (sessionId === undefined) throw new Error('desktop session.create returned no session id')
      const history = await harness.call(
        'session.history',
        request('history', 'session.history', { sessionId }),
      )
      expect(history).toMatchObject({
        result: {
          type: 'server-response', rpcId: 'history',
          result: { ok: true, value: { events: expect.any(Array) as unknown } },
        },
      })

      const prompted = await harness.call('session.prompt', request('prompt', 'session.prompt', {
        sessionId,
        mode: 'queue',
        content: [{ type: 'text', text: 'exercise the desktop model stream' }],
      }))
      expect(prompted).toMatchObject({ result: { result: { ok: true, value: { accepted: true } } } })
      await waitForHistoryText(harness, sessionId, 'desktop stdio streamed response')

      const stalled = await harness.call('session.prompt', request('stalled', 'session.prompt', {
        sessionId,
        mode: 'queue',
        content: [{ type: 'text', text: 'exercise desktop cancellation' }],
      }))
      expect(stalled).toMatchObject({ result: { result: { ok: true, value: { accepted: true } } } })
      await waitForRequestCount(model.requests, 2)
      const cancelled = await harness.call(
        'session.cancel',
        request('cancel', 'session.cancel', { sessionId }),
      )
      expect(cancelled).toMatchObject({ result: { result: { ok: true, value: { accepted: true } } } })

      const inventory = await harness.call('connection.call', {
        channel: '/api',
        endpoint: 'pluginInventory/list',
        request: request('inventory', 'pluginInventory/list', { args: {} }),
      })
      const inventoryResult = inventory.result as {
        result?: { value?: { entries?: { moduleName?: string }[] } }
      }
      const names = inventoryResult.result?.value?.entries?.map(entry => entry.moduleName) ?? []
      expect(names).toContain('@deepseek-ai/dsh-host-stdio-jsonrpc')
      expect(names).not.toEqual(expect.arrayContaining([
        '@deepseek-ai/dsh-host-frontend-static',
        '@deepseek-ai/dsh-host-webserver',
        '@deepseek-ai/dsh-client-hmr',
        '@deepseek-ai/dsh-client-modules',
        '@deepseek-ai/dsh-client-web',
        '@deepseek-ai/dsh-web-app',
      ]))

      const receipt = await harness.call('api.respond', {
        type: 'client-response', rpcId: 'not-pending', result: { ok: true, value: {} },
      })
      expect(receipt).toMatchObject({ result: { accepted: false, reason: 'not-pending' } })

      expect(await harness.call('shutdown')).toMatchObject({ result: {} })
      await expect(harness.close()).resolves.toBe(0)
      expect(harness.protocolLines.every((line) => {
        const frame = JSON.parse(line) as { jsonrpc?: unknown }
        return frame.jsonrpc === '2.0'
      })).toBe(true)
      expect(harness.stderr()).toBe('')
    } finally {
      if (harness.child.exitCode === null) harness.child.kill('SIGKILL')
      await model.close()
      await rm(cwd, { recursive: true, force: true })
    }
  }, 45_000)
})
