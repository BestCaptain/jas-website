import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { t } from './shared/copy.ts'
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'initial-copy',
      transformIndexHtml: (html) =>
        html.replaceAll('__TITLE__', t.home).replace('__CUT__', t.cut).replace('__META__', t.meta),
    },
  ],
  build: { chunkSizeWarningLimit: 700 },
})
