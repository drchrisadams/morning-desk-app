// Real (non-demo) mode against a mocked api.github.com, served from http://localhost so the service worker registers too.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), A = require('assert');
let checks = 0;
const assert = (v, m) => { checks++; A(v, m); };
assert.strictEqual = (a, b, m) => { checks++; A.strictEqual(a, b, m); };
assert.deepStrictEqual = (a, b, m) => { checks++; A.deepStrictEqual(a, b, m); };
const { APP, SHOTS } = require('./lib.js');
const TOKEN = 'github_pat_TESTTOKEN123';
const problems = [];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = req.url.split('?')[0]; if (p === '/') p = '/index.html';
  const f = path.join(APP, p);
  if (!f.startsWith(APP + path.sep) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});
const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString();
function brief(ageMs) {
  return { generated_at: iso(ageMs || 60000), timezone: 'America/Chicago', owner_name: 'Chris',
    accounts: [{ account_key: 'a0', label: 'Realty', address: 'realty@example.com', count: 2 }, { account_key: 'a2', label: 'Church', address: 'church@example.com', count: 0 }],
    calendar_sources: [{ label: 'Realty', count: 1 }], notices: ['<b>Could not read</b> Old inbox: sign-in expired.'],
    emails: [
      { account: 'Realty', account_key: 'a0', thread_id: '18c0a1', message_id: 'mm1', sender_name: 'Jordan Lee', sender_email: 'jordan.lee@example.com', subject: '<img src=x onerror=alert(1)>', summary: '<script>window.__pwned=1</script> summary', received_at: iso(3600000), reasons: ['<i>unread</i>', 'time-sensitive'] },
      { account: 'Realty', account_key: 'a0', thread_id: 'weird/id #1', message_id: 'mm2', sender_name: 'Taylor Brooks', sender_email: 'taylor@example.com', subject: 'Inspection', summary: 'Report attached.', received_at: iso(7200000), reasons: [] } ],
    today: [{ title: '<svg onload=alert(2)>', time_label: '10:00 AM', end_label: '10:45 AM', all_day: false, start: iso(-3600000), end: iso(-7200000), location: 'Somewhere', sources: ['Realty'] }], tomorrow: [] };
}
const thread = { account_key: 'a0', account: 'Realty', account_address: 'realty@example.com', thread_id: '18c0a1', subject: '<img src=x onerror=alert(1)>',
  messages: [{ id: 'm1', from_name: 'Jordan Lee', from_email: 'jordan.lee@example.com', to: ['realty@example.com'], cc: [], date: iso(3600000), body_text: 'Hello <b>there</b>\n<img src=x onerror=alert(3)>', is_owner: false }],
  reply_to: ['jordan.lee@example.com'], reply_all_cc: [] };
