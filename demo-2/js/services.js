// Demo 2 TOP TO BOTTOM, services. Nine chapters with illustration plates. No WebGL on this page:
// the plates are pre-rendered images.
import { reduced, clamp, initReveals, initLenis, initAnchors, initNav, onScroll } from '../../shared/js/motion.js';
import { initForm } from '../../shared/js/form.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
initNav($('[data-nav]')); initAnchors(); initForm(); initReveals(); initLenis();

const chapters = $$('.d2-ch'), toc = $$('[data-toc]'), plates = $$('[data-plate]');
let active = -2;

function current() {
  const mid = window.innerHeight * 0.45;
  let best = -1;
  chapters.forEach((c, i) => { if (c.getBoundingClientRect().top <= mid) best = i; });
  if (best >= 0 && chapters[chapters.length - 1].getBoundingClientRect().bottom < 0) best = -1;
  return best;
}

onScroll(() => {
  const i = current();
  if (i !== active) {
    active = i;
    toc.forEach((a, k) => { a.classList.toggle('is-active', k === i); if (k === i) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  }
  // plates drift as they cross the viewport, from 40px low to 40px high
  if (!reduced) {
    const vh = window.innerHeight;
    for (const p of plates) {
      const r = p.parentElement.getBoundingClientRect();
      if (r.bottom < -100 || r.top > vh + 100) continue;
      const t = clamp((vh - r.top) / (vh + r.height));
      p.style.transform = `translate3d(0,${(40 - 80 * t).toFixed(1)}px,0)`;
    }
  }
});

// arriving on a hash draws a brick rule under that chapter's numeral
function arrive(id) {
  const ch = chapters.find((c) => c.id === id); if (!ch) return;
  chapters.forEach((c) => c.classList.toggle('is-arrived', false));
  requestAnimationFrame(() => requestAnimationFrame(() => ch.classList.toggle('is-arrived', true)));
}
window.addEventListener('tht:anchor', (e) => arrive(e.detail.id));
window.addEventListener('hashchange', () => arrive(location.hash.slice(1)));
if (location.hash) arrive(location.hash.slice(1));
