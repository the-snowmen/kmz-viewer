import { isContainer, type KmlDocument, type KmlNode } from '../model/types.ts';
import { renderableIds } from '../model/traverse.ts';
import { clear, el } from './dom.ts';

export interface LayerTreeCallbacks {
  /** A node's visibility changed (subtree-aware). */
  onToggle: (nodeId: string, visible: boolean) => void;
  /** The user clicked a node label — fly to it. */
  onFlyTo: (nodeId: string) => void;
}

const ICONS: Record<KmlNode['kind'], string> = {
  document: '📁',
  folder: '📂',
  placemark: '📍',
  groundOverlay: '🖼️',
};

/**
 * The Places tree — mirrors the KML Document/Folder/Placemark hierarchy with
 * tri-state visibility checkboxes and click-to-fly-to, à la Google Earth.
 */
export class LayerTree {
  private doc: KmlDocument | null = null;
  /** Visibility of renderable (leaf) nodes; containers derive from these. */
  private readonly leafVisible = new Map<string, boolean>();
  private readonly checkboxes = new Map<string, HTMLInputElement>();

  constructor(
    private readonly container: HTMLElement,
    private readonly cb: LayerTreeCallbacks,
  ) {}

  render(doc: KmlDocument): void {
    this.doc = doc;
    this.leafVisible.clear();
    this.checkboxes.clear();
    clear(this.container);

    for (const id of doc.nodeIndex.keys()) {
      const node = doc.nodeIndex.get(id)!;
      if (node.kind === 'placemark' || node.kind === 'groundOverlay') {
        this.leafVisible.set(id, node.visibility);
      }
    }

    const list = el('ul', { class: 'tree-root' });
    for (const root of doc.roots) list.append(this.renderNode(root));
    this.container.append(list);
    this.refreshAll();
  }

  clear(): void {
    this.doc = null;
    this.leafVisible.clear();
    this.checkboxes.clear();
    clear(this.container);
  }

  private renderNode(node: KmlNode): HTMLLIElement {
    const checkbox = el('input', {
      type: 'checkbox',
      class: 'tree-check',
      onchange: () => this.toggle(node, checkbox.checked),
    }) as HTMLInputElement;
    this.checkboxes.set(node.id, checkbox);

    const label = el(
      'span',
      { class: 'tree-label', title: node.name ?? node.kind, onclick: () => this.cb.onFlyTo(node.id) },
      `${ICONS[node.kind]} ${node.name ?? '(unnamed)'}`,
    );

    const row = el('div', { class: 'tree-row' }, checkbox, label);
    const li = el('li', { class: 'tree-item' });

    if (isContainer(node) && node.children.length > 0) {
      const childList = el('ul', { class: 'tree-children' });
      for (const child of node.children) childList.append(this.renderNode(child));
      const expanded = node.open ?? true;
      if (!expanded) childList.classList.add('collapsed');

      const toggle = el(
        'button',
        {
          class: expanded ? 'tree-expander' : 'tree-expander collapsed',
          type: 'button',
          'aria-label': 'Toggle folder',
          onclick: () => {
            childList.classList.toggle('collapsed');
            toggle.classList.toggle('collapsed');
          },
        },
        '▾',
      );
      row.prepend(toggle);
      li.append(row, childList);
    } else {
      row.prepend(el('span', { class: 'tree-spacer' }));
      li.append(row);
    }
    return li;
  }

  private toggle(node: KmlNode, checked: boolean): void {
    for (const id of renderableIds(node)) this.leafVisible.set(id, checked);
    this.cb.onToggle(node.id, checked);
    this.refreshAll();
  }

  private refreshAll(): void {
    if (!this.doc) return;
    for (const [id, checkbox] of this.checkboxes) {
      const node = this.doc.nodeIndex.get(id);
      if (!node) continue;
      const leaves = renderableIds(node);
      const visibleCount = leaves.filter((l) => this.leafVisible.get(l)).length;
      checkbox.checked = visibleCount > 0;
      checkbox.indeterminate = visibleCount > 0 && visibleCount < leaves.length;
    }
  }
}
