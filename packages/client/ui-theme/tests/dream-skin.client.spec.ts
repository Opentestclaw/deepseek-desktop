import { describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { strToU8, zipSync } from 'fflate'
import { Context } from '@deepseek-ai/cordis'
import { stubSettingsScope } from '@deepseek-ai/dsh-client-test-runtime'
import type { ThemeSettings } from '@deepseek-ai/dsh-client-ui-theme/client'
import { ThemeRuntime } from '@deepseek-ai/dsh-client-ui-theme/client'
import { parseDreamSkinPackage, type DreamSkinPackageInput } from '../src/client/dream-skin.ts'
import { createDreamSkinStorage, type DreamSkinStorage } from '../src/client/dream-skin-storage.ts'

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0, 0, 0])
const WEBP = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])

function zipInput(files: Record<string, Uint8Array>, name = 'theme.zip'): DreamSkinPackageInput {
  return { name, base64: bytesToBase64(zipSync(files, { level: 0 })) }
}

function zipClaimingExpandedSize(size: number): DreamSkinPackageInput {
  const zip = zipSync({ huge: Uint8Array.of(1) }, { level: 0 })
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
  view.setUint32(22, size, true)
  const central = zip.findIndex((_, index) => view.getUint32(index, true) === 0x02014b50)
  view.setUint32(central + 24, size, true)
  return { name: 'huge.zip', base64: bytesToBase64(zip) }
}

