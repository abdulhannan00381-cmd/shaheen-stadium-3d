'use client';
import { useMemo } from 'react';
import * as THREE from 'three';
import { type Vec3 } from '@/lib/stadium/spec';
import { useStadium } from '@/lib/store';
import { useDispose } from '../emissive/common';
import { hash3 } from '../instancing/hash';
import { at, stationAt, type Station } from '../structure/sweep';
import { POLES } from './Flags';
import { DOORS, ENTRANCE_T, WALK_END, lapStation } from './layout';
import { siteMaterial } from './siteMaterial';
import { Tinted, mergeAll, paint } from './tinted';

/** A walking figure, 1.75 m tall: two legs, a coat with shoulders, a head. The coat takes the instance's colour. */
function personGeometry() {
  const leg = (x: number, z: number) => paint(new THREE.CylinderGeometry(0.075, 0.055, 0.84, 4, 1, true).translate(x, 0.42, z), '#24282b');
  const coat = paint(new THREE.CylinderGeometry(0.21, 0.17, 0.66, 6, 1, false).scale(1, 1, 0.62).translate(0, 1.14, 0), '#ffffff');
  const head = paint(new THREE.IcosahedronGeometry(0.115, 0).translate(0, 1.62, 0), '#6d5444');
  return mergeAll([leg(-0.09, 0.12).toNonIndexed(), leg(0.09, -0.12).toNonIndexed(), coat.toNonIndexed(), head]);
}
const COATS = ['#cfcfc9', '#23272f', '#2a2d33', '#1d3f73', '#46607f', '#b9b1a0', '#123f2d', '#0b4f98', '#6b2a30', '#4b525c'];
interface Fan { x: number; z: number; yaw: number; /** travel along x and z, phase, laps per second */ walk: [number, number, number, number] }
/** Small groups walking from the road to the steps, and a few along the plaza. */
function crowd(count: number): Fan[] {
  const out: Fan[] = [];
  for (let i = 0; out.length < count; i++) {
    const h = (k: number) => hash3(i, k, 7), size = 1 + Math.floor(h(6) * 3.2), way = h(3) < 0.88 ? -1 : 1, speed = 1.2 + 0.3 * h(4);
    let p: Station, dx: number, dz: number, base: Vec3, len: number;
    if (h(0) < 0.72) {
      p = stationAt(ENTRANCE_T[Math.floor(h(1) * 4)]); len = WALK_END - DOORS; base = at(p, (WALK_END + DOORS) / 2, 0, (h(2) - 0.5) * 30); dx = p.nx * way * len; dz = p.nz * way * len;
    } else { p = lapStation(h(1)); len = 12; base = at(p, h(2) < 0.6 ? 69 + 5 * h(5) : 87 + 2.5 * h(5), 0); dx = -p.nz * way * len; dz = p.nx * way * len; }
    for (let g = 0; g < size; g++) out.push({ x: base[0] - p.nz * g * 0.7 + p.nx * 0.4 * hash3(i, g, 2), z: base[2] + p.nx * g * 0.7 + p.nz * 0.4 * hash3(i, g, 2), yaw: Math.atan2(dx, dz), walk: [dx, dz, h(5) + 0.01 * hash3(i, g, 3), speed / len] });
  }
  return out.slice(0, count);
}

/** Poles of the flags by the main entrance. */
export function Poles() {
  const r = useMemo(() => { const t = new Tinted(), steel = t.get('#c3c8cc@0'); for (const f of POLES) steel.bar([f.x, 0, f.z], [f.x, f.top, f.z], 0.075, 6); return { geometry: t.build(), material: siteMaterial() }; }, []);
  useDispose(r);
  return <mesh name="poles" geometry={r.geometry} material={r.material} raycast={() => {}} />;
}
/** People on their way in, in one draw call. */
export function People() {
  const count = useStadium((s) => (s.quality === 'low' ? 160 : 360));
  const r = useMemo(() => {
    const list = crowd(count), g = personGeometry(), material = siteMaterial(true), m = new THREE.Matrix4(), c = new THREE.Color(), size = new THREE.Vector3();
    g.setAttribute('aLight', new THREE.InstancedBufferAttribute(Float32Array.from(list, () => 0.04), 1));
    g.setAttribute('aWalk', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((p) => p.walk)), 4));
    const mesh = new THREE.InstancedMesh(g, material, list.length);
    list.forEach((p, i) => {
      mesh.setMatrixAt(i, m.makeRotationY(p.yaw).scale(size.setScalar(0.93 + 0.12 * hash3(i, 2, 2))).setPosition(p.x, 0, p.z));
      mesh.setColorAt(i, c.set(COATS[Math.floor(hash3(i, 1, 1) * COATS.length)]));
    });
    mesh.frustumCulled = false; mesh.raycast = () => {};
    return { mesh, own: { g, material, mesh } };
  }, [count]);
  useDispose(r.own);
  return <primitive object={r.mesh} />;
}
