import * as THREE from 'three';

/**
 * Weather controller supporting Clear, Fog, Ash Storm, and Rain.
 * Uses GPU-driven toroidal particle wrapping (zero CPU per-particle loops!)
 * plus wind vector, fog modulation, exposure bias, and wet-stone factor.
 */
export const WEATHER_MODES = {
  clear: {
    id: 'clear',
    label: 'Clear',
    fogDensity: 0.00095,
    overcast: 0.05,
    exposureBias: 0.02,
    saturation: 1.1,
    fogTintMix: 0.0,
    wind: [1.8, 0.2, 0.6],
    ashOpacity: 0.22,
    rainOpacity: 0.0,
  },
  fog: {
    id: 'fog',
    label: 'Fog',
    fogDensity: 0.0046,
    overcast: 0.62,
    exposureBias: -0.06,
    saturation: 0.84,
    fogTintMix: 0.16,
    wind: [2.4, 0.0, -1.1],
    ashOpacity: 0.15,
    rainOpacity: 0.0,
  },
  ash_storm: {
    id: 'ash_storm',
    label: 'Ash Storm',
    fogDensity: 0.0052,
    overcast: 0.82,
    exposureBias: -0.14,
    saturation: 0.96,
    fogTintMix: 0.24,
    wind: [16.5, -1.2, 8.2],
    ashOpacity: 0.92,
    rainOpacity: 0.0,
  },
  rain: {
    id: 'rain',
    label: 'Rain',
    fogDensity: 0.0031,
    overcast: 0.78,
    exposureBias: -0.12,
    saturation: 0.9,
    fogTintMix: 0.12,
    wind: [6.5, -24.0, 2.2],
    ashOpacity: 0.05,
    rainOpacity: 0.78,
  },
};

export const WEATHER_ORDER = ['clear', 'fog', 'ash_storm', 'rain'];

export class WeatherSystem {
  constructor(scene, initialMode = 'clear') {
    this.scene = scene;
    this.mode = WEATHER_MODES[initialMode] ? initialMode : 'clear';

    // Current smoothly interpolated values
    this.fogDensity = WEATHER_MODES[this.mode].fogDensity;
    this.overcast = WEATHER_MODES[this.mode].overcast;
    this.exposureBias = WEATHER_MODES[this.mode].exposureBias;
    this.saturation = WEATHER_MODES[this.mode].saturation;
    this.fogTintMix = WEATHER_MODES[this.mode].fogTintMix;
    this.rainFactor = this.mode === 'rain' ? 1 : 0;
    this.wind = new THREE.Vector3(...WEATHER_MODES[this.mode].wind);

    this._ashOpacity = WEATHER_MODES[this.mode].ashOpacity;
    this._rainOpacity = WEATHER_MODES[this.mode].rainOpacity;

    this._fog = new THREE.FogExp2(0x3a2b24, this.fogDensity);
    this.scene.fog = this._fog;

    this._buildAshParticles();
    this._buildRainParticles();
  }

