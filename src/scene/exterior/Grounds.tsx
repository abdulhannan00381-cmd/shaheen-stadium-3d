'use client';
import { useMemo } from 'react';
import * as THREE from 'three';
import { useStadium } from '@/lib/store';
import { useDispose } from '../emissive/common';
import { BAKED, BAKED_GLSL, GROUND_GLSL, bytes } from './baked';
import plants from './baked/plants.json';
import site from './baked/site.json';

const maps = () => ({ uGround: { value: BAKED.ground }, uFar: { value: BAKED.far } });

/** The land: one sheet that shows the lit picture of plaza, road and park, with a hole where the bowl stands. */
export function Land() {
  const r = useMemo(() => ({
    geometry: new THREE.PlaneGeometry(2600, 2600, 26, 26).rotateX(-Math.PI / 2).translate(0, -0.06, 0),
    material: new THREE.ShaderMaterial({
      toneMapped: false, uniforms: maps(),
      vertexShader: 'varying vec3 vW; void main() { vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `varying vec3 vW;\n${BAKED_GLSL}\n${GROUND_GLSL}
        void main() {
          if (length(max(abs(vW.xz) - vec2(45.5, 27.0), 0.0)) - 14.0 < 30.0) discard;
          gl_FragColor = vec4(oFinal(oAir(oGround(clamp(vW.xz, -640.0, 640.0)), vW)), 1.0);
        }`,
    }),
  }), []);
  useDispose(r);
  // Drawn after what stands on it, so covered ground is never shaded.
  return <mesh name="ground" geometry={r.geometry} material={r.material} renderOrder={900} raycast={() => {}} />;
}

/** Terraces, kerbs, planters, benches and lamps: true shapes, coloured by the same picture, so their light always agrees. */
export function Raised() {
  const r = useMemo(() => {
    const g = new THREE.BufferGeometry(), p = new Int16Array(bytes(site.pos));
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(p, (v) => v / 100), 3));
    g.setAttribute('aKind', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(bytes(site.kind))), 1));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(bytes(site.index)), 1));
    return {
      g, m: new THREE.ShaderMaterial({
        toneMapped: false, side: THREE.DoubleSide, uniforms: maps(),
        vertexShader: 'attribute float aKind; varying vec3 vW; varying float vK; void main() { vW = position; vK = aKind; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `varying vec3 vW; varying float vK;\n${BAKED_GLSL}\n${GROUND_GLSL}
          void main() {
            vec3 n = normalize(cross(dFdx(vW), dFdy(vW))), c = oGround(vW.xz);
            n *= sign(dot(n, cameraPosition - vW));
            float wall = 1.0 - smoothstep(0.3, 0.7, n.y);
            c *= mix(1.0, 0.42 + 1.0 * max(dot(n, vec3(-0.774, 0.292, -0.562)), 0.0), wall);
            if (vK > 1.5) c = vec3(0.85, 0.80, 0.70); else if (vK > 0.5) c = vec3(0.035, 0.038, 0.043) * (1.0 + 2.5 * max(dot(n, vec3(-0.774, 0.292, -0.562)), 0.0));
            gl_FragColor = vec4(oFinal(oAir(c, vW)), 1.0);
          }`,
      }),
    };
  }, []);
  useDispose(r);
  return <mesh name="raised" geometry={r.g} material={r.m} raycast={() => {}} />;
}

/** Side of each plant's picture and height of its middle, in metres. Same order as bake.py: three oaks, three pines, shrub, rock. */
const SIZE = [12.5, 13.5, 14.5, 14, 16, 18, 3.4, 2.6], MID = [4.8, 5.3, 5.8, 6, 7, 8, 0.6, 0.1];
/**
 * Every plant is a picture of a full model with tens of thousands of leaves, taken from 8 sides and 3 heights in the same
 * light as the ground. The two nearest pictures fade into each other as the camera travels.
 */
export function Plants() {
  const low = useStadium((s) => s.quality === 'low');
  const r = useMemo(() => {
    const rows = new Int16Array(bytes(plants.rows)), all = rows.length / 5, n = low ? Math.round(all * 0.6) : all, place = new Float32Array(n * 4), kind = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const [x, z, y, s, k] = rows.subarray(i * 5, i * 5 + 5);
      place.set([x / 10, y / 10, z / 10, s / 100], i * 4); kind.set([k, SIZE[k], MID[k]], i * 3);
    }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aPlace', new THREE.InstancedBufferAttribute(place, 4)); g.setAttribute('aKind', new THREE.InstancedBufferAttribute(kind, 3)); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({
      toneMapped: false, uniforms: { uMap: { value: BAKED.trees } },
      vertexShader: /* glsl */ `
        attribute vec4 aPlace; attribute vec3 aKind;
        varying vec3 vW; varying vec4 vA, vB; varying vec2 vMix;
        vec2 cell(float turn, float high, vec2 q) { return vec2((high * 8.0 + mod(turn, 8.0) + q.x) / 24.0, (aKind.x + q.y) / 8.0); }
        void main() {
          vec3 foot = aPlace.xyz, home = foot + vec3(0.0, aKind.z * aPlace.w, 0.0), d = normalize(cameraPosition - home);
          vec3 side = normalize(vec3(d.z, 0.0, -d.x)), up = cross(d, side);
          vW = home + (side * position.x + up * position.y) * aKind.y * aPlace.w;
          float turn = mod((atan(-d.z, d.x) - 0.57072) / 0.78539816, 8.0), a = floor(turn), high = degrees(asin(clamp(d.y, -1.0, 1.0))), h = high < 48.0 ? clamp((high - 31.0) / 17.0, 0.0, 1.0) : 1.0 + clamp((high - 48.0) / 18.0, 0.0, 1.0), b = min(floor(h), 1.0);
          vec2 q = 0.5 + position.xy * 0.985;
          vA = vec4(cell(a, b, q), cell(a + 1.0, b, q)); vB = vec4(cell(a, b + 1.0, q), cell(a + 1.0, b + 1.0, q));
          vMix = vec2(smoothstep(0.3, 0.7, turn - a), smoothstep(0.25, 0.75, h - b));
          gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
        }`,
      fragmentShader: /* glsl */ `uniform sampler2D uMap; varying vec3 vW; varying vec4 vA, vB; varying vec2 vMix;\n${BAKED_GLSL}
        void main() {
          vec4 c = mix(mix(texture2D(uMap, vA.xy), texture2D(uMap, vA.zw), vMix.x), mix(texture2D(uMap, vB.xy), texture2D(uMap, vB.zw), vMix.x), vMix.y);
          if (c.a < 0.42) discard;
          gl_FragColor = vec4(oFinal(oAir(c.rgb, vW)), 1.0);
        }`,
    });
    return { g, m };
  }, [low]);
  useDispose(r);
  return <mesh name="plants" geometry={r.g} material={r.m} frustumCulled={false} raycast={() => {}} />;
}
