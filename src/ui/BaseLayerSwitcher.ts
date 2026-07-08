import type { BaseLayerDef } from '../render/RendererAdapter.ts';
import { el } from './dom.ts';

/** A small dropdown to switch the base map. */
export class BaseLayerSwitcher {
  constructor(
    container: HTMLElement,
    layers: BaseLayerDef[],
    initialId: string,
    onChange: (id: string) => void,
  ) {
    const select = el(
      'select',
      { class: 'baselayer-select', 'aria-label': 'Base map', onchange: () => onChange(select.value) },
      ...layers.map((l) =>
        el('option', { value: l.id, ...(l.id === initialId ? { selected: true } : {}) }, l.label),
      ),
    ) as HTMLSelectElement;
    select.value = initialId;
    container.append(select);
  }
}
