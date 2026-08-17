import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'

const source = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url))

export default defineConfig({
  root: source('./'),
  base: './',
  plugins: [tsconfigPaths({ projects: [source('../../tsconfig.base.client.json')] }), react()],
  resolve: {
    alias: [{ find: /^node:module$/, replacement: source('./src/renderer/node-module-stub.ts') }],
  },
  define: {
    'process.versions.node': '"0.0.0"',
    'process.execArgv': '[]',
    'process.env.CORDIS_SHARED': 'undefined',
  },
  server: { host: '127.0.0.1', strictPort: false },
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: true },
})
