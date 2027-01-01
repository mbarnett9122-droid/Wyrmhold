import * as THREE from 'three';

/*
 * Cinderwyrm: an organic dragon built from continuous swept surfaces.
 * Every body part follows a smooth curve with elliptical cross-sections, so the
 * silhouette has no stacked boxes or cylinder seams.
 *
 * The rig keeps the names and pivots that dragonAnimator.js expects:
 *   root > bodyPivot > ribcageGroup (torso), neck chain, head > jaw,
 *   wings (shoulder > elbow > wrist > fingers), four legs, tail chain.
 * Forward is +Z, up is +Y.
 */

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lerp = (a, b, t) => a + (b - a) * t;

function addMesh(parent, geometry, material, name) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  parent.add(mesh);
  return mesh;
}

/**
 * Sweep a smooth surface along a path through `stations`.
 * Each station has a position `p` and elliptical radii: `rx` across, `ry` up.
 * Radii blend between stations, so shapes flow into each other without seams.
 */
function buildSweep(stations, opts = {}) {
  const { radial = 20, rings = 24, uScale = 1, vScale = 1, wobble = 0.012, seed = 0 } = opts;
  const curve = new THREE.CatmullRomCurve3(stations.map((s) => s.p.clone()), false, 'centripetal');
  const n = stations.length;
  const length = curve.getLength();
  const up0 = V(0, 1, 0);
  const alt = V(1, 0, 0);
  const P = V(0, 0, 0);
  const T = V(0, 0, 0);
  const R = V(0, 0, 0);
  const U = V(0, 0, 0);
  const positions = [];
  const uvs = [];
  const indices = [];
  const row = radial + 1;

  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    curve.getPoint(t, P);
    curve.getTangent(t, T).normalize();

    // Station parameter: the curve passes exactly through each station at t = k / (n - 1)
    const f = t * (n - 1);
    const i0 = Math.min(n - 2, Math.floor(f));
    const a = f - i0;
    const rx = lerp(stations[i0].rx, stations[i0 + 1].rx, a);
    const ry = lerp(stations[i0].ry, stations[i0 + 1].ry, a);

    // Stable frame: right = up x tangent, up = tangent x right
    const ref = Math.abs(T.dot(up0)) > 0.95 ? alt : up0;
    R.crossVectors(ref, T).normalize();
    U.crossVectors(T, R).normalize();

    for (let s = 0; s <= radial; s++) {
      const th = (s / radial) * Math.PI * 2;
      const c = Math.cos(th);
      const sn = Math.sin(th);
      // Gentle irregularity so the surface never looks machine-perfect
      const wob = 1 + wobble * Math.sin(3 * th + i * 0.31 + seed);
      positions.push(
        P.x + (R.x * c * rx + U.x * sn * ry) * wob,
        P.y + (R.y * c * rx + U.y * sn * ry) * wob,
        P.z + (R.z * c * rx + U.z * sn * ry) * wob
      );
      uvs.push((s / radial) * uScale, t * length * vScale);
    }
  }

  for (let i = 0; i < rings; i++) {
    for (let s = 0; s < radial; s++) {
      const a0 = i * row + s;
      const b0 = (i + 1) * row + s;
      indices.push(a0, a0 + 1, b0 + 1, a0, b0 + 1, b0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // The first and last columns share a position but not a normal, which shows as a seam line.
  // Average them so the lighting wraps around cleanly.
  const nrm = geo.attributes.normal;
  for (let i = 0; i <= rings; i++) {
    const p0 = i * row;
    const p1 = i * row + radial;
    const nx = nrm.getX(p0) + nrm.getX(p1);
    const ny = nrm.getY(p0) + nrm.getY(p1);
    const nz = nrm.getZ(p0) + nrm.getZ(p1);
    const len = Math.hypot(nx, ny, nz) || 1;
    nrm.setXYZ(p0, nx / len, ny / len, nz / len);
    nrm.setXYZ(p1, nx / len, ny / len, nz / len);
  }
  nrm.needsUpdate = true;
  return geo;
}

/** Tapered, gently curved horn or spine from `base` to `tip`. */
function spineGeo(base, tip, r0, r1 = 0.012, bend = 0) {
  const mid = base.clone().lerp(tip, 0.5).add(V(0, 0, bend));
  return buildSweep(
    [
      { p: base, rx: r0, ry: r0 },
      { p: mid, rx: lerp(r0, r1, 0.55), ry: lerp(r0, r1, 0.55) },
      { p: tip, rx: r1, ry: r1 },
    ],
    { radial: 10, rings: 10, wobble: 0 }
  );
}

/**
 * Bilinear membrane panel with a scalloped edge.
 * Corners: c00 -> c10 is the leading edge, c01 -> c11 the far (trailing) edge.
 * `bow` pushes the far edge out between its endpoints (bowEdge 'end') or the
 * near edge out (bowEdge 'start'), which gives the classic wing scallops.
 */
function membraneGeo(c00, c10, c11, c01, opts = {}) {
  const { segU = 12, segV = 10, bow = null, bowEdge = 'end' } = opts;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let j = 0; j <= segV; j++) {
    const v = j / segV;
    for (let i = 0; i <= segU; i++) {
      const u = i / segU;
      const p = V(0, 0, 0)
        .addScaledVector(c00, (1 - u) * (1 - v))
        .addScaledVector(c10, u * (1 - v))
        .addScaledVector(c11, u * v)
        .addScaledVector(c01, (1 - u) * v);
      if (bow) {
        const w = bowEdge === 'end' ? v * v : (1 - v) * (1 - v);
        p.addScaledVector(bow, Math.sin(Math.PI * u) * w);
      }
      positions.push(p.x, p.y, p.z);
      uvs.push(u, v);
    }
  }
  const row = segU + 1;
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const a0 = j * row + i;
      const b0 = a0 + row;
      indices.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Height of the torso surface at a given z, so spines sit on the back. */
function topAtZ(stations, z) {
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i];
    const b = stations[i + 1];
    if (z <= a.p.z && z >= b.p.z) {
      const t = (a.p.z - z) / (a.p.z - b.p.z);
      return lerp(a.p.y + a.ry, b.p.y + b.ry, t);
    }
  }
  const last = stations[stations.length - 1];
  return last.p.y + last.ry;
}

