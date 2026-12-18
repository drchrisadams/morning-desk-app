#!/usr/bin/env node
// Draws the app icon and writes icon-180.png, icon-192.png and icon-512.png next to index.html.
// The icon is a text monogram only, in the brand colors (Brand Guidelines 2024): a Forest square, the letters
// "WLH" in Parchment in the headline serif, and one thin Rose Gold rule beneath. It is not the brand's logo
// or icon and does not imitate it. If the real artwork should be used instead, replace the three PNG files.
// Uses the Playwright/Chromium already on this machine to render an HTML canvas. Run:
//   node tools/make-icons.js
// The letters are drawn in the first of these faces the machine has: Big Caslon on a Mac (the brand face),
// otherwise the nearest serif. To change colors, edit the values below to match the theme block in index.html.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const C = { forest: '#1e3226', parchment: '#fcf6e2', roseA: '#a97f64', roseB: '#f1d5bc' };
const FACE = '"Big Caslon", "BigCaslon-Medium", "Baskerville", "Iowan Old Style", "Palatino", "TeX Gyre Pagella", Georgia, serif';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent('<canvas id="c"></canvas>');
  for (const size of [180, 192, 512]) {
    const dataUrl = await page.evaluate(({ size, C, FACE }) => {
      const c = document.getElementById('c');
      c.width = size; c.height = size;
      const g = c.getContext('2d');
      const u = size / 100;
      // Full-bleed square: iOS rounds the corners itself, and Android masks need the color to the edge.
      g.fillStyle = C.forest; g.fillRect(0, 0, size, size);
      // Everything that matters stays inside the middle 60% so round masks do not cut it.
      g.fillStyle = C.parchment; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      const font = (px) => '400 ' + px + 'px ' + FACE;
      let px = 30 * u; g.font = font(px);
      const letters = ['W', 'L', 'H'], gap = 2.4 * u;
      const widths = () => letters.map((l) => g.measureText(l).width);
      let w = widths().reduce((a, b) => a + b, 0) + gap * 2;
      px = px * (56 * u) / w; g.font = font(px);
      const ws = widths(); w = ws.reduce((a, b) => a + b, 0) + gap * 2;
      let x = (size - w) / 2;
      letters.forEach((l, i) => { g.fillText(l, x + ws[i] / 2, 56 * u); x += ws[i] + gap; });
      // One thin Rose Gold rule, lit in the middle like metal.
      const rule = g.createLinearGradient(30 * u, 0, 70 * u, 0);
      rule.addColorStop(0, C.roseA); rule.addColorStop(0.5, C.roseB); rule.addColorStop(1, C.roseA);
      g.fillStyle = rule; g.fillRect(30 * u, 65 * u, 40 * u, Math.max(1, 0.8 * u));
      return c.toDataURL('image/png');
    }, { size, C, FACE });
    const out = path.join(__dirname, '..', 'icon-' + size + '.png');
    fs.writeFileSync(out, Buffer.from(dataUrl.split(',')[1], 'base64'));
    console.log('wrote', out);
  }
  await browser.close();
})();
