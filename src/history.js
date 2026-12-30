// Idle PM - local game history: one compact entry per game, newest first, at most MAX_ENTRIES. No DOM, no storage.
// Stored under idlepm:history as { format: 'idlepm-history', version: 1, entries: [...] } and included in backups.
// Entry: { id, seed, seedSource, build, custom, customOptions, year and project (Build 12 on: the Project's first run id), status: 'in progress'|'finished'|'abandoned',
//          length and kept (25.0: the Project's length, see projects.js; none in an older entry: Endless), pm (26.0: the PM's id; none: no PM),
//          started, lastPlayed (ISO), finished (ISO, set once when it first became finished),
//          progress: { week, month, weekOfMonth, phase, label }, stats: stats.snapshot() }
// Damaged stored history is never thrown away: its raw text is kept under idlepm:history-damaged (see load()).
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const api = isNode ? factory(require('./stats.js'), require('./engine.js')) : factory(root.IdlePM.stats, root.IdlePM.engine);
  if (isNode) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.history = api; }
})(typeof self !== 'undefined' ? self : this, function (ST, E) {
  'use strict';

  const FORMAT = 'idlepm-history';
  const VERSION = 1;
  const MAX_ENTRIES = 100;
  const STATUSES = ['in progress', 'finished', 'abandoned'];

  // A run counts as played once its opening perk is picked.
  function hasProgress(state) { return state.phase !== 'opening'; }
  function statusOf(state) { return state.runComplete ? 'finished' : 'in progress'; }
  // The current game's entry is refreshed whenever this changes: opening pick taken, each week started, each settlement,
  // month close and year close. (The page also refreshes it when it is hidden or closed.)
  function refreshKey(state) {
    const started = state.settlements.length + (state.phase === 'running' || state.phase === 'friday' ? 1 : 0);
    return [state.phase !== 'opening', started, state.settlements.length, state.monthResults.length, !!state.runComplete].join('|');
  }
  function phaseLabel(state) {
    const m = E.monthView(state), y = state.year || 1;
    const l = state.runComplete ? 'Year complete' : state.phase === 'opening' ? 'Opening pick' : m.name + ' Week ' + m.weekOfMonth + ' (' + state.phase + ')';
    return y > 1 ? 'Year ' + y + ': ' + l : l;
  }
  function entry(state, run, status, nowIso) {
    const m = E.monthView(state);
    const e = { id: run.id, seed: run.seed, seedSource: run.seedSource, build: run.build || 'unknown', custom: !!run.custom,
      customOptions: (run.customOptions || []).slice(), status: status || statusOf(state), started: run.startedAt, lastPlayed: nowIso, year: state.year || 1, project: run.projectId || run.id,
      progress: { week: state.week, month: m.name, weekOfMonth: m.weekOfMonth, phase: state.phase, label: phaseLabel(state) },
      length: run.length || 0, stats: ST.snapshot(state, E) };
    if (run.kept) e.kept = true;
    if (run.pm) e.pm = run.pm;
    return e;
  }
  const byRecent = function (a, b) { return a.lastPlayed < b.lastPlayed ? 1 : a.lastPlayed > b.lastPlayed ? -1 : 0; };
  function cap(entries, max) { return entries.slice().sort(byRecent).slice(0, max || MAX_ENTRIES); }
  // Insert or replace the entry with the same game id (the live game is always the authority for itself).
  function upsert(entries, e, max) {
    const old = entries.find(function (x) { return x.id === e.id; });
    if (e.status === 'finished') e = Object.assign({}, e, { finished: (old && old.finished) || e.finished || e.lastPlayed });
    // A game that began before held clicks left the record keeps the value it was saved with, until it beats it.
    const was = old && old.stats && old.stats.clicks, now = e.stats && e.stats.clicks, kept = was ? was.kept || (was.notHeld === undefined && was.held > 0 ? was.total : 0) : 0;
    if (kept && now && typeof now === 'object') e = Object.assign({}, e, { stats: Object.assign({}, e.stats, { clicks: Object.assign({}, now, { kept: kept }) }) });
    return cap(entries.filter(function (x) { return x.id !== e.id; }).concat([e]), max);
  }
  function remove(entries, id) { return entries.filter(function (x) { return x.id !== id; }); }
  // Backup import: one entry per game id; the more recently played copy wins (ties keep the existing one).
  function merge(existing, incoming, max) {
    const map = new Map();
    existing.forEach(function (e) { map.set(e.id, e); });
    incoming.forEach(function (e) { const cur = map.get(e.id); if (!cur || e.lastPlayed > cur.lastPlayed) map.set(e.id, e); });
    return cap(Array.from(map.values()), max);
  }

  function validEntry(e) {
    return !!e && typeof e === 'object' && typeof e.id === 'string' && e.id && Number.isInteger(e.seed) && typeof e.build === 'string' &&
      typeof e.custom === 'boolean' && STATUSES.indexOf(e.status) >= 0 && typeof e.lastPlayed === 'string' && !isNaN(Date.parse(e.lastPlayed)) &&
      !!e.progress && typeof e.progress === 'object' && Number.isInteger(e.progress.week) && !!e.stats && typeof e.stats === 'object' &&
      (e.finished === undefined || typeof e.finished === 'string');
  }
  // Parse a history section (from storage or a backup). Bad entries are skipped and counted, never guessed at.
  function parse(section) {
    if (section === undefined || section === null) return { ok: true, entries: [], skipped: 0, present: false };
    if (typeof section !== 'object' || section.format !== FORMAT || !Array.isArray(section.entries)) return { ok: false, entries: [], skipped: 0, present: true, reason: 'the history section is not in the expected format' };
    if (!Number.isInteger(section.version) || section.version > VERSION) return { ok: false, entries: [], skipped: 0, present: true, reason: 'the history was made by a newer version of Idle PM' };
    const good = [], seen = new Set();
    let skipped = 0;
    section.entries.forEach(function (e) { if (validEntry(e) && !seen.has(e.id)) { seen.add(e.id); good.push(e); } else skipped++; });
    return { ok: skipped === 0, entries: cap(good), skipped: skipped, present: true,
      reason: skipped ? skipped + ' history entr' + (skipped === 1 ? 'y was' : 'ies were') + ' damaged and skipped' : null };
  }
  function parseText(text) {
    if (!text) return { ok: true, entries: [], skipped: 0, present: false };
    try { return parse(JSON.parse(text)); } catch (e) { return { ok: false, entries: [], skipped: 0, present: true, reason: 'the stored history is not valid JSON' }; }
  }
  function section(entries) { return { format: FORMAT, version: VERSION, entries: entries.slice() }; }
  // Read stored history. If any of it is damaged, the raw text is handed to keepDamaged (stored under
  // idlepm:history-damaged, newest replacing older) before anything else happens, so it can still be exported.
  function load(text, keepDamaged, nowIso) {
    const p = parseText(text);
    if (p.present && !p.ok && keepDamaged) keepDamaged(JSON.stringify({ format: 'idlepm-history-damaged', savedAt: nowIso, reason: p.reason, raw: text }));
    return p;
  }

  // ---------- records ----------
  // From games without custom settings only. Year totals come from Finished games; single-moment records from any game.
  // A value that is "not tracked" (or missing) skips that game for that record. Ties go to the earlier game (started).
  const NT = ST.NOT_TRACKED;
  const usable = function (v) { return typeof v === 'number' && isFinite(v); };
  const startOrder = function (a, b) { return (a.started || '') < (b.started || '') ? -1 : (a.started || '') > (b.started || '') ? 1 : 0; };
  const finishOrder = function (a, b) {
    const x = a.finished || a.lastPlayed, y = b.finished || b.lastPlayed;
    return x < y ? -1 : x > y ? 1 : startOrder(a, b);
  };
  // Bonus passings earned in the year (Build 12 on); older games have no bonus and are skipped for that record.
  function yearBonus(st) { return typeof st.delivery.yearBonus === 'number' ? st.delivery.yearBonus : null; }
  function best(list, value, lower) {
    let top = null;
    list.slice().sort(startOrder).forEach(function (e) {
      const v = value(e.stats);
      if (!usable(v.value)) return;
      if (!top || (lower ? v.value < top.value : v.value > top.value)) top = { entry: e, value: v.value, detail: v.detail || null };
    });
    return top;
  }
  const pick = function (f) { return function (st) { try { return f(st); } catch (e) { return { value: null }; } }; };
  // Follow Ups in a game, held clicks left out (23.0). A game saved before that has no notHeld and keeps its total.
  const followUps = function (c) { return usable(c.notHeld) ? Math.max(c.notHeld, c.kept || 0) : c.total; };
  const positive = function (v) { return v === NT || !(v > 0) ? null : v; };
  function records(entries) {
    const pool = entries.filter(function (e) { return !e.custom && e.stats && e.stats.delivery; });
    const finished = pool.filter(function (e) { return e.status === 'finished'; });
    const defs = [
      { key: 'yearRaw', label: 'Most raw passings in a year', list: finished, value: pick(function (st) { return { value: positive(st.delivery.yearRaw) }; }) },
      { key: 'yearBonus', label: 'Most bonus passings in a year', list: finished, value: pick(function (st) { return { value: positive(yearBonus(st)) }; }) },
      { key: 'monthsMet', label: 'Most months met in a year', list: finished, value: pick(function (st) { return { value: positive(st.delivery.monthsMet) }; }) },
      { key: 'biggestJob', label: 'Biggest Job delivered', list: pool, value: pick(function (st) { return { value: st.jobs.biggest ? st.jobs.biggest.passings : null, detail: st.jobs.biggest && st.jobs.biggest.id }; }) },
      { key: 'fastestJob', label: 'Fastest Job (arrival to activation)', list: pool, lower: true, value: pick(function (st) { const f = st.jobs.cycleDays.fastest; return { value: f ? f.days : null, detail: f && f.id }; }) },
      { key: 'mostClicks', label: 'Most Follow Ups in a game', list: pool, value: pick(function (st) { return { value: st.clicks === NT ? null : positive(followUps(st.clicks)) }; }) },
      { key: 'peakSecond', label: 'Most Follow Ups in one second', list: pool, value: pick(function (st) { return { value: st.clicks === NT ? null : positive(st.clicks.peakPerSecond) }; }) },
      { key: 'riskyPaidOff', label: 'Most Risky choices that paid off', list: pool, value: pick(function (st) { return { value: positive(st.issues.riskyBetter) }; }) }
    ];
    const out = defs.map(function (d) {
      const b = best(d.list, d.value, d.lower);
      return { key: d.key, label: d.label, value: b ? b.value : null, detail: b ? b.detail : null, entry: b ? b.entry : null };
    });
    // Wins in a row: consecutive won Finished games, in the order games ended (finish date, or the date an Abandoned game
    // was last played). A miss or an Abandoned game breaks the streak, so abandoning a losing year cannot protect it.
    // Custom games are not in the pool (neither break nor extend), and games still in progress do not count until they
    // end. A longer streak must be strictly longer, so equal streaks keep the earlier one.
    let run = [], longest = [];
    pool.filter(function (e) { return e.status === 'finished' || e.status === 'abandoned'; }).sort(finishOrder).forEach(function (e) {
      const won = e.status === 'finished' && usable(e.stats.delivery.yearRaw) && e.stats.delivery.yearRaw >= e.stats.delivery.yearTarget;
      run = won ? run.concat([e]) : [];
      if (run.length > longest.length) longest = run.slice();
    });
    out.push({ key: 'winStreak', label: 'Wins in a row', value: longest.length || null, entry: longest.length ? longest[longest.length - 1] : null,
      detail: longest.length ? { from: longest[0].id, to: longest[longest.length - 1].id, games: longest.map(function (e) { return e.id; }) } : null });
    return out;
  }

  return { FORMAT: FORMAT, VERSION: VERSION, MAX_ENTRIES: MAX_ENTRIES, STATUSES: STATUSES, hasProgress: hasProgress, statusOf: statusOf,
    refreshKey: refreshKey, entry: entry, upsert: upsert, remove: remove, merge: merge, cap: cap, parse: parse, parseText: parseText,
    section: section, load: load, records: records };
});
