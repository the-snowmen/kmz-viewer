import maplibregl, {
  AttributionControl,
  Map as MlMap,
  NavigationControl,
  Popup as MlPopup,
  type ExpressionSpecification,
  type LngLatBoundsLike,
} from 'maplibre-gl';
import type { BBox, KmlDocument, KmlNode, Position } from '../../model/types.ts';
import { isContainer } from '../../model/types.ts';
import { renderableIds } from '../../model/traverse.ts';
import type {
  BaseLayerDef,
  FeatureClickEvent,
  RendererAdapter,
} from '../RendererAdapter.ts';
import { baseLayerDefs, baseStyle, DEFAULT_BASE_LAYER_ID } from './baseLayers.ts';
import { documentToGeoJSON, type DocumentGeoJSON } from './toGeoJSON.ts';
import { overlayCorners } from './groundOverlay.ts';

const SRC = { points: 'kv-points', lines: 'kv-lines', polygons: 'kv-polygons' } as const;
const INTERACTIVE_LAYERS = ['kv-points', 'kv-lines', 'kv-polygons-fill'];

export class MapLibreAdapter implements RendererAdapter {
  private map!: MlMap;
  private currentBaseId = DEFAULT_BASE_LAYER_ID;

  private doc: KmlDocument | null = null;
  private geojson: DocumentGeoJSON | null = null;
  private overlayLayerIds: string[] = [];

  // Visibility state: featureIds currently hidden.
  private readonly hidden = new Set<string>();
  private filterTimer: ReturnType<typeof setTimeout> | null = null;

  // Precomputed lookups for the loaded document.
  private nodeBounds = new Map<string, BBox>();
  private nodeFeatureIds = new Map<string, string[]>();

  private clickCb: ((e: FeatureClickEvent) => void) | null = null;
  private popup: MlPopup | null = null;

  async init(container: HTMLElement, opts: { initialBaseLayerId: string }): Promise<void> {
    this.currentBaseId = opts.initialBaseLayerId;
    this.map = new MlMap({
      container,
      style: baseStyle(this.currentBaseId),
      center: [0, 20],
      zoom: 1.5,
      attributionControl: false,
    });
    this.map.addControl(new NavigationControl({ visualizePitch: false }), 'top-right');
    this.map.addControl(new AttributionControl({ compact: false }), 'bottom-right');

    this.map.on('click', (e) => this.handleClick(e));
    for (const layer of INTERACTIVE_LAYERS) {
      this.map.on('mouseenter', layer, () => (this.map.getCanvas().style.cursor = 'pointer'));
      this.map.on('mouseleave', layer, () => (this.map.getCanvas().style.cursor = ''));
    }

    await this.ready();
  }

  /**
   * Resolve once the style is parsed and ready to accept sources/layers. We
   * deliberately do NOT wait for the `load` event: `load` only fires after the
   * first complete render, which never happens if base-map tiles fail to load
   * (offline, blocked provider). Style readiness is all `addSource` needs.
   */
  private ready(): Promise<void> {
    return new Promise((resolve) => {
      if (this.map.isStyleLoaded()) {
        resolve();
        return;
      }
      // Poll: the style becomes ready once parsed and its sources settle —
      // and a failed (404) tile counts as settled, so this resolves even when
      // the base map is unreachable.
      const timer = setInterval(() => {
        if (this.map.isStyleLoaded()) {
          clearInterval(timer);
          resolve();
        }
      }, 50);
    });
  }

  async loadDocument(doc: KmlDocument): Promise<void> {
    await this.ready();
    this.clearDocument();
    this.doc = doc;
    this.geojson = documentToGeoJSON(doc);
    this.precomputeLookups(doc);
    this.addDocumentLayers();
  }

  clearDocument(): void {
    if (!this.map) return;
    this.removeDocumentLayers();
    this.doc = null;
    this.geojson = null;
    this.hidden.clear();
    this.nodeBounds.clear();
    this.nodeFeatureIds.clear();
  }

  setNodeVisible(nodeId: string, visible: boolean): void {
    const ids = this.nodeFeatureIds.get(nodeId);
    if (!ids) return;
    for (const id of ids) this.setHidden(id, !visible);
    this.scheduleApply();
  }

