// Today ("My day"), the tab bar and the gear: the demo board with the clock fixed at several times of day (Chicago),
// overlaps settled from Today (at once, one batched calendar_prefs, undo), reply windows against hand-worked answers,
// the links to Calendar and Replies, and, against a mocked api.github.com, the 1.1 fallback with no calendar object,
// an empty day and untrusted text. Screenshots go to SHOTS (today-*.png).
const { chromium } = require('playwright');
const path = require('path');
const { appUrl, serveApp, SHOTS, counter, auditDom } = require('./lib.js');

const assert = counter();
const problems = [];
const DEMO_URL = appUrl('?demo=1');
const TOKEN = 'github_pat_TODAYTEST123';
const DAY = '2026-12-15';                     // a Tuesday; the demo builds its fortnight from whatever "today" is
const at = (hhmm) => new Date(DAY + 'T' + hhmm + ':00-06:00');

function watch(page, tag, allowFailedLoads) {
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    if (allowFailedLoads && /Failed to load resource/.test(m.text())) return;
    problems.push(tag + ' console.' + m.type() + ': ' + m.text());
  });
  page.on('pageerror', (e) => problems.push(tag + ' pageerror: ' + e.message));
  page.on('request', (r) => { const u = r.url(); if (!/^(file:|data:|http:\/\/localhost:|https:\/\/api\.github\.com\/)/.test(u)) problems.push(tag + ' unexpected request: ' + u); });
}
async function openAt(browser, tag, hhmm, opt) {
  opt = opt || {};
  const ctx = await browser.newContext({ viewport: opt.viewport || { width: 390, height: 844 }, deviceScaleFactor: 1, timezoneId: 'America/Chicago', colorScheme: opt.scheme || 'light', reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('md.intro', '1');
    document.addEventListener('securitypolicyviolation', (e) => console.error('CSP violation: ' + e.violatedDirective + ' ' + e.blockedURI));
  });
  watch(page, tag);
  await page.clock.install({ time: at(hhmm) });
  await page.goto(DEMO_URL + (opt.hash || ''));
  await page.clock.runFor(1500);
  await page.waitForFunction(() => window.MD && MD.state.calendarStatus === 'ok' && MD.state.briefStatus === 'ok' && !MD.state.refreshing);
  await page.waitForSelector('#myday');
  return { ctx, page };
}
const text = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((e) => e.textContent.replace(/\s+/g, ' ').trim()), sel);
const shot = (page, name, full) => page.screenshot({ path: path.join(SHOTS, 'today-' + name + '.png'), fullPage: !!full });

/* ------------------------------------------------ tab bar and gear ------------------------------------------------ */
async function tabBar(browser) {
  for (const vp of [{ width: 390, height: 844 }, { width: 320, height: 640 }, { width: 1280, height: 800 }]) {
    const tag = 'tabbar-' + vp.width;
    const { ctx, page } = await openAt(browser, tag, '09:00', { viewport: vp });
    const bar = () => page.evaluate(() => [...document.querySelectorAll('#tabbar button')].map((b) => b.getAttribute('data-tab')));
    // the merged app: the four tabs of CONTRACT-1.2 section 11, each registered by its own module, Settings as the gear
    assert.deepStrictEqual(await bar(), ['today', 'calendar', 'replies', 'search'], tag + ': Settings is not in the bar');
    assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#tabbar button')].map((b) => b.textContent)), ['Today', 'Calendar', 'Replies', 'Search']);
    assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#tabbar button')].map((b) => !!b.querySelector('svg.ico use') && !!document.querySelector(b.querySelector('svg.ico use').getAttribute('href')))), [true, true, true, true], tag + ': every tab has an icon that is in the sprite');
    assert.deepStrictEqual(await page.evaluate(() => [document.querySelector('#btn-settings').getAttribute('aria-label'), document.querySelector('#btn-settings use').getAttribute('href')]), ['Settings', '#i-gear']);
    async function sizes(n) {
      const s = await page.evaluate(() => [...document.querySelectorAll('#tabbar button, #btn-settings')].map((b) => { const r = b.getBoundingClientRect(); return [r.width, r.height, r.right - innerWidth]; }));
      assert(s.every(([w, hh, over]) => w >= 44 && hh >= 44 && over <= 0.5), tag + ' ' + n + ' tabs: 44px targets on screen ' + JSON.stringify(s));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), tag + ' no sideways scroll');
      if (vp.width < 900) {
        const w = s.slice(0, -1).map((x) => Math.round(x[0]));
        assert(Math.max(...w) - Math.min(...w) <= 1, tag + ' the bar splits evenly: ' + w);
      }
    }
    await sizes(4);
    // labels are never cut off or wrapped, down to the smallest phone (the bar is the one thing on every screen)
    const cut = await page.evaluate(() => [...document.querySelectorAll('#tabbar button')].filter((b) => b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().height > 80).map((b) => b.textContent + ' ' + b.scrollWidth + '>' + b.clientWidth));
    assert.deepStrictEqual(cut, [], tag + ': no tab label is cut off');
    await shot(page, 'tabbar-four-' + vp.width);
    // the bar is built from the registry, not from a fixed list: take the two new tabs away and put them back in the
    // other order (as tiny stand-ins) and it is Today, Calendar, Replies, Search again, splitting evenly at every count
    await page.evaluate(() => { MD.tabs.unregister('calendar'); MD.tabs.unregister('replies'); });
    assert.deepStrictEqual(await bar(), ['today', 'search']);
    await sizes(2);
    await page.evaluate(() => MD.tabs.register({ key: 'replies', label: 'Replies', icon: 'replies', order: 30, render: (el) => el.appendChild(MD.ui.h('p', { id: 'stand-replies', text: location.hash })) }));
    assert.deepStrictEqual(await bar(), ['today', 'replies', 'search']);
    await sizes(3);
    await page.evaluate(() => MD.tabs.register({ key: 'calendar', label: 'Calendar', icon: 'calendar', order: 20, render: (el) => el.appendChild(MD.ui.h('p', { id: 'stand-calendar', text: location.hash })) }));
    assert.deepStrictEqual(await bar(), ['today', 'calendar', 'replies', 'search']);
    assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#tabbar button')].map((b) => b.textContent)), ['Today', 'Calendar', 'Replies', 'Search']);
    await sizes(4);
    // the gear: same address, marked current, Settings fills the width on wide screens
    await page.click('#btn-settings'); await page.waitForSelector('#calendars-list');
    assert.strictEqual(await page.evaluate(() => location.hash), '#/settings');
    assert.strictEqual(await page.getAttribute('#btn-settings', 'aria-current'), 'page');
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#tabbar [aria-current]').length), 0, 'no bar tab is current on Settings');
    if (vp.width >= 900) assert(await page.evaluate(() => document.body.classList.contains('view-single')));
    await page.click('#tabbar button[data-tab=today]'); await page.waitForSelector('#needs');
    assert.strictEqual(await page.getAttribute('#btn-settings', 'aria-current'), null);
    await ctx.close();
  }
}

