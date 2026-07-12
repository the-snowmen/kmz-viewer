import { describe, expect, it } from 'vitest';
import { documentToGeoJSON } from '../../src/render/maplibre/toGeoJSON.ts';
import { parseKml } from '../../src/parser/parseKml.ts';
import { SAMPLE_KML } from '../fixtures/sample.kml.ts';
import { collectStatistics, MAX_RENDER_COORDINATES } from '../../src/model/statistics.ts';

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

  it('simplifies only the display copy when the coordinate budget is exceeded', () => {
    const large = parseKml('<kml><Placemark id="line"><LineString><coordinates>0,0 1,1 2,2 3,3 4,4 5,5 6,6 7,7 8,8 9,9</coordinates></LineString></Placemark></kml>');
    large.statistics = collectStatistics(large);
    large.statistics.coordinateCount = MAX_RENDER_COORDINATES + 1;
    large.statistics.simplified = true;
    const node = large.nodeIndex.get('line');
    expect(node?.kind).toBe('placemark');
    if (node?.kind !== 'placemark' || node.geometry.type !== 'LineString') return;
    const originalCoordinates = node.geometry.coordinates;
    const rendered = documentToGeoJSON(large).lines.features[0]!.geometry.coordinates;
    expect(rendered.length).toBeLessThan(originalCoordinates.length);
    expect(node.geometry.coordinates).toBe(originalCoordinates);
    expect(node.geometry.coordinates).toHaveLength(10);
  });
});
