  /* ---------------------------- the calendar (CONTRACT-1.2 sections 2, 5, 6, 7): helpers and saved choices ---------------------------- */
  /*
    Pure helpers (MD.calendar.*) read a calendar object: the one in state unless one is passed as the last
    argument. Days are 'YYYY-MM-DD' local days in the CALENDAR's time zone (cal.timezone), never the device's.
  */
  var CAL_PATTERNS = { event: /^e-[0-9a-f]{12}$/, conflict: /^x-[0-9a-f]{12}$/, source: /^(?:(?:g|ic)-[0-9a-f]{10}|ics-[0-9]{1,2})$/ };
  var PREFS_GATHER_MS = 1500;
  var PREFS_LIMITS = { ids: 50, assignments: 200 };

  function calOf(cal) { return cal || state.calendar || null; }
  function calZone(cal) { cal = calOf(cal); return cal && zoneOk(cal.timezone) ? cal.timezone : tz(); }
  /* caltime.normalize_title: case folded, punctuation dropped, spaces collapsed. "Closing: 7 Birch Ln." -> "closing 7 birch ln" */
  function normalizeTitle(text) {
    return str(text).toLowerCase().replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }
  function calLane(key, cal) {
    cal = calOf(cal);
    var lanes = cal ? cal.lanes : [];
    for (var i = 0; i < lanes.length; i++) if (lanes[i].key === key) return lanes[i];
    return null;
  }
  function calLaneIndex(key, cal) {
    cal = calOf(cal);
    var lanes = cal ? cal.lanes : [];
    for (var i = 0; i < lanes.length; i++) if (lanes[i].key === key) return i;
    return -1;
  }
  function calEvent(id, cal) {
    cal = calOf(cal);
    var evs = cal ? cal.events : [];
    for (var i = 0; i < evs.length; i++) if (evs[i].id === id) return evs[i];
    return null;
  }
  function calConflict(id, cal) {
    cal = calOf(cal);
    var cs = cal ? cal.conflicts : [];
    for (var i = 0; i < cs.length; i++) if (cs[i].id === id) return cs[i];
    return null;
  }
  function calSource(key, cal) {
    cal = calOf(cal);
    var ss = cal ? cal.sources : [];
    for (var i = 0; i < ss.length; i++) if (ss[i].key === key) return ss[i];
    return null;
  }
  /* The instants an event covers. All-day events run from local midnight of start to local midnight of end. */
  function calSpan(ev, cal) {
    var zone = calZone(cal);
    if (ev.all_day || isDateOnly(ev.start)) {
      var s = str(ev.start), e = str(ev.end) && str(ev.end) > s ? str(ev.end) : addDays(s, 1);
      return { start: zonedTime(s, '00:00', zone), end: zonedTime(e, '00:00', zone), allDay: true, startDay: s, endDay: e };
    }
    return { start: parseDate(ev.start), end: parseDate(ev.end), allDay: false };
  }
  /* Whether an event touches a local day (caltime.overlaps_day). */
  function calTouchesDay(ev, day, cal) {
    var sp = calSpan(ev, cal);
    if (sp.allDay) return sp.startDay <= day && day < sp.endDay;
    var b = dayBounds(day, calZone(cal));
    if (!sp.start || !b[0]) return false;
    if (!sp.end || sp.end <= sp.start) return b[0] <= sp.start && sp.start < b[1];
    return sp.start < b[1] && sp.end > b[0];
  }
  /* calendar_build.events_on / conflicts_on: the event and conflict dicts touching one local day, in board order. */
  function calEventsOn(day, cal) {
    cal = calOf(cal);
    if (!cal) return [];
    return cal.events.filter(function (ev) { return calTouchesDay(ev, day, cal); });
  }
  function calConflictsOn(day, cal) {
    cal = calOf(cal);
    if (!cal) return [];
    return cal.conflicts.filter(function (c) { return calTouchesDay({ start: c.start, end: c.end, all_day: false }, day, cal); });
  }
  /* Which groups an event (or anything with lanes) belongs to (CONTRACT-1.2 section 2). */
  function calGroups(ev, cal) {
    cal = calOf(cal);
    var roles = arr(ev.lanes).map(function (k) { var l = calLane(k, cal); return l ? l.role : ''; });
    var me = roles.indexOf('mine') >= 0 || roles.indexOf('joint') >= 0;
    var partner = roles.indexOf('info') >= 0 || roles.indexOf('joint') >= 0;
    return { me: me, partner: partner, family: roles.indexOf('family') >= 0 && !me, joint: roles.indexOf('joint') >= 0 };
  }
  function calWho(ev, cal) {
    var g = calGroups(ev, cal);
    return g.me && g.partner ? 'both' : g.me ? 'me' : g.partner ? 'partner' : g.family ? 'family' : 'other';
  }
  /*
    Filters a list of events. opts:
      who: 'me' (who is me or both), 'partner' (partner or both), 'both', 'family', 'other', or a list of exact who values
      myDay: true / false   lanes: [lane keys] (any of)   muted: false to leave muted events out   allDay: true / false
  */
  var WHO_SETS = { me: ['me', 'both'], partner: ['partner', 'both'], both: ['both'], family: ['family'], other: ['other'] };
  function calFilter(events, opts) {
    opts = opts || {};
    var who = opts.who == null ? null : Array.isArray(opts.who) ? opts.who : (WHO_SETS[opts.who] || [opts.who]);
    var lanes = opts.lanes ? arr(opts.lanes) : null;
    return arr(events).filter(function (ev) {
      if (who && who.indexOf(ev.who) < 0) return false;
      if (typeof opts.myDay === 'boolean' && !!ev.my_day !== opts.myDay) return false;
      if (lanes && !arr(ev.lanes).some(function (k) { return lanes.indexOf(k) >= 0; })) return false;
      if (opts.muted === false && ev.muted) return false;
      if (typeof opts.allDay === 'boolean' && !!ev.all_day !== opts.allDay) return false;
      return true;
    });
  }
  function toInstant(x, zone, endOfDay) {
    if (x instanceof Date) return isNaN(x.getTime()) ? null : x;
    if (isDateOnly(x)) return zonedTime(endOfDay ? addDays(x, 1) : x, '00:00', zone);
    return parseDate(x);
  }
  /* Sorted, non-overlapping blocks; touching blocks are joined (caltime.merge_blocks). Blocks are [Date, Date]. */
  function mergeBlocks(blocks) {
    var out = [];
    blocks.filter(function (b) { return b[0] && b[1] && b[1] > b[0]; })
      .sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; })
      .forEach(function (b) {
        var last = out[out.length - 1];
        if (last && b[0] <= last[1]) { if (b[1] > last[1]) last[1] = b[1]; }
        else out.push([b[0], b[1]]);
      });
    return out;
  }
  /*
    Open time, worked out on the device exactly as caltime.free_slots does it:
      calFreeSlots({ groups: ['me'] | ['me', 'partner'] | [..., 'family'], minMinutes: 30, from, to }, cal)
    from / to: a Date, an ISO time or a 'YYYY-MM-DD' day (to: a day means through the end of that day). They
    default to the calendar's range. On each local day in the calendar's zone, between day_window.start and
    day_window.end (wall-clock, so a day when the clocks change still runs 07:00 to 21:00), every stretch of at
    least minMinutes that touches none of the chosen groups' busy blocks. Slots never cross from one day to the next.
    Returns [{ start, end (ISO with the zone's offset), minutes, day }] in order.
  */
  function calFreeSlots(opts, cal) {
    cal = calOf(cal);
    if (!cal) return [];
    opts = opts || {};
    var zone = calZone(cal);
    var groups = arr(opts.groups).length ? arr(opts.groups) : ['me'];
    var need = Math.max(1, Math.floor(num(opts.minMinutes, 30))) * 60000;
    var from = toInstant(opts.from, zone, false) || zonedTime(cal.range.start || cal.today, '00:00', zone);
    var to = toInstant(opts.to, zone, true) || zonedTime(cal.range.end || addDays(cal.range.start || cal.today, 1), '00:00', zone);
    if (!from || !to || to <= from) return [];
    var blocks = [];
    groups.forEach(function (g) { arr(cal.busy[g]).forEach(function (b) { blocks.push([parseDate(b[0]), parseDate(b[1])]); }); });
    blocks = mergeBlocks(blocks);
    var slots = [];
    var day = isoDay(from, zone), last = isoDay(to, zone);
    function push(a, b) { slots.push({ start: isoLocal(a, zone), end: isoLocal(b, zone), minutes: Math.round((b - a) / 60000), day: isoDay(a, zone) }); }
    for (var guard = 0; day <= last && guard < 400; guard++) {
      var ws = zonedTime(day, cal.day_window.start, zone), we = zonedTime(day, cal.day_window.end, zone);
      var openFrom = ws > from ? ws : from, openTo = we < to ? we : to;
      var cursor = openFrom;
      for (var i = 0; i < blocks.length; i++) {
        var bs = blocks[i][0], be = blocks[i][1];
        if (be <= cursor) continue;
        if (bs >= openTo) break;
        if (bs - cursor >= need) push(cursor, bs);
        if (be > cursor) cursor = be;
      }
      if (openTo - cursor >= need) push(cursor, openTo);
      day = addDays(day, 1);
    }
    return slots;
  }
  /* Busy blocks from the events, as the engine makes them (section 6): timed, busy, not muted, longer than zero,
     on a configured lane; merged per group and clipped to the range. Used after a local change (mute, lane). */
  function calBusyFromEvents(cal) {
    var zone = calZone(cal);
    var r0 = zonedTime(cal.range.start, '00:00', zone), r1 = zonedTime(cal.range.end, '00:00', zone);
    var g = { me: [], partner: [], family: [] };
    cal.events.forEach(function (ev) {
      if (ev.all_day || !ev.busy || ev.muted) return;
      var sp = calSpan(ev, cal);
      if (!sp.start || !sp.end || sp.end <= sp.start) return;
      var s = r0 && sp.start < r0 ? r0 : sp.start, e = r1 && sp.end > r1 ? r1 : sp.end;
      if (e <= s) return;
      var gr = calGroups(ev, cal);
      ['me', 'partner', 'family'].forEach(function (k) { if (gr[k]) g[k].push([s, e]); });
    });
    var out = {};
    Object.keys(g).forEach(function (k) { out[k] = mergeBlocks(g[k]).map(function (b) { return [isoLocal(b[0], zone), isoLocal(b[1], zone)]; }); });
    return out;
  }
  /* Today's overlaps for the Today screen: from the calendar when it covers today (it carries the owner's latest
     choices), else the brief's today_conflicts, with any choice made on this device laid over them. */
  function calTodayConflicts() {
    var cal = state.calendar, b = state.brief;
    var today = cal ? isoDay(new Date(), calZone(cal)) : '';
    if (cal && cal.range.start <= today && today < cal.range.end) return calConflictsOn(today, cal);
    var list = b ? arr(b.today_conflicts) : [];
    if (!cal) return list;
    return list.filter(function (c) { return !c.event_ids.some(function (id) { var ev = calEvent(id, cal); return ev && ev.muted; }); })
      .map(function (c) { var mine = calConflict(c.id, cal); return mine ? Object.assign({}, c, { acknowledged: mine.acknowledged }) : c; });
  }

  /* ---------------------------- saving choices: calendar_prefs, at once on screen, in the background to the engine ---------------------------- */
  /*
    MD.calendar.savePrefs(update) with update = { acknowledge: [conflict id], unacknowledge: [conflict id],
    mute: [event id], unmute: [normalized title], assignments: { source key: lane key | 'other' | 'hidden' } }.
    1. The change is applied to state.calendar at once and MD.emit('calendar', { source: 'prefs' }) fires.
    2. Changes made within PREFS_GATHER_MS (1.5 s) of the first one are gathered into ONE calendar_prefs request.
       Only one calendar_prefs or refresh is ever with the engine at a time: a batch whose time has come waits
       (still gathering) while one is out.
    3. The answer's calendar replaces the one in state (with any newer, unsent choices laid over it again).
    4. On failure the change is taken back off the screen, state.prefsSave.error holds one plain sentence, it is
       announced, and MD.emit('prefs', { phase: 'failed', error }) fires.
    Returns a Promise that always resolves: { ok: true } or { ok: false, error } once that change is settled.
  */
  var prefsQ = { confirmed: null, batches: [], timer: null, inFlight: null, waitOff: null };
  function emptyUpdate() { return { assignments: {}, acknowledge: [], unacknowledge: [], mute: [], unmute: [] }; }
  function updateSize(u) { return Object.keys(u.assignments).length + u.acknowledge.length + u.unacknowledge.length + u.mute.length + u.unmute.length; }
  function deepCopy(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }
  function prefsError(text) { return new AppError('invalid', text); }
  /* Checks one update against the contract's patterns and the calendar in state. Returns { update } or { error }. */
  function checkUpdate(raw, cal) {
    raw = raw || {};
    var u = emptyUpdate(), bad = [];
    var laneKeys = cal.lanes.map(function (l) { return l.key; }).concat(['other', 'hidden']);
    ['acknowledge', 'unacknowledge'].forEach(function (k) {
      strs(raw[k]).forEach(function (id) { if (CAL_PATTERNS.conflict.test(id)) { if (u[k].indexOf(id) < 0) u[k].push(id); } else bad.push(id); });
    });
    strs(raw.mute).forEach(function (id) { if (CAL_PATTERNS.event.test(id) && calEvent(id, cal)) { if (u.mute.indexOf(id) < 0) u.mute.push(id); } else bad.push(id); });
    strs(raw.unmute).forEach(function (t) { t = normalizeTitle(t); if (t && t.length <= 200) { if (u.unmute.indexOf(t) < 0) u.unmute.push(t); } else bad.push(t); });
    var asg = obj(raw.assignments) || {};
    Object.keys(asg).forEach(function (key) {
      var lane = str(asg[key]);
      if (CAL_PATTERNS.source.test(key) && laneKeys.indexOf(lane) >= 0) u.assignments[key] = lane; else bad.push(key);
    });
    if (bad.length) return { error: prefsError('That calendar change could not be made: it names something that is not on the calendar.') };
    if (!updateSize(u)) return { error: prefsError('There was nothing to change.') };
    return { update: u };
  }
  /* Folds a newer update into an older one; the newer wins where they disagree. */
  function mergeUpdate(into, u, cal) {
    function drop(list, x) { var i = list.indexOf(x); if (i >= 0) list.splice(i, 1); }
    u.acknowledge.forEach(function (id) { drop(into.unacknowledge, id); if (into.acknowledge.indexOf(id) < 0) into.acknowledge.push(id); });
    u.unacknowledge.forEach(function (id) { drop(into.acknowledge, id); if (into.unacknowledge.indexOf(id) < 0) into.unacknowledge.push(id); });
    u.mute.forEach(function (id) {
      var ev = calEvent(id, cal), t = ev ? normalizeTitle(ev.title) : '';
      if (t) drop(into.unmute, t);
      if (into.mute.indexOf(id) < 0) into.mute.push(id);
    });
    u.unmute.forEach(function (t) {
      into.mute = into.mute.filter(function (id) { var ev = calEvent(id, cal); return !(ev && normalizeTitle(ev.title) === t); });
      if (into.unmute.indexOf(t) < 0) into.unmute.push(t);
    });
    Object.keys(u.assignments).forEach(function (k) { into.assignments[k] = u.assignments[k]; });
    return into;
  }
  function fitsLimits(u) {
    return Object.keys(u.assignments).length <= PREFS_LIMITS.assignments &&
      ['acknowledge', 'unacknowledge', 'mute', 'unmute'].every(function (k) { return u[k].length <= PREFS_LIMITS.ids; });
  }
  /* What one update does to a calendar object, on the device (the engine's answer replaces it afterwards). */
  function applyUpdate(cal, u) {
    var ack = {}, unack = {};
    u.acknowledge.forEach(function (id) { ack[id] = true; });
    u.unacknowledge.forEach(function (id) { unack[id] = true; });
    cal.conflicts.forEach(function (c) { if (ack[c.id]) c.acknowledged = true; if (unack[c.id]) c.acknowledged = false; });
    var reshaped = false;
    var muted = cal.prefs.muted;
    u.mute.forEach(function (id) {
      var ev = calEvent(id, cal), t = ev ? normalizeTitle(ev.title) : '';
      if (t && muted.indexOf(t) < 0) muted.push(t);
    });
    u.unmute.forEach(function (t) { var i = muted.indexOf(t); if (i >= 0) muted.splice(i, 1); });
    if (u.mute.length || u.unmute.length) {
      reshaped = true;
      cal.events.forEach(function (ev) { ev.muted = muted.indexOf(normalizeTitle(ev.title)) >= 0; });
    }
    var keys = Object.keys(u.assignments);
    if (keys.length) {
      reshaped = true;
      keys.forEach(function (k) { var s = calSource(k, cal); if (s) s.lane = u.assignments[k]; });
      if (keys.some(function (k) { return u.assignments[k] === 'other'; }) && !calLane('other', cal)) {
        cal.lanes.push({ key: 'other', label: 'Other', role: 'other', in_my_day: false, count: 0 });
      }
      var order = cal.lanes.map(function (l) { return l.key; });
      cal.events = cal.events.filter(function (ev) {
        if (!ev.source_keys.some(function (k) { return keys.indexOf(k) >= 0; })) return true;
        var lanes = [];
        ev.source_keys.forEach(function (k) { var s = calSource(k, cal); if (s && s.lane !== 'hidden' && lanes.indexOf(s.lane) < 0) lanes.push(s.lane); });
        if (!lanes.length) return false;
        ev.lanes = lanes.sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); });
        ev.who = calWho(ev, cal);
        ev.my_day = ev.lanes.some(function (k) { var l = calLane(k, cal); return !!(l && l.in_my_day); });
        return true;
      });
    }
    if (reshaped) {
      /* An overlap that involves a muted event, an event that is gone, or one no longer on a configured lane goes. */
      cal.conflicts = cal.conflicts.filter(function (c) {
        return c.event_ids.every(function (id) {
          var ev = calEvent(id, cal);
          return ev && !ev.muted && ev.lanes.some(function (k) { var l = calLane(k, cal); return l && l.role !== 'other'; });
        });
      });
      cal.busy = calBusyFromEvents(cal);
      cal.lanes.forEach(function (l) { l.count = cal.events.filter(function (ev) { return ev.lanes.indexOf(l.key) >= 0; }).length; });
      cal.sources.forEach(function (s) { s.count = s.lane === 'hidden' ? 0 : cal.events.filter(function (ev) { return ev.source_keys.indexOf(s.key) >= 0; }).length; });
    }
    return cal;
  }
  /* state.calendar = the engine's latest calendar with every choice not yet confirmed laid over it. */
  function redrawCalendar() {
    var c = prefsQ.confirmed ? deepCopy(prefsQ.confirmed) : null;
    if (c) prefsQ.batches.forEach(function (b) { applyUpdate(c, b.update); });
    state.calendar = c;
    state.prefsSave.pending = prefsQ.batches.length;
  }
  /* A calendar arrived from the engine (out/calendar.json, or a calendar_prefs answer). */
  function calendarArrived(cal) {
    prefsQ.confirmed = cal;
    redrawCalendar();
  }
  function savePrefs(raw) {
    return new Promise(function (resolve) {
      var cal = state.calendar;
      if (!cal) { resolve({ ok: false, error: prefsError('There is no calendar to change yet.') }); return; }
      var checked = checkUpdate(raw, cal);
      if (checked.error) { resolve({ ok: false, error: checked.error }); return; }
      var open = prefsQ.batches.length && !prefsQ.batches[prefsQ.batches.length - 1].sent ? prefsQ.batches[prefsQ.batches.length - 1] : null;
      if (open) {
        var merged = mergeUpdate(deepCopy(open.update), checked.update, cal);
        if (fitsLimits(merged)) open.update = merged; else open = null;
      }
      if (!open) {
        open = { update: mergeUpdate(emptyUpdate(), checked.update, cal), sent: false, waiters: [] };
        prefsQ.batches.push(open);
      }
      open.waiters.push(resolve);
      state.prefsSave.error = null;
      redrawCalendar();
      MD.emit('calendar', { source: 'prefs' });
      MD.emit('prefs', { phase: 'changed' });
      if (!prefsQ.timer && !prefsQ.waitOff) prefsQ.timer = setTimeout(flushPrefs, PREFS_GATHER_MS);
    });
  }
  function settleBatch(batch, result) {
    var i = prefsQ.batches.indexOf(batch);
    if (i >= 0) prefsQ.batches.splice(i, 1);
    batch.waiters.forEach(function (fn) { fn(result); });
  }
  function flushPrefs() {
    prefsQ.timer = null;
    var batch = null;
    for (var i = 0; i < prefsQ.batches.length; i++) if (!prefsQ.batches[i].sent) { batch = prefsQ.batches[i]; break; }
    if (!batch) return;
    if (prefsQ.inFlight || laneBusy('calendar_prefs')) {
      /* Something is with the engine in that lane: keep gathering, and go the moment it is free. */
      if (!prefsQ.waitOff) {
        prefsQ.waitOff = onEngineChange(function () {
          if (prefsQ.inFlight || laneBusy('calendar_prefs')) return;
          var off = prefsQ.waitOff; prefsQ.waitOff = null; off();
          setTimeout(flushPrefs, 0);
        });
      }
      return;
    }
    if (!updateSize(batch.update)) { settleBatch(batch, { ok: true }); redrawCalendar(); MD.emit('calendar', { source: 'prefs' }); return flushPrefs(); }
    var u = batch.update, payload = {};
    if (Object.keys(u.assignments).length) payload.assignments = u.assignments;
    ['acknowledge', 'unacknowledge', 'mute', 'unmute'].forEach(function (k) { if (u[k].length) payload[k] = u[k].slice(); });
    if (prefsQ.waitOff) { prefsQ.waitOff(); prefsQ.waitOff = null; }
    batch.sent = true;
    prefsQ.inFlight = batch;
    state.prefsSave.saving = true;
    MD.emit('prefs', { phase: 'saving' });
    runAction('calendar_prefs', payload).then(function (res) {
      var cal = normalizeCalendar(res.calendar);
      if (cal) prefsQ.confirmed = cal;
      if (obj(res.prefs)) state.calendarPrefs = res.prefs;
      settleBatch(batch, { ok: true });
      redrawCalendar();
      MD.emit('calendar', { source: 'prefs-saved' });
      MD.emit('prefs', { phase: 'saved' });
    }, function (e) {
      e = asAppError(e);
      settleBatch(batch, { ok: false, error: e });
      var err = new AppError(e.kind, (e.kind === 'timeout'
        ? 'Saving that calendar change took too long, so I put it back for now. It may still go through; the calendar will show it after the next refresh.'
        : "I couldn't save that calendar change, so it is back the way it was. " + e.message));
      state.prefsSave.error = err;
      redrawCalendar();
      announce(err.message);
      MD.emit('calendar', { source: 'prefs-failed' });
      MD.emit('prefs', { phase: 'failed', error: err });
      if (e.kind === 'timeout') loadCalendar();
    }).then(function () {
      prefsQ.inFlight = null;
      state.prefsSave.saving = false;
      if (!prefsQ.timer && prefsQ.batches.some(function (b) { return !b.sent; })) flushPrefs();
    });
  }
  /* Forget everything about the calendar (sign out, or another repository in Settings). */
  function clearCalendarState() {
    if (prefsQ.timer) clearTimeout(prefsQ.timer);
    if (prefsQ.waitOff) prefsQ.waitOff();
    prefsQ.batches.forEach(function (b) { b.waiters.forEach(function (fn) { fn({ ok: false, error: prefsError('The device was signed out before that change was saved.') }); }); });
    prefsQ = { confirmed: null, batches: [], timer: null, inFlight: null, waitOff: null };
    state.calendar = null; state.calendarStatus = 'idle'; state.calendarError = null; state.calendarRange = null; state.calendarPrefs = null;
    state.prefsSave = { pending: 0, saving: false, error: null };
  }

  /*
    MD.calendar.loadRange(start, days, opt): the calendar action (CONTRACT-1.2 section 7), for "Look further ahead".
    start 'YYYY-MM-DD' (default: today in the calendar's zone), days 1..62 (default: the engine's days_ahead).
    Resolves to the calendar object for that range (also kept in state.calendarRange; MD.emit('calendar',
    { source: 'range' })). The board in state.calendar is not replaced. Rejects with an AppError. opt is passed to
    MD.engine.run ({ signal, op, onChange }).
  */
  function loadRange(start, days, opt) {
    var payload = {};
    if (start != null && start !== '') {
      if (!isDay(start)) return Promise.reject(prefsError('That start day is not a date.'));
      payload.start = start;
    }
    if (days != null) {
      if (typeof days !== 'number' || days < 1 || days > 62 || Math.floor(days) !== days) return Promise.reject(prefsError('Ask for 1 to 62 days.'));
      payload.days = days;
    }
    return runAction('calendar', payload, opt).then(function (res) {
      var cal = normalizeCalendar(res.calendar);
      if (!cal) throw new AppError('badresult', 'The engine answered, but without a calendar. Try again.');
      state.calendarRange = { start: cal.range.start, days: cal.range.days, calendar: cal };
      MD.emit('calendar', { source: 'range' });
      return cal;
    });
  }

  /* How much an overlap matters, in the same words, icon and order on every screen (Today, Calendar).
     Never colour alone: the words and the icon carry it. */
  var CAL_SEVERITY = { high: ['Needs a decision', 'warn', 0], medium: ['Worth a look', 'warn', 1], low: ['Heads-up', 'clock', 2], info: ['Just a note', 'info', 3] };
  function calSeverity(sev) { var x = CAL_SEVERITY[sev] || CAL_SEVERITY.medium; return { key: CAL_SEVERITY[sev] ? sev : 'medium', words: x[0], icon: x[1], rank: x[2] }; }
  /* The words for the two ways to deal with an overlap, and for taking either back. */
  var CAL_WORDS = {
    ack: 'Fine this time', mute: 'Never flag this', unack: 'Flag again', unmute: 'Flag again', acked: 'Marked fine this time.',
    muteTitle: ['Never flag', 'which one?'], muteKeep: 'Keep flagging',
    muteLede: 'Events with that name stay on your calendar and in your day. They will not be flagged in an overlap again or count as busy time. You can bring them back in Settings.',
    mutedNote: 'Events with these titles stay on your calendar but are never flagged in an overlap or counted as busy.'
  };

  /* A muted title as he wrote it: prefs keep titles normalized (lower case, no punctuation), so show the title of an
     event that carries it when one is on a loaded calendar, else the normalized words with a capital. */
  function calMutedTitle(norm, cals) {
    norm = str(norm);
    var list = arr(cals).length ? arr(cals) : [state.calendar];
    for (var i = 0; i < list.length; i++) {
      var evs = arr(list[i] && list[i].events);
      for (var j = 0; j < evs.length; j++) if (evs[j] && normalizeTitle(evs[j].title) === norm) return str(evs[j].title);
    }
    return norm.charAt(0).toUpperCase() + norm.slice(1);
  }

  /* Calendars the engine could not place on a lane (lane "other"): they are read, but kept out of his day and out
     of every overlap until he gives them a lane, so his day can look complete when it is not. Those he has said
     to leave off (remembered on this device, by source key) are not mentioned again. */
  var CAL_LEFT_OFF = 'cal.leftoff';
  store.forgetOnSignOut(CAL_LEFT_OFF);
  function calUnplaced(cal) {
    cal = calOf(cal);
    var quiet = arr(store.get(CAL_LEFT_OFF));
    return cal ? arr(cal.sources).filter(function (s) { return s && s.lane === 'other' && quiet.indexOf(s.key) < 0; }) : [];
  }
  function calLeaveOff(keys) {
    var quiet = arr(store.get(CAL_LEFT_OFF));
    arr(keys).forEach(function (k) { if (quiet.indexOf(k) < 0) quiet.push(k); });
    store.set(CAL_LEFT_OFF, quiet.slice(-60));
    MD.emit('calendar', { source: 'prefs' });
  }

  MD.calendar = {
    get: function () { return state.calendar; },
    severity: calSeverity, WORDS: CAL_WORDS, mutedTitle: calMutedTitle, unplaced: calUnplaced, leaveOff: calLeaveOff,
    zone: calZone, lane: calLane, laneIndex: calLaneIndex, event: calEvent, conflict: calConflict, source: calSource,
    eventsOn: calEventsOn, conflictsOn: calConflictsOn, todayConflicts: calTodayConflicts,
    span: calSpan, touchesDay: calTouchesDay, groups: calGroups, who: calWho, filter: calFilter,
    freeSlots: calFreeSlots, mergeBlocks: mergeBlocks, busyFromEvents: calBusyFromEvents, normalizeTitle: normalizeTitle,
    partner: function (cal) { cal = calOf(cal); return (cal && cal.partner_label) || 'your partner'; },
    savePrefs: savePrefs, loadRange: loadRange, reload: loadCalendar,
    GATHER_MS: PREFS_GATHER_MS, PATTERNS: CAL_PATTERNS
  };
