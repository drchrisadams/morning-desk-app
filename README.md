# We Live Here TN: Morning Desk (the app)

This folder is the whole app: one page that shows the day (the brief and the calendar board) and works
as a remote for mail: search, read a conversation, get a reply drafted in your voice, edit it, and send
it only after you confirm. It is a plain static page. It talks only to `api.github.com`, never to Google
or Apple.

**This folder contains no private data and no secrets.** The access token is typed into the
app on each device and stays on that device. That is why the app can live in a public place
while the engine and its data stay in the private repository.

## What is in here

| File | What it is |
|---|---|
| `index.html` | The app. All styles and code are inside this one file. It is **built** from `src/` (see the end); do not edit it by hand. |
| `manifest.webmanifest` | Lets phones install it to the Home Screen with a name and icon. |
| `sw.js` | Lets the app open on a weak connection. It stores only the app itself, never mail or the brief. |
| `icon-180.png`, `icon-192.png`, `icon-512.png` | The Home Screen icon. |
| `logo-mark.png` | The mark in the top bar (the build puts it inside `index.html`; it is not loaded on its own). |
| `src/` | The app's source: the page skeleton, styles and code in small files. Only needed to change the app. |
| `tests/` | The app's automatic checks. Only needed to change the app. |
| `tools/` | `build.js` (makes `index.html` from `src/`) and `make-icons.js`. Only needed to change the app. |

## What the owner sees

The tab bar holds **Today, Calendar, Replies, Search**, in that order. **Settings** is the gear button at the
right of the top bar (on phones and wide screens alike; its address is still `#/settings`).

**Today** reads like a morning note: the date and greeting, one sentence on the day, when the brief was
updated and when the next of the day's briefs is due, then **My day** (what is on now and next, the day in time
order with lane tags and "with Paula" on shared events, overlapping events bracketed, today's overlaps with
"Fine this time", "Never flag this" and "See the day", and Paula's own day for information), **Needs you**
(mail, texts and waiting on others, each leading to Replies; the open stretches left today with how many
replies fit, at about ten minutes a reply, and a link to start a reply run; then the first three
conversations that need you, with "See all eleven in Replies" for the rest) and a short look at **Tomorrow**.
On a wide screen My day sits on the right, beside Needs you, and the list on the left shows every
conversation. Before the calendars are on one board, Today shows the schedule from the brief and says to tap
Rebuild now.

**Calendar** is the board: a strip of days across the top (two weeks, with a mark on any day that has an
overlap to look at), then the chosen day either as **Lanes** (Chris, FPSH, WLHTN, Family and Paula side by
side, with a line for now) or as a plain **Agenda**. Lanes can be switched off and on. Below it: the day's
**overlaps**, each with the engine's sentence, how much it matters ("Needs a decision", "Worth a look",
"Heads-up", "Just a note"), and "Fine this time" or "Never flag this", both with Undo; **Find a time** (for
you, for you and Paula, or for everyone; from 30 minutes to 2 hours) with slots that can be copied into a
message; **Look further ahead** for the weeks after; and the titles that are never flagged.

**Replies** is one queue: mail that needs you (each card says whether a draft is ready), texts, and the people
you are waiting on. **Prepare my replies** asks the engine once for the top eight; **Start the reply run**
then steps through them one at a time: what they asked, their message, the draft in your voice, and **Send**,
**Edit**, **Delete**, with **Skip** and **Done, no reply needed** beside them. Send opens the last look; a
confirmed reply goes into **the outbox**, which sends one at a time and shows what went. A conversation whose
reply has gone out, or that you had already answered from somewhere else, leaves the queue at once, and the
numbers on Today follow. A text opens with a short reply drafted; **Open in Messages** hands the words to
Messages, where you send it yourself.

**Settings** has a **Calendars** section: every calendar the engine reads, grouped by where it lives (each
Google account, iCloud, calendar feeds), with a mark when one could not be read and a lane picker for each
(the five lanes, Other or Hidden). A change shows at once and is saved with the engine in the background.
The lanes are explained in plain words, and muted titles can be flagged again.

When the engine reads a calendar it could not place on a lane, Today and Calendar say so in one line
("Brokerage Team is not on a lane yet, so it is not part of your day or your overlaps.") with **Give it a
lane**, which opens Settings at the calendars, and **Leave it off**, which stops the reminder on that device.

