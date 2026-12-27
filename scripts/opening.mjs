// node scripts/opening.mjs [url] [--mobile] [--why] : every frame of the opening move, as a visitor with an empty cache sees it
import puppeteer from 'puppeteer-core';
const url = process.argv.slice(2).find((a) => !a.startsWith('--')) || 'http://localhost:4311/', mobile = process.argv.includes('--mobile');
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
setTimeout(async () => { console.log('timed out'); await b.close(); process.exit(3); }, 58_000);
const p = await b.newPage(); await p.setViewport(mobile ? { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { width: 1440, height: 810 });
await p.evaluateOnNewDocument(() => {
  const f = (window.__frames = []); let last = 0;
  const go = (t) => { const s = window.__arden?.store.getState(); f.push([t, t - last, s?.ready ? (s.moving ? 1 : 2) : 0]); last = t; requestAnimationFrame(go); }; requestAnimationFrame(go);
});
const why = process.argv.includes('--why'), c = await p.createCDPSession();
if (why) { await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 1000 }); await c.send('Profiler.start'); }
await p.goto(url); await p.waitForFunction(() => { const s = window.__arden?.store.getState(); return s?.ready && !s.moving; }, { timeout: 50_000 }); await new Promise((r) => setTimeout(r, 1500));
const f = await p.evaluate(() => window.__frames), part = (k) => f.filter((x) => x[2] === k).map((x) => x[1]).slice(1), q = (a, k) => a.length ? +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * k))].toFixed(1) : null;
const show = (n, a) => console.log(n.padEnd(10), 'frames', a.length, '| median', q(a, .5), '| 95%', q(a, .95), '| longest', q(a, 1), '| over 50 ms:', a.filter((x) => x > 50).length);
console.log('curtain opens after', Math.round(f.find((x) => x[2] > 0)[0]), 'ms; longest stop behind it', Math.round(Math.max(...part(0))), 'ms');
show('opening', part(1)); show('at rest', part(2));
if (why) {
  // What ran inside the three longest frames before and after the curtain: outermost named work, then the busiest function.
  const now = await p.evaluate(() => performance.now()), { profile: q } = await c.send('Profiler.stop'), by = new Map(q.nodes.map((n) => [n.id, n])), up = new Map(); q.nodes.forEach((n) => n.children?.forEach((k) => up.set(k, n.id)));
  let t = q.startTime; const at = q.timeDeltas.map((d) => (t += d)), off = q.endTime / 1000 - now, name = (n) => `${n.callFrame.functionName || 'anon'}:${n.callFrame.lineNumber}:${n.callFrame.columnNumber}`;
  for (const [title, on] of [['behind the curtain', (x) => x[2] === 0], ['opening', (x) => x[2] === 1]]) for (const x of f.filter(on).slice(1).sort((m, n) => n[1] - m[1]).slice(0, 3)) {
    const self = new Map(), all = new Map();
    q.samples.forEach((id, i) => { const ms = at[i] / 1000 - off; if (ms < x[0] - x[1] || ms > x[0] + 8) return; const d = q.timeDeltas[i] / 1000, n = by.get(id); self.set(name(n), (self.get(name(n)) || 0) + d); const seen = new Set(); for (let k = id; k; k = up.get(k)) { const m = name(by.get(k)); if (!seen.has(m)) { seen.add(m); all.set(m, (all.get(m) || 0) + d); } } });
    const top = (m, n) => [...m].sort((g, h) => h[1] - g[1]).slice(0, n).map(([k, v]) => `${k} ${Math.round(v)}`).join(', ');
    console.log(`\n${title}: ${Math.round(x[1])} ms at ${Math.round(x[0])} (frame ${f.filter(on).indexOf(x)})\n  self: ${top(self, 7)}\n  within: ${top(all, 16)}`);
  }
}
await b.close(); process.exit(0);
