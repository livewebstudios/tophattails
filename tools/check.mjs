#!/usr/bin/env node
// tools/check.mjs: static checks from the handoff's acceptance list. No dependencies, no browser.
// Exit code 1 when anything fails. Vendor code is third party and is not scanned for copy rules.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const SKIP = new Set(['.git', 'node_modules', 'vendor', 'out']);
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
const files = walk(ROOT);
const text = files.filter((f) => /\.(html|css|js|mjs|json|md|toml|txt|svg)$/.test(f) && !f.includes(`${path.sep}assets${path.sep}logo${path.sep}`));
const results = [];
const fail = (name, items) => results.push({ name, ok: items.length === 0, items });
const site = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/site.json'), 'utf8'));
const PAGES = ['index.html', 'demo-1/index.html', 'demo-1/services/index.html', 'demo-2/index.html', 'demo-2/services/index.html', 'demo-3/index.html', 'demo-3/services/index.html'];
const HOMES = PAGES.filter((p) => /demo-\d\/index\.html$/.test(p));
const SERVICES = PAGES.filter((p) => p.includes('/services/'));
const HASHES = site.parts.map((p) => p.hash);
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

// 11. kill list: em dashes and banned phrases. The checker itself and the README command list are tooling, but they are scanned too.
{
  const banned = ['learn more', 'click here', 'circle back', "don't hesitate to reach out", 'schedule a free consultation'];
  const hits = [];
  for (const f of text) {
    if (rel(f) === 'tools/check.mjs') continue; // this file has to name the phrases to look for them
    const s = fs.readFileSync(f, 'utf8'); const low = s.toLowerCase();
    if (s.includes(String.fromCharCode(8212)) || /&mdash;|&#8212;|&#x2014;/i.test(s)) hits.push(`${rel(f)}: em dash`);
    for (const b of banned) if (low.includes(b)) hits.push(`${rel(f)}: "${b}"`);
    // "submit" is banned as copy. The DOM event name in form.js is code, not copy, and is the one allowed use.
    const sub = low.replace(/addeventlistener\('submit'/g, '').match(/submit/g);
    if (sub) hits.push(`${rel(f)}: "submit" x${sub.length}`);
  }
  fail('11 kill list: no em dashes, no banned phrases', hits);
}

// 12. place names: North Jersey and the Belleville address are the only place words.
{
  const places = ['Bergen', 'Paterson', 'Essex', 'South Orange', 'Montclair', 'Passaic', 'Hudson County', 'Morris County', 'Union County', 'Newark', 'Nutley', 'Bloomfield', 'Clifton', 'Kearny', 'Lyndhurst', 'Glen Ridge', 'Maplewood', 'Livingston', 'Hackensack', 'Paramus', 'Ridgewood', 'Teaneck', 'Englewood', 'Fort Lee', 'Jersey City', 'Hoboken', 'West Orange', 'East Orange', 'Verona', 'Caldwell', 'Millburn', 'Bayonne', 'Secaucus', 'Rutherford', 'Garfield', 'Lodi', 'Wayne', 'Totowa', 'Hawthorne'];
  const hits = [];
  for (const f of text) {
    if (rel(f) === 'tools/check.mjs') continue;
    const s = fs.readFileSync(f, 'utf8');
    for (const p of places) if (new RegExp(`\\b${p}\\b`).test(s)) hits.push(`${rel(f)}: ${p}`);
    const bell = (s.match(/Belleville/g) || []).length, addr = (s.match(/Belleville, NJ 07109|"addressLocality": "Belleville"/g) || []).length;
    if (bell > addr) hits.push(`${rel(f)}: Belleville outside the address`);
  }
  fail('12 no town or county names', hits);
}

// per-page HTML checks
const strip = (h) => h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<!--[\s\S]*?-->/g, '');
const visible = (h) => strip(h).replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
{
  const h1 = [], levels = [], noindex = [], alts = [], inline = [], paths = [], leaks = [], caps = [], dims = [], missing = [], lazy = [];
  for (const p of PAGES) {
    const raw = read(p), h = strip(raw);
    const n = (h.match(/<h1[\s>]/g) || []).length; if (n !== 1) h1.push(`${p}: ${n} h1`);
    let prev = 0; for (const m of h.matchAll(/<h([1-6])[\s>]/g)) { const l = +m[1]; if (l > prev + 1) levels.push(`${p}: h${prev} then h${l}`); prev = l; }
    if (!/<meta name="robots" content="noindex, nofollow">/.test(raw)) noindex.push(p);
    for (const m of h.matchAll(/<img\b[^>]*>/g)) {
      if (!/\balt="/.test(m[0])) alts.push(`${p}: ${m[0].slice(0, 80)}`);
      if (!/\bwidth="\d+"/.test(m[0]) || !/\bheight="\d+"/.test(m[0])) dims.push(`${p}: ${m[0].slice(0, 80)}`);
    }
    if (/\sstyle="/.test(h)) inline.push(p);
    for (const m of raw.matchAll(/(?:href|src|action|content)="([^"]+)"/g)) {
      const u = m[1];
      if (/^\/(?!\/)/.test(u)) paths.push(`${p}: root-relative ${u}`);
      if (/^(https?:)?\/\//.test(u)) { if (!/^https:\/\/(formspree\.io|schema\.org|www\.googletagmanager\.com)/.test(u)) paths.push(`${p}: absolute ${u}`); continue; }
      if (/^(#|tel:|mailto:|data:)/.test(u) || m[0].startsWith('content=')) { if (m[0].startsWith('content=') && /^[.\w/-]+\.(jpg|png|webp|svg)$/.test(u)) { /* og image, checked below */ } else continue; }
      const file = path.join(ROOT, path.dirname(p), u.split('#')[0].split('?')[0]);
      const target = fs.existsSync(file) && fs.statSync(file).isDirectory() ? path.join(file, 'index.html') : file;
      if (!fs.existsSync(target)) missing.push(`${p}: ${u}`);
    }
    const vis = visible(raw);
    for (const s of ['[CONFIRM]', 'EMAIL_PLACEHOLDER', 'FORM_ID']) if (vis.includes(s)) leaks.push(`${p}: ${s}`);
    for (const nav of h.matchAll(/<nav\b[^>]*aria-label="(Main|Footer)"[\s\S]*?<\/nav>/g)) for (const a of nav[0].matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)) {
      const t = a[1].replace(/<[^>]+>/g, '').trim(); if (t && t !== t.toUpperCase()) caps.push(`${p}: "${t}"`);
    }
  }
  fail('8 exactly one H1 per page', h1);
  fail('8 heading levels do not skip', levels);
  fail('15 noindex meta on all seven pages', noindex);
  fail('14 every image has alt text', alts);
  fail('LWS every image has width and height', dims);
  fail('LWS no inline styles', inline);
  fail('16 all paths relative, every local link and asset resolves', [...paths, ...missing]);
  fail('13 no [CONFIRM], EMAIL_PLACEHOLDER or FORM_ID in visible text', leaks);
  fail('LWS nav link text is all caps', caps);
}

// 2. nine part links per home page, each to the right hash, inside the "Chimney parts" nav
{
  const bad = [];
  for (const p of HOMES) {
    const h = strip(read(p)); const nav = h.match(/<nav\b[^>]*aria-label="Chimney parts"[\s\S]*?<\/nav>/);
    if (!nav) { bad.push(`${p}: no Chimney parts nav`); continue; }
    const hrefs = [...nav[0].matchAll(/<a\b[^>]*href="([^"]+)"/g)].map((m) => m[1]);
    const want = HASHES.map((x) => `services/#${x}`);
    if (JSON.stringify(hrefs) !== JSON.stringify(want)) bad.push(`${p}: got ${hrefs.join(', ')}`);
    for (const part of site.parts) if (!nav[0].includes(part.part)) bad.push(`${p}: link text missing "${part.part}"`);
  }
  fail('2 all 27 part links point at the matching Services hash, top to bottom', bad);
}
// 3. nine sections per services page, in order
{
  const bad = [];
  for (const p of SERVICES) {
    const h = strip(read(p)); const ids = [...h.matchAll(/<(?:section|article)\b[^>]*\bid="([^"]+)"/g)].map((m) => m[1]).filter((id) => HASHES.includes(id));
    if (JSON.stringify(ids) !== JSON.stringify(HASHES)) bad.push(`${p}: ${ids.join(', ')}`);
  }
  fail('3 nine Services sections with the right ids, in order', bad);
}
// 6. form
{
  const bad = [];
  for (const p of PAGES.slice(1)) {
    const h = strip(read(p));
    if (!/<section class="book" id="book"/.test(h)) bad.push(`${p}: no #book`);
    if (!/<button class="book__send">Send request<\/button>/.test(h)) bad.push(`${p}: button label`);
    if (!h.includes('action="https://formspree.io/f/FORM_ID"')) bad.push(`${p}: Formspree action`);
    if (!h.includes('name="_gotcha"')) bad.push(`${p}: honeypot`);
    const opts = [...h.matchAll(/<option value="[^"]*" data-part="(\w+)"/g)].map((m) => m[1]);
    if (opts.length !== 10) bad.push(`${p}: ${opts.length} options`);
    for (const m of h.matchAll(/data-noticing="(\w+)"/g)) if (!opts.includes(m[1])) bad.push(`${p}: data-noticing ${m[1]} has no option`);
    if (!/data-noticing="/.test(h) && p.includes('services')) bad.push(`${p}: no preselect buttons`);
  }
  fail('6 booking form on every demo page, "Send request", preselect targets exist', bad);
}
// 15. robots, netlify, sitemap
{
  const bad = [];
  if (read('robots.txt').trim() !== 'User-agent: *\nDisallow: /') bad.push('robots.txt');
  if (!/X-Robots-Tag = "noindex, nofollow"/.test(read('netlify.toml'))) bad.push('netlify.toml header');
  if (fs.existsSync(path.join(ROOT, 'sitemap.xml'))) bad.push('sitemap.xml exists');
  fail('15 robots.txt disallows all, X-Robots-Tag header, no sitemap', bad);
}
// 19. logo untouched, v14 the only wordmark, GA4 + JSON-LD present
{
  const bad = []; const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  const src = path.join(ROOT, '..', 'assets', 'logo');
  const logos = fs.readdirSync(path.join(ROOT, 'assets/logo'));
  if (JSON.stringify(logos.sort()) !== JSON.stringify(['26_11_30_tophattails_logo_icon.svg', '26_11_30_tophattails_logo_v14_oswald_yellowbar.svg'])) bad.push('unexpected files in assets/logo: ' + logos.join(', '));
  for (const f of logos) { const s = path.join(src, f); if (fs.existsSync(s) && sha(s) !== sha(path.join(ROOT, 'assets/logo', f))) bad.push(`${f}: hash differs from the source file`); }
  if (!fs.existsSync(src)) bad.push('source logo folder not found next to build/, hashes not compared');
  for (const p of PAGES) { const h = read(p); for (const m of h.matchAll(/<img\b[^>]*logo[^>]*>/g)) if (!m[0].includes('logo_v14_oswald_yellowbar.svg')) bad.push(`${p}: logo img is not v14`); }
  for (const f of files.filter((x) => /\.css$/.test(x))) if (/url\([^)]*logo/.test(fs.readFileSync(f, 'utf8'))) bad.push(`${rel(f)}: logo used as a CSS background`);
  fail('19 logo files match the source, v14 is the only wordmark, always an <img>', bad);
  const head = [];
  for (const p of PAGES) { const h = read(p); if (!h.includes('GA4-PLACEHOLDER') || !h.includes('G-XXXXXXXXXX')) head.push(`${p}: GA4 placeholder`); if (!/property="og:title"/.test(h)) head.push(`${p}: og tags`); if (!/<meta name="description" content="[^"]{20,}"/.test(h)) head.push(`${p}: meta description`); }
  for (const p of PAGES.slice(1)) if (!read(p).includes('application/ld+json')) head.push(`${p}: JSON-LD`);
  fail('LWS head: GA4 placeholder, OG tags, meta description, JSON-LD', head);
}
// footer
{
  const bad = [];
  for (const p of PAGES.slice(1)) {
    const h = strip(read(p)); const ft = (h.match(/<footer[\s\S]*<\/footer>/) || [''])[0];
    for (const s of ['105 Belmohr Street', 'Belleville, NJ 07109', '973-450-1947', 'Email coming soon', 'Monday to Friday, 9 to 5', 'Built by Live Web Studios', '2026 Top Hat &amp; Tails Chimney', 'verifiedsecured.png" alt="Verified and secured" width="150" height="37"']) if (!ft.includes(s)) bad.push(`${p}: footer missing ${s}`);
  }
  fail('LWS footer: address, phone, email, hours, copyright, links, badge at 150 wide, credit', bad);
}

let failed = 0;
for (const r of results) { console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}`); if (!r.ok) { failed++; for (const i of r.items.slice(0, 12)) console.log(`        ${i}`); if (r.items.length > 12) console.log(`        ... ${r.items.length - 12} more`); } }
console.log(`\n${results.length - failed} of ${results.length} static checks passed`);
process.exit(failed ? 1 : 0);
