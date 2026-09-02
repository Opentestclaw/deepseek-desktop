import { describe, expect, it } from 'vitest'
import { BackendSupervisor, parseBackendUrl } from '../src/main/backend.ts'

describe('desktop backend supervisor', () => {
  it('accepts only authenticated loopback readiness lines', () => {
    expect(parseBackendUrl('dsh web: http://127.0.0.1:4321/?token=secret')).toBe('http://127.0.0.1:4321/?token=secret')
    expect(parseBackendUrl('dsh web: http://127.0.0.1:4321/?token=secret (LAN: http://10.0.0.2:4321/?token=secret)'))
      .toBe('http://127.0.0.1:4321/?token=secret')
    expect(parseBackendUrl('dsh web: http://127.0.0.1:4321/')).toBeUndefined()
    expect(parseBackendUrl('dsh web: https://example.com:4321/?token=secret')).toBeUndefined()
    expect(parseBackendUrl('noise')).toBeUndefined()
  })

  it('starts at readiness and terminates the owned child', async () => {
    const supervisor = new BackendSupervisor({
      executable: process.execPath,
      args: ['-e', "console.log('dsh web: http://127.0.0.1:4321/?token=test'); setInterval(() => {}, 1000)"],
      cwd: process.cwd(),
    }, { onUnexpectedExit: () => { throw new Error('unexpected exit') } })
    await expect(supervisor.start()).resolves.toBe('http://127.0.0.1:4321/?token=test')
    await expect(supervisor.stop()).resolves.toBeUndefined()
  })
})
