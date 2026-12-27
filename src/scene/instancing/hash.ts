/** Splits a list into wedges round the centre spot, so that instances outside the picture are culled a wedge at a time. */
export function wedges<T extends { x: number; z: number }>(list: T[], n = 8): T[][] {
  const out: T[][] = Array.from({ length: n }, () => []);
  for (const o of list) out[Math.floor(((Math.atan2(o.z, o.x) / (2 * Math.PI) + 1) % 1) * n) % n].push(o);
  return out.filter((w) => w.length);
}
/** Integer hash to 0..1. Cheap enough for every seat and lot, and the same on every load. */
export function hash3(a: number, b: number, c: number) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 16), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
