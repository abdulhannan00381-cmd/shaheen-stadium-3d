import assert from 'node:assert/strict';
import fs from 'node:fs';
import { beforeEach, test } from 'node:test';
import * as THREE from 'three';
import { MAX_SEATS, isSold, sectionInfo, seatKey, seatPrice } from '../src/lib/booking';
import { SECTIONS, bowlPoint, rowCounts, seatExists, type SeatRef } from '../src/lib/stadium/spec';
import { BOOKED_KEY, parseBooked, useStadium } from '../src/lib/store';
import { ease, flightPath, makePose, overviewFit, orbitPose, seatViewPose, sectionPose } from '../src/scene/camera/poses';

const disk = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v) } });
const free = (n: number): SeatRef[] => {
  const s = SECTIONS[0], out: SeatRef[] = [];
  rowCounts(s).forEach((c, row) => { for (let seat = 0; seat < c && out.length < n; seat++) { const r = { section: s.id, row, seat }; if (seatExists(s, row, seat) && !isSold(r)) out.push(r); } });
  return out;
};
const store = useStadium.getState;
beforeEach(() => { disk.clear(); store().set({ seats: [], booked: new Set(), view: 'overview', section: null, checkout: false }); });

test('damaged saved bookings are dropped, real ones kept', () => {
  const [a] = free(1), k = seatKey(a);
  for (const bad of [null, '', '{', '[1,2]', '{"a":1}', 'null', '["x"]', '["999:0:0"]', '["101:99:0"]', '["101:0:999"]']) assert.equal(parseBooked(bad).size, 0, String(bad));
  assert.deepEqual([...parseBooked(JSON.stringify([1, k, null]))], [k]);
});
test('a seat booked in another tab cannot be booked again, and that booking survives', () => {
  const [a, b] = free(2);
  disk.set(BOOKED_KEY, JSON.stringify([seatKey(a)]));
  store().set({ seats: [a] });
  assert.deepEqual(store().book(), [a]);
  store().set({ seats: [b] });
  assert.deepEqual(store().book(), []);
  assert.deepEqual([...parseBooked(disk.get(BOOKED_KEY)!)].sort(), [seatKey(a), seatKey(b)].sort());
});
test('sold seats cannot be picked and the limit holds', () => {
  const seats = free(MAX_SEATS + 2);
  seats.forEach((r) => store().toggleSeat(r));
  assert.equal(store().seats.length, MAX_SEATS);
  const s = SECTIONS[0], sold = { section: s.id, row: 0, seat: Array.from({ length: rowCounts(s)[0] }, (_, i) => i).find((i) => isSold({ section: s.id, row: 0, seat: i }))! };
  store().set({ seats: [] }); store().toggleSeat(sold);
  assert.equal(store().seats.length, 0);
});
test('"from" price is the cheapest seat of its section', () => {
  for (const s of SECTIONS) assert.equal(sectionInfo(s).from, Math.min(...rowCounts(s).map((_, row) => seatPrice({ section: s.id, row, seat: 0 }))), String(s.id));
});
test('the bowl closes and has 72 sections', () => {
  assert.equal(SECTIONS.length, 72);
  const a = bowlPoint(0, 20, 5), b = bowlPoint(1, 20, 5);
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-3));
});
test('camera easing stays in 0..1 and every flight can be sampled to its end', () => {
  for (let i = -5; i <= 10005; i++) { const e = ease(i / 10000); assert.ok(e >= 0 && e <= 1); }
  for (const aspect of [0.46, 1.78]) {
    const home = makePose(), fit = overviewFit(aspect); orbitPose(home, fit, fit.azimuth, fit.elevation, 1);
    for (const s of SECTIONS) {
      const block = makePose(), seat = makePose(); sectionPose(block, s, aspect); seatViewPose(seat, { section: s.id, row: 2, seat: 5 }, aspect);
      for (const c of [flightPath(home.pos, block.pos, 'section', block.yaw), flightPath(block.pos, seat.pos, 'seat', seat.yaw)]) {
        const p = c.getPointAt(1, new THREE.Vector3());
        assert.ok([p.x, p.y, p.z].every(Number.isFinite), String(s.id));
      }
    }
  }
});
test('every shader chunk that is patched still exists in the installed three', () => {
  const { vertexShader: v, fragmentShader: f } = THREE.ShaderLib.standard, files = ['instancing/seatMaterial.ts', 'materials/index.ts', 'shaders/Pitch.tsx', 'structure/roof.tsx'];
  let seen = 0;
  for (const file of files) for (const [, target] of fs.readFileSync(new URL(`../src/scene/${file}`, import.meta.url), 'utf8').matchAll(/\.replace\('([^']+)'/g)) {
    seen++; assert.ok(v.includes(target) || f.includes(target), `${file}: ${target}`);
  }
  assert.ok(seen > 12, `only ${seen} patches found`);
});
