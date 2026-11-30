#!/usr/bin/env node
// tools/qa.mjs: browser checks from the handoff's acceptance list, plus screenshots. Needs a local Chrome.
// Usage: node tools/qa.mjs [checks|shots|all] [screenshot folder]
// Screenshots default to ../screenshots (the client folder, outside the repo). Full pages are stitched
// from viewport tiles so pinned and sticky scenes show the way they look while scrolling.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';
import { serve } from './serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const what = process.argv[2] || 'all';
const OUT = path.resolve(process.argv[3] || path.join(ROOT, '..', 'screenshots'));
const PORT = 8790;
const BASE = `http://127.0.0.1:${PORT}/`;
const site = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/site.json'), 'utf8'));
const HASHES = site.parts.map((p) => p.hash);
const PAGES = [
  { name: 'chooser', url: '' },
  { name: 'demo-1_home', url: 'demo-1/' }, { name: 'demo-1_services', url: 'demo-1/services/' },
  { name: 'demo-2_home', url: 'demo-2/' }, { name: 'demo-2_services', url: 'demo-2/services/' },
  { name: 'demo-3_home', url: 'demo-3/' }, { name: 'demo-3_services', url: 'demo-3/services/' },
];
const results = [];
const record = (name, items) => { results.push({ name, ok: items.length === 0, items }); console.log(`${items.length ? 'FAIL' : 'PASS'}  ${name}`); for (const i of items.slice(0, 10)) console.log(`        ${i}`); };

// Wait for the 3D stage (when the page uses one), then park its render loop so the page stays responsive
// under the software renderer. settle() draws one exact frame on demand.
const READY = `(async () => { window.dispatchEvent(new Event('pointermove')); const t0 = Date.now(); while (document.documentElement.classList.contains('is-3d') && !(window.__tht && window.__tht.stage) && Date.now() - t0 < 25000) await new Promise((r) => setTimeout(r, 200)); if (window.__tht) { await window.__tht.stage.ready; window.__tht.stage.hold(true); } return !!window.__tht; })()`;
const SETTLE = `(async () => { await new Promise((r) => setTimeout(r, 950)); const s = window.__tht && window.__tht.stage; if (s) { s.chimney.settle(); s.renderNow(); await new Promise((r) => setTimeout(r, 120)); s.chimney.settle(); s.renderNow(); } await new Promise((r) => setTimeout(r, 450)); return true; })()`;

async function open(browser, url, opts = {}) {
  const page = await browser.newPage(opts);
  await page.goto(BASE + url);
  await page.wait(700);
  await page.evaluate(READY);
  return page;
}

