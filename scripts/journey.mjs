// node scripts/journey.mjs [mouse|touch|landscape] [--url=http://localhost:4311/] : a real booking with real input, first-flight timing, and screenshots in shots/j-*
import puppeteer from 'puppeteer-core';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const kind = process.argv[2] || 'mouse', url = (process.argv.find((a) => a.startsWith('--url=')) || '--url=http://localhost:4311/').slice(6);
const lock = path.join(os.tmpdir(), 'arden-shoot.lock'), t0 = Date.now();
for (;;) { try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); break; } catch { if (Date.now() - t0 > 100_000) { console.error('lock busy'); process.exit(2); } await new Promise((r) => setTimeout(r, 500)); } }
let b; const end = async (c) => { await b?.close(); fs.rmSync(lock, { force: true }); process.exit(c); };
setTimeout(() => { console.error('timed out'); end(3); }, 70_000);
const [w, h] = { mouse: [1440, 810], touch: [390, 844], landscape: [844, 390] }[kind], touch = kind !== 'mouse';
try {
  b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', `--window-size=${w},${h}`] });
  const p = await b.newPage(); await p.setViewport({ width: w, height: h, isMobile: touch, hasTouch: touch });
  p.on('console', (m) => m.type() === 'error' && console.log('console error:', m.text().slice(0, 300))); p.on('pageerror', (e) => console.log('pageerror:', e.message));
  await p.evaluateOnNewDocument(() => { window.__long = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true }); });
  await p.goto(url); await p.waitForFunction(() => window.__arden?.store.getState().ready, { timeout: 40_000 });
  const S = (f, ...a) => p.evaluate(f, ...a), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const still = async () => { await wait(300); await p.waitForFunction(() => !window.__arden.store.getState().moving, { timeout: 15_000 }); await wait(500); };
  console.log('ready ms', await S(() => Math.round(performance.now())), 'long tasks', JSON.stringify(await S(() => window.__long)));
  await still();
  const press = (x, y) => (touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y)), shot = (n) => p.screenshot({ path: `shots/j-${kind}-${n}.png` });
  const at = (seat) => S((r) => { // screen position of a seat, from its instance matrix
    const { scene, camera } = window.__arden.root(); const m = scene.getObjectByName('seats-' + r.section), i = r.i, e = m.instanceMatrix.array, v = camera.position.clone().set(e[i * 16 + 12], e[i * 16 + 13] + 0.6, e[i * 16 + 14]).project(camera);
    return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight];
  }, seat);
  const text = (sel) => S((q) => document.querySelector(q)?.innerText.replace(/\n/g, ' | '), sel);
  const button = async (name) => { const el = await p.evaluateHandle((n) => [...document.querySelectorAll('button')].reverse().find((x) => x.innerText.toLowerCase().includes(n.toLowerCase())), name); if (!el.asElement()) throw new Error('no button ' + name); return touch ? el.asElement().tap() : el.asElement().click(); };
  const id = 118, mid = await S((n) => window.__arden.root().scene.getObjectByName('seats-' + n).count >> 1, id), [x, y] = await at({ section: id, i: mid });
  if (!touch) { await p.mouse.move(x, y, { steps: 8 }); await wait(400); await shot('hover'); }
  await S(() => { window.__f = []; let l = performance.now(); const g = (t) => { window.__f.push(t - l); l = t; requestAnimationFrame(g); }; requestAnimationFrame(g); });
  if (touch) { await p.touchscreen.tap(x, y); await wait(500); await shot('preview'); if (await S(() => window.__arden.store.getState().view) === 'overview') await button('See the seats'); } else await press(x, y);
  await still();
  console.log('first flight', JSON.stringify(await S(() => { const f = window.__f.slice(2).sort((a, b) => a - b); return { median: f[f.length >> 1].toFixed(1), p95: f[(f.length * 0.95) | 0].toFixed(1), worst: f.at(-1).toFixed(0) }; })), 'section', await S(() => window.__arden.store.getState().section));
  let picked = 0;
  for (let i = mid + 20; i < mid + 120 && picked < 2; i++) { const [sx, sy] = await at({ section: await S(() => window.__arden.store.getState().section), i }); if (sx < 60 || sx > w - 60 || sy < 90 || sy > h - 160) continue; if (!touch) { await p.mouse.move(sx, sy); await wait(60); } await press(sx, sy); await wait(120); picked = await S(() => window.__arden.store.getState().seats.length); }
  console.log('picked by pressing 3D seats:', picked); await wait(300); await shot('picked');
  await button('Seat map'); await wait(500); await shot('map');
  if (!touch) {
    console.log('focus in map:', await S(() => document.activeElement?.className));
    await p.keyboard.press('ArrowUp'); await p.keyboard.press('Enter'); await wait(100); console.log('seats after keyboard pick:', await S(() => window.__arden.store.getState().seats.length));
    await p.keyboard.press('Escape'); await wait(500); console.log('after Escape: view', await S(() => window.__arden.store.getState().view), 'map open', !!(await p.$('.seatmap')), 'focus', await S(() => document.activeElement?.className));
  } else { await button('Close'); await wait(400); }
  await button('See the view'); await still(); await shot('seat'); console.log('seat bar:', await text('.bottom'));
  if (touch) { const t = await p.touchscreen.touchStart(w * 0.7, h * 0.4); for (let i = 1; i < 12; i++) await t.move(w * 0.7 - i * w * 0.04, h * 0.4); await t.end(); } else await p.mouse.move(w * 0.95, h * 0.5, { steps: 10 });
  await wait(1200); await shot('look');
  await button('Buy '); await wait(500); await button('Confirm booking'); await wait(200); console.log('invalid form:', await S(() => [...document.querySelectorAll('.error')].map((e) => e.innerText)));
  await p.type('#name', 'Sam Example'); await p.type('#email', 'sam@example.com'); await button('Confirm booking'); await wait(700); await shot('tickets');
  console.log('tickets:', await S(() => ({ focus: document.activeElement?.innerText, scrollTop: document.querySelector('dialog')?.scrollTop, tickets: document.querySelectorAll('.ticket').length, saved: JSON.parse(localStorage.getItem('arden-park-booked-v1') || '[]').length })));
  await button('Back to the stadium'); await still(); await wait(300); console.log('after: view', await S(() => window.__arden.store.getState().view), 'focus', await S(() => document.activeElement?.tagName));
  await button('Back'); await still(); await shot('end'); console.log('back at', await S(() => window.__arden.store.getState().view), 'gl', JSON.stringify(await S(() => window.__arden.gl())));
} catch (e) { console.log('FAILED', e.message); await end(1); }
await end(0);
