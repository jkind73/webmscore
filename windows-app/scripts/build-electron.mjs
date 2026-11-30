import esbuild from 'esbuild'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')

await esbuild.build({
  entryPoints: [
    path.join(root, 'electron/main.ts'),
    path.join(root, 'electron/preload.ts'),
  ],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  outdir: path.join(root, 'dist-electron'),
  outExtension: { '.js': '.cjs' },
  external: ['electron'],
  sourcemap: true,
})

console.log('Built Electron main & preload bundles -> dist-electron/')
