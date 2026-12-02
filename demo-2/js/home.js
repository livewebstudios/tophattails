// Demo 2 TOP TO BOTTOM, home. An editorial page with a sticky chimney. The hero chimney and the
// sticky figure share one WebGL canvas.
import { use3D, mountStage, moveStage, posterAnchors } from '../../shared/js/chimney/mount.js';
import { reduced, clamp, lerp, initReveals, initLenis, initAnchors, initNav, onScroll } from '../../shared/js/motion.js';
import { initForm } from '../../shared/js/form.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
initNav($('[data-nav]')); initAnchors(); initForm(); initReveals(); initLenis();

// photo frames wipe in from the bottom edge
const wipes = $$('.d2-wipe');
if (reduced || !('IntersectionObserver' in window)) wipes.forEach((w) => w.classList.add('is-in'));
else {
  const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.querySelector('.d2-wipe').classList.add('is-in'); io.unobserve(e.target); } }, { threshold: 0.2 });
  wipes.forEach((w) => io.observe(w.parentElement)); // the frame itself is clipped away until it wipes in, so watch its figure
}

const hero = $('.d2-hero'), ghost = $('[data-ghost]'), archImg = $('[data-arch]');
const heroHolder = $('[data-chim="hero"]'), figHolder = $('[data-chim="fig"]'), body = $('[data-index]');
const rows = $$('.d2-row'), ids = rows.map((r) => r.dataset.part), names = rows.map((r) => $('.d2-row__name', r).textContent);
const shown = $$('[data-shown]'), hair = $('[data-hair]'), hairLine = $('line', hair), hairDots = $$('circle', hair), dot = $('[data-dot]');
const anchorOf = posterAnchors($('.chim__poster', figHolder));
const wide = () => window.innerWidth >= 1000;
let stage = null, chimney = null, mode = 'hero', active = -2;
const view = { yaw: -24, cy: 0, zoom: 1 };

function caption(i) { shown.forEach((el) => { el.textContent = i >= 0 ? names[i] : el.dataset.default; }); }
const hairOff = () => hair.classList.toggle('is-on', false);

function setActive(i) {
  if (i === active) return;
  active = i;
  rows.forEach((r, k) => r.classList.toggle('is-active', k === i && !!stage));
  caption(i);
  if (!stage || mode !== 'fig') return;
  const id = i >= 0 ? ids[i] : null;
  // the part moves 0.35 units toward the viewer, the camera eases to it, yaw travels from -24 to -8 down the list
  chimney.setActive(id, { lift: 0.35 });
  const to = id ? { yaw: lerp(-24, -8, i / (ids.length - 1)), cy: chimney.partCenter(id).y, zoom: 1.6 }
    : { yaw: i === -1 ? -24 : -8, cy: stage.frameCenter('assembled').y, zoom: 1 };
  window.gsap.to(view, { ...to, duration: 0.8, ease: 'power3.inOut', overwrite: true, onUpdate: applyView });
  if (i < 0) hairOff();
}
function applyView() { if (stage && mode === 'fig') stage.setView({ frame: 'assembled', yaw: view.yaw, pitch: 22, centerY: view.cy, zoom: view.zoom }); }

// a 1px hairline from the active row's right edge to the part, with a small dot on the part
function drawHair() {
  if (!stage || mode !== 'fig' || active < 0 || !wide()) { hairOff(); return; }
  const b = body.getBoundingClientRect(), r = rows[active].getBoundingClientRect(), c = stage.canvas.getBoundingClientRect(), a = stage.project(ids[active]);
  const x1 = r.right - b.left + 12, y1 = r.top + r.height / 2 - b.top, x2 = c.left - b.left + a.x, y2 = c.top - b.top + a.y;
  hairLine.setAttribute('x1', x1.toFixed(1)); hairLine.setAttribute('y1', y1.toFixed(1)); hairLine.setAttribute('x2', x2.toFixed(1)); hairLine.setAttribute('y2', y2.toFixed(1));
  hairDots.forEach((d) => { d.setAttribute('cx', x2.toFixed(1)); d.setAttribute('cy', y2.toFixed(1)); });
  hair.classList.toggle('is-on', true);
}

