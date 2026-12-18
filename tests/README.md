# The app's tests

Browser tests in headless Chromium through Playwright (already installed on the build machine; nothing to
install). They test the built page, `app/index.html`, so build first if you changed `app/src`.

    node app/tools/build.js
    node app/tests/run.js                # every suite, one after another (about 15 minutes)
    node app/tests/run.js core           # only the suites whose names start with "core"
    node app/tests/run.js --parallel     # all at once (faster with spare CPU cores)

`run.js` first checks that `index.html` matches the sources (`build.js --check`), then runs each suite and
exits non-zero if anything failed. Screenshots go to the folder named by `SHOTS_DIR` (default:
`<system temp>/morning-desk-shots`); never inside `app/`. The folder of the app is found from this folder, so
the project can live anywhere.

| Suite | What it covers |
|---|---|
| `core.test.js` | The module layer: tab / route / header registries (with a throwaway tab and route, and Settings moved to a gear), time helpers across clock changes with the device in other zones, free time against hand-worked cases **and** the engine's own `caltime.free_slots` (run through `python3` when `src/morning_desk/caltime.py` is there), calendar helpers, `savePrefs` (at once, one batched request, never two at once, put back on failure), `loadRange`, `prepare`, the brief's safe defaults, the demo data's shape (CONTRACT-1.2 sections 5 to 8 and 10), and real mode against a mocked api.github.com (calendar.json present, missing, failing; calendar_prefs waiting behind a rebuild). |
| `today.test.js` | Today and the tab bar: the four real tabs, and the bar rebuilt from the registry with two, three and four, the top bar inside a conversation at five phone widths (nothing overlaps), the gear, every part of My day against the demo board with the clock fixed at 9:00, 10:15, 15:30, 18:45, 20:40 and 21:10 (Chicago), overlaps settled from Today (one batched calendar_prefs, undo, failure), reply windows against hand-worked answers, the links to the real Calendar and Replies screens, the first three mail cards on a phone and all of them on a wide screen, and against a mocked api.github.com the 1.1 fallback with no calendar.json, an empty day and untrusted text. |
| `rules.test.js` | The owner's standing rules, attacked across the merged app. Every control on every screen pressed three ways (tap, double tap, keyboard) with zero sends; a double tap on Send that never lands on Send now; two and three windows on one conversation sending one reply between them; a reply that went out from another window refused; a newer message making the app read the conversation again, with his own unsent words kept; a brief, a calendar, a conversation, a draft, a search and a setup report in which every string carries markup, walked through every screen and sheet; only api.github.com, the token only in the Authorization header and under `wlh.settings`, no mail or draft text in any address, the console or storage; and Today, Calendar and Settings agreeing at once after an overlap is settled or a calendar changes lane. |
| `settings.test.js` | Settings > Calendars (grouping, a feed that could not be read, lane changes at once and in one request, muted titles, failure), the engine checklist per calendar, the guide (once, from Settings, plain words), and Today and Settings contrast and lane dots in all six palettes, light and dark. |
| `demo.js` | The whole app in demo mode from `file://`: five sizes and schemes, all six palettes light and dark with contrast checks on every visible text, the request queue, the introduction, first run. |
| `real.js` | Real mode against a mocked api.github.com, served over http (service worker included): errors, polling, sending, the send guard, the queue, sign-out. |

Every suite fails on any console error or warning, page error, CSP violation or unexpected network request.

## Adding a suite for a module

1. Write `app/tests/<module>.test.js`. Use `lib.js`: `appUrl('?demo=1')` (the page as a file:// address),
   `serveApp()` (a local http server over the app folder), `SHOTS` (where screenshots go), `counter()` (an
   assert that counts), `auditDom` / `auditVars` (contrast). In the page, `window.MD` is the module surface
   (see `app/src/README.md`), so a test can call `MD.calendar.freeSlots(...)` or register a demo answer.
2. Watch the console and page errors as `core.test.js` does (`watch()`), and end with
   `console.log('<module> suite OK: ' + assert.count() + ' checks, ...')` and exit 0; on failure exit 1.
3. Nothing else: `run.js` finds every `app/tests/*.test.js` by itself (core first, then by name), then runs
   `demo.js` and `real.js`.

To make a demo action fail or count its calls, wrap its answer and put it back:
`const real = MD.demo.get('calendar_prefs'); MD.demo.answer('calendar_prefs', (p) => ..., { delay: 600 })`.

## Baseline

After the 1.2 merge and its review (December 2026): core 3095 checks, calendar 16794, replies 13170, rules 293,
settings 6219, today 1855, demo 6350, real 512 (about 48,000 in all, in about 15 minutes one after another). The contrast checks count the text on screen, so the
numbers move a little when a screen shows more or less.

Earlier: when the tests were brought into the project (before the app was split into modules): demo 5116 checks, real
494 checks (150 API calls). After 1.2's module split and data layer: core 3050, demo 5172 to 5296, real 502 to 508. The demo and real
counts move a little from run to run (contrast checks count the text on screen, and the number of API calls
depends on timing); the demo search for "the" now also finds the three new waiting-on-others conversations,
and the calendar.json reads add header checks to real.js.
