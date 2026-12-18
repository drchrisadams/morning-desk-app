// Shared test helpers.
// - Where things are: APP (the app folder, found from this file, wherever the project lives), appUrl() for the
//   built page as a file:// address, SHOTS (screenshots go to $SHOTS_DIR, default a folder in the system temp dir,
//   never inside app/), and serveApp() for a tiny static server over the app folder (the app as it is hosted).
// - counter(): an assert that counts checks, so every suite can report how many it made.
// - WCAG contrast checks done inside the page:
// auditVars: the theme's custom-property pairs. auditDom: every visible piece of text against what is really behind it.
exports.auditVars = () => {
  const cs = getComputedStyle(document.documentElement);
  const v = n => cs.getPropertyValue('--' + n).trim();
  const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bad = []; let n = 0;
  const need = (fg, bg, min) => { n++; const a = v(fg), b = v(bg); if (!/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(b)) { bad.push(fg + '/' + bg + ' not hex: ' + a + ' ' + b); return; } const r = cr(a, b); if (r < min) bad.push(`--${fg} ${a} on --${bg} ${b} = ${r.toFixed(2)} (needs ${min})`); };
  for (const bg of ['surface', 'card', 'tint']) { need('ink', bg, 4.5); need('soft', bg, 4.5); need('brand-text', bg, 4.5); need('accent', bg, 4.5); for (let i = 0; i < 4; i++) need('dot-' + i, bg, 3); }
  need('brand-ink', 'brand', 4.5); need('header-ink', 'header', 4.5); need('accent-ink', 'accent', 4.5);
  need('warn-ink', 'warn-bg', 4.5); need('warn-ink', 'surface', 4.5); need('warn-ink', 'card', 4.5); need('ink', 'ok-bg', 4.5); need('soft', 'ok-bg', 4.5);
  const brand = document.documentElement.getAttribute('data-theme') === 'wlh';
  if (brand) {
    // The brand palette: its sky is the Forest band (nothing is written on it), and it has a few names of its own.
    need('confirm-ink', 'confirm', 4.5); need('metal-b', 'header', 4.5);            // "Send now"; the small caps under the wordmark
    for (const bg of ['surface', 'card', 'tint', 'header']) need('focus', bg, 3);    // focus ring
    need('metal-a', 'surface', 3); need('metal-a', 'card', 3); need('metal-a', 'sky', 3); // rose-gold line work
  } else need('ink', 'sky', 4.5);
  need('edge', 'surface', 3); need('edge', 'card', 3); need('brand', 'surface', 3); need('brand', 'card', 3);
  return { bad, n, header: v('header'), surface: v('surface') };
};
exports.auditDom = () => {
  const parse = c => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const lum = c => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const bgOf = el => { const stack = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a === 1) break; } } let out = { r: 255, g: 255, b: 255, a: 1 }; for (let i = stack.length - 1; i >= 0; i--) out = over(stack[i], out); return out; };
  const bad = []; let n = 0;
  for (const el of document.body.querySelectorAll('*')) {
    if (!Array.from(el.childNodes).some(k => k.nodeType === 3 && k.nodeValue.trim())) continue;
    if (el.closest('.sr, [disabled], script, style, noscript, option') || !el.getClientRects().length) continue;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden') continue;
    let op = 1; for (let e = el; e; e = e.parentElement) op *= parseFloat(getComputedStyle(e).opacity);
    const bg = bgOf(el); const fg0 = parse(st.color); fg0.a *= op; const fg = over(fg0, bg);
    const a = lum(fg), b = lum(bg); const r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    n++;
    if (r < 4.5) bad.push(`"${el.textContent.trim().slice(0, 30)}" <${el.tagName.toLowerCase()} class="${el.className && el.className.baseVal === undefined ? el.className : ''}"> ${r.toFixed(2)}`);
  }
  return { bad, n };
};

const path = require('path'), fs = require('fs'), os = require('os'), http = require('http'), url = require('url');
const A = require('assert');
exports.APP = path.resolve(__dirname, '..');
exports.appUrl = (query) => url.pathToFileURL(path.join(exports.APP, 'index.html')).href + (query || '');
exports.SHOTS = path.resolve(process.env.SHOTS_DIR || path.join(os.tmpdir(), 'morning-desk-shots'));
if (exports.SHOTS === exports.APP || exports.SHOTS.startsWith(exports.APP + path.sep)) {
  throw new Error('SHOTS_DIR must be outside the app folder: ' + exports.SHOTS);
}
fs.mkdirSync(exports.SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
// Serves the app folder on 127.0.0.1 (port chosen by the system). Resolves to { server, base } where base is
// "http://localhost:<port>". Only files inside the app folder are served.
exports.serveApp = () => new Promise((resolve) => {
  const APP = exports.APP;
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(APP, p);
    if (!f.startsWith(APP + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
  });
  server.listen(0, '127.0.0.1', () => resolve({ server, base: 'http://localhost:' + server.address().port }));
});
// A counting assert: assert(v, m), assert.strictEqual, assert.deepStrictEqual. count() is the number made so far.
exports.counter = () => {
  let n = 0;
  const assert = (v, m) => { n++; A(v, m); };
  assert.strictEqual = (a, b, m) => { n++; A.strictEqual(a, b, m); };
  assert.deepStrictEqual = (a, b, m) => { n++; A.deepStrictEqual(a, b, m); };
  assert.add = (k) => { n += k; };
  assert.count = () => n;
  return assert;
};
