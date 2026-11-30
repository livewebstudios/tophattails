#!/usr/bin/env node
// tools/shot.mjs: one screenshot of one local page. Starts its own server and a headless Chrome.
// Usage: node tools/shot.mjs <path> <out.jpg> [--w 1440] [--h 900] [--y 0|<px>|<fraction 0..1 of scroll height>] [--full] [--reduced] [--nogl] [--mobile] [--wait 1800] [--eval "js"] [--after ms] [--sel css] [--track css:fraction]
import { launch } from './cdp.mjs';
import { serve } from './serve.mjs';
const a = process.argv.slice(2); const flag = (n, d) => { const i = a.indexOf('--' + n); return i < 0 ? d : (a[i + 1] && !a[i + 1].startsWith('--') ? a[i + 1] : true); };
const [route, out] = a;
const port = 8772 + Math.floor(Math.random() * 200);
const server = await serve(port);
const browser = await launch({ webgl: !flag('nogl', false) });
try {
  const mobile = !!flag('mobile', false);
  const page = await browser.newPage({ width: +flag('w', mobile ? 390 : 1440), height: +flag('h', mobile ? 844 : 900), dpr: mobile ? 2 : 1, mobile, reducedMotion: !!flag('reduced', false) });
  await page.goto(`http://127.0.0.1:${port}/${route}`);
  await page.evaluate(`window.dispatchEvent(new Event('pointermove'))`); // the 3D chimney starts on first use
  await page.wait(+flag('wait', 1800));
  const y = flag('y', null);
  if (y !== null) {
    await page.evaluate(`(() => { const v = ${Number(y)}; const max = document.documentElement.scrollHeight - innerHeight; window.scrollTo(0, v <= 1 ? v * max : v); })()`);
    await page.wait(+flag('settle', 1500));
  }
  if (flag('sel', null)) { await page.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(flag('sel'))}); window.scrollTo(0, el.getBoundingClientRect().top + scrollY - ${+flag('off', 90)}); })()`); await page.wait(+flag('settle', 1500)); }
  if (flag('track', null)) { const [sel, f] = String(flag('track')).split('@'); await page.evaluate(`(() => { const t = document.querySelector(${JSON.stringify(sel)}); const top = t.getBoundingClientRect().top + scrollY; window.scrollTo(0, top + (t.offsetHeight - innerHeight) * ${+f}); })()`); await page.wait(+flag('settle', 1500)); }
  if (flag('eval', null)) { console.log('eval:', JSON.stringify(await page.evaluate(flag('eval')))); await page.wait(+flag('after', 600)); }
  await page.screenshot(out, { fullPage: !!flag('full', false) });
  const info = await page.evaluate(`({ w: innerWidth, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, cls: document.documentElement.className })`);
  console.log(out, JSON.stringify(info), page.errors.length ? 'ERRORS: ' + page.errors.join(' | ') : 'no console errors');
} finally { await browser.close(); server.close(); }