/* ------------------------------------------------ the top bar inside a conversation ------------------------------------------------ */
// Back, the name, the demo mark and the gear share one line on every phone (the gear arrived in 1.2 and pushed the
// others together): nothing overlaps, nothing wraps, nothing is cut off, and the targets stay 44px.
async function topBar(browser) {
  for (const width of [320, 360, 375, 390, 430]) {
    const tag = 'topbar-' + width;
    for (const where of ['conversation', 'run', 'text']) {
      const { ctx, page } = await openAt(browser, tag, '09:00', { viewport: { width, height: 700 } });
      const hash = where === 'conversation' ? '#/c/a0/demo1001' : where === 'run' ? '#/replies/run' : '#/replies/text/' + await page.evaluate(() => encodeURIComponent(MD.state.brief.texts[0].id));
      await page.evaluate((x) => { location.hash = x; }, hash);
      await page.waitForFunction(() => document.body.classList.contains('has-detail'));
      const r = await page.evaluate(() => {
        const kids = [...document.querySelectorAll('header.top > *')].filter((e) => e.getClientRects().length && !e.classList.contains('spacer'));
        const rs = kids.map((e) => { const b = e.getBoundingClientRect(); return { c: (e.className || e.id).split(' ')[0], l: b.left, r: b.right, h: b.height, cut: e.scrollWidth > e.clientWidth + 1 }; });
        const over = []; for (let i = 0; i < rs.length - 1; i++) if (rs[i].r > rs[i + 1].l + 0.5) over.push(rs[i].c + ' over ' + rs[i + 1].c);
        const back = document.getElementById('backbtn').getBoundingClientRect();
        return { names: rs.map((x) => x.c), over, cut: rs.filter((x) => x.cut && x.c !== 'brandmark').map((x) => x.c), right: Math.max(...rs.map((x) => x.r)), back: [back.width, back.height], vw: innerWidth,
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      assert.deepStrictEqual(r.over, [], tag + ' ' + where + ': nothing in the top bar overlaps');
      assert.deepStrictEqual(r.cut, [], tag + ' ' + where + ': nothing in the top bar is cut off');
      assert(r.names.includes('backbtn') && r.names.includes('badge-demo') && r.names.includes('hdr-actions'), tag + ': Back, Demo and the gear are all there: ' + r.names);
      assert(r.back[0] >= 44 && r.back[1] >= 44 && r.back[1] <= 50, tag + ' ' + where + ': Back is one line and a 44px target: ' + r.back);
      assert(r.right <= r.vw + 0.5 && r.sideways <= 1, tag + ' ' + where + ': the top bar stays on screen');
      assert.strictEqual(r.names.includes('brandmark'), width >= 360, tag + ': the name shows where it fits');
      if (where === 'run' && (width === 320 || width === 390)) await shot(page, 'topbar-run-' + width);
      await ctx.close();
    }
  }
}

/* ------------------------------------------------ My day against the demo board ------------------------------------------------ */
async function myDay(browser) {
  // 09:00: between the breakfast (7:00 to 8:00) and the showing (10:00)
  let { ctx, page } = await openAt(browser, 'morning', '09:00');
  const board = await page.evaluate(() => {
    const t = MD.calendar.get().today, evs = MD.calendar.eventsOn(t);
    return { today: t, mine: evs.filter((e) => e.my_day).map((e) => e.id), titles: Object.fromEntries(evs.map((e) => [e.title, e.id])),
      conflicts: MD.calendar.conflictsOn(t).map((c) => ({ id: c.id, kind: c.kind, ack: c.acknowledged, ids: c.event_ids })) };
  });
  assert.strictEqual(board.today, DAY, 'the clock is fixed');
  assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#myday .myday-list .myday-event')].map((e) => e.getAttribute('data-event-id'))), board.mine, 'every my_day event of today, in board order');
  assert.deepStrictEqual(await text(page, '#myday .myday-list .myday-event .title'), ['Sermon prep day', "Men's breakfast", 'Showing: 12 Pretend Maple Ct', 'Closing: 7 Imaginary Birch Ln', 'Family dinner', 'Elders meeting'], 'all-day on top, then in time order; Paula\'s book club is not in my day');
  assert(await page.evaluate(() => document.querySelector('#myday .myday-event').classList.contains('allday')), 'the all-day item sits on top');
  assert.deepStrictEqual(await text(page, '#myday .myday-list .myday-event.past .title'), ["Men's breakfast"], 'what is over is quiet');
  assert.deepStrictEqual(await text(page, '#myday .myday-list .myday-event:has(.with) .title'), ['Showing: 12 Pretend Maple Ct', 'Closing: 7 Imaginary Birch Ln'], 'joint events say with Paula');
  assert.deepStrictEqual(await text(page, '#myday .myday-list .with'), ['with Paula', 'with Paula']);
  assert.deepStrictEqual(await page.evaluate((id) => [...document.querySelector('.myday-event[data-event-id="' + id + '"]').querySelectorAll('.lane-tag')].map((t) => t.getAttribute('data-lane') + ':' + t.textContent), board.titles['Showing: 12 Pretend Maple Ct']), ['chris:Chris', 'wlhtn:WLHTN'], 'lane tags');
  assert.deepStrictEqual(await text(page, '#myday .myday-bracket .myday-event .title'), ['Family dinner', 'Elders meeting'], 'overlapping events are bracketed together');
  assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('.myday-bracket')].map((b) => [b.getAttribute('role'), b.getAttribute('aria-label'), b.querySelector('.bracket-label').textContent])),
    [['group', 'These overlap: Family dinner and Elders meeting', 'These overlap']], 'the bracket says so in words, not only in colour');
  // now and next
  assert.strictEqual(await page.locator('#myday-now .nn-now').count(), 0, 'nothing is on right now');
  assert.deepStrictEqual(await text(page, '#myday-now .nn-next > p'), ['Next, in 1 hour', 'Showing: 12 Pretend Maple Ct', 'At 10:00 AM · 12 Pretend Maple Ct']);
  assert.deepStrictEqual(await text(page, '#myday-now .nn-next .srcs > *'), ['Chris', 'WLHTN', 'with Paula']);
  // overlaps today: the engine's sentence, the severity in words, the two ways to deal with it, and See the day
  const nf = board.conflicts.filter((c) => c.kind === 'nobody_free')[0];
  assert(nf && !nf.ack && board.conflicts.length === 1, 'the demo day has one overlap to settle: ' + JSON.stringify(board.conflicts));
  assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('.myday-overlap')].map((o) => [o.getAttribute('data-conflict-id'), o.getAttribute('data-kind'), o.querySelector('.sev').textContent, o.querySelector('.when').textContent, o.querySelector('.ovl-text').textContent])),
    [[nf.id, 'nobody_free', 'Needs a decision', '7:00 to 7:30 PM', 'Family dinner (Family) falls while you are at Elders meeting and Paula is at Book club.']]);
  assert.deepStrictEqual(await text(page, '.myday-overlap .ovl-acts > *'), ['Fine this time', 'Never flag this', 'See the day']);
  assert.strictEqual(await page.getAttribute('.myday-overlap .ovl-day', 'href'), '#/calendar/' + DAY);
  assert.strictEqual(await page.textContent('#today-lede'), 'Six things on your day, one overlap to look at, and eleven conversations need you.');
  assert.strictEqual(await page.textContent('#updated'), 'Updated 6:35 AM. Next brief at 11:30 AM.', 'when the next of three briefs is due');
  // Paula today, for information
  assert.deepStrictEqual(await text(page, '#myday-partner .myd-h'), ['Paula today']);
  assert.deepStrictEqual(await text(page, '#myday-partner li'), ['6:30 PMBook club']);
  assert.strictEqual(await page.getAttribute('#myday-partner li', 'data-event-id'), board.titles['Book club']);
  // reply windows, worked by hand: me and family busy today 7:00-8:00, 10:00-10:45, 14:00-15:00, 18:00-20:30 (dinner, then elders);
  // from 9:00 that leaves 9:00-10:00 (60), 10:45-14:00 (195), ... Eighteen things want a reply in the merged demo (11 mail,
  // 4 texts, 3 waiting); at ten minutes each the first hour fits six, and the next stretch (19 would fit) has time for
  // the other twelve, so two windows are enough.
  assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#reply-windows .reply-window')].map((w) => [w.getAttribute('data-minutes'), w.querySelector('.time').textContent, w.querySelector('.title').textContent, (w.querySelector('.fit') || {}).textContent])), [
    ['60', 'Nowto 10:00 AM', '1 hour open before Showing: 12 Pretend Maple Ct at 10:00 AM.', 'Six replies fit.'],
    ['195', '10:45 AMto 2:00 PM', '3 hours 15 minutes open before Closing: 7 Imaginary Birch Ln at 2:00 PM.', 'Time enough for the other twelve.']]);
  assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#reply-windows a')].map((a) => [a.textContent, a.getAttribute('href')])), [['Start a reply run', '#/replies/run'], ['Open Replies', '#/replies']]);
  // needs you: the counts lead to Replies; the mail cards are still there and open the conversation
  assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#needs .needs-count')].map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('aria-label')])), [
    ['11emails', '#/replies', 'Eleven emails. Open Replies.'], ['4texts', '#/replies', 'Four texts. Open Replies.'], ['3waiting on others', '#/replies', 'Three waiting on others. Open Replies.']]);
  // a phone shows the first three and sends him to Replies for the rest (the wide layout, below, lists them all)
  assert.strictEqual(await page.locator('#attn button.item').count(), 3);
  assert.deepStrictEqual(await page.evaluate(() => [document.getElementById('all-mail').textContent, document.getElementById('all-mail').getAttribute('href')]), ['See all eleven in Replies', '#/replies']);
  // (the demo day is a full one, and shows two notes a real morning seldom has: "this is the demo" and a calendar on no lane)
  const tall = await page.evaluate(() => document.documentElement.scrollHeight);
  assert(tall < 4.6 * 844, 'Today on a phone stays a note: about four and a half screens with the demo day, not the six it was (' + tall + 'px)');
  const mailPart = await page.evaluate(() => document.getElementById('myday-tomorrow').getBoundingClientRect().top - document.getElementById('attn').getBoundingClientRect().top);
  assert(mailPart > 0 && mailPart < 1.5 * 844, 'Tomorrow is not buried under the mail: the cards take ' + Math.round(mailPart) + 'px');
  // tomorrow, compact: hospital visit and the listing photos (with Paula), and its one overlap (Paula's dentist during the photos)
  assert.deepStrictEqual(await text(page, '#myday-tomorrow .myday-event .title'), ['Hospital visit', 'Listing photos: Lorem Lane']);
  assert.deepStrictEqual(await text(page, '#myday-tomorrow .tmrw-overlaps'), ['One overlap to look at']);
  assert.strictEqual(await page.getAttribute('#see-tomorrow', 'href'), '#/calendar/2026-12-16');
  // every tap target is at least 44px
  const small = await page.evaluate(() => [...document.querySelectorAll('#view button, #view a, #view select')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 43.5).map((e) => (e.id || e.className) + ':' + e.getBoundingClientRect().height));
  assert.deepStrictEqual(small, [], 'touch targets');
  const r = await page.evaluate(auditDom); assert.add(r.n); r.bad.forEach((b) => problems.push('morning contrast: ' + b));
  await shot(page, 'morning-390'); await shot(page, 'morning-390-full', true);
  // the links: every one of them lands on the real screen another module registered (no address nobody answers)
  const LINKS = [
    ['.myday-overlap .ovl-day', '#/calendar/' + DAY, 'calendar', '#cal-board[data-day="' + DAY + '"]'],
    ['#start-run', '#/replies/run', 'replies', '#reply-run'],
    ['#open-replies', '#/replies', 'replies', '#replies-prepare'],
    ['#count-texts', '#/replies', 'replies', '#replies-prepare'],
    ['#see-tomorrow', '#/calendar/2026-12-16', 'calendar', '#cal-board[data-day="2026-12-16"]']];
  for (const [sel, hash, tab, lands] of LINKS) {
    await page.evaluate(() => { location.hash = '#/today'; }); await page.waitForSelector(sel);   // (the run is full screen on a phone: no tab bar to tap)
    await page.click(sel); await page.waitForSelector(lands);
    assert.deepStrictEqual(await page.evaluate(() => [location.hash, MD.tabs.current()]), [hash, tab], sel + ' leads to ' + hash);
    assert.strictEqual(await page.getAttribute('#tabbar button[data-tab=' + tab + ']', 'aria-current'), 'page', sel + ': the ' + tab + ' tab is marked');
  }
  await ctx.close();

  // 10:15: in the showing; next is the closing
  ({ ctx, page } = await openAt(browser, 'during', '10:15'));
  assert.deepStrictEqual(await text(page, '#myday-now .nn-now > p'), ['Now', 'Showing: 12 Pretend Maple Ct', 'Until 10:45 AM · 12 Pretend Maple Ct']);
  assert.deepStrictEqual(await text(page, '#myday-now .nn-next .nn-label'), ['Next, in 3 hours 45 minutes']);
  assert.deepStrictEqual(await text(page, '#myday .myday-list .nowpill'), ['Now']);
  assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#reply-windows .reply-window')].map((w) => w.getAttribute('data-minutes') + ' ' + w.querySelector('.fit').textContent)), ['195 Time enough for all 18 replies.'], 'from 10:45 the whole stretch to the closing (19 would fit) takes all eighteen; numbers past twelve are written as figures');
  // the clock moves on: at 10:45 the showing is over and Now goes, without a reload
  await page.clock.runFor(31 * 60000);
  await page.waitForFunction(() => !document.querySelector('#myday-now .nn-now'));
  assert.deepStrictEqual(await text(page, '#myday-now .nn-next .nn-label'), ['Next, in 3 hours 14 minutes'], 'now and next keep up with the clock');
  await ctx.close();

  // 15:30, mid-afternoon: between the closing and dinner
  ({ ctx, page } = await openAt(browser, 'afternoon', '15:30'));
  assert.strictEqual(await page.locator('#myday-now .nn-now').count(), 0);
  assert.deepStrictEqual(await text(page, '#myday-now .nn-next > p'), ['Next, in 2 hours 30 minutes', 'Family dinner', 'At 6:00 PM · Home']);
  assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#reply-windows .reply-window')].map((w) => [w.getAttribute('data-minutes'), w.querySelector('.title').textContent, w.querySelector('.fit').textContent])),
    [['150', '2 hours 30 minutes open before Family dinner at 6:00 PM.', '15 replies fit.'], ['30', '30 minutes open, to the end of your day.', 'Time enough for the other three.']],
    'fifteen of the eighteen fit before dinner; the last half hour of the day window (8:30 to 9:00 PM) takes the other three');
  assert.strictEqual(await page.textContent('#updated'), 'Updated 6:35 AM. Next brief tomorrow at 6:30 AM.');
  assert.strictEqual(await page.evaluate(() => document.querySelector('#view h1').textContent), 'Good afternoon, Chris.');
  await shot(page, 'afternoon-390');
  await ctx.close();

  // 18:45: at dinner, and the elders meeting starts before it ends
  ({ ctx, page } = await openAt(browser, 'evening', '18:45'));
  assert.deepStrictEqual(await text(page, '#myday-now .nn-now .nn-title'), ['Family dinner']);
  assert.deepStrictEqual(await text(page, '#myday-now .nn-next > p'), ['Next, in 15 minutes', 'Elders meeting', 'At 7:00 PM · Room 2', 'It starts before Family dinner ends.']);
  // busy (me and family) runs on to 8:30 PM; the half hour after that, to the end of the day window, is the only stretch left
  assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#reply-windows .reply-window')].map((w) => [w.getAttribute('data-minutes'), w.querySelector('.time').textContent, w.querySelector('.title').textContent, w.querySelector('.fit').textContent])),
    [['30', '8:30 PMto 9:00 PM', '30 minutes open, to the end of your day.', 'Three replies fit.']]);
  await ctx.close();

  // 20:40: the last stretch of the day window (20:30 to 21:00), twenty minutes from now
  ({ ctx, page } = await openAt(browser, 'late', '20:40'));
  assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#reply-windows .reply-window')].map((w) => [w.getAttribute('data-minutes'), w.querySelector('.title').textContent, w.querySelector('.fit').textContent])),
    [['20', '20 minutes open now, to the end of your day.', 'Two replies fit.']]);
  await ctx.close();

  // 21:10: the day is done
  for (const [vp, scheme, name] of [[{ width: 390, height: 844 }, 'light', 'done-390'], [{ width: 390, height: 844 }, 'dark', 'done-390-dark'], [{ width: 320, height: 640 }, 'light', 'done-320'], [{ width: 1280, height: 800 }, 'light', 'done-1280']]) {
    ({ ctx, page } = await openAt(browser, name, '21:10', { viewport: vp, scheme }));
    assert.deepStrictEqual(await text(page, '#myday-now .nn > p'), ['Done for the day', 'That is everything on the calendar for today. The rest of the day is yours.'], name);
    assert.strictEqual(await page.locator('#reply-windows .reply-window').count(), 0);
    assert.strictEqual(await page.locator('#myday .myday-list .myday-event.past').count(), 5, 'every timed event is past');
    assert.strictEqual(await page.textContent('#today-lede'), 'Your calendar is done for today, and eleven conversations need you when you are ready.', name + ' lede');
    assert.strictEqual(await page.locator('.myday-overlap').count(), 0, 'an overlap that is over is nothing to settle');
    if (vp.width >= 900) assert(await page.evaluate(() => !!document.querySelector('#detail #myday') && !document.querySelector('#view #myday') && !!document.querySelector('#view #needs')), 'wide: My day on the right, Needs you on the left');
    const a = await page.evaluate(auditDom); assert.add(a.n); a.bad.forEach((b) => problems.push(name + ' contrast: ' + b));
    await shot(page, name);
    await ctx.close();
  }
  // morning with the overlap, at every size and in the dark
  for (const [vp, scheme, name] of [[{ width: 390, height: 844 }, 'dark', 'morning-390-dark'], [{ width: 320, height: 640 }, 'light', 'morning-320'], [{ width: 1280, height: 800 }, 'light', 'morning-1280'], [{ width: 1280, height: 800 }, 'dark', 'morning-1280-dark']]) {
    ({ ctx, page } = await openAt(browser, name, '09:00', { viewport: vp, scheme }));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), name + ' no sideways scroll');
    const a = await page.evaluate(auditDom); assert.add(a.n); a.bad.forEach((b) => problems.push(name + ' contrast: ' + b));
    await shot(page, name);
    if (vp.width < 900) { await page.evaluate(() => document.getElementById('myday-overlaps').scrollIntoView()); await shot(page, name + '-overlaps'); }
    else {
      // the wide layout has a pane for the list: every conversation that needs him is there, with no "see all" link
      assert.deepStrictEqual(await page.evaluate(() => [document.querySelectorAll('#attn button.item').length, !!document.getElementById('all-mail')]), [11, false], name + ': the whole list on a wide screen');
      // a conversation opened from the left takes the right pane; back on Today, My day returns there
      await page.click('#attn button.item >> nth=0'); await page.waitForSelector('#composer');
      assert.strictEqual(await page.locator('#detail #myday').count(), 0);
      await page.click('#tabbar button[data-tab=today]'); await page.waitForSelector('#detail #myday');
      assert.strictEqual(await page.locator('#myday').count(), 1, 'one My day on the page');
    }
    await ctx.close();
  }
}

