import * as THREE from 'three';

/**
 * Procedural PBR texture factory producing paired albedo, Sobel normal,
 * roughness, and emissive canvas maps for dragons and the Ashmark volcanic world.
 */

// Texture builders draw in a fixed logical space of 256 units. ACTIVE_SCALE is how
// many device pixels each unit covers, so the same art renders sharper without its
// layout changing. Set once per library by configureTextures() before any builder runs.
let ACTIVE_SCALE = 1;
let ACTIVE_ANISO = 4;

function configureTextures(textureScale, maxAnisotropy) {
  ACTIVE_SCALE = Math.max(1, Math.round(textureScale));
  ACTIVE_ANISO = Math.max(1, Math.min(maxAnisotropy, 16));
}

/** Scale a speckle or particle count so its density stays constant at any resolution. */
function density(count) {
  return Math.round(count * ACTIVE_SCALE * ACTIVE_SCALE);
}

/** Plain canvas sized in device pixels. */
function createRawCanvas(pixels) {
  const canvas = document.createElement('canvas');
  canvas.width = pixels;
  canvas.height = pixels;
  return canvas;
}

/** Logical canvas: `size` units drawn onto a backing store of size * ACTIVE_SCALE pixels. */
function createCanvas(size) {
  const canvas = createRawCanvas(size * ACTIVE_SCALE);
  const ctx = canvas.getContext('2d');
  ctx.scale(ACTIVE_SCALE, ACTIVE_SCALE);
  return canvas;
}

