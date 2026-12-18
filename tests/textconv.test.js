// A conversation of texts the phone forwarded, opened as a conversation (from Search, say). The engine marks it
// (thread.text = {from_name, handle}) and refuses to mail it, so the app must offer Messages and Copy, never Send,
// and no control on the screen may reach a send. Demo mode, served over http, at 390x844 and 1280x800.
const { chromium } = require('playwright');
const path = require('path');
const { serveApp, SHOTS, counter } = require('./lib.js');

const assert = counter();
const problems = [];

async function open(browser, vp, threadId) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: vp.width < 900, isMobile: vp.width < 900, reducedMotion: 'reduce', timezoneId: 'America/Chicago' });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('md.intro', '1');
    document.addEventListener('securitypolicyviolation', (e) => console.error('CSP violation: ' + e.violatedDirective));
    window.__sms = [];
    window.addEventListener('click', (ev) => { const a = ev.target.closest && ev.target.closest('a[href^="sms:"]'); if (a) { ev.preventDefault(); window.__sms.push(a.getAttribute('href')); } }, true);
  });
  page.on('console', (m) => { if (m.type() === 'error') problems.push(vp.width + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(vp.width + ' pageerror: ' + e.message));
  await page.goto(BASE + '/?demo=1');
  await page.waitForFunction(() => window.MD && MD.state.briefStatus === 'ok');
  await page.evaluate(() => {
    window.__calls = [];
    for (const a of ['thread', 'draft', 'prepare', 'send']) {
      const f = MD.demo.get(a);
      MD.demo.answer(a, (p) => { window.__calls.push({ a, p: JSON.parse(JSON.stringify(p)) }); return f(p); }, { delay: 120 });
    }
  });
  await page.evaluate((id) => { location.hash = '#/c/a0/' + id; }, threadId);
  await page.waitForSelector('#choices', { timeout: 15000 });
  return { ctx, page };
}
const calls = (page, a) => page.evaluate((x) => window.__calls.filter((c) => c.a === x).length, a);

let BASE = '';
(async () => {
  const server = await serveApp();
  BASE = server.base;
  const browser = await chromium.launch();
  try {
    for (const vp of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
      // A text from a contact with a number: Messages opens with the drafted reply filled in.
      let { ctx, page } = await open(browser, vp, 'demotext1');
      assert.strictEqual(await calls(page, 'prepare'), 1, vp.width + ': opening the conversation prepares it once');
      assert.strictEqual(await page.locator('#sendbtn').count(), 0, vp.width + ': a text has no Send button');
      assert(/text to\s+paula/i.test(await page.locator('#rcpts').innerText()), vp.width + ': it says who the text goes to');
      const href = await page.locator('#conv-sms').getAttribute('href');
      assert(href && href.startsWith('sms:+16155550123&body='), vp.width + ': Messages link carries the number: ' + href);
      assert(decodeURIComponent(href.split('&body=')[1]).includes('Will do'), vp.width + ': and the drafted reply');
      assert(/never sends a text/.test(await page.locator('#sendnote').innerText()), vp.width + ': the note says the app never sends a text');
      await page.locator('#editbtn').click();
      await page.locator('#reply').fill('On my way, picking up milk now.');
      const edited = await page.locator('#conv-sms').getAttribute('href');
      assert(decodeURIComponent(edited.split('&body=')[1]) === 'On my way, picking up milk now.', vp.width + ': the link follows his edit');
      await page.locator('#conv-sms').click();
      assert.strictEqual((await page.evaluate(() => window.__sms)).length, 1, vp.width + ': tapping it opens Messages');
      // A change asked for from the editor comes back as a text, as the engine writes one: no greeting, no sign-off.
      await page.locator('#quick button.chip').first().click();
      await page.waitForFunction(() => { const a = document.querySelector('#conv-sms'); return a && /Will%20do\.$/.test(a.getAttribute('href') || ''); }, null, { timeout: 15000 });
      const changed = decodeURIComponent((await page.locator('#conv-sms').getAttribute('href')).split('&body=')[1]);
      assert(!/Grateful|Hey |\n/.test(changed), vp.width + ': a change chip gives a text, not a letter: ' + JSON.stringify(changed));
      // Every control on the screen, and a direct call to the send sheet: nothing reaches a send.
      await page.evaluate(() => {
        for (const b of document.querySelectorAll('#detail button, main button')) { try { if (!/send/i.test(b.id)) b.click(); } catch (e) {} }
      });
      await page.waitForTimeout(600);
      assert.strictEqual(await calls(page, 'send'), 0, vp.width + ': no control sends a text by mail');
      assert.strictEqual(await page.locator('.sheet #sendnow, #sendnow').count(), 0, vp.width + ': the send sheet never opens');
      await page.screenshot({ path: path.join(SHOTS, 'textconv-' + vp.width + '.png') });
      await ctx.close();

      // A text with no number: Copy is the way, and still no Send.
      ({ ctx, page } = await open(browser, vp, 'demotext4'));
      assert.strictEqual(await page.locator('#sendbtn').count(), 0, vp.width + ': no Send without a number either');
      assert.strictEqual(await page.locator('#conv-sms').count(), 0, vp.width + ': no Messages link without a number');
      assert(await page.locator('#conv-copy').isVisible(), vp.width + ': Copy the reply is offered');
      assert(/no number to text/.test(await page.locator('#sendnote').innerText()), vp.width + ': and the note says why');
      await ctx.close();

      // Ordinary mail keeps Send, Edit and Delete.
      ({ ctx, page } = await open(browser, vp, 'demo1001'));
      const mail = await page.locator('#choices').innerText();
      assert(/send/i.test(mail) && /edit/i.test(mail) && /delete/i.test(mail), vp.width + ': mail still offers Send, Edit and Delete');
      assert.strictEqual(await page.locator('#conv-sms').count(), 0, vp.width + ': and no Messages link');
      await ctx.close();
    }
    assert.deepStrictEqual(problems, [], 'no console errors, page errors or CSP violations');
    console.log('textconv suite OK: ' + assert.count() + ' checks, 0 console errors, 0 CSP violations');
  } catch (e) {
    console.log('FAILED', e);
    process.exitCode = 1;
  } finally {
    await browser.close();
    server.server.close();
  }
})();
