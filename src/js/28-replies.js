  /* ---------------------------- replies (CONTRACT-1.2 sections 7 and 10): prepare, text drafts ---------------------------- */
  var THREAD_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
  var ACCOUNT_KEY_RE = /^a[0-9]$/;
  /*
    MD.replies.prepare(items, opt): one prepare request for 1 to 8 conversations.
      items: [{ account_key, thread_id }]    opt: { draft: true (default) | false, signal, op, onChange }
    Resolves to the prepared list, in the order asked, each entry with every field present:
      { account_key, thread_id, status: 'ok' | 'error', error, thread (or null), draft (or null), draft_error }
    Rejects with an AppError when the request as a whole fails. One item failing never fails the others.
  */
  function prepareReplies(items, opt) {
    opt = opt || {};
    items = arr(items).map(function (it) { return { account_key: str(it && it.account_key), thread_id: str(it && it.thread_id) }; });
    if (!items.length || items.length > 8) return Promise.reject(new AppError('invalid', 'Prepare takes one to eight conversations at a time.'));
    if (items.some(function (it) { return !ACCOUNT_KEY_RE.test(it.account_key) || !THREAD_ID_RE.test(it.thread_id); })) {
      return Promise.reject(new AppError('invalid', 'One of those conversations cannot be prepared: its name is not one the engine knows.'));
    }
    var payload = { items: items };
    if (opt.draft === false) payload.draft = false;
    return runAction('prepare', payload, { signal: opt.signal, op: opt.op, onChange: opt.onChange }).then(function (res) {
      var got = objs(res.prepared);
      return items.map(function (it, i) {
        var p = got[i] && got[i].account_key === it.account_key && got[i].thread_id === it.thread_id ? got[i]
          : got.filter(function (g) { return g.account_key === it.account_key && g.thread_id === it.thread_id; })[0];
        if (!p) return { account_key: it.account_key, thread_id: it.thread_id, status: 'error', error: 'The engine did not answer for this conversation. Try it again.', thread: null, draft: null, draft_error: '' };
        return {
          account_key: it.account_key, thread_id: it.thread_id,
          status: p.status === 'ok' ? 'ok' : 'error', error: str(p.error),
          thread: obj(p.thread), draft: obj(p.draft), draft_error: str(p.draft_error)
        };
      });
    });
  }
  /* MD.replies.draftText({ account_key, thread_id, instructions, current_draft }, opt): a text-message reply
     (draft with as_text: true). Resolves to the draft object ({ text, subject: '', to: [], cc: [], voice, check }). */
  function draftText(p, opt) {
    p = p || {};
    var payload = { account_key: str(p.account_key), thread_id: str(p.thread_id), as_text: true };
    if (str(p.instructions)) payload.instructions = str(p.instructions);
    if (str(p.current_draft)) payload.current_draft = str(p.current_draft);
    return runAction('draft', payload, opt).then(function (res) {
      if (!obj(res.draft) || !str(res.draft.text).trim()) throw new AppError('badresult', 'The engine finished, but the draft came back empty. Try again, or write the reply yourself.');
      return res.draft;
    });
  }
  /* The address that opens Messages with a reply ready (CONTRACT-1.2 section 10): sms:<handle>&body=<text>.
     Returns '' when there is no handle (then copy the text instead: MD.ui.copyText). */
  function smsUrl(handle, text) {
    handle = str(handle).trim();
    /* A handle can be an email address (an iMessage contact, CONTRACT-1.2 section 10); kept as it is. */
    if (/^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/.test(handle)) return 'sms:' + handle + '&body=' + encodeURIComponent(str(text));
    handle = handle.replace(/[^0-9+]/g, '');
    if (!/^\+?[0-9]{3,15}$/.test(handle)) return '';
    return 'sms:' + handle + '&body=' + encodeURIComponent(str(text));
  }
  MD.replies = { prepare: prepareReplies, draftText: draftText, smsUrl: smsUrl };
