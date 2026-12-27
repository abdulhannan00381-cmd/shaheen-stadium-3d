/**
 * Texture data in plain typed arrays. No three import, so the cost can be timed in node.
 * Row 0 is v = 0. Colour maps are near-white multipliers in sRGB bytes; the hue lives in material.color,
 * which lets several materials share one map.
 */
export type Bytes = Uint8Array<ArrayBuffer>;
export interface Surface { color: Bytes; normal: Bytes; rough: Bytes }

const TAU = Math.PI * 2;
const byte = (v: number) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const smooth = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

function random(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Tileable value fbm, about -1..1 around 0. cx, cy: lattice cells across the tile in the first octave. */
export function fbm(size: number, cx: number, cy: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size), i0 = new Uint16Array(size), i1 = new Uint16Array(size), w = new Float32Array(size), row = new Float32Array(size);
  const rnd = random(seed);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++, amp *= 0.5) {
    // Past half the texel count an octave is only aliasing.
    const nx = Math.min(cx << o, size >> 1), ny = Math.min(cy << o, size >> 1), lattice = new Float32Array(nx * ny);
    for (let i = 0; i < lattice.length; i++) lattice[i] = (rnd() * 2 - 1) * amp;
    total += amp;
    for (let x = 0; x < size; x++) { const f = (x * nx) / size, i = f | 0, k = f - i; i0[x] = i; i1[x] = (i + 1) % nx; w[x] = k * k * (3 - 2 * k); }
    for (let y = 0; y < size; y++) {
      const f = (y * ny) / size, j = f | 0, k = f - j, v = k * k * (3 - 2 * k), a = j * nx, b = ((j + 1) % ny) * nx;
      // Blend the two lattice rows once, so each texel costs a single lerp.
      for (let i = 0; i < nx; i++) row[i] = lattice[a + i] + (lattice[b + i] - lattice[a + i]) * v;
      for (let x = 0, p = y * size; x < size; x++, p++) { const l = row[i0[x]]; out[p] += l + (row[i1[x]] - l) * w[x]; }
    }
  }
  const gain = 1.5 / total;
  for (let i = 0; i < out.length; i++) out[i] *= gain;
  return out;
}

/** Low-frequency fbm: made at a quarter of the size, then enlarged, which costs one pass instead of one per octave. */
function broad(size: number, cx: number, cy: number, octaves: number, seed: number): Float32Array {
  const n = size >> 2, m = n - 1, src = fbm(n, cx, cy, octaves, seed), out = new Float32Array(size * size), row = new Float32Array(n + 1);
  for (let y = 0, p = 0; y < size; y++) {
    const a = (y >> 2) * n, b = (((y >> 2) + 1) & m) * n, v = (y & 3) / 4;
    for (let i = 0; i < n; i++) row[i] = src[a + i] + (src[b + i] - src[a + i]) * v;
    row[n] = row[0];
    for (let x = 0; x < size; x++, p++) { const i = x >> 2, l = row[i]; out[p] = l + (row[i + 1] - l) * (x & 3) * 0.25; }
  }
  return out;
}

/** Tangent-space normals from a wrapping height field; `strength` turns a height step per texel into slope. */
function normals(h: Float32Array, size: number, strength: number): Bytes {
  const out = new Uint8Array(size * size * 4), m = size - 1;
  for (let y = 0, p = 0; y < size; y++) {
    const up = ((y + 1) & m) * size, down = ((y - 1) & m) * size, r = y * size;
    for (let x = 0; x < size; x++, p += 4) {
      const dx = (h[r + ((x - 1) & m)] - h[r + ((x + 1) & m)]) * strength, dy = (h[down + x] - h[up + x]) * strength;
      const k = 127.5 / Math.sqrt(dx * dx + dy * dy + 1);
      out[p] = dx * k + 128; out[p + 1] = dy * k + 128; out[p + 2] = k + 128; out[p + 3] = 255;
    }
  }
  return out;
}
const rgba = (size: number) => new Uint8Array(size * size * 4).fill(255);
/** Two channels: three reads roughness from G. */
const rg = (size: number) => new Uint8Array(size * size * 2).fill(255);

