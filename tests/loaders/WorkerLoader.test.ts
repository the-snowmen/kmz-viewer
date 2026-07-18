import { afterEach, describe, expect, it } from 'vitest';
import { loadBytes } from '../../src/loaders/FileLoader.ts';
import { parseKml } from '../../src/parser/parseKml.ts';
import { documentToGeoJSON } from '../../src/render/maplibre/toGeoJSON.ts';

const originalWorker = globalThis.Worker;

afterEach(() => {
  Object.defineProperty(globalThis, 'Worker', { configurable: true, value: originalWorker });
  FakeWorker.instances.length = 0;
});

describe('worker loader cancellation', () => {
  it('cancels a superseded parse and handles an explicit worker cancellation', async () => {
    Object.defineProperty(globalThis, 'Worker', { configurable: true, value: FakeWorker });
    const first = loadBytes(new TextEncoder().encode('<kml/>'), 'first.kml');
    const firstResult = expect(first).rejects.toMatchObject({ name: 'AbortError' });
    const second = loadBytes(new TextEncoder().encode('<kml/>'), 'second.kml');
    await firstResult;
    expect(FakeWorker.instances[0]?.terminated).toBe(true);

    const current = FakeWorker.instances[1]!;
    const loadMessage = current.messages.find((message) => message.type === 'load')!;
    current.onmessage?.({ data: { type: 'cancel', taskId: loadMessage.taskId } } as MessageEvent);
    await expect(second).rejects.toMatchObject({ name: 'AbortError' });
    expect(current.terminated).toBe(true);
  });

  it('assembles progressive render batches before completing a worker load', async () => {
    Object.defineProperty(globalThis, 'Worker', { configurable: true, value: FakeWorker });
    const pending = loadBytes(new TextEncoder().encode('<kml/>'), 'batched.kml');
    const worker = FakeWorker.instances[0]!;
    const taskId = worker.messages.find((message) => message.type === 'load')!.taskId;
    const document = parseKml('<kml><Placemark id="a"><Point><coordinates>1,2</coordinates></Point></Placemark></kml>');
    const point = documentToGeoJSON(document).points.features[0]!;

    worker.onmessage?.({ data: { type: 'renderBatch', taskId, geometry: 'points', count: 1, features: [point] } } as MessageEvent);
    worker.onmessage?.({ data: { type: 'complete', taskId, document, assets: new Map() } } as MessageEvent);

    const result = await pending;
    expect(result.renderData.points.features).toHaveLength(1);
    expect(result.renderData.lines.features).toHaveLength(0);
    expect(worker.terminated).toBe(true);
  });
});

class FakeWorker {
  static readonly instances: FakeWorker[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  readonly messages: Array<{ type: string; taskId: number }> = [];
  terminated = false;

  constructor() { FakeWorker.instances.push(this); }
  postMessage(message: { type: string; taskId: number }): void { this.messages.push(message); }
  terminate(): void { this.terminated = true; }
}
