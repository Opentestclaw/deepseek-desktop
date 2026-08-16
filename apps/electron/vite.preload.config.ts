import { fileURLToPath } from 'node:url'
import { builtinModules } from 'node:module'
import { defineConfig } from 'vite'
import tsconfigPaths from 'vite-tsconfig-paths'

const source = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url))

export default defineConfig({
  plugins: [tsconfigPaths({ projects: [source('../../tsconfig.base.json')] })],
  build: {
    target: 'node22',
    outDir: source('./lib'),
    emptyOutDir: false,
    sourcemap: true,
    lib: { entry: source('./src/preload.ts'), formats: ['cjs'], fileName: () => 'preload.cjs' },
    rollupOptions: { external: ['electron', ...builtinModules, ...builtinModules.map(name => `node:${name}`)] },
  },
})
