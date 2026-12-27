import * as THREE from 'three';

interface PassLike { renderToScreen?: boolean; fullscreenMaterial?: THREE.Material | null }

/** Every material the passes draw with, split by whether it draws to the canvas. The libraries keep them in private fields, so this walks them. */
export function passMaterials(passes: readonly object[]) {
  const offscreen = new Set<THREE.Material>(), screen = new Set<THREE.Material>(), seen = new Set<object>();
  const walk = (o: unknown, depth: number) => {
    if (!o || typeof o !== 'object' || depth > 5 || seen.has(o)) return;
    seen.add(o);
    if (o instanceof THREE.Material) { offscreen.add(o); return; }
    if (o instanceof THREE.Mesh) { walk(o.material, depth + 1); return; }
    if (o instanceof THREE.Object3D || o instanceof THREE.Texture || o instanceof THREE.WebGLRenderTarget || o instanceof THREE.WebGLRenderer || ArrayBuffer.isView(o)) return;
    for (const v of o instanceof Map || o instanceof Set ? o.values() : Object.values(o)) walk(v, depth + 1);
  };
  for (const p of passes as PassLike[]) {
    if (p.renderToScreen && p.fullscreenMaterial) { screen.add(p.fullscreenMaterial); seen.add(p.fullscreenMaterial); }
    walk(p, 0);
  }
  return { offscreen, screen };
}
