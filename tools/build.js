#!/usr/bin/env node
/*
  Builds app/index.html from the sources in app/src. This is the only way the page is made.

    node app/tools/build.js           write app/index.html (only if it changed)
    node app/tools/build.js --check   exit 1 if app/index.html is not exactly what the sources build
    node app/tools/build.js --out F   write the page to F instead (for comparing builds)

  What it does, in order:
  1. Reads src/shell.html, the HTML skeleton. It holds these markers, each exactly once:
       @@CSS@@            inside <style></style>: every src/css/NN-name.css, in file-name order
       @@HEAD_JS@@        inside the first <script></script>: src/head.js (the tiny palette script in <head>)
       @@APP_JS@@         inside the second <script></script>: every src/js/NN-name.js, in file-name order,
                          wrapped in ONE closure: (function () { 'use strict'; ... })();
       @@ICONS@@          inside the sprite <svg>: every src/icons/name.svg, in file-name order
       @@SCRIPT_HASHES@@ / @@STYLE_HASH@@   in the Content-Security-Policy: the SHA-256 of the two script
                          blocks and of the style block, computed here.
     In CSS, @@INLINE:file.png@@ becomes a data: URL of that file from app/ (the logo mark).
  2. Checks the sources (see lint() below): file names, no HTML-from-strings, no new network hosts,
     no stray markers, and that the whole script compiles.
  3. Leaves out what only people read (see squeezeJs() and squeezeCss() below): comments that stand on their
     own lines, and indentation. Nothing else about the code changes; the page is about a fifth smaller.
  4. Writes the page. The output depends only on the sources: building twice gives the same bytes.
*/
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const vm = require('vm');

const APP = path.resolve(__dirname, '..');
const SRC = path.join(APP, 'src');
const outAt = process.argv.indexOf('--out');
const OUT = outAt > 0 ? path.resolve(process.argv[outAt + 1]) : path.join(APP, 'index.html');

const NAME_RE = /^[0-9]{2}-[a-z0-9]+(-[a-z0-9]+)*\.(css|js)$/;
const ICON_RE = /^[a-z0-9]+(-[a-z0-9]+)*\.svg$/;
/* The only absolute addresses the app's script may contain. api.github.com is the one host it talks to;
   the Gmail prefix is a link the owner taps (never fetched); the SVG namespace is not a request. */
