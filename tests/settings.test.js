// Settings > Calendars (grouping by where each calendar lives, a calendar that could not be read, the lane picker
// saved through calendar_prefs with the board changing at once, muted titles with "Flag again"), the engine checklist
// per calendar, the guide (once on first use, again from Settings, plain words), and contrast for Today and Settings
// in all six palettes, light and dark. Screenshots go to SHOTS (settings-*.png, guide-*.png).
const { chromium } = require('playwright');
const path = require('path');
const { appUrl, SHOTS, counter, auditDom, auditVars } = require('./lib.js');

const assert = counter();
const problems = [];
const DEMO_URL = appUrl('?demo=1');
const THEMES = ['wlh', 'pasture', 'creek', 'oak', 'winter', 'redbud'];
const NOW = new Date('2026-12-15T09:00:00-06:00');

function watch(page, tag) {
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(tag + ' console.' + m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => problems.push(tag + ' pageerror: ' + e.message));
  page.on('request', (r) => { const u = r.url(); if (!/^(file:|data:)/.test(u)) problems.push(tag + ' unexpected request: ' + u); });
}
async function open(browser, tag, opt) {
  opt = opt || {};
  const ctx = await browser.newContext({ viewport: opt.viewport || { width: 390, height: 844 }, deviceScaleFactor: 1, timezoneId: 'America/Chicago', colorScheme: opt.scheme || 'light', reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.addInitScript((o) => {
    if (!o.intro) localStorage.setItem('md.intro', '1');
    if (o.theme) localStorage.setItem('md.theme', o.theme);
    document.addEventListener('securitypolicyviolation', (e) => console.error('CSP violation: ' + e.violatedDirective + ' ' + e.blockedURI));
  }, { intro: !!opt.intro, theme: opt.theme || '' });
  watch(page, tag);
  await page.clock.install({ time: NOW });
  await page.goto(DEMO_URL + (opt.hash || ''));
  await page.clock.runFor(1500);
  await page.waitForFunction(() => window.MD && MD.state.calendarStatus === 'ok' && MD.state.briefStatus === 'ok');
  return { ctx, page };
}
const text = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((e) => e.textContent.replace(/\s+/g, ' ').trim()), sel);
const shot = (page, name, full) => page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: !!full });
async function contrast(page, tag) { const r = await page.evaluate(auditDom); assert.add(r.n); r.bad.forEach((b) => problems.push(tag + ' contrast: ' + b)); }
const plain = (t) => !/[—!]/.test(t);