function hash2D(x, y, seed = 17) {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Generate a seamless-ish Sobel tangent-space normal map from a grayscale height canvas.
 */
function heightCanvasToNormalTexture(heightCanvas, strength = 2.6, repeat = 1) {
  const size = heightCanvas.width;
  const ctx = heightCanvas.getContext('2d');
  const src = ctx.getImageData(0, 0, size, size).data;

  const outCanvas = createRawCanvas(size);
  const outCtx = outCanvas.getContext('2d');
  const out = outCtx.createImageData(size, size);
  const dst = out.data;
  const effStrength = strength * ACTIVE_SCALE;

  const sample = (x, y) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return src[(wy * size + wx) * 4] / 255;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * effStrength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * effStrength;
      const dz = 1.0;

      const invLen = 1 / Math.hypot(dx, dy, dz);
      const idx = (y * size + x) * 4;
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(out, 0, 0);
  const tex = new THREE.CanvasTexture(outCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = ACTIVE_ANISO;
  return tex;
}

function finalizeTexture(canvas, isColor = true, repeatX = 1, repeatY = repeatX) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = ACTIVE_ANISO;
  return tex;
}

function buildDragonScaleMaps() {
  const size = 256;
  const albedo = createCanvas(size);
  const rough = createCanvas(size);
  const height = createCanvas(size);

  const aCtx = albedo.getContext('2d');
  const rCtx = rough.getContext('2d');
  const hCtx = height.getContext('2d');

  aCtx.fillStyle = '#1b1615';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#999999';
  rCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#121212';
  hCtx.fillRect(0, 0, size, size);

  const rows = 12;
  const cols = 10;
  const cellW = size / cols;
  const cellH = size / rows;

  for (let row = -1; row <= rows + 1; row++) {
    const offsetX = (row & 1) * (cellW * 0.5);
    for (let col = -1; col <= cols + 1; col++) {
      const cx = col * cellW + offsetX;
      const cy = row * cellH;
      const jitter = hash2D(col, row, 5);
      const radX = cellW * 0.62;
      const radY = cellH * 0.86;

      // Height plate dome
      const hGrad = hCtx.createRadialGradient(cx, cy - radY * 0.12, radX * 0.1, cx, cy, radY);
      hGrad.addColorStop(0, '#ffffff');
      hGrad.addColorStop(0.65, '#b8b8b8');
      hGrad.addColorStop(0.95, '#303030');
      hGrad.addColorStop(1, '#080808');

      hCtx.beginPath();
      hCtx.moveTo(cx, cy - radY * 0.9);
      hCtx.quadraticCurveTo(cx + radX, cy - radY * 0.15, cx, cy + radY * 0.92);
      hCtx.quadraticCurveTo(cx - radX, cy - radY * 0.15, cx, cy - radY * 0.9);
      hCtx.fillStyle = hGrad;
      hCtx.fill();

      // Albedo obsidian plate with warm bronze-ember rim
      const baseLum = 36 + Math.floor(jitter * 24);
      const aGrad = aCtx.createRadialGradient(cx, cy - radY * 0.15, 2, cx, cy, radY);
      aGrad.addColorStop(0, `rgb(${baseLum + 18}, ${baseLum + 8}, ${baseLum + 4})`);
      aGrad.addColorStop(0.68, `rgb(${baseLum}, ${baseLum - 5}, ${baseLum - 7})`);
      aGrad.addColorStop(0.92, jitter > 0.72 ? '#7c341a' : '#241c1a');
      aGrad.addColorStop(1, '#120d0c');

      aCtx.beginPath();
      aCtx.moveTo(cx, cy - radY * 0.9);
      aCtx.quadraticCurveTo(cx + radX, cy - radY * 0.15, cx, cy + radY * 0.92);
      aCtx.quadraticCurveTo(cx - radX, cy - radY * 0.15, cx, cy - radY * 0.9);
      aCtx.fillStyle = aGrad;
      aCtx.fill();

      // Roughness: center smoother/sheen, edges rougher
      const rGrad = rCtx.createRadialGradient(cx, cy - radY * 0.1, 1, cx, cy, radY);
      const rVal = 82 + Math.floor(jitter * 42);
      rGrad.addColorStop(0, `rgb(${rVal}, ${rVal}, ${rVal})`);
      rGrad.addColorStop(0.75, 'rgb(138, 138, 138)');
      rGrad.addColorStop(1, 'rgb(228, 228, 228)');

      rCtx.beginPath();
      rCtx.moveTo(cx, cy - radY * 0.9);
      rCtx.quadraticCurveTo(cx + radX, cy - radY * 0.15, cx, cy + radY * 0.92);
      rCtx.quadraticCurveTo(cx - radX, cy - radY * 0.15, cx, cy - radY * 0.9);
      rCtx.fillStyle = rGrad;
      rCtx.fill();
    }
  }

  return {
    map: finalizeTexture(albedo, true, 2, 2),
    normalMap: heightCanvasToNormalTexture(height, 3.2, 2),
    roughnessMap: finalizeTexture(rough, false, 2, 2),
  };
}

function buildWingMembraneMaps() {
  const size = 256;
  const albedo = createCanvas(size);
  const rough = createCanvas(size);
  const height = createCanvas(size);
  const emissive = createCanvas(size);

  const aCtx = albedo.getContext('2d');
  const rCtx = rough.getContext('2d');
  const hCtx = height.getContext('2d');
  const eCtx = emissive.getContext('2d');

  // Rich leathery russet-umber gradient
  const grad = aCtx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#4d1f15');
  grad.addColorStop(0.55, '#6b2a19');
  grad.addColorStop(1, '#3b1812');
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#a8a8a8';
  rCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#180502';
  eCtx.fillRect(0, 0, size, size);

  // Subtle translucent inner glow where membrane thins
  const eGrad = eCtx.createRadialGradient(size * 0.45, size * 0.45, 16, size * 0.5, size * 0.5, size * 0.65);
  eGrad.addColorStop(0, '#5a1909');
  eGrad.addColorStop(0.6, '#2a0b04');
  eGrad.addColorStop(1, '#090201');
  eCtx.fillStyle = eGrad;
  eCtx.fillRect(0, 0, size, size);

  // Crease ribs & branching veins
  for (let i = 0; i < density(28); i++) {
    const startX = hash2D(i, 1, 9) * size;
    const startY = hash2D(i, 2, 9) * size;
    const endX = startX + (hash2D(i, 3, 9) - 0.5) * 140;
    const endY = startY + (hash2D(i, 4, 9) - 0.5) * 140;
    const ctrlX = (startX + endX) * 0.5 + (hash2D(i, 5, 9) - 0.5) * 40;
    const ctrlY = (startY + endY) * 0.5 + (hash2D(i, 6, 9) - 0.5) * 40;

    aCtx.strokeStyle = i % 3 === 0 ? 'rgba(32, 12, 9, 0.55)' : 'rgba(165, 72, 34, 0.25)';
    aCtx.lineWidth = i % 4 === 0 ? 2.4 : 1.1;
    aCtx.beginPath();
    aCtx.moveTo(startX, startY);
    aCtx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
    aCtx.stroke();

    hCtx.strokeStyle = i % 3 === 0 ? 'rgba(210, 210, 210, 0.6)' : 'rgba(90, 90, 90, 0.45)';
    hCtx.lineWidth = i % 4 === 0 ? 2.6 : 1.2;
    hCtx.beginPath();
    hCtx.moveTo(startX, startY);
    hCtx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
    hCtx.stroke();

    rCtx.strokeStyle = 'rgba(195, 195, 195, 0.4)';
    rCtx.lineWidth = 1.6;
    rCtx.beginPath();
    rCtx.moveTo(startX, startY);
    rCtx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
    rCtx.stroke();
  }

  // Fine skin pores / grain
  for (let i = 0; i < density(650); i++) {
    const px = hash2D(i, 7, 13) * size;
    const py = hash2D(i, 8, 13) * size;
    const alpha = 0.08 + hash2D(i, 9, 13) * 0.14;
    aCtx.fillStyle = `rgba(25, 10, 8, ${alpha})`;
    aCtx.fillRect(px, py, 2, 2);
    hCtx.fillStyle = `rgba(60, 60, 60, ${alpha * 1.4})`;
    hCtx.fillRect(px, py, 2, 2);
  }

  return {
    map: finalizeTexture(albedo, true, 1, 1),
    normalMap: heightCanvasToNormalTexture(height, 1.9, 1),
    roughnessMap: finalizeTexture(rough, false, 1, 1),
    emissiveMap: finalizeTexture(emissive, true, 1, 1),
  };
}

function buildVolcanicBasaltMaps() {
  const size = 256;
  const albedo = createCanvas(size);
  const rough = createCanvas(size);
  const height = createCanvas(size);

  const aCtx = albedo.getContext('2d');
  const rCtx = rough.getContext('2d');
  const hCtx = height.getContext('2d');

  aCtx.fillStyle = '#292524';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#7f7f7f';
  hCtx.fillRect(0, 0, size, size);

  // Columnar fracture striations
  for (let i = 0; i < density(16); i++) {
    const x = (i / 16) * size;
    const w = size / 16;
    const lum = 34 + Math.floor(hash2D(i, 2, 21) * 28);
    aCtx.fillStyle = `rgba(${lum + 4}, ${lum + 1}, ${lum}, 0.55)`;
    aCtx.fillRect(x, 0, w - 2, size);

    const hLum = 90 + Math.floor(hash2D(i, 5, 21) * 110);
    hCtx.fillStyle = `rgba(${hLum}, ${hLum}, ${hLum}, 0.55)`;
    hCtx.fillRect(x, 0, w - 2, size);

    aCtx.fillStyle = 'rgba(12, 10, 10, 0.72)';
    aCtx.fillRect(x + w - 2, 0, 2, size);
    hCtx.fillStyle = '#181818';
    hCtx.fillRect(x + w - 2, 0, 2, size);
  }

  // Horizontal cracks and ash speckles
  for (let i = 0; i < density(42); i++) {
    const y = hash2D(i, 1, 29) * size;
    const x = hash2D(i, 2, 29) * size;
    const len = 18 + hash2D(i, 3, 29) * 52;
    aCtx.strokeStyle = i % 3 === 0 ? 'rgba(102, 92, 84, 0.28)' : 'rgba(10, 8, 8, 0.65)';
    aCtx.lineWidth = 1.4;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + len, y + (hash2D(i, 4, 29) - 0.5) * 14);
    aCtx.stroke();

    hCtx.strokeStyle = 'rgba(20, 20, 20, 0.75)';
    hCtx.beginPath();
    hCtx.moveTo(x, y);
    hCtx.lineTo(x + len, y + (hash2D(i, 4, 29) - 0.5) * 14);
    hCtx.stroke();
  }

  for (let i = 0; i < density(900); i++) {
    const px = hash2D(i, 4, 31) * size;
    const py = hash2D(i, 6, 31) * size;
    const bright = hash2D(i, 8, 31) > 0.5 ? 62 : 24;
    aCtx.fillStyle = `rgba(${bright}, ${bright - 2}, ${bright - 4}, 0.24)`;
    aCtx.fillRect(px, py, 3, 3);
    const rv = 155 + Math.floor(hash2D(i, 9, 31) * 85);
    rCtx.fillStyle = `rgba(${rv}, ${rv}, ${rv}, 0.35)`;
    rCtx.fillRect(px, py, 4, 4);
  }

  return {
    map: finalizeTexture(albedo, true, 3, 3),
    normalMap: heightCanvasToNormalTexture(height, 2.8, 3),
    roughnessMap: finalizeTexture(rough, false, 3, 3),
  };
}

