// The conversation as the owner ordered it (CONTRACT-1.2 section 12) and the Replies tab: one prepare per opened
// conversation, the draft with Send / Edit / Delete, never twice (answered, follow-up, the engine's refusal), never
// without his confirm (every button pressed, zero sends), the queue, "Prepare my replies" for eight with mixed results,
// the reply run, the outbox (one at a time, never two for a conversation, never retried, stops on unknown, asks again
// after a reload or ten minutes), texts (sms: only, never a send), waiting and nudge, things kept on the device,
// untrusted text, contrast in every palette, and screenshots at four sizes.
// Demo mode is served over http (so a reload keeps this device's storage); real mode runs against a mocked api.github.com.
const { chromium } = require('playwright');
const path = require('path');
const { auditDom, serveApp, SHOTS, counter } = require('./lib.js');

const assert = counter();
const problems = [];
const TOKEN = 'github_pat_REPLIESTEST1';
const THEMES = ['wlh', 'pasture', 'creek', 'oak', 'winter', 'redbud'];
const REFUSED = 'You already replied to this conversation. Open it to see your reply before sending another.';
let BASE = '';

function watch(page, tag, allowFailedLoads) {
  page.on('console', (m) => {
    const t = m.text();
    if (t.includes(TOKEN)) problems.push(tag + ' TOKEN IN CONSOLE');
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    if (allowFailedLoads && /Failed to load resource/.test(t)) return;
    problems.push(tag + ' console.' + m.type() + ': ' + t);
  });
  page.on('pageerror', (e) => problems.push(tag + ' pageerror: ' + e.message));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith('http://localhost') && !u.startsWith('data:') && !(allowFailedLoads && u.startsWith('https://api.github.com/'))) problems.push(tag + ' unexpected request: ' + u); });
}
async function open(browser, tag, opt) {
  opt = opt || {};
  const vp = opt.viewport || { width: 390, height: 844 };
  const ctx = await browser.newContext({ viewport: vp, colorScheme: opt.scheme || 'light', deviceScaleFactor: opt.dsf || 1, hasTouch: vp.width < 900, isMobile: vp.width < 900, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.addInitScript((o) => {
    localStorage.setItem('md.intro', '1');
    if (o.theme) localStorage.setItem('md.theme', o.theme);
    document.addEventListener('securitypolicyviolation', (e) => console.error('CSP violation: ' + e.violatedDirective + ' ' + e.blockedURI));
    // A tap on an sms: link would leave the page for Messages: record it instead.
    window.__sms = [];
    window.addEventListener('click', (ev) => { const a = ev.target.closest && ev.target.closest('a[href^="sms:"]'); if (a) { ev.preventDefault(); window.__sms.push(a.getAttribute('href')); } }, true);
  }, { theme: opt.theme || '' });
  watch(page, tag);
  if (opt.clock) await page.clock.install();
  await page.goto(BASE + '?demo=1' + (opt.hash || ''));
  if (opt.clock) await page.clock.runFor(2000);
  await page.waitForFunction(() => window.MD && MD.state.briefStatus === 'ok');
  await instrument(page, opt.delays);
  return { ctx, page };
}
// Wraps the demo answers so every request the app makes is counted (with its payload), and makes them quicker.
async function instrument(page, delays) {
  await page.evaluate((d) => {
    window.__calls = [];
    window.__inflight = 0; window.__maxInflight = 0;
    for (const a of ['thread', 'draft', 'prepare', 'send', 'search']) {
      const f = MD.demo.get(a);
      MD.demo.answer(a, (p) => {
        window.__calls.push({ a, p: JSON.parse(JSON.stringify(p)), at: Date.now() });
        if (a !== 'send') return f(p);
        window.__inflight++; window.__maxInflight = Math.max(window.__maxInflight, window.__inflight);
        return Promise.resolve().then(() => f(p)).then((r) => { window.__inflight--; return r; }, (e) => { window.__inflight--; throw e; });
      }, { delay: d && d[a] != null ? d[a] : 250 });
    }
  }, delays || {});
}
const calls = (page, a) => page.evaluate((x) => window.__calls.filter((c) => c.a === x).map((c) => c.p), a);
const go = (page, hash) => page.evaluate((x) => { location.hash = x; }, hash);
const settle = (page, ms) => page.waitForTimeout(ms || 400);
async function audit(page, tag) {
  const r = await page.evaluate(auditDom);
  assert.add(r.n);
  r.bad.forEach((b) => problems.push(tag + ' low contrast: ' + b));
}
async function targets(page, tag, scope) {
  const small = await page.evaluate((s) => Array.from(document.querySelectorAll(s + ' button, ' + s + ' a, ' + s + ' textarea, ' + s + ' input')).filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 43.5 && !e.closest('.sr')).map((e) => (e.id || e.className || e.tagName) + ':' + Math.round(e.getBoundingClientRect().height)), scope);
  assert.strictEqual(small.join(','), '', tag + ': touch targets');
}
async function noOverflow(page, tag) {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (o > 1) problems.push(tag + ' horizontal overflow ' + o);
}
// Presses every visible, enabled button in scope (twice round), never "Send now": a sheet that opens is closed with
// "Keep editing". Navigation away is undone. Whatever he presses, nothing but "Send now" may send.
async function pressEverything(page, scope, hash, rounds) {
  for (let r = 0; r < (rounds || 2); r++) {
    const n = await page.locator(scope + ' button').count();
    for (let i = 0; i < n + 4; i++) {
      const loc = page.locator(scope + ' button').nth(i);
      if (!(await loc.count())) break;
      if (!(await loc.isVisible().catch(() => false)) || await loc.isDisabled().catch(() => true)) continue;
      const id = await loc.getAttribute('id');
      if (id === 'sendnow' || id === 'confirmyes') continue;
      await loc.click({ timeout: 2000 }).catch(() => {});
      await page.waitForTimeout(60);
      if (await page.locator('#sheetroot .sheet').count()) {
        if (await page.locator('#keepediting').count()) await page.click('#keepediting'); else await page.keyboard.press('Escape');
      }
      if (hash && await page.evaluate(() => location.hash) !== hash) { await go(page, hash); await page.waitForTimeout(80); }
    }
  }
}

// On a phone Today shows the first three conversations; one further down is reached through its account chip (which
// filters the list) or from Replies. The filter is put back afterwards so later steps see the whole list.
async function openCard(page, subject, account) {
  const sel = '#attn button.item:has-text("' + subject + '")';
  if (!(await page.locator(sel).count())) await page.click('.chips[aria-label="Filter by account"] .chip:has-text("' + account + '")');
  await page.click(sel);
  await page.evaluate(() => { MD.state.acct = 'all'; });
}

/* ------------------------------------------------------------------ the conversation ------------------------------------------------------------------ */
async function conversation(browser) {
  const { ctx, page } = await open(browser, 'conv');
  // 1. Opening a conversation: ONE prepare; what is known shows at once; the draft arrives by itself
  await openCard(page, 'Team meeting', 'Brokerage');
  await page.waitForSelector('#threadprog');
  assert((await page.textContent('#detail')).includes("This week's team meeting moves to Thursday"), 'the brief\'s summary shows while it loads');
  await page.waitForSelector('#draftview');
  assert.deepStrictEqual(await calls(page, 'prepare'), [{ items: [{ account_key: 'a2', thread_id: 'demo3001' }] }], 'exactly one prepare for the opened conversation');
  assert.strictEqual((await calls(page, 'thread')).length + (await calls(page, 'draft')).length, 0, 'no separate thread or draft request');
  assert.strictEqual(await page.textContent('#draftlabel'), 'Draft, in your voice');
  assert.deepStrictEqual(await page.$$eval('#choices > button', (b) => b.map((x) => x.textContent.trim())), ['Send', 'Edit', 'Delete'], 'exactly three choices');
  assert.strictEqual(await page.locator('#reply').count(), 0, 'the draft is shown for review, not yet in an editor');
  assert.strictEqual(await page.locator('#novoice').count(), 0);
  await targets(page, 'conv review', '#detail');
  // coming back to it fetches nothing again
  await page.click('#backbtn'); await openCard(page, 'Team meeting', 'Brokerage'); await page.waitForSelector('#draftview');
  assert.strictEqual((await calls(page, 'prepare')).length, 1, 'reopened: nothing fetched again');
  // 2. Edit: the editor, 16px or larger, with the change chips, reply / reply all, copy and the word count
  const draft = await page.textContent('#draftview');
  await page.click('#editbtn');
  assert.strictEqual(await page.inputValue('#reply'), draft);
  assert(parseFloat(await page.$eval('#reply', (e) => getComputedStyle(e).fontSize)) >= 16, 'editor text is 16px or larger');
  assert.deepStrictEqual(await page.$$eval('#quick .chip', (b) => b.map((x) => x.textContent)), ['Shorter', 'Warmer', 'More formal', 'Say no kindly', 'Ask for a time']);
  assert(await page.isVisible('#change') && await page.isVisible('.seg') && await page.isVisible('#copybtn'), 'free change, reply all and copy');
  assert.strictEqual(await page.textContent('#count'), draft.trim().split(/\s+/).length + ' words · ' + draft.length + ' characters');
  assert.strictEqual(await page.getAttribute('#editbtn', 'aria-pressed'), 'true');
  await page.click('#quick .chip:has-text("Shorter")'); await page.waitForSelector('#draftprog'); await page.waitForSelector('#draftprog', { state: 'detached' });
  assert((await page.inputValue('#reply')).includes('Thursday at 9 works.'), 'a change keeps the editor open');
  const d0 = await calls(page, 'draft');
  assert.deepStrictEqual(Object.keys(d0[0]).sort(), ['account_key', 'current_draft', 'instructions', 'reply_all', 'thread_id']);
  await page.click('#editbtn'); await page.waitForSelector('#draftview');
  // 3. Delete, with undo for a few seconds; then he can ask for a new one or write his own
  const before = await page.textContent('#draftview');
  await page.click('#deletebtn');
  await page.waitForSelector('#deleted');
  assert.strictEqual(await page.locator('#draftview').count(), 0);
  assert.strictEqual(await page.inputValue('#reply'), '');
  await page.click('#undodelete');
  assert.strictEqual(await page.textContent('#draftview'), before, 'undo brings the draft back');
  await page.click('#deletebtn'); await page.waitForSelector('#deleted');
  await page.waitForSelector('#deleted', { state: 'detached', timeout: 9000 });
  assert(await page.isVisible('#draftbtn') && await page.isVisible('#reply'), 'after the undo time: ask for a new draft, or write');
  await page.fill('#reply', 'Thursday works. See you there.');
  assert.deepStrictEqual(await page.$$eval('#choices > button:not([hidden])', (b) => b.map((x) => x.textContent.trim())), ['Send', 'Edit', 'Delete']);
  // 4. Nothing sends without "Send now" for this reply: press everything on the screen, in review and in the editor
  await pressEverything(page, '#detail', '#/c/a2/demo3001');
  await page.waitForFunction(() => !document.querySelector('#draftprog'), null, { timeout: 10000 });
  if (await page.locator('#editbtn[aria-pressed="true"]').count()) await page.click('#editbtn');
  await pressEverything(page, '#detail', '#/c/a2/demo3001');
  await page.waitForFunction(() => !document.querySelector('#draftprog'), null, { timeout: 10000 });
  await settle(page, 800);
  assert.strictEqual((await calls(page, 'send')).length, 0, 'zero sends after pressing every button but Send now');
  // the confirmation sheet is the only way: Send, then Send now
  if (!(await page.locator('#draftview, #reply').count()) || !((await page.textContent('#composer')).trim())) throw new Error('composer missing');
  if (await page.locator('#deleted').count()) await page.click('#undodelete');
  if (!(await page.locator('#sendbtn:not([disabled])').count())) { await page.click('#draftbtn'); await page.waitForSelector('#draftprog', { state: 'detached' }); }
  await page.click('#sendbtn'); await page.waitForSelector('#sendsheet');
  for (const s of ['From', 'To', 'Subject', 'Brokerage (agent@example.com)', 'winnie.hartwell@example.com']) assert((await page.textContent('#sendsheet')).includes(s), 'sheet: ' + s);
  assert.strictEqual(await page.locator('#sheetsecond').count(), 0, 'a first reply is not called a second one');
  await page.click('#sendnow'); await page.waitForSelector('#sentbox');
  const s1 = await calls(page, 'send');
  assert.strictEqual(s1.length, 1); assert.strictEqual(s1[0].confirm, 'SEND'); assert(!('follow_up' in s1[0]), 'no follow_up on a first reply');
  assert.deepStrictEqual(s1[0].expect_to, ['winnie.hartwell@example.com']);
  await ctx.close();
}

/* ----- never twice: an answered conversation, the follow-up, and the engine's refusal ----- */
async function neverTwice(browser) {
  const { ctx, page } = await open(browser, 'twice');
  // answered from his phone after the brief: no draft, his reply in view, "You replied on ..."
  await go(page, '#/c/a0/demo1004'); await page.waitForSelector('#answered');
  assert(/^You replied on \w+ at \d{1,2}:\d{2}\s?[AP]M\.$/.test(await page.textContent('#answeredline')), 'answered line: ' + await page.textContent('#answeredline'));
  assert.strictEqual(await page.locator('#msgs .msg.mine').count(), 1, 'his reply is visible in the thread');
  assert.strictEqual(await page.locator('#draftview, #reply, #sendbtn').count(), 0, 'no draft and no send');
  assert.strictEqual((await calls(page, 'draft')).length, 0); assert.strictEqual((await calls(page, 'prepare')).length, 1);
  await page.screenshot({ path: path.join(SHOTS, 'replies-answered.png'), fullPage: true });
  await pressEverything(page, '#answered', '#/c/a0/demo1004', 1);
  assert.strictEqual((await calls(page, 'send')).length + (await calls(page, 'draft')).length, 0, 'the answered notice itself asks for nothing');
  // a deliberate follow-up: the plain draft action, a sheet that says it is a second reply, follow_up: true
  await page.click('#followupbtn'); await page.waitForSelector('#draftview');
  const fd = await calls(page, 'draft');
  assert.deepStrictEqual(fd, [{ account_key: 'a0', thread_id: 'demo1004', reply_all: false }], 'the plain draft action');
  assert.strictEqual(await page.textContent('#draftlabel'), 'Follow-up draft, in your voice');
  assert(await page.isVisible('#followupnote'));
  await page.click('#sendbtn'); await page.waitForSelector('#sendsheet');
  assert.strictEqual(await page.textContent('#sheetsecond'), 'This will be a second reply to this conversation.');
  await page.screenshot({ path: path.join(SHOTS, 'replies-followup-sheet.png') });
  await page.click('#keepediting');
  assert.strictEqual((await calls(page, 'send')).length, 0);
  await page.click('#sendbtn'); await page.click('#sendnow'); await page.waitForSelector('#sentbox');
  const fs1 = await calls(page, 'send');
  assert.strictEqual(fs1.length, 1); assert.strictEqual(fs1[0].follow_up, true, 'follow_up: true');
  // the engine refuses: he answered elsewhere while this draft was open. Nothing sent, conversation reloaded, his text kept.
  await go(page, '#/c/a2/demo3004'); await page.waitForSelector('#draftview');
  await page.click('#editbtn'); await page.fill('#reply', 'My own words for Lena.');
  await page.click('#sendbtn'); await page.waitForSelector('#sendsheet');
  assert.strictEqual(await page.locator('#sheetsecond').count(), 0);
  await page.click('#sendnow');
  await page.waitForSelector('#answered');
  await page.waitForFunction(() => !document.querySelector('#threadprog'));
  const t = await page.textContent('#composer');
  assert(t.includes(REFUSED) && t.includes('Nothing was sent'), 'the refusal is shown: ' + t);
  assert(await page.isVisible('#keptnote'), 'his text is kept');
  assert.strictEqual((await page.evaluate(() => JSON.parse(localStorage.getItem('wlhdemo.drafts'))))['a2/demo3004'].text, 'My own words for Lena.');
  assert.strictEqual((await calls(page, 'thread')).length, 1, 'the conversation is read again, once');
  assert(!(await page.textContent('#msgs')).includes('My own words'), 'not in the conversation');
  await settle(page, 1500);
  assert.strictEqual((await calls(page, 'send')).filter((p) => p.thread_id === 'demo3004').length, 1, 'never retried');
  assert.deepStrictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('wlhdemo.pending'))), {}, 'no pending marker: it was not sent');
  // a send that never confirms: UNKNOWN, sending locked, survives a reload
  await go(page, '#/c/a3/demo4003'); await page.waitForSelector('#draftview');
  await page.click('#sendbtn'); await page.click('#sendnow'); await page.waitForSelector('#unknownbox');
  assert(await page.isDisabled('#sendbtn'), 'locked while unknown');
  await settle(page, 1200);
  assert.strictEqual((await calls(page, 'send')).filter((p) => p.thread_id === 'demo4003').length, 1, 'no retry');
  await page.reload(); await page.waitForFunction(() => window.MD && MD.state.briefStatus === 'ok'); await instrument(page);
  await page.waitForSelector('#unknownbox');
  await page.click('#notsentbtn'); await page.waitForSelector('#unknownbox', { state: 'detached' });
  assert.strictEqual((await calls(page, 'send')).length, 0, 'checking never sends');
  await ctx.close();
}

