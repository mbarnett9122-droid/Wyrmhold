import * as THREE from 'three';
import { SeededNoise, clamp, lerp, smoothstep, mulberry32 } from './noise.js';

/**
 * Ashmark Volcanic Highlands — 16 km² (4000m x 4000m) chunked streamable terrain.
 * Includes meandering lava channels, glowing vents, obsidian cliffs, and three
 * bespoke stone landmarks: Cinder-Span Bridge, Broken Ash-Gate Ruins, and Wyrmhold Citadel.
 */
export class AshmarkRegion {
  /**
   * @param {THREE.Scene} scene
   * @param {ReturnType<import('../render/materials.js').createMaterialLibrary>} matLib
   * @param {Object} regionData Entry from regions.json
   */
  constructor(scene, matLib, regionData) {
    this.scene = scene;
    this.matLib = matLib;
    this.data = regionData;

    this.worldSize = regionData.worldSizeM || 4000;
    this.halfWorld = this.worldSize * 0.5;
    this.chunkSize = regionData.chunkSizeM || 160;
    this.maxChunkIndex = Math.floor(this.halfWorld / this.chunkSize);
    this.lavaLevel = regionData.elevationRangeM?.lavaLevelM ?? 4.2;

    this.noise = new SeededNoise(918273);
    this.group = new THREE.Group();
    this.group.name = 'ashmark_region';
    this.scene.add(this.group);

    this._chunks = new Map();
    this._currentViewRadius = 5;
    this._currentSegments = 40;
    this._lastCenterCx = Number.NaN;
    this._lastCenterCz = Number.NaN;

    // Animated vent glow halos & brazier flames
    this._ventGlows = [];
    this._brazierFlames = [];
    this._brazierLights = [];

    this._buildLavaPlane();
    this._buildObsidianCliffs();
    this._buildLandmarks();
    this._buildVolcanicVents();

    // Pre-populate central chunks around origin immediately
    this.updateStreaming(new THREE.Vector3(0, 50, 0), this._currentViewRadius, this._currentSegments);
  }

  /**
   * Deterministic heightfield shared by chunks, landmarks, vents, and camera clearance.
   */
  getHeight(x, z) {
    const distOrigin = Math.hypot(x, z);

    // Base rolling volcanic highland + sharp ridged peaks
    const macro = this.noise.fbm2D(x * 0.0011, z * 0.0011, 5);
    const ridges = this.noise.ridged2D(x * 0.0019 + 4.3, z * 0.0019 - 2.1, 4);
    const detail = this.noise.fbm2D(x * 0.0085, z * 0.0085, 3) * 4.5;

    let h = 18 + macro * 52 + ridges * ridges * 128 + detail;

    // Dramatic outer caldera ring framing the 16 km² Ashmark basin
    const rimFactor = smoothstep(520, 1750, distOrigin);
    h += rimFactor * (95 + ridges * 85);

    // Carve primary glowing lava rift flowing under Cinder-Span Bridge near (0, 72)
    const riftCurve = Math.sin(x * 0.011) * 28 + Math.cos(x * 0.0045) * 34;
    const distToRift = Math.abs(z - (72 + riftCurve));
    const riftMask = 1.0 - smoothstep(14, 52, distToRift);
    h = lerp(h, -9.5, riftMask * 0.96);

    // Secondary lava fissure winding east-north-east
    const rift2Curve = Math.sin(z * 0.013 + 1.2) * 32;
    const distToRift2 = Math.abs(x - (-155 + rift2Curve));
    const rift2Mask = 1.0 - smoothstep(12, 44, distToRift2);
    h = lerp(h, -8.5, rift2Mask * 0.9);

    // Carve central scenic caldera amphitheater so dragon silhouette pops cleanly
    const basinMask = 1.0 - smoothstep(85, 290, distOrigin);
    h = lerp(h, Math.min(h, 24 + macro * 10), basinMask * 0.55);

    // Flatten plateau beneath Wyrmhold Citadel at (148, -162)
    const citDist = Math.hypot(x - 148, z - -162);
    if (citDist < 72) {
      const plateauT = 1.0 - smoothstep(26, 72, citDist);
      h = lerp(h, 66, plateauT);
    }

    // Flatten small terrace beneath Broken Ash-Gate Ruins at (-96, -38)
    const ruinDist = Math.hypot(x - -96, z - -38);
    if (ruinDist < 42) {
      const ruinT = 1.0 - smoothstep(16, 42, ruinDist);
      h = lerp(h, 31, ruinT);
    }

    // World edge clamp fade
    const edgeDist = Math.max(Math.abs(x), Math.abs(z));
    if (edgeDist > this.halfWorld - 140) {
      const edgeT = smoothstep(this.halfWorld - 140, this.halfWorld, edgeDist);
      h += edgeT * 65;
    }

    return h;
  }

