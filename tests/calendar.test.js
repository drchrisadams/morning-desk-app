// The Calendar screen (CONTRACT-1.2 sections 2, 5, 6, 11, 12): the tab and its two addresses, the day strip, the
// Lanes and Agenda views (overlapping events never cover each other inside a lane), lane filters remembered on the
// device, the event sheet and its ways out (calshow: only on an iPhone), overlaps (Fine this time, Never flag this,
// undo, one batched calendar_prefs), Find a time against hand-worked answers from the demo board, Look further
// ahead, every state (no calendar, old calendar, notices, read error, empty day, everything filtered away),
// untrusted text, contrast in all six palettes light and dark, and screenshots at four sizes.
// Demo mode runs from file:// with the device in Chicago and the clock fixed at Tuesday 2026-12-15 11:20 AM;
// real mode runs over http against a mocked api.github.com.
const { chromium } = require('playwright');
const path = require('path');
const { appUrl, serveApp, SHOTS, counter, auditDom, auditVars } = require('./lib.js');

const assert = counter();
const problems = [];
const DEMO_URL = appUrl('?demo=1');
const NOW = new Date('2026-12-15T11:20:00-06:00');   // a Tuesday
const ZONE = 'America/Chicago';
const TOKEN = 'github_pat_CALTEST123';
const THEMES = ['wlh', 'pasture', 'creek', 'oak', 'winter', 'redbud'];
const shots = [];
let HTTP_BASE = '';   // the app served over http (set at start): reload checks run there, as the app is hosted

function watch(page, tag, allowFailedLoads) {
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    if (allowFailedLoads && /Failed to load resource/.test(m.text())) return;   // the mocked 404 / 500 answers
    problems.push(tag + ' console.' + m.type() + ': ' + m.text());
  });
  page.on('pageerror', (e) => problems.push(tag + ' pageerror: ' + e.message));
  page.on('dialog', (d) => { problems.push(tag + ' a dialog opened: ' + d.message()); d.dismiss(); });
}
async function initPage(page, theme) {
  await page.addInitScript((th) => {
    localStorage.setItem('md.intro', '1');
    if (th) localStorage.setItem('md.theme', th);
    window.__copied = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__copied.push(t); return Promise.resolve(); } } });
    document.addEventListener('securitypolicyviolation', (e) => console.error('CSP violation: ' + e.violatedDirective + ' ' + e.blockedURI));
  }, theme || null);
  await page.clock.setFixedTime(NOW);
}
async function openDemo(browser, tag, opt) {
  opt = opt || {};
  const ctx = await browser.newContext({ viewport: opt.viewport || { width: 390, height: 844 }, deviceScaleFactor: 1, timezoneId: ZONE, colorScheme: opt.scheme || 'light', userAgent: opt.userAgent, hasTouch: !!opt.touch });
  const page = await ctx.newPage();
  await initPage(page, opt.theme);
  watch(page, tag);
  await page.goto((opt.http ? HTTP_BASE + '/index.html?demo=1' : DEMO_URL) + (opt.hash == null ? '#/calendar' : opt.hash));
  await page.waitForFunction(() => window.MD && MD.state.calendarStatus === 'ok' && MD.state.briefStatus === 'ok');
  if ((opt.hash == null ? '#/calendar' : opt.hash).startsWith('#/calendar')) await page.waitForSelector('#cal-board');
  return { ctx, page };
}
const until = async (fn, what, ms) => { const end = Date.now() + (ms || 10000); while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 50)); } throw new Error('timed out waiting for ' + what); };
const sizeTag = (vp, scheme) => vp.width + 'x' + vp.height + '-' + scheme;
async function shot(page, name) { const f = path.join(SHOTS, 'cal-' + name + '.png'); await page.screenshot({ path: f }); shots.push(f); }
const day = (n) => { const d = new Date(Date.UTC(2026, 11, 15 + n)); return d.toISOString().slice(0, 10); };
async function pickDay(page, d) { await page.click('#cal-strip [data-day="' + d + '"]'); await page.waitForSelector('#cal-board[data-day="' + d + '"]'); }

// Inside every lane column, no two blocks may cover each other, and every block stays inside its column.
function overlapCheck() {
  const bad = []; let n = 0;
  document.querySelectorAll('#cal-board .cal-col').forEach((col) => {
    const cr = col.getBoundingClientRect();
    const bs = [...col.querySelectorAll('.cal-blk')].map((b) => ({ id: b.getAttribute('data-event-id'), r: b.getBoundingClientRect(), t: b.querySelector('.t') }));
    bs.forEach((b) => {
      n++;
      if (b.r.left < cr.left - 0.5 || b.r.right > cr.right + 0.5) bad.push(b.id + ' sticks out of its column');
      if (b.r.height < 40) bad.push(b.id + ' is only ' + b.r.height + 'px tall');
      if (b.t.scrollWidth > b.t.clientWidth + 1) bad.push(b.id + ' title runs out sideways');
    });
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i].r, b = bs[j].r;
      if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) bad.push(bs[i].id + ' covers ' + bs[j].id);
    }
  });
  return { bad, n, sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth };
}

