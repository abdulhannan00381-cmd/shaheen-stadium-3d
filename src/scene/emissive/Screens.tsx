'use client';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LINES, SECTIONS, bowlFrame } from '@/lib/stadium/spec';
import { U, WARM_FRAMES } from '../shared';
import { BAKED } from '../exterior/baked';
import { clockAt, createClock, drawClock, flagTexture } from './boards';
import { GLSL_DISSOLVE, fogUniforms, useDispose } from './common';
import { loadDisplayFont } from './text';

/** Metres. The lower edge stays above the eyes of the last row, so no seat loses any of the pitch. */
const WIDE = 26, HIGH = (WIDE * 656) / 1536, FRAME = 0.3, DEPTH = 0.9, TILT = 0.1;
const FLAG_H = 3.5, FLAG_Y = 36.35;
const place = (o: THREE.Object3D, t: number, d: number, y: number, tilt = 0) => { const f = bowlFrame(t, d); o.position.set(f.x, y, f.z); o.rotation.set(tilt, f.yaw, 0, 'YXZ'); o.updateMatrix(); return o.matrix; };

/**
 * The programme: a free kick rolling in, the flag, the stadium from the air, then the next sponsor. The clips are frames
 * on a sheet, 4 across and 6 down, blended into each other, so nothing has to be decoded while the camera moves.
 */
const PICTURE = /* glsl */ `
uniform sampler2D uBall, uFlagClip, uFly, uOver, uClock; uniform float uTime;
vec3 frame(sampler2D sheet, float n, vec2 q) { vec2 c = vec2(mod(n, 4.0), 5.0 - floor(n / 4.0)); return texture2D(sheet, (c + clamp(q, 0.004, 0.996)) / vec2(4.0, 6.0)).rgb; }
vec3 clip(sampler2D sheet, float n, vec2 q, float loop) { float a = floor(n), b = loop > 0.5 ? mod(a + 1.0, 24.0) : min(a + 1.0, 23.0); return mix(frame(sheet, a, q), frame(sheet, b, q), smoothstep(0.15, 0.85, n - a)); }
vec3 shot(float t, vec2 q) {
  if (t < 3.2) return clip(uBall, min(t * 7.5, 23.0), q, 0.0);
  if (t < 9.2) return clip(uFlagClip, mod((t - 3.2) * 8.0, 24.0), q, 1.0);
  float z = 0.86 - 0.05 * (t - 9.2); return texture2D(uFly, (q - vec2(0.5, 0.52)) * z + 0.5 + vec2(0.008 * (t - 11.5), 0.0)).rgb;
}
vec3 picture(vec2 q) {
  float t = mod(uTime, 14.0), n = mod(floor(uTime / 14.0), 3.0);
  // Cuts are wiped by a slanted bar in the club's blue.
  float edge = -1.0;
  for (int i = 0; i < 3; i++) { float at = i == 0 ? 3.2 : i == 1 ? 9.2 : 14.0, k = (t - at + 0.3) / 0.6; if (k > 0.0 && k < 1.0) edge = k; }
  float slant = q.x + 0.25 * q.y, front = edge * 2.6 - 0.65;
  vec3 c = shot(t, q);
  if (edge > 0.0) c = mix(c, vec3(0.0033, 0.0782, 0.314), smoothstep(front - 0.62, front - 0.61, slant) * (1.0 - smoothstep(front, front + 0.01, slant)));
  vec4 o = texture2D(uOver, vec2(q.x, (2.0 - n + clamp(q.y, 0.003, 0.997)) / 3.0), -0.5);
  c = mix(c, o.rgb, o.a);
  vec2 w = (vec2(q.x * 1536.0, (1.0 - q.y) * 656.0) - vec2(704.0, 32.0)) / vec2(176.0, 84.0);
  if (w.x > 0.0 && w.x < 1.0 && w.y > 0.0 && w.y < 1.0) c = texture2D(uClock, vec2(w.x, 1.0 - w.y), -0.5).rgb;
  return c;
}
`;
/** From above only the two screens at the ends show, and only from the front: the others would cover seats and lettering. */
const FACING = /* glsl */ `
varying float vShow;
float showing(mat4 m) { vec3 to = cameraPosition - m[3].xyz; return max(uRoof, step(0.7, abs(normalize(m[2].xyz).x)) * smoothstep(0.12, 0.3, dot(normalize(to.xz), normalize(m[2].xz)))); }
`;