/**
 * One wing: shoulder -> elbow -> wrist -> fingers, with membranes between the bones.
 * The animator drives shoulder, elbow, wrist, and fingers[], and reads `side`.
 */
function buildWing(bodyPivot, side, m) {
  const s = side;
  const tag = s < 0 ? 'left' : 'right';

  const shoulder = new THREE.Group();
  shoulder.name = `wing_${tag}_shoulder`;
  shoulder.position.set(s * 1.25, 0.85, 1.35);
  shoulder.side = s;
  bodyPivot.add(shoulder);

  const ELBOW = V(s * 2.35, 0.12, -0.5);
  const WRIST = V(s * 2.25, 0.1, 0.8); // wrist, relative to the elbow

  addMesh(shoulder, buildSweep([
    { p: V(0, 0, 0.1), rx: 0.3, ry: 0.28 },
    { p: V(s * 1.15, 0.32, -0.12), rx: 0.22, ry: 0.2 },
    { p: ELBOW, rx: 0.16, ry: 0.14 },
  ], { radial: 16, rings: 20 }), m.dragonScale, `wing_${tag}_upperarm`);

  // Arm membrane: from the flank, along the upper arm, to a trailing edge behind the elbow
  addMesh(shoulder, membraneGeo(
    V(-s * 0.35, -0.25, 0.85),
    ELBOW,
    ELBOW.clone().add(V(0, -0.35, -0.9)),
    V(-s * 0.3, -0.6, -2.2),
    { segU: 14, segV: 10, bow: V(0, -0.18, -0.35), bowEdge: 'end' }
  ), m.wingMembrane, `wing_${tag}_arm_membrane`);

  const elbow = new THREE.Group();
  elbow.name = `wing_${tag}_elbow`;
  elbow.position.copy(ELBOW);
  elbow.side = s;
  shoulder.add(elbow);

  addMesh(elbow, buildSweep([
    { p: V(0, 0, 0), rx: 0.16, ry: 0.14 },
    { p: V(s * 1.12, 0.06, 0.34), rx: 0.14, ry: 0.12 },
    { p: WRIST, rx: 0.12, ry: 0.1 },
  ], { radial: 14, rings: 16 }), m.dragonScale, `wing_${tag}_forearm`);

  addMesh(elbow, membraneGeo(
    V(0, 0, 0),
    WRIST,
    WRIST.clone().add(V(s * 0.05, -0.35, -1.0)),
    V(0, -0.35, -1.2),
    { segU: 10, segV: 8, bow: V(0, -0.15, -0.3), bowEdge: 'end' }
  ), m.wingMembrane, `wing_${tag}_forearm_membrane`);

  const wrist = new THREE.Group();
  wrist.name = `wing_${tag}_wrist`;
  wrist.position.copy(WRIST);
  elbow.add(wrist);

  addMesh(wrist, spineGeo(V(s * 0.22, 0.12, 0.3), V(s * 0.42, 0.42, 0.72), 0.085, 0.01, 0.05),
    m.dragonHorn, `wing_${tag}_thumb`);

  // Five finger bones fan out from the wrist. Tip positions are in wrist-local space.
  const TIPS = [
    V(s * 2.35, 0.08, 0.35),
    V(s * 2.35, -0.22, -1.25),
    V(s * 1.85, -0.38, -2.3),
    V(s * 1.05, -0.5, -3.0),
    V(s * 0.15, -0.55, -3.1),
  ];
  const fingers = TIPS.map((tip, i) => {
    const finger = new THREE.Group();
    finger.name = `wing_${tag}_finger_${i}`;
    wrist.add(finger);
    const mid = tip.clone().multiplyScalar(0.5).add(V(0, 0.12, 0));
    addMesh(finger, buildSweep([
      { p: V(0, 0, 0), rx: 0.12 - i * 0.01, ry: 0.11 - i * 0.008 },
      { p: mid, rx: 0.09, ry: 0.08 },
      { p: tip, rx: 0.035, ry: 0.03 },
    ], { radial: 10, rings: 14 }), m.dragonHorn, `wing_${tag}_finger_bone_${i}`);
    return finger;
  });

  // Membrane between each pair of finger tips, scalloped on the outer edge
  for (let i = 0; i < TIPS.length - 1; i++) {
    const a = TIPS[i];
    const b = TIPS[i + 1];
    const bow = a.clone().add(b).multiplyScalar(0.5).normalize().multiplyScalar(0.3);
    addMesh(wrist, membraneGeo(
      a,
      b,
      b.clone().multiplyScalar(0.18),
      a.clone().multiplyScalar(0.18),
      { segU: 10, segV: 8, bow, bowEdge: 'start' }
    ), m.wingMembrane, `wing_${tag}_finger_membrane_${i}`);
  }

  return { shoulder, elbow, wrist, fingers, side: s };
}

