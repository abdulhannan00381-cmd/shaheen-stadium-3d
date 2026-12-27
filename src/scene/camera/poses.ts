import * as THREE from 'three';
import {
  LINES, SECTION_BY_ID, arcLength, bowlFrame, loopSamples, rowD, sectionCentre, seatEye,
  type SeatRef, type Section,
} from '@/lib/stadium/spec';

/** yaw and pitch in radians: direction = (sin yaw cos pitch, sin pitch, cos yaw cos pitch). fov is vertical, in degrees. */
export interface Pose { pos: THREE.Vector3; yaw: number; pitch: number; fov: number }
export const makePose = (): Pose => ({ pos: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 26 });
export const copyPose = (a: Pose, b: Pose) => { a.pos.copy(b.pos); a.yaw = b.yaw; a.pitch = b.pitch; a.fov = b.fov; };

const RAD = Math.PI / 180;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const tanHalf = (fov: number) => Math.tan((fov * RAD) / 2);
/** 0 on a phone held upright, 1 on a laptop. */
const wide = (aspect: number) => smoothstep(aspect, 0.6, 1.5);

const RIM = loopSamples(96).flatMap((t) => {
  const f = bowlFrame(t, LINES.facade.d);
  return [new THREE.Vector3(f.x, 0, f.z), new THREE.Vector3(f.x, LINES.rim.y, f.z)];
});
const BASE = loopSamples(160).map((t) => bowlFrame(t, 0));
/** Signed distance outward from the front of the lower tier. The base curve is convex, so its support lines give it exactly. */
export function outwardDistance(x: number, z: number) {
  let d = -Infinity;
  for (const f of BASE) d = Math.max(d, (x - f.x) * f.nx + (z - f.z) * f.nz);
  return d;
}
export const insideBowl = (p: THREE.Vector3) => p.y < LINES.roof.yIn + 2 && outwardDistance(p.x, p.z) < LINES.facade.d;

export interface OverviewFit { azimuth: number; elevation: number; distance: number; fov: number; target: THREE.Vector3 }
/** Long lens from the south-west. The East Stand sits upper right and the pitch runs upper left to lower right. */
export function overviewFit(aspect: number): OverviewFit {
  const w = wide(aspect), fov = lerp(36, 26, w), azimuth = lerp(46, 33, w) * RAD, elevation = 48 * RAD;
  // On a phone the lower third belongs to the controls, so the aim moves toward the camera and the bowl rises.
  const pull = lerp(46, 6, w), target = new THREE.Vector3(-Math.sin(azimuth) * pull, 12, -Math.cos(azimuth) * pull);
  const fwd = new THREE.Vector3(Math.sin(azimuth) * Math.cos(elevation), -Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation));
  const right = new THREE.Vector3(-Math.cos(azimuth), 0, Math.sin(azimuth)), up = new THREE.Vector3().crossVectors(right, fwd);
  const ty = tanHalf(fov), limX = ty * aspect * lerp(0.96, 0.55, w), limY = ty * 0.8, v = new THREE.Vector3();
  let distance = 0;
  for (const p of RIM) {
    v.subVectors(p, target);
    distance = Math.max(distance, Math.abs(v.dot(right)) / limX - v.dot(fwd), Math.abs(v.dot(up)) / limY - v.dot(fwd));
  }
  return { azimuth, elevation, distance, fov, target };
}
export function orbitPose(out: Pose, fit: OverviewFit, azimuth: number, elevation: number, zoom: number) {
  const r = fit.distance * zoom, c = Math.cos(elevation);
  out.pos.set(
    fit.target.x - Math.sin(azimuth) * c * r,
    fit.target.y + Math.sin(elevation) * r,
    fit.target.z - Math.cos(azimuth) * c * r,
  );
  out.yaw = azimuth; out.pitch = -elevation; out.fov = fit.fov;
}

export function aim(out: Pose, x: number, y: number, z: number) {
  const dx = x - out.pos.x, dy = y - out.pos.y, dz = z - out.pos.z;
  out.yaw = Math.atan2(dx, dz); out.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}
/** Square on to the block from above the pitch, a little higher than the block. */
export function sectionPose(out: Pose, s: Section, aspect: number) {
  const w = wide(aspect), f = bowlFrame(s.tMid, 0), [cx, cy, cz] = sectionCentre(s);
  const depth = s.tier.rows * s.tier.tread, width = arcLength(s.t0, s.t1, rowD(s.tier, 0) + depth / 2);
  out.fov = lerp(48, 32, w);
  const ty = tanHalf(out.fov), elevation = (s.tier.id === 'upper' ? 11 : 27) * RAD;
  // Seen from here the block is about 0.8 of its depth tall; it may take up to 62% of the height.
  const distance = clamp(Math.max(width / (2 * ty * aspect * lerp(0.9, 0.36, w)), (depth * 0.8) / (2 * ty * 0.62)), 24, 70);
  const h = Math.cos(elevation) * distance;
  out.pos.set(cx - f.nx * h, cy + Math.sin(elevation) * distance, cz - f.nz * h);
  aim(out, cx, cy, cz);
}
export function seatViewPose(out: Pose, ref: SeatRef, aspect: number) {
  const [x, y, z] = seatEye(ref);
  out.pos.set(x, y, z); out.fov = lerp(75, 62, wide(aspect));
  aim(out, 0, 0, 0);
}

