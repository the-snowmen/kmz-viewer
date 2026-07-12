import { spawn } from 'node:child_process';
import { writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const FEATURE_COUNT = 100_000;
const PORT = 4174;
const URL = `http://127.0.0.1:${PORT}/kmz-viewer/`;
const CHROME = process.env.CHROME_PATH ?? systemChromePath();
const fixturePath = join(tmpdir(), `kmz-viewer-${FEATURE_COUNT}-points.kml`);

let server;
let browser;

try {
  await writeFile(fixturePath, generatePointKml(FEATURE_COUNT));
  server = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js',
    'preview',
    '--host', '127.0.0.1',
    '--port', String(PORT),
  ], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] });
  await waitForServer(URL);

  browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--no-sandbox', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('kmz-viewer:prefs', JSON.stringify({
      baseLayerId: 'blank',
      labels: false,
      cluster: true,
      theme: 'light',
      sidebarWidth: 340,
      sidebarCollapsed: false,
    }));
    globalThis.__kvBenchmark = { longTasks: [], errors: [] };
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          globalThis.__kvBenchmark.longTasks.push({ startTime: entry.startTime, duration: entry.duration });
        }
      }).observe({ type: 'longtask', buffered: true });
    } catch { /* Long Tasks API may be unavailable. */ }
    addEventListener('error', (event) => globalThis.__kvBenchmark.errors.push(event.message));
    addEventListener('unhandledrejection', (event) => globalThis.__kvBenchmark.errors.push(String(event.reason)));
  });

  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  const loadStarted = await page.evaluate(() => performance.now());
  await page.evaluate((started) => {
    globalThis.__kvBenchmark.loadStarted = started;
    globalThis.__kvBenchmark.stages = [];
    const message = document.querySelector('#loading-message');
    if (message) {
      new MutationObserver(() => {
        globalThis.__kvBenchmark.stages.push({ at: performance.now(), message: message.textContent });
      }).observe(message, { childList: true, subtree: true, characterData: true });
    }
  }, loadStarted);
  await page.locator('input[type="file"]').setInputFiles(fixturePath);
  await page.getByRole('heading', { name: `${FEATURE_COUNT} points` }).waitFor({ state: 'visible', timeout: 30_000 });
  await page.waitForFunction(() => globalThis.__kvMap?.isStyleLoaded?.() === true, null, { timeout: 30_000 });
  const interactiveMs = await page.evaluate((started) => performance.now() - started, loadStarted);

  const rendering = await page.evaluate(async () => {
    const map = globalThis.__kvMap;
    const duration = 2_000;
    let frames = 0;
    const started = performance.now();
    map.easeTo({ center: [-119.5, 30.25], zoom: 10, duration });
    await new Promise((resolve) => {
      const frame = (now) => {
        frames += 1;
        if (now - started >= duration) resolve();
        else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    return { fps: frames / (duration / 1_000) };
  });

  await page.getByRole('button', { name: 'Open attribute table' }).click();
  const search = page.getByRole('searchbox', { name: 'Filter attribute table' });
  await search.waitFor({ state: 'visible' });
  const filterStarted = await page.evaluate(() => performance.now());
  await search.fill('7');
  await page.waitForFunction(() => {
    const summary = document.querySelector('.table-toolbar span')?.textContent;
    return Boolean(summary && summary !== '100000 of 100000 features');
  }, null, { timeout: 5_000 });
  const filterMs = await page.evaluate((started) => performance.now() - started, filterStarted);
  const filterResult = await page.locator('.table-toolbar span').textContent();
  const mountedRows = await page.locator('tbody tr[data-feature-id]').count();

  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  const { metrics } = await cdp.send('Performance.getMetrics');
  const jsHeapUsed = metrics.find((metric) => metric.name === 'JSHeapUsedSize')?.value ?? 0;
  const diagnostics = await page.evaluate(() => globalThis.__kvBenchmark);
  const loadEnded = loadStarted + interactiveMs;
  const loadingLongTasks = diagnostics.longTasks.filter((task) => task.startTime >= loadStarted && task.startTime <= loadEnded);
  const maxLongTaskMs = Math.max(0, ...loadingLongTasks.map((task) => task.duration));

  const report = {
    fixture: `${FEATURE_COUNT} points`,
    interactiveMs: round(interactiveMs),
    fps: round(rendering.fps),
    filterMs: round(filterMs),
    filterResult,
    mountedRows,
    jsHeapUsedMb: round(jsHeapUsed / 1024 / 1024),
    maxLongTaskMs: round(maxLongTaskMs),
    pageErrors: diagnostics.errors.length,
  };
  console.table([report]);
  console.log('Loading long tasks:', loadingLongTasks.map((task) => ({
    atMs: round(task.startTime - loadStarted),
    durationMs: round(task.duration),
  })));
  console.log('Loading stages:', diagnostics.stages.map((stage) => ({
    atMs: round(stage.at - loadStarted),
    message: stage.message,
  })));

  const failures = [];
  if (report.interactiveMs >= 5_000) failures.push(`interactive ${report.interactiveMs} ms >= 5000 ms`);
  if (report.fps < 45) failures.push(`rendering ${report.fps} FPS < 45 FPS`);
  if (report.filterMs >= 150) failures.push(`filter ${report.filterMs} ms >= 150 ms`);
  if (report.mountedRows > 200) failures.push(`${report.mountedRows} mounted rows > 200`);
  if (report.jsHeapUsedMb >= 1_200) failures.push(`heap ${report.jsHeapUsedMb} MB >= 1200 MB`);
  if (report.maxLongTaskMs >= 250) failures.push(`long task ${report.maxLongTaskMs} ms >= 250 ms`);
  if (report.pageErrors > 0) failures.push(`${report.pageErrors} page errors`);
  if (failures.length) throw new Error(`Browser performance gates failed:\n- ${failures.join('\n- ')}`);
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await unlink(fixturePath).catch(() => undefined);
}

async function waitForServer(url) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (server?.exitCode != null) throw new Error(`Preview server exited with code ${server.exitCode}`);
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch { /* Server is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Preview server did not become ready at ${url}`);
}

function generatePointKml(count) {
  const rows = new Array(count);
  for (let index = 0; index < count; index += 1) {
    rows[index] = `<Placemark id="p-${index}"><name>Point ${index}</name><ExtendedData><Data name="group"><value>${index % 10}</value></Data></ExtendedData><Point><coordinates>${-120 + (index % 1000) * 0.001},${30 + (index % 500) * 0.001}</coordinates></Point></Placemark>`;
  }
  return `<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${count} points</name>${rows.join('')}</Document></kml>`;
}

function round(value) {
  return Math.round(value * 10) / 10;
}

function systemChromePath() {
  if (process.platform === 'darwin') return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (process.platform === 'win32') return 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  return '/usr/bin/google-chrome';
}
