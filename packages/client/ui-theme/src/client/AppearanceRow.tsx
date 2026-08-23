/**
 * Appearance preference row registered into the General section item slot
 * (figma 501:30012 'Frame 2117131228'): title + three preference cubes.
 * Registered by this package — the theme feature owns its own settings
 * surface. Selection follows the persisted preference, never the resolved
 * active theme.
 */
import { useRef, useState } from 'react'
import clsx from 'clsx'
import {
  IconDarkOutline16, IconFollowsystemOutline16, IconLightOutline16,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots'
import type { ThemePreference } from '../theme-settings.ts'
import type { DreamSkinPackageInput } from './dream-skin.ts'
import type { ThemeKey } from './locales.ts'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { createAppearanceRowStore } from './settings-store.ts'
import css from './AppearanceRow.module.css'

/** Injected business face: the preference write (t rides the standard locale seat). */
export interface AppearanceRowInjected {
  /** Switch the theme preference. */
  setTheme: (id: ThemePreference) => void
  /** Validate and select one Dream Skin ZIP. */
  importDreamSkin: (input: DreamSkinPackageInput) => Promise<void>
  /** Restore the project theme without deleting light/dark/system preference. */
  clearDreamSkin: () => Promise<void>
}

/** Full component props: runtime share + store share + locale seat + injected face. */
export type AppearanceRowComponentProps =
  PropsRuntime<'settings.general.item'> & PropsStore<ReturnType<typeof createAppearanceRowStore>>
  & PropsLocale<'settings.theme'> & AppearanceRowInjected

/** Cube order and icons (figma 501:30015-30017: Light, Dark, System). */
const CUBES: readonly { id: ThemePreference; labelKey: ThemeKey; Icon: typeof IconLightOutline16 }[] = [
  { id: 'light', labelKey: 'appearance.light', Icon: IconLightOutline16 },
  { id: 'dark', labelKey: 'appearance.dark', Icon: IconDarkOutline16 },
  { id: 'system', labelKey: 'appearance.system', Icon: IconFollowsystemOutline16 },
]

/**
 * Render the Appearance row.
 * @param props - composed slot props.
 * @returns the row element tree.
 */
export function AppearanceRow({ t, setTheme, importDreamSkin, clearDreamSkin, useStore }: AppearanceRowComponentProps) {
  const preference = useStore(s => s.preference)
  const dreamSkinName = useStore(s => s.dreamSkinName)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  const selectPackage = async (file: File): Promise<void> => {
    setBusy(true)
    setError(false)
    try {
      if (file.size > 32 * 1024 * 1024) throw new Error('Dream Skin ZIP exceeds 32 MiB')
      await importDreamSkin({ name: file.name, base64: await fileToBase64(file) })
    } catch {
      setError(true)
    } finally {
      setBusy(false)
      if (inputRef.current !== null) inputRef.current.value = ''
    }
  }

  const restore = async (): Promise<void> => {
    setBusy(true)
    setError(false)
    try {
      await clearDreamSkin()
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={css.group}>
      <div className={css.title}>{t('appearance.title')}</div>
      <div className={css.cubeRow}>
        {CUBES.map(({ id, labelKey, Icon }) => (
          <button
            key={id}
            type="button"
            className={clsx(css.themeCube, preference === id && css.selected)}
            aria-pressed={preference === id}
            onClick={() => { setTheme(id) }}
          >
            <Icon />
            {t(labelKey)}
          </button>
        ))}
      </div>
      <div className={css.dreamSkinRow}>
        <div className={css.dreamSkinCopy}>
          <span className={css.dreamSkinLabel}>{t('appearance.dream.title')}</span>
          <span className={clsx(css.dreamSkinStatus, error && css.error)} role={error ? 'alert' : undefined}>
            {error
              ? t('appearance.dream.invalid')
              : dreamSkinName === null
                ? t('appearance.dream.default')
                : t('appearance.dream.active', { name: dreamSkinName })}
          </span>
        </div>
        <div className={css.dreamSkinActions}>
          {dreamSkinName !== null && (
            <button type="button" className={css.secondaryButton} disabled={busy} onClick={() => { void restore() }}>
              {t('appearance.dream.restore')}
            </button>
          )}
          <button
            type="button"
            className={css.importButton}
            disabled={busy}
            onClick={() => {
              const input = inputRef.current
              /* v8 ignore next -- the input and button are mounted by the same render. */
              if (input === null) return
              input.click()
            }}
          >
            {busy ? t('appearance.dream.importing') : t('appearance.dream.import')}
          </button>
          <input
            ref={inputRef}
            className={css.fileInput}
            type="file"
            accept=".zip,application/zip"
            aria-label={t('appearance.dream.import')}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              if (file !== undefined) void selectPackage(file)
            }}
          />
        </div>
      </div>
    </div>
  )
}

async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  const chunkSize = 32_768
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}
