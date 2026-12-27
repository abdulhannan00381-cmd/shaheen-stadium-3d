// node scripts/back.mjs mouse|touch [url] : every step back, by button, Esc and the browser's own Back
import puppeteer from 'puppeteer-core';
const url = process.argv[3] || 'http://localhost:4311/', b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
setTimeout(async () => { console.log('timed out'); await b.close(); process.exit(3); }, 100_000);
let failed = 0; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
for (const touch of [process.argv[2] === 'touch']) {
  const p = await b.newPage(); await p.setViewport(touch ? { width: 390, height: 844, isMobile: true, hasTouch: true } : { width: 1440, height: 810 });
  p.on('pageerror', (e) => { failed++; console.log('PAGEERROR', e.message); });
  await p.goto(url); await p.waitForFunction(() => { const s = window.__arden?.store.getState(); return s?.ready && !s.moving; }, { timeout: 40_000 });
  const at = () => p.evaluate(() => { const s = window.__arden.store.getState(); return s.view + (s.checkout ? '+checkout' : '') + (s.listOpen ? '+list' : ''); });
  const still = async () => { await wait(350); await p.waitForFunction(() => !window.__arden.store.getState().moving); await wait(150); };
  const deep = async () => { await p.evaluate(() => { const g = window.__arden.store.getState; g().openSection(205); for (let n = 0; n < 40 && !g().seats.length; n++) g().toggleSeat({ section: 205, row: 3, seat: n }); }); await still(); await p.evaluate(() => window.__arden.store.getState().seeView()); await still(); await p.evaluate(() => window.__arden.store.getState().set({ checkout: true })); await wait(400); };
  const press = async (label) => { const h = await p.evaluateHandle((l) => [...(document.querySelector('dialog[open]') ?? document).querySelectorAll('button')].filter((x) => x.innerText.trim().toLowerCase().startsWith(l.toLowerCase()) && x.getClientRects().length).pop(), label); await (touch ? h.tap() : h.click()); };
  const ways = { button: () => press('Back'), browser: () => p.evaluate(() => history.back()), ...(touch ? {} : { esc: () => p.keyboard.press('Escape') }) };
  for (const [name, go] of Object.entries(ways)) {
    await deep(); const seen = [await at()];
    if (name === 'button') await p.screenshot({ path: `shots/back-checkout-${touch ? 'touch' : 'mouse'}.png` });
    for (let i = 0; i < 3; i++) { await go(); await still(); seen.push(await at()); if (name === 'button' && i === 0) await p.screenshot({ path: `shots/back-seat-${touch ? 'touch' : 'mouse'}.png` }); }
    const ok = seen.join(' > ') === 'seat+checkout > seat > section > overview', step = await p.evaluate(() => history.state?.step); if (!ok || step !== 0) failed++;
    console.log(ok && step === 0 ? 'ok  ' : 'FAIL', touch ? 'touch' : 'mouse', name, seen.join(' > '), '| history step', step);
  }
  await p.evaluate(() => window.__arden.store.getState().set({ listOpen: true })); await wait(400); await p.evaluate(() => history.back()); await wait(500); const l = await at(); if (l !== 'overview') failed++; console.log(l === 'overview' ? 'ok  ' : 'FAIL', 'list closes with browser back');
  await p.close();
}
console.log(failed ? `${failed} FAILED` : 'all passed'); await b.close(); process.exit(failed ? 1 : 0);
