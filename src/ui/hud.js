import { QUALITY_ORDER, QUALITY_PRESETS } from '../render/qualityTiers.js';
import { WEATHER_ORDER, WEATHER_MODES } from '../world/weather.js';
import { DRAGON_STATES } from '../dragons/dragonAnimator.js';

const STATE_LABELS = {
  hover: 'Hover',
  cruise: 'Cruise',
  roar: 'Roar',
  breath: 'Breath',
  flare: 'Flare',
};

function injectStyles() {
  if (document.getElementById('wyrmhold-hud-styles')) return;
  const style = document.createElement('style');
  style.id = 'wyrmhold-hud-styles';
  style.textContent = `
    .wh-hud {
      position: fixed;
      inset: 0;
      pointer-events: none;
      font-family: var(--font, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
      color: var(--text, #f3ece4);
      font-size: 12px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 10px;
    }
    .wh-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
      flex-wrap: wrap;
    }
    .wh-row-bottom {
      align-items: flex-end;
    }
    .wh-panel {
      pointer-events: auto;
      background: var(--panel, rgba(14, 11, 10, 0.72));
      border: 1px solid var(--border, rgba(255, 168, 92, 0.22));
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border-radius: 11px;
      padding: 9px 12px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
    }
    .wh-brand {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 6px;
    }
    .wh-brand-title {
      font-weight: 700;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      font-size: 12px;
      color: #fff2e0;
    }
    .wh-brand-tag {
      font-size: 10px;
      padding: 1px 6px;
      border-radius: 999px;
      background: rgba(240, 106, 36, 0.2);
      border: 1px solid rgba(240, 106, 36, 0.45);
      color: #f5c06b;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    .wh-stats {
      display: grid;
      grid-template-columns: auto auto;
      gap: 3px 12px;
      font-family: var(--mono, monospace);
      font-size: 11px;
      color: var(--muted, #b0a294);
    }
    .wh-stats strong {
      color: #f6ede2;
      font-weight: 600;
      text-align: right;
    }
    .wh-fps-good { color: #8ef0a8 !important; }
    .wh-fps-mid { color: #f5c06b !important; }
    .wh-fps-low { color: #ff7c6a !important; }

    .wh-controls-top {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 248px;
      max-width: min(320px, 92vw);
    }
    .wh-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .wh-field-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 11px;
      color: var(--muted, #b0a294);
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .wh-field-head strong {
      color: #f5c06b;
      font-family: var(--mono, monospace);
      font-weight: 600;
    }
    .wh-btn-row {
      display: flex;
      gap: 4px;
      flex-wrap: wrap;
    }
    .wh-btn {
      pointer-events: auto;
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid rgba(255, 255, 255, 0.12);
      color: var(--text, #f3ece4);
      padding: 5px 9px;
      border-radius: 7px;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }
    .wh-btn:hover {
      background: rgba(240, 106, 36, 0.18);
      border-color: var(--border-hover, rgba(255, 180, 108, 0.55));
    }
    .wh-btn.active {
      background: rgba(240, 106, 36, 0.34);
      border-color: rgba(255, 180, 108, 0.8);
      color: #fff5e8;
      box-shadow: 0 0 12px rgba(240, 106, 36, 0.25);
    }
    .wh-btn-sm {
      padding: 3px 7px;
      font-size: 10px;
    }
    .wh-slider {
      -webkit-appearance: none;
      appearance: none;
      width: 100%;
      height: 4px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.14);
      outline: none;
      cursor: pointer;
    }
    .wh-slider::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 13px;
      height: 13px;
      border-radius: 50%;
      background: #f06a24;
      border: 2px solid #ffd89a;
      box-shadow: 0 0 8px rgba(240, 106, 36, 0.65);
    }
    .wh-inline-flex {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .wh-checkbox-label {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11px;
      color: var(--muted, #b0a294);
      cursor: pointer;
    }
    .wh-checkbox-label input {
      accent-color: #f06a24;
      cursor: pointer;
    }
    .wh-center-bar {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      justify-content: center;
      margin: 0 auto;
    }
    .wh-divider {
      width: 1px;
      height: 20px;
      background: rgba(255, 255, 255, 0.14);
      margin: 0 2px;
    }
    .wh-guide {
      max-width: 270px;
      font-size: 11px;
      line-height: 1.48;
      color: var(--muted, #b0a294);
    }
    .wh-guide-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      cursor: pointer;
      color: #f3ece4;
      font-weight: 600;
      font-size: 11px;
      letter-spacing: 0.05em;
      text-transform: uppercase;
    }
    .wh-guide-body {
      margin-top: 7px;
      border-top: 1px solid rgba(255, 255, 255, 0.1);
      padding-top: 7px;
    }
    .wh-guide-body.collapsed {
      display: none;
    }
    .wh-kbd {
      display: inline-block;
      padding: 1px 4px;
      border-radius: 4px;
      background: rgba(255, 255, 255, 0.09);
      border: 1px solid rgba(255, 255, 255, 0.18);
      color: #f5dfc5;
      font-family: var(--mono, monospace);
      font-size: 10px;
    }
    .wh-settings-drawer {
      margin-top: 6px;
      padding-top: 7px;
      border-top: 1px solid rgba(255, 255, 255, 0.1);
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    .wh-settings-drawer.hidden {
      display: none;
    }
    @media (max-width: 720px) {
      .wh-hud { padding: 8px; }
      .wh-controls-top { min-width: 210px; }
      .wh-guide { max-width: 200px; }
    }
  `;
  document.head.appendChild(style);
}

