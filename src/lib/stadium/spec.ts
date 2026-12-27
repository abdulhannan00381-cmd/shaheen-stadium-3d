/**
 * Shared stadium contract. Every scene module derives its geometry from here, so nothing drifts apart.
 *
 * Units: metres. Y up. Origin: centre spot, pitch surface at y = 0.
 * Compass: +X north, -X south, -Z west, +Z east. The pitch's long axis is X.
 *
 * The bowl is a sweep. A point on it is (t, d, y):
 *   t  loop coordinate, 0..1, clockwise from above: 0 = middle of the West Stand, .25 north, .5 east, .75 south
 *   d  outward distance in metres from the base curve (front of the lower tier)
 *   y  height
 * The base curve is eight tangent-continuous arcs, so every offset of it is a true parallel curve.
 */
export type Vec3 = [number, number, number];

export const PITCH = { length: 105, width: 68, apronX: 57.2, apronZ: 38.6 } as const;

const D = Math.PI / 180;
const HX = 59.5, HZ = 41, R_SIDE = 900, R_END = 600, R_CORNER = 14;

/** Solve the two arc angles that make the side, corner and end arcs meet at the wanted half extents. */
function solveArcs() {
  let a = 2.8 * D, b = 2.6 * D;
  const f = (a: number, b: number) => [
    (R_SIDE - R_CORNER) * Math.sin(a) + R_END - (R_END - R_CORNER) * Math.cos(b) - HX,
    R_SIDE - (R_SIDE - R_CORNER) * Math.cos(a) + (R_END - R_CORNER) * Math.sin(b) - HZ,
  ];
  for (let i = 0; i < 40; i++) {
    const [f0, g0] = f(a, b), h = 1e-6, [fa, ga] = f(a + h, b), [fb, gb] = f(a, b + h);
    const A = (fa - f0) / h, B = (fb - f0) / h, C = (ga - g0) / h, E = (gb - g0) / h, det = A * E - B * C;
    a -= (E * f0 - B * g0) / det; b -= (A * g0 - C * f0) / det;
  }
  return { a, b };
}
const { a: A1, b: A2 } = solveArcs();
const Q = Math.PI / 2;

interface Arc { from: number; to: number; r: number; cx: number; cz: number }
/** phi is the outward normal's angle: 0 = west (-Z), 90deg = north (+X). normal = (sin phi, -cos phi) in XZ. */
const ARCS: Arc[] = (() => {
  const cxC = (R_SIDE - R_CORNER) * Math.sin(A1), czC = HZ - R_SIDE + (R_SIDE - R_CORNER) * Math.cos(A1);
  const out: Arc[] = [];
  out.push({ from: -A1, to: A1, r: R_SIDE, cx: 0, cz: -(HZ - R_SIDE) });
  out.push({ from: A1, to: Q - A2, r: R_CORNER, cx: cxC, cz: -czC });
  out.push({ from: Q - A2, to: Q + A2, r: R_END, cx: HX - R_END, cz: 0 });
  out.push({ from: Q + A2, to: 2 * Q - A1, r: R_CORNER, cx: cxC, cz: czC });
  out.push({ from: 2 * Q - A1, to: 2 * Q + A1, r: R_SIDE, cx: 0, cz: HZ - R_SIDE });
  out.push({ from: 2 * Q + A1, to: 3 * Q - A2, r: R_CORNER, cx: -cxC, cz: czC });
  out.push({ from: 3 * Q - A2, to: 3 * Q + A2, r: R_END, cx: -(HX - R_END), cz: 0 });
  out.push({ from: 3 * Q + A2, to: 4 * Q - A1, r: R_CORNER, cx: -cxC, cz: -czC });
  return out;
})();

/** t is measured at this offset, so sections are equally wide mid-bowl. */
const D_REF = 22;
const wrap = (v: number, m: number) => ((v % m) + m) % m;

/** Arc length from phi = -A1 to phi, on the curve offset outward by d. */
function lengthAt(phi: number, d: number) {
  let L = 0;
  for (const a of ARCS) {
    if (phi <= a.from) break;
    L += (Math.min(phi, a.to) - a.from) * (a.r + d);
  }
  return L;
}
export const perimeter = (d: number) => lengthAt(4 * Q - A1, d);

function phiAtLength(L: number, d: number) {
  for (const a of ARCS) {
    const len = (a.to - a.from) * (a.r + d);
    if (L <= len) return a.from + L / (a.r + d);
    L -= len;
  }
  return 4 * Q - A1;
}
const L0 = (d: number) => lengthAt(0, d);
function phiAtT(t: number) {
  const P = perimeter(D_REF);
  return phiAtLength(wrap(t * P + L0(D_REF), P), D_REF);
}

