import type { LoadResult } from '../loaders/FileLoader.ts';
import { loadFile, loadUrl } from '../loaders/FileLoader.ts';
import type { AssetResolver } from '../loaders/AssetResolver.ts';
import type { KmlDocument, Warning } from '../model/types.ts';
import { MapLibreAdapter } from '../render/maplibre/MapLibreAdapter.ts';
import type { RendererAdapter } from '../render/RendererAdapter.ts';
import { BaseLayerSwitcher } from '../ui/BaseLayerSwitcher.ts';
import { clear, el } from '../ui/dom.ts';
import { DropZone } from '../ui/DropZone.ts';
import { LayerTree } from '../ui/LayerTree.ts';
import { buildPopupHtml } from '../ui/Popup.ts';
import { DEFAULT_BASE_LAYER_ID } from './config.ts';

export interface AppElements {
  map: HTMLElement;
  dropzone: HTMLElement;
  layerTree: HTMLElement;
  warnings: HTMLElement;
  baseSwitcher: HTMLElement;
}

/** Top-level controller: wires loaders → parser → renderer → UI. */
export class App {
  private readonly adapter: RendererAdapter = new MapLibreAdapter();
  private tree!: LayerTree;
  private currentDoc: KmlDocument | null = null;
  private currentResolver: AssetResolver | null = null;

  constructor(private readonly els: AppElements) {}

  async start(): Promise<void> {
    await this.adapter.init(this.els.map, { initialBaseLayerId: DEFAULT_BASE_LAYER_ID });

    new BaseLayerSwitcher(
      this.els.baseSwitcher,
      this.adapter.listBaseLayers(),
      DEFAULT_BASE_LAYER_ID,
      (id) => this.adapter.setBaseLayer(id),
    );

    new DropZone(this.els.dropzone, {
      onFile: (file) => this.load(() => loadFile(file)),
      onUrl: (url) => this.load(() => loadUrl(url)),
    });

    this.tree = new LayerTree(this.els.layerTree, {
      onToggle: (nodeId, visible) => this.adapter.setNodeVisible(nodeId, visible),
      onFlyTo: (nodeId) => this.adapter.flyToNode(nodeId),
    });

    this.adapter.onFeatureClick((e) => {
      const node = this.currentDoc?.nodeIndex.get(e.featureId);
      if (node?.kind === 'placemark') {
        this.adapter.showPopup(e.lngLat, buildPopupHtml(node));
      }
    });

    // Auto-load from a ?src= query parameter (handy for sharing on Pages).
    const src = new URLSearchParams(location.search).get('src');
    if (src) void this.load(() => loadUrl(src));
  }

  private async load(loader: () => Promise<LoadResult>): Promise<void> {
    this.setStatus('Loading…');
    try {
      const result = await loader();
      // Free the previous document's assets before swapping in the new one.
      this.currentResolver?.dispose();
      this.currentResolver = result.resolver;
      this.currentDoc = result.document;

      await this.adapter.loadDocument(result.document);
      this.tree.render(result.document);
      if (result.document.bounds) this.adapter.fitBounds(result.document.bounds);
      this.renderWarnings(result.document.warnings, result.fileName);
    } catch (err) {
      this.setStatus(`Failed to load: ${(err as Error).message}`, true);
    }
  }

  private setStatus(message: string, isError = false): void {
    clear(this.els.warnings);
    this.els.warnings.append(
      el('div', { class: isError ? 'status status-error' : 'status' }, message),
    );
  }

  private renderWarnings(warnings: Warning[], fileName: string): void {
    clear(this.els.warnings);
    const summary = el('div', { class: 'status' }, `Loaded ${fileName}`);
    this.els.warnings.append(summary);
    if (warnings.length === 0) return;

    const total = warnings.reduce((n, w) => n + w.count, 0);
    const details = el('details', { class: 'warnings' });
    details.append(el('summary', {}, `${total} unsupported feature(s) skipped`));
    const list = el('ul', {});
    for (const w of warnings) {
      list.append(el('li', {}, `${w.kind} ×${w.count}: ${w.message}`));
    }
    details.append(list);
    this.els.warnings.append(details);
  }
}
