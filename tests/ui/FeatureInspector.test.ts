import { describe, expect, it, vi } from 'vitest';
import { FeatureInspector } from '../../src/ui/FeatureInspector.ts';
import { parseKml } from '../../src/parser/parseKml.ts';

describe('FeatureInspector', () => {
  it('renders geometry, attributes, navigation, and copy actions', () => {
    const container = document.createElement('section');
    const callbacks = { onClose: vi.fn(), onZoom: vi.fn(), onNavigate: vi.fn(), onCopy: vi.fn() };
    const inspector = new FeatureInspector(container, callbacks);
    const parsed = parseKml(`<kml><Placemark id="a"><name>Alpha</name><ExtendedData><Data name="Status"><value>Open</value></Data></ExtendedData><LineString><coordinates>1,2,3 4,5,6</coordinates></LineString></Placemark></kml>`);
    const node = parsed.nodeIndex.get('a');
    if (node?.kind !== 'placemark') throw new Error('Expected placemark');

    inspector.render(node, { title: 'Survey', fileName: 'survey-data.kml' }, ['before', 'a', 'after']);

    expect(container.hidden).toBe(false);
    expect(container.textContent).toContain('Alpha');
    expect(container.textContent).toContain('Source: survey-data.kml');
    expect(container.textContent).toContain('LineString');
    expect(container.textContent).toContain('Status');
    expect(container.textContent).toContain('1, 2, 3');
    (container.querySelector('[aria-label="Previous feature"]') as HTMLButtonElement).click();
    expect(callbacks.onNavigate).toHaveBeenCalledWith('before');
    [...container.querySelectorAll('button')].find((button) => button.textContent === 'Copy coordinates')?.click();
    expect(callbacks.onCopy).toHaveBeenCalledWith('1, 2, 3\n4, 5, 6', 'Coordinates');
  });

  it('clears and hides itself', () => {
    const container = document.createElement('section');
    const inspector = new FeatureInspector(container, { onClose: vi.fn(), onZoom: vi.fn(), onNavigate: vi.fn(), onCopy: vi.fn() });
    inspector.clear();
    expect(container.hidden).toBe(true);
    expect(container.childElementCount).toBe(0);
  });
});
