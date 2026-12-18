  /* ---------------------------- GitHub API (per CONTRACT.md) ---------------------------- */
  function newRequestId() {
    var chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var out = '';
    var buf = new Uint8Array(48);
    while (out.length < 24) {
      crypto.getRandomValues(buf);
      for (var i = 0; i < buf.length && out.length < 24; i++) {
        if (buf[i] < 252) out += chars.charAt(buf[i] % 36); /* 252 = 7 * 36, no modulo bias */
      }
    }
    return out;
  }
  function repoPath() {
    var s = state.settings;
    return '/repos/' + encodeURIComponent(s.owner) + '/' + encodeURIComponent(s.repo);
  }
  function branch() { return (state.settings && state.settings.branch) || 'main'; }

  function gh(path, opt) {
    opt = opt || {};
    var s = state.settings;
    if (!s || !s.owner || !s.repo || !s.token) {
      return Promise.reject(new AppError('setup', 'This device is not connected yet. Open Settings and add your repository and access token.', { go: 'settings' }));
    }
    var headers = {
      'Authorization': 'Bearer ' + s.token,
      'Accept': opt.raw === false ? 'application/vnd.github+json' : 'application/vnd.github.raw+json',
      'X-GitHub-Api-Version': API_VERSION
    };
    var init = { method: opt.method || 'GET', headers: headers, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: opt.signal };
    if (opt.body) { headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opt.body); }
    return fetch(API + path, init).catch(function (e) {
      if (e && e.name === 'AbortError') throw new AppError('cancelled', 'Cancelled.');
      if (navigator.onLine === false) throw new AppError('network', "You're offline. Reconnect and try again.");
      throw new AppError('network', "I couldn't reach GitHub. Check your connection and try again.");
    });
  }

  /* Turn an HTTP failure into one plain sentence. `what` is 'brief', 'dispatch' or 'result'. Never includes the token. */
  function httpError(res, what) {
    var st = res.status;
    var remaining = res.headers.get('x-ratelimit-remaining');
    var retryAfter = parseInt(res.headers.get('retry-after') || '', 10);
    if (st === 401) {
      return new AppError('auth', "GitHub didn't accept the access token. It may have expired or been pasted incompletely. Open Settings and paste a fresh one.", { go: 'settings', status: st });
    }
    if (st === 429 || (st === 403 && (remaining === '0' || retryAfter > 0))) {
      var mins = 0;
      var reset = parseInt(res.headers.get('x-ratelimit-reset') || '', 10);
      if (retryAfter > 0) mins = Math.ceil(retryAfter / 60);
      else if (reset > 0) mins = Math.max(1, Math.ceil((reset * 1000 - Date.now()) / 60000));
      return new AppError('rate', 'GitHub asked this app to slow down. Wait ' + (mins > 0 ? 'about ' + mins + ' ' + plural(mins, 'minute', 'minutes') : 'a few minutes') + ' and try again.', { status: st });
    }
    if (st === 403) {
      return new AppError('forbidden', "The access token isn't allowed to do that. It needs Actions (read and write) and Contents (read) on this one repository. Open Settings to replace it.", { go: 'settings', status: st });
    }
    if (st === 404) {
      if (what === 'dispatch') {
        return new AppError('noengine', "The engine isn't installed in that repository yet. Check the owner and repository names in Settings, or finish setting up the engine.", { go: 'settings', status: st });
      }
      return new AppError('nobrief', "I couldn't find the morning brief in that repository. Check the owner, repository and branch in Settings, and that the token can see that repository. If those are right, the brief has not been built yet.", { go: 'settings', status: st });
    }
    if (st === 422) {
      return new AppError('refused', "GitHub wouldn't start the engine. The branch name in Settings may be wrong, or the engine in that repository needs updating.", { go: 'settings', status: st });
    }
    if (st >= 500) {
      return new AppError('github', 'GitHub is having trouble right now. Give it a minute and try again.', { status: st });
    }
    return new AppError('http', 'GitHub answered in a way I did not expect (code ' + st + '). Try again in a minute.', { status: st });
  }

  /* Reads one JSON file from the engine repository on the configured branch (CONTRACT.md: GET contents with the
     raw Accept header). With missingOk, a 404 resolves to null ("not there yet") instead of an error. */
  function fetchRepoJson(file, what, signal, missingOk) {
    var path = repoPath() + '/contents/' + file + '?ref=' + encodeURIComponent(branch()) + '&_=' + Date.now();
    return gh(path, { signal: signal }).then(function (res) {
      if (missingOk && res.status === 404) return null;
      if (!res.ok) throw httpError(res, 'brief');
      return res.text();
    }).then(function (text) {
      if (text === null) return null;
      var data;
      try { data = JSON.parse(text); } catch (e) { data = null; }
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new AppError(what === 'calendar' ? 'badcalendar' : 'badbrief', what === 'calendar'
          ? "The calendar in that repository isn't readable. Tap Rebuild now to make a fresh one."
          : "The morning brief in that repository isn't readable. Tap Rebuild now to make a fresh one.");
      }
      return data;
    });
  }
  function fetchBrief(signal) { return fetchRepoJson('out/briefing.json', 'brief', signal, false); }
  /* out/calendar.json (CONTRACT-1.2 section 6). Resolves to null when the engine has not written one yet. */
  function fetchCalendar(signal) { return fetchRepoJson('out/calendar.json', 'calendar', signal, true); }

  function sleep(ms, signal) {
    return new Promise(function (resolve, reject) {
      if (signal && signal.aborted) { reject(new AppError('cancelled', 'Cancelled.')); return; }
      var t = setTimeout(function () { if (signal) signal.removeEventListener('abort', onAbort); resolve(); }, ms);
      function onAbort() { clearTimeout(t); reject(new AppError('cancelled', 'Cancelled.')); }
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  /* One read of a result file. Resolves to the parsed result, or null when it is not there yet (404). */
  function readResult(requestId, signal) {
    var path = repoPath() + '/contents/remote/' + encodeURIComponent(requestId) + '.json?ref=' + RESULTS_BRANCH + '&_=' + Date.now();
    return gh(path, { signal: signal }).then(function (res) {
      if (res.status === 404) return null;
      if (!res.ok) throw httpError(res, 'result');
      return res.text().then(function (text) {
        var data;
        try { data = JSON.parse(text); } catch (e) { data = null; }
        if (!data || typeof data !== 'object') throw new AppError('badresult', "The engine finished, but I couldn't read its answer. Try again.");
        return data;
      });
    });
  }
  function checkResult(data) {
    if (data.status === 'ok') return data;
    var sentence = str(data.error).trim().slice(0, 400);
    throw new AppError('engine', sentence || 'The engine ran into a problem and did not say why. Try again in a minute.', { dispatched: true });
  }

  /*
    Which requests wait for each other (CONTRACT.md, "Things the app should know").
    - search, thread, draft and status never wait: each goes to the engine at once, several may be out at the
      same time, and each answer is matched to its own request by request_id, in whatever order they arrive.
    - send has a lane of its own: one send at a time across the whole app. A send never waits in line. While
      another send is out, a new one is refused with a plain sentence ("Send now" stays off until then), so a
      reply can never go out later than the moment "Send now" was pressed, never twice, and GitHub never has
      a second send waiting that a third could silently replace.
    - refresh has a lane of its own too: a second rebuild is sent only after the first has answered or its
      four minutes are up, and says so on screen while it waits. calendar_prefs shares that lane
      (CONTRACT-1.2 section 7: it runs in the same one-at-a-time group as refresh on GitHub).
    - calendar and prepare (1.2) are reads: they never wait.
    The lanes are a small registry: MD.engine.oneAtATime(action, lane, opts) puts an action in a lane.
    In a lane: lane.active is the request that has been sent; lane.waiting are the ones not sent yet.
    Cancelling one that is still waiting simply drops it (it was never sent). Cancelling one that was already
    sent stops showing it, but it keeps its turn until the engine answers, because the engine is still on it.
  */
  var SEND_BUSY = 'Another reply is still on its way out. Give it a moment, then press Send again.';
  var engine = {
    /* refuse: a request made while the lane is busy is refused at once (with `busy` as its sentence), never queued. */
    lanes: { send: { active: null, waiting: [], refuse: true, busy: SEND_BUSY }, refresh: { active: null, waiting: [] } },
    groups: { send: 'send', refresh: 'refresh', calendar_prefs: 'refresh' },
    listeners: []
  };
  function laneOf(action) { return Object.prototype.hasOwnProperty.call(engine.groups, action) ? engine.lanes[engine.groups[action]] : null; }
  function laneBusy(action) { var l = laneOf(action); return !!l && (!!l.active || l.waiting.length > 0); }
  function sendBusy() { return laneBusy('send'); }
  function oneAtATime(action, laneName, opts) {
    opts = opts || {};
    if (!/^[a-z_]+$/.test(str(action)) || !/^[a-z_]+$/.test(str(laneName))) throw new Error('oneAtATime: bad action or lane name');
    if (!engine.lanes[laneName]) engine.lanes[laneName] = { active: null, waiting: [], refuse: !!opts.refuseWhenBusy, busy: str(opts.busyMessage) || 'That is still going. Give it a moment and try again.' };
    engine.groups[action] = laneName;
  }
  function onEngineChange(fn) {
    engine.listeners.push(fn);
    return function () { var i = engine.listeners.indexOf(fn); if (i >= 0) engine.listeners.splice(i, 1); };
  }
  function engineChanged() {
    engine.listeners.slice().forEach(function (fn) { try { fn(); } catch (e) { /* a listener must not break the queue */ } });
    MD.emit('engine');
  }
  function settleJob(job, ok, value) {
    if (job.settled) return;
    job.settled = true;
    if (ok) job.resolve(value); else job.reject(value);
  }
  function markJob(job, waiting) {
    var op = job.opt.op;
    if (op) { op.waiting = waiting; if (!waiting) op.started = Date.now(); }
    if (job.opt.onChange) { try { job.opt.onChange(); } catch (e) { /* ignore */ } }
  }
  function startJob(job, waited) {
    var lane = laneOf(job.action);
    if (lane) lane.active = job;
    if (waited) markJob(job, false);
    function done() {
      if (lane) {
        lane.active = null;
        var next = lane.waiting.shift();
        if (next) startJob(next, true);
      }
      engineChanged();
    }
    var p;
    try { p = DEMO ? demoEngine(job.action, job.payload, job) : dispatchAndWait(job.action, job.payload, job.opt.requestId); }
    catch (e) { p = Promise.reject(e); }
    p.then(function (v) { done(); settleJob(job, true, v); }, function (e) { done(); settleJob(job, false, e); });
  }
  /*
    Ask the engine to do one thing and wait for its answer.
    Errors carry `dispatched`: false (nothing was sent to the engine), true (the request was accepted)
    or 'maybe' (the connection dropped while asking, so we cannot know). Send uses this to decide what to say.
    opt.signal cancels; opt.op gets .waiting and .started kept up to date; opt.onChange is called when that changes.
  */
  function runAction(action, payload, opt) {
    opt = opt || {};
    return new Promise(function (resolve, reject) {
      var job = { action: action, payload: payload || {}, opt: opt, resolve: resolve, reject: reject, settled: false };
      var signal = opt.signal;
      if (signal && signal.aborted) { reject(new AppError('cancelled', 'Cancelled.')); return; }
      var lane = laneOf(action);
      if (lane && lane.refuse && (lane.active || lane.waiting.length > 0)) {
        reject(new AppError('busy', lane.busy, { dispatched: false }));
        return;
      }
      if (signal) {
        signal.addEventListener('abort', function () {
          var i = lane ? lane.waiting.indexOf(job) : -1;
          if (i >= 0) { lane.waiting.splice(i, 1); engineChanged(); }
          settleJob(job, false, new AppError('cancelled', 'Cancelled.'));
        }, { once: true });
      }
      if (lane && lane.active) { lane.waiting.push(job); markJob(job, true); }
      else startJob(job, false);
      engineChanged();
    });
  }
  function dispatchAndWait(action, payload, requestId) {
    requestId = requestId || newRequestId();
    var body = { ref: branch(), inputs: { request_id: requestId, action: action, payload: JSON.stringify(payload || {}) } };
    var path = repoPath() + '/actions/workflows/' + WORKFLOW + '/dispatches';
    return gh(path, { method: 'POST', raw: false, body: body }).then(function (res) {
      if (!res.ok) { var e = httpError(res, 'dispatch'); e.dispatched = false; throw e; }
    }, function (e) {
      e.dispatched = e.kind === 'setup' ? false : 'maybe';
      throw e;
    }).then(function () {
      var started = Date.now();
      function loop() {
        return sleep(POLL_MS).then(function () {
          return readResult(requestId).then(function (data) { return data; }, function (e) {
            /* A dropped connection or a GitHub hiccup while waiting is not fatal: keep waiting until the time is up. */
            if (e.kind === 'network' || e.kind === 'github') return null;
            e.dispatched = true;
            throw e;
          });
        }).then(function (data) {
          if (data) return checkResult(data);
          if (Date.now() - started >= POLL_MAX_MS) {
            throw new AppError('timeout', 'The engine is taking longer than four minutes. It may still finish. Try again in a little while.', { dispatched: true });
          }
          return loop();
        });
      }
      return loop();
    });
  }


  /* ----- demo answers: each module registers how the demo engine answers its own actions ----- */
  /*
    MD.demo.answer(action, fn, { delay }) : in demo mode, runAction(action, payload) waits `delay` ms (default 2000)
    and then calls fn(payload). fn returns the result fields (merged over the common ones: request_id, action,
    status 'ok', error '', finished_at), or { status: 'error', error: 'One plain sentence.' } for an error result,
    or a Promise of either. A thrown AppError is passed on as it is.
  */
  var demoAnswers = {};
  MD.demo = {
    answer: function (action, fn, opts) {
      if (typeof fn !== 'function') throw new Error('MD.demo.answer needs a function');
      demoAnswers[action] = { fn: fn, delay: opts && typeof opts.delay === 'number' ? opts.delay : 2000 };
    },
    has: function (action) { return Object.prototype.hasOwnProperty.call(demoAnswers, action); },
    /* The registered answer function (tests wrap it to count calls or to make it fail, then put it back). */
    get: function (action) { return Object.prototype.hasOwnProperty.call(demoAnswers, action) ? demoAnswers[action].fn : null; },
    delay: function (action) { return Object.prototype.hasOwnProperty.call(demoAnswers, action) ? demoAnswers[action].delay : 2000; }
  };

  MD.engine = {
    /* run(action, payload, { signal, op, onChange, requestId }) -> Promise of the result (status 'ok'), or an AppError */
    run: runAction,
    busy: laneBusy,
    oneAtATime: oneAtATime,
    onChange: onEngineChange,
    readResult: readResult,
    newRequestId: newRequestId,
    AppError: AppError,
    asAppError: asAppError,
    POLL_MS: POLL_MS,
    POLL_MAX_MS: POLL_MAX_MS
  };
  MD.github = { fetchRepoJson: fetchRepoJson, fetchBrief: fetchBrief, fetchCalendar: fetchCalendar, branch: branch };
