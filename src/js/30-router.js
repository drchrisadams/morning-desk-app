  /* ---------------------------- routing ---------------------------- */
  function go(tab) { location.hash = '#/' + tab; }
  function convHash(accountKey, threadId) { return '#/c/' + encodeURIComponent(accountKey) + '/' + encodeURIComponent(threadId); }
  function convKeyOf(accountKey, threadId) { return accountKey + '/' + threadId; }

  /*
    Tabs, routes and the top bar are registries. A module adds itself with:
      MD.tabs.register({ key, label, icon, order, place, render, detail, single, onShow, onHide })
      MD.routes.register({ name, pattern, show })
      MD.header.add({ key, label, icon, order, onClick })
    and 99-start.js builds the tab bar and the top bar from them before the first route(). See src/README.md.
  */
  var tabDefs = [];
  var routeDefs = [];
  var headerDefs = [];
  var chromeBuilt = false;
  var shownTab = null;
  var DEFAULT_TAB = 'today';
  var SETUP_TAB = 'settings';
  function byOrder(a, b) { return a.order - b.order || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0); }
  function tabDef(key) {
    for (var i = 0; i < tabDefs.length; i++) if (tabDefs[i].key === key) return tabDefs[i];
    return null;
  }
  function checkKey(key, what) {
    if (!/^[a-z][a-z0-9-]{0,19}$/.test(str(key))) throw new Error(what + ' key must be 1 to 20 of a-z, 0-9 and "-", starting with a letter: ' + key);
  }
  function registerTab(def) {
    def = def || {};
    checkKey(def.key, 'Tab');
    if (tabDef(def.key)) throw new Error('A tab "' + def.key + '" is already registered.');
    if (typeof def.render !== 'function') throw new Error('Tab "' + def.key + '" needs a render(el) function.');
    var t = {
      key: def.key, label: str(def.label) || def.key, icon: str(def.icon) || def.key,
      order: typeof def.order === 'number' ? def.order : 50,
      place: def.place === 'header' ? 'header' : 'bar',
      render: def.render, detail: typeof def.detail === 'function' ? def.detail : null, single: !!def.single,
      onShow: typeof def.onShow === 'function' ? def.onShow : null, onHide: typeof def.onHide === 'function' ? def.onHide : null
    };
    tabDefs.push(t);
    tabDefs.sort(byOrder);
    if (chromeBuilt) buildChrome();
    return t;
  }
  function updateTab(key, patch) {
    var t = tabDef(key);
    if (!t) throw new Error('No tab "' + key + '".');
    Object.keys(patch || {}).forEach(function (k) {
      if (k === 'key') return;
      if (k === 'place') t.place = patch.place === 'header' ? 'header' : 'bar';
      else if (k === 'single') t.single = !!patch.single;
      else t[k] = patch[k];
    });
    tabDefs.sort(byOrder);
    if (chromeBuilt) { buildChrome(); paintChrome(); }
    return t;
  }
  function unregisterTab(key) {
    var t = tabDef(key);
    if (!t) return;
    tabDefs.splice(tabDefs.indexOf(t), 1);
    if (chromeBuilt) { buildChrome(); paintChrome(); }
  }
  function registerRoute(def) {
    def = def || {};
    if (!(def.pattern instanceof RegExp) || typeof def.show !== 'function') throw new Error('A route needs a pattern (RegExp) and a show(match, ctx) function.');
    var r = { name: str(def.name) || 'route' + routeDefs.length, pattern: def.pattern, show: def.show };
    routeDefs.push(r);
    return r;
  }
  function unregisterRoute(name) { routeDefs = routeDefs.filter(function (r) { return r.name !== name; }); }
  function addHeaderAction(def) {
    def = def || {};
    checkKey(def.key, 'Header action');
    if (typeof def.onClick !== 'function') throw new Error('Header action "' + def.key + '" needs an onClick function.');
    removeHeaderAction(def.key);
    headerDefs.push({ key: def.key, label: str(def.label) || def.key, icon: str(def.icon) || def.key, order: typeof def.order === 'number' ? def.order : 50, onClick: def.onClick, id: 'btn-' + def.key });
    headerDefs.sort(byOrder);
    if (chromeBuilt) { buildChrome(); paintChrome(); }
  }
  function removeHeaderAction(key) {
    var n = headerDefs.length;
    headerDefs = headerDefs.filter(function (a) { return a.key !== key; });
    if (chromeBuilt && n !== headerDefs.length) buildChrome();
  }
  function tabClick(key) {
    if (location.hash === '#/' + key) { if (!wide.matches) window.scrollTo(0, 0); else $('#pane-list').scrollTop = 0; }
    else go(key);
  }
  /* The tab bar (bottom on phones, in the top bar on wide screens) and the buttons at the right of the top bar. */
  function buildChrome() {
    var nav = clear($('#tabbar'));
    tabDefs.forEach(function (t) {
      if (t.place !== 'bar') return;
      nav.appendChild(h('button', { type: 'button', 'data-tab': t.key, onclick: function () { tabClick(t.key); } }, icon(t.icon), t.label));
    });
    var box = clear($('#hdr-actions'));
    var acts = tabDefs.filter(function (t) { return t.place === 'header'; }).map(function (t) {
      return { key: t.key, label: t.label, icon: t.icon, order: t.order, id: 'btn-' + t.key, tab: t.key, onClick: function () { tabClick(t.key); } };
    }).concat(headerDefs).sort(byOrder);
    acts.forEach(function (a) {
      box.appendChild(h('button', { type: 'button', class: 'hdr-btn', id: a.id, 'data-tab': a.tab || null, 'aria-label': a.label, title: a.label, onclick: function (ev) { a.onClick(ev); } }, icon(a.icon)));
    });
    box.hidden = !acts.length;
    chromeBuilt = true;
  }
  function defaultTab() { return configured() && tabDef(DEFAULT_TAB) ? DEFAULT_TAB : (tabDef(SETUP_TAB) ? SETUP_TAB : (tabDefs[0] && tabDefs[0].key)); }
  /* Makes `key` the current tab, calling the old tab's onHide(newKey) and the new tab's onShow(oldKey). */
  function setTab(key) {
    state.tab = key;
    if (shownTab === key) return;
    var prev = shownTab, old = tabDef(prev), nu = tabDef(key);
    shownTab = key;
    if (old && old.onHide) { try { old.onHide(key); } catch (e) { if (window.console) console.warn('onHide of ' + prev + ' failed: ' + (e && e.message)); } }
    if (nu && nu.onShow) { try { nu.onShow(prev); } catch (e) { if (window.console) console.warn('onShow of ' + key + ' failed: ' + (e && e.message)); } }
    MD.emit('tab', { tab: key, prev: prev });
  }

  function route() {
    var hsh = location.hash || '';
    var wasDetail = document.body.classList.contains('has-detail');
    for (var i = 0; i < routeDefs.length; i++) {
      var m = routeDefs[i].pattern.exec(hsh);
      if (m && routeDefs[i].show(m, { wasDetail: wasDetail, hash: hsh }) !== false) {
        MD.emit('route', { name: routeDefs[i].name, hash: hsh, tab: state.tab });
        return;
      }
    }
    var t = hsh.replace(/^#\//, '');
    setTab(tabDef(t) ? t : defaultTab());
    document.body.classList.remove('has-detail');
    convDepth = 0;
    paintChrome();
    renderList();
    renderDetail();
    if (!wide.matches) window.scrollTo(0, wasDetail ? listScroll : 0);
    MD.emit('route', { name: 'tab', hash: hsh, tab: state.tab });
  }
  function paintChrome() {
    var cur = tabDef(state.tab);
    document.body.classList.toggle('view-single', !!(cur && cur.single));
    tabDefs.forEach(function (t) { document.body.classList.toggle('view-' + t.key, t.key === state.tab); });
    var btns = document.querySelectorAll('.tabs button[data-tab], #hdr-actions button[data-tab]');
    for (var i = 0; i < btns.length; i++) {
      if (btns[i].getAttribute('data-tab') === state.tab) btns[i].setAttribute('aria-current', 'page');
      else btns[i].removeAttribute('aria-current');
    }
    $('#demobadge').hidden = !DEMO;
    $('#offline').hidden = navigator.onLine !== false || DEMO;
  }
  /* On a phone the list pane is out of sight while a conversation, the reply run or a text is open. It is emptied
     then (nothing stale in the page, and no two elements with one id), not painted again each time something
     changes underneath; every way back to it paints it (route()), and so does the screen growing wide enough to
     show both panes. */
  function renderList() {
    if (!wide.matches && document.body.classList.contains('has-detail')) { clear($('#view')); return; }
    var t = tabDef(state.tab);
    if (t) t.render(clear($('#view')));
    markSelected();
  }
  wide.addEventListener('change', function () { if (wide.matches && document.body.classList.contains('has-detail')) renderList(); });
  /* The detail pane (#detail): the open conversation, or on wide screens the current tab's own detail(el). */
  function renderDetail() {
    var t = tabDef(state.tab);
    if (t && t.detail && !document.body.classList.contains('has-detail')) t.detail(clear($('#detail')));
    else renderConv();
  }
  function markSelected() {
    var cards = document.querySelectorAll('button.item[data-key]');
    for (var i = 0; i < cards.length; i++) cards[i].classList.toggle('sel', cards[i].getAttribute('data-key') === state.convKey);
  }
  function openConv(accountKey, threadId, preview) {
    accountKey = str(accountKey); threadId = str(threadId);
    if (!accountKey || !threadId) return;
    var key = convKeyOf(accountKey, threadId);
    var c = convs.get(key);
    if (!c) { c = newConv(accountKey, threadId); convs.set(key, c); }
    if (preview) c.preview = preview;
    convDepth++;
    location.hash = convHash(accountKey, threadId);
  }
  function goBack() {
    if (convDepth > 0) { convDepth = 0; history.back(); } else go(state.tab);
  }


  MD.tabs = {
    register: registerTab, update: updateTab, unregister: unregisterTab, get: tabDef,
    list: function () { return tabDefs.map(function (t) { return t.key; }); },
    current: function () { return state.tab; }
  };
  MD.routes = { register: registerRoute, unregister: unregisterRoute, go: go, route: route };
  MD.header = { add: addHeaderAction, remove: removeHeaderAction };
  MD.render = { list: renderList, detail: renderDetail, chrome: paintChrome };