  _chunkKey(cx, cz) {
    return `${cx},${cz}`;
  }

  _buildChunkMesh(cx, cz, segments) {
    const size = this.chunkSize;
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const originX = cx * size;
    const originZ = cz * size;

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + originX;
      const wz = pos.getZ(i) + originZ;
      const wy = this.getHeight(wx, wz);
      pos.setY(i, wy);
    }

    geo.computeVertexNormals();
    const norm = geo.attributes.normal;

    const cAsh = new THREE.Color(0x473f3b);
    const cBasalt = new THREE.Color(0x282425);
    const cScorch = new THREE.Color(0x1f120e);
    const cHigh = new THREE.Color(0x5c534c);
    const cEmber = new THREE.Color(0x7c2d12);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const ny = norm.getY(i);
      const slope = 1.0 - ny;

      tmp.copy(cAsh);

      // Steep slopes expose dark volcanic basalt
      const basaltMix = smoothstep(0.14, 0.42, slope);
      tmp.lerp(cBasalt, basaltMix);

      // High ridges collect paler dry ash
      const highMix = smoothstep(75, 170, y);
      tmp.lerp(cHigh, highMix * 0.65);

      // Near lava shoreline: scorched rock + subtle ember glow reflection
      const shoreMix = 1.0 - smoothstep(this.lavaLevel - 2.0, this.lavaLevel + 9.5, y);
      tmp.lerp(cScorch, shoreMix * 0.85);
      const rimGlow = 1.0 - smoothstep(this.lavaLevel - 0.5, this.lavaLevel + 3.2, y);
      tmp.lerp(cEmber, rimGlow * 0.42);

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mesh = new THREE.Mesh(geo, this.matLib.materials.ashTerrain);
    mesh.position.set(originX, 0, originZ);
    mesh.receiveShadow = true;
    mesh.castShadow = Math.hypot(cx, cz) <= 3;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.name = `chunk_${cx}_${cz}`;

