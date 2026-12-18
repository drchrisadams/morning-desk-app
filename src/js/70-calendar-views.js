  /* ---------------------------- Calendar: the Lanes view and the Agenda view of one day ---------------------------- */
  /*
    Lanes: one column per lane that is switched on, a time gutter, all-day events in a band on top. The hours of
    day_window are drawn plainly; hours outside it are shown only when an event needs them, hatched and quiet.
    Every block is at least 44 px tall (a touch target), and blocks are packed side by side using that drawn
    height, so no two blocks in a column ever cover each other. Columns with side-by-side blocks get more room;
    empty ones get less. Reading order: lane by lane (each column is a labelled group), in time order.
  */
  var CV_MIN_BLOCK = 44;
  function cvMinutesIn(d, dayStart) { return (d.getTime() - dayStart.getTime()) / 60000; }
  function cvHourLabel(hr) { var h12 = hr % 12 || 12; return hr === 12 ? 'Noon' : h12 + (hr < 12 || hr === 24 ? ' AM' : ' PM'); }
  /* Packs blocks [{ top, bottom, ... }] into columns: each gets .col and .cols (of its cluster). */
  function cvPack(items) {
    items.sort(function (a, b) { return a.top - b.top || b.bottom - a.bottom; });
    var cluster = [], ends = [], clusterEnd = -1, maxCols = 1;
    function close() { cluster.forEach(function (it) { it.cols = ends.length; }); if (ends.length > maxCols) maxCols = ends.length; cluster = []; ends = []; }
    items.forEach(function (it) {
      if (cluster.length && it.top >= clusterEnd) close();
      var c = 0;
      while (c < ends.length && ends[c] > it.top) c++;
      ends[c] = it.bottom;
      it.col = c;
      cluster.push(it);
      clusterEnd = Math.max(clusterEnd, it.bottom);
    });
    if (cluster.length) close();
    return maxCols;
  }
  function cvBlockLabel(ev, c, day, laneKey, clash) {
    var bits = [ev.title || '(untitled)', cvEventTime(ev, c, day)];
    if (ev.location) bits.push(ev.location);
    if (ev.who === 'both') bits.push('with ' + MD.calendar.partner(c));
    if (laneKey) bits.push(cvLaneLabel(laneKey, c) + ' lane');
    if (clash) bits.push('overlaps something');
    if (ev.muted) bits.push('never flagged');
    if (!ev.busy && !ev.all_day) bits.push('marked free');
    return bits.join(', ');
  }
  function cvLanes(day, c, evs, clash, today) {
    var zone = cvZone(c), wide = MD.ui.wide(), HOUR = wide ? 64 : 60, LINE = wide ? 15 : 13;
    var lanes = c.lanes.filter(function (l) { return cvLaneOn(l.key); });
    var b = MD.time.dayBounds(day, zone), d0 = b[0], dayLen = cvMinutesIn(b[1], d0);
    var wsMin = cvMinutesIn(MD.time.zonedTime(day, c.day_window.start, zone), d0);
    var weMin = cvMinutesIn(MD.time.zonedTime(day, c.day_window.end, zone), d0);
    var timed = [], allday = [];
    evs.forEach(function (ev) {
      var sp = MD.calendar.span(ev, c);
      if (sp.allDay || !sp.start) { allday.push(ev); return; }
      var s = Math.max(0, cvMinutesIn(sp.start, d0));
      var e = Math.min(dayLen, sp.end && sp.end > sp.start ? cvMinutesIn(sp.end, d0) : s);
      timed.push({ ev: ev, s: s, e: e });
    });
    var vs = wsMin, ve = weMin;
    timed.forEach(function (t) { if (t.s < vs) vs = t.s; if (t.e > ve) ve = t.e; });
    vs = Math.max(0, Math.floor(vs / 60) * 60); ve = Math.min(Math.ceil(dayLen / 60) * 60, Math.ceil(ve / 60) * 60);
    if (ve <= vs) ve = vs + 60;
    var px = function (min) { return (min - vs) / 60 * HOUR; };
    var height = px(ve);

    /* one column per lane: its blocks, packed */
    var cols = lanes.map(function (l) {
      var items = [];
      timed.forEach(function (t) {
        if (t.ev.lanes.indexOf(l.key) < 0) return;
        var top = px(t.s);
        items.push({ t: t, top: top, bottom: Math.max(top + CV_MIN_BLOCK, px(t.e)) });
      });
      var maxCols = items.length ? cvPack(items) : 0;
      items.forEach(function (it) { if (it.bottom > height) height = it.bottom; });
      var hasAd = allday.some(function (ev) { return ev.lanes.indexOf(l.key) >= 0; });
      return { lane: l, items: items, weight: maxCols ? Math.min(maxCols, 2.2) : hasAd ? 0.8 : 0.6 };
    });
    var gutter = wide ? 52 : 30;
    var template = gutter + 'px ' + cols.map(function (k) { return 'minmax(0, ' + k.weight + 'fr)'; }).join(' ');
    var box = cvH('div', { class: 'cal-lanes', role: 'region', 'aria-label': 'Lanes for ' + cvDayLong(day, zone) });

    var head = cvH('div', { class: 'cal-lhead', 'aria-hidden': 'true' }, cvH('span'));
    cols.forEach(function (k) {
      var idx = MD.calendar.laneIndex(k.lane.key, c);
      head.appendChild(cvH('span', { class: 'cal-lh' + (k.lane.role === 'info' ? ' info' : '') }, cvH('span', { class: MD.ui.laneDotClass(k.lane.key === 'other' ? -1 : idx) }), cvH('span', { class: 't', text: k.lane.label })));
    });
    head.style.gridTemplateColumns = template;
    box.appendChild(head);

    if (allday.length) {
      var band = cvH('div', { class: 'cal-allday' }, cvH('span', { class: 'cal-adl', 'aria-hidden': 'true', text: 'All day' }));
      cols.forEach(function (k) {
        var cell = cvH('div', { class: 'cal-adcell', role: 'group', 'aria-label': k.lane.label + ', all day' });
        allday.forEach(function (ev) {
          if (ev.lanes.indexOf(k.lane.key) < 0) return;
          var idx = MD.calendar.laneIndex(k.lane.key, c);
          cell.appendChild(cvH('button', {
            type: 'button', class: 'cal-event cal-ad ' + cvLaneClass(k.lane.key === 'other' ? -1 : idx) + (k.lane.role === 'info' ? ' info' : ''),
            'data-event-id': ev.id, 'data-k': 'ev:' + k.lane.key + ':' + ev.id, 'aria-label': cvBlockLabel(ev, c, day, k.lane.key, false),
            onclick: function () { cvOpenEvent(ev.id, c, day); }
          }, cvH('span', { class: 't', text: ev.title || '(untitled)' })));
        });
        band.appendChild(cell);
      });
      band.style.gridTemplateColumns = template;
      box.appendChild(band);
    }

    var grid = cvH('div', { class: 'cal-grid' });
    grid.style.gridTemplateColumns = template;
    grid.style.height = Math.ceil(height) + 'px';
    var gut = cvH('div', { class: 'cal-gutter', 'aria-hidden': 'true' });
    for (var m = vs; m < ve; m += 60) {
      var lbl = cvH('span', { class: 'cal-hr' + (m < wsMin || m >= weMin ? ' off' : ''), text: cvHourLabel(Math.round(m / 60) % 24 === 0 && m > 0 ? 24 : Math.round(m / 60)) });
      lbl.style.top = px(m) + 'px';
      gut.appendChild(lbl);
    }
    grid.appendChild(gut);
    cols.forEach(function (k) {
      var idx = MD.calendar.laneIndex(k.lane.key, c);
      var n = k.items.length;
      var col = cvH('div', { class: 'cal-col' + (k.lane.role === 'info' ? ' info' : ''), role: 'group', 'aria-label': k.lane.label + (k.lane.role === 'info' ? ' (for information)' : '') + ', ' + (n ? n + ' ' + MD.time.plural(n, 'event', 'events') : 'nothing') });
      col.style.setProperty('--hour', HOUR + 'px');
      col.style.backgroundPosition = '0 ' + (px(Math.ceil(vs / 60) * 60)) + 'px';
      if (vs < wsMin) { var q1 = cvH('span', { class: 'cal-quiet', 'aria-hidden': 'true' }); q1.style.top = '0px'; q1.style.height = px(wsMin) + 'px'; col.appendChild(q1); }
      if (ve > weMin) { var q2 = cvH('span', { class: 'cal-quiet', 'aria-hidden': 'true' }); q2.style.top = px(weMin) + 'px'; q2.style.height = (height - px(weMin)) + 'px'; col.appendChild(q2); }
      k.items.sort(function (a, b2) { return a.top - b2.top || a.col - b2.col; }).forEach(function (it) {
        var ev = it.t.ev, isClash = !!clash[ev.id];
        var narrow = it.cols > 1;
        var blk = cvH('button', {
          type: 'button', class: 'cal-event cal-blk ' + cvLaneClass(k.lane.key === 'other' ? -1 : idx) + (k.lane.role === 'info' ? ' info' : '') +
            (isClash ? ' clash' : '') + (ev.muted ? ' muted' : '') + (!ev.busy ? ' free' : '') + (narrow ? ' narrow' : '') + (it.bottom - it.top >= (wide ? 60 : 72) && !narrow ? ' tall' : ''),
          'data-event-id': ev.id, 'data-lane': k.lane.key, 'data-k': 'ev:' + k.lane.key + ':' + ev.id,
          'aria-label': cvBlockLabel(ev, c, day, k.lane.key, isClash), onclick: function () { cvOpenEvent(ev.id, c, day); }
        },
          cvH('span', { class: 't' }, isClash ? cvIcon('warn', 'sm') : null, ev.title || '(untitled)'),
          cvH('span', { class: 'tm', text: cvClock(MD.calendar.span(ev, c).start, zone) }));
        blk.style.top = it.top + 'px';
        blk.style.height = (it.bottom - it.top - 2) + 'px';
        blk.firstChild.style.webkitLineClamp = String(Math.max(1, Math.floor((it.bottom - it.top - 8 - (blk.classList.contains('tall') ? LINE : 0)) / LINE)));
        blk.style.left = 'calc(' + (it.col * 100 / it.cols) + '% + ' + (it.col ? 1 : 0) + 'px)';
        blk.style.width = 'calc(' + (100 / it.cols) + '% - ' + (it.cols > 1 ? 2 : 0) + 'px)';
        col.appendChild(blk);
      });
      grid.appendChild(col);
    });
    /* now, on today */
    cvSt.nowLine = null;
    if (day === today) {
      var top = function (now) { var mm = cvMinutesIn(now, d0); return mm >= vs && mm <= ve ? px(mm) : null; };
      var line = cvH('span', { class: 'cal-now', id: 'cal-now', 'aria-hidden': 'true' }, cvH('span', { class: 'cal-now-l', text: 'Now' }));
      var t0 = top(new Date());
      if (t0 == null) line.hidden = true; else line.style.top = t0 + 'px';
      cvNowOverHours(gut, t0);
      line.style.setProperty('--gut', gutter + 'px');
      grid.appendChild(line);
      cvSt.nowLine = { top: top };
    }
    box.appendChild(grid);
    return box;
  }

  /* ----- Agenda: a list in time order; overlapping events are bracketed together ----- */
  function cvAgenda(day, c, evs, clash) {
    var zone = cvZone(c), list = cvH('div', { class: 'cal-agenda', role: 'list', 'aria-label': 'Agenda for ' + cvDayLong(day, zone) });
    var allday = [], timed = [];
    evs.forEach(function (ev) {
      var sp = MD.calendar.span(ev, c);
      if (sp.allDay || !sp.start) allday.push(ev); else timed.push({ ev: ev, s: sp.start.getTime(), e: sp.end && sp.end > sp.start ? sp.end.getTime() : sp.start.getTime() });
    });
    allday.forEach(function (ev) { list.appendChild(cvH('div', { role: 'listitem' }, cvRow(ev, c, day, clash))); });
    timed.sort(function (a, b) { return a.s - b.s || a.e - b.e; });
    var groups = [], cur = null;
    timed.forEach(function (t) {
      if (cur && t.s < cur.end) { cur.items.push(t); if (t.e > cur.end) cur.end = t.e; }
      else { cur = { items: [t], start: t.s, end: t.e }; groups.push(cur); }
    });
    groups.forEach(function (g) {
      if (g.items.length === 1) { list.appendChild(cvH('div', { role: 'listitem' }, cvRow(g.items[0].ev, c, day, clash))); return; }
      var hot = g.items.some(function (t) { return clash[t.ev.id]; });
      var caption = (hot ? 'Overlap to look at, ' : 'These overlap, ') + cvSpanText(new Date(g.start), new Date(g.end), zone);
      var inner = cvH('div', { role: 'list', 'aria-label': caption });
      g.items.forEach(function (t) { inner.appendChild(cvH('div', { role: 'listitem' }, cvRow(t.ev, c, day, clash))); });
      list.appendChild(cvH('div', { role: 'listitem', class: 'cal-cluster' + (hot ? ' hot' : '') },
        cvH('p', { class: 'cal-cluster-h', 'aria-hidden': 'true' }, cvIcon(hot ? 'warn' : 'info', 'sm'), cvH('span', { text: caption })),
        inner));
    });
    return list;
  }
  function cvRow(ev, c, day, clash) {
    var zone = cvZone(c), sp = MD.calendar.span(ev, c), isClash = !!clash[ev.id];
    var info = ev.who === 'partner';
    var timeEl;
    if (sp.allDay || !sp.start) timeEl = cvH('span', { class: 'time', text: 'All day' });
    else {
      var multi = cvEventTime(ev, c, day).indexOf(',') >= 0;
      timeEl = cvH('span', { class: 'time' }, cvClock(sp.start, zone), sp.end && sp.end > sp.start ? cvH('small', { text: multi ? 'to ' + cvDayShort(MD.time.isoDay(new Date(sp.end.getTime() - 1), zone), zone) + ', ' + cvClock(sp.end, zone) : 'to ' + cvClock(sp.end, zone) }) : null);
    }
    var notes = cvNotes(ev, c);
    return cvH('button', {
      type: 'button', class: 'cal-event cal-row' + (info ? ' info' : '') + (isClash ? ' clash' : '') + (ev.muted ? ' muted' : ''),
      'data-event-id': ev.id, 'data-k': 'row:' + ev.id, 'aria-label': cvBlockLabel(ev, c, day, '', isClash) + ', ' + ev.lanes.map(function (k) { return cvLaneLabel(k, c); }).join(' and '),
      onclick: function () { cvOpenEvent(ev.id, c, day); }
    },
      timeEl,
      cvH('span', { class: 'body' },
        cvH('span', { class: 'title' }, isClash ? cvIcon('warn', 'sm') : null, ev.title || '(untitled)'),
        ev.location ? cvH('span', { class: 'where' }, cvIcon('pin', 'sm'), cvH('span', { text: ev.location })) : null,
        cvH('span', { class: 'tags' },
          ev.lanes.map(function (k) { return MD.ui.laneTag(k, c); }),
          ev.who === 'both' ? cvH('span', { class: 'cal-with', text: 'with ' + MD.calendar.partner(c) }) : null,
          notes.length ? cvH('span', { class: 'cal-notes', text: notes.join(' · ') }) : null)));
  }
  /* Short notes about an event: repeating, free, muted, information only. */
  function cvNotes(ev, c) {
    var out = [];
    if (ev.who === 'partner') out.push('for information');
    if (ev.recurring) out.push('repeats');
    if (!ev.busy && !ev.all_day) out.push('marked free');
    if (ev.muted) out.push('never flagged');
    return out;
  }
