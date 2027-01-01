import { DEFAULT_SETTINGS } from './settings.js';

const STORAGE_KEY = 'wyrmhold.save';
export const CURRENT_SCHEMA_VERSION = 1;

/** @type {Map<number, (data: any) => any>} */
const migrations = new Map();

/**
 * Register a schema migration function that upgrades save data from `fromVersion` to `fromVersion + 1`.
 * Ready for Phase 2+ dragon roster, progression, and region discovery state.
 * @param {number} fromVersion
 * @param {(data: any) => any} migrateFn
 */
export function registerMigration(fromVersion, migrateFn) {
  migrations.set(fromVersion, migrateFn);
}

/**
 * Default Phase 1 save payload.
 */
export function createDefaultSave() {
  return {
    version: CURRENT_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    settings: {
      ...DEFAULT_SETTINGS,
      keybinds: { ...DEFAULT_SETTINGS.keybinds },
    },
    world: {
      regionId: 'ashmark',
      timeOfDay: 17.6,
      timePaused: false,
      weather: 'clear',
    },
    camera: {
      mode: 'orbit',
    },
    dragon: {
      activeBreedId: 'cinderwyrm',
      state: 'hover',
    },
    progression: {
      discoveredLandmarks: [],
      ownedBreedIds: ['cinderwyrm'],
    },
  };
}

/**
 * Run registered migrations sequentially until reaching CURRENT_SCHEMA_VERSION.
 * @param {any} raw
 */
export function migrateSave(raw) {
  if (!raw || typeof raw !== 'object') {
    return createDefaultSave();
  }

  let data = { ...raw };
  let version = Number.isInteger(data.version) ? data.version : 0;

  let guard = 0;
  while (version < CURRENT_SCHEMA_VERSION && guard < 32) {
    const fn = migrations.get(version);
    if (fn) {
      data = fn(data);
      version = Number.isInteger(data.version) ? data.version : version + 1;
    } else {
      // Safe fallback merge when no custom migration is registered for an older schema.
      const fallback = createDefaultSave();
      data = {
        ...fallback,
        ...data,
        settings: { ...fallback.settings, ...(data.settings || {}) },
        world: { ...fallback.world, ...(data.world || {}) },
        camera: { ...fallback.camera, ...(data.camera || {}) },
        dragon: { ...fallback.dragon, ...(data.dragon || {}) },
        progression: { ...fallback.progression, ...(data.progression || {}) },
        version: CURRENT_SCHEMA_VERSION,
      };
      version = CURRENT_SCHEMA_VERSION;
    }
    guard += 1;
  }

  return data;
}

export class SaveLoadManager {
  constructor(storageKey = STORAGE_KEY) {
    this.storageKey = storageKey;
    this._saveTimer = null;
  }

  load() {
    try {
      const raw = window.localStorage.getItem(this.storageKey);
      if (!raw) return createDefaultSave();
      const parsed = JSON.parse(raw);
      return migrateSave(parsed);
    } catch {
      return createDefaultSave();
    }
  }

  save(payload) {
    try {
      const data = {
        ...payload,
        version: CURRENT_SCHEMA_VERSION,
        updatedAt: new Date().toISOString(),
      };
      window.localStorage.setItem(this.storageKey, JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  saveDebounced(payload, delayMs = 450) {
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.save(payload);
    }, delayMs);
  }

  exportJson() {
    return JSON.stringify(this.load(), null, 2);
  }

  importJson(jsonText) {
    const parsed = JSON.parse(jsonText);
    const migrated = migrateSave(parsed);
    this.save(migrated);
    return migrated;
  }

  clear() {
    try {
      window.localStorage.removeItem(this.storageKey);
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
  }
}
