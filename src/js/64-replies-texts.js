  /* ---------------------------- Replies tab: texts ---------------------------- */
  /*
    #/replies/text/<id>: one forwarded text (brief.texts, CONTRACT-1.2 section 10). Opening it shows the message and
    asks for a short reply in his voice (MD.replies.draftText: draft with as_text). The choices: Open in Messages
    (an sms: address with the reply filled in; the app never sends a text itself), Edit, Delete (with undo) and
    Copy. With no number to text, the reply is copied and he is told to open Messages. "Done" is kept on this device.
    The reply lives in memory only.
  */
  var repTexts = new Map();   /* id -> { text, edited, editing, op, error, meta, deleted } */
  var repTextOpen = '';
  registerRoute({ name: 'reply-text', pattern: /^#\/replies\/text\/([A-Za-z0-9_.:-]{1,80})$/, show: function (m, ctx) {
    var id = m[1];
    if (!configured() || !repTextItem(id)) return false;
    if (!ctx.wasDetail && !wide.matches) listScroll = window.scrollY;
    setTab('replies');
    if (state.convKey) leaveConv(null);
    state.convKey = 'text:' + id;
    repTextOpen = id;
    repTextStart(id);
    document.body.classList.add('has-detail');
    paintChrome();
    renderList();
    renderConv();
    if (!wide.matches) window.scrollTo(0, 0); else $('#pane-detail').scrollTop = 0;
    var head = $('#detail h1');
    if (head) { try { head.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  } });
  function repTextItem(id) { var all = repTextsAll(); for (var i = 0; i < all.length; i++) if (str(all[i].id) === id) return all[i]; return null; }
  function repOpenText(id) { convDepth++; location.hash = '#/replies/text/' + encodeURIComponent(id); }
  function repTextRec(id) {
    var t = repTexts.get(id);
    if (!t) { t = { text: '', edited: false, editing: false, op: null, error: null, meta: null, deleted: null, asked: false }; repTexts.set(id, t); }
    return t;
  }
  /* The first time a text is opened, a short reply is drafted for it. */
  function repTextStart(id) {
    var t = repTextRec(id);
    if (t.asked || t.op || t.text.trim()) return;
    repTextDraft(id, '');
  }
  function repTextDraft(id, instructions) {
    var x = repTextItem(id), t = repTextRec(id);
    if (!x || t.op) return;
    var ctrl = new AbortController();
    var op = { ctrl: ctrl, started: Date.now(), waiting: false };
    t.op = op; t.error = null; t.asked = true;
    if (t.deleted) { clearTimeout(t.deleted.timer); t.deleted = null; }
    repTextPaint(id);
    MD.replies.draftText({ account_key: str(x.account_key), thread_id: str(x.thread_id), instructions: instructions, current_draft: instructions ? t.text : '' },
      { signal: ctrl.signal, op: op, onChange: function () { repTextPaint(id); } }).then(function (dr) {
      if (t.op !== op) return;
      t.op = null;
      t.text = str(dr.text); t.edited = false; t.editing = false;
      t.meta = { voice: dr.voice !== false, check: arr(dr.check).map(function (s) { return str(s).slice(0, 300); }).filter(Boolean).slice(0, 10) };
      announce('Reply ready. Read it over, then open it in Messages.');
      repTextPaint(id); repChanged();
    }, function (e) {
      if (t.op !== op) return;
      t.op = null;
      if (e.kind !== 'cancelled') {
        t.error = asAppError(e);
        if (e.kind === 'engine' && NOT_SET_UP_RE.test(e.message)) convNoDrafting = e.message;
        t.editing = true;
      }
      repTextPaint(id);
    });
  }
  function repTextPaint(id) { if (repTextOpen === id && /^#\/replies\/text\//.test(location.hash || '') && document.body.classList.contains('has-detail')) renderConv(); }

  function repRenderText(d) {
    var m = /^#\/replies\/text\/([A-Za-z0-9_.:-]{1,80})$/.exec(location.hash || '');
    var id = m ? m[1] : repTextOpen;
    var x = repTextItem(id);
    if (!x) { d.appendChild(emptyEl('That text is no longer in your brief.')); return; }
    var t = repTextRec(id);
    var handle = str(x.handle);
    var who = str(x.from_name) || repHandleWords(handle) || 'Unknown sender';
    var box = h('section', { class: 'text-view', id: 'text-view', 'data-text-id': id, 'aria-label': 'Text from ' + who });
    d.appendChild(box);
    box.appendChild(h('div', { class: 'conv-h' },
      h('span', { class: 'tag' }, icon('reply-sms', 'sm'), h('span', { class: 't', text: 'Text message' })),
      h('h1', { tabindex: '-1', text: who }),
      h('div', { class: 'conv-meta' }, h('span', { text: (str(x.from_name) && handle ? repHandleWords(handle) + ' · ' : '') + relTime(x.received_at) }))));
    box.appendChild(h('div', { class: 'msgs' }, h('article', { class: 'msg text-msg' },
      h('div', { class: 'msg-h' }, h('span', { class: 'from', text: who }), h('span', { class: 'date', text: fmtStamp(x.received_at) })),
      isHidden(str(x.preview)) ? privNote(str(x.preview)) : h('div', { class: 'body', id: 'text-body', text: str(x.preview) }))));

    var comp = h('section', { class: 'composer text-composer', id: 'text-composer', 'aria-label': 'Reply by text' });
    box.appendChild(comp);
    comp.appendChild(h('h2', { class: 'duo' }, duo('Your', 'reply')));
    if (t.deleted) {
      comp.appendChild(h('div', { class: 'callout plain', id: 'text-deleted', role: 'status' }, icon('info'), h('div', { class: 'body' },
        h('div', { text: 'Reply deleted. Ask for a new one, or write your own.' }),
        h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'btn', id: 'text-undo', onclick: function () {
          var k = t.deleted; if (!k) return; clearTimeout(k.timer); t.deleted = null; t.text = k.text; t.edited = k.edited; t.meta = k.meta; announce('Reply back.'); repTextPaint(id);
        } }, icon('undo', 'sm'), 'Undo')))));
    }
    if (t.op) {
      comp.appendChild(h('div', { class: 'progbox', id: 'text-prog' }, progressEl('draft', t.op, function () { t.op.ctrl.abort(); }, 'Cancel')));
      return;
    }
    var noDraft = convNoDrafting && !t.text.trim();
    if (t.error && !(noDraft && t.error.message === convNoDrafting)) comp.appendChild(errorBox(t.error, null));
    if (noDraft) comp.appendChild(h('div', { class: 'callout plain', id: 'text-nodrafting' }, icon('info'), h('div', { class: 'body', text: convNoDrafting })));
    if (t.meta && t.meta.voice === false && t.text.trim()) comp.appendChild(h('div', { class: 'callout', id: 'text-novoice' }, icon('warn'), h('div', { class: 'body', text: 'This reply was written without your voice notes, because they could not be read. Read it closely.' })));
    var review = !t.editing && !!t.text.trim();
    var ta = null;
    var smsLink = h('a', { class: 'btn primary', id: 'sms-open', href: MD.replies.smsUrl(handle, t.text) || null }, icon('reply-sms', 'sm'), 'Open in Messages');
    var copyLabel = h('span', { text: handle ? 'Copy' : 'Copy the reply' });
    var copyBtn = h('button', { type: 'button', class: 'btn' + (handle && MD.replies.smsUrl(handle, 'x') ? '' : ' primary'), id: 'text-copy', onclick: function () {
      var v = ta ? ta.value : t.text;
      copyText(v).then(function () { copyLabel.textContent = 'Copied'; announce(MD.replies.smsUrl(handle, 'x') ? 'Reply copied.' : 'Reply copied. Open Messages and paste it.'); },
        function () { copyLabel.textContent = 'Could not copy'; announce('I could not copy that. Select the text and copy it by hand.'); })
        .then(function () { setTimeout(function () { copyLabel.textContent = handle ? 'Copy' : 'Copy the reply'; }, 2200); });
    } }, icon('copy', 'sm'), copyLabel);
    var editBtn = h('button', { type: 'button', class: 'btn', id: 'text-edit', 'aria-pressed': review ? 'false' : 'true', onclick: function () {
      if (review) { t.editing = true; repTextPaint(id); setTimeout(function () { var el = document.getElementById('text-reply'); if (el) el.focus(); }, 0); return; }
      t.text = ta.value; t.editing = false; repTextPaint(id);
    } }, icon('pen', 'sm'), 'Edit');
    var delBtn = h('button', { type: 'button', class: 'btn', id: 'text-delete', onclick: function () {
      if (ta) t.text = ta.value;
      if (!t.text.trim()) return;
      var keep = { text: t.text, edited: t.edited, meta: t.meta };
      keep.timer = setTimeout(function () { if (t.deleted === keep) { t.deleted = null; repTextPaint(id); } }, DELETE_UNDO_MS);
      t.deleted = keep; t.text = ''; t.edited = false; t.meta = null; t.editing = false;
      announce('Reply deleted. You can undo that for a few seconds.');
      repTextPaint(id); repChanged();
    } }, icon('reply-trash', 'sm'), 'Delete');
    var canText = !!MD.replies.smsUrl(handle, 'x');

    if (review) {
      comp.appendChild(h('p', { class: 'draftlabel', id: 'text-label' }, icon('pen', 'sm'), h('span', { text: t.edited ? 'Your reply, edited' : 'Reply by text, in your voice' })));
      comp.appendChild(h('div', { class: 'draftview', id: 'text-draft', tabindex: '0', text: t.text }));
    } else {
      ta = h('textarea', { class: 'input', id: 'text-reply', rows: '3', placeholder: 'Write your text here.', autocapitalize: 'sentences', spellcheck: 'true' });
      ta.value = t.text;
      comp.appendChild(h('div', { class: 'field' }, h('label', { class: 'sr', for: 'text-reply', text: 'Your text' }), ta));
      ta.addEventListener('input', function () {
        t.text = ta.value; t.edited = true; t.editing = true;
        var u = MD.replies.smsUrl(handle, ta.value);
        if (u && ta.value.trim()) smsLink.setAttribute('href', u); else smsLink.removeAttribute('href');
        smsLink.hidden = editBtn.hidden = delBtn.hidden = copyBtn.hidden = !ta.value.trim();
        autoGrow(ta);
      });
      setTimeout(function () { if (ta.isConnected) autoGrow(ta); }, 0);
      if (!convNoDrafting) {
        var chips = h('div', { class: 'chips acts', role: 'group', 'aria-label': 'Quick changes', id: 'text-quick' });
        [['Shorter', 'Make it shorter.'], ['Warmer', 'Make it warmer.'], ['Say no kindly', 'Say no, kindly.']].forEach(function (q) {
          chips.appendChild(chip(q[0], null, false, function () { t.text = ta.value; repTextDraft(id, q[1]); }));
        });
        comp.appendChild(h('div', { class: 'field' }, h('span', { class: 'lbl', text: 'Ask for a change' }), chips));
        if (!t.text.trim()) comp.appendChild(h('button', { type: 'button', class: 'btn block', id: 'text-draftbtn', onclick: function () { repTextDraft(id, ''); } }, icon('pen', 'sm'), 'Draft a reply'));
      }
    }
    var has = !!t.text.trim();
    if (!has || !canText) smsLink.removeAttribute('href');
    smsLink.hidden = !has;
    smsLink.addEventListener('click', function (ev) {
      if (!smsLink.getAttribute('href')) { ev.preventDefault(); return; }
      announce('Opening Messages with your reply filled in. Press send there.');
    });
    editBtn.hidden = delBtn.hidden = !has;
    copyBtn.hidden = !has;
    var row = h('div', { class: 'choices text-choices', id: 'text-choices', role: 'group', 'aria-label': 'Open in Messages, edit, delete or copy' },
      canText ? smsLink : null, editBtn, delBtn, copyBtn);
    comp.appendChild(h('div', { class: 'sendrow' }, row));
    comp.appendChild(h('p', { class: 'note text-note', id: 'text-note', text: canText
      ? 'Messages opens with this reply filled in. Nothing is sent until you press send there; this app never sends a text.'
      : 'There is no number to text for this sender. Copy the reply, then open Messages and paste it. This app never sends a text.' }));
    var done = !!repMark('text:' + id);
    comp.appendChild(h('div', { class: 'btnrow sect-sm' },
      h('button', { type: 'button', class: 'btn quiet', id: 'text-done', onclick: function () {
        repSetMark('text:' + id, done ? null : { done: Date.now() });
        announce(done ? 'Back in the queue.' : 'Marked done.');
        if (done) { repTextPaint(id); repChanged(); } else repLeaveText();
      } }, icon('check', 'sm'), done ? 'Not done after all' : 'Done')));
  }
  function repLeaveText() { convDepth = 0; location.hash = '#/replies'; }