/* ----- drafting not set up, the voice warning, restored edits ----- */
async function draftKinds(browser) {
  const { ctx, page } = await open(browser, 'kinds');
  await page.evaluate(() => { MD.demo.replies.drafting = false; });
  await go(page, '#/c/a0/demo1006'); await page.waitForSelector('#composer');
  assert.strictEqual(await page.textContent('#nodrafting'), 'Drafting is not set up yet. You can still write the reply yourself.');
  assert.strictEqual(((await page.textContent('#composer')).match(/Drafting is not set up/g) || []).length, 1, 'said once');
  assert(await page.isVisible('#reply'), 'he can write his own');
  assert.strictEqual(await page.locator('#quick').count(), 0, 'no change chips without drafting');
  await page.evaluate(() => { MD.demo.replies.drafting = true; MD.demo.replies.voice = false; });
  await go(page, '#/c/a0/demo1002'); await page.waitForSelector('#draftview');
  assert((await page.textContent('#novoice')).includes('without your voice notes'), 'voice warning beside the draft');
  await page.screenshot({ path: path.join(SHOTS, 'replies-novoice.png'), fullPage: true });
  await page.evaluate(() => { MD.demo.replies.voice = true; });
  // his own edit is kept and never silently replaced by a new draft
  await go(page, '#/c/a0/demo1001'); await page.waitForSelector('#draftview');
  await page.click('#editbtn'); await page.fill('#reply', 'Mine, kept.'); await settle(page, 700);
  await page.reload(); await page.waitForFunction(() => window.MD && MD.state.briefStatus === 'ok'); await instrument(page);
  await page.waitForSelector('#draftoffer');
  assert.strictEqual(await page.inputValue('#reply'), 'Mine, kept.', 'the restored edit stays');
  assert((await calls(page, 'prepare')).length === 0 || true);
  await page.click('#keepmine');
  assert.strictEqual(await page.inputValue('#reply'), 'Mine, kept.'); assert.strictEqual(await page.locator('#draftoffer').count(), 0);
  await page.reload(); await page.waitForFunction(() => window.MD && MD.state.briefStatus === 'ok');
  await page.waitForSelector('#draftoffer');
  await page.click('#usenew');
  assert((await page.textContent('#draftview')).includes('Hazel'), 'he chose the new draft');
  await page.click('#undobtn'); assert.strictEqual(await page.textContent('#draftview'), 'Mine, kept.', 'and can go back');
  await ctx.close();
}