/** 3 to 4 m tile. Colour alpha = run-off streaks, which the shader applies to upright faces only. */
export function concreteMaps(size: number): Surface {
  const stain = broad(size, 3, 3, 4, 11), grain = fbm(size, size >> 3, size >> 3, 2, 12), streak = fbm(size, size >> 4, 2, 2, 13);
  const pores = new Float32Array(size * size), rnd = random(14), m = size - 1;
  for (let i = (size * size) / 90; i > 0; i--) {
    const x = (rnd() * size) | 0, y = (rnd() * size) | 0, a = 0.4 + rnd() * 0.6;
    pores[y * size + x] = a;
    if (a > 0.8) { pores[y * size + ((x + 1) & m)] = a * 0.7; pores[((y + 1) & m) * size + x] = a * 0.7; }
  }
  const color = rgba(size), rough = rg(size), height = new Float32Array(size * size);
  for (let i = 0, p = 0; i < height.length; i++, p += 4) {
    const s = stain[i], g = grain[i], o = pores[i], v = 0.9 + s * 0.075 + g * 0.022 - o * 0.12;
    // Damp stains lean mauve: green falls slightly faster than red and blue.
    color[p] = byte(v); color[p + 1] = byte(v + s * 0.012); color[p + 2] = byte(v - s * 0.006);
    color[p + 3] = byte(smooth(0.05, 0.75, streak[i]));
    rough[i * 2 + 1] = byte(0.88 - s * 0.05 + g * 0.03 + o * 0.05);
    height[i] = g * 0.5 + s * 0.6 - o;
  }
  return { color, rough, normal: normals(height, size, 0.35) };
}

/** One stair width by one tread. Colour alpha = the painted nosing at v = 0, applied to level faces only. */
export function aisleColor(size: number, nosing: number): Bytes {
  const wobble = broad(size, 2, 2, 3, 21), grain = fbm(size, size >> 2, size >> 2, 1, 22), color = rgba(size);
  for (let y = 0, p = 0; y < size; y++) for (let x = 0; x < size; x++, p += 4) {
    const i = y * size + x, u = (x + 0.5) / size - 0.5, v = (y + 0.5) / size;
    // Feet polish the middle of each half, either side of the handrail; dirt gathers against the sides.
    const worn = Math.exp(-((Math.abs(u) - 0.24) ** 2) * 60) * (0.85 + wobble[i] * 0.35), side = 1 - smooth(0.0, 0.05, 0.5 - Math.abs(u));
    const c = 0.9 + worn * 0.05 - side * 0.16 + wobble[i] * 0.035 + grain[i] * 0.022 - (Math.abs(v - nosing * 1.18) < nosing * 0.1 ? 0.12 : 0);
    color[p] = byte(c); color[p + 1] = byte(c - side * 0.004); color[p + 2] = byte(c - side * 0.008);
    color[p + 3] = byte((1 - smooth(nosing * 0.92, nosing, v)) * (1 - worn * 0.22 - Math.max(0, wobble[i]) * 0.12));
  }
  return color;
}

/** Hand-worn metal and paint: roughness only, as a multiplier near 1. */
export function wearRough(size: number): Bytes {
  const a = fbm(size, 4, 4, 5, 31), out = rg(size);
  for (let i = 0; i < a.length; i++) out[i * 2 + 1] = byte(0.88 + a[i] * 0.16);
  return out;
}

/** 2.4 m tile: four standing seams of roof sheet, with one lap joint across. */
export function sheetMaps(size: number): Omit<Surface, 'rough'> {
  const dirt = broad(size, 2, 4, 4, 41), color = rgba(size), height = new Float32Array(size * size);
  for (let y = 0, p = 0; y < size; y++) for (let x = 0; x < size; x++, p += 4) {
    const i = y * size + x, u = ((x + 0.5) / size) * 4, e = Math.abs(u - Math.round(u)), f = Math.abs((y + 0.5) / size - 0.5);
    const seam = 1 - smooth(0.02, 0.07, e), lap = 1 - smooth(0.003, 0.012, f), c = 0.9 + dirt[i] * 0.07 - seam * 0.07 - lap * 0.06;
    color[p] = color[p + 1] = color[p + 2] = byte(c);
    height[i] = seam - lap * 0.4 + dirt[i] * 0.1;
  }
  return { color, normal: normals(height, size, 0.6) };
}

/** Rounded rectangle centred on the origin: negative inside, metres. */
const slab = (x: number, y: number, hx: number, hy: number, r: number) => {
  const a = Math.abs(x) - hx + r, b = Math.abs(y) - hy + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r;
};
/** One line of numbers drawn into square bytes, 0..255 of ink, row 0 at the bottom. Null outside a browser. */
function lettering(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  draw(g);
  const d = g.getImageData(0, 0, w, h).data;
  return (x: number, y: number) => d[((h - 1 - y) * w + x) * 4 + 3] / 255;
}

/**
 * Stand seat: one atlas, laid out as in STAND (seatGeometry.ts). Fine moulded grain on the shell; slim vinyl pads with a stitched
 * edge and two flutes. `back` and `pan` show pad and handle opening painted in place, in the same tones, for the lighter detail levels.
 */
