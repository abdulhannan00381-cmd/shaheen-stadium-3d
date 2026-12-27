import { LINES, SECTIONS_PER_TIER, TIERS, aisleT, rowD, rowY, tierBack, type Tier } from '@/lib/stadium/spec';
import { at, evenStations, railProfile, stationAt, type Parts, type Ring } from './sweep';

const LOUNGE_DEPTH = 3.6;

/**
 * Front guard. The rail sits just over the fascia so it stays under the sightline of row 1;
 * a full-height glass guard stands only at the foot of each aisle.
 */
function buildBalustrade(parts: Parts, ring: Ring, T: Tier, faceD: number, topY: number) {
  const rail = parts.get('rail'), glass = parts.get('glass'), d = (faceD + rowD(T, 0)) / 2, y = topY + 0.1, guard = rowY(T, 0) + 1.1;
  rail.sweep(ring, railProfile(d, y));
  for (const p of evenStations(2.4, d)) rail.box(p, -0.015, 0.015, d - 0.015, d + 0.015, topY, y, 'polr');
  for (let i = 0; i < SECTIONS_PER_TIER; i++) {
    const p = stationAt(aisleT(i));
    glass.box(p, -0.8, 0.8, d, d + 0.01, topY, guard, 'p');
    rail.bar(at(p, d, guard, -0.82), at(p, d, guard, 0.82), 0.025, 6);
    for (const s of [-0.82, 0.82]) rail.bar(at(p, d, topY, s), at(p, d, guard, s), 0.02, 6);
  }
}

export function buildFascias(parts: Parts, ring: Ring) {
  const fascia = parts.get('fascia'), conc = parts.get('concrete'), steel = parts.get('steel'), int = parts.get('interior'), glass = parts.get('glass');
  const { wall, clubFascia: c, upperFascia: u, lounge: l, rim, facade } = LINES;
  const { lower, club, upper } = TIERS;

  // Pitch-side wall, taken below ground so no light shows under it.
  fascia.sweep(ring, [[wall.d, -0.3], [wall.d, wall.y]]);
  conc.sweep(ring, [[wall.d, wall.y], [lower.d0, wall.y], [lower.d0, lower.y0]]);

  // Each fascia: soffit, clean pitch face for the ribbon board, coping, back down to the first row.
  fascia.sweep(ring, [[tierBack(lower).d, c.y0], [c.d, c.y0], [c.d, c.y1]]);
  conc.sweep(ring, [[c.d, c.y1], [club.d0, c.y1], [club.d0, club.y0]]);
  fascia.sweep(ring, [[l.d, u.y0], [u.d, u.y0], [u.d, u.y1]]);
  conc.sweep(ring, [[u.d, u.y1], [upper.d0, u.y1], [upper.d0, upper.y0]]);
  buildBalustrade(parts, ring, club, c.d, c.y1);
  buildBalustrade(parts, ring, upper, u.d, u.y1);

  // Lounge: a real room behind the glass, so the glazing has depth.
  const back = tierBack(club), room = l.d + LOUNGE_DEPTH;
  conc.sweep(ring, [[back.d, back.y], [back.d, l.y0], [l.d, l.y0]]);
  int.sweep(ring, [[l.d, l.y0], [room, l.y0], [room, l.y1], [l.d, l.y1]]);
  glass.sweep(ring, [[l.d, l.y0], [l.d, l.y1]]);
  const sill = 0.12, trim = 0.06;
  for (const y of [l.y0, l.y1 - sill]) steel.sweep(ring, [[l.d, y], [l.d - trim, y], [l.d - trim, y + sill], [l.d, y + sill]]);
  for (const p of evenStations(4.8, l.d)) steel.box(p, -0.035, 0.035, l.d - trim * 1.5, l.d, l.y0, l.y1, 'plr');
  // Service cores on the aisle lines break the glow into bays.
  for (let i = 0; i < SECTIONS_PER_TIER; i++) fascia.box(stationAt(aisleT(i)), -0.9, 0.9, l.d + 0.05, room, l.y0, l.y1, 'plr');

  // Rim: closes the bowl behind the last row and laps over the facade head.
  const lap = facade.d + 0.5, head = facade.y1 - 0.4;
  steel.sweep(ring, [[rim.d, tierBack(upper).y], [rim.d, rim.y], [lap, rim.y], [lap, head], [facade.d - 0.6, head]]);
}
