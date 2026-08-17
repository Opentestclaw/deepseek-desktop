/** Resolve development and packaged Renderer/backend launch locations. */

import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { HarnessChildOptions } from './jsonrpc-child.ts'

/** Inputs owned by Electron Main when selecting its runtime resources. */
export interface DesktopRuntimeOptions {
  readonly appPath: string
  readonly cwd: string
  readonly environment: NodeJS.ProcessEnv
  readonly executablePath: string
  readonly isPackaged: boolean
  readonly resourcesPath: string
}

/** Renderer URL and backend child command for one Electron launch. */
export interface DesktopRuntime {
  readonly rendererUrl: string
  readonly child: HarnessChildOptions
}

function requiredEnvironment(environment: NodeJS.ProcessEnv, name: string): string {
  const value = environment[name]
  if (value === undefined || value === '') throw new Error(`electron: missing ${name}`)
  return value
}

/** Select repository development inputs or packaged resources without mixing the two layouts. */
export function resolveDesktopRuntime(options: DesktopRuntimeOptions): DesktopRuntime {
  if (!options.isPackaged) {
    const repositoryRoot = requiredEnvironment(options.environment, 'DSH_REPOSITORY_ROOT')
    return {
      rendererUrl: requiredEnvironment(options.environment, 'DSH_ELECTRON_RENDERER_URL'),
      child: {
        executable: requiredEnvironment(options.environment, 'DSH_ELECTRON_NODE'),
        args: ['--import', 'tsx/esm', join(repositoryRoot, 'apps/cli/src/bin.ts'), '--profile', 'desktop'],
        cwd: repositoryRoot,
      },
    }
  }

  const backendRoot = join(options.resourcesPath, 'backend')
  return {
    rendererUrl: pathToFileURL(join(options.appPath, 'dist/index.html')).href,
    child: {
      executable: options.executablePath,
      args: [
        '--expose-internals',
        join(backendRoot, 'node_modules/@deepseek-ai/dsh/lib/bin.js'),
        '--profile',
        'desktop',
      ],
      cwd: options.cwd,
      environment: { ELECTRON_RUN_AS_NODE: '1' },
    },
  }
}

/** Match the exact packaged file or the development server origin. */
export function isTrustedRendererUrl(actualValue: string, expectedValue: string): boolean {
  try {
    const actual = new URL(actualValue)
    const expected = new URL(expectedValue)
    if (expected.protocol === 'file:') {
      return actual.protocol === 'file:' && actual.host === expected.host && actual.pathname === expected.pathname
    }
    return actual.origin === expected.origin
  } catch {
    return false
  }
}
