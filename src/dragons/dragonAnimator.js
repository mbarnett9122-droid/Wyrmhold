import * as THREE from 'three';

/**
 * Procedural animation controller for the Ashmark Cinderwyrm.
 * Supports smooth blended states: hover, cruise, roar, breath, and flare.
 * Drives figure-8 wing stroke with secondary joint lag, head tracking,
 * idle ribcage breathing, tail wave propagation, and wind sway.
 */
export const DRAGON_STATES = ['hover', 'cruise', 'roar', 'breath', 'flare'];

export class DragonAnimator {
  /**
   * @param {ReturnType<import('./cinderwyrm.js').createCinderwyrm>} dragon
   */
  constructor(dragon) {
    this.dragon = dragon;
    this.refs = dragon.refs;

    this.state = 'hover';
    this.stateTime = 0;
    this.flapPhase = 0;

    // Smoothed blend weights
    this.weights = {
      hover: 1,
      cruise: 0,
      roar: 0,
      breath: 0,
      flare: 0,
    };

    // Head tracking smoothing
    this._headYaw = 0;
    this._headPitch = 0;
    this._tempLocalTarget = new THREE.Vector3();

    // Feedback signals consumed by main loop / camera
    this.cameraShake = 0;
    this.throatIntensity = 0.8;
  }

  setState(nextState) {
    if (!DRAGON_STATES.includes(nextState)) return;
    if (this.state !== nextState) {
      this.state = nextState;
      this.stateTime = 0;
    }
  }

