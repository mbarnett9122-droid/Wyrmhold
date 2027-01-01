import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * Colour grade, animated film grain and vignette. Runs in linear HDR, before OutputPass applies ACES tone mapping and sRGB encoding.
 */
const ColorGradeLUTShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.07 },
    uSaturation: { value: 1.08 },
    uExposureBias: { value: 0.0 },
    uShadowTint: { value: new THREE.Color(0.95, 0.96, 1.04) },
    uHighlightTint: { value: new THREE.Color(1.04, 1.0, 0.94) },
    uVignetteStrength: { value: 0.34 },
    uFogTintMix: { value: 0.0 },
    uFogTintColor: { value: new THREE.Color(0x55392e) },
    uGrain: { value: 0.0 },
    uTime: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uExposureBias;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uVignetteStrength;
    uniform float uFogTintMix;
    uniform vec3 uFogTintColor;
    uniform float uGrain;
    uniform float uTime;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb * exp2(uExposureBias);

      // Gentle filmic S-curve contrast around mid-gray
      col = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);

      // Split-tone LUT approximation (cool obsidian shadows, warm ember highlights)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 toneTint = mix(uShadowTint, uHighlightTint, smoothstep(0.08, 0.85, luma));
      col *= toneTint;

      // Saturation adjustment
      col = mix(vec3(luma), col, uSaturation);

      // Subtle atmospheric weather wash
      col = mix(col, uFogTintColor * (0.35 + luma * 0.65), uFogTintMix);

      // Radial lens vignette
      vec2 centered = vUv - 0.5;
      float vig = 1.0 - dot(centered, centered) * 1.45 * uVignetteStrength;
      col *= clamp(vig, 0.55, 1.0);

      // Animated film grain, weighted toward shadows where sensor noise shows most
      float seed = fract(sin(dot(gl_FragCoord.xy + mod(uTime, 97.0) * 37.0, vec2(12.9898, 78.233))) * 43758.5453);
      float shadowWeight = 1.0 - smoothstep(0.05, 0.6, luma);
      col += (seed - 0.5) * uGrain * (0.5 + 0.5 * shadowWeight);

      gl_FragColor = vec4(max(col, vec3(0.0)), tex.a);
    }
  `,
};

/**
 * EffectComposer pipeline: RenderPass -> UnrealBloomPass -> ColorGradeLUT -> OutputPass -> SMAAPass.
 */
export class PostProcessingPipeline {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.Scene} scene
   * @param {THREE.Camera} camera
   * @param {import('./qualityTiers.js').QUALITY_PRESETS['high']} preset
   */
  constructor(renderer, scene, camera, preset) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.preset = preset;

    const size = new THREE.Vector2();
    renderer.getDrawingBufferSize(size);
    const w = Math.max(1, size.x);
    const h = Math.max(1, size.y);

    this.composer = new EffectComposer(renderer);
    this.composer.setSize(w, h);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // Ambient occlusion darkens crevices where scales, rock, and ruins meet the ground.
    this.aoPass = this._createAO(scene, camera, w, h, preset);
    if (this.aoPass) {
      this.composer.addPass(this.aoPass);
    }

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      preset.bloomStrength,
      0.55,
      0.92
    );
    this.bloomPass.enabled = preset.bloomEnabled;
    this.composer.addPass(this.bloomPass);

    this.colorGradePass = new ShaderPass(ColorGradeLUTShader);
    this.colorGradePass.uniforms.uGrain.value = preset.filmGrain ?? 0;
    this.composer.addPass(this.colorGradePass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.smaaPass = new SMAAPass(w, h);
    this.smaaPass.enabled = preset.smaaEnabled;
    this.composer.addPass(this.smaaPass);
  }

  /**
   * Build the GTAO ambient occlusion pass. If this three.js build rejects the
   * setup, the game keeps running without AO and logs why.
   */
  _createAO(scene, camera, w, h, preset) {
    try {
      const ao = new GTAOPass(scene, camera, w, h);
      if (GTAOPass.OUTPUT) {
        ao.output = GTAOPass.OUTPUT.Default;
      }
      ao.blendIntensity = 1.0;
      ao.updateGtaoMaterial({
        radius: 0.9,            // world units: covers rock ledges and scale overlaps
        distanceExponent: 1.6,
        thickness: 1.4,
        scale: 1.0,
        samples: preset.aoSamples ?? 12,
        distanceFallOff: 1.0,
        screenSpaceRadius: false,
      });
      ao.updatePdMaterial({
        lumaPhi: 10,
        depthPhi: 2,
        normalPhi: 3,
        radius: 6,
        rings: 2,
        samples: 16,
      });
      ao.enabled = Boolean(preset.aoEnabled);
      return ao;
    } catch (err) {
      console.warn('[Wyrmhold] Ambient occlusion unavailable, continuing without it:', err);
      return null;
    }
  }

  applyPreset(preset) {
    this.preset = preset;
    this.bloomPass.enabled = preset.bloomEnabled;
    this.bloomPass.strength = preset.bloomStrength;
    this.smaaPass.enabled = preset.smaaEnabled;
    if (this.aoPass) {
      this.aoPass.enabled = Boolean(preset.aoEnabled);
    }
    this.colorGradePass.uniforms.uGrain.value = preset.filmGrain ?? 0;
  }

  updateMood({ exposureBias = 0, saturation = 1.08, fogColor = null, fogMix = 0, time = 0 } = {}) {
    const u = this.colorGradePass.uniforms;
    u.uExposureBias.value = exposureBias;
    u.uSaturation.value = saturation;
    u.uFogTintMix.value = fogMix;
    u.uTime.value = time;
    if (fogColor) {
      u.uFogTintColor.value.copy(fogColor);
    }
  }

  resize(cssWidth, cssHeight, pixelRatio) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(cssWidth, cssHeight);

    const w = Math.max(1, Math.round(cssWidth * pixelRatio));
    const h = Math.max(1, Math.round(cssHeight * pixelRatio));
    this.bloomPass.resolution.set(w, h);
    this.smaaPass.setSize(w, h);
  }

  render() {
    this.composer.render();
  }

  dispose() {
    this.aoPass?.dispose?.();
    this.bloomPass.dispose();
    this.smaaPass.dispose();
    this.composer.dispose();
  }
}
