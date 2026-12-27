import { LINES, bowlFrame, walk } from '@/lib/stadium/spec';

/** Panels per corner gantry, and the width of one panel in metres. */
export const BANK_PANELS = 5, BANK_PANEL_W = 11;
const ROOF_D = LINES.roof.dIn + 1.2;

/** Loop coordinates of the four corner middles, where the outward normal is diagonal. */
function cornerTs() {
  let lo = 0, hi = 0.25;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2, f = bowlFrame(m, 0); if (f.nx < -f.nz) lo = m; else hi = m; }
  return [lo, 0.5 - lo, 0.5 + lo, 1 - lo];
}
/** Each corner carries a curved row of panels along the inner roof edge. The scene's real lights stand in their middles. */
export const BANKS = cornerTs().map((t) => ({
  centre: bowlFrame(t, ROOF_D),
  panels: Array.from({ length: BANK_PANELS }, (_, i) => walk(t, (i - (BANK_PANELS - 1) / 2) * (BANK_PANEL_W + 0.3), ROOF_D)),
}));
export const BANK_Y = LINES.roof.yIn - 3.5;
