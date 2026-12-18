// Demo mode (file://, no network): the full flow at five sizes/schemes, then themes, contrast, queue, intro.
const { chromium } = require('playwright');
const path = require('path');
const A = require('assert');
const { auditVars, auditDom, APP, appUrl, SHOTS } = require('./lib.js');
const URL = appUrl('?demo=1');
// Reload checks (palette and introduction remembered) run over http, as the app is really hosted:
// Chromium can lose file:// storage across a reload, which has nothing to do with the app.
const http = require('http'), fs = require('fs');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = req.url.split('?')[0]; if (p === '/') p = '/index.html';
  const f = path.join(APP, p);
  if (!f.startsWith(APP + path.sep) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});
let HURL = '';
const problems = [];
let checks = 0;
const assert = (v, m) => { checks++; A(v, m); };
assert.strictEqual = (a, b, m) => { checks++; A.strictEqual(a, b, m); };
const THEMES = ['wlh', 'pasture', 'creek', 'oak', 'winter', 'redbud'];
function watch(page, tag) {
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') problems.push(tag + ' console.' + m.type() + ': ' + m.text()); });
  page.on('pageerror', e => problems.push(tag + ' pageerror: ' + e.message));
  page.on('request', r => { const u = r.url(); if (!u.startsWith('file://') && !u.startsWith('data:') && !u.startsWith('http://localhost:')) problems.push(tag + ' unexpected request: ' + u); });
}
async function noOverflow(page, tag) {
  const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  if (o.sw > o.cw + 1) problems.push(tag + ' horizontal overflow: ' + o.sw + ' > ' + o.cw);
}
async function open(browser, tag, viewport, scheme, opt) {
  opt = opt || {};
  const ctx = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: 2, hasTouch: viewport.width < 900, isMobile: viewport.width < 900, reducedMotion: opt.reducedMotion || 'no-preference' });
  const page = await ctx.newPage();
  await page.addInitScript((o) => {
    document.addEventListener('securitypolicyviolation', e => console.error('CSP violation: ' + e.violatedDirective + ' ' + e.blockedURI));
    if (!o.intro) localStorage.setItem('md.intro', '1');
    if (o.theme && !localStorage.getItem('md.theme')) localStorage.setItem('md.theme', o.theme);
  }, { intro: !!opt.intro, theme: opt.theme || '' });
  watch(page, tag);
  return { ctx, page };
}
async function audit(page, tag) {
  const r = await page.evaluate(auditDom);
  checks += r.n;
  r.bad.forEach(b => problems.push(tag + ' low contrast: ' + b));
}
// On a phone Today shows the first three conversations; one further down is reached through its account chip (which
// filters the list) or from Replies. The filter is put back afterwards so later steps see the whole list.
async function openCard(page, subject, account) {
  const sel = '#attn button.item:has-text("' + subject + '")';
  if (!(await page.locator(sel).count())) await page.click('.chips[aria-label="Filter by account"] .chip:has-text("' + account + '")');
  await page.click(sel);
  await page.evaluate(() => { MD.state.acct = 'all'; });
}
async function flow(browser, name, viewport, scheme) {
  const { ctx, page } = await open(browser, name, viewport, scheme);
  const shot = async (n, full) => { await page.screenshot({ path: path.join(SHOTS, name + '-' + n + '.png'), fullPage: !!full }); await noOverflow(page, name + ' ' + n); };
  await page.goto(URL);
  await page.waitForSelector('#attn button.item');
  assert(await page.isVisible('#demobadge'), 'demo badge');
  assert.strictEqual(await page.locator('#intro').count(), 0, 'intro not shown when already seen');
  assert.strictEqual(await page.locator('.scene svg.land path').count(), 4, 'horizon drawing (land palettes)');
  assert.strictEqual(await page.locator('.scene svg.hills path').count(), 3, 'hills (brand palette)');
  assert(await page.locator('.scene svg.burst').isVisible() && await page.locator('.scene svg.land').isHidden(), 'the brand palette shows the sunburst, not the pasture');
  // the wordmark is text only: the name in the serif, MORNING DESK beneath in small caps
  assert.strictEqual(await page.textContent('.wordmark'), 'We Live Here TN'); assert.strictEqual(await page.textContent('.submark'), 'Morning Desk');
  assert.strictEqual(await page.evaluate(() => getComputedStyle(document.querySelector('.submark')).textTransform), 'uppercase');
  assert(/^"Big Caslon"/.test(await page.evaluate(() => getComputedStyle(document.querySelector('.headline')).fontFamily)), 'headline in the display serif');
  assert(/^Futura/.test(await page.evaluate(() => getComputedStyle(document.querySelector('.eyebrow')).fontFamily.replace(/"/g, ''))), 'labels in Futura');
  assert.strictEqual(await page.evaluate(() => Array.from(document.querySelectorAll('.headline, .headline em, .duo, .duo em, .wordmark, .item .subj')).filter(e => getComputedStyle(e).fontStyle !== 'normal' || +getComputedStyle(e).fontWeight > 500).length), 0, 'the serif is never slanted or bold (Big Caslon has one cut)');
  await shot('01-today'); await shot('01b-today-full', true);
  // every tap target on Today is at least 44px tall
  const small = await page.evaluate(() => Array.from(document.querySelectorAll('button, a, select, input, textarea')).filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 43.5).map(e => (e.id || e.className) + ':' + Math.round(e.getBoundingClientRect().height)));
  assert.strictEqual(small.join(','), '', 'touch targets on Today');
  // account chip filter
  await page.click('.chips[aria-label="Filter by account"] .chip:has-text("Church")');
  assert.strictEqual(await page.locator('#attn button.item').count(), 1);
  await page.click('.chips[aria-label="Filter by account"] .chip:has-text("All")');
  // 1.2: the calendar filter chips gave way to My day, where each event carries its lane tags (today.test.js covers it)
  assert(await page.locator('#myday .myday-event .lane-tag[data-lane="family"]').count() >= 1, 'My day shows the lanes');
  // rebuild
  await page.click('#rebuildbtn'); await page.waitForSelector('#rebuildprog'); await shot('02-rebuild');
  // a rebuild that was stopped keeps its turn with the engine, so the next rebuild visibly waits for it
  await page.click('#rebuildprog .btn'); assert.strictEqual(await page.locator('#rebuildprog').count(), 0);
  await page.click('#rebuildbtn'); await page.waitForSelector('#rebuildprog .progress.waiting');
  assert((await page.textContent('#rebuildprog')).includes('Waiting for the earlier rebuild to finish'));
  await shot('16a-waiting');
  await page.waitForSelector('#rebuildprog .progress:not(.waiting)');
  await page.waitForSelector('#rebuildprog', { state: 'detached', timeout: 8000 });
  await page.waitForSelector('#attn button.item');
  // open card (team meeting has reply all)
  await openCard(page, 'Team meeting', 'Brokerage');
  await page.waitForSelector('#threadprog'); await shot('03-thread-loading');
  await page.waitForSelector('#composer');
  const href = await page.getAttribute('#gmaillink', 'href');
  assert.strictEqual(href, 'https://mail.google.com/mail/?authuser=agent%40example.com#all/demo3001');
  await shot('04-thread', true);
  await page.click('#deletebtn'); await page.waitForSelector('#reply');   // 1.2: the draft arrives by itself; Delete empties the reply
  assert(await page.locator('#copybtn').isHidden(), 'no copy button on an empty reply');
  assert.strictEqual(await page.textContent('#count'), '');
  await page.click('.seg button:has-text("Reply all")');
  assert((await page.textContent('#rcpts')).includes('team@example.com'));
  await page.click('#draftbtn'); await page.waitForSelector('#draftprog'); await shot('05-drafting');
  await page.waitForFunction(() => document.querySelector('#reply') && document.querySelector('#reply').value.length > 10 && !document.querySelector('#draftprog'));
  await shot('06-draft', true);
  const d1 = await page.inputValue('#reply');
  // quiet count, and Copy draft
  const cnt = await page.textContent('#count');
  assert.strictEqual(cnt, d1.trim().split(/\s+/).length + ' words · ' + d1.length + ' characters');
  await page.click('#copybtn');
  await page.waitForFunction(() => document.querySelector('#copybtn').textContent === 'Copied');
  await page.click('#quick .chip:has-text("Warmer")');
  await page.waitForFunction((d) => !document.querySelector('#draftprog') && document.querySelector('#reply').value !== d, d1);
  await page.click('#quick .chip:has-text("Shorter")');
  await page.waitForFunction(() => !document.querySelector('#draftprog') && document.querySelector('#undobtn'));
  await page.waitForTimeout(100);
  const d2 = await page.inputValue('#reply');
  assert(d2.includes('Thursday at 9 works.'), 'shorter draft: ' + d2);
  await page.fill('#change', 'mention I will bring coffee'); await page.click('#changebtn');
  await page.waitForFunction(() => !document.querySelector('#draftprog') && /coffee/.test(document.querySelector('#reply').value));
  await page.click('#undobtn');
  assert.strictEqual(await page.inputValue('#reply'), d2);
  // edit by hand
  await page.fill('#reply', d2.replace('See you then.', 'See you then. I will bring the coffee.'));
  await shot('07-edited', true);
  await page.waitForTimeout(600);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('wlhdemo.drafts')));
  assert(stored['a2/demo3001'].text.includes('coffee'), 'draft stored');
  await page.click('#sendbtn'); await page.waitForSelector('.sheet');
  await page.waitForTimeout(350);
  const sheetText = await page.textContent('.sheet');
  for (const s of ['Brokerage (agent@example.com)', 'winnie.hartwell@example.com', 'team@example.com', 'Re: Team meeting moves to Thursday', 'bring the coffee']) assert(sheetText.includes(s), 'sheet has ' + s);
  assert(await page.locator('#sheetbusy').isHidden(), 'no busy note when the engine is idle');
  await shot('08-confirm');
  await page.click('#keepediting'); assert.strictEqual(await page.locator('.sheet').count(), 0);
  assert.strictEqual(await page.locator('#sentbox').count(), 0);
  await page.click('#sendbtn'); await page.waitForSelector('.sheet');
  await page.click('#sendnow');
  await page.waitForSelector('#sendprog'); await shot('09-sending');
  await page.waitForSelector('#sentbox'); await page.waitForTimeout(100);
  const st = await page.textContent('#sentto');
  assert(st.includes('It went to winnie.hartwell@example.com, with a copy to team@example.com, gus.pennywhistle@example.com'), 'sent line: ' + st);
  await shot('10-sent', true);
  assert.strictEqual(await page.locator('#msgs .msg.mine').count(), 1);
  const stored2 = await page.evaluate(() => JSON.parse(localStorage.getItem('wlhdemo.drafts')));
  assert(!stored2['a2/demo3001'], 'draft cleared after send');
  // back, search
  if (viewport.width < 900) { await page.click('#backbtn'); await page.waitForSelector('#attn'); }
  await page.click('.tabs button[data-tab="search"]');
  await page.waitForSelector('#q'); await shot('11-search-empty');
  // quick filters put Gmail's words in the box, and take them out again
  await page.click('#filters .chip:has-text("Unread")'); await page.click('#filters .chip:has-text("Last 7 days")');
  assert.strictEqual(await page.inputValue('#q'), 'is:unread newer_than:7d');
  assert.strictEqual(await page.getAttribute('#filters .chip:has-text("Unread")', 'aria-pressed'), 'true');
  await page.click('#filters .chip:has-text("From Paula")'); await page.click('#filters .chip:has-text("Has attachment")'); await page.click('#filters .chip:has-text("Sent by me")');
  assert.strictEqual(await page.inputValue('#q'), 'is:unread newer_than:7d from:paula@weliveheretn.com has:attachment from:me');
  for (const n of ['Unread', 'Last 7 days', 'From Paula', 'Has attachment', 'Sent by me']) await page.click(`#filters .chip:has-text("${n}")`);
  assert.strictEqual(await page.inputValue('#q'), '');
  await page.fill('#q', 'maple'); await page.selectOption('#qacct', 'all');
  await page.click('.searchform button[type=submit]');
  await page.waitForSelector('#searchprog'); await shot('12-searching');
  await page.waitForSelector('#reslist button.item'); await shot('13-results', true);
  await page.click('#reslist button.item');
  await page.waitForSelector('#composer'); await shot('14-search-thread', true);
  // a half-written reply is kept on the device (coming back to it after a reload is checked in real.js over http,
  // because Chromium can drop file:// storage across a reload)
  await page.waitForSelector('#detail h1:has-text("Counteroffer")'); await page.waitForSelector('#composer');
  await page.click('#editbtn');   // 1.2: the draft is shown for review; Edit opens the editor
  await page.fill('#reply', 'Half-written thought');
  await page.waitForTimeout(600);
  assert.strictEqual((await page.evaluate(() => JSON.parse(localStorage.getItem('wlhdemo.drafts'))))['a0/demo1001'].text, 'Half-written thought');
  await shot('15-halfwritten', true);
  await page.fill('#reply', ''); await page.waitForTimeout(600);
  // search with no results + cancel. Searches never wait for each other: the next one starts at once.
  await page.goto(URL + '#/search'); await page.waitForSelector('#q');
  await page.fill('#q', 'zzzz'); await page.click('.searchform button[type=submit]');
  await page.waitForSelector('#searchprog'); await page.click('#searchprog .btn');
  assert.strictEqual(await page.locator('#searchprog').count(), 0);
  await page.click('.searchform button[type=submit]');
  await page.waitForSelector('#searchprog .progress');
  assert.strictEqual(await page.locator('#searchprog .progress.waiting').count(), 0, 'a search never waits');
  await page.waitForSelector('#results .empty');
  assert((await page.locator('#recent .chip').count()) >= 2);
  await shot('16-noresults', true);
  // a hidden message: a privacy note in the results and in the conversation, never a normal message
  await page.fill('#q', 'commission'); await page.click('.searchform button[type=submit]');
  await page.waitForSelector('#reslist button.item');
  assert.strictEqual(await page.textContent('#reslist .privnote'), 'Preview hidden: it mentions account, card or ID details.');
  assert.strictEqual(await page.locator('#reslist .sum').count(), 0);
  await page.click('#reslist button.item'); await page.waitForSelector('#msgs .msg.private'); await page.waitForSelector('#composer');
  assert.strictEqual(await page.locator('#msgs .msg.private').count(), 1);
  assert.strictEqual(await page.textContent('#msgs .msg.private .privnote'), 'Message hidden: it mentions account, card or ID details.');
  assert.strictEqual(await page.locator('#msgs .msg.private .body, #msgs .msg.private button').count(), 0);
  await shot('18-hidden', true);
  if (viewport.width < 900) await page.click('#backbtn');
  // settings: demo, engine checklist, palette picker
  await page.click('#btn-settings'); await page.waitForSelector('#leavedemo'); await shot('17-settings-demo', true);
  await page.click('#checksetup'); await page.waitForSelector('#statusprog');
  await page.waitForSelector('#checklist');
  const cl = await page.textContent('#checklist');
  for (const s of ['version demo', 'Sending', 'Drafting', 'We Live Here (hello@example.com)', 'Connected, but it cannot send yet.', 'Could not read this calendar feed: the address did not answer. On the Family lane.']) assert(cl.includes(s), 'checklist has ' + s);
  assert.strictEqual(await page.locator('#checklist li.bad').count(), 2);
  assert((await page.textContent('#statussum')).includes('Two things need attention'));
  await shot('19-status', true);
  assert.strictEqual(await page.locator('#themes .themeopt').count(), 6);
  await ctx.close();
}

// 6 palettes x light/dark: custom-property contrast, real rendered-text contrast on five screens, a Today screenshot each.
async function themeMatrix(browser) {
  for (const theme of THEMES) for (const scheme of ['light', 'dark']) {
    const tag = theme + '-' + scheme;
    const { ctx, page } = await open(browser, tag, { width: 390, height: 844 }, scheme, { theme });
    await page.goto(URL); await page.waitForSelector('#attn button.item');
    assert.strictEqual(await page.getAttribute('html', 'data-theme'), theme);
    const v = await page.evaluate(auditVars);
    checks += v.n; v.bad.forEach(b => problems.push(tag + ' ' + b));
    assert.strictEqual(await page.getAttribute('meta[name=theme-color]', 'content'), v.header, 'theme-color follows the top bar');
    assert.strictEqual(await page.evaluate(() => { const c = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number); return '#' + c.slice(0, 3).map(x => x.toString(16).padStart(2, '0')).join(''); }), v.surface);
    await page.waitForTimeout(1900);
    await page.screenshot({ path: path.join(SHOTS, 'theme-' + tag + '-today.png') });
    await audit(page, tag + ' today');
    await openCard(page, 'Team meeting', 'Brokerage'); await page.waitForSelector('#composer');
    await page.click('#deletebtn');   // 1.2: the draft arrives by itself; delete it to ask again
    await page.click('#draftbtn'); await page.waitForSelector('#draftprog'); await audit(page, tag + ' drafting');
    await page.waitForSelector('#undobtn, #copybtn:not([hidden])');
    await page.waitForFunction(() => !document.querySelector('#draftprog'));
    await audit(page, tag + ' conversation');
    await page.screenshot({ path: path.join(SHOTS, 'theme-' + tag + '-draft.png'), fullPage: true });
    await page.click('#sendbtn'); await page.waitForSelector('.sheet'); await page.waitForTimeout(300);
    await audit(page, tag + ' sheet');
    await page.screenshot({ path: path.join(SHOTS, 'theme-' + tag + '-confirm.png') });
    await page.click('#keepediting'); await page.click('#backbtn');
    await page.click('.tabs button[data-tab="search"]'); await page.fill('#q', 'the'); await page.click('.searchform button[type=submit]');
    await page.waitForSelector('#reslist button.item'); await audit(page, tag + ' search');
    await page.click('#btn-settings'); await page.click('#checksetup'); await page.waitForSelector('#checklist');
    await audit(page, tag + ' settings');
    if (scheme === 'light' || theme === 'winter') await page.screenshot({ path: path.join(SHOTS, 'theme-' + tag + '-settings.png'), fullPage: true });
    await noOverflow(page, tag);
    await ctx.close();
  }
}