/* ------------------------------------------------------------------ the tab, its addresses, the day strip ------------------------------------------------------------------ */
async function tabAndStrip(browser) {
  const { ctx, page } = await openDemo(browser, 'tab', { hash: '' });
  assert.deepStrictEqual(await page.evaluate(() => MD.tabs.get('calendar') && [MD.tabs.get('calendar').label, MD.tabs.get('calendar').icon, MD.tabs.get('calendar').order, MD.tabs.get('calendar').place]), ['Calendar', 'calendar', 20, 'bar']);
  const tabs = await page.evaluate(() => [...document.querySelectorAll('#tabbar button')].map((b) => b.getAttribute('data-tab')));
  assert.strictEqual(tabs[tabs.indexOf('today') + 1], 'calendar', 'Calendar sits right after Today: ' + tabs);
  await page.click('#tabbar button[data-tab=calendar]');
  await page.waitForSelector('#cal-board');
  assert.strictEqual(await page.evaluate(() => location.hash), '#/calendar');
  assert.strictEqual(await page.getAttribute('#tabbar button[data-tab=calendar]', 'aria-current'), 'page');
  assert.strictEqual(await page.getAttribute('#cal-board', 'data-day'), '2026-12-15', 'opens on today');
  assert.strictEqual(await page.evaluate(() => document.getElementById('cal-day-h').tagName + '|' + document.getElementById('cal-day-h').textContent), 'H2|Tuesday, December 15 Today');
  // the day strip
  const strip = await page.evaluate(() => {
    const s = document.getElementById('cal-strip'), bs = [...s.querySelectorAll('.cal-day')];
    return { n: bs.length, first: bs[0].getAttribute('data-day'), today: bs.filter((b) => b.getAttribute('aria-current') === 'date').map((b) => b.getAttribute('data-day') + '|' + b.querySelector('.wd').textContent),
      pressed: bs.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.getAttribute('data-day')), scrolls: s.scrollWidth > s.clientWidth,
      marked: bs.filter((b) => b.classList.contains('has-x')).map((b) => [b.getAttribute('data-day'), !!b.querySelector('.mk svg'), /overlap/.test(b.getAttribute('aria-label'))]),
      sizes: bs.map((b) => [b.offsetWidth, b.offsetHeight]) };
  });
  assert.strictEqual(strip.n, 14); assert.strictEqual(strip.first, '2026-12-15');
  assert.deepStrictEqual(strip.today, ['2026-12-15|Today']); assert.deepStrictEqual(strip.pressed, ['2026-12-15']);
  assert(strip.scrolls, 'the strip scrolls sideways on a phone');
  assert(strip.sizes.every(([w, hgt]) => w >= 44 && hgt >= 44), 'day buttons are touch targets');
  const want = await page.evaluate(() => { const c = MD.calendar.get(), days = {}; c.conflicts.forEach((x) => { if (!x.acknowledged && x.kind !== 'same_event') days[MD.time.isoDay(new Date(x.start), c.timezone)] = true; }); return Object.keys(days).sort(); });
  assert.deepStrictEqual(strip.marked.map((m) => m[0]), want, 'days with an unsettled overlap are marked');
  assert(strip.marked.every((m) => m[1] && m[2]), 'the mark is an icon and words, not colour alone');
  // choosing a day: heading, address, swipe
  await pickDay(page, day(3));
  assert.strictEqual(await page.textContent('#cal-day-h'), 'Friday, December 18');
  assert.strictEqual(await page.evaluate(() => location.hash), '#/calendar/2026-12-18');
  await page.click('#cal-next'); await page.waitForSelector('#cal-board[data-day="2026-12-19"]');
  await page.click('#cal-prev'); await page.waitForSelector('#cal-board[data-day="2026-12-18"]');
  // the second address, straight in
  await page.evaluate(() => { location.hash = '#/today'; }); await page.waitForSelector('#attn');
  await page.evaluate(() => { location.hash = '#/calendar/2026-12-21'; });
  await page.waitForSelector('#cal-board[data-day="2026-12-21"]');
  assert.strictEqual(await page.evaluate(() => MD.tabs.current()), 'calendar');
  assert.strictEqual(await page.getAttribute('#tabbar button[data-tab=calendar]', 'aria-current'), 'page');
  assert.strictEqual(await page.textContent('#cal-day-h'), 'Monday, December 21');
  // a day that is not loaded offers to load it; a day that does not exist is not an address
  await page.evaluate(() => { location.hash = '#/calendar/2027-02-10'; });
  await page.waitForSelector('#cal-loadday');
  assert.strictEqual(await page.textContent('#cal-board .empty'), 'That day is not on the calendar yet.');
  await page.evaluate(() => { location.hash = '#/calendar/2026-02-30'; }); await page.waitForSelector('#attn');
  assert.strictEqual(await page.evaluate(() => MD.tabs.current()), 'today');
  await ctx.close();
}