/* ------------------------------------------------ Settings > Calendars ------------------------------------------------ */
async function calendars(browser) {
  const { ctx, page } = await open(browser, 'calendars', { hash: '#/settings' });
  await page.waitForSelector('#calendars-list');
  // grouped by where each calendar lives: Google accounts, then iCloud, then feeds
  assert.deepStrictEqual(await text(page, '#calendars-list .cal-group'), ['Google: We Live Here', 'Google: Church', 'Google: Brokerage', 'iCloud', 'Calendar feeds']);
  const rows = await page.evaluate(() => [...document.querySelectorAll('#calendars-list .cal-source')].map((r) => [r.getAttribute('data-source-key'), r.querySelector('.cs-name').textContent, r.querySelector('select').value]));
  const board = await page.evaluate(() => MD.calendar.get().sources.map((s) => [s.key, 'Lane for ' + s.name, s.lane]));
  assert.deepStrictEqual(rows.slice().sort(), board.slice().sort(), 'every source of the calendar object, with its lane');
  assert.strictEqual(rows.length, 8);
  // each picker offers every lane, Other and Hidden, and is labelled by the calendar's name
  assert.deepStrictEqual(await text(page, '.cal-source[data-source-key="g-77aa0b1c2d"] option'), ['Chris', 'FPSH', 'WLHTN', 'Family', 'Paula', 'Other', 'Hidden']);
  assert.strictEqual(await page.evaluate(() => document.querySelector('label[for="lane-g-77aa0b1c2d"]').textContent), 'Lane for Brokerage Team');
  // the feed that could not be read says why
  assert.deepStrictEqual(await text(page, '.cal-source.bad .cs-problem'), ['Could not read this calendar feed: the address did not answer.']);
  assert.strictEqual(await page.getAttribute('.cal-source.bad', 'data-source-key'), 'ics-0');
  assert.deepStrictEqual(await text(page, '.cal-source[data-source-key="g-1122334455"] .cs-detail'), ['Hidden. Its events are left out.']);
  // the five lanes in plain words, from their roles
  assert.deepStrictEqual(await text(page, '#lane-roles dt'), ['Chris', 'FPSH', 'WLHTN', 'Family', 'Paula']);
  const roles = await text(page, '#lane-roles dd');
  assert(roles[2].includes('you and Paula are both due at') && roles[4].startsWith('Paula') && roles[4].includes('information only'), 'roles: ' + roles);
  assert(roles.every(plain), 'no em-dashes or exclamation marks');
  assert.strictEqual(await page.evaluate(() => document.querySelector('#lane-roles dt .dot').className), 'dot k0');
  assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#lane-roles dt .dot')[4].className), 'dot ring info', "Paula's lane is the quiet ring");
  // touch targets
  const small = await page.evaluate(() => [...document.querySelectorAll('#view button, #view a, #view select')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 43.5).map((e) => (e.id || e.className) + ':' + e.getBoundingClientRect().height));
  assert.deepStrictEqual(small, [], 'touch targets');
  await contrast(page, 'calendars');
  await page.evaluate(() => document.getElementById('calendars-list').scrollIntoView());
  await shot(page, 'settings-calendars-390');

  // changing a lane: the board changes at once, and one calendar_prefs carries the assignment
  await page.evaluate(() => {
    window.__calls = [];
    const real = MD.demo.get('calendar_prefs');
    MD.demo.answer('calendar_prefs', (p) => { window.__calls.push(JSON.parse(JSON.stringify(p))); return real(p); }, { delay: 600 });
  });
  const team = () => page.evaluate(() => MD.calendar.get().events.filter((e) => e.title === 'Team meeting')[0]);
  assert.deepStrictEqual((await team()).lanes, ['other'], 'the brokerage calendar starts under Other');
  await page.focus('#lane-g-77aa0b1c2d'); await page.selectOption('#lane-g-77aa0b1c2d', 'chris');
  const t1 = await team();
  assert.deepStrictEqual([t1.lanes, t1.my_day, t1.who], [['chris'], true, 'me'], 'the board in state changed at once');
  assert.strictEqual(await page.evaluate(() => MD.calendar.source('g-77aa0b1c2d').lane), 'chris');
  assert.strictEqual(await page.inputValue('#lane-g-77aa0b1c2d'), 'chris', 'the picker keeps the choice through the repaint');
  assert.strictEqual(await page.evaluate(() => document.activeElement && document.activeElement.id), 'lane-g-77aa0b1c2d', 'focus stays on the picker');
  assert.strictEqual(await page.evaluate(() => window.__calls.length), 0, 'gathering');
  // a second change close behind goes in the same request
  await page.selectOption('#lane-g-1122334455', 'family');
  assert.strictEqual(await page.evaluate(() => MD.calendar.source('g-1122334455').lane), 'family', 'the source moves at once (its events come with the engine\'s answer: hidden ones are not on the board)');
  await page.clock.runFor(1600); await page.clock.runFor(800);
  await page.waitForFunction(() => MD.state.prefsSave.pending === 0 && !MD.state.prefsSave.saving);
  assert.deepStrictEqual(await page.evaluate(() => window.__calls), [{ assignments: { 'g-77aa0b1c2d': 'chris', 'g-1122334455': 'family' } }], 'one batched calendar_prefs');
  assert.deepStrictEqual((await team()).lanes, ['chris'], 'the engine agrees');
  assert(await page.evaluate(() => MD.calendar.get().events.some((e) => e.title === 'Sample Holiday')), 'the holiday calendar\'s events arrive with the answer');
  // Today follows: tomorrow's team meeting is now in his day
  await page.click('#tabbar button[data-tab=today]'); await page.waitForSelector('#myday-tomorrow');
  assert((await text(page, '#myday-tomorrow .myday-event .title')).includes('Team meeting'), 'Today shows the new lane');
  // muted titles: listed, and "Flag again" unmutes at once
  await page.click('#btn-settings'); await page.waitForSelector('#muted-titles');
  assert.deepStrictEqual(await text(page, '#muted-titles li .mt'), ['Scout troop 123'], 'shown as the event is titled, the same as on the Calendar tab');
  assert.strictEqual(await page.getAttribute('#muted-titles li button', 'aria-label'), 'Flag Scout troop 123 again');
  await page.click('#muted-titles li button');
  assert.strictEqual(await page.evaluate(() => MD.calendar.get().events.filter((e) => e.title === 'Scout troop 123').every((e) => !e.muted)), true, 'unmuted at once');
  assert.deepStrictEqual(await text(page, '#muted-titles .small'), ['Nothing is muted. Every event can be flagged in an overlap.']);
  await page.clock.runFor(1600); await page.clock.runFor(800);
  await page.waitForFunction(() => MD.state.prefsSave.pending === 0 && !MD.state.prefsSave.saving);
  assert.deepStrictEqual(await page.evaluate(() => window.__calls.slice(1)), [{ unmute: ['scout troop 123'] }]);
  // a failed save is put back and said plainly
  await page.evaluate(() => MD.demo.answer('calendar_prefs', () => ({ status: 'error', error: 'The engine could not save calendar_prefs.json.' }), { delay: 300 }));
  await page.selectOption('#lane-ic-1d2e3f4a5b', 'hidden');
  assert.strictEqual(await page.evaluate(() => MD.calendar.source('ic-1d2e3f4a5b').lane), 'hidden');
  await page.clock.runFor(1600); await page.clock.runFor(800);
  await page.waitForSelector('#calendars-box .callout');
  assert.strictEqual(await page.evaluate(() => MD.calendar.source('ic-1d2e3f4a5b').lane), 'paula', 'put back');
  assert.strictEqual(await page.inputValue('#lane-ic-1d2e3f4a5b'), 'paula');
  // the engine checklist lists each calendar with its lane
  await page.click('#checksetup'); await page.clock.runFor(2500); await page.waitForSelector('#checklist');
  const cl = await page.textContent('#checklist');
  for (const s of ['Calendars', 'FPSH Public Calendar', 'Connected. On the FPSH lane.', 'Could not read this calendar feed: the address did not answer. On the Family lane.']) assert(cl.includes(s), 'checklist has ' + s);
  await ctx.close();

  // the same section at the other sizes, light and dark
  for (const [vp, scheme, name] of [[{ width: 390, height: 844 }, 'dark', 'settings-calendars-390-dark'], [{ width: 320, height: 640 }, 'light', 'settings-calendars-320'], [{ width: 1280, height: 800 }, 'light', 'settings-calendars-1280']]) {
    const o = await open(browser, name, { viewport: vp, scheme, hash: '#/settings' });
    await o.page.waitForSelector('#calendars-list');
    assert(await o.page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), name + ' no sideways scroll');
    await contrast(o.page, name);
    await o.page.evaluate(() => document.getElementById('h-cals').scrollIntoView());
    await shot(o.page, name);
    await o.ctx.close();
  }
}

