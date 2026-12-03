import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = __dirname
const REPO_ROOT = path.resolve(ROOT, '..')
const WEBM_DIR = path.join(ROOT, 'node_modules/webmscore')
const PDFJS_WORKER = path.join(ROOT, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs')
const SOUNDFONT_DIR = path.join(REPO_ROOT, 'share/sound')
const RES_SOUNDFONT_DIR = path.join(ROOT, 'resources/soundfonts')
const DEMOS_DIR = path.join(REPO_ROOT, 'demos')
const RES_DEMOS_DIR = path.join(ROOT, 'resources/demos')
const WEB_EXAMPLE_DIR = path.join(REPO_ROOT, 'web-example')

function mimeType(filePath: string): string {
  if (filePath.endsWith('.wasm')) return 'application/wasm'
  if (filePath.endsWith('.js') || filePath.endsWith('.mjs')) return 'application/javascript'
  if (filePath.endsWith('.data')) return 'application/octet-stream'
  return 'application/octet-stream'
}

function repoAssetsPlugin(): Plugin {
  return {
    name: 'webmscore-repo-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url || '').split('?')[0]
        if (url.startsWith('/webmscore-assets/')) {
          const rel = url.slice('/webmscore-assets/'.length)
          const target = path.join(WEBM_DIR, path.basename(rel))
          if (fs.existsSync(target) && fs.statSync(target).isFile()) {
            res.setHeader('Content-Type', mimeType(target))
            res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
            fs.createReadStream(target).pipe(res)
            return
          }
        }
        if (url === '/pdfjs/pdf.worker.min.mjs' && fs.existsSync(PDFJS_WORKER)) {
          res.setHeader('Content-Type', 'application/javascript')
          fs.createReadStream(PDFJS_WORKER).pipe(res)
          return
        }
        if (url.startsWith('/soundfonts/')) {
          const sfName = decodeURIComponent(path.basename(url.slice('/soundfonts/'.length)))
          const c1 = path.join(SOUNDFONT_DIR, sfName)
          const c2 = path.join(RES_SOUNDFONT_DIR, sfName)
          const sfTarget = fs.existsSync(c1) ? c1 : fs.existsSync(c2) ? c2 : null
          if (sfTarget && fs.statSync(sfTarget).isFile()) {
            res.setHeader('Content-Type', 'application/octet-stream')
            fs.createReadStream(sfTarget).pipe(res)
            return
          }
        }
        if (url.startsWith('/demos/')) {
          const name = path.basename(url.slice('/demos/'.length))
          const candidate1 = path.join(DEMOS_DIR, name)
          const candidate2 = path.join(WEB_EXAMPLE_DIR, name)
          const candidate3 = path.join(RES_DEMOS_DIR, name)
          const target = fs.existsSync(candidate1)
            ? candidate1
            : fs.existsSync(candidate2)
              ? candidate2
              : fs.existsSync(candidate3)
                ? candidate3
                : null
          if (target) {
            res.setHeader('Content-Type', 'application/octet-stream')
            fs.createReadStream(target).pipe(res)
            return
          }
        }
        next()
      })
    },
    writeBundle(options) {
      const outDir = options.dir || path.join(ROOT, 'dist')
      const wmDest = path.join(outDir, 'webmscore-assets')
      fs.mkdirSync(wmDest, { recursive: true })
      for (const f of [
        'webmscore.js',
        'webmscore.mjs',
        'webmscore.lib.js',
        'webmscore.lib.wasm',
        'webmscore.lib.data',
        'webmscore.lib.mem.wasm',
      ]) {
        const src = path.join(WEBM_DIR, f)
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(wmDest, f))
        }
      }
      const pdfDest = path.join(outDir, 'pdfjs')
      fs.mkdirSync(pdfDest, { recursive: true })
      if (fs.existsSync(PDFJS_WORKER)) {
        fs.copyFileSync(PDFJS_WORKER, path.join(pdfDest, 'pdf.worker.min.mjs'))
      }
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), repoAssetsPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
