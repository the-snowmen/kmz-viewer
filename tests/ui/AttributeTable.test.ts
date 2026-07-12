import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AttributeTable } from '../../src/ui/AttributeTable.ts';
import { parseKml } from '../../src/parser/parseKml.ts';

describe('AttributeTable', () => {
  beforeEach(() => document.body.replaceChildren());

  it('renders ExtendedData columns and selects rows', () => {
    const container = document.createElement('section');
    document.body.append(container);
    const onSelect = vi.fn();
    const table = new AttributeTable(container, { onSelect, onClose: vi.fn() });
    table.render(parseKml('<kml><Placemark id="a"><name>Alpha</name><ExtendedData><Data name="Status"><value>Open</value></Data></ExtendedData><Point><coordinates>1,2</coordinates></Point></Placemark></kml>'), 'Test');
    expect(container.textContent).toContain('Status');
    expect(container.textContent).toContain('Open');
    container.querySelector<HTMLTableRowElement>('tbody tr')?.click();
    expect(onSelect).toHaveBeenCalledWith('a');
  });

  it('preserves search focus and cursor while typing continuously', () => {
    const container = document.createElement('section');
    document.body.append(container);
    const table = new AttributeTable(container, { onSelect: vi.fn(), onClose: vi.fn() });
    table.render(parseKml('<kml><Placemark><name>Alpha</name><Point><coordinates>1,2</coordinates></Point></Placemark><Placemark><name>Beta</name><Point><coordinates>2,3</coordinates></Point></Placemark></kml>'), 'Test');
    let search = container.querySelector<HTMLInputElement>('.table-search')!;
    search.focus();
    search.value = 'a';
    search.setSelectionRange(1, 1);
    search.dispatchEvent(new Event('input', { bubbles: true }));
    search = container.querySelector<HTMLInputElement>('.table-search')!;
    expect(document.activeElement).toBe(search);
    expect(search.selectionStart).toBe(1);
    search.value = 'al';
    search.setSelectionRange(2, 2);
    search.dispatchEvent(new Event('input', { bubbles: true }));
    search = container.querySelector<HTMLInputElement>('.table-search')!;
    expect(search.value).toBe('al');
    expect(document.activeElement).toBe(search);
    expect(search.selectionStart).toBe(2);
  });
});
