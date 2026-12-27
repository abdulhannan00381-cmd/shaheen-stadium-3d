'use client';
import { useRef, useState, type FormEvent } from 'react';
import { FEE_RATE, FIXTURE, hash, seatKey, seatPrice, rupees } from '@/lib/booking';
import { SECTION_BY_ID, type SeatRef } from '@/lib/stadium/spec';
import { useStadium } from '@/lib/store';
import { Modal } from './Modal';
import { placeName, seatText, seatsTotal } from './lib';

interface Booking { reference: string; name: string; seats: SeatRef[] }
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function Checkout() {
  const seats = useStadium((s) => s.seats), [booking, setBooking] = useState<Booking | null>(null);
  const close = () => useStadium.getState().set(booking ? { checkout: false, seats: [], view: 'section', hoverSeat: null } : { checkout: false, seats: seats.filter((r) => booking || !useStadium.getState().booked.has(seatKey(r))) });
  return (
    <Modal key={booking ? 'tickets' : 'form'} label={booking ? 'Your demo tickets' : 'Checkout'} className={booking ? 'card wide' : 'card'} onClose={close}>
      {booking ? <Tickets booking={booking} onDone={close} /> : <Form seats={seats} onCancel={close} onBooked={setBooking} />}
    </Modal>
  );
}

function Form({ seats, onCancel, onBooked }: { seats: SeatRef[]; onCancel: () => void; onBooked: (b: Booking) => void }) {
  const [errors, setErrors] = useState<{ name?: string; email?: string; seats?: string }>({}), form = useRef<HTMLFormElement>(null);
  const section = seats.length ? SECTION_BY_ID.get(seats[0].section) : undefined, sum = seatsTotal(seats), fee = Math.round(sum * FEE_RATE);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget), name = String(data.get('name')).trim(), email = String(data.get('email')).trim();
    const found = { name: name ? undefined : 'Enter your full name.', email: EMAIL.test(email) ? undefined : 'Enter an email address, for example ali@example.com.' };
    setErrors(found);
    if (found.name || found.email) { form.current?.querySelector<HTMLElement>(found.name ? '#name' : '#email')?.focus(); return; }
    const reference = 'SS-' + Math.floor(100000 + hash(name + Date.now()) * 899999);
    const lost = useStadium.getState().book();
    if (lost.length) { setErrors({ seats: `${lost.map(seatText).join('; ')}: just booked in another tab. Go back to choose again.` }); return; }
    onBooked({ reference, name, seats });
  }
  if (!section) return null;
  return (
    <>
      <h2>Checkout</h2>
      <p className="muted">Section {section.id} · {placeName(section)}</p>
      <dl className="lines">
        {seats.map((r) => <div key={seatKey(r)}><dt>{seatText(r)}</dt><dd>{rupees(seatPrice(r))}</dd></div>)}
        <div><dt>Booking fee ({FEE_RATE * 100}%)</dt><dd>{rupees(fee)}</dd></div>
        <div className="total"><dt>Total</dt><dd>{rupees(sum + fee)}</dd></div>
      </dl>
      <form ref={form} onSubmit={submit} noValidate>
        <label htmlFor="name">Full name</label>
        <input id="name" name="name" autoComplete="name" required onChange={() => errors.name && setErrors({ ...errors, name: undefined })} aria-invalid={!!errors.name} aria-describedby={errors.name ? 'name-error' : undefined} />
        {errors.name && <p className="error" id="name-error">{errors.name}</p>}
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required onChange={() => errors.email && setErrors({ ...errors, email: undefined })} aria-invalid={!!errors.email} aria-describedby={errors.email ? 'email-error' : undefined} />
        {errors.email && <p className="error" id="email-error">{errors.email}</p>}
        <p className="muted note">Demo checkout: no payment is taken and no card details are collected. Your details stay in this browser and no email is sent.</p>
        {errors.seats && <p className="error" role="alert">{errors.seats}</p>}
        <div className="actions">
          <button type="button" className="ghost" onClick={onCancel}>Back</button>
          <button type="submit" className="cta">Confirm booking <span>{rupees(sum + fee)}</span></button>
        </div>
      </form>
    </>
  );
}

function Tickets({ booking, onDone }: { booking: Booking; onDone: () => void }) {
  return (
    <>
      <h2 data-focus tabIndex={-1}>You&rsquo;re going</h2>
      <p className="muted">Booking {booking.reference} for {booking.name}. This is a demo: nothing was charged and nothing was emailed.</p>
      <div className="tickets">{booking.seats.map((r, i) => <Ticket key={seatKey(r)} seat={r} reference={booking.reference} n={i + 1} of={booking.seats.length} />)}</div>
      <div className="actions">
        <button type="button" className="ghost" onClick={() => print()}>Print tickets</button>
        <button type="button" className="cta" onClick={onDone}>Back to the stadium</button>
      </div>
    </>
  );
}

function Ticket({ seat, reference, n, of }: { seat: SeatRef; reference: string; n: number; of: number }) {
  const s = SECTION_BY_ID.get(seat.section)!, gate = s.stand[0].toUpperCase() + (1 + (s.index % 3)), code = `${reference}-${String(n).padStart(2, '0')}`;
  const facts: [string, string | number][] = [['Gate', gate], ['Section', s.id], ['Row', seat.row + 1], ['Seat', seat.seat + 1]];
  return (
    <article className="ticket" aria-label={`Ticket ${n} of ${of}`}>
      <div className="tk-main">
        <header><span className="disp">{FIXTURE.venue}</span><small>{FIXTURE.competition} · Ticket {n} of {of}</small></header>
        <p className="tk-match disp"><i style={{ background: FIXTURE.homeColor }} />{FIXTURE.home} <em>v</em> <i style={{ background: FIXTURE.awayColor }} />{FIXTURE.away}</p>
        <p>{FIXTURE.city} · {FIXTURE.dateShort} · Kick-off {FIXTURE.time} · Gates open {FIXTURE.gates}</p>
        <dl className="tk-grid">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="disp">{v}</dd></div>)}</dl>
        <p className="tk-sub"><span>{placeName(s)}</span><b>{rupees(seatPrice(seat))}</b></p>
      </div>
      <div className="tk-stub"><Pattern seed={code} /><div><b className="disp">{code}</b><small>Sample code. Demo ticket, not valid for entry.</small></div></div>
    </article>
  );
}

/** Decorative 21 x 21 pattern in the style of a scan code. It encodes nothing. */
function Pattern({ seed }: { seed: string }) {
  let d = '';
  for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) {
    const corner = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13), a = x % 14, b = y % 14;
    if (corner ? a % 6 === 0 || b % 6 === 0 || (a > 1 && a < 5 && b > 1 && b < 5) : hash(`${seed}${x}-${y}`) > 0.5) d += `M${x} ${y}h1v1h-1z`;
  }
  return <svg viewBox="-1 -1 23 23" width="92" height="92" role="img" aria-label="Sample code pattern"><path d="M-1-1h23v23h-23z" fill="#fff" /><path d={d} fill="#111" shapeRendering="crispEdges" /></svg>;
}
