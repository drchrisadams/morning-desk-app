  /* ---------------------------- Send ---------------------------- */
  /*
    The confirmation sheet ("One last look": From, To, Cc, Subject, the full text, "Send now" and "Keep editing") is
    the only way to a send, from a conversation, the reply run or the outbox. A second reply to an answered
    conversation says so on the sheet, and only then does the send carry follow_up: true.
    opts.run: the reply run; "Send now" puts the reply in the outbox (66-outbox.js) and opts.onQueued() moves on.
  */
  function openSendSheet(c, opts) {
    opts = opts || {};
    var body = c.text;
    if (!body.trim() || c.sendState !== 'idle' || sendsInFlight.has(c.key) || c.draftOp || obxFor(c.key)) return;
    if (convText(c)) return;   /* a text is answered from Messages; the engine refuses to mail one */
    saveDraft(c);
    var t = c.thread;
    var r = recipients(c);
    var second = !!c.followUp || convAnswered(c);
    var viaOutbox = !!opts.run;
    sendSheet({
      from: str(t.account) && str(t.account_address) ? str(t.account) + ' (' + str(t.account_address) + ')' : (str(t.account_address) || str(t.account) || 'This account'),
      to: r.to, cc: r.cc, subject: replySubject(c), body: body, second: second, outbox: viaOutbox,
      onConfirm: function () {
        /* The addresses passed on are exactly the ones shown on this sheet. */
        if (viaOutbox) {
          if (obxAdd(c, body, r, second) && opts.onQueued) opts.onQueued();
        } else doSend(c, body, r, { followUp: second });
      }
    });
  }
  /* The sheet itself. o: { from, to, cc, subject, body, second, outbox, onConfirm }. onConfirm runs once, after one
     press of "Send now". A sheet for the outbox never turns "Send now" off: the reply waits its turn there. */
  function sendSheet(o) {
    var title = h('h2', { class: 'duo', id: 'sheettitle', tabindex: '-1' }, o.second ? duo('Send', 'a follow-up?') : duo('Send', 'this reply?'));
    var sendNow = h('button', { type: 'button', class: 'btn primary confirm', id: 'sendnow' }, icon('send'), 'Send now');
    var busyNote = h('p', { class: 'busy', id: 'sheetbusy', role: 'status', hidden: true, text: 'Another reply is still on its way out. Send will be ready the moment it is done.' });
    var ahead = o.outbox ? obxAhead() : 0;
    var queueNote = o.outbox ? h('p', { class: 'busy', id: 'sheetqueue', text: obx.stopped
      ? 'It goes into the outbox. The outbox is stopped until you check a reply it could not confirm, so this one will wait.'
      : ahead ? 'It goes into the outbox and is sent after the ' + (ahead === 1 ? 'reply' : numWord(ahead).toLowerCase() + ' replies') + ' ahead of it, one at a time.'
      : 'It goes into the outbox and is sent right away.' }) : null;
    /* An outbox reply that was never confirmed stops every send until he has checked it (66-outbox.js). */
    var stoppedNote = !o.outbox && obx.stopped ? h('p', { class: 'busy', id: 'sheetstopped', role: 'status', text: 'Nothing can be sent right now: a reply in the outbox could not be confirmed. Check that conversation first, from the Replies tab.' }) : null;
    function syncBusy() { if (o.outbox) return; var b = sendBusy() || obx.stopped; busyNote.hidden = !sendBusy() || obx.stopped; sendNow.disabled = b; }
    var done = false;
    /* The press that opened this sheet. A second tap in the same spot within a moment is a double tap on "Send",
       not a decision to send: it is ignored, wherever the two buttons happen to sit on this screen. */
    var opener = { x: lastPress.x, y: lastPress.y, t: lastPress.t, key: lastPress.key };
    sendNow.addEventListener('click', function (ev) {
      if (sendNow.disabled || done) return;
      if (ev && ev.detail !== 0 && !opener.key && Date.now() - opener.t < 700 && Math.abs(ev.clientX - opener.x) < 48 && Math.abs(ev.clientY - opener.y) < 48) return;
      done = true; sendNow.disabled = true;
      closeSheet();
      o.onConfirm();
    });
    var sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sheettitle', id: 'sendsheet' },
      h('p', { class: 'eyebrow', text: 'One last look' }),
      title,
      o.second ? h('p', { class: 'callout second', id: 'sheetsecond', text: 'This will be a second reply to this conversation.' }) : null,
      h('dl', null,
        h('dt', { text: 'From' }), h('dd', { text: o.from }),
        h('dt', { text: 'To' }), h('dd', { id: 'sheetto', text: arr(o.to).join(', ') || 'the sender' }),
        arr(o.cc).length ? [h('dt', { text: 'Cc' }), h('dd', { id: 'sheetcc', text: o.cc.join(', ') })] : null,
        h('dt', { text: 'Subject' }), h('dd', { text: o.subject })),
      h('div', { class: 'bodytext', id: 'sheetbody', tabindex: '0', text: o.body }),
      busyNote, stoppedNote, queueNote,
      h('div', { class: 'btnrow' },
        h('button', { type: 'button', class: 'btn', id: 'keepediting', onclick: closeSheet }, 'Keep editing'),
        sendNow));
    mountSheet(sheet, title);
    sheetCleanup = onEngineChange(syncBusy);
    syncBusy();
  }

  /*
    The only place a send is ever requested. One request per confirmed reply, one in flight per conversation and in
    the whole app. A send is never retried automatically, never waits in line behind another send, and a
    request_id is never reused. `shown` holds the addresses that were on the confirmation sheet; the engine refuses
    the send if the reply would now go to anyone else. opts.followUp: the sheet said this is a second reply.
    Resolves to { state: 'sent' | 'not-sent' | 'unknown' | 'skipped', error, busy, already }; never rejects.
  */
  var RECIPIENTS_CHANGED = /^Someone new wrote in this conversation|recipients? (have |has )?changed/i; /* CONTRACT.md, "The send guard" */
  var ALREADY_REPLIED_SENTENCE = 'You already replied to this conversation. Open it to see your reply before sending another.'; /* the engine's own words (CONTRACT-1.2 s.12) */
  function doSend(c, body, shown, opts) {
    opts = opts || {};
    if (sendsInFlight.has(c.key) || c.sendState !== 'idle') return Promise.resolve({ state: 'skipped' });
    if (sendBusy() || (obx.stopped && !opts.fromOutbox)) {
      c.sendError = new AppError('busy', sendBusy() ? SEND_BUSY : 'Nothing was sent: a reply in the outbox could not be confirmed. Check that conversation first.', { dispatched: false });
      paintConv(c);
      return Promise.resolve({ state: 'not-sent', error: c.sendError.message, busy: true });
    }
    /* Another window of this app on this device (storage is shared, memory is not): a reply to this conversation
       is on its way out from there, or went out from there after this window last read the conversation. Nothing
       is sent from here. The first shows as "not confirmed" (Check again reads that window's result); the second
       is the already-replied path: the conversation is read again so his reply is in front of him. */
    var away = pendingSends()[c.key];
    if (away && str(away.request_id)) {
      c.sendState = 'unknown'; c.pendingId = str(away.request_id); c.checkNote = null; c.sendError = null;
      announce('A reply to this conversation is already on its way from another window. Nothing was sent from here.');
      paintConv(c);
      return Promise.resolve({ state: 'unknown' });
    }
    var mk = repMarks()[c.key];
    if (!opts.followUp && mk && mk.sent && mk.done > Math.max(c.loadedAt || 0, c.knownSentAt || 0)) {
      var e0 = new AppError('engine', ALREADY_REPLIED_SENTENCE, { dispatched: false });
      e0.already = true; e0.reloaded = true;
      c.sendError = e0; c.followUp = false; c.editing = false;
      loadThread(c);
      paintConv(c);
      return Promise.resolve({ state: 'not-sent', error: e0.message, already: true });
    }
    sendsInFlight.add(c.key);
    var requestId = newRequestId();
    c.sendState = 'sending'; c.sendStarted = Date.now(); c.sendError = null; c.draftError = null; c.checkNote = null; c.pendingId = requestId;
    /* His text stays on this device until the engine confirms it went out. */
    c.text = body; c.edited = true; c.offer = null; clearTimeout(saveTimer); saveDraft(c);
    setPending(c.key, { request_id: requestId, at: Date.now() });
    paintConv(c);
    var payload = { account_key: c.account_key, thread_id: c.thread_id, body: body, reply_all: !!c.replyAll, confirm: 'SEND' };
    if (shown && arr(shown.to).length) { payload.expect_to = shown.to.slice(); payload.expect_cc = arr(shown.cc).slice(); }
    if (opts.followUp) payload.follow_up = true;
    return runAction('send', payload, { requestId: requestId }).then(function (res) {
      sendSucceeded(c, res, body);
      return { state: 'sent', sent: c.sent };
    }, function (e) {
      e = asAppError(e);
      if (e.kind === 'engine' || e.dispatched === false) {
        /* The engine said no, or GitHub refused the request outright: nothing was sent. */
        setPending(c.key, null);
        c.sendState = 'idle'; c.sendError = e; c.pendingId = null;
        if (e.kind === 'engine' && ALREADY_REPLIED_RE.test(e.message)) {
          /* He answered from Gmail or another device meanwhile. Show him the conversation as it is now; his text stays. */
          e.already = true; e.reloaded = true; c.followUp = false; c.editing = false;
          loadThread(c);
        } else if (e.kind === 'engine' && RECIPIENTS_CHANGED.test(e.message)) {
          /* Someone wrote in between. Fetch the conversation again so the addresses on screen are current. */
          e.reloaded = true; c.draftMeta = null;
          loadThread(c);
        }
        return { state: 'not-sent', error: e.message, already: !!e.already };
      }
      c.sendState = 'unknown';
      announce('I could not confirm whether this was sent. Check the conversation in Gmail before trying again.');
      return { state: 'unknown' };
    }).then(function (out) {
      sendsInFlight.delete(c.key);
      paintConv(c);
      repChanged();
      return out;
    });
  }
  function sendSucceeded(c, res, body) {
    var sent = (res && res.sent && typeof res.sent === 'object') ? res.sent : {};
    setPending(c.key, null);
    c.sendState = 'sent'; c.sent = sent; c.pendingId = null; c.checkNote = null;
    if (c.thread) {
      var r = recipients(c);
      c.thread.messages = arr(c.thread.messages).concat([{
        id: str(sent.message_id), from_name: 'You', from_email: '', is_owner: true,
        to: arr(sent.to).length ? sent.to : r.to, cc: arr(sent.cc).length ? sent.cc : r.cc,
        date: str(sent.sent_at) || new Date().toISOString(), body_text: body
      }]);
      c.thread.answered = true; c.thread.answered_at = str(sent.sent_at) || new Date().toISOString();
    }
    c.text = ''; c.undo = []; c.draftMeta = null; c.restored = false; c.edited = false; c.fromDraft = false; c.editing = false; c.followUp = false; c.offer = null;
    clearTimeout(saveTimer);
    saveDraft(c);
    repSent(c.key); c.knownSentAt = Date.now();
    announce('Sent.');
  }
  /* Reads the result of the earlier send again. This only looks; it never asks the engine to send. */
  function checkPending(c) {
    if (c.checkOp || !c.pendingId) return;
    c.checkOp = true; c.checkNote = null;
    paintConv(c);
    readResult(c.pendingId).then(function (data) {
      c.checkOp = null;
      if (!data) { c.checkNote = 'Still no word from the engine. Please look in Gmail to be sure.'; return; }
      if (data.status === 'ok') { sendSucceeded(c, data, c.text); obxResolved(c.key, 'sent'); return; }
      setPending(c.key, null);
      c.sendState = 'idle'; c.pendingId = null;
      c.sendError = new AppError('engine', str(data.error).trim().slice(0, 400) || 'The engine reported a problem.');
      obxResolved(c.key, 'not-sent', c.sendError.message);
    }, function (e) {
      c.checkOp = null;
      c.checkNote = asAppError(e).message;
    }).then(function () { paintConv(c); repChanged(); });
  }
  /* He looked in Gmail after an unconfirmed send. Not sent: his text is back and sending is open again. Sent: done. */
  function convResolveUnknown(c, wasSent) {
    if (c.sendState !== 'unknown' && !pendingSends()[c.key]) { obxResolved(c.key, wasSent ? 'sent' : 'not-sent', wasSent ? '' : 'You checked: it was not sent.'); return; }
    setPending(c.key, null); c.pendingId = null; c.checkNote = null;
    if (wasSent) {
      c.sendState = 'sent'; c.sent = {};
      c.text = ''; c.undo = []; c.draftMeta = null; c.restored = false; c.edited = false; c.fromDraft = false; c.editing = false; c.followUp = false;
      if (c.thread) { c.thread.answered = true; c.thread.answered_at = c.thread.answered_at || ''; }
      clearTimeout(saveTimer); saveDraft(c); repSent(c.key); c.knownSentAt = Date.now();
    } else c.sendState = 'idle';
    obxResolved(c.key, wasSent ? 'sent' : 'not-sent', wasSent ? '' : 'You checked: it was not sent.');
    paintConv(c); repChanged();
  }
