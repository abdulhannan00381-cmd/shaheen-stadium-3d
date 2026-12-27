// node scripts/startup.mjs [url] : where start-up time goes (fresh browser profile, so no shader cache)
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
setTimeout(async () => { console.log('timed out'); await b.close(); process.exit(3); }, 55_000);
const p = await b.newPage(); await p.setViewport({ width: 1440, height: 810 }); const c = await p.createCDPSession();
await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 1000 }); await c.send('Profiler.start');
await p.goto(process.argv[2] || 'http://localhost:4311/'); await p.waitForFunction(() => window.__arden?.store.getState().ready, { timeout: 45_000 });
console.log('ready', await p.evaluate(() => Math.round(performance.now())));
const { profile: q } = await c.send('Profiler.stop'), self = new Map(), by = new Map(q.nodes.map((n) => [n.id, n]));
q.samples.forEach((id, i) => { const f = by.get(id).callFrame, k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber}:${f.columnNumber}`; self.set(k, (self.get(k) || 0) + q.timeDeltas[i] / 1000); });
for (const [k, v] of [...self].sort((x, y) => y[1] - x[1]).slice(0, 14)) console.log(Math.round(v) + ' ms', k);
await b.close(); process.exit(0);
