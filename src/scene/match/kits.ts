import * as THREE from 'three';
import { FIXTURE } from '@/lib/booking';
import { BODIES, LINESMAN_A, REFEREE } from './sim';
import { PALETTE_AT, WIDTH, type Skeletons } from './pose';

interface Kit { shirt: string; shorts: string; sock: string; trim: string; /** 0 side panels, 1 chest band, 2 plain */ cut: number }
/** `tint` keeps the shirt in the club's own colour, as shown next to its name. */
const mixed = (club: string, base: string, k: number) => '#' + new THREE.Color(base).lerp(new THREE.Color(club), k).getHexString();
const NAVY = '#0a3a75', GRAPHITE = '#171b1d';
const KITS = {
  home: { shirt: '#f1f3ee', shorts: NAVY, sock: '#eef1ea', trim: mixed(FIXTURE.homeColor, NAVY, 0.18), cut: 0 },
  away: { shirt: mixed(FIXTURE.awayColor, '#b3122c', 0.22), shorts: GRAPHITE, sock: mixed(FIXTURE.awayColor, '#b3122c', 0.12), trim: '#f0f0ee', cut: 1 },
  homeKeeper: { shirt: '#f2a516', shorts: '#1c1c20', sock: '#f2a516', trim: '#1c1c20', cut: 2 },
  awayKeeper: { shirt: '#1fb4d8', shorts: '#12303c', sock: '#1fb4d8', trim: '#0d2630', cut: 2 },
  official: { shirt: '#17181b', shorts: '#121315', sock: '#17181b', trim: '#d9dadc', cut: 2 },
} satisfies Record<string, Kit>;
const SKINS = ['#b9825c', '#cd9b75', '#a06d4b', '#d3a47e', '#c08d67', '#c8976f', '#ad7a56', '#8c5c3e'], HAIR = ['#0d0b0a', '#14100d', '#1d1510', '#0b0a0b', '#2a1c12'], BOOTS = ['#e9ecee', '#15161a', '#e6532d', '#d7f04a', '#1b1c22', '#2f8fe0'];
const NUMBERS = [1, 2, 5, 4, 3, 6, 8, 10, 7, 9, 11];

/** Everyone's looks: colours into the pose texture, heights into the skeletons. Fixed for the whole match. */
export function dress(s: Skeletons) {
  const c = new THREE.Color(), r = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < BODIES; i++) {
    const kit: Kit = i >= REFEREE ? KITS.official : i === 0 ? KITS.homeKeeper : i === 11 ? KITS.awayKeeper : i < 11 ? KITS.home : KITS.away, keeper = i === 0 || i === 11;
    const skin = SKINS[(i * 5 + Math.floor(r(i, 1) * 3)) % SKINS.length], hair = HAIR[i % HAIR.length];
    const put = (slot: number, hex: string, a: number) => { c.set(hex); s.data.set([c.r, c.g, c.b, a], (i * WIDTH + PALETTE_AT + slot) * 4); };
    put(0, kit.shirt, 0.95 + r(i, 2) * 0.14);
    put(1, kit.shorts, i < REFEREE ? NUMBERS[i % 11] + (i % 11 > 4 && r(i, 7) > 0.7 ? 10 : 0) : 0);
    // From a close crop to a full head of hair.
    const shaved = r(i, 3) < 0.16;
    put(2, kit.sock, shaved ? -0.004 : r(i, 3) * 0.02);
    put(3, skin, r(i, 4) > 0.45 ? 0.35 + 0.5 * r(i, 5) : 0);
    put(4, shaved ? mixed(skin, hair, 0.93) : hair, i >= LINESMAN_A ? 1 : 0);
    put(5, kit.trim, kit.cut);
    put(6, i >= REFEREE ? '#101012' : BOOTS[(i * 7 + (i > 10 ? 2 : 0)) % BOOTS.length], 0);
    put(7, keeper ? '#e8eaec' : skin, 0);
    s.scale[i] = keeper ? 1.055 : 0.955 + r(i, 8) * 0.085;
  }
}
