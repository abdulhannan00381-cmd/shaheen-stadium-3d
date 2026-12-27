// node scripts/check-spec.ts : numeric sanity checks on the shared geometry contract
import * as S from '../src/lib/stadium/spec.ts';
const near = (a: number, b: number, e = 0.02) => { if (Math.abs(a - b) > e) throw new Error(`${a} != ${b}`); };
const w = S.bowlPoint(0, 0, 0), n = S.bowlPoint(0.25, 0, 0); near(w[0], 0); near(w[2], -41); near(n[0], 59.5); near(n[2], 0);
let gap = 0, prev = S.bowlPoint(0, 0, 0); for (let i = 1; i <= 4000; i++) { const p = S.bowlPoint(i / 4000, 0, 0); gap = Math.max(gap, Math.hypot(p[0] - prev[0], p[2] - prev[2])); prev = p; }
let total = 0; for (const s of S.SECTIONS) S.rowCounts(s).forEach((c, r) => { for (let i = 0; i < c; i++) if (S.seatExists(s, r, i)) total++; });
let corner = 1e9; for (let i = 0; i < 2000; i++) { const p = S.bowlPoint(i / 2000, 0, 0); corner = Math.min(corner, Math.hypot(Math.abs(p[0]) - 52.5, Math.abs(p[2]) - 34)); }
console.log({ perimeter0: S.perimeter(0), perimeterRef: S.perimeter(22), maxStep: gap, seats: total, cornerClearance: corner, lowerBack: S.tierBack(S.TIERS.lower), clubBack: S.tierBack(S.TIERS.club), upperBack: S.tierBack(S.TIERS.upper), mid101: S.rowCounts(S.SECTIONS[0]).join(',') });
