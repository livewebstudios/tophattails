// shared/js/chimney/stage.js
// One WebGL canvas, one orthographic camera, one chimney. Renders on demand.
//
//   createStage(canvas, { style, yaw, pitch, dprCap, shadows, accent, line, fill, lineWidth, dim, frame, pad })
//   returns { chimney, setView, getView, fitSpan, frameCenter, setBounds, project, projectPoint, pick,
//             requestRender, renderNow, onFrame, onRender, resize, start, stop, ready, dispose }
import * as THREE from '../../../vendor/three/three.module.min.js';
import { RoomEnvironment } from '../../../vendor/three/addons/environments/RoomEnvironment.js';
import { buildChimney } from './chimney.js';

const RAD = Math.PI / 180;

export function createStage(canvas, opts = {}) {
  const style = opts.style || 'real';
  const real = style === 'real';
  const small = window.matchMedia('(max-width: 767px)').matches;
  const dprCap = opts.dprCap || (small ? 1.5 : 1.75);
  const shadows = opts.shadows ?? (real && !small);
  const pad = opts.pad ?? 0.06;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserve });
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = shadows; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = real ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const chimney = buildChimney({ style, accent: opts.accent, line: opts.line, fill: opts.fill, lineWidth: opts.lineWidth, dim: opts.dim, presence: opts.presence });
  scene.add(chimney.root);

  if (real) {
    // metal renders black without an environment map
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8078, 0.55));
    const key = new THREE.DirectionalLight(0xfff1dc, 2.2); key.position.set(-6, 14, 9); key.castShadow = shadows;
    key.shadow.mapSize.set(2048, 2048); const sc = key.shadow.camera; sc.left = -8; sc.right = 8; sc.top = 22; sc.bottom = -4; sc.near = 1; sc.far = 50; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xbfd6ff, 0.7); rim.position.set(8, 6, -4); scene.add(rim);
  }

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const bounds = { assembled: chimney.bounds.assembled, exploded: chimney.bounds.exploded };
  const refYaw = (opts.fitYaw ?? opts.yaw ?? 26), refPitch = (opts.fitPitch ?? opts.pitch ?? 22);
  const view = { yaw: opts.yaw ?? 26, pitch: opts.pitch ?? 22, frame: opts.frame || 'assembled', zoom: 1, span: null, centerY: null, shiftX: 0, shiftY: 0 };
  let cssW = 1, cssH = 1;
  const v3 = new THREE.Vector3(), dir = new THREE.Vector3(), target = new THREE.Vector3();
  const extCache = new Map();

  const dirOf = (yaw, pitch, out) => out.set(Math.sin(yaw * RAD) * Math.cos(pitch * RAD), Math.sin(pitch * RAD), Math.cos(yaw * RAD) * Math.cos(pitch * RAD));
  // projected width and height of a frame's box, seen from the reference angle (cached so zoom does not breathe while yaw travels)
  function extents(frame) {
    if (extCache.has(frame)) return extCache.get(frame);
    const bb = bounds[frame]; const c = bb.getCenter(new THREE.Vector3());
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    cam.position.copy(c).addScaledVector(dirOf(refYaw, refPitch, new THREE.Vector3()), 60); cam.lookAt(c); cam.updateMatrixWorld(true);
    const inv = cam.matrixWorldInverse; let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
      const p = new THREE.Vector3(x, y, z).applyMatrix4(inv); minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    const e = { w: (maxX - minX) * (1 + pad * 2), h: (maxY - minY) * (1 + pad * 2), center: c };
    extCache.set(frame, e); return e;
  }
  // world units visible top to bottom when the whole frame fits the canvas
  function fitSpan(frame = view.frame) { const e = extents(frame); return Math.max(e.h, e.w / (cssW / cssH)); }
  function frameCenter(frame = view.frame) { return extents(frame).center; }
  function fitAspect(frame = view.frame) { const e = extents(frame); return e.w / e.h; }
  function setBounds(name, box) { bounds[name] = box; extCache.delete(name); }

  function applyView() {
    const e = extents(view.frame);
    const span = view.span ?? (fitSpan(view.frame) / (view.zoom || 1));
    target.set(e.center.x, view.centerY ?? e.center.y, e.center.z);
    dirOf(view.yaw, view.pitch, dir);
    camera.position.copy(target).addScaledVector(dir, 60); camera.up.set(0, 1, 0); camera.lookAt(target);
    const hh = span / 2, hw = hh * (cssW / cssH), sx = -view.shiftX * 2 * hw, sy = view.shiftY * 2 * hh;
    camera.left = -hw + sx; camera.right = hw + sx; camera.top = hh + sy; camera.bottom = -hh + sy;
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    chimney.setLiftDir(Math.sin(view.yaw * RAD), 0, Math.cos(view.yaw * RAD));
  }
  function setView(v) { Object.assign(view, v); applyView(); requestRender(); }
  const getView = () => ({ ...view });

  // ---------- render loop: on demand, plus a live loop only while something asks for it ----------
  const tickers = new Set(), afterRender = new Set();
  // Exactly one frame is ever queued. A ticker or an after-render callback that asks for a render while a frame is
  // running only marks the scene dirty: the end of the frame decides whether another frame is needed. (Queuing from
  // inside the frame as well doubled the queued frames every frame and froze the page within a second.)
  let raf = 0, running = true, dirty = true, last = 0, frames = 0, inFrame = false, readyOk;
  const ready = new Promise((ok) => { readyOk = ok; });
  function renderNow() { renderer.render(scene, camera); frames++; for (const fn of afterRender) fn(); if (frames === 1) readyOk(); }
  function frame(t) {
    raf = 0; inFrame = true;
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016; last = t;
    let alive = false;
    try {
      for (const fn of tickers) if (fn(dt, t / 1000) === true) alive = true;
      if (chimney.update(dt)) alive = true;
      if (dirty || alive) { dirty = false; renderNow(); }
    } finally { inFrame = false; }
    if ((alive || dirty) && running && !raf) raf = requestAnimationFrame(frame);
    else if (!alive) last = 0;
  }
  function requestRender() { dirty = true; if (running && !raf && !inFrame) raf = requestAnimationFrame(frame); }
  const onFrame = (fn) => { tickers.add(fn); requestRender(); return () => tickers.delete(fn); };
  const onRender = (fn) => { afterRender.add(fn); return () => afterRender.delete(fn); };
  let held = false;
  function start() { if (!running && !held) { running = true; requestRender(); } }
  // hold(true) parks the loop until hold(false), whatever the visibility observer says. Used by tools/qa.mjs.
  function hold(v) { held = !!v; if (held) stop(); else start(); }
  function stop() { running = false; if (raf) { cancelAnimationFrame(raf); raf = 0; last = 0; } }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    cssW = w; cssH = h;
    renderer.setPixelRatio(opts.pixelRatio || Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.setSize(w, h, false);
    chimney.setResolution(w, h); // LineMaterial needs this on every resize
    applyView(); requestRender();
  }
  const ro = 'ResizeObserver' in window ? new ResizeObserver(() => resize()) : null;
  if (ro) ro.observe(canvas);
  // stop rendering while the canvas is off screen
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { for (const e of es) (e.isIntersecting ? start() : stop()); }) : null;
  if (io) io.observe(canvas);

  // ---------- projection and picking ----------
  function projectPoint(x, y, z) {
    v3.set(x, y, z).project(camera);
    return { x: (v3.x + 1) / 2 * cssW, y: (1 - v3.y) / 2 * cssH, behind: v3.z < -1 || v3.z > 1 };
  }
  function project(id) { chimney.anchorWorld(id, v3); return projectPoint(v3.x, v3.y, v3.z); }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null;
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -(((clientY - r.top) / r.height) * 2 - 1));
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(chimney.pickables, false)[0];
    return hit ? chimney.linkIdOf(hit.object) : null;
  }

  function dispose() { stop(); if (ro) ro.disconnect(); if (io) io.disconnect(); chimney.dispose(); renderer.dispose(); }

  resize();
  if (cssW === 1 && cssH === 1) applyView();
  requestRender();
  return { chimney, canvas, renderer, camera, setView, getView, fitSpan, fitAspect, frameCenter, setBounds, project, projectPoint, pick,
    requestRender, renderNow, onFrame, onRender, resize, start, stop, hold, ready, dispose };
}
