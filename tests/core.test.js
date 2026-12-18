// The module layer under the screens: registries (tabs, routes, header actions), time and calendar helpers,
// free time against the engine's own Python rule, saved calendar choices (at once, batched, one at a time, put
// back on failure), loadRange, prepare, the brief's safe defaults, and the demo data's shape (CONTRACT-1.2 s. 5-8, 10).
// Demo mode runs from file://; real mode runs over http against a mocked api.github.com, like real.js.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os');
const { spawnSync } = require('child_process');
const { appUrl, serveApp, SHOTS, counter } = require('./lib.js');

const assert = counter();
const problems = [];
const DEMO_URL = appUrl('?demo=1');
const TOKEN = 'github_pat_CORETEST123';
const ROOT = path.resolve(__dirname, '..', '..');   // the project, for the engine's own free_slots (src/morning_desk/caltime.py)

function watch(page, tag, allowFailedLoads) {
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    if (allowFailedLoads && /Failed to load resource/.test(m.text())) return;   // the mocked 404 / 500 answers
    problems.push(tag + ' console.' + m.type() + ': ' + m.text());
  });
  page.on('pageerror', (e) => problems.push(tag + ' pageerror: ' + e.message));
}
async function openDemo(browser, tag, opt) {
  opt = opt || {};
  const ctx = await browser.newContext({ viewport: opt.viewport || { width: 390, height: 844 }, deviceScaleFactor: 1, timezoneId: opt.timezoneId, colorScheme: opt.scheme || 'light' });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('md.intro', '1');
    document.addEventListener('securitypolicyviolation', (e) => console.error('CSP violation: ' + e.violatedDirective + ' ' + e.blockedURI));
  });
  watch(page, tag);
  if (opt.clock) await page.clock.install({ time: opt.clock });
  await page.goto(DEMO_URL);
  if (opt.clock) await page.clock.runFor(1500);
  await page.waitForFunction(() => window.MD && MD.state.calendarStatus === 'ok' && MD.state.briefStatus === 'ok');
  return { ctx, page };
}
const until = async (fn, what, ms) => { const end = Date.now() + (ms || 8000); while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 40)); } throw new Error('timed out waiting for ' + what); };

