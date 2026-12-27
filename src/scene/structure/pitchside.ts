import { PITCH, type Vec3 } from '@/lib/stadium/spec';
import type { Parts } from './sweep';

const HALF_L = PITCH.length / 2, HALF_W = PITCH.width / 2;
/** Laws of the game: 7.32 x 2.44 m inside the frame. */
const GOAL_HALF = 3.66, GOAL_H = 2.44, POST = 0.06;

function buildGoal(parts: Parts, side: 1 | -1) {
  const paint = parts.get('paint'), rail = parts.get('rail'), net = parts.get('net');
  const P = (dep: number, y: number, z: number): Vec3 => [side * (HALF_L + dep), y, z];
  const w = GOAL_HALF + POST, h = GOAL_H + POST, topDep = 1.1, footDep = 2.1, backY = GOAL_H - 0.1;
  paint.bar(P(0, h, -w - POST), P(0, h, w + POST), POST, 10);
  for (const s of [-1, 1]) {
    const z = s * w;
    paint.bar(P(0, 0, z), P(0, h, z), POST, 10);
    rail.bar(P(0, h, z), P(topDep, backY, z), 0.02, 6);
    rail.bar(P(topDep, backY, z), P(footDep, 0.03, z), 0.02, 6);
    rail.bar(P(0, 0.03, z), P(footDep, 0.03, z), 0.02, 6);
    net.face(P(0, 0, z), P(footDep, 0, z), P(topDep, backY, z), P(0, h, z), [0, 0, s]);
  }
  rail.bar(P(footDep, 0.03, -w), P(footDep, 0.03, w), 0.02, 6);
  rail.bar(P(topDep, backY, -w), P(topDep, backY, w), 0.015, 6);
  net.face(P(0, h, -w), P(0, h, w), P(topDep, backY, w), P(topDep, backY, -w), [0, 1, 0]);
  net.face(P(footDep, 0, -w), P(footDep, 0, w), P(topDep, backY, w), P(topDep, backY, -w), [side, 0, 0]);
}

/** Team shelter on the west side, open toward the pitch (+Z). */
function buildDugout(parts: Parts, x: number) {
  const steel = parts.get('steel'), fascia = parts.get('fascia'), glass = parts.get('glass'), rail = parts.get('rail');
  const half = 4.8, back = -(PITCH.apronZ - 0.4), front = back + 1.9, x0 = x - half, x1 = x + half;
  fascia.aabb(x0, x1, 0, 0.12, back, front + 0.3, 'polrt');
  // Shell: upright back, then two panels bending forward over the bench.
  const shell: [number, number][] = [[back, 0.1], [back, 1.7], [back + 0.45, 2.2], [front, 2.35]], thick = 0.06;
  for (let i = 0; i + 1 < shell.length; i++) {
    const [z0, y0] = shell[i], [z1, y1] = shell[i + 1], l = Math.hypot(z1 - z0, y1 - y0), oz = ((y1 - y0) / l) * thick, oy = (-(z1 - z0) / l) * thick;
    steel.hexa([[x0, y0, z0], [x1, y0, z0], [x1, y0 + oy, z0 + oz], [x0, y0 + oy, z0 + oz], [x0, y1, z1], [x1, y1, z1], [x1, y1 + oy, z1 + oz], [x0, y1 + oy, z1 + oz]]);
  }
  for (const [e, s] of [[x0, -1], [x1, 1]] as const) {
    glass.face([e, 0.12, back], [e, 0.12, back + 1.3], [e, 2.25, back + 1.3], [e, 1.7, back], [s, 0, 0]);
    rail.bar([e, 0.12, back + 1.3], [e, 2.28, back + 1.3], 0.03, 6);
  }
  const seats = 14, pitch = (2 * half - 0.4) / seats;
  for (let i = 0; i < seats; i++) {
    const c = x0 + 0.2 + (i + 0.5) * pitch;
    fascia.aabb(c - 0.24, c + 0.24, 0.42, 0.54, back + 0.3, back + 0.8);
    fascia.aabb(c - 0.24, c + 0.24, 0.54, 1.25, back + 0.24, back + 0.34, 'polrt');
  }
  steel.aabb(x0 + 0.1, x1 - 0.1, 0.12, 0.42, back + 0.45, back + 0.6, 'polr');
}

export function buildPitchside(parts: Parts) {
  buildGoal(parts, 1); buildGoal(parts, -1);
  buildDugout(parts, -11); buildDugout(parts, 11);
  const paint = parts.get('paint');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * HALF_L, z = sz * HALF_W, tip: Vec3 = [x - sx * 0.42, 1.34, z];
    paint.bar([x, 0, z], [x, 1.55, z], 0.02, 6);
    for (const n of [1, -1]) paint.face([x, 1.16, z + n * 0.004], tip, tip, [x, 1.52, z + n * 0.004], [0, 0, n]);
  }
}