  /**
   * Advance all procedural dragon animations.
   * @param {number} dt
   * @param {number} elapsed
   * @param {THREE.Vector3} lookTarget World-space target (usually camera position)
   * @param {THREE.Vector3} windVec Current weather wind vector
   */
  update(dt, elapsed, lookTarget, windVec) {
    this.stateTime += dt;

    // Smooth state weight transitions
    const blendRate = Math.min(1, dt * 4.5);
    for (const key of DRAGON_STATES) {
      const target = this.state === key ? 1 : 0;
      this.weights[key] += (target - this.weights[key]) * blendRate;
    }

    const w = this.weights;

    // Dynamic flap frequency per blended state
    const freqHz =
      w.hover * 0.92 +
      w.cruise * 0.56 +
      w.roar * 0.72 +
      w.breath * 0.82 +
      w.flare * 1.18;

    this.flapPhase += dt * freqHz * Math.PI * 2;
    const fp = this.flapPhase;

    // ---------- Body Pitch, Bob & Wind Sway ----------
    const windSwayX = Math.sin(elapsed * 1.1) * Math.min(windVec.x * 0.015, 0.28);
    const bodyBob =
      Math.sin(fp - 0.5) * (0.55 * w.hover + 0.28 * w.cruise + 0.35 * w.flare + 0.22 * w.roar) +
      Math.sin(elapsed * 0.8) * 0.18;

    const pitchTarget =
      w.hover * 0.14 +
      w.cruise * -0.08 +
      w.roar * 0.36 +
      w.breath * 0.08 +
      w.flare * 0.58;

    const rollTarget = Math.sin(elapsed * 0.65) * 0.045 + windSwayX * 0.16;

    this.refs.bodyPivot.position.y = bodyBob;
    this.refs.bodyPivot.rotation.x = pitchTarget + Math.sin(fp - 0.9) * 0.055;
    this.refs.bodyPivot.rotation.z = rollTarget;

    // ---------- Idle Breathing Ribcage Expansion ----------
    const breathCycle = Math.sin(elapsed * 1.85);
    const breathInhale = w.breath * 0.11 + w.roar * 0.09;
    this.refs.ribcageGroup.scale.set(
      1 + breathCycle * 0.032 + breathInhale,
      1 + breathCycle * 0.024 + breathInhale * 0.85,
      1
    );

    // ---------- Figure-8 Wing Flapping with Dual-Segment Joint Lag ----------
    const amp =
      w.hover * 0.66 +
      w.cruise * 0.44 +
      w.roar * 0.48 +
      w.breath * 0.5 +
      w.flare * 0.72;

    const stroke = Math.sin(fp);
    const sweep = Math.cos(fp) * (0.24 * w.hover + 0.12 * w.cruise + 0.32 * w.flare);
    const elbowLag = Math.sin(fp - 0.52);
    const wristLag = Math.sin(fp - 0.96);

    const updateWing = (wing) => {
      const s = wing.side;
      // Shoulder elevation (Z), forward/back figure-8 sweep (Y), pitch cup (X)
      const flareLift = w.flare * 0.25;
      const roarSpread = w.roar * 0.22;

      wing.shoulder.rotation.z = s * (stroke * amp + 0.08 + flareLift + roarSpread);
      wing.shoulder.rotation.y = s * (sweep + w.cruise * -0.18 + w.flare * 0.28);
      wing.shoulder.rotation.x = -0.1 + Math.cos(fp - 0.3) * 0.12 + w.flare * 0.35;

      // Elbow bends on upstroke, opens sharply on power downstroke
      const elbowBend = Math.max(0, -elbowLag) * 0.55 - 0.12;
      wing.elbow.rotation.z = s * (elbowLag * 0.34 - elbowBend * 0.42);
      wing.elbow.rotation.y = s * (-0.08 + Math.cos(fp - 0.6) * 0.14);

      // Wrist camber & trailing membrane whip lag
      wing.wrist.rotation.z = s * (wristLag * 0.38);
      wing.wrist.rotation.x = wristLag * 0.16;

      // Subtle radiating finger flex lag
      for (let i = 0; i < wing.fingers.length; i++) {
        const f = wing.fingers[i];
        f.rotation.z = s * Math.sin(fp - 1.15 - i * 0.12) * 0.08;
      }
    };

    updateWing(this.refs.leftWing);
    updateWing(this.refs.rightWing);

    // ---------- Limbs Tuck vs Landing Flare Extend ----------
    const extend = w.flare * 0.95 + w.roar * 0.22;
    this.refs.legs.frontLeft.rotation.x = THREE.MathUtils.lerp(0.68, -0.35, extend);
    this.refs.legs.frontRight.rotation.x = THREE.MathUtils.lerp(0.68, -0.35, extend);
    this.refs.legs.rearLeft.rotation.x = THREE.MathUtils.lerp(0.85, -0.25, extend);
    this.refs.legs.rearRight.rotation.x = THREE.MathUtils.lerp(0.85, -0.25, extend);

    // ---------- Head Tracking Toward Camera / Target ----------
    if (lookTarget) {
      this._tempLocalTarget.copy(lookTarget);
      this.dragon.root.worldToLocal(this._tempLocalTarget);
      const targetYaw = Math.atan2(this._tempLocalTarget.x, Math.max(0.5, this._tempLocalTarget.z));
      const targetPitch = -Math.atan2(
        this._tempLocalTarget.y - 1.2,
        Math.hypot(this._tempLocalTarget.x, Math.max(0.5, this._tempLocalTarget.z))
      );

      const maxYaw = THREE.MathUtils.degToRad(48);
      const maxPitch = THREE.MathUtils.degToRad(26);
      const clampedYaw = THREE.MathUtils.clamp(targetYaw, -maxYaw, maxYaw);
      const clampedPitch = THREE.MathUtils.clamp(targetPitch, -maxPitch, maxPitch);

      this._headYaw += (clampedYaw - this._headYaw) * Math.min(1, dt * 3.8);
      this._headPitch += (clampedPitch - this._headPitch) * Math.min(1, dt * 3.8);
    }

    // ---------- Neck Sinuous Coil & Head Expressions ----------
    const nSegs = this.refs.neckSegments;
    const roarPulse = Math.sin(this.stateTime * 11.0) * 0.04 * w.roar;
    const breathCoil = Math.sin(this.stateTime * 2.2) * 0.08 * w.breath;

    for (let i = 0; i < nSegs.length; i++) {
      const seg = nSegs[i];
      const frac = (i + 1) / nSegs.length;
      const idleWave = Math.sin(elapsed * 1.4 - i * 0.55) * 0.045;

      // S-curve posture across hover/roar/breath
      const pitchCurve =
        w.hover * (i < 3 ? -0.11 : 0.1) +
        w.cruise * (i < 3 ? -0.02 : 0.02) +
        w.roar * (i < 3 ? -0.22 : 0.08) +
        w.breath * (i < 3 ? -0.18 : 0.14) +
        w.flare * (i < 3 ? -0.14 : 0.12);

      seg.rotation.x = pitchCurve + idleWave + breathCoil * (i < 3 ? -1 : 1);
      seg.rotation.y = this._headYaw * (0.16 * frac) + Math.sin(elapsed * 0.9 - i * 0.4) * 0.025 + roarPulse;
    }

    this.refs.headGroup.rotation.y = this._headYaw * 0.34;
    this.refs.headGroup.rotation.x = this._headPitch * 0.55 + w.roar * -0.22 + w.breath * 0.08;
    this.refs.headGroup.rotation.z = Math.sin(this.stateTime * 16.0) * 0.04 * w.roar;

    // ---------- Jaw Articulation, Throat Glow & Breath Cone ----------
    const breathWave = 0.5 + 0.5 * Math.sin(this.stateTime * 2.6);
    const jawOpen =
      0.06 +
      Math.sin(elapsed * 1.8) * 0.03 +
      w.roar * (0.58 + Math.sin(this.stateTime * 12) * 0.06) +
      w.breath * (0.48 + breathWave * 0.18) +
      w.flare * 0.2;

    this.refs.jawPivot.rotation.x = jawOpen;

    this.throatIntensity =
      0.85 +
      w.roar * 2.4 +
      w.breath * (2.8 + breathWave * 2.6) +
      Math.sin(elapsed * 2.2) * 0.15;

    this.refs.throatGlowMesh.material.emissiveIntensity = this.throatIntensity;
    this.refs.throatLight.intensity = this.throatIntensity * 2.4;

    // Subtle additive ember cone during breath windup
    const coneAlpha = w.breath * (0.18 + breathWave * 0.44);
    this.refs.breathCone.material.opacity = coneAlpha;
    this.refs.breathCone.visible = coneAlpha > 0.02;
    this.refs.breathCone.scale.set(
      0.85 + breathWave * 0.45,
      0.85 + breathWave * 0.45,
      0.65 + breathWave * 0.65
    );

    // Subtle camera shake feedback during roar/breath peak
    this.cameraShake = w.roar * 0.18 + w.breath * (0.06 + breathWave * 0.1);

    // ---------- Propagating Tail Wave & Wind Sway ----------
    const tSegs = this.refs.tailSegments;
    const waveSpeed = 1.85 + w.cruise * 1.1;
    for (let i = 0; i < tSegs.length; i++) {
      const t = tSegs[i];
      const decay = 0.45 + (i / tSegs.length) * 0.9;
      const swayY = Math.sin(elapsed * waveSpeed - i * 0.48) * 0.11 * decay + windSwayX * 0.06;
      const swayX =
        Math.cos(fp * 0.5 - i * 0.38) * 0.06 * decay -
        w.flare * 0.14 +
        w.cruise * 0.03;

      t.rotation.y = swayY;
      t.rotation.x = swayX;
    }
  }
}
