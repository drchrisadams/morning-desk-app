/* Runs before anything is drawn: puts the chosen palette on <html> so the page never flashes the wrong one,
   and makes the browser's own bar match the top bar. The app script calls mdPaint() again when the palette changes. */
(function () {
  var d = document.documentElement, t = 'wlh';
  try { var s = localStorage.getItem('md.theme'); if (/^(wlh|pasture|creek|oak|winter|redbud)$/.test(s)) t = s; } catch (e) { /* default */ }
  d.setAttribute('data-theme', t);
  window.mdPaint = function () {
    var m = document.querySelector('meta[name="theme-color"]');
    var c = getComputedStyle(d).getPropertyValue('--header').trim();
    if (m && c) m.setAttribute('content', c);
  };
  window.mdPaint();
})();
