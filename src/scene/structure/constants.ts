import { LINES } from '@/lib/stadium/spec';

/** Floor-edge slabs on the facade: light bands sit on the outward face at offset d, centred on each y. */
export const FACADE_BANDS: { y: number[]; d: number } = { y: [7, 15, 23], d: LINES.facade.d + 0.35 };
/** Height of the slab faces that carry the bands. */
export const FACADE_SLAB_HEIGHT = 0.5;

export const ROOF_THICKNESS = 0.3;
/** Top of the roof skin at offset d. */
export const roofTop = (d: number) => {
  const { dIn, yIn, dOut, yOut } = LINES.roof;
  return yIn + ((d - dIn) / (dOut - dIn)) * (yOut - yIn);
};
/** Circumferential roof members; the lights hang under them. */
export const ROOF_RING_D = [18, 25, 32, 39, 45];
export const ROOF_RING_DEPTH = 0.35;
/** Rows of small lights, just below the ring members on the roof underside. */
export const ROOF_LIGHT_RINGS = ROOF_RING_D.map((d) => ({ d, y: roofTop(d) - ROOF_THICKNESS - ROOF_RING_DEPTH - 0.08 }));