    return mesh;
  }

  /**
   * Stream terrain chunks in a square ring around camera/focus position.
   */
  updateStreaming(focusPos, viewRadius, segments) {
    const cx = Math.floor(focusPos.x / this.chunkSize + 0.5);
    const cz = Math.floor(focusPos.z / this.chunkSize + 0.5);

    const settingsChanged =
      viewRadius !== this._currentViewRadius || segments !== this._currentSegments;

    if (!settingsChanged && cx === this._lastCenterCx && cz === this._lastCenterCz) {
      return;
    }

    if (segments !== this._currentSegments) {
      for (const mesh of this._chunks.values()) {
        this.group.remove(mesh);
        mesh.geometry.dispose();
      }
      this._chunks.clear();
    }

    this._currentViewRadius = viewRadius;
    this._currentSegments = segments;
    this._lastCenterCx = cx;
    this._lastCenterCz = cz;

    const needed = new Set();
    for (let dz = -viewRadius; dz <= viewRadius; dz++) {
      for (let dx = -viewRadius; dx <= viewRadius; dx++) {
        const ncx = cx + dx;
        const ncz = cz + dz;
        if (Math.abs(ncx) > this.maxChunkIndex || Math.abs(ncz) > this.maxChunkIndex) continue;

        const key = this._chunkKey(ncx, ncz);
        needed.add(key);

        if (!this._chunks.has(key)) {
          const mesh = this._buildChunkMesh(ncx, ncz, segments);
          this._chunks.set(key, mesh);
          this.group.add(mesh);
        }
      }
    }

    // Evict chunks outside streaming ring
    for (const [key, mesh] of this._chunks.entries()) {
      if (!needed.has(key)) {
        this.group.remove(mesh);
        mesh.geometry.dispose();
        this._chunks.delete(key);
      }
    }
  }

  getActiveChunkCount() {
    return this._chunks.size;
  }

  _buildLavaPlane() {
    const lavaGeo = new THREE.PlaneGeometry(this.worldSize, this.worldSize, 1, 1);
    lavaGeo.rotateX(-Math.PI / 2);
    this.lavaMesh = new THREE.Mesh(lavaGeo, this.matLib.materials.glowingLava);
    this.lavaMesh.position.y = this.lavaLevel;
    this.lavaMesh.receiveShadow = false;
    this.lavaMesh.name = 'ashmark_lava_channels';
    this.group.add(this.lavaMesh);
  }

  _buildObsidianCliffs() {
    const rng = mulberry32(77123);
    const spireGeo = new THREE.ConeGeometry(1, 1, 6);
    spireGeo.translate(0, 0.5, 0);

    const count = 140;
    const inst = new THREE.InstancedMesh(spireGeo, this.matLib.materials.obsidianCliff, count);
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.name = 'obsidian_cliffs';

    const dummy = new THREE.Object3D();
    let placed = 0;

    for (let i = 0; i < count * 3 && placed < count; i++) {
      const angle = rng() * Math.PI * 2;
      const dist = 120 + Math.pow(rng(), 0.72) * 820;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const y = this.getHeight(x, z);

      // Keep clear of lava center, bridge, ruins, citadel
      if (y < this.lavaLevel + 5.5) continue;
      if (Math.hypot(x - 148, z - -162) < 62) continue;
      if (Math.hypot(x - -96, z - -38) < 38) continue;
      if (Math.abs(x) < 42 && Math.abs(z - 72) < 50) continue;

      const rad = 5 + rng() * 14;
      const height = 18 + rng() * 58;
      dummy.position.set(x, y - 4, z);
      dummy.rotation.set(
        (rng() - 0.5) * 0.28,
        rng() * Math.PI * 2,
        (rng() - 0.5) * 0.28
      );
      dummy.scale.set(rad, height, rad * (0.75 + rng() * 0.5));
      dummy.updateMatrix();
      inst.setMatrixAt(placed, dummy.matrix);
      placed += 1;
    }

    inst.count = placed;
    inst.instanceMatrix.needsUpdate = true;
    this.group.add(inst);
  }

  _buildLandmarks() {
    this._buildCinderSpanBridge(0, 72);
    this._buildBrokenAshGate(-96, -38);
    this._buildWyrmholdCitadel(148, -162);
  }

  _buildCinderSpanBridge(x, z) {
    const bridge = new THREE.Group();
    bridge.name = 'landmark_cinder_span_bridge';
    bridge.position.set(x, this.lavaLevel + 18, z);

    const mat = this.matLib.materials.wetStone;
    const basalt = this.matLib.materials.volcanicBasalt;

    // Arched roadway deck spanning north-south over the glowing lava rift
    const spanLength = 96;
    const segments = 14;
    for (let i = 0; i < segments; i++) {
      const t = (i / (segments - 1)) - 0.5;
      const archY = (1 - t * t * 4) * 7.5;
      const block = new THREE.Mesh(new THREE.BoxGeometry(11.5, 2.6, spanLength / segments + 0.8), mat);
      block.position.set(0, archY, t * spanLength);
      block.rotation.x = t * 0.28;
      block.castShadow = true;
      block.receiveShadow = true;
      bridge.add(block);

      // Low crenellated parapet posts
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.4, 2.2), basalt);
        post.position.set(side * 5.2, archY + 2.1, t * spanLength);
        post.castShadow = true;
        bridge.add(post);
      }
    }

    // Two massive anchor pylons plunging into the lava
    for (const pz of [-26, 26]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(14, 34, 8.5), basalt);
      pillar.position.set(0, -14, pz);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      bridge.add(pillar);

      // Flanking bridge braziers
      for (const side of [-1, 1]) {
        this._addBrazier(bridge, side * 5.2, 8.5, pz, 0.9);
      }
    }

    // Subtle orange bounce light from lava underneath the arch
    const lavaGlow = new THREE.PointLight(0xff5a18, 22, 95, 1.5);
    lavaGlow.position.set(0, -11, 0);
    bridge.add(lavaGlow);

    this.group.add(bridge);
  }

  _buildBrokenAshGate(x, z) {
    const ruin = new THREE.Group();
    ruin.name = 'landmark_broken_ash_gate';
    const baseY = this.getHeight(x, z);
    ruin.position.set(x, baseY, z);
    ruin.rotation.y = 0.52;

    const stone = this.matLib.materials.wetStone;
    const basalt = this.matLib.materials.volcanicBasalt;

    // Two towering gatehouse columns
    const leftCol = new THREE.Mesh(new THREE.BoxGeometry(4.2, 26, 4.2), stone);
    leftCol.position.set(-9, 12, 0);
    leftCol.castShadow = true;
    leftCol.receiveShadow = true;
    ruin.add(leftCol);

    const rightCol = new THREE.Mesh(new THREE.BoxGeometry(4.2, 20, 4.2), stone);
    rightCol.position.set(9, 9, 0);
    rightCol.rotation.z = -0.05;
    rightCol.castShadow = true;
    rightCol.receiveShadow = true;
    ruin.add(rightCol);

    // Fractured lintel slab resting unevenly
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(17.5, 3.2, 3.6), basalt);
    lintel.position.set(-2.2, 22.8, 0.3);
    lintel.rotation.z = -0.14;
    lintel.castShadow = true;
    ruin.add(lintel);

    // Fallen monolith & scattered ring pillars
    const fallen = new THREE.Mesh(new THREE.BoxGeometry(3.4, 14, 3.4), stone);
    fallen.position.set(16, 1.6, 6);
    fallen.rotation.set(0.2, 0.5, 1.38);
    fallen.castShadow = true;
    ruin.add(fallen);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 5 + (i % 3) * 3.5, 7), basalt);
      col.position.set(Math.cos(a) * 20, 2.2, Math.sin(a) * 20);
      col.castShadow = true;
      col.receiveShadow = true;
      ruin.add(col);
    }

    this._addBrazier(ruin, -9, 25.5, 0, 1.0);
    this.group.add(ruin);
  }

  _buildWyrmholdCitadel(x, z) {
    const cit = new THREE.Group();
    cit.name = 'landmark_wyrmhold_citadel';
    const baseY = this.getHeight(x, z);
    cit.position.set(x, baseY, z);
    cit.rotation.y = -0.68;

    const stone = this.matLib.materials.wetStone;
    const basalt = this.matLib.materials.volcanicBasalt;
    const obsidian = this.matLib.materials.obsidianCliff;

    // Stepped hexagonal plinth foundation
    const base = new THREE.Mesh(new THREE.CylinderGeometry(34, 42, 16, 8), basalt);
    base.position.y = 4;
    base.castShadow = true;
    base.receiveShadow = true;
    cit.add(base);

    const curtain = new THREE.Mesh(new THREE.CylinderGeometry(28, 31, 18, 8), stone);
    curtain.position.y = 19;
    curtain.castShadow = true;
    curtain.receiveShadow = true;
    cit.add(curtain);

    // Central soaring Wyrmhold keep spire
    const keep = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 13.5, 62, 6), stone);
    keep.position.y = 46;
    keep.castShadow = true;
    keep.receiveShadow = true;
    cit.add(keep);

    const crown = new THREE.Mesh(new THREE.ConeGeometry(12.2, 24, 6), obsidian);
    crown.position.y = 87;
    crown.castShadow = true;
    cit.add(crown);

    // Four buttressed corner watchtowers with beacon braziers
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const tx = Math.cos(a) * 26;
      const tz = Math.sin(a) * 26;

      const tower = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 6.2, 42, 7), basalt);
      tower.position.set(tx, 34, tz);
      tower.castShadow = true;
      tower.receiveShadow = true;
      cit.add(tower);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(5.6, 11, 7), obsidian);
      cap.position.set(tx, 60, tz);
      cap.castShadow = true;
      cit.add(cap);

      this._addBrazier(cit, tx, 54.5, tz, 1.4, true);
    }

    // Dragon roosting ring landing platform overlooking the basin
    const roost = new THREE.Mesh(new THREE.CylinderGeometry(16, 14, 3, 12), basalt);
    roost.position.set(0, 29, 28);
    roost.castShadow = true;
    roost.receiveShadow = true;
    cit.add(roost);

    this.group.add(cit);
  }

  _addBrazier(parent, x, y, z, scale = 1.0, addLight = false) {
    const bowl = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4 * scale, 0.8 * scale, 1.1 * scale, 6),
      this.matLib.materials.obsidianCliff
    );
    bowl.position.set(x, y, z);
    parent.add(bowl);

    const flame = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.95 * scale, 1),
      this.matLib.materials.brazierFire
    );
    flame.position.set(x, y + 1.2 * scale, z);
    flame.scale.set(0.85, 1.45, 0.85);
    parent.add(flame);
    this._brazierFlames.push({ mesh: flame, baseY: flame.position.y, phase: Math.random() * Math.PI * 2 });

    if (addLight) {
      const light = new THREE.PointLight(0xff741e, 34, 130, 1.4);
      light.position.set(x, y + 2.4 * scale, z);
      parent.add(light);
      this._brazierLights.push({ light, baseIntensity: 34, phase: Math.random() * Math.PI * 2 });
    }
  }

  _buildVolcanicVents() {
    const ventPositions = [
      { x: 46, z: 32 },
      { x: -58, z: 48 },
      { x: 92, z: -42 },
      { x: -135, z: 18 },
      { x: 30, z: -85 },
      { x: -34, z: 128 },
    ];

    const craterGeo = new THREE.ConeGeometry(8.5, 6.2, 8, 1, true);
    const glowGeo = new THREE.CircleGeometry(3.8, 14);
    glowGeo.rotateX(-Math.PI / 2);

    ventPositions.forEach((vp, idx) => {
      const y = Math.max(this.lavaLevel + 1.5, this.getHeight(vp.x, vp.z));
      const cone = new THREE.Mesh(craterGeo, this.matLib.materials.volcanicBasalt);
      cone.position.set(vp.x, y + 1.8, vp.z);
      cone.castShadow = true;
      cone.receiveShadow = true;
      this.group.add(cone);

      const glow = new THREE.Mesh(glowGeo, this.matLib.materials.brazierFire);
      glow.position.set(vp.x, y + 4.3, vp.z);
      this.group.add(glow);

      this._ventGlows.push({ mesh: glow, phase: idx * 1.15 });
    });
  }

  update(dt, elapsed) {
    // Flicker citadel/bridge braziers
    for (let i = 0; i < this._brazierFlames.length; i++) {
      const bf = this._brazierFlames[i];
      const f = 0.85 + Math.sin(elapsed * 8.5 + bf.phase) * 0.16 + Math.cos(elapsed * 13.2 + bf.phase) * 0.08;
      bf.mesh.scale.set(0.85 * f, 1.45 * (0.9 + f * 0.18), 0.85 * f);
      bf.mesh.rotation.y += dt * 1.4;
    }

    for (let i = 0; i < this._brazierLights.length; i++) {
      const bl = this._brazierLights[i];
      bl.light.intensity = bl.baseIntensity * (0.86 + Math.sin(elapsed * 7.2 + bl.phase) * 0.18);
    }

    // Pulse volcanic vent cores
    for (let i = 0; i < this._ventGlows.length; i++) {
      const v = this._ventGlows[i];
      const s = 0.88 + Math.sin(elapsed * 2.1 + v.phase) * 0.16;
      v.mesh.scale.set(s, 1, s);
    }
  }

  dispose() {
    for (const mesh of this._chunks.values()) {
      mesh.geometry.dispose();
    }
    this._chunks.clear();
    this.scene.remove(this.group);
  }
}