const ALLOWED_URLS = ['https://api.github.com', 'https://mail.google.com/mail/?authuser=', 'http://www.w3.org/2000/svg'];
const FORBIDDEN = [
  [/\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write|DOMParser|createContextualFragment/, 'builds HTML from a string (use MD.ui.h and textContent)'],
  [/\beval\s*\(|new\s+Function\s*\(|setTimeout\s*\(\s*['"`]|setInterval\s*\(\s*['"`]/, 'runs code from a string (the CSP forbids it)'],
  [/\.style\.cssText|setAttribute\s*\(\s*['"]style['"]/, 'sets inline style attributes (the CSP blocks them; use classes, or el.style.prop)']
];

function fail(msg) { console.error('build: ' + msg); process.exit(1); }
function read(file) { return fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n'); }
function listDir(dir, re, what) {
  if (!fs.existsSync(dir)) return [];
  const names = fs.readdirSync(dir).filter((n) => !n.startsWith('.')).sort();
  names.forEach((n) => { if (!re.test(n)) fail(what + ' file name "' + n + '" must look like ' + (re === ICON_RE ? 'name.svg' : '10-topic.' + n.split('.').pop())); });
  return names;
}
function withNewline(s) { return s.endsWith('\n') ? s : s + '\n'; }
function hash(s) { return "'sha256-" + crypto.createHash('sha256').update(s, 'utf8').digest('base64') + "'"; }
function once(text, marker, where) {
  const n = text.split(marker).length - 1;
  if (n !== 1) fail(where + ' must contain ' + marker + ' exactly once (found ' + n + ').');
}

function collect() {
  const shell = read(path.join(SRC, 'shell.html'));
  const cssNames = listDir(path.join(SRC, 'css'), NAME_RE, 'CSS');
  const jsNames = listDir(path.join(SRC, 'js'), NAME_RE, 'JS');
  const iconNames = listDir(path.join(SRC, 'icons'), ICON_RE, 'Icon');
  if (!cssNames.length || !jsNames.length) fail('no sources found in ' + SRC);
  cssNames.forEach((n) => { if (!n.endsWith('.css')) fail('src/css/' + n + ' is not a .css file'); });
  jsNames.forEach((n) => { if (!n.endsWith('.js')) fail('src/js/' + n + ' is not a .js file'); });
  const css = cssNames.map((n) => ({ name: 'css/' + n, text: withNewline(read(path.join(SRC, 'css', n))) }));
  const js = jsNames.map((n) => ({ name: 'js/' + n, text: withNewline(read(path.join(SRC, 'js', n))) }));
  const icons = iconNames.map((n) => ({ name: 'icons/' + n, id: 'i-' + n.replace(/\.svg$/, ''), text: read(path.join(SRC, 'icons', n)).trim() }));
  const head = withNewline(read(path.join(SRC, 'head.js')));
  return { shell, css, js, icons, head };
}

function lint(src) {
  const problems = [];
  src.js.concat([{ name: 'head.js', text: src.head }]).forEach((f) => {
    f.text.split('\n').forEach((line, i) => {
      const code = line.replace(/\/\*.*?\*\/|\/\/.*$/g, '');
      FORBIDDEN.forEach(([re, why]) => { if (re.test(code)) problems.push(f.name + ':' + (i + 1) + ' ' + why); });
      (line.match(/\b(?:https?|wss?):\/\/[^\s'"`)]*/g) || []).forEach((u) => {
        if (!ALLOWED_URLS.some((a) => u === a || u.startsWith(a) || a.startsWith(u))) problems.push(f.name + ':' + (i + 1) + ' mentions ' + u + ' (the app may only talk to api.github.com)');
      });
      if (/<\/script/i.test(line)) problems.push(f.name + ':' + (i + 1) + ' contains a closing script tag');
      if (/@@[A-Z_]+/.test(line)) problems.push(f.name + ':' + (i + 1) + ' contains a build marker');
    });
  });
  /* Every src/js file shares one closure, so two top-level declarations of the same name would silently clash. */
  const seen = {};
  src.js.forEach((f) => {
    f.text.split('\n').forEach((line, i) => {
      const m = /^  (?:function\s+([A-Za-z_$][\w$]*)|var\s+([A-Za-z_$][\w$]*))/.exec(line);
      if (!m) return;
      const name = m[1] || m[2], at = f.name + ':' + (i + 1);
      if (seen[name]) problems.push(at + ' declares "' + name + '" again (first at ' + seen[name] + '); every top-level name must be unique across src/js');
      else seen[name] = at;
    });
  });
  src.css.forEach((f) => {
    if (/<\/style/i.test(f.text)) problems.push(f.name + ' contains a closing style tag');
    if (/@import|url\(\s*['"]?(https?:)?\/\//i.test(f.text)) problems.push(f.name + ' loads something from elsewhere (only this folder and data: URLs are allowed)');
    f.text.replace(/@@([A-Z]+)(?::[^@]*)?@@/g, (m, k) => { if (k !== 'INLINE') problems.push(f.name + ' contains the unknown marker ' + m); return m; });
  });
  src.icons.forEach((f) => {
    const m = /^<symbol id="([^"]+)" viewBox="[0-9. ]+">[\s\S]*<\/symbol>$/.exec(f.text);
    if (!m) problems.push(f.name + ' must be one <symbol id="..." viewBox="...">...</symbol>');
    else if (m[1] !== f.id) problems.push(f.name + ' must have id="' + f.id + '" (it has "' + m[1] + '")');
    if (/<script|\bon[a-z]+=|href=|style=/i.test(f.text)) problems.push(f.name + ' may only hold plain shapes');
  });
  if (problems.length) fail('the sources break the app rules:\n  ' + problems.join('\n  '));
}

/*
  Leaves out of the built page what only people read: comments that stand on their own lines, indentation and
  blank lines. It is deliberately simple rather than clever, so that it cannot change what the code does:
  - no string, regular expression or template in these sources spans lines (template literals are refused for
    exactly that reason), so a line whose first characters are slash-star or two slashes can only be a comment,
    and the spaces before the first character of a line can only be indentation;
  - a comment written after code on the same line is left where it is, and must end on that line (checked);
  - line breaks between statements are kept, so nothing depends on how lines are joined.
*/
function squeezeJs(text, name) {
  const out = [];
  let inBlock = false;
  text.split('\n').forEach((line, i) => {
    let t = line.trim();
    if (inBlock) {
      const k = t.indexOf('*/');
      if (k < 0) return;
      inBlock = false;
      t = t.slice(k + 2).trim();
    }
    while (t.startsWith('/*')) {
      const k = t.indexOf('*/', 2);
      if (k < 0) { inBlock = true; t = ''; break; }
      t = t.slice(k + 2).trim();
    }
    if (!t || t.startsWith('//')) return;
    if (t.includes('`')) fail(name + ':' + (i + 1) + ' uses a template literal; the build leaves comments out line by line, which is only safe without them (use quotes and +)');
    if (t.lastIndexOf('/*') > t.lastIndexOf('*/')) fail(name + ':' + (i + 1) + ' has a comment after code that does not end on the same line; end it there, or put it on lines of its own');
    out.push(t);
  });
  if (inBlock) fail(name + ' ends inside a comment');
  return out.join('\n') + '\n';
}
function squeezeCss(text, name) {
  if (/["'][^"'\n]*\/\*/.test(text)) fail(name + ' has a comment marker inside a quoted string; the build cannot tell it from a comment');
  return text.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.trim()).filter(Boolean).join('\n') + '\n';
}

function inline(css) {
  return css.replace(/@@INLINE:([a-z0-9.-]+\.png)@@/g, (m, file) => {
    const f = path.join(APP, file);
    if (!fs.existsSync(f)) fail(file + ' (named in the CSS) is not in the app folder');
    return 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
  });
}

function build() {
  const src = collect();
  lint(src);
  ['@@CSS@@', '@@HEAD_JS@@', '@@APP_JS@@', '@@SCRIPT_HASHES@@', '@@STYLE_HASH@@'].forEach((m) => once(src.shell, m, 'src/shell.html'));
  const style = '\n' + inline(src.css.map((f) => squeezeCss(f.text, f.name)).join(''));
  const headJs = '\n' + squeezeJs(src.head, 'head.js');
  const appJs = "\n(function () {\n'use strict';\n" + src.js.map((f) => squeezeJs(f.text, f.name)).join('') + '})();\n';
  /* The same script with nothing left out must compile too (so a mistake in a source file is reported as itself). */
  try { new vm.Script("(function () {\n'use strict';\n" + src.js.map((f) => f.text).join('') + '})();', { filename: 'the app script as written' }); } catch (e) {
    fail('the script as written does not compile: ' + e.message + '\n' + String(e.stack).split('\n').slice(0, 4).join('\n'));
  }
  try { new vm.Script(appJs, { filename: 'index.html (app script)' }); new vm.Script(headJs, { filename: 'head.js' }); } catch (e) {
    fail('the script does not compile: ' + e.message + '\n' + String(e.stack).split('\n').slice(0, 4).join('\n'));
  }
  let html = src.shell;
  if (html.includes('@@ICONS@@')) html = html.replace('@@ICONS@@', () => src.icons.map((f) => '  ' + f.text + '\n').join(''));
  else if (src.icons.length) fail('src/shell.html has no @@ICONS@@ marker for the ' + src.icons.length + ' icons in src/icons');
  /* Function replacers so that "$" in the sources is never read as a replacement pattern. */
  html = html.replace('@@CSS@@', () => style)
    .replace('@@HEAD_JS@@', () => headJs)
    .replace('@@APP_JS@@', () => appJs)
    .replace('@@SCRIPT_HASHES@@', () => hash(headJs) + ' ' + hash(appJs))
    .replace('@@STYLE_HASH@@', () => hash(style));
  const leftover = /@@[A-Z_:a-z0-9.-]+@@/.exec(html.replace(appJs, '').replace(style, '').replace(headJs, ''));
  if (leftover) fail('src/shell.html has an unknown marker ' + leftover[0]);
  /* The page must still have exactly one style block and two script blocks, all inline, as the CSP expects. */
  const styles = html.match(/<style>/g) || [], scripts = html.match(/<script[ >]/g) || [];
  if (styles.length !== 1 || scripts.length !== 2 || /<script [^>]*src=/.test(html)) fail('the page must have one inline <style> and two inline <script> blocks');
  return { html, files: src.css.length + src.js.length + src.icons.length + 2 };
}

const { html, files } = build();
const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : null;
const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1) + ' KB';
if (process.argv.includes('--check')) {
  if (current !== html) {
    console.error('build --check: app/index.html is out of date with app/src. Run: node app/tools/build.js');
    process.exit(1);
  }
  console.log('build --check: app/index.html matches the sources (' + files + ' files, ' + kb + ').');
} else {
  if (current !== html) fs.writeFileSync(OUT, html);
  const rel = path.relative(process.cwd(), OUT);
  const shown = rel && !rel.startsWith('..') ? rel : OUT;
  console.log((current === html ? shown + ' already current' : 'Wrote ' + shown) + ' (' + files + ' files, ' + kb + ').');
}
