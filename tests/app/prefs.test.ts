import { beforeEach, describe, expect, it } from 'vitest';
import { clampSidebarWidth, loadPrefs, savePrefs } from '../../src/app/prefs.ts';

describe('prefs', () => {
  beforeEach(() => localStorage.clear());

  it('returns defaults when nothing is stored', () => {
    const p = loadPrefs();
    expect(p.labels).toBe(true);
    expect(p.cluster).toBe(false);
    expect(typeof p.baseLayerId).toBe('string');
    expect(p.theme).toBe('light');
    expect(p.sidebarWidth).toBe(340);
    expect(p.sidebarCollapsed).toBe(false);
  });

  it('round-trips saved prefs', () => {
    savePrefs({ baseLayerId: 'osm', labels: false, cluster: true, theme: 'dark', sidebarWidth: 400, sidebarCollapsed: true });
    const p = loadPrefs();
    expect(p).toEqual({ baseLayerId: 'osm', labels: false, cluster: true, theme: 'dark', sidebarWidth: 400, sidebarCollapsed: true });
  });

  it('migrates old preferences and clamps sidebar width', () => {
    localStorage.setItem('kmz-viewer:prefs', JSON.stringify({ baseLayerId: 'osm', labels: false, cluster: true, sidebarWidth: 9999 }));
    const p = loadPrefs();
    expect(p.theme).toBe('light');
    expect(p.sidebarWidth).toBe(520);
    expect(clampSidebarWidth(10)).toBe(280);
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
