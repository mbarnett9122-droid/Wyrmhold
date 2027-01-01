/**
 * Unified input handler supporting keyboard, pointer-lock & click-drag mouse look,
 * scroll wheel zoom, touch drag hints, and Gamepad API sticks/triggers.
 */
export class InputManager {
  /**
   * @param {HTMLElement} domElement Canvas or interactive surface
   * @param {import('./settings.js').SettingsManager} settings
   */
  constructor(domElement, settings) {
    this.domElement = domElement;
    this.settings = settings;

    this.keys = new Set();
    this.isPointerLocked = false;
    this.isDragging = false;
    this.dragButton = -1;
    this.lastMouseX = 0;
    this.lastMouseY = 0;

    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.wheelDelta = 0;

    this.hasTouch =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0);
    this._activeTouchId = null;
    this._touchLastX = 0;
    this._touchLastY = 0;

    this.gamepadConnected = false;
    this.gamepadName = '';
    this._gpPrevButtons = [];
    this._actionCallbacks = new Map();

    // Pre-allocated movement state returned by getMoveVector()
    this._move = { x: 0, y: 0, z: 0, sprint: false };

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onBlur = this._onBlur.bind(this);
    this._onMouseDown = this._onMouseDown.bind(this);
    this._onMouseUp = this._onMouseUp.bind(this);
    this._onMouseMove = this._onMouseMove.bind(this);
    this._onWheel = this._onWheel.bind(this);
    this._onPointerLockChange = this._onPointerLockChange.bind(this);
    this._onContextMenu = this._onContextMenu.bind(this);
    this._onTouchStart = this._onTouchStart.bind(this);
    this._onTouchMove = this._onTouchMove.bind(this);
    this._onTouchEnd = this._onTouchEnd.bind(this);
    this._onGamepadConnected = this._onGamepadConnected.bind(this);
    this._onGamepadDisconnected = this._onGamepadDisconnected.bind(this);

