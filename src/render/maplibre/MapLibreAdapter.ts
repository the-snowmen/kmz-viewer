import maplibregl, {
  AttributionControl,
  Map as MlMap,
  NavigationControl,
  Popup as MlPopup,
  GeoJSONSource,
  type ExpressionSpecification,
  type LngLatBoundsLike,
} from 'maplibre-gl';
import type { BBox, KmlDocument, KmlNode, Position } from '../../model/types.ts';
import { isContainer } from '../../model/types.ts';
import { renderableIds } from '../../model/traverse.ts';
import type {
  BaseLayerStatus,
  BaseLayerDef,
  FeatureClickEvent,
  FeaturePickerItem,
  RendererAdapter,
} from '../RendererAdapter.ts';
import { baseLayerDefs, baseStyle, DEFAULT_BASE_LAYER_ID } from './baseLayers.ts';
import { documentToGeoJSON, type DocumentGeoJSON } from './toGeoJSON.ts';
import { overlayCorners } from './groundOverlay.ts';
import { IconManager } from './icons.ts';

const SRC = { points: 'kv-points', lines: 'kv-lines', polygons: 'kv-polygons' } as const;
const INTERACTIVE_LAYERS = ['kv-clusters', 'kv-points', 'kv-point-circles', 'kv-lines', 'kv-polygons-fill'];
const HOVER_SOURCES: Record<string, string> = {
  'kv-points': SRC.points,
  'kv-point-circles': SRC.points,
  'kv-lines': SRC.lines,
  'kv-polygons-fill': SRC.polygons,
};
const CLUSTER_MAX_ZOOM = 14;
const CLUSTER_RADIUS = 50;
// Font stack available on the openmaptiles glyph server (see baseLayers.ts).
const FONT_STACK = ['Open Sans Regular', 'Noto Sans Regular'];

export class MapLibreAdapter implements RendererAdapter {
  private map!: MlMap;
  private currentBaseId = DEFAULT_BASE_LAYER_ID;
  private baseStatusCb: ((status: BaseLayerStatus) => void) | null = null;
  private baseErrorCount = 0;
  private baseErrorTimer: ReturnType<typeof setTimeout> | null = null;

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
  private readonly pointMarkers = new Map<string, maplibregl.Marker>();

  private icons!: IconManager;
  private labelsVisible = true;
  private clustered = false;
  private hovered: { source: string; id: string } | null = null;
  private selectedFeatureId: string | null = null;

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
    this.icons = new IconManager(this.map);
    // Expose the map for debugging / automated smoke tests.
    Reflect.set(globalThis, '__kvMap', this.map);

    // Surface style/source errors (e.g. invalid layer specs) rather than
    // letting MapLibre swallow them into a silent no-op.
    this.map.on('error', (e) => console.error('[maplibre]', e.error?.message ?? e));
    this.map.on('error', (e) => {
      // MapLibre also emits renderer, icon, glyph, and document-source errors.
      // Only failures attributed to our raster source indicate a basemap outage.
      if ((e as typeof e & { sourceId?: string }).sourceId === 'base') {
        this.recordBaseError(e.error?.message ?? 'Basemap resources failed to load.');
      }
    });
    this.map.on('idle', () => {
      this.resetBaseErrors();
      this.emitBaseStatus({ state: 'ready', layerId: this.currentBaseId });
    });

    this.map.on('click', (e) => this.handleClick(e));
    for (const layer of INTERACTIVE_LAYERS) {
      this.map.on('mouseenter', layer, () => (this.map.getCanvas().style.cursor = 'pointer'));
      this.map.on('mouseleave', layer, () => {
        this.map.getCanvas().style.cursor = '';
        this.clearHover();
      });
      this.map.on('mousemove', layer, (e) => this.handleHover(layer, e));
    }

