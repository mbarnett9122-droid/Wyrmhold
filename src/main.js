import * as THREE from 'three';

import breedsData from './data/breeds.json';
import regionsData from './data/regions.json';

import { GameLoop } from './core/gameLoop.js';
import { InputManager } from './core/input.js';
import { SettingsManager } from './core/settings.js';
import { SaveLoadManager } from './core/saveLoad.js';

import { createRenderer, SplitShadowRig } from './render/renderer.js';
import { ProceduralEnvironment } from './render/environment.js';
import { createMaterialLibrary } from './render/materials.js';
import { PostProcessingPipeline } from './render/postProcessing.js';
import { getQualityPreset, DynamicResolutionController } from './render/qualityTiers.js';

import { AshmarkRegion } from './world/ashmarkRegion.js';
import { DayNightCycle } from './world/dayNight.js';
import { WeatherSystem } from './world/weather.js';

import { createCinderwyrm } from './dragons/cinderwyrm.js';
import { createTouchControls } from './ui/touchControls.js';
import { DragonAnimator } from './dragons/dragonAnimator.js';

import { HudUI } from './ui/hud.js';

const loaderBar = document.getElementById('loader-bar');
const loaderStatus = document.getElementById('loader-status');
const loadingScreen = document.getElementById('loading-screen');
const errorBanner = document.getElementById('error-banner');

function setProgress(pct, text) {
  if (loaderBar) loaderBar.style.width = `${pct}%`;
  if (loaderStatus) loaderStatus.textContent = text;
}

function showError(message) {
  if (!errorBanner) return;
  errorBanner.textContent = message;
  errorBanner.style.display = 'block';
  if (loadingScreen) loadingScreen.classList.add('hidden');
}

function boot() {
  const canvas = document.getElementById('viewport');
  const hudRoot = document.getElementById('hud-root');

  const saveLoad = new SaveLoadManager();
  const saved = saveLoad.load();

  const settings = new SettingsManager(saved.settings);
  const activePreset = getQualityPreset(settings.get('qualityTier'));
  const drs = new DynamicResolutionController(activePreset, settings.get('targetFps'));
  drs.setEnabled(settings.get('autoDRS'));

  setProgress(15, 'Initializing WebGL2 renderer...');
  const renderer = createRenderer(canvas, activePreset);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x16100e);

  const camera = new THREE.PerspectiveCamera(
    settings.get('fov'),
    window.innerWidth / Math.max(1, window.innerHeight),
    0.35,
    4200
  );

  // Build core rendering subsystems
  setProgress(30, 'Generating procedural PBR textures...');
  const matLib = createMaterialLibrary({
    textureScale: activePreset.textureScale,
    maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
  });
  const env = new ProceduralEnvironment(renderer, scene);
  const shadowRig = new SplitShadowRig(scene, activePreset);

  // Load Ashmark region data and Cinderwyrm breed data
  const ashmarkData = regionsData.regions[0];
  const cinderwyrmData = breedsData.breeds[0];

  setProgress(52, 'Sculpting Ashmark volcanic highlands...');
  const world = new AshmarkRegion(scene, matLib, ashmarkData);
  const dayNight = new DayNightCycle(scene, saved.world.timeOfDay ?? ashmarkData.lightingProfile.defaultHour);
  dayNight.setPaused(Boolean(saved.world.timePaused));

  const weather = new WeatherSystem(scene, saved.world.weather || 'clear');
  weather.setParticleMultiplier(activePreset.particleMultiplier);

  // Build the Ashmark Cinderwyrm
  setProgress(74, 'Awakening Ashmark Cinderwyrm...');
  const dragon = createCinderwyrm(matLib, cinderwyrmData);
  const perch = ashmarkData.coordinates.dragonPerch;
  const dragonHome = new THREE.Vector3(perch.x, perch.y, perch.z);
  dragon.root.position.copy(dragonHome);
  dragon.root.rotation.y = 0.25;
