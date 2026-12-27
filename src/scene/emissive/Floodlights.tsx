'use client';
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LINES, perimeter, walk } from '@/lib/stadium/spec';
import { useStadium } from '@/lib/store';
import { PALETTE, U, WARM_FRAMES } from '../shared';
import { BANKS } from '../lighting/banks';
import { ROOF_LIGHT_RINGS } from '../structure/constants';
import { GLSL_DISSOLVE, useDispose } from './common';

const COLS = 14, ROWS = 6, STEP = 0.75;
const BANK_W = COLS * STEP + 0.5, BANK_H = ROWS * STEP + 0.5;
const ONE = { value: 1 };
/** Drawing-buffer size, shared by both lamp materials. */
const RES = { value: new THREE.Vector2(1280, 720) };

const lampVertex = /* glsl */ `
attribute vec2 aLamp; // power, 1 = round head that looks the same from every side
uniform vec2 uRes;
varying vec2 vP; varying float vI;
void main() {
  vP = position.xy;
  mat4 world = modelMatrix * instanceMatrix;
  vec4 centre = viewMatrix * vec4(world[3].xyz, 1.0);
  float radius = length(world[0].xyz);
  float px = radius * projectionMatrix[1][1] * uRes.y * 0.5 / max(-centre.z, 0.1);
  // never thinner than a pixel, dimmed to match, so distant lamps do not flicker
  float grow = max(1.0, 1.1 / px);
  float facing = max(dot(normalize(world[2].xyz), normalize(cameraPosition - world[3].xyz)), 0.0);
  vI = aLamp.x / grow * mix(mix(0.75, 1.0, facing * facing), 1.0, aLamp.y);
  vec4 flat_ = viewMatrix * world * vec4(position * grow, 1.0);
  vec4 round_ = centre + vec4(position.xy * radius * grow, 0.0, 0.0);
  gl_Position = projectionMatrix * mix(flat_, round_, aLamp.y);
}`;
const lampFragment = /* glsl */ `
uniform vec3 uColor; uniform float uRoof;
varying vec2 vP; varying float vI;
${GLSL_DISSOLVE}
void main() {
  dissolve(uRoof);
  float core = 1.0 - smoothstep(0.35, 1.0, length(vP));
  gl_FragColor = vec4(uColor * vI * mix(0.08, 1.0, core) * uRoof, 1.0);
}`;
const housingVertex = /* glsl */ `
varying vec3 vN;
void main() {
  vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const housingFragment = /* glsl */ `
