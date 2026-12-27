import * as THREE from 'three';

/** Prefixed names, so they cannot collide with three's own chunks inside the standard material. */
export const COMMON = /* glsl */ `
float apHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float apNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(apHash(i), apHash(i + vec2(1.0, 0.0)), f.x), mix(apHash(i + vec2(0.0, 1.0)), apHash(i + 1.0), f.x), f.y);
}
/** Pixel footprint of a coordinate. */
float apPx(float v) { return length(vec2(dFdx(v), dFdy(v))); }
/** Painted line: true width up close, at least about a pixel wide far away, thinned in opacity so it does not get heavy. */
float apStroke(float sd, float halfW, float px) {
  float h = max(halfW, 0.55 * px);
  return (1.0 - smoothstep(h - 0.5 * px, h + 0.5 * px + 1e-4, abs(sd))) * pow(halfW / h, 0.4);
}
/** Noise of about one 8-bit step after encoding; dark gradients band without it. */
vec3 apDither(vec3 c, vec2 frag) {
  return max(c + (apHash(frag) - 0.5) * 0.0086 * sqrt(max(c, 0.0)), 0.0);
}
`;

/** GLSL literal of an sRGB palette colour in the linear working space. */
export const rgb = (hex: string) => {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(5)}, ${c.g.toFixed(5)}, ${c.b.toFixed(5)})`;
};
/** GLSL float literal. */
export const fl = (n: number) => n.toFixed(4);
