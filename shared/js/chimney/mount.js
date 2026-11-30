// shared/js/chimney/mount.js
// Poster first. The 3D chimney loads after first paint, on first use of the page, and only when it should.
// No WebGL, reduced motion or Save-Data: the poster stays and Three.js is never fetched.
const html = document.documentElement;

export const env = {
  reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  saveData: !!(navigator.connection && navigator.connection.saveData),
  small: window.matchMedia('(max-width: 767px)').matches,
  webgl: (() => {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return false;
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); // hand the probe context back
      return true;
    } catch (e) { return false; }
  })(),
};
export const use3D = env.webgl && !env.reduced && !env.saveData;
html.classList.add(use3D ? 'is-3d' : 'no-3d');
if (env.reduced) html.classList.add('is-reduced');

export const idle = (timeout = 1200) => new Promise((ok) => {
  if ('requestIdleCallback' in window) window.requestIdleCallback(() => ok(), { timeout }); else setTimeout(ok, Math.min(timeout, 300));
});

// The first sign that someone is using the page (pointer, touch, key, scroll), or a few quiet seconds after load.
// The poster carries the first paint. The 3D build waits for this, so it never competes with the page loading.
const firstUse = (quiet = 4000) => new Promise((ok) => {
  const events = ['pointermove', 'pointerdown', 'touchstart', 'keydown', 'wheel', 'scroll'];
  let done = false;
  const go = () => { if (done) return; done = true; for (const ev of events) window.removeEventListener(ev, go, true); ok(); };
  for (const ev of events) window.addEventListener(ev, go, { passive: true, capture: true });
  const arm = () => setTimeout(go, quiet);
  if (document.readyState === 'complete') arm(); else window.addEventListener('load', arm, { once: true });
});

// Create the page's one stage inside a holder (.chim with a .chim__poster and a .chim__canvas).
// Resolves to the stage, or null when the page stays on posters.
export async function mountStage(holder, opts) {
  if (!use3D || !holder) return null;
  await firstUse();
  await idle(1200);
  try {
    const { createStage } = await import('./stage.js');
    let canvas = holder.querySelector('.chim__canvas');
    if (!canvas) { canvas = document.createElement('canvas'); canvas.className = 'chim__canvas'; canvas.setAttribute('aria-hidden', 'true'); holder.appendChild(canvas); }
    const stage = createStage(canvas, opts);
    stage.holder = holder;
    window.__tht = { stage }; // handle for tools/qa.mjs (pause the loop, read state). Not used by the pages.
    await stage.ready;
    holder.classList.add('is-live');
    return stage;
  } catch (err) {
    console.warn('3D chimney unavailable, staying on the poster.', err);
    html.classList.remove('is-3d'); html.classList.add('no-3d');
    return null;
  }
}

// Move the one canvas to another holder. The holder it leaves falls back to its poster.
// prep() runs after the resize and before the first frame in the new holder, so the view can be set first.
export function moveStage(stage, holder, prep) {
  if (!stage || stage.holder === holder) return;
  if (stage.holder) stage.holder.classList.remove('is-live');
  holder.appendChild(stage.canvas);
  stage.holder = holder;
  stage.resize();
  if (prep) prep();
  stage.chimney.settle();
  stage.renderNow();
  holder.classList.add('is-live');
}

// Anchor positions on a static poster <img data-anchors>, in pixels from the image box's top left
// (object-fit: contain math). Used when the page stays on posters, so labels still land on the parts.
export function posterAnchors(img) {
  const data = JSON.parse(img.dataset.anchors || '{}');
  const iw = Number(img.getAttribute('width')), ih = Number(img.getAttribute('height'));
  return (id) => {
    const r = img.getBoundingClientRect(); if (!data[id] || !r.width) return null;
    const s = Math.min(r.width / iw, r.height / ih), w = iw * s, h = ih * s;
    return { x: (r.width - w) / 2 + data[id][0] * w, y: (r.height - h) / 2 + data[id][1] * h, left: r.left, top: r.top };
  };
}
