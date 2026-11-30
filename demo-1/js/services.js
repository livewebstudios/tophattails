// Demo 1 BREAKAWAY, services. A live chimney rides in the rail and follows the section you are reading.
import { use3D, mountStage, posterAnchors } from '../../shared/js/chimney/mount.js';
import { reduced, initReveals, initLenis, initAnchors, initNav, onScroll } from '../../shared/js/motion.js';
import { initForm } from '../../shared/js/form.js';
import { initMenu } from './nav.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
initNav($('[data-nav]')); initMenu(); initAnchors(); initForm(); initReveals(); initLenis();

const secs = $$('.d1-sec'), ids = secs.map((s) => s.dataset.part);
const chips = $$('[data-chip]'), holder = $('[data-chim="rail"]'), dot = $('[data-dot]'), poster = $('.chim__poster', holder);
const anchorOf = posterAnchors(poster);
let stage = null, chimney = null, active = -2, pending = null;
const view = { yaw: 26, cy: 0, zoom: 1 };

function show(i, pulse) {
  if (i === active && !pulse) return;
  active = i;
  chips.forEach((c, k) => { c.classList.toggle('is-active', k === i); if (k === i) c.setAttribute('aria-current', 'true'); else c.removeAttribute('aria-current'); });
  if (i >= 0 && chips[i].scrollIntoView && chips[i].parentElement.parentElement.scrollWidth > chips[i].parentElement.parentElement.clientWidth) {
    const strip = chips[i].parentElement.parentElement; strip.scrollTo({ left: chips[i].parentElement.offsetLeft - strip.clientWidth / 2 + chips[i].offsetWidth / 2, behavior: reduced ? 'auto' : 'smooth' });
  }
  const id = i >= 0 ? ids[i] : null;
  if (!stage) {
    // poster mode: a dot marks the part
    const a = id && anchorOf(id);
    dot.classList.toggle('is-on', !!a);
    if (a) dot.style.transform = `translate(${a.x.toFixed(1)}px,${a.y.toFixed(1)}px)`;
    if (pulse) pending = i;
    return;
  }
  // the part lifts 0.35 units toward the viewer, the camera recenters on it, yaw turns 6 degrees per section
  chimney.setActive(id, { lift: pulse ? 0.8 : 0.35 });
  if (pulse) setTimeout(() => { if (active === i) chimney.setActive(id, { lift: 0.35 }); stage.requestRender(); }, 420);
  const to = id ? { yaw: 26 - 6 * i, cy: chimney.partCenter(id).y, zoom: 1.3 } : { yaw: 26, cy: stage.frameCenter('assembled').y, zoom: 1 };
  window.gsap.to(view, { ...to, duration: 0.8, ease: 'power3.inOut', overwrite: true, onUpdate: () => stage.setView({ yaw: view.yaw, centerY: view.cy, zoom: view.zoom }) });
}

function current() {
  const mid = window.innerHeight * 0.5;
  const first = secs[0].getBoundingClientRect(), last = secs[secs.length - 1].getBoundingClientRect();
  if (first.top > mid || last.bottom < mid) return -1;
  let best = 0, bd = Infinity;
  secs.forEach((s, i) => { const r = s.getBoundingClientRect(); const d = r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid)); if (d < bd) { bd = d; best = i; } });
  return best;
}
function arrive(hash) {
  const i = secs.findIndex((s) => s.id === hash); if (i < 0) return;
  secs.forEach((s) => s.classList.remove('is-arrived'));
  requestAnimationFrame(() => secs[i].classList.add('is-arrived'));
  show(i, true);
}

onScroll(() => show(current()));
window.addEventListener('resize', () => { const i = active; active = -2; show(i); });
window.addEventListener('tht:anchor', (e) => arrive(e.detail.id));
window.addEventListener('hashchange', () => arrive(location.hash.slice(1)));
if (location.hash) window.addEventListener('load', () => arrive(location.hash.slice(1)));

if (use3D) {
  mountStage(holder, { style: 'real', yaw: 26, pitch: 22, accent: '#F26A21', dim: '#15171A' }).then((s) => {
    if (!s) return;
    stage = s; chimney = s.chimney; view.cy = stage.frameCenter('assembled').y;
    const i = active, p = pending; active = -2; pending = null;
    show(p !== null ? p : i, p !== null);
  });
}
