/** Electron Renderer entry over the shared Client shell and local roster. */

import { AppWebEntry } from '@deepseek-ai/dsh-client-web'
import { DESKTOP_MANIFEST, DESKTOP_PLUGINS } from './roster.ts'

const root = document.getElementById('root')
if (root === null) throw new Error('electron renderer: missing #root')

void new AppWebEntry(root, {
  manifest: DESKTOP_MANIFEST,
  staticPlugins: DESKTOP_PLUGINS,
}).run()
