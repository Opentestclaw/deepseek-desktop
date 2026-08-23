/**
 * Browser-side reader for Codex Dream Skin theme ZIPs. It implements the
 * public package format without loading the upstream CDP injector: one flat
 * payload (optionally wrapped once), theme.json, a validated Safe CSS sheet,
 * and one raster background.
 */
import { unzip, type Unzipped, type UnzipFileInfo } from 'fflate/browser'

const MAX_ARCHIVE_BYTES = 32 * 1024 * 1024
const MAX_EXPANDED_BYTES = 64 * 1024 * 1024
const MAX_ENTRIES = 32
const MAX_THEME_BYTES = 1024 * 1024
const MAX_CSS_BYTES = 256 * 1024
const MAX_IMAGE_BYTES = 10 * 1024 * 1024
const MAX_MANIFEST_BYTES = 64 * 1024
const MAX_LICENSE_BYTES = 64 * 1024
const MAX_SIGNATURE_BYTES = 4 * 1024

const IMAGE_MEDIA = new Map([
  ['background.webp', 'image/webp'],
  ['background.jpg', 'image/jpeg'],
  ['background.png', 'image/png'],
])
const ALLOWED_OFFICIAL_FILES = new Set([
  'manifest.json', 'manifest.sig', 'theme.json', 'theme.css', 'LICENSE.txt', ...IMAGE_MEDIA.keys(),
])
const PARTS = new Set([
  'root', 'sidebar', 'main', 'header', 'home', 'home-hero', 'project-list', 'thread',
  'message', 'composer', 'composer-toolbar', 'dialog',
])
const PROPERTIES = new Set([
  'backdrop-filter', 'background-color', 'border-color', 'border-top-color',
  'border-right-color', 'border-bottom-color', 'border-left-color', 'border-width',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
  'border-style', 'border-top-style', 'border-right-style', 'border-bottom-style',
  'border-left-style', 'border-radius', 'border-top-left-radius', 'border-top-right-radius',
  'border-bottom-right-radius', 'border-bottom-left-radius', 'box-shadow', 'color', 'gap',
  'row-gap', 'column-gap', 'font-family', 'font-size', 'font-weight', 'letter-spacing',
  'line-height', 'opacity', 'transition-duration', 'transition-property',
])
const VARIABLES = new Set([
  '--ds-theme-color-background', '--ds-theme-color-panel', '--ds-theme-color-panel-alt',
  '--ds-theme-color-accent', '--ds-theme-color-accent-alt', '--ds-theme-color-secondary',
  '--ds-theme-color-highlight', '--ds-theme-color-text', '--ds-theme-color-muted',
  '--ds-theme-color-line', '--ds-theme-font-family', '--ds-theme-font-scale',
  '--ds-theme-surface-opacity', '--ds-theme-surface-blur', '--ds-theme-surface-radius',
  '--ds-theme-surface-border-alpha', '--ds-theme-surface-shadow', '--ds-theme-image-focus-x',
  '--ds-theme-image-focus-y', '--ds-theme-image-zoom', '--ds-theme-image-dim',
  '--ds-theme-image-task-intensity', '--ds-theme-density-scale', '--ds-theme-motion-level',
])
const COLOR_KEYS = [
  'background', 'panel', 'panelAlt', 'accent', 'accentAlt', 'secondary', 'highlight',
  'text', 'muted', 'line',
] as const
const DEFAULT_COLORS: DreamSkinColors = Object.freeze({
  background: '#111827', panel: '#172033', panelAlt: '#202a40', accent: '#7c9cff',
  accentAlt: '#a78bfa', secondary: '#60a5fa', highlight: '#fbbf24', text: '#f8fafc',
  muted: '#cbd5e1', line: '#64748b',
})
const COLOR_PATTERN = /^(?:#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|rgba?\([0-9.,%\s]+\))$/i
const SELECTOR_PATTERN = /^\[data-ds-part="([a-z]+(?:-[a-z]+)*)"\](?::(hover|focus-visible))?$/
const SAFE_VALUE = /^[a-z0-9#%().,\-\s]+$/i
const SAFE_FUNCTIONS = new Set(['blur', 'brightness', 'contrast', 'rgb', 'rgba', 'saturate', 'var'])
const decoder = new TextDecoder('utf-8', { fatal: true })

/** Color roles defined by Dream Skin schema version 1. */
export interface DreamSkinColors {
  /** Page background and image-blend color. */
  readonly background: string
  /** Primary translucent surface color. */
  readonly panel: string
  /** Nested or raised surface color. */
  readonly panelAlt: string
  /** Primary interactive accent. */
  readonly accent: string
  /** Hover or secondary accent. */
  readonly accentAlt: string
  /** Supporting accent used by decorative UI. */
  readonly secondary: string
  /** Low-intensity selection and hover highlight. */
  readonly highlight: string
  /** Primary text color. */
  readonly text: string
  /** Secondary text color. */
  readonly muted: string
  /** Border and separator color. */
  readonly line: string
}

/** Validated, presentation-ready Dream Skin payload kept in renderer storage. */
export interface DreamSkinTheme {
  /** Stable theme identifier from the package or local filename. */
  readonly id: string
  /** User-visible theme name. */
  readonly name: string
  /** Requested base palette, with auto following the current project theme. */
  readonly appearance: 'auto' | 'light' | 'dark'
  /** Validated semantic palette. */
  readonly colors: DreamSkinColors
  /** Background artwork placement and intensity. */
  readonly art: {
    /** Horizontal focus in the normalized zero-to-one range. */
    readonly focusX: number
    /** Vertical focus in the normalized zero-to-one range. */
    readonly focusY: number
    /** Side that content should keep clear of important artwork. */
    readonly safeArea: 'left' | 'right' | 'none'
    /** Artwork intensity while a task is open. */
    readonly taskMode: 'ambient' | 'full' | 'off'
  }
  /** Validated raster background encoded as a browser data URL. */
  readonly imageDataUrl: string
  /** Safe CSS compiled beneath the active Dream Skin root attribute. */
  readonly safeCss: string
}

/** JSON-compatible file input crossing the settings component injection face. */
export interface DreamSkinPackageInput {
  /** User-visible file name, also the simplified package's missing-name fallback. */
  readonly name: string
  /** Complete ZIP bytes encoded as base64. */
  readonly base64: string
}

type JsonObject = Record<string, unknown>

/**
 * Parse and validate one Dream Skin ZIP into a presentation-only snapshot.
 * @param input - ZIP filename and complete base64-encoded archive bytes.
 * @returns validated colors, artwork, and root-scoped Safe CSS.
 */
export async function parseDreamSkinPackage(input: unknown): Promise<DreamSkinTheme> {
  if (
    typeof input !== 'object' || input === null
    || !('name' in input) || typeof input.name !== 'string'
    || !('base64' in input) || typeof input.base64 !== 'string'
  ) {
    throw new Error('Dream Skin 持久记录格式无效')
  }
  const packageInput = input as DreamSkinPackageInput
  if (packageInput.base64.length > Math.ceil(MAX_ARCHIVE_BYTES / 3) * 4 + 4) {
    throw new Error(`Dream Skin 压缩包必须小于 ${MAX_ARCHIVE_BYTES / 1024 / 1024} MiB`)
  }
  const archive = decodeBase64(packageInput.base64)
  if (archive.length < 1 || archive.length > MAX_ARCHIVE_BYTES) {
    throw new Error(`Dream Skin 压缩包必须小于 ${MAX_ARCHIVE_BYTES / 1024 / 1024} MiB`)
  }
  const files = normalizeArchive(await unzipBounded(archive))
  const names = Object.keys(files).sort()
  const official = names.includes('manifest.json')
  const themeBytes = requireFile(files, 'theme.json', official ? MAX_MANIFEST_BYTES : MAX_THEME_BYTES)
  const cssBytes = requireFile(files, 'theme.css', MAX_CSS_BYTES)
  const theme = asObject(decodeJson(themeBytes, 'theme.json'), 'theme.json')
  if (theme.schemaVersion !== 1) throw new Error('theme.json.schemaVersion 必须为 1')
  const imageName = requireString(theme.image, 'theme.json.image', 32)
  const imageBytes = requireFile(files, imageName, MAX_IMAGE_BYTES)
  const imageMedia = detectImageMedia(imageBytes)
  if (imageMedia === undefined || mediaForName(imageName) !== imageMedia) {
    throw new Error(`${imageName} 的内容与扩展名不匹配`)
  }
  if (official) await validateOfficial(files, names, theme, imageName)
  else validateSimple(names, imageName)
  const safeCss = validateAndCompileSafeCss(decodeText(cssBytes, 'theme.css'))
  return Object.freeze({
    id: official ? validateThemeId(theme.id) : localThemeId(theme.id, packageInput.name),
    name: official ? requireString(theme.name, 'theme.json.name', 80) : localThemeName(theme.name, packageInput.name),
    appearance: validateEnum(theme.appearance ?? 'auto', ['auto', 'light', 'dark'], 'theme.json.appearance'),
    colors: validateColors(theme.colors),
    art: validateArt(theme.art),
    imageDataUrl: `data:${imageMedia};base64,${encodeBase64(imageBytes)}`,
    safeCss,
  })
}

function normalizeArchive(files: Unzipped): Unzipped {
  const entries = Object.entries(files)
  const payload = entries.filter(([name]) => !name.endsWith('/'))
  if (payload.length === 0) throw new Error('Dream Skin 压缩包为空')
  for (const [name] of entries) {
    const path = name.endsWith('/') ? name.slice(0, -1) : name
    const parts = path.split('/')
    if (
      path === '' || name.includes('\\') || name.startsWith('/')
      || /[\u0000-\u001f\u007f]/.test(name)
      || parts.some(part => part === '' || part === '.' || part === '..' || part.startsWith('.'))
    ) {
      throw new Error(`Dream Skin 包含不安全的文件名：${name}`)
    }
  }
  const rootPayload = payload.filter(([name]) => !name.includes('/'))
  if (rootPayload.length > 0) {
    if (rootPayload.length !== payload.length || entries.some(([name]) => name.endsWith('/'))) {
      throw new Error('Dream Skin 文件必须全部位于 ZIP 根目录或同一个顶层主题目录')
    }
    return files
  }
  const wrappers = new Set(payload.map(([name]) => name.split('/')[0]))
  const wrapper = [...wrappers][0]
  if (
    wrappers.size !== 1 || wrapper === undefined
    || payload.some(([name]) => name.split('/').length !== 2)
    || entries.some(([name]) => name.endsWith('/') && name !== `${wrapper}/`)
  ) {
    throw new Error('Dream Skin ZIP 只能包含一个顶层主题目录，且主题文件必须直接位于其中')
  }
  const normalized: Unzipped = {}
  for (const [name, bytes] of payload) normalized[name.slice(wrapper.length + 1)] = bytes
  return normalized
}

async function unzipBounded(bytes: Uint8Array): Promise<Unzipped> {
  let entries = 0
  let expanded = 0
  return await new Promise<Unzipped>((resolve, reject) => {
    unzip(bytes, {
      filter: (file: UnzipFileInfo) => {
        entries += 1
        expanded += file.originalSize
        if (entries > MAX_ENTRIES) throw new Error(`Dream Skin 文件数不能超过 ${MAX_ENTRIES}`)
        if (expanded > MAX_EXPANDED_BYTES) throw new Error('Dream Skin 解压后不能超过 64 MiB')
        return true
      },
    }, (error, files) => {
      if (error !== null) reject(error)
      else resolve(files)
    })
  })
}

function validateSimple(names: readonly string[], imageName: string): void {
  const expected = new Set(['theme.json', 'theme.css', imageName])
  if (names.length !== expected.size || names.some(name => !expected.has(name))) {
    throw new Error('简化 Dream Skin 包必须只包含 theme.json、theme.css 和一张背景图')
  }
}

async function validateOfficial(
  files: Unzipped,
  names: readonly string[],
  theme: JsonObject,
  imageName: string,
): Promise<void> {
  for (const name of names) {
    if (!ALLOWED_OFFICIAL_FILES.has(name)) throw new Error(`正式 Dream Skin 包含未注册文件：${name}`)
    requireFile(files, name, limitForFile(name))
  }
  const backgrounds = names.filter(name => IMAGE_MEDIA.has(name))
  if (backgrounds.length !== 1 || backgrounds[0] !== imageName) throw new Error('正式 Dream Skin 必须只包含一张已注册背景图')
  const manifest = asObject(decodeJson(requireFile(files, 'manifest.json', MAX_MANIFEST_BYTES), 'manifest.json'), 'manifest.json')
  if (manifest.packageVersion !== 1 || manifest.skinApiVersion !== 1) {
    throw new Error('Dream Skin manifest 版本不受支持')
  }
  if (manifest.themeId !== theme.id) throw new Error('manifest.themeId 与 theme.json.id 不一致')
  const capabilities = manifest.capabilities
  if (!Array.isArray(capabilities) || !capabilities.includes('safe-css')) {
    throw new Error('正式 Dream Skin 必须声明 safe-css capability')
  }
  const declared = manifest.files
  if (!Array.isArray(declared)) throw new Error('manifest.files 必须是数组')
  const payloadNames = new Set(names.filter(name => name !== 'manifest.json' && name !== 'manifest.sig'))
  const declaredNames = new Set<string>()
  for (const [index, raw] of declared.entries()) {
    const entry = asObject(raw, `manifest.files[${index}]`)
    const path = requireString(entry.path, `manifest.files[${index}].path`, 32)
    if (declaredNames.has(path)) throw new Error(`manifest.files 重复声明 ${path}`)
    declaredNames.add(path)
    const data = requireFile(files, path, limitForFile(path))
    if (entry.bytes !== data.length) throw new Error(`${path} 字节数与 manifest 不一致`)
    const expectedHash = requireString(entry.sha256, `manifest.files[${index}].sha256`, 64)
    if (!/^[0-9a-f]{64}$/.test(expectedHash) || await sha256(data) !== expectedHash) {
      throw new Error(`${path} SHA-256 与 manifest 不一致`)
    }
  }
  if (!sameSet(payloadNames, declaredNames)) throw new Error('ZIP 内容与 manifest.files 不一致')
}

function validateAndCompileSafeCss(source: string): string {
  if (/[\\@!]/.test(source) || source.includes('/*') || source.includes('*/')) {
    throw new Error('theme.css 包含 Safe CSS 不允许的 token')
  }
  const rules: string[] = []
  let cursor = 0
  let declarations = 0
  while (cursor < source.length) {
    while (/\s/.test(source[cursor] ?? '')) cursor += 1
    if (cursor >= source.length) break
    const open = source.indexOf('{', cursor)
    const close = source.indexOf('}', open + 1)
    if (open === -1 || close === -1 || source.slice(open + 1, close).includes('{')) {
      throw new Error('theme.css 规则块不完整')
    }
    const selector = source.slice(cursor, open).trim()
    const match = SELECTOR_PATTERN.exec(selector)
    if (match === null) {
      throw new Error(`theme.css 选择器不受支持：${selector}`)
    }
    const part = match[1]
    if (part === undefined || !PARTS.has(part)) throw new Error(`theme.css 选择器不受支持：${selector}`)
    const body = source.slice(open + 1, close).trim()
    const seen = new Set<string>()
    const compiled: string[] = []
    for (const raw of body.split(';')) {
      const declaration = raw.trim()
      if (declaration === '') continue
      const separator = declaration.indexOf(':')
      if (separator < 1) throw new Error('theme.css 声明缺少属性和值')
      const property = declaration.slice(0, separator).trim().toLowerCase()
      const value = declaration.slice(separator + 1).trim()
      if (!PROPERTIES.has(property) || seen.has(property)) throw new Error(`theme.css 属性不受支持或重复：${property}`)
      validateSafeValue(value, property)
      seen.add(property)
      compiled.push(`${property}: ${value}`)
      declarations += 1
      if (declarations > 512) throw new Error('theme.css 声明数不能超过 512')
    }
    if (compiled.length === 0) throw new Error('theme.css 不允许空规则')
    const scoped = match[1] === 'root'
      ? `html[data-dream-skin]${match[2] === undefined ? '' : `:${match[2]}`}`
      : `html[data-dream-skin] ${selector}`
    rules.push(`${scoped} { ${compiled.join('; ')}; }`)
    if (rules.length > 128) throw new Error('theme.css 规则数不能超过 128')
    cursor = close + 1
  }
  if (rules.length === 0) throw new Error('theme.css 至少需要一条 Safe CSS 规则')
  return rules.join('\n')
}

function validateSafeValue(value: string, property: string): void {
  if (value.length < 1 || value.length > 512 || !SAFE_VALUE.test(value)) {
    throw new Error(`theme.css 的 ${property} 值不受支持`)
  }
  for (const match of value.matchAll(/([a-z][a-z-]*)\(/gi)) {
    const functionName = match[1] as string
    if (!SAFE_FUNCTIONS.has(functionName.toLowerCase())) {
      throw new Error(`theme.css 函数不受支持：${functionName}`)
    }
  }
  for (const match of value.matchAll(/var\(([^)]*)\)/gi)) {
    const variable = (match[1] as string).trim()
    if (!/^--[a-z0-9-]+$/i.test(variable) || !VARIABLES.has(variable)) {
      throw new Error(`theme.css 变量不受支持：${variable}`)
    }
  }
  if (/\b(?:url|expression|javascript)\b/i.test(value)) throw new Error(`theme.css 的 ${property} 值不安全`)
}

function validateColors(value: unknown): DreamSkinColors {
  if (value === undefined) return DEFAULT_COLORS
  const colors = asObject(value, 'theme.json.colors')
  const output = {} as Record<(typeof COLOR_KEYS)[number], string>
  for (const key of COLOR_KEYS) {
    const color = requireString(colors[key], `theme.json.colors.${key}`, 64)
    if (!COLOR_PATTERN.test(color)) throw new Error(`theme.json.colors.${key} 不是受支持的颜色`)
    output[key] = color
  }
  return Object.freeze(output)
}

function validateArt(value: unknown): DreamSkinTheme['art'] {
  const art = value === undefined ? {} : asObject(value, 'theme.json.art')
  return Object.freeze({
    focusX: finiteRange(art.focusX ?? 0.5, 'theme.json.art.focusX'),
    focusY: finiteRange(art.focusY ?? 0.5, 'theme.json.art.focusY'),
    safeArea: validateEnum(art.safeArea ?? 'none', ['left', 'right', 'none'], 'theme.json.art.safeArea'),
    taskMode: validateEnum(art.taskMode ?? 'ambient', ['ambient', 'full', 'off'], 'theme.json.art.taskMode'),
  })
}

function finiteRange(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`${label} 必须在 0 到 1 之间`)
  }
  return value
}