/* ------------------------------------------------ overlaps settled from Today ------------------------------------------------ */
async function settle(browser) {
  const { ctx, page } = await openAt(browser, 'settle', '09:00');
  await page.evaluate(() => {
    window.__calls = [];
    const real = MD.demo.get('calendar_prefs');
    MD.demo.answer('calendar_prefs', (p) => { window.__calls.push(JSON.parse(JSON.stringify(p))); return real(p); }, { delay: 600 });
  });
  const c = await page.evaluate(() => { const x = MD.calendar.conflictsOn(MD.calendar.get().today).filter((k) => !k.acknowledged)[0]; return { id: x.id, elders: x.event_ids.map((i) => MD.calendar.event(i)).filter((e) => e.title === 'Elders meeting')[0].id }; });
  // Fine this time: gone at once, an undo in its place, focus on the undo
  await page.click('.myday-overlap .ovl-ack');
  assert.strictEqual(await page.locator('.myday-overlap').count(), 0, 'settled at once');
  assert.strictEqual(await page.textContent('#myday-undo span'), 'Marked fine this time.');
  assert.strictEqual(await page.evaluate(() => document.activeElement && document.activeElement.id), 'myday-undo-btn', 'focus goes to Undo');
  assert.strictEqual(await page.textContent('#today-lede'), 'Six things on your day, and eleven conversations need you.', 'the lede follows');
  assert.strictEqual(await page.evaluate((id) => MD.calendar.conflict(id).acknowledged, c.id), true);
  await shot(page, 'settle-undo');
  // Undo puts it back
  await page.click('#myday-undo-btn');
  assert.strictEqual(await page.locator('.myday-overlap[data-conflict-id="' + c.id + '"]').count(), 1, 'back after Undo');
  assert.strictEqual(await page.locator('#myday-undo').count(), 0);
  // Never flag this: choose which event; muting the elders meeting takes the overlap away
  await page.click('.myday-overlap .ovl-mute'); await page.waitForSelector('#mutesheet');
  assert.deepStrictEqual(await text(page, '#mutesheet .mute-pick .mp-title'), ['Family dinner', 'Elders meeting']);
  const r = await page.evaluate(auditDom); assert.add(r.n); r.bad.forEach((b) => problems.push('mute sheet contrast: ' + b));
  await shot(page, 'mute-sheet');
  await page.click('#mutesheet .mute-pick[data-event-id="' + c.elders + '"]');
  assert.strictEqual(await page.locator('#mutesheet').count(), 0);
  assert.strictEqual(await page.locator('.myday-overlap').count(), 0, 'a muted event takes no part in overlaps');
  assert.strictEqual(await page.textContent('#myday-undo span'), 'Elders meeting will not be flagged again.');
  assert.deepStrictEqual(await text(page, '.myday-event[data-event-id="' + c.elders + '"] .note'), ['Never flagged'], 'the event stays in the day, quietly');
  assert.strictEqual(await page.locator('.myday-bracket').count(), 0, 'and is no longer bracketed');
  assert.strictEqual(await page.evaluate(() => window.__calls.length), 0, 'still gathering');
  await page.clock.runFor(1600); await page.clock.runFor(800);
  await page.waitForFunction(() => MD.state.prefsSave.pending === 0 && !MD.state.prefsSave.saving);
  assert.deepStrictEqual(await page.evaluate(() => window.__calls), [{ unacknowledge: [c.id], mute: [c.elders] }], 'one batched calendar_prefs for all three taps (the last word wins)');
  assert.strictEqual(await page.locator('.myday-overlap').count(), 0, 'the engine\'s answer agrees');
  // Undo the mute
  // (the event is flagged again at once; the overlap itself is worked out by the engine, so it returns with the answer)
  await page.click('#myday-undo-btn');
  assert.deepStrictEqual(await text(page, '.myday-event[data-event-id="' + c.elders + '"] .note'), [], 'unmuted at once');
  await page.clock.runFor(1600); await page.clock.runFor(800);
  await page.waitForFunction(() => MD.state.prefsSave.pending === 0 && !MD.state.prefsSave.saving);
  assert.deepStrictEqual(await page.evaluate(() => window.__calls.slice(1)), [{ unmute: ['elders meeting'] }]);
  await page.waitForSelector('.myday-overlap');
  assert.strictEqual(await page.locator('.myday-overlap').count(), 1, 'the overlap is back');
  // settled ones collapse into one quiet line, which opens to "Flag again"
  await page.click('.myday-overlap .ovl-ack');
  await page.click('#tabbar button[data-tab=search]'); await page.click('#tabbar button[data-tab=today]'); await page.waitForSelector('#myday');
  assert.strictEqual(await page.locator('#myday-undo').count(), 0, 'the undo does not outlive the visit');
  assert.strictEqual(await page.textContent('#myday-settled'), 'One overlap marked fine');
  assert.strictEqual(await page.getAttribute('#myday-settled', 'aria-expanded'), 'false');
  await page.click('#myday-settled');
  assert.strictEqual(await page.getAttribute('#myday-settled', 'aria-expanded'), 'true');
  assert.deepStrictEqual(await text(page, '#myday-settled-list li button'), ['Flag again']);
  await page.click('#myday-settled-list li button');
  assert.strictEqual(await page.locator('.myday-overlap').count(), 1, 'flagged again');
  // a save that fails is put back and said plainly
  await page.evaluate(() => MD.demo.answer('calendar_prefs', () => ({ status: 'error', error: 'The engine could not save calendar_prefs.json.' }), { delay: 300 }));
  await page.clock.runFor(1600); await page.clock.runFor(800);
  await page.waitForFunction(() => MD.state.prefsSave.pending === 0 && !MD.state.prefsSave.saving);
  await page.click('.myday-overlap .ovl-ack');
  await page.clock.runFor(1600); await page.clock.runFor(800);
  await page.waitForSelector('#myday-overlaps .callout');
  assert.strictEqual(await page.locator('.myday-overlap').count(), 1, 'put back');
  assert((await page.textContent('#myday-overlaps .callout')).includes("I couldn't save that calendar change"));
  await ctx.close();
}

