  /* ---------------------------- time helpers ---------------------------- */
  /* The owner's time zone: the brief's, else the calendar's, else (undefined) the device's own. */
  var zoneOkCache = {};
  function zoneOk(name) {
    name = str(name);
    if (!name) return false;
    if (!Object.prototype.hasOwnProperty.call(zoneOkCache, name)) {
      try { new Intl.DateTimeFormat('en-US', { timeZone: name }); zoneOkCache[name] = true; } catch (e) { zoneOkCache[name] = false; }
    }
    return zoneOkCache[name];
  }
  function tz() {
    var name = state.brief && str(state.brief.timezone);
    if (!name && state.calendar) name = str(state.calendar.timezone);
    return zoneOk(name) ? name : undefined;
  }
  /* zone: optional IANA name; without it, the owner's zone (tz()). Making an Intl.DateTimeFormat is the slow part
     (a screen asks for hundreds of dates), so each kind of formatter is made once and kept. */
  var fmtCache = {};
  function fmt(d, opts, zone) {
    try {
      var z = zoneOk(zone) ? zone : tz();
      var key = z || '';
      for (var k in opts) if (k !== 'timeZone') key += '|' + k + ':' + opts[k];
      var f = fmtCache[key];
      if (!f) { opts.timeZone = z; f = fmtCache[key] = new Intl.DateTimeFormat('en-US', opts); }
      return f.format(d);
    } catch (e) { return ''; }
  }
  function parseDate(x) { var d = new Date(str(x)); return isNaN(d.getTime()) ? null : d; }
  function fmtTime(d) { return fmt(d, { hour: 'numeric', minute: '2-digit' }); }
  /* A stretch of time on one line, the same everywhere: "2:00 to 3:00 PM", "10:45 AM to 2:00 PM". */
  function fmtSpan(s, e, zone) {
    var o = { hour: 'numeric', minute: '2-digit' };
    var a = fmt(s, o, zone).replace(/\s/g, ' '), b = fmt(e, o, zone).replace(/\s/g, ' ');
    var ma = / [AP]M$/.exec(a), mb = / [AP]M$/.exec(b);
    if (ma && mb && ma[0] === mb[0]) a = a.slice(0, -3);
    return a + ' to ' + b;
  }
  function fmtLongDay(d) { return fmt(d, { weekday: 'long', month: 'long', day: 'numeric' }); }
  function fmtShortDay(d) { return fmt(d, { weekday: 'short', month: 'short', day: 'numeric' }); }
  function dayKey(d) { return fmt(d, { year: 'numeric', month: '2-digit', day: '2-digit' }); }
  function relTime(iso) {
    var d = parseDate(iso);
    if (!d) return '';
    var now = new Date();
    var diff = now - d;
    if (diff < 0) diff = 0;
    var min = Math.floor(diff / 60000);
    if (min < 1) return 'just now';
    if (min < 60) return min + ' min ago';
    var hr = Math.floor(min / 60);
    if (hr < 12) return hr + ' hr ago';
    if (dayKey(d) === dayKey(now)) return fmtTime(d);
    if (dayKey(d) === dayKey(new Date(now.getTime() - 86400000))) return 'Yesterday';
    if (diff < 6 * 86400000) return fmt(d, { weekday: 'long' });
    if (d.getFullYear() !== now.getFullYear()) return fmt(d, { month: 'short', day: 'numeric', year: 'numeric' });
    return fmt(d, { month: 'short', day: 'numeric' });
  }
  function fmtStamp(iso) {
    var d = parseDate(iso);
    if (!d) return '';
    return fmt(d, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  function numWord(n) {
    var w = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
    return n >= 0 && n < w.length ? w[n] : String(n);
  }
  function plural(n, one, many) { return n === 1 ? one : many; }


  /* ----- local days in a named zone (the calendar's), independent of the device's own zone ----- */
  /* A "day" is a 'YYYY-MM-DD' string. Every function takes the zone explicitly or falls back to tz(). */
  var partsFmt = {};
  function zoneParts(d, zone) {
    var key = zone || '';
    if (!partsFmt[key]) {
      partsFmt[key] = new Intl.DateTimeFormat('en-US', { timeZone: zone || undefined, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }
    var out = {};
    partsFmt[key].formatToParts(d).forEach(function (p) { if (p.type !== 'literal') out[p.type] = parseInt(p.value, 10); });
    if (out.hour === 24) out.hour = 0;
    return out;
  }
  function useZone(zone) { return zoneOk(zone) ? zone : tz(); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  /* The local day of an instant: isoDay(new Date(), 'America/Chicago') -> '2026-12-15'. */
  function isoDay(d, zone) {
    var p = zoneParts(d, useZone(zone));
    return p.year + '-' + pad2(p.month) + '-' + pad2(p.day);
  }
  /* Minutes the zone is ahead of UTC at that instant (Chicago in winter: -360). */
  function zoneOffset(d, zone) {
    var p = zoneParts(d, useZone(zone));
    return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(d.getTime() / 1000) * 1000) / 60000);
  }
  function dayParts(day) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(day));
    return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
  }
  /* A wall-clock time on a local day, as an instant: zonedTime('2026-03-08', '07:00', 'America/Chicago').
     Same rule as Python's datetime.combine(day, time, tzinfo=ZoneInfo(zone)) (fold 0): a time that happens
     twice (the clocks go back) is the first one; a time that does not exist (the clocks go forward) uses the
     offset from before the change. Returns null for a bad day or time. */
  var zonedCache = {}, zonedCount = 0;
  function zonedTime(day, hhmm, zone) {
    zone = useZone(zone);
    /* The answer depends only on what was asked, and the same few days are asked for again and again. */
    var ck = str(day) + '|' + str(hhmm || '00:00') + '|' + (zone || '');
    if (Object.prototype.hasOwnProperty.call(zonedCache, ck)) return zonedCache[ck] == null ? null : new Date(zonedCache[ck]);
    var out = zonedTimeWork(day, hhmm, zone);
    if (zonedCount++ > 2000) { zonedCache = {}; zonedCount = 0; }
    zonedCache[ck] = out ? out.getTime() : null;
    return out;
  }
  function zonedTimeWork(day, hhmm, zone) {
    var dp = dayParts(day), t = /^(\d{1,2}):(\d{2})$/.exec(str(hhmm || '00:00'));
    if (!dp || !t) return null;
    var guess = Date.UTC(dp.y, dp.m - 1, dp.d, +t[1], +t[2]);
    var before = zoneOffset(new Date(guess - 2 * 864e5), zone), after = zoneOffset(new Date(guess + 2 * 864e5), zone);
    var want = dayParts(day);
    function fits(ms) { var p = zoneParts(new Date(ms), zone); return p.year === want.y && p.month === want.m && p.day === want.d && p.hour === +t[1] && p.minute === +t[2]; }
    var t1 = guess - before * 60000, t2 = guess - after * 60000;
    var ok1 = fits(t1), ok2 = fits(t2);
    if (ok1 && ok2) return new Date(Math.min(t1, t2));
    if (ok2 && !ok1) return new Date(t2);
    return new Date(t1);
  }
  /* '2026-12-15' + 3 -> '2026-12-18' (calendar arithmetic, no zone involved). */
  function addDays(day, n) {
    var dp = dayParts(day);
    if (!dp) return '';
    var d = new Date(Date.UTC(dp.y, dp.m - 1, dp.d + n));
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  /* 0 = Sunday ... 6 = Saturday, for a 'YYYY-MM-DD' day. */
  function weekday(day) { var dp = dayParts(day); return dp ? new Date(Date.UTC(dp.y, dp.m - 1, dp.d)).getUTCDay() : -1; }
  /* Local midnight to the next local midnight, as instants. */
  function dayBounds(day, zone) { return [zonedTime(day, '00:00', zone), zonedTime(addDays(day, 1), '00:00', zone)]; }
  /* A value from the calendar or the brief: an ISO time ('2026-12-15T14:00:00-06:00') or a date ('2026-12-15'). */
  function isDateOnly(x) { return /^\d{4}-\d{2}-\d{2}$/.test(str(x)); }
  /* A real calendar day in 'YYYY-MM-DD' form ('2026-02-30' is not). */
  function isDay(x) { var dp = dayParts(x); return !!dp && addDays(x, 0) === x; }

  /* An instant as ISO 8601 with the zone's offset, like the engine writes: '2026-12-15T14:00:00-06:00'. */
  function isoLocal(d, zone) {
    zone = useZone(zone);
    var p = zoneParts(d, zone), off = zoneOffset(d, zone), a = Math.abs(off);
    return p.year + '-' + pad2(p.month) + '-' + pad2(p.day) + 'T' + pad2(p.hour) + ':' + pad2(p.minute) + ':' + pad2(p.second) +
      (off < 0 ? '-' : '+') + pad2(Math.floor(a / 60)) + ':' + pad2(a % 60);
  }

  MD.time = {
    tz: tz, zoneOk: zoneOk, fmt: fmt, parse: parseDate, time: fmtTime, span: fmtSpan, longDay: fmtLongDay, shortDay: fmtShortDay,
    relative: relTime, stamp: fmtStamp, numWord: numWord, plural: plural,
    isoDay: isoDay, today: function (zone) { return isoDay(new Date(), zone); }, sameDay: function (a, b, zone) { return isoDay(a, zone) === isoDay(b, zone); },
    zonedTime: zonedTime, isoLocal: isoLocal, offset: zoneOffset, addDays: addDays, weekday: weekday, dayBounds: dayBounds, isDateOnly: isDateOnly, isDay: isDay,
    minutes: function (n) { return n + ' ' + plural(n, 'minute', 'minutes'); }
  };