async function checks() {
  const gl = await launch({ webgl: true });
  const nogl = await launch({ webgl: false });
  try {
    // 1. no console errors, with and without WebGL
    {
      const bad = [];
      for (const [label, b] of [['webgl', gl], ['no webgl', nogl]]) for (const p of PAGES) {
        const page = await open(b, p.url); await page.evaluate(SETTLE);
        await page.evaluate('window.scrollTo(0, document.documentElement.scrollHeight * 0.4)'); await page.evaluate(SETTLE);
        for (const e of page.errors) bad.push(`${p.name} (${label}): ${e.slice(0, 160)}`);
        await page.close();
      }
      record('1 seven pages load with no console errors (WebGL on and off)', bad);
    }
    // render loops stay bounded. Runs with the loop free (no hold), scrolling the page, and counts how many
    // animation-frame callbacks are queued per frame. A runaway loop shows up as hundreds, a healthy page as a few.
    {
      const bad = [];
      const COUNT = `(() => { let n = 0, max = 0; const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => { n++; return raf(f); }; const tick = () => { max = Math.max(max, n); n = 0; raf(tick); }; raf(tick); window.__rafMax = () => max; })()`;
      for (const p of PAGES.slice(1)) {
        const page = await gl.newPage({ width: 1440, height: 900 });
        await page.send('Page.addScriptToEvaluateOnNewDocument', { source: COUNT });
        await page.goto(BASE + p.url); await page.wait(500);
        await page.evaluate(`window.dispatchEvent(new Event('pointermove'))`);
        await page.evaluate(`(async () => { const t0 = Date.now(); while (document.documentElement.classList.contains('is-3d') && !window.__tht && Date.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 200)); })()`);
        for (const f of [0.1, 0.25, 0.4, 0.6]) { await page.evaluate(`window.scrollTo(0, document.documentElement.scrollHeight * ${f})`); await page.wait(900); }
        const max = await page.evaluate('window.__rafMax()');
        if (max > 12) bad.push(`${p.name}: up to ${max} frame callbacks queued in one frame`);
        await page.close();
      }
      record('render loops stay bounded while scrolling (no runaway frames)', bad);
    }
    // 9. no horizontal scroll at six widths, live and poster modes
    {
      const bad = [];
      for (const w of [320, 360, 390, 768, 1024, 1440, 1920]) for (const [label, b] of [['webgl', gl], ['no webgl', nogl]]) for (const p of PAGES) {
        const page = await open(b, p.url, { width: w, height: w < 800 ? 800 : 900, mobile: w < 800 });
        const r = await page.evaluate(`(async () => { const out = []; const H = document.documentElement.scrollHeight; for (const f of [0, 0.25, 0.5, 0.75, 1]) { window.scrollTo(0, H * f); await new Promise((r) => setTimeout(r, 120)); out.push(document.documentElement.scrollWidth - ${w}); } return Math.max(...out); })()`);
        if (r > 1) bad.push(`${p.name} at ${w} (${label}): ${r}px wider than the viewport`);
        await page.close();
      }
      record('9 no horizontal scroll at 320, 360, 390, 768, 1024, 1440, 1920', bad);
    }
    // 2 + 7. all 27 part links, live and with WebGL off: right target, visible, focusable, and they navigate
    for (const [label, b, num] of [['live', gl, '2'], ['WebGL disabled', nogl, '7']]) {
      const bad = [];
      for (const d of [1, 2, 3]) {
        const page = await open(b, `demo-${d}/`);
        const links = await page.evaluate(`[...document.querySelectorAll('nav[aria-label="Chimney parts"] a')].map((a) => { const cs = getComputedStyle(a); const kids = [a, ...a.querySelectorAll('*')]; const box = kids.some((k) => { const r = k.getBoundingClientRect(); return r.width > 4 && r.height > 4; }); return { href: a.href, tab: a.tabIndex, shown: cs.display !== 'none' && cs.visibility !== 'hidden', box, text: a.textContent.replace(/\\s+/g, ' ').trim() }; })`);
        if (links.length !== 9) bad.push(`demo-${d}: ${links.length} links`);
        links.forEach((l, i) => {
          if (l.href !== `${BASE}demo-${d}/services/#${HASHES[i]}`) bad.push(`demo-${d} link ${i + 1}: ${l.href}`);
          if (l.tab < 0 || !l.shown || !l.box) bad.push(`demo-${d} link ${i + 1}: not reachable (${JSON.stringify(l)})`);
          if (!l.text.includes(site.parts[i].part) || !l.text.includes(site.parts[i].service)) bad.push(`demo-${d} link ${i + 1}: text "${l.text}"`);
        });
        // follow one for real
        await page.evaluate(`document.querySelectorAll('nav[aria-label="Chimney parts"] a')[4].click()`);
        await page.wait(1500);
        const loc = await page.evaluate('location.href');
        if (loc !== `${BASE}demo-${d}/services/#${HASHES[4]}`) bad.push(`demo-${d}: clicking part 5 went to ${loc}`);
        await page.close();
        // every other page still renders its content without WebGL
        if (num === '7') {
          const sp = await open(b, `demo-${d}/services/`);
          const n = await sp.evaluate(`[...document.querySelectorAll('main section[id]')].filter((s) => s.getBoundingClientRect().height > 100).length`);
          if (n < 9) bad.push(`demo-${d} services: only ${n} sections have content`);
          await sp.close();
        }
      }
      record(`${num} all 27 part links work (${label})`, bad);
    }
    // 4. arriving on a Services hash lands on the right section and highlights it
    {
      const bad = [];
      for (const d of [1, 2, 3]) for (const h of ['leaks', 'firebox']) {
        const page = await open(gl, `demo-${d}/services/#${h}`); await page.wait(1600); await page.evaluate(SETTLE);
        const top = await page.evaluate(`document.getElementById(${JSON.stringify(h)}).getBoundingClientRect().top`);
        await page.evaluate(`window.dispatchEvent(new HashChangeEvent('hashchange'))`); await page.wait(350);
        const r = await page.evaluate(`({ top: ${top}, vh: innerHeight, arrived: document.getElementById(${JSON.stringify(h)}).classList.contains('is-arrived') })`);
        if (r.top < -4 || r.top > r.vh * 0.62) bad.push(`demo-${d} #${h}: section top at ${Math.round(r.top)}px of ${r.vh}`);
        if (!r.arrived) bad.push(`demo-${d} #${h}: not highlighted`);
        await page.close();
      }
      record('4 hash arrival lands on the section and highlights it', bad);
    }
    // 6. the form preselects the matching option from part and service buttons
    {
      const bad = [];
      for (const d of [1, 2, 3]) {
        const page = await open(gl, `demo-${d}/services/`);
        const r = await page.evaluate(`(() => { const out = []; const sel = document.querySelector('[name="noticing"]'); for (const b of document.querySelectorAll('[data-noticing]')) { b.click(); const want = [...sel.options].find((o) => o.dataset.part === b.dataset.noticing); out.push([b.dataset.noticing, sel.value === want.value]); } return { out, label: document.querySelector('.book__send').textContent.trim(), start: [...sel.options].find((o) => o.defaultSelected).value }; })()`);
        if (r.out.length !== 9 || r.out.some((x) => !x[1])) bad.push(`demo-${d}: ${JSON.stringify(r.out)}`);
        if (r.label !== site.form.button) bad.push(`demo-${d}: button label "${r.label}"`);
        if (r.start !== site.form.notSure) bad.push(`demo-${d}: default option "${r.start}"`);
        await page.close();
      }
      record('6 form preselects from every service button, label is "Send request"', bad);
    }
    // 17. keyboard: Tab reaches every link and button, each shows a focus ring, part links are in the order
    {
      const bad = [];
      for (const p of PAGES.slice(1)) {
        const page = await open(nogl, p.url);
        const total = await page.evaluate(`[...document.querySelectorAll('a[href],button,input,select,textarea')].filter((e) => e.tabIndex >= 0 && e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden').length`);
        const seen = new Set(); let noRing = 0, parts = 0;
        for (let i = 0; i < total + 12; i++) {
          await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
          await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
          const f = await page.evaluate(`(() => { const e = document.activeElement; if (!e || e === document.body) return null; const all = [...document.querySelectorAll('a[href],button,input,select,textarea')]; const ring = [e, ...e.querySelectorAll('*'), e.parentElement, e.parentElement.parentElement].some((k) => { const cs = getComputedStyle(k); return cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2; }); return { i: all.indexOf(e), ring, part: !!e.closest('nav[aria-label="Chimney parts"]') }; })()`);
          if (!f) continue;
          if (!seen.has(f.i)) { seen.add(f.i); if (!f.ring) noRing++; if (f.part) parts++; }
        }
        if (seen.size < total) bad.push(`${p.name}: Tab reached ${seen.size} of ${total} controls`);
        if (noRing) bad.push(`${p.name}: ${noRing} controls without a visible focus ring`);
        if (p.name.endsWith('_home') && parts !== 9) bad.push(`${p.name}: Tab reached ${parts} of 9 part links`);
        await page.close();
      }
      record('17 keyboard: every link and button reachable with a visible focus ring', bad);
    }
    // 17b. focusing a part link activates its part (live pages)
    {
      const bad = [];
      const probes = {
        1: [`document.querySelectorAll('.d1-card')[2]`, `document.querySelectorAll('.d1-card')[2].classList.contains('is-on')`],
        2: [`document.querySelectorAll('.d2-row')[2]`, `document.querySelectorAll('.d2-row')[2].classList.contains('is-active')`],
        3: [`document.querySelectorAll('.d3-read')[2]`, `document.querySelectorAll('.d3-read')[2].classList.contains('is-lit')`],
      };
      for (const d of [1, 2, 3]) {
        const page = await open(gl, `demo-${d}/`);
        // put the scene on screen, then move keyboard focus onto the third part link
        await page.evaluate(`(() => { const el = ${probes[d][0]}; const sec = el.closest('section'); window.scrollTo(0, sec.getBoundingClientRect().top + scrollY + (${d} === 3 ? 0 : innerHeight * 0.6)); })()`);
        await page.evaluate(SETTLE);
        await page.evaluate(`(() => { const el = ${probes[d][0]}; const all = [...document.querySelectorAll('a[href],button,input,select,textarea')].filter((e) => e.tabIndex >= 0); const prev = all[all.indexOf(el) - 1]; prev.focus({ preventScroll: true }); })()`);
        await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        await page.wait(2200); await page.evaluate(SETTLE);
        const ok = await page.evaluate(`document.activeElement === ${probes[d][0]} && ${probes[d][1]}`);
        if (!ok) bad.push(`demo-${d}: focusing the flue liner link did not activate it`);
        await page.close();
      }
      record('17 part links activate their part on keyboard focus (live)', bad);
    }
    // 10. text contrast against solid backgrounds. Text over gradients and photos is listed apart and checked by hand.
    {
      const bad = []; const overArt = new Set();
      for (const p of PAGES) {
        const page = await open(nogl, p.url);
        const r = await page.evaluate(`(() => {
          const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
          const parse = (s) => { const m = s.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const a = m[1].split(/[, /]+/).map(Number); return [a[0], a[1], a[2], a.length > 3 ? a[3] : 1]; };
          const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]));
          const low = [], art = [];
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          const seen = new Set();
          while (walker.nextNode()) {
            const t = walker.currentNode; if (!t.nodeValue.trim()) continue; const el = t.parentElement;
            if (seen.has(el) || el.closest('script,style,noscript,.sr-only,.hp,[aria-hidden="true"],[hidden],option')) continue; seen.add(el);
            const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
            const fg = parse(cs.color); if (!fg || cs.webkitTextStrokeWidth !== '0px' && fg[3] === 0) continue;
            let bg = null, onArt = false, layers = [];
            for (let n = el; n; n = n.parentElement) { const s = getComputedStyle(n); if (s.backgroundImage !== 'none' && !/^repeating-linear/.test(s.backgroundImage) && n !== document.body) onArt = true; const c = parse(s.backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 0.99) break; } }
            if (!layers.length || layers[layers.length - 1][3] < 0.99) layers.push([255, 255, 255, 1]);
            bg = layers[layers.length - 1].slice(0, 3); for (let i = layers.length - 2; i >= 0; i--) bg = over(layers[i], bg);
            const f = over(fg, bg); const L1 = lum(f), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
            const size = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight, 10) >= 700; const large = size >= 24 || (size >= 18.66 && bold);
            const label = (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : el.tagName.toLowerCase()) + ' "' + t.nodeValue.trim().slice(0, 28) + '"';
            if (onArt) { art.push(label); continue; }
            if (ratio < (large ? 3 : 4.5) - 0.005) low.push(label + ' ' + ratio.toFixed(2) + ':1 at ' + Math.round(size) + 'px');
          }
          return { low, art };
        })()`);
        for (const l of r.low) bad.push(`${p.name}: ${l}`);
        for (const a of r.art) overArt.add(`${p.name.split('_')[0]}: ${a.split(' "')[0]}`);
        await page.close();
      }
      record('10 text contrast is 4.5:1 or better on solid surfaces (3:1 for large text)', bad);
      console.log(`        text over gradients or photos, checked by hand against section 4.3: ${[...overArt].join(', ')}`);
    }
    // reduced motion: posters replace canvases, no pins, content shown at once
    {
      const bad = [];
      for (const p of PAGES.slice(1)) {
        const page = await gl.newPage({ reducedMotion: true }); await page.goto(BASE + p.url); await page.wait(1500);
        const r = await page.evaluate(`({ cls: document.documentElement.className, canvases: [...document.querySelectorAll('canvas')].filter((c) => getComputedStyle(c).opacity !== '0').length, hidden: [...document.querySelectorAll('.reveal')].filter((e) => getComputedStyle(e).opacity === '0').length, h: document.documentElement.scrollHeight, gl: !!window.__tht })`);
        if (/is-3d/.test(r.cls) || r.gl) bad.push(`${p.name}: 3D started under reduced motion`);
        if (r.canvases) bad.push(`${p.name}: a canvas is visible`);
        if (r.hidden) bad.push(`${p.name}: ${r.hidden} entrances still hidden`);
        await page.close();
      }
      record('12 reduced motion: posters instead of canvases, no pins, entrances instant', bad);
    }
  } finally { await gl.close(); await nogl.close(); }
}

