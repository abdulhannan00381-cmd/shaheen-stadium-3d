import * as THREE from 'three';

type G = CanvasRenderingContext2D;
const FLAG_GREEN = '#01411c';

/** Pakistan's flag: white quarter at the hoist, crescent and star on dark green. Three units wide to two high. */
export function drawFlag(g: G, x: number, y: number, h: number) {
  const w = h * 1.5, cx = x + h * 0.9375, cy = y + h / 2, k = Math.SQRT1_2 * h;
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = FLAG_GREEN; g.fillRect(x, y, w, h);
  g.fillStyle = '#ffffff'; g.fillRect(x, y, w / 4, h);
  g.beginPath(); g.arc(cx, cy, h * 0.3, 0, 7); g.fill();
  g.fillStyle = FLAG_GREEN; g.beginPath(); g.arc(cx + k * 0.085, cy - k * 0.085, h * 0.272, 0, 7); g.fill();
  const sx = cx + k * 0.165, sy = cy - k * 0.165;
  g.fillStyle = '#ffffff'; g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 4 + (i * Math.PI) / 5, r = h * (i % 2 ? 0.042 : 0.108); g.lineTo(sx + r * Math.cos(a), sy + r * Math.sin(a)); }
  g.closePath(); g.fill();
  g.restore();
}
export function flagTexture() {
  const c = document.createElement('canvas'); c.width = 384; c.height = 256;
  drawFlag(c.getContext('2d')!, 0, 0, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** Five rows of one long band (emissive/art/ribbon.webp), shared by both ribbons and the pitch wall. Made by design-options/brand/app-art.mjs. */
export const ROWS = 5, ROW_W = 4096, ROW_H = 192;

/* ------------------------------------------------------------- match clock */
const HALF = 45 * 60, STARTED = 22 * 60 + 41;
/** Second half: the clock runs from 45:00 to 90:00. */
export const clockAt = (time: number) => { const s = HALF + (Math.floor(STARTED + time) % HALF); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
export function createClock() {
  const c = document.createElement('canvas'); c.width = 352; c.height = 168;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
export function drawClock(t: THREE.Texture, family: string, text: string) {
  const c = t.image as HTMLCanvasElement, g = c.getContext('2d')!;
  g.fillStyle = '#07182f'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#ecf26a'; g.font = `700 100px ${family}`; g.textAlign = 'center';
  const cap = g.measureText('0').actualBoundingBoxAscent;
  // Figures keep their places while the seconds change.
  const step = 46, xs = [-2.3, -1.3, -0.5, 0.3, 1.3].map((k) => c.width / 2 + (k + 0.5) * step);
  [...text].forEach((ch, i) => g.fillText(ch, xs[i], (c.height + cap) / 2));
  t.needsUpdate = true;
}