uniform vec3 uColor; uniform float uRoof;
varying vec3 vN;
${GLSL_DISSOLVE}
void main() {
  dissolve(uRoof);
  // the lit pitch below is the only thing that reaches the casing
  gl_FragColor = vec4(uColor * (0.7 + 1.2 * max(-vN.y, 0.0)), 1.0);
}`;
const haloVertex = /* glsl */ `
varying vec2 vP; varying float vFacing;
void main() {
  vP = position.xy;
  mat4 world = modelMatrix * instanceMatrix;
  vec3 eye = cameraPosition - world[3].xyz;
  vFacing = smoothstep(-0.1, 0.8, dot(normalize(world[2].xyz), normalize(eye)));
  // A bank close to the lens would white out the picture.
  vFacing *= smoothstep(25.0, 85.0, length(eye));
  // pulled toward the camera so the casing does not cut it in half
  vec4 centre = viewMatrix * vec4(world[3].xyz + normalize(eye) * min(4.0, length(eye) * 0.5), 1.0);
  centre.xy += position.xy * vec2(26.0, 15.0);
  gl_Position = projectionMatrix * centre;
}`;
const haloFragment = /* glsl */ `
uniform vec3 uColor; uniform float uRoof, uGlow;
varying vec2 vP; varying float vFacing;
void main() {
  float r = length(vP), edge = max(1.0 - r, 0.0);
  // A small glow hugging the panel; the stands and roof around it stay clear.
  float glow = 0.22 * exp(-r * r * 30.0) * edge + 0.028 * edge * edge;
  gl_FragColor = vec4(uColor * glow * vFacing * uRoof * uGlow, 1.0);
}`;

/** Every gantry panel hangs from the inner roof edge and aims at the near part of the pitch. Local +Z is the beam. */
function bankFrames() {
  const o = new THREE.Object3D();
  return BANKS.flatMap((b) => b.panels.map((f) => {
    // The panel leans about 35 degrees, so its centre sits outside the edge to bring its top under the edge beam.
    o.position.set(f.x, LINES.roof.yIn - 1.2 - BANK_H * 0.46, f.z);
    o.lookAt(f.x * 0.25, 0, f.z * 0.25);
    o.updateMatrix();
    return o.matrix.clone();
  }));
}
function lampMesh(items: { m: THREE.Matrix4; power: number; round: number }[], roof: THREE.IUniform<number>) {
  const geo = new THREE.CircleGeometry(1, 10), data = new Float32Array(items.length * 2);
  const mat = new THREE.ShaderMaterial({
    vertexShader: lampVertex, fragmentShader: lampFragment, toneMapped: false,
    uniforms: { uColor: { value: new THREE.Color(PALETTE.flood) }, uRoof: roof, uRes: RES },
  });
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  items.forEach((l, i) => { mesh.setMatrixAt(i, l.m); data[i * 2] = l.power; data[i * 2 + 1] = l.round; });
  geo.setAttribute('aLamp', new THREE.InstancedBufferAttribute(data, 2));
  mesh.frustumCulled = false;
  return { mesh, geo, mat };
}
function ring(d: number, y: number, spacing: number, radius: number, power: number) {
  const P = perimeter(d), n = Math.round(P / spacing);
  return Array.from({ length: n }, (_, i) => {
    const f = walk(0, (P * i) / n, d);
    return { m: new THREE.Matrix4().makeScale(radius, radius, radius).setPosition(f.x, y, f.z), power, round: 1 };
  });
}
function housingGeometry() {
  const parts: THREE.BufferGeometry[] = [new THREE.BoxGeometry(BANK_W, BANK_H, 0.5)];
  for (let i = 0; i <= ROWS; i++) parts.push(new THREE.BoxGeometry(BANK_W, 0.05, 0.3).translate(0, (i - ROWS / 2) * STEP, 0.38));
  for (const x of [-0.32, 0.32]) parts.push(new THREE.BoxGeometry(0.22, 1, 0.22).translate(x * BANK_W, BANK_H / 2 + 0.4, -0.3));
  const out = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return out;
}

/** Roof lamp rows and four corner floodlight banks (seat and section views), and the rim lights of the bowl. */
export function Floodlights() {
  const low = useStadium((s) => s.quality === 'low');
  const roofGroup = useRef<THREE.Group>(null), frames = useRef(0);
  const r = useMemo(() => {
    const banks = bankFrames(), local = new THREE.Matrix4();
    const heads = ROOF_LIGHT_RINGS.flatMap((l) => ring(l.d, l.y - 0.06, low ? 5 : 3.2, 0.13, 2.2));
    for (const b of banks) for (let c = 0; c < COLS; c++) for (let k = 0; k < ROWS; k++) {
      local.makeScale(0.27, 0.27, 0.27).setPosition((c - (COLS - 1) / 2) * STEP, (k - (ROWS - 1) / 2) * STEP, 0.3);
      heads.push({ m: b.clone().multiply(local), power: 18, round: 0 });
    }
    const lamps = lampMesh(heads, U.roof);
    const rim = lampMesh(ring(LINES.rim.d - 0.15, LINES.rim.y + 0.15, low ? 7 : 4.5, 0.11, 1.5), ONE);

    const housingGeo = housingGeometry();
    const housingMat = new THREE.ShaderMaterial({
      vertexShader: housingVertex, fragmentShader: housingFragment, toneMapped: false,
      uniforms: { uColor: { value: new THREE.Color(PALETTE.rim) }, uRoof: U.roof },
    });
    const housing = new THREE.InstancedMesh(housingGeo, housingMat, banks.length);
    const haloGeo = new THREE.PlaneGeometry(2, 2);
    const haloMat = new THREE.ShaderMaterial({
      vertexShader: haloVertex, fragmentShader: haloFragment, toneMapped: false,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uGlow: { value: 1 }, uColor: { value: new THREE.Color(PALETTE.flood) }, uRoof: U.roof },
    });
    const halo = new THREE.InstancedMesh(haloGeo, haloMat, banks.length);
    banks.forEach((b, i) => { housing.setMatrixAt(i, b); halo.setMatrixAt(i, b); });
    housing.frustumCulled = halo.frustumCulled = false;
    halo.renderOrder = 5;
    return {
      lamps: lamps.mesh, lampGeo: lamps.geo, lampMat: lamps.mat, rim: rim.mesh, rimGeo: rim.geo, rimMat: rim.mat,
      housing, housingGeo, housingMat, halo, haloGeo, haloMat,
    };
  }, [low]);
  useDispose(r);
  useFrame(({ gl }) => {
    if (roofGroup.current) roofGroup.current.visible = U.roof.value > 0.01 || frames.current++ < WARM_FRAMES;
    // From above, the roof's own edge carries the lamps.
    r.rim.visible = U.roof.value > 0.5 || frames.current < WARM_FRAMES;
    // While seats are being chosen they must stay readable, so the glow steps back.
    r.haloMat.uniforms.uGlow.value = 1 - 0.9 * U.focus.value;
    gl.getDrawingBufferSize(RES.value);
  });
  return (
    <group>
      <primitive object={r.rim} />
      <group ref={roofGroup} visible={false}>
        <primitive object={r.lamps} />
        <primitive object={r.housing} />
        <primitive object={r.halo} />
      </group>
    </group>
  );
}
