'use client';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useStadium } from '@/lib/store';
import { getMaterials } from '../materials';
import { QUALITY, U, WARM_FRAMES } from '../shared';
import { buildRoofParts } from './build';

/** Copy of a shared material that dissolves with U.roof. Material.clone drops shader hooks, so the source's are chained by hand. */
function dissolving(source: THREE.MeshStandardMaterial) {
  const m = source.clone();
  m.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile(shader, renderer);
    shader.uniforms.uRoof = U.roof;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float uRoof;\nvoid main() {\n  if (uRoof < 0.999 && uRoof <= fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))))) discard;');
  };
  m.customProgramCacheKey = () => `roof-dissolve|${source.customProgramCacheKey()}`;
  return m;
}

export function Roof() {
  const group = useRef<THREE.Group>(null);
  const quality = useStadium((s) => s.quality);
  const { roofSkin, steel } = getMaterials(QUALITY[quality]);
  const materials = useMemo(() => ({ roofSkin: dissolving(roofSkin), steel: dissolving(steel) }), [roofSkin, steel]);
  const geometry = useMemo(() => {
    const parts = buildRoofParts();
    return { roofSkin: parts.get('roofSkin').build(), steel: parts.get('steel').build() };
  }, []);
  useEffect(() => () => { geometry.roofSkin.dispose(); geometry.steel.dispose(); }, [geometry]);
  useEffect(() => () => { materials.roofSkin.dispose(); materials.steel.dispose(); }, [materials]);
  const frames = useRef(0);
  useFrame(() => { if (group.current) group.current.visible = U.roof.value > 0.01 || frames.current++ < WARM_FRAMES; });
  // No shadow casting: shadow maps cannot dissolve, so the bowl would darken in one jump.
  return (
    <group ref={group} name="roof" visible={false}>
      <mesh geometry={geometry.roofSkin} material={materials.roofSkin} receiveShadow />
      <mesh geometry={geometry.steel} material={materials.steel} />
    </group>
  );
}