/* ------------------------------------------------------------------ Lanes, Agenda, filters ------------------------------------------------------------------ */
async function views(browser) {
  for (const vp of [{ width: 390, height: 844 }, { width: 320, height: 640 }, { width: 1280, height: 800 }]) {
    const tag = 'views-' + vp.width;
    const { ctx, page } = await openDemo(browser, tag, { viewport: vp, http: true });
    assert.strictEqual(await page.getAttribute('#cal-board', 'data-view'), 'lanes', 'Lanes is the first view');
    const heads = await page.evaluate(() => [...document.querySelectorAll('.cal-lhead .cal-lh')].map((x) => x.textContent));
    assert.deepStrictEqual(heads, ['Chris', 'FPSH', 'WLHTN', 'Family', 'Paula'], tag + ' five lanes; Other is off by default');
    assert.strictEqual(await page.locator('#cal-board .cal-col').count(), 5);
    // every day of the range: nothing covers anything inside a lane, nothing runs out sideways
    let blocks = 0;
    for (let i = 0; i < 14; i++) {
      await pickDay(page, day(i));
      const r = await page.evaluate(overlapCheck);
      assert.deepStrictEqual(r.bad, [], tag + ' ' + day(i) + ' blocks');
      assert(r.sideways <= 1, tag + ' no sideways scroll on ' + day(i));
      blocks += r.n;
    }
    assert(blocks > 30, 'blocks were checked: ' + blocks);
    // the two family events on Saturday overlap inside the Family lane: side by side
    await pickDay(page, day(4));
    const sat = await page.evaluate(() => [...document.querySelectorAll('.cal-blk[data-lane=family]')].map((b) => { const r = b.getBoundingClientRect(); return { t: b.querySelector('.t').textContent, l: Math.round(r.left), w: Math.round(r.width) }; }));
    assert.strictEqual(sat.length, 2); assert(sat[0].l !== sat[1].l, 'laid side by side: ' + JSON.stringify(sat));
    // today: the all-day band, the now line, the overlap marked on its blocks
    await pickDay(page, day(0));
    const t = await page.evaluate(() => ({
      ad: [...document.querySelectorAll('.cal-allday .cal-event')].map((e) => e.textContent),
      now: !!document.getElementById('cal-now') && !document.getElementById('cal-now').hidden,
      clash: [...document.querySelectorAll('.cal-blk.clash')].map((b) => b.querySelector('.t').textContent + '|' + /overlaps/.test(b.getAttribute('aria-label'))),
      groups: [...document.querySelectorAll('.cal-col[role=group]')].map((c) => c.getAttribute('aria-label')),
      quiet: document.querySelectorAll('.cal-quiet').length, nowTop: document.getElementById('cal-now').getBoundingClientRect().top,
      showing: document.querySelector('.cal-blk[data-lane=chris]').getBoundingClientRect().bottom, closing: document.querySelector('.cal-blk[data-lane=wlhtn]:not([data-event-id="' + document.querySelector('.cal-blk[data-lane=chris]').getAttribute('data-event-id') + '"])').getBoundingClientRect().top
    }));
    assert.deepStrictEqual(t.ad, ['Sermon prep day']);
    assert(t.now, 'a now line on today');
    assert(t.nowTop > t.showing && t.nowTop < t.closing, 'the now line (11:20) is between the showing (10:45) and the closing (2:00)');
    assert.deepStrictEqual(t.clash.sort(), ['Elders meeting|true', 'Family dinner|true'], 'the unsettled overlap is marked with an icon and in words');
    assert.strictEqual(t.groups[4], 'Paula (for information), 1 event');
    await pickDay(page, day(1));
    assert.strictEqual(await page.locator('#cal-now').count(), 0, 'no now line on other days');
    await pickDay(page, day(0));
    if (vp.width === 390) {
      // tapping a block in a narrow column opens the whole event
      const id = await page.getAttribute('.cal-blk[data-lane=wlhtn] >> nth=1', 'data-event-id');
      await page.click('.cal-blk[data-lane=wlhtn] >> nth=1');
      await page.waitForSelector('#cal-event-sheet');
      assert.strictEqual(await page.textContent('#cal-sheet-h'), 'Closing: 7 Imaginary Birch Ln');
      assert.strictEqual(id, await page.evaluate(() => MD.calendar.get().events.filter((e) => e.title === 'Closing: 7 Imaginary Birch Ln')[0].id));
      await page.keyboard.press('Escape'); await page.waitForSelector('#cal-event-sheet', { state: 'detached' });
    }
    // Agenda: time order, the overlapping evening bracketed together; the choice is remembered
    await page.click('.cal-seg button[data-view=agenda]');
    await page.waitForSelector('#cal-board[data-view=agenda]');
    const ag = await page.evaluate(() => ({
      rows: [...document.querySelectorAll('.cal-agenda .cal-row .title')].map((x) => x.textContent),
      cluster: [...document.querySelectorAll('.cal-cluster')].map((c) => [c.classList.contains('hot'), c.querySelector('.cal-cluster-h').textContent, [...c.querySelectorAll('.cal-row .title')].map((x) => x.textContent)]),
      with: [...document.querySelectorAll('.cal-row')].filter((r) => r.querySelector('.cal-with')).map((r) => r.querySelector('.title').textContent),
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      wrapped: [...document.querySelectorAll('.cal-row .time')].filter((x) => [x.firstChild, x.querySelector('small') && x.querySelector('small').firstChild].some((n) => { if (!n) return false; const r = document.createRange(); r.selectNodeContents(n); return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size > 1; })).length
    }));
    assert.deepStrictEqual(ag.rows, ['Sermon prep day', "Men's breakfast", 'Showing: 12 Pretend Maple Ct', 'Closing: 7 Imaginary Birch Ln', 'Family dinner', 'Book club', 'Elders meeting']);
    assert.deepStrictEqual(ag.cluster, [[true, 'Overlap to look at, 6:00 to 8:30 PM', ['Family dinner', 'Book club', 'Elders meeting']]]);
    assert.deepStrictEqual(ag.with, ['Showing: 12 Pretend Maple Ct', 'Closing: 7 Imaginary Birch Ln'], 'joint events say "with Paula"');
    assert(ag.sideways <= 1); assert.strictEqual(ag.wrapped, 0, tag + ' times in the agenda stay on their lines');
    await page.reload(); await page.waitForSelector('#cal-board');
    assert.strictEqual(await page.getAttribute('#cal-board', 'data-view'), 'agenda', tag + ' the view is remembered');
    await page.click('.cal-seg button[data-view=lanes]'); await page.waitForSelector('#cal-board[data-view=lanes]');
    await ctx.close();
  }
}
async function filters(browser) {
  const { ctx, page } = await openDemo(browser, 'filters', { http: true });
  const f = await page.evaluate(() => [...document.querySelectorAll('[data-lane-filter]')].map((b) => [b.getAttribute('data-lane-filter'), b.getAttribute('aria-pressed'), b.classList.contains('info'), b.offsetHeight >= 44]));
  assert.deepStrictEqual(f, [['chris', 'true', false, true], ['fpsh', 'true', false, true], ['wlhtn', 'true', false, true], ['family', 'true', false, true], ['paula', 'true', true, true], ['other', 'false', false, true]],
    'every lane on except Other; Paula marked quieter');
  const quiet = await page.evaluate(() => { const a = getComputedStyle(document.querySelector('[data-lane-filter=paula] .l')), b = getComputedStyle(document.querySelector('[data-lane-filter=chris] .l')); return [a.color !== b.color, +a.fontWeight < +b.fontWeight]; });
  assert.deepStrictEqual(quiet, [true, true], 'Paula is on but quieter');
  await page.click('[data-lane-filter=paula]');
  assert.strictEqual(await page.locator('#cal-board .cal-event').filter({ hasText: 'Book club' }).count(), 0, 'Paula off: her events go');
  assert.strictEqual(await page.locator('#cal-board .cal-col').count(), 4);
  await page.click('[data-lane-filter=other]');
  await pickDay(page, day(1));
  assert.strictEqual(await page.locator('#cal-board .cal-event').filter({ hasText: 'Team meeting' }).count(), 1, 'Other on: the Brokerage calendar shows');
  await page.reload(); await page.waitForSelector('#cal-board');
  assert.deepStrictEqual(await page.evaluate(() => ['paula', 'other'].map((k) => document.querySelector('[data-lane-filter=' + k + ']').getAttribute('aria-pressed'))), ['false', 'true'], 'remembered on the device');
  assert.deepStrictEqual(await page.evaluate(() => MD.store.get('cal.filters')), { paula: false, other: true });
  // everything filtered away
  for (const k of ['chris', 'fpsh', 'wlhtn', 'family', 'other']) await page.click('[data-lane-filter=' + k + ']');
  assert.strictEqual(await page.textContent('#cal-board .empty'), 'Everything on this day is in lanes you have turned off.');
  await page.click('#cal-showall');
  assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('[data-lane-filter]')].map((b) => b.getAttribute('aria-pressed'))), ['true', 'true', 'true', 'true', 'true', 'false']);
  await ctx.close();
}