export class HudUI {
  /**
   * @param {HTMLElement} rootEl
   * @param {Object} handlers
   */
  constructor(rootEl, handlers) {
    this.rootEl = rootEl;
    this.handlers = handlers;
    this._controlsCollapsed = true;
    this._settingsOpen = false;

    injectStyles();
    this._buildDom();
  }

  _buildDom() {
    this.rootEl.innerHTML = `
      <div class="wh-hud">
        <div class="wh-row">
          <!-- Top-Left Telemetry -->
          <div class="wh-panel">
            <div class="wh-brand">
              <span class="wh-brand-title">Wyrmhold</span>
              <span class="wh-brand-tag">Phase 1</span>
            </div>
            <div class="wh-stats">
              <span>FPS</span><strong id="wh-fps" class="wh-fps-good">60 (16.7 ms)</strong>
              <span>Quality</span><strong id="wh-tier">High</strong>
              <span>DRS Res</span><strong id="wh-res">1280 &times; 720</strong>
              <span>Camera</span><strong id="wh-cam-mode">Orbit</strong>
              <span>Chunks</span><strong id="wh-chunks">0</strong>
            </div>
          </div>

          <!-- Top-Right Environment & Settings -->
          <div class="wh-panel wh-controls-top">
            <div class="wh-field">
              <div class="wh-field-head">
                <span>Time of Day</span>
                <div class="wh-inline-flex">
                  <strong id="wh-clock">17:36</strong>
                  <button class="wh-btn wh-btn-sm" id="wh-time-pause" type="button">Pause</button>
                </div>
              </div>
              <input class="wh-slider" id="wh-time-slider" type="range" min="0" max="24" step="0.05" value="17.6" />
            </div>

            <div class="wh-field">
              <div class="wh-field-head"><span>Weather</span></div>
              <div class="wh-btn-row" id="wh-weather-btns">
                ${WEATHER_ORDER.map(
                  (id) =>
                    `<button class="wh-btn wh-btn-sm" data-weather="${id}" type="button">${WEATHER_MODES[id].label}</button>`
                ).join('')}
              </div>
            </div>

            <div class="wh-field">
              <div class="wh-field-head">
                <span>Quality</span>
                <div class="wh-inline-flex">
                  <label class="wh-checkbox-label">
                    <input type="checkbox" id="wh-auto-drs" checked />
                    Auto-DRS
                  </label>
                  <button class="wh-btn wh-btn-sm" id="wh-settings-toggle" type="button">Tune</button>
                </div>
              </div>
              <div class="wh-btn-row" id="wh-quality-btns">
                ${QUALITY_ORDER.map(
                  (id) =>
                    `<button class="wh-btn wh-btn-sm" data-quality="${id}" type="button">${QUALITY_PRESETS[id].label}</button>`
                ).join('')}
              </div>
            </div>

            <div class="wh-settings-drawer hidden" id="wh-settings-drawer">
              <div class="wh-field">
                <div class="wh-field-head"><span>FOV</span><strong id="wh-fov-val">62&deg;</strong></div>
                <input class="wh-slider" id="wh-fov-slider" type="range" min="45" max="100" step="1" value="62" />
              </div>
              <div class="wh-field">
                <div class="wh-field-head"><span>Look Sens</span><strong id="wh-sens-val">1.0&times;</strong></div>
                <input class="wh-slider" id="wh-sens-slider" type="range" min="0.2" max="3.0" step="0.1" value="1.0" />
              </div>
              <div class="wh-inline-flex" style="justify-content: space-between;">
                <label class="wh-checkbox-label">
                  <input type="checkbox" id="wh-invert-y" />
                  Invert Y
                </label>
                <button class="wh-btn wh-btn-sm" id="wh-reset-cam" type="button">Reset View</button>
              </div>
            </div>
          </div>
        </div>

        <div class="wh-row wh-row-bottom">
          <!-- Bottom-Left Collapsible Controls Guide -->
          <div class="wh-panel wh-guide">
            <div class="wh-guide-head" id="wh-guide-toggle">
              <span>Controls Guide (H)</span>
              <span id="wh-guide-caret">+</span>
            </div>
            <div class="wh-guide-body collapsed" id="wh-guide-body">
              <div><span class="wh-kbd">W</span><span class="wh-kbd">A</span><span class="wh-kbd">S</span><span class="wh-kbd">D</span> Move &middot; <span class="wh-kbd">Q</span>/<span class="wh-kbd">E</span> Down/Up &middot; <span class="wh-kbd">Shift</span> Sprint</div>
              <div><span class="wh-kbd">Drag</span> or <span class="wh-kbd">L</span> Pointer-Lock Look &middot; <span class="wh-kbd">Wheel</span> Zoom</div>
              <div><span class="wh-kbd">C</span> Orbit/Free Cam &middot; <span class="wh-kbd">R</span> Reset &middot; <span class="wh-kbd">P</span> Pause Time</div>
              <div><span class="wh-kbd">1</span>&ndash;<span class="wh-kbd">5</span> Dragon States (Hover/Cruise/Roar/Breath/Flare)</div>
              <div id="wh-touch-hint" style="margin-top:4px; color:#d8b58c;"></div>
              <div id="wh-gp-status" style="margin-top:2px; color:#8ef0a8;"></div>
            </div>
          </div>

          <!-- Bottom-Center Dragon States & Camera Toggle -->
          <div class="wh-panel wh-center-bar">
            ${DRAGON_STATES.map(
              (id) =>
                `<button class="wh-btn" data-dragon-state="${id}" type="button">${STATE_LABELS[id]}</button>`
            ).join('')}
            <div class="wh-divider"></div>
            <button class="wh-btn" id="wh-cam-toggle" type="button">Orbit Cam</button>
          </div>

          <div style="width: 12px;"></div>
        </div>
      </div>
    `;

    this.el = {
      fps: this.rootEl.querySelector('#wh-fps'),
      tier: this.rootEl.querySelector('#wh-tier'),
      res: this.rootEl.querySelector('#wh-res'),
      camMode: this.rootEl.querySelector('#wh-cam-mode'),
      chunks: this.rootEl.querySelector('#wh-chunks'),
      clock: this.rootEl.querySelector('#wh-clock'),
      timePause: this.rootEl.querySelector('#wh-time-pause'),
      timeSlider: this.rootEl.querySelector('#wh-time-slider'),
      autoDrs: this.rootEl.querySelector('#wh-auto-drs'),
      settingsToggle: this.rootEl.querySelector('#wh-settings-toggle'),
      settingsDrawer: this.rootEl.querySelector('#wh-settings-drawer'),
      fovVal: this.rootEl.querySelector('#wh-fov-val'),
      fovSlider: this.rootEl.querySelector('#wh-fov-slider'),
      sensVal: this.rootEl.querySelector('#wh-sens-val'),
      sensSlider: this.rootEl.querySelector('#wh-sens-slider'),
      invertY: this.rootEl.querySelector('#wh-invert-y'),
      resetCam: this.rootEl.querySelector('#wh-reset-cam'),
      camToggle: this.rootEl.querySelector('#wh-cam-toggle'),
      guideToggle: this.rootEl.querySelector('#wh-guide-toggle'),
      guideBody: this.rootEl.querySelector('#wh-guide-body'),
      guideCaret: this.rootEl.querySelector('#wh-guide-caret'),
      touchHint: this.rootEl.querySelector('#wh-touch-hint'),
      gpStatus: this.rootEl.querySelector('#wh-gp-status'),
    };

    this._bindEvents();
  }

