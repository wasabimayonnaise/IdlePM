// Idle PM - local game history: one compact entry per game, newest first, at most MAX_ENTRIES. No DOM, no storage.
// Stored under idlepm:history as { format: 'idlepm-history', version: 1, entries: [...] } and included in backups.
// Entry: { id, seed, seedSource, build, custom, customOptions, status: 'in progress'|'finished'|'abandoned',
//          started, lastPlayed (ISO), progress: { week, month, weekOfMonth, phase, label }, stats: stats.snapshot() }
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
  function phaseLabel(state) {
    const m = E.monthView(state);
    return state.runComplete ? 'Year complete' : state.phase === 'opening' ? 'Opening pick' : m.name + ' Week ' + m.weekOfMonth + ' (' + state.phase + ')';
  }
  function entry(state, run, status, nowIso) {
    const m = E.monthView(state);
    return { id: run.id, seed: run.seed, seedSource: run.seedSource, build: run.build || 'unknown', custom: !!run.custom,
      customOptions: (run.customOptions || []).slice(), status: status || statusOf(state), started: run.startedAt, lastPlayed: nowIso,
      progress: { week: state.week, month: m.name, weekOfMonth: m.weekOfMonth, phase: state.phase, label: phaseLabel(state) },
      stats: ST.snapshot(state, E) };
  }
  const byRecent = function (a, b) { return a.lastPlayed < b.lastPlayed ? 1 : a.lastPlayed > b.lastPlayed ? -1 : 0; };
  function cap(entries, max) { return entries.slice().sort(byRecent).slice(0, max || MAX_ENTRIES); }
  // Insert or replace the entry with the same game id (the live game is always the authority for itself).
  function upsert(entries, e, max) { return cap(entries.filter(function (x) { return x.id !== e.id; }).concat([e]), max); }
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
      !!e.progress && typeof e.progress === 'object' && Number.isInteger(e.progress.week) && !!e.stats && typeof e.stats === 'object';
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

  return { FORMAT: FORMAT, VERSION: VERSION, MAX_ENTRIES: MAX_ENTRIES, STATUSES: STATUSES, hasProgress: hasProgress, statusOf: statusOf,
    entry: entry, upsert: upsert, remove: remove, merge: merge, cap: cap, parse: parse, parseText: parseText, section: section };
});
