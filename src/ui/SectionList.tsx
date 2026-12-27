'use client';
import { useMemo, useState } from 'react';
import { sectionInfo, rupees } from '@/lib/booking';
import { SECTIONS, TIER_LIST, type StandId, type TierId } from '@/lib/stadium/spec';
import { useStadium } from '@/lib/store';
import { Modal } from './Modal';
import { plural, useFreeCounts } from './lib';

const STANDS: [StandId, string][] = [['west', 'West Stand'], ['north', 'North End'], ['east', 'East Stand'], ['south', 'South End']];

export function SectionList() {
  const { set, openSection } = useStadium.getState(), current = useStadium((s) => s.section), free = useFreeCounts();
  const [tier, setTier] = useState<TierId | 'all'>('all'), [stand, setStand] = useState<StandId | 'all'>('all'), [cheap, setCheap] = useState(false);
  const groups = useMemo(() => TIER_LIST.filter((t) => tier === 'all' || t.id === tier).flatMap((t) =>
    STANDS.filter(([id]) => stand === 'all' || id === stand).map(([id, name]) => {
      const items = SECTIONS.filter((s) => s.tier.id === t.id && s.stand === id);
      return { key: t.id + id, title: `${t.name} · ${name}`, items: cheap ? [...items].sort((a, b) => sectionInfo(a).from - sectionInfo(b).from) : items };
    })), [tier, stand, cheap]);
  const count = groups.reduce((n, g) => n + g.items.length, 0);

  return (
    <Modal label="Section list" className="sheet" slide="x" onClose={() => set({ listOpen: false })}>
      <header className="sheet-head">
        <h2>Section list</h2>
        <button type="button" className="text-btn" onClick={() => set({ listOpen: false })}>Close</button>
      </header>
      <div className="filters">
        <label>Tier
          <select value={tier} onChange={(e) => setTier(e.target.value as TierId | 'all')}>
            <option value="all">All tiers</option>
            {TIER_LIST.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label>Stand
          <select value={stand} onChange={(e) => setStand(e.target.value as StandId | 'all')}>
            <option value="all">All stands</option>
            {STANDS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={cheap} onChange={(e) => setCheap(e.target.checked)} /> Lowest price first</label>
      </div>
      <p className="sr-only" role="status">{plural(count, 'section')} shown</p>
      <div className="sheet-scroll">
        {groups.map((g) => (
          <section key={g.key}>
            <h3>{g.title}</h3>
            <ul>
              {g.items.map((s) => {
                const n = free.get(s.id) ?? 0;
                return (
                  <li key={s.id}>
                    <button type="button" className="row-btn" disabled={!n} aria-current={current === s.id || undefined} onClick={() => openSection(s.id)}>
                      <b className="disp">{s.id}</b><span>{n ? `${plural(n, 'seat')} free` : 'Sold out'}</span><span className="price">from {rupees(sectionInfo(s).from)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );
}
