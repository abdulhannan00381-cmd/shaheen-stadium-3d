// node scripts/behaviour.mjs [url] : the review findings that need real input: button target, cleared picks, next view, context loss, storage
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
setTimeout(async () => { console.log('timed out'); await b.close(); process.exit(3); }, 85_000);
const p = await b.newPage(); await p.setViewport({ width: 1440, height: 810 }); let failed = 0;
p.on('pageerror', (e) => { failed++; console.log('PAGEERROR', e.message); });
const check = (n, ok, extra = '') => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', n, extra); }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const st = (f) => p.evaluate(`(${f})(window.__arden.store.getState())`), still = async () => { await wait(300); await p.waitForFunction(() => !window.__arden.store.getState().moving); }, text = (q) => p.$eval(q, (e) => e.innerText.replace(/\s+/g, ' ')).catch(() => '');
await p.evaluateOnNewDocument(() => localStorage.setItem('arden-park-booked-v1', '{broken'));
await p.goto(process.argv[2] || 'http://localhost:4311/?quality=medium'); await p.waitForFunction(() => window.__arden?.store.getState().ready && !window.__arden.store.getState().moving, { timeout: 40_000 });
check('damaged storage does not stop the page', true);
// Find a section on the near side and cross the bowl to its button.
await p.mouse.move(640, 560); await wait(500); const first = await text('.number');
const box = await (await p.$('.actions-bar .cta')).boundingBox(), crossed = new Set();
for (let i = 1; i <= 40; i++) { await p.mouse.move(640 + ((box.x + 40 - 640) * i) / 40, 560 + ((box.y + 20 - 560) * i) / 40); await wait(16); crossed.add(await st('(s) => s.hovered')); }
check('button keeps its section on the way', first !== '' && (await text('.number')) === first, `${first}, crossed ${[...crossed].join(' ')}`);
await p.mouse.down(); await p.mouse.up(); await still(); check('button opens that section', String(await st('(s) => s.section')) === first);
await p.evaluate(() => { const s = window.__arden.store.getState(); const free = [...Array(20).keys()].map((n) => ({ section: s.section, row: 3, seat: n })); for (const r of free) if (window.__arden.store.getState().seats.length < 2) window.__arden.store.getState().toggleSeat(r); });
await p.keyboard.press('Escape'); await still(); check('overview says seats are held', /2 seats selected in/.test(await text('.id-text')), await text('.id-text'));
check('section left stays lit', String(await st('(s) => s.hovered')) === first);
await p.evaluate(() => window.__arden.store.getState().openSection(308)); await still(); check('clearing is announced', /cleared/.test(await text('.hint')), await text('.hint'));
for (const id of [301, 313, 318, 319]) { await p.evaluate((i) => window.__arden.store.getState().openSection(i), id); await still(); await p.screenshot({ path: `shots/b-${id}.png` }); }
await p.evaluate(() => { const s = window.__arden.store.getState(); for (let n = 0; n < 30; n++) if (window.__arden.store.getState().seats.length < 2) s.toggleSeat({ section: 319, row: 5, seat: n }); s.seeView(); }); await still();
const v1 = await text('.actions-bar .hint'); await p.evaluate(() => [...document.querySelectorAll('.actions-bar button')].find((x) => /Next/.test(x.textContent)).click()); await still(); check('next seat view', (await text('.actions-bar .hint')) !== v1, `${v1} > ${await text('.actions-bar .hint')}`);
const luma = () => p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.drawImage(window.__arden.root().gl.domElement, 0, 0, 32, 32); const d = g.getImageData(0, 0, 32, 32).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; ok(Math.round(s / 3072)); })));
await wait(500); const before = await luma(); await p.evaluate(() => { const e = window.__arden.root().gl.getContext().getExtension('WEBGL_lose_context'); e.loseContext(); setTimeout(() => e.restoreContext(), 700); }); await wait(4000); const after = await luma();
check('same picture after a lost context', Math.abs(before - after) < 4 && before > 20, `${before} > ${after}`);
console.log(failed ? `${failed} FAILED` : 'all passed'); await b.close(); process.exit(failed ? 1 : 0);
