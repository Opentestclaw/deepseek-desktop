/** Desktop-only capability disclosure registered into the shared settings shell. */

import type { ReactNode } from 'react'
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import css from './desktop-capabilities.module.css'

type DesktopCapabilityKey =
  | 'nav'
  | 'title'
  | 'intro'
  | 'available'
  | 'availableDetail'
  | 'unavailable'
  | 'cloudTitle'
  | 'cloudReason'
  | 'accountTitle'
  | 'accountReason'
  | 'devicesTitle'
  | 'devicesReason'
  | 'marketTitle'
  | 'marketReason'
  | 'reviewTitle'
  | 'reviewReason'
  | 'controlTitle'
  | 'controlReason'
  | 'updatesTitle'
  | 'updatesReason'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Desktop transport status and explicit unavailable-feature explanations. */
    'desktop.capabilities': DesktopCapabilityKey
  }
}

const NS = 'desktop.capabilities'

const zh: Record<DesktopCapabilityKey, string> = {
  nav: '桌面能力',
  title: '桌面客户端能力',
  intro: '界面通过受限 Preload API 连接本地 Harness。以下入口会保留在 Codex 风格布局中，但只在真实依赖接入后启用。',
  available: '本地 Harness 已连接',
  availableDetail: 'Electron Main 通过逐行 stdio JSON-RPC 启动和管理 desktop profile；会话、工具、设置、凭据与交互均来自现有 Harness 插件。',
  unavailable: '当前不可用',
  cloudTitle: 'Cloud / Worktree 执行模式',
  cloudReason: '需要远程执行提供方、工作树生命周期服务和对应权限模型。',
  accountTitle: '账号、用量与计费',
  accountReason: '需要账号服务、用量计量接口和计费提供方。',
  devicesTitle: '语音、宠物与设备连接',
  devicesReason: '需要媒体采集、设备配对和设备侧服务插件。',
  marketTitle: '插件市场安装',
  marketReason: '需要受信任的市场目录、包校验和安装事务服务。当前仅显示已装配插件。',
  reviewTitle: '完整 Git / PR Review',
  reviewReason: '需要 Git 工作区服务、代码托管提供方和审查工作流。',
  controlTitle: 'Browser / Computer Control',
  controlReason: '需要浏览器或桌面自动化提供方及独立授权流程。',
  updatesTitle: '应用更新与发行渠道',
  updatesReason: '源码开发版不包含安装包、签名、公证、更新源或发行通道。',
}

const en: Record<DesktopCapabilityKey, string> = {
  nav: 'Desktop capabilities',
  title: 'Desktop client capabilities',
  intro: 'The UI reaches the local Harness through the restricted preload API. These Codex-style entry points remain visible, but activate only after their real dependencies are installed.',
  available: 'Local Harness connected',
  availableDetail: 'Electron Main starts and supervises the desktop profile over line-delimited stdio JSON-RPC. Sessions, tools, settings, credentials, and interactions come from existing Harness plugins.',
  unavailable: 'Currently unavailable',
  cloudTitle: 'Cloud / Worktree execution',
  cloudReason: 'Requires a remote execution provider, worktree lifecycle service, and matching permission model.',
  accountTitle: 'Account, usage, and billing',
  accountReason: 'Requires account services, usage metering, and a billing provider.',
  devicesTitle: 'Voice, pets, and connected devices',
  devicesReason: 'Requires media capture, device pairing, and device-side service plugins.',
  marketTitle: 'Plugin marketplace installation',
  marketReason: 'Requires a trusted catalog, package verification, and transactional installation. The current client only lists composed plugins.',
  reviewTitle: 'Complete Git / PR review',
  reviewReason: 'Requires Git workspace services, a source-hosting provider, and a review workflow.',
  controlTitle: 'Browser / Computer Control',
  controlReason: 'Requires browser or desktop automation providers and a separate authorization flow.',
  updatesTitle: 'Application updates and release channels',
  updatesReason: 'The source-only development client has no installer, signing, notarization, update feed, or release channel.',
}

const unavailable = [
  ['cloudTitle', 'cloudReason'],
  ['accountTitle', 'accountReason'],
  ['devicesTitle', 'devicesReason'],
  ['marketTitle', 'marketReason'],
  ['reviewTitle', 'reviewReason'],
  ['controlTitle', 'controlReason'],
  ['updatesTitle', 'updatesReason'],
] as const satisfies readonly (readonly [DesktopCapabilityKey, DesktopCapabilityKey])[]

type DesktopCapabilitiesProps = PropsRuntime<'settings.section'> & PropsLocale<typeof NS>

/** Render desktop support status without simulating unavailable product data. */
export function DesktopCapabilities({ t }: DesktopCapabilitiesProps): ReactNode {
  return (
    <section
      className={css.root}
      data-dream-slot="desktop-capabilities"
      data-ds-part="desktop-capabilities"
    >
      <header className={css.header}>
        <p className={css.eyebrow}>Electron · stdio JSON-RPC</p>
        <h2>{t('title')}</h2>
        <p>{t('intro')}</p>
      </header>
      <div className={css.available} data-state="available">
        <span className={css.statusDot} aria-hidden="true" />
        <div>
          <strong>{t('available')}</strong>
          <p>{t('availableDetail')}</p>
        </div>
      </div>
      <h3 className={css.subheading}>{t('unavailable')}</h3>
      <div className={css.grid}>
        {unavailable.map(([title, reason]) => (
          <article className={css.card} data-state="unavailable" key={title}>
            <span className={css.badge}>{t('unavailable')}</span>
            <h4>{t(title)}</h4>
            <p>{t(reason)}</p>
          </article>
        ))}
      </div>
    </section>
  )
}

/** Services required by the desktop-only settings contribution. */
export const inject = ['slots', 'locale']

/** Register desktop capability copy and its settings page. */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'electron: desktop capability dictionaries')
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'desktop-capabilities',
    order: 80,
    label: () => ctx.locale.bind(NS)('nav'),
    locale: NS,
  }, DesktopCapabilities))
}