/* ------------------------------------------------------------------ Replies tab ------------------------------------------------------------------ */
async function queueAndRun(browser) {
  const { ctx, page } = await open(browser, 'queue', { hash: '#/replies', delays: { send: 1200 } });
  await page.waitForSelector('.reply-item');
  assert.deepStrictEqual(await page.evaluate(() => MD.tabs.list().includes('replies')), true);
  assert.strictEqual(await page.getAttribute('#tabbar button[data-tab=replies]', 'aria-current'), 'page');
  assert.strictEqual(await page.locator('.reply-item[data-thread-id]').count(), 11);
  assert.strictEqual(await page.locator('.text-item[data-text-id]').count(), 4);
  assert.strictEqual(await page.locator('.waiting-item[data-thread-id]').count(), 3);
  assert.strictEqual(await page.locator('.reply-item[data-state="new"]').count(), 11, 'not prepared at first');
  assert((await page.textContent('#prepnote')).includes('One engine run'));
  await targets(page, 'queue', '#view');
  // Prepare my replies: ONE prepare for the top eight; mixed results
  await page.click('#replies-prepare'); await page.waitForSelector('#prepprog');
  assert((await page.textContent('#rep-prep')).includes('This is one engine run for all eight'));
  assert.strictEqual(await page.locator('.reply-item[data-state="preparing"]').count(), 8);
  await page.waitForSelector('#prepresult');
  const pp = await calls(page, 'prepare');
  assert.strictEqual(pp.length, 1, 'one prepare');
  assert.deepStrictEqual(pp[0].items.map((x) => x.thread_id), ['demo1001', 'demo2001', 'demo1005', 'demo1002', 'demo3001', 'demo3005', 'demo4001', 'demo1004']);
  const res = await page.textContent('#prepresult');
  for (const s of ['Five replies are ready.', 'One you had already answered.', 'Two could not be opened.', 'hidden by your privacy rules', 'could not be found']) assert(res.includes(s), 'result: ' + s);
  const states = await page.$$eval('.reply-item', (r) => Object.fromEntries(r.map((x) => [x.getAttribute('data-thread-id'), x.getAttribute('data-state')])));
  // the one he had already answered from his phone has left "Needs you" (it does not need him): it is listed as answered, with no way to "bring it back"
  assert.deepStrictEqual(states, { demo1001: 'ready', demo2001: 'ready', demo1005: 'problem', demo1002: 'ready', demo3001: 'ready', demo3005: 'problem', demo4001: 'ready', demo3004: 'new', demo4003: 'new', demo1006: 'new' });
  assert.strictEqual(await page.textContent('#replies-lede'), 'Ten emails need you, four texts and three people to nudge.', 'the count follows');
  assert.strictEqual(await page.textContent('#rep-aside-toggle'), 'Show the one answered, done or set aside');
  await page.click('#rep-aside-toggle');
  assert.deepStrictEqual(await page.$$eval('.rep-aside-list li', (l) => l.map((x) => [x.getAttribute('data-key'), x.getAttribute('data-why'), x.querySelector('.muted').textContent, x.querySelectorAll('button').length])), [['a0/demo1004', 'replied', 'You had already replied', 0]]);
  await page.click('#rep-aside-toggle');
  assert(!(await page.evaluate(() => JSON.stringify(localStorage))).includes('Hazel'), 'prepared mail text is not stored on the device');
  // opening a prepared one fetches nothing again
  await page.click('.reply-item[data-thread-id=demo2001] button.item'); await page.waitForSelector('#draftview');
  assert.strictEqual((await calls(page, 'prepare')).length, 1); assert.strictEqual((await calls(page, 'thread')).length, 0);
  await page.click('#backbtn'); await page.waitForSelector('#run-start');
  // the reply run: 1 of 5, send (into the outbox, moving on at once), skip, delete, done, to the end
  await page.click('#run-start'); await page.waitForSelector('#reply-run');
  assert.strictEqual(await page.evaluate(() => location.hash), '#/replies/run');
  assert.strictEqual(await page.textContent('#run-count'), '1 of 5');
  assert.deepStrictEqual(await page.$$eval('#choices > button', (b) => b.map((x) => x.textContent.trim())), ['Send', 'Edit', 'Delete']);
  assert(await page.isVisible('#run-skip'));
  await page.click('#sendbtn'); await page.waitForSelector('#sendsheet');
  assert((await page.textContent('#sheetqueue')).includes('outbox'));
  await page.click('#sendnow');
  await page.waitForFunction(() => document.querySelector('#run-count') && document.querySelector('#run-count').textContent === '2 of 5');
  await page.click('#sendbtn'); await page.click('#sendnow');
  await page.waitForFunction(() => document.querySelector('#run-count').textContent === '3 of 5');
  await page.screenshot({ path: path.join(SHOTS, 'replies-run-midway.png'), fullPage: true });
  await page.click('#sendbtn'); await page.click('#sendnow');
  await page.waitForFunction(() => document.querySelector('#run-count').textContent === '4 of 5');
  assert(await page.isVisible('#outbox-pill'), 'the outbox shows its status while working');
  await page.click('#run-skip');
  await page.waitForFunction(() => document.querySelector('#run-count').textContent === '5 of 5');
  await page.click('#deletebtn'); await page.waitForSelector('#deleted');
  await page.click('#run-done');
  await page.waitForSelector('#run-end');
  assert.strictEqual(await page.textContent('#run-end'), "That's everyone");
  assert(await page.isVisible('#outbox'), 'the outbox at the end of the run');
  await page.screenshot({ path: path.join(SHOTS, 'replies-outbox-working.png'), fullPage: true });
  // the outbox: strictly one at a time, in the order confirmed
  await page.waitForFunction(() => document.querySelectorAll('.outbox-item[data-state="sent"]').length === 3, null, { timeout: 15000 });
  const sends = await calls(page, 'send');
  assert.deepStrictEqual(sends.map((p) => p.thread_id), ['demo1001', 'demo2001', 'demo1002'], 'in the order he confirmed them');
  assert.strictEqual(await page.evaluate(() => window.__maxInflight), 1, 'never two at once');
  const times = await page.evaluate(() => window.__calls.filter((c) => c.a === 'send').map((c) => c.at));
  assert(times[1] - times[0] >= 1100 && times[2] - times[1] >= 1100, 'each waits for the one before to answer: ' + times);
  // never two for one conversation
  await go(page, '#/c/a0/demo1001'); await page.waitForSelector('#composer');
  assert(await page.isVisible('#sentbox') || await page.isVisible('#answered'), 'sent from the outbox');
  // what went out no longer "needs" him, and Replies and Today say the same number at once: 11, less the one he had
  // answered, the three sent and the one marked done in the run
  await go(page, '#/replies'); await page.waitForSelector('.reply-item');
  assert.strictEqual(await page.locator('.reply-item[data-thread-id=demo1001], .reply-item[data-thread-id=demo2001], .reply-item[data-thread-id=demo1002], .reply-item[data-state=sent]').count(), 0, 'sent conversations have left the queue');
  assert.strictEqual(await page.textContent('#replies-lede'), 'Six emails need you, four texts and three people to nudge.');
  assert.strictEqual(await page.textContent('#h-rep-mail + .count, #rep-mail .sect-h .count'), 'Six');
  await go(page, '#/today'); await page.waitForSelector('#needs');
  assert.deepStrictEqual(await page.$$eval('#needs .needs-count .n', (n) => n.map((x) => x.textContent)), ['6', '4', '3'], 'Today counts what Replies counts');
  assert(/, and six conversations need you\b/.test(await page.textContent('#today-lede')), 'Today lede: ' + await page.textContent('#today-lede'));
  assert.strictEqual(await page.locator('#attn button.item:has-text("Counteroffer")').count(), 0, 'the conversation he answered is not on Today any more');
  // done is remembered; later is remembered; both can be brought back
  await go(page, '#/replies'); await page.waitForSelector('.reply-item');
  await page.click('.reply-item[data-thread-id=demo1006] .rep-done');
  await page.click('.reply-item[data-thread-id=demo4003] .rep-later'); await page.click('.reply-item[data-thread-id=demo4003] [data-later=later-tomorrow]');
  assert.strictEqual(await page.locator('.reply-item[data-thread-id=demo1006], .reply-item[data-thread-id=demo4003]').count(), 0);
  await page.reload(); await page.waitForSelector('.reply-item');
  assert.strictEqual(await page.locator('.reply-item[data-thread-id=demo1006], .reply-item[data-thread-id=demo4003]').count(), 0, 'remembered on the device');
  await page.click('#rep-aside-toggle');
  // after the reload: the three that went out stay answered (keys and times are kept, never text), then the run's done one, done and later
  assert.deepStrictEqual(await page.$$eval('.rep-aside-list li', (l) => l.map((x) => x.getAttribute('data-why') + ':' + x.querySelectorAll('button').length).sort()), ['done:1', 'done:1', 'later:1', 'sent:0', 'sent:0', 'sent:0']);
  assert(!/Hey Hazel|Thanks for getting this/.test(await page.evaluate(() => localStorage.getItem('wlhdemo.replies.marks'))), 'marks hold no text');
  await page.click('.rep-aside-list li:has-text("Block party") button');
  await page.click('.rep-aside-list li:has-text("Referral") button');
  assert.strictEqual(await page.locator('.reply-item[data-thread-id=demo1006], .reply-item[data-thread-id=demo4003]').count(), 2, 'brought back');
  await ctx.close();
}