The first time the app opens it shows a short guide, **How this works**: three visits a day (morning,
midday, late afternoon) and the promises the app keeps (nothing is sent without your approval, it never
replies twice, calendars are only read), then how to add it to the Home Screen. It shows once; Settings has
"Read the guide" to see it again.

## Hosting it (once)

Any static **https** host works. The simplest is GitHub Pages in a separate **public** repository:

1. On GitHub, create a new public repository, for example `morning-desk-app`.
2. Upload the files in this `app/` folder to it (the files, not the folder itself), so that
   `index.html` sits at the top level of the repository. Only `index.html`, `manifest.webmanifest`, `sw.js`
   and the PNG files are needed; `src/`, `tests/` and `tools/` may be left out (they do no harm either).
3. In that repository open **Settings, Pages**. Under "Build and deployment" choose
   **Deploy from a branch**, pick **main** and **/ (root)**, and save.
4. After a minute the page is live at `https://<your-username>.github.io/morning-desk-app/`.

Keep the engine repository private. Do not put the app inside it for hosting, because GitHub Pages
from a private repository may still be public, and the two do not need to live together.

## Putting it on the iPhone

1. Open the address above in **Safari**.
2. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
3. Open "Morning Desk" from the Home Screen. (If you start typing settings in the Safari tab instead, the
   Welcome screen reminds you to add it to the Home Screen first: the two keep separate storage.)
   Go to **Settings** in the app and fill in:
   - **GitHub owner**: the account that owns the private engine repository
   - **Repository name**: the engine repository
   - **Branch**: `main`
   - **Access token**: see below
4. Tap **Test connection**. When it says Connected, open **Today**.

On a computer, just open the same address in a browser and bookmark it. Each device needs the
token entered once. The Home Screen app and Safari keep separate storage on iPhone, so enter
the token in the Home Screen app itself.

## The access token

The token is a key that lets the app read the brief and ask the engine to search mail, open a conversation,
draft a reply, send it, rebuild the brief, and report on its own setup (status).

1. On GitHub: **Settings, Developer settings, Personal access tokens, Fine-grained tokens, Generate new token**.
2. Repository access: **Only select repositories**, and choose the private engine repository.
3. Repository permissions: **Actions: Read and write** and **Contents: Read-only**. Nothing else.
4. Copy the token and paste it into the app's Settings.

If a phone is lost or the token leaks, delete the token on GitHub and make a new one.
"Sign out of this device" in the app removes the token, unsent drafts and recent searches from that device.

## Trying it without a token

Add `?demo=1` to the address (or tap **Try the demo** on the first screen). Demo mode uses
made-up people and mail built into the page, makes no network requests, and sends nothing.
It also works by opening `index.html` straight from a folder on a computer.

## Colors and type

The app opens in the **We Live Here** palette, taken from the We Live Here TN Brand Guidelines 2024:
Parchment `#fcf6e2` for the page, Forest `#1e3226` for the top bar and main buttons, Garnet `#76290b`
for the accent (link underlines, time-sensitive notes, the "Send now" button), Camel `#dfc7a9` and
Cream `#e5ded8` for quiet fills, Charcoal `#828282` for outlines, and the Rose Gold metallic
(`#a97f64` to `#f1d5bc`) for a few thin details only: the double rule under the top bar, the mark on
the selected tab, the focus ring, the hairline around the last-look sheet, and the small sunburst.
In dark mode the page runs from Forest down to near-black with Parchment text and Camel buttons.

A few tones are not in the guidelines and are derived from them so that text stays readable; each is
noted in a comment beside it in `src/css/10-theme.css`. The main one: Charcoal on Parchment is 3.9 to 1, too faint
for small text, so small secondary text uses a darker Charcoal (`#5c5852`).

Settings has a palette picker. Besides We Live Here it offers five palettes named for where they come
from in Middle Tennessee: Pasture, Limestone Creek, Autumn Oak, Winter Field and Redbud. Each palette
has a light and a dark version and follows the phone's own light or dark setting. The choice is
remembered on that device only; a device with no choice gets We Live Here.

