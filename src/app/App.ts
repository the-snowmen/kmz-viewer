import type { LoadResult } from '../loaders/FileLoader.ts';
import { loadBytes, loadFile, loadUrl } from '../loaders/FileLoader.ts';
import type { AssetResolver } from '../loaders/AssetResolver.ts';
import type { KmlDocument } from '../model/types.ts';
import { MapLibreAdapter } from '../render/maplibre/MapLibreAdapter.ts';
import type { BaseLayerStatus, RendererAdapter } from '../render/RendererAdapter.ts';
import { BaseLayerSwitcher } from '../ui/BaseLayerSwitcher.ts';
import { clear, el } from '../ui/dom.ts';
import { OpenDialog } from '../ui/OpenDialog.ts';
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
import { clampSidebarWidth, loadPrefs, savePrefs, type Prefs, type ThemePreference } from './prefs.ts';

export interface AppElements {
  map: HTMLElement;
  mapLegends: HTMLElement;
  viewOptions: HTMLElement;
  treeSearch: HTMLElement;
  layerTree: HTMLElement;
  warnings: HTMLElement;
  baseSwitcher: HTMLElement;
  overlay: HTMLElement;
  toasts: HTMLElement;
  openDialogRoot: HTMLElement;
  sidebar: HTMLElement;
  sidebarEmpty: HTMLElement;
  emptyError: HTMLElement;
  documentPanel: HTMLElement;
  documentTitle: HTMLElement;
  sidebarToggle: HTMLButtonElement;
  sidebarClose: HTMLButtonElement;
  sidebarResizer: HTMLElement;
  openButtons: HTMLElement[];
  demoButton: HTMLElement;
  fitAllButton: HTMLElement;
  themeSelect: HTMLSelectElement;
  basemapBanner: HTMLElement;
  basemapMessage: HTMLElement;
  basemapRetry: HTMLElement;
  basemapBlank: HTMLElement;
  loadingMessage: HTMLElement;
}

type AppState = 'empty' | 'loading' | 'loaded' | 'error';
class CancelledError extends Error {}

export class App {
  private readonly adapter: RendererAdapter = new MapLibreAdapter();
  private tree!: LayerTree;
  private legends!: Legend;
  private openDialog!: OpenDialog;
  private baseSwitcher!: BaseLayerSwitcher;
  private currentDoc: KmlDocument | null = null;
  private currentResolver: AssetResolver | null = null;
  private readonly prefs: Prefs = loadPrefs();
  private loadSequence = 0;
  private activeDownload: AbortController | null = null;

  constructor(private readonly els: AppElements) {}

  async start(): Promise<void> {
    // Build every non-map interaction first. Network map resources must never
    // prevent users from opening local data or changing settings.
    this.applyTheme(this.prefs.theme);
    this.setupShell();
    this.buildTreeSearch();
    this.tree = new LayerTree(this.els.layerTree, {
      onToggle: (nodeId, visible) => {
        this.adapter.setNodeVisible(nodeId, visible);
        this.legends.setNodeVisible(nodeId, visible);
      },
      onFlyTo: (nodeId) => this.adapter.flyToNode(nodeId),
    });
    this.legends = new Legend(this.els.mapLegends);
    this.openDialog = new OpenDialog(this.els.openDialogRoot, {
      onFile: (file) => void this.load(() => loadFile(file)),
      onUrl: (url) => void this.loadRemote(url),
      onDemo: () => void this.loadDemo(),
      nativeOpen: isTauri() ? () => void this.loadMaybe(() => openNativeFile()) : undefined,
    });
    for (const button of this.els.openButtons) button.addEventListener('click', () => this.openDialog.open());
    this.els.demoButton.addEventListener('click', () => void this.loadDemo());
    this.setState('empty');

    this.adapter.onBaseLayerStatus((status) => this.renderBaseStatus(status));
    await this.adapter.init(this.els.map, { initialBaseLayerId: this.prefs.baseLayerId });
    this.adapter.setLabelsVisible(this.prefs.labels);
    this.adapter.setClustering(this.prefs.cluster);

    this.baseSwitcher = new BaseLayerSwitcher(
      this.els.baseSwitcher,
      this.adapter.listBaseLayers(),
      this.prefs.baseLayerId,
      (id) => this.selectBaseLayer(id),
    );
    new ViewOptions(this.els.viewOptions, {
      onLabelsToggle: (value) => {
        this.adapter.setLabelsVisible(value);
        this.updatePrefs({ labels: value });
      },
      onClusterToggle: (value) => {
        this.adapter.setClustering(value);
        this.updatePrefs({ cluster: value });
      },
    }, { labels: this.prefs.labels, cluster: this.prefs.cluster });

    this.adapter.onFeatureClick((event) => {
      const node = this.currentDoc?.nodeIndex.get(event.featureId);
      if (node?.kind === 'placemark') this.adapter.showPopup(event.lngLat, buildPopupHtml(node));
    });

    const src = new URLSearchParams(location.search).get('src');
    if (src) this.openDialog.openRemoteConfirmation(src);
    if (isTauri()) void this.wireNativeFileOpen();
  }

