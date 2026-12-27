import * as THREE from 'three';
import { TIERS } from '../../lib/stadium/spec';

type P3 = [number, number, number];

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** What a club chair's surface is made of; seatMaterial.ts colours each one. Only leather shows availability. */
export const PART = { leather: 0, shell: 1, wood: 2, brass: 3 } as const;
type Rect = readonly [u0: number, v0: number, u1: number, v1: number];
/** Areas of the club seat texture, drawn by clubSeatMaps. The pads are symmetric, so u runs from their middle to their edge. */
const ATLAS = { back: [0, 0, 0.5, 1], cushion: [0.5, 0, 1, 0.5], head: [0.5, 0.5, 1, 0.75], plain: [0.5, 0.75, 0.6, 1], wood: [0.75, 0.77, 0.875, 0.98], smooth: [0.89, 0.75, 1, 1] } as const satisfies Record<string, Rect>;
const INSET = 0.006;
/**
 * What a stand seat is made of. Only plastic, which includes the vinyl pads, shows availability. The plate is two cells side by
 * side, tens and ones; the vertex shader slides each to its digit in the atlas,
 * and closes up the tens where there are none.
 */
export const STAND_PART = { plastic: 0, trim: 1, tens: 2, ones: 2.25, metal: 3 } as const;
/** Areas of the stand seat texture, drawn by seatMaps. `back` and `pan` show the whole part with its pad, for the lighter detail levels. */
const STAND = { back: [0, 0, 0.5, 0.5], pan: [0.5, 0, 1, 0.5], backPad: [0, 0.5, 0.25, 1], panPad: [0.25, 0.5, 0.5, 1], plain: [0.5, 0.5, 0.75, 0.75], smooth: [0.75, 0.5, 1, 0.75] } as const satisfies Record<string, Rect>;
/** Row of cells 0 to 9, then a blank one. `u` and `width` place the first cell; the shader steps by `width`. */
export const DIGITS = { u: 0.5, width: 0.5 / 11, v0: 0.77, v1: 0.99 } as const;
/** Width of one digit's half of the number plate, metres. */
export const PLATE_CELL = 0.027;

/** Sample of a pad's outline: place across it, -1..1, and how far it is raised, 0..1. */
type Knot = readonly [at: number, lift: number];
/** Knots of a rounded pad: `arc` steps round each edge of radius r, `n` steps over the flat. */
function knots(n: number, arc: number, r: number, open = false): Knot[] {
  const out: Knot[] = [];
  for (let i = 0; i < arc; i++) { const w = ((i / arc) * Math.PI) / 2; out.push([-1 + r * (1 - Math.cos(w)), Math.sin(w)]); }
  const end = open ? 1 : 1 - r;
  for (let i = 0; i <= n; i++) out.push([-1 + r + ((end + 1 - r) * i) / n, 1]);
  if (!open) for (let i = arc - 1; i >= 0; i--) out.push([-out[i][0], out[i][1]]);
  return out;
}

