/** Statically linked desktop Client plugin roster. */

import * as Typert from '@deepseek-ai/dsh-typert-registry/client'
import * as Connection from '@deepseek-ai/dsh-client-connection/client'
import * as ApiGateway from '@deepseek-ai/dsh-api-gateway/client'
import * as ApiRemotes from '@deepseek-ai/dsh-api-remotes/client'
import * as Runtime from '@deepseek-ai/dsh-client-runtime/client'
import * as CordisRunner from '@deepseek-ai/dsh-cordis-client-runner/client'
import * as Theme from '@deepseek-ai/dsh-client-ui-theme/client'
import * as Locale from '@deepseek-ai/dsh-client-locale/client'
import * as Layout from '@deepseek-ai/dsh-client-ui-layout/client'
import * as Sidebar from '@deepseek-ai/dsh-client-ui-sidebar/client'
import * as Settings from '@deepseek-ai/dsh-client-ui-settings/client'
import * as SettingsGeneral from '@deepseek-ai/dsh-client-ui-settings-general/client'
import * as SettingsModels from '@deepseek-ai/dsh-client-ui-settings-models/client'
import * as SettingsInventory from '@deepseek-ai/dsh-client-ui-settings-plugin-inventory/client'
import * as Conversation from '@deepseek-ai/dsh-client-ui-conversation/client'
import * as Tool from '@deepseek-ai/dsh-client-ui-tool/client'
import * as CordisUi from '@deepseek-ai/dsh-client-ui-cordis/client'
import * as WorkflowRun from '@deepseek-ai/dsh-client-ui-workflow-run/client'
import * as Deliverables from '@deepseek-ai/dsh-client-ui-deliverables/client'
import * as Workspace from '@deepseek-ai/dsh-client-ui-workspace/client'
import * as DirectoryPicker from '@deepseek-ai/dsh-client-ui-directory-picker-native/client'
import * as InputTrigger from '@deepseek-ai/dsh-client-ui-input-trigger/client'
import * as Commands from '@deepseek-ai/dsh-client-ui-commands/client'
import * as Skill from '@deepseek-ai/dsh-client-ui-skill/client'
import * as Subagent from '@deepseek-ai/dsh-client-ui-subagent/client'
import * as Jobs from '@deepseek-ai/dsh-client-ui-jobs/client'
import * as Goal from '@deepseek-ai/dsh-client-ui-goal/client'
import * as Feedback from '@deepseek-ai/dsh-client-ui-message-feedback/client'
import * as ModelSelection from '@deepseek-ai/dsh-client-ui-model-selection/client'
import * as Permission from '@deepseek-ai/dsh-client-ui-permission-presets/client'
import * as AgentPreset from '@deepseek-ai/dsh-client-ui-agent-preset/client'
import * as SettingsPlugins from '@deepseek-ai/dsh-client-ui-settings-plugins/client'
import * as Plan from '@deepseek-ai/dsh-client-ui-plan/client'
import * as Questions from '@deepseek-ai/dsh-client-ui-user-questions/client'
import * as Trajectory from '@deepseek-ai/dsh-client-ui-trajectory/client'
import * as DesktopCapabilities from './desktop-capabilities.tsx'

/** Entry id to statically compiled plugin namespace. */
export const DESKTOP_PLUGINS: Readonly<Record<string, unknown>> = {
  '@deepseek-ai/dsh-typert-registry': Typert,
  '@deepseek-ai/dsh-client-connection': Connection,
  '@deepseek-ai/dsh-api-gateway': ApiGateway,
  '@deepseek-ai/dsh-api-remotes': ApiRemotes,
  '@deepseek-ai/dsh-client-runtime': Runtime,
  '@deepseek-ai/dsh-cordis-client-runner': CordisRunner,
  '@deepseek-ai/dsh-client-ui-theme': Theme,
  '@deepseek-ai/dsh-client-locale': Locale,
  '@deepseek-ai/dsh-client-ui-layout': Layout,
  '@deepseek-ai/dsh-client-ui-sidebar': Sidebar,
  '@deepseek-ai/dsh-client-ui-settings': Settings,
  '@deepseek-ai/dsh-client-ui-settings-general': SettingsGeneral,
  '@deepseek-ai/dsh-client-ui-settings-models': SettingsModels,
  '@deepseek-ai/dsh-client-ui-settings-plugin-inventory': SettingsInventory,
  '@deepseek-ai/dsh-client-ui-conversation': Conversation,
  '@deepseek-ai/dsh-client-ui-tool': Tool,
  '@deepseek-ai/dsh-client-ui-cordis': CordisUi,
  '@deepseek-ai/dsh-client-ui-workflow-run': WorkflowRun,
  '@deepseek-ai/dsh-client-ui-deliverables': Deliverables,
  '@deepseek-ai/dsh-client-ui-workspace': Workspace,
  '@deepseek-ai/dsh-client-ui-directory-picker-native': DirectoryPicker,
  '@deepseek-ai/dsh-client-ui-input-trigger': InputTrigger,
  '@deepseek-ai/dsh-client-ui-commands': Commands,
  '@deepseek-ai/dsh-client-ui-skill': Skill,
  '@deepseek-ai/dsh-client-ui-subagent': Subagent,
  '@deepseek-ai/dsh-client-ui-jobs': Jobs,
  '@deepseek-ai/dsh-client-ui-goal': Goal,
  '@deepseek-ai/dsh-client-ui-message-feedback': Feedback,
  '@deepseek-ai/dsh-client-ui-model-selection': ModelSelection,
  '@deepseek-ai/dsh-client-ui-permission-presets': Permission,
  '@deepseek-ai/dsh-client-ui-agent-preset': AgentPreset,
  '@deepseek-ai/dsh-client-ui-settings-plugins': SettingsPlugins,
  '@deepseek-ai/dsh-client-ui-plan': Plan,
  '@deepseek-ai/dsh-client-ui-user-questions': Questions,
  '@deepseek-ai/dsh-client-ui-trajectory': Trajectory,
  '@deepseek-ai/dsh-electron-capabilities': DesktopCapabilities,
}

const IMMEDIATE = new Set([
  '@deepseek-ai/dsh-typert-registry',
  '@deepseek-ai/dsh-client-connection',
  '@deepseek-ai/dsh-api-gateway',
  '@deepseek-ai/dsh-api-remotes',
  '@deepseek-ai/dsh-client-runtime',
  '@deepseek-ai/dsh-client-ui-theme',
  '@deepseek-ai/dsh-client-locale',
])

/** Static graph consumed by the existing shell Loader. */
export const DESKTOP_MANIFEST = {
  rev: 'desktop-local-v1',
  entries: [
    {
      id: '@deepseek-ai/dsh-client-modules',
      url: 'desktop-local:static',
      rev: 'local',
      immediately: true,
    },
    ...Object.keys(DESKTOP_PLUGINS).map(id => ({
      id,
      url: 'desktop-local:static',
      rev: 'local',
      immediately: IMMEDIATE.has(id),
    })),
  ],
}