function buildAshGroundMaps() {
  const size = 256;
  const albedo = createCanvas(size);
  const rough = createCanvas(size);
  const height = createCanvas(size);

  const aCtx = albedo.getContext('2d');
  const rCtx = rough.getContext('2d');
  const hCtx = height.getContext('2d');

  aCtx.fillStyle = '#36302d';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#7c7c7c';
  hCtx.fillRect(0, 0, size, size);

  // Wind-rippled ash bands
  for (let y = 0; y < size; y++) {
    const wave = Math.sin((y / size) * Math.PI * 16) * 0.5 + 0.5;
    const hVal = Math.floor(96 + wave * 64);
    hCtx.fillStyle = `rgba(${hVal}, ${hVal}, ${hVal}, 0.28)`;
    hCtx.fillRect(0, y, size, 1);

    const aLum = Math.floor(46 + wave * 20);
    aCtx.fillStyle = `rgba(${aLum + 5}, ${aLum + 1}, ${aLum - 2}, 0.25)`;
    aCtx.fillRect(0, y, size, 1);
  }

  // Scattered cinder pebbles & sulfur dust
  for (let i = 0; i < density(1200); i++) {
    const px = hash2D(i, 3, 41) * size;
    const py = hash2D(i, 5, 41) * size;
    const rad = 0.8 + hash2D(i, 7, 41) * 2.6;
    const pick = hash2D(i, 9, 41);
    if (pick > 0.96) {
      aCtx.fillStyle = 'rgba(130, 82, 34, 0.35)';
    } else if (pick > 0.5) {
      aCtx.fillStyle = 'rgba(78, 70, 66, 0.32)';
    } else {
      aCtx.fillStyle = 'rgba(26, 22, 20, 0.4)';
    }
    aCtx.beginPath();
    aCtx.arc(px, py, rad, 0, Math.PI * 2);
    aCtx.fill();

    const hCol = pick > 0.5 ? 200 : 50;
    hCtx.fillStyle = `rgba(${hCol}, ${hCol}, ${hCol}, 0.25)`;
    hCtx.beginPath();
    hCtx.arc(px, py, rad, 0, Math.PI * 2);
    hCtx.fill();
  }

  return {
    map: finalizeTexture(albedo, true, 14, 14),
    normalMap: heightCanvasToNormalTexture(height, 1.8, 14),
    roughnessMap: finalizeTexture(rough, false, 14, 14),
  };
}

