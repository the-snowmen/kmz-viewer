import { describe, expect, it } from 'vitest';
import { parseKml } from '../../src/parser/parseKml.ts';
import type { FolderNode, KmlNode, PlacemarkNode } from '../../src/model/types.ts';
import { SAMPLE_KML } from '../fixtures/sample.kml.ts';

describe('parseKml', () => {
  const doc = parseKml(SAMPLE_KML, { resolveHref: (h) => `resolved:${h}` });

  it('preserves the Document/Folder hierarchy', () => {
    expect(doc.roots).toHaveLength(1);
    const document = doc.roots[0]!;
    expect(document.kind).toBe('document');
    expect(document.name).toBe('Sample');

    const folders = (document as FolderNode).children.filter((n) => n.kind === 'folder');
    expect(folders.map((f) => f.name)).toEqual(['Points', 'Shapes']);
  });

  it('honours <open> on folders', () => {
    const points = doc.nodeIndex.get('doc1')! as FolderNode;
    const pointsFolder = points.children.find((n) => n.name === 'Points') as FolderNode;
    expect(pointsFolder.open).toBe(true);
  });

  it('parses a Point placemark with description and ExtendedData', () => {
    const p1 = doc.nodeIndex.get('p1') as PlacemarkNode;
    expect(p1.kind).toBe('placemark');
    expect(p1.geometry).toEqual({ type: 'Point', coordinates: [-122.4, 37.8, 0] });
    expect(p1.description).toContain('<b>Hello</b>');
    expect(p1.extendedData).toEqual({ type: 'hq' });
  });

  it('resolves a StyleMap to normal + highlight styles', () => {
    const path = findByName(doc.roots, 'Path') as PlacemarkNode;
    expect(path.style.line).toEqual({ color: { r: 255, g: 0, b: 0, a: 1 }, width: 4 });
    expect(path.highlightStyle?.line).toEqual({
      color: { r: 255, g: 255, b: 0, a: 1 },
      width: 6,
    });
  });

  it('parses a Polygon and closes the ring', () => {
    const area = findByName(doc.roots, 'Area') as PlacemarkNode;
    expect(area.geometry.type).toBe('Polygon');
    if (area.geometry.type === 'Polygon') {
      const ring = area.geometry.coordinates[0]!;
      expect(ring[0]).toEqual(ring[ring.length - 1]); // closed
    }
  });

  it('parses MultiGeometry', () => {
    const cluster = findByName(doc.roots, 'Cluster') as PlacemarkNode;
    expect(cluster.geometry.type).toBe('MultiGeometry');
  });

  it('parses a GroundOverlay and resolves its icon href', () => {
    const overlay = findByName(doc.roots, 'Overlay');
    expect(overlay?.kind).toBe('groundOverlay');
    if (overlay?.kind === 'groundOverlay') {
      expect(overlay.iconHref).toBe('resolved:files/overlay.png');
      expect(overlay.latLonBox).toMatchObject({ north: 10, south: 0, east: 10, west: 0 });
    }
  });

  it('parses a viewport-anchored ScreenOverlay legend', () => {
    const legend = doc.nodeIndex.get('legend1');
    expect(legend?.kind).toBe('screenOverlay');
    if (legend?.kind === 'screenOverlay') {
      expect(legend.iconHref).toBe('resolved:files/legend.png');
      expect(legend.screenXY).toMatchObject({ x: 0.98, y: 0.04, xUnits: 'fraction' });
    }
  });

  it('records unsupported constructs as warnings', () => {
    const nl = doc.warnings.find((w) => w.kind === 'NetworkLink');
    expect(nl?.count).toBe(1);
  });

  it('computes overall bounds', () => {
    expect(doc.bounds).toBeDefined();
    const [w, s, e, n] = doc.bounds!;
    expect(w).toBeLessThanOrEqual(-122.4);
    expect(s).toBeLessThanOrEqual(0);
    expect(e).toBeGreaterThanOrEqual(6);
    expect(n).toBeGreaterThanOrEqual(37.8);
  });

  it('throws on invalid XML', () => {
    expect(() => parseKml('<kml><Document</kml>')).toThrow();
  });
});

function findByName(nodes: KmlNode[], name: string): KmlNode | undefined {
  for (const node of nodes) {
    if (node.name === name) return node;
    if (node.kind === 'folder' || node.kind === 'document') {
      const found = findByName(node.children, name);
      if (found) return found;
    }
  }
  return undefined;
}
