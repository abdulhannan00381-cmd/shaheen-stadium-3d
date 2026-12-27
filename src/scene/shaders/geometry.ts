import * as THREE from 'three';
import { LINES, bowlPoint, loopSamples } from '@/lib/stadium/spec';

/** Turf reaches just short of the pitch-side wall's face. */
const TURF_D = LINES.wall.d - 0.1;

/** The outline is convex, so a fan from the centre spot covers it. */
export function pitchGeometry() {
  const ts = loopSamples(160), n = ts.length - 1;
  const pos = new Float32Array((n + 1) * 3), nor = new Float32Array((n + 1) * 3), uv = new Float32Array((n + 1) * 2), idx: number[] = [];
  nor[1] = 1;
  for (let i = 0; i < n; i++) {
    const [x, , z] = bowlPoint(ts[i], TURF_D, 0);
    pos.set([x, 0, z], (i + 1) * 3);
    nor.set([0, 1, 0], (i + 1) * 3);
    uv.set([x, z], (i + 1) * 2);
    idx.push(0, ((i + 1) % n) + 1, i + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
