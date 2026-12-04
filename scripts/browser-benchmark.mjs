// Loads generated files into the built app in headless Chrome and reports how
// long opening, hiding, base map switching, filtering and closing take.
//
//   node scripts/browser-benchmark.mjs              every scenario
//   node scripts/browser-benchmark.mjs points kmz   only the named ones
//
// BENCH_RUNS=3 repeats each scenario and reports the median.
// BENCH_OUT=results.json also writes the report to a file.
// Run `npm run build` first (or use `npm run benchmark:browser`).
import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { cpus, tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const PORT = 4174;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const CHROME = process.env.CHROME_PATH ?? systemChromePath();
const RUNS = Math.max(1, Number(process.env.BENCH_RUNS ?? 1));

/** Each scenario builds one file. Only `points` has pass/fail limits so far. */
const SCENARIOS = {
  points: {
    label: '100,000 points',
    file: 'points.kml',
    build: (fixtures) => fixtures.generatePointKml(100_000),
    limits: { openMs: 5_000, fps: 45, filterMs: 150, heapLoadedMb: 1_200, openBlockedMs: 250 },
  },
  lines: {
    label: '2,000 lines, 2,000,000 coordinates',
    file: 'lines.kml',
    build: (fixtures) => fixtures.generateLineKml(2_000, 1_000),
  },
  polygons: {
    label: '20,000 polygons, 1,275,000 coordinates',
    file: 'polygons.kml',
    build: (fixtures) => fixtures.generatePolygonKml(20_000, 50),
  },
  kmz: {
    label: 'KMZ: 5,000 points, 48 icons, 4 overlay images',
    file: 'images.kmz',
    build: (fixtures) => fixtures.generateImageKmz({ points: 5_000, icons: 48, overlays: 4, overlaySize: 1_024 }),
  },
};

const requested = process.argv.slice(2);
const unknown = requested.filter((name) => !(name in SCENARIOS));
if (unknown.length) {
  throw new Error(`Unknown scenario: ${unknown.join(', ')}. Choose from ${Object.keys(SCENARIOS).join(', ')}.`);
}
const names = requested.length ? requested : Object.keys(SCENARIOS);

let server;
let browser;
const workDir = await mkdtemp(join(tmpdir(), 'kmz-viewer-benchmark-'));

try {
  const fixtures = await loadFixtures();
  server = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js',
    'preview',
    '--host', '127.0.0.1',
    '--port', String(PORT),
  ], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] });
  await waitForServer(`${ORIGIN}/`);

  browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--no-sandbox', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  const environment = {
    commit: gitCommit(),
    browser: `Chrome ${browser.version()}`,
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    cpu: cpus()[0]?.model ?? 'unknown',
    memoryGb: Math.round(totalmem() / 1024 ** 3),
    runs: RUNS,
  };
  console.log('Environment:', environment);

  const reports = [];
  const failures = [];
  for (const name of names) {
    const scenario = SCENARIOS[name];
    const filePath = join(workDir, scenario.file);
    const content = scenario.build(fixtures);
    await writeFile(filePath, content);
    const fileMb = round(content.length / 1024 / 1024);

    const runs = [];
    for (let run = 0; run < RUNS; run += 1) runs.push(await measure(filePath));
    const report = { scenario: name, fixture: scenario.label, fileMb, ...median(runs) };
    reports.push(report);
    await rm(filePath, { force: true });

    if (report.pageErrors > 0) failures.push(`${name}: ${report.pageErrors} page errors`);
    const limits = scenario.limits ?? {};
    if (limits.openMs && report.openMs >= limits.openMs) failures.push(`${name}: open ${report.openMs} ms >= ${limits.openMs} ms`);
    if (limits.fps && report.fps < limits.fps) failures.push(`${name}: ${report.fps} FPS < ${limits.fps} FPS`);
    if (limits.filterMs && report.filterMs >= limits.filterMs) failures.push(`${name}: filter ${report.filterMs} ms >= ${limits.filterMs} ms`);
    if (limits.heapLoadedMb && report.heapLoadedMb >= limits.heapLoadedMb) failures.push(`${name}: heap ${report.heapLoadedMb} MB >= ${limits.heapLoadedMb} MB`);
    if (limits.openBlockedMs && report.openBlockedMs >= limits.openBlockedMs) failures.push(`${name}: page blocked ${report.openBlockedMs} ms while opening >= ${limits.openBlockedMs} ms`);
    if (report.mountedRows > 200) failures.push(`${name}: ${report.mountedRows} table rows in the page > 200`);
  }

  for (const report of reports) {
    console.log(`${report.scenario}: ${report.fixture}, ${report.fileMb} MB file. Loaded as: ${report.features}`);
  }
  console.table(reports.map(({ stages: _stages, fixture: _fixture, features: _features, fileMb: _fileMb, ...row }) => row));
  for (const report of reports) {
    console.log(`Loading stages, ${report.scenario}:`, report.stages);
  }
  if (process.env.BENCH_OUT) {
    await writeFile(process.env.BENCH_OUT, `${JSON.stringify({ environment, reports }, null, 2)}\n`);
  }
  if (failures.length) throw new Error(`Browser benchmark limits failed:\n- ${failures.join('\n- ')}`);
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(workDir, { recursive: true, force: true });
}