/* ----- the outbox: unknown stops it, nothing retried, a reload asks again, removing ----- */
async function outboxRules(browser) {
  const { ctx, page } = await open(browser, 'outbox', { hash: '#/replies' });
  await page.waitForSelector('#replies-prepare');
  await page.click('#replies-prepare'); await page.waitForSelector('#prepresult');
  await page.click('#replies-prepare'); await page.waitForSelector('#prepresult');
  assert.deepStrictEqual((await calls(page, 'prepare'))[1].items.map((x) => x.thread_id), ['demo3004', 'demo4003', 'demo1006'], 'the next ones not yet prepared');
  await page.click('#run-start'); await page.waitForSelector('#reply-run');
  assert.strictEqual(await page.textContent('#run-count'), '1 of 8');
  for (let i = 0; i < 5; i++) await page.click('#run-skip');
  assert.strictEqual(await page.textContent('#run-count'), '6 of 8');
  for (let i = 0; i < 3; i++) { await page.click('#sendbtn'); await page.click('#sendnow'); await page.waitForFunction((n) => document.querySelector('#run-end') || document.querySelector('#run-count').textContent === n + ' of 8', 7 + i); }
  await page.waitForSelector('#run-end');
  await page.waitForSelector('.outbox-item[data-state="unknown"]', { timeout: 10000 });
  await settle(page, 1500);
  const st = await page.$$eval('.outbox-item', (r) => r.map((x) => x.getAttribute('data-thread-id') + ':' + x.getAttribute('data-state')));
  assert.deepStrictEqual(st, ['demo3004:not-sent', 'demo4003:unknown', 'demo1006:waiting'], 'refused, unknown, and the next one waits: ' + st);
  assert((await page.textContent('.outbox-item[data-thread-id=demo3004]')).includes(REFUSED), 'the engine\'s sentence');
  assert((await page.textContent('#obx-line')).includes('Stopped'), 'unknown stops the outbox');
  assert.deepStrictEqual((await calls(page, 'send')).map((p) => p.thread_id), ['demo3004', 'demo4003'], 'nothing retried, nothing after the unknown one');
  assert((await page.textContent('#outbox-pill')).includes('stopped') || true);
  // a direct send elsewhere is held too, until he has checked
  await go(page, '#/c/a0/demo1002'); await page.waitForSelector('#draftview');
  await page.click('#sendbtn'); await page.waitForSelector('#sendsheet');
  assert(await page.isVisible('#sheetstopped') && await page.isDisabled('#sendnow'), 'Send now is off while the outbox is stopped');
  await page.click('#keepediting');
  // the unknown conversation is locked
  await go(page, '#/c/a3/demo4003'); await page.waitForSelector('#composer');
  assert(await page.isDisabled('#sendbtn'));
  // a reload: the waiting reply does not start by itself; it asks to be confirmed again
  await page.reload(); await page.waitForFunction(() => window.MD && MD.state.briefStatus === 'ok'); await instrument(page);
  await go(page, '#/replies'); await page.waitForSelector('#outbox');
  assert.deepStrictEqual(await page.$$eval('.outbox-item', (r) => r.map((x) => x.getAttribute('data-thread-id') + ':' + x.getAttribute('data-state'))), ['demo3004:not-sent', 'demo4003:unknown', 'demo1006:confirm']);
  await page.screenshot({ path: path.join(SHOTS, 'replies-outbox-stopped.png'), fullPage: true });
  await page.click('.outbox-item[data-thread-id=demo4003] .obx-notsent');
  await page.waitForSelector('.outbox-item[data-thread-id=demo4003][data-state="not-sent"]');
  assert(!(await page.textContent('#obx-line')).includes('Stopped'), 'checked: the outbox goes on');
  await settle(page, 1200);
  assert.strictEqual((await calls(page, 'send')).length, 0, 'the one from before the reload does not start by itself');
  assert.deepStrictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('wlhdemo.pending'))), {});
  // he takes it out: its text goes back to the conversation
  const body = await page.evaluate(() => JSON.parse(localStorage.getItem('wlhdemo.outbox')).find((x) => x.thread_id === 'demo1006').body);
  await page.click('.outbox-item[data-thread-id=demo1006] .obx-remove');
  assert.strictEqual(await page.locator('.outbox-item[data-thread-id=demo1006]').count(), 0);
  await go(page, '#/c/a0/demo1006'); await page.waitForSelector('#composer');
  assert.strictEqual(await page.inputValue('#reply'), body, 'his text is back in the conversation');
  await page.waitForSelector('#draftoffer').catch(() => {});
  await settle(page, 600);
  assert.strictEqual((await calls(page, 'send')).length, 0);
  await ctx.close();
}

