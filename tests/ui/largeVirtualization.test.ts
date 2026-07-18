import { describe, expect, it, vi } from 'vitest';
import { parseKml } from '../../src/parser/parseKml.ts';
import { generatePointKml } from '../fixtures/largeKml.ts';
import { AttributeTable } from '../../src/ui/AttributeTable.ts';
import { LayerTree } from '../../src/ui/LayerTree.ts';

describe('large UI virtualization', () => {
  it('bounds attribute and tree row DOM counts', () => {
    const kmlDocument = parseKml(generatePointKml(2_000));
    const tableRoot = globalThis.document.createElement('section');
    const treeRoot = globalThis.document.createElement('section');
    globalThis.document.body.replaceChildren(tableRoot, treeRoot);

    new AttributeTable(tableRoot, { onSelect: vi.fn(), onClose: vi.fn() }).render(kmlDocument, 'Large');
    new LayerTree(treeRoot, { onToggle: vi.fn(), onFlyTo: vi.fn() }).render(kmlDocument);

    expect(tableRoot.querySelectorAll('tbody tr[data-feature-id]').length).toBeLessThanOrEqual(160);
    expect(treeRoot.querySelectorAll('[data-node-id]').length).toBeLessThanOrEqual(180);
  });

  it('preserves filtering and keyboard navigation in virtualized views', () => {
    vi.useFakeTimers();
    const kmlDocument = parseKml(generatePointKml(2_000));
    const tableRoot = globalThis.document.createElement('section');
    const treeRoot = globalThis.document.createElement('section');
    globalThis.document.body.replaceChildren(tableRoot, treeRoot);
    const onFlyTo = vi.fn();
    const table = new AttributeTable(tableRoot, { onSelect: vi.fn(), onClose: vi.fn() });
    const tree = new LayerTree(treeRoot, { onToggle: vi.fn(), onFlyTo });
    table.render(kmlDocument, 'Large');
    tree.render(kmlDocument);

    const search = tableRoot.querySelector<HTMLInputElement>('.table-search')!;
    search.value = 'Point 1999';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(75);
    expect(tableRoot.textContent).toContain('1 of 2000 features');
    expect(tableRoot.textContent).toContain('Point 1999');

    tree.filter('Point 1999');
    expect(treeRoot.textContent).toContain('Point 1999');
    const focused = treeRoot.querySelector<HTMLElement>('[tabindex="0"]')!;
    focused.focus();
    focused.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    treeRoot.querySelector<HTMLElement>('[tabindex="0"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onFlyTo).toHaveBeenCalledWith('p-1999');
    vi.useRealTimers();
  });
});
