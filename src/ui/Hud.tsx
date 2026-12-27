'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { FEE_RATE, FIXTURE, seatLabel, seatPrice, sectionInfo, rupees } from '@/lib/booking';
import { SECTIONS, SECTION_BY_ID, type Section } from '@/lib/stadium/spec';
import { useStadium, type Quality } from '@/lib/store';
import { LABEL } from '@/scene/camera/anchor';
import { SeatMap } from './SeatMap';
import { availability, limitNote, placeName, payTotal, plural, seatText, useFreeCounts } from './lib';

const LOWEST = Math.min(...SECTIONS.map((s) => sectionInfo(s).from));
const store = useStadium.getState;
const byId = (id: number | null) => (id === null ? undefined : SECTION_BY_ID.get(id));

export function TopBar() {
  return (
    <header className="top">
      <h1><span className="disp">{FIXTURE.venue}</span><span className="bar" aria-hidden="true" />Tickets</h1>
      <div className="fixture">
        <p><i style={{ background: FIXTURE.homeColor }} />{FIXTURE.home} <span>v</span> <i style={{ background: FIXTURE.awayColor }} />{FIXTURE.away}</p>
        <p>{FIXTURE.date} · {FIXTURE.time} · {FIXTURE.city}</p>
      </div>
    </header>
  );
}

/** Floats over the hovered section. The camera rig writes its transform and opacity; React only fills in the text. */
export function HoverLabel() {
  const ref = useRef<HTMLDivElement>(null), hovered = useStadium((s) => s.hovered), free = useFreeCounts();
  const [shown, setShown] = useState<Section | undefined>();
  useEffect(() => { LABEL.el = ref.current; return () => { LABEL.el = null; }; }, []);
  // The last text stays while the label fades out.
  if (hovered !== null && hovered !== shown?.id) setShown(byId(hovered));
  return (
    <div ref={ref} className="hover-label" aria-hidden="true">
      {shown && <div><b className="disp">{shown.id}</b><span className="caps">{placeName(shown)}</span><span>{availability(shown, free.get(shown.id) ?? 0)}</span><i /></div>}
    </div>
  );
}

const REST_MS = 140, REST_FRAMES = 6; // both must pass: on a slow machine 140 ms can be the gap between two moves
/**
 * The section the bar and its button describe. It changes only once the pointer has rested on another section, so
 * crossing the bowl on the way to the button does not change what the button opens.
 */
