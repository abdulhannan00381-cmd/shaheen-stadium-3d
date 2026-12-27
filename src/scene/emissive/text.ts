const fontAt = (px: number, family: string) => `700 ${px}px ${family}`;

/** The canvas cannot read CSS variables, and a web font only draws once it has loaded. */
export async function loadDisplayFont() {
  const own = getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim();
  const family = `${own ? own + ', ' : ''}"Arial Narrow", Impact, sans-serif`;
  try { await document.fonts.load(fontAt(100, family), 'SHAHEEN 1945'); await document.fonts.ready; } catch { /* the fallback stack still draws */ }
  return family;
}
