import type { Quality } from '@/lib/store';

/** Colours in sRGB. Convert through THREE.Color, never by hand. */
export const PALETTE = {
  seat: '#0b4f98', seatDeep: '#083a76', seatLight: '#f2f5f7', seatTrim: '#23272f', seatMetal: '#a9b0b8', clubSeat: '#ab6339', clubShell: '#3b3034', clubWood: '#74432a', clubBrass: '#c39a62', clubFloor: '#33262b', free: '#7af2c1', selected: '#ffe27a', sold: '#2b3f40',
  concrete: '#696b73', aisle: '#a3a2a0', nosing: '#e8ebee', rim: '#15191b', plaza: '#959a98',
  concourse: '#ffd3a1', ribbonWhite: '#f2f5f7', flood: '#f6f3ea',
  turfA: '#8cbb2c', turfB: '#b7dc49', line: '#f6f8ec',
  cta: '#ecf26a',
} as const;

/** Frames that hidden parts are drawn, at zero strength behind the loading screen, so their shaders compile before the first dive. */
export const WARM_FRAMES = 3;

/** Uniform objects shared by reference. The camera rig is the only writer of roof, haze, focus. */
export const U = {
  /** seconds; frozen under reduced motion */ time: { value: 0 },
  /** 0 = roof hidden (overview), 1 = roof present (seat view) */ roof: { value: 0 },
  /** 0 = clear, 1 = floodlit haze inside the bowl */ haze: { value: 0 },
  /** 0..1, how strongly the open section's seats show availability */ focus: { value: 0 },
};

export interface QualitySettings { dpr: [number, number]; shadow: number; ao: boolean; bloom: boolean; smaa: boolean; seatDetail: 'full' | 'lite'; particles: number; samples: number }
export const QUALITY: Record<Quality, QualitySettings> = {
  low: { dpr: [0.75, 1], shadow: 1024, ao: false, bloom: true, smaa: false, seatDetail: 'lite', particles: 0, samples: 0 },
  medium: { dpr: [1, 1.25], shadow: 2048, ao: false, bloom: true, smaa: true, seatDetail: 'full', particles: 250, samples: 0 },
  high: { dpr: [1, 1.75], shadow: 4096, ao: true, bloom: true, smaa: true, seatDetail: 'full', particles: 600, samples: 0 },
};