/* ------------------------------------------------ a calendar the engine could not place ------------------------------------------------ */
// One line on Today and on Calendar says which calendar is on no lane (it is read, but kept out of his day and out of
// every overlap), with the two things he can do about it. Giving it a lane in Settings takes the line away everywhere.
async function unplaced(browser) {
  const { ctx, page } = await open(browser, 'unplaced', {});
  await page.waitForSelector('#myday');
  const src = await page.evaluate(() => MD.calendar.unplaced().map((s) => [s.key, s.name, s.lane]));
  assert.strictEqual(src.length, 1, 'the demo has one calendar on no lane: ' + JSON.stringify(src));
  assert.deepStrictEqual(await text(page, '#unplaced .body > div:first-child'), [src[0][1] + ' is not on a lane yet, so it is not part of your day or your overlaps.']);
  assert.deepStrictEqual(await text(page, '#unplaced button'), ['Give it a lane', 'Leave it off']);
  assert(plain(await page.textContent('#unplaced')), 'plain words');
  await contrast(page, 'unplaced today');
  await shot(page, 'settings-unplaced-today');
  // the same line on the Calendar tab
  await page.evaluate(() => { location.hash = '#/calendar'; }); await page.waitForSelector('#cal-board');
  assert.strictEqual(await page.textContent('#unplaced .body > div:first-child'), src[0][1] + ' is not on a lane yet, so it is not part of your day or your overlaps.');
  // "Give it a lane" opens Settings at Your calendars, with the heading in focus
  await page.click('#unplaced-go'); await page.waitForSelector('#calendars-list'); await page.clock.runFor(50);
  assert.strictEqual(await page.evaluate(() => location.hash), '#/settings');
  assert.strictEqual(await page.evaluate(() => document.activeElement && document.activeElement.id), 'h-cals', 'focus is on the Calendars heading');
  assert(await page.evaluate(() => { const r = document.getElementById('h-cals').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight / 2; }), 'and it is in view');
  // giving it a lane there takes the line away on Today and on Calendar at once
  await page.selectOption('.cal-source[data-source-key="' + src[0][0] + '"] select', 'chris');
  await page.evaluate(() => { location.hash = '#/today'; }); await page.waitForSelector('#myday');
  assert.strictEqual(await page.locator('#unplaced').count(), 0, 'placed: nothing to say on Today');
  await page.evaluate(() => { location.hash = '#/calendar'; }); await page.waitForSelector('#cal-board');
  assert.strictEqual(await page.locator('#unplaced').count(), 0, 'nor on Calendar');
  // back to Other, then "Leave it off": he is not told again, on either screen, and Settings still lists it under Other
  await page.evaluate(() => { location.hash = '#/settings'; }); await page.waitForSelector('#calendars-list');
  await page.selectOption('.cal-source[data-source-key="' + src[0][0] + '"] select', 'other');
  await page.evaluate(() => { location.hash = '#/today'; }); await page.waitForSelector('#unplaced');
  await page.click('#unplaced-leave');
  assert.strictEqual(await page.locator('#unplaced').count(), 0, 'left off: the line goes at once');
  await page.evaluate(() => { location.hash = '#/calendar'; }); await page.waitForSelector('#cal-board');
  assert.strictEqual(await page.locator('#unplaced').count(), 0);
  assert.deepStrictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('wlhdemo.cal.leftoff'))), [src[0][0]], 'remembered on this device by its key, nothing else');
  await page.evaluate(() => { location.hash = '#/settings'; }); await page.waitForSelector('#calendars-list');
  assert.strictEqual(await page.inputValue('.cal-source[data-source-key="' + src[0][0] + '"] select'), 'other', 'still there to be given a lane');
  // two of them: named in one sentence
  await page.evaluate(() => { localStorage.removeItem('wlhdemo.cal.leftoff'); const c = MD.calendar.get(); MD.calendar.savePrefs({ assignments: { [c.sources.filter((s) => s.provider === 'icloud')[0].key]: 'other' } }); });
  await page.evaluate(() => { location.hash = '#/today'; }); await page.waitForSelector('#unplaced');
  assert(/^Two calendars are not on a lane yet, so they are not part of your day or your overlaps: .+ and .+\.$/.test(await page.textContent('#unplaced .body > div:first-child')), await page.textContent('#unplaced .body > div:first-child'));
  assert.deepStrictEqual(await text(page, '#unplaced button'), ['Give them a lane', 'Leave them off']);
  await ctx.close();
}

