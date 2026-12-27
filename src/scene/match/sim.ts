import { PITCH } from '@/lib/stadium/spec';

/**
 * An endless football match, pure numbers and no three.js. X runs along the pitch, Z across it, metres and seconds.
 *
 * Every body steers with limited acceleration and the ball is a free physical object that only feet, hands and the
 * boards act on, so nothing can jump: play that goes wrong turns into a throw-in, a corner or a goal kick, and those
 * are walked, not cut. Same seed, same match. step() allocates nothing.
 */
export const DT = 1 / 60;
export const PLAYERS = 22, REFEREE = 22, LINESMAN_A = 23, LINESMAN_B = 24, BODIES = 25;
export const BALL_R = 0.11;
const HL = PITCH.length / 2, HW = PITCH.width / 2, G = 9.81;
const GOAL_HALF = 3.66, GOAL_H = 2.44;
/** Boards and nets that a ball leaving play runs into. */
const WALL_X = HL + 3.6, WALL_Z = HW + 3.2;

/** What a body is doing apart from running. */
export const Act = { None: 0, Kick: 1, Pickup: 2, Place: 3, Throw: 4, Dive: 5 } as const;
export const Shot = { Touch: 0, Pass: 1, Loft: 2, Shoot: 3 } as const;
/** Seconds from the start of a swing until the foot meets the ball, and from there to the end. */
export const SWING = { touch: 0.13, pass: 0.2, power: 0.27, done: 0.36 } as const;
export const PICKUP = 0.7, PICKUP_GRAB = 0.34, PLACE = 0.7, PLACE_DROP = 0.38, THROW = 1.05, THROW_RELEASE = 0.62;
/** A save: hands meet the ball at DIVE_REACH; the keeper is on his feet again at DIVE. */
export const DIVE_REACH = 0.46, DIVE_DOWN = 0.95, DIVE = 2.1;

const Stage = { Play: 0, Fetch: 1, Carry: 2, Ready: 3, Release: 4, Back: 5 } as const;
const Restart = { None: 0, Throw: 1, GoalKick: 2, Corner: 3 } as const;

