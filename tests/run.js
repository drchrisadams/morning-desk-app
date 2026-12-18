#!/usr/bin/env node
// Runs every test suite of the app and exits non-zero if any of them fails.
//   node app/tests/run.js                 every suite, one after another
//   node app/tests/run.js core demo       only the suites whose names start with these words
//   node app/tests/run.js --parallel      all suites at once (faster on a machine with spare cores)
// Before the suites it checks that app/index.html is exactly what app/src builds (node app/tools/build.js --check).
// Screenshots go to $SHOTS_DIR (default: a folder in the system temp dir). See README.md in this folder.
//
// A suite is a plain Node script in this folder that exits 0 when every check passed and prints, as its last
// line, "<name> suite OK: <n> checks, ..." (see lib.js counter()). Every app/tests/<name>.test.js is found by
// itself (core first, then the rest by name), so adding a suite needs no change here; the two older suites,
// demo.js and real.js, run after them.
const { spawn, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const found = fs.readdirSync(__dirname).filter((f) => /^[a-z0-9][a-z0-9-]*\.test\.js$/.test(f))
  .sort((a, b) => (a === 'core.test.js' ? -1 : b === 'core.test.js' ? 1 : a < b ? -1 : a > b ? 1 : 0));
const SUITES = found.map((f) => ({ name: f.replace(/\.test\.js$/, ''), file: f })).concat([
  { name: 'demo', file: 'demo.js' },        // the whole app in demo mode: five sizes, six palettes, contrast, queue, intro
  { name: 'real', file: 'real.js' }         // real mode against a mocked api.github.com, served over http
]);

const args = process.argv.slice(2);
const parallel = args.includes('--parallel');
const wanted = args.filter((a) => !a.startsWith('--'));
const chosen = SUITES.filter((s) => !wanted.length || wanted.some((w) => s.name.startsWith(w) || s.file.startsWith(w)));
if (!chosen.length) { console.error('No suite matches: ' + wanted.join(' ')); process.exit(2); }

const build = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', 'build.js'), '--check'], { encoding: 'utf8' });
const buildOk = build.status === 0;
process.stdout.write('[build] ' + (build.stdout || '') + (build.stderr || ''));

function runOne(s) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [path.join(__dirname, s.file)], { stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
    let out = '';
    const tag = '[' + s.name + '] ';
    const pipe = (stream, sink) => {
      let buf = '';
      stream.on('data', (d) => {
        buf += d; out += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) { sink.write(tag + buf.slice(0, i) + '\n'); buf = buf.slice(i + 1); }
      });
      stream.on('end', () => { if (buf) sink.write(tag + buf + '\n'); });
    };
    pipe(child.stdout, process.stdout); pipe(child.stderr, process.stderr);
    child.on('close', (code) => {
      const m = /suite OK: (\d+) checks/.exec(out);
      resolve({ s, code, checks: m ? +m[1] : null, secs: Math.round((Date.now() - started) / 1000) });
    });
  });
}

(async () => {
  let results;
  if (parallel) results = await Promise.all(chosen.map(runOne));
  else { results = []; for (const s of chosen) results.push(await runOne(s)); }
  console.log('\nSummary');
  console.log('  build --check: ' + (buildOk ? 'ok' : 'FAILED (run: node app/tools/build.js)'));
  let failed = !buildOk;
  for (const r of results) {
    const ok = r.code === 0 && r.checks != null;
    if (!ok) failed = true;
    console.log('  ' + r.s.name.padEnd(10) + (ok ? 'ok      ' : 'FAILED  ') + (r.checks != null ? r.checks + ' checks' : '') + '  (' + r.secs + ' s)');
  }
  process.exit(failed ? 1 : 0);
})();
