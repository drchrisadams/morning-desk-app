  /* ---------------------------- shared UI pieces (MD.ui; src/README.md "Shared UI") ---------------------------- */
  /* A text chip (filters, quick actions). dotIndex colors a small dot before the label. */
  function chip(label, n, pressed, onClick, dotIndex) {
    return h('button', { type: 'button', class: 'chip', 'aria-pressed': pressed ? 'true' : 'false', onclick: onClick },
      dotIndex != null ? h('span', { class: 'dot k' + (dotIndex % 4) }) : null,
      h('span', { class: 'l', text: label }),
      n != null ? h('span', { class: 'n', text: String(n) }) : null);
  }
  /* ----- sheets: one at a time, in #sheetroot; Escape and the scrim close them; focus is trapped and given back ----- */
  /* Where and when the last press landed. A sheet that asks for a confirmation uses it to tell a double tap on the
     button that opened it from a deliberate second press (see sendSheet in 62-send.js). */
  var lastPress = { x: -1, y: -1, t: 0 };
  document.addEventListener('click', function (ev) { lastPress = { x: ev.clientX, y: ev.clientY, t: Date.now(), key: ev.detail === 0 }; }, true);
  var sheetReturnFocus = null;
  var sheetCleanup = null;
  function closeSheet() {
    clear($('#sheetroot'));
    document.removeEventListener('keydown', sheetKeys, true);
    if (sheetCleanup) { sheetCleanup(); sheetCleanup = null; }
    if (sheetReturnFocus && sheetReturnFocus.isConnected) { try { sheetReturnFocus.focus(); } catch (e) { /* ignore */ } }
    sheetReturnFocus = null;
  }
  function mountSheet(sheet, focusEl, again) {
    if (!again) sheetReturnFocus = document.activeElement;
    if (sheetCleanup) { sheetCleanup(); sheetCleanup = null; }
    var scrim = h('div', { class: 'scrim', onclick: function (ev) { if (ev.target === scrim) closeSheet(); } }, sheet);
    if (again) { scrim.style.animation = 'none'; sheet.style.animation = 'none'; }
    clear($('#sheetroot')).appendChild(scrim);
    document.removeEventListener('keydown', sheetKeys, true);
    document.addEventListener('keydown', sheetKeys, true);
    try { focusEl.focus(); } catch (e) { /* ignore */ }
  }
  function sheetKeys(ev) {
    if (ev.key === 'Escape') { ev.preventDefault(); closeSheet(); return; }
    if (ev.key !== 'Tab') return;
    var sheet = $('#sheetroot .sheet');
    if (!sheet) return;
    var f = sheet.querySelectorAll('button:not([disabled]), [tabindex]');
    var first = f[0], last = f[f.length - 1];
    if (!sheet.contains(document.activeElement)) { ev.preventDefault(); first.focus(); }
    else if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
  }
  /*
    A confirm sheet: a short question with two buttons. opts: { eyebrow, title: [serif words, CAPS WORDS], text,
    content (nodes), confirmLabel, cancelLabel, danger (the confirm button in the warning ink), onConfirm, onCancel, id }.
    Returns a function that closes it. The confirm button runs onConfirm once, after the sheet has closed.
  */
  function confirmSheet(opts) {
    opts = opts || {};
    var t = arr(opts.title);
    var title = h('h2', { class: 'duo', id: 'sheettitle', tabindex: '-1' }, duo(str(t[0]) || 'Are you sure', str(t[1])));
    var done = false;
    var yes = h('button', { type: 'button', class: 'btn primary' + (opts.danger ? ' danger' : ''), id: 'confirmyes', onclick: function () {
      if (done) return; done = true; closeSheet(); if (opts.onConfirm) opts.onConfirm();
    } }, str(opts.confirmLabel) || 'Yes');
    var no = h('button', { type: 'button', class: 'btn', id: 'confirmno', onclick: function () { closeSheet(); if (opts.onCancel) opts.onCancel(); } }, str(opts.cancelLabel) || 'Cancel');
    var sheet = h('div', { class: 'sheet', id: str(opts.id) || 'confirmsheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sheettitle' },
      opts.eyebrow ? h('p', { class: 'eyebrow', text: opts.eyebrow }) : null,
      title,
      opts.text ? h('p', { class: 'lede', text: opts.text }) : null,
      opts.content || null,
      h('div', { class: 'btnrow' }, no, yes));
    mountSheet(sheet, title);
    return closeSheet;
  }
  /*
    A banner (the app's callout): banner({ kind: 'warn' | 'info' | 'ok' | 'plain', text, items: [strings], title,
    actions: [{ label, onClick, primary, id }], id, alert }). 'warn' uses the warning colors; 'ok' and 'plain' are quiet.
  */
  function banner(opts) {
    opts = opts || {};
    var kind = opts.kind || 'info';
    var cls = 'callout' + (kind === 'ok' ? ' ok' : kind === 'plain' || kind === 'info' ? ' plain' : '');
    var row = arr(opts.actions).length ? h('div', { class: 'btnrow' }, arr(opts.actions).map(function (a) {
      return h('button', { type: 'button', class: 'btn' + (a.primary ? ' primary' : ''), id: a.id || null, onclick: a.onClick }, str(a.label));
    })) : null;
    return h('div', { class: cls, id: opts.id || null, role: opts.alert ? 'alert' : null },
      icon(kind === 'warn' ? 'warn' : kind === 'ok' ? 'check' : 'info'),
      h('div', { class: 'body' },
        opts.title ? h('div', { class: 'lbl', text: opts.title }) : null,
        opts.text ? h('div', { text: opts.text }) : null,
        arr(opts.items).length ? h('ul', null, arr(opts.items).map(function (x) { return h('li', { text: str(x) }); })) : null,
        row));
  }
  /*
    The class of a lane's dot, from the lane's place in the calendar's lanes list (MD.calendar.laneIndex(key)).
    The owner's own lanes (mine, joint, family) take the four dot colors in order, and the same colors as rings
    from the fifth on. The partner's lane (role info) is a quiet ring in the secondary ink: it is there for
    information. "other" (and anything unknown, index -1) is a small hollow square in the outline color.
    With the default lanes: Chris, FPSH, WLHTN, Family are the four colors; Paula is the quiet ring.
  */
  function laneDotClass(index, cal) {
    if (index < 0) return 'dot none';
    cal = cal || state.calendar;
    var lanes = cal ? arr(cal.lanes) : arr(state.brief && state.brief.lanes);
    var lane = lanes[index];
    if (lane && lane.role === 'info') return 'dot ring info';
    if (lane && (lane.key === 'other' || lane.role === 'other')) return 'dot none';
    var n = index;
    if (lanes.length) { n = 0; for (var i = 0; i < index && i < lanes.length; i++) if (lanes[i] && lanes[i].role !== 'info' && lanes[i].key !== 'other') n++; }
    return 'dot k' + (n % 4) + (Math.floor(n / 4) % 2 ? ' ring' : '');
  }
  /* A lane tag: the lane's dot and its label, in small capitals ("CHRIS"). laneKey from an event's or a conflict's
     lanes; cal defaults to the calendar in state (the lane order and labels come from its lanes list), else the brief's.
     data-role carries the lane's role, so the partner's lane can be set quieter. */
  function laneTag(laneKey, cal) {
    cal = cal || state.calendar;
    var lanes = cal ? arr(cal.lanes) : arr(state.brief && state.brief.lanes);
    var idx = -1, label = '', role = '';
    for (var i = 0; i < lanes.length; i++) if (lanes[i] && lanes[i].key === laneKey) { idx = lanes[i].key === 'other' ? -1 : i; label = str(lanes[i].label); role = str(lanes[i].role); }
    if (!label) label = laneKey === 'other' ? 'Other' : laneKey === 'hidden' ? 'Hidden' : str(laneKey);
    if (laneKey === 'other') role = 'other';
    return h('span', { class: 'tag lane-tag', 'data-lane': str(laneKey), 'data-role': role || null },
      h('span', { class: laneDotClass(idx, cal && cal.lanes ? cal : null), 'aria-hidden': 'true' }), h('span', { class: 't', text: label }));
  }
  /* One line, on Today and on Calendar, when the engine read a calendar it could not place on a lane: it says which,
     and offers the two things he can do (give it a lane in Settings, or leave it off and not be told again).
     Returns null when every calendar has a place. */
  function unplacedNote() {
    var list = MD.calendar.unplaced();
    if (!list.length) return null;
    var names = list.map(function (s) { return str(s.name) || 'A calendar'; });
    var said = names.length === 1 ? names[0] + ' is not on a lane yet, so it is not part of your day or your overlaps.'
      : numWord(names.length) + ' calendars are not on a lane yet, so they are not part of your day or your overlaps: ' + names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] + '.';
    return h('div', { class: 'callout plain unplaced', id: 'unplaced' }, icon('info'), h('div', { class: 'body' },
      h('div', { text: said }),
      h('div', { class: 'btnrow' },
        h('button', { type: 'button', class: 'btn quiet arrow', id: 'unplaced-go', onclick: function () { state.stgScrollTo = 'h-cals'; go('settings'); } }, names.length === 1 ? 'Give it a lane' : 'Give them a lane'),
        h('button', { type: 'button', class: 'btn quiet', id: 'unplaced-leave', onclick: function () {
          MD.calendar.leaveOff(list.map(function (s) { return s.key; }));
          announce('Left off. You can still give ' + (names.length === 1 ? 'it' : 'them') + ' a lane in Settings.');
        } }, names.length === 1 ? 'Leave it off' : 'Leave them off'))));
  }
  /* Progress texts for an action, shown by progressEl(kind, ...): addPhase('calendar', 'Title', 'Detail sentence.') */
  function addPhase(kind, title, detail) { PHASES[kind] = [str(title), str(detail)]; }
  function hasIcon(name) { return !!document.getElementById('i-' + name); }

  MD.ui = {
    h: h, append: append, clear: clear, $: $, str: str, arr: arr, icon: icon, hasIcon: hasIcon,
    duo: duo, sprig: sprig, empty: emptyEl, chip: chip, banner: banner, errorBox: errorBox,
    progress: progressEl, addPhase: addPhase, laneTag: laneTag, laneDotClass: laneDotClass, accountTag: accountTag,
    privNote: privNote, isHidden: isHidden, copyText: copyText, announce: announce, unplacedNote: unplacedNote,
    sheet: { mount: mountSheet, close: closeSheet }, confirm: confirmSheet,
    wide: function () { return wide.matches; }
  };
