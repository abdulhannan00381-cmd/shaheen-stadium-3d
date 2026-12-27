// node scripts/switch.mjs [url] : longest frame gap when the quality changes, first and second time (fresh profile)
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
setTimeout(async () => { console.log('timed out'); await b.close(); process.exit(3); }, 58_000);
const p = await b.newPage(); await p.setViewport({ width: 1440, height: 810 });
p.on('console', (m) => { if (['error', 'warn'].includes(m.type())) console.log(m.type(), m.text().slice(0, 160)); }); p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await p.evaluateOnNewDocument(() => { window.__long = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ entryTypes: ['longtask'] }); });
await p.goto(process.argv[2] || 'http://localhost:4311/'); await p.waitForFunction(() => window.__arden?.store.getState().ready && !window.__arden.store.getState().moving, { timeout: 45_000 });
console.log('start-up long tasks', JSON.stringify(await p.evaluate(() => window.__long.filter((x) => x[1] > 150))));
for (const q of ['high', 'medium', 'high', 'low', 'medium']) console.log(q, await p.evaluate((q) => new Promise((ok) => {
  let last = performance.now(), worst = 0, drawn = 0; const t0 = last, root = window.__arden.root().gl, r = root.render; root.render = function (...a) { drawn ||= performance.now() - t0; return r.apply(this, a); };
  const tick = () => { const t = performance.now(); worst = Math.max(worst, t - last); last = t; if (t - t0 < 5000) requestAnimationFrame(tick); else { root.render = r; ok(`longest gap ${Math.round(worst)} ms, picture resumed after ${Math.round(drawn)} ms`); } };
  window.__arden.store.getState().set({ quality: q, qualityLocked: true }); requestAnimationFrame(tick);
}), q));
await b.close(); process.exit(0);