// 1.2: opening a conversation sends one prepare (thread and draft together); here it comes back without a draft.
const prep = (p, th) => ({ status: 'ok', prepared: p.items.map((it) => ({ account_key: it.account_key, thread_id: it.thread_id, status: 'ok', error: '', thread: th(it), draft: null, draft_error: '' })) });
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://localhost:' + server.address().port + '/index.html';
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.addInitScript(() => { localStorage.setItem('md.intro', '1'); window.alert = () => { window.__alerted = true; }; document.addEventListener('securitypolicyviolation', e => console.error('CSP violation: ' + e.violatedDirective + ' ' + e.blockedURI)); });
  const expectErr = { on: false };
  page.on('console', m => { const t = m.text(); if (t.includes(TOKEN)) problems.push('TOKEN IN CONSOLE'); if (m.type() === 'error' && !(expectErr.on && /Failed to load resource|net::ERR/.test(t))) problems.push('console.error: ' + t); });
  page.on('pageerror', e => problems.push('pageerror: ' + e.message));
  // 1.2: the app reads out/calendar.json beside the brief. Here the engine has not written one yet (404), which the
  // app must treat as "no calendar yet", not as an error; core.test.js covers a repository that has one.
  const mock = { calendar: () => ({ status: 404, body: '{"message":"Not Found"}' }), brief: () => ({ status: 200, body: JSON.stringify(brief()) }), dispatch: () => ({ status: 204, body: '' }), results: {}, order: [], pollsBeforeReady: 2, onDispatch: null };
  const calls = [];
  await ctx.route('https://api.github.com/**', async (route) => {
    const req = route.request(); const u = new URL(req.url()); const hd = req.headers();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'x-ratelimit-remaining, x-ratelimit-reset, retry-after' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (req.url().includes(TOKEN)) problems.push('TOKEN IN URL');
    calls.push({ method: req.method(), path: u.pathname, search: u.search, headers: hd, body: req.postData() });
    try {
      assert.strictEqual(hd['authorization'], 'Bearer ' + TOKEN);
      assert.strictEqual(hd['x-github-api-version'], '2022-11-28');
    } catch (e) { problems.push('header: ' + e.message); }
    let r;
    if (mock.abort) return route.abort('internetdisconnected');
    if (u.pathname === '/repos/owner-x/repo-y/contents/out/briefing.json') {
      if (hd['accept'] !== 'application/vnd.github.raw+json' || u.searchParams.get('ref') !== 'main') problems.push('brief request wrong: ' + hd['accept'] + u.search);
      r = mock.brief();
    } else if (u.pathname === '/repos/owner-x/repo-y/contents/out/calendar.json') {
      if (hd['accept'] !== 'application/vnd.github.raw+json' || u.searchParams.get('ref') !== 'main') problems.push('calendar request wrong: ' + hd['accept'] + u.search);
      r = mock.calendar();
    } else if (u.pathname === '/repos/owner-x/repo-y/actions/workflows/remote.yml/dispatches' && req.method() === 'POST') {
      if (hd['accept'] !== 'application/vnd.github+json') problems.push('dispatch accept wrong');
      r = mock.dispatch();
      if (r.status === 204) {
        const b = JSON.parse(req.postData());
        try {
          assert.strictEqual(b.ref, 'main'); assert.deepStrictEqual(Object.keys(b.inputs).sort(), ['action', 'payload', 'request_id']);
          assert(/^[a-z0-9]{24}$/.test(b.inputs.request_id), 'request id format'); assert.strictEqual(typeof b.inputs.payload, 'string');
        } catch (e) { problems.push('dispatch body: ' + e.message); }
        const payload = JSON.parse(b.inputs.payload);
        // CONTRACT.md: sends run one at a time, and so do refreshes. Everything else may be in flight side by side.
        if (b.inputs.action === 'send' || b.inputs.action === 'refresh') for (const [oid, o] of Object.entries(mock.results)) if (o.action === b.inputs.action && o.result && !o.served) problems.push('OVERLAP: ' + b.inputs.action + ' dispatched while ' + o.action + ' ' + oid + ' was still unanswered');
        mock.order.push(b.inputs.action);
        mock.results[b.inputs.request_id] = { polls: 0, action: b.inputs.action, payload, result: mock.onDispatch ? mock.onDispatch(b.inputs.action, payload, b.inputs.request_id) : null };
      }
    } else if (u.pathname.startsWith('/repos/owner-x/repo-y/contents/remote/')) {
      if (hd['accept'] !== 'application/vnd.github.raw+json' || u.searchParams.get('ref') !== 'remote-results' || !u.searchParams.get('_')) problems.push('poll request wrong ' + u.search);
      const id = u.pathname.split('/').pop().replace('.json', ''); const e = mock.results[id];
      if (!e || !e.result || ++e.polls <= mock.pollsBeforeReady) r = { status: 404, body: '{"message":"Not Found"}' };
      else { e.served = true; r = { status: 200, body: JSON.stringify(Object.assign({ request_id: id, action: e.action, error: '', finished_at: iso(0) }, e.result)) }; }
    } else { problems.push('unexpected API path ' + u.pathname); r = { status: 404, body: '{}' }; }
    await route.fulfill({ status: r.status, headers: Object.assign({}, cors, r.headers || {}), body: r.body });
  });
  page.on('request', r => { const u = r.url(); if (!u.startsWith('http://localhost') && !u.startsWith('https://api.github.com/')) problems.push('unexpected host: ' + u); });
  const shot = (n, full) => page.screenshot({ path: path.join(SHOTS, 'real-' + n + '.png'), fullPage: !!full });
  const until = async (fn, what) => { for (let i = 0; i < 100; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 50)); } throw new Error('timed out waiting for ' + what); };
  const dispatched = (a) => Object.values(mock.results).filter(e => e.action === a);

  await page.clock.install();
  await page.goto(base);
  await page.waitForSelector('#s-owner'); await shot('01-firstrun', true);
  // 1. bad token -> 401
  mock.brief = () => ({ status: 401, body: '{"message":"Bad credentials"}' });
  await page.fill('#s-owner', 'owner-x'); await page.fill('#s-repo', 'repo-y'); await page.fill('#s-token', TOKEN);
  assert.strictEqual(await page.getAttribute('#s-token', 'type'), 'password');
  await page.click('#s-show'); assert.strictEqual(await page.getAttribute('#s-token', 'type'), 'text'); await page.click('#s-show');
  expectErr.on = true;
  await page.click('#s-test'); await page.waitForSelector('#s-msg [role=alert]');
  let t = await page.textContent('#s-msg'); assert(/didn't accept the access token/.test(t), t); assert(!t.includes(TOKEN)); assert(!/Bad credentials|\{/.test(t));
  await shot('02-badtoken', true);
  // rate limit
  mock.brief = () => ({ status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 600) }, body: '{}' });
  await page.click('#s-test'); await page.waitForFunction(() => /slow down/.test(document.querySelector('#s-msg').textContent));
  mock.brief = () => ({ status: 403, body: '{}' });
  await page.click('#s-test'); await page.waitForFunction(() => /isn't allowed/.test(document.querySelector('#s-msg').textContent));
  mock.brief = () => ({ status: 404, body: '{}' });
  await page.click('#s-test'); await page.waitForFunction(() => /couldn't find the morning brief/.test(document.querySelector('#s-msg').textContent));
  mock.abort = true;
  await page.click('#s-test'); await page.waitForFunction(() => /couldn't reach GitHub/.test(document.querySelector('#s-msg').textContent));
  mock.abort = false;
  // 2. good
  mock.brief = () => ({ status: 200, body: JSON.stringify(brief()) });
  await page.click('#s-test'); await page.waitForFunction(() => /Connected\./.test(document.querySelector('#s-msg').textContent));
  await shot('03-connected', true);
  const ls = await page.evaluate(() => JSON.parse(localStorage.getItem('wlh.settings')));
  assert.deepStrictEqual(ls, { owner: 'owner-x', repo: 'repo-y', branch: 'main', token: TOKEN });
  await page.click('.tabs button[data-tab=today]'); await page.waitForSelector('#attn button.item');
  // 3. XSS: literal text, no injected elements, no alert
  const subj = await page.textContent('#attn button.item .subj');
  assert.strictEqual(subj, '<img src=x onerror=alert(1)>');
  assert.strictEqual(await page.locator('#view img, #view script, #view b, #view i, #view svg:not(.ico):not(.sprig):not(.fan):not(.scene > svg), #view [onload], #view [onerror]').count(), 0, 'no injected elements');
  assert((await page.textContent('#notices')).includes('<b>Could not read</b>'));
  await shot('04-today-xss', true);
  // 4. thread via dispatch + polling (2x 404 first)
  mock.onDispatch = (a, p) => a === 'prepare' ? prep(p, () => thread) : a === 'thread' ? { status: 'ok', thread } : a === 'draft' ? { status: 'ok', draft: { text: 'Hey Jordan,\n\n<u>Draft</u> text.\n\nGrateful,\nChris', subject: 'Re: offer', to: ['jordan.lee@example.com'], cc: [], voice: false, check: ['Mentions <b>3:00 PM</b>, which is not in the conversation.'] } } : a === 'send' ? { status: 'ok', sent: { message_id: 's1', to: ['jordan.lee@example.com'], cc: ['assistant@example.com'], subject: 'Re: offer', sent_at: iso(0) } } : a === 'search' ? { status: 'ok', results: [{ account_key: 'a0', account: 'Realty', thread_id: '18c0a1', subject: 'Found <b>it</b>', sender_name: 'Jordan Lee', sender_email: 'jordan.lee@example.com', snippet: 'snip', date: iso(86400000 * 3), message_count: 3, unread: true, replied: true }] } : { status: 'ok' };
  await page.click('#attn button.item >> nth=0'); await page.waitForSelector('#threadprog');
  await page.clock.runFor(10000);
  await page.waitForSelector('#composer');
  const th = dispatched('prepare')[0]; assert.deepStrictEqual(th.payload, { items: [{ account_key: 'a0', thread_id: '18c0a1' }] }); assert.strictEqual(th.polls, 3);
  assert((await page.textContent('#msgs .body')).includes('<img src=x onerror=alert(3)>'));
  assert.strictEqual(await page.locator('#msgs img, #msgs b, .conv-h img').count(), 0);
  assert.strictEqual(await page.getAttribute('#gmaillink', 'href'), 'https://mail.google.com/mail/?authuser=realty%40example.com#all/18c0a1');
  // draft
  await page.click('#draftbtn'); await page.clock.runFor(10000);
  await page.waitForFunction(() => /Draft/.test(document.querySelector('#reply').value));
  assert.deepStrictEqual(dispatched('draft')[0].payload, { account_key: 'a0', thread_id: '18c0a1', reply_all: false });
  assert((await page.textContent('#composer')).includes('without your voice notes'));
  assert.strictEqual(await page.textContent('#draftcheck li'), 'Mentions <b>3:00 PM</b>, which is not in the conversation.');
  assert.strictEqual(await page.locator('#composer b:not(.rcpts b)').count(), 0);
  // this note's detail is not, word for word, in the draft, so no edit can make it go away
  const dtext = await page.inputValue('#reply');
  await page.fill('#reply', 'Something else entirely.'); assert(await page.locator('#draftcheck').isVisible(), 'a note that cannot be matched stays');
  await page.fill('#reply', dtext);
  await shot('04b-draft-check', true);
  await page.click('#quick .chip:has-text("Shorter")'); await page.clock.runFor(10000);
  await page.waitForFunction(() => document.querySelector('#undobtn'));
  const d2 = dispatched('draft')[1].payload; assert.strictEqual(d2.instructions, 'Make it shorter.'); assert(d2.current_draft.includes('Draft'));
  // send
  await page.fill('#reply', 'Hey Jordan,\n\nCall me at 9.\n\nGrateful,\nChris');
  await page.click('#sendbtn'); await page.waitForSelector('.sheet');
  assert.strictEqual(dispatched('send').length, 0, 'opening the sheet must not send');
  assert.strictEqual(await page.textContent('#sheetto'), 'jordan.lee@example.com');
  await page.click('#sendnow'); await page.waitForSelector('#sendprog'); await shot('05-sending', true);
  await page.clock.runFor(10000); await page.waitForSelector('#sentbox');
  assert.strictEqual(dispatched('send').length, 1);
  assert.deepStrictEqual(dispatched('send')[0].payload, { account_key: 'a0', thread_id: '18c0a1', body: 'Hey Jordan,\n\nCall me at 9.\n\nGrateful,\nChris', reply_all: false, confirm: 'SEND', expect_to: ['jordan.lee@example.com'], expect_cc: [] });
  // after sending, it says who the engine reports it actually went to
  assert((await page.textContent('#sentto')).startsWith('It went to jordan.lee@example.com, with a copy to assistant@example.com'), await page.textContent('#sentto'));
  assert.deepStrictEqual(await page.evaluate(() => [JSON.parse(localStorage.getItem('wlh.drafts')), JSON.parse(localStorage.getItem('wlh.pending'))]), [{}, {}]);
  await shot('06-sent', true);
  // 5. send with unknown outcome: result never arrives
  await page.click('#composer .btn:has-text("Write a follow-up")');   // 1.2: a second reply is a follow-up, drafted at once
  await page.clock.runFor(10000); await page.waitForSelector('#draftview'); await page.click('#editbtn');
  await page.fill('#reply', 'Second reply');
  const keep = mock.onDispatch; mock.onDispatch = (a, p, id) => a === 'send' ? null : keep(a, p, id);
  await page.click('#sendbtn'); await page.click('#sendnow'); await page.waitForSelector('#sendprog');
  assert(await page.locator('#sendbtn').isDisabled());
  for (let i = 0; i < 85; i++) await page.clock.runFor(3000);
  await page.waitForSelector('#unknownbox');
  t = await page.textContent('#unknownbox');
  assert(t.includes('I could not confirm whether this was sent. Check the conversation in Gmail before trying again.'), t);
  assert.strictEqual(dispatched('send').length, 2, 'no automatic retry');
  assert(await page.locator('#sendbtn').isDisabled(), 'send locked while unknown');
  assert.strictEqual(await page.inputValue('#reply'), 'Second reply');
  await shot('07-unknown', true);
  // survives reload
  await page.reload(); await page.clock.runFor(10000); await page.waitForSelector('#unknownbox');
  await page.click('#unknownbox .btn:has-text("Check again")'); await page.waitForFunction(() => /Still no word/.test(document.querySelector('#unknownbox').textContent));
  assert.strictEqual(dispatched('send').length, 2, 'check again never sends');
  // the engine did finish after all
  const pend = dispatched('send')[1]; pend.result = { status: 'ok', sent: { message_id: 's2', to: ['jordan.lee@example.com'], cc: [], subject: 'Re', sent_at: iso(0) } }; pend.polls = 99;
  await page.click('#unknownbox .btn:has-text("Check again")'); await page.waitForSelector('#sentbox');
  assert.strictEqual(dispatched('send').length, 2);
  // 6. engine error on draft; 404 on dispatch; 422
  mock.onDispatch = () => ({ status: 'error', error: 'Drafting is not set up yet. You can still write the reply yourself.' });
  await page.click('#composer .btn:has-text("Write a follow-up")'); await page.clock.runFor(10000);   // 1.2: the follow-up asks for its draft
  await page.waitForFunction(() => /Drafting is not set up yet/.test(document.querySelector('#composer').textContent));
  await shot('08-draft-error', true);
  mock.dispatch = () => ({ status: 404, body: '{"message":"Not Found"}' });
  await page.click('#draftbtn'); await page.waitForFunction(() => /engine isn't installed in that repository yet/.test(document.querySelector('#composer').textContent));
  // send refused outright -> definitely not sent, not "unknown"
  await page.fill('#reply', 'Third'); await page.click('#sendbtn'); await page.click('#sendnow');
  await page.waitForSelector('#senderror'); assert((await page.textContent('#senderror')).includes('was not sent'));
  assert.strictEqual(await page.locator('#unknownbox').count(), 0);
  mock.dispatch = () => ({ status: 422, body: '{}' });
  await page.click('#backbtn'); await page.click('.tabs button[data-tab=search]');
  await page.fill('#q', 'jordan'); await page.click('.searchform button[type=submit]');
  await page.waitForFunction(() => /wouldn't start the engine/.test(document.querySelector('#results').textContent));
  await shot('09-search-422', true);
  // search ok
  mock.dispatch = () => ({ status: 204, body: '' }); mock.onDispatch = keep;
  await page.click('#results .btn:has-text("Try again")'); await page.waitForSelector('#searchprog'); await page.clock.runFor(10000);
  await page.waitForSelector('#reslist button.item');
  assert.deepStrictEqual(dispatched('search').pop().payload, { query: 'jordan', account_key: 'all', max: 25 });
  assert.strictEqual(await page.textContent('#reslist .subj'), 'Found <b>it</b>');
  await shot('10-search-results', true);
  assert.deepStrictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('wlh.recent'))), ['jordan']);
  // 7. stale brief + rebuild
  mock.brief = () => ({ status: 200, body: JSON.stringify(brief(30 * 3600000)) });
  await page.click('.tabs button[data-tab=today]'); await page.click('#refreshbtn'); await page.waitForSelector('#stale');
  await shot('11-stale');
  mock.brief = () => ({ status: 200, body: JSON.stringify(brief()) });
  await page.click('#rebuildbtn'); await page.waitForSelector('#rebuildprog'); await page.clock.runFor(10000);
  await page.waitForSelector('#stale', { state: 'detached' });
  assert.deepStrictEqual(dispatched('refresh')[0].payload, {});

  // 7b. account keys come from the brief (a0, a2), not from position
  await page.click('.tabs button[data-tab=search]'); await page.waitForSelector('#qacct');
  assert.deepStrictEqual(await page.evaluate(() => Array.from(document.querySelectorAll('#qacct option')).map(o => o.value + '=' + o.textContent)), ['all=All accounts', 'a0=Realty', 'a2=Church']);
  assert.deepStrictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('wlh.accounts'))), [{ account_key: 'a0', label: 'Realty' }, { account_key: 'a2', label: 'Church' }]);
  // 7c. search notices, and a hidden preview / hidden message shown as a privacy note
  const HID = '(Message hidden: it mentions account, card or ID details.)';
  const fx = { to: ['pat@example.com'], sendResult: null };
  const thread2 = () => ({ account_key: 'a2', account: 'Church', account_address: 'church@example.com', thread_id: 'hid1', subject: 'Giving statement',
    messages: [{ id: 'h1', from_name: 'Pat Doe', from_email: 'pat@example.com', to: ['church@example.com'], cc: [], date: iso(7200000), body_text: HID, is_owner: false },
      { id: 'h2', from_name: 'Pat Doe', from_email: 'pat@example.com', to: ['church@example.com'], cc: [], date: iso(3600000), body_text: 'Did you get my last note?', is_owner: false }],
    reply_to: fx.to.slice(), reply_all_cc: [] });
  const engine = { version: '1.1.0', sending: false, drafting: false,
    accounts: [{ account_key: 'a0', label: 'Realty', address: 'realty@example.com', connected: true, can_send: true, problem: '' },
      { account_key: 'a1', label: 'Old inbox', address: 'old@example.com', connected: true, can_send: false, problem: '' },
      { account_key: 'a2', label: 'Church', address: 'church@example.com', connected: false, can_send: false, problem: 'Run the sign-in helper again for <i>Church</i>.' }],
    calendars: [{ label: 'iCloud', connected: true, problem: '' }, { label: 'School feed', connected: false, problem: 'The feed did not answer.' }] };
  mock.onDispatch = (a, p) => a === 'search' ? { status: 'ok', notices: ['Could not search <b>Old inbox</b>: its sign-in has expired.'], results: [{ account_key: 'a2', account: 'Church', thread_id: 'hid1', subject: 'Giving statement', sender_name: 'Pat Doe', sender_email: 'pat@example.com', snippet: '(Preview hidden: it mentions account, card or ID details.)', date: iso(3600000), message_count: 2, unread: false, replied: false }] }
    : a === 'prepare' ? prep(p, (it) => it.thread_id === 'hid1' ? thread2() : thread)
    : a === 'thread' ? { status: 'ok', thread: p.thread_id === 'hid1' ? thread2() : thread }
    : a === 'status' ? { status: 'ok', engine }
    : a === 'send' ? (fx.sendResult || { status: 'ok', sent: { message_id: 's9', to: fx.to.slice(), cc: [], subject: 'Re: Giving statement', sent_at: iso(0) } })
    : a === 'draft' ? { status: 'ok', draft: { text: 'Hey Pat,\n\nYes.\n\nGrateful,\nChris', subject: 'Re: Giving statement', to: fx.to.slice(), cc: [], voice: true, check: [] } } : { status: 'ok' };
  await page.fill('#q', 'giving'); await page.selectOption('#qacct', 'a2'); await page.click('.searchform button[type=submit]');
  await page.clock.runFor(10000); await page.waitForSelector('#reslist button.item');
  assert.deepStrictEqual(dispatched('search').pop().payload, { query: 'giving', account_key: 'a2', max: 25 });
  assert.strictEqual(await page.textContent('#searchnotices li'), 'Could not search <b>Old inbox</b>: its sign-in has expired.');
  assert.strictEqual(await page.textContent('#reslist .privnote'), 'Preview hidden: it mentions account, card or ID details.');
  assert.strictEqual(await page.locator('#results b, #results i, #reslist .sum').count(), 0);
  await shot('12-search-notices', true);
  await page.click('#reslist button.item'); await page.clock.runFor(10000); await page.waitForSelector('#msgs .msg.private');
  assert.strictEqual(await page.locator('#msgs .msg').count(), 2); assert.strictEqual(await page.locator('#msgs .msg.private').count(), 1);
  assert.strictEqual(await page.textContent('#msgs .msg.private .privnote'), 'Message hidden: it mentions account, card or ID details.');
  assert.strictEqual(await page.getAttribute('#gmaillink', 'href'), 'https://mail.google.com/mail/?authuser=church%40example.com#all/hid1');
  await shot('13-hidden-message', true);
  // 7d. a half-written reply survives a reload
  await page.fill('#reply', 'Half-written thought'); await page.clock.runFor(700);
  await page.reload(); await page.clock.runFor(10000); await page.waitForSelector('#composer');
  assert.strictEqual(await page.inputValue('#reply'), 'Half-written thought'); assert(await page.isVisible('#restored'));
  // 7e. the send guard: recipients shown on the sheet go along as expect_to / expect_cc; when the engine says they
  //     changed, nothing is re-sent, the conversation is fetched again, and he is told
  const CHANGED = 'Someone new wrote in this conversation since you drafted. Open it again to see the latest before sending.';
  fx.sendResult = { status: 'error', error: CHANGED };
  const nThread = dispatched('thread').length, nSend = dispatched('send').length;
  await page.click('#sendbtn'); await page.waitForSelector('.sheet');
  assert.strictEqual(await page.textContent('#sheetto'), 'pat@example.com');
  fx.to = ['pat@example.com', 'new.person@example.com'];   // someone writes in before the send lands
  await page.click('#sendnow'); await page.waitForSelector('#sendprog');
  await page.clock.runFor(10000);
  await page.waitForSelector('#threadprog');
  assert((await page.textContent('#senderror')).includes(CHANGED), 'told while reloading');
  assert.deepStrictEqual(dispatched('send').pop().payload, { account_key: 'a2', thread_id: 'hid1', body: 'Half-written thought', reply_all: false, confirm: 'SEND', expect_to: ['pat@example.com'], expect_cc: [] });
  await page.clock.runFor(10000); await page.waitForSelector('#composer');
  assert.strictEqual(dispatched('send').length, nSend + 1, 'the refused send is not retried');
  assert.strictEqual(dispatched('thread').length, nThread + 1, 'the conversation is fetched again, once');
  t = await page.textContent('#senderror');
  assert(t.includes(CHANGED) && t.includes('I have reloaded the conversation') && t.includes('Your reply was not sent, and it is still here.'), t);
  assert((await page.textContent('#rcpts')).includes('pat@example.com, new.person@example.com'));
  assert.strictEqual(await page.inputValue('#reply'), 'Half-written thought');
  assert.deepStrictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('wlh.pending'))), {});
  assert.strictEqual(await page.locator('#unknownbox').count(), 0);
  await shot('14-recipients-changed', true);
  // 7f. reading never waits: with a rebuild running, a search and Check setup go out at once, and Send now stays ready
  await page.click('#backbtn'); await page.click('.tabs button[data-tab=today]'); await page.waitForSelector('#rebuildbtn');
  const n0 = mock.order.length;
  await page.click('#rebuildbtn'); await page.waitForSelector('#rebuildprog');
  assert.strictEqual(mock.order.length, n0 + 1);
  await page.click('.tabs button[data-tab=search]'); await page.fill('#q', 'giving'); await page.click('.searchform button[type=submit]');
  await page.waitForSelector('#searchprog .progress');
  assert.strictEqual(await page.locator('#searchprog .progress.waiting').count(), 0, 'a search does not wait for a rebuild');
  await until(() => mock.order.length >= n0 + 2, 'search dispatch');
  await page.click('#btn-settings'); await page.click('#checksetup');
  await page.waitForSelector('#statusprog .progress');
  assert.strictEqual(await page.locator('#statusprog .progress.waiting').count(), 0, 'Check setup does not wait either');
  await until(() => mock.order.length >= n0 + 3, 'status dispatch');
  assert.deepStrictEqual(mock.order.slice(n0), ['refresh', 'search', 'status'], 'all three are with the engine at the same time');
  assert.strictEqual(new Set(Object.keys(mock.results)).size, Object.keys(mock.results).length);
  await shot('15-three-at-once');
  // a send is not held up by any of them
  await page.evaluate(() => { location.hash = '#/c/a2/hid1'; }); await page.waitForSelector('#composer');
  fx.sendResult = null;
  await page.click('#sendbtn'); await page.waitForSelector('.sheet');
  assert(!(await page.locator('#sendnow').isDisabled()), 'Send now is ready while a rebuild, a search and a status check run'); assert(await page.isHidden('#sheetbusy'));
  await page.click('#keepediting');
  assert.strictEqual(dispatched('send').length, nSend + 1);
  await page.click('#backbtn');
  await page.clock.runFor(10000);   // all three answer, each matched to its own request
  await page.click('.tabs button[data-tab=today]'); await page.waitForSelector('#rebuildprog', { state: 'detached' });
  await page.click('.tabs button[data-tab=search]'); await page.waitForSelector('#reslist button.item');
  await page.clock.runFor(10000);
  // 7g. the setup checklist
  await page.click('#btn-settings'); await page.waitForSelector('#checklist');
  assert.deepStrictEqual(dispatched('status')[0].payload, {});
  t = await page.textContent('#checklist');
  for (const x of ['Answering, version 1.1.0.', 'Turned off in config.json.', 'Drafting is not set up yet.', 'Realty (realty@example.com)', 'Connected, but it cannot send yet. Run the sign-in helper again for this account.', 'Needs sign-in again. Run the sign-in helper again for <i>Church</i>.', 'iCloud', 'Needs sign-in again. The feed did not answer.']) assert(t.includes(x), 'checklist: ' + x);
  assert.strictEqual(await page.locator('#checklist li.bad').count(), 5); assert.strictEqual(await page.locator('#checklist li.ok').count(), 3);
  assert.strictEqual(await page.locator('#checklist i, #checklist b').count(), 0);
  assert((await page.textContent('#statussum')).includes('Five things need attention'));
  assert.strictEqual(await page.inputValue('#s-token'), TOKEN, 'checking setup does not disturb the form');
  await shot('16-status', true);
  // 7h. a cancelled search does not hold the next one up: the new search goes out at once
  await page.click('.tabs button[data-tab=search]'); await page.fill('#q', 'one'); await page.click('.searchform button[type=submit]');
  await page.waitForSelector('#searchprog'); await page.click('#searchprog .btn');
  const nSearch = dispatched('search').length;
  await page.fill('#q', 'two'); await page.click('.searchform button[type=submit]');
  await page.waitForSelector('#searchprog .progress');
  assert.strictEqual(await page.locator('#searchprog .progress.waiting').count(), 0);
  await until(() => dispatched('search').length >= nSearch + 1, 'second search'); assert.strictEqual(dispatched('search').length, nSearch + 1);
  await page.clock.runFor(10000); await page.waitForSelector('#reslist button.item');
  assert.strictEqual(dispatched('search').pop().payload.query, 'two');
  assert((await page.textContent('#results')).includes('for \u201ctwo\u201d'), 'the answer shown belongs to the second search');
  // rebuilds go one at a time. One that was stopped after it went out keeps its turn, so the next one waits, in sight
  await page.click('.tabs button[data-tab=today]'); await page.click('#rebuildbtn'); await page.waitForSelector('#rebuildprog');
  const nRef = dispatched('refresh').length;
  await page.click('#rebuildprog .btn');
  await page.click('#rebuildbtn'); await page.waitForSelector('#rebuildprog .progress.waiting');
  assert((await page.textContent('#rebuildprog')).includes('Waiting for the earlier rebuild to finish'));
  await shot('15-queue-waiting');
  assert.strictEqual(dispatched('refresh').length, nRef, 'the second rebuild is held back, not dispatched');
  // a rebuild cancelled while still waiting is never dispatched at all
  await page.click('#rebuildprog .btn'); await page.clock.runFor(20000);
  assert.strictEqual(dispatched('refresh').length, nRef, 'a cancelled waiting request never goes out');
  // and one left waiting goes out once the earlier one has answered
  await page.click('#rebuildbtn'); await page.waitForSelector('#rebuildprog'); await page.click('#rebuildprog .btn');
  await page.click('#rebuildbtn'); await page.waitForSelector('#rebuildprog .progress.waiting');
  assert.strictEqual(dispatched('refresh').length, nRef + 1);
  await page.clock.runFor(10000); await until(() => dispatched('refresh').length >= nRef + 2, 'second rebuild');
  await page.waitForSelector('#rebuildprog .progress:not(.waiting)');
  await page.clock.runFor(10000); await page.waitForSelector('#rebuildprog', { state: 'detached' });
  assert.strictEqual(dispatched('refresh').length, nRef + 2);
  // the send goes through, with the new recipients as expect_to
  await page.evaluate(() => { location.hash = '#/c/a2/hid1'; }); await page.waitForSelector('#composer');
  await page.click('#sendbtn'); await page.waitForSelector('.sheet');
  assert(!(await page.locator('#sendnow').isDisabled()));
  await page.click('#sendnow'); await page.clock.runFor(10000); await page.waitForSelector('#sentbox');
  assert.deepStrictEqual(dispatched('send').pop().payload.expect_to, ['pat@example.com', 'new.person@example.com']);
  assert.strictEqual(dispatched('send').length, nSend + 2);
  await page.click('#backbtn');
  // 8. service worker registered, caches hold only the shell
  await page.clock.runFor(2000);
  const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; const keys = await caches.keys(); const urls = []; for (const k of keys) for (const q of await (await caches.open(k)).keys()) urls.push(q.url); return { scope: r.scope, urls }; });
  assert(sw.urls.length >= 5 && sw.urls.every(u => u.startsWith('http://localhost')), 'cache only shell: ' + sw.urls.join(','));
  // 9. sign out
  await page.click('#btn-settings'); await page.click('#s-signout');
  assert.deepStrictEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('wlh.'))), []);
  assert.deepStrictEqual(await page.evaluate(() => Object.keys(localStorage).sort()), ['md.intro'], 'only the seen-the-introduction mark is left');
  assert.strictEqual(await page.inputValue('#s-token'), '');
  assert(!(await page.evaluate(() => window.__alerted || window.__pwned)), 'no script ran');
  assert(!calls.some(c => (c.path + c.search).includes(TOKEN)));
  await browser.close(); server.close();
  if (problems.length) { console.log('PROBLEMS:\n' + [...new Set(problems)].join('\n')); process.exit(1); }
  console.log('real suite OK: ' + checks + ' checks, ' + calls.length + ' API calls, 0 console errors, 0 CSP violations');
})().catch(e => { console.error('FAILED', e); console.log([...new Set(problems)].join('\n')); process.exit(1); });