/** One leg: thigh, shank, foot, and three claws. The hip group is driven by the animator. */
function buildLeg(parent, name, origin, rear, m) {
  const g = new THREE.Group();
  g.name = name;
  g.position.copy(origin);
  parent.add(g);

  const kz = rear ? 0.75 : -0.35; // hind knees point forward, fore elbows point back
  const az = rear ? -0.35 : 0.25; // ankle
  const tz = az + 0.75; // toe reach

  addMesh(g, buildSweep([
    { p: V(0, 0.05, 0), rx: 0.5, ry: 0.46 },
    { p: V(0, -0.5, kz * 0.5), rx: 0.4, ry: 0.36 },
    { p: V(0, -1.05, kz), rx: 0.28, ry: 0.25 },
    { p: V(0, -1.58, (kz + az) * 0.5), rx: 0.2, ry: 0.18 },
    { p: V(0, -2.05, az), rx: 0.15, ry: 0.13 },
  ], { radial: 18, rings: 28, uScale: 2, vScale: 0.8 }), m.dragonScale, `${name}_limb`);

  addMesh(g, buildSweep([
    { p: V(0, -2.05, az), rx: 0.2, ry: 0.07 },
    { p: V(0, -2.1, (az + tz) * 0.5), rx: 0.24, ry: 0.09 },
    { p: V(0, -2.14, tz), rx: 0.1, ry: 0.05 },
  ], { radial: 14, rings: 10 }), m.dragonUnderbelly, `${name}_foot`);

  for (const x of [-0.14, 0, 0.14]) {
    addMesh(g, spineGeo(V(x, -2.12, tz - 0.05), V(x * 1.5, -2.3, tz + 0.3), 0.06, 0.008),
      m.dragonHorn, `${name}_claw`);
  }
  return g;
}

