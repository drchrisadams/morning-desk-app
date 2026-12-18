  /* ---------------------------- start ---------------------------- */
  /* Every module has registered itself by now (the files above ran in order). Freeze the surface and show it. */
  Object.freeze(MD);
  try { Object.defineProperty(window, 'MD', { value: MD, writable: false, configurable: false, enumerable: false }); } catch (e) { /* already there */ }
  buildChrome();
  $('#backbtn').addEventListener('click', goBack);
  window.addEventListener('hashchange', route);
  window.addEventListener('online', paintChrome);
  window.addEventListener('offline', paintChrome);
  window.addEventListener('pagehide', function () {
    clearTimeout(saveTimer);
    var c = state.convKey ? convs.get(state.convKey) : null;
    var ta = document.getElementById('reply');
    if (c && ta && c.sendState !== 'sent') { c.text = ta.value; saveDraft(c); }
  });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible' || !state.brief || state.refreshing) return;
    var gen = parseDate(state.brief.generated_at);
    /* Coming back to the app after a while: quietly re-read the brief. */
    if (!state.lastLoad || Date.now() - state.lastLoad > 15 * 60000 || (gen && dayKey(gen) !== dayKey(new Date()))) { state.lastLoad = Date.now(); loadBrief(); }
  });
  /* Pending-send markers older than a day are dropped. The warning matters most right after the send. */
  (function prunePending() {
    var all = pendingSends(), changed = false;
    Object.keys(all).forEach(function (k) { if (!all[k] || Date.now() - (all[k].at || 0) > PENDING_KEEP_MS) { delete all[k]; changed = true; } });
    if (changed) store.set('pending', all);
  })();

  try {
    var scheme = window.matchMedia('(prefers-color-scheme: dark)');
    if (scheme.addEventListener) scheme.addEventListener('change', repaintBar); else if (scheme.addListener) scheme.addListener(repaintBar);
  } catch (e) { /* the bar color simply stays as it was */ }

  route();
  if (!introSeen()) openIntro(0);
  state.lastLoad = Date.now();
  if (configured()) loadBrief();
  MD.emit('start');

  /* The service worker only keeps the app shell for offline launch. Skipped on file:// and plain http. */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* the app works without it */ }); });
  }