function usePreview() {
  const hovered = useStadium((s) => s.hovered), section = useStadium((s) => s.section), view = useStadium((s) => s.view), [kept, setKept] = useState<number | null>(null);
  if (view !== 'overview' && section !== null && kept !== section) setKept(section);
  else if (kept === null && hovered !== null) setKept(hovered);
  useEffect(() => {
    if (hovered === null || hovered === kept) return;
    let since = performance.now(), frames = 0, id = 0;
    const tick = () => { if (++frames >= REST_FRAMES && performance.now() - since >= REST_MS) setKept(hovered); else id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    const onMove = () => { since = performance.now(); frames = 0; };
    window.addEventListener('pointermove', onMove);
    return () => { cancelAnimationFrame(id); window.removeEventListener('pointermove', onMove); };
  }, [hovered, kept]);
  return kept ?? section;
}

function QualityMenu() {
  const quality = useStadium((s) => s.quality), locked = useStadium((s) => s.qualityLocked);
  return (
    <label className="quality">Quality
      <select
        value={locked ? quality : 'auto'}
        onChange={(e) => { const v = e.target.value; store().set(v === 'auto' ? { quality: 'medium', qualityLocked: false } : { quality: v as Quality, qualityLocked: true }); }}
      >
        <option value="auto">Auto</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
      </select>
    </label>
  );
}

function Identity({ plan, preview }: { plan: boolean; preview: number | null }) {
  const view = useStadium((s) => s.view), section = useStadium((s) => s.section), seats = useStadium((s) => s.seats), free = useFreeCounts();
  const heading = useRef<HTMLHeadingElement>(null), first = useRef(true);
  const s = byId(view === 'overview' ? preview : section);
  // Changing view removes the control that had focus; the keyboard carries on from the new heading.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [view]);

  let title: ReactNode = 'Choose a section', line: ReactNode = `${SECTIONS.length} sections, seats from ${rupees(LOWEST)}`;
  if (s) {
    const club = s.tier.id === 'club' && view === 'section' ? ' · Wide leather seats, lounge access' : '';
    title = placeName(s); line = availability(s, free.get(s.id) ?? 0) + club;
    if (view === 'overview' && seats.length) line += ` · ${plural(seats.length, 'seat')} selected in ${seats[0].section}`;
    if (view !== 'overview' && seats.length) { title = seats.length === 1 ? seatLabel(seats[0]) : `${seats.length} seats selected`; line = `${placeName(s)} · incl. ${FEE_RATE * 100}% fee`; }
  }
  return (
    <div className="identity">
      {view !== 'overview' && (
        <button type="button" className="back" aria-label={`Back to ${view === 'seat' ? `section ${section}` : 'all sections'}`} onClick={() => store().back()}><BackIcon />Back<kbd aria-hidden="true">Esc</kbd></button>
      )}
      <motion.div key={view} className="id-text" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: 'easeOut' }}>
        {s && <b className="disp number" aria-hidden="true">{s.id}</b>}
        <div>
          <h2 ref={heading} tabIndex={-1}>{s && <span className="sr-only">Section {s.id}. </span>}{title}</h2>
          <p>{line}</p>
          {view === 'overview' && !s && !plan && <p className="touch-hint">Tap a section to preview it</p>}
        </div>
      </motion.div>
    </div>
  );
}

const releasedText = (r: { count: number; section: number }) => `Your ${plural(r.count, 'seat')} in ${r.section} ${r.count > 1 ? 'were' : 'was'} cleared`;
function SectionHint() {
  const seat = useStadium((s) => s.hoverSeat), released = useStadium((s) => s.released);
  return <p className="hint">{seat ? <>{seatLabel(seat)} <b>{rupees(seatPrice(seat))}</b></> : released ? releasedText(released) : <><i className="dot" />Choose a free seat</>}</p>;
}

/** Keeps the price of the seat under the pointer in view while more seats are added. */
function SelectionHint({ count }: { count: number }) {
  const seat = useStadium((s) => s.hoverSeat);
  return <p className="hint">{seat ? <>{seatLabel(seat)} <b>{rupees(seatPrice(seat))}</b></> : limitNote(count)}</p>;
}

function Actions({ plan, preview, mapOpen, onMap }: { plan: boolean; preview: number | null; mapOpen: boolean; onMap: () => void }) {
  const view = useStadium((s) => s.view), seats = useStadium((s) => s.seats), free = useFreeCounts();
  const total = rupees(payTotal(seats)), target = byId(preview), last = seats[seats.length - 1];
  const buy = () => store().set({ checkout: true });
  return (
    <div className="actions-bar">
      {(view === 'overview' || (view === 'section' && !seats.length)) && <button type="button" className="text-btn" aria-haspopup="dialog" onClick={() => store().set({ listOpen: true })}><ListIcon />Section list</button>}
      {!plan && view === 'overview' && <QualityMenu />}
      {view === 'overview' && target && !!free.get(target.id) && (
        <button type="button" className="cta" onClick={() => store().openSection(target.id)}>See the seats <span>{rupees(sectionInfo(target).from)}</span></button>
      )}
      {view === 'section' && (
        <>
          {!plan && <button type="button" className="text-btn map-toggle" aria-expanded={mapOpen} onClick={onMap}>Seat map</button>}
          {!seats.length && <SectionHint />}
          {!!seats.length && (
            <>
              <SelectionHint count={seats.length} />
              <button type="button" className="text-btn" onClick={() => store().set({ seats: [] })}>Clear</button>
              {plan
                ? <button type="button" className="cta" onClick={buy}>{seats.length > 1 ? `Buy ${seats.length} seats` : 'Buy this seat'} <span>{total}</span></button>
                : <><button type="button" className="text-btn" onClick={buy}>Buy now</button><button type="button" className="cta" onClick={() => store().seeView()}>See the view <span>{total}</span></button></>}
            </>
          )}
        </>
      )}
      {view === 'seat' && last && (
        <>
          <p className="hint">View from {seatText(last).toLowerCase()}</p>
          {seats.length > 1 && <button type="button" className="text-btn" onClick={() => store().set({ seats: [last, ...seats.slice(0, -1)] })}>Next seat’s view</button>}
          <button type="button" className="cta" onClick={buy}>{seats.length > 1 ? `Buy ${seats.length} seats` : 'Buy this seat'} <span>{total}</span></button>
        </>
      )}
    </div>
  );
}
const BackIcon = () => <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M14 8H3M7.500 3.500 3 8l4.500 4.500" fill="none" stroke="currentColor" strokeWidth="2" /></svg>;
const ListIcon = () => <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true"><path d="M1 3h12M1 7h12M1 11h12" stroke="currentColor" strokeWidth="1.6" /></svg>;

