// node scripts/shoot.mjs <plan> [--url=http://localhost:4310/] [--size=1440x810] [--quality=medium] [--reduced] [--mobile] [--out=shots]
// plan: comma list of overview | section:205 | seat:205:3:14 | hover:308 | wait:800 | fps | text ... Example: overview,section:205,seat:205:3:14
// Real Chrome with the machine's GPU. A lock file keeps it to one browser at a time.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2), opt = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const plan = (args.find((a) => !a.startsWith('--')) || 'overview').split(',');
const [w, h] = String(opt.size || (opt.mobile ? '390x844' : '1440x810')).split('x').map(Number);
const out = String(opt.out || 'shots'), tag = opt.tag ? opt.tag + '-' : '';
fs.mkdirSync(out, { recursive: true });

const lock = path.join(os.tmpdir(), 'arden-shoot.lock'), t0 = Date.now();
for (;;) {
  try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); break; } catch {
    if (Date.now() - fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs > 90_000) fs.rmSync(lock, { force: true });
    if (Date.now() - t0 > 100_000) { console.error('another capture is still running'); process.exit(2); }
    await new Promise((r) => setTimeout(r, 500));
  }
}
let browser;
const stop = setTimeout(async () => { console.error('capture timed out after 75 s'); await browser?.close(); fs.rmSync(lock, { force: true }); process.exit(3); }, 75_000);
try {
  browser = await puppeteer.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', `--window-size=${w},${h}`],
  });
  const page = await browser.newPage(), logs = [];
  await page.setViewport({ width: w, height: h, isMobile: !!opt.mobile, hasTouch: !!opt.mobile });
  if (opt.reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  page.on('console', (m) => { if (['error', 'warn'].includes(m.type())) logs.push(`${m.type()}: ${m.text().slice(0, 1500)}`); });
  page.on('pageerror', (e) => logs.push('pageerror: ' + (e.stack || e.message).slice(0, 1200)));
  page.on('requestfailed', (r) => logs.push('failed: ' + r.url()));
  const url = new URL(String(opt.url || 'http://localhost:4310/')); if (opt.quality) url.searchParams.set('quality', String(opt.quality));
  if (opt.nowebgl) url.searchParams.set('nowebgl', '1');
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  const S = (fn, ...a) => page.evaluate(fn, ...a);
  if (!opt.nowebgl) {
    await page.waitForFunction(() => window.__arden?.store.getState().ready, { timeout: 45_000 });
    console.log('ready after', Date.now() - t0, 'ms');
    await page.waitForFunction(() => !window.__arden.store.getState().moving, { timeout: 15_000 });
  }
  const settle = async () => { await new Promise((r) => setTimeout(r, 250)); await page.waitForFunction(() => !window.__arden || !window.__arden.store.getState().moving, { timeout: 15_000 }); await new Promise((r) => setTimeout(r, 450)); };
  for (const step of plan) {
    const [k, a, b, c] = step.split(':');
    if (k === 'wait') { await new Promise((r) => setTimeout(r, +a)); continue; }
    if (k === 'overview') await S(() => window.__arden.store.getState().set({ view: 'overview' }));
    if (k === 'section') await S((id) => window.__arden.store.getState().openSection(id), +a);
    if (k === 'hover') await S((id) => window.__arden.store.getState().set({ hovered: id }), +a);
    if (k === 'seat') await S((s, r, n) => window.__arden.store.getState().set({ section: s, seats: [{ section: s, row: r, seat: n }], view: 'seat' }), +a, +b, +c);
    if (k === 'click') { await page.click(a); await new Promise((r) => setTimeout(r, 500)); }
    if (k === 'move') { await page.mouse.move(+a * w, +b * h, { steps: 6 }); await new Promise((r) => setTimeout(r, 1200)); }
    if (k !== 'nowebgl') await settle(); else await new Promise((r) => setTimeout(r, 1000));
    const perf = await S(() => new Promise((res) => { const f = []; let last = performance.now(); const go = (t) => { f.push(t - last); last = t; if (f.length < 45) requestAnimationFrame(go); else { f.shift(); f.sort((x, y) => x - y); res({ medianMs: +f[22].toFixed(1), p95Ms: +f[41].toFixed(1), gl: window.__arden?.gl?.() }); } }; requestAnimationFrame(go); }));
    const file = path.join(out, `${tag}${step.replace(/[^\w.-]+/g, '-')}.png`);
    await page.screenshot({ path: file });
    console.log(file, JSON.stringify(perf));
  }
  console.log(logs.length ? 'CONSOLE\n' + [...new Set(logs)].slice(0, 20).join('\n') : 'console clean');
} catch (e) { console.error('FAILED', e.message); process.exitCode = 1; } finally { clearTimeout(stop); await browser?.close(); fs.rmSync(lock, { force: true }); }
