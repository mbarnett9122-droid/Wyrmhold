import * as THREE from 'three';
import { clamp, smoothstep } from './noise.js';

/**
 * Full 24-hour sun/moon arc, atmospheric sky gradient GLSL shader,
 * twinkling starfield, and dynamic light/fog color curves.
 */
export class DayNightCycle {
  /**
   * @param {THREE.Scene} scene
   * @param {number} [initialHour=17.6]
   */
  constructor(scene, initialHour = 17.6) {
    this.scene = scene;
    this.timeOfDay = initialHour;
    this.paused = false;
    this.timeScale = 0.08; // Hours per real second when unpaused (full day ~5 min)

    this.sunDir = new THREE.Vector3(0.5, 0.35, 0.8).normalize();
    this.moonDir = new THREE.Vector3(-0.5, -0.35, -0.8).normalize();
    this.lightDir = new THREE.Vector3();

    this.sunElevation = 0.35;
    this.zenithColor = new THREE.Color();
    this.horizonColor = new THREE.Color();
    this.lightColor = new THREE.Color();
    this.hemiSkyColor = new THREE.Color();
    this.hemiGroundColor = new THREE.Color();
    this.fogColor = new THREE.Color();
    this.lightIntensity = 2.4;
    this.hemiIntensity = 0.7;

    this._buildSkyDome();
    this._buildStars();
    this.update(0, 0, 0);
  }

  _buildSkyDome() {
    this._skyUniforms = {
      uZenithColor: { value: new THREE.Color(0x1f365c) },
      uHorizonColor: { value: new THREE.Color(0xc96c38) },
      uGroundColor: { value: new THREE.Color(0x281510) },
      uSunDir: { value: new THREE.Vector3(0, 0.3, 1) },
      uMoonDir: { value: new THREE.Vector3(0, -0.3, -1) },
      uSunColor: { value: new THREE.Color(0xffd09a) },
      uOvercast: { value: 0.0 },
      uStarFade: { value: 0.0 },
    };

    const skyGeo = new THREE.SphereGeometry(2600, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this._skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGroundColor;
        uniform vec3 uSunDir;
        uniform vec3 uMoonDir;
        uniform vec3 uSunColor;
        uniform float uOvercast;
        uniform float uStarFade;
        varying vec3 vWorldDir;

        void main() {
          vec3 d = normalize(vWorldDir);
          float h = d.y;

          // Atmospheric vertical gradient
          float zenithCurve = pow(clamp(h, 0.0, 1.0), 0.52);
          vec3 sky = mix(uHorizonColor, uZenithColor, zenithCurve);
          vec3 below = mix(uHorizonColor * 0.5, uGroundColor, pow(clamp(-h, 0.0, 1.0), 0.45));
          vec3 col = h >= 0.0 ? sky : below;

          // Horizon volcanic ash glow band
          float band = exp(-pow(h * 7.0, 2.0)) * (1.0 - uOvercast * 0.45);
          col += vec3(0.42, 0.14, 0.04) * band * (0.35 + uStarFade * 0.35);

          // Sun disc & Mie scatter halo
          float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
          float sunHalo = pow(sunDot, 12.0) * 0.45 * (1.0 - uOvercast * 0.8);
          float sunDisc = smoothstep(0.9991, 0.99965, sunDot) * 3.2 * (1.0 - uOvercast * 0.92);
          col += uSunColor * (sunHalo + sunDisc);

          // Moon disc & cool silver rim
          float moonDot = max(dot(d, normalize(uMoonDir)), 0.0);
          float moonHalo = pow(moonDot, 48.0) * 0.25 * (1.0 - uOvercast * 0.85);
          float moonDisc = smoothstep(0.9992, 0.9996, moonDot) * 1.35 * (1.0 - uOvercast * 0.9);
          col += vec3(0.75, 0.84, 1.0) * (moonHalo + moonDisc) * uStarFade;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.name = 'sky_dome';
    this.scene.add(this.skyMesh);
  }

  _buildStars() {
    const starCount = 1600;
    const positions = new Float32Array(starCount * 3);
    const phases = new Float32Array(starCount);

    for (let i = 0; i < starCount; i++) {
      // Distribute across upper hemisphere
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(clamp(v * 0.98 + 0.02, 0, 1));
      const r = 2400;

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      phases[i] = Math.random() * Math.PI * 2;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this._starUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    };

    const starMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: this._starUniforms,
      vertexShader: /* glsl */ `
        attribute float aPhase;
        uniform float uTime;
        varying float vTwinkle;
        void main() {
          vTwinkle = 0.55 + 0.45 * sin(uTime * 1.8 + aPhase);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = 1.6 + vTwinkle * 1.4;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float alpha = smoothstep(0.5, 0.05, d) * uOpacity * vTwinkle;
          gl_FragColor = vec4(0.92, 0.95, 1.0, alpha);
        }
      `,
    });

    this.starPoints = new THREE.Points(starGeo, starMat);
    this.starPoints.frustumCulled = false;
    this.starPoints.name = 'sky_stars';
    this.scene.add(this.starPoints);
  }

