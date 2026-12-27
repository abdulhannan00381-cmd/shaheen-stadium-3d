'use client';
import { memo, useEffect } from 'react';
import { PITCH, SECTIONS, SECTION_BY_ID, bowlPoint, loopSamples, rowD, seatPose, tierBack, LINES, type Section } from '@/lib/stadium/spec';
import { useStadium } from '@/lib/store';
import { useFreeCounts } from './lib';

/** Seen from above with the East Stand at the top, like the 3D overview: screen x = -X, screen y = -Z. */
const at = (t: number, d: number) => { const [x, , z] = bowlPoint(t, d, 0); return `${(-x).toFixed(2)} ${(-z).toFixed(2)}`; };
const ring = (d: number) => 'M' + loopSamples(120).map((t) => at(t, d)).join('L') + 'Z';
function wedge(s: Section) {
  const inner = rowD(s.tier, 0), outer = tierBack(s.tier).d - (s.tier.id === 'upper' ? 0 : 0.4), pad = 0.0012, n = 8;
  const t = Array.from({ length: n + 1 }, (_, i) => s.t0 + pad + ((s.t1 - s.t0 - 2 * pad) * i) / n);
  return 'M' + [...t.map((v) => at(v, inner)), ...t.reverse().map((v) => at(v, outer))].join('L') + 'Z';
}
// The upper tier overhangs the club seats a little, so it is drawn last.
const WEDGES = SECTIONS.map((s) => { const [x, , z] = bowlPoint(s.tMid, (rowD(s.tier, 0) + tierBack(s.tier).d) / 2, 0); return { id: s.id, tier: s.tier.id, d: wedge(s), x: -x, y: -z }; });
const RIM = ring(LINES.facade.d), WALL = ring(0);
const L = PITCH.length / 2, W = PITCH.width / 2;

const Wedge = memo(function Wedge({ w, on, sold }: { w: (typeof WEDGES)[number]; on: boolean; sold: boolean }) {
  return (
    <g data-id={sold ? undefined : w.id} className={`wedge ${w.tier}${on ? ' on' : ''}${sold ? ' sold' : ''}`}>
      <path d={w.d} /><text x={w.x} y={w.y} dy=".35em">{w.id}</text>
    </g>
  );
});

/** Replaces the 3D view where WebGL 2 is not available. The section list and the seat map are its keyboard path. */
export function Plan() {
  const hovered = useStadium((s) => s.hovered), section = useStadium((s) => s.section), view = useStadium((s) => s.view), seats = useStadium((s) => s.seats), free = useFreeCounts();
  useEffect(() => { useStadium.getState().set({ ready: true, moving: false }); }, []);
  const idOf = (e: { target: EventTarget }) => { const g = e.target instanceof Element ? e.target.closest<SVGGElement>('[data-id]') : null; return g ? Number(g.dataset.id) : null; };
  return (
    <div className={`plan ${view}`}>
      <svg
        viewBox="-112 -94 224 188" aria-hidden="true"
        onPointerMove={(e) => { const id = idOf(e), s = useStadium.getState(); if (e.pointerType === 'mouse' && s.hovered !== id) s.set({ hovered: id }); }}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') useStadium.getState().set({ hovered: null }); }}
        onClick={(e) => {
          const id = idOf(e), s = useStadium.getState(), fine = matchMedia('(hover: hover)').matches;
          if (id === null) return;
          if (fine || s.hovered === id || s.view !== 'overview') s.openSection(id); else s.set({ hovered: id });
        }}
      >
        <path d={RIM} className="plan-rim" /><path d={WALL} className="plan-apron" />
        <g className="plan-pitch">
          <rect x={-L} y={-W} width={L * 2} height={W * 2} /><path d={`M0 ${-W}V${W}`} /><circle r="9.15" />
          {[-1, 1].map((k) => <g key={k} transform={`scale(${k} 1)`}><path d={`M${L} -20.16h-16.5v40.32h16.5M${L} -9.16h-5.5v18.32h5.5`} /></g>)}
        </g>
        {WEDGES.map((w) => <Wedge key={w.id} w={w} on={w.id === hovered || w.id === section} sold={!free.get(w.id)} />)}
        {seats.map((r) => { const p = seatPose(SECTION_BY_ID.get(r.section)!, r.row, r.seat); return <circle key={`${r.row}-${r.seat}`} className="plan-seat" cx={-p.x} cy={-p.z} r="1.1" />; })}
      </svg>
    </div>
  );
}
