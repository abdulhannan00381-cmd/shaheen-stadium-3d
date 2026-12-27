import { LINES, SECTIONS, TIERS, TIER_LIST, rowD, rowY, tierBack, type Section, type Tier, type Vec3 } from '@/lib/stadium/spec';
import { at, halfSpan, stationAt, type Gap, type Parts, type Ring } from './sweep';

/** Stairway opening of a section, as an exact range of t, so its edges are straight radial lines. */
export function vomitoryGap(s: Section): Gap {
  const v = s.tier.vomitory!, dt = halfSpan(s.tMid, v.width / 2, rowD(s.tier, (v.from + v.to + 1) / 2));
  return [s.tMid - dt, s.tMid + dt];
}
export const vomitorySections = SECTIONS.filter((s) => s.tier.vomitory);

const PARAPET = 0.45, RAIL = 0.95, THICK = 0.12, HEADROOM = 2.3, LINTEL = 0.25, TUNNEL = 2.6;

function buildVomitory(parts: Parts, s: Section) {
  const T = s.tier, { from, to } = T.vomitory!, [tl, tr] = vomitoryGap(s);
  const conc = parts.get('concrete'), int = parts.get('stairwell'), rail = parts.get('rail');
  const L = stationAt(tl), R = stationAt(tr), M = stationAt(s.tMid);
  const d0 = rowD(T, from), d1 = rowD(T, to + 1), y0 = rowY(T, from), y1 = rowY(T, to + 1);
  // Set below the back lip so the doorway has standing height; it lands within a step of the row in front.
  const floor = y1 - HEADROOM, front = rowY(T, from - 1), end = d1 + TUNNEL, top = y1 - LINTEL;
  const pitch: Vec3 = [-M.nx, 0, -M.nz], out: Vec3 = [M.nx, 0, M.nz], up: Vec3 = [0, 1, 0], down: Vec3 = [0, -1, 0];

  int.face(at(L, d0, floor), at(R, d0, floor), at(R, end, floor), at(L, end, floor), up);
  int.face(at(L, d1, top), at(R, d1, top), at(R, end, top), at(L, end, top), down);
  int.face(at(L, end, floor), at(R, end, floor), at(R, end, top), at(L, end, top), pitch);
  conc.face(at(L, d0, floor), at(R, d0, floor), at(R, d0, front), at(L, d0, front), floor > front ? pitch : out);

  // Light fitting across the head of the stairway, the one bright thing in it.
  parts.get('strip').face(at(L, d1 - 0.04, top - 0.5), at(R, d1 - 0.04, top - 0.5), at(R, d1 - 0.04, top), at(L, d1 - 0.04, top), pitch);

  // Back parapet: the wall over the doorway, carried up above the row behind.
  const cap = y1 + PARAPET;
  conc.face(at(L, d1, top), at(R, d1, top), at(R, d1, cap), at(L, d1, cap), pitch);
  conc.face(at(L, d1, cap, -THICK), at(R, d1, cap, THICK), at(R, d1 + THICK, cap, THICK), at(L, d1 + THICK, cap, -THICK), up);
  conc.face(at(L, d1 + THICK, y1, -THICK), at(R, d1 + THICK, y1, THICK), at(R, d1 + THICK, cap, THICK), at(L, d1 + THICK, cap, -THICK), out);
  rail.bar(at(L, d1 + THICK / 2, y1 + RAIL, -THICK / 2), at(R, d1 + THICK / 2, y1 + RAIL, THICK / 2), 0.025, 6);

  for (const [p, sign] of [[L, -1], [R, 1]] as const) {
    const inward: Vec3 = [M.nz * sign, 0, -M.nx * sign], away: Vec3 = [-inward[0], 0, -inward[2]], o = sign * THICK;
    int.face(at(p, d0, floor), at(p, d1, floor), at(p, d1, y1), at(p, d0, y0), inward);
    int.face(at(p, d1, floor), at(p, end, floor), at(p, end, top), at(p, d1, top), inward);
    // The parapet top follows the rake; its outer face runs down behind the treads.
    conc.face(at(p, d0, y0), at(p, d1, y1), at(p, d1, cap), at(p, d0, y0 + PARAPET), inward);
    conc.face(at(p, d0, y0 - 0.6, o), at(p, d1 + THICK, y1 - 0.6, o), at(p, d1 + THICK, cap, o), at(p, d0, y0 + PARAPET, o), away);
    conc.face(at(p, d0, y0 + PARAPET), at(p, d1, cap), at(p, d1, cap, o), at(p, d0, y0 + PARAPET, o), up);
    conc.face(at(p, d0, Math.min(floor, front)), at(p, d0, Math.min(floor, front), o), at(p, d0, y0 + PARAPET, o), at(p, d0, y0 + PARAPET), pitch);
    rail.bar(at(p, d0 + 0.04, y0 + RAIL, o / 2), at(p, d1 + THICK / 2, y1 + RAIL, o / 2), 0.025, 6);
    for (const k of [0, 0.5, 1]) {
      const d = d0 + 0.04 + (d1 - d0) * k, y = y0 + (y1 - y0) * k;
      rail.bar(at(p, d, y + PARAPET - 0.02, o / 2), at(p, d, y + RAIL, o / 2), 0.02, 6);
    }
  }
}

function buildTier(parts: Parts, ring: Ring, T: Tier) {
  const conc = parts.get(T.id === 'club' ? 'clubFloor' : 'terrace'), v = T.vomitory;
  const gaps = v ? vomitorySections.filter((s) => s.tier === T).map(vomitoryGap) : [];
  for (let r = 0; r < T.rows; r++) {
    const d = rowD(T, r), y = rowY(T, r);
    // The riser behind the last removed row is open too: it is the doorway.
    if (r > 0) conc.sweep(ring, [[d, rowY(T, r - 1)], [d, y]], v && r >= v.from && r <= v.to + 1 ? gaps : []);
    conc.sweep(ring, [[d, y], [d + T.tread, y]], v && r >= v.from && r <= v.to ? gaps : []);
  }
}

export function buildTerraces(parts: Parts, ring: Ring) {
  TIER_LIST.forEach((T) => buildTier(parts, ring, T));
  vomitorySections.forEach((s) => buildVomitory(parts, s));
  const lower = tierBack(TIERS.lower), upper = tierBack(TIERS.upper), { rim, clubFascia } = LINES;
  parts.get('fascia').sweep(ring, [[lower.d, lower.y], [lower.d, clubFascia.y0]]);
  parts.get('concrete').sweep(ring, [[upper.d, upper.y], [rim.d, upper.y]]);
}
