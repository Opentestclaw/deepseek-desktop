/** Build Electron host entries, start Vite, then launch the development app. */

import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import { createServer } from 'vite'

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repositoryRoot = resolve(appRoot, '../..')
const requireFromApp = createRequire(join(appRoot, 'package.json'))
const electronPath = requireFromApp('electron') as string

const build = spawn('pnpm', ['-w', 'run', 'build:lib'], {
  cwd: repositoryRoot,
  stdio: 'inherit',
  shell: process.platform === 'win32',
})
const buildCode = await new Promise<number | null>(resolve => build.once('exit', resolve))
if (buildCode !== 0) process.exit(buildCode ?? 1)

const electronBuild = spawn('pnpm', ['--filter', '@deepseek-ai/dsh-electron', 'run', 'build:host'], {
  cwd: repositoryRoot,
  stdio: 'inherit',
  shell: process.platform === 'win32',
})
const electronBuildCode = await new Promise<number | null>(resolve => electronBuild.once('exit', resolve))
if (electronBuildCode !== 0) process.exit(electronBuildCode ?? 1)

const server = await createServer({ configFile: join(appRoot, 'vite.config.ts') })
await server.listen()
const address = server.resolvedUrls?.local[0]
if (address === undefined) throw new Error('electron: Vite did not publish a local URL')

const child = spawn(electronPath, [join(appRoot, 'lib/main.js')], {
  cwd: repositoryRoot,
  stdio: 'inherit',
  env: {
    ...process.env,
    DSH_ELECTRON_RENDERER_URL: address,
    DSH_ELECTRON_NODE: process.execPath,
    DSH_REPOSITORY_ROOT: repositoryRoot,
  },
})

const stop = (): void => { child.kill('SIGTERM') }
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
const code = await new Promise<number | null>(resolve => child.once('exit', resolve))
await server.close()
process.exitCode = code ?? 1
