import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * Custom color-grading LUT / filmic split-tone + atmospheric vignette shader.
 * Integrates smoothly with fog warmth and weather mood.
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

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      preset.bloomStrength,
      0.55,
      0.92
    );
    this.bloomPass.enabled = preset.bloomEnabled;
    this.composer.addPass(this.bloomPass);

    this.colorGradePass = new ShaderPass(ColorGradeLUTShader);
    this.composer.addPass(this.colorGradePass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.smaaPass = new SMAAPass(w, h);
    this.smaaPass.enabled = preset.smaaEnabled;
    this.composer.addPass(this.smaaPass);
  }

  applyPreset(preset) {
    this.preset = preset;
    this.bloomPass.enabled = preset.bloomEnabled;
    this.bloomPass.strength = preset.bloomStrength;
    this.smaaPass.enabled = preset.smaaEnabled;
  }

  updateMood({ exposureBias = 0, saturation = 1.08, fogColor = null, fogMix = 0 }) {
    const u = this.colorGradePass.uniforms;
    u.uExposureBias.value = exposureBias;
    u.uSaturation.value = saturation;
    u.uFogTintMix.value = fogMix;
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
    this.bloomPass.dispose();
    this.smaaPass.dispose();
    this.composer.dispose();
  }
}
