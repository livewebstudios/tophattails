// Demo 3 THE INSPECTION, home. A camera inspection: a scan line travels down a line-drawn chimney as you scroll.
import { use3D, mountStage } from '../../shared/js/chimney/mount.js';
import { reduced, finePointer, isSmall, clamp, lerp, seg, initReveals, initLenis, initAnchors, initNav, scrollToY } from '../../shared/js/motion.js';
import { initForm } from '../../shared/js/form.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
initNav($('[data-nav]')); initAnchors(); initForm(); initReveals(); initLenis();

// tiles: the line drawing cross-fades into the photo as the tile enters the viewport
const tiles = $$('[data-tile]');
if (!('IntersectionObserver' in window)) tiles.forEach((t) => t.classList.add('is-in'));
else {
  const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }, { threshold: 0.45 });
  tiles.forEach((t) => io.observe(t));
}

// symptom cards tilt toward the pointer, up to 6 degrees
if (finePointer && !reduced) {
  $$('[data-tilt]').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--ry', (((e.clientX - r.left) / r.width - 0.5) * 12).toFixed(2) + 'deg');
      card.style.setProperty('--rx', (((e.clientY - r.top) / r.height - 0.5) * -12).toFixed(2) + 'deg');
    });
    card.addEventListener('pointerleave', () => { card.style.setProperty('--rx', '0deg'); card.style.setProperty('--ry', '0deg'); });
  });
}

const pin = $('[data-pin]'), hero = $('[data-hero]'), run = $('[data-run]'), stageEl = $('[data-stage]'), scan = $('[data-scan]');
const reads = $$('.d3-read'), ids = reads.map((r) => r.dataset.part), chips = $$('[data-pick]');
const openOnly = (i) => reads.forEach((r, k) => r.classList.toggle('is-open', k === i));