/**
 * Build the Cinderwyrm. Returns { root, refs }, where refs is the rig contract
 * dragonAnimator.js drives.
 */
export function createCinderwyrm(matLib, breedData = null) {
  void breedData; // reserved for per-breed proportions; this design is one breed
  const m = matLib.materials;

  const root = new THREE.Group();
  root.name = 'dragon_root';

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'dragon_body_pivot';
  root.add(bodyPivot);

  // ---------- Torso ----------
  const ribcageGroup = new THREE.Group();
  ribcageGroup.name = 'dragon_ribcage';
  bodyPivot.add(ribcageGroup);

  const torsoStations = [
    { p: V(0, 0.25, 2.55), rx: 0.55, ry: 0.72 },
    { p: V(0, 0.2, 1.7), rx: 1.22, ry: 1.3 },
    { p: V(0, 0.02, 0.6), rx: 1.36, ry: 1.28 },
    { p: V(0, -0.05, -0.6), rx: 1.22, ry: 1.12 },
    { p: V(0, -0.1, -1.8), rx: 1.0, ry: 0.98 },
    { p: V(0, -0.06, -2.8), rx: 0.62, ry: 0.7 },
    { p: V(0, 0.0, -3.4), rx: 0.22, ry: 0.26 },
  ];
  addMesh(ribcageGroup, buildSweep(torsoStations, { radial: 30, rings: 40, uScale: 3, vScale: 0.7, seed: 1 }),
    m.dragonScale, 'dragon_torso');

  // Paler underbelly band that sits under the torso
  addMesh(ribcageGroup, buildSweep([
    { p: V(0, -0.62, 1.95), rx: 0.42, ry: 0.3 },
    { p: V(0, -0.95, 0.7), rx: 0.92, ry: 0.36 },
    { p: V(0, -0.98, -1.1), rx: 0.86, ry: 0.34 },
    { p: V(0, -0.7, -2.6), rx: 0.5, ry: 0.26 },
  ], { radial: 24, rings: 30, uScale: 2, vScale: 0.7, seed: 3 }), m.dragonUnderbelly, 'dragon_belly');

  // Dorsal spines that follow the top of the torso
  for (let k = 0; k < 10; k++) {
    const z = 1.9 - k * 0.5;
    const top = topAtZ(torsoStations, z);
    const fall = Math.abs(z - 0.2) / 4.2;
    const h = 0.62 * (1 - fall) + 0.12;
    const r0 = 0.11 * (1 - fall) + 0.03;
    addMesh(ribcageGroup, spineGeo(V(0, top - 0.18, z), V(0, top + h, z - 0.22), r0, 0.012, 0),
      m.dragonSpine, `dragon_dorsal_spine_${k}`);
  }

  // ---------- Neck: chain of animated pivots, each followed by a static bend ----------
  const NECK_SEGS = 7;
  const NECK_LEN = 0.62;
  const NECK_TILT = [0.08, -0.16, -0.2, -0.18, -0.14, -0.1, -0.06];
  const neckSegments = [];
  let holder = bodyPivot;
  let localPos = V(0, 0.35, 2.3);

  for (let i = 0; i < NECK_SEGS; i++) {
    const f = i / (NECK_SEGS - 1);
    const rA = lerp(0.6, 0.36, f);
    const rB = lerp(0.56, 0.3, f);

    const pivot = new THREE.Group();
    pivot.name = `dragon_neck_${i}`;
    pivot.position.copy(localPos);
    holder.add(pivot);
    neckSegments.push(pivot);

    addMesh(pivot, buildSweep([
      { p: V(0, 0, -0.05), rx: rA, ry: rA * 1.02 },
      { p: V(0, 0, NECK_LEN * 0.5), rx: (rA + rB) * 0.5, ry: (rA + rB) * 0.51 },
      { p: V(0, 0, NECK_LEN * 1.08), rx: rB, ry: rB },
    ], { radial: 20, rings: 10, uScale: 2, vScale: 0.7 }), m.dragonScale, `dragon_neck_skin_${i}`);

    addMesh(pivot, buildSweep([
      { p: V(0, -rA * 0.62, -0.02), rx: rA * 0.5, ry: rA * 0.3 },
      { p: V(0, -rA * 0.66, NECK_LEN * 0.55), rx: (rA + rB) * 0.27, ry: (rA + rB) * 0.16 },
      { p: V(0, -rB * 0.62, NECK_LEN * 1.05), rx: rB * 0.45, ry: rB * 0.26 },
    ], { radial: 14, rings: 8 }), m.dragonUnderbelly, `dragon_neck_throat_${i}`);

    if (i % 2 === 0) {
      addMesh(pivot, spineGeo(V(0, rA * 0.92, 0.05), V(0, rA * 0.92 + 0.42, -0.12), 0.085, 0.01),
        m.dragonSpine, `dragon_neck_spine_${i}`);
    }

    // Static bend: lives in a carrier the animator never touches, so the S-curve survives animation
    const bend = new THREE.Group();
    bend.name = `dragon_neck_bend_${i}`;
    bend.rotation.x = NECK_TILT[i];
    pivot.add(bend);
    holder = bend;
    localPos = V(0, 0, NECK_LEN);
  }

  // ---------- Head ----------
  const headGroup = new THREE.Group();
  headGroup.name = 'dragon_head';
  headGroup.position.copy(localPos);
  holder.add(headGroup);

  addMesh(headGroup, buildSweep([
    { p: V(0, 0.12, -0.38), rx: 0.36, ry: 0.38 },
    { p: V(0, 0.2, 0.08), rx: 0.46, ry: 0.46 },
    { p: V(0, 0.12, 0.6), rx: 0.4, ry: 0.36 },
    { p: V(0, 0.0, 0.98), rx: 0.3, ry: 0.27 },
    { p: V(0, -0.05, 1.3), rx: 0.2, ry: 0.18 },
    { p: V(0, -0.08, 1.5), rx: 0.1, ry: 0.09 },
  ], { radial: 28, rings: 36, uScale: 2, vScale: 1, seed: 2 }), m.dragonScale, 'dragon_skull');

  for (const side of [-1, 1]) {
    // Brow ridge
    addMesh(headGroup, spineGeo(V(side * 0.38, 0.38, 0.62), V(side * 0.46, 0.5, -0.28), 0.1, 0.03, 0),
      m.dragonHorn, `dragon_brow_${side < 0 ? 'l' : 'r'}`);

    // Eye
    const eye = addMesh(headGroup, new THREE.SphereGeometry(0.13, 28, 20), m.dragonEye,
      `dragon_eye_${side < 0 ? 'l' : 'r'}`);
    eye.position.set(side * 0.44, 0.2, 0.55);
    eye.rotation.y = side * 0.9;

    // Nostril
    const nostril = addMesh(headGroup, new THREE.SphereGeometry(0.045, 12, 10), m.dragonHorn,
      `dragon_nostril_${side < 0 ? 'l' : 'r'}`);
    nostril.position.set(side * 0.16, 0.22, 1.46);

    // Main horn: a long, tapered curve sweeping back from the brow
    const hornPts = [
      V(side * 0.42, 0.45, 0.05),
      V(side * 0.82, 0.92, -0.58),
      V(side * 1.12, 1.18, -1.55),
      V(side * 0.98, 1.48, -2.42),
    ];
    addMesh(headGroup, buildSweep(
      hornPts.map((p, k) => ({ p, rx: lerp(0.16, 0.018, k / 3), ry: lerp(0.16, 0.018, k / 3) })),
      { radial: 12, rings: 18, uScale: 1, vScale: 2 }
    ), m.dragonHorn, `dragon_main_horn_${side < 0 ? 'l' : 'r'}`);

    // Sub horn along the cheek
    addMesh(headGroup, buildSweep([
      { p: V(side * 0.56, 0.08, 0.12), rx: 0.1, ry: 0.1 },
      { p: V(side * 0.96, 0.02, -0.55), rx: 0.05, ry: 0.05 },
      { p: V(side * 1.18, 0.14, -1.2), rx: 0.015, ry: 0.015 },
    ], { radial: 10, rings: 14 }), m.dragonHorn, `dragon_sub_horn_${side < 0 ? 'l' : 'r'}`);

    // Fang, pointing down from the upper jaw
    addMesh(headGroup, spineGeo(V(side * 0.26, -0.08, 1.78), V(side * 0.27, -0.46, 1.96), 0.07, 0.008),
      m.dragonHorn, `dragon_fang_${side < 0 ? 'l' : 'r'}`);
  }

  // Jaw: hinged at the back of the mouth
  const jawPivot = new THREE.Group();
  jawPivot.name = 'dragon_jaw';
  jawPivot.position.set(0, -0.12, 0.3);
  headGroup.add(jawPivot);

  addMesh(jawPivot, buildSweep([
    { p: V(0, -0.02, 0.0), rx: 0.3, ry: 0.13 },
    { p: V(0, -0.1, 0.5), rx: 0.24, ry: 0.11 },
    { p: V(0, -0.18, 0.95), rx: 0.14, ry: 0.08 },
    { p: V(0, -0.2, 1.12), rx: 0.05, ry: 0.04 },
  ], { radial: 20, rings: 20 }), m.dragonUnderbelly, 'dragon_lower_jaw');

  addMesh(jawPivot, spineGeo(V(0, -0.16, 0.95), V(0, -0.58, 1.18), 0.1, 0.01),
    m.dragonHorn, 'dragon_chin_spike');

  // Throat glow and breath
  const throatGlowMesh = addMesh(headGroup, new THREE.SphereGeometry(0.28, 20, 14), m.dragonThroat,
    'dragon_throat_glow');
  throatGlowMesh.position.set(0, -0.05, 0.35);

  const throatLight = new THREE.PointLight(0xff6014, 0.8, 18, 1.6);
  throatLight.position.set(0, -0.05, 0.75);
  headGroup.add(throatLight);

  const breathConeGeo = new THREE.ConeGeometry(1.1, 6.2, 24, 1, true);
  breathConeGeo.rotateX(-Math.PI / 2);
  breathConeGeo.translate(0, 0, 3.1);
  const breathConeMat = new THREE.MeshBasicMaterial({
    color: 0xff6a1a,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const breathCone = addMesh(headGroup, breathConeGeo, breathConeMat, 'dragon_breath_cone');
  breathCone.position.set(0, -0.08, 1.9);
  breathCone.visible = false;

  // ---------- Wings ----------
  const leftWing = buildWing(bodyPivot, -1, m);
  const rightWing = buildWing(bodyPivot, 1, m);

  // ---------- Legs ----------
  const legs = {
    frontLeft: buildLeg(bodyPivot, 'dragon_leg_front_left', V(-1.0, -0.7, 1.35), false, m),
    frontRight: buildLeg(bodyPivot, 'dragon_leg_front_right', V(1.0, -0.7, 1.35), false, m),
    rearLeft: buildLeg(bodyPivot, 'dragon_leg_rear_left', V(-1.05, -0.9, -1.7), true, m),
    rearRight: buildLeg(bodyPivot, 'dragon_leg_rear_right', V(1.05, -0.9, -1.7), true, m),
  };

  // ---------- Tail: chain of animated pivots with static bends ----------
  const TAIL_SEGS = 8;
  const TAIL_LEN = 0.9;
  const TAIL_TILT = [-0.06, -0.05, -0.03, 0, 0.03, 0.06, 0.1, 0.12];
  const tailSegments = [];
  holder = bodyPivot;
  localPos = V(0, -0.02, -2.9);

  for (let i = 0; i < TAIL_SEGS; i++) {
    const f = i / (TAIL_SEGS - 1);
    const r0 = 0.6 * Math.pow(1 - i / TAIL_SEGS, 1.3) + 0.05;
    const r1 = 0.6 * Math.pow(1 - (i + 1) / TAIL_SEGS, 1.3) + 0.05;

    const pivot = new THREE.Group();
    pivot.name = `dragon_tail_${i}`;
    pivot.position.copy(localPos);
    holder.add(pivot);
    tailSegments.push(pivot);

    addMesh(pivot, buildSweep([
      { p: V(0, 0, 0.05), rx: r0, ry: r0 * 0.95 },
      { p: V(0, 0, -TAIL_LEN * 0.5), rx: (r0 + r1) / 2, ry: ((r0 + r1) / 2) * 0.95 },
      { p: V(0, 0, -TAIL_LEN * 1.08), rx: r1, ry: r1 * 0.95 },
    ], { radial: 20, rings: 12, uScale: 2, vScale: 0.8 }), m.dragonScale, `dragon_tail_skin_${i}`);

    addMesh(pivot, spineGeo(V(0, r0 * 0.85, -0.05), V(0, r0 * 0.85 + 0.36, -0.35), 0.1 * (1 - f) + 0.02, 0.01),
      m.dragonSpine, `dragon_tail_spine_${i}`);

    const bend = new THREE.Group();
    bend.name = `dragon_tail_bend_${i}`;
    bend.rotation.x = TAIL_TILT[i];
    pivot.add(bend);
    holder = bend;
    localPos = V(0, 0, -TAIL_LEN);
  }

  // Tail spade at the end of the last segment
  const spadeShape = new THREE.Shape();
  spadeShape.moveTo(0, 0.42);
  spadeShape.quadraticCurveTo(0.4, 0.2, 0.46, 0);
  spadeShape.quadraticCurveTo(0.3, -0.22, 0, -0.42);
  spadeShape.quadraticCurveTo(-0.3, -0.22, -0.46, 0);
  spadeShape.quadraticCurveTo(-0.4, 0.2, 0, 0.42);
  const spadeGeo = new THREE.ExtrudeGeometry(spadeShape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.05,
    bevelSegments: 3,
    curveSegments: 14,
  });
  spadeGeo.translate(0, 0, -0.06);
  const tailSpade = addMesh(holder, spadeGeo, m.dragonScale, 'dragon_tail_spade');
  tailSpade.position.set(0, 0, -TAIL_LEN * 1.08);

  // Shadows on every mesh
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return {
    root,
    refs: {
      bodyPivot,
      ribcageGroup,
      neckSegments,
      headGroup,
      jawPivot,
      throatGlowMesh,
      throatLight,
      breathCone,
      leftWing,
      rightWing,
      legs,
      tailSegments,
      tailSpade,
    },
  };
}
