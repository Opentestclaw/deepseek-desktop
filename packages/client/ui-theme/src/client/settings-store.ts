/**
 * Appearance and font-size row slot stores: mirrors of the theme service
 * snapshot. The plugin's apply-world change listener is the only writer; the
 * row components read via props.useStore.
 */
import { defineStore, type EngineStoreHandle } from '@deepseek-ai/dsh-client-store'
import { DEFAULT_FONT_SIZE, type ThemePreference } from '../theme-settings.ts'

/** Store state mirrored from the theme snapshot. */
export interface AppearanceRowState {
  /** Persisted preference (selection state reads this, never the resolved active theme). */
  preference: ThemePreference
  /** Selected Dream Skin display name, or null for the base project theme. */
  dreamSkinName: string | null
  /** Base-theme revision; -1 until first sync so revision 0 lands as a change. */
  themeRevision: number
  /** Dream Skin revision; -1 until first sync. */
  dreamSkinRevision: number
}

/** Declared action shape giving the exported factory a stable return type. */
type AppearanceRowActions = {
  syncTheme: (draft: AppearanceRowState, preference: ThemePreference, revision: number) => void
  syncDreamSkin: (draft: AppearanceRowState, dreamSkinName: string | null, revision: number) => void
}

/**
 * Declares the Appearance row state and write surface.
 * @returns the store handle.
 */
export function createAppearanceRowStore(): EngineStoreHandle<AppearanceRowState, AppearanceRowActions> {
  return defineStore({
    init: (): AppearanceRowState => ({
      preference: 'system', dreamSkinName: null, themeRevision: -1, dreamSkinRevision: -1,
    }),
    actions: {
      syncTheme: (d, preference: ThemePreference, revision: number) => {
        if (revision <= d.themeRevision) return
        d.preference = preference
        d.themeRevision = revision
      },
      syncDreamSkin: (d, dreamSkinName: string | null, revision: number) => {
        if (revision <= d.dreamSkinRevision) return
        d.dreamSkinName = dreamSkinName
        d.dreamSkinRevision = revision
      },
    },
  })
}

/** Store state mirrored from the theme snapshot's font size. */
export interface FontSizeRowState {
  /** Persisted content font size in px. */
  fontSize: number
  /** Service revision; -1 until first sync so revision 0 lands as a change. */
  revision: number
}

/** Declared action shape giving the exported factory a stable return type. */
type FontSizeRowActions = {
  sync: (draft: FontSizeRowState, fontSize: number, revision: number) => void
}

/**
 * Declares the font-size row state and write surface.
 * @returns the store handle.
 */
export function createFontSizeRowStore(): EngineStoreHandle<FontSizeRowState, FontSizeRowActions> {
  return defineStore({
    init: (): FontSizeRowState => ({ fontSize: DEFAULT_FONT_SIZE, revision: -1 }),
    actions: {
      sync: (d, fontSize: number, revision: number) => {
        if (revision <= d.revision) return
        d.fontSize = fontSize
        d.revision = revision
      },
    },
  })
}
