import { rgbaToCss } from '../parser/kmlColor.ts';
import { renderableIds, visitAll } from '../model/traverse.ts';
import type { KmlDocument, PlacemarkNode, ScreenOverlayNode } from '../model/types.ts';
import { clear, el } from './dom.ts';

/** Renders authored KML screen legends and a compact generated style fallback. */
export class Legend {
  private doc: KmlDocument | null = null;
  private readonly authored = new Map<string, HTMLElement>();

  constructor(private readonly container: HTMLElement) {}

  render(doc: KmlDocument): void {
    this.doc = doc;
    this.authored.clear();
    clear(this.container);

    const screenOverlays: ScreenOverlayNode[] = [];
    const placemarks: PlacemarkNode[] = [];
    visitAll(doc, (node) => {
      if (node.kind === 'screenOverlay') screenOverlays.push(node);
      if (node.kind === 'placemark') placemarks.push(node);
    });

    for (const node of screenOverlays.sort((a, b) => (a.drawOrder ?? 0) - (b.drawOrder ?? 0))) {
      const image = el('img', {
        class: 'kml-screen-overlay',
        src: node.iconHref,
        alt: node.name ?? 'KML legend',
      });
      positionOverlay(image, node);
      image.hidden = !node.visibility;
      this.authored.set(node.id, image);
      this.container.append(image);
    }

    // A generated legend makes ordinary styled KML self-explanatory even when
    // an author did not include a ScreenOverlay image.
    if (placemarks.length > 0) this.container.append(generatedLegend(placemarks));
  }

  clear(): void {
    this.doc = null;
    this.authored.clear();
    clear(this.container);
  }

  setNodeVisible(nodeId: string, visible: boolean): void {
    const node = this.doc?.nodeIndex.get(nodeId);
    if (!node) return;
    for (const id of renderableIds(node)) {
      const image = this.authored.get(id);
      if (image) image.hidden = !visible;
    }
  }
}

function positionOverlay(image: HTMLElement, node: ScreenOverlayNode): void {
  const { screenXY, overlayXY } = node;
  const style = image.style;
  if (screenXY.xUnits === 'insetPixels') style.right = `${screenXY.x}px`;
  else style.left = screenXY.xUnits === 'fraction' ? `${screenXY.x * 100}%` : `${screenXY.x}px`;
  if (screenXY.yUnits === 'insetPixels') style.top = `${screenXY.y}px`;
  else style.bottom = screenXY.yUnits === 'fraction' ? `${screenXY.y * 100}%` : `${screenXY.y}px`;

  // KML measures y from the image bottom. CSS translate gives the same anchor
  // behavior for the common fractional/pixel legend positions.
  const x = overlayXY.xUnits === 'fraction' ? -overlayXY.x * 100 : -overlayXY.x;
  const y = overlayXY.yUnits === 'fraction' ? overlayXY.y * 100 - 100 : overlayXY.y;
  style.transform = `translate(${x}${overlayXY.xUnits === 'fraction' ? '%' : 'px'}, ${y}${overlayXY.yUnits === 'fraction' ? '%' : 'px'})`;
}

function generatedLegend(nodes: PlacemarkNode[]): HTMLElement {
  const unique = new Map<string, PlacemarkNode>();
  for (const node of nodes) {
    const color = node.style.poly?.color ?? node.style.line?.color ?? node.style.icon?.color;
    if (!color) continue;
    const key = `${node.name ?? ''}|${rgbaToCss(color)}`;
    if (!unique.has(key)) unique.set(key, node);
  }
  const values = [...unique.values()];
  const box = el('section', { class: 'generated-legend', 'aria-label': 'Map legend' });
  box.append(el('strong', {}, 'Legend'));
  for (const node of values.slice(0, 12)) {
    const color = node.style.poly?.color ?? node.style.line?.color ?? node.style.icon?.color;
    const swatch = el('span', { class: 'legend-swatch', 'aria-hidden': 'true' });
    swatch.style.background = color ? rgbaToCss(color) : '#777';
    box.append(el('div', { class: 'legend-row' }, swatch, el('span', {}, node.name ?? 'Untitled feature')));
  }
  if (values.length > 12) box.append(el('small', {}, `+ ${values.length - 12} more styles`));
  return box;
}
