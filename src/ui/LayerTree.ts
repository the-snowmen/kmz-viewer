import { isContainer, type KmlDocument, type KmlNode } from '../model/types.ts';
import { renderableIds } from '../model/traverse.ts';
import { clear, el } from './dom.ts';

export interface LayerTreeCallbacks {
  /** A node's visibility changed (subtree-aware). */
  onToggle: (nodeId: string, visible: boolean) => void;
  /** The user clicked/activated a node — fly to it. */
  onFlyTo: (nodeId: string) => void;
}

const ICONS: Record<KmlNode['kind'], string> = {
  document: '📁',
  folder: '📂',
  placemark: '📍',
  groundOverlay: '🖼️',
  screenOverlay: '🏷️',
};

interface RowRef {
  node: KmlNode;
  li: HTMLLIElement;
  row: HTMLElement;
  checkbox: HTMLInputElement;
  childList?: HTMLUListElement;
  expander?: HTMLButtonElement;
}

/**
 * The Places tree — mirrors the KML Document/Folder/Placemark hierarchy with
 * tri-state visibility checkboxes, click-to-fly-to, text filtering, and
 * keyboard navigation (roving tabindex), à la Google Earth.
 */
export class LayerTree {
  private doc: KmlDocument | null = null;
  /** Visibility of renderable (leaf) nodes; containers derive from these. */
  private readonly leafVisible = new Map<string, boolean>();
  private readonly rows = new Map<string, RowRef>();
  private readonly parentOf = new Map<string, string>();
  /** Node ids in DOM pre-order (for keyboard navigation). */
  private order: string[] = [];
  private focusedId: string | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly cb: LayerTreeCallbacks,
  ) {
    this.container.addEventListener('keydown', (e) => this.onKeyDown(e));
  }

  render(doc: KmlDocument): void {
    this.doc = doc;
    this.leafVisible.clear();
    this.rows.clear();
    this.parentOf.clear();
    this.order = [];
    this.focusedId = null;
    clear(this.container);

    for (const node of doc.nodeIndex.values()) {
      if (node.kind === 'placemark' || node.kind === 'groundOverlay' || node.kind === 'screenOverlay') {
        this.leafVisible.set(node.id, node.visibility);
      }
    }

    const list = el('ul', { class: 'tree-root' });
    for (const root of doc.roots) list.append(this.renderNode(root, null));
    this.container.append(list);
    this.refreshAll();

    // Make the first row the initial keyboard tab stop.
    const first = this.order[0];
    if (first) this.rows.get(first)!.row.tabIndex = 0;
  }

  clear(): void {
    this.doc = null;
    this.leafVisible.clear();
    this.rows.clear();
    this.parentOf.clear();
    this.order = [];
    this.focusedId = null;
    clear(this.container);
  }

  select(nodeId: string): void {
    const ref = this.rows.get(nodeId);
    if (!ref) return;
    for (const row of this.rows.values()) row.row.classList.remove('selected');
    ref.row.classList.add('selected');
    this.setFocused(nodeId, false);
    ref.row.scrollIntoView({ block: 'nearest' });
  }

  /** Filter rows by a case-insensitive name query; '' clears the filter. */
  filter(query: string): void {
    const q = query.trim().toLowerCase();
    if (!q) {
      for (const { li } of this.rows.values()) li.classList.remove('filtered-hidden');
      return;
    }

    const matched = new Set<string>();
    for (const [id, ref] of this.rows) {
      if ((ref.node.name ?? '').toLowerCase().includes(q)) matched.add(id);
    }

    // Visible = matches + their ancestors (path) + their descendants (contents).
    const visible = new Set<string>();
    for (const id of matched) {
      visible.add(id);
      for (let p = this.parentOf.get(id); p; p = this.parentOf.get(p)) visible.add(p);
      for (const d of this.descendantIds(id)) visible.add(d);
    }

    for (const [id, ref] of this.rows) {
      ref.li.classList.toggle('filtered-hidden', !visible.has(id));
      // Expand visible containers so matches are revealed.
      if (visible.has(id) && ref.childList) this.setExpanded(ref, true);
    }
  }

  private renderNode(node: KmlNode, parentId: string | null): HTMLLIElement {
    if (parentId) this.parentOf.set(node.id, parentId);
    this.order.push(node.id);

    const checkbox = el('input', {
      type: 'checkbox',
      class: 'tree-check',
      tabindex: -1,
      onchange: () => this.toggle(node, checkbox.checked),
    }) as HTMLInputElement;

    const label = el(
      'span',
      { class: 'tree-label', title: node.name ?? node.kind },
      `${ICONS[node.kind]} ${node.name ?? '(unnamed)'}`,
    );

    const row = el('div', { class: 'tree-row', tabindex: -1, role: 'treeitem' }, checkbox, label);
    row.addEventListener('focus', () => this.setFocused(node.id, false));
    label.addEventListener('click', () => {
      this.setFocused(node.id, true);
      this.cb.onFlyTo(node.id);
    });

    const li = el('li', { class: 'tree-item' });
    const ref: RowRef = { node, li, row, checkbox };

    if (isContainer(node) && node.children.length > 0) {
      const childList = el('ul', { class: 'tree-children' }) as HTMLUListElement;
      for (const child of node.children) childList.append(this.renderNode(child, node.id));
      const expander = el(
        'button',
        { class: 'tree-expander', type: 'button', tabindex: -1, 'aria-label': 'Toggle folder' },
        '▾',
      ) as HTMLButtonElement;
      ref.childList = childList;
      ref.expander = expander;
      expander.addEventListener('click', () => this.setExpanded(ref, childList.classList.contains('collapsed')));
      row.prepend(expander);
      li.append(row, childList);
      this.setExpanded(ref, node.open ?? true);
    } else {
      row.prepend(el('span', { class: 'tree-spacer' }));
      li.append(row);
    }

    this.rows.set(node.id, ref);
    return li;
  }

  private setExpanded(ref: RowRef, expanded: boolean): void {
    if (!ref.childList || !ref.expander) return;
    ref.childList.classList.toggle('collapsed', !expanded);
    ref.expander.classList.toggle('collapsed', !expanded);
    ref.row.setAttribute('aria-expanded', String(expanded));
  }

  private toggle(node: KmlNode, checked: boolean): void {
    for (const id of renderableIds(node)) this.leafVisible.set(id, checked);
    this.cb.onToggle(node.id, checked);
    this.refreshAll();
  }

  private refreshAll(): void {
    if (!this.doc) return;
    for (const [id, ref] of this.rows) {
      const leaves = renderableIds(ref.node);
      const visibleCount = leaves.filter((l) => this.leafVisible.get(l)).length;
      ref.checkbox.checked = visibleCount > 0;
      ref.checkbox.indeterminate = visibleCount > 0 && visibleCount < leaves.length;
      void id;
    }
  }

  // --- keyboard navigation --------------------------------------------------

  private setFocused(id: string, moveDom: boolean): void {
    if (this.focusedId && this.rows.has(this.focusedId)) {
      this.rows.get(this.focusedId)!.row.tabIndex = -1;
    }
    this.focusedId = id;
    const ref = this.rows.get(id);
    if (ref) {
      ref.row.tabIndex = 0;
      if (moveDom) ref.row.focus();
    }
  }

  /** Rows currently visible (not inside a collapsed or filtered-out ancestor). */
  private visibleOrder(): string[] {
    return this.order.filter((id) => {
      const ref = this.rows.get(id);
      return ref ? ref.row.offsetParent !== null : false;
    });
  }

  private onKeyDown(e: KeyboardEvent): void {
    const current = this.focusedId ?? this.order[0];
    if (!current) return;
    const ref = this.rows.get(current);
    if (!ref) return;

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        this.moveFocus(current, 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        this.moveFocus(current, -1);
        break;
      case 'ArrowRight':
        e.preventDefault();
        if (ref.childList && ref.childList.classList.contains('collapsed')) {
          this.setExpanded(ref, true);
        } else if (ref.childList) {
          this.moveFocus(current, 1);
        }
        break;
      case 'ArrowLeft':
        e.preventDefault();
        if (ref.childList && !ref.childList.classList.contains('collapsed')) {
          this.setExpanded(ref, false);
        } else {
          const parent = this.parentOf.get(current);
          if (parent) this.setFocused(parent, true);
        }
        break;
      case ' ':
      case 'Spacebar':
        e.preventDefault();
        ref.checkbox.checked = !ref.checkbox.checked;
        this.toggle(ref.node, ref.checkbox.checked);
        break;
      case 'Enter':
        e.preventDefault();
        this.cb.onFlyTo(current);
        break;
      case 'Home':
        e.preventDefault();
        this.focusEnd(0);
        break;
      case 'End':
        e.preventDefault();
        this.focusEnd(-1);
        break;
    }
  }

  private moveFocus(fromId: string, delta: number): void {
    const vis = this.visibleOrder();
    const idx = vis.indexOf(fromId);
    if (idx === -1) return;
    const next = vis[idx + delta];
    if (next) this.setFocused(next, true);
  }

  private focusEnd(which: 0 | -1): void {
    const vis = this.visibleOrder();
    const id = which === 0 ? vis[0] : vis[vis.length - 1];
    if (id) this.setFocused(id, true);
  }

  private descendantIds(id: string): string[] {
    const ref = this.rows.get(id);
    if (!ref || !isContainer(ref.node)) return [];
    const out: string[] = [];
    const walk = (node: KmlNode): void => {
      if (isContainer(node)) {
        for (const child of node.children) {
          out.push(child.id);
          walk(child);
        }
      }
    };
    walk(ref.node);
    return out;
  }
}
