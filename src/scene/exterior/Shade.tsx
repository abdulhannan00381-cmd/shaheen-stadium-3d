'use client';
import { useEffect, useMemo, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useStadium } from '@/lib/store';
import { QUALITY, U } from '../shared';
import { SHADE, SUN_CAMERA, shadeTexture } from './light';

/**
 * Cast shadows of the building and the trees on themselves and on the ground. Nothing that casts ever moves, so the map is
 * drawn once, and again after a lost context or a change of quality. Costs nothing per frame but the lookups.
 */
export function Shade({ casters }: { casters: RefObject<THREE.Group | null> }) {
  const gl = useThree((s) => s.gl), quality = useStadium((s) => s.quality), size = QUALITY[quality].shadow;
  const r = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(size, size, { depthTexture: shadeTexture(size) });
    // Bound while the map itself is being drawn: a texture may not be read and written at once.
    return { target, blank: shadeTexture(1), state: { stale: true } };
  }, [size]);
  useEffect(() => {
    const again = () => { r.state.stale = true; };
    SHADE.uShade.value = r.blank; again();
    gl.domElement.addEventListener('webglcontextrestored', again);
    return () => {
      gl.domElement.removeEventListener('webglcontextrestored', again);
      if (SHADE.uShade.value === r.target.depthTexture || SHADE.uShade.value === r.blank) { SHADE.uCast.value = 0; SHADE.uShade.value = null; }
      r.target.depthTexture?.dispose(); r.target.dispose(); r.blank.dispose();
    };
  }, [gl, r, quality]);
  useFrame(() => {
    const group = casters.current;
    if (!r.state.stale || !group || U.roof.value > 0.4) return;
    r.state.stale = false;
    const before = gl.getRenderTarget(), shown = group.visible;
    SHADE.uCast.value = 0; SHADE.uShade.value = r.blank; group.visible = true;
    gl.setRenderTarget(r.target); gl.clear(); gl.render(group, SUN_CAMERA); gl.setRenderTarget(before);
    group.visible = shown; SHADE.uShade.value = r.target.depthTexture; SHADE.uCast.value = 1;
  });
  return null;
}
