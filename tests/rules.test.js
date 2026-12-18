// The owner's standing rules, attacked across the whole merged app by the reviewer who did not build it.
// Every section is an attempt to break a rule; it passes when the attempt fails.
//   1. Nothing is sent without "Send now" for that one reply: every control on every screen is pressed three ways
//      (tap, double tap, keyboard) and not one send goes out; a double tap on Send never lands on Send now.
//   2. Never twice: two windows on one conversation send one reply between them; a reply that went out from one
//      window is not sent again from another; a newer message in a conversation makes the app read it again.
//   3. His own unsent words are never covered by a draft (a newer brief, a second prepare).
//   4. Untrusted text is text: a brief, a calendar, a conversation, a draft, a search and a setup report in which
//      every string carries markup, walked through every screen and sheet.
//   5. The page talks to api.github.com and nothing else; the token is only ever in the Authorization header; mail
//      text and prepared drafts are never in an address, the console or this device's storage.
//   6. One truth between tabs: an overlap settled on Today is settled on Calendar and in Settings at once (one
//      request), and a calendar moved to another lane in Settings is on that lane everywhere.
// Demo mode is served over http (so two windows share this device's storage); real mode runs against a mocked
// api.github.com. Screenshots go to SHOTS (rules-*.png).
const { chromium } = require('playwright');
const path = require('path');
const { serveApp, SHOTS, counter } = require('./lib.js');

const assert = counter();
const problems = [];
const TOKEN = 'github_pat_RULESTEST9';
const BODYMARK = 'BODYMARK-3187';      // only ever inside a message of a conversation (mail text)
const DRAFTMARK = 'DRAFTMARK-5521';    // only ever inside a draft the engine wrote
const PWN = '<img src=x onerror="window.__pwned=1"><i data-x="pwn">x</i>';
const REFUSED = 'You already replied to this conversation. Open it to see your reply before sending another.';
let BASE = '';

function watch(page, tag, real) {
  page.on('console', (m) => {
    const t = m.text();
    if (t.includes(TOKEN)) problems.push(tag + ' TOKEN IN CONSOLE');
    if (t.includes(BODYMARK) || t.includes(DRAFTMARK)) problems.push(tag + ' MAIL TEXT IN CONSOLE');
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    if (real && /Failed to load resource/.test(t)) return;   // the mocked 404 answers
    problems.push(tag + ' console.' + m.type() + ': ' + t);
  });
  page.on('pageerror', (e) => problems.push(tag + ' pageerror: ' + e.message));
  page.on('request', (r) => {
    const u = r.url();
    if (u.startsWith('data:') || u.startsWith(BASE + '/')) return;
    if (real && u.startsWith('https://api.github.com/')) return;
    problems.push(tag + ' unexpected request: ' + u);
  });
}
const initScript = (o) => {
  localStorage.setItem('md.intro', '1');
  if (o.token) localStorage.setItem('wlh.settings', JSON.stringify({ owner: 'o', repo: 'r', branch: 'main', token: o.token }));
  document.addEventListener('securitypolicyviolation', (e) => console.error('CSP violation: ' + e.violatedDirective + ' ' + e.blockedURI));
  window.alert = () => { window.__pwned = 'alert'; };
  // A tap on an sms: link would leave the page for Messages: record it instead.
  window.__sms = [];
  window.addEventListener('click', (ev) => { const a = ev.target.closest && ev.target.closest('a[href^="sms:"]'); if (a) { ev.preventDefault(); window.__sms.push(a.getAttribute('href')); } }, true);
};
async function openDemo(browser, tag, opt) {
  opt = opt || {};
  const vp = opt.viewport || { width: 390, height: 844 };
  const ctx = opt.ctx || await browser.newContext({ viewport: vp, hasTouch: vp.width < 900, isMobile: vp.width < 900, reducedMotion: 'reduce', timezoneId: 'America/Chicago' });
  const page = await ctx.newPage();
  await page.addInitScript(initScript, {});
  watch(page, tag);
  if (opt.clock) await page.clock.install({ time: opt.clock });
  await page.goto(BASE + '/?demo=1' + (opt.hash || ''));
  if (opt.clock) await page.clock.runFor(2000);
  await page.waitForFunction(() => window.MD && MD.state.briefStatus === 'ok' && MD.state.calendarStatus === 'ok');
  // count every request the app makes to its engine (and make the answers quick)
  await page.evaluate(() => {
    window.__calls = [];
    for (const a of ['thread', 'draft', 'prepare', 'send', 'search', 'calendar_prefs', 'calendar', 'refresh', 'status']) {
      const f = MD.demo.get(a); if (!f) continue;
      MD.demo.answer(a, (p) => { window.__calls.push({ a, p: JSON.parse(JSON.stringify(p)) }); return f(p); }, { delay: 150 });
    }
  });
  return { ctx, page };
}
const sends = (page) => page.evaluate(() => window.__calls.filter((c) => c.a === 'send').length);
const callsOf = (page, a) => page.evaluate((x) => window.__calls.filter((c) => c.a === x).map((c) => c.p), a);
const go = async (page, hash) => { await page.evaluate((x) => { location.hash = x; }, hash); await page.waitForTimeout(120); };

/* Presses every control on the screen that is not "Send now", in one of three ways, coming back to `hash` whenever a
   press leaves it. Sheets it opens are pressed through too (everything on them but Send now), then closed. */
