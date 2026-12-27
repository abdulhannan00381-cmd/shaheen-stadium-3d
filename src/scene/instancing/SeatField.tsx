'use client';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { SECTION_BY_ID, SECTIONS, SECTIONS_PER_TIER, type SeatRef } from '../../lib/stadium/spec';
import { isTaken, useStadium, type Quality } from '../../lib/store';
import { getMaterials } from '../materials';
import { QUALITY } from '../shared';
import { buildChunks, type Chunk } from './chunks';
import { STATUS, seatStateMaterial, uDim } from './seatMaterial';
import { seatAtHit, sectionSlabGeometry } from './slab';

/** Ranges are metres as they look through the seat view's lens, so a longer lens sees detail from further away. */
const NEAR_IN = 28, NEAR_OUT = 33, FULL_IN = 6, FULL_OUT = 7.5, FAR_CLUB = 80, LOD_PERIOD = 0.25, DRAG_PX = 6, SEAT_LENS = Math.tan((31 * Math.PI) / 180);
/** Most stand seats drawn with a modelled shell at once; at a corner a dozen sections can be within range. */
const NEAR_SEATS: Record<Quality, number> = { low: 0, medium: 3200, high: 8000 };
/** Of those, the most drawn in full: ten times the triangles. The block of the chosen seat always is. */
const FULL_SEATS: Record<Quality, number> = { low: 0, medium: 800, high: 2400 };
/** The same for business class chairs, which cost as much as a stand seat in full: the open block and, on medium, the nearer neighbour. */
const NEAR_CLUB: Record<Quality, number> = { low: 0, medium: 320, high: 900 };

type Store = ReturnType<typeof useStadium.getState>;
const sameSeat = (a: SeatRef | null, b: SeatRef | null) => a === b || (!!a && !!b && a.section === b.section && a.row === b.row && a.seat === b.seat);
const instanceOf = (c: Chunk, r: SeatRef) => c.lookup[r.row * c.stride + r.seat] ?? -1;
/** Instances in front of a row. */
const firstOfRow = (c: Chunk, row: number) => { const i = c.row.indexOf(row); return i < 0 ? c.count : i; };

/** Availability of every seat in the open section. */
function writeStatus(c: Chunk, s: Store) {
  const a = c.state.array as Uint8Array, id = c.section.id;
  for (let i = 0; i < c.count; i++) {
    a[i * 4] = isTaken({ section: id, row: c.row[i], seat: c.seat[i] }, s.booked) ? STATUS.sold : STATUS.free;
    a[i * 4 + 3] = 255;
  }
  for (const r of s.seats) { const i = r.section === id ? instanceOf(c, r) : -1; if (i >= 0 && a[i * 4] === STATUS.free) a[i * 4] = STATUS.selected; }
  c.state.needsUpdate = true;
}
function clearStatus(c: Chunk) {
  const a = c.state.array as Uint8Array;
  for (let i = 0; i < c.count; i++) { a[i * 4] = STATUS.none; a[i * 4 + 1] = 0; a[i * 4 + 3] = 0; }
  c.state.needsUpdate = true;
}
function markSeat(c: Chunk | undefined, r: SeatRef | null, on: boolean) {
  const i = c && r && r.section === c.section.id ? instanceOf(c, r) : -1;
  if (c && i >= 0) { (c.state.array as Uint8Array)[i * 4 + 1] = on ? 255 : 0; c.state.needsUpdate = true; }
}
const setCursor = (c: string) => { if (document.body.style.cursor !== c) document.body.style.cursor = c; };

function pickable(id: number) {
  const s = useStadium.getState();
  return !s.moving && !s.checkout && !s.listOpen && (s.view === 'overview' || (s.view === 'section' && s.section === id));
}
/** Seats that cannot be bought are not offered: no highlight, plain cursor. */
function freeSeatAt(e: ThreeEvent<MouseEvent>, id: number) {
  const r = e.uv ? seatAtHit(SECTION_BY_ID.get(id)!, e.uv, e.point) : null;
  return r && !isTaken(r, useStadium.getState().booked) ? r : null;
}
function onMove(e: ThreeEvent<PointerEvent>) {
  const id = e.object.userData.section as number, s = useStadium.getState();
  if (!pickable(id)) return;
  e.stopPropagation();
  if (e.buttons) return;
  if (s.view === 'overview') { setCursor('pointer'); if (s.hovered !== id) s.set({ hovered: id }); return; }
  const r = freeSeatAt(e, id);
  setCursor(r ? 'pointer' : '');
  if (!sameSeat(r, s.hoverSeat)) s.set({ hoverSeat: r });
}
function onOut(e: ThreeEvent<PointerEvent>) {
  const id = e.object.userData.section as number, s = useStadium.getState();
  // The next section may already have claimed the pointer, so only undo our own.
  if (s.hovered === id) { s.set({ hovered: null }); setCursor(''); }
  if (s.hoverSeat?.section === id) { s.set({ hoverSeat: null }); setCursor(''); }
}
function onClick(e: ThreeEvent<MouseEvent>) {
  const id = e.object.userData.section as number, s = useStadium.getState();
  if (!pickable(id)) return;
  e.stopPropagation();
  if (e.delta > DRAG_PX) return;
  if (s.view === 'overview') return s.openSection(id);
  const r = freeSeatAt(e, id);
  if (r) s.toggleSeat(r);
}
function slabRaycast(this: THREE.Mesh, ray: THREE.Raycaster, hits: THREE.Intersection[]) {
  if (pickable(this.userData.section)) THREE.Mesh.prototype.raycast.call(this, ray, hits);
}

