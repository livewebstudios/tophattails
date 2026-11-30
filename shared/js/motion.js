// shared/js/motion.js
// Small motion helpers shared by all three demos: reduced-motion flag, entrances, smooth scroll, anchors, nav state.
export const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
export const isSmall = () => window.matchMedia('(max-width: 767px)').matches;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const easeOut2 = (t) => 1 - (1 - t) * (1 - t);                                  // power2.out
export const easeInOut3 = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // power3.inOut
export const seg = (p, a, b) => clamp((p - a) / (b - a));

// Entrances: elements with .reveal rise and fade once. Children of [data-stagger] get a stagger index.
export function initReveals(root = document) {
  const els = [...root.querySelectorAll('.reveal')];
  root.querySelectorAll('[data-stagger]').forEach((g) => { [...g.querySelectorAll('.reveal')].forEach((el, i) => el.style.setProperty('--i', i)); });
  if (reduced || !('IntersectionObserver' in window)) { els.forEach((el) => el.classList.add('is-in')); return; }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  els.forEach((el) => io.observe(el));
}

// Lenis smooth scroll: desktop pointers only. Touch devices keep native scrolling so pins and sticky stay solid on iOS.
let lenis = null;
export function initLenis() {
  if (reduced || !finePointer || !window.Lenis) return null;
  lenis = new window.Lenis({ lerp: 0.12, smoothWheel: true });
  if (window.gsap && window.ScrollTrigger) {
    lenis.on('scroll', window.ScrollTrigger.update);
    window.gsap.ticker.add((t) => lenis.raf(t * 1000));
    window.gsap.ticker.lagSmoothing(0);
  } else {
    const loop = (t) => { lenis.raf(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  return lenis;
}

export function navOffset() {
  // read the same offset the browser uses for hash jumps (html scroll-padding-top)
  const v = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
  return Number.isFinite(v) ? v : 96;
}
export function scrollToY(y, instant) {
  const top = Math.max(0, y);
  if (lenis) lenis.scrollTo(top, { immediate: !!instant || reduced, duration: 0.9 });
  else window.scrollTo({ top, behavior: instant || reduced ? 'auto' : 'smooth' });
}
export function scrollToEl(el, instant) {
  scrollToY(el.getBoundingClientRect().top + window.scrollY - navOffset(), instant);
}

// In-page links scroll smoothly and move focus to the target.
export function initAnchors() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || a.getAttribute('href').length < 2) return;
    const target = document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1)));
    if (!target) return;
    e.preventDefault();
    scrollToEl(target);
    if (!a.hasAttribute('data-no-hash')) history.replaceState(null, '', a.getAttribute('href'));
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    window.dispatchEvent(new CustomEvent('tht:anchor', { detail: { id: target.id } }));
  });
}

// Keeps --nav-h in step with the sticky header, and flags the header once the page has scrolled.
export function initNav(header) {
  if (!header) return;
  const set = () => document.documentElement.style.setProperty('--nav-h', header.offsetHeight + 'px');
  set();
  if ('ResizeObserver' in window) new ResizeObserver(set).observe(header);
  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
  onScroll(); window.addEventListener('scroll', onScroll, { passive: true });
}

// Scroll progress of an element: 0 when its top hits the top of the viewport (minus offset), 1 when its bottom leaves.
export function pinProgress(el, offsetTop = 0) {
  const r = el.getBoundingClientRect(); const total = r.height - (window.innerHeight - offsetTop);
  return total <= 0 ? 0 : clamp((offsetTop - r.top) / total);
}

// rAF-throttled scroll and resize listener.
export function onScroll(fn) {
  let queued = false;
  const run = () => { queued = false; fn(); };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  window.addEventListener('scroll', ask, { passive: true }); window.addEventListener('resize', ask);
  ask();
  return ask;
}

// The part whose element center is nearest the middle of the viewport, or null when none is in range.
export function nearestToCenter(els) {
  const mid = window.innerHeight / 2; let best = null, bd = Infinity;
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) continue;
    if (r.top <= mid && r.bottom >= mid) return el;
    const d = Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid)); if (d < bd) { bd = d; best = el; }
  }
  return best;
}
