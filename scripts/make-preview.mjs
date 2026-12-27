// PREVIEW=1 npx next build && node scripts/make-preview.mjs : collects the export into preview/ for hosting under any sub-path
import fs from 'node:fs';
fs.rmSync('preview', { recursive: true, force: true });
fs.cpSync('.next-preview/_next/static', 'preview/app/static', { recursive: true, filter: (p) => !/_(buildManifest|ssgManifest|clientMiddlewareManifest)\.js/.test(p) });
fs.copyFileSync('.next-preview/icon.svg', 'preview/icon.svg');
const about = 'A 3D stadium ticket-booking demo for the fictional Shaheen Stadium in Lahore, Pakistan. Look over the futuristic stadium, watch the match being played, pick a section, choose seats, see the pitch from the seat and complete a demo checkout. A faceted glass and champagne-metal stadium in afternoon light, blue stands, live video screens. Real-time WebGL with pre-computed light. No payment is taken.';
const html = fs.readFileSync('.next-preview/index.html', 'utf8').replace(/href="\/icon\.svg[^"]*"/g, 'href="./icon.svg"').replace('</title>', `</title><meta name="claude:search" content="${about}">`);
fs.writeFileSync('preview/index.html', html);
// The artifact host reserves names that start with an underscore, so _next/ becomes app/ in the files and in every reference.
for (const f of fs.readdirSync('preview', { recursive: true })) if (/\.(js|css|html)$/.test(f)) fs.writeFileSync('preview/' + f, fs.readFileSync('preview/' + f, 'utf8').replaceAll('_next/', 'app/'));
fs.rmSync('preview/app/static/media/' + (fs.readdirSync('preview/app/static/media').find((f) => f.startsWith('icon')) ?? '-'), { force: true });
console.log(fs.readdirSync('preview', { recursive: true }).filter((f) => fs.statSync('preview/' + f).isFile()).map((f) => f.replaceAll('\\', '/')).join('\n'));