function SectionPickers() {
  const slabs = useMemo(() => SECTIONS.map((s) => ({ data: { section: s.id }, geometry: sectionSlabGeometry(s) })), []);
  const material = useMemo(() => new THREE.MeshBasicMaterial(), []);
  useEffect(() => () => { slabs.forEach((s) => s.geometry.dispose()); material.dispose(); }, [slabs, material]);
  return slabs.map(({ data, geometry }) => (
    <mesh key={data.section} visible={false} geometry={geometry} material={material} userData={data} raycast={slabRaycast}
      onPointerMove={onMove} onPointerOut={onOut} onClick={onClick} />
  ));
}

/** Rows drawn in full round the chosen seat; the ones further down the slope take the lighter shell. */
const ROWS_AHEAD = 6, ROWS_BEHIND = 3;
/** The few rows round the viewer as a mesh of their own, cut from the section's buffers. */
function rowsMesh(c: Chunk, from: number, to: number) {
  const cut = (a: THREE.BufferAttribute | THREE.InstancedBufferAttribute, normalized = a.normalized) => new THREE.InstancedBufferAttribute(a.array.slice(from * a.itemSize, to * a.itemSize), a.itemSize, normalized);
  const g = new THREE.BufferGeometry(), src = c.near;
  g.setIndex(src.index);
  for (const [name, a] of Object.entries(src.attributes)) g.setAttribute(name, name === 'aState' || name === 'aSeat' ? cut(a as THREE.BufferAttribute) : a);
  const m = new THREE.InstancedMesh(g, c.mesh.material, 0);
  m.instanceMatrix = cut(c.mesh.instanceMatrix); m.instanceColor = cut(c.mesh.instanceColor!); m.count = to - from;
  m.boundingSphere = c.mesh.boundingSphere!.clone(); m.receiveShadow = true; m.matrixAutoUpdate = false; m.raycast = () => {}; m.name = 'rows';
  return m;
}
const byRank = (a: Chunk, b: Chunk) => a.rank - b.rank;

