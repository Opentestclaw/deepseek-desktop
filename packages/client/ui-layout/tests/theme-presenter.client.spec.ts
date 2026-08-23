// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { DreamSkinTheme, ThemeSnapshot } from '@deepseek-ai/dsh-client-ui-theme/client'
import {
  DARK_ATTRIBUTE, DREAM_SKIN_ATTRIBUTE, ThemePresenter,
} from '@deepseek-ai/dsh-client-ui-layout/src/client/theme-presenter.ts'

const LIGHT_THEME_COLOR = 'rgb(255, 255, 255)'
const DARK_THEME_COLOR = 'rgb(21, 21, 23)'

function snapshot(colorScheme: 'light' | 'dark', tokens: Record<string, string> = {}, fontSize = 14): ThemeSnapshot {
  // The presenter must key off colorScheme, not the id — keep them distinct.
  const active = { id: `${colorScheme}-test`, colorScheme, tokens }
  return { preference: colorScheme, fontSize, active, themes: [active], revision: 1 }
}

const DREAM_SKIN: DreamSkinTheme = {
  id: 'aurora.test',
  name: 'Aurora',
  appearance: 'dark',
  colors: {
    background: '#101827', panel: '#172033', panelAlt: '#22304a', accent: '#789cff',
    accentAlt: '#a78bfa', secondary: '#60a5fa', highlight: '#fbbf24', text: '#f8fafc',
    muted: '#cbd5e1', line: '#64748b',
  },
  art: { focusX: 0.25, focusY: 0.75, safeArea: 'left', taskMode: 'ambient' },
  imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  safeCss: 'html[data-dream-skin] [data-ds-part="main"] { border-radius: 16px; }',
}

function clearThemePresentation(): void {
  document.head.querySelectorAll(
    'meta[name="theme-color"], style[data-theme-presenter-test], style[data-dream-skin-safe-css]',
  ).forEach((node) => { node.remove() })
  document.documentElement.removeAttribute(DREAM_SKIN_ATTRIBUTE)
  document.documentElement.removeAttribute('data-dream-shell')
  document.documentElement.removeAttribute('data-dream-art-safe')
  document.documentElement.removeAttribute('data-dream-task-mode')
  document.body.removeAttribute(DREAM_SKIN_ATTRIBUTE)
}

function themeColorMeta(): HTMLMetaElement | null {
  return document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
}

beforeEach(() => {
  clearThemePresentation()
  document.documentElement.style.removeProperty('color-scheme')
  document.body.removeAttribute(DARK_ATTRIBUTE)
  document.body.removeAttribute('style')
  const style = document.createElement('style')
  style.dataset.themePresenterTest = ''
  style.textContent = `
    body { background-color: ${LIGHT_THEME_COLOR}; }
    body[${DARK_ATTRIBUTE}] { background-color: ${DARK_THEME_COLOR}; }
  `
  document.head.append(style)
})

afterEach(clearThemePresentation)

describe('ThemePresenter', () => {
  it('light scheme sets root color-scheme and leaves the dark attribute absent', () => {
    const presenter = new ThemePresenter()
    presenter.apply(snapshot('light'))
    expect(document.documentElement.style.colorScheme).toBe('light')
    expect(document.body.hasAttribute(DARK_ATTRIBUTE)).toBe(false)
    expect(themeColorMeta()?.content).toBe(LIGHT_THEME_COLOR)
  })

  it('dark scheme sets root color-scheme, the attribute, and metadata; switching to light updates one node', () => {
    const presenter = new ThemePresenter()
    presenter.apply(snapshot('dark'))
    const meta = themeColorMeta()
    expect(document.documentElement.style.colorScheme).toBe('dark')
    expect(document.body.hasAttribute(DARK_ATTRIBUTE)).toBe(true)
    expect(meta?.content).toBe(DARK_THEME_COLOR)
    presenter.apply(snapshot('light'))
    expect(document.documentElement.style.colorScheme).toBe('light')
    expect(document.body.hasAttribute(DARK_ATTRIBUTE)).toBe(false)
    expect(themeColorMeta()).toBe(meta)
    expect(meta?.content).toBe(LIGHT_THEME_COLOR)
    expect(document.head.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1)
  })

  it('applies tokens as inline variables and clears the previous set on theme change', () => {
    const presenter = new ThemePresenter()
    presenter.apply(snapshot('dark', { '--dsw-alias-bg': '#111', '--dsw-alias-fg': '#eee' }))
    expect(document.body.style.getPropertyValue('--dsw-alias-bg')).toBe('#111')
    expect(document.body.style.getPropertyValue('--dsw-alias-fg')).toBe('#eee')
    presenter.apply(snapshot('light', { '--dsw-alias-bg': '#fff' }))
    expect(document.body.style.getPropertyValue('--dsw-alias-bg')).toBe('#fff')
    // The old theme's extra variable is gone, not merged.
    expect(document.body.style.getPropertyValue('--dsw-alias-fg')).toBe('')
  })

  it('publishes the content font size and follows changes', () => {
    const presenter = new ThemePresenter()
    presenter.apply(snapshot('light'))
    expect(document.body.style.getPropertyValue('--dsh-content-font-size')).toBe('14px')
    presenter.apply(snapshot('light', {}, 17))
    expect(document.body.style.getPropertyValue('--dsh-content-font-size')).toBe('17px')
  })

  it('layers Dream Skin presentation and fully retracts it when restored', () => {
    const presenter = new ThemePresenter()
    presenter.apply(snapshot('light'), DREAM_SKIN)
    expect(document.documentElement.getAttribute(DREAM_SKIN_ATTRIBUTE)).toBe('active')
    expect(document.documentElement.getAttribute('data-dream-shell')).toBe('dark')
    expect(document.body.getAttribute(DREAM_SKIN_ATTRIBUTE)).toBe('active')
    expect(document.body.style.getPropertyValue('--ds-theme-color-accent')).toBe('#789cff')
    expect(document.head.querySelector('style[data-dream-skin-safe-css]')?.textContent).toContain('border-radius')

    presenter.apply(snapshot('light'))
    expect(document.documentElement.hasAttribute(DREAM_SKIN_ATTRIBUTE)).toBe(false)
    expect(document.body.hasAttribute(DREAM_SKIN_ATTRIBUTE)).toBe(false)
    expect(document.body.style.getPropertyValue('--ds-theme-color-accent')).toBe('')
    expect(document.head.querySelector('style[data-dream-skin-safe-css]')).toBeNull()
  })

  it('dispose removes scheme, attributes, font size, variables, and owned nodes while sparing foreign styles', () => {
    document.body.style.setProperty('--foreign', 'kept')
    const presenter = new ThemePresenter()
    presenter.apply(snapshot('dark', { '--dsw-alias-bg': '#111' }))
    const meta = themeColorMeta()
    presenter.dispose()
    expect(document.documentElement.style.colorScheme).toBe('')
    expect(document.body.hasAttribute(DARK_ATTRIBUTE)).toBe(false)
    expect(document.body.style.getPropertyValue('--dsw-alias-bg')).toBe('')
    expect(document.body.style.getPropertyValue('--dsh-content-font-size')).toBe('')
    expect(document.body.style.getPropertyValue('--foreign')).toBe('kept')
    expect(meta?.isConnected).toBe(false)
  })
})