  setTimeOfDay(hour) {
    this.timeOfDay = ((hour % 24) + 24) % 24;
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
  }

  /**
   * Advance arc and compute lighting & sky colors.
   * @param {number} dt
   * @param {number} elapsed
   * @param {number} overcast 0..1 weather overcast factor
   * @param {THREE.Vector3} [cameraPos]
   */
  update(dt, elapsed, overcast = 0, cameraPos = null) {
    if (!this.paused) {
      this.timeOfDay = (this.timeOfDay + dt * this.timeScale) % 24;
    }

    // 6:00 sunrise -> 12:00 noon -> 18:00 sunset -> 0:00 midnight
    const arcAngle = ((this.timeOfDay - 6) / 24) * Math.PI * 2;
    const tilt = 0.42;

    this.sunDir.set(
      Math.cos(arcAngle),
      Math.sin(arcAngle) * Math.cos(tilt),
      Math.sin(arcAngle) * Math.sin(tilt) + 0.34
    ).normalize();
    this.moonDir.copy(this.sunDir).negate();
    this.sunElevation = this.sunDir.y;

    const dayFactor = smoothstep(-0.14, 0.24, this.sunElevation);
    const duskFactor = Math.exp(-Math.pow((this.sunElevation - 0.02) / 0.16, 2));
    const starFade = clamp(1.0 - smoothstep(-0.2, 0.08, this.sunElevation), 0, 1) * (1.0 - overcast * 0.85);

    // Sky palette blending
    const nightZenith = new THREE.Color(0x090d1a);
    const dayZenith = new THREE.Color(0x284e7c);
    const duskZenith = new THREE.Color(0x2f2035);

    const nightHorizon = new THREE.Color(0x1f1419);
    const dayHorizon = new THREE.Color(0x9d7a64);
    const duskHorizon = new THREE.Color(0xd96127);

    this.zenithColor.copy(nightZenith).lerp(dayZenith, dayFactor).lerp(duskZenith, duskFactor * 0.65);
    this.horizonColor.copy(nightHorizon).lerp(dayHorizon, dayFactor).lerp(duskHorizon, duskFactor * 0.85);

    // Weather overcast desaturates and dims the sky slightly
    const overcastTint = new THREE.Color(0x47403e);
    this.zenithColor.lerp(overcastTint, overcast * 0.72);
    this.horizonColor.lerp(overcastTint, overcast * 0.58);

    // Active shadow-casting light switches smoothly between sun and moon
    if (this.sunElevation >= -0.05) {
      this.lightDir.copy(this.sunDir);
      this.lightColor
        .setHex(0xffe9cc)
        .lerp(new THREE.Color(0xff7d3b), duskFactor * 0.85);
      this.lightIntensity = (2.6 + dayFactor * 1.3) * (1.0 - overcast * 0.38);
    } else {
      this.lightDir.copy(this.moonDir);
      this.lightColor.setHex(0x9bb7e8);
      this.lightIntensity = 0.82 * (1.0 - overcast * 0.35);
    }

    this.hemiSkyColor.copy(this.zenithColor).lerp(new THREE.Color(0xb0b8c8), 0.25);
    this.hemiGroundColor.setHex(0x5d2814).lerp(new THREE.Color(0x3a2018), dayFactor * 0.45);
    this.hemiIntensity = (0.75 + dayFactor * 0.55) * (1.0 + overcast * 0.25);

    this.fogColor.copy(this.horizonColor).lerp(new THREE.Color(0x9aa0a8), 0.3).multiplyScalar(0.95);

    // Push uniforms
    this._skyUniforms.uZenithColor.value.copy(this.zenithColor);
    this._skyUniforms.uHorizonColor.value.copy(this.horizonColor);
    this._skyUniforms.uSunDir.value.copy(this.sunDir);
    this._skyUniforms.uMoonDir.value.copy(this.moonDir);
    this._skyUniforms.uSunColor.value.copy(this.lightColor);
    this._skyUniforms.uOvercast.value = overcast;
    this._skyUniforms.uStarFade.value = starFade;

    this._starUniforms.uTime.value = elapsed;
    this._starUniforms.uOpacity.value = starFade;

    if (cameraPos) {
      this.skyMesh.position.copy(cameraPos);
      this.starPoints.position.copy(cameraPos);
    }
  }

  formatClock() {
    const h = Math.floor(this.timeOfDay);
    const m = Math.floor((this.timeOfDay - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  dispose() {
    this.skyMesh.geometry.dispose();
    this.skyMesh.material.dispose();
    this.starPoints.geometry.dispose();
    this.starPoints.material.dispose();
    this.scene.remove(this.skyMesh, this.starPoints);
  }
}
