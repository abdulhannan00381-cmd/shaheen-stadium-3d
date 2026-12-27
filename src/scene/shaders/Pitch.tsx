'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { PITCH } from '@/lib/stadium/spec';
import { PALETTE, U } from '../shared';
import { COMMON, fl, rgb } from './glsl';
import { BANKS, BANK_Y } from '../lighting/banks';
import { pitchGeometry } from './geometry';

const HL = PITCH.length / 2, HW = PITCH.width / 2;
const STRIPES = 18, LINE_HALF = 0.06;
/** Match turf under floodlights: deep, slightly dull green. A = blades leaning toward the viewer, B = leaning away. */
const TURF_A = '#4c7a34', TURF_B = '#6c9a48', TURF_WORN = '#86804a';

/** Floodlight positions, in the quadrant that all four mirror into. */
const BANK = BANKS.reduce((a, b) => ({ x: a.x + Math.abs(b.centre.x) / 4, z: a.z + Math.abs(b.centre.z) / 4 }), { x: 0, z: 0 });

/**
 * Faint shadows that the four gantries throw from the goals and the dugouts. The gantries are wide, so a shadow
 * blurs with the height of what casts it. Both ends are alike, so one goal is worked out and mirrored.
 */
const SHADOWS = /* glsl */ `
/**
 * Blade-scale grain, -0.5 to 0.5. Cells double in size on each axis as they near two pixels, so grass stays upright
 * and sharp when seen at a low angle, and never gets finer than the screen can hold still. It fades out with distance.
 */
float apGrain(vec2 p, vec2 px) {
  float keep = 1.0 - smoothstep(0.01, 0.15, min(px.x, px.y));
  if (keep <= 0.0) return 0.0;
  // Wider spacing along the line of sight: blades hide one another there and read as short upright strokes.
  vec2 cell = px * (1.6 + 1.6 * px / max(max(px.x, px.y), 1e-4));
  vec2 l = clamp(log2(1.0 / max(cell, vec2(1e-4))), vec2(0.0), vec2(6.6, 6.0)), i = floor(l), t = smoothstep(0.0, 1.0, l - i);
  vec2 a = exp2(i), b = a * 2.0;
  float n = mix(mix(apNoise(p * a), apNoise(p * vec2(b.x, a.y)), t.x), mix(apNoise(p * vec2(a.x, b.y)), apNoise(p * b), t.x), t.y);
  n -= 0.5;
  // Gaps between blades are darker than their tips are bright.
  return (n * 1.25 - 0.5 * n * n) * keep;
}
float apBar(vec2 p, vec3 a, vec3 b, vec3 lamp) {
  // Drop both ends to the ground along the ray from the lamp.
  vec2 s = a.xz + (a.xz - lamp.xz) * a.y / (lamp.y - a.y), e = b.xz + (b.xz - lamp.xz) * b.y / (lamp.y - b.y);
  vec2 d = e - s;
  float t = clamp(dot(p - s, d) / dot(d, d), 0.0, 1.0);
  float soft = 0.05 + 0.13 * mix(a.y, b.y, t), r = length(p - s - d * t) / soft;
  return exp(-r * r) * 0.06 / soft;
}
float apShadows(vec2 p) {
  float sum = 0.0;
  vec2 g = vec2(abs(p.x), p.y);
  if (g.x > ${fl(HL - 7)} && abs(g.y) < 10.0) {
    for (int i = 0; i < 4; i++) {
      vec3 lamp = vec3(i < 2 ? ${fl(BANK.x)} : -${fl(BANK.x)}, ${fl(BANK_Y)}, (i == 0 || i == 2) ? ${fl(BANK.z)} : -${fl(BANK.z)});
      const vec3 l = vec3(${fl(HL)}, 2.5, -3.72), r = vec3(${fl(HL)}, 2.5, 3.72);
      sum += 0.42 * (apBar(g, vec3(l.x, 0.0, l.z), l, lamp) + apBar(g, vec3(r.x, 0.0, r.z), r, lamp) + apBar(g, l, r, lamp));
    }
  }
  // Dugouts: a soft dark skirt, longest toward the pitch.
  vec2 d = max(abs(vec2(abs(p.x) - 11.0, p.y + ${fl(PITCH.apronZ - 1.4)})) - vec2(4.8, 1.0), 0.0);
  sum += 0.5 * exp(-dot(d, d) * 0.9) + 0.16 * exp(-dot(d, d) * 0.12);
  return 1.0 - min(sum, 0.6);
}
`;

