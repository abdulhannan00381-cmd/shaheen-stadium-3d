// node scripts/close.mjs <outDir> [url] [quality] : the overview zoomed in, low and from three sides, with real mouse input
import puppeteer from 'puppeteer-core';
const [, , out, url = 'http://localhost:4311/', q = 'medium'] = process.argv;
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
setTimeout(async () => { console.log('timed out'); await b.close(); process.exit(3); }, 58_000);
const p = await b.newPage(); await p.setViewport({ width: 1440, height: 810 }); p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await p.goto(`${url}?quality=${q}`); await p.waitForFunction(() => { const s = window.__arden?.store.getState(); return s?.ready && !s.moving; }, { timeout: 45_000 });
const drag = async (dx, dy) => { await p.mouse.move(720, 400); await p.mouse.down(); await p.mouse.move(720 + dx, 400 + dy, { steps: 12 }); await p.mouse.up(); };
await p.mouse.move(720, 400); for (let i = 0; i < 12; i++) await p.mouse.wheel({ deltaY: -240 });
await drag(0, -380); await wait(1300); await p.mouse.move(720, 700); await wait(400); await p.screenshot({ path: `${out}/close1.png` });
await drag(-600, 0); await wait(1300); await p.screenshot({ path: `${out}/close2.png` });
await drag(-700, 0); await wait(1300); await p.screenshot({ path: `${out}/close3.png` });
console.log(JSON.stringify(await p.evaluate(() => window.__arden.camera()))); await b.close(); process.exit(0);
