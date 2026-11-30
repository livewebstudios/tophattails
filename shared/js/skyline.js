// Rooftop silhouettes, seeded so every build draws the same street.
// kind: 'suburb' (gable houses, chimneys, trees) or 'city' (flat roofs, water tanks, one mill stack).
// Returns SVG markup for the inside of an <svg>. Fill it with currentColor.
// Used by tools/build.mjs at build time and by the pages at run time.
function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const f = (n) => Math.round(n * 10) / 10;

export function skyline(kind, w, h, seed, scale) {
  const r = rng(seed || 3), k = scale || 1;
  let x = -20;
  let out = `<rect x="0" y="${f(h - 64 * k)}" width="${w}" height="${f(64 * k + 2)}"/>`;
  if (kind === 'suburb') {
    while (x < w + 40) {
      const hw = (130 + r() * 90) * k, wall = (46 + r() * 38) * k, roof = (38 + r() * 30) * k;
      out += `<rect x="${f(x)}" y="${f(h - wall)}" width="${f(hw)}" height="${f(wall + 2)}"/>`;
      out += `<polygon points="${f(x - 10 * k)},${f(h - wall)} ${f(x + hw / 2)},${f(h - wall - roof)} ${f(x + hw + 10 * k)},${f(h - wall)}"/>`;
      const cx = x + hw * (r() > 0.5 ? 0.24 : 0.72), cw = 17 * k, ctop = h - wall - roof - (16 + r() * 16) * k;
      out += `<rect x="${f(cx)}" y="${f(ctop)}" width="${f(cw)}" height="${f(roof + 34 * k)}"/><rect x="${f(cx - 3 * k)}" y="${f(ctop - 4 * k)}" width="${f(cw + 6 * k)}" height="${f(5 * k)}"/>`;
      if (r() > 0.45) { const dx = x + hw * 0.5, dy = h - wall - roof * 0.32; out += `<polygon points="${f(dx - 13 * k)},${f(dy + 12 * k)} ${f(dx)},${f(dy - 6 * k)} ${f(dx + 13 * k)},${f(dy + 12 * k)}"/>`; }
      x += hw + 8 * k;
      const tr = (26 + r() * 26) * k, tx = x + tr * 0.6, ty = h - (58 + r() * 40) * k;
      out += `<rect x="${f(tx - 3 * k)}" y="${f(ty)}" width="${f(6 * k)}" height="${f(h - ty)}"/>`;
      for (let i = 0; i < 5; i++) out += `<circle cx="${f(tx + (r() - 0.5) * tr * 1.1)}" cy="${f(ty - r() * tr * 0.9)}" r="${f(tr * (0.45 + r() * 0.3))}"/>`;
      x += tr * 1.5;
    }
  } else {
    let stack = false;
    while (x < w + 40) {
      const bw = (78 + r() * 70) * k, bh = (96 + r() * 120) * k;
      out += `<rect x="${f(x)}" y="${f(h - bh)}" width="${f(bw)}" height="${f(bh + 2)}"/>`;
      out += `<rect x="${f(x - 3 * k)}" y="${f(h - bh - 6 * k)}" width="${f(bw + 6 * k)}" height="${f(7 * k)}"/>`;
      const n = 1 + Math.floor(r() * 2.4);
      for (let i = 0; i < n; i++) { const cx = x + bw * (0.15 + r() * 0.7), ch = (20 + r() * 26) * k; out += `<rect x="${f(cx)}" y="${f(h - bh - ch)}" width="${f(13 * k)}" height="${f(ch)}"/><rect x="${f(cx - 2 * k)}" y="${f(h - bh - ch - 3 * k)}" width="${f(17 * k)}" height="${f(4 * k)}"/>`; }
      if (r() > 0.72) { const tx = x + bw * 0.5, ty = h - bh - 58 * k; out += `<rect x="${f(tx - 14 * k)}" y="${f(ty)}" width="${f(28 * k)}" height="${f(30 * k)}" rx="${f(3 * k)}"/><polygon points="${f(tx - 16 * k)},${f(ty)} ${f(tx)},${f(ty - 12 * k)} ${f(tx + 16 * k)},${f(ty)}"/><rect x="${f(tx - 12 * k)}" y="${f(ty + 28 * k)}" width="${f(3 * k)}" height="${f(32 * k)}"/><rect x="${f(tx + 9 * k)}" y="${f(ty + 28 * k)}" width="${f(3 * k)}" height="${f(32 * k)}"/>`; }
      x += bw + (r() > 0.6 ? 10 * k : 0);
      if (!stack && x > w * 0.55) { stack = true; const sx = x + 18 * k, sh = 300 * k; out += `<polygon points="${f(sx)},${h} ${f(sx + 7 * k)},${f(h - sh)} ${f(sx + 25 * k)},${f(h - sh)} ${f(sx + 32 * k)},${h}"/><rect x="${f(sx + 4 * k)}" y="${f(h - sh - 5 * k)}" width="${f(24 * k)}" height="${f(6 * k)}"/>`; x += 60 * k; }
    }
  }
  return out;
}
