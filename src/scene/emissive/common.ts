import { useEffect } from 'react';
import * as THREE from 'three';

/** Frees GPU memory on unmount. three uploads a disposed object again if it is reused, so StrictMode's second mount is safe. */
export function useDispose(items: Record<string, { dispose(): void }>) {
  useEffect(() => () => Object.values(items).forEach((i) => i.dispose()), [items]);
}
/** Fog uniforms, so displays sink into the haze with everything else when the scene has fog. */
export const fogUniforms = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog) as Record<string, THREE.IUniform>;

/** Thin repeating line, box-filtered: x in periods, w = line width as a share of the period. */
export const GLSL_LINE = /* glsl */ `
float gridLine(float x, float w) {
  float f = fwidth(x), d = abs(fract(x) - 0.5);
  float hard = smoothstep(0.5 - w * 0.5 - f, 0.5 - w * 0.5 + f, d);
  return mix(hard, w, smoothstep(0.25, 0.7, f));
}
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; return fract(p * (p + p)); }
`;
/** Screen-space dissolve matching the roof fade. */
export const GLSL_DISSOLVE = /* glsl */ `
void dissolve(float amount) {
  if (amount < 0.995 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > amount) discard;
}
`;