/* ------------------------------------------------ first run on an iPhone, in Safari ------------------------------------------------ */
// In a Safari tab on an iPhone (navigator.standalone is false there and nowhere else) the Welcome screen says to add
// the app to the Home Screen before the token is typed: the Home Screen app keeps its own storage.
async function iphoneFirstRun(browser) {
  for (const [name, standalone, want] of [['safari tab', false, true], ['home screen app', true, false], ['not an iPhone', undefined, false]]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.addInitScript((s) => {
      localStorage.setItem('md.intro', '1');
      if (s !== null) Object.defineProperty(Navigator.prototype, 'standalone', { get: () => s, configurable: true });
      document.addEventListener('securitypolicyviolation', (e) => console.error('CSP violation: ' + e.violatedDirective + ' ' + e.blockedURI));
    }, standalone === undefined ? null : standalone);
    watch(page, 'first-run ' + name);
    await page.goto(DEMO_URL.replace('?demo=1', '') + '#/settings');
    await page.waitForSelector('#s-token');
    assert.strictEqual(await page.locator('#homefirst').count(), want ? 1 : 0, name + ': the Home Screen note shows only in a Safari tab on an iPhone');
    if (want) {
      const t = await page.textContent('#homefirst');
      for (const s of ['On your iPhone, do this first', 'Add Morning Desk to your Home Screen', 'enter these settings there', 'separate storage']) assert(t.includes(s), 'first run says: ' + s);
      assert(plain(t), 'plain words');
      assert(await page.evaluate(() => document.getElementById('homefirst').getBoundingClientRect().top < document.getElementById('s-token').getBoundingClientRect().top), 'it comes before the token box');
      await contrast(page, 'first run');
      await shot(page, 'settings-first-run-iphone');
      await page.click('#homefirst-how'); await page.waitForSelector('#intro[data-panel="home"]');
      assert((await page.textContent('#intro')).includes('Add to Home Screen'), 'Show me how opens the guide at the Home Screen steps');
      await page.keyboard.press('Escape');
    }
    await ctx.close();
  }
}

