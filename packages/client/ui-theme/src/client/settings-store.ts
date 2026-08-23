/**
 * Appearance row slot store: a mirror of the theme service snapshot. The
 * plugin's apply-world change listener is the only writer; the row component
 * reads via props.useStore.
 */
import { defineStore, type EngineStoreHandle } from '@deepseek-ai/dsh-client-runtime/client'
import type { ThemePreference } from '../theme-settings.ts'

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
