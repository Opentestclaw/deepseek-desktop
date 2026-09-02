/** Build an unsigned macOS arm64 Electron artifact around the official runtime. */

import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Arch, build, Platform, type Configuration } from 'electron-builder'

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repositoryRoot = resolve(appRoot, '../..')
const stagingRoot = join(appRoot, '.packaging')
const stagedApp = join(stagingRoot, 'app')
const stagedBackend = join(stagingRoot, 'backend')
const artifactRoot = join(repositoryRoot, '.artifacts/electron/mac-arm64')
const runtimeBasename = 'deepseek-harness-sdk-runtime-macos-arm64'
const runtimeProducts = [runtimeBasename, `${runtimeBasename}-rg`, `${runtimeBasename}-spawn-helper`] as const
const requireFromApp = createRequire(join(appRoot, 'package.json'))
const electronDist = join(dirname(requireFromApp.resolve('electron/package.json')), 'dist')

async function run(label: string, command: string, args: readonly string[], environment: NodeJS.ProcessEnv = process.env): Promise<void> {
  console.log(`electron package: ${label}`)
  await new Promise<void>((resolvePromise, reject) => {
    const child = spawn(command, [...args], {
      cwd: repositoryRoot,
      env: { ...environment, CI: 'true' },
      stdio: 'inherit',
      shell: false,
    })
    child.once('error', (error) => { reject(new Error(`electron package: ${label} failed to spawn`, { cause: error })) })
    child.once('exit', (code, signal) => {
      if (code === 0) resolvePromise()
      else reject(new Error(`electron package: ${label} failed (${code === null ? `signal ${signal ?? 'unknown'}` : `exit ${String(code)}`})`))
    })
  })
}

function assertStagingPath(path: string): void {
  if (path === repositoryRoot || repositoryRoot.startsWith(path + sep) || !path.startsWith(stagingRoot + sep)) {
    throw new Error(`electron package: refusing to clear unsafe staging path ${path}`)
  }
}

async function runtimeSource(): Promise<string> {
  const override = process.env.DSH_ELECTRON_RUNTIME_DIR
  if (override !== undefined && override !== '') return resolve(override)
  await run('build official Harness', 'pnpm', ['run', 'build:official'])
  await run('build macOS runtime', 'pnpm', [
    'exec', 'tsx', 'scripts/build-exe-for-python-sdk.ts',
    '--skip-build',
    '--targets=node24-macos-arm64',
  ])
  return join(repositoryRoot, 'dist-exe')
}

async function prepare(): Promise<{ readonly version: string; readonly electronVersion: string }> {
  const source = await runtimeSource()
  if (process.env.DSH_ELECTRON_RUNTIME_DIR !== undefined && process.env.DSH_ELECTRON_RUNTIME_DIR !== '') {
    await run('build Electron Main', 'pnpm', ['--filter', '@deepseek-ai/dsh-electron', 'run', 'build'])
  }
  assertStagingPath(stagedApp)
  assertStagingPath(stagedBackend)
  await rm(stagedApp, { recursive: true, force: true })
  await rm(stagedBackend, { recursive: true, force: true })
  await mkdir(stagedApp, { recursive: true })
  await mkdir(stagedBackend, { recursive: true })
  await cp(join(appRoot, 'lib'), join(stagedApp, 'lib'), { recursive: true })
  for (const product of runtimeProducts) {
    const input = join(source, product)
    const info = await stat(input)
    if (!info.isFile()) throw new Error(`electron package: runtime product is not a file: ${input}`)
    await cp(input, join(stagedBackend, product))
  }

  const appManifest = JSON.parse(await readFile(join(appRoot, 'package.json'), 'utf8')) as { version: string }
  const electronManifest = requireFromApp('electron/package.json') as { version: string }
  await writeFile(join(stagedApp, 'package.json'), `${JSON.stringify({
    name: 'deepseek-harness-desktop',
    productName: 'DeepSeek Harness',
    description: 'Official DeepSeek Harness desktop application',
    author: 'DeepSeek',
    version: appManifest.version,
    private: true,
    type: 'module',
    main: 'lib/main.js',
  }, null, 2)}\n`)
  return { version: appManifest.version, electronVersion: electronManifest.version }
}

function configuration(version: string, electronVersion: string): Configuration {
  return {
    appId: 'com.deepseek.harness',
    productName: 'DeepSeek Harness',
    electronVersion,
    electronDist,
    icon: join(repositoryRoot, 'apps/web/public/favicon.svg'),
    asar: true,
    npmRebuild: false,
    nodeGypRebuild: false,
    directories: { output: artifactRoot },
    files: ['lib/main.js', 'lib/main.js.map', 'package.json'],
    extraResources: [{ from: stagedBackend, to: 'backend', filter: [...runtimeProducts] }],
    artifactName: `DeepSeek-Harness-${version}-macos-arm64.\${ext}`,
    mac: {
      category: 'public.app-category.developer-tools',
      identity: null,
      target: [{ target: 'dmg', arch: ['arm64'] }, { target: 'zip', arch: ['arm64'] }],
    },
  }
}

const prepared = await prepare()
await rm(artifactRoot, { recursive: true, force: true })
const products = await build({
  projectDir: stagedApp,
  targets: Platform.MAC.createTarget(['dmg', 'zip'], Arch.arm64),
  config: configuration(prepared.version, prepared.electronVersion),
})
const appResources = join(artifactRoot, 'mac-arm64/DeepSeek Harness.app/Contents/Resources/backend')
for (const product of runtimeProducts) await stat(join(appResources, product))
console.log('electron package: artifacts')
for (const product of products) console.log(`  ${product}`)