/** Metres in the team's own frame, attacking toward +X, with the ball on the centre spot. Goalkeeper first. */
const SHAPES: readonly (readonly [number, number])[][] = [
  [[-50, 0], [-21, 21], [-26, 7], [-26, -7], [-21, -21], [-13, 1], [-4, 11], [-5, -11], [13, 22], [18, 1], [13, -22]],
  [[-50, 0], [-21, 21], [-26, 7], [-26, -7], [-21, -21], [-6, 21], [-10, 7], [-10, -7], [-6, -21], [11, 7], [15, -6]],
];
/** Assistant, and the team whose defence he follows. */
const OFFICIALS: readonly (readonly [number, number])[] = [[LINESMAN_A, 1], [LINESMAN_B, 0]];

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const smooth = (v: number, a: number, b: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Math.hypot is several times slower. */
const hyp = (a: number, b: number) => Math.sqrt(a * a + b * b);
const wrapAngle = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
export const teamOf = (i: number) => (i < 11 ? 0 : 1);
const isKeeper = (i: number) => i === 0 || i === 11;

/** Metres covered by one full cycle of two steps. Short when moving sideways or backward. */
export function strideLength(speed: number, forward: number) {
  const l = 0.75 + 0.55 * speed - 0.013 * speed * speed;
  return l * (forward >= 0 ? 0.62 + 0.38 * forward : 0.62 - 0.1 * forward);
}
/** Seconds until the foot meets the ball. */
export const swingTime = (kind: number) => (kind === Shot.Touch ? SWING.touch : kind === Shot.Pass ? SWING.pass : SWING.power);

const f = (n: number = BODIES) => new Float64Array(n);

export class MatchSim {
  time = 0;
  x = f(); z = f(); vx = f(); vz = f();
  /** heading: 0 looks along +Z, a quarter turn along +X */ h = f(); w = f();
  /** smoothed acceleration, for lean */ ax = f(); az = f();
  /** stride cycles walked so far */ phase = f();
  act = new Uint8Array(BODIES); actT = f(); actKind = new Uint8Array(BODIES); /** 0 left, 1 right */ leg = new Uint8Array(BODIES);
  /** save: metres sideways (to the keeper's left when positive) and height of the ball */ diveSide = f(); diveY = f();
  px = f(); pz = f(); ph = f(); pPhase = f();

  bx = 0; by = BALL_R; bz = 0; bvx = 0; bvy = 0; bvz = 0;
  pbx = 0; pby = BALL_R; pbz = 0;
  /** ball orientation and spin */ q = [0, 0, 0, 1]; wx = 0; wy = 0; wz = 0;

  /** who is playing the ball with his feet, or -1 */ owner = -1;
  /** who has it in his hands, or -1 */ held = -1;
  last = 0; lastTeam = 0;
  restart: number = Restart.None; stage: number = Stage.Play; taker = -1;
  stats = { passes: 0, completed: 0, shots: 0, saves: 0, goals: 0, throws: 0, corners: 0, goalKicks: 0, tackles: 0 };

  private seed: number;
  private tick = 0;
  private tx = f(); private tz = f(); private vmax = f(); private cool = f();
  /** 1 while a side has the ball, easing over */ private poss = [1, 0];
  private hold = 0; private touched = 0; private stageT = 0; private spotX = 0; private spotZ = 0;
  private want = -1; private mate = -1; private aimX = 0; private aimZ = 0; private wantT = 0;
  private receiver = -1; private chase = [-1, -1]; private presser = -1; private tackleT = 0; private sinceShot = 0; private loose = 0;
  private runner = -1; private runT = 0; private runX = 0; private runZ = 0;
  private dirX = 1; private dirZ = 0;
  private saveIn = -1; private saver = -1; private saveX = 0; private saveY = 0; private saveZ = 0; private saveCatch = false; private diveV = 0;
  private path = f(3 * 80); private inNet = false;

  constructor(seed = 7) {
    this.seed = seed;
    for (let i = 0; i < PLAYERS; i++) {
      const t = teamOf(i), s = t ? -1 : 1, b = SHAPES[t][i - t * 11];
      this.x[i] = b[0] * s * (b[0] > 0 ? 0.2 : 1); this.z[i] = b[1] * s; this.h[i] = (s * Math.PI) / 2;
    }
    this.x[9] = -0.7; this.z[9] = 0;
    this.x[REFEREE] = -7; this.z[REFEREE] = 7;
    this.x[LINESMAN_A] = 20; this.z[LINESMAN_A] = HW + 1; this.h[LINESMAN_A] = Math.PI;
    this.x[LINESMAN_B] = -20; this.z[LINESMAN_B] = -HW - 1;
    this.tx.set(this.x); this.tz.set(this.z);
    this.owner = 9;
    this.keep();
  }

  private rnd() {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  private keep() {
    this.px.set(this.x); this.pz.set(this.z); this.ph.set(this.h); this.pPhase.set(this.phase);
    this.pbx = this.bx; this.pby = this.by; this.pbz = this.bz;
  }
  private toBall(i: number) { return hyp(this.bx - this.x[i], this.bz - this.z[i]); }
  private nearestFoe(x: number, z: number, team: number) {
    let best = 1e9;
    for (let i = (1 - team) * 11, n = i + 11; i < n; i++) best = Math.min(best, hyp(this.x[i] - x, this.z[i] - z));
    return best;
  }

  step() {
    this.keep();
    this.time += DT; this.tick++; this.sinceShot += DT; this.stageT += DT;
    const side = this.owner >= 0 ? teamOf(this.owner) : this.held >= 0 ? teamOf(this.held) : this.restart !== Restart.None ? teamOf(this.taker) : this.lastTeam;
    for (let t = 0; t < 2; t++) this.poss[t] += ((t === side ? 1 : 0) - this.poss[t]) * DT * 1.1;

    if (this.tick % 6 === 1) { this.think(); if (this.owner < 0 && this.held < 0) this.predict(); }
    if (this.restart !== Restart.None) this.runRestart();
    else if (this.held >= 0) this.keeperHolds();
    else if (this.owner >= 0) this.playBall();
    else this.contest();
    this.steer();
    this.actions();
    this.moveBall();
    this.save();
    if (this.restart === Restart.None && this.held < 0 && this.saveIn < 0) this.checkOut();
  }

  /* ---------------------------------------------------------------- shape: where everybody wants to be */
  private think() {
    const { x, z, tx, tz, vmax, bx, bz } = this;
    for (let t = 0; t < 2; t++) {
      const s = t ? -1 : 1, own = t * 11, foe = (1 - t) * 11, k = this.poss[t], b = bx * s, bw = bz * s;
      // Offside line: the second-last man of the other side.
      let a1 = -1e9, a2 = -1e9;
      for (let j = foe; j < foe + 11; j++) { const u = x[j] * s; if (u > a1) { a2 = a1; a1 = u; } else if (u > a2) a2 = u; }
      const line = Math.max(a2, b, 0) - 0.4;
      for (let n = 0; n < 11; n++) {
        const i = own + n, shape = SHAPES[t][n], fx = shape[0], fz = shape[1];
        let gx: number, gz: number;
        if (n === 0) {
          // On the line between ball and goal, further out the further the ball is away.
          const far = HL + b, out = clamp(1 + far * 0.13, 1.4, 13), ang = Math.atan2(bw, Math.max(far, 1));
          gx = -HL + out * Math.cos(ang); gz = clamp(out * Math.sin(ang), -4.5, 4.5);
          vmax[i] = 5.5;
        } else {
          gx = fx + b * (n >= 5 ? 0.62 : 0.56) + (k * 15 - 5);
          gz = fz * (0.7 + 0.32 * k) + bw * (0.36 - 0.18 * k);
          if (n < 5) gx = Math.min(gx, b * 0.8 + 6 * k - (b < -20 ? 0 : 5));
          gx = Math.max(gx, -HL + (n < 5 ? 9 : 14));
          // Mark whoever is in this man's area, goal side.
          if (k < 0.6 && b < 22) {
            let m = -1, md = 10;
            for (let j = foe + 1; j < foe + 11; j++) { const d = hyp(x[j] * s - gx, z[j] * s - gz) + (j === this.owner ? 4 : 0); if (d < md) { md = d; m = j; } }
            if (m >= 0) {
              const mark = (1 - k) * 0.62 * (1 - md / 13), mx = x[m] * s, mz = z[m] * s, gd = hyp(mx + HL, mz) + 0.1;
              gx += (mx - ((mx + HL) / gd) * 1.8 - gx) * mark; gz += (mz - (mz / gd) * 1.8 - gz) * mark;
            }
          }
          // Nobody stands still: everyone keeps adjusting by a few steps.
          const p = this.time * (0.42 + (i % 5) * 0.05) + i * 1.7;
          gx += Math.sin(p) * 1.9; gz += Math.cos(p * 0.83 + i) * 1.9;
          if (i === this.runner) { gx = this.runX * s; gz = this.runZ * s; }
          if (n >= 5) gx = Math.min(gx, Math.max(line, b));
          vmax[i] = i === this.runner ? 7.4 : 5.6 + (i % 4) * 0.25;
        }
        tx[i] += (clamp(gx, -HL + 0.6, HL - 2) * s - tx[i]) * 0.3; tz[i] += (clamp(gz, -HW + 1.4, HW - 1.4) * s - tz[i]) * 0.3;
      }
    }

    // One attacker at a time breaks forward.
    this.runT -= 0.1;
    if (this.runT <= 0) {
      const t = this.poss[0] > 0.5 ? 0 : 1, s = t ? -1 : 1, i = t * 11 + 5 + Math.floor(this.rnd() * 6);
      this.runT = 1.6 + this.rnd() * 1.6;
      if (this.poss[t] > 0.6 && i !== this.owner && i !== this.receiver) {
        this.runner = i; this.runX = clamp(x[i] * s + 12 + this.rnd() * 10, -HL, HL - 6) * s; this.runZ = clamp(z[i] * 0.7 + (this.rnd() - 0.5) * 16, -HW + 3, HW - 3);
      } else this.runner = -1;
    }

    // Closing down: the nearest man goes to the ball, the rest hold their places.
    this.presser = -1;
    if (this.owner >= 0) {
      const t = 1 - teamOf(this.owner), s = t ? -1 : 1; let best = 1e9;
      for (let i = t * 11 + 1; i < t * 11 + 11; i++) { const d = this.toBall(i) + (x[i] * s > bx * s ? 3 : 0); if (d < best) { best = d; this.presser = i; } }
    }

    // Officials. The referee trails play on the diagonal; the assistants keep level with the last defender.
    const r = REFEREE, s = this.poss[0] > 0.5 ? 1 : -1;
    const rx = clamp(bx - s * 9, -38, 38), rz = clamp(bz * 0.72 + (bz > 0 ? -9 : 9) * (0.6 + 0.4 * Math.sin(this.time * 0.2)), -24, 24);
    tx[r] += (rx + Math.sin(this.time * 0.6) - tx[r]) * 0.2; tz[r] += (rz - tz[r]) * 0.2; vmax[r] = 5.8;
    for (let o = 0; o < 2; o++) {
      const i = OFFICIALS[o][0], t = OFFICIALS[o][1], g = t ? 1 : -1; let a = 0, b = 0;
      for (let j = t * 11; j < t * 11 + 11; j++) { const u = x[j] * g; if (u > a) { b = a; a = u; } else if (u > b) b = u; }
      const lx = clamp(Math.max(b, bx * g) + Math.sin(this.time * 0.5 + t) * 0.9, 0.5, HL - 0.5);
      tx[i] += (lx * g - tx[i]) * 0.25; tz[i] = (HW + 1) * (t ? 1 : -1); vmax[i] = 6.4;
    }
  }

  /* ---------------------------------------------------------------- loose ball */
  /** Where the ball will be over the next four seconds, and who gets there first. */
  private predict() {
    const p = this.path, h = 0.05;
    let x = this.bx, y = this.by, z = this.bz, vx = this.bvx, vy = this.bvy, vz = this.bvz;
    for (let k = 0; k < 80; k++) {
      if (y > BALL_R + 0.01 || vy > 0.3) {
        vy -= G * h; y += vy * h;
        if (y < BALL_R) { y = BALL_R; if (vy < -1.1) { vy *= -0.52; vx *= 0.76; vz *= 0.76; } else vy = 0; }
      } else { const v = hyp(vx, vz), n = Math.max(0, v - (0.9 + 0.02 * v * v) * h); if (v > 0) { vx *= n / v; vz *= n / v; } }
      x += vx * h; z += vz * h;
      p[k * 3] = x; p[k * 3 + 1] = y; p[k * 3 + 2] = z;
    }
    for (let t = 0; t < 2; t++) {
      let best = 1e9; this.chase[t] = -1;
      for (let i = t * 11; i < t * 11 + 11; i++) {
        if (this.cool[i] > 0.25 || this.act[i] === Act.Dive) continue;
        let when = 1e9;
        for (let k = 1; k < 80; k++) {
          const qx = p[k * 3], qz = p[k * 3 + 2];
          if (p[k * 3 + 1] > 0.75 || Math.abs(qx) > HL || Math.abs(qz) > HW) continue;
          if (isKeeper(i) && (Math.abs(qx) < HL - 15 || Math.abs(qz) > 17 || qx * (t ? 1 : -1) < 0)) continue;
          const d = hyp(qx - this.x[i], qz - this.z[i]), T = (k + 1) * h;
          if (d < 0.5 + Math.max(0, T - 0.15) * 5.6) { when = T; break; }
        }
        // A ball that nobody reaches in time is still chased by whoever is nearest.
        if (when > 1e8) when = 5 + hyp(p[237] - this.x[i], p[239] - this.z[i]) * 0.2 + (isKeeper(i) ? 6 : 0);
        if (i === this.receiver) when -= 0.45;
        if (when < best) { best = when; this.chase[t] = i; }
      }
    }
  }
  /** The first point on the ball's path that this man can reach. */
  private meet(i: number) {
    const p = this.path; let k = 0;
    for (; k < 79; k++) if (p[k * 3 + 1] < 0.75 && hyp(p[k * 3] - this.x[i], p[k * 3 + 2] - this.z[i]) < 0.4 + Math.max(0, (k + 1) * 0.05 - 0.1) * 5.4) break;
    const near = this.toBall(i) < 2;
    this.go(i, near ? this.bx + this.bvx * 0.18 : p[k * 3], near ? this.bz + this.bvz * 0.18 : p[k * 3 + 2], 7.2, 0.18);
  }
  private go(i: number, x: number, z: number, v: number, slack = 0) {
    // Run through the point instead of stopping on it.
    const dx = x - this.x[i], dz = z - this.z[i], d = hyp(dx, dz) || 1;
    this.tx[i] = x + (dx / d) * slack * 4; this.tz[i] = z + (dz / d) * slack * 4; this.vmax[i] = v;
  }
  private contest() {
    this.loose += DT;
    for (let t = 0; t < 2; t++) {
      const i = this.chase[t];
      if (i >= 0 && (t === this.lastTeam || this.loose > 0.25)) this.meet(i);
    }
    let best = -1, bd = 0.72;
    for (let i = 0; i < PLAYERS; i++) {
      if (this.cool[i] > 0 || this.act[i] === Act.Dive) continue;
      const d = this.toBall(i), top = isKeeper(i) && Math.abs(this.x[i]) > HL - 16 ? 2.1 : 1.35;
      if (this.by < top && d < bd) { bd = d; best = i; }
    }
    if (best < 0) return;
    const v = hyp(this.bvx, this.bvz), t = teamOf(best);
    if (isKeeper(best) && this.saveIn >= 0) return;
    if (isKeeper(best) && t !== this.lastTeam && Math.abs(this.x[best]) > HL - 16 && Math.abs(this.z[best]) < 18) {
      if (this.by <= 0.6) this.start(best, Act.Pickup);
      this.take(best);
      return;
    }
    if (v > 17) { // too fast to control: it comes off him
      const a = Math.atan2(this.bvx, this.bvz) + (this.rnd() - 0.5) * 2.2;
      this.bvx = Math.sin(a) * v * 0.3; this.bvz = Math.cos(a) * v * 0.3; this.bvy = 1.6;
      if (Math.abs(this.bx) > HL - 20) this.bvx = -Math.sign(this.bx) * Math.abs(this.bvx); // never back toward the goal this.cool[best] = 0.5; this.last = best; this.lastTeam = t; this.saveIn = -1; this.predict();
      return;
    }
    if (best === this.receiver) this.stats.completed++;
    this.saveIn = -1;
    this.claim(best);
    // First touch: the pace comes off the ball, and it is set down a stride ahead.
    this.aimDribble(best);
    this.push(best, clamp(hyp(this.vx[best], this.vz[best]) * 0.95, 1, 5) + 0.5);
    if (this.by > 0.3) { this.bvx *= 0.7; this.bvz *= 0.7; this.bvy = Math.min(this.bvy, 0) * 0.2; }
  }
  private claim(i: number) {
    this.owner = i; this.last = i; this.lastTeam = teamOf(i); this.receiver = -1; this.want = -1; this.loose = 0;
    this.hold = 0.35 + this.rnd() * 1.5; this.tackleT = 0.5; this.touched = 0;
  }

  /* ---------------------------------------------------------------- on the ball */
  /** Direction to run with the ball: toward goal, around opponents, away from the lines. */
  private aimDribble(i: number) {
    const s = teamOf(i) ? -1 : 1, { x, z } = this;
    let dx = s * 1.1, dz = clamp(-z[i] * 0.02, -0.5, 0.5) * smooth(x[i] * s, 5, 30);
    if (x[i] * s > HL - 14) dz -= Math.sign(z[i]) * 0.7 * smooth(Math.abs(z[i]), 6, 14);
    for (let j = (1 - teamOf(i)) * 11, n = j + 11; j < n; j++) {
      const ox = x[i] - x[j], oz = z[i] - z[j], d = hyp(ox, oz);
      if (d < 9 && d > 0.01) { const k = (1 - d / 9) ** 2 * 2.4; dx += (ox / d) * k; dz += (oz / d) * k; }
    }
    dz -= Math.sign(z[i]) * 2.4 * smooth(Math.abs(z[i]), HW - 6, HW - 1.5);
    dx -= Math.sign(x[i]) * 2.6 * smooth(Math.abs(x[i]), HL - 8, HL - 2);
    const l = hyp(dx, dz) || 1;
    this.dirX += (dx / l - this.dirX) * 0.5; this.dirZ += (dz / l - this.dirZ) * 0.5;
    const m = hyp(this.dirX, this.dirZ);
    if (m > 0.05) { this.dirX /= m; this.dirZ /= m; } else { this.dirX = dx / l; this.dirZ = dz / l; }
  }
  /** Knock the ball along the dribbling direction, never more than about 65 degrees off the way he is running. */
  private push(i: number, speed: number) {
    let a = Math.atan2(this.dirX, this.dirZ);
    if (hyp(this.vx[i], this.vz[i]) > 1.2) { const m = Math.atan2(this.vx[i], this.vz[i]); a = m + clamp(wrapAngle(a - m), -1.15, 1.15); }
    if (Math.abs(this.bx) > HL - 4 && Math.sin(a) * this.bx > 0) a = -a; // along the goal line, not over it
    this.bvx = Math.sin(a) * speed; this.bvz = Math.cos(a) * speed; this.touched = 0;
    if (this.act[i] === Act.None) { this.start(i, Act.Kick, Shot.Touch); this.actT[i] = SWING.touch; }
  }
  private start(i: number, act: number, kind = 0) {
    this.act[i] = act; this.actT[i] = 0; this.actKind[i] = kind;
    if (act !== Act.Kick) return;
    // The leg that will be off the ground when it meets the ball; standing still, the one on the ball's side.
    const v = hyp(this.vx[i], this.vz[i]), h = this.h[i], lat = (this.bx - this.x[i]) * Math.cos(h) - (this.bz - this.z[i]) * Math.sin(h);
    const at = this.phase[i] + (v / strideLength(v, 1)) * (kind === Shot.Touch ? 0 : swingTime(kind));
    this.leg[i] = v > 1.6 ? (at - Math.floor(at) > 0.52 ? 0 : 1) : lat > 0 ? 0 : 1;
  }

  private playBall() {
    const i = this.owner, t = teamOf(i), s = t ? -1 : 1, d = this.toBall(i), v = hyp(this.vx[i], this.vz[i]);
    this.touched += DT; this.hold -= DT; this.tackleT -= DT;
    if (d > 3.2) { this.owner = -1; this.want = -1; this.loose = 0; this.predict(); return; }

    const foe = this.nearestFoe(this.x[i], this.z[i], t);
    if (this.want >= 0) { this.strike(i, d); if (this.owner !== i) return; } else {
      if (this.tick % 6 === 0) this.aimDribble(i);
      const pace = foe > 7 ? 5.9 : foe > 3 ? 4.9 : 3.9;
      // Chase the ball, a little to its near side, so it stays in front of him.
      this.go(i, this.bx + this.bvx * 0.12, this.bz + this.bvz * 0.12, pace + (d > 1 ? 1.2 : 0), 0.35);
      if (d < 0.68 && this.touched > 0.34) this.push(i, Math.min(Math.max(v, 1.7) * 1.03 + 0.55, pace + 0.9));
      if (this.tick % 9 === 0 && this.hold < 0.9) this.decide(i, foe);
    }

    // Too close to goal: the keeper comes out and drops on it.
    const k = (1 - t) * 11;
    if (hyp(HL * s - this.bx, this.bz) < 11 && this.act[k] === Act.None && !isKeeper(i)) {
      this.go(k, this.bx + this.bvx * 0.25, this.bz + this.bvz * 0.25, 6.5);
      if (this.toBall(k) < 0.85 && this.act[i] !== Act.Kick) { this.start(k, Act.Pickup); this.take(k); this.cool[i] = 1; return; }
    }

    const p = this.presser;
    if (p < 0 || isKeeper(i) || teamOf(p) === t) return;
    const pd = this.toBall(p);
    if (this.tackleT <= 0 && pd < 1.25 && this.act[i] !== Act.Kick) {
      this.tackleT = 0.55;
      if (this.rnd() < (pd < d ? 0.5 : 0.24)) { this.stats.tackles++; this.cool[i] = 0.9; this.claim(p); this.aimDribble(p); this.push(p, 3.2); return; }
    }
    // Jockey goal side, then step in.
    const gx = HL * s - this.bx, gz = -this.bz, gl = hyp(gx, gz) || 1, off = this.tackleT < 0.2 ? 0.45 : 1.5;
    this.go(p, this.bx + (gx / gl) * off + this.vx[i] * 0.25, this.bz + (gz / gl) * off + this.vz[i] * 0.25, 6.8);
  }

  /** Clear metres on both sides of a pass, taking into account how far each opponent can step in. */
  private lane(ax: number, az: number, bx: number, bz: number, team: number, speed: number, skipKeeper: boolean) {
    const dx = bx - ax, dz = bz - az, l = hyp(dx, dz) || 1; let best = 9;
    for (let j = (1 - team) * 11 + (skipKeeper ? 1 : 0), n = (1 - team) * 11 + 11; j < n; j++) {
      const u = ((this.x[j] - ax) * dx + (this.z[j] - az) * dz) / l;
      if (u < 0.4 || u > l + 1) continue;
      const w = Math.abs((this.x[j] - ax) * dz - (this.z[j] - az) * dx) / l;
      best = Math.min(best, w - Math.max(0, u / speed - 0.25) * 2.4);
    }
    return best;
  }
  private decide(i: number, foe: number) {
    const t = teamOf(i), s = t ? -1 : 1, { x, z, vx, vz } = this, X = x[i], Z = z[i], goal = hyp(HL - X * s, Z);
    const hx = Math.sin(this.h[i]), hz = Math.cos(this.h[i]);
    if (goal < 28 && HL - X * s > 4 && Math.abs(Z) < 18 && this.sinceShot > 7 && this.saveIn < 0 && hx * s > 0.2 && (x[(1 - t) * 11] - X) * s > 5) {
      if (this.lane(this.bx, this.bz, HL * s, Z * 0.1, t, 24, true) > 0.4 && this.rnd() < 0.7) { this.intend(Shot.Shoot, -1, HL * s, Z * 0.1); return; }
    }
    let best = -1, top = -1e9, kind: number = Shot.Pass, bx = 0, bz = 0;
    for (let j = t * 11; j < t * 11 + 11; j++) {
      if (j === i) continue;
      const T = hyp(x[j] - X, z[j] - Z) / 10 + 0.3;
      const gx = clamp(x[j] + vx[j] * T * 0.8, -HL + 2, HL - 2.5), gz = clamp(z[j] + vz[j] * T * 0.8, -HW + 1.6, HW - 1.6);
      const D = hyp(gx - X, gz - Z);
      if (D < 5 || D > 46) continue;
      if (isKeeper(j) && (D > 28 || foe > 5 || Math.abs(X) > 44)) continue;
      const lane = this.lane(this.bx, this.bz, gx, gz, t, 9, false), open = Math.min(8, this.nearestFoe(gx, gz, t)), up = (gx - X) * s, face = ((gx - X) * hx + (gz - Z) * hz) / D;
      const loft = lane < 1 && D > 19 && open > 3.5;
      if ((lane < 0.9 && !loft) || face < -0.35) continue;
      const score = Math.min(lane, 4) * 0.5 + open * 0.3 + up * 0.1 - Math.abs(D - 16) * 0.045 + face * 1.1 + this.rnd() * 1.6 + (j === this.runner ? 2 : 0) - (loft ? 1.3 : 0) - (isKeeper(j) ? 1.5 : 0);
      if (score > top) { top = score; best = j; kind = loft ? Shot.Loft : Shot.Pass; bx = gx; bz = gz; }
    }
    // Pickier early on; less so the longer he has it and the closer an opponent is.
    if (best >= 0 && top > 3.5 + clamp(this.hold, -2, 1) * 1.3 - (foe < 2.5 ? 1.2 : 0)) this.intend(kind, best, bx, bz);
  }
  private intend(kind: number, mate: number, x: number, z: number) { this.want = kind; this.mate = mate; this.aimX = x; this.aimZ = z; this.wantT = 0; }

  /** Run on to the ball, swing, and send it at the moment the foot arrives. */
  private strike(i: number, d: number) {
    const kind = this.want, swing = swingTime(kind);
    this.wantT += DT;
    const dx = this.aimX - this.bx, dz = this.aimZ - this.bz, l = hyp(dx, dz) || 1;
    // Stand behind the ball as seen from the target.
    this.go(i, this.bx + this.bvx * 0.15 - (dx / l) * 0.42, this.bz + this.bvz * 0.15 - (dz / l) * 0.42, this.restart !== Restart.None ? 4.2 : 4.6 + (d > 0.8 ? 1.8 : 0), 0.08);
    if (this.act[i] !== Act.Kick || this.actKind[i] !== kind) {
      const err = Math.abs(wrapAngle(Math.atan2(dx, dz) - this.h[i]));
      // How fast he is gaining on the ball decides when to swing.
      const gain = ((this.vx[i] - this.bvx) * (this.bx - this.x[i]) + (this.vz[i] - this.bvz) * (this.bz - this.z[i])) / (d || 1);
      if (d < 0.66 + Math.max(0, gain) * swing * 0.9 && (err < 1.1 || this.wantT > 0.7)) this.start(i, Act.Kick, kind);
      else if (this.wantT > 2.2 && this.restart === Restart.None) { this.want = -1; this.hold = 0.3; }
      return;
    }
    if (this.actT[i] < swing) return;
    if (d > 0.95) { // out of reach: carry on and try again
      if (this.wantT > 2.2) { this.want = -1; this.hold = 0.2; } else this.actT[i] = swing - DT;
      return;
    }
    this.send(i, kind);
  }
  private send(i: number, kind: number) {
    const m = this.mate;
    this.owner = -1; this.want = -1; this.cool[i] = 0.7; this.last = i; this.lastTeam = teamOf(i); this.loose = 0; this.receiver = m;
    this.restart = Restart.None; this.stage = Stage.Play; this.taker = -1;
    if (kind === Shot.Shoot) { this.shoot(i); return; }
    this.stats.passes++;
    let gx = this.aimX, gz = this.aimZ;
    if (m >= 0) {
      const T = hyp(this.x[m] - this.bx, this.z[m] - this.bz) / 10 + 0.25;
      gx = clamp(this.x[m] + this.vx[m] * T * 0.75, -HL + 2, HL - 2.5); gz = clamp(this.z[m] + this.vz[m] * T * 0.75, -HW + 1.6, HW - 1.6);
    }
    gx += (this.rnd() - 0.5) * 1.1; gz += (this.rnd() - 0.5) * 1.1;
    const dx = gx - this.bx, dz = gz - this.bz, D = hyp(dx, dz) || 1;
    if (kind === Shot.Loft) {
      // Comes down a few metres short and runs on.
      const a = 0.62, v = Math.sqrt((Math.max(D - 5, 12) * G) / Math.sin(2 * a));
      this.fly((dx / D) * v * Math.cos(a), v * Math.sin(a), (dz / D) * v * Math.cos(a));
    } else {
      const v = Math.sqrt((4.6 * 4.6 + 45) * Math.exp(0.04 * D) - 45);
      this.fly((dx / D) * v, 0, (dz / D) * v);
    }
    this.predict();
  }
  private fly(vx: number, vy: number, vz: number) { this.bvx = vx; this.bvy = vy; this.bvz = vz; }

  /* ---------------------------------------------------------------- shots and saves */
  private shoot(i: number) {
    const s = teamOf(i) ? -1 : 1, k = teamOf(i) ? 0 : 11, kz = this.z[k], speed = 21 + this.rnd() * 4;
    this.stats.shots++; this.sinceShot = 0; this.receiver = -1;
    const plane = this.x[k] - s * 0.45, T = hyp(plane - this.bx, kz - this.bz) / speed, y = 0.25 + this.rnd() * 1.5;
    if (this.rnd() < 0.3) {
      const g = (this.rnd() < 0.5 ? -1 : 1) * (4.9 + this.rnd() * 1.8), W = hyp(HL * s - this.bx, g - this.bz) / speed;
      this.fly((HL * s - this.bx) / W, (y * 0.5 - this.by) / W + 0.5 * G * W, (g - this.bz) / W);
      this.saver = this.saveIn = -1;
    } else {
      // The keeper sees it late and covers about four metres a second, so it goes where he can still get to.
      const reach = clamp((T - 0.3) * 4.4, 0.25, 2.5), off = (this.rnd() < 0.5 ? -1 : 1) * reach * (0.45 + 0.55 * this.rnd()), zg = clamp(kz + off, -3.3, 3.3);
      this.fly((plane - this.bx) / T, (y - this.by) / T + 0.5 * G * T, (zg - this.bz) / T);
      this.saver = k; this.saveIn = T; this.saveX = plane; this.saveY = y; this.saveZ = zg; this.saveCatch = Math.abs(off) < 0.8 || this.rnd() < 0.45;
    }
    this.predict();
  }
  private save() {
    const k = this.saver;
    if (this.saveIn < 0 || k < 0) return;
    this.saveIn -= DT;
    // He sets himself, then goes.
    if (this.act[k] !== Act.Dive) {
      this.go(k, this.x[k], this.z[k], 0.5);
      if (this.saveIn <= DIVE_REACH) {
        const off = this.saveZ - this.z[k];
        this.start(k, Act.Dive); this.actT[k] = Math.max(0, DIVE_REACH - this.saveIn);
        this.diveSide[k] = Math.cos(this.h[k]) * (this.saveX - this.x[k]) - Math.sin(this.h[k]) * off;
        this.diveY[k] = this.saveY;
        // His feet cover what his body and arms cannot.
        this.diveV = (Math.sign(off) * Math.max(0, Math.abs(off) - 1.55 * smooth(Math.abs(off), 0.4, 1.7))) / Math.max(0.3, this.saveIn);
      }
    }
    if (this.saveIn > 0) return;
    this.stats.saves++; this.saveIn = -1; this.saver = -1; this.last = k; this.lastTeam = teamOf(k); this.owner = -1;
    if (this.saveCatch) { this.take(k); return; }
    // Pushed away, wide of the goal.
    const out = teamOf(k) ? -1 : 1, side = Math.sign(this.saveZ - this.z[k]) || 1;
    this.fly(out * (Math.abs(this.saveZ) > 2.6 && this.rnd() < 0.6 ? -3 : 1.5 + this.rnd() * 5), 1.5 + this.rnd() * 1.5, side * (6 + this.rnd() * 4));
    this.cool[k] = 1; this.loose = 0.3; this.predict();
  }
  private take(i: number) { this.held = i; this.owner = -1; this.want = -1; this.receiver = -1; this.stageT = 0; this.last = i; this.lastTeam = teamOf(i); }

  /** Keeper with the ball in his hands: gets up, walks out, rolls it to his feet and passes. */
  private keeperHolds() {
    const k = this.held, s = teamOf(k) ? -1 : 1;
    if (this.act[k] !== Act.None) { this.go(k, this.x[k], this.z[k], 0.3); this.stageT = 0; return; }
    this.go(k, -(HL - 11) * s, clamp(this.z[k], -7, 7) * 0.6, 2.6);
    if (this.stageT < 3.2) return;
    this.held = -1; this.claim(k); this.hold = 0.4;
    this.fly(this.vx[k] + s * 1.4, 0, this.vz[k]); this.touched = -0.2;
  }

  /* ---------------------------------------------------------------- restarts */
  private checkOut() {
    const { bx, bz } = this, overZ = Math.abs(bz) > HW + BALL_R, overX = Math.abs(bx) > HL + BALL_R;
    if (!overZ && !overX) return;
    const net = overX && Math.abs(bz) < GOAL_HALF && this.by < GOAL_H;
    if (net) this.stats.goals++;
    this.owner = -1; this.want = -1; this.receiver = -1; this.mate = -1; this.next(Stage.Fetch);
    let t = 1 - this.lastTeam;
    if (overX) {
      const defends = bx > 0 ? 1 : 0, s = Math.sign(bx), w = Math.sign(bz) || 1;
      if (this.lastTeam !== defends || net) {
        this.restart = Restart.GoalKick; this.stats.goalKicks++; this.taker = defends * 11; this.spotX = s * (HL - 5.2); this.spotZ = w * 5;
        return;
      }
      this.restart = Restart.Corner; this.stats.corners++; t = 1 - defends; this.spotX = s * (HL - 0.45); this.spotZ = w * (HW - 0.45);
    } else { this.restart = Restart.Throw; this.stats.throws++; this.spotX = clamp(bx, -HL + 1, HL - 1); this.spotZ = Math.sign(bz) * (HW + 0.3); }
    let best = 1e9;
    for (let i = t * 11 + 1; i < t * 11 + 11; i++) { const d = this.toBall(i); if (d < best) { best = d; this.taker = i; } }
  }
  private next(stage: number) { this.stage = stage; this.stageT = 0; }
  private runRestart() {
    const i = this.taker, { x, z } = this, d = this.toBall(i), kick = this.restart !== Restart.Throw;
    // Never seen in hours of play, but a match without end must not wait for one man.
    if (this.stageT > 20) { this.restart = Restart.None; this.next(Stage.Play); this.taker = -1; if (this.held < 0) { this.owner = -1; this.predict(); } return; }
    if (this.stage === Stage.Fetch) {
      // Round the goal, not through its net.
      const w = Math.sign(this.bz) || 1;
      if (Math.abs(this.bx) > HL - 0.5 && Math.abs(this.bz) > GOAL_HALF && Math.abs(x[i]) < HL + 0.6 && z[i] * w < 4.5) this.go(i, Math.sign(this.bx) * (HL - 0.8), w * 5.6, 5.2);
      else this.go(i, this.bx + this.bvx * 0.3, this.bz + this.bvz * 0.3, d > 6 ? 5.6 : 3.6);
      if (d < 0.62 && this.by < 0.5 && this.act[i] === Act.None) { this.start(i, Act.Pickup); this.take(i); this.next(Stage.Carry); }
      return;
    }
    if (this.stage === Stage.Carry) {
      if (this.act[i] === Act.Pickup && this.actT[i] < PICKUP * 0.8) { this.go(i, x[i], z[i], 0.3); this.stageT = 0; return; }
      if (Math.abs(x[i]) > HL + 0.4 && Math.abs(z[i]) < 9) this.go(i, Math.sign(x[i]) * (HL - 0.6), Math.sign(z[i]) * Math.max(5.4, Math.abs(z[i])), 4);
      else this.go(i, this.spotX, this.spotZ, 4.4);
      const to = hyp(this.spotX - x[i], this.spotZ - z[i]);
      if (to < 0.35 || (this.stageT > 14 && to < 1.5)) this.next(Stage.Ready);
      return;
    }
    if (this.stage === Stage.Ready) {
      this.go(i, this.spotX, this.spotZ, 0.6);
      if (this.stageT < DT * 1.5 || this.mate < 0) this.mate = kick ? this.mateFor(i, this.restart === Restart.Corner ? 7 : 14, this.restart === Restart.Corner ? 24 : 46) : this.mateFor(i, 6, 20);
      this.aimX = x[this.mate]; this.aimZ = z[this.mate];
      if (this.stageT > (kick ? 0.5 : 1)) { this.start(i, kick ? Act.Place : Act.Throw); this.next(Stage.Release); }
      return;
    }
    const m = this.mate;
    this.aimX = x[m]; this.aimZ = z[m];
    if (this.stage === Stage.Release) {
      this.go(i, x[i], z[i], 0.3);
      if (kick) {
        if (this.actT[i] > PLACE_DROP && this.held === i) { this.held = -1; this.fly(0, 0, 0); }
        if (this.act[i] !== Act.Place) this.next(Stage.Back);
        return;
      }
      if (this.actT[i] < THROW_RELEASE) return;
      const gx = clamp(x[m] + this.vx[m] * 0.8, -HL + 2, HL - 2), gz = clamp(z[m] + this.vz[m] * 0.8, -HW + 2, HW - 2);
      const dx = gx - this.bx, dz = gz - this.bz, D = hyp(dx, dz) || 1, T = 0.45 + D * 0.045, run = Math.max(D - 1.5, 2) / T;
      this.held = -1; this.fly((dx / D) * run, (BALL_R - this.by) / T + 0.5 * G * T, (dz / D) * run);
      this.cool[i] = 1; this.last = i; this.lastTeam = teamOf(i); this.receiver = m; this.loose = 0; this.restart = Restart.None; this.taker = -1; this.next(Stage.Play); this.predict();
      return;
    }
    // Step back, look up, run in.
    const dx = this.aimX - this.bx, dz = this.aimZ - this.bz, D = hyp(dx, dz) || 1;
    if (this.want < 0) {
      this.go(i, this.bx - (dx / D) * 2.6, this.bz - (dz / D) * 2.6, 2.2);
      if (this.stageT > 2.6) this.intend(D > 24 ? Shot.Loft : Shot.Pass, m, this.aimX, this.aimZ);
      return;
    }
    this.strike(i, d);
  }
  /** A free team-mate at a sensible distance. */
  private mateFor(i: number, near: number, far: number) {
    const t = teamOf(i); let best = t * 11 + (i === t * 11 + 6 ? 7 : 6), top = -1e9;
    for (let j = t * 11 + 1; j < t * 11 + 11; j++) {
      if (j === i) continue;
      const D = hyp(this.x[j] - this.x[i], this.z[j] - this.z[i]);
      const sc = -Math.max(0, near - D) * 2 - Math.max(0, D - far) + Math.min(6, this.nearestFoe(this.x[j], this.z[j], t)) + this.rnd() * 3 + Math.min(3, this.lane(this.x[i], this.z[i], this.x[j], this.z[j], t, 10, false));
      if (sc > top) { top = sc; best = j; }
    }
    return best;
  }

  /* ---------------------------------------------------------------- bodies */
  private steer() {
    const { x, z, vx, vz, tx, tz, vmax, cool } = this;
    for (let i = 0; i < BODIES; i++) {
      if (cool[i] > 0) cool[i] -= DT;
      const busy = i === this.owner || i === this.taker, keen = busy || i === this.presser || i === this.receiver || i === this.chase[0] || i === this.chase[1];
      const dx = tx[i] - x[i], dz = tz[i] - z[i], d = hyp(dx, dz) || 1e-6;
      // Ease off early enough to stop there; close by it becomes a walk.
      let v = Math.min(vmax[i], Math.sqrt(2 * 2.4 * d), keen ? 0.4 + d * 2.6 : 0.25 + d * 0.62);
      if (d < 0.12) v *= d / 0.12;
      let wx = (dx / d) * v, wz = (dz / d) * v;
      // Give each other room. Part of the push turns into a sidestep, so two men pass instead of blocking each other.
      for (let j = 0; j < BODIES; j++) {
        if (j === i) continue;
        const ox = x[i] - x[j], oz = z[i] - z[j], q = ox * ox + oz * oz, R = i >= PLAYERS || j >= PLAYERS || teamOf(i) === teamOf(j) ? 2.6 : 1.35;
        if (q > R * R || q < 1e-8) continue;
        const o = Math.sqrt(q), k = (1 - o / R) * (busy ? 1 : 3.2);
        wx += ((ox - oz * 0.35) / o) * k; wz += ((oz + ox * 0.35) / o) * k;
      }
      // Look a second ahead: on a collision course, step aside early.
      for (let j = 0; j < BODIES; j++) {
        const ox = x[i] - x[j], oz = z[i] - z[j], q = ox * ox + oz * oz;
        if (j === i || q > 64) continue;
        const ux = vx[i] - vx[j], uz = vz[i] - vz[j], uu = ux * ux + uz * uz, T = -(ox * ux + oz * uz) / (uu + 0.01);
        if (T <= 0 || T > 1 || uu < 1) continue;
        const mx = ox + ux * T, mz = oz + uz * T, m = hyp(mx, mz);
        if (m > 0.95) continue;
        const turn = ox * uz - oz * ux > 0 ? 1 : -1, u = Math.sqrt(uu), k = (1 - m / 0.95) * (1.15 - T) * (busy ? 1.5 : 4);
        wx += (uz / u) * turn * k; wz -= (ux / u) * turn * k;
      }
      if (i === REFEREE) { const ox = x[i] - this.bx, oz = z[i] - this.bz, o = hyp(ox, oz) || 1; if (o < 6) { wx += (ox / o) * (6 - o); wz += (oz / o) * (6 - o); } }
      let gx = (wx - vx[i]) * 4.5, gz = (wz - vz[i]) * 4.5; const g = hyp(gx, gz), top = keen ? 6 : 4.6;
      if (g > top) { gx *= top / g; gz *= top / g; }
      // Players stay on the pitch unless they fetch the ball or take the throw: brake for the line in good time.
      if (i < PLAYERS && i !== this.taker) {
        const rx = HL - 0.2 - Math.abs(x[i]), rz = HW - 0.2 - Math.abs(z[i]), ox = Math.sign(x[i]), oz = Math.sign(z[i]);
        if (vx[i] * ox > 0 && rx < (vx[i] * vx[i]) / 11 + 0.05) gx = Math.min(gx * ox, clamp(-(vx[i] * vx[i]) / (2 * Math.max(rx, 0.12)), -9, 0)) * ox;
        if (vz[i] * oz > 0 && rz < (vz[i] * vz[i]) / 11 + 0.05) gz = Math.min(gz * oz, clamp(-(vz[i] * vz[i]) / (2 * Math.max(rz, 0.12)), -9, 0)) * oz;
      }
      if (this.act[i] === Act.Dive) {
        // The jump carries him sideways; the ground stops him.
        if (this.actT[i] < DIVE_REACH + 0.1) { gz = clamp((this.diveV - vz[i]) * 14, -30, 30); gx = clamp(-vx[i] * 6, -8, 8); } else { gx = -vx[i] * 7; gz = -vz[i] * 7; }
      }
      this.ax[i] += (gx - this.ax[i]) * 0.13; this.az[i] += (gz - this.az[i]) * 0.13;
      vx[i] += gx * DT; vz[i] += gz * DT;
      x[i] += vx[i] * DT; z[i] += vz[i] * DT;
    }
    // Shoulders never pass through each other.
    for (let i = 0; i < BODIES; i++) for (let j = i + 1; j < BODIES; j++) {
      const ox = x[i] - x[j], oz = z[i] - z[j], q = ox * ox + oz * oz;
      if (q >= 0.5 || q < 1e-8) continue;
      const o = Math.sqrt(q), nx = ox / o, nz = oz / o, p = Math.min((0.707 - o) * 0.25, 0.035), r = (vx[i] - vx[j]) * nx + (vz[i] - vz[j]) * nz;
      x[i] += nx * p; z[i] += nz * p; x[j] -= nx * p; z[j] -= nz * p;
      if (r < 0) { const k = Math.min(-r * 0.03, 0.06); vx[i] += nx * k; vz[i] += nz * k; vx[j] -= nx * k; vz[j] -= nz * k; }
    }
    for (let i = 0; i < BODIES; i++) {
      const v = hyp(vx[i], vz[i]), bx = this.bx - x[i], bz = this.bz - z[i], bd = hyp(bx, bz) || 1, run = smooth(v, 2.1, 3.7), n = Math.max(v, 1e-3);
      let want: number;
      if ((i === this.owner && this.want >= 0) || (i === this.taker && this.stage >= Stage.Ready)) want = Math.atan2(this.aimX - x[i], this.aimZ - z[i]);
      else if (this.act[i] === Act.Dive) want = this.h[i];
      else if (this.held === i) want = v > 0.8 ? Math.atan2(vx[i], vz[i]) : Math.atan2(teamOf(i) ? -1 : 1, 0);
      else if ((i === this.owner || i === this.taker) && v > 1) want = Math.atan2(vx[i], vz[i]);
      else want = Math.atan2((bx / bd) * (1 - run) + (vx[i] / n) * run * 1.4, (bz / bd) * (1 - run) + (vz[i] / n) * run * 1.4);
      this.w[i] = clamp(this.w[i] + (clamp(wrapAngle(want - this.h[i]), -1.6, 1.6) * 62 - this.w[i] * 14) * DT, -7, 7);
      this.h[i] += this.w[i] * DT;
      if (v > 0.02) this.phase[i] += hyp(x[i] - this.px[i], z[i] - this.pz[i]) / strideLength(v, (vx[i] * Math.sin(this.h[i]) + vz[i] * Math.cos(this.h[i])) / v);
    }
  }
  private actions() {
    for (let i = 0; i < BODIES; i++) {
      const a = this.act[i];
      if (a === Act.None) continue;
      this.actT[i] += DT;
      const end = a === Act.Kick ? swingTime(this.actKind[i]) + SWING.done : a === Act.Pickup ? PICKUP : a === Act.Place ? PLACE : a === Act.Throw ? THROW : DIVE;
      if (this.actT[i] > end) this.act[i] = Act.None;
    }
  }

  /* ---------------------------------------------------------------- ball */
  private moveBall() {
    if (this.held >= 0) { this.carryBall(this.held); return; }
    const v = hyp(this.bvx, this.bvz), out = Math.abs(this.bx) > HL + 0.2 || Math.abs(this.bz) > HW + 0.2;
    if (this.by > BALL_R + 0.005 || this.bvy > 0.05) {
      this.bvy -= G * DT; this.by += this.bvy * DT;
      if (this.by < BALL_R) {
        this.by = BALL_R;
        if (this.bvy < -1.1) { this.bvy *= -0.52; this.bvx *= 0.76; this.bvz *= 0.76; this.roll(); } else this.bvy = 0;
      }
    } else {
      const n = Math.max(0, v - (0.9 + 0.02 * v * v + (out ? 4.5 : 0)) * DT);
      if (v > 0) { this.bvx *= n / v; this.bvz *= n / v; }
      this.roll();
    }
    this.bx += this.bvx * DT; this.bz += this.bvz * DT;
    if (Math.abs(this.bx) < HL) this.inNet = false;
    else if (Math.abs(this.pbx) < HL) this.inNet = Math.abs(this.bz) < GOAL_HALF && this.by < GOAL_H;
    else if (!this.inNet && Math.abs(this.bx) < HL + 2.1 && Math.abs(this.bz) < GOAL_HALF + 0.2 && Math.abs(this.pbz) >= GOAL_HALF + 0.2) { this.bz = Math.sign(this.pbz) * (GOAL_HALF + 0.2); this.bvz *= -0.2; } // side netting
    const wall = this.inNet ? HL + 1.5 : WALL_X;
    if (Math.abs(this.bx) > wall) { this.bx = Math.sign(this.bx) * wall; this.bvx *= -0.18; this.bvz *= 0.5; }
    if (Math.abs(this.bz) > WALL_Z) { this.bz = Math.sign(this.bz) * WALL_Z; this.bvz *= -0.25; this.bvx *= 0.6; }
    this.turnBall();
  }
  private roll() { this.wx = this.bvz / BALL_R; this.wz = -this.bvx / BALL_R; this.wy *= 0.98; }
  private turnBall() {
    const { q, wx, wy, wz } = this, k = DT * 0.5, a = q[0], b = q[1], c = q[2], d = q[3];
    q[0] = a + k * (wx * d + wy * c - wz * b); q[1] = b + k * (wy * d + wz * a - wx * c); q[2] = c + k * (wz * d + wx * b - wy * a); q[3] = d - k * (wx * a + wy * b + wz * c);
    const l = 1 / Math.hypot(q[0], q[1], q[2], q[3]);
    q[0] *= l; q[1] *= l; q[2] *= l; q[3] *= l;
  }
  /** In the hands the ball eases toward where they are; the arms are drawn reaching for it. */
  private carryBall(i: number) {
    const s = Math.sin(this.h[i]), c = Math.cos(this.h[i]), a = this.act[i], t = this.actT[i];
    let fw = 0.36, up = 1.12, left = 0, k = 9;
    if (a === Act.Pickup) {
      const g = smooth(t, PICKUP_GRAB, PICKUP);
      // Until the hands are there it only settles in front of his feet.
      fw = 0.42 - 0.06 * g; up = BALL_R + (1.12 - BALL_R) * g; k = t < PICKUP_GRAB ? 6 : 16;
    } else if (a === Act.Place) { const g = smooth(t, 0, PLACE_DROP); fw = 0.36 + 0.08 * g; up = 1.12 + (BALL_R - 1.12) * g; k = 22; }
    else if (a === Act.Throw) { const g = smooth(t, 0, 0.42), r = smooth(t, 0.44, THROW_RELEASE); fw = 0.36 - 0.52 * g + 0.6 * r; up = 1.12 + 0.88 * g + 0.02 * r; k = 24; }
    else if (a === Act.Dive) {
      const g = smooth(t, DIVE_DOWN, DIVE - 0.1), big = smooth(Math.abs(this.diveSide[i]), 0.4, 1.7);
      left = Math.sign(this.diveSide[i]) * big * 1.35 * (1 - g); up = 1.12 + (0.2 + 0.9 * (1 - big) - 1.12) * (1 - g); fw = 0.36 + 0.06 * (1 - g); k = 10;
    }
    const gx = this.x[i] + s * fw + c * left, gz = this.z[i] + c * fw - s * left;
    // Carried along with him, so it does not trail behind while he runs.
    const ox = this.bx, oy = this.by, oz = this.bz, nx = ox + this.vx[i] * DT, nz = oz + this.vz[i] * DT, off = Math.hypot(gx - nx, up - oy, gz - nz);
    const e = Math.min(1 - Math.exp(-k * DT), 0.2 / Math.max(off, 0.01)); // 12 m/s at the most
    this.bx = nx + (gx - nx) * e; this.by = Math.max(BALL_R, oy + (up - oy) * e); this.bz = nz + (gz - nz) * e;
    this.bvx = (this.bx - ox) / DT; this.bvy = (this.by - oy) / DT; this.bvz = (this.bz - oz) / DT;
    this.wx *= 0.9; this.wy *= 0.9; this.wz *= 0.9; this.turnBall();
  }
}
