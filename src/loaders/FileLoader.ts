import type { KmlDocument } from '../model/types.ts';
import { parseKml } from '../parser/parseKml.ts';
import { AssetResolver } from './AssetResolver.ts';
import { unzipKmz } from './unzipKmz.ts';

/** Keep hostile/corrupt uploads from exhausting a browser or desktop webview. */
export const MAX_INPUT_BYTES = 250 * 1024 * 1024;

export interface LoadResult {
  fileName: string;
  document: KmlDocument;
  /** Owns blob URLs for this document's assets — dispose on unload. */
  resolver: AssetResolver;
}

// ZIP local-file-header magic: "PK\x03\x04".
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];

/** Load a File (from drag-drop or a picker) into a parsed document. */
export async function loadFile(file: File): Promise<LoadResult> {
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error(`File is ${(file.size / 1024 / 1024).toFixed(0)} MB; the limit is ${MAX_INPUT_BYTES / 1024 / 1024} MB.`);
  }
  const buf = new Uint8Array(await file.arrayBuffer());
  return loadBytes(buf, file.name);
}

/** Load raw bytes (e.g. from Tauri's fs.readFile) into a parsed document. */
export async function loadBytes(bytes: Uint8Array, fileName: string): Promise<LoadResult> {
  if (bytes.byteLength > MAX_INPUT_BYTES) {
    throw new Error(`File is ${(bytes.byteLength / 1024 / 1024).toFixed(0)} MB; the limit is ${MAX_INPUT_BYTES / 1024 / 1024} MB.`);
  }
  if (isZip(bytes)) {
    const archive = await unzipKmz(bytes);
    const resolver = new AssetResolver(archive.entries);
    const document = parseKml(archive.rootKml, { resolveHref: resolver.resolve });
    return { fileName, document, resolver };
  }

  // Plain KML text.
  const text = new TextDecoder('utf-8').decode(bytes);
  const resolver = new AssetResolver();
  const document = parseKml(text, { resolveHref: resolver.resolve });
  return { fileName, document, resolver };
}

/** Fetch a KML/KMZ from a URL (used by the GitHub Pages / `?src=` path). */
export async function loadUrl(url: string): Promise<LoadResult> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`);
  const declaredLength = Number(res.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_INPUT_BYTES) {
    throw new Error(`Remote file exceeds the ${MAX_INPUT_BYTES / 1024 / 1024} MB limit.`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  const fileName = url.split('/').pop() || 'remote';
  return loadBytes(bytes, fileName);
}

function isZip(bytes: Uint8Array): boolean {
  return ZIP_MAGIC.every((b, i) => bytes[i] === b);
}
