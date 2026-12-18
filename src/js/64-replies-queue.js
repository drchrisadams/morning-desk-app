  /* ---------------------------- Replies tab: the queue ---------------------------- */
  /*
    #/replies: one queue in three parts (CONTRACT-1.2 sections 8, 11, 12):
    - mail that needs him (brief.emails), each with its state at a glance (.reply-item[data-thread-id][data-state]);
    - texts (brief.texts, .text-item[data-text-id]), opened in 64-replies-texts.js;
    - waiting on others (brief.waiting, .waiting-item[data-thread-id]), opened as a conversation with "Nudge".
    "Prepare my replies" (#replies-prepare) sends ONE prepare for the top items not yet prepared (at most eight);
    what comes back lives in the conversations in memory only (mail text is never stored). The reply run
    (64-replies-run.js) steps through the prepared ones; the outbox (66-outbox.js) sends what he confirmed.
    "Done, no reply needed" and "Later" are kept on this device (thread keys and times only, no mail text).
  */
  var REP_MARKS = 'replies.marks';
  var REP_MAX = 8;
  var REP_DONE_KEEP_MS = 3 * 86400000;
  store.forgetOnSignOut(REP_MARKS);
  var rep = { op: null, error: null, result: null, laterOpen: '', showSet: false };

  MD.tabs.register({ key: 'replies', label: 'Replies', icon: 'replies', order: 30, render: repRender, detail: repDetail });
  MD.on('brief', function () { repFreshen(); if (state.tab === 'replies') renderList(); });
  MD.on('signout', function () { rep.op = null; rep.error = null; rep.result = null; rep.laterOpen = ''; rep.showSet = false; repRun = null; if (typeof repTexts !== 'undefined') repTexts.clear(); });
  /* A newer brief can show a newer message in a conversation that was opened or prepared earlier. What is kept in
     memory for it is then out of date: it is read again the next time it is opened, so he never answers a
     conversation without its newest message in front of him. His own unsent words are kept (the new draft is
     offered beside them); a reply on its way out is left alone. */
  function repFreshen() {
    repMailAll().forEach(function (it) {
      var c = convs.get(it.key), t = Date.parse(it.received_at);
      if (!c || !t || !c.loadedAt || t <= c.loadedAt || c.status !== 'ok' || c.threadOp || c.draftOp) return;
      if (c.sendState === 'sending' || c.sendState === 'unknown' || sendsInFlight.has(c.key) || obxFor(c.key)) return;
      c.status = 'new'; c.thread = null; c.loadedAt = 0; c.sent = null; c.sendState = 'idle'; c.sendError = null;
      c.offer = null; c.deleted = null; c.followUp = false; c.draftError = null; c.undo = [];
      if (!c.edited) { c.text = ''; c.draftMeta = null; c.fromDraft = false; c.editing = false; }
      c.preview = repPreview(it);
      if (state.convKey === c.key && document.body.classList.contains('has-detail') && /^#\/c\//.test(location.hash || '')) { loadConv(c); paintConv(c); }
    });
  }

  /* ----- kept on the device: { key: { done: time } | { later: until } } ----- */
  function repMarks() {
    var all = store.get(REP_MARKS);
    all = all && typeof all === 'object' && !Array.isArray(all) ? all : {};
    var now = Date.now(), changed = false;
    Object.keys(all).forEach(function (k) {
      var m = all[k];
      if (!m || typeof m !== 'object' || (m.later && m.later <= now) || (m.done && now - m.done > REP_DONE_KEEP_MS) || (!m.later && !m.done)) { delete all[k]; changed = true; }
    });
    if (changed) store.set(REP_MARKS, all);
    return all;
  }
  /* since: the time of the newest thing the brief shows for that item (an email's received_at, a waiting item's
     asked_at). A mark is about what he had seen when he made it: when something newer has arrived in that
     conversation, the mark is spent and the item is back in the queue. */
  function repMark(key, since) {
    var m = repMarks()[key] || null;
    if (!m) return null;
    var t = since ? Date.parse(since) : NaN, at = m.done || m.at || 0;
    if (t && at && t > at) { repSetMark(key, null); return null; }
    return m;
  }
  function repSetMark(key, val) {
    var all = repMarks();
    if (val) all[key] = val; else delete all[key];
    store.set(REP_MARKS, all);
  }
  /* "Later": until this afternoon (1 PM today, while it is still morning) or tomorrow morning (7 AM), his time. */
  function repLaterChoices() {
    var zone = tz(), today = isoDay(new Date(), zone), out = [];
    var noon = zonedTime(today, '13:00', zone);
    if (noon && noon.getTime() > Date.now() + 30 * 60000) out.push({ label: 'This afternoon', id: 'later-afternoon', until: noon.getTime(), says: 'until this afternoon' });
    var tmr = zonedTime(addDays(today, 1), '07:00', zone);
    out.push({ label: 'Tomorrow morning', id: 'later-tomorrow', until: tmr ? tmr.getTime() : Date.now() + 86400000, says: 'until tomorrow morning' });
    return out;
  }

  /* ----- the three parts, from the brief ----- */
  function repKeyOk(ak, tid) { return /^a[0-9]$/.test(ak) && /^[A-Za-z0-9_-]{1,64}$/.test(tid); }
  function repMailAll() {
    var b = state.brief;
    if (!b) return [];
    return objs(b.emails).map(function (e) {
      var ak = str(e.account_key), tid = str(e.thread_id);
      return { key: convKeyOf(ak, tid), account_key: ak, thread_id: tid, subject: str(e.subject), sender: str(e.sender_name) || str(e.sender_email) || 'Unknown sender',
        sender_email: str(e.sender_email), summary: str(e.summary), account: str(e.account), received_at: str(e.received_at), email: e };
    }).filter(function (it) { return repKeyOk(it.account_key, it.thread_id); });
  }
  function repTextsAll() { return state.brief ? objs(state.brief.texts).filter(function (x) { return str(x.id) && repKeyOk(str(x.account_key), str(x.thread_id)); }) : []; }
  function repWaitingAll() { return state.brief ? objs(state.brief.waiting).filter(function (w) { return repKeyOk(str(w.account_key), str(w.thread_id)); }) : []; }
  function repPreview(it) { return { subject: it.subject, sender: it.sender, sender_email: it.sender_email, text: it.summary, account: it.account }; }
  /* The conversation record for a queue item (made on first use; the brief's summary is what is known at once). */
  function repConv(it) {
    var c = convs.get(it.key);
    if (!c) { c = newConv(it.account_key, it.thread_id); convs.set(it.key, c); }
    if (!c.preview) c.preview = repPreview(it);
    return c;
  }
  function repSavedEdit(key) { var all = store.get('drafts') || {}; return !!(all[key] && str(all[key].text).trim()); }

  /* What a mail item looks like at a glance: [data-state, words]. since: the brief's time for the newest message
     in that conversation; a reply that went out before it does not make the conversation "sent". */
  function repStateOf(key, since) {
    var c = convs.get(key);
    var ob = obxFor(key);
    if (ob) return ob.state === 'unknown' ? ['unknown', 'Not confirmed'] : ob.state === 'sending' ? ['outbox', 'Sending from the outbox'] : ob.state === 'confirm' ? ['outbox', 'In the outbox: confirm again'] : ['outbox', 'In the outbox'];
    if (c && c.sendState === 'unknown') return ['unknown', 'Not confirmed'];
    if (c && c.sendState === 'sending') return ['outbox', 'Sending'];
    var last = obxLatest(key), newer = since ? Date.parse(since) : 0;
    if ((c && c.sendState === 'sent') || (last && last.state === 'sent' && !(newer && newer > (last.sentAt || 0)))) return ['sent', 'Sent'];
    if (!c && pendingSends()[key]) return ['unknown', 'Not confirmed'];
    if (c && c.threadOp) return ['preparing', 'Preparing'];
    if (c && c.status === 'ok' && convAnswered(c)) return ['replied', 'Replied elsewhere'];
    if (c && c.status === 'error' && c.itemError) return ['problem', 'Could not be opened'];
    if (repSavedEdit(key) || (c && c.edited && c.text.trim())) return ['edited', 'Edited'];
    if (c && c.status === 'ok' && c.text.trim()) return ['ready', 'Draft ready'];
    if (c && c.status === 'ok') return ['open', 'Opened, no draft'];
    return ['new', 'Not prepared'];
  }
  /* Finished without a mark of his own: the reply went out from here, or he had already answered elsewhere. */
  function repFinished(it) { var s = repStateOf(it.key, it.received_at)[0]; return s === 'sent' || s === 'replied'; }
  /* What still needs him. This is the one answer every screen uses (the Replies lede and lists, Today's counts
     and cards): not done, not set aside for later, not already sent or answered. */
  function repMailOpen() { return repMailAll().filter(function (it) { return !repMark(it.key, it.received_at) && !repFinished(it); }); }
  function repTextsOpen() { return repTextsAll().filter(function (x) { return !repMark('text:' + str(x.id)); }); }
  function repWaitingKey(w) { return convKeyOf(str(w.account_key), str(w.thread_id)); }
  function repWaitingOpen() { return repWaitingAll().filter(function (w) { var k = repWaitingKey(w); return !repMark(k, str(w.asked_at)) && repStateOf(k)[0] !== 'sent'; }); }
  MD.replies.open = function () { return { mail: repMailOpen().map(function (it) { return it.email; }), texts: repTextsOpen(), waiting: repWaitingOpen() }; };
  /* A reply went out (62-send.js): the conversation is done, and stays done across a reload. Keys and times only. */
  function repSent(key) { repSetMark(key, { done: Date.now(), sent: true }); }
  /* The ones "Prepare my replies" takes: not prepared yet, in brief order, at most eight. */
  function repCandidates() { return repMailOpen().filter(function (it) { return repStateOf(it.key, it.received_at)[0] === 'new'; }).slice(0, REP_MAX); }
  /* The ones the reply run steps through: prepared, with a reply ready, nothing on its way for them. */
  function repRunnable(it) {
    var c = convs.get(it.key);
    var st = repStateOf(it.key, it.received_at)[0];
    return !!c && c.status === 'ok' && (st === 'ready' || st === 'edited') && !convAnswered(c) && c.sendState === 'idle' && !!c.text.trim();
  }

  /* ----- one prepare for the top items ----- */
  function repPrepare() {
    if (rep.op || !configured()) return;
    var items = repCandidates();
    if (!items.length) return;
    var ctrl = new AbortController();
    var op = { ctrl: ctrl, started: Date.now(), waiting: false, shared: true, kind: 'prepare', n: items.length };
    rep.op = op; rep.error = null; rep.result = null;
    var cs = items.map(function (it) { var c = repConv(it); c.threadOp = op; c.status = 'loading'; c.error = null; c.itemError = false; return c; });
    repChanged();
    announce('Preparing ' + numWord(items.length).toLowerCase() + ' ' + plural(items.length, 'reply', 'replies') + '. This is one engine run.');
    prepareReplies(items.map(function (it) { return { account_key: it.account_key, thread_id: it.thread_id }; }), { signal: ctrl.signal, op: op, onChange: repChanged }).then(function (list) {
      if (rep.op !== op) return;
      rep.op = null;
      var res = { ready: 0, replied: 0, nodraft: 0, problems: [], noDrafting: '' };
      list.forEach(function (p, i) {
        var c = cs[i];
        if (c.threadOp !== op) return;
        c.threadOp = null;
        applyPrepared(c, p);
        if (c.status !== 'ok') res.problems.push({ who: items[i].sender, subject: items[i].subject, error: c.error ? c.error.message : '' });
        else if (convAnswered(c)) res.replied++;
        else if (c.text.trim()) res.ready++;
        else { res.nodraft++; if (NOT_SET_UP_RE.test(str(p.draft_error))) res.noDrafting = str(p.draft_error).slice(0, 300); }
        paintConv(c);
      });
      rep.result = res;
      announce(repResultLine(res));
      repChanged();
    }, function (e) {
      if (rep.op !== op) return;
      rep.op = null;
      cs.forEach(function (c) { if (c.threadOp === op) { c.threadOp = null; c.status = 'new'; paintConv(c); } });
      if (e.kind !== 'cancelled') rep.error = asAppError(e);
      repChanged();
    });
  }
  function repResultLine(r) {
    var parts = [];
    parts.push(r.ready ? numWord(r.ready) + ' ' + plural(r.ready, 'reply is', 'replies are') + ' ready.' : 'No drafts are ready.');
    if (r.replied) parts.push(numWord(r.replied) + ' you had already answered.');
    if (r.problems.length) parts.push(numWord(r.problems.length) + ' could not be opened.');
    if (r.nodraft && !r.noDrafting) parts.push(numWord(r.nodraft) + ' came back without a draft.');
    return parts.join(' ');
  }

  /* ----- repaint: the list, the run or a text in the detail pane, the outbox status ----- */
  var repSoonTimer = null;
  function repChanged() {
    clearTimeout(repSoonTimer);
    if (state.tab === 'replies') {
      renderList();
      var hsh = location.hash || '';
      if (document.body.classList.contains('has-detail') && /^#\/replies\/(run|text\/)/.test(hsh)) renderConv();
      else if (!document.body.classList.contains('has-detail') && wide.matches) renderDetail();
    }
    if (typeof obxPaintStatus === 'function') obxPaintStatus();
    MD.emit('replies', {});
  }
  /* While he types: the list only needs to catch up once he pauses. */
  function repChangedSoon() {
    clearTimeout(repSoonTimer);
    repSoonTimer = setTimeout(function () { if (state.tab === 'replies' && !document.body.classList.contains('has-detail')) renderList(); }, 600);
  }

  /* ----- the list ----- */
  function repRender(el) {
    var listHidden = document.body.classList.contains('has-detail') && !wide.matches;
    el.appendChild(h('p', { class: 'eyebrow', text: 'Mail, texts and the people you are waiting on' }));
    el.appendChild(h('h1', { class: 'headline duo', tabindex: '-1' }, duo('Your', 'replies')));
    if (!configured()) { el.appendChild(emptyEl('Connect this device in Settings, and your replies gather here.')); return; }
    if (!state.brief) {
      if (state.briefStatus === 'error' && state.briefError) el.appendChild(errorBox(state.briefError, function () { loadBrief(); }));
      else el.appendChild(emptyEl('Getting your brief.'));
      return;
    }
    var mail = repMailOpen(), texts = repTextsAll(), openTexts = repTextsOpen(), openWaiting = repWaitingOpen();
    var ready = mail.filter(repRunnable);
    el.appendChild(h('p', { class: 'lede', id: 'replies-lede', text: repLede(mail.length, openTexts.length, openWaiting.length) }));

    if (!listHidden && (obxBusy() || obx.items.length)) el.appendChild(obxEl());
    el.appendChild(repPrepareEl(ready));

    el.appendChild(repSection('mail', 'Needs', 'you', mail.length, mail.length ? h('div', { class: 'items rep-list', id: 'reply-list' }, mail.map(repMailRow)) : emptyEl('No mail is waiting on you. Well done.')));
    el.appendChild(repSection('texts', 'Texts', '', openTexts.length, openTexts.length ? h('div', { class: 'items rep-list', id: 'text-list' }, openTexts.map(repTextRow))
      : h('p', { class: 'muted small rep-none', text: texts.length ? 'Every text is done.' : 'No texts right now. They show up here when your iPhone forwards them.' })));
    el.appendChild(repSection('waiting', 'Waiting', 'on others', openWaiting.length, openWaiting.length ? h('div', { class: 'items rep-list', id: 'waiting-list' }, openWaiting.map(repWaitingRow))
      : h('p', { class: 'muted small rep-none', text: 'Nobody owes you an answer right now.' })));
    var aside = repSetAside();
    if (aside.length) el.appendChild(repAsideEl(aside));
    if (!listHidden && !obxBusy() && !obx.items.length) el.appendChild(obxEl());
  }
  function repLede(m, t, w) {
    var bits = [];
    bits.push(m ? numWord(m) + ' ' + plural(m, 'email needs', 'emails need') + ' you' : 'No email needs you');
    if (t) bits.push(numWord(t).toLowerCase() + ' ' + plural(t, 'text', 'texts'));
    if (w) bits.push(numWord(w).toLowerCase() + ' ' + plural(w, 'person', 'people') + ' to nudge');
    return bits.length === 1 ? bits[0] + '.' : bits.slice(0, -1).join(', ') + ' and ' + bits[bits.length - 1] + '.';
  }
  function repSection(id, serif, caps, n, body) {
    return h('section', { class: 'sect rep-sect', id: 'rep-' + id, 'aria-labelledby': 'h-rep-' + id },
      h('div', { class: 'sect-h' }, h('h2', { class: 'duo', id: 'h-rep-' + id }, duo(serif, caps)), h('span', { class: 'count', text: n ? numWord(n) : 'None' })),
      body);
  }
  /* "Prepare my replies", its progress, what came back, and the way into the reply run. */
  function repPrepareEl(ready) {
    var box = h('section', { class: 'rep-prep', id: 'rep-prep', 'aria-label': 'Prepare my replies' });
    var cands = repCandidates();
    if (rep.op) {
      box.appendChild(h('div', { class: 'progbox', id: 'prepprog' }, progressEl('prepare', rep.op, function () { if (rep.op) rep.op.ctrl.abort(); }, 'Stop')));
      box.appendChild(h('p', { class: 'muted small rep-honest', text: 'This is one engine run for all ' + numWord(rep.op.n).toLowerCase() + '. They arrive together when it finishes. Nothing is sent.' }));
      return box;
    }
    if (rep.error) box.appendChild(errorBox(rep.error, repPrepare, 'Try again'));
    if (rep.result) {
      var r = rep.result;
      box.appendChild(h('div', { class: 'callout plain', id: 'prepresult', role: 'status' }, icon('info'), h('div', { class: 'body' },
        h('div', { text: repResultLine(r) }),
        r.noDrafting ? h('div', { class: 'small', text: r.noDrafting }) : null,
        r.problems.length ? h('ul', null, r.problems.map(function (p) { return h('li', { text: (p.who ? p.who + ': ' : '') + p.error }); })) : null)));
    }
    if (ready.length) {
      box.appendChild(h('div', { class: 'btnrow rep-go' },
        h('button', { type: 'button', class: 'btn primary', id: 'run-start', onclick: function () { repStartRun(); } }, icon('reply-skip', 'sm'), 'Start the reply run'),
        h('span', { class: 'muted small', text: numWord(ready.length) + ' ' + plural(ready.length, 'reply', 'replies') + ' ready, one at a time.' })));
    }
    if (cands.length) {
      box.appendChild(h('button', { type: 'button', class: 'btn' + (ready.length ? '' : ' primary') + ' block', id: 'replies-prepare', onclick: repPrepare }, icon('pen', 'sm'),
        'Prepare my replies'));
      box.appendChild(h('p', { class: 'muted small rep-honest', id: 'prepnote', text: 'One engine run opens the top ' + (cands.length === 1 ? 'conversation' : numWord(cands.length).toLowerCase() + ' conversations') +
        ' and drafts a reply to each in your voice. It usually takes a minute or two. Nothing is sent without you.' }));
    } else if (!ready.length && repMailOpen().length) {
      box.appendChild(h('p', { class: 'muted small rep-honest', text: 'Everything here has been prepared or opened. Open one to finish it.' }));
    }
    return box;
  }
  function repMailRow(it) {
    var st = repStateOf(it.key, it.received_at);
    var c = convs.get(it.key);
    var row = h('div', { class: 'reply-item', 'data-thread-id': it.thread_id, 'data-state': st[0] });
    row.appendChild(h('button', { type: 'button', class: 'item', 'data-key': it.key, onclick: function () { repConv(it); openConv(it.account_key, it.thread_id, repPreview(it)); } },
      h('span', { class: 'toprow' }, accountTag(it.account_key, it.account), h('span', { class: 'when', text: relTime(it.received_at) })),
      h('span', { class: 'who', text: it.sender }),
      h('span', { class: 'subj', text: it.subject || '(no subject)' }),
      isHidden(it.summary) ? privNote(it.summary) : it.summary ? h('span', { class: 'sum', text: it.summary }) : null,
      h('span', { class: 'foot' },
        h('span', { class: 'rep-state', 'data-state': st[0] }, h('span', { class: 'mk', 'aria-hidden': 'true' }), h('span', { text: st[1] })),
        c && c.status === 'error' && c.itemError && c.error ? h('span', { class: 'rep-why', text: c.error.message }) : null,
        h('span', { class: 'open', 'aria-hidden': 'true', text: 'Open →' }))));
    row.appendChild(repMarkRow(it.key, it.subject || it.sender));
    return row;
  }
  /* Done / Later under a row: quiet text buttons; Later opens its two choices in place. */
  function repMarkRow(key, what) {
    var acts = h('div', { class: 'rep-acts' });
    if (rep.laterOpen === key) {
      acts.appendChild(h('span', { class: 'lbl rep-later-q', text: 'Later' }));
      repLaterChoices().forEach(function (ch) {
        acts.appendChild(h('button', { type: 'button', class: 'btn quiet', 'data-later': ch.id, onclick: function () {
          repSetMark(key, { later: ch.until, at: Date.now() }); rep.laterOpen = ''; announce('Set aside ' + ch.says + '.'); repChanged();
        } }, ch.label));
      });
      acts.appendChild(h('button', { type: 'button', class: 'btn quiet rep-cancel', onclick: function () { rep.laterOpen = ''; repChanged(); } }, 'Cancel'));
      return acts;
    }
    acts.appendChild(h('button', { type: 'button', class: 'btn quiet rep-done', 'aria-label': 'Done, no reply needed: ' + what, onclick: function () {
      repSetMark(key, { done: Date.now() }); announce('Marked done. No reply needed.'); repChanged();
    } }, icon('check', 'sm'), 'Done, no reply needed'));
    acts.appendChild(h('button', { type: 'button', class: 'btn quiet rep-later', 'aria-label': 'Later: ' + what, onclick: function () { rep.laterOpen = key; repChanged(); } }, icon('reply-later', 'sm'), 'Later'));
    return acts;
  }
  function repTextRow(x) {
    var id = str(x.id);
    var who = str(x.from_name) || repHandleWords(str(x.handle)) || 'Unknown sender';
    var t = repTexts.get(id);
    var st = t && t.text.trim() ? (t.edited ? 'Edited' : 'Reply ready') : t && t.op ? 'Drafting' : '';
    return h('div', { class: 'text-item', 'data-text-id': id },
      h('button', { type: 'button', class: 'item', 'data-key': 'text:' + id, onclick: function () { repOpenText(id); } },
        h('span', { class: 'toprow' }, h('span', { class: 'tag' }, icon('reply-sms', 'sm'), h('span', { class: 't', text: 'Text' })), h('span', { class: 'when', text: relTime(x.received_at) })),
        h('span', { class: 'who', text: who }),
        isHidden(str(x.preview)) ? privNote(str(x.preview)) : h('span', { class: 'sum rep-text-prev', text: str(x.preview) }),
        h('span', { class: 'foot' }, st ? h('span', { class: 'rep-state', 'data-state': 'ready' }, h('span', { class: 'mk', 'aria-hidden': 'true' }), h('span', { text: st })) : null,
          h('span', { class: 'open', 'aria-hidden': 'true', text: 'Open →' }))));
  }
  function repHandleWords(hd) {
    var m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(hd);
    return m ? '(' + m[1] + ') ' + m[2] + '-' + m[3] : hd;
  }
  function repWaitingRow(w) {
    var ak = str(w.account_key), tid = str(w.thread_id), key = convKeyOf(ak, tid);
    var days = typeof w.days === 'number' ? w.days : 0;
    var who = str(w.to_name) || str(w.to_email) || 'Someone';
    return h('div', { class: 'waiting-item', 'data-thread-id': tid },
      h('button', { type: 'button', class: 'item', 'data-key': key, onclick: function () {
        openConv(ak, tid, { subject: str(w.subject), sender: who, sender_email: str(w.to_email), text: str(w.preview), account: str(w.account) });
      } },
        h('span', { class: 'toprow' }, accountTag(ak, str(w.account)), h('span', { class: 'when', text: days ? days + ' ' + plural(days, 'day', 'days') + ' waiting' : '' })),
        h('span', { class: 'who', text: who }),
        h('span', { class: 'subj', text: str(w.subject) || '(no subject)' }),
        isHidden(str(w.preview)) ? privNote(str(w.preview)) : h('span', { class: 'sum', text: 'You asked: ' + str(w.preview) }),
        h('span', { class: 'foot' }, h('span', { class: 'rep-state', 'data-state': 'waiting' }, h('span', { class: 'mk', 'aria-hidden': 'true' }), h('span', { text: 'Waiting on them' })),
          h('span', { class: 'open', 'aria-hidden': 'true', text: 'Nudge →' }))),
      repMarkRow(key, str(w.subject) || who));
  }
  /* Done and later items, with a way to bring each one back. */
  function repSetAside() {
    var out = [];
    repMailAll().forEach(function (it) {
      var m = repMark(it.key, it.received_at), st = repStateOf(it.key, it.received_at)[0];
      if (st === 'sent') m = { sent: true }; else if (!m && st === 'replied') m = { replied: true };
      if (m) out.push({ key: it.key, title: it.subject || it.sender, mark: m });
    });
    repWaitingAll().forEach(function (w) {
      var k = repWaitingKey(w), m = repMark(k, str(w.asked_at));
      if (repStateOf(k)[0] === 'sent') m = { sent: true, nudge: true };
      if (m) out.push({ key: k, title: str(w.subject) || str(w.to_name), mark: m });
    });
    repTextsAll().forEach(function (x) { var k = 'text:' + str(x.id), m = repMark(k); if (m) out.push({ key: k, title: 'Text from ' + (str(x.from_name) || repHandleWords(str(x.handle))), mark: m }); });
    return out;
  }
  function repAsideEl(aside) {
    var box = h('section', { class: 'sect rep-aside', id: 'rep-aside' });
    var n = aside.length;
    box.appendChild(h('button', { type: 'button', class: 'btn quiet', id: 'rep-aside-toggle', 'aria-expanded': rep.showSet ? 'true' : 'false', onclick: function () { rep.showSet = !rep.showSet; repChanged(); } },
      (rep.showSet ? 'Hide' : 'Show') + ' the ' + numWord(n).toLowerCase() + ' answered, done or set aside'));
    if (!rep.showSet) return box;
    box.appendChild(h('ul', { class: 'rep-aside-list' }, aside.map(function (a) {
      var fixed = a.mark.sent || a.mark.replied;   /* a reply that went out, or one he had already written, is not his to bring back */
      var when = a.mark.sent ? (a.mark.nudge ? 'Nudge sent' : 'Reply sent') : a.mark.replied ? 'You had already replied'
        : a.mark.later ? 'Later, until ' + (isoDay(new Date(a.mark.later), tz()) === isoDay(new Date(), tz()) ? '' : fmt(new Date(a.mark.later), { weekday: 'long' }) + ' ') + fmtTime(new Date(a.mark.later)) : 'Done, no reply needed';
      return h('li', { 'data-key': a.key, 'data-why': a.mark.sent ? 'sent' : a.mark.replied ? 'replied' : a.mark.later ? 'later' : 'done' },
        h('div', { class: 'rep-aside-t' }, h('span', { class: 'ttl', text: a.title }), h('span', { class: 'muted small', text: when })),
        fixed ? null : h('button', { type: 'button', class: 'btn quiet', onclick: function () { repSetMark(a.key, null); announce('Back in the queue.'); repChanged(); } }, 'Bring it back'));
    })));
    return box;
  }
  /* The right pane on wide screens when nothing is open. */
  function repDetail(el) {
    el.appendChild(h('div', { class: 'placeholder' }, contoursEl(), h('h2', { class: 'duo' }, duo('Pick', 'a reply')),
      h('p', { text: 'Open anything on the left. Prepared replies open with the draft ready, and the reply run steps through them one at a time.' })));
  }