// Picking a palette: applies at once, is remembered, and is on <html> before <body> exists after a reload (no flash).
async function themePersistence(browser) {
  const { ctx, page } = await open(browser, 'persist', { width: 390, height: 844 }, 'light');
  await page.addInitScript(() => {
    window.__early = null;
    new MutationObserver((_, o) => { if (document.body && !window.__early) { window.__early = { theme: document.documentElement.getAttribute('data-theme'), surface: getComputedStyle(document.documentElement).getPropertyValue('--surface').trim(), meta: document.querySelector('meta[name=theme-color]').getAttribute('content') }; o.disconnect(); } }).observe(document, { childList: true, subtree: true });
  });
  await page.goto(HURL + '#/settings'); await page.waitForSelector('#themes');
  assert.strictEqual(await page.getAttribute('html', 'data-theme'), 'wlh', 'the brand palette is the default');
  const first = await page.evaluate(() => window.__early);
  assert.strictEqual(first.theme, 'wlh'); assert.strictEqual(first.surface, '#fcf6e2'); assert.strictEqual(first.meta, '#1e3226');
  assert.strictEqual(await page.evaluate(() => localStorage.getItem('md.theme')), null, 'nothing is stored until a palette is picked');
  assert.strictEqual(await page.getAttribute('.themeopt[data-theme=wlh]', 'aria-pressed'), 'true');
  assert.strictEqual(await page.getAttribute('#themes .themeopt >> nth=0', 'data-theme'), 'wlh', 'the brand palette is listed first');
  const man = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.webmanifest'), 'utf8'));
  assert.strictEqual(man.theme_color, '#1e3226'); assert.strictEqual(man.background_color, '#fcf6e2');
  const before = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  // each swatch shows its own palette, whatever is active
  const own = await page.evaluate(() => Array.from(document.querySelectorAll('.themeopt')).map(b => getComputedStyle(b).backgroundColor));
  assert.strictEqual(new Set(own).size, 6, 'six different swatch backgrounds');
  await page.click('.themeopt[data-theme=redbud]');
  assert.strictEqual(await page.getAttribute('html', 'data-theme'), 'redbud');
  assert.strictEqual(await page.getAttribute('.themeopt[data-theme=redbud]', 'aria-pressed'), 'true');
  assert.strictEqual(await page.getAttribute('.themeopt[data-theme=wlh]', 'aria-pressed'), 'false');
  assert(before !== await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'page repainted');
  assert.strictEqual(await page.evaluate(() => localStorage.getItem('md.theme')), 'redbud');
  assert.strictEqual(await page.getAttribute('meta[name=theme-color]', 'content'), '#5b2148');
  await page.screenshot({ path: path.join(SHOTS, 'theme-picker.png'), fullPage: true });
  await page.reload(); await page.waitForSelector('#themes');
  const early = await page.evaluate(() => window.__early);
  assert.strictEqual(early.theme, 'redbud', 'palette on <html> before <body> exists');
  assert.strictEqual(early.surface, '#f4f0f2'); assert.strictEqual(early.meta, '#5b2148');
  // the land palettes keep their own drawing
  await page.click('.tabs button[data-tab="today"]'); await page.waitForSelector('.scene');
  assert(await page.locator('.scene svg.land').isVisible() && await page.locator('.scene svg.burst').isHidden() && await page.locator('.scene .sun').isVisible(), 'redbud shows the pasture horizon');
  await page.click('#btn-settings'); await page.waitForSelector('#themes');
  // a junk stored value falls back to the brand palette
  await page.evaluate(() => localStorage.setItem('md.theme', '"><script>'));
  await page.reload(); await page.waitForSelector('#themes');
  assert.strictEqual(await page.getAttribute('html', 'data-theme'), 'wlh');
  await ctx.close();
}

