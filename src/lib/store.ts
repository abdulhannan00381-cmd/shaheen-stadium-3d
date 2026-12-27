import { create } from 'zustand';
import { SECTION_BY_ID, seatExists, type SeatRef } from './stadium/spec';
import { MAX_SEATS, isSold, seatKey } from './booking';

export type View = 'overview' | 'section' | 'seat';
export type Quality = 'low' | 'medium' | 'high';

interface State {
  /** false until the scene has drawn its first frame */ ready: boolean;
  view: View;
  /** true while the camera is flying */ moving: boolean;
  hovered: number | null; section: number | null; hoverSeat: SeatRef | null;
  seats: SeatRef[]; booked: Set<string>;
  /** picks that were dropped because another section was opened */ released: { count: number; section: number } | null;
  quality: Quality; /** set when the user picks a quality, which stops automatic changes */ qualityLocked: boolean;
  reducedMotion: boolean; checkout: boolean; listOpen: boolean;
  set: (p: Partial<Omit<State, 'set'>>) => void;
  openSection: (id: number) => void;
  toggleSeat: (r: SeatRef) => void;
  seeView: (r?: SeatRef) => void;
  back: () => void;
  /** Saves the picked seats. Returns the ones another tab booked first; nothing is saved if there are any. */ book: () => SeatRef[];
}
/** Keeps the first name of the project, so bookings saved before the rename are still found. */
export const BOOKED_KEY = 'arden-park-booked-v1';
/** Saved bookings can be edited or damaged outside this app, so anything that is not a real seat is dropped. */
export function parseBooked(json: string | null): Set<string> {
  let list: unknown;
  try { list = JSON.parse(json || '[]'); } catch { return new Set(); }
  return new Set((Array.isArray(list) ? list : []).filter((k): k is string => {
    const m = typeof k === 'string' ? /^(\d{3}):(\d{1,3}):(\d{1,3})$/.exec(k) : null, s = m && SECTION_BY_ID.get(+m[1]);
    return !!s && +m[2] < s.tier.rows && seatExists(s, +m[2], +m[3]);
  }));
}
export const loadBooked = () => { try { return parseBooked(localStorage.getItem(BOOKED_KEY)); } catch { return new Set<string>(); } };

export const useStadium = create<State>((set, get) => ({
  ready: false, view: 'overview', moving: true, hovered: null, section: null, hoverSeat: null,
  seats: [], booked: new Set(), released: null, quality: 'medium', qualityLocked: false, reducedMotion: false, checkout: false, listOpen: false,
  set: (p) => set(p),
  openSection: (id) => set((s) => {
    const keep = !s.seats.length || s.seats[0].section === id;
    return { section: id, view: 'section', hovered: null, hoverSeat: null, listOpen: false, seats: keep ? s.seats : [], released: keep ? null : { count: s.seats.length, section: s.seats[0].section } };
  }),
  toggleSeat: (r) => {
    const { seats, booked } = get(), k = seatKey(r);
    if (isSold(r) || booked.has(k)) return;
    set({ released: null, seats: seats.some((x) => seatKey(x) === k) ? seats.filter((x) => seatKey(x) !== k) : [...seats, r].slice(-MAX_SEATS) });
  },
  seeView: (r) => { if (r) get().toggleSeat(r); if (get().seats.length) set({ view: 'seat', hoverSeat: null }); },
  back: () => {
    const s = get();
    if (s.checkout) return set({ checkout: false });
    if (s.listOpen) return set({ listOpen: false });
    if (s.view === 'seat') set({ view: 'section' });
    else if (s.view === 'section') set({ view: 'overview', hoverSeat: null, released: null, hovered: s.section }); // stays lit, so it is easy to find again
  },
  book: () => {
    // Another tab may have booked since this one read the list.
    const { seats } = get(), booked = new Set([...get().booked, ...loadBooked()]), lost = seats.filter((r) => booked.has(seatKey(r)));
    if (lost.length) { set({ booked }); return lost; }
    seats.forEach((r) => booked.add(seatKey(r)));
    try { localStorage.setItem(BOOKED_KEY, JSON.stringify([...booked])); } catch { /* storage may be blocked; the booking still shows this session */ }
    set({ booked });
    return [];
  },
}));
/** Free = exists in the demo inventory and is not sold or booked in this browser. */
export const isTaken = (r: SeatRef, booked: Set<string>) => isSold(r) || booked.has(seatKey(r));
