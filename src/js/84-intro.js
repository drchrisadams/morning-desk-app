  /* ---------------------------- The guide: a daily rhythm (shown once on first use, again from Settings) ---------------------------- */
  /*
    Three panels: the three visits a day, the promises the app keeps, and how to keep it on the Home Screen.
    The visit times follow the brief's own slots when it has three (06:30, 11:30, 15:30 by default).
  */
  var INTRO = [
    ['How this works', 'Three visits', 'a day', 'rhythm'],
    ['The promises', 'Nothing sends', 'without you', 'promises'],
    ['On your iPhone', 'Keep it', 'on the Home Screen', 'home']
  ];
  function introSeen() { try { return localStorage.getItem('md.intro') === '1'; } catch (e) { return true; } }
  /* "after the 6:30 brief", from the brief's slots, or '' when the brief has not said when it is built. */
  function gdSlot(i) {
    var slots = arr(state.brief && state.brief.slots).slice().sort();
    if (slots.length !== 3 || !/^\d{2}:\d{2}$/.test(slots[i])) return '';
    var hh = +slots[i].slice(0, 2), mm = slots[i].slice(3);
    return (hh % 12 || 12) + ':' + mm;
  }
  function gdVisit(label, when, lines) {
    return h('div', { class: 'gd-visit' },
      h('h3', { class: 'gd-when' }, h('span', { class: 'gd-l', text: label }), when ? ' ' : null, when ? h('span', { class: 'gd-t', text: when }) : null),
      lines.map(function (t) { return h('p', { text: t }); }));
  }
  function gdPanel(kind, panel) {
    if (kind === 'rhythm') {
      var s0 = gdSlot(0), s1 = gdSlot(1), s2 = gdSlot(2);
      panel.appendChild(h('p', { class: 'gd-lede', text: 'Your morning desk works best in three short visits. Each one has a job, and none should take long.' }));
      panel.appendChild(gdVisit('Morning', s0 ? 'after the ' + s0 + ' brief' : '', [
        'Read My day on Today, and settle any overlaps while there is still time to move things.',
        'Then start a reply run and clear what you can before your first appointment.']));
      panel.appendChild(gdVisit('Midday', s1 ? 'after the ' + s1 + ' brief' : '', [
        'Open Replies and work the queue from the top, mail and texts together.',
        'A text reply opens in Messages with the words already written, so it takes a moment.']));
      panel.appendChild(gdVisit('Late afternoon', s2 ? 'after the ' + s2 + ' brief' : '', [
        'Look at who you are still waiting on, and send a short nudge where one is due.',
        'Then glance at tomorrow, so nothing in the morning catches you off guard.']));
      return;
    }
    if (kind === 'promises') {
      panel.appendChild(gdVisit('Your say-so', '', ['A draft is only a draft, written in your voice for you to change. A reply goes out only after you read it on a last look and press Send now, one reply at a time.']));
      panel.appendChild(gdVisit('Never twice', '', ['If you already answered a conversation, the app says so and will not send another, unless you choose to write a follow-up.']));
      panel.appendChild(gdVisit('Calendars are only read', '', ['Marking an overlap fine, or choosing a lane, changes how your day is shown here. Your calendars themselves are never changed.']));
      return;
    }
    panel.appendChild(h('p', { text: 'It opens like an app, full screen, with one tap.' }));
    panel.appendChild(h('ol', { class: 'steps' },
      h('li', { text: 'Open this page in Safari.' }),
      h('li', null, 'Tap the Share button ', icon('share', 'sm'), ' at the bottom of the screen.'),
      h('li', { text: 'Choose Add to Home Screen, then Add.' }),
      h('li', { text: 'From then on, open Morning Desk from its icon and enter your settings there.' })));
  }
  function openIntro(i) {
    try { localStorage.setItem('md.intro', '1'); } catch (e) { /* then it simply shows again next time */ }
    var p = INTRO[i];
    var last = i === INTRO.length - 1;
    var title = h('h2', { class: 'duo', id: 'sheettitle', tabindex: '-1' }, duo(p[1], p[2]));
    var panel = h('div', { class: 'panel' }, sprig(), h('p', { class: 'eyebrow', text: p[0] }), title);
    gdPanel(p[3], panel);
    var sheet = h('div', { class: 'sheet intro', id: 'intro', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sheettitle', 'data-panel': p[3] },
      panel,
      h('div', { class: 'introrow' },
        h('span', { class: 'pips', 'aria-hidden': 'true' }, INTRO.map(function (x, n) { return h('i', { class: n === i ? 'on' : '' }); })),
        h('span', { class: 'sr', text: 'Step ' + (i + 1) + ' of ' + INTRO.length }),
        last ? null : h('button', { type: 'button', class: 'btn quiet', id: 'introskip', onclick: closeSheet }, 'Skip'),
        h('button', { type: 'button', class: 'btn primary', id: 'intronext', onclick: function () { if (last) closeSheet(); else openIntro(i + 1); } }, last ? 'Get started' : 'Next')));
    mountSheet(sheet, title, i > 0);
  }
