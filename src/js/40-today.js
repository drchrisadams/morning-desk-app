  /* ---------------------------- Today: the morning note ---------------------------- */
  /*
    Today reads like a note from a chief of staff: the date and greeting, one sentence on the day, then
      My day (#myday)       now and next, the day in time order (overlapping events bracketed), today's overlaps
                            with the two ways to deal with them, and the partner's day for information;
      Needs you (#needs)    the counts that lead to Replies, the open stretches that fit replies (#reply-windows),
                            and the mail cards that open a conversation;
      Tomorrow              compact, with its overlap count.
    It is built from the calendar object (CONTRACT-1.2 s.6) when that covers today, else from the brief (s.8,
    which may be a 1.1 brief). On wide screens the list pane holds the greeting and Needs you, and the detail pane
    (when no conversation is open) holds My day and Tomorrow. Everything here uses textContent only.
  */
  registerTab({ key: 'today', label: 'Today', icon: 'today', order: 10, render: renderToday, detail: mydRenderDetail,
    onHide: function () { mydView.undo = null; mydView.openSettled = false; } });
  var mydView = { undo: null, openSettled: false, focus: null, sig: '', counts: '' };
  var MYD_REPLY_MINUTES = 10;      /* an honest, simple estimate: about ten minutes a reply */
  var MYD_TOP_MAIL = 3;            /* on a phone Today shows the first few; the whole queue is the Replies tab */
  var MYD_MIN_WINDOW = 20;         /* a stretch shorter than this is not worth calling a reply window */

  function rebuildNow() {
    if (state.rebuild) return;
    var ctrl = new AbortController();
    var op = { started: Date.now(), ctrl: ctrl, error: null, waiting: false };
    state.rebuild = op;
    function paint() { if (state.tab === 'today') renderList(); }
    paint();
    runAction('refresh', {}, { signal: ctrl.signal, op: op, onChange: paint }).then(function () {
      state.rebuild = null;
      return loadBrief();
    }, function (e) {
      if (e.kind === 'cancelled') { state.rebuild = null; }
      else state.rebuild = { error: asAppError(e) };
      if (state.tab === 'today') renderList();
      /* A rebuild that ran out of time may still have finished (or a newer one did the same work): read the brief again. */
      if (e.kind === 'timeout') loadBrief();
    });
  }

  function renderToday(v) {
    clear(v);
    var now = new Date();
    var b = state.brief;
    v.appendChild(h('div', { class: 'ptr', id: 'ptr', 'aria-hidden': 'true' }, h('span', { text: 'Pull to refresh' })));
    v.appendChild(sceneEl());
    v.appendChild(h('p', { class: 'eyebrow', text: fmtLongDay(now) }));

    if (!configured()) {
      v.appendChild(h('h1', { class: 'headline' }, h('em', { text: 'Welcome.' })));
      v.appendChild(h('p', { class: 'lede', text: 'Connect this device once and your morning brief will be waiting here.' }));
      v.appendChild(h('div', { class: 'btnrow sect' },
        h('button', { type: 'button', class: 'btn primary', onclick: function () { go('settings'); } }, 'Set up this device'),
        h('button', { type: 'button', class: 'btn quiet arrow', onclick: enterDemo }, 'Try the demo')));
      return;
    }
    if (!b) {
      v.appendChild(greetEl(now, ''));
      if (state.briefStatus === 'error') v.appendChild(errorBox(state.briefError, loadBrief));
      else v.appendChild(h('div', { class: 'progbox', role: 'status' }, h('div', { class: 'progress' }, h('span', { class: 'pulse', 'aria-hidden': 'true' }), h('div', null, h('div', { class: 'ptitle', text: 'Getting your morning brief' }), h('div', { class: 'pdetail', text: 'One moment.' })))));
      return;
    }

    var plan = mydPlan(now);
    var gen = parseDate(b.generated_at);
    var sameDay = gen ? dayKey(gen) === dayKey(now) : true;

    v.appendChild(greetEl(now, str(b.owner_name)));
    v.appendChild(h('p', { class: 'lede', id: 'today-lede', text: mydLede(plan) }));

    var busy = state.refreshing;
    var refreshIcon = icon('refresh', 'sm' + (busy ? ' spin' : ''));
    var nextBrief = mydNextBrief(b, now);
    v.appendChild(h('div', { class: 'metarow' },
      h('span', { class: 'updated', id: 'updated', text: (gen ? 'Updated ' + fmtTime(gen) + (sameDay ? '' : ', ' + fmtShortDay(gen)) : 'Update time unknown') + (nextBrief ? '. ' + nextBrief + '.' : '') }),
      h('button', { type: 'button', class: 'btn quiet', id: 'refreshbtn', disabled: busy, onclick: loadBrief }, refreshIcon, busy ? 'Refreshing' : 'Refresh'),
      h('button', { type: 'button', class: 'btn quiet', id: 'rebuildbtn', disabled: !!(state.rebuild && !state.rebuild.error), onclick: rebuildNow }, 'Rebuild now')));

    if (state.briefError) v.appendChild(errorBox(state.briefError, loadBrief));
    if (state.rebuild && state.rebuild.error) {
      v.appendChild(errorBox(state.rebuild.error, function () { state.rebuild = null; rebuildNow(); }));
    } else if (state.rebuild) {
      v.appendChild(h('div', { class: 'progbox', id: 'rebuildprog' }, progressEl('refresh', state.rebuild, function () { state.rebuild.ctrl.abort(); }, 'Stop waiting')));
    }
    if (gen && now - gen > STALE_MS) {
      v.appendChild(h('div', { class: 'callout', id: 'stale' }, icon('info'), h('div', { class: 'body', text: 'This brief is from ' + fmtShortDay(gen) + ', so it is getting old. Tap Rebuild now for a fresh one.' })));
    } else if (gen && !sameDay) {
      v.appendChild(h('div', { class: 'callout plain', id: 'stale' }, icon('info'), h('div', { class: 'body', text: "This is yesterday's brief. Today's has not been built yet." })));
    }
    var notices = arr(b.notices).map(str).filter(Boolean);
    if (notices.length) {
      v.appendChild(h('div', { class: 'callout', id: 'notices' }, icon('warn'),
        h('ul', { class: 'body' }, notices.map(function (n) { return h('li', { text: n }); }))));
    }
    if (plan.hint) v.appendChild(h('div', { class: 'callout plain', id: 'myday-hint' }, icon('info'), h('div', { class: 'body', text: plan.hint })));
    var unplaced = plan.cal ? unplacedNote() : null;
    if (unplaced) v.appendChild(unplaced);

    if (wide.matches) {
      v.appendChild(mydNeedsSection(plan));
    } else {
      v.appendChild(mydSection(plan));
      v.appendChild(mydNeedsSection(plan));
      v.appendChild(mydTomorrowSection(plan));
    }
    v.appendChild(h('div', { class: 'about' }, sprig()));
    mydView.sig = mydSig(plan);
    mydAfterPaint();
  }
  /* Wide screens: My day and Tomorrow fill the right-hand pane while no conversation is open. */
  function mydRenderDetail(el) {
    if (!wide.matches || !configured() || !state.brief) {
      el.appendChild(h('div', { class: 'placeholder' }, contoursEl()));
      return;
    }
    var plan = mydPlan(new Date());
    el.appendChild(h('div', { class: 'myday-wide' }, mydSection(plan), mydTomorrowSection(plan)));
    mydAfterPaint();
  }
  function mydAfterPaint() {
    if (!mydView.focus) return;
    var el = document.querySelector(mydView.focus);
    if (el) { mydView.focus = null; try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
  /* Paint Today again (list, and the right pane when it is showing My day). */
  function mydRepaint() {
    if (state.tab !== 'today') return;
    renderList();
    if (wide.matches && !document.body.classList.contains('has-detail')) renderDetail();
  }
  MD.on('calendar', function (d) { if ((!d || d.source !== 'range') && state.brief) mydRepaint(); });
  MD.on('brief', function () { if (state.tab === 'today' && wide.matches && !document.body.classList.contains('has-detail')) renderDetail(); });
  wide.addEventListener('change', function () { if (state.tab === 'today' && !document.body.classList.contains('has-detail')) { renderList(); renderDetail(); } });
  /* The clock moves on: once a minute, "now and next" and the reply windows are brought up to date. The whole
     screen is painted again only when what is shown changes shape (an event starts or ends). */
  setInterval(function () {
    if (state.tab !== 'today' || !state.brief || document.visibilityState === 'hidden') return;
    var plan = mydPlan(new Date());
    if (mydSig(plan) !== mydView.sig) { mydRepaint(); return; }
    [['myday-now', mydNowEl], ['reply-windows', mydWindowsEl]].forEach(function (p) {
      var old = document.getElementById(p[0]);
      if (old && !old.contains(document.activeElement)) old.parentNode.replaceChild(p[1](plan), old);
    });
  }, 30000);

  /* ----- the plan: everything Today shows, worked out once per paint ----- */
  function mydPlan(now) {
    var b = state.brief || {}, cal = state.calendar;
    /* What still needs him is the Replies tab's own answer (MD.replies.open), so the two screens always agree:
       a reply that went out, "Done" and "Later" there are gone from the numbers here at once. */
    var need = MD.replies.open();
    var p = { now: now, cal: null, source: 'brief', zone: tz(), day: '', live: true, events: [], partnerEvents: [], conflicts: [],
      open: [], settled: [], tomorrow: { day: '', events: [], overlaps: 0 }, windows: [], hint: '', mail: need.mail,
      counts: { mail: need.mail.length, texts: need.texts.length, waiting: need.waiting.length }, partner: '' };
    p.counts.total = p.counts.mail + p.counts.texts + p.counts.waiting;
    mydView.counts = mydCountsSig(p.counts);
    var calDay = cal ? isoDay(now, calZone(cal)) : '';
    if (cal && cal.range.start <= calDay && calDay < cal.range.end) {
      p.cal = cal; p.source = 'calendar'; p.zone = calZone(cal); p.day = calDay;
      var todays = calEventsOn(calDay, cal);
      p.events = todays.filter(function (ev) { return ev.my_day; });
      p.partnerEvents = todays.filter(function (ev) { return ev.who === 'partner' && !ev.my_day; });
      p.tomorrow.day = addDays(calDay, 1);
      if (p.tomorrow.day < cal.range.end) {
        p.tomorrow.events = calEventsOn(p.tomorrow.day, cal).filter(function (ev) { return ev.my_day && !mydStartsBefore(ev, p.tomorrow.day, cal); });
        p.tomorrow.overlaps = calConflictsOn(p.tomorrow.day, cal).filter(function (c) { return !c.acknowledged && mydConflictStartsOn(c, p.tomorrow.day, cal); }).length;
      }
      p.partner = MD.calendar.partner(cal);
    } else {
      var gen = parseDate(b.generated_at);
      p.day = isoDay(now, p.zone);
      p.live = gen ? isoDay(gen, p.zone) === p.day : true;
      var mk = function (ev) { return mydFromBrief(ev); };
      var list = arr(b.today).filter(function (ev) { return ev && typeof ev === 'object'; }).map(mk);
      p.events = list.filter(function (ev) { return ev.my_day; });
      p.partnerEvents = list.filter(function (ev) { return ev.who === 'partner' && !ev.my_day; });
      p.tomorrow.events = arr(b.tomorrow).filter(function (ev) { return ev && typeof ev === 'object'; }).map(mk).filter(function (ev) { return ev.my_day; });
      var info = arr(b.lanes).filter(function (l) { return l && l.role === 'info'; })[0];
      p.partner = info ? str(info.label) : 'your partner';
      if (state.calendarStatus === 'none') p.hint = 'Your calendars are not on one board yet, so this is the schedule from your brief. Tap Rebuild now and your day, its overlaps and your open time for replies will show here.';
      else if (state.calendarError) p.hint = 'Your calendar board could not be read just now, so this is the schedule from your brief. Refresh to try again.';
    }
    if (p.live) {
      p.conflicts = MD.calendar.todayConflicts().filter(function (c) { return c && c.id; });
      /* an overlap that is already over is nothing to settle any more */
      p.open = p.conflicts.filter(function (c) { var e = parseDate(c.end); return !c.acknowledged && !(e && e <= now); }).sort(function (a, c) {
        return MD.calendar.severity(a.severity).rank - MD.calendar.severity(c.severity).rank || (Date.parse(a.start) || 0) - (Date.parse(c.start) || 0);
      });
      p.settled = p.conflicts.filter(function (c) { return c.acknowledged; });
    }
    /* now and next: timed events of my day */
    var timed = p.live ? p.events.filter(function (ev) { var s = mydSpan(ev, p); return !s.allDay && s.start && s.end; }) : [];
    p.current = timed.filter(function (ev) { var s = mydSpan(ev, p); return s.start <= now && now < s.end; });
    p.next = timed.filter(function (ev) { return mydSpan(ev, p).start > now; })[0] || null;
    p.timedCount = timed.length;
    if (p.cal && p.live) p.windows = mydWindows(p);
    return p;
  }
  function mydCountsSig(c) { return c.mail + '/' + c.texts + '/' + c.waiting; }
  /* Something changed in Replies (a reply went out, Done, Later) while Today is showing: keep the numbers true. */
  MD.on('replies', function () {
    if (state.tab !== 'today' || !state.brief) return;
    var n = MD.replies.open();
    if (mydCountsSig({ mail: n.mail.length, texts: n.texts.length, waiting: n.waiting.length }) !== mydView.counts) mydRepaint();
  });
  /* A brief event (1.1 or 1.2) in the calendar's shape, keeping the brief's own time labels. */
  function mydFromBrief(ev) {
    return { id: str(ev.id), title: str(ev.title), start: str(ev.start), end: str(ev.end), all_day: !!ev.all_day, location: str(ev.location),
      lanes: arr(ev.lanes).map(str).filter(Boolean), who: str(ev.who) || 'me', my_day: ev.my_day !== false, busy: ev.busy !== false, muted: ev.muted === true,
      sources: arr(ev.sources).map(str).filter(Boolean), time_label: str(ev.time_label), end_label: str(ev.end_label), fromBrief: true };
  }
  function mydSpan(ev, p) {
    if (p && p.cal && !ev.fromBrief) return calSpan(ev, p.cal);
    return { start: ev.all_day ? null : parseDate(ev.start), end: ev.all_day ? null : parseDate(ev.end), allDay: !!ev.all_day };
  }
  /* An all-day event that began on an earlier day is not news tomorrow; a timed one that runs over midnight is not either. */
  function mydStartsBefore(ev, day, cal) {
    var s = calSpan(ev, cal);
    return s.allDay ? s.startDay < day : !!(s.start && isoDay(s.start, calZone(cal)) < day);
  }
  function mydConflictStartsOn(c, day, cal) { var s = parseDate(c.start); return !s || isoDay(s, calZone(cal)) >= day; }
  /* What decides whether the screen must be painted again when the clock moves. */
  function mydSig(p) {
    var past = p.events.filter(function (ev) { var s = mydSpan(ev, p); return s.end && s.end <= p.now; }).length;
    return [p.day, past, p.current.map(function (ev) { return ev.id + ev.title; }).join(','), p.next ? p.next.id + p.next.title : '',
      p.windows.map(function (w) { return w.end; }).join(','), p.windows.length].join('|');
  }

  /* ----- words ----- */
  function mydDur(m) {
    m = Math.max(0, Math.round(m));
    if (m < 60) return m + ' ' + plural(m, 'minute', 'minutes');
    var hh = Math.floor(m / 60), mm = m % 60;
    return hh + ' ' + plural(hh, 'hour', 'hours') + (mm ? ' ' + mm + ' ' + plural(mm, 'minute', 'minutes') : '');
  }
  function mydLow(n) { return numWord(n).toLowerCase(); }
  function mydTimeLabel(ev, p) {
    if (ev.all_day) return 'All day';
    if (ev.time_label) return ev.time_label;
    var s = mydSpan(ev, p).start;
    return s ? fmtTime(s) : '';
  }
  function mydEndLabel(ev, p) {
    if (ev.all_day) return '';
    if (ev.fromBrief && ev.end_label) return ev.end_label;
    var e = mydSpan(ev, p).end;
    return e ? fmtTime(e) : '';
  }
  function mydLede(p) {
    var n = p.events.length, open = p.open.length, mail = p.counts.mail;
    var done = p.live && p.timedCount && !p.current.length && !p.next;
    var day = !p.live ? (n ? numWord(n) + ' ' + plural(n, 'thing was', 'things were') + ' on that day' : 'That day was clear')
      : done ? 'Your calendar is done for today'
      : n ? numWord(n) + ' ' + plural(n, 'thing', 'things') + ' on your day' : 'A clear calendar today';
    var ov = open ? ', ' + mydLow(open) + ' ' + plural(open, 'overlap', 'overlaps') + ' to look at' : '';
    var m = mail ? mydLow(mail) + ' ' + plural(mail, 'conversation needs', 'conversations need') + ' you' + (done ? ' when you are ready' : '') : 'nothing in your inboxes needs you';
    return day + ov + ', and ' + m + '.';
  }
  /* "Next brief at 11:30 AM" from the brief's slots (three briefs a day), or '' when the brief has none. */
  function mydNextBrief(b, now) {
    var slots = arr(b && b.slots).filter(function (s) { return /^\d{2}:\d{2}$/.test(s); }).slice().sort();
    if (!slots.length) return '';
    var zone = tz() || (state.calendar ? calZone(state.calendar) : undefined);
    var day = isoDay(now, zone);
    for (var i = 0; i < slots.length; i++) {
      var at = zonedTime(day, slots[i], zone);
      if (at && at > now) return 'Next brief at ' + fmtTime(at);
    }
    var first = zonedTime(addDays(day, 1), slots[0], zone);
    return first ? 'Next brief tomorrow at ' + fmtTime(first) : '';
  }

  /* ----- My day ----- */
  function mydSection(p) {
    var sec = h('section', { class: 'sect myday', id: 'myday', 'aria-labelledby': 'h-myday' });
    sec.appendChild(h('div', { class: 'sect-h' }, h('h2', { class: 'duo', id: 'h-myday' }, p.live ? duo('My', 'day') : duo('The day', fmtShortDay(zonedTime(p.day, '12:00', p.zone) || p.now)))));
    if (p.live) sec.appendChild(mydNowEl(p));
    /* On wide screens the overlaps come straight after now and next, so they sit level with Needs you on the left. */
    var ovFirst = p.live && wide.matches;
    if (ovFirst) sec.appendChild(mydOverlapsEl(p));
    sec.appendChild(mydDayEl(p));
    if (p.live && !ovFirst) sec.appendChild(mydOverlapsEl(p));
    if (p.live && (p.source === 'calendar' || p.partnerEvents.length)) sec.appendChild(mydPartnerEl(p));
    return sec;
  }
  function mydNowEl(p) {
    var box = h('div', { class: 'myday-now', id: 'myday-now', role: 'group', 'aria-label': 'Now and next' });
    function block(kind, label, ev, extra) {
      var s = mydSpan(ev, p);
      var meta = [];
      if (kind === 'now' && s.end) meta.push('Until ' + fmtTime(s.end));
      if (kind === 'next' && s.start) meta.push('At ' + fmtTime(s.start));
      if (ev.location) meta.push(ev.location);
      return h('div', { class: 'nn nn-' + kind, 'data-event-id': ev.id },
        h('p', { class: 'nn-label', text: label }),
        h('p', { class: 'nn-title', text: ev.title || '(untitled)' }),
        h('p', { class: 'nn-meta', text: meta.join(' · ') }),
        mydTags(ev, p, true),
        extra ? h('p', { class: 'nn-note', text: extra }) : null);
    }
    p.current.forEach(function (ev, i) {
      box.appendChild(block('now', i ? 'Also now' : 'Now', ev));
    });
    if (p.next) {
      var mins = (mydSpan(p.next, p).start - p.now) / 60000;
      var label = mins < 1 ? 'Next, starting now' : 'Next, in ' + mydDur(mins);
      var clash = p.current.filter(function (c) { var e = mydSpan(c, p).end; return e && mydSpan(p.next, p).start < e; })[0];
      box.appendChild(block('next', label, p.next, clash ? 'It starts before ' + clash.title + ' ends.' : ''));
    }
    if (!p.current.length && !p.next) {
      var text = p.timedCount ? 'That is everything on the calendar for today. The rest of the day is yours.'
        : p.events.length ? 'Nothing with a set time today.' : 'Nothing on your calendar today. A day with room in it.';
      box.appendChild(h('div', { class: 'nn nn-done' }, h('p', { class: 'nn-label', text: p.timedCount ? 'Done for the day' : 'Today' }), h('p', { class: 'nn-title', text: text })));
    }
    return box;
  }
  function mydTags(ev, p, compact) {
    var kids = [];
    if (ev.lanes.length) ev.lanes.forEach(function (k) { kids.push(laneTag(k, p.cal || null)); });
    else if (ev.sources && ev.sources.length) {
      var all = arr(state.brief && state.brief.calendar_sources).map(function (x) { return str(x && x.label); });
      ev.sources.forEach(function (sName) { var i = all.indexOf(sName); kids.push(h('span', { class: 'tag' }, h('span', { class: 'dot k' + (i >= 0 ? i % 4 : 0) }), h('span', { class: 't', text: sName }))); });
    }
    if (ev.who === 'both') kids.push(h('span', { class: 'with', text: 'with ' + p.partner }));
    if (!ev.all_day && (ev.muted || !ev.busy)) kids.push(h('span', { class: 'note', text: ev.muted ? 'Never flagged' : 'Marked free' }));
    if (!kids.length) return null;
    return h('div', { class: 'srcs' + (compact ? ' tight' : '') }, kids);
  }
  /* The day in time order. Timed, busy, flagged events that overlap are bracketed together. */
  function mydDayEl(p) {
    var wrap = h('div', { class: 'myday-day' });
    if (p.live) wrap.appendChild(h('h3', { class: 'myd-h', text: 'The day' }));
    if (!p.events.length) { wrap.appendChild(emptyEl(p.live ? 'Nothing on the calendar today. Enjoy the room.' : 'Nothing was on the calendar that day.')); return wrap; }
    var list = h('div', { class: 'timeline myday-list', id: 'timeline' });
    var cluster = null;
    function counts(ev) { var s = mydSpan(ev, p); return !s.allDay && s.start && s.end && s.end > s.start && ev.busy && !ev.muted; }
    function flush() {
      if (!cluster) return;
      if (cluster.rows.length > 1) {
        list.appendChild(h('div', { class: 'myday-bracket', role: 'group', 'aria-label': 'These overlap: ' + cluster.titles.join(' and ') },
          h('span', { class: 'bracket-label', 'aria-hidden': 'true' }, icon('warn', 'sm'), 'These overlap'), cluster.rows));
      } else list.appendChild(cluster.rows[0]);
      cluster = null;
    }
    p.events.forEach(function (ev) {
      var row = mydEventRow(ev, p);
      var s = mydSpan(ev, p);
      if (counts(ev) && cluster && s.start.getTime() <= cluster.end - 60000) {
        cluster.rows.push(row); cluster.titles.push(ev.title);
        if (s.end.getTime() > cluster.end) cluster.end = s.end.getTime();
        return;
      }
      flush();
      if (counts(ev)) cluster = { end: s.end.getTime(), rows: [row], titles: [ev.title] };
      else list.appendChild(row);
    });
    flush();
    wrap.appendChild(list);
    return wrap;
  }
  function mydEventRow(ev, p) {
    var s = mydSpan(ev, p), cls = 'ev myday-event';
    var isNow = false;
    if (p.live && !s.allDay && s.start && s.end) {
      if (s.end <= p.now) cls += ' past';
      else if (s.start <= p.now) isNow = true;
    }
    if (!ev.all_day && (ev.muted || !ev.busy)) cls += ' quiet';
    if (ev.all_day) cls += ' allday';
    var end = mydEndLabel(ev, p);
    return h('div', { class: cls, 'data-event-id': ev.id },
      h('div', { class: 'time' }, mydTimeLabel(ev, p), end ? h('small', { text: 'to ' + end }) : null),
      h('div', null,
        h('div', { class: 'title' }, ev.title || '(untitled)', isNow ? h('span', { class: 'nowpill', text: 'Now' }) : null),
        ev.location ? h('div', { class: 'where' }, icon('pin', 'sm'), h('span', { text: ev.location })) : null,
        mydTags(ev, p)));
  }

  /* ----- Overlaps today: strongest first, each with "Fine this time", "Never flag this" and "See the day" ----- */
  function mydOverlapsEl(p) {
    var box = h('div', { class: 'myday-overlaps', id: 'myday-overlaps' });
    box.appendChild(h('h3', { class: 'myd-h', text: 'Overlaps today' }));
    var u = mydView.undo;
    var canAct = !!p.cal;
    var shown = p.open;
    if (!shown.length && !p.settled.length && !u) {
      box.appendChild(h('p', { class: 'myd-quiet', text: 'No overlaps today.' }));
      return box;
    }
    shown.forEach(function (c) { box.appendChild(mydOverlapEl(c, p, canAct)); });
    if (u) {
      box.appendChild(h('div', { class: 'myday-undo', id: 'myday-undo', role: 'status' },
        h('span', { text: u.text }),
        h('button', { type: 'button', class: 'btn quiet', id: 'myday-undo-btn', onclick: mydUndo }, icon('undo', 'sm'), 'Undo')));
    }
    var settled = p.settled.filter(function (c) { return !(u && u.kind === 'ack' && u.id === c.id); });
    if (settled.length) {
      var n = settled.length;
      var btn = h('button', { type: 'button', class: 'btn quiet myday-settled', id: 'myday-settled', 'aria-expanded': mydView.openSettled ? 'true' : 'false', 'aria-controls': 'myday-settled-list',
        onclick: function () { mydView.openSettled = !mydView.openSettled; mydView.focus = '#myday-settled'; mydRepaint(); } },
        numWord(n) + ' ' + plural(n, 'overlap', 'overlaps') + ' marked fine');
      box.appendChild(btn);
      if (mydView.openSettled) {
        box.appendChild(h('ul', { class: 'myday-settled-list', id: 'myday-settled-list' }, settled.map(function (c) {
          return h('li', { 'data-conflict-id': c.id }, h('span', { text: c.summary }),
            canAct ? h('button', { type: 'button', class: 'btn quiet', onclick: function () { mydUnack(c); } }, MD.calendar.WORDS.unack) : null);
        })));
      }
    }
    if (state.prefsSave.error) box.appendChild(errorBox(state.prefsSave.error));
    return box;
  }
  function mydOverlapEl(c, p, canAct) {
    var sev = MD.calendar.severity(c.severity), CW = MD.calendar.WORDS;
    var s = parseDate(c.start), e = parseDate(c.end);
    var when = s && e ? (c.kind === 'tight' ? 'Gap ' : '') + MD.time.span(s, e, p.zone) : '';
    return h('div', { class: 'myday-overlap sev-' + sev.key, 'data-conflict-id': c.id, 'data-kind': c.kind, 'data-severity': c.severity },
      h('p', { class: 'ovl-top' }, icon(sev.icon, 'sm'), h('span', { class: 'sev', text: sev.words }), when ? h('span', { class: 'when', text: when }) : null),
      h('p', { class: 'ovl-text', text: c.summary || 'Two events overlap.' }),
      h('div', { class: 'btnrow ovl-acts' },
        canAct ? h('button', { type: 'button', class: 'btn quiet ovl-ack', onclick: function () { mydAck(c); } }, CW.ack) : null,
        canAct ? h('button', { type: 'button', class: 'btn quiet ovl-mute', onclick: function () { mydMuteSheet(c); } }, CW.mute) : null,
        h('a', { class: 'btn quiet arrow ovl-day', href: '#/calendar/' + p.day }, 'See the day')));
  }
  function mydAck(c) {
    mydView.undo = { kind: 'ack', id: c.id, text: MD.calendar.WORDS.acked };
    mydView.focus = '#myday-undo-btn';
    announce(MD.calendar.WORDS.acked + ' Undo is next to it.');
    mydSettle(MD.calendar.savePrefs({ acknowledge: [c.id] }));
  }
  function mydUnack(c) {
    mydView.undo = null;
    mydView.focus = '#myday-overlaps .myday-overlap[data-conflict-id="' + c.id + '"] .ovl-ack';
    announce('Flagged again.');
    mydSettle(MD.calendar.savePrefs({ unacknowledge: [c.id] }));
  }
  function mydMute(ev) {
    mydView.undo = { kind: 'mute', norm: normalizeTitle(ev.title), text: (ev.title || 'That event') + ' will not be flagged again.' };
    mydView.focus = '#myday-undo-btn';
    announce(mydView.undo.text + ' Undo is next to it.');
    mydSettle(MD.calendar.savePrefs({ mute: [ev.id] }));
  }
  function mydUndo() {
    var u = mydView.undo;
    if (!u) return;
    mydView.undo = null;
    mydView.focus = '#myday-overlaps';
    announce('Put back.');
    mydSettle(MD.calendar.savePrefs(u.kind === 'ack' ? { unacknowledge: [u.id] } : { unmute: [u.norm] }));
  }
  /* A refused change (nothing to change, not on the board) leaves the screen as it was. */
  function mydSettle(promise) {
    promise.then(function (r) { if (!r.ok) { mydView.undo = null; mydRepaint(); } });
  }
  /* "Never flag this": which of the overlapping events? Muting goes by title, so it covers every event with that title. */
  function mydMuteSheet(c) {
    var seen = {}, evs = [];
    c.event_ids.forEach(function (id) {
      var ev = calEvent(id);
      var t = ev ? normalizeTitle(ev.title) : '';
      if (ev && t && !seen[t]) { seen[t] = true; evs.push(ev); }
    });
    if (!evs.length) return;
    if (evs.length === 1) { mydMute(evs[0]); return; }   /* one title only: nothing to choose (the Calendar tab does the same) */
    var p = { cal: state.calendar }, CW = MD.calendar.WORDS;
    var title = h('h2', { class: 'duo', id: 'sheettitle', tabindex: '-1' }, duo(CW.muteTitle[0], CW.muteTitle[1]));
    var sheet = h('div', { class: 'sheet mute-sheet', id: 'mutesheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sheettitle' },
      h('p', { class: 'eyebrow', text: 'Overlaps' }), title,
      h('p', { class: 'lede', text: CW.muteLede }),
      h('div', { class: 'mute-picks' }, evs.map(function (ev) {
        var s = calSpan(ev);
        return h('button', { type: 'button', class: 'mute-pick', 'data-event-id': ev.id, onclick: function () { closeSheet(); mydMute(ev); } },
          h('span', { class: 'mp-title', text: ev.title || '(untitled)' }),
          h('span', { class: 'mp-meta', text: (s.start && !s.allDay ? fmtTime(s.start) + (s.end ? ' to ' + fmtTime(s.end) : '') : 'All day') + (ev.location ? ' · ' + ev.location : '') }),
          mydTags(ev, Object.assign(p, { partner: MD.calendar.partner() }), true));
      })),
      h('div', { class: 'btnrow one' }, h('button', { type: 'button', class: 'btn', id: 'mutecancel', onclick: closeSheet }, CW.muteKeep)));
    mountSheet(sheet, title);
  }

  /* ----- the partner's day, for information ----- */
  function mydPartnerEl(p) {
    var box = h('div', { class: 'myday-partner', id: 'myday-partner' });
    box.appendChild(h('h3', { class: 'myd-h' }, h('span', { class: 'dot ring info', 'aria-hidden': 'true' }), p.partner + ' today'));
    if (!p.partnerEvents.length) { box.appendChild(h('p', { class: 'myd-quiet', text: 'Nothing on ' + p.partner + "'s calendar today." })); return box; }
    box.appendChild(h('ul', { class: 'partner-list' }, p.partnerEvents.map(function (ev) {
      return h('li', { 'data-event-id': ev.id }, h('span', { class: 'pt', text: mydTimeLabel(ev, p) }), h('span', { class: 'pn', text: ev.title || '(untitled)' }));
    })));
    return box;
  }

  /* ----- reply windows: open stretches between now and the end of the day, with how many replies fit ----- */
  function mydWindows(p) {
    var cal = p.cal, out = [];
    /* from the start of the current minute, so a stretch is counted in whole minutes ("20 minutes open now") */
    var from = new Date(Math.floor(p.now.getTime() / 60000) * 60000);
    var slots = calFreeSlots({ groups: ['me', 'family'], minMinutes: MYD_MIN_WINDOW, from: from, to: p.day }, cal)
      .filter(function (s) { return s.day === p.day; });
    var todays = calEventsOn(p.day, cal);
    var left = p.counts.total;
    for (var i = 0; i < slots.length && out.length < 3; i++) {
      var sl = slots[i], start = parseDate(sl.start), end = parseDate(sl.end);
      var before = todays.filter(function (ev) { var s = calSpan(ev, cal); return !s.allDay && s.start && Math.abs(s.start - end) < 60000 && ev.busy && !ev.muted; })[0] || null;
      var fit = Math.floor(sl.minutes / MYD_REPLY_MINUTES);
      var w = { start: sl.start, end: sl.end, minutes: sl.minutes, isNow: start <= new Date(p.now.getTime() + 60000), before: before, fit: fit, takes: Math.min(fit, left), leftBefore: left };
      left -= w.takes;
      out.push(w);
      if (p.counts.total && left <= 0) break;
      if (!p.counts.total && out.length >= 2) break;
    }
    return out;
  }
  function mydWindowText(w, p, first) {
    var dur = mydDur(w.minutes);
    var head = w.before ? dur + ' open before ' + (w.before.title || 'your next event') + ' at ' + fmtTime(parseDate(w.before.start)) + '.'
      : dur + ' open' + (w.isNow ? ' now' : '') + ', to the end of your day.';
    var fit;
    if (!p.counts.total) fit = 'Nothing is waiting on a reply.';
    else if (w.fit < 1) fit = '';
    else if (w.takes >= w.leftBefore) fit = w.leftBefore === p.counts.total ? (w.leftBefore === 1 ? 'Time enough for the one reply.' : 'Time enough for all ' + mydLow(w.leftBefore) + ' replies.')
      : 'Time enough for the other ' + mydLow(w.leftBefore) + '.';
    else fit = numWord(w.fit) + ' ' + plural(w.fit, 'reply fits', 'replies fit') + '.';
    return [head, fit];
  }
  function mydWindowsEl(p) {
    var box = h('div', { class: 'reply-windows', id: 'reply-windows' });
    box.appendChild(h('h3', { class: 'myd-h', text: 'Time to reply' }));
    if (!p.cal) {
      box.appendChild(h('p', { class: 'myd-quiet', text: 'Open time for replies shows here once your calendars are on the board.' }));
    } else if (!p.windows.length) {
      box.appendChild(h('p', { class: 'myd-quiet', text: 'No open stretch of ' + MYD_MIN_WINDOW + ' minutes or more is left today. What needs you can wait for the morning.' }));
    } else {
      box.appendChild(h('div', { class: 'timeline windows' }, p.windows.map(function (w, i) {
        var t = mydWindowText(w, p, i === 0);
        return h('div', { class: 'ev reply-window' + (w.isNow ? ' now' : ''), 'data-start': w.start, 'data-minutes': String(w.minutes) },
          h('div', { class: 'time' }, w.isNow ? 'Now' : fmtTime(parseDate(w.start)), h('small', { text: 'to ' + fmtTime(parseDate(w.end)) })),
          h('div', null, h('div', { class: 'title', text: t[0] }), t[1] ? h('div', { class: 'fit', text: t[1] }) : null));
      })));
      box.appendChild(h('p', { class: 'myd-quiet small', text: 'About ten minutes a reply, to keep the estimate honest.' }));
    }
    if (p.counts.total) {
      box.appendChild(h('div', { class: 'btnrow win-acts' },
        h('a', { class: 'btn quiet arrow', id: 'start-run', href: '#/replies/run' }, 'Start a reply run'),
        h('a', { class: 'btn quiet', id: 'open-replies', href: '#/replies' }, 'Open Replies')));
    }
    return box;
  }

  /* ----- Needs you: counts that lead to Replies, the reply windows, then the mail cards ----- */
  function mydNeedsSection(p) {
    var sec = h('section', { class: 'sect needs', id: 'needs', 'aria-labelledby': 'h-attn' });
    sec.appendChild(h('div', { class: 'sect-h' }, h('h2', { class: 'duo', id: 'h-attn' }, duo('Needs', 'you'))));
    var c = p.counts;
    function count(n, one, many, id) {
      return h('a', { class: 'needs-count', id: id, href: '#/replies', 'aria-label': numWord(n) + ' ' + (n === 1 ? one : many) + '. Open Replies.' },
        h('span', { class: 'n', 'aria-hidden': 'true', text: String(n) }), h('span', { class: 'l', 'aria-hidden': 'true', text: n === 1 ? one : many }));
    }
    sec.appendChild(h('nav', { class: 'needs-counts', 'aria-label': 'What needs you' },
      count(c.mail, 'email', 'emails', 'count-mail'), count(c.texts, 'text', 'texts', 'count-texts'), count(c.waiting, 'waiting on others', 'waiting on others', 'count-waiting')));
    sec.appendChild(mydWindowsEl(p));

    var emails = p.mail;
    var accounts = acctList();
    sec.appendChild(h('h3', { class: 'myd-h', text: 'Mail that needs you' }));
    if (accounts.length > 1 || emails.length) {
      var chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filter by account' });
      chips.appendChild(chip('All', emails.length, state.acct === 'all', function () { state.acct = 'all'; renderList(); }));
      accounts.forEach(function (a, i) {
        var fk = a.key || 'L:' + a.label;
        var n = emails.filter(function (e) { return emailKey(e, accounts) === fk; }).length;
        chips.appendChild(chip(a.label || 'Account ' + (i + 1), n, state.acct === fk, function () { state.acct = fk; renderList(); }, i));
      });
      sec.appendChild(chips);
    }
    var shown = state.acct === 'all' ? emails : emails.filter(function (e) { return emailKey(e, accounts) === state.acct; });
    if (!shown.length) {
      var lab = '';
      accounts.forEach(function (a) { if ((a.key || 'L:' + a.label) === state.acct) lab = a.label; });
      sec.appendChild(emptyEl(lab ? 'Nothing from ' + lab + ' needs you right now.' : 'Nothing needs you this morning.'));
    } else {
      /* A phone shows the first few, so Tomorrow is not a long scroll away; the whole queue is one tap off in
         Replies. The wide layout has a pane of its own for the list, so it shows them all. */
      var cap = wide.matches ? shown.length : MYD_TOP_MAIL;
      var list = h('div', { class: 'items', id: 'attn' });
      shown.slice(0, cap).forEach(function (e) { list.appendChild(emailCard(e, accounts)); });
      sec.appendChild(list);
      if (shown.length > cap) {
        sec.appendChild(h('div', { class: 'btnrow more-mail' }, h('a', { class: 'btn quiet arrow', id: 'all-mail', href: '#/replies' }, 'See all ' + mydLow(emails.length) + ' in Replies')));
      }
    }
    return sec;
  }

  /* ----- Tomorrow, compact ----- */
  function mydTomorrowSection(p) {
    var sec = h('section', { class: 'sect myday-tomorrow', id: 'myday-tomorrow', 'aria-labelledby': 'h-tmrw' });
    var n = p.tomorrow.overlaps;
    sec.appendChild(h('div', { class: 'sect-h' },
      h('h2', { class: 'duo', id: 'h-tmrw' }, p.live ? duo('Tomorrow', 'looking ahead') : duo('The day', 'after')),
      n ? h('span', { class: 'count tmrw-overlaps', text: numWord(n) + ' ' + plural(n, 'overlap', 'overlaps') + ' to look at' }) : null));
    if (!p.tomorrow.events.length) sec.appendChild(emptyEl('Tomorrow is wide open so far.'));
    else {
      sec.appendChild(h('div', { class: 'timeline tmrw' }, p.tomorrow.events.map(function (ev) {
        return h('div', { class: 'ev myday-event' + (!ev.all_day && (ev.muted || !ev.busy) ? ' quiet' : ''), 'data-event-id': ev.id },
          h('div', { class: 'time', text: mydTimeLabel(ev, p.cal && !ev.fromBrief ? p : { cal: null }) }),
          h('div', null, h('div', { class: 'title', text: ev.title || '(untitled)' }), mydTags(ev, p, true)));
      })));
    }
    if (p.tomorrow.day) sec.appendChild(h('div', { class: 'btnrow' }, h('a', { class: 'btn quiet arrow', id: 'see-tomorrow', href: '#/calendar/' + p.tomorrow.day }, 'See tomorrow')));
    return sec;
  }

  function greetEl(now, name) {
    var hr = now.getHours();
    var part = hr < 12 ? 'morning' : hr < 17 ? 'afternoon' : 'evening';
    return name ? h('h1', { class: 'headline' }, 'Good ' + part + ', ', h('em', { text: name + '.' }))
      : h('h1', { class: 'headline' }, 'Good ', h('em', { text: part + '.' }));
  }
  /* The key an email is filed under on Today: its account_key, or "L:" + label when the brief has no key for it. */
  function emailKey(e, accounts) {
    var k = str(e.account_key);
    if (k) return k;
    for (var i = 0; i < accounts.length; i++) if (accounts[i].label === str(e.account)) return accounts[i].key || 'L:' + accounts[i].label;
    return '';
  }
  function itemFoot(reasonEls) {
    return h('span', { class: 'foot' },
      reasonEls && reasonEls.length ? h('span', { class: 'reasons' }, reasonEls) : null,
      h('span', { class: 'open', 'aria-hidden': 'true', text: 'Open →' }));
  }
  function emailCard(e, accounts) {
    var key = emailKey(e, accounts);
    if (key.indexOf('L:') === 0) key = '';
    var tid = str(e.thread_id);
    var reasons = arr(e.reasons).map(str).filter(Boolean);
    var hot = reasons.filter(function (r) { return /time-sensitive|urgent|deadline/i.test(r); });
    var rest = reasons.filter(function (r) { return hot.indexOf(r) < 0; });
    var ordered = hot.concat(rest);
    var showN = 4;
    var rEls = ordered.slice(0, showN).map(function (r) { return h('span', { class: 'reason' + (hot.indexOf(r) >= 0 ? ' hot' : ''), text: r }); });
    if (ordered.length > showN) rEls.push(h('span', { class: 'reason', text: '+' + (ordered.length - showN) + ' more' }));
    var sender = str(e.sender_name) || str(e.sender_email) || 'Unknown sender';
    return h('button', {
      type: 'button', class: 'item', 'data-key': convKeyOf(key, tid),
      onclick: function () {
        openConv(key, tid, { subject: str(e.subject), sender: sender, sender_email: str(e.sender_email), text: str(e.summary), account: str(e.account) });
      }
    },
      h('span', { class: 'toprow' }, accountTag(key, str(e.account)), h('span', { class: 'when', text: relTime(e.received_at) })),
      h('span', { class: 'who', text: sender }),
      h('span', { class: 'subj', text: str(e.subject) || '(no subject)' }),
      summaryEl(str(e.summary)),
      itemFoot(rEls));
  }
  function summaryEl(text) {
    if (!text) return null;
    return isHidden(text) ? privNote(text) : h('span', { class: 'sum', text: text });
  }
