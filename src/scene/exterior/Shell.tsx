'use client';
import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useDispose } from '../emissive/common';
import { loadDisplayFont } from '../emissive/text';
import { Builder, at, stationAt } from '../structure/sweep';
import { BAKED, BAKED_GLSL, ENV_GLSL, bytes } from './baked';
import data from './baked/shell.json';
import { lapStation } from './layout';
import { SIGN_RATIO, createSignTexture, drawSign } from './sign';

const metres = (s: string) => Float32Array.from(new Int16Array(bytes(s)), (v) => v / 100);
const [COLUMNS, ROWS, CELL] = data.atlas, PAD = 2.5;
/** Two panels share a cell of the light picture. Same numbers as bake.py. */
const corners = (panel: number) => {
  const cell = panel >> 1, x = (cell % COLUMNS) * CELL, y = Math.floor(cell / COLUMNS) * CELL, far = CELL - 2 * PAD - 1, end = CELL - PAD;
  return (panel % 2 === 0 ? [[PAD, PAD], [far, PAD], [PAD, far]] : [[end, end], [2 * PAD + 1, end], [end, 2 * PAD + 1]]).flatMap(([a, b]) => [(x + a) / (COLUMNS * CELL), (y + b) / (ROWS * CELL)]);
};
const buffer = (list: Record<string, [Float32Array, number]>, index?: number[]) => {
  const g = new THREE.BufferGeometry();
  for (const [name, [array, size]] of Object.entries(list)) g.setAttribute(name, new THREE.BufferAttribute(array, size));
  if (index) g.setIndex(index);
  return g;
};

/** A dark tray behind every panel, a little larger than it, so the pitch does not shine through the joints. */
function trays(panels: Float32Array) {
  const out = new Float32Array(panels.length), v = [0, 1, 2].map(() => new THREE.Vector3()), mid = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Triangle();
  for (let i = 0; i < panels.length; i += 9) {
    v.forEach((p, k) => p.fromArray(panels, i + k * 3)); t.set(v[0], v[1], v[2]).getMidpoint(mid); t.getNormal(n);
    // Away from the outside, whichever way the triangle was wound.
    if (n.x * mid.x + n.z * mid.z + n.y * 30 < 0) n.negate();
    v.forEach((p, k) => p.sub(mid).multiplyScalar(1.12).add(mid).addScaledVector(n, -0.35).toArray(out, i + k * 3));
  }
  return buffer({ position: [out, 3] });
}
function geometries() {
  const panels = buffer({ position: [metres(data.p), 3], uv: [Float32Array.from([...new Uint16Array(bytes(data.panel))].flatMap(corners)), 2] });
  const glass = buffer({ position: [metres(data.glass), 3] }); glass.computeVertexNormals();
  const p = metres(data.frame), bars = p.length / 36, index: number[] = [];
  for (let b = 0; b < bars; b++) for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) { const o = b * 12 + j * 4, n = (i + 1) % 4; index.push(o + i, o + n, o + n + 4, o + i, o + n + 4, o + i + 4); }
  const light = Float32Array.from(new Uint8Array(bytes(data.light)), (v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  const frame = buffer({ position: [p, 3], aLight: [light, 3] }, index);
  // Glass wall of the building behind the skin, one band 14 m high, then plain up to the roof.
  const n = 360, wall: number[] = [], lap: number[] = [], strip: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = lapStation(i / n);
    wall.push(...at(s, 54.6, 0), ...at(s, 54.6, 36)); lap.push((i / n) * 780, 0, (i / n) * 780, 36);
    if (i) { const o = 2 * i; strip.push(o - 2, o, o - 1, o, o + 1, o - 1); }
  }
  return { panels, tray: trays(metres(data.p)), glass, frame, core: buffer({ position: [new Float32Array(wall), 3], uv: [new Float32Array(lap), 2] }, strip) };
}