function validateThemeId(value: unknown): string {
  const id = requireString(value, 'theme.json.id', 64)
  if (!/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(id) || id.length < 3) throw new Error('theme.json.id 格式无效')
  return id
}

function localThemeId(value: unknown, fileName: string): string {
  if (typeof value === 'string' && /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(value) && value.length >= 3 && value.length <= 64) {
    return value
  }
  const slug = fileName.replace(/\.zip$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '').slice(0, 48)
  return `local.${slug || 'dream-skin'}`
}

function localThemeName(value: unknown, fileName: string): string {
  if (typeof value === 'string' && value.trim() !== '' && Array.from(value).length <= 80 && !/[\u0000-\u001f\u007f]/.test(value)) {
    return value.trim()
  }
  const fallback = fileName.replace(/\.zip$/i, '').replace(/[\u0000-\u001f\u007f]/g, '').trim()
  return Array.from(fallback || 'Dream Skin').slice(0, 80).join('')
}

function validateEnum<const T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) throw new Error(`${label} 不受支持`)
  return value as T
}

function requireFile(files: Unzipped, name: string, limit: number): Uint8Array {
  const value = files[name]
  if (value === undefined || value.length < 1 || value.length > limit) throw new Error(`${name} 缺失、为空或超过大小限制`)
  return value
}

