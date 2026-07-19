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
    expect(container.textContent).toContain('Length');
    expect(container.textContent).toContain('km');
    expect(container.textContent).toContain('Status');
    expect(container.textContent).toContain('1, 2, 3');
    (container.querySelector('[aria-label="Previous feature"]') as HTMLButtonElement).click();
    expect(callbacks.onNavigate).toHaveBeenCalledWith('before');
    [...container.querySelectorAll('button')].find((button) => button.textContent === 'Copy coordinates')?.click();
    expect(callbacks.onCopy).toHaveBeenCalledWith('1, 2, 3\n4, 5, 6', 'Coordinates');
  });

  it('renders polygon perimeter and area', () => {
    const container = document.createElement('section');
    const inspector = new FeatureInspector(container, { onClose: vi.fn(), onZoom: vi.fn(), onNavigate: vi.fn(), onCopy: vi.fn() });
    const parsed = parseKml('<kml><Placemark id="area"><Polygon><outerBoundaryIs><LinearRing><coordinates>0,0 1,0 1,1 0,1 0,0</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></kml>');
    const node = parsed.nodeIndex.get('area');
    if (node?.kind !== 'placemark') throw new Error('Expected placemark');

    inspector.render(node, { title: 'Survey', fileName: 'area.kml' }, ['area']);

    expect(container.textContent).toContain('Perimeter');
    expect(container.textContent).toContain('Area');
    expect(container.textContent).toContain('km²');
  });

  it('renders sanitized description content in the details panel', () => {
    const container = document.createElement('section');
    const inspector = new FeatureInspector(container, { onClose: vi.fn(), onZoom: vi.fn(), onNavigate: vi.fn(), onCopy: vi.fn() });
    const parsed = parseKml('<kml><Placemark id="details"><description><![CDATA[<b>Field note</b><script>bad()</script>]]></description><Point><coordinates>1,2</coordinates></Point></Placemark></kml>');
    const node = parsed.nodeIndex.get('details');
    if (node?.kind !== 'placemark') throw new Error('Expected placemark');

    inspector.render(node, { title: 'Survey', fileName: 'details.kml' }, ['details']);

    expect(container.textContent).toContain('Description');
    expect(container.innerHTML).toContain('<b>Field note</b>');
    expect(container.innerHTML).not.toContain('<script');
  });

  it('clears and hides itself', () => {
    const container = document.createElement('section');
    const inspector = new FeatureInspector(container, { onClose: vi.fn(), onZoom: vi.fn(), onNavigate: vi.fn(), onCopy: vi.fn() });
    inspector.clear();
    expect(container.hidden).toBe(true);
    expect(container.childElementCount).toBe(0);
  });
});
