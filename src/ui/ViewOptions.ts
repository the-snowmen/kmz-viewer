import { el } from './dom.ts';

export interface ViewOptionsCallbacks {
  onLabelsToggle: (visible: boolean) => void;
  onClusterToggle: (enabled: boolean) => void;
}

/** A small row of rendering toggles (labels, clustering). */
export class ViewOptions {
  constructor(
    container: HTMLElement,
    cb: ViewOptionsCallbacks,
    initial: { labels: boolean; cluster: boolean },
  ) {
    const labels = checkbox('Labels', initial.labels, cb.onLabelsToggle);
    const cluster = checkbox('Cluster points', initial.cluster, cb.onClusterToggle);
    container.append(el('div', { class: 'view-options' }, labels, cluster));
  }
}

function checkbox(
  label: string,
  checked: boolean,
  onChange: (v: boolean) => void,
): HTMLLabelElement {
  const input = el('input', {
    type: 'checkbox',
    ...(checked ? { checked: true } : {}),
    onchange: () => onChange(input.checked),
  }) as HTMLInputElement;
  return el('label', { class: 'view-option' }, input, label);
}
