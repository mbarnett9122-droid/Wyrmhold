/**
 * User-configurable settings manager for Wyrmhold.
 * Holds FOV, quality tier, auto-DRS toggle, mouse controls, and keybinds.
 */
export const DEFAULT_KEYBINDS = {
  forward: 'KeyW',
  backward: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  up: 'KeyE',
  down: 'KeyQ',
  sprint: 'ShiftLeft',
  toggleCamera: 'KeyC',
  resetCamera: 'KeyR',
  pointerLock: 'KeyL',
  pauseTime: 'KeyP',
};

export const DEFAULT_SETTINGS = {
  fov: 62,
  qualityTier: 'high',
  autoDRS: true,
  targetFps: 60,
  mouseSensitivity: 1.0,
  invertY: false,
  keybinds: { ...DEFAULT_KEYBINDS },
};

export class SettingsManager {
  /**
   * @param {Partial<typeof DEFAULT_SETTINGS>} [initial]
   */
  constructor(initial = {}) {
    this._data = {
      ...DEFAULT_SETTINGS,
      ...initial,
      keybinds: {
        ...DEFAULT_KEYBINDS,
        ...(initial.keybinds || {}),
      },
    };
    this._listeners = new Set();
  }

  get(key) {
    return this._data[key];
  }

  getAll() {
    return {
      ...this._data,
      keybinds: { ...this._data.keybinds },
    };
  }

  set(key, value) {
    if (key === 'fov') {
      value = Math.max(45, Math.min(100, Number(value) || 62));
    } else if (key === 'mouseSensitivity') {
      value = Math.max(0.2, Math.min(3.0, Number(value) || 1.0));
    } else if (key === 'targetFps') {
      value = Math.max(30, Math.min(120, Number(value) || 60));
    }

    const prev = this._data[key];
    this._data[key] = value;
    if (prev !== value) {
      this._notify(key, value);
    }
  }

  setKeybind(action, code) {
    if (!(action in DEFAULT_KEYBINDS)) return;
    this._data.keybinds[action] = code;
    this._notify('keybinds', { ...this._data.keybinds });
  }

  reset() {
    this._data = {
      ...DEFAULT_SETTINGS,
      keybinds: { ...DEFAULT_KEYBINDS },
    };
    this._notify('*', this.getAll());
  }

  onChange(callback) {
    this._listeners.add(callback);
    return () => this._listeners.delete(callback);
  }

  _notify(key, value) {
    for (const cb of this._listeners) {
      cb(key, value, this._data);
    }
  }
}
