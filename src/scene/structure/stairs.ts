import { SECTIONS_PER_TIER, TIER_LIST, aisleT, rowD, rowY, type Tier } from '@/lib/stadium/spec';
import { at, stationAt, type Parts, type Station } from './sweep';

const HALF = 0.55;
/** Clear of the tread below, which is sampled as chords and would otherwise flicker through. */
const LIFT = 0.02;
/** Row number plates: size, distance from the stair's side, columns in the atlas. */
const PLATE = { w: 0.2, h: 0.105, inset: 0.05, columns: 5 } as const;
/** Centre handrails: hoops over a few steps, with gaps to cross between them. */
const RAIL = { first: 1, every: 4, span: 2, top: 0.92, r: 0.021 } as const;

function handrails(parts: Parts, p: Station, T: Tier) {
  const b = parts.get('rail'), y = (r: number) => rowY(T, r) + LIFT, d = (r: number) => rowD(T, r) + 0.2;
  for (let r = RAIL.first; r + RAIL.span < T.rows; r += RAIL.every) {
    const e = r + RAIL.span, a0 = at(p, d(r), y(r)), b0 = at(p, d(e), y(e)), up = ([x, h, z]: typeof a0, by: number): typeof a0 => [x, h + by, z];
    b.bar(a0, up(a0, RAIL.top), RAIL.r, 6); b.bar(b0, up(b0, RAIL.top), RAIL.r, 6);
    b.bar(up(a0, RAIL.top), up(b0, RAIL.top), RAIL.r * 1.15, 6);
  }
}

/** Radial stairs on every aisle: each row gets its own level plus one half step up to the next. */
export function buildStairs(parts: Parts) {
  const b = parts.get('aisle'), marks = parts.get('marks');
  for (let i = 0; i < SECTIONS_PER_TIER; i++) {
    const p = stationAt(aisleT(i));
    for (const T of TIER_LIST) {
      if (T.id !== 'club') handrails(parts, p, T);
      for (let r = 0; r < T.rows; r++) {
        const d = rowD(T, r), y = rowY(T, r) + LIFT, mid = d + T.tread / 2, last = r === T.rows - 1;
        const half = last ? 0 : (rowY(T, r + 1) - rowY(T, r)) / 2, below = r ? (rowY(T, r) - rowY(T, r - 1)) / 2 : LIFT;
        b.box(p, -HALF, HALF, d - (r ? 0.01 : 0), last ? d + T.tread : mid, y - below, y, 'ptlr');
        if (!last) b.box(p, -HALF, HALF, mid, d + T.tread, y - LIFT, y + half, 'ptlr');
        // The number faces people coming up, at both sides. Seen from the pitch, s runs left to right.
        if (r === 0 || T.id === 'club') continue;
        const front = d - 0.014, y0 = y - below / 2 - PLATE.h / 2 + 0.005, y1 = y0 + PLATE.h, col = r % PLATE.columns, row = Math.floor(r / PLATE.columns), k = 1 / PLATE.columns;
        for (const s of [-HALF + PLATE.inset, HALF - PLATE.inset - PLATE.w])
          marks.decal(at(p, front, y0, s), at(p, front, y0, s + PLATE.w), at(p, front, y1, s + PLATE.w), at(p, front, y1, s), col * k, (row + 0.24) * k, (col + 1) * k, (row + 0.76) * k);
      }
    }
  }
}
