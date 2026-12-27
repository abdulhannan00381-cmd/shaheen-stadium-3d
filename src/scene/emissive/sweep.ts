import * as THREE from 'three';
import { bowlFrame, loopSamples, perimeter, arcLength } from '@/lib/stadium/spec';

/**
 * Collects vertical strips into one geometry.
 * uv.x is metres along the surface, left to right for the viewer; uv.y is 0 at the bottom edge, 1 at the top.
 * aKind is a free per-strip number for the shader.
 */
export class Strips {
  private pos: number[] = []; private uv: number[] = []; private kind: number[] = []; private index: number[] = [];

  /** Points must run left to right as the viewer sees them, which also makes the front face point at the viewer. */
  add(points: { x: number; z: number; s: number }[], y0: number, y1: number, kind = 0) {
    const base = this.kind.length;
    points.forEach((p, i) => {
      this.pos.push(p.x, y0, p.z, p.x, y1, p.z);
      this.uv.push(p.s, 0, p.s, 1);
      this.kind.push(kind, kind);
      if (i) { const b = base + i * 2; this.index.push(b - 2, b, b + 1, b - 2, b + 1, b - 1); }
    });
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.kind, 1));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    return g;
  }
}

/** The whole loop at offset d. From the pitch, left to right is increasing t; from outside it is decreasing t. */
export function loopPoints(d: number, side: 'pitch' | 'outside', n = 200) {
  const ts = loopSamples(n), P = perimeter(d), last = ts.length - 1;
  const pts = ts.map((t, i) => {
    const f = bowlFrame(t, d);
    return { x: f.x, z: f.z, s: i === last ? P : arcLength(ts[0], t, d) };
  });
  return side === 'pitch' ? pts : pts.reverse().map((p) => ({ ...p, s: P - p.s }));
}
/** Pattern length nearest to `want` that fits the loop a whole number of times, so there is no seam. */
export const fitRepeat = (d: number, want: number) => { const P = perimeter(d); return P / Math.max(1, Math.round(P / want)); };