function Announcer() {
  const view = useStadium((s) => s.view), section = useStadium((s) => s.section), seats = useStadium((s) => s.seats), released = useStadium((s) => s.released), free = useFreeCounts();
  const s = byId(section), last = seats[seats.length - 1];
  let text = 'All sections. Open the section list to choose one.';
  if (view === 'section' && s) text = seats.length ? `${plural(seats.length, 'seat')} selected: ${seats.map(seatText).join('; ')}. Total ${rupees(payTotal(seats))} with the booking fee.` : `Section ${s.id}, ${placeName(s)}. ${availability(s, free.get(s.id) ?? 0)}. Open the seat map to choose seats.${released ? ` ${releasedText(released)}.` : ''}`;
  if (view === 'seat' && last) text = `View from section ${last.section}, ${seatText(last)}. Arrow keys look around.`;
  return <p className="sr-only" aria-live="polite">{text}</p>;
}

export function Hud({ plan }: { plan: boolean }) {
  const view = useStadium((s) => s.view), section = byId(useStadium((s) => s.section)), empty = useStadium((s) => !s.seats.length);
  const [map, setMap] = useState(false), preview = usePreview(), hud = useRef<HTMLDivElement>(null), bar = useRef<HTMLElement>(null);
  // The seat map ends where the bar begins, however many lines the bar needs.
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const watch = new ResizeObserver(() => hud.current?.style.setProperty('--bar', `${el.offsetHeight}px`));
    watch.observe(el, { box: 'border-box' });
    return () => watch.disconnect();
  }, []);
  const mapOpen = view === 'section' && (map || plan), closable = mapOpen && !plan;
  const closeMap = () => { setMap(false); document.querySelector<HTMLElement>('.map-toggle')?.focus({ preventScroll: true }); };
  useEffect(() => { if (view === 'seat' && empty) store().set({ view: 'section' }); }, [view, empty]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = store();
      if (e.key === 'Escape' && !e.defaultPrevented && !s.checkout && !s.listOpen) { if (closable) closeMap(); else s.back(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closable]);
  return (
    <div ref={hud} className="hud">
      <TopBar />
      {!plan && <HoverLabel />}
      <AnimatePresence>
        {mapOpen && section && (
          <motion.div key="map" className="map-slot" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} transition={{ duration: 0.2 }}>
            <SeatMap key={section.id} section={section} onClose={plan ? undefined : closeMap} />
          </motion.div>
        )}
      </AnimatePresence>
      <main ref={bar} className="bottom">
        <Identity plan={plan} preview={preview} />
        <Actions plan={plan} preview={preview} mapOpen={mapOpen} onMap={() => setMap((v) => !v)} />
      </main>
      <Announcer />
    </div>
  );
}
