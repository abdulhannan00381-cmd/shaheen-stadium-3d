import { useStadium } from '@/lib/store';

/** Raw input for the rig. Angles are in radians and accumulate until the rig consumes them. */
export interface Gestures {
  /** mouse position, -1..1, y up; 0,0 until the mouse moves after a flight */ x: number; y: number;
  dragX: number; dragY: number; keyX: number; keyY: number;
  /** multiplies the zoom */ zoom: number;
  /** any deliberate input since the last frame */ acted: boolean;
}
export const makeGestures = (): Gestures => ({ x: 0, y: 0, dragX: 0, dragY: 0, keyX: 0, keyY: 0, zoom: 1, acted: false });

const PER_PIXEL = 0.0042, KEY_STEP = 0.11, DRAG_PX = 6;
const OWN_ARROWS = 'input, select, textarea, dialog, [role="grid"], [role="menu"], [role="radiogroup"]';
interface Point { x: number; y: number; x0: number; y0: number; moved: boolean }

export function attachGestures(el: HTMLCanvasElement, g: Gestures) {
  const down = new Map<number, Point>(), off = new AbortController(), signal = off.signal;
  const store = useStadium.getState;
  let spread = 0, previewed: number | null = null, tapped = false, touch = false;
  const gap = () => { const [a, b] = [...down.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  el.style.touchAction = 'none';

  el.addEventListener('pointerdown', (e) => {
    g.acted = true;
    down.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false });
    spread = gap(); previewed = store().hovered; tapped = down.size === 1; touch = e.pointerType !== 'mouse';
  }, { signal, capture: true });
  window.addEventListener('pointermove', (e) => {
    const p = down.get(e.pointerId);
    if (!p) {
      // Only over the scene, so reaching for a button does not swing the view.
      if (e.pointerType === 'mouse' && e.target === el) { g.x = (e.clientX / innerWidth) * 2 - 1; g.y = 1 - (e.clientY / innerHeight) * 2; }
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (down.size > 1) { const now = gap(); if (spread > 0 && now > 0) g.zoom *= now / spread; spread = now; tapped = false; return; }
    if (!p.moved && Math.hypot(p.x - p.x0, p.y - p.y0) < DRAG_PX) return;
    p.moved = true; tapped = false; el.style.cursor = 'grabbing';
    g.dragX += dx * PER_PIXEL; g.dragY += dy * PER_PIXEL;
  }, { signal });
  const up = (e: PointerEvent) => { if (down.delete(e.pointerId)) { spread = gap(); el.style.cursor = ''; } };
  window.addEventListener('pointerup', up, { signal });
  window.addEventListener('pointercancel', up, { signal });
  el.addEventListener('wheel', (e) => { e.preventDefault(); g.acted = true; g.zoom *= Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0016); }, { signal, passive: false });

  // A finger cannot hover. The first tap is replayed as a hover, which previews the section; a second tap on it goes through and opens it.
  window.addEventListener('click', (e) => {
    if (e.target !== el || !touch || !tapped || store().view !== 'overview') return;
    el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: e.clientX, clientY: e.clientY, pointerId: 1, pointerType: 'touch' }));
    if (store().hovered !== null && store().hovered !== previewed) e.stopPropagation();
  }, { signal, capture: true });

  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const s = store();
    if (s.checkout || s.listOpen || (e.target instanceof Element && e.target.closest(OWN_ARROWS))) return;
    if (e.key === 'ArrowLeft') g.keyX -= KEY_STEP;
    else if (e.key === 'ArrowRight') g.keyX += KEY_STEP;
    else if (e.key === 'ArrowUp') g.keyY += KEY_STEP * 0.6;
    else if (e.key === 'ArrowDown') g.keyY -= KEY_STEP * 0.6;
    else if (e.key === '+' || e.key === '=') g.zoom *= 1.12;
    else if (e.key === '-') g.zoom /= 1.12;
    else return;
    e.preventDefault(); g.acted = true;
  }, { signal });
  return () => off.abort();
}
