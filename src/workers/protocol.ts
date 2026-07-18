import type { KmlDocument } from '../model/types.ts';
import type { DocumentGeoJSON } from '../render/maplibre/toGeoJSON.ts';

export type RenderFeature =
  | DocumentGeoJSON['points']['features'][number]
  | DocumentGeoJSON['lines']['features'][number]
  | DocumentGeoJSON['polygons']['features'][number];

export type WorkerLoadMessage = {
  type: 'load';
  taskId: number;
  fileName: string;
  bytes: ArrayBuffer;
};

export type WorkerCancelMessage = { type: 'cancel'; taskId: number };
export type KmlWorkerRequest = WorkerLoadMessage | WorkerCancelMessage;

export type KmlWorkerResponse =
  | { type: 'progress'; taskId: number; phase: 'unzip' | 'parse' | 'index'; message: string }
  | { type: 'metadata'; taskId: number; featureCount: number; coordinateCount: number }
  | { type: 'renderBatch'; taskId: number; geometry: 'points' | 'lines' | 'polygons'; count: number; features: RenderFeature[] }
  | { type: 'complete'; taskId: number; document: KmlDocument; assets: Map<string, Uint8Array> }
  | { type: 'cancel'; taskId: number }
  | { type: 'error'; taskId: number; name: string; message: string };
