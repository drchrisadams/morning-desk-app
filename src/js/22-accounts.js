  /* ---------------------------- links ---------------------------- */
  /* Built only from the fixed Gmail prefix plus encoded pieces. Never from a URL found in the data. */
  function gmailUrl(address, threadId) {
    address = str(address); threadId = str(threadId);
    if (!address || !threadId) return null;
    return GMAIL_PREFIX + encodeURIComponent(address) + '#all/' + encodeURIComponent(threadId);
  }
  function accountIndex(key) { var m = /^a(\d+)$/.exec(str(key)); return m ? parseInt(m[1], 10) : -1; }
  /*
    The mail accounts, from the brief (or, before the brief has loaded, from what this device remembers).
    Each entry's `account_key` is used when the brief gives one; only when it gives none at all do the keys
    fall back to position ("a0", "a1", ...).
  */
  function acctList() {
    var raw = state.brief ? arr(state.brief.accounts) : arr(store.get('accounts'));
    var keyed = raw.some(function (a) { return a && typeof a === 'object' && str(a.account_key); });
    return raw.map(function (a, i) {
      if (typeof a === 'string') return { key: 'a' + i, label: a, address: '', i: i };
      a = a || {};
      return { key: keyed ? str(a.account_key) : 'a' + i, label: str(a.label), address: str(a.address), i: i };
    });
  }
  function rememberAccounts() {
    store.set('accounts', acctList().slice(0, 8).map(function (a) { return { account_key: a.key, label: a.label.slice(0, 60) }; }));
  }
  function accountInfo(key) {
    key = str(key);
    var list = acctList();
    for (var i = 0; i < list.length; i++) if (key && list[i].key === key) return list[i];
    return { key: key, label: '', address: '', i: accountIndex(key) };
  }
  function accountTag(key, label) {
    var info = accountInfo(key);
    return h('span', { class: 'tag' }, h('span', { class: 'dot k' + (info.i >= 0 ? info.i % 4 : 0) }), h('span', { class: 't', text: label || info.label || 'Mail' }));
  }