export interface BowlFrame { x: number; z: number; /** outward normal */ nx: number; nz: number; /** rotation.y that turns local +Z toward the pitch */ yaw: number }

function frameAtPhi(phi: number, d: number): BowlFrame {
  const a = ARCS.find((s) => phi <= s.to + 1e-9) ?? ARCS[ARCS.length - 1];
  const nx = Math.sin(phi), nz = -Math.cos(phi);
  return { x: a.cx + nx * (a.r + d), z: a.cz + nz * (a.r + d), nx, nz, yaw: Math.atan2(-nx, -nz) };
}
/** Point and outward normal at loop coordinate t, offset d. The main building block for sweeps and instances. */
export const bowlFrame = (t: number, d: number): BowlFrame => frameAtPhi(phiAtT(t), d);
export const bowlPoint = (t: number, d: number, y: number): Vec3 => { const f = bowlFrame(t, d); return [f.x, y, f.z]; };

/** Metres travelled along the offset-d curve between t0 and t1 (t1 > t0, less than one lap). */
export function arcLength(t0: number, t1: number, d: number) {
  const P = perimeter(d), a = lengthAt(phiAtT(t0), d), b = lengthAt(phiAtT(t1), d);
  return wrap(b - a, P) || (t1 - t0 >= 1 ? P : 0);
}
/** Frame reached by walking `metres` from t0 along the offset-d curve. */
export function walk(t0: number, metres: number, d: number): BowlFrame {
  const P = perimeter(d);
  return frameAtPhi(phiAtLength(wrap(lengthAt(phiAtT(t0), d) + metres, P), d), d);
}
/** `n` t values around the loop, denser on the corners. Closed: the last value equals the first + 1. */
export function loopSamples(n: number): number[] {
  const P = perimeter(D_REF), base = L0(D_REF), out: number[] = [];
  const weights = ARCS.map((a) => (a.r === R_CORNER ? 1.6 : 0.6) * (a.to - a.from) * (a.r + D_REF));
  const W = weights.reduce((s, w) => s + w, 0);
  let L = 0;
  ARCS.forEach((a, i) => {
    const len = (a.to - a.from) * (a.r + D_REF), k = Math.max(2, Math.round((n * weights[i]) / W));
    for (let j = 0; j < k; j++) out.push((L + (len * j) / k - base) / P);
    L += len;
  });
  out.push(out[0] + 1);
  return out;
}

/* ------------------------------------------------------------------ tiers */
export type TierId = 'lower' | 'club' | 'upper';
export interface Tier {
  id: TierId; name: string; base: number; rows: number;
  /** d of the front edge of row 0, tread depth */ d0: number; tread: number;
  /** floor height of row 0, first riser, riser growth per row (gives the parabolic rake) */ y0: number; rise: number; riseGrow: number;
  seatPitch: number;
  /** stairway opening in the middle of each section: rows [from, to], width */ vomitory: { from: number; to: number; width: number } | null;
}
export const TIERS: Record<TierId, Tier> = {
  lower: { id: 'lower', name: 'Lower Tier', base: 101, rows: 22, d0: 1.2, tread: 0.8, y0: 1.2, rise: 0.3, riseGrow: 0.006, seatPitch: 0.52, vomitory: { from: 11, to: 14, width: 2.4 } },
  club: { id: 'club', name: 'Business Class', base: 201, rows: 6, d0: 18.6, tread: 1.16, y0: 12.0, rise: 0.56, riseGrow: 0, seatPitch: 0.8, vomitory: null },
  upper: { id: 'upper', name: 'Upper Tier', base: 301, rows: 25, d0: 24.0, tread: 0.8, y0: 19.6, rise: 0.5, riseGrow: 0.004, seatPitch: 0.52, vomitory: { from: 7, to: 10, width: 2.4 } },
};
export const TIER_LIST: Tier[] = [TIERS.lower, TIERS.club, TIERS.upper];
/** Floor height of a row. */
export const rowY = (T: Tier, r: number) => T.y0 + r * T.rise + (r * (r - 1) * T.riseGrow) / 2;
/** d of a row's front edge; the row occupies [rowD, rowD + tread]. */
export const rowD = (T: Tier, r: number) => T.d0 + r * T.tread;
export const tierBack = (T: Tier) => ({ d: rowD(T, T.rows), y: rowY(T, T.rows - 1) });

