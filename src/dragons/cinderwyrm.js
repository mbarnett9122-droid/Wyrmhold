import * as THREE from 'three';

/**
 * Helper to create a curved horn or claw along a CatmullRom path.
 */
function buildCurvedTaper(points, radiusBase, radiusTip, tubularSegs, radialSegs, material) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegs, false);

  const vertices = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const p = curve.getPointAt(t);
    const r = THREE.MathUtils.lerp(radiusBase, radiusTip, Math.pow(t, 0.85));
    const N = frames.normals[i];
    const B = frames.binormals[i];

    for (let j = 0; j <= radialSegs; j++) {
      const v = (j / radialSegs) * Math.PI * 2;
      const cos = Math.cos(v);
      const sin = Math.sin(v);
      vertices.push(
        p.x + r * (cos * N.x + sin * B.x),
        p.y + r * (cos * N.y + sin * B.y),
        p.z + r * (cos * N.z + sin * B.z)
      );
      uvs.push(j / radialSegs, t);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Helper to create a curved webbed wing membrane panel spanning two finger lines.
 */
function buildWingMembranePanel(p0, p1, p2, p3, scallop = 0.28, material) {
  const segU = 6;
  const segV = 4;
  const vertices = [];
  const uvs = [];
  const indices = [];

  for (let iu = 0; iu <= segU; iu++) {
    const u = iu / segU;
    // Inner edge (p0 -> p1) and trailing edge (p3 -> p2) with organic inward scallop
    const bottomX = THREE.MathUtils.lerp(p0.x, p1.x, u);
    const bottomY = THREE.MathUtils.lerp(p0.y, p1.y, u);
    const bottomZ = THREE.MathUtils.lerp(p0.z, p1.z, u);

    const topX = THREE.MathUtils.lerp(p3.x, p2.x, u);
    const topY = THREE.MathUtils.lerp(p3.y, p2.y, u);
    const topZ = THREE.MathUtils.lerp(p3.z, p2.z, u);

    const arch = Math.sin(u * Math.PI) * scallop;

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const x = THREE.MathUtils.lerp(bottomX, topX, v);
      // Slight billow downward/outward as membrane catches air
      const billow = Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * 0.14;
      const y = THREE.MathUtils.lerp(bottomY, topY, v) + billow - arch * v * 0.18;
      const z = THREE.MathUtils.lerp(bottomZ, topZ, v) + arch * Math.pow(v, 1.3);
      vertices.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = segV + 1;
  for (let iu = 0; iu < segU; iu++) {
    for (let iv = 0; iv < segV; iv++) {
      const a = iu * stride + iv;
      const b = (iu + 1) * stride + iv;
      const c = (iu + 1) * stride + (iv + 1);
      const d = iu * stride + (iv + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Build an original, richly sculpted procedural Ashmark Cinderwyrm dragon.
 * Facing +Z in local space so camera & head-tracking math remain intuitive.
 *
 * @param {ReturnType<import('../render/materials.js').createMaterialLibrary>} matLib
 * @param {Object} [breedData] Entry from breeds.json
 */
export function createCinderwyrm(matLib, breedData = null) {
  const m = matLib.materials;
  const root = new THREE.Group();
  root.name = breedData?.id || 'cinderwyrm';

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'dragon_body_pivot';
  root.add(bodyPivot);

  // ---------- Torso & Ribcage ----------
  const ribcageGroup = new THREE.Group();
  ribcageGroup.name = 'dragon_ribcage';
  bodyPivot.add(ribcageGroup);

  // Sculpted muscular chest
  const chestGeo = new THREE.SphereGeometry(1.75, 18, 14);
  chestGeo.scale(1.05, 0.96, 1.85);
  const chest = new THREE.Mesh(chestGeo, m.dragonScale);
  chest.position.set(0, 0.05, 1.15);
  chest.castShadow = true;
  chest.receiveShadow = true;
  ribcageGroup.add(chest);

  // Keel sternum / belly armor
  const keelGeo = new THREE.SphereGeometry(1.28, 14, 10);
  keelGeo.scale(0.88, 0.72, 1.9);
  const keel = new THREE.Mesh(keelGeo, m.dragonUnderbelly);
  keel.position.set(0, -0.78, 1.1);
  keel.castShadow = true;
  ribcageGroup.add(keel);

  // Narrower muscular waist / abdomen
  const abdomenGeo = new THREE.CylinderGeometry(1.18, 1.48, 3.2, 14);
  abdomenGeo.rotateX(Math.PI / 2);
  abdomenGeo.scale(0.92, 0.85, 1);
  const abdomen = new THREE.Mesh(abdomenGeo, m.dragonScale);
  abdomen.position.set(0, -0.1, -1.55);
  abdomen.castShadow = true;
  abdomen.receiveShadow = true;
  bodyPivot.add(abdomen);

  // Overlapping belly scute plates
  for (let i = 0; i < 8; i++) {
    const z = 2.65 - i * 0.72;
    const widthScale = i < 4 ? 1.0 - Math.abs(i - 2) * 0.06 : 0.86 - (i - 4) * 0.08;
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(1.95 * widthScale, 0.24, 0.76),
      m.dragonUnderbelly
    );
    plate.position.set(0, -1.28 + Math.abs(i - 2.5) * 0.07, z);
    plate.rotation.x = 0.2;
    plate.castShadow = true;
    ribcageGroup.add(plate);
  }

  // Overlapping dorsal shoulder & back armor plates + obsidian spines
  for (let i = 0; i < 9; i++) {
    const z = 2.65 - i * 0.74;
    const w = 2.15 - Math.abs(i - 2) * 0.12;
    const y = 1.16 - Math.pow((i - 2) * 0.2, 2) * 0.22;

    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(w * 0.52, w * 0.62, 0.82, 6, 1, false, -Math.PI * 0.35, Math.PI * 0.7),
      m.dragonScale
    );
    plate.rotation.x = Math.PI / 2 + 0.14;
    plate.position.set(0, y - 0.18, z);
    plate.castShadow = true;
    ribcageGroup.add(plate);

    // Tall serrated dorsal spine
    const spineH = 0.85 + Math.sin((i / 8) * Math.PI) * 0.72;
    const spine = new THREE.Mesh(new THREE.ConeGeometry(0.18, spineH, 5), m.dragonSpine);
    spine.position.set(0, y + spineH * 0.45, z);
    spine.rotation.x = -0.32;
    spine.castShadow = true;
    ribcageGroup.add(spine);
  }

  // ---------- Articulated Sinuous Neck & Frill ----------
  const neckSegments = [];
  let neckParent = ribcageGroup;
  const neckSegLengths = [0.95, 0.92, 0.86, 0.82, 0.76, 0.72];

  for (let i = 0; i < neckSegLengths.length; i++) {
    const segLen = neckSegLengths[i];
    const pivot = new THREE.Group();
    pivot.name = `neck_seg_${i}`;
    if (i === 0) {
      pivot.position.set(0, 0.55, 2.85);
    } else {
      pivot.position.set(0, 0.18, neckSegLengths[i - 1] * 0.92);
    }

    const rBack = THREE.MathUtils.lerp(1.06, 0.54, i / 6);
    const rFront = THREE.MathUtils.lerp(0.95, 0.48, i / 6);
    const segGeo = new THREE.CylinderGeometry(rFront, rBack, segLen * 1.18, 12);
    segGeo.rotateX(Math.PI / 2);
    segGeo.scale(0.86, 0.96, 1);
    const segMesh = new THREE.Mesh(segGeo, m.dragonScale);
    segMesh.position.set(0, 0, segLen * 0.48);
    segMesh.castShadow = true;
    segMesh.receiveShadow = true;
    pivot.add(segMesh);

    // Throat underside band
    const throat = new THREE.Mesh(
      new THREE.BoxGeometry(rFront * 1.15, 0.22, segLen * 0.95),
      m.dragonUnderbelly
    );
    throat.position.set(0, -rBack * 0.74, segLen * 0.48);
    pivot.add(throat);

    // Dorsal crest spine
    const spineH = 0.68 - i * 0.05;
    const spine = new THREE.Mesh(new THREE.ConeGeometry(0.13, spineH, 5), m.dragonSpine);
    spine.position.set(0, rBack * 0.95 + spineH * 0.35, segLen * 0.4);
    spine.rotation.x = -0.38;
    pivot.add(spine);

    // Ribbed lateral neck frill fins on upper neck
    if (i >= 1 && i <= 4) {
      for (const side of [-1, 1]) {
        const fin = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.95 - i * 0.1, 4), m.wingMembrane);
        fin.scale.set(0.22, 1, 0.8);
        fin.position.set(side * rBack * 0.82, rBack * 0.25, segLen * 0.45);
        fin.rotation.z = side * -1.18;
        fin.rotation.x = -0.4;
        pivot.add(fin);
      }
    }

    neckParent.add(pivot);
    neckSegments.push(pivot);
    neckParent = pivot;
  }

  // ---------- Head, Horns, Slit Eyes & Articulated Jaw ----------
  const headGroup = new THREE.Group();
  headGroup.name = 'dragon_head';
  headGroup.position.set(0, 0.1, 0.68);
  neckParent.add(headGroup);

  // Cranium
  const skull = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.78, 1.38), m.dragonScale);
  skull.position.set(0, 0.18, 0.45);
  skull.castShadow = true;
  headGroup.add(skull);

  // Tapered snout bridge
  const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.56, 1.65, 6), m.dragonScale);
  snout.rotation.x = Math.PI / 2;
  snout.rotation.z = Math.PI / 6;
  snout.scale.set(1.05, 0.68, 1);
  snout.position.set(0, 0.12, 1.62);
  snout.castShadow = true;
  headGroup.add(snout);

  // Flared nostril ridges & brow crests
  for (const side of [-1, 1]) {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.72), m.dragonHorn);
    brow.position.set(side * 0.48, 0.48, 0.78);
    brow.rotation.z = side * 0.25;
    brow.rotation.y = side * -0.18;
    headGroup.add(brow);

    // Glowing amber slit eye
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), m.dragonEye);
    eye.position.set(side * 0.54, 0.28, 0.86);
    eye.rotation.y = side * 1.15;
    headGroup.add(eye);

    // Nostril ridge
    const nostril = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.26, 5), m.dragonHorn);
    nostril.position.set(side * 0.22, 0.25, 2.28);
    nostril.rotation.x = -0.9;
    headGroup.add(nostril);

    // Swept-back primary curved crown horns
    const mainHorn = buildCurvedTaper(
      [
        new THREE.Vector3(side * 0.42, 0.5, 0.15),
        new THREE.Vector3(side * 0.82, 0.92, -0.58),
        new THREE.Vector3(side * 1.12, 1.18, -1.55),
        new THREE.Vector3(side * 0.98, 1.48, -2.42),
      ],
      0.2,
      0.02,
      12,
      7,
      m.dragonHorn
    );
    headGroup.add(mainHorn);

    // Secondary lower cheek horns
    const subHorn = buildCurvedTaper(
      [
        new THREE.Vector3(side * 0.56, 0.08, 0.12),
        new THREE.Vector3(side * 0.96, 0.02, -0.55),
        new THREE.Vector3(side * 1.18, 0.14, -1.2),
      ],
      0.13,
      0.015,
      8,
      6,
      m.dragonHorn
    );
    headGroup.add(subHorn);

    // Upper fangs
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.28, 5), m.dragonHorn);
    fang.position.set(side * 0.26, -0.18, 1.98);
    fang.rotation.x = Math.PI;
    headGroup.add(fang);
  }

  // Articulated lower jaw & glowing ember maw
  const jawPivot = new THREE.Group();
  jawPivot.name = 'dragon_jaw';
  jawPivot.position.set(0, -0.14, 0.35);
  headGroup.add(jawPivot);

  const lowerJaw = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.28, 1.92), m.dragonUnderbelly);
  lowerJaw.position.set(0, -0.14, 0.92);
  lowerJaw.castShadow = true;
  jawPivot.add(lowerJaw);

  const chinSpike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 5), m.dragonHorn);
  chinSpike.position.set(0, -0.34, 1.72);
  chinSpike.rotation.x = -2.35;
  jawPivot.add(chinSpike);

  // Inner glowing throat core for Roar & Breath windup
  const throatGlowMesh = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), m.dragonThroat);
  throatGlowMesh.scale.set(0.95, 0.62, 1.4);
  throatGlowMesh.position.set(0, 0.0, 0.55);
  headGroup.add(throatGlowMesh);

  const throatLight = new THREE.PointLight(0xff6014, 0.8, 18, 1.6);
  throatLight.position.set(0, -0.05, 1.45);
  headGroup.add(throatLight);

  // Breath ember cone (visible during Breath windup / discharge)
  const breathConeGeo = new THREE.ConeGeometry(1.1, 6.2, 14, 1, true);
  breathConeGeo.rotateX(-Math.PI / 2);
  breathConeGeo.translate(0, 0, 3.1);
  const breathConeMat = new THREE.MeshBasicMaterial({
    color: 0xff7b1c,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const breathCone = new THREE.Mesh(breathConeGeo, breathConeMat);
  breathCone.position.set(0, -0.08, 1.95);
  headGroup.add(breathCone);

  // ---------- Dual-Segment Webbed Wings with 5 Finger Bones ----------
  function buildWing(side) {
    // side: -1 left, +1 right
    const shoulder = new THREE.Group();
    shoulder.name = side < 0 ? 'wing_left_shoulder' : 'wing_right_shoulder';
    shoulder.position.set(side * 1.48, 0.82, 1.62);

    // Upper wing arm (humerus)
    const upperArm = buildCurvedTaper(
      [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * 2.1, 0.55, -0.2),
        new THREE.Vector3(side * 3.8, 0.9, -0.6),
      ],
      0.34,
      0.24,
      8,
      7,
      m.dragonScale
    );
    shoulder.add(upperArm);

    // Inner wing membrane connecting upper arm to flank
    const innerMem = buildWingMembranePanel(
      new THREE.Vector3(side * 0.1, -0.1, -0.15),
      new THREE.Vector3(side * 3.7, 0.82, -0.58),
      new THREE.Vector3(side * 2.5, -0.4, -3.55),
      new THREE.Vector3(side * -0.1, -0.55, -3.8),
      0.35,
      m.wingMembrane
    );
    shoulder.add(innerMem);

    // Elbow joint (forearm)
    const elbow = new THREE.Group();
    elbow.name = side < 0 ? 'wing_left_elbow' : 'wing_right_elbow';
    elbow.position.set(side * 3.78, 0.9, -0.6);
    shoulder.add(elbow);

    const foreArm = buildCurvedTaper(
      [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * 2.6, 0.48, 0.68),
        new THREE.Vector3(side * 4.85, 0.72, 1.25),
      ],
      0.24,
      0.16,
      8,
      7,
      m.dragonScale
    );
    elbow.add(foreArm);

    // Wrist joint + thumb claw + 5 radiating finger bones + webbed membranes
    const wrist = new THREE.Group();
    wrist.name = side < 0 ? 'wing_left_wrist' : 'wing_right_wrist';
    wrist.position.set(side * 4.85, 0.72, 1.25);
    elbow.add(wrist);

    const thumbClaw = buildCurvedTaper(
      [
        new THREE.Vector3(0, 0.08, 0.1),
        new THREE.Vector3(side * 0.28, 0.45, 0.65),
        new THREE.Vector3(side * 0.15, 0.3, 1.05),
      ],
      0.12,
      0.015,
      6,
      6,
      m.dragonHorn
    );
    wrist.add(thumbClaw);

    // 5 finger tips radiating back & outward from wrist
    const fingerSpecs = [
      { tip: new THREE.Vector3(side * 6.2, -0.05, 0.4), mid: new THREE.Vector3(side * 3.2, 0.15, 0.35), r: 0.12 },
      { tip: new THREE.Vector3(side * 5.8, -0.45, -2.55), mid: new THREE.Vector3(side * 3.0, -0.1, -1.15), r: 0.1 },
      { tip: new THREE.Vector3(side * 4.05, -0.85, -4.95), mid: new THREE.Vector3(side * 2.2, -0.32, -2.35), r: 0.09 },
      { tip: new THREE.Vector3(side * 1.45, -1.05, -5.9), mid: new THREE.Vector3(side * 0.85, -0.42, -2.85), r: 0.08 },
      { tip: new THREE.Vector3(side * -1.45, -1.0, -5.2), mid: new THREE.Vector3(side * -0.75, -0.48, -2.65), r: 0.075 },
    ];

    const fingerGroups = [];
    for (let f = 0; f < fingerSpecs.length; f++) {
      const spec = fingerSpecs[f];
      const fGroup = new THREE.Group();
      const bone = buildCurvedTaper(
        [new THREE.Vector3(0, 0, 0), spec.mid, spec.tip],
        spec.r,
        0.02,
        7,
        5,
        m.dragonHorn
      );
      fGroup.add(bone);
      wrist.add(fGroup);
      fingerGroups.push(fGroup);
    }

    // Webbed membrane panels between consecutive fingers
    for (let f = 0; f < fingerSpecs.length - 1; f++) {
      const a = fingerSpecs[f];
      const b = fingerSpecs[f + 1];
      const panel = buildWingMembranePanel(
        new THREE.Vector3(0, 0, 0),
        a.tip,
        b.tip,
        b.mid.clone().multiplyScalar(0.35),
        0.48,
        m.wingMembrane
      );
      wrist.add(panel);
    }

    // Connecting membrane from 5th finger back toward elbow trailing edge
    const innerBridge = buildWingMembranePanel(
      new THREE.Vector3(0, 0, 0),
      fingerSpecs[4].tip,
      new THREE.Vector3(side * -5.2, -0.95, -4.6),
      new THREE.Vector3(side * -4.85, -0.72, -1.25),
      0.52,
      m.wingMembrane
    );
    wrist.add(innerBridge);

    bodyPivot.add(shoulder);
    return { shoulder, elbow, wrist, fingers: fingerGroups, side };
  }

  const leftWing = buildWing(-1);
  const rightWing = buildWing(1);

  // ---------- Forelimbs & Hindlimbs with Claws ----------
  function buildLeg(side, isFront) {
    const leg = new THREE.Group();
    leg.position.set(side * (isFront ? 1.32 : 1.18), -0.45, isFront ? 1.65 : -2.15);

    const thigh = buildCurvedTaper(
      [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * 0.32, -0.9, isFront ? 0.25 : -0.35),
        new THREE.Vector3(side * 0.22, -1.85, isFront ? -0.1 : -0.75),
      ],
      isFront ? 0.36 : 0.44,
      0.22,
      7,
      6,
      m.dragonScale
    );
    leg.add(thigh);

    const shin = buildCurvedTaper(
      [
        new THREE.Vector3(side * 0.22, -1.85, isFront ? -0.1 : -0.75),
        new THREE.Vector3(side * 0.14, -2.55, isFront ? 0.3 : -0.25),
        new THREE.Vector3(side * 0.12, -2.95, isFront ? 0.72 : 0.18),
      ],
      0.22,
      0.16,
      6,
      6,
      m.dragonScale
    );
    leg.add(shin);

    // Three clawed toes
    const footPos = new THREE.Vector3(side * 0.12, -2.95, isFront ? 0.72 : 0.18);
    for (const toeOffset of [-0.18, 0, 0.18]) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.45, 5), m.dragonHorn);
      claw.position.set(footPos.x + toeOffset, footPos.y - 0.08, footPos.z + 0.24);
      claw.rotation.x = Math.PI * 0.56;
      leg.add(claw);
    }

    bodyPivot.add(leg);
    return leg;
  }

  const legs = {
    frontLeft: buildLeg(-1, true),
    frontRight: buildLeg(1, true),
    rearLeft: buildLeg(-1, false),
    rearRight: buildLeg(1, false),
  };

  // ---------- Tapered 10-Segment Tail + Diamond Spade ----------
  const tailSegments = [];
  let tailParent = bodyPivot;
  const tailCount = 10;
  const tailSegLen = 1.05;

  for (let i = 0; i < tailCount; i++) {
    const t = i / tailCount;
    const pivot = new THREE.Group();
    pivot.name = `tail_seg_${i}`;
    if (i === 0) {
      pivot.position.set(0, -0.18, -3.05);
    } else {
      pivot.position.set(0, 0, -tailSegLen * (1 - (i - 1) * 0.03));
    }

    const rFront = THREE.MathUtils.lerp(1.12, 0.16, t);
    const rBack = THREE.MathUtils.lerp(0.95, 0.12, t);
    const len = tailSegLen * (1 - t * 0.24);

    const segGeo = new THREE.CylinderGeometry(rFront, rBack, len * 1.24, 10);
    segGeo.rotateX(Math.PI / 2);
    const segMesh = new THREE.Mesh(segGeo, m.dragonScale);
    segMesh.position.set(0, 0, -len * 0.5);
    segMesh.castShadow = true;
    segMesh.receiveShadow = true;
    pivot.add(segMesh);

    // Tail spine tapering down the back
    const spineH = Math.max(0.18, 0.72 * (1 - t * 0.75));
    const spine = new THREE.Mesh(new THREE.ConeGeometry(Math.max(0.05, 0.14 * (1 - t * 0.6)), spineH, 4), m.dragonSpine);
    spine.position.set(0, rFront * 0.88 + spineH * 0.3, -len * 0.45);
    spine.rotation.x = -0.5;
    pivot.add(spine);

    tailParent.add(pivot);
    tailSegments.push(pivot);
    tailParent = pivot;
  }

  // Broad diamond spade at the tail tip
  const spadeShape = new THREE.Shape();
  spadeShape.moveTo(0, 0);
  spadeShape.quadraticCurveTo(0.95, -0.65, 1.05, -1.55);
  spadeShape.quadraticCurveTo(0.35, -2.05, 0, -2.65);
  spadeShape.quadraticCurveTo(-0.35, -2.05, -1.05, -1.55);
  spadeShape.quadraticCurveTo(-0.95, -0.65, 0, 0);

  const spadeGeo = new THREE.ExtrudeGeometry(spadeShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  spadeGeo.rotateX(Math.PI / 2);
  spadeGeo.translate(0, 0.07, -0.15);

  const tailSpade = new THREE.Mesh(spadeGeo, m.dragonSpine);
  tailSpade.castShadow = true;
  tailParent.add(tailSpade);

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