export function seatMaps(size: number): Surface {
  const soft = broad(size, 4, 4, 3, 51), grain = fbm(size, size >> 1, size >> 1, 1, 52), pebble = fbm(128, 44, 44, 1, 53), half = size / 2;
  const color = rgba(size), rough = rg(size), height = new Float32Array(size * size), band = [Math.round(size * 0.77), Math.round(size * 0.22)];
  const digits = lettering(Math.round(size / 2), band[1], (g) => {
    const w = size / 22, h = band[1], glyph = document.createElement('canvas').getContext('2d')!;
    glyph.font = '700 100px "Arial", sans-serif';
    for (let i = 0; i < 10; i++) {
      // A cell on the plate is three quarters as wide as it is tall, so the digit is drawn to that shape and squeezed into the atlas.
      const m = glyph.measureText(String(i)), k = (h * 0.62) / m.actualBoundingBoxAscent;
      g.font = '700 100px "Arial", sans-serif';
      g.setTransform((w * 0.8) / 56, 0, 0, k, (i + 0.5) * w, h * 0.81);
      g.fillText(String(i), 0, 0);
    }
  });
  for (let y = 0, p = 0; y < size; y++) for (let x = 0; x < size; x++, p += 4) {
    const i = y * size + x, u = (x + 0.5) / half, v = (y + 0.5) / half, s = soft[i], g = grain[i];
    let c = 0.955 + s * 0.02 + g * 0.012, r = 0.6 + s * 0.06 + g * 0.03, h = g * 0.12 + s * 0.12, pad = 1, across = 0, gap = 1;
    if (v < 1) {
      const a = (u < 1 ? u : u - 1) * 2 - 1, b = v * 2 - 1;
      if (u < 1) { pad = slab(a * 0.218, (b + 0.25) * 0.24, 0.161, 0.146, 0.03); across = (b + 0.25) * 0.24; gap = slab(a * 0.218, (b - 0.59) * 0.24, 0.08, 0.021, 0.02); }
      else { pad = slab(a * 0.208, (b - 0.1) * 0.223, 0.162, 0.178, 0.03); across = (b - 0.1) * 0.223; }
    } else if (u < 0.5) { pad = slab((u * 4 - 1) * 0.161, (v * 2 - 3) * 0.146, 0.161, 0.146, 0.012); across = (v * 2 - 3) * 0.146; }
    else if (u < 1) { pad = slab((u * 4 - 3) * 0.162, (v * 2 - 3) * 0.178, 0.162, 0.178, 0.012); across = (v * 2 - 3) * 0.178; }
    else if (u > 1.5 && v < 1.5) { c = 0.95; r = 0.55; h = 0; }
    if (pad < 0) {
      const e = -pad, t = pebble[(y & 127) * 128 + (x & 127)], flute = Math.abs(Math.abs(across) - 0.05);
      const inner = smooth(0.012, 0.022, e), cut = (1 - smooth(0.0012, 0.0045, flute)) * inner, seam = 1 - smooth(0.001, 0.0032, Math.abs(e - 0.017));
      c = 0.84 + s * 0.025 + t * 0.022 - cut * 0.24 - seam * 0.2 - (1 - smooth(0, 0.006, e)) * 0.2;
      r = 0.7 + t * 0.05; h = Math.sqrt(smooth(0, 0.016, e)) * 3 + t * 0.2 - cut * 2.2 - seam * 1.6 + smooth(0.0045, 0.03, flute) * inner * 1.5;
    } else if (v < 1) c -= (1 - smooth(0, 0.007, pad)) * 0.22;
    if (gap < 0.003) c = 0.16 + smooth(-0.003, 0.003, gap) * 0.7;
    if (u >= 1 && y >= band[0]) {
      // White plate with dark numerals; the trim colour multiplies it.
      const ink = digits && y < band[0] + band[1] ? digits(x - half, y - band[0]) : 0;
      c = 0.97 - ink * 0.82; r = 0.5; h = 0;
    }
    color[p] = color[p + 1] = color[p + 2] = byte(c); rough[i * 2 + 1] = byte(r); height[i] = h;
  }
  return { color, rough, normal: normals(height, size, 0.6) };
}

/** Row numbers 1 to 25 for the stair risers, five to a row from the bottom: white on a blue enamel plate. */
export function rowMarks(size: number): Bytes {
  const cell = size / 5, color = rgba(size);
  const ink = lettering(size, size, (g) => {
    g.font = `700 ${Math.round(cell * 0.72)}px "Arial", sans-serif`;
    for (let i = 0; i < 25; i++) g.fillText(String(i + 1), ((i % 5) + 0.5) * cell, size - Math.floor(i / 5) * cell - cell * 0.24);
  });
  for (let y = 0, p = 0; y < size; y++) for (let x = 0; x < size; x++, p += 4) {
    const a = ((x + 0.5) / cell) % 1, b = ((y + 0.5) / cell) % 1, edge = Math.min(a, 1 - a, (b < 0.5 ? b : 1 - b) * 1), rim = edge > 0.035 && edge < 0.075 ? 0.55 : 0, k = Math.max(ink?.(x, y) ?? 0, rim);
    color[p] = byte(0.07 + k * 0.87); color[p + 1] = byte(0.2 + k * 0.74); color[p + 2] = byte(0.42 + k * 0.52);
  }
  return color;
}

