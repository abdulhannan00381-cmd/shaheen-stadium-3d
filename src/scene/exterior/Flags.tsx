'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { U } from '../shared';
import { at, stationAt } from '../structure/sweep';
import { LIGHT_GLSL, SHADE } from './light';

export interface Pole { x: number; z: number; /** top of the pole */ top: number; /** flag length; height is two thirds of it */ size: number }
/** Two either side of the main entrance, in the west: the only ones outside. */
export const POLES: Pole[] = [-1, 1].flatMap((side) => [19, 24.5].map((s) => { const [x, , z] = at(stationAt(0), 90, 0, side * s); return { x, z, top: 14, size: 3.2 }; }));
/** One steady breeze for all of them. */
const WIND = new THREE.Vector2(0.86, -0.51);

/** National flags of Pakistan: white band at the hoist, dark green field, white crescent and star. Drawn in the shader, moved in the vertex stage. */
export function Flags() {
  const r = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(1, 2 / 3, 10, 2).translate(0.5, -1 / 3, 0);
    const material = new THREE.ShaderMaterial({
      toneMapped: false, side: THREE.DoubleSide, uniforms: { ...SHADE, uTime: U.time, uWind: { value: WIND } },
      vertexShader: /* glsl */ `
        uniform float uTime; uniform vec2 uWind;
        attribute vec4 aFlag;
        varying vec2 vUv; varying vec3 vN;
        void main() {
          vUv = uv;
          float s = aFlag.w, x = position.x, seed = aFlag.x * 0.37 + aFlag.z * 0.21, w = uTime * (3.4 - 0.12 * s);
          // A travelling wave that grows from the hoist, a sag, and a slow change of direction.
          float a = x * 7.5 - w + seed + position.y * 1.4, amp = 0.105 * x * (0.6 + 0.4 * x), swing = 0.16 * sin(uTime * 0.31 + seed);
          vec2 dir = normalize(uWind + swing * vec2(-uWind.y, uWind.x)), side = vec2(-dir.y, dir.x);
          float slope = 7.5 * amp * cos(a);
          vec3 p = vec3(aFlag.x, aFlag.y, aFlag.z) + s * vec3(dir.x * x * 0.96, position.y - 0.10 * x * x, dir.y * x * 0.96);
          p.xz += side * s * amp * sin(a);
          vN = normalize(vec3(side.x - dir.x * slope, 0.0, side.y - dir.y * slope));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vN;
        ${LIGHT_GLSL}
        void main() {
          // Height is 1, length 1.5; the green field starts a quarter of the way along.
          vec2 p = vec2(vUv.x * 1.5, vUv.y); float px = max(fwidth(p.x), fwidth(p.y));
          vec2 c = p - vec2(0.9375, 0.5), t = vec2(0.70711, 0.70711);
          float moon = max(length(c) - 0.30, 0.275 - length(c - t * 0.085));
          // The star points up and to the fly, inside the horns.
          vec2 q = c - t * 0.152; float a = mod(atan(q.y, q.x) - 0.7854 + 0.62832, 1.25664) - 0.62832, r = length(q);
          float star = (r * cos(a) + r * abs(sin(a)) * 3.078 - 0.095) / 3.236;
          float white = max(1.0 - smoothstep(-px, px, p.x - 0.375), max(1.0 - smoothstep(-px, px, moon), 1.0 - smoothstep(-px, px, star)));
          vec3 n = normalize(vN), l = 0.7 * (oLight(n, 1.0) + oLight(-n, 1.0)) + vec3(0.10);
          float fold = 0.78 + 0.32 * abs(dot(n.xz, vec2(0.51, 0.86)));
          gl_FragColor = vec4(mix(vec3(0.004, 0.085, 0.028), vec3(0.62), white) * l * fold, 1.0);
        }`,
    });
    const g = new THREE.InstancedBufferGeometry();
    g.index = geometry.index; g.setAttribute('position', geometry.getAttribute('position')); g.setAttribute('uv', geometry.getAttribute('uv'));
    g.setAttribute('aFlag', new THREE.InstancedBufferAttribute(Float32Array.from(POLES.flatMap((f) => [f.x, f.top - 0.15, f.z, f.size])), 4));
    g.instanceCount = POLES.length;
    return { g, material };
  }, []);
  useEffect(() => () => { r.g.dispose(); r.material.dispose(); }, [r]);
  return <mesh name="flags" geometry={r.g} material={r.material} frustumCulled={false} raycast={() => {}} />;
}
