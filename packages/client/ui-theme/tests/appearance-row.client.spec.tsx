// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import { AppearanceRow } from '../src/client/AppearanceRow.tsx'
import type { AppearanceRowComponentProps } from '../src/client/AppearanceRow.tsx'
import { createAppearanceRowStore } from '../src/client/settings-store.ts'
import type { ThemePreference } from '../src/client/index.ts'

afterEach(cleanup)

const COPY: Record<string, string> = {
  'appearance.title': 'Appearance',
  'appearance.light': 'Light',
  'appearance.dark': 'Dark',
  'appearance.system': 'System',
  'appearance.dream.title': 'Dream Skin',
  'appearance.dream.default': 'Using default',
  'appearance.dream.active': 'Active: Aurora',
  'appearance.dream.import': 'Import ZIP',
  'appearance.dream.importing': 'Importing',
  'appearance.dream.restore': 'Restore default',
  'appearance.dream.invalid': 'Import failed',
}

function emptySessions() {
  const store = createSnapshotStore<SessionListState>(
    { ids: [], byId: {}, current: undefined, phase: 'ready', subagentsByParent: {}, jobsBySession: {}, currentAddress: undefined })
  return bindSnapshotSelector(store)
}
function emptyWorkspaces() {
  const store = createSnapshotStore<WorkspaceSnapshot>({
    items: [], archivedSessionIds: [], state: 'idle', phase: 'ready', error: null,
  })
  return bindSnapshotSelector(store)
}

type AttentionSnapshot = Parameters<Parameters<AppearanceRowComponentProps['useSessionPendingInteraction']>[0]>[0]
const noAttention: AttentionSnapshot = new Map()
const useSessionPendingInteraction: AppearanceRowComponentProps['useSessionPendingInteraction'] = selector => selector(noAttention)

function mount(preference: ThemePreference = 'system', dreamSkinName: string | null = null) {
  // Real store instance — the sanctioned zero-machinery path for tests.
  const store = createAppearanceRowStore().create()
  store.actions.syncTheme(preference, 0)
  store.actions.syncDreamSkin(dreamSkinName, 0)
  const setTheme = vi.fn()
  const importDreamSkin = vi.fn(async () => {})
  const clearDreamSkin = vi.fn(async () => {})
  const props: AppearanceRowComponentProps = {
    useSessions: emptySessions(),
    useSessionPendingInteraction,
    useWorkspaces: emptyWorkspaces(),
    useStore: bindSnapshotSelector(store),
    actions: store.actions,
    t: (key: string) => COPY[key] ?? key,
    setTheme,
    importDreamSkin,
    clearDreamSkin,
  }
  const rendered = render(<AppearanceRow {...props} />)
  return { store, setTheme, importDreamSkin, clearDreamSkin, ...rendered }
}

function file(bytes: readonly number[], name = 'aurora.zip'): File {
  const buffer = Uint8Array.from(bytes).buffer
  return { name, size: buffer.byteLength, arrayBuffer: vi.fn(async () => buffer) } as unknown as File
}

const pressed = (name: RegExp): string | null =>
  screen.getByRole('button', { name }).getAttribute('aria-pressed')

describe('AppearanceRow', () => {
  it('renders the title and three cubes with the preference cube selected', () => {
    mount('dark')
    expect(screen.getByText('Appearance')).toBeDefined()
    expect(pressed(/Dark/)).toBe('true')
    expect(pressed(/Light/)).toBe('false')
    expect(pressed(/System/)).toBe('false')
  })

  it('click drives setTheme; selection follows the store mirror, not the click echo', () => {
    const b = mount('dark')
    fireEvent.click(screen.getByRole('button', { name: /Light/ }))
    expect(b.setTheme).toHaveBeenCalledWith('light')
    // No store write yet: selection is unchanged.
    expect(pressed(/Dark/)).toBe('true')
    act(() => { b.store.actions.syncTheme('light', 1) })
    expect(pressed(/Light/)).toBe('true')
    expect(pressed(/Dark/)).toBe('false')
  })

  it('shows the selected Dream Skin and restores it through the injected action', async () => {
    const b = mount('system', 'Aurora')
    expect(screen.getByText('Active: Aurora')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Restore default' }))
    await vi.waitFor(() => { expect(b.clearDreamSkin).toHaveBeenCalledOnce() })
  })

  it('opens the file control and imports its bytes while showing busy state', async () => {
    let finish!: () => void
    const pending = new Promise<void>((resolve) => { finish = resolve })
    const b = mount('system', 'Aurora')
    b.importDreamSkin.mockReturnValueOnce(pending)
    const input = screen.getByLabelText('Import ZIP', { selector: 'input' }) as HTMLInputElement
    const click = vi.spyOn(input, 'click')
    fireEvent.click(screen.getByRole('button', { name: 'Import ZIP' }))
    expect(click).toHaveBeenCalledOnce()

    fireEvent.change(input, { target: { files: [file([1, 2, 3])] } })
    await screen.findByText('Importing')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Restore default' }).disabled).toBe(true)
    finish()
    await vi.waitFor(() => {
      expect(b.importDreamSkin).toHaveBeenCalledWith({ name: 'aurora.zip', base64: 'AQID' })
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Import ZIP' }).disabled).toBe(false)
    })
    expect(input.value).toBe('')
  })

  it('ignores an empty picker and reports oversized or rejected packages', async () => {
    const b = mount()
    const input = screen.getByLabelText('Import ZIP', { selector: 'input' })
    fireEvent.change(input, { target: { files: null } })
    expect(b.importDreamSkin).not.toHaveBeenCalled()

    fireEvent.change(input, {
      target: { files: [{ name: 'huge.zip', size: 32 * 1024 * 1024 + 1 }] },
    })
    await screen.findByRole('alert')
    expect(screen.getByText('Import failed')).toBeDefined()
    expect(b.importDreamSkin).not.toHaveBeenCalled()

    b.importDreamSkin.mockRejectedValueOnce(new Error('invalid package'))
    fireEvent.change(input, { target: { files: [file([])] } })
    await vi.waitFor(() => { expect(b.importDreamSkin).toHaveBeenCalledOnce() })
    expect(screen.getByRole('alert').textContent).toBe('Import failed')
  })

  it('reports restore failures and tolerates unmount while an import settles', async () => {
    const failed = mount('system', 'Aurora')
    failed.clearDreamSkin.mockRejectedValueOnce(new Error('storage failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Restore default' }))
    await screen.findByRole('alert')
    failed.unmount()

    let finish!: () => void
    const pending = new Promise<void>((resolve) => { finish = resolve })
    const unmounted = mount()
    unmounted.importDreamSkin.mockReturnValueOnce(pending)
    fireEvent.change(screen.getByLabelText('Import ZIP', { selector: 'input' }), {
      target: { files: [file([1])] },
    })
    await vi.waitFor(() => { expect(unmounted.importDreamSkin).toHaveBeenCalledOnce() })
    unmounted.unmount()
    finish()
    await pending
  })
})
