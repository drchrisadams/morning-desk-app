  /* ---------------------------- Search ---------------------------- */
  registerTab({ key: 'search', label: 'Search', icon: 'search', order: 40, render: renderSearch });
  function recentSearches() { return arr(store.get('recent')).map(str).filter(Boolean).slice(0, 8); }
  /* Plain-language shortcuts for Gmail's search words. Tapping one adds it to the search box; tapping again takes it out. */
  var FILTERS = [
    ['Unread', 'is:unread'],
    ['From Paula', 'from:paula@weliveheretn.com'],
    ['Has attachment', 'has:attachment'],
    ['Last 7 days', 'newer_than:7d'],
    ['Sent by me', 'from:me']
  ];
  function hasWord(query, word) { return str(query).toLowerCase().split(/\s+/).indexOf(word) >= 0; }
  function toggleWord(query, word) {
    var parts = str(query).split(/\s+/).filter(Boolean);
    var at = parts.map(function (p) { return p.toLowerCase(); }).indexOf(word);
    if (at >= 0) parts.splice(at, 1); else parts.push(word);
    return parts.join(' ').slice(0, 200);
  }
  function runSearch(query, accountKey) {
    query = str(query).trim();
    var s = state.search;
    if (!query) return;
    if (s.op) s.op.ctrl.abort();
    s.query = query; s.account_key = accountKey || 'all'; s.ranQuery = query;
    var rec = recentSearches().filter(function (q) { return q.toLowerCase() !== query.toLowerCase(); });
    rec.unshift(query.slice(0, 120));
    store.set('recent', rec.slice(0, 8));
    var ctrl = new AbortController();
    var op = { ctrl: ctrl, started: Date.now(), waiting: false };
    s.op = op; s.status = 'loading'; s.error = null; s.results = []; s.notices = [];
    function paint() { if (state.tab === 'search') renderList(); }
    paint();
    runAction('search', { query: query, account_key: s.account_key, max: 25 }, { signal: ctrl.signal, op: op, onChange: paint }).then(function (res) {
      if (s.op !== op) return;
      s.op = null; s.status = 'done'; s.results = arr(res.results);
      s.notices = arr(res.notices).map(function (n) { return str(n).slice(0, 300); }).filter(Boolean).slice(0, 8);
      announce(s.results.length ? s.results.length + ' ' + plural(s.results.length, 'conversation', 'conversations') + ' found.' : 'No conversations found.');
      paint();
    }, function (e) {
      if (s.op !== op) return;
      s.op = null;
      if (e.kind === 'cancelled') s.status = 'idle';
      else { s.status = 'error'; s.error = asAppError(e); }
      paint();
    });
  }
  function renderSearch(v) {
    clear(v);
    var s = state.search;
    v.appendChild(h('p', { class: 'eyebrow', text: 'Search' }));
    v.appendChild(h('h1', { class: 'headline duo' }, duo('Find', 'any conversation')));
    if (!configured()) {
      v.appendChild(h('p', { class: 'lede', text: 'Connect this device in Settings first, then you can search all of your inboxes from here.' }));
      v.appendChild(h('div', { class: 'btnrow sect' }, h('button', { type: 'button', class: 'btn primary', onclick: function () { go('settings'); } }, 'Open Settings')));
      return;
    }
    var input = h('input', { class: 'input', id: 'q', type: 'search', name: 'q', value: s.query, placeholder: 'A name, an address, a few words', autocomplete: 'off', autocapitalize: 'none', enterkeyhint: 'search', maxlength: '200' });
    var sel = h('select', { class: 'input', id: 'qacct' }, h('option', { value: 'all', text: 'All accounts' }));
    acctList().forEach(function (a, i) { if (a.key) sel.appendChild(h('option', { value: a.key, text: a.label || 'Account ' + (i + 1) })); });
    sel.value = s.account_key;
    if (sel.value !== s.account_key) { sel.value = 'all'; s.account_key = 'all'; }
    var quick = h('div', { class: 'chips acts', id: 'filters', role: 'group', 'aria-label': 'Narrow the search' });
    var quickBtns = [];
    function syncQuick() { quickBtns.forEach(function (qb) { qb[0].setAttribute('aria-pressed', hasWord(input.value, qb[1]) ? 'true' : 'false'); }); }
    FILTERS.forEach(function (f) {
      var btn = chip(f[0], null, false, function () { input.value = toggleWord(input.value, f[1]); s.query = input.value; syncQuick(); });
      quickBtns.push([btn, f[1]]);
      quick.appendChild(btn);
    });
    syncQuick();
    var form = h('form', {
      class: 'searchform', role: 'search', novalidate: true,
      onsubmit: function (ev) { ev.preventDefault(); input.blur(); runSearch(input.value, sel.value); }
    },
      h('div', { class: 'field' }, h('label', { for: 'q', text: 'Search for' }), input, quick),
      h('div', { class: 'field' }, h('label', { for: 'qacct', text: 'Search in' }), sel),
      h('button', { type: 'submit', class: 'btn primary block', disabled: s.status === 'loading' }, icon('search'), 'Search'));
    input.addEventListener('input', function () { s.query = input.value; syncQuick(); });
    sel.addEventListener('change', function () { s.account_key = sel.value; });
    v.appendChild(form);

    var out = h('div', { id: 'results' });
    if (s.status === 'loading') {
      var where = s.account_key === 'all' ? 'all accounts' : (accountInfo(s.account_key).label || 'that account');
      out.appendChild(h('div', { class: 'progbox', id: 'searchprog' },
        progressEl('search', s.op, function () { s.op.ctrl.abort(); }, 'Cancel'),
        h('p', { class: 'small muted', text: 'Looking in ' + where + ' for “' + s.ranQuery + '”.' })));
    } else if (s.status === 'error') {
      out.appendChild(errorBox(s.error, function () { runSearch(s.ranQuery, s.account_key); }));
    } else if (s.status === 'done') {
      var res = h('div', { class: 'sect' });
      res.appendChild(h('div', { class: 'sect-h' }, h('h2', { class: 'duo' }, duo('Results', '')), h('span', { class: 'count', text: s.results.length + ' for “' + s.ranQuery + '”' })));
      if (arr(s.notices).length) {
        res.appendChild(h('div', { class: 'callout', id: 'searchnotices' }, icon('warn'),
          h('ul', { class: 'body' }, s.notices.map(function (n) { return h('li', { text: n }); }))));
      }
      if (!s.results.length) res.appendChild(emptyEl('Nothing turned up for that. Try a name or a single word.'));
      else res.appendChild(h('div', { class: 'items', id: 'reslist' }, s.results.map(resultCard)));
      out.appendChild(res);
    }
    if (s.status === 'idle' || s.status === 'done' || s.status === 'error') {
      var rec = recentSearches();
      if (rec.length) {
        var box = h('div', { class: 'sect' });
        box.appendChild(h('div', { class: 'sect-h' }, h('h2', { class: 'duo' }, duo('Recent', 'searches'))));
        box.appendChild(h('div', { class: 'chips acts', id: 'recent' }, rec.map(function (q) {
          return chip(q, null, false, function () { runSearch(q, s.account_key); });
        })));
        box.appendChild(h('button', { type: 'button', class: 'btn quiet small', onclick: function () { store.del('recent'); renderList(); } }, 'Clear recent searches'));
        out.appendChild(box);
      } else if (s.status === 'idle') {
        out.appendChild(h('div', { class: 'sect' }, emptyEl('Search any of your inboxes from here. Your recent searches will show up in this spot.')));
      }
    }
    v.appendChild(out);
  }
  function resultCard(r) {
    var key = str(r.account_key), tid = str(r.thread_id);
    var sender = str(r.sender_name) || str(r.sender_email) || 'Unknown sender';
    var bits = [];
    var n = parseInt(r.message_count, 10);
    if (r.unread) bits.push('unread');
    if (n > 1) bits.push(n + ' messages');
    if (r.replied) bits.push('you replied');
    return h('button', {
      type: 'button', class: 'item' + (r.unread ? ' unread' : ''), 'data-key': convKeyOf(key, tid),
      onclick: function () { openConv(key, tid, { subject: str(r.subject), sender: sender, sender_email: str(r.sender_email), text: str(r.snippet), account: str(r.account) }); }
    },
      h('span', { class: 'toprow' }, accountTag(key, str(r.account)), h('span', { class: 'when', text: relTime(r.date) })),
      h('span', { class: 'who', text: sender }),
      h('span', { class: 'subj', text: str(r.subject) || '(no subject)' }),
      summaryEl(str(r.snippet)),
      itemFoot(bits.map(function (b) { return h('span', { class: 'reason' + (b === 'unread' ? ' hot' : ''), text: b }); })));
  }

