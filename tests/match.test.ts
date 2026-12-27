import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { PITCH } from '../src/lib/stadium/spec';
import { BALL_R, BODIES, DT, MatchSim, PLAYERS } from '../src/scene/match/sim';
import { JOINT_AT, Skeletons, WIDTH } from '../src/scene/match/pose';

const HL = PITCH.length / 2, HW = PITCH.width / 2;

for (const seed of [7, 41]) test(`fifteen minutes of football stays physical (seed ${seed})`, () => {
  const s = new MatchSim(seed), steps = Math.round(900 / DT), travelled = new Float64Array(BODIES), window = new Float64Array(BODIES), pvx = new Float64Array(BODIES), pvz = new Float64Array(BODIES);
  let minGap = 9, topSpeed = 0, topAccel = 0, topKeeper = 0, ballStep = 0, ballStill = 0, stillest = 0, laziest = 1e9, outX = 0, outZ = 0, turn = 0, tight = 0;
  for (let n = 1; n <= steps; n++) {
    pvx.set(s.vx); pvz.set(s.vz);
    s.step();
    for (let i = 0; i < BODIES; i++) {
      const d = Math.hypot(s.x[i] - s.px[i], s.z[i] - s.pz[i]), a = Math.hypot(s.vx[i] - pvx[i], s.vz[i] - pvz[i]) / DT;
      travelled[i] += d; window[i] += d;
      topSpeed = Math.max(topSpeed, d / DT); turn = Math.max(turn, Math.abs(s.h[i] - s.ph[i]) / DT);
      if (i === 0 || i === 11) topKeeper = Math.max(topKeeper, a); else topAccel = Math.max(topAccel, a);
      if (i < PLAYERS) { outX = Math.max(outX, Math.abs(s.x[i]) - HL); outZ = Math.max(outZ, Math.abs(s.z[i]) - HW); }
      for (let j = 0; j < i; j++) { const g = Math.hypot(s.x[i] - s.x[j], s.z[i] - s.z[j]); if (g < minGap) minGap = g; if (g < 0.5) tight++; }
    }
    const b = Math.hypot(s.bx - s.pbx, s.by - s.pby, s.bz - s.pbz);
    ballStep = Math.max(ballStep, b);
    ballStill = b < 0.0005 ? ballStill + DT : 0; stillest = Math.max(stillest, ballStill);
    if (n % 1800 === 0) { for (let i = 0; i < BODIES; i++) { if (i !== 0 && i !== 11) laziest = Math.min(laziest, window[i]); window[i] = 0; } }
    if (!(Number.isFinite(s.bx + s.by + s.bz + s.q[0]) && s.by >= BALL_R - 1e-6)) assert.fail(`ball at ${n * DT} s`);
  }
  if (process.env.MATCH_LOG) console.log({ seed, minGap, tight: tight * DT, topSpeed, topAccel, topKeeper, ballStep, stillest, laziest, outX, outZ, turn, travelled: [...travelled].map(Math.round).join(), stats: JSON.stringify(s.stats) });
  assert.ok(s.x.every(Number.isFinite) && s.phase.every(Number.isFinite));
  assert.ok(topSpeed < 9.5 && topAccel < 14 && topKeeper < 34, `speed ${topSpeed}, acceleration ${topAccel}, keeper ${topKeeper}`);
  assert.ok(ballStep < 0.55, `ball jumped ${ballStep} m`);
  assert.ok(minGap > 0.45, `two bodies ${minGap} m apart`);
  // Only the man who fetches the ball steps off the pitch, and he stays inside the boards.
  assert.ok(outX < 4 && outZ < 3.6, `off the pitch by ${outX}, ${outZ}`);
  assert.ok(stillest < 9, `ball lay still for ${stillest} s`);
  assert.ok(laziest > 7, `someone covered only ${laziest} m in 30 s`);
  assert.ok(travelled.every((v, i) => v > (i === 0 || i === 11 ? 250 : 700)), travelled.join());
  assert.ok(s.stats.passes > 150 && s.stats.shots > 4 && s.stats.saves > 2 && s.stats.goals === 0, JSON.stringify(s.stats));
});

test('the same seed plays the same match', () => {
  const a = new MatchSim(3), b = new MatchSim(3);
  for (let i = 0; i < 6000; i++) { a.step(); b.step(); }
  assert.deepEqual([a.bx, a.bz, ...a.x], [b.bx, b.bz, ...b.x]);
});

test('skeletons stay finite and planted feet do not slide', () => {
  const s = new MatchSim(5), b = new Skeletons(), last = new Float64Array(BODIES * 6), slip: number[] = [];
  for (let n = 0; n < 9000; n++) {
    s.step(); b.update(s, 1, DT);
    for (let i = 0; i < BODIES; i++) for (let f = 0; f < 2; f++) {
      const o = (i * WIDTH + JOINT_AT + f * 3) * 4, q = (i * 2 + f) * 3, [x, y, z] = [b.data[o], b.data[o + 1], b.data[o + 2]];
      if (n && y < 0.095 && last[q + 1] < 0.095 && s.act[i] === 0 && Math.hypot(s.vx[i], s.vz[i]) > 1.5) slip.push(Math.hypot(x - last[q], z - last[q + 2]) / DT);
      last[q] = x; last[q + 1] = y; last[q + 2] = z;
    }
  }
  assert.ok(b.data.every(Number.isFinite));
  slip.sort((x, y) => x - y);
  assert.ok(slip.length > 1000 && slip[slip.length >> 1] < 0.25, `a planted foot moves at ${slip[slip.length >> 1]} m/s`);
});

test('every shader chunk that the players patch still exists in the installed three', () => {
  const { vertexShader: v, fragmentShader: f } = THREE.ShaderLib.standard, source = fs.readFileSync(new URL('../src/scene/match/material.ts', import.meta.url), 'utf8');
  const targets = [...source.matchAll(/\.replace\('([^']+)'/g)];
  assert.ok(targets.length > 8);
  for (const [, t] of targets) assert.ok(v.includes(t) || f.includes(t), t);
});
