import * as THREE from 'three';

/**
 * One 1.80 m footballer in his standing pose, facing +Z with his left at +X, built from lofted rings.
 * The bones move it in the vertex shader (material.ts); pose.ts writes them.
 */
export const BONE = { pelvis: 0, chest: 1, head: 2, armL: 3, foreL: 4, armR: 5, foreR: 6, thighL: 7, shinL: 8, footL: 9, thighR: 10, shinR: 11, footR: 12 } as const;
export const BONES = 13;
/** Joints of the standing pose. */
export const REST = { hipX: 0.095, hipY: 0.93, waistY: 1.06, neckY: 1.5, shoulderX: 0.19, shoulderY: 1.44, elbowX: 0.215, elbowY: 1.15, handY: 0.85, kneeY: 0.505, ankleY: 0.085 } as const;
export const THIGH = REST.hipY - REST.kneeY, SHIN = REST.kneeY - REST.ankleY;
/** Material slots, in the order of the colours in the pose texture. */
export const SLOT = { shirt: 0, shorts: 1, sock: 2, skin: 3, hair: 4, trim: 5, boot: 6, hand: 7, flag: 8 } as const;

interface Ring { /** centre */ c: [number, number, number]; /** half width and half depth */ rx: number; rz: number; a: number; b: number; w: number; ao: number }
const smooth = (v: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

class Builder {
  pos: number[] = []; skin: number[] = []; extra: number[] = []; index: number[] = [];
  vertex(x: number, y: number, z: number, a: number, b: number, w: number, slot: number, ax: number, az: number, ao: number) {
    this.pos.push(x, y, z); this.skin.push(a, b, w, slot); this.extra.push(ax, az, ao);
    return this.pos.length / 3 - 1;
  }
  /** Closed tube through the rings, listed from low to high. `along` is the axis the tube follows. */
  loft(rings: Ring[], segs: number, slot: number, o: { along?: 'y' | 'z'; square?: number; capLow?: boolean; capHigh?: boolean; shape?: (angle: number, ring: number, p: THREE.Vector3) => void; /** other bones for a vertex: first, second, share of the second */ bones?: (angle: number, ring: number) => [number, number, number] | null } = {}) {
    const first = this.pos.length / 3, p = new THREE.Vector3(), power = 2 / (o.square ?? 2);
    rings.forEach((r, k) => {
      for (let i = 0; i < segs; i++) {
        const t = (i / segs) * Math.PI * 2, s = Math.sin(t), c = Math.cos(t), u = Math.sign(s) * Math.abs(s) ** power, v = Math.sign(c) * Math.abs(c) ** power;
        if (o.along === 'z') p.set(r.c[0] - u * r.rx, r.c[1] + v * r.rz, r.c[2]); else p.set(r.c[0] + u * r.rx, r.c[1], r.c[2] + v * r.rz);
        o.shape?.(t, k, p);
        const [a, b, w] = o.bones?.(t, k) ?? [r.a, r.b, r.w];
        this.vertex(p.x, p.y, p.z, a, b, w, slot, r.c[0], o.along === 'z' ? p.z : r.c[2], r.ao);
      }
    });
    for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < segs; i++) {
      const a = first + k * segs + i, b = first + k * segs + ((i + 1) % segs), c = a + segs, d = b + segs;
      this.index.push(a, b, d, a, d, c);
    }
    const cap = (k: number, up: boolean) => {
      const r = rings[k], m = this.vertex(r.c[0], r.c[1], r.c[2], r.a, r.b, r.w, slot, r.c[0], r.c[2], r.ao);
      for (let i = 0; i < segs; i++) { const a = first + k * segs + i, b = first + k * segs + ((i + 1) % segs); if (up) this.index.push(a, b, m); else this.index.push(b, a, m); }
    };
    if (o.capLow) cap(0, false);
    if (o.capHigh) cap(rings.length - 1, true);
  }
  /** Two-sided panel. */
  panel(a: number[], b: number[], c: number[], d: number[], bone: number, slot: number) {
    for (const q of [[a, b, c, d], [d, c, b, a]]) {
      const [i, j, k, l] = q.map((p) => this.vertex(p[0], p[1], p[2], bone, bone, 0, slot, p[0], p[2], 1));
      this.index.push(i, j, k, i, k, l);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aSkin', new THREE.Float32BufferAttribute(this.skin, 4));
    g.setAttribute('aExtra', new THREE.Float32BufferAttribute(this.extra, 3));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}

/** Skull: height, half width, half depth, centre depth. */
const HEAD: [number, number, number, number][] = [
  [1.553, 0.026, 0.03, 0.036], [1.566, 0.046, 0.054, 0.026], [1.592, 0.058, 0.074, 0.016], [1.628, 0.067, 0.087, 0.009], [1.665, 0.072, 0.093, 0.003], [1.7, 0.074, 0.096, -0.001],
  [1.735, 0.073, 0.094, -0.004], [1.765, 0.064, 0.082, -0.006], [1.79, 0.043, 0.056, -0.007], [1.803, 0.016, 0.02, -0.008],
];
function skull(y: number) {
  let i = 0; while (i < HEAD.length - 2 && HEAD[i + 1][0] < y) i++;
  const [a, b] = [HEAD[i], HEAD[i + 1]], t = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])));
  return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t] as const;
}