function buildGlowingLavaMaps() {
  const size = 256;
  const albedo = createCanvas(size);
  const emissive = createCanvas(size);
  const rough = createCanvas(size);

  const aCtx = albedo.getContext('2d');
  const eCtx = emissive.getContext('2d');
  const rCtx = rough.getContext('2d');

  // Hot molten core background
  aCtx.fillStyle = '#ff6b14';
  aCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#ff5a0e';
  eCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#484848';
  rCtx.fillRect(0, 0, size, size);

  // Bright magma veins
  for (let i = 0; i < density(48); i++) {
    const cx = hash2D(i, 2, 53) * size;
    const cy = hash2D(i, 4, 53) * size;
    const rad = 18 + hash2D(i, 6, 53) * 44;
    const g = eCtx.createRadialGradient(cx, cy, 2, cx, cy, rad);
    g.addColorStop(0, 'rgba(255, 232, 130, 0.92)');
    g.addColorStop(0.35, 'rgba(255, 118, 22, 0.72)');
    g.addColorStop(1, 'rgba(180, 32, 4, 0)');
    eCtx.fillStyle = g;
    eCtx.beginPath();
    eCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    eCtx.fill();

    aCtx.fillStyle = g;
    aCtx.beginPath();
    aCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Cooled basalt crust islands
  for (let i = 0; i < density(34); i++) {
    const cx = hash2D(i, 1, 61) * size;
    const cy = hash2D(i, 3, 61) * size;
    const rx = 12 + hash2D(i, 5, 61) * 32;
    const ry = 8 + hash2D(i, 7, 61) * 24;
    const rot = hash2D(i, 8, 61) * Math.PI;

    aCtx.save();
    aCtx.translate(cx, cy);
    aCtx.rotate(rot);
    aCtx.fillStyle = '#201512';
    aCtx.beginPath();
    aCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    aCtx.fill();
    aCtx.restore();

    eCtx.save();
    eCtx.translate(cx, cy);
    eCtx.rotate(rot);
    eCtx.fillStyle = 'rgba(10, 2, 0, 0.94)';
    eCtx.beginPath();
    eCtx.ellipse(0, 0, rx * 0.88, ry * 0.88, 0, 0, Math.PI * 2);
    eCtx.fill();
    eCtx.restore();

    rCtx.save();
    rCtx.translate(cx, cy);
    rCtx.rotate(rot);
    rCtx.fillStyle = '#e5e5e5';
    rCtx.beginPath();
    rCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    rCtx.fill();
    rCtx.restore();
  }

  return {
    map: finalizeTexture(albedo, true, 6, 6),
    emissiveMap: finalizeTexture(emissive, true, 6, 6),
    roughnessMap: finalizeTexture(rough, false, 6, 6),
  };
}

function buildWetStoneMaps() {
  const size = 256;
  const albedo = createCanvas(size);
  const rough = createCanvas(size);
  const height = createCanvas(size);

  const aCtx = albedo.getContext('2d');
  const rCtx = rough.getContext('2d');
  const hCtx = height.getContext('2d');

  aCtx.fillStyle = '#333130';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#707070';
  rCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  // Carved masonry block pattern
  const rows = 6;
  const cols = 4;
  const bw = size / cols;
  const bh = size / rows;
  for (let r = 0; r < rows; r++) {
    const ox = (r & 1) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * bw + ox;
      const y = r * bh;
      const lum = 44 + Math.floor(hash2D(c, r, 73) * 26);
      aCtx.fillStyle = `rgb(${lum}, ${lum - 1}, ${lum - 2})`;
      aCtx.fillRect(x + 2, y + 2, bw - 4, bh - 4);

      hCtx.fillStyle = `rgb(${155 + Math.floor(hash2D(c, r, 79) * 50)}, ${155}, ${155})`;
      hCtx.fillRect(x + 3, y + 3, bw - 6, bh - 6);

      // Mortar seam
      aCtx.strokeStyle = '#181615';
      aCtx.lineWidth = 3;
      aCtx.strokeRect(x + 1, y + 1, bw - 2, bh - 2);
      hCtx.strokeStyle = '#1a1a1a';
      hCtx.lineWidth = 3;
      hCtx.strokeRect(x + 1, y + 1, bw - 2, bh - 2);

      // Glossy damp puddle patches
      const pVal = hash2D(c, r, 83) > 0.45 ? 36 : 145;
      rCtx.fillStyle = `rgb(${pVal}, ${pVal}, ${pVal})`;
      rCtx.fillRect(x + 4, y + 4, bw - 8, bh - 8);
    }
  }

  return {
    map: finalizeTexture(albedo, true, 3, 3),
    normalMap: heightCanvasToNormalTexture(height, 2.5, 3),
    roughnessMap: finalizeTexture(rough, false, 3, 3),
  };
}

