import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { composeEntries, loadOverlayPatches } from '@deepseek-ai/dsh-app-boot'

const basePatch = fileURLToPath(new URL('../../base/cordis.patch.yml', import.meta.url))
const desktopPatch = fileURLToPath(new URL('../cordis.patch.yml', import.meta.url))

describe('desktop bundle composition', () => {
  it('mounts the GUI business surface and stdio carrier without a Web or server-side Client runtime', () => {
    const entries = composeEntries([
      loadOverlayPatches('desktop-test', basePatch),
      loadOverlayPatches('desktop-test', desktopPatch),
    ])
    const names = entries.map(entry => entry.name)
    expect(names).toEqual(expect.arrayContaining([
      '@deepseek-ai/dsh-host-apiproxy',
      '@deepseek-ai/dsh-host-stdio-jsonrpc',
      '@deepseek-ai/dsh-api-gateway',
      '@deepseek-ai/dsh-client-locale',
      '@deepseek-ai/dsh-client-ui-conversation',
      '@deepseek-ai/dsh-client-ui-deliverables',
      '@deepseek-ai/dsh-client-ui-settings-general',
      '@deepseek-ai/dsh-client-ui-theme',
      '@deepseek-ai/dsh-workspace',
      '@deepseek-ai/dsh-settings-file',
      '@deepseek-ai/dsh-credentials-local',
      '@deepseek-ai/dsh-agent-presets',
    ]))
    expect(names).not.toEqual(expect.arrayContaining([
      '@deepseek-ai/dsh-host-webserver',
      '@deepseek-ai/dsh-client-modules',
      '@deepseek-ai/dsh-client-hmr',
      '@deepseek-ai/dsh-session-log-export',
      '@deepseek-ai/dsh-web-app',
    ]))
    expect(entries.find(entry => entry.id === 'hmr')?.disabled).toBe(true)
    expect(entries.find(entry => entry.id === 'stdio-jsonrpc')?.name)
      .toBe('@deepseek-ai/dsh-host-stdio-jsonrpc')
  })
})
