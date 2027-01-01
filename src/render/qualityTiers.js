/**
 * Quality tier presets (Low / Medium / High / Ultra) and Dynamic Resolution Scaling (DRS)
 * targeting ~60 fps up to 3840x2160 (4K).
 */
export const MAX_RENDER_WIDTH = 3840;
export const MAX_RENDER_HEIGHT = 2160;

export const QUALITY_PRESETS = {
  low: {
    id: 'low',
    label: 'Low',
    maxPixelRatio: 0.75,
    minScale: 0.5,
    shadowMapSize: 1024,
    farShadowMapSize: 512,
    shadowsEnabled: true,
    bloomEnabled: false,
    bloomStrength: 0.0,
    smaaEnabled: false,
    chunkViewRadius: 3,
    particleMultiplier: 0.35,
    envResolution: 128,
    terrainSegments: 24,
    textureScale: 1,       // procedural texture resolution multiplier (256 x N)
    aoEnabled: false,
    aoSamples: 8,
    filmGrain: 0.0,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    maxPixelRatio: 1.0,
    minScale: 0.65,
    shadowMapSize: 2048,
    farShadowMapSize: 1024,
    shadowsEnabled: true,
    bloomEnabled: true,
    bloomStrength: 0.28,
    smaaEnabled: false,
    chunkViewRadius: 4,
    particleMultiplier: 0.65,
    envResolution: 256,
    terrainSegments: 32,
    textureScale: 2,       // procedural texture resolution multiplier (256 x N)
    aoEnabled: false,
    aoSamples: 8,
    filmGrain: 0.012,
  },
  high: {
    id: 'high',
    label: 'High',
    maxPixelRatio: 1.5,
    minScale: 0.72,
    shadowMapSize: 2048,
    farShadowMapSize: 1024,
    shadowsEnabled: true,
    bloomEnabled: true,
    bloomStrength: 0.36,
    smaaEnabled: true,
    chunkViewRadius: 5,
    particleMultiplier: 1.0,
    envResolution: 256,
    terrainSegments: 40,
    textureScale: 2,       // procedural texture resolution multiplier (256 x N)
    aoEnabled: true,
    aoSamples: 12,
    filmGrain: 0.02,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra',
    maxPixelRatio: 2.0,
    minScale: 0.8,
    shadowMapSize: 4096,
    farShadowMapSize: 2048,
    shadowsEnabled: true,
    bloomEnabled: true,
    bloomStrength: 0.42,
    smaaEnabled: true,
    chunkViewRadius: 6,
    particleMultiplier: 1.35,
    envResolution: 512,
    terrainSegments: 48,
    textureScale: 4,       // procedural texture resolution multiplier (256 x N)
    aoEnabled: true,
    aoSamples: 16,
    filmGrain: 0.026,
  },
};

export const QUALITY_ORDER = ['low', 'medium', 'high', 'ultra'];

export function getQualityPreset(tierId) {
  return QUALITY_PRESETS[tierId] || QUALITY_PRESETS.high;
}

/**
 * Dynamic Resolution Scaling controller with hysteresis to avoid resolution thrashing.
 */
export class DynamicResolutionController {
  constructor(preset = QUALITY_PRESETS.high, targetFps = 60) {
    this.preset = preset;
    this.targetFps = targetFps;
    this.enabled = true;
    this.scale = 1.0;

    this._avgFrameMs = 16.67;
    this._cooldown = 0;
    this.renderWidth = 1280;
    this.renderHeight = 720;
  }

  setPreset(preset) {
    this.preset = preset;
    this.scale = Math.max(this.preset.minScale, Math.min(1.0, this.scale));
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.scale = 1.0;
    }
  }

  setTargetFps(targetFps) {
    this.targetFps = Math.max(30, Math.min(120, targetFps));
  }

  /**
   * Compute capped pixel ratio respecting quality tier, DRS scale, and 3840x2160 ceiling.
   * @param {number} cssWidth
   * @param {number} cssHeight
   * @param {number} devicePixelRatio
   */
  computeEffectivePixelRatio(cssWidth, cssHeight, devicePixelRatio = window.devicePixelRatio || 1) {
    const baseRatio = Math.min(devicePixelRatio, this.preset.maxPixelRatio);
    let ratio = baseRatio * (this.enabled ? this.scale : 1.0);

    // Enforce 4K (3840x2160) maximum internal resolution ceiling
    const safeW = Math.max(1, cssWidth);
    const safeH = Math.max(1, cssHeight);
    const maxWScale = MAX_RENDER_WIDTH / safeW;
    const maxHScale = MAX_RENDER_HEIGHT / safeH;
    ratio = Math.min(ratio, maxWScale, maxHScale);
    ratio = Math.max(0.4, ratio);

    this.renderWidth = Math.round(safeW * ratio);
    this.renderHeight = Math.round(safeH * ratio);
    return ratio;
  }

  /**
   * Feed frame time (ms) and return true if the scale changed enough to resize render targets.
   * @param {number} frameMs
   * @param {number} dt
   */
  update(frameMs, dt) {
    if (!this.enabled) return false;

    this._avgFrameMs += (frameMs - this._avgFrameMs) * Math.min(1, dt * 3.5);
    this._cooldown -= dt;
    if (this._cooldown > 0) return false;

    const targetMs = 1000 / this.targetFps;
    const prevScale = this.scale;

    if (this._avgFrameMs > targetMs * 1.18) {
      // Drop resolution faster when falling noticeably behind target fps
      this.scale = Math.max(this.preset.minScale, this.scale - 0.08);
      this._cooldown = 0.55;
    } else if (this._avgFrameMs < targetMs * 0.82 && this.scale < 1.0) {
      // Recover slowly once headroom is sustained
      this.scale = Math.min(1.0, this.scale + 0.04);
      this._cooldown = 0.9;
    }

    return Math.abs(this.scale - prevScale) >= 0.015;
  }
}