/** `far` keeps the silhouette and the kit at about a fifth of the triangles. */
export function footballer(far = false): THREE.BufferGeometry {
  const g = new Builder(), n = (near: number, low: number) => (far ? low : near);
  // Far away every other ring goes; the ends stay.
  const thin = (r: Ring[]) => (far ? r.filter((_, i) => i % 2 === 0 || i === r.length - 1) : r);
  const R = (c: [number, number, number], rx: number, rz: number, a: number, b = a, w = 0, ao = 1): Ring => ({ c, rx, rz, a, b, w, ao });
  const B = BONE;

  // Shirt, worn over the shorts.
  const torso = (y: number, rx: number, rz: number, z = 0, ao = 1) => R([0, y, z], rx, rz, B.pelvis, B.chest, smooth(y, 0.93, 1.17), ao);
  g.loft(thin([
    torso(0.845, 0.168, 0.118, -0.004, 0.75), torso(0.85, 0.186, 0.134, -0.002, 0.9), torso(0.93, 0.176, 0.124, -0.006), torso(1.01, 0.166, 0.115, -0.002), torso(1.09, 0.162, 0.112, 0.002), torso(1.18, 0.17, 0.118, 0.002), torso(1.27, 0.182, 0.126, 0),
    torso(1.35, 0.19, 0.128, -0.004), torso(1.41, 0.187, 0.119, -0.008), torso(1.452, 0.166, 0.1, -0.012), torso(1.482, 0.118, 0.08, -0.012), torso(1.503, 0.072, 0.066, -0.006),
  ]), n(16, 8), SLOT.shirt, {
    square: 2.35, capHigh: true,
    // The hem rides on the thighs.
    bones: (t, k) => (k < 2 && !far ? [B.pelvis, Math.sin(t) >= 0 ? B.thighL : B.thighR, 0.5 * smooth(Math.abs(Math.sin(t)), 0, 0.6)] : null),
  });

  // Neck and head.
  if (!far) g.loft([R([0, 1.47, -0.01], 0.06, 0.06, B.chest, B.head, 0.1, 0.8), R([0, 1.515, -0.006], 0.054, 0.056, B.chest, B.head, 0.5, 0.75), R([0, 1.585, 0], 0.052, 0.058, B.head, B.head, 0, 0.7)], 10, SLOT.skin);
  g.loft(thin(HEAD.map(([y, rx, rz, z]) => R([0, y, z], rx, rz, B.head, B.head, 0, y < 1.57 ? 0.75 : 1))), n(14, 7), SLOT.skin, {
    capLow: true, capHigh: true,
    shape: (t, _, p) => {
      const front = Math.cos(t);
      if (front > 0.97 && p.y > 1.61 && p.y < 1.68) p.z += p.y < 1.64 ? 0.02 : 0.011; // nose
      if (front > 0.6 && front < 0.97 && p.y > 1.65 && p.y < 1.68) p.z -= 0.006; // eye sockets
      if (Math.abs(Math.sin(t)) > 0.97 && p.y > 1.61 && p.y < 1.69) p.x *= 1.13; // ears
    },
  });
  const locks = far ? 3 : 6;
  g.loft(Array.from({ length: locks }, () => R([0, 1.818, -0.008], 1, 1, B.head)), n(14, 7), SLOT.hair, {
    capHigh: true,
    shape: (t, k, p) => {
      // Low at the nape, over the ears, high at the forehead.
      const front = Math.cos(t), edge = 1.595 + 0.145 * smooth(front, -0.75, 0.55), y = edge + (1.812 - edge) * (k / (locks - 1)) ** 0.8, [rx, rz, z] = skull(Math.min(y, 1.8));
      p.set(Math.sin(t) * (rx + (k ? 0.009 : 0.002)), y + (k === locks - 1 ? 0.004 : 0), z + front * (rz + (k ? 0.009 : 0.002)));
    },
  });

  for (const s of [1, -1] as const) {
    const L = s > 0, arm = L ? B.armL : B.armR, fore = L ? B.foreL : B.foreR, thigh = L ? B.thighL : B.thighR, shin = L ? B.shinL : B.shinR, foot = L ? B.footL : B.footR;
    // Bare arm, then the sleeve over it.
    const limb = (y: number, x: number, r: number, w: number, rz = r) => R([s * x, y, 0], r, rz, arm, fore, w);
    g.loft(thin([limb(0.915, 0.215, 0.024, 1, 0.027), limb(0.96, 0.215, 0.028, 1, 0.031), limb(1.05, 0.215, 0.038, 1, 0.041), limb(1.105, 0.215, 0.039, 0.92, 0.041), limb(1.15, 0.214, 0.037, 0.5, 0.039), limb(1.195, 0.212, 0.039, 0.08), limb(1.27, 0.206, 0.045, 0, 0.048)]), n(9, 5), SLOT.skin);
    g.loft(thin([limb(0.757, 0.212, 0.009, 1, 0.017), limb(0.785, 0.213, 0.018, 1, 0.032), limb(0.835, 0.215, 0.022, 1, 0.042), limb(0.88, 0.215, 0.021, 1, 0.036), limb(0.922, 0.215, 0.023, 1, 0.027)]), n(8, 4), SLOT.hand, { capLow: true });
    const sleeve = (y: number, x: number, r: number, w: number, ao = 1) => R([s * x, y, -0.004], r, r * 1.06, arm, B.chest, w, ao);
    g.loft(thin([sleeve(1.243, 0.206, 0.046, 0, 0.5), sleeve(1.238, 0.207, 0.064, 0), sleeve(1.3, 0.203, 0.064, 0), sleeve(1.37, 0.197, 0.067, 0.05), sleeve(1.425, 0.188, 0.068, 0.2), sleeve(1.462, 0.176, 0.055, 0.4), sleeve(1.483, 0.158, 0.026, 0.65)]), n(10, 6), SLOT.shirt, { capHigh: true });

    // Leg, sock, boot, then the shorts.
    const leg = (y: number, r: number, w: number, z = 0, rz = r) => R([s * 0.095, y, z], r, rz, thigh, shin, w);
    g.loft(thin([leg(0.425, 0.047, 1, -0.004), leg(0.46, 0.048, 0.93, 0, 0.052), leg(0.505, 0.052, 0.5, 0.004, 0.056), leg(0.55, 0.055, 0.07, 0.002, 0.06), leg(0.62, 0.064, 0, 0, 0.07), leg(0.72, 0.074, 0, 0, 0.082)]), n(10, 6), SLOT.skin);
    const sock = (y: number, r: number, z: number, w = 0, rz = r) => R([s * 0.095, y, z], r, rz, shin, foot, w);
    g.loft(thin([sock(0.07, 0.036, -0.004, 0.8, 0.045), sock(0.115, 0.034, -0.004, 0.35, 0.04), sock(0.18, 0.037, -0.006, 0, 0.041), sock(0.27, 0.048, -0.012, 0, 0.055), sock(0.35, 0.055, -0.013, 0, 0.061), sock(0.425, 0.053, -0.005, 0, 0.056), sock(0.448, 0.051, -0.003, 0, 0.054)]), n(9, 5), SLOT.sock);
    const boot = (z: number, y: number, rx: number, ry: number): Ring => R([s * 0.095, y, z], rx, ry, foot);
    g.loft(thin([boot(-0.074, 0.05, 0.016, 0.026), boot(-0.058, 0.05, 0.034, 0.048), boot(-0.01, 0.052, 0.038, 0.052), boot(0.05, 0.045, 0.041, 0.045), boot(0.11, 0.034, 0.045, 0.034), boot(0.16, 0.028, 0.04, 0.027), boot(0.192, 0.024, 0.02, 0.014)]), n(8, 5), SLOT.boot, { along: 'z', square: 2.6, capLow: true, capHigh: true });
    const short = (y: number, x: number, rx: number, rz: number, w: number, ao = 1) => R([s * x, y, 0], rx, rz, B.pelvis, thigh, w, ao);
    g.loft(thin([short(0.632, 0.098, 0.07, 0.078, 1, 0.45), short(0.625, 0.099, 0.09, 0.106, 1, 0.9), short(0.7, 0.097, 0.091, 0.108, 1), short(0.79, 0.092, 0.092, 0.112, 0.88), short(0.86, 0.084, 0.084, 0.107, 0.5, 0.85), short(0.93, 0.078, 0.076, 0.1, 0.12, 0.8)]), n(12, 6), SLOT.shorts);
  }

  // The assistants' flag, in the right hand. Everybody else's is folded away by the shader.
  const x = -0.215, y = 0.83;
  g.loft([R([x, y - 0.5, 0.02], 0.007, 0.007, B.foreR), R([x, y + 0.08, 0.02], 0.007, 0.007, B.foreR)], 4, SLOT.flag);
  g.panel([x, y - 0.5, 0.025], [x + 0.012, y - 0.48, 0.38], [x - 0.012, y - 0.18, 0.37], [x, y - 0.16, 0.025], B.foreR, SLOT.flag);
  return g.build();
}