  _buildAshParticles() {
    const count = 2600;
    const boxSize = 110;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const isEmber = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * boxSize;
      positions[i * 3 + 1] = (Math.random() - 0.5) * boxSize * 0.65;
      positions[i * 3 + 2] = (Math.random() - 0.5) * boxSize;
      seeds[i] = Math.random() * 100.0;
      isEmber[i] = Math.random() > 0.72 ? 1.0 : 0.0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute('aEmber', new THREE.BufferAttribute(isEmber, 1));

    this._ashUniforms = {
      uTime: { value: 0 },
      uBoxSize: { value: new THREE.Vector3(boxSize, boxSize * 0.65, boxSize) },
      uCenter: { value: new THREE.Vector3() },
      uWind: { value: new THREE.Vector3(2, 0.5, 1) },
      uOpacity: { value: this._ashOpacity },
    };

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this._ashUniforms,
      vertexShader: /* glsl */ `
        attribute float aSeed;
        attribute float aEmber;
        uniform float uTime;
        uniform vec3 uBoxSize;
        uniform vec3 uCenter;
        uniform vec3 uWind;
        varying float vEmber;
        varying float vAlpha;

        void main() {
          vec3 p = position;
          vec3 drift = uWind * uTime * (0.4 + fract(aSeed) * 0.65);
          // Rising thermal swirl for hot embers, falling drift for ash flakes
          float vert = mix(-2.2, 4.4, aEmber) * uTime;
          p += drift;
          p.y += vert;
          p.x += sin(uTime * 1.4 + aSeed) * 2.2;
          p.z += cos(uTime * 1.1 + aSeed * 1.3) * 2.2;

          // Toroidal wrap around camera center
          vec3 rel = mod(p - uCenter + uBoxSize * 0.5, uBoxSize) - uBoxSize * 0.5;
          vec3 worldPos = uCenter + rel;

          vec4 mv = modelViewMatrix * vec4(worldPos, 1.0);
          float dist = length(mv.xyz);
          vAlpha = smoothstep(58.0, 12.0, dist);
          vEmber = aEmber;
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((mix(2.6, 4.2, aEmber) * 28.0) / max(dist, 1.0), 1.5, 8.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        varying float vEmber;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float glow = smoothstep(0.5, 0.0, d);
          vec3 ashCol = vec3(0.45, 0.42, 0.4);
          vec3 emberCol = vec3(1.6, 0.52, 0.12);
          vec3 col = mix(ashCol, emberCol, vEmber);
          gl_FragColor = vec4(col, glow * vAlpha * uOpacity);
        }
      `,
    });

    this.ashPoints = new THREE.Points(geo, mat);
    this.ashPoints.frustumCulled = false;
    this.ashPoints.name = 'weather_ash_embers';
    this.scene.add(this.ashPoints);
  }

  _buildRainParticles() {
    const count = 2400;
    const boxSize = 90;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * boxSize;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 65;
      positions[i * 3 + 2] = (Math.random() - 0.5) * boxSize;
      seeds[i] = Math.random();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    this._rainUniforms = {
      uTime: { value: 0 },
      uBoxSize: { value: new THREE.Vector3(boxSize, 65, boxSize) },
      uCenter: { value: new THREE.Vector3() },
      uWind: { value: new THREE.Vector3(4, -26, 1) },
      uOpacity: { value: this._rainOpacity },
    };

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: this._rainUniforms,
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        uniform vec3 uBoxSize;
        uniform vec3 uCenter;
        uniform vec3 uWind;
        varying float vAlpha;

        void main() {
          vec3 p = position + uWind * uTime * (0.95 + aSeed * 0.25);
          vec3 rel = mod(p - uCenter + uBoxSize * 0.5, uBoxSize) - uBoxSize * 0.5;
          vec3 worldPos = uCenter + rel;
          vec4 mv = modelViewMatrix * vec4(worldPos, 1.0);
          float dist = length(mv.xyz);
          vAlpha = smoothstep(52.0, 6.0, dist);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(240.0 / max(dist, 2.0), 3.0, 12.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        varying float vAlpha;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          // Crisp elongated raindrop streak
          float streak = smoothstep(0.14, 0.0, abs(uv.x)) * smoothstep(0.5, 0.1, abs(uv.y));
          gl_FragColor = vec4(0.68, 0.78, 0.92, streak * vAlpha * uOpacity * 0.65);
        }
      `,
    });

    this.rainPoints = new THREE.Points(geo, mat);
    this.rainPoints.frustumCulled = false;
    this.rainPoints.name = 'weather_rain';
    this.scene.add(this.rainPoints);
  }

  setMode(modeId) {
    if (!WEATHER_MODES[modeId]) return;
    this.mode = modeId;
  }

  setParticleMultiplier(mult) {
    const ashTotal = this.ashPoints.geometry.attributes.position.count;
    const rainTotal = this.rainPoints.geometry.attributes.position.count;
    this.ashPoints.geometry.setDrawRange(0, Math.min(ashTotal, Math.round(ashTotal * mult)));
    this.rainPoints.geometry.setDrawRange(0, Math.min(rainTotal, Math.round(rainTotal * mult)));
  }

  update(dt, elapsed, cameraPos, fogColor) {
    const target = WEATHER_MODES[this.mode];
    const k = Math.min(1, dt * 1.8);

    this.fogDensity += (target.fogDensity - this.fogDensity) * k;
    this.overcast += (target.overcast - this.overcast) * k;
    this.exposureBias += (target.exposureBias - this.exposureBias) * k;
    this.saturation += (target.saturation - this.saturation) * k;
    this.fogTintMix += (target.fogTintMix - this.fogTintMix) * k;
    this.rainFactor += ((this.mode === 'rain' ? 1 : 0) - this.rainFactor) * k;
    this._ashOpacity += (target.ashOpacity - this._ashOpacity) * k;
    this._rainOpacity += (target.rainOpacity - this._rainOpacity) * k;

    this.wind.x += (target.wind[0] - this.wind.x) * k;
    this.wind.y += (target.wind[1] - this.wind.y) * k;
    this.wind.z += (target.wind[2] - this.wind.z) * k;

    this._fog.density = this.fogDensity;
    this._fog.color.copy(fogColor);

    this._ashUniforms.uTime.value = elapsed;
    this._ashUniforms.uCenter.value.copy(cameraPos);
    this._ashUniforms.uWind.value.copy(this.wind);
    this._ashUniforms.uOpacity.value = this._ashOpacity;

    this._rainUniforms.uTime.value = elapsed;
    this._rainUniforms.uCenter.value.copy(cameraPos);
    this._rainUniforms.uWind.value.set(this.wind.x * 0.4, -28.0, this.wind.z * 0.4);
    this._rainUniforms.uOpacity.value = this._rainOpacity;

    this.ashPoints.visible = this._ashOpacity > 0.015;
    this.rainPoints.visible = this._rainOpacity > 0.015;
  }

  dispose() {
    this.ashPoints.geometry.dispose();
    this.ashPoints.material.dispose();
    this.rainPoints.geometry.dispose();
    this.rainPoints.material.dispose();
    this.scene.remove(this.ashPoints, this.rainPoints);
  }
}
