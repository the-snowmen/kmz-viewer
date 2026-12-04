import { describe, expect, it } from 'vitest';
import { generateImageKmz } from '../fixtures/imageKmz.ts';
import { unzipKmz } from '../../src/loaders/unzipKmz.ts';
import { parseKmlStreaming } from '../../src/parser/parseKml.ts';

describe('generated image KMZ fixture', () => {
  it('opens as a KMZ with icons and overlays the parser accepts', async () => {
    const options = { points: 20, icons: 3, overlays: 2, overlaySize: 16 };
    const archive = await unzipKmz(generateImageKmz(options));

    expect(archive.rootKmlPath).toBe('doc.kml');
    expect(archive.entries.size).toBe(1 + options.icons + options.overlays);
    // Every image starts with the PNG signature.
    for (const [path, bytes] of archive.entries) {
      if (path.endsWith('.png')) expect([...bytes.subarray(0, 4)], path).toEqual([0x89, 0x50, 0x4e, 0x47]);
    }

    const document = parseKmlStreaming(archive.rootKml);
    const kinds = [...document.nodeIndex.values()].map((node) => node.kind);
    expect(kinds.filter((kind) => kind === 'placemark')).toHaveLength(options.points);
    expect(kinds.filter((kind) => kind === 'groundOverlay')).toHaveLength(options.overlays);
  });

  it('builds the same archive every time', () => {
    const options = { points: 5, icons: 2, overlays: 1, overlaySize: 8 };
    expect(generateImageKmz(options)).toEqual(generateImageKmz(options));
  });
});
