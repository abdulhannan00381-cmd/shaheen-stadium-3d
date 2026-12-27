'use client';
import { useMemo } from 'react';
import { FEE_RATE, MAX_SEATS, sectionInfo, seatPrice, rupees } from '@/lib/booking';
import { SECTIONS, type SeatRef, type Section } from '@/lib/stadium/spec';
import { useStadium } from '@/lib/store';

export const placeName = (s: Section) => `${s.standName} · ${s.tier.name}`;
/** What the buyer pays, booking fee included. */
export const payTotal = (seats: SeatRef[]) => { const n = seatsTotal(seats); return n + Math.round(n * FEE_RATE); };
export const seatsTotal = (seats: SeatRef[]) => seats.reduce((n, r) => n + seatPrice(r), 0);
export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
export const seatText = (r: SeatRef) => `Row ${r.row + 1}, seat ${r.seat + 1}`;

/** Free seats per section, less the ones booked in this browser. */
export function useFreeCounts() {
  const booked = useStadium((s) => s.booked);
  return useMemo(() => {
    const m = new Map(SECTIONS.map((s) => [s.id, sectionInfo(s).free]));
    booked.forEach((k) => { const id = Number(k.split(':')[0]); m.set(id, Math.max(0, (m.get(id) ?? 0) - 1)); });
    return m;
  }, [booked]);
}
export const availability = (s: Section, free: number) => (free ? `${plural(free, 'seat')} from ${rupees(sectionInfo(s).from)}` : 'Sold out');
export const limitNote = (n: number) => (n >= MAX_SEATS ? `${MAX_SEATS} of ${MAX_SEATS}. Adding another replaces the first.` : `${n} of ${MAX_SEATS} seats`);
