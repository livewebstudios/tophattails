// Demo 3 THE INSPECTION, services. Nine service cards and a small blueprint chimney that highlights
// the part for the card in view (desktop only).
import { use3D, mountStage, posterAnchors } from '../../shared/js/chimney/mount.js';
import { initReveals, initLenis, initAnchors, initNav, onScroll } from '../../shared/js/motion.js';
import { initForm } from '../../shared/js/form.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
initNav($('[data-nav]')); initAnchors(); initForm(); initReveals(); initLenis();

const cards = $$('.d3-scard'), ids = cards.map((c) => c.dataset.part), chips = $$('[data-find]');
const holder = $('[data-chim="mini"]'), dot = $('[data-dot]'), miniName = $('[data-mini-name]');
const anchorOf = posterAnchors($('.chim__poster', holder));
const showsMini = () => window.innerWidth >= 1100;
let stage = null, active = -2, timer = 0;

function show(i) {
  if (i === active) return;
  active = i;
  chips.forEach((c, k) => c.classList.toggle('is-active', k === i));
  miniName.textContent = i >= 0 ? $('h2', cards[i]).textContent : '';
  const id = i >= 0 ? ids[i] : null;
  if (stage) { stage.chimney.setActive(id); stage.requestRender(); return; }
  const a = id && showsMini() && anchorOf(id);
  dot.classList.toggle('is-on', !!a);
  if (a) dot.style.transform = `translate(${a.x.toFixed(1)}px,${a.y.toFixed(1)}px)`;
}
function current() {
  const mid = window.innerHeight * 0.5;
  if (cards[0].getBoundingClientRect().top > mid || cards[cards.length - 1].getBoundingClientRect().bottom < mid) return -1;
  let best = 0, bd = Infinity;
  cards.forEach((c, i) => { const r = c.getBoundingClientRect(); const d = r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid)); if (d < bd) { bd = d; best = i; } });
  return best;
}
// arriving on a hash gives that card a 2px ember border for 2 seconds
function arrive(id) {
  const card = cards.find((c) => c.id === id); if (!card) return;
  cards.forEach((c) => c.classList.toggle('is-arrived', c === card));
  clearTimeout(timer); timer = setTimeout(() => card.classList.toggle('is-arrived', false), 2000);
}
onScroll(() => show(current()));
window.addEventListener('tht:anchor', (e) => arrive(e.detail.id));
window.addEventListener('hashchange', () => arrive(location.hash.slice(1)));
if (location.hash) arrive(location.hash.slice(1));

// one small live drawing, and only where it is shown
if (use3D && showsMini()) {
  mountStage(holder, { style: 'line', yaw: 24, pitch: 22, line: '#BFE3FF', fill: '#0C2136', accent: '#F26A21', lineWidth: 1.6 }).then((s) => {
    if (!s) return;
    stage = s; const i = active; active = -2; show(i);
  });
}
