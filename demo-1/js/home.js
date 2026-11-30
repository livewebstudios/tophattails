// Demo 1 BREAKAWAY, home. The hero chimney and the breakaway share one WebGL canvas.
import { use3D, mountStage, moveStage, posterAnchors } from '../../shared/js/chimney/mount.js';
import { reduced, finePointer, isSmall, clamp, lerp, smooth, easeOut2, easeInOut3, seg, initReveals, initLenis, initAnchors, initNav, scrollToY, onScroll } from '../../shared/js/motion.js';
import { initForm } from '../../shared/js/form.js';
import { initMenu } from './nav.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

initNav($('[data-nav]')); initMenu(); initAnchors(); initForm(); initReveals(); initLenis();

// the dusk backdrop fades in after first paint so the headline stays the largest paint
const dusk = $('[data-fade]');
if (dusk) { const on = () => dusk.classList.add('is-in'); if (dusk.complete) on(); else dusk.addEventListener('load', on); }

// ---------------------------------------------------------------- hero parallax: scroll + pointer drift
const hero = $('.d1-hero');
if (!reduced) {
  const layers = $$('[data-depth]', hero).map((el) => ({ el, depth: +el.dataset.depth, drift: +el.dataset.drift }));
  let px = 0, tx = 0, raf = 0;
  const paint = () => {
    raf = 0;
    const y = window.scrollY; if (y > hero.offsetHeight + 200) return;
    px += (tx - px) * 0.08;
    const k = isSmall() ? 0.35 : 1;
    for (const l of layers) l.el.style.transform = `translate3d(${(px * l.drift).toFixed(2)}px,${(y * l.depth * k).toFixed(1)}px,0)`;
    if (Math.abs(tx - px) > 0.002) raf = requestAnimationFrame(paint);
  };
  const ask = () => { if (!raf) raf = requestAnimationFrame(paint); };
  window.addEventListener('scroll', ask, { passive: true });
  if (finePointer) hero.addEventListener('pointermove', (e) => { tx = clamp((e.clientX / window.innerWidth - 0.5) * 2, -1, 1); ask(); });
}

