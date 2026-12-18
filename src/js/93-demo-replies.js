  /* ---------------------------- Demo: replies (fictional data, no network) ---------------------------- */
  /*
    The demo answers for the Replies work, registered after 90-demo.js so these replace its thread, prepare, draft,
    send and search answers (MD.demo.answer: a later registration replaces an earlier one). They add what
    CONTRACT-1.2 section 12 settled: thread.answered / answered_at, no draft for an answered conversation, the
    engine's already-replied refusal, follow_up. More mail is added to the demo brief so "Prepare my replies"
    has eight to do, among them:
      demo1005  hidden by the privacy rules (the engine will not open it)
      demo3005  gone (it could not be found)
      demo1004  answered from his phone after the brief was built ("replied elsewhere")
      demo3004  answered elsewhere while the draft was open: the send is refused with the already-replied sentence
      demo4003  a send that never confirms (the result never arrives: UNKNOWN)
    Switches for the tests and for trying things by hand, in demo mode only: MD.demo.replies
      { drafting: true | false (false: "Drafting is not set up yet."), voice: true | false (draft.voice) }.
  */
  var REP_DEMO_ALREADY = 'You already replied to this conversation.';
  var REP_DEMO_REFUSED = 'You already replied to this conversation. Open it to see your reply before sending another.';
  var REP_DEMO_NOT_SET_UP = 'Drafting is not set up yet. You can still write the reply yourself.';
  var REP_DEMO_HIDDEN = 'That conversation is hidden by your privacy rules.';
  var repDemo = { drafting: true, voice: true };
  if (DEMO) MD.demo.replies = repDemo;

  if (DEMO && typeof demoInit === 'function') (function repDemoData() {
    var d = demoInit();
    var now = Date.now();
    function ago(min) { return new Date(now - min * 60000).toISOString(); }
    var sig = '\n\nGrateful,\nChris';
    function mk(o) {
      var t = {
        account_key: o.ak, thread_id: o.id, subject: o.subject, unread: !!o.unread, replied: false, brief: true,
        summary: o.summary, reasons: o.reasons || ['asked you a question', 'sent directly to you'], first: o.first,
        messages: o.messages, reply_to: o.reply_to, reply_all_cc: o.cc || [],
        drafts: { base: o.draft + sig, shorter: (o.short || o.draft) + sig }
      };
      Object.keys(o.flags || {}).forEach(function (k) { t[k] = o.flags[k]; });
      return t;
    }
    function msg(id, name, email, to, min, body, mine) { return { id: id, from_name: name, from_email: email, to: [to], cc: [], date: ago(min), is_owner: !!mine, body_text: body }; }
    var hidden = mk({ ak: 'a0', id: 'demo1005', subject: 'Earnest money receipt', first: 'Penny', unread: true,
      summary: '(Preview hidden: it mentions account, card or ID details.)', reasons: ['mentions earnest money', 'unread'],
      messages: [msg('m1', 'Penny Ledgerly', 'penny.ledgerly@example.com', 'hello@example.com', 300, '(Message hidden: it mentions account, card or ID details.)')],
      reply_to: ['penny.ledgerly@example.com'], draft: 'Hi Penny,\n\nThank you.', flags: { hiddenByRules: true } });
    var gone = mk({ ak: 'a2', id: 'demo3005', subject: 'Showing feedback for 9 Fable Ct', first: 'Moss',
      summary: 'Moss wants feedback from Saturday’s showing before the sellers call.',
      messages: [msg('m1', 'Moss Greenleaf', 'moss.greenleaf@example.com', 'agent@example.com', 640, 'Chris, any feedback from Saturday?')],
      reply_to: ['moss.greenleaf@example.com'], draft: 'Hi Moss,\n\nThe buyers liked it.', flags: { gone: true } });
    var elsewhere = mk({ ak: 'a0', id: 'demo1004', subject: 'Final walkthrough time', first: 'Quinn',
      summary: 'Quinn asks whether 4 PM Thursday works for the final walkthrough.',
      messages: [msg('m1', 'Quinn Harrowgate', 'quinn.harrowgate@example.com', 'hello@example.com', 420, 'Hi Chris,\n\nDoes 4 PM Thursday work for the final walkthrough at 7 Imaginary Birch Ln?\n\nQuinn')],
      reply_to: ['quinn.harrowgate@example.com'], draft: 'Hi Quinn,\n\nThursday at 4 works. See you there.',
      flags: { elsewhere: { min: 35, body: 'Thursday at 4 works. See you there.\n\nSent from my iPhone' } } });
    var refuse = mk({ ak: 'a2', id: 'demo3004', subject: 'Pre-approval letter for the Sampletons', first: 'Lena', unread: true,
      summary: 'Lena needs to know whether the pre-approval letter can go out with the offer today.',
      messages: [msg('m1', 'Lena Lendwell', 'lena.lendwell@example.com', 'agent@example.com', 150, 'Hi Chris,\n\nCan the pre-approval letter go out with the Sampleton offer today, or should I hold it?\n\nLena')],
      reply_to: ['lena.lendwell@example.com'], draft: 'Hi Lena,\n\nPlease send it with the offer today. Thank you for moving so fast.',
      flags: { refuseOnSend: { body: 'Send it today. Thanks!\n\nSent from my iPhone' } } });
    var unknown = mk({ ak: 'a3', id: 'demo4003', subject: 'Block party sign-up', first: 'Juniper',
      summary: 'Juniper asks if your family can bring chairs to the block party.',
      messages: [msg('m1', 'Juniper Neighborly', 'juniper.neighborly@example.com', 'me@example.com', 980, 'Hi Chris,\n\nCould your family bring a few folding chairs to the block party Saturday?\n\nJuniper')],
      reply_to: ['juniper.neighborly@example.com'], draft: 'Hi Juniper,\n\nWe would be glad to. We will bring six chairs.', short: 'Hi Juniper,\n\nHappy to. Six chairs.',
      flags: { neverConfirms: true } });
    var referral = mk({ ak: 'a0', id: 'demo1006', subject: 'Referral: the Placeholder family', first: 'Rowan',
      summary: 'Rowan is passing along a family relocating in March who want a call this week.',
      messages: [msg('m1', 'Rowan Kindly', 'rowan.kindly@example.com', 'hello@example.com', 1700, 'Chris,\n\nThe Placeholder family is moving here in March. They would love a call this week. Can I give them your number?\n\nRowan')],
      reply_to: ['rowan.kindly@example.com'], draft: 'Hey Rowan,\n\nThank you for thinking of me. Yes, please pass along my number. I would love to help them.' });
    /* Brief order (the brief keeps the threads' order): the first eight include the hidden, the gone and the
       answered-elsewhere ones, so one prepare of eight shows every kind of result. */
    var at = 0;
    for (var i = 0; i < d.threads.length; i++) if (d.threads[i].thread_id === 'demo2001') at = i + 1;
    d.threads.splice(at, 0, hidden);
    for (i = 0; i < d.threads.length; i++) if (d.threads[i].thread_id === 'demo3001') at = i + 1;
    d.threads.splice(at, 0, gone);
    for (i = 0; i < d.threads.length; i++) if (d.threads[i].thread_id === 'demo4001') at = i + 1;
    d.threads.splice(at, 0, elsewhere, refuse, unknown, referral);
  })();

  /* He answered from his phone after the brief was built: his reply joins the conversation the first time it is read. */
  function repDemoLive(t) {
    if (t && t.elsewhere && !t.elsewhereDone) {
      t.elsewhereDone = true;
      var acct = demoAccount(t.account_key);
      t.messages.push({ id: 'mine-elsewhere', from_name: 'Chris', from_email: acct.address, to: t.reply_to.slice(), cc: [], date: new Date(Date.now() - t.elsewhere.min * 60000).toISOString(), is_owner: true, body_text: t.elsewhere.body });
      t.replied = true;
    }
    return t;
  }
  function repDemoAnswered(t) { var last = t.messages[t.messages.length - 1]; return !!(last && last.is_owner); }
  function repDemoThreadResult(t) {
    var r = demoThreadResult(t);
    var mine = t.messages.filter(function (m) { return m.is_owner; });
    r.answered = repDemoAnswered(t);
    r.answered_at = r.answered && mine.length ? mine[mine.length - 1].date : '';
    r.text = t.text ? { from_name: str(t.from_name), handle: str(t.handle) } : null;
    return r;
  }
  function repDemoFind(p) {
    var t = demoThread(p || {});
    if (!t || t.gone) return { err: demoNotFound() };
    if (t.hiddenByRules) return { err: { status: 'error', error: REP_DEMO_HIDDEN } };
    return { t: repDemoLive(t) };
  }
  function repDemoDraft(t, payload) {
    var dr = demoDraft(t, payload);
    dr.voice = repDemo.voice !== false;
    return dr;
  }
  MD.demo.answer('thread', function (payload) {
    var f = repDemoFind(payload);
    return f.err || { thread: repDemoThreadResult(f.t) };
  }, { delay: MD.demo.delay('thread') });
  MD.demo.answer('draft', function (payload) {
    var f = repDemoFind(payload);
    if (f.err) return f.err;
    if (!repDemo.drafting) return { status: 'error', error: REP_DEMO_NOT_SET_UP };
    /* As the engine does: a forwarded text is always answered as a text, whatever the app asked for. */
    return { draft: repDemoDraft(f.t, f.t.text ? Object.assign({}, payload, { as_text: true }) : payload) };
  }, { delay: MD.demo.delay('draft') });
  /* prepare (CONTRACT-1.2 sections 7 and 12): each item on its own; an answered one gets no draft. */
  MD.demo.answer('prepare', function (payload) {
    var items = arr(payload.items);
    if (!items.length || items.length > 8) return { status: 'error', error: 'The request was not understood: items must list 1 to 8 conversations.' };
    /* One conversation takes as long as opening it; a batch a little longer. */
    return (items.length > 1 ? sleep(1000) : Promise.resolve()).then(function () { return { prepared: items.map(function (it) {
      var ak = str(it && it.account_key), tid = str(it && it.thread_id);
      var f = repDemoFind(it);
      if (f.err) return { account_key: ak, thread_id: tid, status: 'error', error: f.err.error, thread: null, draft: null, draft_error: '' };
      var t = f.t, out = { account_key: t.account_key, thread_id: t.thread_id, status: 'ok', error: '', thread: repDemoThreadResult(t), draft: null, draft_error: '' };
      if (payload.draft === false) return out;
      if (repDemoAnswered(t)) out.draft_error = REP_DEMO_ALREADY;
      else if (!repDemo.drafting) out.draft_error = REP_DEMO_NOT_SET_UP;
      else out.draft = repDemoDraft(t, { as_text: !!t.text });
      return out;
    }) }; });
  }, { delay: MD.demo.delay('thread') });
  var repDemoBaseSend = MD.demo.get('send');
  MD.demo.answer('send', function (payload) {
    var f = repDemoFind(payload);
    if (f.err) return f.err;
    var t = f.t;
    if (payload.confirm !== 'SEND') return { status: 'error', error: 'Nothing was sent because the send was not confirmed.' };
    if (t.text) return { status: 'error', error: 'Nothing was sent: this is a text message. Reply to it from Messages on your phone.' };
    if (t.refuseOnSend && !t.refusedOnce) {
      /* He answered from his phone while this draft was open. */
      t.refusedOnce = true;
      t.messages.push({ id: 'mine-phone', from_name: 'Chris', from_email: demoAccount(t.account_key).address, to: t.reply_to.slice(), cc: [], date: new Date(Date.now() - 60000).toISOString(), is_owner: true, body_text: t.refuseOnSend.body });
      t.replied = true;
    }
    if (repDemoAnswered(t) && payload.follow_up !== true) return { status: 'error', error: REP_DEMO_REFUSED };
    if (t.neverConfirms) {
      /* The result never arrives: what the app sees after four minutes of polling, at once here. */
      throw new AppError('timeout', 'The engine is taking longer than four minutes. It may still finish. Try again in a little while.', { dispatched: true });
    }
    return repDemoBaseSend(payload);
  }, { delay: MD.demo.delay('send') });
  /* Search never finds what the engine would not show (the hidden one) or what is gone. */
  var repDemoBaseSearch = MD.demo.get('search');
  MD.demo.answer('search', function (payload) {
    return Promise.resolve(repDemoBaseSearch(payload)).then(function (r) {
      if (r && Array.isArray(r.results)) r.results = r.results.filter(function (x) { var t = demoThread(x); return !(t && (t.gone || t.hiddenByRules)); });
      return r;
    });
  }, { delay: MD.demo.delay('search') });
