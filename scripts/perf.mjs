// node scripts/perf.mjs [quality] [url] : frame times over 3 s per view, plus the cost of the gantry lights
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
setTimeout(async () => { console.log('timed out'); await b.close(); process.exit(3); }, 58_000);
const p = await b.newPage(); await p.setViewport({ width: 1440, height: 810 });
await p.goto(`${process.argv[3] || 'http://localhost:4311/'}?quality=${process.argv[2] || 'medium'}`);
await p.waitForFunction(() => window.__arden?.store.getState().ready && !window.__arden.store.getState().moving, { timeout: 40_000 });
const run = (n) => p.evaluate((ms) => new Promise((ok) => { const f = []; let l = performance.now(), t0 = l; const g = () => { const t = performance.now(); f.push(t - l); l = t; if (t - t0 < ms) requestAnimationFrame(g); else { f.sort((a, b) => a - b); ok(`median ${f[f.length >> 1].toFixed(1)} p95 ${f[(f.length * 0.95) | 0].toFixed(1)} mean ${(f.reduce((a, b) => a + b) / f.length).toFixed(1)} (${f.length} frames)`); } }; requestAnimationFrame(g); }), n);
const go = async (s) => { await p.evaluate((x) => window.__arden.store.getState().set(x), s); await new Promise((r) => setTimeout(r, 400)); await p.waitForFunction(() => !window.__arden.store.getState().moving); await new Promise((r) => setTimeout(r, 400)); };
console.log('overview', await run(3000));
await go({ section: 207, view: 'section' }); console.log('section ', await run(3000));
await go({ seats: [{ section: 207, row: 4, seat: 8 }], view: 'seat' }); console.log('seat    ', await run(3000));
await go({ section: 312, seats: [{ section: 312, row: 12, seat: 20 }], view: 'seat' }); console.log('seat 312', await run(3000));
await b.close(); process.exit(0);