function limitForFile(name: string): number {
  if (name === 'theme.json' || name === 'manifest.json') return MAX_MANIFEST_BYTES
  if (name === 'theme.css') return MAX_CSS_BYTES
  if (name === 'LICENSE.txt') return MAX_LICENSE_BYTES
  if (name === 'manifest.sig') return MAX_SIGNATURE_BYTES
  return IMAGE_MEDIA.has(name) ? MAX_IMAGE_BYTES : 0
}

function decodeJson(bytes: Uint8Array, label: string): unknown {
  try {
    return JSON.parse(decodeText(bytes, label))
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(`${label} 不是有效 JSON`)
    throw error
  }
}

function decodeText(bytes: Uint8Array, label: string): string {
  try {
    const text = decoder.decode(bytes)
    if (text.includes('\0')) throw new Error(`${label} 包含 NUL 字符`)
    return text
  } catch (error) {
    if (error instanceof TypeError) throw new Error(`${label} 不是有效 UTF-8`)
    throw error
  }
}

function asObject(value: unknown, label: string): JsonObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error(`${label} 必须是对象`)
  return value as JsonObject
}

function requireString(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || value.trim() === '' || Array.from(value).length > max || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error(`${label} 必须是有效字符串`)
  }
  return value.trim()
}

function detectImageMedia(bytes: Uint8Array): string | undefined {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (png.every((byte, index) => bytes[index] === byte)) return 'image/png'
  if (bytes.length >= 12 && decoder.decode(bytes.subarray(0, 4)) === 'RIFF' && decoder.decode(bytes.subarray(8, 12)) === 'WEBP') return 'image/webp'
  return undefined
}

function mediaForName(name: string): string | undefined {
  if (/\.png$/i.test(name)) return 'image/png'
  if (/\.webp$/i.test(name)) return 'image/webp'
  if (/\.jpe?g$/i.test(name)) return 'image/jpeg'
  return undefined
}

function decodeBase64(value: string): Uint8Array {
  try {
    const binary = atob(value)
    return Uint8Array.from(binary, character => character.charCodeAt(0))
  } catch {
    throw new Error('Dream Skin 文件编码无效')
  }
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 32_768
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes).buffer)
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

function sameSet(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  return left.size === right.size && [...left].every(value => right.has(value))
}
