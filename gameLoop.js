/**
 * Fixed/variable timestep game loop with rolling FPS and frame-time telemetry.
 * Uses performance.now() directly (avoids deprecated THREE.Clock).
 */
export class GameLoop {
  /**
   * @param {Object} options
   * @param {(dt: number, elapsed: number) => void} options.onUpdate Variable-dt update callback
   * @param {(fixedDt: number, elapsed: number) => void} [options.onFixedUpdate] Optional fixed-step callback
   * @param {(dt: number, elapsed: number) => void} options.onRender Render callback
   * @param {number} [options.fixedStep=1/60] Fixed simulation step in seconds
   * @param {number} [options.maxDelta=0.1] Maximum clamped frame delta in seconds
   */
  constructor({
    onUpdate,
    onFixedUpdate = null,
    onRender,
    fixedStep = 1 / 60,
    maxDelta = 0.1,
  }) {
    this.onUpdate = onUpdate;
    this.onFixedUpdate = onFixedUpdate;
    this.onRender = onRender;
    this.fixedStep = fixedStep;
    this.maxDelta = maxDelta;

    this._rafId = 0;
    this._running = false;
    this._paused = false;
    this._lastTime = 0;
    this._elapsed = 0;
    this._accumulator = 0;

    // Rolling FPS & frame time tracker
    this._frameCount = 0;
    this._fpsSampleTime = 0;
    this.fps = 60;
    this.frameTimeMs = 16.67;
    this.smoothedFrameTimeMs = 16.67;
    this._fpsListeners = new Set();

    this._tick = this._tick.bind(this);
  }

  get running() {
    return this._running;
  }

  get paused() {
    return this._paused;
  }

  get elapsed() {
    return this._elapsed;
  }

  onFpsUpdate(callback) {
    this._fpsListeners.add(callback);
    return () => this._fpsListeners.delete(callback);
  }

  start() {
    if (this._running) return;
    this._running = true;
    this._lastTime = performance.now();
    this._rafId = requestAnimationFrame(this._tick);
  }

  stop() {
    if (!this._running) return;
    this._running = false;
    cancelAnimationFrame(this._rafId);
    this._rafId = 0;
  }

  setPaused(paused) {
    this._paused = Boolean(paused);
    if (!this._paused) {
      this._lastTime = performance.now();
    }
  }

  _tick(now) {
    if (!this._running) return;
    this._rafId = requestAnimationFrame(this._tick);

    const rawMs = now - this._lastTime;
    this._lastTime = now;

    if (rawMs <= 0) return;

    const dt = Math.min(rawMs * 0.001, this.maxDelta);
    this.frameTimeMs = rawMs;
    this.smoothedFrameTimeMs += (rawMs - this.smoothedFrameTimeMs) * 0.1;

    this._frameCount += 1;
    this._fpsSampleTime += rawMs;
    if (this._fpsSampleTime >= 350) {
      this.fps = Math.round((this._frameCount * 1000) / this._fpsSampleTime);
      this._frameCount = 0;
      this._fpsSampleTime = 0;
      for (const listener of this._fpsListeners) {
        listener(this.fps, this.smoothedFrameTimeMs);
      }
    }

    if (!this._paused) {
      this._elapsed += dt;

      if (this.onFixedUpdate) {
        this._accumulator += dt;
        const maxSteps = 5;
        let steps = 0;
        while (this._accumulator >= this.fixedStep && steps < maxSteps) {
          this.onFixedUpdate(this.fixedStep, this._elapsed);
          this._accumulator -= this.fixedStep;
          steps += 1;
        }
        if (steps === maxSteps) {
          this._accumulator = 0;
        }
      }

      if (this.onUpdate) {
        this.onUpdate(dt, this._elapsed);
      }
    }

    if (this.onRender) {
      this.onRender(dt, this._elapsed);
    }
  }

  dispose() {
    this.stop();
    this._fpsListeners.clear();
  }
}
