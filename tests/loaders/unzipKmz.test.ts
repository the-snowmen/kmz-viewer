import { describe, expect, it } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { loadBytes } from '../../src/loaders/FileLoader.ts';
import { unzipKmz } from '../../src/loaders/unzipKmz.ts';

const KML = `<?xml version="1.0"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document><name>Zipped</name>
    <Placemark><name>A</name><Point><coordinates>1,2</coordinates></Point></Placemark>
  </Document>
</kml>`;

function buildKmz(): Uint8Array {
  return zipSync({
    'doc.kml': strToU8(KML),
    'files/pin.png': new Uint8Array([1, 2, 3, 4]),
  });
}

describe('unzipKmz', () => {
  it('finds the root doc.kml and decodes it', async () => {
    const archive = await unzipKmz(buildKmz());
    expect(archive.rootKmlPath).toBe('doc.kml');
    expect(archive.rootKml).toContain('Zipped');
    expect(archive.entries.has('files/pin.png')).toBe(true);
  });

  it('throws when there is no .kml', async () => {
    const zip = zipSync({ 'readme.txt': strToU8('nope') });
    await expect(unzipKmz(zip)).rejects.toThrow(/no .kml/i);
  });
});

describe('loadBytes', () => {
  it('detects a KMZ by magic bytes and parses it', async () => {
    const result = await loadBytes(buildKmz(), 'test.kmz');
    expect(result.document.roots).toHaveLength(1);
    expect(result.resolver).toBeDefined();
    result.resolver.dispose();
  });

  it('parses plain KML text when not a zip', async () => {
    const bytes = strToU8(KML);
    const result = await loadBytes(bytes, 'test.kml');
    expect(result.document.roots[0]!.name).toBe('Zipped');
    result.resolver.dispose();
  });
});
