import * as THREE from 'three';

/**
 * WebGL2 renderer setup with ACES Filmic tone mapping, soft PCF shadows,
 * and CSM-style dual-cascade split shadow coverage (near hero frustum + far world frustum).
 */
export function createRenderer(canvas, preset) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false, // SMAA handles anti-aliasing in EffectComposer on High/Ultra
    powerPreference: 'high-performance',
    stencil: false,
    depth: true,
    alpha: false,
  });

  if (!renderer.capabilities.isWebGL2) {
    throw new Error('Wyrmhold requires WebGL2 support. Please enable hardware acceleration or use a modern browser.');
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Neutral keeps the scene's colours true; ACES was crushing midtones and desaturating them.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.3;

  renderer.shadowMap.enabled = preset.shadowsEnabled;
  // In Three.js r182–r188, PCFShadowMap is the soft PCF implementation
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = true;

  renderer.setClearColor(0x120d0c, 1);

  return renderer;
}

/**
 * Dual-cascade CSM-style directional shadow rig.
 * Near light delivers crisp shadows around the dragon & immediate foreground;
 * Far light covers surrounding cliffs, bridge, ruins, and citadel without harsh popping.
 */
export class SplitShadowRig {
  constructor(scene, preset) {
    this.scene = scene;

    // Primary hero cascade (near: ±46 m)
    this.nearLight = new THREE.DirectionalLight(0xffe0b8, 2.8);
    this.nearLight.castShadow = preset.shadowsEnabled;
    this.nearLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    this.nearLight.shadow.camera.near = 10;
    this.nearLight.shadow.camera.far = 260;
    this.nearLight.shadow.camera.left = -46;
    this.nearLight.shadow.camera.right = 46;
    this.nearLight.shadow.camera.top = 46;
    this.nearLight.shadow.camera.bottom = -46;
    this.nearLight.shadow.bias = -0.00035;
    this.nearLight.shadow.normalBias = 0.04;
    this.nearLight.shadow.radius = 2.2;
    this.scene.add(this.nearLight);
    this.scene.add(this.nearLight.target);

    // Secondary wide cascade (far: ±210 m, lower intensity so light balances cleanly)
    this.farLight = new THREE.DirectionalLight(0xffd2a1, 0.72);
    this.farLight.castShadow = preset.shadowsEnabled;
    this.farLight.shadow.mapSize.set(preset.farShadowMapSize, preset.farShadowMapSize);
    this.farLight.shadow.camera.near = 20;
    this.farLight.shadow.camera.far = 580;
    this.farLight.shadow.camera.left = -210;
    this.farLight.shadow.camera.right = 210;
    this.farLight.shadow.camera.top = 210;
    this.farLight.shadow.camera.bottom = -210;
    this.farLight.shadow.bias = -0.0009;
    this.farLight.shadow.normalBias = 0.16;
    this.farLight.shadow.radius = 1.6;
    this.scene.add(this.farLight);
    this.scene.add(this.farLight.target);

    // Subtle volcanic sky/ground bounce
    this.hemiLight = new THREE.HemisphereLight(0x8899bb, 0x612d1a, 0.65);
    this.scene.add(this.hemiLight);

    this._sunDir = new THREE.Vector3(0.5, 0.6, 0.4).normalize();
    this._nearTexelSnap = new THREE.Vector3();
  }

  applyPreset(preset) {
    this.nearLight.castShadow = preset.shadowsEnabled;
    this.farLight.castShadow = preset.shadowsEnabled;

    if (this.nearLight.shadow.mapSize.x !== preset.shadowMapSize) {
      this.nearLight.shadow.map?.dispose();
      this.nearLight.shadow.map = null;
      this.nearLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    }

    if (this.farLight.shadow.mapSize.x !== preset.farShadowMapSize) {
      this.farLight.shadow.map?.dispose();
      this.farLight.shadow.map = null;
      this.farLight.shadow.mapSize.set(preset.farShadowMapSize, preset.farShadowMapSize);
    }
  }

  /**
   * Align both shadow cascades around the focus point (typically the dragon or camera look point).
   * Snaps target coordinates to a coarse grid to minimize shadow edge shimmering.
   * @param {THREE.Vector3} focus
   * @param {THREE.Vector3} lightDir Normalized vector pointing FROM origin TO light
   * @param {THREE.Color} lightColor
   * @param {number} intensity
   * @param {THREE.Color} skyColor
   * @param {THREE.Color} groundColor
   * @param {number} hemiIntensity
   */
  update(focus, lightDir, lightColor, intensity, skyColor, groundColor, hemiIntensity) {
    this._sunDir.copy(lightDir).normalize();

    // Near cascade snap to reduce texel swimming
    const snap = 0.5;
    this._nearTexelSnap.set(
      Math.round(focus.x / snap) * snap,
      Math.round(focus.y / snap) * snap,
      Math.round(focus.z / snap) * snap
    );

    this.nearLight.target.position.copy(this._nearTexelSnap);
    this.nearLight.position.copy(this._nearTexelSnap).addScaledVector(this._sunDir, 115);
    this.nearLight.color.copy(lightColor);
    this.nearLight.intensity = intensity * 0.8;

    // Far cascade snap
    const farSnap = 4.0;
    const fx = Math.round(focus.x / farSnap) * farSnap;
    const fz = Math.round(focus.z / farSnap) * farSnap;
    this.farLight.target.position.set(fx, focus.y * 0.3, fz);
    this.farLight.position.set(fx, focus.y * 0.3, fz).addScaledVector(this._sunDir, 260);
    this.farLight.color.copy(lightColor);
    this.farLight.intensity = intensity * 0.28;

    this.hemiLight.color.copy(skyColor);
    this.hemiLight.groundColor.copy(groundColor);
    this.hemiLight.intensity = hemiIntensity;
  }

  dispose() {
    this.nearLight.shadow.map?.dispose();
    this.farLight.shadow.map?.dispose();
    this.scene.remove(this.nearLight, this.nearLight.target, this.farLight, this.farLight.target, this.hemiLight);
  }
}
