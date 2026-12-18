  /* ---------------------------- pull to refresh (phones) ---------------------------- */
  var pull = null;
  function ptrEl() { return document.getElementById('ptr'); }
  window.addEventListener('touchstart', function (ev) {
    pull = null;
    if (wide.matches || state.tab !== 'today' || document.body.classList.contains('has-detail') || !state.brief || state.refreshing) return;
    if (window.scrollY > 0 || ev.touches.length !== 1) return;
    pull = { y: ev.touches[0].clientY, d: 0 };
  }, { passive: true });
  window.addEventListener('touchmove', function (ev) {
    if (!pull) return;
    var dy = ev.touches[0].clientY - pull.y;
    var el = ptrEl();
    if (dy <= 0 || window.scrollY > 0 || !el) { pull = null; if (el) el.style.height = '0px'; return; }
    pull.d = Math.min(84, dy * 0.45);
    el.style.height = pull.d + 'px';
    el.firstChild.textContent = pull.d >= 60 ? 'Let go to refresh' : 'Pull to refresh';
  }, { passive: true });
  function endPull() {
    var el = ptrEl();
    var fire = pull && pull.d >= 60;
    pull = null;
    if (el) el.style.height = '0px';
    if (fire) loadBrief();
  }
  window.addEventListener('touchend', endPull, { passive: true });
  window.addEventListener('touchcancel', function () { pull = null; var el = ptrEl(); if (el) el.style.height = '0px'; }, { passive: true });

