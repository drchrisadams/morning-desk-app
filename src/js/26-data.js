  /* ---------------------------- the brief and the calendar: loading and safe defaults ---------------------------- */
  /*
    loadBrief() reads out/briefing.json and out/calendar.json side by side (Refresh, Rebuild now, coming back to
    the app, Save in Settings all go through it). A missing calendar.json (404) means "no calendar yet":
    state.calendar stays null and state.calendarStatus is 'none'. A calendar that cannot be read never stops
    the brief from showing; it is kept in state.calendarError.
    When both have been read: MD.emit('calendar') (if the calendar changed) and then MD.emit('brief').
  */
  function loadBrief() {
    if (!configured()) return Promise.resolve();
    if (state.refreshing) return Promise.resolve();
    state.refreshing = true;
    if (!state.brief) state.briefStatus = 'loading';
    if (state.tab === 'today') renderList();
    var cal = loadCalendar();
    var p = DEMO ? sleep(700).then(demoBrief) : fetchBrief();
    return p.then(function (data) {
      state.brief = normalizeBrief(data);
      state.briefStatus = 'ok';
      state.briefError = null;
      rememberAccounts();
    }, function (e) {
      state.briefError = asAppError(e);
      if (!state.brief) state.briefStatus = 'error';
    }).then(function () { return cal; }).then(function () {
      state.refreshing = false;
      if (state.tab !== 'settings') renderList();
      if (state.briefStatus === 'ok' && !state.briefError) announce('Brief updated.');
      MD.emit('brief', { ok: state.briefStatus === 'ok' && !state.briefError });
    });
  }

  /* Reads out/calendar.json only. Resolves when done; never rejects. Two calls at once share one read. */
  var calendarLoading = null;
  function loadCalendar() {
    if (!configured()) return Promise.resolve();
    if (calendarLoading) return calendarLoading;
    if (!state.calendar) state.calendarStatus = 'loading';
    var p = DEMO ? sleep(700).then(demoCalendarNow) : fetchCalendar();
    calendarLoading = p.then(function (data) {
      state.calendarError = null;
      if (data === null) { calendarArrived(null); state.calendarStatus = 'none'; }
      else { calendarArrived(normalizeCalendar(data)); state.calendarStatus = 'ok'; }
    }, function (e) {
      state.calendarError = asAppError(e);
      if (!state.calendar) state.calendarStatus = 'error';
    }).then(function () {
      calendarLoading = null;
      MD.emit('calendar', { source: 'load', ok: !state.calendarError });
    });
    return calendarLoading;
  }

  /* ----- safe defaults: the app must work with a 1.1 brief (none of the 1.2 fields) and with partial data ----- */
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : null; }
  function objs(x) { return arr(x).filter(function (o) { return !!obj(o); }); }
  function strs(x) { return arr(x).map(str).filter(Boolean); }
  function bool(x, dflt) { return typeof x === 'boolean' ? x : dflt; }
  function num(x, dflt) { return typeof x === 'number' && isFinite(x) ? x : dflt; }
  function fillStr(o, keys) { keys.forEach(function (k) { o[k] = str(o[k]); }); }
  /* Event fields added in 1.2 (CONTRACT-1.2 section 8). A 1.1 event was always part of the owner's day. */
  function normalizeEvent(ev) {
    fillStr(ev, ['id', 'title', 'start', 'end', 'location', 'link']);
    ev.all_day = bool(ev.all_day, false);
    ev.lanes = strs(ev.lanes);
    ev.source_keys = strs(ev.source_keys);
    ev.who = /^(both|me|partner|family|other)$/.test(str(ev.who)) ? ev.who : 'me';
    ev.my_day = bool(ev.my_day, true);
    ev.busy = bool(ev.busy, true);
    ev.muted = bool(ev.muted, false);
    ev.recurring = bool(ev.recurring, false);
    return ev;
  }
  function normalizeConflict(c) {
    fillStr(c, ['id', 'kind', 'severity', 'start', 'end', 'summary']);
    c.minutes = num(c.minutes, 0);
    c.event_ids = strs(c.event_ids);
    c.lanes = strs(c.lanes);
    c.acknowledged = bool(c.acknowledged, false);
    return c;
  }
  function normalizeLane(l) {
    fillStr(l, ['key', 'label', 'role']);
    l.in_my_day = bool(l.in_my_day, false);
    l.count = num(l.count, 0);
    return l;
  }
  /*
    The brief, with every 1.2 field present (CONTRACT-1.2 section 8). Missing or malformed fields become:
    engine_version '' , lanes [], today_conflicts [], waiting [], texts [], slots []; each today/tomorrow event
    gains id '', lanes [], who 'me', my_day true, busy true, muted false (what a 1.1 event meant).
    The 1.1 fields are left exactly as they came.
  */
  function normalizeBrief(b) {
    if (!obj(b)) return b;
    b.engine_version = str(b.engine_version);
    b.lanes = objs(b.lanes).map(normalizeLane);
    b.today_conflicts = objs(b.today_conflicts).map(normalizeConflict);
    b.waiting = objs(b.waiting).map(function (w) {
      fillStr(w, ['account', 'account_key', 'thread_id', 'subject', 'to_name', 'to_email', 'asked_at', 'preview']);
      w.days = num(w.days, 0);
      return w;
    });
    b.texts = objs(b.texts).map(function (t) {
      fillStr(t, ['id', 'account_key', 'thread_id', 'from_name', 'handle', 'received_at', 'preview']);
      return t;
    });
    b.slots = strs(b.slots).filter(function (x) { return /^\d{2}:\d{2}$/.test(x); });
    ['today', 'tomorrow'].forEach(function (k) { if (Array.isArray(b[k])) b[k].forEach(function (ev) { if (obj(ev)) normalizeEvent(ev); }); });
    return b;
  }
  /* The calendar object (CONTRACT-1.2 section 6) with every key present and of the right type. */
  function normalizeCalendar(c) {
    if (!obj(c)) return null;
    c.version = num(c.version, 1);
    fillStr(c, ['generated_at', 'timezone', 'today', 'partner_label']);
    var r = obj(c.range) || {};
    c.range = { start: str(r.start) || c.today, end: str(r.end), days: num(r.days, 0) };
    if (!c.range.end && c.range.start && c.range.days) c.range.end = addDays(c.range.start, c.range.days);
    var w = obj(c.day_window) || {};
    c.day_window = { start: /^\d{2}:\d{2}$/.test(str(w.start)) ? w.start : '07:00', end: /^\d{2}:\d{2}$/.test(str(w.end)) ? w.end : '21:00' };
    c.lanes = objs(c.lanes).map(normalizeLane);
    c.sources = objs(c.sources).map(function (s) {
      fillStr(s, ['key', 'provider', 'account', 'name', 'color', 'lane', 'problem']);
      s.read_only = bool(s.read_only, true); s.ok = bool(s.ok, true); s.count = num(s.count, 0);
      return s;
    });
    c.events = objs(c.events).map(normalizeEvent);
    c.conflicts = objs(c.conflicts).map(normalizeConflict);
    var busy = obj(c.busy) || {};
    c.busy = {};
    ['me', 'partner', 'family'].forEach(function (g) {
      c.busy[g] = arr(busy[g]).filter(function (b) { return Array.isArray(b) && b.length === 2; }).map(function (b) { return [str(b[0]), str(b[1])]; });
    });
    var prefs = obj(c.prefs) || {};
    c.prefs = { muted: strs(prefs.muted) };
    c.notices = strs(c.notices);
    return c;
  }

  MD.data = {
    loadBrief: loadBrief, loadCalendar: loadCalendar,
    normalizeBrief: normalizeBrief, normalizeCalendar: normalizeCalendar
  };