/* ------------------------------------------------ no calendar yet; untrusted names ------------------------------------------------ */
async function noBoard(browser) {
  const { ctx, page } = await open(browser, 'noboard', { hash: '#/settings' });
  const HOSTILE = '<img src=x onerror="window.__pwned=1">Feed';
  await page.evaluate((hostile) => {
    const c = MD.calendar.get();
    MD.state.calendar.sources.filter((s) => s.key === 'ics-0')[0].name = hostile;
    MD.state.calendar.sources.filter((s) => s.key === 'ics-0')[0].problem = '<b>bad</b>';
    MD.emit('calendar', { source: 'load', ok: true });
    return c.today;
  }, HOSTILE);
  assert.deepStrictEqual(await text(page, '.cal-source[data-source-key="ics-0"] .cs-name'), ['Lane for ' + HOSTILE], 'untrusted names render as text');
  assert.deepStrictEqual(await text(page, '.cal-source[data-source-key="ics-0"] .cs-problem'), ['<b>bad</b>']);
  assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#view img, #view b').length), 0);
  assert.strictEqual(await page.evaluate(() => window.__pwned), undefined);
  await page.evaluate(() => { MD.state.calendar = null; MD.state.calendarStatus = 'none'; MD.emit('calendar', { source: 'load', ok: true }); });
  assert.deepStrictEqual(await text(page, '#calendars-none'), ['Your calendars are not on one board yet. They arrive with the next brief, or tap Rebuild now on Today.']);
  await ctx.close();
}

/* ------------------------------------------------ the guide ------------------------------------------------ */
async function guide(browser) {
  for (const [vp, scheme, name] of [[{ width: 390, height: 844 }, 'light', '390'], [{ width: 390, height: 844 }, 'dark', '390-dark'], [{ width: 320, height: 640 }, 'light', '320'], [{ width: 1280, height: 800 }, 'light', '1280']]) {
    const { ctx, page } = await open(browser, 'guide-' + name, { viewport: vp, scheme, intro: true });
    await page.waitForSelector('#intro');
    assert.strictEqual(await page.getAttribute('#intro', 'data-panel'), 'rhythm', 'opens on first use, on the rhythm');
    // on first use the brief may not be read yet, so the times are left out rather than guessed
    const whens = await text(page, '#intro .gd-when');
    assert.deepStrictEqual(whens.map((w) => w.replace(/ after the .*$/, '')), ['Morning', 'Midday', 'Late afternoon'], 'three visits');
    const visits = await page.evaluate(() => [...document.querySelectorAll('#intro .gd-visit')].map((v) => v.querySelectorAll('p').length));
    assert.deepStrictEqual(visits, [2, 2, 2], 'two sentences each');
    const t1 = await page.textContent('#intro');
    assert(/My day/.test(t1) && /overlaps/.test(t1) && /reply run/.test(t1) && /texts/.test(t1) && /waiting on/.test(t1) && /tomorrow/.test(t1), 'the three touchpoints');
    assert(plain(t1), 'no em-dashes or exclamation marks');
    await contrast(page, 'guide ' + name);
    await shot(page, 'guide-' + name);
    if (name !== '390') { await ctx.close(); continue; }
    await page.click('#intronext');
    assert.strictEqual(await page.getAttribute('#intro', 'data-panel'), 'promises');
    const t2 = await page.textContent('#intro');
    assert(/press Send now/.test(t2) && /will not send another/.test(t2) && /never changed/.test(t2) && plain(t2), 'the standing promises');
    await contrast(page, 'guide promises');
    await shot(page, 'guide-390-promises');
    await page.click('#intronext'); await page.click('#intronext');
    assert.strictEqual(await page.locator('#intro').count(), 0);
    // once only
    await page.reload(); await page.clock.runFor(1500); await page.waitForSelector('#myday');
    assert.strictEqual(await page.locator('#intro').count(), 0, 'shown once');
    // again from Settings: "How this works"
    await page.click('#btn-settings'); await page.waitForSelector('#howto');
    assert.deepStrictEqual(await text(page, '#howto h2'), ['How this works']);
    await page.click('#showintro'); await page.waitForSelector('#intro');
    assert.strictEqual(await page.getAttribute('#intro', 'data-panel'), 'rhythm');
    assert.deepStrictEqual(await text(page, '#intro .gd-when'), ['Morning after the 6:30 brief', 'Midday after the 11:30 brief', 'Late afternoon after the 3:30 brief'], 'timed by the brief\'s slots');
    await page.keyboard.press('Escape');
    assert.strictEqual(await page.locator('#intro').count(), 0);
    await ctx.close();
  }
}