  setFeatureVisible(featureId: string, visible: boolean): void {
    this.setHidden(featureId, !visible);
    this.scheduleApply();
  }

  flyToNode(nodeId: string): void {
    const bbox = this.nodeBounds.get(nodeId);
    if (!bbox) return;
    if (bbox[0] === bbox[2] && bbox[1] === bbox[3]) {
      this.map.flyTo({ center: [bbox[0], bbox[1]], zoom: Math.max(this.map.getZoom(), 14) });
    } else {
      this.map.fitBounds(bboxToBounds(bbox), { padding: 60, duration: 800 });
    }
  }

  fitBounds(bbox: BBox): void {
    if (bbox[0] === bbox[2] && bbox[1] === bbox[3]) {
      this.map.jumpTo({ center: [bbox[0], bbox[1]], zoom: 12 });
    } else {
      this.map.fitBounds(bboxToBounds(bbox), { padding: 40, duration: 0 });
    }
  }

  listBaseLayers(): BaseLayerDef[] {
    return baseLayerDefs();
  }

  setBaseLayer(id: string): void {
    if (id === this.currentBaseId) return;
    this.currentBaseId = id;
    // setStyle wipes all sources/layers; re-add the document once it reloads.
    this.map.setStyle(baseStyle(id));
    this.map.once('styledata', () => {
      if (this.doc) this.addDocumentLayers();
    });
  }

  onFeatureClick(cb: (e: FeatureClickEvent) => void): void {
    this.clickCb = cb;
  }

  showPopup(lngLat: Position, contentHtml: string): void {
    this.popup?.remove();
    this.popup = new MlPopup({ maxWidth: '340px', closeButton: true })
      .setLngLat([lngLat[0], lngLat[1]])
      .setHTML(contentHtml)
      .addTo(this.map);
  }

  destroy(): void {
    this.popup?.remove();
    this.map?.remove();
  }

  // --- internals -----------------------------------------------------------

  private setHidden(featureId: string, hide: boolean): void {
    if (hide) this.hidden.add(featureId);
    else this.hidden.delete(featureId);
  }

  private scheduleApply(): void {
    if (this.filterTimer) clearTimeout(this.filterTimer);
    this.filterTimer = setTimeout(() => this.applyFilters(), 16);
  }

  private applyFilters(): void {
    const hiddenIds = [...this.hidden];
    const filter: ExpressionSpecification | null =
      hiddenIds.length === 0
        ? null
        : ['!', ['in', ['get', 'featureId'], ['literal', hiddenIds]]];

    for (const layer of ['kv-polygons-fill', 'kv-polygons-outline', 'kv-lines', 'kv-points']) {
      if (this.map.getLayer(layer)) this.map.setFilter(layer, filter);
    }
    // Ground overlays are raster layers — toggle their visibility directly.
    for (const layerId of this.overlayLayerIds) {
      if (!this.map.getLayer(layerId)) continue;
      const fid = layerId.replace(/^kv-overlay-/, '');
      this.map.setLayoutProperty(layerId, 'visibility', this.hidden.has(fid) ? 'none' : 'visible');
    }
  }

  private handleClick(e: maplibregl.MapMouseEvent): void {
    if (!this.clickCb) return;
    const features = this.map.queryRenderedFeatures(e.point, { layers: INTERACTIVE_LAYERS });
    const hit = features[0];
    if (!hit) return;
    const featureId = hit.properties?.featureId as string | undefined;
    if (!featureId) return;
    this.clickCb({ featureId, lngLat: [e.lngLat.lng, e.lngLat.lat] });
  }

  private addDocumentLayers(): void {
    if (!this.geojson) return;
    const map = this.map;

    map.addSource(SRC.polygons, {
      type: 'geojson',
      data: this.geojson.polygons,
      promoteId: 'featureId',
    });
    map.addSource(SRC.lines, {
      type: 'geojson',
      data: this.geojson.lines,
      promoteId: 'featureId',
    });
    map.addSource(SRC.points, {
      type: 'geojson',
      data: this.geojson.points,
      promoteId: 'featureId',
    });

    map.addLayer({
      id: 'kv-polygons-fill',
      type: 'fill',
      source: SRC.polygons,
      paint: {
        'fill-color': ['get', 'fillColor'],
        'fill-opacity': ['get', 'fillOpacity'],
      },
    });
    map.addLayer({
      id: 'kv-polygons-outline',
      type: 'line',
      source: SRC.polygons,
      paint: {
        'line-color': ['get', 'outlineColor'],
        'line-width': 1.5,
      },
    });
    map.addLayer({
      id: 'kv-lines',
      type: 'line',
      source: SRC.lines,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['get', 'lineColor'],
        'line-width': ['get', 'lineWidth'],
      },
    });
    map.addLayer({
      id: 'kv-points',
      type: 'circle',
      source: SRC.points,
      paint: {
        'circle-radius': 5,
        'circle-color': ['get', 'pointColor'],
        'circle-stroke-width': 1.5,
        'circle-stroke-color': '#ffffff',
      },
    });

