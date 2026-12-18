  /* ---------------------------- demo calendar (CONTRACT-1.2 sections 2, 5, 6): made up, always relative to today ---------------------------- */
  /*
    A pastor and Realtor couple's fortnight, every name, street and event invented. It is built the way the engine
    builds the real one: calendars are put on lanes (the owner's saved choice, else the name rules), events get
    their lanes, who and my_day, overlaps are found by the rules of section 5, and busy time is merged per group.
    It holds at least one overlap of every kind, one acknowledged overlap, one muted event, one calendar in
    "other" and one hidden calendar. The demo answers for calendar and calendar_prefs build it again.
  */
  function demoZone() {
    var z = '';
    try { z = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { z = ''; }
    return zoneOk(z) ? z : 'America/Chicago';
  }
  var DEMO_LANES = [
    { key: 'chris', label: 'Chris', role: 'mine', in_my_day: true, match: ['chris'] },
    { key: 'fpsh', label: 'FPSH', role: 'mine', in_my_day: true, match: ['fpsh', 'first presbyterian'] },
    { key: 'wlhtn', label: 'WLHTN', role: 'joint', in_my_day: true, match: ['wlhtn', 'wlh tn', 'we live here'] },
    { key: 'family', label: 'Family', role: 'family', in_my_day: true, match: ['family'] },
    { key: 'paula', label: 'Paula', role: 'info', in_my_day: false, match: ['paula'] }
  ];
  var DEMO_HIDE = ['holidays in', 'birthdays', 'siri suggestions'];
  var DEMO_SRC = {
    C: { key: 'g-3f9a1c2b7d', provider: 'google', account: 'We Live Here', name: 'chris@example.com', color: '#16a765', read_only: false },
    F: { key: 'g-8c41d07e2a', provider: 'google', account: 'Church', name: 'FPSH Public Calendar', color: '#4986e7', read_only: true },
    W: { key: 'ic-0a1b2c3d4e', provider: 'icloud', account: 'iCloud', name: 'WLHTN', color: '#f2a640', read_only: false },
    M: { key: 'ic-5e6f7a8b9c', provider: 'icloud', account: 'iCloud', name: 'Family', color: '#cd74e6', read_only: false },
    P: { key: 'ic-1d2e3f4a5b', provider: 'icloud', account: 'iCloud', name: 'Paula', color: '#e6c800', read_only: false },
    B: { key: 'g-77aa0b1c2d', provider: 'google', account: 'Brokerage', name: 'Brokerage Team', color: '#9a9cff', read_only: true },
    H: { key: 'g-1122334455', provider: 'google', account: 'We Live Here', name: 'Holidays in United States', color: '#16a765', read_only: true },
    /* a subscribed feed that could not be read (CONTRACT-1.2 s.3: listed with ok false and a plain problem) */
    Y: { key: 'ics-0', provider: 'ics', account: 'Calendar feed 1', name: 'Family soccer schedule', color: '', read_only: true, ok: false,
      problem: 'Could not read this calendar feed: the address did not answer.' }
  };
  /* d: day offset from today (or w: weekdays, 0 = Sunday, for weekly events from day 2 on); all: all-day for n days. */
  var DEMO_EVENTS = [
    { d: 0, t: 'Sermon prep day', all: 1, src: 'F' },
    { d: 0, t: "Men's breakfast", s: '07:00', e: '08:00', src: 'F', loc: 'Fellowship hall' },
    { d: 0, t: 'Showing: 12 Pretend Maple Ct', s: '10:00', e: '10:45', src: 'CW', loc: '12 Pretend Maple Ct' },
    { d: 0, t: 'Closing: 7 Imaginary Birch Ln', s: '14:00', e: '15:00', src: 'W', loc: 'Sample Title Office' },
    { d: 0, t: 'Family dinner', s: '18:00', e: '19:30', src: 'M', loc: 'Home' },
    { d: 0, t: 'Book club', s: '18:30', e: '20:00', src: 'P', loc: 'Library annex' },
    { d: 0, t: 'Elders meeting', s: '19:00', e: '20:30', src: 'F', loc: 'Room 2' },
    { d: 1, t: 'Team meeting', s: '09:00', e: '10:00', src: 'B' },
    { d: 1, t: 'Hospital visit', s: '13:30', e: '14:30', src: 'F' },
    { d: 1, t: 'Listing photos: Lorem Lane', s: '16:00', e: '17:00', src: 'W' },
    { d: 1, t: 'Dentist', s: '16:00', e: '16:30', src: 'P', loc: 'Sample Family Dental' },
    { d: 2, t: 'Coffee with Deacon Otis', s: '09:00', e: '10:00', src: 'C', loc: 'Bean There Cafe' },
    { d: 2, t: 'Staff meeting', s: '09:30', e: '10:30', src: 'F', loc: 'Church office' },
    { d: 2, t: 'Buyer consult: the Placeholders', s: '10:40', e: '11:30', src: 'C', loc: 'Pretend Realty office' },
    { d: 3, t: 'Open house: 48 Make-Believe Elm St', s: '13:00', e: '15:00', src: 'W', loc: '48 Make-Believe Elm St' },
    { d: 3, t: 'Premarital counseling: the Sampletons', s: '14:30', e: '15:30', src: 'F', loc: "Pastor's study" },
    { d: 4, t: 'Piano recital', s: '17:00', e: '18:00', src: 'M', loc: 'Pretend Music Hall' },
    { d: 4, t: 'Soccer pickup', s: '17:30', e: '18:00', src: 'M', loc: 'Sample Park fields' },
    { d: 5, t: "Grandma's birthday lunch", s: '12:00', e: '13:30', src: 'M', loc: 'Home' },
    { d: 5, t: 'Listing appointment: 9 Faux Pine Rd', s: '12:30', e: '13:30', src: 'C', loc: '9 Faux Pine Rd' },
    { d: 6, t: 'Closing: 22 Sample Oak Dr', s: '15:00', e: '16:00', src: 'C', loc: 'Sample Title Office' },
    { d: 6, t: 'Sample Oak Dr closing', s: '15:05', e: '16:00', src: 'W', loc: 'Sample Title Office' },
    { d: 6, t: 'Scout troop 123', s: '18:30', e: '20:00', src: 'M', loc: 'Scout hut' },
    { d: 6, t: 'Choir rehearsal', s: '19:00', e: '20:30', src: 'F', loc: 'Sanctuary' },
    { d: 8, t: 'Office hours (drop-in)', s: '13:00', e: '16:00', src: 'C', loc: 'Pretend Realty office', free: true },
    { d: 8, t: 'Office training', s: '13:00', e: '14:00', src: 'B', loc: 'Pretend Realty office' },
    { d: 9, t: "Girls' weekend", all: 3, src: 'P', loc: 'Pretend Lake cabin' },
    { d: 10, t: 'Sample Holiday', all: 1, src: 'H' },
    { d: 12, t: 'Home inspection: 31 Sample Walnut Way', s: '09:00', e: '11:00', src: 'CW', loc: '31 Sample Walnut Way' },
    { d: 13, t: 'Date night', s: '18:30', e: '21:00', src: 'M', loc: 'Somewhere Bistro' },
    { w: [0], t: 'Sunday worship', s: '10:30', e: '12:00', src: 'F', loc: 'Sanctuary', rec: true },
    { w: [2, 4], t: 'Pilates', s: '08:00', e: '09:00', src: 'P', loc: 'Sample Studio', rec: true },
    { w: [3], t: 'Midweek Bible study', s: '18:30', e: '19:30', src: 'F', loc: 'Fellowship hall', rec: true }
  ];
  var demoCal = null;
  function demoCalState() {
    if (demoCal) return demoCal;
    demoCal = { prefs: { assignments: {}, acknowledged: [], muted: ['scout troop 123'] } };
    /* One overlap starts out acknowledged ("fine this time"): the two family events on day 4. */
    var first = demoBuildCalendar(isoDay(new Date(), demoZone()), 14);
    var fc = first.conflicts.filter(function (c) { return c.kind === 'family_clash'; })[0];
    if (fc) demoCal.prefs.acknowledged.push({ id: fc.id, until: isoDay(new Date(fc.start), demoZone()) });
    return demoCal;
  }
  /* A short stable hex fingerprint (two FNV-1a passes), standing in for the engine's sha256 ids. */
  function demoHex12(text) {
    function fnv(seed) {
      var hsh = seed >>> 0;
      for (var i = 0; i < text.length; i++) { hsh ^= text.charCodeAt(i); hsh = Math.imul(hsh, 16777619) >>> 0; }
      return ('0000000' + hsh.toString(16)).slice(-8);
    }
    return (fnv(2166136261) + fnv(0x811c9dc5 ^ 0x5bd1e995)).slice(0, 12);
  }
  /* CONTRACT-1.2 section 2: which lane a calendar gets. */
  function demoLaneFor(src, prefs) {
    var keys = DEMO_LANES.map(function (l) { return l.key; });
    var saved = prefs.assignments[src.key];
    if (saved && (keys.indexOf(saved) >= 0 || saved === 'other' || saved === 'hidden')) return saved;
    var name = src.name.trim().toLowerCase();
    for (var i = 0; i < DEMO_LANES.length; i++) if (name === DEMO_LANES[i].label.toLowerCase() || name === DEMO_LANES[i].key) return DEMO_LANES[i].key;
    if (DEMO_HIDE.some(function (p) { return name.indexOf(p) >= 0; })) return 'hidden';
    var best = null, bestLen = 0;
    DEMO_LANES.forEach(function (l) { l.match.forEach(function (p) { if (name.indexOf(p) >= 0 && p.length > bestLen) { best = l.key; bestLen = p.length; } }); });
    return best || 'other';
  }
  function demoTitlesAlike(a, b) {
    a = normalizeTitle(a); b = normalizeTitle(b);
    if (!a || !b) return false;
    /* CONTRACT-1.2 s.12: "one contains the other" means whole words */
    if ((' ' + a + ' ').indexOf(' ' + b + ' ') >= 0 || (' ' + b + ' ').indexOf(' ' + a + ' ') >= 0) return true;
    function words(x) { return x.split(' ').filter(function (w) { return w.length > 2; }); }
    var wa = words(a), wb = words(b);
    if (!wa.length || !wb.length) return false;
    var shared = wa.filter(function (w) { return wb.indexOf(w) >= 0; }).length;
    return shared * 2 >= Math.max(wa.length, wb.length);
  }
  /* CONTRACT-1.2 section 5: the overlaps of a built calendar. */
  function demoConflicts(cal, prefs, tightMinutes) {
    var MIN = 60000, partner = cal.partner_label;
    var order = cal.lanes.map(function (l) { return l.key; });
    function sortLanes(list) { return list.slice().sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); }); }
    function laneLabel(k) { var l = calLane(k, cal); return l ? l.label : k; }
    function mins(n) { return n + ' ' + plural(n, 'minute', 'minutes'); }
    var evs = cal.events.filter(function (ev) {
      return !ev.all_day && ev.busy && !ev.muted && Date.parse(ev.end) > Date.parse(ev.start) && ev.lanes.some(function (k) { return k !== 'other'; });
    });
    /* look-alikes: groups act as one item */
    var parent = evs.map(function (x, i) { return i; });
    function find(i) { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; }
    for (var i = 0; i < evs.length; i++) for (var j = i + 1; j < evs.length; j++) {
      var a = evs[i], b = evs[j];
      if (Math.abs(Date.parse(a.start) - Date.parse(b.start)) <= 5 * MIN && Math.abs(Date.parse(a.end) - Date.parse(b.end)) <= 5 * MIN && demoTitlesAlike(a.title, b.title)) parent[find(j)] = find(i);
    }
    var byRoot = {};
    evs.forEach(function (ev, k) { var r = find(k); (byRoot[r] = byRoot[r] || []).push(ev); });
    var items = Object.keys(byRoot).map(function (r) {
      var members = byRoot[r];
      var lanes = [];
      members.forEach(function (m) { m.lanes.forEach(function (k) { if (k !== 'other' && lanes.indexOf(k) < 0) lanes.push(k); }); });
      lanes = sortLanes(lanes);
      var it = { members: members, ids: members.map(function (m) { return m.id; }), title: members[0].title, loc: members[0].location, lanes: lanes,
        s: Math.min.apply(null, members.map(function (m) { return Date.parse(m.start); })), e: Math.max.apply(null, members.map(function (m) { return Date.parse(m.end); })) };
      var g = calGroups({ lanes: lanes }, cal);
      it.me = g.me; it.partner = g.partner; it.family = g.family; it.joint = g.joint;
      return it;
    }).sort(function (x, y) { return x.s - y.s || (x.title < y.title ? -1 : 1); });
    var out = [];
    function add(kind, severity, s, e, its, summary) {
      var ids = [], lanes = [];
      its.forEach(function (it) { it.ids.forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); }); it.lanes.forEach(function (k) { if (lanes.indexOf(k) < 0) lanes.push(k); }); });
      var id = 'x-' + demoHex12(kind + '|' + ids.slice().sort().join('|'));
      out.push({ id: id, kind: kind, severity: severity, start: isoLocal(new Date(s), cal.timezone), end: isoLocal(new Date(e), cal.timezone),
        minutes: Math.round((e - s) / MIN), event_ids: ids, lanes: sortLanes(lanes), summary: summary,
        acknowledged: prefs.acknowledged.some(function (x) { return x.id === id; }) });
    }
    function first(it) { return laneLabel(it.lanes[0]); }
    items.forEach(function (it) {
      if (it.members.length < 2) return;
      var firsts = [];
      it.members.forEach(function (m) { var k = sortLanes(m.lanes)[0]; if (k && firsts.indexOf(laneLabel(k)) < 0) firsts.push(laneLabel(k)); });
      /* CONTRACT-1.2 s.12: "on Chris, WLHTN and Paula"; with one lane, "on FPSH twice" */
      var on = firsts.length === 1 ? firsts[0] + ' twice' : firsts.slice(0, -1).join(', ') + ' and ' + firsts[firsts.length - 1];
      add('same_event', 'info', it.s, it.e, [it], it.title + ' looks like the same event on ' + on + '.');
    });
    for (var x = 0; x < items.length; x++) for (var y = x + 1; y < items.length; y++) {
      var A = items[x], B = items[y];
      var s = Math.max(A.s, B.s), e = Math.min(A.e, B.e);
      if (e - s < MIN) continue;
      var n = Math.round((e - s) / MIN);
      if (A.me && B.me) {
        var joint = A.joint ? A : B.joint ? B : null;
        add('double_booked', 'high', s, e, [A, B], A.title + ' (' + first(A) + ') and ' + B.title + ' (' + first(B) + ') overlap by ' + mins(n) + '.' + (joint ? ' ' + partner + ' is expecting you at ' + joint.title + '.' : ''));
      } else if ((A.joint && B.partner && !B.me) || (B.joint && A.partner && !A.me)) {
        var J = A.joint ? A : B, O = J === A ? B : A;
        add('partner_clash', 'medium', s, e, [A, B], partner + ' has ' + O.title + ' during ' + J.title + ' (' + first(J) + '), which you are both due at.');
      } else if ((A.family && B.me) || (B.family && A.me)) {
        var F = A.family ? A : B, M = F === A ? B : A;
        /* As the engine does: a joint event he is at covers the partner too, so it is named once. */
        var P = M.partner ? M : items.filter(function (p) { return p !== F && p !== M && p.partner && p.s < e && p.e > s; })[0];
        if (P) add('nobody_free', 'high', s, e, [F, M], P === M ? F.title + ' (' + first(F) + ') falls while you and ' + partner + ' are both at ' + M.title + '.' : F.title + ' (' + first(F) + ') falls while you are at ' + M.title + ' and ' + partner + ' is at ' + P.title + '.');
        else add('family_overlap', 'medium', s, e, [F, M], F.title + ' (' + first(F) + ') overlaps ' + M.title + ' (' + first(M) + ') by ' + mins(n) + '.');
      } else if (A.family && B.family) {
        add('family_clash', 'medium', s, e, [A, B], 'Two family events overlap: ' + A.title + ' and ' + B.title + '.');
      }
    }
    if (tightMinutes > 0) {
      var mine = items.filter(function (it) { return it.me; });
      for (var t = 0; t + 1 < mine.length; t++) {
        var T1 = mine[t], T2 = mine[t + 1], gap = T2.s - T1.e;
        /* CONTRACT-1.2 s.12: a zero gap is tight too, and reads "No time between ...". */
        if (gap >= 0 && gap < tightMinutes * MIN && T1.loc && T2.loc && normalizeTitle(T1.loc) !== normalizeTitle(T2.loc)) {
          add('tight', 'low', T1.e, T2.s, [T1, T2], (gap < MIN ? 'No time' : 'Only ' + mins(Math.round(gap / MIN))) + ' between ' + T1.title + ' (' + T1.loc + ') and ' + T2.title + ' (' + T2.loc + ').');
        }
      }
    }
    var rank = { high: 0, medium: 1, low: 2, info: 3 };
    return out.sort(function (p, q) { return Date.parse(p.start) - Date.parse(q.start) || rank[p.severity] - rank[q.severity] || (p.id < q.id ? -1 : p.id > q.id ? 1 : 0); });
  }
  /* The calendar object for [start, start + days), from the templates and the demo's saved choices. */
  function demoBuildCalendar(start, days) {
    var zone = demoZone(), st = demoCal ? demoCal.prefs : { assignments: {}, acknowledged: [], muted: ['scout troop 123'] };
    var today = isoDay(new Date(), zone);
    var end = addDays(start, days);
    var srcs = Object.keys(DEMO_SRC).map(function (k) { var s = Object.assign({}, DEMO_SRC[k]); s.lane = demoLaneFor(s, st); s.ok = s.ok !== false; s.problem = s.problem || ''; return s; });
    function srcOf(letter) { var key = DEMO_SRC[letter].key; return srcs.filter(function (s) { return s.key === key; })[0]; }
    var cal = {
      version: 1, generated_at: isoLocal(zonedTime(today, '06:35', zone), zone), timezone: zone, today: today,
      range: { start: start, end: end, days: days }, day_window: { start: '07:00', end: '21:00' }, partner_label: 'Paula',
      lanes: DEMO_LANES.map(function (l) { return { key: l.key, label: l.label, role: l.role, in_my_day: l.in_my_day, count: 0 }; }),
      sources: [], events: [], conflicts: [], busy: { me: [], partner: [], family: [] }, prefs: { muted: st.muted.slice() }, notices: []
    };
    if (srcs.some(function (s) { return s.lane === 'other'; })) cal.lanes.push({ key: 'other', label: 'Other', role: 'other', in_my_day: false, count: 0 });
    var order = cal.lanes.map(function (l) { return l.key; });
    function makeEvent(tpl, day) {
      var keys = tpl.src.split('').map(function (c) { return srcOf(c); });
      var lanes = [];
      keys.forEach(function (s) { if (s.lane !== 'hidden' && lanes.indexOf(s.lane) < 0) lanes.push(s.lane); });
      if (!lanes.length) return null;
      lanes.sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); });
      var ev = { id: '', title: tpl.t, start: '', end: '', all_day: !!tpl.all, location: tpl.loc || '', lanes: lanes,
        source_keys: keys.filter(function (s) { return s.lane !== 'hidden'; }).map(function (s) { return s.key; }), who: 'other', my_day: false, busy: !tpl.free && !tpl.all, recurring: !!tpl.rec,
        muted: st.muted.indexOf(normalizeTitle(tpl.t)) >= 0, link: '' };
      if (tpl.all) { ev.start = day; ev.end = addDays(day, tpl.all); }
      else { ev.start = isoLocal(zonedTime(day, tpl.s, zone), zone); ev.end = isoLocal(zonedTime(day, tpl.e, zone), zone); }
      ev.id = 'e-' + demoHex12(normalizeTitle(ev.title) + '|' + (ev.all_day ? ev.start : new Date(ev.start).toISOString()));
      ev.who = calWho(ev, cal);
      ev.my_day = lanes.some(function (k) { var l = calLane(k, cal); return !!(l && l.in_my_day); });
      return ev;
    }
    for (var n = 0; n < days; n++) {
      var day = addDays(start, n);
      var off = Math.round((Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) - Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10))) / 864e5);
      DEMO_EVENTS.forEach(function (tpl) {
        var on = tpl.w ? (off >= 2 || off < 0) && tpl.w.indexOf(weekday(day)) >= 0 : tpl.d === off;
        if (!on) return;
        var ev = makeEvent(tpl, day);
        if (ev) cal.events.push(ev);
      });
    }
    /* An all-day event that began before the range but still runs into it. */
    DEMO_EVENTS.forEach(function (tpl) {
      if (!tpl.all || tpl.w) return;
      var s = addDays(today, tpl.d);
      if (s < start && addDays(s, tpl.all) > start) { var ev = makeEvent(tpl, s); if (ev) cal.events.push(ev); }
    });
    function sortKey(ev) { return ev.all_day ? zonedTime(ev.start, '00:00', zone).getTime() - 1 : Date.parse(ev.start); }
    cal.events.sort(function (a, b) { return sortKey(a) - sortKey(b) || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0); });
    cal.notices = srcs.filter(function (s) { return !s.ok; }).map(function (s) { return s.name + ': ' + s.problem; });
    cal.conflicts = demoConflicts(cal, st, 15);
    cal.busy = calBusyFromEvents(cal);
    cal.lanes.forEach(function (l) { l.count = cal.events.filter(function (ev) { return ev.lanes.indexOf(l.key) >= 0; }).length; });
    cal.sources = srcs.map(function (s) {
      return { key: s.key, provider: s.provider, account: s.account, name: s.name, color: s.color, read_only: s.read_only, lane: s.lane, ok: s.ok, problem: s.problem,
        count: s.lane === 'hidden' ? 0 : cal.events.filter(function (ev) { return ev.source_keys.indexOf(s.key) >= 0; }).length };
    });
    return cal;
  }
  /* The demo's out/calendar.json: today and the next 13 days. */
  function demoCalendarNow() {
    demoCalState();
    return demoBuildCalendar(isoDay(new Date(), demoZone()), 14);
  }
  function demoPrefsResult() {
    var p = demoCalState().prefs;
    return { assignments: Object.assign({}, p.assignments), acknowledged: p.acknowledged.map(function (x) { return x.id; }), muted: p.muted.slice() };
  }
  MD.demo.answer('calendar', function (payload) {
    var today = isoDay(new Date(), demoZone());
    var start = payload.start == null ? today : str(payload.start);
    var days = payload.days == null ? 14 : payload.days;
    if (!isDay(start) || typeof days !== 'number' || days < 1 || days > 62 || Math.floor(days) !== days) {
      return { status: 'error', error: 'The request was not understood: start must be a date and days a whole number from 1 to 62.' };
    }
    var back = (Date.parse(today) - Date.parse(start)) / 864e5;
    if (back > 31 || back < -366) return { status: 'error', error: 'The request was not understood: start must be within 31 days back and 366 days ahead.' };
    demoCalState();
    return { calendar: demoBuildCalendar(start, days) };
  });
  MD.demo.answer('calendar_prefs', function (payload) {
    var st = demoCalState(), p = st.prefs;
    var allowed = ['assignments', 'acknowledge', 'unacknowledge', 'mute', 'unmute'];
    var extra = Object.keys(payload).filter(function (k) { return allowed.indexOf(k) < 0; });
    if (extra.length) return { status: 'error', error: 'The request was not understood: ' + extra[0] + ' is not allowed.' };
    var size = Object.keys(obj(payload.assignments) || {}).length + ['acknowledge', 'unacknowledge', 'mute', 'unmute'].reduce(function (n, k) { return n + arr(payload[k]).length; }, 0);
    if (!size) return { status: 'error', error: 'The request was not understood: there is nothing to change.' };
    var board = demoCalendarNow();
    var lanes = DEMO_LANES.map(function (l) { return l.key; }).concat(['other', 'hidden']);
    Object.keys(obj(payload.assignments) || {}).forEach(function (k) {
      if (CAL_PATTERNS.source.test(k) && lanes.indexOf(payload.assignments[k]) >= 0) p.assignments[k] = payload.assignments[k];
    });
    arr(payload.acknowledge).forEach(function (id) {
      var c = calConflict(id, board);
      if (c && !p.acknowledged.some(function (x) { return x.id === id; })) p.acknowledged.push({ id: id, until: isoDay(new Date(c.start), board.timezone) });
    });
    p.acknowledged = p.acknowledged.filter(function (x) { return arr(payload.unacknowledge).indexOf(x.id) < 0; });
    arr(payload.mute).forEach(function (id) { var ev = calEvent(id, board), t = ev ? normalizeTitle(ev.title) : ''; if (t && p.muted.indexOf(t) < 0) p.muted.push(t); });
    p.muted = p.muted.filter(function (t) { return arr(payload.unmute).map(normalizeTitle).indexOf(t) < 0; }).slice(0, 200);
    return { prefs: demoPrefsResult(), calendar: demoCalendarNow() };
  });
  MD.demo.calendar = demoCalendarNow;
  MD.demo.build = demoBuildCalendar;