dragon.root.rotation.order = 'YXZ'; // yaw first, then pitch and bank in the dragon's own frame
  scene.add(dragon.root);

  const animator = new DragonAnimator(dragon);
  animator.setState(saved.dragon.state || 'hover');

  // Post-processing pipeline
  setProgress(88, 'Compiling post-processing shaders...');
  const post = new PostProcessingPipeline(renderer, scene, camera, activePreset);

  // Input & camera controller
  const input = new InputManager(canvas, settings);

  let cameraMode = saved.camera.mode === 'free' ? 'free' : 'orbit';
  const orbitState = {
    yaw: 0.62,
    pitch: 0.24,
    distance: 31,
    target: dragonHome.clone().add(new THREE.Vector3(0, 1.5, 0)),
  };
  const freeState = {
    position: new THREE.Vector3(24, dragonHome.y + 8, 28),
    yaw: -2.4,
    pitch: -0.15,
  };

  function resetCameraView() {
    orbitState.yaw = 0.62;
    orbitState.pitch = 0.24;
    orbitState.distance = 31;
    freeState.position.set(24, dragonHome.y + 8, 28);
    freeState.yaw = -2.4;
    freeState.pitch = -0.15;
  }

  function persistState() {
    saveLoad.saveDebounced({
      settings: settings.getAll(),
      world: {
        regionId: ashmarkData.id,
        timeOfDay: dayNight.timeOfDay,
        timePaused: dayNight.paused,
        weather: weather.mode,
      },
      camera: { mode: cameraMode },
      dragon: {
        activeBreedId: cinderwyrmData.id,
        state: animator.state,
      },
      progression: saved.progression,
    });
  }

  function applyResolution() {
    const cssW = window.innerWidth;
    const cssH = Math.max(1, window.innerHeight);
    const pr = drs.computeEffectivePixelRatio(cssW, cssH, window.devicePixelRatio || 1);
    camera.aspect = cssW / cssH;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pr);
    renderer.setSize(cssW, cssH, false);
    post.resize(cssW, cssH, pr);
  }

  function applyQualityTier(tierId) {
    const preset = getQualityPreset(tierId);
    settings.set('qualityTier', preset.id);
    drs.setPreset(preset);
    renderer.shadowMap.enabled = preset.shadowsEnabled;
    shadowRig.applyPreset(preset);
    post.applyPreset(preset);
    weather.setParticleMultiplier(preset.particleMultiplier);
    world.updateStreaming(camera.position, preset.chunkViewRadius, preset.terrainSegments);
    applyResolution();
    hud.syncState({ qualityTier: preset.id });
    persistState();
  }

  // Initial sizing & environment bake
  applyResolution();
  dayNight.update(0, 0, weather.overcast, camera.position);
  env.update({
    sunDir: dayNight.sunDir,
    zenithColor: dayNight.zenithColor,
    horizonColor: dayNight.horizonColor,
    sunColor: dayNight.lightColor,
    sunElevation: dayNight.sunElevation,
    overcast: weather.overcast,
    force: true,
  });

  // HUD Setup
  const hud = new HudUI(hudRoot, {
    onTimeScrub: (hour) => {
      dayNight.setTimeOfDay(hour);
      persistState();
    },
    onTimePauseToggle: () => {
      dayNight.setPaused(!dayNight.paused);
      hud.syncState({ timePaused: dayNight.paused });
      persistState();
    },
    onWeatherChange: (modeId) => {
      weather.setMode(modeId);
      hud.syncState({ weather: modeId });
      persistState();
    },
    onQualityChange: (tierId) => {
      applyQualityTier(tierId);
    },
    onAutoDrsToggle: (enabled) => {
      settings.set('autoDRS', enabled);
      drs.setEnabled(enabled);
      applyResolution();
      persistState();
    },
    onFovChange: (fov) => {
      settings.set('fov', fov);
      camera.fov = fov;
      camera.updateProjectionMatrix();
      persistState();
    },
    onSensChange: (sens) => {
      settings.set('mouseSensitivity', sens);
      persistState();
    },
    onInvertYChange: (inv) => {
      settings.set('invertY', inv);
      persistState();
    },
    onResetCamera: resetCameraView,
    onDragonStateChange: (st) => {
      animator.setState(st);
      hud.syncState({ dragonState: st });
      persistState();
    },
    onCameraModeToggle: () => {
      if (cameraMode === 'orbit') {
        freeState.position.copy(camera.position);
        const dir = new THREE.Vector3();
        camera.getWorldDirection(dir);
        freeState.yaw = Math.atan2(dir.x, dir.z);
        freeState.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.95, 0.95));
        cameraMode = 'free';
      } else {
        cameraMode = 'orbit';
      }
      hud.syncState({ cameraMode });
      persistState();
    },
  });

  hud.syncState({
    qualityTier: settings.get('qualityTier'),
    autoDRS: settings.get('autoDRS'),
    fov: settings.get('fov'),
    mouseSensitivity: settings.get('mouseSensitivity'),
    invertY: settings.get('invertY'),
    weather: weather.mode,
    dragonState: animator.state,
    cameraMode,
    timePaused: dayNight.paused,
    timeOfDay: dayNight.timeOfDay,
    hasTouch: input.hasTouch,
    gamepadConnected: input.gamepadConnected,
    gamepadName: input.gamepadName,
  });

  // Wire keyboard / gamepad shortcut actions
  input.onAction('toggleCamera', () => {
    const next = cameraMode === 'orbit' ? 'free' : 'orbit';
    if (next === 'free') {
      freeState.position.copy(camera.position);
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      freeState.yaw = Math.atan2(dir.x, dir.z);
      freeState.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.95, 0.95));
    }
    cameraMode = next;
    hud.syncState({ cameraMode });
    persistState();
  });
  input.onAction('resetCamera', resetCameraView);
  input.onAction('pauseTime', () => {
    dayNight.setPaused(!dayNight.paused);
    hud.syncState({ timePaused: dayNight.paused });
    persistState();
  });
  input.onAction('dragonHover', () => { animator.setState('hover'); hud.syncState({ dragonState: 'hover' }); });
  input.onAction('dragonCruise', () => { animator.setState('cruise'); hud.syncState({ dragonState: 'cruise' }); });
  input.onAction('dragonRoar', () => { animator.setState('roar'); hud.syncState({ dragonState: 'roar' }); });
  input.onAction('dragonBreath', () => { animator.setState('breath'); hud.syncState({ dragonState: 'breath' }); });
  input.onAction('dragonFlare', () => { animator.setState('flare'); hud.syncState({ dragonState: 'flare' }); });
  input.onAction('toggleControls', () => hud.toggleControlsGuide());
  input.onAction('gamepadChanged', () => {
    hud.syncState({ gamepadConnected: input.gamepadConnected, gamepadName: input.gamepadName });
  });

  // WebGL context loss safety
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    loop.setPaused(true);
    showError('WebGL2 context lost. Reload the page to restore Wyrmhold.');
  });

  window.addEventListener('resize', applyResolution);

  // Reusable math vectors
  const forwardVec = new THREE.Vector3();
  const rightVec = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const dragonTargetPos = new THREE.Vector3();
  let flightSpeed = 0;
  const flightForward = new THREE.Vector3();
  const touch = createTouchControls();

  // Main game loop
  const loop = new GameLoop({
    onUpdate(dt, elapsed) {
      const raw = input.consumeFrameInput(dt);
      // Keyboard, gamepad, and touch share one path: touch adds to the keys
      const clampAxis = (v) => Math.max(-1, Math.min(1, v));
      const inp = {
        ...raw,
        moveX: clampAxis(raw.moveX + touch.state.x),
        moveY: clampAxis(raw.moveY + touch.state.y),
        moveZ: clampAxis(raw.moveZ + touch.state.thrust),
      };
      const lookScale = 0.0042;

      if (cameraMode === 'orbit') {
        orbitState.yaw -= inp.lookX * lookScale;
        orbitState.pitch = THREE.MathUtils.clamp(orbitState.pitch + inp.lookY * lookScale, -0.58, 1.18);
        orbitState.distance = THREE.MathUtils.clamp(orbitState.distance + inp.wheel * 4.5, 11, 120);

       // Dragon flight. Steering: left stick, WASD, or arrow keys. X turns, Y climbs or dives.
        // Throttle (W or Thrust) adds speed. The animator's state sets the base speed.
        const baseSpeed = { hover: 0, cruise: 18, roar: 0, breath: 0, flare: 0 }[animator.state] ?? 0;
        const targetSpeed = Math.max(0, baseSpeed + inp.moveZ * 8);
        flightSpeed += (targetSpeed - flightSpeed) * Math.min(1, dt * 1.6);
        dragon.root.rotation.y += inp.moveX * dt * 1.25;
        dragon.root.rotation.z += (-inp.moveX * 0.22 - dragon.root.rotation.z) * Math.min(1, dt * 4);
        dragon.root.rotation.x += (-inp.moveY * 0.12 - dragon.root.rotation.x) * Math.min(1, dt * 3);
        flightForward.set(Math.sin(dragon.root.rotation.y), 0, Math.cos(dragon.root.rotation.y));
        dragon.root.position.addScaledVector(flightForward, flightSpeed * dt);
        dragon.root.position.y += inp.moveY * dt * 9;
        const flightLimit = world.halfWorld - 80;
        dragon.root.position.x = THREE.MathUtils.clamp(dragon.root.position.x, -flightLimit, flightLimit);
        dragon.root.position.z = THREE.MathUtils.clamp(dragon.root.position.z, -flightLimit, flightLimit);
        const floorY = world.getHeight(dragon.root.position.x, dragon.root.position.z) + 6;
        dragon.root.position.y = THREE.MathUtils.clamp(dragon.root.position.y, floorY, 170);

        orbitState.target.lerp(dragon.root.position.clone().add(new THREE.Vector3(0, 1.2, 0)), Math.min(1, dt * 6));

        const cosP = Math.cos(orbitState.pitch);
        camera.position.set(
          orbitState.target.x + Math.sin(orbitState.yaw) * cosP * orbitState.distance,
          orbitState.target.y + Math.sin(orbitState.pitch) * orbitState.distance,
          orbitState.target.z + Math.cos(orbitState.yaw) * cosP * orbitState.distance
        );
        camera.lookAt(orbitState.target);
      } else {
        // Free-flight camera
        freeState.yaw -= inp.lookX * lookScale;
        freeState.pitch = THREE.MathUtils.clamp(freeState.pitch - inp.lookY * lookScale, -1.48, 1.48);

        const speed = (inp.sprint ? 120 : 42) * dt;
        forwardVec.set(
          Math.sin(freeState.yaw) * Math.cos(freeState.pitch),
          Math.sin(freeState.pitch),
          Math.cos(freeState.yaw) * Math.cos(freeState.pitch)
        ).normalize();
        rightVec.crossVectors(forwardVec, worldUp).normalize();

        freeState.position.addScaledVector(forwardVec, inp.moveZ * speed);
        freeState.position.addScaledVector(rightVec, inp.moveX * speed);
        freeState.position.y += inp.moveY * speed;

        // Keep free camera comfortably above terrain surface and inside 16km² region
        const groundY = Math.max(world.lavaLevel + 2.5, world.getHeight(freeState.position.x, freeState.position.z) + 3.2);
        if (freeState.position.y < groundY) freeState.position.y = groundY;
        const limit = world.halfWorld - 60;
        freeState.position.x = THREE.MathUtils.clamp(freeState.position.x, -limit, limit);
        freeState.position.z = THREE.MathUtils.clamp(freeState.position.z, -limit, limit);

        camera.position.copy(freeState.position);
        camera.lookAt(
          freeState.position.x + forwardVec.x,
          freeState.position.y + forwardVec.y,
          freeState.position.z + forwardVec.z
        );
      }

      // Subtle dragon roar / breath camera shake
      if (animator.cameraShake > 0.005) {
        const s = animator.cameraShake * 0.28;
        camera.position.x += (Math.random() - 0.5) * s;
        camera.position.y += (Math.random() - 0.5) * s;
      }

      // World, sky, weather, dragon & shadows
      dayNight.update(dt, elapsed, weather.overcast, camera.position);
      weather.update(dt, elapsed, camera.position, dayNight.fogColor);
      matLib.update(dt, elapsed, weather.rainFactor);
      world.update(dt, elapsed);

      const preset = getQualityPreset(settings.get('qualityTier'));
      world.updateStreaming(camera.position, preset.chunkViewRadius, preset.terrainSegments);

      animator.update(dt, elapsed, camera.position, weather.wind);

      // Update CSM-style split shadow rig around the dragon / active camera focus
      const shadowFocus = cameraMode === 'orbit' ? dragon.root.position : camera.position;
      shadowRig.update(
        shadowFocus,
        dayNight.lightDir,
        dayNight.lightColor,
        dayNight.lightIntensity,
        dayNight.hemiSkyColor,
        dayNight.hemiGroundColor,
        dayNight.hemiIntensity
      );

      // Re-bake procedural HDR-like PMREM lighting when sun/weather shifts notably
      env.update({
        sunDir: dayNight.sunDir,
        zenithColor: dayNight.zenithColor,
        horizonColor: dayNight.horizonColor,
        sunColor: dayNight.lightColor,
        sunElevation: dayNight.sunElevation,
        overcast: weather.overcast,
      });

      // Mood & exposure integration
      post.updateMood({
        exposureBias: weather.exposureBias,
        time: elapsed,
        saturation: weather.saturation,
        fogColor: dayNight.fogColor,
        fogMix: weather.fogTintMix,
      });

      // Dynamic Resolution Scaling tick
      if (drs.update(loop.smoothedFrameTimeMs, dt)) {
        applyResolution();
      }
    },

    onRender() {
      post.render();
    },
  });

  loop.onFpsUpdate((fps, frameTimeMs) => {
    hud.updateTelemetry({
      fps,
      frameTimeMs,
      renderWidth: drs.renderWidth,
      renderHeight: drs.renderHeight,
      clockText: dayNight.formatClock(),
      timeOfDay: dayNight.timeOfDay,
      chunkCount: world.getActiveChunkCount(),
    });
  });

  // Expose debug handle for Phase 1 QA inspection
  window.WYRMHOLD = {
    version: '0.1.0',
    phase: 1,
    setDragonState: (s) => { animator.setState(s); hud.syncState({ dragonState: s }); },
    setWeather: (w) => { weather.setMode(w); hud.syncState({ weather: w }); },
    setTime: (h) => dayNight.setTimeOfDay(h),
    setQuality: (q) => applyQualityTier(q),
    getStats: () => ({
      fps: loop.fps,
      resolution: `${drs.renderWidth}x${drs.renderHeight}`,
      chunks: world.getActiveChunkCount(),
      dragonState: animator.state,
      weather: weather.mode,
      timeOfDay: Number(dayNight.timeOfDay.toFixed(2)),
    }),
  };

  setProgress(100, 'Ready.');
  requestAnimationFrame(() => {
    if (loadingScreen) loadingScreen.classList.add('hidden');
  });

  loop.start();
}

try {
  boot();
} catch (err) {
  console.error('[Wyrmhold] Boot failure:', err);
  showError(`Wyrmhold failed to start: ${err?.message || err}`);
}
