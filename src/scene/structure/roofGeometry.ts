import { LINES, SECTIONS_PER_TIER, aisleT, type Vec3 } from '@/lib/stadium/spec';
import { ROOF_RING_D, ROOF_RING_DEPTH, ROOF_THICKNESS, roofTop } from './constants';
import { at, stationAt, type Parts, type Ring } from './sweep';

const under = (d: number) => roofTop(d) - ROOF_THICKNESS;
const PANELS = 9;

export function buildRoof(parts: Parts, ring: Ring) {
  const skin = parts.get('roofSkin'), steel = parts.get('steel');
  const { dIn, dOut } = LINES.roof;
  skin.sweep(ring, [[dIn, roofTop(dIn)], [dOut, roofTop(dOut)]]);
  skin.sweep(ring, [[dOut, under(dOut)], [dIn, under(dIn)]]);
  // Edge beams, closed boxes that hide the skin's cut ends.
  for (const [d0, d1, drop] of [[dIn - 0.25, dIn + 0.35, 1], [dOut - 0.3, dOut + 0.2, 0.7]]) {
    const y1 = roofTop((d0 + d1) / 2) + 0.15, y0 = y1 - drop - 0.15;
    steel.sweep(ring, [[d0, y0], [d0, y1], [d1, y1], [d1, y0], [d0, y0]]);
  }
  for (const d of ROOF_RING_D) {
    const y = under(d), w = 0.14;
    steel.sweep(ring, [[d + w, y], [d + w, y - ROOF_RING_DEPTH], [d - w, y - ROOF_RING_DEPTH], [d - w, y]].reverse() as [number, number][]);
  }
  const d0 = dIn + 0.4, d1 = dOut - 1.2;
  for (let i = 0; i < SECTIONS_PER_TIER; i++) {
    const p = stationAt(aisleT(i)), mid = stationAt(aisleT(i + 0.5));
    // Bottom chord is deepest two thirds of the way out, where the cantilever carries most.
    const chord = (k: number): Vec3 => { const d = d0 + ((d1 - d0) * k) / PANELS; return at(p, d, under(d) - 0.6 - 1.9 * Math.sin((Math.min(1, k / PANELS / 0.67) * Math.PI) / 2)); };
    const head = (k: number): Vec3 => { const d = d0 + ((d1 - d0) * k) / PANELS; return at(p, d, under(d) - 0.1); };
    steel.beam(head(0), head(PANELS), 0.24, 0.2);
    for (let k = 0; k < PANELS; k++) {
      steel.beam(chord(k), chord(k + 1), 0.2);
      steel.beam(head(k), chord(k), 0.1);
      steel.beam(k % 2 ? chord(k) : head(k), k % 2 ? head(k + 1) : chord(k + 1), 0.1);
    }
    steel.beam(head(PANELS), chord(PANELS), 0.14);
    steel.beam(at(mid, d0, under(d0) - 0.08), at(mid, d1, under(d1) - 0.08), 0.16);
    // Props down to the rim carry the canopy over the open slot behind the last row.
    const dp = LINES.rim.d + 1.4;
    steel.beam(at(p, dp, LINES.rim.y - 0.1), at(p, dp, under(dp)), 0.36);
    steel.beam(at(p, dp, LINES.rim.y - 0.1), at(p, dp - 5, under(dp - 5) - 0.2), 0.18);
  }
}
