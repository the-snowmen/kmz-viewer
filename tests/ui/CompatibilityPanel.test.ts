import { describe, expect, it, vi } from 'vitest';
import { CompatibilityPanel } from '../../src/ui/CompatibilityPanel.ts';
import { parseKml } from '../../src/parser/parseKml.ts';
import { collectStatistics } from '../../src/model/statistics.ts';

describe('CompatibilityPanel', () => {
  it('categorizes warnings and creates a privacy-safe diagnostic report', () => {
    const root = document.createElement('div');
    const button = document.createElement('button');
    const count = document.createElement('span');
    const onCopy = vi.fn();
    const panel = new CompatibilityPanel(root, button, count, onCopy);
    const source = '<kml><NetworkLink/><Placemark><Model/></Placemark></kml>';
    const parsed = parseKml(source);
    parsed.statistics = collectStatistics(parsed, source.length, source.length, 12);

    panel.renderDocument(parsed, { title: 'Analysis', fileName: 'analysis.kml' });
    expect(button.disabled).toBe(false);
    expect(Number(count.textContent)).toBeGreaterThan(0);
    panel.open();
    expect(root.textContent).toContain('Unsupported KML');
    (root.querySelector('.compatibility-actions button') as HTMLButtonElement).click();
    const report = onCopy.mock.calls[0]?.[0] as string;
    expect(report).toContain('Source file: analysis.kml');
    expect(report).toContain('coordinates and ExtendedData attributes are excluded');
  });

  it('classifies safety-limit failures', () => {
    const root = document.createElement('div');
    const button = document.createElement('button');
    const count = document.createElement('span');
    const panel = new CompatibilityPanel(root, button, count, vi.fn());
    panel.renderError('KMZ expands beyond the 500 MB safety limit.');
    panel.open();
    expect(root.textContent).toContain('Security limit');
    expect(root.textContent).toContain('Reduce the file or archive size');
  });

  it('supports feedback when automated checks find no issues', () => {
    const root = document.createElement('div');
    const button = document.createElement('button');
    const count = document.createElement('span');
    const onCopy = vi.fn();
    const panel = new CompatibilityPanel(root, button, count, onCopy);
    const source = '<kml><Placemark><Point><coordinates>1,2</coordinates></Point></Placemark></kml>';
    const parsed = parseKml(source);
    parsed.statistics = collectStatistics(parsed, source.length, source.length, 4);

    panel.renderDocument(parsed, { title: 'Field export', fileName: 'field.kml' });
    expect(button.disabled).toBe(false);
    expect(count.hidden).toBe(true);
    panel.open();
    expect(root.textContent).toContain('No automated issues detected');
    expect(root.textContent).toContain('Report display problem');
    (root.querySelector('.compatibility-actions button') as HTMLButtonElement).click();
    expect(onCopy.mock.calls[0]?.[0]).toContain('Issues: none detected automatically');
  });
});