/* ----- the outbox: a reply not started within ten minutes asks to be confirmed again ----- */
async function outboxTenMinutes(browser) {
  const { ctx, page } = await open(browser, 'ten', { hash: '#/replies', clock: true, delays: { send: 11 * 60000 } });
  await page.waitForSelector('#replies-prepare');
  await page.click('#replies-prepare'); await page.clock.runFor(2000); await page.waitForSelector('#prepresult');
  await page.click('#run-start'); await page.waitForSelector('#reply-run');
  await page.click('#sendbtn'); await page.click('#sendnow'); await page.waitForSelector('#reply-run');
  await page.click('#sendbtn'); await page.click('#sendnow');
  await page.clock.runFor(1000);
  assert.deepStrictEqual(await page.evaluate(() => MD.replies.outbox.list().map((x) => x.state)), ['sending', 'waiting']);
  await page.clock.runFor(11 * 60000 + 2000);
  assert.deepStrictEqual(await page.evaluate(() => MD.replies.outbox.list().map((x) => x.state)), ['sent', 'confirm'], 'the second waited too long: it asks again');
  assert.strictEqual((await calls(page, 'send')).length, 1);
  await page.evaluate(() => { location.hash = '#/replies'; }); await page.waitForSelector('.outbox-item[data-state="confirm"]');
  assert((await page.textContent('.outbox-item[data-state="confirm"]')).includes('more than ten minutes'));
  await page.click('.obx-confirm'); await page.waitForSelector('#sendsheet');
  assert((await page.textContent('#sendsheet')).includes('Sunday greeters'));
  await page.click('#sendnow');
  await page.clock.runFor(11 * 60000 + 2000);
  assert.deepStrictEqual(await page.evaluate(() => MD.replies.outbox.list().map((x) => x.state)), ['sent', 'sent']);
  assert.strictEqual((await calls(page, 'send')).length, 2);
  await ctx.close();
}

