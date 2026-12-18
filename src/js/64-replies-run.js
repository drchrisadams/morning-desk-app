  /* ---------------------------- Replies tab: the reply run ---------------------------- */
  /*
    #/replies/run (#reply-run): the prepared replies one at a time, full screen on a phone (the detail pane on wide
    screens). Each step: who wrote and what they asked, the draft ready, and Send / Edit / Delete (the same composer
    as the conversation, 60-conversation.js) plus Skip. Send opens the same confirmation sheet; "Send now" puts the
    reply in the outbox (66-outbox.js), which sends one at a time, and the run moves on at once. It ends plainly:
    "That's everyone." The run shows what "Prepare my replies" brought back. Reached with nothing prepared (Today's
    "Start a reply run"), it offers that one button here, shows the wait, and begins by itself when the drafts arrive.
  */
  var repRun = null;   /* { keys: [conversation keys], i, queued, skipped, done } */
  registerRoute({ name: 'reply-run', pattern: /^#\/replies\/run$/, show: function (m, ctx) {
    if (!configured()) return false;
    if (!repRun) repRun = repNewRun();
    if (!ctx.wasDetail && !wide.matches) listScroll = window.scrollY;
    setTab('replies');
    repRunFocus();
    document.body.classList.add('has-detail');
    paintChrome();
    renderList();
    renderConv();
    if (!wide.matches) window.scrollTo(0, 0); else $('#pane-detail').scrollTop = 0;
    var head = $('#reply-run h1');
    if (head) { try { head.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  } });
  function repNewRun() {
    return { keys: repMailOpen().filter(repRunnable).map(function (it) { return it.key; }), i: 0, queued: 0, skipped: 0, done: 0 };
  }
  function repStartRun() {
    repRun = repNewRun();
    if (!repRun.keys.length) { announce('Nothing is prepared yet.'); return; }
    convDepth++;
    location.hash = '#/replies/run';
  }
  /* The conversation on screen is the run's current one (so its own updates repaint the run). */
  function repRunFocus() {
    var key = repRun && repRun.i < repRun.keys.length ? repRun.keys[repRun.i] : null;
    if (state.convKey && state.convKey !== key) leaveConv(key);
    state.convKey = key;
  }
  function repRunMove(delta, how) {
    if (!repRun) return;
    if (how === 'skip') repRun.skipped++;
    if (how === 'done') repRun.done++;
    if (how === 'queued') repRun.queued++;
    repRun.i = Math.max(0, Math.min(repRun.keys.length, repRun.i + delta));
    repRunFocus();
    renderConv();
    renderList();
    if (!wide.matches) window.scrollTo(0, 0); else $('#pane-detail').scrollTop = 0;
    var head = $('#reply-run h1');
    if (head) { try { head.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    if (repRun.i >= repRun.keys.length) announce("That's everyone.");
    else { var c = convs.get(repRun.keys[repRun.i]); announce('Next: ' + repRunWho(c) + '. ' + (repRun.i + 1) + ' of ' + repRun.keys.length + '.'); }
  }
  function repRunWho(c) {
    var w = c ? obxWho(c) : '';
    return w || (c && c.preview && str(c.preview.sender)) || 'the next conversation';
  }
  function repRenderRun(d) {
    var box = h('section', { class: 'reply-run', id: 'reply-run', 'aria-label': 'Reply run' });
    d.appendChild(box);
    /* A run that has not begun takes whatever is ready now (so it starts when a prepare finishes on this screen). */
    var waited = !!repRun && !repRun.keys.length;
    if (!repRun || waited) repRun = repNewRun();
    var n = repRun.keys.length;
    var top = h('div', { class: 'run-top' },
      h('p', { class: 'eyebrow', text: 'Reply run' }),
      n ? h('span', { class: 'run-count', id: 'run-count', 'aria-live': 'polite', text: repRun.i < n ? (repRun.i + 1) + ' of ' + n : n + ' of ' + n }) : null,
      h('button', { type: 'button', class: 'btn quiet run-leave', id: 'run-leave', onclick: function () { repLeaveRun(); } }, 'Leave the run'));
    box.appendChild(top);
    if (n) {
      var pips = h('div', { class: 'run-pips', 'aria-hidden': 'true' });
      for (var k = 0; k < n; k++) pips.appendChild(h('i', { class: k < repRun.i ? 'past' : k === repRun.i ? 'on' : '' }));
      box.appendChild(pips);
    }
    if (!n) { repRunEmpty(box); return; }
    if (waited) setTimeout(function () { var hd = $('#reply-run h1'); if (hd) { try { hd.focus({ preventScroll: true }); } catch (e) { /* ignore */ } } }, 0);
    if (repRun.i >= n) { repRunEnd(box); return; }
    var c = convs.get(repRun.keys[repRun.i]);
    if (!c) { repRunMove(1); return; }
    box.appendChild(convHead(c));
    /* Who wrote and what they asked: the brief's summary, then their newest message in full. */
    var p = c.preview || {};
    var ms = arr(c.thread && c.thread.messages), lastIn = null;
    for (var i = ms.length - 1; i >= 0; i--) if (ms[i] && !ms[i].is_owner) { lastIn = ms[i]; break; }
    var asked = str(p.text) && !isHidden(p.text);
    if (asked) box.appendChild(h('p', { class: 'run-ask', id: 'run-ask' }, h('span', { class: 'lbl', text: 'What ' + (repRunWho(c).split(' ')[0] || 'they') + ' asked' }), h('span', { text: str(p.text) })));
    /* With the brief's summary above it, their message starts folded to its first lines so the draft is in view
       at once; one tap opens the whole of it (and it stays open for this step). */
    if (lastIn) {
      var flat = str(lastIn.body_text).replace(/\s+/g, ' ').trim();
      var whole = !asked || isHidden(str(lastIn.body_text)) || repRun.openMsg === c.key || flat.length <= 60;
      var mEl = messageEl(lastIn, whole, 280);
      var wrap = h('div', { class: 'msgs run-msg' }, mEl);
      if (!whole && flat.length > 150) {
        wrap.appendChild(h('button', { type: 'button', class: 'btn quiet run-readall', id: 'run-readall', onclick: function () { repRun.openMsg = c.key; renderConv(); var b = $('#reply-run .run-msg .msg-h'); if (b) { try { b.focus({ preventScroll: true }); } catch (e) { /* ignore */ } } } },
          'Read the whole message'));
      }
      box.appendChild(wrap);
    }
    var body = h('div', { class: 'run-body' });
    convBody(body, c, { run: true, onQueued: function () { repRunMove(1, 'queued'); } });
    box.appendChild(body);
    var nav = h('div', { class: 'run-nav btnrow', role: 'group', 'aria-label': 'Move through the run' },
      repRun.i > 0 ? h('button', { type: 'button', class: 'btn quiet', id: 'run-back', onclick: function () { repRunMove(-1); } }, 'Back') : null,
      h('button', { type: 'button', class: 'btn', id: 'run-skip', onclick: function () { repRunMove(1, 'skip'); } }, icon('reply-skip', 'sm'), 'Skip'),
      h('button', { type: 'button', class: 'btn quiet', id: 'run-done', onclick: function () { repSetMark(c.key, { done: Date.now() }); repRunMove(1, 'done'); } }, 'Done, no reply needed'));
    box.appendChild(nav);
  }
  /* Nothing to step through yet: say why, and offer the one thing that changes it. */
  function repRunEmpty(box) {
    if (rep.op) {
      box.appendChild(h('h1', { class: 'duo', tabindex: '-1' }, duo('Getting', 'your replies ready')));
      box.appendChild(h('div', { class: 'progbox', id: 'run-prepprog' }, progressEl('prepare', rep.op, function () { if (rep.op) rep.op.ctrl.abort(); }, 'Stop')));
      box.appendChild(h('p', { class: 'muted small rep-honest', text: 'This is one engine run for all ' + numWord(rep.op.n).toLowerCase() + '. The run starts here when it finishes. Nothing is sent.' }));
      return;
    }
    var cands = repCandidates();
    var canPrepare = cands.length > 0 && !convNoDrafting;
    box.appendChild(h('h1', { class: 'duo', tabindex: '-1' }, canPrepare && !rep.result ? duo('Prepare', 'your replies first') : duo('Nothing', 'to step through')));
    if (rep.error) box.appendChild(errorBox(rep.error, repPrepare, 'Try again'));
    var said = rep.result ? repResultLine(rep.result) + ' ' : '';
    box.appendChild(h('p', { class: 'lede', id: 'run-empty', text: convNoDrafting ? convNoDrafting + ' Open each conversation from the list to write your own reply.'
      : cands.length ? said + 'One engine run opens the top ' + (cands.length === 1 ? 'conversation' : numWord(cands.length).toLowerCase() + ' conversations') + ' and drafts a reply to each in your voice. It usually takes a minute or two, and the run starts here when it is done. Nothing is sent without you.'
      : said + (repMailOpen().length ? 'Everything here has been prepared or opened. Open one from the list to finish it.' : 'No mail is waiting on you.') }));
    box.appendChild(h('div', { class: 'btnrow sect-sm' },
      canPrepare ? h('button', { type: 'button', class: 'btn primary', id: 'run-prepare', onclick: repPrepare }, icon('pen', 'sm'), 'Prepare my replies') : null,
      h('button', { type: 'button', class: 'btn' + (canPrepare ? ' quiet' : ' primary'), id: 'run-back-list', onclick: repLeaveRun }, 'Back to Replies')));
  }
  function repRunEnd(box) {
    box.appendChild(h('div', { class: 'run-end' }, sprig(),
      h('h1', { class: 'duo', tabindex: '-1', id: 'run-end' }, duo("That's", 'everyone')),
      h('p', { class: 'lede', text: repRunSummary() })));
    /* On a phone the list is out of sight, so the outbox is shown here; on wide screens it is in the list beside. */
    if (!wide.matches && obx.items.length) box.appendChild(obxEl());
    box.appendChild(h('div', { class: 'btnrow sect-sm' },
      h('button', { type: 'button', class: 'btn primary', id: 'run-finish', onclick: repLeaveRun }, 'Back to Replies'),
      repRun.keys.length ? h('button', { type: 'button', class: 'btn quiet', id: 'run-again', onclick: function () { repRun.i = 0; repRun.queued = repRun.skipped = repRun.done = 0; repRun.keys = repRun.keys.filter(function (k) { var c = convs.get(k); return c && c.sendState === 'idle' && !obxFor(k) && !repMark(k) && c.text.trim(); }); repRunMove(0); } }, 'Go through the skipped ones') : null));
  }
  function repRunSummary() {
    var r = repRun, bits = [];
    if (r.queued) bits.push(numWord(r.queued) + ' ' + plural(r.queued, 'reply is', 'replies are') + ' in the outbox, going out one at a time');
    if (r.skipped) bits.push(numWord(r.skipped).toLowerCase() + ' skipped');
    if (r.done) bits.push(numWord(r.done).toLowerCase() + ' marked done');
    return bits.length ? bits.join(', ') + '.' : 'You went through every prepared reply.';
  }
  function repLeaveRun() { convDepth = 0; location.hash = '#/replies'; }
