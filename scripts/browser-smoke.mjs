import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chromium, firefox, webkit } from 'playwright-core';

const PORT = Number(process.env.PORT ?? 4175);
// Set SMOKE_URL to check a copy that is already being served (a preview or the
// live site). Without it, this serves the local build in dist/.
const REMOTE_URL = process.env.SMOKE_URL;
const URL = REMOTE_URL ?? `http://127.0.0.1:${PORT}/`;
const browserName = process.env.BROWSER ?? 'chromium';
const browserType = { chromium, firefox, webkit }[browserName];
if (!browserType) throw new Error(`Unsupported BROWSER=${browserName}`);

let server;
let browser;
try {
  if (!REMOTE_URL) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT)], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] });
    await waitForServer(URL);
  }
  const executablePath = process.env.BROWSER_PATH ?? (browserName === 'chromium' ? systemChromePath() : undefined);
  // Headless Firefox blocklists WebGL on GPU-less CI runners; force software
  // WebGL so MapLibre can create a context (Chromium/WebKit already do this).
  const firefoxWebglPrefs =
    browserName === 'firefox'
      ? {
          firefoxUserPrefs: {
            'webgl.force-enabled': true,
            'webgl.disabled': false,
            'gfx.webrender.all': true,
            'gfx.webrender.software': true,
          },
        }
      : {};
  browser = await browserType.launch({ headless: true, ...firefoxWebglPrefs, ...(executablePath && existsSync(executablePath) ? { executablePath } : {}) });

  for (const viewport of [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'phone', width: 390, height: 844 },
    { name: 'narrow phone', width: 320, height: 568 },
  ]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => {
      // A GPU-less CI runner may provide no WebGL backend (e.g. headless
      // Firefox), so MapLibre cannot create a map context there. The UI shell
      // must still render — assert that below — but ignore only this specific
      // environment limitation, not other page errors.
      if (/webgl|Failed to initialize WebGL|Exhausted GL driver/i.test(error.message)) return;
      errors.push(error.message);
    });
    await page.addInitScript(() => localStorage.setItem('kmz-viewer:prefs', JSON.stringify({ baseLayerId: 'blank', labels: false, cluster: true, theme: 'light', sidebarWidth: 340, sidebarCollapsed: false })));
    await page.goto(URL, { waitUntil: 'domcontentloaded' });

    await expectVisible(page, '#map-toolbar');
    await expectVisible(page, '#toolbar-open');
    await expectVisible(page, '.toolbar-menu > summary');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 1) throw new Error(`${viewport.name}: horizontal overflow is ${overflow}px`);

    if (viewport.width <= 720) {
      await page.locator('#sidebar-close').click();
      await page.waitForTimeout(220);
      const sidebarTransform = await page.locator('#sidebar').evaluate((element) => getComputedStyle(element).transform);
      if (sidebarTransform === 'none') throw new Error(`${viewport.name}: mobile sidebar did not become a drawer`);
    }
    await page.locator('.toolbar-menu > summary').click();
    await page.locator('#about-button').click();
    await expectVisible(page, '.about-dialog[open]');
    await page.getByRole('button', { name: 'Done' }).click();

    if (viewport.width <= 720) {
      await page.locator('#sidebar-toggle').click();
    }
    if (errors.length) throw new Error(`${viewport.name}: ${errors.join('; ')}`);
    await context.close();
  }
  console.log(`${browserName}: desktop and mobile smoke checks passed${REMOTE_URL ? ` at ${REMOTE_URL}` : ''}`);
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
}

async function expectVisible(page, selector) {
  await page.locator(selector).waitFor({ state: 'visible', timeout: 10_000 });
}

async function waitForServer(url) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (server?.exitCode != null) throw new Error(`Preview server exited with code ${server.exitCode}`);
    try { if ((await fetch(url)).ok) return; } catch { /* starting */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Preview server did not become ready at ${url}`);
}

function systemChromePath() {
  if (process.platform === 'darwin') return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (process.platform === 'win32') return 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  return '/usr/bin/google-chrome';
}
