import * as THREE from 'three';
import { FIXTURE } from '@/lib/booking';

const W = 2048, H = 256;
/** Width of the sheet over its height. */
export const SIGN_RATIO = W / H;

export function createSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
/** The venue's name as coverage in red. */
export function drawSign(t: THREE.CanvasTexture, family: string) {
  const g = (t.image as HTMLCanvasElement).getContext('2d')!, text = FIXTURE.venue.toUpperCase(), gap = 34;
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.fillStyle = '#f00';
  g.letterSpacing = `${gap}px`;
  let size = 236; g.font = `700 ${size}px ${family}`;
  // As tall as the sheet allows, and never wider than it.
  size *= Math.min(1, (W - 60) / g.measureText(text).width); g.font = `700 ${size}px ${family}`;
  const cap = g.measureText('H').actualBoundingBoxAscent;
  g.fillText(text, (W - g.measureText(text).width + gap) / 2, (H + cap) / 2);
  t.needsUpdate = true;
}