/* ------------------------------------------------------------------ registries ------------------------------------------------------------------ */
async function registries(browser) {
  for (const vp of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const tag = 'registries-' + vp.width;
    const { ctx, page } = await openDemo(browser, tag, { viewport: vp });
    const phone = vp.width < 900;
    assert.deepStrictEqual(await page.evaluate(() => MD.tabs.list()), ['today', 'calendar', 'replies', 'search', 'settings'], 'the five registered tabs of 1.2, in bar order, with the gear last');
    assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#tabbar button')].map((b) => b.getAttribute('data-tab') + ':' + b.textContent)), ['today:Today', 'calendar:Calendar', 'replies:Replies', 'search:Search'], 'Settings is the gear, not a tab');
    assert.deepStrictEqual(await page.evaluate(() => ['today', 'calendar', 'replies', 'search', 'settings'].map((k) => MD.tabs.get(k).order + ':' + MD.tabs.get(k).place)), ['10:bar', '20:bar', '30:bar', '40:bar', '90:header'], 'the orders the guide promises');
    assert.strictEqual(await page.getAttribute('#tabbar button[data-tab=today]', 'aria-current'), 'page');
    assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#hdr-actions button')].map((b) => b.id)), ['btn-settings'], 'the gear is the one header action');
    // a throwaway tab, registered after start, with show / hide hooks and its own detail pane
    await page.evaluate(() => {
      window.__log = [];
      MD.tabs.register({
        key: 'zz-test', label: 'Test', icon: 'calendar', order: 25,
        render: (el) => el.appendChild(MD.ui.h('div', { id: 'zz' }, MD.ui.h('h1', { class: 'headline', text: 'A test tab' }), MD.ui.empty('Nothing here.'))),
        detail: (el) => el.appendChild(MD.ui.h('p', { id: 'zz-detail', text: 'The test detail' })),
        onShow: (prev) => window.__log.push('show:' + prev), onHide: (next) => window.__log.push('hide:' + next)
      });
      MD.on('tab', (d) => window.__log.push('tab:' + d.tab));
    });
    assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#tabbar button')].map((b) => b.textContent)), ['Today', 'Calendar', 'Test', 'Replies', 'Search'], 'tabs follow their order: 25 sits between Calendar (20) and Replies (30)');
    await page.click('#tabbar button[data-tab="zz-test"]');
    await page.waitForSelector('#zz');
    assert.strictEqual(await page.evaluate(() => location.hash), '#/zz-test');
    assert.strictEqual(await page.getAttribute('#tabbar button[data-tab="zz-test"]', 'aria-current'), 'page');
    assert.strictEqual(await page.getAttribute('#tabbar button[data-tab=today]', 'aria-current'), null);
    assert(await page.evaluate(() => document.body.classList.contains('view-zz-test') && !document.body.classList.contains('view-today')), 'body carries view-<tab>');
    if (!phone) assert.strictEqual(await page.textContent('#zz-detail'), 'The test detail', 'a tab can fill the wide right pane');
    const sizes = await page.evaluate(() => [...document.querySelectorAll('#tabbar button')].map((b) => [b.getBoundingClientRect().width, b.getBoundingClientRect().height]));
    assert(sizes.every(([w, hgt]) => w >= 44 && hgt >= 44), 'five tabs keep 44px targets: ' + JSON.stringify(sizes));
    if (phone) {
      const widths = sizes.map((s) => Math.round(s[0]));
      assert(Math.max(...widths) - Math.min(...widths) <= 1, 'the bottom bar splits evenly for five tabs: ' + widths);
    }
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert(ov <= 1, 'no sideways scroll with five tabs');
    await page.screenshot({ path: path.join(SHOTS, 'core-' + tag + '-three-tabs.png') });
    await page.click('#tabbar button[data-tab=today]'); await page.waitForSelector('#attn');
    assert.deepStrictEqual(await page.evaluate(() => window.__log), ['show:today', 'tab:zz-test', 'hide:today', 'tab:today'], 'show and hide hooks');
    // registering the same key twice, or a bad key, is refused
    assert.strictEqual(await page.evaluate(() => { try { MD.tabs.register({ key: 'today', render() {} }); return 'no'; } catch (e) { return 'threw'; } }), 'threw');
    assert.strictEqual(await page.evaluate(() => { try { MD.tabs.register({ key: 'Bad Key', render() {} }); return 'no'; } catch (e) { return 'threw'; } }), 'threw');
    // a route of its own: #/zz/<n>
    await page.evaluate(() => MD.routes.register({ name: 'zz', pattern: /^#\/zz\/(\d+)$/, show: (m) => { MD.ui.clear(document.getElementById('view')).appendChild(MD.ui.h('p', { id: 'zzroute', text: 'number ' + m[1] })); } }));
    await page.evaluate(() => { location.hash = '#/zz/42'; });
    await page.waitForSelector('#zzroute');
    assert.strictEqual(await page.textContent('#zzroute'), 'number 42');
    await page.evaluate(() => { location.hash = '#/nowhere'; }); await page.waitForSelector('#attn');
    assert.strictEqual(await page.evaluate(() => MD.tabs.current()), 'today', 'an unknown address falls back to Today');
    // a header action
    await page.evaluate(() => MD.header.add({ key: 'zz-act', label: 'Test action', icon: 'clock', order: 5, onClick: () => { window.__clicked = (window.__clicked || 0) + 1; } }));
    assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#hdr-actions button')].map((b) => b.id)), ['btn-zz-act', 'btn-settings'], 'header actions follow their order');
    const hb = await page.evaluate(() => { const r = document.getElementById('btn-zz-act').getBoundingClientRect(); return [r.width, r.height, document.getElementById('btn-zz-act').getAttribute('aria-label')]; });
    assert(hb[0] >= 44 && hb[1] >= 44 && hb[2] === 'Test action', 'header action is a 44px labelled button: ' + hb);
    await page.click('#btn-zz-act'); assert.strictEqual(await page.evaluate(() => window.__clicked), 1);
    await page.evaluate(() => MD.header.remove('zz-act'));
    assert.strictEqual(await page.locator('#btn-zz-act').count(), 0, 'gone again');
    // Settings is a gear button in the top bar (place: 'header'), with the same address
    await page.evaluate(() => { MD.tabs.unregister('zz-test'); });
    assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#tabbar button')].map((b) => b.textContent)), ['Today', 'Calendar', 'Replies', 'Search'], 'the throwaway tab is gone and the four real ones stay');
    assert.strictEqual(await page.getAttribute('#btn-settings', 'aria-label'), 'Settings');
    assert.strictEqual(await page.evaluate(() => document.querySelector('#btn-settings use').getAttribute('href')), '#i-gear');
    assert(await page.evaluate(() => !!document.getElementById('i-gear')), 'the gear icon is in the sprite');
    await page.click('#btn-settings'); await page.waitForSelector('#themes');
    assert.strictEqual(await page.evaluate(() => location.hash), '#/settings', 'same route');
    assert.strictEqual(await page.getAttribute('#btn-settings', 'aria-current'), 'page');
    assert(await page.evaluate(() => document.body.classList.contains('view-single')), 'settings still fills the width');
    const g = await page.evaluate(() => { const r = document.getElementById('btn-settings').getBoundingClientRect(); return [r.width, r.height, r.right <= window.innerWidth]; });
    assert(g[0] >= 44 && g[1] >= 44 && g[2], 'gear button is 44px and on screen: ' + g);
    await page.screenshot({ path: path.join(SHOTS, 'core-' + tag + '-gear.png') });
    // a conversation opened from Settings shows under Today, as before
    await page.evaluate(() => { location.hash = '#/c/a0/demo1001'; }); await page.waitForSelector('#composer');
    assert.strictEqual(await page.evaluate(() => MD.tabs.current()), 'today');
    // MD is a fixed surface
    assert.strictEqual(await page.evaluate(() => { 'use strict'; try { MD.extra = 1; return 'added'; } catch (e) { return 'refused'; } }), 'refused');
    assert.strictEqual(await page.evaluate(() => { try { window.MD = null; } catch (e) { /* strict */ } return !!window.MD; }), true);
    await ctx.close();
  }
}

/* ------------------------------------------------------------------ time and free time ------------------------------------------------------------------ */
// Hand-worked cases. Every expected slot below was worked out by hand from the rule in caltime.free_slots.
const CHI = 'America/Chicago';
function calWith(range, busy, win) {
  return { version: 1, timezone: CHI, today: range[0], range: { start: range[0], end: range[1], days: 2 }, day_window: win || { start: '07:00', end: '21:00' },
    partner_label: 'Paula', lanes: [], sources: [], events: [], conflicts: [], busy: Object.assign({ me: [], partner: [], family: [] }, busy), prefs: { muted: [] }, notices: [] };
}
const CASES = [
  { name: 'spring forward (2026-03-08): wall-clock day window on both sides of the change', groups: ['me'], min: 60,
    cal: calWith(['2026-03-07', '2026-03-09'], { me: [['2026-03-08T09:00:00-05:00', '2026-03-08T10:30:00-05:00'], ['2026-03-08T12:00:00-05:00', '2026-03-08T13:00:00-05:00']] }),
    want: [['2026-03-07T07:00:00-06:00', '2026-03-07T21:00:00-06:00', 840], ['2026-03-08T07:00:00-05:00', '2026-03-08T09:00:00-05:00', 120],
      ['2026-03-08T10:30:00-05:00', '2026-03-08T12:00:00-05:00', 90], ['2026-03-08T13:00:00-05:00', '2026-03-08T21:00:00-05:00', 480]] },
  { name: 'fall back (2026-11-01): partner busy across midnight and the change', groups: ['me', 'partner'], min: 30,
    cal: calWith(['2026-10-31', '2026-11-02'], { partner: [['2026-10-31T20:00:00-05:00', '2026-11-01T08:15:00-06:00']], me: [['2026-11-01T20:30:00-06:00', '2026-11-01T22:00:00-06:00']] }),
    want: [['2026-10-31T07:00:00-05:00', '2026-10-31T20:00:00-05:00', 780], ['2026-11-01T08:15:00-06:00', '2026-11-01T20:30:00-06:00', 735]] },
  { name: 'fall back, me only: the partner\'s time is not looked at', groups: ['me'], min: 30,
    cal: calWith(['2026-10-31', '2026-11-02'], { partner: [['2026-10-31T20:00:00-05:00', '2026-11-01T08:15:00-06:00']], me: [['2026-11-01T20:30:00-06:00', '2026-11-01T22:00:00-06:00']] }),
    want: [['2026-10-31T07:00:00-05:00', '2026-10-31T21:00:00-05:00', 840], ['2026-11-01T07:00:00-06:00', '2026-11-01T20:30:00-06:00', 810]] },
  { name: 'exactly the asked length counts; one minute less does not; touching blocks join', groups: ['me'], min: 30,
    cal: calWith(['2026-12-15', '2026-12-16'], { me: [['2026-12-15T07:00:00-06:00', '2026-12-15T09:00:00-06:00'], ['2026-12-15T09:30:00-06:00', '2026-12-15T10:00:00-06:00'],
      ['2026-12-15T10:29:00-06:00', '2026-12-15T12:00:00-06:00'], ['2026-12-15T12:00:00-06:00', '2026-12-15T20:00:00-06:00']] }),
    want: [['2026-12-15T09:00:00-06:00', '2026-12-15T09:30:00-06:00', 30], ['2026-12-15T20:00:00-06:00', '2026-12-15T21:00:00-06:00', 60]] },
  { name: 'from / to inside one day', groups: ['me', 'family'], min: 30, from: '2026-03-08T15:00:00-05:00', to: '2026-03-08T18:00:00-05:00',
    cal: calWith(['2026-03-07', '2026-03-09'], { family: [['2026-03-08T16:00:00-05:00', '2026-03-08T16:45:00-05:00']] }),
    want: [['2026-03-08T15:00:00-05:00', '2026-03-08T16:00:00-05:00', 60], ['2026-03-08T16:45:00-05:00', '2026-03-08T18:00:00-05:00', 75]] },
  { name: 'family busy is only avoided when asked; a narrow day window', groups: ['me'], min: 15, win: { start: '08:30', end: '12:00' },
    cal: calWith(['2026-03-08', '2026-03-09'], { family: [['2026-03-08T09:00:00-05:00', '2026-03-08T11:00:00-05:00']], me: [['2026-03-08T11:50:00-05:00', '2026-03-08T13:00:00-05:00']] }, { start: '08:30', end: '12:00' }),
    want: [['2026-03-08T08:30:00-05:00', '2026-03-08T11:50:00-05:00', 200]] }
];
function pythonSlots(cases) {
  const helper = path.join(ROOT, 'src', 'morning_desk', 'caltime.py');
  if (!fs.existsSync(helper)) return null;
  const code = [
    'import json, sys',
    'sys.path.insert(0, ' + JSON.stringify(path.join(ROOT, 'src')) + ')',
    'from datetime import datetime, date, timedelta',
    'from zoneinfo import ZoneInfo',
    'from morning_desk.caltime import free_slots, parse_clock',
    'out = []',
    'for c in json.load(sys.stdin):',
    '    tz = ZoneInfo(c["tz"])',
    '    busy = [(datetime.fromisoformat(a), datetime.fromisoformat(b)) for g in c["groups"] for a, b in c["busy"].get(g, [])]',
    '    ws = datetime.fromisoformat(c["from"]) if c.get("from") else datetime.combine(date.fromisoformat(c["start"]), datetime.min.time(), tzinfo=tz)',
    '    we = datetime.fromisoformat(c["to"]) if c.get("to") else datetime.combine(date.fromisoformat(c["end"]), datetime.min.time(), tzinfo=tz)',
    '    s = free_slots(busy, ws, we, tz, day_start=parse_clock(c["win"][0]), day_end=parse_clock(c["win"][1]), min_minutes=c["min"])',
    '    out.append([[a.isoformat(), b.isoformat(), int((b - a).total_seconds() // 60)] for a, b in s])',
    'print(json.dumps(out))'
  ].join('\n');
  const input = JSON.stringify(cases.map((c) => ({ tz: CHI, groups: c.groups, busy: c.cal.busy, from: c.from, to: c.to, start: c.cal.range.start, end: c.cal.range.end, win: [c.cal.day_window.start, c.cal.day_window.end], min: c.min })));
  const r = spawnSync('python3', ['-I', '-c', code], { input, encoding: 'utf8' });
  if (r.status !== 0) { problems.push('python free_slots could not run: ' + (r.stderr || '').slice(0, 300)); return null; }
  return JSON.parse(r.stdout);
}
async function timeAndSlots(browser) {
  const py = pythonSlots(CASES);
  if (py) CASES.forEach((c, i) => assert.deepStrictEqual(py[i], c.want, 'the engine\'s own free_slots agrees with the hand-worked case: ' + c.name));
  else console.log('note: python3 or src/morning_desk/caltime.py not found; free time checked against the hand-worked cases only');
  // the device's own zone is deliberately not the calendar's
  for (const zone of ['Asia/Tokyo', 'Europe/London', 'America/Los_Angeles']) {
    const { ctx, page } = await openDemo(browser, 'time-' + zone, { timezoneId: zone });
    assert.strictEqual(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone), zone);
    const got = await page.evaluate((cases) => cases.map((c) => MD.calendar.freeSlots({ groups: c.groups, minMinutes: c.min, from: c.from, to: c.to }, c.cal).map((s) => [s.start, s.end, s.minutes])), CASES);
    CASES.forEach((c, i) => assert.deepStrictEqual(got[i], c.want, zone + ': ' + c.name));
    const t = await page.evaluate(() => {
      const T = MD.time, z = 'America/Chicago';
      return {
        spring7: T.zonedTime('2026-03-08', '07:00', z).toISOString(), spring130: T.zonedTime('2026-03-08', '01:30', z).toISOString(),
        springGap: T.zonedTime('2026-03-08', '02:30', z).toISOString(), fallTwice: T.zonedTime('2026-11-01', '01:30', z).toISOString(),
        fall7: T.zonedTime('2026-11-01', '07:00', z).toISOString(), midnight: T.zonedTime('2026-12-15', '00:00', z).toISOString(),
        isoDayLate: T.isoDay(new Date('2026-12-16T05:30:00Z'), z), isoDayTokyo: T.isoDay(new Date('2026-12-16T05:30:00Z'), 'Asia/Tokyo'),
        isoLocal: T.isoLocal(new Date('2026-03-08T13:00:00Z'), z), isoLocalWinter: T.isoLocal(new Date('2026-12-15T20:00:00Z'), z),
        add: [T.addDays('2026-12-30', 3), T.addDays('2026-03-01', -1), T.addDays('2028-02-28', 1)], wd: T.weekday('2026-12-15'),
        same: [T.sameDay(new Date('2026-12-16T05:30:00Z'), new Date('2026-12-15T14:00:00Z'), z), T.sameDay(new Date('2026-12-16T06:30:00Z'), new Date('2026-12-15T14:00:00Z'), z)],
        bounds: T.dayBounds('2026-11-01', z).map((d) => d.toISOString()),
        fmt: T.fmt(new Date('2026-12-16T02:30:00Z'), { hour: 'numeric', minute: '2-digit' }, z), mins: [T.minutes(1), T.minutes(40)]
      };
    });
    assert.deepStrictEqual(t, {
      spring7: '2026-03-08T12:00:00.000Z', spring130: '2026-03-08T07:30:00.000Z', springGap: '2026-03-08T08:30:00.000Z', fallTwice: '2026-11-01T06:30:00.000Z',
      fall7: '2026-11-01T13:00:00.000Z', midnight: '2026-12-15T06:00:00.000Z', isoDayLate: '2026-12-15', isoDayTokyo: '2026-12-16',
      isoLocal: '2026-03-08T08:00:00-05:00', isoLocalWinter: '2026-12-15T14:00:00-06:00', add: ['2027-01-02', '2026-02-28', '2028-02-29'], wd: 2,
      same: [true, false], bounds: ['2026-11-01T05:00:00.000Z', '2026-11-02T06:00:00.000Z'], fmt: '8:30 PM', mins: ['1 minute', '40 minutes']
    }, zone + ': time helpers');
    // events and overlaps on a local day, in the calendar's zone, on a hand-made calendar
    const days = await page.evaluate(() => {
      const C = MD.calendar;
      const cal = { timezone: 'America/Chicago', today: '2026-12-15', range: { start: '2026-12-15', end: '2026-12-18', days: 3 }, day_window: { start: '07:00', end: '21:00' },
        lanes: [{ key: 'chris', label: 'Chris', role: 'mine', in_my_day: true }, { key: 'wlhtn', label: 'WLHTN', role: 'joint', in_my_day: true }, { key: 'family', label: 'Family', role: 'family', in_my_day: true }, { key: 'paula', label: 'Paula', role: 'info', in_my_day: false }],
        events: [
          { id: 'e-000000000001', title: 'Late call', start: '2026-12-15T23:30:00-06:00', end: '2026-12-16T00:30:00-06:00', all_day: false, lanes: ['chris'], who: 'me', my_day: true },
          { id: 'e-000000000002', title: 'Trip', start: '2026-12-15', end: '2026-12-17', all_day: true, lanes: ['family'], who: 'family', my_day: true },
          { id: 'e-000000000003', title: 'Reminder', start: '2026-12-16T00:00:00-06:00', end: '2026-12-16T00:00:00-06:00', all_day: false, lanes: ['paula'], who: 'partner', my_day: false },
          { id: 'e-000000000004', title: 'Open house', start: '2026-12-17T13:00:00-06:00', end: '2026-12-17T15:00:00-06:00', all_day: false, lanes: ['chris', 'wlhtn'], who: 'both', my_day: true, muted: true }
        ],
        conflicts: [{ id: 'x-000000000001', start: '2026-12-15T23:45:00-06:00', end: '2026-12-16T00:15:00-06:00' }, { id: 'x-000000000002', start: '2026-12-17T14:00:00-06:00', end: '2026-12-17T14:30:00-06:00' }] };
      const ids = (l) => l.map((x) => x.id.slice(-1));
      return { d15: ids(C.eventsOn('2026-12-15', cal)), d16: ids(C.eventsOn('2026-12-16', cal)), d17: ids(C.eventsOn('2026-12-17', cal)),
        c15: ids(C.conflictsOn('2026-12-15', cal)), c16: ids(C.conflictsOn('2026-12-16', cal)), c17: ids(C.conflictsOn('2026-12-17', cal)),
        me: ids(C.filter(cal.events, { who: 'me' })), partner: ids(C.filter(cal.events, { who: 'partner' })), both: ids(C.filter(cal.events, { who: 'both' })),
        myDay: ids(C.filter(cal.events, { myDay: true, muted: false })), notMyDay: ids(C.filter(cal.events, { myDay: false })), lanesWl: ids(C.filter(cal.events, { lanes: ['wlhtn'] })),
        lane: C.lane('wlhtn', cal).label, laneIdx: C.laneIndex('paula', cal), none: C.lane('nope', cal), groups: C.groups(cal.events[3], cal), who: C.who({ lanes: ['family', 'chris'] }, cal),
        title: C.normalizeTitle('  Closing: 7 Birch Ln.  '), title2: C.normalizeTitle('Straße_Café—Ünïcode!') };
    });
    assert.deepStrictEqual(days, { d15: ['1', '2'], d16: ['1', '2', '3'], d17: ['4'], c15: ['1'], c16: ['1'], c17: ['2'],
      me: ['1', '4'], partner: ['3', '4'], both: ['4'], myDay: ['1', '2'], notMyDay: ['3'], lanesWl: ['4'], lane: 'WLHTN', laneIdx: 3, none: null,
      groups: { me: true, partner: true, family: false, joint: true }, who: 'me', title: 'closing 7 birch ln', title2: 'strasse café ünïcode' }, zone + ': calendar helpers');
    await ctx.close();
  }
}

/* ------------------------------------------------------------------ the demo data's shape ------------------------------------------------------------------ */
function checkCalendarShape(c, tag) {
  const isStr = (x) => typeof x === 'string', isBool = (x) => typeof x === 'boolean', isNum = (x) => typeof x === 'number' && isFinite(x);
  const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/, DAY = /^\d{4}-\d{2}-\d{2}$/;
  const keys = (o, spec, what) => Object.entries(spec).forEach(([k, t]) => assert(t(o[k]), tag + ' ' + what + '.' + k + ' has the wrong type: ' + JSON.stringify(o[k])));
  keys(c, { version: (x) => x === 1, generated_at: (x) => ISO.test(x), timezone: isStr, today: (x) => DAY.test(x), range: (x) => !!x, day_window: (x) => !!x, partner_label: isStr,
    lanes: Array.isArray, sources: Array.isArray, events: Array.isArray, conflicts: Array.isArray, busy: (x) => !!x, prefs: (x) => !!x, notices: Array.isArray }, 'calendar');
  keys(c.range, { start: (x) => DAY.test(x), end: (x) => DAY.test(x), days: isNum }, 'range');
  keys(c.day_window, { start: (x) => /^\d\d:\d\d$/.test(x), end: (x) => /^\d\d:\d\d$/.test(x) }, 'day_window');
  c.lanes.forEach((l) => keys(l, { key: isStr, label: isStr, role: (x) => /^(mine|joint|family|info|other)$/.test(x), in_my_day: isBool, count: isNum }, 'lane'));
  c.sources.forEach((s) => keys(s, { key: (x) => /^(?:(?:g|ic)-[0-9a-f]{10}|ics-[0-9]{1,2})$/.test(x), provider: (x) => /^(google|icloud|ics)$/.test(x), account: isStr, name: isStr, color: isStr, read_only: isBool, lane: isStr, ok: isBool, problem: isStr, count: isNum }, 'source'));
  const laneKeys = c.lanes.map((l) => l.key);
  c.sources.forEach((s) => assert(laneKeys.includes(s.lane) || s.lane === 'hidden', tag + ' source lane ' + s.lane + ' is a lane'));
  c.events.forEach((e) => {
    keys(e, { id: (x) => /^e-[0-9a-f]{12}$/.test(x), title: (x) => isStr(x) && x.length <= 200 && !/\n/.test(x), all_day: isBool, location: isStr, lanes: (x) => Array.isArray(x) && x.length > 0,
      source_keys: (x) => Array.isArray(x) && x.length > 0, who: (x) => /^(both|me|partner|family|other)$/.test(x), my_day: isBool, busy: isBool, recurring: isBool, muted: isBool, link: isStr }, 'event');
    if (e.all_day) assert(DAY.test(e.start) && DAY.test(e.end) && e.end > e.start, tag + ' all-day dates ' + e.start + ' ' + e.end);
    else assert(ISO.test(e.start) && ISO.test(e.end) && Date.parse(e.end) >= Date.parse(e.start), tag + ' timed ISO ' + e.start + ' ' + e.end);
    e.lanes.forEach((k) => assert(laneKeys.includes(k), tag + ' event lane ' + k));
    e.source_keys.forEach((k) => assert(c.sources.some((s) => s.key === k), tag + ' event source ' + k + ' is listed'));
    assert(e.source_keys.some((k) => c.sources.some((s) => s.key === k && s.lane !== 'hidden')), tag + ' an event is on at least one calendar that is not hidden');
  });
  assert.strictEqual(new Set(c.events.map((e) => e.id)).size, c.events.length, tag + ' event ids are unique');
  const ids = new Set(c.events.map((e) => e.id));
  const KINDS = { double_booked: 'high', partner_clash: 'medium', nobody_free: 'high', family_overlap: 'medium', family_clash: 'medium', tight: 'low', same_event: 'info' };
  c.conflicts.forEach((x) => {
    keys(x, { id: (v) => /^x-[0-9a-f]{12}$/.test(v), kind: (v) => !!KINDS[v], severity: (v) => v === KINDS[x.kind], start: (v) => ISO.test(v), end: (v) => ISO.test(v), minutes: isNum,
      event_ids: (v) => Array.isArray(v) && v.length >= 2, lanes: Array.isArray, summary: (v) => isStr(v) && v.length > 10 && !/\u2014|\u2013/.test(v), acknowledged: isBool }, 'conflict');
    x.event_ids.forEach((id) => assert(ids.has(id), tag + ' conflict ' + x.id + ' names event ' + id + ', which is on the board'));
    x.lanes.forEach((k) => assert(laneKeys.includes(k), tag + ' conflict lane ' + k));
    assert.strictEqual(x.minutes, Math.round((Date.parse(x.end) - Date.parse(x.start)) / 60000), tag + ' conflict minutes');
  });
  const rank = { high: 0, medium: 1, low: 2, info: 3 };
  for (let i = 1; i < c.conflicts.length; i++) {
    const a = c.conflicts[i - 1], b = c.conflicts[i];
    assert(Date.parse(a.start) < Date.parse(b.start) || (Date.parse(a.start) === Date.parse(b.start) && (rank[a.severity] < rank[b.severity] || (a.severity === b.severity && a.id < b.id))), tag + ' conflicts sorted');
  }
  const sortKey = (e) => e.all_day ? Date.parse(e.start + 'T00:00:00Z') : Date.parse(e.start);
  ['me', 'partner', 'family'].forEach((g) => {
    const bl = c.busy[g];
    assert(Array.isArray(bl), tag + ' busy.' + g);
    bl.forEach((b, i) => {
      assert(Array.isArray(b) && b.length === 2 && ISO.test(b[0]) && ISO.test(b[1]) && Date.parse(b[1]) > Date.parse(b[0]), tag + ' busy block ' + JSON.stringify(b));
      if (i) assert(Date.parse(b[0]) > Date.parse(bl[i - 1][1]), tag + ' busy.' + g + ' sorted and merged (no overlap, no touching)');
    });
  });
  assert(Array.isArray(c.prefs.muted), tag + ' prefs.muted');
  return { KINDS, sortKey };
}
async function demoData(browser) {
  // A day far from the one these tests were written on: the demo must follow "today", whatever it is.
  for (const when of [null, '2027-06-02T15:00:00-05:00']) {
    const tag = 'demo-data' + (when ? '-' + when.slice(0, 10) : '');
    const { ctx, page } = await openDemo(browser, tag, { timezoneId: 'America/Chicago', clock: when ? new Date(when) : undefined });
    const { cal, brief, today } = await page.evaluate(() => ({ cal: MD.calendar.get(), brief: MD.state.brief, today: MD.time.today(MD.calendar.get().timezone) }));
    if (when) assert.strictEqual(today, '2027-06-02', 'the clock was moved');
    assert.strictEqual(cal.today, today, tag + ': the demo calendar starts today');
    assert.deepStrictEqual(cal.range, { start: today, end: await page.evaluate((t) => MD.time.addDays(t, 14), today), days: 14 });
    const { KINDS } = checkCalendarShape(cal, tag);
    const kinds = new Set(cal.conflicts.map((x) => x.kind));
    Object.keys(KINDS).forEach((k) => assert(kinds.has(k), tag + ': the demo has a ' + k + ' overlap'));
    const dbJoint = cal.conflicts.filter((x) => x.kind === 'double_booked' && x.lanes.includes('wlhtn'));
    assert(dbJoint.length >= 1 && dbJoint[0].summary.includes('Paula is expecting you at'), tag + ': a double booking with a joint event');
    assert(cal.conflicts.filter((x) => x.acknowledged).length >= 1, tag + ': one acknowledged overlap');
    assert(cal.events.some((e) => e.muted) && cal.prefs.muted.includes('scout troop 123'), tag + ': a muted event');
    assert.deepStrictEqual(cal.lanes.map((l) => l.key + ':' + l.role), ['chris:mine', 'fpsh:mine', 'wlhtn:joint', 'family:family', 'paula:info', 'other:other'], tag + ': five lanes and other');
    assert.deepStrictEqual(cal.lanes.map((l) => l.label), ['Chris', 'FPSH', 'WLHTN', 'Family', 'Paula', 'Other']);
    assert(cal.sources.some((s) => s.lane === 'other' && s.count > 0), tag + ': a calendar in other');
    assert(cal.sources.some((s) => s.lane === 'hidden' && s.count === 0), tag + ': a hidden calendar, listed with count 0');
    assert(cal.events.every((e) => !e.title.includes('Sample Holiday')), tag + ': hidden events are left out');
    assert(cal.events.some((e) => e.all_day && e.end > MD_addDays(e.start, 1)), tag + ': a multi-day all-day event');
    assert(cal.events.some((e) => !e.busy && !e.all_day), tag + ': an event marked free');
    assert(cal.events.some((e) => e.who === 'both') && cal.events.some((e) => e.who === 'partner') && cal.events.some((e) => e.who === 'family') && cal.events.some((e) => e.who === 'other'), tag + ': every kind of who');
    cal.lanes.forEach((l) => assert.strictEqual(l.count, cal.events.filter((e) => e.lanes.includes(l.key)).length, tag + ' lane count ' + l.key));
    // the brief's 1.2 additions agree with the calendar
    assert.strictEqual(brief.engine_version, '1.2.0'); assert.deepStrictEqual(brief.slots, ['06:30', '11:30', '15:30']);
    assert.deepStrictEqual(brief.lanes, cal.lanes);
    const todays = await page.evaluate((t) => MD.calendar.conflictsOn(t).map((x) => x.id), today);
    assert.deepStrictEqual(brief.today_conflicts.map((x) => x.id), todays, tag + ': today_conflicts are the calendar\'s for today');
    assert(brief.today_conflicts.some((x) => x.kind === 'nobody_free'), tag + ': today has an overlap to show');
    brief.today.concat(brief.tomorrow).forEach((e) => {
      assert(/^e-[0-9a-f]{12}$/.test(e.id) && cal.events.some((x) => x.id === e.id && x.title === e.title), tag + ' brief event ' + e.title + ' is on the calendar');
      ['lanes', 'who', 'my_day', 'busy', 'muted'].forEach((k) => assert(k in e, tag + ' brief event has ' + k));
    });
    assert.strictEqual(brief.waiting.length, 3, tag + ': three waiting');
    brief.waiting.forEach((w, i) => {
      ['account', 'account_key', 'thread_id', 'subject', 'to_name', 'to_email', 'asked_at', 'preview'].forEach((k) => assert(typeof w[k] === 'string' && w[k], tag + ' waiting.' + k));
      assert(typeof w.days === 'number' && /@example\.com$/.test(w.to_email), tag + ' waiting fields');
      if (i) assert(Date.parse(w.asked_at) >= Date.parse(brief.waiting[i - 1].asked_at), tag + ' waiting oldest first');
    });
    assert.strictEqual(brief.texts.length, 4, tag + ': four texts');
    brief.texts.forEach((x, i) => {
      ['id', 'account_key', 'thread_id', 'from_name', 'handle', 'received_at', 'preview'].forEach((k) => assert(typeof x[k] === 'string', tag + ' text.' + k));
      assert(x.handle === '' || /^\+1615555\d{4}$/.test(x.handle), tag + ' text handles are 555 numbers: ' + x.handle);
      assert(x.from_name || x.handle, tag + ' a text has a name or a number');
      if (i) assert(Date.parse(x.received_at) <= Date.parse(brief.texts[i - 1].received_at), tag + ' texts newest first');
    });
    assert(brief.texts.filter((x) => x.handle).length >= 3 && brief.texts.some((x) => !x.handle) && brief.texts.some((x) => !x.from_name), tag + ': texts with and without a number or a name');
    // everything is made up: only example.com addresses, only 555 numbers
    const blob = JSON.stringify([cal, brief]);
    (blob.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/g) || []).forEach((a) => assert(/@example\.com$/.test(a), tag + ' fictional address ' + a));
    (blob.match(/\+1\d{10}/g) || []).forEach((n) => assert(/^\+1\d{3}555\d{4}$/.test(n), tag + ' fictional number ' + n));
    await ctx.close();
  }
}
function MD_addDays(day, n) { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

/* ------------------------------------------------------------------ saved choices, ranges and prepare, in demo mode ------------------------------------------------------------------ */
async function demoActions(browser) {
  const { ctx, page } = await openDemo(browser, 'demo-actions', { timezoneId: 'Europe/London' });
  // count calendar_prefs requests; each answer returns what the demo engine would
  await page.evaluate(() => {
    window.__calls = []; window.__fail = false;
    const real = MD.demo.get('calendar_prefs');
    window.__realPrefs = real;
    MD.demo.answer('calendar_prefs', (p) => { window.__calls.push(JSON.parse(JSON.stringify(p))); return window.__fail ? { status: 'error', error: 'The engine could not save calendar_prefs.json.' } : real(p); }, { delay: 600 });
    window.__events = []; MD.on('calendar', (d) => window.__events.push(d.source)); MD.on('prefs', (d) => window.__events.push('prefs:' + d.phase));
  });
  const pick = await page.evaluate(() => {
    const c = MD.calendar.get();
    const open = c.conflicts.filter((x) => !x.acknowledged && x.kind === 'double_booked')[0];
    const ev = c.events.filter((e) => e.title === 'Choir rehearsal')[0];
    return { conflict: open.id, event: ev.id, eventTitle: ev.title, acked: c.conflicts.filter((x) => x.acknowledged).map((x) => x.id) };
  });
  // 1. at once on screen, then ONE request for changes made close together
  const now = await page.evaluate((p) => {
    window.__r1 = MD.calendar.savePrefs({ acknowledge: [p.conflict] });
    const a = MD.calendar.conflict(p.conflict).acknowledged;
    window.__r2 = MD.calendar.savePrefs({ mute: [p.event] });
    const c = MD.calendar.get(), ev = MD.calendar.event(p.event);
    return { a, muted: ev.muted, inConflict: c.conflicts.some((x) => x.event_ids.includes(p.event)), busyHas: c.busy.me.some((b) => b[0] === ev.start), pending: MD.state.prefsSave.pending, events: window.__events.slice() };
  }, pick);
  assert.deepStrictEqual(now, { a: true, muted: true, inConflict: false, busyHas: false, pending: 1, events: ['prefs', 'prefs:changed', 'prefs', 'prefs:changed'] }, 'changes show at once, before any answer');
  await page.waitForTimeout(1000);
  assert.strictEqual(await page.evaluate(() => window.__calls.length), 0, 'nothing is sent before the 1.5 s gathering time');
  await until(() => page.evaluate(() => MD.state.prefsSave.pending === 0), 'first save');
  const r = await page.evaluate(() => Promise.all([window.__r1, window.__r2]).then((x) => ({ results: x, calls: window.__calls, saving: MD.state.prefsSave.saving })));
  assert.deepStrictEqual(r.results, [{ ok: true }, { ok: true }]);
  assert.deepStrictEqual(r.calls, [{ acknowledge: [pick.conflict], mute: [pick.event] }], 'one request with both changes');
  const after = await page.evaluate((p) => ({ a: MD.calendar.conflict(p.conflict).acknowledged, muted: MD.calendar.get().prefs.muted.includes('choir rehearsal'), mutedEv: MD.calendar.event(p.event).muted }), pick);
  assert.deepStrictEqual(after, { a: true, muted: true, mutedEv: true }, 'the engine\'s calendar replaced the local one and agrees');
  // 2. a failure puts it back and says so
  await page.evaluate(() => { window.__fail = true; window.__calls = []; });
  const fail = await page.evaluate((p) => {
    window.__r3 = MD.calendar.savePrefs({ unacknowledge: [p.conflict] });
    return MD.calendar.conflict(p.conflict).acknowledged;
  }, pick);
  assert.strictEqual(fail, false, 'shown at once');
  const r3 = await page.evaluate(() => window.__r3);
  assert.strictEqual(r3.ok, false);
  const back = await page.evaluate((p) => ({ a: MD.calendar.conflict(p.conflict).acknowledged, err: MD.state.prefsSave.error && MD.state.prefsSave.error.message, calls: window.__calls.length }), pick);
  assert.deepStrictEqual(back, { a: true, err: "I couldn't save that calendar change, so it is back the way it was. The engine could not save calendar_prefs.json.", calls: 1 }, 'put back, and said plainly');
  await until(() => page.evaluate(() => document.getElementById('live').textContent.startsWith("I couldn't save that calendar change")), 'announced');
  await page.evaluate(() => { window.__fail = false; window.__calls = []; });
  // 3. changes made while one request is out wait, and go together as the next one; never two at once
  await page.evaluate(() => {
    window.__inflight = 0; window.__maxInflight = 0;
    MD.on('engine', () => { const n = MD.engine.busy('calendar_prefs') ? 1 : 0; window.__maxInflight = Math.max(window.__maxInflight, n); });
  });
  const scout = await page.evaluate(() => MD.calendar.get().events.filter((e) => e.title === 'Scout troop 123')[0].id);
  const other = await page.evaluate(() => MD.calendar.get().sources.filter((s) => s.lane === 'other')[0].key);
  await page.evaluate((p) => { window.__r4 = MD.calendar.savePrefs({ unmute: ['scout troop 123'] }); }, pick);
  await until(() => page.evaluate(() => MD.state.prefsSave.saving), 'first request out', 4000);
  const mid = await page.evaluate((o) => {
    window.__r5 = MD.calendar.savePrefs({ assignments: { [o]: 'chris' } });
    window.__r6 = MD.calendar.savePrefs({ unmute: ['choir rehearsal'] });
    const tm = MD.calendar.get().events.filter((e) => e.title === 'Team meeting')[0];
    return { lanes: tm.lanes, who: tm.who, myDay: tm.my_day, batches: MD.state.prefsSave.pending };
  }, other);
  assert.deepStrictEqual(mid, { lanes: ['chris'], who: 'me', myDay: true, batches: 2 }, 'a lane change shows at once, while the earlier request is still out');
  await until(() => page.evaluate(() => MD.state.prefsSave.pending === 0 && !MD.state.prefsSave.saving), 'both saved', 10000);
  const calls = await page.evaluate(() => window.__calls);
  assert.deepStrictEqual(calls, [{ unmute: ['scout troop 123'] }, { assignments: { [other]: 'chris' }, unmute: ['choir rehearsal'] }], 'two requests, the second gathering both later changes');
  assert.strictEqual(await page.evaluate(() => window.__maxInflight), 1);
  const fin = await page.evaluate((s) => ({ scoutMuted: MD.calendar.event(s).muted, otherLane: MD.calendar.get().lanes.some((l) => l.key === 'other'),
    scoutConflict: MD.calendar.get().conflicts.some((x) => x.event_ids.includes(s)), rs: [window.__r4, window.__r5, window.__r6] }), scout);
  assert.strictEqual(fin.scoutMuted, false); assert.strictEqual(fin.otherLane, false, 'no calendar is left in other, so the engine drops that lane');
  assert.strictEqual(fin.scoutConflict, true, 'an unmuted event takes part in overlaps again (from the engine\'s answer)');
  // 4. a change that cancels itself out before it is sent sends nothing; bad ids are refused without a request
  await page.evaluate(() => { window.__calls = []; });
  const cancel = await page.evaluate((p) => {
    const a = MD.calendar.savePrefs({ unacknowledge: [p.conflict] }); const b = MD.calendar.savePrefs({ acknowledge: [p.conflict] });
    return Promise.all([a, b, MD.calendar.savePrefs({ acknowledge: ['x-nothere'] }), MD.calendar.savePrefs({})]);
  }, pick);
  assert.deepStrictEqual(cancel.map((x) => x.ok), [true, true, false, false]);
  assert.deepStrictEqual(await page.evaluate(() => window.__calls), [{ acknowledge: [pick.conflict] }], 'the last word wins inside one request');
  // 5. hiding a calendar takes its events off at once; the shared event keeps its other lane
  const hid = await page.evaluate(() => {
    const C = MD.calendar, chris = C.get().sources.filter((s) => s.name === 'chris@example.com')[0].key;
    window.__r7 = C.savePrefs({ assignments: { [chris]: 'hidden' } });
    const c = C.get();
    return { onlyChris: c.events.filter((e) => e.title === 'Coffee with Deacon Otis').length, showing: c.events.filter((e) => e.title.startsWith('Showing'))[0].lanes, count: c.sources.filter((s) => s.key === chris)[0].count };
  });
  assert.deepStrictEqual(hid, { onlyChris: 0, showing: ['wlhtn'], count: 0 });
  assert.deepStrictEqual(await page.evaluate(() => window.__r7), { ok: true });
  // 6. loadRange: the calendar action, for days further out; the board itself is not replaced
  const range = await page.evaluate(() => {
    const t = MD.calendar.get().today, start = MD.time.addDays(t, 14);
    return MD.calendar.loadRange(start, 7).then((c) => ({ start: c.range.start, days: c.range.days, end: c.range.end, want: start, kept: MD.state.calendarRange.start, board: MD.calendar.get().range.start === t,
      recurringOnly: c.events.every((e) => e.recurring || e.all_day), tz: c.timezone }));
  });
  assert.strictEqual(range.start, range.want); assert.strictEqual(range.days, 7); assert(range.board && range.kept === range.want && range.recurringOnly, JSON.stringify(range));
  const bad = await page.evaluate(() => Promise.all([MD.calendar.loadRange('2026-13-45', 7).catch((e) => e.kind), MD.calendar.loadRange(null, 63).catch((e) => e.kind), MD.calendar.loadRange(MD.time.addDays(MD.calendar.get().today, -40), 3).catch((e) => e.message)]));
  assert.deepStrictEqual(bad.slice(0, 2), ['invalid', 'invalid']);
  assert(/31 days back/.test(bad[2]), 'the engine refuses a start too far back: ' + bad[2]);
  const rangeFull = await page.evaluate(() => MD.calendar.loadRange(MD.calendar.get().today, 14).then((c) => c));
  checkCalendarShape(rangeFull, 'loadRange');
  // 7. prepare: several conversations in one request, in the order asked; one missing never fails the others
  const prep = await page.evaluate(() => MD.replies.prepare([{ account_key: 'a0', thread_id: 'demo1001' }, { account_key: 'a2', thread_id: 'demo3003' }, { account_key: 'a0', thread_id: 'demotext1' }, { account_key: 'a1', thread_id: 'nothere' }]));
  assert.deepStrictEqual(prep.map((p) => [p.thread_id, p.status]), [['demo1001', 'ok'], ['demo3003', 'ok'], ['demotext1', 'ok'], ['nothere', 'error']]);
  prep.forEach((p) => ['account_key', 'thread_id', 'status', 'error', 'thread', 'draft', 'draft_error'].forEach((k) => assert(k in p, 'prepared.' + k)));
  assert(prep[0].thread.messages.length === 3 && /Hazel/.test(prep[0].draft.text), 'thread and draft come back');
  assert(prep[2].draft.subject === '' && !/Grateful|^Hey/.test(prep[2].draft.text) && prep[2].draft.to.length === 0, 'a text gets a text-style draft: ' + prep[2].draft.text);
  assert(prep[3].thread === null && prep[3].draft === null && /could not be found/.test(prep[3].error));
  const noDraft = await page.evaluate(() => MD.replies.prepare([{ account_key: 'a1', thread_id: 'demo2001' }], { draft: false }));
  assert(noDraft[0].status === 'ok' && noDraft[0].draft === null && noDraft[0].thread, 'draft: false');
  const prepBad = await page.evaluate(() => Promise.all([MD.replies.prepare([]).catch((e) => e.kind), MD.replies.prepare(new Array(9).fill({ account_key: 'a0', thread_id: 'demo1001' })).catch((e) => e.kind), MD.replies.prepare([{ account_key: 'all', thread_id: 'x' }]).catch((e) => e.kind)]));
  assert.deepStrictEqual(prepBad, ['invalid', 'invalid', 'invalid']);
  const txt = await page.evaluate(() => MD.replies.draftText({ account_key: 'a0', thread_id: 'demotext2' }));
  assert.deepStrictEqual([txt.subject, txt.to, txt.cc, txt.text], ['', [], [], 'Thanks, Coach. We will be there at 5:30.']);
  assert.deepStrictEqual(await page.evaluate(() => [MD.replies.smsUrl('+1 (615) 555-0142', 'See you at 5:30 & thanks'), MD.replies.smsUrl('', 'x')]), ['sms:+16155550142&body=See%20you%20at%205%3A30%20%26%20thanks', '']);
  // an action nobody answers for is an engine error, as the real engine says for an unknown action
  assert(/not understood/.test(await page.evaluate(() => MD.engine.run('nosuch', {}).catch((e) => e.message))));
  // shared UI pieces build without errors and keep to textContent
  const ui = await page.evaluate(() => {
    const U = MD.ui, box = U.h('div', { id: 'uitest' });
    box.appendChild(U.banner({ kind: 'warn', text: '<b>plain</b>', actions: [{ label: 'Do it', onClick() {} }] }));
    box.appendChild(U.laneTag('paula')); box.appendChild(U.laneTag('chris')); box.appendChild(U.laneTag('other'));
    box.appendChild(U.progress('prepare', Date.now(), () => {}));
    document.getElementById('view').appendChild(box);
    const tags = [...box.querySelectorAll('.lane-tag')].map((t) => t.querySelector('.dot').className + '|' + t.textContent);
    return { b: box.querySelector('.callout').textContent, html: box.querySelectorAll('b').length, tags, p: box.querySelector('.ptitle').textContent };
  });
  assert.deepStrictEqual(ui, { b: '<b>plain</b>Do it', html: 0, tags: ['dot ring info|Paula', 'dot k0|Chris', 'dot none|Other'], p: 'Preparing your replies' });
  const confirmed = await page.evaluate(() => new Promise((res) => { MD.ui.confirm({ title: ['Never flag', 'this event?'], text: 'It will not count as busy.', confirmLabel: 'Never flag this', onConfirm: () => res('yes') }); setTimeout(() => document.getElementById('confirmyes').click(), 50); }));
  assert.strictEqual(confirmed, 'yes'); assert.strictEqual(await page.locator('.sheet').count(), 0);
  await ctx.close();
}

/* ------------------------------------------------------------------ real mode: reading out/calendar.json, and calendar_prefs against the GitHub API ------------------------------------------------------------------ */
async function realMode(browser, base, demoCalendarJson) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Tokyo' });
  const page = await ctx.newPage();
  await page.addInitScript((tok) => {
    localStorage.setItem('md.intro', '1');
    localStorage.setItem('wlh.settings', JSON.stringify({ owner: 'owner-x', repo: 'repo-y', branch: 'main', token: tok }));
    document.addEventListener('securitypolicyviolation', (e) => console.error('CSP violation: ' + e.violatedDirective + ' ' + e.blockedURI));
  }, TOKEN);
  watch(page, 'real', true);
  const iso = (ms) => new Date(Date.now() - ms).toISOString();
  const brief11 = { generated_at: iso(60000), timezone: 'America/Chicago', owner_name: 'Chris', accounts: [{ account_key: 'a0', label: 'Realty', address: 'realty@example.com', count: 1 }],
    calendar_sources: [], notices: [], emails: [{ account: 'Realty', account_key: 'a0', thread_id: 't1', message_id: 'm1', sender_name: 'Jordan Lee', sender_email: 'jordan@example.com', subject: 'Offer', summary: 'Hi', received_at: iso(3600000), reasons: [] }],
    today: [{ title: 'Showing', time_label: '10:00 AM', end_label: '11:00 AM', all_day: false, start: iso(-3600000), end: iso(-7200000), location: '', sources: [] }], tomorrow: [] };
  const mock = { calendar: () => ({ status: 404, body: '{"message":"Not Found"}' }), brief: () => ({ status: 200, body: JSON.stringify(brief11) }), results: {}, gets: { brief: 0, calendar: 0 }, onDispatch: null, dispatches: [] };
  await ctx.route('https://api.github.com/**', async (route) => {
    const req = route.request(), u = new URL(req.url()), hd = req.headers();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (hd.authorization !== 'Bearer ' + TOKEN) problems.push('real: wrong authorization');
    let r;
    if (u.pathname === '/repos/owner-x/repo-y/contents/out/briefing.json') { mock.gets.brief++; r = mock.brief(); }
    else if (u.pathname === '/repos/owner-x/repo-y/contents/out/calendar.json') {
      mock.gets.calendar++;
      if (hd.accept !== 'application/vnd.github.raw+json' || u.searchParams.get('ref') !== 'main' || !u.searchParams.get('_')) problems.push('real: calendar request wrong ' + hd.accept + u.search);
      r = mock.calendar();
    } else if (u.pathname === '/repos/owner-x/repo-y/actions/workflows/remote.yml/dispatches' && req.method() === 'POST') {
      const b = JSON.parse(req.postData());
      const a = b.inputs.action, payload = JSON.parse(b.inputs.payload);
      // CONTRACT-1.2: calendar_prefs runs in the refresh group: never two of either with the engine at once
      if (a === 'calendar_prefs' || a === 'refresh') for (const o of Object.values(mock.results)) if ((o.action === 'calendar_prefs' || o.action === 'refresh') && !o.served) problems.push('real: OVERLAP, ' + a + ' dispatched while ' + o.action + ' was unanswered');
      mock.dispatches.push({ action: a, payload, at: Date.now() });
      mock.results[b.inputs.request_id] = { action: a, payload, result: mock.onDispatch ? mock.onDispatch(a, payload) : null, polls: 0 };
      r = { status: 204, body: '' };
    } else if (u.pathname.startsWith('/repos/owner-x/repo-y/contents/remote/')) {
      const e = mock.results[u.pathname.split('/').pop().replace('.json', '')];
      if (!e || !e.result || e.hold || ++e.polls <= 1) r = { status: 404, body: '{}' };
      else { e.served = true; r = { status: 200, body: JSON.stringify(Object.assign({ request_id: 'x', action: e.action, error: '', finished_at: iso(0) }, e.result)) }; }
    } else { problems.push('real: unexpected path ' + u.pathname); r = { status: 404, body: '{}' }; }
    await route.fulfill({ status: r.status, headers: cors, body: r.body });
  });
  await page.clock.install();
  // a 1.1 brief and no calendar yet: everything still works, the 1.2 fields are there with safe defaults
  await page.goto(base + '/index.html');
  await page.waitForSelector('#attn button.item');
  await until(() => page.evaluate(() => MD.state.calendarStatus === 'none'), 'no calendar yet');
  const d = await page.evaluate(() => ({ cal: MD.state.calendar, err: MD.state.calendarError, b: MD.state.brief, alerts: document.querySelectorAll('#view [role=alert]').length }));
  assert.strictEqual(d.cal, null); assert.strictEqual(d.err, null); assert.strictEqual(d.alerts, 0, 'a missing calendar is not an error on screen');
  assert.deepStrictEqual([d.b.engine_version, d.b.lanes, d.b.today_conflicts, d.b.waiting, d.b.texts, d.b.slots], ['', [], [], [], [], []], '1.2 brief fields default');
  assert.deepStrictEqual(['id', 'lanes', 'who', 'my_day', 'busy', 'muted'].map((k) => d.b.today[0][k]), ['', [], 'me', true, true, false], '1.2 event fields default');
  assert.strictEqual(d.b.today[0].time_label, '10:00 AM', '1.1 fields untouched');
  assert.deepStrictEqual(await page.evaluate(() => MD.calendar.freeSlots({ groups: ['me'] })), [], 'no calendar, no free time');
  assert.deepStrictEqual(await page.evaluate(() => MD.calendar.savePrefs({ acknowledge: ['x-000000000000'] }).then((r) => r.error.message)), 'There is no calendar to change yet.');
  // the calendar arrives: Refresh reads both again
  mock.calendar = () => ({ status: 200, body: demoCalendarJson });
  const g0 = Object.assign({}, mock.gets);
  await page.click('#refreshbtn'); await page.clock.runFor(500);
  await until(() => page.evaluate(() => MD.state.calendarStatus === 'ok'), 'calendar loaded');
  assert.deepStrictEqual([mock.gets.brief - g0.brief, mock.gets.calendar - g0.calendar], [1, 1], 'Refresh reads the brief and the calendar');
  const cal0 = JSON.parse(demoCalendarJson);
  assert.strictEqual(await page.evaluate(() => MD.calendar.get().events.length), cal0.events.length);
  // a calendar that cannot be read never hides the brief
  mock.calendar = () => ({ status: 500, body: '{}' });
  await page.click('#refreshbtn'); await page.clock.runFor(500);
  await until(() => page.evaluate(() => !MD.state.refreshing), 'refresh done');
  const e500 = await page.evaluate(() => ({ status: MD.state.calendarStatus, kind: MD.state.calendarError && MD.state.calendarError.kind, kept: !!MD.state.calendar, items: document.querySelectorAll('#attn button.item').length, briefErr: MD.state.briefError }));
  assert.deepStrictEqual(e500, { status: 'ok', kind: 'github', kept: true, items: 1, briefErr: null }, 'the last calendar is kept, the brief still shows');
  mock.calendar = () => ({ status: 200, body: demoCalendarJson });
  await page.click('#refreshbtn'); await page.clock.runFor(500);
  await until(() => page.evaluate(() => !MD.state.refreshing && !MD.state.calendarError), 'refresh done');
  // calendar_prefs through the real dispatch: one request, the answer's calendar replaces the local one
  const answerCal = JSON.parse(demoCalendarJson);
  const target = answerCal.conflicts.filter((x) => !x.acknowledged)[0];
  answerCal.conflicts.forEach((x) => { if (x.id === target.id) x.acknowledged = true; });
  answerCal.notices = ['From the engine'];
  mock.onDispatch = (a, p) => a === 'calendar_prefs' ? { status: 'ok', prefs: { assignments: {}, acknowledged: [target.id], muted: ['scout troop 123'] }, calendar: answerCal } : a === 'refresh' ? { status: 'ok' } : { status: 'ok' };
  await page.evaluate((id) => { window.__rp = MD.calendar.savePrefs({ acknowledge: [id] }); }, target.id);
  assert.strictEqual(await page.evaluate((id) => MD.calendar.conflict(id).acknowledged, target.id), true);
  await page.clock.runFor(1000);
  assert.strictEqual(mock.dispatches.length, 0, 'still gathering');
  await page.clock.runFor(700);
  await until(() => mock.dispatches.length === 1, 'dispatch');
  assert.deepStrictEqual(mock.dispatches[0].payload, { acknowledge: [target.id] }); assert.strictEqual(mock.dispatches[0].action, 'calendar_prefs');
  await page.clock.runFor(7000);
  await until(() => page.evaluate(() => MD.state.prefsSave.pending === 0), 'saved');
  assert.deepStrictEqual(await page.evaluate(() => window.__rp), { ok: true });
  assert.deepStrictEqual(await page.evaluate(() => MD.calendar.get().notices), ['From the engine'], 'the answer\'s calendar is now the board');
  assert.deepStrictEqual(await page.evaluate(() => MD.state.calendarPrefs.acknowledged), [target.id]);
  // with a rebuild out, a choice waits (still gathering) until the rebuild has answered; then exactly one request
  mock.dispatches = [];
  mock.onDispatch = (a) => a === 'refresh' ? { status: 'ok' } : { status: 'ok', prefs: { assignments: {}, acknowledged: [], muted: [] }, calendar: JSON.parse(demoCalendarJson) };
  await page.click('#rebuildbtn'); await page.clock.runFor(300);
  await until(() => mock.dispatches.length === 1, 'refresh dispatched');
  const refreshEntry = Object.values(mock.results).filter((x) => x.action === 'refresh').pop();
  refreshEntry.hold = true;
  const ids = answerCal.conflicts.map((x) => x.id);
  await page.evaluate((i) => { window.__ra = MD.calendar.savePrefs({ unacknowledge: [i[0]] }); }, ids);
  await page.clock.runFor(2000);
  await page.evaluate((i) => { window.__rb = MD.calendar.savePrefs({ acknowledge: [i[1]] }); }, ids);
  await page.clock.runFor(6000);
  assert.deepStrictEqual(mock.dispatches.map((x) => x.action), ['refresh'], 'no calendar_prefs while the rebuild is out');
  refreshEntry.hold = false;
  await page.clock.runFor(4000);
  await until(() => mock.dispatches.length === 2, 'prefs after refresh');
  await page.clock.runFor(8000);
  assert.deepStrictEqual(mock.dispatches.map((x) => x.action), ['refresh', 'calendar_prefs']);
  assert.deepStrictEqual(mock.dispatches[1].payload, { unacknowledge: [ids[0]], acknowledge: [ids[1]] }, 'both choices in one request');
  await until(() => page.evaluate(() => MD.state.prefsSave.pending === 0), 'saved after refresh');
  // Rebuild now read both files again
  assert(mock.gets.calendar >= 4, 'Rebuild now reads the calendar again');
  // an engine error result: put back
  mock.dispatches = [];
  mock.onDispatch = () => ({ status: 'error', error: 'Calendar choices could not be saved: the lane "zzz" does not exist.' });
  const before = await page.evaluate((i) => MD.calendar.conflict(i).acknowledged, ids[2]);
  await page.evaluate((i) => { window.__rc = MD.calendar.savePrefs({ [MD.calendar.conflict(i).acknowledged ? 'unacknowledge' : 'acknowledge']: [i] }); }, ids[2]);
  assert.strictEqual(await page.evaluate((i) => MD.calendar.conflict(i).acknowledged, ids[2]), !before);
  await page.clock.runFor(2000); await page.clock.runFor(8000);
  await until(() => page.evaluate(() => MD.state.prefsSave.pending === 0), 'failed save settled');
  assert.strictEqual(await page.evaluate((i) => MD.calendar.conflict(i).acknowledged, ids[2]), before, 'put back');
  assert(/back the way it was\. Calendar choices could not be saved/.test(await page.evaluate(() => MD.state.prefsSave.error.message)));
  // loadRange and prepare go out as the contract says
  mock.dispatches = [];
  mock.onDispatch = (a, p) => a === 'calendar' ? { status: 'ok', calendar: Object.assign(JSON.parse(demoCalendarJson), { range: { start: p.start, end: p.start, days: p.days } }) }
    : a === 'prepare' ? { status: 'ok', prepared: [{ account_key: 'a0', thread_id: 't1', status: 'ok', error: '', thread: { subject: 'Offer', messages: [] }, draft: null, draft_error: 'Drafting is not set up yet. You can still write the reply yourself.' }] } : { status: 'ok' };
  await page.evaluate(() => { window.__lr = MD.calendar.loadRange('2027-01-05', 10); window.__pp = MD.replies.prepare([{ account_key: 'a0', thread_id: 't1' }]); });
  await page.clock.runFor(1000);
  await until(() => mock.dispatches.length === 2, 'calendar and prepare dispatched side by side');
  await page.clock.runFor(8000);
  assert.deepStrictEqual(mock.dispatches.map((x) => [x.action, x.payload]), [['calendar', { start: '2027-01-05', days: 10 }], ['prepare', { items: [{ account_key: 'a0', thread_id: 't1' }] }]]);
  const lr = await page.evaluate(() => window.__lr.then((c) => c.range.start));
  assert.strictEqual(lr, '2027-01-05');
  const pp = await page.evaluate(() => window.__pp);
  assert.deepStrictEqual([pp[0].status, pp[0].draft, pp[0].draft_error], ['ok', null, 'Drafting is not set up yet. You can still write the reply yourself.']);
  // sign out forgets the calendar
  await page.click('#btn-settings'); await page.click('#s-signout');
  assert.deepStrictEqual(await page.evaluate(() => [MD.state.calendar, MD.state.calendarStatus]), [null, 'idle']);
  await ctx.close();
}

(async () => {
  const { server, base } = await serveApp();
  const browser = await chromium.launch();
  await registries(browser);
  await timeAndSlots(browser);
  await demoData(browser);
  await demoActions(browser);
  const { ctx, page } = await openDemo(browser, 'calendar-json', { timezoneId: 'America/Chicago' });
  const json = await page.evaluate(() => JSON.stringify(MD.demo.calendar()));
  await ctx.close();
  await realMode(browser, base, json);
  await browser.close(); server.close();
  if (problems.length) { console.log('PROBLEMS (' + problems.length + '):\n' + [...new Set(problems)].join('\n')); process.exit(1); }
  console.log('core suite OK: ' + assert.count() + ' checks, 0 console errors, 0 CSP violations');
})().catch((e) => { console.error('FAILED', e); console.log([...new Set(problems)].join('\n')); process.exit(1); });