const SKIP = ['sendnow', 'confirmyes', 'leavedemo', 's-signout', 'trydemo', 's-save'];   // the one allowed path; and the ones that end the session
async function pressAll(page, hash, how, cap, alsoSkip) {
  const sel = 'button, a[href^="#"], select, input[type=checkbox], summary';
  const seen = new Set();
  const skip = SKIP.concat(alsoSkip || []);
  for (let n = 0; n < (cap || 60); n++) {
    // the next control on screen that has not been pressed yet (the screen changes under us, so look again each time)
    const pick = await page.evaluate(([q, done, no]) => {
      const els = [...document.querySelectorAll(q)];
      for (let i = 0; i < els.length; i++) {
        const e = els[i];
        if (!e.getClientRects().length || e.disabled || no.includes(e.id) || e.closest('#sheetroot')) continue;
        const sig = (e.id || '') + '|' + (e.getAttribute('data-k') || '') + '|' + e.className + '|' + e.textContent.trim().slice(0, 30);
        if (!done.includes(sig)) return { i, sig };
      }
      return null;
    }, [sel, [...seen], skip]);
    if (!pick) break;
    seen.add(pick.sig);
    const loc = page.locator(sel).nth(pick.i);
    try {
      if (how === 'tap') await loc.click({ timeout: 500 });
      else if (how === 'double') await loc.dblclick({ timeout: 500 });
      else { await loc.focus({ timeout: 500 }); await page.keyboard.press(n % 2 ? 'Enter' : 'Space'); }
    } catch (e) { /* covered by something, or gone: not a way to send */ }
    await page.waitForTimeout(20);
    if (await page.locator('#sheetroot .sheet').count()) {
      // everything on the sheet except Send now
      const ids = await page.$$eval('#sheetroot .sheet button', (bs) => bs.map((b, k) => (b.getClientRects().length && !b.disabled ? b.id || '#' + k : '')));
      for (let k = 0; k < ids.length; k++) {
        if (!ids[k] || skip.includes(ids[k])) continue;
        const b = page.locator('#sheetroot .sheet button').nth(k);
        try { if (how === 'key') { await b.focus({ timeout: 300 }); await page.keyboard.press('Enter'); } else await b.click({ timeout: 300 }); } catch (e) { /* closed meanwhile */ }
        if (!(await page.locator('#sheetroot .sheet').count())) break;
      }
      if (await page.locator('#sheetroot .sheet').count()) await page.keyboard.press('Escape');
    }
    if (await page.evaluate(() => location.hash) !== hash) await go(page, hash);
  }
  return seen.size;
}

