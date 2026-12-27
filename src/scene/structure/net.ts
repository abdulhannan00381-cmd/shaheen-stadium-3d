import * as THREE from 'three';

const MESH = 0.12, SIZE = 32;
/** Goal net: one cord cross per 12 cm. Blended with mipmaps rather than alpha-tested, so it thins out evenly at distance. */
export function createNetMaterial() {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) data.set([255, 255, 255, x < 3 || y < 3 ? 255 : 0], (y * SIZE + x) * 4);
  const map = new THREE.DataTexture(data, SIZE, SIZE);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1 / MESH, 1 / MESH);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ color: '#e8e8e4', map, roughness: 0.9, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
}
