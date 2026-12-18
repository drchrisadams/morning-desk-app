  /* ======================================================================
     We Live Here TN: Morning Desk
     A static page. It talks only to https://api.github.com (see CONTRACT.md
     in the engine repository). All text that comes from the brief, search
     results, threads and drafts is untrusted and is only ever placed in the
     page with textContent / createTextNode. There is no innerHTML anywhere.
     The few drawings (horizon, contours, sprig) are fixed shapes built here, never from data.

     The page is built from app/src by app/tools/build.js: every file in src/js is
     pasted, in file-name order, into this one closure, so the files share their
     top-level names. The deliberate surface between modules is the MD object
     below; src/README.md documents it.
     ====================================================================== */

  var API = 'https://api.github.com';
  var API_VERSION = '2022-11-28';
  var WORKFLOW = 'remote.yml';
  var RESULTS_BRANCH = 'remote-results';
  var POLL_MS = 3000;
  var POLL_MAX_MS = 4 * 60 * 1000;
  var STALE_MS = 26 * 60 * 60 * 1000;
  var PENDING_KEEP_MS = 24 * 60 * 60 * 1000;
  var GMAIL_PREFIX = 'https://mail.google.com/mail/?authuser=';

  var DEMO = false;
  try { DEMO = new URLSearchParams(location.search).get('demo') === '1'; } catch (e) { /* ignore */ }

  /* ---------------------------- MD: what modules share (src/README.md) ---------------------------- */
  /*
    One object. Each module adds to it while this script first runs; 99-start.js then freezes its top level
    and puts it on window.MD (read-only) so the tests can reach it. Events: MD.on(name, fn) -> off(),
    MD.emit(name, detail). Names in use: 'brief', 'calendar', 'prefs', 'tab', 'route', 'engine', 'replies', 'outbox',
    'signout', 'start', 'demo-calendar'.
  */
  var MD = { DEMO: DEMO };
  var mdListeners = {};
  MD.on = function (name, fn) {
    (mdListeners[name] = mdListeners[name] || []).push(fn);
    return function () { var l = mdListeners[name] || [], i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); };
  };
  MD.emit = function (name, detail) {
    (mdListeners[name] || []).slice().forEach(function (fn) {
      try { fn(detail); } catch (e) { /* one listener must not break the others */ if (window.console) console.warn('MD listener for ' + name + ' failed: ' + (e && e.message)); }
    });
  };

  /* ---------------------------- storage ---------------------------- */
  var store = (function () {
    var mem = {};
    var ok = true;
    var P = DEMO ? 'wlhdemo.' : 'wlh.';
    try { localStorage.setItem('wlh.__probe', '1'); localStorage.removeItem('wlh.__probe'); } catch (e) { ok = false; }
    return {
      persistent: function () { return ok; },
      get: function (k) {
        var v = null;
        if (ok) { try { v = localStorage.getItem(P + k); } catch (e) { ok = false; } }
        if (v == null && Object.prototype.hasOwnProperty.call(mem, k)) v = mem[k];
        if (v == null) return null;
        try { return JSON.parse(v); } catch (e) { return null; }
      },
      set: function (k, val) {
        var s = JSON.stringify(val);
        if (ok) { try { localStorage.setItem(P + k, s); delete mem[k]; return; } catch (e) { ok = false; } }
        mem[k] = s;
      },
      del: function (k) {
        delete mem[k];
        if (ok) { try { localStorage.removeItem(P + k); } catch (e) { ok = false; } }
      },
      /* Keys erased by "Sign out of this device". A module that saves anything private adds its keys here. */
      forgetOnSignOut: function (k) { if (signOutKeys.indexOf(k) < 0) signOutKeys.push(k); },
      signOutKeys: function () { return signOutKeys.slice(); }
    };
  })();
  var signOutKeys = ['settings', 'drafts', 'pending', 'recent', 'accounts'];
  MD.store = store;

  /* ---------------------------- tiny DOM helpers ---------------------------- */
  function $(sel) { return document.querySelector(sel); }
  function str(x) { return typeof x === 'string' ? x : (x == null ? '' : String(x)); }
  function arr(x) { return Array.isArray(x) ? x : []; }
  var DIRECT = { value: 1, disabled: 1, checked: 1, readOnly: 1, hidden: 1, selected: 1 };
  function h(tag, props) {
    var el = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v == null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = str(v);
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (DIRECT[k]) el[k] = v;
        else el.setAttribute(k, v === true ? '' : String(v));
      });
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, kid) {
    if (kid == null || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(function (k) { append(el, k); }); return; }
    el.appendChild(kid.nodeType ? kid : document.createTextNode(str(kid)));
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
  var SVGNS = 'http://www.w3.org/2000/svg';
  function icon(name, cls) {
    var svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', 'ico' + (cls ? ' ' + cls : ''));
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var use = document.createElementNS(SVGNS, 'use');
    use.setAttribute('href', '#i-' + name);
    svg.appendChild(use);
    return svg;
  }
  function useSvg(cls, id) {
    var svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', cls);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var use = document.createElementNS(SVGNS, 'use');
    use.setAttribute('href', '#' + id);
    svg.appendChild(use);
    return svg;
  }
  function drawing(cls, viewBox, paths) {
    var svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', cls);
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    paths.forEach(function (p) {
      var el = document.createElementNS(SVGNS, 'path');
      if (p[0]) el.setAttribute('class', p[0]);
      el.setAttribute('d', p[1]);
      svg.appendChild(el);
    });
    return svg;
  }