/* ------------------------------------------------------------------ event detail ------------------------------------------------------------------ */
async function detail(browser) {
  const { ctx, page } = await openDemo(browser, 'detail');
  await page.click('.cal-blk[data-lane=chris]');
  await page.waitForSelector('#cal-event-sheet');
  const s = await page.evaluate(() => {
    const sh = document.getElementById('cal-event-sheet');
    return { role: sh.getAttribute('role'), focus: document.activeElement.id, title: document.getElementById('cal-sheet-h').textContent,
      dl: [...sh.querySelectorAll('.cal-dl dt')].map((dt) => dt.textContent + ': ' + dt.nextElementSibling.textContent),
      google: !!document.getElementById('cal-open-google'), apple: !!document.getElementById('cal-open-apple') };
  });
  assert.deepStrictEqual(s, { role: 'dialog', focus: 'cal-sheet-h', title: 'Showing: 12 Pretend Maple Ct',
    dl: ['When: 10:00 to 10:45 AM', 'Where: 12 Pretend Maple Ct', 'Lanes: ChrisWLHTN', 'With: Paula (you are both due)'], google: false, apple: false }, 'no Google link without one; no calshow off an iPhone');
  await page.click('#cal-copy-event');
  assert.deepStrictEqual(await page.evaluate(() => window.__copied), ['Showing: 12 Pretend Maple Ct\nTuesday, December 15, 10:00 to 10:45 AM\n12 Pretend Maple Ct\nChris, WLHTN, with Paula']);
  await until(() => page.evaluate(() => /Copied the details/.test(document.getElementById('live').textContent)), 'copy announced');
  await page.click('#cal-sheet-close'); await page.waitForSelector('#cal-event-sheet', { state: 'detached' });
  // notes: repeating, information, never flagged
  await pickDay(page, day(6));
  await page.click('.cal-blk:has-text("Scout troop")'); await page.waitForSelector('#cal-event-sheet');
  assert(/Never flagged/.test(await page.textContent('#cal-event-sheet .cal-dl')), 'muted note');
  await page.keyboard.press('Escape');
  await pickDay(page, day(5));
  await page.click('.cal-blk:has-text("Sunday worship")'); await page.waitForSelector('#cal-event-sheet');
  assert(/Repeats\./.test(await page.textContent('#cal-event-sheet .cal-dl')), 'repeating note');
  await page.keyboard.press('Escape');
  // a Google link: only a real Google Calendar event link, rebuilt from its parts
  const links = await page.evaluate(() => {
    const ev = MD.calendar.get().events.filter((e) => e.title === 'Sunday worship')[0];
    const out = [];
    for (const l of ['https://www.google.com/calendar/event?eid=abc123_XYZ', 'javascript:alert(1)', 'https://evil.example.com/calendar/event?eid=abc123', 'http://www.google.com/calendar/event?eid=abc123', 'https://www.google.com/calendar/event?eid=a%22b%3Cc']) {
      ev.link = l;
      document.querySelector('.cal-blk[data-event-id="' + ev.id + '"]').click();
      const a = document.getElementById('cal-open-google');
      out.push(a ? [a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel')] : null);
      MD.ui.sheet.close();
    }
    ev.link = '';
    return out;
  });
  assert.deepStrictEqual(links, [['https://www.google.com/calendar/event?eid=abc123_XYZ', '_blank', 'noopener noreferrer'], null, null, null, null]);
  await ctx.close();
  // an iPhone: Open in Calendar with calshow:<seconds since 2001-01-01 UTC>
  const ip = await openDemo(browser, 'detail-iphone', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1', touch: true });
  await ip.page.click('.cal-blk[data-lane=chris]'); await ip.page.waitForSelector('#cal-open-apple');
  const want = 'calshow:' + (Date.parse('2026-12-15T10:00:00-06:00') - Date.UTC(2001, 0, 1)) / 1000;
  assert.strictEqual(await ip.page.getAttribute('#cal-open-apple', 'href'), want);
  assert.strictEqual(want, 'calshow:819043200', 'hand-worked: 2026-12-15 16:00 UTC');
  assert.strictEqual(await ip.page.textContent('#cal-open-apple'), 'Open in Calendar');
  await ip.ctx.close();
  // wide: the event sits beside the board, not over it
  const w = await openDemo(browser, 'detail-wide', { viewport: { width: 1280, height: 800 } });
  await w.page.click('.cal-blk[data-lane=chris]');
  await w.page.waitForSelector('#cal-detail');
  const geo = await w.page.evaluate(() => ({ sheet: document.querySelectorAll('#sheetroot .sheet').length, board: document.getElementById('cal-board').getBoundingClientRect().right, panel: document.getElementById('cal-detail').getBoundingClientRect().left, focus: document.activeElement.id, lanesW: document.querySelector('.cal-lanes').getBoundingClientRect().width }));
  assert.strictEqual(geo.sheet, 0); assert(geo.panel > geo.board, 'beside the board'); assert.strictEqual(geo.focus, 'cal-detail-h');
  assert(geo.lanesW >= 700, 'the lanes get real width on a wide screen: ' + geo.lanesW);
  await w.page.click('#cal-detail-close'); await w.page.waitForSelector('#cal-detail', { state: 'detached' });
  await w.ctx.close();
}

/* ------------------------------------------------------------------ overlaps: Fine this time, Never flag this, undo, one request ------------------------------------------------------------------ */
async function overlaps(browser) {
  const { ctx, page } = await openDemo(browser, 'overlaps');
  await page.evaluate(() => {
    const real = MD.demo.get('calendar_prefs');
    window.__calls = []; window.__fail = false;
    MD.demo.answer('calendar_prefs', (p) => { window.__calls.push(JSON.parse(JSON.stringify(p))); return window.__fail ? { status: 'error', error: 'The engine could not save calendar_prefs.json.' } : real(p); }, { delay: 600 });
  });
  // today's overlap: the engine's sentence, kind and severity in words, its events one tap away
  const x = await page.evaluate(() => [...document.querySelectorAll('#cal-xlist .cal-conflict')].map((c) => ({ id: c.getAttribute('data-conflict-id'), kind: c.getAttribute('data-kind'), top: c.querySelector('.cal-x-top').textContent, sum: c.querySelector('.cal-x-sum').textContent, evs: [...c.querySelectorAll('.cal-x-ev')].map((b) => b.textContent), icon: !!c.querySelector('.cal-x-top svg') })));
  const engine = await page.evaluate(() => MD.calendar.conflictsOn(MD.calendar.get().today));
  assert.strictEqual(x.length, 1);
  assert.deepStrictEqual([x[0].id, x[0].kind, x[0].sum], [engine[0].id, 'nobody_free', engine[0].summary]);
  assert.strictEqual(x[0].sum, 'Family dinner (Family) falls while you are at Elders meeting and Paula is at Book club.');
  assert.strictEqual(x[0].top, 'Nobody free for familyNeeds a decision7:00 to 7:30 PM'); assert(x[0].icon);
  assert.deepStrictEqual(x[0].evs, ['Family dinner', 'Elders meeting']);
  await page.click('.cal-conflict .cal-x-ev >> nth=1'); await page.waitForSelector('#cal-event-sheet');
  assert.strictEqual(await page.textContent('#cal-sheet-h'), 'Elders meeting');
  await page.keyboard.press('Escape');
  // all of them, across the range
  await page.click('#cal-x-all');
  const all = await page.evaluate(() => ({ shown: [...document.querySelectorAll('#cal-xlist .cal-conflict')].map((c) => c.getAttribute('data-conflict-id') + '|' + c.getAttribute('data-kind')), board: MD.calendar.get().conflicts.map((c) => c.id + '|' + c.kind),
    same: [...document.querySelectorAll('.cal-conflict[data-kind=same_event]')].map((c) => [c.classList.contains('same'), c.querySelector('.sev').textContent, c.querySelector('.kind').textContent]),
    ack: [...document.querySelectorAll('.cal-conflict.ack')].map((c) => [c.getAttribute('data-kind'), c.querySelector('.sev').textContent, !!c.querySelector('.cal-unack'), !c.querySelector('.cal-ack')]) }));
  assert.deepStrictEqual(all.shown.slice().sort(), all.board.slice().sort(), 'every overlap of the range is listed');
  assert(new Set(all.board.map((s) => s.split('|')[1])).size >= 6, 'the demo has every kind');
  assert.deepStrictEqual(all.same, [[true, 'Just a note', 'Looks like the same event']], 'a look-alike is a gentle note');
  assert.deepStrictEqual(all.ack, [['family_clash', 'Fine this time', true, true]], 'acknowledged ones stay, quietly, and can be flagged again');
  const sty = await page.evaluate(() => { const h = getComputedStyle(document.querySelector('.cal-conflict.sev-high')), s = getComputedStyle(document.querySelector('.cal-conflict.same')); return [h.backgroundColor !== s.backgroundColor, h.borderLeftStyle, s.borderLeftStyle]; });
  assert.deepStrictEqual(sty, [true, 'double', 'dashed'], 'severity also shows as a shape');
  await page.click('#cal-x-day');
  // Fine this time: at once, with undo
  const id = x[0].id;
  await page.click('.cal-conflict[data-conflict-id="' + id + '"] .cal-ack');
  const after = await page.evaluate((i) => ({ ack: MD.calendar.conflict(i).acknowledged, cls: document.querySelector('.cal-conflict[data-conflict-id="' + i + '"]').classList.contains('ack'),
    mark: document.querySelector('#cal-strip [data-day="2026-12-15"]').classList.contains('has-x'), undo: !!document.getElementById('cal-undo'), toast: document.getElementById('cal-toast').textContent, focus: document.activeElement.className }), id);
  assert.deepStrictEqual(after, { ack: true, cls: true, mark: false, undo: true, toast: 'Marked fine this time. It stays listed, quietly.Undo', focus: 'btn quiet cal-unack' });
  await until(() => page.evaluate(() => /Marked fine this time.*Undo is there/.test(document.getElementById('live').textContent)), 'ack announced');
  await page.click('#cal-undo');
  assert.strictEqual(await page.evaluate((i) => MD.calendar.conflict(i).acknowledged, id), false, 'undo puts it back');
  assert(await page.evaluate(() => document.querySelector('#cal-strip [data-day="2026-12-15"]').classList.contains('has-x')));
  // the undone pair may already have gone out; wait for quiet, then make two choices in one breath
  await until(() => page.evaluate(() => !MD.state.prefsSave.saving && !MD.state.prefsSave.pending), 'undo settled', 10000);
  await page.evaluate(() => { window.__calls = []; });
  const db = await page.evaluate(() => MD.calendar.get().conflicts.filter((c) => c.kind === 'double_booked' && c.summary.startsWith('Open house'))[0].id);
  await page.click('#cal-x-all');
  // Fine this time on today's, and Never flag this (asking which event) on Friday's open house and counseling
  // (clicked inside the page in one go, so the 1.5 s gathering window never depends on how fast the test runs)
  const which = await page.evaluate((a) => {
    document.querySelector('.cal-conflict[data-conflict-id="' + a[0] + '"] .cal-ack').click();
    document.querySelector('.cal-conflict[data-conflict-id="' + a[1] + '"] .cal-mute').click();
    const t = [...document.querySelectorAll('#cal-which .cal-which-t')].map((x) => x.textContent);
    [...document.querySelectorAll('#cal-which .cal-which-ev')].filter((b) => /Premarital/.test(b.textContent))[0].click();
    return t;
  }, [id, db]);
  assert.strictEqual(await page.textContent('#cal-toast'), '“Premarital counseling: the Sampletons” will never be flagged.Undo');
  assert.deepStrictEqual(which, ['Open house: 48 Make-Believe Elm St', 'Premarital counseling: the Sampletons']);
  await page.click('#cal-x-day'); await pickDay(page, day(3));
  const muted = await page.evaluate((i) => ({ gone: !MD.calendar.conflict(i), list: [...document.querySelectorAll('#cal-muted .cal-mutedrow .t')].map((x) => x.textContent), blk: document.querySelector('.cal-blk.muted .t').textContent }), db);
  assert.deepStrictEqual(muted, { gone: true, list: ['Scout troop 123', 'Premarital counseling: the Sampletons'], blk: 'Premarital counseling: the Sampletons' });
  // all of that went out as ONE calendar_prefs request
  await until(() => page.evaluate(() => !MD.state.prefsSave.saving && !MD.state.prefsSave.pending), 'one request', 8000);
  await page.waitForTimeout(2200);
  const sent = await page.evaluate(() => window.__calls);
  const premarital = await page.evaluate(() => MD.calendar.get().events.filter((e) => e.title === 'Premarital counseling: the Sampletons')[0].id);
  assert.deepStrictEqual(sent, [{ acknowledge: [id], mute: [premarital] }], 'one batched request');
  await until(() => page.evaluate(() => document.getElementById('live').textContent === 'Your calendar choices are saved.'), 'saved announced');
  assert.deepStrictEqual(await page.evaluate((a) => [MD.calendar.conflict(a[0]).acknowledged, !MD.calendar.conflict(a[1]), MD.calendar.get().prefs.muted], [id, db]), [true, true, ['scout troop 123', 'premarital counseling the sampletons']], 'the engine agrees');
  // lifting a muted title: Scout troop can be flagged again, and its overlap comes back from the engine
  await page.click('.cal-mutedrow[data-title="scout troop 123"] .cal-unmute');
  await until(() => page.evaluate(() => window.__calls.length === 2 && !MD.state.prefsSave.pending), 'unmute saved', 8000);
  assert.deepStrictEqual(await page.evaluate(() => window.__calls[1]), { unmute: ['scout troop 123'] });
  await pickDay(page, day(6));
  assert(await page.evaluate(() => [...document.querySelectorAll('#cal-xlist .cal-conflict .cal-x-ev')].some((b) => b.textContent === 'Scout troop 123')), 'its overlap is back');
  // a failed save: put back and said
  await page.evaluate(() => { window.__fail = true; });
  const fc = await page.getAttribute('#cal-xlist .cal-conflict:not(.ack):not(.same) >> nth=0', 'data-conflict-id');
  await page.click('.cal-conflict[data-conflict-id="' + fc + '"] .cal-ack');
  await page.waitForSelector('#cal-saveerr', { timeout: 8000 });
  assert.strictEqual(await page.evaluate((i) => MD.calendar.conflict(i).acknowledged, fc), false, 'taken back');
  assert(/back the way it was/.test(await page.textContent('#cal-saveerr')));
  await shot(page, '390x844-light-saved-error');
  await ctx.close();
}

/* ------------------------------------------------------------------ Find a time (hand-worked from the demo board at Tue Dec 15, 11:20 AM) ------------------------------------------------------------------ */
// Me (Chris, FPSH, WLHTN): today breakfast 7-8, showing 10-10:45, closing 2-3, elders 7-8:30; Paula adds book club
// 6:30-8. Tomorrow: hospital 1:30-2:30, listing photos 4-5 (WLHTN, both), Paula's dentist 4-4:30. No family events.
const FIND = [
  { who: 'me', len: '60', days: 'today', want: ['Tuesday, December 15, 11:20 AM to 2:00 PM', 'Tuesday, December 15, 3:00 to 7:00 PM'] },
  { who: 'me', len: '30', days: 'today', want: ['Tuesday, December 15, 11:20 AM to 2:00 PM', 'Tuesday, December 15, 3:00 to 7:00 PM', 'Tuesday, December 15, 8:30 to 9:00 PM'] },
  { who: 'both', len: '30', days: 'today', want: ['Tuesday, December 15, 11:20 AM to 2:00 PM', 'Tuesday, December 15, 3:00 to 6:30 PM', 'Tuesday, December 15, 8:30 to 9:00 PM'] },
  { who: 'all', len: '120', days: 'tomorrow', want: ['Wednesday, December 16, 7:00 AM to 1:30 PM', 'Wednesday, December 16, 5:00 to 9:00 PM'] },
  { who: 'both', len: '90', days: 'tomorrow', want: ['Wednesday, December 16, 7:00 AM to 1:30 PM', 'Wednesday, December 16, 2:30 to 4:00 PM', 'Wednesday, December 16, 5:00 to 9:00 PM'] }
];
async function findTime(browser) {
  const { ctx, page } = await openDemo(browser, 'find');
  assert(await page.locator('#cal-find-time').isVisible());
  for (const c of FIND) {
    for (const k of ['who', 'len', 'days']) await page.click('#cal-find-time [data-find="' + k + ':' + c[k] + '"]');
    const got = await page.evaluate(() => [...document.querySelectorAll('#cal-find-time .cal-slot .cal-copy')].map((b) => b.getAttribute('aria-label').replace(/^Copy /, '')));
    assert.deepStrictEqual(got, c.want, 'find a time: ' + JSON.stringify(c));
    // the same answer as MD.calendar.freeSlots itself
    const direct = await page.evaluate((c) => MD.calendar.freeSlots({ groups: { me: ['me'], both: ['me', 'partner'], all: ['me', 'partner', 'family'] }[c.who], minMinutes: +c.len, from: c.days === 'today' ? new Date() : MD.time.addDays(MD.calendar.get().today, 1), to: c.days === 'today' ? MD.calendar.get().today : MD.time.addDays(MD.calendar.get().today, 1) }).length, c);
    assert.strictEqual(direct, c.want.length);
  }
  assert.deepStrictEqual(await page.evaluate(() => MD.store.get('cal.find')), { who: 'both', len: 90, days: 'tomorrow' }, 'the choices are remembered');
  // grouped by day: this week
  await page.click('[data-find="days:week"]'); await page.click('[data-find="who:me"]'); await page.click('[data-find="len:60"]');
  const groups = await page.evaluate(() => [...document.querySelectorAll('#cal-slots .cal-slotday')].map((x) => x.textContent));
  assert.deepStrictEqual(groups, ['Tuesday, December 15, from now', 'Wednesday, December 16', 'Thursday, December 17']);
  await page.click('#cal-slots-more');
  const groups2 = await page.evaluate(() => [...document.querySelectorAll('#cal-slots .cal-slotday')].map((x) => x.textContent));
  assert.deepStrictEqual(groups2.slice(3), ['Friday, December 18', 'Saturday, December 19', 'Sunday, December 20'], 'this week runs through Sunday');
  // copy one, then pick two and copy them together
  await page.click('[data-find="days:today"]');
  await page.click('#cal-find-time .cal-slot >> nth=1 >> .cal-copy');
  assert.deepStrictEqual(await page.evaluate(() => window.__copied), ['Tuesday, December 15, 3:00 to 7:00 PM']);
  await page.click('#cal-find-time .cal-slot >> nth=0 >> .cal-pick');
  await page.click('#cal-find-time .cal-slot >> nth=1 >> .cal-pick');
  assert.strictEqual(await page.textContent('#cal-pickbar .n'), 'Two picked');
  await page.click('#cal-copy-picked');
  assert.strictEqual(await page.evaluate(() => window.__copied[1]), 'Tuesday, December 15, 11:20 AM to 2:00 PM\nTuesday, December 15, 3:00 to 7:00 PM');
  const sizes = await page.evaluate(() => [...document.querySelectorAll('#cal-find-time button')].filter((b) => b.getClientRects().length).map((b) => b.getBoundingClientRect().height));
  assert(sizes.every((x) => x >= 44), 'Find a time buttons are touch targets: ' + sizes);
  await ctx.close();
}

/* ------------------------------------------------------------------ Look further ahead ------------------------------------------------------------------ */
async function further(browser) {
  const { ctx, page } = await openDemo(browser, 'further');
  await page.evaluate(() => { const real = MD.demo.get('calendar'); window.__cal = []; MD.demo.answer('calendar', (p) => { window.__cal.push(p); return real(p); }, { delay: 1500 }); });
  await page.click('#cal-further-btn');
  await page.waitForSelector('#cal-further-prog');
  assert(/Looking further ahead/.test(await page.textContent('#cal-further-prog')), 'the house progress state');
  await page.waitForSelector('#cal-further-prog', { state: 'detached', timeout: 10000 });
  const r = await page.evaluate(() => ({ calls: window.__cal, n: document.querySelectorAll('#cal-strip .cal-day').length, day: document.getElementById('cal-board').getAttribute('data-day'), board: [MD.calendar.get().range.start, MD.calendar.get().range.days], gap: document.querySelectorAll('.cal-strip-gap').length, hash: location.hash }));
  assert.deepStrictEqual(r, { calls: [{ start: '2026-12-29', days: 14 }], n: 28, day: '2026-12-29', board: ['2026-12-15', 14], gap: 1, hash: '#/calendar/2026-12-29' }, 'one calendar request; shown beside the board, which is unchanged');
  // the new days work in both views; an empty one says so
  await pickDay(page, '2027-01-01');
  assert.strictEqual(await page.textContent('#cal-board .empty'), 'Nothing on the calendar.');
  await pickDay(page, '2027-01-03');
  assert.strictEqual(await page.locator('#cal-board .cal-event').filter({ hasText: 'Sunday worship' }).count(), 1);
  assert.deepStrictEqual((await page.evaluate(overlapCheck)).bad, []);
  await page.click('[data-find="days:range"]');
  assert(await page.evaluate(() => [...document.querySelectorAll('#cal-slots .cal-slotday')].length >= 3), 'find a time sees them too');
  await ctx.close();
}

/* ------------------------------------------------------------------ states and untrusted text (real mode, mocked api.github.com) ------------------------------------------------------------------ */
async function states(browser, base, demoJson) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: ZONE });
  const page = await ctx.newPage();
  await page.addInitScript((tok) => localStorage.setItem('wlh.settings', JSON.stringify({ owner: 'owner-x', repo: 'repo-y', branch: 'main', token: tok })), TOKEN);
  await initPage(page);
  watch(page, 'states', true);
  const iso = (ms) => new Date(NOW.getTime() - ms).toISOString();
  const brief = { generated_at: iso(60000), timezone: ZONE, owner_name: 'Chris', accounts: [{ account_key: 'a0', label: 'Realty', address: 'realty@example.com', count: 0 }], calendar_sources: [], notices: [], emails: [], today: [], tomorrow: [] };
  const mock = { calendar: () => ({ status: 404, body: '{"message":"Not Found"}' }), results: {}, dispatches: [], onDispatch: () => ({ status: 'ok' }) };
  await ctx.route('https://api.github.com/**', async (route) => {
    const req = route.request(), u = new URL(req.url());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    let r;
    if (u.pathname === '/repos/owner-x/repo-y/contents/out/briefing.json') r = { status: 200, body: JSON.stringify(brief) };
    else if (u.pathname === '/repos/owner-x/repo-y/contents/out/calendar.json') r = mock.calendar();
    else if (u.pathname === '/repos/owner-x/repo-y/actions/workflows/remote.yml/dispatches' && req.method() === 'POST') {
      const b = JSON.parse(req.postData());
      mock.dispatches.push({ action: b.inputs.action, payload: JSON.parse(b.inputs.payload) });
      mock.results[b.inputs.request_id] = { action: b.inputs.action, result: mock.onDispatch(b.inputs.action, JSON.parse(b.inputs.payload)), polls: 0 };
      r = { status: 204, body: '' };
    } else if (u.pathname.startsWith('/repos/owner-x/repo-y/contents/remote/')) {
      const e = mock.results[u.pathname.split('/').pop().replace('.json', '')];
      if (!e || ++e.polls <= 1) r = { status: 404, body: '{}' };
      else r = { status: 200, body: JSON.stringify(Object.assign({ request_id: 'x', action: e.action, error: '', finished_at: iso(0) }, e.result)) };
    } else { problems.push('states: unexpected path ' + u.pathname); r = { status: 404, body: '{}' }; }
    await route.fulfill({ status: r.status, headers: cors, body: r.body });
  });
  // no calendar yet: say what to do, and Rebuild now makes one
  await page.goto(base + '/index.html#/calendar');
  await page.waitForSelector('#cal-none');
  assert.strictEqual(await page.textContent('#cal-none .empty'), 'No calendar yet.');
  assert(/tap Rebuild now/.test(await page.textContent('#cal-none .lede')));
  assert.strictEqual(await page.locator('#view [role=alert]').count(), 0, 'not an error');
  mock.onDispatch = (a) => { if (a === 'refresh') mock.calendar = () => ({ status: 200, body: demoJson }); return { status: 'ok' }; };
  await page.click('#cal-rebuild');
  await page.waitForSelector('#cal-rebuildprog');
  assert(/Rebuilding your brief/.test(await page.textContent('#cal-rebuildprog')));
  await page.waitForSelector('#cal-board', { timeout: 20000 });
  assert.deepStrictEqual(mock.dispatches.map((d) => d.action), ['refresh']);
  // an old calendar, a source that could not be read, an untrusted title
  const cal = JSON.parse(demoJson);
  const evil = '<img src=x onerror=alert(1)>';
  cal.generated_at = new Date(NOW.getTime() - 30 * 3600000).toISOString();
  cal.notices = ['Could not read iCloud calendar: sign-in failed (check the Apple ID and app-specific password).'];
  cal.events.push({ id: 'e-0123456789ab', title: evil, start: '2026-12-15T12:00:00-06:00', end: '2026-12-15T12:30:00-06:00', all_day: false, location: '<b>bold</b>', lanes: ['chris'], source_keys: [cal.sources[0].key], who: 'me', my_day: true, busy: true, recurring: false, muted: false, link: 'javascript:alert(1)' });
  mock.calendar = () => ({ status: 200, body: JSON.stringify(cal) });
  await page.evaluate(() => MD.calendar.reload());
  await page.waitForSelector('#cal-stale');
  assert(/This calendar was made .*Rebuild now for a fresh one\./.test(await page.textContent('#cal-stale')), 'a gentle note about an old calendar');
  assert.strictEqual(await page.getAttribute('#cal-stale', 'role'), null, 'gentle: not an alert');
  assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#cal-notices li')].map((l) => l.textContent)), cal.notices);
  const t = await page.evaluate(() => { const e = document.querySelector('.cal-event[data-event-id="e-0123456789ab"]'); return [e.querySelector('.t').textContent, document.querySelectorAll('#view img, #view b').length]; });
  assert.deepStrictEqual(t, [evil, 0], 'the title is text in Lanes');
  await page.click('.cal-seg button[data-view=agenda]');
  assert.deepStrictEqual(await page.evaluate(() => { const e = document.querySelector('.cal-event[data-event-id="e-0123456789ab"]'); return [e.querySelector('.title').textContent, e.querySelector('.where').textContent, document.querySelectorAll('#view img, #view b').length]; }), [evil, '<b>bold</b>', 0], 'and in Agenda');
  await page.click('.cal-event[data-event-id="e-0123456789ab"]');
  assert.deepStrictEqual(await page.evaluate(() => [document.getElementById('cal-sheet-h').textContent, document.querySelectorAll('#sheetroot img, #sheetroot b').length, !!document.getElementById('cal-open-google')]), [evil, 0, false], 'and in the sheet');
  await page.keyboard.press('Escape');
  // the calendar could not be read again: the last one stays, with a quiet note
  mock.calendar = () => ({ status: 500, body: '{}' });
  await page.evaluate(() => MD.calendar.reload());
  await page.waitForSelector('#cal-readerr');
  assert.strictEqual(await page.locator('#cal-board .cal-event').count() > 0, true, 'the board stays');
  mock.calendar = () => ({ status: 200, body: demoJson });
  await page.evaluate(() => MD.calendar.reload());
  await page.waitForSelector('#cal-readerr', { state: 'detached' });
  // through the real dispatch: Fine this time + Never flag this = ONE calendar_prefs
  mock.dispatches = [];
  const answer = JSON.parse(demoJson);
  mock.onDispatch = (a, p) => {
    if (a !== 'calendar_prefs') return { status: 'ok' };
    answer.conflicts.forEach((c) => { if ((p.acknowledge || []).includes(c.id)) c.acknowledged = true; });
    return { status: 'ok', prefs: { assignments: {}, acknowledged: p.acknowledge || [], muted: ['scout troop 123'] }, calendar: answer };
  };
  await page.click('.cal-seg button[data-view=lanes]');
  await page.click('.cal-conflict[data-kind=nobody_free] .cal-ack');
  await page.click('#cal-x-all');
  await page.click('.cal-conflict[data-kind=same_event] .cal-ack');
  await until(() => mock.dispatches.length >= 1, 'calendar_prefs dispatched', 6000);
  await page.waitForTimeout(2500);
  assert.strictEqual(mock.dispatches.length, 1, 'one request for both choices');
  assert.strictEqual(mock.dispatches[0].action, 'calendar_prefs');
  assert.strictEqual(mock.dispatches[0].payload.acknowledge.length, 2);
  await until(() => page.evaluate(() => document.getElementById('live').textContent === 'Your calendar choices are saved.'), 'saved', 15000);
  await ctx.close();
  // not set up on this device
  const c2 = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: ZONE });
  const p2 = await c2.newPage(); await initPage(p2); watch(p2, 'unset', true);
  await c2.route('https://api.github.com/**', (r) => { problems.push('unset: a request went out'); r.abort(); });
  await p2.goto(base + '/index.html#/calendar');
  await p2.waitForSelector('#cal .lede');
  assert(/Connect this device in Settings first/.test(await p2.textContent('#cal .lede')));
  await c2.close();
}

