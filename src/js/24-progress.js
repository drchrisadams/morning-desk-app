  /* ---------------------------- shared pieces ---------------------------- */
  var PHASES = {
    search: ['Searching your mail', 'The engine is starting up, then it looks through your mail. This usually takes 20 to 60 seconds.'],
    thread: ['Opening the conversation', 'The engine is fetching the messages. This usually takes 20 to 60 seconds.'],
    draft: ['Writing a draft in your voice', 'The engine is reading the conversation and drafting. This usually takes 20 to 60 seconds.'],
    send: ['Sending your reply', 'Keep this open for a moment. This usually takes 20 to 60 seconds.'],
    refresh: ['Rebuilding your brief', 'The engine is reading every inbox and your calendars again. This usually takes a minute or two.'],
    status: ['Checking your setup', 'The engine is looking at each account and calendar. This usually takes 20 to 60 seconds.'],
    check: ['Checking with the engine', 'Looking for a confirmation of that send.'],
    calendar: ['Looking further ahead', 'The engine is reading your calendars for those days. This usually takes 20 to 60 seconds.'],
    calendar_prefs: ['Saving your calendar choices', 'The engine is saving them and redrawing the calendar. This usually takes 20 to 60 seconds.'],
    prepare: ['Preparing your replies', 'The engine is opening each conversation and drafting a reply. This usually takes a minute or two.']
  };
  /* Only a rebuild can wait (behind an earlier rebuild); everything else goes out at once. */
  var WAITING = ['Waiting for the earlier rebuild to finish', 'The engine rebuilds one brief at a time. This one starts the moment the last one is done.'];
  /* `op` is the operation's own record ({ started, waiting }), or just a start time. */
  function progressEl(kind, op, onCancel, cancelLabel) {
    var p = PHASES[kind];
    var started = typeof op === 'number' ? op : op.started;
    var waiting = typeof op === 'object' && !!op.waiting;
    return h('div', { class: 'progress' + (waiting ? ' waiting' : '') },
      h('span', { class: 'pulse', 'aria-hidden': 'true' }),
      h('div', null,
        h('div', { role: 'status', 'aria-live': 'polite' },
          h('div', { class: 'ptitle', text: waiting ? WAITING[0] : p[0] }),
          waiting ? h('div', { class: 'pdetail', text: WAITING[1] })
            : h('div', { class: 'pdetail', 'data-phase': kind, 'data-started': String(started), text: p[1] })),
        h('div', { class: 'prow' },
          waiting ? null : h('span', { class: 'elapsed', 'aria-hidden': 'true', 'data-started': String(started), text: elapsedText(started) }),
          onCancel ? h('button', { type: 'button', class: 'btn quiet', onclick: onCancel }, cancelLabel || 'Cancel') : null)));
  }
  function elapsedText(started) {
    var s = Math.max(0, Math.round((Date.now() - started) / 1000));
    return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + (s % 60) + ' s';
  }
  setInterval(function () {
    var nodes = document.querySelectorAll('.elapsed[data-started]');
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = elapsedText(parseInt(nodes[i].getAttribute('data-started'), 10));
    var ph = document.querySelectorAll('.pdetail[data-started]');
    for (var j = 0; j < ph.length; j++) {
      var el = ph[j];
      var secs = (Date.now() - parseInt(el.getAttribute('data-started'), 10)) / 1000;
      if (secs > 75 && !el.getAttribute('data-late')) {
        el.setAttribute('data-late', '1');
        el.textContent = 'Still working. Once in a while the engine takes a couple of minutes to wake up. I will wait up to four minutes.';
      }
    }
  }, 1000);

  function errorBox(err, onRetry, retryLabel, noSettingsButton) {
    err = asAppError(err);
    var row = h('div', { class: 'btnrow' });
    if (onRetry) row.appendChild(h('button', { type: 'button', class: 'btn', onclick: onRetry }, retryLabel || 'Try again'));
    if (err.go === 'settings' && !noSettingsButton) row.appendChild(h('button', { type: 'button', class: 'btn', onclick: function () { go('settings'); } }, 'Open Settings'));
    return h('div', { class: 'callout', role: 'alert' }, icon('warn'),
      h('div', { class: 'body' }, h('div', { text: err.message }), row.firstChild ? row : null));
  }

