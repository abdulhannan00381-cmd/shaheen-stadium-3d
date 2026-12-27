import * as THREE from 'three';
import { SECTIONS, bowlPoint, rowCounts, rowD, rowY, seatExists, seatPose, type Section } from '../../lib/stadium/spec';
import { PALETTE } from '../shared';
import { hash3 } from './hash';
import { farSeat, midSeat, nearSeat } from './seatGeometry';
import { wordmarkSampler } from './wordmark';

/** One section: one InstancedMesh, whose geometry is swapped between detail levels: 0 far, 1 whole blocks (stand seats only), 2 close by. */
export interface Chunk {
  section: Section; club: boolean; mesh: THREE.InstancedMesh; count: number;
  far: THREE.BufferGeometry; /** from across the bowl and beyond */ tiny: THREE.BufferGeometry; mid: THREE.BufferGeometry; near: THREE.BufferGeometry; level: 0 | 1 | 2;
  row: Uint8Array; seat: Uint16Array; /** instance of row * stride + seat, or -1 */ lookup: Int32Array; stride: number;
  state: THREE.InstancedBufferAttribute; /** eased 0..1 */ hover: number;
  /** points on the section used to measure camera distance */ probes: THREE.Vector3[]; /** LOD sort key */ rank: number; /** within range of full detail */ close: boolean; /** far enough for the lightest shape */ away: boolean;
}

/** Detail levels share vertex buffers across sections; only the per-seat attributes belong to one section. */
function withState(src: THREE.BufferGeometry, state: THREE.InstancedBufferAttribute, own: THREE.InstancedBufferAttribute) {
  const g = new THREE.BufferGeometry();
  g.setIndex(src.index);
  for (const name of ['position', 'normal', 'uv', 'color', 'aPart']) g.setAttribute(name, src.getAttribute(name));
  g.setAttribute('aState', state); g.setAttribute('aSeat', own);
  return g;
}
const noRaycast = () => {};

export function buildChunks(): Chunk[] {
  const lods = [false, true].map((club) => ({ far: farSeat(club), tiny: club ? farSeat(true, true) : null, mid: midSeat(club), near: nearSeat(club) }));
  const cover = wordmarkSampler();
  const blue = new THREE.Color(PALETTE.seat), deep = new THREE.Color(PALETTE.seatDeep), light = new THREE.Color(PALETTE.seatLight), leather = new THREE.Color(PALETTE.clubSeat);
  const placeholder = new THREE.Material(), col = new THREE.Color(), box = new THREE.Box3(), v = new THREE.Vector3();

  return SECTIONS.map((section) => {
    const { tier } = section, club = tier.id === 'club', counts = rowCounts(section), stride = Math.max(...counts);
    const max = counts.reduce((a, b) => a + b, 0), lookup = new Int32Array(stride * tier.rows).fill(-1);
    const matrices = new Float32Array(max * 16), colors = new Float32Array(max * 3), own = new Uint8Array(max * 4), row = new Uint8Array(max), seat = new Uint16Array(max);
    const lettered = tier.id === 'upper' && section.stand === 'east';
    let n = 0;
    box.makeEmpty();
    counts.forEach((c, r) => {
      for (let k = 0; k < c; k++) {
        if (!seatExists(section, r, k)) continue;
        const p = seatPose(section, r, k), cos = Math.cos(p.yaw), sin = Math.sin(p.yaw);
        matrices.set([cos, 0, -sin, 0, 0, 1, 0, 0, sin, 0, cos, 0, p.x, p.y, p.z, 1], n * 16);
        const h = hash3(section.id, r, k), h2 = hash3(k, section.id, r);
        if (club) col.copy(leather); else col.copy(blue).lerp(deep, h * h * 0.6);
        // Facing the East Stand from the pitch, the reader's right is -X. The side is a 900 m arc, so x is its arc length to within 5 cm.
        if (lettered) { if (cover(-p.x, r)) col.copy(light); }
        // Seats of a new ground come from a few batches: enough to tell one from the next, not enough to look patched.
        col.multiplyScalar(club ? 0.94 + h2 * 0.12 : 0.93 + h2 * 0.14).toArray(colors, n * 3);
        // Digits of the number plate, 10 for none, and how worn the plastic is.
        own.set([k < 9 ? 10 : Math.floor((k + 1) / 10), (k + 1) % 10, h2 * 255, 0], n * 4);
        row[n] = r; seat[n] = k; lookup[r * stride + k] = n++;
        box.expandByPoint(v.set(p.x, p.y + 0.5, p.z));
      }
    });
    const state = new THREE.InstancedBufferAttribute(new Uint8Array(n * 4), 4, true);
    state.setUsage(THREE.DynamicDrawUsage);
    const lod = lods[club ? 1 : 0], seats = new THREE.InstancedBufferAttribute(own.slice(0, n * 4), 4), far = withState(lod.far, state, seats), near = withState(lod.near, state, seats), tiny = lod.tiny ? withState(lod.tiny, state, seats) : far, mid = lod.mid ? withState(lod.mid, state, seats) : near;
    const mesh = new THREE.InstancedMesh(far, placeholder, 0);
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(matrices.slice(0, n * 16), 16);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colors.slice(0, n * 3), 3);
    mesh.count = n;
    // Covers either detail level: seat centres plus the reach of one seat.
    mesh.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); mesh.boundingSphere.radius += 0.8;
    mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.raycast = noRaycast; mesh.name = `seats-${section.id}`;
    // Close enough together that no seat of a stand block is more than about 3.5 m from one.
    const share = club ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1];
    const probes = share.flatMap((a) => share.map((b) => { const r = b * (tier.rows - 1); return new THREE.Vector3(...bowlPoint(section.t0 + (section.t1 - section.t0) * a, rowD(tier, r) + 0.45, rowY(tier, r) + 0.5)); }));
    return { section, club, mesh, count: n, far, tiny, mid, near, level: 0, row, seat, lookup, stride, state, hover: 0, probes, rank: 0, close: false, away: true };
  });
}
