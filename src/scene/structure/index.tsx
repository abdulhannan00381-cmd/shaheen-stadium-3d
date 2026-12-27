'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useStadium } from '@/lib/store';
import { getMaterials } from '../materials';
import { QUALITY } from '../shared';
import { buildStructure } from './build';
import { createNetMaterial } from './net';
import type { PartName, Parts } from './sweep';

export { Roof } from './roof';

/** Thin or see-through parts are left out of the shadow pass: they would only add noise and cost. */
const NO_CAST = new Set<PartName>(['rail', 'glass', 'net']);
const toMeshes = (group: string, parts: Parts, cast: boolean) =>
  [...parts.map].map(([name, b]) => ({ key: `${group}-${name}`, name, geometry: b.build(), cast: cast && !NO_CAST.has(name) }));

export function StadiumStructure() {
  const quality = useStadium((s) => s.quality);
  const materials = getMaterials(QUALITY[quality]);
  const net = useMemo(createNetMaterial, []);
  const meshes = useMemo(() => {
    const { bowl, facade, pitchside } = buildStructure();
    return [...toMeshes('bowl', bowl, true), ...toMeshes('facade', facade, false), ...toMeshes('pitchside', pitchside, true)];
  }, []);
  // Dispose only frees GPU copies; three uploads them again if StrictMode mounts the same objects a second time.
  useEffect(() => () => meshes.forEach((m) => m.geometry.dispose()), [meshes]);
  useEffect(() => () => { net.map?.dispose(); net.dispose(); }, [net]);
  return (
    <group name="structure">
      {meshes.map((m) => {
        const material: THREE.Material = m.name === 'net' ? net : materials[m.name];
        return <mesh key={m.key} name={m.key} geometry={m.geometry} material={material} castShadow={m.cast} receiveShadow={m.name !== 'net'} matrixAutoUpdate={false} />;
      })}
    </group>
  );
}
