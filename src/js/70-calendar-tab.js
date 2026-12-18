  /* ---------------------------- Calendar tab (CONTRACT-1.2 sections 2, 5, 6, 11, 12): state, addresses, the screen ---------------------------- */
  /*
    #/calendar and #/calendar/<YYYY-MM-DD>. The board is MD.calendar.get(); "Look further ahead" adds more
    calendars (MD.calendar.loadRange) that are shown beside it in the same views and never replace it.
    Files: 70-calendar-tab (this: state, the screen, states), 70-calendar-views (Lanes and Agenda),
    70-calendar-overlaps (the overlap list, Fine this time, Never flag this, undo, muted titles),
    70-calendar-detail (the event sheet or side panel), 70-calendar-find (Find a time, Look further ahead).
    Every top-level name here starts with "cv". Remembered on the device: cal.view, cal.filters, cal.find.
  */
  var cvH = MD.ui.h, cvIcon = MD.ui.icon;
  var CV_FIND_WHO = ['me', 'both', 'all'], CV_FIND_LEN = [30, 45, 60, 90, 120], CV_FIND_DAYS = ['today', 'tomorrow', 'week', 'range'];
  var CV_STALE_MS = 26 * 60 * 60 * 1000;
  var cvSt = {
    day: '', wanted: '', view: MD.store.get('cal.view') === 'agenda' ? 'agenda' : 'lanes',
    filters: cvObj(MD.store.get('cal.filters')), allOverlaps: false, open: null,
    stripScroll: null, stripDay: '', extra: [], further: null, furtherError: null, rebuild: null,
    find: cvFindPrefs(MD.store.get('cal.find')), findAll: false, picked: {}, toastTimer: null, focusKey: '', tick: null, nowLine: null
  };
  function cvObj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function cvFindPrefs(x) {
    x = cvObj(x);
    return {
      who: CV_FIND_WHO.indexOf(x.who) >= 0 ? x.who : 'me',
      len: CV_FIND_LEN.indexOf(x.len) >= 0 ? x.len : 60,
      days: CV_FIND_DAYS.indexOf(x.days) >= 0 ? x.days : 'week'
    };
  }

  MD.tabs.register({
    key: 'calendar', label: 'Calendar', icon: 'calendar', order: 20, single: true, render: cvRender,
    onShow: function () {
      var s = MD.state.calendarStatus;
      if (!MD.state.calendar && MD.configured() && (s === 'idle' || s === 'error')) MD.data.loadCalendar();
      cvStartTick();
    },
    onHide: function () { cvStopTick(); cvToastClose(); }
  });
  /* #/calendar/<day>: the Calendar tab on that day. (The core has no public "show this tab" call for a route,
     so this uses the router's own setTab, then repaints through MD.render.) */
  MD.routes.register({ name: 'calendar-day', pattern: /^#\/calendar\/(\d{4}-\d{2}-\d{2})$/, show: function (m) {
    if (!MD.time.isDay(m[1])) return false;
    var was = MD.tabs.current();
    cvSt.day = m[1]; cvSt.wanted = m[1]; cvSt.open = null;
    setTab('calendar');
    document.body.classList.remove('has-detail');
    MD.render.chrome(); MD.render.list(); MD.render.detail();
    if (was !== 'calendar' && !MD.ui.wide()) window.scrollTo(0, 0);
  } });
  MD.on('calendar', function () {
    if (!MD.calendar.get()) { cvSt.extra = []; cvSt.picked = {}; }
    if (MD.tabs.current() === 'calendar') cvRepaint();
  });
  MD.on('prefs', function (d) {
    if (MD.tabs.current() !== 'calendar') return;
    if (d && d.phase === 'saved') MD.ui.announce('Your calendar choices are saved.');
    /* 'changed', 'saved' and 'failed' each arrive straight after a 'calendar' event, which has just painted this
       very state; only 'saving' (the status line) needs a paint of its own. */
    if (d && d.phase !== 'saving') return;
    cvRepaint();
  });
  MD.on('brief', function () { if (MD.tabs.current() === 'calendar') cvRepaint(); });

  /* Repaints the screen, keeping the focused control (by its data-k) and the day strip's scroll. */
  function cvRepaint() {
    var a = document.activeElement, k = cvSt.focusKey || (a && a.getAttribute && a.closest && a.closest('#view') ? a.getAttribute('data-k') : '');
    cvSt.focusKey = '';
    var y = window.scrollY, pane = document.getElementById('pane-list'), py = pane ? pane.scrollTop : 0;
    MD.render.list();
    if (!MD.ui.wide()) window.scrollTo(0, y); else if (pane) pane.scrollTop = py;
    if (k) {
      var el = document.querySelector('#view [data-k="' + k.replace(/["\\]/g, '') + '"]');
      if (el) { try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
  }

  /* ----- days, lanes and formatting ----- */
  /* Every loaded day in order: the board's, then the further-ahead ones the board does not cover. */
  function cvDays() {
    var cal = MD.calendar.get(), out = [], seen = {};
    if (!cal) return out;
    function add(c, extra) {
      var d = c.range.start;
      for (var g = 0; d && d < c.range.end && g < 400; g++, d = MD.time.addDays(d, 1)) {
        if (!seen[d]) { seen[d] = true; out.push({ day: d, cal: c, extra: extra }); }
      }
    }
    add(cal, false);
    cvSt.extra.forEach(function (c) { add(c, true); });
    out.sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : 0; });
    return out;
  }
  function cvEntry(days, day) { for (var i = 0; i < days.length; i++) if (days[i].day === day) return days[i]; return null; }
  function cvZone(c) { return MD.calendar.zone(c || MD.calendar.get()); }
  function cvToday(c) { return MD.time.today(cvZone(c)); }
  function cvLaneOn(key) {
    if (Object.prototype.hasOwnProperty.call(cvSt.filters, key)) return !!cvSt.filters[key];
    return key !== 'other';
  }
  function cvShown(ev) { return !ev.lanes.length || ev.lanes.some(cvLaneOn); }
  function cvLaneClass(idx) { return idx < 0 ? 'kx' : 'k' + (idx % 4) + (Math.floor(idx / 4) % 2 ? ' ring' : ''); }
  function cvLaneLabel(key, c) { var l = MD.calendar.lane(key, c); return l ? l.label : key; }
  function cvClock(d, zone) { return MD.time.fmt(d, { hour: 'numeric', minute: '2-digit' }, zone).replace(/\s/g, ' '); }
  /* "2:00 to 3:00 PM", "10:45 AM to 2:00 PM" */
  function cvSpanText(s, e, zone) { return MD.time.span(s, e, zone); }
  function cvNoon(day, zone) { return MD.time.zonedTime(day, '12:00', zone); }
  function cvDayLong(day, zone) { return MD.time.fmt(cvNoon(day, zone), { weekday: 'long', month: 'long', day: 'numeric' }, zone); }
  function cvDayShort(day, zone) { return MD.time.fmt(cvNoon(day, zone), { weekday: 'short', month: 'short', day: 'numeric' }, zone); }
  function cvLengthText(min) {
    var hrs = Math.floor(min / 60), m = min % 60;
    if (!hrs) return MD.time.minutes(m);
    return hrs + ' ' + MD.time.plural(hrs, 'hour', 'hours') + (m ? ' ' + m + ' min' : '');
  }
  /* What an event's time reads as, on the day it is shown. */
  function cvEventTime(ev, c, day) {
    var zone = cvZone(c), sp = MD.calendar.span(ev, c);
    if (sp.allDay) {
      var last = MD.time.addDays(sp.endDay, -1);
      return last > sp.startDay ? 'All day, ' + cvDayShort(sp.startDay, zone) + ' to ' + cvDayShort(last, zone) : 'All day';
    }
    if (!sp.start) return '';
    if (!sp.end || sp.end <= sp.start) return cvClock(sp.start, zone);
    var sd = MD.time.isoDay(sp.start, zone), ed = MD.time.isoDay(new Date(sp.end.getTime() - 1), zone);
    if (sd === ed) return cvSpanText(sp.start, sp.end, zone);
    return cvDayShort(sd, zone) + ', ' + cvClock(sp.start, zone) + ' to ' + cvDayShort(ed, zone) + ', ' + cvClock(sp.end, zone);
  }
  /* Overlaps that still count: an overlap with an event muted on this device is not shown (further-ahead copies). */
  function cvLive(x, c) { return !x.event_ids.some(function (id) { var ev = MD.calendar.event(id, c); return ev && ev.muted; }); }
  function cvConflictsOn(day, c) { return MD.calendar.conflictsOn(day, c).filter(function (x) { return cvLive(x, c); }); }
  function cvUnsettled(x) { return !x.acknowledged && x.kind !== 'same_event'; }
  function cvClashIds(list) {
    var ids = {};
    list.forEach(function (x) { if (cvUnsettled(x)) x.event_ids.forEach(function (id) { ids[id] = true; }); });
    return ids;
  }

  /* ----- choosing a day ----- */
  function cvSelect(day, focusHeading) {
    cvSt.day = day; cvSt.wanted = ''; cvSt.open = null;
    try { history.replaceState(null, '', '#/calendar/' + day); } catch (e) { /* the address simply stays */ }
    if (focusHeading) cvSt.focusKey = 'dayhead';
    cvRepaint();
  }
  function cvStep(n) {
    var days = cvDays(), i = -1;
    for (var k = 0; k < days.length; k++) if (days[k].day === cvSt.day) i = k;
    var j = i + n;
    if (i >= 0 && j >= 0 && j < days.length) { cvSelect(days[j].day); MD.ui.announce(cvDayLong(days[j].day, cvZone(days[j].cal))); }
  }

  /* ---------------------------- the screen ---------------------------- */
  function cvRender(el) {
    var cal = MD.calendar.get(), st = MD.state;
    var wrap = cvH('div', { class: 'cal', id: 'cal' });
    el.appendChild(wrap);
    if (!MD.configured()) {
      wrap.appendChild(cvH('p', { class: 'eyebrow', text: 'Calendar' }));
      wrap.appendChild(cvH('h1', { class: 'headline duo' }, MD.ui.duo('Your', 'calendars')));
      wrap.appendChild(cvH('p', { class: 'lede', text: 'Connect this device in Settings first, and your five calendars will be laid out here side by side.' }));
      wrap.appendChild(cvH('div', { class: 'btnrow sect' }, cvH('button', { type: 'button', class: 'btn primary', onclick: function () { MD.routes.go('settings'); } }, 'Open Settings')));
      return;
    }
    if (!cal) { cvNoCalendar(wrap); return; }
    var zone = cvZone(cal), today = cvToday(cal), days = cvDays();
    var entry = cvEntry(days, cvSt.day);
    if (!entry && !(cvSt.wanted && cvSt.wanted === cvSt.day)) {
      entry = cvEntry(days, today) || days[0] || null;
      cvSt.day = entry ? entry.day : '';
    }
    var gen = MD.time.parse(cal.generated_at);
    wrap.appendChild(cvH('p', { class: 'eyebrow', text: gen ? 'Calendar \u00b7 updated ' + MD.time.fmt(gen, { weekday: 'short', hour: 'numeric', minute: '2-digit' }, zone) : 'Calendar' }));
    wrap.appendChild(cvH('h1', { class: 'headline duo' }, MD.ui.duo('Your', 'days')));
    var lede = cvLede(cal, today);
    if (lede) wrap.appendChild(cvH('p', { class: 'lede', id: 'cal-lede', text: lede }));
    cvStates(wrap, cal, gen);

    var main = cvH('div', { class: 'cal-main' });
    var side = cvH('div', { class: 'cal-side' });
    wrap.appendChild(cvH('div', { class: 'cal-layout' }, main, side));

    var strip = cvStrip(days, today);
    main.appendChild(strip);
    if (entry) {
      cvDayBlock(main, entry, today);
    } else {
      main.appendChild(cvH('h2', { class: 'duo cal-dayh', id: 'cal-day-h', tabindex: '-1', 'data-k': 'dayhead' }, MD.ui.duo(cvSt.day ? cvDayLong(cvSt.day, zone) : 'No days', '')));
      main.appendChild(cvH('div', { id: 'cal-board', class: 'cal-board' }, cvMissingDay(cvSt.day)));
    }
    /* the side: the open event (wide screens), the overlaps, Find a time, Look further ahead, muted titles */
    if (cvSt.open && MD.ui.wide()) side.appendChild(cvDetailPanel());
    side.appendChild(cvOverlapsSection(entry, days));
    side.appendChild(cvFindSection(days, today));
    side.appendChild(cvFurtherSection(days));
    var muted = cvMutedSection(cal);
    if (muted) side.appendChild(muted);
    side.appendChild(cvH('div', { class: 'about' }, MD.ui.sprig()));
    cvPlaceStrip(strip);
  }

  /* No calendar yet, still loading, or it could not be read. */
  function cvNoCalendar(wrap) {
    var st = MD.state;
    wrap.appendChild(cvH('p', { class: 'eyebrow', text: 'Calendar' }));
    wrap.appendChild(cvH('h1', { class: 'headline duo' }, MD.ui.duo('Your', 'days')));
    if (st.calendarStatus === 'none') {
      wrap.appendChild(cvH('div', { class: 'sect', id: 'cal-none' },
        MD.ui.empty('No calendar yet.'),
        cvH('p', { class: 'lede', text: 'Your five calendars are laid out here once the engine has built them. That happens with the next brief, or tap Rebuild now to make one.' })));
      cvRebuildBlock(wrap);
    } else if (st.calendarStatus === 'error') {
      wrap.appendChild(MD.ui.errorBox(st.calendarError, function () { MD.data.loadCalendar(); }));
    } else {
      wrap.appendChild(cvH('div', { class: 'progbox', id: 'cal-loading', role: 'status' }, cvH('div', { class: 'progress' },
        cvH('span', { class: 'pulse', 'aria-hidden': 'true' }),
        cvH('div', null, cvH('div', { class: 'ptitle', text: 'Getting your calendar' }), cvH('div', { class: 'pdetail', text: 'One moment.' })))));
    }
  }
  function cvRebuildBlock(wrap) {
    var r = cvSt.rebuild;
    if (r && r.error) wrap.appendChild(MD.ui.errorBox(r.error, function () { cvSt.rebuild = null; cvRebuild(); }));
    else if (r) wrap.appendChild(cvH('div', { class: 'progbox', id: 'cal-rebuildprog' }, MD.ui.progress('refresh', r, function () { r.ctrl.abort(); }, 'Stop waiting')));
    else wrap.appendChild(cvH('div', { class: 'btnrow cal-rebuildrow' }, cvH('button', { type: 'button', class: 'btn', id: 'cal-rebuild', 'data-k': 'rebuild', onclick: cvRebuild }, 'Rebuild now')));
  }
  /* Rebuild now: the refresh action, then the brief and calendar are read again. */
  function cvRebuild() {
    if (cvSt.rebuild && !cvSt.rebuild.error) return;
    var ctrl = new AbortController();
    var op = { ctrl: ctrl, started: Date.now(), waiting: false };
    cvSt.rebuild = op;
    function paint() { if (MD.tabs.current() === 'calendar') cvRepaint(); }
    paint();
    MD.engine.run('refresh', {}, { signal: ctrl.signal, op: op, onChange: paint }).then(function () {
      cvSt.rebuild = null;
      return MD.data.loadBrief();
    }, function (e) {
      cvSt.rebuild = e && e.kind === 'cancelled' ? null : { error: e };
      paint();
      if (e && e.kind === 'timeout') MD.data.loadBrief();
    });
  }

  /* The quick reading: today in one or two sentences, and when he is next free. */
  function cvLede(cal, today) {
    if (!(cal.range.start <= today && today < cal.range.end)) return '';
    var zone = cvZone(cal), now = new Date();
    var evs = MD.calendar.eventsOn(today, cal).filter(function (ev) { return ev.my_day || ev.who === 'both'; });
    var n = evs.length;
    var todayX = cvConflictsOn(today, cal).filter(cvUnsettled).length;
    var allX = cal.conflicts.filter(function (x) { return cvUnsettled(x) && cvLive(x, cal); }).length;
    var s = n ? 'Today has ' + MD.time.numWord(n).toLowerCase() + ' ' + MD.time.plural(n, 'thing', 'things') : 'Today is clear';
    s += todayX ? ', and ' + MD.time.numWord(todayX).toLowerCase() + ' ' + MD.time.plural(todayX, 'overlap needs', 'overlaps need') + ' a look.' : '.';
    var we = MD.time.zonedTime(today, cal.day_window.end, zone);
    var slots = MD.calendar.freeSlots({ groups: ['me'], minMinutes: 30, from: now, to: today }, cal);
    if (slots.length) {
      var a = new Date(slots[0].start), b = new Date(slots[0].end);
      if (a.getTime() <= now.getTime() + 60000) s += b.getTime() >= we.getTime() ? ' You are free for the rest of the day.' : ' You are free until ' + cvClock(b, zone) + '.';
      else s += ' Your next open stretch starts at ' + cvClock(a, zone) + '.';
    } else if (now < we) s += ' No open stretch is left today.';
    var later = allX - todayX;
    if (later > 0) s += ' ' + MD.time.numWord(later) + ' more ' + MD.time.plural(later, 'overlap', 'overlaps') + ' ahead.';
    return s;
  }
  /* Notices, an old calendar, a failed read, a failed save. */
  function cvStates(wrap, cal, gen) {
    var st = MD.state;
    if (gen && Date.now() - gen.getTime() > CV_STALE_MS) {
      wrap.appendChild(cvH('div', { class: 'callout plain', id: 'cal-stale' }, cvIcon('info'),
        cvH('div', { class: 'body' }, cvH('div', { text: 'This calendar was made ' + MD.time.stamp(cal.generated_at) + ', so it may be missing recent changes. Rebuild now for a fresh one.' }))));
      cvRebuildBlock(wrap);
    }
    if (cal.notices.length) {
      wrap.appendChild(cvH('div', { class: 'callout', id: 'cal-notices' }, cvIcon('warn'),
        cvH('ul', { class: 'body' }, cal.notices.map(function (n) { return cvH('li', { text: n }); }))));
    }
    var unplaced = MD.ui.unplacedNote();
    if (unplaced) wrap.appendChild(unplaced);
    if (st.calendarError) {
      wrap.appendChild(cvH('div', { class: 'callout plain', id: 'cal-readerr' }, cvIcon('info'),
        cvH('div', { class: 'body', text: 'I could not check for a newer calendar just now, so this is the last one I read.' })));
    }
    if (st.prefsSave.error) wrap.appendChild(cvH('div', { id: 'cal-saveerr' }, MD.ui.errorBox(st.prefsSave.error)));
  }

  /* ----- the day strip ----- */
  function cvStrip(days, today) {
    var nav = cvH('div', { class: 'cal-strip', id: 'cal-strip', role: 'group', 'aria-label': 'Days' });
    var prevMonth = '';
    days.forEach(function (d, i) {
      var zone = cvZone(d.cal), noon = cvNoon(d.day, zone);
      var month = MD.time.fmt(noon, { month: 'short' }, zone);
      var showMonth = month !== prevMonth;
      prevMonth = month;
      var x = cvConflictsOn(d.day, d.cal).filter(cvUnsettled).length;
      var isToday = d.day === today, sel = d.day === cvSt.day;
      var label = cvDayLong(d.day, zone) + (isToday ? ', today' : '') + (x ? ', ' + x + ' ' + MD.time.plural(x, 'overlap', 'overlaps') + ' to look at' : '');
      if (d.extra && i > 0 && !days[i - 1].extra) nav.appendChild(cvH('span', { class: 'cal-strip-gap', 'aria-hidden': 'true' }));
      nav.appendChild(cvH('button', {
        type: 'button', class: 'cal-day' + (x ? ' has-x' : '') + (d.extra ? ' extra' : ''), 'data-day': d.day, 'data-k': 'day:' + d.day,
        'aria-pressed': sel ? 'true' : 'false', 'aria-current': isToday ? 'date' : null, 'aria-label': label,
        onclick: function () { cvSelect(d.day); }
      },
        cvH('span', { class: 'mo', text: showMonth ? month : '' }),
        cvH('span', { class: 'wd', text: isToday ? 'Today' : MD.time.fmt(noon, { weekday: 'short' }, zone) }),
        cvH('span', { class: 'dn', text: String(+d.day.slice(8, 10)) }),
        cvH('span', { class: 'mk' }, x ? cvIcon('warn', 'sm') : null)));
    });
    nav.addEventListener('scroll', function () { cvSt.stripScroll = nav.scrollLeft; }, { passive: true });
    return nav;
  }
  /* After the strip is in the page: keep where he scrolled it, or bring a newly chosen day into view. */
  function cvPlaceStrip(strip) {
    var sel = strip.querySelector('[aria-pressed="true"]');
    if (cvSt.stripDay !== cvSt.day || cvSt.stripScroll == null) {
      cvSt.stripDay = cvSt.day;
      if (sel) {
        var target = sel.offsetLeft - (strip.clientWidth - sel.offsetWidth) / 2;
        var cur = cvSt.stripScroll == null ? 0 : cvSt.stripScroll;
        strip.scrollLeft = sel.offsetLeft < cur || sel.offsetLeft + sel.offsetWidth > cur + strip.clientWidth ? Math.max(0, target) : cur;
      }
      cvSt.stripScroll = strip.scrollLeft;
    } else strip.scrollLeft = cvSt.stripScroll;
  }

  /* ----- the chosen day: heading, switch, filters, board ----- */
  function cvDayBlock(main, entry, today) {
    var c = entry.cal, day = entry.day, zone = cvZone(c);
    var days = cvDays(), idx = -1;
    for (var i = 0; i < days.length; i++) if (days[i].day === day) idx = i;
    var rel = day === today ? 'Today' : day === MD.time.addDays(today, 1) ? 'Tomorrow' : day === MD.time.addDays(today, -1) ? 'Yesterday' : '';
    main.appendChild(cvH('h2', { class: 'duo cal-dayh', id: 'cal-day-h', tabindex: '-1', 'data-k': 'dayhead' }, MD.ui.duo(cvDayLong(day, zone), rel)));
    var seg = cvH('div', { class: 'cal-seg', role: 'group', 'aria-label': 'View' },
      ['lanes', 'agenda'].map(function (v) {
        return cvH('button', { type: 'button', 'data-view': v, 'data-k': 'view:' + v, 'aria-pressed': cvSt.view === v ? 'true' : 'false', onclick: function () {
          cvSt.view = v; MD.store.set('cal.view', v); cvSt.focusKey = 'view:' + v; cvRepaint();
        } }, cvH('span', { text: v === 'lanes' ? 'Lanes' : 'Agenda' }));
      }));
    var navs = cvH('div', { class: 'cal-navs' },
      cvH('button', { type: 'button', class: 'cal-nav', id: 'cal-prev', 'data-k': 'prev', 'aria-label': 'Previous day', disabled: idx <= 0, onclick: function () { cvSt.focusKey = 'prev'; cvStep(-1); } }, cvIcon('back')),
      cvH('button', { type: 'button', class: 'cal-nav next', id: 'cal-next', 'data-k': 'next', 'aria-label': 'Next day', disabled: idx < 0 || idx >= days.length - 1, onclick: function () { cvSt.focusKey = 'next'; cvStep(1); } }, cvIcon('back')));
    main.appendChild(cvH('div', { class: 'cal-ctl' }, seg, navs));

    var all = MD.calendar.eventsOn(day, c);
    var filters = cvH('div', { class: 'chips cal-filters', role: 'group', 'aria-label': 'Lanes to show' });
    c.lanes.forEach(function (l, li) {
      var on = cvLaneOn(l.key), n = all.filter(function (ev) { return ev.lanes.indexOf(l.key) >= 0; }).length;
      filters.appendChild(cvH('button', {
        type: 'button', class: 'chip cal-lf' + (l.role === 'info' ? ' info' : ''), 'data-lane-filter': l.key, 'data-k': 'lf:' + l.key,
        'aria-pressed': on ? 'true' : 'false', 'aria-label': l.label + (l.role === 'info' ? ' (for information)' : '') + ', ' + n + ' ' + MD.time.plural(n, 'event', 'events') + ' this day',
        onclick: function () { cvSt.filters[l.key] = !on; MD.store.set('cal.filters', cvSt.filters); cvSt.focusKey = 'lf:' + l.key; cvRepaint(); }
      }, cvH('span', { class: MD.ui.laneDotClass(l.key === 'other' ? -1 : li) }), cvH('span', { class: 'l', text: l.label }), cvH('span', { class: 'n', text: String(n) })));
    });
    main.appendChild(filters);

    var shown = all.filter(cvShown);
    var clash = cvClashIds(cvConflictsOn(day, c));
    var board = cvH('div', { id: 'cal-board', class: 'cal-board', 'data-view': cvSt.view, 'data-day': day });
    if (!all.length) board.appendChild(MD.ui.empty('Nothing on the calendar.'));
    else if (!shown.length || !c.lanes.some(function (l) { return cvLaneOn(l.key); })) {
      board.appendChild(cvH('div', { class: 'cal-filtered' }, MD.ui.empty('Everything on this day is in lanes you have turned off.'),
        cvH('div', { class: 'btnrow' }, cvH('button', { type: 'button', class: 'btn quiet', id: 'cal-showall', 'data-k': 'showall', onclick: function () {
          c.lanes.forEach(function (l) { if (l.key !== 'other') cvSt.filters[l.key] = true; });
          MD.store.set('cal.filters', cvSt.filters); cvRepaint();
        } }, 'Show every lane'))));
    } else if (cvSt.view === 'agenda') board.appendChild(cvAgenda(day, c, shown, clash));
    else board.appendChild(cvLanes(day, c, shown, clash, today));
    cvSwipe(board);
    main.appendChild(board);
  }
  /* A sideways swipe on the board goes to the next or previous day. */
  function cvSwipe(el) {
    var t = null;
    el.addEventListener('touchstart', function (ev) { t = ev.touches.length === 1 ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY } : null; }, { passive: true });
    el.addEventListener('touchend', function (ev) {
      if (!t || !ev.changedTouches.length) return;
      var dx = ev.changedTouches[0].clientX - t.x, dy = ev.changedTouches[0].clientY - t.y;
      t = null;
      if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) cvStep(dx < 0 ? 1 : -1);
    }, { passive: true });
  }
  /* A day that is not loaded (an address from elsewhere): offer to load it. */
  function cvMissingDay(day) {
    var box = cvH('div', { class: 'cal-missing' });
    if (!day) { box.appendChild(MD.ui.empty('Nothing on the calendar.')); return box; }
    box.appendChild(MD.ui.empty('That day is not on the calendar yet.'));
    if (cvSt.further) return box;
    box.appendChild(cvH('div', { class: 'btnrow' }, cvH('button', { type: 'button', class: 'btn', id: 'cal-loadday', 'data-k': 'loadday', onclick: function () { cvFurther(day); } }, 'Load two weeks from that day')));
    return box;
  }

  /* ----- the "now" line moves once a minute; nothing else repaints by itself ----- */
  function cvStartTick() {
    cvStopTick();
    cvSt.tick = setInterval(function () {
      var n = cvSt.nowLine, el = document.getElementById('cal-now');
      if (!n || !el) return;
      var top = n.top(new Date());
      if (top == null) el.hidden = true; else { el.hidden = false; el.style.top = top + 'px'; }
      cvNowOverHours(document.querySelector('#cal-board .cal-gutter'), top);
    }, 60000);
  }
  /* The "Now" label sits in the hour gutter: an hour label it would cover steps aside while it is there. */
  function cvNowOverHours(gut, top) {
    var hrs = gut ? gut.children : [];
    for (var i = 0; i < hrs.length; i++) hrs[i].classList.toggle('behind', top != null && Math.abs(parseFloat(hrs[i].style.top) - top) < 11);
  }
  function cvStopTick() { if (cvSt.tick) clearInterval(cvSt.tick); cvSt.tick = null; }

  /* ----- a short note at the foot of the screen, with Undo ----- */
  function cvToast(text, undo) {
    cvToastClose();
    var t = cvH('div', { class: 'cal-toast', id: 'cal-toast' }, cvH('span', { class: 'msg', text: text }),
      undo ? cvH('button', { type: 'button', class: 'cal-undo', id: 'cal-undo', onclick: function () { cvToastClose(); undo(); } }, cvIcon('undo', 'sm'), 'Undo') : null);
    document.body.appendChild(t);
    MD.ui.announce(text + (undo ? ' Undo is there for a few seconds.' : ''));
    cvSt.toastTimer = setTimeout(cvToastClose, undo ? 9000 : 4000);
  }
  function cvToastClose() {
    clearTimeout(cvSt.toastTimer);
    var t = document.getElementById('cal-toast');
    if (t) t.parentNode.removeChild(t);
  }
