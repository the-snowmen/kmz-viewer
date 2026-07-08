import { DEFAULT_BASE_LAYER_ID } from '../render/maplibre/baseLayers.ts';

/** User-interface preferences persisted across sessions. */
export interface Prefs {
  baseLayerId: string;
  labels: boolean;
  cluster: boolean;
}

const STORAGE_KEY = 'kmz-viewer:prefs';

const DEFAULTS: Prefs = {
  baseLayerId: DEFAULT_BASE_LAYER_ID,
  labels: true,
  cluster: false,
};

/** Load persisted prefs, falling back to defaults for anything missing/invalid. */
export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<Prefs>;
    return {
      baseLayerId: typeof parsed.baseLayerId === 'string' ? parsed.baseLayerId : DEFAULTS.baseLayerId,
      labels: typeof parsed.labels === 'boolean' ? parsed.labels : DEFAULTS.labels,
      cluster: typeof parsed.cluster === 'boolean' ? parsed.cluster : DEFAULTS.cluster,
    };
  } catch {
    return { ...DEFAULTS }; // storage disabled or corrupt — use defaults
  }
}

/** Persist prefs, tolerating environments where storage is unavailable. */
export function savePrefs(prefs: Prefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore (private mode / disabled storage) */
  }
}
