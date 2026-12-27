import { BONE, BONES, REST, SHIN, THIGH } from './body';
import { Act, BODIES, BALL_R, DIVE, DIVE_DOWN, DIVE_REACH, DT, LINESMAN_A, PICKUP, PICKUP_GRAB, PLACE, PLACE_DROP, SWING, Shot, THROW, THROW_RELEASE, smooth, strideLength, swingTime, type MatchSim } from './sim';

/**
 * Turns the simulation into skeletons, one texture row per body: 13 bones as 3x4 matrices, then 12 joints for the
 * ground shadows. Feet follow a path that moves back under the hips exactly as fast as the body moves on, so a planted
 * foot stays where it is; the legs and arms are solved from there. Nothing here allocates while running.
 */
export const JOINTS = 12, JOINT_AT = BONES * 3, PALETTE_AT = JOINT_AT + JOINTS, WIDTH = 64, ROWS = BODIES + 1, BALL_ROW = BODIES;

type V = Float64Array;
const v3 = () => new Float64Array(3), m3 = () => new Float64Array(9);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const TAU = Math.PI * 2;

/** Row-major. Turn about Y, then X (positive bows forward), then Z (positive leans to his right). */
function euler(m: V, y: number, x: number, z: number) {
  const cy = Math.cos(y), sy = Math.sin(y), cx = Math.cos(x), sx = Math.sin(x), cz = Math.cos(z), sz = Math.sin(z);
  m[0] = cy * cz + sy * sx * sz; m[1] = -cy * sz + sy * sx * cz; m[2] = sy * cx;
  m[3] = cx * sz; m[4] = cx * cz; m[5] = -sx;
  m[6] = -sy * cz + cy * sx * sz; m[7] = sy * sz + cy * sx * cz; m[8] = cy * cx;
}
function mul(o: V, a: V, b: V) {
  for (let r = 0; r < 9; r += 3) {
    const x = a[r], y = a[r + 1], z = a[r + 2];
    o[r] = x * b[0] + y * b[3] + z * b[6]; o[r + 1] = x * b[1] + y * b[4] + z * b[7]; o[r + 2] = x * b[2] + y * b[5] + z * b[8];
  }
}
function place(o: V, p: V, m: V, x: number, y: number, z: number) {
  const a = p[0] + m[0] * x + m[1] * y + m[2] * z, b = p[1] + m[3] * x + m[4] * y + m[5] * z, c = p[2] + m[6] * x + m[7] * y + m[8] * z;
  o[0] = a; o[1] = b; o[2] = c;
}
/** Rotation of a limb whose rest direction is straight down: -Y goes along a to b, X stays as near to the hinge as it can. */
function limb(m: V, a: V, b: V, hx: number, hy: number, hz: number) {
  let yx = a[0] - b[0], yy = a[1] - b[1], yz = a[2] - b[2]; const l = 1 / (Math.sqrt(yx * yx + yy * yy + yz * yz) || 1);
  yx *= l; yy *= l; yz *= l;
  const d = hx * yx + hy * yy + hz * yz; let xx = hx - d * yx, xy = hy - d * yy, xz = hz - d * yz; const k = 1 / (Math.sqrt(xx * xx + xy * xy + xz * xz) || 1);
  xx *= k; xy *= k; xz *= k;
  m[0] = xx; m[3] = xy; m[6] = xz; m[1] = yx; m[4] = yy; m[7] = yz;
  m[2] = xy * yz - xz * yy; m[5] = xz * yx - xx * yz; m[8] = xx * yy - xy * yx;
}
/** Two-bone reach from a to t. Writes the middle joint, and pulls t in if it is out of reach. `bend` 1 = knee, -1 = elbow. */
function reach(mid: V, a: V, t: V, l1: number, l2: number, hx: number, hy: number, hz: number, bend: number) {
  let dx = t[0] - a[0], dy = t[1] - a[1], dz = t[2] - a[2]; const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, c = clamp(d, Math.abs(l1 - l2) + 0.05, (l1 + l2) * 0.998);
  dx /= d; dy /= d; dz /= d;
  if (c !== d) { t[0] = a[0] + dx * c; t[1] = a[1] + dy * c; t[2] = a[2] + dz * c; }
  const u = (l1 * l1 - l2 * l2 + c * c) / (2 * c), h = Math.sqrt(Math.max(0, l1 * l1 - u * u)) * bend;
  let bx = dy * hz - dz * hy, by = dz * hx - dx * hz, bz = dx * hy - dy * hx; const l = 1 / (Math.sqrt(bx * bx + by * by + bz * bz) || 1);
  bx *= l; by *= l; bz *= l;
  mid[0] = a[0] + dx * u + bx * h; mid[1] = a[1] + dy * u + by * h; mid[2] = a[2] + dz * u + bz * h;
}

