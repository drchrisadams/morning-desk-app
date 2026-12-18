  /* ---------------------------- state ---------------------------- */
  var state = {
    settings: store.get('settings') || null,
    brief: null,
    briefStatus: 'idle',
    briefError: null,
    refreshing: false,
    rebuild: null,
    acct: 'all',
    cal: 'all',
    tab: 'today',
    convKey: null,
    search: { query: '', account_key: 'all', status: 'idle', results: [], notices: [], error: null, op: null, ranQuery: '' },
    status: { op: null, engine: null, error: null },
    settingsMsg: null,
    testing: false,
    /* 1.2 (src/README.md "State"): out/calendar.json and the owner's calendar choices */
    calendar: null,
    calendarStatus: 'idle',
    calendarError: null,
    calendarRange: null,
    calendarPrefs: null,
    prefsSave: { pending: 0, saving: false, error: null }
  };
  var convs = new Map();
  var sendsInFlight = new Set();
  var listScroll = 0;
  var convDepth = 0;

  function configured() {
    var s = state.settings;
    return DEMO || !!(s && s.owner && s.repo && s.token);
  }


  MD.state = state;
  MD.configured = configured;