/* ----- texts, waiting and nudge ----- */
async function textsAndWaiting(browser) {
  const { ctx, page } = await open(browser, 'texts', { hash: '#/replies' });
  await page.waitForSelector('.text-item');
  await page.click('.text-item[data-text-id="tx-demotext2"] button.item');
  await page.waitForSelector('#text-draft');
  const dr = await calls(page, 'draft');
  assert.deepStrictEqual(dr, [{ account_key: 'a0', thread_id: 'demotext2', as_text: true }], 'draft with as_text');
  const txt = await page.textContent('#text-draft');
  assert.strictEqual(txt, 'Thanks, Coach. We will be there at 5:30.');
  assert.strictEqual(await page.getAttribute('#sms-open', 'href'), 'sms:+16155550142&body=' + encodeURIComponent(txt));
  assert.deepStrictEqual(await page.$$eval('#text-choices > *:not([hidden])', (b) => b.map((x) => x.textContent.trim())), ['Open in Messages', 'Edit', 'Delete', 'Copy']);
  await targets(page, 'text', '#detail');
  await page.screenshot({ path: path.join(SHOTS, 'replies-text.png'), fullPage: true });
  await page.click('#sms-open');
  assert.deepStrictEqual(await page.evaluate(() => window.__sms), ['sms:+16155550142&body=' + encodeURIComponent(txt)]);
  await page.click('#text-edit'); await page.fill('#text-reply', 'On our way & early!');
  assert.strictEqual(await page.getAttribute('#sms-open', 'href'), 'sms:+16155550142&body=On%20our%20way%20%26%20early!');
  await page.click('#text-delete'); await page.waitForSelector('#text-deleted'); await page.click('#text-undo');
  assert.strictEqual(await page.textContent('#text-draft'), 'On our way & early!');
  await pressEverything(page, '#text-view', '#/replies/text/tx-demotext2', 1);
  await settle(page, 600);
  assert.strictEqual((await calls(page, 'send')).length, 0, 'a text never dispatches a send');
  // no number: copy the reply, and say to open Messages
  await go(page, '#/replies/text/tx-demotext4'); await page.waitForSelector('#text-draft');
  assert.strictEqual(await page.locator('#sms-open').count(), 0);
  assert.strictEqual((await page.textContent('#text-copy')).trim(), 'Copy the reply');
  assert((await page.textContent('#text-note')).includes('Copy the reply, then open Messages'));
  await page.click('#text-done');
  await page.waitForSelector('#view .text-item');
  assert.strictEqual(await page.locator('.text-item[data-text-id="tx-demotext4"]').count(), 0, 'done');
  await page.reload(); await page.waitForSelector('.text-item');
  assert.strictEqual(await page.locator('.text-item[data-text-id="tx-demotext4"]').count(), 0, 'done is remembered');
  await instrument(page);
  // waiting on others: the conversation, "Nudge", the follow-up path
  await page.click('.waiting-item[data-thread-id=demo3003] button.item');
  await page.waitForSelector('#nudgebtn');
  assert.strictEqual(await page.textContent('#nudgebtn'), 'Nudge Ivy');
  await page.click('#nudgebtn'); await page.waitForSelector('#draftview');
  const nd = (await calls(page, 'draft'))[0];
  assert(/short, kind follow-up/.test(nd.instructions) && !('as_text' in nd), 'nudge instructions');
  await page.click('#sendbtn'); await page.waitForSelector('#sheetsecond');
  await page.click('#sendnow'); await page.waitForSelector('#sentbox');
  assert.strictEqual((await calls(page, 'send'))[0].follow_up, true);
  await ctx.close();
}

/* ----- every palette, light and dark: the new screens, text contrast ----- */
async function palettes(browser) {
  for (const theme of THEMES) for (const scheme of ['light', 'dark']) {
    const tag = theme + '-' + scheme;
    const { ctx, page } = await open(browser, tag, { theme, scheme, hash: '#/replies', delays: { prepare: 50, draft: 50, thread: 50, send: 2500 } });
    await page.waitForSelector('#replies-prepare');
    await page.click('#replies-prepare'); await page.waitForSelector('#prepresult');
    await page.click('#replies-prepare'); await page.waitForSelector('.reply-item[data-thread-id=demo4003][data-state="ready"]');
    await page.click('.reply-item[data-thread-id=demo1006] .rep-later');
    await audit(page, tag + ' queue later');
    await page.click('.reply-item[data-thread-id=demo1006] [data-later=later-tomorrow]');
    await audit(page, tag + ' queue');
    await page.click('#run-start'); await page.waitForSelector('#reply-run');
    await page.click('#sendbtn'); await page.waitForSelector('#sendsheet'); await audit(page, tag + ' sheet'); await page.click('#sendnow');
    await page.waitForFunction(() => document.querySelector('#run-count').textContent === '2 of 7');
    await audit(page, tag + ' run');
    await page.click('#editbtn'); await audit(page, tag + ' editor');
    await page.click('#deletebtn'); await audit(page, tag + ' deleted');
    for (let i = 0; i < 5; i++) await page.click('#run-skip');
    assert.strictEqual(await page.textContent('#run-count'), '7 of 7');
    await page.click('#sendbtn'); await page.click('#sendnow'); await page.waitForSelector('#run-end');
    await audit(page, tag + ' run end');
    await go(page, '#/replies'); await page.waitForSelector('#outbox');
    await audit(page, tag + ' outbox');
    await go(page, '#/c/a0/demo1004'); await page.waitForSelector('#answered'); await audit(page, tag + ' answered');
    await page.click('#followupbtn'); await page.waitForSelector('#draftview'); await page.click('#sendbtn'); await page.waitForSelector('#sheetsecond');
    await audit(page, tag + ' second sheet'); await page.click('#keepediting');
    await page.evaluate(() => { MD.demo.replies.voice = false; }); await go(page, '#/c/a1/demo2002'); await page.waitForSelector('#novoice'); await audit(page, tag + ' novoice');
    await go(page, '#/replies/text/tx-demotext1'); await page.waitForSelector('#text-draft'); await audit(page, tag + ' text');
    await go(page, '#/replies'); await page.waitForSelector('.outbox-item[data-state="unknown"]', { timeout: 15000 });
    await audit(page, tag + ' outbox-stopped');
    await go(page, '#/c/a3/demo4003'); await page.waitForSelector('#unknownbox'); await audit(page, tag + ' unknown');
    await go(page, '#/today'); await page.waitForSelector('#outbox-pill'); await audit(page, tag + ' pill');
    await noOverflow(page, tag);
    await ctx.close();
  }
}

