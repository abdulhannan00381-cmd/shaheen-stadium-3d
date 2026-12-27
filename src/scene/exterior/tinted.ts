import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Builder } from '../structure/sweep';

/** Merges pieces, then frees them. */
export function mergeAll(parts: THREE.BufferGeometry[]) {
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}
const fill = (g: THREE.BufferGeometry, name: string, v: number[]) => {
  const n = g.getAttribute('position').count, a = new Float32Array(n * v.length);
  for (let i = 0; i < n; i++) a.set(v, i * v.length);
  return g.setAttribute(name, new THREE.BufferAttribute(a, v.length));
};
/** One colour for every vertex. '#ffe0b0*3' is that colour times three: anything above 1 is drawn as a light source. */
export function paint(g: THREE.BufferGeometry, tint: string) {
  const [hex, gain] = tint.split('*');
  return fill(g, 'color', new THREE.Color(hex).multiplyScalar(gain ? +gain : 1).toArray());
}
/**
 * Builders by colour, merged into one geometry with vertex colours: a whole group of materials for one draw call.
 * '#d9dedc@0.7' is a colour with that much lamp light on it.
 */
export class Tinted {
  private map = new Map<string, Builder>();
  get(tint: string) {
    let b = this.map.get(tint);
    if (!b) this.map.set(tint, (b = new Builder()));
    return b;
  }
  build() { return mergeAll([...this.map].map(([tint, b]) => { const [color, light] = tint.split('@'); return fill(paint(b.build(), color), 'aLight', [+(light ?? 0)]); })); }
}
