import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: 'moli-offline',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const worker = readFileSync(new URL('./tools/pwa-worker.js', import.meta.url), 'utf8')
        const files = [
          ...Object.keys(bundle).filter((file) => file !== 'lab.html' && !/^assets\/hsk[456]-/.test(file)),
          'manifest.webmanifest', 'favicon.svg', 'app-icon-192.png', 'app-icon-512.png',
          'models/anya-lite.glb', 'models/chrollo-lite.glb', 'models/ichigo-lite.glb', 'models/kuroko-lite.glb',
          'draco/draco_decoder.js', 'draco/draco_decoder.wasm', 'draco/draco_wasm_wrapper.js', 'wasm/pitch.wasm',
        ]
        const hash = createHash('sha256').update(worker)
        for (const name of files) {
          const file = bundle[name]
          hash.update(file ? file.type === 'chunk' ? file.code : file.source : readFileSync(new URL(`./public/${name}`, import.meta.url)))
        }
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const BUILD_ID=${JSON.stringify(hash.digest('hex').slice(0, 16))};\nconst PRECACHE=${JSON.stringify(files)};\n${worker}` })
      },
    },
  }],
})
