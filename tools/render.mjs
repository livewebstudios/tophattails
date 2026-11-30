#!/usr/bin/env node
// tools/render.mjs: headless render of the chimney posters and the part plates, using the same kit the pages use.
// Writes assets/img/poster/*.webp (+ .json anchor ratios), assets/img/plates/{real,line}-<part>.webp and plates.json (sizes).
// Usage: node tools/render.mjs [posters|plates|test <name> "<query>"]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';
import { serve } from './serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8771;
const PARTS = ['cap', 'crown', 'liner', 'masonry', 'flashing', 'creosote', 'smoke', 'damper', 'firebox'];
const D3 = 'style=line&yaw=24&pitch=22&line=bfe3ff&fill=0c2136&accent=f26a21&lw=2.2';
const jobs = [];
const what = process.argv[2] || 'all';
if (what === 'all' || what === 'posters') {
  jobs.push(['assets/img/poster/d1-assembled', 'style=real&mode=assembled&w=1000&yaw=26&pitch=22&accent=f26a21', true]);
  jobs.push(['assets/img/poster/d1-exploded', 'style=real&mode=exploded&w=1000&yaw=26&pitch=22&accent=f26a21', true]);
  jobs.push(['assets/img/poster/d2-assembled', 'style=real&mode=assembled&w=1200&yaw=-24&pitch=22&accent=b3362b', true]);
  jobs.push(['assets/img/poster/d3-line', `${D3}&mode=assembled&w=1200`, true]);
  // smaller files of the three hero posters, picked by srcset on phones
  jobs.push(['assets/img/poster/d1-assembled-700', 'style=real&mode=assembled&w=700&yaw=26&pitch=22&accent=f26a21', false]);
  jobs.push(['assets/img/poster/d2-assembled-800', 'style=real&mode=assembled&w=800&yaw=-24&pitch=22&accent=b3362b', false]);
  jobs.push(['assets/img/poster/d3-line-700', `${D3}&mode=assembled&w=700`, false]);
}
if (what === 'all' || what === 'plates') {
  for (const id of PARTS) {
    jobs.push([`assets/img/plates/real-${id}`, `style=real&only=${id}&long=900&yaw=-24&pitch=22&accent=b3362b`, false]);
    jobs.push([`assets/img/plates/line-${id}`, `${D3}&only=${id}&long=900`, false]);
  }
}
if (what === 'test') jobs.push([`tools/out/${process.argv[3]}`, process.argv[4] || '', true]);

const server = await serve(PORT);
const browser = await launch({ webgl: true });
try {
  for (const [out, query, withJson] of jobs) {
    const page = await browser.newPage({ width: 1600, height: 1200 });
    await page.goto(`http://127.0.0.1:${PORT}/tools/render.html?${query}`);
    await page.waitUntil('window.__DONE === true', 180000);
    const { meta, webp } = await page.evaluate('({ meta: window.__OUT, webp: window.__WEBP })');
    if (page.errors.length) console.log('  page errors:', page.errors.join(' | '));
    const file = path.join(ROOT, out + '.webp');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(webp.split(',')[1], 'base64'));
    if (withJson) fs.writeFileSync(path.join(ROOT, out + '.json'), JSON.stringify(meta, null, 1) + '\n');
    if (out.includes('/plates/')) {
      const idx = path.join(ROOT, 'assets/img/plates/plates.json');
      const all = fs.existsSync(idx) ? JSON.parse(fs.readFileSync(idx, 'utf8')) : {};
      all[path.basename(out)] = { width: meta.width, height: meta.height };
      fs.writeFileSync(idx, JSON.stringify(all, null, 1) + '\n');
    }
    console.log(out, meta.width + 'x' + meta.height, Math.round(fs.statSync(file).size / 1024) + 'kb');
    await page.close();
  }
} finally { await browser.close(); server.close(); }
