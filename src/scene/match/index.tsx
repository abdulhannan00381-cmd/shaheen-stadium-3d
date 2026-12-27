'use client';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useStadium } from '@/lib/store';
import { footballer } from './body';
import { dress } from './kits';
import { FAR, LAMP_COUNT, ballMaterial, digitMap, playerMaterial, shadowMaterial } from './material';
import { ROWS, Skeletons, WIDTH } from './pose';
import { BALL_R, BODIES, DT, MatchSim } from './sim';

/** A frame longer than this, such as the first after the tab was hidden, does not make the match skip ahead. */
const LONGEST = 0.1;
/** Seconds of play before anyone sees it, so nobody is still standing in the starting formation. */
const WARM_UP = 14;
/** Above this the camera is outside, hundreds of metres away. */
const FAR_Y = 62;
const noRaycast = () => {};

/** Kept outside the component, so a change of quality or a lost context carries on with the same match. */
let match: { sim: MatchSim; bodies: Skeletons; carry: number } | null = null;
function theMatch() {
  if (!match) {
    match = { sim: new MatchSim(), bodies: new Skeletons(), carry: 0 };
    dress(match.bodies);
    for (let i = 0; i < WARM_UP / DT; i++) match.sim.step();
    match.bodies.update(match.sim, 1, 1);
  }
  return match;
}

const drawnTimes = (g: THREE.BufferGeometry, n: number) => {
  const o = new THREE.InstancedBufferGeometry();
  o.index = g.index; for (const k of Object.keys(g.attributes)) o.setAttribute(k, g.attributes[k]);
  o.instanceCount = n;
  return o;
};

/** Two teams, three officials and the ball, playing for as long as the page is open. Three draw calls. */
export function Match() {
  const { sim, bodies } = useMemo(theMatch, []);
  const r = useMemo(() => {
    const pose = new THREE.DataTexture(bodies.data, WIDTH, ROWS, THREE.RGBAFormat, THREE.FloatType);
    pose.needsUpdate = true;
    const digits = digitMap();
    return {
      pose, digits, near: drawnTimes(footballer(), BODIES), far: drawnTimes(footballer(true), BODIES), quads: drawnTimes(new THREE.PlaneGeometry(1, 1), ROWS * LAMP_COUNT), sphere: new THREE.IcosahedronGeometry(BALL_R, 4),
      player: playerMaterial(pose, digits), ball: ballMaterial(), shadow: shadowMaterial(pose),
    };
  }, [bodies]);
  useEffect(() => () => { for (const v of Object.values(r)) v.dispose(); }, [r]);
  const players = useRef<THREE.Mesh>(null), ball = useRef<THREE.Mesh>(null);

  useFrame(({ camera }, delta) => {
    const m = theMatch(), b = ball.current!, dt = Math.min(delta, LONGEST);
    if (!useStadium.getState().reducedMotion) {
      m.carry += dt;
      while (m.carry >= DT) { sim.step(); m.carry -= DT; }
    }
    const k = m.carry / DT, far = camera.position.y > FAR_Y;
    // From outside a man is five pixels tall. Drawn larger, the two teams can be told apart.
    FAR.value = THREE.MathUtils.smoothstep(camera.position.y, FAR_Y, FAR_Y * 3);
    bodies.grow = 1 + 0.75 * FAR.value; r.shadow.uniforms.uDepth.value = 1 - 0.35 * FAR.value;
    bodies.update(sim, k, dt); r.pose.needsUpdate = true;
    players.current!.geometry = far ? r.far : r.near;
    b.position.set(sim.pbx + (sim.bx - sim.pbx) * k, sim.pby + (sim.by - sim.pby) * k, sim.pbz + (sim.bz - sim.pbz) * k);
    b.quaternion.fromArray(sim.q);
    // From outside the ball is smaller than a pixel; drawn larger it can still be followed.
    b.scale.setScalar(1 + FAR.value * 2);
  });

  return (
    <group name="match" userData={{ sim }}>
      <mesh geometry={r.quads} material={r.shadow} frustumCulled={false} raycast={noRaycast} />
      <mesh ref={players} geometry={r.near} material={r.player} frustumCulled={false} receiveShadow raycast={noRaycast} />
      <mesh ref={ball} geometry={r.sphere} material={r.ball} raycast={noRaycast} />
    </group>
  );
}
