/** Real Electron smoke over the official Web profile and local backend. */

import { createRequire } from 'node:module'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ElectronApplication, Page } from 'playwright'
import { _electron as electron } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const appRoot = fileURLToPath(new URL('..', import.meta.url))
const repositoryRoot = fileURLToPath(new URL('../../..', import.meta.url))
const requireFromApp = createRequire(join(appRoot, 'package.json'))
const packagedExecutable = process.env.DSH_PACKAGED_ELECTRON

async function installedElectronPath(): Promise<string> {
  const packageRoot = dirname(requireFromApp.resolve('electron'))
  const relative = (await readFile(join(packageRoot, 'path.txt'), 'utf8')).trim()
  if (relative === '') throw new Error('electron test: electron/path.txt is empty')
  return join(packageRoot, 'dist', relative)
}

describe('Electron desktop shell', () => {
  let application: ElectronApplication
  let page: Page
  let dataRoot: string

  beforeAll(async () => {
    dataRoot = await mkdtemp(join(tmpdir(), 'dsh-electron-e2e-'))
    const developmentEnvironment = packagedExecutable === undefined
      ? {
        DSH_ELECTRON_NODE: process.execPath,
        DSH_ELECTRON_WORKSPACE: repositoryRoot,
        DSH_REPOSITORY_ROOT: repositoryRoot,
      }
      : {}
    application = await electron.launch({
      executablePath: packagedExecutable ?? await installedElectronPath(),
      args: [
        `--user-data-dir=${join(dataRoot, 'electron')}`,
        ...packagedExecutable === undefined ? [join(appRoot, 'lib/main.js')] : [],
      ],
      cwd: repositoryRoot,
      env: {
        ...process.env,
        DEEPSEEK_API_KEY: '',
        ...developmentEnvironment,
        DSH_HOME: join(dataRoot, 'harness'),
        FORCE_COLOR: '0',
        LANG: 'en_US.UTF-8',
      },
    })
    page = await application.firstWindow({ timeout: 90_000 })
    const ready = page.getByText(/^(?:New session|新会话)$/i, { exact: true }).first()
    const pluginFailure = page.getByText('Failed to load plugins', { exact: true }).first()
    try {
      await ready.or(pluginFailure).first().waitFor({ timeout: 90_000 })
    } catch (error) {
      throw new Error(`electron test: client did not become ready:\n${await page.locator('body').innerText()}`, { cause: error })
    }
    if (await pluginFailure.isVisible()) {
      throw new Error(`electron test: client plugin startup failed:\n${await page.locator('body').innerText()}`)
    }
  })

  afterAll(async () => {
    await application?.close()
    if (dataRoot !== undefined) await rm(dataRoot, { recursive: true, force: true })
  })

  it('loads the official client while keeping Node unavailable', async () => {
    await expect.poll(() => page.title()).toMatch(/DeepSeek Harness/)
    const surface = await page.evaluate(() => ({
      host: location.hostname,
      process: typeof Reflect.get(globalThis, 'process'),
      require: typeof Reflect.get(globalThis, 'require'),
      renderedChildren: document.querySelector('#root')?.childElementCount ?? 0,
    }))
    expect(surface).toMatchObject({ host: '127.0.0.1', require: 'undefined' })
    expect(surface.renderedChildren).toBeGreaterThan(0)
  })
})
