import type { KmlDocument, PlacemarkNode } from '../model/types.ts';
import { visitAll } from '../model/traverse.ts';
import { clear, el } from './dom.ts';

export interface AttributeTableCallbacks { onSelect: (featureId: string) => void; onClose: () => void; }

export class AttributeTable {
  private rows: PlacemarkNode[] = [];
  private query = '';
  private sortKey = 'name';
  private ascending = true;
  private selectedId: string | null = null;

  constructor(private readonly container: HTMLElement, private readonly cb: AttributeTableCallbacks) {}

  render(doc: KmlDocument, title: string): void {
    this.rows = [];
    visitAll(doc, (node) => { if (node.kind === 'placemark') this.rows.push(node); });
    this.container.hidden = false;
    this.draw(title);
  }

  clear(): void { this.rows = []; this.container.hidden = true; clear(this.container); }
  select(featureId: string | null): void { this.selectedId = featureId; const row = this.container.querySelector(`[data-feature-id="${CSS.escape(featureId ?? '')}"]`); row?.scrollIntoView({ block: 'nearest' }); this.drawSelection(); }

  private draw(title: string): void {
    clear(this.container);
    const columns = this.columns();
    const search = el('input', { type: 'search', class: 'table-search', placeholder: 'Filter attributes…', 'aria-label': 'Filter attribute table', oninput: () => {
      this.query = search.value.toLowerCase();
      const cursor = search.selectionStart ?? search.value.length;
      this.draw(title);
      const replacement = this.container.querySelector<HTMLInputElement>('.table-search');
      replacement?.focus();
      replacement?.setSelectionRange(cursor, cursor);
    } }) as HTMLInputElement;
    search.value = this.query;
    const table = el('table', { class: 'attribute-grid' });
    const header = el('tr');
    for (const column of columns) header.append(el('th', { scope: 'col' }, el('button', { type: 'button', onclick: () => { if (this.sortKey === column.key) this.ascending = !this.ascending; else { this.sortKey = column.key; this.ascending = true; } this.draw(title); } }, `${column.label}${this.sortKey === column.key ? (this.ascending ? ' ↑' : ' ↓') : ''}`)));
    table.append(el('thead', {}, header));
    const body = el('tbody');
    const filtered = this.filteredRows(columns);
    for (const node of filtered) {
      const row = el('tr', { tabindex: 0, 'data-feature-id': node.id, onclick: () => this.cb.onSelect(node.id), onkeydown: (event: Event) => { if ((event as KeyboardEvent).key === 'Enter') this.cb.onSelect(node.id); } });
      for (const column of columns) row.append(el('td', {}, column.value(node)));
      body.append(row);
    }
    table.append(body);
    this.container.append(el('div', { class: 'table-resizer', role: 'separator', 'aria-label': 'Resize attribute table', tabindex: 0 }), el('header', { class: 'table-toolbar' }, el('div', {}, el('strong', {}, title), el('span', {}, `${filtered.length} of ${this.rows.length} features`)), search, el('button', { type: 'button', class: 'icon-button', 'aria-label': 'Close attribute table', onclick: () => this.cb.onClose() }, '×')), el('div', { class: 'table-scroll' }, table));
    this.wireResize();
    this.drawSelection();
  }

  private columns(): Array<{ key: string; label: string; value: (node: PlacemarkNode) => string }> {
    const keys = new Set<string>();
    for (const row of this.rows) for (const key of Object.keys(row.extendedData ?? {})) keys.add(key);
    return [
      { key: 'name', label: 'Name', value: (node) => node.name ?? '' },
      { key: 'geometry', label: 'Geometry', value: (node) => node.geometry.type },
      ...[...keys].slice(0, 20).map((key) => ({ key, label: key, value: (node: PlacemarkNode) => node.extendedData?.[key] ?? '' })),
    ];
  }

  private filteredRows(columns: ReturnType<AttributeTable['columns']>): PlacemarkNode[] {
    const rows = this.query ? this.rows.filter((row) => columns.some((column) => column.value(row).toLowerCase().includes(this.query))) : [...this.rows];
    const column = columns.find((item) => item.key === this.sortKey) ?? columns[0]!;
    return rows.sort((a, b) => column.value(a).localeCompare(column.value(b), undefined, { numeric: true }) * (this.ascending ? 1 : -1));
  }

  private drawSelection(): void {
    for (const row of this.container.querySelectorAll('tr[data-feature-id]')) row.classList.toggle('selected', row.getAttribute('data-feature-id') === this.selectedId);
  }

  private wireResize(): void {
    const handle = this.container.querySelector<HTMLElement>('.table-resizer');
    handle?.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      const move = (moveEvent: PointerEvent): void => { const height = Math.max(180, Math.min(window.innerHeight * .7, window.innerHeight - moveEvent.clientY)); document.documentElement.style.setProperty('--table-height', `${height}px`); };
      const up = (): void => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    });
  }
}
