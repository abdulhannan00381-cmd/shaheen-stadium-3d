import { PALETTE } from '../shared';

type Dir = readonly [number, number, number];
const D = Math.PI / 180;
/** Unit vector pointing TOWARD the light. Azimuth is clockwise from West (-Z), as in spec.ts: 90 = north (+X), 180 = east (+Z). */
const toward = (azimuth: number, elevation: number): Dir => {
  const c = Math.cos(elevation * D);
  return [Math.sin(azimuth * D) * c, Math.sin(elevation * D), -Math.cos(azimuth * D) * c];
};

/**
 * Late afternoon sun over the open bowl; floodlights once the roof is on. Colours are sRGB hex; directions are world space.
 * `outside` applies at U.roof = 0 (overview), `inside` at U.roof = 1 (section and seat views).
 *
 * Units: a white Lambert surface facing a light of intensity I has linear radiance I / PI, before exposure.
 * The environment map is already radiance, so its intensity multiplies the map directly.
 */
export const LIGHTING = {
  /** The only shadow caster inside the bowl: the sun of the baked surroundings from above, the lamps behind the West Stand from the seats. */
  key: { dirs: [[-0.774, 0.292, -0.562], toward(312, 52)] as [Dir, Dir], colors: ['#ffd9a6', '#fff1e2'], outside: 6.2, inside: 1.25 },
  /** Shadowless lights at the four floodlight gantries (see banks.ts), so shine on seats and turf points at a lamp you can see. */
  banks: { color: '#f8f6f0', power: [0.8, 1.5, 1.35, 0.9], outside: 0.5, inside: 0.85 },
  hemisphere: { sky: '#a9bbd6', skyInside: '#666a86', ground: '#8a8272', groundInside: '#c4b48f', outside: 2.3, inside: 1 },
  environment: { outside: 0.45, inside: 0.4 },
  /** Contents of the generated environment map. `gain` is linear radiance over the colour. */
  map: {
    sky: { color: '#2a2148', gain: 1 },
    ground: { color: PALETTE.plaza, gain: 0.45 },
    strip: { color: PALETTE.concourse, gain: 2.5 },
    flood: { color: PALETTE.flood, gain: 14 },
  },
} as const;