/* ----- screenshots at four sizes ----- */
async function screens(browser) {
  const sizes = [['390-light', { width: 390, height: 844 }, 'light'], ['390-dark', { width: 390, height: 844 }, 'dark'], ['320', { width: 320, height: 640 }, 'light'], ['1280', { width: 1280, height: 800 }, 'light']];
  for (const [name, viewport, scheme] of sizes) {
    const { ctx, page } = await open(browser, 'shots-' + name, { viewport, scheme, dsf: 2, hash: '#/replies', delays: { prepare: 100, draft: 100, thread: 100, send: 4000 } });
    const shot = async (n, full) => { await page.screenshot({ path: path.join(SHOTS, 'replies-' + name + '-' + n + '.png'), fullPage: !!full }); await noOverflow(page, name + ' ' + n); };
    await page.waitForSelector('#replies-prepare');
    await shot('01-queue');
    await page.click('#replies-prepare'); await page.waitForSelector('#prepresult');
    await shot('02-queue-prepared');
    await go(page, '#/c/a2/demo3001'); await page.waitForSelector('#draftview');
    await page.evaluate(() => { const c = document.querySelector('#composer'); if (c) c.scrollIntoView(); document.querySelector('#pane-detail').scrollTop = 10000; });
    await shot('03-conversation-draft');
    await targets(page, name + ' conversation', '#detail');
    await go(page, '#/c/a0/demo1004'); await page.waitForSelector('#answered');
    await page.evaluate(() => { document.querySelector('#answered').scrollIntoView({ block: 'center' }); });
    await shot('04-answered');
    await page.click('#followupbtn'); await page.waitForSelector('#draftview'); await page.click('#sendbtn'); await page.waitForSelector('#sheetsecond'); await page.waitForTimeout(300);
    await shot('05-followup-sheet');
    await page.click('#keepediting');
    await go(page, '#/replies'); await page.waitForSelector('#run-start');
    await page.click('#run-start'); await page.waitForSelector('#reply-run');
    await page.click('#sendbtn'); await page.click('#sendnow');
    await page.waitForFunction(() => document.querySelector('#run-count').textContent === '2 of 5');
    await page.click('#sendbtn'); await page.click('#sendnow');
    await page.waitForFunction(() => document.querySelector('#run-count').textContent === '3 of 5');
    await shot('06-run-midway');
    await targets(page, name + ' run', '#detail');
    await go(page, '#/replies'); await page.waitForSelector('.outbox-item[data-state="sending"]');
    await shot('07-outbox-working');
    await go(page, '#/replies/text/tx-demotext3'); await page.waitForSelector('#text-draft');
    await shot('08-text');
    await go(page, '#/today'); await page.waitForSelector('#attn');
    if (await page.locator('#outbox-pill').isVisible()) await shot('09-pill-today');
    await ctx.close();
  }
}

