  /* Headings pair a serif phrase with a small letter-spaced one in capitals. */
  function duo(italic, caps) { return [h('em', { text: italic }), caps ? [' ', h('span', { text: caps })] : null]; }
  function emptyEl(text) { return h('div', { class: 'empty' }, sprig(), h('div', { text: text })); }
  /* The engine withholds text that mentions account, card or ID details and says so in a fixed sentence. */
  function isHidden(text) { return /^\((Message|Preview) hidden:/.test(str(text)); }
  function privNote(text) {
    return h('div', { class: 'privnote' }, icon('lock', 'sm'), h('span', { text: str(text).replace(/^\(/, '').replace(/\)\s*$/, '') }));
  }
  function legacyCopy(text) {
    return new Promise(function (resolve, reject) {
      var ta = h('textarea', { class: 'sr', readOnly: true, 'aria-hidden': 'true', tabindex: '-1' });
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) resolve(); else reject(new Error('copy'));
    });
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return legacyCopy(text);
  }
  function announce(text) {
    var live = $('#live');
    live.textContent = '';
    setTimeout(function () { live.textContent = text; }, 50);
  }
  var wide = window.matchMedia('(min-width: 900px)');

  /* ---------------------------- errors ---------------------------- */
  function AppError(kind, message, extra) {
    this.name = 'AppError';
    this.kind = kind;
    this.message = message;
    if (extra) for (var k in extra) this[k] = extra[k];
  }
  AppError.prototype = Object.create(Error.prototype);
  function asAppError(e) {
    if (e instanceof AppError) return e;
    return new AppError('unexpected', 'Something went wrong on this page. Try again, and if it keeps happening, reload the app.');
  }

