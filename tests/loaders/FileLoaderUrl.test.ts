import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadUrl, MAX_INPUT_BYTES, validateRemoteUrl } from '../../src/loaders/FileLoader.ts';

const KML = '<kml><Document><name>Remote</name></Document></kml>';

describe('remote URL loading', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('allows HTTPS and localhost HTTP only', () => {
    expect(validateRemoteUrl('https://example.test/file.kml').protocol).toBe('https:');
    expect(validateRemoteUrl('http://localhost:5173/file.kml').hostname).toBe('localhost');
    expect(() => validateRemoteUrl('http://example.test/file.kml')).toThrow(/HTTPS/);
    expect(() => validateRemoteUrl('file:///tmp/a.kml')).toThrow(/HTTPS/);
    expect(() => validateRemoteUrl('not a URL')).toThrow(/valid URL/);
  });

  it('streams a remote file and uses the redirected filename', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(KML, {
      status: 200,
      headers: { 'content-length': String(KML.length) },
    })));
    // Response.url is readonly in browsers; return a lightweight compatible response.
    const response = new Response(KML, { status: 200, headers: { 'content-length': String(KML.length) } });
    Object.defineProperty(response, 'url', { value: 'https://cdn.example.test/maps/final%20map.kml' });
    vi.stubGlobal('fetch', vi.fn(async () => response));
    const progress = vi.fn();
    const result = await loadUrl('https://example.test/start', { onProgress: progress });
    expect(result.fileName).toBe('final map.kml');
    expect(result.document.roots[0]?.name).toBe('Remote');
    expect(progress).toHaveBeenCalled();
    result.resolver.dispose();
  });

  it('rejects declared oversized responses before reading the body', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', {
      status: 200,
      headers: { 'content-length': String(MAX_INPUT_BYTES + 1) },
    })));
    await expect(loadUrl('https://example.test/huge.kmz')).rejects.toThrow(/exceeds/);
  });

  it('explains browser network and CORS failures', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(loadUrl('https://example.test/map.kml')).rejects.toThrow(/CORS/);
  });
});
