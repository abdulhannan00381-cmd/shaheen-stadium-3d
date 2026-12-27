// node scripts/shoot-frame.mjs <url> <png> : screenshots a page that holds the app in a sandboxed frame
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const kill = setTimeout(() => { b.close(); process.exit(3); }, 45_000);
const p = await b.newPage(); await p.setViewport({ width: 1200, height: 700 });
p.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 500))); p.on('pageerror', (e) => console.log('pageerror', e.message)); p.on('requestfailed', (r) => console.log('failed', r.url()));
await p.goto(process.argv[2]); await new Promise((r) => setTimeout(r, 14_000)); await p.screenshot({ path: process.argv[3] }); clearTimeout(kill); await b.close(); console.log('done');
