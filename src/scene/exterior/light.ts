import * as THREE from 'three';

/**
 * Late afternoon light for what moves outside the bowl: people, cars and flags. The rest has its light baked in (baked.ts); the sun is the same.
 * Values are linear irradiance over pi: an unshaded surface of albedo a facing straight up shows a * (oSky + oSun * dir.y).
 */
const vec = (x: number, y: number, z: number) => `vec3(${x.toFixed(4)}, ${y.toFixed(4)}, ${z.toFixed(4)})`;
const of = (hex: string) => { const c = new THREE.Color(hex); return vec(c.r, c.g, c.b); };
const D = new THREE.Vector3(-0.774, 0.292, -0.562).normalize();
/** Toward the low sun. Same direction as in design-options/stadium.py, where every picture of the exterior was lit. */
export const SUN_DIR = [D.x, D.y, D.z] as const;
/** What the landscape fades into, and the sky at the horizon: the stadium stands alone in it. */
export const BACKDROP = '#b5ad9c';
/** Offsets from the bowl between which the land fades. */
export const FADE = { from: 300, to: 640 } as const;

/** The sun's own camera: a box round the plaza and the first rows of trees. */
export const SUN_CAMERA = (() => {
  const c = new THREE.OrthographicCamera(-178, 178, 122, -122, 40, 560);
  c.position.set(D.x, D.y, D.z).multiplyScalar(300); c.lookAt(0, 0, 0); c.updateMatrixWorld(); c.updateProjectionMatrix();
  return c;
})();
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
export const SUN_MATRIX = BIAS.multiply(SUN_CAMERA.projectionMatrix).multiply(SUN_CAMERA.matrixWorldInverse);

/** Depth texture that a shader compares against in hardware, four texels to a tap. */
export function shadeTexture(width: number, height = width) {
  const t = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
  t.compareFunction = THREE.LessEqualCompare; t.minFilter = t.magFilter = THREE.LinearFilter;
  // Without this a texture that no target has drawn into is never created, and every draw that binds it fails.
  t.needsUpdate = true;
  return t;
}
/** Shared by every outside material. `uShade` holds the cast shadows once they have been drawn; until then `uCast` is 0 and all is in the sun. */
export const SHADE = { uShade: { value: null as THREE.DepthTexture | null }, uSun: { value: SUN_MATRIX }, uCast: { value: 0 } };

export const LIGHT_GLSL = /* glsl */ `
uniform highp sampler2DShadow uShade;
uniform mat4 uSun;
uniform float uCast;
const vec3 oSky = ${vec(0.30, 0.335, 0.40)};
const vec3 oSun = ${vec(1.75, 1.35, 0.88)};
const vec3 oDir = ${vec(D.x, D.y, D.z)};
const vec3 oWarm = ${of('#fff5ea')};
const vec3 oBack = ${of(BACKDROP)};
/** 1 in the sun, 0 in shade; one tap, for small things. */
/** 1 past the edge of the map, where a clamped lookup would smear shadows into stripes. */
float oOff(vec2 q) { vec2 e = abs(q - 0.5); return smoothstep(0.485, 0.497, max(e.x, e.y)); }
float oCast(vec3 w) { if (uCast < 0.5) return 1.0; vec3 q = (uSun * vec4(w, 1.0)).xyz; return max(texture(uShade, vec3(q.xy, q.z - 0.0012)), oOff(q.xy)); }
/** The same with a soft edge about a metre wide. */
float oShadow(vec3 w, vec3 n) {
  if (uCast < 0.5) return 1.0;
  vec3 q = (uSun * vec4(w + n * 0.28, 1.0)).xyz; q.z -= 0.0009;
  vec2 r = vec2(0.0016, 0.0023); float s = 0.0;
  s += texture(uShade, q + vec3(r * vec2(0.9, 0.1), 0.0)); s += texture(uShade, q + vec3(r * vec2(-0.2, 0.95), 0.0));
  s += texture(uShade, q + vec3(r * vec2(-0.95, -0.15), 0.0)); s += texture(uShade, q + vec3(r * vec2(0.25, -0.9), 0.0));
  s += texture(uShade, q + vec3(r * vec2(0.4, 0.42), 0.0)); s += texture(uShade, q + vec3(r * vec2(-0.42, -0.38), 0.0));
  return max(s / 6.0, oOff(q.xy));
}
/** Sky from above, a little light back from the ground, and the sun as far as it gets through. */
vec3 oLight(vec3 n, float sun) { return oSky * (0.62 + 0.38 * n.y) + vec3(0.050, 0.052, 0.048) * (0.5 - 0.5 * n.y) + oSun * max(dot(n, oDir), 0.0) * sun; }
/** The surroundings as a satin surface shows them: dark ground, bright horizon, deep zenith, and the glare round the sun. */
vec3 oMirror(vec3 r, float sun) {
  vec3 sky = mix(vec3(0.60, 0.62, 0.62), vec3(0.10, 0.145, 0.20), smoothstep(0.0, 0.7, r.y));
  float s = max(dot(r, oDir), 0.0);
  return mix(vec3(0.085, 0.095, 0.095), sky, smoothstep(-0.10, 0.08, r.y)) + oSun * (0.7 * pow(s, 6.0) + 2.6 * pow(s, 60.0)) * sun;
}
/** Metres outside the front of the stands: the plan of the bowl is close to a box with corners of 14 m. */
float oOut(vec2 p) { return length(max(abs(p) - vec2(45.5, 27.0), 0.0)) - 14.0; }
vec3 oFade(vec3 c, float d) { return mix(c, oBack, smoothstep(${FADE.from.toFixed(1)}, ${FADE.to.toFixed(1)}, d)); }
`;