function buildEyeIrisTexture() {
  const size = 128;
  const canvas = createCanvas(size);
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.48);
  grad.addColorStop(0, '#fff29c');
  grad.addColorStop(0.28, '#ff9c14');
  grad.addColorStop(0.75, '#c94306');
  grad.addColorStop(1, '#260a02');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Sharp vertical dragon slit pupil
  ctx.fillStyle = '#090504';
  ctx.beginPath();
  ctx.ellipse(cx, cy, size * 0.085, size * 0.41, 0, 0, Math.PI * 2);
  ctx.fill();

  return finalizeTexture(canvas, true, 1, 1);
}

/**
 * Create and cache the complete shared PBR material library for Phase 1.
 */
export function createMaterialLibrary(options = {}) {
  configureTextures(options.textureScale ?? 2, options.maxAnisotropy ?? 4);
  const scaleMaps = buildDragonScaleMaps();
  const membraneMaps = buildWingMembraneMaps();
  const basaltMaps = buildVolcanicBasaltMaps();
  const ashMaps = buildAshGroundMaps();
  const lavaMaps = buildGlowingLavaMaps();
  const wetStoneMaps = buildWetStoneMaps();
  const eyeTexture = buildEyeIrisTexture();

  const materials = {
    dragonScale: new THREE.MeshPhysicalMaterial({
      // Thin lacquer layer: a wet, ember-lit sheen on top of the matte base
      clearcoat: 0.38,
      clearcoatRoughness: 0.3,
      color: 0xffffff,
      map: scaleMaps.map,
      normalMap: scaleMaps.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: scaleMaps.roughnessMap,
      roughness: 0.72,
      metalness: 0.24,
    }),

    dragonUnderbelly: new THREE.MeshStandardMaterial({
      color: 0x8f5d42,
      map: scaleMaps.map,
      normalMap: scaleMaps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: scaleMaps.roughnessMap,
      roughness: 0.84,
      metalness: 0.08,
    }),

    dragonHorn: new THREE.MeshStandardMaterial({
      color: 0x241d1a,
      normalMap: basaltMaps.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.48,
      metalness: 0.18,
    }),

    dragonSpine: new THREE.MeshStandardMaterial({
      color: 0x3b231b,
      emissive: new THREE.Color(0x300d04),
      emissiveIntensity: 0.35,
      roughness: 0.42,
      metalness: 0.22,
    }),

    wingMembrane: new THREE.MeshPhysicalMaterial({
      sheen: 0.6,
      sheenRoughness: 0.5,
      sheenColor: new THREE.Color(0xff7a3a),
      color: 0xffffff,
      map: membraneMaps.map,
      normalMap: membraneMaps.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: membraneMaps.roughnessMap,
      roughness: 0.78,
      metalness: 0.04,
      emissive: new THREE.Color(0xff5a18),
      emissiveMap: membraneMaps.emissiveMap,
      emissiveIntensity: 0.55,
      side: THREE.DoubleSide,
    }),

    dragonEye: new THREE.MeshStandardMaterial({
      map: eyeTexture,
      emissive: new THREE.Color(0xff9214),
      emissiveMap: eyeTexture,
      emissiveIntensity: 2.2,
      roughness: 0.1,
      metalness: 0.05,
    }),

    dragonThroat: new THREE.MeshStandardMaterial({
      color: 0x2a0b04,
      emissive: new THREE.Color(0xff5610),
      emissiveIntensity: 0.9,
      roughness: 0.6,
      metalness: 0.0,
    }),

    volcanicBasalt: new THREE.MeshStandardMaterial({
      color: 0xc2b9b2,
      map: basaltMaps.map,
      normalMap: basaltMaps.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: basaltMaps.roughnessMap,
      roughness: 0.88,
      metalness: 0.08,
    }),

    obsidianCliff: new THREE.MeshStandardMaterial({
      color: 0x1e1c22,
      normalMap: basaltMaps.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughness: 0.24,
      metalness: 0.45,
    }),

    ashTerrain: new THREE.MeshStandardMaterial({
      color: new THREE.Color(1.45, 1.38, 1.3),
      vertexColors: true,
      map: ashMaps.map,
      normalMap: ashMaps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: ashMaps.roughnessMap,
      roughness: 0.94,
      metalness: 0.04,
    }),

    glowingLava: new THREE.MeshStandardMaterial({
      color: 0xff9240,
      map: lavaMaps.map,
      emissive: new THREE.Color(0xff5a12),
      emissiveMap: lavaMaps.emissiveMap,
      emissiveIntensity: 2.35,
      roughnessMap: lavaMaps.roughnessMap,
      roughness: 0.55,
      metalness: 0.1,
    }),

    wetStone: new THREE.MeshStandardMaterial({
      color: 0xbcb5ae,
      map: wetStoneMaps.map,
      normalMap: wetStoneMaps.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: wetStoneMaps.roughnessMap,
      roughness: 0.78,
      metalness: 0.12,
    }),

    brazierFire: new THREE.MeshStandardMaterial({
      color: 0xffaa33,
      emissive: new THREE.Color(0xff6b14),
      emissiveIntensity: 3.2,
      roughness: 0.2,
      metalness: 0.0,
    }),
  };

  /**
   * Animate scrolling magma fissures and modulate wet-stone sheen during rain.
   */
  function update(dt, elapsed, rainFactor) {
    lavaMaps.map.offset.x = (elapsed * 0.012) % 1;
    lavaMaps.map.offset.y = (elapsed * 0.008) % 1;
    lavaMaps.emissiveMap.offset.copy(lavaMaps.map.offset);
    lavaMaps.roughnessMap.offset.copy(lavaMaps.map.offset);

    const pulse = 2.15 + Math.sin(elapsed * 1.4) * 0.28;
    materials.glowingLava.emissiveIntensity = pulse;

    // Rain darkens & glosses masonry/basalt/terrain slightly
    const wetRough = THREE.MathUtils.lerp(0.84, 0.32, rainFactor);
    materials.wetStone.roughness = wetRough;
    materials.volcanicBasalt.roughness = THREE.MathUtils.lerp(0.88, 0.48, rainFactor);
    materials.ashTerrain.roughness = THREE.MathUtils.lerp(0.94, 0.62, rainFactor);
    materials.dragonScale.roughness = THREE.MathUtils.lerp(0.72, 0.44, rainFactor);
  }

  function dispose() {
    const texSet = new Set();
    Object.values(materials).forEach((mat) => {
      if (mat.map) texSet.add(mat.map);
      if (mat.normalMap) texSet.add(mat.normalMap);
      if (mat.roughnessMap) texSet.add(mat.roughnessMap);
      if (mat.emissiveMap) texSet.add(mat.emissiveMap);
      mat.dispose();
    });
    texSet.forEach((tex) => tex.dispose());
  }

  return { materials, update, dispose };
}