/** The cabinet, and two arms that carry it from the rim of the stand. */
function casingGeometry() {
  const parts: THREE.BufferGeometry[] = [new THREE.BoxGeometry(WIDE + 2 * FRAME, HIGH + 2 * FRAME, DEPTH)], back = LINES.rim.d - LINES.roof.dIn + 1;
  for (const x of [-WIDE * 0.3, WIDE * 0.3]) {
    const y0 = HIGH / 2 - 0.4, y1 = -1.2;
    const a = new THREE.Vector3(x, y0, -DEPTH / 2), b = new THREE.Vector3(x, y1 - back * 0.1, -back), beam = new THREE.BoxGeometry(0.38, 0.38, a.distanceTo(b));
    parts.push(beam.applyMatrix4(new THREE.Matrix4().lookAt(a, b, new THREE.Vector3(0, 1, 0)).setPosition(a.clone().add(b).multiplyScalar(0.5))));
  }
  return mergeGeometries(parts);
}

/** Four video screens under the roof edge and the row of flags behind the top seats. Both belong to the roof and come and go with it. */
export function Screens() {
  const frames = useRef(0), family = useRef(''), shown = useRef(''), invalidate = useThree((s) => s.invalidate);
  const r = useMemo(() => {
    const clock = createClock(), flag = flagTexture(), o = new THREE.Object3D(), roof = LINES.roof;
    const screen = new THREE.InstancedMesh(new THREE.PlaneGeometry(WIDE, HIGH).translate(0, 0, DEPTH / 2 + 0.02), new THREE.ShaderMaterial({
      toneMapped: false, fog: true, uniforms: { ...fogUniforms(), uBall: { value: BAKED.ball }, uFlagClip: { value: BAKED.flag }, uFly: { value: BAKED.fly }, uOver: { value: BAKED.over }, uClock: { value: clock }, uTime: U.time, uRoof: U.roof },
      vertexShader: `#include <fog_pars_vertex>
        uniform float uRoof; varying vec2 vUv;
        ${FACING}
        void main() { vUv = uv; vShow = showing(modelMatrix * instanceMatrix); vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `#include <fog_pars_fragment>
        varying float vShow; varying vec2 vUv;
        ${GLSL_DISSOLVE}
        ${PICTURE}
        void main() {
          dissolve(vShow);
          vec3 c = picture(vUv);
          // Lamps of the panel, only once they are far enough apart to be seen.
          vec2 p = vUv * vec2(${(WIDE / 0.04).toFixed(1)}, ${(HIGH / 0.04).toFixed(1)}), f = fwidth(p);
          c *= mix(1.0, 0.75 + 0.5 * (1.0 - smoothstep(0.3, 0.5, length(fract(p) - 0.5))), 1.0 - smoothstep(0.2, 0.5, max(f.x, f.y)));
          gl_FragColor = vec4(c * 0.95, 1.0);
          #include <fog_fragment>
        }`,
    }), 4);
    const casing = new THREE.InstancedMesh(casingGeometry(), new THREE.ShaderMaterial({
      fog: true, uniforms: { ...fogUniforms(), uRoof: U.roof },
      vertexShader: `#include <fog_pars_vertex>
        uniform float uRoof; varying vec3 vN; varying vec3 vP;
        ${FACING}
        void main() { vN = normal; vP = position; vShow = showing(modelMatrix * instanceMatrix); vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `#include <fog_pars_fragment>
        varying float vShow; varying vec3 vN; varying vec3 vP;
        ${GLSL_DISSOLVE}
        void main() {
          dissolve(vShow);
          // Cabinet joints on the back, a dark steel lip along the front edge.
          vec2 g = abs(fract(vP.xy / vec2(${(WIDE / 14).toFixed(3)}, ${(HIGH / 4).toFixed(3)})) - 0.5);
          float joint = smoothstep(0.47, 0.5, max(g.x, g.y)) * step(0.5, -vN.z);
          float edge = step(0.5, vN.z) * step(${(HIGH / 2 + FRAME - 0.12).toFixed(3)}, abs(vP.y));
          vec3 c = mix(vec3(0.030, 0.036, 0.038), vec3(0.012), joint) * (0.7 + 0.5 * vN.z * step(0.0, vN.z) + 0.4 * max(-vN.y, 0.0));
          if (vP.z < -0.6) c = vec3(0.42, 0.43, 0.44) * (0.75 + 0.35 * vN.y);
          gl_FragColor = vec4(mix(c, vec3(0.10, 0.11, 0.12), edge), 1.0);
          #include <fog_fragment>
        }`,
    }), 4);
    // Middle of each side; the top edge tucks under the edge beam.
    [0, 0.25, 0.5, 0.75].forEach((t, i) => { const m = place(o, t, roof.dIn - 1, roof.yIn - 0.6 - HIGH / 2, TILT); screen.setMatrixAt(i, m); casing.setMatrixAt(i, m); });
    const flags = new THREE.InstancedMesh(new THREE.PlaneGeometry(FLAG_H * 1.5, FLAG_H, 12, 4), new THREE.ShaderMaterial({
      side: THREE.DoubleSide, toneMapped: false, fog: true, uniforms: { ...fogUniforms(), uMap: { value: flag }, uRoof: U.roof, uTime: U.time },
      vertexShader: `#include <fog_pars_vertex>
        uniform float uTime; varying vec2 vUv; varying float vFold;
        void main() {
          vUv = uv; vec3 p = position; float a = uv.x * 7.0 - uTime * 2.1 + instanceMatrix[3].x * 0.4 + uv.y * 1.3, k = 0.16 * uv.x;
          // Held along the top edge and at the hoist; the free corner moves most.
          k *= 1.0 - 0.6 * uv.y; p.z += k * sin(a); vFold = 0.86 + 0.9 * k * cos(a);
          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `#include <fog_pars_fragment>
        uniform sampler2D uMap; uniform float uRoof; varying vec2 vUv; varying float vFold;
        ${GLSL_DISSOLVE}
        void main() { dissolve(uRoof); gl_FragColor = vec4(texture2D(uMap, vUv, -0.5).rgb * vec3(0.72, 0.9, 0.78) * vFold, 1.0);
        #include <fog_fragment>
        }`,
    }), 24);
    SECTIONS.slice(0, 24).forEach((s, i) => flags.setMatrixAt(i, place(o, s.tMid, LINES.rim.d + 0.6, FLAG_Y + FLAG_H / 2)));
    for (const m of [screen, casing, flags]) { m.frustumCulled = false; m.raycast = () => {}; }
    return { clock, flag, screen, casing, flags };
  }, []);
  useDispose({ clock: r.clock, flag: r.flag });
  useEffect(() => () => { for (const m of [r.screen, r.casing, r.flags]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); } }, [r]);
  useEffect(() => { let live = true; loadDisplayFont().then((f) => { if (live) { family.current = f; shown.current = ''; invalidate(); } }); return () => { live = false; }; }, [r, invalidate]);

  useFrame(() => {
    r.flags.visible = U.roof.value > 0.01 || frames.current++ < WARM_FRAMES;
    const text = clockAt(U.time.value);
    if (family.current && text !== shown.current) { shown.current = text; drawClock(r.clock, family.current, text); }
  });
  return <group name="screens"><primitive object={r.casing} /><primitive object={r.screen} /><primitive object={r.flags} /></group>;
}
