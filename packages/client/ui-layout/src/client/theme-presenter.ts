/**
 * Global theme DOM applier: projects the resolved ThemeSnapshot onto the
 * document — `html { color-scheme }` for native UA chrome (scrollbars, form
 * controls), `body[data-ds-dark-theme]` for the token palette, the active
 * theme's alias-token overrides as inline CSS variables on body, the content
 * font-size axis (`--dsh-content-font-size`), and one presenter-owned
 * `meta[name="theme-color"]` for surrounding browser UI. Pure DOM writes, no
 * React involvement; the presenter only ever retracts what it wrote itself,
 * so foreign attributes, metadata, and inline styles survive.
 */
import type { DreamSkinTheme, ThemeSnapshot } from '@deepseek-ai/dsh-client-ui-theme/client'

/** Body attribute selecting the dark base palette in the token stylesheets. */
export const DARK_ATTRIBUTE = 'data-ds-dark-theme'
/** Root attribute enabling the isolated Dream Skin bridge stylesheet. */
export const DREAM_SKIN_ATTRIBUTE = 'data-dream-skin'

/** Body variable carrying the user's content font size in px. */
export const CONTENT_FONT_SIZE_VARIABLE = '--dsh-content-font-size'

/** Applies theme snapshots to the document; one instance per plugin fiber. */
export class ThemePresenter {
  /** Token names this presenter wrote in the last apply (its retraction set). */
  private appliedTokens: string[] = []
  /** The single metadata node this presenter inserts and removes. */
  private readonly themeColorMeta: HTMLMetaElement
  /** Validated Safe CSS node for the selected Dream Skin package. */
  private readonly dreamSkinStyle: HTMLStyleElement

  /** Create the presenter-owned metadata node before the first snapshot arrives. */
  constructor() {
    this.themeColorMeta = document.createElement('meta')
    this.themeColorMeta.name = 'theme-color'
    this.dreamSkinStyle = document.createElement('style')
    this.dreamSkinStyle.dataset.dreamSkinSafeCss = ''
  }

  /**
   * Project a snapshot onto the document: set root `color-scheme` and the body
   * palette attribute from `active.colorScheme` (never the id — `system` is
   * resolved upstream), publish the content font-size axis, then replace the
   * previously applied token variables with `active.tokens`. Browser
   * theme-color metadata follows the computed body background after those
   * writes, so the rendered palette remains the color authority.
   * @param snapshot - resolved theme snapshot from ctx.theme.
   * @param dreamSkin - selected renderer-local package, or null for the default skin.
   */
  apply(snapshot: ThemeSnapshot, dreamSkin: DreamSkinTheme | null = null): void {
    const scheme = dreamSkin?.appearance === 'light' || dreamSkin?.appearance === 'dark'
      ? dreamSkin.appearance
      : snapshot.active.colorScheme
    document.documentElement.style.colorScheme = scheme
    this.applyDreamSkin(dreamSkin, scheme)
    const body = document.body
    if (scheme === 'dark') body.setAttribute(DARK_ATTRIBUTE, '')
    else body.removeAttribute(DARK_ATTRIBUTE)
    body.style.setProperty(CONTENT_FONT_SIZE_VARIABLE, `${snapshot.fontSize}px`)
    for (const name of this.appliedTokens) body.style.removeProperty(name)
    this.appliedTokens = []
    const tokens = dreamSkin === null
      ? snapshot.active.tokens
      : { ...snapshot.active.tokens, ...dreamSkinTokens(dreamSkin) }
    for (const [name, value] of Object.entries(tokens)) {
      body.style.setProperty(name, value)
      this.appliedTokens.push(name)
    }
    this.themeColorMeta.content = getComputedStyle(body).backgroundColor
    if (!this.themeColorMeta.isConnected) document.head.append(this.themeColorMeta)
  }

  private applyDreamSkin(theme: DreamSkinTheme | null, scheme: 'light' | 'dark' = 'light'): void {
    const root = document.documentElement
    const body = document.body
    if (theme === null) {
      root.removeAttribute(DREAM_SKIN_ATTRIBUTE)
      root.removeAttribute('data-dream-shell')
      root.removeAttribute('data-dream-art-safe')
      root.removeAttribute('data-dream-task-mode')
      body.removeAttribute(DREAM_SKIN_ATTRIBUTE)
      this.dreamSkinStyle.remove()
      this.dreamSkinStyle.textContent = ''
      return
    }
    root.setAttribute(DREAM_SKIN_ATTRIBUTE, 'active')
    root.setAttribute('data-dream-shell', scheme)
    root.setAttribute('data-dream-art-safe', theme.art.safeArea)
    root.setAttribute('data-dream-task-mode', theme.art.taskMode)
    body.setAttribute(DREAM_SKIN_ATTRIBUTE, 'active')
    this.dreamSkinStyle.textContent = theme.safeCss
    if (!this.dreamSkinStyle.isConnected) document.head.append(this.dreamSkinStyle)
  }

