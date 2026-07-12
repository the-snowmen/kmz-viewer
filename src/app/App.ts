import type { LoadResult } from '../loaders/FileLoader.ts';
import { loadFile, loadUrl } from '../loaders/FileLoader.ts';
import type { AssetResolver } from '../loaders/AssetResolver.ts';
import type { KmlDocument } from '../model/types.ts';
import { MapLibreAdapter } from '../render/maplibre/MapLibreAdapter.ts';
import type { RendererAdapter } from '../render/RendererAdapter.ts';
import { BaseLayerSwitcher } from '../ui/BaseLayerSwitcher.ts';
import { clear, el } from '../ui/dom.ts';
import { DropZone } from '../ui/DropZone.ts';
import { LayerTree } from '../ui/LayerTree.ts';
import { Legend } from '../ui/Legend.ts';
import { buildPopupHtml } from '../ui/Popup.ts';
import { toast } from '../ui/Toast.ts';
import { ViewOptions } from '../ui/ViewOptions.ts';
import {
  initialOpenPath,
  isTauri,
  loadNativePath,
  onOpenFilePath,
  openNativeFile,
} from '../platform/index.ts';
import { loadPrefs, savePrefs, type Prefs } from './prefs.ts';

export interface AppElements {
  map: HTMLElement;
  mapLegends: HTMLElement;
  dropzone: HTMLElement;
  viewOptions: HTMLElement;
  treeSearch: HTMLElement;
  layerTree: HTMLElement;
  warnings: HTMLElement;
  baseSwitcher: HTMLElement;
  overlay: HTMLElement;
  toasts: HTMLElement;
}

/** Thrown when the user cancels a native file dialog — handled silently. */
class CancelledError extends Error {}

/** Top-level controller: wires loaders → parser → renderer → UI. */
export class App {
  private readonly adapter: RendererAdapter = new MapLibreAdapter();
  private tree!: LayerTree;
  private legends!: Legend;
  private currentDoc: KmlDocument | null = null;
  private currentResolver: AssetResolver | null = null;
  private readonly prefs: Prefs = loadPrefs();
  /** Monotonic token: only the newest requested load may update the UI. */
  private loadSequence = 0;

  constructor(private readonly els: AppElements) {}

  async start(): Promise<void> {
    await this.adapter.init(this.els.map, { initialBaseLayerId: this.prefs.baseLayerId });
    // Apply persisted rendering prefs to the freshly-initialised adapter.
    this.adapter.setLabelsVisible(this.prefs.labels);
    this.adapter.setClustering(this.prefs.cluster);

    new BaseLayerSwitcher(
      this.els.baseSwitcher,
      this.adapter.listBaseLayers(),
      this.prefs.baseLayerId,
      (id) => {
        this.adapter.setBaseLayer(id);
        this.updatePrefs({ baseLayerId: id });
      },
    );

    new DropZone(this.els.dropzone, {
      onFile: (file) => this.load(() => loadFile(file)),
      onUrl: (url) => this.load(() => loadUrl(url)),
      // In the desktop app, the Open button uses the native OS file dialog.
      nativeOpen: isTauri() ? () => this.loadMaybe(() => openNativeFile()) : undefined,
    });

    new ViewOptions(
      this.els.viewOptions,
      {
        onLabelsToggle: (v) => {
          this.adapter.setLabelsVisible(v);
          this.updatePrefs({ labels: v });
        },
        onClusterToggle: (v) => {
          this.adapter.setClustering(v);
          this.updatePrefs({ cluster: v });
        },
      },
      { labels: this.prefs.labels, cluster: this.prefs.cluster },
    );

    this.buildTreeSearch();

    this.tree = new LayerTree(this.els.layerTree, {
      onToggle: (nodeId, visible) => {
        this.adapter.setNodeVisible(nodeId, visible);
        this.legends.setNodeVisible(nodeId, visible);
      },
      onFlyTo: (nodeId) => this.adapter.flyToNode(nodeId),
    });
    this.legends = new Legend(this.els.mapLegends);

    this.adapter.onFeatureClick((e) => {
      const node = this.currentDoc?.nodeIndex.get(e.featureId);
      if (node?.kind === 'placemark') {
        this.adapter.showPopup(e.lngLat, buildPopupHtml(node));
      }
    });

    // Auto-load from a ?src= query parameter (handy for sharing on Pages).
    const src = new URLSearchParams(location.search).get('src');
    if (src) void this.load(() => loadUrl(src));

    // Desktop: open the file the app was launched with, and any opened later
    // via the OS file association ("Open with", double-click).
    if (isTauri()) void this.wireNativeFileOpen();
  }

