import { describe, expect, it, vi } from 'vitest';
import { DocumentsPanel } from '../../src/ui/DocumentsPanel.ts';
import { parseKml } from '../../src/parser/parseKml.ts';
import { AssetResolver } from '../../src/loaders/AssetResolver.ts';

describe('DocumentsPanel', () => {
  it('shows both the KML title and source filename', () => {
    const container = document.createElement('section');
    const panel = new DocumentsPanel(container, { onActivate: vi.fn(), onVisibility: vi.fn(), onZoom: vi.fn(), onClose: vi.fn() });
    panel.render([{
      id: 'doc-1',
      title: 'Conflict Analysis',
      fileName: 'gis-conflict_conflicts_2026-07-10 (1).kml',
      document: parseKml('<kml/>'),
      resolver: new AssetResolver(),
      visible: true,
    }], 'doc-1');

    expect(container.textContent).toContain('Conflict Analysis');
    expect(container.textContent).toContain('gis-conflict_conflicts_2026-07-10 (1).kml');
  });
});
