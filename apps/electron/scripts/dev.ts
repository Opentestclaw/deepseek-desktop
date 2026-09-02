/** Build the official application and launch the Electron shell from source. */

import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repositoryRoot = resolve(appRoot, '../..')
const requireFromApp = createRequire(join(appRoot, 'package.json'))
const electronPath = requireFromApp('electron') as string

async function run(command: string, args: readonly string[]): Promise<void> {
  await new Promise<void>((resolvePromise, reject) => {
    const child = spawn(command, [...args], { cwd: repositoryRoot, stdio: 'inherit', shell: false })
    child.once('error', reject)
    child.once('exit', (code, signal) => {
      if (code === 0) resolvePromise()
      else reject(new Error(`electron dev: ${command} failed (${code === null ? `signal ${signal ?? 'unknown'}` : `exit ${String(code)}`})`))
    })
  })
}

await run('pnpm', ['run', 'build:official'])
await run('pnpm', ['--filter', '@deepseek-ai/dsh-electron', 'run', 'build'])

const child = spawn(electronPath, [join(appRoot, 'lib/main.js')], {
  cwd: repositoryRoot,
  stdio: 'inherit',
  env: {
    ...process.env,
    DSH_ELECTRON_NODE: process.execPath,
    DSH_ELECTRON_WORKSPACE: repositoryRoot,
    DSH_REPOSITORY_ROOT: repositoryRoot,
  },
})

const stop = (): void => { child.kill('SIGTERM') }
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
const code = await new Promise<number | null>(resolvePromise => child.once('exit', resolvePromise))
process.exitCode = code ?? 1