/** Collects indexed patches. Patches never share vertices, so edges between them stay hard. */
class Builder {
  pos: number[] = []; uv: number[] = []; col: number[] = []; part: number[] = []; index: number[] = [];
  /** Grid over two knot lists with smooth normals. `shade` is the contact shading at (a, b). */
  pad(f: (a: number, b: number, lift: number) => P3, as: Knot[], bs: Knot[], part: number, rect: Rect, shade: (a: number, b: number) => number, mirrored = true, hole?: (i: number, j: number) => boolean) {
    const base = this.pos.length / 3, w = as.length, [u0, v0, u1, v1] = rect;
    bs.forEach(([b, lb], j) => as.forEach(([a, la], i) => {
      const p = f(a, b, la * lb), k = shade(a, b), u = mirrored ? Math.abs(a) : (a + 1) / 2;
      this.pos.push(...p); this.col.push(k, k, k); this.part.push(part);
      this.uv.push(u0 + INSET + (u1 - u0 - 2 * INSET) * u, v0 + INSET + ((v1 - v0 - 2 * INSET) * (b + 1)) / 2);
      if (i && j && !hole?.(i, j)) { const d = base + j * w + i, c = d - 1, q = d - w, o = q - 1; this.index.push(o, q, d, o, d, c); }
    }));
  }
  /** Strip between two matching lines of points; `low` to `high` by `low`'s direction of travel faces its left. */
  strip(low: P3[], high: P3[], part: number, rect: Rect, shade: number) {
    const base = this.pos.length / 3, n = low.length - 1, [u0, v0, u1, v1] = rect;
    low.forEach((p, i) => {
      this.pos.push(...p, ...high[i]); this.col.push(shade, shade, shade, shade, shade, shade); this.part.push(part, part);
      const v = v0 + INSET + (v1 - v0 - 2 * INSET) * (i / n);
      this.uv.push(u0 + INSET, v, u1 - INSET, v);
      if (i) { const a = base + i * 2 - 2; this.index.push(a, a + 2, a + 3, a, a + 3, a + 1); }
    });
  }
  /** Adds the mirror image, in x, of everything built after the given marks. */
  mirror(vertex: number, index: number) {
    const base = this.pos.length / 3, end = this.index.length;
    for (let i = vertex; i < base; i++) {
      this.pos.push(-this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]); this.uv.push(this.uv[i * 2], this.uv[i * 2 + 1]);
      this.col.push(this.col[i * 3], this.col[i * 3], this.col[i * 3]); this.part.push(this.part[i]);
    }
    for (let i = index; i < end; i += 3) this.index.push(...[0, 2, 1].map((k) => this.index[i + k] - vertex + base));
  }
  /** Flat four-sided face, corners in order round its outward side: a, b at the bottom of `rect`, c, d at its top. */
  flat(p: readonly P3[], part: number, rect: Rect, shade: readonly number[]) {
    const base = this.pos.length / 3, [u0, v0, u1, v1] = rect, uv = [u0 + INSET, v0 + INSET, u1 - INSET, v0 + INSET, u1 - INSET, v1 - INSET, u0 + INSET, v1 - INSET];
    p.forEach((q, i) => { const k = shade[i % shade.length]; this.pos.push(...q); this.uv.push(uv[i * 2], uv[i * 2 + 1]); this.col.push(k, k, k); this.part.push(part); });
    this.index.push(base, base + 1, base + 2); if (p.length > 3) this.index.push(base, base + 2, base + 3);
  }
  /** Bar between x0 and x1 with a convex section, given as [z, y] going round from the front over the top. Both ends are closed. */
  prism(section: readonly (readonly [number, number])[], x0: number, x1: number, part: number, shade: number) {
    section.forEach(([z, y], i) => { const [w, h] = section[(i + 1) % section.length]; this.flat([[x0, y, z], [x1, y, z], [x1, h, w], [x0, h, w]], part, STAND.smooth, [shade]); });
    for (let i = 2; i < section.length; i += 2) {
      const f = [section[0], section[i - 1], section[i], ...(i + 1 < section.length ? [section[i + 1]] : [])];
      this.flat(f.map(([z, y]): P3 => [x1, y, z]).reverse(), part, STAND.smooth, [shade * 0.9]);
      this.flat(f.map(([z, y]): P3 => [x0, y, z]), part, STAND.smooth, [shade * 0.9]);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 1));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}