/** Height of the clear point above the pitch that every flight in or out of the bowl passes, over the roof's inner edge. */
const THROAT_Y = LINES.roof.yIn + 20;
/** Point over the pitch in front of a place in the stand, so seats are entered and left through open air, below the tier above. */
const gateOf = (p: THREE.Vector3, y: number) => {
  const k = clamp(1 - (outwardDistance(p.x, p.z) + 6) / Math.hypot(p.x, p.z), 0, 1);
  return new THREE.Vector3(p.x * k, y, p.z * k);
};
/**
 * Curve between two camera positions that stays over the pitch or above the rim.
 * `inner` says what the end inside the bowl looks at: a block across from it, or the pitch from a seat.
 */
export function flightPath(a: THREE.Vector3, b: THREE.Vector3, inner: 'section' | 'seat', innerYaw: number) {
  const pts = [a.clone()], inA = insideBowl(a), inB = insideBowl(b), overA = outwardDistance(a.x, a.z) <= 0, overB = outwardDistance(b.x, b.z) <= 0;
  if (inA && inB && overA !== overB) {
    // Between a block's view and a seat in it: straight along the line of sight, passing close over the chairs in front.
    const seat = overA ? b : a, view = overA ? a : b, near = new THREE.Vector3().subVectors(view, seat), l = near.length();
    near.multiplyScalar(Math.min(5, l * 0.4) / l).add(seat); near.y += 0.5;
    const curve = new THREE.CatmullRomCurve3([a.clone(), near, b.clone()], false, 'centripetal');
    curve.arcLengthDivisions = 160; curve.getLengths();
    return curve;
  }
  if (inA && outwardDistance(a.x, a.z) > 0) pts.push(gateOf(a, a.y + 3));
  if (inA !== inB) {
    const low = inA ? a : b, high = inA ? b : a;
    // Back away from the block, or straight up in front of the seat: either way the subject stays ahead of the lens.
    const throat = inner === 'seat' ? gateOf(low, THROAT_Y)
      : new THREE.Vector3(low.x - Math.sin(innerYaw) * 26, THROAT_Y, low.z - Math.cos(innerYaw) * 26);
    // Spiral round the bowl instead of crossing over it, so the view never flips.
    const h0 = Math.atan2(high.x, high.z), turn = shortest(h0, Math.atan2(throat.x, throat.z));
    const r0 = Math.hypot(high.x, high.z), r1 = Math.hypot(throat.x, throat.z);
    const ring = [0.36, 0.7].map((k) => {
      const h = h0 + turn * k, r = lerp(r0, r1, k);
      return new THREE.Vector3(Math.sin(h) * r, lerp(high.y, throat.y, k * k * 0.4 + k * 0.6), Math.cos(h) * r);
    });
    if (inA) pts.push(throat, ring[1], ring[0]); else pts.push(ring[0], ring[1], throat);
  }
  if (inB && outwardDistance(b.x, b.z) > 0) pts.push(gateOf(b, b.y + 3));
  pts.push(b.clone());
  const clean = pts.filter((p, i) => i === 0 || i === pts.length - 1 || (p.distanceTo(pts[i - 1]) > 3 && p.distanceTo(b) > 3));
  if (clean.length === 2) clean.splice(1, 0, new THREE.Vector3().lerpVectors(a, b, 0.5));
  const curve = new THREE.CatmullRomCurve3(clean, false, 'centripetal');
  curve.arcLengthDivisions = 160; curve.getLengths();
  return curve;
}
/** The point a pose looks at, near the middle height of the bowl. Aiming at it reproduces the pose's own angles exactly. */
export function focusOf(out: THREE.Vector3, p: Pose) {
  const down = -Math.sin(p.pitch), r = down > 0.05 ? clamp((p.pos.y - 10) / down, 30, 1200) : 60, c = Math.cos(p.pitch);
  return out.set(p.pos.x + Math.sin(p.yaw) * c * r, p.pos.y + Math.sin(p.pitch) * r, p.pos.z + Math.cos(p.yaw) * c * r);
}
export const sectionById = (id: number) => SECTION_BY_ID.get(id);

/** Slow in, slow out. */
export function ease(t: number) {
  const x = clamp(t, 0, 1), s = x * x * (3 - 2 * x);
  // Rounding can leave the last step a hair above 1, which curve lookups reject.
  return clamp(lerp(s, x * x * x * (x * (6 * x - 15) + 10), 0.6), 0, 1);
}
export const shortest = (from: number, to: number) => {
  const d = (to - from) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};
export type Kind = 'overview' | 'section' | 'seat';
/** Seconds, and the part of the flight in which the head turns: late when sitting down, early when standing up. */
export function flightTiming(from: Kind, to: Kind) {
  if (from === to) return { seconds: 1.5, turn: [0, 1] as const };
  const seat = from === 'seat' || to === 'seat', out = from === 'overview' || to === 'overview';
  const seconds = seat && out ? 2.6 : seat ? 2.1 : 1.6;
  return { seconds, turn: to === 'seat' ? [0.55, 1] as const : from === 'seat' ? [0, 0.45] as const : to === 'section' ? [0, 0.85] as const : [0.12, 1] as const };
}
