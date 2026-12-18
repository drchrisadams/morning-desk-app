# Morning Desk app: the source, and how to build on it

This is the contract between the app's module layer and the screens built on it (Today, Calendar, Replies,
Search, Settings). Read it once end to end before you start; the worked example at the bottom is the fastest
way in. The rules the owner set for the app itself (nothing sent without his confirmation, never twice,
calendars only read) are in CONTRACT-1.2.md section 11; `tests/rules.test.js` attacks them across every screen.

## The build

    node app/tools/build.js           writes app/index.html from app/src (only if it changed)
    node app/tools/build.js --check   exits 1 when app/index.html is not what app/src builds
    node app/tests/run.js             build check + every test suite (see app/tests/README.md)

There is exactly one way to make the page: `build.js`. It

1. pastes `src/css/*.css` (file-name order) into the one `<style>`, `src/head.js` into the first `<script>`
   (the tiny palette script in `<head>`), `src/js/*.js` (file-name order) into the second `<script>` inside
   ONE closure `(function () { 'use strict'; ... })();`, and `src/icons/*.svg` into the sprite;
2. inlines `@@INLINE:logo-mark.png@@` in CSS as a data: URL;
3. computes the SHA-256 Content-Security-Policy hashes of the three blocks (no `'unsafe-inline'`, no new sources);
4. refuses sources that break the rules (below): `innerHTML` and friends, `eval`, inline style attributes,
   any absolute URL other than api.github.com / the Gmail link prefix / the SVG namespace, `</script>` in code,
   `@import` or remote `url()` in CSS, a bad file name, an icon that is not one plain `<symbol>`, two top-level
   declarations of the same name anywhere in `src/js`, and code that does not compile;
5. leaves out of the built page what only people read: comments that stand on lines of their own, indentation
   and blank lines (the page is about a fifth smaller for it). It does this line by line, without parsing the
   code, which is safe because of two rules it enforces: no template literals (backticks) in `src/js`, and a
   comment written after code must end on the same line. Write comments freely; they cost nothing in the page;
6. writes byte-stable output (no dates, no randomness): building twice gives the same file.

`index.html` is committed (it is what gets hosted). Always commit it together with the `src/` change; the
test runner fails if they disagree. The page still works from `file://...index.html?demo=1` and hosted.
The service worker (`sw.js`, hand-written) caches the shell under `wlh-shell-v4`; bump it when you want
installed copies to drop an old cache (it is network-first, so normally not needed).

