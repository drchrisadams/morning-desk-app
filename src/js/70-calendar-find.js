  /* ---------------------------- Calendar: Find a time, and Look further ahead ---------------------------- */
  /*
    Find a time works on the device with MD.calendar.freeSlots (exactly caltime.free_slots): who must be free
    (me, me and {Partner}, everyone including Family), how long, which days. Today starts from now. Each open
    stretch copies as plain words ("Tuesday, December 16, 2:00 to 3:00 PM"); several can be picked and copied
    together, one per line, ready to paste into a reply. Further-ahead days use their own calendar's busy time.
  */
  var CV_WHO = { me: ['me'], both: ['me', 'partner'], all: ['me', 'partner', 'family'] };
  function cvFindDays(days, today) {
    var f = cvSt.find, out = [];
    days.forEach(function (d) {
      if (d.day < today) return;
      if (f.days === 'today' && d.day !== today) return;
      if (f.days === 'tomorrow' && d.day !== MD.time.addDays(today, 1)) return;
      if (f.days === 'week') {
        var wd = MD.time.weekday(today), end = MD.time.addDays(today, wd === 0 ? 0 : 7 - wd);
        if (d.day > end) return;
      }
      if (f.days === 'range' && d.extra) { /* the whole range: the board and anything loaded beyond it */ }
      out.push(d);
    });
    return out;
  }
  function cvFindSlots(days, today) {
    var f = cvSt.find, now = new Date(), groups = CV_WHO[f.who] || ['me'];
    var out = [];
    cvFindDays(days, today).forEach(function (d) {
      var from = d.day === today ? now : d.day;
      MD.calendar.freeSlots({ groups: groups, minMinutes: f.len, from: from, to: d.day }, d.cal).forEach(function (s) {
        if (s.day === d.day) out.push({ slot: s, cal: d.cal });
      });
    });
    return out;
  }
  function cvSlotText(s, c) {
    var zone = cvZone(c);
    return cvDayLong(s.day, zone) + ', ' + cvSpanText(new Date(s.start), new Date(s.end), zone);
  }
  function cvFindSection(days, today) {
    var f = cvSt.find, cal = MD.calendar.get(), p = MD.calendar.partner(cal);
    var sec = cvH('section', { class: 'sect', id: 'cal-find-time', 'aria-labelledby': 'cal-find-h' });
    sec.appendChild(cvH('div', { class: 'sect-h' }, cvH('h2', { class: 'duo', id: 'cal-find-h' }, MD.ui.duo('Find', 'a time'))));
    function choice(key, label, opts) {
      var g = cvH('div', { class: 'cal-choice' }, cvH('p', { class: 'lbl', id: 'cal-f-' + key, text: label }));
      var row = cvH('div', { class: 'chips cal-fchips', role: 'group', 'aria-labelledby': 'cal-f-' + key });
      opts.forEach(function (o) {
        row.appendChild(cvH('button', { type: 'button', class: 'chip', 'data-find': key + ':' + o[0], 'data-k': 'f:' + key + ':' + o[0], 'aria-pressed': f[key] === o[0] ? 'true' : 'false', onclick: function () {
          f[key] = o[0]; MD.store.set('cal.find', f); cvSt.picked = {}; cvSt.findAll = false; cvSt.focusKey = 'f:' + key + ':' + o[0]; cvRepaint();
        } }, cvH('span', { class: 'l', text: o[1] })));
      });
      g.appendChild(row);
      return g;
    }
    sec.appendChild(choice('who', 'Who needs to be free', [['me', 'Me'], ['both', 'Me and ' + p], ['all', 'Everyone, with Family']]));
    sec.appendChild(choice('len', 'For how long', [[30, '30 min'], [45, '45 min'], [60, '1 hour'], [90, '90 min'], [120, '2 hours']]));
    sec.appendChild(choice('days', 'When', [['today', 'Today'], ['tomorrow', 'Tomorrow'], ['week', 'This week'], ['range', cvSt.extra.length ? 'Every loaded day' : 'Next two weeks']]));

    var found = cvFindSlots(days, today);
    var res = cvH('div', { class: 'cal-slots', id: 'cal-slots', 'aria-live': 'polite' });
    res.appendChild(cvH('p', { class: 'cal-slotsum', id: 'cal-slotsum', text: found.length
      ? MD.time.numWord(found.length) + ' open ' + MD.time.plural(found.length, 'stretch', 'stretches') + ' of ' + cvLengthText(f.len) + ' or more.'
      : 'No open stretch of ' + cvLengthText(f.len) + ' for that. Try a shorter time or more days.' }));
    var lastDay = '', group = null, dayCount = 0, hiddenDays = 0, LIMIT = 3;
    found.forEach(function (o) {
      var s = o.slot, zone = cvZone(o.cal), key = s.start + '|' + s.end;
      if (s.day !== lastDay) {
        lastDay = s.day;
        dayCount++;
        if (dayCount > LIMIT && !cvSt.findAll) hiddenDays++;
      }
      if (dayCount > LIMIT && !cvSt.findAll) return;
      if (!group || group.getAttribute('data-day') !== s.day) {
        res.appendChild(cvH('h3', { class: 'cal-slotday', text: cvDayLong(s.day, zone) + (s.day === today ? ', from now' : '') }));
        group = cvH('ul', { class: 'cal-slotlist', 'data-day': s.day });
        res.appendChild(group);
      }
      var text = cvSlotText(s, o.cal), picked = !!cvSt.picked[key];
      group.appendChild(cvH('li', { class: 'cal-slot' + (picked ? ' picked' : ''), 'data-day': s.day, 'data-start': s.start, 'data-end': s.end },
        cvH('button', { type: 'button', class: 'cal-pick', 'data-k': 'pick:' + key, 'aria-pressed': picked ? 'true' : 'false', 'aria-label': 'Pick ' + text, onclick: function () {
          if (cvSt.picked[key]) delete cvSt.picked[key]; else cvSt.picked[key] = text;
          cvSt.focusKey = 'pick:' + key; cvRepaint();
        } }, cvH('span', { class: 'box', 'aria-hidden': 'true' }, cvIcon('check', 'sm')),
          cvH('span', { class: 'when' }, cvH('span', { class: 'tm', text: cvSpanText(new Date(s.start), new Date(s.end), zone) }), cvH('span', { class: 'len', text: cvLengthText(s.minutes) + ' open' }))),
        cvH('button', { type: 'button', class: 'cal-copy', 'data-k': 'copy:' + key, 'aria-label': 'Copy ' + text, onclick: function () {
          MD.ui.copyText(text).then(function () { cvToast('Copied: ' + text + '.'); }, function () { cvToast('Copying did not work on this device.'); });
        } }, cvIcon('copy', 'sm'))));
    });
    if (hiddenDays) res.appendChild(cvH('div', { class: 'btnrow cal-more' }, cvH('button', { type: 'button', class: 'btn quiet arrow', id: 'cal-slots-more', 'data-k': 'slotsmore', onclick: function () { cvSt.findAll = true; cvRepaint(); } },
      'Show ' + MD.time.numWord(hiddenDays).toLowerCase() + ' more ' + MD.time.plural(hiddenDays, 'day', 'days'))));
    var keys = Object.keys(cvSt.picked).sort();
    if (keys.length) {
      var lines = keys.map(function (k) { return cvSt.picked[k]; });
      res.appendChild(cvH('div', { class: 'cal-pickbar', id: 'cal-pickbar' },
        cvH('span', { class: 'n', text: MD.time.numWord(keys.length) + ' picked' }),
        cvH('button', { type: 'button', class: 'btn quiet', id: 'cal-copy-picked', 'data-k': 'copypicked', onclick: function () {
          MD.ui.copyText(lines.join('\n')).then(function () { cvToast('Copied ' + MD.time.numWord(lines.length).toLowerCase() + ' ' + MD.time.plural(lines.length, 'time', 'times') + ', one per line.'); }, function () { cvToast('Copying did not work on this device.'); });
        } }, cvIcon('copy', 'sm'), 'Copy ' + MD.time.plural(keys.length, 'it', 'them')),
        cvH('button', { type: 'button', class: 'btn quiet', id: 'cal-clear-picked', 'data-k': 'clearpicked', onclick: function () { cvSt.picked = {}; cvSt.focusKey = 'f:days:' + f.days; cvRepaint(); } }, 'Clear')));
    }
    sec.appendChild(res);
    return sec;
  }

  /* ----- Look further ahead: one calendar action for the next stretch; the board stays as it is ----- */
  function cvFurtherSection(days) {
    var sec = cvH('section', { class: 'sect', id: 'cal-further', 'aria-labelledby': 'cal-further-h' });
    sec.appendChild(cvH('div', { class: 'sect-h' }, cvH('h2', { class: 'duo', id: 'cal-further-h' }, MD.ui.duo('Look', 'further ahead'))));
    var last = days.length ? days[days.length - 1] : null;
    var next = last ? MD.time.addDays(last.day, 1) : '';
    if (cvSt.further) {
      sec.appendChild(cvH('div', { class: 'progbox', id: 'cal-further-prog' }, MD.ui.progress('calendar', cvSt.further, function () { cvSt.further.ctrl.abort(); }, 'Stop waiting')));
      return sec;
    }
    if (cvSt.furtherError) sec.appendChild(MD.ui.errorBox(cvSt.furtherError, function () { cvFurther(cvSt.furtherError.start); }));
    if (last) {
      sec.appendChild(cvH('p', { class: 'small muted', text: (cvSt.extra.length ? 'Loaded through ' : 'The calendar runs through ') + cvDayLong(last.day, cvZone(last.cal)) + '. The engine can read the two weeks after that; it takes about a minute.' }));
    }
    sec.appendChild(cvH('div', { class: 'btnrow' }, cvH('button', { type: 'button', class: 'btn', id: 'cal-further-btn', 'data-k': 'further', disabled: !next, onclick: function () { cvFurther(next); } },
      cvSt.extra.length ? 'Look further still' : 'Look further ahead')));
    return sec;
  }
  function cvFurther(start) {
    if (cvSt.further) return;
    var ctrl = new AbortController();
    var op = { ctrl: ctrl, started: Date.now(), waiting: false };
    cvSt.further = op; cvSt.furtherError = null;
    function paint() { if (MD.tabs.current() === 'calendar') cvRepaint(); }
    paint();
    MD.calendar.loadRange(start, 14, { signal: ctrl.signal, op: op, onChange: paint }).then(function (c) {
      cvSt.further = null;
      cvSt.extra = cvSt.extra.filter(function (x) { return x.range.start !== c.range.start; });
      cvSt.extra.push(c);
      var zone = cvZone(c), lastDay = MD.time.addDays(c.range.end, -1);
      if (MD.tabs.current() === 'calendar') {
        var board = MD.calendar.get();
        var firstNew = board && c.range.start < board.range.end && c.range.end > board.range.end ? board.range.end : c.range.start;
        cvSt.day = cvSt.wanted && cvSt.wanted >= c.range.start && cvSt.wanted < c.range.end ? cvSt.wanted : firstNew;
        cvSt.wanted = '';
        try { history.replaceState(null, '', '#/calendar/' + cvSt.day); } catch (e) { /* ignore */ }
        cvSt.focusKey = 'dayhead';
        cvRepaint();
      }
      MD.ui.announce('More days are on the calendar, through ' + cvDayLong(lastDay, zone) + '.');
    }, function (e) {
      cvSt.further = null;
      if (!e || e.kind !== 'cancelled') { cvSt.furtherError = e; cvSt.furtherError.start = start; }
      paint();
    });
  }
