import * as THREE from 'three';
import { arcLength, bowlFrame, loopSamples, perimeter, walk, type BowlFrame, type Vec3 } from '@/lib/stadium/spec';

/** A profile point: outward offset d, height y. */
export type DY = readonly [d: number, y: number];

/** A radial line of the bowl. Offsets are parallel curves, so any d on it is base + normal * d. */
export interface Station { x: number; z: number; nx: number; nz: number }
const toStation = (f: BowlFrame, d: number): Station => ({ x: f.x - f.nx * d, z: f.z - f.nz * d, nx: f.nx, nz: f.nz });
export const stationAt = (t: number) => toStation(bowlFrame(t, 0), 0);
/** Point at offset d and height y, moved s metres sideways (clockwise from above). */
export const at = (p: Station, d: number, y: number, s = 0): Vec3 => [p.x + p.nx * d - p.nz * s, y, p.z + p.nz * d + p.nx * s];

/** Radial lines at an even spacing, near `pitch` metres, measured at offset d. */
export function evenStations(pitch: number, d: number): Station[] {
  const P = perimeter(d), n = Math.round(P / pitch);
  return Array.from({ length: n }, (_, i) => toStation(walk(0, (i * P) / n, d), d));
}
/** Half-width in t that spans `metres` either side of t at offset d. */
export function halfSpan(t: number, metres: number, d: number) {
  let dt = 1e-3;
  for (let i = 0; i < 4; i++) dt *= metres / arcLength(t, t + dt, d);
  return dt;
}
const wrap01 = (v: number) => ((v % 1) + 1) % 1;
export type Gap = readonly [t0: number, t1: number];
const inGap = (t: number, gaps: readonly Gap[]) => gaps.some(([a, b]) => wrap01(t - a) < b - a);

interface RingSample extends Station { t: number; /** arc length at d = 0 */ s: number; /** turned angle, so length at d is s + phi * d */ phi: number }
/**
 * One sampling of the loop shared by every sweep, so neighbouring parts meet vertex to vertex.
 * `cuts` are exact t values that openings need as edges.
 */
export function makeRing(n: number, cuts: number[] = []): RingSample[] {
  const base = loopSamples(n), t0 = base[0], P = perimeter(0);
  const exact = cuts.map((t) => t0 + wrap01(t - t0));
  const near = 0.12 / P;
  const inner = base.slice(1, -1).filter((t) => exact.every((e) => Math.abs(e - t) > near)).concat(exact).sort((a, b) => a - b);
  const ts = [t0, ...inner.filter((t, i) => i === 0 || t - inner[i - 1] > 1e-7), t0 + 1];
  let phi = 0;
  const out: RingSample[] = [];
  ts.forEach((t, i) => {
    const p = stationAt(t), q = out[i - 1];
    if (q) phi += Math.atan2(q.nx * p.nz - q.nz * p.nx, q.nx * p.nx + q.nz * p.nz);
    out.push({ ...p, t, phi, s: i === 0 ? 0 : i === ts.length - 1 ? P : arcLength(t0, t, 0) });
  });
  return out;
}
export type Ring = ReturnType<typeof makeRing>;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export type Hexa = [Vec3, Vec3, Vec3, Vec3, Vec3, Vec3, Vec3, Vec3];
/** Box faces: pitch side, outer side, left, right, top, underside. */
export type BoxFace = 'p' | 'o' | 'l' | 'r' | 't' | 'u';
const HEXA_FACES: Record<BoxFace, [number, number, number, number]> = { p: [0, 1, 5, 4], o: [2, 3, 7, 6], l: [3, 0, 4, 7], r: [1, 2, 6, 5], t: [4, 5, 6, 7], u: [0, 1, 2, 3] };

/** Collects everything that shares a material into one indexed geometry. UVs are metres. */
export class Builder {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; idx: number[] = [];

