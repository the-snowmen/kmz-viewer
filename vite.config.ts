import { defineConfig } from 'vite';

// Avoid a hard dependency on @types/node just for this one env read.
declare const process: { env: Record<string, string | undefined> };

// A relative base path, so one build runs at a domain root (Cloudflare),
// under a sub-path (GitHub Pages at /kmz-viewer/) and in the Tauri app.
// Set VITE_BASE at build time only if a host needs an absolute path.
const base = process.env.VITE_BASE ?? './';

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