## File layout

    src/shell.html            the HTML skeleton: head, sprite, top bar (#tabbar, #hdr-actions), the two panes, #live, #sheetroot
    src/head.js               palette script that runs before first paint (window.mdPaint)
    src/icons/<name>.svg      one <symbol id="i-<name>" viewBox="0 0 24 24"> each
    src/css/NN-topic.css      10-theme (ALL colors) · 20-base · 30-chrome (top bar, tabs, header actions) · 35-art
                              40-ui (type, buttons, callouts, chips, rows, timeline, progress, forms) · 45-today (My day,
                              Needs you, Tomorrow, the mute sheet) · 50-conversation
                              60-sheets · 70-settings · 72-calendar · 74-replies (queue, run, outbox, texts)
                              90-responsive (small phones, wide two-pane, reduced motion)
    src/js/NN-topic.js
      10-core       constants, DEMO, MD + events, storage, DOM builder h(), icon()
      12-art        the line drawings (scene, sprig, sunburst)
      14-ui         duo(), emptyEl(), privNote(), copyText(), announce(), AppError
      16-state      the state object
      18-time       time helpers, zone-aware day helpers (MD.time)
      20-github     GitHub REST, fetchRepoJson, the request lanes, runAction, MD.engine, MD.demo registry
      22-accounts   mail accounts, Gmail links, account tags
      24-progress   progressEl() and its PHASES, errorBox()
      25-ui-kit     chip, sheets, confirm sheet, banner, lane tags (MD.ui)
      26-data       loadBrief (brief + calendar), safe defaults for 1.2 fields (MD.data)
      27-calendar   calendar helpers, free time, savePrefs, loadRange (MD.calendar)
      28-replies    prepare, text drafts, sms: links (MD.replies)
      30-router     tab / route / header registries, route(), renderList(), renderDetail() (MD.tabs, MD.routes, MD.header)
      40-today · 50-search · 60-conversation (+ its route) · 62-send · 80-settings · 84-intro   the screens
                    (40-today: My day #myday, Needs you #needs with #reply-windows, Tomorrow; 80-settings: the
                    gear, Settings > Calendars #calendars-list; 84-intro: the guide "How this works", openIntro(0))
      64-replies-queue (the Replies tab, "Prepare my replies", what still needs him: MD.replies.open)
      64-replies-run (#/replies/run) · 64-replies-texts (#/replies/text/<id>) · 66-outbox (confirmed replies, one at a time)
      70-calendar-tab (the Calendar tab, day strip, state) · 70-calendar-views (Lanes, Agenda)
      70-calendar-overlaps · 70-calendar-detail (an event) · 70-calendar-find (Find a time, Look further ahead)
      90-demo       demo mail data and demo answers for mail actions; 92-demo-calendar   demo calendar + its answers
      93-demo-replies   more demo mail and the 1.2 answers (answered, follow_up, prepare)
      95-pull       pull to refresh; 99-start   freezes MD, builds the chrome, first route, first load

Because every JS file is concatenated into one closure, files can call each other's top-level functions
directly, and function declarations are hoisted (a file may call a function defined in a later file).
**But** top-level code runs in file order, and a `var` from a later file is still `undefined` while an earlier
file runs. Pick numbers so that what runs at load time only needs earlier files, a CSS number below 90, and
`9N-demo-<module>.js` for a module's demo data. Keep `99-start.js` last.
Every top-level name must be unique across all files (the build checks): prefix yours (`cv…` is the Calendar
tab, `rep…` Replies, `obx…` the outbox, `myd…` Today, `stg…` Settings).
Prefer reaching other modules through `MD`; use the bare names only inside your own files.

One thing is said one way. Before writing a label, a time or a count, look for the shared helper:
`MD.calendar.severity()` and `MD.calendar.WORDS` (how much an overlap matters, "Fine this time", "Never flag
this", "Flag again", the which-one sheet), `MD.calendar.mutedTitle()`, `MD.time.span()` ("7:00 to 7:30 PM"),
`MD.replies.open()` (what still needs him: the one count Today and Replies both show).

## MD: the surface (window.MD in the page, read-only; frozen at start)

    MD.DEMO                                  true in demo mode
    MD.on(name, fn) -> off()   MD.emit(name, detail)
        'brief'     after loadBrief() finished (brief and calendar both read)       { ok }
        'calendar'  the calendar in state changed                                    { source: 'load' | 'prefs' | 'prefs-saved' | 'prefs-failed' | 'range', ok }
        'prefs'     a saved-choice batch changed phase                               { phase: 'changed' | 'saving' | 'saved' | 'failed', error }
        'tab'       the current tab changed                                          { tab, prev }
        'route'     after every route()                                              { name, hash, tab }
        'engine'    a request lane changed (something started, waited or finished)
        'replies'   something in Replies changed (prepared, sent, done, later): counts elsewhere may be out of date
        'outbox'    the outbox changed                                               { busy, stopped }
        'signout'   "Sign out of this device": drop what you hold in memory about his mail
        'start'     once, after the first route
    MD.state                                 the state object (below); read it, and change only your own keys
    MD.configured()                          true in demo mode or with owner, repo and token set
    MD.store.get(k) / set(k, v) / del(k) / persistent() / forgetOnSignOut(k) / signOutKeys()
                                             JSON in localStorage under 'wlh.' (demo: 'wlhdemo.'), memory fallback

    MD.tabs.register({ key, label, icon, order, place, render, detail, single, onShow, onHide })
        key      'a-z0-9-', 1-20 chars: the [data-tab] value and the route #/<key>
        icon     a sprite icon name ('calendar' -> #i-calendar)       order: smaller is further left (today 10, calendar 20, replies 30, search 40;
                 settings 90 is place 'header': the gear #btn-settings, on phones and wide screens alike)
        place    'bar' (tab bar) or 'header' (an icon button #btn-<key> in the top bar, aria-current when shown)
        render(el)   fills the list pane #view (already emptied)       detail(el)  fills #detail on wide screens when no conversation is open
        single   true: on wide screens the list pane takes the whole width (Settings)
        onShow(prevKey) / onHide(nextKey)
    MD.tabs.update(key, patch) · MD.tabs.unregister(key) · MD.tabs.get(key) · MD.tabs.list() · MD.tabs.current()
    MD.routes.register({ name, pattern: RegExp, show(match, { wasDetail, hash }) })   tried in order before #/<tab>; return false to pass
    MD.routes.go(tabKey) · MD.routes.route()
    MD.header.add({ key, label, icon, order, onClick }) -> button #btn-<key> in #hdr-actions · MD.header.remove(key)
    MD.render.list() · MD.render.detail() · MD.render.chrome()        repaint the list pane / detail pane / tab marks
        (on a phone the list pane is out of sight while a conversation, the run or a text is open: MD.render.list()
        then empties it instead of painting it, and every route back paints it)

    MD.engine.run(action, payload, { signal, op, onChange, requestId }) -> Promise(result) | rejects AppError
        dispatch + poll every 3 s for up to 4 min (real), or the registered demo answer (demo). AppError.kind:
        'setup' 'auth' 'rate' 'forbidden' 'noengine' 'nobrief' 'refused' 'github' 'http' 'network' 'cancelled'
        'timeout' 'engine' (error result; .message is the engine's sentence) 'busy' 'badresult' 'invalid';
        .dispatched is false / true / 'maybe'. op gets .waiting and .started kept current (for MD.ui.progress).
        Lanes (CONTRACT.md + 1.2): send refuses while a send is out; refresh AND calendar_prefs share one lane
        (queued, one at a time); everything else (search, thread, draft, status, calendar, prepare) never waits.
    MD.engine.busy(action) · MD.engine.oneAtATime(action, lane, { refuseWhenBusy, busyMessage })
    MD.engine.onChange(fn) -> off · MD.engine.readResult(id) · MD.engine.newRequestId() · MD.engine.AppError / asAppError
    MD.demo.answer(action, fn(payload) -> fields | { status: 'error', error } | Promise, { delay = 2000 })
    MD.demo.get(action) · MD.demo.has(action) · MD.demo.delay(action) · MD.demo.calendar() · MD.demo.build(start, days)

    MD.data.loadBrief()       reads out/briefing.json and out/calendar.json side by side (Refresh, Rebuild now, Save, return to app)
    MD.data.loadCalendar()    out/calendar.json only (404 -> calendar null, status 'none')
    MD.data.normalizeBrief(b) / normalizeCalendar(c)       fill safe defaults in place (already done on load)

    MD.calendar (cal = state.calendar unless passed last; days are 'YYYY-MM-DD' in cal.timezone)
        get() · zone(cal) · partner(cal) -> 'Paula'
        severity(sev) -> { key, words, icon, rank }   WORDS { ack, mute, unack, unmute, acked, muteTitle, muteKeep, muteLede, mutedNote }
        mutedTitle(normalizedTitle, [cals]) -> the title as an event carries it
        unplaced(cal?) -> sources on lane "other" that he has not said to leave off · leaveOff([source keys])
        lane(key) · laneIndex(key) · event(id) · conflict(id) · source(key)
        eventsOn(day) · conflictsOn(day) · todayConflicts()      todayConflicts: from the calendar when it covers today (includes this device's unsaved choices), else brief.today_conflicts
        filter(events, { who: 'me'|'partner'|'both'|'family'|'other'|[exact who…], myDay, lanes: [...], muted: false, allDay })
                       who 'me' = me or both; 'partner' = partner or both
        groups(ev) -> { me, partner, family, joint } · who(ev) · span(ev) -> { start: Date, end: Date, allDay } · touchesDay(ev, day)
        freeSlots({ groups: ['me'] | ['me','partner'] | [..,'family'], minMinutes = 30, from, to }) -> [{ start, end, minutes, day }]
                       exactly caltime.free_slots: per local day, wall-clock day_window (also on clock-change days),
                       never across days; from/to: Date, ISO or a day (to: a day = through its end); default: the range
        savePrefs({ acknowledge: [x-id], unacknowledge: [x-id], mute: [e-id], unmute: [normalized title], assignments: { srcKey: lane|'other'|'hidden' } })
                       -> Promise always resolving { ok: true } | { ok: false, error }. Applied to state at once (emits
                       'calendar'), sent as ONE calendar_prefs after 1.5 s of gathering, never two at once, never while a
                       refresh is out; the answer's calendar replaces state; on failure it is taken back, state.prefsSave.error
                       holds the sentence, it is announced, and 'prefs' { phase: 'failed' } fires. Show the error; do not retry.
        loadRange(start?, days?, opt) -> Promise(calendar) ("Look further ahead"; also state.calendarRange; board unchanged)
        reload() · normalizeTitle(text) · mergeBlocks(blocks) · busyFromEvents(cal) · GATHER_MS · PATTERNS
    MD.replies.prepare([{ account_key, thread_id }] (1-8), { draft = true, signal, op, onChange })
                       -> Promise([{ account_key, thread_id, status, error, thread|null, draft|null, draft_error }]) in the order asked
    MD.replies.draftText({ account_key, thread_id, instructions?, current_draft? }) -> Promise(draft)   (draft with as_text)
    MD.replies.smsUrl(handle, text) -> 'sms:+1615…&body=…' or '' (no handle: copy instead)
    MD.replies.open() -> { mail: [brief email objects], texts: [...], waiting: [...] }   what still needs him (not done,
                       not set aside, not already sent or answered); Today and Replies both count from this
    MD.replies.outbox.list() -> [{ id, key, thread_id, state, followUp, error }] · MD.replies.outbox.stopped()

    MD.time   tz() · zoneOk(z) · fmt(d, Intl options, zone?) · time(d) · span(start, end, zone?) -> '7:00 to 7:30 PM'
              shortDay(d) · longDay(d) · relative(iso) · stamp(iso)        (fmt keeps its formatters, and zonedTime its
              answers, so asking again is cheap: a screen may format hundreds of dates per paint)
              parse(x) -> Date|null · isoDay(d, zone) · today(zone) · sameDay(a, b, zone) · zonedTime(day, 'HH:MM', zone) -> Date
              isoLocal(d, zone) -> '2026-12-15T14:00:00-06:00' · offset(d, zone) · addDays(day, n) · weekday(day) · dayBounds(day, zone)
              isDateOnly(x) · isDay(x) · minutes(n) -> '1 minute' / '40 minutes' · numWord(n) · plural(n, one, many)
              All formatting is in the owner's zone (brief, else calendar), never the device's.

    MD.ui     h(tag, props, ...kids) · append · clear · $ · str · arr · icon(name, 'sm') · hasIcon(name)
              duo(serif, CAPS) · sprig() · empty(text) · chip(label, n, pressed, onClick, dotIndex)
              banner({ kind: 'warn'|'info'|'ok'|'plain', title, text, items, actions: [{ label, onClick, primary, id }], id, alert })
              errorBox(err, onRetry, retryLabel) · progress(kind, op, onCancel, cancelLabel) · addPhase(kind, title, detail)
              laneTag(laneKey, cal?) -> span.tag.lane-tag[data-lane][data-role] · laneDotClass(i, cal?) · accountTag(key, label)
              privNote(text) · isHidden(text) · copyText(text) -> Promise · announce(text) (screen reader)
              unplacedNote() -> the "not on a lane yet" line for Today and Calendar, or null
              sheet.mount(sheetEl, focusEl) / sheet.close() · confirm({ eyebrow, title: [serif, caps], text, content, confirmLabel, cancelLabel, danger, onConfirm, onCancel, id })
              wide() -> true on the two-pane layout (900 px and up)

## State (MD.state)

    settings {owner, repo, branch, token} | null     tab   convKey
    brief | null, briefStatus 'idle'|'loading'|'ok'|'error', briefError, refreshing, rebuild
    calendar | null              the board (CONTRACT-1.2 s.6), with this device's unsaved choices laid over it
    calendarStatus 'idle'|'loading'|'ok'|'none'(no calendar.json yet)|'error'   calendarError (the last read failed; an older calendar may still be there)
    calendarRange { start, days, calendar } | null   (loadRange)     calendarPrefs  the last calendar_prefs answer's prefs
    prefsSave { pending: batches not yet confirmed, saving: bool, error: AppError | null }
    search, status, settingsMsg, testing, acct, cal   (existing screens)
    Add your own keys under one name (state.replies, state.calview, ...).

Safe defaults (a 1.1 brief, or fields missing): brief.engine_version '', lanes [], today_conflicts [], waiting [],
texts [], slots []; each today/tomorrow event gets id '', lanes [], who 'me', my_day true, busy true, muted false,
recurring false, link ''. Calendar: every key of section 6 present with the right type; day_window '07:00'-'21:00'.

## Rules

- Untrusted text goes in with `textContent` only (`h(tag, { text })`, or a string child). No `innerHTML`, no
  HTML strings, no `style=` attributes (the CSP blocks them; `el.style.x = ...` from script is fine). The build enforces it.
- The only network host is api.github.com, through `MD.engine` and `MD.github`. No new hosts, fonts or images.
  Links the owner taps (Gmail, `sms:`) are built from fixed prefixes plus encoded parts, never from URLs in data.
- Touch targets at least 44 px tall (tested). Text at least 4.5:1 contrast on its real background (tested
  for every palette, light and dark, by demo.js; add your screens to a test with `auditDom`).
- Colors: only theme variables (`var(--ink)`, `--soft`, `--brand`, `--accent`, `--tint`, `--dot-0..3`, ...) from
  `10-theme.css`. Never a hex in module CSS. If you truly need a new variable, add it to all six palettes, light
  AND dark, and to `auditVars` in tests/lib.js.
- Motion: transitions and animations are switched off by `prefers-reduced-motion` globally; do not rely on them.
- Sentences shown to the owner are plain, complete, without em-dashes, tokens, addresses of servers or stack traces.
- Nothing sends mail except the existing send flow (one press of Send now, one request, never retried).

## Adding things

**An icon:** add `src/icons/<name>.svg` containing one line
`<symbol id="i-<name>" viewBox="0 0 24 24">…paths…</symbol>` (stroked line art; `.ico` sets stroke, fill none).
Use it with `MD.ui.icon('<name>')`. An icon nobody uses is dead weight in every page load: remove its file.

**CSS:** `src/css/NN-<module>.css` with a number below 90 (so the shared responsive rules still come after),
e.g. `76-notes.css`. Put your own wide-screen and small-phone rules in your file inside
`@media (min-width: 900px)` / `@media (max-width: 359px)`. Theme variables only (see Rules). Lane colors come
from `MD.ui.laneTag` / `laneDotClass(i, cal?)` (i = `MD.calendar.laneIndex(key)`). The owner's own lanes (roles mine,
joint, family) take `--dot-0..3` in order and the same colours as rings from the fifth on; the partner's lane (role
info) is a quiet ring in `--soft` (`dot ring info`); `other` and unknown lanes are a small hollow square (`dot none`).
With the default lanes: Chris, FPSH, WLHTN, Family filled; Paula the quiet ring.

**Tests:** `app/tests/<module>.test.js` with `lib.js`; `tests/run.js` finds every `*.test.js` by itself (see tests/README.md).
Use the stable hooks from CONTRACT-1.2 section 11.

## Worked example: a tab with one remote action and its demo answer

`src/js/76-week.js` (a sketch of a small new tab: the shape, not the design; the real Calendar tab is
`70-calendar-*.js`):

```js
  /* ---------------------------- A "Week" tab ---------------------------- */
  var calView = { op: null, error: null, extra: null };
  MD.tabs.register({ key: 'week', label: 'Week', icon: 'calendar', order: 25, render: calRender,
    onShow: function () { if (!MD.state.calendar && MD.configured()) MD.data.loadCalendar(); } });
  MD.on('calendar', function () { if (MD.tabs.current() === 'week') MD.render.list(); });
  MD.ui.addPhase('calendar', 'Looking further ahead', 'The engine is reading your calendars for those days.');

  function calRender(el) {
    var U = MD.ui, cal = MD.calendar.get();
    el.appendChild(U.h('h1', { class: 'headline duo' }, U.duo('Your', 'calendar')));
    if (!cal) { el.appendChild(U.empty(MD.state.calendarStatus === 'none' ? 'No calendar yet. It comes with the next brief.' : 'Getting your calendar.')); return; }
    var board = U.h('div', { id: 'cal-board', class: 'timeline' });
    MD.calendar.eventsOn(cal.today).forEach(function (ev) {
      board.appendChild(U.h('div', { class: 'ev cal-event', 'data-event-id': ev.id },
        U.h('div', { class: 'time', text: ev.all_day ? 'All day' : MD.time.time(new Date(ev.start)) }),
        U.h('div', null, U.h('div', { class: 'title', text: ev.title }), ev.lanes.map(function (k) { return U.laneTag(k); }))));
    });
    el.appendChild(board);
    MD.calendar.conflictsOn(cal.today).forEach(function (c) {
      el.appendChild(U.banner({ kind: c.acknowledged ? 'plain' : 'warn', text: c.summary, actions: c.acknowledged ? [] : [
        { label: MD.calendar.WORDS.ack, onClick: function () { MD.calendar.savePrefs({ acknowledge: [c.id] }); } }] }));
    });
    if (MD.state.prefsSave.error) el.appendChild(U.errorBox(MD.state.prefsSave.error));
    if (calView.op) el.appendChild(U.h('div', { class: 'progbox' }, U.progress('calendar', calView.op, function () { calView.op.ctrl.abort(); })));
    else el.appendChild(U.h('button', { type: 'button', class: 'btn', onclick: calFurther }, 'Look further ahead'));
    if (calView.error) el.appendChild(U.errorBox(calView.error, calFurther));
  }
  /* The remote action: MD.calendar.loadRange wraps MD.engine.run('calendar', ...). */
  function calFurther() {
    var ctrl = new AbortController();
    calView.op = { ctrl: ctrl, started: Date.now(), waiting: false }; calView.error = null; MD.render.list();
    MD.calendar.loadRange(MD.time.addDays(MD.calendar.get().range.end, 0), 14, { signal: ctrl.signal, op: calView.op, onChange: MD.render.list })
      .then(function (c) { calView.extra = c; }, function (e) { if (e.kind !== 'cancelled') calView.error = e; })
      .then(function () { calView.op = null; MD.render.list(); });
  }
```

A brand-new action gets its demo answer next to it (the real engine must also know the action, by contract):

```js
  MD.demo.answer('my_action', function (payload) {
    if (!payload.thing) return { status: 'error', error: 'The request was not understood: thing is missing.' };
    return { answer: { said: 'Made-up answer for ' + payload.thing } };   // merged over request_id, action, status 'ok', ...
  }, { delay: 1500 });
  // and if it must wait for others: MD.engine.oneAtATime('my_action', 'refresh');
```

Test it in `app/tests/week.test.js`: open `appUrl('?demo=1')`, click `[data-tab=week]`, check
`#cal-board .cal-event[data-event-id]`, click "Fine this time" and check that the banner changed at once and
that one calendar_prefs went out (wrap `MD.demo.get('calendar_prefs')`), then run `auditDom` in light and dark.

Settings is the gear (CONTRACT-1.2 s.11): `place: 'header'`, `icon: 'gear'` in `80-settings.js`. The route stays
`#/settings`; the button is `#btn-settings`. Today links to `#/calendar/<today>`, `#/replies` and `#/replies/run`.
