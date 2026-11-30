// shared/js/chimney/chimney.js
// The cutaway chimney: nine parts, two styles. Refactored from the approved prototype
// (previews/source/chimney.html). The model itself is unchanged. What is new is the API around it.
//
//   buildChimney({ style, accent, line, fill, lineWidth, dim })
//   style: 'real' (brick textures, PBR, shadows) or 'line' (hidden-line blueprint drawing)
//   dim:   the page background color. Parts that are not active fade toward it.
//   presence: how much of themselves the other parts keep while one is active (0.35 by default).
//
// Returns { root, parts, anchors, ids, bounds, setExplode, setPartExplode, setActive, setHover,
//           setExplodeMap, setScanY, setLiftDir, setFlicker, setResolution, partCenter, anchorWorld, linkIdOf,
//           isolate, pickables, update, dispose }
import * as THREE from '../../../vendor/three/three.module.min.js';
import { LineSegments2 } from '../../../vendor/three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from '../../../vendor/three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from '../../../vendor/three/addons/lines/LineMaterial.js';

// The nine link ids, top to bottom as they sit on the chimney.
export const PART_IDS = ['cap', 'crown', 'liner', 'masonry', 'flashing', 'creosote', 'smoke', 'damper', 'firebox'];

// Explode model. The stack is a chain, top to bottom. Each entry is the gap that opens under that part.
// Summed, they equal the prototype's per-part offsets (cap 7.95, crown 7.05, liner 6.05, masonry 2.75, smoke 1.8, damper 0.95).
const CHAIN = ['cap', 'crown', 'liner', 'masonry', 'smoke', 'damper'];
const GAP = { cap: 0.9, crown: 1.0, liner: 3.3, masonry: 0.95, smoke: 0.85, damper: 0.95 };
const ROOF_SLIDE = 1.15, FLASH_SLIDE = 0.5, SOOT_SLIDE = 0.55;

