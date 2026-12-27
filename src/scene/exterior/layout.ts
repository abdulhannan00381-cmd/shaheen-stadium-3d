import { SITE, perimeter, walk } from '@/lib/stadium/spec';
import type { Station } from '../structure/sweep';

/** Laps are measured on one curve through the plaza: 0 west, .25 north, .5 east, .75 south. The ground shader uses the same measure. */
export const LAP_D = 84, LAP = perimeter(LAP_D);
export function lapStation(lap: number): Station {
  const f = walk(0, lap * LAP, LAP_D);
  return { x: f.x - f.nx * LAP_D, z: f.z - f.nz * LAP_D, nx: f.nx, nz: f.nz };
}
/** The four entrances, as t and as laps: the middle of every side. */
export const ENTRANCE_T = [0, 0.25, 0.5, 0.75];

/** Paths of the people: from the edge of the road to the doors, as offsets from the bowl. */
export const WALK_END = 124, DOORS = 58;

/** Traffic lanes, as offsets from the bowl. */
export const LANES = 4, LANE_W = (SITE.roadOut - SITE.roadIn) / LANES;
