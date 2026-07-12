import 'maplibre-gl/dist/maplibre-gl.css';
import './styles/app.css';
import { App } from './app/App.ts';

function required(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id} element`);
  return el;
}

const app = new App({
  map: required('map'),
  mapLegends: required('map-legends'),
  dropzone: required('dropzone'),
  viewOptions: required('view-options'),
  treeSearch: required('tree-search'),
  layerTree: required('layer-tree'),
  warnings: required('warnings'),
  baseSwitcher: required('baselayer-switcher'),
  overlay: required('map-overlay'),
  toasts: required('toasts'),
});

void app.start();
