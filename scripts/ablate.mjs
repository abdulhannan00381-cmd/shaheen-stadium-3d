// node scripts/ablate.mjs [url] : cost of each part of the overview, by hiding it. Uncapped frames, so the numbers add up.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
setTimeout(async () => { console.log('timed out'); await b.close(); process.exit(3); }, 75_000);
const p = await b.newPage(); await p.setViewport({ width: 1440, height: 810 });
await p.goto(`${process.argv[2] || 'http://localhost:4311/'}?quality=medium`);
await p.waitForFunction(() => window.__arden?.store.getState().ready && !window.__arden.store.getState().moving, { timeout: 40_000 });
await new Promise((r) => setTimeout(r, 1500));
console.log(await p.evaluate(async () => {
  const root = window.__arden.root(), gl = root.gl.getContext(), px = new Uint8Array(4), items = new Map();
  const time = async (n) => { const f = []; for (let i = 0; i < n + 3; i++) { await new Promise(requestAnimationFrame); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); f.push(performance.now()); } const d = f.slice(3).map((t, i) => t - f[i + 2]).sort((a, c) => a - c); return d[d.length >> 1]; };
  root.scene.traverse((o) => { if (!o.isMesh && !o.isPoints && !o.isLineSegments) return; let v = true; o.traverseAncestors((a) => { v &&= a.visible; }); if (!v || !o.visible) return;
    let a = o; const path = []; while (a && a !== root.scene) { path.unshift(a.name || a.type); a = a.parent; }
    const key = /^seats/.test(o.name) ? 'seats' : path.join('/') + '|' + (o.material.name || o.material.type) + '|' + (o.geometry.name || ''); const tris = ((o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : (o.geometry.instanceCount !== undefined && Number.isFinite(o.geometry.instanceCount) ? o.geometry.instanceCount : 1));
    const e = items.get(key + (key === 'seats' ? '' : '#' + o.id)) || { list: [], tris: 0 }; e.list.push(o); e.tris += tris; items.set(key + (key === 'seats' ? '' : '#' + o.id), e); });
  const base = await time(30), out = [];
  const rank = [...items].sort((a, c) => c[1].tris - a[1].tris).slice(0, 34);
  const layer = (list, on) => list.forEach((o) => (on ? o.layers.enable(0) : o.layers.disable(0)));
  for (const [k, e] of rank) { layer(e.list, false); const t = await time(12); layer(e.list, true); out.push([(base - t), k, Math.round(e.tris)]); }
  const all = [...items.values()].flatMap((e) => e.list); layer(all, false); const empty = await time(20); layer(all, true);
  const again = await time(30);
  return `base ${base.toFixed(1)} / ${again.toFixed(1)} ms, nothing drawn ${empty.toFixed(1)} ms\n` + out.sort((a, c) => c[0] - a[0]).map((r) => `${r[0].toFixed(1).padStart(6)} ms  ${String(r[2]).padStart(8)}  ${r[1]}`).join('\n');
}));
await b.close(); process.exit(0);
