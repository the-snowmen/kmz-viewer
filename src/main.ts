import 'maplibre-gl/dist/maplibre-gl.css';
import './styles/app.css';
import { App } from './app/App.ts';

function required(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id} element`);
  return el;
}

function button(id: string): HTMLButtonElement {
  return required(id) as HTMLButtonElement;
}

const app = new App({
  map: required('map'),
  mapLegends: required('map-legends'),
  viewOptions: required('view-options'),
  featureInspector: required('feature-inspector'),
  treeSearch: required('tree-search'),
  layerTree: required('layer-tree'),
  warnings: required('warnings'),
  baseSwitcher: required('baselayer-switcher'),
  overlay: required('map-overlay'),
  toasts: required('toasts'),
  openDialogRoot: required('open-dialog-root'),
  sidebar: required('sidebar'),
  sidebarEmpty: required('sidebar-empty'),
  emptyError: required('empty-error'),
  documentPanel: required('document-panel'),
  documentsPanel: required('documents-panel'),
  sidebarToggle: button('sidebar-toggle'),
  sidebarClose: button('sidebar-close'),
  sidebarResizer: required('sidebar-resizer'),
  openButtons: [required('empty-open'), required('toolbar-open')],
  demoButton: required('empty-demo'),
  fitAllButton: required('fit-all'),
  openTableButton: required('open-table'),
  issuesButton: button('issues-button'),
  issuesCount: required('issues-count'),
  attributeTable: required('attribute-table'),
  themeSelect: required('theme-select') as HTMLSelectElement,
  basemapBanner: required('basemap-banner'),
  basemapMessage: required('basemap-message'),
  basemapRetry: required('basemap-retry'),
  basemapBlank: required('basemap-blank'),
  loadingMessage: required('loading-message'),
  compatibilityRoot: required('compatibility-root'),
  aboutButton: button('about-button'),
  aboutRoot: required('about-root'),
});

void app.start();
