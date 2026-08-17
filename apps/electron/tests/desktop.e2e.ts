/** Real Electron smoke over the desktop profile and sandboxed preload bridge. */

import { createRequire } from 'node:module'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ElectronApplication, Page } from 'playwright'
import { _electron as electron } from 'playwright'
import { createServer, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const APP_ROOT = fileURLToPath(new URL('..', import.meta.url))
const REPOSITORY_ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const PACKAGED_EXECUTABLE = process.env.DSH_PACKAGED_ELECTRON
const requireFromApp = createRequire(join(APP_ROOT, 'package.json'))

async function installedElectronPath(): Promise<string> {
  const packageRoot = dirname(requireFromApp.resolve('electron'))
  try {
    const relative = (await readFile(join(packageRoot, 'path.txt'), 'utf8')).trim()
    if (relative === '') throw new Error('path.txt is empty')
    return join(packageRoot, 'dist', relative)
  } catch (error) {
    throw new Error('electron test: Electron binary is not installed; run pnpm install with network access', { cause: error })
  }
}

describe('electron desktop client', () => {
  let app: ElectronApplication
  let page: Page
  let server: ViteDevServer | undefined
  let dataRoot: string

  beforeAll(async () => {
    dataRoot = await mkdtemp(join(tmpdir(), 'dsh-electron-e2e-'))
    let executablePath: string
    let args: string[]
    let developmentEnvironment: Record<string, string> = {}
    if (PACKAGED_EXECUTABLE !== undefined) {
      executablePath = PACKAGED_EXECUTABLE
      args = [`--user-data-dir=${join(dataRoot, 'electron')}`]
    } else {
      server = await createServer({
        configFile: join(APP_ROOT, 'vite.config.ts'),
        logLevel: 'error',
      })
      await server.listen()
      const rendererUrl = server.resolvedUrls?.local[0]
      if (rendererUrl === undefined) throw new Error('electron test: Vite published no renderer URL')
      executablePath = await installedElectronPath()
      args = [
        `--user-data-dir=${join(dataRoot, 'electron')}`,
        join(APP_ROOT, 'lib/main.js'),
      ]
      developmentEnvironment = {
        DSH_ELECTRON_RENDERER_URL: rendererUrl,
        DSH_ELECTRON_NODE: process.execPath,
        DSH_REPOSITORY_ROOT: REPOSITORY_ROOT,
      }
    }
    app = await electron.launch({
      executablePath,
      args,
      cwd: REPOSITORY_ROOT,
      env: {
        ...process.env,
        ...developmentEnvironment,
        DSH_HOME: dataRoot,
        DEEPSEEK_API_KEY: '',
        FORCE_COLOR: '0',
        LANG: 'en_US.UTF-8',
      },
    })
    page = await app.firstWindow()
    const rendererErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') rendererErrors.push(message.text())
    })
    page.on('pageerror', (error) => { rendererErrors.push(error.stack ?? error.message) })
    try {
      await page.locator('#root > *').first().waitFor({ timeout: 60_000 })
    } catch (error) {
      const state = await page.evaluate(() => ({
        body: document.body.textContent,
        readyState: document.readyState,
        root: document.getElementById('root')?.innerHTML,
      }))
      throw new Error(`electron test: Renderer did not mount: ${JSON.stringify({ rendererErrors, state })}`, { cause: error })
    }
  })

  afterAll(async () => {
    await app?.close()
    await server?.close()
    if (dataRoot !== undefined) await rm(dataRoot, { recursive: true, force: true })
  })

  it('isolates Node and exposes only fixed bridge operations', async () => {
    const surface = await page.evaluate(() => {
      const root = globalThis as typeof globalThis & {
        dshDesktop?: Record<string, Record<string, unknown>>
        ipcRenderer?: unknown
        process?: Record<string, unknown>
        require?: unknown
      }
      const bridge = root.dshDesktop
      const rendererProcess = root.process
      return {
        process: typeof root.process,
        processCapabilities: {
          binding: typeof rendererProcess?.binding,
          dlopen: typeof rendererProcess?.dlopen,
          getBuiltinModule: typeof rendererProcess?.getBuiltinModule,
          mainModule: typeof (rendererProcess === undefined ? undefined : Reflect.get(rendererProcess, 'mainModule')),
        },
        require: typeof root.require,
        ipcRenderer: typeof root.ipcRenderer,
        groups: bridge === undefined ? [] : Object.keys(bridge).sort(),
        api: bridge === undefined ? [] : Object.keys(bridge.api ?? {}).sort(),
        events: bridge === undefined ? [] : Object.keys(bridge.events ?? {}).sort(),
        native: bridge === undefined ? [] : Object.keys(bridge.native ?? {}).sort(),
        rpc: bridge === undefined ? [] : Object.keys(bridge.rpc ?? {}).sort(),
        window: bridge === undefined ? [] : Object.keys(bridge.window ?? {}).sort(),
      }
    })
    expect(surface).toEqual({
      process: PACKAGED_EXECUTABLE === undefined ? 'object' : 'undefined',
      processCapabilities: {
        binding: 'undefined',
        dlopen: 'undefined',
        getBuiltinModule: 'undefined',
        mainModule: 'undefined',
      },
      require: 'undefined',
      ipcRenderer: 'undefined',
      groups: ['api', 'events', 'native', 'rpc', 'window'],
      api: ['cancel', 'invoke', 'respond'],
      events: ['subscribeHost', 'subscribeMux'],
      native: ['openPath', 'pickDirectory'],
      rpc: ['call'],
      window: ['close', 'minimize', 'toggleMaximize'],
    })
  })

  it('uses the preload carrier to reach the real desktop profile', async () => {
    const response = await page.evaluate(async () => {
      const bridge = (globalThis as typeof globalThis & {
        dshDesktop: {
          api: {
            invoke: (method: string, request: unknown) => Promise<unknown>
          }
        }
      }).dshDesktop
      return await bridge.api.invoke('session.list', {
        type: 'client-request',
        rpcId: crypto.randomUUID(),
        method: 'session.list',
        payload: {},
      })
    })
    expect(response).toMatchObject({
      type: 'server-response',
      result: { ok: true, value: { items: [] } },
    })

    const settingsMutation = await page.evaluate(async () => {
      const bridge = (globalThis as typeof globalThis & {
        dshDesktop: {
          api: {
            invoke: (method: string, request: unknown) => Promise<unknown>
          }
        }
      }).dshDesktop
      return await bridge.api.invoke('settings.mutate', {
        type: 'client-request',
        rpcId: crypto.randomUUID(),
        method: 'settings.mutate',
        payload: {
          ns: 'ui-theme',
          ops: [{ op: 'set', path: ['preference'], value: 'dark' }],
        },
      })
    })
    expect(settingsMutation, JSON.stringify(settingsMutation)).toMatchObject({
      type: 'server-response',
      result: { ok: true },
    })

    const rejected = await page.evaluate(async () => {
      const bridge = (globalThis as typeof globalThis & {
        dshDesktop: {
          api: {
            invoke: (method: string, request: unknown) => Promise<unknown>
          }
        }
      }).dshDesktop
      try {
        await bridge.api.invoke('session.list', {
          type: 'client-request', rpcId: crypto.randomUUID(), method: 'host.describe', payload: {},
        })
        return false
      } catch {
        return true
      }
    })
    expect(rejected).toBe(true)
  })

  it('renders the desktop capability page with honest unavailable states', async () => {
    const welcome = page.getByRole('dialog', { name: /Internal Testing Notice|内测声明/ })
    await welcome.waitFor({ timeout: 30_000 })
    await welcome.getByRole('button', { name: /Continue|继续/ }).click()
    await welcome.waitFor({ state: 'detached' })
    const onboarding = page.getByRole('dialog', { name: /Add an API key to get started|添加一个 API Key 开始使用/ })
    await onboarding.waitFor({ timeout: 30_000 })
    await onboarding.getByRole('button', { name: /Configure later|稍后配置/ }).click()
    await onboarding.waitFor({ state: 'detached' })
    const settings = page.getByRole('button', { name: /Settings|设置/ })
    await settings.waitFor({ timeout: 30_000 })
    await settings.click()
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    await dialog.getByRole('button', { name: /Desktop capabilities|桌面能力/ }).click()
    const section = dialog.locator('[data-dream-slot="desktop-capabilities"]')
    await section.waitFor()
    await expect.poll(() => section.locator('[data-state="available"]').count()).toBe(1)
    await expect.poll(() => section.locator('[data-state="unavailable"]').count()).toBe(7)
    expect(await section.textContent()).toMatch(/stdio JSON-RPC/)
    expect(await section.textContent()).toMatch(/Cloud \/ Worktree/)
  })
})