// The introduction: three panels, shown once, dismissible, can be asked for again.
async function intro(browser) {
  const { ctx, page } = await open(browser, 'intro', { width: 390, height: 844 }, 'light', { intro: true });
  await page.goto(HURL); await page.waitForSelector('#intro');
  assert((await page.textContent('#intro')).includes('morning desk')); await page.waitForTimeout(400);
  await audit(page, 'intro 1');
  await page.screenshot({ path: path.join(SHOTS, 'intro-1.png') });
  await page.click('#intronext'); assert((await page.textContent('#intro')).includes('Nothing sends without you'));
  await page.screenshot({ path: path.join(SHOTS, 'intro-2.png') });
  await page.click('#intronext'); const t3 = await page.textContent('#intro');
  assert(t3.includes('Share button') && t3.includes('Add to Home Screen'), 'home screen steps');
  assert.strictEqual(await page.locator('#introskip').count(), 0);
  await audit(page, 'intro 3');
  await page.screenshot({ path: path.join(SHOTS, 'intro-3.png') });
  await page.click('#intronext'); assert.strictEqual(await page.locator('#intro').count(), 0);
  await page.reload(); await page.waitForSelector('#attn button.item');
  assert.strictEqual(await page.locator('#intro').count(), 0, 'shown once');
  await page.click('#btn-settings'); await page.click('#showintro'); await page.waitForSelector('#intro');
  await page.keyboard.press('Escape'); assert.strictEqual(await page.locator('#intro').count(), 0, 'Escape dismisses');
  await ctx.close();
  // skipping on the first panel also counts as seen
  const b = await open(browser, 'intro2', { width: 320, height: 640 }, 'dark', { intro: true });
  await b.page.goto(HURL); await b.page.waitForSelector('#intro'); await noOverflow(b.page, 'intro 320');
  await b.page.screenshot({ path: path.join(SHOTS, 'intro-320-dark.png') });
  await b.page.click('#introskip'); await b.page.reload(); await b.page.waitForSelector('#attn button.item');
  assert.strictEqual(await b.page.locator('#intro').count(), 0);
  await b.ctx.close();
}