export function buildChimney({ style = 'real', accent = '#f26a21', line = '#9fd3ff', fill = '#0f2338', lineWidth = 2, dim = '#15171a', presence = 0.35 } = {}) {
  const MIN_PRESENCE = presence; // how far the other parts drop back while one part is active
  const lineOnly = style === 'line';
  const ACCENT = new THREE.Color(accent), LINE = new THREE.Color(line), FILL = new THREE.Color(fill), DIM = new THREE.Color(dim);
  const WARM = new THREE.Color('#ff8a3a');
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const disposables = [];

  // ---------- textures ----------
  function brickCanvas(palette, mortar) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 320; const g = c.getContext('2d');
    if (lineOnly) {
      g.fillStyle = fill; g.fillRect(0, 0, 512, 320); g.strokeStyle = line; g.globalAlpha = 0.55; g.lineWidth = 3;
      for (let r = 0; r < 8; r++) {
        const y = r * 40; g.beginPath(); g.moveTo(0, y + 1.5); g.lineTo(512, y + 1.5); g.stroke();
        for (let i = 0; i < 5; i++) { const x = i * 128 + (r % 2 ? 64 : 0); g.beginPath(); g.moveTo(x % 512, y); g.lineTo(x % 512, y + 40); g.stroke(); }
      }
      return c;
    }
    g.fillStyle = mortar; g.fillRect(0, 0, 512, 320);
    for (let r = 0; r < 8; r++) {
      for (let i = -1; i < 5; i++) {
        const x = i * 128 + (r % 2 ? 64 : 0), y = r * 40;
        g.fillStyle = palette[Math.floor(rnd() * palette.length)];
        g.fillRect(x + 3, y + 3, 122, 34);
        if (x < 0) g.fillRect(x + 512 + 3, y + 3, 122, 34);
        for (let k = 0; k < 26; k++) { g.fillStyle = rnd() > 0.5 ? 'rgba(0,0,0,.10)' : 'rgba(255,255,255,.07)'; g.fillRect(x + 3 + rnd() * 118, y + 3 + rnd() * 30, 2 + rnd() * 5, 2 + rnd() * 3); }
      }
    }
    return c;
  }
  function shingleCanvas() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
    g.fillStyle = lineOnly ? fill : '#30343a'; g.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 8; r++) {
      const y = r * 32;
      if (!lineOnly) { g.fillStyle = `rgba(0,0,0,${0.12 + 0.1 * (r % 2)})`; g.fillRect(0, y, 256, 32); g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(0, y + 2, 256, 3); }
      g.strokeStyle = lineOnly ? line : '#1a1c20'; g.globalAlpha = lineOnly ? 0.5 : 1; g.lineWidth = 3; g.beginPath(); g.moveTo(0, y + 1.5); g.lineTo(256, y + 1.5); g.stroke();
      for (let i = 0; i < 4; i++) { const x = i * 64 + (r % 2 ? 32 : 0); g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke(); }
      g.globalAlpha = 1;
    }
    return c;
  }
  function meshCanvas() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 128); g.strokeStyle = lineOnly ? line : '#101214'; g.lineWidth = 3;
    for (let i = 0; i <= 16; i++) { g.beginPath(); g.moveTo(i * 16, 0); g.lineTo(i * 16, 128); g.stroke(); }
    for (let j = 0; j <= 8; j++) { g.beginPath(); g.moveTo(0, j * 16); g.lineTo(256, j * 16); g.stroke(); }
    return c;
  }
  const mkTex = (cv) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; disposables.push(t); return t; };
  const TEX = {
    brick: mkTex(brickCanvas(['#9c4a35', '#a8523a', '#8f4030', '#b05a3f', '#974636', '#a34e3c', '#7c3a2c', '#b4623f'], '#c9bfb0')),
    fire: mkTex(brickCanvas(['#d9c095', '#cfb487', '#e0c9a0', '#c7a977', '#d3ba8d'], '#a89678')),
    shingle: mkTex(shingleCanvas()),
    mesh: mkTex(meshCanvas()),
  };
  const TILE = { brick: [1.6, 1.0], fire: [1.6, 1.0], shingle: [1.2, 1.2] };

  // ---------- buckets: every material belongs to exactly one, so one part can change without touching the rest ----------
  const buckets = {};
  let cur = null;
  function bucket(id) {
    if (!buckets[id]) buckets[id] = { id, mats: [], meshes: [], lineMat: null, tex: new Map(), pres: 1, presT: 1, act: 0, actT: 0, lift: 0, liftT: 0 };
    cur = buckets[id]; return cur;
  }
  function own(m, kind) {
    m.userData.kind = kind;
    m.userData.base = { color: m.color ? m.color.clone() : null, emissive: m.emissive ? m.emissive.clone().multiplyScalar(m.emissiveIntensity) : null };
    if (m.emissive) m.emissiveIntensity = 1;
    cur.mats.push(m); disposables.push(m); return m;
  }

  // ---------- materials ----------
  const scanY = { value: -1e9 };
  const scanBase = { value: 0 }; // how much accent the cut faces keep below the scan line
  const fillColorU = { value: FILL };
  function sectionLine() {
    // line style cut face. Shows the accent only above the scan height (everywhere when no scan is set).
    const m = new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uScanY = scanY; sh.uniforms.uScanBase = scanBase; sh.uniforms.uFill = fillColorU;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWorldY;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorldY = (modelMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWorldY;\nuniform float uScanY;\nuniform float uScanBase;\nuniform vec3 uFill;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(uFill, diffuseColor.rgb, max(step(uScanY, vWorldY), uScanBase));');
    };
    m.customProgramCacheKey = () => 'tht-section-scan';
    return own(m, 'section');
  }
  const fillMat = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, ...extra });
  function solid(color, o = {}) {
    if (lineOnly) return own(fillMat(fill, { side: o.side || THREE.FrontSide }), 'fill');
    return own(new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.9, metalness: o.metal ?? 0, side: o.side || THREE.FrontSide }), 'solid');
  }
  function texMat(kind, rx, ry, ox = 0, oy = 0) {
    const key = [kind, rx.toFixed(3), ry.toFixed(3), ox.toFixed(3), oy.toFixed(3)].join('|');
    if (cur.tex.has(key)) return cur.tex.get(key);
    const t = TEX[kind].clone(); t.needsUpdate = true; t.repeat.set(rx, ry); t.offset.set(ox, oy); disposables.push(t);
    const m = own(lineOnly ? fillMat(0xffffff, { map: t }) : new THREE.MeshStandardMaterial({ map: t, roughness: 0.92 }), 'tex');
    cur.tex.set(key, m); return m;
  }
  function SECTION() {
    if (lineOnly) return sectionLine();
    return own(new THREE.MeshStandardMaterial({ color: accent, roughness: 0.7, emissive: ACCENT.clone(), emissiveIntensity: 0.25 }), 'section');
  }

  // ---------- geometry helpers ----------
  const geo = (g) => { disposables.push(g); return g; };
  const reg = (m) => { cur.meshes.push(m); return m; };
  function texBox(kind, w, h, d, o = {}) {
    const [tw, th] = TILE[kind]; const ox = o.ox || 0, oy = o.oy || 0; const capM = o.cap || solid(o.capColor || '#8b6f62');
    const mats = [texMat(kind, d / tw, h / th, ox, oy), texMat(kind, d / tw, h / th, ox, oy), capM, capM, texMat(kind, w / tw, h / th, ox, oy), texMat(kind, w / tw, h / th, ox, oy)];
    const idx = { px: 0, nx: 1, py: 2, ny: 3, pz: 4, nz: 5 };
    for (const k in (o.over || {})) mats[idx[k]] = o.over[k];
    const m = new THREE.Mesh(geo(new THREE.BoxGeometry(w, h, d)), mats); m.castShadow = m.receiveShadow = true; return reg(m);
  }
  function box(w, h, d, material) { const m = new THREE.Mesh(geo(new THREE.BoxGeometry(w, h, d)), material); m.castShadow = m.receiveShadow = true; return reg(m); }
  function at(m, x, y, z) { m.position.set(x, y, z); return m; }
  function quad(a, b, c, d, material, uvFn) {
    const g = geo(new THREE.BufferGeometry()); const P = [a, b, c, a, c, d];
    g.setAttribute('position', new THREE.Float32BufferAttribute(P.flatMap((p) => [p[0], p[1], p[2]]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(P.flatMap((p) => (uvFn ? uvFn(p) : [0, 0])), 2));
    g.computeVertexNormals(); const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true; return reg(m);
  }

  // ---------- build ----------
  const root = new THREE.Group();
  const parts = {}; const anchors = {};
  function part(id) { const g = new THREE.Group(); g.name = id; parts[id] = g; root.add(g); bucket(id); return g; }
  const W = 2.0, D = 1.6, T = 0.22, ZF = D / 2, ZB = -D / 2;
  let fireLight = null;

  // HEARTH + FIREBOX
  {
    const g = part('firebox');
    g.add(at(box(3.7, 0.15, 2.7, solid('#7d776f', { rough: 0.8 })), 0, 0.075, 0.45));
    const y0 = 0.15, h = 1.6, yc = y0 + h / 2; const sec = SECTION();
    g.add(at(texBox('brick', 3.0, h, T, { over: { py: sec } }), 0, yc, ZB + T / 2));
    g.add(at(texBox('brick', 0.3, h, D - 2 * T, { over: { py: sec } }), -1.35, yc, 0));
    g.add(at(texBox('brick', 0.3, h, D - 2 * T, { over: { py: sec } }), 1.35, yc, 0));
    g.add(at(texBox('brick', 0.55, h, T, { over: { py: sec } }), -1.225, yc, ZF - T / 2));
    g.add(at(texBox('brick', 0.55, h, T, { over: { py: sec } }), 1.225, yc, ZF - T / 2));
    g.add(at(texBox('brick', 1.9, 0.4, T, { over: { py: sec }, oy: 0.35 }), 0, y0 + h - 0.2, ZF - T / 2));
    g.add(at(texBox('fire', 2.4, 1.5, 0.05), 0, y0 + 0.75, ZB + T + 0.03));
    g.add(at(texBox('fire', 0.05, 1.5, 1.1), -1.17, y0 + 0.75, 0));
    g.add(at(texBox('fire', 0.05, 1.5, 1.1), 1.17, y0 + 0.75, 0));
    g.add(at(box(2.4, 0.04, 1.3, solid('#2a2622')), 0, y0 + 0.02, 0.05));
    const logM = solid('#3a2a20');
    for (const [x, y, z, r] of [[0, 0.30, -0.12, 0.1], [0, 0.30, 0.14, 0.1], [0.05, 0.47, 0, 0.09]]) {
      const l = reg(new THREE.Mesh(geo(new THREE.CylinderGeometry(r, r, 1.15, 10)), logM)); l.rotation.z = Math.PI / 2 + (y > 0.4 ? 0.12 : 0); l.position.set(x, y0 + y - 0.15 + 0.12, z); l.castShadow = true; g.add(l);
    }
    const flame = (x, z, hh, r, col, op = 1) => {
      const pts = [[0, 0], [r * 0.75, hh * 0.1], [r, hh * 0.28], [r * 0.7, hh * 0.55], [r * 0.28, hh * 0.82], [0, hh]].map((a) => new THREE.Vector2(a[0], a[1]));
      const mat = own(lineOnly ? fillMat(accent, { transparent: true, opacity: 0.85 }) : new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false }), 'flame');
      const f = reg(new THREE.Mesh(geo(new THREE.LatheGeometry(pts, 14)), mat));
      f.position.set(x, y0 + 0.36, z); f.userData.noEdge = !lineOnly; f.userData.noPick = true; g.add(f);
    };
    flame(-0.42, -0.05, 0.6, 0.15, '#e8420c', 0.95); flame(-0.16, -0.08, 0.95, 0.2, '#f25a12', 0.95); flame(0.12, -0.06, 1.05, 0.22, '#f25a12', 0.95); flame(0.42, -0.04, 0.66, 0.16, '#e8420c', 0.95);
    flame(-0.28, 0.04, 0.6, 0.13, '#ff8a1e', 0.95); flame(0, 0.03, 0.82, 0.16, '#ff9a26', 0.95); flame(0.27, 0.05, 0.62, 0.13, '#ff8a1e', 0.95);
    flame(-0.1, 0.1, 0.48, 0.09, '#ffd34a', 0.95); flame(0.13, 0.11, 0.56, 0.1, '#ffdd5c', 0.95); flame(0.01, 0.14, 0.3, 0.06, '#fff3b0', 1);
    if (!lineOnly) { fireLight = new THREE.PointLight(0xff8a3a, 9, 5, 1.6); fireLight.position.set(0, y0 + 0.75, 0.25); g.add(fireLight); }
    anchors.firebox = { part: 'firebox', p: new THREE.Vector3(0.6, 1.0, ZF) };
  }
  // DAMPER
  {
    const g = part('damper');
    const iron = solid('#4a5058', { metal: 0.85, rough: 0.38 });
    g.add(at(box(2.5, 0.07, 0.1, iron), 0, 1.80, -0.5));
    g.add(at(box(2.5, 0.07, 0.1, iron), 0, 1.80, 0.52));
    g.add(at(box(0.1, 0.07, 1.1, iron), -1.2, 1.80, 0));
    g.add(at(box(0.1, 0.07, 1.1, iron), 1.2, 1.80, 0));
    const plate = box(2.25, 0.05, 0.9, iron); plate.position.set(0, 1.98, -0.02); plate.rotation.x = -0.5; g.add(plate);
    const rod = box(0.05, 0.05, 0.7, iron); rod.position.set(0.55, 1.9, 0.55); rod.rotation.x = 0.35; g.add(rod);
    anchors.damper = { part: 'damper', p: new THREE.Vector3(-0.6, 2.0, 0.2) };
  }
  // SMOKE CHAMBER
  {
    const g = part('smoke');
    const y0 = 1.95, y1 = 3.15; const bm = texMat('brick', 1, 1); const uvX = (p) => [p[0] / 1.6, p[1] / 1.0], uvZ = (p) => [p[2] / 1.6, p[1] / 1.0];
    g.add(quad([-1.5, y0, ZB], [-1.5, y0, ZF], [-1.0, y1, ZF], [-1.0, y1, ZB], bm, uvZ));
    g.add(quad([1.5, y0, ZF], [1.5, y0, ZB], [1.0, y1, ZB], [1.0, y1, ZF], bm, uvZ));
    g.add(quad([1.5, y0, ZB], [-1.5, y0, ZB], [-1.0, y1, ZB], [1.0, y1, ZB], bm, uvX));
    const parge = solid('#8f8b84', { side: THREE.DoubleSide, rough: 1 });
    g.add(quad([-1.2, y0, ZF], [-1.2, y0, -0.55], [-0.45, y1, -0.45], [-0.45, y1, ZF], parge));
    g.add(quad([1.2, y0, -0.55], [1.2, y0, ZF], [0.45, y1, ZF], [0.45, y1, -0.45], parge));
    g.add(quad([-1.2, y0, -0.55], [1.2, y0, -0.55], [0.45, y1, -0.45], [-0.45, y1, -0.45], parge));
    const sec = SECTION();
    g.add(quad([-1.5, y0, ZF], [-1.2, y0, ZF], [-0.45, y1, ZF], [-1.0, y1, ZF], sec));
    g.add(quad([1.2, y0, ZF], [1.5, y0, ZF], [1.0, y1, ZF], [0.45, y1, ZF], sec));
    anchors.smoke = { part: 'smoke', p: new THREE.Vector3(-0.95, 2.55, ZF) };
  }
  // STACK (masonry)
  {
    const g = part('masonry');
    const y0 = 3.15, y1 = 7.6, h = y1 - y0, yc = (y0 + y1) / 2; const sec = SECTION();
    g.add(at(texBox('brick', W - 2 * T, h, T), 0, yc, ZB + T / 2));
    g.add(at(texBox('brick', T, h, D, { over: { pz: sec } }), -W / 2 + T / 2, yc, 0));
    g.add(at(texBox('brick', T, h, D, { over: { pz: sec } }), W / 2 - T / 2, yc, 0));
    const step = 0.28;
    for (let y = y0; y < y1 - 0.01; y += step) {
      const hh = Math.min(step, y1 - y); const lw = 0.08 + rnd() * 0.36, rw = 0.08 + rnd() * 0.36;
      g.add(at(texBox('brick', lw, hh, T, { ox: (-W / 2 + T) / 1.6, oy: y / 1.0, over: { px: sec } }), -W / 2 + T + lw / 2, y + hh / 2, ZF - T / 2));
      g.add(at(texBox('brick', rw, hh, T, { ox: (W / 2 - T - rw) / 1.6, oy: y / 1.0, over: { nx: sec } }), W / 2 - T - rw / 2, y + hh / 2, ZF - T / 2));
    }
    anchors.masonry = { part: 'masonry', p: new THREE.Vector3(W / 2, 6.9, 0.3) };
  }
  // ROOF (context only, no link of its own) + FLASHING
  {
    const roof = part('roof');
    const wood = solid('#8a6a48');
    const sh = texMat('shingle', 2.7 / 1.2, 2.3 / 1.2);
    for (const s of [-1, 1]) {
      const sg = geo(new THREE.BoxGeometry(2.7, 0.16, 2.3)); sg.translate(s * 1.35, 0, 0);
      const slab = reg(new THREE.Mesh(sg, [wood, wood, sh, wood, wood, wood])); slab.castShadow = slab.receiveShadow = true;
      const piv = new THREE.Group(); piv.position.set(s * W / 2, 5.7, -0.35); piv.rotation.z = -s * 0.42; piv.add(slab);
      piv.userData.side = s; piv.userData.x0 = piv.position.x; roof.add(piv);
    }
    const fl = part('flashing');
    const lead = solid('#aab3bb', { metal: 0.9, rough: 0.32 });
    for (const s of [-1, 1]) {
      const fg = new THREE.Group(); fg.userData.side = s; fg.userData.x0 = 0;
      fg.add(at(box(0.035, 0.42, 2.3, lead), s * (W / 2 + 0.02), 5.86, -0.35));
      const bgeo = geo(new THREE.BoxGeometry(0.5, 0.035, 2.3)); bgeo.translate(s * 0.25, 0.1, 0);
      const base = reg(new THREE.Mesh(bgeo, lead)); base.castShadow = true;
      const bp = new THREE.Group(); bp.position.set(s * W / 2, 5.7, -0.35); bp.rotation.z = -s * 0.42; bp.add(base); fg.add(bp);
      fl.add(fg);
    }
    anchors.flashing = { part: 'flashing', p: new THREE.Vector3(W / 2 + 0.05, 5.95, ZF) };
  }
  // FLUE LINER, with the creosote inside the three cut-open lower tiles
  let linerUpper, linerLower, sootGroup;
  {
    const g = part('liner');
    linerUpper = new THREE.Group(); linerLower = new THREE.Group(); sootGroup = new THREE.Group(); sootGroup.name = 'creosote';
    g.add(linerUpper, linerLower, sootGroup);
    const clay = solid('#cfa36c', { rough: 0.8 });
    bucket('creosote'); const soot = solid('#241c17', { rough: 0.75 }); bucket('liner');
    const y0 = 3.15, n = 8, th = (8.15 - y0) / n, o = 0.9, wt = 0.07;
    for (let i = 0; i < n; i++) {
      const h = th - 0.025, yc = y0 + i * th + h / 2; const open = i < 3; const tg = open ? linerLower : linerUpper;
      tg.add(at(box(o, h, wt, clay), 0, yc, -(o - wt) / 2));
      tg.add(at(box(wt, h, o - 2 * wt, clay), -(o - wt) / 2, yc, 0));
      tg.add(at(box(wt, h, o - 2 * wt, clay), (o - wt) / 2, yc, 0));
      if (!open) tg.add(at(box(o, h, wt, clay), 0, yc, (o - wt) / 2));
      else {
        bucket('creosote');
        sootGroup.add(at(box(o - 2 * wt, h, 0.03, soot), 0, yc, -(o - wt) / 2 + wt / 2 + 0.02));
        sootGroup.add(at(box(0.03, h, o - 2 * wt, soot), -(o - wt) / 2 + wt / 2 + 0.02, yc, 0));
        sootGroup.add(at(box(0.03, h, o - 2 * wt, soot), (o - wt) / 2 - wt / 2 - 0.02, yc, 0));
        for (let k = 0; k < 5; k++) { const b = box(0.1 + rnd() * 0.14, 0.08 + rnd() * 0.14, 0.06, soot); b.position.set(-0.3 + rnd() * 0.6, yc - h / 2 + rnd() * h, -(o - wt) / 2 + wt / 2 + 0.06); sootGroup.add(b); }
        bucket('liner');
      }
    }
    anchors.liner = { part: 'liner', p: new THREE.Vector3(o / 2, 7.0, 0.2) };
    anchors.creosote = { part: 'liner', sub: sootGroup, p: new THREE.Vector3(0, 3.9, -0.2) };
  }
  // CROWN
  {
    const g = part('crown');
    const conc = solid('#bdb9b1', { rough: 0.95 });
    g.add(at(box(2.5, 0.2, 2.1, conc), 0, 7.7, 0));
    g.add(at(box(2.1, 0.1, 1.7, conc), 0, 7.85, 0));
    anchors.crown = { part: 'crown', p: new THREE.Vector3(1.25, 7.72, 0.6) };
  }
  // CAP
  {
    const g = part('cap');
    const steel = solid('#5b636b', { metal: 0.9, rough: 0.34 });
    const y = 8.15;
    g.add(at(box(1.2, 0.05, 1.2, steel), 0, y + 0.025, 0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(box(0.05, 0.5, 0.05, steel), sx * 0.52, y + 0.3, sz * 0.52));
    const mm = own(lineOnly ? new THREE.MeshBasicMaterial({ map: TEX.mesh, transparent: true, side: THREE.DoubleSide, alphaTest: 0.3 })
      : new THREE.MeshStandardMaterial({ map: TEX.mesh, transparent: true, side: THREE.DoubleSide, alphaTest: 0.3, metalness: 0.6, roughness: 0.5 }), 'screen');
    for (let i = 0; i < 4; i++) { const p = reg(new THREE.Mesh(geo(new THREE.PlaneGeometry(1.04, 0.5)), mm)); p.userData.noEdge = true; const a = i * Math.PI / 2; p.position.set(Math.sin(a) * 0.52, y + 0.3, Math.cos(a) * 0.52); p.rotation.y = a; g.add(p); }
    g.add(at(box(1.5, 0.05, 1.5, steel), 0, y + 0.575, 0));
    const lid = reg(new THREE.Mesh(geo(new THREE.ConeGeometry(1.06, 0.32, 4)), steel)); lid.rotation.y = Math.PI / 4; lid.position.set(0, y + 0.76, 0); lid.castShadow = true; g.add(lid);
    anchors.cap = { part: 'cap', p: new THREE.Vector3(0.75, y + 0.45, 0.6) };
  }

  // ---------- line style edges (collect first, then add: LineSegments2 is a Mesh, adding while traversing recurses forever) ----------
  if (lineOnly) {
    for (const b of Object.values(buckets)) {
      b.lineMat = new LineMaterial({ color: LINE.clone(), linewidth: lineWidth, worldUnits: false }); disposables.push(b.lineMat);
      for (const o of b.meshes) {
        if (o.userData.noEdge) continue;
        const e = new THREE.EdgesGeometry(o.geometry, 25); const lg = new LineSegmentsGeometry().fromEdgesGeometry(e); e.dispose(); disposables.push(lg);
        const l = new LineSegments2(lg, b.lineMat); l.userData.isEdge = true; o.add(l);
      }
    }
  }

  // each mesh knows which link it belongs to (the roof answers for the flashing)
  for (const b of Object.values(buckets)) for (const m of b.meshes) m.userData.link = b.id === 'roof' ? 'flashing' : b.id;
  const pickables = Object.values(buckets).flatMap((b) => b.meshes.filter((m) => !m.userData.noPick));

  // ---------- transforms: explode + lift ----------
  const ex = { cap: 0, crown: 0, liner: 0, masonry: 0, flashing: 0, creosote: 0, smoke: 0, damper: 0, firebox: 0 };
  const liftDir = new THREE.Vector3(0, 0, 1);
  function chainY(id) { let y = 0; for (let i = CHAIN.indexOf(id); i >= 0 && i < CHAIN.length; i++) y += GAP[CHAIN[i]] * ex[CHAIN[i]]; return y; }
  function applyTransforms() {
    for (const id of ['cap', 'crown', 'liner', 'masonry', 'smoke', 'damper', 'firebox']) {
      parts[id].position.set(0, id === 'firebox' ? 0 : chainY(id), 0).addScaledVector(liftDir, buckets[id].lift);
    }
    const my = chainY('masonry');
    parts.roof.position.set(0, my, 0).addScaledVector(liftDir, buckets.flashing.lift * 0.5);
    parts.flashing.position.set(0, my, 0).addScaledVector(liftDir, buckets.flashing.lift);
    parts.roof.children.forEach((c) => { c.position.x = c.userData.x0 + c.userData.side * ROOF_SLIDE * ex.flashing; });
    parts.flashing.children.forEach((c) => { c.position.x = c.userData.x0 + c.userData.side * FLASH_SLIDE * ex.flashing; });
    sootGroup.position.set(0, 0, SOOT_SLIDE * ex.creosote).addScaledVector(liftDir, buckets.creosote.lift);
    root.updateMatrixWorld(true);
  }
  function setExplode(t) { for (const k in ex) ex[k] = t; applyTransforms(); }
  function setPartExplode(id, t) { if (id in ex) { ex[id] = t; applyTransforms(); } }
  function setExplodeMap(map) { for (const k in map) if (k in ex) ex[k] = map[k]; applyTransforms(); }
  function setLiftDir(x, y, z) { liftDir.set(x, y, z).normalize(); applyTransforms(); }

  // bounds for camera fitting, measured once in each state
  const boxOf = (filter) => { const b = new THREE.Box3(); root.updateMatrixWorld(true); root.traverse((o) => { if (o.isMesh && !o.userData.isEdge && (!filter || filter(o))) b.expandByObject(o); }); return b; };
  const bounds = {};
  setExplode(1); bounds.exploded = boxOf();
  setExplode(0); bounds.assembled = boxOf();

  // centers of each link, in the assembled model, for camera follow
  const centers = {}; const tmp = new THREE.Vector3();
  for (const id of PART_IDS) { const b = boxOf((o) => o.userData.link === id && o.parent !== null && (id !== 'flashing' || buckets.flashing.meshes.includes(o))); centers[id] = b.getCenter(new THREE.Vector3()); }
  const groupFor = (id) => (id === 'creosote' ? sootGroup : parts[id]);
  function partCenter(id, target = new THREE.Vector3()) {
    // assembled center plus whatever offset the part has right now
    const g = groupFor(id); g.getWorldPosition(tmp);
    return target.copy(centers[id]).add(tmp);
  }
  function anchorWorld(id, target = new THREE.Vector3()) {
    const a = anchors[id]; return (a.sub || parts[a.part]).localToWorld(target.copy(a.p));
  }
  const linkIdOf = (obj) => { let o = obj; while (o && !o.userData.link) o = o.parent; return o ? o.userData.link : null; };

  // ---------- presence, active, hover ----------
  let activeId = null, hoverId = null, activeLift = 0, flicker = false, time = 0;
  function retarget() {
    for (const b of Object.values(buckets)) {
      const isActive = activeId !== null && (b.id === activeId);
      const near = activeId !== null && ((activeId === 'flashing' && b.id === 'roof') || (activeId === 'liner' && b.id === 'creosote'));
      b.presT = activeId === null ? 1 : isActive ? 1 : near ? 0.75 : MIN_PRESENCE;
      b.actT = isActive ? 1 : 0;
      b.liftT = Math.max(isActive ? activeLift : 0, hoverId === b.id ? 0.14 : 0);
    }
  }
  function setActive(id, o = {}) { activeId = id || null; activeLift = o.lift || 0; retarget(); if (o.instant) settle(); }
  function setHover(id) { if (hoverId === (id || null)) return; hoverId = id || null; retarget(); }
  function setScanY(y, base = 0) { scanY.value = (y === null || y === undefined) ? -1e9 : y; scanBase.value = base; }
  function setFlicker(on) { flicker = !!on && !!fireLight; if (!flicker && fireLight) fireLight.intensity = 9 * buckets.firebox.pres; }
  function setResolution(w, h) { for (const b of Object.values(buckets)) if (b.lineMat) b.lineMat.resolution.set(w, h); }

  const c1 = new THREE.Color();
  function paint(b) {
    const p = b.pres, a = b.act;
    for (const m of b.mats) {
      const base = m.userData.base; const kind = m.userData.kind;
      if (lineOnly) {
        if (kind === 'fill') m.color.copy(FILL).lerp(ACCENT, a * 0.42);
        else if (kind === 'tex') m.color.setRGB(1, 1, 1).lerp(c1.set('#ffb48a'), a).multiplyScalar(0.55 + 0.45 * p);
        else if (kind === 'section' || kind === 'flame') m.opacity = (kind === 'flame' ? 0.85 : 0.9) * (0.25 + 0.75 * p);
        continue;
      }
      if (kind === 'flame') { m.color.copy(base.color).lerp(DIM, 1 - p); continue; }
      // fade toward the page color instead of using opacity: no sorting artifacts, shadows stay right
      m.color.copy(base.color).multiplyScalar(p);
      c1.copy(DIM).multiplyScalar((1 - p) * 0.9);
      m.emissive.copy(base.emissive).multiplyScalar(p).add(c1).add(c1.copy(WARM).multiplyScalar(a * 0.1));
    }
    if (b.lineMat) b.lineMat.color.copy(LINE).lerp(FILL, (1 - p) * 0.9).lerp(c1.set('#ffffff'), a * 0.35);
    if (b.id === 'firebox' && fireLight && !flicker) fireLight.intensity = 9 * p;
  }
  function settle() { for (const b of Object.values(buckets)) { b.pres = b.presT; b.act = b.actT; b.lift = b.liftT; paint(b); } applyTransforms(); }
  // Call every frame while animating. Returns true while something is still moving.
  function update(dt) {
    time += dt;
    const k = 1 - Math.exp(-dt * 9); let moving = false, moved = false;
    for (const b of Object.values(buckets)) {
      const dp = b.presT - b.pres, da = b.actT - b.act, dl = b.liftT - b.lift;
      if (Math.abs(dp) > 0.002 || Math.abs(da) > 0.002) { b.pres += dp * k; b.act += da * k; paint(b); moving = true; }
      else if (dp !== 0 || da !== 0) { b.pres = b.presT; b.act = b.actT; paint(b); }
      if (Math.abs(dl) > 0.001) { b.lift += dl * k; moved = true; moving = true; }
      else if (dl !== 0) { b.lift = b.liftT; moved = true; }
    }
    if (moved) applyTransforms();
    if (flicker) {
      fireLight.intensity = 9 * buckets.firebox.pres * (0.82 + 0.18 * Math.sin(time * 11.3) + 0.12 * Math.sin(time * 23.7 + 1.3) + 0.08 * Math.sin(time * 41.1));
      moving = true;
    }
    return moving;
  }

  // Show one part alone (for the plates). 'creosote' shows the cut-open lower tiles with the soot in them.
  function isolate(id) {
    for (const k in parts) parts[k].visible = !id || k === id || (id === 'creosote' && k === 'liner') || (id === 'flashing' && k === 'roof');
    linerUpper.visible = id !== 'creosote';
    return boxOf((o) => { let v = true, p = o; while (p) { v = v && p.visible; p = p.parent; } return v; });
  }

  function dispose() { for (const d of disposables) d.dispose(); }

  settle();
  return { root, parts, anchors, ids: PART_IDS, bounds, style, fireLight, pickables,
    setExplode, setPartExplode, setExplodeMap, setActive, setHover, setScanY, setLiftDir, setFlicker, setResolution,
    partCenter, anchorWorld, linkIdOf, isolate, update, settle, dispose };
}
