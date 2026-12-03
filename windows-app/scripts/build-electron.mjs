import esbuild from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const repoRoot = path.resolve(root, '..')

const DEMO_FILES = [
  { relRepo: 'demos/adeste.mscx', name: 'adeste.mscx' },
  { relRepo: 'demos/Amazing_grace.mscz', name: 'Amazing_grace.mscz' },
  { relRepo: 'demos/All_Dudes.mscz', name: 'All_Dudes.mscz' },
  { relRepo: 'demos/Brassed_Up.mscx', name: 'Brassed_Up.mscx' },
  { relRepo: 'demos/Dawn.mscx', name: 'Dawn.mscx' },
  { relRepo: 'demos/Dynamic_Strings.mscx', name: 'Dynamic_Strings.mscx' },
  { relRepo: 'demos/Fugue_1.mscx', name: 'Fugue_1.mscx' },
  { relRepo: 'demos/Reunion.mscz', name: 'Reunion.mscz' },
  { relRepo: 'demos/Triumph.mscz', name: 'Triumph.mscz' },
  { relRepo: 'demos/Unclaimed_Gift.mscx', name: 'Unclaimed_Gift.mscx' },
  { relRepo: 'demos/goldberg.mscz', name: 'goldberg.mscz' },
  { relRepo: 'web-example/Aequale_No_1.mscz', name: 'Aequale_No_1.mscz' },
]

const RAW_BASE = 'https://raw.githubusercontent.com/jkind73/webmscore/webmscore'

async function stageAsset(relRepo, destPath) {
  if (fs.existsSync(destPath) && fs.statSync(destPath).size > 0) return
  fs.mkdirSync(path.dirname(destPath), { recursive: true })
  const repoPath = path.join(repoRoot, relRepo)
  if (fs.existsSync(repoPath)) {
    fs.copyFileSync(repoPath, destPath)
    return
  }
  const url = `${RAW_BASE}/${relRepo}`
  try {
    const resp = await fetch(url, { redirect: 'follow' })
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    const buf = Buffer.from(await resp.arrayBuffer())
    fs.writeFileSync(destPath, buf)
    console.log(`Downloaded standalone resource -> ${path.relative(root, destPath)}`)
  } catch (err) {
    console.warn(`Warning: could not stage ${relRepo}: ${err instanceof Error ? err.message : err}`)
  }
}

await stageAsset(
  'share/sound/FluidR3Mono_GM.sf3',
  path.join(root, 'resources/soundfonts/FluidR3Mono_GM.sf3'),
)

for (const d of DEMO_FILES) {
  await stageAsset(d.relRepo, path.join(root, 'resources/demos', d.name))
}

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
