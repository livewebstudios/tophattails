// tools/cdp.mjs: a very small Chrome DevTools Protocol client. No dependencies (Node 22+ for the built-in WebSocket).
// Headless Chrome needs the SwiftShader flags below to draw WebGL.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CANDIDATES = [
  process.env.CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].filter(Boolean);

// webgl: true draws WebGL in software (SwiftShader, works anywhere), 'gpu' uses the machine's real GPU, false turns 3D off.
export async function launch({ webgl = true, args = [] } = {}) {
  const exe = CANDIDATES.find((p) => fs.existsSync(p));
  if (!exe) throw new Error('Chrome not found. Set the CHROME environment variable to its path.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tht-chrome-'));
  const gl = webgl === 'gpu' ? ['--ignore-gpu-blocklist', '--enable-webgl', '--enable-gpu-rasterization']
    : webgl ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] : ['--disable-gpu', '--disable-3d-apis'];
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', ...gl, ...args, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((ok, no) => {
    let buf = '';
    proc.stderr.on('data', (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) ok(m[1]); });
    proc.on('exit', () => no(new Error('Chrome exited before it was ready')));
    setTimeout(() => no(new Error('Chrome did not start in time')), 30000);
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((ok, no) => { ws.addEventListener('open', ok); ws.addEventListener('error', no); });
  let seq = 0; const pending = new Map(); const listeners = new Set();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); if (p) (m.error ? p.no(new Error(m.error.message)) : p.ok(m.result)); }
    else for (const l of listeners) l(m);
  });
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++seq; pending.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId })); });

  async function newPage({ width = 1440, height = 900, dpr = 1, mobile = false, reducedMotion = false } = {}) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const s = (method, params) => send(method, params, sessionId);
    const errors = []; const waiters = [];
    listeners.add((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === 'Runtime.exceptionThrown') errors.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push('log: ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
      for (const w of [...waiters]) if (w.method === m.method) { waiters.splice(waiters.indexOf(w), 1); w.ok(m.params); }
    });
    const waitFor = (method, ms = 30000) => new Promise((ok, no) => { const w = { method, ok }; waiters.push(w); setTimeout(() => no(new Error('timeout waiting for ' + method)), ms); });
    await s('Page.enable'); await s('Runtime.enable'); await s('Log.enable');
    const setViewport = (w, h, d = dpr, mob = mobile) => s('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: d, mobile: mob });
    await setViewport(width, height);
    if (mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true });
    if (reducedMotion) await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const evaluate = async (expression) => {
      const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    return {
      errors, evaluate, setViewport, send: s,
      async goto(url) { const loaded = waitFor('Page.loadEventFired'); await s('Page.navigate', { url }); await loaded; },
      wait: (ms) => new Promise((ok) => setTimeout(ok, ms)),
      async waitUntil(expression, ms = 60000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await evaluate(expression)) return true; await new Promise((ok) => setTimeout(ok, 150)); } throw new Error('timeout: ' + expression); },
      async screenshot(file, { fullPage = false, quality = 82 } = {}) {
        const params = { format: file.endsWith('.png') ? 'png' : 'jpeg', quality };
        if (fullPage) { const { cssContentSize: c } = await s('Page.getLayoutMetrics'); params.captureBeyondViewport = true; params.clip = { x: 0, y: 0, width: c.width, height: Math.min(c.height, 16000), scale: 1 }; }
        const { data } = await s('Page.captureScreenshot', params);
        fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(data, 'base64'));
      },
      close: () => send('Target.closeTarget', { targetId }),
    };
  }
  async function close() { try { await send('Browser.close'); } catch (e) { /* already gone */ } proc.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* temp dir cleanup is best effort */ } }
  return { newPage, close };
}
