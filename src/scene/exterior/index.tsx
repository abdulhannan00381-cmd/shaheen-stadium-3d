'use client';
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { U } from '../shared';
import { Flags } from './Flags';
import { Land, Plants, Raised } from './Grounds';
import { Shade } from './Shade';
import { Shell } from './Shell';
import { People, Poles } from './Site';
import { Traffic } from './Traffic';

/** Everything outside the bowl. Drawn only while the roof is off: from inside the bowl none of it can be seen. */
export function Exterior() {
  const all = useRef<Group>(null), still = useRef<Group>(null);
  useFrame(() => { if (all.current) all.current.visible = U.roof.value < 0.5; });
  return (
    <group ref={all} name="exterior">
      <Shade casters={still} />
      <group ref={still}><Shell /></group>
      <Land /><Raised /><Plants /><Poles /><People /><Traffic /><Flags />
    </group>
  );
}
