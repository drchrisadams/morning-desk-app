  /* ---------------------------- Outbox ---------------------------- */
  /*
    Replies he confirmed one by one on the confirmation sheet (in the reply run), sent ONE AT A TIME in order
    (CONTRACT.md: a second send waits for the first one's result). Rules that are not negotiable:
    - only confirmed replies ever enter it, and never two for one conversation;
    - nothing is retried by itself: a reply that was not sent stays "not sent" with the engine's sentence;
    - an item not started within 10 minutes of his confirmation, or left over from before a reload, does not start
      by itself: it asks him to confirm it again (the same sheet);
    - "unknown" (no result ever came) stops the outbox until he has checked that conversation;
    - he can take out a reply that is still waiting (its text goes back to the conversation).
    Kept on this device (his own words, like his unsent drafts) so a reload cannot lose or silently send them.
    Item states: waiting, sending, sent, not-sent, unknown, confirm (asks to be confirmed again).
  */
  var OBX_STORE = 'outbox';
  var OBX_STALE_MS = 10 * 60 * 1000;
  store.forgetOnSignOut(OBX_STORE);
  var obx = { items: [], active: null, stopped: false, seq: 0 };
  (function obxLoad() {
    arr(store.get(OBX_STORE)).forEach(function (it) {
      if (!obj(it) || !str(it.key) || (!str(it.body) && it.state !== 'sent' && it.state !== 'not-sent')) return;
      if (it.state === 'sent' && Date.now() - (it.sentAt || 0) > 12 * 3600000) return;
      /* Nothing left over from before a reload starts by itself. One that was on its way out is not known. */
      if (it.state === 'waiting' || it.state === 'confirm') { it.state = 'confirm'; it.why = 'reload'; }
      else if (it.state === 'sending') it.state = 'unknown';
      obx.items.push(it);
    });
    obx.stopped = obx.items.some(function (it) { return it.state === 'unknown'; });
  })();
  function obxSave() {
    store.set(OBX_STORE, obx.items.slice(-30).map(function (it) {
      /* Once a reply has gone out (or was refused and its text is back in the conversation) its words are not kept here. */
      return { id: it.id, key: it.key, account_key: it.account_key, thread_id: it.thread_id, who: it.who, subject: it.subject, body: it.state === 'sent' || it.state === 'not-sent' ? '' : it.body,
        replyAll: it.replyAll, to: it.to, cc: it.cc, followUp: it.followUp, confirmedAt: it.confirmedAt, state: it.state, why: it.why || '',
        error: it.error || '', sentAt: it.sentAt || 0, sentTo: it.sentTo || [] };
    }));
  }
  var OBX_ACTIVE = { waiting: 1, sending: 1, confirm: 1, unknown: 1 };
  /* The item still holding a conversation (waiting, sending, to confirm again, or not known). At most one. */
  function obxFor(key) {
    for (var i = 0; i < obx.items.length; i++) if (obx.items[i].key === key && OBX_ACTIVE[obx.items[i].state]) return obx.items[i];
    return null;
  }
  function obxLatest(key) {
    for (var i = obx.items.length - 1; i >= 0; i--) if (obx.items[i].key === key) return obx.items[i];
    return null;
  }
  function obxAhead() { return obx.items.filter(function (it) { return it.state === 'waiting' || it.state === 'sending'; }).length; }
  function obxBusy() { return obx.items.some(function (it) { return OBX_ACTIVE[it.state]; }); }

  /* Called only by the confirmation sheet's "Send now" (62-send.js). Returns false when the conversation already
     has a reply waiting, on its way or not known: never two for one conversation. */
  function obxAdd(c, body, shown, followUp) {
    if (!str(body).trim() || obxFor(c.key) || c.sendState === 'sending' || c.sendState === 'unknown' || sendsInFlight.has(c.key) || pendingSends()[c.key]) {
      announce('That conversation already has a reply on its way, so this one was not added.');
      return false;
    }
    obx.items = obx.items.filter(function (it) { return it.key !== c.key; });
    var p = c.preview || {};
    var it = {
      id: 'o' + Date.now().toString(36) + (obx.seq++), key: c.key, account_key: c.account_key, thread_id: c.thread_id,
      who: obxWho(c) || str(p.sender), subject: replySubject(c), body: body, replyAll: !!c.replyAll,
      to: arr(shown && shown.to).slice(), cc: arr(shown && shown.cc).slice(), followUp: !!followUp,
      confirmedAt: Date.now(), state: 'waiting', why: '', error: ''
    };
    obx.items.push(it);
    /* His text stays safe in the conversation too, until the engine confirms it went out. */
    c.text = body; c.edited = true; c.offer = null; c.editing = false; clearTimeout(saveTimer); saveDraft(c);
    obxSave();
    announce('In the outbox. ' + (obxAhead() > 1 ? 'It goes out after the replies ahead of it.' : 'Sending it now.'));
    obxPump();
    obxChanged();
    return true;
  }
  function obxWho(c) {
    var ms = arr(c.thread && c.thread.messages);
    for (var i = ms.length - 1; i >= 0; i--) if (ms[i] && !ms[i].is_owner) return str(ms[i].from_name) || str(ms[i].from_email);
    return '';
  }
  /* Starts the next waiting reply when nothing is on its way out. Never more than one at a time. */
  function obxPump() {
    if (obx.active || obx.stopped || !configured()) return;
    if (sendBusy()) return;   /* a reply sent from a conversation is out; we are called again when it has answered */
    var now = Date.now(), changed = false;
    for (var i = 0; i < obx.items.length; i++) {
      var it = obx.items[i];
      if (it.state !== 'waiting') continue;
      if (now - it.confirmedAt > OBX_STALE_MS) { it.state = 'confirm'; it.why = 'late'; changed = true; continue; }
      obxStart(it);
      return;
    }
    if (changed) { obxSave(); obxChanged(); }
  }
  /* What storage says about an item now. Another window of the app shares the stored outbox: if this very reply
     has gone out from there, it is not sent again from here. */
  function obxStoredState(id) {
    var hit = arr(store.get(OBX_STORE)).filter(function (x) { return obj(x) && x.id === id; })[0];
    return hit || null;
  }
  function obxAdoptSent(it) {
    var st = obxStoredState(it.id);
    if (!st || st.state !== 'sent') return false;
    it.state = 'sent'; it.sentAt = st.sentAt || Date.now(); it.sentTo = arr(st.sentTo);
    return true;
  }
  function obxStart(it) {
    if (obxAdoptSent(it)) { obxSave(); obxChanged(); obxPump(); return; }
    var c = convs.get(it.key);
    if (!c) { c = newConv(it.account_key, it.thread_id); convs.set(it.key, c); }
    if (c.sendState === 'sent') { c.sendState = 'idle'; c.sent = null; }
    if (c.sendState !== 'idle' || sendsInFlight.has(c.key)) {
      it.state = 'not-sent'; it.error = 'This conversation already had a reply on its way, so this one was held back.';
      obxSave(); obxChanged(); return;
    }
    c.replyAll = !!it.replyAll;
    obx.active = it; it.state = 'sending'; it.startedAt = Date.now();
    obxSave();
    var p = doSend(c, it.body, { to: it.to, cc: it.cc }, { followUp: it.followUp, fromOutbox: true });
    obxChanged();
    p.then(function (out) {
      obx.active = null;
      if (out.state === 'sent') {
        var s = out.sent || {};
        it.state = 'sent'; it.sentAt = (parseDate(s.sent_at) || new Date()).getTime(); it.sentTo = arr(s.to).map(str).concat(arr(s.cc).map(str));
      } else if (out.state === 'unknown') {
        it.state = 'unknown'; obx.stopped = true;
        announce('The outbox stopped. I could not confirm whether the reply to ' + (it.who || 'that conversation') + ' was sent. Check that conversation before anything else is sent.');
      } else if (out.busy) {
        it.state = 'waiting';   /* it never went out (another send was on its way); it keeps its place */
      } else {
        it.state = 'not-sent'; it.error = str(out.error) || 'It was not sent.';
        if (out.already) it.error = str(out.error);
      }
      obxSave();
      obxChanged();
      obxPump();
    });
  }
  /* The conversation's own "I checked" (or "Check again") settles the item that was not known; sending goes on. */
  function obxResolved(key, outcome, note) {
    var hit = false;
    obx.items.forEach(function (it) {
      if (it.key !== key || it.state !== 'unknown') return;
      hit = true;
      it.state = outcome === 'sent' ? 'sent' : 'not-sent';
      if (outcome === 'sent') it.sentAt = Date.now(); else it.error = str(note) || 'It was not sent.';
    });
    if (!hit) return;
    obx.stopped = obx.items.some(function (it) { return it.state === 'unknown'; });
    obxSave(); obxChanged(); obxPump();
  }
  /* Take a waiting (or to-confirm) reply out. Its text goes back to the conversation as his unsent reply. */
  function obxRemove(it) {
    if (it.state !== 'waiting' && it.state !== 'confirm') return;
    obx.items = obx.items.filter(function (x) { return x !== it; });
    var c = convs.get(it.key);
    if (!c) { c = newConv(it.account_key, it.thread_id); convs.set(it.key, c); }
    c.text = it.body; c.edited = true; c.editing = true; c.followUp = !!it.followUp; saveDraft(c);
    obxSave();
    announce('Taken out of the outbox. Your text is kept in the conversation.');
    obxChanged();
    paintConv(c);
  }
  /* A finished item leaves the list. */
  function obxClearFinished() {
    obx.items = obx.items.filter(function (it) { return OBX_ACTIVE[it.state]; });
    obxSave(); obxChanged();
  }
  /* "Confirm again": the same sheet, with what will be sent; "Send now" puts it back in line with a fresh time. */
  function obxReconfirm(it) {
    if (it.state !== 'confirm') return;
    var info = accountInfo(it.account_key);
    sendSheet({
      from: info.label && info.address ? info.label + ' (' + info.address + ')' : (info.address || info.label || 'This account'),
      to: it.to, cc: it.cc, subject: it.subject, body: it.body, second: !!it.followUp, outbox: true,
      onConfirm: function () {
        if (it.state !== 'confirm') return;
        if (obxAdoptSent(it)) { obxSave(); obxChanged(); announce('That reply has already gone out, so it was not sent again.'); return; }
        var c = convs.get(it.key);
        if ((c && (c.sendState === 'sending' || c.sendState === 'unknown')) || pendingSends()[it.key]) { announce('That conversation has a reply that is not confirmed yet, so this one stays here.'); return; }
        it.state = 'waiting'; it.why = ''; it.confirmedAt = Date.now();
        obxSave(); announce('Confirmed again. It goes out in turn.');
        obxPump(); obxChanged();
      }
    });
  }
  function obxResolveUnknown(it, wasSent) {
    var c = convs.get(it.key);
    if (!c) { c = newConv(it.account_key, it.thread_id); convs.set(it.key, c); }
    if (!wasSent && !str(c.text).trim()) { c.text = it.body; c.edited = true; saveDraft(c); }
    convResolveUnknown(c, wasSent);
  }
  onEngineChange(function () { if (!obx.active) obxPump(); });

  var OBX_LABEL = { waiting: 'Waiting', sending: 'Sending now', sent: 'Sent', 'not-sent': 'Not sent', unknown: 'Not confirmed', confirm: 'Confirm again' };
  function obxSentence(it) {
    if (it.state === 'waiting') return 'This reply is in the outbox, waiting its turn. Replies go out one at a time.';
    if (it.state === 'sending') return 'This reply is going out from the outbox now.';
    if (it.state === 'confirm') return it.why === 'reload' ? 'This reply was in the outbox before the app was reopened. It will not go out until you confirm it again.' : 'This reply waited more than ten minutes after you confirmed it, so it will not go out until you confirm it again.';
    if (it.state === 'unknown') return 'I could not confirm whether this reply from the outbox was sent. Check the conversation before anything else is sent.';
    return '';
  }
  function obxDetail(it) {
    if (it.state === 'sent') return 'Sent' + (it.sentAt ? ' at ' + fmtTime(new Date(it.sentAt)) : '') + (arr(it.sentTo).length ? ' to ' + it.sentTo.join(', ') : '') + '.';
    if (it.state === 'not-sent') return 'Not sent. ' + str(it.error) + (/kept/.test(str(it.error)) ? '' : ' Your text is kept in the conversation.');
    if (it.state === 'waiting') return 'Confirmed at ' + fmtTime(new Date(it.confirmedAt)) + '. Waiting its turn.';
    return obxSentence(it);
  }
  /* The outbox, as shown on the Replies tab and at the end of the reply run. */
  function obxEl() {
    var box = h('section', { class: 'sect outbox', id: 'outbox', 'aria-labelledby': 'h-outbox' });
    var active = obx.items.filter(function (it) { return OBX_ACTIVE[it.state]; }).length;
    box.appendChild(h('div', { class: 'sect-h' }, h('h2', { class: 'duo', id: 'h-outbox' }, duo('The', 'outbox')),
      h('span', { class: 'count', text: active ? numWord(active) + ' to go' : 'Nothing waiting' })));
    box.appendChild(h('p', { class: 'obx-line' + (obx.stopped ? ' stopped' : ''), id: 'obx-line', role: 'status', text: obxLine() }));
    var list = h('div', { class: 'obx-list' });
    obx.items.forEach(function (it) {
      var acts = h('div', { class: 'obx-acts' });
      function act(label, fn, cls) { acts.appendChild(h('button', { type: 'button', class: 'btn quiet' + (cls ? ' ' + cls : ''), onclick: fn }, label)); }
      var open = function () { openConv(it.account_key, it.thread_id, { subject: it.subject.replace(/^re:\s*/i, ''), sender: it.who }); };
      if (it.state === 'waiting') act('Take it out', function () { obxRemove(it); }, 'obx-remove');
      if (it.state === 'confirm') { act('Confirm again', function () { obxReconfirm(it); }, 'obx-confirm'); act('Take it out', function () { obxRemove(it); }, 'obx-remove'); }
      if (it.state === 'unknown') {
        act('Open the conversation', open, 'obx-open');
        act('I checked. It was not sent.', function () { obxResolveUnknown(it, false); }, 'obx-notsent');
        act('I checked. It went out.', function () { obxResolveUnknown(it, true); }, 'obx-wassent');
      }
      if (it.state === 'not-sent') act('Open the conversation', open, 'obx-open');
      list.appendChild(h('div', { class: 'outbox-item', 'data-state': it.state, 'data-thread-id': it.thread_id },
        h('div', { class: 'obx-top' }, h('span', { class: 'obx-state', text: OBX_LABEL[it.state] || it.state }), it.followUp ? h('span', { class: 'obx-flag', text: 'Second reply' }) : null),
        h('div', { class: 'obx-who', text: it.who || 'Reply' }),
        h('div', { class: 'obx-subj', text: it.subject }),
        h('p', { class: 'obx-detail', text: obxDetail(it) }),
        it.state === 'sending' ? h('div', { class: 'obx-going' }, h('span', { class: 'pulse', 'aria-hidden': 'true' }), h('span', { text: 'With the engine. This usually takes 20 to 60 seconds.' })) : null,
        acts.firstChild ? acts : null));
    });
    if (!obx.items.length) list.appendChild(h('p', { class: 'muted small obx-empty', text: 'Replies you confirm in the reply run wait here and go out one at a time.' }));
    box.appendChild(list);
    if (obx.items.some(function (it) { return !OBX_ACTIVE[it.state]; })) {
      box.appendChild(h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'btn quiet', id: 'obx-clear', onclick: obxClearFinished }, 'Clear the finished ones')));
    }
    return box;
  }
  function obxLine() {
    var n = function (s) { return obx.items.filter(function (it) { return it.state === s; }).length; };
    if (obx.stopped) return 'Stopped. One reply could not be confirmed. Check that conversation before anything else is sent.';
    var w = n('waiting'), s = n('sending'), c = n('confirm');
    if (s) return 'Sending one at a time, in order.' + (w ? ' ' + numWord(w) + ' waiting after this one.' : '');
    if (w) return numWord(w) + ' waiting to go out, one at a time.';
    if (c) return numWord(c) + ' ' + plural(c, 'reply needs', 'replies need') + ' your confirmation again before ' + plural(c, 'it goes', 'they go') + ' out.';
    return obx.items.length ? 'Nothing is waiting to go out.' : 'Nothing is waiting to go out.';
  }
  /* A small status wherever he is while the outbox is working (not on the Replies list itself, which shows it). */
  var obxPill = h('div', { class: 'obx-pill-wrap', id: 'outbox-status', hidden: true },
    h('button', { type: 'button', class: 'obx-pill', id: 'outbox-pill', onclick: function () { go('replies'); } }));
  document.body.appendChild(obxPill);
  function obxPaintStatus() {
    var on = obxBusy() && configured();
    var onList = state.tab === 'replies' && (!document.body.classList.contains('has-detail') || wide.matches);
    obxPill.hidden = !on || onList;
    document.body.classList.toggle('obx-on', !obxPill.hidden);
    if (!on) return;
    var w = obx.items.filter(function (it) { return it.state === 'waiting'; }).length;
    var s = obx.items.some(function (it) { return it.state === 'sending'; });
    var cf = obx.items.filter(function (it) { return it.state === 'confirm'; }).length;
    var text = obx.stopped ? 'Outbox stopped: check one reply' : s ? 'Outbox: sending' + (w ? ', ' + w + ' waiting' : '') : w ? 'Outbox: ' + w + ' waiting' : 'Outbox: ' + cf + ' to confirm again';
    var btn = obxPill.firstChild;
    clear(btn).appendChild(icon(obx.stopped ? 'warn' : 'reply-outbox', 'sm'));
    btn.appendChild(h('span', { text: text }));
    btn.classList.toggle('stopped', !!obx.stopped);
    btn.setAttribute('aria-label', text + '. Open the outbox.');
  }
  function obxChanged() {
    obxPaintStatus();
    repChanged();
    if (document.body.classList.contains('has-detail') && /^#\/replies\/run$/.test(location.hash || '') && repRun && repRun.i >= repRun.keys.length) renderConv();
    MD.emit('outbox', { busy: obxBusy(), stopped: obx.stopped });
  }
  /* Signing out: nothing waits here any more (the stored copy is erased with the other sign-out keys). */
  MD.on('signout', function () { obx.items = []; obx.active = null; obx.stopped = false; obxPaintStatus(); });
  MD.on('route', obxPaintStatus);
  MD.on('start', function () { obxPaintStatus(); });
  MD.replies.outbox = {
    list: function () { return obx.items.map(function (it) { return { id: it.id, key: it.key, thread_id: it.thread_id, state: it.state, followUp: !!it.followUp, error: it.error || '' }; }); },
    stopped: function () { return obx.stopped; }
  };