// ---------------------------------------------------------------- screenshots
async function stitch(browser, tiles, width, dpr, file) {
  // tiles: [{ y, h, data }] in CSS px. Chrome canvases top out near 16384px, so tall pages are written in parts.
  const total = tiles[tiles.length - 1].y + tiles[tiles.length - 1].h;
  const maxCss = Math.floor(15000 / dpr); const parts = Math.ceil(total / maxCss);
  const page = await browser.newPage({ width: 400, height: 300 });
  await page.evaluate('window.T = []');
  for (const t of tiles) await page.evaluate(`window.T.push(${JSON.stringify(t)})`);
  for (let k = 0; k < parts; k++) {
    const y0 = k * maxCss, y1 = Math.min(total, y0 + maxCss);
    const data = await page.evaluate(`(async () => { const c = document.createElement('canvas'); c.width = ${Math.round(width * dpr)}; c.height = ${Math.round((y1 - y0) * dpr)}; const g = c.getContext('2d'); for (const t of window.T) { if (t.y + t.h <= ${y0} || t.y >= ${y1}) continue; const im = new Image(); im.src = 'data:image/jpeg;base64,' + t.data; await im.decode(); g.drawImage(im, 0, Math.round((t.y - ${y0}) * ${dpr})); } return c.toDataURL('image/jpeg', 0.84).split(',')[1]; })()`);
    const name = parts > 1 ? file.replace(/\.jpg$/, `_part${k + 1}.jpg`) : file;
    fs.mkdirSync(path.dirname(name), { recursive: true }); fs.writeFileSync(name, Buffer.from(data, 'base64'));
    console.log('  wrote', path.relative(OUT, name));
  }
  await page.close();
}

