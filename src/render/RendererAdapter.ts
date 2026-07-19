import type { BBox, KmlDocument, Position } from '../model/types.ts';
import type { MeasurementMode, MeasurementState } from '../model/measurement.ts';

/** A selectable base map. */
export interface BaseLayerDef {
  id: string;
  label: string;
  attribution: string;
}

export interface FeatureClickEvent {
  featureIds: string[];
  lngLat: Position;
}

export interface FeaturePickerItem { featureId: string; documentTitle: string; name: string; geometryType: string; }

export type BaseLayerStatus =
  | { state: 'loading'; layerId: string }
  | { state: 'ready'; layerId: string }
  | { state: 'error'; layerId: string; message: string };

export interface PreparedDocument {
  document: KmlDocument;
  /** Renderer-specific worker output. Other adapters may ignore it. */
  preparedData?: unknown;
}

/**
 * The contract between the app/UI and any rendering engine. MapLibre satisfies
 * it today; a Cesium 3D adapter can satisfy it later without changes above this
 * line. Everything here speaks in model terms (nodeId/featureId/Position/BBox)
 * — no engine-specific types leak through.
 */
export interface RendererAdapter {
  init(container: HTMLElement, opts: { initialBaseLayerId: string }): Promise<void>;

  /** Synchronize visible document sources/layers, reusing unaffected inputs. */
  loadDocument(doc: KmlDocument, sourceDocuments?: readonly PreparedDocument[]): Promise<void>;
  /** Remove all document sources/layers and free engine resources. */
  clearDocument(): void;

  /** Show/hide an entire subtree (folder) by node id. */
  setNodeVisible(nodeId: string, visible: boolean): void;
  /** Show/hide a single renderable feature by id. */
  setFeatureVisible(featureId: string, visible: boolean): void;
  setSelectedFeature(featureId: string | null): void;

  flyToNode(nodeId: string): void;
  fitBounds(bbox: BBox): void;

  listBaseLayers(): BaseLayerDef[];
  setBaseLayer(id: string): void;
  retryBaseLayer(): void;
  onBaseLayerStatus(cb: (status: BaseLayerStatus) => void): void;

  /** Toggle placemark name labels. */
  setLabelsVisible(visible: boolean): void;
  /** Toggle clustering of point features. */
  setClustering(enabled: boolean): void;

  onFeatureClick(cb: (e: FeatureClickEvent) => void): void;

  /** Control a temporary, non-destructive distance or area measurement. */
  setMeasurementMode(mode: MeasurementMode | null): void;
  undoMeasurement(): void;
  finishMeasurement(): void;
  clearMeasurement(): void;
  onMeasurementChange(cb: (state: MeasurementState) => void): void;

  /** Show a popup at a coordinate with pre-sanitized HTML content. */
  showPopup(lngLat: Position, contentHtml: string): void;
  showFeaturePicker(lngLat: Position, items: FeaturePickerItem[], onSelect: (featureId: string) => void): void;

  destroy(): void;
}