const vertexShader = /* glsl */ `
attribute vec3 aLight;
varying vec3 vW, vN, vL; varying vec2 vUv;
void main() { vUv = uv; vN = normal; vL = aLight; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const material = (body: string, uniforms: Record<string, THREE.IUniform> = {}, more: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({
  toneMapped: false, side: THREE.DoubleSide, vertexShader, uniforms,
  fragmentShader: `varying vec3 vW, vN, vL; varying vec2 vUv;\n${BAKED_GLSL}\nfloat hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\n${body}`, ...more,
});

/** Champagne panels, the glass in front of them, the white steel frame, the lit building behind and the name over each entrance. */
export function Shell() {
  const invalidate = useThree((s) => s.invalidate);
  const r = useMemo(() => {
    const sign = createSignTexture(), env = { value: BAKED.env }, g = geometries(), visor = new Builder(), name = new Builder();
    [0, 0.25, 0.5, 0.75].forEach((t) => {
      const s = stationAt(t), w = 17.5, k = 14.2, h = (2 * k) / SIGN_RATIO;
      visor.box(s, -w, w, 69.1, 69.6, 11.6, 17.4);
      name.decal(at(s, 69.66, 14.5 - h / 2, k), at(s, 69.66, 14.5 - h / 2, -k), at(s, 69.66, 14.5 + h / 2, -k), at(s, 69.66, 14.5 + h / 2, k), 0, 0, 1, 1);
    });
    return {
      sign, ...g, visor: visor.build(), letters: name.build(),
      panel: material(/* glsl */ `uniform sampler2D uMap; void main() { gl_FragColor = vec4(oFinal(oAir(texture2D(uMap, vUv).rgb, vW)), 1.0); }`, { uMap: { value: BAKED.skin } }),
      // Clear towards the panels, a mirror for sky, trees and paving at a slant.
      pane: material(/* glsl */ `${ENV_GLSL}
        void main() {
          vec3 n = normalize(vN), e = normalize(cameraPosition - vW); float c = abs(dot(n, e)), f = 0.20 + 0.80 * pow(1.0 - c, 5.0);
          vec3 d = reflect(-e, n), seen = oEnv(d, 1.0);
          // Film pales a bright sky; in the glass it keeps its own blue.
          seen *= mix(vec3(1.0), vec3(0.62, 0.86, 1.14), smoothstep(0.08, 0.6, d.y));
          // The sky is far brighter than film can show, so its mirror image stays bright where the glass passes most light.
          gl_FragColor = vec4(oFinal(oAir(seen, vW)) * f * 1.9, 0.06 + 0.94 * f);
        }`, { uEnv: env }, { side: THREE.FrontSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }),
      dark: material(`void main() { gl_FragColor = vec4(oFinal(oAir(vec3(0.045, 0.05, 0.055), vW)), 1.0); }`),
      steel: material(/* glsl */ `void main() { gl_FragColor = vec4(oFinal(oAir(vL, vW)), 1.0); }`),
      rooms: material(/* glsl */ `
        void main() {
          vec2 m = vUv; float level = floor(m.y / 4.6), z = fract(m.y / 4.6) * 4.6; vec2 f = fwidth(m);
          float room = hash(vec2(floor(m.x / 7.5 + 0.37 * level), level)), post = 1.0 - smoothstep(0.05, 0.05 + f.x, abs(fract(m.x / 3.0) - 0.5) * 3.0), slab = smoothstep(4.1 - f.y, 4.1, z);
          vec3 c = mix(vec3(0.36, 0.25, 0.15), vec3(0.62, 0.47, 0.30), room) * (0.35 + 0.65 * smoothstep(0.0, 3.6, z));
          c = mix(c, vec3(0.05, 0.055, 0.06), post * 0.85); c = mix(c, vec3(0.30, 0.29, 0.27), slab) * mix(0.9, 0.35, smoothstep(6.0, 20.0, m.y));
          gl_FragColor = vec4(oFinal(c), 1.0);
        }`),
      plate: material(`void main() { gl_FragColor = vec4(oFinal(vec3(0.030, 0.033, 0.038) * (0.8 + 0.5 * abs(vN.y))), 1.0); }`),
      ink: material(`uniform sampler2D uMap; void main() { float a = texture2D(uMap, vUv).r; gl_FragColor = vec4(oFinal(mix(vec3(0.030, 0.033, 0.038), vec3(0.93), a)), 1.0); }`, { uMap: { value: sign } }),
    };
  }, []);
  useDispose(r);
  useEffect(() => {
    let live = true;
    loadDisplayFont().then((family) => { if (live) { drawSign(r.sign, family); invalidate(); } });
    return () => { live = false; };
  }, [r, invalidate]);
  const none = () => {};
  return (
    <group name="shell">
      <mesh geometry={r.frame} material={r.steel} raycast={none} />
      <mesh geometry={r.panels} material={r.panel} raycast={none} />
      <mesh geometry={r.tray} material={r.dark} raycast={none} />
      <mesh geometry={r.visor} material={r.plate} raycast={none} />
      <mesh geometry={r.letters} material={r.ink} raycast={none} />
      <mesh geometry={r.core} material={r.rooms} raycast={none} />
      <mesh geometry={r.glass} material={r.pane} raycast={none} renderOrder={1100} name="glazing" />
    </group>
  );
}