    this.emitBaseStatus({ state: 'loading', layerId: this.currentBaseId });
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
      // Online raster sources can prevent isStyleLoaded() from settling. The
      // parsed style is still ready for document sources after styledata.
      this.map.once('styledata', () => {
        clearInterval(timer);
        resolve();
      });
      setTimeout(() => {
        clearInterval(timer);
        resolve();
      }, 1500);
    });
  }

  async loadDocument(doc: KmlDocument): Promise<void> {
    await this.ready();
    this.clearDocument();
    this.doc = doc;
    this.geojson = documentToGeoJSON(doc);
    this.precomputeLookups(doc);
    // Register icon images and assign each point its iconId before layers exist.
    await this.icons.apply(this.geojson.points.features);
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

  setSelectedFeature(featureId: string | null): void {
    if (this.selectedFeatureId) this.setSelectionState(this.selectedFeatureId, false);
    this.selectedFeatureId = featureId;
    if (featureId) this.setSelectionState(featureId, true);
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
    this.resetBaseErrors();
    this.emitBaseStatus({ state: 'loading', layerId: id });
    // setStyle wipes all sources/layers/images; rebuild once the style reloads.
    const styleChanged = new Promise<void>((resolve) => this.map.once('styledata', () => resolve()));
    this.map.setStyle(baseStyle(id));
    void this.rebuildAfterStyle(id, styleChanged);
  }

  retryBaseLayer(): void {
    const id = this.currentBaseId;
    this.currentBaseId = '';
    this.setBaseLayer(id);
  }

  onBaseLayerStatus(cb: (status: BaseLayerStatus) => void): void {
    this.baseStatusCb = cb;
  }

  /** Re-register images and re-add all document layers (after a style swap). */
  private async rebuildAfterStyle(id: string, styleChanged: Promise<void>): Promise<void> {
    await styleChanged;
    await new Promise<void>((resolve) => {
      const started = Date.now();
      const check = (): void => {
        if (id !== this.currentBaseId) {
          resolve();
          return;
        }
        const baseReady = id === 'blank' ? Boolean(this.map.getLayer('background')) : Boolean(this.map.getLayer('base'));
        if (baseReady || Date.now() - started >= 2000) {
          resolve();
          return;
        }
        setTimeout(check, 25);
      };
      setTimeout(check, 0);
    });
    if (id === this.currentBaseId) await this.rebuild();
  }

  private async rebuild(): Promise<void> {
    if (!this.geojson) return;
    this.icons = new IconManager(this.map);
    await this.icons.apply(this.geojson.points.features);
    this.addDocumentLayers();
  }

  /** Toggle placemark name labels. */
  setLabelsVisible(visible: boolean): void {
    this.labelsVisible = visible;
    if (this.map.getLayer('kv-points')) {
      this.map.setLayoutProperty(
        'kv-points',
        'text-field',
        visible ? ['coalesce', ['get', 'title'], ''] : '',
      );
    }
  }

  /** Toggle clustering of point features. Rebuilds the point source/layers. */
  setClustering(enabled: boolean): void {
    if (enabled === this.clustered) return;
    this.clustered = enabled;
    if (!this.geojson) return;
    this.removePointLayers();
    if (this.map.getSource(SRC.points)) this.map.removeSource(SRC.points);
    this.addPointSourceAndLayers();
    this.addDomPointFallbacks();
    this.applyFilters();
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

  showFeaturePicker(lngLat: Position, items: FeaturePickerItem[], onSelect: (featureId: string) => void): void {
    this.popup?.remove();
    const root = document.createElement('section');
    root.className = 'feature-picker';
    const heading = document.createElement('strong');
    heading.textContent = `${items.length} features here`;
    root.append(heading);
    let currentDocument = '';
    for (const item of items) {
      if (item.documentTitle !== currentDocument) {
        currentDocument = item.documentTitle;
        const group = document.createElement('div');
        group.className = 'feature-picker-group';
        group.textContent = currentDocument;
        root.append(group);
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'feature-picker-item';
      button.textContent = `${item.name || '(unnamed)'} · ${item.geometryType}`;
      button.addEventListener('click', () => onSelect(item.featureId));
      root.append(button);
    }
    this.popup = new MlPopup({ maxWidth: '360px', closeButton: true })
      .setLngLat([lngLat[0], lngLat[1]])
      .setDOMContent(root)
      .addTo(this.map);
  }

  destroy(): void {
    this.resetBaseErrors();
    this.popup?.remove();
    this.map?.remove();
  }

  // --- internals -----------------------------------------------------------

  private emitBaseStatus(status: BaseLayerStatus): void {
    this.baseStatusCb?.(status);
  }

  private recordBaseError(message: string): void {
    if (this.currentBaseId === 'blank') return;
    this.baseErrorCount += 1;
    if (this.baseErrorTimer) clearTimeout(this.baseErrorTimer);
    this.baseErrorTimer = setTimeout(() => {
      if (this.baseErrorCount >= 3 || !navigator.onLine) {
        this.emitBaseStatus({ state: 'error', layerId: this.currentBaseId, message });
      }
      this.baseErrorCount = 0;
      this.baseErrorTimer = null;
    }, 800);
  }

  private resetBaseErrors(): void {
    this.baseErrorCount = 0;
    if (this.baseErrorTimer) clearTimeout(this.baseErrorTimer);
    this.baseErrorTimer = null;
  }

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
    const hiddenExpr: ExpressionSpecification | null =
      hiddenIds.length === 0
        ? null
        : ['!', ['in', ['get', 'featureId'], ['literal', hiddenIds]]];

    for (const layer of ['kv-polygons-fill', 'kv-polygons-outline', 'kv-lines']) {
      if (this.map.getLayer(layer)) this.map.setFilter(layer, hiddenExpr);
    }
    // The point layer keeps its cluster-exclusion base filter when clustering.
    for (const pointLayer of ['kv-points', 'kv-point-circles']) {
      if (!this.map.getLayer(pointLayer)) continue;
      const base: ExpressionSpecification | null = this.clustered
        ? ['!', ['has', 'point_count']]
        : null;
      const combined: ExpressionSpecification | null =
        base && hiddenExpr ? ['all', base, hiddenExpr] : (hiddenExpr ?? base);
      this.map.setFilter(pointLayer, combined);
    }
    // Ground overlays are raster layers — toggle their visibility directly.
    for (const layerId of this.overlayLayerIds) {
      if (!this.map.getLayer(layerId)) continue;
      const fid = layerId.replace(/^kv-overlay-/, '');
      this.map.setLayoutProperty(layerId, 'visibility', this.hidden.has(fid) ? 'none' : 'visible');
    }
    for (const [featureId, marker] of this.pointMarkers) {
      marker.getElement().hidden = this.hidden.has(featureId);
    }
  }

  private handleClick(e: maplibregl.MapMouseEvent): void {
    if (!this.clickCb) return;
    const layers = INTERACTIVE_LAYERS.filter((layer) => this.map.getLayer(layer));
    const features = this.map.queryRenderedFeatures(e.point, { layers });
    const cluster = features.find((feature) => feature.properties?.cluster_id != null);
    if (cluster) {
      const clusterId = Number(cluster.properties?.cluster_id);
      const coordinates = (cluster.geometry as GeoJSON.Point).coordinates as [number, number];
      const source = this.map.getSource(SRC.points) as GeoJSONSource;
      void source.getClusterExpansionZoom(clusterId).then((zoom) => this.map.easeTo({ center: coordinates, zoom }));
      return;
    }
    const featureIds = [...new Set(features.map((feature) => feature.properties?.featureId as string | undefined).filter((id): id is string => Boolean(id)))];
    if (featureIds.length === 0) return;
    this.clickCb({ featureIds, lngLat: [e.lngLat.lng, e.lngLat.lat] });
  }

  private handleHover(layer: string, e: maplibregl.MapLayerMouseEvent): void {
    const source = HOVER_SOURCES[layer];
    const id = e.features?.[0]?.properties?.featureId as string | undefined;
    // Clustered points have no featureId — nothing to highlight.
    if (!source || !id) return;
    if (this.hovered && (this.hovered.source !== source || this.hovered.id !== id)) {
      this.clearHover();
    }
    this.hovered = { source, id };
    this.map.setFeatureState({ source, id }, { hover: true });
  }

  private clearHover(): void {
    if (!this.hovered) return;
    this.map.setFeatureState(this.hovered, { hover: false });
    this.hovered = null;
  }

  private setSelectionState(featureId: string, selected: boolean): void {
    if (!this.geojson || this.clustered) return;
    const sources: string[] = [];
    if (this.geojson.points.features.some((feature) => feature.properties.featureId === featureId)) sources.push(SRC.points);
    if (this.geojson.lines.features.some((feature) => feature.properties.featureId === featureId)) sources.push(SRC.lines);
    if (this.geojson.polygons.features.some((feature) => feature.properties.featureId === featureId)) sources.push(SRC.polygons);
    for (const source of sources) {
      if (this.map.getSource(source)) this.map.setFeatureState({ source, id: featureId }, { selected });
    }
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

    map.addLayer({
      id: 'kv-polygons-fill',
      type: 'fill',
      source: SRC.polygons,
      paint: {
        'fill-color': hoverCase(['get', 'fillColor'], ['get', 'hoverFillColor']),
        'fill-opacity': hoverCase(['get', 'fillOpacity'], ['get', 'hoverFillOpacity']),
      },
    });
    map.addLayer({
      id: 'kv-polygons-outline',
      type: 'line',
      source: SRC.polygons,
      paint: {
        'line-color': hoverCase(['get', 'outlineColor'], ['get', 'hoverOutlineColor']),
        'line-width': hoverCase(['get', 'outlineWidth'], ['get', 'hoverOutlineWidth']),
        'line-opacity': hoverCase(['get', 'outlineOpacity'], ['get', 'hoverOutlineOpacity']),
      },
    });
    map.addLayer({
      id: 'kv-lines',
      type: 'line',
      source: SRC.lines,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': hoverCase(['get', 'lineColor'], ['get', 'hoverLineColor']),
        'line-width': hoverCase(['get', 'lineWidth'], ['get', 'hoverLineWidth']),
      },
    });

    this.addPointSourceAndLayers();
    this.addDomPointFallbacks();
    this.addOverlays();
    this.applyFilters();
  }

  private addPointSourceAndLayers(): void {
    if (!this.geojson) return;
    const map = this.map;

    map.addSource(SRC.points, {
      type: 'geojson',
      data: this.geojson.points,
      promoteId: this.clustered ? undefined : 'featureId',
      cluster: this.clustered,
      clusterMaxZoom: CLUSTER_MAX_ZOOM,
      clusterRadius: CLUSTER_RADIUS,
    });

    if (this.clustered) {
      map.addLayer({
        id: 'kv-clusters',
        type: 'circle',
        source: SRC.points,
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#4f9dff',
          'circle-opacity': 0.85,
          'circle-radius': ['step', ['get', 'point_count'], 14, 25, 20, 100, 28],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });
      map.addLayer({
        id: 'kv-cluster-count',
        type: 'symbol',
        source: SRC.points,
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-font': FONT_STACK,
          'text-size': 12,
        },
        paint: { 'text-color': '#06131f' },
      });
    }

    // Always paint a native circle beneath icons. It guarantees that a point
    // remains visible when a remote/custom icon cannot be decoded or uploaded.
    map.addLayer({
      id: 'kv-point-circles',
      type: 'circle',
      source: SRC.points,
      ...(this.clustered ? { filter: ['!', ['has', 'point_count']] as ExpressionSpecification } : {}),
      paint: {
        'circle-color': '#d15f32',
        'circle-radius': 7,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
      },
    });

    // Individual points as icon symbols (hidden when part of a cluster).
    // Note: `icon-size` is a LAYOUT property and cannot read feature-state, so
    // point hover is expressed through the paint `icon-opacity` below instead.
    const layer: import('maplibre-gl').SymbolLayerSpecification = {
      id: 'kv-points',
      type: 'symbol',
      source: SRC.points,
      layout: {
        'icon-image': ['coalesce', ['get', 'iconId'], 'kv-dot-fallback'],
        'icon-size': ['get', 'iconScale'],
        'icon-rotate': ['get', 'iconRotate'],
        'icon-allow-overlap': true,
        'icon-anchor': 'center',
        'text-field': this.labelsVisible ? ['coalesce', ['get', 'title'], ''] : '',
        'text-font': FONT_STACK,
        'text-optional': true,
        'text-size': ['get', 'labelSize'],
        'text-offset': [0, 1.1],
        'text-anchor': 'top',
        'text-allow-overlap': false,
      },
      paint: {
        // Fade slightly on hover as the highlight cue for points.
        'icon-opacity': hoverCase(1, 0.7),
        'text-color': ['get', 'labelColor'],
        'text-halo-color': '#06131f',
        'text-halo-width': 1.4,
      },
    };
    if (this.clustered) layer.filter = ['!', ['has', 'point_count']];
    map.addLayer(layer);
  }

  private removePointLayers(): void {
    for (const marker of this.pointMarkers.values()) marker.remove();
    this.pointMarkers.clear();
    for (const id of ['kv-clusters', 'kv-cluster-count', 'kv-points', 'kv-point-circles']) {
      if (this.map.getLayer(id)) this.map.removeLayer(id);
    }
  }

  private addDomPointFallbacks(): void {
    if (!this.geojson) return;
    const limit = this.clustered ? 500 : 2000;
    if (this.geojson.points.features.length > limit) return;
    for (const feature of this.geojson.points.features) {
      const lng = feature.geometry.coordinates[0]!;
      const lat = feature.geometry.coordinates[1]!;
      const element = document.createElement('button');
      element.type = 'button';
      element.className = 'kv-dom-point';
      element.style.background = feature.properties.pointColor;
      element.title = feature.properties.title || 'KML point';
      element.setAttribute('aria-label', feature.properties.title || 'KML point');
      element.addEventListener('click', (event) => {
        event.stopPropagation();
        this.handleDomMarkerClick(feature.properties.featureId, [lng, lat]);
      });
      const marker = new maplibregl.Marker({ element, anchor: 'center' }).setLngLat([lng, lat]).addTo(this.map);
      this.pointMarkers.set(feature.properties.featureId, marker);
    }
  }

  private handleDomMarkerClick(featureId: string, lngLat: Position): void {
    if (!this.clickCb) return;
    const point = this.map.project([lngLat[0], lngLat[1]]);
    const layers = INTERACTIVE_LAYERS.filter((layer) => this.map.getLayer(layer));
    const rendered = this.map.queryRenderedFeatures([[point.x - 4, point.y - 4], [point.x + 4, point.y + 4]], { layers });
    const featureIds = [...new Set([featureId, ...rendered.map((feature) => feature.properties?.featureId as string | undefined).filter((id): id is string => Boolean(id))])];
    this.clickCb({ featureIds, lngLat });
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
    this.clearHover();
    this.removePointLayers();
    for (const layer of ['kv-polygons-fill', 'kv-polygons-outline', 'kv-lines', ...this.overlayLayerIds]) {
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

/** Expression: use `hoverValue` when the feature's hover state is set. */
function hoverCase(
  normal: ExpressionSpecification | number,
  hoverValue: ExpressionSpecification | number,
): ExpressionSpecification {
  return ['case', ['any', ['boolean', ['feature-state', 'hover'], false], ['boolean', ['feature-state', 'selected'], false]], hoverValue, normal];
}