const root = m3(), pelvis = m3(), chest = m3(), head = m3(), tmp = m3(), upper = m3(), lower = m3(), out = m3(), foot = m3();
const O = v3(), P = v3(), C = v3(), N = v3(), S = v3(), E = v3(), H = v3(), K = v3(), A = v3(), Q = v3(), W = v3(), F = v3();
/** Where a foot is within its cycle: metres ahead of the hip, metres above the ground, and heel lift. */
const step = { ahead: 0, up: 0, pitch: 0 };
function gait(phase: number, contact: number, duty: number, lift: number, run: number) {
  const p = phase - Math.floor(phase);
  if (p < duty) {
    const u = p / duty, heel = 0.8 * smooth(u, 0.5, 1) - (1 - run) * 0.22 * (1 - smooth(u, 0, 0.22));
    step.ahead = contact * (0.4 - u); step.pitch = heel; step.up = 0.13 * Math.sin(Math.max(0, heel)) + 0.02 * Math.max(0, -heel);
    return;
  }
  const u = (p - duty) / (1 - duty), v = 1 - u, m = -Math.min(contact * 1.15, (contact / duty) * (1 - duty));
  step.ahead = -0.6 * contact * (1 + 2 * u) * v * v + 0.4 * contact * u * u * (3 - 2 * u) + m * (u * v * v - u * u * v);
  step.up = lift * Math.sin(Math.PI * u ** 0.82) + 0.093 * (1 - smooth(u, 0, 0.45));
  step.pitch = (0.8 + 0.55 * run * Math.sin(Math.PI * Math.min(1, u * 1.6))) * (1 - smooth(u, 0.12, 0.72)) - (0.22 + 0.1 * run) * smooth(u, 0.6, 1) * (1 - run * smooth(u, 0.85, 1));
}

export class Skeletons {
  data = new Float32Array(WIDTH * ROWS * 4);
  /** height against 1.80 m */ scale = new Float64Array(BODIES).fill(1);
  /** everyone's size: 1, more only when seen from far outside */ grow = 1;
  /** 0..1, hands on the ball */ private hold = new Float64Array(BODIES);
  /** where each man's foot last met the ball, in his own frame */ private met = new Float64Array(BODIES * 3);
  private ready = new Float64Array(BODIES);

  private write(row: number, bone: number, m: V, p: V, x: number, y: number, z: number, s: number) {
    // World rotation, scaled, about the bone's rest joint.
    mul(out, root, m); place(W, O, root, p[0] * s, p[1] * s, p[2] * s);
    const d = this.data, o = (row * WIDTH + bone * 3) * 4;
    for (let r = 0; r < 3; r++) {
      const a = out[r * 3] * s, b = out[r * 3 + 1] * s, c = out[r * 3 + 2] * s;
      d[o + r * 4] = a; d[o + r * 4 + 1] = b; d[o + r * 4 + 2] = c; d[o + r * 4 + 3] = W[r] - a * x - b * y - c * z;
    }
  }
  private joint(row: number, k: number, p: V, s: number) {
    place(W, O, root, p[0] * s, p[1] * s, p[2] * s);
    const o = (row * WIDTH + JOINT_AT + k) * 4; this.data[o] = W[0]; this.data[o + 1] = W[1]; this.data[o + 2] = W[2];
  }

  /** `k` is how far the picture is between the last two steps of the simulation. */
  update(sim: MatchSim, k: number, dt: number) {
    const bx = mix(sim.pbx, sim.bx, k), by = mix(sim.pby, sim.by, k), bz = mix(sim.pbz, sim.bz, k);
    for (let i = 0; i < BODIES; i++) this.body(sim, i, k, dt, bx, by, bz);
    W[0] = bx; W[1] = by; W[2] = bz;
    for (let j = 0; j < JOINTS; j++) { const o = (BALL_ROW * WIDTH + JOINT_AT + j) * 4; this.data[o] = bx; this.data[o + 1] = by; this.data[o + 2] = bz; }
  }