/* ------------------------------------------------------------------ contrast in every palette, and screenshots ------------------------------------------------------------------ */
async function contrastAndShots(browser) {
  for (const theme of THEMES) for (const scheme of ['light', 'dark']) {
    const tag = theme + '-' + scheme;
    const { ctx, page } = await openDemo(browser, 'contrast-' + tag, { theme, scheme });
    const v = await page.evaluate(auditVars);
    assert.deepStrictEqual(v.bad, [], tag + ' theme pairs');
    const audit = async (what) => { const r = await page.evaluate(auditDom); assert.deepStrictEqual(r.bad, [], tag + ' ' + what); assert.add(r.n); };
    await audit('lanes');
    await page.click('#cal-x-all'); await audit('overlaps, all');
    await page.click('.cal-seg button[data-view=agenda]'); await audit('agenda');
    await pickDay(page, day(4)); await audit('agenda, acknowledged');
    await page.click('[data-find="days:today"]'); await page.click('#cal-find-time .cal-slot >> nth=0 >> .cal-pick'); await audit('find a time, picked');
    await page.click('.cal-event >> nth=0'); await page.waitForSelector('#cal-event-sheet'); await page.waitForTimeout(500); await audit('event sheet');
    await page.keyboard.press('Escape');
    await page.click('.cal-conflict:not(.ack) .cal-ack >> nth=0'); await page.waitForTimeout(400); await audit('toast');
    await ctx.close();
  }
  // screenshots: a busy day in Lanes and Agenda, the overlaps list, an event sheet, Find a time with results
  const SIZES = [[{ width: 390, height: 844 }, 'light'], [{ width: 390, height: 844 }, 'dark'], [{ width: 320, height: 640 }, 'light'], [{ width: 1280, height: 800 }, 'light']];
  for (const [vp, scheme] of SIZES) {
    const s = sizeTag(vp, scheme), wide = vp.width >= 900;
    const { ctx, page } = await openDemo(browser, 'shots-' + s, { viewport: vp, scheme });
    const to = async (sel, dy) => page.evaluate((a) => { const el = document.querySelector(a[0]); const pane = document.getElementById('pane-list'); const y = el.getBoundingClientRect().top - (a[1] || 0); if (getComputedStyle(pane).overflowY === 'auto') pane.scrollTop += y - pane.getBoundingClientRect().top; else window.scrollBy(0, y); }, [sel, dy]);
    await to('#cal-day-h', 70); await shot(page, s + '-1-lanes-today');
    await page.evaluate(() => { const g = document.querySelector('.cal-grid'), pane = document.getElementById('pane-list'); const y = g.getBoundingClientRect().top + 600; if (getComputedStyle(pane).overflowY === 'auto') pane.scrollTop += y - 400; else window.scrollBy(0, y - 400); });
    await shot(page, s + '-2-lanes-evening');
    await page.click('.cal-seg button[data-view=agenda]'); await to('#cal-board', 140); await shot(page, s + '-3-agenda');
    await page.click('.cal-seg button[data-view=lanes]');
    await page.click('#cal-x-all'); await to(wide ? '#cal-strip' : '#cal-overlaps', 70); await shot(page, s + '-4-overlaps');
    await page.click('#cal-x-day');
    await page.click('[data-find="days:week"]'); await page.click('#cal-find-time .cal-slot >> nth=0 >> .cal-pick'); await page.click('#cal-find-time .cal-slot >> nth=2 >> .cal-pick');
    await page.evaluate(() => { const el = document.getElementById('cal-find-time'); if (MD.ui.wide()) document.querySelector('.cal-side').scrollTop = el.offsetTop - 20; else window.scrollBy(0, el.getBoundingClientRect().top - 70); });
    await shot(page, s + '-5-find');
    await to('#cal-day-h', 70);
    await page.click('.cal-blk[data-lane=wlhtn] >> nth=1');
    if (!wide) await page.waitForSelector('#cal-event-sheet'); else await page.waitForSelector('#cal-detail');
    await page.waitForTimeout(500);
    await shot(page, s + '-6-event');
    if (!wide) await page.keyboard.press('Escape');
    await pickDay(page, day(6)); await page.click('.cal-conflict[data-kind=same_event] .cal-mute'); await page.waitForSelector('#cal-which'); await page.waitForTimeout(500);
    await shot(page, s + '-7-which');
    await ctx.close();
  }
}

(async () => {
  const { server, base } = await serveApp();
  HTTP_BASE = base;
  const browser = await chromium.launch();
  const { ctx, page } = await openDemo(browser, 'calendar-json', { hash: '' });
  const json = await page.evaluate(() => JSON.stringify(MD.demo.calendar()));
  await ctx.close();
  await tabAndStrip(browser);
  await views(browser);
  await filters(browser);
  await detail(browser);
  await overlaps(browser);
  await findTime(browser);
  await further(browser);
  await states(browser, base, json);
  await contrastAndShots(browser);
  await browser.close(); server.close();
  if (problems.length) { console.log('PROBLEMS (' + problems.length + '):\n' + [...new Set(problems)].join('\n')); process.exit(1); }
  console.log('screenshots: ' + shots.length + ' in ' + SHOTS);
  console.log('calendar suite OK: ' + assert.count() + ' checks, 0 console errors, 0 CSP violations');
})().catch((e) => { console.error('FAILED', e); console.log([...new Set(problems)].join('\n')); process.exit(1); });
