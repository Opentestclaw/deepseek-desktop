/** Appearance and font-size row stores: snapshot-mirror actions and the revision guards. */
import { describe, expect, it } from 'vitest'
import { createAppearanceRowStore, createFontSizeRowStore } from '../src/client/settings-store.ts'

describe('createAppearanceRowStore', () => {
  it('init shape: system preference with revision at -1', () => {
    const store = createAppearanceRowStore().create()
    expect(store.getSnapshot()).toEqual({
      preference: 'system', dreamSkinName: null, themeRevision: -1, dreamSkinRevision: -1,
    })
  })

  it('sync mirrors the preference and advances the revision', () => {
    const store = createAppearanceRowStore().create()
    store.actions.syncTheme('dark', 0)
    store.actions.syncDreamSkin('Aurora', 0)
    expect(store.getSnapshot()).toEqual({
      preference: 'dark', dreamSkinName: 'Aurora', themeRevision: 0, dreamSkinRevision: 0,
    })
    store.actions.syncTheme('light', 2)
    expect(store.getSnapshot().preference).toBe('light')
    expect(store.getSnapshot().themeRevision).toBe(2)
  })

  it('revision guard drops stale and duplicate writes', () => {
    const store = createAppearanceRowStore().create()
    store.actions.syncTheme('dark', 3)
    store.actions.syncTheme('system', 2)
    store.actions.syncTheme('system', 3)
    expect(store.getSnapshot().preference).toBe('dark')
    expect(store.getSnapshot().themeRevision).toBe(3)
    store.actions.syncDreamSkin('Aurora', 3)
    store.actions.syncDreamSkin('Stale', 2)
    store.actions.syncDreamSkin('Duplicate', 3)
    expect(store.getSnapshot().dreamSkinName).toBe('Aurora')
    expect(store.getSnapshot().dreamSkinRevision).toBe(3)
  })
})

describe('createFontSizeRowStore', () => {
  it('init shape: default size with revision at -1', () => {
    const store = createFontSizeRowStore().create()
    expect(store.getSnapshot()).toEqual({ fontSize: 14, revision: -1 })
  })

  it('sync mirrors the size; the revision guard drops stale and duplicate writes', () => {
    const store = createFontSizeRowStore().create()
    store.actions.sync(16, 3)
    expect(store.getSnapshot()).toEqual({ fontSize: 16, revision: 3 })
    store.actions.sync(12, 2)
    store.actions.sync(12, 3)
    expect(store.getSnapshot().fontSize).toBe(16)
    expect(store.getSnapshot().revision).toBe(3)
  })
})