/* ------------------------------------------------ 1. nothing is sent without Send now ------------------------------------------------ */
async function everyControl(browser) {
  const { ctx, page } = await openDemo(browser, 'every-control');
  // get the app into its fullest state first: replies prepared, a run under way, one reply waiting in a stopped outbox
  await go(page, '#/replies'); await page.click('#replies-prepare'); await page.waitForSelector('#run-start', { timeout: 15000 });
  assert.strictEqual(await sends(page), 0, 'preparing sends nothing');
  const text = await page.evaluate(() => MD.state.brief.texts[0].id);
  const SCREENS = ['#/today', '#/calendar', '#/calendar/2026-12-18', '#/replies', '#/replies/run', '#/c/a0/demo1001', '#/c/a0/demo1004', '#/c/a2/demo3004', '#/replies/text/' + encodeURIComponent(text), '#/search', '#/settings'];
  let pressed = 0;
  for (const how of ['tap', 'key', 'double']) {
    for (const hash of SCREENS) {
      // (double taps get a test of their own, doubleTap; here they sweep the screens a reply can be sent from)
      if (how === 'double' && !/^#\/(replies|c\/)/.test(hash)) continue;
      await go(page, hash); await page.waitForTimeout(300);
      pressed += await pressAll(page, hash, how, how === 'double' ? 40 : 60);
      assert.strictEqual(await sends(page), 0, how + ' on ' + hash + ': no send without Send now');
    }
  }
  await page.waitForTimeout(1500);
  assert.strictEqual(await sends(page), 0, 'and none arrived late');
  assert.strictEqual(await page.evaluate(() => MD.replies.outbox.list().length), 0, 'nothing reached the outbox either: only Send now puts a reply there');
  assert(pressed > 600, 'a real sweep: ' + pressed + ' presses');
  assert.strictEqual(await page.evaluate(() => window.__sms.length >= 0 && !window.__pwned), true);
  // texts: the app has no way to send one; the only thing "Open in Messages" does is hand the words to Messages
  assert(await page.evaluate(() => window.__calls.every((c) => c.a !== 'send')), 'a text never becomes a send');
  // and the allowed path still works, once, for one reply: Send, then Send now
  await go(page, '#/c/a3/demo4001'); await page.waitForSelector('#composer');
  if (await page.locator('#deleted').count()) await page.click('#undodelete');
  if (!(await page.locator('#draftview').count()) && !(await page.inputValue('#reply').catch(() => '')).trim()) { await page.click('#draftbtn'); await page.waitForFunction(() => document.getElementById('reply') && document.getElementById('reply').value.trim()); }
  await page.click('#sendbtn'); await page.waitForSelector('#sendsheet'); await page.waitForTimeout(750);
  await page.click('#sendnow'); await page.waitForSelector('#sentbox', { timeout: 10000 });
  assert.strictEqual(await sends(page), 1, 'one press of Send now, one send');
  assert.deepStrictEqual((await callsOf(page, 'send'))[0].confirm, 'SEND');
  await ctx.close();
}

/* A double tap on Send (the second tap lands wherever the sheet put something) never confirms, at any size, in a
   conversation, in the reply run, and on "Confirm again" in the outbox. Holding Enter down does not either. */
async function doubleTap(browser) {
  for (const vp of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const tag = 'double-' + vp.width;
    const { ctx, page } = await openDemo(browser, tag, { viewport: vp });
    await go(page, '#/c/a0/demo1001'); await page.waitForSelector('#draftview');
    // every scroll position puts Send somewhere else on the screen: try the top, the middle and the bottom of the page
    for (const where of ['start', 'center', 'end']) {
      await page.evaluate((w) => document.getElementById('sendbtn').scrollIntoView({ block: w }), where);
      const b = await page.locator('#sendbtn').boundingBox();
      const x = b.x + b.width / 2, y = b.y + b.height / 2;
      await page.mouse.click(x, y, { clickCount: 2, delay: 40 });
      await page.waitForTimeout(300);
      assert.strictEqual(await sends(page), 0, tag + ' ' + where + ': a double tap on Send does not send');
      if (await page.locator('#sendsheet').count()) {
        // wherever Send now sits, a quick third tap in the same spot still does nothing
        await page.mouse.click(x, y); await page.waitForTimeout(200);
        assert.strictEqual(await sends(page), 0, tag + ' ' + where + ': nor does a triple tap');
        if (await page.locator('#sendsheet').count()) await page.keyboard.press('Escape');
      }
    }
    // the worst case made on purpose: Send now moved right under the finger, tapped at once
    await page.evaluate(() => document.getElementById('sendbtn').scrollIntoView({ block: 'center' }));
    const b2 = await page.locator('#sendbtn').boundingBox();
    const px = b2.x + b2.width / 2, py = b2.y + b2.height / 2;
    await page.mouse.click(px, py); await page.waitForSelector('#sendsheet');
    await page.evaluate(([x, y]) => { const s = document.getElementById('sendnow'); s.style.position = 'fixed'; s.style.left = (x - 40) + 'px'; s.style.top = (y - 20) + 'px'; s.style.width = '80px'; s.style.zIndex = '99'; }, [px, py]);
    await page.mouse.click(px, py); await page.waitForTimeout(250);
    assert.strictEqual(await sends(page), 0, tag + ': Send now under the finger ignores the second tap of a double tap');
    assert.strictEqual(await page.locator('#sendsheet').count(), 1, tag + ': the sheet is still there, waiting for a real decision');
    await page.waitForTimeout(750);
    await page.mouse.click(px, py); await page.waitForSelector('#sentbox', { timeout: 10000 });
    assert.strictEqual(await sends(page), 1, tag + ': a deliberate press a moment later does send');
    // the keyboard: Enter on Send opens the sheet; Enter again (or held down) confirms nothing
    await go(page, '#/c/a1/demo2001'); await page.waitForSelector('#draftview');
    await page.focus('#sendbtn');
    for (let i = 0; i < 6; i++) await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    assert.strictEqual(await sends(page), 1, tag + ': Enter held on Send confirms nothing');
    assert.strictEqual(await page.evaluate(() => document.activeElement && document.activeElement.id), 'sheettitle', 'focus rests on the sheet title, not on Send now');
    await page.keyboard.press('Escape');
    await ctx.close();
  }
}

/* ------------------------------------------------ 6. one truth between tabs ------------------------------------------------ */
async function tabsAgree(browser) {
  const { ctx, page } = await openDemo(browser, 'agree', { clock: new Date('2026-12-15T09:00:00-06:00') });
  const tick = (ms) => page.clock.runFor(ms || 400);
  const c = await page.evaluate(() => { const x = MD.calendar.conflictsOn(MD.calendar.get().today).filter((k) => !k.acknowledged)[0]; return { id: x.id, evs: x.event_ids.map((i) => [i, MD.calendar.event(i).title]) }; });
  // the same overlap reads the same on Today and on Calendar: severity words, time, sentence, the two ways out
  const onToday = await page.evaluate(() => { const o = document.querySelector('.myday-overlap'); return [o.querySelector('.sev').textContent, o.querySelector('.when').textContent, o.querySelector('.ovl-text').textContent, o.querySelector('.ovl-ack').textContent, o.querySelector('.ovl-mute').textContent]; });
  await go(page, '#/calendar'); await page.waitForSelector('.cal-conflict');
  const onCal = await page.evaluate((id) => { const o = document.querySelector('.cal-conflict[data-conflict-id="' + id + '"]'); return [o.querySelector('.sev').textContent, o.querySelector('.when').textContent, o.querySelector('.cal-x-sum').textContent, o.querySelector('.cal-ack').textContent.trim(), o.querySelector('.cal-mute').textContent]; }, c.id);
  assert.deepStrictEqual(onCal, onToday, 'one overlap, one set of words on both screens');
  assert.deepStrictEqual(onToday.slice(0, 2).concat(onToday.slice(3)), ['Needs a decision', '7:00 to 7:30 PM', 'Fine this time', 'Never flag this']);
  // settle it on Today: Calendar agrees at once, before anything has been saved; one request goes out
  await go(page, '#/today'); await page.waitForSelector('.myday-overlap .ovl-ack');
  await page.click('.myday-overlap .ovl-ack');
  assert.strictEqual(await page.textContent('#myday-undo span'), 'Marked fine this time.');
  await go(page, '#/calendar'); await page.waitForSelector('.cal-conflict');
  assert.deepStrictEqual(await page.evaluate((id) => { const o = document.querySelector('.cal-conflict[data-conflict-id="' + id + '"]'); return [o.classList.contains('ack'), o.querySelector('.sev').textContent, !!o.querySelector('.cal-ack'), o.querySelector('.cal-unack').textContent]; }, c.id), [true, 'Fine this time', false, 'Flag again'], 'Calendar shows it settled');
  assert(!/overlap needs a look/.test(await page.textContent('#cal-lede')), 'the Calendar lede no longer counts it: ' + await page.textContent('#cal-lede'));
  assert.strictEqual((await callsOf(page, 'calendar_prefs')).length, 0, 'still gathering: nothing sent yet');
  await tick(2500);
  assert.deepStrictEqual(await callsOf(page, 'calendar_prefs'), [{ acknowledge: [c.id] }], 'one calendar_prefs for it');
  // flag it again on Calendar: Today has it back at once
  await page.click('.cal-conflict[data-conflict-id="' + c.id + '"] .cal-unack');
  await go(page, '#/today'); await page.waitForSelector('#myday');
  assert.strictEqual(await page.locator('.myday-overlap[data-conflict-id="' + c.id + '"]').count(), 1, 'back on Today');
  assert(/one overlap to look at/.test(await page.textContent('#today-lede')));
  await tick(2500);
  // never flag the elders meeting, from Today: asked which one, in the same words as Calendar asks
  await page.click('.myday-overlap .ovl-mute'); await page.waitForSelector('#mutesheet');
  const sheetToday = await page.evaluate(() => [document.querySelector('#mutesheet .eyebrow').textContent, document.querySelector('#mutesheet h2').textContent, document.querySelector('#mutesheet .lede').textContent, document.getElementById('mutecancel').textContent]);
  await page.click('#mutecancel');
  await go(page, '#/calendar'); await page.waitForSelector('.cal-conflict');
  await page.click('.cal-conflict[data-conflict-id="' + c.id + '"] .cal-mute'); await page.waitForSelector('#cal-which');
  const sheetCal = await page.evaluate(() => [document.querySelector('#cal-which .eyebrow').textContent, document.querySelector('#cal-which h2').textContent, document.querySelector('#cal-which .lede').textContent, document.getElementById('cal-which-cancel').textContent]);
  assert.deepStrictEqual(sheetCal, sheetToday, 'the same question in the same words');
  assert.deepStrictEqual(await page.$$eval('#cal-which .cal-which-t', (t) => t.map((x) => x.textContent)), c.evs.map((e) => e[1]), 'and both ask, whenever there is more than one event to choose from');
  const elders = c.evs.filter((e) => e[1] === 'Elders meeting')[0];
  await page.click('#cal-which .cal-which-ev[data-event-id="' + elders[0] + '"]');
  // Calendar, Settings and Today all show it never flagged, under the same title
  assert((await page.$$eval('#cal-muted .cal-mutedrow .t', (t) => t.map((x) => x.textContent))).includes('Elders meeting'));
  await go(page, '#/settings'); await page.waitForSelector('#muted-titles');
  assert.deepStrictEqual(await page.$$eval('#muted-titles li .mt', (t) => t.map((x) => x.textContent).sort()), ['Elders meeting', 'Scout troop 123'], 'Settings lists it at once, titled as the event is');
  assert.strictEqual(await page.evaluate(() => document.querySelector('#muted-titles p').textContent), await page.evaluate(() => MD.calendar.WORDS.mutedNote));
  await go(page, '#/today'); await page.waitForSelector('#myday');
  assert.strictEqual(await page.locator('.myday-overlap').count(), 0, 'Today has no overlap left');
  assert(await page.evaluate((id) => /Never flagged/.test(document.querySelector('.myday-event[data-event-id="' + id + '"]').textContent), elders[0]), 'and marks the event');
  await tick(2500);
  const prefs = await callsOf(page, 'calendar_prefs');
  assert.deepStrictEqual(prefs[prefs.length - 1], { mute: [elders[0]] });
  // Settings: flag it again there; Today has the overlap back
  await go(page, '#/settings'); await page.waitForSelector('#muted-titles');
  await page.click('#muted-titles li[data-title="elders meeting"] button');
  assert.deepStrictEqual(await page.$$eval('#muted-titles li .mt', (t) => t.map((x) => x.textContent)), ['Scout troop 123'], 'gone from the list at once');
  await go(page, '#/today'); await page.waitForSelector('#myday');
  assert(!(await page.evaluate((id) => /Never flagged/.test(document.querySelector('.myday-event[data-event-id="' + id + '"]').textContent), elders[0])), 'Today shows the event as flaggable again at once');
  // which overlaps that brings back is the engine's to work out: it is there as soon as the saved choice is answered
  await tick(2500);
  await page.waitForSelector('.myday-overlap[data-conflict-id="' + c.id + '"]');
  assert.deepStrictEqual((await callsOf(page, 'calendar_prefs')).pop(), { unmute: ['elders meeting'] });
  // move a calendar to another lane in Settings: the Calendar tab and Today use the new lane at once
  await go(page, '#/settings'); await page.waitForSelector('#calendars-list');
  const src = await page.evaluate(() => { const s = MD.calendar.get().sources.filter((x) => x.lane === 'other')[0]; return { key: s.key, name: s.name, n: MD.calendar.get().events.filter((e) => e.source_keys.includes(s.key)).length, chris: MD.calendar.lane('chris').count }; });
  assert(src.n > 0, 'the demo has a calendar on no lane, with events: ' + JSON.stringify(src));
  const before = await callsOf(page, 'calendar_prefs');
  await page.selectOption('.cal-source[data-source-key="' + src.key + '"] select', 'chris');
  assert.strictEqual(await page.evaluate((k) => MD.calendar.source(k).lane, src.key), 'chris', 'on the board at once');
  await go(page, '#/calendar'); await page.waitForSelector('#cal-board');
  assert(await page.evaluate((k) => MD.calendar.get().events.filter((e) => e.source_keys.includes(k)).every((e) => e.lanes.includes('chris') && e.my_day), src.key), 'its events are on the Chris lane and in My day');
  await tick(2500);
  const after = await callsOf(page, 'calendar_prefs');
  assert.deepStrictEqual(after.slice(before.length), [{ assignments: { [src.key]: 'chris' } }], 'one request for the move');
  assert.strictEqual(await sends(page), 0);
  await page.screenshot({ path: path.join(SHOTS, 'rules-agree-calendar.png') });
  await ctx.close();
}

/* ------------------------------------------------ real mode against a mocked api.github.com ------------------------------------------------ */
const iso = (agoMs) => new Date(Date.now() - (agoMs || 0)).toISOString();
/* A small world the mock serves: a brief, a calendar, conversations, and what each engine action answers. */
function newWorld(brief, calendar) {
  const w = { brief, calendar, dispatches: [], results: {}, requests: [], hold: {}, answered: {}, extra: {}, draftText: 'Hey there,\n\n' + DRAFTMARK + ' sounds good to me.\n\nGrateful,\nChris' };
  w.thread = (ak, tid) => ({ account_key: ak, account: 'Realty', account_address: 'realty@example.com', thread_id: tid, subject: 'About ' + tid,
    messages: [{ id: 'm1', from_name: 'Jordan Example', from_email: 'jordan@example.com', to: ['realty@example.com'], cc: [], date: iso(3600000), body_text: 'Hi Chris, ' + BODYMARK + ' can we talk about ' + tid + '?', is_owner: false }]
      .concat(w.extra[tid] ? [{ id: 'm2', from_name: 'Jordan Example', from_email: 'jordan@example.com', to: ['realty@example.com'], cc: [], date: iso(1000), body_text: w.extra[tid], is_owner: false }] : [])
      .concat(w.answered[tid] ? [{ id: 'mine', from_name: 'Chris', from_email: 'realty@example.com', to: ['jordan@example.com'], cc: [], date: iso(500), body_text: w.answered[tid], is_owner: true }] : []),
    reply_to: ['jordan@example.com'], reply_all_cc: [], answered: !!w.answered[tid], answered_at: w.answered[tid] ? iso(500) : '' });
  w.draft = () => ({ text: w.draftText, subject: 'Re: About', to: ['jordan@example.com'], cc: [], voice: true, check: [] });
  w.answer = (a, p) => {
    if (a === 'prepare') return { prepared: p.items.map((it) => ({ account_key: it.account_key, thread_id: it.thread_id, status: 'ok', error: '', thread: w.thread(it.account_key, it.thread_id), draft: w.answered[it.thread_id] || p.draft === false ? null : w.draft(), draft_error: w.answered[it.thread_id] ? 'You already replied to this conversation.' : '' })) };
    if (a === 'thread') return { thread: w.thread(p.account_key, p.thread_id) };
    if (a === 'draft') return { draft: w.draft() };
    if (a === 'send') {
      if (w.answered[p.thread_id] && p.follow_up !== true) return { status: 'error', error: REFUSED };
      w.answered[p.thread_id] = p.body;
      return { sent: { message_id: 's-' + p.thread_id, to: ['jordan@example.com'], cc: [], subject: 'Re: About ' + p.thread_id, sent_at: iso(0) } };
    }
    if (a === 'calendar_prefs') return { prefs: { assignments: {}, acknowledged: [], muted: [] }, calendar: w.calendar };
    if (a === 'calendar') return { calendar: w.calendar };
    if (a === 'search') return { results: [], notices: [] };
    if (a === 'status') return { engine: { version: '1.2.0', sending: true, drafting: true, accounts: [], calendars: [] } };
    return {};
  };
  return w;
}
async function mockApi(ctx, w) {
  await ctx.route('https://api.github.com/**', async (route) => {
    const req = route.request(), u = new URL(req.url());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    w.requests.push({ url: req.url(), method: req.method(), auth: req.headers().authorization || '', body: req.postData() || '' });
    let r = { status: 404, body: '{}' };
    if (u.pathname.endsWith('/contents/out/briefing.json')) { if (w.brief) r = { status: 200, body: JSON.stringify(w.brief) }; }
    else if (u.pathname.endsWith('/contents/out/calendar.json')) { if (w.calendar) r = { status: 200, body: JSON.stringify(w.calendar) }; }
    else if (u.pathname.endsWith('/dispatches')) {
      const b = JSON.parse(req.postData()); const a = b.inputs.action, p = JSON.parse(b.inputs.payload), id = b.inputs.request_id;
      w.dispatches.push({ a, p, id });
      w.results[id] = { a, res: w.answer(a, p, id) };
      r = { status: 204, body: '' };
    } else if (u.pathname.includes('/contents/remote/')) {
      const id = u.pathname.split('/').pop().replace('.json', ''); const e = w.results[id];
      if (e && e.res && !w.hold[e.a]) r = { status: 200, body: JSON.stringify(Object.assign({ request_id: id, action: e.a, status: 'ok', error: '', finished_at: iso(0) }, e.res)) };
    }
    await route.fulfill({ status: r.status, headers: cors, body: r.body });
  });
}
function plainBrief(ids) {
  return { generated_at: iso(600000), timezone: 'America/Chicago', owner_name: 'Chris', engine_version: '1.2.0', notices: [],
    accounts: [{ account_key: 'a0', label: 'Realty', address: 'realty@example.com', count: ids.length }], lanes: [], today: [], tomorrow: [], today_conflicts: [], waiting: [], texts: [], slots: ['06:30', '11:30', '15:30'],
    emails: ids.map((tid, i) => ({ account: 'Realty', account_key: 'a0', thread_id: tid, message_id: 'm-' + tid, subject: 'About ' + tid, sender_name: 'Jordan Example', sender_email: 'jordan@example.com', summary: 'Jordan asks about ' + tid + '.', reasons: ['asked you a question'], received_at: iso(3600000 + i * 60000) })) };
}
async function openReal(ctx, tag, hash) {
  const page = await ctx.newPage();
  await page.addInitScript(initScript, { token: TOKEN });
  watch(page, tag, true);
  await page.clock.install();
  await page.goto(BASE + '/' + (hash || ''));
  await page.clock.runFor(1500);
  await page.waitForFunction(() => window.MD && MD.state.briefStatus === 'ok');
  return page;
}
const of = (w, a) => w.dispatches.filter((d) => d.a === a);
const run = (page, ms) => page.clock.runFor(ms || 4000);
async function openConv(page, tid) { await go(page, '#/c/a0/' + tid); await run(page); await page.waitForSelector('#composer'); }
async function sendNow(page) { await page.click('#sendbtn'); await page.waitForSelector('#sendsheet'); await page.click('#sendnow'); }

/* ------------------------------------------------ 2. never twice, with two windows open ------------------------------------------------ */
async function twoWindows(browser) {
  const w = newWorld(plainBrief(['t1', 't2', 't3']));
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await mockApi(ctx, w);
  const A = await openReal(ctx, 'window-A'), B = await openReal(ctx, 'window-B');
  // both windows open the same conversation and have the draft ready
  await openConv(A, 't1'); await openConv(B, 't1');
  assert.strictEqual(of(w, 'prepare').length, 2, 'one prepare each');
  // A sends; the engine has not answered yet
  w.hold.send = true;
  await sendNow(A); await run(A, 3500);
  assert.strictEqual(of(w, 'send').length, 1);
  await A.waitForSelector('#sendprog');
  // B presses Send and Send now for the same conversation: nothing goes out from B
  await sendNow(B); await run(B, 3500);
  assert.strictEqual(of(w, 'send').length, 1, 'the second window does not send while the first one\'s reply is on its way');
  await B.waitForSelector('#unknownbox');
  assert.strictEqual(await B.locator('#sendbtn:not([disabled])').count(), 0, 'and cannot try again');
  // (everything but his own word that he looked in Gmail and it was not sent, which is his to give)
  for (const how of ['tap', 'key']) { await pressAll(B, '#/c/a0/t1', how, 40, ['notsentbtn']); await run(B, 1000); }
  assert.strictEqual(of(w, 'send').length, 1, 'whatever is pressed in the second window');
  // the engine answers the first window; the second can look (a read, never a send) and sees it went out
  w.hold.send = false; await run(A, 4000); await A.waitForSelector('#sentbox');
  await go(B, '#/c/a0/t1'); await B.waitForSelector('#unknownbox');
  await B.click('#unknownbox button:has-text("Check again")'); await run(B, 1500);
  await B.waitForSelector('#sentbox, #answered');
  assert.strictEqual(of(w, 'send').length, 1, 'one reply went out between the two windows');
  assert.strictEqual(w.dispatches.filter((d) => d.p && d.p.thread_id === 't1' && d.a !== 'prepare' && d.a !== 'send').length, 0, 'checking again asked the engine for nothing new');

  // a reply that has gone out from one window is not sent again from the other, which still shows the old draft
  await openConv(A, 't2'); await openConv(B, 't2');
  await sendNow(A); await run(A, 4000); await A.waitForSelector('#sentbox');
  assert.strictEqual(of(w, 'send').filter((d) => d.p.thread_id === 't2').length, 1);
  assert.strictEqual(await B.locator('#draftview').count(), 1, 'the other window still has its draft on screen');
  const before = w.dispatches.length;
  await sendNow(B); await run(B, 4000);
  assert.strictEqual(of(w, 'send').filter((d) => d.p.thread_id === 't2').length, 1, 'not sent a second time');
  await B.waitForSelector('#answered');
  assert((await B.textContent('#senderror')).includes(REFUSED), 'he is told why, in the engine\'s own words');
  assert.deepStrictEqual(w.dispatches.slice(before).map((d) => d.a), ['thread'], 'the conversation was read again so his reply is in front of him; nothing else was asked');
  assert.strictEqual(await B.locator('#msgs .msg.mine').count(), 1, 'his reply from the other window is on screen');
  // a deliberate follow-up from that window is still his to send: the sheet names it, and the send says follow_up
  assert.strictEqual(await B.textContent('#keptnote'), 'Your unsent text is kept on this device. It can only go out as a follow-up, after you confirm it.');
  await B.click('#followupbtn'); await B.waitForSelector('#reply');
  assert((await B.inputValue('#reply')).includes(DRAFTMARK), 'the text he had is in the editor, as a follow-up');
  assert.strictEqual(await B.textContent('#followupnote'), 'You already replied here. This will be a second reply to this conversation.');
  await B.click('#sendbtn'); await B.waitForSelector('#sheetsecond');
  await B.click('#sendnow'); await run(B, 4000); await B.waitForSelector('#sentbox');
  const t2 = of(w, 'send').filter((d) => d.p.thread_id === 't2');
  assert.deepStrictEqual(t2.map((d) => d.p.follow_up === true), [false, true], 'one reply, then one confirmed follow-up');

  // the reply run and its outbox in a second window: a reply that went out from the first is not confirmed twice
  await go(A, '#/replies'); await A.waitForSelector('#replies-prepare'); await A.click('#replies-prepare'); await run(A, 5000); await A.waitForSelector('#run-start');
  w.hold.send = true;
  await A.click('#run-start'); await A.waitForSelector('#reply-run'); await sendNow(A); await run(A, 3500);
  assert.deepStrictEqual(of(w, 'send').filter((d) => d.p.thread_id === 't3').length, 1, 'the outbox in the first window sent t3');
  const C = await openReal(ctx, 'window-C', '#/replies');   // opened while that send is out: it shows as not confirmed there
  await C.waitForSelector('#outbox');
  assert.deepStrictEqual(await C.evaluate(() => MD.replies.outbox.list().map((x) => x.state)), ['unknown'], 'a third window does not take the reply over');
  assert.strictEqual(await C.evaluate(() => MD.replies.outbox.stopped()), true, 'and sends nothing until he has checked');
  for (const how of ['tap', 'key']) { await pressAll(C, '#/replies', how, 60); await run(C, 1500); }
  assert.strictEqual(of(w, 'send').filter((d) => d.p.thread_id === 't3').length, 1, 'pressing everything in the third window sends nothing');
  w.hold.send = false; await run(A, 4000);
  assert.strictEqual(of(w, 'send').length, 4, 'four sends in all: t1, t2, the t2 follow-up, t3');
  await ctx.close();
}

/* ------------------------------------------------ 2b / 3. a newer message; his own words are kept ------------------------------------------------ */
async function newerMessage(browser) {
  const w = newWorld(plainBrief(['n1', 'n2', 'n3']));
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await mockApi(ctx, w);
  const page = await openReal(ctx, 'newer');
  // he opens n1, gets a draft, changes it to his own words, and goes back
  await openConv(page, 'n1'); await page.waitForSelector('#draftview');
  await page.click('#editbtn');
  // he is in the box before the app's own "caret to the end" has run: what he selected is left alone, so typing
  // over a selection replaces it and is never appended to the draft (this was a race, seen as a flaky check)
  await page.evaluate(() => { const ta = document.getElementById('reply'); ta.focus(); ta.select(); });
  await run(page, 100);
  assert.deepStrictEqual(await page.evaluate(() => { const ta = document.getElementById('reply'); return [document.activeElement === ta, ta.selectionStart, ta.selectionEnd === ta.value.length]; }), [true, 0, true], 'his selection in the editor is not disturbed');
  await page.keyboard.type('My own words, half written.'); await run(page, 800);
  assert.strictEqual(await page.inputValue('#reply'), 'My own words, half written.', 'typed over the draft, not after it');
  // he marks n2 done, and leaves n3 with its untouched draft
  await openConv(page, 'n3'); await page.waitForSelector('#draftview');
  await go(page, '#/replies'); await page.waitForSelector('.reply-item');
  await page.click('.reply-item[data-thread-id=n2] .rep-done');
  assert.deepStrictEqual(await page.$$eval('.reply-item', (r) => r.map((x) => x.getAttribute('data-thread-id') + ':' + x.getAttribute('data-state'))), ['n1:edited', 'n3:ready']);
  assert.strictEqual(of(w, 'prepare').length, 2);
  // the next brief: Jordan has written again in all three
  for (const tid of ['n1', 'n2', 'n3']) w.extra[tid] = 'One more thing about ' + tid + ': NEWER-' + tid;
  w.brief = JSON.parse(JSON.stringify(w.brief)); w.brief.generated_at = iso(-60000);
  w.brief.emails.forEach((e) => { e.received_at = iso(-30000); });
  await page.clock.runFor(120000);
  await go(page, '#/today'); await page.waitForSelector('#refreshbtn'); await page.click('#refreshbtn'); await run(page, 2500);
  await page.waitForFunction(() => !MD.state.refreshing);
  // the conversation he marked done is back: the mark was about the message he had seen
  await go(page, '#/replies'); await page.waitForSelector('.reply-item');
  assert.deepStrictEqual(await page.$$eval('.reply-item', (r) => r.map((x) => x.getAttribute('data-thread-id') + ':' + x.getAttribute('data-state'))), ['n1:edited', 'n2:new', 'n3:new'], 'a newer message puts a "done" conversation back, and what was prepared before it is no longer "ready"');
  assert.strictEqual(await page.locator('#run-start').count(), 0, 'a draft written before the newer message is not offered in a reply run');
  // opening n3 reads it again: the newer message is on screen before any reply can go
  await openConv(page, 'n3');
  assert.strictEqual(of(w, 'prepare').filter((d) => d.p.items[0].thread_id === 'n3').length, 2, 'read again, with one prepare');
  assert((await page.textContent('#msgs')).includes('NEWER-n3'), 'the newest message is in front of him');
  // opening n1: read again too, and his own words are still his; the new draft is offered beside them, not over them
  await openConv(page, 'n1');
  assert((await page.textContent('#msgs')).includes('NEWER-n1'));
  await page.waitForSelector('#draftoffer');
  assert.strictEqual(await page.inputValue('#reply'), 'My own words, half written.', 'his unsent words are exactly as he left them');
  assert(!(await page.inputValue('#reply')).includes(DRAFTMARK));
  await page.click('#keepmine');
  assert.strictEqual(await page.inputValue('#reply'), 'My own words, half written.');
  // a reload: his words come back from this device; the draft that arrives is again only offered
  await page.reload(); await run(page, 1500); await page.waitForFunction(() => window.MD && MD.state.briefStatus === 'ok');
  await openConv(page, 'n1'); await page.waitForSelector('#draftoffer');
  assert.strictEqual(await page.inputValue('#reply'), 'My own words, half written.', 'after a reload too');
  await page.click('#usenew'); await page.waitForSelector('#draftview');
  assert((await page.textContent('#draftview')).includes(DRAFTMARK), 'he chose the new draft himself');
  await page.click('#undobtn');
  assert.strictEqual(await page.textContent('#draftview'), 'My own words, half written.', 'and can go back to his own');
  assert.strictEqual(of(w, 'send').length, 0);
  await ctx.close();
}

/* ------------------------------------------------ 4 and 5. untrusted text everywhere; network, console and storage ------------------------------------------------ */
const KEEP = new Set(['account_key', 'thread_id', 'id', 'key', 'kind', 'severity', 'role', 'lane', 'lanes', 'source_keys', 'event_ids', 'who', 'provider', 'timezone', 'today', 'start', 'end', 'generated_at', 'received_at', 'asked_at',
  'version', 'engine_version', 'color', 'slots', 'message_id', 'status', 'date', 'answered_at', 'finished_at', 'action', 'request_id', 'sent_at', 'until']);
function hostile(x, key) {
  if (typeof x === 'string') return KEEP.has(key) ? x : (key === 'link' ? 'javascript:window.__pwned=1' : PWN + x);
  if (Array.isArray(x)) return KEEP.has(key) ? x : x.map((v) => hostile(v, key));
  if (x && typeof x === 'object') { const o = {}; for (const k of Object.keys(x)) o[k] = hostile(x[k], k); return o; }
  return x;
}
async function untrusted(browser) {
  // the demo's own brief and calendar, with markup put into every string a person or a calendar could have written
  const d = await openDemo(browser, 'hostile-source', { clock: new Date('2026-12-15T09:00:00-06:00') });
  const src = await d.page.evaluate(() => ({ brief: JSON.parse(JSON.stringify(MD.state.brief)), calendar: JSON.parse(JSON.stringify(MD.demo.calendar())) }));
  await d.ctx.close();
  const brief = hostile(src.brief), calendar = hostile(src.calendar);
  brief.timezone = src.brief.timezone; calendar.timezone = src.calendar.timezone; calendar.day_window = src.calendar.day_window; calendar.range = src.calendar.range; calendar.busy = src.calendar.busy;
  brief.texts[0].handle = '+1615"><img src=x onerror="window.__pwned=1">';
  const w = newWorld(brief, calendar);
  const base = w.answer;
  w.thread = (ak, tid) => ({ account_key: ak, account: PWN + 'Realty', account_address: 'realty@example.com', thread_id: tid, subject: PWN + 'About ' + tid,
    messages: [{ id: 'm1', from_name: PWN + 'Jordan', from_email: 'jordan@example.com', to: [PWN + 'realty@example.com'], cc: [PWN], date: iso(3600000), body_text: PWN + ' ' + BODYMARK + ' <script>window.__pwned=1</script>', is_owner: false }]
      .concat(w.answered[tid] ? [{ id: 'mine', from_name: 'Chris', from_email: 'realty@example.com', to: ['jordan@example.com'], cc: [], date: iso(500), body_text: w.answered[tid], is_owner: true }] : []),
    reply_to: ['jordan@example.com'], reply_all_cc: ['kit@example.com'], answered: !!w.answered[tid], answered_at: w.answered[tid] ? iso(500) : '' });
  w.draft = () => ({ text: PWN + '\n' + DRAFTMARK + '\n\nGrateful,\nChris', subject: PWN + 'Re', to: ['jordan@example.com'], cc: [], voice: false, check: [PWN + 'Mentions <b>3:00 PM</b>, which is not in the conversation.'] });
  w.answer = (a, p, id) => {
    if (a === 'search') return { results: [{ account_key: 'a0', account: PWN + 'Realty', thread_id: 's1', subject: PWN + 'Found', sender_name: PWN + 'Sam', sender_email: 'sam@example.com', snippet: PWN + 'snippet', date: iso(7200000), message_count: 2, unread: true, replied: false }], notices: [PWN + 'One account could not be searched.'] };
    if (a === 'status') return { engine: { version: PWN + '1.2.0', sending: true, drafting: false, accounts: [{ account_key: 'a0', label: PWN + 'Realty', address: PWN + 'realty@example.com', connected: false, can_send: false, problem: PWN + 'Needs sign-in.' }], calendars: [{ label: PWN + 'iCloud', connected: false, problem: PWN + 'Sign-in failed.', lane: 'family' }] } };
    return base(a, p, id);
  };
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/Chicago' });
  await mockApi(ctx, w);
  const page = await ctx.newPage();
  await page.addInitScript(initScript, { token: TOKEN });
  watch(page, 'hostile', true);
  await page.clock.install({ time: new Date('2026-12-15T09:00:00-06:00') });
  await page.goto(BASE + '/'); await page.clock.runFor(1500);
  await page.waitForFunction(() => window.MD && MD.state.briefStatus === 'ok' && MD.state.calendarStatus === 'ok');
  let screens = 0;
  const clean = async (where, wantText) => {
    screens++;
    const r = await page.evaluate(() => ({
      injected: document.querySelectorAll('[data-x="pwn"], img, iframe, object, embed, [onerror], [onclick], a[href^="javascript:"], main script, #sheetroot script').length,
      pwned: window.__pwned || null, text: document.body.textContent.includes('<img src=x onerror=') }));
    assert.strictEqual(r.injected, 0, where + ': no element was made from data');
    assert.strictEqual(r.pwned, null, where + ': no script from data ran');
    if (wantText !== false) assert(r.text, where + ': the markup shows as the text it is');
  };
  await page.waitForSelector('#myday'); await clean('Today');
  await page.click('.myday-overlap .ovl-mute'); await page.waitForSelector('#mutesheet'); await clean('Today: never flag which one'); await page.keyboard.press('Escape');
  await page.screenshot({ path: path.join(SHOTS, 'rules-untrusted-today.png') });
  await go(page, '#/calendar'); await page.waitForSelector('#cal-board'); await clean('Calendar, lanes');
  await page.click('.cal-event'); await page.waitForSelector('#cal-event-sheet'); await clean('Calendar: an event');
  assert.strictEqual(await page.locator('#cal-event-sheet a[href^="javascript"]').count(), 0, 'an event link from data is never a link the app follows');
  await page.keyboard.press('Escape');
  await page.click('[data-view=agenda]'); await clean('Calendar, agenda');
  await page.click('#cal-x-all'); await clean('Calendar: every overlap');
  await page.click('.cal-conflict .cal-mute'); await page.waitForTimeout(50); await clean('Calendar: never flag'); if (await page.locator('#sheetroot .sheet').count()) await page.keyboard.press('Escape');
  await go(page, '#/settings'); await page.waitForSelector('#calendars-list'); await clean('Settings: calendars');
  await page.click('#checksetup'); await run(page, 4000); await page.waitForSelector('#checklist'); await clean('Settings: the setup report');
  await go(page, '#/search'); await page.waitForSelector('#q'); await page.fill('#q', 'anything'); await page.click('.searchform button[type=submit]'); await run(page, 4000); await page.waitForSelector('#reslist button.item'); await clean('Search results');
  await go(page, '#/replies'); await page.waitForSelector('.reply-item'); await clean('Replies');
  const store0 = await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + document.cookie);
  assert(!store0.includes(BODYMARK) && !store0.includes(DRAFTMARK), 'before anything is opened, no mail text on the device');
  await page.click('#replies-prepare'); await run(page, 6000); await page.waitForSelector('#run-start'); await clean('Replies, prepared');
  const store1 = await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + document.cookie);
  assert(!store1.includes(BODYMARK) && !store1.includes(DRAFTMARK), 'eight conversations and drafts prepared: none of their text is stored on the device');
  await page.click('#run-start'); await page.waitForSelector('#reply-run'); await clean('The reply run');
  assert.strictEqual(await page.locator('#novoice').count(), 1, 'a draft written without his voice notes says so');
  await page.click('#editbtn'); await page.waitForSelector('#reply'); await clean('The editor');
  await page.click('#editbtn');
  await page.click('#sendbtn'); await page.waitForSelector('#sendsheet'); await clean('The confirmation sheet');
  await page.screenshot({ path: path.join(SHOTS, 'rules-untrusted-sheet.png') });
  await page.click('#sendnow'); await run(page, 5000);
  await page.click('#run-leave'); await page.waitForSelector('#outbox'); await page.waitForSelector('.outbox-item[data-state="sent"]'); await clean('The outbox');
  const tid = await page.evaluate(() => MD.state.brief.texts[0].id);
  await go(page, '#/replies/text/' + encodeURIComponent(tid)); await run(page, 4000); await page.waitForSelector('#text-composer'); await clean('A text');
  assert.strictEqual(await page.evaluate(() => [...document.querySelectorAll('a[href^="sms:"]')].filter((a) => /[<>"\s]/.test(a.getAttribute('href').split('&body=')[0])).length), 0, 'a phone number from data never puts markup into the Messages link');
  const wk = await page.evaluate(() => { const x = MD.state.brief.waiting[0]; return x.account_key + '/' + x.thread_id; });
  await go(page, '#/c/' + wk); await run(page, 4000); await page.waitForSelector('#composer'); await clean('A conversation');
  assert.strictEqual(await page.locator('#gmaillink').count() ? (await page.getAttribute('#gmaillink', 'href')).startsWith('https://mail.google.com/mail/?authuser=') : true, true, 'the Gmail link is built from the fixed prefix');

  // 5. where things went: only api.github.com; the token only in the Authorization header; no mail text in an address
  assert(w.requests.length >= 12, 'a full walk: ' + w.requests.length + ' requests');
  for (const r of w.requests) {
    assert(r.url.startsWith('https://api.github.com/repos/o/r/'), 'only this repository on api.github.com: ' + r.url);
    assert.strictEqual(r.auth, 'Bearer ' + TOKEN, 'the token rides in the Authorization header');
    assert(!r.url.includes(TOKEN) && !r.url.includes(BODYMARK) && !r.url.includes(DRAFTMARK) && !/pwn|%3C|</i.test(r.url), 'nothing private or untrusted in an address: ' + r.url);
    assert(!r.body.includes(TOKEN), 'the token is never in a request body');
    assert(!r.body.includes(BODYMARK), 'mail text is never sent back to the engine');
  }
  const withDraft = w.dispatches.filter((x) => JSON.stringify(x.p).includes(DRAFTMARK)).map((x) => x.a);
  assert.deepStrictEqual(withDraft, ['send'], 'the draft text left the device once: in the send he confirmed');
  assert.strictEqual(of(w, 'send').length, 1);
  // what this device holds afterwards: the token in Settings only; no mail text; the reply that went out is not kept
  const ls = await page.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) o[localStorage.key(i)] = localStorage.getItem(localStorage.key(i)); return o; });
  for (const k of Object.keys(ls)) {
    assert.strictEqual(ls[k].includes(TOKEN), k === 'wlh.settings', 'the token is stored under wlh.settings only (' + k + ')');
    assert(!ls[k].includes(BODYMARK), 'no mail text in storage (' + k + ')');
    assert(!ls[k].includes(DRAFTMARK), 'no draft text left in storage once it was sent (' + k + ')');
  }
  assert.strictEqual(await page.evaluate(() => sessionStorage.length + document.cookie.length), 0, 'nothing in session storage or cookies');
  assert(!(await page.evaluate(() => location.href)).includes(TOKEN));
  const cached = await page.evaluate(async () => { const out = []; for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) out.push(r.url); return out; });
  assert(cached.every((u) => u.startsWith(BASE + '/')), 'the offline cache holds the app\'s own files only: ' + cached.join(' '));
  assert(screens >= 18, 'every screen and sheet was looked at: ' + screens);
  await ctx.close();
}

(async () => {
  const { server, base } = await serveApp(); BASE = base;
  const browser = await chromium.launch();
  const only = process.argv.slice(2);
  const steps = [['doubleTap', doubleTap], ['twoWindows', twoWindows], ['newerMessage', newerMessage], ['untrusted', untrusted], ['tabsAgree', tabsAgree], ['everyControl', everyControl]];
  for (const [name, fn] of steps) {
    if (only.length && !only.includes(name)) continue;
    const t = Date.now();
    await fn(browser);
    console.log('  ' + name + ' ok (' + Math.round((Date.now() - t) / 1000) + ' s)');
  }
  await browser.close(); server.close();
  if (problems.length) { console.log('PROBLEMS (' + problems.length + '):\n' + [...new Set(problems)].join('\n')); process.exit(1); }
  console.log('rules suite OK: ' + assert.count() + ' checks, 0 console errors, 0 CSP violations');
})().catch((e) => { console.error('FAILED', e); console.log([...new Set(problems)].join('\n')); process.exit(1); });
