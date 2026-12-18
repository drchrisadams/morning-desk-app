  /* ---------------------------- Calendar: one event in full (a sheet on phones, a panel beside the board on wide screens) ---------------------------- */
  /*
    Title, time, place, lanes, "with {Partner}", notes, the overlaps it is part of, and the ways out:
    "Open in Google Calendar" (only a Google event link that passes the check below, rebuilt from its parts),
    "Open in Calendar" on an iPhone or iPad (calshow:<seconds since 2001-01-01 UTC>), and copying the details.
  */
  var CV_GCAL_HOSTS = ['www.google.com', 'calendar.google.com'];
  /* A Google Calendar event link from the data, or ''. Only https, only Google's calendar hosts and paths, and
     only the event id is carried over (encoded), so nothing else from the data reaches the address. */
  function cvGoogleLink(link) {
    var u;
    try { u = new URL(MD.ui.str(link)); } catch (e) { return ''; }
    if (u.protocol !== 'https:' || CV_GCAL_HOSTS.indexOf(u.hostname) < 0 || u.port || u.username || u.password) return '';
    if (!/^\/calendar(?:\/[A-Za-z0-9_\-/]*)?$/.test(u.pathname)) return '';
    var eid = u.searchParams.get('eid');
    if (!eid || !/^[A-Za-z0-9_\-=]{4,400}$/.test(eid)) return '';
    return u.origin + u.pathname + '?eid=' + encodeURIComponent(eid);
  }
  function cvIsIphone() {
    var ua = navigator.userAgent || '';
    return /iPhone|iPod|iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }
  /* Apple's calendar address for a moment: whole seconds since 2001-01-01 00:00 UTC. */
  function cvCalshow(d) { return 'calshow:' + Math.floor((d.getTime() - Date.UTC(2001, 0, 1)) / 1000); }
  function cvDetailsText(ev, c) {
    var zone = cvZone(c), sp = MD.calendar.span(ev, c);
    var day = sp.allDay ? sp.startDay : MD.time.isoDay(sp.start, zone);
    var lines = [ev.title || '(untitled)', cvDayLong(day, zone) + ', ' + cvEventTime(ev, c, day).replace(/^All day$/, 'all day')];
    if (ev.location) lines.push(ev.location);
    var lanes = ev.lanes.map(function (k) { return cvLaneLabel(k, c); }).join(', ');
    lines.push(lanes + (ev.who === 'both' ? ', with ' + MD.calendar.partner(c) : ''));
    return lines.join('\n');
  }
  function cvOpenEvent(id, c, day) {
    var ev = MD.calendar.event(id, c);
    if (!ev) return;
    if (MD.ui.wide()) {
      cvSt.open = { id: id, cal: c, day: day };
      cvSt.focusKey = 'detail-h';
      cvRepaint();
      var p = document.getElementById('cal-detail');
      if (p && p.scrollIntoView) { try { p.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ } }
      return;
    }
    var title = cvH('h2', { class: 'cal-d-title', id: 'cal-sheet-h', tabindex: '-1' }, ev.title || '(untitled)');
    var sheet = cvH('div', { class: 'sheet cal-sheet', id: 'cal-event-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'cal-sheet-h' },
      cvH('div', { class: 'cal-sheetbody' }, cvDetailNodes(ev, c, day, title)),
      cvH('div', { class: 'cal-sheetfoot' }, cvH('button', { type: 'button', class: 'btn quiet', id: 'cal-sheet-close', onclick: function () { MD.ui.sheet.close(); } }, 'Close')));
    MD.ui.sheet.mount(sheet, title);
  }
  function cvDetailPanel() {
    var o = cvSt.open, ev = o ? MD.calendar.event(o.id, o.cal) : null;
    if (!ev) { cvSt.open = null; return cvH('span'); }
    var title = cvH('h2', { class: 'cal-d-title', id: 'cal-detail-h', tabindex: '-1', 'data-k': 'detail-h' }, ev.title || '(untitled)');
    return cvH('section', { class: 'cal-panel', id: 'cal-detail', 'aria-labelledby': 'cal-detail-h' },
      cvDetailNodes(ev, o.cal, o.day, title),
      cvH('div', { class: 'cal-sheetfoot' }, cvH('button', { type: 'button', class: 'btn quiet', id: 'cal-detail-close', 'data-k': 'detail-close', onclick: function () {
        var back = 'ev:' + (ev.lanes[0] || '') + ':' + ev.id;
        cvSt.open = null; cvSt.focusKey = document.querySelector('#view [data-k="' + back + '"]') ? back : 'dayhead'; cvRepaint();
      } }, 'Close')));
  }
  function cvDetailNodes(ev, c, day, title) {
    var zone = cvZone(c), sp = MD.calendar.span(ev, c);
    var evDay = sp.allDay ? sp.startDay : sp.start ? MD.time.isoDay(sp.start, zone) : day;
    var out = [cvH('p', { class: 'eyebrow', text: cvDayLong(evDay, zone) }), title];
    var dl = cvH('dl', { class: 'cal-dl' });
    function row(k, v) { dl.appendChild(cvH('dt', { text: k })); dl.appendChild(cvH('dd', null, v)); }
    row('When', cvEventTime(ev, c, evDay));
    if (ev.location) row('Where', ev.location);
    row(ev.lanes.length === 1 ? 'Lane' : 'Lanes', cvH('span', { class: 'cal-d-lanes' }, ev.lanes.map(function (k) { return MD.ui.laneTag(k, c); })));
    if (ev.who === 'both') row('With', MD.calendar.partner(c) + ' (you are both due)');
    var notes = [];
    if (ev.who === 'partner') notes.push(MD.calendar.partner(c) + '’s calendar, shown for information.');
    if (ev.recurring) notes.push('Repeats.');
    if (!ev.busy && !ev.all_day) notes.push('Marked free, so it never counts as busy.');
    if (ev.muted) notes.push('Never flagged: it takes no part in overlaps or busy time.');
    if (notes.length) row('Notes', cvH('span', null, notes.map(function (n) { return cvH('span', { class: 'cal-d-note', text: n }); })));
    out.push(dl);
    var xs = c.conflicts.filter(function (x) { return x.event_ids.indexOf(ev.id) >= 0 && cvLive(x, c); });
    if (xs.length) {
      out.push(cvH('div', { class: 'cal-d-xs' }, cvH('p', { class: 'lbl', text: xs.length === 1 ? 'Overlap' : 'Overlaps' }),
        xs.map(function (x) {
          return cvH('p', { class: 'cal-d-x' + (x.acknowledged ? ' ack' : '') }, cvIcon(x.acknowledged ? 'check' : x.kind === 'same_event' ? 'info' : 'warn', 'sm'),
            cvH('span', { text: x.summary + (x.acknowledged ? ' (Fine this time.)' : '') }));
        })));
    }
    var ways = cvH('div', { class: 'cal-ways' });
    var g = cvGoogleLink(ev.link);
    if (g) ways.appendChild(cvH('a', { class: 'btn', id: 'cal-open-google', href: g, target: '_blank', rel: 'noopener noreferrer' }, cvIcon('external', 'sm'), 'Open in Google Calendar'));
    if (cvIsIphone() && sp.start) ways.appendChild(cvH('a', { class: 'btn', id: 'cal-open-apple', href: cvCalshow(sp.start) }, cvIcon('calendar', 'sm'), 'Open in Calendar'));
    ways.appendChild(cvH('button', { type: 'button', class: 'btn', id: 'cal-copy-event', onclick: function () {
      MD.ui.copyText(cvDetailsText(ev, c)).then(function () { cvToast('Copied the details.'); }, function () { cvToast('Copying did not work on this device.'); });
    } }, cvIcon('copy', 'sm'), 'Copy the details'));
    out.push(ways);
    return out;
  }
