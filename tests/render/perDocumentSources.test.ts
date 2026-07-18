import { describe, expect, it, vi } from 'vitest';
import { combineDocuments, namespaceDocument, type OpenDocument } from '../../src/app/documents.ts';
import { parseKml } from '../../src/parser/parseKml.ts';
import { AssetResolver } from '../../src/loaders/AssetResolver.ts';
import { generatePointKml } from '../fixtures/largeKml.ts';

describe('per-document MapLibre sources', () => {
  it('keeps unaffected sources mounted while documents are added or hidden', async () => {
    Object.defineProperty(window.URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:worker') });
    const { MapLibreAdapter } = await import('../../src/render/maplibre/MapLibreAdapter.ts');
    const sources = new Map<string, unknown>();
    const layers = new Map<string, { id: string; source?: string }>();
    const map = {
      isStyleLoaded: () => true,
      addSource: (id: string, source: unknown) => sources.set(id, source),
      getSource: (id: string) => sources.get(id),
      removeSource: (id: string) => sources.delete(id),
      addLayer: (layer: { id: string; source?: string }) => layers.set(layer.id, layer),
      getLayer: (id: string) => layers.get(id),
      removeLayer: (id: string) => layers.delete(id),
      on: vi.fn(),
      getCanvas: () => ({ style: { cursor: '' } }),
      setFilter: vi.fn(),
      setLayoutProperty: vi.fn(),
      setFeatureState: vi.fn(),
      removeFeatureState: vi.fn(),
    };
    const adapter = new MapLibreAdapter();
    Reflect.set(adapter, 'map', map);
    Reflect.set(adapter, 'icons', { apply: vi.fn(async () => undefined) });
    adapter.setClustering(true);

    const first = opened('doc-1', 'First');
    const second = opened('doc-2', 'Second');
    await adapter.loadDocument(combineDocuments([first]), [{ document: first.document }]);
    const firstSources = new Map(sources);
    expect(firstSources.size).toBe(3);

    await adapter.loadDocument(combineDocuments([first, second]), [{ document: first.document }, { document: second.document }]);
    expect(sources.size).toBe(6);
    for (const [id, source] of firstSources) expect(sources.get(id)).toBe(source);

    first.visible = false;
    const secondSources = new Map([...sources].filter(([id]) => !firstSources.has(id)));
    await adapter.loadDocument(combineDocuments([first, second]), [{ document: second.document }]);
    expect(sources.size).toBe(3);
    for (const [id, source] of secondSources) expect(sources.get(id)).toBe(source);
  });
});

function opened(id: string, title: string): OpenDocument {
  const document = namespaceDocument(parseKml(generatePointKml(600)), id);
  return { id, fileName: `${title}.kml`, title, document, resolver: new AssetResolver(), visible: true };
}
