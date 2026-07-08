import { describe, expect, it } from 'vitest';
import { documentToGeoJSON } from '../../src/render/maplibre/toGeoJSON.ts';
import { parseKml } from '../../src/parser/parseKml.ts';
import { SAMPLE_KML } from '../fixtures/sample.kml.ts';

describe('documentToGeoJSON', () => {
  const doc = parseKml(SAMPLE_KML, { resolveHref: (h) => `resolved:${h}` });
  const gj = documentToGeoJSON(doc);

  it('splits features by geometry type', () => {
    // Sample has: 1 Point + a MultiGeometry of 2 Points = 3 point features,
    // 1 LineString, 1 Polygon.
    expect(gj.points.features.length).toBe(3);
    expect(gj.lines.features.length).toBe(1);
    expect(gj.polygons.features.length).toBe(1);
  });

  it('carries a featureId and style props on each feature', () => {
    const line = gj.lines.features[0]!;
    expect(line.properties.featureId).toBeTruthy();
    expect(line.properties.lineColor).toMatch(/rgba/);
    expect(typeof line.properties.lineWidth).toBe('number');
  });

  it('uses the same featureId for every part of a MultiGeometry', () => {
    const ids = new Set(gj.points.features.map((f) => f.properties.featureId));
    // Origin + the two multigeometry points share/differ appropriately:
    // the two multi points share one placemark id, Origin has its own.
    expect(ids.size).toBe(2);
  });
});