/* ------------------------------------------------ six palettes, light and dark ------------------------------------------------ */
async function palettes(browser) {
  for (const theme of THEMES) for (const scheme of ['light', 'dark']) {
    const tag = theme + '-' + scheme;
    const { ctx, page } = await open(browser, tag, { theme, scheme });
    await page.waitForSelector('#myday');
    assert.strictEqual(await page.getAttribute('html', 'data-theme'), theme);
    const v = await page.evaluate(auditVars); assert.add(v.n); v.bad.forEach((b) => problems.push(tag + ' ' + b));
    // the five lane dots plus "other" are told apart: four colours, Paula's quiet ring, Other's hollow square
    const dots = await page.evaluate(() => ['chris', 'fpsh', 'wlhtn', 'family', 'paula', 'other'].map((k) => { const t = MD.ui.laneTag(k); document.body.appendChild(t); const d = t.querySelector('.dot'), cs = getComputedStyle(d); const r = [d.className, cs.backgroundColor, cs.boxShadow]; t.remove(); return r; }));
    assert.deepStrictEqual(dots.map((d) => d[0]), ['dot k0', 'dot k1', 'dot k2', 'dot k3', 'dot ring info', 'dot none']);
    assert.strictEqual(new Set(dots.slice(0, 4).map((d) => d[1])).size, 4, tag + ' four different lane colours');
    assert(dots.slice(4).every((d) => /rgba\(0, 0, 0, 0\)|transparent/.test(d[1]) && d[2] !== 'none'), tag + ' Paula and Other are outlines, quieter than the filled lanes');
    await contrast(page, tag + ' today');
    await page.evaluate(() => { document.querySelector('.myday-overlap .ovl-ack').click(); });
    await contrast(page, tag + ' today undo');
    await page.click('#btn-settings'); await page.waitForSelector('#calendars-list');
    await contrast(page, tag + ' settings');
    if (theme !== 'wlh') await page.evaluate(() => document.getElementById('h-cals').scrollIntoView());
    if (scheme === 'dark' || theme === 'redbud') await shot(page, 'settings-' + tag);
    await ctx.close();
  }
}

(async () => {
  const browser = await chromium.launch();
  await calendars(browser);
  await unplaced(browser);
  await iphoneFirstRun(browser);
  await noBoard(browser);
  await guide(browser);
  await palettes(browser);
  await browser.close();
  if (problems.length) { console.log('PROBLEMS (' + problems.length + '):\n' + [...new Set(problems)].join('\n')); process.exit(1); }
  console.log('settings suite OK: ' + assert.count() + ' checks, 0 console errors, 0 CSP violations');
})().catch((e) => { console.error('FAILED', e); console.log([...new Set(problems)].join('\n')); process.exit(1); });