  /** Retract root color-scheme, palette and Dream Skin attributes, token variables, the font-size axis, and owned nodes. */
  dispose(): void {
    document.documentElement.style.removeProperty('color-scheme')
    const body = document.body
    body.removeAttribute(DARK_ATTRIBUTE)
    body.style.removeProperty(CONTENT_FONT_SIZE_VARIABLE)
    this.applyDreamSkin(null)
    for (const name of this.appliedTokens) body.style.removeProperty(name)
    this.appliedTokens = []
    this.themeColorMeta.remove()
  }
}

function dreamSkinTokens(theme: DreamSkinTheme): Record<string, string> {
  const colors = theme.colors
  return {
    '--ds-theme-color-background': colors.background,
    '--ds-theme-color-panel': colors.panel,
    '--ds-theme-color-panel-alt': colors.panelAlt,
    '--ds-theme-color-accent': colors.accent,
    '--ds-theme-color-accent-alt': colors.accentAlt,
    '--ds-theme-color-secondary': colors.secondary,
    '--ds-theme-color-highlight': colors.highlight,
    '--ds-theme-color-text': colors.text,
    '--ds-theme-color-muted': colors.muted,
    '--ds-theme-color-line': colors.line,
    '--ds-theme-font-family': 'system-ui',
    '--ds-theme-font-scale': '1',
    '--ds-theme-surface-opacity': '0.86',
    '--ds-theme-surface-blur': '18px',
    '--ds-theme-surface-radius': '16px',
    '--ds-theme-surface-border-alpha': '0.35',
    '--ds-theme-surface-shadow': `0 18px 48px color-mix(in srgb, ${colors.background} 38%, transparent)`,
    '--ds-theme-image-focus-x': `${theme.art.focusX * 100}%`,
    '--ds-theme-image-focus-y': `${theme.art.focusY * 100}%`,
    '--ds-theme-image-zoom': '1',
    '--ds-theme-image-dim': '0.14',
    '--ds-theme-image-task-intensity': theme.art.taskMode === 'off' ? '0' : theme.art.taskMode === 'full' ? '1' : '0.55',
    '--ds-theme-density-scale': '1',
    '--ds-theme-motion-level': '1',
    '--dsh-dream-skin-image': `url(${JSON.stringify(theme.imageDataUrl)})`,
    '--dsw-alias-bg-base': `color-mix(in srgb, ${colors.background} 84%, transparent)`,
    '--dsw-alias-bg-layer-1': `color-mix(in srgb, ${colors.panel} 88%, transparent)`,
    '--dsw-alias-bg-layer-2': `color-mix(in srgb, ${colors.panelAlt} 90%, transparent)`,
    '--dsw-alias-bg-layer-3': `color-mix(in srgb, ${colors.panelAlt} 96%, transparent)`,
    '--dsw-alias-bg-overlay': `color-mix(in srgb, ${colors.panel} 94%, transparent)`,
    '--dsw-alias-bg-module-platform': `color-mix(in srgb, ${colors.panelAlt} 86%, transparent)`,
    '--dsw-alias-border-l1': `color-mix(in srgb, ${colors.line} 42%, transparent)`,
    '--dsw-alias-border-l2': `color-mix(in srgb, ${colors.line} 58%, transparent)`,
    '--dsw-alias-border-l3': `color-mix(in srgb, ${colors.line} 72%, transparent)`,
    '--dsw-alias-brand-primary': colors.accent,
    '--dsw-alias-brand-text': colors.accent,
    '--dsw-alias-label-primary': colors.text,
    '--dsw-alias-label-primary-bluish': colors.text,
    '--dsw-alias-label-secondary': colors.muted,
    '--dsw-alias-label-tertiary': `color-mix(in srgb, ${colors.muted} 76%, transparent)`,
    '--dsw-alias-label-caption': colors.muted,
    '--dsw-alias-interactive-bg-hover': `color-mix(in srgb, ${colors.highlight} 14%, transparent)`,
    '--dsw-alias-interactive-bg-active': `color-mix(in srgb, ${colors.accent} 20%, transparent)`,
    '--dsw-alias-button-primary-fill': colors.accent,
    '--dsw-alias-button-primary-hover': colors.accentAlt,
    '--dsw-alias-button-tool-bar-fill': `color-mix(in srgb, ${colors.panelAlt} 88%, transparent)`,
    '--dsw-alias-button-tool-bar-hover': `color-mix(in srgb, ${colors.highlight} 18%, transparent)`,
    '--dsw-alias-markdown-code-block': `color-mix(in srgb, ${colors.panel} 92%, transparent)`,
    '--dsw-alias-markdown-code-block-banner': `color-mix(in srgb, ${colors.panelAlt} 94%, transparent)`,
    '--dsw-alias-markdown-inline-code': `color-mix(in srgb, ${colors.panelAlt} 90%, transparent)`,
    '--dsw-specific-sidebar-fill': `color-mix(in srgb, ${colors.panel} 82%, transparent)`,
  }
}
