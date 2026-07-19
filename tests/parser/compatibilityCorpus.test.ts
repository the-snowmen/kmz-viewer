import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseKml, parseKmlStreaming } from '../../src/parser/parseKml.ts';
import { collectStatistics } from '../../src/model/statistics.ts';

const corpus = (name: string): string => readFileSync(join(process.cwd(), 'tests', 'corpus', name), 'utf8');

describe('representative KML compatibility corpus', () => {
  it.each([
    ['google-tutorial-basics.kml', 3, 9],
    ['gis-export-mixed.kml', 3, 4],
    ['real-world-export-quirks.kml', 4, 15],
  ])('parses %s consistently in synchronous and worker parsers', (name, features, coordinates) => {
    const source = corpus(name);
    const synchronous = parseKml(source, { resolveHref: (href) => `archive:${href}` });
    const streaming = parseKmlStreaming(source, { resolveHref: (href) => `archive:${href}` });
    const syncStats = collectStatistics(synchronous);
    const streamStats = collectStatistics(streaming);

    expect(syncStats.featureCount).toBe(features);
    expect(streamStats.featureCount).toBe(features);
    expect(syncStats.coordinateCount).toBe(coordinates);
    expect(streamStats.coordinateCount).toBe(coordinates);
    expect(streaming.bounds).toEqual(synchronous.bounds);
  });

  it('keeps useful data while reporting unsupported Google Earth constructs', () => {
    const document = parseKmlStreaming(corpus('unsupported-earth-features.kml'));
    expect(document.warnings.map((warning) => warning.kind)).toEqual(expect.arrayContaining(['NetworkLink', 'Model', 'Track', 'PhotoOverlay', 'Tour', 'TimePrimitive']));
  });

  it('preserves common prefixed-export styles, schema attributes, holes, and assets', () => {
    const document = parseKmlStreaming(corpus('real-world-export-quirks.kml'), {
      resolveHref: (href) => `archive:${href}`,
    });
    const site = document.nodeIndex.get('schema-site');
    const parcel = document.nodeIndex.get('parcel-with-hole');
    const overlay = document.nodeIndex.get('field-overlay');

    expect(site?.kind).toBe('placemark');
    if (site?.kind === 'placemark') {
      expect(site.extendedData).toEqual({ asset_id: 'A-0012', condition: 'Needs inspection' });
      expect(site.style.icon?.href).toBe('archive:icons/site pin.png');
      expect(site.highlightStyle?.icon?.scale).toBe(1.2);
    }
    expect(parcel?.kind === 'placemark' && parcel.geometry.type === 'Polygon'
      ? parcel.geometry.coordinates.length
      : 0).toBe(2);
    expect(overlay?.kind === 'groundOverlay' ? overlay.iconHref : '').toBe('archive:overlays/field image.png');
    expect(document.warnings).toEqual([]);
  });
});