/** Laws of the Game sizes run to the outer edge of a line, so centre lines sit half a line inside. */
const MARKINGS = /* glsl */ `
float apBefore(float v, float limit, float px) { return 1.0 - smoothstep(limit - 0.5 * px, limit + 0.5 * px + 1e-4, v); }
/** Box attached to the goal line: depth from it, half width across. */
float apBox(vec2 a, vec2 px, float depth, float halfW) {
  float front = ${fl(HL + LINE_HALF)} - depth;
  float m = apStroke(a.x - front, ${fl(LINE_HALF)}, px.x) * apBefore(a.y, halfW, px.y);
  float side = apStroke(a.y - halfW + ${fl(LINE_HALF)}, ${fl(LINE_HALF)}, px.y);
  return max(m, side * apBefore(front, a.x, px.x) * apBefore(a.x, ${fl(HL)}, px.x));
}
float apRing(vec2 p, float r) { float d = length(p) - r + ${fl(LINE_HALF)}; return apStroke(d, ${fl(LINE_HALF)}, apPx(d)); }
float apSpot(vec2 p, float r, float px) { float h = max(r, 0.7 * px); return (1.0 - smoothstep(h - 0.5 * px, h + 0.5 * px + 1e-4, length(p))) * pow(r / h, 0.5); }
float apMarkings(vec2 p) {
  vec2 a = abs(p), px = vec2(apPx(p.x), apPx(p.y));
  float mx = max(px.x, px.y);
  vec2 spot = vec2(a.x - ${fl(HL - 11)}, p.y);
  float m = apStroke(a.y - ${fl(HW - LINE_HALF)}, ${fl(LINE_HALF)}, px.y) * apBefore(a.x, ${fl(HL)}, px.x);
  m = max(m, apStroke(a.x - ${fl(HL - LINE_HALF)}, ${fl(LINE_HALF)}, px.x) * apBefore(a.y, ${fl(HW)}, px.y));
  m = max(m, apStroke(p.x, ${fl(LINE_HALF)}, px.x) * apBefore(a.y, ${fl(HW)}, px.y));
  m = max(m, apRing(p, 9.15));
  m = max(m, apSpot(p, 0.15, mx));
  m = max(m, apBox(a, px, 16.5, 20.16));
  m = max(m, apBox(a, px, 5.5, 9.16));
  m = max(m, apSpot(spot, 0.12, mx));
  m = max(m, apRing(spot, 9.15) * apBefore(a.x, ${fl(HL - 16.5)}, px.x));
  m = max(m, apRing(a - vec2(${fl(HL)}, ${fl(HW)}), 1.0) * apBefore(a.x, ${fl(HL)}, px.x) * apBefore(a.y, ${fl(HW)}, px.y));
  return m;
}
`;

