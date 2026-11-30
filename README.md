# Top Hat & Tails: three demos, Home and Services

Three complete designs for Top Hat & Tails Chimney, each with a Home page and a Services page.
Same copy, same brand, three different designs. This is a pitch build. Nothing here touches the live site.

Everything is `noindex`: a robots meta tag on every page, `robots.txt` disallows all, an
`X-Robots-Tag` header in `netlify.toml`, and no sitemap.

## Routes

| Path | Page |
|---|---|
| `/` | Chooser (demo scaffold) |
| `/demo-1/` and `/demo-1/services/` | BREAKAWAY |
| `/demo-2/` and `/demo-2/services/` | TOP TO BOTTOM |
| `/demo-3/` and `/demo-3/services/` | THE INSPECTION |

## How it is built

Static HTML, CSS and vanilla JS (ES modules). No framework, no bundler, no CDN.

- `content/site.json` is the one copy deck. `content/ui.json` holds interface strings (labels the layout needs).
- `templates/` holds one home and one services template per demo, plus partials.
- `node tools/build.mjs` stamps the copy into the templates and writes the seven pages. The stamped HTML is committed.
- `shared/` is the shared kit: tokens, base CSS, the form, the skyline generator and the 3D chimney (`shared/js/chimney/`).
- `vendor/` holds Three.js r160, GSAP with ScrollTrigger, and Lenis. The Three.js addons under
  `vendor/three/addons/` import Three by relative path, so no import map is needed.
- `assets/fonts/` holds the self-hosted woff2 files.

## Commands

```bash
node tools/build.mjs        # stamp the pages
node tools/serve.mjs        # local preview at http://127.0.0.1:8765/
node tools/check.mjs        # static checks: kill list, place names, links, headings
node tools/render.mjs       # re-render the chimney posters and part plates (needs Chrome)
node tools/qa.mjs           # browser checks and screenshots (needs Chrome)
```

No `npm install` is needed. The tools use only Node built-ins (Node 22 or newer) and a local Chrome.
`tools/qa.mjs` writes its screenshots to `../screenshots`, outside the repo.

## How the 3D chimney loads

Every chimney is a static WebP poster first. The live canvas (Three.js) starts on the first sign of use
(pointer, touch, key or scroll) or after four quiet seconds, then fades in over the poster. With no WebGL, with `prefers-reduced-motion: reduce`, or with Save-Data on, Three.js is never
fetched: the poster stays and the nine part links still work. Each page uses one WebGL canvas at most.

`window.__tht` and `stage.hold()` exist only so `tools/qa.mjs` can freeze the scene for screenshots.

## Deploy

Netlify: publish directory `.`, no build command.

## After the pick

Everything marked `DEMO-SCAFFOLD` (the chooser page and its stylesheet) is stripped. Still to fill in:
the Formspree form ID (`FORM_ID`), the GA4 ID (`G-XXXXXXXXXX`, marked `GA4-PLACEHOLDER`), the footer email
(`EMAIL_PLACEHOLDER` in `content/site.json`), and real photos for the "Bob's photos go here" slots.
