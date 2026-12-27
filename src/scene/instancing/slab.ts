import * as THREE from 'three';
import { arcLength, bowlPoint, rowCounts, rowD, rowY, seatExists, seatPose, type SeatRef, type Section } from '../../lib/stadium/spec';

/** Height of the patch above the tread, about the middle of a seat, so a hit lands on the seat under the cursor. */
const LIFT = 0.58;
const ALONG = 20, UP = 6;

/**
 * Patch over a section's seats, following the rake; front face up, toward the pitch.
 * uv = (share of the way from t0 to t1, row as a real number), which picking turns back into a seat.
 */
export function sectionSlabGeometry(s: Section): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (let j = 0; j <= UP; j++) {
    const row = (j / UP) * s.tier.rows;
    for (let i = 0; i <= ALONG; i++) {
      const u = i / ALONG;
      pos.push(...bowlPoint(s.t0 + (s.t1 - s.t0) * u, rowD(s.tier, row) + 0.05, rowY(s.tier, row - 0.5) + LIFT));
      uv.push(u, row);
      if (i < ALONG && j < UP) {
        const a = j * (ALONG + 1) + i, b = a + 1, c = a + ALONG + 1, d = c + 1;
        index.push(a, b, c, b, d, c);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

/** Seat under a slab hit, or null on an aisle or a stairway opening. */
export function seatAtHit(s: Section, uv: { x: number; y: number }, point: { x: number; z: number }): SeatRef | null {
  const row = Math.min(s.tier.rows - 1, Math.max(0, Math.floor(uv.y)));
  const d = rowD(s.tier, row) + 0.45, n = rowCounts(s)[row], len = arcLength(s.t0, s.t1, d);
  const at = uv.x <= 0 ? 0 : arcLength(s.t0, s.t0 + (s.t1 - s.t0) * uv.x, d);
  const guess = Math.round((at - len / 2) / s.tier.seatPitch + (n - 1) / 2);
  // The patch is made of chords, so correct the guess along the row's tangent at the seat it found.
  const p = seatPose(s, row, guess);
  const off = (point.x - p.x) * Math.cos(p.yaw) - (point.z - p.z) * Math.sin(p.yaw);
  const seat = guess + Math.round(off / s.tier.seatPitch);
  return seatExists(s, row, seat) ? { section: s.id, row, seat } : null;
}