/** Fixed structural lines, shared by structure, lighting and displays. */
export const LINES = {
  /** pitch-side wall */ wall: { d: 0.6, y: 1.1 },
  /** club fascia: carries the white ribbon board */ clubFascia: { d: 18.3, y0: 10.7, y1: 12.7 },
  /** lounge glazing behind the club seats */ lounge: { d: 25.9, y0: 15.1, y1: 18.3 },
  /** upper fascia: carries the upper ribbon board */ upperFascia: { d: 23.7, y0: 18.3, y1: 20.5 },
  /** rim behind the last upper row */ rim: { d: 45.2, y: 36.0 },
  /** outer face of the building */ facade: { d: 47.5, y0: 0, y1: 35.0 },
  /** roof, only shown for section and seat views: inner edge, outer edge */ roof: { dIn: 14, yIn: 43.5, dOut: 48, yOut: 40.5 },
} as const;
export const SITE = { plazaD: 92, roadIn: 126.5, roadOut: 141.5 } as const;

/* --------------------------------------------------------------- sections */
export const SECTIONS_PER_TIER = 24;
export type StandId = 'west' | 'north' | 'east' | 'south';
export interface Section { id: number; index: number; tier: Tier; stand: StandId; standName: string; t0: number; t1: number; tMid: number }
const STAND_OF = (i: number): [StandId, string] =>
  i < 7 ? ['west', 'West Stand'] : i < 12 ? ['north', 'North End'] : i < 19 ? ['east', 'East Stand'] : ['south', 'South End'];
/** t of the aisle before section index i. */
export const aisleT = (i: number) => (i - 3.5) / SECTIONS_PER_TIER;
export const SECTIONS: Section[] = TIER_LIST.flatMap((tier) =>
  Array.from({ length: SECTIONS_PER_TIER }, (_, i) => {
    const [stand, standName] = STAND_OF(i);
    return { id: tier.base + i, index: i, tier, stand, standName, t0: aisleT(i), t1: aisleT(i + 1), tMid: aisleT(i + 0.5) };
  }),
);
export const SECTION_BY_ID = new Map(SECTIONS.map((s) => [s.id, s]));

/* ------------------------------------------------------------------ seats */
export const AISLE_HALF = 0.62;
export interface SeatRef { section: number; row: number; seat: number }
export interface SeatPose { x: number; y: number; z: number; yaw: number }

const countCache = new Map<number, number[]>();
/** Seat positions in each row of a section, including the ones the stairway opening removes. */
export function rowCounts(s: Section): number[] {
  let c = countCache.get(s.id);
  if (!c) {
    c = Array.from({ length: s.tier.rows }, (_, r) =>
      Math.floor((arcLength(s.t0, s.t1, rowD(s.tier, r) + 0.45) - 2 * AISLE_HALF) / s.tier.seatPitch));
    countCache.set(s.id, c);
  }
  return c;
}
const seatOffset = (s: Section, row: number, seat: number) => {
  const d = rowD(s.tier, row) + 0.45, len = arcLength(s.t0, s.t1, d), n = rowCounts(s)[row];
  return { d, len, at: len / 2 + (seat - (n - 1) / 2) * s.tier.seatPitch };
};
/** False where the stairway opening is. */
export function seatExists(s: Section, row: number, seat: number) {
  const n = rowCounts(s)[row];
  if (row < 0 || row >= s.tier.rows || seat < 0 || seat >= n) return false;
  const v = s.tier.vomitory;
  if (!v || row < v.from || row > v.to) return true;
  const { len, at } = seatOffset(s, row, seat);
  return Math.abs(at - len / 2) > v.width / 2 + 0.35;
}
/** Centre of the seat at floor level; local +Z faces the pitch. */
export function seatPose(s: Section, row: number, seat: number): SeatPose {
  const { d, at } = seatOffset(s, row, seat), f = walk(s.t0, at, d);
  return { x: f.x, y: rowY(s.tier, row), z: f.z, yaw: f.yaw };
}
export const EYE = 1.18;
export function seatEye(ref: SeatRef): Vec3 {
  const s = SECTION_BY_ID.get(ref.section)!, p = seatPose(s, ref.row, ref.seat);
  return [p.x, p.y + EYE, p.z];
}
/** Middle of a section's seating surface, for labels and camera targets. */
export function sectionCentre(s: Section): Vec3 {
  const r = (s.tier.rows - 1) / 2;
  return bowlPoint(s.tMid, rowD(s.tier, r) + 0.4, rowY(s.tier, Math.floor(r)) + 0.5);
}
