import { SECTIONS, SECTION_BY_ID, rowCounts, seatExists, type SeatRef, type Section } from './stadium/spec';

/** Demo inventory. Deterministic, so the 3D seats, the list and the checkout always agree. No backend. */
export const FIXTURE = {
  venue: 'Shaheen Stadium', city: 'Lahore', home: 'Lahore Falcons', away: 'Karachi Mariners', homeColor: '#2f7fe0', awayColor: '#e8485f',
  date: 'Saturday 20 March 2027', dateShort: 'Sat 20 March 2027', time: '19:45', competition: 'National Cup', gates: '18:15',
} as const;
export const MAX_SEATS = 6;
export const FEE_RATE = 0.08;

export function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
export const seatKey = (r: SeatRef) => `${r.section}:${r.row}:${r.seat}`;
export const rupees = (n: number) => 'Rs ' + n.toLocaleString('en-US');

const occupancy = (s: Section) => 0.2 + hash('o' + s.id) * 0.38;
/** Sold in the demo inventory: runs of neighbours plus a few singles. Local bookings are kept in the store. */
export function isSold(r: SeatRef) {
  const s = SECTION_BY_ID.get(r.section)!, o = occupancy(s);
  return hash(`${r.section}|${r.row}|${Math.floor((r.seat + r.row * 2) / 4)}`) < o * 0.8 || hash(seatKey(r)) < o * 0.16;
}
export function seatPrice(r: SeatRef) {
  const s = SECTION_BY_ID.get(r.section)!, long = s.stand === 'west' || s.stand === 'east';
  const k = long ? (s.index % 12) - 3 : s.index < 12 ? s.index - 9 : s.index - 21;
  const centre = 1 - Math.abs(k) / 7, base = { lower: 2600, club: 9500, upper: 1300 }[s.tier.id];
  const front = 1 - r.row / Math.max(1, s.tier.rows - 1);
  return Math.round(base * (long ? 1 : 0.84) * (0.82 + centre * 0.4) * (1 + front * 0.22) / 50) * 50;
}
export interface SectionInfo { free: number; total: number; from: number }
const infoCache = new Map<number, SectionInfo>();
export function sectionInfo(s: Section): SectionInfo {
  let i = infoCache.get(s.id);
  if (!i) {
    let free = 0, total = 0;
    rowCounts(s).forEach((n, row) => { for (let seat = 0; seat < n; seat++) if (seatExists(s, row, seat)) { total++; if (!isSold({ section: s.id, row, seat })) free++; } });
    i = { free, total, from: seatPrice({ section: s.id, row: s.tier.rows - 1, seat: 0 }) };
    infoCache.set(s.id, i);
  }
  return i;
}
export const rowLabel = (row: number) => String(row + 1);
export const seatLabel = (r: SeatRef) => `Row ${r.row + 1} · Seat ${r.seat + 1}`;
export const capacity = () => SECTIONS.reduce((n, s) => n + sectionInfo(s).total, 0);
