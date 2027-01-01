/**
 * Deterministic seeded PRNG (Mulberry32) and 2D/3D value/simplex-style noise,
 * fractal Brownian motion (fBM), ridged multifractal noise, and domain warping.
 */

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class SeededNoise {
  /**
   * @param {number} [seed=40919]
   */
  constructor(seed = 40919) {
    this.seed = seed >>> 0;
    const rng = mulberry32(this.seed);
    this.perm = new Uint8Array(512);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) {
      this.perm[i] = p[i & 255];
    }
  }

  _grad2(hash, x, y) {
    const h = hash & 7;
    const u = h < 4 ? x : y;
    const v = h < 4 ? y : x;
    return ((h & 1) ? -u : u) + ((h & 2) ? -2 * v : 2 * v);
  }

  /**
   * 2D Simplex-style gradient noise in range roughly [-1, 1].
   */
  simplex2D(xin, yin) {
    const F2 = 0.5 * (Math.sqrt(3.0) - 1.0);
    const G2 = (3.0 - Math.sqrt(3.0)) / 6.0;

    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const t = (i + j) * G2;

    const x0 = xin - (i - t);
    const y0 = yin - (j - t);

    const i1 = x0 > y0 ? 1 : 0;
    const j1 = x0 > y0 ? 0 : 1;

    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1.0 + 2.0 * G2;
    const y2 = y0 - 1.0 + 2.0 * G2;

    const ii = i & 255;
    const jj = j & 255;
    const gi0 = this.perm[ii + this.perm[jj]];
    const gi1 = this.perm[ii + i1 + this.perm[jj + j1]];
    const gi2 = this.perm[ii + 1 + this.perm[jj + 1]];

    let n0 = 0;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 >= 0) {
      t0 *= t0;
      n0 = t0 * t0 * this._grad2(gi0, x0, y0);
    }

    let n1 = 0;
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 >= 0) {
      t1 *= t1;
      n1 = t1 * t1 * this._grad2(gi1, x1, y1);
    }

    let n2 = 0;
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 >= 0) {
      t2 *= t2;
      n2 = t2 * t2 * this._grad2(gi2, x2, y2);
    }

    return 35.0 * (n0 + n1 + n2);
  }

  /**
   * Smooth 2D value noise in [0, 1].
   */
  value2D(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;

    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);

    const h = (ix, iy) => this.perm[(this.perm[ix & 255] + (iy & 255)) & 255] / 255;
    const aa = h(xi, yi);
    const ba = h(xi + 1, yi);
    const ab = h(xi, yi + 1);
    const bb = h(xi + 1, yi + 1);

    return lerp(lerp(aa, ba, u), lerp(ab, bb, u), v);
  }

  /**
   * Fractal Brownian Motion using simplex2D, normalized to [-1, 1].
   */
  fbm2D(x, y, octaves = 5, lacunarity = 2.02, gain = 0.5) {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.simplex2D(x * freq, y * freq);
      norm += amp;
      freq *= lacunarity;
      amp *= gain;
    }
    return norm > 0 ? sum / norm : 0;
  }

  /**
   * Ridged multifractal noise for sharp volcanic ridges and obsidian peaks.
   * Output range roughly [0, 1].
   */
  ridged2D(x, y, octaves = 4, lacunarity = 2.15, gain = 0.52) {
    let sum = 0;
    let amp = 0.55;
    let freq = 1;
    let weight = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      let n = 1.0 - Math.abs(this.simplex2D(x * freq, y * freq));
      n = n * n * weight;
      weight = clamp(n * 1.8, 0.25, 1.0);
      sum += n * amp;
      norm += amp;
      freq *= lacunarity;
      amp *= gain;
    }
    return norm > 0 ? clamp(sum / norm, 0, 1) : 0;
  }

  /**
   * Domain-warped fBM for meandering lava rifts and erosion channels.
   */
  warpedFbm2D(x, y, warpStrength = 0.35, octaves = 4) {
    const qx = this.fbm2D(x + 3.1, y + 7.4, 3);
    const qy = this.fbm2D(x + 11.7, y + 2.3, 3);
    return this.fbm2D(x + qx * warpStrength, y + qy * warpStrength, octaves);
  }
}
