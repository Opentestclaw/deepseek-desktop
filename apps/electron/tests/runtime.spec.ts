import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isTrustedRendererUrl, resolveDesktopRuntime } from '../src/main/runtime.ts'

describe('Electron desktop runtime locations', () => {
  it('keeps development on the repository source launcher', () => {
    expect(resolveDesktopRuntime({
      appPath: '/app',
      cwd: '/cwd',
      environment: {
        DSH_ELECTRON_NODE: '/node',
        DSH_ELECTRON_RENDERER_URL: 'http://127.0.0.1:5173/',
        DSH_REPOSITORY_ROOT: '/repository',
      },
      executablePath: '/electron',
      isPackaged: false,
      resourcesPath: '/resources',
    })).toEqual({
      rendererUrl: 'http://127.0.0.1:5173/',
      child: {
        executable: '/node',
        args: ['--import', 'tsx/esm', join('/repository', 'apps/cli/src/bin.ts'), '--profile', 'desktop'],
        cwd: '/repository',
      },
    })
  })

  it('uses packaged Renderer and backend resources', () => {
    const runtime = resolveDesktopRuntime({
      appPath: '/resources/app.asar',
      cwd: '/workspace',
      environment: {},
      executablePath: '/applications/deepseek-desktop',
      isPackaged: true,
      resourcesPath: '/resources',
    })
    expect(runtime.rendererUrl).toBe('file:///resources/app.asar/dist/index.html')
    expect(runtime.child).toEqual({
      executable: '/applications/deepseek-desktop',
      args: [
        '--expose-internals',
        '/resources/backend/node_modules/@deepseek-ai/dsh/lib/bin.js',
        '--profile',
        'desktop',
      ],
      cwd: '/workspace',
      environment: { ELECTRON_RUN_AS_NODE: '1' },
    })
  })

  it('matches development origins but only the packaged file path', () => {
    expect(isTrustedRendererUrl('http://127.0.0.1:5173/settings', 'http://127.0.0.1:5173/')).toBe(true)
    expect(isTrustedRendererUrl('http://attacker.invalid/', 'http://127.0.0.1:5173/')).toBe(false)
    expect(isTrustedRendererUrl('file:///resources/app.asar/dist/index.html#settings', 'file:///resources/app.asar/dist/index.html')).toBe(true)
    expect(isTrustedRendererUrl('file:///tmp/attacker.html', 'file:///resources/app.asar/dist/index.html')).toBe(false)
  })
})
