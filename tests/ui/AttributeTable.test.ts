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
});
