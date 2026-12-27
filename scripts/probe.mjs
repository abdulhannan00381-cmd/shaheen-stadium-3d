// node scripts/probe.mjs "<js expression using scene, gl, camera, store>" : evaluate something in the live 3D scene
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1000,600'] });
const kill = setTimeout(() => { b.close(); process.exit(3); }, 50_000);
try {
  const p = await b.newPage(); p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 800)));
  await p.goto(process.argv[3] || 'http://localhost:4310/', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__arden?.store.getState().ready, { timeout: 40_000 });
  console.log(JSON.stringify(await p.evaluate((src) => { const c = document.querySelector('canvas'); const root = window.__arden.root?.(); return new Function('scene', 'gl', 'camera', 'store', 'return (' + src + ')')(root?.scene, root?.gl, root?.camera, window.__arden.store); }, process.argv[2]), null, 1));
} finally { clearTimeout(kill); await b.close(); }
