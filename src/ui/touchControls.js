/**
 * On-screen touch controls for phones and tablets.
 *   Left stick : X turns the dragon (or strafes the free camera), Y climbs and dives.
 *   Thrust     : hold to fly forward faster.
 *   Brake      : hold to slow down or reverse.
 * Touches anywhere else on the screen still drag the camera (handled by input.js).
 *
 * The returned `state` is read once per frame: x, y in -1..1, thrust in -1..1.
 */
const DEADZONE = 0.12;
const STICK_RADIUS = 46; // px the knob can travel from centre

function applyDeadzone(v) {
  const a = Math.abs(v);
  if (a < DEADZONE) return 0;
  return Math.sign(v) * (a - DEADZONE) / (1 - DEADZONE);
}

const STYLE = `
#wh-touch { position: fixed; inset: 0; pointer-events: none; z-index: 20; }
#wh-touch .wh-stick {
  position: absolute; left: 5vw; bottom: calc(26vh + env(safe-area-inset-bottom, 0px));
  width: 132px; height: 132px; border-radius: 50%;
  background: rgba(20, 14, 12, 0.42); border: 2px solid rgba(255, 170, 110, 0.38);
  pointer-events: auto; touch-action: none; user-select: none;
}
#wh-touch .wh-knob {
  position: absolute; left: 50%; top: 50%; width: 56px; height: 56px;
  margin: -28px 0 0 -28px; border-radius: 50%;
  background: rgba(255, 150, 80, 0.8); box-shadow: 0 0 18px rgba(255, 120, 40, 0.55);
  pointer-events: none;
}
#wh-touch .wh-thrust {
  position: absolute; right: 5vw; bottom: calc(26vh + env(safe-area-inset-bottom, 0px));
  display: flex; flex-direction: column; gap: 14px; pointer-events: auto;
}
#wh-touch .wh-tbtn {
  width: 112px; height: 62px; border-radius: 14px; touch-action: none; user-select: none;
  border: 1.5px solid rgba(255, 170, 110, 0.45); background: rgba(20, 14, 12, 0.55);
  color: #f3e6dc; font: 600 15px/1 system-ui, sans-serif; letter-spacing: 0.04em;
}
#wh-touch .wh-tbtn.on { background: rgba(255, 120, 40, 0.5); }
`;

export function createTouchControls(host = document.body) {
  const state = { x: 0, y: 0, thrust: 0 };
  const isTouch = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    navigator.maxTouchPoints > 0;

  if (!isTouch) {
    return { state, destroy() {} };
  }

  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.appendChild(style);

  const root = document.createElement('div');
  root.id = 'wh-touch';
  root.innerHTML = `
    <div class="wh-stick" id="wh-stick"><div class="wh-knob" id="wh-knob"></div></div>
    <div class="wh-thrust">
      <button type="button" class="wh-tbtn" id="wh-thrust">THRUST</button>
      <button type="button" class="wh-tbtn" id="wh-brake">BRAKE</button>
    </div>`;
  host.appendChild(root);

  const stick = root.querySelector('#wh-stick');
  const knob = root.querySelector('#wh-knob');
  let stickPointer = null;
  let cx = 0;
  let cy = 0;

  const moveKnob = (dx, dy) => {
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  };

  const updateFromPointer = (e) => {
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > STICK_RADIUS) {
      const k = STICK_RADIUS / len;
      dx *= k;
      dy *= k;
    }
    moveKnob(dx, dy);
    state.x = applyDeadzone(dx / STICK_RADIUS);
    state.y = applyDeadzone(-dy / STICK_RADIUS); // screen up means climb
  };

  const releaseStick = (e) => {
    if (e.pointerId !== stickPointer) return;
    stickPointer = null;
    state.x = 0;
    state.y = 0;
    moveKnob(0, 0);
  };

  stick.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    stickPointer = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    const r = stick.getBoundingClientRect();
    cx = r.left + r.width / 2;
    cy = r.top + r.height / 2;
    updateFromPointer(e);
  });
  stick.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickPointer) updateFromPointer(e);
  });
  stick.addEventListener('pointerup', releaseStick);
  stick.addEventListener('pointercancel', releaseStick);

  const bindHold = (el, value) => {
    const press = (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      state.thrust = value;
      el.classList.add('on');
    };
    const release = () => {
      if (state.thrust === value) state.thrust = 0;
      el.classList.remove('on');
    };
    el.addEventListener('pointerdown', press);
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('lostpointercapture', release);
  };
  bindHold(root.querySelector('#wh-thrust'), 1);
  bindHold(root.querySelector('#wh-brake'), -1);

  return {
    state,
    destroy() {
      root.remove();
      style.remove();
    },
  };
}
