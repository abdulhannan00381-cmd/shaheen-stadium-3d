import { SECTIONS, bowlPoint, rowD, rowY } from '@/lib/stadium/spec';

/** The overview's floating label. The interface registers its element; the rig moves it without React. */
export const LABEL: { el: HTMLElement | null } = { el: null };

/** Where the leader line touches each section: near the top of its rake. */
export const ANCHORS = new Map(SECTIONS.map((s) => {
  const row = Math.round((s.tier.rows - 1) * 0.72);
  return [s.id, bowlPoint(s.tMid, rowD(s.tier, row) + 0.4, rowY(s.tier, row) + 1)] as const;
}));