    this.addOverlays();
    this.applyFilters();
  }

  private addOverlays(): void {
    if (!this.doc) return;
    this.overlayLayerIds = [];
    const walk = (nodes: KmlNode[]): void => {
      for (const node of nodes) {
        if (node.kind === 'groundOverlay') {
          const id = `kv-overlay-${node.id}`;
          this.map.addSource(id, {
            type: 'image',
            url: node.iconHref,
            coordinates: overlayCorners(node),
          });
          this.map.addLayer({
            id,
            type: 'raster',
            source: id,
            paint: { 'raster-opacity': node.color ? node.color.a : 1 },
          });
          this.overlayLayerIds.push(id);
        } else if (isContainer(node)) {
          walk(node.children);
        }
      }
    };
    walk(this.doc.roots);
  }

  private removeDocumentLayers(): void {
    for (const layer of [
      'kv-polygons-fill',
      'kv-polygons-outline',
      'kv-lines',
      'kv-points',
      ...this.overlayLayerIds,
    ]) {
      if (this.map.getLayer(layer)) this.map.removeLayer(layer);
    }
    for (const src of [SRC.polygons, SRC.lines, SRC.points, ...this.overlayLayerIds]) {
      if (this.map.getSource(src)) this.map.removeSource(src);
    }
    this.overlayLayerIds = [];
  }

  private precomputeLookups(doc: KmlDocument): void {
    // nodeId -> renderable feature ids (for visibility toggling).
    for (const node of doc.nodeIndex.values()) {
      this.nodeFeatureIds.set(node.id, renderableIds(node));
    }
    // nodeId -> bounds (for fly-to). Computed bottom-up.
    const computeBounds = (node: KmlNode): BBox | null => {
      let bbox: BBox | null = null;
      const extend = (p: Position): void => {
        if (!bbox) bbox = [p[0], p[1], p[0], p[1]];
        else {
          bbox[0] = Math.min(bbox[0], p[0]);
          bbox[1] = Math.min(bbox[1], p[1]);
          bbox[2] = Math.max(bbox[2], p[0]);
          bbox[3] = Math.max(bbox[3], p[1]);
        }
      };
      if (node.kind === 'placemark') {
        forEachPosition(node.geometry, extend);
      } else if (node.kind === 'groundOverlay') {
        const b = node.latLonBox;
        extend([b.west, b.south]);
        extend([b.east, b.north]);
      } else if (isContainer(node)) {
        for (const child of node.children) {
          const cb = computeBounds(child);
          if (cb) {
            extend([cb[0], cb[1]]);
            extend([cb[2], cb[3]]);
          }
        }
      }
      if (bbox) this.nodeBounds.set(node.id, bbox);
      return bbox;
    };
    for (const root of doc.roots) computeBounds(root);
  }
}

function forEachPosition(
  geom: { type: string; coordinates?: unknown; geometries?: { type: string }[] },
  fn: (p: Position) => void,
): void {
  switch (geom.type) {
    case 'Point':
      fn(geom.coordinates as Position);
      break;
    case 'LineString':
      (geom.coordinates as Position[]).forEach(fn);
      break;
    case 'Polygon':
      (geom.coordinates as Position[][]).forEach((ring) => ring.forEach(fn));
      break;
    case 'MultiGeometry':
      (geom.geometries ?? []).forEach((g) => forEachPosition(g as never, fn));
      break;
  }
}

function bboxToBounds(bbox: BBox): LngLatBoundsLike {
  return [
    [bbox[0], bbox[1]],
    [bbox[2], bbox[3]],
  ];
}