  private vert(p: Vec3, n: Vec3, u: number, v: number) {
    this.pos.push(...p); this.nor.push(...n); this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }
  /** Flat face through a, b, c, d in order, turned so its normal agrees with `toward`. */
  face(a: Vec3, b: Vec3, c: Vec3, d: Vec3, toward: Vec3) {
    const n = unit(cross(sub(c, a), sub(d, b))), flip = dot(n, toward) < 0;
    const N: Vec3 = flip ? [-n[0], -n[1], -n[2]] : n;
    const U = unit(sub(b, a)), V = cross(n, U);
    const [i, j, k, l] = [a, b, c, d].map((p) => this.vert(p, N, dot(sub(p, a), U), dot(sub(p, a), V)));
    if (flip) this.idx.push(i, k, j, i, l, k); else this.idx.push(i, j, k, i, k, l);
  }
  /** Flat face a, b, c, d (from its lower left, round to the upper left, as read) showing one rectangle of an atlas. */
  decal(a: Vec3, b: Vec3, c: Vec3, d: Vec3, u0: number, v0: number, u1: number, v1: number) {
    const n = unit(cross(sub(b, a), sub(d, a))), i = this.vert(a, n, u0, v0);
    this.vert(b, n, u1, v0); this.vert(c, n, u1, v1); this.vert(d, n, u0, v1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Eight corners: base 0-3 in order, top 4-7 above them. */
  hexa(c: Hexa, faces = 'polrtu') {
    const mid = c.reduce<Vec3>((m, p) => [m[0] + p[0] / 8, m[1] + p[1] / 8, m[2] + p[2] / 8], [0, 0, 0]);
    for (const f of faces) {
      const [i, j, k, l] = HEXA_FACES[f as BoxFace];
      this.face(c[i], c[j], c[k], c[l], sub([(c[i][0] + c[k][0]) / 2, (c[i][1] + c[k][1]) / 2, (c[i][2] + c[k][2]) / 2], mid));
    }
  }
  /** Box in a station's frame: s sideways, d outward, y up. */
  box(p: Station, s0: number, s1: number, d0: number, d1: number, y0: number, y1: number, faces?: string) {
    this.hexa([at(p, d0, y0, s0), at(p, d0, y0, s1), at(p, d1, y0, s1), at(p, d1, y0, s0),
      at(p, d0, y1, s0), at(p, d0, y1, s1), at(p, d1, y1, s1), at(p, d1, y1, s0)], faces);
  }
  /** Axis-aligned box. */
  aabb(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, faces?: string) {
    this.hexa([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], faces);
  }
  /** Square member from a to b, w wide and h deep. */
  beam(a: Vec3, b: Vec3, w: number, h = w) {
    const dir = unit(sub(b, a)), side = unit(cross(dir, Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), up = cross(side, dir);
    const c = (p: Vec3, i: number, j: number): Vec3 => [0, 1, 2].map((k) => p[k] + (side[k] * i * w + up[k] * j * h) / 2) as Vec3;
    this.hexa([c(a, -1, -1), c(a, 1, -1), c(a, 1, 1), c(a, -1, 1), c(b, -1, -1), c(b, 1, -1), c(b, 1, 1), c(b, -1, 1)]);
  }
  /** Smooth-shaded round bar from a to b. */
  bar(a: Vec3, b: Vec3, r: number, sides = 8) {
    const dir = unit(sub(b, a)), side = unit(cross(dir, Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), up = cross(side, dir);
    const len = Math.hypot(...sub(b, a)), first = this.pos.length / 3;
    for (let i = 0; i <= sides; i++) {
      const w = (i / sides) * Math.PI * 2, n = [0, 1, 2].map((k) => side[k] * Math.cos(w) + up[k] * Math.sin(w)) as Vec3;
      for (const [p, v] of [[a, 0], [b, len]] as const) this.vert([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n, w * r, v);
    }
    for (let i = 0; i < sides; i++) { const k = first + i * 2; this.idx.push(k, k + 1, k + 3, k, k + 3, k + 2); }
  }
  /**
   * Sweep a profile round the ring. The surface faces left of the direction of travel (d to the right, y up):
   * outward = up, upward = toward the pitch, downward = away from the pitch, inward = down.
   * Edges between segments are hard; shading along the loop is smooth.
   */
  sweep(ring: Ring, profile: readonly DY[], gaps: readonly Gap[] = [], only = false) {
    const open = ring.slice(1).map((q, i) => gaps.length > 0 && inGap((ring[i].t + q.t) / 2, gaps) !== only);
    let v = 0;
    for (let k = 0; k + 1 < profile.length; k++) {
      const [d0, y0] = profile[k], [d1, y1] = profile[k + 1], len = Math.hypot(d1 - d0, y1 - y0), first = this.pos.length / 3;
      const out = -(y1 - y0) / len, up = (d1 - d0) / len, dm = (d0 + d1) / 2;
      for (const p of ring) {
        const n: Vec3 = [p.nx * out, up, p.nz * out], u = p.s + p.phi * dm;
        this.vert(at(p, d0, y0), n, u, v); this.vert(at(p, d1, y1), n, u, v + len);
      }
      for (let i = 0; i + 1 < ring.length; i++) {
        if (open[i]) continue;
        const a = first + i * 2;
        this.idx.push(a, a + 2, a + 3, a, a + 3, a + 1);
      }
      v += len;
    }
  }
  get triangles() { return this.idx.length / 3; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
/** Closed square section for thin rails, travelled so the faces point out. */
export const railProfile = (d: number, y: number, r = 0.025): DY[] => [[d - r, y - r], [d - r, y + r], [d + r, y + r], [d + r, y - r], [d - r, y - r]];

export type PartName = 'stairwell' | 'strip' | 'terrace' | 'marks' | 'concrete' | 'clubFloor' | 'aisle' | 'fascia' | 'steel' | 'rail' | 'glass' | 'paint' | 'interior' | 'roofSkin' | 'net';
/** Builders by material name, created on first use. */
export class Parts {
  map = new Map<PartName, Builder>();
  get(name: PartName) {
    let b = this.map.get(name);
    if (!b) this.map.set(name, (b = new Builder()));
    return b;
  }
}