Type: headlines are set in **Big Caslon** and the small capital labels, tabs and buttons in **Futura**,
the two brand faces. Both come with iPhone, iPad and Mac, so nothing is downloaded. On a device that
has neither (most Windows and Android devices) the app uses the nearest serif and sans-serif it finds.
Long text and message bodies stay in the device's own reading face.

The brand's logo and icon are **not** in the app. The top bar shows the name "We Live Here TN" as
plain text, and the Home Screen icon is a "WLH" text monogram in the brand colors. To use the real
artwork for the Home Screen icon, replace `icon-180.png`, `icon-192.png` and `icon-512.png` with
square PNGs of those sizes.

All colors live in one file, `src/css/10-theme.css` ("THEMES"), one short group of values per palette and
per light or dark. After changing any of them, run `node app/tools/build.js`. Text colors must stay readable against their backgrounds (WCAG AA); the
test suite checks every pair. To change the icon colors, edit the values at the top of
`tools/make-icons.js`. The drawings in the app (the sunburst and hills on Today, the small fan, and the
pasture horizon, sprig and contour lines of the land palettes) are original line art built into the
page. No photos or fonts are loaded from anywhere.

## Checking the setup from the phone

Settings has **Check setup**. It asks the engine whether each mail account and calendar is
still signed in (with each calendar's lane, when the engine is 1.2), whether each account is allowed to send, and whether sending and drafting are
turned on, and shows the answer as a checklist. It reads no mail.

## If someone changes the app

`index.html` is built from the files in `src/` (a page skeleton, styles and code in small numbered files,
and one file per icon). After any change there, build the page again from the project folder:

    node app/tools/build.js

The build also writes the page's Content-Security-Policy fingerprints, so the page only runs its own built-in
styles and code, and it leaves the comments and indentation of the source out of the built page (about a
fifth smaller). `node app/tools/build.js --check` says whether `index.html` is up to date. The automatic checks
run with `node app/tests/run.js` (see `tests/README.md`); how the source is organised, and how to add a
screen, is in `src/README.md`. To redraw the Home Screen icons (needs Node with Playwright):

    node app/tools/make-icons.js

## How it talks to the engine

Exactly as written in `CONTRACT.md` in the engine repository: it reads `out/briefing.json`,
and, since 1.2, `out/calendar.json` (CONTRACT-1.2.md), starts the `remote.yml` workflow with an action
(`search`, `thread`, `draft`, `send`, `refresh`, `status`, and in 1.2 `calendar`, `calendar_prefs`, `prepare`), and then checks every 3 seconds, for up to 4 minutes, for the answer on the
`remote-results` branch.

- **What waits and what does not.** Searching, opening a conversation, drafting and Check setup never
  wait: each goes to the engine at once, several can be out at the same time, and each answer is matched
  to its own request. Replies are sent strictly one at a time, and so are rebuilds of the brief. A second
  rebuild that has to wait says so on screen: "Waiting for the earlier rebuild to finish". Cancelling a
  request that is still waiting drops it; cancelling one the engine already has only stops showing it.
- **Sending.** A send is only ever requested when "Send now" is pressed on the confirmation sheet,
  once per press, and never twice for the same conversation (a double tap on Send does not count as the
  press of Send now). From a conversation it never waits in line: while another reply is still on its way
  out, "Send now" stays off and says so. From the reply run a confirmed reply waits its turn in the outbox,
  which sends one at a time, never retries, asks again after ten minutes or a reload, and stops when a
  send could not be confirmed. An answered conversation gets no draft and no send unless you choose
  "Write a follow-up". Searches, drafts and rebuilds never hold a send up. The addresses shown on the sheet go along with the request (`expect_to`, `expect_cc`); if
  someone wrote in the meantime and the reply would go to anyone else, the engine sends nothing, and
  the app fetches the conversation again and says so. After a send the app shows who the engine says
  it went to. If the app cannot confirm a send, it says so and does not try again by itself.
- **Privacy notes.** When the engine withholds a message or a preview because it mentions account,
  card or ID details, the app shows a small lock note in its place, never the text.
- **What stays on the device.** The repository name and token; replies you changed or typed and have not
  sent; replies waiting in the outbox, until they go out; which conversations you marked done or later
  (keys and times, no text); recent searches; your palette and calendar view. Mail text and drafts the
  engine prepared are held in memory only. "Sign out of this device" erases all but the palette and view.
