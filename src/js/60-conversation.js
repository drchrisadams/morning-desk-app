  /* ---------------------------- Conversation ---------------------------- */
  /*
    #/c/<account_key>/<thread_id>: the conversation, in the detail pane (on phones it takes the whole screen).
    The owner's standing orders for this screen (CONTRACT-1.2 section 12): opening a conversation sends ONE prepare,
    so the messages and a draft in his voice arrive together; the draft shows by itself with exactly three choices,
    Send, Edit and Delete; an answered conversation shows his reply and no draft (a second reply only through
    "Write a follow-up", which the confirmation sheet names as a second reply); nothing is ever sent without his
    press of "Send now" for that one reply (62-send.js).
  */
  registerRoute({ name: 'conversation', pattern: /^#\/c\/([^/]+)\/(.+)$/, show: function (m, ctx) {
    var ak, tid;
    try { ak = decodeURIComponent(m[1]); tid = decodeURIComponent(m[2]); } catch (e) { ak = ''; tid = ''; }
    if (!ak || !tid) return false;
    var cur = tabDef(state.tab);
    if (cur && cur.single) setTab(DEFAULT_TAB);
    if (!ctx.wasDetail && !wide.matches) listScroll = window.scrollY;
    showConv(ak, tid);
    document.body.classList.add('has-detail');
    paintChrome();
    renderList();
    renderConv();
    if (!wide.matches) window.scrollTo(0, 0);
    var head = $('#detail h1');
    if (head) { try { head.focus({ preventScroll: true }); } catch (e2) { /* ignore */ } }
  } });
  PHASES.conv = ['Opening the conversation', 'The engine is fetching the messages and drafting a reply in your voice. This usually takes 20 to 60 seconds.'];
  /* The engine's own sentences (CONTRACT.md and CONTRACT-1.2 section 12). */
  var ALREADY_REPLIED_RE = /^You already replied to this conversation/;
  var NOT_SET_UP_RE = /^Drafting is not set up/i;
  var NUDGE_INSTRUCTIONS = 'Write a short, kind follow-up that gently asks whether they have had a chance to look at this.';
  var DELETE_UNDO_MS = 7000;
  /* Set when the engine says drafting is not set up: said once, plainly, and he writes his own replies. */
  var convNoDrafting = '';

  function newConv(accountKey, threadId) {
    var key = convKeyOf(accountKey, threadId);
    var saved = (store.get('drafts') || {})[key];
    var has = !!(saved && str(saved.text).trim());
    return {
      key: key, account_key: accountKey, thread_id: threadId, preview: null,
      status: 'new', thread: null, error: null, threadOp: null, itemError: false,
      /* text is what would be sent. edited: his own words (kept on the device); fromDraft: it came from the engine;
         editing: the editor is open; offer: a new draft waiting while his own text is kept (keep mine / use it). */
      text: has ? str(saved.text) : '', replyAll: !!(saved && saved.replyAll), restored: has, edited: has, editing: has,
      followUp: !!(saved && saved.followUp), fromDraft: false, offer: null, deleted: null,
      undo: [], draftOp: null, draftError: null, draftMeta: null,
      sendState: 'idle', sendStarted: 0, sendError: null, sent: null, checkOp: null, checkNote: null
    };
  }
  /* Only his own words are kept on the device (a draft the engine wrote can always be asked for again). */
  function saveDraft(c) {
    var all = store.get('drafts') || {};
    if (c.text.trim() && c.edited) all[c.key] = { text: c.text, replyAll: c.replyAll, followUp: !!c.followUp, at: Date.now() };
    else delete all[c.key];
    var keys = Object.keys(all);
    if (keys.length > 40) {
      keys.sort(function (a, b) { return (all[a].at || 0) - (all[b].at || 0); });
      keys.slice(0, keys.length - 40).forEach(function (k) { delete all[k]; });
    }
    store.set('drafts', all);
  }
  var saveTimer = null;
  function saveDraftSoon(c) { clearTimeout(saveTimer); saveTimer = setTimeout(function () { saveDraft(c); }, 400); }
  function pendingSends() {
    var all = store.get('pending') || {};
    return all && typeof all === 'object' ? all : {};
  }
  function setPending(key, val) {
    var all = pendingSends();
    if (val) all[key] = val; else delete all[key];
    store.set('pending', all);
  }
  function paintConv(c) { if (state.convKey === c.key) renderConv(); }

  function showConv(accountKey, threadId) {
    var key = convKeyOf(accountKey, threadId);
    leaveConv(key);
    var c = convs.get(key);
    if (!c) { c = newConv(accountKey, threadId); convs.set(key, c); }
    state.convKey = key;
    var pend = pendingSends()[key];
    if (pend && c.sendState === 'idle' && !sendsInFlight.has(key)) { c.sendState = 'unknown'; c.pendingId = str(pend.request_id); }
    if (c.status === 'new' || (c.status === 'error' && !c.itemError)) loadConv(c);
  }
  /* Leaving a conversation stops waiting for what only it asked for (a shared "Prepare my replies" run goes on). */
  function leaveConv(nextKey) {
    var prev = state.convKey && state.convKey !== nextKey ? convs.get(state.convKey) : null;
    if (!prev) return;
    if (prev.threadOp && !prev.threadOp.shared) prev.threadOp.ctrl.abort();
    if (prev.draftOp) prev.draftOp.ctrl.abort();
  }
  /* Opening a conversation: ONE prepare, so the messages and a draft in his voice arrive together. */
  function loadConv(c) {
    if (!configured()) { c.status = 'error'; c.error = new AppError('setup', 'This device is not connected yet. Open Settings and add your repository and access token.', { go: 'settings' }); return; }
    if (c.threadOp) return;
    var ctrl = new AbortController();
    var op = { ctrl: ctrl, started: Date.now(), waiting: false, kind: 'conv' };
    c.threadOp = op; c.status = 'loading'; c.error = null; c.itemError = false;
    prepareReplies([{ account_key: c.account_key, thread_id: c.thread_id }], { signal: ctrl.signal, op: op, onChange: function () { paintConv(c); } }).then(function (list) {
      if (c.threadOp !== op) return;
      c.threadOp = null;
      applyPrepared(c, list[0]);
      if (state.convKey === c.key) {
        renderConv();
        announce(c.status !== 'ok' ? 'The conversation could not be opened.' : convAnswered(c) ? 'Conversation loaded. You already replied to it.'
          : c.offer ? 'Conversation loaded. A new draft is ready, and your own text is kept.' : c.fromDraft ? 'Conversation loaded. A draft in your voice is ready.' : 'Conversation loaded.');
      }
      repChanged();
    }, function (e) {
      if (c.threadOp !== op) return;
      c.threadOp = null;
      if (e.kind === 'cancelled') c.status = 'new';
      else { c.status = 'error'; c.error = asAppError(e); }
      paintConv(c);
      repChanged();
    });
  }
  /* One prepared item (MD.replies.prepare) into a conversation: from opening it, or from "Prepare my replies". */
  function applyPrepared(c, p) {
    p = p || {};
    if (p.status !== 'ok' || !obj(p.thread)) {
      c.status = 'error'; c.itemError = true;
      c.error = new AppError('engine', str(p.error).trim().slice(0, 400) || 'The engine could not open this conversation.');
      return;
    }
    c.thread = p.thread; c.status = 'ok'; c.itemError = false; c.error = null; c.loadedAt = Date.now();
    if (!arr(c.thread.reply_all_cc).length) c.replyAll = false;
    if (convAnswered(c)) return;   /* the engine does not draft for an answered conversation */
    var de = str(p.draft_error).trim();
    if (de && NOT_SET_UP_RE.test(de)) convNoDrafting = de.slice(0, 300);
    else if (de && !ALREADY_REPLIED_RE.test(de)) c.draftError = new AppError('engine', de.slice(0, 400));
    if (obj(p.draft) && str(p.draft.text).trim()) { convNoDrafting = ''; takeDraft(c, p.draft, false, true); }
  }
  /* Reads the conversation again with the plain thread action (after the engine refused a send). */
  function loadThread(c) {
    if (!configured() || c.threadOp) return;
    var ctrl = new AbortController();
    var op = { ctrl: ctrl, started: Date.now(), waiting: false, kind: 'thread' };
    c.threadOp = op; c.status = 'loading'; c.error = null;
    runAction('thread', { account_key: c.account_key, thread_id: c.thread_id }, { signal: ctrl.signal, op: op, onChange: function () { paintConv(c); } }).then(function (res) {
      if (c.threadOp !== op) return;
      c.threadOp = null;
      var t = res.thread;
      if (!obj(t)) { c.status = 'error'; c.error = new AppError('badresult', 'The engine finished, but the conversation came back empty. Try again.'); }
      else { c.thread = t; c.status = 'ok'; c.loadedAt = Date.now(); if (!arr(t.reply_all_cc).length) c.replyAll = false; }
      if (state.convKey === c.key) { renderConv(); announce('Conversation loaded.'); }
      repChanged();
    }, function (e) {
      if (c.threadOp !== op) return;
      c.threadOp = null;
      if (e.kind === 'cancelled') c.status = 'new';
      else { c.status = 'error'; c.error = asAppError(e); }
      paintConv(c);
    });
  }
  /* Answered: the newest message is his own (thread.answered from a 1.2 engine; worked out from the messages otherwise). */
  function convAnswered(c) {
    var t = c && c.thread;
    if (!t) return false;
    if (typeof t.answered === 'boolean') return t.answered;
    var ms = arr(t.messages), last = ms[ms.length - 1];
    return !!(last && last.is_owner);
  }
  function convAnsweredAt(c) {
    var t = c.thread || {};
    var d = parseDate(t.answered_at);
    if (d) return d;
    var mine = arr(t.messages).filter(function (m) { return m && m.is_owner; });
    return mine.length ? parseDate(mine[mine.length - 1].date) : null;
  }
  function answeredSentence(d) {
    if (!d) return 'You already replied to this conversation.';
    var old = Date.now() - d.getTime() > 6 * 86400000;
    return 'You replied on ' + fmt(d, old ? { month: 'long', day: 'numeric' } : { weekday: 'long' }) + ' at ' + fmtTime(d) + '.';
  }
  /* A draft from the engine. auto (it came with opening or preparing): his own unsent text is never replaced by it;
     he is offered the choice instead. Asked for (a change chip, a follow-up): it replaces the text, with undo. */
  function takeDraft(c, dr, askedReplyAll, auto) {
    var text = str(dr.text);
    var meta = { subject: str(dr.subject), to: arr(dr.to), cc: arr(dr.cc), voice: dr.voice !== false, replyAll: !!askedReplyAll,
      check: arr(dr.check).map(function (x) { return str(x).slice(0, 300); }).filter(Boolean).slice(0, 10) };
    if (auto && c.edited && c.text.trim()) { c.offer = { text: text, meta: meta }; return; }
    if (!auto && c.text.trim()) { c.undo.push(c.text); if (c.undo.length > 10) c.undo.shift(); }
    var mine = !auto && c.edited;
    c.text = text; c.draftMeta = meta;
    meta.flagged = meta.check.map(function (x) { var f = flaggedText(x); return f && text.toLowerCase().indexOf(f) >= 0 ? f : ''; });
    c.fromDraft = true; c.edited = mine; c.restored = false; c.offer = null; c.deleted = null;
    if (auto) c.editing = false;
    saveDraft(c);
  }
  function deleteDraft(c) {
    if (!c.text.trim() || convLocked(c) || c.draftOp) return;
    if (c.deleted) clearTimeout(c.deleted.timer);
    var keep = { text: c.text, meta: c.draftMeta, fromDraft: c.fromDraft, edited: c.edited, editing: c.editing };
    c.text = ''; c.draftMeta = null; c.fromDraft = false; c.edited = false; c.editing = false; c.restored = false;
    c.deleted = keep;
    keep.timer = setTimeout(function () { if (c.deleted === keep) { c.deleted = null; paintConv(c); repChanged(); } }, DELETE_UNDO_MS);
    clearTimeout(saveTimer); saveDraft(c);
    announce('Draft deleted. You can undo that for a few seconds.');
    paintConv(c); repChanged();
  }
  function undoDelete(c) {
    var k = c.deleted;
    if (!k) return;
    clearTimeout(k.timer); c.deleted = null;
    c.text = k.text; c.draftMeta = k.meta; c.fromDraft = k.fromDraft; c.edited = k.edited; c.editing = k.editing;
    saveDraft(c);
    announce('Draft back.');
    paintConv(c); repChanged();
  }
  /* "Write a follow-up" / "Nudge": a deliberate second reply. It asks for a draft with the plain draft action. */
  function startFollowUp(c, nudge) {
    if (convLocked(c) || c.draftOp) return;
    if (c.sendState === 'sent') { c.sendState = 'idle'; c.sent = null; }
    c.followUp = true; c.sendError = null; c.draftError = null;
    if (c.text.trim() && !nudge) { c.editing = true; c.edited = true; saveDraft(c); paintConv(c); focusReply(); return; }
    c.draftMeta = null;
    requestDraft(c, nudge ? NUDGE_INSTRUCTIONS : '', { review: true });
  }
  /* Puts the caret at the end of the reply once the editor is on screen. If he is already in the box by then, where
     he put the caret (or what he selected) is left alone. */
  function focusReply() { setTimeout(function () { var ta = document.getElementById('reply'); if (ta && document.activeElement !== ta) { try { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) { /* ignore */ } } }, 0); }
  /* A reply that is on its way, unconfirmed, or in the outbox cannot be changed or sent again from here. */
  /* A conversation of texts the phone forwarded (thread.text from a 1.2 engine): answered from Messages, never
     by mail. The engine refuses to send one, so the app offers Messages and Copy instead of Send. */
  function convText(c) { var t = c.thread; return t && obj(t.text) ? t.text : null; }
  function convLocked(c) { return c.sendState === 'sending' || c.sendState === 'unknown' || !!obxFor(c.key); }
  function waitingFor(c) {
    var w = state.brief ? arr(state.brief.waiting) : [];
    for (var i = 0; i < w.length; i++) if (w[i] && w[i].account_key === c.account_key && w[i].thread_id === c.thread_id) return w[i];
    return null;
  }

  function renderConv() {
    /* The reply run and a text use the same detail pane (64-replies-run.js, 64-replies-texts.js). */
    if (document.body.classList.contains('has-detail')) {
      var hsh = location.hash || '';
      if (/^#\/replies\/run$/.test(hsh)) { repRenderRun(clear($('#detail'))); return; }
      if (/^#\/replies\/text\//.test(hsh)) { repRenderText(clear($('#detail'))); return; }
    }
    var d = clear($('#detail'));
    var c = state.convKey ? convs.get(state.convKey) : null;
    if (!c) {
      d.appendChild(h('div', { class: 'placeholder' }, contoursEl(), h('h2', { class: 'duo' }, duo('Pick', 'a conversation')), h('p', { text: 'Choose something on the left and it opens here, ready for a reply.' })));
      return;
    }
    d.appendChild(convHead(c));
    convBody(d, c, {});
  }
  function convHead(c, h1Class) {
    var t = c.thread;
    var p = c.preview || {};
    var subject = (t && str(t.subject)) || str(p.subject) || 'Conversation';
    var info = accountInfo(c.account_key);
    var label = (t && str(t.account)) || str(p.account) || info.label;
    var address = (t && str(t.account_address)) || info.address;
    var url = gmailUrl(address, c.thread_id);
    return h('div', { class: 'conv-h' },
      accountTag(c.account_key, label),
      h('h1', { tabindex: '-1', class: h1Class || null, text: subject }),
      h('div', { class: 'conv-meta' },
        url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', id: 'gmaillink' }, 'Open in Gmail', icon('external', 'sm')) : null));
  }
  /* Everything under the heading: what is already known while it loads, the messages, then the reply. */
  function convBody(d, c, opts) {
    var p = c.preview || {};
    if (c.status === 'loading' || c.status === 'new') {
      if (c.sendError) d.appendChild(sendErrorEl(c));
      if (p.text && !c.thread && !opts.run) {
        d.appendChild(h('div', { class: 'msgs' }, h('article', { class: 'msg' },
          h('div', { class: 'msg-h' }, h('span', { class: 'from', text: str(p.sender) }), h('span', { class: 'date', text: 'From your brief' })),
          isHidden(str(p.text)) ? privNote(str(p.text)) : h('div', { class: 'body', text: str(p.text) }))));
      }
      if (c.threadOp) {
        var shared = !!c.threadOp.shared;
        d.appendChild(h('div', { class: 'progbox', id: 'threadprog' }, progressEl(shared ? 'prepare' : (c.threadOp.kind || 'conv'), c.threadOp, shared ? null : function () { c.threadOp.ctrl.abort(); }, 'Cancel')));
      } else {
        d.appendChild(h('div', { class: 'btnrow sect' }, h('button', { type: 'button', class: 'btn primary', onclick: function () { loadConv(c); paintConv(c); } }, 'Open the full conversation')));
      }
      return;
    }
    if (c.status === 'error') {
      d.appendChild(errorBox(c.error, function () { c.itemError = false; loadConv(c); paintConv(c); repChanged(); }));
      return;
    }
    var t = c.thread;
    var msgs = arr(t.messages);
    if (!opts.run) {
      var list = h('div', { class: 'msgs', id: 'msgs' });
      if (!msgs.length) list.appendChild(emptyEl('There are no messages to show in this conversation.'));
      msgs.forEach(function (m, i) { list.appendChild(messageEl(m, msgs.length <= 2 || i === msgs.length - 1)); });
      d.appendChild(list);
    }
    if (convAnswered(c) && !c.followUp && c.sendState === 'idle' && !obxFor(c.key)) d.appendChild(answeredEl(c, opts));
    else d.appendChild(composerEl(c, opts));
  }
  /* previewLen: how much of a folded message shows (one line in a conversation; a few lines in the reply run). */
  function messageEl(m, open, previewLen) {
    previewLen = previewLen || 160;
    var mine = !!m.is_owner;
    var from = mine ? 'You' : (str(m.from_name) || str(m.from_email) || 'Unknown sender');
    var to = arr(m.to).map(str).filter(Boolean);
    var cc = arr(m.cc).map(str).filter(Boolean);
    var body = str(m.body_text);
    var fromEl = h('span', { class: 'from' }, from, !mine && str(m.from_name) && str(m.from_email) ? h('span', { class: 'sr', text: ' ' + str(m.from_email) }) : null);
    var dateEl = h('span', { class: 'date', text: fmtStamp(m.date) });
    if (isHidden(body)) {
      /* The engine withheld this message. Show that plainly, as a note, never as if it were the message itself. */
      return h('article', { class: 'msg private' + (mine ? ' mine' : '') }, h('div', { class: 'msg-h' }, fromEl, dateEl), privNote(body));
    }
    var art = h('article', { class: 'msg' + (mine ? ' mine' : '') + (open ? '' : ' shut') });
    var btn = h('button', {
      type: 'button', class: 'msg-h', 'aria-expanded': open ? 'true' : 'false',
      onclick: function () {
        var shut = art.classList.toggle('shut');
        btn.setAttribute('aria-expanded', shut ? 'false' : 'true');
        bodyEl.textContent = shut ? body.replace(/\s+/g, ' ').slice(0, previewLen) : body;
      }
    }, fromEl, dateEl);
    var bodyEl = h('div', { class: 'body', text: open ? body : body.replace(/\s+/g, ' ').slice(0, previewLen) });
    art.appendChild(btn);
    var rc = [];
    if (!mine && str(m.from_email)) rc.push(str(m.from_email));
    if (to.length) rc.push('to ' + to.join(', '));
    if (cc.length) rc.push('cc ' + cc.join(', '));
    if (rc.length) art.appendChild(h('div', { class: 'rcpt', text: rc.join('  ·  ') }));
    art.appendChild(bodyEl);
    return art;
  }
  function recipients(c) {
    var t = c.thread || {};
    var to = arr(t.reply_to).map(str).filter(Boolean);
    var cc = c.replyAll ? arr(t.reply_all_cc).map(str).filter(Boolean) : [];
    var dm = c.draftMeta;
    if (dm && dm.replyAll === c.replyAll && arr(dm.to).length) { to = arr(dm.to).map(str).filter(Boolean); cc = arr(dm.cc).map(str).filter(Boolean); }
    return { to: to, cc: cc };
  }
  function replySubject(c) {
    if (c.draftMeta && str(c.draftMeta.subject)) return str(c.draftMeta.subject);
    var s = str(c.thread && c.thread.subject);
    return /^re:/i.test(s) ? s : 'Re: ' + s;
  }
  var QUICK = [
    ['Shorter', 'Make it shorter.'],
    ['Warmer', 'Make it warmer.'],
    ['More formal', 'Make it more formal.'],
    ['Say no kindly', 'Say no, kindly.'],
    ['Ask for a time', 'Ask for a time to talk or meet.']
  ];
  /* The detail a "Check before sending" note is about, as the engine words it: "Mentions <detail>, which is not in the conversation." */
  function flaggedText(sentence) {
    var m = /^Mentions (.+), which is not in the conversation\.$/.exec(str(sentence).trim());
    return m ? m[1].trim().toLowerCase() : '';
  }
  function autoGrow(ta) {
    ta.style.height = 'auto';
    ta.style.height = Math.max(132, ta.scrollHeight + 2) + 'px';
  }

  function sendErrorEl(c) {
    var e = c.sendError;
    var tail = e.already ? ' I opened the conversation again so you can see your reply. Nothing was sent, and your text is kept on this device.'
      : (e.reloaded ? ' I have reloaded the conversation so you can check who it would go to now.' : '') + ' Your reply was not sent, and it is still here.';
    return h('div', { class: 'callout', role: 'alert', id: 'senderror' }, icon('warn'), h('div', { class: 'body' },
      h('div', { text: e.message + tail }),
      e.go === 'settings' ? h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'btn', onclick: function () { go('settings'); } }, 'Open Settings')) : null));
  }
  function countText(text) {
    var words = (text.trim().match(/\S+/g) || []).length;
    return words ? words + ' ' + plural(words, 'word', 'words') + ' · ' + text.length + ' ' + plural(text.length, 'character', 'characters') : '';
  }
  /* An answered conversation: his reply is the last message above; no draft. A second reply only on purpose. */
  function answeredEl(c, opts) {
    var box = h('section', { class: 'composer answered', id: 'composer', 'aria-label': 'Reply' });
    if (c.sendError) box.appendChild(sendErrorEl(c));
    var w = waitingFor(c);
    box.appendChild(h('div', { class: 'answered-note', id: 'answered' }, h('span', { class: 'sentmark' }, icon('check')),
      h('div', null,
        h('p', { class: 'answered-line', id: 'answeredline', text: answeredSentence(convAnsweredAt(c)) }),
        h('p', { class: 'muted small', text: w ? 'Your message is the last one ' + (opts.run ? 'in this conversation' : 'above') + '. ' + (str(w.to_name) || 'They') + ' has not answered for ' + w.days + ' ' + plural(w.days, 'day', 'days') + '.'
          : 'Your reply is the last message ' + (opts.run ? 'in this conversation' : 'above') + ', so there is no draft.' }))));
    if (c.text.trim()) box.appendChild(h('p', { class: 'hint', id: 'keptnote', text: 'Your unsent text is kept on this device. It can only go out as a follow-up, after you confirm it.' }));
    if (c.draftError) box.appendChild(errorBox(c.draftError, null));
    var row = h('div', { class: 'btnrow sect-sm' });
    if (c.draftOp) row = h('div', { class: 'progbox', id: 'draftprog' }, progressEl('draft', c.draftOp, function () { c.draftOp.ctrl.abort(); }, 'Cancel'));
    else {
      if (w) row.appendChild(h('button', { type: 'button', class: 'btn primary', id: 'nudgebtn', onclick: function () { startFollowUp(c, true); } }, icon('pen'), 'Nudge ' + (str(w.to_name).split(' ')[0] || 'them')));
      row.appendChild(h('button', { type: 'button', class: 'btn' + (w ? '' : ' primary'), id: 'followupbtn', onclick: function () { startFollowUp(c, false); } }, 'Write a follow-up'));
    }
    box.appendChild(row);
    return box;
  }
  /*
    The reply. A draft from the engine shows by itself, marked as a draft in his voice, with three choices: Send (the
    confirmation sheet, the only path to a send), Edit (the editor, with the change chips) and Delete (with undo).
    opts.run: inside the reply run (64-replies-run.js), where a confirmed reply goes into the outbox.
  */
  function composerEl(c, opts) {
    opts = opts || {};
    var box = h('section', { class: 'composer' + (opts.run ? ' in-run' : ''), id: 'composer', 'aria-label': c.followUp ? 'Follow-up' : 'Reply' });
    var t = c.thread;
    var url = gmailUrl(str(t.account_address), c.thread_id);

    if (c.sendState === 'sent' && !opts.run) {
      var sent = c.sent || {};
      var sentTo = arr(sent.to).map(str).filter(Boolean), sentCc = arr(sent.cc).map(str).filter(Boolean);
      box.appendChild(h('div', { class: 'sentbox', id: 'sentbox', role: 'status' },
        h('span', { class: 'sentmark' }, icon('check')),
        h('div', null,
          h('h2', { text: 'Sent.' }),
          h('p', { class: 'muted', id: 'sentto', text: 'It went to ' + (sentTo.join(', ') || 'the conversation') + (sentCc.length ? ', with a copy to ' + sentCc.join(', ') : '') + (parseDate(sent.sent_at) ? ', at ' + fmtTime(parseDate(sent.sent_at)) : '') + '.' }))));
      box.appendChild(h('div', { class: 'btnrow sendrow' },
        h('button', { type: 'button', class: 'btn', id: 'followupbtn', onclick: function () { startFollowUp(c, false); } }, 'Write a follow-up'),
        wide.matches ? null : h('button', { type: 'button', class: 'btn quiet', onclick: goBack }, 'Back to the list')));
      return box;
    }

    box.appendChild(h('h2', { class: 'duo' }, c.followUp ? duo('Your', 'follow-up') : duo('Your', 'reply')));
    if (c.followUp) {
      box.appendChild(h('p', { class: 'followup-note', id: 'followupnote' }, icon('info', 'sm'), h('span', { text: 'You already replied here. This will be a second reply to this conversation.' })));
    }

    if (c.sendState === 'unknown') {
      var checking = !!c.checkOp;
      box.appendChild(h('div', { class: 'callout', id: 'unknownbox', role: 'alert' }, icon('warn'),
        h('div', { class: 'body' },
          h('div', { text: 'I could not confirm whether this was sent. Check the conversation in Gmail before trying again.' }),
          c.checkNote ? h('div', { class: 'small', text: c.checkNote }) : null,
          h('div', { class: 'btnrow' },
            url ? h('a', { class: 'btn', href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Open in Gmail', icon('external', 'sm')) : null,
            DEMO ? null : h('button', { type: 'button', class: 'btn', disabled: checking, onclick: function () { checkPending(c); } }, checking ? 'Checking' : 'Check again'),
            h('button', { type: 'button', class: 'btn quiet', disabled: checking, id: 'notsentbtn', onclick: function () { convResolveUnknown(c, false); } }, 'I checked. It was not sent.')))));
    }
    if (c.sendError) box.appendChild(sendErrorEl(c));
    var ob = obxFor(c.key);
    if (ob) {
      box.appendChild(h('div', { class: 'callout plain', id: 'inoutbox', role: 'status' }, icon('info'), h('div', { class: 'body' },
        h('div', { text: obxSentence(ob) }),
        ob.state === 'waiting' || ob.state === 'confirm' ? h('div', { class: 'btnrow' },
          h('button', { type: 'button', class: 'btn', id: 'takeback', onclick: function () { obxRemove(ob); } }, 'Take it out of the outbox')) : null)));
    }
    if (c.offer) {
      box.appendChild(h('div', { class: 'callout plain', id: 'draftoffer' }, icon('info'), h('div', { class: 'body' },
        h('div', { text: 'A new draft is ready, and the reply you started before is kept. Which one do you want to work with?' }),
        h('div', { class: 'btnrow' },
          h('button', { type: 'button', class: 'btn', id: 'keepmine', onclick: function () { c.offer = null; announce('Kept your own text.'); paintConv(c); repChanged(); } }, 'Keep mine'),
          h('button', { type: 'button', class: 'btn', id: 'usenew', onclick: function () {
            var o = c.offer; if (!o) return;
            if (c.text.trim()) { c.undo.push(c.text); if (c.undo.length > 10) c.undo.shift(); }
            c.text = o.text; c.draftMeta = o.meta;
            o.meta.flagged = o.meta.check.map(function (x) { var f = flaggedText(x); return f && o.text.toLowerCase().indexOf(f) >= 0 ? f : ''; });
            c.offer = null; c.fromDraft = true; c.edited = false; c.restored = false; c.editing = false;
            clearTimeout(saveTimer); saveDraft(c); announce('Using the new draft. Go back to the version before if you change your mind.'); paintConv(c); repChanged();
          } }, 'Use the new draft')))));
    }
    if (c.deleted) {
      box.appendChild(h('div', { class: 'callout plain', id: 'deleted', role: 'status' }, icon('info'), h('div', { class: 'body' },
        h('div', { text: 'Draft deleted. Ask for a new one below, or write your own.' }),
        h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'btn', id: 'undodelete', onclick: function () { undoDelete(c); } }, icon('undo', 'sm'), 'Undo')))));
    }

    var locked = convLocked(c);
    var drafting = !!c.draftOp;
    var review = !c.editing && !!c.text.trim();
    var dm = c.draftMeta;
    var voiceNote = dm && dm.voice === false ? h('div', { class: 'callout', id: 'novoice' }, icon('warn'), h('div', { class: 'body', text: 'This draft was written without your voice notes, because they could not be read. Read it closely before sending.' })) : null;
    var r = recipients(c);
    var txt = convText(c);
    var rcptsEl = txt ? h('div', { class: 'rcpts', id: 'rcpts' }, h('div', null, h('b', { text: 'Text to ' }), str(txt.from_name) || str(txt.handle) || 'the sender'))
      : h('div', { class: 'rcpts', id: 'rcpts' },
        h('div', null, h('b', { text: 'To ' }), r.to.join(', ') || 'the sender'),
        r.cc.length ? h('div', null, h('b', { text: 'Cc ' }), r.cc.join(', ')) : null);
    /* "Check before sending": one note per detail the engine could not find in the conversation (and, since 1.2,
       per time that lands on his busy calendar). A note goes away once the detail it names is no longer in the
       reply; only a detail found word for word in the draft as it arrived can be cleared this way. */
    var checkItems = (dm ? arr(dm.check) : []).map(function (x, i) { return { flagged: str(arr(dm.flagged)[i]), li: h('li', { text: x }) }; });
    var checkBox = checkItems.length ? h('div', { class: 'callout plain', id: 'draftcheck' }, icon('info'),
      h('div', { class: 'body' }, h('div', { class: 'lbl', text: 'Check before sending' }),
        h('ul', null, checkItems.map(function (it) { return it.li; })))) : null;
    function syncChecks(text) {
      if (!checkBox) return;
      text = text.toLowerCase();
      var left = 0;
      checkItems.forEach(function (it) {
        var gone = !!it.flagged && text.indexOf(it.flagged) < 0;
        it.li.hidden = gone;
        if (!gone) left++;
      });
      checkBox.hidden = !left;
    }

    var sendBtn = h('button', { type: 'button', class: 'btn primary', id: 'sendbtn', onclick: function () { if (ta) c.text = ta.value; openSendSheet(c, opts); } }, icon('send'), 'Send');
    var editBtn = h('button', { type: 'button', class: 'btn', id: 'editbtn', 'aria-pressed': review ? 'false' : 'true', title: review ? 'Edit the reply' : 'Close the editor', onclick: function () {
      if (review) { c.editing = true; paintConv(c); focusReply(); return; }
      c.text = ta.value; c.editing = false; saveDraft(c); paintConv(c);
    } }, icon('pen', 'sm'), 'Edit');
    var deleteBtn = h('button', { type: 'button', class: 'btn', id: 'deletebtn', onclick: function () { if (ta) c.text = ta.value; deleteDraft(c); } }, icon('reply-trash', 'sm'), 'Delete');
    var ta = null;
    var smsLink = null, textCopy = null;
    if (txt) {
      var handle = str(txt.handle);
      var canText = !!MD.replies.smsUrl(handle, 'x');
      smsLink = h('a', { class: 'btn primary', id: 'conv-sms' }, icon('reply-sms', 'sm'), 'Open in Messages');
      smsLink.addEventListener('click', function (ev) {
        if (!smsLink.getAttribute('href')) { ev.preventDefault(); return; }
        announce('Opening Messages with your reply filled in. Press send there.');
      });
      var copyLabel = h('span', { text: canText ? 'Copy' : 'Copy the reply' });
      textCopy = h('button', { type: 'button', class: 'btn' + (canText ? '' : ' primary'), id: 'conv-copy', onclick: function () {
        var v = ta ? ta.value : c.text;
        copyText(v).then(function () { copyLabel.textContent = 'Copied'; announce(canText ? 'Reply copied.' : 'Reply copied. Open Messages and paste it.'); },
          function () { copyLabel.textContent = 'Could not copy'; announce('I could not copy that. Select the text and copy it by hand.'); })
          .then(function () { setTimeout(function () { copyLabel.textContent = canText ? 'Copy' : 'Copy the reply'; }, 2200); });
      } }, icon('copy', 'sm'), copyLabel);
      if (!canText) smsLink = null;
    }
    function syncText(value) {
      if (!smsLink) return;
      var u = MD.replies.smsUrl(str(txt.handle), value);
      if (u && value.trim()) smsLink.setAttribute('href', u); else smsLink.removeAttribute('href');
    }
    var choices = txt
      ? h('div', { class: 'choices text-choices', id: 'choices', role: 'group', 'aria-label': 'Open in Messages, edit, delete or copy' }, smsLink, editBtn, deleteBtn, textCopy)
      : h('div', { class: 'choices', id: 'choices', role: 'group', 'aria-label': 'Send, edit or delete' }, sendBtn, editBtn, deleteBtn);
    var sendNote = txt
      ? (smsLink ? 'Messages opens with this reply filled in. Nothing is sent until you press send there; this app never sends a text.'
        : 'There is no number to text for this sender. Copy the reply, then open Messages and paste it. This app never sends a text.')
      : (opts.run ? 'Nothing is sent until you confirm. Confirmed replies go out one at a time from the outbox.' : 'Nothing is sent until you confirm on the next step.');

    if (review) {
      var label = c.edited ? (c.followUp ? 'Your follow-up, edited' : 'Your reply, edited') : (c.followUp ? 'Follow-up draft, in your voice' : 'Draft, in your voice');
      box.appendChild(h('p', { class: 'draftlabel', id: 'draftlabel' }, icon('pen', 'sm'), h('span', { text: label })));
      if (voiceNote) box.appendChild(voiceNote);
      box.appendChild(rcptsEl);
      box.appendChild(h('div', { class: 'draftview', id: 'draftview', tabindex: '0', 'aria-label': label, text: c.text }));
      if (checkBox) { box.appendChild(checkBox); syncChecks(c.text); }
      if (c.sendState === 'sending') box.appendChild(h('div', { class: 'progbox', id: 'sendprog' }, progressEl('send', c.sendStarted, null)));
      else if (drafting) box.appendChild(h('div', { class: 'progbox', id: 'draftprog' }, progressEl('draft', c.draftOp, function () { c.draftOp.ctrl.abort(); }, 'Cancel')));
      if (c.draftError && !drafting) box.appendChild(errorBox(c.draftError, null));
      if (c.undo.length && !locked && !drafting) {
        box.appendChild(h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'btn quiet', id: 'undobtn', onclick: function () {
          c.text = c.undo.pop(); c.draftMeta = null; c.edited = true; saveDraft(c); paintConv(c);
        } }, icon('undo', 'sm'), 'Go back to the version before')));
      }
      sendBtn.disabled = locked || drafting || sendsInFlight.has(c.key);
      editBtn.disabled = deleteBtn.disabled = locked || drafting;
      syncText(c.text);
      box.appendChild(h('div', { class: 'sendrow' }, choices, h('span', { class: 'note', id: 'sendnote', text: sendNote })));
      return box;
    }

    /* The editor. */
    var hasAll = arr(t.reply_all_cc).length > 0;
    if (hasAll) {
      var seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Who gets this reply' });
      [['Reply', false], ['Reply all', true]].forEach(function (o) {
        seg.appendChild(h('button', {
          type: 'button', 'aria-pressed': c.replyAll === o[1] ? 'true' : 'false', disabled: locked || drafting,
          onclick: function () { if (c.replyAll === o[1]) return; c.text = ta.value; c.replyAll = o[1]; saveDraft(c); paintConv(c); }
        }, h('span', { text: o[0] })));
      });
      box.appendChild(seg);
    }
    box.appendChild(rcptsEl);
    if (c.fromDraft && !c.edited && c.text.trim()) box.appendChild(h('p', { class: 'draftlabel', id: 'draftlabel' }, icon('pen', 'sm'), h('span', { text: c.followUp ? 'Follow-up draft, in your voice' : 'Draft, in your voice' })));
    ta = h('textarea', { class: 'input', id: 'reply', rows: '5', placeholder: convNoDrafting ? 'Write your reply here.' : 'Write your reply here, or ask for a draft below.', readOnly: locked || drafting, autocapitalize: 'sentences', spellcheck: 'true' });
    ta.value = c.text;
    var count = h('span', { class: 'count', id: 'count', text: countText(c.text) });
    var copyBtn = h('button', { type: 'button', class: 'btn quiet small', id: 'copybtn', onclick: function () {
      var lab = copyBtn.lastChild;
      copyText(ta.value).then(function () { lab.textContent = 'Copied'; announce('Draft copied.'); },
        function () { lab.textContent = 'Could not copy'; announce('I could not copy that. Select the text and copy it by hand.'); })
        .then(function () { setTimeout(function () { lab.textContent = 'Copy draft'; }, 2200); });
    } }, icon('copy', 'sm'), h('span', { text: 'Copy draft' }));
    var timesBtn = calHasFreeSlots() && !locked ? h('button', { type: 'button', class: 'btn quiet small', id: 'addtimes', onclick: function () { insertOpenTimes(ta, c); } }, icon('clock', 'sm'), h('span', { text: 'Add open times' })) : null;
    var timesNote = h('span', { class: 'sr', id: 'timesnote' });
    var under = h('div', { class: 'underbox' }, count, timesBtn, copyBtn);
    box.appendChild(h('div', { class: 'field' }, h('label', { class: 'sr', for: 'reply', text: c.followUp ? 'Your follow-up' : 'Your reply' }), ta,
      under, timesNote,
      c.restored && c.text ? h('div', { class: 'hint', id: 'restored', text: 'Picked up where you left off. This text is saved on this device until you send it.' }) : null,
      voiceNote, checkBox));

    var tools = h('div', { class: 'tools' });
    var draftBtn = h('button', { type: 'button', class: 'btn primary block', id: 'draftbtn', onclick: function () { requestDraft(c, ''); } }, icon('pen'), c.followUp ? 'Draft a follow-up' : 'Draft a reply');
    function sync() {
      var has = ta.value.trim().length > 0;
      draftBtn.hidden = has;
      copyBtn.hidden = !has;
      count.textContent = countText(ta.value);
      sendBtn.disabled = !has || locked || drafting || sendsInFlight.has(c.key);
      if (smsLink) smsLink.hidden = !has;
      if (textCopy) textCopy.hidden = !has;
      syncText(ta.value);
      editBtn.hidden = deleteBtn.hidden = !has;
      editBtn.disabled = deleteBtn.disabled = locked || drafting;
      syncChecks(ta.value);
    }
    ta.addEventListener('input', function () { c.text = ta.value; c.restored = false; c.edited = true; c.editing = true; saveDraftSoon(c); autoGrow(ta); sync(); repChangedSoon(); });

    if (c.sendState === 'sending') {
      tools.appendChild(h('div', { class: 'progbox', id: 'sendprog' }, progressEl('send', c.sendStarted, null)));
    } else if (drafting) {
      tools.appendChild(h('div', { class: 'progbox', id: 'draftprog' }, progressEl('draft', c.draftOp, function () { c.draftOp.ctrl.abort(); }, 'Cancel')));
    } else if (!locked) {
      var saidNoDrafting = convNoDrafting && !c.text.trim();
      if (c.draftError && !(saidNoDrafting && c.draftError.message === convNoDrafting)) tools.appendChild(errorBox(c.draftError, null));
      if (saidNoDrafting) tools.appendChild(h('div', { class: 'callout plain', id: 'nodrafting' }, icon('info'), h('div', { class: 'body', text: convNoDrafting })));
      tools.appendChild(draftBtn);
      if (!convNoDrafting) {
        var chips = h('div', { class: 'chips acts', role: 'group', 'aria-label': 'Quick changes', id: 'quick' });
        QUICK.forEach(function (q) {
          chips.appendChild(chip(q[0], null, false, function () { c.text = ta.value; requestDraft(c, q[1]); }));
        });
        var changeIn = h('input', { class: 'input', id: 'change', type: 'text', placeholder: 'Add the Friday deadline', autocomplete: 'off', enterkeyhint: 'go', maxlength: '400' });
        var changeGo = function () { var v = changeIn.value.trim(); if (!v) { changeIn.focus(); return; } c.text = ta.value; requestDraft(c, v); };
        changeIn.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); changeGo(); } });
        tools.appendChild(h('div', { class: 'field' }, h('span', { class: 'lbl', id: 'quicklbl', text: 'Ask for a change' }), chips));
        tools.appendChild(h('div', { class: 'field' }, h('label', { class: 'lbl', for: 'change', text: 'Or say it your way' }),
          h('div', { class: 'inrow' }, changeIn, h('button', { type: 'button', class: 'btn', id: 'changebtn', onclick: changeGo }, 'Apply'))));
      }
      if (c.undo.length) {
        tools.appendChild(h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'btn quiet', id: 'undobtn', onclick: function () {
          c.text = c.undo.pop(); c.draftMeta = null; c.edited = true; saveDraft(c); paintConv(c);
        } }, icon('undo', 'sm'), 'Go back to the version before')));
      }
      if (c.followUp && !c.text.trim()) {
        tools.appendChild(h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'btn quiet', id: 'nofollowup', onclick: function () { c.followUp = false; c.draftError = null; saveDraft(c); paintConv(c); } }, 'Not now')));
      }
    }
    box.appendChild(tools);
    box.appendChild(h('div', { class: 'sendrow' }, choices, h('span', { class: 'note', id: 'sendnote', text: sendNote })));
    sync();
    setTimeout(function () { if (ta.isConnected) autoGrow(ta); }, 0);
    return box;
  }

  /* "Add open times": two or three of his open times (calendar busy time for him and the family avoided, weekdays,
     at least an hour, the next week), as plain words at the cursor. Worked out on the device from the calendar. */
  function calHasFreeSlots() { return !!(MD.calendar && typeof MD.calendar.freeSlots === 'function' && state.calendar); }
  function openTimeWords() {
    var cal = state.calendar, zone = MD.calendar.zone(cal), now = Date.now();
    var today = isoDay(new Date(now), zone);
    var slots = MD.calendar.freeSlots({ groups: ['me', 'family'], minMinutes: 60, from: new Date(now), to: addDays(today, 7) });
    var out = [], days = {};
    for (var i = 0; i < slots.length && out.length < 3; i++) {
      var s = slots[i], st = parseDate(s.start), en = parseDate(s.end);
      if (!st || !en || days[s.day]) continue;
      var wd = weekday(s.day);
      if (wd === 0 || wd === 6) continue;
      var start = Math.ceil(Math.max(st.getTime(), now + 60 * 60000) / 1800000) * 1800000;
      if (start + 60 * 60000 > en.getTime()) continue;
      var d = new Date(start);
      var dayWord = s.day === today ? 'today' : s.day === addDays(today, 1) ? 'tomorrow' : fmt(d, { weekday: 'long' }, zone);
      out.push(dayWord + ' at ' + fmt(d, { hour: 'numeric', minute: '2-digit' }, zone));
      days[s.day] = true;
    }
    if (out.length < 2) return '';
    return out.length === 2 ? out[0] + ' or ' + out[1] : out[0] + ', ' + out[1] + ', or ' + out[2];
  }
  function insertOpenTimes(ta, c) {
    var words = '';
    try { words = openTimeWords(); } catch (e) { words = ''; }
    var note = document.getElementById('timesnote');
    if (!words) { announce('I could not find two open times in the next week.'); if (note) note.textContent = 'I could not find two open times in the next week.'; return; }
    var a = ta.selectionStart, b = ta.selectionEnd, v = ta.value;
    if (typeof a !== 'number') { a = b = v.length; }
    ta.value = v.slice(0, a) + words + v.slice(b);
    try { ta.focus(); ta.setSelectionRange(a + words.length, a + words.length); } catch (e2) { /* ignore */ }
    ta.dispatchEvent(new Event('input'));
    announce('Added ' + words + '.');
  }

  /* opts.review: show the new draft for review (Send, Edit, Delete); otherwise the editor stays as it was:
     open when he asked from it (a change chip, "Draft a reply" under an empty reply). */
  function requestDraft(c, instructions, opts) {
    if (c.draftOp || convLocked(c)) return;
    var stayEditing = !(opts && opts.review) && (c.editing || !c.text.trim());
    var ctrl = new AbortController();
    var op = { ctrl: ctrl, started: Date.now(), waiting: false };
    var payload = { account_key: c.account_key, thread_id: c.thread_id, reply_all: !!c.replyAll };
    if (instructions) payload.instructions = instructions;
    if (c.text.trim()) payload.current_draft = c.text;
    var askedReplyAll = !!c.replyAll;
    if (c.deleted) { clearTimeout(c.deleted.timer); c.deleted = null; }
    c.draftOp = op; c.draftError = null; c.sendError = null; c.offer = null;
    paintConv(c);
    runAction('draft', payload, { signal: ctrl.signal, op: op, onChange: function () { paintConv(c); } }).then(function (res) {
      if (c.draftOp !== op) return;
      c.draftOp = null;
      var dr = res.draft;
      if (!obj(dr) || !str(dr.text).trim()) {
        c.draftError = new AppError('badresult', 'The engine finished, but the draft came back empty. Try again, or write the reply yourself.');
      } else {
        convNoDrafting = '';
        takeDraft(c, dr, askedReplyAll, false);
        c.editing = stayEditing;
        announce('Draft ready. Read it over before you send.');
      }
      paintConv(c); repChanged();
    }, function (e) {
      if (c.draftOp !== op) return;
      c.draftOp = null;
      if (e.kind !== 'cancelled') {
        c.draftError = asAppError(e);
        if (e.kind === 'engine' && NOT_SET_UP_RE.test(e.message)) { convNoDrafting = e.message; }
        if (!c.text.trim()) c.editing = true;
      }
      paintConv(c);
    });
  }
