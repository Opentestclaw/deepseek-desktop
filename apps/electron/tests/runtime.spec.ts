import { describe, expect, it } from 'vitest'
import { isTrustedBackendUrl, resolveBackendCommand } from '../src/main/runtime.ts'

describe('desktop runtime', () => {
  it('launches the source Web profile on an operating-system port', () => {
    expect(resolveBackendCommand({
      environment: {
        DSH_ELECTRON_NODE: '/node',
        DSH_ELECTRON_WORKSPACE: '/workspace',
        DSH_REPOSITORY_ROOT: '/repository',
      },
      homePath: '/home',
      isPackaged: false,
      resourcesPath: '/resources',
    })).toEqual({
      executable: '/node',
      args: [
        '--import', 'tsx/esm', '/repository/apps/cli/src/bin.ts',
        '--profile', 'web', '--port', '0', '--no-open',
      ],
      cwd: '/workspace',
    })
  })

  it('requires exact local origin navigation', () => {
    const backend = 'http://127.0.0.1:4321/?token=secret'
    expect(isTrustedBackendUrl('http://127.0.0.1:4321/settings', backend)).toBe(true)
    expect(isTrustedBackendUrl('https://127.0.0.1:4321/', backend)).toBe(false)
    expect(isTrustedBackendUrl('http://127.0.0.1:4322/', backend)).toBe(false)
    expect(isTrustedBackendUrl('https://example.com/', backend)).toBe(false)
  })
})