const TURF = /* glsl */ `
{
  vec2 p = vTurf;
  vec2 px = vec2(apPx(p.x), apPx(p.y));
  float foot = max(px.x, px.y);
  vec3 toEye = normalize(cameraPosition - vec3(p.x, 0.0, p.y));

  // Signed distance to the nearest mowing boundary; its sign says which way the blades lean (+-Z).
  float w = ${fl(PITCH.length / STRIPES)};
  float e = abs(fract(((p.x + ${fl(HL)}) / w + 0.5) * 0.5) * 2.0 - 1.0);
  float lean = clamp((e - 0.5) * w / max(px.x, 0.14), -1.0, 1.0);
  lean *= 1.0 - smoothstep(0.35, 0.9, px.x / w);
  // Blades leaning away show their lit faces, so stripes are strongest seen along the mowing direction. They never flip.
  float along = abs(toEye.z);
  float light = 0.5 + 0.5 * lean * (0.62 + 0.38 * along);

  float macro = apNoise(p * 0.06 + 11.0) * 0.65 + apNoise(p * 0.19 + 3.0) * 0.35;
  float tuft = (apNoise(p * vec2(2.3, 1.5)) - 0.5) * (1.0 - smoothstep(0.25, 0.8, foot * 2.3));
  float blade = apGrain(p, px);

  vec3 turf = mix(${rgb(TURF_A)}, ${rgb(TURF_B)}, light);
  // Growth is uneven: thicker patches are darker and bluer, thin ones yellower.
  turf *= mix(vec3(0.86, 0.93, 0.96), vec3(1.12, 1.05, 0.94), macro);
  turf *= 1.0 + 0.16 * tuft + 0.85 * blade;

  // Wear: goalmouths, penalty spots, centre, and the strip the linesman runs.
  vec2 g = vec2(abs(p.x) - ${fl(HL - 1.8)}, p.y);
  float wear = 0.62 * exp(-dot(g * vec2(0.36, 0.2), g * vec2(0.36, 0.2)));
  vec2 s = vec2(abs(p.x) - ${fl(HL - 11)}, p.y);
  wear += 0.3 * exp(-dot(s, s) * 0.8) + 0.24 * exp(-dot(p, p) * 0.1);
  wear += 0.12 * exp(-pow((abs(p.y) - ${fl(HW + 0.9)}) * 1.6, 2.0));
  turf = mix(turf, ${rgb(TURF_WORN)} * (1.0 + 0.7 * blade), min(wear * (0.35 + 1.0 * apNoise(p * 0.9 + 5.0) + 0.5 * tuft), 0.75));

  // Four floodlight banks overlap a little on the middle of the pitch.
  vec2 q = p / vec2(${fl(PITCH.apronX)}, ${fl(PITCH.apronZ)});
  float flood = mix(0.86, 1.1, exp(-1.15 * dot(q, q)));
  // Dull green margin outside the touchlines.
  vec2 over = max(abs(p) - vec2(${fl(HL)}, ${fl(HW)}), 0.0);
  flood *= (1.0 - 0.2 * smoothstep(0.5, 5.0, length(over))) * apShadows(p);

  // Dry grass turns paler toward the horizon because only the lit tips show. Broad, and never a highlight.
  float graze = pow(1.0 - clamp(toEye.y, 0.0, 1.0), 4.0);
  turf = mix(turf, vec3(dot(turf, vec3(0.3, 0.6, 0.1))) * vec3(1.05, 1.12, 0.85), 0.16 * graze) * (1.0 + 0.14 * graze);

  // Chalk sits on the blades, so its edge wanders by about a centimetre and grass shows through.
  float paint = apMarkings(p + 0.03 * blade) * (0.92 + 0.5 * blade);
  diffuseColor.rgb = min(mix(turf, ${rgb(PALETTE.line)} * 0.68, clamp(paint, 0.0, 1.0)) * flood, vec3(0.98));
}
`;

function turfMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0, envMapIntensity: 0.6 });
  // Extends the standard material so the key light, its shadow and the environment keep working.
  m.onBeforeCompile = (s) => {
    s.uniforms.uRoof = U.roof;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vTurf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTurf = (modelMatrix * vec4(position, 1.0)).xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vTurf;\nuniform float uRoof;\n${COMMON}${MARKINGS}${SHADOWS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${TURF}`)
      // Dry blades scatter light every way: a trace of the lamps is left inside the bowl, none from above.
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        float apDry = 0.3 * uRoof;
        material.roughness = 0.95; material.specularColor *= apDry; material.specularColorBlended *= apDry; material.specularF90 *= 0.25 * apDry;`);
  };
  m.customProgramCacheKey = () => 'arden-turf';
  return m;
}

export function Pitch() {
  const geometry = useMemo(pitchGeometry, []);
  const material = useMemo(turfMaterial, []);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  return <mesh name="pitch" geometry={geometry} material={material} receiveShadow />;
}
