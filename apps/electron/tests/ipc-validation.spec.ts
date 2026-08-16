import { describe, expect, it } from 'vitest'
import {
  isTrustedIpcSender,
  parseApiInvocation,
  parseApiResponse,
  parseCancelToken,
  parseConnectionCall,
  parseNativeRequest,
} from '../src/main/ipc-validation.ts'

const listRequest = {
  type: 'client-request',
  rpcId: 'list',
  method: 'session.list',
  payload: {},
}

describe('Electron Main IPC validation', () => {
  it('admits only the expected WebContents top frame and renderer origin', () => {
    const sender = {}
    const frame = {}
    const facts = {
      sender,
      expectedSender: sender,
      senderFrame: frame,
      mainFrame: frame,
      senderFrameUrl: 'http://127.0.0.1:5173/settings',
      rendererOrigin: 'http://127.0.0.1:5173',
    }
    expect(isTrustedIpcSender(facts)).toBe(true)
    expect(isTrustedIpcSender({ ...facts, expectedSender: {} })).toBe(false)
    expect(isTrustedIpcSender({ ...facts, mainFrame: {} })).toBe(false)
    expect(isTrustedIpcSender({ ...facts, senderFrameUrl: 'http://attacker.invalid/' })).toBe(false)
    expect(isTrustedIpcSender({ ...facts, senderFrameUrl: 'not a URL' })).toBe(false)
  })

  it('matches generic ApiProxy methods to envelopes and reserves native operations', () => {
    expect(parseApiInvocation('session.list', listRequest)).toEqual(listRequest)
    expect(() => parseApiInvocation('host.describe', listRequest)).toThrow(/does not match/)
    expect(() => parseApiInvocation('desktop.fake', { ...listRequest, method: 'desktop.fake' })).toThrow(/does not match/)
    expect(() => parseApiInvocation('host.openPath', {
      ...listRequest, method: 'host.openPath', payload: { path: '/tmp' },
    })).toThrow(/dedicated IPC/)
  })

  it('validates response, Connection, native, and cancellation parameters', () => {
    const response = { type: 'client-response', rpcId: 'answer', result: { ok: true, value: {} } }
    expect(parseApiResponse(response)).toEqual(response)
    expect(() => parseApiResponse({ rpcId: 'answer' })).toThrow()

    const call = { channel: '/rpc', endpoint: 'echo/run', request: { ...listRequest, method: 'echo/run' } }
    expect(parseConnectionCall(call)).toEqual(call)
    expect(() => parseConnectionCall({ channel: '/rpc' })).toThrow()

    const native = { ...listRequest, method: 'host.pickDirectory' }
    expect(parseNativeRequest(native, 'host.pickDirectory')).toEqual(native)
    expect(() => parseNativeRequest(native, 'host.openPath')).toThrow(/expected host.openPath/)
    expect(parseCancelToken('rpc-id')).toBe('rpc-id')
    expect(parseCancelToken(1)).toBeUndefined()
  })
})
