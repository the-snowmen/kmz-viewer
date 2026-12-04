import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { generateLineKml, generateMixedKml, generatePointKml, generatePolygonKml } from '../fixtures/largeKml.ts';
import { parseKmlStreaming } from '../../src/parser/parseKml.ts';
import { collectStatistics } from '../../src/model/statistics.ts';
import { documentToGeoJSON } from '../../src/render/maplibre/toGeoJSON.ts';
import { visitAll } from '../../src/model/traverse.ts';

interface BenchmarkResult {
  fixture: string;
  features: number;
  coordinates: number;
  sourceMb: number;
  generateMs: number;
  parseMs: number;
  renderDataMs: number;
  filterMs: number;
  totalMs: number;
  heapUsedMb: number;
}

const enabled = process.env.KMZ_BENCHMARK === '1';

describe.runIf(enabled)('repeatable large-document benchmark', () => {
  it('records the point, mixed, line, and polygon pipelines', () => {
    const scenarios = [
      { name: '10k points', count: 10_000, generate: generatePointKml },
      { name: '50k points', count: 50_000, generate: generatePointKml },
      { name: '100k points', count: 100_000, generate: generatePointKml },
      { name: '100k mixed', count: 100_000, generate: generateMixedKml },
      // Coordinate-heavy files: few features, 2 million and 1.275 million coordinates.
      { name: '2k lines x 1k coordinates', count: 2_000, generate: (count: number) => generateLineKml(count, 1_000) },
      { name: '20k polygons x 50 vertices', count: 20_000, generate: (count: number) => generatePolygonKml(count, 50) },
    ];
    const results = scenarios.map((scenario) => benchmark(scenario.name, scenario.count, scenario.generate));

    console.table(results);

    for (const [index, result] of results.entries()) {
      expect(result.features, result.fixture).toBe(scenarios[index]!.count);
      expect(result.totalMs, `${result.fixture} total pipeline`).toBeLessThan(5_000);
      expect(result.filterMs, `${result.fixture} attribute filter`).toBeLessThan(150);
      expect(result.heapUsedMb, `${result.fixture} loaded heap`).toBeLessThan(1_200);
    }
  }, 60_000);
});

/**
 * Run the garbage collector, so the heap figure is what the loaded document
 * keeps alive, not leftovers from the previous scenario. The collector is
 * switched on here because the test runner does not pass Node flags through.
 */
let runCollector: (() => void) | undefined;

function collectGarbage(): void {
  if (!runCollector) {
    setFlagsFromString('--expose-gc');
    runCollector = runInNewContext('gc') as () => void;
  }
  runCollector();
}

function benchmark(name: string, count: number, generate: (count: number) => string): BenchmarkResult {
  collectGarbage();
  const heapBefore = process.memoryUsage().heapUsed;
  const totalStarted = performance.now();

  const generationStarted = performance.now();
  const source = generate(count);
  const generateMs = performance.now() - generationStarted;

  const parseStarted = performance.now();
  const document = parseKmlStreaming(source);
  const parseMs = performance.now() - parseStarted;
  document.statistics = collectStatistics(document, source.length, source.length, parseMs);

  const renderStarted = performance.now();
  const renderData = documentToGeoJSON(document);
  const renderDataMs = performance.now() - renderStarted;

  const searchable: string[] = [];
  visitAll(document, (node) => {
    if (node.kind !== 'placemark') return;
    searchable.push(`${node.name ?? ''}\u0000${Object.values(node.extendedData ?? {}).join('\u0000')}`.toLowerCase());
  });
  const filterStarted = performance.now();
  searchable.filter((value) => value.includes('7'));
  const filterMs = performance.now() - filterStarted;

  // Keep renderData live until after memory sampling so the figure includes
  // the model and all three GeoJSON collections, matching the loaded state.
  expect(renderData.points.features.length + renderData.lines.features.length + renderData.polygons.features.length).toBe(count);
  const totalMs = performance.now() - totalStarted;
  collectGarbage();
  const heapUsedMb = (process.memoryUsage().heapUsed - heapBefore) / 1024 / 1024;

  return {
    fixture: name,
    features: document.statistics.featureCount,
    coordinates: document.statistics.coordinateCount,
    sourceMb: round(source.length / 1024 / 1024),
    generateMs: round(generateMs),
    parseMs: round(parseMs),
    renderDataMs: round(renderDataMs),
    filterMs: round(filterMs),
    totalMs: round(totalMs),
    heapUsedMb: round(heapUsedMb),
  };
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
