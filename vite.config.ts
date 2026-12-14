import { defineConfig, type Plugin } from 'vitest/config'
import react from '@vitejs/plugin-react'

// `npm run dev` forwards /v1 to the API (or to the local mock: set NANO3_API=http://127.0.0.1:8791).
const target = process.env.NANO3_API || 'https://api.cllapi.com'
// Built pages may only talk to their own origin and the API (the key can't be sent anywhere else).
const api = (process.env.VITE_API_BASE || 'https://api.cllapi.com').replace(/\/+$/, '')
const CSP = `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' ${api} blob: data:; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'`

function csp(): Plugin {
  return {
    name: 'csp',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), csp()],
  build: { outDir: 'dist', sourcemap: false },
  server: { proxy: { '/v1': { target, changeOrigin: true } } },
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] },
})