/* ------------------------------------------------ real mode: the 1.1 fallback, an empty day, untrusted text ------------------------------------------------ */
async function realMode(browser, base) {
  // the demo board for 2026-12-15, as out/calendar.json would hold it
  const g = await openAt(browser, 'board', '09:00');
  const demoCal = await g.page.evaluate(() => JSON.stringify(MD.demo.calendar()));
  await g.ctx.close();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/Chicago' });
  const page = await ctx.newPage();
  await page.addInitScript((tok) => {
    localStorage.setItem('md.intro', '1');
    localStorage.setItem('wlh.settings', JSON.stringify({ owner: 'owner-x', repo: 'repo-y', branch: 'main', token: tok }));
    document.addEventListener('securitypolicyviolation', (e) => console.error('CSP violation: ' + e.violatedDirective + ' ' + e.blockedURI));
  }, TOKEN);
  watch(page, 'real', true);
  const HOSTILE = '<img src=x onerror="window.__pwned=1">Lunch & "talk"';
  const brief11 = { generated_at: '2026-12-15T06:35:00-06:00', timezone: 'America/Chicago', owner_name: 'Chris', accounts: [{ account_key: 'a0', label: 'Realty', address: 'realty@example.com', count: 1 }],
    calendar_sources: [{ label: 'Work', count: 1 }], notices: [], emails: [{ account: 'Realty', account_key: 'a0', thread_id: 't1', message_id: 'm1', sender_name: 'Jordan <b>Lee</b>', sender_email: 'jordan@example.com', subject: 'Offer', summary: 'Hi', received_at: '2026-12-15T07:00:00-06:00', reasons: [] }],
    today: [{ title: HOSTILE, time_label: '10:00 AM', end_label: '11:00 AM', all_day: false, start: '2026-12-15T10:00:00-06:00', end: '2026-12-15T11:00:00-06:00', location: '<script>x</script>', sources: ['Work'] }], tomorrow: [] };
  const mock = { calendar: () => ({ status: 404, body: '{"message":"Not Found"}' }) };
  await ctx.route('https://api.github.com/**', async (route) => {
    const req = route.request(), u = new URL(req.url());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    let r = { status: 404, body: '{}' };
    if (u.pathname === '/repos/owner-x/repo-y/contents/out/briefing.json') r = { status: 200, body: JSON.stringify(brief11) };
    else if (u.pathname === '/repos/owner-x/repo-y/contents/out/calendar.json') r = mock.calendar();
    else problems.push('real: unexpected path ' + u.pathname);
    await route.fulfill({ status: r.status, headers: cors, body: r.body });
  });
  await page.clock.install({ time: at('09:00') });
  await page.goto(base + '/index.html');
  await page.waitForSelector('#myday');
  await page.waitForFunction(() => MD.state.calendarStatus === 'none');
  // the 1.1 schedule still shows, as My day built from the brief, with a plain hint to tap Rebuild now
  assert.deepStrictEqual(await text(page, '#myday .myday-event .title'), [HOSTILE], 'untrusted text renders as text');
  assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#view img, #view script, #view b').length), 0, 'no markup from the data');
  assert.strictEqual(await page.evaluate(() => window.__pwned), undefined);
  assert.deepStrictEqual(await text(page, '#myday .myday-event .where'), ['<script>x</script>']);
  assert.deepStrictEqual(await text(page, '#myday .myday-event .time'), ['10:00 AMto 11:00 AM'], 'the brief\'s own time labels');
  assert.deepStrictEqual(await text(page, '#myday .myday-event .tag'), ['Work'], 'a 1.1 event keeps its calendar tag');
  assert.deepStrictEqual(await text(page, '#myday-now .nn-next .nn-label'), ['Next, in 1 hour']);
  assert((await page.textContent('#myday-hint')).includes('Tap Rebuild now'), 'a plain hint');
  assert.strictEqual(await page.textContent('#reply-windows .myd-quiet'), 'Open time for replies shows here once your calendars are on the board.');
  assert.strictEqual(await page.locator('.myday-overlap .ovl-ack').count(), 0, 'nothing to settle without a board');
  assert.strictEqual(await page.locator('#updated').textContent(), 'Updated 6:35 AM', 'a 1.1 brief has no slots, so no next brief is promised');
  assert.strictEqual(await page.textContent('#needs .who'), 'Jordan <b>Lee</b>');
  await shot(page, 'fallback-11');
  // the board arrives, with nothing on today and a hostile title tomorrow: an empty day says so kindly
  const cal = JSON.parse(demoCal);
  cal.events = cal.events.filter((e) => !(e.all_day ? e.start <= DAY && DAY < e.end : e.start.slice(0, 10) === DAY));
  cal.events.forEach((e) => { if (e.title === 'Hospital visit') e.title = HOSTILE; });
  cal.conflicts = cal.conflicts.filter((x) => x.start.slice(0, 10) !== DAY);
  cal.busy.me = cal.busy.me.filter((b) => b[0].slice(0, 10) !== DAY); cal.busy.family = cal.busy.family.filter((b) => b[0].slice(0, 10) !== DAY);
  mock.calendar = () => ({ status: 200, body: JSON.stringify(cal) });
  await page.click('#refreshbtn'); await page.clock.runFor(500);
  await page.waitForFunction(() => MD.state.calendarStatus === 'ok' && !MD.state.refreshing);
  assert.strictEqual(await page.locator('#myday-hint').count(), 0);
  assert.deepStrictEqual(await text(page, '#myday-now .nn > p'), ['Today', 'Nothing on your calendar today. A day with room in it.']);
  assert.strictEqual(await page.textContent('#myday .myday-day .empty'), 'Nothing on the calendar today. Enjoy the room.');
  assert.strictEqual(await page.textContent('#myday-overlaps .myd-quiet'), 'No overlaps today.');
  assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#reply-windows .reply-window')].map((w) => w.getAttribute('data-minutes') + ' ' + w.querySelector('.title').textContent)), ['720 12 hours open now, to the end of your day.'], 'the whole day window, from now');
  assert.strictEqual(await page.textContent('#today-lede'), 'A clear calendar today, and one conversation needs you.');
  assert((await text(page, '#myday-tomorrow .myday-event .title')).includes(HOSTILE));
  assert.strictEqual(await page.evaluate(() => document.querySelectorAll('img:not([src^="data"]), #view script').length), 0);
  await shot(page, 'empty-day');
  await ctx.close();
}

(async () => {
  const { server, base } = await serveApp();
  const browser = await chromium.launch();
  await tabBar(browser);
  await topBar(browser);
  await myDay(browser);
  await settle(browser);
  await realMode(browser, base);
  await browser.close(); server.close();
  if (problems.length) { console.log('PROBLEMS (' + problems.length + '):\n' + [...new Set(problems)].join('\n')); process.exit(1); }
  console.log('today suite OK: ' + assert.count() + ' checks, 0 console errors, 0 CSP violations');
})().catch((e) => { console.error('FAILED', e); console.log([...new Set(problems)].join('\n')); process.exit(1); });
