import { zipSync, zlibSync, strToU8 } from 'fflate';
import { seededRandom } from './largeKml.ts';

export interface ImageKmzOptions {
  points: number;
  icons: number;
  overlays: number;
  /** Width and height of each ground overlay image, in pixels. */
  overlaySize: number;
}

/**
 * A KMZ with many icon images and large ground overlay images: the
 * image-heavy case. Everything is generated, so the same options always
 * produce the same archive.
 */
export function generateImageKmz(options: ImageKmzOptions): Uint8Array {
  const random = seededRandom(20261206);
  const files: Record<string, Uint8Array> = {};

  const styles: string[] = [];
  for (let icon = 0; icon < options.icons; icon += 1) {
    const color: [number, number, number] = [Math.floor(random() * 256), Math.floor(random() * 256), Math.floor(random() * 256)];
    files[`files/icon-${icon}.png`] = encodePng(32, 32, () => color);
    styles.push(`<Style id="icon-${icon}"><IconStyle><Icon><href>files/icon-${icon}.png</href></Icon></IconStyle></Style>`);
  }

  const overlays: string[] = [];
  for (let overlay = 0; overlay < options.overlays; overlay += 1) {
    // Noise does not compress, so the archive carries real image weight.
    files[`files/overlay-${overlay}.png`] = encodePng(options.overlaySize, options.overlaySize, () => [
      Math.floor(random() * 256),
      Math.floor(random() * 256),
      Math.floor(random() * 256),
    ]);
    const west = -97 + overlay * 0.3;
    overlays.push(`<GroundOverlay id="o-${overlay}"><name>Overlay ${overlay}</name><Icon><href>files/overlay-${overlay}.png</href></Icon><LatLonBox><north>32.9</north><south>32.7</south><east>${west + 0.2}</east><west>${west}</west></LatLonBox></GroundOverlay>`);
  }

  const placemarks = new Array<string>(options.points);
  for (let index = 0; index < options.points; index += 1) {
    const lon = (-97 + random()).toFixed(6);
    const lat = (32 + random()).toFixed(6);
    placemarks[index] = `<Placemark id="s-${index}"><name>Site ${index}</name><styleUrl>#icon-${index % options.icons}</styleUrl><Point><coordinates>${lon},${lat}</coordinates></Point></Placemark>`;
  }

  files['doc.kml'] = strToU8(
    `<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Image KMZ</name>${styles.join('')}${overlays.join('')}${placemarks.join('')}</Document></kml>`,
  );
  // A fixed file date keeps the archive bytes the same on every run.
  return zipSync(files, { level: 6, mtime: new Date(2026, 0, 1) });
}

/** Encode an 8-bit RGB PNG. `pixel` is called once per pixel, row by row. */
function encodePng(width: number, height: number, pixel: () => [number, number, number]): Uint8Array {
  const stride = width * 3 + 1;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    // Each row starts with filter type 0 (none).
    let at = y * stride + 1;
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = pixel();
      raw[at++] = r;
      raw[at++] = g;
      raw[at++] = b;
    }
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 8; // bit depth
  header[9] = 2; // color type: RGB
  return concat([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlibSync(raw, { level: 1 })),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let index = 0; index < 4; index += 1) out[4 + index] = type.charCodeAt(index);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

let crcTable: Uint32Array | undefined;

function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let bit = 0; bit < 8; bit += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) crc = crcTable[(crc ^ bytes[index]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
