'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { BAKED_GLSL } from '../exterior/baked';
import { LIGHT_GLSL, SHADE } from '../exterior/light';
import { U } from '../shared';
import { COMMON } from './glsl';

/** Rotation only, at the far plane: no dome radius to keep inside the camera's range. */
const vertexShader = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}`;

const fragmentShader = /* glsl */ `
uniform float uTime;
uniform float uRoof;
varying vec3 vDir;
${COMMON}
${LIGHT_GLSL}
${BAKED_GLSL}
void main() {
  vec3 dir = normalize(vDir);
  float h = dir.y, up = max(h, 0.0);
  // Cloud sheet seen in perspective; it thins out toward the horizon, where it would turn to noise.
  vec2 c = dir.xz / (up + 0.18) + uTime * 0.004;
  float cloud = apNoise(c * 1.4) * 0.6 + apNoise(c * 3.3 + 7.0) * 0.28 + apNoise(c * 7.1 + 3.0) * 0.12;
  cloud = smoothstep(0.35, 0.8, cloud) * smoothstep(0.0, 0.2, h);

  // Outside: the tone that the land fades into, level with the horizon and below it, and a quiet gradient above.
  vec3 day = oFinal(mix(mix(oBack, vec3(0.38, 0.47, 0.58), smoothstep(0.0, 0.45, h)), vec3(0.72, 0.68, 0.62), 0.5 * cloud));

  // Seat view: a night sky with a little floodlit haze low down.
  vec3 lit = mix(vec3(0.105, 0.115, 0.15), vec3(0.008, 0.012, 0.024), smoothstep(-0.05, 0.75, h)) * (0.92 + 0.16 * cloud);
  vec3 col = mix(day, lit, smoothstep(0.0, 1.0, uRoof));
  gl_FragColor = vec4(apDither(col, gl_FragCoord.xy), 1.0);
}`;

export function SkyDome() {
  const geometry = useMemo(() => new THREE.SphereGeometry(10, 32, 20), []);
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms: { ...SHADE, uTime: U.time, uRoof: U.roof }, side: THREE.BackSide, depthWrite: false, toneMapped: false,
  }), []);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  // Drawn after the other opaque objects, so only uncovered pixels are shaded.
  return <mesh name="sky" geometry={geometry} material={material} frustumCulled={false} renderOrder={1000} />;
}