function packageInput(overrides: {
  css?: string
  theme?: Record<string, unknown>
  extra?: Record<string, Uint8Array>
  prefix?: string
  fileName?: string
  imageName?: string
  imageBytes?: Uint8Array
} = {}): DreamSkinPackageInput {
  const imageName = overrides.imageName ?? 'background.png'
  const theme = {
    schemaVersion: 1,
    id: 'aurora.test',
    name: 'Aurora',
    image: imageName,
    appearance: 'dark',
    colors: {
      background: '#101827', panel: '#172033', panelAlt: '#22304a', accent: '#789cff',
      accentAlt: '#a78bfa', secondary: '#60a5fa', highlight: '#fbbf24', text: '#f8fafc',
      muted: '#cbd5e1', line: '#64748b',
    },
    art: { focusX: 0.25, focusY: 0.75, safeArea: 'left', taskMode: 'ambient' },
    ...overrides.theme,
  }
  const prefix = overrides.prefix ?? ''
  const zip = zipSync({
    [`${prefix}theme.json`]: strToU8(JSON.stringify(theme)),
    [`${prefix}theme.css`]: strToU8(overrides.css ?? '[data-ds-part="main"] { background-color: var(--ds-theme-color-panel); border-radius: 16px; }'),
    [`${prefix}${imageName}`]: overrides.imageBytes ?? PNG,
    ...overrides.extra,
  }, { level: 0 })
  return { name: overrides.fileName ?? 'aurora.zip', base64: bytesToBase64(zip) }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

function officialPackageInput(options: {
  theme?: Record<string, unknown>
  css?: string
  imageName?: string
  imageBytes?: Uint8Array
  extra?: Record<string, Uint8Array>
  invalidHash?: boolean
  mutateManifest?: (manifest: Record<string, unknown>) => void
} | boolean = {}): DreamSkinPackageInput {
  const normalized = typeof options === 'boolean' ? { invalidHash: options } : options
  const imageName = normalized.imageName ?? 'background.png'
  const themeObject = {
    schemaVersion: 1, id: 'aurora.official', name: 'Aurora Official', image: imageName,
    ...normalized.theme,
  }
  const theme = strToU8(JSON.stringify(themeObject))
  const css = strToU8(normalized.css ?? '[data-ds-part="composer"] { border-color: var(--ds-theme-color-line); }')
  const payload = new Map<string, Uint8Array>([
    ['theme.json', theme], ['theme.css', css], [imageName, normalized.imageBytes ?? PNG],
    ...Object.entries(normalized.extra ?? {}),
  ])
  const files = [...payload].filter(([path]) => path !== 'manifest.sig').map(([path, bytes]) => ({
    path,
    bytes: bytes.length,
    sha256: normalized.invalidHash === true && path === 'theme.css'
      ? '0'.repeat(64)
      : createHash('sha256').update(bytes).digest('hex'),
  }))
  const manifestObject: Record<string, unknown> = {
    packageVersion: 1,
    skinApiVersion: 1,
    themeId: themeObject.id,
    capabilities: ['background', 'tokens', 'safe-css'],
    files,
  }
  normalized.mutateManifest?.(manifestObject)
  const manifest = strToU8(JSON.stringify(manifestObject))
  const zip = zipSync({ 'manifest.json': manifest, ...Object.fromEntries(payload) })
  return { name: 'aurora-official.zip', base64: bytesToBase64(zip) }
}

type IndexedDbFailure =
  | 'open-error' | 'open-error-empty'
  | 'request-error' | 'request-error-empty'
  | 'transaction-abort' | 'transaction-abort-empty'
  | 'transaction-error' | 'transaction-error-empty'

function fakeIndexedDb(failure?: IndexedDbFailure) {
  const records = new Map<string, unknown>()
  let created = false
  let closed = 0
  const failError = (kind: string): DOMException | null => failure === `${kind}-empty`
    ? null
    : new DOMException(`${kind} failed`)
  const factory = {
    open: () => {
      const transaction = {
        error: failure?.startsWith('transaction-') === true ? failError(failure.split('-empty')[0]!) : null,
        objectStore: () => store,
        oncomplete: null,
        onabort: null,
        onerror: null,
      } as unknown as IDBTransaction
      const database = {
        objectStoreNames: { contains: () => created },
        createObjectStore: () => { created = true },
        transaction: () => transaction,
        close: () => { closed += 1 },
      }
      const opening = {
        result: database,
        error: failure?.startsWith('open-error') === true ? failError('open-error') : null,
        onupgradeneeded: null,
        onerror: null,
        onsuccess: null,
      } as unknown as IDBOpenDBRequest
      const operation = <T>(result: T, commit?: () => void): IDBRequest<T> => {
        const request = {
          result,
          error: failure?.startsWith('request-error') === true ? failError('request-error') : null,
          onerror: null,
          onsuccess: null,
        } as unknown as IDBRequest<T>
        queueMicrotask(() => {
          if (failure?.startsWith('request-error') === true) request.onerror?.(new Event('error'))
          else {
            commit?.()
            request.onsuccess?.(new Event('success'))
            setTimeout(() => {
              if (failure?.startsWith('transaction-abort') === true) transaction.onabort?.(new Event('abort'))
              else if (failure?.startsWith('transaction-error') === true) transaction.onerror?.(new Event('error'))
              else transaction.oncomplete?.(new Event('complete'))
            }, 0)
          }
        })
        return request
      }
      const store = {
        get: (key: string) => operation(records.get(key)),
        put: (value: unknown, key: string) => operation(key, () => { records.set(key, value) }),
        delete: (key: string) => operation(undefined, () => { records.delete(key) }),
      } as unknown as IDBObjectStore
      queueMicrotask(() => {
        if (failure?.startsWith('open-error') === true) opening.onerror?.(new Event('error'))
        else {
          opening.onupgradeneeded?.(new Event('upgradeneeded') as IDBVersionChangeEvent)
          opening.onsuccess?.(new Event('success'))
        }
      })
      return opening
    },
  } as unknown as IDBFactory
  return { factory, records, closed: () => closed }
}

describe('parseDreamSkinPackage', () => {
  it('accepts a simplified Codex Dream Skin ZIP and scopes its Safe CSS', async () => {
    const theme = await parseDreamSkinPackage(packageInput())
    expect(theme).toMatchObject({
      id: 'aurora.test', name: 'Aurora', appearance: 'dark',
      art: { focusX: 0.25, focusY: 0.75, safeArea: 'left', taskMode: 'ambient' },
    })
    expect(theme.imageDataUrl).toMatch(/^data:image\/png;base64,/)
    expect(theme.safeCss).toContain('html[data-dream-skin] [data-ds-part="main"]')
    expect(theme.safeCss).toContain('var(--ds-theme-color-panel)')
  })

  it('accepts the upstream single top-level folder layout', async () => {
    await expect(parseDreamSkinPackage(packageInput({ prefix: 'aurora-theme/' })))
      .resolves.toMatchObject({ id: 'aurora.test', name: 'Aurora' })
    await expect(parseDreamSkinPackage(packageInput({ prefix: 'themes/aurora-theme/' })))
      .rejects.toThrow('一个顶层主题目录')
  })

  it('rejects selectors and values outside dreamskin-safe-css/1', async () => {
    await expect(parseDreamSkinPackage(packageInput({
      css: 'body { background-color: red; }',
    }))).rejects.toThrow('选择器不受支持')
    await expect(parseDreamSkinPackage(packageInput({
      css: '[data-ds-part="main"] { background-color: url(https://example.com/x); }',
    }))).rejects.toThrow(/token|不受支持|不安全/)
    await expect(parseDreamSkinPackage(packageInput({
      css: '[data-ds-part="main"] { color: var(--application-secret); }',
    }))).rejects.toThrow('变量不受支持')
  })

  it('rejects extra files in a simplified package', async () => {
    await expect(parseDreamSkinPackage(packageInput({
      extra: { 'script.js': strToU8('alert(1)') },
    }))).rejects.toThrow('必须只包含')
  })

  it('accepts official manifest payloads and rejects a mismatched SHA-256', async () => {
    await expect(parseDreamSkinPackage(officialPackageInput())).resolves.toMatchObject({ id: 'aurora.official' })
    await expect(parseDreamSkinPackage(officialPackageInput(true))).rejects.toThrow('SHA-256')
  })

  it('accepts JPEG, WebP, root-state CSS, defaults, and filename fallbacks', async () => {
    const jpeg = await parseDreamSkinPackage(packageInput({ imageName: 'background.jpg', imageBytes: JPEG }))
    const webp = await parseDreamSkinPackage(packageInput({ imageName: 'background.webp', imageBytes: WEBP }))
    expect(jpeg.imageDataUrl).toMatch(/^data:image\/jpeg;base64,/)
    expect(webp.imageDataUrl).toMatch(/^data:image\/webp;base64,/)
    const fallback = await parseDreamSkinPackage(packageInput({
      fileName: ' !!!.zip',
      theme: { id: '', name: '', appearance: undefined, colors: undefined, art: undefined },
      css: '[data-ds-part="root"] { color: red; } [data-ds-part="root"]:hover { color: rgb(1, 2, 3); backdrop-filter: blur(2px) brightness(1) contrast(1) saturate(1); }',
    }))
    expect(fallback).toMatchObject({ id: 'local.dream-skin', name: '!!!', appearance: 'auto' })
    expect(fallback.safeCss).toContain('html[data-dream-skin]:hover')
    const longName = 'x'.repeat(90)
    const truncated = await parseDreamSkinPackage(packageInput({
      fileName: `${longName}.zip`, theme: { id: undefined, name: undefined },
    }))
    expect(truncated.id).toBe(`local.${'x'.repeat(48)}`)
    expect(truncated.name).toBe('x'.repeat(80))
    await expect(parseDreamSkinPackage(packageInput({
      fileName: '.zip', theme: { id: undefined, name: '' },
    }))).resolves.toMatchObject({ name: 'Dream Skin' })
  })

  it('rejects invalid records, base64, archives, counts, and expansion size', async () => {
    for (const value of [null, 1, {}, { name: 1, base64: '' }, { name: 'x', base64: 1 }]) {
      await expect(parseDreamSkinPackage(value as never)).rejects.toThrow('持久记录')
    }
    await expect(parseDreamSkinPackage({ name: 'x.zip', base64: 'A'.repeat(44_739_249) }))
      .rejects.toThrow('32 MiB')
    await expect(parseDreamSkinPackage({ name: 'x.zip', base64: '' })).rejects.toThrow('32 MiB')
    await expect(parseDreamSkinPackage({ name: 'x.zip', base64: '%' })).rejects.toThrow('编码无效')
    await expect(parseDreamSkinPackage({ name: 'x.zip', base64: bytesToBase64(Uint8Array.from([1, 2, 3])) }))
      .rejects.toThrow()
    await expect(parseDreamSkinPackage(zipInput({}))).rejects.toThrow('为空')
    const many = Object.fromEntries(Array.from({ length: 33 }, (_, index) => [`file-${index}`, Uint8Array.of(1)]))
    await expect(parseDreamSkinPackage(zipInput(many))).rejects.toThrow('文件数')
    await expect(parseDreamSkinPackage(zipClaimingExpandedSize(65 * 1024 * 1024)))
      .rejects.toThrow('64 MiB')
  })

  it('rejects unsafe, mixed, and deeper archive paths', async () => {
    const unsafeNames = [
      'bad\\theme.json', '/theme.json', 'bad\u0001name', 'a//theme.json', './theme.json',
      '../theme.json', '.hidden/theme.json',
    ]
    for (const name of unsafeNames) {
      await expect(parseDreamSkinPackage(zipInput({ [name]: Uint8Array.of(1) }))).rejects.toThrow('不安全')
    }
    await expect(parseDreamSkinPackage(packageInput({ extra: { 'nested/extra': Uint8Array.of(1) } })))
      .rejects.toThrow('ZIP 根目录')
    await expect(parseDreamSkinPackage(packageInput({ prefix: 'a/', extra: { 'b/extra': Uint8Array.of(1) } })))
      .rejects.toThrow('一个顶层主题目录')
    await expect(parseDreamSkinPackage(packageInput({ prefix: 'a/b/' })))
      .rejects.toThrow('一个顶层主题目录')
    await expect(parseDreamSkinPackage(packageInput({ prefix: 'a/', extra: { 'other/': new Uint8Array() } })))
      .rejects.toThrow('一个顶层主题目录')
    await expect(parseDreamSkinPackage(zipInput({ 'only/': new Uint8Array() }))).rejects.toThrow('为空')
  })

  it('rejects missing, oversized, malformed, and unsupported theme payloads', async () => {
    await expect(parseDreamSkinPackage(zipInput({ 'theme.css': strToU8('x'), 'background.png': PNG })))
      .rejects.toThrow('theme.json')
    await expect(parseDreamSkinPackage(zipInput({
      'theme.json': new Uint8Array(), 'theme.css': strToU8('x'), 'background.png': PNG,
    }))).rejects.toThrow('theme.json')
    await expect(parseDreamSkinPackage(zipInput({
      'theme.json': new Uint8Array(1024 * 1024 + 1), 'theme.css': strToU8('x'), 'background.png': PNG,
    }))).rejects.toThrow('theme.json')
    await expect(parseDreamSkinPackage(packageInput({ css: 'x'.repeat(256 * 1024 + 1) })))
      .rejects.toThrow('theme.css')
    await expect(parseDreamSkinPackage(packageInput({ imageBytes: new Uint8Array(10 * 1024 * 1024 + 1) })))
      .rejects.toThrow('background.png')
    for (const bytes of [strToU8('{'), Uint8Array.of(0xff), strToU8('{"schemaVersion":1,"image":"background.png"}\u0000')]) {
      await expect(parseDreamSkinPackage(zipInput({
        'theme.json': bytes, 'theme.css': strToU8('[data-ds-part="main"] { color: red; }'), 'background.png': PNG,
      }))).rejects.toThrow()
    }
    await expect(parseDreamSkinPackage(packageInput({ theme: { schemaVersion: 2 } }))).rejects.toThrow('schemaVersion')
    await expect(parseDreamSkinPackage(packageInput({ theme: { image: 1 } }))).rejects.toThrow('image')
    await expect(parseDreamSkinPackage(packageInput({ theme: { image: ' ' } }))).rejects.toThrow('image')
    await expect(parseDreamSkinPackage(packageInput({ theme: { image: 'x'.repeat(33) } }))).rejects.toThrow('image')
    await expect(parseDreamSkinPackage(packageInput({ theme: { image: 'bad\u0001.png' } }))).rejects.toThrow('image')
    await expect(parseDreamSkinPackage(packageInput({ imageBytes: Uint8Array.of(0, 1, 2, 3) })))
      .rejects.toThrow('不匹配')
    await expect(parseDreamSkinPackage(packageInput({ imageName: 'background.jpg', imageBytes: PNG })))
      .rejects.toThrow('不匹配')
    await expect(parseDreamSkinPackage(packageInput({ imageName: 'background.bmp', imageBytes: PNG })))
      .rejects.toThrow('不匹配')
    await expect(parseDreamSkinPackage(packageInput({ theme: { appearance: 'sepia' } }))).rejects.toThrow('appearance')
    await expect(parseDreamSkinPackage(packageInput({ theme: { colors: [] } }))).rejects.toThrow('colors')
    await expect(parseDreamSkinPackage(packageInput({ theme: { colors: {} } }))).rejects.toThrow('colors.background')
    await expect(parseDreamSkinPackage(packageInput({
      theme: { colors: { background: 'red', panel: 'red', panelAlt: 'red', accent: 'red', accentAlt: 'red', secondary: 'red', highlight: 'red', text: 'red', muted: 'red', line: 'red' } },
    }))).rejects.toThrow('受支持的颜色')
  })

  it('rejects invalid artwork fields and accepts all registered artwork enums', async () => {
    await expect(parseDreamSkinPackage(packageInput({ theme: { art: [] } }))).rejects.toThrow('art')
    for (const value of ['x', -0.1, 1.1]) {
      await expect(parseDreamSkinPackage(packageInput({ theme: { art: { focusX: value } } }))).rejects.toThrow('focusX')
    }
    const infiniteTheme = '{"schemaVersion":1,"id":"aurora.test","name":"Aurora","image":"background.png","appearance":"dark","art":{"focusX":1e400}}'
    await expect(parseDreamSkinPackage(zipInput({
      'theme.json': strToU8(infiniteTheme),
      'theme.css': strToU8('[data-ds-part="main"] { color: red; }'),
      'background.png': PNG,
    }))).rejects.toThrow('focusX')
    await expect(parseDreamSkinPackage(packageInput({ theme: { art: { safeArea: 'center' } } }))).rejects.toThrow('safeArea')
    await expect(parseDreamSkinPackage(packageInput({ theme: { art: { taskMode: 'bright' } } }))).rejects.toThrow('taskMode')
    await expect(parseDreamSkinPackage(packageInput({
      theme: { art: { focusX: 0, focusY: 1, safeArea: 'right', taskMode: 'full' } },
    }))).resolves.toMatchObject({ art: { focusX: 0, focusY: 1, safeArea: 'right', taskMode: 'full' } })
    await expect(parseDreamSkinPackage(packageInput({
      theme: { art: { safeArea: 'none', taskMode: 'off' } },
    }))).resolves.toMatchObject({ art: { safeArea: 'none', taskMode: 'off' } })
  })

  it('rejects malformed Safe CSS and accepts every registered value function', async () => {
    const rejected = [
      '', ' '.repeat(256 * 1024 + 1),
      '[data-ds-part="main"] { color: red !important; }',
      '[data-ds-part="main"] { color: red; } /* comment */',
      '[data-ds-part="main"] { color: red; ',
      '[data-ds-part="main"] { color: { red; }',
      '[data-ds-part="unknown"] { color: red; }',
      '[data-ds-part="main"] { color red; }',
      '[data-ds-part="main"] { position: fixed; }',
      '[data-ds-part="main"] { color: red; color: blue; }',
      '[data-ds-part="main"] { color: ; }',
      `[data-ds-part="main"] { color: ${'a'.repeat(513)}; }`,
      '[data-ds-part="main"] { color: "red"; }',
      '[data-ds-part="main"] { color: calc(1px); }',
      '[data-ds-part="main"] { color: javascript; }',
      '[data-ds-part="main"] { color: var(red); }',
      '[data-ds-part="main"] { color: var(--application-secret); }',
      '[data-ds-part="main"] { ; }',
      '   ',
    ]
    for (const css of rejected) {
      await expect(parseDreamSkinPackage(packageInput({ css }))).rejects.toThrow()
    }
    const declarations = Array.from({ length: 18 }, () => {
      const props = ['color', 'background-color', 'border-color', 'border-width', 'border-style', 'border-radius', 'box-shadow', 'gap', 'row-gap', 'column-gap', 'font-family', 'font-size', 'font-weight', 'letter-spacing', 'line-height', 'opacity', 'transition-duration', 'transition-property', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'border-top-style', 'border-right-style', 'border-bottom-style']
        .map(property => `${property}: 1`).join('; ')
      return `[data-ds-part="main"] { ${props}; }`
    }).join('\n')
    await expect(parseDreamSkinPackage(packageInput({ css: declarations }))).rejects.toThrow('声明数')
    const rules = Array.from({ length: 129 }, () => '[data-ds-part="main"] { color: red; }').join('\n')
    await expect(parseDreamSkinPackage(packageInput({ css: rules }))).rejects.toThrow('规则数')
    await expect(parseDreamSkinPackage(packageInput({
      css: '[data-ds-part="main"] { color: rgba(1, 2, 3, 0.5); backdrop-filter: blur(2px) brightness(1) contrast(1) saturate(1); }',
    }))).resolves.toMatchObject({ name: 'Aurora' })
  })

  it('validates every official manifest relationship and optional registered file', async () => {
    await expect(parseDreamSkinPackage(officialPackageInput({
      extra: { 'LICENSE.txt': strToU8('license'), 'manifest.sig': Uint8Array.of(1) },
    }))).resolves.toMatchObject({ id: 'aurora.official' })
    await expect(parseDreamSkinPackage(officialPackageInput({ extra: { 'script.js': Uint8Array.of(1) } })))
      .rejects.toThrow('未注册文件')
    await expect(parseDreamSkinPackage(officialPackageInput({
      extra: { 'LICENSE.txt': new Uint8Array(64 * 1024 + 1) },
    }))).rejects.toThrow('LICENSE.txt')
    await expect(parseDreamSkinPackage(officialPackageInput({
      extra: { 'manifest.sig': new Uint8Array(4 * 1024 + 1) },
    }))).rejects.toThrow('manifest.sig')
    await expect(parseDreamSkinPackage(officialPackageInput({
      extra: { 'background.jpg': JPEG },
    }))).rejects.toThrow('一张已注册背景图')
    await expect(parseDreamSkinPackage(officialPackageInput({
      mutateManifest: (manifest) => { manifest.packageVersion = 2 },
    }))).rejects.toThrow('版本')
    await expect(parseDreamSkinPackage(officialPackageInput({
      mutateManifest: (manifest) => { manifest.skinApiVersion = 2 },
    }))).rejects.toThrow('版本')
    await expect(parseDreamSkinPackage(officialPackageInput({
      mutateManifest: (manifest) => { manifest.themeId = 'different' },
    }))).rejects.toThrow('themeId')
    await expect(parseDreamSkinPackage(officialPackageInput({
      mutateManifest: (manifest) => { manifest.capabilities = 'safe-css' },
    }))).rejects.toThrow('capability')
    await expect(parseDreamSkinPackage(officialPackageInput({
      mutateManifest: (manifest) => { manifest.capabilities = ['background'] },
    }))).rejects.toThrow('capability')
    await expect(parseDreamSkinPackage(officialPackageInput({
      mutateManifest: (manifest) => { manifest.files = 'files' },
    }))).rejects.toThrow('manifest.files')
    await expect(parseDreamSkinPackage(officialPackageInput({
      mutateManifest: (manifest) => { (manifest.files as unknown[])[0] = 'bad' },
    }))).rejects.toThrow('必须是对象')
    await expect(parseDreamSkinPackage(officialPackageInput({
      mutateManifest: (manifest) => {
        const files = manifest.files as Record<string, unknown>[]
        files[1]!.path = files[0]!.path
      },
    }))).rejects.toThrow('重复声明')
    await expect(parseDreamSkinPackage(officialPackageInput({
      mutateManifest: (manifest) => { (manifest.files as Record<string, unknown>[])[0]!.bytes = 0 },
    }))).rejects.toThrow('字节数')
    await expect(parseDreamSkinPackage(officialPackageInput({
      mutateManifest: (manifest) => { (manifest.files as Record<string, unknown>[])[0]!.sha256 = 'bad' },
    }))).rejects.toThrow('SHA-256')
    await expect(parseDreamSkinPackage(officialPackageInput({
      mutateManifest: (manifest) => { (manifest.files as unknown[]).pop() },
    }))).rejects.toThrow('ZIP 内容')
    await expect(parseDreamSkinPackage(officialPackageInput({
      mutateManifest: (manifest) => {
        const files = manifest.files as Record<string, unknown>[]
        files[2] = { ...files[2], path: 'LICENSE.txt' }
      },
    }))).rejects.toThrow()
    await expect(parseDreamSkinPackage(officialPackageInput({
      mutateManifest: (manifest) => {
        const files = manifest.files as Record<string, unknown>[]
        files[2] = { ...files[2], path: 'unknown.txt' }
      },
    }))).rejects.toThrow()
    for (const id of ['ab', 'ABC']) {
      await expect(parseDreamSkinPackage(officialPackageInput({ theme: { id } })))
        .rejects.toThrow('id')
    }
    await expect(parseDreamSkinPackage(officialPackageInput({ theme: { name: [] } })))
      .rejects.toThrow('name')
  })
})

describe('Dream Skin IndexedDB storage', () => {
  it('uses a no-op face when IndexedDB is unavailable', async () => {
    const storage = createDreamSkinStorage(undefined)
    await expect(storage.load()).resolves.toBeNull()
    await expect(storage.save({ name: 'x.zip', base64: 'eA==' })).resolves.toBeUndefined()
    await expect(storage.clear()).resolves.toBeUndefined()
  })

  it('creates the store once, then saves, loads, clears, and closes each database', async () => {
    const fake = fakeIndexedDb()
    const storage = createDreamSkinStorage(fake.factory)
    const input = { name: 'x.zip', base64: 'eA==' }
    await expect(storage.load()).resolves.toBeNull()
    await storage.save(input)
    expect(fake.records.get('active')).toEqual(input)
    await expect(storage.load()).resolves.toEqual(input)
    await storage.clear()
    await expect(storage.load()).resolves.toBeNull()
    expect(fake.closed()).toBe(5)
  })

  it.each([
    'open-error', 'open-error-empty', 'request-error', 'request-error-empty',
    'transaction-abort', 'transaction-abort-empty', 'transaction-error', 'transaction-error-empty',
  ] as const)('rejects %s and still closes every opened database', async (failure) => {
    const fake = fakeIndexedDb(failure)
    const storage = createDreamSkinStorage(fake.factory)
    await expect(storage.load()).rejects.toThrow()
    expect(fake.closed()).toBe(failure.startsWith('open-error') ? 0 : 1)
  })
})

describe('ThemeRuntime Dream Skin selection', () => {
  it('persists, publishes, and clears a validated package', async () => {
    let stored: DreamSkinPackageInput | null = null
    const storage: DreamSkinStorage = {
      load: vi.fn(async () => stored),
      save: vi.fn(async (theme: DreamSkinPackageInput) => { stored = theme }),
      clear: vi.fn(async () => { stored = null }),
    }
    const ctx = new Context()
    const events: string[] = []
    ctx.on('theme/dream-skin-change', (snapshot) => { events.push(snapshot.active?.name ?? 'default') })
    const theme = new ThemeRuntime(ctx, stubSettingsScope<ThemeSettings>().scope, storage)

    await theme.importDreamSkin(packageInput())
    expect(theme.getDreamSkin().active?.name).toBe('Aurora')
    expect(storage.save).toHaveBeenCalledOnce()
    await theme.clearDreamSkin()
    expect(theme.getDreamSkin().active).toBeNull()
    expect(events).toEqual(['Aurora', 'default'])
    await theme.clearDreamSkin()
    expect(events).toEqual(['Aurora', 'default'])
  })

  it('revalidates a stored package and recovers its queue after a failed read', async () => {
    const ctx = new Context()
    const restored = new ThemeRuntime(ctx, stubSettingsScope<ThemeSettings>().scope, {
      load: vi.fn(async () => packageInput()),
      save: vi.fn(async () => {}),
      clear: vi.fn(async () => {}),
    })
    await vi.waitFor(() => { expect(restored.getDreamSkin().active?.name).toBe('Aurora') })

    const failedStorage: DreamSkinStorage = {
      load: vi.fn(async () => { throw new Error('read failed') }),
      save: vi.fn(async () => {}),
      clear: vi.fn(async () => {}),
    }
    const recovered = new ThemeRuntime(new Context(), stubSettingsScope<ThemeSettings>().scope, failedStorage)
    await vi.waitFor(() => { expect(failedStorage.load).toHaveBeenCalledOnce() })
    await expect(recovered.importDreamSkin({ name: 'bad.zip', base64: '%' })).rejects.toThrow('编码无效')
    await recovered.importDreamSkin(packageInput())
    expect(recovered.getDreamSkin().active?.name).toBe('Aurora')
  })

  it('does not publish queued storage work after its context is disposed', async () => {
    const parsing = deferred<DreamSkinPackageInput | null>()
    const parseStorage: DreamSkinStorage = {
      load: vi.fn(() => parsing.promise),
      save: vi.fn(async () => {}),
      clear: vi.fn(async () => {}),
    }
    const parseContext = new Context()
    const parsingTheme = new ThemeRuntime(parseContext, stubSettingsScope<ThemeSettings>().scope, parseStorage)
    await vi.waitFor(() => { expect(parseStorage.load).toHaveBeenCalledOnce() })
    parsing.resolve(packageInput())
    await Promise.resolve()
    await parseContext.fiber.dispose()
    await parsingTheme.clearDreamSkin()
    expect(parsingTheme.getDreamSkin().active).toBeNull()

    const loading = deferred<DreamSkinPackageInput | null>()
    const loadStorage: DreamSkinStorage = {
      load: vi.fn(() => loading.promise),
      save: vi.fn(async () => {}),
      clear: vi.fn(async () => {}),
    }
    const loadContext = new Context()
    const loadingTheme = new ThemeRuntime(loadContext, stubSettingsScope<ThemeSettings>().scope, loadStorage)
    await loadContext.fiber.dispose()
    loading.resolve(packageInput())
    await vi.waitFor(() => { expect(loadStorage.load).toHaveBeenCalledOnce() })
    expect(loadingTheme.getDreamSkin().active).toBeNull()

    const saving = deferred<undefined>()
    const saveStorage: DreamSkinStorage = {
      load: vi.fn(async () => null),
      save: vi.fn(() => saving.promise),
      clear: vi.fn(async () => {}),
    }
    const saveContext = new Context()
    const savingTheme = new ThemeRuntime(saveContext, stubSettingsScope<ThemeSettings>().scope, saveStorage)
    const importing = savingTheme.importDreamSkin(packageInput())
    await vi.waitFor(() => { expect(saveStorage.save).toHaveBeenCalledOnce() })
    await saveContext.fiber.dispose()
    saving.resolve(undefined)
    await importing
    expect(savingTheme.getDreamSkin().active).toBeNull()
    await savingTheme.clearDreamSkin()
  })
})