if (!use3D) {
  // poster mode: nine hotspots sit on the drawing (placed by anchors.css). On touch, the first tap opens the readout.
  reads.forEach((r, i) => r.addEventListener('click', (e) => {
    if (finePointer || r.classList.contains('is-open')) return;
    e.preventDefault(); openOnly(i);
  }));
} else {
  window.gsap.registerPlugin(window.ScrollTrigger);
  const Y_TOP = 9.6, Y_BOT = -0.3, P0 = 0.03, P1 = 0.9, P_END = 0.945;
  const state = { p: 0 };
  const view = { yaw: 35, pitch: 62, sway: 0 };
  let stage = null, chimney = null, anchorY = {}, scanY = Y_TOP, done = false, pulse = 0;

  // the pinned element and the element that defines its travel: the whole panel on desktop, the drawing on phones
  const pinned = () => (isSmall() || window.innerWidth < 1000 ? [run, stageEl] : [pin, hero]);
  const stickTop = () => parseFloat(getComputedStyle(pinned()[1]).top) || 0;
  const range = () => {
    const [outer, inner] = pinned(); const top = outer.getBoundingClientRect().top + window.scrollY - stickTop();
    return [top, top + outer.offsetHeight - inner.offsetHeight];
  };

  function apply() {
    const p = state.p;
    scanY = lerp(Y_TOP, Y_BOT, seg(p, P0, P1));
    done = p >= P_END;
    let last = -1;
    ids.forEach((id, i) => { const crossed = stage ? scanY <= anchorY[id] : false; reads[i].classList.toggle('is-lit', crossed); if (crossed) last = i; });
    openOnly(done ? -1 : last);
    scan.classList.toggle('is-on', !!stage && p > P0 * 0.5 && !done);
    // at rest every cut face shows the accent, like the poster. As the scan starts they fade back, and the line relights them.
    if (stage) { chimney.setScanY(p <= 0.001 ? null : scanY, 1 - seg(p, 0, P0) * 0.82); stage.requestRender(); }
  }
  // scroll progress through the pin drives the scan. GSAP ScrollTrigger scrubs it. Rebuilt when the layout switches.
  let tween = null;
  const build = () => {
    if (tween) { tween.scrollTrigger.kill(); tween.kill(); }
    state.p = 0;
    tween = window.gsap.to(state, { p: 1, ease: 'none', onUpdate: apply, scrollTrigger: {
      trigger: pinned()[0], start: () => `top ${stickTop()}px`, end: () => `bottom ${stickTop() + pinned()[1].offsetHeight}px`, scrub: 0.6, invalidateOnRefresh: true } });
  };
  build();
  window.matchMedia('(min-width: 1000px)').addEventListener('change', build);

  // scroll the page to the point where the scan line reaches a part
  const goTo = (id) => {
    const [a, b] = range(); const s = (Y_TOP - (anchorY[id] - 0.2)) / (Y_TOP - Y_BOT);
    scrollToY(a + (P0 + s * (P1 - P0)) * (b - a));
  };
  const flash = (id) => {
    clearTimeout(pulse); chimney.setActive(id); stage.requestRender();
    pulse = setTimeout(() => { chimney.setActive(null); stage.requestRender(); }, 1500);
  };

  // symptom chips: the scan line travels to that part, the part pulses, its readout shows
  chips.forEach((c) => c.addEventListener('click', (e) => {
    if (!stage) return; // not live yet: the chip is still a plain link to Services
    e.preventDefault();
    chips.forEach((k) => k.classList.toggle('is-active', k === c));
    goTo(c.dataset.pick); setTimeout(() => flash(c.dataset.pick), 650);
  }));

  mountStage($('[data-chim="hero"]'), { style: 'line', yaw: 24, pitch: 22, line: '#BFE3FF', fill: '#0C2136', accent: '#F26A21', lineWidth: 2.2 }).then((s) => {
    if (!s) return;
    stage = s; chimney = s.chimney;
    for (const id of ids) anchorY[id] = chimney.anchorWorld(id).y;
    // opening view: the camera starts aerial, looking down on the cap and roof, and settles over 1.6s
    stage.setView({ yaw: view.yaw, pitch: view.pitch });
    window.gsap.to(view, { yaw: 24, pitch: 22, sway: 1, duration: 1.6, ease: 'power3.inOut' });
    // the drawing sways the whole time: yaw plus or minus 10 degrees on a 16 second sine
    stage.onFrame((dt, t) => { stage.setView({ yaw: view.yaw + Math.sin(t * Math.PI * 2 / 16) * 10 * view.sway, pitch: view.pitch }); return true; });
    // after every frame: the dots, the readouts and the scan line follow the drawing
    stage.onRender(() => {
      reads.forEach((r, i) => { const a = stage.project(ids[i]); r.style.setProperty('--x', a.x.toFixed(1) + 'px'); r.style.setProperty('--y', a.y.toFixed(1) + 'px'); });
      scan.style.transform = `translate3d(0,${stage.projectPoint(0, scanY, 0.8).y.toFixed(1)}px,0)`;
    });
    // keyboard focus on a readout activates its part. If the scan has not reached it yet, go there.
    reads.forEach((r, i) => {
      r.addEventListener('focus', () => { if (!r.matches(':focus-visible')) return; if (!r.classList.contains('is-lit')) goTo(ids[i]); chimney.setActive(ids[i]); stage.requestRender(); });
      r.addEventListener('blur', () => { chimney.setActive(null); stage.requestRender(); });
      r.addEventListener('pointerenter', () => { if (r.classList.contains('is-lit')) { chimney.setActive(ids[i]); stage.requestRender(); } });
      r.addEventListener('pointerleave', () => { chimney.setActive(null); stage.requestRender(); });
      // touch: a lit dot opens its readout first, the readout link goes to Services
      r.addEventListener('click', (e) => { if (!finePointer && !r.classList.contains('is-open')) { e.preventDefault(); openOnly(i); } });
    });
    apply();
  });
}
