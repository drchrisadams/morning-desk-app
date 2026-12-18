  /* ---------------------------- Calendar: overlaps and how to deal with them (CONTRACT-1.2 section 5) ---------------------------- */
  /*
    Each overlap shows the engine's own sentence, its kind and how much it matters in words and a shape (never
    colour alone), the events involved one tap away, and two ways to deal with it, both through
    MD.calendar.savePrefs (on screen at once, sent as one batched calendar_prefs): "Fine this time" acknowledges
    it (it stays, quietly, and can be flagged again) and "Never flag this" mutes one of its events (asking which
    when that is not obvious). Both offer Undo. same_event look-alikes are a gentle note, not an alarm.
  */
  function cvKindLabel(kind, c) {
    var p = MD.calendar.partner(c);
    return {
      double_booked: 'Double-booked', partner_clash: p + ' is booked too', nobody_free: 'Nobody free for family',
      family_overlap: 'Family overlap', family_clash: 'Family events collide', tight: 'Tight squeeze', same_event: 'Looks like the same event'
    }[kind] || 'Overlap';
  }
  /* The calendar a conflict lives in, and every loaded conflict (the board first; further-ahead days it does not cover). */
  function cvAllConflicts(days) {
    var out = [], seen = {};
    days.forEach(function (d) {
      cvConflictsOn(d.day, d.cal).forEach(function (x) {
        if (seen[x.id]) return;
        if (MD.time.isoDay(new Date(x.start), cvZone(d.cal)) !== d.day) return;
        seen[x.id] = true;
        out.push({ x: x, cal: d.cal, day: d.day });
      });
    });
    return out;
  }
  function cvOverlapsSection(entry, days) {
    var st = MD.state.prefsSave;
    var sec = cvH('section', { class: 'sect cal-xsect', id: 'cal-overlaps', 'aria-labelledby': 'cal-x-h' });
    var all = cvAllConflicts(days);
    var open = all.filter(function (o) { return cvUnsettled(o.x); }).length;
    var status = st.saving ? 'Saving your choices' : st.pending ? 'Saving in a moment' : '';
    sec.appendChild(cvH('div', { class: 'sect-h' },
      cvH('h2', { class: 'duo', id: 'cal-x-h' }, MD.ui.duo('Overlaps', cvSt.allOverlaps ? 'every day' : 'this day')),
      cvH('span', { class: 'count', id: 'cal-x-status', text: status })));
    sec.appendChild(cvH('div', { class: 'cal-seg', role: 'group', 'aria-label': 'Which overlaps' },
      cvH('button', { type: 'button', id: 'cal-x-day', 'data-k': 'x:day', 'aria-pressed': cvSt.allOverlaps ? 'false' : 'true', onclick: function () { cvSt.allOverlaps = false; cvSt.focusKey = 'x:day'; cvRepaint(); } }, cvH('span', { text: 'This day' })),
      cvH('button', { type: 'button', id: 'cal-x-all', 'data-k': 'x:all', 'aria-pressed': cvSt.allOverlaps ? 'true' : 'false', onclick: function () { cvSt.allOverlaps = true; cvSt.focusKey = 'x:all'; cvRepaint(); } },
        cvH('span', { text: 'All' + (open ? ', ' + open + ' to look at' : '') }))));
    var list = cvH('div', { class: 'cal-xlist', id: 'cal-xlist' });
    if (!cvSt.allOverlaps) {
      var mine = entry ? all.filter(function (o) { return o.day === entry.day; }) : [];
      if (entry) cvConflictsOn(entry.day, entry.cal).forEach(function (x) { if (!mine.some(function (o) { return o.x.id === x.id; })) mine.push({ x: x, cal: entry.cal, day: entry.day }); });
      if (!mine.length) list.appendChild(cvH('p', { class: 'cal-none', text: 'No overlaps on this day.' }));
      mine.forEach(function (o) { list.appendChild(cvConflictEl(o.x, o.cal, null)); });
    } else {
      if (!all.length) list.appendChild(cvH('p', { class: 'cal-none', text: 'No overlaps on any loaded day.' }));
      var last = '';
      all.forEach(function (o) {
        if (o.day !== last) {
          last = o.day;
          var zone = cvZone(o.cal);
          list.appendChild(cvH('h3', { class: 'cal-xday' }, cvH('button', { type: 'button', class: 'btn quiet', 'data-k': 'xd:' + o.day, onclick: function () { cvSelect(o.day, true); } }, cvDayLong(o.day, zone))));
        }
        list.appendChild(cvConflictEl(o.x, o.cal, o.day));
      });
    }
    sec.appendChild(list);
    return sec;
  }
  function cvConflictEl(x, c, day) {
    var zone = cvZone(c), same = x.kind === 'same_event';
    var sev = MD.calendar.severity(x.severity), CW = MD.calendar.WORDS;
    var s = MD.time.parse(x.start), e = MD.time.parse(x.end);
    var when = s && e ? (x.kind === 'tight' ? 'Gap ' : '') + cvSpanText(s, e, zone) : '';
    var item = cvH('div', {
      class: 'cal-conflict sev-' + sev.key + (x.acknowledged ? ' ack' : '') + (same ? ' same' : ''),
      'data-conflict-id': x.id, 'data-kind': x.kind, 'data-severity': x.severity, role: 'group',
      'aria-label': cvKindLabel(x.kind, c) + (x.acknowledged ? ', marked fine this time' : ', ' + sev.words.toLowerCase())
    });
    item.appendChild(cvH('p', { class: 'cal-x-top' }, cvIcon(x.acknowledged ? 'check' : sev.icon, 'sm'),
      cvH('span', { class: 'kind', text: cvKindLabel(x.kind, c) }),
      cvH('span', { class: 'sev', text: x.acknowledged ? CW.ack : sev.words }),
      when ? cvH('span', { class: 'when', text: when }) : null));
    item.appendChild(cvH('p', { class: 'cal-x-sum', text: x.summary }));
    var evs = cvH('div', { class: 'cal-x-evs' });
    x.event_ids.forEach(function (id) {
      var ev = MD.calendar.event(id, c);
      if (!ev) return;
      var idx = MD.calendar.laneIndex(ev.lanes[0], c);
      evs.appendChild(cvH('button', { type: 'button', class: 'btn quiet cal-x-ev', 'data-event-id': id, 'data-k': 'xe:' + x.id + ':' + id, onclick: function () { cvOpenEvent(id, c, day || MD.time.isoDay(new Date(x.start), zone)); } },
        cvH('span', { class: MD.ui.laneDotClass(ev.lanes[0] === 'other' ? -1 : idx) }), cvH('span', { text: ev.title || '(untitled)' })));
    });
    item.appendChild(evs);
    var row = cvH('div', { class: 'btnrow cal-x-acts' });
    if (!x.acknowledged) {
      row.appendChild(cvH('button', { type: 'button', class: 'btn quiet cal-ack', 'data-k': 'ack:' + x.id, onclick: function () { cvAck(x, c, true); } }, cvIcon('check', 'sm'), same ? 'Fine, leave it' : CW.ack));
      row.appendChild(cvH('button', { type: 'button', class: 'btn quiet cal-mute', 'data-k': 'mute:' + x.id, onclick: function () { cvMute(x, c); } }, CW.mute));
    } else {
      row.appendChild(cvH('button', { type: 'button', class: 'btn quiet cal-unack', 'data-k': 'unack:' + x.id, onclick: function () { cvAck(x, c, false); } }, CW.unack));
    }
    item.appendChild(row);
    return item;
  }

  /* ----- Fine this time ----- */
  function cvMirrorAck(id, on) {
    cvSt.extra.forEach(function (c) { var x = MD.calendar.conflict(id, c); if (x) x.acknowledged = on; });
  }
  function cvAck(x, c, on, isUndo) {
    var id = x.id;
    cvMirrorAck(id, on);
    cvSt.focusKey = (on ? 'unack:' : 'ack:') + id;
    MD.calendar.savePrefs(on ? { acknowledge: [id] } : { unacknowledge: [id] }).then(function (r) {
      if (!r.ok) { cvMirrorAck(id, !on); if (MD.tabs.current() === 'calendar') cvRepaint(); }
    });
    if (MD.tabs.current() === 'calendar') cvRepaint();
    if (isUndo) cvToast(on ? 'Marked fine again.' : 'Flagged again.');
    else cvToast(on ? MD.calendar.WORDS.acked + ' It stays listed, quietly.' : 'Flagged again.', function () { cvAck(x, c, !on, true); });
  }

  /* ----- Never flag this: mute one event's title ----- */
  /* The board's id for an event with this title (savePrefs takes ids from the board). */
  function cvBoardIdFor(ev) {
    var cal = MD.calendar.get(), t = MD.calendar.normalizeTitle(ev.title);
    if (!cal || !t) return '';
    if (MD.calendar.event(ev.id, cal)) return ev.id;
    for (var i = 0; i < cal.events.length; i++) if (MD.calendar.normalizeTitle(cal.events[i].title) === t) return cal.events[i].id;
    return '';
  }
  function cvMirrorMute(title, on) {
    cvSt.extra.forEach(function (c) { c.events.forEach(function (ev) { if (MD.calendar.normalizeTitle(ev.title) === title) ev.muted = on; }); });
  }
  function cvMute(x, c) {
    var evs = x.event_ids.map(function (id) { return MD.calendar.event(id, c); }).filter(Boolean);
    var titles = {};
    evs.forEach(function (ev) { titles[MD.calendar.normalizeTitle(ev.title)] = ev; });
    var distinct = Object.keys(titles).map(function (k) { return titles[k]; });
    /* One title only (a look-alike pair with the same name): nothing to choose. Otherwise he says which one:
       "never" is too lasting to guess at. Today asks in exactly the same way (40-today.js). */
    if (distinct.length === 1) return cvMuteEvent(distinct[0]);
    cvAskWhich(x, c, distinct);
  }
  function cvAskWhich(x, c, evs) {
    var CW = MD.calendar.WORDS;
    var title = cvH('h2', { class: 'duo', id: 'cal-which-h', tabindex: '-1' }, MD.ui.duo(CW.muteTitle[0], CW.muteTitle[1]));
    var list = cvH('div', { class: 'cal-which' });
    evs.forEach(function (ev) {
      var can = !!cvBoardIdFor(ev);
      list.appendChild(cvH('button', { type: 'button', class: 'btn block cal-which-ev', 'data-event-id': ev.id, disabled: !can, onclick: function () { MD.ui.sheet.close(); cvMuteEvent(ev); } },
        cvH('span', { class: 'cal-which-t', text: ev.title || '(untitled)' }),
        cvH('span', { class: 'cal-which-l', text: ev.lanes.map(function (k) { return cvLaneLabel(k, c); }).join(', ') })));
    });
    var sheet = cvH('div', { class: 'sheet cal-sheet', id: 'cal-which', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'cal-which-h' },
      cvH('p', { class: 'eyebrow', text: 'Overlaps' }), title,
      cvH('p', { class: 'lede', text: CW.muteLede }),
      list,
      cvH('div', { class: 'cal-sheetfoot' }, cvH('button', { type: 'button', class: 'btn quiet', id: 'cal-which-cancel', onclick: function () { MD.ui.sheet.close(); } }, CW.muteKeep)));
    MD.ui.sheet.mount(sheet, title);
  }
  function cvMuteEvent(ev) {
    var id = cvBoardIdFor(ev), t = MD.calendar.normalizeTitle(ev.title);
    if (!id) { cvToast('That event is not in the main two weeks, so it cannot be muted from here yet.'); return; }
    cvMirrorMute(t, true);
    MD.calendar.savePrefs({ mute: [id] }).then(function (r) { if (!r.ok) { cvMirrorMute(t, false); if (MD.tabs.current() === 'calendar') cvRepaint(); } });
    if (MD.tabs.current() === 'calendar') cvRepaint();
    cvToast('“' + (ev.title || 'That event') + '” will never be flagged.', function () { cvUnmute(t, ev.title, true); });
  }
  function cvUnmute(t, shownTitle, isUndo) {
    cvMirrorMute(t, false);
    MD.calendar.savePrefs({ unmute: [t] }).then(function (r) { if (!r.ok) { cvMirrorMute(t, true); if (MD.tabs.current() === 'calendar') cvRepaint(); } });
    if (MD.tabs.current() === 'calendar') cvRepaint();
    cvToast(isUndo ? 'Put back. It can be flagged again.' : '“' + shownTitle + '” can be flagged again.');
  }
  /* The titles he has muted, with a way to lift each. */
  function cvMutedSection(cal) {
    var muted = cal.prefs.muted;
    if (!muted.length) return null;
    var sec = cvH('section', { class: 'sect', id: 'cal-muted', 'aria-labelledby': 'cal-muted-h' },
      cvH('div', { class: 'sect-h' }, cvH('h2', { class: 'duo', id: 'cal-muted-h' }, MD.ui.duo('Never', 'flagged'))),
      cvH('p', { class: 'small muted', text: MD.calendar.WORDS.mutedNote }));
    var list = cvH('ul', { class: 'cal-mutedlist' });
    muted.forEach(function (t) {
      var shown = MD.calendar.mutedTitle(t, [cal].concat(cvSt.extra));
      list.appendChild(cvH('li', { class: 'cal-mutedrow', 'data-title': t },
        cvH('span', { class: 't', text: shown }),
        cvH('button', { type: 'button', class: 'btn quiet cal-unmute', 'data-k': 'unmute:' + t, 'aria-label': 'Flag ' + shown + ' again', onclick: function () { cvUnmute(t, shown, false); } }, MD.calendar.WORDS.unmute)));
    });
    sec.appendChild(list);
    return sec;
  }