/** Half the stand seat's pitch: neighbours share the stanchion and armrest that stand on this line. */
const SIDE = TIERS.lower.seatPitch / 2;
/** Middle surface of the moulded back: s across, k up, both -1..1. Wings wrap forward, the small of the back is pushed out and the top rolls away. */
function backAt(s: number, k: number, off = 0): P3 {
  const t = (k + 1) / 2, e = Math.abs(s), half = (0.213 + 0.009 * Math.sin(Math.PI * t)) * (1 - 0.15 * smooth(0.62, 1, k) ** 2.5 - 0.06 * smooth(0.7, 1, -k) ** 2);
  return [s * half, 0.4 + t * 0.48 - 0.026 * e ** 5 * smooth(0.4, 1, k),
    -0.238 - 0.1 * t + 0.024 * Math.sin(Math.PI * Math.min(1, t * 1.35)) * (1 - 0.5 * s * s) + 0.052 * e ** 2.4 * (1 - 0.45 * t) - 0.022 * smooth(0.72, 1, k) ** 2 + off];
}
/** Middle surface of the pan: s across, k from the front lip to the hinge. Dished for the sitter, with a lip that falls away under the knee. */
function panAt(s: number, k: number, off = 0): P3 {
  const t = (k + 1) / 2, half = 0.213 * (1 - 0.13 * smooth(0.55, 1, -k) ** 2.5 - 0.05 * t);
  return [s * half, 0.438 + 0.024 * Math.abs(s) ** 2.6 - 0.022 * Math.sin(Math.PI * t) - 0.05 * (1 - t) ** 5 + off, 0.212 - t * (0.44 - 0.056 * Math.abs(s) ** 2.4)];
}
/** Knots with a rounded edge of radius r at both ends and the given places between them. */
function edged(at: readonly number[], arc: number, r: number): Knot[] {
  const end: Knot[] = [];
  for (let i = 0; i < arc; i++) { const w = ((i / arc) * Math.PI) / 2; end.push([-1 + r * (1 - Math.cos(w)), Math.sin(w)]); }
  return [...end, ...at.map((a): Knot => [a, 1]), ...end.map(([a, l]): Knot => [-a, l]).reverse()];
}
/** Handle opening in the back, and the pads, in the surfaces' own s and k. */
const SLOT = { s: 0.32, end: 0.4, k0: 0.5, km: 0.59, k1: 0.68 } as const;
const PAD = { back: { s: 0.74, k0: -0.86, k1: 0.36 }, pan: { s: 0.78, k0: -0.7, k1: 0.9 } } as const;
export const STAND_LAYOUT = { SLOT, PAD } as const;

