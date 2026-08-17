import { EventEmitter, once } from 'node:events'
import { PassThrough } from 'node:stream'
import { afterEach, describe, expect, it, vi } from 'vitest'

const spawnMock = vi.hoisted(() => vi.fn())

vi.mock('node:child_process', () => ({ spawn: spawnMock }))

import { HarnessSupervisor } from '../src/main/jsonrpc-child.ts'

interface CapturedFrame {
  readonly id?: number
  readonly method?: string
  readonly params?: unknown
}

class FakeChild extends EventEmitter {
  readonly stdin = new PassThrough()
  readonly stdout = new PassThrough()
  readonly stderr = new PassThrough()
  readonly kill = vi.fn((_signal?: NodeJS.Signals) => true)
  exitCode: number | null = null
  signalCode: NodeJS.Signals | null = null

  exit(code: number | null, signal: NodeJS.Signals | null = null): void {
    this.exitCode = code
    this.signalCode = signal
    this.emit('exit', code, signal)
  }
}

function attachProtocol(child: FakeChild, options: { shutdown?: boolean } = {}): CapturedFrame[] {
  const frames: CapturedFrame[] = []
  let buffer = ''
  child.stdin.setEncoding('utf8')
  child.stdin.on('data', (chunk: string) => {
    buffer += chunk
    let boundary = buffer.indexOf('\n')
    while (boundary >= 0) {
      const line = buffer.slice(0, boundary)
      buffer = buffer.slice(boundary + 1)
      const frame = JSON.parse(line) as CapturedFrame
      frames.push(frame)
      if (frame.id !== undefined && frame.method === 'initialize') {
        child.stdout.write(`${JSON.stringify({
          jsonrpc: '2.0',
          id: frame.id,
          result: {
            serverInfo: { name: 'fake-desktop', version: '1' },
            protocolVersion: 1,
            capabilities: { apiMethods: [], eventStreams: ['mux', 'host'], genericRpc: true },
          },
        })}\n`)
      } else if (frame.id !== undefined && frame.method === 'shutdown' && options.shutdown !== false) {
        child.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: frame.id, result: {} })}\n`)
        queueMicrotask(() => { child.exit(0) })
      } else if (frame.id !== undefined) {
        child.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: frame.id, result: frame.params })}\n`)
      }
      boundary = buffer.indexOf('\n')
    }
  })
  return frames
}

function supervisor(): HarnessSupervisor {
  return new HarnessSupervisor({
    executable: '/test/node',
    args: ['backend.js', '--profile', 'desktop'],
    cwd: '/test/repository',
  })
}

afterEach(() => {
  spawnMock.mockReset()
  vi.useRealTimers()
})

describe('Electron Harness child supervision', () => {
  it('correlates calls and forwards validated event notifications', async () => {
    const child = new FakeChild()
    const frames = attachProtocol(child)
    spawnMock.mockReturnValue(child)
    const running = supervisor()
    const ready = once(running, 'ready')
    running.start()
    await ready

    await expect(running.request('desktop.echo', { value: 42 })).resolves.toEqual({ value: 42 })
    expect(frames).toEqual(expect.arrayContaining([
      expect.objectContaining({ method: 'initialize' }),
      expect.objectContaining({ method: 'desktop.echo', params: { value: 42 } }),
    ]))

    const event = once(running, 'events.mux')
    const message = {
      type: 'server-request', rpcId: 'event', method: 'session/subscribed',
      payload: { type: 'session/subscribed', sessionId: 'session-1', lastSeq: -1 },
    }
    child.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'events.mux', params: message })}\n`)
    await expect(event).resolves.toEqual([message])
    await running.stop()
  })

  it('retains bounded stderr and restarts a failed generation after a delay', async () => {
    const children: FakeChild[] = []
    spawnMock.mockImplementation(() => {
      const child = new FakeChild()
      children.push(child)
      attachProtocol(child)
      return child
    })
    const running = supervisor()
    const firstReady = once(running, 'ready')
    running.start()
    await firstReady

    const failed = once(running, 'failed')
    const nextReady = once(running, 'ready')
    children[0]?.stderr.write(`discard-marker${'x'.repeat(70 * 1024)}tail-marker`)
    children[0]?.exit(1)
    const [failure] = await failed as [Error]
    expect(failure.message).not.toContain('discard-marker')
    expect(failure.message).toContain('tail-marker')
    await nextReady
    expect(children).toHaveLength(2)
    await running.stop()
  })

  it('falls back from graceful shutdown to TERM and KILL', async () => {
    vi.useFakeTimers()
    const child = new FakeChild()
    attachProtocol(child, { shutdown: false })
    spawnMock.mockReturnValue(child)
    const running = supervisor()
    const ready = once(running, 'ready')
    running.start()
    await ready

    const stopping = running.stop()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(child.kill).toHaveBeenCalledWith('SIGTERM')
    await vi.advanceTimersByTimeAsync(2_000)
    await stopping
    expect(child.kill).toHaveBeenLastCalledWith('SIGKILL')
  })
})