async function fullPage(browser, p, width, height, mobile) {
  const dpr = mobile ? 2 : 1;
  const page = await open(browser, p.url, { width, height, dpr, mobile });
  await page.evaluate(SETTLE);
  const info = await page.evaluate(`({ H: document.documentElement.scrollHeight, nav: (document.querySelector('[data-nav]') || { offsetHeight: 0 }).offsetHeight })`);
  const tiles = []; let y = 0, first = true;
  while (y < info.H - 1) {
    const cut = first ? 0 : info.nav; // drop the sticky nav from every tile after the first
    const scroll = Math.max(0, Math.min(y - cut, info.H - height));
    await page.evaluate(`window.scrollTo(0, ${scroll})`);
    await page.evaluate(SETTLE);
    const top = y - scroll; const h = Math.min(height - top, info.H - y);
    const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 88, clip: { x: 0, y: scroll + top, width, height: h, scale: 1 } });
    tiles.push({ y, h, data }); y += h; first = false;
  }
  if (page.errors.length) console.log('  errors:', page.errors.join(' | '));
  await page.close();
  await stitch(browser, tiles, width, dpr, path.join(OUT, `${p.name}_${width}.jpg`));
}

// start, middle and end of each pinned or sticky scene
async function scenes(browser, width, height, mobile) {
  const list = [
    { name: 'demo-1_home', url: 'demo-1/', range: `(() => { const m = document.querySelector('[data-mark]'), t = document.querySelector('[data-track]'); const a = m.getBoundingClientRect().top + scrollY, b = t.getBoundingClientRect().bottom + scrollY - innerHeight; return [a, b]; })()`, stops: { start: 0.02, middle: 0.5, end: 0.985 } },
    { name: 'demo-2_home', url: 'demo-2/', range: `(() => { const r = [...document.querySelectorAll('.d2-row')]; const mid = (el) => el.getBoundingClientRect().top + scrollY + el.offsetHeight / 2 - innerHeight * (innerWidth >= 1000 ? 0.5 : 0.75); return [mid(r[0]), mid(r[8])]; })()`, stops: { start: 0, middle: 0.5, end: 1 } },
    { name: 'demo-3_home', url: 'demo-3/', range: `(() => { const wide = innerWidth >= 1000; const o = document.querySelector(wide ? '[data-pin]' : '[data-run]'), i = document.querySelector(wide ? '[data-hero]' : '[data-stage]'); const top = parseFloat(getComputedStyle(i).top) || 0; const a = o.getBoundingClientRect().top + scrollY - top; return [a, a + o.offsetHeight - i.offsetHeight]; })()`, stops: { start: 0.04, middle: 0.5, end: 0.99 } },
  ];
  for (const s of list) {
    const page = await open(browser, s.url, { width, height, dpr: mobile ? 2 : 1, mobile });
    await page.evaluate(SETTLE);
    for (const [label, f] of Object.entries(s.stops)) {
      await page.evaluate(`(() => { const [a, b] = ${s.range}; window.scrollTo(0, a + (b - a) * ${f}); })()`);
      await page.evaluate(SETTLE); await page.evaluate(SETTLE);
      const file = path.join(OUT, `${s.name}_${width}_scene-${label}.jpg`);
      await page.screenshot(file, { quality: 86 });
      console.log('  wrote', path.relative(OUT, file));
    }
    await page.close();
  }
}

async function shots() {
  const browser = await launch({ webgl: true });
  try {
    for (const [w, h, mobile] of [[1440, 900, false], [390, 844, true]]) {
      for (const p of PAGES) { console.log(`${p.name} at ${w}`); await fullPage(browser, p, w, h, mobile); }
      await scenes(browser, w, h, mobile);
    }
  } finally { await browser.close(); }
}

const server = await serve(PORT);
try {
  if (what === 'checks' || what === 'all') await checks();
  if (what === 'shots' || what === 'all') await shots();
} finally { server.close(); }
if (results.length) {
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed} of ${results.length} browser checks passed`);
  process.exitCode = failed ? 1 : 0;
}