/**
 * Open one file in a fresh page and time each step.
 *
 * Times:
 * - openMs: file chosen until the document is listed and the map style is ready.
 * - idleMs: file chosen until the map has finished drawing.
 * - hideAllMs / showAllMs: top Places checkbox clicked until the map has redrawn.
 *   The map's own fade adds about 0.6 s to these whatever the file.
 * - baseMapMs: base map changed until the document is drawn again.
 * - closeMs: Close clicked until the empty state is back.
 * - ...BlockedMs: the longest single stretch the page could not respond
 *   during that step (the longest "long task").
 * Heap figures are the page's JavaScript heap after garbage collection. They
 * leave out workers and GPU memory.
 */
async function measure(filePath) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  // Keep runs repeatable and offline: only the local preview server answers.
  await context.route((url) => url.origin !== ORIGIN, (route) => route.abort());
  const page = await context.newPage();
  await page.addInitScript(installPageHelpers);
  // Named in the error if a step fails or times out.
  let step = 'load the app';

  try {
    await page.goto(`${ORIGIN}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => globalThis.__kvMap?.isStyleLoaded?.() === true, null, { timeout: 30_000 });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    await cdp.send('HeapProfiler.enable');
    const heapMb = async () => {
      await cdp.send('HeapProfiler.collectGarbage');
      const { metrics } = await cdp.send('Performance.getMetrics');
      return round((metrics.find((metric) => metric.name === 'JSHeapUsedSize')?.value ?? 0) / 1024 / 1024);
    };
    const heapEmptyMb = await heapMb();

    step = 'open the file';
    const loadStarted = await page.evaluate(() => globalThis.__kvBenchmark.watchLoading());
    await page.locator('input[type="file"]').setInputFiles(filePath);
    await page.locator('.document-name').first().waitFor({ state: 'visible', timeout: 120_000 });
    await page.waitForFunction(() => globalThis.__kvMap?.isStyleLoaded?.() === true, null, { timeout: 60_000 });
    const openMs = await page.evaluate((started) => performance.now() - started, loadStarted);
    await page.evaluate(() => globalThis.__kvBenchmark.settle());
    const idleMs = await page.evaluate((started) => performance.now() - started, loadStarted);
    const features = await page.locator('.status').first().textContent();
    const heapLoadedMb = await heapMb();

    step = 'pan and zoom';
    const fps = await page.evaluate(async () => {
      const map = globalThis.__kvMap;
      const duration = 2_000;
      let frames = 0;
      const started = performance.now();
      map.easeTo({ zoom: map.getZoom() + 2, duration });
      await new Promise((resolve) => {
        const frame = (now) => {
          frames += 1;
          if (now - started >= duration) resolve();
          else requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      });
      map.easeTo({ zoom: map.getZoom() - 2, duration: 0 });
      return frames / (duration / 1_000);
    });

    // Hide and show everything from the top of the Places tree.
    step = 'hide and show all';
    const toggleAll = () => globalThis.__kvBenchmark.timeToIdle(() => document.querySelector('#layer-tree input.tree-check')?.click());
    const hideAll = await page.evaluate(toggleAll);
    const showAll = await page.evaluate(toggleAll);

    step = 'filter the attribute table';
    await page.getByRole('button', { name: 'Toggle attribute table' }).click();
    const search = page.getByRole('searchbox', { name: 'Filter attribute table' });
    await search.waitFor({ state: 'visible' });
    const summary = page.locator('.table-toolbar span').first();
    const unfiltered = await summary.textContent();
    const filterStarted = await page.evaluate(() => performance.now());
    await search.fill('7');
    await page.waitForFunction((before) => {
      const text = document.querySelector('.table-toolbar span')?.textContent;
      return Boolean(text && text !== before);
    }, unfiltered, { timeout: 10_000 });
    const filterMs = await page.evaluate((started) => performance.now() - started, filterStarted);
    const mountedRows = await page.locator('tbody tr[data-feature-id]').count();
    await page.getByRole('button', { name: 'Close attribute table' }).click();

    // Switch the base map. Tiles are blocked, so this times the rebuild only.
    step = 'switch the base map';
    const baseMap = await page.evaluate(() => {
      const map = globalThis.__kvMap;
      const before = Object.keys(map.getStyle().sources);
      const select = document.querySelector('#baselayer-switcher select');
      return globalThis.__kvBenchmark.timeToIdle(
        () => {
          select.value = 'carto-light';
          select.dispatchEvent(new Event('change'));
        },
        () => {
          const now = map.getStyle()?.sources ?? {};
          return before.every((id) => id in now);
        },
      );
    });

    step = 'close the document';
    const closeStarted = await page.evaluate(() => performance.now());
    await page.getByRole('button', { name: 'Close document' }).first().click();
    await page.locator('#sidebar-empty').waitFor({ state: 'visible', timeout: 60_000 });
    const closeMs = await page.evaluate((started) => performance.now() - started, closeStarted);
    await page.evaluate(() => globalThis.__kvBenchmark.settle());
    const heapClosedMb = await heapMb();

    const diagnostics = await page.evaluate(() => globalThis.__kvBenchmark);
    const loadEnded = loadStarted + idleMs;
    const loadingLongTasks = diagnostics.longTasks.filter((task) => task.startTime >= loadStarted && task.startTime <= loadEnded);
    return {
      features,
      openMs: round(openMs),
      idleMs: round(idleMs),
      fps: round(fps),
      hideAllMs: hideAll.ms == null ? null : round(hideAll.ms),
      hideAllBlockedMs: round(hideAll.blockedMs),
      showAllMs: showAll.ms == null ? null : round(showAll.ms),
      showAllBlockedMs: round(showAll.blockedMs),
      filterMs: round(filterMs),
      mountedRows,
      baseMapMs: baseMap.ms == null ? null : round(baseMap.ms),
      baseMapBlockedMs: round(baseMap.blockedMs),
      closeMs: round(closeMs),
      heapLoadedMb: round(heapLoadedMb - heapEmptyMb),
      heapClosedMb: round(heapClosedMb - heapEmptyMb),
      openBlockedMs: round(Math.max(0, ...loadingLongTasks.map((task) => task.duration))),
      pageErrors: diagnostics.errors.length,
      stages: diagnostics.stages.map((stage) => ({ atMs: round(stage.at - loadStarted), message: stage.message })),
    };
  } catch (error) {
    error.message = `While trying to ${step}: ${error.message}`;
    throw error;
  } finally {
    await context.close();
  }
}

/** Runs in the page before the app starts. */
function installPageHelpers() {
  localStorage.setItem('kmz-viewer:prefs', JSON.stringify({
    baseLayerId: 'blank',
    labels: false,
    cluster: true,
    theme: 'light',
    sidebarWidth: 340,
    sidebarCollapsed: false,
  }));

  const bench = { longTasks: [], errors: [], stages: [] };
  globalThis.__kvBenchmark = bench;
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) bench.longTasks.push({ startTime: entry.startTime, duration: entry.duration });
    }).observe({ type: 'longtask', buffered: true });
  } catch { /* The Long Tasks API may be unavailable. */ }
  addEventListener('error', (event) => bench.errors.push(event.message));
  addEventListener('unhandledrejection', (event) => bench.errors.push(String(event.reason)));

  /** Record each loading message with its time. Returns the start time. */
  bench.watchLoading = () => {
    const message = document.querySelector('#loading-message');
    if (message) {
      new MutationObserver(() => {
        const last = bench.stages[bench.stages.length - 1];
        // "Prepared 5,000 points…" repeats per batch: keep the first and last.
        const text = message.textContent ?? '';
        const kind = text.replace(/[\d,]+/g, '#');
        if (last && last.kind === kind) last.message = text === last.first ? text : `${last.first} … ${text}`;
        else bench.stages.push({ at: performance.now(), message: text, first: text, kind });
      }).observe(message, { childList: true, subtree: true, characterData: true });
    }
    return performance.now();
  };

  /** Resolve once the map has nothing left to load or draw. */
  bench.settle = () => new Promise((resolve) => {
    const map = globalThis.__kvMap;
    const check = () => {
      if (map.loaded() && !map.isMoving()) resolve();
      else map.once('idle', check);
    };
    check();
  });

  /**
   * Run `act`, then time until the map has redrawn and is idle again.
   * `done` may add a condition that must also hold. `ms` is null when the
   * action caused no redraw within the time limit. `blockedMs` is the longest
   * single stretch the page could not respond during the step.
   */
  bench.timeToIdle = async (act, done = () => true, limitMs = 120_000) => {
    await bench.settle();
    const map = globalThis.__kvMap;
    const started = performance.now();
    return new Promise((resolve) => {
      let rendered = false;
      let finished = false;
      const finish = (ms) => {
        if (finished) return;
        finished = true;
        // Long-task records arrive a moment late, so read them after a pause.
        setTimeout(() => {
          const tasks = bench.longTasks.filter((task) => task.startTime >= started - 1);
          resolve({ ms, blockedMs: Math.max(0, ...tasks.map((task) => task.duration)) });
        }, 100);
      };
      const onIdle = () => {
        if (map.loaded() && done()) finish(performance.now() - started);
        else map.once('idle', onIdle);
      };
      map.once('render', () => { rendered = true; });
      map.once('idle', onIdle);
      act();
      // No redraw at all means the action changed nothing on the map.
      setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!rendered) finish(null);
      })), 3_000);
      setTimeout(() => finish(null), limitMs);
    });
  };
}

/** Load the TypeScript fixture generators the unit benchmark also uses. */
async function loadFixtures() {
  const vite = await createServer({
    configFile: false,
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom',
  });
  try {
    const [kml, kmz] = await Promise.all([
      vite.ssrLoadModule('/tests/fixtures/largeKml.ts'),
      vite.ssrLoadModule('/tests/fixtures/imageKmz.ts'),
    ]);
    return { ...kml, ...kmz };
  } finally {
    await vite.close();
  }
}

/** Median of each numeric field across runs; other fields come from the first run. */
function median(runs) {
  const result = { ...runs[0] };
  for (const [key, value] of Object.entries(runs[0])) {
    if (typeof value !== 'number') continue;
    const values = runs.map((run) => run[key]).filter((item) => typeof item === 'number').sort((a, b) => a - b);
    result[key] = values[Math.floor(values.length / 2)];
  }
  return result;
}

function gitCommit() {
  try {
    const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
    const dirty = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim() ? ' (with local changes)' : '';
    return commit + dirty;
  } catch {
    return 'unknown';
  }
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

function round(value) {
  return Math.round(value * 10) / 10;
}

function systemChromePath() {
  if (process.platform === 'darwin') return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (process.platform === 'win32') return 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  return '/usr/bin/google-chrome';
}