export function SeatField() {
  const quality = useStadium((s) => s.quality), q = QUALITY[quality];
  const chunks = useMemo(buildChunks, []);
  const byId = useMemo(() => new Map(chunks.map((c) => [c.section.id, c])), [chunks]);
  const order = useMemo(() => [...chunks], [chunks]);
  const group = useRef<THREE.Group>(null!);
  const materials = useMemo(() => { const m = getMaterials(q); return { seat: seatStateMaterial(m.seat, 'stand'), club: seatStateMaterial(m.clubSeat, 'club') }; }, [q]);
  const lodClock = useRef(LOD_PERIOD), rows = useRef<{ key: string; mesh: THREE.InstancedMesh } | null>(null);

  // Attached in an effect: children added during render are lost when StrictMode remounts the group.
  useLayoutEffect(() => { const g = group.current; g.add(...chunks.map((c) => c.mesh)); return () => { g.clear(); }; }, [chunks]);
  useLayoutEffect(() => {
    chunks.forEach((c) => { c.mesh.material = c.club ? materials.club : materials.seat; });
    lodClock.current = LOD_PERIOD;
    return () => { materials.seat.dispose(); materials.club.dispose(); };
  }, [chunks, materials]);
  useEffect(() => () => chunks.forEach((c) => { c.far.dispose(); c.tiny.dispose(); c.mid.dispose(); c.near.dispose(); c.mesh.dispose(); }), [chunks]);

  useEffect(() => {
    // The open section keeps its state after "back", so the glow can fade out with U.focus.
    const first = useStadium.getState();
    let open = first.section === null ? undefined : byId.get(first.section);
    if (open) { writeStatus(open, first); markSeat(open, first.hoverSeat, true); }
    const stop = useStadium.subscribe((s, p) => {
      if (s.section !== p.section) {
        if (open) clearStatus(open);
        open = s.section === null ? undefined : byId.get(s.section);
        if (open) { writeStatus(open, s); markSeat(open, s.hoverSeat, true); }
      } else {
        if (open && (s.seats !== p.seats || s.booked !== p.booked)) writeStatus(open, s);
        if (s.hoverSeat !== p.hoverSeat) { markSeat(open, p.hoverSeat, false); markSeat(open, s.hoverSeat, true); }
      }
      if (s.view !== p.view || s.section !== p.section || s.moving !== p.moving) lodClock.current = LOD_PERIOD;
      if ((s.moving && !p.moving) || s.view !== p.view || (s.checkout && !p.checkout) || (s.listOpen && !p.listOpen)) setCursor('');
    });
    return () => { stop(); if (open) clearStatus(open); setCursor(''); };
  }, [byId]);

  const dropRows = useCallback(() => { const r = rows.current; if (r) { const g = r.mesh.geometry; r.mesh.removeFromParent();
    // The chair's shape belongs to the sections, so only this mesh's own buffers are freed.
    g.setIndex(null); for (const name of Object.keys(g.attributes)) if (name !== 'aState' && name !== 'aSeat') g.deleteAttribute(name);
    g.dispose(); r.mesh.dispose(); rows.current = null; } }, []);
  useEffect(() => dropRows, [dropRows, materials]);

  useFrame(({ camera }, dt) => {
    const s = useStadium.getState(), ease = s.reducedMotion ? 1 : 1 - Math.exp(-dt * 11);
    // The bowl greys during the dive so the target stands out, then its colour returns on arrival, as in the reference.
    uDim.value += ((s.view !== 'section' ? 0 : s.moving ? 1 : 0.12) - uDim.value) * (s.reducedMotion ? 1 : 1 - Math.exp(-dt * 3));

    for (const c of chunks) {
      const target = s.view === 'overview' && s.hovered === c.section.id ? 1 : 0;
      if (c.hover === target) continue;
      c.hover += (target - c.hover) * ease;
      if (Math.abs(target - c.hover) < 0.01) c.hover = target;
      const a = c.state.array as Uint8Array, value = Math.round(c.hover * 255);
      for (let i = 2; i < a.length; i += 4) a[i] = value;
      c.state.needsUpdate = true;
    }

    lodClock.current += dt;
    if (lodClock.current < LOD_PERIOD) return;
    lodClock.current = 0;
    const open = s.view !== 'overview' && s.section !== null ? byId.get(s.section) : undefined, lite = q.seatDetail === 'lite';
    const lens = Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360) / SEAT_LENS;
    for (const c of order) {
      let d2 = Infinity;
      for (const p of c.probes) d2 = Math.min(d2, p.distanceToSquared(camera.position));
      // Business class has its own, tighter budget, so it goes by true distance.
      const d = Math.sqrt(d2) * (c.club ? 1 : lens), shown = c.level > 0;
      c.away = d > FAR_CLUB;
      c.close = d < (c.level === 2 ? FULL_OUT : FULL_IN);
      c.rank = d > (shown ? NEAR_OUT : NEAR_IN) ? Infinity : d - (shown ? NEAR_OUT - NEAR_IN : 0);
      if (open && s.view === 'seat' && c.section.tier === open.section.tier) {
        const step = Math.abs(c.section.index - open.section.index);
        if (step === 1 || step === SECTIONS_PER_TIER - 1) c.rank = d - 100;
      }
      if (lite) c.rank = Infinity;
      if (c === open) c.rank = -200;
    }
    order.sort(byRank);
    // From a club seat the other tiers are below the rail or overhead, so they give up most of their share.
    const budget = { seat: NEAR_SEATS[quality] * (open?.club && s.view === 'seat' ? 0.25 : 1), club: NEAR_CLUB[quality] };
    let full = FULL_SEATS[quality];
    // The head turns 55 degrees at most, so once seated the rows further back cannot be seen. Seats are stored row by row.
    const seated = open && !open.club && s.view === 'seat' && !s.moving ? s.seats.at(-1) : undefined;
    const split = open && seated && !lite ? firstOfRow(open, Math.max(0, seated.row - ROWS_AHEAD)) : -1, key = split < 0 ? '' : `${open!.section.id}:${seated!.row}`;
    if (rows.current && rows.current.key !== key) dropRows();
    if (key && !rows.current) { const mesh = rowsMesh(open!, split, firstOfRow(open!, seated!.row + ROWS_BEHIND)); rows.current = { key, mesh }; group.current.add(mesh); }
    for (const c of order) {
      c.mesh.count = c === open && seated ? (split < 0 ? firstOfRow(c, seated.row + ROWS_BEHIND) : split) : c.count;
      const pool = c.club ? 'club' : 'seat', near = c === open || (c.rank < Infinity && budget[pool] >= c.count);
      if (near) budget[pool] -= c.count;
      const whole = near && (c.club || ((c.close && full >= c.count) || (c === open && s.view === 'seat' && split < 0))) && !(c === open && split >= 0);
      if (whole && !c.club) full -= c.count;
      const level = whole ? 2 : near ? 1 : 0;
      c.level = level;
      const geometry = level === 2 ? c.near : level ? c.mid : c.club && c.away ? c.tiny : c.far;
      if (c.mesh.geometry !== geometry) c.mesh.geometry = geometry;
    }
  });

  return <><group ref={group} name="seats" /><SectionPickers /></>;
}
