'use client';
import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SITE, perimeter, walk } from '@/lib/stadium/spec';
import { useDispose } from '../emissive/common';
import { hash3 } from '../instancing/hash';
import { U } from '../shared';
import { LANES, LANE_W } from './layout';
import { carGeometry, coachGeometry, vehicleMaterial } from './vehicles';

const PAINT = ['#c9cccd', '#c9cccd', '#9da2a4', '#6c7275', '#24282b', '#24282b', '#15191b', '#3d4a52'], COACH = ['#c9cccd', '#0c4a34'];
interface Mover { coach: boolean; length: number; paint: string; start: number; speed: number; d: number; way: number }

/** Pakistan keeps to the left: seen from above, the outer lanes run clockwise and the inner ones the other way. One speed to a lane, so nobody drives through anybody. */
function movers(): Mover[] {
  const out: Mover[] = [], slots = 11;
  for (let lane = 0; lane < LANES; lane++) {
    const d = SITE.roadIn + LANE_W * (lane + 0.5), P = perimeter(d), way = lane < LANES / 2 ? -1 : 1, speed = way * (lane === 0 || lane === LANES - 1 ? 8.5 : 11);
    for (let i = 0; i < slots; i++) {
      const h = (k: number) => hash3(i, lane, k);
      if (h(9) > 0.72) continue;
      const coach = h(1) < 0.12;
      out.push({ coach, length: coach ? 1 : 4.2 + 0.6 * h(3), paint: coach ? COACH[Math.floor(h(2) * 2)] : PAINT[Math.floor(h(2) * PAINT.length)], start: ((i + 0.6 * h(4)) / slots) * P, speed, d, way });
    }
  }
  return out;
}

/** Light evening traffic on the ring road: cars and a few coaches. */
export function Traffic() {
  const r = useMemo(() => {
    const paint = vehicleMaterial(), c = new THREE.Color(), all = movers();
    const sets = [false, true].map((coach) => {
      const list = all.filter((m) => m.coach === coach), g = coach ? coachGeometry() : carGeometry(), mesh = new THREE.InstancedMesh(g, paint, list.length);
      g.setAttribute('aLight', new THREE.InstancedBufferAttribute(new Float32Array(list.length).fill(0.35), 1));
      list.forEach((m, i) => mesh.setColorAt(i, c.set(m.paint).multiplyScalar(0.9)));
      mesh.frustumCulled = false; mesh.raycast = () => {};
      return { list, mesh };
    });
    return { sets, own: { paint, all: { dispose: () => sets.forEach(({ mesh }) => { mesh.geometry.dispose(); mesh.dispose(); }) } } };
  }, []);
  useDispose(r.own);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), last: -1 }), []);
  useFrame(() => {
    if (tmp.last === U.time.value || U.roof.value > 0.5) return;
    tmp.last = U.time.value;
    for (const { list, mesh } of r.sets) {
      list.forEach((v, i) => {
        const f = walk(0, v.start + v.speed * U.time.value, v.d);
        // Fronts point along -Z.
        tmp.m.makeRotationY(Math.atan2(f.nz * v.way, -f.nx * v.way));
        const e = tmp.m.elements; e[8] *= v.length; e[10] *= v.length;
        mesh.setMatrixAt(i, tmp.m.setPosition(f.x, 0, f.z));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  });
  return <>{r.sets.map(({ mesh }) => <primitive key={mesh.uuid} object={mesh} />)}</>;
}
