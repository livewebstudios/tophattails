#!/usr/bin/env node
// tools/build.mjs
// Zero-dependency page stamper. Reads content/site.json (the one copy deck) and content/ui.json
// (interface strings), runs them through templates/, and writes the seven pages plus
// shared/css/anchors.css. Run: node tools/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { skyline } from '../shared/js/skyline.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const abs = (p) => path.join(ROOT, p);
const read = (p) => fs.readFileSync(abs(p), 'utf8');
const exists = (p) => fs.existsSync(abs(p));
const site = JSON.parse(read('content/site.json'));
const ui = JSON.parse(read('content/ui.json'));

// ---------------------------------------------------------------- template engine
// {{path}} escaped, {{{path}}} raw, {{helper a "b" 3}}, {{> partial}}, {{! note}},
// {{#each list}} {{#if x}} {{#unless x}} {{#eq a b}} with optional {{else}}.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const partialCache = new Map();

function parse(src, name) {
  src = src.replace(/^[ \t]*(\{\{(?:[#/!][^}]*|else)\}\})[ \t]*\r?\n/gm, '$1');
  const re = /\{\{\{([\s\S]+?)\}\}\}|\{\{([\s\S]+?)\}\}/g;
  const root = { type: 'root', body: [] };
  const stack = [root];
  const push = (n) => { const top = stack[stack.length - 1]; (top.inElse ? top.alt : top.body).push(n); };
  let last = 0, m;
  while ((m = re.exec(src))) {
    if (m.index > last) push({ type: 'text', v: src.slice(last, m.index) });
    last = re.lastIndex;
    if (m[1] !== undefined) { push({ type: 'out', raw: true, expr: m[1].trim() }); continue; }
    const t = m[2].trim();
    if (t[0] === '!') continue;
    if (t[0] === '>') { push({ type: 'partial', name: t.slice(1).trim() }); continue; }
    if (t[0] === '#') {
      const sp = t.slice(1).trim().split(/\s+/);
      const n = { type: 'block', kind: sp[0], args: sp.slice(1).join(' '), body: [], alt: [], inElse: false };
      push(n); stack.push(n); continue;
    }
    if (t === 'else') { stack[stack.length - 1].inElse = true; continue; }
    if (t[0] === '/') {
      const n = stack.pop();
      if (!n || n.kind !== t.slice(1).trim()) throw new Error(`${name}: unbalanced {{${t}}}`);
      continue;
    }
    push({ type: 'out', raw: false, expr: t });
  }
  if (last < src.length) push({ type: 'text', v: src.slice(last) });
  if (stack.length !== 1) throw new Error(`${name}: unclosed {{#${stack[stack.length - 1].kind}}}`);
  return root;
}

function lookup(p, scopes, soft) {
  if (p === 'this') return scopes[0].v;
  if (p[0] === '@') {
    for (const s of scopes) if (s.meta && p.slice(1) in s.meta) return s.meta[p.slice(1)];
    throw new Error(`no loop value ${p}`);
  }
  const seg = p.split('.');
  if (seg[0] === 'this') seg.shift();
  for (const s of scopes) {
    if (s.v && typeof s.v === 'object' && seg[0] in s.v) {
      let cur = s.v;
      for (const k of seg) { cur = cur == null ? undefined : cur[k]; }
      if (cur === undefined && !soft) throw new Error(`undefined: ${p}`);
      return cur;
    }
  }
  if (soft) return undefined;
  throw new Error(`undefined: ${p}`);
}

function arg(tok, scopes, soft) {
  if (/^".*"$|^'.*'$/.test(tok)) return tok.slice(1, -1);
  if (/^-?\d+(\.\d+)?$/.test(tok)) return Number(tok);
  if (tok === 'true') return true;
  if (tok === 'false') return false;
  return lookup(tok, scopes, soft);
}
const tokens = (s) => s.match(/"[^"]*"|'[^']*'|\S+/g) || [];

function mark(text, phrase) {
  const i = text.indexOf(phrase);
  if (i < 0) throw new Error(`accent phrase "${phrase}" not found in "${text}"`);
  return esc(text.slice(0, i)) + '<em>' + esc(phrase) + '</em>' + esc(text.slice(i + phrase.length));
}
function cut(text, marker) {
  const i = text.indexOf(marker);
  if (i < 0) throw new Error(`split marker "${marker}" not found in "${text}"`);
  return [text.slice(0, i + marker.length).trim(), text.slice(i + marker.length).trim()];
}
const helpers = {
  accent: (text, phrase) => mark(text, phrase),
  before: (text, marker) => esc(cut(text, marker)[0]),
  after: (text, marker) => esc(cut(text, marker)[1]),
  accentAfter: (text, marker, phrase) => mark(cut(text, marker)[1], phrase),
  sky: (kind, w, h, seed, scale) => skyline(kind, w, h, seed, scale),
  json: (v) => esc(JSON.stringify(v)),
  lower: (s) => esc(String(s).toLowerCase()),
  concat: (...a) => esc(a.join('')),
};

function renderNodes(nodes, scopes) {
  let out = '';
  for (const n of nodes) {
    if (n.type === 'text') { out += n.v; continue; }
    if (n.type === 'partial') {
      if (!partialCache.has(n.name)) partialCache.set(n.name, parse(read(`templates/partials/${n.name}.html`), n.name));
      out += renderNodes(partialCache.get(n.name).body, scopes); continue;
    }
    if (n.type === 'out') {
      const tk = tokens(n.expr);
      let v;
      if (helpers[tk[0]]) v = helpers[tk[0]](...tk.slice(1).map((t) => arg(t, scopes)));
      else { v = arg(tk[0], scopes); v = n.raw ? v : esc(v); }
      out += v; continue;
    }
    const tk = tokens(n.args);
    if (n.kind === 'each') {
      const list = arg(tk[0], scopes) || [];
      list.forEach((item, i) => {
        out += renderNodes(n.body, [{ v: item, meta: { index: i, n: i + 1, first: i === 0, last: i === list.length - 1, odd: i % 2 === 0, even: i % 2 === 1 } }, ...scopes]);
      });
    } else if (n.kind === 'if' || n.kind === 'unless') {
      const v = arg(tk[0], scopes, true);
      const truthy = Array.isArray(v) ? v.length > 0 : !!v;
      out += renderNodes((n.kind === 'if') === truthy ? n.body : n.alt, scopes);
    } else if (n.kind === 'eq') {
      out += renderNodes(arg(tk[0], scopes, true) === arg(tk[1], scopes, true) ? n.body : n.alt, scopes);
    } else throw new Error(`unknown block {{#${n.kind}}}`);
  }
  return out;
}
function render(tplPath, data) {
  try { return renderNodes(parse(read(tplPath), tplPath).body, [{ v: data }]); }
  catch (e) { e.message = `${tplPath}: ${e.message}`; throw e; }
}

// ---------------------------------------------------------------- data
const posters = {};
if (exists('assets/img/poster')) {
  for (const f of fs.readdirSync(abs('assets/img/poster'))) {
    if (f.endsWith('.json')) posters[f.replace('.json', '')] = JSON.parse(read(`assets/img/poster/${f}`));
  }
}
const plates = exists('assets/img/plates/plates.json') ? JSON.parse(read('assets/img/plates/plates.json')) : {};
const backdrop = {};
for (const k of ['suburb', 'city', 'dusk']) backdrop[k] = exists(`assets/img/backdrops/backdrop-${k}.jpg`);

const emailReady = site.brand.email && site.brand.email !== 'EMAIL_PLACEHOLDER';
const [locality, regionZip] = site.brand.address[1].split(',').map((s) => s.trim());
const business = {
  '@type': 'HomeAndConstructionBusiness',
  '@id': '#business',
  name: site.brand.name,
  description: site.home.metaDescription,
  telephone: site.brand.phoneHref.replace('tel:', ''),
  address: {
    '@type': 'PostalAddress',
    streetAddress: site.brand.address[0],
    addressLocality: locality,
    addressRegion: regionZip.split(' ')[0],
    postalCode: regionZip.split(' ')[1],
    addressCountry: 'US',
  },
  openingHours: ui.openingHours,
  founder: { '@type': 'Person', name: ui.founder },
  areaServed: site.brand.area,
};
const ldHome = { '@context': 'https://schema.org', ...business };
const ldServices = {
  '@context': 'https://schema.org',
  '@graph': [business, ...site.parts.map((p) => ({
    '@type': 'Service', name: p.service, serviceType: p.service, description: p.do,
    areaServed: site.brand.area, provider: { '@id': '#business' },
  }))],
};
// "</" must not appear inside a script block
const ld = (o) => JSON.stringify(o, null, 2).replace(/</g, '\\u003c');

// the six symptoms on the demo 3 picker card (a layout choice, the strings come from the deck)
const PICKER = ['flashing', 'creosote', 'cap', 'masonry', 'damper', 'smoke'];
// the labels on the demo 3 dimension rule (far enough apart to never collide)
const DIMS = ['cap', 'crown', 'liner', 'flashing', 'creosote', 'smoke', 'firebox'];

function pageData(demo, page) {
  const isHome = page === 'home';
  const root = isHome ? '../' : '../../';
  const homeHref = isHome ? './' : '../';
  const servicesHref = isHome ? 'services/' : './';
  const partBase = isHome ? 'services/#' : '#';
  const parts = site.parts.map((p, i) => ({ ...p, href: partBase + p.hash, i, plateReal: plates[`real-${p.id}`], plateLine: plates[`line-${p.id}`] }));
  return {
    ...site, ui, posters, backdrop, demo, page, isHome, isServices: !isHome, root, homeHref, servicesHref, parts,
    year: '2026',
    navItems: site.nav.map((n) => ({ label: n.label, href: n.href === 'home' ? homeHref : servicesHref, current: n.href === page })),
    meta: isHome ? { title: site.home.metaTitle, description: site.home.metaDescription }
      : { title: site.servicesPage.metaTitle, description: site.servicesPage.metaDescription },
    jsonld: ld(isHome ? ldHome : ldServices),
    emailReady, emailText: emailReady ? site.brand.email : ui.emailSoon, emailHref: emailReady ? `mailto:${site.brand.email}` : '',
    logoAlt: `${site.brand.name} ${site.brand.tag}`,
    logoSrc: `${root}assets/logo/26_11_30_tophattails_logo_v14_oswald_yellowbar.svg`,
    picker: PICKER.map((id) => parts.find((p) => p.id === id)),
    dims: DIMS.map((id) => parts.find((p) => p.id === id)),
    tilesPhoto: site.home.whereTiles.filter((t) => t.slot).map((t) => ({ ...t, kind: t.slot.replace('backdrop-', ''), has: backdrop[t.slot.replace('backdrop-', '')] })),
    tilePlaceholder: site.home.whereTiles.find((t) => t.placeholder),
  };
}

// ---------------------------------------------------------------- write
const written = [];
function write(out, html) {
  const leaks = ['[CONFIRM]', 'EMAIL_PLACEHOLDER', '{{', '}}', String.fromCharCode(8212)].filter((s) => html.includes(s));
  if (leaks.length) throw new Error(`${out}: leaked ${leaks.join(' ')}`);
  fs.mkdirSync(path.dirname(abs(out)), { recursive: true });
  fs.writeFileSync(abs(out), html.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n'));
  written.push(out);
}

// anchors.css: where each of the nine parts sits on each static poster, as CSS variables.
// The no-WebGL and reduced-motion fallbacks place their hotspots with these.
{
  let css = '/* Generated by tools/build.mjs from assets/img/poster/*.json. Do not edit by hand. */\n';
  for (const [name, p] of Object.entries(posters)) {
    for (const [id, [x, y]] of Object.entries(p.anchors)) {
      css += `[data-poster="${name}"] [data-part="${id}"]{--ax:${(x * 100).toFixed(2)}%;--ay:${(y * 100).toFixed(2)}%}\n`;
    }
  }
  fs.writeFileSync(abs('shared/css/anchors.css'), css);
  written.push('shared/css/anchors.css');
}

write('index.html', render('templates/chooser.html', {
  ...site, ui, root: '', year: '2026',
  logoAlt: `${site.brand.name} ${site.brand.tag}`,
  logoSrc: 'assets/logo/26_11_30_tophattails_logo_v14_oswald_yellowbar.svg',
  meta: { title: ui.chooser.title, description: ui.chooser.description },
  demos: ui.demos.map((d) => ({ ...d, home: `${d.id}/`, services: `${d.id}/services/`, shot: `assets/img/previews/preview-${d.n}.webp` })),
}));

for (const demo of ui.demos) {
  for (const page of ['home', 'services']) {
    const out = page === 'home' ? `${demo.id}/index.html` : `${demo.id}/services/index.html`;
    write(out, render(`templates/${demo.id}/${page}.html`, pageData(demo, page)));
  }
}
console.log(`built ${written.length} files:\n  ` + written.join('\n  '));