// ---------------------------------------------------------------- the breakaway
const track = $('[data-track]'), stageEl = $('[data-stage]'), mark = $('[data-mark]'), head = $('.d1-break__head'), h2 = $('h2', head);
const heroHolder = $('[data-chim="hero"]'), breakHolder = $('[data-chim="break"]');
const cards = $$('.d1-card'), ids = cards.map((c) => c.dataset.part);
const dots = $$('.d1-pill__dot'), pillName = $('[data-pill-name]');
const leadersSvg = $('[data-leaders]');
// which side each label sits on. Sorted top to bottom in the exploded view they alternate, starting right.
const SIDE = { cap: 'right', crown: 'left', liner: 'right', masonry: 'right', flashing: 'left', creosote: 'left', smoke: 'right', damper: 'left', firebox: 'right' };
const NS = 'http://www.w3.org/2000/svg';
const leaders = {};
for (const id of ids) {
  const g = document.createElementNS(NS, 'g'); g.setAttribute('visibility', 'hidden');
  const path = document.createElementNS(NS, 'path'), halo = document.createElementNS(NS, 'circle'), dot = document.createElementNS(NS, 'circle');
  halo.setAttribute('class', 'halo'); halo.setAttribute('r', '10'); dot.setAttribute('class', 'dot'); dot.setAttribute('r', '5');
  g.append(path, halo, dot); leadersSvg.append(g); leaders[id] = { g, path, halo, dot };
}
const put = (el, x, y) => { el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`; };
function lead(id, side, sx, sy, a) {
  const L = leaders[id]; const mx = a.x + (side === 'left' ? -1 : 1) * Math.min(60, Math.abs(a.x - sx) * 0.35);
  L.path.setAttribute('d', `M${sx.toFixed(1)},${sy.toFixed(1)} L${mx.toFixed(1)},${sy.toFixed(1)} L${a.x.toFixed(1)},${a.y.toFixed(1)}`);
  for (const c of [L.halo, L.dot]) { c.setAttribute('cx', a.x.toFixed(1)); c.setAttribute('cy', a.y.toFixed(1)); }
  L.g.setAttribute('visibility', 'visible');
}
const hideLead = (id) => leaders[id].g.setAttribute('visibility', 'hidden');

// all nine labels at once: two columns, each sorted by its part's height, pushed apart so none overlap
function placeAll(get, o) {
  const pts = ids.map((id, i) => ({ id, el: cards[i], a: get(id), side: SIDE[id] })).filter((p) => p.a).sort((p, q) => p.a.y - q.a.y);
  for (const side of ['left', 'right']) {
    const col = pts.filter((p) => p.side === side); let cur = side === 'left' ? o.topL : o.topR;
    for (const it of col) { it.h = it.el.offsetHeight; it.y = Math.max(it.a.y - 34, cur); cur = it.y + it.h + 10; }
    let lim = o.bottom;
    for (let i = col.length - 1; i >= 0; i--) { const it = col[i]; if (it.y + it.h > lim) it.y = lim - it.h; lim = it.y - 10; }
    for (const it of col) { const x = side === 'left' ? o.xL : o.xR; put(it.el, x, it.y); lead(it.id, side, side === 'left' ? x + o.cw : x, it.y + Math.min(34, it.h / 2), it.a); }
  }
}

// ---- static version: no WebGL, reduced motion, or Save-Data. The exploded poster with the nine links over it.
function placeStatic() {
  const wide = window.innerWidth >= 1000;
  stageEl.classList.toggle('is-placed', wide);
  if (!wide) { cards.forEach((c) => { c.style.transform = ''; }); return; }
  const img = $('.d1-poster--exp'); const get = posterAnchors(img); const sr = stageEl.getBoundingClientRect();
  const W = sr.width, cw = cards[0].offsetWidth, gut = Math.max(24, (W - 1240) / 2);
  placeAll((id) => { const a = get(id); return a && { x: a.x + a.left - sr.left, y: a.y + a.top - sr.top }; },
    { xL: gut, xR: W - gut - cw, cw, topL: head.getBoundingClientRect().bottom - sr.top + 32, topR: 0, bottom: sr.height });
}

// ---- live version
const A = 0.06, B = 0.92, N = ids.length, STEP = (B - A) / N;
const state = { p: 0 };
let stage = null, chimney = null, mode = 'hero', activeIdx = -2, allOn = null, small = isSmall();
const tilt = { x: 0, y: 0, tx: 0, ty: 0 };

function domState(idx, all) {
  if (idx === activeIdx && all === allOn) return;
  activeIdx = idx; allOn = all;
  stageEl.classList.toggle('is-all', all);
  stageEl.classList.toggle('is-running', idx >= 0 || all);
  cards.forEach((c, i) => c.classList.toggle('is-on', !!stage && (all || i === idx)));
  dots.forEach((d, i) => { d.classList.toggle('is-active', !all && i === idx); d.classList.toggle('is-done', all || (idx >= 0 && i < idx)); });
  pillName.textContent = !all && idx >= 0 ? $('.d1-card__name', cards[idx]).textContent : pillName.dataset.idle;
  if (chimney && mode === 'break') chimney.setActive(!all && idx >= 0 ? ids[idx] : null);
  if (!all || small) ids.forEach(hideLead);
}
const centerY = (id) => chimney.partCenter(id).y;
function apply() {
  const p = state.p;
  let idx = -1, t = 0;
  const all = p >= B + 0.012;
  if (p >= A && p < B) { idx = Math.min(N - 1, Math.floor((p - A) / STEP)); t = (p - A) / STEP - idx; }
  else if (p >= B && !all) { idx = N - 1; t = 1; }
  domState(idx, all);
  if (!stage || mode !== 'break') return;
  const ex = {};
  ids.forEach((id, i) => { ex[id] = p < A ? 0 : (p >= B || i < idx) ? 1 : i === idx ? easeOut2(clamp(t / 0.72)) : 0; });
  chimney.setExplodeMap(ex);
  const run = (chimney.bounds.exploded.max.y - chimney.bounds.exploded.min.y) * 0.45;
  let span, cy;
  if (p < A) { const u = easeInOut3(p / A); span = lerp(stage.fitSpan('assembled'), run, u); cy = lerp(stage.frameCenter('assembled').y, centerY(ids[0]), u); }
  else if (p < B) { span = run; const cur = centerY(ids[idx]); const prev = idx > 0 ? centerY(ids[idx - 1]) : cur; cy = lerp(prev, cur, smooth(clamp(t / 0.45))); }
  else { const u = easeInOut3(seg(p, B, 1)); span = lerp(run, stage.fitSpan('exploded'), u); cy = lerp(centerY(ids[N - 1]), stage.frameCenter('exploded').y, u); }
  stage.setView({ frame: 'exploded', yaw: lerp(26, -14, seg(p, A, B)), pitch: 22, span, centerY: cy });
  const fb = stage.project('firebox'); // the fire only flickers while the firebox is on screen
  chimney.setFlicker(fb.y > 0 && fb.y < stageEl.clientHeight);
}
// runs after every rendered frame: the label cards follow their parts
function paintLabels() {
  if (mode !== 'break' || small || !stage) return;
  const W = stageEl.clientWidth, H = stageEl.clientHeight, cw = cards[0].offsetWidth, gut = Math.max(24, (W - 1240) / 2);
  const xL = gut, xR = W - gut - cw, navH = $('[data-nav]').offsetHeight;
  const sTop = stageEl.getBoundingClientRect().top, topR = navH + 28, bottom = H - 80, short = H < 800;
  stageEl.classList.toggle('is-short', short);
  if (allOn) { placeAll((id) => stage.project(id), { xL, xR, cw, topL: short ? topR : h2.getBoundingClientRect().bottom - sTop + 18, topR, bottom }); return; }
  const topL = head.getBoundingClientRect().bottom - sTop + 18;
  if (activeIdx < 0) return;
  const id = ids[activeIdx], el = cards[activeIdx], a = stage.project(id), side = SIDE[id], h = el.offsetHeight;
  const x = side === 'left' ? xL : xR, y = clamp(a.y - 34, side === 'left' ? topL : topR, bottom - h);
  put(el, x, y); lead(id, side, side === 'left' ? x + cw : x, y + 34, a);
}
function heroView() {
  chimney.setExplode(0); chimney.setActive(null, { instant: true }); chimney.setHover(null); chimney.setFlicker(false);
  stage.setView({ frame: 'assembled', span: null, zoom: 1, centerY: null, yaw: 26 + tilt.x, pitch: 22 + tilt.y });
}
function setMode(m) {
  if (m === mode || !stage) return;
  mode = m;
  if (m === 'break') { moveStage(stage, breakHolder, () => { activeIdx = -2; apply(); }); }
  else { ids.forEach(hideLead); moveStage(stage, heroHolder, heroView); }
}
const stepY = (i) => {
  const start = mark.getBoundingClientRect().top + window.scrollY, end = track.getBoundingClientRect().bottom + window.scrollY - window.innerHeight;
  return start + (A + (i + 0.8) * STEP) * (end - start);
};

if (!use3D) {
  placeStatic(); window.addEventListener('resize', placeStatic); window.addEventListener('load', placeStatic);
  if (document.fonts) document.fonts.ready.then(placeStatic);
} else {
  // scroll progress drives everything. GSAP ScrollTrigger scrubs it.
  window.gsap.registerPlugin(window.ScrollTrigger);
  window.gsap.to(state, { p: 1, ease: 'none', onUpdate: apply, scrollTrigger: { trigger: mark, start: 'top top', endTrigger: track, end: 'bottom bottom', scrub: 0.6, invalidateOnRefresh: true } });
  dots.forEach((d, i) => d.addEventListener('click', () => scrollToY(stepY(i))));
  cards.forEach((c, i) => c.addEventListener('focus', () => { if (stage && c.matches(':focus-visible')) scrollToY(stepY(i), true); }));

  mountStage(heroHolder, { style: 'real', yaw: 26, pitch: 22, accent: '#F26A21', dim: '#15171A' }).then((s) => {
    if (!s) { placeStatic(); window.addEventListener('resize', placeStatic); return; }
    stage = s; chimney = s.chimney;
    stage.onRender(paintLabels);
    // the canvas lives in whichever scene is on screen
    onScroll(() => {
      small = isSmall();
      setMode(track.getBoundingClientRect().top < window.innerHeight * 0.92 ? 'break' : 'hero');
    });
    window.addEventListener('resize', () => { activeIdx = -2; apply(); stage.requestRender(); });

    if (finePointer) {
      // hero: the mouse tilts the chimney, yaw up to 8 degrees and pitch up to 4, eased back to rest as the hero scrolls away
      window.addEventListener('pointermove', (e) => {
        const k = clamp(1 - window.scrollY / (window.innerHeight * 0.3));
        tilt.tx = clamp((e.clientX / window.innerWidth - 0.5) * 2, -1, 1) * 8 * k;
        tilt.ty = clamp((e.clientY / window.innerHeight - 0.5) * 2, -1, 1) * -4 * k;
        if (mode === 'hero') stage.requestRender();
      }, { passive: true });
      window.addEventListener('scroll', () => { if (window.scrollY > window.innerHeight * 0.3) { tilt.tx = 0; tilt.ty = 0; } }, { passive: true });
      stage.onFrame(() => {
        if (mode !== 'hero') return false;
        const dx = tilt.tx - tilt.x, dy = tilt.ty - tilt.y;
        if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return false;
        tilt.x += dx * 0.08; tilt.y += dy * 0.08;
        stage.setView({ yaw: 26 + tilt.x, pitch: 22 + tilt.y });
        return true;
      });
      // breakaway: hovering a part lifts it, clicking it follows its link
      let queued = false, lx = 0, ly = 0;
      stageEl.addEventListener('pointermove', (e) => {
        lx = e.clientX; ly = e.clientY; if (queued || mode !== 'break') return; queued = true;
        requestAnimationFrame(() => { queued = false; const id = e.target.closest('a,button') ? null : stage.pick(lx, ly); chimney.setHover(id); stageEl.classList.toggle('is-pointing', !!id); stage.requestRender(); });
      });
      stageEl.addEventListener('pointerleave', () => { chimney.setHover(null); stageEl.classList.remove('is-pointing'); stage.requestRender(); });
    }
    stageEl.addEventListener('click', (e) => {
      if (mode !== 'break' || e.target.closest('a,button')) return;
      const id = stage.pick(e.clientX, e.clientY); if (id) cards[ids.indexOf(id)].click();
    });
    activeIdx = -2; apply();
  });
}