// which row has its center nearest the middle of the viewport. -1 above the list, -3 below it.
function currentRow() {
  // on small screens the chimney panel covers the top of the viewport, so the middle of what is left is the line
  const mid = wide() ? window.innerHeight / 2 : (figHolder.parentElement.getBoundingClientRect().bottom + window.innerHeight) / 2;
  const first = rows[0].getBoundingClientRect(), last = rows[rows.length - 1].getBoundingClientRect();
  if (first.top > mid) return -1;
  if (last.bottom < mid) return -3;
  let best = 0, bd = Infinity;
  rows.forEach((r, i) => { const q = r.getBoundingClientRect(); const d = Math.abs(q.top + q.height / 2 - mid); if (d < bd) { bd = d; best = i; } });
  return best;
}

function heroProgress() { return clamp(window.scrollY / Math.max(1, hero.offsetHeight)); }
function heroView() {
  chimney.setActive(null, { instant: true });
  stage.setView({ frame: 'assembled', zoom: 1, centerY: null, yaw: -24 + 6 * heroProgress(), pitch: 22 });
}
const wantFig = () => hero.getBoundingClientRect().bottom < window.innerHeight * 0.45;
function setMode(m) {
  if (m === mode || !stage) return;
  mode = m;
  if (m === 'fig') {
    view.yaw = -24; view.cy = stage.frameCenter('assembled').y; view.zoom = 1;
    moveStage(stage, figHolder, () => { applyView(); active = -2; });
  } else {
    hairOff(); rows.forEach((r) => r.classList.toggle('is-active', false)); active = -2; caption(-1);
    moveStage(stage, heroHolder, heroView);
  }
}

// ---------- scroll ----------
onScroll(() => {
  if (!reduced) {
    // hero parallax: the ghost word slides left, the arch photo drifts down, the chimney turns toward you
    const p = heroProgress();
    if (p < 1) {
      ghost.style.transform = `translate3d(${(-6 * p).toFixed(2)}%,0,0)`;
      if (archImg) archImg.style.transform = `translate3d(0,${(40 * p).toFixed(1)}px,0)`;
      if (stage && mode === 'hero') stage.setView({ yaw: -24 + 6 * p });
    }
  }
  if (!stage) return;
  setMode(wantFig() ? 'fig' : 'hero');
  if (mode === 'fig') { setActive(currentRow()); drawHair(); }
});

if (!use3D) {
  // poster mode: a normal list. Hover or focus marks the part with a dot on the poster.
  const mark = (i) => {
    const a = i >= 0 && anchorOf(ids[i]);
    dot.classList.toggle('is-on', !!a);
    if (a) dot.style.transform = `translate(${a.x.toFixed(1)}px,${a.y.toFixed(1)}px)`;
    caption(i);
  };
  rows.forEach((r, i) => {
    r.addEventListener('pointerenter', () => mark(i)); r.addEventListener('focus', () => mark(i));
    r.addEventListener('pointerleave', () => mark(-1)); r.addEventListener('blur', () => mark(-1));
  });
} else {
  mountStage(heroHolder, { style: 'real', yaw: -24, pitch: 22, accent: '#B3362B', dim: '#FBF8F3', presence: 0.7 }).then((s) => {
    if (!s) return;
    stage = s; chimney = s.chimney;
    stage.onRender(drawHair);
    // keyboard focus on a row activates its part
    rows.forEach((r, i) => r.addEventListener('focus', () => { if (mode === 'fig' && r.matches(':focus-visible')) setActive(i); }));
    window.addEventListener('resize', () => { applyView(); drawHair(); });
    setMode(wantFig() ? 'fig' : 'hero');
    if (mode === 'hero') heroView(); else setActive(currentRow());
  });
}
