import { beforeAll, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  expose: vi.fn(),
  invoke: vi.fn(async () => ({ ok: true })),
  send: vi.fn(),
  on: vi.fn(),
  removeListener: vi.fn(),
}))

vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: mocks.expose },
  ipcRenderer: {
    invoke: mocks.invoke,
    send: mocks.send,
    on: mocks.on,
    removeListener: mocks.removeListener,
  },
}))

describe('Electron preload allowlist', () => {
  let bridge: Record<string, Record<string, (...args: unknown[]) => unknown>>

  beforeAll(async () => {
    await import('../src/preload.ts')
    bridge = mocks.expose.mock.calls[0]?.[1] as typeof bridge
  })

  it('exposes only fixed operation groups and never a generic channel sender', () => {
    expect(mocks.expose).toHaveBeenCalledWith('dshDesktop', expect.any(Object))
    expect(Object.keys(bridge).sort()).toEqual(['api', 'events', 'native', 'rpc', 'window'])
    expect(Object.keys(bridge.api ?? {}).sort()).toEqual(['cancel', 'invoke', 'respond'])
    expect(Object.keys(bridge.events ?? {}).sort()).toEqual(['subscribeHost', 'subscribeMux'])
    expect(Object.keys(bridge.native ?? {}).sort()).toEqual(['openPath', 'pickDirectory'])
    expect(Object.keys(bridge.rpc ?? {})).toEqual(['call'])
    expect(Object.keys(bridge.window ?? {}).sort()).toEqual(['close', 'minimize', 'toggleMaximize'])
  })

  it('uses constant IPC channels and strips IpcRendererEvent from subscriptions', async () => {
    const request = { type: 'client-request', rpcId: 'one', method: 'session.list', payload: {} }
    await bridge.api?.invoke?.('session.list', request)
    expect(mocks.invoke).toHaveBeenCalledWith('dsh:api:invoke', 'session.list', request)
    bridge.api?.cancel?.('one')
    expect(mocks.send).toHaveBeenCalledWith('dsh:api:cancel', 'one')

    const listener = vi.fn()
    const unsubscribe = bridge.events?.subscribeMux?.(listener) as () => void
    const wrapped = mocks.on.mock.calls.find(call => call[0] === 'dsh:event:mux')?.[1] as
      | ((event: unknown, message: unknown) => void)
      | undefined
    const message = { type: 'server-request', rpcId: 'event', method: 'session/event', payload: {} }
    wrapped?.({ sender: 'must-not-leak' }, message)
    expect(listener).toHaveBeenCalledWith(message)
    unsubscribe()
    expect(mocks.removeListener).toHaveBeenCalledWith('dsh:event:mux', wrapped)
  })
})