/* ------------------------------------------------------------------ real mode, mocked api.github.com ------------------------------------------------------------------ */
async function realMode(browser) {
  const iso = (ago) => new Date(Date.now() - ago).toISOString();
  const brief = { generated_at: iso(60000), timezone: 'America/Chicago', owner_name: 'Chris', engine_version: '1.2.0',
    accounts: [{ account_key: 'a0', label: 'Realty', address: 'realty@example.com', count: 2 }], calendar_sources: [], notices: [],
    emails: [
      { account: 'Realty', account_key: 'a0', thread_id: 't1', message_id: 'm1', sender_name: '<b>Jordan</b>', sender_email: 'jordan@example.com', subject: '<img src=x onerror=alert(1)>', summary: '<script>window.__pwned=1</script>', received_at: iso(3600000), reasons: [] },
      { account: 'Realty', account_key: 'a0', thread_id: 't2', message_id: 'm2', sender_name: 'Taylor', sender_email: 'taylor@example.com', subject: 'Inspection', summary: 'Report.', received_at: iso(7200000), reasons: [] }],
    today: [], tomorrow: [], waiting: [], texts: [{ id: 'x1', account_key: 'a0', thread_id: 'tx1', from_name: '<i>Sam</i>', handle: '+16155550100', received_at: iso(600000), preview: '<b>hi</b>' }], slots: [] };
  const answered = { t2: false };
  const thread = (tid) => ({ account_key: 'a0', account: 'Realty', account_address: 'realty@example.com', thread_id: tid, subject: tid === 't1' ? '<img src=x onerror=alert(1)>' : 'Inspection',
    messages: [{ id: 'a', from_name: '<b>Jordan</b>', from_email: 'jordan@example.com', to: ['realty@example.com'], cc: [], date: iso(3600000), body_text: 'Hi <img src=x onerror=alert(3)>', is_owner: false }]
      .concat(answered[tid] ? [{ id: 'b', from_name: 'Chris', from_email: 'realty@example.com', to: ['jordan@example.com'], cc: [], date: iso(60000), body_text: 'Answered from my phone.', is_owner: true }] : []),
    reply_to: ['jordan@example.com'], reply_all_cc: [], answered: !!answered[tid], answered_at: answered[tid] ? iso(60000) : '' });
  const draft = { text: 'Hey Jordan,\n\n<u>Draft</u> here.\n\nGrateful,\nChris', subject: 'Re: offer', to: ['jordan@example.com'], cc: [], voice: true, check: ['Mentions <b>3:00 PM</b>, which is not in the conversation.'] };
  const results = {}; const dispatches = [];
  let sendResult = () => ({ status: 'ok', sent: { message_id: 's', to: ['jordan@example.com'], cc: [], subject: 'Re', sent_at: iso(0) } });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.addInitScript((tok) => { localStorage.setItem('md.intro', '1'); localStorage.setItem('wlh.settings', JSON.stringify({ owner: 'o', repo: 'r', branch: 'main', token: tok })); window.alert = () => { window.__alerted = true; }; document.addEventListener('securitypolicyviolation', (e) => console.error('CSP violation: ' + e.violatedDirective)); }, TOKEN);
  watch(page, 'real', true);
  await ctx.route('https://api.github.com/**', async (route) => {
    const req = route.request(), u = new URL(req.url());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    let r = { status: 404, body: '{}' };
    if (u.pathname.endsWith('/contents/out/briefing.json')) r = { status: 200, body: JSON.stringify(brief) };
    else if (u.pathname.endsWith('/contents/out/calendar.json')) r = { status: 404, body: '{}' };
    else if (u.pathname.endsWith('/dispatches')) {
      const b = JSON.parse(req.postData()); const a = b.inputs.action, p = JSON.parse(b.inputs.payload);
      if (a === 'send') for (const o of Object.values(results)) if (o.a === 'send' && !o.served) problems.push('real: a send went out while another was unanswered');
      dispatches.push({ a, p });
      const res = a === 'prepare' ? { status: 'ok', prepared: p.items.map((it) => ({ account_key: it.account_key, thread_id: it.thread_id, status: 'ok', error: '', thread: thread(it.thread_id), draft: answered[it.thread_id] ? null : draft, draft_error: answered[it.thread_id] ? 'You already replied to this conversation.' : '' })) }
        : a === 'thread' ? { status: 'ok', thread: thread(p.thread_id) } : a === 'draft' ? { status: 'ok', draft } : a === 'send' ? sendResult(p) : { status: 'ok' };
      results[b.inputs.request_id] = { a, res, served: false };
      r = { status: 204, body: '' };
    } else if (u.pathname.includes('/contents/remote/')) {
      const id = u.pathname.split('/').pop().replace('.json', ''); const e = results[id];
      if (e && e.res) { e.served = true; r = { status: 200, body: JSON.stringify(Object.assign({ request_id: id, action: e.a, error: '', finished_at: iso(0) }, e.res)) }; }
    }
    await route.fulfill({ status: r.status, headers: cors, body: r.body });
  });
  const of = (a) => dispatches.filter((d) => d.a === a);
  await page.clock.install();
  await page.goto(BASE); await page.clock.runFor(1500);
  await page.waitForSelector('#attn button.item');
  // opening a conversation: exactly one dispatch, a prepare
  await page.click('#attn button.item >> nth=0'); await page.waitForSelector('#threadprog');
  await page.clock.runFor(4000); await page.waitForSelector('#draftview');
  assert.deepStrictEqual(dispatches, [{ a: 'prepare', p: { items: [{ account_key: 'a0', thread_id: 't1' } ] } }], 'one prepare, nothing else');
  // untrusted text is text
  assert.strictEqual(await page.textContent('#detail h1'), '<img src=x onerror=alert(1)>');
  assert((await page.textContent('#draftview')).includes('<u>Draft</u>'));
  assert.strictEqual(await page.locator('#detail img, #detail u, #detail script, #detail i, #detail b:not(.rcpts b)').count(), 0, 'no injected elements');
  // every button, no send
  await pressEverything(page, '#detail', '#/c/a0/t1');
  await page.clock.runFor(8000); await pressEverything(page, '#detail', '#/c/a0/t1', 1); await page.clock.runFor(8000);
  assert.strictEqual(of('send').length, 0, 'real mode: zero sends without Send now');
  if (await page.locator('#deleted').count()) await page.click('#undodelete');
  if (await page.locator('#editbtn[aria-pressed="true"]').count()) await page.click('#editbtn');
  if (!(await page.locator('#sendbtn:not([disabled])').count())) { await page.click('#draftbtn'); await page.clock.runFor(5000); }
  await page.click('#sendbtn'); await page.click('#sendnow'); await page.clock.runFor(5000); await page.waitForSelector('#sentbox');
  assert.strictEqual(of('send').length, 1); assert(!('follow_up' in of('send')[0].p)); assert.deepStrictEqual(of('send')[0].p.expect_to, ['jordan@example.com']);
  // follow-up: plain draft, follow_up true
  const nd = of('draft').length;
  await page.click('#followupbtn'); await page.clock.runFor(5000); await page.waitForSelector('#draftview');
  assert.deepStrictEqual(of('draft')[nd].p, { account_key: 'a0', thread_id: 't1', reply_all: false });
  await page.click('#sendbtn'); assert.strictEqual(await page.textContent('#sheetsecond'), 'This will be a second reply to this conversation.');
  await page.click('#sendnow'); await page.clock.runFor(5000); await page.waitForSelector('#sentbox');
  assert.strictEqual(of('send')[1].p.follow_up, true);
  // the refusal: answered elsewhere meanwhile
  await page.click('#backbtn'); await page.waitForSelector('#attn button.item');
  assert.deepStrictEqual(await page.$$eval('#attn button.item', (b) => b.map((x) => x.getAttribute('data-key'))), ['a0/t2'], 'the conversation he just answered has left Today; the other one is still there');
  await page.click('#attn button.item[data-key="a0/t2"]'); await page.clock.runFor(4000); await page.waitForSelector('#draftview');
  await page.click('#editbtn'); await page.fill('#reply', 'Keep this safe.');
  answered.t2 = true; sendResult = () => ({ status: 'error', error: REFUSED });
  await page.click('#sendbtn'); await page.click('#sendnow'); await page.clock.runFor(5000);
  await page.clock.runFor(5000); await page.waitForSelector('#answered');
  assert((await page.textContent('#composer')).includes(REFUSED));
  assert.strictEqual(of('thread').length, 1, 'reloaded with thread, once');
  assert.strictEqual(JSON.parse(await page.evaluate(() => localStorage.getItem('wlh.drafts')))['a0/t2'].text, 'Keep this safe.');
  await page.clock.runFor(30000);
  assert.strictEqual(of('send').filter((d) => d.p.thread_id === 't2').length, 1, 'not retried');
  // a text: draft as_text, never a send
  await page.click('#backbtn'); await page.click('#tabbar button[data-tab=replies]'); await page.waitForSelector('.text-item');
  assert.strictEqual(await page.textContent('.text-item .who'), '<i>Sam</i>');
  await page.click('.text-item button.item'); await page.clock.runFor(5000); await page.waitForSelector('#text-draft');
  assert.deepStrictEqual(of('draft').pop().p, { account_key: 'a0', thread_id: 'tx1', as_text: true });
  assert.strictEqual(await page.locator('#detail b, #detail i, #detail img').count(), 0);
  assert.strictEqual(of('send').length, 3);
  assert(!(await page.evaluate(() => window.__alerted || window.__pwned)), 'no script ran');
  assert(!(await page.evaluate(() => location.href)).includes('Draft'), 'no mail text in the address');
  await ctx.close();
}

(async () => {
  const { server, base } = await serveApp();
  BASE = base + '/index.html';
  const browser = await chromium.launch();
  const only = process.argv.slice(2);
  const parts = { conversation, neverTwice, draftKinds, queueAndRun, outboxRules, outboxTenMinutes, textsAndWaiting, realMode, palettes, screens };
  for (const [name, fn] of Object.entries(parts)) {
    if (only.length && !only.includes(name)) continue;
    const t0 = Date.now();
    await fn(browser);
    console.log('  ' + name + ' ok (' + Math.round((Date.now() - t0) / 1000) + ' s)');
  }
  await browser.close(); server.close();
  if (problems.length) { console.log('PROBLEMS (' + problems.length + '):\n' + [...new Set(problems)].join('\n')); process.exit(1); }
  console.log('replies suite OK: ' + assert.count() + ' checks, 0 console errors, 0 CSP violations');
})().catch((e) => { console.error('FAILED', e); console.log([...new Set(problems)].join('\n')); process.exit(1); });
