/** Build unsigned macOS and Windows Electron artifacts with a deployed dsh backend. */

import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { Arch, build, Platform, type Configuration } from 'electron-builder'

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repositoryRoot = resolve(appRoot, '../..')
const stagingRoot = join(appRoot, '.packaging')
const stagedApp = join(stagingRoot, 'app')
const stagedBackend = join(stagingRoot, 'backend')
const artifactRoot = join(repositoryRoot, '.artifacts/electron')
const runtimePackage = '@deepseek-ai/dsh-electron-runtime'
const requireFromApp = createRequire(join(appRoot, 'package.json'))
const brandIcon = join(repositoryRoot, 'apps/web/public/favicon.svg')

type RequestedPlatform = 'mac' | 'win' | 'all'

function requestedPlatform(): RequestedPlatform {
  const { values } = parseArgs({
    options: { platform: { type: 'string' } },
    strict: true,
  })
  const value = values.platform
  if (value === 'mac' || value === 'win' || value === 'all') return value
  throw new Error('electron package: --platform must be mac, win, or all')
}

function pnpmBin(): string {
  return process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
}

async function run(label: string, command: string, args: string[]): Promise<void> {
  console.log(`electron package: ${label}`)
  await new Promise<void>((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd: repositoryRoot,
      env: { ...process.env, CI: 'true' },
      stdio: 'inherit',
      shell: false,
    })
    child.once('error', (error) => { reject(new Error(`electron package: ${label} failed to spawn`, { cause: error })) })
    child.once('exit', (code, signal) => {
      if (code === 0) resolvePromise()
      else reject(new Error(`electron package: ${label} failed (${code === null ? `signal ${signal ?? 'unknown'}` : `exit ${code}`})`))
    })
  })
}

function assertStagingPath(path: string): void {
  if (path === repositoryRoot || repositoryRoot.startsWith(path + sep) || !path.startsWith(stagingRoot + sep)) {
    throw new Error(`electron package: refusing to clear unsafe staging path ${path}`)
  }
}

async function prepare(): Promise<{ readonly version: string; readonly electronVersion: string }> {
  await run('build repository libraries', pnpmBin(), ['run', 'build:lib'])
  await run('build Electron entries', pnpmBin(), ['--filter', '@deepseek-ai/dsh-electron', 'run', 'build'])
  const rendererHtml = await readFile(join(appRoot, 'dist/index.html'), 'utf8')
  if (rendererHtml.includes('="/assets/')) {
    throw new Error('electron package: Renderer assets must use paths relative to the packaged HTML file')
  }

  assertStagingPath(stagedApp)
  assertStagingPath(stagedBackend)
  await rm(stagedApp, { recursive: true, force: true })
  await rm(stagedBackend, { recursive: true, force: true })
  await mkdir(stagedApp, { recursive: true })
  await cp(join(appRoot, 'lib'), join(stagedApp, 'lib'), { recursive: true })
  await cp(join(appRoot, 'dist'), join(stagedApp, 'dist'), { recursive: true })

  const appManifest = JSON.parse(await readFile(join(appRoot, 'package.json'), 'utf8')) as { version: string }
  const electronManifest = requireFromApp('electron/package.json') as { version: string }
  await writeFile(join(stagedApp, 'package.json'), `${JSON.stringify({
    name: 'deepseek-desktop',
    productName: 'DeepSeek Desktop',
    description: 'DeepSeek Harness desktop client',
    author: 'OpenTestClaw',
    version: appManifest.version,
    private: true,
    type: 'module',
    main: 'lib/main.js',
  }, null, 2)}\n`)

  await run('deploy packaged backend', pnpmBin(), [
    '--config.inject-workspace-packages=true',
    '--config.node-linker=hoisted',
    '--config.strict-dep-builds=false',
    '--filter', runtimePackage,
    '--prod',
    'deploy', stagedBackend,
    '--ignore-scripts',
  ])
  await rm(join(stagedBackend, 'node_modules/.pnpm'), { recursive: true, force: true })
  await rm(join(stagedBackend, 'node_modules/.bin'), { recursive: true, force: true })
  const cli = await stat(join(stagedBackend, 'node_modules/@deepseek-ai/dsh/lib/bin.js'))
  if (!cli.isFile()) throw new Error('electron package: deployed backend is missing the dsh CLI')
  return { version: appManifest.version, electronVersion: electronManifest.version }
}

async function assertPackagedBackend(resources: string): Promise<void> {
  const cli = await stat(join(resources, 'backend/node_modules/@deepseek-ai/dsh/lib/bin.js'))
  if (!cli.isFile()) throw new Error(`electron package: packaged backend is missing the dsh CLI under ${resources}`)
}

function configuration(output: string, version: string, electronVersion: string): Configuration {
  return {
    appId: 'com.opentestclaw.deepseek-desktop',
    productName: 'DeepSeek Desktop',
    electronVersion,
    icon: brandIcon,
    asar: true,
    npmRebuild: false,
    nodeGypRebuild: false,
    directories: { output },
    files: ['lib/**/*', 'dist/**/*', 'package.json'],
    extraResources: [
      { from: stagedBackend, to: 'backend', filter: ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml'] },
      { from: join(stagedBackend, 'node_modules'), to: 'backend/node_modules', filter: ['**/*'] },
    ],
    artifactName: `DeepSeek-Desktop-${version}-\${os}-\${arch}.\${ext}`,
    mac: {
      category: 'public.app-category.developer-tools',
      identity: null,
    },
    win: {
      signExecutable: false,
    },
    nsis: {
      oneClick: false,
      allowToChangeInstallationDirectory: true,
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
    },
  }
}

async function packageMac(version: string, electronVersion: string): Promise<string[]> {
  const output = join(artifactRoot, 'mac-arm64')
  await rm(output, { recursive: true, force: true })
  const products = await build({
    projectDir: stagedApp,
    targets: Platform.MAC.createTarget(['dmg', 'zip'], Arch.arm64),
    config: configuration(output, version, electronVersion),
  })
  await assertPackagedBackend(join(output, 'mac-arm64/DeepSeek Desktop.app/Contents/Resources'))
  return products
}

async function packageWindows(version: string, electronVersion: string): Promise<string[]> {
  const output = join(artifactRoot, 'windows-x64')
  await rm(output, { recursive: true, force: true })
  const products = await build({
    projectDir: stagedApp,
    targets: Platform.WINDOWS.createTarget(['nsis', 'zip'], Arch.x64),
    config: configuration(output, version, electronVersion),
  })
  await assertPackagedBackend(join(output, 'win-unpacked/resources'))
  return products
}

const platform = requestedPlatform()
const prepared = await prepare()
const products: string[] = []
if (platform === 'mac' || platform === 'all') products.push(...await packageMac(prepared.version, prepared.electronVersion))
if (platform === 'win' || platform === 'all') products.push(...await packageWindows(prepared.version, prepared.electronVersion))
console.log('electron package: artifacts')
for (const product of products) console.log(`  ${product}`)