  private async wireNativeFileOpen(): Promise<void> {
    await onOpenFilePath((path) => void this.load(() => loadNativePath(path)));
    const initial = await initialOpenPath();
    if (initial) void this.load(() => loadNativePath(initial));
  }

  /** Like `load`, but the loader may resolve to null (user cancelled a dialog). */
  private async loadMaybe(loader: () => Promise<LoadResult | null>): Promise<void> {
    await this.load(async () => {
      const result = await loader();
      if (!result) throw new CancelledError();
      return result;
    });
  }

  private buildTreeSearch(): void {
    const input = el('input', {
      type: 'search',
      class: 'tree-search-input',
      placeholder: 'Filter places…',
      'aria-label': 'Filter places',
      oninput: () => this.tree?.filter(input.value),
    }) as HTMLInputElement;
    this.els.treeSearch.append(input);
  }

  private updatePrefs(patch: Partial<Prefs>): void {
    Object.assign(this.prefs, patch);
    savePrefs(this.prefs);
  }

  private setOverlay(visible: boolean): void {
    this.els.overlay.toggleAttribute('hidden', !visible);
  }

  private async load(loader: () => Promise<LoadResult>): Promise<void> {
    const sequence = ++this.loadSequence;
    this.setStatus('Loading…');
    this.setOverlay(true);
    try {
      const result = await loader();
      // Drag/drop and URL loads can overlap. Never let an older, slower load
      // replace a document the user opened more recently.
      if (sequence !== this.loadSequence) {
        result.resolver.dispose();
        return;
      }
      // Free the previous document's assets before swapping in the new one.
      this.currentResolver?.dispose();
      this.currentResolver = result.resolver;
      this.currentDoc = result.document;

      await this.adapter.loadDocument(result.document);
      if (sequence !== this.loadSequence) return;
      this.tree.render(result.document);
      this.legends.render(result.document);
      if (result.document.bounds) this.adapter.fitBounds(result.document.bounds);
      this.renderWarnings(result.document, result.fileName);
      toast(this.els.toasts, `Loaded ${result.fileName}`, 'success');
    } catch (err) {
      if (err instanceof CancelledError) {
        clear(this.els.warnings); // user cancelled — no error to show
        return;
      }
      const message = (err as Error).message;
      this.setStatus(`Failed to load: ${message}`, true);
      toast(this.els.toasts, `Could not load file: ${message}`, 'error');
    } finally {
      if (sequence === this.loadSequence) this.setOverlay(false);
    }
  }

  private setStatus(message: string, isError = false): void {
    clear(this.els.warnings);
    this.els.warnings.append(
      el('div', { class: isError ? 'status status-error' : 'status' }, message),
    );
  }

  private renderWarnings(doc: KmlDocument, fileName: string): void {
    clear(this.els.warnings);
    let features = 0;
    for (const node of doc.nodeIndex.values()) {
      if (node.kind === 'placemark' || node.kind === 'groundOverlay') features += 1;
    }
    const summary = el('div', { class: 'status' }, `Loaded ${fileName} — ${features} feature${features === 1 ? '' : 's'}`);
    this.els.warnings.append(summary);

    const warnings = doc.warnings;
    if (warnings.length === 0) return;

    const total = warnings.reduce((n, w) => n + w.count, 0);
    const details = el('details', { class: 'warnings' });
    details.append(el('summary', {}, `Compatibility report — ${total} item${total === 1 ? '' : 's'}`));
    const list = el('ul', {});
    for (const w of warnings) {
      list.append(el('li', {}, `${w.disposition} · ${w.kind} ×${w.count}: ${w.message}`));
    }
    const report = warnings.map((w) => `${w.disposition}: ${w.kind} ×${w.count} — ${w.message}`).join('\n');
    const copy = el('button', {
      class: 'compatibility-copy',
      type: 'button',
      onclick: () => void this.copyReport(report),
    }, 'Copy report');
    details.append(list, copy);
    this.els.warnings.append(details);
  }

  private async copyReport(report: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(report);
      toast(this.els.toasts, 'Compatibility report copied', 'success');
    } catch {
      toast(this.els.toasts, 'Could not copy report', 'error');
    }
  }
}
