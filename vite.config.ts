import { defineConfig } from 'vite';

// Avoid a hard dependency on @types/node just for this one env read.
declare const process: { env: Record<string, string | undefined> };

// The base path differs by deployment target:
//  - GitHub Pages project site is served from /<repo>/ -> '/kmz-viewer/'
//  - Tauri and custom domains are served from root -> '/'
// Override with VITE_BASE at build time (the CI sets it for Pages).
const base = process.env.VITE_BASE ?? '/kmz-viewer/';

export default defineConfig({
  base,
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.test.ts'],
    coverage: {
      include: ['src/parser/**', 'src/security/**', 'src/loaders/**'],
    },
  },
});