/** Tip-up stand seat: a satin polypropylene shell with slim vinyl pads, on a shared aluminium stanchion and beam. */
function standSeat(near: boolean) {
  const b = new Builder(), { plastic, trim, tens, ones, metal } = STAND_PART, shell = 0.011;
  // Shading stands in for the light that neighbours, the row behind and the seat's own parts keep out.
  const backShade = (s: number, k: number) => 1 - 0.5 * smooth(0.15, -1, k) - 0.16 * smooth(0.8, 1, Math.abs(s)) * smooth(0.7, -0.5, k);
  const panShade = (s: number, k: number) => 0.98 - 0.4 * smooth(-0.1, 1, k) - 0.14 * smooth(0.8, 1, Math.abs(s));
  const across = [-0.9, -0.62, -SLOT.s, 0, SLOT.s, 0.62, 0.9], up = [-0.9, -0.45, 0, SLOT.k0 - 0.12, SLOT.k0, SLOT.km, SLOT.k1, 0.88];

  if (near) {
    const shape = (side: number) => (s: number, k: number, h: number) => backAt(k === SLOT.km && Math.abs(s) === SLOT.s ? Math.sign(s) * SLOT.end : s, k, side * h * shell);
    const front = shape(1), rear = shape(-1);
    const open = (as: Knot[], bs: Knot[]) => (i: number, j: number) => Math.abs(as[i][0] + as[i - 1][0]) < SLOT.s * 1.01 && bs[j][0] > SLOT.k0 && bs[j][0] <= SLOT.k1;
    const fa = edged(across, 3, 0.09), fb = edged(up, 3, 0.09), ra = edged(across, 2, 0.09), rb = edged(up, 2, 0.09);
    b.pad(front, fa, fb, plastic, STAND.plain, backShade, false, open(fa, fb));
    b.pad((s, k, h) => rear(-s, k, h), ra, rb, plastic, STAND.plain, (s, k) => 0.42 + 0.56 * smooth(-0.9, 0.5, k) - 0.08 * smooth(0.8, 1, Math.abs(s)), false, open(ra, rb));
    // Inner wall of the handle opening, from its lower left corner round to the start.
    const ring: [number, number][] = [[-SLOT.s, SLOT.k0], [0, SLOT.k0], [SLOT.s, SLOT.k0], [SLOT.s, SLOT.km], [SLOT.s, SLOT.k1], [0, SLOT.k1], [-SLOT.s, SLOT.k1], [-SLOT.s, SLOT.km], [-SLOT.s, SLOT.k0]];
    b.strip(ring.map(([s, k]) => front(s, k, 1)), ring.map(([s, k]) => rear(s, k, 1)), plastic, STAND.plain, 0.5);

    const flats = [-0.8, -0.4, 0, 0.4, 0.8];
    b.pad((s, k, h) => panAt(s, k, h * 0.013), edged([-0.88, -0.45, 0, 0.45, 0.88], 2, 0.12), edged([-0.93, -0.72, -0.35, 0.1, 0.55, 0.93], 3, 0.07), plastic, STAND.plain, panShade, false);
    b.pad((s, k, h) => panAt(-s, k, -h * 0.02), edged([-0.88, 0, 0.88], 1, 0.12), edged([-0.9, -0.5, 0.2, 0.93], 2, 0.1), plastic, STAND.plain, (_, k) => 0.42 - 0.2 * smooth(-0.9, 0, k), false);

    const pb = PAD.back, pp = PAD.pan, soft = edged(flats, 2, 0.2), map = (k: number, r: { k0: number; k1: number }) => r.k0 + ((k + 1) / 2) * (r.k1 - r.k0);
    b.pad((s, k, h) => backAt(s * pb.s * (1 - 0.05 * smooth(0.6, 1, Math.abs(k)) ** 2), map(k, pb), shell - 0.002 + h * 0.015), soft, soft, plastic, STAND.backPad, (s, k) => backShade(s * pb.s, map(k, pb)) - 0.12 * smooth(0.8, 1, Math.max(Math.abs(s), Math.abs(k))), false);
    b.pad((s, k, h) => panAt(s * pp.s * (1 - 0.06 * smooth(0.6, 1, Math.abs(k)) ** 2), map(k, pp), 0.011 + h * 0.015), soft, soft, plastic, STAND.panPad, (s, k) => panShade(s * pp.s, map(k, pp)) - 0.12 * smooth(0.8, 1, Math.max(Math.abs(s), Math.abs(k))), false);
  } else {
    const flat = edged([-0.86, -0.35, 0.35, 0.86], 1, 0.14);
    b.pad((s, k, h) => backAt(s, k, h * 0.014), flat, edged([-0.88, -0.2, 0.4, 0.86], 1, 0.12), plastic, STAND.back, backShade, false);
    b.pad((s, k, h) => backAt(-s, k, -h * shell), edged([-0.8, 0.8], 1, 0.2), edged([0.2, 0.86], 1, 0.12), plastic, STAND.plain, (_, k) => 0.42 + 0.56 * smooth(-0.9, 0.5, k), false);
    b.pad((s, k, h) => panAt(s, k, h * 0.016), flat, [[-1, 0], [-0.9, 1], [-0.3, 1], [1, 1]], plastic, STAND.pan, panShade, false);
    b.pad((s, k, h) => panAt(-s, k, -h * 0.02), [[-1, 0], [1, 0]], [[-1, 0], [-0.8, 1], [1, 1]], plastic, STAND.plain, () => 0.3, false);
  }

  // Number plate above the handle.
  const plate = (k: number, x: number): P3 => { const p = backAt(0, k, shell + 0.0035); return [x, p[1], p[2]]; };
  const cell = (n: number): Rect => [DIGITS.u + n * DIGITS.width - INSET, DIGITS.v0 - INSET, DIGITS.u + (n + 1) * DIGITS.width + INSET, DIGITS.v1 + INSET];
  if (near) for (const [part, x] of [[tens, -PLATE_CELL], [ones, 0]] as const) b.flat([plate(0.72, x), plate(0.72, x + PLATE_CELL), plate(0.87, x + PLATE_CELL), plate(0.87, x)], part, cell(0), [1]);

  // Beam along the row.
  const beam: [number, number][] = [[-0.165, 0.3], [-0.165, 0.352], [-0.225, 0.352], [-0.225, 0.3]];
  (near ? [0, 1, 3] : [0]).forEach((i) => { const [z, y] = beam[i], [w, h] = beam[(i + 1) % 4]; b.flat([[-SIDE, y, z], [SIDE, y, z], [SIDE, h, w], [-SIDE, h, w]], metal, STAND.smooth, [0.45]); });

  const vertex = b.pos.length / 3, index = b.index.length, seam = SIDE + 0.001, x0 = SIDE - 0.02;
  if (near) {
    // Cast stanchion: foot, leg leaning back to the arm, and the arm's bracket.
    b.prism([[-0.03, 0], [-0.05, 0.016], [-0.27, 0.016], [-0.28, 0]], x0 - 0.014, seam, metal, 0.5);
    b.prism([[-0.115, 0.014], [-0.196, 0.58], [-0.25, 0.58], [-0.2, 0.014]], x0, seam, metal, 0.62);
    b.prism([[0.05, 0.585], [0.05, 0.604], [-0.25, 0.604], [-0.24, 0.55]], x0, seam, metal, 0.7);
    // Hinge housing between the pan and the leg.
    const disc = (x: number) => Array.from({ length: 9 }, (_, i): P3 => { const w = (-i / 8) * Math.PI * 2; return [x, 0.418 + 0.029 * Math.sin(w), -0.176 + 0.029 * Math.cos(w)]; });
    b.strip(disc(0.196), disc(x0 + 0.002), trim, STAND.smooth, 0.6);
    b.pad((s, k, h) => [0.231 + ((s + 1) / 2) * (seam - 0.231), 0.6 + h * (0.028 - 0.006 * smooth(0, -1, k)), 0.095 - ((k + 1) / 2) * 0.35], knots(1, 3, 0.6, true), knots(2, 3, 0.12), trim, STAND.smooth, (s, k) => 1 - 0.3 * smooth(0.5, 1, k) - 0.25 * smooth(-0.6, -1, s), false);
    b.flat([[0.231, 0.6, 0.095], [0.231, 0.6, -0.255], [seam, 0.6, -0.255], [seam, 0.6, 0.095]], trim, STAND.smooth, [0.4]);
  } else {
    b.flat([[0.234, 0.626, 0.09], [seam, 0.626, 0.09], [seam, 0.626, -0.25], [0.234, 0.626, -0.25]], trim, STAND.smooth, [0.95, 0.95, 0.65, 0.65]);
    b.flat([[0.234, 0.59, 0.09], [seam, 0.59, 0.09], [seam, 0.626, 0.09], [0.234, 0.626, 0.09]], trim, STAND.smooth, [0.7]);
    b.flat([[0.234, 0.59, -0.25], [0.234, 0.59, 0.09], [0.234, 0.626, 0.09], [0.234, 0.626, -0.25]], trim, STAND.smooth, [0.6]);
    b.flat([[x0, 0, -0.115], [seam, 0, -0.115], [seam, 0.59, -0.196], [x0, 0.59, -0.196]], metal, STAND.smooth, [0.2, 0.2, 0.42, 0.42]);
  }
  b.mirror(vertex, index);
  return b.build();
}

