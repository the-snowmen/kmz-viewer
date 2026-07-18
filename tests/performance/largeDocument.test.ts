import { describe, expect, it } from 'vitest';
import { generateMixedKml, generatePointKml } from '../fixtures/largeKml.ts';
import { parseKmlStreaming } from '../../src/parser/parseKml.ts';
import { collectStatistics } from '../../src/model/statistics.ts';
import { documentToGeoJSON } from '../../src/render/maplibre/toGeoJSON.ts';

describe('large-document performance gate', () => {
  it.each([10_000, 50_000])('handles the %i-point scaling fixture', (count) => {
    const source = generatePointKml(count);
    const document = parseKmlStreaming(source);
    document.statistics = collectStatistics(document, source.length, source.length);
    expect(document.statistics.featureCount).toBe(count);
    expect(document.statistics.coordinateCount).toBe(count);
  }, 10_000);

  it('parses and converts 100,000 simple points within the workstation budget', () => {
    const source = generatePointKml(100_000);
    const started = Date.now();
    const document = parseKmlStreaming(source);
    document.statistics = collectStatistics(document, source.length, source.length, Date.now() - started);
    const geojson = documentToGeoJSON(document);
    const elapsed = Date.now() - started;

    expect(document.statistics.featureCount).toBe(100_000);
    expect(document.statistics.coordinateCount).toBe(100_000);
    expect(geojson.points.features).toHaveLength(100_000);
    expect(elapsed).toBeLessThan(5_000);
  }, 15_000);

  it('handles 100,000 mixed simple geometries under the coordinate budget', () => {
    const source = generateMixedKml(100_000);
    const started = Date.now();
    const document = parseKmlStreaming(source);
    document.statistics = collectStatistics(document, source.length, source.length, Date.now() - started);
    const geojson = documentToGeoJSON(document);

    expect(document.statistics.featureCount).toBe(100_000);
    expect(document.statistics.coordinateCount).toBeLessThanOrEqual(2_000_000);
    expect(geojson.points.features.length + geojson.lines.features.length + geojson.polygons.features.length).toBe(100_000);
    expect(Date.now() - started).toBeLessThan(5_000);
  }, 15_000);
});