  private setupShell(): void {
    document.documentElement.style.setProperty('--sidebar-width', `${this.prefs.sidebarWidth}px`);
    document.body.classList.toggle('sidebar-collapsed', this.prefs.sidebarCollapsed);
    this.els.sidebarToggle.setAttribute('aria-expanded', String(!this.prefs.sidebarCollapsed));
    this.els.sidebarToggle.addEventListener('click', () => this.setSidebarCollapsed(!document.body.classList.contains('sidebar-collapsed')));
    this.els.sidebarClose.addEventListener('click', () => this.setSidebarCollapsed(true));
    this.els.fitAllButton.addEventListener('click', () => {
      if (this.currentDoc?.bounds) this.adapter.fitBounds(this.currentDoc.bounds);
    });
    this.els.themeSelect.value = this.prefs.theme;
    this.els.themeSelect.addEventListener('change', () => {
      const theme = this.els.themeSelect.value as ThemePreference;
      this.applyTheme(theme);
      this.updatePrefs({ theme });
    });
    this.els.basemapRetry.addEventListener('click', () => this.adapter.retryBaseLayer());
    this.els.basemapBlank.addEventListener('click', () => this.selectBaseLayer('blank'));
    this.wireSidebarResize();
  }

  private wireSidebarResize(): void {
    const resize = (clientX: number): void => {
      const width = clampSidebarWidth(clientX);
      document.documentElement.style.setProperty('--sidebar-width', `${width}px`);
      this.updatePrefs({ sidebarWidth: width });
    };
    this.els.sidebarResizer.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      const move = (moveEvent: PointerEvent): void => resize(moveEvent.clientX);
      const up = (): void => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    });
    this.els.sidebarResizer.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const delta = event.key === 'ArrowLeft' ? -16 : 16;
      resize(this.prefs.sidebarWidth + delta);
    });
  }

  private setSidebarCollapsed(collapsed: boolean): void {
    document.body.classList.toggle('sidebar-collapsed', collapsed);
    this.els.sidebarToggle.setAttribute('aria-expanded', String(!collapsed));
    this.updatePrefs({ sidebarCollapsed: collapsed });
  }

  private applyTheme(theme: ThemePreference): void {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme === 'system' ? 'light dark' : theme;
  }

  private selectBaseLayer(id: string): void {
    this.adapter.setBaseLayer(id);
    this.baseSwitcher?.setValue(id);
    this.updatePrefs({ baseLayerId: id });
  }

  private renderBaseStatus(status: BaseLayerStatus): void {
    if (status.state === 'error') {
      this.els.basemapMessage.textContent = status.message;
      this.els.basemapBanner.hidden = false;
    } else if (status.state === 'ready') {
      this.els.basemapBanner.hidden = true;
    }
  }

  private setState(state: AppState): void {
    const hasDocument = state === 'loaded' || (state === 'loading' && this.currentDoc !== null);
    this.els.sidebarEmpty.hidden = hasDocument;
    this.els.documentPanel.hidden = !hasDocument;
    this.setOverlay(state === 'loading');
    document.body.dataset.appState = state;
    if (state !== 'error') this.els.emptyError.hidden = true;
  }

  private async loadDemo(): Promise<void> {
    const url = new URL('demo.kml', document.baseURI).href;
    await this.load(async () => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('The bundled demo could not be loaded.');
      return loadBytes(new Uint8Array(await response.arrayBuffer()), 'demo.kml');
    });
  }

  private async loadRemote(url: string): Promise<void> {
    this.activeDownload?.abort();
    const controller = new AbortController();
    this.activeDownload = controller;
    await this.load(() => loadUrl(url, {
      signal: controller.signal,
      onProgress: (loaded, total) => {
        const mb = (loaded / 1024 / 1024).toFixed(1);
        this.els.loadingMessage.textContent = total
          ? `Downloading ${mb} of ${(total / 1024 / 1024).toFixed(1)} MB…`
          : `Downloading ${mb} MB…`;
      },
    }));
    if (this.activeDownload === controller) this.activeDownload = null;
  }

  private async wireNativeFileOpen(): Promise<void> {
    await onOpenFilePath((path) => void this.load(() => loadNativePath(path)));
    const initial = await initialOpenPath();
    if (initial) void this.load(() => loadNativePath(initial));
  }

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
      placeholder: 'Search places…',
      'aria-label': 'Search places',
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
    if (!visible) this.els.loadingMessage.textContent = 'Loading map data…';
  }

  private async load(loader: () => Promise<LoadResult>): Promise<void> {
    const sequence = ++this.loadSequence;
    this.setState('loading');
    this.els.loadingMessage.textContent = 'Loading map data…';
    try {
      const result = await loader();
      if (sequence !== this.loadSequence) {
        result.resolver.dispose();
        return;
      }
      this.currentResolver?.dispose();
      this.currentResolver = result.resolver;
      this.currentDoc = result.document;
      await this.adapter.loadDocument(result.document);
      if (sequence !== this.loadSequence) return;
      this.tree.render(result.document);
      this.legends.render(result.document);
      if (result.document.bounds) this.adapter.fitBounds(result.document.bounds);
      this.els.documentTitle.textContent = result.document.roots[0]?.name || result.fileName;
      this.renderWarnings(result.document, result.fileName);
      this.setState('loaded');
      toast(this.els.toasts, `Loaded ${result.fileName}`, 'success');
    } catch (error) {
      if (error instanceof CancelledError || (error as Error).name === 'AbortError') return;
      const message = (error as Error).message;
      this.setState(this.currentDoc ? 'loaded' : 'error');
      if (!this.currentDoc) {
        this.els.emptyError.textContent = message;
        this.els.emptyError.hidden = false;
      }
      this.setStatus(`Could not load file: ${message}`, true);
      toast(this.els.toasts, message, 'error');
    } finally {
      if (sequence === this.loadSequence) this.setOverlay(false);
    }
  }

  private setStatus(message: string, isError = false): void {
    clear(this.els.warnings);
    this.els.warnings.append(el('div', { class: isError ? 'status status-error' : 'status' }, message));
  }

  private renderWarnings(doc: KmlDocument, fileName: string): void {
    clear(this.els.warnings);
    let features = 0;
    for (const node of doc.nodeIndex.values()) {
      if (node.kind === 'placemark' || node.kind === 'groundOverlay') features += 1;
    }
    this.els.warnings.append(el('div', { class: 'status' }, `${features} feature${features === 1 ? '' : 's'} · ${fileName}`));
    if (doc.warnings.length === 0) return;
    const total = doc.warnings.reduce((sum, warning) => sum + warning.count, 0);
    const details = el('details', { class: 'warnings' });
    details.append(el('summary', {}, `Compatibility report · ${total}`));
    const list = el('ul');
    for (const warning of doc.warnings) list.append(el('li', {}, `${warning.disposition} · ${warning.kind} ×${warning.count}: ${warning.message}`));
    const report = doc.warnings.map((warning) => `${warning.disposition}: ${warning.kind} ×${warning.count} — ${warning.message}`).join('\n');
    details.append(list, el('button', { class: 'button button-ghost button-compact', type: 'button', onclick: () => void this.copyReport(report) }, 'Copy report'));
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
