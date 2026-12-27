'use client';
import dynamic from 'next/dynamic';
import { Component, useCallback, useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { FIXTURE, seatKey } from '@/lib/booking';
import { BOOKED_KEY, loadBooked, useStadium, type Quality } from '@/lib/store';
import { Checkout } from './Checkout';
import { Hud } from './Hud';
import { Plan } from './Plan';
import { SectionList } from './SectionList';
import { useBackSteps } from './useBackSteps';

const Stage = dynamic(() => import('./Stage'), { ssr: false });
const RESTORE_WAIT_MS = 5000;

class Boundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error('3D view stopped:', error); this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function hasWebGL2() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch { return false; }
}

type Mode = 'boot' | '3d' | 'plan';
export function Experience() {
  const [mode, setMode] = useState<Mode>('boot'), [building, setBuilding] = useState(false), [lost, setLost] = useState(false), [notice, setNotice] = useState('');
  const ready = useStadium((s) => s.ready), checkout = useStadium((s) => s.checkout && s.seats.length > 0), listOpen = useStadium((s) => s.listOpen);

  useBackSteps();
  useEffect(() => {
    const query = new URLSearchParams(location.search), wanted = query.get('quality'), motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
    const set = useStadium.getState().set;
    set({ booked: loadBooked(), reducedMotion: motionQuery.matches });
    if (wanted === 'low' || wanted === 'medium' || wanted === 'high') set({ quality: wanted satisfies Quality, qualityLocked: true });
    const onMotion = () => set({ reducedMotion: motionQuery.matches });
    motionQuery.addEventListener('change', onMotion);
    // Bookings made in another tab. An open checkout keeps its seats and reports the clash when confirmed.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== BOOKED_KEY && e.key !== null) return;
      const booked = loadBooked(), s = useStadium.getState();
      set(s.checkout ? { booked } : { booked, seats: s.seats.filter((r) => !booked.has(seatKey(r))) });
    };
    window.addEventListener('storage', onStorage);
    if (query.get('nowebgl') !== '1' && hasWebGL2()) setMode('3d');
    else { setMode('plan'); setNotice('This browser cannot show the 3D stadium, so here is the flat plan.'); }
    return () => { motionQuery.removeEventListener('change', onMotion); window.removeEventListener('storage', onStorage); };
  }, []);

  const toPlan = useCallback((text: string) => {
    // A seat view needs the 3D scene; the seats stay selected.
    const s = useStadium.getState();
    if (s.view === 'seat') s.set({ view: 'section' });
    setLost(false); setNotice(text); setMode('plan');
  }, []);
  const onError = useCallback(() => toPlan('The 3D stadium stopped working, so here is the flat plan.'), [toPlan]);
  const onStage = useCallback(() => setBuilding(true), []);
  const onLost = useCallback(() => setLost(true), []);
  const onRestored = useCallback(() => setLost(false), []);
  useEffect(() => {
    if (!lost) return;
    const id = setTimeout(() => toPlan('The graphics card did not come back, so here is the flat plan.'), RESTORE_WAIT_MS);
    return () => clearTimeout(id);
  }, [lost, toPlan]);

  const status = mode === 'boot' ? 'Starting' : building ? 'Building the stadium' : 'Loading the 3D scene';
  return (
    <MotionConfig reducedMotion="user">
      <div className="app">
        {mode === '3d' && <Boundary onError={onError}><Stage onStage={onStage} onLost={onLost} onRestored={onRestored} /></Boundary>}
        {mode === 'plan' && <Plan />}
        <div className="shade" aria-hidden="true" />
        <div className="cut" aria-hidden="true" />
        {ready && mode !== 'boot' && <Hud plan={mode === 'plan'} />}
        {(notice || lost) && ready && (
          <p className="notice" role="status">{lost ? 'The 3D view was interrupted. Restoring it.' : notice}{!lost && <button type="button" className="text-btn" onClick={() => { setNotice(''); document.querySelector<HTMLElement>('.identity h2')?.focus({ preventScroll: true }); }}>Dismiss</button>}</p>
        )}
        <AnimatePresence>{listOpen && <SectionList key="list" />}</AnimatePresence>
        <AnimatePresence>{checkout && <Checkout key="checkout" />}</AnimatePresence>
        <AnimatePresence>
          {!ready && (
            <motion.div key="loader" className="loader" exit={{ opacity: 0 }} transition={{ duration: 0.4 }}>
              <p className="disp">{FIXTURE.venue}</p>
              <p role="status">{status}</p>
              <noscript>Booking needs JavaScript. Please switch it on and reload.</noscript>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
