import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// MV3 multi-entry build: popup + dashboard pages, background SW, content script.
// The built `manifest.json` (in public/) points at these hashed entry files via
// the stable names below -- we force fixed output names for SW/content so the
// manifest does not need to track Vite hashes.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: resolve(__dirname, 'popup.html'),
        dashboard: resolve(__dirname, 'dashboard.html'),
      },
      output: {
        entryFileNames: (chunk) => {
          if (chunk.name === 'popup') return 'popup.js';
          if (chunk.name === 'dashboard') return 'dashboard.js';
          return '[name].js';
        },
      },
    },
  },
});

// NOTE: background/service-worker.ts and content/content.ts are built as
// separate IIFE entries by scripts/build-entries.mjs (run as part of `build`
// via the `postbuild` step in package.json is avoided; see README).
// Simpler path used here: tsc emits them, vite copies? -- see build-entries.mjs.