    this._bindEvents();
  }

  _bindEvents() {
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('gamepadconnected', this._onGamepadConnected);
    window.addEventListener('gamepaddisconnected', this._onGamepadDisconnected);

    document.addEventListener('pointerlockchange', this._onPointerLockChange);

    this.domElement.addEventListener('mousedown', this._onMouseDown);
    this.domElement.addEventListener('wheel', this._onWheel, { passive: false });
    this.domElement.addEventListener('contextmenu', this._onContextMenu);
    this.domElement.addEventListener('touchstart', this._onTouchStart, { passive: false });
    this.domElement.addEventListener('touchmove', this._onTouchMove, { passive: false });
    this.domElement.addEventListener('touchend', this._onTouchEnd);
    this.domElement.addEventListener('touchcancel', this._onTouchEnd);
  }

  onAction(actionName, callback) {
    if (!this._actionCallbacks.has(actionName)) {
      this._actionCallbacks.set(actionName, new Set());
    }
    this._actionCallbacks.get(actionName).add(callback);
    return () => this._actionCallbacks.get(actionName)?.delete(callback);
  }

  _emitAction(actionName) {
    const cbs = this._actionCallbacks.get(actionName);
    if (!cbs) return;
    for (const cb of cbs) cb();
  }

  requestPointerLock() {
    if (document.pointerLockElement !== this.domElement && this.domElement.requestPointerLock) {
      try {
        this.domElement.requestPointerLock();
      } catch {
        // Pointer lock may be unavailable in restricted contexts; drag fallback stays active.
      }
    }
  }

  exitPointerLock() {
    if (document.pointerLockElement && document.exitPointerLock) {
      document.exitPointerLock();
    }
  }

  _isTypingTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  _onKeyDown(event) {
    if (this._isTypingTarget(event.target)) return;
    const code = event.code;
    const isRepeat = event.repeat;
    this.keys.add(code);

    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      event.preventDefault();
    }

    if (!isRepeat) {
      const binds = this.settings.get('keybinds');
      if (code === binds.toggleCamera) this._emitAction('toggleCamera');
      if (code === binds.resetCamera) this._emitAction('resetCamera');
      if (code === binds.pauseTime) this._emitAction('pauseTime');
      if (code === binds.pointerLock) {
        if (this.isPointerLocked) this.exitPointerLock();
        else this.requestPointerLock();
      }
      if (code === 'Digit1') this._emitAction('dragonHover');
      if (code === 'Digit2') this._emitAction('dragonCruise');
      if (code === 'Digit3') this._emitAction('dragonRoar');
      if (code === 'Digit4') this._emitAction('dragonBreath');
      if (code === 'Digit5') this._emitAction('dragonFlare');
      if (code === 'KeyH') this._emitAction('toggleControls');
    }
  }

  _onKeyUp(event) {
    this.keys.delete(event.code);
  }

  _onBlur() {
    this.keys.clear();
    this.isDragging = false;
  }

  _onMouseDown(event) {
    if (event.button === 0 || event.button === 2) {
      this.isDragging = true;
      this.dragButton = event.button;
      this.lastMouseX = event.clientX;
      this.lastMouseY = event.clientY;
    }
  }

  _onMouseUp() {
    this.isDragging = false;
    this.dragButton = -1;
  }

  _onMouseMove(event) {
    const sens = this.settings.get('mouseSensitivity') || 1.0;
    const invertY = this.settings.get('invertY') ? -1 : 1;

    if (this.isPointerLocked) {
      this.lookDeltaX += event.movementX * sens;
      this.lookDeltaY += event.movementY * sens * invertY;
    } else if (this.isDragging) {
      const dx = event.clientX - this.lastMouseX;
      const dy = event.clientY - this.lastMouseY;
      this.lastMouseX = event.clientX;
      this.lastMouseY = event.clientY;
      this.lookDeltaX += dx * sens;
      this.lookDeltaY += dy * sens * invertY;
    }
  }

  _onWheel(event) {
    event.preventDefault();
    this.wheelDelta += Math.sign(event.deltaY) * Math.min(Math.abs(event.deltaY), 120) * 0.015;
  }

  _onPointerLockChange() {
    this.isPointerLocked = document.pointerLockElement === this.domElement;
    if (this.isPointerLocked) {
      this.isDragging = false;
    }
    this._emitAction('pointerLockChanged');
  }

  _onContextMenu(event) {
    event.preventDefault();
  }

  _onTouchStart(event) {
    if (event.touches.length === 1) {
      const t = event.touches[0];
      this._activeTouchId = t.identifier;
      this._touchLastX = t.clientX;
      this._touchLastY = t.clientY;
    }
  }

  _onTouchMove(event) {
    if (this._activeTouchId === null) return;
    for (let i = 0; i < event.touches.length; i++) {
      const t = event.touches[i];
      if (t.identifier === this._activeTouchId) {
        event.preventDefault();
        const sens = (this.settings.get('mouseSensitivity') || 1.0) * 1.4;
        const invertY = this.settings.get('invertY') ? -1 : 1;
        this.lookDeltaX += (t.clientX - this._touchLastX) * sens;
        this.lookDeltaY += (t.clientY - this._touchLastY) * sens * invertY;
        this._touchLastX = t.clientX;
        this._touchLastY = t.clientY;
        break;
      }
    }
  }

  _onTouchEnd() {
    this._activeTouchId = null;
  }

  _onGamepadConnected(event) {
    this.gamepadConnected = true;
    this.gamepadName = event.gamepad.id || 'Gamepad';
    this._emitAction('gamepadChanged');
  }

  _onGamepadDisconnected() {
    this.gamepadConnected = false;
    this.gamepadName = '';
    this._gpPrevButtons = [];
    this._emitAction('gamepadChanged');
  }

  _applyDeadzone(value, deadzone = 0.14) {
    if (Math.abs(value) < deadzone) return 0;
    return (value - Math.sign(value) * deadzone) / (1 - deadzone);
  }

  /**
   * Poll Gamepad API and return movement + look deltas for this frame.
   * Consumes accumulated mouse/wheel deltas.
   * @param {number} dt
   */
  consumeFrameInput(dt) {
    const binds = this.settings.get('keybinds');
    const move = this._move;
    move.x = 0;
    move.y = 0;
    move.z = 0;
    move.sprint = false;

    if (this.keys.has(binds.forward) || this.keys.has('ArrowUp')) move.z += 1;
    if (this.keys.has(binds.backward) || this.keys.has('ArrowDown')) move.z -= 1;
    if (this.keys.has(binds.left) || this.keys.has('ArrowLeft')) move.x -= 1;
    if (this.keys.has(binds.right) || this.keys.has('ArrowRight')) move.x += 1;
    if (this.keys.has(binds.up) || this.keys.has('Space')) move.y += 1;
    if (this.keys.has(binds.down)) move.y -= 1;
    if (this.keys.has(binds.sprint) || this.keys.has('ShiftRight')) move.sprint = true;

    let lookX = this.lookDeltaX;
    let lookY = this.lookDeltaY;
    let wheel = this.wheelDelta;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.wheelDelta = 0;

    // Gamepad polling
    const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = gamepads.find((g) => g && g.connected);
    if (gp) {
      if (!this.gamepadConnected) {
        this.gamepadConnected = true;
        this.gamepadName = gp.id || 'Gamepad';
        this._emitAction('gamepadChanged');
      }

      const lx = this._applyDeadzone(gp.axes[0] || 0);
      const ly = this._applyDeadzone(gp.axes[1] || 0);
      const rx = this._applyDeadzone(gp.axes[2] || 0);
      const ry = this._applyDeadzone(gp.axes[3] || 0);

      move.x += lx;
      move.z -= ly;

      const lt = gp.buttons[6]?.value || 0;
      const rt = gp.buttons[7]?.value || 0;
      move.y += rt - lt;

      if (gp.buttons[4]?.pressed || gp.buttons[10]?.pressed) {
        move.sprint = true;
      }

      const gpLookSpeed = 420 * (this.settings.get('mouseSensitivity') || 1.0);
      const invertY = this.settings.get('invertY') ? -1 : 1;
      lookX += rx * gpLookSpeed * dt;
      lookY += ry * gpLookSpeed * dt * invertY;

      // Edge-triggered buttons
      const wasPressed = (idx) => Boolean(this._gpPrevButtons[idx]);
      const isPressed = (idx) => Boolean(gp.buttons[idx]?.pressed);
      if (isPressed(3) && !wasPressed(3)) this._emitAction('toggleCamera'); // Y / Triangle
      if (isPressed(0) && !wasPressed(0)) this._emitAction('dragonRoar'); // A / Cross
      if (isPressed(1) && !wasPressed(1)) this._emitAction('dragonFlare'); // B / Circle
      if (isPressed(2) && !wasPressed(2)) this._emitAction('dragonBreath'); // X / Square
      if (isPressed(9) && !wasPressed(9)) this._emitAction('pauseTime'); // Start

      this._gpPrevButtons = gp.buttons.map((b) => Boolean(b?.pressed));
    }

    // Clamp horizontal diagonal magnitude
    const horizLen = Math.hypot(move.x, move.z);
    if (horizLen > 1) {
      move.x /= horizLen;
      move.z /= horizLen;
    }
    move.y = Math.max(-1, Math.min(1, move.y));

    return {
      moveX: move.x,
      moveY: move.y,
      moveZ: move.z,
      sprint: move.sprint,
      lookX,
      lookY,
      wheel,
    };
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('gamepadconnected', this._onGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this._onGamepadDisconnected);

    document.removeEventListener('pointerlockchange', this._onPointerLockChange);

    this.domElement.removeEventListener('mousedown', this._onMouseDown);
    this.domElement.removeEventListener('wheel', this._onWheel);
    this.domElement.removeEventListener('contextmenu', this._onContextMenu);
    this.domElement.removeEventListener('touchstart', this._onTouchStart);
    this.domElement.removeEventListener('touchmove', this._onTouchMove);
    this.domElement.removeEventListener('touchend', this._onTouchEnd);
    this.domElement.removeEventListener('touchcancel', this._onTouchEnd);
  }
}
