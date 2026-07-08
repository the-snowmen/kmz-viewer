import { beforeEach, describe, expect, it } from 'vitest';
import { loadPrefs, savePrefs } from '../../src/app/prefs.ts';

describe('prefs', () => {
  beforeEach(() => localStorage.clear());

  it('returns defaults when nothing is stored', () => {
    const p = loadPrefs();
    expect(p.labels).toBe(true);
    expect(p.cluster).toBe(false);
    expect(typeof p.baseLayerId).toBe('string');
  });

  it('round-trips saved prefs', () => {
    savePrefs({ baseLayerId: 'osm', labels: false, cluster: true });
    const p = loadPrefs();
    expect(p).toEqual({ baseLayerId: 'osm', labels: false, cluster: true });
  });

  it('falls back to defaults for missing/invalid fields', () => {
    localStorage.setItem('kmz-viewer:prefs', JSON.stringify({ labels: 'nope' }));
    const p = loadPrefs();
    expect(p.labels).toBe(true); // invalid type ignored
    expect(p.cluster).toBe(false);
  });

  it('tolerates corrupt JSON', () => {
    localStorage.setItem('kmz-viewer:prefs', '{not json');
    expect(() => loadPrefs()).not.toThrow();
    expect(loadPrefs().labels).toBe(true);
  });
});