  _bindEvents() {
    this.el.timeSlider.addEventListener('input', (e) => {
      this.handlers.onTimeScrub?.(parseFloat(e.target.value));
    });

    this.el.timePause.addEventListener('click', () => {
      this.handlers.onTimePauseToggle?.();
    });

    this.rootEl.querySelectorAll('[data-weather]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onWeatherChange?.(btn.dataset.weather);
      });
    });

    this.rootEl.querySelectorAll('[data-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onQualityChange?.(btn.dataset.quality);
      });
    });

    this.el.autoDrs.addEventListener('change', (e) => {
      this.handlers.onAutoDrsToggle?.(e.target.checked);
    });

    this.el.settingsToggle.addEventListener('click', () => {
      this._settingsOpen = !this._settingsOpen;
      this.el.settingsDrawer.classList.toggle('hidden', !this._settingsOpen);
      this.el.settingsToggle.classList.toggle('active', this._settingsOpen);
    });

    this.el.fovSlider.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      this.el.fovVal.textContent = `${v}°`;
      this.handlers.onFovChange?.(v);
    });

    this.el.sensSlider.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      this.el.sensVal.textContent = `${v.toFixed(1)}×`;
      this.handlers.onSensChange?.(v);
    });

    this.el.invertY.addEventListener('change', (e) => {
      this.handlers.onInvertYChange?.(e.target.checked);
    });

    this.el.resetCam.addEventListener('click', () => {
      this.handlers.onResetCamera?.();
    });

    this.rootEl.querySelectorAll('[data-dragon-state]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onDragonStateChange?.(btn.dataset.dragonState);
      });
    });

    this.el.camToggle.addEventListener('click', () => {
      this.handlers.onCameraModeToggle?.();
    });

    this.el.guideToggle.addEventListener('click', () => {
      this.toggleControlsGuide();
    });
  }

  toggleControlsGuide() {
    this._controlsCollapsed = !this._controlsCollapsed;
    this.el.guideBody.classList.toggle('collapsed', this._controlsCollapsed);
    this.el.guideCaret.textContent = this._controlsCollapsed ? '+' : '−';
  }

  syncState({
    qualityTier,
    autoDRS,
    fov,
    mouseSensitivity,
    invertY,
    weather,
    dragonState,
    cameraMode,
    timePaused,
    timeOfDay,
    hasTouch,
    gamepadConnected,
    gamepadName,
  }) {
    if (qualityTier) {
      this.el.tier.textContent = QUALITY_PRESETS[qualityTier]?.label || qualityTier;
      this.rootEl.querySelectorAll('[data-quality]').forEach((b) => {
        b.classList.toggle('active', b.dataset.quality === qualityTier);
      });
    }
    if (typeof autoDRS === 'boolean') {
      this.el.autoDrs.checked = autoDRS;
    }
    if (typeof fov === 'number') {
      this.el.fovSlider.value = String(fov);
      this.el.fovVal.textContent = `${fov}°`;
    }
    if (typeof mouseSensitivity === 'number') {
      this.el.sensSlider.value = String(mouseSensitivity);
      this.el.sensVal.textContent = `${mouseSensitivity.toFixed(1)}×`;
    }
    if (typeof invertY === 'boolean') {
      this.el.invertY.checked = invertY;
    }
    if (weather) {
      this.rootEl.querySelectorAll('[data-weather]').forEach((b) => {
        b.classList.toggle('active', b.dataset.weather === weather);
      });
    }
    if (dragonState) {
      this.rootEl.querySelectorAll('[data-dragon-state]').forEach((b) => {
        b.classList.toggle('active', b.dataset.dragonState === dragonState);
      });
    }
    if (cameraMode) {
      const label = cameraMode === 'orbit' ? 'Orbit Cam' : 'Free Cam';
      this.el.camMode.textContent = cameraMode === 'orbit' ? 'Orbit' : 'Free';
      this.el.camToggle.textContent = label;
      this.el.camToggle.classList.toggle('active', cameraMode === 'free');
    }
    if (typeof timePaused === 'boolean') {
      this.el.timePause.textContent = timePaused ? 'Resume' : 'Pause';
      this.el.timePause.classList.toggle('active', timePaused);
    }
    if (typeof timeOfDay === 'number') {
      this.el.timeSlider.value = timeOfDay.toFixed(2);
    }
    if (typeof hasTouch === 'boolean') {
      this.el.touchHint.textContent = hasTouch
        ? 'Touch detected: swipe viewport to look around.'
        : '';
    }
    if (typeof gamepadConnected === 'boolean') {
      this.el.gpStatus.textContent = gamepadConnected
        ? `Gamepad active: ${gamepadName || 'Controller'} (Sticks + LT/RT)`
        : '';
    }
  }

  updateTelemetry({ fps, frameTimeMs, renderWidth, renderHeight, clockText, timeOfDay, chunkCount }) {
    const cls = fps >= 54 ? 'wh-fps-good' : fps >= 35 ? 'wh-fps-mid' : 'wh-fps-low';
    this.el.fps.className = cls;
    this.el.fps.textContent = `${fps} (${frameTimeMs.toFixed(1)} ms)`;
    this.el.res.textContent = `${renderWidth} × ${renderHeight}`;
    this.el.chunks.textContent = String(chunkCount);
    if (clockText) {
      this.el.clock.textContent = clockText;
    }
    if (typeof timeOfDay === 'number' && document.activeElement !== this.el.timeSlider) {
      this.el.timeSlider.value = timeOfDay.toFixed(2);
    }
  }
}
