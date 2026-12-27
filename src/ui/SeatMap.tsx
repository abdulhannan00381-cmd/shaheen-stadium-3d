'use client';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { seatKey, seatPrice, rupees } from '@/lib/booking';
import { rowCounts, seatExists, type SeatRef, type Section } from '@/lib/stadium/spec';
import { isTaken, useStadium } from '@/lib/store';
import { seatText } from './lib';

interface Cell { ref: SeatRef; key: string; exists: boolean; taken: boolean; price: number; /** seats from the middle of the block */ at: number }

/** One row. `picked` and `active` are strings so that only the rows that change render again. */
const Row = memo(function Row({ cells, picked, active }: { cells: Cell[]; picked: string; active: string }) {
  const chosen = picked.split(',');
  return (
    <div role="row" className="sm-row">
      <span role="rowheader" className="sm-label" aria-label={`Row ${cells[0].ref.row + 1}`}>{cells[0].ref.row + 1}</span>
      <span role="presentation" className="sm-seats">
        {cells.map((c) => c.exists ? (
          <span role="gridcell" key={c.key}>
            <button
              type="button" className="sm-seat" data-key={c.key} disabled={c.taken} tabIndex={c.key === active ? 0 : -1} aria-pressed={c.taken ? undefined : chosen.includes(c.key)}
              aria-label={`${seatText(c.ref)}, ${c.taken ? 'sold' : rupees(c.price)}`}
            />
          </span>
        ) : <span key={c.key} role="presentation" className="sm-gap" />)}
      </span>
    </div>
  );
});

/** Flat map of the block as seen from the pitch, front row at the bottom. The keyboard and screen-reader way to choose seats. */
export function SeatMap({ section, onClose }: { section: Section; onClose?: () => void }) {
  const booked = useStadium((s) => s.booked), seats = useStadium((s) => s.seats), hover = useStadium((s) => s.hoverSeat);
  const grid = useRef<HTMLDivElement>(null);
  const rows = useMemo(() => rowCounts(section).map((n, row) => Array.from({ length: n }, (_, seat): Cell => {
    const ref = { section: section.id, row, seat };
    return { ref, key: seatKey(ref), exists: seatExists(section, row, seat), taken: isTaken(ref, booked), price: seatPrice(ref), at: seat - (n - 1) / 2 };
  })), [section, booked]);
  const free = useMemo(() => new Map(rows.flat().filter((c) => c.exists && !c.taken).map((c) => [c.key, c])), [rows]);
  const [wanted, setActive] = useState('');
  // The keyboard starts where the map opens: the free seat nearest the middle of the front row.
  const middle = useMemo(() => { for (const row of rows) { const open = row.filter((c) => free.has(c.key)); if (open.length) return open.reduce((a, b) => (Math.abs(b.at) < Math.abs(a.at) ? b : a)).key; } return ''; }, [rows, free]);
  const active = free.has(wanted) ? wanted : middle;

  // Open on the middle of the front row, where the block is easiest to read.
  useEffect(() => { const g = grid.current; if (g) { g.scrollTop = g.scrollHeight; g.scrollLeft = (g.scrollWidth - g.clientWidth) / 2; } }, [section]);
  const opened = !!onClose;
  useEffect(() => { if (opened) grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true }); }, [opened, section]);

  const cellOf = useCallback((t: EventTarget) => (t instanceof HTMLElement && t.dataset.key ? free.get(t.dataset.key) : undefined), [free]);
  const point = (c: Cell | undefined) => { if (c) useStadium.getState().set({ hoverSeat: c.ref }); };
  function onKeyDown(e: KeyboardEvent) {
    const c = cellOf(e.target);
    if (!c) return;
    const open = (r: number) => rows[r].filter((x) => free.has(x.key)), here = open(c.ref.row), i = here.indexOf(c);
    let next: Cell | undefined;
    if (e.key === 'ArrowLeft') next = here[i - 1];
    else if (e.key === 'ArrowRight') next = here[i + 1];
    else if (e.key === 'Home') next = here[0];
    else if (e.key === 'End') next = here[here.length - 1];
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const step = e.key === 'ArrowUp' ? 1 : -1;
      for (let r = c.ref.row + step; r >= 0 && r < rows.length && !next; r += step)
        next = open(r).reduce<Cell | undefined>((best, x) => (!best || Math.abs(x.at - c.at) < Math.abs(best.at - c.at) ? x : best), undefined);
    } else return;
    e.preventDefault();
    if (next) grid.current?.querySelector<HTMLElement>(`[data-key="${next.key}"]`)?.focus();
  }
  const shown = hover?.section === section.id ? hover : null;
  return (
    <section className="seatmap" aria-label={`Seat map, section ${section.id}`}>
      <header>
        <h2>Seat map</h2>
        <p>{shown ? <><b>Row {shown.row + 1} · Seat {shown.seat + 1}</b> {rupees(seatPrice(shown))}</> : 'Choose up to six seats'}</p>
        {onClose && <button type="button" className="text-btn" onClick={onClose}>Close</button>}
      </header>
      <div
        ref={grid} className="sm-grid" role="grid" aria-label="Seats, back row first" onKeyDown={onKeyDown}
        onClick={(e) => { const c = cellOf(e.target); if (c) useStadium.getState().toggleSeat(c.ref); }}
        onFocus={(e) => { const c = cellOf(e.target); if (c) { setActive(c.key); point(c); } }}
        onPointerOver={(e) => point(cellOf(e.target))} onPointerLeave={() => useStadium.getState().set({ hoverSeat: null })}
      >
        <div role="rowgroup" className="sm-rows">
        {[...rows].reverse().map((cells) => {
          const prefix = `${section.id}:${cells[0].ref.row}:`;
          return <Row key={prefix} cells={cells} picked={seats.map(seatKey).filter((k) => k.startsWith(prefix)).join()} active={active.startsWith(prefix) ? active : ''} />;
        })}
        </div>
      </div>
      <footer aria-hidden="true"><span><i className="k-free" />Free</span><span><i className="k-picked" />Selected</span><span><i className="k-sold" />Sold</span><span className="to-pitch">Pitch below</span></footer>
    </section>
  );
}
