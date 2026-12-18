  /* ---------------------------- Demo engine (fictional data, no network) ---------------------------- */
  var demo = null;
  function demoInit() {
    if (demo) return demo;
    var now = Date.now();
    function ago(min) { return new Date(now - min * 60000).toISOString(); }
    function at(dayOffset, hh, mm) { var d = new Date(); d.setDate(d.getDate() + dayOffset); d.setHours(hh, mm, 0, 0); return d.toISOString(); }
    var accounts = [
      { key: 'a0', label: 'We Live Here', address: 'hello@example.com' },
      { key: 'a1', label: 'Church', address: 'pastor@example.com' },
      { key: 'a2', label: 'Brokerage', address: 'agent@example.com' },
      { key: 'a3', label: 'Personal', address: 'me@example.com' }
    ];
    var sig = '\n\nGrateful,\nChris';
    var threads = [
      {
        account_key: 'a0', thread_id: 'demo1001', subject: 'Counteroffer on 12 Pretend Maple Ct', unread: true, replied: false, brief: true,
        summary: 'The buyers countered at 412. Hazel wants to talk before 10 so she can answer them today.',
        reasons: ['time-sensitive', 'asked you a question', 'mentions counteroffer', 'unread', 'sent directly to you', 'no reply from you yet'],
        first: 'Hazel',
        messages: [
          { id: 'm1', from_name: 'Hazel Maplewood', from_email: 'hazel.maplewood@example.com', to: ['hello@example.com'], cc: [], date: ago(1500), is_owner: false, body_text: 'Hi Chris,\n\nWe sent the offer on 12 Pretend Maple Ct over to the listing side this afternoon. I will let you know the minute I hear anything.\n\nHazel' },
          { id: 'm2', from_name: 'Chris', from_email: 'hello@example.com', to: ['hazel.maplewood@example.com'], cc: [], date: ago(1440), is_owner: true, body_text: 'Hey Hazel,\n\nThank you. I think it is a strong offer. Let me know what you hear.\n\nGrateful,\nChris' },
          { id: 'm3', from_name: 'Hazel Maplewood', from_email: 'hazel.maplewood@example.com', to: ['hello@example.com'], cc: [], date: ago(48), is_owner: false, body_text: 'Morning Chris!\n\nThe buyers came back with a counteroffer at 412. They would also like to keep the closing date where it is.\n\nCan we talk before 10 so I can answer them today?\n\nHazel' }
        ],
        reply_to: ['hazel.maplewood@example.com'], reply_all_cc: [],
        drafts: {
          base: 'Hey Hazel,\n\nThanks for getting this to me so quickly. 412 is closer than I expected, and I think there is a deal here. I can call you at [time?] this morning so we can answer them today.' + sig,
          shorter: 'Hey Hazel,\n\nThanks for the quick word. I can call you at [time?] so we can answer them today.' + sig
        }
      },
      {
        account_key: 'a1', thread_id: 'demo2001', subject: 'Sunday greeters', unread: true, replied: false, brief: true,
        summary: 'Otis needs the greeter list confirmed by Friday. Two families asked to swap weeks.',
        reasons: ['time-sensitive', 'asked you a question', 'unread', 'sent directly to you'],
        first: 'Otis',
        messages: [
          { id: 'm1', from_name: 'Otis Featherstone', from_email: 'otis.featherstone@example.com', to: ['pastor@example.com'], cc: [], date: ago(190), is_owner: false, body_text: 'Pastor Chris,\n\nCould you confirm the greeter list by Friday? Two families asked to swap weeks, the Sampleton family and the Placeholder family. I am fine with it if you are.\n\nOtis' }
        ],
        reply_to: ['otis.featherstone@example.com'], reply_all_cc: [],
        drafts: {
          base: 'Hey Otis,\n\nThe swap is fine with me. Go ahead and put the Sampletons on this Sunday and the Placeholders on the next. I will have the full list confirmed to you by Friday.' + sig,
          shorter: 'Hey Otis,\n\nThe swap is fine with me. You will have the confirmed list by Friday.' + sig
        }
      },
      {
        account_key: 'a0', thread_id: 'demo1002', subject: 'Inspection report for 48 Make-Believe Elm St', unread: true, replied: false, brief: true,
        summary: 'The inspection report is in. Two items need attention before closing: the water heater and a GFCI outlet.',
        reasons: ['mentions inspection', 'asks for something', 'unread', 'no reply from you yet'],
        first: 'Birdie',
        messages: [
          { id: 'm1', from_name: 'Birdie Calloway', from_email: 'birdie.calloway@example.com', to: ['hello@example.com'], cc: [], date: ago(560), is_owner: false, body_text: 'Hi Chris,\n\nAttached is the inspection report for 48 Make-Believe Elm St. Two items need attention before closing: the water heater is near the end of its life, and one GFCI outlet in the kitchen did not trip.\n\nWould you like me to get quotes, or will the sellers handle it?\n\nBirdie Calloway\nNot A Real Inspection Co.' }
        ],
        reply_to: ['birdie.calloway@example.com'], reply_all_cc: [],
        drafts: {
          base: 'Hi Birdie,\n\nThank you for the thorough report. Please go ahead and get quotes on both the water heater and the outlet. I will talk with the sellers about who covers what and get back to you by [day?].' + sig,
          shorter: 'Hi Birdie,\n\nThank you. Please get quotes on both items, and I will talk with the sellers.' + sig
        }
      },
      {
        account_key: 'a2', thread_id: 'demo3001', subject: 'Team meeting moves to Thursday', unread: false, replied: false, brief: true,
        summary: "This week's team meeting moves to Thursday at 9. Winnie asks you to say so if that does not work.",
        reasons: ['sent directly to you', 'asks for something', 'no reply from you yet'],
        first: 'Winnie',
        messages: [
          { id: 'm1', from_name: 'Winnie Hartwell', from_email: 'winnie.hartwell@example.com', to: ['agent@example.com'], cc: ['team@example.com', 'gus.pennywhistle@example.com'], date: ago(900), is_owner: false, body_text: "Hi all,\n\nHeads up: this week's team meeting moves to Thursday at 9. Same room. Please let me know if that doesn't work.\n\nWinnie" }
        ],
        reply_to: ['winnie.hartwell@example.com'], reply_all_cc: ['team@example.com', 'gus.pennywhistle@example.com'],
        drafts: {
          base: 'Hi Winnie,\n\nThursday at 9 works for me. See you then.' + sig,
          shorter: 'Hi Winnie,\n\nThursday at 9 works. See you then.' + sig
        }
      },
      {
        account_key: 'a3', thread_id: 'demo4001', subject: 'Saturday carpool', unread: false, replied: false, brief: true,
        summary: 'Coach Rudy is asking whether you can drive four kids to the away game Saturday morning.',
        reasons: ['asked you a question', 'sent directly to you'],
        first: 'Rudy',
        messages: [
          { id: 'm1', from_name: 'Rudy Pemberton', from_email: 'coach.rudy@example.com', to: ['me@example.com'], cc: [], date: ago(1320), is_owner: false, body_text: 'Chris,\n\nAny chance you can drive four kids to the away game Saturday? We leave the school lot at 7:15.\n\nCoach Rudy' }
        ],
        reply_to: ['coach.rudy@example.com'], reply_all_cc: [],
        drafts: {
          base: 'Hey Rudy,\n\nHappy to drive. I can take four. I will be in the school lot by 7:10.' + sig,
          shorter: 'Hey Rudy,\n\nHappy to. I will be in the lot by 7:10.' + sig
        }
      },
      {
        account_key: 'a0', thread_id: 'demo1003', subject: 'Photos for the Lorem Lane listing', unread: false, replied: true, brief: false,
        summary: 'The listing photos are ready. Fern is asking which one should lead.',
        first: 'Fern',
        messages: [
          { id: 'm1', from_name: 'Fern Okonkwo-Sample', from_email: 'fern@example.com', to: ['hello@example.com'], cc: [], date: ago(4500), is_owner: false, body_text: 'Hi Chris,\n\nThe photos for the Lorem Lane listing are ready. Which one would you like to lead with, the porch or the kitchen?\n\nFern' },
          { id: 'm2', from_name: 'Chris', from_email: 'hello@example.com', to: ['fern@example.com'], cc: [], date: ago(4380), is_owner: true, body_text: 'Hey Fern,\n\nThe porch, plain and simple. That porch is the whole house.\n\nGrateful,\nChris' }
        ],
        reply_to: ['fern@example.com'], reply_all_cc: [],
        drafts: { base: 'Hey Fern,\n\nThese turned out great. Thank you for the quick turnaround.' + sig, shorter: 'Hey Fern,\n\nThese are great. Thank you.' + sig }
      },
      {
        account_key: 'a1', thread_id: 'demo2002', subject: 'Thank you for Sunday', unread: false, replied: false, brief: false,
        summary: 'Mabel writes to say thank you for the message on Sunday.',
        first: 'Mabel',
        messages: [
          { id: 'm1', from_name: 'Mabel Thistlewood', from_email: 'mabel.thistlewood@example.com', to: ['pastor@example.com'], cc: [], date: ago(2900), is_owner: false, body_text: 'Pastor Chris,\n\nI just wanted to say thank you for Sunday. It was the word I needed this week.\n\nMabel' }
        ],
        reply_to: ['mabel.thistlewood@example.com'], reply_all_cc: [],
        drafts: { base: 'Hey Mabel,\n\nThat means more than you know. Thank you for taking the time to tell me.' + sig, shorter: 'Hey Mabel,\n\nThat means a lot. Thank you.' + sig }
      },
      {
        account_key: 'a2', thread_id: 'demo3002', subject: 'Updated commission form', unread: true, replied: false, brief: false,
        summary: 'The office has a new commission form and asks that everyone use it starting next month.',
        first: 'Gus',
        messages: [
          { id: 'm1', from_name: 'Gus Pennywhistle', from_email: 'gus.pennywhistle@example.com', to: ['agent@example.com'], cc: [], date: ago(7300), is_owner: false, body_text: 'Chris,\n\nWe have an updated commission form. Please use the new one starting next month. Let me know if you have questions.\n\nGus' },
          { id: 'm2', from_name: 'Gus Pennywhistle', from_email: 'gus.pennywhistle@example.com', to: ['agent@example.com'], cc: [], date: ago(7200), is_owner: false, body_text: '(Message hidden: it mentions account, card or ID details.)' }
        ],
        reply_to: ['gus.pennywhistle@example.com'], reply_all_cc: [],
        drafts: { base: 'Hi Gus,\n\nGot it. I will use the new form starting next month.' + sig, shorter: 'Hi Gus,\n\nGot it. Thank you.' + sig }
      }
    ];
    /* 1.2: conversations where the owner wrote last and is waiting (brief.waiting), and forwarded texts (brief.texts).
       Text threads are kept out of search, as the engine keeps them out of the mail lists. */
    threads.push(
      {
        account_key: 'a2', thread_id: 'demo3003', subject: 'Appraisal for 31 Sample Walnut Way', unread: false, replied: true, brief: false, waitingDays: 4, waitingTo: 'Ivy Appraiseworth',
        summary: 'You asked Ivy when the appraisal will be in.', first: 'Ivy',
        messages: [
          { id: 'm1', from_name: 'Ivy Appraiseworth', from_email: 'ivy.appraiseworth@example.com', to: ['agent@example.com'], cc: [], date: ago(8000), is_owner: false, body_text: 'Chris,\n\nI was out at 31 Sample Walnut Way this morning. The report should not take long.\n\nIvy' },
          { id: 'm2', from_name: 'Chris', from_email: 'agent@example.com', to: ['ivy.appraiseworth@example.com'], cc: [], date: ago(4 * 1440 + 200), is_owner: true, body_text: 'Hi Ivy,\n\nThank you for getting out there so fast. Could you send the appraisal over by Thursday? The lender is asking.\n\nGrateful,\nChris' }
        ],
        reply_to: ['ivy.appraiseworth@example.com'], reply_all_cc: [],
        drafts: { base: 'Hi Ivy,\n\nJust checking in on the appraisal for 31 Sample Walnut Way. Any word on timing?' + sig, shorter: 'Hi Ivy,\n\nAny word on the appraisal?' + sig }
      },
      {
        account_key: 'a1', thread_id: 'demo2003', subject: 'Nursery volunteers for Christmas Eve', unread: false, replied: true, brief: false, waitingDays: 3, waitingTo: 'Opal Sundry',
        summary: 'You asked Opal how many nursery volunteers she has for Christmas Eve.', first: 'Opal',
        messages: [
          { id: 'm1', from_name: 'Chris', from_email: 'pastor@example.com', to: ['opal.sundry@example.com'], cc: [], date: ago(3 * 1440 + 90), is_owner: true, body_text: 'Hi Opal,\n\nCould you let me know by Friday how many nursery volunteers you have lined up for Christmas Eve?\n\nGrateful,\nChris' }
        ],
        reply_to: ['opal.sundry@example.com'], reply_all_cc: [],
        drafts: { base: 'Hi Opal,\n\nFollowing up on the nursery list for Christmas Eve. Even a rough count helps.' + sig, shorter: 'Hi Opal,\n\nAny rough count for the nursery yet?' + sig }
      },
      {
        account_key: 'a3', thread_id: 'demo4002', subject: 'Gutter repair quote', unread: false, replied: true, brief: false, waitingDays: 2, waitingTo: 'Cy Fixwell',
        summary: 'You asked Cy for a quote on the gutters.', first: 'Cy',
        messages: [
          { id: 'm1', from_name: 'Chris', from_email: 'me@example.com', to: ['cy.fixwell@example.com'], cc: [], date: ago(2 * 1440 + 30), is_owner: true, body_text: 'Hi Cy,\n\nCan you send a quote for the back gutters? Any day next week works for you to come by.\n\nChris' }
        ],
        reply_to: ['cy.fixwell@example.com'], reply_all_cc: [],
        drafts: { base: 'Hi Cy,\n\nChecking back on the gutter quote. Next week still works on our end.' + sig, shorter: 'Hi Cy,\n\nAny update on the gutter quote?' + sig }
      }
    );
    [
      ['demotext1', 'Paula', '+16155550123', 12, 'Running 10 min behind. Can you grab milk on the way home?', 'Will do. See you soon.'],
      ['demotext2', 'Coach Rudy', '+16155550142', 95, 'Practice moved to 5:30 tomorrow, same field.', 'Thanks, Coach. We will be there at 5:30.'],
      ['demotext3', '', '+16155550188', 240, 'Hi, this is Wren from the open house Sunday. Is 31 Sample Walnut Way still available?', 'Hi Wren, it is. Want to set up a time to see it?'],
      ['demotext4', 'Opal Sundry', '', 400, 'Nursery is covered for Christmas Eve! Four volunteers.', 'That is great news, Opal. Thank you!']
    ].forEach(function (x) {
      var sender = x[1] && x[2] ? x[1] + ' (' + x[2] + ')' : (x[1] || x[2]);
      threads.push({
        account_key: 'a0', thread_id: x[0], subject: 'Text from ' + sender, unread: true, replied: false, brief: false, text: true,
        handle: x[2], from_name: x[1], minutesAgo: x[3], summary: x[4], first: x[1] ? x[1].split(' ')[0] : 'there',
        messages: [{ id: 'm1', from_name: x[1] || x[2], from_email: 'hello@example.com', to: ['hello+texts@example.com'], cc: [], date: ago(x[3]), is_owner: false, body_text: x[4] }],
        reply_to: [], reply_all_cc: [],
        drafts: { base: 'Hey ' + (x[1] ? x[1].split(' ')[0] : 'there') + ',\n\n' + x[5] + sig, shorter: x[5] + sig, text: x[5] }
      });
    });
    function ev(title, day, sh, sm, eh, em, loc, sources) {
      var allDay = sh == null;
      function lab(hh, mm) { var hr = hh % 12 || 12; return hr + ':' + (mm < 10 ? '0' : '') + mm + ' ' + (hh < 12 ? 'AM' : 'PM'); }
      return { title: title, time_label: allDay ? 'All day' : lab(sh, sm), end_label: allDay ? '' : lab(eh, em), all_day: allDay, start: allDay ? '' : at(day, sh, sm), end: allDay ? '' : at(day, eh, em), location: loc || '', calendar: '', sources: sources };
    }
    demo = {
      accounts: accounts, threads: threads,
      today: [
        ev('Sermon prep day', 0, null, 0, 0, 0, '', ['Church']),
        ev("Men's breakfast", 0, 7, 0, 8, 0, 'Fellowship hall', ['Church']),
        ev('Showing: 12 Pretend Maple Ct', 0, 10, 0, 10, 45, '12 Pretend Maple Ct', ['We Live Here', 'Brokerage']),
        ev('Closing: 7 Imaginary Birch Ln', 0, 14, 0, 15, 0, 'Sample Title Office', ['We Live Here']),
        ev('Family dinner', 0, 18, 0, 19, 30, 'Home', ['Family']),
        ev('Elders meeting', 0, 19, 0, 20, 30, 'Room 2', ['Church'])
      ],
      tomorrow: [
        ev('Team meeting', 1, 9, 0, 10, 0, '', ['Brokerage']),
        ev('Hospital visit', 1, 13, 30, 14, 30, '', ['Church']),
        ev('Listing photos: Lorem Lane', 1, 16, 0, 17, 0, '', ['We Live Here'])
      ]
    };
    return demo;
  }
  function demoThread(payload) {
    var d = demoInit();
    for (var i = 0; i < d.threads.length; i++) {
      if (d.threads[i].account_key === payload.account_key && d.threads[i].thread_id === payload.thread_id) return d.threads[i];
    }
    return null;
  }
  function demoAccount(key) { var d = demoInit(); return d.accounts[accountIndex(key)] || d.accounts[0]; }
  function demoBrief() {
    var d = demoInit();
    var gen = new Date(); gen.setHours(6, 35, 0, 0);
    if (gen > new Date()) gen = new Date(Date.now() - 10 * 60000);
    var emails = d.threads.filter(function (t) { return t.brief && !t.replied; }).map(function (t) {
      var last = t.messages[t.messages.length - 1];
      return { account: demoAccount(t.account_key).label, account_key: t.account_key, thread_id: t.thread_id, message_id: last.id, sender_name: last.from_name, sender_email: last.from_email, subject: t.subject, summary: t.summary, received_at: last.date, score: 5, reasons: t.reasons };
    });
    return {
      generated_at: gen.toISOString(), timezone: '', owner_name: 'Chris', summary_mode: 'demo',
      accounts: d.accounts.map(function (a) { return { account_key: a.key, label: a.label, address: a.address, count: emails.filter(function (e) { return e.account_key === a.key; }).length }; }),
      calendar_sources: [{ label: 'We Live Here', count: 3 }, { label: 'Church', count: 4 }, { label: 'Brokerage', count: 2 }, { label: 'Family', count: 1 }],
      notices: ['This is the demo. Every name, address and message here is made up.'],
      emails: emails, today: demoEventFields(d.today), tomorrow: demoEventFields(d.tomorrow),
      engine_version: '1.2.0', slots: ['06:30', '11:30', '15:30'],
      lanes: deepCopy(demoCalendarNow().lanes),
      today_conflicts: deepCopy(calConflictsOn(isoDay(new Date(), demoZone()), demoCalendarNow())),
      waiting: d.threads.filter(function (t) { return t.waitingDays; }).sort(function (a, b) { return b.waitingDays - a.waitingDays; }).map(function (t) {
        var mine = t.messages[t.messages.length - 1];
        return { account: demoAccount(t.account_key).label, account_key: t.account_key, thread_id: t.thread_id, subject: t.subject,
          to_name: t.waitingTo, to_email: t.reply_to[0], asked_at: mine.date, days: t.waitingDays,
          preview: mine.body_text.replace(/\s+/g, ' ').slice(0, 160) };
      }),
      texts: d.threads.filter(function (t) { return t.text; }).sort(function (a, b) { return a.minutesAgo - b.minutesAgo; }).map(function (t) {
        return { id: 'tx-' + t.thread_id, account_key: t.account_key, thread_id: t.thread_id, from_name: t.from_name, handle: t.handle,
          received_at: t.messages[0].date, preview: t.summary.slice(0, 160) };
      })
    };
  }
  /* The 1.2 event fields for the brief's today / tomorrow, from the same event on the demo calendar. */
  function demoEventFields(list) {
    var cal = demoCalendarNow(), zone = demoZone();
    return list.map(function (ev) {
      var day = ev.all_day ? isoDay(new Date(), zone) : isoDay(new Date(ev.start), zone);
      var match = calEventsOn(day, cal).filter(function (e) { return e.title === ev.title && e.all_day === ev.all_day && (ev.all_day || Date.parse(e.start) === Date.parse(ev.start)); })[0];
      var out = Object.assign({}, ev);
      if (match) ['id', 'lanes', 'who', 'my_day', 'busy', 'muted'].forEach(function (k) { out[k] = deepCopy(match[k]); });
      return out;
    });
  }
  function demoDraft(t, payload) {
    if (payload.as_text) {
      /* CONTRACT-1.2 section 7: one to three short sentences, no greeting line, no sign-off. */
      var short = t.drafts.text || ('Thanks, ' + t.first + '. I will get back to you this afternoon.');
      if (/short/.test(str(payload.instructions).toLowerCase())) short = short.replace(/^([^.!?]*[.!?])\s[\s\S]*$/, '$1');
      return { text: short, subject: '', to: [], cc: [], voice: true, check: [] };
    }
    var ins = str(payload.instructions).toLowerCase();
    var cur = str(payload.current_draft);
    var name = t.first;
    var sig = '\n\nGrateful,\nChris';
    var text;
    if (!ins) text = t.drafts.base;
    else if (/short/.test(ins)) text = t.drafts.shorter;
    else if (/warm/.test(ins)) text = t.drafts.base.replace(/\n\n/, '\n\nI hope your week is going well. ').replace(sig, ' I really appreciate you.' + sig);
    else if (/formal/.test(ins)) text = t.drafts.base.replace(/^(Hey|Hi) /, 'Good morning ').replace('Thanks for', 'Thank you for');
    else if (/\bno\b/.test(ins)) text = 'Hey ' + name + ',\n\nThank you for thinking of me. The truth is I can’t take this on right now, and I would rather tell you plainly than leave you waiting. [Someone else to suggest?]' + sig;
    else if (/time/.test(ins)) text = 'Hey ' + name + ',\n\nI would love to talk this through. Would [day and time?] work for a quick call? If not, tell me what does and I will make it work.' + sig;
    else {
      var basis = cur.trim() ? cur : t.drafts.base;
      var note = '[Demo: the real engine would rewrite this to follow your note: “' + str(payload.instructions).slice(0, 120) + '”]';
      text = basis.indexOf(sig) >= 0 ? basis.replace(sig, '\n\n' + note + sig) : basis + '\n\n' + note;
    }
    var check = /\b7:10\b/.test(text) ? ['Mentions 7:10, which is not in the conversation.'] : [];
    return { text: text, subject: /^re:/i.test(t.subject) ? t.subject : 'Re: ' + t.subject, to: t.reply_to.slice(), cc: payload.reply_all ? t.reply_all_cc.slice() : [], voice: true, check: check };
  }
  /* The demo engine: answers come from MD.demo.answer registrations (here for mail, in each module for its own). */
  function demoEngine(action, payload) {
    var a = Object.prototype.hasOwnProperty.call(demoAnswers, action) ? demoAnswers[action] : null;
    return sleep(a ? a.delay : 2000).then(function () {
      var base = { request_id: 'demo', action: action, status: 'ok', error: '', finished_at: new Date().toISOString() };
      if (!a) return checkResult({ request_id: 'demo', action: 'unknown', status: 'error', error: 'The request was not understood: there is no action "' + str(action).slice(0, 40) + '".', finished_at: base.finished_at });
      return Promise.resolve(a.fn(payload || {})).then(function (fields) {
        return checkResult(Object.assign(base, fields || {}));
      });
    });
  }
  function demoNotFound() { return { status: 'error', error: 'That conversation could not be found.' }; }
  /* CONTRACT-1.2 s.12: answered means the newest message in the conversation is the owner's own. */
  function demoAnswered(t) { var last = t.messages[t.messages.length - 1]; return !!(last && last.is_owner); }
  function demoThreadResult(t) {
    var acct = demoAccount(t.account_key);
    var answered = demoAnswered(t);
    return { account_key: t.account_key, account: acct.label, account_address: acct.address, thread_id: t.thread_id, subject: t.subject, messages: t.messages.map(function (m) { return Object.assign({}, m); }), reply_to: t.reply_to.slice(), reply_all_cc: t.reply_all_cc.slice(),
      answered: answered, answered_at: answered ? t.messages[t.messages.length - 1].date : '' };
  }
  MD.demo.answer('refresh', function () { return {}; });
  MD.demo.answer('status', function () {
    var d = demoInit();
    return { engine: {
      version: 'demo', sending: true, drafting: true,
      accounts: d.accounts.map(function (a) {
        var limited = a.key === 'a3';
        return { account_key: a.key, label: a.label, address: a.address, connected: true, can_send: !limited, problem: limited ? 'This account was signed in before sending was added. Run the sign-in helper again for it.' : '' };
      }),
      /* 1.2: one entry per calendar source, with its lane (CONTRACT-1.2 s.7); the feed that could not be read says so. */
      calendars: demoCalendarNow().sources.map(function (s) {
        return { label: s.name, connected: s.ok, problem: s.problem, lane: s.lane };
      })
    } };
  });
  MD.demo.answer('search', function (payload) {
    var d = demoInit();
    var words = str(payload.query).toLowerCase().split(/\s+/).filter(Boolean);
    return { notices: [], results: d.threads.filter(function (t) {
      if (t.text) return false;
      if (payload.account_key !== 'all' && payload.account_key !== t.account_key) return false;
      var hay = (t.subject + ' ' + t.summary + ' ' + t.messages.map(function (m) { return m.from_name + ' ' + m.from_email + ' ' + m.body_text; }).join(' ')).toLowerCase();
      return words.every(function (w) { return hay.indexOf(w) >= 0; });
    }).map(function (t) {
      var inbound = t.messages.filter(function (m) { return !m.is_owner; });
      var last = t.messages[t.messages.length - 1];
      var who = inbound[inbound.length - 1] || last;
      return { account_key: t.account_key, account: demoAccount(t.account_key).label, thread_id: t.thread_id, subject: t.subject, sender_name: who.from_name, sender_email: who.from_email, snippet: isHidden(last.body_text) ? '(Preview hidden: it mentions account, card or ID details.)' : last.body_text.replace(/\s+/g, ' ').slice(0, 140), date: last.date, message_count: t.messages.length, unread: t.unread, replied: t.replied };
    }) };
  });
  MD.demo.answer('thread', function (payload) {
    var t = demoThread(payload);
    return t ? { thread: demoThreadResult(t) } : demoNotFound();
  }, { delay: 1500 });
  MD.demo.answer('draft', function (payload) {
    var t = demoThread(payload);
    return t ? { draft: demoDraft(t, payload) } : demoNotFound();
  });
  MD.demo.answer('send', function (payload) {
    var t = demoThread(payload);
    if (!t) return demoNotFound();
    if (payload.confirm !== 'SEND') return { status: 'error', error: 'Nothing was sent because the send was not confirmed.' };
    if (demoAnswered(t) && payload.follow_up !== true) return { status: 'error', error: 'You already replied to this conversation. Open it to see your reply before sending another.' };
    var acct = demoAccount(t.account_key);
    var sentAt = new Date().toISOString();
    var cc = payload.reply_all ? t.reply_all_cc.slice() : [];
    t.messages.push({ id: 'sent' + t.messages.length, from_name: 'Chris', from_email: acct.address, to: t.reply_to.slice(), cc: cc, date: sentAt, is_owner: true, body_text: str(payload.body) });
    t.replied = true; t.unread = false;
    return { sent: { message_id: 'demo-sent', to: t.reply_to.slice(), cc: cc, subject: /^re:/i.test(t.subject) ? t.subject : 'Re: ' + t.subject, sent_at: sentAt } };
  });
  /* prepare (CONTRACT-1.2 section 7): each item on its own; one missing conversation never fails the others. */
  MD.demo.answer('prepare', function (payload) {
    var items = arr(payload.items);
    if (!items.length || items.length > 8) return { status: 'error', error: 'The request was not understood: items must list 1 to 8 conversations.' };
    return { prepared: items.map(function (it) {
      var t = demoThread(it || {});
      if (!t) return { account_key: str(it && it.account_key), thread_id: str(it && it.thread_id), status: 'error', error: 'That conversation could not be found.', thread: null, draft: null, draft_error: '' };
      /* CONTRACT-1.2 s.12: no draft for a conversation the owner already answered. */
      var answered = demoAnswered(t);
      return { account_key: t.account_key, thread_id: t.thread_id, status: 'ok', error: '', thread: demoThreadResult(t),
        draft: payload.draft === false || answered ? null : demoDraft(t, { as_text: !!t.text }), draft_error: payload.draft !== false && answered ? 'You already replied to this conversation.' : '' };
    }) };
  }, { delay: 2500 });