// Which requests wait, in demo mode on the two-pane layout: reading never waits; a second send does, in sight.
async function queue(browser) {
  const { ctx, page } = await open(browser, 'queue', { width: 1280, height: 800 }, 'light', { reducedMotion: 'reduce' });
  await page.goto(URL); await page.waitForSelector('#attn button.item');
  assert.strictEqual(await page.evaluate(() => getComputedStyle(document.querySelector('.scene .sun')).animationName), 'none', 'reduced motion: no sunrise');
  await page.click('#rebuildbtn'); await page.waitForSelector('#rebuildprog');
  await page.click('#attn button.item:has-text("Sunday greeters")');
  // a conversation opens while the rebuild is still running: it does not wait
  await page.waitForSelector('#threadprog .progress');
  assert.strictEqual(await page.locator('#threadprog .progress.waiting').count(), 0, 'opening a conversation never waits');
  await page.waitForSelector('#composer');
  assert.strictEqual(await page.locator('#rebuildprog').count(), 1, 'the conversation arrived while the rebuild was still running');
  await page.waitForSelector('#rebuildprog', { state: 'detached', timeout: 8000 });
  // "Check before sending": the note goes once the detail is edited out of the reply, and returns if it is typed back
  await page.click('#attn button.item:has-text("Saturday carpool")'); await page.waitForSelector('#detail h1:has-text("Saturday carpool")'); await page.waitForSelector('#composer');
  await page.click('#deletebtn');   // 1.2: the draft arrives by itself; delete it to ask again
  await page.click('#draftbtn'); await page.waitForSelector('#draftcheck');
  assert.strictEqual(await page.textContent('#draftcheck li'), 'Mentions 7:10, which is not in the conversation.');
  const carpool = await page.inputValue('#reply');
  await page.fill('#reply', carpool.replace('7:10', '7'));
  assert(await page.locator('#draftcheck').isHidden(), 'note cleared once 7:10 is gone from the reply');
  await page.fill('#reply', carpool);
  assert(await page.locator('#draftcheck').isVisible(), 'note is back when 7:10 is back');
  await page.fill('#reply', carpool.replace('7:10', 'seven'));
  assert(await page.locator('#draftcheck').isHidden());
  // a search is running: Send now is ready all the same (a search cannot delay a send)
  await page.click('.tabs button[data-tab="search"]'); await page.fill('#q', 'maple'); await page.click('.searchform button[type=submit]');
  await page.waitForSelector('#searchprog');
  await page.click('#sendbtn'); await page.waitForSelector('.sheet');
  assert(await page.locator('#sheetbusy').isHidden(), 'no busy note for a search');
  assert(!(await page.locator('#sendnow').isDisabled()), 'Send now is ready while a search runs');
  await page.click('#sendnow'); await page.waitForSelector('#sendprog');
  // sends go one at a time: while that reply is on its way out, another conversation's Send now stays off, and says why
  await page.click('.tabs button[data-tab="today"]'); await page.click('#attn button.item:has-text("Sunday greeters")');
  await page.waitForSelector('#detail h1:has-text("Sunday greeters")'); await page.waitForSelector('#composer');
  await page.click('#editbtn');   // 1.2: the draft is shown for review; Edit opens the editor
  await page.fill('#reply', 'The swap is fine with me.');
  await page.click('#sendbtn'); await page.waitForSelector('.sheet');
  assert(await page.locator('#sheetbusy').isVisible(), 'busy note on the sheet');
  assert((await page.textContent('#sheetbusy')).includes('Another reply is still on its way out'));
  assert(await page.locator('#sendnow').isDisabled(), 'Send now is off while another send is out');
  await page.screenshot({ path: path.join(SHOTS, 'queue-send-busy.png') });
  await page.waitForFunction(() => !document.querySelector('#sendnow').disabled);
  assert(await page.locator('#sheetbusy').isHidden());
  await page.click('#sendnow'); await page.waitForSelector('#sentbox');
  await ctx.close();
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  HURL = 'http://localhost:' + server.address().port + '/index.html?demo=1';
  const browser = await chromium.launch();
  await flow(browser, 'phone-light', { width: 390, height: 844 }, 'light');
  await flow(browser, 'phone-dark', { width: 390, height: 844 }, 'dark');
  await flow(browser, 'desktop', { width: 1280, height: 800 }, 'light');
  await flow(browser, 'desktop-dark', { width: 1280, height: 800 }, 'dark');
  await flow(browser, 'small320', { width: 320, height: 640 }, 'light');
  await themeMatrix(browser);
  await themePersistence(browser);
  await intro(browser);
  await queue(browser);
  // first-run (no demo) from file://
  const { page } = await open(browser, 'firstrun', { width: 390, height: 844 }, 'light');
  await page.goto(appUrl(''));
  await page.waitForSelector('#trydemo');
  await page.screenshot({ path: path.join(SHOTS, 'firstrun-settings.png'), fullPage: true });
  await page.click('#trydemo'); await page.waitForSelector('#attn button.item');
  assert(page.url().includes('demo=1'));
  await browser.close(); server.close();
  if (problems.length) { console.log('PROBLEMS (' + problems.length + '):\n' + [...new Set(problems)].join('\n')); process.exit(1); }
  console.log('demo suite OK: ' + checks + ' checks, 0 console errors, 0 CSP violations');
})().catch(e => { console.error('FAILED', e); console.log([...new Set(problems)].join('\n')); process.exit(1); });
