/** Select the source-checkout or packaged Harness backend. */

import { accessSync, constants } from 'node:fs'
import { join, resolve } from 'node:path'

/** Child process inputs owned by Electron Main. */
export interface BackendCommand {
  readonly executable: string
  readonly args: readonly string[]
  readonly cwd: string
  readonly environment?: NodeJS.ProcessEnv
}

/** Inputs used to resolve the desktop backend. */
export interface DesktopRuntimeOptions {
  readonly environment: NodeJS.ProcessEnv
  readonly homePath: string
  readonly isPackaged: boolean
  readonly resourcesPath: string
}

function requiredEnvironment(environment: NodeJS.ProcessEnv, name: string): string {
  const value = environment[name]
  if (value === undefined || value === '') throw new Error(`electron: missing ${name}`)
  return value
}

function assertExecutable(path: string): void {
  try {
    accessSync(path, constants.X_OK)
  } catch (error) {
    throw new Error(`electron: packaged Harness runtime is not executable at ${path}`, { cause: error })
  }
}

/** Resolve the child command that serves the authenticated desktop page. */
export function resolveBackendCommand(options: DesktopRuntimeOptions): BackendCommand {
  const cwd = resolve(options.environment.DSH_ELECTRON_WORKSPACE ?? options.homePath)
  const appArgs = ['--profile', 'web', '--port', '0', '--no-open'] as const
  if (!options.isPackaged) {
    const repositoryRoot = requiredEnvironment(options.environment, 'DSH_REPOSITORY_ROOT')
    return {
      executable: requiredEnvironment(options.environment, 'DSH_ELECTRON_NODE'),
      args: ['--import', 'tsx/esm', join(repositoryRoot, 'apps/cli/src/bin.ts'), ...appArgs],
      cwd,
    }
  }

  const executable = join(options.resourcesPath, 'backend/deepseek-harness-sdk-runtime-macos-arm64')
  assertExecutable(executable)
  return { executable, args: appArgs, cwd }
}

/** Accept only navigation within the exact local backend origin. */
export function isTrustedBackendUrl(value: string, backendUrl: string): boolean {
  try {
    const actual = new URL(value)
    const backend = new URL(backendUrl)
    return actual.protocol === 'http:' && actual.origin === backend.origin
  } catch {
    return false
  }
}
