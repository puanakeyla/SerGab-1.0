/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      sonner: '/src/lib/sonner.tsx',
    },
  },
  server: {
    port: 5173,
  },
  // Unit & komponen test (npm test). jsdom = DOM tiruan supaya komponen React bisa di-render di Node.
  test: {
    environment: 'jsdom',
    // describe/test/expect/vi sebagai global (tanpa `import from 'vitest'`). Selain ringkas, ini
    // menghindari bug Windows: terminal VS Code memberi cwd `c:\` (huruf kecil) sehingga modul
    // vitest yang di-import termuat dua kali ("Vitest failed to find the current suite").
    globals: true,
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
    coverage: { include: ['src/**/*.{ts,tsx}'], exclude: ['src/**/*.test.ts', 'src/main.tsx'] },
  },
})
