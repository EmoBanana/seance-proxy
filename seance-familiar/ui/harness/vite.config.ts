import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const here = (p: string) => new URL(p, import.meta.url).pathname

// The harness swaps the SDK for local mocks. It never touches dist/index.mjs.
export default defineConfig({
  root: here('.'),
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^@kirocrew\/app-sdk\/ui$/, replacement: here('./ui-mock.tsx') },
      { find: /^@kirocrew\/app-sdk$/, replacement: here('./sdk-mock.tsx') },
    ],
  },
  server: { port: 5174, strictPort: false },
  build: { outDir: here('../harness-dist'), emptyOutDir: true },
})