/**
 * Business class chair: one atlas, laid out as in ATLAS (seatGeometry.ts). The pads are mirrored, so x is metres from
 * their middle, and the leather has twice the detail. Areas: back, cushion, headrest, plain leather, timber, smooth shell.
 */
export function clubSeatMaps(size: number): Surface {
  const grain = 128, soft = broad(size, 6, 6, 3, 61), pebble = fbm(grain, 52, 52, 1, 62), fibre = fbm(grain, 40, 2, 3, 63);
  const color = rgba(size), rough = rg(size), height = new Float32Array(size * size), half = size / 2;
  // Texels per metre differ between areas; seams are given in metres and never fall under a texel.
  const line = (d: number, w: number) => 1 - smooth(w * 0.5, w * 1.4, d);
  for (let y = 0, p = 0; y < size; y++) for (let x = 0; x < size; x++, p += 4) {
    const i = y * size + x, g = pebble[(y & 127) * grain + (x & 127)], s = soft[i], u = (x + 0.5) / half, v = (y + 0.5) / half;
    if (u > 1.5 && v > 1.5) {
      const f = u < 1.765 ? fibre[(y & 127) * grain + (x & 127)] : 0.2, c = 0.78 + f * 0.3;
      color[p] = byte(c); color[p + 1] = byte(c - 0.01); color[p + 2] = byte(c - 0.02);
      rough[i * 2 + 1] = byte(0.45); height[i] = f * 0.4;
      continue;
    }
    // Distances in metres to: the pad's edge, the seam between bolster and panel, the nearest channel across the panel.
    let edge = 1, seam = 1, channel = 1, along = 0, crest = 0, puff = 1;
    if (u < 1) {
      const a = u * 0.268, b = (v / 2) * 0.47;
      edge = Math.min(0.268 - a, b, 0.47 - b); seam = Math.abs(a - 0.172); along = b;
      if (a < 0.172) { const k = (b - 0.03) / 0.082; channel = Math.abs(k - Math.round(k)) * 0.082; }
    } else if (v < 1) {
      const a = (u - 1) * 0.268, b = v * 0.61;
      edge = Math.min(0.268 - a, b, 0.61 - b); seam = Math.abs(a - 0.172); along = b;
      if (a < 0.172) { const k = (b - 0.06) / 0.098; channel = Math.abs(k - Math.round(k)) * 0.098; }
    } else if (v < 1.5) {
      const a = (u - 1) * 0.176, b = (v - 1) * 2 * 0.23;
      edge = Math.min(0.176 - a, b, 0.23 - b); along = a + b;
      // Embroidered A in the middle: half of it, the mirror supplies the rest.
      const t = (b - 0.083) / 0.066, leg = Math.abs(a - 0.03 * (1 - t)), bar = Math.abs(t - 0.32) * 0.066;
      crest = t > 0 && t < 1 && leg < 0.0052 ? 1 : bar < 0.0038 && a < 0.03 * (1 - t) ? 1 : 0;
    } else along = 1;
    const cut = Math.max(line(seam, 0.003), line(channel, 0.0028) * 0.85), pipe = line(Math.abs(edge - 0.016), 0.0035), groove = line(Math.abs(edge - 0.023), 0.002);
    // Twin rows of stitches follow the main seam; dashes are 7 mm.
    const thread = Math.abs(seam - 0.008) < 0.0013 && Math.sin((along * TAU) / 0.0105) > -0.35 ? 1 : 0;
    puff = Math.sqrt(smooth(0, 0.036, channel)) * Math.sqrt(smooth(0, 0.03, seam));
    const c = 0.84 + s * 0.05 + g * 0.035 - cut * 0.42 - groove * 0.25 + pipe * 0.05, w = Math.max(thread, crest);
    color[p] = byte(c + (1 - c) * w); color[p + 1] = byte(c + (1 - c) * w); color[p + 2] = byte(c + (1 - c) * w);
    rough[i * 2 + 1] = byte(0.5 + s * 0.05 + g * 0.05 + cut * 0.25 + w * 0.2);
    height[i] = puff * 5 + s * 0.8 + g * 0.3 + pipe * 2.2 - groove * 1.2 + w * 0.9;
  }
  return { color, rough, normal: normals(height, size, 0.6) };
}

/** One-channel cloud used far larger than any tile, to hide repetition. */
export function macroMap(size: number): Bytes {
  const a = fbm(size, 3, 3, 4, 71), out = new Uint8Array(size * size);
  for (let i = 0; i < a.length; i++) out[i] = byte(0.5 + a[i] * 0.5);
  return out;
}
