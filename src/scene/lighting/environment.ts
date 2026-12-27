import * as THREE from 'three';
import { LIGHTING } from './constants';

const glow = ({ color, gain }: { color: string; gain: number }, side: THREE.Side = THREE.FrontSide) =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gain), side, toneMapped: false });

/** Abstract bowl seen from its middle, captured once. Emitters sit at the angles the real ones have, so highlights land plausibly. */
export function buildEnvironmentScene() {
  const scene = new THREE.Scene(), { map } = LIGHTING;
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), glow(map.sky, THREE.BackSide)));

  const ground = new THREE.Mesh(new THREE.CircleGeometry(50, 32).rotateX(-Math.PI / 2), glow(map.ground));
  ground.position.y = -3;
  scene.add(ground);

  // Concourse glazing and ribbon boards: two thin warm bands just above the horizon.
  const strip = glow(map.strip, THREE.BackSide);
  for (const [y, h] of [[4, 0.8], [8, 0.5]]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(40, 40, h, 48, 1, true), strip);
    band.position.y = y;
    scene.add(band);
  }

  // Eight banks under the roof edge, two to a stand.
  const flood = glow(map.flood), panel = new THREE.PlaneGeometry(9, 2.4);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2, bank = new THREE.Mesh(panel, flood);
    bank.position.set(Math.sin(a) * 36, 16, Math.cos(a) * 36);
    bank.lookAt(0, 0, 0);
    scene.add(bank);
  }
  return scene;
}

export function disposeEnvironmentScene(scene: THREE.Scene) {
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
  });
}