  private body(sim: MatchSim, i: number, k: number, dt: number, bx: number, by: number, bz: number) {
    const s = this.scale[i] * this.grow, x = mix(sim.px[i], sim.x[i], k), z = mix(sim.pz[i], sim.z[i], k), h = mix(sim.ph[i], sim.h[i], k), phase = mix(sim.pPhase[i], sim.phase[i], k);
    const sh = Math.sin(h), ch = Math.cos(h), act = sim.act[i], t = sim.actT[i] - (1 - k) * DT, time = sim.time + k * DT;
    // Speed and acceleration as he feels them: to his left, and ahead.
    const vl = (sim.vx[i] * ch - sim.vz[i] * sh) / s, vf = (sim.vx[i] * sh + sim.vz[i] * ch) / s, v = Math.sqrt(vl * vl + vf * vf);
    const al = sim.ax[i] * ch - sim.az[i] * sh, af = sim.ax[i] * sh + sim.az[i] * ch;
    const go = smooth(v, 0.1, 0.8), run = smooth(v, 1.7, 3.2), fast = smooth(v, 3, 7.4), dl = v > 1e-3 ? vl / v : 0, df = v > 1e-3 ? vf / v : 1;
    const stride = strideLength(v * s, df) / s, contact = Math.min(0.76 * (1 - 0.42 * Math.abs(dl)), 0.6 * stride), duty = contact / stride;

    // Whole body: a save tips it over sideways about the feet.
    let tip = 0, rise = 0, crouch = 0, bow = 0, arms = 0;
    if (act === Act.Dive) {
      const side = sim.diveSide[i], big = smooth(Math.abs(side), 0.4, 1.7), fly = smooth(t, 0, DIVE_REACH + 0.06), up = smooth(t, DIVE_DOWN, DIVE - 0.1);
      tip = Math.sign(side) * 1.42 * big * fly * (1 - up);
      const low = clamp(1.3 - sim.diveY[i], 0, 1) * (1 - big);
      rise = Math.abs(Math.sin(tip)) * 0.15 + clamp(sim.diveY[i] - 0.35, 0, 0.9) * big * Math.sin(Math.PI * clamp(t / 0.72, 0, 1));
      crouch = low * 0.9 * fly * (1 - up) + 0.75 * big * Math.sin(Math.PI * clamp((t - DIVE_DOWN) / (DIVE - DIVE_DOWN), 0, 1)) + 0.45 * big * Math.sin(Math.PI * clamp(t / DIVE_REACH, 0, 1));
      bow = crouch * 0.7; arms = 1 - smooth(t, DIVE_REACH + 0.15, DIVE_REACH + 0.5);
    } else if (act === Act.Pickup) { crouch = smooth(t, 0, PICKUP_GRAB) * (1 - smooth(t, PICKUP_GRAB + 0.03, PICKUP)); bow = crouch; }
    else if (act === Act.Place) { crouch = smooth(t, 0, PLACE_DROP) * (1 - smooth(t, PLACE_DROP + 0.03, PLACE)); bow = crouch; }
    euler(root, h, 0, -tip); O[0] = x; O[1] = rise; O[2] = z;

    // Ball in his own frame.
    const wx = bx - O[0], wy = by - O[1], wz = bz - O[2];
    const lx = (root[0] * wx + root[3] * wy + root[6] * wz) / s, ly = (root[1] * wx + root[4] * wy + root[7] * wz) / s, lz = (root[2] * wx + root[5] * wy + root[8] * wz) / s;

    // Keepers set themselves when the ball comes near.
    const keeper = i === 0 || i === 11, near = Math.sqrt(wx * wx + wz * wz);
    this.ready[i] += ((keeper && sim.held !== i ? 1 - smooth(near, 22, 34) : 0) - this.ready[i]) * Math.min(1, dt * 4);
    const set = this.ready[i] * (1 - run) * (act === Act.None ? 1 : 0);
    crouch += set * 0.16; bow += set * 0.2;

    // Swing of the kicking leg.
    let kick = 0, power = 0, swing = 0; const right = sim.leg[i] === 1, M = i * 3;
    if (act === Act.Kick) {
      const kind = sim.actKind[i]; swing = swingTime(kind); power = kind === Shot.Pass ? 0.3 : kind === Shot.Loft ? 0.8 : kind === Shot.Shoot ? 1 : 0;
      if (kind === Shot.Touch) kick = smooth(t - swing, 0, 0.07) * (1 - smooth(t - swing, 0.1, 0.3));
      else kick = smooth(t, 0, swing * 0.5) * (1 - smooth(t, swing + 0.12, swing + SWING.done));
      if (kind !== Shot.Touch && t <= swing) { this.met[M] = clamp(lx, -0.38, 0.38); this.met[M + 1] = clamp(ly, 0.1, 0.4); this.met[M + 2] = clamp(lz, 0.2, 0.62); }
    }
    const hit = power > 0 ? power * kick * smooth(t, swing * 0.4, swing) : 0;

    // Pelvis, trunk and head.
    const wave = Math.cos(TAU * phase) * go, bob = Math.cos(2 * TAU * (phase - duty / 2)) * go, idle = 1 - go, breathe = Math.sin(time * 1.7 + i) * idle;
    const lean = 0.03 + 0.035 * run + 0.13 * fast + clamp(af * 0.034, -0.2, 0.24) - 0.2 * hit, side = clamp(al * 0.045, -0.3, 0.3);
    P[0] = 0.018 * Math.sin(time * 0.45 + i * 2.1) * idle; P[1] = REST.hipY - 0.014 - 0.022 * go - 0.02 * run - 0.012 * fast + bob * mix(0.011, -0.03, run) - 0.4 * crouch; P[2] = -0.13 * bow - 0.02 * hit;
    const kickYaw = kick * power * (right ? 1 : -1) * (t < swing ? -0.3 : 0.32);
    euler(pelvis, -0.13 * wave * (0.5 + 0.7 * run) * df + kickYaw, lean * 0.55 + 0.42 * bow, -side * 0.7);
    place(C, P, pelvis, 0, REST.waistY - REST.hipY, 0);
    euler(chest, 0.15 * wave * (0.5 + run) * df - kickYaw * 0.7, lean * 1.15 + 1.28 * bow + 0.008 * breathe, -side);
    place(N, C, chest, 0, REST.neckY - REST.waistY, -0.005);
    const at = Math.atan2(lx, lz), look = clamp(at, -1.15, 1.15) * smooth(1 + Math.cos(at), 0.03, 0.5) * (tip ? 0.3 : 0.85);
    euler(head, look, clamp(Math.atan2(1.55 - ly, Math.sqrt(lx * lx + lz * lz)) * 0.75, -0.3, 0.55) * smooth(1 + Math.cos(at), 0.03, 0.8), 0);
    this.write(i, BONE.pelvis, pelvis, P, 0, REST.hipY, 0, s); this.write(i, BONE.chest, chest, C, 0, REST.waistY, 0, s); this.write(i, BONE.head, head, N, 0, REST.neckY, -0.005, s);
    this.joint(i, 6, N, s); place(Q, N, head, 0, 0.18, 0); this.joint(i, 7, Q, s);

    // Legs.
    const lift = mix(0.05, 0.42, smooth(v, 1.2, 6.8)) * mix(0.55, 1, smooth(df, -0.6, 0.6));
    for (let n = 0; n < 2; n++) {
      const g = n ? -1 : 1, B = n ? BONE.thighR : BONE.thighL, mine = act === Act.Kick && right === (n === 1);
      place(H, P, pelvis, g * REST.hipX, 0, 0);
      gait(phase + n * 0.5, contact, duty, lift, run);
      const wide = mix(0.125 + 0.05 * set + 0.05 * crouch, mix(0.09, 0.05, run), go);
      A[0] = g * wide + dl * step.ahead * go; A[1] = REST.ankleY + step.up * go; A[2] = df * step.ahead * go + idle * g * 0.045 * Math.cos(i * 1.9) - 0.03 * crouch;
      let pitch = step.pitch * go * mix(0.5, 1, smooth(df, -0.5, 0.5)), turn = g * 0.16 * (1 - run);
      if (tip) { const a = Math.abs(Math.sin(tip)); A[1] += (g === Math.sign(tip) ? 0.03 : 0.22) * a; A[2] -= (g === Math.sign(tip) ? 0.02 : -0.12) * a; pitch = mix(pitch, 0.7, a); }
      if (mine) {
        if (sim.actKind[i] === Shot.Touch) { F[0] = g * 0.07; F[1] = 0.13; F[2] = 0.46; pitch = mix(pitch, 0.25, kick); } else {
          // Back, through the ball, and on past it.
          const back = smooth(t, 0, swing * 0.62), u = clamp((t - swing * 0.5) / (swing * 0.5), 0, 1), through = u * u, on = 1 - (1 - clamp((t - swing) / 0.17, 0, 1)) ** 2;
          F[0] = mix(g * (0.1 + 0.1 * power), this.met[M], through); F[1] = mix(0.12 + 0.34 * power * back, this.met[M + 1] - BALL_R + 0.1, through); F[2] = mix(-0.2 - 0.3 * power, this.met[M + 2] - 0.2, through);
          F[0] = mix(F[0], -g * 0.06 * power + g * 0.05, on); F[1] = mix(F[1], 0.17 + 0.42 * power, on); F[2] = mix(F[2], 0.5 + 0.12 * power, on);
          pitch = mix(pitch, mix(0.9 * power, power > 0.5 ? 0.55 : 0, through) * (1 - 0.7 * on), kick);
          if (power < 0.5) turn = mix(turn, g * 0.9, kick); // side of the foot
        }
        A[0] = mix(A[0], F[0], kick); A[1] = mix(A[1], F[1], kick); A[2] = mix(A[2], F[2], kick);
      }
      const hx = pelvis[0], hy = pelvis[3], hz = pelvis[6] - g * 0.12;
      reach(K, H, A, THIGH, SHIN, hx, hy, hz, 1);
      limb(upper, H, K, hx, hy, hz); limb(lower, K, A, hx, hy, hz); euler(foot, turn, pitch, 0);
      this.write(i, B, upper, H, g * REST.hipX, REST.hipY, 0, s); this.write(i, B + 1, lower, K, g * REST.hipX, REST.kneeY, 0, s); this.write(i, B + 2, foot, A, g * REST.hipX, REST.ankleY, 0, s);
      this.joint(i, n * 3, A, s); this.joint(i, n * 3 + 1, K, s); this.joint(i, n * 3 + 2, H, s);
    }

    // Arms: swing against the legs, or both hands to the ball.
    const have = sim.held === i || (act === Act.Dive && arms > 0) ? 1 : 0;
    this.hold[i] += (have - this.hold[i]) * Math.min(1, dt * (act === Act.Dive ? 16 : 11));
    const hands = Math.max(this.hold[i], 0), after = act === Act.Throw && t > THROW_RELEASE ? 1 - smooth(t, THROW_RELEASE, THROW) : 0;
    for (let n = 0; n < 2; n++) {
      const g = n ? -1 : 1, B = n ? BONE.armR : BONE.armL, flag = i >= LINESMAN_A && n === 1 ? 1 : 0;
      const sw = -g * wave * mix(0.3, mix(0.62, 0.95, fast), run) * df - 0.12 * run + 0.03 * breathe, free = act === Act.Kick && (right ? n === 0 : n === 1) ? 1 : 0;
      const open = 0.13 + 0.06 * run + 0.05 * Math.abs(side) + set * 0.45 + kick * power * (free ? 0.95 : 0.35), flex = mix(mix(0.22, 0.3, go), 1.42 + 0.3 * sw, run) + set * 0.75 + kick * power * 0.2;
      place(S, C, chest, g * REST.shoulderX, REST.shoulderY - REST.waistY, 0);
      euler(tmp, 0, -(sw + set * 0.35 + 0.05) * (flag ? 0.35 : 1), g * open); mul(upper, chest, tmp);
      place(E, S, upper, g * (REST.elbowX - REST.shoulderX), REST.elbowY - REST.shoulderY, 0);
      euler(tmp, -g * 0.35 * run, -Math.max(0.08, flex) * (flag ? 0.4 : 1), 0); mul(lower, upper, tmp);
      place(Q, E, lower, 0, REST.handY - REST.elbowY, 0);
      const w = Math.max(hands, after * 0.9);
      if (w > 0.001) {
        // Same hinge as the free arm, so letting go and taking hold are smooth.
        const hx = upper[0], hy = upper[3], hz = upper[6] + g * 0.35 * w;
        if (after > hands) { F[0] = g * 0.16; F[1] = 1.6; F[2] = 0.45; } else { F[0] = lx + g * 0.12; F[1] = ly; F[2] = lz - 0.015; }
        Q[0] = mix(Q[0], F[0], w); Q[1] = mix(Q[1], F[1], w); Q[2] = mix(Q[2], F[2], w);
        reach(E, S, Q, 0.291, 0.3, hx, hy, hz, -1);
        limb(upper, S, E, hx, hy, hz); limb(lower, E, Q, hx, hy, hz);
        // Rest direction of the upper arm is not quite straight down.
        this.write(i, B, upper, S, g * REST.shoulderX, REST.shoulderY, 0, s); this.write(i, B + 1, lower, E, g * REST.elbowX, REST.elbowY, 0, s);
      } else { this.write(i, B, upper, S, g * REST.shoulderX, REST.shoulderY, 0, s); this.write(i, B + 1, lower, E, g * REST.elbowX, REST.elbowY, 0, s); }
      this.joint(i, 8 + n * 2, E, s); this.joint(i, 9 + n * 2, Q, s);
    }
  }
}
