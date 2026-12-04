import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

// A relative base path, so one build runs at a domain root (Cloudflare),
// under a sub-path (GitHub Pages at /kmz-viewer/) and in the Tauri app.
// Set VITE_BASE at build time only if a host needs an absolute path.
const base = process.env.VITE_BASE ?? './';

// package.json holds the one version number the app shows.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

function git(...args: string[]): string | null {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null; // not a git checkout, or git is not installed
  }
}

// Writes dist/version.json, so anyone can ask a deployed site which build it
// is serving. "modified" is true when the build had uncommitted changes.
function versionFile(): Plugin {
  return {
    name: 'version-file',
    apply: 'build',
    generateBundle() {
      const commit = git('rev-parse', 'HEAD');
      const changes = git('status', '--porcelain');
      const info = { version, commit, modified: commit === null ? null : changes !== '' };
      this.emitFile({ type: 'asset', fileName: 'version.json', source: `${JSON.stringify(info, null, 2)}\n` });
    },
  };
}

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  plugins: [versionFile()],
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
