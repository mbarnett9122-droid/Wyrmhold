import * as THREE from 'three';

/**
 * Procedural HDR-like PMREM environment lighting generator driven by sun elevation
 * and weather condition. Regenerates cleanly only when lighting shifts significantly.
 */
export class ProceduralEnvironment {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.Scene} scene
   */
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();

    this._envScene = new THREE.Scene();
    this._renderTarget = null;
    this._lastKey = '';

    // Sky sphere inside the offscreen PMREM probe scene
    this._skyUniforms = {
      uZenithColor: { value: new THREE.Color(0x1f365c) },
      uHorizonColor: { value: new THREE.Color(0x9a6448) },
      uGroundColor: { value: new THREE.Color(0x3a1c12) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.3, 0.8).normalize() },
      uSunColor: { value: new THREE.Color(0xffd2a0) },
      uSunPower: { value: 2.2 },
      uLavaGlow: { value: 0.65 },
      uOvercast: { value: 0.0 },
    };

    const skyGeo = new THREE.SphereGeometry(20, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this._skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGroundColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunPower;
        uniform float uLavaGlow;
        uniform float uOvercast;
        varying vec3 vDir;

        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 sky = mix(uHorizonColor, uZenithColor, pow(clamp(h, 0.0, 1.0), 0.58));
          vec3 ground = mix(uHorizonColor * 0.55, uGroundColor, pow(clamp(-h, 0.0, 1.0), 0.55));
          // Volcanic ember bounce from below
          float lavaRing = exp(-pow(h + 0.18, 2.0) * 14.0) * uLavaGlow;
          ground += vec3(1.1, 0.32, 0.06) * lavaRing;

          vec3 col = h >= 0.0 ? sky : ground;

          // Sun specular lobe for crisp HDR-like reflections on obsidian & scales
          float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
          float sunHalo = pow(sunDot, 16.0) * 0.65 * (1.0 - uOvercast * 0.75);
          float sunCore = pow(sunDot, 180.0) * uSunPower * (1.0 - uOvercast * 0.9);
          col += uSunColor * (sunHalo + sunCore);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this._skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this._envScene.add(this._skyMesh);
  }

  /**
   * Update environment map when sun elevation or weather diverges from last bake.
   * @param {Object} params
   * @param {THREE.Vector3} params.sunDir
   * @param {THREE.Color} params.zenithColor
   * @param {THREE.Color} params.horizonColor
   * @param {THREE.Color} params.sunColor
   * @param {number} params.sunElevation
   * @param {number} params.overcast 0..1 weather damping
   * @param {boolean} [params.force=false]
   */
  update({ sunDir, zenithColor, horizonColor, sunColor, sunElevation, overcast, force = false }) {
    const elevBucket = Math.round(sunElevation * 22);
    const overBucket = Math.round(overcast * 8);
    const key = `${elevBucket}:${overBucket}`;

    if (!force && key === this._lastKey) return;
    this._lastKey = key;

    this._skyUniforms.uSunDir.value.copy(sunDir).normalize();
    this._skyUniforms.uZenithColor.value.copy(zenithColor);
    this._skyUniforms.uHorizonColor.value.copy(horizonColor);
    this._skyUniforms.uSunColor.value.copy(sunColor);
    this._skyUniforms.uOvercast.value = overcast;
    this._skyUniforms.uSunPower.value = sunElevation > 0 ? 3.8 : 0.45;
    this._skyUniforms.uLavaGlow.value = 0.55 + (1.0 - Math.max(0, sunElevation)) * 0.4;

    const nextRT = this.pmrem.fromScene(this._envScene, 0.035);
    if (this._renderTarget) {
      this._renderTarget.dispose();
    }
    this._renderTarget = nextRT;
    this.scene.environment = this._renderTarget.texture;
  }

  dispose() {
    this._renderTarget?.dispose();
    this._skyMesh.geometry.dispose();
    this._skyMesh.material.dispose();
    this.pmrem.dispose();
  }
}
