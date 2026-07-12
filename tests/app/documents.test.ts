import { describe, expect, it } from 'vitest';
import { combineDocuments, documentIdForFeature, namespaceDocument, type OpenDocument } from '../../src/app/documents.ts';
import { parseKml } from '../../src/parser/parseKml.ts';
import { AssetResolver } from '../../src/loaders/AssetResolver.ts';

const kml = (name: string, id: string, x: number) => `<kml><Document><name>${name}</name><Placemark id="${id}"><name>${id}</name><Point><coordinates>${x},${x}</coordinates></Point></Placemark></Document></kml>`;

function opened(id: string, name: string, visible = true): OpenDocument {
  const document = namespaceDocument(parseKml(kml(name, 'same-id', Number(id.slice(-1)))), id);
  return { id, fileName: `${name}.kml`, title: name, document, resolver: new AssetResolver(), visible };
}

describe('multi-document model', () => {
  it('namespaces colliding feature ids', () => {
    const first = opened('doc-1', 'First');
    const second = opened('doc-2', 'Second');
    expect(first.document.nodeIndex.has('doc-1:same-id')).toBe(true);
    expect(second.document.nodeIndex.has('doc-2:same-id')).toBe(true);
    expect(documentIdForFeature('doc-2:same-id')).toBe('doc-2');
  });

  it('combines visible documents and bounds only', () => {
    const first = opened('doc-1', 'First');
    const second = opened('doc-2', 'Second', false);
    const combined = combineDocuments([first, second]);
    expect(combined.roots).toHaveLength(1);
    expect(combined.nodeIndex.has('doc-1:same-id')).toBe(true);
    expect(combined.nodeIndex.has('doc-2:same-id')).toBe(false);
    first.resolver.dispose(); second.resolver.dispose();
  });
});