/** Local space: floor at y = 0, +Z toward the pitch, sized to sit inside one seat pitch. */
export function farSeat(club: boolean, tiny = false): THREE.BufferGeometry {
  const b = new Builder();
  if (club) (tiny ? tinyChair : clubChair)(b, false);
  else {
    // Fills most of the pitch, as a shell and its shared armrests do. Outline and shading follow the detailed seat.
    const w = 0.236, n = 0.2, top = 0.875, zb = -0.225, zt = -0.352, zf = 0.205, th = 0.03, { plastic } = STAND_PART;
    const [tl, tr, bl, br]: P3[] = [[-n, top, zt], [n, top, zt], [-w, 0.41, zb], [w, 0.41, zb]], fl: P3 = [-w, 0.45, zf], fr: P3 = [w, 0.45, zf];
    const rl: P3 = [-w, 0.3, zb - th], rr: P3 = [w, 0.3, zb - th], tl2: P3 = [-n, top - 0.01, zt - th], tr2: P3 = [n, top - 0.01, zt - th];
    b.flat([bl, br, tr, tl], plastic, STAND.back, [0.52, 0.52, 1, 1]);
    b.flat([rr, rl, tl2, tr2], plastic, STAND.plain, [0.42, 0.42, 0.98, 0.98]);
    b.flat([tl, tr, tr2, tl2], plastic, STAND.plain, [1]);
    b.flat([fl, fr, br, bl], plastic, STAND.pan, [0.98, 0.98, 0.56, 0.56]);
    b.flat([[-w, 0.36, zf - 0.01], [w, 0.36, zf - 0.01], fr, fl], plastic, STAND.plain, [0.5, 0.5, 0.9, 0.9]);
    b.flat([fr, rr, tr], plastic, STAND.plain, [0.7, 0.35, 0.8]);
    b.flat([rl, fl, tl], plastic, STAND.plain, [0.35, 0.7, 0.8]);
  }
  const g = b.build(), n = g.getAttribute('normal') as THREE.BufferAttribute, v = new THREE.Vector3();
  // From 300 m a seat is about a pixel. Bending its normals toward the rake's own normal stops rows from sparkling.
  for (let i = 0; i < n.count; i++) { v.fromBufferAttribute(n, i).multiplyScalar(club ? 0.8 : 0.72).addScaledVector(RAKE, club ? 0.2 : 0.28).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}
const RAKE = new THREE.Vector3(0, 0.84, 0.54);

/** Half the seat pitch: consoles of neighbouring chairs meet here. */
const SEAM = TIERS.club.seatPitch / 2;
/** Front plane of the club chair's shell, and its half width: broad behind the shoulders, narrow behind the head. */
const plane = (y: number) => -0.42 - 0.2 * (y - 0.42);
const shellHalf = (y: number) => 0.284 - 0.092 * smooth(0.89, 1, y) - 0.05 * smooth(1.1, 1.2, y) ** 2;
const WRAP = 0.03;

/**
 * Business class armchair: leather cushion, contoured back and separate headrest in a dark shell, with a console on each side.
 * A chair carries half of the console on both sides, so neighbours share one, with its cup holder on the seam.
 */
function clubChair(b: Builder, near: boolean) {
  const flat: Knot[] = [[-1, 0], [-0.78, 1], [0.78, 1], [1, 0]];
  const pick = (k: Knot[]) => (near ? k : flat);

  b.pad((s, k, h) => {
    const e = Math.abs(s), t = (k + 1) / 2, bolster = smooth(0.6, 0.9, e), round = 1 - 0.1 * smooth(0.75, 1, Math.abs(k)) ** 2;
    return [s * 0.268 * round, 0.35 + h * (0.125 + 0.032 * bolster - 0.02 * t) - 0.03 * (1 - t) ** 4, 0.17 - t * 0.61];
  }, pick(knots(6, 3, 0.17)), pick(knots(4, 3, 0.24)), PART.leather, ATLAS.cushion, (s, k) => 0.95 - 0.4 * smooth(0.45, 1, k) - 0.2 * smooth(0.85, 1, Math.abs(s)));

  b.pad((s, k, h) => {
    const e = Math.abs(s), t = (k + 1) / 2, y = 0.46 + t * 0.47, round = 1 - 0.05 * t * t - 0.13 * smooth(0.7, 1, k) ** 2;
    const bolster = 0.045 * smooth(0.55, 0.88, e) * (1 - 0.65 * smooth(0.5, 1, t)), lumbar = 0.02 * Math.sin(Math.min(1, t * 1.5) * Math.PI);
    return [s * 0.268 * round, y - 0.02 * e ** 4 * t, plane(y) + WRAP * s * s + h * (0.075 + bolster + lumbar)];
  }, pick(knots(6, 3, 0.17)), pick(knots(5, 3, 0.2)), PART.leather, ATLAS.back, (s, k) => 1 - 0.42 * smooth(0.1, -1, k) - 0.18 * smooth(0.85, 1, Math.abs(s)) - 0.12 * smooth(0.8, 1, k));

  b.pad((s, k, h) => {
    const y = 1.065 + k * 0.115, round = 1 - 0.14 * smooth(0.6, 1, Math.abs(k)) ** 2;
    return [s * 0.176 * round, y, plane(y) + 0.4 * WRAP * s * s + h * (0.08 + 0.022 * s * s)];
  }, pick(knots(4, 3, 0.3)), near ? knots(2, 3, 0.5) : [[-1, 0], [-0.4, 1], [0.5, 1], [1, 0]], PART.leather, ATLAS.head, (s, k) => 1 - 0.25 * smooth(-0.3, -1, k) - 0.15 * smooth(0.8, 1, Math.abs(s)));

  // Shell: a rounded rear, and the plane whose rim frames the leather.
  const ys = near ? knots(8, 2, 0.08) : ([[-1, 0], [0.35, 1], [0.6, 1], [1, 0]] as Knot[]), yOf = (k: number, s: number) => 0.7 + k * 0.5 - 0.05 * s ** 4 * smooth(0.8, 1, k);
  b.pad((s, k, h) => { const y = yOf(k, s); return [-s * shellHalf(y), y, plane(y) + WRAP * s * s - 0.012 - h * 0.045]; }, near ? knots(4, 2, 0.2) : [[-1, 1], [1, 1]], ys, PART.shell, ATLAS.smooth, (_, k) => 0.65 + 0.35 * smooth(-1, 0.3, k));
  b.pad((s, k) => { const y = yOf(k, s); return [s * shellHalf(y), y, plane(y) + WRAP * s * s - 0.012]; }, [-1, 0, 1].map((a) => [a, 1] as const), ys, PART.shell, ATLAS.smooth, () => 0.55);

  const face = (p: P3[], part: number, shade: number) => b.strip([p[0], p[1]], [p[3], p[2]], part, part === PART.wood ? ATLAS.wood : ATLAS.smooth, shade);
  face([[-0.262, 0.25, 0.14], [0.262, 0.25, 0.14], [0.262, 0.37, 0.145], [-0.262, 0.37, 0.145]], PART.shell, 0.7);

  const vertex = b.pos.length / 3, index = b.index.length, inner = 0.288, front = 0.16, rear = -0.52, split = -0.03, top = 0.635;
  if (near) {
    // Upholstered arm: rounded on the sitter's side, flat to the seam. Rows curve, so halves overlap a little at the rear to stay closed.
    b.pad((s, k, h) => [inner - 0.004 + ((s + 1) / 2) * (SEAM - inner + 0.006 + 0.004 * (k + 1)), 0.59 + h * (0.068 - 0.01 * smooth(-0.2, -1, k)), split + 0.025 - ((k + 1) / 2) * (split + 0.025 - rear)],
      knots(1, 3, 0.55, true), knots(2, 3, 0.16), PART.leather, ATLAS.plain, (s, k) => 0.95 - 0.35 * smooth(0.6, 1, k), false);

    // Timber tray round the cup holder. `rim` runs from the back of the seam, past the sitter, to the front of the seam.
    const rim: [number, number][] = [[SEAM + 0.002, split], [0.36, split], [0.322, split], [inner, split], [inner, 0.02], [inner, 0.06], [inner, 0.1], [0.3, 0.14], [0.332, front], [0.366, front], [SEAM, front]];
    const cz = 0.068, ring = (r: number, y: number) => rim.map((_, i): P3 => { const w = (i / (rim.length - 1)) * Math.PI; return [SEAM - r * Math.sin(w), y, cz - r * Math.cos(w)]; });
    const edge = (y: number) => rim.map(([x, z]): P3 => [x, y, z]);
    b.strip(edge(top), ring(0.05, top), PART.wood, ATLAS.wood, 1);
    b.strip(edge(top - 0.022), edge(top), PART.brass, ATLAS.smooth, 0.9);
    b.strip(ring(0.05, top), ring(0.041, top + 0.004), PART.brass, ATLAS.smooth, 1);
    b.strip(ring(0.041, top + 0.004), ring(0.038, top - 0.07), PART.shell, ATLAS.smooth, 0.6);
    b.strip(ring(0.038, top - 0.07), ring(0, top - 0.07), PART.shell, ATLAS.smooth, 0.35);

    // Console body under both, then the closing face that only shows at the end of a row.
    const body = (y: number) => [[inner + 0.01, rear], [inner + 0.01, 0.09], [0.31, 0.135], [0.338, front - 0.012], [SEAM, front - 0.012]].map(([x, z]): P3 => [x, y, z]);
    b.strip(body(0.13), body(top - 0.02), PART.shell, ATLAS.smooth, 0.8);
    face([[SEAM, 0.13, front - 0.012], [SEAM, 0.13, rear], [SEAM, 0.65, rear], [SEAM, top, front - 0.012]], PART.shell, 0.7);
    face([[SEAM, 0.13, rear], [inner + 0.01, 0.13, rear], [inner + 0.01, 0.62, rear], [SEAM, 0.62, rear]], PART.shell, 0.7);

    // Slim sled base.
    const post = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
      const loop = (y: number): P3[] => [[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]];
      b.strip(loop(y0), loop(y1), PART.shell, ATLAS.smooth, 0.5);
      face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], PART.shell, 0.6);
    };
    post(0.15, 0.185, 0.02, 0.3, -0.18, -0.12); post(0.14, 0.195, 0, 0.022, -0.36, 0.06);
  } else {
    face([[inner, top, split], [SEAM, top, split], [SEAM, top, rear], [inner, top, rear]], PART.leather, 0.9);
    face([[inner, top, front], [SEAM, top, front], [SEAM, top, split], [inner, top, split]], PART.wood, 0.9);
    face([[inner, 0.13, front], [SEAM, 0.13, front], [SEAM, top, front], [inner, top, front]], PART.shell, 0.75);
    face([[inner, 0.35, rear], [inner, 0.35, front], [inner, top, front], [inner, top, rear]], PART.shell, 0.6);
  }
  b.mirror(vertex, index);
}
/** The chair from 80 m and more, where it is a few pixels wide: the same masses and shades in a fifth of the triangles. */
function tinyChair(b: Builder) {
  const face = (p: P3[], part: number, shade: number) => b.strip([p[0], p[1]], [p[3], p[2]], part, part === PART.wood ? ATLAS.wood : ATLAS.smooth, shade);
  const zb = plane(0.46) + 0.07, zt = plane(0.93) + 0.07, zh = plane(1.18) + 0.07, back = -0.05;
  face([[-0.262, 0.47, 0.16], [0.262, 0.47, 0.16], [0.262, 0.46, zb], [-0.262, 0.46, zb]], PART.leather, 0.86);
  face([[-0.262, 0.46, zb], [0.262, 0.46, zb], [0.24, 0.93, zt], [-0.24, 0.93, zt]], PART.leather, 0.88);
  face([[-0.17, 0.95, zt], [0.17, 0.95, zt], [0.155, 1.18, zh], [-0.155, 1.18, zh]], PART.leather, 0.9);
  face([[0.284, 0.25, plane(0.25) + back], [-0.284, 0.25, plane(0.25) + back], [-0.2, 1.18, plane(1.18) + back], [0.2, 1.18, plane(1.18) + back]], PART.shell, 0.9);
  face([[-0.155, 1.18, zh], [0.155, 1.18, zh], [0.2, 1.18, plane(1.18) + back], [-0.2, 1.18, plane(1.18) + back]], PART.shell, 0.9);
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -SEAM : 0.288, x1 = s < 0 ? -0.288 : SEAM;
    face([[x0, 0.635, 0.16], [x1, 0.635, 0.16], [x1, 0.635, -0.52], [x0, 0.635, -0.52]], PART.leather, 0.85);
  }
  face([[-SEAM, 0.13, 0.15], [SEAM, 0.13, 0.15], [SEAM, 0.5, 0.16], [-SEAM, 0.5, 0.16]], PART.shell, 0.72);
}
function nearClub() { const b = new Builder(); clubChair(b, true); return b.build(); }
export const nearSeat = (club: boolean) => (club ? nearClub() : standSeat(true));
/** Between the two, for blocks seen whole. Club chairs go straight from one to the other. */
export const midSeat = (club: boolean) => (club ? null : standSeat(false));
