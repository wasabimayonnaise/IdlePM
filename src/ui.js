// Idle PM - browser rendering and input. All game rules live in engine.js / scoring.js.
(function () {
  'use strict';
  const PM = window.IdlePM;
  const E = PM.engine;
  const ACH = PM.achievements; // the achievements (27.0)
  const PMS = PM.pms, PA = PM.pmart; // the ten PMs (26.0) and their portraits
  const FB = PM.feedback, FX = PM.specialfx, RW = PM.rework;
  // The abilities' effects (src/abilityfx.js). Made first, so its press handlers come before every other one of the page: while
  // an effect plays the week stands still (engine standStill) and no press reaches anything.
  const ABX = PM.abilityfx.create({ robot: function (n) { return PM.robots.svg('construction', PM.robots.look('Job-' + (100 + n * 7), n % 3 ? 100 : 900, null, 250), false); },
    sparks: function (x, y, n, c, far) { FXS.sparks(x, y, n, c, far); }, shake: function (p) { FXS.shake(isPhone() ? p * 0.6 : p); }, flash: function (c, a) { FXS.flash(c, a); },
    start: function (ms) { if (state) E.standStill(state, ms, Date.now()); }, over: function () { if (state) { E.goOn(state, Date.now()); render(); } } });
  const SH = PM.sheet;
  const SV = PM.save;
  const ST = PM.stats, H = PM.history, SU = PM.statsui, PJ = PM.projects, REC = PM.record;

  // ---------- address-bar options ----------
  // ?seed=N picks the master seed (like typing it in New Project). The test options below also change the rules, so a run
  // that uses them is recorded as "custom settings".
  const params = new URLSearchParams(location.search);
  const url = { seeds: {}, custom: [], warnings: [] };
  if (params.get('week')) { url.weekSeconds = Math.max(1, Number(params.get('week'))); url.custom.push('week=' + url.weekSeconds); }
  if (params.get('issueChance')) { url.issueChance = Math.min(1, Math.max(0, Number(params.get('issueChance')))); url.custom.push('issueChance=' + url.issueChance); }
  // ?pool=<group> (ce, design, permitting, construction, activation, fc): a test option for hand-testing new cards; every
  // draft, the opening draft too, deals only that group's cards (engine testPool). Recorded as a custom setting.
  if (params.get('pool')) {
    const g = params.get('pool');
    if (['ce', 'design', 'permitting', 'construction', 'activation', 'fc'].indexOf(g) >= 0) { url.pool = g; url.custom.push('pool=' + g); }
    else url.warnings.push('Ignored ?pool=' + g + ': use ce, design, permitting, construction, activation or fc.');
  }
  // ?offer=<card>,<card>,... : a test option for hand-testing chosen cards; they are dealt first in every draft (the
  // opening draft too, if they are Opening cards) unless held (engine testOffers). A card is named by its id or its name
  // with hyphens (rubber-stamp; the list is in tests/browser/README.md). Recorded as a custom setting.
  if (params.get('offer')) {
    const named = E.offerIds(PM.config.cardFamilies, params.get('offer').split(','));
    if (named.ids.length) { url.offer = named.ids; url.custom.push('offer=' + named.ids.join(',')); }
    if (named.unknown.length) url.warnings.push('Ignored ?offer= card' + (named.unknown.length === 1 ? ' ' : 's ') + named.unknown.join(', ') + ': not a card (use its name with hyphens, e.g. rubber-stamp).');
  }
  // ?issue=<issue>,<issue>,... (Build 18): a test option for hand-testing chosen issues; each week's issue plan is the next
  // one listed (once its milestone has a Job, or Jobs due to arrive), early in the week (10%), whatever the month, the
  // repeat rules or the weekly chance; then issues come as usual (engine testIssue). An issue is named by its id or its
  // title with hyphens (locate-miss; the ids are in tests/browser/README.md). Recorded as a custom setting.
  if (params.get('issue')) {
    const named = E.issueIds(PM.config.issues.templates, params.get('issue').split(','));
    if (named.ids.length) { url.issue = named.ids; url.custom.push('issue=' + named.ids.join(',')); }
    if (named.unknown.length) url.warnings.push('Ignored ?issue= ' + named.unknown.join(', ') + ': not an issue (use its id, e.g. cons-locate-miss).');
  }
  // ?special=escalation|golden|rework (Build 19): a test option; one of that kind starts as soon as it can (engine
  // testSpecial). ?special=0 switches all Special Jobs off. Recorded as a custom setting.
  if (params.get('special')) {
    const v = params.get('special');
    if (['0', 'escalation', 'golden', 'rework'].indexOf(v) >= 0) { url.special = v; url.custom.push('special=' + v); }
    else url.warnings.push('Ignored ?special=' + v + ': use escalation, golden, rework or 0.');
  }
  const urlSeed = function (name, apply) {
    const raw = params.get(name);
    if (!raw) return;
    const p = SV.parseSeed(raw);
    if (p.ok && p.seed !== null) apply(p.seed); else url.warnings.push('Ignored ?' + name + '=' + raw + ': ' + p.reason);
  };
  urlSeed('seed', function (n) { url.seed = n; });
  ['arrivals', 'issues', 'draft', 'opening'].forEach(function (k) {
    urlSeed(k + 'Seed', function (n) { url.seeds[k] = n; url.custom.push(k + 'Seed=' + n); });
  });

  // A new run: the master seed derives every random stream exactly as ?seed=N does; per-stream options still override.
  // length: the Project's (projects.js); it changes nothing in the engine. pm: its PM's id, or null (pms.js).
  function createRun(seed, seedSource, length, pm) {
    const config = JSON.parse(JSON.stringify(PM.config));
    if (url.issueChance !== undefined) config.issues.chance = url.issueChance;
    if (url.pool) config.testPool = url.pool;
    if (url.offer) config.testOffer = url.offer.slice();
    if (url.issue) config.testIssue = url.issue.slice();
    if (url.special === '0') config.special.on = false; else if (url.special) config.testSpecial = url.special;
    const opts = { seed: seed, seeds: Object.assign({}, url.seeds) };
    if (url.weekSeconds) opts.weekSeconds = url.weekSeconds;
    if (pm) opts.pm = pm;
    return { state: E.newRun(config, opts), run: { id: 'run-' + Date.now().toString(36) + '-' + SV.randomSeed().toString(36), build: SV.BUILD, seed: seed,
      seedSource: seedSource, custom: url.custom.length > 0, customOptions: url.custom.slice(), startedAt: new Date().toISOString(), length: length || 0, pm: pm || null } };
  }

  let state = null; // the live run (null on the start screen)
  let run = null;   // run identity saved beside it: seed, seed source, custom settings

  const $ = function (id) { return document.getElementById(id); };
  // An end reward's level (Build 16; 0 when not owned): the tree's ten draft, token and perk ends.
  const endLv = function (type) { return state ? PM.tree.endLevel(state, type) : 0; };
  let message = '';
  let lastClockFit = ''; // the phone clock block's last fitted wording and width (fitClockLines)
  let replaceOffer = null;
  // Construction Manager (Build 16): the draft offer whose Reserve asked "Replace your reserved card?" (view state only).
  let reserveAsk = null;
  let upgradeView = false;
  let upgradeSel = null;
  let lastNoticeId = null;
  let recapHidden = false;
  let reportMinimized = false;
  let lastBoard = '';
  let lastOverlayKey = '';
  // The issue result (release 13.1; Build 14.0: no automatic close): once Safe or Risky is confirmed (the roll and its effects
  // happen as before), the issue popup shows the outcome, with a stamp on the chosen card, while the board stays paused,
  // until the player presses Continue (it has focus, so Enter, Space or Escape close it too).
  // { id, record (state.lastIssueResult), token (the pause, statsui openPause), ready (input may close it now) }
  let issueHold = null;
  // Phone layout (design/phone.md): the board shows one stage column at a time, picked with the stage tabs or a sideways
  // swipe; the perk hand opens as a bottom sheet; popups use the phone frame. When it applies (600px or less, or an upright
  // touch screen up to 760px) is defined once in viewport.js (PHONE_QUERY), which styles.css's phone block matches; this
  // query only tells the code which layout is showing.
  const phoneMQ = PM.viewport.phoneMQ;
  const isPhone = function () { return phoneMQ.matches; };
  let phoneStage = 'ce';    // the open stage column on a phone (view state only)
  let perkSheet = false;    // the phone perk hand is open (it never pauses the week)
  let perkSel = null;       // the card whose details the perk hand shows ('slot:familyId')
  let notesOpen = false;    // the phone's one-line General notes, expanded

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function fmt(n) { return Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 }); }
  function stageName(id) { return state.config.stages.find(function (s) { return s.id === id; }).name; }
  // ---------- HUD and dock (static skeletons; text updated in place) ----------
  const icon = FB.icon;
  // Every speed icon uses the same 23 x 16 box with its 1 to 4 triangles centred in it, so all four draw at one size.
  function speedIcon(i) { // three arrows, one, two or three of them filled (the Special Jobs mockup's button)
    return '<svg viewBox="0 0 34 13" aria-hidden="true">' + [0, 1, 2].map(function (n) {
      return '<path d="M' + (1.5 + n * 11) + ' 1l8 5.5l-8 5.5z"' + (n <= i ? ' class="on"' : '') + '/>'; }).join('') + '</svg>';
  }
  // Top-left: the clock ring (seconds left in the week) with the month and week. Top-center: the score panel.
  // Top-right: the Bonus counter (the bonus passings bank), then Tech tree, Stats and Menu. On a phone the Tech tree button
  // does not fit the top row: the Bonus counter (in the score panel) opens the tree there. Crystals are not shown yet.
  // Panels sit on the drafted sheet as square frames (SH.frame, hashed from the panel's name, so the strokes never move).
  // Note balloons (.pin) are filled in by renderNotes().
  const balloonPin = function (kind) { return '<span class="pin balloon n-' + kind + '" id="b-' + kind + '" data-test="note-balloon" data-note="' + kind + '" aria-hidden="true" hidden></span>'; };
  $('hud').innerHTML =
    '<div class="hud-left"><div class="clock-hud framed">' + SH.frame('clock', { cut: true }) + '<div class="ring" id="h-ring"><svg viewBox="0 0 64 64" aria-hidden="true"><circle class="track" cx="32" cy="32" r="27" fill="none" stroke-width="8"/>' +
    '<circle class="fill" id="h-ring-fill" cx="32" cy="32" r="27" fill="none" stroke-width="8" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0"/></svg>' +
    '<div class="ring-center" id="h-time"></div></div>' +
    '<div><div id="h-week" data-test="hud-week"><span class="month" id="h-month"></span><span class="sr-only"> - </span><span class="hud-data" id="h-weekline"></span></div>' +
    '<div id="h-day" data-test="hud-clock"></div></div></div></div>' +
    // Score panel: this month's raw passings (the gold total) against the month's base goal, and the bonus passings earned
    // this month beside it (they never count towards a goal). The head names the year and its goal.
    '<div class="score framed" id="h-score">' + SH.frame('score', { cut: true }) + balloonPin('goal') + '<div class="score-head"><span class="label" id="h-target-label" data-test="score-year"></span>' +
    '<span class="label"><span class="sh-part">Goal <span id="h-target"></span></span><span class="yr-goal"><span class="sh-dot"> · </span><span class="sh-part">Year <span id="h-year-goal" data-test="year-goal"></span></span></span></span></div>' +
    '<div class="score-row"><div class="score-chip total"><b id="h-raw" data-test="score-raw"></b><span class="label">Raw passings</span></div>' +
    '<div class="score-chip bonus"><b id="h-bonus" data-test="score-bonus"></b><span class="label">Bonus this month</span></div></div>' +
    '<div class="goalbar" id="h-goalbar" data-test="goal-bar" tabindex="0" role="progressbar" aria-valuemin="0" aria-describedby="perk-tip"><span id="h-bar"></span></div></div>' +
    '<div class="hud-right"><section class="notes framed" id="notes" data-test="general-notes" aria-labelledby="notes-title" hidden>' + SH.frame('notes', { cut: true }) +
    '<h2 class="label" id="notes-title"><span class="wide-only">General </span>notes</h2><ol id="notes-list"></ol>' +
    // Phone: the notes are one line (the first note and the other balloons); this button expands them.
    '<button type="button" class="notes-toggle" id="notes-toggle" data-test="notes-toggle" aria-expanded="false" aria-controls="notes-list" aria-label="Show all general notes">' +
    '<svg viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5l5 5 5-5"/></svg></button></section><div class="hud-buttons">' +
    '<div class="counter bonus-counter" id="h-bank-box" data-test="bonus-counter" tabindex="0" aria-describedby="perk-tip" data-tip-title="Bonus passings" data-tip="">' +
    '<span class="label">Bonus</span><b id="h-bank" data-test="bonus-bank"></b></div><button id="h-tree" class="ghost" data-test="tree-button" aria-haspopup="dialog">Tech tree</button>' +
    '<button id="h-menu" class="ghost" data-test="menu-button" aria-haspopup="dialog">Menu</button></div><div id="h-msg" data-test="hud-message" role="status"></div></div>';
  // Bottom-right dock (since the 14.0 finish, on every layout): one Play/Pause toggle, one speed button that cycles through
  // the speeds (slow, medium, fast: one, two or three arrows; never a multiplier, Build 19) and the phase button. On a phone also the Perks button
  // (opens the perk hand).
  // Build 14: the ability buttons (left of Pause on a desktop, a row above the dock on a phone), the ability log line and
  // its announcement.
  $('dock').innerHTML = SH.frame('dock', { cut: true }) + balloonPin('report') + '<div id="ab-log" class="ab-log" data-test="ability-log" hidden></div>' +
    '<p id="ab-live" class="sr-only" role="status" data-test="ability-live"></p>' +
    '<div id="h-abil" class="abil" role="group" aria-label="Abilities (keys 1, 2 and 3)" data-test="ability-dock" hidden></div><span class="abil-div" aria-hidden="true"></span>' +
    '<button id="h-pause" data-test="pause"></button>' +
    '<button id="h-speed-cycle" data-test="speed-cycle" aria-describedby="perk-tip" data-tip-title="" data-tip=""></button>' +
    '<button id="h-perks" data-test="perks-button" aria-controls="perks" aria-expanded="false"></button>' +
    '<button id="h-action" data-test="main-action"></button>';
  placeBankBox(); // the phone keeps the Bonus counter in the score panel
  // The PM's portrait (26.0; only in a Project with one): beside the clock, on a phone beside the raw passings. Its own box, so
  // nothing gives way to it; placePm finds its place. The meter beside it is Jules' streak.
  const PM_CLOCK_WIDTH = 1300; // the longest month's clock, the portrait and the meter fit beside the score panel from here on
  const pmBox = document.createElement('div');
  pmBox.id = 'h-pm'; pmBox.className = 'hud-pm'; pmBox.hidden = true;
  pmBox.innerHTML = '<button type="button" class="hud-pm-btn framed" id="h-pm-btn" data-test="pm-portrait" aria-haspopup="dialog">' + SH.frame('hud-pm', { cut: true }) + '<span id="h-pm-pic"></span><span class="pm-tag" id="h-pm-tag" data-test="pm-tag" aria-hidden="true" hidden></span></button>' +
    '<span class="pm-meter" id="h-pm-meter" data-test="pm-meter" aria-hidden="true" hidden><i></i></span>';
  // Beside the clock; where the window is too narrow for that (and on every phone), first in the row of the raw passings.
  function placePm() {
    const beside = window.innerWidth >= PM_CLOCK_WIDTH && !isPhone();
    const home = beside ? document.querySelector('#hud .hud-left') : document.querySelector('#h-score .score-row');
    if (pmBox.parentNode === home) return;
    if (beside) home.appendChild(pmBox); else home.insertBefore(pmBox, home.firstChild);
    pmBox.classList.toggle('in-score', !beside);
  }
  placePm();
  $('h-pm-btn').addEventListener('click', function () { if (state && state.pm && !passive) openInfo({ mode: 'pm' }); });
  // Title block: Project, Sheet (month · week), Scale (speed) and Build with the revision triangle. aria-hidden: it repeats
  // what the HUD, the dock and the Menu already say.
  $('titleblock').innerHTML = SH.frame('titleblock', { pencil: true, cut: true }) +
    '<div class="tb wide"><span class="tb-k">Project</span><span class="tb-v">IDLE PM</span></div>' +
    '<div class="tb sep"><span class="tb-k">Sheet</span><span class="tb-v" id="tb-sheet" data-test="title-sheet"></span></div>' +
    '<div class="tb sep"><span class="tb-k">Scale</span><span class="tb-v" id="tb-scale" data-test="title-scale"></span></div>' +
    '<div class="tb"><span class="tb-k">Build</span><span class="tb-v" data-test="title-build"><svg viewBox="0 0 14 12"><path d="M7 1 L13 11 H1 Z" fill="none" stroke="var(--warn)" stroke-width="1.2"/></svg>' +
    esc(SV.BUILD) + '</span></div>';

  // Menu: a popup (the shared frame) with Year results and the testing panels (run, autosave and backup; stage settings
  // and seeds) as tabs. Like Stats, opening it pauses a running week and closing it resumes.
  $('h-menu').addEventListener('click', function () { if (state && !passive) openInfo({ mode: 'menu', tab: 'year' }); });

  $('h-action').addEventListener('click', function () {
    if (!state) return;
    message = '';
    if (state.phase === 'recap') recapHidden = false;
    else if (hasReport()) reportMinimized = false;
    else if (state.phase === 'ready') E.startWeek(state, Date.now());
    render();
  });
  // One speed button; each click or tap moves to the next speed (slow, medium, fast, slow).
  $('h-speed-cycle').addEventListener('click', function () {
    if (!state) return;
    const list = state.config.timeSpeeds;
    E.setTimeSpeed(state, list[(E.speedIndex(state) + 1) % list.length], Date.now());
    render();
  });
  $('h-perks').addEventListener('click', function () {
    if (!state) return;
    setPerkSheet(!perkSheet);
  });
  $('notes-toggle').addEventListener('click', function () {
    notesOpen = !notesOpen;
    $('notes').toggleAttribute('data-open', notesOpen);
    this.setAttribute('aria-expanded', String(notesOpen));
    this.setAttribute('aria-label', notesOpen ? 'Show one line of general notes' : 'Show all general notes');
    render();
  });
  $('h-tree').addEventListener('click', function () { treeAction('tree'); });
  // The Bonus counter opens the tech tree too (on a phone it is the way in): a click, or Enter / Space when focused.
  $('h-bank-box').addEventListener('click', function () { treeAction('tree'); });
  $('h-bank-box').addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (!ev.repeat) treeAction('tree'); } });
  function hasReport() { return !!state && (state.phase === 'draft' || (state.phase === 'ready' && state.settlements.length > 0)); }
  $('h-pause').addEventListener('click', function () {
    if (!state) return;
    const pausing = !state.paused;
    const r = pausing ? E.pause(state, Date.now()) : E.resume(state, Date.now());
    if (r.ok && pausing) ST.onPause(state); // manual pauses only (Pause button, Pause to reorder)
    message = r.ok ? '' : r.reason;
    render();
  });

  // ---------- the PM on the board (26.0) ----------
  // The portrait shows "go" when an ability is fired and as a Monday of Dana's card starts (after a month's result, if one shows), "win" for a month met or an Escalation beaten, "lose" for a month missed, and
  // is calm otherwise. A pose holds for its time on a board the player can see: under a popup it waits.
  const POSE_MS = { go: 1500, win: 2600, lose: 2600 };
  let pmPose = 'calm', pmPoseLeft = 0, pmPoseAt = 0, pmMonths = null, pmShown = '', pmWeek = '', pmMonday = false;
  function pmReact(pose) { if (!state || !state.pm) return; pmPose = pose; pmPoseLeft = POSE_MS[pose]; pmPoseAt = Date.now(); renderPm(); }
  // What the signature card counts, in at most 7 letters on the portrait (26.1): Priya's next issue, Rosalind's Safe choices, Mina's
  // Jobs cleared today, Gordon's interest so far, Peg's free rerolls. '' for the others, and without the card.
  let pmTagged = null;
  function pmTag(pm) {
    if (!PMS.inHand(state)) return '';
    switch (pm.id) {
      case 'priya': { const p = E.pivot(state); return !p ? '' : p.stage ? STATION[p.stage] + ' ' + E.DAY_NAMES[p.day].slice(0, 3) : 'Clear'; }
      case 'rosalind': { const c = PMS.safeCount(state); return c.n + '/' + c.of; }
      case 'mina': { const c = E.clearedToday(state); return c.next ? '+' + c.next + '%' : c.n + ' today'; }
      case 'gordon': return '+' + E.interestNow(state).amount;
      case 'peg': return E.pegRerolls(state) + ' free';
      default: return '';
    }
  }
  function renderPm() {
    placePm();
    const pm = state.pm, now = Date.now(), closed = state.monthResults.length;
    const week = state.phase === 'running' ? state.year + ':' + state.week : '';
    if (!pmMonths || pmMonths.state !== state) { pmPose = 'calm'; pmPoseLeft = 0; pmWeek = week; pmMonday = false; }
    else if (closed > pmMonths.n) { pmMonths.n = closed; pmReact(state.monthResults[closed - 1].met ? 'win' : 'lose'); return; }
    pmMonths = { state: state, n: closed };
    if (pmBox.hidden !== !pm) { pmBox.hidden = !pm; $('hud').toggleAttribute('data-pm', !!pm); }
    if (!pm) return;
    if (pmPose !== 'calm') {
      if (overlayMode() === null && !document.hidden) pmPoseLeft -= Math.min(500, Math.max(0, now - pmPoseAt));
      pmPoseAt = now;
      if (pmPoseLeft <= 0) pmPose = 'calm';
    }
    if (week && week !== pmWeek) { pmWeek = week; pmMonday = pm.id === 'dana' && !!PMS.inHand(state); }
    if (pmMonday && state.simMs >= E.weekMs(state) / 5) pmMonday = false;
    if (pmMonday && pmPose === 'calm') { pmMonday = false; pmReact('go'); return; }
    if (pmShown !== pm.id) {
      pmShown = pm.id;
      $('h-pm-pic').innerHTML = PA.portrait(pm.id, pmPose);
      pmTagged = null;
    }
    const tag = pmTag(pm), say = E.signatureCounter(state, pm.id);
    if (pmTagged !== tag + '|' + say) {
      pmTagged = tag + '|' + say;
      $('h-pm-tag').textContent = tag; $('h-pm-tag').hidden = !tag;
      $('h-pm-btn').setAttribute('aria-label', PMS.get(pm.id).name + ', your PM: open the card' + (tag ? '. ' + say : ''));
    }
    const pic = $('h-pm-pic').firstChild;
    if (pic.dataset.mood !== pmPose) pic.dataset.mood = pmPose;
    const st = PMS.streak(state), bar = $('h-pm-meter');
    if (bar.hidden !== !st) bar.hidden = !st;
    if (st) {
      if (bar.dataset.pct !== String(st.pct)) bar.dataset.pct = st.pct;
      bar.toggleAttribute('data-full', st.pct >= st.max);
      bar.style.setProperty('--streak-n', st.alive ? Math.max(.04, st.pct / st.max).toFixed(3) : 0);
      bar.style.setProperty('--left', st.left.toFixed(2));
    }
  }

  let lastPauseKey = '';
  // Score count-up: a settled week's raw passings count from the old value to the new one over about a second, on the
  // visible board: it waits while the week report is open and plays when the report closes (Minimize or Start), once per
  // settlement. The raw total pulses as it starts, and the bonus chip pulses when its new value shows (second half).
  // Display only: the engine's numbers are already final. With reduced motion, on load, or when the month has rolled over
  // by the time the report closes, the current values show at once.
  let scoreShown = null, scoreAnim = null, scorePending = null;
  let bankShown = null; // the bank value last drawn, so the Bonus counter pulses only when it grows in the same game
  const bonusText = function (b) { return '+' + fmt(b); };
  function scoreWrite(v) {
    if ($('h-raw').textContent !== fmt(v.raw)) $('h-raw').textContent = fmt(v.raw);
    if ($('h-bonus').textContent !== bonusText(v.bonus)) $('h-bonus').textContent = bonusText(v.bonus);
  }
  function scoreCount(raw, bonus) {
    const n = state.settlements.length, month = E.monthView(state).index;
    const prev = scoreShown;
    scoreShown = { state: state, n: n, month: month, raw: raw, bonus: bonus };
    if (prev && prev.state === state && n > prev.n && raw > prev.raw && bonus >= prev.bonus && month === prev.month && !reducedMotion())
      scorePending = { from: scorePending ? scorePending.from : prev, n: n };
    if (scorePending && (scorePending.from.state !== state || scorePending.from.month !== month)) scorePending = null;
    if (scoreAnim) return;
    if (scorePending) {
      if (overlayMode()) { scoreWrite(scorePending.from); return; } // the report (or another popup) is still open
      const p = scorePending;
      scorePending = null;
      if (month === p.from.month && n === p.n) {
        scoreAnim = { from: p.from, to: scoreShown, t0: performance.now(), phase: 0 };
        $('h-raw').dataset.counting = '1';
        requestAnimationFrame(scoreStep);
        return;
      }
    }
    scoreWrite(scoreShown);
  }
  const SCORE_MS = 1000;
  function pulse(el) { el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); }
  function scoreStep(now) {
    const a = scoreAnim;
    if (!a) return;
    if (a.to.state !== state) { scoreAnim = null; delete $('h-raw').dataset.counting; return; }
    const k = Math.min(1, Math.max(0, (now - a.t0) / SCORE_MS));
    if (a.phase === 0) { a.phase = 1; pulse($('h-raw')); }
    if (a.phase === 1 && k >= 0.5) { a.phase = 2; $('h-bonus').textContent = bonusText(a.to.bonus); if (a.to.bonus !== a.from.bonus) pulse($('h-bonus')); }
    $('h-raw').textContent = fmt(Math.round(a.from.raw + (a.to.raw - a.from.raw) * k));
    if (k < 1) { requestAnimationFrame(scoreStep); return; }
    scoreAnim = null;
    delete $('h-raw').dataset.counting;
    scoreWrite(scoreShown);
  }
  function renderHud() {
    const cyc = $('h-speed-cycle'), si = Math.max(0, E.speedIndex(state)), cycKey = si + '/' + state.config.weekSeconds;
    if (cyc.dataset.speed !== cycKey) {
      const next = state.config.timeSpeeds[(si + 1) % state.config.timeSpeeds.length];
      cyc.dataset.speed = cycKey;
      cyc.innerHTML = speedIcon(si);
      cyc.setAttribute('aria-label', 'Speed: ' + E.speedName(state));
      cyc.dataset.tipTitle = 'Speed: ' + E.speedName(state);
      cyc.dataset.tip = 'A week lasts ' + E.weekRealSeconds(state) + ' seconds at this speed.|Click for ' + E.speedName(state, next) + ': ' + E.weekRealSeconds(state, next) + ' seconds.';
    }
    cyc.disabled = !!state.issue || !['ready','running'].includes(state.phase);
    const perksHtml = 'Perks<span class="pk-n">' + state.equipped.length + '/' + state.config.maxPermanentPerks + '</span>';
    if ($('h-perks').innerHTML !== perksHtml) $('h-perks').innerHTML = perksHtml;
    const c = E.clockView(state);
    const m = E.monthView(state);
    const notStarted = state.phase === 'ready' || state.phase === 'opening';
    const day = notStarted ? 'Mon 08:00 · not started' : String(c.day).replace(/^([A-Za-z]{3})[A-Za-z]*/, '$1');
    const tag = state.paused ? 'PAUSED' : state.issue ? 'ISSUE' : '';
    if (!isPhone()) {
      $('h-month').textContent = m.name; $('h-month').removeAttribute('title');
      const weekline = 'Week ' + m.weekOfMonth + ' of ' + m.weeksInMonth;
      if ($('h-weekline').textContent !== weekline) $('h-weekline').textContent = weekline;
      $('h-day').innerHTML = esc(day) + (tag ? ' <span class="paused-tag">' + tag + '</span>' : ''); $('h-day').removeAttribute('title');
      lastClockFit = '';
    } else fitClockLines(m, day, tag, notStarted);
    // Ring: the share of the week still to run; seconds left (real time at this speed) in the middle, ❚❚ while paused.
    const ring = $('h-ring');
    ring.classList.toggle('paused', !!state.paused);
    ring.classList.toggle('issue', !!state.issue && !state.paused);
    $('h-ring-fill').setAttribute('stroke-dashoffset', (c.fraction * 100).toFixed(2));
    const secs = Math.ceil(c.remainingMs / (1000 * state.timeSpeed) - 1e-6) + 's';
    const center = state.paused ? icon('pause') + '<span class="sr-only">Paused, ' + secs + ' left</span>' : esc(secs);
    if ($('h-time').innerHTML !== center) $('h-time').innerHTML = center;
    // Score panel: this month's raw passings against the month's base goal, the bonus passings earned this month, and the
    // year with its goal. Bonus passings go to the bank (the Bonus counter) and never count towards a goal.
    const raw = state.totals.rawPassings, bonus = state.totals.bonusPassings, year = E.fiscalYearView(state);
    const yearLabel = 'Year ' + year.year + ' · ' + m.name;
    if ($('h-target-label').textContent !== yearLabel) $('h-target-label').innerHTML = '<span class="sh-part">Year ' + year.year + '</span><span class="sh-dot"> · </span><span class="sh-part">' + esc(m.name) + '</span>';
    $('h-target').textContent = fmt(m.target);
    $('h-year-goal').textContent = fmt(year.target);
    fitScoreHead();
    scoreCount(raw, bonus);
    const pct = m.target > 0 ? Math.min(100, 100 * raw / m.target) : 0;
    $('h-bar').style.width = pct.toFixed(1) + '%';
    const bar = $('h-goalbar');
    bar.setAttribute('aria-valuemax', String(m.target));
    bar.setAttribute('aria-valuenow', String(raw));
    bar.setAttribute('aria-label', m.name + ' raw passings ' + fmt(raw) + ' of ' + fmt(m.target) + ' base goal');
    bar.dataset.tipTitle = m.name + ': ' + fmt(raw) + ' / ' + fmt(m.target) + ' raw passings (' + Math.floor(pct) + '%)';
    bar.dataset.tip = 'Year ' + year.year + ' goal: ' + fmt(year.target) + ' raw passings; ' + fmt(year.raw) + ' so far.|' +
      rawPlan(m, false).replace(/<[^>]+>/g, '') + '|A month is met when its raw passings reach the base goal. Raw passings over it are paid into the bonus bank at month close. ' +
      'Bonus passings this month: ' + fmt(bonus) + ' (they never count towards a goal).';
    const bank = fmt(state.bonusBank);
    if ($('h-bank').textContent !== bank) {
      const grew = bankShown && bankShown.state === state && state.bonusBank > bankShown.value;
      $('h-bank').textContent = bank;
      if (grew && !reducedMotion()) pulse($('h-bank-box'));
    }
    bankShown = { state: state, value: state.bonusBank };
    const bankTip = 'Banked: ' + bank + '. Earned from sign-off and Fiscal Close cards, the tech tree, month-end payouts (raw passings over the month\'s base goal, 1:1) and the quarterly budget (3% of each quarter\'s raw passings).|' +
      'Spend it in the tech tree at each quarter close (click to open the tree). The bank carries over to the next year. Bonus passings never count towards a goal.';
    if ($('h-bank-box').dataset.tip !== bankTip) $('h-bank-box').dataset.tip = bankTip;
    // The Tech tree button is lit while buying is open (a quarter close); otherwise the tree opens view-only.
    const tw = E.treeWindow(state), treeBtn = $('h-tree');
    if (treeBtn.classList.contains('tt-open') !== tw.open) {
      treeBtn.classList.toggle('tt-open', tw.open);
      treeBtn.setAttribute('aria-label', tw.open ? 'Tech tree: open to buy at this quarter close' : 'Tech tree (view only until the next quarter close)');
    }
    if ($('h-msg').textContent !== message) { $('h-msg').textContent = message; if (message) stripAt.msg = Date.now(); }
    const pause = $('h-pause');
    const pauseKey = state.paused ? 'resume' : 'pause';
    if (pauseKey !== lastPauseKey) {
      pause.textContent = state.paused ? 'Play' : 'Pause';
      lastPauseKey = pauseKey;
    }
    pause.disabled = state.phase !== 'running' || !!state.issue;
    const btn = $('h-action');
    const labels = { opening: 'Pick a starting perk', ready: 'Start ' + m.name + ' Week ' + m.weekOfMonth, running: 'Week running…', friday: 'Closing week',
      draft: 'Draft open', recap: state.runComplete ? 'Show year recap' : 'Show ' + m.name + ' recap' };
    const label = hasReport() ? 'Open week report' : labels[state.phase];
    if (!isPhone()) {
      // Desktop: the full label, or (when the bottom row is tight, fitDock's last step) a short one with the full one as its title.
      const shortL = hasReport() ? 'Week report' : { opening: 'Pick a perk', ready: 'Start week', running: 'Running…', friday: 'Closing', draft: 'Draft',
        recap: state.runComplete ? 'Year recap' : 'Recap' }[state.phase];
      btn.dataset.long = label; btn.dataset.short = shortL || label;
      const show = dockShort ? shortL : label;
      if (btn.textContent !== show) btn.textContent = show;
      if (dockShort) btn.title = label; else btn.removeAttribute('title');
      btn.dataset.fit = '';
    }
    else {
      // Phone: the main button is a third of the dock; on the narrowest screens the month is shortened, then the words.
      const mon = m.name.slice(0, 3), short = { ready: ['Start ' + mon + ' Week ' + m.weekOfMonth, 'Start ' + mon + ' Wk ' + m.weekOfMonth, 'Start week'],
        recap: state.runComplete ? ['Year recap'] : ['Show ' + mon + ' recap', 'Recap'], opening: ['Pick a perk'], running: ['Running…'], friday: ['Closing'], draft: ['Draft'] };
      const opts = [label].concat(hasReport() ? ['Week report'] : short[state.phase] || []);
      const key = opts.join('|') + '|' + window.innerWidth;
      if (btn.dataset.fit !== key) { btn.dataset.fit = key; fitWording(btn, opts.map(esc), label); }
    }
    btn.disabled = !(hasReport() || state.phase === 'ready' || (state.phase === 'recap' && recapHidden));
    btn.classList.toggle('cue', hasReport() && reportMinimized);
    // Title block: Sheet = month · week of month, Scale = 1:1 (it showed the speed until Build 19). It sits left of the dock and steps aside
    // (hidden) when the perk hand reaches it.
    const sheetText = m.name.slice(0, 3).toUpperCase() + '·' + m.weekOfMonth, scaleText = '1:1';
    if ($('tb-sheet').textContent !== sheetText) $('tb-sheet').textContent = sheetText;
    if ($('tb-scale').textContent !== scaleText) $('tb-scale').textContent = scaleText;
  }

  // Bottom row fit (14.0 finish): on a desktop the perk hand (left) and the dock (right) share one row and never overlap.
  // When the row is tight they give way in this order, only as far as needed: the ability buttons drop their state line
  // (name, dot and key number; the state moves into the hover text: dock data-fit~="abil"); the perk cards overlap more,
  // like a fanned hand (#perks data-fan, --fan = the overlap; a hovered or focused card lifts); the phase button takes a short
  // label (data-fit~="short"); on the narrowest windows the ability buttons narrow and the fan tightens ("tight"). Measured again only when the window, the hand or the dock's contents change. The title block
  // sits between them when there is room, else it steps aside.
  const DOCK_GAP = 12, FAN_MAX = 56;
  let dockFitKey = '', dockShort = false;
  function handBox() {
    let right = 0, top = Infinity;
    $('perks').querySelectorAll('.chip, .hand-info').forEach(function (e) { const r = e.getBoundingClientRect(); if (r.width) { right = Math.max(right, r.right); top = Math.min(top, r.top); } });
    return { right: right, top: top };
  }
  function fitDock() {
    const dock = $('dock'), tb = $('titleblock'), perks = $('perks'), btn = $('h-action');
    const fixed = !isPhone() && getComputedStyle(perks).position === 'fixed';
    const chips = perks.querySelectorAll('.hand .chip');
    const key = [fixed, window.innerWidth, window.innerHeight, chips.length, perks.querySelectorAll('.hand').length, btn.dataset.long || '', $('h-abil').hidden,
      Array.prototype.map.call($('h-abil').querySelectorAll('.abtn-n'), function (e) { return e.textContent; }).join()].join('|');
    if (key !== dockFitKey) {
      dockFitKey = key;
      const fits = [];
      const setFit = function () { if (fits.length) dock.dataset.fit = fits.join(' '); else delete dock.dataset.fit; };
      dockShort = false; setFit(); perks.removeAttribute('data-fan'); perks.style.removeProperty('--fan');
      if (btn.dataset.long && btn.textContent !== btn.dataset.long) { btn.textContent = btn.dataset.long; btn.removeAttribute('title'); }
      if (fixed) {
        const over = function () { return handBox().right + DOCK_GAP - dock.getBoundingClientRect().left; };
        if (over() > 0) { fits.push('abil'); setFit(); }
        // The fan: the overlap each card needs so the hand's right edge clears the dock, up to FAN_MAX.
        const gaps = Math.max(1, chips.length - 1);
        let fanMax = FAN_MAX;
        const fan = function () {
          perks.removeAttribute('data-fan'); perks.style.removeProperty('--fan');
          const o = over();
          if (o <= 0) return true;
          perks.setAttribute('data-fan', '');
          let f = Math.ceil(o / gaps);
          for (let i = 0; i < 4; i++) { // the cards' rotation makes the gain per pixel a little uneven: step up until it clears
            perks.style.setProperty('--fan', Math.min(fanMax, f) + 'px');
            const left = over();
            if (left <= 0 || f >= fanMax) return left <= 0;
            f += Math.ceil(left / gaps);
          }
          return over() <= 0;
        };
        if (!fan()) {
          fits.push('short'); setFit(); dockShort = true;
          if (btn.dataset.short) { btn.textContent = btn.dataset.short; btn.title = btn.dataset.long; }
          // Last, only on the narrowest desktop windows: narrower ability buttons (long names end in "…"; the hover text has
          // them whole) and a tighter fan.
          if (!fan()) { fits.push('tight'); setFit(); fanMax = FAN_MAX + 8; fan(); }
        }
      }
    }
    const dockW = dock.offsetWidth + 'px';
    if ($('app').style.getPropertyValue('--dock-w') !== dockW) $('app').style.setProperty('--dock-w', dockW);
    if (getComputedStyle(tb).position === 'fixed') {
      const cramped = handBox().right + 12 > dock.getBoundingClientRect().left - 16 - tb.offsetWidth;
      if (cramped !== tb.hasAttribute('data-cramped')) tb.toggleAttribute('data-cramped', cramped);
    }
  }

  // ---------- general notes ----------
  // Live notes from the real game state (SH.notes: fixed order, numbered over the ones that apply). Each note's balloon also
  // sits beside what it refers to: the open issue's tile, the bottleneck's badge, the phase button, the score panel, the tokens.
  let notes = [], lastNotes = '';
  function noteNumber(kind) { const n = notes.find(function (x) { return x.kind === kind; }); return n ? n.n : 0; }
  function balloon(kind, pin) {
    const n = noteNumber(kind);
    return n ? '<span class="' + (pin ? 'pin ' : '') + 'balloon n-' + kind + '" data-test="note-balloon" data-note="' + kind + '" aria-hidden="true">' + n + '</span>' : '';
  }
  // Priya's Pivot Table on the sheet.
  function planNote() { const p = E.pivot(state); return p ? p.text : null; }
  function computeNotes(model) {
    const m = E.monthView(state);
    const iss = state.issue;
    const last = state.settlements[state.settlements.length - 1]; // the week report's week (the draft follows it)
    notes = SH.notes({
      issue: iss ? { jobId: iss.jobId, milestone: stageName(iss.stage), title: iss.title } : null,
      neck: model.neck ? { name: model.neck.st.name, queued: model.neck.order.length } : null,
      effects: E.issueWarnings(state),
      plan: planNote(),
      cards: E.cardWarnings(state),
      report: state.phase === 'draft' && last ? { label: state.config.months[Math.floor((last.week - 1) / state.config.weeksPerMonth)].name + ' week ' + ((last.week - 1) % state.config.weeksPerMonth + 1) } : null,
      goal: m.target > 0 && E.monthMet(state.totals.rawPassings, m.target) ? { month: m.name, raw: state.totals.rawPassings, target: m.target } : null,
      tokens: state.tokens >= E.maxTokens(state) ? { n: state.tokens, max: E.maxTokens(state) } : null
    });
  }
  function renderNotes() {
    const html = notes.map(function (x) {
      return '<li data-test="note" data-note="' + x.kind + '">' + '<span class="balloon n-' + x.kind + '" aria-hidden="true">' + x.n + '</span><span>' + esc(x.text) + '</span></li>';
    }).join('');
    if (html !== lastNotes) { $('notes-list').innerHTML = html; $('notes').hidden = !notes.length; lastNotes = html; }
    ['goal', 'report'].forEach(function (k) {
      const el = $('b-' + k), n = String(noteNumber(k) || '');
      if (el.textContent !== n) el.textContent = n;
      if (el.hidden !== !n) el.hidden = !n;
    });
  }

  // ---------- perks ----------
  // slot: 'permanent' | 'active' (one-shot this week) | 'next' (one-shot waiting) | 'used' (settled week `week`).
  // Chips are focusable and show the shared perk tooltip on hover or focus; empty slots are plain spans.
  function chip(card, cls, slot, week) {
    const d = E.describeCard(state, card);
    return '<span class="chip r-' + (d.rarity || 'F') + ' ' + (cls || '') + (slot === 'ready' ? ' rdy' : '') + '" tabindex="0" aria-describedby="perk-tip" data-perk="' + esc(card.familyId) +
      '" data-rarity="' + esc(card.rarity || '') + '" data-slot="' + (slot || 'permanent') + '"' + (week ? ' data-week="' + week + '"' : '') + '>' +
      (d.rarity ? '[' + d.rarity + '] ' : '[FC] ') + esc(d.name) + '</span>';
  }
  // Perk hand (bottom-left): permanent perks as fanned cards with dashed empty slots, the token pips, then smaller
  // cards for one-shots (this week, next week). Hovering or focusing a card shows its full card face (15.1).
  function handCard(card, slot, small) { return miniCard(card, { as: 'hand', slot: slot, small: small }); }
  // The mini perk card: the card face's proportion (13:17) at one small size, with only the tier letter, the rarity and the
  // name. Since 15.1 only the hands use it: the desktop board's perk hand and the phone's perk sheet (design-system.md,
  // "Perk cards"); everything else draws the full card face (cardFace). Hover, focus or a tap shows the full face. A
  // one-shot in the hand says This week or Next week instead of its rarity (17.0 step 7: in its rarity colour, not teal). A long name wraps
  // (hyphenated) at the same size as every other name: names never shrink to fit.
  // o: { as: 'hand' | 'sheet', slot, small, key, on (sheet) }
  // 17.0 step 5: a card in play whose effect switches on and off carries a small tag while it is in effect (E.cardStatus):
  // green ON, or a downside's orange word (Fax Machine JAMMED). It pulses once as it switches on (not with reduced motion):
  // the pulse class stays for TAG_PULSE_MS, so a redraw in between keeps it and the next one drops it.
  const TAG_PULSE_MS = 700, tagSeen = {};
  function cardTag(card, slot) {
    const key = card.familyId, now = Date.now();
    // A card seen before (waiting for its week, say) pulses when its tag first shows; one first seen on load does not.
    if (slot !== 'permanent' && slot !== 'active') { if (!tagSeen[key]) tagSeen[key] = { kind: null, at: 0 }; return ''; }
    const st = E.cardStatus(state, card);
    const was = tagSeen[key], kind = st ? st.kind + ':' + st.tag : null;
    if (!was || was.kind !== kind) tagSeen[key] = { kind: kind, at: now };
    if (!st) return '';
    const pulse = was !== undefined && now - tagSeen[key].at < TAG_PULSE_MS && !reducedMotion();
    return '<span class="ctag ctag-' + st.kind + (pulse ? ' pulse' : '') + '" data-test="card-tag" data-tag="' + st.kind + '" title="' +
      esc(st.kind === 'on' ? 'In effect now' : st.note) + '">' + esc(st.tag) + '</span>';
  }
  function miniCard(card, o) {
    const d = E.describeCard(state, card), letter = d.rarity || 'FC', slot = o.slot || 'permanent';
    const sign = d.category === 'signature'; // the PM's own card says so instead of its rarity: its letter shows the tier
    const label = o.small ? (slot === 'next' ? 'Next week' : slot === 'ready' ? 'Ready' : 'This week') : sign ? 'Signature' : d.rarity ? d.rarityName : 'Scoring';
    const cls = 'chip mcard r-' + (d.rarity || 'F') + (o.small ? ' small' : '') + (slot === 'ready' ? ' rdy' : '') + (sign ? ' sign' : '');
    const name = esc(sign ? 'Signature card, ' + d.rarityName + ': ' + d.name : label + ' perk: ' + d.name);
    const inner = SH.cardFrame(card.familyId + ':' + (card.rarity || 'F'), { mini: true }) + '<span class="mc-top" aria-hidden="true" data-test="mini-top"><span class="ix-l" data-test="mini-tier">' + letter + starMark(d, true) + '</span><span class="rar-label" data-test="mini-label">' + esc(label) + '</span></span>' +
      '<span class="perk-name" aria-hidden="true" data-test="mini-name">' + esc(FB.nameBreaks(d.name)) + '</span>' + cardTag(card, slot);
    if (o.as === 'sheet') return '<button type="button" class="' + cls + '" data-test="perk-card" data-perk-key="' + esc(o.key) + '" aria-pressed="' + !!o.on + '" aria-label="' + name + '">' + inner +
      '<span class="selt" aria-hidden="true">Selected</span></button>';
    return '<span class="' + cls + '" tabindex="0" role="img" aria-label="' + name + '"' + perkTipAttrs(card, slot) + '>' + inner + '</span>';
  }
  // An empty perk slot at the mini size, dashed (hidden-line convention).
  function miniHole(text) { return '<span class="chip mcard empty" aria-hidden="true">' + (text || '') + '</span>'; }
  // An empty perk slot at the card face's size (the Equipped grids).
  function faceHole(text) { return '<span class="pcard-hole" aria-hidden="true">' + esc(text || 'Empty') + '</span>'; }
  function pips(used, total, cls) {
    let html = '';
    for (let i = 0; i < total; i++) html += '<span class="pip' + (i < used ? '' : ' free') + (cls ? ' ' + cls : '') + '"></span>';
    return html;
  }
  let lastPerks = '';
  // Phone: the perk hand is a bottom sheet over the dimmed board (the week keeps running). The six slots as small playing
  // cards in a 3 x 2 grid (empty slots dashed), this week's one-shots, and a details box for the tapped card.
  function sheetCard(card, slot) {
    const key = slot + ':' + card.familyId;
    return miniCard(card, { as: 'sheet', slot: slot, key: key, on: perkSel === key });
  }
  function perkDetailHtml(key) {
    const i = key.indexOf(':'), slot = key.slice(0, i), fid = key.slice(i + 1);
    const res = state.cardReserve && state.cardReserve.card ? [state.cardReserve.card] : [];
    const card = (slot === 'permanent' ? state.equipped : slot === 'active' ? state.activeWeekCards : slot === 'reserved' ? res : slot === 'ready' ? state.readyCards : state.nextWeekCards).find(function (c) { return c.familyId === fid; });
    if (!card) return null;
    return cardFace(card, { as: 'static', hook: 'perk-detail-card', slot: slot });
  }
  // 17.0: the Stacking rules, in the player's words: the phone Perks sheet's box (one paragraph) and the desktop hand's
  // "Stacking rules" tip (one line each).
  const STACKING = ['Speed bonuses in a milestone add up.', 'Each card can be held once.',
    'Card boosts (Design Standards, Sheet Set Standards, Audit Proof, Champion) add up and never boost each other.',
    'Numbers round once, after all boosts.', 'Ready cards wait until used.', 'Counts show in a card\'s tooltip or details.'];
  function perkSheetHtml() {
    const max = state.config.maxPermanentPerks, maxTokens = E.maxTokens(state);
    let grid = '';
    for (let i = 0; i < max; i++) grid += state.equipped[i] ? sheetCard(state.equipped[i], 'permanent') : miniHole('open');
    const one = state.activeWeekCards.map(function (c) { return ['active', c]; }).concat(state.nextWeekCards.map(function (c) { return ['next', c]; }),
      (state.readyCards || []).map(function (c) { return ['ready', c]; }));
    if (perkSel && !perkDetailHtml(perkSel)) perkSel = null;
    const detail = perkSel ? perkDetailHtml(perkSel) : '<span class="pd-hint">Tap a card for its details.</span><span class="pd-eff">' + STACKING.join(' ') + '</span>';
    return '<div class="psheet framed" role="dialog" aria-modal="false" aria-labelledby="psheet-title" data-test="perk-sheet">' + SH.frame('perk-sheet', { pencil: true, cut: true }) +
      '<header class="ps-head"><div><span class="label">Week keeps running</span><h2 id="psheet-title">Equipped ' + state.equipped.length + ' / ' + max + '</h2></div>' +
      '<span class="label tokens" role="img" aria-label="Tokens ' + state.tokens + ' of ' + maxTokens + '">Tokens <span class="tk-pips">' + pips(state.tokens, maxTokens) + '</span></span></header>' +
      (endLv('reserve') ? '<div class="ps-reserve" data-test="reserve-sheet"><span class="label">Reserved · take it at any draft</span><div class="res-slot">' +
        (state.cardReserve.card ? sheetCard(state.cardReserve.card, 'reserved') + '<span class="cstamp res" aria-hidden="true">RESERVED</span>' : '<span class="chip mcard empty" aria-hidden="true">Reserve</span>') +
        '</div>' + (state.cardReserve.card ? '' : '<span class="meta">Empty: reserve a card at a draft.</span>') + '</div>' : '') +
      '<div class="ps-grid">' + grid + '</div>' +
      '<div class="ps-detail" data-test="perk-detail" aria-live="polite">' + detail + '</div>' +
      '<footer class="ps-foot"><div class="ps-one"><span class="label">This week</span>' + (one.length ? one.map(function (x) {
        const d = E.describeCard(state, x[1]), key = x[0] + ':' + x[1].familyId;
        return '<button type="button" class="ps-chip r-' + (d.rarity || 'F') + (x[0] === 'ready' ? ' rdy' : '') + '" data-test="perk-card" data-perk-key="' + esc(key) + '" aria-pressed="' + (perkSel === key) + '">' +
          esc(d.name) + (x[0] === 'next' ? ' · next week' : x[0] === 'ready' ? ' · ready' : '') + cardTag(x[1], x[0]) + '</button>';
      }).join('') : '<span class="meta">none</span>') + '</div>' +
      '<button type="button" class="pf-primary" data-test="perks-close" data-perks-close="1">Close</button></footer></div>';
  }
  // Open or close the phone perk hand; focus goes to its Close button, and back to the Perks button after.
  function setPerkSheet(open) {
    perkSheet = !!open && isPhone() && !!state;
    if (!perkSheet) perkSel = null;
    render();
    const close = $('perks').querySelector('[data-perks-close]');
    if (perkSheet && close) close.focus(); else if (!perkSheet && document.activeElement && $('perks').contains(document.activeElement)) $('h-perks').focus();
  }
  // Construction Manager (Build 16, R9-Reserve-Hand-Desktop): the reserve slot just left of the hand, dashed, the reserved
  // card with a RESERVED stamp (hover or focus shows its full face), then a short divider. Not a perk slot: the card does
  // nothing until a draft takes it. Only with Construction Manager.
  function reserveSlotHtml() {
    if (!endLv('reserve')) return '';
    const c = state.cardReserve.card;
    return '<div class="res-slot" data-test="reserve-slot" aria-label="Reserve">' +
      (c ? miniCard(c, { as: 'hand', slot: 'reserved' }) + '<span class="cstamp res" aria-hidden="true">RESERVED</span>' : '<span class="chip mcard empty" aria-hidden="true">Reserve</span><span class="sr-only">Reserve: empty</span>') +
      '</div><span class="res-sep" aria-hidden="true"></span>';
  }
  function renderPerks() {
    const sheet = isPhone();
    const bar = $('perks');
    if (bar.hasAttribute('data-open') !== (sheet && perkSheet)) { bar.toggleAttribute('data-open', sheet && perkSheet); if (perkSheet) afterCards(bar); }
    $('h-perks').setAttribute('aria-expanded', String(sheet && perkSheet));
    if (sheet) {
      const html = perkSheetHtml();
      if (html === lastPerks) return;
      const had = bar.contains(document.activeElement) ? document.activeElement.getAttribute('data-perk-key') || (document.activeElement.hasAttribute('data-perks-close') ? 'close' : null) : null;
      bar.innerHTML = html;
      lastPerks = html;
      afterCards(bar);
      if (had) { const again = had === 'close' ? bar.querySelector('[data-perks-close]') : bar.querySelector('[data-perk-key="' + had + '"]'); if (again) again.focus(); }
      return;
    }
    const max = state.config.maxPermanentPerks;
    let html = reserveSlotHtml() + '<div class="hand">';
    for (let i = 0; i < max; i++) html += state.equipped[i] ? handCard(state.equipped[i], 'permanent', false) : miniHole();
    const maxTokens = E.maxTokens(state);
    html += '</div><div class="hand-info"><span class="label">Perks ' + state.equipped.length + '/' + max + '</span>' +
      '<span class="label tokens" role="img" aria-label="Tokens ' + state.tokens + ' of ' + maxTokens + '">Tokens ' + pips(state.tokens, maxTokens) + balloon('tokens') + '</span>' +
      '<span class="label rules" tabindex="0" aria-describedby="perk-tip" data-tip-title="Stacking rules" data-tip="' + esc(STACKING.join('|')) + '">Stacking rules</span></div>';
    const one = state.activeWeekCards.map(function (c) { return handCard(c, 'active', true); })
      .concat(state.nextWeekCards.map(function (c) { return handCard(c, 'next', true); }), (state.readyCards || []).map(function (c) { return handCard(c, 'ready', true); }));
    if (one.length) html += '<div class="hand small-cards" aria-label="One-shot perks">' + one.join('') + '</div>';
    // Rebuild only on change, so a hovered or focused card survives the 200 ms clock refresh.
    if (html === lastPerks) return;
    const had = bar.contains(document.activeElement) && document.activeElement.dataset.perk ? document.activeElement : null;
    bar.innerHTML = html;
    lastPerks = html;
    afterCards(bar); // 16.1: the minis' names keep hyphenation points only where needed (fitNames)
    if (had) {
      const again = bar.querySelector('.chip[data-slot="' + had.dataset.slot + '"][data-perk="' + had.dataset.perk + '"]');
      if (again) again.focus();
    }
  }

  // Year results (a Menu tab): one row per closed month.
  function yearHtml() {
    const met = state.monthResults.filter(function (r) { return r.met; }).length;
    return '<p class="meta">' + state.monthResults.length + ' of ' + state.config.months.length + ' months closed, ' + met + ' met.</p>' +
      (state.monthResults.length ? monthsTable() : '<p>No month has closed yet.</p>');
  }

  // ---------- board ----------
  const STATION = { ce: 'CAP', design: 'DES', permit: 'PER', construction: 'CON', activation: 'ACT' };
  const openQueues = new Set(); // stages whose queue deck is expanded into the reorder list (view state only)
  // Everything a tile no longer shows: tags, housing scope and passings, permits and exposure. Lines are split on '|'.
  function jobTip(job, v, fu, stageId) {
    const lines = [];
    const sv = E.specialView(state, job);
    if (sv) {
      if (sv.kind === 'escalation') lines.push('Escalation: clear Activation within ' + E.dayCount(sv.dueDays) + ' for +' + fmt(state.config.special.escalation.bonus) + ' bonus passings. It leaves a milestone when its work and its HP are both done.');
      else lines.push('Golden Job: pays +' + fmt(sv.bonus) + (sv.estimate ? ' estimated' : '') + ' bonus passings when it clears. Hits raise ×' + multText(sv.mult) + ' up to ×3.');
      lines.push(!fu.available ? fu.reason : 'Click, or press Space or Enter, to ' + (fu.hit ? 'hit it for ' + fu.hit + '.' : 'speed it up.'));
    } else lines.push(fu.available ? 'Click, or press Space or Enter, to speed it up.' : 'Follow Up: ' + (fu.reason || 'unavailable.'));
    const known = E.jobKnown(job), est = estimated(job);
    lines.push(jobFacts(job));
    const tags = [];
    if (est) tags.push('Scope pending', 'Permits not reviewed');
    else if (!known.scope) tags.push('Not designed yet');
    if (known.lines) tags.push(FB.LINE_NAMES[known.lines]);
    if (job.permitRequired === false) tags.push('No permit');
    if (job.complexity) tags.push(job.complexity);
    if (job.reserveIntake) tags.push('Reserve intake');
    if (job.padJob) tags.push('Brought in');
    const order = E.queueOrder(state, stageId), q = order.indexOf(job);
    if (q >= 0) tags.push('Queue #' + (q + 1));
    if (tags.length) lines.push('Tags: ' + tags.join(', '));
    if (job.h) lines.push(v.done + '/' + job.housings + ' ' + (stageId === 'construction' ? 'built' : 'activated') + ' · ' + v.active + ' active · ' + v.queued + ' queued');
    if (job.housingDetails && job.scopeRevealed) {
      job.housingDetails.forEach(function (h, i) { lines.push('H' + (i + 1) + ': ' + fmt(h.passings) + ' passings, ' + (known.lines ? HOUSING_LINES[job.lines[i]] + ', ' : '') + (h.scope.length ? h.scope.join(', ') : 'basic field work only')); });
      lines.push((job.permitRequired ? (job.permits ? 'Permits: ' + job.permits.join(', ') : 'Permit required') : 'No permit required' + (job.noPermit ? ': ' + FB.NO_PERMIT[job.noPermit] : '')) + ' · ' +
        (job.exposure > 1 ? 'elevated issue exposure' : 'standard issue exposure'));
    }
    return esc(lines.concat(jobNoteLines(job)).join('|'));
  }
  const HOUSING_LINES = { aerial: 'aerial', underground: 'underground', both: 'aerial and underground' };
  // An older year's Job (before Build 20) arrives with an estimate; a Job's passings are exact now.
  function estimated(job) { return !job.load && !E.jobKnown(job).scope; }
  function housingsText(job) { return job.housings + (job.housings === 1 ? ' housing' : ' housings'); }
  function jobFacts(job) { return fmt(job.passings) + (estimated(job) ? ' estimated passings' : ' passings') + ' · ' + (E.jobKnown(job).housings ? housingsText(job) : 'housings not known yet') + ' · ' + job.hub; }
  // 18.0: what happened to the Job (job.notes, the last E.NOTES_KEPT), newest first, at the end of its details.
  function jobNoteLines(job) {
    const n = (job.notes || []).slice(-E.NOTES_KEPT).reverse();
    return n.length ? ['Job notes' + (n.length > 1 ? ' (newest first)' : '') + ':'].concat(n.map(function (t) { return '• ' + t; })) : [];
  }
  // Build 20: the Job's drawing (FB.jobCells), always the same height. A Job from before Build 20 shows its row of dots here.
  function jobDrawing(job, v, stageId) {
    const known = E.jobKnown(job);
    return '<span class="t-draw" data-test="job-drawing" data-known="' + (known.scope ? 'lines' : known.housings ? 'housings' : 'none') + '" aria-hidden="true">' +
      (job.load ? FB.jobCells(job, known, v.units, stageId) : '<span class="t-dots">' + pips(job.h ? v.done : job.housings, job.housings) + '</span>') + '</span>';
  }
  // A small float when a Job shows something new: its housings halfway through Design, the rest when Design is finished. It is
  // centred on the tile, or where the tile was when a phone's open column does not show it any more.
  let shownOf = { state: null, level: {} };
  function newReveals() {
    if (shownOf.state !== state) shownOf = { state: state, level: {} };
    const out = [], seen = {};
    state.jobs.forEach(function (j) {
      if (!j.load || j.stage === 'cleared') return;
      const known = E.jobKnown(j), was = shownOf.level[j.id], now = seen[j.id] = known.scope ? 2 : known.housings ? 1 : 0;
      if (was !== undefined && now > was) out.push({ job: j, text: FB.revealText(j, known), box: boxOf(tileById(j.id)) });
    });
    shownOf.level = seen;
    return out;
  }
  function tileById(id) { return $('board').querySelector('.job[data-job="' + id + '"] > .job-follow, .qtile[data-job="' + id + '"]'); }
  function showReveals(list) {
    if (!boardFree()) return;
    list.forEach(function (x) {
      const box = boxOf(tileById(x.job.id)) || x.box, el = box && showBubble(x.text, box.left + box.width / 2, box.top + box.height / 2);
      if (el) { el.classList.add('reveal'); el.dataset.test = 'reveal'; }
    });
  }
  // JobTile: the whole tile is the Follow Up button (aria-disabled, not disabled, so it stays focusable and keeps its tooltip
  // while Follow Up is unavailable). ID and passings, the name, the drawing, one bar segment per unit of work, hub and status.
  // One card per Job: a Job with some housings active and others waiting is this one tile; its waiting housings are empty,
  // dimmed segments, its status gives its queue position, and while the queue can be reordered it gets the grip.
  function multText(m) { return String(Math.round(m * 100) / 100); }
  function dueText(d) { return 'Due ' + d + (d === 1 ? ' day' : ' days'); }
  // The Golden Job's tile (19.0 step 4): the gold strip, the multiplier and the bonus it is worth, the meter with a mark at
  // each third, and the work bar. Glow, shine and the multiplier's size follow the meter (--g, 0 to 1).
  function goldStrip(sv, waits) {
    return '<span class="sp-strip" data-test="special-head"><b>★ Golden</b><span>' + (waits ? '×' + multText(sv.mult) + ' · ' + goldBonus(sv) : sv.meter >= sv.full ? 'Maxed' : 'Click for more') + '</span></span>';
  }
  function goldBonus(sv) { return '+' + fmt(sv.bonus) + (sv.estimate ? ' est' : '') + ' bonus'; }
  // Passing a third of the meter: the multiplier jumps in size for a moment. The tile is drawn again and again meanwhile, so
  // the jump is taken up where it was (a negative delay).
  const POP_MS = 420;
  function goldPop(job, sv) {
    const was = goldSeen[job.id], third = function (m) { return Math.floor(m / sv.full * 3 + 1e-9); };
    if (was && !reducedMotion() && third(sv.meter) > third(was.meter) && !(was.pop > Date.now() - POP_MS)) was.pop = Date.now();
    const ms = was && was.pop ? Date.now() - was.pop : POP_MS;
    return ms < POP_MS ? ' class="pop" style="animation-delay:-' + ms + 'ms"' : '';
  }
  function goldLines(job, sv, segs) {
    return '<span class="g-mult"><strong data-test="gold-mult"' + goldPop(job, sv) + '>×' + multText(sv.mult) + '</strong><span data-test="gold-bonus">' + goldBonus(sv) + '</span></span>' +
      '<span class="g-meter" data-test="gold-meter"><i style="width:' + (Math.min(1, sv.meter / sv.full) * 100).toFixed(1) + '%"></i><u></u><u class="b"></u></span>' + workLine(sv.meter >= sv.full ? 'Click to speed up' : 'Work', segs);
  }
  // The Escalation's tile (19.0 step 3): the red strip with its due date, the HP bar in 12 pieces, what the work bar says,
  // and the milestones on its way (no Permitting once the Job is known not to need it).
  function bossStrip(sv) { return '<span class="sp-strip" data-test="special-head"><b>Escalation</b><span>' + dueText(sv.dueDays) + '</span></span>'; }
  function bossHp(sv, segs) {
    let cells = '';
    for (let i = 0; i < FX.CELLS; i++) cells += '<span><i style="width:' + (Math.max(0, Math.min(1, (sv.max ? sv.hp / sv.max : 0) * FX.CELLS - i)) * 100).toFixed(0) + '%"></i></span>';
    return '<span class="sp-life"><span class="sp-lab">HP</span><span class="sp-lab sp-num" data-test="special-hp">' + fmt(Math.ceil(sv.hp)) + '/' + fmt(sv.max) + '</span><span class="sp-hp" data-test="special-cells">' + cells + '</span></span>' + workLine(!(sv.hp > 0) ? 'HP gone: click to speed up' : sv.workDone ? 'Work done: HP left' : 'Work', segs);
  }
  // The work bar behind its word; a longer message takes its own line where the two don't fit side by side.
  function workLine(say, segs) { return '<span class="sp-workline"><span class="sp-lab sp-work" data-test="special-line">' + say + '</span><span class="t-bars">' + segs + '</span></span>'; }
  function bossPath(job, stageId) {
    const known = E.jobKnown(job).scope;
    const way = state.config.stages.filter(function (s) { return s.id !== 'permit' || !known || job.permitRequired !== false; }), at = way.findIndex(function (s) { return s.id === stageId; });
    return '<span class="sp-path" data-test="special-path">' + way.map(function (s, i) { return '<em' + (i < at ? ' class="ok"' : i === at ? ' class="now"' : '') + '>' + STATION[s.id] + '</em>'; }).join('') + '</span>';
  }
  function specialSay(sv) {
    if (!sv) return '';
    return sv.kind === 'escalation' ? ', Escalation, due in ' + E.dayCount(sv.dueDays) + ', ' + (sv.hp > 0 ? Math.ceil(sv.hp) + ' of ' + sv.max + ' HP' + (sv.workDone ? ', work done' : '') : 'HP gone, click to speed it up')
      : ', Golden Job, times ' + multText(sv.mult) + ', ' + fmt(sv.bonus) + (sv.estimate ? ' estimated' : '') + ' bonus passings';
  }
  function returnedTag(job) { return job.returned ? '<small class="ret" data-test="returned"><i class="ret-bone" aria-hidden="true"></i>returned</small>' : ''; }
  function jobCard(job, stageId, order, canMove) {
    const sv = E.specialView(state, job), boss = !!sv && sv.kind === 'escalation', gold = !!sv && !boss, g01 = gold ? Math.min(1, sv.meter / sv.full) : 0;
    const v = E.jobView(state, job);
    const fu = E.followUpView(state, job.id);
    const est = estimated(job), known = E.jobKnown(job);
    const qpos = v.queued > 0 ? order.indexOf(job) + 1 : 0;
    const waiting = qpos ? { count: v.queued, pos: qpos } : null;
    const st = FB.tileStatus(job, !!state.issue && state.issue.jobId === job.id, waiting, known);
    const movable = !!waiting && canMove && !boss;
    const segs = v.units.map(function (u) {
      const pct = u.done ? 100 : Math.min(100, 100 * u.progress / u.work);
      // Build 14: the issue-added work still to do, an orange hatched piece at the end of the unit's bar.
      const iss = !u.done && u.issue > 1e-6 ? '<b class="iss" data-test="issue-work" style="width:' + Math.min(100, 100 * u.issue / u.work).toFixed(1) + '%"></b>' : '';
      return '<span class="seg' + (u.done ? ' done' : u.active ? '' : ' idle') + '"><i style="width:' + pct.toFixed(1) + '%"></i>' + iss + '</span>';
    }).join('');
    const tgt = state.abilities && abilityTargetOf(job, stageId);
    const left01 = boss && sv.max ? sv.hp / sv.max : 0;
    return '<div class="job' + (boss ? ' sp-boss' : gold ? ' sp-gold' : '') + (tgt ? ' ab-target' : '') + (movable ? ' has-grip" data-queue-item="' + esc(job.id) : '') + '" data-test="job" data-job="' + esc(job.id) + '"><button type="button" class="job-follow tile' + (movable ? ' has-grip' : '') + (sv ? ' sp sp-' + sv.kind : '') + (hold && hold.live && hold.job === job.id ? ' held' : '') + (boss ? (sv.hp > 0 ? ' fight' + (left01 < 0.2 ? ' low' : '') + (sv.workDone ? ' hold' : '') : '') + (reducedMotion() ? ' calm' : '') + '" style="--hatch:' + (0.06 + 0.3 * (1 - left01)).toFixed(2) : gold ? (g01 >= 1 ? ' max' : ' fight') + (reducedMotion() ? ' calm' : '') + '" style="--g:' + g01.toFixed(2) : '') + '" data-test="job-follow"' + (sv ? ' data-special="' + sv.kind + '"' : '') + ' data-follow-up="' + esc(job.id) +
      '" data-follow-stage="' + esc(stageId) + '" aria-label="' + (sv && (sv.kind === 'escalation' ? sv.hp > 0 : sv.meter < sv.full) ? 'Hit ' : 'Follow Up on ') + esc(job.id + specialSay(sv) + (job.returned ? ', returned' : '') + ', ' + fmt(job.passings) + (est ? ' estimated' : '') + ' passings, ' + job.name + ', ' + job.hub) +
      (known.housings ? ', ' + housingsText(job) + (known.lines ? ', ' + FB.LINE_NAMES[known.lines].toLowerCase() : '') + (job.h ? ', ' + v.done + (stageId === 'construction' ? ' built' : ' activated') : '') : '') +
      (st && !(st.text === housingsText(job) || st.text === FB.LINE_NAMES[known.lines]) ? ', ' + esc(st.text) : '') + '" aria-describedby="perk-tip"' + (fu.available ? '' : ' aria-disabled="true"') +
      ' data-tip-title="' + esc(job.id + ' · ' + job.name) + '" data-tip="' + jobTip(job, v, fu, stageId) + '">' +
      (sv ? '<span class="sp-corner a"></span><span class="sp-corner b"></span>' + (boss ? bossStrip(sv) : goldStrip(sv)) : '') +
      '<span class="t-top"><span class="tile-id">' + esc(job.id) + returnedTag(job) + '</span><span class="tile-number">' + fmt(job.passings) + (est ? '<small>est</small>' : '') + '</span></span>' +
      '<span class="t-name">' + esc(job.name) + (sv ? ' · ' + esc(job.hub) : '') + '</span>' + jobDrawing(job, v, stageId) +
      (boss ? bossHp(sv, segs) + bossPath(job, stageId) : gold ? goldLines(job, sv, segs) : '<span class="t-bars">' + segs + '</span>') +
      (sv ? '' : '<span class="t-foot"><span class="t-hub">' + esc(job.hub) + '</span>' + (st ? '<span class="t-status s-' + st.kind + '">' + esc(st.text) + '</span>' : '') + '</span>') + '</button>' +
      '<button type="button" class="tile-info' + (job.returned ? ' wide' : '') + '" data-test="job-info" data-info="' + esc(job.id) + '" aria-label="Details of ' + esc(job.id) + '">i</button>' + robotHtml(job, stageId, known, sv) +
      (movable ? grip(job, qpos, order.length) : '') + (state.issue && state.issue.jobId === job.id ? balloon('issue', true) : '') + '</div>';
  }
  // ---------- the robot helpers (Build 22; src/robots.js) ----------
  // A robot on every Job a milestone's automatic clicks land on now. The board's HTML has an empty place for it; placeRobots
  // draws it there after the board is drawn, as where it fits depends on the tile's real size and words.
  const RB = PM.robots, RBC = PM.config.robots;
  let robotAt = {};             // milestone:Job -> its spot, kept while it fits
  let robotJobs = { ids: [] };  // of the milestone being drawn: the Jobs with one, the first and the last working Job
  function robotsIn(stageId, active, open) {
    robotJobs = { ids: E.autoRate(state, stageId) > 0 ? E.autoTargets(state, stageId).map(function (j) { return j.id; }) : [], first: active[0], last: open ? active[active.length - 1] : null };
  }
  function robotHtml(job, stageId, known, sv) {
    if (robotJobs.ids.indexOf(job.id) < 0) return '';
    const fit = [job === robotJobs.first ? 'first' : '', job === robotJobs.last ? 'last' : '', !known.housings || job.housings === 1 ? 'one' : '', known.lines || '', sv ? sv.kind : '', job.returned ? 'returned' : '', state.issue && state.issue.jobId === job.id ? 'issue' : ''].join(' ');
    return '<span class="robot" data-test="robot" data-robot="' + stageId + '" data-fit="' + fit + '" aria-hidden="true"></span>';
  }
  function robotOf(el) { return el && el.querySelector(':scope > .robot'); }
  function restRobots() { $('board').classList.toggle('robots-rest', state.paused || state.phase !== 'running' || document.hidden); }
  function placeRobots() {
    restRobots();
    const view = document.documentElement.clientWidth + (isPhone() ? ' phone ' : ' ') + document.fonts.status;
    $('board').querySelectorAll('.stage-work').forEach(function (work) {
      if (!work.offsetWidth) return; // another phone tab
      const els = Array.from(work.querySelectorAll(':scope > .job')), bots = els.map(robotOf);
      if (!bots.some(Boolean)) { work.robotKey = ''; return; }
      // What the tiles say counts too, a figure as wide as any other: longer words can need a robot's place.
      const says = function (e) { return e ? e.textContent.replace(/\d/g, '0') : ''; }, col = work.closest('.col');
      const key = view + says(col.querySelector('.col-head')) + els.map(function (el, i) { return '|' + el.dataset.job + (bots[i] ? ':' + bots[i].dataset.fit : '') + says(el.querySelector('.tile')); }).join('') + '|' + (isPhone() ? '' : says(work).length);
      if (work.robotKey === key && !bots.some(function (b) { return b && b.dataset.at === undefined; })) return;
      work.robotKey = key;
      const at = function (i) { return bots[i].dataset.robot + ':' + els[i].dataset.job; };
      RB.column(els.map(function (el, i) { return bots[i] ? { id: el.dataset.job, t: tileRoom(el, bots[i]), was: robotAt[at(i)] } : null; })).forEach(function (spot, i) {
        if (!bots[i]) return;
        drawRobot(bots[i], E.jobById(state, els[i].dataset.job), spot);
        if (spot) robotAt[at(i)] = spot; else delete robotAt[at(i)];
      });
    });
  }
  function drawRobot(b, job, spot) {
    b.hidden = !spot;
    if (!spot) { b.dataset.at = ''; return; }
    const known = E.jobKnown(job), look = RB.look(job.id, job.basePassings || job.passings, known.lines ? job.lines : null, RBC.bigJob), art = JSON.stringify(look) + (spot.at === 'peek');
    b.dataset.at = spot.at;
    b.style.cssText = 'left:' + spot.x + 'px;top:' + spot.y + 'px;width:' + RBC.size + 'px;height:' + RBC.size + 'px';
    if (b.art !== art) { b.art = art; b.innerHTML = RB.svg(b.dataset.robot, look, spot.at === 'peek'); }
  }
  // Every text in an element, as boxes round its letters (a line box has room above its capitals and below its baseline).
  function textBoxes(root) {
    const out = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      if (!walk.currentNode.data.trim() || walk.currentNode.parentElement.closest('.sr-only, .robot')) continue;
      const r = document.createRange(); r.selectNodeContents(walk.currentNode);
      Array.from(r.getClientRects()).forEach(function (q) { if (q.width) out.push({ left: q.left - 2, right: q.right + 2, top: q.top + q.height * .15, bottom: q.bottom - q.height * .08 }); });
    }
    return out;
  }
  // A tile as src/robots.js sees it: its size, every text in reach, and the room round it.
  function tileRoom(el, b) {
    const tile = el.querySelector('.tile'), o = tile.getBoundingClientRect(), k = o.width / tile.offsetWidth || 1; // a pressed tile is a little smaller
    const box = function (r) { return [(r.left - o.left) / k, (r.top - o.top) / k, (r.right - o.left) / k, (r.bottom - o.top) / k]; };
    const draw = el.querySelector('.t-draw'), d = draw && box(draw.getBoundingClientRect()), mid = d && (d[0] + d[2]) / 2, sv = tile.classList.contains('sp'), fit = b.dataset.fit.split(' ');
    const info = el.querySelector('.tile-info'), i = info.offsetWidth ? box(info.getBoundingClientRect()) : null; // its ring, not its touch area
    const col = el.closest('.col'), work = el.parentElement, phone = isPhone(), next = col.nextElementSibling, n = next && next.getBoundingClientRect(), board = $('board').getBoundingClientRect(); // a narrow desktop's board scrolls sideways and clips
    const near = [el, el.previousElementSibling, fit[0] === 'first' && !phone ? col.querySelector('.col-head') : null];
    if (fit[1] === 'last') for (let e = el.nextElementSibling, m = 0; e && m < 3; e = e.nextElementSibling, m++) near.push(e);
    else near.push(el.nextElementSibling);
    const foot = el.querySelector('.t-foot'), nextPad = n && n.width ? parseFloat(getComputedStyle(next.querySelector('.trough, .bin') || next).paddingLeft) || 0 : 0;
    return { stage: b.dataset.robot, w: tile.offsetWidth, h: tile.offsetHeight, phone: phone, first: fit[0] === 'first', last: fit[1] === 'last', one: fit[2] === 'one', special: sv, ground: d ? d[1] + 15 : null,
      foot: foot ? box(foot.getBoundingClientRect())[1] : d ? d[3] : null,
      text: near.filter(Boolean).reduce(function (a, e) { return a.concat(textBoxes(e)); }, []).map(box).concat(Array.from(el.querySelectorAll('.pin, .grip')).concat(near[2] ? Array.from(near[2].querySelectorAll('.ab-auto')) : []).map(function (e) { return box(e.getBoundingClientRect()); }), i ? [[i[0] + 11, i[1] + 11, i[2] - 11, i[3] - 11]] : []),
      drawing: d ? [[mid - 21, d[1], mid + 21, d[3]]] : [],
      // Beside it: up to the next column's tiles, which are drawn over it. Above it: a phone's column scrolls and cuts off what stands out.
      left: o.left - board.left + $('board').scrollLeft, right: (n && n.width ? n.left + nextPad - 2 : board.right) - o.right, up: phone ? o.top - work.getBoundingClientRect().top + work.scrollTop : 999 };
  }
  // One swing for each automatic click that lands; a new one replaces the one before.
  function swingRobot(b) {
    if (!b || b.hidden || reducedMotion() || !b.animate || isPhone() && b.dataset.robot !== phoneStage) return;
    const play = function (part, frames) {
      const el = b.querySelector(part);
      if (!el) return;
      if (el.swing) el.swing.cancel();
      el.swing = el.animate(frames.map(function (f) { return Object.assign({ easing: 'steps(3)' }, f); }), { duration: RBC.swingMs, easing: 'ease-in' }); // in poses: 15 robots can strike at once
    };
    play('.bot-arm', [{ transform: 'rotate(-14deg)' }, { transform: 'rotate(-55deg)', offset: .4 }, { transform: 'rotate(8deg)', offset: .6 }, { transform: 'rotate(-14deg)' }]);
    play('.bot-head', [{ transform: 'none', easing: 'step-end' }, { transform: 'translateY(1.5px) rotate(2deg)', offset: .55, easing: 'step-end' }, { transform: 'none', offset: .8 }, { transform: 'none' }]);
    play('.bot-spark', [{ opacity: 0 }, { opacity: 0, offset: .55, easing: 'step-end' }, { opacity: 1, offset: .6 }, { opacity: 0 }]);
    play('.bot-bulb', [{ fill: '#1d4a43', easing: 'step-end' }, { fill: '#d8fff4', offset: .55, easing: 'step-end' }, { fill: '#1d4a43', offset: .9 }, { fill: '#1d4a43' }]);
  }
  // The number of an automatic click starts beside the robot's tool and rises clear of every robot.
  function besideRobot(b, el) {
    const q = b.getBoundingClientRect(), at = b.dataset.at, half = el.offsetWidth / 2 + 3, tall = el.offsetHeight + 36, vw = document.documentElement.clientWidth;
    const bots = Array.from($('board').querySelectorAll('.robot')).map(function (x) { return x.getBoundingClientRect(); }).filter(function (r) { return r.width; });
    const y = q.top + (at === 'wall' ? 44 : at === 'wall-left' ? 14 : at === 'under' ? 30 : 34), right = q.right + half, left = q.left - half;
    const free = function (x) { return x - half >= 0 && x + half <= vw && !bots.some(function (r) { return r.left < x + half - 2 && r.right > x - half + 2 && r.top < y && r.bottom > y - tall; }); };
    const x = (/^(in|wall|under)$/.test(at) ? [left, right] : [right, left]);
    el.style.left = Math.round(free(x[0]) || !free(x[1]) ? x[0] : x[1]) + 'px'; el.style.top = Math.round(y) + 'px';
  }
  // The drag grip (a 3 x 3 dot square): drag it to move the Job in its stage's queue, or focus it and use Up, Down and Home.
  function grip(job, pos, len) {
    return '<button type="button" class="grip" data-test="queue-grip" data-grip="' + esc(job.id) + '" aria-label="Reorder ' + esc(job.id) + ', queue position ' + pos + ' of ' + len +
      '" aria-describedby="queue-help"><span class="grip-dots" aria-hidden="true"></span></button>';
  }
  // A queued Job (no housing active): a compact, dimmed tile (not a Follow Up button) with its queue number, ID, passings and
  // name · hub. While the queue can be reordered it gets the grip at its left edge (the tile keeps its height).
  function queueTile(job, stageId, pos, canMove, len) {
    const sv = E.specialView(state, job);
    if (sv && sv.kind === 'escalation') canMove = false; // always first
    const est = estimated(job), known = E.jobKnown(job);
    return '<div class="qtile' + (justBumped(stageId) === job.id ? ' just-bumped' : '') + (canMove ? ' has-grip' : '') + (sv ? ' sp sp-' + sv.kind : '') + '" data-test="queue-job" data-job="' + esc(job.id) + '"' + (canMove ? ' data-queue-item="' + esc(job.id) + '"' : '') +
      ' data-tip-title="' + esc('Queue #' + pos + ': ' + job.id + ' · ' + job.name) +
      '" data-tip="' + esc(jobFacts(job) +
      (est ? '|Scope pending' : !known.scope ? '|Not designed yet' : (known.lines ? '|' + FB.LINE_NAMES[known.lines] : '') + (job.complexity ? '|' + job.complexity : '')) + jobNoteLines(job).map(function (t) { return '|' + t; }).join('')) + '">' + (canMove ? grip(job, pos, len) : '') + (sv ? (sv.kind === 'escalation' ? bossStrip(sv) : goldStrip(sv, true)) : '') +
      '<span class="q-top"><span class="q-num">#' + pos + '</span><span class="tile-id">' + esc(job.id) + returnedTag(job) + '</span><span class="q-pass">' + fmt(job.passings) + (est ? '<small>est</small>' : '') + '</span></span>' +
      '<span class="t-name">' + (job.wasEscalation === stageId ? 'Now a normal Job' : esc(job.name) + ' · ' + esc(job.hub)) + '</span></div>';
  }
  // How tall the troughs are: from their top down to just above the perk hand and dock (or the window's bottom when those
  // sit in the page flow on narrow screens). Measured from the last render; element heights are cached by kind.
  const sizes = { boss: 214, special: 180, tile: 90, slot: 38, deck: 46, q: 46, divider: 14 }; // q: a queued tile that cannot be measured yet
  let lastTrough = null;
  function troughHeight() {
    if (!FXS.shaking()) lastTrough = measureTrough(); // a shaking board is measured when it stands still again
    return lastTrough;
  }
  function measureTrough() {
    if (isPhone()) {
      // Phone: the open column fills the space between the stage tabs and the dock and scrolls by itself.
      const open = $('board').querySelector('.col.on .trough, .col.on .bin');
      if (!open || !open.clientHeight) return null;
      if ($('app').style.getPropertyValue('--dock-clear') !== '0px') $('app').style.setProperty('--dock-clear', '0px');
      if ($('app').style.getPropertyValue('--dock-more') !== '0px') $('app').style.setProperty('--dock-more', '0px');
      measureBoss('.col.on ');
      const t = $('board').querySelector('.col.on .tile:not(.sp)'), dv = $('board').querySelector('.col.on .q-divider');
      if (t) sizes.tile = Math.max(t.offsetHeight, 40);
      if (dv) sizes.divider = dv.offsetHeight;
      return open.clientHeight;
    }
    const tr = $('board').querySelector('.trough');
    if (!tr) return null;
    const top = tr.getBoundingClientRect().top + window.scrollY;
    const fixed = getComputedStyle($('perks')).position === 'fixed';
    // 30px of paper under the troughs: room for the centre lines and the bottleneck's slot dimension above the perk hand.
    const bottom = fixed ? Math.min($('perks').getBoundingClientRect().top, $('dock').getBoundingClientRect().top) - 30 : window.innerHeight - 16;
    // The page's bottom padding is exactly the room under the troughs, so a board that fits needs no page scroll and a taller
    // one can still scroll its last row clear of the fixed perk hand and dock.
    const clear = Math.max(16, Math.round(window.innerHeight - bottom)) + 'px';
    if ($('app').style.getPropertyValue('--dock-clear') !== clear) $('app').style.setProperty('--dock-clear', clear);
    // A board taller than the room (four working tiles or more) scrolls anyway: some more paper under it, so that at the end of
    // the page the slot dimension stands well clear of the perk cards and the title block.
    const more = fixed && tr.offsetHeight > bottom - top + 1 ? '18px' : '0px';
    if ($('app').style.getPropertyValue('--dock-more') !== more) $('app').style.setProperty('--dock-more', more);
    $('board').querySelectorAll('.tile:not(.sp)').forEach(function (t) { sizes.tile = Math.max(t.offsetHeight, 40); });
    measureBoss('');
    const dv = $('board').querySelector('.q-divider');
    if (dv) sizes.divider = dv.offsetHeight;
    return Math.max(0, Math.round(bottom - top));
  }

  function measureBoss(at) { // with the 10px its ring and corner marks need around it
    const t = $('board').querySelector(at + '.tile.sp-escalation'), g = $('board').querySelector(at + '.tile.sp-golden');
    if (t) sizes.boss = t.offsetHeight + 10;
    if (g) sizes.special = g.offsetHeight + 10;
  }
  // The heights of these queued Jobs' tiles. A tile is as tall as its words (the name in full, on one line or two), so each
  // is laid out once in a trough, out of sight and gone before the page is painted, and remembered by what decides its height.
  // The box around them takes no height: a page that grew past the window would get a scrollbar, and narrower columns.
  const queuedH = new Map();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { queuedH.clear(); }); // measured again in the game's own letters
  function queuedHeights(jobs, stageId, canMove) {
    const trough = $('board').querySelector(isPhone() ? '.col.on .trough' : '.trough'), width = trough ? trough.clientWidth : 0;
    const key = function (j) { return [width, canMove, j.special, j.id, j.name, j.hub, j.passings, j.returned, j.wasEscalation === stageId, estimated(j)].join('|'); };
    const todo = width ? jobs.filter(function (j) { return !queuedH.has(key(j)); }) : [];
    if (todo.length) {
      if (queuedH.size > 2000) queuedH.clear();
      const hold = document.createElement('div'), box = document.createElement('div');
      hold.style.cssText = 'height:0;flex:none;overflow:hidden';
      box.className = 'queue-tiles';
      hold.appendChild(box);
      box.innerHTML = todo.map(function (j) { return queueTile(j, stageId, 10, canMove, 10); }).join('');
      trough.appendChild(hold);
      todo.forEach(function (j, i) { const el = box.children[i]; queuedH.set(key(j), el.offsetHeight + (el.classList.contains('sp') ? 4 : 0)); }); // 4: a special tile's ring
      hold.remove();
    }
    return jobs.map(function (j) { return queuedH.get(key(j)) || sizes.q; });
  }

  let drag = null; // a grip drag in progress (see below); the board is not re-rendered under it
  // The stage columns as the board shows them, and the bottleneck: the full stage with the longest queue (ties: the earlier
  // stage); none while no full stage has a queue. Shared by the board, the general notes and the sheet's dimension.
  function boardModel() {
    const cols = state.config.stages.map(function (st) {
      const jobs = E.stageJobs(state, st.id);
      const order = E.queueOrder(state, st.id);
      const active = jobs.filter(function (j) { return E.activeCount(j) > 0; });
      const used = jobs.reduce(function (s, j) { return s + E.activeCount(j); }, 0);
      const slots = E.stageSlots(state, st.id);
      return { st: st, order: order, active: active, used: used, slots: slots, free: Math.max(0, slots - used) };
    });
    // The bottleneck is the engine's rule (E.bottleneck), so the board and the cards always agree.
    const at = E.bottleneck(state);
    return { cols: cols, neck: cols.find(function (c) { return c.st.id === at; }) || null };
  }
  // 18.0: an open milestone-wide issue has no tile, so its balloon sits on its column's badge (the phone: its tab's).
  function wideIssueAt(stageId) { return !!state.issue && !state.issue.jobId && state.issue.stage === stageId; }
  // 18.0: the orange warning tag of an issue's running slowdown or stop, under the column's name (the 17.0 warning tag's
  // colours): "SLOW 50% · 1.5 DAYS", "STOPPED · 1 DAY", with its general note's number beside it.
  function effectWord(x) { return x.kind === 'stop' ? 'STOPPED' : 'SLOW ' + x.pct + '%'; }
  function effectTag(stageId) {
    const x = E.issueEffect(state, stageId);
    if (!x) return '';
    const say = stageName(stageId) + (x.kind === 'stop' ? ' does no work' : ' works ' + x.pct + '% slower') + ' for ' + E.dayCount(x.days) + ' more: ' + x.titles.join(', ') + '.';
    return '<div class="iss-fx"><span class="ctag ctag-warn fx-tag" data-test="effect-tag" data-kind="' + x.kind + '" title="' + esc(say) + '"><span aria-hidden="true">' + effectWord(x) + ' · ' + x.days + (x.days === 1 ? ' DAY' : ' DAYS') +
      '</span><span class="sr-only">' + esc(say) + '</span></span>' + balloon('effects') + '</div>';
  }
  // The milestone's work speed beside its slots, only when it differs from the normal one ("+10%"): the cards' speed effects,
  // and the stage settings' own speed on a test run. Nothing at the normal speed (Build 19: "×1" read as the game speed).
  function workSpeedText(st, cardPct) {
    const normal = PM.config.stages.find(function (x) { return x.id === st.id; }).speed;
    const pct = Math.round((st.speed / normal * (1 + cardPct / 100) - 1) * 100);
    return pct ? ' · <span class="ws" data-test="work-speed">' + (pct > 0 ? '+' : '−') + Math.abs(pct) + '%<span class="sr-only"> work speed</span></span>' : '';
  }
  // The "Bring in a Job" pad: a button while it can bring one in, a quiet note when none are left.
  function padHtml(v) {
    if (!v.left) return '<div class="call-pad used" data-test="intake-pad-used"><b>All caught up</b><span class="label">No more extra Jobs this week</span></div>';
    const left = v.left + ' left' + (v.thisWeek ? ' this week' : ', this week or next');
    let segs = '';
    for (let i = 0; i < v.of; i++) segs += '<i' + (i < v.n ? ' class="on"' : '') + '></i>';
    return '<button type="button" class="call-pad" data-intake-pad data-test="intake-pad" aria-label="Bring in a Job: ' + v.n + ' of ' + v.of + ' clicks, ' + left + (v.fills ? '. Fills by itself' : '') + '">' + SH.frame('call-pad') +
      '<span class="cp-plus" aria-hidden="true">+</span><b>Bring in a Job</b><span class="cp-segs" aria-hidden="true">' + segs + '</span><span class="label" data-test="intake-pad-left">' + left + '</span></button>';
  }
  function renderBoard(model) {
    if (drag) return;
    const canMove = E.canReorder(state), reveals = newReveals();
    const cols = model.cols, neck = model.neck;
    const measured = troughHeight();
    const H = isPhone() ? (measured === null ? 360 : measured) : measured === null ? Math.max(240, window.innerHeight - 420) : Math.max(240, measured);
    if ($('board').style.getPropertyValue('--trough-h') !== H + 'px') $('board').style.setProperty('--trough-h', H + 'px');
    let html = '';
    cols.forEach(function (c) {
      const st = c.st;
      robotsIn(st.id, c.active, c.free > 0);
      // The milestone's card speed for every Job (17.0: every card's speed effect without a Job condition, e.g. Load Study
      // Marathon's Design -20%; a Job's own conditions show on its tile).
      const speedPct = E.cardSum(state, 'speed', 'speedPct', st.id);
      const unit = st.level === 'job' ? 'Job' : 'housing';
      html += '<section class="col ms-' + st.id + (c === neck ? ' bottleneck' : '') + (st.id === phoneStage ? ' on' : '') + '" id="col-' + st.id + '" data-test="stage-' + st.id + '" data-stage="' + st.id + '"><div class="col-head">' +
        '<span class="badge' + (c === neck ? ' neck-ring' : '') + '" data-test="station-badge" aria-hidden="true">' + SH.compass(st.id) + STATION[st.id] + (c === neck ? balloon('neck', true) : '') + (wideIssueAt(st.id) ? balloon('issue', true) : '') + '</span><h2>' + esc(st.name) + '</h2>' +
        '<div class="slots label"><span aria-hidden="true">' + pips(c.used, c.slots) + '</span>' + (c === neck ? ' <b class="neck-label" data-test="neck-label">BOTTLENECK</b>' + (E.issueEffect(state, st.id) ? ' <span class="balloon n-neck neck-no" data-test="neck-number" aria-hidden="true">' + (noteNumber('neck') || '') + '</span>' : '') : c.free === 0 ? ' FULL' : '') + (unit === 'housing' ? ' · housing' : '') +
        workSpeedText(st, speedPct) +
        '<span class="sr-only">: ' + c.used + ' of ' + c.slots + ' ' + unit + ' slots in use' + (c === neck ? ', bottleneck' : '') + '</span></div>' +
        (state.abilities ? '<div class="ab-head">' + abilityHead(st.id) + '</div>' : '') + effectTag(st.id) + '</div>';
      // Phone: the column's frame is drawn on a layer over the trough (col-frame), so it stays put while the trough scrolls;
      // slot-dim is the drafted dimension along the active slots (placed by phoneLayout).
      html += '<span class="col-frame" aria-hidden="true">' + SH.frame('col-' + st.id) + '</span><div class="trough stage-work">' + SH.frame('trough-' + st.id) +
        '<span class="slot-dim" data-test="slot-dim" aria-hidden="true"><span class="sd-a t"></span><span class="sd-a b"></span><span class="sd-l">' + c.slots + (c.slots === 1 ? ' SLOT' : ' SLOTS') + '</span></span>';
      html += c.active.map(function (j) { return jobCard(j, st.id, c.order, canMove); }).join('');
      // "Bring in a Job" stands in for the open slots of an empty Capacity Engineering (no tile and no queue beside it).
      const pad = c === cols[0] ? E.padView(state) : null, slotsShown = pad ? 0 : Math.min(c.free, 8);
      if (pad) html += padHtml(pad);
      for (let i = 0; i < slotsShown; i++) html += '<div class="slot-open label" aria-hidden="true">open slot</div>';
      // The divider between the active area and the queue (dropping a dragged Job above it means "plays next").
      const qHint = canMove ? 'hold to drag' : state.phase === 'running' && !state.issue && c.order.length > 1 ? 'pause to reorder' : '';
      html += '<div class="q-divider" data-test="queue-divider"><span class="label">Queue</span>' + (qHint ? '<span class="q-hint label">' + qHint + '</span>' : '') + '</div>';
      // Queued tiles are the Jobs with no housing active; partly active Jobs stay on their one active tile.
      const waitingOnly = c.order.filter(function (j) { return E.activeCount(j) === 0; });
      const pos = function (j) { return c.order.indexOf(j) + 1; };
      const n = waitingOnly.length;
      if (n) {
        // Queued tiles in queue order, as many as fit; the rest go into the deck (N = the hidden count).
        const gap = 8, budget = H - 20 + gap;
        const fixedH = c.active.reduce(function (h, j) { return h + (j.special === 'escalation' ? sizes.boss : j.special ? sizes.special : sizes.tile) + gap; }, 0) + slotsShown * (sizes.slot + gap) + sizes.divider + gap;
        const qh = queuedHeights(waitingOnly, st.id, canMove).map(function (h) { return h + gap; });
        let room = budget - fixedH, shown = n;
        if (qh.reduce(function (a, h) { return a + h; }, 0) > room) {
          room -= sizes.deck + gap;
          for (shown = 0; shown < n && qh[shown] <= room; shown++) room -= qh[shown];
        }
        const hidden = n - shown, first = justBumped(st.id);
        if (shown) html += '<div class="queue-tiles">' + waitingOnly.slice(0, shown).map(function (j) { return queueTile(j, st.id, pos(j), canMove, c.order.length); }).join('') + '</div>';
        if (hidden) {
          const open = openQueues.has(st.id), says = first && waitingOnly.slice(shown).some(function (j) { return j.id === first; }) ? first : '';
          html += '<span class="deck-mask" aria-hidden="true"><i></i></span><button type="button" class="deck' + (says ? ' says' : '') + '" data-test="queue-deck" data-queue-toggle="' + st.id + '" aria-expanded="' + open + '" aria-label="Queue: ' + hidden + ' more waiting. ' +
            (open ? 'Hide them' : 'Show them' + (canMove ? ' to reorder' : '')) + '">' +
            (hidden > 2 ? '<span class="card-back b2"></span>' : '') + (hidden > 1 ? '<span class="card-back b1"></span>' : '') +
            '<span class="card-face" data-test="deck-face">' + (says ? esc(says) + ' waits first' : 'QUEUE +' + hidden) + '</span></button>';
          if (open) {
            html += '<div class="queue-list">' + waitingOnly.slice(shown).map(function (j) { return queueTile(j, st.id, pos(j), canMove, c.order.length); }).join('') +
              (!canMove && c.order.length > 1 ? (state.phase === 'running' && !state.issue ? '<button class="mini" data-test="queue-pause" data-queue-pause="' + st.id + '">Pause to reorder</button>'
                : '<p class="queue-note">Reorder while paused or between weeks.</p>') : '') + '</div>';
          }
        }
      }
      html += '</div></section>';
    });
    // Cleared this week: the week's raw total and one block per cleared Job (settles on Friday).
    const cleared = state.jobs.filter(function (j) { return j.clearedWeek === state.week && j.settledWeek === null; }).sort(PM.scoring.clearOrder);
    const lost = state.special.missed.reduce(function (s, m) { return s + m.passings; }, 0); // a missed Rework, settled with them
    const total = cleared.reduce(function (s, j) { return s + j.passings; }, 0) - lost;
    html += '<section class="col cleared' + (phoneStage === 'cleared' ? ' on' : '') + '" id="col-cleared" data-test="stage-cleared" data-stage="cleared"><div class="col-head"><span class="badge" data-test="station-badge" aria-hidden="true">' + SH.compass('cleared') + icon('target') + '</span>' +
      '<h2>Cleared this week</h2><div class="label">Settles Friday</div></div>';
    html += '<span class="col-frame" aria-hidden="true">' + SH.frame('col-cleared') + '</span><div class="bin">' + SH.frame('trough-cleared') + '<div class="bin-total' + (total ? total < 0 ? ' neg' : '' : ' zero') + '">' + fmt(total) + '</div><div class="label">week raw · ' + cleared.length + (cleared.length === 1 ? ' Job' : ' Jobs') + '</div>' +
      (lost ? '<div class="label bin-lost" data-test="bin-lost">Rework missed −' + fmt(lost) + '</div>' : '') +
      '<div class="blocks">' + cleared.map(function (j) {
        return '<span class="job cblock" data-test="job" data-job="' + esc(j.id) + '" tabindex="0" role="img" aria-label="' + esc(j.id + ', ' + fmt(j.passings) + ' passings, ' + j.name) +
          '" aria-describedby="perk-tip" data-tip-title="' + esc(j.id + ' · ' + j.name) + '" data-tip="' + esc(fmt(j.passings) + ' passings · ' + j.hub + '|' + j.housings + '/' + j.housings + ' activated') + '"></span>';
      }).join('') + '</div></div></section>';
    if (html !== lastBoard) {
      const board = $('board');
      if (!board.children.length) board.innerHTML = html;
      else {
        const template = document.createElement('template');
        template.innerHTML = html;
        Array.from(template.content.children).forEach(function (next, i) {
          const col = board.children[i];
          if (col.className !== next.className) col.className = next.className;
          const work = col.querySelector('.stage-work');
          if (!work) { if (next.innerHTML !== col.innerHTML) col.innerHTML = next.innerHTML; return; }
          if (col.firstElementChild.innerHTML !== next.firstElementChild.innerHTML) col.firstElementChild.innerHTML = next.firstElementChild.innerHTML;
          const oldCards = new Map(Array.from(work.querySelectorAll(':scope > [data-job]'), el => [el.dataset.job, el]));
          const oldStatic = Array.from(work.children).filter(el => !el.dataset.job);
          const desired = Array.from(next.lastElementChild.children).map(function (fresh) {
            if (!fresh.dataset.job) {
              const el = oldStatic.shift();
              if (el && fresh.dataset.intakePad !== undefined && el.dataset.intakePad !== undefined) { // the same button through every click, so it keeps the focus
                el.setAttribute('aria-label', fresh.getAttribute('aria-label'));
                if (el.innerHTML !== fresh.innerHTML) el.innerHTML = fresh.innerHTML;
                return el;
              }
              return el?.isEqualNode(fresh) ? el : fresh;
            }
            const el = oldCards.get(fresh.dataset.job);
            if (!el || el.className !== fresh.className) return fresh;
            // Keep the tile's actual <button> across ticks so rapid presses and hover autoclicks stay reliable; refresh its
            // attributes and contents in place (its children ignore the pointer, so a press always lands on the button).
            const oldChildren = Array.from(el.children);
            const freshChildren = Array.from(fresh.children);
            freshChildren.forEach(function (child, i) {
              const old = oldChildren[i];
              if (old?.classList.contains('job-follow') && child.classList.contains('job-follow')) {
                ['class', 'style', 'aria-disabled', 'aria-label', 'data-tip', 'data-tip-title', 'data-follow-stage'].forEach(function (a) {
                  const v = child.getAttribute(a);
                  if (v === null) old.removeAttribute(a); else if (old.getAttribute(a) !== v) old.setAttribute(a, v);
                });
                if (old.innerHTML !== child.innerHTML) old.innerHTML = child.innerHTML;
              } else if (old?.dataset.robot && child.dataset.robot) old.dataset.fit = child.dataset.fit; // placeRobots draws it
              else if (!old) el.append(child);
              else if (!old.isEqualNode(child)) old.replaceWith(child);
            });
            oldChildren.slice(freshChildren.length).forEach(child => child.remove());
            return el;
          });
          const keep = new Set(desired);
          Array.from(work.children).forEach(el => { if (!keep.has(el)) el.remove(); });
          desired.forEach((el, i) => { if (work.children[i] !== el) work.insertBefore(el, work.children[i] || null); });
        });
      }
      lastBoard = html;
    }
    renderTabs(model, cleared.length);
    if (isPhone()) phoneLayout();
    placeRobots();
    if (reveals.length) showReveals(reveals);
  }
  // Phone: the station badges as stage tabs on the route line. The open stage is a filled badge with a pointer under it;
  // the bottleneck gets a white outer ring and its numbered note balloon. Under each badge: slots in use ("2/3", "4/4 full";
  // BOTTLENECK under the bottleneck, whose slot count stays in its spoken label; STOPPED or SLOW 50% while an issue does
  // that, before anything else, with that note's number: the bottleneck keeps its ring, and its own note's number moves
  // beside the word BOTTLENECK under the tabs), and under Cleared the Jobs cleared this week. Rendered on desktop too, where it is not shown.
  let lastTabs = '';
  function renderTabs(model, clearedCount) {
    const neckN = noteNumber('neck'), boss = theBoss(), golds = theGolds(), pad = E.padView(state);
    const items = model.cols.map(function (c) {
      return { id: c.st.id, label: STATION[c.st.id], name: c.st.name, count: c.used + '/' + c.slots + (c.free === 0 ? ' full' : ''), full: c.free === 0,
        say: c.used + ' of ' + c.slots + ' slots in use', neck: c === model.neck, ab: abilityTab(c.st.id), fx: E.issueEffect(state, c.st.id), wide: wideIssueAt(c.st.id), boss: !!boss && boss.stage === c.st.id, gold: golds.some(function (j) { return j.stage === c.st.id; }), pad: !!pad && pad.left > 0 && c === model.cols[0] };
    });
    items.push({ id: 'cleared', label: icon('target'), name: 'Cleared this week', count: clearedCount + (clearedCount === 1 ? ' Job' : ' Jobs'), say: clearedCount + ' cleared', neck: false });
    const html = items.map(function (t) {
      const on = t.id === phoneStage;
      return '<button type="button" role="tab" class="stab' + (t.id === 'cleared' ? '' : ' ms-' + t.id) + (on ? ' on' : '') + (t.neck ? ' neck' : '') + (t.id === 'cleared' ? ' cleared' : '') + '" id="sttab-' + t.id + '" data-test="stage-tab" data-stage="' + t.id +
        '" aria-selected="' + on + '" aria-controls="col-' + t.id + '" tabindex="' + (on ? 0 : -1) + '" aria-label="' + esc(t.name + ', ' + t.say + (t.neck ? ', bottleneck' : '') +
          (t.fx ? (t.fx.kind === 'stop' ? ', stopped' : ', ' + t.fx.pct + '% slower') + ' by an issue' : '') + (t.wide ? ', open issue' : '') + (t.boss ? ', Escalation here' : '') + (t.gold ? ', Golden Job here' : '') + (t.pad ? ', you can bring in a Job' : '') +
          (t.ab && t.ab.run ? ', ability running' : '') + (t.ab && t.ab.auto ? ', auto-clicking' : '')) + '">' +
        '<span class="badge' + (t.neck ? ' neck-ring' : '') + '" aria-hidden="true">' + SH.compass('tab-' + t.id) + t.label + (t.fx ? '<span class="pin balloon n-effects" data-test="tab-effect-balloon">' + (noteNumber('effects') || '') + '</span>' : t.neck && neckN ? '<span class="pin balloon n-neck">' + neckN + '</span>' : '') +
          (t.wide ? '<span class="pin balloon n-issue" data-test="tab-issue-balloon">' + (noteNumber('issue') || '') + '</span>' : '') +
          (t.ab && t.ab.auto ? autoIcon(t.id) : '') + (t.pad ? '<span class="call-mark" data-test="tab-intake">+</span>' : '') + (t.boss ? '<span class="boss-mark" data-test="tab-escalation"></span>' : '') + (t.gold ? '<span class="gold-mark" data-test="tab-golden"><svg viewBox="0 0 20 20"><path d="M10 1l2.6 6 6.4.6-4.8 4.300 1.400 6.300L10 14.900 4.400 18.200l1.400-6.300L1 7.600 7.400 7z"/></svg></span>' : '') + '</span>' +
        '<span class="stab-n label' + (t.fx ? ' ab-fc" data-test="stage-tab-effect' : t.neck ? ' neck-label" data-test="neck-label' : t.ab && t.ab.label ? ' ab-run ms-' + t.id + '" data-test="stage-tab-ability' : '') + '" aria-hidden="true">' +
          (t.fx ? effectWord(t.fx) : t.neck ? 'BOTTLENECK' : t.ab && t.ab.label ? esc(t.ab.label) : t.full ? t.count.replace(/^\S+ /, '<span class="stab-c">$&</span>') : t.count) + '</span></button>';
    }).join('');
    if (html !== lastTabs) {
      const had = $('stage-tabs').contains(document.activeElement) ? document.activeElement.dataset.stage : null;
      $('stage-tabs').innerHTML = html;
      lastTabs = html;
      if (had) { const again = $('stage-tabs').querySelector('[data-stage="' + had + '"]'); if (again) again.focus(); }
    }
  }
  // A queue's pile that stands over its column (more tiles than fit) can lie on the QUEUE heading: the heading and its line
  // then hide completely, so nothing shows above or below the pile.
  function hideCovered() {
    if (!state || FXS.shaking()) return;
    $('board').querySelectorAll('.trough').forEach(function (t) {
      const q = t.querySelector('.q-divider'), d = t.querySelector('.deck');
      if (!q) return;
      const a = d && q.getBoundingClientRect(), b = d && d.getBoundingClientRect();
      const over = !!d && b.height > 0 && a.bottom > b.top - 6; // apart, the two have the column's gap between them
      if (q.classList.contains('covered') !== over) q.classList.toggle('covered', over);
      if (d && d.classList.contains('over') !== over) d.classList.toggle('over', over);
    });
  }
  document.addEventListener('scroll', hideCovered, { capture: true, passive: true });
  window.addEventListener('resize', hideCovered);
  // Phone, after a board render: place the open column's slot dimension along its active tiles and open slots.
  function phoneLayout() {
    const tr = $('board').querySelector('.col.on .trough');
    if (!tr) return;
    const parts = Array.from(tr.querySelectorAll(':scope > .job, :scope > .slot-open, :scope > .call-pad'));
    let top = Infinity, bottom = -Infinity;
    parts.forEach(function (el) { top = Math.min(top, el.offsetTop); bottom = Math.max(bottom, el.offsetTop + el.offsetHeight); });
    const v = parts.length ? [top + 'px', (bottom - top) + 'px', '1'] : ['0px', '0px', '0'];
    ['--dim-top', '--dim-h', '--dim-o'].forEach(function (k, i) { if (tr.style.getPropertyValue(k) !== v[i]) tr.style.setProperty(k, v[i]); });
  }
  // Open another stage column (a tab, the arrow keys on the tabs, or a sideways swipe). dir: +1 next, -1 previous, for the
  // short slide (none with reduced motion).
  const PHONE_STAGES = function () { return state.config.stages.map(function (s) { return s.id; }).concat('cleared'); };
  function setPhoneStage(id, dir, focus) {
    if (!state || id === phoneStage || PHONE_STAGES().indexOf(id) < 0) return;
    phoneStage = id;
    render();
    slideColumn(id, dir);
    if (focus) { const t = $('stage-tabs').querySelector('[data-stage="' + id + '"]'); if (t) t.focus(); }
  }
  function slideColumn(id, dir) {
    const col = $('col-' + id);
    if (col && dir && !reducedMotion()) {
      col.dataset.slide = dir > 0 ? 'next' : 'prev';
      col.addEventListener('animationend', function done() { delete col.dataset.slide; col.removeEventListener('animationend', done); });
    }
  }
  $('stage-tabs').addEventListener('click', function (ev) {
    const t = ev.target.closest('[data-stage]');
    if (!t) return;
    const list = PHONE_STAGES();
    setPhoneStage(t.dataset.stage, Math.sign(list.indexOf(t.dataset.stage) - list.indexOf(phoneStage)), true);
  });
  $('stage-tabs').addEventListener('keydown', function (ev) {
    const t = ev.target.closest('[data-stage]');
    if (!t || ['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(ev.key) < 0) return;
    ev.preventDefault();
    const list = PHONE_STAGES(), i = list.indexOf(t.dataset.stage);
    const j = ev.key === 'Home' ? 0 : ev.key === 'End' ? list.length - 1 : Math.max(0, Math.min(list.length - 1, i + (ev.key === 'ArrowRight' ? 1 : -1)));
    setPhoneStage(list[j], Math.sign(j - i), true);
  });

  // ---------- the drafted sheet (one SVG behind the page) ----------
  // Geometry is measured from the board as it stands (rounded to half pixels by SH.sheetSvg), and the irregular line ends
  // are hashed from fixed ids, so the markup is identical from one refresh to the next until the layout itself changes.
  // Construction lines, centre lines and the dimension follow the desktop board; narrow screens keep only the border and marks.
  let lastSheet = '';
  function renderSheet(model) {
    if (FXS.shaking()) return;
    const app = $('app'), a = app.getBoundingClientRect();
    const g = { w: app.offsetWidth, h: app.offsetHeight };
    const badges = Array.from($('board').querySelectorAll('.col .badge'));
    const tr = $('board').querySelector('.trough'), score = $('h-score');
    if (isPhone()) {
      // Phone: the stage tabs are the stations; the open column is the trough.
      const tabs = Array.from($('stage-tabs').querySelectorAll('.badge'));
      const open = $('board').querySelector('.col.on .trough, .col.on .bin');
      if (tabs.length && open && open.clientHeight) {
        const y = function (r, k) { return r[k] - a.top; };
        const t = open.getBoundingClientRect(), b0 = tabs[0].getBoundingClientRect();
        const x = function (el) { const r = el.getBoundingClientRect(); return r.left - a.left + r.width / 2; };
        g.layout = 'phone';
        g.hudBase = y(score.getBoundingClientRect(), 'bottom');
        g.routeY = y(b0, 'top') + b0.height / 2;
        g.troughTop = y(t, 'top'); g.troughBottom = y(t, 'bottom');
        g.marginL = t.left - a.left; g.marginR = t.right - a.left;
        g.stations = tabs.map(function (el) { return { id: el.closest('[data-stage]').dataset.stage, x: x(el) }; });
        g.open = g.stations.find(function (st) { return st.id === phoneStage; }) || null;
      }
    } else if (getComputedStyle($('perks')).position === 'fixed' && tr && badges.length) {
      const y = function (r, k) { return r[k] - a.top; };
      const t = tr.getBoundingClientRect(), b0 = badges[0].getBoundingClientRect();
      g.hudBase = y(score.getBoundingClientRect(), 'bottom');
      g.routeY = y(b0, 'top') + b0.height / 2;
      g.troughTop = y(t, 'top'); g.troughBottom = y(t, 'bottom');
      g.marginL = t.left - a.left; g.marginR = g.w - (g.marginL);
      g.stations = badges.map(function (el) { const r = el.getBoundingClientRect(); return { id: el.closest('.col').dataset.stage, x: r.left - a.left + r.width / 2 }; });
      if (model.neck) {
        const nt = $('board').querySelector('[data-stage="' + model.neck.st.id + '"] .trough').getBoundingClientRect();
        g.dim = { id: 'slots-' + model.neck.st.id, x1: nt.left - a.left, x2: nt.right - a.left, y: y(nt, 'bottom'), label: model.neck.slots + (model.neck.slots === 1 ? ' SLOT' : ' SLOTS') };
      }
    }
    const svg = SH.sheetSvg(g);
    if (svg !== lastSheet) { $('sheet').innerHTML = svg; lastSheet = svg; }
  }

  // A held Enter or Space on a Job tile is one Follow Up. The keyboard's auto-repeat sends more keydowns, and a button
  // clicks again on each repeated Enter, so repeats are cancelled here. Mouse clicks and taps send no keydowns.
  $('board').addEventListener('keydown', function (ev) {
    if ((ev.key !== 'Enter' && ev.key !== ' ') || !ev.target.closest) return;
    const follow = ev.target.closest('[data-follow-up]');
    if (ev.repeat) { if (follow || ev.target.closest('[data-intake-pad]')) ev.preventDefault(); return; }
    // With Steady Hand the key works like a press: it counts as it goes down, and then it holds.
    if (!follow || ev.ctrlKey || ev.altKey || ev.metaKey || !state || !E.holdRules(state)) return;
    ev.preventDefault();
    if (drag || !$('overlay').hidden || Date.now() < boardGuardUntil) return;
    keyDown = ev.key;
    startHold(follow, 'key', 0, 0);
    followTile(follow, null);
  });
  // One Follow Up on a Job tile. at: where the press landed, or null from the keyboard.
  function followTile(follow, at) {
    const r = E.followUp(state, follow.dataset.followUp, Date.now(), follow.dataset.followStage);
    message = r.ok ? '' : r.reason; // success feedback is the pop; failure reasons stay in the status line
    if (r.ok) countClick(r, follow, at, at ? 'mouse' : 'keyboard');
    render();
  }
  // A click that landed: into the stats, and its number over the tile (follow: null when the Job is not drawn).
  function countClick(r, follow, at, source) {
    // Redline Party: the click's work on the other Jobs it reached counts with it, and each shows its own number.
    const also = r.also || [];
    const up = function (id) { const j = E.jobById(state, id); return !!j && j.special === 'golden'; };
    ST.onFollowUp(state, source, also.reduce(function (a, x) { return a + x.workDays; }, r.workDays), Date.now(), clickWindow);
    if (!follow || !follow.offsetParent) return; // a phone shows another milestone
    if (source === 'held') { // each in the free band of its own card
      heldNumber(follow, hitText(r));
      also.forEach(function (x) { const el = workingTile(x.jobId); if (el) heldNumber(el, hitText(x)); });
      return;
    }
    // Position before render(): a finished stage can move the card to another column.
    const kind = function (x) { return !x.hit ? '' : up(x.jobId) ? 'gold' : 'hit'; }, damage = kind(r);
    const pops = [handNumber(follow, hitText(r), at, damage)];
    if (damage) {
      const b = follow.getBoundingClientRect(), hit = { x: at ? at.x : b.left + b.width / 2, y: at ? at.y : b.top + b.height / 3 };
      if (damage === 'gold') goldHits[r.jobId] = hit; else bossHit = hit;
    }
    also.forEach(function (x) { const el = workingTile(x.jobId); if (el) pops.push(handNumber(el, hitText(x), null, kind(x))); });
    if (hold) { hold.pops = pops.filter(Boolean); } // this press may become a hold
  }
  const NUMBER_RISE = 36; // styles.css fx-rise
  // The numbers of held clicks rise inside the held card, in the band between the Job's name and its bottom row: in as many lanes
  // as fit side by side, one lane after the other, and just fast enough that a number has made room when the next one starts in
  // its lane. So they never meet at 5 a second, and never leave the card.
  const HELD_LINE = 14, HELD_ROOM = 19, HELD_LONGEST = 900; // px high (styles.css .fx-bubble.held); px between two in a lane; ms
  let heldBands = {}; // Job -> { box, until, n, last: each lane's last number, when }
  const meets = function (a, b) { return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; };
  function bandsNow() { const now = Date.now(); return Object.keys(heldBands).map(function (id) { return heldBands[id]; }).filter(function (b) { return b.until > now; }); }
  // Where a rising number passes. A number of an automatic click that would cross a band in use is not shown (its robot still swings).
  function pathOf(el) { const x = parseFloat(el.style.left), y = parseFloat(el.style.top), w = el.offsetWidth / 2; return { left: x - w, right: x + w, top: y - el.offsetHeight - NUMBER_RISE, bottom: y }; }
  // On a Special Job the band is its drawing, between the name and the bars; on the "Bring in a Job" pad, the row of its plus sign.
  function bandOf(tile) {
    const o = tile.getBoundingClientRect(), box = function (el) { return el.getBoundingClientRect(); };
    if (tile.dataset.intakePad !== undefined) return { left: o.left + 4, right: o.right - 4, top: o.top + 5, bottom: box(tile.querySelector('.cp-plus')).bottom, lanes: 2 };
    const name = box(tile.querySelector('.t-name')), foot = tile.querySelector('.t-foot'), draw = foot ? null : tile.querySelector('.t-draw');
    const off = foot ? 0 : new DOMMatrixReadOnly(getComputedStyle(tile).transform).m42, room = foot ? 1 : 5; // a Special Job's tile jolts at each hit: measured where it comes to rest, with room for the jolt
    return { left: o.left + 4, right: o.right - 4, top: name.bottom - off + room, bottom: foot ? box(foot).top - 1 : draw && draw.nextElementSibling ? box(draw.nextElementSibling).top - off - room : o.bottom - off - 8 };
  }
  const bandUsed = function (id, now) { return heldBands[id] && heldBands[id].until > now ? heldBands[id] : { n: 0, last: [] }; };
  const lanesIn = function (box, el) { return box.lanes || Math.max(1, Math.min(3, Math.floor((box.right - box.left) / (el.offsetWidth + 8)))); };
  // 26.0: the numbers of clicks by hand (a press or a key) rise in the same band, in the free lane nearest the press. With no free
  // lane the number is left out; the click counts all the same. All of a band rise at one speed, so a lane free at the start stays free.
  const HAND_LIFE = 700, HAND_LEAST = 450; // ms: quicker in a low card, so that its lanes are free again for the next clicks
  // damage (26.1): 'hit' (an Escalation's HP coming off, white) or 'gold' (a Golden Job's bonus; it grows with the meter).
  function handNumber(tile, text, at, damage) {
    const id = tile.dataset.followUp || 'pad', now = Date.now(), box = bandOf(tile), b = bandUsed(id, now);
    if (!text || bubbles.some(function (el) { return el.classList.contains('reveal') && meets(pathOf(el), box); })) return null;
    const el = document.createElement('div');
    el.className = 'fx-bubble hand' + (damage ? ' hit' + (damage === 'gold' ? ' gold' : '') + (reducedMotion() ? ' still' : '') : ''); el.dataset.test = 'hand-bubble'; el.textContent = text;
    if (damage) el.style.fontSize = Math.round(damage === 'gold' ? 16 + 4 * goldShare : 19) + 'px';
    fxLayer.appendChild(el);
    const lanes = lanesIn(box, el), wide = (box.right - box.left) / lanes, half = el.offsetWidth / 2, high = el.offsetHeight, rise = Math.max(0, box.bottom - box.top - high);
    const others = bubbles.filter(function (o) { return o.classList.contains('hand') || o.classList.contains('held'); }).map(function (o) { return o.getBoundingClientRect(); }).filter(function (o) { return meets(o, box); });
    const near = at ? at.x : box.left + wide * (b.n % lanes + .5);
    const x = Array.from({ length: lanes }, function (_, i) { return box.left + wide * (i + .5); }).sort(function (p, q) { return Math.abs(p - near) - Math.abs(q - near); })
      .find(function (c) { const start = { left: c - half - 3, right: c + half + 3, top: box.bottom - high - 3, bottom: box.bottom }; return !others.some(function (o) { return meets(o, start); }); });
    if (x === undefined) { el.remove(); return null; }
    bubbles.filter(function (o) { return o.classList.contains('auto') && meets(pathOf(o), box); }).forEach(removeBubble);
    b.life = others.length && b.life ? b.life : Math.max(HAND_LEAST, Math.min(HAND_LIFE, rise / HELD_ROOM * lanes * 100));
    el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(box.bottom) + 'px';
    el.style.setProperty('--rise', -Math.round(rise) + 'px'); if (!reducedMotion()) el.style.animationDuration = Math.round(b.life) + 'ms';
    b.n++; b.box = box; b.until = now + HELD_LONGEST; heldBands[id] = b;
    FB.pushCapped(bubbles, el).forEach(function (old) { old.remove(); });
    el.addEventListener('animationend', function () { removeBubble(el); }); setTimeout(function () { removeBubble(el); }, 1500);
    return el;
  }
  function heldNumber(tile, text) {
    const id = tile.dataset.followUp, rules = E.holdRules(state), now = Date.now(), box = bandOf(tile), b = bandUsed(id, now);
    if (!text || bubbles.some(function (el) { return el.classList.contains('reveal') && meets(pathOf(el), box); })) return; // what a Job has just shown comes first
    if (hold && hold.pops) { hold.pops.forEach(removeBubble); hold.pops = null; }
    bubbles.filter(function (el) { return el.classList.contains('auto') && meets(pathOf(el), box); }).forEach(removeBubble);
    const el = document.createElement('div');
    el.className = 'fx-bubble held'; el.dataset.test = 'held-bubble'; el.textContent = text; fxLayer.appendChild(el);
    const lanes = lanesIn(box, el), lane = b.n % lanes, wide = (box.right - box.left) / lanes, rise = Math.max(0, box.bottom - box.top - HELD_LINE);
    const life = Math.min(HELD_LONGEST, rise / HELD_ROOM * lanes * 1000 / rules.perSecond);
    if (b.last[lane] && now - b.last[lane].at < b.last[lane].room * .8) removeBubble(b.last[lane].el); // a page that was held up
    el.style.left = Math.round(box.left + wide * (lane + .5)) + 'px'; el.style.top = Math.round(box.bottom) + 'px';
    el.style.setProperty('--rise', -Math.round(rise) + 'px'); if (!reducedMotion()) el.style.animationDuration = Math.round(life) + 'ms';
    bubbles.filter(function (o) { return o.classList.contains('hand') && meets(o.getBoundingClientRect(), box); }).forEach(removeBubble); // a click's number just before the hold
    b.last[lane] = { el: el, at: now, room: life * HELD_ROOM / Math.max(1, rise) }; b.life = life; b.n++; b.box = box; b.until = now + HELD_LONGEST; heldBands[id] = b;
    FB.pushCapped(bubbles, el).forEach(function (old) { old.remove(); });
    el.addEventListener('animationend', function () { removeBubble(el); }); setTimeout(function () { removeBubble(el); }, 1500);
  }
  const workingTile = function (jobId) { return $('board').querySelector('[data-follow-up="' + jobId + '"]'); };

  // ---------- holding (Build 22, Steady Hand; the rules: design/hold-and-robots.md) ----------
  // A press that stays down on a working Job goes on clicking it: the press is a click of its own as it lands, and after
  // waitMs the held clicks follow (engine heldClick: half a click each, and they only speed up the Job). The hold belongs to the Job, wherever its tile is.
  // { state, by: a pointerId or 'key', job, stage, x, y, live: held clicks are landing (the outline), at: the next one is due, timer }
  let hold = null;
  let keyDown = null; // the key pressed on a Job tile, until it is let go
  function stopHold() {
    if (!hold) return;
    clearTimeout(hold.timer);
    hold = null;
  }
  function endHold() { if (hold) { stopHold(); render(); } }
  function canHold() { return !!state && hold.state === state && !passive && state.phase === 'running' && $('overlay').hidden; }
  function startHold(tile, by, x, y) {
    stopHold();
    const rules = E.holdRules(state);
    if (rules) hold = { state: state, by: by, job: tile.dataset.followUp, stage: tile.dataset.followStage, x: x, y: y, live: false, at: Date.now() + rules.waitMs, timer: setTimeout(holdStep, rules.waitMs) };
  }
  function holdStep() {
    const rules = hold && canHold() && E.holdRules(state);
    if (!rules) { endHold(); return; }
    let now = E.heldState(state, hold.job, hold.stage);
    if (now === 'gone') {
      if (!rules.next) { endHold(); return; }
      const next = E.nextToHold(state, hold.stage); // none yet: the hold waits for one
      if (next) {
        hold.job = next.id;
        now = E.heldState(state, next.id, hold.stage);
        const tile = hold.by === 'key' && workingTile(next.id);
        if (tile) tile.focus({ preventScroll: true });
      }
    }
    const live = now === 'work' && !E.standing(state), changed = live !== hold.live, period = 1000 / rules.perSecond;
    hold.live = live;
    hold.at = Math.max(hold.at + period, Date.now()); // a steady pace; a page that was held up does not catch up in a burst
    hold.timer = setTimeout(holdStep, Math.max(0, hold.at - Date.now()));
    if (live) {
      const r = E.heldClick(state, hold.job, Date.now(), hold.stage);
      if (r.ok) countClick(r, workingTile(hold.job), null, 'held');
    }
    if (live || changed) render();
  }
  ['pointerup', 'pointercancel'].forEach(function (t) { document.addEventListener(t, function (ev) { if (hold && ev.pointerId === hold.by) endHold(); }, true); });
  document.addEventListener('pointermove', function (ev) {
    if (hold && ev.pointerId === hold.by && ev.pointerType !== 'mouse' && Math.hypot(ev.clientX - hold.x, ev.clientY - hold.y) > E.holdRules(state).slip) endHold();
  }, true);
  window.addEventListener('blur', function () { keyDown = null; endHold(); });
  // The key: once down on a tile, its repeats and its release are only about the hold, wherever the focus is by then.
  document.addEventListener('keydown', function (ev) { if (ev.repeat && ev.key === keyDown) ev.preventDefault(); }, true);
  document.addEventListener('keyup', function (ev) {
    if (ev.key !== keyDown) return;
    keyDown = null;
    ev.preventDefault();
    if (hold && hold.by === 'key') endHold();
  }, true);
  // The "i" of a working tile on a touch screen: its details, as a long press shows them without Steady Hand. Never a click.
  $('board').addEventListener('click', function (ev) {
    const i = ev.target.closest('[data-info]'), tile = i && workingTile(i.dataset.info);
    if (tile) { tipPress = tile; tipDismissed = null; syncTip(); }
  });
  // One click on the "Bring in a Job" pad. at: where the press landed, or null from the keyboard.
  function pressPad(pad, at) {
    const b = pad.getBoundingClientRect(), r = E.padClick(state, Date.now());
    if (r.ok) {
      const x = at ? at.x : b.left + b.width / 2, y = at ? at.y : b.top + 20;
      if (r.job) { bubbles.filter(function (o) { return o.classList.contains('hand') && meets(o.getBoundingClientRect(), pad.getBoundingClientRect()); }).forEach(removeBubble); showBubble('New Job!', x, y); } else handNumber(pad, '+1', at);
      if (!reducedMotion()) FXS.sparks(x, y, r.job ? 22 : 5, 'var(--ms-cap)', r.job ? 150 : 70);
      message = r.job ? r.job.id + ' came in: ' + r.job.name + '.' : '';
    }
    render();
    // From the keyboard the focus goes on to the new Job, where the pad was.
    if (r.job && !at) { const t = $('board').querySelector('[data-follow-up="' + r.job.id + '"]'); if (t) t.focus(); }
  }
  // A press counts when it lands (mouse, pen and every finger), like a hit on a Rework: a finger that slides a little, a
  // second thumb and a tile that moves on before the button is let go all count, once. The click that follows is the same
  // press, so only a click without one (detail 0: Space, Enter, a screen reader) is a Follow Up too.
  $('board').addEventListener('pointerdown', function (ev) {
    const follow = ev.target.closest('[data-follow-up]'), pad = ev.target.closest('[data-intake-pad]');
    if (!(follow || pad) || ev.button !== 0 || drag || !state || !$('overlay').hidden || Date.now() < boardGuardUntil) return;
    const at = { x: ev.clientX, y: ev.clientY };
    if (pad) pressPad(pad, at); else { startHold(follow, ev.pointerId, at.x, at.y); followTile(follow, at); }
  });
  $('board').addEventListener('click', function (ev) {
    const follow = ev.target.closest('[data-follow-up]');
    if (follow && $('overlay').hidden) { if (ev.detail === 0) followTile(follow, null); return; }
    const pad = ev.target.closest('[data-intake-pad]');
    if (pad) { if (ev.detail === 0 && $('overlay').hidden) pressPad(pad, null); return; }
    const toggle = ev.target.closest('[data-queue-toggle]');
    if (toggle) {
      const id = toggle.dataset.queueToggle;
      if (openQueues.has(id)) openQueues.delete(id); else openQueues.add(id);
      render();
      const again = $('board').querySelector('[data-queue-toggle="' + id + '"]');
      if (again) again.focus();
      return;
    }
    const qp = ev.target.closest('[data-queue-pause]');
    if (qp) { openQueues.add(qp.dataset.queuePause); $('h-pause').click(); $('h-pause').focus(); return; }
  });

  // ---------- queue reordering: drag a grip, or focus it and use Up / Down / Home ----------
  // Moves use the engine's own reorder steps (up / down one place, or to the front), so the rules stay the engine's.
  function moveInQueue(jobId, to) {
    const job = E.jobById(state, jobId);
    if (!job) return { ok: false, reason: 'Unknown Job.' };
    let from = E.queueOrder(state, job.stage).indexOf(job);
    if (from < 0 || to === from) return { ok: false, same: true };
    if (to === 0) return E.reorder(state, jobId, 'front');
    let r = { ok: true };
    while (r.ok && from !== to) { r = E.reorder(state, jobId, to < from ? 'up' : 'down'); from += to < from ? -1 : 1; }
    return r;
  }
  function announceQueue(jobId) {
    const job = E.jobById(state, jobId);
    const order = job ? E.queueOrder(state, job.stage) : [];
    const p = order.indexOf(job) + 1;
    $('queue-status').textContent = p ? jobId + ' is now number ' + p + ' of ' + order.length + ' in the queue.' : '';
  }
  // Put focus back on a Job's grip after a re-render (opening the deck if the Job moved into it).
  function focusGrip(jobId) {
    let g = $('board').querySelector('[data-grip="' + jobId + '"]');
    const job = E.jobById(state, jobId);
    if (!g && job) { openQueues.add(job.stage); render(); g = $('board').querySelector('[data-grip="' + jobId + '"]'); }
    if (g) g.focus();
  }
  $('board').addEventListener('keydown', function (ev) {
    const g = ev.target.closest && ev.target.closest('[data-grip]');
    if (!g || drag) return;
    const dir = { ArrowUp: 'up', ArrowDown: 'down', Home: 'front' }[ev.key];
    if (!dir) return;
    ev.preventDefault();
    const id = g.dataset.grip;
    const r = E.reorder(state, id, dir);
    message = r.ok ? '' : r.reason;
    render();
    announceQueue(id);
    focusGrip(id);
  });
  // Drag: the lifted tile follows the pointer and a line shows where it will land; dropping moves the Job there. Pointer
  // events with capture, so a mouse, pen or touch all work; Escape or a cancelled pointer puts everything back. A grip
  // drags at once; on a touch screen a queued tile also drags after a hold (see the touch gestures below).
  $('board').addEventListener('pointerdown', function (ev) {
    const g = ev.target.closest('[data-grip]');
    if (!g || drag || ev.button !== 0 || !state || !E.canReorder(state)) return;
    const item = g.closest('[data-queue-item]'), col = g.closest('[data-stage]');
    if (!item || !col) return;
    ev.preventDefault();
    startDrag(g, item, col, ev.pointerId, ev.clientX, ev.clientY);
  });
  function startDrag(g, item, col, pointerId, x, y) {
    const r = item.getBoundingClientRect();
    const ghost = item.cloneNode(true);
    [ghost].concat(Array.from(ghost.querySelectorAll('*'))).forEach(function (el) { el.removeAttribute('data-test'); el.removeAttribute('id'); el.removeAttribute('data-tip'); });
    ghost.classList.add('drag-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px';
    const line = document.createElement('div');
    line.className = 'drop-line';
    line.hidden = true;
    document.body.append(ghost, line);
    item.classList.add('drag-source');
    try { g.setPointerCapture(pointerId); } catch (e) { /* the pointer is already gone */ }
    // The scroller to move when the pointer nears an edge: the open column on a phone, else the page.
    const scroller = isPhone() ? col.querySelector('.trough') : document.scrollingElement;
    drag = { id: item.dataset.queueItem, stage: col.dataset.stage, col: col, grip: g, item: item, ghost: ghost, line: line, x0: x, y0: y, lx: x, ly: y, pointerId: pointerId, moved: false, target: null,
      gl: r.left, gw: r.width,
      scroller: scroller, raf: requestAnimationFrame(dragScroll) };
    syncTip();
  }
  // Auto-scroll while dragging: near the top or bottom edge of the scroller (48px), it scrolls, faster nearer the edge, and
  // the drop line follows. Nothing moves where nothing can scroll (the desktop board fits the window).
  function dragScroll() {
    const d = drag;
    if (!d) return;
    const sc = d.scroller;
    if (sc && d.moved) {
      const page = sc === document.scrollingElement;
      const r = page ? { top: 0, bottom: window.innerHeight } : sc.getBoundingClientRect(), edge = 48;
      const v = d.ly < r.top + edge ? -Math.ceil((r.top + edge - d.ly) / 4) : d.ly > r.bottom - edge ? Math.ceil((d.ly - (r.bottom - edge)) / 4) : 0;
      if (v) { const before = sc.scrollTop; sc.scrollTop = before + Math.max(-16, Math.min(16, v)); if (sc.scrollTop !== before) dragUpdate(d.lx, d.ly); }
    }
    d.raf = requestAnimationFrame(dragScroll);
  }
  $('board').addEventListener('pointermove', function (ev) {
    if (!drag || ev.pointerId !== drag.pointerId) return;
    const dy = ev.clientY - drag.y0;
    let dx = ev.clientX - drag.x0;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    drag.moved = true;
    drag.lx = ev.clientX; drag.ly = ev.clientY;
    // The ghost follows the pointer but stays inside the screen's sides (4px margin covers its slight tilt).
    const vw = document.documentElement.clientWidth;
    dx = Math.max(4 - drag.gl, Math.min(vw - 4 - drag.gl - drag.gw, dx));
    drag.ghost.style.transform = 'translate(' + dx + 'px,' + dy + 'px) rotate(-1.5deg)';
    dragUpdate(ev.clientX, ev.clientY);
  });
  function dragUpdate(px, py) {
    // Where the Job would land, as a queue index (to). Above the divider (over the active area) means the front of the queue:
    // it plays next, once a slot frees up. Below it, the gap between queued tiles under the pointer. A drop that would change
    // nothing shows no indicator.
    const cr = drag.col.getBoundingClientRect();
    const none = function () { drag.target = null; drag.line.hidden = true; };
    if (px < cr.left - 24 || px > cr.right + 24) { none(); return; } // only within this stage
    const order = E.queueOrder(state, drag.stage).map(function (j) { return j.id; });
    const from = order.indexOf(drag.id), rest = order.filter(function (id) { return id !== drag.id; });
    const db = drag.col.querySelector('.q-divider').getBoundingClientRect();
    let to, top, left = db.left, width = db.width, label = '';
    if (py < db.bottom) { to = 0; top = db.bottom + 4; label = 'plays next'; }
    else {
      const items = Array.from(drag.col.querySelectorAll('.qtile[data-queue-item]')).filter(function (el) { return el !== drag.item; });
      if (!items.length) { none(); return; }
      let i = items.findIndex(function (el) { const b = el.getBoundingClientRect(); return py < b.top + b.height / 2; });
      if (i < 0) i = items.length;
      const ref = items[Math.min(i, items.length - 1)].getBoundingClientRect();
      to = i < items.length ? rest.indexOf(items[i].dataset.queueItem) : rest.indexOf(items[items.length - 1].dataset.queueItem) + 1;
      top = i < items.length ? ref.top - 4 : ref.bottom + 4;
      left = ref.left; width = ref.width;
    }
    // An Escalation waiting first in the queue keeps its place: the line goes under it, without "plays next".
    const boss = rest[0] ? E.specialView(state, E.jobById(state, rest[0])) : null;
    if (to === 0 && boss && boss.kind === 'escalation') {
      const el = drag.col.querySelector('.qtile[data-job="' + rest[0] + '"]');
      to = 1; label = ''; if (el) top = el.getBoundingClientRect().bottom + 4;
    }
    if (to === from || to < 0) { none(); return; }
    drag.target = { to: to };
    drag.line.hidden = false;
    if (label) drag.line.dataset.label = label; else delete drag.line.dataset.label;
    drag.line.style.cssText = 'left:' + left + 'px;width:' + width + 'px;top:' + Math.round(top - 1.5) + 'px';
  }
  function endDrag(apply) {
    const d = drag;
    if (!d) return;
    drag = null;
    cancelAnimationFrame(d.raf);
    d.ghost.remove(); d.line.remove(); d.item.classList.remove('drag-source');
    try { d.grip.releasePointerCapture(d.pointerId); } catch (e) { /* already released */ }
    if (apply && d.moved && d.target) {
      const r = moveInQueue(d.id, d.target.to); // to 0 uses the engine's move-to-front
      if (!r.same) { message = r.ok ? '' : r.reason; announceQueue(d.id); }
    }
    render();
  }
  $('board').addEventListener('pointerup', function (ev) { if (drag && ev.pointerId === drag.pointerId) endDrag(true); });
  $('board').addEventListener('pointercancel', function (ev) { if (drag && ev.pointerId === drag.pointerId) endDrag(false); });
  document.addEventListener('keydown', function (ev) { if (drag && ev.key === 'Escape') { ev.preventDefault(); endDrag(false); } }, true);
  // While a touch drags a tile, the page must not scroll under it (touch-action is decided when the finger lands).
  document.addEventListener('touchmove', function (ev) { if (drag) ev.preventDefault(); }, { passive: false });

  // ---------- touch gestures on the board (design/phone.md) ----------
  // Long-press an active tile (until Steady Hand), or a queued one while the week runs (LONG_PRESS_MS, cancelled by movement): its details, in place of the hover tooltip (the
  // press itself counted as it landed; the release does nothing more). A queued tile, held for HOLD_DRAG_MS while the queue can be reordered (paused or between
  // weeks): it lifts and drags like the grip; near the column's edges the column scrolls. On a phone, a sideways swipe on
  // the column (SWIPE_MIN px, clearly more sideways than down) opens the next or previous stage; up and down stays a scroll.
  const LONG_PRESS_MS = 500, HOLD_DRAG_MS = 400, MOVE_SLOP = 8, SWIPE_MIN = 50;
  let gesture = null, suppressClickUntil = 0, lastPointerType = 'mouse', lastInputKey = true;
  // A new press starts a new gesture: the click left over from the last one (some browsers send none after a long press) no
  // longer needs suppressing.
  document.addEventListener('pointerdown', function (ev) { lastPointerType = ev.pointerType || 'mouse'; suppressClickUntil = 0; lastInputKey = false; }, true);
  // 15.3: was the last input a key? A popup redrawn after a click or tap focuses its element without the keyboard ring.
  document.addEventListener('keydown', function () { lastInputKey = true; }, true);
  $('board').addEventListener('pointerdown', function (ev) {
    if (gesture) { clearTimeout(gesture.timer); gesture = null; }
    if (drag || ev.button !== 0 || !state || ev.target.closest('[data-grip]')) return;
    const touch = ev.pointerType !== 'mouse';
    if (!touch && !isPhone()) return;
    gesture = { id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY, swipe: false, timer: 0, done: false, pan: null };
    // 18.0: a queued tile that cannot be dragged now (the week is running) shows its details too: a Job an issue sent back
    // waits in a queue, and its notes say so.
    // With Steady Hand a working tile holds instead (its "i" shows the details).
    const tile = touch && ev.target.closest((E.holdRules(state) ? '' : '.job-follow, ') + '.qtile:not([data-queue-item])');
    const qitem = touch && ev.target.closest('.qtile[data-queue-item]');
    // A draggable queued tile has touch-action none (styles.css), or the browser would take a held finger for a scroll and
    // cancel the drag; so an up-and-down move that is not a hold scrolls the column here instead.
    if (qitem) gesture.pan = isPhone() ? qitem.closest('.trough') : document.scrollingElement;
    if (tile) gesture.timer = setTimeout(function () { longPress(tile); }, LONG_PRESS_MS);
    else if (qitem && E.canReorder(state)) {
      const jobId = qitem.dataset.queueItem;
      gesture.timer = setTimeout(function () {
        // The board may have redrawn the tile during the hold: find it again by its Job.
        const g = gesture, item = qitem.isConnected ? qitem : $('board').querySelector('.qtile[data-queue-item="' + jobId + '"]');
        const col = item && item.closest('[data-stage]');
        if (!g || !col || !E.canReorder(state) || drag) return;
        g.done = true;
        startDrag(item, item, col, g.id, g.x, g.y); // it follows (and the column auto-scrolls) once the finger moves
        drag.ghost.style.transform = 'rotate(-1.5deg)';
      }, HOLD_DRAG_MS);
    }
  });
  // The board is redrawn when anything in it changes: the held tile is found again by its Job (a queued one's active
  // tile, once it starts; an active one the press itself moved on).
  function sameTile(el) {
    if (!el || el.isConnected || !el.matches('.qtile[data-job], .job-follow')) return el;
    const id = el.dataset.job || el.dataset.followUp;
    const now = $('board').querySelector('.qtile[data-job="' + id + '"], .job[data-job="' + id + '"] > .job-follow');
    return now && now.offsetParent ? now : null; // null: it moved to a column the phone does not show
  }
  function longPress(pressed) {
    const tile = sameTile(pressed);
    if (!gesture || !tile || !tile.isConnected) return;
    gesture.done = true;
    tipPress = tile; tipDismissed = null;
    syncTip();
  }
  $('board').addEventListener('pointermove', function (ev) {
    const g = gesture;
    if (!g || ev.pointerId !== g.id || drag) return;
    const py = g.y;
    g.x = ev.clientX; g.y = ev.clientY;
    const dx = g.x - g.x0, dy = g.y - g.y0;
    if (g.timer && Math.abs(dx) + Math.abs(dy) > MOVE_SLOP) { clearTimeout(g.timer); g.timer = 0; }
    if (g.pan && !g.timer && !g.done && !g.swipe && Math.abs(dy) > MOVE_SLOP) g.pan.scrollTop -= g.y - py;
    if (!g.swipe && !g.done && isPhone() && Math.abs(dx) > 14 && Math.abs(dx) > 1.4 * Math.abs(dy)) g.swipe = true;
  });
  $('board').addEventListener('pointerup', function (ev) {
    const g = gesture;
    if (!g || ev.pointerId !== g.id) return;
    clearTimeout(g.timer);
    gesture = null;
    const dx = ev.clientX - g.x0, dy = ev.clientY - g.y0;
    if (g.swipe && Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > 1.4 * Math.abs(dy)) {
      suppressClickUntil = Date.now() + 500;
      const list = PHONE_STAGES(), i = list.indexOf(phoneStage), j = i + (dx < 0 ? 1 : -1);
      if (j >= 0 && j < list.length) setPhoneStage(list[j], dx < 0 ? 1 : -1, false);
    } else if (g.done || g.swipe) suppressClickUntil = Date.now() + 500;
  });
  $('board').addEventListener('pointercancel', function (ev) { if (gesture && ev.pointerId === gesture.id) { clearTimeout(gesture.timer); gesture = null; } });
  // The click that ends a swipe, a long-press or a hold-drag does nothing.
  $('board').addEventListener('click', function (ev) {
    if (Date.now() < suppressClickUntil) { suppressClickUntil = 0; ev.preventDefault(); ev.stopImmediatePropagation(); }
  }, true);
  // A long press on a touch screen must not open the browser's own menu over a tile.
  $('board').addEventListener('contextmenu', function (ev) { if (lastPointerType !== 'mouse' && ev.target.closest('.tile, .qtile')) ev.preventDefault(); });

  // ---------- popups: one frame for every popup (design/components/PopupFrame, design/boards/popup-*.html) ----------
  function overlayMode() {
    if (screen) return screen.mode;
    if (!state) return null;
    if (issueHold) return 'issue-result';
    if (state.issue) return 'issue';
    if (state.phase === 'opening') return state.opening.keep ? 'keep' : 'opening';
    if (hasReport() && reportMinimized) return null;
    if (state.phase === 'ready' && hasReport()) return 'week-ready';
    if (state.phase === 'draft') {
      if (reserveAsk !== null && (!state.draft.offered[reserveAsk] || !state.cardReserve.card || !E.reservesLeft(state))) reserveAsk = null;
      return replaceOffer !== null ? 'replace' : upgradeView ? 'upgrade' : reserveAsk !== null ? 'reserve-replace' : 'draft';
    }
    if (state.phase === 'recap' && !recapHidden) return 'recap';
    return null;
  }

  function resultBadge(r) {
    // One line per row (14.0 finish): MET, or the shortfall as a negative number (the words for screen readers and the tooltip).
    if (r.met) return '<b class="result met">MET</b>';
    const by = fmt(r.target - r.rawPassings);
    return '<b class="result missed" title="Missed by ' + by + '"><span aria-hidden="true">−' + by + '</span><span class="sr-only">Missed by ' + by + '</span></b>';
  }

  // PopupFrame: the same size and place for every popup (popup-w x popup-h, centred over the dimmed board; on a phone the
  // screen minus 24px). A fixed header (label line, title, optional counter on the right), a body that scrolls inside the
  // frame, and a fixed action bar: secondary actions on the left, tools after a thin divider, exactly one primary action on
  // the right. Drafted like the board panels: four strokes and two section lines hashed from the popup's name (SH.frame,
  // SH.rule), so they never move. Nothing a popup shows changes the frame's size.
  // p: { id, label, title, counter, body, fill (the body holds tabs and a panel that sizes or scrolls by itself),
  //      secondary, tools, primary }
  // 16.1: the large popups are drawing sheets: a title-block corner with a fixed sheet reference per kind, and a
  // section-cut arrow at one edge (side seeded by the kind), level with the content. Letter and sheet are fixed per kind.
  const SHEET_REFS = { 'week-ready': ['A', 2], draft: ['A', 3], upgrade: ['B', 4], tree: ['C', 7], stats: ['D', 9], history: ['E', 10], menu: ['F', 12] };
  function sheetMarks(id) {
    const ref = SHEET_REFS[id];
    if (!ref) return { head: '', cut: '' };
    const side = SH.stream('section-cut:' + id)(0, 1) < 0.5 ? 'l' : 'r';
    return {
      head: '<span class="pf-sht" data-test="drawing-ref" aria-hidden="true">SHT ' + ref[1] + ' / 12</span>',
      cut: '<span class="pf-cut ' + side + '" data-test="section-cut" aria-hidden="true"><svg width="34" height="22" viewBox="0 0 34 22">' +
        '<circle cx="11" cy="11" r="10"/><path d="M1 11 H21"/><text x="11" y="8.6" text-anchor="middle">' + ref[0] + '</text><text class="n" x="11" y="18.6" text-anchor="middle">' + ref[1] + '</text>' +
        '<path class="ar" d="M21 11 H32 M28 8 L32 11 L28 14"/></svg></span>'
    };
  }
  function popupHtml(p) {
    const tools = (p.tools || []).filter(Boolean), sm = sheetMarks(p.id);
    return SH.frame('popup:' + p.id, { pencil: true, cut: true }) +
      '<header class="pf-head" data-test="popup-header"><div class="pf-titles"><span class="label pf-label">' + p.label + '</span><h2 id="dlg-title">' + p.title + '</h2></div>' +
      (p.counter ? '<div class="pf-counter" data-test="popup-counter">' + p.counter + '</div>' : '') + SH.rule('head:' + p.id) + sm.head + '</header>' + sm.cut +
      '<div class="pf-body' + (p.fill ? ' pf-fill' : '') + '" data-test="popup-body">' + p.body + '</div>' +
      '<footer class="pf-bar" data-test="action-bar">' + SH.rule('bar:' + p.id) + '<div class="pf-left">' + (p.secondary || []).filter(Boolean).join('') +
      (tools.length ? '<span class="pf-div" aria-hidden="true"></span>' + tools.join('') : '') + '</div>' + (p.primary || '') + '</footer>';
  }
  function counter(label, value) { return '<span class="label">' + esc(label) + '</span><b>' + value + '</b>'; }
  function tokensCounter() { return counter('Tokens', state.tokens + ' / ' + E.maxTokens(state)); } // the bank limit (Long-Range Plan raises it)
  // Action-bar buttons. attrs is attribute text written by this file (hooks and data-* actions).
  const secBtn = function (attrs, text) { return '<button type="button" class="ghost" ' + attrs + '>' + text + '</button>'; };
  const primaryBtn = function (attrs, text) { return '<button type="button" class="pf-primary" data-test-primary ' + attrs + '>' + text + '</button>'; };
  // The primary of a choice popup: disabled and named for what to do until a card is selected, then named for the action.
  const confirmBtn = function (hook, idle) { return primaryBtn('data-test="' + hook + '" data-confirm data-idle="' + esc(idle) + '" disabled', esc(idle)); };

  // ---------- choice cards: perks and Safe / Risky as playing cards ----------
  // Select, then confirm: a click (or Enter / Space) selects a card; it lifts and gets a "Selected" tab, the others dim, and
  // the primary button names the action. A double click only selects (18.1). Arrow keys (and Home / End) move the
  // selection; Enter on the selected card confirms it. Nothing is selected when a popup opens. The selection is view state
  // only (the upgrade view keeps it in upgradeSel, which the save already carried).
  let choiceSel = null, choiceKey = '', choiceAction = '', detailInView = '';
  // The report's body view: 'cards' (the report itself), 'equipped', 'settlement', 'issues' or 'breakdown' (year end). View state only.
  let reportView = 'cards';
  // Attributes that give a perk card the shared perk tooltip (full effect, Trigger, and when a one-shot expires).
  const perkTipAttrs = function (card, slot) {
    return ' aria-describedby="perk-tip" data-perk="' + esc(card.familyId) + '" data-rarity="' + esc(card.rarity || '') + '" data-slot="' + (slot || 'permanent') + '"' +
      (card.weeks ? ' data-weeks="' + card.weeks + '"' : '');
  };
  // The bookmark on a Reserve button (Construction Manager, R9 boards).
  const BOOKMARK = '<svg aria-hidden="true" width="12" height="14" viewBox="0 0 12 14"><path d="M2 1 H10 V13 L6 10 L2 13 Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  // ONE CARD FACE (15.1; design-system.md, "Perk cards"): every perk card the game draws, except the small cards of the
  // hands (miniCard), is this face: the tier letter and rarity (FC · Scoring for a Fiscal Close card) and the milestone
  // on top, the card's drawing on graph paper, the name, what it does, and how long it lasts. S and Fiscal Close cards are
  // the same face with their own colours. Nothing on it shrinks to fit: the card is as tall as its text (a grid row takes
  // its tallest card). On a phone each card leans by its own small angle (cardTilt; straight when selected or pressed).
  // o: { as: 'choice' (default when value is given) | 'static' | 'tip', value, hook, action, slot ('permanent' | 'next' |
  //      'active' | 'used' | 'reserved'), week (used), effect (html replacing the effect line), stamp (Replace's REPLACED
  //      stamp), reserved (Construction Manager's RESERVED stamp) }
  // Build 16 (design-system.md, "Card face"): the drawing's window is taller and the name and effect sit centred between
  // it and the Lasts line. The end rewards mark a card: +1 TIER (it rose a tier when dealt or reserved), a CHAMPION tag
  // (the Fiscal Close card Fiscal Close Champion guarantees), RESERVED, and a "2 wk" chip on a week card that lasts two
  // weeks (Ribbon Cutting; "1 wk" in its second week).
  function cardFace(card, o) {
    const d = E.describeCard(state, card), f = E.family(state, card.familyId);
    const letter = d.rarity || 'FC';
    const week = d.duration !== 'Permanent perk';
    const slot = o.slot || (week ? 'next' : 'permanent');
    const w = weekRun(card, slot, o.value !== undefined || slot === 'reserved');
    const steps = lastsWordings(slot, w, week, card, o.week), lasts = steps[0];
    // A stacking or streak card in play shows its running count (the hover face, the phone details, the Equipped tab).
    const count = o.value === undefined && slot === 'permanent' ? E.cardCounter(state, card) : null;
    const inner = SH.cardFrame(card.familyId + ':' + (card.rarity || 'F')) + '<span class="pc-top"><span class="ix"><span class="ix-l">' + letter + starMark(d, true) + '</span><span class="ix-n">' + esc(d.rarityName) + '</span></span>' +
      '<span class="pc-stage label' + (/\s/.test(d.stage) ? ' two' : '') + '">' + esc(d.stage) + '</span></span>' + // two: it wraps (phone CSS)
      '<span class="pc-win">' + (f.signature ? PA.portrait(f.signature) : SH.art(f.kind === 'fiscal' ? 'fiscal' : f.stage)) + '</span>' +
      '<span class="pc-mid"><span class="pc-name">' + esc(FB.nameBreaks(d.name)) + '</span>' +
      '<span class="pc-eff">' + (o.effect || esc(d.effect)) + '</span>' + (count ? '<span class="pc-count" data-test="card-counter">' + esc(count) + '</span>' : '') + '</span>' +
      '<span class="pc-ft"' + (steps.length > 1 ? ' data-lasts="' + esc(steps.join('|')) + '"' : '') + '><span class="label">Lasts</span><span class="fv">' + esc(lasts) + '</span>' +
      (w ? '<span class="wk-chip" data-test="card-weeks">' + w + ' wk</span>' : '') + '<span class="ix-l ix2" aria-hidden="true">' + letter + '</span></span>' +
      (card.champion ? '<span class="added-tag champ" data-test="card-champion" aria-hidden="true">CHAMPION</span>' : '') +
      (o.reserved ? '<span class="cstamp res" data-test="card-reserved-stamp" aria-hidden="true">RESERVED</span>' : '') +
      (card.up ? '<span class="cstamp up' + (o.reserved ? ' low' : '') + '" data-test="card-tier-stamp" aria-hidden="true">+1 TIER</span>' : '');
    const cls = 'pcard r-' + (d.rarity || 'F') + (f.signature ? ' sign' : '');
    const tilt = ' style="--tilt:' + cardTilt(card.familyId) + 'deg"';
    const marks = (d.star ? ' Star card: offered about a third as often.' : '') + (o.reserved ? ' Reserved.' : '') + (card.up ? ' Rose a tier.' : '') + (card.champion ? ' Champion: the guaranteed Fiscal Close card.' : '');
    const label = esc((d.rarity ? d.rarityName : 'Fiscal Close scoring') + (f.signature ? ' signature card: ' : ' perk: ') + d.name + '. ' + (f.signature ? '' : d.stage + '. ') + d.effect + (count ? ' Now: ' + count + '.' : '') + ' Lasts: ' + lasts + (w ? ', ' + w + (w === 1 ? ' week' : ' weeks') : '') + '.' + marks);
    const attrs = ' data-perk-face="' + esc(card.familyId) + '" data-rarity="' + esc(card.rarity || '') + '"' + (w ? ' data-weeks="' + w + '"' : '');
    if (o.as === 'tip') return '<div class="' + cls + '"' + attrs + ' data-test="tip-card">' + inner + '</div>';
    if (o.as === 'static' || o.value === undefined) return '<div class="' + cls + '" tabindex="0" role="group" aria-label="' + label + '"' + (o.hook ? ' data-test="' + o.hook + '"' : '') + attrs + tilt + '>' + inner + '</div>';
    return '<button type="button" class="' + cls + '" role="radio" aria-checked="false" tabindex="-1" data-test="' + o.hook + '" data-choice="' + esc(o.value) +
      '" data-action="' + esc(o.action) + '" data-rarity-letter="' + letter + '" aria-label="' + label + '"' + attrs + tilt + '>' + inner +
      (o.stamp ? '<span class="strike" aria-hidden="true"></span><span class="stamp" data-test="replaced-stamp" aria-hidden="true">REPLACED</span>' : '') +
      '<span class="selt" data-test="selected-tab" aria-hidden="true">Selected</span></button>';
  }
  // Cards v2 (rule 11): a star card's small star after its tier letter, in the rarity colour (the fonts have no star).
  function starMark(d, hook) { return d.star ? '<span class="ix-star"' + (hook ? ' data-test="card-star"' : '') + '>' + FB.icon('star') + '</span>' : ''; }
  // The Lasts line's wordings, longest first. The line never wraps and its text never shrinks: fitLasts shows the first
  // wording that fits the card's width on one line (like the phone clock). With a weeks chip the chip carries the count, so
  // the last step is no wording at all ("LASTS [2 wk]"). A shortened line keeps the full wording as its title.
  function lastsWordings(slot, w, week, card, usedWeek) {
    let ws;
    const ready = E.describeCard(state, card).duration === 'Ready until used';
    if (ready && slot !== 'used') ws = ['Ready until used', 'Until used', 'Ready'];
    else if (slot === 'permanent' || (slot === 'reserved' && !week)) ws = ['Permanent'];
    else if (slot === 'used') {
      const l = FB.weekLabel(state.config, usedWeek);
      ws = ['Used in ' + l, 'Used ' + l.replace(/^(\S{3})\S* Week /, '$1 Wk '), 'Used'];
    } else if (slot === 'active') ws = [w === 2 ? 'This week and next' : 'This week only', 'This week', 'This wk'];
    else if (slot === 'reserved' || (w === 2 && card.weeks === undefined)) ws = ['Week card'];
    else ws = [w === 2 ? 'Next two weeks' : 'Next week only', 'Next week', 'Next wk'];
    if (w) ws.push('');
    return ws.filter(function (x, i) { return ws.indexOf(x) === i; });
  }
  // After cards are drawn under root: fit their Lasts lines, then place their drafting marks.
  // The marks are placed again once the layout has settled (classes set after the drawing can move the cards).
  function afterCards(root) {
    fitNames(root); fitLasts(root); placeMarks(root); placeCut(root);
    if (root && !root.dataset.marksQueued) {
      root.dataset.marksQueued = '1';
      requestAnimationFrame(function () { delete root.dataset.marksQueued; fitNames(root); fitLasts(root); placeMarks(root); placeCut(root); });
    }
  }
  // 16.1: a card name keeps a word's hyphenation points only where the word cannot fit on a line by itself at that card
  // size (FB.fitNameBreaks), so whole words wrap first. The drawn name (all its points) is kept in data-name-src and each
  // pass starts from it, so a resize can bring points back. Words are measured on an unrotated copy of the name's font
  // (a phone card leans, a hand card fans out), against the name's own width.
  let nameProbe = null;
  function fitNames(root) {
    if (!root) return;
    Array.prototype.forEach.call(root.querySelectorAll('.pc-name, .chip .perk-name'), function (el) {
      const src = el.dataset.nameSrc || el.textContent;
      if (src.indexOf('\u00AD') < 0) return;
      el.dataset.nameSrc = src;
      if (!el.getClientRects().length) return;
      const cs = getComputedStyle(el);
      let room = parseFloat(cs.width);
      if (cs.boxSizing === 'border-box') room -= parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
      if (!nameProbe) {
        nameProbe = document.createElement('span');
        nameProbe.setAttribute('aria-hidden', 'true');
        nameProbe.style.cssText = 'position:fixed;left:-9999px;top:0;visibility:hidden;white-space:pre;pointer-events:none';
        document.body.appendChild(nameProbe);
      }
      ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontStretch', 'letterSpacing', 'wordSpacing', 'textTransform', 'fontKerning', 'fontFeatureSettings', 'fontVariantLigatures']
        .forEach(function (k) { nameProbe.style[k] = cs[k]; });
      el.textContent = FB.fitNameBreaks(src, function (w) { nameProbe.textContent = w; return nameProbe.getBoundingClientRect().width <= room + 0.25; });
    });
  }
  // 16.1 (design/design-system.md, "Corners"): a card face's drafting marks sit outside it, in the space round it. One that
  // would touch another card, a button or a label, another card's mark, or run out of the area that scrolls or clips the
  // card, is drawn smaller (mk-sm), else skipped (mk-off). Measured once per drawing (the layout decides, never chance);
  // the dimension mark's value is the card's width in px.
  function placeMarks(root) {
    if (!root) return;
    const shown = function (e) { return e.getClientRects().length && !e.closest('.tab-sizer'); }; // the sizer is an unseen copy
    const frames = Array.prototype.slice.call(root.querySelectorAll('.pcard > .cf')).filter(shown);
    if (!frames.length) return;
    const R = function (e) { return e.getBoundingClientRect(); };
    const hit = function (a, b, pad) { return a.left < b.right + pad && a.right > b.left - pad && a.top < b.bottom + pad && a.bottom > b.top - pad; };
    // The hover card floats over the board: the hand under it counts too.
    const sel = '.pcard, .chip.mcard, .ocard, button, .res-since, .rd-label, h2, h3, .label, input';
    const obst = Array.prototype.slice.call(root.querySelectorAll(sel)).concat(root.id === 'perk-tip' ? Array.prototype.slice.call($('perks').querySelectorAll(sel)) : [])
      .filter(shown).map(function (e) { return { el: e, r: R(e) }; });
    const kept = [];
    frames.forEach(function (cf) {
      const card = cf.parentNode;
      if (!card.offsetWidth) return;
      const v = cf.querySelector('.mk-dimv');
      if (v) v.textContent = String(card.offsetWidth);
      let clip = null;
      for (let n = card.parentElement; n && n !== document.body; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
          const b = R(n), x = b.left + n.clientLeft, y = b.top + n.clientTop; // the visible area: no border, no scrollbar
          // 17.0 step 6: a box that scrolls counts its end padding as more room to scroll to, so a mark there made the
          // phone draft's report stack scroll sideways by 2-4px (with some cards' marks only): its right edge is the
          // content's edge.
          const scrolls = /(auto|scroll)/.test(cs.overflowX + cs.overflowY);
          clip = { left: x, top: y, right: x + n.clientWidth - (scrolls ? parseFloat(cs.paddingRight) || 0 : 0), bottom: y + n.clientHeight };
          break;
        }
      }
      const others = obst.filter(function (o) { return o.el !== card && !card.contains(o.el) && !o.el.contains(card); });
      Array.prototype.forEach.call(cf.querySelectorAll('.mk, .cf-cons'), function (m) {
        m.classList.remove('mk-sm', 'mk-off');
        // 17.0: a shrunk mark (scale) keeps its full layout box, and that box is what a scrolling ancestor counts: the
        // clip edge is checked with the full box, so a mark at the edge is skipped rather than shrunk (it made a phone
        // popup scroll sideways by 3px).
        const full = R(m);
        const out = function (r) { return clip && (r.left < clip.left - 0.5 || r.right > clip.right + 0.5 || r.top < clip.top - 0.5 || r.bottom > clip.bottom + 0.5); };
        const bad = function () {
          const r = R(m);
          if (!r.width && !r.height) return false;
          return out(r) || out(full) || others.some(function (o) { return hit(r, o.r, 2); }) || kept.some(function (k) { return hit(r, k, 1); });
        };
        if (bad()) {
          m.classList.add('mk-sm');
          if (bad()) { m.classList.remove('mk-sm'); m.classList.add('mk-off'); return; }
        }
        kept.push(R(m));
      });
    });
  }
  // A large popup's section-cut arrow sits outside its edge: skipped when the window leaves no room for it.
  function placeCut(root) {
    const c = root && root.querySelector(':scope > .pf-cut');
    if (!c) return;
    c.classList.remove('mk-off');
    const r = c.getBoundingClientRect();
    if (r.width && (r.left < 2 || r.right > innerWidth - 2)) c.classList.add('mk-off');
  }
  // Fit every card face's Lasts line under root (see lastsWordings). Measured from layout boxes (offsetLeft), so a phone
  // card's lean does not count; a face that is not laid out yet (a closed sheet) is fitted when it is shown.
  function fitLasts(root) {
    if (!root) return;
    root.querySelectorAll('.pc-ft[data-lasts]').forEach(function (ft) {
      if (!ft.offsetWidth) return;
      const fv = ft.querySelector('.fv'), ws = ft.dataset.lasts.split('|');
      const room = ft.clientWidth - parseFloat(getComputedStyle(ft).paddingRight) + 0.5;
      const end = function () {
        let r = 0;
        Array.prototype.forEach.call(ft.children, function (c) { if (!c.classList.contains('ix2') && c.offsetWidth) r = Math.max(r, c.offsetLeft + c.offsetWidth); });
        return r;
      };
      let pick = ws.length - 1;
      for (let i = 0; i < ws.length; i++) {
        fv.textContent = ws[i]; fv.hidden = !ws[i];
        if (end() <= room) { pick = i; break; }
      }
      fv.textContent = ws[pick]; fv.hidden = !ws[pick];
      if (pick) ft.title = 'Lasts: ' + ws[0]; else ft.removeAttribute('title');
      ft.dataset.lastsFit = String(pick); // for the tests
    });
  }
  // Ribbon Cutting: the weeks a week card runs for (its "2 wk" / "1 wk" chip), or 0 for a plain one-week card. A card in
  // play carries its weeks left (2, then 1 in its second week); an offer (or the reserved card) runs ribbonWeeks.
  function weekRun(card, slot, offer) {
    const dur = E.describeCard(state, card).duration;
    if (slot === 'permanent' || slot === 'used' || slot === 'ready' || dur === 'Permanent perk' || dur === 'Ready until used') return 0;
    if (typeof card.weeks === 'number') return card.weeks;
    // A two-week card (Holiday Week) runs its own weeks; Ribbon Cutting does not stretch it (rule 5).
    const own = E.cardDef(state, card.familyId).weeks;
    if (own) return offer && own > 1 ? own : 0;
    return offer && endLv('weekCards') && state.config.ends ? state.config.ends.ribbonWeeks : 0;
  }
  // A card's lean on a phone: between -2 and +2 degrees, fixed by the card's family (the same every redraw), never quite
  // straight (at least 0.4 either way), so a straightened (selected) card reads as different.
  function cardTilt(id) {
    const r = SH.stream('tilt:' + id)(-1, 1);
    return (Math.sign(r || 1) * (0.4 + Math.abs(r) * 1.6)).toFixed(2);
  }
  // A Safe or Risky choice: badge, title, an odds bar (Safe one solid bar; Risky split by its real odds), and each outcome as
  // a big percentage beside what happens. Everything comes from the issue's own options. Outcome text that does not fit
  // steps down one size, then clamps, with the full text in the card's tooltip (fitCards).
  // res (the result view, release 13.1): { chosen, outcome, stamp }. The cards are no longer choices; on the chosen card the
  // outcome that did not happen dims and the stamp lands across it.
  // Spec 5.3: the one card of a covered issue, "Covered by <card or upgrade>" with its payout (violet, like a Ready card).
  // res: the result (its CLEARED stamp).
  function coveredCard(cv, res) {
    const cons = ['No delay.'].concat(cv.pay > 0 ? ['Pays ' + fmt(cv.pay) + ' bonus passing' + (cv.pay === 1 ? '' : 's') + '.'] : []);
    const inner = '<span class="ohead"><span class="obadge">COVERED</span><span class="label">' + (res ? 'cleared' : 'no roll') + '</span></span>' +
      '<span class="otitle">Covered by ' + esc(cv.by) + '</span><span class="odds" aria-hidden="true"><span class="safe"></span></span>' +
      '<span class="orows"><span class="orow"><span class="opct safe">100%</span><span class="otext">' + esc(cons.join(' ')) + '</span></span></span>';
    if (res) return '<div class="ocard o-covered res-chosen" data-test="issue-covered" data-result="chosen">' + inner + stampHtml(res.stamp) + '</div>';
    return '<button type="button" class="ocard o-covered" role="radio" aria-checked="false" tabindex="-1" data-test="issue-covered" data-choice="0" data-action="Continue"' +
      ' data-full-title="' + esc('Covered by ' + cv.by) + '" data-full="' + esc('100%: ' + cons.join(' ')) + '">' + inner + '</button>'; // the only card: no "Selected" tab
  }
  // notes (18.0): what cards and upgrades do to this option, under its outcomes (before choosing; E.optionNotes).
  function issueCard(o, i, res, notes) {
    const risky = o.kind === 'risky';
    // Spec 5.3: a Risky choice that ends the same as Safe either way shows one row and is confirmed without a roll.
    const same = risky && !!o.same;
    const pct = risky && !same ? Math.round(o.chance * 100) : 100;
    const won = res && res.chosen && risky ? res.outcome.success : null;
    const row = function (p, cls, label, cons) {
      const off = won !== null && (cls === 'ok') !== won; // the outcome that did not happen
      return '<span class="orow' + (off ? ' off' : '') + '"' + (off ? ' data-test="issue-row-off"' : '') + '><span class="opct ' + cls + '">' + p + '%</span><span class="otext">' + (label ? '<b>' + esc(label) + ':</b> ' : '') + esc(cons.join(' ')) + '</span></span>';
    };
    const rows = function () {
      if (same) return row(100, 'safe', 'Same result either way', o.success.consequences);
      return risky ? row(pct, 'ok', o.success.label, o.success.consequences) + row(100 - pct, 'bad', o.failure.label, o.failure.consequences) : row(100, 'safe', '', o.consequences);
    };
    const bar = function (w) {
      return '<span class="odds" aria-hidden="true">' + (risky && !same ? '<span class="ok' + (w === false ? ' off' : '') + '" style="flex:' + pct + '"></span><span class="bad' + (w === true ? ' off' : '') + '" style="flex:' + (100 - pct) + '"></span>' : '<span class="safe"></span>') + '</span>';
    };
    if (res) {
      return '<div class="ocard o-' + o.kind + (res.chosen ? ' res-chosen' : ' res-other') + '" data-test="issue-' + o.kind + '" data-result="' + (res.chosen ? 'chosen' : 'other') + '">' +
        '<span class="ohead"><span class="obadge">' + (risky ? 'RISKY' : 'SAFE') + '</span><span class="label">' + (res.chosen ? (risky && !same ? (res.again && res.reroll ? 'rolled again' : 'rolled') : 'chosen') : 'not chosen') + '</span></span>' +
        '<span class="otitle">' + esc(o.label) + '</span>' + bar(won) + '<span class="orows">' + rows() + '</span>' +
        (res.chosen && res.more ? '<span class="onotes phone-only" aria-hidden="true"><span class="onote">' + esc(res.more) + '</span></span>' : '') + // a phone's box with it is further down
        (res.chosen ? stampHtml(res.stamp) : '') + '</div>';
    }
    const list = notes || [];
    const noteHtml = list.length ? '<span class="onotes">' + list.map(function (n) { return '<span class="onote" data-test="issue-note">' + esc(n) + '</span>'; }).join('') + '</span>' : '';
    const full = same ? ['100% Same result either way: ' + o.success.consequences.join(' ')] : risky ? [pct + '% ' + o.success.label + ': ' + o.success.consequences.join(' '), (100 - pct) + '% ' + o.failure.label + ': ' + o.failure.consequences.join(' ')]
      : ['100%: ' + o.consequences.join(' ')];
    return '<button type="button" class="ocard o-' + o.kind + '" role="radio" aria-checked="false" tabindex="-1" data-test="issue-' + o.kind + '" data-choice="' + i +
      '" data-action="' + (same ? 'Choose Risky' : risky ? 'Choose Risky · roll' : 'Choose Safe') + '" data-full-title="' + esc(o.label) + '" data-full="' + esc(full.concat(list).join('|')) + '">' +
      '<span class="ohead"><span class="obadge">' + (risky ? 'RISKY' : 'SAFE') + '</span><span class="label">' + (same ? 'no roll' : risky ? 'rolled once on confirm' : 'guaranteed') + '</span></span>' +
      '<span class="otitle">' + esc(o.label) + '</span>' + bar(null) + '<span class="orows">' + rows() + '</span>' + noteHtml +
      '<span class="selt" data-test="selected-tab" aria-hidden="true">Selected</span></button>';
  }
  // The inked stamp (design-system.md, "Result stamp"): APPROVED, DENIED or FILED across the middle of the chosen card. It
  // slams in (scale 1.4 to 1 with a small rotate settle) or, with reduced motion, fades in; data-motion says which.
  function stampHtml(st) {
    const ui = PM.config.ui;
    return '<span class="istamp ist-' + st.kind + (st.ms ? ' ms-' + st.ms : '') + '" data-test="issue-stamp" data-stamp="' + st.kind + '" data-word="' + esc(st.word) + '" data-motion="' + (reducedMotion() ? 'fade' : 'slam') + '"' +
      ' style="--stamp-ms:' + ui.stampMs + 'ms;--stamp-fade-ms:' + ui.stampFadeMs + 'ms" aria-hidden="true"><span class="istamp-ink">' + st.word + '</span></span>';
  }
  // On a phone the cards are compact; the selected card's full text shows in the details box under them (choice-detail,
  // filled by applyChoice; hidden on wider screens, where the cards carry their text).
  // Perk choices carry their whole text on their faces (15.1), so only Upgrade (now and after) and the issue keep the box.
  function choicesHtml(label, cards, cls, noDetail, attrs) {
    return '<div class="choices' + (cls ? ' ' + cls : '') + '" role="radiogroup" aria-label="' + esc(label) + '" data-test="choices"' + (attrs || '') + '>' + cards + '</div>' +
      (noDetail ? '' : '<div class="choice-detail" data-test="choice-detail" aria-live="polite"><span class="cd-arrow" aria-hidden="true"></span><div class="cd-body"></div>' +
      '<span class="cd-more" data-test="detail-more" aria-hidden="true">More ↓</span></div>');
  }
  // The details box: the selected card's full text (a perk: rarity · stage, name, effect, Trigger, Lasts; Upgrade adds the
  // tier after; an issue option: every outcome).
  function choiceDetailHtml(card) {
    if (!card) return '<span class="pd-hint">Tap a card to read it, then confirm below.</span>';
    if (card.dataset.perkFace) {
      const c = { familyId: card.dataset.perkFace, rarity: card.dataset.rarity || null };
      if (card.dataset.weeks) c.weeks = Number(card.dataset.weeks);
      const t = FB.perkTooltip(E, state, c, card.dataset.slot || 'permanent', null), d = E.describeCard(state, c);
      let html = '<span class="pd-meta r-' + (d.rarity || 'F') + '">' + esc((d.rarity || 'FC') + ' · ' + t.rarity + ' · ' + t.stage) + '</span><b class="pd-name">' + esc(t.name) + '</b>';
      if (overlayMode() === 'upgrade' && E.nextRarity(d.rarity)) {
        const up = E.describeCard(state, { familyId: c.familyId, rarity: E.upgradedRarity(state, d.rarity) });
        html += '<span class="pd-eff"><span class="label">Now</span> ' + esc(d.effect) + '</span><span class="pd-eff"><span class="label">After · ' + esc(up.rarityName) + '</span> ' + esc(up.effect) + '</span>';
      } else html += '<span class="pd-eff">' + esc(t.effect) + '</span>';
      return html + '<span class="pd-foot"><span class="label">Trigger</span> ' + esc(t.trigger) + ' <span class="label">Lasts</span> ' + esc(t.expires || t.duration) + '</span>';
    }
    return '<b class="pd-name">' + esc(card.dataset.fullTitle || '') + '</b>' + String(card.dataset.full || '').split('|').map(function (l) { return '<span class="pd-eff">' + esc(l) + '</span>'; }).join('');
  }
  // Text that must fit a fixed card (issue cards never do: they grow, see below). Too long: one size down (eff-sm); still
  // too long: clamp (eff-clamp). data-fit records which, for the tests; the card then gets a tooltip (data-tip) with the full text. Perk
  // card faces (15.1) never fit: they grow with their text.
  function fitCards(root) {
    root.querySelectorAll('.ocard').forEach(function (c) {
      const texts = Array.prototype.slice.call(c.querySelectorAll('.otext'));
      texts.forEach(function (t) { t.classList.remove('eff-sm', 'eff-clamp'); t.removeAttribute('data-fit'); });
      c.removeAttribute('data-tip'); c.removeAttribute('data-tip-title'); c.removeAttribute('aria-describedby');
      // The phone's issue rows (Build 15.0) grow with their text: nothing to fit (the stamp's slam would read as overflow).
      if (isPhone() && c.closest('.issue-choices')) return;
      // 18.0: an issue's cards never shrink or cut their text. They grow (min-height; the row stretches every card to the
      // tallest one's height), so there is nothing to fit.
      if (c.closest('.issue-choices')) return;
      if (c.scrollHeight <= c.clientHeight + 1) return;
      texts.forEach(function (t) { t.classList.add('eff-sm'); t.dataset.fit = 'sm'; });
      if (c.scrollHeight <= c.clientHeight + 1) return;
      texts.forEach(function (t) { t.classList.add('eff-clamp'); t.dataset.fit = 'clamp'; });
      c.dataset.tipTitle = c.dataset.fullTitle; c.dataset.tip = c.dataset.full; c.setAttribute('aria-describedby', 'perk-tip');
    });
  }
  // Show the selection: aria-checked, one Tab stop (the selected card, else the first), dimming, and the primary's name.
  function applyChoice() {
    const dlg = $('dialog');
    const cards = Array.prototype.slice.call(dlg.querySelectorAll('[data-choice]'));
    const p = dlg.querySelector('[data-confirm]');
    if (!cards.length) {
      // The report's other tabs: the cards are not shown, but the selection stands and the primary still takes it.
      if (p) { p.disabled = choiceSel === null; p.textContent = choiceSel === null ? p.dataset.idle : choiceAction; }
      return;
    }
    const sel = cards.find(function (c) { return c.dataset.choice === choiceSel; }) || null;
    if (!sel) choiceSel = null;
    choiceAction = sel ? sel.dataset.action : '';
    cards.forEach(function (c, i) { c.setAttribute('aria-checked', String(c === sel)); c.tabIndex = (sel ? c === sel : i === 0) ? 0 : -1; });
    dlg.querySelector('.choices').classList.toggle('has-sel', !!sel);
    const box = dlg.querySelector('.choice-detail');
    if (box) {
      const html = choiceDetailHtml(sel), body = box.querySelector('.cd-body');
      const changed = body.innerHTML !== html;
      if (changed) { body.innerHTML = html; body.scrollTop = 0; }
      box.classList.toggle('has-sel', !!sel);
      fitDetail(box);
      // 15.1, phone: the sheet's body may scroll, and Upgrade's box sits under its grid: a new selection brings the box into
      // view (once per selection, so a later redraw never takes the scroll away from the player).
      const shown = sel ? choiceKey + '|' + choiceSel + '|' + html : '';
      if (shown !== detailInView) { detailInView = shown; if (sel && box.offsetParent && isPhone()) box.scrollIntoView({ block: 'nearest' }); }
      if (sel && box.offsetParent) {
        const b = box.getBoundingClientRect(), r = sel.getBoundingClientRect();
        box.style.setProperty('--ax', Math.round(r.left + r.width / 2 - b.left) + 'px');
      }
    }
    if (p) { p.disabled = !sel || sel.dataset.shut !== undefined; p.textContent = sel ? sel.dataset.action : p.dataset.idle; }
    const pcard = dlg.querySelector('[data-pm-card]'); // New Project's second step: the selected PM's card
    if (pcard && sel && pcard.dataset.pmCard !== choiceSel) { pcard.dataset.pmCard = choiceSel; pcard.innerHTML = pmCard(choiceSel); evenCards(); placeCut(pcard); }
    // Upgrade: the preview of the selected perk after the upgrade, as one full card on the left.
    dlg.querySelectorAll('[data-preview]').forEach(function (el) { el.hidden = !sel || el.dataset.preview !== choiceSel; });
    const hole = dlg.querySelector('[data-preview-hole]');
    if (hole) hole.hidden = !!sel;
    if (overlayMode() === 'upgrade') upgradeSel = choiceSel;
  }
  // The details box has the height left above the action bar. Text that does not fit: one size down; still not: the box
  // scrolls inside itself and shows "More" until its end is reached (data-detail-fit records the step, for the tests).
  function fitDetail(box) {
    if (!box || !box.offsetParent) return;
    const body = box.querySelector('.cd-body');
    const over = function () { return body.scrollHeight > body.clientHeight + 1; };
    box.classList.remove('cd-sm', 'cd-scroll', 'cd-end');
    box.dataset.detailFit = 'full';
    if (!over()) return;
    box.classList.add('cd-sm'); box.dataset.detailFit = 'sm';
    if (!over()) return;
    box.classList.add('cd-scroll'); box.dataset.detailFit = 'scroll';
    detailEnd(body);
  }
  function detailEnd(body) {
    body.parentNode.classList.toggle('cd-end', body.scrollTop + body.clientHeight >= body.scrollHeight - 2);
  }
  document.addEventListener('scroll', function (e) { if (e.target.classList && e.target.classList.contains('cd-body')) detailEnd(e.target); }, true);
  window.addEventListener('resize', function () { fitDetail(document.querySelector('#dialog .choice-detail')); });
  window.addEventListener('resize', function () { if (state && isPhone()) renderHud(); }); // refit the phone clock lines
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { fitDetail(document.querySelector('#dialog .choice-detail')); });
  function selectChoice(card, focus) {
    choiceSel = card.dataset.choice;
    if (screen && screen.mode === 'lengths') screen.length = picked.length = Number(choiceSel); // kept through Back and Cancel
    if (screen && screen.mode === 'pms') screen.pm = screen.back.pm = picked.pm = choiceSel;
    // Phone (15.1): the details box is what a tap is for, so the focus does not scroll back to the card (applyChoice
    // brings the box into view).
    if (focus) card.focus({ preventScroll: isPhone() });
    applyChoice();
  }
  function confirmChoice() {
    const mode = overlayMode();
    if (mode === 'lengths') { if (choiceSel !== null) chooseLength(Number(choiceSel)); return; }
    if (mode === 'pms') { choosePm(choiceSel); return; }
    if (!state || choiceSel === null) return;
    const v = choiceSel;
    message = '';
    if (mode === 'keep') { const r = E.keepPerk(state, v); if (!r.ok) message = r.reason; }
    else if (mode === 'opening') { const r = E.pickOpening(state, Number(v)); if (!r.ok) message = r.reason; }
    else if (mode === 'draft') { const r = E.pickCard(state, Number(v)); if (r.needsReplace) replaceOffer = Number(v); else if (!r.ok) message = r.reason; }
    else if (mode === 'replace') { const r = E.pickCard(state, replaceOffer, v); message = r.ok ? '' : r.reason; replaceOffer = null; }
    else if (mode === 'upgrade') {
      const r = E.upgradePerk(state, v);
      message = r.ok ? 'Upgraded to ' + r.to + '-tier; effective from next week.' + (r.free ? ' Permit Lead: no tokens spent.' : '') : r.reason;
      upgradeView = false; upgradeSel = null;
    } else if (mode === 'issue') {
      const abCard = E.issueAbility(state), shot = Number(v) === 2 ? popupShot() : null;
      const r = E.resolveIssue(state, Number(v), Date.now());
      message = r.ok ? '' : r.reason;
      if (r.ok && Number(v) === 2) pmReact('go');
      if (r.ok) startResult(r.pending ? pendingRecord() : null, abCard);
      if (r.ok && shot) { render(); popupFx(abCard.id, shot); return; }
    } else return;
    render();
  }

  // ---------- counting up (display only: the engine's numbers are already final) ----------
  const reducedMotion = function () { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); };
  // Count an element's number from `from` to `to` over `ms` (ease-out), formatted like the rest of the game. With reduced
  // motion, or if the element goes away, the final value shows at once.
  function countUp(el, from, to, ms) {
    if (reducedMotion() || from === to) { el.textContent = fmt(to); return; }
    const t0 = performance.now();
    el.dataset.counting = '1';
    (function step(now) {
      if (!el.isConnected) return;
      const k = Math.min(1, Math.max(0, (now - t0) / ms)); // a frame's timestamp can be a little before t0
      el.textContent = fmt(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(step); else delete el.dataset.counting;
    })(t0);
  }
  // The week report's raw passings count up from 0 the first time each settlement's report opens.
  let reportCounted = -1;
  function countReport(dlg) {
    const el = dlg.querySelector('[data-count]');
    if (!el) return;
    const n = state.settlements.length;
    if (n === reportCounted) return;
    reportCounted = n;
    countUp(el, 0, Number(el.dataset.count), 1000);
  }

  // ---------- week report parts ----------
  function neg(raw) { return raw < 0 ? ' class="neg"' : ''; } // a week below 0 (a missed Rework) is red
  // The week's four numbers on one slim strip (raw passings, bonus passings, month raw to date / goal, the bonus bank).
  function weekStrip(s, count) {
    const i = Math.floor((s.week - 1) / state.config.weeksPerMonth);
    const m = state.config.months[i];
    const closed = state.monthResults[i];
    const raw = closed ? closed.rawPassings : state.totals.rawPassings;
    const cell = function (label, value) { return '<span><span class="label">' + label + '</span>' + value + '</span>'; };
    return '<div class="strip" data-test="report-strip">' +
      cell('Raw (wk ' + ((s.week - 1) % state.config.weeksPerMonth + 1) + ')', '<b' + (neg(s.rawPassings) || ' class="gold"') + (count ? ' data-test="report-raw" data-count="' + s.rawPassings + '"' : '') + '>' + fmt(s.rawPassings) + '</b>') +
      cell('Bonus (wk)', '<b data-test="report-bonus">+' + fmt(s.bonusPassings) + '</b>') +
      cell(esc(m.name) + ' raw', '<b>' + fmt(raw) + '</b><small>/ ' + fmt(m.target) + '</small>') +
      cell('Bonus bank', '<b>' + fmt(closed ? closed.bankAfter : state.bonusBank) + '</b>') + '</div>';
  }
  function settlementHtml(s) {
    let html = '<h3>Settlement: ' + s.lines.length + ' Job' + (s.lines.length === 1 ? '' : 's') + ' cleared</h3>';
    const missed = s.missed || [];
    if (!s.lines.length) html += '<p>No Jobs cleared this week.</p>';
    if (s.lines.length || missed.length) {
      html += '<div class="tbl"><table><tr><th>Job</th><th>Hub</th><th class="num" title="Raw passings">Raw</th><th title="Bonus cards paid">Bonus cards</th><th class="num" title="Bonus passings">Bonus</th></tr>';
      s.lines.forEach(function (l) {
        html += '<tr><td><span class="nw">' + esc(l.jobId) + '</span> ' + esc(l.name) + '</td><td>' + esc(l.hub) + '</td><td class="num">' + fmt(l.raw) + '</td><td>' +
          (l.bonuses.map(function (b) { return esc(b.label); }).concat(l.jackpot ? ['Jackpot +' + l.jackpot + '% raw'] : []).join(', ') || '-') + '</td><td class="num">+' + fmt(l.bonus) + '</td></tr>';
      });
      // Build 19: what a missed Rework took back, as a line of its own: the Subtotal adds the lines up.
      missed.forEach(function (m) {
        html += '<tr class="rw-missed" data-test="settlement-rework"><td><b>Rework missed</b> <span class="nw">' + esc(m.jobId) + '</span> ' + esc(m.name) + '</td><td>' + esc(m.hub) + '</td><td class="num">−' + fmt(m.passings) + '</td><td>Returns next month</td><td class="num">-</td></tr>';
      });
      const jobBonus = s.lines.reduce(function (n, l) { return n + l.bonus; }, 0);
      html += '<tr><td colspan="2"><b>Subtotal</b></td><td class="num"><span' + neg(s.rawPassings) + '>' + fmt(s.rawPassings) + '</span></td><td></td><td class="num">+' + fmt(jobBonus) + '</td></tr></table></div>';
    }
    // 17.0 step 7: a card's line names when it pays (Fiscal Close cards at a month or quarter close, or the year's end).
    const when = { month: 'Month close', quarter: 'Quarter close', year: 'Year end' };
    // Audit Proof acts whenever other cards pay, in the week or at a month, quarter or year close (19.0; it said "Weekly").
    const whenOf = function (b) {
      const f = b.cardId && state.config.cardFamilies.find(function (x) { return x.id === b.cardId; });
      return f && (f.effects || []).some(function (e) { return e.type === 'payouts'; }) ? 'When other cards pay' : when[b.close] || 'Weekly';
    };
    s.weeklyBonuses.forEach(function (b) {
      if (b.special) { html += '<p data-test="settlement-special" data-kind="' + esc(b.special) + '">' + esc(b.label) + ' (' + esc(b.reason) + ')</p>'; return; }
      html += '<p' + (b.cardId ? ' data-test="settlement-card-line" data-card="' + esc(b.cardId) + '"' + (b.close ? ' data-close="' + b.close + '"' : '') : '') + '>' +
        whenOf(b) + ': ' + esc(b.label) + ' - ' + (b.applied ? 'PAID' : 'not paid') + ' (' + esc(b.reason) + ')</p>';
    });
    // 17.0 step 8: a card's "not paid" line has its prefix too (the Job-line cards: Same Hub, Same Night, Big Job Energy,
    // Hub Hat Trick pay in the week).
    s.notApplied.forEach(function (b) {
      html += '<p' + (b.cardId ? ' data-test="settlement-card-line" data-card="' + esc(b.cardId) + '"' + (b.close ? ' data-close="' + b.close + '"' : '') : '') + '>' +
        whenOf(b) + ': ' + esc(b.label) + ' - not paid (' + esc(b.reason) + ')</p>';
    });
    // 17.0 step 4: bonus passings cards spent from the bank this week (Rush Fee, Expedite Fee).
    (s.spent || []).forEach(function (b) { html += '<p data-test="settlement-spent">Spent: ' + esc(b.label) + ' -' + fmt(b.amount) + ' (from the bonus bank)</p>'; });
    if (s.migrated) html += '<p class="meta">Settled before Build 12, before bonus passings existed: this week shows raw passings only.</p>';
    return html + '<p>Raw passings this week: <b' + neg(s.rawPassings) + '>' + fmt(s.rawPassings) + '</b>. Bonus passings paid into the bank: <b>+' + fmt(s.bonusPassings) + '</b> (they never change raw passings).</p>';
  }
  // Unfinished Jobs at a month close, grouped by milestone (one small table per group).
  function pushGroupsHtml(r) {
    if (!r.pushGroups.length) return '<p>No unfinished Jobs.</p>';
    return '<p class="meta">Grouped by current milestone. A large group is a clue, not proof of a bottleneck.</p>' + r.pushGroups.map(function (g) {
      return '<p><b>' + esc(g.stageName) + ': ' + g.count + (g.count === 1 ? ' Job, ' : ' Jobs, ') + fmt(g.passings) + ' unscored passings</b></p>' +
        '<div class="tbl"><table><tr><th>Job</th><th class="num">Passings</th><th title="Milestone / housing progress">Progress</th><th class="num" title="Milestones left">Left</th><th>Readiness</th></tr>' +
        g.jobs.map(function (p) {
          return '<tr><td><span class="nw">' + esc(p.jobId) + '</span> ' + esc(p.name) + '</td><td class="num">' + fmt(p.passings) + '</td><td>' + esc(p.progress) + '</td><td class="num">' +
            p.stagesLeft + '</td><td>' + esc(p.readiness) + '</td></tr>';
        }).join('') + '</table></div>';
    }).join('');
  }

  // The year's months (Build 14.0: short headings and three-letter months, so a phone never breaks a word; the full
  // meaning is in each heading's title; a table still too wide scrolls sideways inside its box, .tbl).
  function monthsTable() {
    return '<div class="tbl"><table data-test="months-table"><tr><th>Month</th><th class="num" title="Base goal">Goal</th><th class="num" title="Raw passings">Raw</th><th class="num" title="Bonus passings">Bonus</th><th>Result</th>' +
      '<th class="num" title="Pushed Jobs">Pushed</th><th class="num" title="Raw target with carry">Target</th><th class="num" title="Raw shortfall">Short</th></tr>' +
      state.monthResults.map(function (r) {
        return '<tr><td title="' + esc(r.month) + '">' + esc(r.month.slice(0, 3)) + '</td><td class="num">' + fmt(r.target) + '</td><td class="num">' + fmt(r.rawPassings) + '</td><td class="num">' +
          fmt(r.bonusPassings || 0) + '</td><td>' + resultBadge(r) + '</td><td class="num">' + r.pushes.length + '</td><td class="num">' + fmt(r.catchUpTarget) + '</td><td class="num">' + fmt(r.carryOut) + '</td></tr>';
      }).join('') + '<tr><td><b class="nw">Year to date</b></td><td></td><td class="num"><b>' + fmt(state.runTotals.rawPassings) + '</b></td><td class="num"><b>' +
      fmt(state.runTotals.bonusPassings) + '</b></td><td></td><td></td><td></td><td></td></tr></table></div>';
  }

  // The perks in play as full card faces with empty slots (desktop: three a row; phone: two, tilted), and the one-shots
  // as small chips (the report's Equipped tab).
  function equippedFaces(hook) {
    let grid = '';
    for (let i = 0; i < state.config.maxPermanentPerks; i++) grid += state.equipped[i] ? cardFace(state.equipped[i], { as: 'static', hook: hook, slot: 'permanent' }) : faceHole('Empty');
    return grid;
  }
  function equippedView(ready, last) {
    const row = (cards, slot, week) => cards.length ? cards.map(c => chip(c, '', slot, week)).join(' ') : 'None';
    return '<div class="view-panel equipped-panel" data-test="equipped-view"><div class="face-grid loadout-grid">' + equippedFaces('equipped-card') + '</div>' +
      '<div class="report-loadout"><div><b>' + (ready ? 'Next week only' : 'One-shots used this week') + ':</b> ' + row(ready ? state.nextWeekCards : state.activeWeekCards, ready ? 'next' : 'active') + '</div>' +
      ((state.readyCards || []).length ? '<div><b>Ready until used:</b> ' + row(state.readyCards, 'ready') + '</div>' : '') +
      (ready ? '<div><b>Cards used in the settled week:</b> ' + row(last.cardsInEffect, 'used', last.week) + '</div>' : '') + '</div></div>';
  }
  function settlementView(last, closed, banner) {
    const index = closed ? state.monthResults.indexOf(closed) : -1;
    return '<div class="view-panel" data-test="settlement-view" tabindex="0">' + (closed && banner ? monthBanner(closed, index) : '') + (closed ? '<p>' + rawPlan(closed, true) + '</p>' : '') + settlementHtml(last) +
      (closed ? '<h3>Pushed Jobs by milestone</h3>' + pushGroupsHtml(closed) : '') + '</div>';
  }
  // 18.0, the report's Issues tab: each issue that happened in the week (its Job or milestone, the choice, the stamp's word,
  // and what it cost or paid in the issue's own words), then the week's issue that was called off, with its reason.
  function issuesView(last) {
    const w = E.weekIssues(state, last.week);
    const item = function (title, weather, stamp, word, rows, off) {
      return '<li class="ir' + (off ? ' off' : '') + '" data-test="' + (off ? 'report-issue-off' : 'report-issue') + '"><div class="ir-head"><b class="ir-title">' + esc(title) + '</b>' + (weather ? '<span class="kind-tag">WEATHER</span>' : '') +
        '<span class="ir-word w-' + stamp + '" data-test="report-issue-word">' + esc(word) + '</span></div>' + rows.map(function (r) {
        return '<div class="ir-row"><span class="label">' + r[0] + '</span><span>' + esc(r[1]) + '</span></div>'; }).join('') + '</li>';
    };
    const out = w.issues.map(function (r) {
      const o = r.outcome, st = FB.issueStamp(r), job = r.jobId ? E.jobById(state, r.jobId) : null, op = r.options[r.choice];
      const where = r.jobId ? r.jobId + (job ? ' · ' + job.name : '') + ' · ' + stageName(r.stage) : stageName(r.stage) + ' (whole milestone)';
      const by = o.kind === 'covered' ? 'None needed' : r.choice === 2 && o.ability ? 'Ability: ' + AB.get(o.ability).name
        : (op && op.kind === 'risky' ? 'Risky: ' : 'Safe: ') + r.choiceLabel + (o.ability ? ', then ' + AB.get(o.ability).name : o.first && o.first.card ? ', rolled again by ' + o.first.card : '');
      const cons = o.consequences.join(' ');
      return item(r.title, E.issueKind(state, r.templateId) === 'weather', st.kind, st.word, [['Where', where], ['Choice', by],
        ['Result', (o.kind === 'risky' || o.kind === 'covered' ? o.label + ': ' : '') + cons]]);
    });
    if (w.off) {
      const x = w.off, ms = stageName(x.stage);
      out.push(item(x.title || 'An issue', false, 'off', 'CALLED OFF', [['Where', ms],
        ['Reason', x.by ? 'Called off by ' + x.by + '.' : x.why === 'noJob' ? 'No active ' + ms + ' Job could take it.' : 'It never came up.']], true));
    }
    return '<div class="view-panel" data-test="issues-view" tabindex="0"><h3>Issues this week</h3>' +
      (out.length ? '<ul class="ir-list">' + out.join('') + '</ul>' : '<p>No issues this week.</p>') + '</div>';
  }
  function rawPlan(view, isClose) {
    const target = view.target;
    const extra = view.carryIn ? ' + ' + fmt(view.carryIn) + ' carried in' :
      (target > view.catchUpTarget ? ' minus earlier surplus' : '');
    const left = isClose ? view.carryOut : view.remainingRaw;
    return '<span class="raw-plan">Raw plan: ' + fmt(target) + ' base' + extra + ' = <b>' + fmt(view.catchUpTarget) +
      '</b> to stay on pace. ' + (isClose ? (left ? '<b>' + fmt(left) + ' raw shortfall' + (view.monthIndex === state.config.months.length - 1 ? ' at year close.' : ' carries forward.') + '</b>' : 'No raw shortfall to carry.') :
      (left ? fmt(left) + ' raw still needed this month.' : 'On pace or ahead.')) + '</span>';
  }
  function tokenText(r) {
    const a = r.tokenAward;
    const base = a.status === 'earned' ? 'Token earned: raw passings ' + fmt(r.rawPassings) + ' beat the ' + fmt(r.target) + ' target.'
      : a.status === 'bankFull' ? 'Raw passings beat the target, but the token bank was full: no token.'
        : 'No token: raw passings ' + fmt(r.rawPassings) + ' did not exceed the ' + fmt(r.target) + ' target (bonus passings do not count).';
    // The end rewards (Build 16): Friends at City Hall pays one more for a month beaten by its margin; Long-Range Plan one at
    // each quarter close. A token earned with the bank full is lost.
    const extra = (a.cityHall === 'earned' ? ' Friends at City Hall: +1 token (beaten by ' + a.beatPct + '%).' : a.cityHall === 'bankFull' ? ' Friends at City Hall: beaten by ' + a.beatPct + '%, but the bank was full: no token.' : '') +
      (a.quarterTokens ? ' Long-Range Plan: +' + a.quarterTokens + ' at the quarter close.' : a.quarterTokens === 0 ? ' Long-Range Plan: the bank was full at the quarter close: no token.' : '');
    return base + extra + ' Token bank: ' + a.tokensAfter + ' / ' + a.maxTokens + '.';
  }
  // Tokens a month close paid in all (the month's own, Friends at City Hall's, Long-Range Plan's).
  function tokensPaid(a) { return (a.status === 'earned' ? 1 : 0) + (a.cityHall === 'earned' ? 1 : 0) + (a.quarterTokens || 0); }
  // Month close, at the top of the Week 4 report: gold when the month is met (raw passings reached the base goal), warn when
  // missed, with raw passings against the goal, the month-end payout into the bonus bank, pushed Jobs and the token result
  // (full sentences in their tooltips).
  function monthBanner(r, index, withPlan) {
    const next = state.config.months[index + 1];
    const n = r.pushes.length;
    const pushed = n + ' Job' + (n === 1 ? '' : 's') + (next ? ' pushed to ' + next.name : ' unfinished at year end');
    const a = r.tokenAward;
    const paid = a ? tokensPaid(a) : 0;
    const tok = !a ? '' : paid ? '+' + paid + ' token' + (paid === 1 ? '' : 's') : a.status === 'bankFull' ? 'Token bank full · no token' : 'No token'; // "token bank": never read as the bonus bank
    // Friends at City Hall: how far the month beat its goal (green at or past the bar), and a +1 TOKEN stamp when it paid.
    const beat = a && a.beatPct !== undefined ? '<span class="mb-beat label" data-test="beat-pct">' + (a.beatPct >= 0 ? 'beat by ' : 'short by ') +
      '<b' + (a.cityHall ? ' class="ok"' : '') + '>' + Math.abs(a.beatPct) + '%</b>' + (a.cityHall === 'earned' ? '<span class="tok-stamp" data-test="token-stamp" aria-hidden="true">+1 TOKEN</span>' : '') + '</span>' : '';
    return '<div class="month-banner ' + (r.met ? 'met' : 'missed') + '" data-test="month-banner" data-met="' + r.met + '">' +
      '<div class="mb-row"><span class="mb-badge" data-test="month-result">' + esc(r.month.toUpperCase()) + ' CLOSED · ' + (r.met ? 'MET ' + icon('check') : 'MISSED ' + icon('cross')) + '</span>' +
      '<span class="mb-text" title="' + esc('Raw ' + fmt(r.rawPassings) + ' of ' + fmt(r.target) + ' · ' + pushed) + '">Raw ' + fmt(r.rawPassings) + ' of ' + fmt(r.target) + ' · ' + pushed + '</span>' +
      '<span class="mb-payout label" data-test="month-payout" tabindex="0" aria-describedby="perk-tip" data-tip-title="Month-end payout" data-tip="' + esc(payoutText(r)) + '">' +
        (r.payout ? '+' + fmt(r.payout) + ' bonus' : 'No payout') + '<span class="sr-only">. ' + esc(payoutText(r)) + '</span></span>' +
      // The recap (withPlan) says "Quarterly budget +X"; the Week 4 report and its draft have less room: "Budget +X".
      (r.quarter ? '<span class="mb-budget label" data-test="quarter-budget" tabindex="0" aria-describedby="perk-tip" data-tip-title="Quarterly budget" data-tip="' + esc(budgetText(r)) + '">' +
        (withPlan ? 'Quarterly budget +' : 'Budget +') + fmt(r.quarter.budget) + '<span class="sr-only">. ' + esc(budgetText(r)) + '</span></span>' : '') +
      (r.interest ? '<span class="mb-budget label" data-test="month-interest" tabindex="0" aria-describedby="perk-tip" data-tip-title="' + esc(PMS.get('gordon').sign.name) + '" data-tip="' + esc(interestText(r)) + '">' +
        'Interest +' + fmt(r.interest.amount) + '<span class="sr-only">. ' + esc(interestText(r)) + '</span></span>' : '') +
      beat + (a ? '<span class="mb-token label" data-test="token-line" tabindex="0" aria-describedby="perk-tip" data-tip-title="Tokens" data-tip="' + esc(tokenText(r)) + '">' + tok +
        '<span class="sr-only">. ' + esc(tokenText(r)) + '</span></span>' : '') + '</div>' +
      (withPlan ? '<div class="mb-plan">' + rawPlan(r, true) + '</div>' : '') + '</div>';
  }
  // The quarterly budget at a quarter close: a share of the quarter's raw passings, paid whether or not the goals were met.
  function budgetText(r) {
    const q = r.quarter;
    return 'Q' + q.quarter + ' close: ' + Math.round(q.share * 100) + '% of the quarter\'s ' + fmt(q.rawPassings) + ' raw passings, paid into the bonus bank whether or not the goals were met. Spend it in the tech tree.';
  }
  function interestText(r) {
    const i = r.interest;
    return i.pct + '% of the unspent bonus at the month\'s close' + (i.capped ? ', up to ' + fmt(i.amount) : '') + ', paid into the bonus bank.';
  }
  function payoutText(r) {
    if (r.migrated) return 'Closed before Build 12: no month-end payout.';
    return (r.payout ? 'Raw passings ' + fmt(r.rawPassings) + ' beat the ' + fmt(r.target) + ' base goal by ' + fmt(r.payout) + ', paid 1:1 into the bonus bank.'
      : 'No payout: raw passings ' + fmt(r.rawPassings) + ' did not beat the ' + fmt(r.target) + ' base goal.') +
      ' Bonus passings this month: ' + fmt(r.bonusPassings) + '. Bank after the close: ' + fmt(r.bankAfter) + '.';
  }
  // Header title and the top of a week report body (month banner on Week 4, then the strip).
  function reportTop(last) {
    const wpm = state.config.weeksPerMonth;
    const index = Math.floor((last.week - 1) / wpm);
    const closed = state.monthResults[index];
    return { title: esc(state.config.months[index].name) + ' Week ' + ((last.week - 1) % wpm + 1) + ' report', closed: closed,
      html: (closed ? monthBanner(closed, index) : '') + weekStrip(last, true) + pmNews(run.id + ':y' + (state.year || 1) + 'w' + last.week) };
  }
  const minimizeBtn = function () { return secBtn('data-test="report-minimize" data-minimize data-esc title="Minimize to reorder queues"', 'Minimize'); };
  // The report's tabs at the top of the body (Report · Equipped n/6 · Settlement · Issues; Report · Breakdown · Issues at a month or year
  // result), drafted like the Menu tabs. A tab swaps the body inside the same frame; while one other than Report shows,
  // the action bar's left side is "Back to report" (also Escape) and the primary stays what it was.
  // tabs: [[view, label, hook], ...], the report's own first; views: { view: html } for the others.
  function tabbed(spec, tabs, views) {
    const cur = tabs.some(function (t) { return t[0] === reportView; }) ? reportView : 'cards';
    spec.body = '<div role="tablist" class="tabs report-tabs" aria-label="Report sections" data-test="report-tabs">' + tabs.map(function (t) {
      const on = t[0] === cur;
      return '<button type="button" role="tab" id="rtab-' + t[0] + '" data-test="' + t[2] + '" data-view="' + t[0] + '" aria-selected="' + on + '" aria-controls="report-panel" tabindex="' + (on ? 0 : -1) + '">' + t[1] + '</button>';
    }).join('') + '</div><div class="report-stack"><div role="tabpanel" id="report-panel" class="report-panel' + (cur === 'cards' ? '' : ' in-view') + '" aria-labelledby="rtab-' + cur + '">' + (cur === 'cards' ? spec.body : views[cur]) + '</div>' +
      tabs.filter(function (t) { return t[0] !== cur; }).map(function (t) { return tabSizer(t[0] === 'cards' ? spec.body : views[t[0]]); }).join('') + '</div>';
    spec.fill = true;
    if (cur !== 'cards') { spec.secondary = [secBtn('data-test="report-back" data-view="cards" data-esc', 'Back to report')]; spec.tools = []; }
    return spec;
  }
  // The other tabs of a tabbed popup, drawn hidden in the same grid cell as the shown one, so the frame is as tall as the
  // tallest tab and never changes when the tab does (15.1). A copy for size only: inert, hidden, and stripped of ids,
  // hooks, roles and data so nothing finds or counts it.
  function tabSizer(html) {
    return '<div class="tab-sizer" aria-hidden="true" inert>' + String(html).replace(/ (?:id|role|tabindex|aria-[\w-]+|data-[\w-]+)(?:="[^"]*")?(?=[ >\/])/g, '') + '</div>';
  }
  const reportTabs = function () {
    return [['cards', 'Report', 'report-tab-report'], ['equipped', 'Equipped ' + state.equipped.length + '/' + state.config.maxPermanentPerks, 'report-equipped'], ['settlement', 'Settlement', 'report-settlement'], ['issues', 'Issues', 'report-issues']];
  };
  // Switch the report's tab (a tab click, the arrow keys on the tabs, or Back to report); the active tab does nothing.
  function setReportView(v) {
    if (v === reportView) return;
    reportView = v;
    render();
    const t = $('dialog').querySelector('[role="tab"][data-view="' + v + '"]');
    (t || $('dialog')).focus();
  }
  // The perk this week's draft added (from the run's perk log): { card, label, note } or null when the draft was skipped.
  function draftOutcome() {
    const log = state.stats && Array.isArray(state.stats.perks) ? state.stats.perks : null;
    if (!log) return { unknown: true };
    const week = state.week - 1;
    const e = log.slice().reverse().find(function (x) { return x.w === week && x.a !== 'opening'; });
    if (!e || e.a === 'skip') return null;
    const card = { familyId: e.f, rarity: e.r || null };
    if (e.a === 'upgrade') return { card: card, label: 'Upgraded', note: 'from ' + E.RARITY_NAMES[e.from] };
    if (e.a === 'replace') return { card: card, label: 'Added', note: 'replaced ' + E.describeCard(state, { familyId: e.x, rarity: e.xr || null }).name };
    return { card: card, label: 'Added', note: '' };
  }
  // Week ready: a briefing for the next week, from the game state only (see the README of the browser tests for the hooks).
  function briefingHtml() {
    const m = E.monthView(state);
    const model = boardModel();
    const credit = state.totals.rawPassings;
    const need = Math.max(0, m.target - credit);
    const weeksLeft = Math.max(1, m.weeksInMonth - m.weekOfMonth + 1);
    const perWeek = Math.ceil(need / weeksLeft);
    const pct = m.target > 0 ? Math.min(100, 100 * credit / m.target) : 0;
    const out = draftOutcome();
    const left = out && out.card
      ? '<div class="brief-card"><span class="added-tag" data-test="briefing-added-label">' + out.label + '</span>' + cardFace(out.card, { as: 'static', hook: 'briefing-added', slot: E.family(state, out.card.familyId).duration === 'permanent' ? 'permanent' : 'next' }) +
        '</div>'
      : '<div class="brief-card"><span class="added-tag none" data-test="briefing-added-label">' + (out && out.unknown ? 'Not recorded' : 'No perk taken') + '</span><span class="card-hole" data-test="briefing-added">' +
        (out && out.unknown ? 'This run\'s draft log was not tracked.' : 'The draft was skipped: your build is unchanged.') + '</span></div>';
    const open = model.cols.filter(function (c) { return c.free > 0; });
    const next = state.nextWeekCards;
    const row = function (hook, label, value) { return '<div class="brief-row" data-test="' + hook + '"><span class="label">' + label + '</span><span class="brief-val">' + value + '</span></div>'; };
    return '<div class="briefing" data-test="briefing">' + left +
      '<div class="brief-panel"><h3>Before ' + esc(m.name) + ' Week ' + m.weekOfMonth + '</h3>' +
      '<div class="brief-goal" data-test="briefing-goal"><div class="brief-big">' + (need ? '<b>' + fmt(perWeek) + '</b><span> raw per week</span>' : '<b class="met">Base goal made</b>') + '</div>' +
      '<span class="meta">' + (need ? fmt(need) + ' raw passings still needed over ' + weeksLeft + ' week' + (weeksLeft === 1 ? '' : 's') : esc(m.name) + ' already has ' + fmt(credit) + ' raw of its ' + fmt(m.target) + ' base goal') + '</span>' +
      '<div class="brief-bar" role="img" aria-label="' + esc(m.name + ' raw passings ' + fmt(credit) + ' of ' + fmt(m.target)) + '"><span style="width:' + pct.toFixed(1) + '%"></span></div>' +
      '<span class="label">' + esc(m.name) + ' to date ' + fmt(credit) + ' / ' + fmt(m.target) + '</span></div>' +
      (out && out.note ? row('briefing-pick', out.label + ' this week', esc(E.describeCard(state, out.card).name) + ' · ' + esc(out.note)) : '') +
      row('briefing-neck', 'Bottleneck', model.neck ? '<b>' + esc(model.neck.st.name) + '</b> · ' + model.neck.order.length + ' queued' : 'No bottleneck') +
      row('briefing-slots', 'Open slots', open.length ? open.map(function (c) { return esc(c.st.name) + ' <b>' + c.free + '</b>'; }).join(' · ') : 'None: every milestone is full') +
      row('briefing-next', 'Next week only', next.length ? next.map(function (c) { return chip(c, '', 'next'); }).join(' ') : 'None') + '</div>' +
      '<div class="brief-hand" data-test="briefing-hand"><span class="label">Equipped ' + state.equipped.length + '/' + state.config.maxPermanentPerks + '</span><div class="face-grid">' + equippedFaces('brief-hand-card') + '</div></div></div>';
  }

  // ---------- the game's popups ----------
  function gamePopup(mode) {
    const last = state.settlements[state.settlements.length - 1];
    const maxPerks = state.config.maxPermanentPerks;
    // Spec 2.1: a weather issue has a plain grey tag (fun ones have none, so they stay a surprise).
    const kindTag = function (iss) { return E.issueKind(state, iss.templateId) === 'weather' ? '<span class="kind-tag" data-test="issue-kind">WEATHER</span>' : ''; };
    const issJob = function (iss, job) {
      // Build 18: a milestone-wide issue has no Job: "Whole milestone · N Jobs active, N waiting" (spec 2.1).
      if (!job) {
        const jobs = E.stageJobs(state, iss.stage), act = jobs.filter(function (j) { return E.activeCount(j) > 0; }).length;
        return '<div class="iss-job"><b class="iss-id">' + esc(stageName(iss.stage)) + '</b><span class="iss-name">Whole milestone · ' + act + ' Job' + (act === 1 ? '' : 's') + ' active, ' +
          (jobs.length - act) + ' waiting</span><span class="label">' + esc(E.clockView(state).day) + '</span></div>';
      }
      return '<div class="iss-job"><b class="iss-id">' + esc(job.id) + '</b><span class="iss-name">' + esc(job.name) + ' · ' + esc(job.hub) + '</span><span class="label">' + fmt(job.passings) +
        ' passings · ' + esc(stageName(iss.stage)) + (iss.housing !== null && iss.housing >= 0 ? ' · housing ' + (iss.housing + 1) + ' of ' + job.housings : '') + ' · ' + esc(E.clockView(state).day) + '</span></div>';
    };
    if (mode === 'issue') {
      const iss = state.issue, abv = E.issueAbility(state); // abv: Escalate as a third card (Build 14)
      const job = E.jobById(state, iss.jobId);
      // Spec 5.3: a covered issue shows one card, "Covered by <card>", and Continue: no choice, no roll.
      if (iss.covered) {
        return { id: 'issue', label: 'Issue · covered · board paused', title: esc(iss.title), counter: kindTag(iss) + '<span class="issue-badge">ISSUE</span>',
          body: issJob(iss, job) + '<p class="iss-text">' + esc(iss.text) + ' ' + esc(iss.covered.by) + ' covers it: no delay and no choice.</p>' +
            choicesHtml('Issue choices', coveredCard(iss.covered), 'issue-choices one'),
          primary: confirmBtn('issue-confirm', 'Continue') };
      }
      return { id: 'issue', label: 'Issue · board paused', title: esc(iss.title), counter: kindTag(iss) + '<span class="issue-badge">ISSUE</span>',
        body: issJob(iss, job) + '<p class="iss-text">' + esc(iss.text) + ' The whole board is paused until you choose.</p>' +
          choicesHtml('Issue choices', iss.options.map(function (o, i) { return issueCard(o, i, null, E.optionNotes(iss, i).concat(o.kind === 'safe' ? safeNote() : [])); }).join('') + (abv ? abilityIssueCard(abv) : ''), 'issue-choices' + (abv ? ' three' : '')),
        primary: confirmBtn('issue-confirm', abv && abv.ready ? 'Select a card' : 'Select Safe or Risky') };
    }
    if (mode === 'issue-result') {
      // The same frame as the issue (its strokes are hashed from 'issue'); the cards stay where they were. A held result
      // (Build 14) adds the offer strip under the cards, Accept result and the ability as the primary.
      const rec = issueHold.record, job = E.jobById(state, rec.jobId), st = FB.issueStamp(rec), o = rec.outcome;
      const chosen = rec.options[rec.choice], again = issueHold.again, reroll = !!issueHold.reroll, abv = issueHold.abCard;
      const offer = issueHold.pending ? E.lossOffer(state) : null, coin = issueHold.pending ? E.coinOffer(state) : null;
      const covered = o.kind === 'covered';
      const detail = '<div class="choice-detail has-sel iss-result-detail" data-test="choice-detail"><div class="cd-body"><b class="pd-name">' + esc(o.label) + '</b>' +
        '<span class="pd-eff">' + esc(o.consequences.join(' ')) + '</span>' + (chosen && chosen.kind === 'risky' && !chosen.same && !covered && !o.ability && !offer && !coin && !o.coin ? '<span class="pd-eff off">' + esc(o.success ? chosen.failure.label + ': ' + chosen.failure.consequences.join(' ')
          : chosen.success.label + ': ' + chosen.success.consequences.join(' ')) + '</span>' : '') +
        (again ? '<span class="pd-eff off">' + (reroll ? 'First roll: ' : 'Roll: ') + esc(again.label) + '</span>' : '') +
        (rec.approved ? '<span class="pd-eff" data-test="permits-approved">' + esc(approvedText(rec.approved)) + '</span>' : '') + '</div></div>';
      return { id: 'issue', label: offer || coin ? 'Issue · result · waiting for you' : 'Issue · result · board paused', title: esc(rec.title), counter: kindTag(rec) + '<span class="issue-badge">ISSUE</span>',
        body: issJob(rec, job) + '<p class="iss-text">' + esc(rec.text) + '</p>' +
          '<div class="choices issue-choices iss-result' + (abv ? ' three' : covered ? ' one' : '') + '" data-test="choices" data-result="' + st.kind + '"' + (again ? ' data-again="1"' : '') + '>' +
          (covered ? coveredCard(rec.covered, { stamp: st }) : rec.options.map(function (op, i) { return issueCard(op, i, { chosen: i === rec.choice, outcome: o, stamp: st, again: !!again, reroll: reroll, more: rec.approved ? approvedText(rec.approved) : '' }); }).join('')) +
          (abv ? abilityIssueCard(abv, { chosen: rec.choice === 2, stamp: st }) : '') + '</div>' +
          detail + (offer ? offerHtml(offer) : coin ? coinOfferHtml(coin) : o.coin ? coinResultHtml(o.coin) : '') + '<p class="sr-only" role="status" aria-live="polite" data-test="issue-result-live"></p>',
        secondary: offer ? [secBtn('data-test="issue-accept" data-accept="1"', 'Accept result')] : coin ? [secBtn('data-test="coin-keep" data-accept="1"', 'Keep the win')] : undefined,
        primary: coin ? primaryBtn('data-test="coin-flip" data-flip="1"', 'Flip the coin') : offer ? primaryBtn('data-test="issue-use-ability" data-use-ability="1"', esc(offer.name + ' · ' + offer.button)) : primaryBtn('data-test="issue-result-continue" data-result-close="1"', 'Continue') };
    }
    if (mode === 'keep') {
      const list = state.opening.keep, n = list.length, who = PMS.nameOf(state.pm.id);
      return { id: 'keep', label: PJ.runLabel(run) + ' · Year ' + state.year + ' · ' + esc(PMS.get(state.pm.id).sign.name), title: 'Keep one perk from last year', counter: counter('Perks', state.equipped.length + ' / ' + maxPerks),
        body: '<p class="pf-intro">' + esc(who) + ' keeps one of the perks you ended Year ' + (state.year - 1) + ' with, at its tier. Then you pick your starting perk as usual.</p>' +
          choicesHtml('Perks to keep', list.map(function (c) { return cardFace(c, { value: c.familyId, hook: 'keep-pick', action: 'Keep ' + E.describeCard(state, c).name, slot: 'permanent' }); }).join(''),
            'face-grid offers' + (n >= 4 ? ' wide' : '') + (n >= 5 ? ' many' : '') + (n >= 6 ? ' wider' : ''), true, ' style="--n:' + n + ';--cap:' + (n >= 6 ? 172 : n === 5 ? 184 : n === 4 ? 232 : 208) + 'px"'),
        primary: confirmBtn('keep-take', 'Select a perk') };
    }
    if (mode === 'opening') {
      const later = (state.year || 1) > 1, twice = state.pm && state.pm.id === 'peg' && !later, second = !!state.opening.second, kept = later && state.pm && state.pm.keep && state.equipped.length > 1;
      return { id: 'opening', label: PJ.runLabel(run) + ' · starting perk, once per year', title: later ? 'Year ' + state.year + ': pick your starting perk' : second ? 'Pick a second starting perk' : 'Pick your starting perk', counter: counter('Perks', state.equipped.length + ' / ' + maxPerks),
        body: '<p class="pf-intro">' + (state.pm ? '<span data-test="opening-signature">' + esc(PMS.nameOf(state.pm.id)) + '\'s signature card is already in your hand' + (later ? ', at the tier it had' : '') + '.</span> ' : '') + (later ? (kept ? 'You kept ' + esc(E.describeCard(state, state.equipped[1]).name) + '; your other perks were reset for Year ' : 'Your perks were reset for Year ') + state.year + '; your tokens, bonus bank and unfinished Jobs carried over. ' : '') +
          'Choose one ' + (state.pm ? 'more ' : '') + 'permanent perk before January Week 1' + (twice ? second ? ': your second of two' : ': your first of two' : '') + '. It equips immediately; the clock does not start until you press Start January Week 1.</p>' +
          choicesHtml('Starting perks', state.opening.offered.map(function (c, i) { return cardFace(c, { value: i, hook: 'opening-pick', action: 'Take ' + E.describeCard(state, c).name, slot: 'permanent' }); }).join(''),
            'face-grid offers' + (state.opening.offered.length >= 4 ? ' wide' : '') + (state.opening.offered.length >= 5 ? ' many' : ''), true, ' style="--n:' + state.opening.offered.length + ';--cap:' + (state.opening.offered.length >= 5 ? 184 : state.opening.offered.length === 4 ? 232 : 208) + 'px"') +
          '<p class="meta pf-foot">' + seedLine() + '</p>',
        // 25.0: before Year 1, back to the length cards.
        secondary: later ? [] : [secBtn('data-test="opening-back" data-sv="opening-back"', 'Back')],
        primary: confirmBtn('opening-take', 'Select a perk') };
    }
    if (mode === 'draft' || mode === 'week-ready') {
      const m = E.monthView(state);
      const top = reportTop(last);
      const spec = { id: mode, label: mode === 'draft' ? 'Week report · draft' : 'Week report · next week', title: top.title, counter: tokensCounter() };
      const views = { equipped: equippedView(mode === 'week-ready', last), settlement: settlementView(last, top.closed, mode === 'week-ready'), issues: issuesView(last) };
      if (mode === 'week-ready') {
        return tabbed(Object.assign(spec, {
          body: briefingHtml(),
          secondary: [minimizeBtn(), '<span class="pf-hint" data-test="ready-hint">Reorder your queues before starting</span>'],
          primary: primaryBtn('data-test="report-start" data-start-next', 'Start ' + esc(m.name) + ' Week ' + m.weekOfMonth) }), reportTabs(), views);
      }
      const full = state.equipped.length >= maxPerks, phone = isPhone();
      const cost = state.config.rerolls.upgradeCost, tiers = E.upgradeTiers(state), free = E.freeLeft(state);
      // Design Lead's free rerolls go first (FREE and how many are left, in green), then Peg's of the month (26.1); then the paid reroll, as before.
      const rerollNote = free && !state.draft.free ? 'Free reroll (' + PMS.get('peg').sign.name + '): replaces the offers' + (E.pegFirst(state) ? ', a tier higher' : '') + '. ' + free + ' left this month; unused ones are lost when it ends.' : free ? 'Free reroll (Design Lead): replaces the offers. ' + free + ' left in this draft; unused ones are lost when it ends.'
        : state.draft.rerolled ? 'Already rerolled this draft' : state.tokens < 1 ? 'No tokens' : 'Spends 1 token; replaces the offers';
      const rerollBtn = '<button type="button" class="ghost" data-test="draft-reroll" data-reroll="1"' + (!free && (state.draft.rerolled || state.tokens < 1) ? ' disabled' : '') + ' title="' + esc(rerollNote) + '">' +
        (free ? 'Reroll · <span class="free">FREE</span><span class="ct" data-test="free-rerolls" aria-label="' + free + ' free reroll' + (free === 1 ? '' : 's') + '">' + free + '</span>' : phone ? 'Reroll · 1' : 'Reroll · 1 token') + '</button>';
      const upTitle = 'Spends ' + cost + ' tokens and uses this pick: one perk goes up ' + (tiers > 1 ? tiers + ' tiers (Permit Lead; never past Superior)' : 'one tier') +
        (endLv('permitUpgrade') > 1 ? '. ' + (state.config.ends.permitFreePer * (endLv('permitUpgrade') - 1)) + '% chance it spends no tokens' : '');
      const upLabel = tiers > 1 ? (phone ? '+' + tiers + ' tiers' : 'Upgrade · +' + tiers + ' tiers') : (phone ? 'Upgrade · ' : 'Upgrade perk · ') + cost;
      // Construction Manager: the reserved card first, behind a divider, then the offers, each with a Reserve button
      // (while the month has reserves left). Reserving is extra: the pick is still taken as usual.
      const res = E.reservedOffer(state), cm = endLv('reserve') > 0, left = E.reservesLeft(state);
      const perMonth = cm ? state.config.ends.reserves[Math.min(endLv('reserve'), state.config.ends.reserves.length) - 1] : 0;
      const takeText = function (c) { const d = E.describeCard(state, c); return 'Take ' + d.name + (full && d.duration === 'Permanent perk' ? ' · replace a perk' : ''); };
      const offers = state.draft.offered.map(function (c, i) {
        const face = cardFace(c, { value: i, hook: 'draft-pick', action: takeText(c) });
        if (!cm) return face;
        return '<div class="offer-col">' + face + (left ? '<button type="button" class="res-btn" data-test="reserve-button" data-reserve="' + i + '" title="' +
          esc('Reserve ' + E.describeCard(state, c).name + ' on top of your pick, and take it at any later draft' + (state.cardReserve.card ? ' (replaces your reserved card)' : '')) + '">' +
          BOOKMARK + 'Reserve' + (perMonth > 1 ? ' · ' + left + ' left' : '') + '</button>' : res ? '<span class="res-gap" aria-hidden="true"></span>' : '') + '</div>';
      }).join('');
      let cards = offers;
      if (res) {
        const r = state.cardReserve, since = 'Reserved in ' + state.config.months[r.month].name + (r.year !== state.year ? ', Year ' + r.year : '');
        cards = '<div class="offer-col res-col">' + cardFace(res, { value: E.RESERVED, hook: 'draft-reserved', action: takeText(res), reserved: true }) +
          '<span class="res-since label" data-test="reserved-since">' + esc(since) + '</span></div>' +
          '<div class="res-div" role="img" aria-label="Divider: your reserved card, then this draft" data-test="reserve-divider"><span class="rd-line" aria-hidden="true"><svg class="rd-a rd-a1" width="10" height="9" viewBox="0 0 10 9"><path d="M5 1 L2 8 M5 1 L8 8"/></svg><svg class="rd-a rd-a2" width="10" height="9" viewBox="0 0 10 9"><path d="M5 1 L2 8 M5 1 L8 8"/></svg></span><span class="rd-label" aria-hidden="true">Reserved · 1 / 1</span></div>' + offers;
      }
      const n = state.draft.offered.length + (res ? 1 : 0);
      const hint = cm && left ? '<span class="res-hint" data-test="reserve-hint">Construction Manager: you can also reserve ' + left + ' card' + (left === 1 ? '' : 's') + ' this month, on top of your pick.</span>' : '';
      return tabbed(Object.assign(spec, {
        body: top.html + '<div class="pf-row"><h3>Pick a card for ' + esc(state.draft.rollover ? m.nextName + ' Week 1' : m.name + ' Week ' + (m.weekOfMonth + 1)) + '</h3>' + hint + '</div>' +
          choicesHtml('Draft offers', cards, 'face-grid offers' + (n >= 4 ? ' wide' : '') + (n >= 5 ? ' many' : '') + (n >= 6 ? ' wider' : '') + (res ? ' has-res' : '') + (cm ? ' cols' : ''), true,
            ' style="--n:' + state.draft.offered.length + ';--cap:' + (res ? (n >= 5 ? 172 : 208) : n >= 5 ? 184 : n === 4 ? 232 : 208) + 'px"'),
        // On a phone the tools take shorter labels (design/phone.md); the full meaning stays in their titles.
        secondary: [minimizeBtn(), full ? secBtn('data-test="draft-skip" data-skip="1" title="Keep your build; no card this week"', phone ? 'Skip' : 'Skip draft') : ''],
        tools: [rerollBtn,
          E.upgradeOptions(state).length ? '<button type="button" class="ghost" data-test="draft-upgrade" data-upgrade-open="1"' + (state.tokens < cost ? ' disabled' : '') +
            ' title="' + esc(upTitle) + '">' + upLabel + '</button>' : ''],
        primary: confirmBtn('draft-take', 'Select a card') }), reportTabs(), views);
    }
    if (mode === 'upgrade') {
      const cost = state.config.rerolls.upgradeCost, tiers = E.upgradeTiers(state);
      const up = tiers > 1 ? tiers + ' tiers up' : 'one tier up'; // Permit Lead: two tiers (never past Superior)
      const opts = E.upgradeOptions(state);
      const cards = opts.map(function (c) {
        return cardFace(c, { value: c.familyId, hook: 'upgrade-select', action: 'Upgrade ' + E.describeCard(state, c).name + ' · ' + cost + ' tokens', slot: 'permanent' });
      }).join('');
      const previews = opts.map(function (c) {
        const cur = E.describeCard(state, c), to = E.upgradedRarity(state, c.rarity);
        return '<div class="swap-left" data-preview="' + esc(c.familyId) + '" hidden><span class="label">After upgrade · ' + esc(E.RARITY_NAMES[to]) + '</span>' +
          cardFace({ familyId: c.familyId, rarity: to }, { as: 'static', hook: 'upgrade-preview', slot: 'permanent' }) +
          '<p class="meta">Now (' + esc(cur.rarityName) + '): ' + esc(cur.effect) + '</p></div>';
      }).join('');
      const freeChance = endLv('permitUpgrade') > 1 ? ' · ' + (state.config.ends.permitFreePer * (endLv('permitUpgrade') - 1)) + '% chance it is free' : '';
      return { id: 'upgrade', label: 'Week report · upgrade a perk', title: 'Upgrade perk', counter: tokensCounter(),
        body: '<div class="swap"><div>' + previews + '<div class="swap-left" data-preview-hole><span class="label">After upgrade</span><span class="card-hole">Select a perk to see it ' + up + '</span></div></div>' +
          '<div class="swap-right"><span class="label">' + cost + ' tokens · uses this draft pick · ' + up + ', from next week' + freeChance + '</span>' + choicesHtml('Perks you can upgrade', cards, 'face-grid grid') + '</div></div>',
        secondary: [secBtn('data-test="dialog-back" data-back="1" data-esc', 'Back to offers')],
        primary: confirmBtn('upgrade-confirm', 'Select a perk to upgrade') };
    }
    if (mode === 'replace') {
      const incoming = replaceOffer === E.RESERVED ? E.reservedOffer(state) : state.draft.offered[replaceOffer];
      const cards = state.equipped.map(function (c) { return cardFace(c, { value: c.familyId, hook: 'replace-pick', action: 'Replace ' + E.describeCard(state, c).name, stamp: true, slot: 'permanent' }); }).join('');
      return { id: 'replace', label: 'Week report · replace a perk', title: 'Permanent perks are full (' + maxPerks + ')', counter: counter('Perks', state.equipped.length + ' / ' + maxPerks),
        body: '<div class="swap"><div class="swap-left"><span class="label">Taking</span>' + cardFace(incoming, { as: 'static', hook: 'taking-card', slot: 'permanent' }) + '</div>' +
          '<div class="swap-right"><span class="label">Equipped ' + state.equipped.length + ' / ' + maxPerks + '</span>' + choicesHtml('Equipped perks', cards, 'face-grid grid replace-grid', true) + '</div></div>',
        secondary: [secBtn('data-test="dialog-back" data-back="1" data-esc', 'Back to draft')],
        primary: confirmBtn('replace-confirm', 'Select a perk to replace') };
    }
    if (mode === 'reserve-replace') {
      // Construction Manager has one reserve slot: reserving while it holds a card asks first (R9-Reserve-Hand-Desktop).
      const old = state.cardReserve.card, inc = state.draft.offered[reserveAsk];
      const on = E.describeCard(state, old).name, nn = E.describeCard(state, inc).name;
      const mini = function (c) { return miniCard(c, { as: 'hand', slot: E.describeCard(state, c).duration === 'Permanent perk' ? 'permanent' : 'reserved' }); };
      return { id: 'reserve-replace', label: 'Construction Manager · 1 slot', title: 'Replace your reserved card?',
        body: '<div class="rr-swap" data-test="reserve-swap">' + mini(old) + '<svg class="rr-arrow" aria-hidden="true" width="40" height="16" viewBox="0 0 40 16"><path d="M2 8 H34 M28 3 L35 8 L28 13"/></svg>' + mini(inc) +
          '<p class="rr-cap">' + esc(on) + ' leaves your reserve. ' + esc(nn) + ' takes its place. Your pick for this draft isn’t affected.</p></div>',
        secondary: [secBtn('data-test="reserve-keep" data-back="1" data-esc', 'Keep ' + esc(on))],
        primary: primaryBtn('data-test="reserve-confirm" data-reserve-yes="1"', 'Reserve ' + esc(nn)) };
    }
    if (mode === 'recap') {
      const r = state.recap || state.monthResults[state.monthResults.length - 1];
      const index = state.monthResults.indexOf(r) >= 0 ? state.monthResults.indexOf(r) : state.monthResults.length - 1;
      const wk = E.monthView(state).weekOfMonth;
      const weekStats = '<h3>' + esc(r.month) + ' Week ' + wk + '</h3>' + weekStrip(last, false) + settlementHtml(last);
      const pushed = '<h3>' + (state.runComplete ? 'Unfinished Jobs' : 'Pushed Jobs') + ' by milestone</h3>' + pushGroupsHtml(r);
      const tabs = [['cards', 'Report', 'report-tab-report'], ['breakdown', 'Breakdown', 'recap-breakdown'], ['issues', 'Issues', 'report-issues']];
      if (!state.runComplete) {
        const next = E.monthView(state).nextName;
        return tabbed({ id: 'recap', label: 'Month closed', title: esc(r.month) + ' closed', body: monthBanner(r, index, true) +
            '<p>A miss does not end the run. ' + esc(next) + ' starts with fresh monthly counters. Outstanding raw shortfall and unfinished Jobs carry forward.</p>',
          primary: primaryBtn('data-test="recap-continue" data-continue="1"', 'Continue to ' + esc(next)) }, tabs,
          { breakdown: '<div class="view-panel" data-test="breakdown-view" tabindex="0">' + weekStats + pushed + '</div>', issues: issuesView(last) });
      }
      const year = E.fiscalYearView(state);
      const met = state.monthResults.filter(function (x) { return x.met; }).length;
      // 25.0: the Project's years on the milestone line. A Project's last year passed completes it; it can go on as Endless.
      const len = PJ.goal(run), out = PJ.outcome(run, year.year, year.won), passed = year.won ? year.year : year.year - 1, spoiled = projectSpoiled(run, len || run.length);
      const spec = { id: 'recap', label: PJ.runLabel(run) + ' · ' + esc(PMS.nameOf(run.pm)) + ' · year result', title: out === 'complete' && !spoiled ? 'Project complete' : year.won ? 'Year ' + year.year + ' complete' : !len && passed ? 'You lasted ' + PJ.years(passed) : 'The Project ends in Year ' + year.year,
        counter: counter('Years passed', len ? passed + ' / ' + len : String(passed)) };
      const route = '<div class="year-route" data-test="year-route" data-outcome="' + (out === 'complete' && spoiled ? 'spoiled' : out) + '" role="img" aria-label="' + esc('Years passed: ' + passed + (len ? ' of ' + len : '') + (year.won ? '' : '. Year ' + year.year + ' missed') + '.') + '">' +
        PJ.route(len, { w: 480, h: 64, r: 17, done: passed, lost: year.won ? null : year.year, open: spoiled }) + '</div>';
      const cell = function (label, value) { return '<span><span class="label">' + label + '</span>' + value + '</span>'; };
      const g = state.config.years, pct = function (x) { return Math.round((x - 1) * 1000) / 10 + '%'; };
      // A won year offers the next one (goal growth from config.years); a missed year ends the Project.
      const next = year.won
        ? '<div class="next-year" data-test="next-year">' + (out === 'complete' && spoiled ? '<p data-test="project-spoiled">This Project already ended with a missed year, so it doesn\'t count in the records.</p>' : out === 'complete' ? '<p data-test="project-complete">Finish here, or <b>keep this Project going as Endless</b> with the same tech tree and bonus bank. It stays completed either way.</p>' : '') +
          '<h3>Year ' + (year.year + 1) + '</h3>' +
          '<p>Goal: <b class="gold" data-test="next-year-goal">' + fmt(year.nextGoal) + '</b> raw passings <span class="meta">(' + fmt(year.target) + ' × ' + g.goalGrowth +
          ', rounded to ' + g.roundTo + ')</span></p>' +
          '<p data-test="next-year-jobs">More work comes in too: ' + pct(g.jobsGrowth) + ' more scheduled Jobs than this year, with ' + pct(E.growthInto(state, year.year + 1)) + ' more passings in all.</p>' +
          '<p>The twelve monthly goals grow by the same factor. Your bonus bank (<b>' + fmt(state.bonusBank) + '</b>), tokens and unfinished Jobs carry over. ' +
          '<b>Perks reset:</b> every equipped card is cleared' + (state.pm && state.pm.id === 'peg' ? ' but one that you choose' : '') + ', and an opening draft follows, as before Year 1.</p></div>'
        : '<p data-test="project-ended"><b>A missed year ends the Project.</b>' + (run.kept && run.length && !spoiled ? ' It stays completed as a ' + PJ.label(run.length) + '.' : '') + ' A New Project starts again at Year 1 with the base goals and an empty bonus bank.</p>';
      return tabbed(Object.assign(spec, {
        // 26.0: the PM with the year's stamp (No PM: the five robots) beside it.
        body: '<div class="year-top">' + pmCard(run.pm || 'none', { result: { mood: year.won ? 'win' : 'lose', gold: year.won, stamp: out === 'complete' && !spoiled ? 'PROJECT COMPLETE' : year.won ? 'YEAR PASSED' : 'YEAR MISSED' } }) +
          '<div class="year-side">' + route + '<div class="month-banner year ' + (year.won ? 'met' : 'missed') + '" data-test="year-result"><div class="mb-row"><span class="mb-badge">' +
          (year.won ? 'ANNUAL GOAL MET ' + icon('check') : 'ANNUAL GOAL MISSED ' + icon('cross')) + '</span><span class="mb-text">' + fmt(year.raw) + ' / ' + fmt(year.target) + ' raw passings' +
          (year.remaining ? ' · short by ' + fmt(year.remaining) : '') + '</span></div></div>' +
          '<div class="strip" data-test="report-strip">' + cell('Months met', '<b>' + met + '</b><small>of ' + state.monthResults.length + '</small>') + cell('Annual raw', '<b class="gold">' + fmt(state.runTotals.rawPassings) + '</b>') +
          cell('Bonus this year', '<b>' + fmt(state.runTotals.bonusPassings) + '</b>') + cell('Bonus bank', '<b>' + fmt(state.bonusBank) + '</b>') + '</div>' + pmNews(run.id + ':year') + '</div></div>' +
          monthBanner(r, index, true) + next +
          '<p class="meta">' + seedLine() + '</p>',
        secondary: [secBtn('data-test="recap-view-board" data-hide-recap="1" data-esc', 'View board'), year.won ? secBtn('data-test="recap-newrun" data-sv="newrun"', 'New Project') : secBtn('data-test="recap-same" data-sv="same-again"', 'Same choices again')],
        tools: [secBtn('data-test="recap-export" data-sv="export"', 'Export backup'), secBtn('data-test="recap-year-stats" data-sv="year-stats"', 'Year stats')]
          .concat(year.won ? [secBtn('data-test="recap-tree" data-sv="tree"', 'Tech tree')] : []),
        primary: year.won ? primaryBtn('data-test="recap-next-year" data-next-year="1"', out === 'complete' ? 'Keep going' : 'Start Year ' + (year.year + 1))
          : primaryBtn('data-test="recap-newrun" data-sv="newrun"', 'New Project') }), tabs,
        { breakdown: '<div class="view-panel" data-test="breakdown-view" tabindex="0"><h3>Months</h3>' + monthsTable() + weekStats + pushed + '</div>', issues: issuesView(last) });
    }
    return null;
  }

  // Whether a Project (a run, or a game of the history) had a missed year before it passed this many years (record.js).
  function projectSpoiled(r, years) { return !!years && REC.spoiled(record, r.projectId || r.project || r.id, years); }
  function projectText(r) { return PJ.fullLabel(r, projectSpoiled(r, r.length)) + ' · ' + PMS.nameOf(r.pm); }
  // The reserve as it stands (the card and the month's count), for the redraw keys.
  function reserveKeyOf() { const r = state && state.cardReserve; return r ? (r.card ? r.card.familyId + r.card.rarity : '-') + ':' + r.used + ':' + r.key : ''; }
  // ---------- popup guard (18.1) ----------
  // For POPUP_GUARD_MS after a popup opens or changes to another screen, presses inside it (mouse, touch, Enter, Space) do
  // nothing, so fast Follow Up clicking cannot select a card or press a button. A press counts from where it began: one
  // that began before the popup opened, or during the guard, does nothing when it is released, however late. Times are the
  // events' own, so a press queued behind a slow drawing still counts as early. Tabs, a selection and new offers are the
  // same screen. Escape and the arrow keys are not presses. Nothing shows the guard; data-test-guard is a test hook.
  const POPUP_GUARD_MS = 400;
  const guard = { key: '', seq: 0, until: 0, timer: null, press: null, presses: {}, keys: {} };
  function guardPopup() {
    const mode = overlayMode();
    const key = !mode || mode === 'start' ? '' : screen ? 'screen|' + mode : [mode, state.year, state.week, state.issue ? state.issue.id : '', issueHold ? issueHold.id : ''].join('|');
    if (key === guard.key) return;
    guard.key = key;
    guard.seq++;
    clearTimeout(guard.timer);
    $('dialog').removeAttribute('data-test-guard');
    if (!key) return;
    guard.until = performance.now() + POPUP_GUARD_MS;
    Object.keys(guard.keys).forEach(function (k) { guard.keys[k] = true; }); // a key held since before does nothing here
    $('dialog').setAttribute('data-test-guard', '');
    guard.timer = setTimeout(function () { $('dialog').removeAttribute('data-test-guard'); }, POPUP_GUARD_MS + 20);
  }
  const guarded = function (ev) { return !!guard.key && Math.min(ev.timeStamp, performance.now()) < guard.until; };
  const inDialog = function (ev) { return !!guard.key && $('dialog').contains(ev.target); };
  const dropEvent = function (ev) { ev.preventDefault(); ev.stopImmediatePropagation(); };
  // On the window, capturing: before every other handler of the page.
  // Each pointer's press is kept by its id, and a click is judged by its own press. A finger that is not the primary one counts
  // too: Firefox can take an earlier finger for still down, and then sends clicks for the "second" one.
  window.addEventListener('pointerdown', function (ev) {
    if (ev.isPrimary !== false) guard.presses = {}; // no other finger is down
    guard.press = guard.presses[ev.pointerId] = { ok: !guarded(ev), seq: guard.seq };
  }, true);
  const pressCounts = function (press) { return !press || (press.ok && press.seq === guard.seq); };
  // An ignored press does not move the focus or open a list either.
  window.addEventListener('mousedown', function (ev) { if (inDialog(ev) && !pressCounts(guard.press)) dropEvent(ev); }, true);
  window.addEventListener('click', function (ev) {
    // A script's own click (Escape's) is not a press. detail 0: a key's click, or an assistive tool's.
    if (!ev.isTrusted || !inDialog(ev)) return;
    const press = guard.presses[ev.pointerId] || guard.press;
    if (ev.detail > 0 && press ? !pressCounts(press) : guarded(ev)) dropEvent(ev);
    if (ev.detail > 0) { delete guard.presses[ev.pointerId]; guard.press = null; }
  }, true);
  window.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    if (!ev.repeat) guard.keys[ev.key] = guarded(ev);
    if (guard.key && guard.keys[ev.key]) dropEvent(ev);
  }, true);
  window.addEventListener('keyup', function (ev) {
    if (guard.key && guard.keys[ev.key]) ev.preventDefault(); // Space clicks a button when it is released
    delete guard.keys[ev.key];
  }, true);
  window.addEventListener('blur', function () { guard.keys = {}; });

  // The score panel's top line: one line, or two broken at the dots when it does not fit (a phone at 320).
  let scoreHeadKey = '';
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { scoreHeadKey = ''; }); // measured again in the game's own letters
  function fitScoreHead() {
    const e = $('h-target-label').parentNode, key = e.textContent + '|' + e.clientWidth;
    if (key === scoreHeadKey) return;
    scoreHeadKey = key;
    e.classList.remove('two');
    e.classList.toggle('two', e.children[0].scrollWidth + e.children[1].scrollWidth + 8 > e.clientWidth);
  }

  // ---------- popup scrollbars (19.0) ----------
  // One bar beside every part of a popup or of the phone's perk sheet that scrolls (styles.css .sbar hides the browser's
  // own). Drawn over the page and placed from the scrolling part's box: in its right padding, or in the space beside it.
  const BAR_W = 10, BAR_PARTS = '.pf-body, .report-panel, .view-panel, .tab-panel, .tt-details, .tt-mapwrap, .abp-grid, .abp-rows, .cd-body, .ps-detail, .psheet';
  let bars = [];
  function syncBars() {
    const over = !$('overlay').hidden, root = over ? $('overlay') : perkSheet && isPhone() ? $('perks') : null;
    const parts = !root ? [] : Array.from(root.querySelectorAll(BAR_PARTS)).filter(function (e) {
      return e.scrollHeight > e.clientHeight + 1 && e.clientHeight > 40 && !e.closest('.tab-sizer') && /auto|scroll/.test(getComputedStyle(e).overflowY);
    });
    bars = bars.filter(function (b) { if (parts.indexOf(b.of) >= 0) return true; b.el.remove(); return false; });
    parts.forEach(function (e) {
      let b = bars.find(function (x) { return x.of === e; });
      if (!b) {
        b = { of: e, el: document.createElement('div') };
        b.el.className = 'sbar'; b.el.setAttribute('aria-hidden', 'true'); b.el.setAttribute('data-test', 'scrollbar'); b.el.innerHTML = '<span></span>';
        b.el.addEventListener('pointerdown', function (ev) { barDown(b, ev); });
        document.body.appendChild(b.el); bars.push(b);
      }
      const r = e.getBoundingClientRect(), frame = (e.closest('#dialog, .psheet') || e).getBoundingClientRect();
      const inside = parseFloat(getComputedStyle(e).paddingRight) >= BAR_W + 2, beside = frame.right - r.right >= BAR_W + 2;
      const x = inside ? r.right - BAR_W - 1 : beside ? r.right + 1 : r.right - BAR_W;
      const h = r.height, t = Math.max(28, h * e.clientHeight / e.scrollHeight), top = (h - t) * e.scrollTop / (e.scrollHeight - e.clientHeight);
      b.h = h; b.t = t;
      b.el.classList.toggle('phone', isPhone());
      b.el.style.cssText = 'left:' + x.toFixed(1) + 'px;top:' + r.top.toFixed(1) + 'px;height:' + h.toFixed(1) + 'px';
      b.el.firstChild.style.cssText = 'top:' + top.toFixed(1) + 'px;height:' + t.toFixed(1) + 'px';
    });
  }
  // Drag the thumb, or press the track to move one screen towards the press.
  function barDown(b, ev) {
    if (ev.button) return;
    ev.preventDefault();
    const e = b.of, per = (e.scrollHeight - e.clientHeight) / Math.max(1, b.h - b.t), y0 = ev.clientY, from = e.scrollTop;
    if (ev.target === b.el) { e.scrollTop += (ev.clientY < b.el.firstChild.getBoundingClientRect().top ? -1 : 1) * e.clientHeight * 0.9; return; }
    b.el.setPointerCapture(ev.pointerId); b.el.dataset.drag = '1';
    const move = function (m) { e.scrollTop = from + (m.clientY - y0) * per; };
    const end = function () { delete b.el.dataset.drag; b.el.removeEventListener('pointermove', move); };
    b.el.addEventListener('pointermove', move);
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { b.el.addEventListener(n, end, { once: true }); });
  }
  document.addEventListener('scroll', syncBars, { capture: true, passive: true });
  window.addEventListener('resize', syncBars);
  $('overlay').addEventListener('animationend', syncBars);
  $('perks').addEventListener('animationend', syncBars);
  setInterval(syncBars, 250); // a part that grew, shrank or slid without a scroll

  // Draws the popup, then starts its guard (after the drawing, so a slow one does not use the guard up).
  function renderOverlay() { drawOverlay(); guardPopup(); syncBars(); }
  function drawOverlay() {
    const mode = overlayMode();
    // The start screen (17.1) is its own layer, not a popup: on top, or under a popup opened from it (Stats, History,
    // New Project, a confirmation), which closes back to it.
    renderStart(startUnder(), mode === 'start');
    if (mode === 'start') {
      $('app').inert = true;
      if (lastOverlayKey !== 'start') {
        lastOverlayKey = 'start';
        $('overlay').hidden = true; $('dialog').innerHTML = ''; $('dialog').removeAttribute('data-test-screen'); choiceKey = ''; choiceSel = null;
      }
      return;
    }
    const key =screen ? 'screen|' + screenRev + '|' + isPhone() : !state ? 'none' : [mode, isPhone(), state.phase, state.week, replaceOffer, upgradeView, reportView, state.issue ? state.issue.id : '', issueHold ? issueHold.id : '', state.tokens,
      state.draft ? state.draft.offered.map(function (c) { return c.familyId + c.rarity; }).join() + '|' + E.freeLeft(state) : '', state.opening ? state.equipped.length : '', reserveAsk, reserveKeyOf()].join('|');
    if (key === lastOverlayKey) return;
    lastOverlayKey = key;
    const overlay = $('overlay');
    const dlg = $('dialog');
    $('app').inert = !!mode;
    if (mode && perkSheet) { perkSheet = false; perkSel = null; renderPerks(); }
    // Test hook: which popup is open (tests/browser/README.md). An attribute only; nothing styles or reads it.
    if (mode) dlg.setAttribute('data-test-screen', mode); else dlg.removeAttribute('data-test-screen');
    if (!mode) { overlay.hidden = true; dlg.innerHTML = ''; choiceKey = ''; choiceSel = null; reportView = 'cards'; return; }
    if (screen) {
      choiceKey = ''; choiceSel = screen.mode === 'lengths' && screen.length !== null ? String(screen.length) : screen.mode === 'pms' ? screen.pm : null;
      // The phone tree's map scrolls in its own area: a new selection on the same tab keeps its place.
      const mw = dlg.querySelector('.tt-mapwrap'), mwKey = mw && screen.mode === 'tree' ? dlg.querySelector('#tt-panel').getAttribute('aria-labelledby') : null, mwTop = mw ? mw.scrollTop : 0;
      dlg.innerHTML = popupHtml(screenPopup(screen));
      afterCards(dlg);
      if (mwKey) { const m2 = dlg.querySelector('.tt-mapwrap'), p2 = dlg.querySelector('#tt-panel'); if (m2 && p2 && p2.getAttribute('aria-labelledby') === mwKey) m2.scrollTop = mwTop; }
      renderRunStatus();
      overlay.hidden = false;
      if (screen.mode === 'lengths' || screen.mode === 'pms') { applyChoice(); dlg.focus(); return; } // as the other choice popups: focus on the frame
      const af = dlg.querySelector('[data-autofocus]') || dlg.querySelector('[data-test-primary]:not(:disabled)') || dlg.querySelector('button:not(:disabled)') || dlg;
      // A tree unlock selected by a click or tap keeps focus without the keyboard ring (Firefox would show it after a redraw).
      if (!lastInputKey && af.classList && af.classList.contains('tt-node')) af.focus({ focusVisible: false }); else af.focus();
      return;
    }
    // A new choice (another popup, other offers, another issue) starts with nothing selected.
    const ck = [mode, state.issue ? state.issue.id : '', state.draft ? state.draft.offered.map(function (c) { return c.familyId + c.rarity; }).join() : '', replaceOffer, state.week, reserveKeyOf()].join('|');
    if (ck !== choiceKey) {
      // A new choice starts with nothing selected and the report's own view (not Equipped / Settlement). The key is
      // rebuilt with that view so the frame is drawn once.
      if (reportView !== 'cards') { reportView = 'cards'; lastOverlayKey = ''; return drawOverlay(); }
      // A covered issue (spec 5.3) has one card: it starts selected, so Continue is ready at once.
      choiceKey = ck; choiceSel = mode === 'upgrade' ? upgradeSel : mode === 'issue' && state.issue && state.issue.covered ? '0' : null;
    }
    dlg.innerHTML = popupHtml(gamePopup(mode));
    overlay.hidden = false;
    fitCards(dlg); // the issue's result keeps the cards' text fitted as it was on the choice
    afterCards(dlg);
    if (mode === 'issue-result') { resultShown(dlg); return; }
    applyChoice();
    countReport(dlg);
    // A choice popup opens with focus on the frame, not on a card (a focus ring there would look like a selection); the
    // arrow keys or Tab go to the cards from there.
    const first = dlg.querySelector('[data-choice]') ? dlg : dlg.querySelector('[data-start-next]') || dlg.querySelector('[data-test-primary]:not(:disabled)') || dlg.querySelector('button:not(:disabled)');
    (first || dlg).focus();
  }

  $('dialog').addEventListener('click', function (ev) {
    const t = ev.target.closest('button');
    if (!t) return;
    const d = t.dataset;
    if (d.sv !== undefined) { screenAction(d.sv, t); return; }
    if (d.run !== undefined) { runAction(d.run); return; }
    if (screen && (screen.mode === 'lengths' || screen.mode === 'pms')) { if (d.choice !== undefined) selectChoice(t, true); else if (d.confirm !== undefined) confirmChoice(); return; }
    if (!state || screen) return;
    if (d.accept !== undefined) { acceptHeld(); return; }
    if (d.useAbility !== undefined) { useHeld(); return; }
    if (d.flip !== undefined) { flipHeld(); return; }
    // The issue result waits for Continue. A pointer's click (detail > 0) on it is always a new one (the click that confirmed
    // was on a card or Confirm); a click made by a key counts only from the next task on (ready), as the key handler does.
    if (d.resultClose !== undefined) { if (issueHold && !issueHold.pending && (issueHold.ready || ev.detail > 0)) endResult(); return; }
    if (d.choice !== undefined) { selectChoice(t, true); return; }
    // The report's header views (Equipped, Settlement, Breakdown) and Back: the body swaps inside the same frame.
    if (d.view !== undefined) { setReportView(d.view); return; }
    if (d.confirm !== undefined) { confirmChoice(); return; }
    message = '';
    if (d.minimize !== undefined) {
      reportMinimized = true;
      render(); $('h-action').focus(); return;
    } else if (d.startNext !== undefined) {
      E.startWeek(state, Date.now());
    } else if (d.continue) {
      const r = E.continueToNextMonth(state);
      message = r.ok ? '' : r.reason;
    } else if (d.reroll) {
      const r = E.rerollDraft(state);
      message = r.ok ? '' : r.reason;
    } else if (d.reserve !== undefined) {
      // Construction Manager: reserve a draft card (extra to the pick). With the slot full, ask first.
      const i = Number(d.reserve), name = E.describeCard(state, state.draft.offered[i]).name;
      const r = E.reserveCard(state, i);
      if (r.needsReplace) reserveAsk = i;
      else message = r.ok ? reservedMessage(name, r.card) : r.reason;
    } else if (d.reserveYes) {
      const name = E.describeCard(state, state.draft.offered[reserveAsk]).name;
      const r = E.reserveCard(state, reserveAsk, true);
      message = r.ok ? reservedMessage(name, r.card) : r.reason;
      reserveAsk = null;
    } else if (d.upgradeOpen) {
      upgradeView = true; upgradeSel = null;
    } else if (d.skip) {
      const r = E.skipDraft(state);
      message = r.ok ? 'Draft skipped; build unchanged.' : r.reason;
    } else if (d.back) { replaceOffer = null; upgradeView = false; upgradeSel = null; reserveAsk = null; }
    else if (d.hideRecap) recapHidden = true;
    else if (d.nextYear) {
      // Q4 close: the won year's result opens the tech tree once before the next year starts.
      const w = E.treeWindow(state);
      if (w.open && treeSeen !== treeCloseKey(w)) { treeSeen = treeCloseKey(w); openTree('close'); return; }
      startNextYear(Date.now());
    }
    render();
  });
  function reservedMessage(name, card) {
    return 'Reserved ' + name + (card.up ? ', and it rose to ' + E.RARITY_NAMES[card.rarity] : '') + '. Take it at any later draft.';
  }
  // Card text is fitted for the frame's width; fit it again when the window changes size.
  window.addEventListener('resize', function () { if (!$('overlay').hidden) { fitCards($('dialog')); afterCards($('dialog')); } afterCards($('perks')); afterCards(tipEl); });
  // Choice cards from the keyboard: arrows / Home / End move the selection, Enter selects (and confirms the selected card);
  // Space selects through the button's own click.
  $('dialog').addEventListener('keydown', function (ev) {
    const all = Array.prototype.slice.call($('dialog').querySelectorAll('[data-choice]'));
    if (!all.length) return;
    // From the frame itself (where a choice popup puts focus), the arrows step into the cards.
    if (ev.target === $('dialog') && ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].indexOf(ev.key) >= 0) {
      ev.preventDefault();
      selectChoice(['ArrowLeft', 'ArrowUp', 'End'].indexOf(ev.key) >= 0 ? all[all.length - 1] : all[0], true);
      return;
    }
    const c = ev.target.closest && ev.target.closest('[data-choice]');
    if (!c) return;
    const i = all.indexOf(c);
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
    if (step || ev.key === 'Home' || ev.key === 'End') {
      ev.preventDefault();
      selectChoice(ev.key === 'Home' ? all[0] : ev.key === 'End' ? all[all.length - 1] : all[(i + step + all.length) % all.length], true);
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      if (ev.repeat) return;
      if (c.dataset.choice === choiceSel) confirmChoice(); else selectChoice(c, true);
    }
  });

  // ---------- the issue result (release 13.1) ----------
  // The board stays paused while the result shows (the same pause as an info popup: no game time passes) until Continue; a
  // held key or the click that confirmed cannot close it (input counts from the next task on, and key repeats never do).
  // rec: the result to show (default: the last one); a held one (rec.pending) waits for Accept or the ability and keeps the
  // issue open, so the board is already stopped. abCard: the issue's ability card as it was shown (Build 14), or null.
  function startResult(rec, abCard) {
    rec = rec || state.lastIssueResult;
    const pending = !!rec.pending;
    issueHold = { id: rec.id + ':' + state.issueLog.length + (pending ? ':held' : ''), record: rec, abCard: abCard || null, pending: pending,
      token: pending ? null : SU.openPause(E, state, Date.now()), ready: false };
    // Second Chance (cards v2) rolls again: the lost first roll shows as "First roll". Second Look (24.0) makes the loss a win
    // without a roll: "Roll".
    if (rec.outcome && rec.outcome.first) { issueHold.again = rec.outcome.first; issueHold.reroll = rec.outcome.ability !== 'second-look'; }
    const hold = issueHold;
    setTimeout(function () { hold.ready = true; }, 0);
  }
  function endResult() {
    const hold = issueHold;
    if (!hold) return;
    issueHold = null;
    if (state && !passive && hold.token) SU.closeResume(E, state, Date.now(), hold.token);
    render();
  }
  // Shown: focus on Continue (a held result: on the frame), then the announcement, once. The key that confirmed cannot press
  // Continue: the handler below takes every Enter, Space and Escape while the result shows and ignores repeats and the first task.
  function resultShown(dlg) {
    const cont = issueHold.pending ? null : dlg.querySelector('[data-result-close]');
    (cont || dlg).focus();
    // Phone (Build 15.0): the cards are stacked rows and the body may scroll; it opens scrolled so the chosen row and its
    // stamp are in view, with as much of the outcome box under it as fits.
    const body = dlg.querySelector('[data-test="popup-body"]'), chosen = dlg.querySelector('.res-chosen');
    if (body && chosen && body.scrollHeight > body.clientHeight + 1) {
      const b = body.getBoundingClientRect(), c = chosen.getBoundingClientRect();
      if (c.bottom > b.bottom || c.top < b.top) body.scrollTop += c.top - b.top - 8;
      const strip = body.querySelector('.coin-offer'); // the coin (26.1) is always in view: before the choice, and as it lands
      if (strip) body.scrollTop += Math.max(0, strip.getBoundingClientRect().bottom - b.bottom + 8);
    }
    const offer = issueHold.pending ? E.lossOffer(state) : null, coin = issueHold.pending ? E.coinOffer(state) : null, flipped = issueHold.record.outcome.coin;
    const live = dlg.querySelector('[data-test="issue-result-live"]'), say = (flipped ? (flipped.heads ? 'Heads. ' : 'Tails. ') : '') + FB.issueStamp(issueHold.record).say + (offer ? ' ' + offer.name + ' is ready: ' + offer.offer + '.' : coin ? ' You can flip a coin. ' + coinText(coin) : '');
    setTimeout(function () { if (live.isConnected) live.textContent = say; }, 60);
  }
  document.addEventListener('keydown', function (ev) {
    if (!issueHold || ['Enter', ' ', 'Escape'].indexOf(ev.key) < 0) return;
    // A held result: Escape accepts it (the ability stays ready); Enter and Space work its buttons as usual.
    if (issueHold.pending) { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); if (!ev.repeat && issueHold.ready) acceptHeld(); } return; }
    ev.preventDefault(); ev.stopPropagation();
    if (ev.repeat || !issueHold.ready) return;
    endResult();
  }, true);

  // ---------- abilities (Build 14; design/abilities.md) ----------
  // The dock's three ability buttons (desktop: a group left of Pause; phone: a row above the dock), keys 1-3, what firing
  // shows (a stamp on the milestone's column, outlines on its targets, a chip on the column head, a log line, the button's
  // flash; the effect itself is src/abilityfx.js), the auto-clickers' ticking icons, and the picker in the tech tree.
  const AB = PM.abilities;
  const AB_FLASH_MS = 500, AB_STAMP_MS = 1500, AB_LOG_MS = 10000;
  let abFlash = {}, abRecent = null, abLogShown = 0, abLogAt = 0, lastAbil = '';
  const anyAbility = function () { return !!state && AB.LIST.some(function (a) { return E.abilityOwned(state, a.id); }); };
  // A short label of a running effect, for the column chip and the phone tab ("×3 · 1.4d").
  // An effect that also works in other milestones shows there too: Blanket Permit's speed in Construction (unless Night Shift is
  // faster) and Forecast's everywhere.
  function chipWord(id, stageId) {
    const n = function (k) { return AB.num(state, id, k); }, own = AB.get(id).stage === stageId;
    if (id === 'forecast') return own ? 'NO ISSUES' : '+' + n('pct') + '%';
    if (id === 'blanket-permit') { const b = !own && stageId === 'construction' && E.buildSpeed(state); return own ? 'OPEN' : b && b.id === id ? '×' + b.mult : null; }
    return !own ? null : id === 'night-shift' ? '×' + n('mult') : id === 'spare-crew' ? 'ALL CREWS' : '+' + n('pct') + '% RAW';
  }
  function runningChips(stageId) {
    const now = E.gameWeeks(state);
    return E.abilityEffects(state).filter(function (fx) { return E.abilityRunning(state, fx.id) && chipWord(fx.id, stageId); })
      .sort(function (a, b) { return (b.stage === stageId) - (a.stage === stageId); }).map(function (fx) {
      return { id: fx.id, word: chipWord(fx.id, stageId), name: AB.get(fx.id).name, text: ((fx.until - now) * E.DAYS).toFixed(1) + 'd' };
    });
  }
  // Jobs outlined in the milestone's colour: every active Job in the milestone of a lasting effect and, for a moment, the
  // Jobs an instant ability just changed.
  function abilityTargetOf(job, stageId) {
    if (abRecent && Date.now() < abRecent.until && abRecent.ids.indexOf(job.id) >= 0) return abRecent.stage;
    const wide = { 'night-shift': 'construction', 'spare-crew': 'construction', 'launch-party': 'activation' };
    return E.abilityEffects(state).some(function (fx) { return wide[fx.id] === stageId && E.abilityRunning(state, fx.id) && E.activeCount(job) > 0; }) ? stageId : null;
  }
  // Day and time of a log entry ("Tue 09:00").
  function logTime(simMs) {
    const f = Math.min(1, simMs / E.weekMs(state)), d = f * E.DAYS, i = Math.min(E.DAYS - 1, Math.floor(d));
    return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'][i] + ' ' + String(8 + Math.floor((d - i) * 10)).padStart(2, '0') + ':00';
  }
  // A log entry's time in the header's terms: "Apr · Wk 1 · Mon 08:00" (month, week of the month, day and time).
  function logLine(e) {
    const per = state.config.weeksPerMonth, mi = Math.floor((e.week - 1) / per), mon = state.config.months[Math.min(mi, state.config.months.length - 1)];
    return (mon ? mon.name.slice(0, 3) + ' · ' : '') + 'Wk ' + ((e.week - 1) % per + 1) + ' · ' + logTime(e.simMs) + ' · ' + e.text;
  }
  function runWords(v) { return v.run.text.slice(0, -1) + ' workdays left'; }
  // The dock button for one slot (design/abilities.md section 3: six states).
  function abilityButton(v, phone) {
    const key = v.slot + 1;
    if (v.empty) {
      return '<button type="button" class="abtn st-empty" data-test="ability-slot" data-slot="' + v.slot + '" data-status="empty" aria-disabled="true" aria-describedby="perk-tip"' +
        ' aria-label="Ability slot ' + key + ', empty. Equip an ability at a quarter close." data-tip-title="Empty slot" data-tip="Equip an ability at a quarter close (the Abilities button in the tech tree).">' +
        '<span class="abtn-t"><span class="abtn-n">Empty slot</span>' + (phone ? '' : '<span class="abtn-s">' + key + ' · EQUIP AT Q CLOSE</span>') + '</span>' +
        (phone ? '<span class="abtn-i" aria-hidden="true"></span>' : '<span class="abtn-k" aria-hidden="true">' + key + '</span>') + '</button>';
    }
    const flash = abFlash[v.slot] && abFlash[v.slot] > Date.now() && !reducedMotion();
    const status = flash ? 'fired' : v.status;
    const sub = flash ? 'FIRED' : status === 'ready' ? 'READY' : status === 'running' ? v.run.text : status === 'cooling' ? AB.weeksText(v.weeksLeft) : v.reason;
    const words = status === 'ready' ? 'ready' : status === 'fired' ? 'fired' : status === 'running' ? 'running, ' + runWords(v)
      : status === 'cooling' ? 'cooling down, ' + AB.weeksLong(v.weeksLeft) + ' left' : v.why;
    // Build 15.0, the phone: the name and the coloured dot only (filled when it can fire or is working); the state line is
    // in the long-press text (data-tip), so the three buttons share the row equally at every phone width.
    let ind = '<span class="abtn-i" aria-hidden="true"></span>';
    if (status === 'cooling' && !phone) ind = '<span class="abtn-pie" aria-hidden="true" style="--fill:' + Math.round((1 - v.cool) * 100) + '%"></span>';
    const bar = status === 'running' && !phone ? '<span class="abtn-bar" aria-hidden="true" style="width:' + Math.max(0, Math.min(100, 100 * v.run.left / v.run.total)).toFixed(1) + '%"></span>' : '';
    const usable = status === 'ready';
    // The hover text always names the state (the compact dock buttons show no state line).
    const stateLine = status === 'ready' ? 'Ready.' : status === 'fired' ? 'Fired.' : status === 'running' ? 'Running: ' + runWords(v) + '.'
      : status === 'cooling' ? 'Cooling down: ' + AB.weeksLong(v.weeksLeft) + ' left.' : v.why;
    const tip = v.text + '.|' + stateLine + '|Key ' + key + ' · every ' + v.every + ' weeks · ' + AB.KIND_NAMES[v.kind];
    return '<button type="button" class="abtn ms-' + v.stage + ' st-' + status + '" data-test="ability-slot" data-slot="' + v.slot + '" data-ability="' + v.id + '" data-status="' + status + '"' +
      (usable ? '' : ' aria-disabled="true"') + ' aria-keyshortcuts="' + key + '" aria-describedby="perk-tip" aria-label="' + esc(v.name + ', ' + words + ', key ' + key) + '" data-tip-title="' + esc(v.name) + '" data-tip="' + esc(tip) + '">' +
      '<span class="abtn-t"><span class="abtn-n">' + esc(v.name) + '</span>' + (phone ? '' : '<span class="abtn-s">' + key + ' · ' + esc(sub) + '</span>') + '</span>' + ind +
      (phone ? '' : '<span class="abtn-k" aria-hidden="true">' + key + '</span>') + bar + '</button>';
  }
  function renderAbilities() {
    const box = $('h-abil'), show = anyAbility();
    if (box.hidden === show) box.hidden = !show;
    $('dock').classList.toggle('has-abil', show);
    if (!show) { lastAbil = ''; return; }
    const phone = isPhone();
    const html = [0, 1, 2].map(function (i) { return abilityButton(E.abilitySlotView(state, i), phone); }).join('');
    if (html !== lastAbil) {
      // Keep the focused button across updates (its label changes every tick while it cools or runs).
      const focused = document.activeElement && document.activeElement.closest && document.activeElement.closest('#h-abil [data-slot]');
      const fi = focused ? focused.dataset.slot : null;
      const t = document.createElement('template'); t.innerHTML = html;
      Array.from(t.content.children).forEach(function (b, i) {
        const old = box.children[i];
        if (!old) { box.append(b); return; }
        Array.from(old.attributes).forEach(function (a) { if (!b.hasAttribute(a.name)) old.removeAttribute(a.name); });
        Array.from(b.attributes).forEach(function (a) { if (old.getAttribute(a.name) !== a.value) old.setAttribute(a.name, a.value); });
        if (old.innerHTML !== b.innerHTML) old.innerHTML = b.innerHTML;
      });
      lastAbil = html;
      if (fi !== null && document.activeElement !== box.children[fi]) box.children[fi].focus();
    }
    // The log: the newest ability line for a while (fired here, or an event).
    const log = state.abilities.log, logEl = $('ab-log');
    if (log.length && log.length !== abLogShown) {
      const e = log[log.length - 1];
      if (abLogShown && log.length > abLogShown) { abLogAt = Date.now(); logEl.textContent = logLine(e); announce(e.text); }
      abLogShown = log.length;
    }
    const on = abLogAt && Date.now() - abLogAt < AB_LOG_MS;
    if (logEl.hidden === !!on) logEl.hidden = !on;
  }
  function announce(text) { const l = $('ab-live'); l.textContent = ''; setTimeout(function () { l.textContent = text; }, 30); }
  // Fire slot i (a button or key 1-3). It works while paused; a popup over the board stops it.
  function fireSlot(i) {
    if (!state || passive || screen || !$('overlay').hidden || issueHold) return;
    const v = E.abilitySlotView(state, i);
    if (v.empty) { message = 'Ability slot ' + (i + 1) + ' is empty. Equip an ability at a quarter close.'; render(); return; }
    const a = AB.get(v.id), c = E.abilityCheck(state, v.id);
    if (!c.ok || ABX.playing()) { message = v.name + ': ' + (c.why || 'Another ability is still at work.'); render(); return; }
    // A phone opens the milestone it happens in first (a Job sent back: where it is now; Rollback: the issue's).
    const back = v.id === 'fast-resubmit' && E.sentJobs(state)[0], at = back ? back.stage : v.id === 'rollback' ? state.undo.stage : a.stage;
    if (isPhone() && phoneStage !== at) setPhoneStage(at, 0);
    const calm = reducedMotion(), before = calm ? null : tileBoxes(), r = E.fireAbility(state, v.id, Date.now());
    if (!r.ok) { message = v.name + ': ' + r.reason; render(); return; }
    message = '';
    pmReact('go');
    abFlash[i] = Date.now() + AB_FLASH_MS;
    setTimeout(function () { if (state && !ABX.playing()) render(); }, AB_FLASH_MS + 20);
    if (calm) { abRecent = { ids: r.targets, stage: a.stage, until: Date.now() + AB_STAMP_MS }; setTimeout(function () { if (state) render(); }, AB_STAMP_MS + 20); }
    abLogShown = state.abilities.log.length; abLogAt = Date.now();
    $('ab-log').textContent = logLine(state.abilities.log[state.abilities.log.length - 1]);
    announce(a.name + ' fired: ' + r.text);
    if (calm) { stampColumn(a, r); render(); return; } // the board changes at once, with a stamp; nothing plays and nothing stops
    Object.keys(before).forEach(function (id) { if (r.targets.indexOf(id) >= 0) before[id].el = before[id].el.cloneNode(true); }); // as they looked, before the board is drawn again
    render();
    const to = {};
    r.targets.forEach(function (id) { to[id] = E.jobById(state, id).stage; });
    ABX.play({ id: v.id, name: a.name, line: r.line, stage: a.stage, before: before, after: tileBoxes(), ids: r.targets, to: to, copies: r.copies, gain: r.gain, area: fxArea, mult: AB.num(state, v.id, 'mult'), time: AB.words(state, v.id, '{time}').toUpperCase(), top: $('app').getBoundingClientRect().top });
  }
  // Every Job tile on the screen: { Job id: { rect, el, stage } } (what an effect moves, and where to).
  function boxAt(q) { return { left: q.left, top: q.top, width: q.width, height: q.height }; }
  function tileBoxes() {
    const out = {};
    $('board').querySelectorAll('.job[data-job], .qtile[data-job]').forEach(function (el) {
      const q = el.getBoundingClientRect(), col = el.closest('.col');
      if (q.width && q.top <= window.innerHeight) out[el.dataset.job] = { rect: boxAt(q), el: el, stage: col ? col.dataset.stage : '' };
    });
    return out;
  }
  // A milestone's box on the screen; on a phone one that is not open is its badge in the row. 'board': the whole board.
  function fxArea(stage) {
    const b = $('board').getBoundingClientRect();
    if (stage === 'board') { const t = Math.max(0, isPhone() ? $('stage-tabs').getBoundingClientRect().bottom : b.top); return { left: b.left, top: t, width: b.width, height: Math.min(b.bottom, window.innerHeight) - t }; }
    const col = $('col-' + stage), tr = col && (col.querySelector('.trough, .bin') || col), q = tr && tr.getBoundingClientRect();
    if (q && q.width) return boxAt(q);
    const badge = document.querySelector('#sttab-' + stage + ' .badge');
    return boxAt(badge ? badge.getBoundingClientRect() : b);
  }
  // An ability used on the issue popup: a picture of the popup as it was, over the one that shows the result.
  function popupShot() {
    if (reducedMotion()) return null;
    const d = $('dialog'), c = d.querySelector('.res-chosen') || d.querySelector('.ocard');
    return { rect: boxAt(d.getBoundingClientRect()), card: c && boxAt(c.getBoundingClientRect()), el: ABX.still(d), scroll: (d.querySelector('[data-test="popup-body"]') || d).scrollTop };
  }
  function popupFx(id, shot) {
    if (!shot) return;
    const a = AB.get(id);
    ABX.play({ id: id, name: a.name, line: id === 'escalate' ? 'SETTLED AS A WIN' : 'IT IS A WIN AFTER ALL', stage: a.stage, before: {}, after: {}, ids: [], to: {}, copies: {}, gain: {}, area: fxArea, popup: shot, top: $('app').getBoundingClientRect().top });
  }
  // While a lasting ability runs its milestone keeps a small glow (styles.css, body[data-run]); a Job that clears during
  // Launch Party gets a small burst.
  let abCleared = null;
  function abilityGlow() {
    const run = E.abilityEffects(state).map(function (f) { return f.id; }).filter(function (id) { return E.abilityRunning(state, id); }).join(' ');
    if ((document.body.dataset.run || '') !== run) document.body.dataset.run = run;
    const n = state.jobs.filter(function (j) { return j.stage === 'cleared' && j.launchParty; }).length;
    if (abCleared && abCleared.state === state && n > abCleared.n && !ABX.playing()) ABX.pop(fxArea('cleared'));
    abCleared = { state: state, n: n };
  }
  // The stamp on the milestone's column (phone: on the open stage panel, or over the stage tabs), fading after 1.5 s.
  function stampColumn(a, r) {
    document.querySelectorAll('.abstamp').forEach(function (el) { el.remove(); });
    const phone = isPhone();
    // Phone, another stage open: a small stamp (the name only) over the badge row, centred on the milestone's badge.
    const badge = phone && phoneStage !== a.stage ? document.querySelector('#sttab-' + a.stage + ' .badge') : null;
    const host = badge || $('col-' + a.stage);
    if (!host) return;
    const box = host.getBoundingClientRect(), el = document.createElement('div');
    el.className = 'abstamp ms-' + a.stage + (badge ? ' mini' : '') + (reducedMotion() ? ' flat' : '');
    el.dataset.test = 'ability-stamp'; el.dataset.ability = a.id; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<span class="abstamp-ink"><span class="abstamp-w">' + esc(a.name.toUpperCase()) + '</span>' + (badge ? '' : '<span class="abstamp-s">' + esc(r.line || '') + '</span>') + '</span>';
    if (badge) {
      el.style.left = '0px'; el.style.top = '0px'; el.style.visibility = 'hidden';
      document.body.append(el);
      const w = el.offsetWidth, h = el.offsetHeight, cx = box.left + box.width / 2;
      el.style.left = Math.round(Math.max(4, Math.min(window.innerWidth - w - 4, cx - w / 2))) + 'px';
      el.style.top = Math.round(box.top + box.height / 2 - h / 2) + 'px';
      el.style.visibility = '';
    } else {
      const w = Math.min(box.width - 16, phone ? 300 : 260);
      el.style.left = Math.round(box.left + (box.width - w) / 2) + 'px'; el.style.width = Math.round(w) + 'px';
      el.style.top = Math.round(box.top + Math.min(140, box.height / 3)) + 'px';
      document.body.append(el);
    }
    setTimeout(function () { el.classList.add('out'); }, AB_STAMP_MS - 300);
    setTimeout(function () { el.remove(); }, AB_STAMP_MS);
  }
  $('h-abil').addEventListener('click', function (ev) {
    const b = ev.target.closest('[data-slot]');
    if (b) fireSlot(Number(b.dataset.slot));
  });
  // A long press on a phone shows the button's line (the same tooltip as a hover).
  let abPressTimer = 0, suppressAbClick = 0;
  $('h-abil').addEventListener('pointerdown', function (ev) {
    const b = ev.target.closest('[data-slot]');
    suppressAbClick = 0; // only the click that ends a long press is swallowed (some browsers send none)
    if (!b || ev.pointerType === 'mouse') return;
    clearTimeout(abPressTimer);
    abPressTimer = setTimeout(function () { tipPress = b; tipDismissed = null; syncTip(); suppressAbClick = Date.now() + 600; }, 450);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) { $('h-abil').addEventListener(t, function () { clearTimeout(abPressTimer); }); });
  $('h-abil').addEventListener('click', function (ev) { if (Date.now() < suppressAbClick) { suppressAbClick = 0; ev.stopImmediatePropagation(); } }, true);
  $('h-abil').addEventListener('contextmenu', function (ev) { if (lastPointerType !== 'mouse') ev.preventDefault(); });
  // Keys 1, 2 and 3 fire the slots (no other shortcut uses them). Not while typing, not with a modifier, not on key repeat,
  // and not while a popup or the perk sheet covers the board.
  document.addEventListener('keydown', function (ev) {
    if (['1', '2', '3'].indexOf(ev.key) < 0 || ev.ctrlKey || ev.altKey || ev.metaKey || ev.repeat) return;
    const t = ev.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (!state || screen || !$('overlay').hidden || perkSheet || !anyAbility()) return;
    ev.preventDefault();
    fireSlot(Number(ev.key) - 1);
  });

  // ---------- Rework (Build 19 step 5: its look, its way over the board; design/career-design/playable) ----------
  // One button that moves over the board (src/rework.js says where): a press on it, Enter or Space on it, or R from anywhere
  // on the board, is one hit. It never takes the focus by itself: the status line announces it, and it is the next Tab stop.
  const RW_SKULL = '<svg viewBox="0 0 120 96" aria-hidden="true"><path d="M22 40L30 16L48 5L74 5L92 17L99 40L94 58L84 63L82 77L38 77L36 63L26 58Z"/>' +
    '<path class="ln2" d="M66 5L60 15L68 21L63 30M88 22L95 40M84 21L90 38M80 20L84 32M44 67V77M52 67V77M60 67V77M68 67V77M76 67V77"/><path class="hole" d="M33 34L55 40L52 55L38 55ZM88 34L66 40L69 55L83 55ZM60.5 54L66 64L55 64Z"/>' +
    '<path class="eye" d="M42 43h7v7h-7zM72 43h7v7h-7z"/><g class="jaw"><path d="M39 82L81 82L76 96L45 96Z"/><path class="ln2" d="M48 82V89M56 82V89M64 82V89M72 82V89"/></g></svg>';
  const RW_HAND = '<svg viewBox="0 0 34 52" aria-hidden="true">' + '<path d="M1 3h13v9H1zM16 4h15v7H16zM0 15h15v9H0zM17 16h17v7H17zM1 27h14v9H1zM17 28h15v7H17zM3 39h11v8H3zM16 40h12v6H16z"/>' + '</svg>';
  const RW_TILT = -3, RW_LATE = 6; // degrees; its last seconds, in red
  let reworkTab = null;
  let rw = null;     // the one on screen: { state, id, m (its way), range, wait (ms until it is up), last (frame), raf }
  let rwGone = null; // how it last looked, for the moment it ends
  function reworkHtml(r) {
    return '<span class="rw-body"><span class="rw-rays"></span><span class="rw-sheet"><span class="rw-tag"><b>REWORK</b><span class="rw-sec" data-test="rework-time"></span></span>' +
      '<span class="rw-top"><span class="rw-id">' + esc(r.jobId) + '</span><span class="rw-num">' + fmt(r.passings) + '</span></span><span class="rw-job">' + esc(r.name) + '<span class="rw-hub"> · ' + esc(r.hub) + '</span></span>' +
      '<span class="rw-left" data-test="rework-left"></span><span class="rw-bones" aria-hidden="true">' + '<i></i>'.repeat(r.left + r.hits) + '</span><span class="rw-clock" aria-hidden="true"><i></i></span></span>' +
      '<span class="rw-skull">' + RW_SKULL + '</span><span class="rw-hand">' + RW_HAND + '</span><span class="rw-hand r">' + RW_HAND + '</span></span>';
  }
  // The board's columns on screen: under the milestone heads or tabs, above the perk hand and the dock.
  function reworkArea() {
    const b = $('board').getBoundingClientRect(), t = $('board').querySelector(isPhone() ? '.col.on .trough, .col.on .bin' : '.trough').getBoundingClientRect(), vh = window.innerHeight;
    const a = { l: Math.max(b.left, 0) + 2, r: Math.min(b.right, document.documentElement.clientWidth) - 2, t: Math.max(t.top, 0) + 2, b: Math.min(isPhone() ? t.bottom : b.bottom, vh) - 2 };
    if (!isPhone()) [$('perks'), $('dock')].forEach(function (e) { const top = e.getBoundingClientRect().top; if (top > a.t) a.b = Math.min(a.b, top - 10); });
    return a;
  }
  // Measures the area and the body, and keeps it inside. Too low a column for the full size: the short one, with a small skull.
  function reworkFit() {
    if (!rw || (rw.range && FXS.shaking())) return; // a shaking board is measured when it stands still again
    const el = $('rework'), a = reworkArea(), body = el.firstChild;
    const reach = function () {
      const at = function (e, p) { const x = body.contains(e) && e !== body ? e.offsetLeft : 0, y = e !== body ? e.offsetTop : 0; return { l: x - p, t: y - p, r: x + e.offsetWidth + p, b: y + e.offsetHeight + p }; };
      return RW.extents([at(body, 3)].concat(Array.from(body.querySelectorAll('.rw-skull, .rw-hand'), function (e) { return at(e, 1); })), RW_TILT);
    };
    el.classList.remove('short');
    let ext = reach();
    if (a.b - a.t < ext.b - ext.t + 24) { el.classList.add('short'); ext = reach(); }
    // Not even that fits (the board is scrolled away, or a very low window): whole on the screen, as near to the board as it goes.
    const h = Math.ceil(ext.b - ext.t);
    if (a.b - a.t < h) { a.t = Math.max(0, Math.min(a.t, window.innerHeight - h)); a.b = a.t + h; }
    rw.range = RW.range(a, ext);
    $('rework-area').style.clipPath = 'inset(' + Math.floor(a.t) + 'px ' + Math.floor(document.documentElement.clientWidth - a.r) + 'px ' + Math.floor(window.innerHeight - a.b) + 'px ' + Math.floor(a.l) + 'px)';
    if (rw.m) rw.m.keep(rw.range);
  }
  function placeRework() { $('rework').style.transform = 'translate(' + rw.m.x.toFixed(1) + 'px,' + rw.m.y.toFixed(1) + 'px) rotate(' + RW_TILT + 'deg)'; }
  function reworkStill() { return state.paused || E.standing(state) || !boardFree(); } // its clock stands still then, and so does it
  function reworkFrame(now) {
    if (!rw) return;
    rw.raf = 0;
    if (!state || rw.state !== state || reworkStill()) { rw.last = 0; return; } // the next redraw starts it again
    const ms = rw.last ? Math.min(100, now - rw.last) : 0;
    rw.last = now;
    if (rw.wait > 0) rw.wait -= ms;
    else if (!reducedMotion()) { rw.m.step(ms, rw.range, isPhone() ? RW.DRIFT_PHONE : RW.DRIFT); placeRework(); }
    rw.raf = requestAnimationFrame(reworkFrame);
  }
  function reworkMoved() { if (rw) { reworkFit(); placeRework(); } }
  document.addEventListener('scroll', reworkMoved, { capture: true, passive: true });
  window.addEventListener('resize', reworkMoved);
  function renderRework() {
    const el = $('rework'), r = state ? E.reworkView(state) : null;
    if (rw && (!r || rw.state !== state || rw.id !== r.jobId)) {
      rwGone = { html: el.innerHTML.replace(/ data-test="[^"]*"/g, ''), cls: el.className, css: el.style.cssText, h: el.offsetHeight, box: boxOf(el) };
      cancelAnimationFrame(rw.raf);
      if (document.activeElement === el) $('h-pause').focus();
      el.hidden = true; el.innerHTML = ''; el.className = 'rework'; rw = reworkTab = null;
    }
    if (!r) {
      // It rises at its own moment, not at the next look a little later.
      const t = state && state.phase === 'running' && !state.paused && state.special.today, ms = t && t.reworkAt !== null ? (t.reworkAt - state.simMs) / state.timeSpeed : -1;
      if (ms > 0 && ms < 210) setTimeout(tick, ms + 2);
      return;
    }
    const still = reworkStill(), calm = reducedMotion(), fresh = !rw;
    if (fresh) {
      el.innerHTML = reworkHtml(r); el.hidden = false; reworkTab = r.jobId;
      rw = { state: state, id: r.jobId, m: null, range: null, wait: r.riseMs, last: 0, raf: 0 };
    }
    const put = function (q, t) { const e = el.querySelector(q); if (e.textContent !== t) e.textContent = t; };
    put('.rw-sec', r.seconds + 's'); put('.rw-left', r.left + (r.left === 1 ? ' BONE LEFT' : ' BONES LEFT'));
    el.querySelectorAll('.rw-bones i').forEach(function (e, i) { e.className = i < r.hits ? 'x' : ''; });
    el.querySelector('.rw-clock i').style.width = (Math.max(0, r.share) * 100).toFixed(1) + '%';
    [['late', r.seconds <= RW_LATE], ['calm', calm], ['still', still]].forEach(function (c) { if (el.classList.contains(c[0]) !== c[1]) el.classList.toggle(c[0], c[1]); });
    el.setAttribute('aria-label', 'Rework: hit ' + r.jobId + ', ' + r.left + (r.left === 1 ? ' hit left' : ' hits left') + ', ' + fmt(r.passings) + ' passings at risk. R key.');
    if (state.paused) el.setAttribute('aria-disabled', 'true'); else el.removeAttribute('aria-disabled');
    reworkFit();
    if (fresh) rw.m = RW.create(rw.range, Math.random);
    placeRework();
    if (fresh && r.rising && !still && !calm) reworkRise(r.riseMs);
    el.getAnimations({ subtree: true }).forEach(function (a) { if (a.id === 'rw-rise') { if (still) a.pause(); else if (a.playState === 'paused') a.play(); } });
    if (!still && !rw.raf) { rw.last = 0; rw.raf = requestAnimationFrame(reworkFrame); }
  }
  // It claws its way up through a crack in the board: it comes out from behind the line at its feet.
  function reworkRise(left) {
    const el = $('rework'), h = el.offsetHeight + 110, up = function (k) { return 'translateY(' + h * k + 'px)'; }, b = boxOf(el), x = b.left + b.width / 2, y = b.top + b.height;
    const opts = { duration: 550, id: 'rw-rise', easing: 'linear' };
    [el.animate([{ clipPath: 'inset(-130px -260px 0)' }, { clipPath: 'inset(-130px -260px 0)' }], opts),
      el.firstChild.animate([{ transform: up(1) }, { transform: up(0.62), offset: 0.3 }, { transform: up(0.66), offset: 0.42 }, { transform: up(0.25), offset: 0.68 }, { transform: up(0.29), offset: 0.76 }, { transform: up(0) }], opts)
    ].forEach(function (a) { a.currentTime = Math.max(0, 550 - left); });
    FXS.crack(x, y); FXS.shake(6);
    for (let i = 0; i < 3; i++) FXS.sparks(b.left + b.width * (0.1 + 0.8 * Math.random()), y, 9, 'var(--rework-bone)', 90);
  }
  // x, y: where the press landed (without one, its middle).
  function hitRework(source, x, y) {
    if (!rw || rw.m.dashing() || !boardFree()) return; // on its way through a dash nothing can hit it
    const el = $('rework'), r = E.hitRework(state, Date.now());
    if (r.ok) {
      message = ''; ST.onFollowUp(state, source, 0, Date.now(), clickWindow);
      if (r.left && rw && !reducedMotion()) {
        const m = middle(boxOf(el)), dash = rw.m.hit(state.special.rework.hits, rw.range);
        FXS.sparks(x || m[0], y || m[1], 7, 'var(--rework-bone)', 90); FXS.bones(x || m[0], y || m[1], 1, 150);
        if (dash) { // (one that is still rising is up at once)
          if (rw.wait > 0) { rw.wait = 0; el.getAnimations({ subtree: true }).forEach(function (a) { if (a.id === 'rw-rise') a.finish(); }); }
          FXS.sparks(m[0], m[1], 16, 'var(--rework-bone)', 130);
        }
        if (!(rw.wait > 0)) FXS.jolt(el.firstChild, 9);
      }
    }
    render();
  }
  // It counts from the press: it may have moved on before the button is let go. The click that follows is the same press.
  let rwPress = 0;
  $('rework').addEventListener('pointerdown', function (ev) {
    if (ev.button !== 0) return;
    rwPress = Date.now();
    if (state && $('overlay').hidden && Date.now() >= boardGuardUntil) hitRework('mouse', ev.clientX, ev.clientY);
  });
  $('rework').addEventListener('mousedown', function (ev) { ev.preventDefault(); }); // no focus from a press
  $('rework').addEventListener('contextmenu', function (ev) { if (lastPointerType !== 'mouse') ev.preventDefault(); });
  $('rework').addEventListener('click', function (ev) {
    if (!state || !$('overlay').hidden || pressGuarded(ev) || (ev.detail > 0 && Date.now() - rwPress < 900)) return;
    hitRework(ev.detail === 0 ? 'keyboard' : 'mouse');
  });
  $('rework').addEventListener('keydown', function (ev) {
    if ((ev.key !== 'Enter' && ev.key !== ' ') || ev.ctrlKey || ev.altKey || ev.metaKey) return;
    ev.preventDefault();
    if (!ev.repeat && state && $('overlay').hidden && Date.now() >= boardGuardUntil) hitRework('keyboard');
  });
  document.addEventListener('keydown', function (ev) {
    if (!state || screen || !$('overlay').hidden || perkSheet || $('rework').hidden) return;
    const t = ev.target;
    if (ev.key === 'Tab' && !ev.shiftKey && reworkTab && t !== $('rework')) { ev.preventDefault(); reworkTab = null; $('rework').focus(); return; }
    if ((ev.key !== 'r' && ev.key !== 'R') || ev.ctrlKey || ev.altKey || ev.metaKey || ev.repeat) return;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    ev.preventDefault();
    if (Date.now() < boardGuardUntil) return;
    hitRework('keyboard');
  });
  // What happened to the Special Jobs since the last look, in the status line (read to screen readers too).
  let specialSeen = null;
  // Mina's Jackpot: one sign over the board that grows with every Job cleared on the same day, and starts over with each.
  let jackpotFx = null, jackpotEl = null;
  const JACKPOT_MS = 2200;
  function jackpotNow() {
    const e = jackpotFx;
    if (e && state.phase !== 'running' && state.phase !== 'friday') jackpotFx = null; // the week is over: its report says it
    if (!jackpotFx || !boardFree()) return;
    jackpotFx = null;
    if (jackpotEl) jackpotEl.remove();
    const el = jackpotEl = document.createElement('div'), k = Math.min(5, e.n - PMS.BALANCE.mina.from + 1);
    el.className = 'fx-jackpot'; el.dataset.test = 'jackpot'; el.dataset.n = e.n; el.style.setProperty('--grow', k);
    el.innerHTML = '<b>JACKPOT</b><strong>+' + e.pct + '%</strong><small>' + esc(e.jobId) + ' · Job ' + e.n + ' today<span>+' + fmt(e.raw) + ' raw</span></small>';
    fxLayer.appendChild(el);
    const r = el.getBoundingClientRect();
    FXS.sparks(r.left + r.width / 2, r.top + r.height / 2, 8 + 8 * k, 'var(--gold)', 120 + 50 * k);
    setTimeout(function () { el.remove(); }, JACKPOT_MS);
  }
  function specialNews() {
    const sp = state.special;
    if (specialSeen === null || specialSeen.state !== state) { specialSeen = { state: state, seq: sp.seq }; fxWait = []; jackpotFx = null; stamps = []; stampOn = null; bumpSaid = null; goldSeen = {}; goldHits = {}; bossSeen = null; bossAt = null; bossTab = null; clearFx(); return; }
    if (sp.seq === specialSeen.seq) { jackpotNow(); return; }
    const fresh = sp.events.filter(function (e) { return e.seq > specialSeen.seq; });
    fresh.forEach(function (e) {
      if (e.what === 'bossCleared' || e.what === 'jackpot') pmReact('win');
      if (e.what === 'jackpot') jackpotFx = e; // the last of them says how far it has grown
      if (['escalation', 'bumped', 'bossCleared', 'bossMissed', 'golden', 'goldenFull', 'goldenCleared', 'reworkKept', 'reworkMissed'].indexOf(e.what) >= 0) fxWait.push({ e: e, week: state.week });
      if (e.what === 'rework' && isPhone()) $('queue-status').textContent = FB.specialText(e, fmt); // the phone's short line leaves out the key
      if (e.what === 'bumped') $('queue-status').textContent = e.jobId + ' made room for the Escalation and waits first in the queue.';
    });
    const news = fresh.map(function (e) { return FB.specialText(e, fmt, isPhone()); }).filter(Boolean);
    specialSeen.seq = sp.seq;
    if (news.length) message = news.join(' ');
    jackpotNow();
  }

  // ---------- the Escalation on the board: phone switching and effects (Build 19 step 3) ----------
  // Presentation only: read from the state after the engine moved, never written to it or saved.
  function theGolds() { return state.jobs.filter(function (j) { return j.special === 'golden' && j.stage !== 'cleared'; }); }
  function theBoss() { return state.jobs.find(function (j) { return j.special === 'escalation' && j.stage !== 'cleared'; }) || null; }
  // The board can be seen and used: no popup, no open perk hand on a phone, no Job being dragged.
  function boardFree() { return !document.hidden && !passive && !drag && !(perkSheet && isPhone()) && overlayMode() === null; }
  const SWITCH_GUARD_MS = 300;
  let goldSeen = {}, goldHits = {}; // by Job: { meter, box } as last drawn; where the player's own hits landed
  let bossSeen = null;     // { id, stage, hp, box }: the Escalation as last drawn
  let bossAt = null;       // { id, stage } at the last look, {} without one, null in a game just opened
  let bossTab = null;      // the milestone a phone still has to switch to
  let bossEnters = false;  // it took a new slot since the last draw
  let bossHit = null;      // where the player's own hit landed, until the board is redrawn
  let boardGuardUntil = 0, guardedPress = false; // board presses and R count for nothing until then
  let fxWait = [], fxOff = true;
  let stamps = [], stampOn = null; // stamps still to play, and the one playing { stamp, end }: each plays in full, one after the other
  function clearFx(keepStamp) { FXS.clear(keepStamp); for (let i = bubbles.length - 1; i >= 0; i--) if (!bubbles[i].isConnected) bubbles.splice(i, 1); }
  // Before the board is drawn: has it arrived or moved on? A phone then opens its milestone, once nothing is in the way.
  // Returns the slide's direction, or null when the tab stays.
  function followBoss() {
    const b = theBoss(), was = bossAt;
    bossAt = b ? { id: b.id, stage: b.stage } : {};
    if (!b) bossTab = null;
    else if (was && (was.id !== b.id || was.stage !== b.stage)) { bossTab = b.stage; bossEnters = true; } // (was null: a game just opened; the marker shows where it is)
    if (!isPhone()) bossTab = null;
    if (!bossTab || !boardFree()) return null;
    const to = bossTab, list = PHONE_STAGES(), dir = Math.sign(list.indexOf(to) - list.indexOf(phoneStage));
    bossTab = null;
    if (!dir) return null;
    phoneStage = to;
    boardGuardUntil = Date.now() + SWITCH_GUARD_MS;
    if (gesture) { clearTimeout(gesture.timer); gesture = null; } // a swipe or a hold that began on the other column
    return dir;
  }
  // A press that starts or ends inside the guard counts for nothing.
  function pressGuarded(ev) { return Date.now() < boardGuardUntil || (ev.detail > 0 && guardedPress); }
  document.addEventListener('pointerdown', function () { guardedPress = Date.now() < boardGuardUntil; }, true);
  $('board').addEventListener('click', function (ev) { if (pressGuarded(ev)) { ev.preventDefault(); ev.stopImmediatePropagation(); } }, true);
  function boxOf(el) { const r = el && el.getBoundingClientRect(); return r && r.width ? { left: r.left, top: r.top, width: r.width, height: r.height } : null; }
  function middle(b) { return [b.left + b.width / 2, b.top + b.height / 2]; }
  function tileOf(id, stage) { return $('board').querySelector('#col-' + stage + ' .job[data-job="' + id + '"] > .tile'); }
  // After the board is drawn: what the last moment did to the Escalation.
  function specialFx() {
    const free = boardFree() && !state.paused, boss = theBoss(), was = bossSeen, hit = bossHit, entered = bossEnters;
    bossHit = null; bossEnters = false;
    const red = 'var(--boss)';
    const tile = boss && tileOf(boss.id, boss.stage), box = boxOf(tile);
    bossSeen = boss ? { id: boss.id, stage: boss.stage, hp: boss.hp[boss.stage].left, box: box } : was ? { box: was.box } : {};
    const board = boardFree(), golds = theGolds(), seen = goldSeen, goldHit = goldHits;
    goldHits = {}; goldSeen = {};
    golds.forEach(function (j) { goldSeen[j.id] = { meter: j.meter, pop: (seen[j.id] || {}).pop, box: boxOf(tileOf(j.id, j.stage)) || (seen[j.id] || {}).box }; });
    fxWait = fxWait.filter(function (x) {
      if (x.e.what === 'goldenCleared') {
        stamps.push({ text: '×' + multText(x.e.mult) + ' GOLDEN', small: '+' + fmt(x.e.amount) + ' bonus passings', colour: 'var(--gold)', colour2: 'var(--gold-light)', test: 'gold-stamp', box: (seen[x.e.jobId] || {}).box, sparks: 'var(--gold)' });
        return false;
      }
      if (x.e.what === 'reworkKept') stamps.push({ text: 'LAID TO REST', small: fmt(x.e.passings) + ' passings kept', colour: 'var(--success)', colour2: 'var(--rework-bone)', test: 'rework-kept' });
      if (x.e.what === 'reworkMissed') stamps.push({ text: 'IT GOT AWAY', small: '<span class="nw">−' + fmt(x.e.passings) + ' passings ·</span> <span class="nw">rises next month</span>', colour: 'var(--deny)', colour2: 'var(--rework-bone)', test: 'rework-missed', after: reducedMotion() ? 0 : Date.now() + FX.SINK_MS }); // once it is back in its crack
      if (x.e.what !== 'bossCleared') return true;
      stamps.push({ text: 'BOSS CLEARED', small: '+' + fmt(x.e.amount) + ' bonus passings', colour: 'var(--success)', colour2: 'var(--gold)', box: was && was.box, sparks: red });
      return false;
    });
    playStamps(board);
    const gone = rwGone; rwGone = null;
    if (!free) { if (!fxOff || !board) clearFx(board); fxOff = true; return; }
    fxOff = false;
    const news = fxWait.filter(function (x) { return x.week === state.week; }); // a week later nobody needs the news
    fxWait = [];
    news.forEach(function (x) { if (x.e.what === 'bumped') bumpFx(x.e); }); // first: measured while everything stands still
    if (entered && tile) FXS.enter(tile.parentNode);
    const same = !!boss && !!was && was.id === boss.id && !!was.stage, h = same && boss.hp[was.stage];
    let broke = 0;
    if (h && h.left < was.hp) {
      const from = FX.cellsLeft(h.left, h.max), to = FX.cellsLeft(was.hp, h.max);
      if (boss.stage === was.stage && box) {
        const cells = tile.querySelectorAll('.sp-hp > span');
        for (let i = from; i < to; i++, broke++) FXS.chunk(cells[i].getBoundingClientRect());
      }
      const at = was.box || box;
      if (!(h.left > 0) && at) { const m = middle(at); FXS.word(m[0], m[1], 'BROKEN!', 'var(--boss-light)', 34, 480, 'boss-broken'); FXS.sparks(m[0], m[1], 26, red, 170); FXS.shake(7); }
    }
    if (hit) { FXS.sparks(hit.x, hit.y, 5, red, 60); FXS.jolt(tile, broke ? 11 : 5); }
    golds.forEach(function (j) { goldFx(j, seen[j.id], goldHit[j.id]); });
    news.forEach(function (x) {
      const e = x.e;
      if (e.what === 'golden' || e.what === 'goldenFull') {
        const j = E.jobById(state, e.jobId), at = j && boardBox(j), m = at && middle(at), full = e.what === 'goldenFull';
        if (full) { FXS.band('×3 GOLDEN', 'MAXED: THE BIGGEST BONUS THIS JOB CAN PAY', true); FXS.shake(isPhone() ? 6 : 9); }
        FXS.flash('var(--gold)', full ? 0.4 : 0.16);
        if (m) FXS.sparks(m[0], m[1], full ? 60 : 30, 'var(--gold)', !full ? 170 : isPhone() ? 240 : 380);
      } else if (e.what === 'escalation') { FXS.band('ESCALATION', esc(e.jobId) + ' · DUE IN 3 WEEKS'); FXS.shake(8); }
      else if (e.what === 'reworkKept' && gone && gone.box) { const m = middle(gone.box); FXS.bones(m[0], m[1], 26, isPhone() ? 200 : 420); }
      else if (e.what === 'reworkMissed' && gone && gone.box) { FXS.crack(gone.box.left + gone.box.width / 2, gone.box.top + gone.box.height); FXS.sink(gone); }
      else if (e.what === 'bossMissed') {
        const j = E.jobById(state, e.jobId), at = j && boardBox(j);
        if (at) { const m = middle(at); FXS.word(m[0], m[1], 'BONUS MISSED', 'var(--ink-muted)', 24, 1600, 'boss-missed'); }
      }
    });
  }
  // Where a Job can be seen: its tile, its card in the queue, or its milestone's tab on a phone.
  function boardBox(j) {
    return boxOf(tileOf(j.id, j.stage)) || boxOf($('board').querySelector('.qtile[data-job="' + j.id + '"]')) || boxOf(isPhone() && document.querySelector('#sttab-' + j.stage + ' .badge'));
  }
  // What the last moment did to a Golden Job: the player's hit, and a bigger burst at each third of its meter (its multiplier
  // jumps with it: goldPop).
  function goldFx(j, was, hit) {
    const sv = E.specialView(state, j), g = sv.meter / sv.full, tile = tileOf(j.id, j.stage), box = boxOf(tile);
    if (hit) { FXS.sparks(hit.x, hit.y, 6 + Math.round(8 * g), 'var(--gold)', 60 + 70 * g); FXS.jolt(tile, 2.5); }
    if (!was || !box || sv.meter >= sv.full || Math.floor(g * 3 + 1e-9) <= Math.floor(was.meter / sv.full * 3 + 1e-9)) return;
    const m = middle(box);
    FXS.sparks(m[0], m[1], 24, 'var(--gold-light)', 160);
  }
  // A stamp waits for the board to be free of popups, and one that a popup covers starts again after it. A pause leaves it be.
  function playStamps(board) {
    const now = Date.now();
    if (stampOn && now >= stampOn.end) stampOn = null;
    if (!board) { if (stampOn) stamps.unshift(stampOn.stamp); stampOn = null; return; }
    if (stampOn || !stamps.length || now < (stamps[0].after || 0)) return;
    const s = stamps.shift();
    stampOn = { stamp: s, end: now + FXS.stamp(s.text, s.small, s.colour, s.colour2, s.test) + 50 }; // the last one is gone before the next lands
    if (s.box && !state.paused) { const m = middle(s.box); FXS.sparks(m[0], m[1], 50, s.sparks, 300); s.box = null; }
  }
  // The Job that made room goes from the lowest slot in use to its place in the queue (or the deck, when it is not shown).
  const BUMP_SAY_MS = 3000;
  let bumpSaid = null; // { id, stage, until }: its card is marked, or the pile names it
  function justBumped(stageId) { return bumpSaid && bumpSaid.stage === stageId && Date.now() < bumpSaid.until ? bumpSaid.id : null; }
  function bumpFx(e) {
    const j = E.jobById(state, e.jobId), col = $('col-' + e.stage), q = col.querySelector('.qtile[data-job="' + e.jobId + '"]');
    if (!j || j.stage !== e.stage || !j.bumped) return;
    bumpSaid = { id: j.id, stage: e.stage, until: Date.now() + BUMP_SAY_MS };
    lastBoard = ''; // its next redraw shows it
    const partly = E.activeCount(j) > 0, slots = col.querySelectorAll('.trough > .job'), to = boxOf(partly ? tileOf(j.id, j.stage) : q || col.querySelector('.deck'));
    if (!to || !slots.length) return;
    const work = boxOf(col.querySelector('.trough')), from = boxOf(slots[slots.length - 1]);
    if (isPhone()) to.top = Math.min(to.top, work.top + work.height - Math.min(to.height, 46)); // below the fold: it slides towards it
    const t = document.createElement('template');
    t.innerHTML = queueTile(j, e.stage, 1, false, 1);
    Array.from(t.content.firstChild.attributes).forEach(function (a) { if (a.name !== 'class') t.content.firstChild.removeAttribute(a.name); });
    FXS.slide(partly ? '' : t.innerHTML, from, to);
  }

  // The column head's ability marks (desktop): running chips and the auto-clicker's ticking icon.
  function abilityHead(stageId) {
    if (!state.abilities) return '';
    let html = '';
    runningChips(stageId).forEach(function (v) {
      html += '<span class="ab-chip ms-' + stageId + '" data-test="ability-chip" data-ability="' + v.id + '" title="' + esc(v.name + ' running') + '">' + esc(v.word + ' · ' + v.text) + '</span>';
    });
    if (E.autoStages(state).indexOf(stageId) >= 0) html += autoIcon(stageId);
    return html;
  }
  // One stopwatch per milestone that auto-clicks: line D, an auto-clicking perk card (Crew Check-In), or both (their rates
  // add up). It pulses with each click (t0 / t1 flip on the click count).
  function autoIcon(stageId) {
    const n = state.abilities.auto.count[stageId] || 0, who = autoNames(stageId).join(' + ');
    return '<span class="ab-auto ms-' + stageId + (n % 2 ? ' t1' : ' t0') + '" data-test="auto-icon" data-stage="' + stageId + '" data-clicks="' + n + '" role="img" aria-label="' + esc(who + ': auto-clicking') + '" title="' + esc(autoTitle(stageId)) + '">' +
      '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="9" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 9V5.6M6.4 1.8h3.2" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg></span>';
  }
  // What clicks a milestone: its line D auto-clicker and its auto-clicking perk cards, by name.
  function autoNames(stageId) {
    const names = [];
    if (E.autoLineStages(state).indexOf(stageId) >= 0) names.push(AB.AUTOS.find(function (x) { return x.stage === stageId; }).name);
    E.perkCardsIn(state).forEach(function (c) { const f = E.family(state, c.familyId); if (f.mechanic === 'hoverFollowUp' && f.stage === stageId && names.indexOf(f.name) < 0) names.push(f.name);
      if (f.signature === 'theo' && stageId === 'design') names.push(f.name); });
    return names;
  }
  // Build 15 line D (and 15.1's auto-clicking cards): the rate, the weight and which Jobs it clicks, in words.
  function autoTitle(stageId) {
    const r = E.autoRate(state, stageId), wgt = E.autoWeight(state, stageId) * PMS.robotClicks(state);
    const who = TR.ownedOf(state, stageId, 'autoAll') ? 'every active Job' : TR.ownedOf(state, stageId, 'autoSecond') ? 'the two oldest active Jobs' : 'the oldest active Job';
    return autoNames(stageId).join(' + ') + ': clicks ' + who + ' ' + (+r.toFixed(2)) + ' times a second' + (wgt !== 1 ? ', each click worth ' + (+(wgt * 100).toFixed(0)) + '%' : '');
  }
  // Phone: under a stage badge, a running ability's short label instead of the slot count.
  function abilityTab(stageId) {
    if (!state.abilities) return null;
    const chips = runningChips(stageId);
    return { label: chips.length ? chips[0].word : null, auto: E.autoStages(state).indexOf(stageId) >= 0, run: chips.length > 0 };
  }

  // ---------- the issue popup's ability card and a held result ----------
  function abilityIssueCard(v, res) {
    const a = AB.get(v.id), code = STATION[v.stage];
    const rows = '<span class="orows"><span class="orow"><span class="opct ab">100%</span><span class="otext">' + esc(v.consequences.join(' ')) + '</span></span></span>';
    const head = '<span class="ohead"><span class="obadge ab">' + code + ' ABILITY</span><span class="label">' + (res ? (res.chosen ? 'used' : 'not chosen') : 'slot ' + (v.slot + 1) + (v.ready ? ' · ready' : ' · cooling')) + '</span></span>' +
      '<span class="otitle">' + esc(v.name) + '</span><span class="odds" aria-hidden="true"><span class="abl"></span></span>';
    const foot = '<span class="ofoot label">' + (v.ready || res ? (a.card ? esc(a.card) + ' · ' : '') + 'starts its ' + v.every + '-week cooldown' : 'Ready in ' + esc(v.readyIn)) + '</span>';
    if (res) return '<div class="ocard o-ability ms-' + v.stage + (res.chosen ? ' res-chosen' : ' res-other') + '" data-test="issue-ability" data-result="' + (res.chosen ? 'chosen' : 'other') + '">' + head + rows + foot + (res.chosen ? stampHtml(res.stamp) : '') + '</div>';
    if (!v.ready) {
      return '<div class="ocard o-ability cooling ms-' + v.stage + '" data-test="issue-ability" data-ready="false" aria-disabled="true" tabindex="0" role="group" aria-label="' + esc(v.name + ', cooling down, ready in ' + AB.weeksLong(v.weeksLeft)) + '">' + head + rows + foot + '</div>';
    }
    return '<button type="button" class="ocard o-ability ms-' + v.stage + '" role="radio" aria-checked="false" tabindex="-1" data-test="issue-ability" data-ready="true" data-choice="2" data-action="Use ' + esc(v.name) +
      '" data-full-title="' + esc(v.name) + '" data-full="' + esc('100%: ' + v.consequences.join(' ') + '|Starts its ' + v.every + '-week cooldown.') + '">' + head + rows + foot +
      '<span class="selt" data-test="selected-tab" aria-hidden="true">Selected</span></button>';
  }
  // A held result (a loss a ready After-a-loss ability covers) as a record the result popup can show.
  function pendingRecord() {
    const iss = state.issue;
    return Object.assign({}, iss, { choice: iss.pending.choice, choiceLabel: iss.options[iss.pending.choice].label, outcome: iss.pending.outcome, pending: true });
  }
  function offerHtml(o) {
    return '<div class="ab-offer ms-' + o.stage + '" data-test="ability-offer" data-ability="' + o.id + '"><span class="label ab-offer-k">' + STATION[o.stage] + ' ABILITY · SLOT ' + (o.slot + 1) + '</span>' +
      '<span class="ab-offer-t"><b>' + esc(o.name) + ' is ready:</b> ' + esc(o.offer) + '.</span><span class="label">Starts its ' + o.every + '-week cooldown</span></div>';
  }
  // ---------- Vic's coin and Rosalind's approvals (26.1) ----------
  function safeNote() {
    const c = PMS.safeCount(state), n = c && c.n === c.of - 1 ? E.abilityJobs(state, 'permit').length : null;
    return n === null ? [] : [PMS.get('rosalind').sign.name + ' ' + c.of + '/' + c.of + ': approves ' + (n ? jobsText(n) + ' in Permitting' : 'Permitting, but no Job is there')];
  }
  function jobsText(n) { return n + ' Job' + (n === 1 ? '' : 's'); }
  function approvedText(a) {
    const name = PMS.get('rosalind').sign.name + ': ';
    return a.jobs ? name + jobsText(a.jobs) + ' in Permitting approved.' : name + 'no Job was in Permitting to approve.';
  }
  function coinText(o) {
    return 'Heads (50%): ' + fmt(o.heads) + ' bonus passings, ' + o.times + ' times the bonus' + (o.jobId ? ', and ' + o.jobId + ' finishes ' + stageName(o.stage) : '') + '. Tails (50%): no bonus. The issue stays won either way.';
  }
  // side: 'heads' or 'tails' once it has landed; without one it stands on its edge of the question.
  function coinFace(side) {
    return '<span class="coin' + (side ? ' ' + side + (reducedMotion() ? '' : ' spin') : '') + '" data-test="coin" data-side="' + (side || '') + '" aria-hidden="true"><i class="h">H</i><i class="t">T</i></span>';
  }
  function coinOfferHtml(o) {
    return '<div class="ab-offer coin-offer" data-test="coin-offer">' + coinFace() + '<span class="label ab-offer-k">' + esc(PMS.get('vic').sign.name) + '</span>' +
      '<span class="ab-offer-t"><b>Heads, 50%:</b> <span data-test="coin-heads">' + o.times + '× the bonus = ' + fmt(o.heads) + (o.jobId ? '</span>, and ' + esc(o.jobId) + ' finishes ' + esc(stageName(o.stage)) : '</span>') + '.<br><b>Tails, 50%:</b> no bonus. The issue stays won.' +
      '<br><b>Keep the win:</b> ' + fmt(o.bonus) + ' bonus.</span></div>';
  }
  function coinResultHtml(c) {
    return '<div class="ab-offer coin-offer ' + (c.heads ? 'won' : 'lost') + '" data-test="coin-result" data-side="' + (c.heads ? 'heads' : 'tails') + '">' + coinFace(c.heads ? 'heads' : 'tails') + '<span class="label ab-offer-k">' + (c.heads ? 'Heads' : 'Tails') + '</span>' +
      '<span class="ab-offer-t">' + (c.heads ? '<b>' + c.times + '× the bonus: ' + fmt(c.bonus) + ' bonus passings.</b>' + (c.jobId ? ' ' + esc(c.jobId) + ' finished the milestone.' : '') : '<b>No bonus.</b> The issue stays won.') + '</span></div>';
  }
  // The flip is in the save before anything shows it, so a reload can't flip again.
  function flipHeld() {
    const prev = issueHold;
    if (!prev || !prev.pending) return;
    const r = E.flipCoin(state, Date.now());
    if (!r.ok) { message = r.reason; render(); return; }
    saveNow(Date.now());
    pmReact(r.outcome.coin.heads ? 'win' : 'lose');
    issueHold = null;
    startResult(state.lastIssueResult, prev.abCard);
    render();
  }
  function acceptHeld() {
    if (!issueHold || !issueHold.pending) return;
    const r = E.acceptResult(state, Date.now());
    message = r.ok ? '' : r.reason;
    endResult();
  }
  function useHeld() {
    const prev = issueHold;
    if (!prev || !prev.pending) return;
    const used = E.lossOffer(state), shot = popupShot(), r = E.useLossAbility(state, Date.now());
    if (!r.ok) { message = r.reason; render(); return; }
    pmReact('go');
    issueHold = null;
    startResult(r.pending ? pendingRecord() : state.lastIssueResult, prev.abCard); // Vic: the win can go on to the coin
    issueHold.again = prev.record.outcome;
    render();
    popupFx(used.id, shot);
  }

  // ---------- the ability picker (tech tree footer → Abilities; design/abilities.md section 7) ----------
  // Three slots across the top, then every ability by milestone (desktop: a 5 x 3 grid; phone: milestone tabs and that
  // milestone's three cards). Select a card, then the primary equips it into the first empty slot. Each filled slot has its
  // own Unequip button (the slot itself does nothing when activated); with all three full, selecting an unequipped ability
  // turns those buttons into Swap in (one step: out, then in). Changes only at a quarter close, like buying: between closes
  // the picker is view-only (the buttons show, disabled).
  const LOCK_SVG = '<svg class="abp-lk" viewBox="0 0 10 12" aria-hidden="true"><rect x="1" y="5" width="8" height="6" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M3 5V3.5a2 2 0 0 1 4 0V5" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>';
  const KIND_CHIP = { instant: 'INSTANT', issue: 'ISSUE', loss: 'AFTER A LOSS' };
  function equippedCount() { return state.abilities.slots.filter(Boolean).length; }
  function abilityPicker(sc) {
    const phone = isPhone(), w = E.treeWindow(state), can = E.canEquip(state);
    const slots = state.abilities.slots, free = slots.indexOf(null);
    const bought = AB.LIST.filter(function (a) { return E.abilityOwned(state, a.id); }).length;
    const sel = sc.sel && E.abilityOwned(state, sc.sel) ? sc.sel : null, selA = sel ? AB.get(sel) : null;
    const swap = can.ok && selA && E.slotOf(state, sel) < 0 && free < 0; // all three full: the slots offer Swap in
    const label = can.ok ? (phone ? 'Q' + w.quarter + ' close · Year ' + state.year : (w.yearEnd ? 'Year-end close' : 'Quarter close') + ' · Q' + w.quarter + ' · Year ' + state.year)
      : 'View only · Year ' + state.year;
    const slotHtml = [0, 1, 2].map(function (i) {
      const v = E.abilitySlotView(state, i);
      if (v.empty) {
        const goes = selA && E.slotOf(state, sel) < 0 && i === free;
        return '<div class="abp-slot empty' + (goes ? ' ms-' + selA.stage + ' goes' : '') + '" role="group" data-test="picker-slot" data-slot="' + i + '" aria-label="' +
          esc('Slot ' + (i + 1) + ', empty.' + (goes ? ' ' + selA.name + ' will go here.' : '')) + '"><span class="sno">' + (i + 1) + '</span><span class="abp-st"><span class="abp-sn">Empty</span><span class="label">' +
          (goes ? esc(selA.name) + ' goes here' : phone ? 'pick below' : 'select an ability below') + '</span></span></div>';
      }
      const cooling = v.weeksLeft > 1e-9;
      const words = v.status === 'running' ? 'running' : cooling ? 'cooling' + (phone ? '' : ' · keeps counting') : 'ready';
      // Beside the name, as on the dock: a filled dot when ready, a hollow one while running, the pie while cooling.
      const ind = cooling ? '<span class="abtn-pie" aria-hidden="true" style="--fill:' + Math.round((1 - v.cool) * 100) + '%"></span><b class="abp-w">' + AB.weeksText(v.weeksLeft) + '</b>'
        : '<span class="abtn-i' + (words === 'ready' ? ' on' : '') + '" aria-hidden="true"></span>';
      const off = can.ok ? '' : ' disabled title="' + esc(can.reason) + '"';
      const act = swap ? '<button type="button" class="ghost abp-act abp-swap" data-test="picker-swap" data-slot="' + i + '" data-sv="ab-swap" data-arg="' + i + '" aria-label="' + esc('Swap ' + selA.name + ' in for ' + v.name + ', slot ' + (i + 1)) + '">Swap in</button>'
        : '<button type="button" class="ghost abp-act" data-test="picker-unequip" data-slot="' + i + '" data-sv="ab-unequip" data-arg="' + i + '" aria-label="' + esc('Unequip ' + v.name + ' from slot ' + (i + 1)) + '"' + off + '>Unequip</button>';
      return '<div class="abp-slot ms-' + v.stage + (swap ? ' swapping' : '') + '" role="group" data-test="picker-slot" data-slot="' + i + '" data-ability="' + v.id + '" aria-label="' +
        esc('Slot ' + (i + 1) + ', ' + v.name + ', ' + (cooling ? 'cooling down, ' + AB.weeksLong(v.weeksLeft) + ' left' : words) + '.') + '">' +
        '<span class="sno">' + (i + 1) + '</span><span class="abp-st"><span class="abp-nm"><span class="abp-sn">' + esc(v.name) + '</span>' + ind + '</span><span class="label">' + STATION[v.stage] + ' · ' + words + '</span></span>' + act + '</div>';
    }).join('');
    const card = function (a) {
      const owned = E.abilityOwned(state, a.id), slot = E.slotOf(state, a.id), on = sel === a.id;
      const chip = '<span class="abp-kind">' + KIND_CHIP[a.kind] + '</span>';
      if (!owned) {
        return '<div class="abp-card locked ms-' + a.stage + '" data-test="picker-card" data-ability="' + a.id + '" data-owned="false"><span class="abp-n">' + esc(a.name) + '</span><span class="abp-m">' + chip + '<span class="abp-cd">every ' + AB.num(state, a.id, 'every') + 'w</span></span>' +
          '<span class="abp-lock">' + LOCK_SVG + '<span>' + esc(a.triangle) + ' · ' + esc(a.line) + '</span></span></div>';
      }
      return '<button type="button" class="abp-card ms-' + a.stage + (slot >= 0 ? ' equipped' : '') + (on ? ' sel' : '') + '" data-test="picker-card" data-ability="' + a.id + '" data-owned="true" data-sv="ab-pick" data-arg="' + a.id + '" aria-pressed="' + on + '"' +
        ' aria-label="' + esc(a.name + ', ' + AB.KIND_NAMES[a.kind] + ', every ' + AB.num(state, a.id, 'every') + ' weeks: ' + AB.text(state, a.id) + '.' + (slot >= 0 ? ' In slot ' + (slot + 1) + '.' : '')) + '">' +
        (slot >= 0 ? '<span class="abp-sno" aria-hidden="true">' + (slot + 1) + '</span>' : '') + '<span class="abp-n">' + esc(a.name) + '</span><span class="abp-m">' + chip + '<span class="abp-cd">every ' + AB.num(state, a.id, 'every') + 'w</span></span>' +
        '<span class="abp-e">' + esc(AB.text(state, a.id)) + '</span></button>';
    };
    let grid;
    if (phone) {
      const tab = sc.tab || (selA ? selA.stage : 'ce');
      grid = '<div role="tablist" class="abp-tabs" aria-label="Milestones">' + TR.STAGES.map(function (st) {
        const n = AB.byStage(st).filter(function (a) { return E.abilityOwned(state, a.id); }).length;
        return '<button type="button" role="tab" class="abp-tab ms-' + st + '" data-test="picker-tab" data-sv="ab-tab" data-arg="' + st + '" aria-selected="' + (st === tab) + '" tabindex="' + (st === tab ? 0 : -1) + '">' +
          '<span class="tt-badge' + (n ? ' some' : '') + '">' + TR.BADGES[st] + '</span><span class="abp-cnt">' + n + '/3 bought</span></button>';
      }).join('') + '</div><div class="abp-rows" role="tabpanel">' + AB.byStage(tab).map(card).join('') + '</div>';
    } else {
      grid = '<div class="abp-grid">' + TR.STAGES.map(function (st) {
        return '<div class="abp-col ms-' + st + '"><div class="abp-ch"><span class="abp-code">' + TR.BADGES[st] + '</span><span class="label">' + TT_TAB[st] + '</span></div>' + AB.byStage(st).map(card).join('') + '</div>';
      }).join('') + '</div>';
    }
    const legend = phone ? '' : '<div class="abp-legend"><span class="label">All abilities</span><span class="abp-rule"></span>' + ['instant', 'issue', 'loss'].map(function (k) { return '<span class="abp-kind">' + KIND_CHIP[k] + '</span>'; }).join('') + '</div>';
    let primary;
    if (!can.ok) primary = primaryBtn('data-test="picker-equip" disabled', esc(can.reason));
    else if (!sel) primary = primaryBtn('data-test="picker-equip" disabled', bought ? 'Select an ability' : 'Buy an ability in the tree');
    else if (E.slotOf(state, sel) >= 0) primary = primaryBtn('data-test="picker-equip" disabled', esc(selA.name) + ' is in slot ' + (E.slotOf(state, sel) + 1));
    else if (swap) primary = primaryBtn('data-test="picker-equip" disabled', 'Pick a slot to swap into');
    else primary = primaryBtn('data-test="picker-equip" data-sv="ab-equip" data-arg="' + sel + '"', 'Equip ' + esc(selA.name) + ' · slot ' + (free + 1));
    return { id: 'abilities', label: label, title: 'Abilities', fill: true,
      counter: '<div class="tt-counters"><div class="tt-abil"><span class="label">Bought</span><b data-test="picker-bought">' + bought + ' / ' + AB.LIST.length + '</b></div>' +
        '<div class="tt-abil eq"><span class="label">Equipped</span><b data-test="picker-equipped">' + equippedCount() + ' / ' + AB.SLOTS + '</b></div></div>',
      body: '<div class="abp" data-test="ability-picker"><div class="abp-slots" role="group" aria-label="Equipped abilities">' + slotHtml + '</div>' + legend + grid +
        '<p class="sr-only" role="status" data-test="picker-live">' + esc(sc.say || '') + '</p></div>',
      secondary: [secBtn('data-test="abilities-back" data-sv="back" data-esc', '<span class="wide-only">Back to tree</span><span class="phone-only">Back</span>')],
      primary: primary };
  }
  function abilityAction(a, btn) {
    if (!screen || screen.mode !== 'tree-abilities') return false;
    const arg = btn && btn.dataset.arg;
    if (a === 'ab-pick') { setScreen(Object.assign({}, screen, { sel: screen.sel === arg ? null : arg, say: '' })); focusPicker('[data-ability="' + arg + '"][data-sv="ab-pick"]'); return true; }
    if (a === 'ab-tab') { setScreen(Object.assign({}, screen, { tab: arg, say: '' })); focusPicker('[data-sv="ab-tab"][data-arg="' + arg + '"]'); return true; }
    if (a === 'ab-unequip') {
      const i = Number(arg), id = state.abilities.slots[i];
      if (!id) return true;
      const r = E.unequipAbility(state, i);
      setScreen(Object.assign({}, screen, { say: r.ok ? AB.get(id).name + ' taken out of slot ' + (i + 1) + '.' : r.reason }));
      focusPicker('[data-ability="' + id + '"][data-sv="ab-pick"]'); // its card (on a phone, when its milestone's tab is open)
      return true;
    }
    if (a === 'ab-swap') {
      // One step: the slot's ability out, the selected one in (both at this quarter close).
      const i = Number(arg), out = state.abilities.slots[i], sel = screen.sel;
      if (!out || !sel) return true;
      let r = E.unequipAbility(state, i);
      if (r.ok) { r = E.equipAbility(state, sel, i); if (!r.ok) E.equipAbility(state, out, i); }
      setScreen(Object.assign({}, screen, { sel: r.ok ? null : sel, say: r.ok ? AB.get(sel).name + ' swapped in for ' + AB.get(out).name + ' in slot ' + (i + 1) + '.' : r.reason }));
      focusPicker('[data-sv="ab-unequip"][data-arg="' + i + '"]');
      return true;
    }
    if (a === 'ab-equip') {
      const slot = state.abilities.slots.indexOf(null), r = E.equipAbility(state, arg, slot);
      setScreen(Object.assign({}, screen, { sel: r.ok ? null : arg, say: r.ok ? AB.get(arg).name + ' equipped in slot ' + (slot + 1) + '.' : r.reason }));
      focusPicker('[data-sv="ab-unequip"][data-arg="' + slot + '"]');
      return true;
    }
    return false;
  }
  function focusPicker(sel) { const el = $('dialog').querySelector(sel); if (el) el.focus(); }

  // Non-blocking result of the last issue choice (IssueToast): one line, the outcome badge and a short result; the full
  // outcome is in its tooltip (hover and focus) and read out by screen readers. Coloured by outcome: success (green),
  // failure (warn), Safe (brand). It sits in the band between the HUD and the board, clear of the route line and badges.
  function renderNotice() {
    const r = state.lastIssueResult, phone = isPhone(), n = $('notice');
    if (!r || (r.id === lastNoticeId && (n.hidden || n.dataset.phone === String(phone)))) return;
    const again = r.id === lastNoticeId; // the same result, redrawn for the other layout
    lastNoticeId = r.id;
    n.dataset.phone = String(phone);
    const o = r.outcome;
    // Build 14: an Issue ability chosen as the third card (choice 2) is shown by its name.
    const abName = r.choice === 2 && o.ability ? AB.get(o.ability).name : null;
    // Step 3 (spec 3): the odds of the roll that decided it (a re-roll's own), and "Certain" under Rubber Stamp;
    // a loss Second Look turned into a win had no second roll.
    const odds = function () { return o.ability === 'second-look' ? 'Second Look' : r.stamp ? 'Certain' : Math.round((typeof o.chance === 'number' ? o.chance : r.options[r.choice].chance) * 100) + '% success odds'; };
    // A covered issue (spec 5.3) reads "Covered by <card>", in the Safe colours.
    const head = abName ? abName + ' used' : o.kind === 'covered' ? o.label : o.kind === 'safe' ? (o.same ? 'Risky choice: same result either way' : 'Safe choice') : 'Risky choice: ' + (o.success ? 'SUCCESS' : 'FAILURE') + ' (' + odds() + ')';
    const outcome = abName ? 'ability' : o.kind === 'safe' || o.kind === 'covered' ? 'safe' : o.success ? 'success' : 'failed';
    const badge = outcome === 'ability' ? esc(abName.toUpperCase()) + ' ' + icon('check') : o.kind === 'covered' ? 'COVERED' : outcome === 'safe' ? 'SAFE' : outcome === 'success' ? 'RISKY · SUCCESS ' + icon('check') : 'RISKY · FAILED ' + icon('cross');
    // The phone's strip is short: the result word (Safe reads SAFE, a covered issue COVERED, the rest the stamp's word) and the
    // issue's name; on a narrow screen a long pair takes two lines in the same strip.
    const small = o.kind === 'covered' ? 'COVERED' : outcome === 'safe' ? 'SAFE' : esc(FB.issueStamp(r).word);
    const full = head + '.|' + o.label + ': ' + o.consequences.join(' ');
    const who = r.jobId || stageName(r.stage); // a milestone-wide issue (Build 18) names its milestone
    $('notice').className = 'toast-' + (outcome === 'ability' ? 'success' : outcome);
    $('notice').dataset.outcome = outcome;
    $('notice').innerHTML = '<span class="toast-badge" data-test="issue-result-badge">' + (phone ? small : badge) + '</span>' +
      '<span class="toast-text" tabindex="0" aria-describedby="perk-tip" data-test="issue-result-text" data-tip-title="' + esc(who + ' ' + r.title) + '" data-tip="' + esc(full) + '">' +
      (phone ? '<b>' + esc(r.title) + '</b>' : '<b>' + esc(who) + '</b> ' + esc(o.label)) + '</span><span class="sr-only">' + esc(who + ' ' + r.title + '. ' + full.replace('|', ' ')) + '</span>' +
      '<button class="ghost" data-test="issue-result-dismiss" data-dismiss="1" aria-label="Dismiss the issue result">OK</button>';
    $('notice').hidden = false;
    if (!again) stripAt.notice = Date.now();
  }
  // Phone (Build 14.0): the strip above the stage badges shows one thing: the latest of the issue result toast and the HUD
  // message, or else the general notes, or nothing. It is one fixed-height row, so the badges and the column never move.
  // An achievement earned during a week (27.0) has that place for ACH_MS, on every screen size; what stood there comes back after it.
  const stripAt = { notice: 0, msg: 0 }, ACH_MS = 7000;
  let achUntil = 0, achWaiting = [];
  function achNotice(was) {
    const had = ACH.untold(was);
    achWaiting = achWaiting.concat(ACH.untold(record).filter(function (id) { return had.indexOf(id) < 0 && achWaiting.indexOf(id) < 0; }));
  }
  // Shown once the board is free (a popup's own report lists them instead). One notice for all that were earned by then.
  function renderAch() {
    const el = $('ach-notice'), now = Date.now();
    if (achWaiting.length) achWaiting = achWaiting.filter(function (id) { return ACH.untold(record).indexOf(id) >= 0; });
    if (achWaiting.length && !passive && !overlayMode() && now >= achUntil) {
      const ids = achWaiting, pm = ids.map(function (id) { return ACH.get(id).unlocks; }).filter(Boolean), names = ids.map(ACH.fullName);
      achWaiting = []; achUntil = now + ACH_MS;
      const head = ids.length > 1 ? ids.length + ' achievements' : 'Achievement', who = pm.map(function (id) { return PMS.get(id).first; }).join(' and ');
      const text = ids.length > 1 ? (who ? 'New PM: ' + who : ACH.get(ids[0]).name + ' and ' + (names.length - 1) + ' more') : names[0] + (who ? ' · New PM: ' + who : '');
      el.innerHTML = '<span class="toast-badge">' + achStar(true) + esc(head) + '</span><span class="ach-text">' + esc(text) + '</span>';
      $('ach-live').textContent = (ids.length > 1 ? ids.length + ' achievements earned: ' : 'Achievement earned: ') + names.join(', ') + '.' + (who ? ' New PM: ' + who + '.' : '');
    }
    el.hidden = now >= achUntil;
  }
  const achStar = function (on) { return '<svg class="ach-star' + (on ? ' on' : '') + '" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.2l2.9 6.2 6.8.8-5 4.6 1.3 6.7-6-3.3-6 3.3 1.3-6.7-5-4.6 6.8-.8z"/></svg>'; };
  let twoLines = { text: null };
  function renderStrip() {
    let pick = '';
    renderAch();
    if (!$('ach-notice').hidden) pick = 'ach';
    else if (isPhone()) {
      const notice = !$('notice').hidden, msg = !!$('h-msg').textContent;
      pick = notice && msg ? (stripAt.msg > stripAt.notice ? 'msg' : 'notice') : notice ? 'notice' : msg ? 'msg' : !$('notes').hidden ? 'notes' : 'none';
    } else if (!$('notice').hidden && $('h-msg').textContent) pick = stripAt.msg > stripAt.notice ? 'msg' : 'notice'; // up to 1100px both use one strip (styles.css)
    // A message of two lines gets a taller strip, which grows into the gaps around it: nothing below moves.
    const m = $('h-msg');
    if (isPhone() && pick === 'msg' && m.textContent !== twoLines.text) {
      const r = document.createRange(); r.selectNodeContents(m); $('app').dataset.strip = pick;
      twoLines = { text: m.textContent }; m.classList.toggle('two', r.getBoundingClientRect().height > 22);
    }
    if (($('app').dataset.strip || '') !== pick) { if (pick) $('app').dataset.strip = pick; else delete $('app').dataset.strip; }
  }
  $('notice').addEventListener('click', function (ev) { if (ev.target.closest('[data-dismiss]')) { $('notice').hidden = true; renderStrip(); } });

  document.addEventListener('keydown', function (ev) {
    if ($('overlay').hidden) return;
    // Escape = the popup's Minimize / Back / Cancel / Close (the button marked data-esc), where there is one; never during an issue.
    if (ev.key === 'Escape') {
      if (overlayMode() === 'issue' || overlayMode() === 'issue-result') return;
      const b = $('dialog').querySelector('[data-esc]');
      if (b && !b.disabled) { ev.preventDefault(); b.click(); }
      return;
    }
    // Tabs (stats, history, Menu): arrow keys, Home and End move between tabs and select them.
    const tab = ev.target.closest && ev.target.closest('[role="tab"]');
    if (tab && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(ev.key) >= 0) {
      const all = Array.prototype.slice.call(tab.parentNode.querySelectorAll('[role="tab"]:not(:disabled)'));
      const i = all.indexOf(tab);
      const next = ev.key === 'Home' ? all[0] : ev.key === 'End' ? all[all.length - 1] : all[(i + (ev.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
      ev.preventDefault();
      if (next.dataset.view !== undefined) setReportView(next.dataset.view); else screenAction(next.dataset.sv, next);
      return;
    }
    // Monthly chart: one Tab stop; Left/Right move between months (no wrap), Home/End go to the first/last month.
    // The month that has focus keeps tabindex 0 (roving), so Tab leaves the chart and Shift+Tab comes back to it.
    const month = ev.target.closest && ev.target.closest('.ch-month');
    if (month && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(ev.key) >= 0) {
      const all = Array.prototype.slice.call(month.ownerSVGElement.querySelectorAll('.ch-month'));
      const i = all.indexOf(month);
      const next = ev.key === 'Home' ? all[0] : ev.key === 'End' ? all[all.length - 1] : all[Math.max(0, Math.min(all.length - 1, i + (ev.key === 'ArrowRight' ? 1 : -1)))];
      ev.preventDefault();
      all.forEach(function (g) { g.setAttribute('tabindex', g === next ? '0' : '-1'); });
      next.focus();
      return;
    }
    // Keep Tab focus inside the open popup.
    if (ev.key !== 'Tab') return;
    const items = Array.prototype.slice.call($('dialog').querySelectorAll('button:not(:disabled):not([tabindex="-1"]), input, select, summary, [tabindex="0"]')).filter(el => el.getClientRects().length);
    if (!items.length) return;
    const i = items.indexOf(document.activeElement);
    if (ev.shiftKey && (i <= 0)) { items[items.length - 1].focus(); ev.preventDefault(); }
    else if (!ev.shiftKey && (i === items.length - 1 || i < 0)) { items[0].focus(); ev.preventDefault(); }
  });

  // ---------- stage settings (a Menu tab; edits change base values) ----------
  function settingsHtml() {
    let html = '<div class="tbl"><table class="st-table"><tr><th>Department</th><th>Base slots</th><th>Base speed</th></tr>';
    state.config.stages.forEach(function (s, i) {
      html += '<tr><td>' + esc(s.name) + '</td><td><input type="number" min="0" step="1" data-i="' + i + '" data-k="slots" aria-label="' + esc(s.name) + ' base slots" value="' + s.slots + '"></td>' +
        '<td><input type="number" min="0" step="0.1" data-i="' + i + '" data-k="speed" aria-label="' + esc(s.name) + ' base speed" value="' + s.speed + '"></td></tr>';
    });
    return html + '</table></div><p>Run seed <b>' + run.seed + '</b> (' + seedSourceText(run.seedSource) + '). Week length ' + state.config.weekSeconds + 's (<code>?week=SECONDS</code>). Stream seeds: arrivals ' + state.seeds.arrivals +
      ', issues ' + state.seeds.issues + ', draft ' + state.seeds.draft + ', opening ' + state.seeds.opening + ' (<code>?seed=N</code> or <code>?arrivalsSeed=</code>, <code>?issuesSeed=</code>, <code>?draftSeed=</code>, <code>?openingSeed=</code>). ' +
      'Issue chance ' + state.config.issues.chance + ' (<code>?issueChance=1</code>). Defaults live in <code>src/config.js</code>.</p>';
  }
  $('dialog').addEventListener('change', function (ev) {
    const t = ev.target;
    if (!state || !t.dataset.k) return;
    const v = Number(t.value);
    if (!isFinite(v) || v < 0) { t.value = state.config.stages[t.dataset.i][t.dataset.k]; return; }
    state.config.stages[t.dataset.i][t.dataset.k] = t.dataset.k === 'slots' ? Math.floor(v) : v;
    // Changed rules: recorded with the run so later stats can tell it apart from a standard run.
    // (Saved as 'stage settings', as every build has; PM.stats.optionsText says it in the player's words.)
    if (run.customOptions.indexOf('stage settings') < 0) { run.customOptions.push('stage settings'); run.custom = true; }
    render();
  });

  // ---------- Follow Up bubbles ----------
  // One fixed layer outside #app and the board (aria-hidden, pointer-events: none), so clock refreshes never touch
  // bubbles and the stable card/button DOM is unchanged.
  const fxLayer = $('fx-layer');
  const bubbles = [];
  const FXS = FX.create(fxLayer, $('board'), reducedMotion, isPhone);
  function removeBubble(el) { const i = bubbles.indexOf(el); if (i >= 0) bubbles.splice(i, 1); el.remove(); }
  // What a click did, as its number: HP off, bonus gained (it grows with the meter), or the work it saved.
  function hitText(r) {
    if (!r.hit) return FB.creditLabel(r.workDays);
    const j = E.jobById(state, r.jobId), sv = j && j.special === 'golden' ? E.specialView(state, j) : null;
    if (sv) goldShare = sv.meter / sv.full;
    return sv ? FB.gainLabel(r.hit * sv.per) : FB.hitLabel(r.hit);
  }
  // damage, of automatic clicks: 'hit' or 'gold', both small and violet.
  let goldShare = 0; // how full the meter of the Golden Job last hit is
  // Where a Golden Job's multiplier ends: its bonus numbers start right of that and pop off to the side, never over it.
  // The hit itself can make it longer (×2 becomes ×2.01), so there is always room for its longest form, ×2.75.
  function multEdge(tile) {
    const m = tile.querySelector('.g-mult strong'), r = m && m.getBoundingClientRect();
    return m ? r.left + r.width / m.textContent.length * 5 + 4 : 0;
  }
  function showBubble(text, x, y, auto, damage, edge) {
    if (!text) return null; // nothing credited: no bubble
    const el = document.createElement('div');
    el.className = 'fx-bubble' + (auto ? ' auto' : '') + (damage ? ' hit' + (damage === 'gold' ? ' gold' : '') + (reducedMotion() ? ' still' : '') : '');
    if (auto) { el.dataset.test = 'auto-bubble'; el.dataset.clicks = '1'; }
    el.textContent = text;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    FB.pushCapped(bubbles, el).forEach(function (old) { old.remove(); }); // cap: drop the oldest
    fxLayer.appendChild(el);
    // Centred on x, but never past the screen's sides (a float near the edge would widen a phone's page).
    const half = el.offsetWidth / 2 + 4, vw = document.documentElement.clientWidth;
    if (damage === 'gold' && edge) { x = Math.max(x, edge + half); el.style.left = x + 'px'; }
    if (x - half < 0 || x + half > vw) el.style.left = Math.round(Math.max(half, Math.min(vw - half, x))) + 'px';
    el.addEventListener('animationend', function () { removeBubble(el); });
    setTimeout(function () { removeBubble(el); }, 2200); // fallback if animations never run
    return el;
  }
  // Automatic clicks: near the top-center of the card, with a small random sideways offset.
  // Math.random is presentation-only; the game's seeded RNG streams are untouched.
  function bubbleAtCard(button, text, damage) {
    const r = (button.closest('.job') || button).getBoundingClientRect();
    return showBubble(text, r.left + r.width / 2 + (Math.random() * 2 - 1) * Math.min(24, r.width / 4), r.top + 14, true, damage, multEdge(button));
  }

  // ---------- perk and chart tooltips ----------
  // One shared element outside #app (so it also works over the report dialog), pointer-events: none.
  // Shown for the hovered chip, else the focused chip; hidden on leave, blur, Escape, or when its chip goes away.
  // The same element shows the stats screen's monthly chart values (a month with data-tip: title plus lines split on |).
  const tipEl = $('perk-tip');
  let tipHover = null, tipFocus = null, tipShown = null, tipDismissed = null, tipKey = '';
  let tipPress = null; // a tile long-pressed on a touch screen: its details stay up until the next press anywhere
  // Job tiles and popup choice cards: a mouse tooltip appears only after the pointer rests on it for TILE_TIP_MS; a press
  // hides it until the pointer leaves and comes back.
  // Keyboard focus shows it at once.
  const TILE_TIP_MS = 600;
  let tipPointer = null, tipTimer = 0, tipBlocked = null;
  const isTile = el => !!el && !!el.classList && (el.classList.contains('tile') || el.hasAttribute('data-choice'));
  function placeTip(anchor) {
    const r = anchor.getBoundingClientRect(), gap = 6, pad = 8;
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    // Below the chip if it fits, else above; never over the chip itself. Clamp sideways inside the viewport.
    const top = r.bottom + gap + h <= vh - pad ? r.bottom + gap : r.top - gap - h >= pad ? r.top - gap - h : Math.max(pad, vh - pad - h);
    const left = Math.min(Math.max(pad, r.left + r.width / 2 - w / 2), Math.max(pad, vw - pad - w));
    tipEl.style.left = Math.round(left) + 'px';
    tipEl.style.top = Math.round(top) + 'px';
  }
  function syncTip() {
    const usable = el => el && el.isConnected && !el.closest('[inert]') ? el : null;
    tipHover = usable(tipHover); tipFocus = usable(tipFocus); tipPress = usable(sameTile(tipPress));
    const target = tipPress || tipHover || tipFocus;
    if (!target || target === tipDismissed || drag) { tipEl.hidden = true; tipShown = null; return; }
    const key = target.dataset.perk ? '' : (target.dataset.tipTitle || '') + '|' + (target.dataset.tip || '');
    if (target !== tipShown || key !== tipKey) {
      const d = target.dataset;
      tipKey = key;
      // A perk (a hand card or a one-shot chip): its full card face (15.1). Anything else: a title and lines.
      tipEl.classList.toggle('face-tip', !!d.perk);
      const tc = { familyId: d.perk, rarity: d.rarity || null };
      if (d.weeks) tc.weeks = Number(d.weeks);
      tipEl.innerHTML = d.perk ? cardFace(tc, { as: 'tip', slot: d.slot || 'permanent', week: Number(d.week) || null })
        : '<b>' + esc(d.tipTitle || '') + '</b>' + String(d.tip || '').split('|').map(function (l) { return '<span class="tip-line">' + esc(l) + '</span>'; }).join('');
      tipEl.hidden = false;
      afterCards(tipEl);
      tipShown = target;
    }
    placeTip(target);
  }
  const perkChip = el => el && el.closest ? el.closest('[data-perk], [data-tip]') : null;
  document.addEventListener('pointerover', function (ev) {
    if (ev.pointerType === 'touch') return;
    const c = perkChip(ev.target);
    if (c === tipPointer) return;
    tipPointer = c;
    clearTimeout(tipTimer);
    if (tipBlocked && c !== tipBlocked) tipBlocked = null; // the pointer left the pressed tile
    if (isTile(c)) {
      tipHover = null;
      if (c !== tipBlocked) tipTimer = setTimeout(function () { if (tipPointer === c && c !== tipBlocked) { tipHover = c; tipDismissed = null; syncTip(); } }, TILE_TIP_MS);
    } else { tipHover = c; if (c) tipDismissed = null; }
    syncTip();
  });
  document.addEventListener('pointerout', function (ev) {
    if (ev.relatedTarget) return; // left the window
    tipPointer = null; tipBlocked = null; clearTimeout(tipTimer);
    if (tipHover) { tipHover = null; syncTip(); }
  });
  document.addEventListener('pointerdown', function (ev) {
    if (tipPress) { tipPress = null; syncTip(); }
    const t = ev.target.closest && ev.target.closest('.tile, [data-choice]');
    if (!t) return;
    tipBlocked = t; clearTimeout(tipTimer);
    if (tipHover === t) tipHover = null;
    if (tipFocus === t) tipFocus = null;
    syncTip();
  });
  // Focus from a mouse press on a tile is not keyboard focus: no tooltip then.
  document.addEventListener('focusin', function (ev) {
    const c = perkChip(ev.target);
    tipFocus = (isTile(c) || (c && c.closest('#h-abil'))) && (c === tipBlocked || !c.matches(':focus-visible')) ? null : c; // ability buttons too: no line after a tap
    if (tipFocus) tipDismissed = null;
    syncTip();
  });
  document.addEventListener('focusout', function (ev) { if (ev.target === tipFocus) { tipFocus = null; syncTip(); } });
  // Roving tabindex for the monthly chart: whichever month gets focus (arrow keys or a click) becomes the chart's Tab stop.
  document.addEventListener('focusin', function (ev) {
    const m = ev.target.closest && ev.target.closest('.ch-month');
    if (m && m.ownerSVGElement) m.ownerSVGElement.querySelectorAll('.ch-month').forEach(function (g) { g.setAttribute('tabindex', g === m ? '0' : '-1'); });
  });
  document.addEventListener('scroll', function () { if (tipShown) syncTip(); }, true);
  window.addEventListener('blur', function () { tipHover = null; syncTip(); });
  // Escape closes a visible tooltip first (capture phase), without also minimizing the report.
  window.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && tipShown) { tipDismissed = tipShown; syncTip(); ev.stopPropagation(); ev.preventDefault(); }
  }, true);

  // ---------- the phone perk hand (bottom sheet) ----------
  $('perks').addEventListener('click', function (ev) {
    if (!perkSheet || !isPhone()) return;
    if (ev.target === $('perks') || ev.target.closest('[data-perks-close]')) { setPerkSheet(false); return; } // the dimmed board around the sheet, or Close
    const c = ev.target.closest('[data-perk-key]');
    if (c) { perkSel = c.dataset.perkKey; render(); }
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && perkSheet && isPhone() && $('overlay').hidden) { ev.preventDefault(); setPerkSheet(false); }
  });
  // Switching layout (crossing 600px, or turning a touch screen): redraw everything for the other layout. The open stage,
  // an open popup and the perk sheet are kept: on the wider board the hand shows on the board, and a sheet that was open
  // opens again when the phone layout returns (turned sideways and back).
  const onLayoutChange = function () {
    lastBoard = ''; lastPerks = ''; lastOverlayKey = ''; lastTabs = ''; lastClockFit = ''; twoLines.text = null;
    placeBankBox();
    if (!state && startUnder()) drawBackdrop(); // the picture behind the start screen, in the other layout
    render();
  };
  if (phoneMQ.addEventListener) phoneMQ.addEventListener('change', onLayoutChange); else phoneMQ.addListener(onLayoutChange); // older Safari

  // ---------- loop ----------
  // The board can't be seen, but the week runs on: under the phone's perk sheet, or in another browser tab. A Rework's clock
  // stands still meanwhile (the time up to this moment still counts).
  let held = false;
  function holdSpecials() {
    const on = (perkSheet && isPhone()) || document.hidden;
    if (on !== held && state.phase === 'running' && !passive) E.syncClock(state, Date.now());
    held = on;
    E.holdSpecials(on);
  }
  function render() {
    if (state) {
      holdSpecials();
      specialNews();
      const slid = followBoss();
      const model = boardModel();
      computeNotes(model);
      if (state.issue && state.issue.pending && !issueHold && !passive) startResult(pendingRecord(), null); // a held result after a reload
      renderHud(); renderPm(); renderAbilities(); abilityGlow(); renderNotes(); renderPerks(); fitDock(); renderNotice(); renderStrip(); renderBoard(model); hideCovered(); renderSheet(model); renderRework();
      specialFx(); // before the column slides in: it measures where things are
      if (slid) slideColumn(phoneStage, slid);
      maybeOpenTree();
    }
    renderOverlay();
    if (!state) return;
    if (hold && !canHold()) stopHold(); // a popup opened, or the week ended
    syncTip();
    autosave(Date.now());
  }
  // Automatic clicks (line D and Crew Check-In, 15.1): the engine clicks in game time and reports each landing here. The
  // Job gets the same time-off number a manual click shows; landings on one Job within FB.AUTO_MERGE_MS of the number
  // first shown add to it instead of stacking more. A Job not on screen (another phone tab) gets none.
  const autoBubbles = []; // { jobId, at, workDays, el } (presentation only)
  E.onAutoClick(function (ev) {
    if (!state || ev.state !== state || passive || document.hidden) return;
    // A hit on a Special Job shows its own number (never added to a work number of the same Job).
    const hitJob = ev.hit ? E.jobById(state, ev.jobId) : null;
    const col = $('col-' + ev.stage), card = col && col.querySelector('.job[data-job="' + ev.jobId + '"]'), bot = robotOf(card);
    swingRobot(bot);
    const r = FB.mergeAuto(autoBubbles, ev.jobId + (ev.hit ? '!' : ''), ev.hit || ev.workDays, Date.now());
    const text = hitText({ jobId: ev.jobId, hit: ev.hit ? r.entry.workDays : 0, workDays: r.entry.workDays });
    if (r.merged && r.entry.el && r.entry.el.isConnected) { r.entry.el.textContent = text; r.entry.el.dataset.clicks = String(Number(r.entry.el.dataset.clicks || 1) + 1); return; }
    // Only on the Job's tile in the clicked milestone's column: a Job that moved into it in this same step is still drawn in
    // the previous column until the next redraw (and a multi-housing Job can have tiles in two columns). No tile there yet:
    // no number this time (the next landing shows one).
    if (!card) { r.entry.el = null; return; }
    const box = card && card.getBoundingClientRect();
    r.entry.el = box && box.width > 0 ? bubbleAtCard(card, text, !hitJob ? '' : hitJob.special === 'golden' ? 'gold' : 'hit') : null;
    if (r.entry.el && bot && !bot.hidden && bot.offsetWidth) { r.entry.el.classList.add('from-robot'); besideRobot(bot, r.entry.el); }
    if (r.entry.el && bandsNow().some(function (b) { return meets(pathOf(r.entry.el), b.box); })) { removeBubble(r.entry.el); r.entry.el = null; }
  });
  let lastBeat = 0;
  function tick() {
    if (!state) return;
    const now = Date.now();
    // Real time with the run loaded and the tab visible (capped per tick so a sleeping computer does not count).
    if (!document.hidden && !passive && !E.standing(state)) ST.onVisible(state, Math.min(1000, Math.max(0, now - lastTickAt)));
    lastTickAt = now;
    E.syncClock(state, now);
    // Tab lock: refresh it about once a second; if another tab took control, stop here and stop saving.
    if (!passive && !unloading && now - lastBeat >= 1000) { lastBeat = now; if (store.heartbeat() === 'lost') loseControl(store.otherOwner()); }
    if (ABX.playing()) return; // nothing on the board changes, and the effect gets the whole frame
    render();
  }
  document.addEventListener('visibilitychange', function () {
    if (state && !passive) holdSpecials();
    if (state) restRobots();
    if (document.hidden) saveNow(Date.now(), null, true); // switching tabs or closing on mobile: save (and history) before the tab is frozen
    else tick();
  });

  // ---------- autosave ----------
  // Saves immediately at every meaningful transition (anything in transitionKey changes: opening pick, Start, Pause/Resume,
  // speed, queue order, issue shown or resolved, settlement, rollover, reroll, pick/upgrade/replace/skip, report view, stage
  // settings) and every CHECKPOINT_MS while a week runs. Clicks and hover autoclicks only change progress inside a running
  // week, so they are covered by the next checkpoint instead of writing per click. A reload or tab close saves first
  // (pagehide), so normally nothing is lost; after a crash at most the last CHECKPOINT_MS of a running week is lost.
  const store = SV.createStore((function () { try { return window.localStorage; } catch (e) { return null; } })());
  let passive = false;       // another tab is in control: this tab is stopped and never saves
  let unloading = false;     // after pagehide: no more saves or lock writes (see the pagehide handler)
  let lastSaveKey = null, lastSaveAt = 0, saveStatus = { ok: null, at: 0, error: null };
  let clickWindow = [], lastTickAt = Date.now(); // transient input state for stats (not saved)
  // Game history (history.js): kept in memory and written under idlepm:history by the tab in control only.
  let history = [], historyDirty = false, lastHistoryKey = null;
  // The permanent record (25.0, record.js): in memory, and written under idlepm:record by the tab in control only, always
  // together with what is stored there by then. recordTold: a damaged one has been reported.
  let record = REC.empty(), recordDirty = false, recordTold = false;
  function uiView() {
    return { reportMinimized: reportMinimized, recapHidden: recapHidden, view: replaceOffer !== null ? 'replace' : upgradeView ? 'upgrade' : null,
      replaceOffer: replaceOffer, upgradeSel: upgradeSel, treeSeen: treeSeen };
  }
  function transitionKey() {
    const running = state.phase === 'running' && !state.paused && !state.issue;
    // Queue order only changes by hand while the clock is stopped (pause, between weeks); while a week runs, Jobs entering
    // stages also renumber, which the checkpoint covers, so the order is left out then to avoid a save per stage change.
    return JSON.stringify([state.phase, state.week, state.paused, state.issue ? state.issue.id : null, state.draft, state.opening ? 1 : 0, state.tokens,
      state.equipped, state.activeWeekCards, state.nextWeekCards, state.settlements.length, state.monthResults.length, state.issueLog.length,
      state.timeSpeed, state.bonusBank, state.tree ? JSON.stringify(state.tree.levels) : '',
      state.abilities ? [state.abilities.slots, state.abilities.fired ? state.abilities.fired.seq : 0, state.abilities.log.length] : '', state.issue && state.issue.pending ? 1 : 0, running ? '' : state.jobs.map(function (j) { return j.seq; }).join(), state.config.stages.map(function (st) { return st.slots + '/' + st.speed; }).join(),
      state.special.seq, run.customOptions.length, uiView()]);
  }
  function autosave(now) {
    if (!state || passive) return; // without storage, saveNow still keeps the history current in memory (for Export)
    const key = transitionKey();
    const running = state.phase === 'running' && !state.paused && !state.issue;
    if (key !== lastSaveKey || (running && now - lastSaveAt >= SV.CHECKPOINT_MS)) saveNow(now, key);
  }
  function saveNow(now, key, forceHistory) {
    if (!state || passive || unloading) return;
    if (state.phase === 'running') E.syncClock(state, now);
    updateHistory(now, forceHistory);
    updateRecord(now, !forceHistory && key !== undefined && key === lastSaveKey);
    lastSaveKey = key || transitionKey();
    lastSaveAt = now;
    if (!store.isAvailable()) return;
    const r = store.write(SV.stringify(SV.makeSave(state, run, uiView())));
    if (r.ok) {
      saveStatus = { ok: true, at: now, error: null };
      if (saveNoticeKind === 'failed') hideSaveNotice();
      persistHistory();
      persistRecord();
    } else if (r.reason === 'lost') loseControl(r.owner);
    else {
      saveStatus = { ok: false, at: now, error: r.error };
      showSaveNotice('failed', 'Autosave failed (' + (r.error || 'unknown error') + '). The game keeps running and nothing was lost from this tab, but a reload could lose progress. Export a backup to be safe.');
    }
    renderRunStatus();
  }
  // Unloading fires pagehide and then visibilitychange (hidden): save once here and touch nothing afterwards, or the late
  // save would re-create the lock this page just released and the reloaded page would think another tab is open.
  // History entry: refreshed at run start, the opening pick, each week start, every settlement, month and year close,
  // and when the page is hidden or closed.
  function updateHistory(now, force) {
    const key = H.refreshKey(state); // opening pick, each week start, each settlement, month and year close
    if (!force && key === lastHistoryKey) return;
    lastHistoryKey = key;
    history = H.upsert(history, H.entry(state, run, null, new Date(now).toISOString()));
    historyDirty = true;
  }
  function persistHistory() {
    if (!historyDirty || passive || unloading || !store.isAvailable()) return;
    const r = store.writeHistory(JSON.stringify(H.section(history)));
    if (r.ok) historyDirty = false;
    else if (r.reason === 'lost') loseControl(r.owner);
    else showSaveNotice('failed', 'Saving the game history failed (' + (r.error || 'unknown error') + '). The run itself is unaffected; Export backup includes the history.');
  }
  // Re-read the stored history before this tab changes it (another tab may have been in control meanwhile).
  function reloadHistory() {
    if (!store.isAvailable()) return;
    const hp = H.load(store.readHistory(), function (text) { store.keepDamagedHistory(text); }, new Date().toISOString());
    history = hp.entries;
    if (!hp.ok) showSaveNotice('history-damaged', 'Part of the saved game history could not be read (' + hp.reason + '). The readable games are kept, and the damaged data has been set aside so you can export it.');
  }
  // The permanent record: this year's moments as they happen, and its row once it has ended (never twice, never replaced; a
  // different result from an older backup is noted on it).
  // rough: an ordinary checkpoint of a running week (record.js, reached).
  function updateRecord(now, rough) {
    if (!state || passive || run.custom) return;
    const iso = new Date(now).toISOString(), was = record;
    setRecord(ACH.earn(REC.unlocks(recordWith(record, state, run, iso, rough), iso), iso));
    if (record !== was) achNotice(was);
  }
  // The record with what this game has reached so far.
  function recordWith(rec, s, r, iso, rough) {
    if (r.custom) return rec;
    const next = REC.note(rec, r, s.year || 1, REC.reached(s, PM.tree, rough), iso);
    return s.runComplete && REC.wants(next, r.id, E.fiscalYearView(s).won) ? REC.add(next, REC.row(H.entry(s, r, 'finished', iso))) : next;
  }
  function setRecord(next) { if (next !== record) { record = next; recordDirty = true; } }
  // What an older record, a saved game or a backup proves: written down without a notice, and said in one message (sayOld).
  function earnOld() {
    const iso = new Date().toISOString();
    let next = record;
    if (!state && saved && saved.parsed.ok) { try { const L = SV.loadEnvelope(saved.parsed.envelope, 0); next = recordWith(next, L.state, L.run, iso); } catch (e) { /* the start screen says why it can't be loaded */ } }
    setRecord(ACH.earn(REC.unlocks(next, iso), iso, true));
  }
  // Read what is stored into this tab's record. Without one (an update from before 25.0) it is filled from the history, once.
  function reloadRecord() {
    if (!store.isAvailable()) return;
    const p = REC.load(store.readRecord(), function (text) { store.keepDamagedRecord(text); }, new Date().toISOString());
    const was = record;
    record = REC.merge(p.record, record);
    if (record !== p.record || !p.ok) recordDirty = true;
    if (!p.present || !p.ok) { record = REC.merge(record, REC.fromHistory(history)); recordDirty = true; }
    setRecord(REC.unlocks(record, new Date().toISOString())); // also what older years prove
    if (!p.ok && !recordTold) {
      recordTold = true;
      showSaveNotice('record-damaged', 'Part of the permanent record could not be read (' + p.reason + '). The readable years are kept, with those the game history still has, and the damaged data has been set aside so you can export it.');
    }
    return was;
  }
  function persistRecord() {
    if (!recordDirty || passive || unloading || !store.isAvailable()) return;
    reloadRecord();
    const r = store.writeRecord(JSON.stringify(REC.section(record)));
    if (r.ok) recordDirty = false;
    else if (r.reason === 'lost') loseControl(r.owner);
    else showSaveNotice('failed', 'Saving the permanent record failed (' + (r.error || 'unknown error') + '). The run itself is unaffected; Export backup includes the record.');
  }
  // Start the next year of a won Project. The finished year keeps its own history entry (Finished, with that year's stats);
  // the new year is a new entry under the same Project (run.projectId), so each year shows in the history and records.
  function startNextYear(now) {
    const iso = new Date(now).toISOString();
    const done = H.entry(state, run, 'finished', iso);
    updateRecord(now);
    const complete = state.runComplete && PJ.outcome(run, state.year || 1, E.fiscalYearView(state).won) === 'complete';
    const r = E.startNextYear(state);
    if (!r.ok) { message = r.reason; return; }
    history = H.upsert(history, done);
    const project = run.projectId || run.id;
    run = Object.assign({}, run, { projectId: project, id: project + '-y' + state.year, startedAt: iso }, complete ? { kept: true } : null); // kept going: Endless from here on, and completed for good
    historyDirty = true; lastHistoryKey = null;
    recapHidden = false; reportMinimized = false; reportView = 'cards';
    message = 'Year ' + state.year + ' starts: goal ' + fmt(r.goal) + ' raw passings.';
    updateHistory(now, true);
  }
  // The run being replaced by a New Project or an import: Abandoned if it was played (Finished stays Finished); a run still at
  // the opening pick was never played, so its entry is removed. The run in this tab, else the saved run on the start screen.
  function retireCurrent(nextId, now) {
    let cur = null;
    if (state && !passive) cur = { state: state, run: run };
    else if (!state && saved && saved.parsed.ok) cur = SV.loadEnvelope(saved.parsed.envelope, 0);
    if (!cur || cur.run.id === nextId) return;
    if (state) updateRecord(now);
    history = H.hasProgress(cur.state)
      ? H.upsert(history, H.entry(cur.state, cur.run, cur.state.runComplete ? 'finished' : 'abandoned', new Date(now).toISOString()))
      : H.remove(history, cur.run.id);
    historyDirty = true;
  }
  window.addEventListener('pagehide', function () { if (state && !passive) saveNow(Date.now(), null, true); unloading = true; store.release(); });
  window.addEventListener('pageshow', function (ev) {
    if (!ev.persisted || !state || passive) return; // restored from the back/forward cache: check who is in control now
    unloading = false;
    const other = store.otherOwner();
    if (other) loseControl(other); else store.claim();
  });
  window.addEventListener('storage', function (ev) {
    if (ev.key === SV.KEYS.ping && state && !passive && !unloading) store.heartbeat(); // a starting tab asks: answer that this tab is alive
    if (ev.key === SV.KEYS.lock && state && !passive) { const other = store.otherOwner(); if (other) loseControl(other); }
    // Keep the start screen's Saved run current (17.1: and the board behind it), even with a popup open over it.
    if (ev.key === SV.KEYS.run && !state && startUnder()) { readSaved(); drawBackdrop(); renderOverlay(); }
    if (ev.key === SV.KEYS.history && !state && startUnder() && store.isAvailable()) { reloadHistory(); renderOverlay(); } // its Last run
    if (ev.key === SV.KEYS.record && !state && startUnder() && store.isAvailable()) { reloadRecord(); renderOverlay(); } // the best results on the length cards
  });

  // Another tab took control of the run: stop the clock, stop saving, and say which tab is in control.
  function loseControl(owner) {
    if (passive || !state) return;
    passive = true;
    if (state.phase === 'running' && !state.paused && !state.issue) E.pause(state, Date.now());
    setScreen({ mode: 'passive', owner: owner || null });
    renderRunStatus();
  }

  // ---------- notices (non-blocking) ----------
  let saveNoticeKind = null;
  function showSaveNotice(kind, text) {
    saveNoticeKind = kind;
    const n = $('save-notice');
    n.dataset.kind = kind;
    // Storage problems always offer a backup (the run starts right after the page-load notice); other notices do not.
    n.innerHTML = '<span>' + esc(text) + '</span>' + (kind === 'unavailable' || kind === 'failed' ? '<button class="mini" data-notice-export>Export backup</button>' : '') +
      (kind === 'history-damaged' ? '<button class="mini" data-notice-damaged>Export damaged history</button>' : '') +
      (kind === 'record-damaged' ? '<button class="mini" data-notice-damaged-record>Export damaged record</button>' : '') +
      '<button class="mini" data-notice-dismiss>Dismiss</button>';
    n.hidden = false;
  }
  function hideSaveNotice() { saveNoticeKind = null; $('save-notice').hidden = true; }
  $('save-notice').addEventListener('click', function (ev) {
    if (ev.target.closest('[data-notice-export]')) exportBackup();
    if (ev.target.closest('[data-notice-damaged]')) { const t = store.readDamagedHistory(); if (t) download('idle-pm-damaged-history.json', t); }
    if (ev.target.closest('[data-notice-damaged-record]')) { const t = store.readDamagedRecord(); if (t) download('idle-pm-damaged-record.json', t); }
    if (ev.target.closest('[data-notice-dismiss]')) hideSaveNotice();
  });

  // Phone: the clock block's three lines (month; week; day and status) each stay inside the block, beside Stats and Menu.
  // Each line has wordings from longest to shortest and shows the first that fits its box at the phone type sizes; an
  // ellipsis (CSS) is only the last resort. Shortened lines keep the full wording as their title. Measured only when the
  // wording or the screen width changes.
  function fitClockLines(m, day, tag, notStarted) {
    const hm = 'Wk ' + m.weekOfMonth;
    const time = /\d\d:\d\d$/.test(day) ? day.replace(/^[A-Za-z]{3} /, '') : 'Close'; // "Wed 13:00" -> "13:00"; "Fri close" -> "Close"
    const lines = [
      ['h-month', [m.name, m.name.slice(0, 3)]],
      ['h-weekline', [hm + ' of ' + m.weeksInMonth, hm + '/' + m.weeksInMonth]],
      ['h-day', notStarted ? [[day, tag], ['Not started', tag], ['Mon 08:00', tag], ['', tag]]
        : [[day, tag], [time, tag], tag ? ['', tag] : [time, '']]]
    ];
    const key = JSON.stringify(lines) + '|' + window.innerWidth;
    if (key === lastClockFit) return;
    lastClockFit = key;
    const html = function (o) { return Array.isArray(o) ? esc(o[0]) + (o[1] ? (o[0] ? ' ' : '') + '<span class="paused-tag">' + o[1] + '</span>' : '') : esc(o); };
    lines.forEach(function (ln) { fitWording($(ln[0]), ln[1].map(html), Array.isArray(ln[1][0]) ? ln[1][0].filter(Boolean).join(' ') : ln[1][0]); });
  }
  // Show the first of the wordings (HTML, longest first) that fits el without overflowing it; the last one otherwise (its
  // CSS ellipsis then applies). A shortened wording keeps the full one as the title.
  function fitWording(el, htmls, full) {
    let pick = htmls.length - 1;
    for (let i = 0; i < htmls.length; i++) {
      el.innerHTML = htmls[i];
      if (el.scrollWidth <= el.clientWidth + 0.5) { pick = i; break; }
    }
    el.innerHTML = htmls[pick];
    if (pick) el.title = full; else el.removeAttribute('title');
  }
  // The Bonus counter sits above Stats and Menu on desktop; on a phone it moves to the end of the score panel's number row,
  // so the top row keeps its width for the clock block (design/phone.md: clock, Stats, Menu).
  function placeBankBox() {
    const box = $('h-bank-box'), phone = isPhone();
    const home = phone ? document.querySelector('#h-score .score-row') : document.querySelector('#hud .hud-buttons');
    if (!box || !home || box.parentNode === home) return;
    if (phone) home.appendChild(box); else home.insertBefore(box, home.firstChild);
  }

  // ---------- run panel ----------
  function seedSourceText(src) { return src === 'chosen' ? 'chosen in New Project' : src === 'url' ? 'from the address bar' : 'random'; }
  function seedLine() { return 'Run seed <b>' + run.seed + '</b> (' + seedSourceText(run.seedSource) + ').'; }
  function customText(r) { return r.custom ? 'Custom settings: ' + PM.stats.optionsText(r.customOptions) + '.' : 'Standard settings.'; }
  // The Menu's "Run and backup" tab.
  function runPanelHtml() {
    // From the start screen with no run open in this tab: the saved run, if any, and what works without one.
    if (!state) {
      const sum = savedSummary();
      return '<p>Idle PM <b>Build ' + esc(SV.BUILD) + '</b>. No run is open.</p>' +
        '<p data-test="run-saved">' + (sum ? 'Saved run: <b>' + esc(sum.label) + '</b> (seed ' + sum.seed + '). It is not changed until you continue it, start a New Project or load a backup.'
          : saved ? 'The saved run can\'t be loaded.' : 'No saved run in this browser.') + '</p>' +
        '<p class="meta">Year results and Settings belong to a run: press Continue or New Project on the start screen first.</p>' +
        '<div class="row-actions"><button class="ghost" data-test="run-export" data-run="export"' + (sum ? '' : ' disabled') + '>Export backup</button><button class="ghost" data-test="run-import" data-run="import">Import backup</button>' +
        '<button class="ghost" data-test="run-newrun" data-run="newrun">New Project</button><button class="ghost" data-test="run-history" data-run="history">Game history</button></div>';
    }
    return '<p>Idle PM <b>Build ' + esc(SV.BUILD) + '</b>. This run started in Build ' + esc(run.build || 'unknown') + '. <span data-test="run-length">' + esc(projectText(run)) + '.</span></p>' +
      '<p>' + seedLine() + ' Replay it with the same seed in <b>New Project</b>. ' + esc(customText(run)) + '</p>' +
      '<p>Autosave: <span id="run-status"></span></p>' +
      '<p class="meta">Saves in this browser at every step (start, pause, issue, report, draft) and every ' + (SV.CHECKPOINT_MS / 1000) + ' s while a week runs. ' +
      'Reloading or closing the tab saves first. If the browser crashes, a running week loses at most its last ' + (SV.CHECKPOINT_MS / 1000) + ' s. ' +
      'A running week always comes back paused.</p>' +
      '<div class="row-actions"><button class="ghost" data-test="run-export" data-run="export">Export backup</button><button class="ghost" data-test="run-import" data-run="import">Import backup</button>' +
      '<button class="ghost" data-test="run-newrun" data-run="newrun">New Project</button><button class="ghost" data-test="run-history" data-run="history">Game history</button></div>';
  }
  function clockText(ms) { return new Date(ms).toLocaleTimeString(); }
  function renderRunStatus() {
    const el = $('run-status');
    if (!el) return;
    el.textContent = passive ? 'stopped in this tab, another tab is in control.'
      : !store.isAvailable() ? 'off, this browser does not allow storage for this page. Use Export backup to keep progress.'
        : saveStatus.ok === false ? 'failed at ' + clockText(saveStatus.at) + ' (' + saveStatus.error + ').'
          : saveStatus.ok ? 'on, last saved ' + clockText(saveStatus.at) + '.' : 'on.';
  }
  function runAction(a) {
    if (!state && !startUnder()) return;
    if (a === 'export') exportBackup();
    else if (a === 'import') $('import-file').click();
    else if (a === 'newrun') screenAction('newrun');
    else if (a === 'history') openInfo({ mode: 'history', view: 'games', filter: 'all' });
  }

  // ---------- backup files ----------
  function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
  }
  // Backups carry the game history too.
  function exportBackup() {
    if (state) {
      if (!passive) { if (state.phase === 'running') E.syncClock(state, Date.now()); updateHistory(Date.now(), true); updateRecord(Date.now()); persistHistory(); persistRecord(); }
      download(SV.backupFileName(state, run), SV.stringify(SV.makeSave(state, run, uiView(), undefined, history, record)));
    } else if (saved && saved.parsed.ok) {
      const L = SV.loadEnvelope(saved.parsed.envelope, 0);
      reloadHistory();
      const env = JSON.parse(saved.text);
      env.history = H.section(history);
      reloadRecord();
      env.record = REC.section(record);
      download(SV.backupFileName(L.state, L.run), JSON.stringify(env));
    }
  }
  $('import-file').addEventListener('change', function () {
    const input = this, file = input.files && input.files[0];
    input.value = ''; // the same file can be chosen again
    if (!file) return;
    file.text().then(function (text) {
      const p = SV.parseSave(text);
      if (!p.ok) { importFailed(file.name, p.reason); return; }
      const replacing = state ? !passive : saved && saved.parsed.ok;
      if (replacing || (saved && !saved.parsed.ok)) setScreen({ mode: 'confirm-import', env: p.envelope, hist: p.history, rec: p.record, file: file.name, back: screen });
      else importRun(p.envelope, p.history, p.record);
    }, function (e) { importFailed(file.name, 'The file could not be read (' + (e && e.message) + ').'); });
  });
  function importFailed(name, reason) {
    const text = 'Import failed for ' + name + ': ' + reason + ' Your current run was not changed.';
    const at = screen && screen.mode === 'confirm-import' ? screen.back || { mode: 'start' } : screen;
    if (at && (at.mode === 'start' || (at.mode === 'menu' && startUnder()))) setScreen(Object.assign({}, at, { error: text }));
    else showSaveNotice('import', text);
  }

  // ---------- start screen, New Project, confirmations, tab conflicts ----------
  let screen = null, screenRev = 0;
  let saved = null; // { text, parsed } of the save found in storage
  function setScreen(sc) { screen = sc; screenRev++; render(); }
  function readSaved() {
    const text = store.readRun();
    saved = text ? { text: text, parsed: SV.parseSave(text) } : null;
    return saved;
  }
  function savedSummary() { return saved && saved.parsed.ok ? SV.summarize(saved.parsed.envelope) : null; }
  function ago(ms) {
    const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    return s < 90 ? s + ' s ago' : s < 5400 ? Math.round(s / 60) + ' min ago' : Math.round(s / 3600) + ' h ago';
  }
  function ownerText(owner) { return owner ? 'This run is open in another tab, which is in control.' : ''; }
  // While the start screen is up, watch the lock: another tab counts as open only if its lock is seen being refreshed
  // (it refreshes every second and answers a ping at once). A lock left by a page that died or a browser that quit
  // without unloading stays still, so it is ignored instead of showing a false warning.
  let ownerWatch = null;
  function watchOwner() {
    if (ownerWatch || !store.isAvailable()) return;
    const w = ownerWatch = { at: undefined, changedAt: 0, live: false, owner: null };
    const read = function () {
      if (state) { clearInterval(w.timer); ownerWatch = null; return; }
      const o = store.otherOwner();
      const at = o ? o.at : null;
      if (w.at !== undefined && o && at !== w.at) w.changedAt = Date.now();
      w.at = at;
      const live = !!o && Date.now() - w.changedAt < 3000;
      w.owner = live ? o : null;
      if (live !== w.live) { w.live = live; if (startUnder()) renderOverlay(); } // the start screen's warning (17.1: even under a popup)
    };
    read();
    store.ping();
    w.timer = setInterval(read, 500);
  }
  function summaryHtml(sum) {
    return '<div class="save-box"><p><b>' + esc(sum.label) + '</b></p><p>Seed <b>' + sum.seed + '</b> (' + esc(seedSourceText(sum.seedSource)) + ') &middot; ' +
      fmt(sum.rawPassings) + ' raw passings so far &middot; bonus bank ' + fmt(sum.bonusBank) + ' &middot; saved ' + esc(new Date(sum.savedAt).toLocaleString()) + ' &middot; started in Build ' + esc(sum.build) + '</p>' +
      (sum.custom ? '<p class="meta">Custom settings: ' + esc(PM.stats.optionsText(sum.customOptions)) + '</p>' : '') + '</div>';
  }
  // New Project, confirmations, the other-tab notice, stats, history and the Menu: frame specs for popupHtml(). (The start
  // screen is its own layer since 17.1: see "the start screen" below.)
  function screenPopup(sc) {
    const err = sc.error ? '<p class="form-error" role="alert">' + esc(sc.error) + '</p>' : '';
    const back = sc.back ? 'Back' : 'Close';
    if (sc.mode === 'newrun') {
      return { id: 'newrun', label: 'New Project', title: 'New Project',
        body: '<form class="seed-form" id="seed-form" data-newrun novalidate>' +
          '<label for="seed-input">Seed (optional)<input id="seed-input" data-test="seed-input" name="seed" inputmode="numeric" autocomplete="off" spellcheck="false" data-autofocus value="' +
          esc(sc.value || '') + '"' + (sc.error ? ' aria-invalid="true" aria-describedby="seed-error"' : '') + '></label>' +
          (sc.error ? '<p class="form-error" id="seed-error" role="alert">' + esc(sc.error) + '</p>' : '') +
          '<p class="meta">Leave blank for a random seed. A whole number from 0 to ' + SV.SEED_MAX.toLocaleString() + '. The same seed and the same choices replay the same run.</p>' +
          (url.custom.length ? '<p class="meta">Address-bar test options apply to this run (' + esc(url.custom.join(', ')) + '), so it is recorded as using custom settings.</p>' : '') + '</form>',
        secondary: [secBtn('data-test="dialog-back" data-sv="back" data-esc', 'Back')],
        primary: '<button type="submit" form="seed-form" class="pf-primary" data-test="newrun-submit" data-test-primary>Next: its length</button>' };
    }
    if (sc.mode === 'lengths') {
      return { id: 'lengths', label: 'New Project · 1 of 2', title: 'How long is this Project?', counter: counter('Seed', sc.seed === null ? 'RANDOM' : String(sc.seed)),
        body: '<p class="pf-intro">The tech tree and your bonus carry over from year to year until the Project ends.</p>' +
          choicesHtml('Project length', PJ.LENGTHS.map(lengthCard).join(''), 'face-grid offers wide len-grid', true, ' style="--n:4;--cap:232px"'),
        secondary: [secBtn('data-test="dialog-back" data-sv="back" data-esc', 'Back')],
        primary: confirmBtn('length-choose', 'Select a length') };
    }
    if (sc.mode === 'pms') {
      const open = PMS.LIST.filter(function (p) { return REC.unlock(record, p.id).open; }).length;
      return { id: 'pms', label: 'New Project · 2 of 2', title: 'Who\'s running it?', counter: counter('Unlocked', open + ' / ' + PMS.LIST.length),
        body: '<div class="pm-pick">' + choicesHtml('PM', PM_ORDER.map(pmTile).join(''), 'pm-grid', true) + '<div class="pm-side" data-pm-card="" aria-live="polite"></div></div>',
        secondary: [secBtn('data-test="dialog-back" data-sv="back" data-esc', 'Back')],
        primary: confirmBtn('pm-choose', 'Select a PM') };
    }
    if (sc.mode === 'pm') {
      return { id: 'pm', label: esc(PJ.runLabel(run)) + ' · Year ' + state.year, title: 'Your PM', body: '<div class="pm-side alone">' + pmCard(state.pm.id, { live: true }) + '</div>',
        primary: primaryBtn('data-test="dialog-close" data-sv="close" data-esc', 'Close') };
    }
    if (sc.mode === 'confirm-new' || sc.mode === 'confirm-import') {
      const cur = state && !passive ? { label: SV.phaseLabel(state), seed: run.seed } : savedSummary();
      const what = cur ? '<b>' + esc(cur.label) + '</b> (seed ' + cur.seed + ')' : 'the unreadable saved run';
      const body = sc.mode === 'confirm-new'
        ? '<p>Starting a new <b>' + esc(PJ.label(sc.length)) + '</b> with ' + (sc.pm === 'random' ? 'a random PM' : sc.pm ? '<b>' + esc(PMS.nameOf(sc.pm)) + '</b>' : 'no PM') + ' and ' + (sc.seed === null ? 'a random seed' : 'seed <b>' + sc.seed + '</b>') + ' replaces ' + what + '. This cannot be undone unless you export a backup first.</p>'
        : '<p>' + esc(sc.file) + ' contains:</p>' + summaryHtml(SV.summarize(sc.env)) + '<p>Loading it replaces ' + what + '. Export a backup first if you want to keep it.</p>' +
          (!state && ownerWatch && ownerWatch.owner ? '<p class="warn-line">' + esc(ownerText(true)) + ' Loading here takes control; the other tab stops and stops saving.</p>' : '');
      return { id: sc.mode, label: 'Confirm', title: sc.mode === 'confirm-new' ? 'Replace your run?' : 'Load this backup?', body: err + body,
        secondary: [secBtn('data-test="confirm-cancel" data-sv="back" data-autofocus data-esc', 'Cancel')],
        tools: [cur ? secBtn('data-test="confirm-export" data-sv="export"', 'Export backup first') : ''],
        primary: primaryBtn('data-test="confirm-replace" data-sv="' + sc.mode + '"', sc.mode === 'confirm-new' ? 'Replace and start' : 'Replace and load backup') };
    }
    if (sc.mode === 'confirm-clear') {
      const keep = currentGameId();
      const n = history.filter(function (e) { return e.id !== keep; }).length;
      return { id: 'confirm-clear', label: 'Confirm', title: 'Clear game history?',
        body: err + '<p>This removes ' + n + ' past game' + (n === 1 ? '' : 's') + ' and their stats and records from this browser. ' +
          (keep ? 'The current game\'s entry is kept.' : '') + ' It cannot be undone; Export backup first if you want to keep them.</p>',
        secondary: [secBtn('data-test="confirm-cancel" data-sv="back" data-autofocus data-esc', 'Cancel')],
        primary: primaryBtn('data-test="confirm-clear" data-sv="confirm-clear"', 'Clear history') };
    }
    if (sc.mode === 'passive') {
      return { id: 'passive', label: 'Another tab is in control', title: 'This run is open in another tab',
        body: err + '<p>Another tab took control of this run' + (sc.owner ? ' (' + ago(sc.owner.at) + ')' : '') + '. That tab is the one in control: it keeps playing and saving.</p>' +
          '<p>This tab has stopped and no longer saves, so it cannot overwrite that tab\'s progress.</p>' +
          '<p class="meta">Taking control loads the latest save in this tab and stops the other one.</p>',
        primary: primaryBtn('data-test="take-control" data-sv="take-control" data-autofocus', 'Take control here') };
    }
    if (sc.mode === 'tree') return treePopup(sc);
    if (sc.mode === 'tree-abilities') return abilityPicker(sc);
    if (sc.mode === 'stats') return statsPopup(sc, back);
    if (sc.mode === 'history') return historyPopup(sc, back);
    if (sc.mode === 'achievements') return achPopup(sc, back);
    if (sc.mode === 'ach-old') return achOldPopup(sc);
    if (sc.mode === 'menu') return menuPopup(sc);
    return { id: 'none', label: '', title: '', body: '' };
  }
  // One length as a card: the perk cards' own parts (cardFace), its years on the milestone line, its best result at the foot.
  function lengthCard(l) {
    const mark = l.years ? String(l.years) : '∞', best = REC.best(record, l.years), who = best.pm === undefined ? '' : '· ' + PMS.nameOf(best.pm);
    return '<button type="button" class="pcard len-card r-' + l.tier + '" role="radio" aria-checked="false" tabindex="-1" data-test="length-pick" data-choice="' + l.years + '" data-action="Choose ' + esc(l.name) + '" style="--tilt:' + l.tilt + 'deg"' +
      ' aria-label="' + esc(l.name + '. ' + l.level + '. ' + l.text + ' Best result: ' + best.text + (who && ' ' + who) + '.') + '">' + SH.cardFrame('length:' + l.years) +
      '<span class="pc-top"><span class="ix"><span class="ix-l">' + mark + '</span></span><span class="pc-stage label">' + esc(l.level) + '</span></span>' +
      '<span class="pc-win">' + PJ.route(l.years, { r: l.years === 5 ? 11 : 13 }) + '</span>' +
      '<span class="pc-mid"><span class="pc-name">' + esc(l.name) + '</span><span class="pc-eff">' + esc(l.text) + '</span></span>' +
      '<span class="pc-ft"><span class="label">Best</span><span class="fv"><span data-test="length-best">' + esc(best.text) + '</span>' + (who ? ' <span class="len-pm" data-test="length-best-pm">' + esc(who) + '</span>' : '') + '</span><span class="ix-l ix2" aria-hidden="true">' + mark + '</span></span>' +
      '<span class="selt" data-test="selected-tab" aria-hidden="true">Selected</span></button>';
  }
  // ---------- choosing a PM, and a PM's card (26.0) ----------
  const PM_ORDER = ['none'].concat(PMS.LIST.map(function (p) { return p.id; }), 'random');
  const pmTitle = function (id) { return id === 'random' ? 'Random' : PMS.nameOf(id); };
  // Why a PM can't be chosen: 'locked', or null.
  function pmShut(id) { return !PMS.get(id) || REC.unlock(record, id).open ? null : 'locked'; }
  function pmTile(id) {
    const shut = pmShut(id), p = PMS.get(id);
    const action = shut ? 'Not unlocked yet' : id === 'none' ? 'Start with no PM' : id === 'random' ? 'Start with a random PM' : 'Start with ' + p.first;
    return '<button type="button" class="pm-tile' + (shut === 'locked' ? ' is-locked' : '') + '" role="radio" aria-checked="false" tabindex="-1" data-test="pm-pick" data-choice="' + id + '" data-action="' + action + '"' + (shut ? ' data-shut="' + shut + '"' : '') +
      ' aria-label="' + esc((p ? p.name : pmTitle(id) === 'Random' ? 'Random PM' : 'No PM') + (shut ? ', not unlocked yet' : '')) + '">' +
      (shut === 'locked' ? '' : SH.cardFrame('pm:' + id, { mini: true })) + PA.portrait(id, 'calm', shut === 'locked') + '<b>' + esc(pmTitle(id)) + '</b></button>';
  }
  // One PM as a card: portrait, name, signature card, favorite ability, downside; a locked one: how to unlock it, and the best so
  // far. o: live (this Project's PM, with the card's tier now), result (a year's end: only the portrait, the name and its stamp:
  // { mood, stamp, gold }).
  function pmCard(id, o) {
    o = o || {};
    const p = PMS.get(id), u = p && p.unlock ? REC.unlock(record, id) : null, shut = pmShut(id), res = o.result;
    const row = function (label, html, hook, cls) { return '<div data-test="' + hook + '"' + (cls ? ' class="' + cls + '"' : '') + '><dt class="label">' + label + '</dt><dd>' + html + '</dd></div>'; };
    let rows = '';
    if (!p) rows = '<div><dd>' + (id === 'random' ? 'One of the PMs you can play, picked when the Project starts.' : 'No signature card and no favorite ability. Just you and the robots.') + '</dd></div>';
    else {
      const best = u && !u.open ? Math.min(u.best, u.target) : 0;
      if (shut === 'locked') rows += row('To unlock', '<b>' + esc(p.unlock.text) + '</b><span class="pm-bar" aria-hidden="true"><i style="width:' + (100 * best / u.target).toFixed(1) + '%"></i></span><span class="label" data-test="pm-best">Best so far ' + fmt(best) + ' / ' + fmt(u.target) + '</span>', 'pm-unlock');
      const tier = o.live ? state.pm.tier : 'C', now = o.live ? E.signatureCounter(state, id) : null;
      rows += row('Signature card', '<b>' + esc(p.sign.name) + '.</b> ' + esc(PMS.signText(id, tier)) +
        '<span class="pm-tiers label" data-test="pm-tiers">' + Object.keys(PMS.BALANCE[id].tiers).map(function (t) { return '<span' + (o.live && t === tier ? ' class="on"' : '') + '>' + t + ' ' + PMS.tierText(id, t) + '</span>'; }).join('') + '</span>' +
        (now && PMS.inHand(state) ? '<span class="pm-now" data-test="pm-now">' + esc(now) + '</span>' : '') +
        (o.live && !PMS.inHand(state) ? '<span class="pm-gone" data-test="pm-gone">Replaced: it does nothing until next year, when it returns at tier ' + tier + '.</span>' : ''), 'pm-signature');
      rows += row('Favorite ability', favoriteHtml(id, !!o.live), 'pm-ability');
      rows += row('Downside', p.down ? esc(p.down) : 'None', 'pm-downside', p.down ? 'down' : 'no-down');
    }
    const name = p ? p.name : id === 'random' ? 'Random PM' : 'No PM', role = p ? p.role : id === 'random' ? 'Surprise me' : 'Just you and the robots';
    return '<section class="pm-card' + (shut === 'locked' ? ' is-locked' : '') + (allStars(id) ? ' master' : '') + (res ? ' result' + (res.gold ? ' gold' : '') : '') + '" data-test="' + (res ? 'year-pm' : 'pm-card') + '" data-pm="' + id + '">' + SH.cardFrame('pm-card:' + id, { mini: true }) +
      '<span class="pm-role label">' + esc(role) + '</span>' + (res ? '<div class="pm-pic">' + PA.portrait(id, res.mood) + '<span class="pm-stamp ' + (res.mood === 'win' ? 'good' : 'bad') + '" data-test="year-stamp">' + res.stamp + '</span></div>' : PA.portrait(id, 'calm', shut === 'locked')) + '<h3 class="pm-name">' + esc(name) + '</h3>' + starsHtml(id) +
      (res ? '' : '<dl>' + rows + '</dl>') + '</section>';
  }
  // ---------- achievements (27.0; achievements.js) ----------
  const pmStars = function (id) { return ACH.stars(record, id); };
  const allStars = function (id) { return !!PMS.get(id) && pmStars(id).every(Boolean); };
  function starsHtml(id) {
    if (!PMS.get(id)) return '';
    const s = pmStars(id), n = s.filter(Boolean).length;
    return '<span class="pm-stars" data-test="pm-stars" data-stars="' + n + '" role="img" aria-label="' + n + ' of 3 achievements earned">' + s.map(achStar).join('') + '</span>';
  }
  const dayText = function (iso) { return new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' }); };
  function achRow(a, facts) {
    const x = ACH.progress(record, a.id, facts), done = !!x.earned;
    return '<li class="ach' + (done ? ' done' : '') + '" data-test="ach" data-ach="' + a.id + '">' + (a.unlocks ? PA.portrait(a.unlocks, done ? 'win' : 'calm', !done) : achStar(done)) +
      '<div><h3>' + esc(a.name) + '</h3><p>' + esc(a.how) + (a.unlocks ? ' <b class="ach-un">Unlocks ' + esc(PMS.get(a.unlocks).first) + '.</b>' : '') + '</p>' +
      (!done && x.known && a.target > 1 ? '<span class="pm-bar" aria-hidden="true"><i style="width:' + Math.min(100, 100 * x.value / a.target).toFixed(1) + '%"></i></span>' : '') +
      '<span class="ach-at" data-test="ach-progress">' + (done ? 'Earned ' + esc(dayText(x.earned)) : x.text ? esc(x.text) : 'Not earned yet') + '</span></div></li>';
  }
  const achList = function (list, facts, label) { return '<ul class="achs" aria-label="' + esc(label) + '">' + list.map(function (a) { return achRow(a, facts); }).join('') + '</ul>'; };
  // The PM tab: No PM, the ten and All; beside them the chosen one's achievements and records.
  const ACH_WHO = ['none'].concat(PMS.IDS, 'all');
  const whoTitle = function (id) { return id === 'all' ? 'All' : pmTitle(id); };
  function achTile(id, on) {
    const shut = pmShut(id) === 'locked', p = PMS.get(id), n = p ? pmStars(id).filter(Boolean).length : 0;
    return '<button type="button" class="pm-tile' + (shut ? ' is-locked' : '') + (allStars(id) ? ' master' : '') + '" role="radio" aria-checked="' + on + '" tabindex="' + (on ? 0 : -1) + '" data-test="ach-pm" data-sv="ach-pm" data-arg="' + id + '"' +
      ' aria-label="' + esc((p ? p.name : id === 'all' ? 'All together' : 'No PM') + (shut ? ', not unlocked yet' : '') + (p ? ', ' + n + ' of 3 achievements' : '')) + '">' + (shut ? '' : SH.cardFrame('ach:' + id, { mini: true })) +
      (p ? '<span class="ach-pips" aria-hidden="true">' + pmStars(id).map(achStar).join('') + '</span>' : '') + (id === 'all' ? '<span class="pmw ach-all">' + achStar(true) + '</span>' : PA.portrait(id, 'calm', shut)) + '<b>' + esc(whoTitle(id)) + '</b></button>';
  }
  function achFile(id, facts) {
    const p = PMS.get(id), shut = pmShut(id) === 'locked', rows = ACH.records(record, id), u = shut ? REC.unlock(record, id) : null;
    const num = function (v) { return v === REC.NOT_TRACKED ? 'Not tracked' : fmt(v); };
    return '<section class="ach-file" data-test="ach-file" data-pm="' + id + '" aria-label="' + esc(p ? p.name : whoTitle(id)) + '"><div class="ach-who' + (allStars(id) ? ' master' : '') + '">' + (id === 'all' ? '' : PA.portrait(id, allStars(id) ? 'win' : 'calm', shut)) +
      '<div><h3>' + esc(p ? p.name : id === 'all' ? 'All together' : 'No PM') + '</h3><span class="label">' + esc(p ? p.role : id === 'all' ? 'Every PM and No PM' : 'Just you and the robots') + '</span>' + starsHtml(id) + '</div></div>' +
      (shut ? '<p class="ach-lock" data-test="ach-unlock"><b>To unlock:</b> ' + esc(p.unlock.text) + ' <span class="label">Best so far ' + fmt(Math.min(u.best, u.target)) + ' of ' + fmt(u.target) + '</span></p>' : '') +
      (p ? achList(ACH.mine(id), facts, p.first + '\'s achievements') : '') +
      (rows.length ? '<h4 class="label">Records</h4><table class="st-table" data-test="ach-records"><tbody>' + rows.map(function (r) {
        return '<tr data-record="' + r.key + '"><th scope="row">' + esc(r.label) + '</th><td>' + num(r.value) + (r.of !== null && r.of !== REC.NOT_TRACKED && r.value !== REC.NOT_TRACKED ? ' of ' + fmt(r.of) : '') +
          (r.skipped && r.value !== REC.NOT_TRACKED ? '<small>' + r.skipped + (r.skipped === 1 ? ' year' : ' years') + ' not tracked</small>' : '') + '</td></tr>';
      }).join('') + '</tbody></table><p class="meta">From years that ended, passed or missed. Achievements also count what you did in years you left.</p>'
        : '<p class="meta" data-test="ach-none">No records yet. They start when a first year has ended' + (p ? ' with ' + esc(p.first) : id === 'none' ? ' with no PM' : '') + '.</p>') + '</section>';
  }
  function achPopup(sc, back) {
    const facts = ACH.facts(record), tab = ACH.TABS.find(function (t) { return t[0] === sc.tab; }) || ACH.TABS[0], list = ACH.LIST.filter(function (a) { return a.tab === tab[0]; });
    return { id: 'achievements', label: 'All Projects', title: 'Achievements', counter: counter('Earned', ACH.earned(record).length + ' / ' + ACH.LIST.length), fill: true,
      body: tabsHtml('Achievements', ACH.TABS, tab[0], 'ach-tab', 'ach-tab-', 'atab-', 'ach-panel') +
        '<div role="tabpanel" id="ach-panel" data-test="ach-panel" class="tab-panel" tabindex="0" aria-labelledby="atab-' + tab[0] + '">' + (tab[0] === 'pms'
          ? '<div class="ach-pms"><div class="pm-grid ach-grid" role="radiogroup" aria-label="Whose achievements and records">' + ACH_WHO.map(function (id) { return achTile(id, id === sc.who); }).join('') + '</div>' + achFile(sc.who, facts) + '</div>'
          : achList(list, facts, tab[1])) + '</div>',
      primary: primaryBtn('data-test="dialog-close" data-sv="close" data-esc', back) };
  }
  function openAchievements() {
    if (!state) reloadRecord(); else updateRecord(Date.now());
    openInfo({ mode: 'achievements', tab: 'pms', who: run && run.pm || 'none' });
  }
  // Another PM in the grid: only the tiles' marks and the file change, so the focus and the scrolling stay.
  function pickAch(id) {
    screen.who = id;
    const dlg = $('dialog'), file = dlg.querySelector('.ach-file');
    dlg.querySelectorAll('.ach-grid [role="radio"]').forEach(function (b) { const on = b.dataset.arg === id; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; if (on) b.focus({ preventScroll: true }); });
    file.outerHTML = achFile(id, ACH.facts(record));
    if (isPhone()) dlg.querySelector('.ach-who').scrollIntoView({ block: 'nearest' });
    syncBars();
  }
  $('dialog').addEventListener('keydown', function (ev) {
    const b = ev.target.closest && ev.target.closest('.ach-grid [role="radio"]');
    if (!b) return;
    const i = ACH_WHO.indexOf(b.dataset.arg), step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key], n = ACH_WHO.length;
    if (!step && ev.key !== 'Home' && ev.key !== 'End') return;
    ev.preventDefault();
    pickAch(ev.key === 'Home' ? ACH_WHO[0] : ev.key === 'End' ? ACH_WHO[n - 1] : ACH_WHO[(i + step + n) % n]);
  });
  // ---------- the one message about what an older record, a saved game or a backup had already earned ----------
  function achOldPopup(sc) {
    const n = sc.ids.length, pms = sc.pms.map(function (id) { return PMS.get(id).first; }), many = n === 1 ? '1 achievement' : n + ' achievements';
    return { id: 'ach-old', label: 'Achievements', title: 'You had already earned ' + many, counter: counter('Earned', ACH.earned(record).length + ' / ' + ACH.LIST.length),
      body: '<div class="ach-old">' + achStar(true) + '<div><p data-test="ach-old-text">Your permanent record proves ' + (n === 1 ? 'it' : 'them') + '. ' + (n === 1 ? 'It has' : 'Each has') + ' the day it was earned, as far as the record knows it.</p>' +
        (pms.length ? '<p data-test="ach-old-pms"><b>New ' + (pms.length === 1 ? 'PM' : 'PMs') + ' unlocked: ' + esc(pms.join(', ')) + '.</b></p>' : '') + '</div></div>',
      secondary: [secBtn('data-test="ach-old-close" data-sv="ach-old-close" data-esc', 'Close')], primary: primaryBtn('data-test="ach-old-open" data-sv="ach-old-open"', 'See your achievements') };
  }
  // Shown over the start screen once it is drawn, or over a game just loaded. Said once it is closed.
  function sayOld() {
    const ids = ACH.waiting(record);
    if (!ids.length || passive || (screen && screen.mode !== 'start') || (ownerWatch && ownerWatch.live)) return;
    openInfo({ mode: 'ach-old', ids: ids, pms: ids.map(function (id) { return ACH.get(id).unlocks; }).filter(function (pm) { return pm && record.pms && record.pms[pm] && !record.pms[pm].told; }) });
  }
  function oldSaid(open) {
    setRecord(ACH.told(record, screen.ids, 'message'));
    // Only the tab in control writes: on the start screen this one takes the lock for a moment, as clearHistory does.
    if (state) persistRecord();
    else if (store.isAvailable() && !(ownerWatch && ownerWatch.live)) { store.claim(); persistRecord(); store.release(); }
    if (!open) { closeScreen(); return; }
    setScreen({ mode: 'achievements', tab: 'pms', who: run && run.pm || 'none', back: screen.back });
  }
  // ---------- the favorite ability (26.1): on the card, and on its board of the tech tree ----------
  // Its triangle as it stands in the tree, in its milestone's colour: filled once owned.
  function favoriteMark(stage, own) { return '<svg class="fav-tri ms-' + stage + (own ? ' own' : '') + '" viewBox="0 0 28 28" aria-hidden="true"><path d="M5 3 L25 14 L5 25 Z"/></svg>'; }
  // What it takes to own it: every unlock on the way that isn't owned yet, in this game, or (no state) in a new Project with this PM.
  const freshGame = {};
  function favoriteWay(id, a, s) {
    s = s || (freshGame[id] = freshGame[id] || E.newRun(PM.config, { seed: 1, pm: id }));
    let before = 0, price = 0;
    for (let n = a.node; n; n = TR.node(n).needs) if (!TR.owned(s, n)) { price += TR.cost(s, n); if (n !== a.node) before++; }
    return fmt(price) + ' bonus' + (before ? ' in all, with the ' + (before === 1 ? 'unlock' : before + ' unlocks') + ' before it' : '');
  }
  function favoriteHtml(id, live) {
    const all = PMS.get(id).fav.ability === 'all', a = all ? null : AB.get(PMS.get(id).fav.ability), own = function (x) { return live && TR.owned(state, x.node); };
    const have = AB.LIST.filter(function (x) { return (all || x === a) && own(x); }).length;
    const head = '<span class="fav-h">' + (a ? favoriteMark(a.stage, have) : TR.STAGES.map(function (st) { return favoriteMark(st, true); }).join('')) + '<b>' + esc(a ? a.name : 'Every ability') + '</b></span><span class="fav-does">' + esc(AB.favorite(id)) + '</span>';
    if (!live) return head + '<span class="fav-where" data-test="fav-where">' + (a ? 'Get it in the tech tree: <b>' + esc(a.triangle) + '</b> in ' + esc(TR.STAGE_NAMES[a.stage]) + '. ' + favoriteWay(id, a) + '.' : 'All ' + AB.LIST.length + ' are in the tech tree, ' + AB.LIST.length / TR.STAGES.length + ' in each milestone.') + '</span>';
    return head + (a ? '<span class="fav-where" data-test="fav-where"><b>' + esc(a.triangle) + '</b> in ' + esc(TR.STAGE_NAMES[a.stage]) + '.</span>' : '') + '<span class="fav-row"><span class="fav-own' + (have ? ' yes' : '') + '" data-test="fav-own">' + (a ? have ? 'You own it' : 'Not owned yet: ' + favoriteWay(id, a, state) : 'You own ' + have + ' of ' + AB.LIST.length) + '</span>' +
      '<button type="button" class="ghost fav-go" data-test="fav-open" data-sv="tree-favorite" data-arg="' + (a ? a.node : '') + '">' + (a && !have ? 'Get it in the tech tree' : 'Show in the tech tree') + '</button></span>';
  }
  const favoriteHere = function (n) { return !!state && !!state.pm && n.effect.type === 'ability' && PMS.favors(state.pm.id, n.effect.id); };
  function favoriteMarks(stage, kind, sel) {
    const list = TR.nodes(stage).filter(favoriteHere), at = TR.favoriteMarks(stage, kind, list.map(function (n) { return n.id; })), f = function (v) { return v.toFixed(2); };
    return list.map(function (n) {
      const m = at[n.id], c = m.face;
      return '<g class="tt-fav" data-test="tree-favorite" data-fav="' + n.id + '" data-tree-node="' + n.id + '" aria-hidden="true"><path class="fav-cloud' + (n.id === sel ? ' on' : '') + (ttAffordable(n.id) ? ' can' : '') + '" d="' + m.cloud + '"/>' +
        (c ? '<path class="fav-line" d="M' + m.line.map(function (p) { return f(p[0]) + ' ' + f(p[1]); }).join(' L') + '"/><foreignObject x="' + f(c.x - c.r) + '" y="' + f(c.y - c.r) + '" width="' + 2 * c.r + '" height="' + 2 * c.r + '"><div xmlns="http://www.w3.org/1999/xhtml" class="fav-face">' + PA.portrait(state.pm.id, 'calm') + '</div></foreignObject>' : '') + '</g>';
    }).join('');
  }
  // Every PM's card gets the height of the tallest one, at this width and with these fonts, so nothing moves when another is picked.
  function evenCards() {
    const box = document.querySelector('#dialog .pm-pick [data-pm-card]'), w = box ? box.offsetWidth : 0, key = w + (isPhone() ? ' phone ' : ' ') + document.fonts.status;
    if (!w || box.dataset.even === key) return;
    const copy = document.createElement('div');
    copy.className = 'pm-side pm-measure'; copy.setAttribute('aria-hidden', 'true'); copy.style.width = w + 'px';
    copy.innerHTML = PM_ORDER.map(function (id) { return pmCard(id); }).join('');
    copy.querySelectorAll('[data-test]').forEach(function (el) { el.removeAttribute('data-test'); });
    box.parentNode.appendChild(copy);
    const h = Math.max.apply(null, Array.from(copy.children, function (c) { return c.offsetHeight + 2 * parseFloat(getComputedStyle(c).marginTop); }));
    copy.remove();
    box.style.minHeight = Math.ceil(h) + 'px'; box.dataset.even = key;
  }
  window.addEventListener('resize', evenCards);
  document.fonts.ready.then(evenCards); document.fonts.addEventListener('loadingdone', evenCards);
  // The PMs unlocked and the achievements earned since the last report: said once, in one week report or one year's result (`where`).
  // An achievement that unlocks a PM is said with the PM.
  function pmNews(where) {
    if (run.custom || passive) return '';
    updateRecord(Date.now()); // what this week or year has just reached
    // A PM that waits for the one message about an older record (sayOld) is said there, not here.
    const wait = ACH.waiting(record).map(function (id) { return ACH.get(id).unlocks; });
    const ids = REC.news(record, where).filter(function (pm) { return wait.indexOf(pm) < 0; }), ach = ACH.news(record, where), by = function (pm) { return ach.find(function (id) { return ACH.get(id).unlocks === pm; }); };
    const rest = ach.filter(function (id) { return ids.indexOf(ACH.get(id).unlocks) < 0; });
    setRecord(ACH.told(wait.length ? record : REC.told(record, where), ach, where));
    return ids.map(function (id) {
      const p = PMS.get(id), a = by(id);
      return '<div class="pm-news" data-test="pm-news" data-pm="' + id + '">' + PA.portrait(id, 'win') + '<p><b>New PM: ' + esc(p.first) + '.</b> ' + (a ? 'Achievement earned: <b>' + esc(ACH.get(a).name) + '.</b> ' : '') + esc(p.unlock.text) + '</p></div>';
    }).join('') + (rest.length ? '<div class="pm-news ach-news" data-test="ach-news">' + achStar(true) + '<div><p><b>' + (rest.length === 1 ? 'Achievement earned' : rest.length + ' achievements earned') + '</b></p>' +
      rest.map(function (id) { return '<p data-ach="' + id + '"><b>' + esc(ACH.fullName(id)) + '.</b> ' + esc(ACH.get(id).how) + '</p>'; }).join('') + '</div></div>' : '');
  }
  // Tabs at the top of the body (role tablist; arrows, Home and End move), then one panel that scrolls by itself.
  function tabsHtml(label, list, current, sv, hookPrefix, idPrefix, panelId, disabled) {
    return '<div role="tablist" class="tabs" aria-label="' + esc(label) + '">' + list.map(function (t) {
      const on = t[0] === current, off = !!(disabled && disabled.indexOf(t[0]) >= 0);
      return '<button role="tab" id="' + idPrefix + t[0] + '" data-test="' + (typeof hookPrefix === 'function' ? hookPrefix(t[0]) : hookPrefix + t[0]) + '" aria-selected="' + on + '" aria-controls="' + panelId +
        '" tabindex="' + (on ? 0 : -1) + '" data-sv="' + sv + '" data-arg="' + t[0] + '"' + (off ? ' disabled' : '') + (on ? ' data-autofocus' : '') + '>' + esc(t[1]) + '</button>';
    }).join('') + '</div>';
  }
  // Starting over discards progress only once the opening perk has been picked; a run still at the opening pick has none.
  function wouldDiscard() {
    if (state && !passive) return state.phase !== 'opening';
    if (!saved) return false;
    const sum = savedSummary();
    return !sum || sum.phase !== 'opening';
  }
  // New Project (25.0): the seed is known (null: random); the length cards come next. length: selected already, or null.
  let picked = {}; // the length and the PM selected for a Project that has not begun: kept however far the player goes back
  function openLengths(seed, source, back) {
    if (!state) reloadRecord();
    setScreen({ mode: 'lengths', seed: seed, source: source, length: picked.length === undefined ? null : picked.length, pm: picked.pm, back: back });
  }
  // The second step (26.0). pm: 'none', a PM's id or 'random'; Dana to begin with, as nobody was chosen yet. The length cards keep it.
  function chooseLength(length) { screen.length = length; openPms(screen); }
  function openPms(cards) { setScreen({ mode: 'pms', seed: cards.seed, source: cards.source, length: cards.length, pm: cards.pm || 'dana', back: cards }); }
  function choosePm(id) { if (id !== null && !pmShut(id)) startOver(screen.seed, screen.source, screen.length, id === 'none' ? null : id, screen); }
  // The last step: ask before a run is replaced (Cancel goes back to `back`), else start.
  function startOver(seed, source, length, pm, back) {
    if (wouldDiscard()) setScreen({ mode: 'confirm-new', seed: seed, source: source, length: length, pm: pm, back: back });
    else beginNewRun(seed, source, length, pm);
  }
  // Back from the Year 1 opening pick to the choice of a PM, with the seed, the length and the PM kept. The run never began: it leaves the
  // save and the history. Behind the cards is the screen the player came from, or the start screen if that was the replaced run.
  function openingBack() {
    if (!state || passive || state.phase !== 'opening' || (state.year || 1) > 1) return;
    const was = run;
    reloadHistory();
    history = H.remove(history, was.id); historyDirty = true;
    persistHistory(); persistRecord();
    if (passive) return;
    store.removeRun();
    state = null; run = null; window.idlePMState = null; infoPause = null; infoOpener = null;
    lastSaveKey = null; lastHistoryKey = null; saveStatus = { ok: null, at: 0, error: null };
    store.release();
    const from = cameFrom || { mode: 'start', owner: null, error: null, value: '', back: null };
    screen = null;
    readSaved(); drawBackdrop(); watchOwner();
    picked = { length: was.length, pm: was.pm || 'none' };
    openPms({ mode: 'lengths', seed: was.seed, source: was.seedSource, length: was.length, pm: picked.pm, back: from });
  }
  function screenAction(a, btn) {
    const arg = btn && btn.dataset.arg;
    if (a.indexOf('tree') === 0 && treeAction(a, btn)) return;
    if (a.indexOf('ab-') === 0 && abilityAction(a, btn)) return;
    if (a === 'stats-tab') { setScreen(Object.assign({}, screen, { tab: arg })); return; }
    if (a === 'history-view') { setScreen(Object.assign({}, screen, { view: arg })); return; }
    if (a === 'history-filter') { setScreen(Object.assign({}, screen, { filter: arg })); return; }
    if (a === 'menu-tab') { setScreen(Object.assign({}, screen, { tab: arg, error: null })); return; }
    if (a === 'history') { openInfo({ mode: 'history', view: 'games', filter: 'all' }); return; }
    if (a === 'achievements') { openAchievements(); return; }
    if (a === 'ach-tab') { setScreen(Object.assign({}, screen, { tab: arg })); return; }
    if (a === 'ach-pm') { pickAch(arg); return; }
    if (a === 'ach-old-open' || a === 'ach-old-close') { oldSaid(a === 'ach-old-open'); return; }
    if (a === 'year-stats') { openInfo({ mode: 'stats', tab: 'overview', source: 'current' }); return; }
    // From the Menu: Stats takes the Menu's place, so Close goes back to the board as the old top-bar button did.
    if (a === 'menu-stats' && (!state || passive)) { const st = startStatsScreen(); if (st) setScreen(Object.assign(st, { back: screen.back })); return; } // from the start screen
    if (a === 'menu-stats') { setScreen({ mode: 'stats', tab: 'overview', source: 'current', back: screen.back }); return; }
    // 17.1: the start screen over the paused game, without a reload; Continue (or Escape) goes back to the game.
    if (a === 'menu-start') { setScreen({ mode: 'start', owner: null, error: null, value: '', back: null }); return; }
    if (a === 'entry-stats') {
      const e = history.find(function (x) { return x.id === arg; });
      if (e) setScreen({ mode: 'stats', tab: 'overview', source: state && !passive && e.id === run.id ? 'current' : 'entry', entry: e, back: screen });
      return;
    }
    if (a === 'play-seed') { openLengths(Number(arg), 'chosen', screen); return; }
    if (a === 'same-again') { startOver(null, 'random', run.length || 0, run.pm || null, screen); return; }
    if (a === 'opening-back') { openingBack(); return; }
    if (a === 'clear-history') { setScreen({ mode: 'confirm-clear', back: screen }); return; }
    if (a === 'confirm-clear') { clearHistory(); return; }
    if (a === 'back' || a === 'close') { closeScreen(); return; }
    if (a === 'continue') {
      readSaved();
      if (!saved || !saved.parsed.ok) { showStart(); return; }
      loadRun(SV.loadEnvelope(saved.parsed.envelope, Date.now()), 'Run restored.');
    } else if (a === 'newrun') setScreen({ mode: 'newrun', value: url.seed !== undefined ? String(url.seed) : '', back: screen });
    else if (a === 'import') $('import-file').click();
    else if (a === 'export') exportBackup();
    else if (a === 'export-raw') { if (saved) download('idle-pm-unreadable-save.json', saved.text); }
    else if (a === 'confirm-new') beginNewRun(screen.seed, screen.source, screen.length, screen.pm);
    else if (a === 'confirm-import') importRun(screen.env, screen.hist, screen.rec);
    else if (a === 'take-control') {
      readSaved();
      if (!saved || !saved.parsed.ok) { setScreen(Object.assign({}, screen, { error: 'No readable save to take over: ' + (saved ? saved.parsed.reason : 'storage is empty') })); return; }
      loadRun(SV.loadEnvelope(saved.parsed.envelope, Date.now()), 'Took control of the run.');
    }
  }
  $('dialog').addEventListener('submit', function (ev) {
    const form = ev.target.closest('[data-newrun]');
    if (!form) return;
    ev.preventDefault();
    const value = form.elements.seed.value;
    const p = SV.parseSeed(value);
    if (!p.ok) { setScreen(Object.assign({}, screen, { value: value, error: p.reason })); return; }
    const source = p.seed === null ? 'random' : url.seed !== undefined && p.seed === url.seed ? 'url' : 'chosen';
    openLengths(p.seed, source, Object.assign({}, screen, { value: value, error: null }));
  });
  // ---------- the start screen (release 17.1; design/start-screen.md) ----------
  // A drafted sheet over the dimmed game board, on every page load and from Menu > Start screen. Behind it is the live run
  // (from the Menu, paused by the Menu's info pause) or, before a run is live in this tab, a picture of the saved run (or
  // of a fresh run when there is none): drawn once, never ticking, never saved, never taking the tab lock, so the two-tab
  // rules and the save are exactly as before. The intro (about 3 s) unrolls the sheet and draws it in; a click, tap or key
  // during it only skips to the finished sheet. The plant map behind the panels loops while the screen shows and pauses
  // while it is hidden. Stats, History, New Project and confirmations open as popups over it and close back to it.
  const SS = PM.start;
  const startEl = $('start');
  let startOn = false, startTop = false, startKind = null, startKey = '';
  let startIntro = false, startAt = 0, startTimer = null;
  let startSwallowClick = false, startSwallowKey = null, startFocus = null;
  let startKeyboard = false; // the last input was a key (true) or a pointer (false): the focus ring follows it
  // A key shows the ring on a button the page focused quietly (st-kbd: some browsers keep :focus-visible off until focus moves).
  document.addEventListener('keydown', function () {
    startKeyboard = true;
    startEl.querySelectorAll('.st-quiet').forEach(function (el) { el.classList.remove('st-quiet'); if (el === document.activeElement) el.classList.add('st-kbd'); });
  }, true);
  document.addEventListener('pointerdown', function () {
    startKeyboard = false;
    startEl.querySelectorAll('.st-kbd').forEach(function (el) { el.classList.remove('st-kbd'); });
  }, true);
  const startSheets = {}; // per layout: the sheet, kept with its plant map so the map's loop is never restarted
  let backdrop = null;    // { state, run } drawn behind the start screen while no run is live (saved: true if from the save)
  function startUnder() { for (let s = screen; s; s = s.back) if (s.mode === 'start') return s; return null; }
  // The board behind: the run functions draw from `state`, so it is set for this one drawing only, then cleared again.
  function drawBackdrop() {
    if (state) return;
    let p = null;
    if (saved && saved.parsed.ok) { try { p = SV.loadEnvelope(saved.parsed.envelope, Date.now()); p.saved = true; } catch (e) { p = null; } }
    if (!p) p = createRun(url.seed !== undefined ? url.seed : SV.randomSeed(), 'random');
    state = p.state; run = p.run;
    try {
      lastBoard = ''; lastPerks = ''; lastTabs = '';
      const model = boardModel();
      computeNotes(model);
      renderHud(); renderPm(); renderAbilities(); abilityGlow(); renderNotes(); renderPerks(); fitDock(); renderStrip(); renderBoard(model); renderSheet(model);
    } finally {
      backdrop = { state: p.state, run: p.run, saved: !!p.saved };
      state = null; run = null; lastBoard = ''; lastPerks = ''; lastTabs = '';
    }
  }
  // What the panels say (also the key that redraws them; the typed seed is kept out of it, so typing never redraws).
  function startModel(sc) {
    const live = !!(state && !passive);
    let sv;
    if (live) {
      const m = E.monthView(state);
      sv = { kind: 'live', m: SS.savedModel({ month: m.name, weekOfMonth: m.weekOfMonth, year: state.year || 1, seed: run.seed, phase: state.phase, runComplete: !!state.runComplete }) };
    } else if (saved && saved.parsed.ok) sv = { kind: 'saved', m: SS.savedModel(savedSummary()) };
    else if (saved) sv = { kind: 'unreadable', reason: saved.parsed.reason };
    else sv = { kind: 'none' };
    const last = SS.lastRun(history, fmt);
    return { saved: sv, last: last, owner: !live && !!(ownerWatch && ownerWatch.owner), error: sc.error || null, seedError: sc.seedError || null, discard: wouldDiscard(),
      stats: live || sv.kind === 'saved' || !!last, storage: store.isAvailable(), custom: url.custom.slice(), release: String(window.IDLEPM_RELEASE || SV.BUILD) };
  }
  const stMini = function (attrs, text) { return '<button type="button" class="mini" ' + attrs + '>' + text + '</button>'; };
  const stDelay = function (s) { return 'animation-delay:' + s.toFixed(2) + 's'; };
  function startHtml(sc, m, kind) {
    const phone = kind === 'phone', live = m.saved.kind === 'live', hasRun = live || m.saved.kind === 'saved';
    const art = SS.lettering(kind), W = phone ? 366 : 660, Hh = phone ? 240 : 420;
    const tag = '<p class="st-tag st-up" id="st-tag" data-st-box="tag" style="' + stDelay(phone ? 2.8 : 3.1) + '">Run a network-upgrade project through a fiscal year.</p>';
    const back = phone ? '<rect class="st-fade st-back" x="24" y="70" width="318" height="88" style="animation-delay:1.30s"/>' : '<rect class="st-fade st-back" x="40" y="58" width="620" height="196" style="animation-delay:1.30s"/>';
    // The game's own Menu (18.0). A phone has it in the sheet's top right corner, in sight without scrolling; the desktop
    // sheet, which never scrolls, has it in the row with Stats and History.
    const menu = '<button type="button" class="ghost st-btn' + (phone ? ' st-menu st-up' : '') + '" data-test="start-menu-button" data-st="menu" aria-haspopup="dialog"' + (phone ? ' style="' + stDelay(1.4) + '"' : '') + '>Menu</button>';
    let h = '<svg class="st-lines" aria-hidden="true" focusable="false"></svg>' +
      '<header class="st-head" data-st-box="head"><span class="label st-up st-sheetno" style="' + stDelay(1.4) + '">Sheet 00 · Start</span><h1 id="st-title" class="sr-only">Idle PM</h1>' +
      '<svg class="st-art" viewBox="0 0 ' + W + ' ' + Hh + '" aria-hidden="true" focusable="false"><defs>' + art.defs + '</defs>' + back + SS.route(kind) + art.body + '</svg>' +
      (phone ? tag + menu + '</header>' : '</header>' + tag);
    // Saved run: the run to continue (the live run when opened from the Menu), or why there is none.
    const go = function (inner) { return '<span class="st-go">' + inner + '</span>'; };
    let sv = '<section class="st-panel st-saved" data-st-box="saved" data-test="start-saved" aria-labelledby="st-saved-l st-saved-h"><div class="st-in st-up" style="' + stDelay(1.7) + '">' +
      '<div class="st-hrow"><span class="label" id="st-saved-l">Saved run</span>' +
      (m.saved.kind === 'unreadable' ? stMini('data-test="start-download-unreadable" data-st="export-raw"', 'Download unreadable save') : '') + '</div>';
    if (hasRun) {
      const s = m.saved.m;
      sv += '<h2 id="st-saved-h" data-test="start-saved-label">' + esc(s.heading) + '</h2>' +
        '<p class="st-meta" data-test="start-saved-meta">Year ' + s.year + ' · Seed ' + esc(String(s.seed)) + ' · ' + esc(s.status) + '</p>';
    } else if (m.saved.kind === 'unreadable') {
      sv += '<h2 id="st-saved-h" data-test="start-saved-label">Can\'t be loaded</h2><p class="st-meta st-warn" data-test="start-unreadable">' + esc(m.saved.reason) + '</p>' +
        '<p class="st-meta">A New Project replaces it. Download it first to keep it.</p>';
    } else {
      sv += '<h2 id="st-saved-h" data-test="start-saved-label">No saved run</h2><p class="st-meta">Start a New Project' + (phone ? ' below' : ' below; it saves as you play') + '.</p>' +
        (m.storage ? '' : '<p class="st-meta st-warn">This browser does not allow saving here: Export backup (Menu) keeps a run.</p>') +
        // 17.1c: with nothing saved, a backup can be loaded from here (the same import as Menu > Run and backup, which is
        // out of reach until a run is open). With a save it lives only in the Menu.
        '<div class="st-import-row"><button type="button" class="ghost st-btn" data-test="start-import" data-st="import">Import backup</button></div>';
    }
    if (m.owner) sv += '<p class="st-meta st-warn" data-test="owner-warning"><b>' + esc(ownerText(true)) + '</b> Continuing here takes control; the other tab stops and stops saving.</p>';
    if (m.error) sv += '<p class="form-error st-err" role="alert" data-test="start-error">' + esc(m.error) + '</p>';
    if (hasRun) sv += go('<button type="button" class="st-primary" data-test="start-continue" data-test-primary data-st="continue">Continue <span aria-hidden="true">▶</span></button>');
    sv += '</div></section>';
    // New run: the seed (blank = random), the same rules as the New Project popup.
    const field = '<input id="st-seed" name="seed" data-test="start-seed" inputmode="numeric" autocomplete="off" spellcheck="false" placeholder="Random" value="' + esc(sc.value || '') + '"' +
      ' aria-describedby="' + (m.seedError ? 'st-seed-err ' : '') + 'st-seed-hint"' + (m.seedError ? ' aria-invalid="true"' : '') + '>';
    const nbtn = '<button type="submit" class="' + (hasRun ? 'ghost st-btn"' : 'st-primary" data-test-primary') + ' data-test="start-newrun">New Project</button>';
    let nr = '<section class="st-panel st-new" data-st-box="new" data-test="start-new" aria-labelledby="st-new-h"><form class="st-in st-up" data-st-form novalidate style="' + stDelay(1.85) + '">' +
      '<div class="st-hrow"><h2 class="label" id="st-new-h">New Project</h2></div>';
    if (phone) nr += '<div class="st-seedrow"><div class="st-field"><label for="st-seed">Seed</label>' + field + '</div>' + (hasRun ? nbtn : go(nbtn)) + '</div>';
    else nr += '<label for="st-seed" class="st-seedlabel">Seed</label><div class="st-field"><span aria-hidden="true">#</span>' + field + '</div>';
    if (m.seedError) nr += '<p class="form-error st-err" id="st-seed-err" role="alert" data-test="start-seed-error">' + esc(m.seedError) + '</p>';
    // A blank field means the address's ?seed= when it has one (a test option): said in the hint (short on a phone).
    const blank = url.seed === undefined ? (phone ? 'Blank for random.' : 'Leave it blank for a random seed, or type one to replay a run.')
      : (phone ? 'Blank: seed ' + url.seed + ' (address).' : 'Leave it blank for seed ' + url.seed + ' (from the address), or type one.');
    nr += '<p class="st-hint" id="st-seed-hint">' + blank +
      (m.discard ? (phone ? ' Asks before replacing.' : ' Asks before replacing your ' + (live ? 'run' : 'saved run') + '.') : '') +
      (m.custom.length ? ' Address-bar test options apply: ' + esc(m.custom.join(', ')) + '.' : '') + '</p>';
    if (!phone) nr += hasRun ? nbtn : go(nbtn);
    nr += '</form></section>';
    // Last run: the most recent Finished or Abandoned game in the history.
    const L = m.last;
    let lr = '<section class="st-panel st-last" data-st-box="last" data-test="start-last" aria-labelledby="st-last-h"><div class="st-in st-up" style="' + stDelay(1.95) + '">';
    if (!L) lr += '<h2 class="label" id="st-last-h">Last run</h2><p class="st-empty" data-test="start-last-empty">No finished runs yet</p>';
    else {
      const nt = function (v) { return v === SS.NOT_TRACKED ? '<span class="st-nt">Not tracked</span>' : fmt(v); };
      const stat = function (v, label, hook) { return '<span class="st-stat"><b data-test="' + hook + '">' + v + '</b><span class="label">' + label + '</span></span>'; };
      const play = '<button type="button" class="ghost st-btn st-play" data-test="start-play-seed" data-st="play-seed" data-arg="' + esc(String(L.seed)) + '">Play this seed</button>';
      lr += '<div class="st-hrow"><h2 class="label" id="st-last-h">Last run' + (phone ? '' : ' · Year ' + L.year) + ' · Seed <span class="st-mono">' + esc(String(L.seed)) + '</span></h2>' +
        '<span class="st-stamp st-' + L.stamp.kind + '" data-test="start-last-stamp">' + esc(L.stamp.text) + '</span></div>' +
        '<p class="st-raw"><b data-test="start-last-raw">' + (L.raw === null ? '<span class="st-nt">Not tracked</span>' : fmt(L.raw)) + '</b> <span>of <span class="st-gold" data-test="start-last-goal">' +
        (L.goal === null ? '?' : fmt(L.goal)) + '</span> raw' + (phone ? '' : ' passings') + '</span></p>' +
        '<div class="st-bar" aria-hidden="true"><i style="width:' + (L.share * 100).toFixed(1) + '%"></i><b></b></div>' +
        '<div class="st-stats">' + stat(L.monthsMet === SS.NOT_TRACKED ? nt(L.monthsMet) : L.monthsMet + ' / ' + L.months, 'Months met', 'start-last-months') +
        stat(nt(L.issues), 'Issues', 'start-last-issues') + stat(nt(L.followUps), 'Follow Ups', 'start-last-followups') + play + '</div>';
    }
    lr += '</div></section>';
    const row = '<div class="st-row st-up" data-st-box="row" style="' + stDelay(2) + '"><button type="button" class="ghost st-btn" data-test="start-stats" data-st="stats"' + (m.stats ? '' : ' disabled') +
      '>Stats</button><button type="button" class="ghost st-btn" data-test="start-history" data-st="history">History</button><button type="button" class="ghost st-btn" data-test="start-achievements" data-st="achievements">Achievements</button>' + (phone ? '' : menu) + '</div>';
    const rev = '<svg class="st-rev" viewBox="0 0 20 17" aria-hidden="true" focusable="false"><path d="M10 1 L19 16 L1 16 Z"/><text x="10" y="14" text-anchor="middle">' + esc(String(SV.BUILD)) + '</text></svg>';
    const tb = phone
      ? '<div class="st-tb st-fade" data-st-box="tb" style="' + stDelay(1.7) + '"><b>IDLE PM</b><span>START</span><span>1:1</span><b data-test="start-release">' + esc(m.release) + '</b>' + rev + '</div>'
      : '<div class="st-tb st-fade" data-st-box="tb" style="' + stDelay(1.7) + '">' + [['Project', 'IDLE PM'], ['Sheet', 'START'], ['Scale', '1 : 1'], ['Release', esc(m.release)]].map(function (c, i) {
        return '<div><span class="label">' + c[0] + '</span><b' + (i === 3 ? ' data-test="start-release"' : '') + '>' + c[1] + '</b>' + (i === 3 ? rev : '') + '</div>';
      }).join('') + '</div>';
    // Desktop: the panels sit where the board puts them; phone: one column, the saved run first.
    // 17.1b: on a phone, spacers between the blocks share any spare height evenly (no empty band when little is shown).
    const gap = function (k) { return '<i class="st-fill st-fill-' + k + '" aria-hidden="true"></i>'; };
    return phone ? h + gap('a') + sv + gap('b') + nr + gap('b') + lr + gap('c') + row + tb : h + lr + sv + nr + row + tb;
  }
  // The sheet for one layout: kept between showings (with its plant map), its other parts rebuilt.
  function startSheet(kind) {
    let s = startSheets[kind];
    if (s) return s;
    const sheet = document.createElement('div');
    sheet.className = 'st-sheet st-' + kind;
    sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', 'st-title'); sheet.setAttribute('aria-describedby', 'st-tag');
    sheet.tabIndex = -1;
    sheet.dataset.test = 'start-sheet';
    sheet.innerHTML = '<div class="st-shadow" aria-hidden="true"></div><div class="st-paper">' + SS.map(kind) +
      '<svg class="st-frame" aria-hidden="true" focusable="false"></svg><div class="st-content"></div></div><div class="st-roll" aria-hidden="true"><i></i><i></i></div>';
    s = startSheets[kind] = { sheet: sheet, paper: sheet.querySelector('.st-paper'), frame: sheet.querySelector('.st-frame'), content: sheet.querySelector('.st-content') };
    return s;
  }
  // Show the layer: the dim, the unroll and the drawing start again; the map carries on where it was.
  function showStartLayer(kind, intro) {
    const s = startSheet(kind);
    startEl.hidden = false;
    startEl.classList.remove('st-off');
    if (!startEl.querySelector('.st-dim')) startEl.insertAdjacentHTML('afterbegin', '<div class="st-dim" aria-hidden="true"></div>');
    Object.keys(startSheets).forEach(function (k) { if (k !== kind && startSheets[k].sheet.parentNode) startSheets[k].sheet.remove(); });
    if (s.sheet.parentNode !== startEl) startEl.appendChild(s.sheet);
    clearTimeout(startTimer); startTimer = null;
    startIntro = intro && !reducedMotion();
    startEl.classList.toggle('st-done', !startIntro);
    startEl.dataset.intro = startIntro ? 'running' : 'done';
    if (startIntro) {
      [startEl.querySelector('.st-dim'), s.sheet.querySelector('.st-shadow'), s.sheet.querySelector('.st-roll'), s.paper].forEach(function (el) {
        el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
      });
      startAt = performance.now();
      startTimer = setTimeout(finishIntro, SS.INTRO_MS);
    }
  }
  function hideStart() {
    startOn = false; startTop = false; startKey = '';
    clearTimeout(startTimer); startTimer = null; startIntro = false;
    startEl.classList.add('st-off');
    startEl.inert = true;
    // The panels and the dim go (the plant map stays, paused): nothing hidden here answers a query for a button or lies
    // over the board. The dim is put back when the screen shows again.
    Object.keys(startSheets).forEach(function (k) { startSheets[k].content.innerHTML = ''; startSheets[k].frame.innerHTML = ''; });
    const dim = startEl.querySelector('.st-dim'); if (dim) dim.remove();
    startEl.dataset.intro = 'off';
  }
  // The end of the intro (or a skip): everything in its finished place, focus on the main button.
  function finishIntro() {
    clearTimeout(startTimer); startTimer = null;
    startIntro = false;
    startEl.classList.add('st-done');
    startEl.dataset.intro = 'done';
    if (startOn && startTop) focusStart();
    sayOld();
  }
  function focusStart(fallback) {
    const s = startSheets[startKind];
    if (!s) return;
    const id = startFocus || fallback;
    const want = id && s.content.querySelector('[data-test="' + id + '"]:not(:disabled)');
    startFocus = null;
    const el = want || s.content.querySelector('.st-primary') || s.sheet;
    // 17.1b: the focus ring shows for keyboard use only. Focus moved here by the page after a click or a tap (or with no
    // input yet) shows none until a key is pressed; after a key it shows at once.
    el.classList.toggle('st-quiet', !startKeyboard);
    try { el.focus({ focusVisible: startKeyboard }); } catch (e) { el.focus(); }
  }
  // New content part-way through the intro joins the intro where it is (its animations jump to the time already passed).
  function syncIntro(root) {
    if (!startIntro || !root.getAnimations) return;
    const t = performance.now() - startAt;
    root.getAnimations({ subtree: true }).forEach(function (a) { try { a.currentTime = t; } catch (e) { /* not a timed animation */ } });
  }
  function renderStart(sc, top) {
    if (!sc) { if (startOn) hideStart(); return; }
    const kind = isPhone() ? 'phone' : 'desk';
    const m = startModel(sc);
    const key = kind + '|' + JSON.stringify(m);
    const fresh = !startOn || kind !== startKind;
    if (fresh) { showStartLayer(kind, !startOn); startKind = kind; }
    startOn = true;
    const s = startSheets[kind];
    let had = null;
    if (fresh || key !== startKey) {
      had = document.activeElement && s.content.contains(document.activeElement) ? document.activeElement.getAttribute('data-test') : null;
      startKey = key;
      s.content.innerHTML = startHtml(sc, m, kind);
      layoutStart();
      syncIntro(s.content);
    }
    startEl.inert = !top;
    if (top && startIntro) { if (fresh) s.sheet.focus(); } // the intro: focus waits on the sheet (finishIntro moves it)
    // Focus: the primary when the screen appears, else where it was asked to go (back from a popup: the button that opened
    // it; a refused seed: the field), else where it was before a redraw.
    else if (top && (fresh || !startTop || startFocus)) focusStart(had);
    else if (top && had) { const el = s.content.querySelector('[data-test="' + had + '"]'); if (el) el.focus(); }
    startTop = top;
  }
  // Size (desktop: the 1120 x 740 sheet scaled down to fit, never up; phone: the screen less 12px each side) and the
  // drafted lines for where the panels are.
  function layoutStart() {
    const s = startSheets[startKind];
    if (!startOn || !s) return;
    const desk = startKind === 'desk';
    if (desk) {
      const k = Math.min(1, (window.innerWidth - 40) / (SS.SIZE.desk.w + 28), (window.innerHeight - 40) / (SS.SIZE.desk.h + 12));
      s.sheet.style.setProperty('--st-scale', Math.max(0.2, k).toFixed(4));
    } else s.sheet.style.setProperty('--st-w', s.sheet.offsetWidth + 'px');
    const pw = s.paper.clientWidth, ph = s.paper.clientHeight;
    s.frame.setAttribute('viewBox', '0 0 ' + pw + ' ' + ph); s.frame.setAttribute('width', pw); s.frame.setAttribute('height', ph);
    s.frame.innerHTML = SS.sheetFrame(startKind, pw, ph);
    const c = s.content, lines = c.querySelector('.st-lines'), box = {};
    // Measure without the last layout's lines: that SVG's old size would hold the column open (17.1b: a band after a resize).
    lines.setAttribute('width', 0); lines.setAttribute('height', 0);
    c.querySelectorAll('[data-st-box]').forEach(function (el) { box[el.dataset.stBox] = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }; });
    const cw = c.scrollWidth, ch = Math.max(c.clientHeight, c.scrollHeight);
    const P = function (id, o) { const b = box[id]; return b ? Object.assign({ id: id, x: b.x, y: b.y, w: b.w, h: b.h }, o) : null; };
    const tb = box.tb;
    const panels = desk
      ? [P('saved', { main: true, delay: 1.3 }), P('last', { pencil: true, delay: 1.35 }), P('new', { pencil: true, delay: 1.4 }), P('tb', { delay: 1.45, dividers: tb ? [1, 2, 3].map(function (i) { return tb.x + tb.w * i / 4; }) : [] })]
      : [P('saved', { main: true, delay: 1.3 }), P('new', { delay: 1.4 }), P('last', { pencil: true, delay: 1.45 }), P('tb', { delay: 1.5 })];
    const head = box.head, art = c.querySelector('.st-art');
    // The phone's drawing scales with the sheet's width (no transform on a phone, so its box is in the sheet's px).
    // On a narrow one the route sits lower, by the space the header adds under it (styles.css .st-route).
    const routeY = desk ? SS.ROUTE.desk.y : head.y + SS.ROUTE.phone.y * (art ? art.getBoundingClientRect().width / SS.SIZE.phone.w : 1) + parseFloat(getComputedStyle(c.querySelector('.st-head')).paddingBottom);
    const inner = desk ? 20 : 13;
    const spec = { cross: { y: routeY, from: inner + 6, to: cw - inner - 6, xs: desk ? [48, 640] : [28], top: inner + 6, bottom: ch - inner - 6 },
      backs: ['tag', 'saved', 'new', 'last', 'row', 'tb'].map(function (id) { return box[id]; }).filter(Boolean),
      panels: panels.filter(Boolean) };
    lines.setAttribute('viewBox', '0 0 ' + cw + ' ' + ch); lines.setAttribute('width', cw); lines.setAttribute('height', ch);
    lines.innerHTML = SS.panelLines(startKind, spec);
    syncIntro(s.frame);
    syncIntro(lines);
  }
  window.addEventListener('resize', function () { if (startOn) layoutStart(); });
  function startStatsScreen() {
    if (state && !passive) return { mode: 'stats', tab: 'overview', source: 'current' };
    if (backdrop && backdrop.saved) return { mode: 'stats', tab: 'overview', source: 'entry', entry: H.entry(backdrop.state, backdrop.run, null, new Date().toISOString()) };
    const L = SS.lastRun(history), e = L && history.find(function (x) { return x.id === L.id; });
    return e ? { mode: 'stats', tab: 'overview', source: 'entry', entry: e } : null;
  }
  function startAction(a, btn) {
    startFocus = btn.getAttribute('data-test');
    if (a === 'continue') { if (state && !passive) closeScreen(); else screenAction('continue'); return; }
    if (a === 'stats') { const sc = startStatsScreen(); if (sc) setScreen(Object.assign(sc, { back: screen })); return; }
    if (a === 'history') { openInfo({ mode: 'history', view: 'games', filter: 'all' }); return; }
    if (a === 'achievements') { openAchievements(); return; }
    // 18.0: the game's own Menu. With no run open in this tab it is on Run and backup, and what needs a run is off.
    if (a === 'menu') { openInfo({ mode: 'menu', tab: state && !passive ? 'year' : 'run' }); return; }
    screenAction(a, btn); // play-seed (New Project with the seed filled in), import (nothing saved), export-raw (an unreadable save)
  }
  // Input during the intro only skips it: the press that skips never reaches a button (its click is swallowed), and a
  // held key does not repeat into the button that gets focus.
  startEl.addEventListener('pointerdown', function (ev) {
    if (startIntro) { ev.preventDefault(); ev.stopPropagation(); startSwallowClick = true; finishIntro(); return; }
    startSwallowClick = false;
  }, true);
  startEl.addEventListener('click', function (ev) {
    if (startSwallowClick || startIntro) { startSwallowClick = false; ev.preventDefault(); ev.stopPropagation(); if (startIntro) finishIntro(); return; }
    const b = ev.target.closest('button[data-st]');
    if (b && !b.disabled && startOn && startTop) startAction(b.dataset.st, b);
  }, true);
  document.addEventListener('keydown', function (ev) {
    if (!startOn || !startTop) return;
    if (startIntro) { ev.preventDefault(); ev.stopPropagation(); startSwallowKey = ev.key; finishIntro(); return; }
    if (startSwallowKey !== null && ev.key === startSwallowKey && ev.repeat) { ev.preventDefault(); ev.stopPropagation(); return; }
    if (ev.key === 'Escape' && state && !passive) { ev.preventDefault(); ev.stopPropagation(); closeScreen(); } // from the Menu: back to the game
  }, true);
  document.addEventListener('keyup', function (ev) { if (ev.key === startSwallowKey) startSwallowKey = null; }, true);
  startEl.addEventListener('input', function (ev) { if (ev.target.id === 'st-seed' && screen && screen.mode === 'start') screen.value = ev.target.value; });
  // New run: the seed rules and the replace-your-run confirmation are the New Project popup's.
  startEl.addEventListener('submit', function (ev) {
    const form = ev.target.closest('[data-st-form]');
    if (!form) return;
    ev.preventDefault();
    if (startIntro || !startTop) return;
    const value = form.elements.seed.value;
    startFocus = 'start-newrun';
    const p = SV.parseSeed(value);
    if (!p.ok) { startFocus = 'start-seed'; setScreen(Object.assign({}, screen, { value: value, seedError: p.reason })); return; }
    // A blank field is random, unless the address gives ?seed= (a test option): then it is that seed, as a page load
    // without a save used to start it.
    const seed = p.seed === null && url.seed !== undefined ? url.seed : p.seed;
    const source = seed === null ? 'random' : url.seed !== undefined && seed === url.seed ? 'url' : 'chosen';
    const here = Object.assign({}, screen, { value: value, seedError: null });
    openLengths(seed, source, here);
  });

  // ---------- tech tree screen (design/tech-tree.md section 2; Build 15: design/tree-v2.md) ----------
  // A screen popup like Stats: opened by the Tech tree button (and on a phone the Bonus counter), on its own at each quarter
  // close (Q1-Q3 once the next week is ready; Q4 from the won year's result, before Start Year), view-only between closes.
  // The map is one SVG: every unlock is a focusable button in line order; Enter or a click selects it, the primary buys it.
  // Words shown: upgrade, level, level cap, the line and unlock names (never the design names of the pieces).
  const TR = PM.tree;
  const TT_RGB = { '#5AB8FF': '90,184,255', '#FFB547': '255,181,71', '#B79BFF': '183,155,255', '#D6CEF5': '214,206,245', '#9B7BFF': '155,123,255' };
  const TT_TAB = { ce: 'Capacity Eng.', design: 'Design', permit: 'Permitting', construction: 'Construction', activation: 'Activation' };
  let treeSeen = null, treeTab = 'ce';
  // The map geometry (each milestone's layout, desktop 'wide' and 'phone') is data in src/tree.js: TR.layout().
  function ttColor(n) { return n.kind === 'start' ? TR.TRUNK_COLOR : TR.LINE_COLORS[n.line]; }
  function ttRgba(c, a) { return 'rgba(' + TT_RGB[c] + ',' + a + ')'; }
  // Section hatching (release 13.1): faint violet-grey 1px lines every 7 units at 45 degrees over the locked fill, the SVG
  // form of repeating-linear-gradient(135deg, rgba(138,127,181,.22) 0 1px, transparent 1px 7px).
  const TT_HATCH = '<defs><pattern id="tt-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
    '<rect width="7" height="7" fill="#1B1729"/><path d="M0.5 0 V7" stroke="rgba(138,127,181,.22)" stroke-width="1"/></pattern></defs>';
  // How an unlock looks: owned (anything with a level bought), buyable (its next step can be bought, bank aside), locked
  // (needs the one before it).
  function ttLook(n) {
    const st = TR.status(state, n.id);
    if (TR.level(state, n.id) > 0) return 'owned';
    return st;
  }
  // Build 15 states: bought = solid outline and fill (more fill as an upgrade's levels fill); not bought = a dotted outline
  // on the dark fill; locked = the dotted outline faded over the section hatch.
  function ttShape(n, x, y, look, phone, dir, nd) {
    const c = ttColor(n), lv = TR.level(state, n.id), cap = TR.cap(state, n.id);
    const fill = look === 'owned' ? ttRgba(c, n.kind === 'upgrade' ? (0.2 + 0.35 * lv / cap).toFixed(2) : 0.45) : look === 'buyable' ? '#17132A' : 'url(#tt-hatch)';
    const attrs = ' fill="' + fill + '" stroke="' + c + '" stroke-width="' + (n.kind === 'end' ? 2.5 : 2) + '"' +
      (look === 'owned' ? '' : ' stroke-dasharray="2.5 2.5"') + (look === 'locked' ? ' stroke-opacity=".5"' : '');
    switch (n.shape) {
      case 'circle': return '<circle cx="' + x + '" cy="' + y + '" r="11"' + attrs + '/>';
      case 'square': return '<rect x="' + (x - 10) + '" y="' + (y - 10) + '" width="20" height="20" rx="2"' + attrs + '/>';
      case 'hex': return '<polygon points="' + [0, 60, 120, 180, 240, 300].map(function (a) {
        return (+(x + 13 * Math.cos(a * Math.PI / 180)).toFixed(2)) + ',' + (+(y + 13 * Math.sin(a * Math.PI / 180)).toFixed(2)); }).join(' ') + '" stroke-linejoin="miter"' + attrs + '/>';
      case 'tri': return '<path d="M' + (x - 11) + ' ' + (y - 12) + ' L' + (x + 13) + ' ' + y + ' L' + (x - 11) + ' ' + (y + 12) + ' Z" stroke-linejoin="round"' +
        (dir ? ' transform="rotate(' + dir + ' ' + x + ' ' + y + ')"' : '') + attrs + '/>';
      case 'end': // a bullseye: a ring with a dot, filled once bought
        return '<circle cx="' + x + '" cy="' + y + '" r="12"' + attrs + '/><circle cx="' + x + '" cy="' + y + '" r="4" fill="' + (look === 'owned' ? '#120F1C' : ttRgba(c, 0.45)) + '"/>';
      default: { // the start node: a brand-violet rectangle with its four ports lettered in the corners (A, C on top; B, D below)
        const box = 'x="' + (x - nd.hw) + '" y="' + (y - nd.hh) + '" width="' + 2 * nd.hw + '" height="' + 2 * nd.hh + '" rx="6"';
        const ports = phone ? '' : ['A', 'B', 'C', 'D'].map(function (p, i) {
          const px = x + (i < 2 ? -nd.hw + 6 : nd.hw - 14), py = y + (i % 2 ? nd.hh - 6 : -nd.hh + 14);
          return '<text x="' + px + '" y="' + py + '" class="tt-port">' + p + '</text>';
        }).join('');
        return (look === 'owned' ? '<rect ' + box + ' fill="rgba(155,123,255,.55)" stroke="#C9B6FF" stroke-width="2.5" style="filter:drop-shadow(0 0 8px rgba(155,123,255,.6))"/>'
          : '<rect ' + box + ' fill="#211C33" stroke="#9B7BFF" stroke-width="2" stroke-dasharray="2.5 2.5"/>') + ports;
      }
    }
  }
  // An SVG text (long names are already wrapped by the layout).
  function ttText(x, y, text, cls, anchor, max, fill) {
    return '<text x="' + (+(+x).toFixed(2)) + '" y="' + (+(+y).toFixed(2)) + '" class="' + cls + '" text-anchor="' + (anchor || 'middle') + '"' + (fill ? ' fill="' + fill + '"' : '') + '>' + esc(text) + '</text>';
  }
  // A polyline as a path, shortened at each end by the shape it starts or ends in (s0, s1: { hw, hh } of a node, { r } of a
  // splitter, or null).
  function ttPath(pts, s0, s1) {
    const p = pts.map(function (q) { return q.slice(); });
    const cut = function (a, b, sh) {
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.sqrt(dx * dx + dy * dy);
      if (!sh || !l) return;
      const h = sh.r ? sh.r : Math.min(dx ? sh.hw * l / Math.abs(dx) : Infinity, dy ? sh.hh * l / Math.abs(dy) : Infinity, sh.hw === sh.hh ? sh.hw : Infinity);
      a[0] += dx / l * h; a[1] += dy / l * h;
    };
    cut(p[0], p[1], s0);
    cut(p[p.length - 1], p[p.length - 2], s1);
    return 'M' + p.map(function (q) { return (+q[0].toFixed(2)) + ' ' + (+q[1].toFixed(2)); }).join(' L');
  }
  // A splitter: drawn only (not an unlock, not focusable), in the colour, dashes and look of the line that feeds it. Always an
  // outline, bought or not: a filled circle is a bought upgrade.
  function ttSplitter(sp, c, look, dash) {
    return '<g class="tt-split" data-test="tree-splitter" data-ways="' + sp.ways + '" data-look="' + look + '" aria-hidden="true">' +
      Object.keys(sp.legs).map(function (k) { return '<path d="' + ttPath(sp.legs[k]) + '"' + ttEdgeAttrs(c, look, dash) + ' stroke-linecap="round" data-seg="' + sp.id + '-' + k + '"/>'; }).join('') +
      '<circle cx="' + sp.x + '" cy="' + sp.y + '" r="' + sp.r + '"' + ttEdgeAttrs(c, look) + '/></g>';
  }
  // Lines are never solid: each has its own dashes (A long, B dash-dot, C short, D dot-dash); bought stretches are brighter
  // and thicker, the next stretch to buy lighter, locked ones faint.
  function ttEdgeAttrs(c, look, dash) {
    return ' fill="none" stroke="' + c + '" stroke-width="' + (look === 'owned' ? 2.5 : look === 'buyable' ? 2 : 1.6) + '" stroke-opacity="' + (look === 'owned' ? 1 : look === 'buyable' ? 0.75 : 0.35) + '"' +
      (dash ? ' stroke-dasharray="' + dash + '"' : '') + ' stroke-linejoin="round"';
  }
  // Drafting details (faint, never over labels): centre lines and a ring on the node, construction overshoots, a dimension
  // line with its arrows and upgrade count, and on desktop the sheet reference numbers down the right edge.
  function ttDecor(L) {
    let out = '<g class="tt-decor" data-test="tree-decor" aria-hidden="true">';
    L.decor.rings.forEach(function (r) { out += '<circle cx="' + r.x + '" cy="' + r.y + '" r="' + r.r + '" class="tt-cl" stroke-dasharray="3 3"/>'; });
    L.decor.segs.forEach(function (sg) { out += '<path d="M' + sg.a.join(' ') + ' L' + sg.b.join(' ') + '" class="tt-cl' + (sg.owner === 'decor:dim' ? ' dim' : '') + '"/>'; });
    L.decor.texts.forEach(function (t) {
      out += '<text x="' + t.x + '" y="' + t.y + '" class="' + t.cls + '" text-anchor="' + t.anchor + '"' + (t.rot ? ' transform="rotate(' + t.rot + ' ' + t.x + ' ' + t.y + ')"' : '') +
        ' data-decor="' + esc(t.id) + '"' + (t.id === 'dimension' ? ' data-test="tree-dimension"' : '') + '>' + esc(t.text) + '</text>';
      (t.arrows || []).forEach(function (a) { out += '<path d="M0 0 L5 -2 L5 2 Z" class="tt-arrow" transform="translate(' + a[0] + ' ' + a[1] + ') rotate(' + (a[2] + 180) + ')"/>'; });
    });
    return out + '</g>';
  }
  function ttMap(stage, sel, phone) {
    const L = TR.layout(stage, phone ? 'phone' : 'wide');
    const nodes = TR.nodes(stage);
    const start = nodes[0];
    let edges = '', raised = '', marks = '', labels = '';
    const at = function (id, p) { const nd = L.nodes[id]; return nd && nd.x === p[0] && nd.y === p[1] ? nd : null; };
    // Each unlock's incoming line (from a port of the node, or from the unlock before it), in its line's dashes.
    nodes.forEach(function (n) {
      if (n.kind === 'start') return;
      const pts = L.edges[n.id];
      edges += '<path d="' + ttPath(pts, at(n.needs, pts[0]), L.nodes[n.id]) + '"' + ttEdgeAttrs(ttColor(n), ttLook(n), TR.LINE_DASH[n.line]) + ' data-seg="' + n.id + '"/>';
    });
    // Each split: from the unlock before it to the 2-way splitter, as bright as the brighter branch; the splitter looks the same.
    L.splitters.forEach(function (sp) {
      const looks = nodes.filter(function (n) { return n.needs === sp.from; }).map(ttLook), look = looks.indexOf('owned') >= 0 ? 'owned' : looks.indexOf('buyable') >= 0 ? 'buyable' : 'locked';
      const color = TR.LINE_COLORS[sp.line], dash = TR.LINE_DASH[sp.line];
      edges += '<path d="' + ttPath(sp.stub, at(sp.from, sp.stub[0]), sp) + '"' + ttEdgeAttrs(color, look, dash) + ' data-seg="stub"/>' + ttSplitter(sp, color, look, dash);
    });
    // Line names in their colours, near where each leg leaves the node.
    L.names.forEach(function (nm) { labels += ttText(nm.x, nm.y, nm.text, 'tt-line', nm.anchor, 0, TR.LINE_COLORS[nm.line]); });
    // A selected triangle: ONE dashed boundary round the stretch it raises (15.3, src/tree.js raisedBounds), unbroken and
    // with no tag (the details panel lists what is raised), and "CAPS +3" on a short leader beside the triangle ("CAPS +2/+3"
    // where one has its own limit: Window Buffer). The
    // selected node: one boundary per line round the first upgrades (the ones its levels raise). Behind the lines, shapes
    // and labels.
    (TR.raisedBounds(stage, L.kind, sel) || []).forEach(function (b) {
      raised += '<g class="tt-raised" data-test="tree-raised" data-raised="' + b.ids.join(' ') + '" aria-hidden="true"><path class="tt-tint" d="' + b.path + '"/><path class="tt-band" mask="url(#tt-gaps)" d="' + b.path + '"/></g>';
    });
    // The dashes stop a little before every label they would meet, and go on after it.
    if (raised) raised = '<mask id="tt-gaps" maskUnits="userSpaceOnUse" x="' + L.x0 + '" y="' + L.y0 + '" width="' + L.w + '" height="' + L.h + '"><rect x="' + L.x0 + '" y="' + L.y0 + '" width="' + L.w + '" height="' + L.h + '" fill="#fff"/>' +
      TR.raisedGaps(stage, L.kind, sel).map(function (b) { return '<rect x="' + b[0] + '" y="' + b[1] + '" width="' + (b[2] - b[0]) + '" height="' + (b[3] - b[1]) + '" rx="2"/>'; }).join('') + '</mask>' + raised;
    const cp = TR.caps(stage, L.kind, sel);
    if (cp) {
      if (cp.label) {
        const c = ttColor(TR.node(sel));
        labels += '<path d="M' + cp.leader.map(function (q) { return q.join(' '); }).join(' L') + '" class="tt-leader" stroke="' + c + '" data-test="tree-caps-leader"/>' +
          '<text x="' + cp.label.x + '" y="' + cp.label.y + '" class="tt-caps" data-test="tree-caps" text-anchor="' + cp.label.anchor + '" fill="' + c + '">' + cp.label.text + '</text>';
      }
    }
    // The unlocks, in line order (the Tab order): the node, line A (then its side branch), line B (branch A, then branch B), line C, line D.
    nodes.forEach(function (n) {
      const nd = L.nodes[n.id], x = nd.x, y = nd.y, look = ttLook(n), c = ttColor(n), on = n.id === sel;
      const lv = TR.level(state, n.id), cap = TR.cap(state, n.id);
      const nameFill = n.kind === 'start' || on ? '#F2EEFF' : look === 'locked' ? '#A89CCF' : '#F2EEFF';
      const lvFill = n.kind === 'start' ? '#C9B6FF' : look === 'locked' ? '#8A7FB5' : c;
      const lineName = n.kind === 'start' ? 'Start' : TR.PORTS[n.line] + ' · ' + TR.lineNames(stage)[n.line];
      const stateWord = n.kind === 'tri' ? (TR.owned(state, n.id) ? 'unlocked' : look === 'locked' ? 'locked' : 'can be unlocked')
        : 'level ' + lv + ' of ' + cap + (look === 'locked' ? ', locked' : '');
      const sayAfford = ttAffordable(n.id) ? ', can be afforded now' : '';
      const lab = '<g class="tt-lab" data-lab="' + n.id + '">' + nd.label.lines.map(function (ln) {
        if (ln.kind === 'lv') return ttText(nd.label.x, ln.y, TR.levelText(n, lv, cap), 'tt-lv', nd.label.anchor, 0, lvFill);
        return ttText(nd.label.x, ln.y, ln.text, 'tt-name' + (on || n.kind === 'start' ? ' b' : ''), nd.label.anchor, 0, nameFill);
      }).join('') + '</g>';
      // The selected ring (one tighter ring on a phone, where labels sit beside the shapes); the node's is a rectangle.
      const rr = function (g, extra) { return '<rect x="' + (x - nd.hw - g) + '" y="' + (y - nd.hh - g) + '" width="' + (2 * (nd.hw + g)) + '" height="' + (2 * (nd.hh + g)) + '" rx="' + (6 + g) + '" fill="none" stroke="#F2EEFF"' + extra + '/>'; };
      const sr = TR.SEL_RING[phone ? 'phone' : 'wide']; // the raised boundary starts just outside these
      const fav = favoriteHere(n); // its cloud shows both of these (26.1)
      const ring = !on || fav ? '' : n.kind === 'start' ? rr(sr.gap, ' stroke-width="1.5" stroke-dasharray="2 3" data-test="tree-selected"')
        : '<circle cx="' + x + '" cy="' + y + '" r="' + sr.r + '" fill="none" stroke="#F2EEFF" stroke-width="1.5" stroke-dasharray="2 3" data-test="tree-selected"/>';
      // Affordable now: a thin ring in the line's colour just outside the shape, breathing slowly (steady under reduced
      // motion). Unlike the raised boundary (white dashes round a whole stretch) it is a solid ring in the line's colour.
      const afford = !ttAffordable(n.id) || fav ? '' : n.kind === 'start'
        ? '<rect class="tt-afford" data-test="tree-afford" data-afford="' + n.id + '" x="' + (x - nd.hw - 4) + '" y="' + (y - nd.hh - 4) + '" width="' + (2 * nd.hw + 8) + '" height="' + (2 * nd.hh + 8) + '" rx="9" fill="none" stroke="#C9B6FF"/>'
        : '<circle class="tt-afford" data-test="tree-afford" data-afford="' + n.id + '" cx="' + x + '" cy="' + y + '" r="' + (nd.half + 4) + '" fill="none" stroke="' + c + '"/>';
      const hit = n.kind === 'start' ? '<rect class="tt-hit" x="' + (x - nd.hw - 4) + '" y="' + (y - nd.hh - 4) + '" width="' + (2 * nd.hw + 8) + '" height="' + (2 * nd.hh + 8) + '" fill="transparent"/>' +
        '<rect class="tt-focus" x="' + (x - nd.hw - 7) + '" y="' + (y - nd.hh - 7) + '" width="' + (2 * nd.hw + 14) + '" height="' + (2 * nd.hh + 14) + '" rx="10" fill="none"/>'
        : '<circle class="tt-hit" cx="' + x + '" cy="' + y + '" r="20" fill="transparent"/><circle class="tt-focus" cx="' + x + '" cy="' + y + '" r="22" fill="none"/>';
      marks += '<g class="tt-node" role="button" tabindex="0" data-tree-node="' + n.id + '" data-test="tree-node" data-kind="' + n.kind + '" data-look="' + look + '"' + (on ? ' aria-current="true"' : '') +
        ' aria-label="' + esc(n.name + ', ' + lineName + ', ' + stateWord + sayAfford + (fav ? ', ' + PMS.nameOf(state.pm.id) + '\'s favorite' : '')) + '">' + hit +
        afford + ring + '<g class="tt-shape" data-shape="' + n.id + '"' + (look === 'locked' ? ' data-texture="hatch"' : '') + '>' + ttShape(n, x, y, look, phone, nd.dir, nd) + '</g>' + lab + '</g>';
    });
    // Desktop: the drawing is centred on the node, cropped to its extent and scaled to fill the map area (which grows with the
    // window); its text scale k keeps names at 12px or more in the smallest area (1366 x 768). Phone: the map fills the width and scrolls.
    return '<svg class="tt-map' + (raised ? ' tt-raising' : '') + '" data-test="tree-map" data-route="' + L.route + '" role="group" aria-label="' + esc(TR.STAGE_NAMES[stage] + ' upgrades: four lines from ' + start.name) + '" viewBox="' + L.vb.join(' ') + '"' +
      (phone ? '' : ' preserveAspectRatio="xMidYMid meet"') + ' style="--tt-k:' + L.k + '">' + TT_HATCH +
      ttDecor(L) + raised + edges + labels + marks + favoriteMarks(stage, L.kind, sel) + '</svg>';
  }
  // The details of the selected unlock: line and name, what it does (and what each further level adds), its level, what it
  // raises or what raises it, needs, cost and the bank after. Under it, the sheet's title block.
  function ttDetails(n, w) {
    const stage = n.stage, c = ttColor(n), lv = TR.level(state, n.id), cap = TR.cap(state, n.id);
    const price = TR.cost(state, n.id);
    const lineName = n.kind === 'start' ? 'Start · ' + TR.STAGE_NAMES[stage] : TR.PORTS[n.line] + ' · ' + TR.lineNames(stage)[n.line] + (n.branch ? ' · ' + (n.branch === 'S' ? 'side branch' : 'branch ' + (n.branch === 'A' ? 1 : 2)) : ''); // branches 1 and 2 (A to D name the lines)
    const row = function (k, v, cls, hook) { return '<span class="tt-row"' + (hook ? ' data-test="' + hook + '"' : '') + '><span class="k">' + k + '</span><b' + (cls ? ' class="' + cls + '"' : '') + '>' + v + '</b></span>'; };
    const parts = TR.detailsText(n, state).filter(function (t) { return !/^Raises the level cap/.test(t); });
    let html = '<span class="label tt-dline" style="color:' + c + '">' + esc(lineName) + '</span><h3 class="tt-dname" data-test="tree-detail-name">' + esc(n.name) + '</h3>' +
      '<p class="tt-effect" data-test="tree-detail-effect">' + esc(parts[0] || '') + '</p>' +
      (parts[1] ? '<p class="tt-more" data-test="tree-detail-more">' + esc(parts[1]) + '</p>' : '') +
      (favoriteHere(n) ? '<p class="tt-favline" data-test="tree-detail-favorite"><span class="fav-face">' + PA.portrait(state.pm.id, 'win') + '</span><span><b>' + esc(PMS.nameOf(state.pm.id)) + '\'s favorite.</b> ' + esc(AB.favorite(state.pm.id, true)) + '</span></p>' : '');
    if (n.kind !== 'tri') {
      const by = TR.raisedBy(n.id)[0];
      html += '<div class="tt-sec">' + row('Level', lv + ' / ' + cap + (n.kind === 'end' ? ' · end' : ''), '', 'tree-detail-level') +
        (n.kind === 'start' ? row('Raises', 'the first upgrades on every line', '', 'tree-detail-raises') : '') +
        (by ? row('Raised by', esc(by.kind === 'start' ? by.name + ' (its levels)' : by.name) + (by.kind === 'tri' && TR.owned(state, by.id) ? ' ✓' : '')) : '') + '</div>';
    }
    if (n.kind === 'tri') {
      const own = TR.owned(state, n.id), add = state.config.tree.capPerTriangle;
      // Window Buffer stops at its own limit (6 levels), so its raise is smaller (18.0).
      const by = function (id) { return TR.raiseOf(id, state.config.tree.baseCaps, add); };
      const adds = n.span.map(by).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort().map(function (v) { return '+' + v; }).join('/');
      html += '<div class="tt-sec" data-test="tree-detail-caps">' + row('Raises', esc(n.span.map(function (id) { return TR.node(id).name; }).join(', ')), '', 'tree-detail-raises') +
        '<span class="label">' + (own ? 'Level caps raised ' : 'Raises level caps ') + adds + '</span>' +
        n.span.map(function (id) {
          const u = TR.node(id), l = TR.level(state, id), k = TR.cap(state, id);
          return row(esc(u.name), own ? l + '/' + k : l + '/' + k + ' → ' + l + '/' + (k + by(id)));
        }).join('') + '</div>';
    }
    const needs = n.needs ? TR.node(n.needs) : null;
    const met = !needs || TR.owned(state, needs.id);
    const bank = state.bonusBank;
    // Owned without the one before it (Steady Hand, bought before it moved in 23.0): it needs nothing more.
    html += '<div class="tt-sec">' + row('Needs', !met && TR.owned(state, n.id) ? 'Already owned ✓' : needs ? esc(needs.name) + (met ? ' ✓' : '') : '—', met || TR.owned(state, n.id) ? 'tt-ok' : 'tt-dim');
    if (price === null) html += row('Cost', n.kind === 'tri' ? 'Unlocked' : 'At its level cap', 'tt-dim');
    else html += row('Cost', fmt(price) + ' bonus', 'gold') + row('Bank after', bank >= price ? fmt(Math.floor(bank - price)) : 'Short by ' + fmt(Math.ceil(price - bank)), bank >= price ? '' : 'tt-short');
    html += '</div>';
    const cnt = TR.count(state, stage);
    const title = '<div class="tt-title" data-test="tree-titleblock" aria-hidden="true"><span class="tt-tb-sheet">SHEET ' + TR.SHEETS[stage] + '</span><span class="tt-tb-name">' +
      esc(TR.STAGE_NAMES[stage].toUpperCase()) + '</span><span class="tt-tb-meta">UNLOCKS ' + cnt.owned + '/' + cnt.total + ' · REV ' + esc(String(window.IDLEPM_RELEASE || SV.BUILD)) + '</span></div>';
    return '<div class="tt-side"><div class="tt-details" data-test="tree-details" aria-live="polite">' + SH.frame('tree-details') + html + '</div>' + title + '</div>';
  }
  // Can the player afford this unlock's next step right now (the one before it owned, below its cap, the bank covers the
  // price)? Shown between quarter closes too, so the player can plan; the buy button still follows the window.
  function ttAffordable(id) { return TR.canBuy(state, id).ok; }
  function ttDefaultSel(stage) {
    const list = TR.nodes(stage);
    return (list.find(function (n) { return TR.canBuy(state, n.id).ok; }) || list.find(function (n) { return TR.status(state, n.id) === 'buyable'; }) || list[0]).id;
  }
  function treePopup(sc) {
    const phone = isPhone(), w = E.treeWindow(state);
    const stage = sc.tab, sel = sc.sel && TR.node(sc.sel) && TR.node(sc.sel).stage === stage ? sc.sel : ttDefaultSel(stage);
    const n = TR.node(sel);
    const label = w.open ? (phone ? 'Q' + w.quarter + ' close · Year ' + state.year : (w.yearEnd ? 'Year-end close' : 'Quarter close') + ' · Q' + w.quarter + ' · Year ' + state.year)
      : 'View only · Year ' + state.year;
    const tabs = '<div role="tablist" class="tt-tabs" aria-label="Milestones">' + TR.STAGES.map(function (st) {
      const on = st === stage, cnt = TR.count(state, st), dot = TR.nodes(st).some(function (m) { return ttAffordable(m.id); });
      return '<button role="tab" class="tt-tab ms-' + st + '" id="tt-tab-' + st + '" data-test="tree-tab-' + st + '" aria-selected="' + on + '" aria-controls="tt-panel" tabindex="' + (on ? 0 : -1) + '" data-sv="tree-tab" data-arg="' + st + '"' +
        (on && sc.focus !== 'node' ? ' data-autofocus' : '') + '><span class="tt-badge' + (cnt.owned ? ' some' : '') + '">' + TR.BADGES[st] + (dot ? '<i class="tt-dot" data-test="tree-dot" aria-hidden="true"></i>' : '') + '</span><span class="tt-tabtext"><span class="tt-tabname">' + TT_TAB[st] +
        '</span><span class="tt-cnt" data-test="tree-count">' + cnt.owned + (phone ? '/' : ' / ') + cnt.total + '</span>' + (dot ? '<span class="sr-only">, something affordable</span>' : '') + '</span></button>';
    }).join('') + '</div>';
    let map = ttMap(stage, sel, phone);
    if (sc.focus === 'node') map = map.replace('data-tree-node="' + sel + '"', 'data-tree-node="' + sel + '" data-autofocus');
    const body = tabs + '<div class="tt-main" id="tt-panel" role="tabpanel" aria-labelledby="tt-tab-' + stage + '">' + '<div class="tt-mapwrap">' + map + '</div>' + ttDetails(n, w) + '</div>';
    const chk = TR.canBuy(state, sel), price = TR.cost(state, sel);
    let primary;
    if (!w.open) primary = primaryBtn('data-test="tree-buy" disabled', w.week ? 'Opens at Q' + w.quarter + ' close (week ' + w.week + ')' : w.missed ? 'Closed: the year was missed' : 'Opens at the next quarter close');
    else if (price === null) primary = primaryBtn('data-test="tree-buy" disabled', n.kind === 'tri' ? 'Unlocked' : 'At its level cap');
    else primary = primaryBtn('data-test="tree-buy" data-sv="tree-buy" data-arg="' + sel + '"' + (chk.ok ? '' : ' disabled'), chk.ok ? 'Buy ' + esc(n.name) + (n.kind !== 'tri' && TR.level(state, sel) > 0 ? ' level ' + (TR.level(state, sel) + 1) : '') + ' · ' + fmt(price)
      // 19.0: one line at every width; the unlock's name, level and what it needs are in the details panel beside it.
      : (!TR.needsMet(state, sel) ? 'Locked · ' : 'Not enough bonus · ') + fmt(price));
    const backText = sc.back && sc.back.mode === 'pm' ? ['Back to your PM', 'Your PM'] : state.phase === 'recap' && !recapHidden ? ['Back to year result', 'Year result'] : ['Back to board', 'Board'];
    return { id: 'tree', label: label, title: 'Tech tree', fill: true,
      counter: '<div class="tt-counters"><div class="tt-abil"><span class="label">Abilities</span><b data-test="tree-abilities-count">' + equippedCount() + ' / ' + AB.SLOTS + '</b></div>' +
        '<div class="tt-bank"><span class="label">Bonus bank</span><b data-test="tree-bank">' + fmt(Math.floor(state.bonusBank)) + '</b></div></div>',
      body: body,
      secondary: [secBtn('data-test="tree-back" data-sv="close" data-esc', '<span class="wide-only">' + backText[0] + '</span><span class="phone-only">' + backText[1] + '</span>'),
        secBtn('data-test="tree-abilities" data-sv="tree-abilities"', 'Abilities · ' + equippedCount() + (phone ? '/' : ' / ') + AB.SLOTS)],
      primary: primary };
  }
  function openTree(from) {
    if (!state || passive) return;
    openInfo({ mode: 'tree', tab: treeTab, sel: null, focus: 'tab', from: from });
  }
  function treeCloseKey(w) { return 'y' + state.year + 'q' + w.quarter; }
  // At a quarter close (Q1-Q3) the tree opens on its own once, over the board, when the next week is ready.
  function maybeOpenTree() {
    if (!state || passive || screen || state.issue) return;
    const w = E.treeWindow(state);
    if (!w.open || w.yearEnd || treeSeen === treeCloseKey(w)) return;
    treeSeen = treeCloseKey(w);
    reportMinimized = true; // "Back to board" goes to the board, where Start Week is
    openTree('close');
  }
  function treeAction(a, btn) {
    const arg = btn && btn.dataset.arg;
    if (a === 'tree') { const w = E.treeWindow(state); if (w.open) treeSeen = treeCloseKey(w); openTree('button'); return true; }
    if (a === 'tree-favorite') { // from "Your PM": closing the tree comes back to it
      const w = E.treeWindow(state);
      if (w.open) treeSeen = treeCloseKey(w);
      if (arg) treeTab = TR.node(arg).stage;
      openInfo({ mode: 'tree', tab: treeTab, sel: arg || null, focus: arg ? 'node' : 'tab', from: 'button' });
      return true;
    }
    if (!screen || screen.mode !== 'tree') return false;
    if (a === 'tree-tab') { treeTab = arg; setScreen(Object.assign({}, screen, { tab: arg, sel: null, focus: 'tab' })); return true; }
    if (a === 'tree-sel') { setScreen(Object.assign({}, screen, { sel: arg, focus: 'node' })); return true; }
    if (a === 'tree-abilities') { setScreen({ mode: 'tree-abilities', back: screen }); return true; }
    if (a === 'tree-buy') {
      const r = E.buyUnlock(state, arg);
      const n = TR.node(arg);
      const ab = AB.LIST.find(function (x) { return x.node === arg; });
      message = r.ok ? 'Bought ' + n.name + (n.kind !== 'tri' ? ' (level ' + r.level + ')' : '') + ' for ' + fmt(r.cost) + ' bonus passings.' +
        (ab ? (r.equipped !== undefined ? ' ' + ab.name + ' is in ability slot ' + (r.equipped + 1) + ' (key ' + (r.equipped + 1) + ').' : ' All three ability slots are full: equip ' + ab.name + ' from Abilities.') : '') : r.reason;
      setScreen(Object.assign({}, screen, { sel: arg, focus: 'buy' }));
      const b = $('dialog').querySelector('[data-test="tree-buy"]');
      if (b && b.disabled) { const node = $('dialog').querySelector('[data-tree-node="' + arg + '"]'); if (node) node.focus(); }
      return true;
    }
    return false;
  }
  $('dialog').addEventListener('click', function (ev) {
    const n = ev.target.closest && ev.target.closest('[data-tree-node]');
    if (n && screen && screen.mode === 'tree') treeAction('tree-sel', { dataset: { arg: n.dataset.treeNode } });
  });
  $('dialog').addEventListener('keydown', function (ev) {
    const n = ev.target.closest && ev.target.closest('[data-tree-node]');
    if (!n || (ev.key !== 'Enter' && ev.key !== ' ')) return;
    ev.preventDefault();
    if (!ev.repeat) treeAction('tree-sel', { dataset: { arg: n.dataset.treeNode } });
  });
  // ---------- stats and history screens ----------
  // Opening an info screen (stats, history) from the game stops a running week the way Pause does, without counting a
  // manual pause; closing the last of them resumes only if opening paused it. Friday, issues and reports are untouched.
  let infoPause = null, infoOpener = null;
  function openInfo(sc) {
    if (!screen) infoOpener = document.activeElement; // focus goes back here when the last info popup closes
    if (!screen && state && !passive) infoPause = SU.openPause(E, state, Date.now());
    if (sc.mode === 'history') { if (state && !passive) { updateHistory(Date.now(), true); persistHistory(); } else reloadHistory(); }
    sc.back = screen;
    setScreen(sc);
  }
  function closeScreen() {
    const next = screen && screen.back ? screen.back : null;
    if (!next && infoPause) { SU.closeResume(E, state, Date.now(), infoPause); infoPause = null; }
    setScreen(next);
    if (!next && infoOpener && infoOpener.isConnected && !infoOpener.closest('[inert]')) infoOpener.focus();
    if (!next) infoOpener = null;
  }
  function currentGameId() {
    if (state && !passive) return run.id;
    const sum = saved && saved.parsed.ok ? saved.parsed.envelope.run.id : null;
    return sum;
  }
  function liveMeta() {
    return { status: H.statusOf(state), seed: run.seed, seedSource: run.seedSource, build: run.build || 'unknown', custom: run.custom,
      customOptions: run.customOptions, project: projectText(run), progressLabel: SV.phaseLabel(state) };
  }
  function entryMeta(e) {
    return { status: e.status, seed: e.seed, seedSource: e.seedSource, build: e.build, custom: e.custom, customOptions: e.customOptions || [], project: projectText(e), progressLabel: e.progress.label };
  }
  function dateText(iso) { return iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '\u2014'; }
  function statsPopup(sc, back) {
    const live = sc.source === 'current' && state && !passive;
    const snap = live ? ST.snapshot(state, E) : sc.entry.stats;
    const meta = live ? liveMeta() : entryMeta(sc.entry);
    return { id: 'stats', label: 'Seed ' + esc(String(meta.seed)) + ' · Build ' + esc(meta.build) + ' · ' + esc(SU.statusLabel(meta.status)) + ' · ' + esc(meta.progressLabel) +
        (meta.custom ? ' · <b>Custom settings</b>' : ''),
      title: esc(live ? (state.runComplete ? 'Year stats' : 'Stats so far') : 'Game stats'),
      counter: live && infoPause && infoPause.autoPaused ? '<span class="label">Week</span><b>Paused</b>' : '', fill: true,
      body: tabsHtml('Stats sections', SU.TABS.map(function (t) { return [t.id, t.label]; }), sc.tab, 'stats-tab', 'stats-tab-', 'stab-', 'stats-panel') +
        '<div role="tabpanel" id="stats-panel" data-test="stats-panel" class="tab-panel" tabindex="0" aria-labelledby="stab-' + sc.tab + '">' + SU.tabHtml(sc.tab, snap, meta, PM.config) + '</div>',
      secondary: [sc.entry && !live ? secBtn('data-test="stats-play-seed" data-sv="play-seed" data-arg="' + esc(String(meta.seed)) + '"', 'Play this seed') : ''],
      primary: primaryBtn('data-test="dialog-close" data-sv="close" data-esc', back) };
  }
  function historyRow(e) {
    const cur = e.id === currentGameId();
    return '<li class="hist-row" data-test="history-game" data-game="' + esc(e.id) + '"><div><b class="status st-' + e.status.replace(' ', '-') + '">' + esc(SU.statusLabel(e.status)) + '</b>' + (cur ? ' <span class="meta">(current game)</span>' : '') +
      ' &middot; <span data-test="history-length">' + esc(PJ.runLabel(e)) + '</span> &middot; <span data-test="history-pm">' + esc(PMS.nameOf(e.pm)) + '</span> &middot; Seed ' + esc(String(e.seed)) + ' &middot; Build ' + esc(e.build) + (e.custom ? ' &middot; <span class="meta">custom settings</span>' : '') + '</div>' +
      '<div class="meta">' + esc(e.progress.label) + ' &middot; ' + SU.num(e.stats.delivery ? e.stats.delivery.yearRaw : 0) + ' raw passings &middot; started ' + esc(dateText(e.started)) + ' &middot; last played ' + esc(dateText(e.lastPlayed)) + '</div>' +
      '<div class="row-actions"><button class="mini" data-test="history-game-stats" data-sv="entry-stats" data-arg="' + esc(e.id) + '">Stats</button><button class="mini" data-test="history-game-play" data-sv="play-seed" data-arg="' + esc(String(e.seed)) + '">Play this seed</button></div></li>';
  }
  function historyPopup(sc, back) {
    let body;
    if (sc.view === 'records') {
      const recs = H.records(history);
      body = '<p class="meta">From games without custom settings. Year totals count Finished games only; ties go to the earlier game; games where a value was not tracked are skipped for that record. ' +
          'Wins in a row ends at a missed year or an Abandoned game, so abandoning a losing year does not protect a streak.</p>' +
        '<div class="tbl"><table class="st-table records"><tbody>' + recs.map(function (r) {
          return '<tr data-record="' + r.key + '"><th scope="row">' + esc(r.label) + '</th><td>' + SU.recordValue(r) + '</td><td>' + (r.entry ? 'Seed ' + esc(String(r.entry.seed)) + ' &middot; ' + esc(SU.statusLabel(r.entry.status)) +
            ' <button class="mini" data-sv="entry-stats" data-arg="' + esc(r.entry.id) + '">Stats</button><button class="mini" data-sv="play-seed" data-arg="' + esc(String(r.entry.seed)) + '">Play this seed</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    } else {
      const f = sc.filter || 'all';
      const shown = history.filter(function (e) { return f === 'all' || e.status === f; });
      body = '<div class="filters" role="group" aria-label="Show">' + [['all', 'All'], ['finished', 'Finished'], ['abandoned', 'Abandoned'], ['in progress', 'In progress']].map(function (x) {
        return '<button class="mini" data-test="history-filter-' + x[0].replace(' ', '-') + '" data-sv="history-filter" data-arg="' + x[0] + '" aria-pressed="' + (f === x[0]) + '">' + x[1] + ' (' + (x[0] === 'all' ? history.length : history.filter(function (e) { return e.status === x[0]; }).length) + ')</button>';
      }).join('') + '</div>' + (shown.length ? '<ol class="hist-list">' + shown.map(historyRow).join('') + '</ol>' : '<p>' + (history.length ? 'No games with this status.' : 'No games yet.') + '</p>');
    }
    return { id: 'history', label: 'Your last ' + H.MAX_ENTRIES + ' games in this browser, most recently played first', title: 'Game history', counter: counter('Games', String(history.length)), fill: true,
      body: (sc.error ? '<p class="form-error" role="alert">' + esc(sc.error) + '</p>' : '') + tabsHtml('History sections', [['games', 'Games'], ['records', 'Records']], sc.view, 'history-view', 'history-tab-', 'htab-', 'history-panel') +
        '<div role="tabpanel" id="history-panel" data-test="history-panel" class="tab-panel" tabindex="0" aria-labelledby="htab-' + sc.view + '">' + body + '</div>',
      secondary: [secBtn('data-test="history-clear" data-sv="clear-history"' + (history.some(function (e) { return e.id !== currentGameId(); }) ? '' : ' disabled'), 'Clear history')],
      primary: primaryBtn('data-test="dialog-close" data-sv="close" data-esc', back) };
  }
  // The Menu: Year results, Run and backup, Stage settings, as tabs. Each tab keeps the old panel's hooks: the tab button is
  // its toggle (year-results-toggle, run-panel-toggle, settings-panel-toggle), the panel its section (year-results, ...).
  const MENU_TABS = [['year', 'Year results', 'year-results'], ['run', 'Run and backup', 'run-panel'], ['settings', 'Settings and seeds', 'settings-panel']];
  function menuPopup(sc) {
    // 18.0: also opened from the start screen (sc.back). With no run open in this tab, only Run and backup works.
    const fromStart = !!startUnder(), open = !!state;
    const t = MENU_TABS.find(function (x) { return x[0] === (open ? sc.tab : 'run'); }) || MENU_TABS[0];
    const panel = t[0] === 'year' ? yearHtml() : t[0] === 'run' ? runPanelHtml() : settingsHtml();
    return { id: 'menu', label: 'Menu · ' + (open ? 'seed ' + run.seed + ' · ' : '') + 'Build ' + esc(SV.BUILD), title: 'Menu', fill: true,
      body: (sc.error ? '<p class="form-error" role="alert" data-test="menu-error">' + esc(sc.error) + '</p>' : '') + '<div class="menu-body" data-test="menu">' + tabsHtml('Menu sections', MENU_TABS, t[0], 'menu-tab', function (id) { return MENU_TABS.find(function (x) { return x[0] === id; })[2] + '-toggle'; }, 'mtab-', 'menu-panel', open ? null : ['year', 'settings']) +
        '<div role="tabpanel" id="menu-panel" data-test="' + t[2] + '" data-panel="' + t[0] + '" class="tab-panel" tabindex="0" aria-labelledby="mtab-' + t[0] + '">' + panel + '</div></div>',
      // Stats moved here from the top bar in Build 15.0 (the Tech tree button took its place).
      secondary: [secBtn('data-test="menu-stats" data-sv="menu-stats"' + (open || startStatsScreen() ? '' : ' disabled'), 'Stats'), secBtn('data-test="menu-achievements" data-sv="achievements"', 'Achievements'), fromStart ? '' : secBtn('data-test="menu-start" data-sv="menu-start"', 'Start screen')],
      primary: primaryBtn('data-test="menu-close" data-sv="close" data-esc', fromStart ? 'Back' : 'Close') };
  }
  // Clear past games; the current game's entry stays. Only the tab in control writes, so on the start screen this tab
  // takes the lock first (refused if another tab is live and in control).
  function clearHistory() {
    const keep = currentGameId();
    if (!state && store.isAvailable()) {
      if (ownerWatch && ownerWatch.live) { setScreen(Object.assign({}, screen.back, { error: 'This run is open in another tab. Clear the history there, or continue here first.' })); return; }
      store.claim();
    }
    reloadHistory();
    history = history.filter(function (e) { return e.id === keep; });
    historyDirty = true;
    if (state && !passive) persistHistory();
    else if (store.isAvailable()) { const r = store.writeHistory(JSON.stringify(H.section(history))); if (r.ok) historyDirty = false; store.release(); }
    setScreen(Object.assign({}, screen.back, { filter: 'all', error: null }));
  }
  // The start screen on page load (and again when another tab changes the save meanwhile): the board behind is redrawn
  // from the save, and a seed already typed is kept.
  function showStart(error) {
    readSaved();
    drawBackdrop();
    const was = screen && screen.mode === 'start' ? screen : null;
    // 17.1b: the seed field opens empty ("Random"); a seed already typed survives a refresh from another tab.
    setScreen({ mode: 'start', owner: ownerWatch ? ownerWatch.owner : null, error: error || null, value: was ? was.value : '' });
    watchOwner();
    if (!startIntro) sayOld(); // otherwise once the intro is over
  }
  let cameFrom = null; // the screens under the length cards the run was started from, for Back from its opening pick (openingBack)
  function beginNewRun(seed, source, length, pm) {
    if (pm === 'random') { const open = PMS.IDS.filter(function (id) { return !pmShut(id); }); pm = open[SV.randomSeed() % open.length]; }
    const r = createRun(seed === null || seed === undefined ? SV.randomSeed() : seed, seed === null || seed === undefined ? 'random' : source, length, pm);
    const step = screen && screen.mode === 'confirm-new' ? screen.back : screen, cards = step && step.mode === 'pms' ? step.back : null;
    cameFrom = cards && !state && startUnder() ? cards.back : null;
    picked = {};
    reloadHistory();
    reloadRecord();
    retireCurrent(r.run.id, Date.now());
    startRun(r.state, r.run, null, '');
    sayOld();
  }
  function loadRun(L, note) {
    cameFrom = null;
    reloadHistory();
    reloadRecord();
    startOld(L.state, L.run, L.ui, note + (L.state.phase === 'running' ? ' The week is paused: press Play to continue.' : ''));
  }
  // A backup replaces the run: retire the current one, merge the backup's history by game id (newer copy wins), then load.
  // A damaged history section never blocks the run; it is reported instead.
  // The permanent records are joined: every year of both, each once (record.js).
  function importRun(env, hist, rec) {
    const L = SV.loadEnvelope(env, Date.now());
    cameFrom = null;
    reloadHistory();
    retireCurrent(L.run.id, Date.now());
    if (hist && hist.entries.length) { history = H.merge(history, hist.entries); historyDirty = true; }
    joinRecord(rec, hist);
    startOld(L.state, L.run, L.ui, 'Backup loaded.' + (L.state.phase === 'running' ? ' The week is paused: press Play to continue.' : ''));
    if (hist && hist.present && !hist.ok) showSaveNotice('history', 'Backup loaded, but its game history was ' + (hist.entries.length ? 'only partly used: ' : 'skipped: ') + hist.reason + '.');
    else if (rec && rec.present && !rec.ok) showSaveNotice('history', 'Backup loaded, but its permanent record was ' + (rec.record.rows.length ? 'only partly used: ' : 'skipped: ') + rec.reason + '.');
  }
  // A saved game or a backup: what it has already reached is no news.
  function startOld(s, r, ui, note) {
    const iso = new Date().toISOString();
    setRecord(ACH.earn(REC.unlocks(recordWith(record, s, r, iso), iso), iso, true));
    startRun(s, r, ui, note);
    sayOld();
  }
  function joinRecord(rec, hist) {
    reloadRecord();
    let next = rec ? REC.merge(record, rec.record) : record;
    if (hist) next = REC.merge(next, REC.fromHistory(hist.entries)); // a backup from before 25.0 has only its history
    if (next !== record) { record = next; recordDirty = true; }
  }

  // Install a run in this tab: reset every piece of browser-only state (views, pointer, hover, bubbles, tooltips),
  // take control of the save and write it at once. Nothing from the old run's timers or hover carries over.
  let ticking = null;
  function startRun(newState, meta, ui, note) {
    ui = ui || {};
    // The page closes every week by itself, whatever the save says (one made outside the page may lack the setting).
    newState.config.autoWeekReport = true;
    state = newState; run = meta; window.idlePMState = state; // handy for the dev console
    passive = false; unloading = false; screen = null; screenRev++;
    message = note || '';
    replaceOffer = ui.view === 'replace' ? ui.replaceOffer : null;
    upgradeView = ui.view === 'upgrade'; upgradeSel = ui.view === 'upgrade' ? ui.upgradeSel : null;
    reportMinimized = !!ui.reportMinimized; recapHidden = !!ui.recapHidden;
    treeSeen = ui.treeSeen || null;
    lastNoticeId = state.lastIssueResult ? state.lastIssueResult.id : null; $('notice').hidden = true;
    lastBoard = ''; $('board').innerHTML = ''; lastOverlayKey = ''; lastPerks = '';
    bubbles.slice().forEach(removeBubble); autoBubbles.length = 0;
    tipHover = tipFocus = tipShown = tipDismissed = null;
    if (saveNoticeKind === 'import' || saveNoticeKind === 'history' || saveNoticeKind === 'redrawn') hideSaveNotice();
    clickWindow = []; lastTickAt = Date.now(); lastHistoryKey = null; infoPause = null;
    if (issueHold) issueHold = null;
    // A save can only stop on an unsettled Friday if the page closed mid-settlement: settle it once now.
    if (state.phase === 'friday') {
      E.endWeek(state);
      if (state.phase === 'recap' && !state.runComplete) E.continueToNextMonth(state);
    }
    // Build 15 (save.js migration 5 -> 6): the tree was redrawn; say so once, then drop the flag so the save never repeats it.
    if (state.tree && state.tree.redrawn) {
      delete state.tree.redrawn;
      showSaveNotice('redrawn', 'The tech tree was redrawn. Your upgrades carried over; any levels above a new cap were refunded.');
    }
    // Build 18 (save.js migration 8 -> 9): Window Buffer tops out at level 6; a 7th level was refunded. Said once.
    if (state.tree && state.tree.capRefund) {
      const cr = state.tree.capRefund;
      delete state.tree.capRefund;
      showSaveNotice('redrawn', 'Window Buffer now tops out at level 6. Its 7th level was refunded: ' + fmt(cr.refund) + ' bonus passings.');
    }
    store.claim();
    lastSaveKey = null;
    saveNow(Date.now());
    render();
    if (!ticking) ticking = setInterval(tick, 200);
  }

  // ---------- page load ----------
  const probe = store.probe();
  if (!probe.ok) showSaveNotice('unavailable', 'Autosave is off: this browser does not allow storage for this page (' + (probe.error || 'blocked') + '). ' +
    'The game is fully playable, but reloading or closing the tab starts over. Use Export backup (Menu, Run and backup) to keep your progress.');
  else if (url.warnings.length) showSaveNotice('url', url.warnings.join(' '));
  if (store.isAvailable()) { reloadHistory(); reloadRecord(); }
  readSaved(); earnOld();
  showStart(); // 17.1: every page load starts on the start screen, with or without a save
})();
