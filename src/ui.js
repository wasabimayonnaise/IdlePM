// Idle PM - browser rendering and input. All game rules live in engine.js / scoring.js.
(function () {
  'use strict';
  const PM = window.IdlePM;
  const E = PM.engine;
  const FB = PM.feedback;
  const SH = PM.sheet;
  const SV = PM.save;
  const ST = PM.stats, H = PM.history, SU = PM.statsui;

  // ---------- address-bar options ----------
  // ?seed=N picks the master seed (like typing it in New Run). The test options below also change the rules, so a run
  // that uses them is recorded as "custom settings".
  const params = new URLSearchParams(location.search);
  const url = { seeds: {}, custom: [], warnings: [] };
  if (params.get('week')) { url.weekSeconds = Math.max(1, Number(params.get('week'))); url.custom.push('week=' + url.weekSeconds); }
  if (params.get('issueChance')) { url.issueChance = Math.min(1, Math.max(0, Number(params.get('issueChance')))); url.custom.push('issueChance=' + url.issueChance); }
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
  function createRun(seed, seedSource) {
    const config = JSON.parse(JSON.stringify(PM.config));
    if (url.issueChance !== undefined) config.issues.chance = url.issueChance;
    config.autoWeekReport = true;
    const opts = { seed: seed, seeds: Object.assign({}, url.seeds) };
    if (url.weekSeconds) opts.weekSeconds = url.weekSeconds;
    return { state: E.newRun(config, opts), run: { id: 'run-' + Date.now().toString(36) + '-' + SV.randomSeed().toString(36), build: SV.BUILD, seed: seed,
      seedSource: seedSource, custom: url.custom.length > 0, customOptions: url.custom.slice(), startedAt: new Date().toISOString() } };
  }

  let state = null; // the live run (null on the start screen)
  let run = null;   // run identity saved beside it: seed, seed source, custom settings

  const $ = function (id) { return document.getElementById(id); };
  let message = '';
  let replaceOffer = null;
  let upgradeView = false;
  let upgradeSel = null;
  let lastNoticeId = null;
  let recapHidden = false;
  let reportMinimized = false;
  let lastBoard = '';
  let lastOverlayKey = '';

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function fmt(n) { return Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 }); }
  function stageName(id) { return state.config.stages.find(function (s) { return s.id === id; }).name; }
  function rarityBadge(d) {
    return d.rarity ? '<span class="rar rar-' + d.rarity + '">' + d.rarity + ' &middot; ' + esc(d.rarityName) + '</span>'
      : '<span class="rar rar-F">FC &middot; Scoring</span>';
  }

  // ---------- HUD and dock (static skeletons; text updated in place) ----------
  const icon = FB.icon;
  function speedButtons() {
    return PM.config.timeSpeeds.map(function (v, i) {
      // Every speed icon uses the same 23 x 16 box with its 1 to 4 triangles centred in it, so all four draw at one size.
      const x0 = (23 - 5 * (i + 1)) / 2;
      const icons = Array.from({length: i + 1}, (_, j) => '<path d="M' + (x0 + 5 * j) + ' 3v10l5-5z"/>').join('');
      return '<button data-test="speed-' + v + 'x" data-speed="' + v + '" aria-label="' + v + '× speed" aria-describedby="perk-tip" data-tip-title="' + v + '× speed" data-tip="">' +
        '<svg viewBox="0 0 23 16" aria-hidden="true">' + icons + '</svg></button>';
    }).join('');
  }
  // Top-left: the clock ring (seconds left in the week) with the month and week. Top-center: the score panel.
  // Top-right: Stats and Menu. Surplus, Crystals and the Tech tree belong to the planned economy and are not shown yet.
  // Panels sit on the drafted sheet as square frames (SH.frame, hashed from the panel's name, so the strokes never move).
  // Note balloons (.pin) are filled in by renderNotes().
  const balloonPin = function (kind) { return '<span class="pin balloon n-' + kind + '" id="b-' + kind + '" data-test="note-balloon" data-note="' + kind + '" aria-hidden="true" hidden></span>'; };
  $('hud').innerHTML =
    '<div class="clock-hud framed">' + SH.frame('clock') + '<div class="ring" id="h-ring"><svg viewBox="0 0 64 64" aria-hidden="true"><circle class="track" cx="32" cy="32" r="27" fill="none" stroke-width="8"/>' +
    '<circle class="fill" id="h-ring-fill" cx="32" cy="32" r="27" fill="none" stroke-width="8" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0"/></svg>' +
    '<div class="ring-center" id="h-time"></div></div>' +
    '<div><div id="h-week" data-test="hud-week"><span class="month" id="h-month"></span><span class="sr-only"> - </span><span class="hud-data" id="h-weekline"></span></div>' +
    '<div id="h-day" data-test="hud-clock"></div></div></div>' +
    '<div class="score framed" id="h-score">' + SH.frame('score') + balloonPin('goal') + '<div class="score-head"><span class="label" id="h-target-label"></span><span class="label">Goal <span id="h-target"></span></span></div>' +
    '<div class="score-row"><div class="score-chip raw"><b id="h-raw"></b><span class="label">Raw</span></div><span class="score-op" aria-hidden="true">+</span>' +
    '<div class="score-chip bonus"><b id="h-bonus"></b><span class="label">Bonus</span></div><span class="score-op" aria-hidden="true">=</span>' +
    '<div class="score-chip total"><b id="h-credit"></b><span class="label">Goal credit</span></div></div>' +
    '<div class="goalbar" id="h-goalbar" data-test="goal-bar" tabindex="0" role="progressbar" aria-valuemin="0" aria-describedby="perk-tip"><span id="h-bar"></span></div></div>' +
    '<div class="hud-right"><section class="notes framed" id="notes" data-test="general-notes" aria-labelledby="notes-title" hidden>' + SH.frame('notes') +
    '<h2 class="label" id="notes-title">General notes</h2><ol id="notes-list"></ol></section><div class="hud-buttons"><button id="h-stats" class="ghost" data-test="stats-button">Stats</button>' +
    '<button id="h-menu" class="ghost" data-test="menu-button" aria-expanded="false" aria-controls="menu">Menu</button></div><div id="h-msg" role="status"></div></div>';
  // Bottom-right dock: Pause, the four speed steps and the phase button.
  $('dock').innerHTML = SH.frame('dock') + balloonPin('report') + '<button id="h-pause" data-test="pause"></button>' +
    '<div id="h-speeds" role="group" aria-label="Simulation speed">' + speedButtons() + '</div>' +
    '<button id="h-action" data-test="main-action"></button>';
  // Title block: Project, Sheet (month · week), Scale (speed) and Build with the revision triangle. aria-hidden: it repeats
  // what the HUD, the dock and the Menu already say.
  $('titleblock').innerHTML = SH.frame('titleblock', { pencil: true }) +
    '<div class="tb wide"><span class="tb-k">Project</span><span class="tb-v">IDLE PM</span></div>' +
    '<div class="tb sep"><span class="tb-k">Sheet</span><span class="tb-v" id="tb-sheet" data-test="title-sheet"></span></div>' +
    '<div class="tb sep"><span class="tb-k">Scale</span><span class="tb-v" id="tb-scale" data-test="title-scale"></span></div>' +
    '<div class="tb"><span class="tb-k">Build</span><span class="tb-v" data-test="title-build"><svg viewBox="0 0 14 12"><path d="M7 1 L13 11 H1 Z" fill="none" stroke="var(--warn)" stroke-width="1.2"/></svg>' +
    esc(SV.BUILD) + '</span></div>';

  // Menu drawer: Year results and the testing panels (run, autosave and backup; stage settings and seeds).
  function setMenu(open, refocus) {
    $('menu').hidden = !open;
    $('h-menu').setAttribute('aria-expanded', String(open));
    if (open) $('menu-close').focus(); else if (refocus) $('h-menu').focus();
  }
  $('h-menu').addEventListener('click', function () { setMenu($('menu').hidden, true); });
  $('menu-close').addEventListener('click', function () { setMenu(false, true); });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !$('menu').hidden && $('overlay').hidden) { setMenu(false, true); ev.preventDefault(); }
  });

  $('h-action').addEventListener('click', function () {
    if (!state) return;
    message = '';
    if (state.phase === 'recap') recapHidden = false;
    else if (hasReport()) reportMinimized = false;
    else if (state.phase === 'ready') E.startWeek(state, Date.now());
    render();
  });
  $('h-speeds').addEventListener('click', function (ev) {
    const btn = ev.target.closest('[data-speed]');
    if (btn && state) { E.setTimeSpeed(state, Number(btn.dataset.speed), Date.now()); render(); }
  });
  $('h-stats').addEventListener('click', function () { if (state && !passive) openInfo({ mode: 'stats', tab: 'overview', source: 'current' }); });
  function hasReport() { return !!state && (state.phase === 'draft' || (state.phase === 'ready' && state.settlements.length > 0)); }
  $('h-pause').addEventListener('click', function () {
    if (!state) return;
    const pausing = !state.paused;
    const r = pausing ? E.pause(state, Date.now()) : E.resume(state, Date.now());
    if (r.ok && pausing) ST.onPause(state); // manual pauses only (Pause button, Pause to reorder)
    message = r.ok ? '' : r.reason;
    render();
  });

  let lastPauseKey = '';
  function renderHud() {
    $('h-speeds').querySelectorAll('[data-speed]').forEach(function (b) {
      b.setAttribute('aria-pressed', Number(b.dataset.speed) === state.timeSpeed);
      const tip = 'A week lasts ' + fmt(state.config.weekSeconds / Number(b.dataset.speed)) + ' real seconds at this speed.';
      if (b.dataset.tip !== tip) b.dataset.tip = tip;
      b.disabled = !!state.issue || !['ready','running'].includes(state.phase);
    });
    const c = E.clockView(state);
    const m = E.monthView(state);
    const notStarted = state.phase === 'ready' || state.phase === 'opening';
    $('h-month').textContent = m.name;
    $('h-weekline').textContent = 'Week ' + m.weekOfMonth + ' of ' + m.weeksInMonth;
    const day = notStarted ? 'Mon 08:00 · not started' : String(c.day).replace(/^([A-Za-z]{3})[A-Za-z]*/, '$1');
    $('h-day').innerHTML = esc(day) + (state.paused ? ' <span class="paused-tag">PAUSED</span>' : state.issue ? ' <span class="paused-tag">ISSUE</span>' : '');
    // Ring: the share of the week still to run; seconds left (real time at this speed) in the middle, ❚❚ while paused.
    const ring = $('h-ring');
    ring.classList.toggle('paused', !!state.paused);
    ring.classList.toggle('issue', !!state.issue && !state.paused);
    $('h-ring-fill').setAttribute('stroke-dashoffset', (c.fraction * 100).toFixed(2));
    const secs = Math.ceil(c.remainingMs / (1000 * state.timeSpeed)) + 's';
    const center = state.paused ? icon('pause') + '<span class="sr-only">Paused, ' + secs + ' left</span>' : esc(secs);
    if ($('h-time').innerHTML !== center) $('h-time').innerHTML = center;
    // Score panel: this month's raw passings + bonus credit = goal credit, against the month's base goal.
    // Bonus is goal credit minus raw passings (milestone-perk credit and scoring-card multipliers), as in each settlement.
    const raw = state.totals.rawPassings, credit = state.totals.goalCredit, bonus = credit - raw;
    $('h-target-label').textContent = m.name + ' goal credit';
    $('h-target').textContent = fmt(m.target);
    $('h-raw').textContent = fmt(raw);
    $('h-bonus').textContent = (bonus < 0 ? '−' + fmt(-bonus) : fmt(bonus));
    $('h-credit').textContent = fmt(credit);
    const pct = m.target > 0 ? Math.min(100, 100 * credit / m.target) : 0;
    $('h-bar').style.width = pct.toFixed(1) + '%';
    const bar = $('h-goalbar');
    bar.setAttribute('aria-valuemax', String(m.target));
    bar.setAttribute('aria-valuenow', String(credit));
    bar.setAttribute('aria-label', m.name + ' goal credit ' + fmt(credit) + ' of ' + fmt(m.target) + ' base goal');
    bar.dataset.tipTitle = m.name + ': ' + fmt(credit) + ' / ' + fmt(m.target) + ' goal credit (' + Math.floor(pct) + '%)';
    bar.dataset.tip = 'Raw passings ' + fmt(raw) + ' + bonus credit ' + (bonus < 0 ? '−' + fmt(-bonus) : fmt(bonus)) + ' = goal credit ' + fmt(credit) + '.|' +
      rawPlan(m, false).replace(/<[^>]+>/g, '') + '|A month is met on goal credit; tokens and the annual goal count raw passings only.';
    if ($('h-msg').textContent !== message) $('h-msg').textContent = message;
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
    btn.textContent = hasReport() ? 'Open week report' : labels[state.phase];
    btn.disabled = !(hasReport() || state.phase === 'ready' || (state.phase === 'recap' && recapHidden));
    btn.classList.toggle('cue', hasReport() && reportMinimized);
    // Title block: Sheet = month · week of month, Scale = the current speed. It sits left of the dock and steps aside
    // (hidden) when the perk hand reaches it.
    const sheetText = m.name.slice(0, 3).toUpperCase() + '·' + m.weekOfMonth, scaleText = state.timeSpeed + '×';
    if ($('tb-sheet').textContent !== sheetText) $('tb-sheet').textContent = sheetText;
    if ($('tb-scale').textContent !== scaleText) $('tb-scale').textContent = scaleText;
    const dockW = $('dock').offsetWidth + 'px';
    if ($('app').style.getPropertyValue('--dock-w') !== dockW) $('app').style.setProperty('--dock-w', dockW);
    const tb = $('titleblock');
    if (getComputedStyle(tb).position === 'fixed') {
      const cramped = $('perks').getBoundingClientRect().right + 12 > $('dock').getBoundingClientRect().left - 16 - tb.offsetWidth;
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
  function computeNotes(model) {
    const m = E.monthView(state);
    const issueJob = state.issue ? state.issue.jobId : null;
    const last = state.settlements[state.settlements.length - 1]; // the week report's week (the draft follows it)
    notes = SH.notes({
      issue: issueJob ? { jobId: issueJob, title: state.issue.title } : null,
      neck: model.neck ? { name: model.neck.st.name, queued: model.neck.order.length } : null,
      report: state.phase === 'draft' && last ? { label: state.config.months[Math.floor((last.week - 1) / state.config.weeksPerMonth)].name + ' week ' + ((last.week - 1) % state.config.weeksPerMonth + 1) } : null,
      goal: m.target > 0 && E.monthMet(state.totals.goalCredit, m.target) ? { month: m.name, credit: state.totals.goalCredit, target: m.target } : null,
      tokens: state.tokens >= state.config.rerolls.maxTokens ? { n: state.tokens, max: state.config.rerolls.maxTokens } : null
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
    return '<span class="chip ' + (cls || '') + '" tabindex="0" aria-describedby="perk-tip" data-perk="' + esc(card.familyId) +
      '" data-rarity="' + esc(card.rarity || '') + '" data-slot="' + (slot || 'permanent') + '"' + (week ? ' data-week="' + week + '"' : '') + '>' +
      (d.rarity ? '[' + d.rarity + '] ' : '[FC] ') + esc(d.name) + '</span>';
  }
  // Perk hand (bottom-left): permanent perks as fanned cards with dashed empty slots, the token pips, then smaller
  // cards for one-shots (this week, next week). Each card keeps the perk tooltip (hover or focus).
  function handCard(card, slot, small) {
    const d = E.describeCard(state, card);
    const label = small ? (slot === 'next' ? 'Next week' : 'This week') : d.rarity ? d.rarityName : '[FC]';
    return '<span class="chip r-' + (d.rarity || 'F') + (small ? ' small' : '') + '" tabindex="0" role="img" aria-label="' + esc(label + ' perk: ' + d.name) +
      '" aria-describedby="perk-tip" data-perk="' + esc(card.familyId) + '" data-rarity="' + esc(card.rarity || '') + '" data-slot="' + slot + '">' +
      '<span class="rar-label" aria-hidden="true">' + esc(label) + '</span><span class="perk-name" aria-hidden="true">' + esc(d.name) + '</span></span>';
  }
  function pips(used, total, cls) {
    let html = '';
    for (let i = 0; i < total; i++) html += '<span class="pip' + (i < used ? '' : ' free') + (cls ? ' ' + cls : '') + '"></span>';
    return html;
  }
  let lastPerks = '';
  function renderPerks() {
    const max = state.config.maxPermanentPerks;
    let html = '<div class="hand">';
    for (let i = 0; i < max; i++) html += state.equipped[i] ? handCard(state.equipped[i], 'permanent', false) : '<span class="chip empty" aria-hidden="true"></span>';
    const maxTokens = state.config.rerolls.maxTokens;
    html += '</div><div class="hand-info"><span class="label">Perks ' + state.equipped.length + '/' + max + '</span>' +
      '<span class="label tokens" role="img" aria-label="Tokens ' + state.tokens + ' of ' + maxTokens + '">Tokens ' + pips(state.tokens, maxTokens) + balloon('tokens') + '</span>' +
      '<span class="label rules" tabindex="0" aria-describedby="perk-tip" data-tip-title="Stacking rules" data-tip="Speed % bonuses on a stage add together.|Each card family can be held once.|' +
      'Scoring: milestone credit and Same Hub pair (job level) first, then weekly multipliers, then round once.">Stacking rules</span></div>';
    const one = state.activeWeekCards.map(function (c) { return handCard(c, 'active', true); })
      .concat(state.nextWeekCards.map(function (c) { return handCard(c, 'next', true); }));
    if (one.length) html += '<div class="hand small-cards" aria-label="One-shot perks">' + one.join('') + '</div>';
    // Rebuild only on change, so a hovered or focused card survives the 200 ms clock refresh.
    if (html === lastPerks) return;
    const bar = $('perks');
    const had = bar.contains(document.activeElement) && document.activeElement.dataset.perk ? document.activeElement : null;
    bar.innerHTML = html;
    lastPerks = html;
    if (had) {
      const again = bar.querySelector('.chip[data-slot="' + had.dataset.slot + '"][data-perk="' + had.dataset.perk + '"]');
      if (again) again.focus();
    }
  }

  // Compact Year Results view; re-rendered only when a month closes so its open/closed state sticks.
  let lastYearKey = -1;
  function renderYear() {
    if (state.monthResults.length === lastYearKey) return;
    lastYearKey = state.monthResults.length;
    const met = state.monthResults.filter(function (r) { return r.met; }).length;
    $('year-summary').textContent = 'Year results: ' + state.monthResults.length + ' of ' + state.config.months.length + ' months closed, ' + met + ' met';
    $('year-body').innerHTML = state.monthResults.length ? monthsTable() : '<p>No month has closed yet.</p>';
  }

  // ---------- board ----------
  const STATION = { ce: 'CAP', design: 'DES', permit: 'PER', construction: 'CON', activation: 'ACT' };
  const openQueues = new Set(); // stages whose queue deck is expanded into the reorder list (view state only)
  // Everything a tile no longer shows: tags, housing scope and passings, permits and exposure. Lines are split on '|'.
  function jobTip(job, v, fu, stageId) {
    const lines = [];
    lines.push(fu.available ? 'Click, or press Space or Enter, to follow up.' + (fu.autoHz ? ' Crew Check-In: hover for ' + fu.autoHz + ' autoclicks/s.' : '') : 'Follow Up: ' + (fu.reason || 'unavailable.'));
    const est = job.scoped && !job.scopeRevealed;
    lines.push(fmt(job.passings) + (est ? ' estimated passings' : ' passings') + ' · ' + job.housings + (job.housings === 1 ? ' housing' : ' housings') + ' · ' + job.hub);
    const tags = [];
    if (est) tags.push('Scope pending', 'Permits not reviewed');
    if (job.permitRequired === false) tags.push('No permit');
    if (job.complexity) tags.push(job.complexity);
    if (job.reserveIntake) tags.push('Reserve intake');
    const order = E.queueOrder(state, stageId), q = order.indexOf(job);
    if (q >= 0) tags.push('Queue #' + (q + 1));
    if (tags.length) lines.push('Tags: ' + tags.join(', '));
    if (job.h) lines.push(v.done + '/' + job.housings + ' ' + (stageId === 'construction' ? 'built' : 'activated') + ' · ' + v.active + ' active · ' + v.queued + ' queued');
    if (job.housingDetails && job.scopeRevealed) {
      job.housingDetails.forEach(function (h, i) { lines.push('H' + (i + 1) + ': ' + fmt(h.passings) + ' passings, ' + (h.scope.length ? h.scope.join(', ') : 'basic field work only')); });
      lines.push((job.permitRequired ? (job.permits ? 'Permits: ' + job.permits.join(', ') : 'Permit required') : 'No permit required') + ' · ' +
        (job.exposure > 1 ? 'elevated issue exposure' : 'standard issue exposure'));
    }
    return esc(lines.join('|'));
  }
  // JobTile: the whole tile is the Follow Up button (aria-disabled, not disabled, so it stays focusable and keeps its tooltip
  // while Follow Up is unavailable). ID and passings, name · hub, one bar segment per unit of work, one status line.
  // One card per Job: a Job with some housings active and others waiting is this one tile; its waiting housings are empty,
  // dimmed segments, its status gives their count and queue position, and while the queue can be reordered it gets the grip.
  function jobCard(job, stageId, order, canMove) {
    const v = E.jobView(state, job);
    const fu = E.followUpView(state, job.id);
    const est = job.scoped && !job.scopeRevealed;
    const qpos = v.queued > 0 ? order.indexOf(job) + 1 : 0;
    const waiting = qpos ? { count: v.queued, pos: qpos } : null;
    const st = FB.tileStatus(job, fu.autoHz, !!state.issue && state.issue.jobId === job.id, waiting);
    const left = waiting ? '' : job.h ? '<span>' + v.done + '/' + job.housings + ' ' + (stageId === 'construction' ? 'built' : 'activated') + '</span>'
      : pips(job.housings, job.housings);
    const movable = !!waiting && canMove;
    const segs = v.units.map(function (u) {
      const pct = u.done ? 100 : Math.min(100, 100 * u.progress / u.work);
      return '<span class="seg' + (u.done ? ' done' : u.active ? '' : ' idle') + '"><i style="width:' + pct.toFixed(1) + '%"></i></span>';
    }).join('');
    return '<div class="job' + (movable ? ' has-grip" data-queue-item="' + esc(job.id) : '') + '" data-test="job" data-job="' + esc(job.id) + '"><button type="button" class="job-follow tile' + (movable ? ' has-grip' : '') + '" data-test="job-follow" data-follow-up="' + esc(job.id) +
      '" data-follow-stage="' + esc(stageId) + '" aria-label="Follow Up on ' + esc(job.id + ', ' + fmt(job.passings) + (est ? ' estimated' : '') + ' passings, ' + job.name + ', ' + job.hub) +
      (st ? ', ' + esc(st.text) : '') + '" aria-describedby="perk-tip"' + (fu.available ? '' : ' aria-disabled="true"') +
      ' data-tip-title="' + esc(job.id + ' · ' + job.name) + '" data-tip="' + jobTip(job, v, fu, stageId) + '">' +
      '<span class="t-top"><span class="tile-id">' + esc(job.id) + '</span><span class="tile-number">' + fmt(job.passings) + (est ? '<small>est</small>' : '') + '</span></span>' +
      '<span class="t-name">' + esc(job.name) + ' · ' + esc(job.hub) + '</span>' +
      '<span class="t-bars">' + segs + '</span>' +
      '<span class="t-foot">' + left + (st ? '<span class="t-status s-' + st.kind + '">' + esc(st.text) + '</span>' : '') + '</span></button>' +
      (movable ? grip(job, qpos, order.length) : '') + (state.issue && state.issue.jobId === job.id ? balloon('issue', true) : '') + '</div>';
  }
  // The drag grip (a 3 x 3 dot square): drag it to move the Job in its stage's queue, or focus it and use Up, Down and Home.
  function grip(job, pos, len) {
    return '<button type="button" class="grip" data-test="queue-grip" data-grip="' + esc(job.id) + '" aria-label="Reorder ' + esc(job.id) + ', queue position ' + pos + ' of ' + len +
      '" aria-describedby="queue-help"><span class="grip-dots" aria-hidden="true"></span></button>';
  }
  // A queued Job (no housing active): a compact, dimmed tile (not a Follow Up button) with its queue number, ID, passings and
  // name · hub. While the queue can be reordered it gets the grip at its left edge (the tile keeps its height).
  function queueTile(job, stageId, pos, canMove, len) {
    const est = job.scoped && !job.scopeRevealed;
    return '<div class="qtile' + (canMove ? ' has-grip' : '') + '" data-test="queue-job" data-job="' + esc(job.id) + '"' + (canMove ? ' data-queue-item="' + esc(job.id) + '"' : '') +
      ' data-tip-title="' + esc('Queue #' + pos + ': ' + job.id + ' · ' + job.name) +
      '" data-tip="' + esc(fmt(job.passings) + (est ? ' estimated passings' : ' passings') + ' · ' + job.housings + (job.housings === 1 ? ' housing' : ' housings') + ' · ' + job.hub +
      (est ? '|Scope pending' : job.complexity ? '|' + job.complexity : '')) + '">' + (canMove ? grip(job, pos, len) : '') +
      '<span class="q-top"><span class="q-num">#' + pos + '</span><span class="tile-id">' + esc(job.id) + '</span><span class="q-pass">' + fmt(job.passings) + (est ? '<small>est</small>' : '') + '</span></span>' +
      '<span class="t-name">' + esc(job.name) + ' · ' + esc(job.hub) + '</span></div>';
  }
  // How tall the troughs are: from their top down to just above the perk hand and dock (or the window's bottom when those
  // sit in the page flow on narrow screens). Measured from the last render; element heights are cached by kind.
  const sizes = { tile: 90, slot: 38, deck: 46, q: 46, divider: 14 };
  function troughHeight() {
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
    $('board').querySelectorAll('.tile').forEach(function (t) { sizes.tile = Math.max(t.offsetHeight, 40); });
    const q = $('board').querySelector('.qtile'), dv = $('board').querySelector('.q-divider');
    if (q) sizes.q = q.offsetHeight;
    if (dv) sizes.divider = dv.offsetHeight;
    return Math.max(0, Math.round(bottom - top));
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
    let neck = null;
    cols.forEach(function (c) { if (c.free === 0 && c.order.length && (!neck || c.order.length > neck.order.length)) neck = c; });
    return { cols: cols, neck: neck };
  }
  function renderBoard(model) {
    if (drag) return;
    const canMove = E.canReorder(state);
    const cols = model.cols, neck = model.neck;
    const measured = troughHeight();
    const H = measured === null ? Math.max(240, window.innerHeight - 420) : Math.max(240, measured);
    if ($('board').style.getPropertyValue('--trough-h') !== H + 'px') $('board').style.setProperty('--trough-h', H + 'px');
    let html = '';
    cols.forEach(function (c) {
      const st = c.st;
      const speedPct = E.perk(state, 'speed', st.id);
      const unit = st.level === 'job' ? 'Job' : 'housing';
      html += '<section class="col' + (c === neck ? ' bottleneck' : '') + '" data-test="stage-' + st.id + '" data-stage="' + st.id + '"><div class="col-head">' +
        '<span class="badge" aria-hidden="true">' + SH.compass(st.id) + STATION[st.id] + (c === neck ? balloon('neck', true) : '') + '</span><h2>' + esc(st.name) + '</h2>' +
        '<div class="slots label"><span aria-hidden="true">' + pips(c.used, c.slots) + '</span>' + (c.free === 0 ? ' FULL' : '') + ' · ' + (unit === 'housing' ? 'housing · ' : '') +
        '×' + fmt(st.speed) + (speedPct ? ' +' + speedPct + '%' : '') +
        '<span class="sr-only">: ' + c.used + ' of ' + c.slots + ' ' + unit + ' slots in use' + (c === neck ? ', bottleneck' : '') + '</span></div></div>';
      html += '<div class="trough stage-work">' + SH.frame('trough-' + st.id);
      html += c.active.map(function (j) { return jobCard(j, st.id, c.order, canMove); }).join('');
      const slotsShown = Math.min(c.free, 8);
      for (let i = 0; i < slotsShown; i++) html += '<div class="slot-open label" aria-hidden="true">open slot</div>';
      // The divider between the active area and the queue (dropping a dragged Job above it means "plays next").
      html += '<div class="q-divider" data-test="queue-divider"><span class="label">Queue</span></div>';
      // Queued tiles are the Jobs with no housing active; partly active Jobs stay on their one active tile.
      const waitingOnly = c.order.filter(function (j) { return E.activeCount(j) === 0; });
      const pos = function (j) { return c.order.indexOf(j) + 1; };
      const n = waitingOnly.length;
      if (n) {
        // Queued tiles in queue order, as many as fit; the rest go into the deck (N = the hidden count).
        const gap = 8, budget = H - 20 + gap;
        const fixedH = c.active.length * (sizes.tile + gap) + slotsShown * (sizes.slot + gap) + sizes.divider + gap;
        const qh = sizes.q + gap;
        let shown = fixedH + n * qh <= budget ? n : Math.max(0, Math.floor((budget - fixedH - (sizes.deck + gap)) / qh));
        const hidden = n - shown;
        if (shown) html += '<div class="queue-tiles">' + waitingOnly.slice(0, shown).map(function (j) { return queueTile(j, st.id, pos(j), canMove, c.order.length); }).join('') + '</div>';
        if (hidden) {
          const open = openQueues.has(st.id);
          html += '<button type="button" class="deck" data-test="queue-deck" data-queue-toggle="' + st.id + '" aria-expanded="' + open + '" aria-label="Queue: ' + hidden + ' more waiting. ' +
            (open ? 'Hide them' : 'Show them' + (canMove ? ' to reorder' : '')) + '">' +
            (hidden > 2 ? '<span class="card-back b2"></span>' : '') + (hidden > 1 ? '<span class="card-back b1"></span>' : '') +
            '<span class="card-face">QUEUE +' + hidden + '</span></button>';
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
    const total = cleared.reduce(function (s, j) { return s + j.passings; }, 0);
    html += '<section class="col cleared" data-test="stage-cleared" data-stage="cleared"><div class="col-head"><span class="badge" aria-hidden="true">' + SH.compass('cleared') + icon('target') + '</span>' +
      '<h2>Cleared this week</h2><div class="label">Settles Friday</div></div>';
    html += '<div class="bin">' + SH.frame('trough-cleared') + '<div class="bin-total' + (total ? '' : ' zero') + '">' + fmt(total) + '</div><div class="label">week raw · ' + cleared.length + (cleared.length === 1 ? ' Job' : ' Jobs') + '</div>' +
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
                ['class', 'aria-disabled', 'aria-label', 'data-tip', 'data-tip-title', 'data-follow-stage'].forEach(function (a) {
                  const v = child.getAttribute(a);
                  if (v === null) old.removeAttribute(a); else if (old.getAttribute(a) !== v) old.setAttribute(a, v);
                });
                if (old.innerHTML !== child.innerHTML) old.innerHTML = child.innerHTML;
              } else if (!old) el.append(child);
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
  }

  // ---------- the drafted sheet (one SVG behind the page) ----------
  // Geometry is measured from the board as it stands (rounded to half pixels by SH.sheetSvg), and the irregular line ends
  // are hashed from fixed ids, so the markup is identical from one refresh to the next until the layout itself changes.
  // Construction lines, centre lines and the dimension follow the desktop board; narrow screens keep only the border and marks.
  let lastSheet = '';
  function renderSheet(model) {
    const app = $('app'), a = app.getBoundingClientRect();
    const g = { w: app.offsetWidth, h: app.offsetHeight };
    const badges = Array.from($('board').querySelectorAll('.col .badge'));
    const tr = $('board').querySelector('.trough'), score = $('h-score');
    if (getComputedStyle($('perks')).position === 'fixed' && tr && badges.length) {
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

  $('board').addEventListener('click', function (ev) {
    const follow = ev.target.closest('[data-follow-up]');
    if (follow && $('overlay').hidden) {
      const r = E.followUp(state, follow.dataset.followUp, Date.now(), follow.dataset.followStage);
      message = r.ok ? '' : r.reason; // success feedback is the pop; failure reasons stay in the status line
      if (r.ok) {
        ST.onFollowUp(state, ev.detail === 0 ? 'keyboard' : 'mouse', r.workDays, Date.now(), clickWindow); // detail 0: Space/Enter
        // Position before render(): a finished stage can move the card to another column.
        const text = FB.creditLabel(r.workDays);
        if (ev.detail === 0) bubbleAtCard(follow, text); // keyboard Space/Enter (or a scripted click)
        else showBubble(text, ev.clientX, ev.clientY);
      }
      render();
      return;
    }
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
  // events with capture, so a mouse, pen or (later) touch all work; Escape or a cancelled pointer puts everything back.
  $('board').addEventListener('pointerdown', function (ev) {
    const g = ev.target.closest('[data-grip]');
    if (!g || drag || ev.button !== 0 || !state || !E.canReorder(state)) return;
    const item = g.closest('[data-queue-item]'), col = g.closest('[data-stage]');
    if (!item || !col) return;
    ev.preventDefault();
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
    try { g.setPointerCapture(ev.pointerId); } catch (e) { /* the pointer is already gone */ }
    drag = { id: g.dataset.grip, stage: col.dataset.stage, col: col, grip: g, item: item, ghost: ghost, line: line, x0: ev.clientX, y0: ev.clientY, pointerId: ev.pointerId, moved: false, target: null };
    syncTip();
  });
  $('board').addEventListener('pointermove', function (ev) {
    if (!drag || ev.pointerId !== drag.pointerId) return;
    const dx = ev.clientX - drag.x0, dy = ev.clientY - drag.y0;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    drag.moved = true;
    drag.ghost.style.transform = 'translate(' + dx + 'px,' + dy + 'px) rotate(-1.5deg)';
    // Where the Job would land, as a queue index (to). Above the divider (over the active area) means the front of the queue:
    // it plays next, once a slot frees up. Below it, the gap between queued tiles under the pointer. A drop that would change
    // nothing shows no indicator.
    const cr = drag.col.getBoundingClientRect();
    const none = function () { drag.target = null; drag.line.hidden = true; };
    if (ev.clientX < cr.left - 24 || ev.clientX > cr.right + 24) { none(); return; } // only within this stage
    const order = E.queueOrder(state, drag.stage).map(function (j) { return j.id; });
    const from = order.indexOf(drag.id), rest = order.filter(function (id) { return id !== drag.id; });
    const db = drag.col.querySelector('.q-divider').getBoundingClientRect();
    let to, top, left = db.left, width = db.width, label = '';
    if (ev.clientY < db.bottom) { to = 0; top = db.bottom + 4; label = 'plays next'; }
    else {
      const items = Array.from(drag.col.querySelectorAll('.qtile[data-queue-item]')).filter(function (el) { return el !== drag.item; });
      if (!items.length) { none(); return; }
      let i = items.findIndex(function (el) { const b = el.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
      if (i < 0) i = items.length;
      const ref = items[Math.min(i, items.length - 1)].getBoundingClientRect();
      to = i < items.length ? rest.indexOf(items[i].dataset.queueItem) : rest.indexOf(items[items.length - 1].dataset.queueItem) + 1;
      top = i < items.length ? ref.top - 4 : ref.bottom + 4;
      left = ref.left; width = ref.width;
    }
    if (to === from || to < 0) { none(); return; }
    drag.target = { to: to };
    drag.line.hidden = false;
    if (label) drag.line.dataset.label = label; else delete drag.line.dataset.label;
    drag.line.style.cssText = 'left:' + left + 'px;width:' + width + 'px;top:' + Math.round(top - 1.5) + 'px';
  });
  function endDrag(apply) {
    const d = drag;
    if (!d) return;
    drag = null;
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

  // ---------- overlay (single dialog: issue, settlement + draft, perk replacement, recap) ----------
  function overlayMode() {
    if (screen) return screen.mode;
    if (!state) return null;
    if (state.issue) return 'issue';
    if (state.phase === 'opening') return 'opening';
    if (hasReport() && reportMinimized) return null;
    if (state.phase === 'ready' && hasReport()) return 'week-ready';
    if (state.phase === 'draft') return replaceOffer !== null ? 'replace' : upgradeView ? 'upgrade' : 'draft';
    if (state.phase === 'recap' && !recapHidden) return 'recap';
    return null;
  }

  function resultBadge(r) {
    return '<b class="result ' + (r.met ? 'met">MET' : 'missed">MISSED by ' + fmt(r.target - r.goalCredit)) + '</b>';
  }

  function settlementSummary(s) {
    const i = Math.floor((s.week - 1) / state.config.weeksPerMonth);
    const m = state.config.months[i];
    const closed = state.monthResults[i];
    const credit = closed ? closed.goalCredit : state.totals.goalCredit;
    return '<div class="kpis">' +
      '<div class="kpi"><span>Raw passings (week ' + ((s.week - 1) % state.config.weeksPerMonth + 1) + ')</span><b>' + fmt(s.rawPassings) + '</b></div>' +
      '<div class="kpi"><span>Bonus credit</span><b>' + (s.bonusCredit >= 0 ? '+' : '') + fmt(s.bonusCredit) + '</b></div>' +
      '<div class="kpi"><span>Goal credit (week)</span><b>' + fmt(s.goalCredit) + '</b></div>' +
      '<div class="kpi"><span>' + esc(m.name) + ' to date: goal credit / base goal</span><b>' + fmt(credit) + ' / ' + fmt(m.target) + '</b></div></div>';
  }
  function settlementDetails(s) {
    let html = '<details><summary>Settlement details: ' + s.lines.length + ' Job(s) cleared, bonuses applied</summary><div class="details-scroll">';
    if (!s.lines.length) html += '<p>No Jobs cleared this week.</p>';
    else {
      html += '<table><tr><th>Job</th><th>Hub</th><th class="num">Raw passings</th><th>Job-level bonuses applied</th><th class="num">Credit</th></tr>';
      s.lines.forEach(function (l) {
        html += '<tr><td>' + esc(l.jobId) + ' ' + esc(l.name) + '</td><td>' + esc(l.hub) + '</td><td class="num">' + fmt(l.raw) + '</td><td>' +
          (l.bonuses.map(function (b) { return esc(b.label); }).join(', ') || '-') + '</td><td class="num">' + fmt(l.credit) + '</td></tr>';
      });
      html += '<tr><td colspan="2"><b>Job-level subtotal</b></td><td class="num">' + fmt(s.rawPassings) + '</td><td></td><td class="num">' + fmt(s.jobLevelCredit) + '</td></tr></table>';
    }
    s.weeklyBonuses.forEach(function (b) { html += '<p>Weekly: ' + esc(b.label) + ' - ' + (b.applied ? 'APPLIED' : 'not applied') + ' (' + esc(b.reason) + ')</p>'; });
    s.notApplied.forEach(function (b) { html += '<p>Job-level: ' + esc(b.label) + ' - not applied (' + esc(b.reason) + ')</p>'; });
    html += '<p>Week goal credit, rounded once: <b>' + fmt(s.goalCredit) + '</b>.</p>';
    return html + '</div></details>';
  }

  function cardHtml(card, i, attr) {
    const d = E.describeCard(state, card);
    const full = state.equipped.length >= state.config.maxPermanentPerks && d.duration === 'Permanent perk';
    return '<div class="card c-' + (d.rarity || 'F') + '"><div class="head"><span>' + esc(d.stage) + '</span>' + rarityBadge(d) + '</div>' +
      '<b>' + esc(d.name) + '</b><div class="eff">' + esc(d.effect) + '</div>' +
      '<div class="meta">Trigger: ' + esc(d.trigger) + '</div><div class="meta">Duration: ' + esc(d.duration) + '</div>' +
      '<button data-test="' + (attr === 'opening' ? 'opening-pick' : 'draft-pick') + '" data-' + (attr || 'pick') + '="' + i + '">' + (full ? 'Take (replace a perk)' : 'Take') + '</button></div>';
  }

  function pushGroupsHtml(r) {
    if (!r.pushGroups.length) return '<p>No unfinished Jobs.</p>';
    return '<p>Grouped by current milestone. A large group is a clue, not proof of a bottleneck.</p>' + r.pushGroups.map(function (g) {
      return '<details><summary>' + esc(g.stageName) + ': ' + g.count + ' Job(s), ' + fmt(g.passings) + ' unscored passings</summary>' +
        '<table><tr><th>Job</th><th class="num">Passings</th><th>Stage / housing progress</th><th class="num">Stages left</th><th>Readiness</th></tr>' +
        g.jobs.map(function (p) {
          return '<tr><td>' + esc(p.jobId) + ' ' + esc(p.name) + '</td><td class="num">' + fmt(p.passings) + '</td><td>' + esc(p.progress) + '</td><td class="num">' +
            p.stagesLeft + '</td><td>' + esc(p.readiness) + '</td></tr>';
        }).join('') + '</table></details>';
    }).join('');
  }

  function monthsTable() {
    return '<table><tr><th>Month</th><th class="num">Base goal</th><th class="num">Raw passings</th><th class="num">Goal credit</th><th>Result</th><th class="num">Pushed Jobs</th><th class="num">Raw target with carry</th><th class="num">Raw shortfall</th></tr>' +
      state.monthResults.map(function (r) {
        return '<tr><td>' + esc(r.month) + '</td><td class="num">' + fmt(r.target) + '</td><td class="num">' + fmt(r.rawPassings) + '</td><td class="num">' +
          fmt(r.goalCredit) + '</td><td>' + resultBadge(r) + '</td><td class="num">' + r.pushes.length + '</td><td class="num">' + fmt(r.catchUpTarget) + '</td><td class="num">' + fmt(r.carryOut) + '</td></tr>';
      }).join('') + '<tr><td><b>Year to date</b></td><td></td><td class="num"><b>' + fmt(state.runTotals.rawPassings) + '</b></td><td class="num"><b>' +
      fmt(state.runTotals.goalCredit) + '</b></td><td></td><td></td><td></td><td></td></tr></table>';
  }

  function equippedSummary(ready, last) {
    const row = (cards, slot, week) => cards.length ? cards.map(c => chip(c, '', slot, week)).join(' ') : 'None';
    const temporary = ready ? state.nextWeekCards : state.activeWeekCards;
    return '<div class="report-loadout"><b>Equipped perks ' + state.equipped.length + '/' + state.config.maxPermanentPerks + '</b><div>' +
      row(state.equipped, 'permanent') + '</div><div><b>' + (ready ? 'Next week only' : 'One-shots used this week') + ':</b> ' + row(temporary, ready ? 'next' : 'active') + '</div>' +
      (ready ? '<details><summary>Cards used in the settled week</summary><div>' + row(last.cardsInEffect, 'used', last.week) + '</div></details>' : '') + '</div>';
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
  function weeklyHeader(last) {
    const index = Math.floor((last.week - 1) / state.config.weeksPerMonth);
    const closed = state.monthResults[index];
    const week = (last.week - 1) % state.config.weeksPerMonth + 1;
    return '<h2 id="dlg-title">' + esc(state.config.months[index].name) + ' Week ' + week + ' report</h2>' +
      settlementSummary(last) + (closed ? '<p class="month-line" data-test="month-result">' + esc(closed.month) + ' closed: ' + resultBadge(closed) + ' &middot; ' + fmt(closed.rawPassings) + ' monthly raw passings &middot; ' + closed.pushes.length + ' Jobs carry forward.</p>' + rawPlan(closed, true) + tokenLine(closed) : '') +
      settlementDetails(last) + (closed ? '<details><summary>Pushed Jobs by milestone</summary><div class="details-scroll">' + pushGroupsHtml(closed) + '</div></details>' : '');
  }
  function renderOverlay() {
    const mode = overlayMode();
    const key = screen ? 'screen|' + screenRev : !state ? 'none' : [mode, state.phase, state.week, replaceOffer, upgradeView, upgradeSel, state.issue ? state.issue.id : '', state.tokens,
      state.draft ? state.draft.offered.map(function (c) { return c.familyId + c.rarity; }).join() : ''].join('|');
    if (key === lastOverlayKey) return;
    lastOverlayKey = key;
    const overlay = $('overlay');
    const dlg = $('dialog');
    $('app').inert = !!mode;
    // Test hook: which popup is open (tests/browser/README.md). An attribute only; nothing styles or reads it.
    if (mode) dlg.setAttribute('data-test-screen', mode); else dlg.removeAttribute('data-test-screen');
    if (!mode) { overlay.hidden = true; dlg.innerHTML = ''; return; }
    if (screen) { dlg.innerHTML = screenHtml(screen); overlay.hidden = false; (dlg.querySelector('[data-autofocus]') || dlg.querySelector('button:not(:disabled)') || dlg).focus(); return; }
    let html = '';
    const last = state.settlements[state.settlements.length - 1];
    if (mode === 'issue') {
      const iss = state.issue;
      const job = E.jobById(state, iss.jobId);
      html += '<h2 id="dlg-title">Issue: ' + esc(iss.title) + '</h2>';
      html += '<p><b>' + esc(job.id) + '</b> ' + esc(job.name) + ' (' + esc(job.hub) + ', ' + fmt(job.passings) + ' passings) &middot; Milestone: <b>' +
        esc(stageName(iss.stage)) + '</b>' + (iss.housing !== null && iss.housing >= 0 ? ' &middot; Housing ' + (iss.housing + 1) + ' of ' + job.housings : '') +
        ' &middot; ' + esc(E.clockView(state).day) + '</p><p>' + esc(iss.text) + ' The whole board is paused until you choose.</p><div class="options">';
      iss.options.forEach(function (o, i) {
        const kind = o.kind === 'risky' ? 'Risky' : 'Safe';
        html += '<div class="option ' + o.kind + '"><b>' + kind + ': ' + esc(o.label) + '</b><span class="meta">' +
          (o.kind === 'risky' ? Math.round(o.chance * 100) + '% / ' + (100 - Math.round(o.chance * 100)) + '% odds, rolled once when confirmed' : 'Guaranteed result') +
          '</span><ul>' + o.consequences.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>' +
          '<button data-test="issue-' + o.kind + '" data-issue="' + i + '">Choose ' + kind + ': ' + esc(o.label) + '</button></div>';
      });
      html += '</div>';
    } else if (mode === 'opening') {
      html += '<h2 id="dlg-title">Pick Your Starting Perk</h2><p>Choose one permanent perk before January Week 1. It equips immediately; ' +
        'the clock does not start until you press Start January Week 1. This pick happens once per run.</p><div class="cards">' +
        state.opening.offered.map(function (c, i) { return cardHtml(c, i, 'opening'); }).join('') + '</div>' +
        '<p class="meta">' + seedLine() + ' <button class="mini" data-test="opening-newrun" data-sv="newrun">Start with a different seed</button></p>';
    } else if (mode === 'draft') {
      const m = E.monthView(state);
      html += weeklyHeader(last) + equippedSummary(false, last);
      html += '<h3>Pick a card for ' + esc(state.draft.rollover ? m.nextName + ' Week 1' : m.name + ' Week ' + (m.weekOfMonth + 1)) + '</h3>';
      html += draftTools();
      html += '<div class="cards">' + state.draft.offered.map(function (c, i) { return cardHtml(c, i); }).join('') + '</div>';
    } else if (mode === 'week-ready') {
      html += weeklyHeader(last) + equippedSummary(true, last) + '<p>Draft resolved. Reorder your queues before starting if needed.</p>';
    } else if (mode === 'upgrade') {
      html += '<h2 id="dlg-title">Upgrade Perk</h2><p>Costs ' + state.config.rerolls.upgradeCost + ' tokens and uses this draft pick. The perk goes up exactly one tier and takes effect from next week. ' +
        'Settled scores do not change.</p><div class="cards">';
      E.upgradeOptions(state).forEach(function (c) {
        const cur = E.describeCard(state, c);
        html += '<div class="card c-' + c.rarity + (upgradeSel === c.familyId ? ' selected' : '') + '"><div class="head"><span>' + esc(cur.stage) + '</span>' + rarityBadge(cur) +
          '</div><b>' + esc(cur.name) + '</b><div class="eff">' + esc(cur.effect) + '</div><button data-test="upgrade-select" data-upsel="' + esc(c.familyId) + '">Preview upgrade</button></div>';
      });
      html += '</div>';
      if (upgradeSel) {
        const c = state.equipped.find(function (x) { return x.familyId === upgradeSel; });
        const cur = E.describeCard(state, c);
        const up = E.describeCard(state, { familyId: c.familyId, rarity: E.nextRarity(c.rarity) });
        html += '<div class="preview"><b>' + esc(cur.name) + '</b><div>Current ' + rarityBadge(cur) + ' ' + esc(cur.effect) + '</div>' +
          '<div>Upgraded ' + rarityBadge(up) + ' ' + esc(up.effect) + '</div></div>';
      }
      html += '<div class="actions"><button class="ghost" data-test="dialog-back" data-back="1">Back to offers</button>' +
        (upgradeSel ? '<button data-test="upgrade-confirm" data-test-primary data-upconfirm="1">Confirm upgrade</button>' : '') + '</div>';
    } else if (mode === 'replace') {
      const d = E.describeCard(state, state.draft.offered[replaceOffer]);
      html += '<h2 id="dlg-title">Permanent perks are full (' + state.config.maxPermanentPerks + ')</h2><p>Replace which perk with <b>' +
        esc(d.name) + '</b> ' + rarityBadge(d) + '? ' + esc(d.effect) + '</p><div class="cards">';
      state.equipped.forEach(function (c) {
        const e = E.describeCard(state, c);
        html += '<div class="card c-' + (e.rarity || 'F') + '"><div class="head"><span>' + esc(e.stage) + '</span>' + rarityBadge(e) + '</div><b>' +
          esc(e.name) + '</b><div class="eff">' + esc(e.effect) + '</div><button data-test="replace-pick" data-replace="' + esc(c.familyId) + '">Replace ' + esc(e.name) + '</button></div>';
      });
      html += '</div><div class="actions"><button class="ghost" data-test="dialog-back" data-back="1">Back to draft</button></div>';
    } else if (mode === 'recap') {
      const r = state.recap || state.monthResults[state.monthResults.length - 1];
      const next = E.monthView(state).nextName;
      const lead = '<div class="kpis"><div class="kpi"><span>' + esc(r.month) + ' result</span>' + resultBadge(r) + '</div>' +
        '<div class="kpi"><span>Goal credit / target</span><b>' + fmt(r.goalCredit) + ' / ' + fmt(r.target) + '</b></div>' +
        '<div class="kpi"><span>Raw passings</span><b>' + fmt(r.rawPassings) + '</b></div>' +
        '<div class="kpi"><span>Pushed Jobs</span><b>' + r.pushes.length + '</b></div></div>' + tokenLine(r);
      const weekStats = '<h3>Week ' + E.monthView(state).weekOfMonth + ' stats</h3>' + settlementSummary(last) + '<p>Week ' + E.monthView(state).weekOfMonth + ' Jobs: ' +
        (last.lines.map(function (l) { return esc(l.jobId); }).join(', ') || 'none') + '</p>';
      const pushed = '<h3>Pushed Jobs by milestone</h3>' + pushGroupsHtml(r);
      if (!state.runComplete) {
        html += '<h2 id="dlg-title">' + esc(r.month) + ' closed</h2>' + lead +
          '<details><summary>Week ' + E.monthView(state).weekOfMonth + ' stats and pushed Jobs</summary><div class="details-scroll">' + weekStats + pushed + '</div></details>' +
          '<p>A miss does not end the run. ' + esc(next) + ' starts with fresh monthly counters. Outstanding raw shortfall and unfinished Jobs carry forward.</p>' +
          '<div class="actions"><button data-test="recap-continue" data-test-primary data-continue="1">Continue to ' + esc(next) + '</button></div>';
      } else {
        const year = E.fiscalYearView(state);
        const met = state.monthResults.filter(function (x) { return x.met; }).length;
        html += '<h2 id="dlg-title">Fiscal year closed</h2><p class="year-outcome"><b>' + (year.won ? 'ANNUAL GOAL MET' : 'ANNUAL GOAL MISSED') + '</b> &middot; ' + fmt(year.raw) + ' / ' + fmt(year.target) + ' raw passings' + (year.remaining ? ' &middot; Short by ' + fmt(year.remaining) : '') + '.</p><div class="kpis">' +
          '<div class="kpi"><span>Months met</span><b>' + met + ' of ' + state.monthResults.length + '</b></div>' +
          '<div class="kpi"><span>Annual raw passings</span><b>' + fmt(state.runTotals.rawPassings) + '</b></div>' +
          '<div class="kpi"><span>Annual goal credit</span><b>' + fmt(state.runTotals.goalCredit) + '</b></div>' +
          '<div class="kpi"><span>' + esc(r.month) + ' result</span>' + resultBadge(r) + '</div></div>' + tokenLine(r) +
          '<p>' + esc(r.month) + ': ' + fmt(r.goalCredit) + ' / ' + fmt(r.target) + ' goal credit, ' + fmt(r.rawPassings) + ' raw passings, ' + r.pushes.length + ' Job(s) unfinished.</p>' +
          '<details><summary>Monthly breakdown, ' + esc(r.month) + ' Week 4 stats, and unfinished Jobs</summary><div class="details-scroll">' + monthsTable() + weekStats + pushed + '</div></details>' +
          '<p class="meta">' + seedLine() + '</p>' +
          '<p>The year is over. Start a <b>New Run</b> to play another year.</p>' +
          '<div class="actions"><button class="ghost" data-test="recap-export" data-sv="export">Export backup</button><button class="ghost" data-test="recap-newrun" data-sv="newrun">New Run</button><button class="ghost" data-test="recap-view-board" data-hide-recap="1">View board</button>' +
          '<button class="big" data-test="recap-year-stats" data-test-primary data-sv="year-stats">View year stats</button></div>';
      }
    }
    if (mode === 'draft' || mode === 'week-ready' || mode === 'upgrade' || mode === 'replace') {
      const m = E.monthView(state);
      const start = mode === 'week-ready' ? '<button data-test="report-start" data-test-primary data-start-next>Start ' + esc(m.name) + ' Week ' + m.weekOfMonth + '</button>' : '';
      html = '<div class="report-body">' + html + '</div><div class="actions report-footer"><button class="ghost" data-test="report-minimize" data-minimize>Minimize to reorder queues</button>' + start + '</div>';
    }
    dlg.innerHTML = html;
    overlay.hidden = false;
    const first = dlg.querySelector('[data-start-next]') || dlg.querySelector('[data-minimize]') || dlg.querySelector('button:not(:disabled)');
    (first || dlg).focus();
  }

  $('dialog').addEventListener('click', function (ev) {
    const t = ev.target.closest('button');
    if (!t) return;
    const d = t.dataset;
    if (d.sv !== undefined) { screenAction(d.sv, t); return; }
    if (!state || screen) return;
    if (d.minimize !== undefined) {
      reportMinimized = true;
      render(); $('h-action').focus(); return;
    } else if (d.startNext !== undefined) {
      E.startWeek(state, Date.now());
    } else if (d.issue !== undefined) {
      const r = E.resolveIssue(state, Number(d.issue), Date.now());
      message = r.ok ? '' : r.reason;
    } else if (d.opening !== undefined) {
      const r = E.pickOpening(state, Number(d.opening));
      message = r.ok ? '' : r.reason;
    } else if (d.continue) {
      const r = E.continueToNextMonth(state);
      message = r.ok ? '' : r.reason;
    } else if (d.reroll) {
      const r = E.rerollDraft(state);
      message = r.ok ? '' : r.reason;
    } else if (d.upgradeOpen) {
      upgradeView = true; upgradeSel = null;
    } else if (d.upsel !== undefined) {
      upgradeSel = d.upsel;
    } else if (d.upconfirm) {
      const r = E.upgradePerk(state, upgradeSel);
      message = r.ok ? 'Upgraded to ' + r.to + '-tier; effective from next week.' : r.reason;
      upgradeView = false; upgradeSel = null;
    } else if (d.skip) {
      const r = E.skipDraft(state);
      message = r.ok ? 'Draft skipped; build unchanged.' : r.reason;
    } else if (d.pick !== undefined) {
      const r = E.pickCard(state, Number(d.pick));
      if (r.needsReplace) replaceOffer = Number(d.pick);
      else message = r.ok ? '' : r.reason;
    } else if (d.replace !== undefined) {
      const r = E.pickCard(state, replaceOffer, d.replace);
      message = r.ok ? '' : r.reason;
      replaceOffer = null;
    } else if (d.back) { replaceOffer = null; upgradeView = false; upgradeSel = null; }
    else if (d.hideRecap) recapHidden = true;
    render();
  });

  function draftTools() {
    const max = state.config.rerolls.maxTokens;
    const rerollNote = state.draft.rerolled ? 'Already rerolled this draft' : state.tokens < 1 ? 'No tokens' : 'Spends 1 token; replaces all three offers';
    let html = '<div class="draft-tools"><span class="tokens" aria-label="Tokens">Tokens: <b>' + state.tokens + ' / ' + max + '</b></span>' +
      '<button class="ghost" data-test="draft-reroll" data-reroll="1"' + (state.draft.rerolled || state.tokens < 1 ? ' disabled' : '') + ' title="' + esc(rerollNote) + '">Reroll offers (1 token)</button>';
    const cost = state.config.rerolls.upgradeCost;
    if (E.upgradeOptions(state).length) html += '<button class="ghost" data-test="draft-upgrade" data-upgrade-open="1"' + (state.tokens < cost ? ' disabled' : '') + '>Upgrade Perk (' + cost + ' tokens)</button>';
    if (state.equipped.length >= state.config.maxPermanentPerks) html += '<button class="ghost" data-test="draft-skip" data-skip="1">Skip Draft (keep build)</button>';
    return html + '<span class="meta">' + esc(rerollNote) + '</span></div>';
  }

  function tokenLine(r) {
    const a = r.tokenAward;
    if (!a) return '';
    const text = a.status === 'earned' ? 'Token earned: raw passings ' + fmt(r.rawPassings) + ' beat the ' + fmt(r.target) + ' target. Bank: ' + a.tokensAfter + ' / ' + a.maxTokens + '.'
      : a.status === 'bankFull' ? 'Raw passings beat the target, but the token bank was already full (' + a.maxTokens + ' / ' + a.maxTokens + ').'
        : 'No token: raw passings ' + fmt(r.rawPassings) + ' did not exceed the ' + fmt(r.target) + ' target (bonus credit does not count). Bank: ' + a.tokensAfter + ' / ' + a.maxTokens + '.';
    return '<p class="token-line" data-test="token-line">' + esc(text) + '</p>';
  }

  // Non-blocking result of the last issue choice.
  function renderNotice() {
    const r = state.lastIssueResult;
    if (!r || r.id === lastNoticeId) return;
    lastNoticeId = r.id;
    const o = r.outcome;
    const head = o.kind === 'safe' ? 'Safe choice' : 'Risky choice: ' + (o.success ? 'SUCCESS' : 'FAILURE') + ' (' + Math.round(r.options[r.choice].chance * 100) + '% success odds)';
    // IssueToast: a badge naming the choice and outcome, one line of effect, and OK to dismiss.
    // Coloured by outcome: success (green), failure (warn), Safe (brand).
    const outcome = o.kind === 'safe' ? 'safe' : o.success ? 'success' : 'failed';
    const badge = outcome === 'safe' ? 'SAFE' : outcome === 'success' ? 'RISKY · SUCCESS ' + icon('check') : 'RISKY · FAILED ' + icon('cross');
    $('notice').className = 'toast-' + outcome;
    $('notice').dataset.outcome = outcome;
    $('notice').innerHTML = '<span class="toast-badge" data-test="issue-result-badge">' + badge + '</span><span class="toast-text"><b>' + esc(r.jobId) + ' ' + esc(r.title) + '</b> ' + esc(head) + '. ' +
      esc(o.label) + ': ' + esc(o.consequences.join(' ')) + '</span><button class="ghost" data-test="issue-result-dismiss" data-dismiss="1" aria-label="Dismiss the issue result">OK</button>';
    $('notice').hidden = false;
  }
  $('notice').addEventListener('click', function (ev) { if (ev.target.closest('[data-dismiss]')) $('notice').hidden = true; });

  // Keep Tab focus inside the open dialog.
  document.addEventListener('keydown', function (ev) {
    if ($('overlay').hidden) return;
    if (ev.key === 'Escape' && !screen && hasReport()) { reportMinimized = true; render(); $('h-action').focus(); return; }
    // Tabs (stats screen, history screen): arrow keys, Home and End move between tabs and select them.
    const tab = ev.target.closest && ev.target.closest('[role="tab"]');
    if (tab && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(ev.key) >= 0) {
      const all = Array.prototype.slice.call(tab.parentNode.querySelectorAll('[role="tab"]'));
      const i = all.indexOf(tab);
      const next = ev.key === 'Home' ? all[0] : ev.key === 'End' ? all[all.length - 1] : all[(i + (ev.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
      ev.preventDefault();
      screenAction(next.dataset.sv, next);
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
    if (ev.key !== 'Tab') return;
    const items = Array.prototype.slice.call($('dialog').querySelectorAll('button:not(:disabled), input, select, summary, [tabindex="0"]')).filter(el => el.getClientRects().length);
    if (!items.length) return;
    const i = items.indexOf(document.activeElement);
    if (ev.shiftKey && (i <= 0)) { items[items.length - 1].focus(); ev.preventDefault(); }
    else if (!ev.shiftKey && (i === items.length - 1 || i < 0)) { items[0].focus(); ev.preventDefault(); }
  });

  // ---------- stage settings (rendered once; edits change base values) ----------
  function renderSettings() {
    let html = '<table><tr><th>Department</th><th>Base slots</th><th>Base speed</th></tr>';
    state.config.stages.forEach(function (s, i) {
      html += '<tr><td>' + esc(s.name) + '</td><td><input type="number" min="0" step="1" data-i="' + i + '" data-k="slots" value="' + s.slots + '"></td>' +
        '<td><input type="number" min="0" step="0.1" data-i="' + i + '" data-k="speed" value="' + s.speed + '"></td></tr>';
    });
    html += '</table><p>Run seed <b>' + run.seed + '</b> (' + seedSourceText(run.seedSource) + '). Week length ' + state.config.weekSeconds + 's (<code>?week=SECONDS</code>). Stream seeds: arrivals ' + state.seeds.arrivals +
      ', issues ' + state.seeds.issues + ', draft ' + state.seeds.draft + ', opening ' + state.seeds.opening + ' (<code>?seed=N</code> or <code>?arrivalsSeed=</code>, <code>?issuesSeed=</code>, <code>?draftSeed=</code>, <code>?openingSeed=</code>). ' +
      'Issue chance ' + state.config.issues.chance + ' (<code>?issueChance=1</code>). Defaults live in <code>src/config.js</code>.</p>';
    $('settings-body').innerHTML = html;
  }
  $('settings-body').addEventListener('change', function (ev) {
    const t = ev.target;
    if (!t.dataset.k) return;
    const v = Number(t.value);
    if (!isFinite(v) || v < 0) { t.value = state.config.stages[t.dataset.i][t.dataset.k]; return; }
    state.config.stages[t.dataset.i][t.dataset.k] = t.dataset.k === 'slots' ? Math.floor(v) : v;
    // Changed rules: recorded with the run so later stats can tell it apart from a standard run.
    if (run.customOptions.indexOf('stage settings') < 0) { run.customOptions.push('stage settings'); run.custom = true; renderRunPanel(); }
    render();
  });

  // ---------- Follow Up bubbles ----------
  // One fixed layer outside #app and the board (aria-hidden, pointer-events: none), so clock refreshes never touch
  // bubbles, the stable card/button DOM is unchanged, and elementFromPoint (Crew Check-In) sees through them.
  const fxLayer = $('fx-layer');
  const bubbles = [];
  function removeBubble(el) { const i = bubbles.indexOf(el); if (i >= 0) bubbles.splice(i, 1); el.remove(); }
  function showBubble(text, x, y) {
    if (!text) return; // nothing credited: no bubble
    const el = document.createElement('div');
    el.className = 'fx-bubble';
    el.textContent = text;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    FB.pushCapped(bubbles, el).forEach(function (old) { old.remove(); }); // cap: drop the oldest
    fxLayer.appendChild(el);
    el.addEventListener('animationend', function () { removeBubble(el); });
    setTimeout(function () { removeBubble(el); }, 1200); // fallback if animations never run
  }
  // Keyboard and hover autoclicks: near the top-center of the card, with a small random sideways offset.
  // Math.random is presentation-only; the game's seeded RNG streams are untouched.
  function bubbleAtCard(button, text) {
    const r = (button.closest('.job') || button).getBoundingClientRect();
    showBubble(text, r.left + r.width / 2 + (Math.random() * 2 - 1) * Math.min(24, r.width / 4), r.top + 14);
  }

  // ---------- perk and chart tooltips ----------
  // One shared element outside #app (so it also works over the report dialog), pointer-events: none.
  // Shown for the hovered chip, else the focused chip; hidden on leave, blur, Escape, or when its chip goes away.
  // The same element shows the stats screen's monthly chart values (a month with data-tip: title plus lines split on |).
  const tipEl = $('perk-tip');
  let tipHover = null, tipFocus = null, tipShown = null, tipDismissed = null, tipKey = '';
  // Job tiles: a mouse tooltip appears only after the pointer rests on the tile for TILE_TIP_MS; a press hides it until the
  // pointer leaves the tile and comes back; it never shows while Crew Check-In is autoclicking that tile. Keyboard focus
  // shows it at once.
  const TILE_TIP_MS = 600;
  let tipPointer = null, tipTimer = 0, tipBlocked = null;
  const isTile = el => !!el && !!el.classList && el.classList.contains('tile');
  function tipHtml(t) {
    return '<b>' + esc(t.name) + '</b><div class="tip-meta">' + esc(t.rarity) + ' &middot; ' + esc(t.stage) + '</div>' +
      '<div>' + esc(t.effect) + '</div><div class="tip-meta">Trigger: ' + esc(t.trigger) + '</div>' +
      '<div class="tip-meta">' + esc(t.expires || t.duration) + '</div>';
  }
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
    tipHover = usable(tipHover); tipFocus = usable(tipFocus);
    const target = tipHover || tipFocus;
    const crewOnIt = isTile(target) && target === hoverButton && autoActive;
    if (!target || target === tipDismissed || crewOnIt || drag) { tipEl.hidden = true; tipShown = null; return; }
    const key = target.dataset.perk ? '' : (target.dataset.tipTitle || '') + '|' + (target.dataset.tip || '');
    if (target !== tipShown || key !== tipKey) {
      const d = target.dataset;
      tipKey = key;
      tipEl.innerHTML = d.perk ? tipHtml(FB.perkTooltip(E, state, { familyId: d.perk, rarity: d.rarity || null }, d.slot, Number(d.week) || null))
        : '<b>' + esc(d.tipTitle || '') + '</b>' + String(d.tip || '').split('|').map(function (l) { return '<span class="tip-line">' + esc(l) + '</span>'; }).join('');
      tipEl.hidden = false;
      tipShown = target;
    }
    placeTip(target);
  }
  const perkChip = el => el && el.closest ? el.closest('.chip[data-perk], [data-tip]') : null;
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
    const t = ev.target.closest && ev.target.closest('.tile');
    if (!t) return;
    tipBlocked = t; clearTimeout(tipTimer);
    if (tipHover === t) tipHover = null;
    if (tipFocus === t) tipFocus = null;
    syncTip();
  });
  // Focus from a mouse press on a tile is not keyboard focus: no tooltip then.
  document.addEventListener('focusin', function (ev) {
    const c = perkChip(ev.target);
    tipFocus = isTile(c) && (c === tipBlocked || !c.matches(':focus-visible')) ? null : c;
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

  // ---------- loop ----------
  function render() {
    if (state) {
      const model = boardModel();
      computeNotes(model);
      renderHud(); renderNotes(); renderPerks(); renderYear(); renderNotice(); renderBoard(model); renderSheet(model);
    }
    renderOverlay();
    if (!state) return;
    syncTip();
    if (state.paused || state.issue || state.phase !== 'running' || passive) forgetPointer();
    autosave(Date.now());
  }
  // autoActive: Crew Check-In's timer is running for hoverButton (the only state a replacement pickup can follow).
  let pointer = null, hoverButton = null, nextAutoAt = 0, autoActive = false;
  const pickup = PM.hover.createPickup();
  let pickupButton = null;
  function forgetPointer() { pointer = null; hoverButton = null; autoActive = false; pickup.cancel(); }
  document.addEventListener('pointermove', function (ev) {
    pickup.pointerMoved(ev.clientX, ev.clientY); // any real movement cancels a pending pickup
    const button = ev.target.closest('.job-follow:not([aria-disabled="true"])');
    if (ev.pointerType === 'touch' || !button) { forgetPointer(); return; }
    pointer = [ev.clientX, ev.clientY];
    if (hoverButton !== button) { hoverButton = button; nextAutoAt = 0; autoActive = false; }
  });
  document.addEventListener('pointerout', ev => { if (!ev.relatedTarget) forgetPointer(); });
  window.addEventListener('blur', forgetPointer);
  // What sits under the pointer's last position once the pickup wait is over (see src/hover.js).
  function candidateAt(x, y) {
    const el = document.elementFromPoint(x, y);
    const card = el && el.closest('#board [data-job]');
    if (!card) return null;
    const v = E.followUpView(state, card.dataset.job);
    const button = el.closest('.job-follow');
    pickupButton = button && button.getAttribute('aria-disabled') !== 'true' && button.dataset.followUp === card.dataset.job && button.dataset.followStage === v.stage ? button : null;
    return { jobId: card.dataset.job, stage: v.stage, active: !!pickupButton, available: v.available, autoHz: v.autoHz };
  }
  // The bound job failed its own checks. If Crew Check-In was running and the job's card is no longer under the
  // still pointer (it finished Construction, moved, or disappeared), arm a pickup; otherwise (e.g. the same job is
  // still there but inactive) just stop. Either way nothing is clicked now and no time is caught up later.
  function lostTarget(now, jobId) {
    const at = pointer, wasActive = autoActive;
    forgetPointer();
    if (!wasActive || !at) return;
    const under = document.elementFromPoint(at[0], at[1]);
    const underCard = under && under.closest('[data-job]');
    if (underCard && underCard.dataset.job === jobId) return;
    pickup.arm(now, jobId, at[0], at[1]);
  }
  function autoFollowUp(now) {
    if (hoverButton) pickup.cancel(); // normal hover handling has taken over
    if (pickup.isPending()) {
      if (document.hidden || !document.hasFocus() || !$('overlay').hidden) { forgetPointer(); return; }
      const at = pickup.position();
      const r = pickup.poll(now, () => candidateAt(at[0], at[1]));
      if (r.state === 'pickup') { pointer = at; hoverButton = pickupButton; nextAutoAt = 0; autoActive = false; }
      return; // a picked-up job starts like a fresh hover: first autoclick one gap from the next tick
    }
    if (!pointer || !hoverButton || document.hidden || !document.hasFocus() || !$('overlay').hidden) { forgetPointer(); return; }
    const {followUp: id, followStage: stage} = hoverButton.dataset;
    const atPointer = document.elementFromPoint(pointer[0], pointer[1]);
    if (atPointer !== hoverButton || hoverButton.getAttribute('aria-disabled') === 'true') { lostTarget(now, id); return; }
    const v = E.followUpView(state, id);
    if (!v.available || !v.autoHz || v.stage !== stage) { lostTarget(now, id); return; }
    const gap = 1000 / v.autoHz;
    if (!nextAutoAt) { nextAutoAt = now + gap; autoActive = true; return; }
    if (now >= nextAutoAt) {
      const r = E.followUp(state, id, now, stage);
      if (r.ok) { ST.onFollowUp(state, 'crew', r.workDays, now, clickWindow); bubbleAtCard(hoverButton, FB.creditLabel(r.workDays)); }
      nextAutoAt = Math.max(nextAutoAt + gap, now + 50);
      render(); // update the board first so lostTarget sees what is under the pointer now
      if (E.followUpView(state, id).stage !== stage) lostTarget(now, id);
    }
  }
  let lastBeat = 0;
  function tick() {
    if (!state) return;
    const now = Date.now();
    // Real time with the run loaded and the tab visible (capped per tick so a sleeping computer does not count).
    if (!document.hidden && !passive) ST.onVisible(state, Math.min(1000, Math.max(0, now - lastTickAt)));
    lastTickAt = now;
    E.syncClock(state, now);
    // Tab lock: refresh it about once a second; if another tab took control, stop here and stop saving.
    if (!passive && !unloading && now - lastBeat >= 1000) { lastBeat = now; if (store.heartbeat() === 'lost') loseControl(store.otherOwner()); }
    render();
    // A fresh timestamp: render() may already have synced the clock later than `now` (autosave), and syncing with an
    // older time would move the clock's reference backwards and count those milliseconds twice.
    autoFollowUp(Date.now());
  }
  document.addEventListener('visibilitychange', function () {
    forgetPointer();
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
  function uiView() {
    return { reportMinimized: reportMinimized, recapHidden: recapHidden, view: replaceOffer !== null ? 'replace' : upgradeView ? 'upgrade' : null,
      replaceOffer: replaceOffer, upgradeSel: upgradeSel };
  }
  function transitionKey() {
    const running = state.phase === 'running' && !state.paused && !state.issue;
    // Queue order only changes by hand while the clock is stopped (pause, between weeks); while a week runs, Jobs entering
    // stages also renumber, which the checkpoint covers, so the order is left out then to avoid a save per stage change.
    return JSON.stringify([state.phase, state.week, state.paused, state.issue ? state.issue.id : null, state.draft, state.opening ? 1 : 0, state.tokens,
      state.equipped, state.activeWeekCards, state.nextWeekCards, state.settlements.length, state.monthResults.length, state.issueLog.length,
      state.timeSpeed, running ? '' : state.jobs.map(function (j) { return j.seq; }).join(), state.config.stages.map(function (st) { return st.slots + '/' + st.speed; }).join(),
      run.customOptions.length, uiView()]);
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
    lastSaveKey = key || transitionKey();
    lastSaveAt = now;
    if (!store.isAvailable()) return;
    const r = store.write(SV.stringify(SV.makeSave(state, run, uiView())));
    if (r.ok) {
      saveStatus = { ok: true, at: now, error: null };
      if (saveNoticeKind === 'failed') hideSaveNotice();
      persistHistory();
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
  // The run being replaced by New Run or an import: Abandoned if it was played (Finished stays Finished); a run still at
  // the opening pick was never played, so its entry is removed. The run in this tab, else the saved run on the start screen.
  function retireCurrent(nextId, now) {
    let cur = null;
    if (state && !passive) cur = { state: state, run: run };
    else if (!state && saved && saved.parsed.ok) cur = SV.loadEnvelope(saved.parsed.envelope, 0);
    if (!cur || cur.run.id === nextId) return;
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
    if (ev.key === SV.KEYS.run && screen && screen.mode === 'start') showStart(); // keep the start screen's summary current
  });

  // Another tab took control of the run: stop the clock, stop saving, and say which tab is in control.
  function loseControl(owner) {
    if (passive || !state) return;
    passive = true;
    if (state.phase === 'running' && !state.paused && !state.issue) E.pause(state, Date.now());
    forgetPointer();
    setScreen({ mode: 'passive', owner: owner || null });
    renderRunStatus();
  }

  // ---------- notices (non-blocking) ----------
  let saveNoticeKind = null;
  function showSaveNotice(kind, text) {
    saveNoticeKind = kind;
    const n = $('save-notice');
    // Storage problems always offer a backup (the run starts right after the page-load notice); other notices do not.
    n.innerHTML = '<span>' + esc(text) + '</span>' + (kind === 'unavailable' || kind === 'failed' ? '<button class="mini" data-notice-export>Export backup</button>' : '') +
      (kind === 'history-damaged' ? '<button class="mini" data-notice-damaged>Export damaged history</button>' : '') +
      '<button class="mini" data-notice-dismiss>Dismiss</button>';
    n.hidden = false;
  }
  function hideSaveNotice() { saveNoticeKind = null; $('save-notice').hidden = true; }
  $('save-notice').addEventListener('click', function (ev) {
    if (ev.target.closest('[data-notice-export]')) exportBackup();
    if (ev.target.closest('[data-notice-damaged]')) { const t = store.readDamagedHistory(); if (t) download('idle-pm-damaged-history.json', t); }
    if (ev.target.closest('[data-notice-dismiss]')) hideSaveNotice();
  });

  // ---------- run panel ----------
  function seedSourceText(src) { return src === 'chosen' ? 'chosen in New Run' : src === 'url' ? 'from the address bar' : 'random'; }
  function seedLine() { return 'Run seed <b>' + run.seed + '</b> (' + seedSourceText(run.seedSource) + ').'; }
  function customText(r) { return r.custom ? 'Custom settings: ' + r.customOptions.join(', ') + '.' : 'Standard settings.'; }
  function renderRunPanel() {
    $('run-body').innerHTML = '<p>Idle PM <b>Build ' + esc(SV.BUILD) + '</b>. This run started in Build ' + esc(run.build || 'unknown') + '.</p>' +
      '<p>' + seedLine() + ' Replay it with the same seed in <b>New Run</b>. ' + esc(customText(run)) + '</p>' +
      '<p>Autosave: <span id="run-status"></span></p>' +
      '<p class="meta">Saves in this browser at every step (start, pause, issue, report, draft) and every ' + (SV.CHECKPOINT_MS / 1000) + ' s while a week runs. ' +
      'Reloading or closing the tab saves first. If the browser crashes, a running week loses at most its last ' + (SV.CHECKPOINT_MS / 1000) + ' s. ' +
      'A running week always comes back paused.</p>' +
      '<div class="actions"><button class="ghost" data-test="run-export" data-run="export">Export backup</button><button class="ghost" data-test="run-import" data-run="import">Import backup</button>' +
      '<button class="ghost" data-test="run-newrun" data-run="newrun">New Run</button><button class="ghost" data-test="run-history" data-run="history">Game history</button></div>';
    renderRunStatus();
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
  $('run-body').addEventListener('click', function (ev) {
    const b = ev.target.closest('[data-run]');
    if (!b || !state) return;
    if (b.dataset.run === 'export') exportBackup();
    else if (b.dataset.run === 'import') $('import-file').click();
    else if (b.dataset.run === 'newrun') screenAction('newrun');
    else if (b.dataset.run === 'history') openInfo({ mode: 'history', view: 'games', filter: 'all' });
  });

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
      if (!passive) { if (state.phase === 'running') E.syncClock(state, Date.now()); updateHistory(Date.now(), true); persistHistory(); }
      download(SV.backupFileName(state, run), SV.stringify(SV.makeSave(state, run, uiView(), undefined, history)));
    } else if (saved && saved.parsed.ok) {
      const L = SV.loadEnvelope(saved.parsed.envelope, 0);
      reloadHistory();
      const env = JSON.parse(saved.text);
      env.history = H.section(history);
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
      if (replacing || (saved && !saved.parsed.ok)) setScreen({ mode: 'confirm-import', env: p.envelope, hist: p.history, file: file.name, back: screen });
      else importRun(p.envelope, p.history);
    }, function (e) { importFailed(file.name, 'The file could not be read (' + (e && e.message) + ').'); });
  });
  function importFailed(name, reason) {
    const text = 'Import failed for ' + name + ': ' + reason + ' Your current run was not changed.';
    if (screen && (screen.mode === 'start' || screen.mode === 'confirm-import')) setScreen(Object.assign({}, screen.mode === 'start' ? screen : screen.back || { mode: 'start' }, { error: text }));
    else showSaveNotice('import', text);
  }

  // ---------- start screen, New Run, confirmations, tab conflicts ----------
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
      if (live !== w.live) { w.live = live; if (screen && screen.mode === 'start') setScreen(Object.assign({}, screen, { owner: w.owner })); }
    };
    read();
    store.ping();
    w.timer = setInterval(read, 500);
  }
  function summaryHtml(sum) {
    return '<div class="save-box"><p><b>' + esc(sum.label) + '</b></p><p>Seed <b>' + sum.seed + '</b> (' + esc(seedSourceText(sum.seedSource)) + ') &middot; ' +
      fmt(sum.rawPassings) + ' raw passings so far &middot; saved ' + esc(new Date(sum.savedAt).toLocaleString()) + ' &middot; started in Build ' + esc(sum.build) + '</p>' +
      (sum.custom ? '<p class="meta">Custom settings: ' + esc(sum.customOptions.join(', ')) + '</p>' : '') + '</div>';
  }
  function screenHtml(sc) {
    const err = sc.error ? '<p class="form-error" role="alert">' + esc(sc.error) + '</p>' : '';
    if (sc.mode === 'start') {
      const sum = savedSummary();
      let html = '<h2 id="dlg-title">Idle PM</h2><p class="meta">Build ' + esc(SV.BUILD) + '</p>' + err;
      if (sum) {
        html += '<p>You have a saved run.</p>' + summaryHtml(sum) +
          (sc.owner ? '<p class="warn-line" data-test="owner-warning"><b>' + esc(ownerText(sc.owner)) + '</b> Continuing here takes control; the other tab stops and stops saving.</p>' : '') +
          (url.custom.length || url.seed !== undefined ? '<p class="meta">Address-bar options apply only to a new run; a continued run keeps its own settings.</p>' : '') +
          (sum.phase === 'running' ? '<p class="meta">The week comes back paused. Press Resume when you are ready.</p>' : '') +
          '<div class="actions"><button class="ghost" data-test="start-import" data-sv="import">Import backup</button><button class="ghost" data-test="start-export" data-sv="export">Export backup</button>' +
          '<button class="ghost" data-test="start-history" data-sv="history">Game history</button><button class="ghost" data-test="start-newrun" data-sv="newrun">New Run</button><button data-test="start-continue" data-test-primary data-sv="continue" data-autofocus>Continue Run</button></div>';
      } else {
        html += '<p class="form-error">A saved run was found but cannot be loaded: ' + esc(saved ? saved.parsed.reason : 'unknown') + '</p>' +
          '<p>Starting a new run replaces it. You can download the unreadable save first.</p>' +
          '<div class="actions"><button class="ghost" data-test="start-download-unreadable" data-sv="export-raw">Download unreadable save</button><button class="ghost" data-test="start-import" data-sv="import">Import backup</button><button class="ghost" data-test="start-history" data-sv="history">Game history</button>' +
          '<button data-test="start-newrun" data-test-primary data-sv="newrun" data-autofocus>New Run</button></div>';
      }
      return html;
    }
    if (sc.mode === 'newrun') {
      return '<h2 id="dlg-title">New Run</h2><form class="seed-form" data-newrun novalidate>' +
        '<label for="seed-input">Seed (optional)<input id="seed-input" data-test="seed-input" name="seed" inputmode="numeric" autocomplete="off" spellcheck="false" data-autofocus value="' +
        esc(sc.value || '') + '"' + (sc.error ? ' aria-invalid="true" aria-describedby="seed-error"' : '') + '></label>' +
        (sc.error ? '<p class="form-error" id="seed-error" role="alert">' + esc(sc.error) + '</p>' : '') +
        '<p class="meta">Leave blank for a random seed. A whole number from 0 to ' + SV.SEED_MAX.toLocaleString() + '. The same seed and the same choices replay the same run.</p>' +
        (url.custom.length ? '<p class="meta">Address-bar test options apply to this run (' + esc(url.custom.join(', ')) + '), so it is recorded as using custom settings.</p>' : '') +
        '<div class="actions"><button type="button" class="ghost" data-test="dialog-back" data-sv="back">Back</button><button type="submit" data-test="newrun-submit" data-test-primary>Start new run</button></div></form>';
    }
    if (sc.mode === 'confirm-new' || sc.mode === 'confirm-import') {
      const cur = state && !passive ? { label: SV.phaseLabel(state), seed: run.seed } : savedSummary();
      const what = cur ? '<b>' + esc(cur.label) + '</b> (seed ' + cur.seed + ')' : 'the unreadable saved run';
      const head = sc.mode === 'confirm-new' ? 'Replace your run?' : 'Load this backup?';
      const body = sc.mode === 'confirm-new'
        ? '<p>Starting a new run ' + (sc.seed === null ? 'with a random seed' : 'with seed <b>' + sc.seed + '</b>') + ' replaces ' + what + '. This cannot be undone unless you export a backup first.</p>'
        : '<p>' + esc(sc.file) + ' contains:</p>' + summaryHtml(SV.summarize(sc.env)) + '<p>Loading it replaces ' + what + '. Export a backup first if you want to keep it.</p>';
      return '<h2 id="dlg-title">' + head + '</h2>' + err + body + '<div class="actions">' +
        (cur ? '<button class="ghost" data-test="confirm-export" data-sv="export">Export backup first</button>' : '') +
        '<button class="ghost" data-test="confirm-cancel" data-sv="back" data-autofocus>Cancel</button>' +
        '<button data-test="confirm-replace" data-test-primary data-sv="' + (sc.mode === 'confirm-new' ? 'confirm-new">Replace and start' : 'confirm-import">Replace and load backup') + '</button></div>';
    }
    if (sc.mode === 'stats') return statsScreenHtml(sc);
    if (sc.mode === 'history') return historyScreenHtml(sc);
    if (sc.mode === 'confirm-clear') {
      const keep = currentGameId();
      const n = history.filter(function (e) { return e.id !== keep; }).length;
      return '<h2 id="dlg-title">Clear game history?</h2>' + err + '<p>This removes ' + n + ' past game' + (n === 1 ? '' : 's') + ' and their stats and records from this browser. ' +
        (keep ? 'The current game\'s entry is kept.' : '') + ' It cannot be undone; Export backup first if you want to keep them.</p>' +
        '<div class="actions"><button class="ghost" data-test="confirm-cancel" data-sv="back" data-autofocus>Cancel</button><button data-test="confirm-clear" data-test-primary data-sv="confirm-clear">Clear history</button></div>';
    }
    if (sc.mode === 'passive') {
      return '<h2 id="dlg-title">This run is open in another tab</h2>' + err +
        '<p>Another tab took control of this run' + (sc.owner ? ' (' + ago(sc.owner.at) + ')' : '') + '. That tab is the one in control: it keeps playing and saving.</p>' +
        '<p>This tab has stopped and no longer saves, so it cannot overwrite that tab\'s progress.</p>' +
        '<div class="actions"><button data-test="take-control" data-test-primary data-sv="take-control" data-autofocus>Take control here</button></div>' +
        '<p class="meta">Taking control loads the latest save in this tab and stops the other one.</p>';
    }
    return '';
  }
  // Starting over discards progress only once the opening perk has been picked; a run still at the opening pick has none.
  function wouldDiscard() {
    if (state && !passive) return state.phase !== 'opening';
    if (!saved) return false;
    const sum = savedSummary();
    return !sum || sum.phase !== 'opening';
  }
  function screenAction(a, btn) {
    const arg = btn && btn.dataset.arg;
    if (a === 'stats-tab') { setScreen(Object.assign({}, screen, { tab: arg })); return; }
    if (a === 'history-view') { setScreen(Object.assign({}, screen, { view: arg })); return; }
    if (a === 'history-filter') { setScreen(Object.assign({}, screen, { filter: arg })); return; }
    if (a === 'history') { openInfo({ mode: 'history', view: 'games', filter: 'all' }); return; }
    if (a === 'year-stats') { openInfo({ mode: 'stats', tab: 'overview', source: 'current' }); return; }
    if (a === 'entry-stats') {
      const e = history.find(function (x) { return x.id === arg; });
      if (e) setScreen({ mode: 'stats', tab: 'overview', source: state && !passive && e.id === run.id ? 'current' : 'entry', entry: e, back: screen });
      return;
    }
    if (a === 'play-seed') { setScreen({ mode: 'newrun', value: arg, back: screen }); return; }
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
    else if (a === 'confirm-new') beginNewRun(screen.seed, screen.source);
    else if (a === 'confirm-import') importRun(screen.env, screen.hist);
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
    if (wouldDiscard()) setScreen({ mode: 'confirm-new', seed: p.seed, source: source, back: screen });
    else beginNewRun(p.seed, source);
  });
  // ---------- stats and history screens ----------
  // Opening an info screen (stats, history) from the game stops a running week the way Pause does, without counting a
  // manual pause; closing the last of them resumes only if opening paused it. Friday, issues and reports are untouched.
  let infoPause = null;
  function openInfo(sc) {
    if (!screen && state && !passive) infoPause = SU.openPause(E, state, Date.now());
    if (sc.mode === 'history') { if (state && !passive) { updateHistory(Date.now(), true); persistHistory(); } else reloadHistory(); }
    sc.back = screen;
    setScreen(sc);
  }
  function closeScreen() {
    const next = screen && screen.back ? screen.back : null;
    if (!next && infoPause) { SU.closeResume(E, state, Date.now(), infoPause); infoPause = null; }
    setScreen(next);
  }
  function currentGameId() {
    if (state && !passive) return run.id;
    const sum = saved && saved.parsed.ok ? saved.parsed.envelope.run.id : null;
    return sum;
  }
  function liveMeta() {
    return { status: H.statusOf(state), seed: run.seed, seedSource: run.seedSource, build: run.build || 'unknown', custom: run.custom,
      customOptions: run.customOptions, progressLabel: SV.phaseLabel(state) };
  }
  function entryMeta(e) {
    return { status: e.status, seed: e.seed, seedSource: e.seedSource, build: e.build, custom: e.custom, customOptions: e.customOptions || [], progressLabel: e.progress.label };
  }
  function dateText(iso) { return iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '\u2014'; }
  function statsScreenHtml(sc) {
    const live = sc.source === 'current' && state && !passive;
    const snap = live ? ST.snapshot(state, E) : sc.entry.stats;
    const meta = live ? liveMeta() : entryMeta(sc.entry);
    const title = live ? (state.runComplete ? 'Year stats' : 'Stats so far') : 'Game stats';
    const tabs = SU.TABS.map(function (t) {
      const on = t.id === sc.tab;
      return '<button role="tab" id="stab-' + t.id + '" data-test="stats-tab-' + t.id + '" aria-selected="' + on + '" aria-controls="stats-panel" tabindex="' + (on ? 0 : -1) + '" data-sv="stats-tab" data-arg="' + t.id + '"' + (on ? ' data-autofocus' : '') + '>' + esc(t.label) + '</button>';
    }).join('');
    return '<div class="info-screen"><h2 id="dlg-title">' + esc(title) + '</h2>' +
      '<p class="meta">Seed ' + esc(String(meta.seed)) + ' &middot; Build ' + esc(meta.build) + ' &middot; ' + esc(SU.statusLabel(meta.status)) + ' &middot; ' + esc(meta.progressLabel) +
      (meta.custom ? ' &middot; <b>Custom settings</b>' : '') + (live && infoPause && infoPause.autoPaused ? ' &middot; the week is paused while this is open' : '') + '</p>' +
      '<div role="tablist" class="tabs" aria-label="Stats sections">' + tabs + '</div>' +
      '<div role="tabpanel" id="stats-panel" data-test="stats-panel" class="tab-panel" tabindex="0" aria-labelledby="stab-' + sc.tab + '">' + SU.tabHtml(sc.tab, snap, meta, PM.config) + '</div>' +
      '<div class="actions">' + (sc.entry && !live ? '<button class="ghost" data-test="stats-play-seed" data-sv="play-seed" data-arg="' + esc(String(meta.seed)) + '">Play this seed</button>' : '') +
      '<button data-test="dialog-close" data-test-primary data-sv="close">' + (sc.back ? 'Back' : 'Close') + '</button></div></div>';
  }
  function historyRow(e) {
    const cur = e.id === currentGameId();
    return '<li class="hist-row" data-test="history-game" data-game="' + esc(e.id) + '"><div><b class="status st-' + e.status.replace(' ', '-') + '">' + esc(SU.statusLabel(e.status)) + '</b>' + (cur ? ' <span class="meta">(current game)</span>' : '') +
      ' &middot; Seed ' + esc(String(e.seed)) + ' &middot; Build ' + esc(e.build) + (e.custom ? ' &middot; <span class="meta">custom settings</span>' : '') + '</div>' +
      '<div class="meta">' + esc(e.progress.label) + ' &middot; ' + SU.num(e.stats.delivery ? e.stats.delivery.yearRaw : 0) + ' raw passings &middot; started ' + esc(dateText(e.started)) + ' &middot; last played ' + esc(dateText(e.lastPlayed)) + '</div>' +
      '<div class="row-actions"><button class="mini" data-test="history-game-stats" data-sv="entry-stats" data-arg="' + esc(e.id) + '">Stats</button><button class="mini" data-test="history-game-play" data-sv="play-seed" data-arg="' + esc(String(e.seed)) + '">Play this seed</button></div></li>';
  }
  function historyScreenHtml(sc) {
    const views = [['games', 'Games'], ['records', 'Records']].map(function (v) {
      const on = v[0] === sc.view;
      return '<button role="tab" id="htab-' + v[0] + '" data-test="history-tab-' + v[0] + '" aria-selected="' + on + '" aria-controls="history-panel" tabindex="' + (on ? 0 : -1) + '" data-sv="history-view" data-arg="' + v[0] + '"' + (on ? ' data-autofocus' : '') + '>' + v[1] + '</button>';
    }).join('');
    let body;
    if (sc.view === 'records') {
      const recs = H.records(history);
      body = '<p class="meta">From games without custom settings. Year totals count Finished games only; ties go to the earlier game; games where a value was not tracked are skipped for that record. ' +
          'Wins in a row ends at a missed year or an Abandoned game, so abandoning a losing year does not protect a streak.</p>' +
        '<table class="st-table records"><tbody>' + recs.map(function (r) {
          return '<tr data-record="' + r.key + '"><th scope="row">' + esc(r.label) + '</th><td>' + SU.recordValue(r) + '</td><td>' + (r.entry ? 'Seed ' + esc(String(r.entry.seed)) + ' &middot; ' + esc(SU.statusLabel(r.entry.status)) +
            ' <button class="mini" data-sv="entry-stats" data-arg="' + esc(r.entry.id) + '">Stats</button><button class="mini" data-sv="play-seed" data-arg="' + esc(String(r.entry.seed)) + '">Play this seed</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table>';
    } else {
      const f = sc.filter || 'all';
      const shown = history.filter(function (e) { return f === 'all' || e.status === f; });
      body = '<div class="filters" role="group" aria-label="Show">' + [['all', 'All'], ['finished', 'Finished'], ['abandoned', 'Abandoned'], ['in progress', 'In progress']].map(function (x) {
        return '<button class="mini" data-test="history-filter-' + x[0].replace(' ', '-') + '" data-sv="history-filter" data-arg="' + x[0] + '" aria-pressed="' + (f === x[0]) + '">' + x[1] + ' (' + (x[0] === 'all' ? history.length : history.filter(function (e) { return e.status === x[0]; }).length) + ')</button>';
      }).join('') + '</div>' + (shown.length ? '<ol class="hist-list">' + shown.map(historyRow).join('') + '</ol>' : '<p>' + (history.length ? 'No games with this status.' : 'No games yet.') + '</p>');
    }
    return '<div class="info-screen"><h2 id="dlg-title">Game history</h2>' + (sc.error ? '<p class="form-error" role="alert">' + esc(sc.error) + '</p>' : '') +
      '<p class="meta">Your last ' + H.MAX_ENTRIES + ' games in this browser, most recently played first.</p>' +
      '<div role="tablist" class="tabs" aria-label="History sections">' + views + '</div>' +
      '<div role="tabpanel" id="history-panel" data-test="history-panel" class="tab-panel" tabindex="0" aria-labelledby="htab-' + sc.view + '">' + body + '</div>' +
      '<div class="actions"><button class="ghost" data-test="history-clear" data-sv="clear-history"' + (history.some(function (e) { return e.id !== currentGameId(); }) ? '' : ' disabled') + '>Clear history</button><button data-test="dialog-close" data-test-primary data-sv="close">' + (sc.back ? 'Back' : 'Close') + '</button></div></div>';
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
  function showStart(error) {
    readSaved();
    setScreen({ mode: 'start', owner: ownerWatch ? ownerWatch.owner : null, error: error || null });
    watchOwner();
  }
  function beginNewRun(seed, source) {
    const r = createRun(seed === null || seed === undefined ? SV.randomSeed() : seed, seed === null || seed === undefined ? 'random' : source);
    reloadHistory();
    retireCurrent(r.run.id, Date.now());
    startRun(r.state, r.run, null, '');
  }
  function loadRun(L, note) {
    reloadHistory();
    startRun(L.state, L.run, L.ui, note + (L.state.phase === 'running' ? ' The week is paused: press Resume to continue.' : ''));
  }
  // A backup replaces the run: retire the current one, merge the backup's history by game id (newer copy wins), then load.
  // A damaged history section never blocks the run; it is reported instead.
  function importRun(env, hist) {
    const L = SV.loadEnvelope(env, Date.now());
    reloadHistory();
    retireCurrent(L.run.id, Date.now());
    if (hist && hist.entries.length) { history = H.merge(history, hist.entries); historyDirty = true; }
    startRun(L.state, L.run, L.ui, 'Backup loaded.' + (L.state.phase === 'running' ? ' The week is paused: press Resume to continue.' : ''));
    if (hist && hist.present && !hist.ok) showSaveNotice('history', 'Backup loaded, but its game history was ' + (hist.entries.length ? 'only partly used: ' : 'skipped: ') + hist.reason + '.');
  }

  // Install a run in this tab: reset every piece of browser-only state (views, pointer, hover, bubbles, tooltips),
  // take control of the save and write it at once. Nothing from the old run's timers or hover carries over.
  let ticking = null;
  function startRun(newState, meta, ui, note) {
    ui = ui || {};
    state = newState; run = meta; window.idlePMState = state; // handy for the dev console
    passive = false; unloading = false; screen = null; screenRev++;
    message = note || '';
    replaceOffer = ui.view === 'replace' ? ui.replaceOffer : null;
    upgradeView = ui.view === 'upgrade'; upgradeSel = ui.view === 'upgrade' ? ui.upgradeSel : null;
    reportMinimized = !!ui.reportMinimized; recapHidden = !!ui.recapHidden;
    lastNoticeId = state.lastIssueResult ? state.lastIssueResult.id : null; $('notice').hidden = true;
    lastBoard = ''; $('board').innerHTML = ''; lastOverlayKey = ''; lastPerks = ''; lastYearKey = -1;
    forgetPointer();
    bubbles.slice().forEach(removeBubble);
    tipHover = tipFocus = tipShown = tipDismissed = null;
    if (saveNoticeKind === 'import' || saveNoticeKind === 'history') hideSaveNotice();
    clickWindow = []; lastTickAt = Date.now(); lastHistoryKey = null; infoPause = null;
    // A save can only stop on an unsettled Friday if the page closed mid-settlement: settle it once now.
    if (state.phase === 'friday' && state.config.autoWeekReport) {
      E.endWeek(state);
      if (state.phase === 'recap' && !state.runComplete) E.continueToNextMonth(state);
    }
    renderSettings();
    renderRunPanel();
    store.claim();
    lastSaveKey = null;
    saveNow(Date.now());
    render();
    if (!ticking) ticking = setInterval(tick, 200);
  }

  // ---------- page load ----------
  const probe = store.probe();
  if (!probe.ok) showSaveNotice('unavailable', 'Autosave is off: this browser does not allow storage for this page (' + (probe.error || 'blocked') + '). ' +
    'The game is fully playable, but reloading or closing the tab starts over. Use Export backup in "Run, autosave and backup" to keep your progress.');
  else if (url.warnings.length) showSaveNotice('url', url.warnings.join(' '));
  if (store.isAvailable()) reloadHistory();
  if (store.isAvailable() && readSaved()) showStart();
  else beginNewRun(url.seed, url.seed !== undefined ? 'url' : 'random');
})();
