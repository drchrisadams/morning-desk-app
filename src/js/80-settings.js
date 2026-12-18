  /* ---------------------------- Settings ---------------------------- */
  /* Settings is the gear button at the right of the top bar (#btn-settings, CONTRACT-1.2 section 11), on phones and
     wide screens alike; the address is still #/settings. It fills the whole width on wide screens (single). */
  registerTab({ key: 'settings', label: 'Settings', icon: 'gear', order: 90, place: 'header', single: true, render: renderSettings });
  function enterDemo() { location.href = location.pathname + '?demo=1'; }
  function leaveDemo() { location.href = location.pathname; }
  function signOut() {
    store.signOutKeys().forEach(store.del);
    state.settings = null; state.brief = null; state.briefStatus = 'idle'; state.briefError = null;
    clearCalendarState();
    state.search = { query: '', account_key: 'all', status: 'idle', results: [], notices: [], error: null, op: null, ranQuery: '' };
    state.status = { op: null, engine: null, error: null };
    convs.clear(); state.convKey = null;
    MD.emit('signout', {});   /* modules drop what they hold in memory too: the outbox, prepared replies, text drafts */
    state.settingsMsg = { ok: true, text: 'Signed out. The token, drafts and recent searches are gone from this device.' };
    renderList(); renderConv();
  }
  function renderSettings(v) {
    clear(v);
    var s = state.settings || {};
    var first = !configured();
    v.appendChild(h('p', { class: 'eyebrow', text: 'Settings' }));
    if (DEMO) {
      v.appendChild(h('h1', { class: 'headline duo' }, duo('You are in', 'the demo')));
      v.appendChild(h('p', { class: 'lede', text: 'Everything here is made up: the people, the mail, the calendar. Nothing is read from a real account and nothing is ever sent.' }));
      v.appendChild(h('div', { class: 'btnrow sect' }, h('button', { type: 'button', class: 'btn primary', id: 'leavedemo', onclick: leaveDemo }, 'Leave the demo')));
      v.appendChild(introLink());
      v.appendChild(stgCalendarsSection());
      v.appendChild(statusSection());
      v.appendChild(themeSection());
      v.appendChild(aboutEl());
      stgAfterPaint();
      return;
    }
    v.appendChild(h('h1', { class: 'headline duo' }, first ? duo('Welcome', 'to your morning desk') : duo('This', 'device')));
    v.appendChild(h('p', { class: 'lede', text: first
      ? 'Connect this device once. After that, your morning brief opens here, and you can search, draft and reply from any of your inboxes.'
      : 'Where this app finds your brief and your engine.' }));
    if (first) {
      v.appendChild(h('div', { class: 'btnrow', id: 'firstrun' }, h('button', { type: 'button', class: 'btn quiet arrow', id: 'trydemo', onclick: enterDemo }, 'Try the demo first')));
      /* On an iPhone or iPad, in a Safari tab (navigator.standalone is false only there): the Home Screen app keeps
         its own storage, so what is typed here would have to be typed again. Say so before he types the token. */
      if (navigator.standalone === false) {
        v.appendChild(h('div', { class: 'callout plain', id: 'homefirst' }, icon('info'), h('div', { class: 'body' },
          h('div', { class: 'lbl', text: 'On your iPhone, do this first' }),
          h('div', { text: 'Add Morning Desk to your Home Screen, open it from its icon, and enter these settings there. Safari and the Home Screen app keep separate storage, so settings typed on this page would not carry over.' }),
          h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'btn quiet arrow', id: 'homefirst-how', onclick: function () { openIntro(INTRO.length - 1); } }, 'Show me how')))));
      }
    }
    if (!store.persistent()) {
      v.appendChild(h('div', { class: 'callout', id: 'memnote' }, icon('info'), h('div', { class: 'body', text: 'This browser is not letting me save anything (private browsing does that), so these settings will last only until this page is closed.' })));
    }

    var owner = h('input', { class: 'input', id: 's-owner', type: 'text', value: str(s.owner), autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', placeholder: 'your GitHub username' });
    var repo = h('input', { class: 'input', id: 's-repo', type: 'text', value: str(s.repo), autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', placeholder: 'morning-desk' });
    var br = h('input', { class: 'input', id: 's-branch', type: 'text', value: str(s.branch) || 'main', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false' });
    var token = h('input', { class: 'input', id: 's-token', type: 'password', value: str(s.token), autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', placeholder: 'github_pat_...' });
    var showBtn = h('button', { type: 'button', class: 'btn', id: 's-show', 'aria-pressed': 'false', 'aria-controls': 's-token', onclick: function () {
      var show = token.type === 'password';
      token.type = show ? 'text' : 'password';
      showBtn.textContent = show ? 'Hide' : 'Show';
      showBtn.setAttribute('aria-pressed', show ? 'true' : 'false');
    } }, 'Show');
    var msg = h('div', { id: 's-msg', role: 'status', 'aria-live': 'polite' });
    function showMsg() {
      clear(msg);
      var m = state.settingsMsg;
      if (!m) return;
      if (m.error) msg.appendChild(errorBox(m.error, null, null, true));
      else msg.appendChild(h('div', { class: 'callout ok' }, icon(m.ok ? 'check' : 'info'), h('div', { class: 'body', text: m.text })));
    }
    function read() {
      var o = owner.value.trim(), r = repo.value.trim();
      var m = /github\.com\/([^/\s]+)\/([^/\s#?]+)/.exec(o) || /github\.com\/([^/\s]+)\/([^/\s#?]+)/.exec(r) || /^([^/\s]+)\/([^/\s]+)$/.exec(r) || /^([^/\s]+)\/([^/\s]+)$/.exec(o);
      if (m) { o = m[1]; r = m[2].replace(/\.git$/, ''); owner.value = o; repo.value = r; }
      return { owner: o, repo: r, branch: br.value.trim() || 'main', token: token.value.replace(/\s+/g, '') };
    }
    function validate(x) {
      if (!x.owner || !x.repo) return 'Fill in the GitHub owner and the repository name.';
      if (!/^[A-Za-z0-9_.-]+$/.test(x.owner) || !/^[A-Za-z0-9_.-]+$/.test(x.repo)) return 'The owner and repository names can only have letters, numbers, dashes, dots and underscores.';
      if (!/^[A-Za-z0-9_.\/-]+$/.test(x.branch)) return 'That branch name does not look right. It is usually main.';
      if (!x.token) return 'Paste the access token.';
      if (!/^[A-Za-z0-9_]+$/.test(x.token)) return 'That does not look like a GitHub token. Copy it again and paste the whole thing.';
      return '';
    }
    function save() {
      var x = read();
      var bad = validate(x);
      if (bad) { state.settingsMsg = { text: bad }; showMsg(); return null; }
      var changed = !state.settings || state.settings.owner !== x.owner || state.settings.repo !== x.repo || state.settings.branch !== x.branch;
      state.settings = x;
      store.set('settings', x);
      if (changed) { state.brief = null; state.briefStatus = 'idle'; convs.clear(); state.convKey = null; state.status = { op: null, engine: null, error: null }; clearCalendarState(); }
      return x;
    }
    var testBtn = h('button', { type: 'button', class: 'btn primary', id: 's-test', onclick: function () {
      if (state.testing) return;
      if (!save()) return;
      state.testing = true; testBtn.disabled = true; testBtn.textContent = 'Testing';
      state.settingsMsg = { text: 'Reading your brief from GitHub.' }; showMsg();
      fetchBrief().then(function (data) {
        state.brief = normalizeBrief(data); state.briefStatus = 'ok'; state.briefError = null;
        rememberAccounts();
        loadCalendar();
        var gen = parseDate(data.generated_at);
        state.settingsMsg = { ok: true, text: 'Connected. Your brief was last built ' + (gen ? fmtShortDay(gen) + ' at ' + fmtTime(gen) : 'recently') + '. Open Today to see it.' };
      }, function (e) {
        state.settingsMsg = { error: asAppError(e) };
      }).then(function () {
        state.testing = false;
        if (state.tab === 'settings') renderList();
      });
    } }, 'Test connection');
    var saveBtn = h('button', { type: 'button', class: 'btn', id: 's-save', onclick: function () {
      if (save()) { state.settingsMsg = { ok: true, text: store.persistent() ? 'Saved on this device.' : 'Saved for now, until this page is closed.' }; renderList(); loadBrief(); }
    } }, 'Save');

    v.appendChild(h('form', { class: 'sect', id: 'settingsform', novalidate: true, autocomplete: 'off', onsubmit: function (ev) { ev.preventDefault(); } },
      h('div', { class: 'sect-h' }, h('h2', { class: 'duo' }, duo('The', 'connection'))),
      h('div', { class: 'field' }, h('label', { for: 's-owner', text: 'GitHub owner' }), owner, h('div', { class: 'hint', text: 'The account that owns your private engine repository.' })),
      h('div', { class: 'field' }, h('label', { for: 's-repo', text: 'Repository name' }), repo),
      h('div', { class: 'field' }, h('label', { for: 's-branch', text: 'Branch' }), br, h('div', { class: 'hint', text: 'Leave this as main unless you were told otherwise.' })),
      h('div', { class: 'field' }, h('label', { for: 's-token', text: 'Access token' }), h('div', { class: 'inrow' }, token, showBtn),
        h('div', { class: 'hint', text: 'The token is a key that lets this app read your morning brief and ask your private engine to search, draft and send. It is saved only on this device and is sent only to api.github.com. This app never talks to Google.' })),
      h('div', { class: 'btnrow field' }, testBtn, saveBtn),
      msg));
    showMsg();

    if (!first) v.appendChild(introLink());
    if (!first) v.appendChild(stgCalendarsSection());
    if (!first) v.appendChild(statusSection());
    v.appendChild(themeSection());

    v.appendChild(h('div', { class: 'sect' },
      h('div', { class: 'sect-h' }, h('h2', { class: 'duo' }, duo('Making', 'the token'))),
      h('ol', { class: 'steps' },
        h('li', { text: 'On GitHub, open Settings, Developer settings, Personal access tokens, Fine-grained tokens.' }),
        h('li', { text: 'Generate a new token and give it access to only your engine repository.' }),
        h('li', { text: 'Under Repository permissions, set Actions to Read and write, and Contents to Read-only. Nothing else.' }),
        h('li', { text: 'Copy the token and paste it above. If it ever leaks, delete it on GitHub and make a new one.' }))));

    if (!first) {
      v.appendChild(h('div', { class: 'sect' },
        h('div', { class: 'sect-h' }, h('h2', { class: 'duo' }, duo('Sign', 'out'))),
        h('p', { class: 'small muted', text: 'Removes the token, your unsent replies, the outbox and recent searches from this device. Nothing changes on GitHub or in your mail.' }),
        h('div', { class: 'btnrow field' }, h('button', { type: 'button', class: 'btn danger', id: 's-signout', onclick: signOut }, 'Sign out of this device'))));
    }
    if (first) v.appendChild(introLink());
    v.appendChild(aboutEl());
    stgAfterPaint();
  }
  /* A link from another screen can ask Settings to open at one of its sections (state.stgScrollTo: an element id). */
  function stgAfterPaint() {
    var id = state.stgScrollTo;
    if (!id) return;
    state.stgScrollTo = '';
    setTimeout(function () {
      var t = document.getElementById(id);
      if (!t) return;
      t.setAttribute('tabindex', '-1');
      try { t.scrollIntoView(); t.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }, 0);
  }
  /* "How this works": the daily rhythm guide (84-intro.js), the same one that opens on first use. */
  function introLink() {
    return h('div', { class: 'sect howto', id: 'howto' },
      h('div', { class: 'sect-h' }, h('h2', { class: 'duo' }, duo('How', 'this works'))),
      h('p', { class: 'small muted', text: 'Three short visits a day: what to look at in the morning, at midday and late in the afternoon, and the promises this app keeps.' }),
      h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'btn quiet arrow', id: 'showintro', onclick: function () { openIntro(0); } }, 'Read the guide')));
  }
  function aboutEl() {
    return h('div', { class: 'about' }, sprig(), h('p', { text: 'We Live Here TN: Morning Desk. A private tool. Nothing is sent without your say-so.' }));
  }

  /* ----- Settings: the palette picker ----- */
  var THEMES = [
    ['wlh', 'We Live Here', 'The brand: forest, parchment, garnet, rose gold'],
    ['pasture', 'Pasture', 'Spring grass, fence-board cream, red clay'],
    ['creek', 'Limestone Creek', 'Wet stone, moss, pale limestone'],
    ['oak', 'Autumn Oak', 'Russet leaf, ochre, bark, parchment'],
    ['winter', 'Winter Field', 'Frost, straw, dusk slate'],
    ['redbud', 'Redbud', 'Redbud blossom, new leaf, spring cloud']
  ];
  function currentTheme() { return document.documentElement.getAttribute('data-theme') || 'wlh'; }
  function repaintBar() { if (typeof window.mdPaint === 'function') window.mdPaint(); }
  function setTheme(id) {
    document.documentElement.setAttribute('data-theme', id);
    try { localStorage.setItem('md.theme', id); } catch (e) { /* it still applies until the page is closed */ }
    repaintBar();
  }
  function themeSection() {
    var cur = currentTheme();
    var box = h('div', { class: 'themes', id: 'themes', role: 'group', 'aria-label': 'Color palette' });
    var btns = [];
    THEMES.forEach(function (t) {
      /* data-theme on the button gives it that palette's own colors, so each one is a true preview. */
      var b = h('button', { type: 'button', class: 'themeopt', 'data-theme': t[0], 'aria-pressed': t[0] === cur ? 'true' : 'false', onclick: function () {
        setTheme(t[0]);
        btns.forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        announce(t[1] + ' colors are on.');
      } },
        h('span', { class: 'swatch', 'aria-hidden': 'true' }, h('i', { class: 's0' }), h('i', { class: 's1' }), h('i', { class: 's2' }), h('i', { class: 's3' })),
        h('span', null, h('span', { class: 'nm', text: t[1] }), h('span', { class: 'nt', text: t[2] }),
          h('span', { class: 'dots', 'aria-hidden': 'true' }, [0, 1, 2, 3].map(function (i) { return h('span', { class: 'dot k' + i }); }))),
        h('span', { class: 'pick' }, icon('check')));
      btns.push(b);
      box.appendChild(b);
    });
    return h('div', { class: 'sect' },
      h('div', { class: 'sect-h' }, h('h2', { class: 'duo' }, duo('Colors', 'and palettes'))),
      h('p', { class: 'small muted', text: 'We Live Here is the brand palette. The other five are taken from the Middle Tennessee landscape. Each follows your phone into dark mode.' }),
      box);
  }

  /* ----- Settings: ask the engine how its own setup looks ----- */
  function paintStatus() {
    var box = document.getElementById('statusbox');
    if (box) fillStatus(box);
  }
  function fillStatus(box) {
    clear(box);
    var st = state.status;
    if (st.op) {
      box.appendChild(h('div', { class: 'progbox', id: 'statusprog' }, progressEl('status', st.op, function () { st.op.ctrl.abort(); }, 'Cancel')));
      return;
    }
    box.appendChild(h('div', { class: 'btnrow field' }, h('button', { type: 'button', class: 'btn', id: 'checksetup', onclick: checkSetup }, st.engine ? 'Check again' : 'Check setup')));
    if (st.error) box.appendChild(errorBox(st.error, null, null, true));
    else if (st.engine) box.appendChild(statusList(st.engine));
  }
  function statusSection() {
    var box = h('div', { id: 'statusbox' });
    var sec = h('div', { class: 'sect' },
      h('div', { class: 'sect-h' }, h('h2', { class: 'duo' }, duo('Engine', 'setup'))),
      h('p', { class: 'small muted', text: 'Asks your engine whether each mail account and calendar is still signed in, and whether sending and drafting are ready.' }),
      box);
    fillStatus(box);
    return sec;
  }
  function checkSetup() {
    var st = state.status;
    if (st.op) return;
    var ctrl = new AbortController();
    var op = { ctrl: ctrl, started: Date.now(), waiting: false };
    st.op = op; st.error = null;
    paintStatus();
    runAction('status', {}, { signal: ctrl.signal, op: op, onChange: paintStatus }).then(function (res) {
      if (st.op !== op) return;
      st.op = null;
      if (res.engine && typeof res.engine === 'object') { st.engine = res.engine; announce('Setup checked.'); }
      else st.error = new AppError('badresult', 'The engine answered, but without a setup report. It may need updating.');
      paintStatus();
    }, function (e) {
      if (st.op !== op) return;
      st.op = null;
      if (e.kind !== 'cancelled') st.error = asAppError(e);
      paintStatus();
    });
  }
  function statusList(en) {
    var ul = h('ul', { class: 'checklist', id: 'checklist' });
    var bad = 0;
    function row(ok, label, detail) {
      if (!ok) bad++;
      ul.appendChild(h('li', { class: ok ? 'ok' : 'bad' }, icon(ok ? 'check' : 'warn'),
        h('div', null, h('span', { class: 'cl', text: label }), h('span', { class: 'sr', text: ok ? ': fine. ' : ': needs attention. ' }), h('span', { class: 'cd', text: detail }))));
    }
    function group(text) { ul.appendChild(h('li', { class: 'grp' }, h('span', { class: 'eyebrow', text: text }))); }
    function why(x) { var p = str(x && x.problem).trim().slice(0, 300); return p ? ' ' + p : ''; }
    group('Engine');
    row(true, 'Engine', 'Answering' + (str(en.version) ? ', version ' + str(en.version).slice(0, 40) : '') + '.');
    row(en.sending === true, 'Sending', en.sending === true ? 'Turned on. A reply still goes out only after you confirm it.' : 'Turned off in config.json. You can read and draft, but nothing can be sent.');
    row(en.drafting === true, 'Drafting', en.drafting === true ? 'Ready to write drafts in your voice.' : 'Drafting is not set up yet. You can still write replies yourself.');
    var accounts = arr(en.accounts);
    if (accounts.length) group('Mail accounts');
    accounts.forEach(function (a) {
      a = a || {};
      var name = (str(a.label) || str(a.account_key) || 'Account') + (str(a.address) ? ' (' + str(a.address) + ')' : '');
      if (a.connected !== true) row(false, name, 'Needs sign-in again.' + why(a));
      else if (a.can_send !== true) row(false, name, 'Connected, but it cannot send yet.' + (why(a) || ' Run the sign-in helper again for this account.'));
      else row(!why(a), name, 'Connected.' + why(a));
    });
    /* 1.2 engines list every calendar source, each with its lane; 1.1 engines only the extra calendars. */
    var cals = arr(en.calendars);
    var perSource = cals.some(function (c) { return c && typeof c.lane === 'string'; });
    if (cals.length) group(perSource ? 'Calendars' : 'Other calendars');
    cals.forEach(function (c) {
      c = c || {};
      var lane = str(c.lane);
      var where = !lane ? '' : lane === 'hidden' ? ' Hidden from your board.' : lane === 'other' ? ' Not on a lane yet.' : ' On the ' + stgLaneLabel(lane) + ' lane.';
      /* a 1.2 engine says in its own sentence why a calendar could not be read (a feed has no sign-in) */
      if (c.connected !== true) row(false, str(c.label) || 'Calendar', (perSource && why(c) ? why(c).slice(1) : 'Needs sign-in again.' + why(c)) + where);
      else row(!why(c), str(c.label) || 'Calendar', 'Connected.' + why(c) + where);
    });
    var sum = h('div', { class: 'callout ' + (bad ? '' : 'ok'), id: 'statussum' }, icon(bad ? 'warn' : 'check'),
      h('div', { class: 'body', text: bad ? numWord(bad) + ' ' + plural(bad, 'thing needs', 'things need') + ' attention. The details are below.' : 'Everything is connected and ready.' }));
    return h('div', null, sum, ul);
  }


  /* ----- Settings: Calendars (CONTRACT-1.2 sections 2, 6 and 11): every source with its lane picker ----- */
  /* Changes go through MD.calendar.savePrefs({ assignments }): the board in state changes at once, and the choice is
     sent to the engine in the background (one calendar_prefs for changes made close together). */
  var STG_ROLES = {
    mine: 'Your own commitments. Part of your day, and counted when overlaps and open time are worked out.',
    joint: 'Things you and {partner} are both due at. Part of your day, and of {partner}’s.',
    family: 'Family events. Part of your day, so someone is free for them.',
    info: '{partner}’s own calendar, shown for information only. Never counted as your commitment.'
  };
  var STG_PROVIDERS = { google: 'Google', icloud: 'iCloud', ics: 'Calendar feeds' };
  function stgLaneLabel(key) {
    var l = state.calendar ? calLane(key) : null;
    if (l) return l.label;
    var bl = arr(state.brief && state.brief.lanes).filter(function (x) { return x && x.key === key; })[0];
    return bl ? str(bl.label) : key === 'other' ? 'Other' : key === 'hidden' ? 'Hidden' : key;
  }
  function stgCalendarsSection() {
    var box = h('div', { id: 'calendars-box' });
    var sec = h('section', { class: 'sect calendars', 'aria-labelledby': 'h-cals' },
      h('div', { class: 'sect-h' }, h('h2', { class: 'duo', id: 'h-cals' }, duo('Your', 'calendars'))),
      h('p', { class: 'small muted', text: 'Every calendar the engine reads, and the lane each one sits on. Calendars are only ever read; a choice here changes how your day is shown, never the calendar itself.' }),
      box);
    stgFillCalendars(box);
    return sec;
  }
  function stgPaintCalendars() {
    var box = document.getElementById('calendars-box');
    if (!box) return;
    var focused = document.activeElement && box.contains(document.activeElement) && document.activeElement.closest ? document.activeElement.closest('[data-source-key]') : null;
    var key = focused ? focused.getAttribute('data-source-key') : '';
    stgFillCalendars(box);
    if (key) { var sel = box.querySelector('.cal-source[data-source-key="' + key + '"] select'); if (sel) { try { sel.focus({ preventScroll: true }); } catch (e) { /* ignore */ } } }
  }
  MD.on('calendar', function (d) { if (state.tab === 'settings' && (!d || d.source !== 'range')) stgPaintCalendars(); });
  MD.on('prefs', function () { if (state.tab === 'settings') stgPaintCalendars(); });
  function stgFillCalendars(box) {
    clear(box);
    var cal = state.calendar;
    if (!cal) {
      box.appendChild(h('p', { class: 'small', id: 'calendars-none', text: state.calendarStatus === 'loading' ? 'Reading your calendars.'
        : 'Your calendars are not on one board yet. They arrive with the next brief, or tap Rebuild now on Today.' }));
      return;
    }
    var partner = MD.calendar.partner(cal);
    /* the five lanes, in plain words */
    var lanes = cal.lanes.filter(function (l) { return l.key !== 'other'; });
    box.appendChild(h('dl', { class: 'lane-roles', id: 'lane-roles' }, lanes.map(function (l) {
      var text = (STG_ROLES[l.role] || 'A lane of its own.').replace(/\{partner\}/g, partner);
      if (l.role !== 'info' && !l.in_my_day) text += ' Kept out of My day.';
      return [h('dt', null, laneTag(l.key, cal)), h('dd', { text: text })];
    })));
    /* the sources, grouped by where they live */
    var groups = [], byName = {};
    cal.sources.forEach(function (s) {
      var name = s.provider === 'google' ? 'Google' + (s.account ? ': ' + s.account : '') : STG_PROVIDERS[s.provider] || 'Other calendars';
      if (!byName[name]) { byName[name] = { name: name, items: [] }; groups.push(byName[name]); }
      byName[name].items.push(s);
    });
    var order = { google: 0, icloud: 1, ics: 2 };
    groups.sort(function (a, b) { return (order[a.items[0].provider] == null ? 3 : order[a.items[0].provider]) - (order[b.items[0].provider] == null ? 3 : order[b.items[0].provider]); });
    var list = h('div', { id: 'calendars-list', class: 'cal-sources' });
    if (!groups.length) list.appendChild(h('p', { class: 'small muted', text: 'The engine did not find any calendars.' }));
    groups.forEach(function (g) {
      list.appendChild(h('h3', { class: 'myd-h cal-group', text: g.name }));
      g.items.forEach(function (s) { list.appendChild(stgSourceRow(s, cal)); });
    });
    box.appendChild(list);
    if (state.prefsSave.error) box.appendChild(errorBox(state.prefsSave.error));
    else if (state.prefsSave.pending) box.appendChild(h('p', { class: 'small muted', id: 'cal-saving', role: 'status', text: 'Changed here at once. Saving it with your engine in the background.' }));
    /* titles that are never flagged */
    var muted = arr(cal.prefs.muted);
    var mbox = h('div', { class: 'muted-titles', id: 'muted-titles' }, h('h3', { class: 'myd-h', text: 'Never flagged' }));
    if (!muted.length) mbox.appendChild(h('p', { class: 'small muted', text: 'Nothing is muted. Every event can be flagged in an overlap.' }));
    else {
      mbox.appendChild(h('p', { class: 'small muted', text: MD.calendar.WORDS.mutedNote }));
      mbox.appendChild(h('ul', { class: 'mute-list' }, muted.map(function (t) {
        var shown = MD.calendar.mutedTitle(t, [cal]);   /* the same words the Calendar tab shows for it */
        return h('li', { 'data-title': t }, h('span', { class: 'mt', text: shown }),
          h('button', { type: 'button', class: 'btn quiet', 'aria-label': 'Flag ' + shown + ' again', onclick: function () { MD.calendar.savePrefs({ unmute: [t] }); announce(shown + ' can be flagged again.'); } }, MD.calendar.WORDS.unmute));
      })));
    }
    box.appendChild(mbox);
  }
  function stgSourceRow(s, cal) {
    var id = 'lane-' + s.key;
    var sel = h('select', { class: 'input', id: id, 'aria-describedby': 'src-d-' + s.key, onchange: function () {
      var v = sel.value;
      MD.calendar.savePrefs({ assignments: (function () { var o = {}; o[s.key] = v; return o; })() }).then(function (r) { if (!r.ok) stgPaintCalendars(); });
      announce(s.name + ' is now ' + (v === 'hidden' ? 'hidden.' : v === 'other' ? 'off the board, under Other.' : 'on the ' + stgLaneLabel(v) + ' lane.'));
    } });
    cal.lanes.filter(function (l) { return l.key !== 'other'; }).forEach(function (l) { sel.appendChild(h('option', { value: l.key, text: l.label, selected: s.lane === l.key })); });
    sel.appendChild(h('option', { value: 'other', text: 'Other', selected: s.lane === 'other' }));
    sel.appendChild(h('option', { value: 'hidden', text: 'Hidden', selected: s.lane === 'hidden' }));
    sel.value = s.lane;
    var detail = s.lane === 'hidden' ? 'Hidden. Its events are left out.' : s.lane === 'other' ? 'Under Other, kept out of your day until you give it a lane.' : s.count + ' ' + plural(s.count, 'event', 'events') + ' on the board' + (s.read_only ? ', read only' : '') + '.';
    return h('div', { class: 'cal-source' + (s.ok ? '' : ' bad'), 'data-source-key': s.key, 'data-lane': s.lane },
      h('div', { class: 'cs-main' },
        h('label', { class: 'cs-name', for: id }, h('span', { class: 'sr', text: 'Lane for ' }), s.name || 'Calendar'),
        h('p', { class: 'cs-detail', id: 'src-d-' + s.key, text: detail }),
        s.ok ? null : h('p', { class: 'cs-problem' }, icon('warn', 'sm'), h('span', { text: s.problem || 'This calendar could not be read.' }))),
      h('div', { class: 'cs-pick' }, sel));
  }
