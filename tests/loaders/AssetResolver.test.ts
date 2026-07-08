import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AssetResolver } from '../../src/loaders/AssetResolver.ts';

// jsdom does not implement the object-URL APIs; provide minimal stubs.
beforeAll(() => {
  let n = 0;
  if (!('createObjectURL' in URL)) {
    (URL as unknown as { createObjectURL: () => string }).createObjectURL = () =>
      `blob:mock/${n++}`;
  }
  if (!('revokeObjectURL' in URL)) {
    (URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = () => {};
  }
});

describe('AssetResolver', () => {
  it('passes absolute URLs through unchanged', () => {
    const r = new AssetResolver();
    expect(r.resolve('https://example.com/a.png')).toBe('https://example.com/a.png');
    expect(r.resolve('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
  });

  it('returns the original href when the asset is missing', () => {
    const r = new AssetResolver(new Map());
    expect(r.resolve('files/missing.png')).toBe('files/missing.png');
  });

  it('creates and caches a blob URL for an archived asset', () => {
    const entries = new Map([['files/pin.png', new Uint8Array([1, 2, 3])]]);
    const r = new AssetResolver(entries);
    const url1 = r.resolve('files/pin.png');
    const url2 = r.resolve('files/pin.png');
    expect(url1).toMatch(/^blob:/);
    expect(url1).toBe(url2); // cached
  });

  it('revokes every issued URL on dispose', () => {
    const spy = vi.spyOn(URL, 'revokeObjectURL');
    const entries = new Map([['a.png', new Uint8Array([1])]]);
    const r = new AssetResolver(entries);
    const url = r.resolve('a.png');
    r.dispose();
    expect(spy).toHaveBeenCalledWith(url);
    spy.mockRestore();
  });
});
