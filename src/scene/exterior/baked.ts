import * as THREE from 'three';
import groundUrl from './baked/ground.webp';
import farUrl from './baked/far.webp';
import skinUrl from './baked/skin.webp';
import treesUrl from './baked/trees.webp';
import envUrl from './baked/env.webp';
import ribbonUrl from '../emissive/art/ribbon.webp';
import overUrl from '../emissive/art/overlay.webp';
import ballUrl from '../emissive/art/ball.webp';
import flagUrl from '../emissive/art/flag.webp';
import flyUrl from '../emissive/art/fly.webp';

/**
 * Light worked out ahead of time. The stadium and its surroundings were lit once in Blender by following every ray of the
 * late afternoon sun and sky; these pictures hold the result, so the app only has to show it. Made by design-options/bake.py.
 */
const URLS = { ground: groundUrl.src, far: farUrl.src, skin: skinUrl.src, trees: treesUrl.src, env: envUrl.src, ribbon: ribbonUrl.src, over: overUrl.src, ball: ballUrl.src, flag: flagUrl.src, fly: flyUrl.src };
export type BakedName = keyof typeof URLS;
export const BAKED = {} as Record<BakedName, THREE.Texture>;

let loading: Promise<void> | null = null;
/** Pictures are fetched and decoded off the main thread, before the 3D scene starts. */
export function loadBaked() {
  return (loading ??= Promise.all((Object.keys(URLS) as BakedName[]).map(async (name) => {
    const answer = await fetch(URLS[name]);
    if (!answer.ok) throw new Error(`Picture ${name} did not load: ${answer.status}`);
    const image = await createImageBitmap(await answer.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new THREE.Texture(image as unknown as HTMLImageElement);
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = name === 'ribbon' ? 16 : name === 'ground' ? 8 : name === 'trees' ? 1 : 4;
    if (name === 'env' || name === 'ribbon') t.wrapS = THREE.RepeatWrapping;
    t.needsUpdate = true; BAKED[name] = t;
  })).then(() => {}, (e) => { loading = null; throw e; }));
}
export const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

/** Exposure that the overview's tone map applies (post/index.tsx): the pictures are finished film, so it is taken out again. */
const SHOWN = 1.15 * 1.12;
export const HAZE = '#b5ad9c';
const haze = new THREE.Color(HAZE);
export const BAKED_GLSL = /* glsl */ `
/** Undoes the tone map for a colour that is already final, so it reaches the screen unchanged. */
vec3 oFinal(vec3 y) {
  float top = max(y.r, max(y.g, y.b));
  if (top > 0.76) { float want = min(top, 0.965), raw = 0.0576 / (1.0 - want) - 0.24 + 0.76; y *= raw / top; }
  float m = min(y.r, min(y.g, y.b)), x = m < 0.04 ? sqrt(max(m, 0.0) / 6.25) : m + 0.04;
  return (y + (x - m)) / ${SHOWN.toFixed(4)};
}
/** Air between the lens and a place far behind the stadium. */
vec3 oAir(vec3 c, vec3 w) {
  float k = clamp((distance(cameraPosition, w) - length(cameraPosition) + 10.0) / 600.0, 0.0, 1.0);
  return mix(c, vec3(${haze.r.toFixed(4)}, ${haze.g.toFixed(4)}, ${haze.b.toFixed(4)}), 0.88 * k * k * (3.0 - 2.0 * k) + 0.05 * k);
}
`;
export const GROUND_GLSL = /* glsl */ `
uniform sampler2D uGround, uFar;
vec3 oGround(vec2 p) {
  vec2 a = vec2(p.x / 500.0, -p.y / 463.54), b = vec2(p.x, -p.y) / 1300.0 + 0.5, e = abs(a);
  vec3 near = texture2D(uGround, a + 0.5).rgb, far = texture2D(uFar, b).rgb;
  return mix(near, far, smoothstep(0.455, 0.495, max(e.x, e.y)));
}
`;
/** Sky, sun glare, trees and paving as seen from beside the building. */
export const ENV_GLSL = /* glsl */ `
uniform sampler2D uEnv;
vec3 oEnv(vec3 d, float lod) { return textureLod(uEnv, vec2(0.5 + atan(d.x, -d.z) / 6.2831853, 0.5 + asin(clamp(d.y, -1.0, 1.0)) / 3.14159265), lod).rgb; }
`;
