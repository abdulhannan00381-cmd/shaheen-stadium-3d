import { LINES } from '@/lib/stadium/spec';
import type { Gap, Parts, Ring } from './sweep';

/** Openings the ring needs as exact edges: none here, the outer skin has its own ring (see exterior/facadeGeometry.ts). */
export const ENTRANCES: Gap[] = [];

/** Closes the drum behind the outer skin, so no light passes between the stands and the facade. */
export function buildFacade(parts: Parts, ring: Ring) {
  const d = LINES.facade.d - 1;
  parts.get('fascia').sweep(ring, [[d, LINES.facade.y1 - 0.4], [d, 6.8]]);
}
